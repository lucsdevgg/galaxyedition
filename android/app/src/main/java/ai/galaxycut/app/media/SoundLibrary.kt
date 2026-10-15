package ai.galaxycut.app.media

import ai.galaxycut.app.export.AudioPipeline
import android.content.Context
import java.io.File
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.min
import kotlin.math.sin

/**
 * v1.7.0 — biblioteca de SFX e músicas SEM direitos autorais:
 * tudo é SINTETIZADO na hora (DSP puro) → zero copyright, zero download.
 * - SFX: whoosh, pop, clique, boom, riser, beep, ruído/estática, vinil
 * - Música: loops curtos sintetizados (lo-fi beat, ambiente, energia)
 * Gera WAV em cache e devolve o arquivo para virar asset do projeto.
 */
object SoundLibrary {

    data class Sound(val id: String, val name: String, val kind: String, val seconds: Double)

    val SFX = listOf(
        Sound("whoosh", "Whoosh", "sfx", 1.2),
        Sound("pop", "Pop", "sfx", 0.35),
        Sound("click", "Clique", "sfx", 0.12),
        Sound("boom", "Boom", "sfx", 1.6),
        Sound("riser", "Riser", "sfx", 2.0),
        Sound("beep", "Beep", "sfx", 0.5),
        Sound("static", "Estática", "sfx", 1.0),
        Sound("vinyl", "Vinil", "sfx", 2.0)
    )

    val MUSIC = listOf(
        Sound("lofi", "Beat Lo-fi (loop)", "music", 8.0),
        Sound("ambient", "Ambiente Suave (loop)", "music", 12.0),
        Sound("energia", "Energia Eletrônica (loop)", "music", 8.0),
        Sound("cinema", "Trailer Cinema", "music", 10.0)
    )

    val ALL get() = SFX + MUSIC

    /** Gera (com cache) e devolve o arquivo WAV. */
    fun get(ctx: Context, id: String): File? {
        val dir = File(ctx.cacheDir, "sounds").apply { mkdirs() }
        val f = File(dir, "$id.wav")
        if (f.exists() && f.length() > 1000) return f
        val sr = 44100
        val pcm = when (id) {
            "whoosh" -> whoosh(sr, 1.2)
            "pop" -> pop(sr)
            "click" -> click(sr)
            "boom" -> boom(sr, 1.6)
            "riser" -> riser(sr, 2.0)
            "beep" -> beep(sr, 0.5)
            "static" -> staticNoise(sr, 1.0)
            "vinyl" -> vinyl(sr, 2.0)
            "lofi" -> lofiBeat(sr, 8.0)
            "ambient" -> ambient(sr, 12.0)
            "energia" -> energia(sr, 8.0)
            "cinema" -> cinema(sr, 10.0)
            else -> return null
        }
        val ok = AudioPipeline.writeWav(pcm, sr, 2, f)
        return if (ok) f else null
    }

    // ---------------- síntese ----------------

    private var rngState = 88172645463325252L
    private fun rnd(): Float {
        rngState = rngState xor (rngState shl 13); rngState = rngState xor (rngState shr 7); rngState = rngState xor (rngState shl 17)
        return ((rngState / (1L shl 62)) % 2000 / 1000f - 1f)
    }

    private fun envAttackDecay(t: Double, attack: Double, total: Double): Float {
        return if (t < attack) (t / attack).toFloat()
        else exp(-(t - attack) * 6.0 / (total - attack).coerceAtLeast(0.01)).toFloat()
    }

    private fun whoosh(sr: Int, sec: Double): FloatArray {
        val n = (sr * sec).toInt()
        val out = FloatArray(n * 2)
        var lp = 0f
        for (i in 0 until n) {
            val t = i.toDouble() / sr
            val e = sin(PI * t / sec).toFloat() // sobe e desce
            lp += 0.08f * (rnd() - lp)
            val v = lp * e * 2.2f
            out[i * 2] = v; out[i * 2 + 1] = v
        }
        return out
    }

    private fun pop(sr: Int): FloatArray {
        val sec = 0.35
        val n = (sr * sec).toInt()
        val out = FloatArray(n * 2)
        for (i in 0 until n) {
            val t = i.toDouble() / sr
            val f = 900.0 * exp(-t * 12.0) + 180.0
            val e = exp(-t * 9.0)
            val v = (sin(2 * PI * f * t) * e * 0.9).toFloat()
            out[i * 2] = v; out[i * 2 + 1] = v
        }
        return out
    }

