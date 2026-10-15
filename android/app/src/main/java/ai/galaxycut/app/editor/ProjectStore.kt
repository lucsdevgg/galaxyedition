package ai.galaxycut.app.editor

import ai.galaxycut.app.track.StabPoint
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Modelo do projeto GalaxyCut AI — mesma mentalidade multi-faixa do desktop:
 * faixa de vídeo, faixa de overlays (texto/sticker/subtítulo) e faixas de áudio.
 * Tudo em milissegundos, linha do tempo absoluta.
 */

enum class ClipKind { VIDEO, IMAGE, AUDIO, TEXT, STICKER, SUBTITLE }

enum class VoiceFx { NONE, BASS, TREBLE, ROBOT, RADIO, ECHO }

/** Chroma key / remoção de fundo (feature 11) configurado por clipe. */
data class ChromaCfg(
    var enabled: Boolean = true,
    var color: Int = 0xFF00FF00.toInt(),   // cor da chave
    var tolerance: Float = 0.30f,          // 0..1
    var feather: Float = 0.12f,            // suavidade da borda 0..1
    var bgMode: String = "color",          // color | blur | black
    var bgColor: Int = 0xFF000000.toInt()
)

data class SpeedPoint(var timeMs: Long, var speed: Float) // timeMs relativo ao clipe

data class MediaAsset(
    val id: String,
    val path: String,          // arquivo local dentro do projeto
    val kind: ClipKind,        // VIDEO / AUDIO / IMAGE
    val durationMs: Long,
    val width: Int,
    val height: Int,
    val name: String
)

data class Clip(
    var id: String,
    var kind: ClipKind,
    var assetId: String? = null,        // mídia de origem (vídeo/áudio/imagem)
    var startMs: Long = 0L,             // posição na linha do tempo
    var durationMs: Long = 0L,          // duração na linha do tempo (após velocidade)
    var sourceInMs: Long = 0L,          // in no arquivo de origem (trim)
    var sourceOutMs: Long = 0L,         // out no arquivo de origem (trim)
    var speed: Float = 1f,              // velocidade constante (fallback)
    var speedCurve: List<SpeedPoint> = emptyList(), // curva personalizada (feature 8)
    var text: String = "",              // TEXT/SUBTITLE
    var textSizeSp: Float = 22f,
    var textColor: Int = 0xFFFFFFFF.toInt(),
    var stickerAsset: String? = null,   // caminho de imagem para STICKER
    var volume: Float = 1f,
    var voiceFx: VoiceFx = VoiceFx.NONE,        // efeito de voz (feature 7)
    var effectId: String? = null,       // filtro visual aplicado (feature 5)
    var trackPathId: String? = null,    // segue rastro de tracking (feature 3)
    var trackOffsetX: Float = 0f,       // offset normalizado sobre o rastro
    var trackOffsetY: Float = 0f,
    var stabilized: Boolean = false,    // estabilização pedida para o clipe (feature 2)
    var chroma: ChromaCfg? = null,      // remoção de fundo por chave de cor (feature 11)
    var denoise: Boolean = false,       // redução de ruído no áudio do clipe (feature 11)
    var zIndex: Int = 0                 // camada (lane) — permite camadas ilimitadas (v1.7.0)
) {
    val endMs: Long get() = startMs + durationMs

    // ---- v1.7.0: suíte de estúdio (definidos em ExModel.kt / ClipV17) ----
    var mirrorX: Boolean = false
    var mirrorY: Boolean = false
    var rotation: Float = 0f
    var crop: CropCfg? = null
    var keyframes: MutableList<KF> = mutableListOf()
    var mask: MaskCfg? = null
    var textStyle: TextStyleCfg? = null
    var colorAdj: ColorAdj? = null
    var transition: TransitionCfg? = null
    var lutPath: String? = null
    var cutout: Boolean = false      // recorte de fundo por IA
    var restored: Boolean = false    // restauração/clareza IA
    var gain: Float = 1f
    var fadeInMs: Long = 0L
    var fadeOutMs: Long = 0L
    var reverse: Boolean = false
}

