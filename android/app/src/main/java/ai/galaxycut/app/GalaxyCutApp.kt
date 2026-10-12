package ai.galaxycut.app

import ai.galaxycut.app.util.Safe
import android.app.Application

class GalaxyCutApp : Application() {
    companion object {
        lateinit var instance: GalaxyCutApp
            private set
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
        installCrashShield()
    }

    /**
     * v1.6.0 — escudo de crash: QUALQUER exceção não tratada (inclusive em
     * coroutines e threads) é registrada e exibida no CrashActivity com o
     * stack completo. O app nunca mais fecha "do nada" sem mostrar o motivo.
     */
    private fun installCrashShield() {
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            Safe.run("shield") { Safe.log(e, "fatal@${t.name}") }
            Safe.reportFatal(e)
        }
    }
}
