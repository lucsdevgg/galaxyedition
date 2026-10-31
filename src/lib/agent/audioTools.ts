/**
 * GalaxyCut AI — [t48/C1] Lib PURA de áudio (t48 ÁUDIO REAL).
 *
 * O motor de export (exportEngine.renderAudioMix, régua t29) já mistura TODO
 * clipe audível via OfflineAudioContext — o que faltava era CONTEÚDO e
 * DECISÃO de áudio reais: SFX sintetizado, trilha procedural, ducking
 * música-vs-fala, normalização LUFS e stems por DSP. AQUI entra qualquer
 * Float32Array, inclusive o PCM SINTÉTICO da prova (valores conhecidos).
 *
 * Honestidade da casa (molde t39/beatTools):
 * - zero deps novas, zero browser: tudo é matemática pura sobre amostras;
 * - determinismo TOTAL: o gerador aleatório é um LCG semeado — Math.random
 *   é PROIBIDO aqui (duas chamadas = bytes idênticos; a prova confere);
 * - stems são DSP de canal-central/lateral + banda vocal — NÃO são modelo
 *   de IA; a nota de cada modo declara o método sem maquiá-lo;
 * - LUFS é a aproximação ITU-R BS.1770-4 (K-weighting + portões) — medida
 *   honesta com tolerância declarada, não um rótulo.
 */

/* ------------------------------------------------------------------ */
/* Utils                                                               */
/* ------------------------------------------------------------------ */

/** dB → ganho linear (−6 dB = 0.5). */
export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

/** ganho linear → dB (0 = 1×). */
export function gainToDb(g: number): number {
  return 20 * Math.log10(Math.max(1e-9, g));
}

/** LCG determinístico (Park–Miller via LCG 32-bit clássico) — a ÚNICA
 * fonte de "aleatoriedade" da lib. Duas chamadas com o mesmo seed
 * produzem a MESMA sequência — a prova audita isso. */
