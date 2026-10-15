package ai.galaxycut.app.export

import ai.galaxycut.app.editor.Clip
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.File

/**
 * v1.7.0 — inverter vídeo (reverse): extrai os frames do trecho para JPEGs
 * em cache (streaming, memória constante) e devolve um leitor que entrega
 * os frames EM ORDEM INVERTIDA. O speed map continua aplicando por cima
 * (tempo uniforme de 1/fps por frame extraído).
 */
object ReverseCache {

    class ReversedClip(val files: List<File>) {
        /** Itera os frames invertidos como bitmaps (recycle é responsabilidade do chamador). */
        fun bitmaps(): Iterator<Pair<Bitmap, Int>> = object : Iterator<Pair<Bitmap, Int>> {
            var idx = files.size - 1
            override fun hasNext(): Boolean = idx >= 0
            override fun next(): Pair<Bitmap, Int> {
                val f = files[idx]; idx--
                val bmp = BitmapFactory.decodeFile(f.absolutePath)
                    ?: Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888)
                return bmp to idx + 1
            }
        }
    }

    /**
     * Extrai o trecho do clipe para JPEGs (progress 0..100 via cb).
     * Cancele com isCancelled. Limita a ~60 s por clipe invertido (proteção de espaço).
     */
    fun extract(
        clip: Clip,
        assetPath: String,
        outDir: File,
        maxDim: Int,
        fps: Int = 24,
        onProgress: (Int) -> Unit = {},
        isCancelled: () -> Boolean = { false }
    ): ReversedClip? {
        val dur = clip.sourceOutMs - clip.sourceInMs
        val cappedDur = minOf(dur, 60_000L)
        val srcIn = clip.sourceInMs + if (dur > 60_000L) (dur - 60_000L) / 2 else 0 // mantém o meio
        val srcOut = srcIn + cappedDur
        outDir.mkdirs()
        val frameDurMs = 1000f / fps
        var t = srcIn.toFloat()
        val files = mutableListOf<File>()
        try {
            val reader = VideoPipeline.VideoFrameReader(assetPath, (srcIn * 1000).toLong(), (srcOut * 1000).toLong(), maxDim)
            var nextTarget = srcIn.toFloat()
            try {
                while (reader.hasNext()) {
                    if (isCancelled()) return null
                    val f = reader.next()
                    if (f.ptsUs / 1000f < nextTarget - frameDurMs * 0.5f) { f.bitmap.recycle(); continue }
                    val file = File(outDir, "rev_%05d.jpg".format(files.size))
                    java.io.FileOutputStream(file).use { fos -> f.bitmap.compress(Bitmap.CompressFormat.JPEG, 88, fos) }
                    files.add(file)
                    f.bitmap.recycle()
                    nextTarget += frameDurMs
                    if (nextTarget >= srcOut) break
                    onProgress(((nextTarget - srcIn) * 100 / cappedDur).toInt().coerceIn(0, 99))
                }
            } finally { reader.close() }
        } catch (e: Exception) {
            files.forEach { it.delete() }
            return null
        }
        if (files.isEmpty()) return null
        onProgress(100)
        return ReversedClip(files)
    }

    /** Limpa o cache de reverse de um projeto. */
    fun clearDir(dir: File?) {
        dir?.takeIf { it.exists() }?.deleteRecursively()
    }
}
