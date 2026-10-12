package ai.galaxycut.app.ui

import ai.galaxycut.app.MainActivity
import ai.galaxycut.app.R
import ai.galaxycut.app.databinding.ItemCardBinding
import ai.galaxycut.app.packages.PackagesRepository
import ai.galaxycut.app.util.Timecode
import android.app.AlertDialog
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Toast
import androidx.fragment.app.Fragment
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.tabs.TabLayout
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import ai.galaxycut.app.databinding.FragmentPackagesBinding
import ai.galaxycut.app.util.Safe

/**
 * Aba Pacotes (features 9 e 10): categorias em abas, instalar/desinstalar/
 * atualizar, tamanho, versão, compatibilidade e dependências por pacote.
 */
class PackagesFragment : Fragment() {

    private var _b: FragmentPackagesBinding? = null
    private val b get() = _b!!

    override fun onCreateView(i: LayoutInflater, c: ViewGroup?, s: Bundle?): View {
        _b = FragmentPackagesBinding.inflate(i, c, false)
        return b.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        // v1.6.0: setup protegido
        Safe.run("packages-setup") {
            for (cat in PackagesRepository.CATEGORIES) {
                b.tabsCategories.addTab(b.tabsCategories.newTab().setText(categoryLabel(cat)))
            }
            b.tabsCategories.addOnTabSelectedListener(object : TabLayout.OnTabSelectedListener {
                override fun onTabSelected(tab: TabLayout.Tab) { Safe.run("pkg-tab") { refresh(tab.text.toString()) } }
                override fun onTabUnselected(tab: TabLayout.Tab) {}
                override fun onTabReselected(tab: TabLayout.Tab) {}
            })
            b.packagesList.layoutManager = LinearLayoutManager(requireContext())
            refresh(categoryLabel(PackagesRepository.CATEGORIES.first()))
        }
    }

    private fun categoryLabel(cat: String): String = when (cat) {
        PackagesRepository.CATEGORY_EFFECTS -> getString(R.string.pkg_cat_effects)
        PackagesRepository.CATEGORY_STICKERS -> getString(R.string.pkg_cat_stickers)
        PackagesRepository.CATEGORY_AUDIO -> getString(R.string.pkg_cat_audio)
        PackagesRepository.CATEGORY_AI -> getString(R.string.pkg_cat_ai)
        PackagesRepository.CATEGORY_TEXT -> getString(R.string.pkg_cat_text)
        else -> getString(R.string.pkg_cat_other)
    }

    private fun refresh(label: String) {
        val cat = PackagesRepository.CATEGORIES.getOrNull(
            PackagesRepository.CATEGORIES.indexOfFirst { categoryLabel(it) == label }.let { if (it < 0) 0 else it }
        ) ?: PackagesRepository.CATEGORY_EFFECTS
        val pkgs = PackagesRepository.byCategory(cat)
        b.packagesList.adapter = PkgAdapter(pkgs)
    }

    private inner class PkgAdapter(val items: List<PackagesRepository.PackageInfo>) :
        RecyclerView.Adapter<PkgAdapter.VH>() {

        inner class VH(val vb: ItemCardBinding) : RecyclerView.ViewHolder(vb.root)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemCardBinding.inflate(layoutInflater, parent, false))

        override fun getItemCount() = items.size

        override fun onBindViewHolder(h: VH, pos: Int) {
            val p = items[pos]
            val ctx = requireContext()
            h.vb.itemTitle.text = p.name
            h.vb.itemSubtitle.text = p.description
            h.vb.itemMeta.text = buildString {
                append(getString(R.string.pkg_version, p.version))
                append(" · ")
                append(getString(R.string.pkg_size, PackagesRepository.sizeLabel(p)))
                append(" · ")
                append(PackagesRepository.compatLabel(p))
                append(" · ")
                append(PackagesRepository.depsLabel(p))
                if (PackagesRepository.isInstalled(p)) append(" · ✓ instalado")
            }
            val btn = h.vb.itemAction
            when {
                PackagesRepository.isInstalled(p) && PackagesRepository.hasUpdate(p) -> {
                    btn.text = getString(R.string.packages_update)
                    btn.setOnClickListener { doInstall(p) }
                }
                PackagesRepository.isInstalled(p) -> {
                    btn.text = getString(R.string.packages_uninstall)
                    btn.setOnClickListener {
                        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                            .setTitle(getString(R.string.packages_uninstall))
                            .setMessage(p.name)
                            .setPositiveButton(R.string.ok) { _, _ ->
                                PackagesRepository.uninstall(ctx, p)
                                refresh(categoryLabelOf(p))
                            }
                            .setNegativeButton(R.string.cancel, null).show()
                    }
                }
                else -> {
                    btn.text = getString(R.string.packages_install)
                    btn.setOnClickListener {
                        if (!PackagesRepository.dependenciesSatisfied(p)) {
                            Toast.makeText(ctx, PackagesRepository.depsLabel(p), Toast.LENGTH_LONG).show()
                        } else doInstall(p)
                    }
                }
            }
        }

        private fun categoryLabelOf(p: PackagesRepository.PackageInfo) = categoryLabel(p.category)
    }

    private fun doInstall(p: PackagesRepository.PackageInfo) {
        val ctx = context ?: return
        val appCtx = ctx.applicationContext
        Safe.toast(appCtx, "Instalando ${p.name}…")
        // v1.6.0: install em lifecycleScope (cancela sozinho ao sair) + contexto
        // da aplicação — antes, CoroutineScope solto + requireContext() dentro
        // da coroutine crashava ao trocar de aba durante o download
        viewLifecycleOwner.lifecycleScope.launch(Dispatchers.IO) {
            val ok = kotlinx.coroutines.withContext(Dispatchers.IO) {
                ai.galaxycut.app.util.Safe.run("pkg-install") {
                    PackagesRepository.install(appCtx, p) { }
                } ?: false
            }
            kotlinx.coroutines.withContext(Dispatchers.Main) {
                if (_b == null || !isAdded) return@withContext
                ai.galaxycut.app.util.Safe.toast(requireContext(),
                    if (ok) "${p.name} instalado ✓" else "Falha ao instalar ${p.name}")
                refresh(categoryLabel(p.category))
            }
        }
    }
}
