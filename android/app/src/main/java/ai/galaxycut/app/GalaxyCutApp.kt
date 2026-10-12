package ai.galaxycut.app

import android.app.Application
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter

class GalaxyCutApp : Application() {
    companion object {
        lateinit var instance: GalaxyCutApp
            private set
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
        installCrashLogger()
    }

    /** Registra crashes em arquivo para diagnóstico — nunca engole o crash. */
    private fun installCrashLogger() {
        val default = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            try {
                val sw = StringWriter()
                e.printStackTrace(PrintWriter(sw))
                File(filesDir, "crash_log.txt").appendText(
                    "\n==== ${System.currentTimeMillis()} thread=${t.name} ====\n$sw"
                )
            } catch (_: Exception) {}
            default?.uncaughtException(t, e)
        }
    }
}
