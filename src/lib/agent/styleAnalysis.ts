/**
 * GalaxyCut AI — [t54/C2] styleAnalysis.ts — lib PURA de medição Style DNA.
 *
 * Molde audioTools.ts: Node-safe, determinística, zero Math.random /
 * Date.now / setTimeout / localStorage — nada de ambiente aqui dentro.
 * Canvas fica FORA (o wiring C3 amostra frames e entrega ImageData-like;
 * aqui é histograma, matemática pura). Ids/datas vêm do CALLER.
 *
 * O que cada função mede (spec-t54 §3, rótulos de provenance):
 * - detectCutIntervals   → pacing (pcm_silence_proxy)
 * - measureNonSpeechLufs → LUFS da música sem fala (lufs_nonspeech)
 * - estimateDuckingDepth → proxy ΔdB RMS (rms_delta_proxy, confiança honesta)
 * - estimateSfxDensity   → transientes/min fora da fala (transient_count)
 * - paletteFromFrames    → top-2 cores por histograma (rgb_histogram)
 * - nearestTheme         → tema da casa mais próximo da paleta (derived)
 * - styleDnaFromMeasurements  → monta o StyleDnaMetrics + provenance
 * - styleDnaFromProjectClips  → assinatura EXATA do próprio projeto (exact_project)
 * - summarizeStyleDna         → os NÚMEROS em texto (pro summary das tools)
 */

// errata C2 (curada antes do push): `import type` EXPLÍCITO — os tipos são
// apagados na compilação e a cadeia commonjs fica SÓ audioTools (molde t53)
import type { StyleDnaMetrics, StyleDnaProvenance } from './types';
import {
  dbToGain,
  gainToDb,
  measureIntegratedLufs,
  rmsOf,
  findSpeechSegments,
  type SpeechSegment,
} from './audioTools';
import type { MotionTemplate } from '../editor/codeLayer';

/* ------------------------------------------------------------------ */
/* Tipos públicos                                                      */
/* ------------------------------------------------------------------ */

/** Frame amostrado — ImageData-like (matemática pura, sem canvas aqui). */
export interface FrameLike {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array | number[];
}

/** Estrutura mínima de clipe que a lib lê (estrutural — o executor passa
 * TimelineClipLite, o verify passa fixtures; ninguém importa ninguém). */
export interface ProjectClipLike {
  id: string;
  name?: string;
  trackIndex: number;
  startSec: number;
  durationSec: number;
  mediaKind?: string;
  volume?: number;
  speed?: number;
  // NOTA t54/C2 (errata de tipagem, curada antes do push): sem `& Record<string, unknown>`
  // — o TextProps REAL da timeline não tem index signature e era rejeitado aqui;
  // campos extras (color/presetId/…) são lidos com cast local nos pontos de uso.
  text?: { content?: string; words?: { s: number; e: number }[] };
  // idem CodeLayerSpec: estrutural mínimo, accents lidos com cast local (L de uso)
  code?: { template?: string };
  tsxCode?: string;
  [k: string]: unknown;
}

export interface CutIntervalsResult {
  /** duração de cada "take" (segmento de fala) em segundos */
  takeDurations: number[];
  avgShotSec: number | null;
  /** % de takes < 1,0s (jump-cuts) */
  jumpCutPercent: number | null;
  /** mediana dos silêncios que a referência DEIXOU passar */
  medianSilenceSec: number | null;
  note: string;
}

export interface SfxDensityResult {
  perMinute: number | null;
  count: number;
  note: string;
}

export interface DuckingDepthResult {
  attenuationDb: number;
  deltaDb: number | null;
  confident: boolean;
  note: string;
}

export interface PaletteResult {
  primary: string | null;
  secondary: string | null;
  top: { hex: string; share: number }[];
  note: string;
}

export interface NearestThemeResult {
  theme: string;
  template: MotionTemplate;
  musicMood: string;
}

export interface StyleMeasurements {
  pcmL: Float32Array;
  pcmR: Float32Array | null;
  sampleRate: number;
  frames: FrameLike[];
  durationSec: number;
}

