package ai.galaxycut.app.editor

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs

/**
 * v1.7.0 — modelos das novas suítes: keyframes com easing, máscaras com
 * feather, estilo de texto avançado, color grading, transições, crop,
 * LUT e marcação de batidas. Tudo serializado com compatibilidade opt*
 * (projetos antigos carregam sem quebrar).
 */

/** Um keyframe: valores opcionais por propriedade; interpola entre os que definem a prop. */
data class KF(
    var tMs: Long,                 // relativo ao início do clipe
    var x: Float? = null,          // 0..1 posição horizontal do centro
    var y: Float? = null,          // 0..1 posição vertical
    var scale: Float? = null,      // 1 = tamanho natural
    var rot: Float? = null,        // graus
    var alpha: Float? = null,      // 0..1
    var ease: String = "linear"    // linear|in|out|inOut|bounce|spring
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("t", tMs)
        x?.let { put("x", it.toDouble()) }
        y?.let { put("y", it.toDouble()) }
        scale?.let { put("s", it.toDouble()) }
        rot?.let { put("r", it.toDouble()) }
        alpha?.let { put("a", it.toDouble()) }
        put("e", ease)
    }

    companion object {
        fun fromJson(o: JSONObject): KF = KF(
            tMs = o.getLong("t"),
            x = if (o.has("x")) o.getDouble("x").toFloat() else null,
            y = if (o.has("y")) o.getDouble("y").toFloat() else null,
            scale = if (o.has("s")) o.getDouble("s").toFloat() else null,
            rot = if (o.has("r")) o.getDouble("r").toFloat() else null,
            alpha = if (o.has("a")) o.getDouble("a").toFloat() else null,
            ease = o.optString("e", "linear")
        )
    }
}

/** Resultado avaliado dos keyframes em um instante. */
data class KfVals(
    val x: Float?, val y: Float?, val scale: Float?, val rot: Float?, val alpha: Float?
)

/** Curvas de interpolação (easing) para suavizar keyframes. */
object Easing {
    fun apply(name: String, f: Float): Float = when (name) {
        "in" -> f * f
        "out" -> 1f - (1f - f) * (1f - f)
        "inOut" -> if (f < 0.5f) 2f * f * f else 1f - 2f * (1f - f) * (1f - f)
        "bounce" -> {
            var t = f
            val n1 = 7.5625f; val d1 = 2.75f
            when {
                t < 1f / d1 -> n1 * t * t
                t < 2f / d1 -> { t -= 1.5f / d1; n1 * t * t + 0.75f }
                t < 2.5f / d1 -> { t -= 2.25f / d1; n1 * t * t + 0.9375f }
                else -> { t -= 2.625f / d1; n1 * t * t + 0.984375f }
            }
        }
        "spring" -> {
            val d = 0.3f
            (1f + (2f * (f - 1f) + 1f) * kotlin.math.sin(2f * Math.PI * (f - 1f) / d).toFloat() * (1f - f))
        }
        else -> f
    }

    val NAMES = listOf("linear", "in", "out", "inOut", "bounce", "spring")
    fun label(n: String) = when (n) {
        "in" -> "Suave na entrada"
        "out" -> "Suave na saída"
        "inOut" -> "Suave nos dois"
        "bounce" -> "Quicada"
        "spring" -> "Mola"
        else -> "Linear"
    }
}

object KeyframeEval {

    /** Avalia x/y/scale/rot/alpha em localMs (ms desde o início do clipe). */
    fun eval(kfs: List<KF>, localMs: Long): KfVals? {
        if (kfs.isEmpty()) return null
        val sorted = kfs.sortedBy { it.tMs }
        if (sorted.size == 1 || localMs <= sorted.first().tMs) {
            val k = sorted.first()
            return KfVals(k.x, k.y, k.scale, k.rot, k.alpha)
        }
        if (localMs >= sorted.last().tMs) {
            val k = sorted.last()
            return KfVals(k.x, k.y, k.scale, k.rot, k.alpha)
        }
        var a = sorted.first(); var b = sorted.first()
        for (i in 0 until sorted.size - 1) {
            if (localMs in sorted[i].tMs..sorted[i + 1].tMs) { a = sorted[i]; b = sorted[i + 1]; break }
        }
        val span = (b.tMs - a.tMs).coerceAtLeast(1L)
        val raw = ((localMs - a.tMs).toFloat() / span).coerceIn(0f, 1f)
        val f = Easing.apply(b.ease, raw)
        fun lerp(va: Float?, vb: Float?): Float? {
            if (va != null && vb != null) return va + (vb - va) * f
            return vb ?: va
        }
        return KfVals(lerp(a.x, b.x), lerp(a.y, b.y), lerp(a.scale, b.scale), lerp(a.rot, b.rot), lerp(a.alpha, b.alpha))
    }

