package ai.galaxycut.app.editor

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.View
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Linha do tempo multi-faixa (vídeo / overlays / áudio) com régua, playhead,
 * arrastar clipe, alças de trim e zoom por pinça — paridade com o desktop.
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

    private var selectedClipId: String? = null
    private val videoTrackTop get() = rulerH + 8f
    private val rulerH = 46f
    private val trackH = 96f
    private val trackGap = 10f

    // estado de gesto
    private var mode = Mode.NONE
    private var touchClip: Clip? = null
    private var touchStartX = 0f
    private var touchStartY = 0f
    private var origStartMs = 0L
    private var origInMs = 0L
    private var origOutMs = 0L
    private var scrollX = 0f
    private var pinchBaseDist = 0f
    private var pinchBasePxPerMs = 0f

    private enum class Mode { NONE, SCROLL, DRAG_CLIP, TRIM_L, TRIM_R, PINCH }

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
                // toque longo nas bordas = trim já coberto; toque longo no meio = não faz nada
            }
        }
        override fun onScroll(e1: MotionEvent?, e2: MotionEvent, dx: Float, dy: Float): Boolean {
            return false // tratado em onTouchEvent diretamente
        }
    })

    fun selectNone() { selectedClipId = null; invalidate() }
    fun selectedClip(): Clip? = project?.clips?.firstOrNull { it.id == selectedClipId }
    fun select(clipId: String?) { selectedClipId = clipId; invalidate() }

    fun scrollToPlayhead() {
        val w = width.toFloat()
        val target = playheadMs * pxPerMs - w / 2
        scrollX = max(0f, target)
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        val p = project ?: run { canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), bgPaint); return }
        val w = width.toFloat(); val h = height.toFloat()
        canvas.drawRect(0f, 0f, w, h, bgPaint)

        val totalTracks = 3
        val contentH = rulerH + totalTracks * (trackH + trackGap) + 20
        if (height < contentH) { /* permitido: compacta */ }

        // régua
        val durationMs = max(p.durationMs() + 10_000L, msAt(w))
        drawRuler(canvas, durationMs)

        // faixas
        drawTrackBackground(canvas, videoTrackTop)
        drawTrackBackground(canvas, videoTrackTop + trackH + trackGap)
        drawTrackBackground(canvas, videoTrackTop + 2 * (trackH + trackGap))

        for (clip in p.videoClips()) drawVideoClip(canvas, clip)
        for (clip in p.overlayClips()) drawOverlayClip(canvas, clip)
        for (clip in p.audioClips()) drawAudioClip(canvas, clip)

        // playhead
        val px = playheadMs * pxPerMs - scrollX
        if (px >= 0 && px <= w) canvas.drawLine(px, 0f, px, h, playheadPaint)
    }

    private fun drawRuler(canvas: Canvas, durationMs: Long) {
        val w = width.toFloat()
        canvas.drawLine(0f, rulerH, w, rulerH, rulerLinePaint)
        // ticks adaptativos: escolhe passo para ~80px entre rótulos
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
    }

    private fun drawTrackBackground(canvas: Canvas, top: Float) {
        clipPaint.color = 0xFF13151F.toInt()
        canvas.drawRect(0f, top, width.toFloat(), top + trackH, clipPaint)
    }

    private fun drawVideoClip(canvas: Canvas, c: Clip) {
        val asset = project?.findAsset(c.assetId) ?: return
        val x0 = c.startMs * pxPerMs - scrollX
        val x1 = c.endMs * pxPerMs - scrollX
        if (x1 < 0 || x0 > width) return
        clipPaint.color = 0xFF1D2F9E.toInt()
        val rect = RectF(x0, videoTrackTop, x1, videoTrackTop + trackH)
        canvas.drawRect(rect, clipPaint)
        // miniaturas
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
            val dstFit = RectF(tx + offX, videoTrackTop + 24f, tx + offX + drawW, videoTrackTop + 24f + bmpH)
            canvas.save()
            canvas.clipRect(RectF(tx, videoTrackTop + 24f, tx + tw, videoTrackTop + 24f + bmpH))
            canvas.drawBitmap(bmp, null, dstFit, thumbPaint)
            canvas.restore()
        }
        canvas.drawRect(rect, if (selectedClipId == c.id) selectedStroke else clipStrokePaint)
        canvas.drawText(asset.name.take(14), x0 + 10f, videoTrackTop + 20f, textPaint)
        val speedLabel = if (c.speedCurve.isNotEmpty()) "×curva" else if (c.speed != 1f) "×${trimNum(c.speed)}" else ""
        if (speedLabel.isNotEmpty()) canvas.drawText(speedLabel, x1 - 70f, videoTrackTop + 20f, durPaint)
        drawDuration(canvas, c, x0, x1, videoTrackTop + trackH - 6f)
        drawHandles(canvas, rect, c)
    }

    private fun drawOverlayClip(canvas: Canvas, c: Clip) {
        val x0 = c.startMs * pxPerMs - scrollX
        val x1 = c.endMs * pxPerMs - scrollX
        if (x1 < 0 || x0 > width) return
        val top = videoTrackTop + trackH + trackGap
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
        drawHandles(canvas, rect, c)
    }

    private fun drawAudioClip(canvas: Canvas, c: Clip) {
        val x0 = c.startMs * pxPerMs - scrollX
        val x1 = c.endMs * pxPerMs - scrollX
        if (x1 < 0 || x0 > width) return
        val top = videoTrackTop + 2 * (trackH + trackGap)
        clipPaint.color = 0xFF16A34A.toInt()
        val rect = RectF(x0, top + 6f, x1, top + trackH - 6f)
        canvas.drawRect(rect, clipPaint)
        // pseudo-onda
        val wave = Paint().apply { color = 0x66FFFFFF; strokeWidth = 2f }
        var x = max(x0, 0f)
        val seed = c.id.hashCode()
        while (x < min(x1, width.toFloat())) {
            val t = ((x - x0) / pxPerMs).toInt()
            val amp = 14f + 26f * abs(((t * 31 + seed) % 97) / 97f)
            val mid = top + trackH / 2
            canvas.drawLine(x, mid - amp, x, mid + amp, wave)
            x += 7f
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

    // ---------- gesto ----------
    override fun onTouchEvent(e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_POINTER_DOWN -> {
                if (e.pointerCount == 2) {
                    mode = Mode.PINCH
                    pinchBaseDist = dist(e)
                    pinchBasePxPerMs = pxPerMs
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
                mode = Mode.NONE
                touchClip = null
            }
        }
        if (mode == Mode.PINCH && e.pointerCount == 2) {
            val d = dist(e)
            if (pinchBaseDist > 0) {
                pxPerMs = (pinchBasePxPerMs * d / pinchBaseDist).coerceIn(minPxPerMs, maxPxPerMs)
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
                        c.startMs = max(0L, origStartMs + dxMs)
                        invalidate()
                    }
                    Mode.TRIM_L -> {
                        val c = touchClip ?: return true
                        if (c.kind == ClipKind.TEXT || c.kind == ClipKind.SUBTITLE || c.kind == ClipKind.STICKER) {
                            val newStart = (origStartMs + dxMs).coerceIn(0L, origStartMs + c.durationMs - 200)
                            c.durationMs = origStartMs + c.durationMs - newStart
                            c.startMs = newStart
                        } else {
                            val asset = project?.findAsset(c.assetId)
                            val maxIn = asset?.durationMs ?: return true
                            val newIn = (origInMs + dxMs).coerceIn(0L, origOutMs - 200)
                            if (newIn != c.sourceInMs) {
                                c.sourceInMs = newIn
                                c.durationMs = max(200L, c.sourceOutMs - newIn)
                                c.startMs = origStartMs
                            }
                            @Suppress("UNUSED_EXPRESSION") maxIn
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
                            val newOut = (origOutMs + dxMs).coerceIn(origInMs + 200, maxOut)
                            if (newOut != c.sourceOutMs) {
                                c.sourceOutMs = newOut
                                c.durationMs = max(200L, newOut - c.sourceInMs)
                            }
                        }
                        invalidate()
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
        val top = when (c.kind) {
            ClipKind.VIDEO, ClipKind.IMAGE -> videoTrackTop
            ClipKind.AUDIO -> videoTrackTop + 2 * (trackH + trackGap)
            else -> videoTrackTop + trackH + trackGap
        }
        return RectF(x0, top, x1, top + trackH)
    }

    private fun clipAt(x: Float, y: Float): Clip? {
        val p = project ?: return null
        val all = p.videoClips() + p.overlayClips() + p.audioClips()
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