/* ------------------------------------------------------------------ */
/* Helpers (matemática pura)                                           */
/* ------------------------------------------------------------------ */

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function toHex(r: number, g: number, b: number): string {
  const h = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Saturação HSV 0..1 (para preferir cores de DESTAQUE na paleta). */
function saturationOf(r: number, g: number, b: number): number {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  if (mx === 0) return 0;
  return (mx - mn) / mx;
}

/* ------------------------------------------------------------------ */
/* 1) Cortes por proxy de silêncio/fala (pcm_silence_proxy)             */
/* ------------------------------------------------------------------ */

/**
 * Cada segmento de fala contínuo ≈ um "take"; os gaps entre eles são os
 * silêncios que a referência DEIXOU passar (o corte fino já foi feito
 * pelo editor original). Sem fala → proxy inconclusivo (nota honesta).
 */
export function detectCutIntervals(
  pcmL: Float32Array,
  sampleRate: number,
  opts: { speech?: SpeechSegment[] } = {},
): CutIntervalsResult {
  const speech =
    opts.speech && opts.speech.length ? opts.speech : findSpeechSegments(pcmL, sampleRate).segments;
  if (!speech.length) {
    return {
      takeDurations: [],
      avgShotSec: null,
      jumpCutPercent: null,
      medianSilenceSec: null,
      note: 'nenhuma fala acima do limiar — pacing não medível por este proxy (vídeo só música?)',
    };
  }
  const takeDurations = speech.map((s) => Math.max(0, s.e - s.s));
  const gaps: number[] = [];
  for (let i = 1; i < speech.length; i++) {
    const gap = speech[i].s - speech[i - 1].e;
    if (gap > 0) gaps.push(gap);
  }
  const avg = takeDurations.length ? takeDurations.reduce((a, b) => a + b, 0) / takeDurations.length : null;
  const jumps = takeDurations.filter((d) => d < 1.0).length;
  return {
    takeDurations,
    avgShotSec: avg != null ? Math.round(avg * 100) / 100 : null,
    jumpCutPercent: takeDurations.length ? Math.round((jumps / takeDurations.length) * 100) : null,
    medianSilenceSec: median(gaps),
    note: `${takeDurations.length} takes por VAD RMS`,
  };
}

/* ------------------------------------------------------------------ */
/* 2) LUFS dos trechos SEM fala (lufs_nonspeech)                        */
/* ------------------------------------------------------------------ */

/** Extrai o PCM dos spans não-fala e mede LUFS BS.1770-4 neles. */
export function measureNonSpeechLufs(
  pcmL: Float32Array,
  pcmR: Float32Array | null,
  sampleRate: number,
  durationSec: number,
  speech: SpeechSegment[],
): number | null {
  if (!speech.length || !pcmL.length) return null;
  // spans não-fala = complemento, em SEGUNDOS, limitado ao PCM real
  const totalSec = Math.min(pcmL.length / sampleRate, durationSec > 0 ? durationSec : Infinity);
  const spans: { s: number; e: number }[] = [];
  let cursor = 0;
  for (const seg of [...speech].sort((a, b) => a.s - b.s)) {
    if (seg.s > cursor) spans.push({ s: cursor, e: Math.min(seg.s, totalSec) });
    cursor = Math.max(cursor, seg.e);
  }
  if (cursor < totalSec) spans.push({ s: cursor, e: totalSec });
  const usable = spans.filter((sp) => sp.e - sp.s >= 0.25); // ≥250ms pra LUFS significativo
  if (!usable.length) return null;

  const mk = (src: Float32Array): Float32Array => {
    let n = 0;
    for (const sp of usable) n += Math.round((sp.e - sp.s) * sampleRate);
    const out = new Float32Array(n);
    let off = 0;
    for (const sp of usable) {
      const a = Math.round(sp.s * sampleRate);
      const b = Math.round(sp.e * sampleRate);
      out.set(src.subarray(a, b), off);
      off += b - a;
    }
    return out;
  };
  const chL = mk(pcmL);
  const chR = pcmR ? mk(pcmR) : null;
  return measureIntegratedLufs(chR ? [chL, chR] : [chL], sampleRate);
}

/* ------------------------------------------------------------------ */
/* 3) Ducking por proxy ΔdB RMS (rms_delta_proxy)                       */
/* ------------------------------------------------------------------ */

/**
 * Proxy honesto (sem stems não há separação música/voz): compara o RMS dos
 * spans SEM fala (música exposta) com o RMS dos spans COM fala (mix
 * voz+música). Se o mix COM fala fica PRÓXIMO do nível da música sola
 * (delta pequeno), a referência abre espaço — ducking profundo; se o mix
 * sobe muito, a música segue alta sob a voz (pouco ducking). Delta
 * inconclusivo → default da casa (−14 dB) CONFESSADO na nota.
 */
export function estimateDuckingDepth(
  pcmL: Float32Array,
  sampleRate: number,
  speech: SpeechSegment[],
): DuckingDepthResult {
  const total = pcmL.length;
  if (!speech.length || !total) {
    return { attenuationDb: -14, deltaDb: null, confident: false, note: 'sem fala — proxy de ducking não medível, default da casa' };
  }
  const rmsOfSpan = (s: number, e: number): number => {
    const a = Math.max(0, Math.round(s * sampleRate));
    const b = Math.min(total, Math.round(e * sampleRate));
    if (b - a < Math.round(0.05 * sampleRate)) return 0;
    return rmsOf(pcmL, a, b);
  };
  let nonSpeech = 0;
  let nonSpeechW = 0;
  let cursor = 0;
  const dur = total / sampleRate;
  for (const seg of [...speech].sort((a, b) => a.s - b.s)) {
    if (seg.s > cursor) {
      const w = seg.s - cursor;
      nonSpeech += rmsOfSpan(cursor, seg.s) ** 2 * w;
      nonSpeechW += w;
    }
    cursor = Math.max(cursor, seg.e);
  }
  if (cursor < dur) {
    const w = dur - cursor;
    nonSpeech += rmsOfSpan(cursor, dur) ** 2 * w;
    nonSpeechW += w;
  }
  let withSpeech = 0;
  let withSpeechW = 0;
  for (const seg of speech) {
    const w = Math.max(0, seg.e - seg.s);
    withSpeech += rmsOfSpan(seg.s, seg.e) ** 2 * w;
    withSpeechW += w;
  }
  if (!nonSpeechW || !withSpeechW) {
    return { attenuationDb: -14, deltaDb: null, confident: false, note: 'spans insuficientes — default da casa' };
  }
  const dbNon = gainToDb(Math.sqrt(nonSpeech / nonSpeechW));
  const dbWith = gainToDb(Math.sqrt(withSpeech / withSpeechW));
  const deltaDb = Math.round((dbNon - dbWith) * 10) / 10;
  // delta ≥ 0: música sola MAIS alta que o mix com fala → espaço aberto
  // (ducking). Quanto maior, mais fundo. delta < 0: mix sobe com a voz →
  // música alta sob fala (ducking raso) — clamp honesto.
  if (deltaDb >= 1.5) {
    return {
      attenuationDb: -clamp(deltaDb, 3, 18),
      deltaDb,
      confident: true,
      note: `música sola ${dbNon.toFixed(1)} dBFS vs mix com fala ${dbWith.toFixed(1)} dBFS`,
    };
  }
  return {
    attenuationDb: -14,
    deltaDb,
    confident: false,
    note: `delta ${deltaDb} dB inconclusivo (voz domina o mix) — default da casa −14 dB`,
  };
}

/* ------------------------------------------------------------------ */
/* 4) Densidade de SFX (transient_count)                                */
/* ------------------------------------------------------------------ */

/**
 * Transientes = janelas RMS curtas (30ms) que excedem o envelope local
 * lento (janela 1s) por margem ≥ 8 dB — contados FORA dos spans de fala
 * (na referência finalizada, SFX/impactos vivem nos gaps e nos hits da
 * trilha; dentro da fala a voz mascara tudo).
 */
export function estimateSfxDensity(
  pcmL: Float32Array,
  sampleRate: number,
  durationSec: number,
  speech: SpeechSegment[],
): SfxDensityResult {
  if (!pcmL.length || durationSec <= 0) {
    return { perMinute: null, count: 0, note: 'PCM vazio' };
  }
  const win = Math.max(1, Math.round(0.03 * sampleRate));
  const slow = Math.max(win, Math.round(1.0 * sampleRate));
  const inSpeech = (t: number): boolean =>
    speech.some((s) => t >= s.s - 0.05 && t <= s.e + 0.05);
  let count = 0;
  let lastHit = -Infinity;
  const minGap = 0.08; // dedup de rajadas no mesmo hit
  for (let off = 0; off + win <= pcmL.length; off += win) {
    const t = off / sampleRate;
    if (inSpeech(t)) continue;
    const fast = rmsOf(pcmL, off, off + win);
    if (fast <= 0) continue;
    const a = Math.max(0, off - slow);
    const avg = rmsOf(pcmL, a, off + win);
    if (avg <= 0) continue;
    if (gainToDb(fast / avg) >= 8 && fast > dbToGain(-42) && t - lastHit >= minGap) {
      count++;
      lastHit = t;
    }
  }
  return {
    perMinute: Math.round((count / durationSec) * 60 * 10) / 10,
    count,
    note: `${count} transientes fora da fala em ${durationSec.toFixed(1)}s`,
  };
}

/* ------------------------------------------------------------------ */
/* 5) Paleta por histograma RGB (rgb_histogram)                         */
/* ------------------------------------------------------------------ */

/**
 * Histograma quantizado (gama 6 níveis/canal = 216 bins websafe) sobre os
 * pixels dos frames amostrados. Primary = cor dominante com saturação
 * ≥ 0.25 (destaque); se tudo for quase-cinza, a dominante geral vira
 * primary com a nota confessando. Secondary = 2ª dominante a ≥ 60 RGB de
 * distância. Frames vazios → null honesto.
 */
export function paletteFromFrames(frames: FrameLike[]): PaletteResult {
  const bins = new Map<string, { r: number; g: number; b: number; n: number }>();
  let pixels = 0;
  for (const f of frames) {
    if (!f || !f.width || !f.height || !f.data) continue;
    const d = f.data as ArrayLike<number>;
    const stride = 4; // RGBA
    const step = Math.max(1, Math.floor((f.width * f.height) / 4096)); // ≤4096 px/frame
    for (let i = 0; i + 3 < d.length; i += stride * step) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      // quantiza p/ websafe (6 níveis/canal)
      const q = (v: number) => clamp(Math.round(v / 51), 0, 5);
      const key = `${q(r)}${q(g)}${q(b)}`;
      const cur = bins.get(key) ?? { r: q(r) * 51, g: q(g) * 51, b: q(b) * 51, n: 0 };
      cur.n++;
      bins.set(key, cur);
      pixels++;
    }
  }
  if (!pixels) {
    return { primary: null, secondary: null, top: [], note: 'nenhum frame amostrável (referência de áudio puro?) — paleta não medida' };
  }
  const ranked = [...bins.values()].sort((a, b) => b.n - a.n);
  const top = ranked.slice(0, 6).map((c) => ({
    hex: toHex(c.r, c.g, c.b),
    share: Math.round((c.n / pixels) * 1000) / 10,
  }));
  const vivid = ranked.filter((c) => saturationOf(c.r, c.g, c.b) >= 0.25 && c.n / pixels >= 0.01);
  const primaryC = vivid[0] ?? ranked[0];
  let primary = toHex(primaryC.r, primaryC.g, primaryC.b);
  const far = (a: { r: number; g: number; b: number }) =>
    Math.abs(a.r - primaryC.r) + Math.abs(a.g - primaryC.g) + Math.abs(a.b - primaryC.b) >= 60;
  const secondaryC = ranked.find((c) => c !== primaryC && far(c) && c.n / pixels >= 0.005);
  const secondary = secondaryC ? toHex(secondaryC.r, secondaryC.g, secondaryC.b) : null;
  const note = vivid.length
    ? `top cor viva ${primary} (${((primaryC.n / pixels) * 100).toFixed(1)}% dos px)`
    : `paleta quase acromática — dominante ${primary} (${((primaryC.n / pixels) * 100).toFixed(1)}%), sem cor de destaque saturada`;
  return { primary, secondary, top, note };
}

