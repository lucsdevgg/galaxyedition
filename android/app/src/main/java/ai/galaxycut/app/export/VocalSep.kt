package ai.galaxycut.app.export

import ai.galaxycut.app.editor.ChromaCfg
import ai.galaxycut.app.editor.Clip
import ai.galaxycut.app.editor.ClipKind
import ai.galaxycut.app.editor.MediaAsset
import ai.galaxycut.app.editor.MediaLibrary
import ai.galaxycut.app.editor.Project
import ai.galaxycut.app.editor.ProjectStore
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File

/**
 * Separação vocal (feature 11): mid/side em estéreo → vocal.wav +
 * instrumental.wav salvos em Música/GalaxyCut AI, com opção de adicionar
 * ao projeto atual.
 */
object VocalSep {

    data class Outcome(val vocal: File?, val instrumental: File?)

    /**
     * Pipeline completo: decodifica → separa → salva WAVs.
     * Retorna par de arquivos (vocal, instrumental) — um deles pode ser
     * null se o áudio não for estéreo.
     */
    fun run(sourcePath: String, workDir: File, onProgress: (Int) -> Unit): Outcome {
        workDir.mkdirs()
        val pcm = AudioPipeline.decodePcm(sourcePath, 0, Long.MAX_VALUE / 4)
            ?: return Outcome(null, null)
        onProgress(40)
        val sep = Dsp.separateVocals(pcm.samples)
            ?: return Outcome(null, null) // mono
        onProgress(70)
        val stamp = System.currentTimeMillis()
        val vocalFile = File(workDir, "vocal_$stamp.wav")
        val instFile = File(workDir, "instrumental_$stamp.wav")
        AudioPipeline.writeWav(sep.first, AudioPipeline.TARGET_SR, 2, vocalFile)
        AudioPipeline.writeWav(sep.second, AudioPipeline.TARGET_SR, 2, instFile)
        onProgress(100)
        return Outcome(vocalFile, instFile)
    }

    /** Adiciona um WAV ao projeto atual como clipe de áudio. */
    fun addWavToProject(project: Project, wav: File, label: String): Clip? {
        val asset = MediaLibrary.probe(project, wav, ClipKind.AUDIO) ?: return null
        val clip = Clip(
            id = "c" + java.util.UUID.randomUUID().toString().take(8),
            kind = ClipKind.AUDIO,
            assetId = asset.id,
            startMs = project.durationMs(),
            durationMs = asset.durationMs.coerceAtLeast(200L),
            sourceInMs = 0, sourceOutMs = asset.durationMs
        )
        project.clips.add(clip)
        ProjectStore.save(project)
        return clip
    }

    fun saveWavToMusic(context: Context, file: File): String? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = android.content.ContentValues().apply {
                    put(MediaStore.Audio.Media.DISPLAY_NAME, file.name)
                    put(MediaStore.Audio.Media.MIME_TYPE, "audio/wav")
                    put(MediaStore.Audio.Media.RELATIVE_PATH, Environment.DIRECTORY_MUSIC + "/GalaxyCut AI")
                    put(MediaStore.Audio.Media.IS_PENDING, 1)
                }
                val uri = context.contentResolver.insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, values)
                    ?: return null
                context.contentResolver.openOutputStream(uri)?.use { o -> file.inputStream().use { it.copyTo(o) } }
                values.clear()
                values.put(MediaStore.Audio.Media.IS_PENDING, 0)
                context.contentResolver.update(uri, values, null, null)
                uri.toString()
            } else {
                val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), "GalaxyCut AI").apply { mkdirs() }
                val dest = File(dir, file.name)
                file.copyTo(dest, overwrite = true)
                dest.absolutePath
            }
        } catch (e: Exception) {
            null
        }
    }
}
