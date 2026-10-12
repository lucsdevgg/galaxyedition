package ai.galaxycut.app.export

import ai.galaxycut.app.editor.Clip
import ai.galaxycut.app.editor.SpeedPoint
import ai.galaxycut.app.track.StabPoint
import android.graphics.Bitmap
import android.graphics.Matrix
import android.graphics.drawable.BitmapDrawable
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.util.Size
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.Brightness
import androidx.media3.effect.Contrast
import androidx.media3.effect.GlEffect
import androidx.media3.effect.HslAdjustment
import androidx.media3.effect.MatrixTransformation
import androidx.media3.effect.OverlaySettings
import androidx.media3.effect.RgbMatrix
import androidx.media3.effect.TextureOverlay
import kotlin.math.max
import kotlin.math.min

/**
 * Catálogo de efeitos visuais (feature 5) + construtores do pipeline de export.
 */
data class VideoFx(
    val id: String,
    val name: String,
    val build: () -> List<androidx.media3.effect.GlEffect>
)

object EffectCatalog {
    val ALL: List<VideoFx> = listOf(
        VideoFx("none", "Original") { emptyList() },
        VideoFx("warm", "Quente") { listOf(rgb(r = 1.12f, b = 0.88f)) },
        VideoFx("cool", "Frio") { listOf(rgb(r = 0.88f, b = 1.12f)) },
        VideoFx("noir", "Preto e branco") { listOf(grayscale()) },
        VideoFx("sepia", "Sépia") { listOf(grayscale(), sepia()) },
        VideoFx("vivid", "Vívido") { listOf(HslAdjustment.Builder().adjustSaturation(0.6f).build()) },
        VideoFx("fade", "Desbotado") { listOf(Brightness(1.08f), Contrast(0.82f)) },
        VideoFx("drama", "Drama") { listOf(Contrast(1.35f), rgb(1.04f, 1.0f, 1.04f)) },
        VideoFx("invert", "Negativo") { listOf(invert()) },
        VideoFx("dreamy", "Sonhador") { listOf(HslAdjustment.Builder().adjustSaturation(-0.25f).adjustLightness(0.08f).build(), rgb(1.03f, 1.0f, 1.06f)) }
    )

    fun byId(id: String?): VideoFx? = ALL.firstOrNull { it.id == id }

    private fun rgb(r: Float = 1f, g: Float = 1f, b: Float = 1f): androidx.media3.effect.GlEffect {
        val m = floatArrayOf(r,0f,0f,0f, 0f,g,0f,0f, 0f,0f,b,0f, 0f,0f,0f,1f)
        return object : RgbMatrix {
            override fun getMatrix(processingSpace: Long, isHdr: Boolean): FloatArray = m
            override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = false
        }
    }

    private fun grayscale(): androidx.media3.effect.GlEffect {
        val m = floatArrayOf(
            0.299f,0.587f,0.114f,0f,
            0.299f,0.587f,0.114f,0f,
            0.299f,0.587f,0.114f,0f,
            0f,0f,0f,1f
        )
        return object : RgbMatrix {
            override fun getMatrix(processingSpace: Long, isHdr: Boolean): FloatArray = m
            override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = false
        }
    }

    private fun sepia(): androidx.media3.effect.GlEffect {
        val m = floatArrayOf(
            0.393f,0.769f,0.189f,0f,
            0.349f,0.686f,0.168f,0f,
            0.272f,0.534f,0.131f,0f,
            0f,0f,0f,1f
        )
        return object : RgbMatrix {
            override fun getMatrix(processingSpace: Long, isHdr: Boolean): FloatArray = m
            override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = false
        }
    }

    private fun invert(): androidx.media3.effect.GlEffect {
        val m = floatArrayOf(
            -1f,0f,0f,0f, 0f,-1f,0f,0f, 0f,0f,-1f,0f, 1f,1f,1f,1f
        )
        return object : RgbMatrix {
            override fun getMatrix(processingSpace: Long, isHdr: Boolean): FloatArray = m
            override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = false
        }
    }
}

/** SpeedProvider a partir da curva de pontos (feature 8), tempos em µs relativos ao clipe. */
class CurveSpeedProvider(curve: List<SpeedPoint>, fallback: Float) : SpeedProvider {
    private val pts = curve.sortedBy { it.timeMs }.map { Triple(it.timeMs * 1000, it.speed, 0L) }
    private val def = fallback
    override fun getSpeed(positionUs: Long): Float {
        if (pts.isEmpty()) return def
        if (positionUs <= pts.first().first) return pts.first().second
        for (i in 0 until pts.size - 1) {
            val a = pts[i]; val b = pts[i + 1]
            if (positionUs in a.first..b.first) {
                val f = if (b.first == a.first) 0f else (positionUs - a.first).toFloat() / (b.first - a.first)
                return a.second + (b.second - a.second) * f
            }
        }
        return pts.last().second
    }
    override fun getNextSpeedChangeTimeUs(positionUs: Long): Long {
        if (pts.isEmpty()) return Long.MIN_VALUE
        val next = pts.firstOrNull { it.first > positionUs } ?: return Long.MIN_VALUE
        return next.first
    }
}

