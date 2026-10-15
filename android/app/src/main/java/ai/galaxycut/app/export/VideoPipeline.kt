package ai.galaxycut.app.export

import android.graphics.Bitmap
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import java.io.File
import java.nio.ByteBuffer

/**
 * Pipeline de vídeo nativo (MediaCodec puro, sem Transformer):
 * - VideoFrameReader: decodifica frames [inUs..outUs] com rotação aplicada
 * - H264Writer: codifica Bitmaps + timestamps em um MP4 via MediaMuxer
 * Tudo com try/finally e drain correto de EOS — sem crash de codec.
 */
object VideoPipeline {

    const val FPS = 30
    const val FRAME_DUR_US = 33_367L

    /** Frame decodificado (bitmap já rotacionado conforme metadados do arquivo). */
    class Frame(val bitmap: Bitmap, val ptsUs: Long)

    /** Decodificador sequencial de um trecho de vídeo. */
    class VideoFrameReader(path: String, startUs: Long, endUs: Long, maxDim: Int = 1280) :
        Iterator<Frame> {

        private val extractor = android.media.MediaExtractor()
        private val codec: MediaCodec
        private val bufferInfo = MediaCodec.BufferInfo()
        private var nextFrame: Frame? = null
        private var eosInput = false
        private var eosOutput = false
        private val endUs: Long

        init {
            extractor.setDataSource(path)
            var track = -1
            var format: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val f = extractor.getTrackFormat(i)
                if (f.getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true) {
                    track = i; format = f; break
                }
            }
            if (track < 0 || format == null) throw IllegalArgumentException("sem faixa de vídeo: $path")
            extractor.selectTrack(track)
            this.endUs = endUs
            if (startUs > 0) extractor.seekTo(startUs, android.media.MediaExtractor.SEEK_TO_PREVIOUS_SYNC)

            val mime = format.getString(MediaFormat.KEY_MIME)!!
            codec = MediaCodec.createDecoderByType(mime)
            codec.configure(format, null, null, 0)
            codec.start()
        }

        override fun hasNext(): Boolean {
            if (nextFrame != null) return true
            if (eosOutput) return false
            nextFrame = pullNext()
            return nextFrame != null
        }

        override fun next(): Frame {
            val f = nextFrame ?: pullNext() ?: throw IllegalStateException("fim dos frames")
            nextFrame = null
            return f
        }

