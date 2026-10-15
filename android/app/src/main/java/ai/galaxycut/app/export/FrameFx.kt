package ai.galaxycut.app.export

import ai.galaxycut.app.editor.ColorAdj
import ai.galaxycut.app.editor.MaskCfg
import android.graphics.Bitmap
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * v1.7.0 — efeitos por frame usados no export E na prévia:
 * - color grading completo via matriz 4x5 composta
 * - vinheta (RadialGradient) e nitidez (convolução 3x3)
 * - máscaras (círculo/retângulo/linha/espelho/livre) com feather
 * - efeitos de galeria: VHS, glitch, retro, blur, grain
 * - transições: dissolver, zoom, slide, glitch, flash, wipe
 * Tudo em Canvas puro — sem OpenGL, previsível em qualquer aparelho.
 */
object FrameFx {

    // ---------------- color grading (matriz 4x5) ----------------

    /** Compõe a matriz de cor do ColorAdj; null se identidade. */
    fun colorMatrix(a: ColorAdj): FloatArray? {
        if (a.isIdentity()) return null
        var m = identity()

        // brilho (add) e contraste
        if (a.brightness != 0f) {
            val add = a.brightness * 64f
            m = mul(m, floatArrayOf(
                1f, 0f, 0f, 0f, add,
                0f, 1f, 0f, 0f, add,
                0f, 0f, 1f, 0f, add,
                0f, 0f, 0f, 1f, 0f))
        }
        if (a.contrast != 0f) {
            val k = 1f + a.contrast * 0.8f
            val add = (1f - k) * 128f
            m = mul(m, floatArrayOf(
                k, 0f, 0f, 0f, add,
                0f, k, 0f, 0f, add,
                0f, 0f, k, 0f, add,
                0f, 0f, 0f, 1f, 0f))
        }
        if (a.saturation != 0f) m = mul(m, saturationM(1f + a.saturation))

        // temperatura/tint (ganho de canais)
        if (a.temperature != 0f || a.tint != 0f || a.rGain != 0f || a.gGain != 0f || a.bGain != 0f) {
            val r = 1f + a.temperature * 0.18f + a.rGain * 0.5f
            val g = 1f + a.tint * -0.12f + a.gGain * 0.5f
            val b = 1f - a.temperature * 0.18f + a.bGain * 0.5f
            m = mul(m, floatArrayOf(
                r.coerceIn(0.2f, 2.5f), 0f, 0f, 0f, 0f,
                0f, g.coerceIn(0.2f, 2.5f), 0f, 0f, 0f,
                0f, 0f, b.coerceIn(0.2f, 2.5f), 0f, 0f,
                0f, 0f, 0f, 1f, 0f))
        }

        // sombras/realces (aproximação: curva por ganho dependente do nível)
        if (a.shadows != 0f || a.highlights != 0f) {
            // aproximação por matriz: sombras = leve add; realces = leve redução de ganho nos claros
            val shAdd = a.shadows * 28f
            val hlGain = 1f - a.highlights * 0.15f
            m = mul(m, floatArrayOf(
                hlGain, 0f, 0f, 0f, shAdd,
                0f, hlGain, 0f, 0f, shAdd,
                0f, 0f, hlGain, 0f, shAdd,
                0f, 0f, 0f, 1f, 0f))
        }

        // rotação de matiz (hue) — matriz aproximada
        if (a.hue != 0f) m = mul(m, hueMatrix(a.hue))
        return if (m.contentEquals(identity())) null else m
    }

    private fun identity() = floatArrayOf(
        1f, 0f, 0f, 0f, 0f,
        0f, 1f, 0f, 0f, 0f,
        0f, 0f, 1f, 0f, 0f,
        0f, 0f, 0f, 1f, 0f)