/* ------------------------------------------------------------------ */
/* 6) Tema mais próximo (derived)                                       */
/* ------------------------------------------------------------------ */

/** Tabela de temas da casa: cor âncora → tema/template t52/mood da trilha. */
export const THEME_ANCHORS: { theme: string; template: MotionTemplate; musicMood: string; primary: string; secondary: string }[] = [
  { theme: 'neon_purple_cyan', template: 'neon_pulse', musicMood: 'electronic_hype', primary: '#A855F7', secondary: '#06B6D4' },
  { theme: 'hype_yellow_red', template: 'zoom_punch', musicMood: 'electronic_hype', primary: '#FFE600', secondary: '#FF3D00' },
  { theme: 'minimal_slate', template: 'lower_third', musicMood: 'lofi_chill', primary: '#38BDF8', secondary: '#818CF8' },
  { theme: 'mono_noir', template: 'cinematic_title', musicMood: 'cinematic_epic', primary: '#E5E7EB', secondary: '#6B7280' },
  { theme: 'warm_sunset', template: 'badge_stamp', musicMood: 'acoustic_happy', primary: '#F97316', secondary: '#FBBF24' },
  { theme: 'deep_teal', template: 'kinetic_mask', musicMood: 'suspense_dark', primary: '#14B8A6', secondary: '#0F172A' },
];

