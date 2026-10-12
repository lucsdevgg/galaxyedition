package ai.galaxycut.app.subtitle

import kotlin.math.max

/**
 * Importação de TXT (feature 4), correção e serialização de legendas
 * (feature 11 — correção de legendas com heurísticas locais).
 */
object SubtitleTxt {

    /** Distribui linhas de um TXT uniformemente sobre [durationMs]. */
    fun parseTxt(content: String, durationMs: Long): List<Cue> {
        val lines = content.replace("\r\n", "\n").replace("\r", "\n")
            .split("\n").map { it.trim() }.filter { it.isNotBlank() }
        if (lines.isEmpty()) return emptyList()
        val total = if (durationMs > 0) durationMs else 30_000L
        val slot = max(total / lines.size, 800L)
        return lines.mapIndexed { i, line ->
            Cue(i * slot, i * slot + slot, line)
        }
    }

    /** Detecta o formato pelo conteúdo. */
    fun looksLikeTxt(content: String): Boolean {
        val c = content.trimStart()
        if (c.startsWith("WEBVTT")) return false
        return !c.contains("-->")
    }

    /** Exporta cues para SRT. */
    fun toSrt(cues: List<Cue>): String {
        val sb = StringBuilder()
        cues.forEachIndexed { i, cue ->
            sb.append(i + 1).append('\n')
            sb.append(ai.galaxycut.app.util.Timecode.srt(cue.startMs)).append(" --> ")
                .append(ai.galaxycut.app.util.Timecode.srt(cue.endMs)).append('\n')
            sb.append(cue.text).append("\n\n")
        }
        return sb.toString()
    }

    /**
     * Correção automática de legendas (heurísticas locais):
     * limpa tags HTML, entidades, espaços duplicados, cues vazios/curtos,
     * sobreposições e pontuação órfã.
     */
    fun correct(cues: List<Cue>): List<Cue> {
        val out = mutableListOf<Cue>()
        for (c in cues) {
            var text = c.text
                .replace(Regex("<[^>]+>"), "")                       // tags
                .replace("&amp;", "&").replace("&lt;", "<")
                .replace("&gt;", ">").replace("&quot;", "\"")
                .replace("&nbsp;", " ")
                .replace(Regex("\\{[^}]*\\}"), "")                    // estilos SRT
                .replace(Regex("\\s+"), " ")                          // espaços
                .replace(Regex("\\s+([,.!?;:])"), "$1")               // pontuação
                .trim()
            if (text.isEmpty() || text == "-" || text == "--") continue
            if (text.length == 1 && !text[0].isDigit()) continue
            // capitaliza a primeira letra
            val first = text.indexOfFirst { it.isLetter() }
            if (first >= 0) {
                text = text.substring(0, first) + text[first].uppercaseChar() + text.substring(first + 1)
            }
            var start = c.startMs
            var end = c.endMs
            // resolve sobreposição com o cue anterior
            val prev = out.lastOrNull()
            if (prev != null && start < prev.endMs) start = prev.endMs
            if (end - start < 400) end = start + 400
            out.add(Cue(start, end, text))
        }
        return out
    }
}
