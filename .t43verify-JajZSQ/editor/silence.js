// GaláxiaCut — detector de trechos sem áudio (análise local de energia, 100% no navegador)
"use client";
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SENSITIVITY_PRESETS = void 0;
exports.detectSilence = detectSilence;
exports.spansToTimeline = spansToTimeline;
const wav_1 = require("./wav");
exports.SENSITIVITY_PRESETS = [
    { id: "suave", label: "Só o mudo total", opts: { thresholdDb: -45, minDuration: 0.6 }, hint: "pega só silêncio quase absoluto" },
    { id: "normal", label: "Normal", opts: { thresholdDb: -37, minDuration: 0.45 }, hint: "ignora chiado de fundo, acha pausas de verdade" },
    { id: "agressivo", label: "Agressivo", opts: { thresholdDb: -28, minDuration: 0.3 }, hint: "pega até pausas curtas e fala baixinha" },
    // pedido do dono: "não cortou TODO o silêncio" — sobrou trecho com ruído de fundo
    { id: "tudo", label: "Tudo", opts: { thresholdDb: -22, minDuration: 0.25 }, hint: "corta até respiro e fundo com ruído" },
];
/**
 * Decodifica o áudio da mídia e devolve os trechos em que ninguém fala.
 * Roda local (WebAudio) — não usa IA, não pesa o PC, não sai do navegador.
 */
async function detectSilence(blob, opts) {
    try {
        const buf = await (0, wav_1.decodeAudioOf)(blob);
        const chans = buf.numberOfChannels;
        const len = buf.length;
        // mistura todos os canais num só (mono)
        let data;
        if (chans <= 1) {
            data = buf.getChannelData(0);
        }
        else {
            data = new Float32Array(len);
            for (let c = 0; c < chans; c++) {
                const ch = buf.getChannelData(c);
                for (let i = 0; i < len; i++)
                    data[i] += ch[i] / chans;
            }
        }
        const sr = buf.sampleRate;
        const win = Math.max(1, Math.round(sr * 0.03)); // janelas de 30ms
        const nWin = Math.floor(len / win);
        const silent = new Array(nWin);
        const th = Math.pow(10, opts.thresholdDb / 20); // dB → amplitude
        const floor = 0.0012; // quase zero absoluto (~-58dB)
        for (let w = 0; w < nWin; w++) {
            let sum = 0;
            const from = w * win;
            const to = from + win;
            for (let i = from; i < to; i++)
                sum += data[i] * data[i];
            const rms = Math.sqrt(sum / win);
            silent[w] = rms < Math.max(th, floor);
        }
        // agrupa janelas contíguas em trechos
        const spans = [];
        let s = -1;
        for (let w = 0; w <= nWin; w++) {
            const sil = w < nWin && silent[w];
            if (sil && s < 0)
                s = w;
            if (!sil && s >= 0) {
                const a = (s * win) / sr;
                const b = (w * win) / sr;
                if (b - a >= opts.minDuration)
                    spans.push({ start: a, end: b });
                s = -1;
            }
        }
        return spans;
    }
    catch {
        return [];
    }
}
/** Converte trechos (tempo do ARQUIVO) → tempo da TIMELINE dentro de um clipe. */
function spansToTimeline(spans, clip) {
    const speed = clip.speed || 1;
    const srcFrom = clip.inPoint;
    const srcTo = clip.inPoint + clip.duration * speed;
    const out = [];
    for (const sp of spans) {
        const a = Math.max(srcFrom, sp.start);
        const b = Math.min(srcTo, sp.end);
        if (b - a < 0.08)
            continue; // fora do clipe ou casca de trecho
        out.push({
            a: clip.start + (a - srcFrom) / speed,
            b: clip.start + (b - srcFrom) / speed,
        });
    }
    return out;
}