    fun at(kfs: List<KF>, localMs: Long): Long? =
        kfs.firstOrNull { abs(it.tMs - localMs) < 40 }?.tMs
}

/** Máscara com feather (círculo, retângulo, linha, espelho, desenho livre). */
data class MaskCfg(
    var kind: String = "circle",     // circle|rect|line|mirror|free
    var cx: Float = 0.5f,
    var cy: Float = 0.5f,
    var rx: Float = 0.25f,           // raio/meia-largura normalizado (rel. à largura)
    var ry: Float = 0.25f,           // meia-altura normalizado (rel. à altura)
    var rot: Float = 0f,
    var feather: Float = 0.15f,      // 0..1 difusão da borda
    var invert: Boolean = false,
    var points: MutableList<Float> = mutableListOf() // free: x0,y0,x1,y1,... normalizado
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("kind", kind); put("cx", cx.toDouble()); put("cy", cy.toDouble())
        put("rx", rx.toDouble()); put("ry", ry.toDouble()); put("rot", rot.toDouble())
        put("feather", feather.toDouble()); put("invert", invert)
        if (points.isNotEmpty()) put("points", JSONArray(points.map { it.toDouble() }))
    }

    companion object {
        fun fromJson(o: JSONObject): MaskCfg = MaskCfg(
            kind = o.optString("kind", "circle"),
            cx = o.getDouble("cx").toFloat(), cy = o.getDouble("cy").toFloat(),
            rx = o.getDouble("rx").toFloat(), ry = o.getDouble("ry").toFloat(),
            rot = o.getDouble("rot").toFloat(),
            feather = o.getDouble("feather").toFloat(),
            invert = o.optBoolean("invert", false),
            points = mutableListOf<Float>().apply {
                val a = o.optJSONArray("points") ?: return@apply
                for (i in 0 until a.length()) add(a.getDouble(i).toFloat())
            }
        )
    }

    fun label() = when (kind) {
        "rect" -> "Retângulo"
        "line" -> "Linha"
        "mirror" -> "Espelho"
        "free" -> "Desenho livre"
        else -> "Círculo"
    }
}

/** Estilo avançado de texto: fonte externa, contorno, sombra, néon, gradiente, curva e animações. */
data class TextStyleCfg(
    var fontPath: String? = null,
    var outlineWidth: Float = 0f,          // 0..1 × tamanho da fonte
    var outlineColor: Int = 0xFF000000.toInt(),
    var shadow: Boolean = true,
    var neon: Boolean = false,
    var neonColor: Int = 0xFF4D6BFE.toInt(),
    var gradientTop: Int? = null,
    var gradientBottom: Int? = null,
    var curveArc: Float = 0f,              // -180..180 (curvatura do texto)
    var animIn: String = "none",           // none|fade|slideUp|slideDown|pop|typewriter
    var animOut: String = "none",
    var loop: String = "none"              // none|pulse|wave|blink
) {
    fun toJson(): JSONObject = JSONObject().apply {
        fontPath?.let { put("font", it) }
        put("ow", outlineWidth.toDouble()); put("oc", outlineColor)
        put("sh", shadow); put("ne", neon); put("nc", neonColor)
        gradientTop?.let { put("gt", it) }
        gradientBottom?.let { put("gb", it) }
        put("arc", curveArc.toDouble())
        put("ai", animIn); put("ao", animOut); put("lp", loop)
    }

    companion object {
        fun fromJson(o: JSONObject): TextStyleCfg = TextStyleCfg(
            fontPath = if (o.isNull("font")) null else o.optString("font"),
            outlineWidth = o.getDouble("ow").toFloat(),
            outlineColor = o.optInt("oc", 0xFF000000.toInt()),
            shadow = o.optBoolean("sh", true),
            neon = o.optBoolean("ne", false),
            neonColor = o.optInt("nc", 0xFF4D6BFE.toInt()),
            gradientTop = if (o.has("gt")) o.getInt("gt") else null,
            gradientBottom = if (o.has("gb")) o.getInt("gb") else null,
            curveArc = o.optDouble("arc", 0.0).toFloat(),
            animIn = o.optString("ai", "none"),
            animOut = o.optString("ao", "none"),
            loop = o.optString("lp", "none")
        )
    }
}

