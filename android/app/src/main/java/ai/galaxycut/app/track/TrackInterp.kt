package ai.galaxycut.app.track

/**
 * Interpolador de posição de um rastro de tracking em um instante (ms locais).
 * Usado tanto pelo preview (OverlayLayer) quanto pelo export (TrackedOverlay).
 */
class TrackInterp(
    private val points: List<ai.galaxycut.app.editor.TrackPoint>
) {
    /** Retorna (cx, cy, scale) interpolados em localMs (relativo ao clipe monitorado). */
    fun at(localMs: Long): Triple<Float, Float, Float> {
        if (points.isEmpty()) return Triple(0.5f, 0.5f, 1f)
        if (points.size == 1) return Triple(points[0].cx, points[0].cy, points[0].scale)
        val first = points.first(); val last = points.last()
        if (localMs <= first.tMs) return Triple(first.cx, first.cy, first.scale)
        if (localMs >= last.tMs) return Triple(last.cx, last.cy, last.scale)
        for (i in 0 until points.size - 1) {
            val a = points[i]; val b = points[i + 1]
            if (localMs in a.tMs..b.tMs) {
                val f = if (b.tMs == a.tMs) 0f else (localMs - a.tMs).toFloat() / (b.tMs - a.tMs).toFloat()
                return Triple(
                    a.cx + (b.cx - a.cx) * f,
                    a.cy + (b.cy - a.cy) * f,
                    a.scale + (b.scale - a.scale) * f
                )
            }
        }
        return Triple(last.cx, last.cy, last.scale)
    }
}
