package ai.galaxycut.app.subtitle

/**
 * Parser de legendas — SRT e WebVTT (feature 4: importação de texto/legendas).
 */
data class Cue(val startMs: Long, val endMs: Long, val text: String)

object SubtitleParser {

    fun parse(content: String): List<Cue> {
        val clean = content.replace("\r\n", "\n").replace("\r", "\n").trim()
        return if (clean.startsWith("WEBVTT")) parseVtt(clean) else parseSrt(clean)
    }

    fun isVtt(content: String): Boolean = content.trimStart().startsWith("WEBVTT")

    private fun parseSrt(content: String): List<Cue> {
        val cues = mutableListOf<Cue>()
        val blocks = content.split("\n\n")
        for (block in blocks) {
            val lines = block.split("\n").filter { it.isNotBlank() }
            if (lines.size < 2) continue
            // primeira linha pode ser o índice numérico
            val timeLine = lines.firstOrNull { it.contains("-->") } ?: continue
            val text = lines.dropWhile { !it.contains("-->") }.drop(1).joinToString("\n")
            val (start, end) = parseTimeLine(timeLine, vtt = false) ?: continue
            if (text.isNotBlank()) cues.add(Cue(start, end, text))
        }
        return cues
    }

    private fun parseVtt(content: String): List<Cue> {
        val cues = mutableListOf<Cue>()
        val blocks = content.split("\n\n").drop(1) // pula o cabeçalho WEBVTT
        for (block in blocks) {
            val lines = block.split("\n").filter { it.isNotBlank() }
            if (lines.isEmpty()) continue
            val timeLine = lines.firstOrNull { it.contains("-->") } ?: continue
            val text = lines.dropWhile { !it.contains("-->") }.drop(1).joinToString("\n")
            val (start, end) = parseTimeLine(timeLine, vtt = true) ?: continue
            if (text.isNotBlank()) cues.add(Cue(start, end, text))
        }
        return cues
    }

    private fun parseTimeLine(line: String, vtt: Boolean): Pair<Long, Long>? {
        val parts = line.split("-->")
        if (parts.size != 2) return null
        val start = parseTimestamp(parts[0].trim().takeLast(if (vtt) 12 else 12)) ?: return null
        val endPart = parts[1].trim().split(" ").firstOrNull() ?: return null
        val end = parseTimestamp(endPart.takeLast(12)) ?: return null
        return start to end
    }

    /** Aceita HH:MM:SS,mmm / HH:MM:SS.mmm / MM:SS.mmm */
    fun parseTimestamp(ts: String): Long? {
        val t = ts.trim().replace(",", ".")
        val regex = Regex("(?:(\\d+):)?(\\d+):(\\d+(?:\\.\\d+)?)")
        val m = regex.matchEntire(t) ?: return null
        val h = m.groupValues[1].ifEmpty { "0" }.toLong()
        val min = m.groupValues[2].toLong()
        val sec = (m.groupValues[3].toDouble() * 1000).toLong()
        return h * 3_600_000 + min * 60_000 + sec
    }
}