/** Color grading completo (aplicado por matriz 4x5 + vinheta + nitidez). */
data class ColorAdj(
    var brightness: Float = 0f,    // -1..1
    var contrast: Float = 0f,      // -1..1
    var saturation: Float = 0f,    // -1..1
    var temperature: Float = 0f,   // -1 frio..1 quente
    var tint: Float = 0f,          // -1 verde..1 magenta
    var shadows: Float = 0f,       // 0..1 levanta sombras
    var highlights: Float = 0f,    // 0..1 puxa realces p/ baixo
    var vignette: Float = 0f,      // 0..1
    var sharpness: Float = 0f,     // 0..1
    var hue: Float = 0f,           // -180..180
    var rGain: Float = 0f, var gGain: Float = 0f, var bGain: Float = 0f // -1..1 (HSL por canal)
) {
    fun isIdentity(): Boolean = this == ColorAdj()

    fun toJson(): JSONObject = JSONObject().apply {
        fun p(n: String, v: Float) { if (v != 0f) put(n, v.toDouble()) }
        p("b", brightness); p("c", contrast); p("s", saturation)
        p("t", temperature); p("ti", tint); p("sh", shadows)
        p("hl", highlights); p("vg", vignette); p("sp", sharpness)
        p("hu", hue); p("r", rGain); p("g", gGain); p("b2", bGain)
    }

    companion object {
        fun fromJson(o: JSONObject): ColorAdj = ColorAdj(
            brightness = o.optDouble("b", 0.0).toFloat(),
            contrast = o.optDouble("c", 0.0).toFloat(),
            saturation = o.optDouble("s", 0.0).toFloat(),
            temperature = o.optDouble("t", 0.0).toFloat(),
            tint = o.optDouble("ti", 0.0).toFloat(),
            shadows = o.optDouble("sh", 0.0).toFloat(),
            highlights = o.optDouble("hl", 0.0).toFloat(),
            vignette = o.optDouble("vg", 0.0).toFloat(),
            sharpness = o.optDouble("sp", 0.0).toFloat(),
            hue = o.optDouble("hu", 0.0).toFloat(),
            rGain = o.optDouble("r", 0.0).toFloat(),
            gGain = o.optDouble("g", 0.0).toFloat(),
            bGain = o.optDouble("b2", 0.0).toFloat()
        )

        // presets de looks integrados (biblioteca de LUT interna)
        val LOOKS: List<Pair<String, ColorAdj>> = listOf(
            "Teal & Orange" to ColorAdj(temperature = 0.35f, shadows = 0.18f, contrast = 0.18f, saturation = 0.15f, bGain = 0.10f, rGain = 0.08f),
            "Cinema" to ColorAdj(contrast = 0.25f, saturation = -0.12f, shadows = 0.12f, highlights = 0.15f, vignette = 0.25f),
            "Vintage" to ColorAdj(saturation = -0.3f, temperature = 0.25f, contrast = -0.1f, vignette = 0.3f, rGain = 0.12f),
            "Frio Noturno" to ColorAdj(temperature = -0.4f, brightness = -0.08f, contrast = 0.2f, bGain = 0.15f),
            "Pele Suave" to ColorAdj(brightness = 0.08f, saturation = -0.05f, sharpness = 0.2f, rGain = 0.05f, shadows = 0.2f),
            "Alto Contraste" to ColorAdj(contrast = 0.4f, sharpness = 0.3f, saturation = 0.1f),
            "Noir" to ColorAdj(saturation = -1f, contrast = 0.35f, vignette = 0.35f),
            "Sonho" to ColorAdj(brightness = 0.12f, saturation = -0.15f, highlights = 0.25f, tint = 0.1f, vignette = 0.15f)
        )
    }
}

/** Transição dinâmica entre o clipe e o próximo (crossfade, zoom, slide, glitch, flash, wipe). */
data class TransitionCfg(
    var kind: String = "none",
    var durMs: Long = 500L
) {
    fun label() = when (kind) {
        "crossfade" -> "Dissolver"
        "zoom" -> "Zoom 3D"
        "slide" -> "Deslizar"
        "glitch" -> "Glitch"
        "flash" -> "Flash"
        "wipe" -> "Cortina"
        else -> "Nenhuma"
    }

    fun toJson(): JSONObject = JSONObject().apply { put("k", kind); put("d", durMs) }

    companion object {
        fun fromJson(o: JSONObject): TransitionCfg =
            TransitionCfg(o.optString("k", "none"), o.optLong("d", 500L))
        val KINDS = listOf("none", "crossfade", "zoom", "slide", "glitch", "flash", "wipe")
    }
}

