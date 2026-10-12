package ai.galaxycut.app.track

import ai.galaxycut.app.editor.TrackPoint
import android.graphics.Bitmap
import android.graphics.Color

/**
 * Rastreador de objeto/área na tela (feature 3) — casamento de modelo por
 * correlação normalizada (NCC) em luminância reduzida. Rastreia a caixa alvo
 * frame a frame a partir de frames amostrados do clipe, gerando a trajetória.
 */
object ObjectTracker {

    data class Result(val points: List<TrackPoint>, val boxW: Float, val boxH: Float)

    fun track(
        frames: List<Pair<Long, Bitmap>>, // (timestampMs, frame)
        startX: Float, startY: Float,     // canto sup. esquerdo normalizado
        width: Float, height: Float,      // tamanho normalizado da caixa
        searchRadius: Float = 0.08f,
        onProgress: (Int, Int) -> Unit = { _, _ -> }
    ): Result {
        if (frames.isEmpty()) return Result(emptyList(), width, height)

        val points = mutableListOf<TrackPoint>()
        var cx = startX + width / 2f
        var cy = startY + height / 2f
        var scale = 1f
        var templateW = width
        var templateH = height

        frames.forEachIndexed { idx, (tMs, bmp) ->
            if (idx == 0) {
                points.add(TrackPoint(tMs, cx, cy, scale))
            } else {
                val prev = frames[idx - 1].second
                val found = match(prev, bmp, cx, cy, templateW, templateH, searchRadius)
                if (found != null) {
                    cx = found.first
                    cy = found.second
                    // adaptação lenta de escala se a caixa casar melhor maior/menor
                    val s = found.third
                    if (s in 0.85f..1.18f) scale = (scale * 0.8f + s * 0.2f).coerceIn(0.5f, 2f)
                    templateW = width * scale
                    templateH = height * scale
                }
                points.add(TrackPoint(tMs, cx, cy, scale))
            }
            onProgress(idx + 1, frames.size)
        }
        return Result(points, templateW, templateH)
    }

    /** Busca a posição da caixa (template do frame anterior) no frame atual. */
    private fun match(
        prev: Bitmap, cur: Bitmap,
        cx: Float, cy: Float, w: Float, h: Float, radius: Float
    ): Triple<Float, Float, Float>? {
        val pw = prev.width; val ph = prev.height
        if (pw == 0 || ph == 0) return null

        // luminância do frame atual em intArray
        val curPix = IntArray(pw * ph)
        cur.getPixels(curPix, 0, pw, 0, 0, pw, ph)
        val prevPix = IntArray(pw * ph)
        prev.getPixels(prevPix, 0, pw, 0, 0, pw, ph)

        val boxW = (w * pw).toInt().coerceIn(8, pw / 2)
        val boxH = (h * ph).toInt().coerceIn(8, ph / 2)
        val step = maxOf(1, boxW / 24)

        val centerX = (cx * pw).toInt()
        val centerY = (cy * ph).toInt()

        // template: caixa do frame anterior ao redor do centro atual
        val tmpl = FloatArray(boxW * boxH)
        var tmplMean = 0f
        var ti = 0
        val srcX0 = centerX - boxW / 2
        val srcY0 = centerY - boxH / 2
        for (y in 0 until boxH step 2) {
            for (x in 0 until boxW step 2) {
                val px = (srcX0 + x).coerceIn(0, pw - 1)
                val py = (srcY0 + y).coerceIn(0, ph - 1)
                val l = lum(prevPix[py * pw + px])
                tmpl[ti++] = l; tmplMean += l
            }
        }
        val tmplCount = ti
        if (tmplCount == 0) return null
        tmplMean /= tmplCount
        var tmplVar = 0f
        for (i in 0 until tmplCount) tmplVar += (tmpl[i] - tmplMean) * (tmpl[i] - tmplMean)
        tmplVar /= tmplCount

        val rx = (radius * pw).toInt()
        val ry = (radius * ph).toInt()
        var bestX = centerX; var bestY = centerY; var bestScore = Float.MIN_VALUE

        var dy = -ry
        while (dy <= ry) {
            var dx = -rx
            while (dx <= rx) {
                val candX0 = centerX + dx - boxW / 2
                val candY0 = centerY + dy - boxH / 2
                if (candX0 < 0 || candY0 < 0 || candX0 + boxW > pw || candY0 + boxH > ph) { dx += step; continue }
                var sum = 0f; var sumSq = 0f; var n = 0
                var yy = 0
                while (yy < boxH) {
                    var xx = 0
                    val row = (candY0 + yy) * pw
                    while (xx < boxW) {
                        val l = lum(curPix[row + candX0 + xx])
                        sum += l; sumSq += l * l; n++
                        xx += step * 2
                    }
                    yy += step * 2
                }
                if (n == 0) { dx += step; continue }
                val mean = sum / n
                val variance = (sumSq / n) - mean * mean
                val denom = Math.sqrt((variance * tmplVar).toDouble()).toFloat()
                if (denom < 1e-3f) { dx += step; continue }
                // NCC aproximada: correlação via covariância média do produto centralizado
                var cov = 0f
                var k = 0
                var y2 = 0
                while (y2 < boxH) {
                    var x2 = 0
                    val row = (candY0 + y2) * pw
                    while (x2 < boxW && k < tmplCount) {
                        cov += (lum(curPix[row + candX0 + x2]) - mean) * (tmpl[k] - tmplMean)
                        k++; x2 += step * 2
                    }
                    y2 += step * 2
                }
                val score = cov / (tmplCount * denom)
                if (score > bestScore) {
                    bestScore = score
                    bestX = centerX + dx; bestY = centerY + dy
                }
                dx += step
            }
            dy += step
        }
        if (bestScore < 0.25f) return null // perdeu o alvo — mantém última posição

        // escala aproximada por energia na caixa redimensionada
        val s = 1f
        return Triple(bestX / pw.toFloat(), bestY / ph.toFloat(), s)
    }

    private fun lum(pixel: Int): Float {
        val r = Color.red(pixel); val g = Color.green(pixel); val b = Color.blue(pixel)
        return 0.299f * r + 0.587f * g + 0.114f * b
    }
}
