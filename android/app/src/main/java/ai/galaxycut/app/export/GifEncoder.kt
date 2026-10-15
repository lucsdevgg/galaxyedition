package ai.galaxycut.app.export

import android.graphics.Bitmap
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream

/**
 * v1.7.0 — codificador GIF89a puro Kotlin (sem dependências):
 * - paleta global de 256 cores via median-cut
 * - dithering ordenado (Bayer 4x4) para suavizar gradientes
 * - LZW clássico GIF
 * Suficiente para trechos curtos (stickers, loops, prévias).
 */
object GifEncoder {

    /**
     * Codificador em STREAMING (memória constante): paleta calculada a partir
     * de até ~10 frames de amostra, depois cada frame é indexado e escrito
     * um de cada vez — não guarda o vídeo inteiro em RAM.
     */
    class StreamingGif(outFile: File, w: Int, h: Int, sampleFrames: List<Bitmap>) {
        private val fos = FileOutputStream(outFile)
        private val palette: IntArray
        private val indexFn: (Int, Int, Int) -> Int

        init {
            val (pal, fn) = buildPalette(if (sampleFrames.isEmpty())
                listOf(Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888)) else sampleFrames)
            palette = pal; indexFn = fn
            fos.write("GIF89a".toByteArray())
            writeShort(fos, w); writeShort(fos, h)
            fos.write(0xF7); fos.write(0); fos.write(0)
            for (c in palette) {
                fos.write((c shr 16) and 0xFF); fos.write((c shr 8) and 0xFF); fos.write(c and 0xFF)
            }
            for (i in palette.size until 256) { fos.write(0); fos.write(0); fos.write(0) }
            // loop infinito
            fos.write(0x21); fos.write(0xFF); fos.write(11)
            fos.write("NETSCAPE2.0".toByteArray())
            fos.write(3); fos.write(1); writeShort(fos, 0); fos.write(0)
        }

        fun addFrame(bmp: Bitmap, delayCs: Int = 8) {
            fos.write(0x21); fos.write(0xF9); fos.write(4)
            fos.write(0x04)
            writeShort(fos, delayCs.coerceIn(2, 600))
            fos.write(0); fos.write(0)
            fos.write(0x2C)
            writeShort(fos, 0); writeShort(fos, 0)
            writeShort(fos, bmp.width); writeShort(fos, bmp.height)
            fos.write(0)
            val indexed = indexFrame(bmp, palette, indexFn)
            writeLzw(fos, indexed, bmp.width, bmp.height)
        }

