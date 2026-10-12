package ai.galaxycut.app.export

import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Pipeline de áudio nativo: decodifica qualquer container → PCM float,
 * resample linear p/ 48k estéreo, encode AAC em MP4 e leitura/escrita WAV.
 */
object AudioPipeline {

    const val TARGET_SR = 48000
    const val TARGET_CH = 2

    /** PCM decodificado em 48k estéreo intercalado (L,R,L,R...). */
    class Pcm(val samples: FloatArray, val sampleRate: Int = TARGET_SR, val channels: Int = TARGET_CH) {
        val durationMs: Long get() = if (sampleRate <= 0) 0 else (samples.size / channels * 1000L) / sampleRate
    }

    /** Decodifica o trecho [inMs..outMs] da faixa de áudio do arquivo (vídeo ou áudio). */
    fun decodePcm(path: String, inMs: Long, outMs: Long): Pcm? {
        val extractor = MediaExtractor()
        val codec: MediaCodec
        val info = MediaCodec.BufferInfo()
        try {
            extractor.setDataSource(path)
            var track = -1
            var format: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val f = extractor.getTrackFormat(i)
                if (f.getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true) {
                    track = i; format = f; break
                }
            }
            if (track < 0 || format == null) return null
            val srcSr = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            val srcCh = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT).coerceIn(1, 2)
            extractor.selectTrack(track)
            if (inMs > 0) extractor.seekTo(inMs * 1000, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)

            val mime = format.getString(MediaFormat.KEY_MIME)!!
            codec = MediaCodec.createDecoderByType(mime)
            codec.configure(format, null, null, 0)
            codec.start()

            val out = ArrayList<ShortArray>(64)
            var totalShorts = 0
            var eosIn = false
            var eosOut = false
            val chunk = ByteArray(64 * 1024)

            while (!eosOut) {
                if (!eosIn) {
                    val inIdx = codec.dequeueInputBuffer(10_000)
                    if (inIdx >= 0) {
                        val buf = codec.getInputBuffer(inIdx)!!
                        val size = extractor.readSampleData(buf, 0)
                        if (size < 0 || extractor.sampleTime > outMs * 1000) {
                            codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            eosIn = true
                        } else {
                            val pts = extractor.sampleTime
                            val flags = extractor.sampleFlags
                            codec.queueInputBuffer(
                                inIdx, 0, size, pts,
                                if (flags and MediaExtractor.SAMPLE_FLAG_SYNC != 0) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0
                            )
                            extractor.advance()
                        }
                    }
                }
                val outIdx = codec.dequeueOutputBuffer(info, 10_000)
                when {
                    outIdx >= 0 -> {
                        val isEos = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
                        if (info.size > 0) {
                            val ob = codec.getOutputBuffer(outIdx)!!
                            ob.position(info.offset)
                            ob.limit(info.offset + info.size)
                            val shorts = ShortArray(info.size / 2)
                            ob.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(shorts)
                            out.add(shorts); totalShorts += shorts.size
                        }
                        codec.releaseOutputBuffer(outIdx, false)
                        if (isEos) eosOut = true
                    }
                    outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {}
                }
            }
            codec.stop(); codec.release()

            // junta tudo em FloatArray bruto
            val raw = FloatArray(totalShorts)
            var p = 0
            for (s in out) for (v in s) { raw[p++] = v / 32768f }

            // recorta [inMs..outMs] com precisão de amostra
            val startSample = (inMs * srcSr / 1000L).toInt().coerceAtLeast(0)
            val startIdx = startSample * srcCh
            if (startIdx >= raw.size) return Pcm(FloatArray(0))
            val lenShorts = raw.size - startIdx
            val cut = FloatArray(lenShorts)
            System.arraycopy(raw, startIdx, cut, 0, lenShorts)