/** Distância RGB simples contra as âncoras → vizinho mais próximo. */
export function nearestTheme(primary: string | null, secondary: string | null): NearestThemeResult {
  const p = hexToRgb(primary ?? '') ?? [128, 128, 128];
  const s = hexToRgb(secondary ?? '') ?? p;
  let best = THEME_ANCHORS[0];
  let bestD = Infinity;
  for (const a of THEME_ANCHORS) {
    const ap = hexToRgb(a.primary) ?? [0, 0, 0];
    const as = hexToRgb(a.secondary) ?? ap;
    const d =
      Math.abs(p[0] - ap[0]) + Math.abs(p[1] - ap[1]) + Math.abs(p[2] - ap[2]) +
      0.5 * (Math.abs(s[0] - as[0]) + Math.abs(s[1] - as[1]) + Math.abs(s[2] - as[2]));
    if (d < bestD) {
      bestD = d;
      best = a;
    }
  }
  return { theme: best.theme, template: best.template, musicMood: best.musicMood };
}

/* ------------------------------------------------------------------ */
/* 7) DNA a partir das medições (referência)                            */
/* ------------------------------------------------------------------ */

/**
 * Monta o StyleDnaMetrics da REFERÊNCIA com provenance campo a campo
 * (spec §3). Zoom/punch-in e legendas ficam 'not_measured_v1' (§7) — o
 * DNA confessa; na APLICAÇÃO o punch-in existe à mão.
 */
