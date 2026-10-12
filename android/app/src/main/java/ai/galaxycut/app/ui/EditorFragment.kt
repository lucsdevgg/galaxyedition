package ai.galaxycut.app.ui

import ai.galaxycut.app.MainActivity
import ai.galaxycut.app.R
import ai.galaxycut.app.databinding.FragmentEditorBinding
import ai.galaxycut.app.editor.Clip
import ai.galaxycut.app.editor.ClipKind
import ai.galaxycut.app.editor.MediaLibrary
import ai.galaxycut.app.editor.PreviewStage
import ai.galaxycut.app.editor.Project
import ai.galaxycut.app.editor.SpeedCurve
import ai.galaxycut.app.editor.SpeedPoint
import ai.galaxycut.app.editor.VoiceFx
import ai.galaxycut.app.export.ExportService
import ai.galaxycut.app.export.EffectCatalog
import ai.galaxycut.app.editor.ProjectStore
import ai.galaxycut.app.editor.TimelineView
import ai.galaxycut.app.editor.TrackPath
import ai.galaxycut.app.track.ObjectTracker
import ai.galaxycut.app.track.StabPoint
import ai.galaxycut.app.track.Stabilizer
import ai.galaxycut.app.subtitle.SubtitleParser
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
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.fragment.app.Fragment
import androidx.media3.common.MediaItem
import java.io.File
import java.util.UUID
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

    // amostras de tracking/estabilização em memória (persistidas via JSON do projeto)
    private val stabPoints = HashMap<String, List<StabPoint>>()

    private val mediaPicker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        uri?.let { importUri(it) }
    }
    private val subtitlePicker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        uri?.let { importSubtitle(it) }
    }
    private val audioPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) showVoiceSheet() else toast(getString(R.string.record_audio_rationale))
    }
    private val notifPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { startExport() }

    private val tick = object : Runnable {
        override fun run() {
            val p = project ?: return
            val pv = preview ?: return
            if (pv.playing) {
                val t = pv.tick(playheadMs)
                if (t != null && t > playheadMs) setPlayhead(min(t, p.durationMs()))
                else if (t != null && t <= playheadMs) setPlayhead(playheadMs + 40)
                if (playheadMs >= p.durationMs()) { pv.pause(); setPlayhead(p.durationMs()) }
            }
            main.postDelayed(this, 40)
        }
    }

    private var playheadMs: Long = 0L

    override fun onCreateView(i: LayoutInflater, c: ViewGroup?, s: Bundle?): View {
        _b = FragmentEditorBinding.inflate(i, c, false)
        return b.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        project = EditorState.current
        setupUi()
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

        b.btnPlay.setOnClickListener { togglePlay() }
        b.btnAddMedia.setOnClickListener { pickMedia() }
        b.btnExport.setOnClickListener { askExport() }
        b.btnSplit.setOnClickListener { splitSelected() }
        b.btnDelete.setOnClickListener { deleteSelected() }
        b.btnUndo.setOnClickListener { toast("Desfazer: histórico simplificado — use apagar/ajustar") }

        buildToolsRow()
        buildMediaStrip()
    }

    private fun refreshProjectUi() {
        val p = project
        if (p == null) return
        if (b.editorBody.visibility == View.GONE) {
            setupUi()
        }
        b.editorTitle.text = p.name
        b.timeline.project = p
        preview?.setProject(p)
        buildMediaStrip()
        b.timeline.invalidate()
    }

    private fun buildToolsRow() {
        val row = b.toolsRow
        row.removeAllViews()
        val tools = listOf(
            Triple(R.string.tool_trim, R.drawable.ic_trim) { selectedClip?.let { showTrimSheet(it) } ?: toast("Selecione um clipe") },
            Triple(R.string.tool_text, R.drawable.ic_text) { showTextSheet() },
            Triple(R.string.tool_sticker, R.drawable.ic_sticker) { showStickerSheet() },
            Triple(R.string.tool_effects, R.drawable.ic_effects) { showEffectsSheet() },
            Triple(R.string.tool_speed, R.drawable.ic_speed) { selectedClip?.let { showSpeedSheet(it) } ?: toast("Selecione um clipe") },
            Triple(R.string.tool_voice, R.drawable.ic_mic) { askVoicePermission() },
            Triple(R.string.tool_subtitle, R.drawable.ic_subtitle) { pickSubtitle() },
            Triple(R.string.tool_track, R.drawable.ic_track) { showTrackingSheet() },
            Triple(R.string.tool_stabilize, R.drawable.ic_stabilize) { showStabilizeSheet() }
        )
        for ((labelRes, iconRes, action) in tools) {
            val col = LinearLayout(requireContext()).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setPadding(8, 4, 8, 4)
            }
            val btn = ImageButton(requireContext()).apply {
                setImageResource(iconRes)
                background = ContextCompat.getDrawable(requireContext(), R.drawable.ic_nav_settings) // placeholder bg
                background = null
                setColorFilter(Color.argb(255, 200, 210, 255))
                setOnClickListener { action() }
                layoutParams = LinearLayout.LayoutParams(dp(44), dp(44))
            }
            val tv = TextView(requireContext()).apply {
                setText(labelRes)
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
            val bmp = if (asset.kind == ClipKind.AUDIO) null else MediaLibrary.thumbnail(asset, 1000, 128)
            val iv = ImageButton(requireContext()).apply {
                if (bmp != null) setImageBitmap(bmp) else setImageResource(R.drawable.ic_movie)
                setColorFilter(if (bmp == null) Color.WHITE else Color.TRANSPARENT)
                scaleType = android.widget.ImageView.ScaleType.CENTER_CROP
                setOnClickListener { addAssetToTimeline(asset) }
                layoutParams = FrameLayout.LayoutParams(dp(64), dp(64))
            }
            frame.addView(iv)
            strip.addView(frame)
        }
    }

    // ---------- mídia ----------
    private fun pickMedia() {
        mediaPicker.launch(arrayOf("video/*", "audio/*", "image/*"))
    }

    private fun importUri(uri: Uri) {
        val p = project ?: return
        val asset = MediaLibrary.import(requireContext(), p, uri)
        if (asset == null) toast("Formato não suportado") else {
            addAssetToTimeline(asset)
            buildMediaStrip()
        }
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
        val text = requireContext().contentResolver.openInputStream(uri)?.bufferedReader()?.readText()
        if (text.isNullOrBlank()) return
        val cues = SubtitleParser.parse(text)
        if (cues.isEmpty()) { toast("Nenhuma legenda encontrada no arquivo"); return }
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
        b.timecode.text = Timecode.mmssMs(ms)
        b.timeline.playheadMs = ms
        b.overlayLayer.project = project
        b.overlayLayer.playheadMs = ms
        b.overlayLayer.invalidate()
        preview?.applySpeedAt(ms)
    }

    private fun splitSelected() {
        val c = selectedClip ?: return toast("Selecione um clipe")
        val p = project ?: return
        if (playheadMs <= c.startMs + 200 || playheadMs >= c.endMs - 200) return toast("Posicione o playhead dentro do clipe")
        val left = c.durationMs - (c.endMs - playheadMs)
        val right = c.copy(
            id = newId(),
            startMs = playheadMs,
            durationMs = c.endMs - playheadMs,
            sourceInMs = c.sourceInMs + left,
            text = c.text, speedCurve = c.speedCurve.map { it.copy() }
        )
        c.durationMs = left
        if (c.sourceOutMs > 0) c.sourceOutMs = c.sourceInMs + left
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
        project?.let { ProjectStore.save(it) }
        b.timeline.invalidate()
        b.overlayLayer.project = project
    }

    private fun newId() = "c" + UUID.randomUUID().toString().take(8)
    private fun toast(msg: String) = Toast.makeText(requireContext(), msg, Toast.LENGTH_SHORT).show()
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

    private fun currentFrameBitmap(c: Clip): Bitmap? {
        val p = project ?: return null
        val asset = p.findAsset(c.assetId) ?: return null
        val mmr = MediaMetadataRetriever()
        return try {
            mmr.setDataSource(asset.path)
            MediaLibrary.scaleDown(mmr.getFrameAtTime((c.sourceInMs + 1000) * 1000, MediaMetadataRetriever.OPTION_CLOSEST_SYNC), 320)
        } catch (e: Exception) { null } finally { runCatching { mmr.release() } }
    }

    /** aplica o filtro num bitmap — a DEMONSTRAÇÃO (mesma matemática do export). */
    private fun applyFxToBitmap(src: Bitmap, effectId: String): Bitmap {
        val out = src.copy(Bitmap.Config.ARGB_8888, true)
        val canvas = Canvas(out)
        val paint = Paint()
        val cm = when (effectId) {
            "warm" -> colorMatrix(floatArrayOf(1.12f, 0f, 0f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 0f, 0f, 0.88f, 0f, 0f, 0f, 0f, 0f, 1f, 0f))
            "cool" -> colorMatrix(floatArrayOf(0.88f, 0f, 0f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 0f, 0f, 1.12f, 0f, 0f, 0f, 0f, 0f, 1f, 0f))
            "noir", "sepia" -> colorMatrix(floatArrayOf(0.299f, 0.587f, 0.114f, 0f, 0f, 0.299f, 0.587f, 0.114f, 0f, 0f, 0.299f, 0.587f, 0.114f, 0f, 0f, 0f, 0f, 0f, 1f, 0f))
            "invert" -> colorMatrix(floatArrayOf(-1f, 0f, 0f, 0f, 255f, 0f, -1f, 0f, 0f, 255f, 0f, 0f, -1f, 0f, 255f, 0f, 0f, 0f, 1f, 0f))
            "drama" -> colorMatrix(floatArrayOf(1.35f, 0f, 0f, 0f, -69f, 0f, 1.35f, 0f, 0f, -69f, 0f, 0f, 1.35f, 0f, -69f, 0f, 0f, 0f, 1f, 0f))
            else -> null
        }
        cm?.let {
            paint.colorFilter = android.graphics.ColorMatrixColorFilter(it)
            canvas.drawBitmap(out, 0f, 0f, paint)
        }
        return out
    }

    private fun colorMatrix(v: FloatArray) = android.graphics.ColorMatrix(v)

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
        ll.addView(btnRecord); ll.addView(status)

        val fxNames = listOf(
            getString(R.string.voice_effect_none), getString(R.string.voice_effect_bass),
            getString(R.string.voice_effect_treble), getString(R.string.voice_effect_robot),
            getString(R.string.voice_effect_radio)
        )
        val fxs = listOf(VoiceFx.NONE, VoiceFx.BASS, VoiceFx.TREBLE, VoiceFx.ROBOT, VoiceFx.RADIO)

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
                runCatching { recorder?.stop(); recorder?.release() }
                recorder = null
                val f = recordingFile ?: return@setPositiveButton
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
                    val asset = p.findAsset(c.assetId) ?: return@Thread
                    val frames = sampleFrames(asset.path, c.sourceInMs, c.sourceOutMs, 12)
                    val result = ObjectTracker.track(frames, cx - w / 2, cy - h / 2, w, h) { done, total ->
                        main.post { status.text = "$done/$total" }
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
                    val asset = p.findAsset(c.assetId) ?: return@Thread
                    val pts = Stabilizer.analyze(asset.path, c.sourceOutMs - c.sourceInMs, 250) { d, t ->
                        main.post { status.text = "${getString(R.string.stab_progress)} $d/$t" }
                    }
                    stabPoints[c.id] = pts
                    c.stabilized = true
                    main.post { save(); toast(getString(R.string.stab_done)) }
                }.start()
            }
            .show()
    }

    /** Export. */
    private fun askExport() {
        val ctx = requireContext()
        val heights = intArrayOf(2160, 1440, 1080, 720, 480)
        val labels = arrayOf("4K (2160p)", "2K (1440p)", "1080p", "720p", "480p")
        AlertDialog.Builder(ctx, com.google.android.material.R.style.ThemeOverlay_Material3_Dialog_Alert)
            .setTitle(R.string.export_title)
            .setItems(labels) { _, w ->
                val p = project ?: return@setItems
                if (Build.VERSION.SDK_INT >= 33 &&
                    ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    pendingExportHeight = heights[w]
                    notifPermission.launch(android.Manifest.permission.POST_NOTIFICATIONS)
                } else startExport(heights[w])
            }
            .show()
    }

    private var pendingExportHeight: Int = 1080

    private fun startExport(height: Int = pendingExportHeight) {
        val p = project ?: return
        val intent = Intent(requireContext(), ExportService::class.java).apply {
            putExtra(ExportService.EXTRA_PROJECT_ID, p.id)
            putExtra(ExportService.EXTRA_HEIGHT, height)
        }
        ContextCompat.startForegroundService(requireContext(), intent)
        toast(getString(R.string.export_running, 0))
    }

    override fun onDestroyView() {
        super.onDestroyView()
        main.removeCallbacks(tick)
        preview?.release()
        preview = null
        _b = null
    }
}