        fun finish(): Boolean = try {
            fos.write(0x3B)
            fos.flush(); fos.close()
            true
        } catch (e: Exception) {
            runCatching { fos.close() }
            false
        }
    }

    /** Encode bitframes ARGB com delay ms por frame. */
    fun encode(frames: List<Bitmap>, delayMs: Int, outFile: File): Boolean {
        if (frames.isEmpty()) return false
        val w = frames[0].width; val h = frames[0].height
        try {
            FileOutputStream(outFile).use { fos ->
                // Header
                fos.write("GIF89a".toByteArray())
                writeShort(fos, w); writeShort(fos, h)
                // LSD: GCT flag, color res, sort, size = 7 (256 cores)
                fos.write(0xF7)
                fos.write(0) // background
                fos.write(0) // aspect

                // ---- paleta global por median-cut sobre amostra dos frames ----
                val (palette, indexFn) = buildPalette(frames)
                for (c in palette) {
                    fos.write((c shr 16) and 0xFF); fos.write((c shr 8) and 0xFF); fos.write(c and 0xFF)
                }
                // preenche até 256 entradas
                for (i in palette.size until 256) { fos.write(0); fos.write(0); fos.write(0) }

                // NETSCAPE loop infinito
                fos.write(0x21); fos.write(0xFF); fos.write(11)
                fos.write("NETSCAPE2.0".toByteArray())
                fos.write(3); fos.write(1); writeShort(fos, 0); fos.write(0)

                val delayCs = (delayMs / 10).coerceIn(2, 600)
                for (frame in frames) {
                    // GCE
                    fos.write(0x21); fos.write(0xF9); fos.write(4)
                    fos.write(0x04) // disposal = none (03?) — 0x04 = disposal 1 (do not dispose)
                    writeShort(fos, delayCs)
                    fos.write(0); fos.write(0)
                    // Image descriptor
                    fos.write(0x2C)
                    writeShort(fos, 0); writeShort(fos, 0); writeShort(fos, w); writeShort(fos, h)
                    fos.write(0) // sem LCT
                    // dados LZW
                    val indexed = indexFrame(frame, palette, indexFn)
                    writeLzw(fos, indexed, w, h)
                }
                fos.write(0x3B)
            }
            return outFile.length() > 100
        } catch (e: Exception) {
            runCatching { outFile.delete() }
            return false
        }
    }

    private fun writeShort(fos: FileOutputStream, v: Int) {
        fos.write(v and 0xFF); fos.write((v shr 8) and 0xFF)
    }

    // ---------------- paleta (median-cut) ----------------

    private class Box(val pixels: MutableList<Int>) {
        fun split(): Pair<Box, Box>? {
            if (pixels.size < 2) return null
            // canal de maior variação
            var minR = 255; var maxR = 0; var minG = 255; var maxG = 0; var minB = 255; var maxB = 0
            for (p in pixels) {
                val r = (p shr 16) and 0xFF; val g = (p shr 8) and 0xFF; val b = p and 0xFF
                if (r < minR) minR = r; if (r > maxR) maxR = r
                if (g < minG) minG = g; if (g > maxG) maxG = g
                if (b < minB) minB = b; if (b > maxB) maxB = b
            }
            val rangeR = maxR - minR; val rangeG = maxG - minG; val rangeB = maxB - minB
            val ch = when (maxOf(rangeR, rangeG, rangeB)) {
                rangeR -> 0; rangeG -> 1; else -> 2
            }
            pixels.sortBy { p ->
                when (ch) { 0 -> (p shr 16) and 0xFF; 1 -> (p shr 8) and 0xFF; else -> p and 0xFF }
            }
            val mid = pixels.size / 2
            val a = Box(pixels.subList(0, mid).toMutableList())
            val b = Box(pixels.subList(mid, pixels.size).toMutableList())
            return a to b
        }

        fun avg(): Int {
            var sr = 0L; var sg = 0L; var sb = 0L
            for (p in pixels) { sr += (p shr 16) and 0xFF; sg += (p shr 8) and 0xFF; sb += p and 0xFF }
            val n = pixels.size.coerceAtLeast(1)
            return ((sr / n).toInt() shl 16) or ((sg / n).toInt() shl 8) or (sb / n).toInt()
        }
    }

    private fun buildPalette(frames: List<Bitmap>): Pair<IntArray, (Int, Int, Int) -> Int> {
        // amostra pixels
        val samples = mutableListOf<Int>()
        val step = maxOf(1, frames.size / 6)
        for (fi in frames.indices step step) {
            val bmp = frames[fi]
            val w = bmp.width; val h = bmp.height
            val total = w * h
            val stride = maxOf(1, total / 4000)
            val px = IntArray(total)
            bmp.getPixels(px, 0, w, 0, 0, w, h)
            var i = 0
            while (i < total) { samples.add(px[i]); i += stride }
        }
        // median-cut até 256 caixas
        val boxes = ArrayDeque<Box>()
        boxes.add(Box(samples))
        val palette = mutableListOf<Int>()
        while (boxes.isNotEmpty() && palette.size < 256) {
            val box = boxes.removeFirst()
            if (box.pixels.isEmpty()) continue
            if (box.pixels.size > 8 && palette.size + boxes.size < 250) {
                val split = box.split()
                if (split != null) { boxes.addLast(split.first); boxes.addLast(split.second); continue }
            }
            palette.add(box.avg())
        }
        if (palette.isEmpty()) palette.add(0xFF000000.toInt())
        val arr = palette.toIntArray()

        // lookup rápido: mapa quantizado 5bits/canal -> índice (cache)
        val cache = HashMap<Int, Int>(1 shl 15)
        val indexFn: (Int, Int, Int) -> Int = { r, g, b ->
            val key = ((r shr 3) shl 10) or ((g shr 3) shl 5) or (b shr 3)
            cache.getOrPut(key) { nearest(arr, r, g, b) }
        }
        return Pair(arr, indexFn)
    }

    private fun nearest(palette: IntArray, r: Int, g: Int, b: Int): Int {
        var best = 0; var bestD = Int.MAX_VALUE
        for (i in palette.indices) {
            val p = palette[i]
            val dr = r - ((p shr 16) and 0xFF)
            val dg = g - ((p shr 8) and 0xFF)
            val db = b - (p and 0xFF)
            val d = dr * dr * 2 + dg * dg * 3 + db * db
            if (d < bestD) { bestD = d; best = i }
        }
        return best
    }

    private val bayer = arrayOf(
        intArrayOf(0, 8, 2, 10), intArrayOf(12, 4, 14, 6),
        intArrayOf(3, 11, 1, 9), intArrayOf(15, 7, 13, 5))

    private fun indexFrame(bmp: Bitmap, palette: IntArray, indexFn: (Int, Int, Int) -> Int): ByteArray {
        val w = bmp.width; val h = bmp.height
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        val out = ByteArray(w * h)
        for (y in 0 until h) {
            for (x in 0 until w) {
                val p = px[y * w + x]
                val d = (bayer[y and 3][x and 3] - 8) * 2 // dithering leve
                val r = (redOf(p) + d).coerceIn(0, 255)
                val g = (greenOf(p) + d).coerceIn(0, 255)
                val b = (blueOf(p) + d).coerceIn(0, 255)
                out[y * w + x] = indexFn(r, g, b).toByte()
            }
        }
        return out
    }

    private fun redOf(p: Int) = (p shr 16) and 0xFF
    private fun greenOf(p: Int) = (p shr 8) and 0xFF
    private fun blueOf(p: Int) = p and 0xFF

    // ---------------- LZW GIF ----------------

    private fun writeLzw(fos: FileOutputStream, indexed: ByteArray, w: Int, h: Int) {
        val minCodeSize = 8
        fos.write(minCodeSize)
        val clearCode = 1 shl minCodeSize
        val eoiCode = clearCode + 1

        val outBits = BitWriter()
        var codeSize = minCodeSize + 1
        var dictSize = eoiCode + 1

        // dicionário: mapa sequência -> código (representa por (prefixo<<8)|k)
        val dict = HashMap<Int, Int>(1 shl 14)

        fun resetDict() {
            dict.clear()
            codeSize = minCodeSize + 1
            dictSize = eoiCode + 1
        }
        outBits.write(clearCode, codeSize)
        resetDict()

        var prefix = -1
        val n = w * h
        for (i in 0 until n) {
            val k = indexed[i].toInt() and 0xFF
            if (prefix < 0) { prefix = k; continue }
            val key = (prefix shl 8) or k
            val found = dict[key]
            if (found != null) {
                prefix = found
            } else {
                outBits.write(prefix, codeSize)
                if (dictSize < 4096) {
                    dict[key] = dictSize
                    if (dictSize == (1 shl codeSize) && codeSize < 12) codeSize++
                    dictSize++
                }
                if (dictSize >= 4095) {
                    outBits.write(clearCode, codeSize)
                    resetDict()
                }
                prefix = k
            }
        }
        if (prefix >= 0) outBits.write(prefix, codeSize)
        outBits.write(eoiCode, codeSize)
        outBits.flushTo(fos)
    }

    private class BitWriter {
        private val buf = ByteArrayOutputStream()
        private var cur = 0
        private var nBits = 0

        fun write(code: Int, size: Int) {
            cur = cur or (code shl nBits)
            nBits += size
            while (nBits >= 8) {
                buf.write(cur and 0xFF)
                cur = cur shr 8
                nBits -= 8
            }
        }

        fun flushTo(fos: FileOutputStream) {
            if (nBits > 0) { buf.write(cur and 0xFF); cur = 0; nBits = 0 }
            val data = buf.toByteArray()
            // sub-blocos de até 255 bytes
            var off = 0
            while (off < data.size) {
                val len = minOf(255, data.size - off)
                fos.write(len)
                fos.write(data, off, len)
                off += len
            }
            fos.write(0) // block terminator
        }
    }
}
