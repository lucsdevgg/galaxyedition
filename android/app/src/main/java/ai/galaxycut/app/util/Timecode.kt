package ai.galaxycut.app.util

/** Formatação de tempo para o editor (régua, clipes, export). */
object Timecode {
    fun mmss(ms: Long): String {
        val totalSec = ms / 1000
        return String.format("%02d:%02d", totalSec / 60, totalSec % 60)
    }

    fun mmssMs(ms: Long): String {
        val totalSec = ms / 1000
        return String.format("%02d:%02d.%03d", totalSec / 60, totalSec % 60, ms % 1000)
    }

    fun srt(ms: Long): String {
        val h = ms / 3_600_000
        val m = (ms % 3_600_000) / 60_000
        val s = (ms % 60_000) / 1000
        val msec = ms % 1000
        return String.format("%02d:%02d:%02d,%03d", h, m, s, msec)
    }

    fun humanBytes(bytes: Long): String {
        if (bytes < 1024) return "$bytes B"
        val kb = bytes / 1024.0
        if (kb < 1024) return String.format("%.1f KB", kb)
        val mb = kb / 1024
        if (mb < 1024) return String.format("%.1f MB", mb)
        return String.format("%.2f GB", mb / 1024)
    }
}
