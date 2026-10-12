package ai.galaxycut.app.export

import ai.galaxycut.app.editor.Clip
import ai.galaxycut.app.editor.ClipKind
import ai.galaxycut.app.editor.MediaAsset
import ai.galaxycut.app.editor.Project
import ai.galaxycut.app.track.StabPoint
import android.content.Context
import android.net.Uri
import androidx.media3.common.MediaItem
import androidx.media3.common.audio.SpeedChangingAudioProcessor
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.RgbMatrix
import androidx.media3.effect.SpeedChangeEffect
import androidx.media3.effect.TimestampAdjustment
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import com.google.common.collect.ImmutableList
import java.io.File

/**
 * Engine de export — Media3 Transformer, paridade com o pipeline do desktop:
 * trim por clipe, filtros (feature 5), overlays com tracking (feature 3),
 * curva de velocidade (feature 8), estabilização (feature 2), efeitos de voz
 * (feature 7) e mixagem das faixas de áudio (narração).
 */
class ExportEngine(
    private val context: Context,
    private val project: Project
) {
    interface Listener {
        fun onProgress(percent: Int)
        fun onDone(outputFile: File)
        fun onError(message: String)
    }

    private var transformer: Transformer? = null
    private var outputFile: File? = null
    private val stabData = HashMap<String, List<StabPoint>>()

    fun setStabilization(clipId: String, points: List<StabPoint>) { stabData[clipId] = points }

    fun export(heightTarget: Int, listener: Listener) {
        try {
            val videoItems = ImmutableList.copyOf(buildVideoItems(heightTarget))
            val audioItems = ImmutableList.copyOf(buildAudioItems())
            val sequences = buildList {
                if (videoItems.isNotEmpty()) add(EditedMediaItemSequence(videoItems))
                if (audioItems.isNotEmpty()) add(EditedMediaItemSequence(audioItems))
            }
            if (sequences.isEmpty()) { listener.onError("Nada para exportar: linha do tempo vazia."); return }

            val composition = androidx.media3.transformer.Composition.Builder(ImmutableList.copyOf(sequences)).build()
            val out = File(context.getExternalFilesDir(null) ?: context.filesDir, "export_${System.currentTimeMillis()}.mp4")
            outputFile = out

            val t = Transformer.Builder(context)
                .build()
            t.addListener(object : Transformer.Listener {
                override fun onCompleted(composition: androidx.media3.transformer.Composition, exportResult: ExportResult) {
                    listener.onDone(out)
                }
                override fun onError(composition: androidx.media3.transformer.Composition, exportResult: ExportResult, exportException: ExportException) {
                    listener.onError(exportException.message ?: exportException.toString())
                }
            })
            transformer = t
            t.start(composition, out.absolutePath)
            listener.onProgress(0)
        } catch (e: Exception) {
            listener.onError(e.message ?: e.toString())
        }
    }

    fun progress(): Int {
        val holder = ProgressHolder()
        return if (transformer?.getProgress(holder) == androidx.media3.transformer.Transformer.PROGRESS_STATE_AVAILABLE)
            holder.progress.coerceIn(0, 100) else -1
    }

    fun cancel() {
        transformer?.cancel()
        transformer = null
    }

    // ---------- construção dos itens ----------

    private fun scaledEffect(height: Int): androidx.media3.effect.Presentation? =
        if (project.height > height) androidx.media3.effect.Presentation.createForHeight(height) else null

    private fun buildVideoItems(height: Int): List<EditedMediaItem> {
        val items = mutableListOf<EditedMediaItem>()
        var prevEnd = 0L
        for (c in project.videoClips()) {
            // respeita buracos na linha do tempo com item de silêncio/preto? manter simples:
            // gaps não suportados pelo sequence; compactamos para trás.
            val startAdjusted = prevEnd
            prevEnd = startAdjusted + c.durationMs

            val asset = project.findAsset(c.assetId) ?: continue
            val videoEffects = mutableListOf<androidx.media3.common.Effect>()

            scaledEffect(height)?.let { videoEffects.add(it) }
            EffectCatalog.byId(c.effectId)?.build()?.let { videoEffects.addAll(it) }
            if (c.stabilized) {
                stabData[c.id]?.let { videoEffects.add(StabilizeTransform(it, c.durationMs * 1000)) }
            }
            if (c.speedCurve.isNotEmpty() || c.speed != 1f) {
                val provider = CurveSpeedProvider(c.speedCurve, c.speed)
                videoEffects.add(SpeedChangeEffect(provider))
            }
            val overlays = project.overlayClips().mapNotNull { oc ->
                // overlays cujo tempo cai dentro deste clipe são aplicados nele
                val localStart = oc.startMs - startAdjusted
                if (localStart < 0 || localStart >= c.durationMs) return@mapNotNull null
                val list = Overlays.forClip(oc, project)
                if (list.isEmpty()) null else list
            }.flatten()
            if (overlays.isNotEmpty()) videoEffects.add(OverlayEffect(ImmutableList.copyOf(overlays)))

            val audioProcessors = mutableListOf<androidx.media3.common.audio.AudioProcessor>()
            if (c.volume != 1f) audioProcessors.add(VolumeProcessor(c.volume))
            if (c.voiceFx != ai.galaxycut.app.editor.VoiceFx.NONE) audioProcessors.add(VoiceFxProcessor(c.voiceFx))
            if (c.speedCurve.isNotEmpty()) {
                audioProcessors.add(SpeedChangingAudioProcessor(CurveSpeedProvider(c.speedCurve, c.speed)))
            }

            val mediaItem = when (asset.kind) {
                ClipKind.IMAGE -> MediaItem.fromUri(Uri.fromFile(File(asset.path)))
                else -> MediaItem.Builder()
                    .setUri(Uri.fromFile(File(asset.path)))
                    .setClippingConfiguration(
                        MediaItem.ClippingConfiguration.Builder()
                            .setStartPositionMs(c.sourceInMs)
                            .setEndPositionMs(c.sourceOutMs)
                            .build()
                    ).build()
            }

            val builder = EditedMediaItem.Builder(mediaItem)
                .setEffects(Effects(ImmutableList.copyOf(audioProcessors), ImmutableList.copyOf(videoEffects)))
            if (asset.kind == ClipKind.IMAGE) builder.setDurationUs(c.durationMs * 1000)
            if (asset.kind == ClipKind.IMAGE) builder.setRemoveAudio(true)

            items.add(builder.build())
        }
        return items
    }

    private fun buildAudioItems(): List<EditedMediaItem> {
        val items = mutableListOf<EditedMediaItem>()
        for (c in project.audioClips()) {
            val asset: MediaAsset = project.findAsset(c.assetId) ?: continue
            val audioProcessors = mutableListOf<androidx.media3.common.audio.AudioProcessor>()
            audioProcessors.add(VolumeProcessor(c.volume))
            if (c.voiceFx != ai.galaxycut.app.editor.VoiceFx.NONE) audioProcessors.add(VoiceFxProcessor(c.voiceFx))

            val mediaItem = MediaItem.Builder()
                .setUri(Uri.fromFile(File(asset.path)))
                .setClippingConfiguration(
                    MediaItem.ClippingConfiguration.Builder()
                        .setStartPositionMs(c.sourceInMs)
                        .setEndPositionMs(c.sourceOutMs)
                        .build()
                ).build()

            val builder = EditedMediaItem.Builder(mediaItem)
                .setRemoveVideo(true)
                .setEffects(Effects(ImmutableList.copyOf(audioProcessors), ImmutableList.of()))
            // posicionamento no tempo: preenche com silêncio até startMs via TimestampAdjustment
            if (c.startMs > 0) builder.setDurationUs(c.startMs * 1000)
            items.add(builder.build())
        }
        return items
    }
}