    private fun click(sr: Int): FloatArray {
        val sec = 0.12
        val n = (sr * sec).toInt()
        val out = FloatArray(n * 2)
        for (i in 0 until n) {
            val t = i.toDouble() / sr
            val e = exp(-t * 60.0).toFloat()
            val v = (rnd() * 0.5f + sin(2 * PI * 2400 * t).toFloat() * 0.5f) * e * 0.8f
            out[i * 2] = v; out[i * 2 + 1] = v
        }
        return out
    }

    private fun boom(sr: Int, sec: Double): FloatArray {
        val n = (sr * sec).toInt()
        val out = FloatArray(n * 2)
        for (i in 0 until n) {
            val t = i.toDouble() / sr
            val f = 55.0 * exp(-t * 2.0) + 30.0
            val e = exp(-t * 2.4).toFloat()
            val sub = sin(2 * PI * f * t).toFloat()
            val thump = sin(2 * PI * 80 * t).toFloat() * exp(-t * 8.0).toFloat()
            val noise = rnd() * exp(-t * 14.0).toFloat() * 0.3f
            val v = ((sub + thump + noise) * e * 0.85f).coerceIn(-1f, 1f)
            out[i * 2] = v; out[i * 2 + 1] = v
        }
        return out
    }

    private fun riser(sr: Int, sec: Double): FloatArray {
        val n = (sr * sec).toInt()
        val out = FloatArray(n * 2)
        var phase = 0.0
        for (i in 0 until n) {
            val t = i.toDouble() / sr
            val f = 220.0 * Math.pow(4.0, t / sec) // sobe 2 oitavas
            phase += 2 * PI * f / sr
            val e = (t / sec).toFloat()
            val noise = rnd() * 0.25f * e
            val v = ((sin(phase).toFloat() * 0.6f + noise) * e * 0.9f).coerceIn(-1f, 1f)
            out[i * 2] = v; out[i * 2 + 1] = v
        }
        return out
    }

    private fun beep(sr: Int, sec: Double): FloatArray {
        val n = (sr * sec).toInt()
        val out = FloatArray(n * 2)
        for (i in 0 until n) {
            val t = i.toDouble() / sr
            val gate = if ((t % 0.25) < 0.15) 1f else 0f
            val v = (sin(2 * PI * 880 * t).toFloat() * 0.6f * gate)
            out[i * 2] = v; out[i * 2 + 1] = v
        }
        return out
    }

    private fun staticNoise(sr: Int, sec: Double): FloatArray {
        val n = (sr * sec).toInt()
        val out = FloatArray(n * 2)
        var lp = 0f
        for (i in 0 until n) {
            lp += 0.25f * (rnd() - lp)
            val v = (lp * 0.7f + rnd() * 0.2f)
            out[i * 2] = v; out[i * 2 + 1] = v
        }
        return out
    }

    private fun vinyl(sr: Int, sec: Double): FloatArray {
        val n = (sr * sec).toInt()
        val out = FloatArray(n * 2)
        for (i in 0 until n) {
            val t = i.toDouble() / sr
            val crackle = if (rnd() > 0.995f) rnd() * 0.8f else 0f
            val hiss = rnd() * 0.06f
            val rumble = sin(2 * PI * 33 * t).toFloat() * 0.1f
            val v = crackle + hiss + rumble
            out[i * 2] = v; out[i * 2 + 1] = v
        }
        return out
    }

    // ---- música ----

    private fun kick(sr: Int, i: Int): Float {
        val t = i.toDouble() / sr
        val f = 120.0 * exp(-t * 22.0) + 45.0
        return (sin(2 * PI * f * t) * exp(-t * 9.0) * 1.1).coerceIn(-1.0, 1.0).toFloat()
    }

    private fun snare(sr: Int, i: Int): Float {
        val t = i.toDouble() / sr
        return ((rnd() * 0.7f + sin(2 * PI * 190 * t).toFloat() * 0.3f) * exp(-t * 18.0).toFloat() * 0.8f).coerceIn(-1f, 1f)
    }

    private fun hat(sr: Int, i: Int): Float {
        val t = i.toDouble() / sr
        return (rnd() * exp(-t * 45.0).toFloat() * 0.35f).coerceIn(-1f, 1f)
    }

    private fun pad(sr: Int, i: Int, freqs: DoubleArray, gateSec: Double): Float {
        val t = i.toDouble() / sr
        var v = 0.0
        for (f in freqs) {
            v += sin(2 * PI * f * t) + sin(2 * PI * f * 2.005 * t) * 0.3
        }
        val e = min(1.0, t / 0.08) * min(1.0, (gateSec - t) / 0.3)
        return (v / (freqs.size * 1.6) * e.coerceIn(0.0, 1.0)).toFloat()
    }