export function lcg(seed: number): () => number {
  let s = (seed >>> 0) || 0x2f6e2b1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** RMS de um trecho [from, to) — janela de energia, molde beatTools. */
export function rmsOf(pcm: Float32Array | number[], from = 0, to = -1): number {
  const end = to < 0 ? pcm.length : Math.min(pcm.length, to);
  let sum = 0;
  const n = Math.max(1, end - from);
  for (let i = from; i < end; i++) {
    const v = pcm[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum / n);
}

/** Pico absoluto (0..1). */
export function peakOf(pcm: Float32Array | number[]): number {
  let m = 0;
  for (let i = 0; i < pcm.length; i++) {
    const a = Math.abs(pcm[i] ?? 0);
    if (a > m) m = a;
  }
  return m;
}

/* ------------------------------------------------------------------ */
/* Biquads (RBJ Audio Cookbook) — o ferramental de filtragem            */
/* ------------------------------------------------------------------ */

export interface BiquadCoefs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

function lowpassCoefs(fc: number, sr: number, q = 0.7071): BiquadCoefs {
  const w0 = (2 * Math.PI * Math.min(fc, sr * 0.49)) / sr;
  const c = Math.cos(w0);
  const al = Math.sin(w0) / (2 * q);
  const a0 = 1 + al;
  return {
    b0: (1 - c) / (2 * a0),
    b1: (1 - c) / a0,
    b2: (1 - c) / (2 * a0),
    a1: (-2 * c) / a0,
    a2: (1 - al) / a0,
  };
}

function highpassCoefs(fc: number, sr: number, q = 0.7071): BiquadCoefs {
  const w0 = (2 * Math.PI * Math.max(1, fc)) / sr;
  const c = Math.cos(w0);
  const al = Math.sin(w0) / (2 * q);
  const a0 = 1 + al;
  return {
    b0: (1 + c) / (2 * a0),
    b1: (-(1 + c)) / a0,
    b2: (1 + c) / (2 * a0),
    a1: (-2 * c) / a0,
    a2: (1 - al) / a0,
  };
}

function highShelfCoefs(f0: number, gainDb: number, sr: number): BiquadCoefs {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * f0) / sr;
  const c = Math.cos(w0);
  const al = Math.sin(w0) / (2 * 0.7071752369554); // Q da curva K (RBJ cookbook)
  const twoSqrtAalpha = 2 * Math.sqrt(A) * al;
  const a0 = A + 1 - (A - 1) * c + twoSqrtAalpha;
  return {
    b0: (A * (A + 1 + (A - 1) * c + twoSqrtAalpha)) / a0,
    b1: (-2 * A * (A - 1 + (A + 1) * c)) / a0,
    b2: (A * (A + 1 + (A - 1) * c - twoSqrtAalpha)) / a0,
    a1: (2 * (A - 1 - (A + 1) * c)) / a0,
    a2: (A + 1 - (A - 1) * c - twoSqrtAalpha) / a0,
  };
}

/** Aplica um biquad (direct form 1) e devolve NOVO array. */
export function applyBiquad(pcm: Float32Array, c: BiquadCoefs): Float32Array {
  const out = new Float32Array(pcm.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < pcm.length; i++) {
    const x0 = pcm[i];
    const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

/** Cascata de filtros (ordem de aplicação = ordem do array). */
export function applyFilterChain(pcm: Float32Array, coefs: BiquadCoefs[]): Float32Array {
  let cur = pcm;
  for (const c of coefs) cur = applyBiquad(cur, c);
  return cur;
}

/* ------------------------------------------------------------------ */
/* WAV 16-bit (PCM) — codificação PURA (Node-safe)                      */
/* ------------------------------------------------------------------ */

/** Codifica canais Float32 (−1..1) em WAV PCM 16-bit. Cabeçalho RIFF
 * honesto: `data` reflete exatamente samples×canais×2 bytes. */
export function encodeWavPcm(channels: Float32Array[], sampleRate: number): Uint8Array {
  const chans = Math.max(1, channels.length);
  const len = channels[0]?.length ?? 0;
  const dataBytes = len * chans * 2;
  const out = new Uint8Array(44 + dataBytes);
  const dv = new DataView(out.buffer);
  const str = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  dv.setUint32(4, 36 + dataBytes, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, chans, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * chans * 2, true);
  dv.setUint16(32, chans * 2, true);
  dv.setUint16(34, 16, true);
  str(36, 'data');
  dv.setUint32(40, dataBytes, true);
  let off = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < chans; c++) {
      const s = Math.max(-1, Math.min(1, channels[c]?.[i] ?? 0));
      dv.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Loudness integrada — ITU-R BS.1770-4 (aproximação honesta)           */
/* ------------------------------------------------------------------ */

/**
 * Mede loudness integrada (LUFS) com K-weighting (shelf +4 dB ≈ curva K e
 * high-pass de 38 Hz) + blocos de 400 ms/hop 100 ms + portões absoluto
 * (−70 LUFS) e relativo (−10 LU). Devolve null quando TUDO está abaixo do
 * portão — silêncio não tem loudness, e a lib não inventa número.
 */
export function measureIntegratedLufs(channels: Float32Array[], sampleRate: number): number | null {
  if (!channels.length || !channels[0]?.length || sampleRate <= 0) return null;
  const kWeight = channels.slice(0, 2).map((ch) =>
    applyFilterChain(ch, [highShelfCoefs(1681.97448, 3.99984385, sampleRate), highpassCoefs(38.13547, sampleRate, 0.500327)]),
  );
  const len = kWeight[0].length;
  const block = Math.round(0.4 * sampleRate);
  const hop = Math.round(0.1 * sampleRate);
  if (len < block) return null; // curto demais pro bloco mínimo
  const louds: number[] = [];
  for (let off = 0; off + block <= len; off += hop) {
    let z = 0;
    for (const ch of kWeight) {
      const ms = rmsOf(ch, off, off + block) ** 2;
      z += ms;
    }
    louds.push(-0.691 + 10 * Math.log10(Math.max(1e-12, z)));
  }
  // portão absoluto
  const absGated = louds.filter((l) => l > -70);
  if (!absGated.length) return null;
  const meanAbs = absGated.reduce((a, b) => a + Math.pow(10, b / 10), 0) / absGated.length;
  const relThreshold = 10 * Math.log10(meanAbs) - 10;
  // portão relativo
  const relGated = louds.filter((l) => l > relThreshold);
  const gated = relGated.length ? relGated : absGated;
  const meanGated = gated.reduce((a, b) => a + Math.pow(10, b / 10), 0) / gated.length;
  return Math.round((10 * Math.log10(meanGated)) * 10) / 10;
}

export interface NormalizeResult {
  channels: Float32Array[];
  measuredLufs: number | null;
  appliedGain: number;
  note: string;
}

/** Mede LUFS e escala os canais pro alvo (cópia — não muta a entrada). */
export function normalizeLoudness(
  channels: Float32Array[],
  sampleRate: number,
  targetLufs: number,
): NormalizeResult {
  const measured = measureIntegratedLufs(channels, sampleRate);
  if (measured == null) {
    return { channels, measuredLufs: null, appliedGain: 1, note: 'Sem loudness mensurável (silêncio/portão) — nada escalado.' };
  }
  const gain = dbToGain(targetLufs - measured);
  const scaled = channels.map((ch) => {
    const out = new Float32Array(ch.length);
    for (let i = 0; i < ch.length; i++) out[i] = ch[i] * gain;
    return out;
  });
  return {
    channels: scaled,
    measuredLufs: measured,
    appliedGain: gain,
    note: `${measured.toFixed(1)} LUFS medidos → alvo ${targetLufs.toFixed(1)} LUFS (ganho ${gainToDb(gain).toFixed(1)} dB)`,
  };
}

/* ------------------------------------------------------------------ */
/* [r16/C4] LUFS no EXPORT — o estágio integrado (spec r16 §4)        */
/* ------------------------------------------------------------------ */

/** Relatório honesto do estágio de loudness do export (d9: SEM claim de
 * true-peak oversampleado — o teto é aplicado ao SAMPLE-peak com margem). */
export interface ExportLoudnessReport {
  measuredLufs: number | null;
  targetLufs: number;
  appliedGainDb: number;
  ceilingDbTp: number;
  /** true = o clamp de pico atuou (o integrated final pode ficar abaixo do alvo). */
  limited: boolean;
  note: string;
}

export interface ExportLoudnessResult {
  channels: Float32Array[];
  report: ExportLoudnessReport;
}

/**
 * O estágio de loudness do export (spec r16 §4, irmã da normalizeLoudness —
 * a MESMA física BS.1770-4, reuso direto, zero dependência nova):
 *
 * 1. mede o integrated (measureIntegratedLufs — K-weighting + portões);
 * 2. ganho LINEAR pro alvo (cópia, nunca muta a entrada — molde da casa);
 * 3. clamp de pico no teto: APROXIMAÇÃO HONESTA de dBTP por sample-peak com
 *    margem de segurança de 0,5 dB (sem oversampling 4× — d9 da spec: nunca
 *    teatro de precisão; o relatório diz exatamente o que foi aplicado);
 * 4. silêncio total (medida null) → SEM estágio, com nota honesta — nada de
 *    ganho fantasma em mix vazio.
 *
 * Fluxo idêntico ao da tool audio_normalize_loudness por clipe — o export
 * inteiro é que vira o "clipe" agora.
 */
export function applyExportLoudness(
  channels: Float32Array[],
  sampleRate: number,
  opts: { targetLufs: number; ceilingDbTp?: number },
): ExportLoudnessResult {
  const targetLufs = Number.isFinite(opts.targetLufs) ? opts.targetLufs : -14;
  const ceilingDbTp = Number.isFinite(opts.ceilingDbTp) ? (opts.ceilingDbTp as number) : -1;
  const measured = measureIntegratedLufs(channels, sampleRate);
  if (measured == null) {
    return {
      channels,
      report: {
        measuredLufs: null,
        targetLufs,
        appliedGainDb: 0,
        ceilingDbTp,
        limited: false,
        note: 'Loudness do export: mix sem loudness mensurável (silêncio/portão) — estágio não aplicado, nada escalado.',
      },
    };
  }
  const gain = dbToGain(targetLufs - measured);
  const scaled = channels.map((ch) => {
    const out = new Float32Array(ch.length);
    for (let i = 0; i < ch.length; i++) out[i] = ch[i] * gain;
    return out;
  });
  // clamp de pico — sample-peak com margem (aproximação honesta do dBTP, d9)
  const SAMPLE_MARGIN_DB = 0.5;
  const ceilingLin = dbToGain(ceilingDbTp - SAMPLE_MARGIN_DB);
  let peak = 0;
  for (const ch of scaled) peak = Math.max(peak, peakOf(ch));
  let finalChannels = scaled;
  let limited = false;
  if (peak > ceilingLin && peak > 0) {
    limited = true;
    const factor = ceilingLin / peak;
    finalChannels = scaled.map((ch) => {
      const out = new Float32Array(ch.length);
      for (let i = 0; i < ch.length; i++) out[i] = ch[i] * factor;
      return out;
    });
  }
  const appliedGainDb = gainToDb(gain) - (limited ? gainToDb(peak / ceilingLin) : 0);
  const note =
    `${measured.toFixed(1)} LUFS medidos → alvo ${targetLufs.toFixed(1)} LUFS (ganho ${gainToDb(gain).toFixed(1)} dB)` +
    (limited
      ? ` · pico limitado ao teto ${ceilingDbTp.toFixed(1)} dBTP (sample-peak com margem 0,5 dB, sem oversampling — o integrated final pode ficar abaixo do alvo)`
      : ' · pico dentro do teto (sample-peak com margem 0,5 dB)');
  return {
    channels: finalChannels,
    report: { measuredLufs: measured, targetLufs, appliedGainDb, ceilingDbTp, limited, note },
  };
}

/* ------------------------------------------------------------------ */
/* VAD — segmentos de fala por janelas RMS (janela 30 ms)               */
/* ------------------------------------------------------------------ */

export interface SpeechSegment {
  s: number;
  e: number;
}

export interface SpeechAnalysis {
  segments: SpeechSegment[];
  note: string;
}

/**
 * Detecta trechos de fala com janelas RMS (molde da detecção de silêncio
 * da mediaFile.ts e do beatTools — a mesma régua, sem inventar): janela
 * 30 ms, hop 15 ms, limiar −34 dBFS absoluto, fusão de gaps < 120 ms,
 * descarte de trechos < 150 ms e padding de 60 ms nas bordas.
 */
export function findSpeechSegments(
  pcm: Float32Array,
  sampleRate: number,
  opts: { thresholdDb?: number; minSpeechSec?: number; minGapSec?: number; padSec?: number } = {},
): SpeechAnalysis {
  const thresholdDb = opts.thresholdDb ?? -34;
  const minSpeech = opts.minSpeechSec ?? 0.15;
  const minGap = opts.minGapSec ?? 0.12;
  const pad = opts.padSec ?? 0.06;
  const empty: SpeechAnalysis = { segments: [], note: '' };
  if (!pcm.length || sampleRate <= 0) return { ...empty, note: 'PCM vazio — sem fala pra detectar.' };

  const win = Math.max(1, Math.round(0.03 * sampleRate));
  const hop = Math.max(1, Math.round(0.015 * sampleRate));
  const thr = dbToGain(thresholdDb);
  const loud: boolean[] = [];
  for (let off = 0; off + win <= pcm.length; off += hop) {
    loud.push(rmsOf(pcm, off, off + win) > thr);
  }
  if (!loud.length || loud.every((l) => !l)) {
    return { segments: [], note: 'Nenhum trecho acima de −34 dBFS — o arquivo parece silêncio/ruído de piso.' };
  }

  // junta janelas altas em segmentos, depois funde gaps curtos
  const merged: SpeechSegment[] = [];
  let i = 0;
  while (i < loud.length) {
    if (!loud[i]) {
      i++;
      continue;
    }
    const start = i;
    while (i + 1 < loud.length && loud[i + 1]) i++;
    merged.push({ s: (start * hop) / sampleRate, e: (Math.min(i * hop + win, pcm.length) / sampleRate) });
    i++;
  }
  const fused: SpeechSegment[] = [];
  for (const seg of merged) {
    const last = fused[fused.length - 1];
    if (last && seg.s - last.e < minGap) last.e = seg.e;
    else fused.push({ ...seg });
  }
  const segments = fused
    .filter((seg) => seg.e - seg.s >= minSpeech)
    .map((seg) => ({ s: Math.max(0, seg.s - pad), e: seg.e + pad }));
  const note = segments.length
    ? `${segments.length} segmento(s) de fala · ${(segments.reduce((a, b) => a + (b.e - b.s), 0)).toFixed(1)}s no total (VAD RMS −34 dBFS)`
    : 'Trechos altos demais curtos — nada virou segmento de fala.';
  return { segments, note };
}

/* ------------------------------------------------------------------ */
/* Ducking — UMA verdade: os pontos de ganho. O render agenda, a         */
/* prova avalia — mesmo polígono, mesma interpretação.                  */
/* ------------------------------------------------------------------ */

export interface DuckingSpec {
  /** intervalos de fala em tempo ABSOLUTO da timeline (s) */
  intervals: SpeechSegment[];
  /** quanto a música cai durante a fala (dB, ex.: −14) */
  gainDb: number;
  attackMs: number;
  releaseMs: number;
  /** proveniência honesta: 'captions' (word-sync) ou 'vad' (PCM) */
  source?: 'captions' | 'vad';
}

export interface GainPoint {
  t: number;
  g: number;
}

/** União de intervalos (ordena, funde sobreposições e beijos < 1 ms). */
export function mergeIntervals(list: SpeechSegment[]): SpeechSegment[] {
  const sorted = [...list].sort((a, b) => a.s - b.s);
  const out: SpeechSegment[] = [];
  for (const seg of sorted) {
    const last = out[out.length - 1];
    if (last && seg.s <= last.e + 0.001) last.e = Math.max(last.e, seg.e);
    else out.push({ s: seg.s, e: seg.e });
  }
  return out;
}

function pushPoint(pts: GainPoint[], t: number, g: number) {
  const last = pts[pts.length - 1];
  if (last && t < last.t) return; // tempos estritamente crescentes (WebAudio exige)
  if (last && Math.abs(t - last.t) < 1e-9) {
    last.g = g; // mesmo instante: o último vence (attack=0 etc.)
    return;
  }
  // mesmo GAIN em tempo MAIOR não é redundante — é a reta que SEGURA o
  // envelope plano antes da rampa (a lição do smoke: sem a âncora em s,
  // o duck rampava desde o nascimento do clipe).
  pts.push({ t: Math.round(t * 1000) / 1000, g });
}

/** Polígono do ducking (ganho RELATIVO 0..1; o render multiplica pelo
 * volume base do clipe). Ataque DESCE no comecinho da fala, volta sobe
 * release DEPOIS da fala terminar — música nunca some, ela se curva. */
export function buildDuckPoints(spec: DuckingSpec): GainPoint[] {
  const duck = dbToGain(spec.gainDb);
  const attack = Math.max(0.001, spec.attackMs / 1000);
  const release = Math.max(0.001, spec.releaseMs / 1000);
  const pts: GainPoint[] = [{ t: 0, g: 1 }];
  for (const seg of mergeIntervals(spec.intervals)) {
    pushPoint(pts, seg.s, 1);
    pushPoint(pts, seg.s + attack, duck);
    pushPoint(pts, Math.max(seg.s + attack, seg.e), duck);
    pushPoint(pts, seg.e + release, 1);
  }
  return pts;
}

/** Envelope combinado fade×ducking de um clipe COM ducking (o caminho
 * legado sem ducking continua no renderAudioMix — intocado). Pontos de
 * controle = união dos breakpoints dos dois envelopes; o produto de dois
 * trechos lineares é quadrático, mas amostrar no union de breakpoints e
 * interpolar linear é indistinguível em envelope de ganho (segmentos ≤
 * 400 ms) — nota honesta de método. */
export function buildClipEnvelope(clip: {
  /** início ABSOLUTO do clipe na timeline — os intervals do ducking são
   * tempo absoluto; o polígono do clipe é relativo a ele. */
  startSec?: number;
  durationSec: number;
  fadeIn?: number;
  fadeOut?: number;
  ducking: DuckingSpec;
}): GainPoint[] {
  const d = Math.max(0.01, clip.durationSec);
  const shift = clip.startSec ?? 0;
  const fi = Math.max(0, Math.min(clip.fadeIn ?? 0, d));
  const fo = Math.max(0, Math.min(clip.fadeOut ?? 0, d));
  // intervals absolutos → relativos ao clipe (fora do clipe cai fora)
  const rel = mergeIntervals(
    clip.ducking.intervals
      .map((seg) => ({ s: seg.s - shift, e: seg.e - shift }))
      .filter((seg) => seg.e > 0 && seg.s < d)
      .map((seg) => ({ s: Math.max(0, seg.s), e: Math.min(d, seg.e) })),
  );
  const duckPts = buildDuckPoints({ ...clip.ducking, intervals: rel });
  const fadeAt = (t: number): number => {
    let g = 1;
    if (fi > 0.001 && t < fi) g *= t / fi;
    if (fo > 0.001 && t > d - fo) g *= Math.max(0, (d - t) / fo);
    return g;
  };
  const times = new Set<number>([0, d]);
  if (fi > 0.001) times.add(fi);
  if (fo > 0.001) times.add(d - fo);
  for (const p of duckPts) if (p.t > 0 && p.t < d) times.add(p.t);
  const pts: GainPoint[] = [];
  for (const t of [...times].sort((a, b) => a - b)) {
    const g = fadeAt(t) * evalGainPoints(duckPts, t);
    const last = pts[pts.length - 1];
    if (last && t <= last.t) continue;
    pts.push({ t: Math.round(t * 1000) / 1000, g: Math.round(g * 1e6) / 1e6 });
  }
  return pts;
}

/** Avalia o polígono (interpolação linear) em t segundos — a MESMA
 * matemática que o linearRampToValueAtTime do WebAudio faz no render. */
export function evalGainPoints(points: GainPoint[], t: number): number {
  if (!points.length) return 1;
  if (t <= points[0].t) return points[0].g;
  const last = points[points.length - 1];
  if (t >= last.t) return last.g;
  for (let i = 1; i < points.length; i++) {
    if (t <= points[i].t) {
      const a = points[i - 1];
      const b = points[i];
      const k = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
      return a.g + (b.g - a.g) * k;
    }
  }
  return last.g;
}

/* ------------------------------------------------------------------ */
/* SFX — síntese determinística dos 8 tipos do registry                 */
/* ------------------------------------------------------------------ */

export const SFX_TYPES = [
  'whoosh_fast',
  'whoosh_deep',
  'pop_bubble',
  'boom_impact',
  'ding_bell',
  'record_scratch',
  'mouse_click',
  'glitch_digital',
] as const;

export type SfxType = (typeof SFX_TYPES)[number];

export interface SfxResult {
  pcmL: Float32Array;
  pcmR: Float32Array;
  sampleRate: number;
  durationSec: number;
}

/** Ruído branco (LCG) de n amostras. */
function noise(n: number, rng: () => number): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rng() * 2 - 1;
  return out;
}

/** Low-pass com corte que DESCE ao longo do tempo (varredura por blocos
 * de 32 ms — som de "whoosh" clássico: agudo → grave). */
function sweepLowpass(pcm: Float32Array, sr: number, fromHz: number, toHz: number): Float32Array {
  const chunk = Math.max(64, Math.round(sr * 0.032));
  const out = new Float32Array(pcm.length);
  const nChunks = Math.ceil(pcm.length / chunk);
  for (let c = 0; c < nChunks; c++) {
    const k = nChunks > 1 ? c / (nChunks - 1) : 0;
    const fc = fromHz * Math.pow(toHz / fromHz, k); // sweep log
    const coefs = lowpassCoefs(fc, sr, 1.1);
    const from = c * chunk;
    const to = Math.min(pcm.length, from + chunk);
    // estado por chunk (leve descontinuidade aceitável: whoosh é transitório)
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let i = from; i < to; i++) {
      const x0 = pcm[i];
      const y0 = coefs.b0 * x0 + coefs.b1 * x1 + coefs.b2 * x2 - coefs.a1 * y1 - coefs.a2 * y2;
      out[i] = y0;
      x2 = x1;
      x1 = x0;
      y2 = y1;
      y1 = y0;
    }
  }
  return out;
}

/** Envelope exponencial de decaimento. */
function decayEnv(n: number, tauSamples: number): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.exp(-i / tauSamples);
  return out;
}

/** Seno com pitch que deriva (freq(t) via integral fase). */
function sineSweep(n: number, sr: number, f0: number, f1: number, tau?: number): Float32Array {
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const k = i / n;
    const f = f0 + (f1 - f0) * (tau ? 1 - Math.exp(-i / (tau * sr)) : k);
    phase += (2 * Math.PI * f) / sr;
    out[i] = Math.sin(phase);
  }
  return out;
}

