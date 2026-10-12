package ai.galaxycut.app.ui

import ai.galaxycut.app.MainActivity
import ai.galaxycut.app.R
import ai.galaxycut.app.databinding.ItemCardBinding
import ai.galaxycut.app.packages.ModelsCatalog
import ai.galaxycut.app.packages.PackagesRepository
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Toast
import androidx.fragment.app.Fragment
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import ai.galaxycut.app.databinding.FragmentModelsBinding

/**
 * Aba Modelos IA (features 6 e 11): catálogo com capacidades, idiomas,
 * tamanho, requisitos + download/execução local quando disponível.
 */
class ModelsFragment : Fragment() {

    private var _b: FragmentModelsBinding? = null
    private val b get() = _b!!

    override fun onCreateView(i: LayoutInflater, c: ViewGroup?, s: Bundle?): View {
        _b = FragmentModelsBinding.inflate(i, c, false)
        return b.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        b.modelsList.layoutManager = LinearLayoutManager(requireContext())
        b.modelsList.adapter = ModelAdapter(ModelsCatalog.ALL)
    }

    private fun refresh() {
        b.modelsList.adapter = ModelAdapter(ModelsCatalog.ALL)
    }

    private inner class ModelAdapter(val items: List<ModelsCatalog.ModelInfo>) :
        RecyclerView.Adapter<ModelAdapter.VH>() {

        inner class VH(val vb: ItemCardBinding) : RecyclerView.ViewHolder(vb.root)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemCardBinding.inflate(layoutInflater, parent, false))

        override fun getItemCount() = items.size

        override fun onBindViewHolder(h: VH, pos: Int) {
            val m = items[pos]
            h.vb.itemTitle.text = m.name
            h.vb.itemSubtitle.text = m.description
            h.vb.itemMeta.text = buildString {
                append(m.capabilities.joinToString(", ") { ModelsCatalog.capLabel(it) })
                append("\n")
                append(getString(R.string.model_langs, m.languages))
                append(" · ")
                append(getString(R.string.model_req, m.requirements))
                append(" · ")
                append(m.sizeLabel)
            }
            val btn = h.vb.itemAction
            when {
                ModelsCatalog.canRunLocally(m) -> {
                    btn.text = getString(R.string.models_run)
                    btn.setOnClickListener {
                        if (m.id == "android-tts") {
                            ModelsCatalog.runTts(requireContext(), "GalaxyCut AI pronto para narrar!") { f ->
                                activity?.runOnUiThread {
                                    Toast.makeText(requireContext(), if (f != null) "Narração gerada ✓" else "TTS indisponível", Toast.LENGTH_SHORT).show()
                                }
                            }
                        } else {
                            Toast.makeText(requireContext(), "Recurso integrado ao editor (efeitos de voz / denoise)", Toast.LENGTH_SHORT).show()
                        }
                    }
                }
                ModelsCatalog.isDownloaded(m) -> {
                    btn.text = getString(R.string.models_downloaded)
                    btn.setOnClickListener { refresh() }
                }
                m.packageId != null -> {
                    val pkg = PackagesRepository.index().firstOrNull { it.id == m.packageId }
                    btn.text = getString(R.string.models_download)
                    btn.setOnClickListener {
                        if (pkg == null) {
                            Toast.makeText(requireContext(), "Pacote em breve na central", Toast.LENGTH_SHORT).show()
                        } else {
                            Toast.makeText(requireContext(), "Instale pelo aba Pacotes: ${pkg.name}", Toast.LENGTH_LONG).show()
                            (activity as? MainActivity)?.openTab(R.id.nav_packages)
                        }
                    }
                }
                else -> {
                    btn.text = getString(R.string.models_download)
                    btn.setOnClickListener {
                        Toast.makeText(requireContext(), "Download em breve: ${m.name}", Toast.LENGTH_SHORT).show()
                    }
                }
            }
        }
    }
}