export function styleDnaFromMeasurements(input: {
  id: string;
  styleName: string;
  author?: string;
  dateCreated: string;
  measurements: StyleMeasurements;
}): { dna: StyleDnaMetrics; notes: string[] } {
  const { pcmL, pcmR, sampleRate, frames, durationSec } = input.measurements;
  const notes: string[] = [];
  const speech = findSpeechSegments(pcmL, sampleRate).segments;

  const cuts = detectCutIntervals(pcmL, sampleRate, { speech });
  if (cuts.avgShotSec == null) notes.push(`pacing: ${cuts.note}`);
  const silenceCut =
    cuts.medianSilenceSec != null ? Math.round(Math.max(0.1, cuts.medianSilenceSec) * 100) / 100 : 0.35;

  const lufs = measureNonSpeechLufs(pcmL, pcmR, sampleRate, durationSec, speech);
  if (lufs == null) notes.push('LUFS sem fala: sem spans ≥250ms fora da fala (fala contínua?) — não medido');
  const duck = estimateDuckingDepth(pcmL, sampleRate, speech);
  if (!duck.confident) notes.push(`ducking: ${duck.note}`);
  const sfx = estimateSfxDensity(pcmL, sampleRate, durationSec, speech);

  const palette = paletteFromFrames(frames);
  if (!palette.primary) notes.push(`paleta: ${palette.note}`);
  const theme = nearestTheme(palette.primary, palette.secondary);
  const avg = cuts.avgShotSec ?? 2.5;
  const jump = cuts.jumpCutPercent ?? 30;

  const provenance: StyleDnaProvenance = {
    pacing: {
      targetAvgShotDurationSec: 'pcm_silence_proxy',
      silenceCutoffThresholdSec: 'pcm_silence_proxy',
      jumpCutFrequencyPercent: 'pcm_silence_proxy',
      zoomInIntervalSec: 'not_measured_v1',
      zoomScaleDefault: 'not_measured_v1',
    },
    soundDesign: {
      backgroundMusicLufs: lufs != null ? 'lufs_nonspeech' : 'not_measured_v1',
      voiceDuckingAttenuationDb: 'rms_delta_proxy',
      sfxFrequencyPerMinute: 'transient_count',
    },
    subtitles: { enabled: 'not_measured_v1', presetId: 'not_measured_v1', colors: 'not_measured_v1' },
    motionGraphics: {
      defaultTheme: 'rgb_histogram',
      primaryColor: palette.primary ? 'rgb_histogram' : 'not_measured_v1',
      secondaryColor: palette.secondary ? 'rgb_histogram' : 'not_measured_v1',
      transitionDefault: 'derived',
    },
  };

  const dna: StyleDnaMetrics = {
    id: input.id,
    styleName: input.styleName,
    sourceType: 'analyzed_reference',
    author: input.author,
    dateCreated: input.dateCreated,
    provenance,
    pacing: {
      targetAvgShotDurationSec: Math.round(avg * 10) / 10,
      silenceCutoffThresholdSec: silenceCut,
      jumpCutFrequencyPercent: jump,
      zoomInIntervalSec: 0,
      zoomScaleDefault: 0,
    },
    soundDesign: {
      backgroundMusicLufs: lufs != null ? Math.round(lufs * 10) / 10 : -24,
      voiceDuckingAttenuationDb: duck.attenuationDb,
      sfxTriggers: {
        on_topic_change: 'whoosh_fast',
        on_keyword_pop: 'pop_bubble',
      },
      sfxFrequencyPerMinute: sfx.perMinute ?? 0,
    },
    subtitles: {
      // §7: legendas queimadas da referência exigem OCR — NÃO medido v1.
      enabled: false,
      fontFamily: undefined,
      fontSizePercent: undefined,
      textTransform: undefined,
      wordsPerScreen: undefined,
      colors: undefined,
      highlightAnimation: undefined,
    },
    motionGraphics: {
      defaultTheme: theme.theme,
      primaryColor: palette.primary ?? '#A855F7',
      secondaryColor: palette.secondary ?? '#06B6D4',
      transitionDefault: avg <= 2.5 ? 'zoom_punch' : 'crossfade_300ms',
    },
    creatorIntentRules: [],
  };
  return { dna, notes };
}

