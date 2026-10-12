package ai.galaxycut.app.ui

import ai.galaxycut.app.BuildConfig
import ai.galaxycut.app.MainActivity
import ai.galaxycut.app.R
import ai.galaxycut.app.databinding.ItemCardBinding
import ai.galaxycut.app.editor.Project
import ai.galaxycut.app.editor.ProjectStore
import ai.galaxycut.app.util.Safe
import ai.galaxycut.app.util.safeClick
import android.app.AlertDialog
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.FrameLayout
import androidx.fragment.app.Fragment
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import ai.galaxycut.app.databinding.FragmentHomeBinding
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Aba Início: projetos salvos (criar, abrir, renomear, excluir). */
class HomeFragment : Fragment() {

    private var _b: FragmentHomeBinding? = null
    private val b get() = _b!!
    private val dateFormat = SimpleDateFormat("dd/MM/yyyy HH:mm", Locale.getDefault())

    override fun onCreateView(i: LayoutInflater, c: ViewGroup?, s: Bundle?): View {
        _b = FragmentHomeBinding.inflate(i, c, false)
        return b.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        // v1.6.0: setup protegido — erro aqui não derruba o app
        Safe.run("home-setup") {
            b.txtHomeVersion.text = getString(R.string.home_version, BuildConfig.VERSION_NAME, BuildConfig.VERSION_CODE)
            b.btnNewProject.safeClick { askNewProject() }
            b.projectsList.layoutManager = LinearLayoutManager(requireContext())
            refresh()
        }
    }

    fun refresh() {
        val projects = Safe.run("list-projects") { ProjectStore.listProjects() } ?: emptyList()
        if (_b == null) return
        Safe.run("home-refresh") {
            b.emptyProjects.visibility = if (projects.isEmpty()) View.VISIBLE else View.GONE
            b.projectsList.adapter = ProjectsAdapter(projects)
        }
    }

    private fun askNewProject() {
        val ctx = context ?: return
        val input = EditText(ctx).apply { hint = getString(R.string.project_name_hint) }
        val pad = (16 * resources.displayMetrics.density).toInt()
        val wrap = FrameLayout(ctx).apply { setPadding(pad, pad, pad, 0); addView(input) }
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.new_project)
            .setView(wrap)
            .setPositiveButton(R.string.ok) { _, _ ->
                // v1.6.0: criação + navegação protegidas — era o caminho que
                // o usuário relatava crashar ao abrir um novo projeto
                Safe.run("new-project") {
                    val name = input.text.toString().ifBlank {
                        "Projeto ${SimpleDateFormat("yyyyMMdd-HHmm", Locale.getDefault()).format(Date())}"
                    }
                    val p = ProjectStore.create(name)
                    EditorState.current = p
                    (activity as? MainActivity)?.openTab(R.id.nav_editor)
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun rename(p: Project) {
        val ctx = context ?: return
        val input = EditText(ctx).apply { setText(p.name) }
        val pad = (16 * resources.displayMetrics.density).toInt()
        val wrap = FrameLayout(ctx).apply { setPadding(pad, pad, pad, 0); addView(input) }
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.rename)
            .setView(wrap)
            .setPositiveButton(R.string.ok) { _, _ ->
                Safe.run("rename") {
                    p.name = input.text.toString().ifBlank { p.name }
                    ProjectStore.save(p)
                    refresh()
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private inner class ProjectsAdapter(val items: List<Project>) :
        RecyclerView.Adapter<ProjectsAdapter.VH>() {

        inner class VH(val vb: ItemCardBinding) : RecyclerView.ViewHolder(vb.root)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemCardBinding.inflate(layoutInflater, parent, false))

        override fun getItemCount() = items.size

        override fun onBindViewHolder(h: VH, pos: Int) {
            val p = items[pos]
            Safe.run("bind-project") {
                h.vb.itemTitle.text = p.name
                h.vb.itemSubtitle.text = "${dateFormat.format(Date(p.createdAt))} · ${p.clips.size} clipes · ${p.durationMs() / 1000}s"
                h.vb.itemMeta.text = if (p.width >= p.height) "${p.width}×${p.height}" else "${p.width}×${p.height} · ${p.fps}fps"
                h.vb.itemAction.text = getString(R.string.open)
                h.vb.itemAction.safeClick {
                    EditorState.current = p
                    (activity as? MainActivity)?.openTab(R.id.nav_editor)
                }
                h.vb.root.setOnLongClickListener {
                    val options = arrayOf(getString(R.string.rename), getString(R.string.delete))
                    AlertDialog.Builder(requireContext(), com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                        .setTitle(p.name)
                        .setItems(options) { _, which ->
                            if (which == 0) rename(p) else {
                                AlertDialog.Builder(requireContext(), com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                                    .setTitle(getString(R.string.delete))
                                    .setMessage(p.name)
                                    .setPositiveButton(R.string.ok) { _, _ ->
                                        Safe.run("delete-project") { ProjectStore.delete(p); refresh() }
                                    }
                                    .setNegativeButton(R.string.cancel, null)
                                    .show()
                            }
                        }
                        .show()
                    true
                }
            }
        }
    }
}