            return toTarget(cut, srcSr, srcCh)
        } catch (e: Exception) {
            return null
        } finally {
            runCatching { extractor.release() }
        }
    }

    /** Converte PCM bruto (qualquer sr/ch) → 48k estéreo. */
    fun toTarget(raw: FloatArray, sr: Int, ch: Int): Pcm {
        if (raw.isEmpty()) return Pcm(FloatArray(0))
        // 1) normaliza canais p/ estéreo
        val st: FloatArray = when (ch) {
            1 -> FloatArray(raw.size * 2).also { o ->
                for (i in raw.indices) { o[2 * i] = raw[i]; o[2 * i + 1] = raw[i] }
            }
            2 -> raw
            else -> {
                val n = raw.size / ch
                FloatArray(n * 2).also { o ->
                    for (i in 0 until n) {
                        var l = 0f; var r = 0f
                        for (c in 0 until ch) { val v = raw[i * ch + c]; if (c == 0) l = v else r = v }
                        o[2 * i] = l; o[2 * i + 1] = r
                    }
                }
            }
        }
        // 2) resample linear p/ 48k
        if (sr == TARGET_SR) return Pcm(st)
        val nIn = st.size / 2
        val nOut = (nIn.toLong() * TARGET_SR / sr).toInt().coerceAtLeast(1)
        val out = FloatArray(nOut * 2)
        val step = nIn.toDouble() / nOut
        var pos = 0.0
        for (i in 0 until nOut) {
            val i0 = pos.toInt().coerceIn(0, nIn - 1)
            val i1 = (i0 + 1).coerceAtMost(nIn - 1)
            val f = (pos - i0).toFloat()
            out[2 * i] = st[2 * i0] + (st[2 * i1] - st[2 * i0]) * f
            out[2 * i + 1] = st[2 * i0 + 1] + (st[2 * i1 + 1] - st[2 * i0 + 1]) * f
            pos += step
        }
        return Pcm(out)
    }

    /**
     * v1.6.0 — codificador AAC em streaming: recebe janelas de PCM
     * (memória constante ~30 s) em vez de um master gigante. Vídeos longos
     * não estouram mais memória (causa de OutOfMemoryError no export).
     */
    class AacStreamWriter(private val outFile: File) {
        private val codec: MediaCodec
        private val muxer: MediaMuxer
        private val info = MediaCodec.BufferInfo()
        private var trackIdx = -1
        private var started = false
        private var ptsUs = 0L
        private var closed = false

        init {
            val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, TARGET_SR, TARGET_CH).apply {
                setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
                setInteger(MediaFormat.KEY_BIT_RATE, 128_000)
                setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 65536)
            }
            codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
            codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            codec.start()
            muxer = MediaMuxer(outFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        }

        /** Envia uma janela de PCM 48k estéreo intercalado. */
        fun feed(pcm: FloatArray) {
            if (closed || pcm.isEmpty()) return
            var inPos = 0
            val samplesPerChunk = 4096
            while (inPos < pcm.size) {
                val inIdx = codec.dequeueInputBuffer(10_000)
                if (inIdx < 0) { drain(endOfStream = false); continue }
                val buf = codec.getInputBuffer(inIdx) ?: continue
                buf.clear()
                val nCh = minOf(samplesPerChunk * 2, pcm.size - inPos)
                val sb = buf.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
                val shorts = ShortArray(nCh)
                for (i in 0 until nCh) {
                    val v = (pcm[inPos + i] * 32767f).toInt().coerceIn(-32768, 32767)
                    shorts[i] = v.toShort()
                }
                sb.put(shorts)
                codec.queueInputBuffer(inIdx, 0, nCh * 2, ptsUs, 0)
                ptsUs += (nCh / 2 * 1_000_000L) / TARGET_SR
                inPos += nCh
                drain(endOfStream = false)
            }
        }

        /** Fecha: EOS + drain + muxer.stop(). Devolve true se o arquivo é válido. */
        fun close(): Boolean {
            if (closed) return false
            closed = true
            return try {
                val inIdx = codec.dequeueInputBuffer(10_000)
                if (inIdx >= 0) codec.queueInputBuffer(inIdx, 0, 0, ptsUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                drain(endOfStream = true)
                runCatching { codec.stop() }
                muxer.stop()
                outFile.exists() && outFile.length() > 0
            } catch (e: Exception) {
                runCatching { outFile.delete() }
                false
            } finally {
                runCatching { codec.release() }
                runCatching { muxer.release() }
            }
        }

        fun abort() {
            if (closed) return
            closed = true
            runCatching { outFile.delete() }
            runCatching { codec.stop(); codec.release() }
            runCatching { muxer.stop(); muxer.release() }
        }

        private fun drain(endOfStream: Boolean) {
            while (true) {
                val outIdx = codec.dequeueOutputBuffer(info, if (endOfStream) 50_000 else 0)
                when {
                    outIdx >= 0 -> {
                        val chunk = codec.getOutputBuffer(outIdx) ?: continue
                        if (info.size > 0 && trackIdx >= 0 && started) {
                            muxer.writeSampleData(trackIdx, chunk, info)
                        }
                        codec.releaseOutputBuffer(outIdx, false)
                        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
                    }
                    outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        trackIdx = muxer.addTrack(codec.outputFormat)
                        muxer.start(); started = true
                    }
                    else -> if (!endOfStream) return
                }
            }
        }
    }

    /** Codifica PCM 48k estéreo → AAC num arquivo .m4a. Devolve null se falhar. */
    fun encodeAac(pcm: FloatArray, outFile: File): File? {
        if (pcm.isEmpty()) return null
        val codec: MediaCodec
        val muxer: MediaMuxer
        val info = MediaCodec.BufferInfo()
        var trackIdx = -1
        var started = false
        try {
            val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, TARGET_SR, TARGET_CH).apply {
                setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
                setInteger(MediaFormat.KEY_BIT_RATE, 128_000)
                setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 65536)
            }
            codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
            codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            codec.start()
            muxer = MediaMuxer(outFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)

            var inPos = 0
            var eosIn = false
            var eosOut = false
            var ptsUs = 0L
            val samplesPerChunk = 4096 // por canal

            while (!eosOut) {
                if (!eosIn) {
                    val inIdx = codec.dequeueInputBuffer(10_000)
                    if (inIdx >= 0) {
                        val buf = codec.getInputBuffer(inIdx)!!
                        buf.clear()
                        val nCh = minOf(samplesPerChunk * 2, pcm.size - inPos)
                        if (nCh <= 0) {
                            codec.queueInputBuffer(inIdx, 0, 0, ptsUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            eosIn = true
                        } else {
                            val sb = buf.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
                            val shorts = ShortArray(nCh)
                            for (i in 0 until nCh) {
                                val v = (pcm[inPos + i] * 32767f).toInt().coerceIn(-32768, 32767)
                                shorts[i] = v.toShort()
                            }
                            sb.put(shorts)
                            codec.queueInputBuffer(inIdx, 0, nCh * 2, ptsUs, 0)
                            ptsUs += (samplesPerChunk * 1_000_000L) / TARGET_SR
                            inPos += nCh
                        }
                    }
                }
                val outIdx = codec.dequeueOutputBuffer(info, 10_000)
                when {
                    outIdx >= 0 -> {
                        val chunk = codec.getOutputBuffer(outIdx)!!
                        if (info.size > 0 && trackIdx >= 0 && started) {
                            muxer.writeSampleData(trackIdx, chunk, info)
                        }
                        codec.releaseOutputBuffer(outIdx, false)
                        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) eosOut = true
                    }
                    outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        trackIdx = muxer.addTrack(codec.outputFormat)
                        muxer.start(); started = true
                    }
                }
            }
            codec.stop(); codec.release()
            muxer.stop(); muxer.release()
            return if (outFile.exists() && outFile.length() > 0) outFile else null
        } catch (e: Exception) {
            runCatching { outFile.delete() }
            return null
        }
    }

    // ---------- WAV ----------

    fun writeWav(pcm: FloatArray, sr: Int, ch: Int, outFile: File): Boolean {
        return try {
            val n = pcm.size
            val data = ByteArray(n * 2)
            for (i in 0 until n) {
                val v = (pcm[i] * 32767f).toInt().coerceIn(-32768, 32767).toShort().toInt()
                data[2 * i] = (v and 0xFF).toByte()
                data[2 * i + 1] = ((v shr 8) and 0xFF).toByte()
            }
            val header = ByteArray(44)
            val dataSize = data.size
            fun put32(off: Int, v: Int) { header[off] = (v and 0xFF).toByte(); header[off+1] = ((v shr 8) and 0xFF).toByte(); header[off+2] = ((v shr 16) and 0xFF).toByte(); header[off+3] = ((v shr 24) and 0xFF).toByte() }
            fun put16(off: Int, v: Int) { header[off] = (v and 0xFF).toByte(); header[off+1] = ((v shr 8) and 0xFF).toByte() }
            header[0]='R'.code.toByte(); header[1]='I'.code.toByte(); header[2]='F'.code.toByte(); header[3]='F'.code.toByte()
            put32(4, 36 + dataSize)
            header[8]='W'.code.toByte(); header[9]='A'.code.toByte(); header[10]='V'.code.toByte(); header[11]='E'.code.toByte()
            header[12]='f'.code.toByte(); header[13]='m'.code.toByte(); header[14]='t'.code.toByte(); header[15]=' '.code.toByte()
            put32(16, 16); put16(20, 1); put16(22, ch)
            put32(24, sr); put32(28, sr * ch * 2); put16(32, ch * 2); put16(34, 16)
            header[36]='d'.code.toByte(); header[37]='a'.code.toByte(); header[38]='t'.code.toByte(); header[39]='a'.code.toByte()
            put32(40, dataSize)
            outFile.outputStream().use { it.write(header); it.write(data) }
            true
        } catch (e: Exception) {
            false
        }
    }

    /** Lê WAV 16-bit (mono/estéreo) → Pcm 48k estéreo. */
    fun readWav(file: File): Pcm? {
        return try {
            val bytes = file.readBytes()
            if (bytes.size < 44) return null
            // localiza chunk "data"
            var off = 12
            var dataOff = -1; var dataLen = 0
            var fmtSr = 44100; var fmtCh = 2
            while (off + 8 <= bytes.size) {
                val id = String(bytes, off, 4, Charsets.US_ASCII)
                val len = (bytes[off+4].toInt() and 0xFF) or ((bytes[off+5].toInt() and 0xFF) shl 8) or
                          ((bytes[off+6].toInt() and 0xFF) shl 16) or ((bytes[off+7].toInt() and 0xFF) shl 24)
                if (id == "fmt ") {
                    fmtCh = (bytes[off+10].toInt() and 0xFF) or ((bytes[off+11].toInt() and 0xFF) shl 8)
                    fmtSr = (bytes[off+12].toInt() and 0xFF) or ((bytes[off+13].toInt() and 0xFF) shl 8) or
                            ((bytes[off+14].toInt() and 0xFF) shl 16) or ((bytes[off+15].toInt() and 0xFF) shl 24)
                } else if (id == "data") { dataOff = off + 8; dataLen = minOf(len, bytes.size - dataOff); break }
                off += 8 + len + (len and 1)
            }
            if (dataOff < 0 || dataLen <= 0) return null
            val n = dataLen / 2
            val raw = FloatArray(n)
            for (i in 0 until n) {
                val lo = bytes[dataOff + 2 * i].toInt() and 0xFF
                val hi = bytes[dataOff + 2 * i + 1].toInt()
                raw[i] = ((hi shl 8) or lo).toShort() / 32768f
            }
            toTarget(raw, fmtSr, fmtCh.coerceIn(1, 2))
        } catch (e: Exception) {
            null
        }
    }

    /** Mixa fonte no master a partir de offsetMs (com clamp). */
    fun mixInto(master: FloatArray, src: FloatArray, offsetMs: Long) {
        val start = ((offsetMs * TARGET_SR) / 1000L).toInt() * 2
        val maxLen = minOf(src.size, master.size - start)
        if (maxLen <= 0) return
        for (i in 0 until maxLen) master[start + i] += src[i]
    }
}