data class TrackPath(
    val id: String,
    val clipId: String,           // clipe de vídeo monitorado
    val points: List<TrackPoint>,
    val boxW: Float,              // caixa normalizada rastreada
    val boxH: Float
)

data class TrackPoint(val tMs: Long, val cx: Float, val cy: Float, val scale: Float)

data class Project(
    val id: String,
    var name: String,
    val createdAt: Long,
    var width: Int = 1920,
    var height: Int = 1080,
    val fps: Int = 30,
    val assets: MutableList<MediaAsset> = mutableListOf(),
    val clips: MutableList<Clip> = mutableListOf(),
    val trackPaths: MutableList<TrackPath> = mutableListOf(),
    val installedEffects: MutableList<String> = mutableListOf(), // effectIds vindos de pacotes
    // pontos de estabilização por clipe, persistidos (feature 2 — sobrevive a fechar o app)
    val stabPoints: MutableMap<String, MutableList<StabPoint>> = mutableMapOf()
) {
    // ---- v1.7.0: exportação configurável + rascunhos + batidas ----
    var exportRes: Int = 1080          // altura alvo (480..2160)
    var exportFps: Int = 30            // 24/30/60/120
    var exportBitrateMbps: Int = 0     // 0 = automático
    var beats: MutableList<Long> = mutableListOf()  // marcadores de batida na timeline
    var lastSavedAt: Long = 0L
    fun durationMs(): Long = clips.maxOfOrNull { it.endMs } ?: 0L

    fun findAsset(id: String?): MediaAsset? = assets.firstOrNull { it.id == id }

    fun videoClips(): List<Clip> = clips.filter { it.kind == ClipKind.VIDEO || it.kind == ClipKind.IMAGE }
        .sortedBy { it.startMs }

    fun overlayClips(): List<Clip> = clips.filter { it.kind == ClipKind.TEXT || it.kind == ClipKind.STICKER || it.kind == ClipKind.SUBTITLE }

    fun audioClips(): List<Clip> = clips.filter { it.kind == ClipKind.AUDIO }

    // ---------- persistência ----------
    fun toJson(): JSONObject {
        val o = JSONObject()
        o.put("id", id); o.put("name", name); o.put("createdAt", createdAt)
        o.put("width", width); o.put("height", height); o.put("fps", fps)
        o.put("installedEffects", JSONArray(installedEffects))
        // estabilização persistida (feature 2)
        val jst = JSONObject()
        for ((clipId, pts) in stabPoints) {
            val arr = JSONArray()
            for (p in pts) arr.put(JSONArray().apply { put(p.tMs); put(p.dx.toDouble()); put(p.dy.toDouble()) })
            jst.put(clipId, arr)
        }
        o.put("stabPoints", jst)
        ProjectV17.write(this, o)
        val ja = JSONArray()
        for (a in assets) {
            val ao = JSONObject()
            ao.put("id", a.id); ao.put("path", a.path); ao.put("kind", a.kind.name)
            ao.put("durationMs", a.durationMs); ao.put("width", a.width)
            ao.put("height", a.height); ao.put("name", a.name)
            ja.put(ao)
        }
        o.put("assets", ja)
        val jc = JSONArray()
        for (c in clips) jc.put(clipToJson(c))
        o.put("clips", jc)
        val jt = JSONArray()
        for (t in trackPaths) {
            val to = JSONObject()
            to.put("id", t.id); to.put("clipId", t.clipId)
            to.put("boxW", t.boxW.toDouble()); to.put("boxH", t.boxH.toDouble())
            val jp = JSONArray()
            for (p in t.points) {
                jp.put(JSONObject().apply {
                    put("t", p.tMs); put("x", p.cx.toDouble()); put("y", p.cy.toDouble()); put("s", p.scale.toDouble())
                })
            }
            to.put("points", jp)
            jt.put(to)
        }
        o.put("trackPaths", jt)
        return o
    }

    companion object {
        fun clipToJson(c: Clip): JSONObject {
            val o = JSONObject()
            o.put("id", c.id); o.put("kind", c.kind.name)
            o.put("assetId", c.assetId ?: JSONObject.NULL)
            o.put("startMs", c.startMs); o.put("durationMs", c.durationMs)
            o.put("sourceInMs", c.sourceInMs); o.put("sourceOutMs", c.sourceOutMs)
            o.put("speed", c.speed.toDouble())
            if (c.speedCurve.isNotEmpty()) {
                val js = JSONArray()
                for (p in c.speedCurve) js.put(JSONObject().apply {
                    put("t", p.timeMs); put("s", p.speed.toDouble())
                })
                o.put("speedCurve", js)
            }
            o.put("text", c.text); o.put("textSizeSp", c.textSizeSp.toDouble())
            o.put("textColor", c.textColor)
            o.put("stickerAsset", c.stickerAsset ?: JSONObject.NULL)
            o.put("volume", c.volume.toDouble())
            o.put("voiceFx", c.voiceFx.name)
            o.put("effectId", c.effectId ?: JSONObject.NULL)
            o.put("trackPathId", c.trackPathId ?: JSONObject.NULL)
            o.put("trackOffsetX", c.trackOffsetX.toDouble())
            o.put("trackOffsetY", c.trackOffsetY.toDouble())
            o.put("stabilized", c.stabilized)
            c.chroma?.let { ch ->
                o.put("chroma", JSONObject().apply {
                    put("color", ch.color); put("tolerance", ch.tolerance.toDouble())
                    put("feather", ch.feather.toDouble()); put("bgMode", ch.bgMode)
                    put("bgColor", ch.bgColor)
                })
            }
            o.put("denoise", c.denoise)
            o.put("zIndex", c.zIndex)
            ClipV17.write(c, o)
            return o
        }

        fun fromJson(o: JSONObject): Project {
            val p = Project(
                id = o.getString("id"),
                name = o.optString("name", "Projeto"),
                createdAt = o.optLong("createdAt", System.currentTimeMillis()),
                width = o.optInt("width", 1920),
                height = o.optInt("height", 1080),
                fps = o.optInt("fps", 30)
            )
            val ie = o.optJSONArray("installedEffects")
            if (ie != null) for (i in 0 until ie.length()) p.installedEffects.add(ie.getString(i))
            val ja = o.optJSONArray("assets")
            if (ja != null) for (i in 0 until ja.length()) {
                val a = ja.getJSONObject(i)
                p.assets.add(
                    MediaAsset(
                        a.getString("id"), a.getString("path"), ClipKind.valueOf(a.getString("kind")),
                        a.getLong("durationMs"), a.getInt("width"), a.getInt("height"), a.optString("name", "mídia")
                    )
                )
            }
            val jc = o.optJSONArray("clips")
            if (jc != null) for (i in 0 until jc.length()) {
                val c = jc.getJSONObject(i)
                val curve = mutableListOf<SpeedPoint>()
                val js = c.optJSONArray("speedCurve")
                if (js != null) for (k in 0 until js.length()) {
                    val s = js.getJSONObject(k)
                    curve.add(SpeedPoint(s.getLong("t"), s.getDouble("s").toFloat()))
                }
                p.clips.add(
                    Clip(
                        id = c.getString("id"), kind = ClipKind.valueOf(c.getString("kind")),
                        assetId = if (c.isNull("assetId")) null else c.getString("assetId"),
                        startMs = c.getLong("startMs"), durationMs = c.getLong("durationMs"),
                        sourceInMs = c.optLong("sourceInMs"), sourceOutMs = c.optLong("sourceOutMs"),
                        speed = c.getDouble("speed").toFloat(), speedCurve = curve,
                        text = c.optString("text"), textSizeSp = c.getDouble("textSizeSp").toFloat(),
                        textColor = c.optInt("textColor", 0xFFFFFFFF.toInt()),
                        stickerAsset = if (c.isNull("stickerAsset")) null else c.getString("stickerAsset"),
                        volume = c.getDouble("volume").toFloat(),
                        voiceFx = try { VoiceFx.valueOf(c.getString("voiceFx")) } catch (e: Exception) { VoiceFx.NONE },
                        effectId = if (c.isNull("effectId")) null else c.getString("effectId"),
                        trackPathId = if (c.isNull("trackPathId")) null else c.getString("trackPathId"),
                        trackOffsetX = c.getDouble("trackOffsetX").toFloat(),
                        trackOffsetY = c.getDouble("trackOffsetY").toFloat(),
                        stabilized = c.optBoolean("stabilized", false),
                        chroma = c.optJSONObject("chroma")?.let { ch ->
                            ChromaCfg(
                                color = ch.optInt("color", 0xFF00FF00.toInt()),
                                tolerance = ch.optDouble("tolerance", 0.30).toFloat(),
                                feather = ch.optDouble("feather", 0.12).toFloat(),
                                bgMode = ch.optString("bgMode", "color"),
                                bgColor = ch.optInt("bgColor", 0xFF000000.toInt())
                            )
                        },
                        denoise = c.optBoolean("denoise", false),
                        zIndex = c.optInt("zIndex", 0)
                    )
                )
                ClipV17.read(p.clips.last(), c)
            }
            val jt = o.optJSONArray("trackPaths")
            if (jt != null) for (i in 0 until jt.length()) {
                val t = jt.getJSONObject(i)
                val pts = mutableListOf<TrackPoint>()
                val jp = t.optJSONArray("points")
                if (jp != null) for (k in 0 until jp.length()) {
                    val q = jp.getJSONObject(k)
                    pts.add(TrackPoint(q.getLong("t"), q.getDouble("x").toFloat(), q.getDouble("y").toFloat(), q.getDouble("s").toFloat()))
                }
                p.trackPaths.add(
                    TrackPath(t.getString("id"), t.getString("clipId"), pts,
                        t.getDouble("boxW").toFloat(), t.getDouble("boxH").toFloat())
                )
            }
            val st = o.optJSONObject("stabPoints")
            if (st != null) {
                val keys = st.keys()
                while (keys.hasNext()) {
                    val clipId = keys.next()
                    val arr = st.optJSONArray(clipId) ?: continue
                    val list = mutableListOf<StabPoint>()
                    for (i in 0 until arr.length()) {
                        val a = arr.optJSONArray(i) ?: continue
                        if (a.length() >= 3) list.add(StabPoint(a.optLong(0), a.optDouble(1).toFloat(), a.optDouble(2).toFloat()))
                    }
                    if (list.isNotEmpty()) p.stabPoints[clipId] = list
                }
            }
            ProjectV17.read(p, o)
            return p
        }
    }
}

