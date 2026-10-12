package ai.galaxycut.app.track

import android.graphics.Bitmap
import android.graphics.Color
import android.media.MediaMetadataRetriever

/** Ponto de compensação do estabilizador (dx/dy normalizados em relação ao frame). */
data class StabPoint(val tMs: Long, val dx: Float, val dy: Float)

/**
 * Análise do estabilizador (feature 2): estima o movimento global da câmera
 * por casamento de blocos em frames amostrados e suaviza a trajetória.
 * O export aplica o inverso do movimento suavizado (MatrixTransformation).
 */
object Stabilizer {

    /**
     * Analisa o vídeo e devolve pontos (tMs, dx, dy) da trajetória suavizada.
     * dx/dy normalizados pela dimensão do frame.
     */
    fun analyze(
        videoPath: String,
        durationMs: Long,
        sampleMs: Long = 250L,
        onProgress: (Int, Int) -> Unit = { _, _ -> }
    ): List<StabPoint> {
        if (durationMs <= 0) return emptyList()
        val mmr = MediaMetadataRetriever()
        try {
            mmr.setDataSource(videoPath)
            val times = mutableListOf<Long>()
            var t = 0L
            while (t < durationMs) { times.add(t); t += sampleMs }

            // frames reduzidos p/ casamento rápido
            val frames = mutableListOf<Pair<Long, Bitmap>>()
            for ((i, tt) in times.withIndex()) {
                val f = mmr.getFrameAtTime(tt * 1000, MediaMetadataRetriever.OPTION_CLOSEST_SYNC) ?: continue
                val scale = 96f / maxOf(f.width, f.height)
                val small = Bitmap.createScaledBitmap(f, (f.width * scale).toInt().coerceAtLeast(8), (f.height * scale).toInt().coerceAtLeast(8), true)
                frames.add(tt to small)
                if (i % 8 == 0) onProgress(i + 1, times.size)
            }
            if (frames.size < 2) return emptyList()

            // movimento global: média dos deslocamentos ópticos grosseiros por setor
            val raw = mutableListOf<StabPoint>()
            raw.add(StabPoint(frames[0].first, 0f, 0f))
            for (i in 1 until frames.size) {
                val d = globalMotion(frames[i - 1].second, frames[i].second)
                val prev = raw.last()
                raw.add(StabPoint(frames[i].first, prev.dx + d.first, prev.dy + d.second))
                onProgress(i + 1, frames.size)
            }
            return smooth(raw)
        } finally {
            runCatching { mmr.release() }
        }
    }

    /** Deslocamento global aproximado entre dois frames (busca em grade). */
    private fun globalMotion(prev: Bitmap, cur: Bitmap): Pair<Float, Float> {
        val w = prev.width; val h = prev.height
        val pp = IntArray(w * h); prev.getPixels(pp, 0, w, 0, 0, w, h)
        val cp = IntArray(w * h); cur.getPixels(cp, 0, w, 0, 0, w, h)
        val R = 6 // busca ±6 px no frame reduzido
        var bestX = 0; var bestY = 0; var bestErr = Float.MAX_VALUE
        for (dy in -R..R) {
            for (dx in -R..R) {
                var err = 0f; var n = 0
                // amostra 5 setores
                for (k in 0 until 5) {
                    val sx = w * (k + 1) / 6
                    val sy = h / 2
                    val x0 = sx + dx; val y0 = sy + dy
                    if (x0 !in 1 until w - 1 || y0 !in 1 until h - 1) continue
                    err += Math.abs(lum(cp[y0 * w + x0]) - lum(pp[sy * w + sx]))
                    n++
                }
                if (n > 0 && err / n < bestErr) { bestErr = err / n; bestX = dx; bestY = dy }
            }
        }
        return bestX / w.toFloat() to bestY / h.toFloat()
    }

    /** Suavização (média móvel centrada de 7 amostras) — o export compensa com -dx,-dy. */
    private fun smooth(raw: List<StabPoint>): List<StabPoint> {
        if (raw.size < 5) return raw
        val out = mutableListOf<StabPoint>()
        val W = 3
        for (i in raw.indices) {
            var sx = 0f; var sy = 0f; var n = 0
            for (j in maxOf(0, i - W)..minOf(raw.size - 1, i + W)) {
                sx += raw[j].dx; sy += raw[j].dy; n++
            }
            out.add(StabPoint(raw[i].tMs, sx / n, sy / n))
        }
        return out
    }

    private fun lum(p: Int): Float {
        val r = Color.red(p); val g = Color.green(p); val b = Color.blue(p)
        return 0.299f * r + 0.587f * g + 0.114f * b
    }
}
