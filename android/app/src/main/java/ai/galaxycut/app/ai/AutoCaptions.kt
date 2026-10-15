package ai.galaxycut.app.ai

import android.content.Context
import android.content.Intent
import android.media.MediaPlayer
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer

/**
 * v1.7.0 — Legendas Automáticas no dispositivo (Auto-Captions):
 *
 * Usa o reconhecedor de fala do Android com EXTRA_PREFER_OFFLINE (modelos
 * on-device do sistema). O áudio do projeto toca pelo alto-falante em
 * janelas de 6 s enquanto o microfone escuta — cada janela vira uma legenda
 * sincronizada. Funciona 100% no aparelho quando há pacote de voz offline
 * instalado (sem internet após o download do pacote).
 *
 * Requer permissão RECORD_AUDIO gerenciada pelo chamador.
 */
object AutoCaptions {

    class Session(
        val context: Context,
        val audioPath: String,
        val durationMs: Long,
        val language: String,           // ex: "pt-BR"
        val windowMs: Long = 6_000L,
        val onProgress: (Int) -> Unit,
        val onCue: (startMs: Long, endMs: Long, text: String) -> Unit,
        val onDone: (Int) -> Unit,      // nº de legendas
        val onError: (String) -> Unit
    ) : RecognitionListener {

        private val main = Handler(Looper.getMainLooper())
        private var recognizer: SpeechRecognizer? = null
        private var player: MediaPlayer? = null
        private var tMs = 0L
        private var count = 0
        private var cancelled = false
        private var windowStart = 0L
        private var lastPartial = ""

        fun start() {
            main.post {
                if (cancelled) return@post
                if (!SpeechRecognizer.isRecognitionAvailable(context)) {
                    onError("Reconhecimento de fala indisponível neste aparelho")
                    return@post
                }
                try {
                    recognizer = SpeechRecognizer.createSpeechRecognizer(context)
                    recognizer?.setRecognitionListener(this)
                } catch (e: Exception) {
                    onError("Falha ao iniciar reconhecimento: ${e.message}")
                    return@post
                }
                playWindow(tMs)
            }
        }

        fun cancel() {
            cancelled = true
            main.post {
                runCatching { recognizer?.stopListening() }
                runCatching { recognizer?.destroy() }
                runCatching { player?.stop(); player?.release() }
                recognizer = null; player = null
            }
        }

        private fun playWindow(startMs: Long) {
            windowStart = startMs
            lastPartial = ""
            try {
                player?.release()
                val p = MediaPlayer()
                player = p
                p.setDataSource(audioPath)
                p.seekTo(startMs.toInt())
                p.prepare()
                p.start()
                val endMs = minOf(startMs + windowMs, durationMs)
                main.postDelayed({
                    if (!cancelled) {
                        runCatching { p.stop() }
                        startRecognition()
                    }
                }, endMs - startMs)
            } catch (e: Exception) {
                onError("Falha ao tocar o áudio: ${e.message}")
            }
        }

        private fun startRecognition() {
            val r = recognizer ?: return
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, language)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true) // on-device
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            }
            try {
                r.startListening(intent)
                // se não voltar resultado em 4 s, segue adiante
                main.postDelayed({
                    if (!cancelled && !finishedThisWindow) {
                        emitCue(lastPartial)
                    }
                }, 4_000)
            } catch (e: Exception) {
                onError("Reconhecimento falhou: ${e.message}")
            }
        }

        private var finishedThisWindow = false

        private fun emitCue(text: String) {
            finishedThisWindow = true
            if (text.isNotBlank()) {
                onCue(windowStart, windowStart + windowMs, text.trim())
                count++
            }
            nextWindow()
        }

        private fun nextWindow() {
            if (cancelled) return
            tMs += windowMs
            onProgress(((tMs * 100) / durationMs.coerceAtLeast(1)).toInt().coerceIn(0, 99))
            if (tMs >= durationMs) {
                cleanup()
                onDone(count)
            } else {
                playWindow(tMs)
            }
        }

        private fun cleanup() {
            runCatching { recognizer?.destroy() }
            runCatching { player?.release() }
            recognizer = null; player = null
        }

        // ---- RecognitionListener ----
        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onError(error: Int) {
            // 6 = fala ocupada, 7 = sem match, 8 = erro do servidor — segue tentando
            emitCue(lastPartial)
        }
        override fun onResults(results: Bundle?) {
            val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                ?: lastPartial
            emitCue(text)
        }
        override fun onPartialResults(partialResults: Bundle?) {
            lastPartial = partialResults
                ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: lastPartial
        }
        override fun onEvent(eventType: Int, params: Bundle?) {}
    }
}