/** Núcleo monofônico de cada SFX (sem volume — a escala vem depois). */
function sfxCore(type: SfxType, sr: number): { pcm: Float32Array; dur: number } {
  const sec = (s: number) => Math.round(s * sr);
  switch (type) {
    case 'whoosh_fast': {
      const dur = 0.45;
      const pcm = sweepLowpass(noise(sec(dur), lcg(1101)), sr, 3800, 320);
      for (let i = 0; i < pcm.length; i++) {
        const k = i / pcm.length;
        pcm[i] *= Math.sin(Math.PI * Math.min(1, k * 1.06)) ** 2; // ventre hump
      }
      return { pcm, dur };
    }
    case 'whoosh_deep': {
      const dur = 0.9;
      const w = sweepLowpass(noise(sec(dur), lcg(1102)), sr, 900, 70);
      const sub = sineSweep(sec(dur), sr, 82, 46);
      const env = decayEnv(sec(dur), sec(0.34));
      const pcm = new Float32Array(sec(dur));
      for (let i = 0; i < pcm.length; i++) pcm[i] = 0.7 * w[i] * Math.sin((Math.PI * i) / pcm.length) + 0.5 * sub[i] * env[i];
      return { pcm, dur };
    }
    case 'pop_bubble': {
      const dur = 0.09;
      const pop = sineSweep(sec(dur), sr, 640, 240);
      const env = decayEnv(sec(dur), sec(0.032));
      const pcm = new Float32Array(sec(dur));
      for (let i = 0; i < pcm.length; i++) pcm[i] = pop[i] * (i < sec(0.003) ? i / sec(0.003) : env[i]);
      return { pcm, dur };
    }
    case 'boom_impact': {
      const dur = 1.2;
      const n = sec(dur);
      const drop = sineSweep(n, sr, 84, 44, 0.12);
      const env = decayEnv(n, sec(0.32));
      const thump = applyFilterChain(noise(n, lcg(1103)), [lowpassCoefs(280, sr, 0.8)]);
      const pcm = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const burst = i < sec(0.07) ? thump[i] * (1 - i / sec(0.07)) : 0;
        pcm[i] = 0.9 * drop[i] * env[i] + 0.45 * burst;
      }
      return { pcm, dur };
    }
    case 'ding_bell': {
      const dur = 1.6;
      const n = sec(dur);
      const partials: [number, number, number][] = [
        [1567.98, 1, 0.62],
        [2637.02, 0.55, 0.45],
        [3951.07, 0.28, 0.3],
        [4405.33, 0.16, 0.22],
      ];
      const pcm = new Float32Array(n);
      for (const [f, a, tau] of partials) {
        const env = decayEnv(n, sec(tau));
        for (let i = 0; i < n; i++) pcm[i] += a * Math.sin((2 * Math.PI * f * i) / sr) * env[i];
      }
      for (let i = 0; i < sec(0.004) && i < n; i++) pcm[i] *= i / sec(0.004); // attack
      return { pcm, dur };
    }
    case 'record_scratch': {
      const dur = 0.38;
      const n = sec(dur);
      const pcm = new Float32Array(n);
      let phase = 0;
      const flips = [0, 0.1, 0.19, 0.28]; // duas idas e voltas
      let f = 190;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const seg = flips.findIndex((fl, idx) => t >= fl && (idx === flips.length - 1 || t < flips[idx + 1]));
        f = seg % 2 === 0 ? 190 + 530 * (t - (seg >= 0 ? flips[seg] : 0)) * 6 : 720 - 530 * (t - (seg >= 0 ? flips[seg] : 0)) * 6;
        f = Math.max(80, Math.min(900, f));
        phase += (2 * Math.PI * f) / sr;
        // dente-de-serra suavizada (3 harmônicos — menos áspera)
        const ph = (phase / (2 * Math.PI)) % 1;
        pcm[i] = (Math.sin(2 * Math.PI * ph) * 0.6 + Math.sin(4 * Math.PI * ph) * 0.25 + Math.sin(6 * Math.PI * ph) * 0.15);
        pcm[i] *= 0.55 + 0.45 * Math.sin((Math.PI * i) / n);
      }
      return { pcm, dur };
    }
    case 'mouse_click': {
      const dur = 0.05;
      const n = sec(dur);
      const click = applyFilterChain(noise(n, lcg(1104)), [highpassCoefs(2600, sr, 0.9)]);
      const body = new Float32Array(n);
      const env = decayEnv(n, sec(0.014));
      for (let i = 0; i < n; i++) body[i] = Math.sin((2 * Math.PI * 1750 * i) / sr) * env[i];
      const pcm = new Float32Array(n);
      for (let i = 0; i < n; i++) pcm[i] = 0.8 * click[i] * (i < sec(0.006) ? 1 - i / sec(0.006) : 0) + 0.5 * body[i];
      return { pcm, dur };
    }
    case 'glitch_digital': {
      const dur = 0.3;
      const n = sec(dur);
      const blockN = Math.floor(n / 8);
      const freqs = [220, 587, 110, 990, 147, 440, 196, 1245];
      const pcm = new Float32Array(n);
      for (let b = 0; b < 8; b++) {
        const from = b * blockN;
        const to = b === 7 ? n : from + blockN;
        const f = freqs[b];
        for (let i = from; i < to; i++) {
          const sq = Math.sin((2 * Math.PI * f * i) / sr) >= 0 ? 1 : -1;
          const gate = (i - from) % Math.max(1, sec(0.008)) < sec(0.004) ? 1 : 0.35; // stutter
          pcm[i] = sq * gate;
        }
      }
      // bitcrush 5 bits + fade de 8 ms nas pontas pra evitar estalo
      const QUANT = 32;
      for (let i = 0; i < n; i++) {
        pcm[i] = Math.round(pcm[i] * QUANT) / QUANT;
        const edge = Math.min(i, n - 1 - i);
        if (edge < sec(0.008)) pcm[i] *= edge / sec(0.008);
      }
      return { pcm, dur };
    }
  }
}