/** Crop / proporção (16:9, 9:16, 1:1, 4:5, 21:9, personalizado). */
data class CropCfg(
    var aspect: String = "original",
    var customW: Float = 16f,
    var customH: Float = 9f,
    var zoom: Float = 1f,        // 1 = encaixa o máximo
    var offsetX: Float = 0.5f,
    var offsetY: Float = 0.5f
) {
    fun ratio(): Float = when (aspect) {
        "16:9" -> 16f / 9f
        "9:16" -> 9f / 16f
        "1:1" -> 1f
        "4:5" -> 4f / 5f
        "21:9" -> 21f / 9f
        "custom" -> if (customH > 0) customW / customH else 16f / 9f
        else -> 0f
    }

    fun toJson(): JSONObject = JSONObject().apply {
        put("a", aspect); put("cw", customW.toDouble()); put("ch", customH.toDouble())
        put("z", zoom.toDouble()); put("ox", offsetX.toDouble()); put("oy", offsetY.toDouble())
    }

    companion object {
        fun fromJson(o: JSONObject): CropCfg = CropCfg(
            aspect = o.optString("a", "original"),
            customW = o.optDouble("cw", 16.0).toFloat(),
            customH = o.optDouble("ch", 9.0).toFloat(),
            zoom = o.optDouble("z", 1.0).toFloat(),
            offsetX = o.optDouble("ox", 0.5).toFloat(),
            offsetY = o.optDouble("oy", 0.5).toFloat()
        )
    }
}

// ---------------- extensão dos modelos existentes (v1.7.0) ----------------

/** Campos novos de Clip — guardados em JSON como objeto "v17". */
object ClipV17 {
    fun read(c: Clip, o: JSONObject) {
        val v = o.optJSONObject("v17") ?: return
        c.mirrorX = v.optBoolean("mx", false)
        c.mirrorY = v.optBoolean("my", false)
        c.rotation = v.optDouble("rot", 0.0).toFloat()
        v.optJSONObject("crop")?.let { c.crop = CropCfg.fromJson(it) }
        c.keyframes = mutableListOf<KF>().apply {
            val a = v.optJSONArray("kf") ?: return@apply
            for (i in 0 until a.length()) add(KF.fromJson(a.getJSONObject(i)))
        }
        v.optJSONObject("mask")?.let { c.mask = MaskCfg.fromJson(it) }
        v.optJSONObject("ts")?.let { c.textStyle = TextStyleCfg.fromJson(it) }
        v.optJSONObject("ca")?.let { c.colorAdj = ColorAdj.fromJson(it) }
        v.optJSONObject("tr")?.let { c.transition = TransitionCfg.fromJson(it) }
        c.lutPath = if (v.isNull("lut")) null else v.optString("lut")
        c.cutout = v.optBoolean("cut", false)
        c.restored = v.optBoolean("res", false)
        c.gain = v.optDouble("gain", 1.0).toFloat()
        c.fadeInMs = v.optLong("fi", 0L)
        c.fadeOutMs = v.optLong("fo", 0L)
        c.reverse = v.optBoolean("rev", false)
    }

    fun write(c: Clip, o: JSONObject) {
        val v = JSONObject()
        if (c.mirrorX) v.put("mx", true)
        if (c.mirrorY) v.put("my", true)
        if (c.rotation != 0f) v.put("rot", c.rotation.toDouble())
        c.crop?.let { v.put("crop", it.toJson()) }
        if (c.keyframes.isNotEmpty()) {
            val a = JSONArray()
            for (k in c.keyframes) a.put(k.toJson())
            v.put("kf", a)
        }
        c.mask?.let { v.put("mask", it.toJson()) }
        c.textStyle?.let { v.put("ts", it.toJson()) }
        c.colorAdj?.let { v.put("ca", it.toJson()) }
        c.transition?.let { v.put("tr", it.toJson()) }
        c.lutPath?.let { v.put("lut", it) }
        if (c.cutout) v.put("cut", true)
        if (c.restored) v.put("res", true)
        if (c.gain != 1f) v.put("gain", c.gain.toDouble())
        if (c.fadeInMs > 0) v.put("fi", c.fadeInMs)
        if (c.fadeOutMs > 0) v.put("fo", c.fadeOutMs)
        if (c.reverse) v.put("rev", true)
        if (v.length() > 0) o.put("v17", v)
    }
}

/** Campos novos de Project — "v17" no JSON. */
object ProjectV17 {
    fun read(p: Project, o: JSONObject) {
        val v = o.optJSONObject("v17") ?: return
        p.exportRes = v.optInt("res", 1080)
        p.exportFps = v.optInt("fps", 30)
        p.exportBitrateMbps = v.optInt("mbps", 0)
        p.beats = mutableListOf<Long>().apply {
            val a = v.optJSONArray("beats") ?: return@apply
            for (i in 0 until a.length()) add(a.getLong(i))
        }
        p.lastSavedAt = v.optLong("saved", 0L)
    }

    fun write(p: Project, o: JSONObject) {
        val v = JSONObject()
        if (p.exportRes != 1080) v.put("res", p.exportRes)
        if (p.exportFps != 30) v.put("fps", p.exportFps)
        if (p.exportBitrateMbps != 0) v.put("mbps", p.exportBitrateMbps)
        if (p.beats.isNotEmpty()) v.put("beats", JSONArray(p.beats))
        if (p.lastSavedAt > 0) v.put("saved", p.lastSavedAt)
        if (v.length() > 0) o.put("v17", v)
    }
}
