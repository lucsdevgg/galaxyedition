package ai.galaxycut.app.export

import ai.galaxycut.app.editor.ChromaCfg
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color

/**
 * Chroma key / remoção de fundo por cor (feature 11) — implementação
 * por distância de cor com feather e supressão de spill, sem modelos IA.
 */
object ChromaKey {

    fun apply(src: Bitmap, cfg: ChromaCfg): Bitmap {
        val w = src.width
        val h = src.height
        val out = src.copy(Bitmap.Config.ARGB_8888, true) ?: return src
        val px = IntArray(w * h)
        out.getPixels(px, 0, w, 0, 0, w, h)

        val kr = Color.red(cfg.color) / 255f
        val kg = Color.green(cfg.color) / 255f
        val kb = Color.blue(cfg.color) / 255f
        val br = Color.red(cfg.bgColor) / 255f
        val bg = Color.green(cfg.bgColor) / 255f
        val bb = Color.blue(cfg.bgColor) / 255f
        val tol = cfg.tolerance.coerceIn(0.02f, 1f)
        val feather = cfg.feather.coerceIn(0.01f, 1f)
        val blurBg = cfg.bgMode == "blur"

        var blurPx: IntArray? = null
        var blurW = 0
        var blurH = 0
        if (blurBg) {
            val sw = (w / 12).coerceAtLeast(8)
            val sh = (h / 12).coerceAtLeast(8)
            val small = Bitmap.createScaledBitmap(src, sw, sh, true)
            val up = Bitmap.createScaledBitmap(small, w, h, true)
            small.recycle()
            blurPx = IntArray(w * h)
            up.getPixels(blurPx, 0, w, 0, 0, w, h)
            blurW = w; blurH = h
            up.recycle()
        }

        for (i in px.indices) {
            val c = px[i]
            val r = Color.red(c) / 255f
            val g = Color.green(c) / 255f
            val b = Color.blue(c) / 255f
            // distância ponderada (olho pesa verde)
            val d = kotlin.math.sqrt(
                0.9f * (r - kr) * (r - kr) + 1.2f * (g - kg) * (g - kg) + 0.9f * (b - kb) * (b - kb)
            )
            // alpha: 0 = fundo (dentro da tolerância), 1 = mantém
            val alpha = smoothstep(tol, tol + feather, d)

            if (alpha >= 1f) continue // pixel original intacto
            if (alpha <= 0f) {
                px[i] = when (cfg.bgMode) {
                    "black" -> Color.BLACK
                    "blur" -> blurPx?.get(i) ?: Color.BLACK
                    else -> Color.argb(255, (br * 255).toInt(), (bg * 255).toInt(), (bb * 255).toInt())
                }
            } else {
                // blend parcial + spill suppression simples
                var nr = r; var ng = g; var nb = b
                when {
                    kg > kr && kg > kb -> { // chave verde: reduz verde dominante
                        val m = (1f - alpha) * 0.5f
                        ng -= (g - kotlin.math.max(r, b)) * m
                    }
                    kb > kr && kb > kg -> { // chave azul
                        val m = (1f - alpha) * 0.5f
                        nb -= (b - kotlin.math.max(r, g)) * m
                    }
                }
                val bgColor: Int = when (cfg.bgMode) {
                    "black" -> Color.BLACK
                    "blur" -> blurPx?.get(i) ?: Color.BLACK
                    else -> Color.argb(255, (br * 255).toInt(), (bg * 255).toInt(), (bb * 255).toInt())
                }
                val outR = (nr.coerceIn(0f, 1f) * alpha + Color.red(bgColor) / 255f * (1 - alpha)) * 255f
                val outG = (ng.coerceIn(0f, 1f) * alpha + Color.green(bgColor) / 255f * (1 - alpha)) * 255f
                val outB = (nb.coerceIn(0f, 1f) * alpha + Color.blue(bgColor) / 255f * (1 - alpha)) * 255f
                px[i] = Color.argb(255, outR.toInt(), outG.toInt(), outB.toInt())
            }
        }
        out.setPixels(px, 0, w, 0, 0, w, h)
        if (blurPx != null) blurPx = null
        return out
    }

    private fun smoothstep(e0: Float, e1: Float, x: Float): Float {
        if (x <= e0) return 0f
        if (x >= e1) return 1f
        val t = (x - e0) / (e1 - e0)
        return t * t * (3f - 2f * t)
    }
}
