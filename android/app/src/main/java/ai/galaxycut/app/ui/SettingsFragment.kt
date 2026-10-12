package ai.galaxycut.app.ui

import ai.galaxycut.app.BuildConfig
import ai.galaxycut.app.CrashActivity
import ai.galaxycut.app.R
import ai.galaxycut.app.databinding.FragmentSettingsBinding
import ai.galaxycut.app.packages.PackagesRepository
import ai.galaxycut.app.util.Safe
import ai.galaxycut.app.util.Timecode
import ai.galaxycut.app.util.safeClick
import android.content.Intent
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.Fragment

class SettingsFragment : Fragment() {

    private var _b: FragmentSettingsBinding? = null
    private val b get() = _b!!

    override fun onCreateView(i: LayoutInflater, c: ViewGroup?, s: Bundle?): View {
        _b = FragmentSettingsBinding.inflate(i, c, false)
        return b.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        // v1.6.0: setup protegido + versão REAL (antes mostrava "1.4.3" fixo,
        // o que fazia o usuário achar que estava com o APK antigo)
        Safe.run("settings-setup") {
            b.txtVersion.text = getString(R.string.settings_version,
                "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
            b.txtStorage.text = getString(R.string.settings_storage,
                Timecode.humanBytes(PackagesRepository.storageUsed()))
            b.btnViewLog.safeClick {
                startActivity(Intent(requireContext(), CrashActivity::class.java))
            }
        }
    }
}
