package ai.galaxycut.app.export

import ai.galaxycut.app.ai.Cutout
import ai.galaxycut.app.editor.ChromaCfg
import ai.galaxycut.app.editor.Clip
import ai.galaxycut.app.editor.ClipKind
import ai.galaxycut.app.editor.ColorAdj
import ai.galaxycut.app.editor.KeyframeEval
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
import android.graphics.RectF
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
 * Motor de export NATIVO (MediaCodec puro — decodificação e codificação por
 * hardware do aparelho):
 *
 *   1. passada de áudio  → PCM mixado na timeline → AAC (.m4a)
 *   2. passada de vídeo  → frames decodificados → transformados → H.264 (.mp4)
 *   3. remux             → junta as faixas por cópia de samples (rápido e seguro)
 *
 * v1.7.0: fps 24/30/60/120, bitrate manual, 480p–4K, camadas PIP ilimitadas
 * (zIndex), transições, reverse, slow-mo com blending de quadros, keyframes,
 * máscaras, LUT .cube, cutout IA, restauração, mirror/rotate/crop e GIF.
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
        val videoEndMs = videoPass(context, project, out, heightTarget, rangeStartMs, rangeEndMs, audioLenMs) { p ->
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
        context: Context,
        project: Project,
        out: File,
        heightTarget: Int,
        rangeStartMs: Long,
        rangeEndMs: Long,
        audioLenMs: Long,
        cb: (Int) -> Unit
    ): Long {
        val fps = project.exportFps.coerceIn(20, 120)
        val frameDurUs = 1_000_000L / fps

        val allRanges = mutableListOf<VideoClipRange>()
        for (c in project.videoClips()) {
            val asset = project.findAsset(c.assetId) ?: continue
            val cs = max(c.startMs, rangeStartMs)
            val ce = min(c.endMs, rangeEndMs)
            if (ce - cs < 100) continue
            val dur = (c.sourceOutMs - c.sourceInMs).coerceAtLeast(1)
            val srcRate = dur.toDouble() / c.durationMs.coerceAtLeast(1)
            val srcIn = (c.sourceInMs + (cs - c.startMs) * srcRate).toLong().coerceIn(0, dur)
            val srcOut = (c.sourceInMs + (ce - c.startMs) * srcRate).toLong().coerceIn(srcIn + 100, dur)
            allRanges.add(VideoClipRange(c, asset, cs - rangeStartMs, ce - rangeStartMs, srcIn, srcOut))
        }
        // camada base (zIndex 0) e camadas PIP (zIndex > 0) — camadas ilimitadas
        val ranges = allRanges.filter { it.clip.zIndex <= 0 }.sortedBy { it.tlStartMs }
        val pips = allRanges.filter { it.clip.zIndex > 0 }.sortedBy { it.tlStartMs }

        // dimensões do canvas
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
        val outW = (((outH * aspect).toInt() / 2) * 2).coerceAtLeast(2)
        val w = if (outW % 2 == 0) outW else outW - 1

        val bitrate = project.exportBitrateMbps.takeIf { it > 0 }?.let { it * 1_000_000 }
            ?: (w * outH * fps * 0.15f).toInt().coerceIn(1_500_000, 40_000_000)

        val writer = VideoPipeline.H264Writer(out, w, outH, bitrate, fps)
        var lastPtsUs = -frameDurUs
        var doneFrames = 0
        val blending = outH <= 1080 // blending guarda uma cópia do frame anterior

        try {
            val canvasBmp = Bitmap.createBitmap(w, outH, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(canvasBmp)
            val blackBmp = Bitmap.createBitmap(w, outH, Bitmap.Config.ARGB_8888)
            val fitPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
            var lastFrameCopy: Bitmap? = null

            /** Transforma e desenha o frame do clipe no canvas (tudo do v1.7.0). */
            fun prepareFrame(src0: Bitmap, r: VideoClipRange, tAbsMs: Long, tlMs: Long, w: Int, outH: Int): Bitmap {
                var src = src0
                val c = r.clip
                try {
                    // restauração/clareza IA
                    if (c.restored) FrameFx.restore(src)
                    // chroma key
                    if (c.chroma != null) {
                        val keyed = ChromaKey.apply(src, c.chroma!!)
                        if (keyed !== src) src = keyed
                    }
                    // cutout IA (fundo transparente → recebe fundo de chroma ou preto)
                    if (c.cutout) {
                        val bgBlurBmp: Bitmap? = if (c.chroma?.bgMode == "blur") {
                            val b = src.copy(Bitmap.Config.ARGB_8888, false)
                            FrameFx.blur(b, 10); b
                        } else null
                        val cut = src.copy(Bitmap.Config.ARGB_8888, true)
                        if (Cutout.applyInPlace(context, cut)) {
                            src = cut
                            if (bgBlurBmp != null) {
                                // fundo desfocado por baixo
                                val composed = Bitmap.createBitmap(src.width, src.height, Bitmap.Config.ARGB_8888)
                                val cc = Canvas(composed)
                                cc.drawBitmap(bgBlurBmp, 0f, 0f, null)
                                cc.drawBitmap(src, 0f, 0f, null)
                                bgBlurBmp.recycle()
                                src = composed
                            }
                        } else cut.recycle()
                    }
                    // espelho/rotação
                    if (c.mirrorX || c.mirrorY || c.rotation != 0f) {
                        val m = Matrix()
                        m.postScale(if (c.mirrorX) -1f else 1f, if (c.mirrorY) -1f else 1f,
                            src.width / 2f, src.height / 2f)
                        m.postRotate(c.rotation, src.width / 2f, src.height / 2f)
                        val rotated = Bitmap.createBitmap(src, 0, 0, src.width, src.height, m, true)
                        if (rotated !== src) src = rotated
                    }
                    // LUT .cube
                    c.lutPath?.let { Lut3D.apply(it, src) }
                    // efeitos especiais da galeria (VHS/glitch/retro/grain/blur)
                    when (c.effectId) {
                        "fx_vhs" -> FrameFx.vhs(src, tAbsMs)
                        "fx_glitch" -> FrameFx.glitch(src, tAbsMs)
                        "fx_retro" -> FrameFx.retro(src, tAbsMs)
                        "fx_grain" -> FrameFx.grain(src, tAbsMs)
                        "fx_blur" -> FrameFx.blur(src, 6)
                    }
                    // máscara com feather (fundo = preto para camada base; PIP recorta por cima)
                    if (c.mask != null) {
                        src = FrameFx.applyMask(src, c.mask!!, null)
                    }
                    return src
                } catch (e: Exception) {
                    return src
                }
            }

            fun drawFitPrepared(src: Bitmap, r: VideoClipRange, tAbsMs: Long, tlMs: Long, keyScale: Float, keyAlpha: Int) {
                val c = r.clip
                canvas.drawColor(Color.BLACK)
                canvas.save()
                // estabilização
                val stab = if (c.stabilized) project.stabPoints[c.id] else null
                if (stab != null && stab.isNotEmpty()) {
                    val d = stabAt(stab, tAbsMs)
                    val zoom = 1.08f
                    canvas.scale(zoom, zoom)
                    canvas.translate(-d.first * w, -d.second * outH)
                }
                // crop/proporção
                val crop = c.crop
                var sx = 0f; var sy = 0f; var sw = src.width.toFloat(); var sh = src.height.toFloat()
                val targetAspect = crop?.ratio() ?: 0f
                if (crop != null && targetAspect > 0f) {
                    val srcAspect = src.width.toFloat() / src.height
                    if (srcAspect > targetAspect) {
                        // fonte mais larga → corta laterais
                        val nw = src.height * targetAspect
                        val maxOff = src.width - nw
                        sx = maxOff * crop.offsetX.coerceIn(0f, 1f)
                        sw = nw
                    } else {
                        val nh = src.width / targetAspect
                        val maxOff = src.height - nh
                        sy = maxOff * crop.offsetY.coerceIn(0f, 1f)
                        sh = nh
                    }
                    // zoom adicional
                    val z = crop.zoom.coerceAtLeast(1f)
                    val dzW = sw - sw / z; val dzH = sh - sh / z
                    sx += dzW * 0.5f; sy += dzH * 0.5f
                    sw -= dzW; sh -= dzH
                }
                // keyframes de vídeo: transform dentro do canvas
                val localClip = (tlMs - r.tlStartMs) // ms no clipe (aprox p/ kf)
                val kf = KeyframeEval.eval(c.keyframes, localClip)
                val kx = kf?.x ?: 0.5f
                val ky = kf?.y ?: 0.5f
                val kScale = (kf?.scale ?: 1f) * keyScale
                val kRot = kf?.rot ?: 0f
                val kAlpha = ((kf?.alpha ?: 1f) * keyAlpha).toInt().coerceIn(0, 255)

                val sc = min(w.toFloat() / sw, outH.toFloat() / sh) * kScale
                val dw = sw * sc; val dh = sh * sc
                val dx = w * kx - dw / 2f
                val dy = outH * ky - dh / 2f
                canvas.translate(dx + dw / 2f, dy + dh / 2f)
                if (kRot != 0f) canvas.rotate(kRot)
                canvas.translate(-dw / 2f, -dh / 2f)

                val paint = if (kAlpha < 255) Paint(fitPaint).apply { alpha = kAlpha } else fitPaint
                // matriz de cor combinada (colorAdj + efeito de catálogo)
                val adj: ColorAdj? = c.colorAdj
                val fx = EffectCatalog.byId(c.effectId)
                val m1 = adj?.let { FrameFx.colorMatrix(it) }
                val cm = when {
                    m1 != null && fx?.cm != null -> FrameFx.mul(m1, fx.cm)
                    m1 != null -> m1
                    else -> fx?.cm
                }
                if (cm != null) {
                    val p2 = if (paint === fitPaint) Paint(paint) else paint
                    p2.colorFilter = android.graphics.ColorMatrixColorFilter(android.graphics.ColorMatrix(cm))
                    canvas.drawBitmap(src, null, android.graphics.RectF(0f, 0f, dw, dh), p2)
                } else {
                    canvas.drawBitmap(src, null, android.graphics.RectF(0f, 0f, dw, dh), paint)
                }
                canvas.restore()
                // vinheta + nitidez do color grading
                if (adj != null) {
                    if (adj.vignette > 0f) FrameFx.vignette(canvasBmp, adj.vignette)
                    if (adj.sharpness > 0f) FrameFx.sharpen(canvasBmp, adj.sharpness)
                }
            }

            fun compositePips(tAbsMs: Long) {
                if (pips.isEmpty()) return
                for (pip in pips) {
                    val c = pip.clip
                    if (tAbsMs < pip.tlStartMs || tAbsMs >= pip.tlEndMs) continue
                    val localTl = tAbsMs - pip.tlStartMs
                    val bmp: Bitmap? = if (pip.asset.kind == ClipKind.IMAGE) {
                        BitmapFactory.decodeFile(pip.asset.path)?.let { VideoPipeline.MediaLibraryLite.scaleDown(it, 1080) }
                    } else {
                        pipFrameAt(pip, localTl, max(w, outH))
                    }
                    if (bmp != null) {
                        val prepared = prepareFrame(bmp, pip, tAbsMs, tAbsMs, w, outH)
                        // rect do PIP (keyframes movem)
                        val kf = KeyframeEval.eval(c.keyframes, localTl)
                        val kx = kf?.x ?: 0.82f
                        val ky = kf?.y ?: 0.16f
                        val kScale = kf?.scale ?: 1f
                        val kRot = kf?.rot ?: 0f
                        val kAlpha = ((kf?.alpha ?: 1f) * 255).toInt()
                        val pw = w * 0.35f * kScale
                        val ph = pw * prepared.height / prepared.width.coerceAtLeast(1)
                        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
                            alpha = kAlpha.coerceIn(0, 255)
                        }
                        canvas.save()
                        canvas.translate(w * kx, outH * ky)
                        if (kRot != 0f) canvas.rotate(kRot)
                        // borda sutil
                        canvas.drawBitmap(prepared, null, RectF(-pw / 2, -ph / 2, pw / 2, ph / 2), paint)
                        canvas.drawRoundRect(RectF(-pw / 2, -ph / 2, pw / 2, ph / 2), 8f, 8f,
                            Paint().apply { style = Paint.Style.STROKE; strokeWidth = 3f; color = 0x66FFFFFF.toInt() })
                        canvas.restore()
                        if (prepared !== bmp) prepared.recycle()
                        if (pip.asset.kind == ClipKind.IMAGE) bmp.recycle()
                    }
                }
            }

            /** desenha o frame do PRÓXIMO clipe sobre a cauda deste (transição). */
            fun applyTransition(r: VideoClipRange, tlMs: Long) {
                val tr = r.clip.transition ?: return
                if (tr.kind == "none" || tr.durMs <= 60) return
                val idx = ranges.indexOf(r)
                if (idx < 0 || idx + 1 >= ranges.size) return
                val next = ranges[idx + 1]
                val transStart = r.tlEndMs - tr.durMs
                if (tlMs < transStart) return
                val progress = ((tlMs - transStart).toFloat() / tr.durMs).coerceIn(0f, 1f)
                val nextLocalTl = (tlMs - next.tlStartMs).coerceAtLeast(0L)
                val nextBmp = pipFrameAt(next, nextLocalTl, max(w, outH)) ?: return
                val prepared = prepareFrame(nextBmp, next, rangeStartMs + tlMs, tlMs, w, outH)
                val a = canvasBmp.copy(Bitmap.Config.ARGB_8888, false)
                val composed = FrameFx.transition(a, prepared, progress, tr.kind, w, outH)
                a.recycle()
                canvas.drawColor(Color.BLACK)
                canvas.drawBitmap(composed, 0f, 0f, null)
                composed.recycle()
                if (prepared !== nextBmp) prepared.recycle()
                if (next.asset.kind != ClipKind.IMAGE) nextBmp.recycle()
            }

            fun encode(bmp: Bitmap, ptsUs: Long) {
                if (ptsUs <= lastPtsUs) return
                var guard = 0
                while (!writer.write(bmp, ptsUs) && guard++ < 30) { }
                lastPtsUs = ptsUs
                doneFrames++
            }

            fun fillBlack(fromUs: Long, toUs: Long) {
                var t = fromUs
                while (t < toUs) {
                    canvas.drawColor(Color.BLACK)
                    compositePips(t / 1000 + rangeStartMs)
                    Overlays.drawAll(canvas, project, t / 1000 + rangeStartMs, w, outH)
                    encode(canvasBmp, t)
                    t += frameDurUs
                }
            }

            fun drawAndEncode(r: VideoClipRange, frameBmp: Bitmap, tlMs: Long) {
                val prepared = prepareFrame(frameBmp, r, rangeStartMs + tlMs, tlMs, w, outH)
                drawFitPrepared(prepared, r, rangeStartMs + tlMs, tlMs, 1f, 255)
                if (prepared !== frameBmp) prepared.recycle()
                // slow-mo: blending entre o frame anterior e este (interpolação visual)
                val pts = tlMs * 1000
                if (blending && lastPtsUs > 0 && pts - lastPtsUs > 2 * frameDurUs) {
                    if (lastFrameCopy == null && canvasBmp.isMutable) {
                        lastFrameCopy = canvasBmp.copy(Bitmap.Config.ARGB_8888, false)
                    }
                }
                compositePips(rangeStartMs + tlMs)
                Overlays.drawAll(canvas, project, rangeStartMs + tlMs, w, outH)
                // transição para o próximo clipe
                applyTransition(r, tlMs)
                if (blending && lastFrameCopy != null && lastPtsUs > 0 && pts - lastPtsUs > 2 * frameDurUs) {
                    val gap = ((pts - lastPtsUs) / frameDurUs).toInt()
                    val steps = gap.coerceIn(2, 6)
                    val blend = Bitmap.createBitmap(w, outH, Bitmap.Config.ARGB_8888)
                    val bc = Canvas(blend)
                    for (s in 1 until steps) {
                        val f = s.toFloat() / steps
                        val bpts = lastPtsUs + (pts - lastPtsUs) * s / steps
                        if (bpts <= lastPtsUs || bpts >= pts) continue
                        bc.drawBitmap(lastFrameCopy!!, 0f, 0f, null)
                        val ap = Paint().apply { alpha = (255 * f).toInt() }
                        bc.drawBitmap(canvasBmp, 0f, 0f, ap)
                        encode(blend, bpts)
                    }
                    blend.recycle()
                }
                encode(canvasBmp, pts)
                if (blending) {
                    lastFrameCopy?.recycle()
                    lastFrameCopy = canvasBmp.copy(Bitmap.Config.ARGB_8888, false)
                }
                if (doneFrames % 15 == 0) cb((doneFrames * 100 / (doneFrames + 300)).coerceIn(0, 99))
            }

            var cursorMs = 0L
            for (r in ranges) {
                if (r.tlStartMs > cursorMs + frameDurUs / 1000) {
                    fillBlack(cursorMs * 1000, r.tlStartMs * 1000)
                }
                val sm = speedMapFor(r.clip)

                if (r.clip.reverse && r.asset.kind == ClipKind.VIDEO) {
                    // ---------- reverse (v1.7.0) ----------
                    val cacheDir = File(out.parentFile, "rev_${r.clip.id}")
                    val rev = ReverseCache.extract(r.clip, r.asset.path, cacheDir, max(w, outH),
                        fps = 24, onProgress = { }, isCancelled = { false })
                    if (rev != null && rev.files.isNotEmpty()) {
                        val files = rev.files
                        val rate = (r.tlEndMs - r.tlStartMs).toFloat() / files.size
                        var tl = r.tlStartMs
                        var idx = files.size - 1
                        while (tl < r.tlEndMs && idx >= 0) {
                            val bmp = BitmapFactory.decodeFile(files[idx].absolutePath)
                            if (bmp != null) {
                                drawAndEncode(r, bmp, tl)
                                bmp.recycle()
                            }
                            idx--
                            tl += rate.toLong().coerceAtLeast(20)
                        }
                        // limpa cache
                        cacheDir.deleteRecursively()
                        cursorMs = max(cursorMs, r.tlEndMs)
                        continue
                    }
                    cacheDir.deleteRecursively()
                    // se falhou, cai no caminho normal
                }

                if (r.asset.kind == ClipKind.IMAGE) {
                    val bmp0 = BitmapFactory.decodeFile(r.asset.path)
                    if (bmp0 == null) {
                        cursorMs = max(cursorMs, r.tlEndMs)
                        continue
                    }
                    val bmp = bmp0
                    val scaled = VideoPipeline.MediaLibraryLite.scaleDown(bmp, max(w, outH))
                    val lenMs = r.tlEndMs - r.tlStartMs
                    var t = 0L
                    while (t < lenMs) {
                        val pts = (r.tlStartMs + t) * 1000
                        if (pts <= lastPtsUs) { t += frameDurUs / 1000; continue }
                        drawAndEncode(r, scaled, r.tlStartMs + t)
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
                            drawAndEncode(r, f.bitmap, tlMs)
                            f.bitmap.recycle()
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

            val ok = writer.finish()
            lastFrameCopy?.recycle()
            canvasBmp.recycle()
            blackBmp.recycle()
            pipCache.values.forEach { runCatching { it.close() } }
            pipCache.clear()
            if (!ok || doneFrames == 0) throw IllegalStateException("Falha ao codificar vídeo (codec)")
        } catch (e: Exception) {
            writer.abort()
            pipCache.values.forEach { runCatching { it.close() } }
            pipCache.clear()
            throw e
        }
        return max(lastPtsUs / 1000, 0)
    }

    // ---- leitores de PIP / transição (um por clipe, reusados entre frames) ----

    private class PipReader(val range: VideoClipRange, val reader: VideoPipeline.VideoFrameReader) {
        var lastBmp: Bitmap? = null
        var lastLocalSrcMs = Long.MIN_VALUE
        fun close() { runCatching { reader.close() }; lastBmp?.recycle(); lastBmp = null }
    }

    private val pipCache = HashMap<String, PipReader>()

    /** Frame do clipe em localTl (ms na timeline do clipe) — avança o leitor incrementalmente. */
    private fun pipFrameAt(range: VideoClipRange, localTl: Long, maxDim: Int): Bitmap? {
        if (range.asset.kind == ClipKind.IMAGE) return BitmapFactory.decodeFile(range.asset.path)
            ?.let { VideoPipeline.MediaLibraryLite.scaleDown(it, maxDim) }
        val dur = (range.clip.sourceOutMs - range.clip.sourceInMs).coerceAtLeast(1)
        val srcRate = dur.toDouble() / range.clip.durationMs.coerceAtLeast(1)
        val targetSrcMs = (range.srcInMs + localTl * srcRate).toLong()
        val st = pipCache.getOrPut(range.clip.id) {
            val reader = VideoPipeline.VideoFrameReader(range.asset.path,
                range.srcInMs * 1000, range.srcOutMs * 1000, maxDim)
            PipReader(range, reader)
        }
        try {
            if (st.lastBmp != null && targetSrcMs <= st.lastLocalSrcMs) return st.lastBmp
            while (st.reader.hasNext()) {
                val f = st.reader.next()
                st.lastBmp?.recycle()
                st.lastBmp = f.bitmap
                st.lastLocalSrcMs = f.ptsUs / 1000
                if (f.ptsUs / 1000 >= targetSrcMs) break
            }
            return st.lastBmp
        } catch (e: Exception) {
            return st.lastBmp
        }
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

    // ---------------- GIF ----------------

    /** Exporta trecho como GIF animado (paleta median-cut, LZW, streaming). */
    fun exportGif(
        project: Project,
        out: File,
        rangeStartMs: Long,
        rangeDurMs: Long,
        gifWidth: Int = 480,
        gifFps: Int = 12,
        onProgress: (Int) -> Unit = {},
        isCancelled: () -> Boolean = { false }
    ): File {
        val rangeEndMs = min(rangeStartMs + rangeDurMs, max(project.durationMs(), 1))
        val frameDurMs = 1000L / gifFps.coerceIn(5, 20)
        val baseRanges = mutableListOf<VideoClipRange>()
        for (c in project.videoClips()) {
            if (c.zIndex > 0) continue
            val asset = project.findAsset(c.assetId) ?: continue
            val cs = max(c.startMs, rangeStartMs)
            val ce = min(c.endMs, rangeEndMs)
            if (ce - cs < 100) continue
            val dur = (c.sourceOutMs - c.sourceInMs).coerceAtLeast(1)
            val srcRate = dur.toDouble() / c.durationMs.coerceAtLeast(1)
            val srcIn = (c.sourceInMs + (cs - c.startMs) * srcRate).toLong().coerceIn(0, dur)
            val srcOut = (c.sourceInMs + (ce - c.startMs) * srcRate).toLong().coerceIn(srcIn + 100, dur)
            baseRanges.add(VideoClipRange(c, asset, cs - rangeStartMs, ce - rangeStartMs, srcIn, srcOut))
        }
        if (baseRanges.isEmpty()) throw IllegalStateException("Nada para exportar (sem vídeo)")

        // amostra aspect do primeiro clipe
        var aspect = 16f / 9f
        for (r in baseRanges) if (r.asset.height > 0) { aspect = r.asset.width.toFloat() / r.asset.height; break }
        val h = (gifWidth / aspect).toInt().coerceAtLeast(120)

        val frameAt: (Long) -> Bitmap? = { tlMs ->
            val r = baseRanges.firstOrNull { tlMs in it.tlStartMs until it.tlEndMs }
            if (r == null) {
                null
            } else {
                val localTl = tlMs - r.tlStartMs
                val decoded: Bitmap? = if (r.asset.kind == ClipKind.IMAGE) {
                    BitmapFactory.decodeFile(r.asset.path)
                } else {
                    val sm = speedMapFor(r.clip)
                    val localSrc = inverseSpeed(sm, localTl, r.tlEndMs - r.tlStartMs)
                    var got: Bitmap? = null
                    val reader = VideoPipeline.VideoFrameReader(r.asset.path,
                        (r.srcInMs + localSrc) * 1000 - 500_000L, (r.srcInMs + localSrc) * 1000 + 500_000L, gifWidth)
                    try { if (reader.hasNext()) got = reader.next().bitmap } finally { reader.close() }
                    got
                }
                if (decoded == null) null
                else {
                    val scaled = VideoPipeline.MediaLibraryLite.scaleDown(decoded, maxOf(gifWidth, h))
                    if (scaled !== decoded) decoded.recycle()
                    scaled
                }
            }
        }

        // 1) amostras para a paleta
        val samples = mutableListOf<Bitmap>()
        val totalFrames = ((rangeEndMs - rangeStartMs) / frameDurMs).toInt()
        val sampleStep = max(1, totalFrames / 10)
        var fi = 0
        var t = rangeStartMs
        while (t < rangeEndMs) {
            if (fi % sampleStep == 0) {
                frameAt(t)?.let {
                    samples.add(Bitmap.createScaledBitmap(it, gifWidth, h, true))
                    if (it !== samples.last()) it.recycle()
                }
                if (samples.size >= 10) break
            }
            fi++; t += frameDurMs
        }
        if (samples.isEmpty()) samples.add(Bitmap.createBitmap(gifWidth, h, Bitmap.Config.ARGB_8888))

        // 2) streaming
        val gif = GifEncoder.StreamingGif(out, gifWidth, h, samples)
        samples.forEach { it.recycle() }
        try {
            var n = 0
            t = rangeStartMs
            while (t < rangeEndMs) {
                if (isCancelled()) throw CancelledException()
                val bmp = frameAt(t)
                if (bmp != null) {
                    gif.addFrame(bmp)
                    bmp.recycle()
                } else {
                    val black = Bitmap.createBitmap(gifWidth, h, Bitmap.Config.ARGB_8888)
                    gif.addFrame(black)
                    black.recycle()
                }
                n++
                onProgress((n * 100 / max(1, totalFrames)).coerceIn(0, 100))
                t += frameDurMs
            }
        } finally {
            gif.finish()
        }
        return out
    }

    /** inverso aproximado do speed map: tlLocal → localSrc (busca binária). */
    private fun inverseSpeed(sm: SpeedMap, tlLocalMs: Long, spanMs: Long): Long {
        var lo = 0L; var hi = spanMs * 8
        while (lo < hi) {
            val mid = (lo + hi) / 2
            if (sm.at(mid) < tlLocalMs) lo = mid + 1 else hi = mid
        }
        return lo
    }

    // ---------------- passada de áudio ----------------

    /**
     * v1.6.0 — mixagem em JANELAS de 30 s com AacStreamWriter: memória
     * constante. v1.7.0 — gain, fade in/out e eco por clipe.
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

                    // velocidade (feature 8): estica a fatia com WSOLA
                    if (c.kind == ClipKind.VIDEO && (c.speedCurve.isNotEmpty() || c.speed != 1f)) {
                        val localStart = srcIn - c.sourceInMs
                        s = Dsp.timeStretch(s) { posSec ->
                            SpeedCurve.speedAt(c, localStart + (posSec * 1000).toLong())
                        }
                        s = Dsp.resizeTo(s, 2, ((ce - cs) * sr / 1000).toInt())
                    }

                    Dsp.voiceFx(s, c.voiceFx)
                    if (c.denoise) Dsp.denoise(s, 0.6f)
                    Dsp.volume(s, c.volume * c.gain)

                    // fade in/out por clipe (v1.7.0)
                    val clipLocalStartMs = cs - c.startMs
                    val frames = s.size / 2
                    val fi = c.fadeInMs
                    val fo = c.fadeOutMs
                    if (fi > 0 || fo > 0) {
                        for (i in 0 until frames) {
                            val t = clipLocalStartMs + (i * 1000L / sr)
                            var mult = 1f
                            if (fi > 0 && t < fi) mult *= t.toFloat() / fi
                            if (fo > 0) {
                                val fromEnd = c.durationMs - t
                                if (fromEnd < fo) mult *= (fromEnd.coerceAtLeast(0)).toFloat() / fo
                            }
                            s[i * 2] *= mult; s[i * 2 + 1] *= mult
                        }
                    }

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

    /** Salva GIF na galeria (Imagens). */
    fun saveGifToGallery(context: Context, file: File, baseName: String): String? {
        return try {
            val name = "GalaxyCutAI_${baseName.replace(Regex("\\W"), "_").take(20)}_${System.currentTimeMillis()}.gif"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Images.Media.DISPLAY_NAME, name)
                    put(MediaStore.Images.Media.MIME_TYPE, "image/gif")
                    put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/GalaxyCut AI")
                    put(MediaStore.Images.Media.IS_PENDING, 1)
                }
                val resolver = context.contentResolver
                val uri: Uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return null
                resolver.openOutputStream(uri)?.use { o -> file.inputStream().use { it.copyTo(o) } }
                values.clear()
                values.put(MediaStore.Images.Media.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                uri.toString()
            } else {
                val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "GalaxyCut AI").apply { mkdirs() }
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
