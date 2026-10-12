package ai.galaxycut.app.ui

import ai.galaxycut.app.R
import ai.galaxycut.app.databinding.FragmentSettingsBinding
import ai.galaxycut.app.packages.PackagesRepository
import ai.galaxycut.app.util.Timecode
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
        b.txtVersion.text = getString(R.string.settings_version, "1.4.3 (143)")
        b.txtStorage.text = getString(R.string.settings_storage, Timecode.humanBytes(PackagesRepository.storageUsed()))
    }
}