/** Sintetiza um SFX completo (estéreo duplicado do núcleo + volume dB).
 * O áudio NASCE AQUI — sem arquivo externo, sem fonte paga; o registry
 * promete "Insere efeito sonoro" e esta é a entrega honesta. */
export function synthesizeSfx(type: string, opts: { sampleRate?: number; volumeDb?: number } = {}): SfxResult {
  const sr = opts.sampleRate ?? 48000;
  const scale = dbToGain(opts.volumeDb ?? -6);
  if (!(SFX_TYPES as readonly string[]).includes(type)) {
    throw new Error(`SFX "${type}" não existe — os tipos reais são: ${SFX_TYPES.join(', ')}`);
  }
  const { pcm, dur } = sfxCore(type as SfxType, sr);
  const pcmL = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) pcmL[i] = pcm[i] * scale;
  return { pcmL, pcmR: pcmL.slice(), sampleRate: sr, durationSec: dur };
}

/* ------------------------------------------------------------------ */
/* Música procedural — 5 moods do registry, determinísticos (LCG)       */
/* ------------------------------------------------------------------ */

export const MUSIC_MOODS = ['lofi_chill', 'cinematic_epic', 'electronic_hype', 'acoustic_happy', 'suspense_dark'] as const;
export type MusicMood = (typeof MUSIC_MOODS)[number];

