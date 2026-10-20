// GaláxiaCut — registro de mídia (blobs, URLs, miniaturas, picos de áudio)
"use client";
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registry = void 0;
exports.rehydrateMedia = rehydrateMedia;
const types_1 = require("./types");
const mediaDB_1 = require("./mediaDB");
const wav_1 = require("./wav");
class MediaRegistry {
    constructor() {
        this.blobs = new Map();
        this.urls = new Map();
        this.cachedMetas = new Map();
        this.hydrated = new Set();
    }
    hasBlob(id) {
        return this.blobs.has(id);
    }
    getUrl(id) {
        return this.urls.get(id);
    }
    getBlob(id) {
        return this.blobs.get(id);
    }
    put(id, blob, opts) {
        if (this.blobs.get(id) !== blob && this.urls.has(id)) {
            URL.revokeObjectURL(this.urls.get(id));
            this.urls.delete(id);
        }
        this.blobs.set(id, blob);
        if (!this.urls.has(id))
            this.urls.set(id, URL.createObjectURL(blob));
        if (opts?.persist !== false)
            (0, mediaDB_1.idbPut)(id, blob);
    }
    drop(id) {
        const u = this.urls.get(id);
        if (u)
            URL.revokeObjectURL(u);
        this.urls.delete(id);
        this.blobs.delete(id);
        this.cachedMetas.delete(id);
        (0, mediaDB_1.idbDel)(id);
    }
    duplicate(id, newId = (0, types_1.uid)()) {
        const b = this.blobs.get(id);
        if (!b)
            return undefined;
        this.put(newId, b);
        return b;
    }
    guessKind(file, name) {
        const rawType = (file instanceof File || (file && "type" in file)) ? (file.type || "").toLowerCase().trim() : "";
        if (rawType) {
            if (rawType.startsWith("image/"))
                return "image";
            if (rawType.startsWith("audio/"))
                return "audio";
            if (rawType.startsWith("video/"))
                return "video";
        }
        const n = (name || "").toLowerCase().trim();
        // Lista completa de formatos de IMAGEM
        if (/\.(png|jpe?g|jfif|jif|jpe|jfi|webp|gif|avif|bmp|dib|svg|svgz|ico|tiff?|tif|heic|heif|raw|cr2|nef|arw|dng|psd|ai|eps|hdr)$/i.test(n)) {
            return "image";
        }
        // Lista completa de formatos de ÁUDIO
        if (/\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|wma|aiff?|aifc|alac|caf|mka|ac3|dts|amr|midi?|weba)$/i.test(n)) {
            return "audio";
        }
        // Lista completa de formatos de VÍDEO
        if (/\.(mp4|m4v|webm|mov|mkv|avi|wmv|flv|f4v|ts|mts|m2ts|vob|ogv|3gp|3g2|mpe?g|mpe|mpv|m2v|mxf|rmvb?|rm|asf|divx|xvid|y4m|nut|h26[45]|hevc|264)$/i.test(n)) {
            return "video";
        }
        // Se a extensão for ambígua ou ausente, presume imagem para probe inicial rápido
        return "image";
    }
    /** Importa um arquivo com segurança total e detecção inteligente em cascata */
    async importFile(file, forcedName) {
        const name = forcedName || (file instanceof File ? file.name : "mídia");
        let kind = this.guessKind(file, name);
        const id = (0, types_1.uid)();
        this.put(id, file);
        let meta = null;
        if (kind === "image") {
            try {
                meta = await this.probeImage(id, name, file);
            }
            catch {
                // Falhou como imagem: tenta vídeo, depois áudio
                try {
                    meta = await this.probeVideo(id, name, this.urls.get(id));
                    kind = "video";
                }
                catch {
                    try {
                        meta = await this.probeAudio(id, name, this.urls.get(id), file);
                        kind = "audio";
                    }
                    catch {
                        meta = null;
                    }
                }
            }
        }
        else if (kind === "video") {
            try {
                meta = await this.probeVideo(id, name, this.urls.get(id));
            }
            catch {
                // Se falhou como vídeo (ex: fotos dentro de pastas sem MIME ou formatos não suportados pelo browser), tenta imagem!
                try {
                    meta = await this.probeImage(id, name, file);
                    kind = "image";
                }
                catch {
                    try {
                        meta = await this.probeAudio(id, name, this.urls.get(id), file);
                        kind = "audio";
                    }
                    catch {
                        meta = null;
                    }
                }
            }
        }
        else {
            try {
                meta = await this.probeAudio(id, name, this.urls.get(id), file);
            }
            catch {
                try {
                    meta = await this.probeImage(id, name, file);
                    kind = "image";
                }
                catch {
                    try {
                        meta = await this.probeVideo(id, name, this.urls.get(id));
                        kind = "video";
                    }
                    catch {
                        meta = null;
                    }
                }
            }
        }
        if (!meta) {
            // Fallback seguro de emergência
            const cleanName = name.toLowerCase().trim();
            const isImg = /\.(png|jpe?g|jfif|webp|gif|avif|bmp|svg|tiff?|heic)$/i.test(cleanName);
            const isAud = /\.(mp3|wav|ogg|m4a|aac|flac|opus|wma|aiff?)$/i.test(cleanName);
            if (isImg || kind === "image") {
                meta = { id, name, kind: "image", duration: 4.8, width: 1080, height: 1080, thumbnail: "", source: "local" };
            }
            else if (isAud || kind === "audio") {
                meta = { id, name, kind: "audio", duration: 10, width: 0, height: 0, source: "local" };
            }
            else {
                meta = { id, name, kind: "video", duration: 5, width: 1920, height: 1080, thumbnail: "", source: "local" };
            }
        }
        this.cachedMetas.set(id, meta);
        return meta;
    }
    /** Revincula mídia ausente após recarregar a página */
    async relink(id, file) {
        this.put(id, file);
        const old = this.cachedMetas.get(id);
        const kind = this.guessKind(file, old?.name ?? "mídia");
        let meta;
        if (kind === "image")
            meta = await this.probeImage(id, old?.name ?? "imagem", file);
        else if (kind === "video")
            meta = await this.probeVideo(id, old?.name ?? "vídeo", this.urls.get(id));
        else
            meta = await this.probeAudio(id, old?.name ?? "áudio", this.urls.get(id), file);
        this.cachedMetas.set(id, meta);
        return meta;
    }
    async probeImage(id, name, blob) {
        const url = URL.createObjectURL(blob);
        const img = new Image();
        await new Promise((res, rej) => {
            img.onload = () => res();
            img.onerror = () => rej(new Error("Falha ao carregar imagem"));
            img.src = url;
        });
        const thumbnail = thumbFromImage(img);
        URL.revokeObjectURL(url);
        return { id, name, kind: "image", duration: 4.8, width: img.naturalWidth || 1080, height: img.naturalHeight || 1080, thumbnail, source: "local" };
    }
    async probeVideo(id, name, url) {
        const v = document.createElement("video");
        v.preload = "auto";
        v.muted = true;
        v.playsInline = true;
        v.crossOrigin = "anonymous";
        v.src = url;
        try {
            v.load();
        }
        catch { }
        let duration = 0;
        let width = 1920;
        let height = 1080;
        let thumbnail = "";
        try {
            await waitMediaReady(v, 6000);
            if (isFinite(v.duration) && v.duration > 0) {
                duration = v.duration;
            }
            else {
                // Correção para MKV e WebM no Chrome onde v.duration é Infinity
                try {
                    v.currentTime = 1e7;
                    await new Promise((resolve) => {
                        const onSeek = () => {
                            v.removeEventListener("seeked", onSeek);
                            v.removeEventListener("timeupdate", onSeek);
                            resolve();
                        };
                        v.addEventListener("seeked", onSeek, { once: true });
                        v.addEventListener("timeupdate", onSeek, { once: true });
                        setTimeout(resolve, 500);
                    });
                    if (isFinite(v.duration) && v.duration > 0) {
                        duration = v.duration;
                    }
                    else if (isFinite(v.currentTime) && v.currentTime > 0) {
                        duration = v.currentTime;
                    }
                    v.currentTime = 0;
                }
                catch { }
            }
            if (v.videoWidth > 0 && v.videoHeight > 0) {
                width = v.videoWidth;
                height = v.videoHeight;
            }
            try {
                thumbnail = await new Promise((resolve) => {
                    let settled = false;
                    const finish = () => {
                        if (settled)
                            return;
                        settled = true;
                        try {
                            resolve(thumbFromVideo(v));
                        }
                        catch {
                            resolve("");
                        }
                    };
                    v.addEventListener("seeked", finish, { once: true });
                    setTimeout(finish, 1500);
                    try {
                        v.currentTime = Math.min((duration || 5) / 2, 0.5);
                    }
                    catch {
                        finish();
                    }
                });
            }
            catch {
                thumbnail = "";
            }
        }
        catch (e) {
            console.warn("probeVideo warning:", e);
        }
        // Se duration ainda for <= 0, extrai a duração exata da trilha de áudio
        const blob = this.blobs.get(id);
        if ((duration <= 0 || duration === 5) && blob) {
            try {
                const audioBuf = await (0, wav_1.decodeAudioOf)(blob, 5);
                if (audioBuf && audioBuf.duration > 0) {
                    duration = audioBuf.duration;
                }
            }
            catch { }
        }
        if (duration <= 0)
            duration = 5;
        let peaks;
        try {
            if (blob && blob.size < 400 * 1024 * 1024)
                peaks = await computePeaks(blob, duration, 900);
        }
        catch {
            peaks = undefined;
        }
        return { id, name, kind: "video", duration, width, height, thumbnail, peaks, source: "local" };
    }
    async probeAudio(id, name, url, blob) {
        const a = document.createElement("audio");
        a.preload = "metadata";
        a.src = url;
        let duration = 10;
        try {
            await waitMediaReady(a, 5000);
            duration = isFinite(a.duration) && a.duration > 0 ? a.duration : 10;
        }
        catch { }
        let peaks;
        try {
            peaks = await computePeaks(blob, duration);
        }
        catch {
            peaks = undefined;
        }
        return { id, name, kind: "audio", duration, width: 0, height: 0, peaks, source: "local" };
    }
}
function waitMediaReady(el, timeoutMs = 6000) {
    return new Promise((res) => {
        if (el.readyState >= 1)
            return res();
        let done = false;
        const finish = () => {
            if (done)
                return;
            done = true;
            el.removeEventListener("loadedmetadata", finish);
            el.removeEventListener("loadeddata", finish);
            el.removeEventListener("canplay", finish);
            el.removeEventListener("error", finish);
            clearTimeout(timer);
            res();
        };
        el.addEventListener("loadedmetadata", finish, { once: true });
        el.addEventListener("loadeddata", finish, { once: true });
        el.addEventListener("canplay", finish, { once: true });
        el.addEventListener("error", finish, { once: true });
        const timer = setTimeout(finish, timeoutMs);
    });
}
function thumbCanvas(w, h) {
    const c = document.createElement("canvas");
    const H = 120;
    const W = Math.max(2, Math.round((w / Math.max(1, h)) * H));
    c.width = Math.min(320, Math.max(48, W));
    c.height = H;
    const ctx = c.getContext("2d");
    return [c, ctx];
}
function thumbFromVideo(v) {
    const [c, ctx] = thumbCanvas(v.videoWidth || 1080, v.videoHeight || 1920);
    ctx.drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.55);
}
function thumbFromImage(img) {
    const [c, ctx] = thumbCanvas(img.naturalWidth || 1080, img.naturalHeight || 1080);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.55);
}
async function computePeaks(blob, duration, sampleCount = 600) {
    try {
        const audioBuf = await (0, wav_1.decodeAudioOf)(blob, duration);
        return (0, wav_1.peaksFromBuffer)(audioBuf, sampleCount);
    }
    catch {
        return [];
    }
}
/**
 * Recupera do IndexedDB os arquivos das mídias cujo blob NÃO está no registro
 * (depois do F5 o registro nasce vazio — independe da flag missing do localStorage,
 * que só retrata o momento em que o projeto foi salvo).
 */
async function rehydrateMedia(metas) {
    const need = metas.filter((m) => !exports.registry.hasBlob(m.id));
    if (!need.length)
        return metas;
    const fixed = new Set();
    for (const m of need) {
        try {
            const blob = await (0, mediaDB_1.idbGet)(m.id);
            if (blob) {
                exports.registry.put(m.id, blob, { persist: false });
                fixed.add(m.id);
            }
        }
        catch {
            /* sem chance — continua ausente */
        }
    }
    if (!fixed.size)
        return metas;
    return metas.map((m) => (fixed.has(m.id) ? { ...m, missing: false } : m));
}
exports.registry = new MediaRegistry();
