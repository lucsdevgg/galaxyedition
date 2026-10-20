// GalaxyCut — motor de exportação OFFLINE (quadro a quadro, mais rápido que
// tempo real). Substituiu a gravação em tempo real (MediaRecorder) do v6:
//  - 30s de vídeo NÃO leva mais 30s: o app renderiza cada quadro no canvas e
//    codifica com a GPU/plataforma (WebCodecs) na velocidade que o PC aguentar;
//  - NADA de "mídia não carregada" queimado no vídeo final: cada quadro só é
//    codificado DEPOIS do seek do vídeo terminar de verdade;
//  - a proporção do projeto é respeitada em QUALQUER resolução de saída
//    (o espaço do projeto é escalado pro canvas de exportação);
//  - dá pra cancelar, mostra quadro atual + tempo estimado e não trava a UI
//    (cede o fôlego pro navegador entre lotes de quadros).
// Fallback: se o navegador não tiver WebCodecs (raro — Chrome 94+/Electron
// têm), o Exporter cai no caminho antigo de tempo real.
"use client";
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.offlineSupported = offlineSupported;
exports.offlineOutputSize = offlineOutputSize;
exports.renderAudioMix = renderAudioMix;
exports.exportOffline = exportOffline;
const mp4_muxer_1 = require("mp4-muxer");
const webm_muxer_1 = require("webm-muxer");
const store_1 = require("./store");
const media_1 = require("./media");
const render_1 = require("./render");
const types_1 = require("./types");
const WC = typeof window !== "undefined" ? window : {};
/** WebCodecs existe neste navegador? */
function offlineSupported() {
    return !!(WC.VideoEncoder && WC.VideoFrame && typeof WC.VideoEncoder === "function");
}
// ---------- dimensões de saída (mesma regra do exporter: qualidade = menor lado) ----------
function offlineOutputSize(project, shortSide) {
    const aspect = project.width / project.height;
    let W;
    let H;
    if (aspect >= 1) {
        H = shortSide;
        W = Math.round((H * aspect) / 2) * 2;
    }
    else {
        W = shortSide;
        H = Math.round(W / aspect / 2) * 2;
    }
    return { W: Math.max(2, W), H: Math.max(2, H) };
}
function h264Level(W, H) {
    const px = W * H;
    if (px <= 1280 * 720)
        return "avc1.64001f"; // High 3.1
    if (px <= 1920 * 1080)
        return "avc1.640028"; // High 4.0
    if (px <= 3840 * 2160)
        return "avc1.640033"; // High 5.1
    return "avc1.640034"; // High 5.2 (8K)
}
function videoCodecCandidates(format, W, H) {
    if (format === "mp4") {
        const l = h264Level(W, H);
        return [
            { webcodecs: l, muxer: "avc" },
            { webcodecs: l.replace("6400", "4d00"), muxer: "avc" }, // Main
            { webcodecs: "avc1.420028", muxer: "avc" }, // Baseline
            { webcodecs: "avc1.42001f", muxer: "avc" }, // Baseline 3.1
            { webcodecs: "vp09.00.10.08", muxer: "vp9" }, // último recurso: VP9 dentro de MP4
        ];
    }
    if (format === "webm9")
        return [{ webcodecs: "vp09.00.10.08", muxer: "V_VP9" }];
    return [{ webcodecs: "vp8", muxer: "V_VP8" }];
}
async function pickVideoCodec(format, W, H, fps, bitrate) {
    for (const cand of videoCodecCandidates(format, W, H)) {
        try {
            const support = await WC.VideoEncoder.isConfigSupported({
                codec: cand.webcodecs,
                width: W,
                height: H,
                bitrate,
                framerate: fps,
            });
            if (support?.supported)
                return cand;
        }
        catch {
            /* tenta o próximo */
        }
    }
    return null;
}
// ---------- mix de áudio offline (determinístico, sem tempo real) ----------
/** Mistura TODOS os clipes com som numa OfflineAudioContext e devolve o buffer. */
async function renderAudioMix(duration, onProgress) {
    const { clips, tracks } = store_1.useProject.getState();
    const withSound = clips.filter((c) => c.kind === "video" || c.kind === "audio");
    const audible = withSound.filter((c) => {
        const track = tracks.find((t) => t.id === c.trackId);
        return !c.muted && !track?.muted && (c.volume ?? 1) > 0.001;
    });
    if (!audible.length)
        return null;
    const AC = window.AudioContext;
    const probe = new AC();
    const OAC = window.OfflineAudioContext;
    const off = new OAC(2, Math.max(1, Math.ceil(duration * 48000)), 48000);
    const decoded = new Map();
    const uniqueIds = [...new Set(audible.map((c) => c.mediaId).filter(Boolean))];
    let done = 0;
    for (const mediaId of uniqueIds) {
        const blob = media_1.registry.getBlob(mediaId);
        if (!blob) {
            decoded.set(mediaId, null);
            continue;
        }
        try {
            const arr = await blob.slice(0).arrayBuffer();
            const buf = await probe.decodeAudioData(arr);
            decoded.set(mediaId, buf);
        }
        catch {
            // Fallback: se for vídeo e decodeAudioData direto falhar em containers complexos, tenta extrair via elemento de mídia
            try {
                const url = media_1.registry.getUrl(mediaId);
                if (url) {
                    const resp = await fetch(url);
                    const buf = await probe.decodeAudioData(await resp.arrayBuffer());
                    decoded.set(mediaId, buf);
                }
                else {
                    decoded.set(mediaId, null);
                }
            }
            catch {
                decoded.set(mediaId, null);
            }
        }
        done++;
        onProgress?.(done / uniqueIds.length);
    }
    void probe.close();
    for (const c of audible) {
        const buf = c.mediaId ? decoded.get(c.mediaId) : null;
        if (!buf)
            continue;
        const src = off.createBufferSource();
        src.buffer = buf;
        const speed = Math.max(0.0625, Math.min(16, c.speed || 1));
        src.playbackRate.value = speed;
        const gain = off.createGain();
        const g0 = Math.max(0.0001, c.volume ?? 1);
        const start = Math.max(0, c.start);
        const end = (0, types_1.clipEnd)(c);
        gain.gain.setValueAtTime(c.fadeIn > 0 ? 0.0001 : g0, start);
        if (c.fadeIn > 0)
            gain.gain.linearRampToValueAtTime(g0, start + Math.min(c.fadeIn, c.duration));
        if (c.fadeOut > 0) {
            gain.gain.setValueAtTime(g0, Math.max(start, end - c.fadeOut));
            gain.gain.linearRampToValueAtTime(0.0001, end);
        }
        src.connect(gain).connect(off.destination);
        const offsetInBuf = Math.max(0, Math.min(buf.duration - 0.01, c.inPoint || 0));
        const durInBuf = Math.max(0.01, Math.min(buf.duration - offsetInBuf, c.duration * speed));
        src.start(start, offsetInBuf, durInBuf);
    }
    return off.startRendering();
}
function makeExportEl(kind, mediaId) {
    const url = media_1.registry.getUrl(mediaId);
    if (!url)
        return null;
    if (kind === "image") {
        const img = new Image();
        img.src = url;
        return img;
    }
    const v = document.createElement("video");
    v.src = url;
    v.preload = "auto";
    v.muted = true; // o som vem do mix offline — export não toca nada
    v.playsInline = true;
    void v.load();
    return v;
}
function elementReady(el) {
    if (el instanceof HTMLImageElement)
        return el.complete && el.naturalWidth > 0;
    return el.readyState >= 2 && el.videoWidth > 0;
}
function waitForElement(el, timeoutMs) {
    if (elementReady(el))
        return Promise.resolve();
    return new Promise((resolve) => {
        let done = false;
        const fin = () => {
            if (done)
                return;
            done = true;
            el.removeEventListener("loadeddata", fin);
            el.removeEventListener("error", fin);
            clearTimeout(timer);
            resolve();
        };
        const timer = setTimeout(fin, timeoutMs);
        if (el instanceof HTMLImageElement) {
            el.addEventListener("load", fin, { once: true });
            el.addEventListener("error", fin, { once: true });
        }
        else {
            el.addEventListener("loadeddata", fin, { once: true });
            el.addEventListener("error", fin, { once: true });
        }
    });
}
/** Põe o vídeo EXATAMENTE no tempo pedido (espera o seeked de verdade). */
function seekVideo(v, time) {
    const target = Math.max(0, Math.min((v.duration || time) - 0.001, time));
    if (Math.abs(v.currentTime - target) < 0.002 && v.readyState >= 2)
        return Promise.resolve();
    return new Promise((resolve) => {
        let done = false;
        const fin = () => {
            if (done)
                return;
            done = true;
            v.removeEventListener("seeked", fin);
            clearTimeout(timer);
            resolve();
        };
        // teto de segurança: PC fraco não pode travar a exportação inteira num seek
        const timer = setTimeout(fin, 4000);
        v.addEventListener("seeked", fin, { once: true });
        try {
            v.currentTime = target;
        }
        catch {
            fin();
        }
    });
}
// ---------- o motor ----------
async function exportOffline(opts) {
    if (!offlineSupported())
        throw new Error("WebCodecs indisponível");
    const { project, tracks, clips } = store_1.useProject.getState();
    const effectiveDur = (0, store_1.computeEffectiveDuration)(clips, tracks);
    const duration = opts.duration && opts.duration > 0 ? opts.duration : effectiveDur;
    if (duration <= 0)
        throw new Error("Timeline vazia — adicione mídia antes de exportar.");
    const cancelled = () => !!opts.cancel?.cancelled;
    const throwIfCancelled = () => {
        if (cancelled())
            throw new Error("exportação cancelada");
    };
    const { W, H } = offlineOutputSize(project, opts.shortSide);
    const fps = opts.fps;
    // ---- 1) codecs ----
    onProgress0(opts, 0.01, { stage: "prepare" });
    const vPick = await pickVideoCodec(opts.format, W, H, fps, opts.bitrate);
    if (!vPick)
        throw new Error("no-offline-codec"); // exporter cai no tempo real
    // ---- 2) monta o pool de elementos e espera todos carregarem ----
    const pools = new Map(); // mediaId
    const bindings = new Map(); // clipId
    const elKind = (c) => (c.kind === "image" ? "image" : "video");
    const needed = clips.filter((c) => (c.kind === "video" || c.kind === "image") && c.mediaId && !c.videoHidden);
    // mídia ausente/indecodificável → erro ANTES de começar (nada de placeholder no vídeo)
    for (const c of needed) {
        const meta = store_1.useProject.getState().media.find((m) => m.id === c.mediaId);
        if (!meta || !media_1.registry.hasBlob(c.mediaId)) {
            throw new Error(`Mídia “${meta?.name ?? c.mediaId}” não está carregada — reimporte o arquivo antes de exportar.`);
        }
    }
    const getEl = (c) => {
        let bound = bindings.get(c.id);
        if (bound)
            return bound;
        const pool = pools.get(c.mediaId) ?? { free: [], all: [] };
        pools.set(c.mediaId, pool);
        bound = pool.free.pop();
        let fresh = false;
        if (!bound) {
            bound = makeExportEl(elKind(c), c.mediaId) ?? undefined;
            fresh = true;
        }
        if (!bound)
            return null;
        if (fresh) {
            pool.all.push(bound);
            bound.__gcMedia = c.mediaId; // pro retorno ao pool / limpeza
        }
        bindings.set(c.id, bound);
        return bound;
    };
    // pré-carrega 1 elemento por mídia (o resto nasce sob demanda, quando 2 clipes
    // do mesmo arquivo se sobrepõem)
    let prepared = 0;
    const mediaIds = [...new Set(needed.map((c) => c.mediaId))];
    const metas = store_1.useProject.getState().media;
    for (const mediaId of mediaIds) {
        throwIfCancelled();
        const kind = metas.find((m) => m.id === mediaId)?.kind === "image" ? "image" : "video";
        const pool = pools.get(mediaId) ?? { free: [], all: [] };
        pools.set(mediaId, pool);
        const el = pool.all[0] ?? makeExportEl(kind, mediaId);
        if (!el)
            continue;
        if (!pool.all.includes(el)) {
            pool.all.push(el);
            el.__gcMedia = mediaId;
        }
        await waitForElement(el, 20000);
        prepared++;
        onProgress0(opts, 0.02 + 0.06 * (prepared / Math.max(1, mediaIds.length)), { stage: "prepare" });
    }
    // solta os pré-carregados de volta pra pool livre
    for (const pool of pools.values()) {
        pool.free = [...pool.all];
    }
    bindings.clear();
    // ---- 3) áudio offline (mix determinístico) ----
    onProgress0(opts, 0.09, { stage: "prepare" });
    let audioBuffer = null;
    const wantAudio = opts.includeAudio !== false;
    if (wantAudio) {
        try {
            audioBuffer = await renderAudioMix(duration, (p) => onProgress0(opts, 0.09 + 0.06 * p, { stage: "prepare" }));
        }
        catch {
            audioBuffer = null;
        }
    }
    // ---- 4) muxer + codificadores ----
    let noAudio = false;
    const isMp4 = opts.format === "mp4";
    let audioEncoder = null;
    let audioCodecPick = null;
    let audioEncError = null;
    let audioChunksCount = 0;
    if (audioBuffer && wantAudio) {
        const candidateAudioCodecs = isMp4 ? ["mp4a.40.2", "mp4a.40.02", "mp4a.67", "opus"] : ["opus", "vorbis"];
        for (const cand of candidateAudioCodecs) {
            try {
                const support = await WC.AudioEncoder.isConfigSupported({
                    codec: cand,
                    sampleRate: 48000,
                    numberOfChannels: 2,
                    bitrate: 160000,
                });
                if (support?.supported) {
                    audioCodecPick = cand;
                    break;
                }
            }
            catch { }
        }
    }
    // Se o usuário pediu áudio e há faixas com som, mas o AudioEncoder não suporta na plataforma:
    // lança no-offline-codec para cair no MediaRecorder (exportRealtime) com áudio 100% garantido
    if (wantAudio && audioBuffer && !audioCodecPick) {
        throw new Error("no-offline-codec");
    }
    let muxer;
    if (isMp4) {
        muxer = new mp4_muxer_1.Muxer({
            target: new mp4_muxer_1.ArrayBufferTarget(),
            video: { codec: vPick.muxer, width: W, height: H, frameRate: fps },
            audio: audioCodecPick
                ? { codec: audioCodecPick === "opus" ? "opus" : "aac", numberOfChannels: 2, sampleRate: 48000 }
                : undefined,
            fastStart: "in-memory",
            firstTimestampBehavior: "offset",
        });
    }
    else {
        muxer = new webm_muxer_1.Muxer({
            target: new webm_muxer_1.ArrayBufferTarget(),
            video: { codec: vPick.muxer, width: W, height: H, frameRate: fps },
            audio: audioCodecPick
                ? { codec: "A_OPUS", numberOfChannels: 2, sampleRate: 48000 }
                : undefined,
            firstTimestampBehavior: "permissive",
        });
    }
    const videoEncoder = new WC.VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (e) => {
            throw new Error(`Codificador de vídeo falhou: ${e?.message ?? e}`);
        },
    });
    videoEncoder.configure({
        codec: vPick.webcodecs,
        width: W,
        height: H,
        bitrate: opts.bitrate,
        framerate: fps,
        latencyMode: "quality",
    });
    if (audioCodecPick && audioBuffer) {
        try {
            audioEncoder = new WC.AudioEncoder({
                output: (chunk, meta) => {
                    audioChunksCount++;
                    muxer.addAudioChunk(chunk, meta);
                },
                error: (err) => {
                    console.error("AudioEncoder error:", err);
                    audioEncError = err;
                },
            });
            audioEncoder.configure({
                codec: audioCodecPick,
                sampleRate: 48000,
                numberOfChannels: 2,
                bitrate: 160000,
            });
        }
        catch {
            audioEncoder = null;
            if (wantAudio)
                throw new Error("no-offline-codec");
        }
    }
    if (!audioEncoder)
        noAudio = true;
    // ---- 5) render quadro a quadro ----
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { alpha: false });
    const scaledProject = { ...project, width: W, height: H }; // espaço do projeto → saída
    const total = Math.max(1, Math.ceil(duration * fps));
    const frameDur = 1 / fps;
    const startedAt = performance.now();
    let encodedFps = 0;
    const activeAt = (t) => needed.filter((c) => c.start <= t + 0.0001 && c.start + c.duration > t - 0.0001);
    for (let i = 0; i < total; i++) {
        throwIfCancelled();
        const t = Math.min(duration - 0.0001, i * frameDur);
        // devolve ao pool quem saiu de cena; pega quem entrou
        const active = activeAt(t);
        const activeIds = new Set(active.map((c) => c.id));
        for (const [clipId, el] of bindings) {
            if (!activeIds.has(clipId)) {
                bindings.delete(clipId);
                pools.get(el.__gcMedia ?? "")?.free.push(el);
            }
        }
        for (const c of active)
            getEl(c); // reserva o elemento de cada clipe ativo
        // coloca cada vídeo no tempo certo e ESPERA o frame de verdade
        const seeks = [];
        for (const c of active) {
            const el = bindings.get(c.id);
            if (!el)
                continue;
            if (!elementReady(el)) {
                seeks.push(waitForElement(el, 20000)); // nasceu agora (clipe sobreposto): espera carregar
                continue;
            }
            if (el instanceof HTMLVideoElement) {
                const target = c.inPoint + (t - c.start) * (c.speed || 1);
                seeks.push(seekVideo(el, target));
            }
        }
        if (seeks.length)
            await Promise.all(seeks);
        (0, render_1.drawFrame)(ctx, scaledProject, tracks, clips, t, {
            getElement: (clipId) => bindings.get(clipId),
        });
        const frame = new WC.VideoFrame(canvas, {
            timestamp: Math.round((i * 1e6) / fps),
            duration: Math.round(1e6 / fps),
        });
        videoEncoder.encode(frame, { keyFrame: i % Math.max(1, Math.round(fps * 2)) === 0 });
        frame.close();
        // contrapressão: não empilha quadros demais na GPU/CPU (polling — o evento
        // "dequeue" existe no spec mas nem todo build dispara)
        let guard = 0;
        while (videoEncoder.encodeQueueSize > 6 && guard++ < 20000) {
            await new Promise((r) => setTimeout(r, 12));
            throwIfCancelled();
        }
        // progresso + fôlego pra UI (a cada quadro um yield barato)
        if (i % 2 === 0 || i === total - 1) {
            const elapsed = (performance.now() - startedAt) / 1000;
            encodedFps = elapsed > 0.5 ? i / elapsed : fps;
            const eta = encodedFps > 0 ? (total - 1 - i) / encodedFps : undefined;
            onProgress0(opts, 0.15 + 0.8 * ((i + 1) / total), {
                stage: "render",
                frame: i + 1,
                frames: total,
                etaSec: eta,
                speed: encodedFps / fps,
            });
            await new Promise((r) => setTimeout(r, 0));
        }
    }
    // ---- 6) áudio → codificador ----
    throwIfCancelled();
    if (audioBuffer && audioEncoder) {
        onProgress0(opts, 0.96, { stage: "finish" });
        const CH = 2;
        const sampleRate = 48000;
        const left = audioBuffer.getChannelData(0);
        const right = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : left;
        const totalSamples = audioBuffer.length;
        const CHUNK = 1024; // Padrão AAC (1024 amostras por quadro)
        for (let off = 0; off < totalSamples; off += CHUNK) {
            if (audioEncError)
                break;
            const n = Math.min(CHUNK, totalSamples - off);
            const frameCount = CHUNK;
            // Monta dados intercalados f32 (padrão universal WebCodecs)
            const dataInterleaved = new Float32Array(frameCount * CH);
            for (let j = 0; j < n; j++) {
                dataInterleaved[j * 2] = left[off + j];
                dataInterleaved[j * 2 + 1] = right[off + j];
            }
            try {
                const ad = new WC.AudioData({
                    format: "f32",
                    sampleRate,
                    numberOfFrames: frameCount,
                    numberOfChannels: CH,
                    timestamp: Math.round((off / sampleRate) * 1e6),
                    data: dataInterleaved,
                });
                audioEncoder.encode(ad);
                ad.close();
            }
            catch (e1) {
                // Fallback para f32-planar caso o driver exija planar
                try {
                    const dataPlanar = new Float32Array(frameCount * CH);
                    dataPlanar.set(left.subarray(off, off + n), 0);
                    dataPlanar.set(right.subarray(off, off + n), frameCount);
                    const ad = new WC.AudioData({
                        format: "f32-planar",
                        sampleRate,
                        numberOfFrames: frameCount,
                        numberOfChannels: CH,
                        timestamp: Math.round((off / sampleRate) * 1e6),
                        data: dataPlanar,
                    });
                    audioEncoder.encode(ad);
                    ad.close();
                }
                catch (e2) {
                    console.error("Audio encode chunk error:", e2);
                    audioEncError = e2;
                    break;
                }
            }
            if (off % (CHUNK * 30) === 0) {
                await new Promise((r) => setTimeout(r, 0)); // fôlego pro navegador
            }
        }
        try {
            await audioEncoder.flush();
        }
        catch (e) {
            console.warn("AudioEncoder flush warning:", e);
            audioEncError = audioEncError || e;
        }
        audioEncoder.close();
        // Se houve erro grave e nenhum chunk foi gravado, cai no fallback
        if (audioEncError && audioChunksCount === 0 && wantAudio) {
            console.warn("AudioEncoder falhou totalmente, caindo para fallback de gravação.");
            throw new Error("no-offline-codec");
        }
    }
    // ---- 7) finaliza ----
    onProgress0(opts, 0.98, { stage: "finish" });
    await videoEncoder.flush();
    videoEncoder.close();
    muxer.finalize();
    const buffer = muxer.target.buffer;
    onProgress0(opts, 1, { stage: "finish" });
    // limpa os elementos dedicados
    for (const pool of pools.values()) {
        for (const el of pool.all)
            if (el instanceof HTMLVideoElement)
                el.removeAttribute("src");
    }
    const mime = isMp4 ? "video/mp4" : "video/webm";
    return { blob: new Blob([buffer], { type: mime }), ext: isMp4 ? "mp4" : "webm", mime, noAudio };
}
function onProgress0(opts, p, info) {
    opts.onProgress(Math.max(0, Math.min(1, p)), info);
}
