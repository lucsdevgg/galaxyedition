package ai.galaxycut.app.media

import android.content.Context
import android.graphics.Typeface
import java.io.File

/**
 * v1.7.0 — gerenciador de fontes externas (.ttf / .otf):
 * - importa via SAF (copia para filesDir/fonts)
 * - cache de Typeface por caminho
 * - lista para o seletor do editor de texto
 */
object FontStore {

    fun dir(ctx: Context): File = File(ctx.filesDir, "fonts").apply { mkdirs() }

    /** Importa do Uri (SAF). Retorna o caminho local ou null. */
    fun import(ctx: Context, uri: android.net.Uri): String? {
        return try {
            val name = queryName(ctx, uri) ?: "fonte_${System.currentTimeMillis()}.ttf"
            val safe = name.replace(Regex("[^A-Za-z0-9_.\\- ]"), "_")
            val dest = File(dir(ctx), safe)
            ctx.contentResolver.openInputStream(uri)?.use { input ->
                dest.outputStream().use { input.copyTo(it) }
            } ?: return null
            // valida carregando
            val tf = Typeface.createFromFile(dest)
            if (tf == null) { dest.delete(); return null }
            dest.absolutePath
        } catch (e: Exception) {
            null
        }
    }

    fun list(ctx: Context): List<File> =
        dir(ctx).listFiles { f -> f.extension.lowercase() in setOf("ttf", "otf") }?.sortedBy { it.name } ?: emptyList()

    fun typeface(path: String): Typeface? = try { Typeface.createFromFile(path) } catch (e: Exception) { null }

    fun displayName(f: File): String = f.nameWithoutExtension.replace(Regex("[_\\-]+"), " ").trim()

    private fun queryName(ctx: Context, uri: android.net.Uri): String? {
        return try {
            ctx.contentResolver.query(uri, null, null, null, null)?.use { c ->
                val idx = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME)
                if (idx >= 0 && c.moveToFirst()) c.getString(idx) else null
            }
        } catch (e: Exception) { null }
    }
}
