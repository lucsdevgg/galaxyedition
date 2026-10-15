package ai.galaxycut.app.export

import android.graphics.Bitmap
import android.graphics.Color
import java.io.File

/**
 * v1.7.0 — LUT 3D (.cube) para color grading profissional:
 * - parser do formato .cube (LUT_3D_SIZE + tabela, domínio 0..1)
 * - aplicação por interpolação trilinear em FloatArray compacto
 * - cache por caminho (o export processa milhares de frames)
 */
object Lut3D {

    class Cube(val size: Int, private val table: FloatArray) {
        // table[(r*N*N + g*N + b)*3] = r,g,b  (ordem do formato .cube: índice por (r,g,b))

        fun applyTo(src: Bitmap) {
            val w = src.width; val h = src.height
            val px = IntArray(w * h)
            src.getPixels(px, 0, w, 0, 0, w, h)
            val n = size
            val maxIdx = n - 1
            for (i in px.indices) {
                val p = px[i]
                val fr = Color.red(p) / 255f * maxIdx
                val fg = Color.green(p) / 255f * maxIdx
                val fb = Color.blue(p) / 255f * maxIdx
                val r0 = fr.toInt().coerceIn(0, maxIdx); val g0 = fg.toInt().coerceIn(0, maxIdx); val b0 = fb.toInt().coerceIn(0, maxIdx)
                val r1 = (r0 + 1).coerceAtMost(maxIdx); val g1 = (g0 + 1).coerceAtMost(maxIdx); val b1 = (b0 + 1).coerceAtMost(maxIdx)
                val dr = fr - r0; val dg = fg - g0; val db = fb - b0

                fun t(r: Int, g: Int, b: Int, ch: Int): Float = table[(r * n * n + g * n + b) * 3 + ch]
                fun lerp(a: Float, b: Float, f: Float) = a + (b - a) * f

                var outR = 0f; var outG = 0f; var outB = 0f
                for (ch in 0..2) {
                    val c000 = t(r0, g0, b0, ch); val c100 = t(r1, g0, b0, ch)
                    val c010 = t(r0, g1, b0, ch); val c110 = t(r1, g1, b0, ch)
                    val c001 = t(r0, g0, b1, ch); val c101 = t(r1, g0, b1, ch)
                    val c011 = t(r0, g1, b1, ch); val c111 = t(r1, g1, b1, ch)
                    val c00 = lerp(c000, c100, dr); val c10 = lerp(c010, c110, dr)
                    val c01 = lerp(c001, c101, dr); val c11 = lerp(c011, c111, dr)
                    val c0 = lerp(c00, c10, dg); val c1 = lerp(c01, c11, dg)
                    val v = lerp(c0, c1, db)
                    when (ch) {
                        0 -> outR = v; 1 -> outG = v; else -> outB = v
                    }
                }
                px[i] = Color.rgb(
                    (outR * 255f).toInt().coerceIn(0, 255),
                    (outG * 255f).toInt().coerceIn(0, 255),
                    (outB * 255f).toInt().coerceIn(0, 255))
            }
            src.setPixels(px, 0, w, 0, 0, w, h)
        }
    }

    private val cache = HashMap<String, Cube?>()

    /** Carrega (com cache). Retorna null se inválido. */
    fun load(path: String): Cube? {
        if (cache.containsKey(path)) return cache[path]
        val cube = runCatching { parse(File(path)) }.getOrNull()
        if (cache.size > 8) cache.clear()
        cache[path] = cube
        return cube
    }

    fun apply(path: String, bmp: Bitmap): Boolean {
        val cube = load(path) ?: return false
        cube.applyTo(bmp)
        return true
    }

    private fun parse(f: File): Cube? {
        if (!f.exists()) return null
        var size = 0
        var table: FloatArray? = null
        var idx = 0
        f.useLines { lines ->
            for (raw in lines) {
                val line = raw.trim()
                if (line.isEmpty() || line.startsWith("#")) continue
                if (line.startsWith("LUT_3D_SIZE")) {
                    size = line.substringAfter("LUT_3D_SIZE").trim().toIntOrNull() ?: 0
                    if (size in 2..128) table = FloatArray(size * size * size * 3)
                    continue
                }
                if (line.startsWith("TITLE") || line.startsWith("DOMAIN_") || line.startsWith("LUT_1D_SIZE")) continue
                val t = table ?: continue
                val parts = line.split(Regex("\\s+"))
                if (parts.size < 3) continue
                val r = parts[0].toFloatOrNull() ?: continue
                val g = parts[1].toFloatOrNull() ?: continue
                val b = parts[2].toFloatOrNull() ?: continue
                if (idx + 2 < t.size) {
                    t[idx] = r; t[idx + 1] = g; t[idx + 2] = b
                    idx += 3
                }
            }
        }
        if (size < 2 || table == null || idx < size * size * size * 3) return null
        return Cube(size, table!!)
    }
}