export interface MusicLoop {
  pcmL: Float32Array;
  pcmR: Float32Array;
  sampleRate: number;
  bpm: number;
  bars: number;
  durationSec: number;
  mood: MusicMood;
}

export interface MusicResult extends MusicLoop {
  measuredLufs: number | null;
  appliedGainDb: number;
  tiles: number;
}

/** MIDI → Hz. */
function hz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Acumula um seno com envelope de attack/decaimento no buffer. */
function addTone(buf: Float32Array, sr: number, at: number, dur: number, freq: number, amp: number, attack = 0.01, tau = 0.4, detune = 0) {
  const from = Math.max(0, Math.round(at * sr));
  const to = Math.min(buf.length, from + Math.round(dur * sr));
  const w = 2 * Math.PI * (freq * (1 + detune)) / sr;
  for (let i = from; i < to; i++) {
    const t = (i - from) / sr;
    const env = Math.min(1, attack > 0 ? t / attack : 1) * Math.exp(-Math.max(0, t - attack) / tau);
    buf[i] += amp * Math.sin(w * (i - from));
  }
}

/** Serra aditiva (8 harmônicos — banda limitada de verdade, sem aliasing feio). */
function addSaw(buf: Float32Array, sr: number, at: number, dur: number, freq: number, amp: number, attack = 0.005, tau = 0.35, pan = 0) {
  const from = Math.max(0, Math.round(at * sr));
  const to = Math.min(buf.length, from + Math.round(dur * sr));
  const osc: number[] = [];
  for (let k = 1; k <= 8; k++) osc.push((2 * Math.PI * freq * k) / sr);
  for (let i = from; i < to; i++) {
    const t = (i - from) / sr;
    const env = Math.min(1, attack > 0 ? t / attack : 1) * Math.exp(-Math.max(0, t - attack) / tau);
    let v = 0;
    for (let k = 0; k < 8; k++) v += Math.sin(osc[k] * (i - from)) / (k + 1);
    buf[i] += (amp * env * v) / 1.8;
  }
}

/** Kick: seno com pitch drop + envelope curto. */
function addKick(buf: Float32Array, sr: number, at: number, amp = 0.55) {
  const from = Math.round(at * sr);
  const n = Math.round(0.16 * sr);
  let phase = 0;
  for (let i = 0; i < n && from + i < buf.length; i++) {
    const t = i / sr;
    const f = 120 * Math.exp(-t / 0.02) + 44;
    phase += (2 * Math.PI * f) / sr;
    buf[from + i] += amp * Math.exp(-t / 0.07) * Math.sin(phase);
  }
}

/** Percussão de ruído filtrado (snare/shaker/hat). */
function addNoiseHit(buf: Float32Array, sr: number, at: number, amp: number, coefs: BiquadCoefs, durSec: number, rng: () => number, tau = 0.05) {
  const from = Math.max(0, Math.round(at * sr));
  const n = Math.min(buf.length - from, Math.round(durSec * sr));
  if (n <= 0) return;
  const burst = applyBiquad(noise(n, rng), coefs);
  for (let i = 0; i < n; i++) {
    buf[from + i] += amp * Math.exp(-i / (tau * sr)) * burst[i];
  }
}

/** Dedilhado Karplus–Strong (corda dedilhada de verdade: linha de delay
 * com filtro no laço — física honesta de corda, não sample importado). */
function addPluck(buf: Float32Array, sr: number, at: number, dur: number, freq: number, amp: number, decay = 0.984, rng: () => number) {
  const from = Math.max(0, Math.round(at * sr));
  const n = Math.min(buf.length - from, Math.round(dur * sr));
  if (n <= 0) return;
  const period = Math.max(2, Math.round(sr / freq));
  const dline = new Float32Array(period);
  for (let i = 0; i < period; i++) dline[i] = rng() * 2 - 1; // excitação: ruído da palheta
  let idx = 0;
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const cur = dline[idx];
    const nxt = dline[(idx + 1) % period];
    const filtered = 0.5 * (cur + nxt) * decay;
    dline[idx] = filtered;
    buf[from + i] += amp * cur;
    idx = (idx + 1) % period;
    if (idx === 0) prev = 0;
    void prev;
  }
}

/** Arranjo de cada mood sobre buffers estéreo (L com pan < 0, R com pan > 0
 * — na prática: pads levemente defasados, ritmo no centro). */
