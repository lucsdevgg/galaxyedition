package ai.galaxycut.app.export

import ai.galaxycut.app.editor.ChromaCfg
import ai.galaxycut.app.editor.Clip
import ai.galaxycut.app.editor.ClipKind
import ai.galaxycut.app.editor.Project
import ai.galaxycut.app.editor.SpeedCurve
import ai.galaxycut.app.editor.SpeedPoint
import ai.galaxycut.app.track.StabPoint
import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File
import kotlin.math.max
import kotlin.math.min

/**
 * Motor de export NATIVO (substitui o Media3 Transformer da v1.4.3):
 *
 *   1. passada de áudio  → PCM mixado na timeline → AAC (.m4a)
 *   2. passada de vídeo  → frames decodificados → transformados → H.264 (.mp4)
 *   3. remux             → junta as faixas por cópia de samples (rápido e seguro)
 *
 * Suporta: trim, curva de velocidade (2), estabilizador (2), tracking com
 * overlays (3), filtros com prévia (5), efeitos de voz (7), chroma key (11),
 * denoise (11) e mixagem de narração. Sem OpenGL, sem Transformer: previsível
 * em qualquer aparelho.
 */
object NativeExport {

    class CancelledException : Exception("cancelado pelo usuário")

    // ---------------- mapeamento de velocidade (feature 8) ----------------

    /** Mapa tempo-fonte → tempo-timeline por integração numérica da curva. */
    class SpeedMap(curve: List<SpeedPoint>, fallback: Float, private val srcLenMs: Long) {
        private val stepMs = 20L
        private val cum: FloatArray
        val mappedLenMs: Long

        init {
            val n = (srcLenMs / stepMs + 2).toInt()
            cum = FloatArray(n)
            var acc = 0.0
            val dummy = Clip(id = "x", kind = ClipKind.VIDEO, speedCurve = curve, speed = fallback)
            for (i in 0 until n) {
                cum[i] = acc.toFloat()
                val s = SpeedCurve.speedAt(dummy, i.toLong() * stepMs).coerceAtLeast(0.1f)
                acc += stepMs / s
            }
            mappedLenMs = acc.toLong().coerceAtLeast(stepMs)
        }

        /** localSrc (ms desde o início do trecho fonte) → ms na timeline. */
        fun at(localSrcMs: Long): Long {
            val f = localSrcMs.toFloat() / stepMs
            val i0 = f.toInt().coerceIn(0, cum.size - 1)
            val i1 = (i0 + 1).coerceIn(0, cum.size - 1)
            val frac = f - i0
            return (cum[i0] + (cum[i1] - cum[i0]) * frac).toLong().coerceAtLeast(0)
        }
    }

    fun speedMapFor(c: Clip): SpeedMap =
        SpeedMap(c.speedCurve, c.speed, (c.sourceOutMs - c.sourceInMs).coerceAtLeast(1))

    // ---------------- API principal ----------------

    /**
     * Renderiza o projeto completo (ou o trecho [rangeStartMs, +rangeDurMs])
     * e devolve o arquivo final. Lança CancelledException se cancelar.
     */
    fun export(
        context: Context,
        project: Project,
        heightTarget: Int,
        out: File,
        rangeStartMs: Long = 0L,
        rangeDurMs: Long = Long.MAX_VALUE / 2,
        onProgress: (Int) -> Unit = {},
        isCancelled: () -> Boolean = { false }
    ): File {
        val rangeEndMs = min(rangeStartMs + rangeDurMs, max(project.durationMs(), 1))
        val totalMs = (rangeEndMs - rangeStartMs).coerceAtLeast(200)

        // ---------- passada 1: áudio ----------
        onProgress(2)
        val audioFile = File(out.parentFile, out.nameWithoutExtension + "_a.m4a")
        val audioLenMs = audioPass(project, audioFile, rangeStartMs, rangeEndMs, totalMs) { p ->
            onProgress(2 + p * 18 / 100)
            if (isCancelled()) throw CancelledException()
        }
        onProgress(20)
        if (isCancelled()) throw CancelledException()

        // ---------- passada 2: vídeo ----------
        val videoEndMs = videoPass(project, out, heightTarget, rangeStartMs, rangeEndMs, audioLenMs) { p ->
            onProgress(20 + p * 68 / 100)
            if (isCancelled()) throw CancelledException()
        }
        onProgress(88)
        if (isCancelled()) throw CancelledException()

        // ---------- passada 3: remux ----------
        val finalFile: File = if (audioFile.exists() && audioFile.length() > 0) {
            val merged = File(out.parentFile, out.nameWithoutExtension + "_m.mp4")
            if (remux(out, audioFile, merged)) {
                out.delete(); audioFile.delete(); merged
            } else {
                audioFile.delete(); out
            }
        } else out
        onProgress(97)

        if (finalFile != out && finalFile.absolutePath != out.absolutePath) {
            if (finalFile.exists()) out.delete()
        }
        val dest = if (finalFile.absolutePath == out.absolutePath) out
        else { finalFile.renameTo(out); out }
        onProgress(100)
        return dest
    }

