package ai.galaxycut.app.export

import ai.galaxycut.app.R
import ai.galaxycut.app.editor.Project
import ai.galaxycut.app.util.Timecode
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.IBinder
import android.provider.MediaStore
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.io.File

/**
 * Serviço em primeiro plano do export (padrão TuneGrab): notificação com
 * progresso, sobrevive a mudar de aba, salva em Filmes/GalaxyCut AI.
 */
class ExportService : Service() {

    companion object {
        const val EXTRA_PROJECT_ID = "project_id"
        const val EXTRA_HEIGHT = "extra_height"
        const val CHANNEL_ID = "gc_export"
        const val NOTIF_ID = 41
        var running = false
        var lastPercent = 0
        var lastMessage: String? = null
        var lastDonePath: String? = null
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var engine: ExportEngine? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val projectId = intent?.getStringExtra(EXTRA_PROJECT_ID) ?: return START_NOT_STICKY
        val height = intent.getIntExtra(EXTRA_HEIGHT, 1080)
        val project = ai.galaxycut.app.editor.ProjectStore.load(projectId)
        if (project == null || running) { stopSelf(); return START_NOT_STICKY }

        startForeground(NOTIF_ID, buildNotification(getString(R.string.export_running, 0), 0))
        running = true
        lastDonePath = null

        scope.launch {
            val eng = ExportEngine(applicationContext, project)
            engine = eng
            // estabilização pré-computada pelo EditorFragment fica em memória do projeto:
            eng.export(height, object : ExportEngine.Listener {
                override fun onProgress(percent: Int) {
                    lastPercent = percent
                    updateNotification(getString(R.string.export_running, percent), percent)
                }

                override fun onDone(outputFile: File) {
                    val saved = saveToMovies(outputFile, project)
                    lastMessage = getString(R.string.export_done)
                    lastDonePath = saved
                    running = false
                    stopForeground(STOP_FOREGROUND_DETACH)
                    stopSelf()
                }

                override fun onError(message: String) {
                    lastMessage = getString(R.string.export_error, message)
                    running = false
                    stopForeground(STOP_FOREGROUND_DETACH)
                    stopSelf()
                }
            })
        }
        return START_NOT_STICKY
    }

    private fun saveToMovies(file: File, project: Project): String? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Video.Media.DISPLAY_NAME, "GalaxyCutAI_${project.name.replace(Regex("\\W"), "_")}_${System.currentTimeMillis()}.mp4")
                    put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                    put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/GalaxyCut AI")
                    put(MediaStore.Video.Media.IS_PENDING, 1)
                }
                val resolver = applicationContext.contentResolver
                val uri: Uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: return null
                resolver.openOutputStream(uri)?.use { out -> file.inputStream().use { it.copyTo(out) } }
                values.clear()
                values.put(MediaStore.Video.Media.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                uri.toString()
            } else {
                val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "GalaxyCut AI").apply { mkdirs() }
                val dest = File(dir, file.name)
                file.copyTo(dest, overwrite = true)
                dest.absolutePath
            }
        } catch (e: Exception) {
            null
        }
    }

    private fun buildNotification(text: String, percent: Int): Notification {
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, getString(R.string.export_notification_channel), NotificationManager.IMPORTANCE_LOW)
            )
        }
        val contentIntent = PendingIntent.getActivity(
            this, 0, Intent(this, ai.galaxycut.app.MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_export)
            .setContentTitle("GalaxyCut AI")
            .setContentText(text)
            .setProgress(100, percent, percent == 0)
            .setOngoing(true)
            .setContentIntent(contentIntent)
            .build()
    }

    private fun updateNotification(text: String, percent: Int) {
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIF_ID, buildNotification(text, percent))
    }

    override fun onDestroy() {
        engine?.cancel()
        scope.cancel()
        super.onDestroy()
    }
}