    private fun saturationM(s: Float): FloatArray = floatArrayOf(
        0.213f + 0.787f * s, 0.715f - 0.715f * s, 0.072f - 0.072f * s, 0f, 0f,
        0.213f - 0.213f * s, 0.715f + 0.285f * s, 0.072f - 0.072f * s, 0f, 0f,
        0.213f - 0.213f * s, 0.715f - 0.715f * s, 0.072f + 0.928f * s, 0f, 0f,
        0f, 0f, 0f, 1f, 0f)

    private fun hueMatrix(deg: Float): FloatArray {
        val rad = Math.toRadians(deg.toDouble())
        val c = cos(rad).toFloat(); val s = sin(rad).toFloat()
        // rotação de matiz em torno do eixo cinza (aproximação padrão)
        return floatArrayOf(
            0.213f + c * 0.787f - s * 0.213f, 0.715f - c * 0.715f - s * 0.715f, 0.072f - c * 0.072f + s * 0.928f, 0f, 0f,
            0.213f - c * 0.213f + s * 0.143f, 0.715f + c * 0.285f + s * 0.140f, 0.072f - c * 0.072f - s * 0.283f, 0f, 0f,
            0.213f - c * 0.213f - s * 0.787f, 0.715f - c * 0.715f + s * 0.715f, 0.072f + c * 0.928f + s * 0.072f, 0f, 0f,
            0f, 0f, 0f, 1f, 0f)
    }

    fun mul(a: FloatArray, b: FloatArray): FloatArray {
        val out = FloatArray(20)
        for (row in 0 until 4) {
            for (col in 0 until 5) {
                var sum = 0f
                for (k in 0 until 4) sum += a[row * 5 + k] * b[k * 5 + col]
                if (col == 4) sum += a[row * 5 + 4]
                out[row * 5 + col] = sum
            }
        }
        return out
    }

    // ---------------- vinheta / nitidez / restauração ----------------

    private val vigPaint = Paint(Paint.ANTI_ALIAS_FLAG)

