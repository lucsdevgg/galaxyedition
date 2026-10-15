package ai.galaxycut.app.ui

import ai.galaxycut.app.GalaxyCutApp
import ai.galaxycut.app.MainActivity
import ai.galaxycut.app.R
import ai.galaxycut.app.databinding.FragmentEditorBinding
import ai.galaxycut.app.util.Safe
import ai.galaxycut.app.util.safeClick
import ai.galaxycut.app.editor.Clip
import ai.galaxycut.app.editor.ClipKind
import ai.galaxycut.app.editor.ColorAdj
import ai.galaxycut.app.editor.CropCfg
import ai.galaxycut.app.editor.Easing
import ai.galaxycut.app.editor.KF
import ai.galaxycut.app.editor.MaskCfg
import ai.galaxycut.app.editor.MediaLibrary
import ai.galaxycut.app.editor.PreviewStage
import ai.galaxycut.app.editor.Project
import ai.galaxycut.app.editor.SpeedCurve
import ai.galaxycut.app.editor.SpeedPoint
import ai.galaxycut.app.editor.TextStyleCfg
import ai.galaxycut.app.editor.TransitionCfg
import ai.galaxycut.app.editor.VoiceFx
import ai.galaxycut.app.export.AudioPipeline
import ai.galaxycut.app.export.Beats
import ai.galaxycut.app.export.EffectCatalog
import ai.galaxycut.app.export.ExportManager
import ai.galaxycut.app.export.Lut3D
import ai.galaxycut.app.export.NativeExport
import ai.galaxycut.app.media.FontStore
import ai.galaxycut.app.editor.ProjectStore
import ai.galaxycut.app.editor.TimelineView
import ai.galaxycut.app.editor.TrackPath
import ai.galaxycut.app.track.ObjectTracker
import ai.galaxycut.app.track.StabPoint
import ai.galaxycut.app.track.Stabilizer
import ai.galaxycut.app.packages.Translation
import ai.galaxycut.app.subtitle.SubtitleParser
import ai.galaxycut.app.subtitle.SubtitleTxt
import ai.galaxycut.app.util.Timecode
import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ListView
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.VideoView
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import androidx.fragment.app.Fragment
import androidx.media3.common.MediaItem
import java.io.File
import java.util.UUID
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Aba Editor: preview + linha do tempo + todas as ferramentas
 * (corte, texto, efeitos com demo, velocidade com curva, voz com efeitos,
 * legendas SRT/VTT, rastreamento e estabilizador) + export.
 */
class EditorFragment : Fragment() {

    private var _b: FragmentEditorBinding? = null
    private val b get() = _b!!
    private var project: Project? = null
    private var preview: PreviewStage? = null
    private val main = Handler(Looper.getMainLooper())
    private var selectedClip: Clip? = null
    private val thumbCache = HashMap<String, Bitmap>()

    // amostras de tracking/estabilização ficam persistidas no project.stabPoints