/* ------------------------------------------------------------------ */
/* 8) DNA do PRÓPRIO projeto (exact_project — style_export)             */
/* ------------------------------------------------------------------ */

/**
 * Assinatura EXATA da edição atual: cortes = fronteiras reais dos clipes
 * da V1, legendas = TextProps vivos, motion = template dos clipes com
 * code na T1, música = mood no nome do clipe music_* (A1), SFX = contagem
 * sfx_* (A2), ducking = polígono agendado, LUFS = medido só se o caller
 * pedir (flag measure_lufs — decode custa, não se paga escondido).
 */
export function styleDnaFromProjectClips(input: {
  id: string;
  styleName: string;
  dateCreated: string;
  clips: ProjectClipLike[];
  creatorNotes?: string[];
  lufsByClip?: { clipId: string; lufs: number | null }[];
}): { dna: StyleDnaMetrics; notes: string[] } {
  const { clips } = input;
  const notes: string[] = [];
  const v1 = clips
    .filter((c) => c.trackIndex === 0 && c.durationSec > 0)
    .sort((a, b) => a.startSec - b.startSec);
  const durations = v1.map((c) => c.durationSec / (c.speed && c.speed > 0 ? c.speed : 1));
  const avg = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
  const jumps = durations.filter((d) => d < 1.0).length;

  // gaps reais entre clipes da V1 (o corte de silêncio que EU deixei passar)
  const gaps: number[] = [];
  for (let i = 1; i < v1.length; i++) {
    const g = v1[i].startSec - (v1[i - 1].startSec + v1[i - 1].durationSec);
    if (g > 0.01) gaps.push(g);
  }

  const captionClips = clips.filter((c) => c.trackIndex === 2 && c.text?.content && !(c as any).sticker);
  const capColors = captionClips[0]?.text as { color?: string; highlightColor?: string; strokeColor?: string } | undefined;
  const motionClips = clips.filter((c) => c.code || c.tsxCode);
  const motionSpec = (motionClips[0]?.code ?? {}) as { template?: string; accentA?: string; accentB?: string };
  const musicClips = clips.filter((c) => String(c.name || '').startsWith('music_'));
  const moodFromName = musicClips.length
    ? String(musicClips[0].name || '').replace(/^music_/, '').replace(/_gc\d+\.wav$/, '')
    : null;
  const sfxCount = clips.filter((c) => String(c.name || '').startsWith('sfx_')).length;
  const musicVolume = musicClips.length ? Number(musicClips[0].volume ?? 1) : null;
  const totalDur = clips.reduce((a, c) => Math.max(a, (c.startSec ?? 0) + (c.durationSec ?? 0)), 0);

  const lufsMap = new Map((input.lufsByClip ?? []).map((x) => [x.clipId, x.lufs]));
  const voiceLufs = [...lufsMap.values()].filter((v): v is number => v != null);
  if (voiceLufs.length) {
    notes.push(`LUFS medido em ${voiceLufs.length} clipe(s) de voz: ${voiceLufs.map((v) => v.toFixed(1)).join(', ')}`);
  }
  if (musicVolume != null && musicVolume !== 1) {
    notes.push(`trilha com volume ${musicVolume.toFixed(2)}x no clipe (A1)`);
  }

  const duckingScheduled = musicClips.some((c) => {
    const d = (c as any).ducking;
    return Array.isArray(d?.points) && d.points.length > 0;
  });
  const duckDepth = (() => {
    const d = musicClips.map((c) => (c as any).ducking?.gainDb).find((v: unknown) => typeof v === 'number');
    return typeof d === 'number' ? d : -14;
  })();

  const theme = nearestTheme(motionSpec.accentA ?? null, motionSpec.accentB ?? null);
  if (!v1.length) notes.push('timeline sem clipes na V1 — pacing do DNA fica no default');
  if (!captionClips.length) notes.push('sem legendas na T2 — DNA registra legendas desligadas');

  const provenance: StyleDnaProvenance = {
    pacing: {
      targetAvgShotDurationSec: 'exact_project',
      silenceCutoffThresholdSec: 'exact_project',
      jumpCutFrequencyPercent: 'exact_project',
      zoomInIntervalSec: 'not_measured_v1',
      zoomScaleDefault: 'exact_project',
    },
    soundDesign: {
      // §3: LUFS da trilha do projeto não é medido (o sintetizador t48 já
      // normaliza no alvo pedido — o número exato vive no notes do clipe).
      backgroundMusicLufs: 'not_measured_v1',
      voiceDuckingAttenuationDb: duckingScheduled ? 'exact_project' : 'not_measured_v1',
      sfxFrequencyPerMinute: 'exact_project',
    },
    subtitles: {
      enabled: 'exact_project',
      presetId: 'exact_project',
      colors: 'exact_project',
    },
    motionGraphics: {
      defaultTheme: motionSpec.template ? 'exact_project' : 'not_measured_v1',
      primaryColor: motionSpec.accentA ? 'exact_project' : 'not_measured_v1',
      secondaryColor: motionSpec.accentB ? 'exact_project' : 'not_measured_v1',
      transitionDefault: 'derived',
    },
  };

  const dna: StyleDnaMetrics = {
    id: input.id,
    styleName: input.styleName,
    sourceType: 'user_created',
    dateCreated: input.dateCreated,
    provenance,
    pacing: {
      targetAvgShotDurationSec: avg > 0 ? Math.round(avg * 10) / 10 : 2.5,
      silenceCutoffThresholdSec: gaps.length ? Math.round(median(gaps)! * 100) / 100 : 0.35,
      jumpCutFrequencyPercent: durations.length ? Math.round((jumps / durations.length) * 100) : 0,
      zoomInIntervalSec: 0,
      zoomScaleDefault: v1.some((c) => (c as any).zoomPct && (c as any).zoomPct > 100)
        ? (v1.find((c) => (c as any).zoomPct > 100) as any).zoomPct / 100
        : 0,
    },
    soundDesign: {
      backgroundMusicLufs: -24,
      voiceDuckingAttenuationDb: Math.round(duckDepth),
      sfxTriggers: {
        on_topic_change: 'whoosh_fast',
        on_keyword_pop: 'pop_bubble',
      },
      sfxFrequencyPerMinute:
        totalDur > 0 ? Math.round((sfxCount / totalDur) * 60 * 10) / 10 : 0,
      favoriteSfxCategories: sfxCount > 0 ? ['sintetizado (t48)'] : undefined,
    },
    subtitles: {
      enabled: captionClips.length > 0,
      presetId: (captionClips[0]?.text as any)?.presetId,
      fontFamily: undefined,
      fontSizePercent: (captionClips[0]?.text as any)?.fontSizePercent,
      textTransform: undefined,
      wordsPerScreen: undefined,
      colors: capColors
        ? {
            textPrimary: capColors.color ?? '#FFFFFF',
            highlightKeyword: capColors.highlightColor ?? '#FFE600',
            strokeColor: capColors.strokeColor ?? '#000000',
            strokeWidth: 4,
          }
        : undefined,
      highlightAnimation: undefined,
    },
    motionGraphics: {
      defaultTheme: motionSpec.template ? String(motionSpec.template) : theme.theme,
      primaryColor: motionSpec.accentA ?? '#38BDF8',
      secondaryColor: motionSpec.accentB ?? '#818CF8',
      transitionDefault: avg > 0 && avg <= 2.5 ? 'zoom_punch' : 'crossfade_300ms',
    },
    creatorIntentRules: input.creatorNotes?.length ? input.creatorNotes : [],
  };
  if (moodFromName) {
    (dna.soundDesign as any).musicMood = moodFromName;
  }
  return { dna, notes };
}

/* ------------------------------------------------------------------ */
/* 9) Sumário com NÚMEROS (pro summary das tools)                       */
/* ------------------------------------------------------------------ */

export function summarizeStyleDna(dna: StyleDnaMetrics): string {
  const p = dna.pacing;
  const s = dna.soundDesign;
  const m = dna.motionGraphics;
  return (
    `média ${p.targetAvgShotDurationSec}s/tomada · ${p.jumpCutFrequencyPercent}% jump-cuts · ` +
    `silêncio mínimo ${p.silenceCutoffThresholdSec}s · trilha ${s.backgroundMusicLufs} LUFS · ` +
    `ducking ${s.voiceDuckingAttenuationDb} dB · ${s.sfxFrequencyPerMinute ?? '?'} SFX/min · ` +
    `paleta ${m.primaryColor}/${m.secondaryColor} (${m.defaultTheme})`
  );
}
