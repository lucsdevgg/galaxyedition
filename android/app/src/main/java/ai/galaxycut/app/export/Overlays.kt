package ai.galaxycut.app.export

import ai.galaxycut.app.editor.Clip
import ai.galaxycut.app.editor.ClipKind
import ai.galaxycut.app.editor.Project
import ai.galaxycut.app.track.TrackInterp
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface

/**
 * Desenho de overlays no frame de export (feature 3): texto, stickers e
 * legendas — presos a rastros de tracking via TrackInterp, com fade 300ms.
 * Mesma aparência do OverlayLayer do preview.
 */
object Overlays {

    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER }
    private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x99000000.toInt() }
    private val stickerPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val stickerCache = HashMap<String, Bitmap?>()

    /** Desenha todos os overlays ativos em tMs (tempo absoluto da timeline). */
    fun drawAll(canvas: Canvas, project: Project, tMs: Long, canvasW: Int, canvasH: Int) {
        for (c in project.overlayClips()) {
            if (tMs < c.startMs || tMs >= c.endMs) continue
            val local = tMs - c.startMs
            // fade 300ms entrada/saída (mesma fórmula do OverlayLayer do preview)
            val fadeIn = local / 300f
            val fadeOut = (c.durationMs - local) / 300f
            val alpha = (255 * minOf(fadeIn, fadeOut).coerceIn(0f, 1f)).toInt()
            if (alpha <= 0) continue
            val (nx, ny) = normalizedPos(c, project, local)
            when (c.kind) {
                ClipKind.TEXT, ClipKind.SUBTITLE -> drawText(canvas, c, nx, ny, alpha, canvasW, canvasH)
                ClipKind.STICKER -> drawSticker(canvas, c, nx, ny, alpha, canvasW, canvasH)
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

    private fun drawText(canvas: Canvas, c: Clip, nx: Float, ny: Float, alpha: Int, w: Int, h: Int) {
        if (c.text.isEmpty()) return
        val sizePx = c.textSizeSp * 3f * (w / 1080f).coerceIn(0.5f, 3f)
        textPaint.textSize = sizePx
        textPaint.typeface = Typeface.DEFAULT_BOLD
        textPaint.alpha = alpha
        val x = nx * w
        val y = if (c.kind == ClipKind.SUBTITLE) h * 0.86f else (ny * h).coerceAtLeast(sizePx)
        if (c.kind == ClipKind.SUBTITLE) {
            val tw = textPaint.measureText(c.text)
            bgPaint.alpha = (alpha * 0.6f).toInt().coerceAtMost(180)
            canvas.drawRect(x - tw / 2 - sizePx * 0.4f, y - sizePx * 1.1f, x + tw / 2 + sizePx * 0.4f, y + sizePx * 0.3f, bgPaint)
        }
        textPaint.setShadowLayer(sizePx * 0.15f, 2f, 2f, 0x99000000)
        canvas.drawText(c.text, x, y, textPaint)
        textPaint.clearShadowLayer()
    }

    private fun drawSticker(canvas: Canvas, c: Clip, nx: Float, ny: Float, alpha: Int, w: Int, h: Int) {
        val path = c.stickerAsset ?: return
        val bmp = stickerCache.getOrPut(path) {
            BitmapFactory.decodeFile(path)?.let { VideoPipeline.MediaLibraryLite.scaleDown(it, 400) }
        } ?: return
        val size = w * 0.22f
        stickerPaint.alpha = alpha
        val cx = nx * w
        val cy = ny * h
        val dst = android.graphics.RectF(cx - size / 2, cy - size / 2, cx + size / 2, cy + size / 2)
        canvas.drawBitmap(bmp, null, dst, stickerPaint)
    }
}
