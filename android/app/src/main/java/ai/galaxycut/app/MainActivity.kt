package ai.galaxycut.app

import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import androidx.fragment.app.Fragment
import ai.galaxycut.app.databinding.ActivityMainBinding
import ai.galaxycut.app.ui.EditorFragment
import ai.galaxycut.app.ui.HomeFragment
import ai.galaxycut.app.ui.ModelsFragment
import ai.galaxycut.app.ui.PackagesFragment
import ai.galaxycut.app.ui.SettingsFragment

/** Host com navegação inferior de 5 abas (padrão TuneGrab). */
class MainActivity : AppCompatActivity() {

    private lateinit var b: ActivityMainBinding

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        b = ActivityMainBinding.inflate(layoutInflater)
        setContentView(b.root)

        b.bottomNav.setOnItemSelectedListener { item ->
            when (item.itemId) {
                R.id.nav_home -> show(HomeFragment(), "home")
                R.id.nav_editor -> show(EditorFragment(), "editor")
                R.id.nav_packages -> show(PackagesFragment(), "packages")
                R.id.nav_models -> show(ModelsFragment(), "models")
                R.id.nav_settings -> show(SettingsFragment(), "settings")
            }
            true
        }

        if (savedInstanceState == null) {
            b.bottomNav.selectedItemId = R.id.nav_home
        }
    }

    fun openTab(id: Int) {
        b.bottomNav.selectedItemId = id
    }

    private fun show(f: Fragment, tag: String) {
        supportFragmentManager.beginTransaction()
            .replace(R.id.fragment_container, f, tag)
            .commitAllowingStateLoss()
    }
}