    private val mediaPicker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        uri?.let { importUri(it) }
    }
    private val subtitlePicker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        uri?.let { importSubtitle(it) }
    }
    private val audioPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) showVoiceSheet() else toast(getString(R.string.record_audio_rationale))
    }

    private val tick = object : Runnable {
        override fun run() {
            // v1.7.0: auto-save contínuo do rascunho (a cada ~8 s) em background do loop da UI
            autosaveCounter++
            if (autosaveCounter >= 200) { // 200 × 40ms ≈ 8 s
                autosaveCounter = 0
                val pp = project
                if (pp != null) Safe.run("autosave") { ProjectStore.save(pp) }
            }
            val p = project ?: return
            val pv = preview ?: return
            if (_b == null) return  // v1.6.0: view destruída — para o loop
            if (pv.playing) {
                val t = pv.tick(playheadMs)
                if (t != null && t > playheadMs) setPlayhead(min(t, p.durationMs()))
                else if (t != null && t <= playheadMs) setPlayhead(playheadMs + 40)
                if (playheadMs >= p.durationMs()) { pv.pause(); setPlayhead(p.durationMs()) }
            }
            main.postDelayed(this, 40)
        }
    }

    private var autosaveCounter = 0

    private var playheadMs: Long = 0L

    override fun onCreateView(i: LayoutInflater, c: ViewGroup?, s: Bundle?): View {
        // v1.6.1: falha de inflação (ex.: view custom sem construtor de XML) NÃO pode derrubar o app.
        // Tenta inflar; se der erro, devolve uma tela de erro navegável em vez de crashar.
        try {
            _b = FragmentEditorBinding.inflate(i, c, false)
            return b.root
        } catch (e: Throwable) {
            Safe.log(e, "editor-inflate")
            _b = null
            val tv = TextView(requireContext())
            tv.gravity = Gravity.CENTER
            tv.setPadding(48, 48, 48, 48)
            tv.text = getString(R.string.editor_load_failed)
            return tv
        }
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        project = EditorState.current
        // v1.6.0: qualquer erro aqui vira tela de erro, não crash
        Safe.run("editor-setup") { setupUi() }
        main.post(tick)
    }

    override fun onResume() {
        super.onResume()
        project = EditorState.current ?: project
        refreshProjectUi()
    }

    private fun setupUi() {
        val p = project
        if (p == null) {
            b.editorBody.visibility = View.GONE
            b.noProject.visibility = View.VISIBLE
            b.editorTitle.text = getString(R.string.tab_editor)
            return
        }
        b.editorBody.visibility = View.VISIBLE
        b.noProject.visibility = View.GONE
        b.editorTitle.text = p.name

        preview = PreviewStage(requireContext())
        preview?.attach(b.textureView)
        preview?.setProject(p)

        b.timeline.project = p
        b.timeline.listener = object : TimelineView.Listener {
            override fun onSeek(ms: Long) { setPlayhead(ms) }
            override fun onClipSelected(clip: Clip?) { selectedClip = clip }
            override fun onClipMoved(clip: Clip, newStartMs: Long) { save() }
            override fun onClipTrimmed(clip: Clip, newIn: Long, newOut: Long, newDur: Long) { save() }
            override fun onTimelineChanged() { save() }
            override fun thumbFor(assetId: String, atMs: Long): Bitmap? {
                val key = "$assetId@${atMs / 2000}"
                thumbCache[key]?.let { return it }
                val asset = p.findAsset(assetId) ?: return null
                if (asset.kind == ClipKind.AUDIO) return null
                return MediaLibrary.thumbnail(asset, atMs, 120)?.also {
                    if (thumbCache.size > 120) thumbCache.clear()
                    thumbCache[key] = it
                }
            }
        }

        b.btnPlay.safeClick { togglePlay() }
        b.btnAddMedia.safeClick { pickMedia() }
        b.btnExport.safeClick { askExport() }
        b.btnSplit.safeClick { splitSelected() }
        b.btnDelete.safeClick { deleteSelected() }
        b.btnUndo.safeClick { toast("Desfazer: histórico simplificado — use apagar/ajustar") }

        buildToolsRow()
        buildMediaStrip()
    }

    private fun refreshProjectUi() {
        val p = project
        if (p == null) return
        Safe.run("editor-refresh") {
            if (b.editorBody.visibility == View.GONE) {
                setupUi()
            }
            b.editorTitle.text = p.name
            b.timeline.project = p
            preview?.setProject(p)
            buildMediaStrip()
            b.timeline.invalidate()
        }
    }

    private fun buildToolsRow() {
        val row = b.toolsRow
        row.removeAllViews()
        // v1.7.0 — suíte completa de estúdio (toque = ação)
        fun sel(f: (Clip) -> Unit): () -> Unit = {
            selectedClip?.let(f) ?: toast("Selecione um clipe na timeline")
        }
        fun video(f: (Clip) -> Unit): () -> Unit = {
            val c = selectedClip
            when {
                c == null -> toast("Selecione um clipe na timeline")
                c.kind != ClipKind.VIDEO -> toast("Só funciona em clipes de vídeo")
                else -> f(c)
            }
        }
        val tools = listOf<Triple<String, Int, () -> Unit>>(
            Triple("Cortar", R.drawable.ic_trim) { sel { showTrimSheet(it) } },
            Triple("Texto", R.drawable.ic_text) { showTextSheet() },
            Triple("Estilo", R.drawable.ic_text) { sel { showTextStyleSheet(it) } },
            Triple("Sticker", R.drawable.ic_sticker) { showStickerSheet() },
            Triple("Efeitos", R.drawable.ic_effects) { showEffectsSheet() },
            Triple("Cor", R.drawable.ic_effects) { sel { showColorSheet(it) } },
            Triple("LUT", R.drawable.ic_effects) { sel { showLutSheet(it) } },
            Triple("Velocidade", R.drawable.ic_speed) { sel { showSpeedSheet(it) } },
            Triple("Presets", R.drawable.ic_speed) { sel { showSpeedPresets(it) } },
            Triple("Voz", R.drawable.ic_mic) { askVoicePermission() },
            Triple("Legendas", R.drawable.ic_subtitle) { pickSubtitle() },
            Triple("Auto-Leg.", R.drawable.ic_subtitle) { askCaptionsPermission() },
            Triple("Rastro", R.drawable.ic_track) { showTrackingSheet() },
            Triple("Estab.", R.drawable.ic_stabilize) { showStabilizeSheet() },
            Triple("Prévia", R.drawable.ic_play) { showPreviewSheet() },
            Triple("Chroma", R.drawable.ic_effects) { video { showChromaSheet() } },
            Triple("Cutout IA", R.drawable.ic_effects) { video { toggleCutout(it) } },
            Triple("Narração", R.drawable.ic_movie) { showTtsSheet() },
            Triple("Duplicar", R.drawable.ic_plus) { sel { duplicateClip(it) } },
            Triple("Congelar", R.drawable.ic_plus) { video { freezeFrame(it) } },
            Triple("Inverter", R.drawable.ic_play) { video { toggleReverse(it) } },
            Triple("Espelhar", R.drawable.ic_effects) { sel { toggleMirror(it) } },
            Triple("Girar", R.drawable.ic_effects) { sel { rotateClip(it) } },
            Triple("Proporção", R.drawable.ic_effects) { sel { showCropSheet(it) } },
            Triple("Keyframes", R.drawable.ic_speed) { sel { showKeyframesSheet(it) } },
            Triple("Máscara", R.drawable.ic_effects) { sel { showMaskSheet(it) } },
            Triple("Transição", R.drawable.ic_effects) { video { showTransitionSheet(it) } },
            Triple("Batidas", R.drawable.ic_speed) { detectBeats() },
            Triple("Mixagem", R.drawable.ic_mic) { sel { showMixSheet(it) } },
            Triple("Extrair", R.drawable.ic_movie) { video { extractAudio(it) } },
            Triple("Restaurar", R.drawable.ic_effects) { video { toggleRestore(it) } },
            Triple("Estoque", R.drawable.ic_movie) { showStockSheet() },
            Triple("Sons", R.drawable.ic_mic) { showSoundSheet() },
            Triple("GIF", R.drawable.ic_export) { showGifSheet() }
        )
        for ((label, iconRes, action) in tools) {
            val col = LinearLayout(requireContext()).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setPadding(8, 4, 8, 4)
            }
            val btn = ImageButton(requireContext()).apply {
                setImageResource(iconRes)
                background = null
                setColorFilter(Color.argb(255, 200, 210, 255))
                setOnClickListener { Safe.run("tool") { action() } }
                layoutParams = LinearLayout.LayoutParams(dp(44), dp(44))
            }
            val tv = TextView(requireContext()).apply {
                text = label
                setTextColor(Color.argb(255, 138, 143, 153))
                textSize = 10f
                gravity = Gravity.CENTER
            }
            col.addView(btn); col.addView(tv)
            row.addView(col)
        }
    }

    private fun buildMediaStrip() {
        val p = project ?: return
        val strip = b.mediaStrip
        strip.removeAllViews()
        // botão importar
        val addBtn = ImageButton(requireContext()).apply {
            setImageResource(R.drawable.ic_plus)
            setColorFilter(Color.WHITE)
            setOnClickListener { pickMedia() }
            layoutParams = LinearLayout.LayoutParams(dp(64), dp(64)).apply { marginEnd = dp(8) }
            setBackgroundResource(androidx.appcompat.R.drawable.abc_btn_borderless_material)
        }
        strip.addView(addBtn)

        for (asset in p.assets) {
            val frame = FrameLayout(requireContext()).apply {
                layoutParams = LinearLayout.LayoutParams(dp(64), dp(64)).apply { marginEnd = dp(8) }
                setBackgroundColor(Color.argb(255, 30, 33, 48))
            }
            val iv = ImageButton(requireContext()).apply {
                if (asset.kind == ClipKind.AUDIO) {
                    setImageResource(R.drawable.ic_movie)
                    setColorFilter(Color.WHITE)
                } else {
                    setImageResource(R.drawable.ic_movie)
                    setColorFilter(Color.argb(120, 255, 255, 255))
                }
                scaleType = android.widget.ImageView.ScaleType.CENTER_CROP
                setOnClickListener { Safe.run("add-asset") { addAssetToTimeline(asset) } }
                layoutParams = FrameLayout.LayoutParams(dp(64), dp(64))
            }
            frame.addView(iv)
            strip.addView(frame)
            // v1.6.0: miniatura gerada em background — MediaMetadataRetriever
            // na main thread congelava a UI (ANR = "app travou/fechou")
            if (asset.kind != ClipKind.AUDIO) {
                Thread {
                    val bmp = runCatching { MediaLibrary.thumbnail(asset, 1000, 128) }.getOrNull()
                    if (bmp != null) main.post {
                        if (_b != null && p.assets.contains(asset)) {
                            runCatching {
                                iv.setImageBitmap(bmp)
                                iv.setColorFilter(Color.TRANSPARENT)
                            }
                        }
                    }
                }.start()
            }
        }
    }

    // ---------- mídia ----------
    private fun pickMedia() {
        mediaPicker.launch(arrayOf("video/*", "audio/*", "image/*"))
    }

    private fun importUri(uri: Uri) {
        val p = project ?: return
        val ctx = context ?: return
        // v1.6.0: importação em background com progresso — a cópia do vídeo
        // inteiro na main thread congelava o app (ANR) em vídeos grandes
        val cancelled = arrayOf(false)
        val wait = Safe.run("import-dialog") {
            AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                .setTitle(getString(R.string.add_media))
                .setMessage(getString(R.string.importing_media))
                .setOnCancelListener { cancelled[0] = true }
                .setCancelable(true)
                .show()
        }
        Thread {
            val asset = runCatching { MediaLibrary.import(ctx, p, uri) }.getOrNull()
            main.post {
                runCatching { wait?.dismiss() }
                if (_b == null || !isAdded) return@post
                if (cancelled[0]) return@post
                if (asset == null) {
                    toast(getString(R.string.media_unsupported))
                } else {
                    addAssetToTimeline(asset)
                    buildMediaStrip()
                }
            }
        }.start()
    }

    private fun addAssetToTimeline(asset: ai.galaxycut.app.editor.MediaAsset) {
        val p = project ?: return
        val end = p.durationMs()
        val clip = when (asset.kind) {
            ClipKind.VIDEO -> Clip(
                id = newId(), kind = ClipKind.VIDEO, assetId = asset.id,
                startMs = end, durationMs = asset.durationMs.coerceAtLeast(200),
                sourceInMs = 0, sourceOutMs = asset.durationMs
            )
            ClipKind.IMAGE -> Clip(
                id = newId(), kind = ClipKind.IMAGE, assetId = asset.id,
                startMs = end, durationMs = 5000
            )
            ClipKind.AUDIO -> Clip(
                id = newId(), kind = ClipKind.AUDIO, assetId = asset.id,
                startMs = 0, durationMs = asset.durationMs.coerceAtLeast(200),
                sourceInMs = 0, sourceOutMs = asset.durationMs
            )
            else -> return
        }
        p.clips.add(clip)
        save()
        b.timeline.select(clip.id)
        selectedClip = clip
        b.timeline.scrollToPlayhead()
        toast("Adicionado: ${asset.name}")
    }

    private fun pickSubtitle() { subtitlePicker.launch(arrayOf("*/*")) }

    private fun importSubtitle(uri: Uri) {
        val p = project ?: return
        val ctx = context ?: return
        val text = Safe.run("sub-read") {
            ctx.contentResolver.openInputStream(uri)?.bufferedReader()?.readText()
        }
        if (text.isNullOrBlank()) return
        // feature 4: TXT, SRT e VTT — detecção automática
        val cues: List<ai.galaxycut.app.subtitle.Cue> = if (SubtitleTxt.looksLikeTxt(text)) {
            SubtitleTxt.parseTxt(text, p.durationMs())
        } else {
            SubtitleParser.parse(text)
        }
        if (cues.isEmpty()) { toast("Nenhuma legenda encontrada no arquivo"); return }
        // substitui legendas anteriores (evita duplicar ao reimportar)
        p.clips.removeAll { it.kind == ClipKind.SUBTITLE }
        for (cue in cues) {
            p.clips.add(
                Clip(
                    id = newId(), kind = ClipKind.SUBTITLE,
                    startMs = cue.startMs, durationMs = (cue.endMs - cue.startMs).coerceAtLeast(300),
                    text = cue.text
                )
            )
        }
        save()
        toast(getString(R.string.subtitle_imported, cues.size))
        Safe.run("sub-actions") { showSubtitleActions(cues) }
    }

    /** Feature 11 — ações de legenda: corrigir, traduzir, exportar. */
    private fun showSubtitleActions(cues: List<ai.galaxycut.app.subtitle.Cue>) {
        val ctx = context ?: return
        val options = arrayOf("Corrigir legendas", "Traduzir legendas", "Exportar SRT")
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Legendas")
            .setItems(options) { _, w ->
                when (w) {
                    0 -> correctSubtitles()
                    1 -> pickTranslationTarget()
                    2 -> exportSrt()
                }
            }
            .show()
    }

    private fun currentSubtitles(): List<Clip> =
        project?.clips?.filter { it.kind == ClipKind.SUBTITLE }?.sortedBy { it.startMs } ?: emptyList()

    private fun correctSubtitles() {
        val p = project ?: return
        val subs = currentSubtitles()
        if (subs.isEmpty()) return toast("Nenhuma legenda no projeto")
        val cues = subs.map { ai.galaxycut.app.subtitle.Cue(it.startMs, it.endMs, it.text) }
        val fixed = SubtitleTxt.correct(cues)
        p.clips.removeAll { it.kind == ClipKind.SUBTITLE }
        for (cue in fixed) {
            p.clips.add(Clip(id = newId(), kind = ClipKind.SUBTITLE,
                startMs = cue.startMs, durationMs = (cue.endMs - cue.startMs).coerceAtLeast(300), text = cue.text))
        }
        save()
        _b?.overlayLayer?.invalidate()
        toast("Legendas corrigidas (${fixed.size})")
    }

    private fun pickTranslationTarget() {
        val ctx = context ?: return
        if (currentSubtitles().isEmpty()) return toast("Nenhuma legenda no projeto")
        val names = Translation.LANGS.map { it.code.uppercase() }.toTypedArray()
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Traduzir de Português para…")
            .setItems(names) { _, w ->
                val target = Translation.LANGS[w]
                runTranslation(Translation.LANGS[0], target) // origem fixa: pt
            }
            .show()
    }

    private fun runTranslation(from: Translation.Lang, to: Translation.Lang) {
        val p = project ?: return
        val subs = currentSubtitles()
        if (subs.isEmpty()) return
        val ctx = context ?: return
        val wait = AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Traduzindo ${subs.size} legendas")
            .setMessage("Baixando modelo de tradução (uma vez só)…")
            .setCancelable(false)
            .show()
        val cues = subs.map { ai.galaxycut.app.subtitle.Cue(it.startMs, it.endMs, it.text) }
        lifecycleScope.launch(Dispatchers.IO) {
            val res = Translation.translateCues(cues, from, to)
            withContext(Dispatchers.Main) {
                if (_b == null || !isAdded) return@withContext  // v1.6.0: fragment saiu da tela
                runCatching { wait.dismiss() }
                when (res) {
                    is Translation.Result.Ok -> {
                        p.clips.removeAll { it.kind == ClipKind.SUBTITLE }
                        for (cue in res.cues) {
                            p.clips.add(Clip(id = newId(), kind = ClipKind.SUBTITLE,
                                startMs = cue.startMs, durationMs = (cue.endMs - cue.startMs).coerceAtLeast(300), text = cue.text))
                        }
                        save()
                        _b?.overlayLayer?.invalidate()
                        toast("Traduzido para ${to.code} (${res.cues.size})")
                    }
                    is Translation.Result.Fail -> toast("Tradução falhou: ${res.message}")
                }
            }
        }
    }

    private fun exportSrt() {
        val ctx = context ?: return
        val subs = currentSubtitles()
        if (subs.isEmpty()) return toast("Nenhuma legenda no projeto")
        val cues = subs.map { ai.galaxycut.app.subtitle.Cue(it.startMs, it.endMs, it.text) }
        lifecycleScope.launch(Dispatchers.IO) {
            val srt = SubtitleTxt.toSrt(cues)
            // v1.6.0: MediaStore.Downloads só existe no Android 10+ — em
            // Android 7/8/9 acessar a classe crashava (NoClassDefFoundError)
            val savedPath = Safe.run("srt-export") {
                if (android.os.Build.VERSION.SDK_INT >= 29) {
                    val resolver = ctx.contentResolver
                    val values = android.content.ContentValues().apply {
                        put(android.provider.MediaStore.Downloads.DISPLAY_NAME, "galaxycut_legendas_${System.currentTimeMillis()}.srt")
                        put(android.provider.MediaStore.Downloads.MIME_TYPE, "application/x-subrip")
                        put(android.provider.MediaStore.Downloads.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS)
                        put(android.provider.MediaStore.Downloads.IS_PENDING, 1)
                    }
                    val uri = resolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    if (uri != null) {
                        resolver.openOutputStream(uri)?.use { it.write(srt.toByteArray(Charsets.UTF_8)) }
                        values.clear(); values.put(android.provider.MediaStore.Downloads.IS_PENDING, 0)
                        resolver.update(uri, values, null, null)
                        "Downloads/galaxycut_legendas.srt"
                    } else null
                } else {
                    val dir = ctx.getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS) ?: ctx.filesDir
                    val f = java.io.File(dir, "galaxycut_legendas_${System.currentTimeMillis()}.srt")
                    f.writeText(srt)
                    f.absolutePath
                }
            }
            withContext(Dispatchers.Main) {
                if (!isAdded) return@withContext
                toast(if (savedPath != null) "SRT salvo ✓ ($savedPath)" else "Falha ao salvar SRT")
            }
        }
    }

    // ---------- ações ----------
    private fun togglePlay() {
        val pv = preview ?: return
        if (pv.playing) {
            pv.pause()
            b.btnPlay.setImageResource(R.drawable.ic_play)
        } else {
            pv.seekTo(playheadMs)
            pv.play()
            b.btnPlay.setImageResource(R.drawable.ic_pause)
        }
    }

    private fun setPlayhead(ms: Long) {
        playheadMs = ms
        val bb = _b ?: return  // v1.6.0: view pode ter sido destruída
        bb.timecode.text = Timecode.mmssMs(ms)
        bb.timeline.playheadMs = ms
        bb.overlayLayer.project = project
        bb.overlayLayer.playheadMs = ms
        bb.overlayLayer.selectedOverlay = selectedClip?.takeIf {
            it.kind == ClipKind.TEXT || it.kind == ClipKind.STICKER || it.kind == ClipKind.SUBTITLE
        }
        bb.overlayLayer.invalidate()
        preview?.applySpeedAt(ms)
    }

    private fun splitSelected() {
        val c = selectedClip ?: return toast("Selecione um clipe")
        val p = project ?: return
        if (playheadMs <= c.startMs + 200 || playheadMs >= c.endMs - 200) return toast("Posicione o playhead dentro do clipe")
        val left = playheadMs - c.startMs
        // converte tempo da timeline → tempo da fonte respeitando velocidade (fix da v1.4.3)
        val srcRate = if (c.durationMs > 0) (c.sourceOutMs - c.sourceInMs).toDouble() / c.durationMs else 1.0
        val leftSrc = (left * srcRate).toLong()
        val right = c.copy(
            id = newId(),
            startMs = playheadMs,
            durationMs = c.endMs - playheadMs,
            sourceInMs = c.sourceInMs + leftSrc,
            text = c.text, speedCurve = c.speedCurve.map { it.copy() }
        )
        c.durationMs = left
        if (c.sourceOutMs > 0) c.sourceOutMs = c.sourceInMs + leftSrc
        p.clips.add(right)
        save()
    }

    private fun deleteSelected() {
        val c = selectedClip ?: return toast("Selecione um clipe")
        project?.clips?.remove(c)
        selectedClip = null
        b.timeline.selectNone()
        save()
    }

    private fun save() {
        val p = project ?: return
        Safe.run("project-save") { ProjectStore.save(p) }
        _b?.let {
            runCatching { it.timeline.invalidate() }
            it.overlayLayer.project = project
        }
    }

    private fun newId() = "c" + UUID.randomUUID().toString().take(8)
    private fun toast(msg: String) {
        val ctx = context ?: return
        Safe.toast(ctx, msg)
    }
    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    // ============ SHEETS (features) ============

    /** Feature 1 — corte de mídia antes de adicionar. */
    private fun showTrimSheet(c: Clip) {
        val p = project ?: return
        val asset = p.findAsset(c.assetId) ?: return
        val ctx = requireContext()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        val info = TextView(ctx).apply { setTextColor(Color.WHITE); text = asset.name }
        val inLabel = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "Início: ${Timecode.mmssMs(c.sourceInMs)}" }
        val outLabel = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "Fim: ${Timecode.mmssMs(c.sourceOutMs)}" }
        val seekIn = SeekBar(ctx).apply { max = asset.durationMs.toInt(); progress = c.sourceInMs.toInt() }
        val seekOut = SeekBar(ctx).apply { max = asset.durationMs.toInt(); progress = c.sourceOutMs.toInt() }
        seekIn.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, v: Int, fromUser: Boolean) {
                c.sourceInMs = min(v.toLong(), c.sourceOutMs - 300)
                inLabel.text = "Início: ${Timecode.mmssMs(c.sourceInMs)}"
                c.durationMs = c.sourceOutMs - c.sourceInMs
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) { b.timeline.invalidate() }
        })
        seekOut.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, v: Int, fromUser: Boolean) {
                c.sourceOutMs = max(v.toLong(), c.sourceInMs + 300)
                outLabel.text = "Fim: ${Timecode.mmssMs(c.sourceOutMs)}"
                c.durationMs = c.sourceOutMs - c.sourceInMs
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) { b.timeline.invalidate() }
        })
        ll.addView(info); ll.addView(inLabel); ll.addView(seekIn)
        ll.addView(outLabel); ll.addView(seekOut)

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.trim_title)
            .setView(ll)
            .setPositiveButton(R.string.ok) { _, _ -> save() }
            .show()
    }

    /** Texto/sticker na faixa de overlay, com opção de seguir rastro. */
    private fun showTextSheet() {
        val p = project ?: return
        val ctx = requireContext()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        val input = EditText(ctx).apply { hint = "Texto da cena" }
        val size = SeekBar(ctx).apply { max = 120; progress = 22 }
        val sizeLabel = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "Tamanho: 22sp" }
        size.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, v: Int, u: Boolean) { sizeLabel.text = "Tamanho: ${v.coerceAtLeast(10)}sp" }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })
        val trackPaths = p.trackPaths
        var selectedPath: TrackPath? = null
        if (trackPaths.isNotEmpty()) {
            val names = trackPaths.map { "Rastro ${it.id.takeLast(4)} (${it.points.size} pts)" }.toTypedArray()
            var sel = 0
            ll.addView(TextView(ctx).apply { setTextColor(Color.LTGRAY); text = getString(R.string.track_bind_hint) })
            ll.addView(TextView(ctx).apply { text = names[0]; setTextColor(Color.CYAN) })
            ll.setOnClickListener {
                AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                    .setTitle("Seguir rastro")
                    .setItems(names) { _, w -> sel = w; selectedPath = trackPaths[w] }
                    .show()
            }
        }
        ll.addView(input); ll.addView(sizeLabel); ll.addView(size)

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.tool_text)
            .setView(ll)
            .setPositiveButton(R.string.ok) { _, _ ->
                val t = input.text.toString()
                if (t.isNotBlank()) {
                    val start = playheadMs
                    val clip = Clip(
                        id = newId(), kind = ClipKind.TEXT, startMs = start, durationMs = 3000,
                        text = t, textSizeSp = size.progress.coerceAtLeast(10).toFloat(),
                        trackPathId = selectedPath?.id
                    )
                    p.clips.add(clip)
                    save()
                }
            }
            .show()
    }

    private fun showStickerSheet() {
        val p = project ?: return
        val ctx = requireContext()
        // usa stickers instalados (pacotes) ou cores padrão
        val pkgDir = ai.galaxycut.app.packages.PackagesRepository.packagesDir(ctx, "stickers-space")
        val files = pkgDir.listFiles { f -> f.extension in listOf("png", "webp") }?.take(24)
        val choices: List<String> = files?.map { it.absolutePath } ?: emptyList()
        if (choices.isEmpty()) {
            toast("Instale o pacote 'Stickers Espaciais' na aba Pacotes para usar stickers")
            return
        }
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.tool_sticker)
            .setItems(choices.map { File(it).name }.toTypedArray()) { _, w ->
                p.clips.add(
                    Clip(
                        id = newId(), kind = ClipKind.STICKER,
                        startMs = playheadMs, durationMs = 3000,
                        stickerAsset = choices[w]
                    )
                )
                save()
            }
            .show()
    }

    /** Feature 5 — efeitos com DEMONSTRAÇÃO visual antes de aplicar. */
    private fun showEffectsSheet() {
        val p = project ?: return
        val c = selectedClip ?: return toast("Selecione um clipe de vídeo")
        val ctx = requireContext()
        val frame = (currentFrameBitmap(c) ?: MediaLibrary.thumbnail(p.findAsset(c.assetId) ?: return, 500, 320)) ?: return

        val scroll = HorizontalScrollView(ctx)
        val row = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL; setPadding(dp(8), dp(8), dp(8), 0) }
        scroll.addView(row)

        for (fx in EffectCatalog.ALL) {
            val col = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(dp(6), 0, dp(6), 0) }
            val bmp = applyFxToBitmap(frame, fx.id)
            val img = ImageButton(ctx).apply {
                setImageBitmap(bmp)
                layoutParams = LinearLayout.LayoutParams(dp(110), dp(72))
                scaleType = android.widget.ImageView.ScaleType.CENTER_CROP
                setOnClickListener {
                    c.effectId = if (fx.id == "none") null else fx.id
                    save()
                    toast("Efeito aplicado: ${fx.name}")
                }
            }
            val lbl = TextView(ctx).apply {
                text = fx.name; textSize = 11f; gravity = Gravity.CENTER
                setTextColor(if (c.effectId == fx.id) Color.CYAN else Color.LTGRAY)
            }
            col.addView(img); col.addView(lbl)
            row.addView(col)
        }
        scroll.layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, dp(110))

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.effects_title)
            .setView(scroll)
            .setPositiveButton(R.string.ok) { _, _ -> save() }
            .show()
    }

    private fun currentFrameBitmap(c: Clip, atPlayhead: Boolean = false): Bitmap? {
        val p = project ?: return null
        val asset = p.findAsset(c.assetId) ?: return null
        val mmr = MediaMetadataRetriever()
        return try {
            mmr.setDataSource(asset.path)
            val atMs = if (atPlayhead && playheadMs in c.startMs..c.endMs) {
                val srcRate = if (c.durationMs > 0) (c.sourceOutMs - c.sourceInMs).toDouble() / c.durationMs else 1.0
                (c.sourceInMs + (playheadMs - c.startMs) * srcRate).toLong()
            } else c.sourceInMs + 1000
            MediaLibrary.scaleDown(mmr.getFrameAtTime(atMs * 1000, MediaMetadataRetriever.OPTION_CLOSEST_SYNC), 320)
        } catch (e: Exception) { null } finally { runCatching { mmr.release() } }
    }

    /** aplica o filtro num bitmap — a DEMONSTRAÇÃO (mesma matriz do export). */
    private fun applyFxToBitmap(src: Bitmap, effectId: String): Bitmap {
        val out = src.copy(Bitmap.Config.ARGB_8888, true)
        val cm = EffectCatalog.byId(effectId)?.cm ?: return out
        val paint = Paint()
        paint.colorFilter = android.graphics.ColorMatrixColorFilter(android.graphics.ColorMatrix(cm))
        Canvas(out).drawBitmap(out, 0f, 0f, paint)
        return out
    }

    /** Feature 8 — velocidade personalizada por curva de pontos. */
    private fun showSpeedSheet(c: Clip) {
        val ctx = requireContext()
        val view = SpeedCurveView(ctx, c)
        view.layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, dp(240))

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.speed_title)
            .setView(view)
            .setPositiveButton(R.string.speed_apply) { _, _ ->
                c.speedCurve = view.points()
                c.durationMs = SpeedCurve.timelineDuration(c.sourceInMs, c.sourceOutMs, c.speedCurve)
                save()
                toast("Curva aplicada (${c.speedCurve.size} pontos)")
            }
            .setNeutralButton(R.string.speed_reset) { _, _ ->
                c.speedCurve = emptyList(); c.speed = 1f; save()
            }
            .show()
    }

    /** Feature 7 — gravação de narração + efeitos de voz. */
    private var recorder: MediaRecorder? = null
    private var recordingFile: File? = null
    private var fxPreviewPlayer: MediaPlayer? = null

    private fun askVoicePermission() {
        if (ContextCompat.checkSelfPermission(requireContext(), Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            showVoiceSheet()
        } else {
            audioPermission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    private fun showVoiceSheet() {
        val p = project ?: return
        val ctx = requireContext()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        var fx = VoiceFx.NONE
        val btnRecord = com.google.android.material.button.MaterialButton(ctx).apply { text = getString(R.string.voice_record) }
        val status = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "—" }
        val denoiseCb = CheckBox(ctx).apply {
            text = "Reduzir ruído (feature 11) — aplica no clipe selecionado"
            setTextColor(Color.LTGRAY)
            isChecked = selectedClip?.denoise == true
        }
        ll.addView(btnRecord); ll.addView(status); ll.addView(denoiseCb)

        val fxNames = listOf(
            getString(R.string.voice_effect_none), getString(R.string.voice_effect_bass),
            getString(R.string.voice_effect_treble), getString(R.string.voice_effect_robot),
            getString(R.string.voice_effect_radio), "Eco"
        )
        val fxs = listOf(VoiceFx.NONE, VoiceFx.BASS, VoiceFx.TREBLE, VoiceFx.ROBOT, VoiceFx.RADIO, VoiceFx.ECHO)

        var recorded = false
        btnRecord.setOnClickListener {
            if (recorder == null) {
                val dir = File(ProjectStore.dirOf(p), "media").apply { mkdirs() }
                recordingFile = File(dir, "voice_${System.currentTimeMillis()}.m4a")
                val rec = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S)
                    MediaRecorder(ctx) else @Suppress("DEPRECATION") MediaRecorder()
                rec.setAudioSource(MediaRecorder.AudioSource.MIC)
                rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                rec.setAudioSamplingRate(48000)
                rec.setOutputFile(recordingFile!!.absolutePath)
                try {
                    rec.prepare(); rec.start()
                    recorder = rec
                    status.text = "Gravando…"
                    btnRecord.text = getString(R.string.voice_stop)
                } catch (e: Exception) {
                    status.text = "Erro: ${e.message}"
                }
            } else {
                runCatching { recorder?.stop() }
                recorder?.release(); recorder = null
                recorded = recordingFile?.exists() == true
                status.text = if (recorded) "Gravado: ${recordingFile!!.name}" else "Falha na gravação"
                btnRecord.text = getString(R.string.voice_record)
            }
        }

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.voice_title)
            .setView(ll)
            .setSingleChoiceItems(fxNames.toTypedArray(), 0) { _, w -> fx = fxs[w] }
            .setPositiveButton(R.string.voice_add_to_timeline) { _, _ ->
                Safe.run("voice-add") {
                    runCatching { recorder?.stop(); recorder?.release() }
                    recorder = null
                    selectedClip?.denoise = denoiseCb.isChecked
                    val f = recordingFile ?: return@run
                    if (f.exists()) {
                        val asset = MediaLibrary.probe(p, f, ClipKind.AUDIO)
                        if (asset != null) {
                            p.clips.add(
                                Clip(
                                    id = newId(), kind = ClipKind.AUDIO, assetId = asset.id,
                                    startMs = playheadMs, durationMs = asset.durationMs,
                                    sourceInMs = 0, sourceOutMs = asset.durationMs,
                                    voiceFx = fx
                                )
                            )
                            save()
                            toast("Narração adicionada com efeito ${fx.name.lowercase()}")
                        }
                    }
                }
            }
            .setNegativeButton(R.string.cancel) { _, _ ->
                runCatching { recorder?.stop(); recorder?.release() }
                recorder = null
            }
            .show()
    }

    /** Feature 3 — rastreamento de elemento na tela. */
    private fun showTrackingSheet() {
        val p = project ?: return
        val c = selectedClip ?: return toast("Selecione um clipe de vídeo para rastrear")
        if (c.kind != ClipKind.VIDEO) return toast("Rastreamento funciona em clipes de vídeo")
        val ctx = requireContext()

        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        ll.addView(TextView(ctx).apply { setTextColor(Color.LTGRAY); text = getString(R.string.track_hint) })
        val cxIn = EditText(ctx).apply { hint = "centro X (0..1), padrão 0.5"; setText("0.5") }
        val cyIn = EditText(ctx).apply { hint = "centro Y (0..1), padrão 0.5"; setText("0.5") }
        val wIn = EditText(ctx).apply { hint = "largura (0..1), padrão 0.25"; setText("0.25") }
        val hIn = EditText(ctx).apply { hint = "altura (0..1), padrão 0.2"; setText("0.2") }
        ll.addView(cxIn); ll.addView(cyIn); ll.addView(wIn); ll.addView(hIn)
        val status = TextView(ctx).apply { setTextColor(Color.CYAN) }
        ll.addView(status)

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.track_title)
            .setView(ll)
            .setPositiveButton(R.string.track_run) { _, _ ->
                val cx = cxIn.text.toString().toFloatOrNull() ?: 0.5f
                val cy = cyIn.text.toString().toFloatOrNull() ?: 0.5f
                val w = wIn.text.toString().toFloatOrNull() ?: 0.25f
                val h = hIn.text.toString().toFloatOrNull() ?: 0.2f
                status.text = "Rastreando…"
                Thread {
                    // v1.6.0: corpo protegido — erro aqui nunca mais fecha o app
                    Safe.run("tracking") {
                        val asset = p.findAsset(c.assetId) ?: return@run
                        val frames = sampleFrames(asset.path, c.sourceInMs, c.sourceOutMs, 12)
                        val result = ObjectTracker.track(frames, cx - w / 2, cy - h / 2, w, h) { done, total ->
                            main.post { runCatching { status.text = "$done/$total" } }
                        }
                        val path = TrackPath(
                            id = "t" + UUID.randomUUID().toString().take(6),
                            clipId = c.id,
                            points = result.points,
                            boxW = result.boxW, boxH = result.boxH
                        )
                        p.trackPaths.add(path)
                        main.post {
                            save()
                            toast(getString(R.string.track_done, path.points.size))
                        }
                    }
                }.start()
            }
            .show()
    }

    private fun sampleFrames(path: String, inMs: Long, outMs: Long, count: Int): List<Pair<Long, Bitmap>> {
        val mmr = MediaMetadataRetriever()
        return try {
            mmr.setDataSource(path)
            val out = mutableListOf<Pair<Long, Bitmap>>()
            val step = max(1L, (outMs - inMs) / count)
            var t = inMs
            while (t <= outMs && out.size < count + 1) {
                val f = mmr.getFrameAtTime(t * 1000, MediaMetadataRetriever.OPTION_CLOSEST_SYNC) ?: continue
                val scale = 160f / max(f.width, f.height)
                out.add(t to Bitmap.createScaledBitmap(f, (f.width * scale).toInt().coerceAtLeast(8), (f.height * scale).toInt().coerceAtLeast(8), true))
                t += step
            }
            out
        } finally {
            runCatching { mmr.release() }
        }
    }

    /** Feature 2 — estabilizador. */
    private fun showStabilizeSheet() {
        val p = project ?: return
        val c = selectedClip ?: return toast("Selecione um clipe de vídeo")
        if (c.kind != ClipKind.VIDEO) return toast("Estabilização funciona em clipes de vídeo")
        val ctx = requireContext()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        ll.addView(TextView(ctx).apply { setTextColor(Color.LTGRAY); text = getString(R.string.stab_title) })
        val status = TextView(ctx).apply { setTextColor(Color.CYAN) }
        ll.addView(status)

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.stab_title)
            .setView(ll)
            .setPositiveButton(R.string.stab_run) { _, _ ->
                status.text = getString(R.string.stab_progress)
                Thread {
                    // v1.6.0: corpo protegido — erro aqui nunca mais fecha o app
                    Safe.run("stabilize") {
                        val asset = p.findAsset(c.assetId) ?: return@run
                        val pts = Stabilizer.analyze(asset.path, c.sourceOutMs - c.sourceInMs, 250) { d, t ->
                            main.post { runCatching { status.text = "${getString(R.string.stab_progress)} $d/$t" } }
                        }
                        p.stabPoints[c.id] = pts.toMutableList()  // persistido no project.json
                        c.stabilized = true
                        main.post { save(); toast(getString(R.string.stab_done)) }
                    }
                }.start()
            }
            .show()
    }

    /** Export — ExportManager sem FGS (causa dos crashes Android 14 da v1.4.3).
     *  v1.7.0: painel completo — resolução, fps, bitrate manual e GIF. */
    private fun askExport() {
        val p = project ?: return
        val ctx = requireContext()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }

        ll.addView(TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "Resolução (codificação por hardware):" })
        val resNames = arrayOf("4K UHD (2160p)", "2K (1440p)", "1080p", "720p", "480p")
        val resVals = intArrayOf(2160, 1440, 1080, 720, 480)
        var res = p.exportRes
        val rgRes = RadioGroup(ctx)
        resNames.forEachIndexed { i, n ->
            val rb = RadioButton(ctx).apply { text = n; setTextColor(Color.WHITE); isChecked = resVals[i] == res }
            rb.setOnClickListener { res = resVals[i] }
            rgRes.addView(rb)
        }
        ll.addView(rgRes)

        ll.addView(TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "Taxa de quadros:" })
        val fpsNames = arrayOf("24 fps (cinema)", "30 fps (padrão)", "60 fps (fluido)", "120 fps (ultra)")
        val fpsVals = intArrayOf(24, 30, 60, 120)
        var fps = p.exportFps
        val rgFps = RadioGroup(ctx)
        fpsNames.forEachIndexed { i, n ->
            val rb = RadioButton(ctx).apply { text = n; setTextColor(Color.WHITE); isChecked = fpsVals[i] == fps }
            rb.setOnClickListener { fps = fpsVals[i] }
            rgFps.addView(rb)
        }
        ll.addView(rgFps)

        var bitrate = p.exportBitrateMbps
        val autoCb = CheckBox(ctx).apply {
            text = "Bitrate automático (recomendado)"; setTextColor(Color.LTGRAY); isChecked = bitrate <= 0
        }
        val brLabel = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "Bitrate: ${if (bitrate > 0) "${bitrate} Mbps" else "auto"}" }
        val br = SeekBar(ctx).apply { max = 60; progress = bitrate.coerceAtLeast(2) }
        br.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, v: Int, u: Boolean) {
                bitrate = v.coerceAtLeast(2)
                autoCb.isChecked = false
                brLabel.text = "Bitrate: ${bitrate} Mbps"
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })
        autoCb.setOnClickListener { if (autoCb.isChecked) { bitrate = 0; brLabel.text = "Bitrate: auto" } }
        ll.addView(autoCb); ll.addView(brLabel); ll.addView(br)

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.export_title)
            .setView(ll)
            .setPositiveButton("Exportar MP4") { _, _ ->
                p.exportRes = res; p.exportFps = fps; p.exportBitrateMbps = bitrate
                save()
                startExport(res)
            }
            .setNeutralButton("GIF animado…") { _, _ -> showGifSheet() }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun startExport(height: Int) {
        val p = project ?: return
        if (ExportManager.running) return toast("Já existe um export em andamento")
        ExportManager.start(p, height)
        showExportProgressDialog()
    }

    private var exportDialog: AlertDialog? = null
    private val exportPoll = object : Runnable {
        override fun run() {
            if (exportDialog == null || _b == null) return  // v1.6.0: para se a tela saiu
            if (!ExportManager.running) {
                runCatching { exportDialog?.dismiss() }
                exportDialog = null
                val ctx = context ?: return
                when {
                    ExportManager.lastDonePath != null ->
                        Toast.makeText(ctx, getString(R.string.export_saved), Toast.LENGTH_LONG).show()
                    ExportManager.lastError != null ->
                        Toast.makeText(ctx, getString(R.string.export_error, ExportManager.lastError), Toast.LENGTH_LONG).show()
                    else ->
                        Toast.makeText(ctx, getString(R.string.export_cancelled), Toast.LENGTH_SHORT).show()
                }
                return
            }
            runCatching { exportDialog?.setMessage(getString(R.string.export_running, ExportManager.percent)) }
            main.postDelayed(this, 250)
        }
    }

    private fun showExportProgressDialog() {
        val ctx = context ?: return
        exportDialog = AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.export)
            .setMessage(getString(R.string.export_running, 0))
            .setNegativeButton(R.string.cancel) { _, _ -> ExportManager.cancel() }
            .setCancelable(false)
            .show()
        main.post(exportPoll)
    }

    // ============ Prévia real (feature 5) ============

    /** Renderiza 3s a partir do playhead com TODOS os efeitos e mostra o resultado. */
    private fun showPreviewSheet() {
        val p = project ?: return
        val ctx = context ?: return
        val cancelled = arrayOf(false)
        val wait = Safe.run("preview-dialog") {
            AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                .setTitle(getString(R.string.tool_preview))
                .setMessage("Renderizando trecho em 480p com todos os efeitos…")
                .setOnCancelListener { cancelled[0] = true }
                .setCancelable(true)
                .show()
        }
        Thread {
            // v1.6.0: contexto capturado ANTES da thread + Throwable — antes,
            // requireContext() dentro da thread crashava se o usuário saísse
            Safe.run("preview-render") {
                val dir = File(ctx.cacheDir, "preview").apply { mkdirs() }
                val out = File(dir, "preview_${System.currentTimeMillis()}.mp4")
                val file = NativeExport.export(ctx, p, 480, out, playheadMs, 3000,
                    onProgress = { pct -> main.post { runCatching { wait?.setMessage("Renderizando… $pct%") } } },
                    isCancelled = { cancelled[0] })
                main.post {
                    runCatching { wait?.dismiss() }
                    if (!isAdded) return@post
                    Safe.run("preview-play") { playPreview(file) }
                }
            } ?: main.post {
                runCatching { wait?.dismiss() }
                if (isAdded) toast("Prévia falhou — veja Config. › Registro de erros")
            }
        }.start()
    }

    private fun playPreview(file: File) {
        val ctx = context ?: return
        val vv = VideoView(ctx)
        val dlg = AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(getString(R.string.preview_title))
            .setView(vv)
            .setPositiveButton(R.string.ok) { _, _ -> runCatching { vv.stopPlayback() } }
            .setOnDismissListener { runCatching { vv.stopPlayback() } }
            .show()
        dlg.window?.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, dp(340))
        vv.setVideoPath(file.absolutePath)
        vv.start()
    }

    // ============ Chroma key — remoção de fundo (feature 11) ============

    private fun showChromaSheet() {
        val c = selectedClip ?: return toast("Selecione um clipe de vídeo")
        val p = project ?: return
        if (c.kind != ClipKind.VIDEO) return toast("Fundo removível só em clipes de vídeo")
        val ctx = requireContext()
        val cfg = c.chroma ?: ai.galaxycut.app.editor.ChromaCfg()

        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        val enable = CheckBox(ctx).apply { text = "Remover fundo (chroma key)"; isChecked = cfg.enabled; setTextColor(Color.WHITE) }
        ll.addView(enable)

        ll.addView(TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "Cor da chave (fundo a remover):" })
        val keyColors = intArrayOf(0xFF00FF00.toInt(), 0xFF0000FF.toInt(), 0xFFFF00FF.toInt())
        val keyNames = arrayOf("Verde", "Azul", "Magenta")
        var keyColor = cfg.color
        val radioKeys = RadioGroup(ctx)
        keyColors.forEachIndexed { i, col ->
            val rb = RadioButton(ctx).apply { text = keyNames[i]; setTextColor(Color.LTGRAY); isChecked = cfg.color == col }
            rb.setOnClickListener { keyColor = col }
            radioKeys.addView(rb)
        }
        ll.addView(radioKeys)

        val tolLabel = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "Tolerância: ${(cfg.tolerance * 100).toInt()}%" }
        val tol = SeekBar(ctx).apply { max = 90; progress = (cfg.tolerance * 100).toInt() }
        tol.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, v: Int, u: Boolean) { tolLabel.text = "Tolerância: $v%" }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })
        ll.addView(tolLabel); ll.addView(tol)

        val fLabel = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "Suavidade da borda: ${(cfg.feather * 100).toInt()}%" }
        val feather = SeekBar(ctx).apply { max = 60; progress = (cfg.feather * 100).toInt() }
        feather.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, v: Int, u: Boolean) { fLabel.text = "Suavidade da borda: $v%" }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })
        ll.addView(fLabel); ll.addView(feather)

        var bgMode = cfg.bgMode
        val radioBg = RadioGroup(ctx)
        val bgNames = arrayOf("Fundo preto", "Fundo desfocado")
        val bgModes = arrayOf("color", "blur")
        bgModes.forEachIndexed { i, m ->
            val rb = RadioButton(ctx).apply { text = bgNames[i]; setTextColor(Color.LTGRAY); isChecked = cfg.bgMode == m }
            rb.setOnClickListener { bgMode = m }
            radioBg.addView(rb)
        }
        ll.addView(radioBg)

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.tool_chroma)
            .setView(ll)
            .setPositiveButton(R.string.ok) { _, _ ->
                if (enable.isChecked) {
                    c.chroma = ai.galaxycut.app.editor.ChromaCfg(
                        true, keyColor, tol.progress / 100f, feather.progress / 100f, bgMode, Color.BLACK)
                    toast("Chroma aplicado — confira na Prévia")
                } else {
                    c.chroma = null
                    toast("Chroma key desativado")
                }
                save()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ============ Narração IA (TTS do aparelho) ============

    private fun showTtsSheet() {
        val p = project ?: return
        val ctx = requireContext()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        ll.addView(TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "Texto da narração (usa a voz do aparelho):" })
        val input = EditText(ctx).apply { minLines = 3; hint = "Ex.: Bem-vindo ao GalaxyCut AI!" }
        ll.addView(input)
        val status = TextView(ctx).apply { setTextColor(Color.CYAN) }
        ll.addView(status)

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.tool_tts)
            .setView(ll)
            .setPositiveButton("Gerar narração") { _, _ ->
                val text = input.text.toString().trim()
                if (text.isEmpty()) return@setPositiveButton
                status.text = "Gerando…"
                ai.galaxycut.app.packages.ModelsCatalog.runTts(ctx, text) { f ->
                    main.post {
                        if (f == null || !f.exists()) {
                            runCatching { status.text = "TTS indisponível neste aparelho" }
                            return@post
                        }
                        // v1.6.0: tudo protegido — a resposta do TTS pode chegar
                        // depois de o usuário ter trocado de aba
                        Safe.run("tts-done") {
                            val asset = MediaLibrary.probe(p, f, ClipKind.AUDIO)
                            if (asset == null) {
                                status.text = "Falha ao importar o áudio"
                                return@run
                            }
                            p.clips.add(Clip(id = newId(), kind = ClipKind.AUDIO, assetId = asset.id,
                                startMs = playheadMs, durationMs = asset.durationMs.coerceAtLeast(200),
                                sourceInMs = 0, sourceOutMs = asset.durationMs))
                            save()
                            status.text = "Narração adicionada na posição do playhead ✓"
                            _b?.timeline?.invalidate()
                        }
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ============ v1.7.0 — suíte de estúdio ============

    private fun sel(f: (Clip) -> Unit) {
        selectedClip?.let(f) ?: toast("Selecione um clipe na timeline")
    }

    // ---- ferramentas rápidas ----

    private fun duplicateClip(c: Clip) {
        val p = project ?: return
        val copy = c.copy(id = newId(), startMs = c.endMs, speedCurve = c.speedCurve.map { it.copy() })
        copy.keyframes = c.keyframes.map { it.copy() }.toMutableList()
        p.clips.add(copy)
        selectedClip = copy
        b.timeline.select(copy.id)
        save()
        toast("Clipe duplicado")
    }

    /** Congelar quadro: split no playhead + imagem do frame atual no meio. */
    private fun freezeFrame(c: Clip) {
        val p = project ?: return
        if (playheadMs <= c.startMs + 150 || playheadMs >= c.endMs - 150)
            return toast("Posicione o playhead DENTRO do clipe para congelar o quadro")
        val bmp = currentFrameBitmap(c, atPlayhead = true) ?: return toast("Não foi possível capturar o quadro")
        val dir = File(ProjectStore.dirOf(p), "media").apply { mkdirs() }
        val f = File(dir, "freeze_${System.currentTimeMillis()}.jpg")
        f.outputStream().use { bmp.compress(Bitmap.CompressFormat.JPEG, 95, it) }
        bmp.recycle()
        val asset = MediaLibrary.registerExisting(p, f, ClipKind.IMAGE) ?: return toast("Falha ao salvar o quadro")
        // split do clipe de vídeo
        val left = playheadMs - c.startMs
        val srcRate = if (c.durationMs > 0) (c.sourceOutMs - c.sourceInMs).toDouble() / c.durationMs else 1.0
        val leftSrc = (left * srcRate).toLong()
        val right = c.copy(
            id = newId(), startMs = playheadMs + 1200, durationMs = c.endMs - playheadMs,
            sourceInMs = c.sourceInMs + leftSrc, text = c.text, speedCurve = c.speedCurve.map { it.copy() }
        )
        right.keyframes = c.keyframes.map { it.copy() }.toMutableList()
        c.durationMs = left
        if (c.sourceOutMs > 0) c.sourceOutMs = c.sourceInMs + leftSrc
        p.clips.add(right)
        val freeze = Clip(id = newId(), kind = ClipKind.IMAGE, assetId = asset.id,
            startMs = playheadMs, durationMs = 1200)
        p.clips.add(freeze)
        save()
        toast("Quadro congelado (1,2 s) inserido ✓")
    }

    private fun toggleReverse(c: Clip) {
        c.reverse = !c.reverse
        save()
        toast(if (c.reverse) "Clipe invertido — será renderizado de trás pra frente ✓" else "Inversão desativada")
    }

    private fun toggleMirror(c: Clip) {
        c.mirrorX = !c.mirrorX
        save()
        _b?.overlayLayer?.invalidate()
        toast(if (c.mirrorX) "Espelhado horizontalmente" else "Espelho desativado")
    }

    private fun rotateClip(c: Clip) {
        c.rotation = (c.rotation + 90f) % 360f
        save()
        toast("Rotação: ${c.rotation.toInt()}°")
    }

    private fun toggleRestore(c: Clip) {
        c.restored = !c.restored
        save()
        toast(if (c.restored) "Restauração IA ativada (clareza + nitidez + ruído)" else "Restauração desativada")
    }

    private fun toggleCutout(c: Clip) {
        c.cutout = !c.cutout
        save()
        toast(if (c.cutout) "Recorte de fundo por IA ATIVADO — confira na Prévia" else "Cutout IA desativado")
    }

    private fun extractAudio(c: Clip) {
        val p = project ?: return
        val asset = p.findAsset(c.assetId) ?: return
        val ctx = context ?: return
        val len = c.sourceOutMs - c.sourceInMs
        if (len > 180_000) return toast("Limite de 3 min por extração")
        val wait = Safe.run("extract-dialog") {
            AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                .setTitle("Extraindo áudio…").setCancelable(false).show()
        }
        Thread {
            Safe.run("extract-audio") {
                val pcm = AudioPipeline.decodePcm(asset.path, c.sourceInMs, c.sourceOutMs)
                main.post { runCatching { wait?.dismiss() } }
                if (pcm == null || pcm.samples.isEmpty()) { toast("Sem áudio neste clipe"); return@run }
                val out = AudioPipeline.encodeAac(pcm.samples, File(ctx.cacheDir, "ext_${System.currentTimeMillis()}.m4a"))
                if (out == null) { toast("Falha ao codificar"); return@run }
                main.post {
                    Safe.run("extract-add") {
                        val a = MediaLibrary.registerExisting(p, out, ClipKind.AUDIO) ?: return@run
                        p.clips.add(Clip(id = newId(), kind = ClipKind.AUDIO, assetId = a.id,
                            startMs = c.startMs, durationMs = c.durationMs,
                            sourceInMs = 0, sourceOutMs = a.durationMs))
                        save()
                        toast("Áudio extraído e adicionado à timeline ✓")
                    }
                }
            } ?: main.post { runCatching { wait?.dismiss() } }
        }.start()
    }

    /** Detecção de batidas: escolhe o clipe de áudio e marca na régua. */
    private fun detectBeats() {
        val p = project ?: return
        val ctx = context ?: return
        val audioClips = p.clips.filter { it.kind == ClipKind.AUDIO || it.kind == ClipKind.VIDEO }
        if (audioClips.isEmpty()) return toast("Adicione um áudio/música primeiro")
        val names = audioClips.map { (p.findAsset(it.assetId)?.name ?: it.kind.name) }.toTypedArray()
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Detectar batidas em qual clipe?")
            .setItems(names) { _, w ->
                val c = audioClips[w]
                val asset = p.findAsset(c.assetId) ?: return@setItems
                val wait = Safe.run("beats-dialog") {
                    AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                        .setTitle("Analisando batidas…").setCancelable(false).show()
                }
                Thread {
                    val beats = Beats.detect(asset.path, c.sourceInMs, c.sourceOutMs)
                    main.post {
                        runCatching { wait?.dismiss() }
                        p.beats.clear()
                        for (b in beats) p.beats.add(c.startMs + b)
                        save()
                        toast(" música marcada: ${beats.size} batidas — cortes alinham sozinhos na timeline")
                        b.timeline.invalidate()
                    }
                }.start()
            }
            .show()
    }

    // ---- mixagem (volume/ganho/fades por clipe) ----

    private fun showMixSheet(c: Clip) {
        val ctx = requireContext()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }

        fun slider(label: String, maxV: Int, init: Int, fmt: (Int) -> String, onCh: (Int) -> Unit): Triple<SeekBar, TextView, (Int) -> Unit> {
            val l = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = fmt(init) }
            val s = SeekBar(ctx).apply { this.max = maxV; progress = init }
            s.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, v: Int, u: Boolean) {
                    l.text = fmt(v); onCh(v)
                }
                override fun onStartTrackingTouch(sb: SeekBar?) {}
                override fun onStopTrackingTouch(sb: SeekBar?) {}
            })
            ll.addView(l); ll.addView(s)
            return Triple(s, l, onCh)
        }

        var vol = (c.volume * 100).toInt()
        var gain = (c.gain * 100).toInt()
        var fi = c.fadeInMs.toInt()
        var fo = c.fadeOutMs.toInt()

        slider("Volume", 200, vol, { "Volume: $it%" }, { vol = it })
        slider("Ganho", 300, gain, { "Ganho: $it%" }, { gain = it })
        slider("Fade in (ms)", 5000, fi, { "Fade in: $it ms" }, { fi = it })
        slider("Fade out (ms)", 5000, fo, { "Fade out: $it ms" }, { fo = it })
        val dn = CheckBox(ctx).apply {
            text = "Redução de ruído IA"; setTextColor(Color.LTGRAY); isChecked = c.denoise
        }
        ll.addView(dn)

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Mixagem do clipe")
            .setView(ll)
            .setPositiveButton(R.string.ok) { _, _ ->
                c.volume = vol / 100f
                c.gain = gain / 100f
                c.fadeInMs = fi.toLong()
                c.fadeOutMs = fo.toLong()
                c.denoise = dn.isChecked
                save()
                toast("Mixagem aplicada")
            }
            .show()
    }

    // ---- keyframes com easing ----

    private fun showKeyframesSheet(c: Clip) {
        val ctx = requireContext()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        ll.addView(TextView(ctx).apply {
            setTextColor(Color.LTGRAY)
            text = "Ajuste os valores e toque em ADICIONAR no playhead. Entre dois keyframes o movimento é interpolado."
        })

        var kx = 0.5f; var ky = 0.5f; var kScale = 1f; var kRot = 0f; var kAlpha = 1f
        fun addSlider(label: String, maxV: Int, init: Int, fmt: (Int) -> String, set: (Int) -> Unit) {
            val l = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = fmt(init) }
            val s = SeekBar(ctx).apply { this.max = maxV; progress = init }
            s.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, v: Int, u: Boolean) { l.text = fmt(v); set(v) }
                override fun onStartTrackingTouch(sb: SeekBar?) {}
                override fun onStopTrackingTouch(sb: SeekBar?) {}
            })
            ll.addView(l); ll.addView(s)
        }
        addSlider("Posição X (0..1)", 100, 50, { "Posição X: ${it / 100f}" }, { kx = it / 100f })
        addSlider("Posição Y (0..1)", 100, 50, { "Posição Y: ${it / 100f}" }, { ky = it / 100f })
        addSlider("Escala (%)", 400, 100, { "Escala: ${it}%" }, { kScale = it / 100f })
        addSlider("Rotação (°)", 360, 0, { "Rotação: $it°" }, { kRot = it.toFloat() })
        addSlider("Opacidade (%)", 100, 100, { "Opacidade: $it%" }, { kAlpha = it / 100f })

        var ease = "linear"
        val easeBtn = com.google.android.material.button.MaterialButton(ctx).apply { text = "Suavização: Linear" }
        easeBtn.setOnClickListener {
            AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                .setTitle("Curva de interpolação")
                .setItems(Easing.NAMES.map { Easing.label(it) }.toTypedArray()) { _, w ->
                    ease = Easing.NAMES[w]
                    easeBtn.text = "Suavização: ${Easing.label(ease)}"
                }.show()
        }
        ll.addView(easeBtn)

        // lista de keyframes existentes
        var listView: ListView = ListView(ctx)
        fun refreshList() {
            ll.removeView(listView)
            val items = c.keyframes.sortedBy { it.tMs }.map { kf ->
                "${Timecode.mmssMs(kf.tMs)} · ${kf.ease}" +
                    (kf.x?.let { " · x=${"%.2f".format(it)}" } ?: "") +
                    (kf.scale?.let { " · ${"%.1f".format(it * 100)}%" } ?: "") +
                    (kf.rot?.let { " · ${it.toInt()}°" } ?: "")
            }.toTypedArray()
            listView = ListView(ctx).apply {
                adapter = android.widget.ArrayAdapter(ctx, android.R.layout.simple_list_item_1, items)
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(120))
                setOnItemLongClickListener { _, _, which, _ ->
                    val sorted = c.keyframes.sortedBy { it.tMs }
                    if (which < sorted.size) {
                        c.keyframes.remove(sorted[which])
                        refreshList()
                        save()
                        b.timeline.invalidate()
                        toast("Keyframe removido")
                    }
                    true
                }
            }
            ll.addView(listView)
        }
        refreshList()

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Keyframes")
            .setView(ll)
            .setPositiveButton("Adicionar aqui") { _, _ ->
                val local = (playheadMs - c.startMs).coerceIn(0, c.durationMs)
                c.keyframes.removeAll { abs(it.tMs - local) < 60 }
                c.keyframes.add(KF(tMs = local, x = kx, y = ky, scale = kScale, rot = kRot, alpha = kAlpha, ease = ease))
                save()
                b.timeline.invalidate()
                _b?.overlayLayer?.invalidate()
                toast("Keyframe adicionado ✓")
            }
            .setNeutralButton("Limpar todos") { _, _ ->
                c.keyframes.clear(); save(); b.timeline.invalidate()
                toast("Keyframes removidos")
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---- máscaras com feather ----

    private fun showMaskSheet(c: Clip) {
        val ctx = requireContext()
        val m = c.mask ?: MaskCfg()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }

        var kind = m.kind
        val kinds = arrayOf("Círculo", "Retângulo", "Linha", "Espelho", "Desenho livre")
        val kindVals = arrayOf("circle", "rect", "line", "mirror", "free")
        val rg = RadioGroup(ctx)
        kindVals.forEachIndexed { i, k ->
            val rb = RadioButton(ctx).apply { text = kinds[i]; setTextColor(Color.WHITE); isChecked = kind == k }
            rb.setOnClickListener { kind = k }
            rg.addView(rb)
        }
        ll.addView(rg)

        fun slider(label: String, maxV: Int, init: Int, set: (Int) -> Unit) {
            val l = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "$label: $init%" }
            val s = SeekBar(ctx).apply { this.max = maxV; progress = init }
            s.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, v: Int, u: Boolean) { l.text = "$label: $v%"; set(v) }
                override fun onStartTrackingTouch(sb: SeekBar?) {}
                override fun onStopTrackingTouch(sb: SeekBar?) {}
            })
            ll.addView(l); ll.addView(s)
        }
        var cx = (m.cx * 100).toInt(); var cy = (m.cy * 100).toInt()
        var rx = (m.rx * 100).toInt(); var ry = (m.ry * 100).toInt()
        var feather = (m.feather * 100).toInt()
        slider("Centro X", 100, cx, { cx = it })
        slider("Centro Y", 100, cy, { cy = it })
        slider("Tamanho X", 100, rx, { rx = it })
        slider("Tamanho Y", 100, ry, { ry = it })
        slider("Difusão da borda (feather)", 100, feather, { feather = it })
        val inv = CheckBox(ctx).apply { text = "Inverter (mascara o centro)"; setTextColor(Color.LTGRAY); isChecked = m.invert }
        ll.addView(inv)
        ll.addView(TextView(ctx).apply {
            setTextColor(0xFF8A8F99.toInt())
            textSize = 12f
            text = "Desenho livre: ajuste os pontos no project.json (pro) — ou use círculo/retângulo com feather."
        })

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Máscara")
            .setView(ll)
            .setPositiveButton("Aplicar") { _, _ ->
                c.mask = MaskCfg(kind = kind, cx = cx / 100f, cy = cy / 100f, rx = (rx / 100f).coerceAtLeast(0.02f),
                    ry = (ry / 100f).coerceAtLeast(0.02f), feather = feather / 100f, invert = inv.isChecked)
                save()
                toast("Máscara aplicada — confira na Prévia")
            }
            .setNeutralButton("Remover") { _, _ -> c.mask = null; save(); toast("Máscara removida") }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---- color grading completo + looks ----

    private fun showColorSheet(c: Clip) {
        val ctx = requireContext()
        val a = c.colorAdj ?: ColorAdj()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        val sv = HorizontalScrollView(ctx)
        val looksRow = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
        sv.addView(looksRow)
        for ((name, preset) in ColorAdj.LOOKS) {
            val b = com.google.android.material.button.MaterialButton(ctx).apply {
                text = name; textSize = 11f
                setOnClickListener { showColorSheetValues(c, preset.copy()) }
            }
            looksRow.addView(b)
        }
        ll.addView(sv)
        ll.addView(TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "Toque num LOOK para editar sobre ele, ou use os sliders (aplicam no clipe):" })
        ll.addView(TextView(ctx).apply {
            setTextColor(0xFF8A8F99.toInt()); textSize = 12f
            text = "Sliders: brilho, contraste, saturação, temperatura, tint, sombras, realces, vinheta, nitidez, matiz e ganho RGB."
        })
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Color Grading")
            .setView(ll)
            .setPositiveButton("Abrir painel fino") { _, _ -> showColorSheetValues(c, a) }
            .setNeutralButton("Remover ajustes") { _, _ -> c.colorAdj = null; save(); toast("Ajustes removidos") }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun showColorSheetValues(c: Clip, a0: ColorAdj) {
        val ctx = context ?: return
        val a = a0.copy()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(8), dp(20), 0) }
        val sc = ScrollView(ctx)
        val inner = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        sc.addView(inner)

        fun slider(label: String, maxV: Int, init: Int, set: (Int) -> Unit) {
            val l = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "$label: $init" }
            val s = SeekBar(ctx).apply { this.max = maxV; progress = init }
            s.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, v: Int, u: Boolean) { l.text = "$label: $v"; set(v) }
                override fun onStartTrackingTouch(sb: SeekBar?) {}
                override fun onStopTrackingTouch(sb: SeekBar?) {}
            })
            inner.addView(l); inner.addView(s)
        }
        slider("Brilho (-100..100)", 200, (a.brightness * 100).toInt(), { a.brightness = (it - 100) / 100f })
        slider("Contraste (-100..100)", 200, (a.contrast * 100).toInt(), { a.contrast = (it - 100) / 100f })
        slider("Saturação (-100..100)", 200, (a.saturation * 100).toInt(), { a.saturation = (it - 100) / 100f })
        slider("Temperatura (-100 frio..100 quente)", 200, (a.temperature * 100).toInt(), { a.temperature = (it - 100) / 100f })
        slider("Tint (-100 verde..100 magenta)", 200, (a.tint * 100).toInt(), { a.tint = (it - 100) / 100f })
        slider("Sombras (0..100)", 100, (a.shadows * 100).toInt(), { a.shadows = it / 100f })
        slider("Realces (0..100)", 100, (a.highlights * 100).toInt(), { a.highlights = it / 100f })
        slider("Vinheta (0..100)", 100, (a.vignette * 100).toInt(), { a.vignette = it / 100f })
        slider("Nitidez (0..100)", 100, (a.sharpness * 100).toInt(), { a.sharpness = it / 100f })
        slider("Matiz (-180..180)", 360, a.hue.toInt(), { a.hue = it.toFloat() })
        slider("Vermelho R (-100..100)", 200, (a.rGain * 100).toInt(), { a.rGain = (it - 100) / 100f })
        slider("Verde G (-100..100)", 200, (a.gGain * 100).toInt(), { a.gGain = (it - 100) / 100f })
        slider("Azul B (-100..100)", 200, (a.bGain * 100).toInt(), { a.bGain = (it - 100) / 100f })
        ll.addView(sc)

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Painel de cor")
            .setView(ll)
            .setPositiveButton("Aplicar") { _, _ ->
                c.colorAdj = if (a.isIdentity()) null else a
                save()
                toast("Cor aplicada ✓")
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---- LUTs .cube ----

    private var lutEditClip: Clip? = null
    private val lutPicker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        val c = lutEditClip; val ctx = context
        if (uri != null && c != null && ctx != null) {
            Thread {
                val path = Safe.run("lut-import") {
                    val name = "lut_${System.currentTimeMillis()}.cube"
                    val f = File(ctx.filesDir, name)
                    ctx.contentResolver.openInputStream(uri)?.use { input -> f.outputStream().use { input.copyTo(it) } }
                    val ok = Lut3D.load(f.absolutePath) != null
                    if (!ok) { f.delete(); null } else f.absolutePath
                }
                main.post {
                    if (path != null) {
                        c.lutPath = path; save(); toast("LUT 3D aplicada ✓")
                    } else toast("Arquivo .cube inválido")
                }
            }.start()
        }
    }

    private fun showLutSheet(c: Clip) {
        val ctx = requireContext()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        ll.addView(TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "Importe arquivos .cube (LUT 3D) do seu colorista favorito. A LUT é aplicada por cima do filtro." })
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("LUT 3D (.cube)")
            .setView(ll)
            .setPositiveButton("Importar .cube") { _, _ ->
                lutEditClip = c
                runCatching { lutPicker.launch(arrayOf("*/*")) }
                    .onFailure { toast("Seletor indisponível") }
            }
            .setNeutralButton("Remover LUT") { _, _ -> c.lutPath = null; save(); toast("LUT removida") }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---- transições ----

    private fun showTransitionSheet(c: Clip) {
        val ctx = requireContext()
        val t = c.transition ?: TransitionCfg()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        var kind = t.kind
        val rg = RadioGroup(ctx)
        TransitionCfg.KINDS.forEach { k ->
            val rb = RadioButton(ctx).apply {
                text = TransitionCfg(k).label(); setTextColor(Color.WHITE); isChecked = kind == k
                setOnClickListener { kind = k }
            }
            rg.addView(rb)
        }
        ll.addView(rg)
        var dur = t.durMs.toInt()
        val dl = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "Duração: ${dur} ms" }
        val ds = SeekBar(ctx).apply { max = 2000; progress = dur }
        ds.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, v: Int, u: Boolean) { dl.text = "Duração: $v ms"; dur = v }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })
        ll.addView(dl); ll.addView(ds)
        ll.addView(TextView(ctx).apply { setTextColor(0xFF8A8F99.toInt()); textSize = 12f; text = "A transição acontece no FINAL deste clipe, entrando no próximo." })

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Transição")
            .setView(ll)
            .setPositiveButton("Aplicar") { _, _ ->
                c.transition = TransitionCfg(kind, dur.toLong())
                save()
                toast("Transição aplicada ✓")
            }
            .setNeutralButton("Remover") { _, _ -> c.transition = null; save() }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---- presets de velocidade (Flash/Montage/Hero/Bullet) ----

    private fun showSpeedPresets(c: Clip) {
        val ctx = requireContext()
        val presets = listOf(
            "Flash (0.25× → 4×)" to listOf(SpeedPoint(0, 0.25f), SpeedPoint(400, 4f), SpeedPoint((c.sourceOutMs - c.sourceInMs).coerceAtLeast(800), 4f)),
            "Montage (1× → 2× → 1×)" to listOf(SpeedPoint(0, 1f), SpeedPoint(1000, 2f), SpeedPoint((c.sourceOutMs - c.sourceInMs).coerceAtLeast(2000), 1f)),
            "Hero (slow → normal)" to listOf(SpeedPoint(0, 0.4f), SpeedPoint(1500, 1f), SpeedPoint((c.sourceOutMs - c.sourceInMs).coerceAtLeast(1500), 1f)),
            "Bullet (0.1× no meio)" to listOf(SpeedPoint(0, 1f), SpeedPoint(500, 0.1f), SpeedPoint(1500, 0.1f), SpeedPoint(2000, 1f))
        )
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Speed Ramp — presets")
            .setItems(presets.map { it.first }.toTypedArray()) { _, w ->
                c.speedCurve = presets[w].second
                c.durationMs = SpeedCurve.timelineDuration(c.sourceInMs, c.sourceOutMs, c.speedCurve)
                save()
                b.timeline.invalidate()
                toast("Preset aplicado ✓ (edite fino em Velocidade)")
            }
            .setNeutralButton("Editor manual…") { _, _ -> showSpeedSheet(c) }
            .show()
    }

    // ---- proporção / crop ----

    private fun showCropSheet(c: Clip) {
        val ctx = requireContext()
        val m = c.crop ?: CropCfg()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        var aspect = m.aspect
        val names = arrayOf("Original", "16:9", "9:16 (stories)", "1:1 (feed)", "4:5 (retrato)", "21:9 (cinema)")
        val vals = arrayOf("original", "16:9", "9:16", "1:1", "4:5", "21:9")
        val rg = RadioGroup(ctx)
        vals.forEachIndexed { i, v ->
            val rb = RadioButton(ctx).apply { text = names[i]; setTextColor(Color.WHITE); isChecked = aspect == v }
            rb.setOnClickListener { aspect = v }
            rg.addView(rb)
        }
        ll.addView(rg)
        var zoom = (m.zoom * 100).toInt()
        var ox = (m.offsetX * 100).toInt()
        var oy = (m.offsetY * 100).toInt()
        fun slider(label: String, maxV: Int, init: Int, set: (Int) -> Unit) {
            val l = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "$label: $init%" }
            val s = SeekBar(ctx).apply { this.max = maxV; progress = init }
            s.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, v: Int, u: Boolean) { l.text = "$label: $v%"; set(v) }
                override fun onStartTrackingTouch(sb: SeekBar?) {}
                override fun onStopTrackingTouch(sb: SeekBar?) {}
            })
            ll.addView(l); ll.addView(s)
        }
        slider("Zoom do recorte", 300, zoom, { zoom = it })
        slider("Centro X", 100, ox, { ox = it })
        slider("Centro Y", 100, oy, { oy = it })

        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Proporção / Recorte")
            .setView(ll)
            .setPositiveButton("Aplicar") { _, _ ->
                c.crop = CropCfg(aspect = aspect, zoom = zoom / 100f, offsetX = ox / 100f, offsetY = oy / 100f)
                save()
                toast("Proporção aplicada ✓")
            }
            .setNeutralButton("Original") { _, _ -> c.crop = null; save() }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---- estilo avançado de texto ----

    private var styleEditClip: Clip? = null
    private val fontPicker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        val c = styleEditClip; val ctx = context
        if (uri != null && c != null && ctx != null) {
            Thread {
                val path = FontStore.import(ctx, uri)
                main.post {
                    if (path != null) {
                        c.textStyle = (c.textStyle ?: TextStyleCfg()).apply { fontPath = path }
                        save()
                        _b?.overlayLayer?.invalidate()
                        toast("Fonte aplicada ✓")
                    } else toast("Fonte inválida (.ttf/.otf)")
                }
            }.start()
        }
    }

    private fun showTextStyleSheet(c: Clip) {
        if (c.kind != ClipKind.TEXT && c.kind != ClipKind.SUBTITLE && c.kind != ClipKind.STICKER)
            return toast("Selecione um clipe de TEXTO ou LEGENDA")
        val ctx = requireContext()
        val ts = c.textStyle ?: TextStyleCfg()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(8), dp(20), 0) }
        val sc = ScrollView(ctx)
        val inner = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        sc.addView(inner)

        val fontBtn = com.google.android.material.button.MaterialButton(ctx).apply { text = "Importar fonte (.ttf/.otf)" }
        fontBtn.setOnClickListener { styleEditClip = c; runCatching { fontPicker.launch(arrayOf("*/*")) } }
        inner.addView(fontBtn)

        fun slider(label: String, maxV: Int, init: Int, fmt: (Int) -> String, set: (Int) -> Unit) {
            val l = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = fmt(init) }
            val s = SeekBar(ctx).apply { this.max = maxV; progress = init }
            s.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, v: Int, u: Boolean) { l.text = fmt(v); set(v) }
                override fun onStartTrackingTouch(sb: SeekBar?) {}
                override fun onStopTrackingTouch(sb: SeekBar?) {}
            })
            inner.addView(l); inner.addView(s)
        }
        var outline = (ts.outlineWidth * 100).toInt()
        slider("Contorno (0..40)", 40, outline, { "Contorno: $it%" }, { outline = it })
        var arc = ts.curveArc.toInt()
        slider("Curvatura (-180..180)", 360, arc, { "Curvatura: ${it - 180}°" }, { arc = it })
        val shadow = CheckBox(ctx).apply { text = "Sombra"; setTextColor(Color.LTGRAY); isChecked = ts.shadow }
        val neon = CheckBox(ctx).apply { text = "Néon"; setTextColor(Color.LTGRAY); isChecked = ts.neon }
        inner.addView(shadow); inner.addView(neon)

        var animIn = ts.animIn
        var animOut = ts.animOut
        var loop = ts.loop
        val animInNames = arrayOf("Nenhuma", "Fade", "Subir", "Descer", "Pop")
        val animInVals = arrayOf("none", "fade", "slideUp", "slideDown", "pop")
        val animOutNames = arrayOf("Nenhuma", "Fade", "Subir", "Descer", "Encolher")
        val animOutVals = arrayOf("none", "fade", "slideUp", "slideDown", "pop")
        val loopNames = arrayOf("Nenhum", "Pulsar", "Piscar")
        val loopVals = arrayOf("none", "pulse", "blink")

        fun picker(label: String, names: Array<String>, vals: Array<String>, cur: String, set: (String) -> Unit) {
            val btn = com.google.android.material.button.MaterialButton(ctx).apply {
                text = "$label: ${names[vals.indexOf(cur).coerceAtLeast(0)]}"
                textSize = 12f
                setOnClickListener {
                    AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                        .setTitle(label)
                        .setItems(names) { _, w -> set(vals[w]); text = "$label: ${names[w]}" }
                        .show()
                }
            }
            inner.addView(btn)
        }
        picker("Entrada", animInNames, animInVals, animIn, { animIn = it })
        picker("Saída", animOutNames, animOutVals, animOut, { animOut = it })
        picker("Loop", loopNames, loopVals, loop, { loop = it })

        ll.addView(sc)
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Estilo do texto")
            .setView(ll)
            .setPositiveButton("Aplicar") { _, _ ->
                c.textStyle = ts.apply {
                    outlineWidth = outline / 100f
                    curveArc = (arc - 180).toFloat()
                    this.shadow = shadow.isChecked
                    this.neon = neon.isChecked
                    this.animIn = animIn
                    this.animOut = animOut
                    this.loop = loop
                }
                save()
                _b?.overlayLayer?.invalidate()
                toast("Estilo aplicado ✓")
            }
            .setNeutralButton("Remover estilo") { _, _ -> c.textStyle = null; save(); _b?.overlayLayer?.invalidate() }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---- legendas automáticas (IA no aparelho) ----

    private fun askCaptionsPermission() {
        if (ContextCompat.checkSelfPermission(requireContext(), Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            showAutoCaptionsSheet()
        } else {
            audioPermission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    private var captionSession: ai.galaxycut.app.ai.AutoCaptions.Session? = null

    private fun showAutoCaptionsSheet() {
        val p = project ?: return
        val ctx = requireContext() ?: return
        val source = p.clips.firstOrNull { it.kind == ClipKind.AUDIO } ?: p.clips.firstOrNull { it.kind == ClipKind.VIDEO }
        if (source == null) return toast("Adicione um clipe com fala (vídeo ou áudio) primeiro")
        val asset = p.findAsset(source.assetId) ?: return

        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        ll.addView(TextView(ctx).apply {
            setTextColor(Color.LTGRAY)
            text = "O app vai OUVRIR o áudio do clipe pelo microfone (toque o som do aparelho/alto-falante) e criar as legendas. Duração: ${Timecode.mmss(source.durationMs)}.\n\nUse um fone? Sem problema — fale junto. Melhor: deixe o áudio tocar ALTO."
        })
        val langs = arrayOf("pt-BR", "en-US", "es-ES", "fr-FR", "de-DE", "it-IT", "ja-JP", "ko-KR", "zh-CN", "ru-RU")
        var lang = "pt-BR"
        val langBtn = com.google.android.material.button.MaterialButton(ctx).apply { text = "Idioma: pt-BR" }
        langBtn.setOnClickListener {
            AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                .setTitle("Idioma da fala")
                .setItems(langs) { _, w -> lang = langs[w]; langBtn.text = "Idioma: $lang" }
                .show()
        }
        ll.addView(langBtn)
        val status = TextView(ctx).apply { setTextColor(Color.CYAN) }
        ll.addView(status)

        val dlg = AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Legendas Automáticas (IA)")
            .setView(ll)
            .setPositiveButton("Iniciar") { _, _ ->
                val session = ai.galaxycut.app.ai.AutoCaptions.Session(
                    ctx.applicationContext, asset.path, source.durationMs, lang,
                    onProgress = { pct -> main.post { runCatching { status.text = "Transcrevendo… $pct%" } } },
                    onCue = { s, e, text ->
                        main.post {
                            Safe.run("caption-cue") {
                                p.clips.add(Clip(id = newId(), kind = ClipKind.SUBTITLE,
                                    startMs = source.startMs + s, durationMs = (e - s).coerceAtLeast(300), text = text))
                            }
                        }
                    },
                    onDone = { n ->
                        main.post {
                            captionSession = null
                            save()
                            _b?.overlayLayer?.invalidate()
                            toast("Legendas criadas: $n ✓")
                        }
                    },
                    onError = { msg ->
                        main.post {
                            captionSession = null
                            toast("IA de legendas: $msg")
                        }
                    }
                )
                captionSession = session
                session.start()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
        dlg.setOnDismissListener { runCatching { captionSession?.cancel() } }
    }

    // ---- banco de mídia de estoque ----

    private fun showStockSheet() {
        val p = project ?: return
        val ctx = requireContext()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        val sources = arrayOf("Pexels (vídeos)", "Pexels (fotos)", "Unsplash (fotos)", "Giphy (GIFs)", "Importar por URL…", "Configurar chaves de API…")
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Banco de mídia de estoque")
            .setItems(sources) { _, w ->
                when (w) {
                    0 -> stockSearch(p, ctx, "pexels_video")
                    1 -> stockSearch(p, ctx, "pexels_photo")
                    2 -> stockSearch(p, ctx, "unsplash")
                    3 -> stockSearch(p, ctx, "giphy")
                    4 -> stockImportUrl(p, ctx)
                    5 -> stockKeysDialog(ctx)
                }
            }
            .show()
    }

    private fun stockSearch(p: Project, ctx: android.content.Context, source: String) {
        if (source != "pexels_photo" && !ai.galaxycut.app.media.StockLibrary.hasAnyKey(ctx)) {
            toast("Configure uma chave de API gratuita (Pexels/Unsplash/Giphy) primeiro")
            stockKeysDialog(ctx)
            return
        }
        val input = EditText(ctx).apply { hint = "Buscar (ex.: praia, cidade, skate)" }
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Buscar estoque")
            .setView(input)
            .setPositiveButton("Buscar") { _, _ ->
                val q = input.text.toString().trim().ifEmpty { "natureza" }
                val wait = Safe.run("stock-dialog") {
                    AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                        .setTitle("Buscando \"$q\"…").setCancelable(false).show()
                }
                Thread {
                    val items = Safe.run("stock-search") {
                        when (source) {
                            "pexels_video" -> ai.galaxycut.app.media.StockLibrary.searchPexels(ctx, q, true)
                            "pexels_photo" -> ai.galaxycut.app.media.StockLibrary.searchPexels(ctx, q, false)
                            "unsplash" -> ai.galaxycut.app.media.StockLibrary.searchUnsplash(ctx, q)
                            else -> ai.galaxycut.app.media.StockLibrary.searchGiphy(ctx, q)
                        }
                    } ?: emptyList()
                    main.post {
                        runCatching { wait?.dismiss() }
                        if (items.isEmpty()) toast("Nada encontrado (chave válida? sem internet?)")
                        else stockResults(p, ctx, items)
                    }
                }.start()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun stockResults(p: Project, ctx: android.content.Context, items: List<ai.galaxycut.app.media.StockLibrary.StockItem>) {
        val names = items.map { "[${it.source}] ${it.name.take(28)}" }.toTypedArray()
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Resultados (${items.size})")
            .setItems(names) { _, w ->
                val item = items[w]
                val wait = Safe.run("stock-dl") {
                    AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                        .setTitle("Baixando ${item.name.take(20)}…").setCancelable(false).show()
                }
                Thread {
                    val kind = when (item.kind) { "video" -> ClipKind.VIDEO; "gif", "image" -> ClipKind.IMAGE; else -> ClipKind.VIDEO }
                    val ext = when (kind) { ClipKind.VIDEO -> "mp4"; else -> if (item.kind == "gif") "gif" else "jpg" }
                    val dest = File(ctx.cacheDir, "stock_${System.currentTimeMillis()}.$ext")
                    val ok = ai.galaxycut.app.media.StockLibrary.downloadUrl(item.url, dest)
                    main.post {
                        runCatching { wait?.dismiss() }
                        if (!ok) toast("Falha no download")
                        else {
                            Safe.run("stock-import") {
                                val asset = MediaLibrary.registerExisting(p, dest, kind)
                                if (asset != null) { addAssetToTimeline(asset); toast("Adicionado à timeline ✓") }
                                else toast("Formato não suportado")
                            }
                        }
                    }
                }.start()
            }
            .show()
    }

    private fun stockImportUrl(p: Project, ctx: android.content.Context) {
        val input = EditText(ctx).apply { hint = "https://…/video.mp4 (ou .jpg/.gif)" }
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Importar por URL")
            .setView(input)
            .setPositiveButton("Baixar") { _, _ ->
                val url = input.text.toString().trim()
                if (!url.startsWith("http")) return@setPositiveButton
                val wait = Safe.run("url-dl") {
                    AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                        .setTitle("Baixando…").setCancelable(false).show()
                }
                Thread {
                    val ext = url.substringAfterLast('.', "mp4").take(4).filter { it.isLetterOrDigit() }
                    val dest = File(ctx.cacheDir, "url_${System.currentTimeMillis()}.$ext")
                    val ok = ai.galaxycut.app.media.StockLibrary.downloadUrl(url, dest)
                    main.post {
                        runCatching { wait?.dismiss() }
                        if (!ok) toast("Falha no download")
                        else Safe.run("url-import") {
                            val kind = when (dest.extension.lowercase()) {
                                "mp4", "mov", "webm", "mkv", "avi", "3gp" -> ClipKind.VIDEO
                                "m4a", "mp3", "wav", "ogg", "opus", "flac", "aac" -> ClipKind.AUDIO
                                else -> ClipKind.IMAGE
                            }
                            val asset = MediaLibrary.registerExisting(p, dest, kind)
                            if (asset != null) { addAssetToTimeline(asset); toast("Importado ✓") } else toast("Formato não suportado")
                        }
                    }
                }.start()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun stockKeysDialog(ctx: android.content.Context) {
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(8), dp(20), 0) }
        ll.addView(TextView(ctx).apply {
            setTextColor(Color.LTGRAY); textSize = 12f
            text = "Chaves gratuitas: pexels.com/api · unsplash.com/developers · developers.giphy.com"
        })
        val px = EditText(ctx).apply { hint = "Chave Pexels"; setText(ai.galaxycut.app.media.StockLibrary.keyPexels(ctx)) }
        val un = EditText(ctx).apply { hint = "Chave Unsplash"; setText(ai.galaxycut.app.media.StockLibrary.keyUnsplash(ctx)) }
        val gi = EditText(ctx).apply { hint = "Chave Giphy"; setText(ai.galaxycut.app.media.StockLibrary.keyGiphy(ctx)) }
        ll.addView(px); ll.addView(un); ll.addView(gi)
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Chaves de API")
            .setView(ll)
            .setPositiveButton("Salvar") { _, _ ->
                ai.galaxycut.app.media.StockLibrary.setKeys(ctx, px.text.toString(), un.text.toString(), gi.text.toString())
                toast("Chaves salvas ✓")
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---- biblioteca de SFX e músicas (sintetizadas, royalty-free) ----

    private fun showSoundSheet() {
        val p = project ?: return
        val ctx = requireContext()
        val sounds = ai.galaxycut.app.media.SoundLibrary.ALL
        val names = sounds.map { if (it.kind == "sfx") "🔊 ${it.name}" else "🎵 ${it.name} (${it.seconds.toInt()}s)" }.toTypedArray()
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("SFX & Músicas (sem copyright)")
            .setItems(names) { _, w ->
                val s = sounds[w]
                val wait = Safe.run("sound-dialog") {
                    AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                        .setTitle("Gerando \"${s.name}\"…").setCancelable(false).show()
                }
                Thread {
                    val f = ai.galaxycut.app.media.SoundLibrary.get(ctx, s.id)
                    main.post {
                        runCatching { wait?.dismiss() }
                        if (f == null) toast("Falha ao gerar o som")
                        else Safe.run("sound-add") {
                            val asset = MediaLibrary.registerExisting(p, f, ClipKind.AUDIO)
                            if (asset != null) {
                                p.clips.add(Clip(id = newId(), kind = ClipKind.AUDIO, assetId = asset.id,
                                    startMs = playheadMs, durationMs = asset.durationMs.coerceAtLeast(200),
                                    sourceInMs = 0, sourceOutMs = asset.durationMs))
                                save()
                                b.timeline.invalidate()
                                toast("${s.name} adicionado no playhead ✓")
                            } else toast("Falha ao importar o áudio")
                        }
                    }
                }.start()
            }
            .show()
    }

    // ---- export GIF ----

    private fun showGifSheet() {
        val p = project ?: return
        val ctx = requireContext()
        val ll = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(12), dp(20), 0) }
        var width = 480; var fps = 12; var durS = 8
        fun slider(label: String, maxV: Int, init: Int, set: (Int) -> Unit): TextView {
            val l = TextView(ctx).apply { setTextColor(Color.LTGRAY); text = "$label: $init" }
            val s = SeekBar(ctx).apply { this.max = maxV; progress = init }
            s.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, v: Int, u: Boolean) { l.text = "$label: $v"; set(v) }
                override fun onStartTrackingTouch(sb: SeekBar?) {}
                override fun onStopTrackingTouch(sb: SeekBar?) {}
            })
            ll.addView(l); ll.addView(s)
            return l
        }
        slider("Largura (px)", 1080, width, { width = it.coerceAtLeast(160) })
        slider("FPS do GIF (5..20)", 20, fps, { fps = it.coerceAtLeast(5) })
        slider("Duração a partir do playhead (s)", 15, durS, { durS = it.coerceAtLeast(1) })
        ll.addView(TextView(ctx).apply { setTextColor(0xFF8A8F99.toInt()); textSize = 12f; text = "GIFs longos demoram — 480px/12fps é o ideal p/ redes sociais." })

        val dlg = AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle("Exportar GIF animado")
            .setView(ll)
            .setPositiveButton("Gerar GIF") { _, _ ->
                val cancelled = arrayOf(false)
                val wait = Safe.run("gif-dialog") {
                    AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
                        .setTitle("Renderizando GIF… 0%")
                        .setOnCancelListener { cancelled[0] = true }
                        .setCancelable(true)
                        .show()
                }
                Thread {
                    Safe.run("gif-export") {
                        val out = File(ctx.cacheDir, "gif_${System.currentTimeMillis()}.gif")
                        NativeExport.exportGif(p, out, playheadMs, durS * 1000L, width.coerceAtLeast(160), fps.coerceAtLeast(5),
                            onProgress = { pct -> main.post { runCatching { wait?.setMessage("Renderizando GIF… $pct%") } } },
                            isCancelled = { cancelled[0] })
                        val saved = NativeExport.saveGifToGallery(ctx, out, p.name)
                        main.post {
                            runCatching { wait?.dismiss() }
                            if (saved != null) toast("GIF salvo em Imagens/GalaxyCut AI ✓")
                            else toast("Falha ao salvar o GIF")
                        }
                    } ?: main.post {
                        runCatching { wait?.dismiss() }
                        if (isAdded) toast("GIF falhou — veja Config. › Registro de erros")
                    }
                }.start()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
        Unit
    }

    override fun onDestroyView() {
        super.onDestroyView()
        main.removeCallbacks(tick)
        main.removeCallbacks(exportPoll)
        runCatching { exportDialog?.dismiss() }
        exportDialog = null   // v1.6.0: zera a referência p/ o poll parar
        runCatching { preview?.release() }
        preview = null
        _b = null
    }
}
