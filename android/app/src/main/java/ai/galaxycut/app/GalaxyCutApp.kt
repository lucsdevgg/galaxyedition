package ai.galaxycut.app

import android.app.Application

class GalaxyCutApp : Application() {
    companion object {
        lateinit var instance: GalaxyCutApp
            private set
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
    }
}
