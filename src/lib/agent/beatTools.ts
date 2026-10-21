/**
 * GalaxyCut AI — [t39/C3] Lib PURA de detecção de beats.
 *
 * Picos de energia sobre PCM decodificado (janelas RMS + sanidade de
 * BPM) — zero deps novas, zero browser: a decodificação (decodeAudioOf,
 * wav.ts) é dinâmica no executor; AQUI entra qualquer Float32Array,
 * inclusive o PCM SINTÉTICO da prova (BPM conhecido).
 *
 * Honestidade: PCM silencioso/vazio devolve beats vazio com motivo —
 * nunca inventa corte. BPM fora de 60–200 é corrigido para o intervalo
 * musicalmente plausível (half/double-time) e a correção é REPORTADA,
 * não escondida.
 */

export interface BeatOptions {
  /** Salto entre janelas de energia (ms). Default 50 — resolução de 1 frame @20fps. */
  hopMs?: number;
  /** Janela de energia (ms). Default 46 ≈ hop — energia instantânea. */
  windowMs?: number;
  /** Gap mínimo entre beats (s) — refractory. Default 0.24 (≤ 250 BPM). */
  minGapSec?: number;
  /** Sensibilidade: pico conta quando energia > média local × este. Default 1.4. */
  sensitivity?: number;
}

export interface BeatResult {
  /** Tempos dos beats em segundos, crescente. */
  beats: number[];
  /** BPM detectado APÓS sanidade (60–200) — null quando não há beats. */
  bpm: number | null;
  /** BPM bruto antes da correção half/double (quando corrigiu). */
  rawBpm: number | null;
  /** Motivo honesto quando não achou nada. */
  note: string;
}

function rms(pcm: Float32Array | number[], from: number, to: number): number {
  let sum = 0;
  const n = Math.max(1, to - from);
  for (let i = from; i < to; i++) {
    const v = pcm[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum / n);
}

export function findBeatsFromPcm(
  pcm: Float32Array | number[],
  sampleRate: number,
  opts: BeatOptions = {},
): BeatResult {
  const hopMs = opts.hopMs ?? 50;
  const windowMs = opts.windowMs ?? 46;
  const minGap = opts.minGapSec ?? 0.24;
  const sensitivity = opts.sensitivity ?? 1.4;

  const empty: BeatResult = { beats: [], bpm: null, rawBpm: null, note: '' };
  if (!sampleRate || sampleRate <= 0) return { ...empty, note: 'sampleRate inválido.' };
  const len = pcm.length;
  if (len < sampleRate * 0.5) return { ...empty, note: 'PCM curto demais (<0.5s) para detectar ritmo.' };

  const hop = Math.max(1, Math.round((hopMs / 1000) * sampleRate));
  const win = Math.max(hop, Math.round((windowMs / 1000) * sampleRate));

  // energia por janela
  const frames: { t: number; e: number }[] = [];
  for (let i = 0; i + win <= len; i += hop) {
    frames.push({ t: i / sampleRate, e: rms(pcm, i, i + win) });
  }
  if (frames.length < 4) return { ...empty, note: 'Trecho de áudio curto demais para janelas de energia.' };

  // média local móvel (±0.75s) + desvio — pico = e > mean*sensitivity E máximo local
  const local = Math.max(2, Math.round(0.75 / (hopMs / 1000)));
  const beats: number[] = [];
  let lastT = -Infinity;
  for (let i = 0; i < frames.length; i++) {
    const from = Math.max(0, i - local);
    const to = Math.min(frames.length, i + local + 1);
    let sum = 0;
    for (let j = from; j < to; j++) sum += frames[j].e;
    const mean = sum / (to - from);
    const f = frames[i];
    if (f.e <= mean * sensitivity) continue;
    // máximo local?
    let isMax = true;
    for (let j = Math.max(0, i - 2); j <= Math.min(frames.length - 1, i + 2); j++) {
      if (frames[j].e > f.e) { isMax = false; break; }
    }
    if (!isMax) continue;
    if (f.t - lastT < minGap) continue; // refractory
    beats.push(Number(f.t.toFixed(3)));
    lastT = f.t;
  }

  if (beats.length < 2) {
    return {
      beats,
      bpm: null,
      rawBpm: null,
      note:
        beats.length === 0
          ? 'Nenhum pico de energia acima da média local — o trecho não tem ritmo percussivo detectável (fala? silêncio?).'
          : 'Um único pico — sem intervalo para medir BPM.',
    };
  }

  // BPM: mediana dos intervalos + sanidade 60..200 (half/double-time honesto)
  const intervals: number[] = [];
  for (let i = 1; i < beats.length; i++) intervals.push(beats[i] - beats[i - 1]);
  intervals.sort((a, b) => a - b);
  const median = intervals[Math.floor(intervals.length / 2)];
  let rawBpm = 60 / median;
  let bpm = rawBpm;
  let note = '';
  if (bpm > 200) {
    bpm = rawBpm / 2;
    note = `BPM bruto ${rawBpm.toFixed(0)} > 200 — corrigido para half-time (${bpm.toFixed(0)}).`;
  } else if (bpm < 60) {
    bpm = rawBpm * 2;
    note = `BPM bruto ${rawBpm.toFixed(0)} < 60 — corrigido para double-time (${bpm.toFixed(0)}).`;
  }
  return { beats, bpm: Math.round(bpm * 10) / 10, rawBpm: Math.round(rawBpm * 10) / 10, note };
}
