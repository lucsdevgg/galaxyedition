package ai.galaxycut.app.media

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * v1.7.0 — banco de mídia de estoque:
 * - Pexels (vídeos e fotos), Unsplash (fotos) e Giphy (GIFs)
 * - chaves de API configuráveis pelo usuário em Configurações (gratuitas)
 * - busca → download para o projeto → vira asset normal
 * - importação por URL direta sempre disponível (sem chave)
 */
object StockLibrary {

    data class StockItem(
        val source: String,   // pexels|unsplash|giphy
        val id: String,
        val name: String,
        val url: String,      // download do arquivo original
        val thumb: String,    // miniatura
        val kind: String      // video|image|gif
    )

    private const val PREFS = "galaxycut_stock"

    fun keyPexels(ctx: Context): String = prefs(ctx).getString("pexels", "") ?: ""
    fun keyUnsplash(ctx: Context): String = prefs(ctx).getString("unsplash", "") ?: ""
    fun keyGiphy(ctx: Context): String = prefs(ctx).getString("giphy", "") ?: ""

    fun setKeys(ctx: Context, pexels: String, unsplash: String, giphy: String) {
        prefs(ctx).edit()
            .putString("pexels", pexels.trim())
            .putString("unsplash", unsplash.trim())
            .putString("giphy", giphy.trim())
            .apply()
    }

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun hasAnyKey(ctx: Context): Boolean =
        keyPexels(ctx).isNotEmpty() || keyUnsplash(ctx).isNotEmpty() || keyGiphy(ctx).isNotEmpty()

    // ---------------- APIs ----------------

    fun searchPexels(ctx: Context, query: String, videos: Boolean): List<StockItem> {
        val key = keyPexels(ctx)
        if (key.isEmpty()) return emptyList()
        val endpoint = if (videos) "https://api.pexels.com/videos/search?per_page=24&query=" else "https://api.pexels.com/v1/search?per_page=30&query="
        val json = httpGet(endpoint + URLEncoder.encode(query, "UTF-8"), "Authorization" to key) ?: return emptyList()
        val out = mutableListOf<StockItem>()
        try {
            val videosArr = JSONObject(json).optJSONArray("videos")
                ?: JSONObject(json).optJSONArray("photos") ?: return emptyList()
            for (i in 0 until videosArr.length()) {
                val o = videosArr.getJSONObject(i)
                if (videos) {
                    val files = o.optJSONArray("video_files") ?: continue
                    var best: JSONObject? = null
                    for (j in 0 until files.length()) {
                        val f = files.getJSONObject(j)
                        val h = f.optInt("height", 0)
                        if (h in 1..1081 && (best == null || h > best!!.optInt("height", 0))) best = f
                    }
                    val f = best ?: continue
                    out.add(StockItem("pexels", "px${o.optLong("id")}",
                        o.optString("user", "Pexels"), f.getString("link"),
                        o.optString("image", ""), "video"))
                } else {
                    val src = o.getJSONObject("src")
                    out.add(StockItem("unsplash-free", "px${o.optLong("id")}",
                        o.optString("photographer", "Pexels"), src.getString("large2x"),
                        src.optString("medium", ""), "image"))
                }
            }
        } catch (e: Exception) { }
        return out
    }

    fun searchUnsplash(ctx: Context, query: String): List<StockItem> {
        val key = keyUnsplash(ctx)
        if (key.isEmpty()) return emptyList()
        val json = httpGet("https://api.unsplash.com/search/photos?per_page=30&query=" +
            URLEncoder.encode(query, "UTF-8"), "Authorization" to "Client-ID $key") ?: return emptyList()
        val out = mutableListOf<StockItem>()
        try {
            val arr = JSONObject(json).optJSONArray("results") ?: return emptyList()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val urls = o.getJSONObject("urls")
                out.add(StockItem("unsplash", o.getString("id"),
                    o.optString("description", "Unsplash").take(40).ifEmpty { "Unsplash" },
                    urls.getString("regular"), urls.optString("small", ""), "image"))
            }
        } catch (e: Exception) { }
        return out
    }

    fun searchGiphy(ctx: Context, query: String): List<StockItem> {
        val key = keyGiphy(ctx)
        if (key.isEmpty()) return emptyList()
        val json = httpGet("https://api.giphy.com/v1/gifs/search?limit=24&rating=pg&api_key=$key&q=" +
            URLEncoder.encode(query, "UTF-8")) ?: return emptyList()
        val out = mutableListOf<StockItem>()
        try {
            val arr = JSONObject(json).optJSONArray("data") ?: return emptyList()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val images = o.getJSONObject("images")
                val original = images.optJSONObject("original") ?: continue
                val preview = images.optJSONObject("preview_gif")
                out.add(StockItem("giphy", o.optString("id", "g$i"),
                    o.optString("title", "GIF").take(40).ifEmpty { "GIF" },
                    original.getString("url"), preview?.optString("url", "") ?: "", "gif"))
            }
        } catch (e: Exception) { }
        return out
    }

    /** Import por URL direta (sem chave — funciona sempre). */
    fun downloadUrl(url: String, dest: File): Boolean {
        return try {
            val conn = URL(url).openConnection() as HttpURLConnection
            conn.connectTimeout = 15_000
            conn.readTimeout = 60_000
            conn.instanceFollowRedirects = true
            dest.parentFile?.mkdirs()
            conn.inputStream.use { input -> dest.outputStream().use { input.copyTo(it) } }
            dest.length() > 128
        } catch (e: Exception) {
            runCatching { dest.delete() }
            false
        }
    }

    fun downloadThumb(url: String, maxSide: Int): android.graphics.Bitmap? {
        return try {
            val conn = URL(url).openConnection() as HttpURLConnection
            conn.connectTimeout = 10_000
            conn.readTimeout = 20_000
            val opts = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
            conn.inputStream.use { android.graphics.BitmapFactory.decodeStream(it, null, opts) }
            conn.disconnect()
            var sample = 1
            while (maxOf(opts.outWidth, opts.outHeight) / sample > maxSide * 2) sample *= 2
            val c2 = URL(url).openConnection() as HttpURLConnection
            c2.connectTimeout = 10_000; c2.readTimeout = 20_000
            val o2 = android.graphics.BitmapFactory.Options().apply { inSampleSize = sample }
            val bmp = c2.inputStream.use { android.graphics.BitmapFactory.decodeStream(it, null, o2) }
            bmp
        } catch (e: Exception) { null }
    }

    private fun httpGet(url: String, vararg headers: Pair<String, String>): String? {
        return try {
            val conn = URL(url).openConnection() as HttpURLConnection
            conn.connectTimeout = 15_000
            conn.readTimeout = 20_000
            for ((k, v) in headers) conn.setRequestProperty(k, v)
            conn.inputStream.bufferedReader().use { it.readText() }
        } catch (e: Exception) { null }
    }
}
