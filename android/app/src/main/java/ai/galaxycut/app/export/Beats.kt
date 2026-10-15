package ai.galaxycut.app.export

/**
 * v1.7.0 — detecção automática de batidas (beat detection):
 * - energia do áudio em janelas de 20 ms
 * - fluxo de energia (diferença positiva = onset)
 * - threshold adaptativo (média local × sensibilidade)
 * - espaçamento mínimo entre batidas (evita duplas)
 */
object Beats {

    /**
     * Detecta batidas no trecho [inMs..outMs] do arquivo de áudio/vídeo.
     * Retorna os tempos (ms) RELATIVOS ao início do trecho, ordenados.
     */
    fun detect(path: String, inMs: Long, outMs: Long, sensitivity: Float = 1.4f): List<Long> {
        val pcm = try { AudioPipeline.decodePcm(path, inMs, outMs) } catch (e: Exception) { null } ?: return emptyList()
        val samples = pcm.samples
        if (samples.isEmpty()) return emptyList()
        val sr = pcm.sampleRate
        val win = sr * 20 / 1000 // 20 ms
        val nWin = samples.size / (win * 2)
        if (nWin < 8) return emptyList()

        // 1) energia por janela
        val energy = FloatArray(nWin)
        for (w in 0 until nWin) {
            var sum = 0f
            val base = w * win * 2
            var i = base
            val end = base + win * 2
            while (i < end) { sum += samples[i] * samples[i]; i += 2 }
            energy[w] = sum / win
        }

        // 2) fluxo de energia (positivo)
        val flux = FloatArray(nWin)
        for (w in 1 until nWin) flux[w] = maxOf(0f, energy[w] - energy[w - 1])

        // 3) threshold adaptativo: média móvel de ~1 s + sensibilidade
        val span = 50 // 1 s de janelas
        val beats = mutableListOf<Long>()
        var lastBeat = -1000L
        for (w in 1 until nWin) {
            var sum = 0f; var n = 0
            val a = maxOf(0, w - span); val b = minOf(nWin - 1, w + span)
            for (k in a..b) { sum += flux[k]; n++ }
            val local = sum / n.coerceAtLeast(1)
            val thresh = local * (1.2f + sensitivity * 0.6f) + 1e-7f
            if (flux[w] > thresh && flux[w] >= flux[maxOf(0, w - 1)] && flux[w] >= flux[minOf(nWin - 1, w + 1)]) {
                val tMs = w * 20L
                if (tMs - lastBeat > 180) { // min 180ms entre batidas (~330 BPM)
                    beats.add(tMs)
                    lastBeat = tMs
                }
            }
        }
        return beats
    }
}
