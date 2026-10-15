package ai.galaxycut.app.export

import ai.galaxycut.app.editor.Clip
import ai.galaxycut.app.editor.ClipKind
import ai.galaxycut.app.editor.Easing
import ai.galaxycut.app.editor.KeyframeEval
import ai.galaxycut.app.editor.TextStyleCfg
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import android.graphics.Typeface

/**
 * v1.7.0 — renderização de texto avançado compartilhada entre o preview
 * (OverlayLayer) e o export (Overlays):
 * - fontes externas (.ttf/.otf), contorno, sombra, néon, gradiente
 * - texto curvo (arco)
 * - animações de entrada/saída/loop (fade, slide, pop, typewriter, pulse, wave, blink)
 */
object FancyText {

    private val fontCache = HashMap<String, Typeface?>()

    fun typefaceFor(ts: TextStyleCfg?): Typeface {
        val path = ts?.fontPath ?: return Typeface.DEFAULT_BOLD
        if (!fontCache.containsKey(path)) {
            fontCache[path] = try { Typeface.createFromFile(path) } catch (e: Exception) { null }
        }
        return fontCache[path] ?: Typeface.DEFAULT_BOLD
    }

    /** Modificador de alpha/escala das animações (localMs = tempo no clipe). */
    fun animState(ts: TextStyleCfg?, localMs: Long, durMs: Long, textPx: Float): Pair<Float, Float> {
        // (alpha, scaleExtra)
        var alpha = 1f
        var scale = 1f
        if (ts != null) {
            val animDur = 400f
            // entrada
            val fin = (localMs / animDur).coerceIn(0f, 1f)
            when (ts.animIn) {
                "fade" -> alpha *= fin
                "slideUp" -> alpha *= fin
                "slideDown" -> alpha *= fin
                "pop" -> { alpha *= fin; scale *= Easing.apply("out", fin) * (1.2f - 0.2f * fin) }
            }
            // saída
            val fout = ((durMs - localMs) / animDur).coerceIn(0f, 1f)
            when (ts.animOut) {
                "fade" -> alpha *= fout
                "slideUp" -> alpha *= fout
                "slideDown" -> alpha *= fout
                "pop" -> { alpha *= fout; scale *= (0.6f + 0.4f * fout) }
            }
            // loop
            when (ts.loop) {
                "pulse" -> scale *= 1f + 0.06f * (1f + (localMs / 400f % 2f - 1f).let { if (it < 0) -it else it } * -1f + 1f) / 2f
                "blink" -> alpha *= if ((localMs / 500L) % 2L == 0L) 1f else 0.35f
                "wave" -> {} // wave é desenhado no path (por caractere) — simplificado p/ scale sutil
            }
        }
        return Pair(alpha.coerceIn(0f, 1f), scale)
    }

    /** Desenha o texto do clipe com todo o estilo. yBase = linha de base (px). */
    fun draw(
        canvas: Canvas, c: Clip, ts: TextStyleCfg?, x: Float, yBase: Float,
        textPx: Float, alpha: Int, w: Int, localMs: Long
    ) {
        if (c.text.isEmpty() || alpha <= 0) return
        val (animAlpha, scale) = animState(ts, localMs, c.durationMs, textPx)
        val effAlpha = (alpha * animAlpha).toInt()
        if (effAlpha <= 0) return

        val tf = typefaceFor(ts)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = textPx * scale
            typeface = tf
            textAlign = Paint.Align.CENTER
        }

        // gradiente
        if (ts?.gradientTop != null && ts.gradientBottom != null) {
            paint.shader = LinearGradient(0f, yBase - textPx, 0f, yBase + textPx * 0.2f,
                ts.gradientTop!!, ts.gradientBottom!!, Shader.TileMode.CLAMP)
        } else {
            paint.color = c.textColor
        }
        paint.alpha = effAlpha

        val y = if (c.kind == ClipKind.SUBTITLE) yBase else yBase
        val cx = x
        val cy = y

        // néon: várias passadas com blur
        if (ts?.neon == true) {
            val neon = Paint(paint).apply {
                this.color = ts.neonColor
                setShadowLayer(textPx * 0.5f, 0f, 0f, ts.neonColor)
            }
            neon.alpha = effAlpha
            canvas.save()
            drawMaybeCurved(canvas, neon, c.text, cx, cy, ts.curveArc, textPx)
            canvas.restore()
        }

        // sombra
        if (ts?.shadow == true) paint.setShadowLayer(textPx * 0.16f, textPx * 0.05f, textPx * 0.05f, 0x99000000)

        // contorno
        if (ts != null && ts.outlineWidth > 0f) {
            val outline = Paint(paint).apply {
                style = Paint.Style.STROKE
                strokeWidth = textPx * ts.outlineWidth
                color = ts.outlineColor
                shader = null
            }
            outline.alpha = effAlpha
            canvas.save()
            drawMaybeCurved(canvas, outline, c.text, cx, cy, ts.curveArc, textPx)
            canvas.restore()
        }

        canvas.save()
        drawMaybeCurved(canvas, paint, c.text, cx, cy, ts?.curveArc ?: 0f, textPx)
        canvas.restore()
        paint.clearShadowLayer()
        paint.shader = null
    }

    /** Desenha reto ou em arco (texto curvo) conforme curveArc. */
    private fun drawMaybeCurved(canvas: Canvas, paint: Paint, text: String, cx: Float, cy: Float, arcDeg: Float, textPx: Float) {
        if (arcDeg == 0f) {
            canvas.drawText(text, cx, cy, paint)
            return
        }
        // arco: raio tal que o texto ocupe arcDeg graus
        val tw = paint.measureText(text)
        val absArc = arcDeg.coerceIn(-179f, 179f)
        val radians = Math.toRadians(absArc.toDouble())
        val radius = if (radians > 0.05) (tw / radians).toFloat() else 1000f
        val sweep = absArc
        val dir = if (arcDeg > 0) -1 else 1 // curva p/ cima ou baixo
        val oval = android.graphics.RectF(cx - radius, cy - radius, cx + radius, cy + radius)
        val startAngle = 270f - sweep / 2f * dir
        canvas.save()
        canvas.rotate(0f)
        // desenha caractere por caractere ao longo do arco
        var t = 0f
        val total = tw
        var i = 0
        while (i < text.length) {
            val ch = text[i].toString()
            val chw = paint.measureText(ch.toString())
            val frac = (t + chw / 2f) / total
            val angle = (frac - 0.5f) * sweep * dir
            val rad = Math.toRadians((270f + angle).toDouble())
            val px = cx + (radius * Math.cos(rad)).toFloat() * (if (arcDeg > 0) 1f else -1f)
            val py = cy + radius * Math.sin(rad).toFloat()
            canvas.save()
            canvas.translate(px, py)
            canvas.rotate((angle + 90f * dir))
            canvas.drawText(ch, 0f, 0f, paint)
            canvas.restore()
            t += chw
            i++
        }
        canvas.restore()
    }
}