        private fun pullNext(): Frame? {
            while (!eosOutput) {
                if (!eosInput) {
                    val inIdx = codec.dequeueInputBuffer(10_000)
                    if (inIdx >= 0) {
                        val buf = codec.getInputBuffer(inIdx)!!
                        val size = extractor.readSampleData(buf, 0)
                        if (size < 0 || extractor.sampleTime > endUs + 1_000_000) {
                            codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            eosInput = true
                        } else {
                            val pts = extractor.sampleTime
                            val flags = extractor.sampleFlags
                            codec.queueInputBuffer(
                                inIdx, 0, size, pts,
                                if (flags and android.media.MediaExtractor.SAMPLE_FLAG_SYNC != 0)
                                    MediaCodec.BUFFER_FLAG_KEY_FRAME else 0
                            )
                            extractor.advance()
                        }
                    }
                }
                val outIdx = codec.dequeueOutputBuffer(bufferInfo, 10_000)
                when {
                    outIdx >= 0 -> {
                        val pts = bufferInfo.presentationTimeUs
                        val isEos = bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
                        if (!isEos && bufferInfo.size > 0 && pts in 0..endUs) {
                            val img = codec.getOutputImage(outIdx)
                            if (img != null) {
                                val bmp = Yuv.imageToBitmap(img, rotation)
                                img.close()
                                codec.releaseOutputBuffer(outIdx, false)
                                if (bmp != null) {
                                    val scaled = MediaLibraryLite.scaleDown(bmp, maxDimPrivate)
                                    if (scaled !== bmp) bmp.recycle()
                                    return Frame(scaled, pts)
                                }
                            } else {
                                codec.releaseOutputBuffer(outIdx, false)
                            }
                        } else {
                            codec.releaseOutputBuffer(outIdx, false)
                        }
                        if (isEos) eosOutput = true
                    }
                    outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        rotation = codec.outputFormat.getInteger(MediaFormat.KEY_ROTATION, 0)
                    }
                }
            }
            return null
        }

        private var rotation = 0
        private val maxDimPrivate = maxDim

        fun close() {
            runCatching { codec.stop() }
            runCatching { codec.release() }
            runCatching { extractor.release() }
        }
    }

    /** Escrita H264: addBitmap com pts; finaliza com stop() → MP4 válido. v1.7.0: fps configurável. */
    class H264Writer(outFile: File, width: Int, height: Int, bitrateBps: Int, fps: Int = FPS) {
        private val muxer = MediaMuxer(outFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        private val codec: MediaCodec
        private val info = MediaCodec.BufferInfo()
        private var trackIdx = -1
        private var muxerStarted = false

        init {
            val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
                setInteger(MediaFormat.KEY_BIT_RATE, bitrateBps)
                setInteger(MediaFormat.KEY_FRAME_RATE, fps.coerceIn(15, 120))
                setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
            }
            codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            codec.start()
        }

        /** Codifica um frame; retorna false se o codec não suportou (sem crash). */
        fun write(bitmap: Bitmap, ptsUs: Long): Boolean {
            return try {
                val inIdx = codec.dequeueInputBuffer(50_000)
                if (inIdx < 0) return true // volta depois; não perde o frame logicamente (drain abaixo)
                val img = codec.getInputImage(inIdx)
                if (img == null) {
                    codec.queueInputBuffer(inIdx, 0, 0, 0, 0)
                    return false
                }
                if (img.width != bitmap.width || img.height != bitmap.height) return false
                if (!Yuv.bitmapToImage(bitmap, img)) return false
                codec.queueInputBuffer(inIdx, 0, 0, ptsUs, 0)
                drain(endOfStream = false)
                true
            } catch (e: Exception) {
                false
            }
        }

        /** Encerra: EOS + drain + muxer.stop(). Devolve true se o arquivo ficou válido. */
        fun finish(): Boolean {
            return try {
                val inIdx = codec.dequeueInputBuffer(50_000)
                if (inIdx >= 0) codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                drain(endOfStream = true)
                codec.stop()
                muxer.stop()
                true
            } catch (e: Exception) {
                false
            } finally {
                runCatching { codec.release() }
                runCatching { muxer.release() }
            }
        }

        fun abort() {
            runCatching { codec.stop() }
            runCatching { codec.release() }
            runCatching { muxer.release() }
        }

        private fun drain(endOfStream: Boolean) {
            while (true) {
                val outIdx = codec.dequeueOutputBuffer(info, if (endOfStream) 50_000 else 10_000)
                when {
                    outIdx >= 0 -> {
                        val chunk = codec.getOutputBuffer(outIdx) ?: continue
                        if (info.size > 0 && trackIdx >= 0 && muxerStarted) {
                            muxer.writeSampleData(trackIdx, chunk, info)
                        }
                        codec.releaseOutputBuffer(outIdx, false)
                        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
                    }
                    outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        trackIdx = muxer.addTrack(codec.outputFormat)
                        muxer.start()
                        muxerStarted = true
                    }
                    else -> if (!endOfStream) return // TRY_AGAIN: sai para o próximo frame
                }
            }
        }
    }

    /** Utilitários de bitmap compartilhados (evita dependência de classes de UI). */
    object MediaLibraryLite {
        fun scaleDown(bmp: Bitmap, maxDim: Int): Bitmap {
            val scale = maxDim.toFloat() / maxOf(bmp.width, bmp.height)
            if (scale >= 1f) return bmp
            return Bitmap.createScaledBitmap(
                bmp,
                (bmp.width * scale).toInt().coerceAtLeast(1),
                (bmp.height * scale).toInt().coerceAtLeast(1), true
            )
        }
    }
}