export function synthesizeMusicLoop(mood: string, opts: { sampleRate?: number; seed?: number } = {}): MusicLoop {
  const sr = opts.sampleRate ?? 48000;
  const seed = opts.seed ?? 7;
  const rng = lcg(seed);
  const mk = (dur: number) => [new Float32Array(Math.round(dur * sr)), new Float32Array(Math.round(dur * sr))];

  let bpm = 76;
  let bars = 4;
  const M: Record<MusicMood, () => MusicLoop> = {
    lofi_chill: () => {
      bpm = 76;
      bars = 4;
      const beat = 60 / bpm;
      const dur = bars * 4 * beat;
      const [L, R] = mk(dur);
      // Fmaj7 · Am7 · Dm7 · Gm7 (raiz F3, sétima maior jazzy, bemol na 4ª)
      const chords: number[][] = [
        [53, 57, 60, 64], // Fmaj7 (F A C E)
        [57, 60, 64, 67], // Am7 (A C E G)
        [50, 53, 57, 60], // Dm7 (D F A C)
        [55, 58, 62, 65], // Gm7 (G Bb D F)
      ];
      for (let bar = 0; bar < bars; bar++) {
        const t0 = bar * 4 * beat;
        const ch = chords[bar % 4];
        for (const note of ch) {
          // pad quente (senos em coro: 2 vozes defasadas L/R)
          addTone(L, sr, t0, 4 * beat * 0.98, hz(note), 0.09, 0.18, 3.2, -0.0016);
          addTone(R, sr, t0, 4 * beat * 0.98, hz(note), 0.09, 0.2, 3.2, 0.0016);
        }
        addKick(L, sr, t0, 0.5);
        addKick(R, sr, t0, 0.5);
        addKick(L, sr, t0 + 2 * beat, 0.38);
        addKick(R, sr, t0 + 2 * beat, 0.38);
        addNoiseHit(L, sr, t0 + beat, 0.16, lowpassCoefs(1800, sr, 0.8), 0.14, rng, 0.045);
        addNoiseHit(R, sr, t0 + beat, 0.16, lowpassCoefs(1800, sr, 0.8), 0.14, rng, 0.045);
        addNoiseHit(L, sr, t0 + 3 * beat, 0.16, lowpassCoefs(1800, sr, 0.8), 0.14, rng, 0.045);
        addNoiseHit(R, sr, t0 + 3 * beat, 0.16, lowpassCoefs(1800, sr, 0.8), 0.14, rng, 0.045);
        // baixo redondo (raiz, colcheia 1 e 3)
        addTone(L, sr, t0, beat * 1.6, hz(ch[0] - 12), 0.16, 0.02, 0.5);
        addTone(R, sr, t0, beat * 1.6, hz(ch[0] - 12), 0.16, 0.02, 0.5);
      }
      // chiado de vinil: ruído de piso constante, discreto e honesto
      const hiss = noise(Math.round(dur * sr), lcg(seed + 13));
      const hissF = applyBiquad(hiss, highpassCoefs(2000, sr, 0.7));
      for (let i = 0; i < L.length; i++) {
        L[i] += 0.004 * hissF[i];
        R[i] += 0.004 * hissF[i];
      }
      return { pcmL: L, pcmR: R, sampleRate: sr, bpm, bars, durationSec: dur, mood: 'lofi_chill' };
    },
    cinematic_epic: () => {
      bpm = 63;
      bars = 4;
      const beat = 60 / bpm;
      const dur = bars * 4 * beat;
      const [L, R] = mk(dur);
      // Am · F · C · G — tônica menor, ostinato de colcheias no violino-corda
      const roots = [45, 41, 48, 43];
      const melodySeq = [69, 72, 76, 74, 72, 69, 67, 64];
      for (let bar = 0; bar < bars; bar++) {
        const t0 = bar * 4 * beat;
        const root = roots[bar % 4];
        // drone grave (duo de cordas)
        addSaw(L, sr, t0, 4 * beat, hz(root - 12), 0.075, 0.35, 4, -0.001);
        addSaw(R, sr, t0, 4 * beat, hz(root - 12), 0.075, 0.4, 4, 0.001);
        addTone(L, sr, t0, 4 * beat, hz(root), 0.07, 0.25, 3);
        addTone(R, sr, t0, 4 * beat, hz(root), 0.07, 0.25, 3);
        // ostinato de colcheias (regiões médias, movendo por cima)
        for (let e = 0; e < 8; e++) {
          const note = melodySeq[(bar * 8 + e) % melodySeq.length];
          const amp = e % 2 === 0 ? 0.055 : 0.036;
          addSaw(L, sr, t0 + e * beat / 2, beat / 2 * 0.9, hz(note), amp, 0.01, 0.18, -0.002);
          addSaw(R, sr, t0 + e * beat / 2, beat / 2 * 0.9, hz(note), amp, 0.01, 0.18, 0.002);
        }
        // timpani no comecinho do compasso + swell no final
        addKick(L, sr, t0, 0.62);
        addKick(R, sr, t0, 0.62);
        if (bar === bars - 1) {
          addNoiseHit(L, sr, t0 + 2 * beat, 0.3, lowpassCoefs(900, sr, 0.7), 2.2 * beat, rng, 1.1);
          addNoiseHit(R, sr, t0 + 2 * beat, 0.3, lowpassCoefs(900, sr, 0.7), 2.2 * beat, rng, 1.1);
        }
      }
      return { pcmL: L, pcmR: R, sampleRate: sr, bpm, bars, durationSec: dur, mood: 'cinematic_epic' };
    },
    electronic_hype: () => {
      bpm = 128;
      bars = 2;
      const beat = 60 / bpm;
      const dur = bars * 4 * beat;
      const [L, R] = mk(dur);
      // Em: arp 16avos em Em pentatônica sobre bumbo 4x4
      const arp = [64, 67, 71, 74, 76, 74, 71, 67];
      for (let bar = 0; bar < bars; bar++) {
        const t0 = bar * 4 * beat;
        for (let b = 0; b < 4; b++) {
          addKick(L, sr, t0 + b * beat, 0.6);
          addKick(R, sr, t0 + b * beat, 0.6);
          addNoiseHit(L, sr, t0 + b * beat + beat / 2, 0.12, highpassCoefs(7000, sr, 0.8), 0.05, rng, 0.02);
          addNoiseHit(R, sr, t0 + b * beat + beat / 2, 0.14, highpassCoefs(7000, sr, 0.8), 0.05, rng, 0.02);
        }
        for (let s = 0; s < 16; s++) {
          const note = arp[(bar * 16 + s) % arp.length];
          const amp = 0.07 * (s % 4 === 0 ? 1.25 : s % 2 === 0 ? 0.9 : 0.55);
          addSaw(L, sr, t0 + s * beat / 4, beat / 4 * 0.85, hz(note), amp, 0.004, 0.09, -0.003);
          addSaw(R, sr, t0 + s * beat / 4, beat / 4 * 0.85, hz(note), amp, 0.004, 0.09, 0.003);
        }
        // baixo em oitava, nota longa por compasso
        addTone(L, sr, t0, 4 * beat * 0.95, hz(40), 0.17, 0.006, 1.2);
        addTone(R, sr, t0, 4 * beat * 0.95, hz(40), 0.17, 0.006, 1.2);
      }
      return { pcmL: L, pcmR: R, sampleRate: sr, bpm, bars, durationSec: dur, mood: 'electronic_hype' };
    },
    acoustic_happy: () => {
      bpm = 104;
      bars = 4;
      const beat = 60 / bpm;
      const dur = bars * 4 * beat;
      const [L, R] = mk(dur);
      // C · G · Am · F com dedilhado KS (strum de colcheias)
      const chords: number[][] = [
        [48, 55, 60, 64], // C (C G E)
        [43, 55, 59, 62], // G
        [45, 57, 60, 64], // Am
        [41, 53, 57, 60], // F
      ];
      const strum = [0, 2, 1, 2, 3, 2, 1, 2]; // padrão dedilhado (índice do acorde)
      for (let bar = 0; bar < bars; bar++) {
        const t0 = bar * 4 * beat;
        const ch = chords[bar % 4];
        for (let e = 0; e < 8; e++) {
          const note = ch[strum[e % strum.length]];
          const at = t0 + (e * beat) / 2 + (strum[e % strum.length] % 3) * 0.012; // levemente arrastado = humano
          addPluck(L, sr, at, beat, hz(note), 0.11, 0.985, rng);
          addPluck(R, sr, at + 0.006, beat, hz(note), 0.09, 0.985, rng);
        }
        // shaker discreto nos 16avos
        for (let s = 0; s < 8; s++) {
          addNoiseHit(L, sr, t0 + s * beat / 2, 0.05, highpassCoefs(5500, sr, 0.9), 0.03, rng, 0.02);
          addNoiseHit(R, sr, t0 + s * beat / 2 + 0.01, 0.05, highpassCoefs(5500, sr, 0.9), 0.03, rng, 0.02);
        }
      }
      return { pcmL: L, pcmR: R, sampleRate: sr, bpm, bars, durationSec: dur, mood: 'acoustic_happy' };
    },
    suspense_dark: () => {
      bpm = 60;
      bars = 2;
      const beat = 60 / bpm;
      const dur = bars * 4 * beat;
      const [L, R] = mk(dur);
      // drone Dm com tritono à espreita (G#) + pulso esparso + sub-boom
      for (let i = 0; i < 2; i++) {
        const t0 = i * 4 * beat;
        addTone(L, sr, t0, 4 * beat, hz(38), 0.11, 0.4, 5, -0.002); // D2
        addTone(R, sr, t0, 4 * beat, hz(38), 0.11, 0.45, 5, 0.002);
        addTone(L, sr, t0, 4 * beat, hz(50), 0.06, 0.4, 5, 0); // D3
        addTone(R, sr, t0, 4 * beat, hz(54), 0.045, 0.6, 6, 0.004); // G#3 (tritono)
        // pulso no tempo 1 e 3.5
        addKick(L, sr, t0, 0.42);
        addKick(R, sr, t0, 0.42);
        addKick(L, sr, t0 + 3.5 * beat, 0.3);
        addKick(R, sr, t0 + 3.5 * beat, 0.3);
        // ar abafado (ruído sub-grave arpejando devagar)
        addNoiseHit(L, sr, t0 + 2 * beat, 0.1, lowpassCoefs(500, sr, 0.6), 1.4 * beat, rng, 0.8);
        addNoiseHit(R, sr, t0 + 2 * beat, 0.1, lowpassCoefs(500, sr, 0.6), 1.4 * beat, rng, 0.8);
      }
      return { pcmL: L, pcmR: R, sampleRate: sr, bpm, bars, durationSec: dur, mood: 'suspense_dark' };
    },
  };
  const fn = M[(MUSIC_MOODS as readonly string[]).includes(mood) ? (mood as MusicMood) : null as unknown as MusicMood];
  if (!fn) {
    throw new Error(`Mood "${mood}" não existe — os moods reais são: ${MUSIC_MOODS.join(', ')}`);
  }
  return fn();
}

