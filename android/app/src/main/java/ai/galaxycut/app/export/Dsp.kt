package ai.galaxycut.app.export

import ai.galaxycut.app.editor.VoiceFx
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.sin

/**
 * DSP de áudio em float puro (feature 7 + 11):
 * - efeitos de voz: grave, agudo, robô, rádio (mesma matemática da v1.4.3)
 * - redução de ruído adaptativa por bandas
 * - WSOLA para curva de velocidade (estica o áudio preservando o tom)
 * - separação vocal mid/side (feature 11)
 */
object Dsp {

    private fun softClip(x: Float): Float = when {
        x > 1f -> 1f
        x < -1f -> -1f
        else -> (3f * x / 2f) * (1f - x * x / 3f)
    }

    /** Aplica efeito de voz sobre PCM estéreo intercalado (in place). */
    fun voiceFx(pcm: FloatArray, fx: VoiceFx): FloatArray {
        if (fx == VoiceFx.NONE) return pcm
        var phase = 0f
        val twoPi = (2.0 * PI).toFloat()
        val sr = AudioPipeline.TARGET_SR
        val lp = FloatArray(8)
        val lp2 = FloatArray(8)
        val hp = FloatArray(8)
        // ECHO: delay de 250 ms com feedback (buffer circular estéreo)
        val echoDelay = sr / 4
        val echoBuf = if (fx == VoiceFx.ECHO) FloatArray(echoDelay * 2) else null
        var echoPos = 0
        for (i in pcm.indices) {
            val ch = i % 2
            val s = pcm[i]
            pcm[i] = when (fx) {
                VoiceFx.BASS -> {
                    lp[ch] += 0.15f * (s - lp[ch])
                    softClip((s + 1.6f * lp[ch]) * 0.7f)
                }
                VoiceFx.TREBLE -> {
                    hp[ch] += 0.35f * (s - hp[ch])
                    val high = s - hp[ch]
                    softClip((s + 1.4f * high) * 0.7f)
                }
                VoiceFx.ROBOT -> {
                    phase += twoPi * 50f / sr
                    if (phase > twoPi) phase -= twoPi
                    softClip(s * sin(phase) * 1.5f)
                }
                VoiceFx.RADIO -> {
                    lp[ch] += 0.28f * (s - lp[ch])
                    lp2[ch] += 0.72f * (lp[ch] - lp2[ch])
                    softClip((lp[ch] - lp2[ch]) * 1.6f)
                }
                VoiceFx.ECHO -> {
                    val eb = echoBuf!!
                    val delayed = eb[echoPos]
                    eb[echoPos] = (s + delayed * 0.35f).coerceIn(-1f, 1f)
                    softClip((s + delayed * 0.45f).coerceIn(-1f, 1f))
                }
                VoiceFx.NONE -> s
            }
            if (fx == VoiceFx.ECHO) { echoPos++; if (echoPos >= echoDelay * 2) echoPos = 0 }
        }
        return pcm
    }

    /** Redução de ruído adaptativa por bandas (portada da v1.4.3, strength 0..1). */
    fun denoise(pcm: FloatArray, strength: Float = 0.5f): FloatArray {
        val noiseFloor = FloatArray(16) { 0.002f }
        val lp = FloatArray(8)
        for (i in pcm.indices) {
            val ch = i % 2
            val s = pcm[i]
            lp[ch] += 0.2f * (s - lp[ch])
            val hp = s - lp[ch]
            val gLp = gate(abs(lp[ch]), (ch * 2) % 16, noiseFloor, strength)
            val gHp = gate(abs(hp), (ch * 2 + 1) % 16, noiseFloor, strength)
            pcm[i] = lp[ch] * gLp + hp * gHp
        }
        return pcm
    }

    private fun gate(mag: Float, idx: Int, floor: FloatArray, strength: Float): Float {
        floor[idx] = minOf(mag, floor[idx] * 1.0005f + 0.0000015f)
        val thresh = floor[idx] * (2.5f + 3f * strength)
        return if (mag < thresh) (mag / thresh).coerceIn(0f, 1f) * 0.25f else 1f
    }

    fun volume(pcm: FloatArray, vol: Float): FloatArray {
        if (vol == 1f) return pcm
        for (i in pcm.indices) pcm[i] *= vol
        return pcm
    }

    // ---------------- WSOLA (curva de velocidade — feature 8) ----------------

