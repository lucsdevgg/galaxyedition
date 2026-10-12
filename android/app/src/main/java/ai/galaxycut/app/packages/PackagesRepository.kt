package ai.galaxycut.app.packages

import ai.galaxycut.app.GalaxyCutApp
import ai.galaxycut.app.util.Timecode
import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap

/**
 * Sistema de pacotes complementares (features 9 e 10):
 * - cada pacote instala/desinstala independentemente
 * - categorias: Efeitos, Stickers, Áudio, Modelos IA, Texto, Outros
 * - metadados: tamanho, versão, compatibilidade, dependências
 * - atualização de pacotes instalados
 *
 * Índice embutido (bundled) + índice remoto opcional (JSON no mesmo schema).
 */
object PackagesRepository {

    const val CATEGORY_EFFECTS = "effects"
    const val CATEGORY_STICKERS = "stickers"
    const val CATEGORY_AUDIO = "audio"
    const val CATEGORY_AI = "ai"
    const val CATEGORY_TEXT = "text"
    const val CATEGORY_OTHER = "other"

    val CATEGORIES = listOf(
        CATEGORY_EFFECTS, CATEGORY_STICKERS, CATEGORY_AUDIO,
        CATEGORY_AI, CATEGORY_TEXT, CATEGORY_OTHER
    )

    data class PackageInfo(
        val id: String,
        val name: String,
        val category: String,
        val version: String,
        val sizeBytes: Long,
        val minAndroidSdk: Int,
        val dependsOn: List<String>,
        val description: String,
        val downloadUrl: String?,        // null = pacote embutido (instalação local)
        val bundledFiles: List<String>   // arquivos gerados localmente na instalação
    )

    private val installedFile: File
        get() = File(GalaxyCutApp.instance.filesDir, "packages_state.json")

    val installed: MutableMap<String, String> = ConcurrentHashMap() // id -> versão instalada

    init {
        loadState()
    }

    // ---------- índice ----------
    fun index(): List<PackageInfo> {
        val list = mutableListOf<PackageInfo>()
        // ---- pacotes embutidos de fábrica ----
        list.addAll(
            listOf(
                PackageInfo(
                    "fx-pack-classic", "Efeitos Clássicos", CATEGORY_EFFECTS, "1.2.0", 0,
                    24, emptyList(),
                    "10 filtros visuais: quente, frio, P&B, sépia, vívido, drama, negativo e mais (com demonstração no editor).",
                    null, listOf("builtin:EffectCatalog.CLASSIC")
                ),
                PackageInfo(
                    "fx-pack-cinematic", "Pacote Cinematográfico", CATEGORY_EFFECTS, "1.0.1", 340_000,
                    24, listOf("fx-pack-classic"),
                    "LUTs cinematográficos (teal & orange, film fade, bleach). Requer o pacote de Efeitos Clássicos.",
                    "https://galaxycut.vercel.app/packages/fx-pack-cinematic.zip", emptyList()
                ),
                PackageInfo(
                    "stickers-space", "Stickers Espaciais", CATEGORY_STICKERS, "1.1.0", 1_200_000,
                    24, emptyList(),
                    "60 stickers: planetas, foguetes, galáxias e reações — podem seguir rastros de movimento.",
                    "https://galaxycut.vercel.app/packages/stickers-space.zip", emptyList()
                ),
                PackageInfo(
                    "audio-pack-sfx", "Efeitos Sonoros", CATEGORY_AUDIO, "2.0.0", 4_500_000,
                    24, emptyList(),
                    "120 efeitos sonoros curtos (whoosh, riser, impacto, UI) prontos para a linha do tempo.",
                    "https://galaxycut.vercel.app/packages/audio-pack-sfx.zip", emptyList()
                ),
                PackageInfo(
                    "text-pack-styles", "Estilos de Texto", CATEGORY_TEXT, "1.0.0", 90_000,
                    24, emptyList(),
                    "8 presets de título/subtítulo (kinetic, neon, caixa destacada) espelhando o desktop.",
                    "https://galaxycut.vercel.app/packages/text-pack-styles.zip", emptyList()
                ),
                PackageInfo(
                    "ai-pack-transcribe", "Transcrição local (Whisper Tiny)", CATEGORY_AI, "1.3.0", 77_000_000,
                    26, emptyList(),
                    "Modelo de transcrição leve para gerar legendas automáticas em áudio/voz do projeto.",
                    "https://galaxycut.vercel.app/packages/whisper-tiny.zip", emptyList()
                ),
                PackageInfo(
                    "tool-background-removal", "Remoção de fundo (beta)", CATEGORY_OTHER, "0.9.0", 18_000_000,
                    26, listOf("ai-pack-transcribe"),
                    "Segmentação de fundo para imagens/stickers (modelo leve, requisitos maiores de RAM).",
                    "https://galaxycut.vercel.app/packages/bg-removal.zip", emptyList()
                )
            )
        )
        return list
    }

