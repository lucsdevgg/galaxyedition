package ai.galaxycut.app.export

/**
 * Catálogo de efeitos visuais (feature 5) — matrizes de cor 4x5 puras,
 * usadas tanto na demonstração (UI) quanto no export (Canvas+Paint).
 * Sem OpenGL: mesmo resultado em qualquer aparelho, sem crash de shader.
 */
data class VideoFx(
    val id: String,
    val name: String,
    val cm: FloatArray? // 4x5 ColorMatrix; null = original
)

object EffectCatalog {
    val ALL: List<VideoFx> = listOf(
        VideoFx("none", "Original", null),
        VideoFx("warm", "Quente", mat(r = 1.14f, b = 0.86f)),
        VideoFx("cool", "Frio", mat(r = 0.86f, b = 1.14f)),
        VideoFx("noir", "Preto e branco", gray()),
        VideoFx("sepia", "Sépia", mul(gray(), sepiaM())),
        VideoFx("vivid", "Vívido", sat(1.55f)),
        VideoFx("fade", "Desbotado", mul(mat(r = 1.06f, g = 1.02f, b = 0.98f, add = 14f), sat(0.82f))),
        VideoFx("drama", "Drama", mul(contrast(1.32f), sat(1.12f))),
        VideoFx("invert", "Negativo", floatArrayOf(
            -1f, 0f, 0f, 0f, 255f,
            0f, -1f, 0f, 0f, 255f,
            0f, 0f, -1f, 0f, 255f,
            0f, 0f, 0f, 1f, 0f)),
        VideoFx("dreamy", "Sonhador", mul(sat(0.75f), mat(r = 1.04f, g = 1.0f, b = 1.08f, add = 10f))),
        // v1.7.0 — galeria de efeitos processados por pixel (FrameFx)
        VideoFx("fx_vhs", "VHS Retrô", mat(r = 1.06f, g = 0.98f, b = 1.04f, add = 6f)),
        VideoFx("fx_glitch", "Glitch", mat(r = 1.12f, g = 0.94f, b = 1.12f)),
        VideoFx("fx_retro", "Retro 8-bit", contrast(1.1f)),
        VideoFx("fx_grain", "Grain de filme", contrast(1.05f)),
        VideoFx("fx_blur", "Desfoque", null)
    )

    fun byId(id: String?): VideoFx? = ALL.firstOrNull { it.id == id }

    private fun mat(r: Float = 1f, g: Float = 1f, b: Float = 1f, add: Float = 0f): FloatArray = floatArrayOf(
        r, 0f, 0f, 0f, add,
        0f, g, 0f, 0f, add,
        0f, 0f, b, 0f, add,
        0f, 0f, 0f, 1f, 0f
    )

    private fun gray(): FloatArray = floatArrayOf(
        0.299f, 0.587f, 0.114f, 0f, 0f,
        0.299f, 0.587f, 0.114f, 0f, 0f,
        0.299f, 0.587f, 0.114f, 0f, 0f,
        0f, 0f, 0f, 1f, 0f
    )

    private fun sepiaM(): FloatArray = floatArrayOf(
        0.393f, 0.769f, 0.189f, 0f, 0f,
        0.349f, 0.686f, 0.168f, 0f, 0f,
        0.272f, 0.534f, 0.131f, 0f, 0f,
        0f, 0f, 0f, 1f, 0f
    )

    private fun sat(s: Float): FloatArray = floatArrayOf(
        0.213f + 0.787f * s, 0.715f - 0.715f * s, 0.072f - 0.072f * s, 0f, 0f,
        0.213f - 0.213f * s, 0.715f + 0.285f * s, 0.072f - 0.072f * s, 0f, 0f,
        0.213f - 0.213f * s, 0.715f - 0.715f * s, 0.072f + 0.928f * s, 0f, 0f,
        0f, 0f, 0f, 1f, 0f
    )

    private fun contrast(k: Float): FloatArray {
        val add = (1f - k) * 128f
        return floatArrayOf(
            k, 0f, 0f, 0f, add,
            0f, k, 0f, 0f, add,
            0f, 0f, k, 0f, add,
            0f, 0f, 0f, 1f, 0f
        )
    }

    /** composição de duas matrizes 4x5 (a ∘ b) */
    private fun mul(a: FloatArray, b: FloatArray): FloatArray {
        val out = FloatArray(20)
        for (row in 0 until 4) {
            for (col in 0 until 5) {
                var sum = 0f
                for (k in 0 until 4) sum += a[row * 5 + k] * b[k * 5 + col]
                if (col == 4) sum += a[row * 5 + 4]
                out[row * 5 + col] = sum
            }
        }
        return out
    }
}
