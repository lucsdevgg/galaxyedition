package ai.galaxycut.app.ai

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import java.io.File

/**
 * v1.7.0 — Recorte de Fundo por IA (AI Cutout):
 * 1. Motor ML Kit Selfie Segmentation (modelo neural no aparelho, offline)
 *    quando disponível — máscara de pessoa por confiança.
 * 2. Fallback heurístico (sem GMS/modelo): separa sujeito do fundo por
 *    cor de borda + saliência central + detecção de contorno suave.
 * Resultado: máscara de alpha aplicada no frame (fundo vira transparente,
 * recebe a cor/blur escolhidos no export).
 */
object Cutout {

    private var segmenter: com.google.mlkit.vision.segmentation.Segmenter? = null
    private var mlkitFailed = false

    @Synchronized
    private fun obtainSegmenter(ctx: Context): com.google.mlkit.vision.segmentation.Segmenter? {
        if (mlkitFailed) return null
        if (segmenter != null) return segmenter
        segmenter = try {
            val opts = com.google.mlkit.vision.segmentation.selfie.SelfieSegmenterOptions.Builder()
                .setDetectorMode(com.google.mlkit.vision.segmentation.selfie.SelfieSegmenterOptions.SINGLE_IMAGE_MODE)
                .build()
            com.google.mlkit.vision.segmentation.Segmentation.getClient(opts)
        } catch (e: Throwable) {
            mlkitFailed = true
            null
        }
        return segmenter
    }

    /** Aplica o cutout no bitmap: fundo → transparente (alpha 0). In place. */
    fun applyInPlace(context: Context, bmp: Bitmap): Boolean {
        val mask = maskFor(context, bmp) ?: return false
        blendAlpha(bmp, mask)
        return true
    }

