/**
 * [t85/P0] A ANÁLISE DE ÁUDIO — os "olhOS para os ouvidos".
 *
 * O campo (rodada v1.7.11) mediu e reclamou: **não existe análise de
 * áudio** — nenhuma das 12 tools que ele tentou responder "não existe".
 * Sem ela, tudo é proporcional: a imagem entra onde o AGENTE CHUTOU, não
 * onde a SÍLABA começa; o corte cai no meio da palavra; o b-roll cobre a
 * fala em vez de escalar no respiro.
 *
 * A ferramenta proposta pelo campo (e agora REAL) devolve, em UMA chamada:
 *
 *   envelope        — RMS por janela, em dBFS (desenha a waveform)
 *   speech_segments — a fala medida (VAD), com início e fim
 *   silences        — os vãos, com o comprimento
 *   onsets          — os ataques de sílaba (onde a imagem deve entrar)
 *
 * Lib PURA (sem imports, sem DOM): o executor só decodifica e entrega; a
 * matemática é medida pela prova (verify-t85) com um SINAL SINTÉTICO de
 * tempo conhecido — burst em 1,0 s e 2,0 s — e o erro é conferido em ms.
 */

export interface PeaksOpts {
  /** janela do envelope e da análise (ms) */
  windowMs?: number;
  /** limiar do VAD (dBFS) */
  thresholdDb?: number;
  /** silêncio mínimo para contar como pausa (ms) */
  minSilenceMs?: number;
  /** quanto o nível precisa subir para ser um ataque (dB) */
  onsetRiseDb?: number;
  /** intervalo mínimo entre dois ataques (ms) */
  onsetMinGapMs?: number;
}

export interface PeaksSegment {
  start: number;
  end: number;
}

export interface PeaksSilence {
  start: number;
  end: number;
  len: number;
}

export interface PeaksResult {
  /** RMS de cada janela, em dBFS (o silêncio de verdade é −Infinity → -120) */
  envelope: number[];
  windowMs: number;
  speechSegments: PeaksSegment[];
  silences: PeaksSilence[];
  /** os ataques de sílaba, em segundos */
  onsets: number[];
  durationSec: number;
  /** o pico e o RMS globais, em dBFS */
  peakDb: number;
  rmsDb: number;
}

const FLOOR_DB = -120;

/** amplitude → dBFS (com piso honesto: o silêncio é −120 dB, não −Infinity) */
export function ampToDb(amp: number): number {
  if (!(amp > 0)) return FLOOR_DB;
  const db = 20 * Math.log10(amp);
  return db < FLOOR_DB ? FLOOR_DB : db;
}

const r3 = (n: number): number => Math.round(n * 1000) / 1000;

/**
 * A análise completa: envelope + fala + silêncios + ataques.
 * `pcm` é mono (o executor já mixa os canais) na taxa `sampleRate`.
 */
export function analyzePeaks(pcm: Float32Array, sampleRate: number, opts: PeaksOpts = {}): PeaksResult {
  const windowMs = Math.max(5, Math.min(200, Number(opts.windowMs ?? 25)));
  const thresholdDb = Number(opts.thresholdDb ?? -32);
  const minSilenceMs = Number(opts.minSilenceMs ?? 250);
  const onsetRiseDb = Number(opts.onsetRiseDb ?? 6);
  const onsetMinGapMs = Number(opts.onsetMinGapMs ?? 120);

  const sr = Math.max(1, Math.floor(sampleRate));
  const win = Math.max(1, Math.round((sr * windowMs) / 1000));
  const durationSec = pcm.length / sr;

  // 1) o envelope: RMS por janela, em dBFS
  const envelope: number[] = [];
  let sumSq = 0;
  let count = 0;
  let peak = 0;
  for (let i = 0; i < pcm.length; i += win) {
    const end = Math.min(i + win, pcm.length);
    let s = 0;
    for (let j = i; j < end; j++) {
      const v = pcm[j];
      s += v * v;
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
    }
    const n = Math.max(1, end - i);
    const rms = Math.sqrt(s / n);
    sumSq += s;
    count += n;
    envelope.push(ampToDb(rms));
  }
  const rmsDb = ampToDb(count > 0 ? Math.sqrt(sumSq / count) : 0);
  const peakDb = ampToDb(peak);

  // 2) a fala (VAD): as janelas acima do limiar, coladas em segmentos
  const winSec = win / sr;
  const speechSegments: PeaksSegment[] = [];
  const silences: PeaksSilence[] = [];
  let inSpeech = false;
  let segStart = 0;
  let silStart = 0;
  const minSilenceSec = minSilenceMs / 1000;
  for (let w = 0; w < envelope.length; w++) {
    const isSpeech = envelope[w] > thresholdDb;
    const t = w * winSec;
    if (isSpeech && !inSpeech) {
      inSpeech = true;
      segStart = t;
    } else if (!isSpeech && inSpeech) {
      inSpeech = false;
      speechSegments.push({ start: r3(segStart), end: r3(t) });
      silStart = t;
    }
  }
  if (inSpeech) {
    speechSegments.push({ start: r3(segStart), end: r3(durationSec) });
    silStart = durationSec;
  }
  // os vãos: entre os segmentos de fala (e as bordas), só os que duram o mínimo
  let cursor = 0;
  for (const seg of speechSegments) {
    if (seg.start - cursor >= minSilenceSec - 1e-9) {
      silences.push({ start: r3(cursor), end: r3(seg.start), len: r3(seg.start - cursor) });
    }
    cursor = seg.end;
  }
  if (durationSec - cursor >= minSilenceSec - 1e-9) {
    silences.push({ start: r3(cursor), end: r3(durationSec), len: r3(durationSec - cursor) });
  }

  // 3) os ataques: a janela sobe X dB acima do vale recente e é o pico local
  const lookback = Math.max(1, Math.round(100 / windowMs));
  const onsets: number[] = [];
  let lastOnset = -Infinity;
  for (let w = lookback; w < envelope.length; w++) {
    const cur = envelope[w];
    let valley = Infinity;
    for (let k = Math.max(0, w - lookback); k < w; k++) {
      if (envelope[k] < valley) valley = envelope[k];
    }
    const next = envelope[w + 1] ?? -Infinity;
    const rise = cur - (valley === Infinity ? FLOOR_DB : valley);
    const isPeak = cur >= next;
    if (rise >= onsetRiseDb && isPeak && (w * winSec - lastOnset) * 1000 >= onsetMinGapMs) {
      onsets.push(r3(w * winSec));
      lastOnset = w * winSec;
    }
  }

  return {
    envelope,
    windowMs,
    speechSegments,
    silences,
    onsets,
    durationSec: r3(durationSec),
    peakDb: Math.round(peakDb * 10) / 10,
    rmsDb: Math.round(rmsDb * 10) / 10,
  };
}
