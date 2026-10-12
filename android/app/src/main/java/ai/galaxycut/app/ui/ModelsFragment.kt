package ai.galaxycut.app.ui

import ai.galaxycut.app.MainActivity
import ai.galaxycut.app.R
import ai.galaxycut.app.databinding.ItemCardBinding
import ai.galaxycut.app.export.VocalSep
import ai.galaxycut.app.packages.ModelsCatalog
import ai.galaxycut.app.packages.PackagesRepository
import android.app.AlertDialog
import android.net.Uri
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.fragment.app.Fragment
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import ai.galaxycut.app.databinding.FragmentModelsBinding
import ai.galaxycut.app.util.Safe
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/**
 * Aba Modelos IA (features 6 e 11): catálogo com capacidades, idiomas,
 * tamanho, requisitos + ações locais reais (TTS, separação vocal, denoise).
 */
class ModelsFragment : Fragment() {

    private var _b: FragmentModelsBinding? = null
    private val b get() = _b!!

    private val audioPicker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        uri?.let { runVocalSep(it) }
    }

    override fun onCreateView(i: LayoutInflater, c: ViewGroup?, s: Bundle?): View {
        _b = FragmentModelsBinding.inflate(i, c, false)
        return b.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        // v1.6.0: setup protegido
        Safe.run("models-setup") {
            b.modelsList.layoutManager = LinearLayoutManager(requireContext())
            b.modelsList.adapter = ModelAdapter(ModelsCatalog.ALL)
        }
    }

    private fun refresh() {
        b.modelsList.adapter = ModelAdapter(ModelsCatalog.ALL)
    }

    // ---------- Narração IA (TTS) ----------

    private fun showTtsDialog() {
        val ctx = requireContext() ?: return
        val input = EditText(ctx).apply {
            minLines = 3
            hint = "Texto da narração…"
        }
        val pad = (16 * resources.displayMetrics.density).toInt()
        val wrap = FrameLayout(ctx).apply { setPadding(pad, pad, pad, 0); addView(input) }
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Narração IA (voz do aparelho)")
            .setView(wrap)
            .setPositiveButton("Gerar e salvar") { _, _ ->
                val text = input.text.toString().trim()
                if (text.isEmpty()) return@setPositiveButton
                Toast.makeText(ctx, "Gerando narração…", Toast.LENGTH_SHORT).show()
                ModelsCatalog.runTts(ctx, text) { f ->
                    activity?.runOnUiThread {
                        if (f == null || !f.exists()) {
                            Toast.makeText(ctx, "TTS indisponível neste aparelho", Toast.LENGTH_SHORT).show()
                            return@runOnUiThread
                        }
                        // adiciona ao projeto aberto (se houver) e salva cópia em Música
                        val proj = EditorState.current
                        if (proj != null) {
                            VocalSep.addWavToProject(proj, f, "narração") // helper genérico de WAV
                            Toast.makeText(ctx, "Narração adicionada ao projeto ✓", Toast.LENGTH_SHORT).show()
                        } else {
                            Toast.makeText(ctx, "Abra um projeto na aba Início para adicionar a narração", Toast.LENGTH_LONG).show()
                        }
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---------- Separação vocal ----------

    private fun runVocalSep(uri: Uri) {
        val ctx = context ?: return
        val wait = AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(getString(R.string.vocal_sep_title))
            .setMessage("Separando vocal e instrumental…")
            .setCancelable(false)
            .show()
        lifecycleScope.launch(Dispatchers.IO) {
            val result = try {
                val proj = EditorState.current
                val workDir = if (proj != null) File(ai.galaxycut.app.editor.ProjectStore.dirOf(proj), "media") else File(ctx.filesDir, "vocals")
                // copia o arquivo escolhido (uri de documento pode não abrir 2x)
                val local = File(workDir, "sep_${System.currentTimeMillis()}")
                workDir.mkdirs()
                ctx.contentResolver.openInputStream(uri)?.use { input ->
                    local.outputStream().use { input.copyTo(it) }
                } ?: throw IllegalStateException("não abriu o arquivo")
                val outcome = VocalSep.run(local.absolutePath, workDir) { }
                local.delete()
                outcome
            } catch (e: Exception) {
                VocalSep.Outcome(null, null)
            }
            withContext(Dispatchers.Main) {
                runCatching { wait.dismiss() }
                if (result.vocal == null && result.instrumental == null) {
                    Toast.makeText(ctx, getString(R.string.vocal_sep_mono), Toast.LENGTH_LONG).show()
                } else {
                    VocalSep.saveWavToMusic(ctx, result.vocal!!)
                    VocalSep.saveWavToMusic(ctx, result.instrumental!!)
                    Toast.makeText(ctx, getString(R.string.vocal_sep_done), Toast.LENGTH_LONG).show()
                }
            }
        }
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
                        when (m.id) {
                            "android-tts" -> showTtsDialog()
                            "vocals-midside" -> audioPicker.launch(arrayOf("audio/*", "video/*"))
                            "denoise-dsp" -> Toast.makeText(
                                requireContext(),
                                "Integrado ao editor: selecione um clipe → Voz → “Reduzir ruído”",
                                Toast.LENGTH_LONG
                            ).show()
                            else -> Toast.makeText(requireContext(), "Integrado ao editor de legendas", Toast.LENGTH_SHORT).show()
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
                            Toast.makeText(requireContext(), "Instale pela aba Pacotes: ${pkg.name}", Toast.LENGTH_LONG).show()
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