/** Estabilizador no export: aplica compensação de movimento suavizada + zoom de segurança (feature 2). */
class StabilizeTransform(points: List<StabPoint>, private val videoDurUs: Long) : MatrixTransformation {
    private val pts = points // tMs, dxPx(normalizado), dyPx
    private val zoom = 1.08f
    override fun getMatrix(presentationTimeUs: Long): Matrix {
        val tMs = presentationTimeUs / 1000
        val d = stabAt(tMs)
        val m = Matrix()
        m.postScale(zoom, zoom)
        m.postTranslate(d.first, d.second)
        return m
    }
    private fun stabAt(tMs: Long): Pair<Float, Float> {
        if (pts.isEmpty()) return 0f to 0f
        val first = pts.first(); val last = pts.last()
        if (tMs <= first.tMs) return first.dx to first.dy
        if (tMs >= last.tMs) return last.dx to last.dy
        for (i in 0 until pts.size - 1) {
            val a = pts[i]; val b = pts[i + 1]
            if (tMs in a.tMs..b.tMs) {
                val f = if (b.tMs == a.tMs) 0f else (tMs - a.tMs).toFloat() / (b.tMs - a.tMs)
                return (a.dx + (b.dx - a.dx) * f) to (a.dy + (b.dy - a.dy) * f)
            }
        }
        return 0f to 0f
    }
}

/**
 * Overlay com posição dinâmica por frame — usado para texto/sticker preso a um
 * rastro de tracking (feature 3). Delega a textura ao BitmapOverlay.
 */
class TrackedOverlay(
    bitmap: Bitmap,
    private val positionAt: (tUs: Long) -> OverlaySettings
) : TextureOverlay() {

    private val delegate = BitmapOverlay.createStaticBitmapOverlay(bitmap)

    override fun getTextureId(presentationTimeUs: Long): Int = delegate.getTextureId(presentationTimeUs)

    override fun getTextureSize(presentationTimeUs: Long): Size = delegate.getTextureSize(presentationTimeUs)

    override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings = positionAt(presentationTimeUs)

    override fun configure(videoSize: Size) {
        delegate.configure(videoSize)
    }
}

object OverlaySettingsFactory {
    /** (nx, ny) = centro normalizado na tela; scale relativo ao menor lado. */
    fun centerAt(nx: Float, ny: Float, scale: Float): OverlaySettings =
        OverlaySettings.Builder()
            .setOverlayFrameAnchor(0.5f, 0.5f)
            .setBackgroundFrameAnchor(nx, ny)
            .setScale(scale, scale)
            .build()
}

/** Helper: clip de texto/sticker → overlays com posição dinâmica para o export. */
object Overlays {
    fun forClip(c: Clip, project: ai.galaxycut.app.editor.Project): List<TextureOverlay> {
        val out = mutableListOf<TextureOverlay>()
        val path = c.trackPathId?.let { id -> project.trackPaths.firstOrNull { it.id == id } }
        val interp = path?.let { ai.galaxycut.app.track.TrackInterp(it.points) }
        when (c.kind) {
            ai.galaxycut.app.editor.ClipKind.STICKER -> {
                val bmp = android.graphics.BitmapFactory.decodeFile(c.stickerAsset) ?: return out
                if (interp != null) {
                    out.add(TrackedOverlay(bmp) { tUs ->
                        val (nx, ny) = interp.at(tUs / 1000)
                        OverlaySettingsFactory.centerAt(
                            (nx + c.trackOffsetX).coerceIn(0f, 1f),
                            (ny + c.trackOffsetY).coerceIn(0f, 1f), 0.35f)
                    })
                } else {
                    out.add(object : BitmapOverlay() {
                        override fun getBitmap(t: Long): Bitmap = bmp
                        override fun getOverlaySettings(t: Long): OverlaySettings =
                            OverlaySettingsFactory.centerAt(0.5f, 0.5f, 0.35f)
                    })
                }
            }
            ai.galaxycut.app.editor.ClipKind.TEXT, ai.galaxycut.app.editor.ClipKind.SUBTITLE -> {
                val bmp = textBitmap(c)
                if (bmp != null) {
                    if (interp != null) {
                        out.add(TrackedOverlay(bmp) { tUs ->
                            val (nx, ny) = interp.at(tUs / 1000)
                            OverlaySettingsFactory.centerAt(
                                (nx + c.trackOffsetX).coerceIn(0f, 1f),
                                (ny + c.trackOffsetY).coerceIn(0f, 1f), 1f)
                        })
                    } else {
                        val ny = if (c.kind == ai.galaxycut.app.editor.ClipKind.SUBTITLE) 0.86f else 0.5f
                        out.add(object : BitmapOverlay() {
                            override fun getBitmap(t: Long): Bitmap = bmp
                            override fun getOverlaySettings(t: Long): OverlaySettings =
                                OverlaySettingsFactory.centerAt(0.5f, ny, 1f)
                        })
                    }
                }
            }
            else -> {}
        }
        return out
    }

    /** Renderiza o texto em bitmap transparente (mesma aparência do preview). */
    fun textBitmap(c: Clip, maxWidth: Int = 1080): Bitmap? {
        if (c.text.isEmpty()) return null
        val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
            textSize = c.textSizeSp * 3f // ~3px por sp em 1080p
            color = c.textColor
            textAlign = android.graphics.Paint.Align.CENTER
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setShadowLayer(6f, 2f, 2f, 0x99000000)
        }
        val lines = c.text.split("\n")
        var w = 0f
        for (l in lines) w = maxOf(w, paint.measureText(l))
        w = min(w, maxWidth.toFloat())
        val lineH = paint.textSize * 1.25f
        val h = lineH * lines.size + 24f
        val bmp = Bitmap.createBitmap(w.toInt().coerceAtLeast(8), h.toInt().coerceAtLeast(8), Bitmap.Config.ARGB_8888)
        val cv = android.graphics.Canvas(bmp)
        var y = paint.textSize + 8f
        for (l in lines) { cv.drawText(l, bmp.width / 2f, y, paint); y += lineH }
        return bmp
    }
}
