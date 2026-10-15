package ai.galaxycut.app.editor

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import java.io.File
import java.util.UUID

/** Importa mídia para o projeto (cópia local + probe de metadados + miniaturas). */
object MediaLibrary {

    fun import(ctx: Context, project: Project, uri: Uri): MediaAsset? {
        val resolver = ctx.contentResolver
        val mime = resolver.getType(uri) ?: ""
        val kind = when {
            mime.startsWith("video") -> ClipKind.VIDEO
            mime.startsWith("audio") -> ClipKind.AUDIO
            mime.startsWith("image") -> ClipKind.IMAGE
            else -> guessByExt(uri) ?: return null
        }

        val dir = File(ProjectStore.dirOf(project), "media").apply { mkdirs() }
        val ext = when (kind) {
            ClipKind.VIDEO -> "mp4"
            ClipKind.AUDIO -> "m4a"
            else -> "jpg"
        }
        val dest = File(dir, "m_${UUID.randomUUID().toString(8)}.$ext")

        resolver.openInputStream(uri)?.use { input ->
            dest.outputStream().use { output -> input.copyTo(output) }
        } ?: return null

        return probe(project, dest, kind)
    }

    private fun guessByExt(uri: Uri): ClipKind? {
        val s = uri.toString().lowercase()
        return when {
            s.endsWith(".mp4") || s.endsWith(".mov") || s.endsWith(".webm") || s.endsWith(".mkv") || s.endsWith(".avi") -> ClipKind.VIDEO
            s.endsWith(".m4a") || s.endsWith(".mp3") || s.endsWith(".wav") || s.endsWith(".ogg") || s.endsWith(".opus") || s.endsWith(".flac") -> ClipKind.AUDIO
            s.endsWith(".jpg") || s.endsWith(".jpeg") || s.endsWith(".png") || s.endsWith(".webp") || s.endsWith(".gif") -> ClipKind.IMAGE
            else -> null
        }
    }

    /** v1.7.0 — importa um ARQUIVO local (estoque, extração, SFX gerado). */
    fun importFile(ctx: Context, project: Project, src: File, kindHint: ClipKind? = null): MediaAsset? {
        return try {
            val kind = kindHint ?: when {
                src.extension.lowercase() in setOf("mp4", "mov", "webm", "mkv", "avi", "3gp") -> ClipKind.VIDEO
                src.extension.lowercase() in setOf("m4a", "mp3", "wav", "ogg", "opus", "flac", "aac") -> ClipKind.AUDIO
                else -> ClipKind.IMAGE
            }
            val dir = File(ProjectStore.dirOf(project), "media").apply { mkdirs() }
            val dest = File(dir, "m_${UUID.randomUUID().toString(8)}.${src.extension.lowercase().ifEmpty { "dat" }}")
            src.copyTo(dest, overwrite = true)
            probe(project, dest, kind)
        } catch (e: Exception) {
            null
        }
    }

    /** v1.7.0 — registra um arquivo já dentro do projeto sem copiar. */
    fun registerExisting(project: Project, file: File, kind: ClipKind): MediaAsset? = probe(project, file, kind)

    /** Probe com MediaMetadataRetriever — duração/frames reais (paridade com v1.4.3 desktop). */
    fun probe(project: Project, file: File, kind: ClipKind): MediaAsset? {
        val mmr = MediaMetadataRetriever()
        return try {
            mmr.setDataSource(file.absolutePath)
            val durationMs = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
            var w = 0; var h = 0
            if (kind == ClipKind.IMAGE) {
                val bmp = mmr.frameAtTime
                w = bmp?.width ?: 0; h = bmp?.height ?: 0
            } else {
                w = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
                h = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
            }
            val asset = MediaAsset(
                id = "a" + UUID.randomUUID().toString().take(8),
                path = file.absolutePath,
                kind = kind,
                durationMs = if (kind == ClipKind.IMAGE) 5000L else durationMs,
                width = w, height = h,
                name = file.nameWithoutExtension
            )
            project.assets.add(asset)
            ProjectStore.save(project)
            asset
        } catch (e: Exception) {
            null
        } finally {
            runCatching { mmr.release() }
        }
    }

    /** Miniatura de um instante (para timeline e demos de efeito). */
    fun thumbnail(asset: MediaAsset, atMs: Long, maxDim: Int = 160): Bitmap? {
        if (asset.kind == ClipKind.AUDIO) return null
        val mmr = MediaMetadataRetriever()
        return try {
            mmr.setDataSource(asset.path)
            val bmp = mmr.getFrameAtTime(atMs * 1000, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
            scaleDown(bmp, maxDim)
        } catch (e: Exception) {
            null
        } finally {
            runCatching { mmr.release() }
        }
    }

    fun scaleDown(bmp: Bitmap?, maxDim: Int): Bitmap? {
        if (bmp == null) return null
        val scale = maxDim.toFloat() / maxOf(bmp.width, bmp.height)
        if (scale >= 1f) return bmp
        return Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt().coerceAtLeast(1), (bmp.height * scale).toInt().coerceAtLeast(1), true)
    }
}

private fun UUID.toString(n: Int) = this.toString().replace("-", "").take(n)
