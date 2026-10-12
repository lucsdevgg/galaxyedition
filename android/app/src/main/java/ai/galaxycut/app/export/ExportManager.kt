package ai.galaxycut.app.export

import ai.galaxycut.app.GalaxyCutApp
import ai.galaxycut.app.R
import ai.galaxycut.app.editor.Project
import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.io.File

/**
 * Gerenciador de export em app (sem serviço em primeiro plano — a causa de
 * crashes FGS do Android 14 na v1.4.3). Estado observável por qualquer aba,
 * notificação best-effort e cancelamento imediato.
 */
object ExportManager {

    @Volatile var running: Boolean = false
        private set
    @Volatile var percent: Int = 0
        private set
    @Volatile var statusText: String = ""
    @Volatile var lastDonePath: String? = null
    @Volatile var lastError: String? = null

    @Volatile private var cancelRequested = false
    private var wakeLock: PowerManager.WakeLock? = null

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    fun start(project: Project, height: Int) {
        if (running) return
        running = true
        cancelRequested = false
        percent = 0
        lastError = null
        lastDonePath = null
        statusText = GalaxyCutApp.instance.getString(R.string.export_running, 0)

        acquireWakeLock()
        notifyProgress(0)

        scope.launch {
            val ctx = GalaxyCutApp.instance
            val dir = File(ctx.getExternalFilesDir(null) ?: ctx.filesDir, "exports").apply { mkdirs() }
            val out = File(dir, "export_${System.currentTimeMillis()}.mp4")
            try {
                val file = NativeExport.export(
                    ctx, project, height, out,
                    onProgress = { p ->
                        percent = p.coerceIn(0, 100)
                        statusText = ctx.getString(R.string.export_running, percent)
                        if (p % 10 == 0) notifyProgress(p)
                    },
                    isCancelled = { cancelRequested }
                )
                val saved = NativeExport.saveToMovies(ctx, file, project.name)
                if (saved != null) file.delete()
                lastDonePath = saved ?: file.absolutePath
                statusText = ctx.getString(R.string.export_done)
                percent = 100
                notifyDone()
            } catch (e: NativeExport.CancelledException) {
                statusText = ctx.getString(R.string.export_cancelled)
                out.delete()
            } catch (e: Throwable) {
                // v1.6.0: captura Throwable (inclui OutOfMemoryError) — export
                // com memória cheia mostra mensagem em vez de fechar o app
                lastError = if (e is OutOfMemoryError)
                    "memória insuficiente para esta resolução — tente 720p"
                else e.message ?: e.toString()
                statusText = ctx.getString(R.string.export_error, lastError)
                out.delete()
            } finally {
                running = false
                releaseWakeLock()
            }
        }
    }

    fun cancel() { cancelRequested = true }

    private fun acquireWakeLock() {
        try {
            val pm = GalaxyCutApp.instance.getSystemService(android.content.Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "galaxycut:export")
                ?.apply { acquire(20 * 60 * 1000L) }
        } catch (_: Exception) {}
    }

    private fun releaseWakeLock() {
        runCatching { if (wakeLock?.isHeld == true) wakeLock?.release() }
        wakeLock = null
    }

    // ---------------- notificações (best-effort, sem crash) ----------------

    private const val CHANNEL_ID = "gc_export"
    private const val NOTIF_ID = 41

    private fun canNotify(): Boolean {
        val ctx = GalaxyCutApp.instance
        return if (Build.VERSION.SDK_INT >= 33) {
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        } else true
    }

    private fun buildNotification(text: String, progress: Int, done: Boolean): Notification {
        val ctx = GalaxyCutApp.instance
        val nm = ctx.getSystemService(android.content.Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, ctx.getString(R.string.export_notification_channel), NotificationManager.IMPORTANCE_LOW)
            )
        }
        val contentIntent = PendingIntent.getActivity(
            ctx, 0, Intent(ctx, ai.galaxycut.app.MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return androidx.core.app.NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_export)
            .setContentTitle("GalaxyCut AI")
            .setContentText(text)
            .setProgress(100, progress, !done && progress == 0)
            .setOngoing(!done)
            .setContentIntent(contentIntent)
            .build()
    }

    private fun notifyProgress(p: Int) {
        if (!canNotify()) return
        try {
            val ctx = GalaxyCutApp.instance
            val nm = ctx.getSystemService(android.content.Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(NOTIF_ID, buildNotification(ctx.getString(R.string.export_running, p), p, false))
        } catch (_: Exception) {}
    }

    private fun notifyDone() {
        if (!canNotify()) return
        try {
            val ctx = GalaxyCutApp.instance
            val nm = ctx.getSystemService(android.content.Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(NOTIF_ID, buildNotification(ctx.getString(R.string.export_done), 100, true))
        } catch (_: Exception) {}
    }
}
