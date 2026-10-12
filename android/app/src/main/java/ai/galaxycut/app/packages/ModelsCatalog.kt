package ai.galaxycut.app.packages

import android.content.Context
import android.speech.tts.TextToSpeech
import java.io.File

/**
 * Hub de Modelos IA (features 6 e 11):
 * - catálogo de modelos com capacidades, idiomas, tamanho e requisitos
 * - download e instalação via sistema de pacotes
 * - execução local onde já existe implementação (DSP/TTS nativos)
 */
object ModelsCatalog {

    enum class Capability { TRANSCRIPTION, VOCALS_SEPARATION, DENOISE, TTS, VOICE_FX, BG_REMOVAL, TRANSLATION, CORRECTION }

    data class ModelInfo(
        val id: String,
        val name: String,
        val capabilities: List<Capability>,
        val languages: String,
        val sizeLabel: String,
        val requirements: String,
        val packageId: String?,
        val description: String
    )

    val ALL: List<ModelInfo> = listOf(
        ModelInfo(
            "whisper-tiny", "Whisper Tiny (transcrição)",
            listOf(Capability.TRANSCRIPTION, Capability.CORRECTION),
            "99 idiomas (multilíngue)", "77 MB", "Android 8.0+, 1 GB RAM", "ai-pack-transcribe",
            "Gera legendas automáticas do áudio do projeto e permite tradução/correção das falas."
        ),
        ModelInfo(
            "silero-vad", "Silero VAD (detecção de fala)",
            listOf(Capability.TRANSCRIPTION, Capability.CORRECTION),
            "independente de idioma", "2 MB", "Android 7.0+", null,
            "Detecta trechos com fala — usado para remover silêncios e alinhar legendas."
        ),
        ModelInfo(
            "demucs-lite", "Demucs Lite (separação)",
            listOf(Capability.VOCALS_SEPARATION),
            "qualquer áudio", "280 MB", "Android 8.0+, 3 GB RAM", null,
            "Separa vocais e música do áudio do projeto para remixar ou dublar."
        ),
        ModelInfo(
            "vocals-midside", "Separação vocal (integrada)",
            listOf(Capability.VOCALS_SEPARATION),
            "qualquer áudio estéreo", "0 MB (embutido)", "Android 7.0+", null,
            "Separa vocal e instrumental por processamento mid/side local — gera WAVs em Música/GalaxyCut AI."
        ),
        ModelInfo(
            "denoise-dsp", "Denoise DSP integrado",
            listOf(Capability.DENOISE, Capability.VOICE_FX),
            "qualquer áudio", "0 MB (embutido)", "Android 7.0+", null,
            "Redução de ruído espectral e efeitos de voz (grave, agudo, robô, rádio) nativos, sem download."
        ),
        ModelInfo(
            "android-tts", "Síntese de voz do sistema",
            listOf(Capability.TTS),
            "idiomas instalados no aparelho", "0 MB (usa o sistema)", "Android 7.0+", null,
            "Gera narração a partir de texto com a engine TTS do aparelho."
        ),
        ModelInfo(
            "mms-translate", "MMS Tradução de legendas",
            listOf(Capability.TRANSLATION, Capability.CORRECTION),
            "1100+ idiomas", "150 MB", "Android 8.0+, 2 GB RAM", null,
            "Traduz as legendas do projeto preservando o tempo de cada fala."
        ),
        ModelInfo(
            "u2net-lite", "U2Net Lite (fundo)",
            listOf(Capability.BG_REMOVAL),
            "imagens/stickers", "18 MB", "Android 8.0+, 2 GB RAM", "tool-background-removal",
            "Remove o fundo de imagens para usar como stickers transparentes."
        )
    )

    fun capLabel(c: Capability): String = when (c) {
        Capability.TRANSCRIPTION -> "Transcrição"
        Capability.VOCALS_SEPARATION -> "Separação de vocais"
        Capability.DENOISE -> "Redução de ruído"
        Capability.TTS -> "Síntese de voz"
        Capability.VOICE_FX -> "Modificação de voz"
        Capability.BG_REMOVAL -> "Remoção de fundo"
        Capability.TRANSLATION -> "Tradução de legendas"
        Capability.CORRECTION -> "Correção de legendas"
    }

    fun isDownloaded(m: ModelInfo): Boolean =
        m.packageId == null || PackagesRepository.installed.containsKey(m.packageId)

    /** Execuções locais já disponíveis no app (feature 11 — o que roda sem nuvem). */
    fun canRunLocally(m: ModelInfo): Boolean =
        m.id == "denoise-dsp" || m.id == "android-tts" || m.id == "silero-vad" || m.id == "vocals-midside"

    fun runTts(ctx: Context, text: String, onDone: (File?) -> Unit) {
        try {
            val dir = File(ctx.filesDir, "tts").apply { mkdirs() }
            val out = File(dir, "tts_${System.currentTimeMillis()}.wav")
            var engine: TextToSpeech? = null
            engine = TextToSpeech(ctx) { status ->
                val t = engine
                if (status == TextToSpeech.SUCCESS && t != null) {
                    t.setLanguage(java.util.Locale.getDefault())
                    t.setOnUtteranceProgressListener(object : android.speech.tts.UtteranceProgressListener() {
                        override fun onStart(utteranceId: String?) {}
                        override fun onDone(utteranceId: String?) { t.shutdown(); onDone(out) }
                        override fun onError(utteranceId: String?) { t.shutdown(); onDone(null) }
                    })
                    t.synthesizeToFile(text, android.os.Bundle(), out, "gc_tts")
                } else {
                    t?.shutdown()
                    onDone(null)
                }
            }
        } catch (e: Exception) {
            onDone(null)
        }
    }
}
