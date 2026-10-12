package ai.galaxycut.app.export

import ai.galaxycut.app.editor.VoiceFx
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.C
import java.nio.ByteBuffer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.sin

/**
 * Processadores de áudio do export (e da prévia de voz):
 * volume, efeitos de voz (grave/agudo/robô/rádio — feature 7) e
 * redução de ruído adaptativa (feature 11).
 * PCM 16-bit, qualquer contagem de canais.
 */
class VolumeProcessor(private val volume: Float) : BaseAudioProcessor() {
    override fun onConfigure(f: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        if (f.encoding != C.ENCODING_PCM_16BIT)
            throw AudioProcessor.UnhandledAudioFormatException(f)
        return f
    }

    override fun queueInput(input: ByteBuffer) {
        val out = replaceOutputBuffer(input.remaining())
        while (input.hasRemaining()) {
            val s = input.getShort().toInt()
            out.putShort((s * volume).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort())
        }
    }
}

/** Efeito de voz em tempo real sobre o PCM (feature 7). */
class VoiceFxProcessor(private val fx: VoiceFx) : BaseAudioProcessor() {

    private var sampleRate = 48000
    private var channels = 2
    private var phase = 0f
    private val lpPrev = FloatArray(8)
    private val hpPrev = FloatArray(8)
    private val twoPi = (2f * PI).toFloat()

    override fun onConfigure(f: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        if (f.encoding != C.ENCODING_PCM_16BIT)
            throw AudioProcessor.UnhandledAudioFormatException(f)
        sampleRate = f.sampleRate
        channels = f.channelCount.coerceIn(1, 8)
        return f
    }

    override fun queueInput(input: ByteBuffer) {
        val out = replaceOutputBuffer(input.remaining())
        var ch = 0
        while (input.hasRemaining()) {
            val s = input.getShort().toFloat() / 32768f
            val y = when (fx) {
                VoiceFx.BASS -> lowShelf(s, ch)
                VoiceFx.TREBLE -> highShelf(s, ch)
                VoiceFx.ROBOT -> ringMod(s)
                VoiceFx.RADIO -> radio(s, ch)
                VoiceFx.NONE -> s
            }
            out.putShort((y * 32767f).toInt().coerceIn(-32768, 32767).toShort())
            ch = (ch + 1) % channels
        }
    }

    private fun lowShelf(s: Float, ch: Int): Float {
        val c = ch % lpPrev.size
        val lp = lpPrev[c] + 0.15f * (s - lpPrev[c])
        lpPrev[c] = lp
        return softClip((s + 1.6f * lp) * 0.7f)
    }

    private fun highShelf(s: Float, ch: Int): Float {
        val c = ch % hpPrev.size
        val hp = s - hpPrev[c]
        hpPrev[c] += 0.35f * (s - hpPrev[c])
        return softClip((s + 1.4f * hp) * 0.7f)
    }

    private fun ringMod(s: Float): Float {
        phase += twoPi * 50f / sampleRate
        if (phase > twoPi) phase -= twoPi
        return softClip(s * sin(phase) * 1.5f)
    }

    private fun radio(s: Float, ch: Int): Float {
        val c = ch % lpPrev.size
        val lp = lpPrev[c] + 0.28f * (s - lpPrev[c]); lpPrev[c] = lp
        val lp2 = lpPrev[(c + 4) % 8] + 0.72f * (lp - lpPrev[(c + 4) % 8]); lpPrev[(c + 4) % 8] = lp2
        val band = lp - lp2
        return softClip(band * 1.6f)
    }

    private fun softClip(x: Float): Float = when {
        x > 1f -> 1f
        x < -1f -> -1f
        else -> (3f * x / 2f) * (1f - x * x / 3f)
    }
}

/**
 * Redução de ruído simplificada (feature 11 — roda localmente, sem modelo):
 * gates adaptativos por banda com estimador de piso de ruído.
 */
class DenoiseProcessor(private val strength: Float = 0.5f) : BaseAudioProcessor() {
    private val noiseFloor = FloatArray(16) { 0.002f }
    private val lpPrev = FloatArray(8)
    private var chs = 2

    override fun onConfigure(f: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        if (f.encoding != C.ENCODING_PCM_16BIT)
            throw AudioProcessor.UnhandledAudioFormatException(f)
        chs = f.channelCount.coerceIn(1, 8)
        return f
    }

    override fun queueInput(input: ByteBuffer) {
        val out = replaceOutputBuffer(input.remaining())
        var ch = 0
        while (input.hasRemaining()) {
            val s = input.getShort().toFloat() / 32768f
            val c = ch % 8
            val lp = lpPrev[c] + 0.2f * (s - lpPrev[c]); lpPrev[c] = lp
            val hp = s - lp
            val gLp = gate(lp, ch * 2)
            val gHp = gate(hp, ch * 2 + 1)
            val y = lp * gLp + hp * gHp
            out.putShort((y * 32767f).toInt().coerceIn(-32768, 32767).toShort())
            ch = (ch + 1) % chs
        }
    }

    private fun gate(x: Float, idx: Int): Float {
        val mag = abs(x)
        val floor = noiseFloor[idx % 16]
        noiseFloor[idx % 16] = min(mag, floor * 1.0005f + 0.0000015f)
        val thresh = floor * (2.5f + 3f * strength)
        return if (mag < thresh) (mag / thresh).coerceIn(0f, 1f) * 0.25f else 1f
    }
}