/** Gera a trilha do tamanho EXATO do span (loop se pedido), mede o LUFS
 * e escala pro alvo do registry (volume_lufs) — a promessa "trilha no
 * clima pedido" com loudness declarado, não volume inventado. */
export function fitMusicToSpan(
  mood: string,
  spanSec: number,
  opts: { loopToFit?: boolean; targetLufs?: number; sampleRate?: number; seed?: number; fadeInSec?: number; fadeOutSec?: number } = {},
): MusicResult {
  if (!(spanSec > 0.2)) throw new Error('Span da trilha curto demais (<0.2s) — nada a preencher.');
  const loop = synthesizeMusicLoop(mood, opts);
  const sr = loop.sampleRate;
  const spanN = Math.round(spanSec * sr);
  const loopN = loop.pcmL.length;
  // loop_to_fit=false = UM loop no tamanho natural dele (12.6s de lofi não
  // viram 10s de lofi); true = preenche o span inteiro repetindo.
  const tiles = opts.loopToFit === false ? 1 : Math.max(1, Math.ceil(spanN / loopN));
  const outN = opts.loopToFit === false ? loopN : Math.min(spanN, tiles * loopN);
  const L = new Float32Array(outN);
  const R = new Float32Array(outN);
  for (let t = 0; t < tiles && t * loopN < outN; t++) {
    const from = t * loopN;
    const n = Math.min(loopN, outN - from);
    L.set(loop.pcmL.subarray(0, n), from);
    R.set(loop.pcmR.subarray(0, n), from);
  }
  // caudas: fade suave nas bordas do span (sem estalo no corte)
  const fi = Math.round((opts.fadeInSec ?? 0.35) * sr);
  const fo = Math.round((opts.fadeOutSec ?? 1.2) * sr);
  for (let i = 0; i < fi && i < L.length; i++) {
    const k = i / fi;
    L[i] *= k;
    R[i] *= k;
  }
  for (let i = 0; i < fo && i < L.length; i++) {
    const k = i / fo;
    L[L.length - 1 - i] *= k;
    R[R.length - 1 - i] *= k;
  }
  const target = opts.targetLufs ?? -24;
  const measured = measureIntegratedLufs([L, R], sr);
  let appliedGainDb = 0;
  let outL = L;
  let outR = R;
  if (measured != null && target > -70) {
    const g = dbToGain(target - measured);
    appliedGainDb = gainToDb(g);
    outL = new Float32Array(L.length);
    outR = new Float32Array(R.length);
    for (let i = 0; i < L.length; i++) {
      outL[i] = L[i] * g;
      outR[i] = R[i] * g;
    }
  }
  return {
    pcmL: outL,
    pcmR: outR,
    sampleRate: sr,
    bpm: loop.bpm,
    bars: loop.bars,
    durationSec: L.length / sr,
    mood: loop.mood,
    measuredLufs: measured,
    appliedGainDb: Math.round(appliedGainDb * 10) / 10,
    tiles,
  };
}

/* ------------------------------------------------------------------ */
/* Stems — DSP de canal-central/lateral + banda vocal (NÃO é IA)        */
/* ------------------------------------------------------------------ */

export type StemMode = 'isolate_voice' | 'remove_background_noise' | 'extract_instrumental';

export interface StemResult {
  L: Float32Array;
  R: Float32Array;
  note: string;
}

/** Separa um stem por DSP honesto:
 * - estéreo: voz mora no CENTRO (mid), instrumental espalhado (side) —
 *   karaoke clássico; banda vocal 180–5200 Hz aplicada no stem de voz e
 *   resgate de graves no instrumental;
 * - mono: sem eixo espacial — sobrevive a BANDA vocal (o que a voz ocupa
 *   no espectro), nota honesta na resposta;
 * - remove_background_noise: high-pass 85 Hz + expander de piso (o ruído
 *   de fundo É rebaixado; ruído transiente permanece — sem prometer magia).
 */
export function separateStem(pcmL: Float32Array, pcmR: Float32Array | null, mode: StemMode, sampleRate: number): StemResult {
  const stereo = !!pcmR && pcmR.length === pcmL.length;
  const n = pcmL.length;

  if (mode === 'remove_background_noise') {
    const hp = applyFilterChain(pcmL, [highpassCoefs(85, sampleRate, 0.7071)]);
    let voice = hp;
    let other: Float32Array | null = null;
    if (stereo && pcmR) other = applyFilterChain(pcmR, [highpassCoefs(85, sampleRate, 0.7071)]);
    const gate = (x: Float32Array): Float32Array => {
      const out = new Float32Array(x.length);
      const thr = dbToGain(-40);
      const atkA = Math.exp(-1 / (0.005 * sampleRate));
      const relA = Math.exp(-1 / (0.14 * sampleRate));
      let env = 0;
      for (let i = 0; i < x.length; i++) {
        const a = Math.abs(x[i]);
        env = a > env ? atkA * env + (1 - atkA) * a : relA * env + (1 - relA) * a;
        // curva do expansor: (env/limiar)^0.8 — abaixo de −40 dBFS cai
        // rápido (piso a −48 dB já perde ~2/3); mínimo ×0.05 (−26 dB)
        const g = env >= thr ? 1 : Math.max(0.05, Math.pow(env / thr, 0.8));
        out[i] = x[i] * g;
      }
      return out;
    };
    voice = gate(hp);
    if (other) other = gate(other);
    return {
      L: voice,
      R: other ?? voice,
      note: 'Expansor de piso: abaixo de −40 dBFS o ganho segue (env/limiar)^0.8 (piso a −48 dB já perde ~2/3; mínimo ×0.05 = −26 dB); transientes permanecem (é DSP de piso, não remoção mágica) + high-pass 85 Hz.',
    };
  }

  if (stereo && pcmR) {
    const mid = new Float32Array(n);
    const side = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      mid[i] = (pcmL[i] + pcmR[i]) / 2;
      side[i] = (pcmL[i] - pcmR[i]) / 2;
    }
    if (mode === 'isolate_voice') {
      const L = applyFilterChain(mid, [highpassCoefs(180, sampleRate, 0.7071), lowpassCoefs(5200, sampleRate, 0.7071)]);
      return { L, R: L.slice(), note: 'Voz isolada pelo eixo central (mid L+R/2) com banda vocal 180–5200 Hz — karaoke DSP, não modelo de IA.' };
    }
    // extract_instrumental: side + resgate de graves do mid
    const bass = applyFilterChain(mid, [lowpassCoefs(110, sampleRate, 0.7071)]);
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      L[i] = side[i] * 0.9 + bass[i] * 0.7;
      R[i] = -side[i] * 0.9 + bass[i] * 0.7;
    }
    return { L, R, note: 'Instrumental pelo eixo lateral (side L−R/2 — o centro, onde a voz mora, é removido) + graves do central resgatados a 70%.' };
  }

  // mono: eixo espacial não existe — banda vocal é o critério honesto
  const voiceBand = applyFilterChain(pcmL, [highpassCoefs(180, sampleRate, 0.7071), lowpassCoefs(5200, sampleRate, 0.7071)]);
  if (mode === 'isolate_voice') {
    return { L: voiceBand, R: voiceBand.slice(), note: 'Arquivo MONO: sem eixo central/lateral — isolado por banda vocal 180–5200 Hz (aproximação declarada).' };
  }
  const L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = pcmL[i] - voiceBand[i] * 0.85;
  return { L, R: L.slice(), note: 'Arquivo MONO: instrumental = sinal fora da banda vocal (180–5200 Hz) a 85% de subtração — aproximação declarada.' };
}