    /** Gera a máscara (ARGB, canal alpha = confiança de pessoa) do tamanho do frame. */
    fun maskFor(context: Context, bmp: Bitmap): Bitmap? {
        // 1) tenta ML Kit
        val seg = obtainSegmenter(context)
        if (seg != null) {
            try {
                val input = com.google.mlkit.vision.common.InputImage.fromBitmap(bmp, 0)
                val result: com.google.mlkit.vision.segmentation.SegmentationMask =
                    com.google.android.gms.tasks.Tasks.await(
                        seg.process(input), 8L, java.util.concurrent.TimeUnit.SECONDS
                    )
                val buf = result.buffer
                val mw = result.width
                val mh = result.height
                val mask = Bitmap.createBitmap(bmp.width, bmp.height, Bitmap.Config.ARGB_8888)
                val small = Bitmap.createBitmap(mw, mh, Bitmap.Config.ARGB_8888)
                val px = IntArray(mw * mh)
                for (y in 0 until mh) {
                    for (x in 0 until mw) {
                        val conf = buf.float
                        val a = (conf.coerceIn(0f, 1f) * 255f).toInt()
                        px[y * mw + x] = android.graphics.Color.argb(a, 255, 255, 255)
                    }
                }
                small.setPixels(px, 0, mw, 0, 0, mw, mh)
                android.graphics.Canvas(mask).drawBitmap(
                    small, null,
                    android.graphics.RectF(0f, 0f, bmp.width.toFloat(), bmp.height.toFloat()),
                    android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG)
                )
                small.recycle()
                return mask
            } catch (e: Throwable) {
                mlkitFailed = true // não insiste: cai pro heurístico
            }
        }
        // 2) heurística
        return heuristicMask(bmp)
    }

    /** Multiplica o alpha do frame pela máscara. */
    private fun blendAlpha(bmp: Bitmap, mask: Bitmap) {
        val w = bmp.width; val h = bmp.height
        val px = IntArray(w * h)
        val mx = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        mask.getPixels(mx, 0, w, 0, 0, w, h)
        for (i in px.indices) {
            val a = (Color.red(mx[i]).coerceIn(0, 255) * (Color.alpha(px[i]) / 255f)).toInt()
            if (a == 0) px[i] = 0
            else if (a < 255) px[i] = (a shl 24) or (px[i] and 0x00FFFFFF)
        }
        bmp.setPixels(px, 0, w, 0, 0, w, h)
    }

    /**
     * Heurística: estimativa do fundo a partir das bordas do frame + saliência
     * (diferença de cor) + viés central. Boa para planos com fundo relativamente
     * uniforme — modo "rápido" quando o modelo neural não está disponível.
     */
    fun heuristicMask(bmp: Bitmap): Bitmap {
        val w = bmp.width; val h = bmp.height
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)

        // cor média das bordas (fundo provável)
        var br = 0L; var bg = 0L; var bb = 0L; var n = 0L
        fun acc(x: Int, y: Int) {
            val p = px[y * w + x]
            br += Color.red(p); bg += Color.green(p); bb += Color.blue(p); n++
        }
        for (x in 0 until w step 4) { acc(x, 0); acc(x, h - 1) }
        for (y in 0 until h step 4) { acc(0, y); acc(w - 1, y) }
        br /= n; bg /= n; bb /= n

        // tolerância = desvio padrão das bordas
        var variance = 0.0
        var cnt = 0
        for (x in 0 until w step 8) {
            for (y in intArrayOf(0, h - 1)) {
                val p = px[y * w + x]
                val dr = Color.red(p) - br; val dg = Color.green(p) - bg; val db = Color.blue(p) - bb
                variance += (dr * dr + dg * dg + db * db).toDouble()
                cnt++
            }
        }
        val tol = (kotlin.math.sqrt(variance / maxOf(1, cnt)).toFloat() * 2.2f + 26f)

        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val maskPx = IntArray(w * h)
        val cx = w * 0.5f; val cy = h * 0.45f
        val maxR = kotlin.math.sqrt(cx * cx + cy * cy)
        for (y in 0 until h) {
            for (x in 0 until w) {
                val i = y * w + x
                val p = px[i]
                val dr = Color.red(p) - br; val dg = Color.green(p) - bg; val db = Color.blue(p) - bb
                val dist = kotlin.math.sqrt((dr * dr + dg * dg + db * db).toDouble()).toFloat()
                val isSubject = dist > tol
                // viés central suave
                val dx = x - cx; val dy = y - cy
                val central = 1f - (kotlin.math.sqrt(dx * dx + dy * dy) / maxR).coerceIn(0f, 1f)
                var score = (dist / (tol * 3f)).coerceIn(0f, 1f) * 0.7f + central * 0.3f
                if (!isSubject) score *= 0.25f
                val a = (score.coerceIn(0f, 1f) * 255).toInt()
                maskPx[i] = Color.argb(a, 255, 255, 255)
            }
        }
        out.setPixels(maskPx, 0, w, 0, 0, w, h)
        return out
    }

    /** Cutout de imagem única (para stickers/fotos): salva PNG com fundo transparente. */
    fun cutoutImage(context: Context, srcPath: String, destPath: String): Boolean {
        val bmp = BitmapFactory.decodeFile(srcPath) ?: return false
        val scaled = scaleDown(bmp, 1600)
        val ok = applyInPlace(context, scaled)
        if (!ok) { bmp.recycle(); return false }
        File(destPath).parentFile?.mkdirs()
        java.io.FileOutputStream(destPath).use { scaled.compress(Bitmap.CompressFormat.PNG, 100, it) }
        if (scaled !== bmp) scaled.recycle()
        bmp.recycle()
        return true
    }

    private fun scaleDown(bmp: Bitmap, maxDim: Int): Bitmap {
        val scale = maxDim.toFloat() / maxOf(bmp.width, bmp.height)
        if (scale >= 1f) return bmp
        return Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt().coerceAtLeast(1),
            (bmp.height * scale).toInt().coerceAtLeast(1), true)
    }
}
