package ai.galaxycut.app.editor

import ai.galaxycut.app.export.AudioPipeline
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.os.Build
import android.util.AttributeSet
import android.view.GestureDetector
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * v1.7.0 — linha do tempo multicamadas ILIMITADA (vídeo, PIP, overlays,
 * áudio — uma lane por zIndex) com:
 * - pinch-to-zoom fluido com ponto de foco
 * - edição magnética: auto-snapping a bordas de clipes, playhead e batidas,
 *   com feedback tátil (HapticFeedbackConstants)
 * - toque longo + arrastar vertical = reordenar camada (lane) com haptics
 * - ondas de áudio reais (decodificadas em background, cache)
 * - marcadores de batida (project.beats) e diamantes de keyframe
 */
class TimelineView @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null
) : View(context, attrs) {

    interface Listener {
        fun onSeek(ms: Long)
        fun onClipSelected(clip: Clip?)
        fun onClipMoved(clip: Clip, newStartMs: Long)
        fun onClipTrimmed(clip: Clip, newSourceInMs: Long, newSourceOutMs: Long, newDurationMs: Long)
        fun onTimelineChanged()
        fun thumbFor(assetId: String, atMs: Long): Bitmap?
    }

    var listener: Listener? = null
    var project: Project? = null
    var playheadMs: Long = 0L
        set(value) { field = value; invalidate() }

    // zoom: pixels por milissegundo
    var pxPerMs = 0.12f
    private val minPxPerMs = 0.02f
    private val maxPxPerMs = 0.6f

    private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF0D0E14.toInt() }
    private val rulerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF8A8F99.toInt(); textSize = 22f }
    private val rulerLinePaint = Paint().apply { color = 0xFF2A2E42.toInt(); strokeWidth = 1f }
    private val playheadPaint = Paint().apply { color = 0xFFE5484D.toInt(); strokeWidth = 4f }
    private val clipPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val clipStrokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFF4D6BFE.toInt(); style = Paint.Style.STROKE; strokeWidth = 4f
    }
    private val selectedStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFFFFC53D.toInt(); style = Paint.Style.STROKE; strokeWidth = 6f
    }
    private val handlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFFFC53D.toInt() }
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 26f }
    private val thumbPaint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val durPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xCCFFFFFF.toInt(); textSize = 20f }
    private val snapPaint = Paint().apply { color = 0xFFFFC53D.toInt(); strokeWidth = 2f }
    private val beatPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF4D6BFE.toInt() }
    private val kfPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF22D3EE.toInt() }
    private val lanePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x668A8F99.toInt(); textSize = 18f }

    private var selectedClipId: String? = null
    private val rulerH = 46f
    private val trackH = 84f
    private val trackGap = 8f

    // estado de gesto
    private var mode = Mode.NONE
    private var touchClip: Clip? = null
    private var touchStartX = 0f
    private var touchStartY = 0f
    private var origStartMs = 0L
    private var origInMs = 0L
    private var origOutMs = 0L
    private var origLane = 0
    private var scrollX = 0f
    private var pinchBaseDist = 0f
    private var pinchBasePxPerMs = 0f
    private var pinchFocusMs = 0f
    private var snapLineMs = -1L   // linha de snap visível (-1 = nenhuma)
    private var snapped = false

    private enum class Mode { NONE, SCROLL, DRAG_CLIP, TRIM_L, TRIM_R, PINCH, LANE_MOVE }

    private val gesture = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
        override fun onDown(e: MotionEvent): Boolean = true
        override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
            val t = tapTime(e.x)
            val clip = clipAt(e.x, e.y)
            selectedClipId = clip?.id
            listener?.onClipSelected(clip)
            if (clip == null) listener?.onSeek(t)
            invalidate()
            return true
        }
        override fun onLongPress(e: MotionEvent) {
            val clip = clipAt(e.x, e.y)
            if (clip != null && selectedClipId == clip.id) {
                mode = Mode.LANE_MOVE
                origLane = clip.zIndex
                haptic()
            }
        }
        override fun onScroll(e1: MotionEvent?, e2: MotionEvent, dx: Float, dy: Float): Boolean = false
    })

    fun selectNone() { selectedClipId = null; invalidate() }
    fun selectedClip(): Clip? = project?.clips?.firstOrNull { it.id == selectedClipId }
    fun select(clipId: String?) { selectedClipId = clipId; invalidate() }

    private fun haptic() {
        try {
            if (Build.VERSION.SDK_INT >= 28) performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
            else performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
        } catch (e: Exception) { }
    }

    fun scrollToPlayhead() {
        val w = width.toFloat()
        val target = playheadMs * pxPerMs - w / 2
        scrollX = max(0f, target)
        invalidate()
    }

    // ---------- lanes dinâmicas (camadas ilimitadas) ----------

    private fun laneOf(c: Clip): Int = when (c.kind) {
        ClipKind.VIDEO, ClipKind.IMAGE -> c.zIndex.coerceAtLeast(0)
        ClipKind.AUDIO -> c.zIndex.coerceAtLeast(0)
        else -> c.zIndex.coerceAtLeast(0)
    }

    private fun laneCount(): Int {
        val p = project ?: return 3
        var maxLane = 2
        for (c in p.clips) maxLane = maxOf(maxLane, laneOf(c))
        return (maxLane + 1).coerceIn(3, 12)
    }

    private fun laneTop(lane: Int): Float = rulerH + 6f + lane * (trackH + trackGap)

    private fun laneLabel(lane: Int, p: Project): String {
        // primeiro clipe da lane define o rótulo
        val clip = p.clips.firstOrNull { laneOf(it) == lane }
        return when (clip?.kind) {
            ClipKind.VIDEO, ClipKind.IMAGE -> if (lane == 0) "Vídeo" else "PIP ${lane}"
            ClipKind.AUDIO -> "Áudio ${lane + 1}"
            ClipKind.TEXT, ClipKind.SUBTITLE -> "Texto"
            ClipKind.STICKER -> "Sticker"
            null -> "Lane ${lane + 1}"
        }
    }

    override fun onDraw(canvas: Canvas) {
        val p = project ?: run { canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), bgPaint); return }
        val w = width.toFloat(); val h = height.toFloat()
        canvas.drawRect(0f, 0f, w, h, bgPaint)

        val lanes = laneCount()
        val durationMs = max(p.durationMs() + 10_000L, msAt(w))
        drawRuler(canvas, durationMs, p)

        // fundos das lanes + rótulos
        for (l in 0 until lanes) {
            drawTrackBackground(canvas, laneTop(l))
            canvas.drawText(laneLabel(l, p), 8f, laneTop(l) - 2f, lanePaint)
        }

        // clipes agrupados por lane
        val sorted = p.clips.sortedBy { it.zIndex }
        for (clip in sorted) {
            when (clip.kind) {
                ClipKind.VIDEO, ClipKind.IMAGE -> drawVideoClip(canvas, clip)
                ClipKind.AUDIO -> drawAudioClip(canvas, clip)
                else -> drawOverlayClip(canvas, clip)
            }
        }

        // linha de snap visível
        if (snapLineMs >= 0) {
            val sx = snapLineMs * pxPerMs - scrollX
            canvas.drawLine(sx, 0f, sx, h, snapPaint)
        }

        // playhead
        val px = playheadMs * pxPerMs - scrollX
        if (px >= 0 && px <= w) canvas.drawLine(px, 0f, px, h, playheadPaint)
    }

    private fun drawRuler(canvas: Canvas, durationMs: Long, p: Project) {
        val w = width.toFloat()
        canvas.drawLine(0f, rulerH, w, rulerH, rulerLinePaint)
        val candidates = longArrayOf(500, 1000, 2000, 5000, 10000, 30000, 60000, 120000, 300000)
        val stepMs = candidates.firstOrNull { it * pxPerMs > 80f } ?: candidates.last()
        var t = (scrollX / pxPerMs).toLong() / stepMs * stepMs
        while (t <= durationMs) {
            val x = t * pxPerMs - scrollX
            if (x >= 0) {
                canvas.drawLine(x, 0f, x, rulerH * 0.4f, rulerLinePaint)
                canvas.drawText(ai.galaxycut.app.util.Timecode.mmss(t), x + 6f, rulerH * 0.85f, rulerPaint)
            }
            t += stepMs
        }
        // marcadores de batida (v1.7.0)
        for (b in p.beats) {
            val x = b * pxPerMs - scrollX
            if (x < -8 || x > w + 8) continue
            val path = android.graphics.Path()
            path.moveTo(x - 8f, 0f); path.lineTo(x + 8f, 0f); path.lineTo(x, 14f); path.close()
            canvas.drawPath(path, beatPaint)
        }
    }

    private fun drawTrackBackground(canvas: Canvas, top: Float) {
        clipPaint.color = 0xFF13151F.toInt()
        canvas.drawRect(0f, top, width.toFloat(), top + trackH, clipPaint)
    }

    private fun drawKeyframeDiamonds(canvas: Canvas, c: Clip, x0: Float, top: Float) {
        for (k in c.keyframes) {
            val kx = x0 + k.tMs * pxPerMs
            val ky = top + trackH - 12f
            val s = 8f
            val path = android.graphics.Path()
            path.moveTo(kx, ky - s); path.lineTo(kx + s, ky); path.lineTo(kx, ky + s); path.lineTo(kx - s, ky); path.close()
            canvas.drawPath(path, kfPaint)
        }
    }

    private fun drawVideoClip(canvas: Canvas, c: Clip) {
        val asset = project?.findAsset(c.assetId) ?: return
        val top = laneTop(laneOf(c))
        val x0 = c.startMs * pxPerMs - scrollX
        val x1 = c.endMs * pxPerMs - scrollX
        if (x1 < 0 || x0 > width) return
        clipPaint.color = 0xFF1D2F9E.toInt()
        val rect = RectF(x0, top, x1, top + trackH)
        canvas.drawRect(rect, clipPaint)
        val assetDur = (asset.durationMs).coerceAtLeast(1)
        val spanMs = c.sourceOutMs - c.sourceInMs
        val thumbs = 4
        for (i in 0 until thumbs) {
            val srcT = c.sourceInMs + spanMs * i / thumbs
            val bmp = listener?.thumbFor(asset.id, srcT) ?: continue
            val tw = (x1 - x0) / thumbs
            val tx = x0 + i * tw
            if (tx + tw < 0 || tx > width) continue
            val bmpH = trackH - 30f
            val drawW = bmp.width * (bmpH / bmp.height.toFloat())
            val offX = (tw - drawW) / 2f
            val dstFit = RectF(tx + offX, top + 24f, tx + offX + drawW, top + 24f + bmpH)
            canvas.save()
            canvas.clipRect(RectF(tx, top + 24f, tx + tw, top + 24f + bmpH))
            canvas.drawBitmap(bmp, null, dstFit, thumbPaint)
            canvas.restore()
        }
        canvas.drawRect(rect, if (selectedClipId == c.id) selectedStroke else clipStrokePaint)
        val badges = StringBuilder(asset.name.take(12))
        if (c.zIndex > 0) badges.append(" ·PIP")
        if (c.reverse) badges.append(" ·REV")
        if (c.cutout) badges.append(" ·IA")
        canvas.drawText(badges.toString(), x0 + 10f, top + 20f, textPaint)
        val speedLabel = if (c.speedCurve.isNotEmpty()) "×curva" else if (c.speed != 1f) "×${trimNum(c.speed)}" else ""
        if (speedLabel.isNotEmpty()) canvas.drawText(speedLabel, x1 - 70f, top + 20f, durPaint)
        drawDuration(canvas, c, x0, x1, top + trackH - 26f)
        drawKeyframeDiamonds(canvas, c, x0, top)
        drawHandles(canvas, rect, c)
    }

    private fun drawOverlayClip(canvas: Canvas, c: Clip) {
        val top = laneTop(laneOf(c))
        val x0 = c.startMs * pxPerMs - scrollX
        val x1 = c.endMs * pxPerMs - scrollX
        if (x1 < 0 || x0 > width) return
        clipPaint.color = when (c.kind) {
            ClipKind.TEXT, ClipKind.SUBTITLE -> 0xFF4D6BFE.toInt()
            else -> 0xFF7C3AED.toInt()
        }
        val rect = RectF(x0, top + 6f, x1, top + trackH - 6f)
        canvas.drawRect(rect, clipPaint)
        canvas.drawRect(rect, if (selectedClipId == c.id) selectedStroke else clipStrokePaint)
        val label = if (c.kind == ClipKind.STICKER) "🏷 sticker" else c.text.ifEmpty { "legenda" }
        canvas.drawText(label.take(18), x0 + 10f, top + 34f, textPaint)
        if (c.trackPathId != null) canvas.drawText("tracked", x0 + 10f, top + 60f, durPaint)
        drawKeyframeDiamonds(canvas, c, x0, top)
        drawHandles(canvas, rect, c)
    }

    // ondas de áudio reais em cache (decodificadas em background)
    private val waveCache = HashMap<String, FloatArray>()
    private val wavePending = HashSet<String>()

    private fun waveformFor(c: Clip, assetPath: String?): FloatArray? {
        if (assetPath == null) return null
        val key = "${c.id}:${c.sourceInMs}:${c.sourceOutMs}"
        waveCache[key]?.let { return it }
        if (wavePending.size > 3 || wavePending.contains(key)) return null
        wavePending.add(key)
        Thread {
            val amp = runCatching {
                val pcm = AudioPipeline.decodePcm(assetPath, c.sourceInMs, c.sourceOutMs) ?: return@runCatching null
                val frames = pcm.samples.size / 2
                if (frames == 0) return@runCatching null
                val buckets = 400
                val out = FloatArray(buckets)
                val per = frames / buckets.coerceAtLeast(1)
                for (b in 0 until buckets) {
                    var peak = 0f
                    var i = b * per
                    val end = min(frames, (b + 1) * per)
                    while (i < end) {
                        val v = kotlin.math.abs(pcm.samples[i * 2])
                        if (v > peak) peak = v
                        i += 16 // amostragem leve
                    }
                    out[b] = peak
                }
                out
            }.getOrNull()
            if (amp != null) {
                if (waveCache.size > 24) waveCache.clear()
                waveCache[key] = amp
            }
            wavePending.remove(key)
            post { invalidate() }
        }.start()
        return null
    }

    private fun drawAudioClip(canvas: Canvas, c: Clip) {
        val top = laneTop(laneOf(c))
        val x0 = c.startMs * pxPerMs - scrollX
        val x1 = c.endMs * pxPerMs - scrollX
        if (x1 < 0 || x0 > width) return
        clipPaint.color = 0xFF16A34A.toInt()
        val rect = RectF(x0, top + 6f, x1, top + trackH - 6f)
        canvas.drawRect(rect, clipPaint)
        // onda real (fallback: pseudo-onda)
        val wave = waveformFor(c, project?.findAsset(c.assetId)?.path)
        val wavePaint = Paint().apply { color = 0xAAFFFFFF.toInt(); strokeWidth = 3f }
        val mid = top + trackH / 2
        if (wave != null) {
            val span = (c.sourceOutMs - c.sourceInMs).coerceAtLeast(1)
            var x = max(x0, 0f)
            while (x <= min(x1, width.toFloat())) {
                val tMs = ((x - x0) / pxPerMs).toLong()
                val frac = tMs.toFloat() / span
                val idx = (frac * (wave.size - 1)).toInt().coerceIn(0, wave.size - 1)
                val amp = 8f + wave[idx] * (trackH / 2f - 10f)
                canvas.drawLine(x, mid - amp, x, mid + amp, wavePaint)
                x += 5f
            }
        } else {
            val seed = c.id.hashCode()
            var x = max(x0, 0f)
            while (x < min(x1, width.toFloat())) {
                val t = ((x - x0) / pxPerMs).toInt()
                val amp = 14f + 26f * abs(((t * 31 + seed) % 97) / 97f)
                canvas.drawLine(x, mid - amp, x, mid + amp, wavePaint)
                x += 7f
            }
        }
        canvas.drawRect(rect, if (selectedClipId == c.id) selectedStroke else clipStrokePaint)
        val fx = if (c.voiceFx != VoiceFx.NONE) " · ${c.voiceFx.name.lowercase()}" else ""
        canvas.drawText((project?.findAsset(c.assetId)?.name?.take(12) ?: "áudio") + fx, x0 + 10f, top + 30f, textPaint)
        drawHandles(canvas, rect, c)
    }

    private fun drawDuration(canvas: Canvas, c: Clip, x0: Float, x1: Float, y: Float) {
        canvas.drawText(ai.galaxycut.app.util.Timecode.mmss(c.durationMs), x0 + 10f, y, durPaint)
    }

    private fun drawHandles(canvas: Canvas, rect: RectF, c: Clip) {
        if (selectedClipId != c.id) return
        canvas.drawRect(rect.left - 2f, rect.top, rect.left + 10f, rect.bottom, handlePaint)
        canvas.drawRect(rect.right - 10f, rect.top, rect.right + 2f, rect.bottom, handlePaint)
    }

    // ---------- snapping magnético (v1.7.0) ----------

    /** candidatos de snap: bordas de clipes, playhead, batidas, 0 */
    private fun snapTargets(p: Project): LongArray {
        val t = mutableListOf<Long>(0L, playheadMs)
        t.addAll(p.beats)
        for (c in p.clips) { t.add(c.startMs); t.add(c.endMs) }
        return t.toLongArray()
    }

    private fun snap(tMs: Long): Long {
        val p = project ?: return tMs
        val thresholdPx = 14f
        val thresholdMs = (thresholdPx / pxPerMs).toLong().coerceAtLeast(30)
        var best = tMs; var bestD = Long.MAX_VALUE
        for (t in snapTargets(p)) {
            val d = abs(t - tMs)
            if (d < thresholdMs && d < bestD) { bestD = d; best = t }
        }
        val wasSnapped = snapped
        snapped = best != tMs
        if (snapped && !wasSnapped) haptic()
        snapLineMs = if (snapped) best else -1L
        return best
    }

    // ---------- gesto ----------
    override fun onTouchEvent(e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_POINTER_DOWN -> {
                if (e.pointerCount == 2) {
                    mode = Mode.PINCH
                    pinchBaseDist = dist(e)
                    pinchBasePxPerMs = pxPerMs
                    pinchFocusMs = (min(e.getX(0), e.getX(1)) + scrollX) / pxPerMs + abs(e.getX(0) - e.getX(1)) / 2f / pxPerMs
                    pinchFocusMs = ((e.getX(0) + e.getX(1)) / 2f + scrollX) / pxPerMs
                }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                if (mode == Mode.DRAG_CLIP) {
                    touchClip?.let { c ->
                        listener?.onClipMoved(c, c.startMs)
                        listener?.onTimelineChanged()
                    }
                }
                if (mode == Mode.TRIM_L || mode == Mode.TRIM_R) {
                    touchClip?.let { c -> listener?.onClipTrimmed(c, c.sourceInMs, c.sourceOutMs, c.durationMs) }
                }
                if (mode == Mode.LANE_MOVE) {
                    touchClip?.let { c ->
                        if (c.zIndex != origLane) {
                            listener?.onTimelineChanged()
                            haptic()
                        }
                    }
                }
                mode = Mode.NONE
                touchClip = null
                snapLineMs = -1L
                snapped = false
                invalidate()
            }
        }
        if (mode == Mode.PINCH && e.pointerCount == 2) {
            val d = dist(e)
            if (pinchBaseDist > 0) {
                val newPpm = (pinchBasePxPerMs * d / pinchBaseDist).coerceIn(minPxPerMs, maxPxPerMs)
                // mantém o ponto de foco fixo (zoom centrado na pinça)
                val focusPx = pinchFocusMs * pxPerMs - scrollX
                pxPerMs = newPpm
                scrollX = max(0f, pinchFocusMs * pxPerMs - focusPx)
                invalidate()
            }
            return true
        }
        if (mode == Mode.PINCH && e.pointerCount < 2) { mode = Mode.NONE; return true }

        when (e.action) {
            MotionEvent.ACTION_DOWN -> {
                touchStartX = e.x; touchStartY = e.y
                val clip = clipAt(e.x, e.y)
                touchClip = clip
                mode = when {
                    clip == null -> Mode.SCROLL
                    nearLeftHandle(e.x, e.y, clip) -> Mode.TRIM_L
                    nearRightHandle(e.x, e.y, clip) -> Mode.TRIM_R
                    else -> Mode.DRAG_CLIP
                }
                if (clip != null) { selectedClipId = clip.id; listener?.onClipSelected(clip); invalidate() }
                if (mode != Mode.SCROLL) {
                    origStartMs = clip?.startMs ?: 0
                    origInMs = clip?.sourceInMs ?: 0
                    origOutMs = clip?.sourceOutMs ?: 0
                    origLane = clip?.zIndex ?: 0
                    parent?.requestDisallowInterceptTouchEvent(true)
                }
            }
            MotionEvent.ACTION_MOVE -> {
                val dxMs = ((e.x - touchStartX) / pxPerMs).toLong()
                when (mode) {
                    Mode.SCROLL -> {
                        scrollX = max(0f, scrollX - (e.x - touchStartX))
                        touchStartX = e.x
                        invalidate()
                    }
                    Mode.DRAG_CLIP -> {
                        val c = touchClip ?: return true
                        c.startMs = snap(max(0L, origStartMs + dxMs))
                        invalidate()
                    }
                    Mode.TRIM_L -> {
                        val c = touchClip ?: return true
                        if (c.kind == ClipKind.TEXT || c.kind == ClipKind.SUBTITLE || c.kind == ClipKind.STICKER) {
                            val newStart = snap((origStartMs + dxMs).coerceIn(0L, origStartMs + c.durationMs - 200))
                            c.durationMs = origStartMs + c.durationMs - newStart
                            c.startMs = newStart
                        } else {
                            val asset = project?.findAsset(c.assetId)
                            val maxIn = asset?.durationMs ?: return true
                            val newIn = snap((origInMs + dxMs).coerceIn(0L, origOutMs - 200))
                            if (newIn != c.sourceInMs) {
                                c.sourceInMs = newIn
                                c.durationMs = max(200L, c.sourceOutMs - newIn)
                                c.startMs = origStartMs
                            }
                        }
                        invalidate()
                    }
                    Mode.TRIM_R -> {
                        val c = touchClip ?: return true
                        if (c.kind == ClipKind.TEXT || c.kind == ClipKind.SUBTITLE || c.kind == ClipKind.STICKER) {
                            c.durationMs = max(200L, c.durationMs + dxMs)
                            touchStartX = e.x
                        } else {
                            val asset = project?.findAsset(c.assetId)
                            val maxOut = asset?.durationMs ?: return true
                            val newOut = snap((origOutMs + dxMs).coerceIn(origInMs + 200, maxOut))
                            if (newOut != c.sourceOutMs) {
                                c.sourceOutMs = newOut
                                c.durationMs = max(200L, newOut - c.sourceInMs)
                            }
                        }
                        invalidate()
                    }
                    Mode.LANE_MOVE -> {
                        val c = touchClip ?: return true
                        val dy = e.y - touchStartY
                        val laneShift = (dy / (trackH + trackGap)).toInt()
                        val newLane = (origLane + laneShift).coerceIn(0, 11)
                        if (newLane != c.zIndex) {
                            c.zIndex = newLane
                            haptic()
                            invalidate()
                        }
                    }
                    else -> {}
                }
            }
        }
        return true
    }

    private fun dist(e: MotionEvent): Float {
        val dx = e.getX(0) - e.getX(1)
        val dy = e.getY(0) - e.getY(1)
        return kotlin.math.sqrt(dx * dx + dy * dy)
    }

    private fun nearLeftHandle(x: Float, y: Float, c: Clip): Boolean {
        val r = clipRect(c) ?: return false
        return selectedClipId == c.id && abs(x - r.left) < 34f && y > r.top - 20 && y < r.bottom + 20
    }

    private fun nearRightHandle(x: Float, y: Float, c: Clip): Boolean {
        val r = clipRect(c) ?: return false
        return selectedClipId == c.id && abs(x - r.right) < 34f && y > r.top - 20 && y < r.bottom + 20
    }

    private fun clipRect(c: Clip): RectF? {
        val x0 = c.startMs * pxPerMs - scrollX
        val x1 = c.endMs * pxPerMs - scrollX
        val top = laneTop(laneOf(c))
        return RectF(x0, top, x1, top + trackH)
    }

    private fun clipAt(x: Float, y: Float): Clip? {
        val p = project ?: return null
        val all = p.clips
        for (c in all.sortedByDescending { it.zIndex }) {
            val r = clipRect(c) ?: continue
            if (x >= r.left - 6 && x <= r.right + 6 && y >= r.top && y <= r.bottom) return c
        }
        return null
    }

    private fun tapTime(x: Float): Long = ((x + scrollX) / pxPerMs).toLong()

    fun msAt(px: Float): Long = ((px + scrollX) / pxPerMs).toLong()

    private fun trimNum(f: Float): String =
        if (f == f.toLong().toFloat()) f.toLong().toString() else String.format("%.2f", f)
}
