"use strict";
/**
 * GalaxyCut AI — Mídia real no browser/desktop.
 *
 * Responsável por:
 * - Probe de arquivos (duração/dimensões REAIS via elemento <video>/<audio>)
 * - Registro global de Files por objectURL (para análise de áudio no toolExecutor)
 * - Detecção de silêncios com WebAudio (decodeAudioData + janelas RMS)
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerMediaFile = registerMediaFile;
exports.getRegisteredFile = getRegisteredFile;
exports.kindOfMedia = kindOfMedia;
exports.probeMediaFile = probeMediaFile;
exports.probeMediaFiles = probeMediaFiles;
exports.analyzeSilences = analyzeSilences;
exports.formatDuration = formatDuration;
/* ------------------------------------------------------------------ */
/* Registro de Files (objectUrl -> File)                               */
/* ------------------------------------------------------------------ */
const fileRegistry = new Map();
function registerMediaFile(objectUrl, file) {
    fileRegistry.set(objectUrl, file);
}
function getRegisteredFile(objectUrl) {
    if (!objectUrl)
        return undefined;
    return fileRegistry.get(objectUrl);
}
/* ------------------------------------------------------------------ */
/* Probe de arquivo                                                    */
/* ------------------------------------------------------------------ */
function kindOfMedia(type, name) {
    const t = (type || '').toLowerCase();
    const ext = name.split('.').pop()?.toLowerCase() ?? '';
    if (t.startsWith('video') || ['mp4', 'mkv', 'webm', 'mov', 'avi'].includes(ext))
        return 'video';
    if (t.startsWith('audio') || ['mp3', 'wav', 'aac', 'ogg', 'flac', 'm4a'].includes(ext))
        return 'audio';
    if (t.startsWith('image') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'].includes(ext))
        return 'image';
    return 'other';
}
/**
 * Lê metadados REAIS de um arquivo de mídia:
 * duração (essencial — sem isso a timeline mentia com "8s" fixos),
 * dimensões e cria o objectURL para reprodução.
 */
function probeMediaFile(file) {
    const kind = kindOfMedia(file.type || '', file.name);
    const base = {
        name: file.name,
        size: file.size,
        type: file.type || file.name.split('.').pop() || 'media',
        kind,
    };
    return new Promise((resolve) => {
        if (kind === 'image' || typeof URL?.createObjectURL !== 'function') {
            // imagens não têm duração; só registra e resolve
            try {
                const objectUrl = URL.createObjectURL(file);
                registerMediaFile(objectUrl, file);
                resolve({ ...base, objectUrl });
            }
            catch {
                resolve(base);
            }
            return;
        }
        try {
            const objectUrl = URL.createObjectURL(file);
            registerMediaFile(objectUrl, file);
            const el = document.createElement(kind === 'audio' ? 'audio' : 'video');
            el.preload = 'metadata';
            // timeout de segurança: se o codec não for suportado, resolve sem duração
            const timer = window.setTimeout(() => {
                el.src = '';
                resolve({ ...base, objectUrl });
            }, 8000);
            el.onloadedmetadata = () => {
                window.clearTimeout(timer);
                const durationSec = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : undefined;
                const out = {
                    ...base,
                    objectUrl,
                    durationSec,
                };
                const v = el;
                if (typeof v.videoWidth === 'number' && v.videoWidth > 0) {
                    out.width = v.videoWidth;
                    out.height = v.videoHeight;
                }
                resolve(out);
            };
            el.onerror = () => {
                window.clearTimeout(timer);
                // arquivo indisponível para preview no browser (ex.: mkv sem codec),
                // mas permanece na biblioteca com duração desconhecida
                resolve({ ...base, objectUrl });
            };
            el.src = objectUrl;
        }
        catch {
            resolve(base);
        }
    });
}
async function probeMediaFiles(files) {
    const out = [];
    for (const f of files) {
        out.push(await probeMediaFile(f));
    }
    return out;
}
/**
 * Decodifica o áudio do File e detecta silêncios com janelas RMS.
 * Roda 100% no cliente (WebAudio) — funciona no browser E no desktop.
 */
async function analyzeSilences(file, opts = {}) {
    const { thresholdDb = -32, minSilenceSec = 0.35, paddingSec = 0.08 } = opts;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) {
            return { ok: false, durationSec: 0, sampleRate: 0, segments: [], totalSilenceSec: 0, error: 'WebAudio indisponível neste ambiente.' };
        }
        const arrayBuffer = await file.arrayBuffer();
        const ctx = new AudioCtx();
        let audio;
        try {
            audio = await ctx.decodeAudioData(arrayBuffer);
        }
        finally {
            // decodeAudioData faz detach do buffer; fechar ctx depois do decode
        }
        const channels = audio.numberOfChannels;
        const sr = audio.sampleRate;
        const data0 = audio.getChannelData(0);
        const data1 = channels > 1 ? audio.getChannelData(1) : null;
        // janela de análise: 25ms
        const win = Math.max(1, Math.floor(sr * 0.025));
        const thresholdAmp = Math.pow(10, thresholdDb / 20); // dBFS -> amplitude linear
        const windows = []; // true = ativo (acima do threshold)
        for (let i = 0; i < data0.length; i += win) {
            let sum = 0;
            let n = 0;
            const end = Math.min(i + win, data0.length);
            for (let j = i; j < end; j++) {
                const s = data1 ? (data0[j] + data1[j]) / 2 : data0[j];
                sum += s * s;
                n++;
            }
            const rms = Math.sqrt(sum / Math.max(1, n));
            windows.push(rms > thresholdAmp);
        }
        // converte janelas em segmentos contíguos
        const winSec = win / sr;
        const raw = [];
        let curStart = 0;
        let curSpeech = windows[0] ?? false;
        for (let w = 1; w <= windows.length; w++) {
            const wSpeech = windows[w] ?? !curSpeech; // no fim, fecha
            if (w === windows.length || wSpeech !== curSpeech) {
                raw.push({ start: curStart * winSec, end: w * winSec, speech: curSpeech });
                curStart = w;
                curSpeech = wSpeech;
            }
        }
        // merge: silêncios curtos demais viram fala; padding ao redor da fala
        const merged = [];
        for (const seg of raw) {
            const prev = merged[merged.length - 1];
            if (!seg.speech && (seg.end - seg.start) < minSilenceSec && prev) {
                // silêncio curto: engole na fala anterior
                prev.end = seg.end;
            }
            else if (seg.speech && prev && prev.speech) {
                prev.end = seg.end;
            }
            else {
                merged.push({ ...seg });
            }
        }
        // aplica padding: fala ganha margem, silêncio encolhe
        const padded = [];
        for (let i = 0; i < merged.length; i++) {
            const seg = merged[i];
            if (seg.speech) {
                const start = Math.max(0, seg.start - paddingSec);
                const end = Math.min(audio.duration, seg.end + paddingSec);
                const prev = padded[padded.length - 1];
                if (prev && prev.speech && start <= prev.end) {
                    prev.end = end;
                }
                else {
                    padded.push({ start, end, speech: true });
                }
            }
            else {
                padded.push({ ...seg });
            }
        }
        const totalSilenceSec = padded.filter((s) => !s.speech).reduce((a, s) => a + (s.end - s.start), 0);
        try {
            await ctx.close();
        }
        catch { /* noop */ }
        return {
            ok: true,
            durationSec: audio.duration,
            sampleRate: sr,
            segments: padded,
            totalSilenceSec,
        };
    }
    catch (e) {
        return {
            ok: false,
            durationSec: 0,
            sampleRate: 0,
            segments: [],
            totalSilenceSec: 0,
            error: `Falha ao decodificar áudio: ${e?.message || e}`,
        };
    }
}
/* ------------------------------------------------------------------ */
/* Helpers de tempo                                                    */
/* ------------------------------------------------------------------ */
function formatDuration(sec) {
    if (!sec || !Number.isFinite(sec) || sec <= 0)
        return '—';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    if (h > 0)
        return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
}