    fun vignette(bmp: Bitmap, amount: Float) {
        if (amount <= 0f) return
        val c = Canvas(bmp)
        val cx = bmp.width / 2f; val cy = bmp.height / 2f
        val radius = kotlin.math.sqrt(cx * cx + cy * cy)
        vigPaint.shader = RadialGradient(
            cx, cy, radius,
            intArrayOf(0x00000000, 0x00000000, ((amount.coerceIn(0f, 1f)) * 190).toInt() shl 24),
            floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
        c.drawRect(0f, 0f, bmp.width.toFloat(), bmp.height.toFloat(), vigPaint)
        vigPaint.shader = null
    }

    /** Nitidez via máscara de nitidez simples (blur diff) — usa convolução 3x3 por pixel. */
    fun sharpen(bmp: Bitmap, amount: Float) {
        if (amount <= 0f) return
        val w = bmp.width; val h = bmp.height
        val k = (amount.coerceIn(0f, 1f)) * 0.8f
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        val out = IntArray(w * h)
        for (y in 1 until h - 1) {
            for (x in 1 until w - 1) {
                val i = y * w + x
                val cR = Color.red(px[i]).toFloat(); val cG = Color.green(px[i]).toFloat(); val cB = Color.blue(px[i]).toFloat()
                var sumR = 0f; var sumG = 0f; var sumB = 0f
                for (dy in -1..1) for (dx in -1..1) {
                    if (dx == 0 && dy == 0) continue
                    val j = (y + dy) * w + (x + dx)
                    sumR += Color.red(px[j]); sumG += Color.green(px[j]); sumB += Color.blue(px[j])
                }
                sumR /= 8f; sumG /= 8f; sumB /= 8f
                val r = (cR + (cR - sumR) * k).toInt().coerceIn(0, 255)
                val g = (cG + (cG - sumG) * k).toInt().coerceIn(0, 255)
                val b = (cB + (cB - sumB) * k).toInt().coerceIn(0, 255)
                out[i] = Color.rgb(r, g, b)
            }
        }
        // bordas: copia original
        for (x in 0 until w) { out[x] = px[x]; out[(h - 1) * w + x] = px[(h - 1) * w + x] }
        for (y in 0 until h) { out[y * w] = px[y * w]; out[y * w + w - 1] = px[y * w + w - 1] }
        bmp.setPixels(out, 0, w, 0, 0, w, h)
    }

    /** Restauração IA (heurística): clareza — auto-níveis + redução de ruído leve + nitidez. */
    fun restore(bmp: Bitmap, amount: Float = 1f) {
        val w = bmp.width; val h = bmp.height
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        // histograma para auto-níveis (percentis 1 e 99)
        val hist = IntArray(256)
        for (p in px) hist[((Color.red(p) * 299 + Color.green(p) * 587 + Color.blue(p) * 114) / 1000)]++
        val total = px.size
        var acc = 0; var lo = 0; var hi = 255
        for (i in 0..255) { acc += hist[i]; if (acc > total * 0.01) { lo = i; break } }
        acc = 0
        for (i in 255 downTo 0) { acc += hist[i]; if (acc > total * 0.01) { hi = i; break } }
        if (hi - lo < 24) return // já contrastada
        val scale = 255f / (hi - lo)
        val amt = amount.coerceIn(0f, 1f)
        for (i in px.indices) {
            var r = Color.red(px[i]).toFloat(); var g = Color.green(px[i]).toFloat(); var b = Color.blue(px[i]).toFloat()
            // auto-níveis
            r = ((r - lo) * scale).coerceIn(0f, 255f)
            g = ((g - lo) * scale).coerceIn(0f, 255f)
            b = ((b - lo) * scale).coerceIn(0f, 255f)
            // redução de ruído leve: mediana aproximada com média dos 4 vizinhos quando difere pouco
            // (custo alto por pixel — aplicada só quando amount > 0)
            if (amt > 0.5f && i > w && i < px.size - w) {
                val j = i - w; val k2 = i - 1
                val avgR = (Color.red(px[j]) + Color.red(px[k2])) / 2f
                val avgG = (Color.green(px[j]) + Color.green(px[k2])) / 2f
                val avgB = (Color.blue(px[j]) + Color.blue(px[k2])) / 2f
                if (abs(r - avgR) < 14 && abs(g - avgG) < 14 && abs(b - avgB) < 14) {
                    r = r * 0.7f + avgR * 0.3f; g = g * 0.7f + avgG * 0.3f; b = b * 0.7f + avgB * 0.3f
                }
            }
            px[i] = Color.rgb(r.toInt(), g.toInt(), b.toInt())
        }
        bmp.setPixels(px, 0, w, 0, 0, w, h)
        sharpen(bmp, 0.4f * amt)
    }

    // ---------------- máscaras com feather ----------------

    /** Aplica a máscara: pixels fora da forma mostram [bg] (ou preto). */
    fun applyMask(src: Bitmap, mask: MaskCfg, bg: Bitmap?): Bitmap {
        val w = src.width; val h = src.height
        // 1) máscara de alpha (ALPHA_8)
        val maskBmp = Bitmap.createBitmap(w, h, Bitmap.Config.ALPHA_8)
        val mc = Canvas(maskBmp)
        val shapePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
        val featherPx = max(4f, mask.feather * min(w, h) * 0.9f)
        if (featherPx > 1f) shapePaint.maskFilter = BlurMaskFilter(featherPx, BlurMaskFilter.Blur.NORMAL)
        val cx = mask.cx * w; val cy = mask.cy * h
        val rx = mask.rx * w; val ry = mask.ry * h
        mc.save()
        mc.rotate(mask.rot, cx, cy)
        when (mask.kind) {
            "rect" -> mc.drawRoundRect(RectF(cx - rx, cy - ry, cx + rx, cy + ry), featherPx * 0.5f, featherPx * 0.5f, shapePaint)
            "line" -> {
                // faixa horizontal girada
                val half = ry.coerceAtLeast(2f)
                mc.drawRoundRect(RectF(0f, cy - half, w.toFloat(), cy + half), half, half, shapePaint)
            }
            "mirror" -> {
                // máscara em faixa que espelha: mostra só a metade esquerda espelhada
                mc.drawRect(0f, 0f, cx, h.toFloat(), shapePaint)
            }
            "free" -> {
                if (mask.points.size >= 4) {
                    val path = android.graphics.Path()
                    path.moveTo(mask.points[0] * w, mask.points[1] * h)
                    var i = 2
                    while (i + 1 < mask.points.size) {
                        path.lineTo(mask.points[i] * w, mask.points[i + 1] * h)
                        i += 2
                    }
                    path.close()
                    mc.drawPath(path, shapePaint)
                } else {
                    mc.drawCircle(cx, cy, rx, shapePaint)
                }
            }
            else -> mc.drawCircle(cx, cy, rx, shapePaint)
        }
        mc.restore()

        // 2) compõe: fundo + recorte
        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)
        if (bg != null) c.drawBitmap(bg, 0f, 0f, null)
        else c.drawColor(Color.BLACK)
        val cut = src.copy(Bitmap.Config.ARGB_8888, true)
        val cc = Canvas(cut)
        val xf = Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN) }
        if (mask.invert) {
            // inverte: apaga dentro da forma
            val inv = Bitmap.createBitmap(w, h, Bitmap.Config.ALPHA_8)
            val ic = Canvas(inv)
            ic.drawColor(Color.WHITE)
            val clear = Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_OUT) }
            ic.save(); ic.rotate(mask.rot, cx, cy)
            when (mask.kind) {
                "rect" -> ic.drawRoundRect(RectF(cx - rx, cy - ry, cx + rx, cy + ry), featherPx * 0.5f, featherPx * 0.5f, clear)
                "line" -> { val half = ry.coerceAtLeast(2f); ic.drawRoundRect(RectF(0f, cy - half, w.toFloat(), cy + half), half, half, clear) }
                "mirror" -> ic.drawRect(0f, 0f, cx, h.toFloat(), clear)
                else -> ic.drawCircle(cx, cy, rx, clear)
            }
            ic.restore()
            cc.drawBitmap(inv, 0f, 0f, xf); inv.recycle()
        } else {
            cc.drawBitmap(maskBmp, 0f, 0f, xf)
        }
        xf.xfermode = null
        c.drawBitmap(cut, 0f, 0f, null)
        cut.recycle(); maskBmp.recycle()
        return out
    }

    // ---------------- galeria de efeitos (VHS, glitch, retro, blur) ----------------

    /** VHS: deslocamento de croma + scanlines + ondulação por linha. */
    fun vhs(bmp: Bitmap, tMs: Long) {
        val w = bmp.width; val h = bmp.height
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        val out = IntArray(w * h)
        val shift = 4 + (sin(tMs / 300.0) * 3).toInt()
        val phase = tMs / 120f
        for (y in 0 until h) {
            val wob = (sin(phase + y * 0.15) * 2.5).toInt()
            for (x in 0 until w) {
                val i = y * w + x
                val rX = (x + shift + wob).coerceIn(0, w - 1)
                val bX = (x - shift + wob).coerceIn(0, w - 1)
                val r = Color.red(px[y * w + rX])
                val g = Color.green(px[i])
                val b = Color.blue(px[y * w + bX])
                val scan = if (y % 3 == 0) 0.82f else 1f
                out[i] = Color.rgb((r * scan).toInt(), (g * scan).toInt(), (b * scan).toInt())
            }
        }
        bmp.setPixels(out, 0, w, 0, 0, w, h)
    }

    /** Glitch: fatias horizontais deslocadas + canal vermelho defasado. */
    fun glitch(bmp: Bitmap, tMs: Long) {
        val w = bmp.width; val h = bmp.height
        val c = Canvas(bmp)
        val randSeed = (tMs / 90L)
        val sliceH = max(6, h / 26)
        val paint = Paint(Paint.FILTER_BITMAP_FLAG)
        var y = 0
        var n = 0
        while (y < h) {
            val sh = ((abs(sin(randSeed * 12.9898 + n * 78.233)) * sliceH * 2).toInt()).coerceIn(2, sliceH * 2)
            val off = ((abs(cos(randSeed * 3.7 + n * 1.3)) * w * 0.08)).toInt() * (if (n % 2 == 0) 1 else -1)
            val slice = Bitmap.createBitmap(bmp, 0, y.coerceAtMost(h - 1), w, sh.coerceAtMost(h - y))
            c.drawBitmap(slice, off.toFloat(), y.toFloat(), paint)
            slice.recycle()
            y += sh; n++
        }
        // canal vermelho deslocado
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        val shift = 6
        for (yy in 0 until h) {
            for (xx in 0 until w) {
                val i = yy * w + xx
                val rs = (xx + shift).coerceIn(0, w - 1)
                val r = Color.red(px[yy * w + rs])
                px[i] = Color.rgb(r, Color.green(px[i]), Color.blue(px[i]))
            }
        }
        bmp.setPixels(px, 0, w, 0, 0, w, h)
    }

    /** Retro: dithering leve + paleta reduzida (posteriza) + grain. */
    fun retro(bmp: Bitmap, tMs: Long) {
        val w = bmp.width; val h = bmp.height
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        val levels = 5
        val step = 255f / (levels - 1)
        val seed = tMs
        for (i in px.indices) {
            val r = (Math.round(Color.red(px[i]) / step) * step).toInt().coerceIn(0, 255)
            val g = (Math.round(Color.green(px[i]) / step) * step).toInt().coerceIn(0, 255)
            val b = (Math.round(Color.blue(px[i]) / step) * step).toInt().coerceIn(0, 255)
            val grain = (((i * 2654435761L + seed) % 7) - 3).toInt()
            px[i] = Color.rgb((r + grain).coerceIn(0, 255), (g + grain).coerceIn(0, 255), (b + grain).coerceIn(0, 255))
        }
        bmp.setPixels(px, 0, w, 0, 0, w, h)
    }

    /** Grain (ruído de filme). */
    fun grain(bmp: Bitmap, tMs: Long, amount: Float = 0.5f) {
        val w = bmp.width; val h = bmp.height
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        val a = (amount * 18).toInt()
        for (i in px.indices) {
            val n = (((i * 73856093L) xor (tMs * 19349663L)) % (a * 2 + 1) - a).toInt()
            px[i] = Color.rgb(
                (Color.red(px[i]) + n).coerceIn(0, 255),
                (Color.green(px[i]) + n).coerceIn(0, 255),
                (Color.blue(px[i]) + n).coerceIn(0, 255))
        }
        bmp.setPixels(px, 0, w, 0, 0, w, h)
    }

    /** Blur gaussiano aproximado (box blur 2 passadas). */
    fun blur(bmp: Bitmap, radius: Int = 4) {
        val w = bmp.width; val h = bmp.height
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        val tmp = IntArray(w * h)
        val r = radius.coerceIn(1, 12)
        // horizontal
        for (y in 0 until h) {
            for (x in 0 until w) {
                var sr = 0; var sg = 0; var sb = 0; var n = 0
                for (d in -r..r) {
                    val xx = (x + d).coerceIn(0, w - 1)
                    val p = px[y * w + xx]
                    sr += Color.red(p); sg += Color.green(p); sb += Color.blue(p); n++
                }
                tmp[y * w + x] = Color.rgb(sr / n, sg / n, sb / n)
            }
        }
        // vertical
        for (y in 0 until h) {
            for (x in 0 until w) {
                var sr = 0; var sg = 0; var sb = 0; var n = 0
                for (d in -r..r) {
                    val yy = (y + d).coerceIn(0, h - 1)
                    val p = tmp[yy * w + x]
                    sr += Color.red(p); sg += Color.green(p); sb += Color.blue(p); n++
                }
                px[y * w + x] = Color.rgb(sr / n, sg / n, sb / n)
            }
        }
        bmp.setPixels(px, 0, w, 0, 0, w, h)
    }

    // ---------------- transições ----------------

    /** Compõe frame A saindo com frame B entrando (progress 0..1). Devolve NOVO bitmap. */
    fun transition(a: Bitmap, b: Bitmap, progress: Float, kind: String, w: Int, h: Int): Bitmap {
        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)
        val p = progress.coerceIn(0f, 1f)
        val paint = Paint(Paint.FILTER_BITMAP_FLAG)
        val da = RectF(0f, 0f, w.toFloat(), h.toFloat())
        val db = RectF(0f, 0f, w.toFloat(), h.toFloat())
        when (kind) {
            "zoom" -> {
                // A cresce e some, B entra de longe
                val sa = 1f + p * 0.6f
                val cw = w * sa; val ch = h * sa
                val pa = Paint(paint).apply { alpha = ((1f - p) * 255).toInt() }
                c.drawBitmap(a, null, RectF((w - cw) / 2f, (h - ch) / 2f, (w + cw) / 2f, (h + ch) / 2f), pa)
                val sb = 1.6f - p * 0.6f
                val cw2 = w * sb; val ch2 = h * sb
                val pb = Paint(paint).apply { alpha = (p * 255).toInt() }
                c.drawBitmap(b, null, RectF((w - cw2) / 2f, (h - ch2) / 2f, (w + cw2) / 2f, (h + ch2) / 2f), pb)
                return out
            }
            "slide" -> {
                c.drawBitmap(a, null, RectF(-w * p, 0f, w - w * p, h.toFloat()), paint)
                c.drawBitmap(b, null, RectF(w - w * p, 0f, w * 2 - w * p, h.toFloat()), paint)
                return out
            }
            "wipe" -> {
                c.drawBitmap(a, null, da, paint)
                c.save()
                c.clipRect(0f, 0f, w * p, h.toFloat())
                c.drawBitmap(b, null, db, paint)
                c.restore()
                return out
            }
            "flash" -> {
                c.drawBitmap(a, null, da, paint)
                val pb = Paint(paint).apply { alpha = (p * 255).toInt() }
                c.drawBitmap(b, null, db, pb)
                if (p in 0.25f..0.75f) {
                    val fl = Paint().apply { color = Color.WHITE; alpha = (255 * (1f - abs(p - 0.5f) * 4f)).toInt().coerceIn(0, 255) }
                    c.drawRect(0f, 0f, w.toFloat(), h.toFloat(), fl)
                }
                return out
            }
            "glitch" -> {
                c.drawBitmap(a, null, da, paint)
                val pb = Paint(paint).apply { alpha = (p * 255).toInt() }
                // B entra em fatias deslocadas
                val slices = 8
                for (i in 0 until slices) {
                    val sy = h * i / slices
                    val sh = h / slices
                    val off = (abs(sin(p * 20 + i)) * w * 0.12 * (1 - p)).toInt()
                    c.save()
                    c.clipRect(0f, sy.toFloat(), w.toFloat(), (sy + sh).toFloat())
                    c.drawBitmap(b, null, RectF(off.toFloat(), sy.toFloat(), (w + off).toFloat(), (sy + sh).toFloat()), pb)
                    c.restore()
                }
                return out
            }
            else -> { // crossfade
                c.drawBitmap(a, null, da, paint)
                val fade = Paint(paint).apply { alpha = (p * 255).toInt() }
                c.drawBitmap(b, null, db, fade)
                return out
            }
        }
    }
}
