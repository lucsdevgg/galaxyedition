package ai.galaxycut.app.editor

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.util.AttributeSet
import android.view.View

/**
 * Camada de overlays sobre o preview: texto, stickers, legendas e elementos
 * presos a rastros de tracking (feature 3) — mesma lógica do export.
 *
 * IMPORTANTE: precisa do construtor (Context, AttributeSet) porque é inflado
 * diretamente do fragment_editor.xml — sem ele o app crashava com
 * InflateException/NoSuchMethodException ao abrir qualquer projeto (v1.6.0).
 */
class OverlayLayer @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null
) : View(context, attrs) {

    var project: Project? = null
    var playheadMs: Long = 0L

    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER }
    private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x99000000.toInt() }
    private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE; strokeWidth = 4f; color = Color.BLACK
    }
    private val stickerCache = HashMap<String, Bitmap?>()

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val p = project ?: return
        val t = playheadMs
        for (c in p.overlayClips()) {
            if (t < c.startMs || t >= c.endMs) continue
            val local = t - c.startMs
            val alpha = overlayAlpha(local, c.durationMs)
            when (c.kind) {
                ClipKind.TEXT, ClipKind.SUBTITLE -> drawTextClip(canvas, c, alpha)
                ClipKind.STICKER -> drawSticker(canvas, c, alpha)
                else -> {}
            }
        }
    }

    /** posição na tela (normalizada) para o clipe em tMs — segue rastro quando preso. */
    fun normalizedPos(c: Clip, tMs: Long): Pair<Float, Float> {
        val path = c.trackPathId?.let { id -> project?.trackPaths?.firstOrNull { it.id == id } }
        if (path != null && path.points.isNotEmpty()) {
            val local = tMs - c.startMs
            val target = path.points.firstOrNull { it.tMs >= local } ?: path.points.last()
            val prev = path.points.lastOrNull { it.tMs <= local }
            val q = if (prev != null && target.tMs > prev.tMs) {
                val f = (local - prev.tMs).toFloat() / (target.tMs - prev.tMs).toFloat()
                TrackPoint(target.tMs,
                    prev.cx + (target.cx - prev.cx) * f,
                    prev.cy + (target.cy - prev.cy) * f,
                    prev.scale + (target.scale - prev.scale) * f)
            } else target
            return Pair(
                (q.cx + c.trackOffsetX).coerceIn(0f, 1f),
                (q.cy + c.trackOffsetY).coerceIn(0f, 1f)
            )
        }
        return Pair(0.5f, 0.5f)
    }

    private fun drawTextClip(canvas: Canvas, c: Clip, alpha: Int) {
        val w = width.toFloat(); val h = height.toFloat()
        val (nx, ny) = normalizedPos(c, playheadMs)
        textPaint.textSize = c.textSizeSp * resources.displayMetrics.scaledDensity * (w / 1080f).coerceIn(0.8f, 2f)
        textPaint.color = c.textColor
        textPaint.alpha = alpha
        textPaint.typeface = Typeface.DEFAULT_BOLD
        val x = nx * w
        val y = if (c.kind == ClipKind.SUBTITLE) h * 0.86f else ny * h
        if (c.kind == ClipKind.SUBTITLE) {
            val tw = textPaint.measureText(c.text)
            canvas.drawRect(x - tw / 2 - 16f, y - textPaint.textSize, x + tw / 2 + 16f, y + 10f, bgPaint)
        }
        canvas.drawText(c.text, x, y, textPaint)
    }

    private fun drawSticker(canvas: Canvas, c: Clip, alpha: Int) {
        val path = c.stickerAsset ?: return
        val bmp = stickerCache.getOrPut(path) {
            BitmapFactory.decodeFile(path)?.let { MediaLibrary.scaleDown(it, 300) }
        } ?: return
        val (nx, ny) = normalizedPos(c, playheadMs)
        val size = width * 0.18f
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.alpha = alpha }
        canvas.drawBitmap(bmp, null, RectF(nx * width - size / 2, ny * height - size / 2, nx * width + size / 2, ny * height + size / 2), paint)
    }

    /** fade simples de entrada/saída (300ms). */
    private fun overlayAlpha(localMs: Long, durMs: Long): Int {
        val fadeIn = (localMs / 300f).coerceIn(0f, 1f)
        val fadeOut = ((durMs - localMs) / 300f).coerceIn(0f, 1f)
        return (255 * minOf(fadeIn, fadeOut)).toInt()
    }

    private fun RectF(l: Float, t: Float, r: Float, b: Float) = android.graphics.RectF(l, t, r, b)
}