/** Repositório: projetos vivem em <filesDir>/projects/<id>/project.json */
object ProjectStore {
    val rootDir: File by lazy {
        File(ai.galaxycut.app.GalaxyCutApp.instance.filesDir, "projects").apply { mkdirs() }
    }

    fun listProjects(): List<Project> =
        rootDir.listFiles { f -> f.isDirectory }?.mapNotNull { dir ->
            val f = File(dir, "project.json")
            if (f.exists()) runCatching { ProjectStoreJson.load(f) }.getOrNull() else null
        }?.sortedByDescending { it.createdAt } ?: emptyList()

    fun create(name: String): Project {
        val id = "p" + System.currentTimeMillis().toString(36)
        val dir = File(rootDir, id).apply { mkdirs() }
        val p = Project(id = id, name = name, createdAt = System.currentTimeMillis())
        save(p)
        return p
    }

    fun dirOf(project: Project): File = File(rootDir, project.id).apply { mkdirs() }

    fun save(project: Project) {
        val dir = File(rootDir, project.id).apply { mkdirs() }
        ProjectStoreJson.save(project, File(dir, "project.json"))
    }

    fun load(id: String): Project? {
        val f = File(File(rootDir, id), "project.json")
        return if (f.exists()) runCatching { ProjectStoreJson.load(f) }.getOrNull() else null
    }

    fun delete(project: Project) {
        File(rootDir, project.id).deleteRecursively()
    }
}

private object ProjectStoreJson {
    fun save(p: Project, f: File) {
        f.writeText(p.toJson().toString())
    }
    fun load(f: File): Project = Project.fromJson(JSONObject(f.readText()))
}
