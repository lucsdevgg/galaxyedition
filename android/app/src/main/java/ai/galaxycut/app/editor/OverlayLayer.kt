package ai.galaxycut.app.editor

import ai.galaxycut.app.export.Overlays
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.View

/**
 * Camada de overlays sobre o preview: texto, stickers, legendas e elementos
 * presos a rastros de tracking (feature 3) + keyframes/estilos v1.7.0 —
 * usa Overlays.drawAll (o MESMO código do export, paridade total).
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

    private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE; strokeWidth = 4f; color = 0xFFFFC53D.toInt()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val p = project ?: return
        val t = playheadMs
        // mesmo desenho do export — paridade preview/export garantida
        Overlays.drawAll(canvas, p, t, width, height)
        // caixa do elemento selecionado (para mover com o dedo)
        val sel = selectedOverlay
        if (sel != null && t in sel.startMs until sel.endMs) {
            val (nx, ny) = Overlays.normalizedPos(sel, p, t - sel.startMs)
            val cx = nx * width; val cy = ny * height
            val s = width * 0.12f
            canvas.drawRect(RectF(cx - s, cy - s / 2, cx + s, cy + s / 2), strokePaint)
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

    var selectedOverlay: Clip? = null

    private fun RectF(l: Float, t: Float, r: Float, b: Float) = android.graphics.RectF(l, t, r, b)
}
