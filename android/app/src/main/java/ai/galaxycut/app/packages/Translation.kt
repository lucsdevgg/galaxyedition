package ai.galaxycut.app.packages

import ai.galaxycut.app.subtitle.Cue
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.TranslatorOptions
import kotlinx.coroutines.suspendCancellableCoroutine

/**
 * Tradução de legendas no aparelho (feature 11) via ML Kit — modelos
 * offline baixados pelo Google Play Services. Sem GMS, falha com mensagem.
 */
object Translation {

    data class Lang(val code: String, val mlkit: String)

    val LANGS = listOf(
        Lang("pt", TranslateLanguage.PORTUGUESE),
        Lang("en", TranslateLanguage.ENGLISH),
        Lang("es", TranslateLanguage.SPANISH),
        Lang("fr", TranslateLanguage.FRENCH),
        Lang("de", TranslateLanguage.GERMAN),
        Lang("it", TranslateLanguage.ITALIAN),
        Lang("ja", TranslateLanguage.JAPANESE),
        Lang("ko", TranslateLanguage.KOREAN),
        Lang("zh", TranslateLanguage.CHINESE),
        Lang("ru", TranslateLanguage.RUSSIAN),
        Lang("ar", TranslateLanguage.ARABIC),
        Lang("hi", TranslateLanguage.HINDI)
    )

    sealed class Result {
        data class Ok(val cues: List<Cue>) : Result()
        data class Fail(val message: String) : Result()
    }

    suspend fun translateCues(cues: List<Cue>, from: Lang, to: Lang): Result = suspendCancellableCoroutine { cont ->
        try {
            val options = TranslatorOptions.Builder()
                .setSourceLanguage(from.mlkit)
                .setTargetLanguage(to.mlkit)
                .build()
            val translator = Translation.getClient(options)
            translator.downloadModelIfNeeded()
                .addOnSuccessListener {
                    val out = mutableListOf<Cue>()
                    var idx = 0

                    fun next() {
                        if (idx >= cues.size) {
                            translator.close()
                            if (cont.isActive) cont.resumeWith(kotlin.Result.success(Result.Ok(out)))
                            return
                        }
                        val cue = cues[idx]
                        translator.translate(cue.text)
                            .addOnSuccessListener { translated ->
                                out.add(Cue(cue.startMs, cue.endMs, translated))
                                idx++
                                next()
                            }
                            .addOnFailureListener { e ->
                                translator.close()
                                if (cont.isActive) cont.resumeWith(kotlin.Result.success(Result.Fail(e.message ?: "falha na tradução")))
                            }
                    }
                    next()
                }
                .addOnFailureListener { e ->
                    translator.close()
                    val msg = e.message ?: ""
                    if (cont.isActive) {
                        cont.resumeWith(kotlin.Result.success(
                            Result.Fail(if (msg.contains("play", true)) "Sem Google Play Services — instale os serviços do Google" else msg)
                        ))
                    }
                }
        } catch (e: Throwable) {
            if (cont.isActive) {
                cont.resumeWith(kotlin.Result.success(Result.Fail("Tradução indisponível: ${e.message ?: "sem Google Play Services"}")))
            }
        }
    }
}
