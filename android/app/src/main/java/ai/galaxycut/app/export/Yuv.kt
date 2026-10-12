package ai.galaxycut.app.export

import android.graphics.Bitmap
import android.media.Image
import java.nio.ByteBuffer

/**
 * Conversão YUV420 (Image do MediaCodec) ↔ Bitmap ARGB, lidando com
 * strides/pixelStrides variáveis dos codecs do aparelho.
 */
object Yuv {

    /** YUV_420_888 → ARGB_8888 (com rotação opcional 0/90/180/270). */
    fun imageToBitmap(img: Image, rotationDegrees: Int): Bitmap? {
        return try {
            val w = img.width
            val h = img.height
            val yP = img.planes[0]
            val uP = img.planes[1]
            val vP = img.planes[2]
            val yBuf = yP.buffer.duplicate()
            val uBuf = uP.buffer.duplicate()
            val vBuf = vP.buffer.duplicate()
            val yRow = yP.rowStride
            val yPix = yP.pixelStride
            val uRow = uP.rowStride
            val uPix = uP.pixelStride
            val vRow = vP.rowStride
            val vPix = vP.pixelStride

            val argb = IntArray(w * h)
            var p = 0
            for (y in 0 until h) {
                var yOff = y * yRow
                var uOff = (y / 2) * uRow
                var vOff = (y / 2) * vRow
                for (x in 0 until w) {
                    val yy = yBuf.get(yOff + x * yPix).toInt() and 0xFF
                    val uu = uBuf.get(uOff + (x / 2) * uPix).toInt() and 0xFF
                    val vv = vBuf.get(vOff + (x / 2) * vPix).toInt() and 0xFF
                    argb[p++] = yuvToArgb(yy, uu, vv)
                }
            }
            var bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            bmp.setPixels(argb, 0, w, 0, 0, w, h)
            if (rotationDegrees != 0) {
                val m = android.graphics.Matrix()
                m.postRotate(rotationDegrees.toFloat())
                val rotated = Bitmap.createBitmap(bmp, 0, 0, w, h, m, true)
                if (rotated != bmp) bmp.recycle()
                bmp = rotated
            }
            bmp
        } catch (e: Exception) {
            null
        }
    }

    private fun yuvToArgb(y: Int, u: Int, v: Int): Int {
        var r = (y + 1.402f * (v - 128)).toInt()
        var g = (y - 0.344136f * (u - 128) - 0.714136f * (v - 128)).toInt()
        var b = (y + 1.772f * (u - 128)).toInt()
        if (r < 0) r = 0 else if (r > 255) r = 255
        if (g < 0) g = 0 else if (g > 255) g = 255
        if (b < 0) b = 0 else if (b > 255) b = 255
        return 0xFF000000.toInt() or (r shl 16) or (g shl 8) or b
    }

    /** Escreve o Bitmap ARGB no input Image do encoder (YUV420 flexible). */
    fun bitmapToImage(bmp: Bitmap, img: Image): Boolean {
        return try {
            val w = bmp.width
            val h = bmp.height
            val argb = IntArray(w * h)
            bmp.getPixels(argb, 0, w, 0, 0, w, h)

            val yP = img.planes[0]
            val uP = img.planes[1]
            val vP = img.planes[2]
            val yBuf = yP.buffer
            val uBuf = uP.buffer
            val vBuf = vP.buffer
            yBuf.position(0); uBuf.position(0); vBuf.position(0)
            val yRow = yP.rowStride
            val yPix = yP.pixelStride
            val uRow = uP.rowStride
            val uPix = uP.pixelStride
            val vRow = vP.rowStride
            val vPix = vP.pixelStride

            // Y
            var p = 0
            for (y in 0 until h) {
                var off = y * yRow
                for (x in 0 until w) {
                    val px = argb[p++]
                    val r = (px shr 16) and 0xFF
                    val g = (px shr 8) and 0xFF
                    val b = px and 0xFF
                    val yy = ((66 * r + 129 * g + 25 * b + 128) shr 8) + 16
                    yBuf.put(off + x * yPix, yy.coerceIn(0, 255).toByte())
                }
            }
            // UV
            for (y in 0 until h step 2) {
                for (x in 0 until w step 2) {
                    val px = argb[y * w + x]
                    val r = (px shr 16) and 0xFF
                    val g = (px shr 8) and 0xFF
                    val b = px and 0xFF
                    val uu = (((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128).coerceIn(0, 255)
                    val vv = (((112 * r - 94 * g - 18 * b + 128) shr 8) + 128).coerceIn(0, 255)
                    val uOff = (y / 2) * uRow + (x / 2) * uPix
                    val vOff = (y / 2) * vRow + (x / 2) * vPix
                    uBuf.put(uOff, uu.toByte())
                    vBuf.put(vOff, vv.toByte())
                }
            }
            true
        } catch (e: Exception) {
            false
        }
    }
}