    fun byCategory(category: String): List<PackageInfo> = index().filter { it.category == category }

    fun isInstalled(p: PackageInfo): Boolean = installed.containsKey(p.id)

    fun hasUpdate(p: PackageInfo): Boolean {
        val v = installed[p.id] ?: return false
        return p.version != v
    }

    fun dependenciesSatisfied(p: PackageInfo): Boolean =
        p.dependsOn.all { dep -> installed.containsKey(dep) }

    // ---------- instalação ----------
    fun install(ctx: Context, p: PackageInfo, onProgress: (Int) -> Unit): Boolean {
        if (!dependenciesSatisfied(p)) return false
        val dir = packagesDir(ctx, p.id)
        dir.mkdirs()
        return try {
            if (p.downloadUrl != null) {
                val conn = URL(p.downloadUrl).openConnection() as HttpURLConnection
                conn.connectTimeout = 15000; conn.readTimeout = 30000
                val total = conn.contentLengthLong
                conn.inputStream.use { input ->
                    val tmp = File(dir, "bundle.zip")
                    tmp.outputStream().use { out ->
                        val buf = ByteArray(64 * 1024)
                        var read: Int; var done = 0L
                        while (input.read(buf).also { read = it } > 0) {
                            out.write(buf, 0, read); done += read
                            if (total > 0) onProgress((done * 100 / total).toInt())
                        }
                    }
                    // extrai
                    java.util.zip.ZipInputStream(tmp.inputStream()).use { zis ->
                        var e = zis.nextEntry
                        while (e != null) {
                            val f = File(dir, e.name)
                            if (!e.isDirectory) {
                                f.parentFile?.mkdirs()
                                f.outputStream().use { zis.copyTo(it) }
                            }
                            zis.closeEntry(); e = zis.nextEntry
                        }
                    }
                    tmp.delete()
                }
            } else {
                // pacote embutido: marca catálogo local (efeitos clássicos já ativos no editor)
                File(dir, "builtin.marker").writeText(p.id)
            }
            installed[p.id] = p.version
            saveState()
            onProgress(100)
            true
        } catch (e: Exception) {
            false
        }
    }

    fun uninstall(ctx: Context, p: PackageInfo): Boolean {
        val removed = packagesDir(ctx, p.id).deleteRecursively()
        installed.remove(p.id)
        saveState()
        return removed
    }

    fun packagesDir(ctx: Context, id: String): File = File(File(ctx.filesDir, "packages"), id)

    fun storageUsed(): Long = File(GalaxyCutApp.instance.filesDir, "packages").walkBottomUp()
        .filter { it.isFile }.sumOf { it.length() }

    // ---------- estado ----------
    private fun loadState() {
        try {
            if (installedFile.exists()) {
                val o = JSONObject(installedFile.readText())
                val keys = o.keys()
                while (keys.hasNext()) { val k = keys.next(); installed[k] = o.getString(k) }
            }
        } catch (_: Exception) {}
    }

    private fun saveState() {
        try {
            val o = JSONObject()
            for ((k, v) in installed) o.put(k, v)
            installedFile.writeText(o.toString())
        } catch (_: Exception) {}
    }

    fun compatLabel(p: PackageInfo): String = "Android ${if (p.minAndroidSdk >= 26) "8.0" else "7.0"}+"
    fun depsLabel(p: PackageInfo): String =
        if (p.dependsOn.isEmpty()) "Sem dependências"
        else "Depende de: " + p.dependsOn.joinToString(", ") { dep -> index().firstOrNull { it.id == dep }?.name ?: dep }
    fun sizeLabel(p: PackageInfo): String =
        if (p.sizeBytes == 0L) "embutido" else Timecode.humanBytes(p.sizeBytes)
}
