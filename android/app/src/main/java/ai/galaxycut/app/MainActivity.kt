package ai.galaxycut.app

import ai.galaxycut.app.util.Safe
import ai.galaxycut.app.util.safeClick
import android.os.Bundle
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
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
            val f = when (item.itemId) {
                R.id.nav_home -> HomeFragment()
                R.id.nav_editor -> EditorFragment()
                R.id.nav_packages -> PackagesFragment()
                R.id.nav_models -> ModelsFragment()
                R.id.nav_settings -> SettingsFragment()
                else -> return@setOnItemSelectedListener true
            }
            show(f)
            true
        }

        if (savedInstanceState == null) {
            b.bottomNav.selectedItemId = R.id.nav_home
        }
    }

    fun openTab(id: Int) {
        Safe.run("openTab") { b.bottomNav.selectedItemId = id }
    }

    /** Troca de aba protegida: se o fragment quebrar, mostra o erro na tela
     *  em vez de fechar o app. */
    private fun show(f: Fragment) {
        val ok = Safe.run("show-tab") {
            supportFragmentManager.beginTransaction()
                .replace(R.id.fragment_container, f)
                .commitAllowingStateLoss()
        }
        if (ok == null) {
            // último recurso: erro visível dentro do container
            val container = findViewById<ViewGroup>(R.id.fragment_container)
            container.removeAllViews()
            container.addView(
                Safe.errorView(this, "Esta aba falhou ao abrir", null),
                FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
            )
        }
    }
}