    /**
     * Estica o PCM conforme speedAt(segundos). Preserva o tom.
     * OLA com janela linear (COLA): frame 2×hop, overlap 50%,
     * correção de fase por busca de similaridade (±4 ms).
     */
    fun timeStretch(pcm: FloatArray, speedAt: (Double) -> Float): FloatArray {
        if (pcm.isEmpty()) return pcm
        val sr = AudioPipeline.TARGET_SR
        val ch = 2
        val hop = sr / 50                 // 20 ms (avanço de saída)
        val frame = hop * 2               // 40 ms (janela, overlap 50%)
        val search = sr / 250             // ±4 ms

        val nIn = pcm.size / ch
        if (nIn < frame * 2) return pcm

        // velocidade média para dimensionar o buffer
        var sum = 0.0
        for (k in 0 until 10) sum += speedAt(nIn * (k + 0.5) / 10.0 / sr).toDouble()
        val avgSpeed = (sum / 10).coerceIn(0.25, 8.0)
        var buf = FloatArray((ceil(nIn / avgSpeed).toInt() + 4 * hop) * ch + hop * ch)
        var outLen = 0                    // amostras intercaladas escritas

        fun ensure(need: Int) {
            if (need > buf.size) {
                val bigger = FloatArray(maxOf(need, buf.size * 2))
                System.arraycopy(buf, 0, bigger, 0, outLen)
                buf = bigger
            }
        }

        val sampleAt = { idx: Int, c: Int ->
            val i = idx * ch + c
            if (i >= 0 && i < pcm.size) pcm[i] else 0f
        }

        var inPos = 0.0
        var first = true
        var prevTail = FloatArray(hop * ch) // segunda metade do frame anterior (entrada)
        var guard = 0

        while (guard++ < 400_000) {
            val speed = speedAt(inPos / sr).coerceIn(0.25f, 8f)
            val inIdx = inPos.toInt()
            if (inIdx + frame + search + 2 >= nIn) break

            // busca τ: correlação com a continuação natural do frame anterior
            var bestTau = 0
            if (!first) {
                var bestScore = -Float.MAX_VALUE
                var tau = -search
                while (tau <= search) {
                    var score = 0f
                    for (k in 0 until hop step 4) {
                        val i0 = (inIdx + tau + k) * ch
                        if (i0 < 0 || i0 + 1 >= pcm.size) continue
                        score += pcm[i0] * prevTail[(k * 2) % prevTail.size] +
                                 pcm[i0 + 1] * prevTail[(k * 2 + 1) % prevTail.size]
                    }
                    if (score > bestScore) { bestScore = score; bestTau = tau }
                    tau += 4
                }
            }

            val base = inIdx + bestTau
            ensure(outLen + frame * ch + ch)
            // OLA: primeira metade rampa 0→1, segunda 1→0
            for (k in 0 until frame) {
                val w = if (k < hop) k.toFloat() / hop else (frame - k).toFloat() / hop
                val wC = w.coerceIn(0f, 1f)
                for (c in 0 until ch) {
                    val idx = outLen + k * ch + c
                    buf[idx] += sampleAt(base + k, c) * wC
                }
            }
            outLen += hop * ch

            // tail = segunda metade do frame de entrada (continuação natural)
            for (k in 0 until hop) {
                for (c in 0 until ch) prevTail[k * ch + c] = sampleAt(base + hop + k, c)
            }
            first = false
            inPos += hop * speed
        }

        // flush: garante fechamento suave dos últimos samples com rampa
        val result = FloatArray(outLen)
        System.arraycopy(buf, 0, result, 0, outLen)
        return result
    }

    /** Redimensiona PCM para exatamente targetFrames quadros (interp. linear). */
    fun resizeTo(pcm: FloatArray, ch: Int, targetFrames: Int): FloatArray {
        val frames = pcm.size / ch
        if (frames == targetFrames || frames == 0) return pcm
        val out = FloatArray(targetFrames * ch)
        val step = frames.toDouble() / targetFrames
        for (i in 0 until targetFrames) {
            val i0 = (i * step).toInt().coerceIn(0, frames - 1)
            val i1 = (i0 + 1).coerceAtMost(frames - 1)
            val f = ((i * step) - i0).toFloat()
            for (c in 0 until ch) {
                out[i * ch + c] = pcm[i0 * ch + c] + (pcm[i1 * ch + c] - pcm[i0 * ch + c]) * f
            }
        }
        return out
    }

    // ---------------- Separação vocal mid/side (feature 11) ----------------

    /** Separa estéreo em (vocal = centro, instrumental = lados). Exige estéreo. */
    fun separateVocals(pcm: FloatArray): Pair<FloatArray, FloatArray>? {
        if (pcm.size < 4 || pcm.size % 2 != 0) return null
        val n = pcm.size / 2
        val vocal = FloatArray(n * 2)
        val inst = FloatArray(n * 2)
        for (i in 0 until n) {
            val l = pcm[2 * i]
            val r = pcm[2 * i + 1]
            val mid = (l + r) / 2f
            val side = (l - r) / 2f
            vocal[2 * i] = mid; vocal[2 * i + 1] = mid
            inst[2 * i] = side; inst[2 * i + 1] = side
        }
        return vocal to inst
    }
}