    private fun lofiBeat(sr: Int, sec: Double): FloatArray {
        val bpm = 78.0
        val beat = 60.0 / bpm
        val n = (sr * sec).toInt()
        val out = FloatArray(n * 2)
        val chords = arrayOf(
            doubleArrayOf(220.0, 261.63, 329.63),      // Am
            doubleArrayOf(196.0, 246.94, 293.66),      // G
            doubleArrayOf(174.61, 220.0, 261.63),      // F
            doubleArrayOf(164.81, 207.65, 246.94)      // E
        )
        var i = 0
        while (i < n) {
            val t = i.toDouble() / sr
            val beatIdx = (t / beat).toInt() % 4
            val barIdx = (t / (beat * 4)).toInt() % 4
            val inBeat = t % beat
            val local = (inBeat * sr).toInt()
            var v = 0f
            if (beatIdx == 0 || beatIdx == 2) v += kick(sr, local)
            if (beatIdx == 1 || beatIdx == 3) v += snare(sr, local) * 0.8f
            if ((inBeat * 2).toInt() % 2 == 0) v += hat(sr, (inBeat * sr / 2).toInt()) * 0.7f
            if (inBeat < beat) v += pad(sr, local, chords[barIdx], beat) * 0.9f
            // fita lo-fi: leve wobble
            val wob = 1f + 0.004f * sin(2 * PI * 0.5 * t).toFloat()
            v *= wob
            v = (v * 0.85f).coerceIn(-1f, 1f)
            out[i * 2] = v; out[i * 2 + 1] = v
            i++
        }
        return out
    }

    private fun ambient(sr: Int, sec: Double): FloatArray {
        val n = (sr * sec).toInt()
        val out = FloatArray(n * 2)
        val chord = doubleArrayOf(130.81, 164.81, 196.0, 246.94) // Cmaj7
        var i = 0
        while (i < n) {
            val t = i.toDouble() / sr
            var v = 0f
            for ((k, f) in chord.withIndex()) {
                val lfo = 0.5 + 0.5 * sin(2 * PI * (0.05 + k * 0.013) * t)
                v += (sin(2 * PI * f * t).toFloat() * 0.25f * lfo.toFloat())
            }
            v += rnd() * 0.02f // ar
            out[i * 2] = v.coerceIn(-1f, 1f)
            out[i * 2 + 1] = (v * 0.96f).coerceIn(-1f, 1f)
            i++
        }
        return out
    }

    private fun energia(sr: Int, sec: Double): FloatArray {
        val bpm = 128.0
        val beat = 60.0 / bpm
        val n = (sr * sec).toInt()
        val out = FloatArray(n * 2)
        val arp = doubleArrayOf(261.63, 329.63, 392.0, 523.25, 392.0, 329.63)
        var i = 0
        while (i < n) {
            val t = i.toDouble() / sr
            val beatIdx = (t / beat).toInt() % 4
            val inBeat = t % beat
            val local = (inBeat * sr).toInt()
            var v = 0f
            if (beatIdx == 0 || beatIdx == 2) v += kick(sr, local)
            if ((inBeat / (beat / 2)).toInt() % 2 == 0) v += hat(sr, (inBeat * sr).toInt()) * 0.5f
            val noteIdx = (t / (beat / 2)).toInt() % arp.size
            val nt = (inBeat % (beat / 2)) * sr
            v += pad(sr, nt.toInt(), doubleArrayOf(arp[noteIdx]), beat / 2) * 0.8f
            // baixo
            val bassF = if (beatIdx < 2) 65.41 else 98.0
            v += sin(2 * PI * bassF * t).toFloat() * 0.35f * (if (inBeat < beat * 0.6) 1f else 0f)
            v = (v * 0.85f).coerceIn(-1f, 1f)
            out[i * 2] = v; out[i * 2 + 1] = v
            i++
        }
        return out
    }

    private fun cinema(sr: Int, sec: Double): FloatArray {
        val n = (sr * sec).toInt()
        val out = FloatArray(n * 2)
        val boomBuf = boom(sr, 1.2)
        val boomLen = min(boomBuf.size, (1.2 * sr).toInt() * 2)
        var i = 0
        while (i < n) {
            val t = i.toDouble() / sr
            // drone crescente + hits
            val grow = (t / sec).toFloat()
            var v = (sin(2 * PI * 55 * t) + sin(2 * PI * 82.5 * t) * 0.6f).toFloat() * 0.3f * grow
            for (ht in doubleArrayOf(0.0, 2.5, 5.0, 7.5)) {
                if (t >= ht && t < ht + 1.2) {
                    val off = (((t - ht) * sr).toInt() * 2).coerceIn(0, boomLen - 2)
                    v += boomBuf[off] * 0.8f
                }
            }
            v = v.coerceIn(-1f, 1f)
            out[i * 2] = v; out[i * 2 + 1] = v
            i++
        }
        return out
    }
}