/* ------------------------------------------------------------------ */
/* [t71/C2] O MELHORADOR DE ÁUDIO — a cadeia como CONSTANTE ÚNICA     */
/* ------------------------------------------------------------------ */

/**
 * [t71] A CADEIA do "Melhorar áudio" — a arquitetura EXATA do original
 * (o decreto do dono: "copie somente a arquitetura do que esse melhorador
 * faz"). Valores byte a byte do ramo `opts.enhance` "Padrão OBS Voz Clara"
 * do AudioEngine (audio.ts:156-175 — a fonte histórica): highpass 85Hz
 * corta o ruído grave → compressor −24dB suave (knee 14, ratio 3.5) →
 * limitador −1.5dB/20:1 (não deixa estourar) → makeup 1.2× (+20%).
 *
 * A partir daqui ESTA constante é a fonte ÚNICA: o AudioEngine (sessão/
 * prévia) e o renderAudioMix (export offline) consomem os MESMOS valores —
 * nunca duas verdades (a régua t48 aplicada à cadeia inteira). NADA além,
 * NADA a menos: nenhum destes valores é exposto como parâmetro de tool.
 */
export const ENHANCE_CHAIN = {
  highpassHz: 85,
  compressor: { thresholdDb: -24, kneeDb: 14, ratio: 3.5, attackSec: 0.006, releaseSec: 0.25 },
  limiter: { thresholdDb: -1.5, ratio: 20, attackSec: 0.002, releaseSec: 0.1 },
  makeupGain: 1.2,
} as const;

/** [t71] A frase honesta da cadeia — a tool (summary), o hint do toggle e a
 *  documentação bebem da MESMA descrição (uma verdade só). */
export function describeEnhanceChain(): string {
  const { highpassHz, compressor, limiter, makeupGain } = ENHANCE_CHAIN;
  return (
    `highpass ${highpassHz}Hz corta o ruído grave · compressor ${compressor.thresholdDb}dB suave (knee ${compressor.kneeDb}, ratio ${compressor.ratio}) · ` +
    `limitador ${limiter.thresholdDb}dB/${limiter.ratio}:1 não deixa estourar · +${Math.round((makeupGain - 1) * 100)}% de ganho`
  );
}

/** [t71] Clipe mínimo pro plano do melhorador — duck-typed: aceita
 *  TimelineClipLite / TimelineClipItem / HarnessClip (o dono do tipo nunca
 *  é importado de volta — a régua das libs puras da casa). */
export interface EnhancePlanClip {
  id: string;
  name?: string | null;
  enhance?: boolean;
  [k: string]: unknown;
}

export interface EnhancePlanChange {
  id: string;
  name: string;
  action: 'on' | 'off';
  already: boolean;
}

export interface EnhancePlanResult {
  ok: boolean;
  /** ok=true: as mudanças a aplicar (id → novo valor de enhance). */
  changes: EnhancePlanChange[];
  /** Notas honestas dos poupados (idempotência, sem-voz, etc.). */
  notes: string[];
  /** ok=false: o motivo + candidatos, no molde da recusa-que-ensina. */
  reason?: string;
}

/**
 * [t71] O PLANO PURO do melhorador — a decisão sem I/O (testável em Node):
 * quem liga/desliga, quem já estava, quem não é voz. O handler da tool
 * (enhanceVoiceTool) APLICA este plano no campo REAL e narra o summary.
 *
 * `isVoiceCarrier` entra por PARÂMETRO (injeção — a régua t61 vive em
 * voiceCarrier.ts e lê o registry de arquivos; esta lib segue zero-DOM/
 * zero-import para a prova Node bater determinística). O executor passa
 * `isVoiceCarrierClip` — a MESMA régua do ducking/normalize.
 */
export function planEnhanceVoice(
  clips: EnhancePlanClip[],
  opts: { clipId?: string; enabled: boolean; isVoiceCarrier: (c: EnhancePlanClip) => boolean },
): EnhancePlanResult {
  const enabled = opts.enabled !== false;

  // clip_id específico: UM alvo, recusa-que-ensina se não existir.
  if (opts.clipId != null && opts.clipId !== '') {
    const target = clips.find((c) => c.id === opts.clipId);
    if (!target) {
      const candidates = clips.slice(0, 8).map((c) => `${c.id} (${String(c.name ?? '').slice(0, 20)})`).join(' · ');
      return {
        ok: false,
        changes: [],
        notes: [],
        reason: `Clipe "${opts.clipId}" não existe na timeline. Candidatos: ${candidates || 'timeline vazia'}. Os ids vêm do timeline_get_clips / ponte_get_context.`,
      };
    }
    const already = target.enhance === enabled;
    return {
      ok: true,
      changes: [{ id: target.id, name: String(target.name ?? target.id).slice(0, 24), action: enabled ? 'on' : 'off', already }],
      notes: already
        ? [`"${String(target.name ?? target.id).slice(0, 24)}" já estava ${enabled ? 'ligado' : 'desligado'} (nada mudou)`]
        : [],
    };
  }

  // sem clip_id: TODOS os portadores de voz (a régua injetada — a mesma
  // fonte de PCM do ducking/normalize; trilha music_* e SFX sfx_* poupados).
  const targets = clips.filter((c) => opts.isVoiceCarrier(c));
  if (!targets.length) {
    return {
      ok: false,
      changes: [],
      notes: [],
      reason:
        'Nenhum clipe com voz pra melhorar — a régua: clipes cujo ARQUIVO é vídeo ou áudio de voz (a mesma fonte de PCM que o ducking lê), poupando trilha/SFX (music_*/sfx_*). Se o clipe veio da aba Mídia, o arquivo dele precisa estar em memória.',
    };
  }
  const changes: EnhancePlanChange[] = [];
  const notes: string[] = [];
  for (const c of targets) {
    const already = c.enhance === enabled;
    changes.push({ id: c.id, name: String(c.name ?? c.id).slice(0, 24), action: enabled ? 'on' : 'off', already });
    if (already) notes.push(`"${String(c.name ?? c.id).slice(0, 24)}" já estava ${enabled ? 'ligado' : 'desligado'} (nada mudou)`);
  }
  return { ok: true, changes, notes };
}