    // ---------------- passada de vídeo ----------------

    private class VideoClipRange(
        val clip: Clip,
        val asset: ai.galaxycut.app.editor.MediaAsset,
        val tlStartMs: Long,   // início na timeline do EXPORT (relativo a 0)
        val tlEndMs: Long,
        val srcInMs: Long,
        val srcOutMs: Long
    )

    private fun videoPass(
        project: Project,
        out: File,
        heightTarget: Int,
        rangeStartMs: Long,
        rangeEndMs: Long,
        audioLenMs: Long,
        cb: (Int) -> Unit
    ): Long {
        val frameDurUs = VideoPipeline.FRAME_DUR_US

        // recorta clipes de vídeo/imagem para o range
        val ranges = mutableListOf<VideoClipRange>()
        for (c in project.videoClips()) {
            val asset = project.findAsset(c.assetId) ?: continue
            val cs = max(c.startMs, rangeStartMs)
            val ce = min(c.endMs, rangeEndMs)
            if (ce - cs < 100) continue
            val dur = (c.sourceOutMs - c.sourceInMs).coerceAtLeast(1)
            val srcRate = dur.toDouble() / c.durationMs.coerceAtLeast(1) // ms fonte por ms timeline (aprox linear)
            val srcIn = (c.sourceInMs + (cs - c.startMs) * srcRate).toLong().coerceIn(0, dur)
            val srcOut = (c.sourceInMs + (ce - c.startMs) * srcRate).toLong().coerceIn(srcIn + 100, dur)
            ranges.add(VideoClipRange(c, asset, cs - rangeStartMs, ce - rangeStartMs, srcIn, srcOut))
        }

        // dimensões do canvas: 1º clipe com dimensões conhecidas
        var aspect = 16f / 9f
        for (r in ranges) {
            if (r.asset.width > 0 && r.asset.height > 0) {
                aspect = r.asset.width.toFloat() / r.asset.height
                break
            }
        }
        // v1.6.0: limita a resolução pela RAM do aparelho — 4K em celular com
        // pouca memória estoura o heap (OutOfMemoryError) e parecia "crash"
        val heapMb = Runtime.getRuntime().maxMemory() / (1024 * 1024)
        val maxH = when {
            heapMb < 192 -> 720
            heapMb < 256 -> 1080
            heapMb < 512 -> 1440
            else -> 2160
        }
        val outH = heightTarget.coerceIn(240, maxH)
        val outW = (((outH * aspect).toInt() / 2) * 2).coerceAtLeast(2) // par
        val w = if (outW % 2 == 0) outW else outW - 1

        val bitrate = (w * outH * VideoPipeline.FPS * 0.15f).toInt()
            .coerceIn(1_500_000, 14_000_000)

        val writer = VideoPipeline.H264Writer(out, w, outH, bitrate)
        var lastPtsUs = -frameDurUs
        var totalFrames = 1
        var doneFrames = 0

        try {
            val canvasBmp = Bitmap.createBitmap(w, outH, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(canvasBmp)
            val blackBmp = Bitmap.createBitmap(w, outH, Bitmap.Config.ARGB_8888)
            val fitPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
            var fxPaint: Paint? = null

            fun drawFit(bmp: Bitmap, stab: List<StabPoint>?, chroma: ChromaCfg?, cm: FloatArray?, tAbsMs: Long): Bitmap {
                var src = bmp
                if (chroma != null) {
                    val keyed = ChromaKey.apply(src, chroma)
                    if (keyed !== src) src = keyed
                }
                canvas.drawColor(Color.BLACK)
                canvas.save()
                if (stab != null && stab.isNotEmpty()) {
                    val d = stabAt(stab, tAbsMs)
                    val zoom = 1.08f
                    canvas.scale(zoom, zoom)
                    canvas.translate(-d.first * w, -d.second * outH)
                }
                // fit-center
                val sc = min(w.toFloat() / src.width, outH.toFloat() / src.height)
                val dw = src.width * sc
                val dh = src.height * sc
                val dx = (w - dw) / 2f
                val dy = (outH - dh) / 2f
                if (cm != null) {
                    if (fxPaint == null) fxPaint = Paint(fitPaint)
                    fxPaint!!.colorFilter = android.graphics.ColorMatrixColorFilter(android.graphics.ColorMatrix(cm))
                    canvas.drawBitmap(src, null, android.graphics.RectF(dx, dy, dx + dw, dy + dh), fxPaint)
                } else {
                    canvas.drawBitmap(src, null, android.graphics.RectF(dx, dy, dx + dw, dy + dh), fitPaint)
                }
                canvas.restore()
                Overlays.drawAll(canvas, project, tAbsMs, w, outH)
                return canvasBmp
            }

            fun encode(bmp: Bitmap, ptsUs: Long) {
                if (ptsUs <= lastPtsUs) return
                var guard = 0
                while (!writer.write(bmp, ptsUs) && guard++ < 30) {
                    // encoder cheio: drena reescrevendo; tenta novamente
                }
                lastPtsUs = ptsUs
                doneFrames++
            }

            fun fillBlack(fromUs: Long, toUs: Long) {
                var t = fromUs
                while (t < toUs) {
                    encode(blackBmp, t)
                    t += frameDurUs
                }
            }

            var cursorMs = 0L
            for (r in ranges) {
                // buraco na timeline → quadros pretos
                if (r.tlStartMs > cursorMs + frameDurUs / 1000) {
                    fillBlack(cursorMs * 1000, r.tlStartMs * 1000)
                }
                val sm = speedMapFor(r.clip)
                val stab = if (r.clip.stabilized) project.stabPoints[r.clip.id] else null

                if (r.asset.kind == ClipKind.IMAGE) {
                    val bmp = BitmapFactory.decodeFile(r.asset.path) ?: continue
                    val scaled = VideoPipeline.MediaLibraryLite.scaleDown(bmp, max(w, outH))
                    val lenMs = r.tlEndMs - r.tlStartMs
                    var t = 0L
                    while (t < lenMs) {
                        val pts = (r.tlStartMs + t) * 1000
                        val frame = drawFit(scaled, stab, r.clip.chroma, EffectCatalog.byId(r.clip.effectId)?.cm, rangeStartMs + r.tlStartMs + t)
                        encode(frame, pts)
                        t += frameDurUs / 1000
                    }
                    if (scaled !== bmp) scaled.recycle()
                    bmp.recycle()
                    cursorMs = r.tlEndMs
                } else {
                    val reader = VideoPipeline.VideoFrameReader(
                        r.asset.path, r.srcInMs * 1000, r.srcOutMs * 1000, max(w, outH)
                    )
                    try {
                        while (reader.hasNext()) {
                            val f = reader.next()
                            if (f.ptsUs < r.srcInMs * 1000) { f.bitmap.recycle(); continue }
                            val localSrc = f.ptsUs / 1000 - r.srcInMs
                            val tlMs = r.tlStartMs + sm.at(localSrc)
                            val pts = tlMs * 1000
                            if (pts <= lastPtsUs) { f.bitmap.recycle(); continue }
                            // duplica para slow-motion (gap > 2 frames)
                            while (lastPtsUs > 0 && pts - lastPtsUs > 2 * frameDurUs) {
                                val dupPts = lastPtsUs + frameDurUs
                                if (dupPts >= pts) break
                                // reusa o último frame desenhado? simplificação: pinta o frame atual
                                encode(canvasBmp, dupPts)
                                lastPtsUs = dupPts
                            }
                            val frame = drawFit(f.bitmap, stab, r.clip.chroma, EffectCatalog.byId(r.clip.effectId)?.cm, rangeStartMs + tlMs)
                            encode(frame, pts)
                            f.bitmap.recycle()
                            if (doneFrames % 15 == 0) cb((doneFrames * 100 / (doneFrames + 300)).coerceIn(0, 99))
                        }
                    } finally {
                        reader.close()
                    }
                    cursorMs = max(cursorMs, r.tlEndMs)
                }
            }

            // cauda de áudio sem vídeo → preto
            val audioEnd = min(audioLenMs, rangeEndMs - rangeStartMs)
            if (audioEnd > cursorMs + 50) fillBlack(cursorMs * 1000, audioEnd * 1000)

            totalFrames = doneFrames
            val ok = writer.finish()
            canvasBmp.recycle()
            blackBmp.recycle()
            if (!ok || totalFrames == 0) throw IllegalStateException("Falha ao codificar vídeo (codec)")
        } catch (e: Exception) {
            writer.abort()
            throw e
        }
        return max(lastPtsUs / 1000, 0)
    }

    private fun stabAt(pts: List<StabPoint>, tMs: Long): Pair<Float, Float> {
        if (pts.isEmpty()) return 0f to 0f
        if (pts.size == 1) return pts[0].dx to pts[0].dy
        val first = pts.first(); val last = pts.last()
        if (tMs <= first.tMs) return first.dx to first.dy
        if (tMs >= last.tMs) return last.dx to last.dy
        for (i in 0 until pts.size - 1) {
            val a = pts[i]; val b = pts[i + 1]
            if (tMs in a.tMs..b.tMs) {
                val f = if (b.tMs == a.tMs) 0f else (tMs - a.tMs).toFloat() / (b.tMs - a.tMs).toFloat()
                return (a.dx + (b.dx - a.dx) * f) to (a.dy + (b.dy - a.dy) * f)
            }
        }
        return 0f to 0f
    }

    // ---------------- passada de áudio ----------------

    /**
     * v1.6.0 — mixagem em JANELAS de 30 s com AacStreamWriter: memória
     * constante (não cresce com o vídeo), sem OutOfMemoryError em vídeos
     * longos e com correção de clipe parcial por janela.
     * Devolve duração do áudio gerado (ms) — 0 se sem faixa de áudio.
     */
    private fun audioPass(
        project: Project,
        outFile: File,
        rangeStartMs: Long,
        rangeEndMs: Long,
        totalMs: Long,
        cb: (Int) -> Unit
    ): Long {
        val sr = AudioPipeline.TARGET_SR
        val winMs = 30_000L
        val sources = mutableListOf<Pair<Clip, ai.galaxycut.app.editor.MediaAsset>>()
        for (c in project.clips) {
            val asset = project.findAsset(c.assetId) ?: continue
            when (c.kind) {
                ClipKind.VIDEO, ClipKind.AUDIO -> sources.add(c to asset)
                else -> {}
            }
        }
        if (sources.isEmpty()) return 0

        val writer = try { AudioPipeline.AacStreamWriter(outFile) } catch (e: Exception) { return 0 }
        var anyAudio = false
        try {
            var wStart = 0L
            while (wStart < totalMs) {
                val wEnd = min(wStart + winMs, totalMs)
                val buf = FloatArray(((wEnd - wStart) * sr / 1000).toInt() * 2)
                for ((c, asset) in sources) {
                    // interseção do clipe com a janela (tempo da timeline)
                    val cs = max(c.startMs, rangeStartMs + wStart)
                    val ce = min(c.endMs, rangeStartMs + wEnd)
                    if (ce - cs < 60) continue
                    val dur = (c.sourceOutMs - c.sourceInMs).coerceAtLeast(1)
                    val srcRate = dur.toDouble() / c.durationMs.coerceAtLeast(1)
                    val srcIn = (c.sourceInMs + (cs - c.startMs) * srcRate).toLong().coerceIn(0, dur)
                    val srcOut = (c.sourceInMs + (ce - c.startMs) * srcRate).toLong().coerceIn(srcIn + 40, dur)

                    val pcm = AudioPipeline.decodePcm(asset.path, srcIn, srcOut) ?: continue
                    if (pcm.samples.isEmpty()) continue
                    var s = pcm.samples

                    // velocidade (feature 8): estica a fatia com WSOLA p/ o tamanho da janela
                    if (c.kind == ClipKind.VIDEO && (c.speedCurve.isNotEmpty() || c.speed != 1f)) {
                        val localStart = srcIn - c.sourceInMs
                        s = Dsp.timeStretch(s) { posSec ->
                            SpeedCurve.speedAt(c, localStart + (posSec * 1000).toLong())
                        }
                        s = Dsp.resizeTo(s, 2, ((ce - cs) * sr / 1000).toInt())
                    }

                    Dsp.voiceFx(s, c.voiceFx)
                    if (c.denoise) Dsp.denoise(s, 0.6f)
                    Dsp.volume(s, c.volume)

                    val offsetInWin = (cs - (rangeStartMs + wStart)).coerceAtLeast(0)
                    AudioPipeline.mixInto(buf, s, offsetInWin)
                    anyAudio = true
                }
                writer.feed(buf)
                cb(((wEnd * 100) / totalMs).toInt().coerceIn(0, 100))
                wStart = wEnd
            }
            val ok = writer.close()
            return if (anyAudio && ok) totalMs else 0
        } catch (e: Throwable) {
            writer.abort()
            throw e
        }
    }

    // ---------------- remux (cópia de samples) ----------------

    private fun remux(videoFile: File, audioFile: File, out: File): Boolean {
        val muxer = MediaMuxer(out.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        val vEx = MediaExtractor()
        val aEx = MediaExtractor()
        return try {
            vEx.setDataSource(videoFile.absolutePath)
            aEx.setDataSource(audioFile.absolutePath)

            var vTrack = -1
            var vFormat: MediaFormat? = null
            for (i in 0 until vEx.trackCount) {
                val f = vEx.getTrackFormat(i)
                if (f.getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true) { vTrack = i; vFormat = f; break }
            }
            var aTrack = -1
            var aFormat: MediaFormat? = null
            for (i in 0 until aEx.trackCount) {
                val f = aEx.getTrackFormat(i)
                if (f.getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true) { aTrack = i; aFormat = f; break }
            }
            if (vTrack < 0 || vFormat == null || aTrack < 0 || aFormat == null) return false
            vEx.selectTrack(vTrack); aEx.selectTrack(aTrack)
            val vIdx = muxer.addTrack(vFormat)
            val aIdx = muxer.addTrack(aFormat)
            muxer.start()

            val info = MediaCodec.BufferInfo()
            val buf = ByteArray(1 shl 20)

            fun copy(ex: MediaExtractor, trackIdx: Int, muxTrack: Int) {
                while (true) {
                    val size = ex.readSampleData(java.nio.ByteBuffer.wrap(buf), 0)
                    if (size < 0) break
                    info.offset = 0
                    info.size = size
                    info.presentationTimeUs = ex.sampleTime
                    info.flags = if (ex.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0)
                        MediaCodec.BUFFER_FLAG_KEY_FRAME else 0
                    muxer.writeSampleData(muxTrack, java.nio.ByteBuffer.wrap(buf, 0, size), info)
                    ex.advance()
                }
            }
            copy(vEx, vTrack, vIdx)
            copy(aEx, aTrack, aIdx)
            muxer.stop()
            true
        } catch (e: Exception) {
            runCatching { out.delete() }
            false
        } finally {
            runCatching { muxer.release() }
            runCatching { vEx.release() }
            runCatching { aEx.release() }
        }
    }

    // ---------------- salvar na galeria ----------------

    fun saveToMovies(context: Context, file: File, baseName: String): String? {
        return try {
            val name = "GalaxyCutAI_${baseName.replace(Regex("\\W"), "_").take(24)}_${System.currentTimeMillis()}.mp4"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Video.Media.DISPLAY_NAME, name)
                    put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                    put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/GalaxyCut AI")
                    put(MediaStore.Video.Media.IS_PENDING, 1)
                }
                val resolver = context.contentResolver
                val uri: Uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: return null
                resolver.openOutputStream(uri)?.use { o -> file.inputStream().use { it.copyTo(o) } }
                values.clear()
                values.put(MediaStore.Video.Media.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                uri.toString()
            } else {
                val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "GalaxyCut AI").apply { mkdirs() }
                val dest = File(dir, name)
                file.copyTo(dest, overwrite = true)
                dest.absolutePath
            }
        } catch (e: Exception) {
            null
        }
    }

    /** Descarta (probe) — helper simples para Wav de TTS etc. */
    fun probeDurationMs(path: String): Long {
        val mmr = MediaMetadataRetriever()
        return try {
            mmr.setDataSource(path)
            mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
        } catch (e: Exception) {
            0L
        } finally {
            runCatching { mmr.release() }
        }
    }
}
