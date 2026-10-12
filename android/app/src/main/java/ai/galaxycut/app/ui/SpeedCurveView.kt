package ai.galaxycut.app.ui

import ai.galaxycut.app.editor.Clip
import ai.galaxycut.app.editor.SpeedPoint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.view.MotionEvent
import android.view.View
import kotlin.math.abs

/**
 * Editor gráfico da curva de velocidade (feature 8):
 * - toque no vazio: adiciona ponto de controle
 * - arraste: move o ponto
 * - toque longo: remove o ponto
 * Eixo X = tempo no clipe, eixo Y = velocidade (0.25x a 4x).
 */
class SpeedCurveView(context: Context, private val clip: Clip) : View(context) {

    private val pts = clip.speedCurve.map { it.copy() }.toMutableList()
    private var dragIndex = -1
    private var downX = 0f; private var downY = 0f; private var downAt = 0L

    private val gridPaint = Paint().apply { color = 0xFF2A2E42.toInt(); strokeWidth = 1f }
    private val axisPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF8A8F99.toInt(); textSize = 26f }
    private val curvePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFF4D6BFE.toInt(); style = Paint.Style.STROKE; strokeWidth = 5f
    }
    private val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFE5484D.toInt() }
    private val linePaint = Paint().apply { color = 0x664D6BFE.toInt(); strokeWidth = 2f }

    init {
        if (pts.isEmpty()) {
            pts.add(SpeedPoint(0L, 1f))
            pts.add(SpeedPoint(clip.durationMs.coerceAtLeast(1000), 1f))
        }
    }

    fun points(): List<SpeedPoint> = pts.sortedBy { it.timeMs }

    private val maxDur get() = clip.durationMs.coerceAtLeast(1).toFloat()
    private fun xToTime(x: Float): Long = ((x - padL) / (width - padL - padR) * maxDur).toLong().coerceIn(0, clip.durationMs)
    private fun yToSpeed(y: Float): Float = (1f - (y - padT) / (height - padT - padB)).coerceIn(0f, 1f)
        .let { (0.25f + it * 3.75f) } // 0.25x .. 4x
    private fun timeToX(t: Long): Float = padL + (t / maxDur) * (width - padL - padR)
    private fun speedToY(s: Float): Float = padT + (1f - (s - 0.25f) / 3.75f) * (height - padT - padB)

    private val padL = 70f; private val padT = 50f; private val padR = 30f; private val padB = 60f

    override fun onDraw(canvas: Canvas) {
        canvas.drawColor(Color.argb(255, 13, 14, 20))
        val w = width - padL - padR; val h = height - padT - padB
        // grade
        for (s in listOf(0.25f, 0.5f, 1f, 2f, 4f)) {
            val y = speedToY(s)
            canvas.drawLine(padL, y, width - padR, y, gridPaint)
            canvas.drawText("${s}x", 8f, y + 8f, axisPaint)
        }
        for (f in listOf(0f, 0.25f, 0.5f, 0.75f, 1f)) {
            val x = padL + f * w
            canvas.drawLine(x, padT, x, height - padB, gridPaint)
        }

        // curva
        val path = Path()
        val sorted = pts.sortedBy { it.timeMs }
        var first = true
        for (p in sorted) {
            val x = timeToX(p.timeMs); val y = speedToY(p.speed)
            if (first) { path.moveTo(x, y); first = false } else path.lineTo(x, y)
        }
        canvas.drawPath(path, curvePaint)

        // pontos + linhas verticais
        for ((i, p) in sorted.withIndex()) {
            val x = timeToX(p.timeMs); val y = speedToY(p.speed)
            canvas.drawLine(x, padT, x, height - padB, linePaint)
            canvas.drawCircle(x, y, if (i == dragIndex) 14f else 10f, dotPaint)
        }
        canvas.drawText("tempo →", width / 2f, height - 18f, axisPaint)
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        when (e.action) {
            MotionEvent.ACTION_DOWN -> {
                downX = e.x; downY = e.y; downAt = System.currentTimeMillis()
                dragIndex = hitPoint(e.x, e.y)
                if (dragIndex >= 0) parent?.requestDisallowInterceptTouchEvent(true)
            }
            MotionEvent.ACTION_MOVE -> {
                if (dragIndex >= 0) {
                    val sorted = pts.sortedBy { it.timeMs }
                    val p = sorted.getOrNull(dragIndex) ?: return true
                    val newT = xToTime(e.x)
                    // mantém ordem: limita entre vizinhos
                    val prevT = if (dragIndex > 0) sorted[dragIndex - 1].timeMs + 100 else 0L
                    val nextT = if (dragIndex < sorted.size - 1) sorted[dragIndex + 1].timeMs - 100 else clip.durationMs
                    // fix v1.6.0: vizinhos muito próximos geravam range vazio
                    // (IllegalArgumentException: Cannot coerce …) e crashavam o app
                    p.timeMs = if (prevT <= nextT) newT.coerceIn(prevT, nextT)
                               else newT.coerceIn(0L, clip.durationMs)
                    p.speed = yToSpeed(e.y).coerceIn(0.25f, 4f)
                    invalidate()
                }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                val elapsed = System.currentTimeMillis() - downAt
                val moved = abs(e.x - downX) + abs(e.y - downY)
                if (dragIndex >= 0) {
                    if (elapsed > 600 && moved < 24) {
                        // toque longo: remove (mantém ao menos 2 pontos)
                        val sorted = pts.sortedBy { it.timeMs }
                        if (sorted.size > 2) {
                            pts.remove(sorted[dragIndex])
                            // garante ponto no tempo 0
                            if (points().none { it.timeMs == 0L }) pts.add(SpeedPoint(0L, 1f))
                        }
                    }
                    dragIndex = -1
                    invalidate()
                } else if (elapsed < 400 && moved < 24) {
                    // toque: adiciona ponto
                    pts.add(SpeedPoint(xToTime(e.x), yToSpeed(e.y)))
                    dragIndex = -1
                    invalidate()
                }
            }
        }
        return true
    }

    private fun hitPoint(x: Float, y: Float): Int {
        val sorted = pts.sortedBy { it.timeMs }
        for ((i, p) in sorted.withIndex()) {
            if (abs(timeToX(p.timeMs) - x) < 44f && abs(speedToY(p.speed) - y) < 44f) return i
        }
        return -1
    }
}
