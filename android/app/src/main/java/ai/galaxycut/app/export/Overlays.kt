package ai.galaxycut.app.export

import ai.galaxycut.app.editor.Clip
import ai.galaxycut.app.editor.ClipKind
import ai.galaxycut.app.editor.KeyframeEval
import ai.galaxycut.app.editor.Project
import ai.galaxycut.app.track.TrackInterp
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF

/**
 * Desenho de overlays no frame de export (feature 3 + v1.7.0):
 * texto, stickers e legendas — presos a rastros de tracking via TrackInterp,
 * COM keyframes de posição/escala/rotação/opacidade, animações de texto e
 * estilo avançado. Mesma aparência do OverlayLayer do preview.
 */
object Overlays {

    private val stickerPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val stickerCache = HashMap<String, Bitmap?>()
    private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x99000000.toInt() }

    /** Desenha todos os overlays ativos em tMs (tempo absoluto da timeline). */
    fun drawAll(canvas: Canvas, project: Project, tMs: Long, canvasW: Int, canvasH: Int) {
        for (c in project.overlayClips()) {
            if (tMs < c.startMs || tMs >= c.endMs) continue
            val local = tMs - c.startMs
            val fadeIn = local / 300f
            val fadeOut = (c.durationMs - local) / 300f
            var alpha = (255 * minOf(fadeIn, fadeOut).coerceIn(0f, 1f)).toInt()
            if (alpha <= 0) continue
            val (nx, ny) = normalizedPos(c, project, local)
            // keyframes (posição/escala/rot/alpha)
            var scale = 1f; var rot = 0f; var px = nx; var py = ny
            KeyframeEval.eval(c.keyframes, local)?.let { kv ->
                kv.alpha?.let { alpha = (alpha * it.coerceIn(0f, 1f)).toInt() }
                kv.x?.let { px = it }
                kv.y?.let { py = it }
                scale = kv.scale ?: 1f
                rot = kv.rot ?: 0f
            }
            if (alpha <= 0) continue
            when (c.kind) {
                ClipKind.TEXT, ClipKind.SUBTITLE -> drawText(canvas, c, px, py, alpha, canvasW, canvasH, local, scale, rot)
                ClipKind.STICKER -> drawSticker(canvas, c, px, py, alpha, canvasW, canvasH, scale, rot)
                else -> {}
            }
        }
    }

    /** posição normalizada; segue rastro quando preso (feature 3). */
    fun normalizedPos(c: Clip, project: Project, localMs: Long): Pair<Float, Float> {
        val path = c.trackPathId?.let { id -> project.trackPaths.firstOrNull { it.id == id } }
        if (path != null && path.points.isNotEmpty()) {
            return try {
                val q = TrackInterp(path.points).at(localMs)
                Pair((q.first + c.trackOffsetX).coerceIn(0f, 1f), (q.second + c.trackOffsetY).coerceIn(0f, 1f))
            } catch (e: Exception) {
                Pair(0.5f, 0.5f)
            }
        }
        return Pair(0.5f, 0.5f)
    }

    private fun drawText(canvas: Canvas, c: Clip, nx: Float, ny: Float, alpha: Int, w: Int, h: Int, localMs: Long, scale: Float, rot: Float) {
        if (c.text.isEmpty()) return
        val ts = c.textStyle
        val sizePx = c.textSizeSp * 3f * (w / 1080f).coerceIn(0.5f, 3f) * scale.coerceAtLeast(0.05f)
        val x = nx * w
        val y = if (c.kind == ClipKind.SUBTITLE) h * 0.86f else (ny * h).coerceAtLeast(sizePx)

        val stylePaint = Paint().apply { textAlign = Paint.Align.CENTER }
        // fundo da legenda
        if (c.kind == ClipKind.SUBTITLE) {
            val measure = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                textSize = sizePx; typeface = FancyText.typefaceFor(ts); textAlign = Paint.Align.CENTER
            }
            val tw = measure.measureText(c.text)
            bgPaint.alpha = (alpha * 0.6f).toInt().coerceAtMost(180)
            canvas.save()
            if (rot != 0f) canvas.rotate(rot, x, y)
            canvas.drawRect(x - tw / 2 - sizePx * 0.4f, y - sizePx * 1.1f, x + tw / 2 + sizePx * 0.4f, y + sizePx * 0.3f, bgPaint)
            canvas.restore()
        }
        canvas.save()
        if (rot != 0f) canvas.rotate(rot, x, y)
        FancyText.draw(canvas, c, ts, x, y, sizePx, alpha, w, localMs)
        canvas.restore()
    }

    private fun drawSticker(canvas: Canvas, c: Clip, nx: Float, ny: Float, alpha: Int, w: Int, h: Int, scale: Float, rot: Float) {
        val path = c.stickerAsset ?: return
        val bmp = stickerCache.getOrPut(path) {
            BitmapFactory.decodeFile(path)?.let { VideoPipeline.MediaLibraryLite.scaleDown(it, 400) }
        } ?: return
        val size = w * 0.22f * scale.coerceAtLeast(0.05f)
        stickerPaint.alpha = alpha
        val cx = nx * w
        val cy = ny * h
        canvas.save()
        canvas.translate(cx, cy)
        if (rot != 0f) canvas.rotate(rot)
        val dst = RectF(-size / 2, -size / 2, size / 2, size / 2)
        canvas.drawBitmap(bmp, null, dst, stickerPaint)
        canvas.restore()
    }
}
