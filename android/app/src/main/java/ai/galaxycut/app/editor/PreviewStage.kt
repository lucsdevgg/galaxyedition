package ai.galaxycut.app.editor

import android.content.Context
import android.view.TextureView
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import kotlin.math.max

/**
 * Palco de preview: toca o clipe de vídeo ativo na posição da timeline,
 * troca de clipe automaticamente e aplica velocidade (constante ou curva).
 */
class PreviewStage(context: Context) {

    val player: ExoPlayer = ExoPlayer.Builder(context).build()
    private var project: Project? = null
    private var activeClipId: String? = null
    private var currentSpeed = 1f
    var playing = false
        private set

    init {
        player.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_ENDED) playing = false
            }
        })
    }

    fun attach(view: TextureView) {
        player.setVideoTextureView(view)
    }

    fun setProject(p: Project?) {
        project = p
        activeClipId = null
    }

    /** Posição do clipe de origem equivalente a tMs na linha do tempo. */
    private fun sourceTime(c: Clip, tMs: Long): Long {
        val local = tMs - c.startMs
        return c.sourceInMs + (local.toFloat() / effectiveSpeed(c)).toLong()
    }

    private fun effectiveSpeed(c: Clip): Float = c.speed

    /** Clipe de vídeo/imagem ativo em tMs. */
    fun clipAt(tMs: Long): Clip? =
        project?.videoClips()?.firstOrNull { tMs in it.startMs until it.endMs }

    fun seekTo(tMs: Long) {
        val c = clipAt(tMs)
        if (c == null) {
            activeClipId = null
            player.pause()
            return
        }
        val asset = project?.findAsset(c.assetId) ?: return
        if (asset.kind == ClipKind.IMAGE) { activeClipId = c.id; player.pause(); return }
        if (c.id != activeClipId) {
            val item = MediaItem.Builder()
                .setUri("file://" + asset.path)
                .setClippingConfiguration(
                    MediaItem.ClippingConfiguration.Builder()
                        .setStartPositionMs(sourceTime(c, tMs))
                        .setEndPositionMs(c.sourceOutMs)
                        .build()
                )
                .build()
            player.setMediaItem(item)
            player.prepare()
            activeClipId = c.id
        } else {
            player.seekTo(sourceTime(c, tMs))
        }
        applySpeedAt(tMs)
    }

    fun play() {
        playing = true
        player.play()
    }

    fun pause() {
        playing = false
        player.pause()
    }

    fun release() { player.release() }

    /** Velocidade corrente segundo a curva do clipe (feature 8). */
    fun applySpeedAt(tMs: Long) {
        val c = clipAt(tMs) ?: return
        val target = SpeedCurve.speedAt(c, tMs - c.startMs)
        if (target != currentSpeed) {
            currentSpeed = target
            player.playbackParameters = androidx.media3.common.PlaybackParameters(target)
        }
    }

    /** Avanço por tick do loop da UI: troca de clipe no fim. */
    fun tick(tMs: Long): Long? {
        val c = clipAt(tMs)
        if (c != null && c.id != activeClipId) {
            seekTo(tMs)
            if (playing) player.play()
        }
        if (playing) applySpeedAt(tMs)
        return if (playing) max(tMs, player.currentPosition.let { pos ->
            // converte posição do player de volta para tempo da timeline
            val clip = clipAt(tMs) ?: return@let tMs
            clip.startMs + ((pos - clip.sourceInMs).toFloat() * effectiveSpeed(clip)).toLong()
        }) else null
    }
}

/** Utilidades de curva de velocidade (feature 8 — velocidade personalizada por pontos). */
object SpeedCurve {

    /** Velocidade em um instante local (ms desde o início do clipe), interpolando pontos. */
    fun speedAt(clip: Clip, localMs: Long): Float {
        if (clip.speedCurve.isEmpty()) return clip.speed
        val pts = clip.speedCurve.sortedBy { it.timeMs }
        if (localMs <= pts.first().timeMs) return pts.first().speed
        if (localMs >= pts.last().timeMs) return pts.last().speed
        for (i in 0 until pts.size - 1) {
            val a = pts[i]; val b = pts[i + 1]
            if (localMs in a.timeMs..b.timeMs) {
                val f = if (b.timeMs == a.timeMs) 0f else (localMs - a.timeMs).toFloat() / (b.timeMs - a.timeMs)
                return a.speed + (b.speed - a.speed) * f
            }
        }
        return clip.speed
    }

    /** Duração na linha do tempo de um trecho, dada a curva (integração numérica). */
    fun timelineDuration(sourceInMs: Long, sourceOutMs: Long, curve: List<SpeedPoint>): Long {
        if (curve.isEmpty()) return sourceOutMs - sourceInMs
        val dt = 100L
        var t = sourceInMs
        var out = 0.0
        while (t < sourceOutMs) {
            val local = t - sourceInMs
            val s = speedAt(Clip(id = "x", kind = ClipKind.VIDEO, speedCurve = curve), local).coerceAtLeast(0.1f)
            out += dt / s
            t += dt
        }
        return out.toLong().coerceAtLeast(200)
    }
}
