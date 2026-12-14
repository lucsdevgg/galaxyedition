// GalaxyCut — legendas automáticas com IA (Whisper via transformers.js, 100% no navegador)
"use client";

import { create } from "zustand";
import { registry } from "./media";
import { KaraokeWord, Clip } from "./types";
import { decodeAudioOf } from "./wav";

export interface SubSegment {
  start: number;
  end: number;
  text: string;
  words?: KaraokeWord[]; // tempos por palavra (relativos ao começo do segmento)
}

export interface WhisperProgress {
  stage: string; // "download" | "prepare" | "transcribe"
  pct: number; // 0..1
  window?: number; // janela atual (transcrição em pedaços)
  windows?: number; // total de janelas
  perWinSec?: number; // v7.3: segundos estimados por janela (pro ~restante)
}

export type WhisperModelId = "tiny" | "base" | "small";

export const WHISPER_MODELS: { id: WhisperModelId; label: string; hint: string }[] = [
  { id: "tiny", label: "Rápido", hint: "~40 MB · mais erros, mas voa" },
  { id: "base", label: "Equilibrado", hint: "~80 MB · bom pra português" },
  { id: "small", label: "Preciso", hint: "~250 MB · detecta bem mais palavras (demora mais)" },
];

// import() dinâmico de URL externa sem o bundler enxergar (legado — hoje o worker importa direto)
const dynImport = new Function("u", "return import(u)") as (u: string) => Promise<Record<string, unknown>>;

// [t95] O MOTOR mora no app (public/whisper/*, gerado por scripts/build-whisper-runtime.mjs
// e conferido por scripts/verify-t95-whisper-local.mjs): antes vinha de um CDN externo e
// a legenda automática morria sem internet.
const TRANSFORMERS_URL = "/whisper/transformers.min.mjs";
/** [t95] onde os arquivos do WASM do onnxruntime moram — relativo ao app (servidor local e site estático). */
const WHISPER_WASM_PATHS = "/whisper/";
// v7.1: modelos da XENOVA — os "onnx-community" não têm cross-attentions nos
// pesos quantizados, então o return_timestamps:"word" falhava no final com
// "Model outputs must contain cross attentions" (o bug que travava em 10% e
// terminava sem legenda nenhuma). Os da Xenova foram exportados com
// output_attentions=True e o karaokê funciona (testado com áudio real).
// [t38] exportados p/ a lib localModelsStatus DERIVAR o estado do cache
// (fonte única — zero cópia, zero drift, molde t34 EFFECT_CATALOG).
export const MODEL_IDS: Record<WhisperModelId, string> = {
  tiny: "Xenova/whisper-tiny",
  base: "Xenova/whisper-base",
  small: "Xenova/whisper-small",
};
// cadeia de fallback: pedido → base → tiny (nunca deixa o usuário na mão)
export function fallbackChain(requested: WhisperModelId): string[] {
  const order: WhisperModelId[] = requested === "small" ? [requested, "base", "tiny"] : requested === "tiny" ? [requested, "base"] : [requested, "tiny"];
  return order.map((m) => MODEL_IDS[m]);
}

// ---------------- Web Worker PERSISTENTE (v7.3) ----------------
// Um worker só pra TODA a sessão: o modelo carrega UMA vez e o asrCache do
// worker sobrevive entre transcrições (nada de "baixando o modelo" de novo a
// cada legenda). Cancelar = matar o worker (a próxima transcrição recria e
// pega o modelo do cache do navegador em segundos).

interface WorkerMsg {
  job?: number;
  type: string;
  stage?: string;
  pct?: number;
  range?: number;
  window?: number;
  windows?: number;
  secs?: number;
  words?: RawWord[];
  message?: string;
  model?: string;
}

// [t61/bug3] TETO DE SEGURANÇA — o WASM mora no worker, mas se a inferência
// pendurar (classe de falha real: q8/wasm + return_timestamps:"word" — a
// v7.1 documenta o tail de cross-attentions), a promessa NUNCA vence e quem
// aguarda morre junto (dogfood do dono: 3 repros, ponte congelada 2,5-5+min,
// app fechado na mão). O teto mata o worker suspeito, devolve erro honesto e
// a próxima transcrição recria o worker (pegando o modelo do cache em segundos).
export const TRANSCRIBE_TIMEOUT_MS = 120_000;

/** [v1.7.11/campo] Teto PROPORCIONAL à duração do áudio — o dogfood do dono
 * (short de 19,25s, 3 repros) provou que o base/wasm na máquina dele roda
 * ~6-8× o tempo real: 19s de voz ≈ 2min, EXATAMENTE no fio da navalha do
 * teto fixo. Clipe curto continua com o piso de 120s; clipe longo sobe até
 * o cap de 300s (transcrição de targeted clip do word-sync não morre mais
 * por chegar 30s tarde). */
export function transcribeTimeoutMsFor(durationSec: number): number {
  if (Number.isFinite(durationSec) !== true || durationSec <= 0) return TRANSCRIBE_TIMEOUT_MS;
  return Math.round(Math.min(300_000, Math.max(TRANSCRIBE_TIMEOUT_MS, durationSec * 8_000)));
}
/** [t61/bug3] Teto maior pro DOWNLOAD explícito (botão Modelos): 1ª vez pode
 * demorar em rede lenta — progresso segue visível, mas rede estacada morre
 * honesta em 5min em vez de pendurar para sempre. */
export const DOWNLOAD_TIMEOUT_MS = 300_000;

// [t61/bug3] LISTENERS POR JOB — antes: UMA escuta global solta; duas
// transcrições sobrepostas roubavam a resposta uma da outra (a segunda
// sobrescrevia a escuta e a primeira ficava órfã para sempre). Agora cada
// job tem a sua escuta no Map, o onmessage despacha pela etiqueta do job e
// um crash do worker (onerror, sem job) avisa TODOS os vivos.
let whisperWorker: Worker | null = null;
let whisperJobSeq = 0;
const workerListeners = new Map<number, (m: WorkerMsg) => void>();
/** rejeições pendentes por job (o botão Cancelar dispara todas) */
const pendingCancels = new Map<number, (reason: Error) => void>();

function ensureWhisperWorker(): Worker {
  if (whisperWorker) return whisperWorker;
  const blob = new Blob([WORKER_SRC], { type: "text/javascript" });
  const url = URL.createObjectURL(blob);
  const w = new Worker(url, { type: "module" });
  w.onmessage = (ev: MessageEvent) => {
    const m = ev.data as WorkerMsg;
    const listener = m?.job != null ? workerListeners.get(m.job) : workerListeners.values().next().value;
    listener?.(m);
  };
  w.onerror = (e) => {
    // crash de worker NÃO tem etiqueta de job: avisa todos os escutantes vivos
    const err: WorkerMsg = { type: "error", message: e.message || "o worker de IA não abriu" };
    for (const listener of [...workerListeners.values()]) listener(err);
  };
  whisperWorker = w;
  return w;
}

/** Cancela a transcrição em andamento — o worker é morto na hora. */
export function cancelTranscription() {
  if (whisperWorker) {
    whisperWorker.terminate();
    whisperWorker = null;
  }
  const rejects = [...pendingCancels.values()];
  workerListeners.clear();
  pendingCancels.clear();
  for (const reject of rejects) reject(new Error("cancelada pelo usuário"));
}

/** [t38] chave do cache de prontidão — exportada p/ localModelsStatus ler a MESMA chave (fonte única). */
export function whisperReadyKey(repoId: string): string {
  return `gc_whisper_ready:${repoId}`;
}

/** O modelo já foi baixado/carregado alguma vez? (guarda no localStorage) */
function modelCached(repoId: string): boolean {
  try {
    return localStorage.getItem(whisperReadyKey(repoId)) === "1";
  } catch {
    return false;
  }
}
function markModelCached(repoId: string) {
  try {
    localStorage.setItem(whisperReadyKey(repoId), "1");
  } catch {
    /* noop */
  }
}

/** v7.3: o AVANÇO da barra roda na THREAD PRINCIPAL. O WASM roda síncrono no
 *  worker e bloqueia o event loop dele — o heartbeat antigo (setInterval lá)
 *  nunca disparava e a barra congelava em 10% exatos. Aqui: cada janela
 *  começa com uma base fixa e a estimativa anda aqui fora até o worker
 *  respirar e contar quanto tempo a janela levou DE VERDADE (recalibra). */
function makeEstimatingProgress(onProgress: (p: WhisperProgress) => void, cached: boolean) {
  let timer: number | null = null;
  let estPerWin = 15; // chute inicial em segundos — recalibrado com medidas reais
  let lastPerWin = estPerWin;
  const stop = () => {
    if (timer != null) {
      clearInterval(timer);
      timer = null;
    }
  };
  const feed = (m: WorkerMsg) => {
    if (m.type === "stage" && m.stage) {
      stop();
      const stage = m.stage === "download" && cached ? "prepare" : m.stage;
      onProgress({ stage, pct: m.pct ?? 0 });
    } else if (m.type === "windowStart") {
      stop();
      const base = m.pct ?? 0;
      const range = m.range ?? 0;
      const w = m.window ?? 0;
      const n = m.windows ?? 0;
      const t0 = performance.now();
      onProgress({ stage: "transcribe", pct: base, window: w, windows: n, perWinSec: Math.round(estPerWin) });
      timer = window.setInterval(() => {
        const elapsed = (performance.now() - t0) / (estPerWin * 1000);
        // avanço assintótico suave que não trava em 88%
        const frac = Math.min(0.96, 1 - Math.exp(-elapsed * 1.4));
        onProgress({ stage: "transcribe", pct: base + range * frac, window: w, windows: n, perWinSec: Math.round(estPerWin) });
      }, 300);
    } else if (m.type === "windowDone") {
      const measured = Math.max(1, m.secs ?? estPerWin);
      estPerWin = 0.4 * estPerWin + 0.6 * measured;
      lastPerWin = estPerWin;
      stop();
      onProgress({ stage: "transcribe", pct: m.pct ?? 0, window: m.window, windows: m.windows, perWinSec: Math.round(estPerWin) });
    }
  };
  return { feed, stop, get perWinSec() { return lastPerWin; } };
}

// código do worker (blob module): carrega o transformers.js LOCAL, mantém o
// cache de pipelines e responde TUDO com a etiqueta do job (worker persistente
// = várias transcrições na mesma sessão, modelo carregado 1× só)
const WORKER_SRC = `
// [t95] o worker roda de uma URL BLOB: um import("/whisper/...") relativo ao app
// falha com "Failed to resolve module specifier" (visto no navegador). Por isso a
// URL do módulo é ABSOLUTA, montada aqui a partir da origem do app.
const URL_MODULO = new URL("${TRANSFORMERS_URL}", self.location.origin).href;
const mod = await import(URL_MODULO);

// configurações seguras pro Web Worker (evita travamento com multi-threading)
const env = mod.env;
env.allowLocalModels = false;
env.useBrowserCache = true;
if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
  // [t95] o módulo traz o CDN CRAVADO como default de wasmPaths (G.wasm.wasmPaths = "https://cdn.*")
  // — sem esta linha o WASM de 22 MB continuaria vindo de fora e o "sem CDN" seria só do JS.
  env.backends.onnx.wasm.wasmPaths = "${WHISPER_WASM_PATHS}"; // interpolado pelo template: no worker essa constante não existe
}

// [t95] pipeline carregado SOB DEMANDA: no módulo, esse nome é uma das classes
// re-exportadas pelo transformers.js (class Pipeline) — chamá-lo quebraria. A
// carga dinâmica resolve para a função de verdade e só paga o custo na 1ª legenda.
let _pipeline = null;
async function pipeline(...args) {
  if (!_pipeline) _pipeline = (await import(URL_MODULO)).pipeline;
  return _pipeline(...args);
}

let asrCache = new Map();

// progresso de download REAL: soma os bytes de TODOS os arquivos do modelo
// (encoder + decoder + tokenizer), cada um com o peso do seu tamanho
function downloadProgress() {
  const files = new Map(); // file -> {loaded, total}
  return (p) => {
    if (p?.status === "progress" && p.file && p.total) {
      files.set(p.file, { loaded: p.loaded || 0, total: p.total });
      let loaded = 0, total = 0;
      for (const f of files.values()) { loaded += f.loaded; total += f.total; }
      return total > 0 ? Math.min(0.999, loaded / total) : 0;
    }
    return null;
  };
}

async function loadAsr(msg, reply) {
  let asr = asrCache.get(msg.model);
  if (!asr) {
    reply({ type: "stage", stage: "download", pct: 0 });
    const prog = downloadProgress();
    asr = await pipeline("automatic-speech-recognition", msg.model, {
      dtype: "q8",
      device: "wasm",
      progress_callback: (p) => {
        if (p?.status === "progress") {
          const pct = prog(p);
          if (pct != null) reply({ type: "stage", stage: "download", pct });
        } else if (p?.status === "ready" || p?.status === "done") {
          reply({ type: "stage", stage: "prepare", pct: 1 });
        }
      },
    });
    asrCache.set(msg.model, asr);
    reply({ type: "asrReady", model: msg.model });
  } else {
    reply({ type: "stage", stage: "prepare", pct: 1 });
  }
  return asr;
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  const reply = (o) => self.postMessage({ ...o, job: msg.job });
  try {
    const asr = await loadAsr(msg, reply);

    if (msg.type === "download") {
      reply({ type: "done", words: [] });
      return;
    }
    if (msg.type !== "run") return;

    const WIN = 30;
    const OVERLAP = 0.8;
    const sr = 16000;
    const total = msg.pcm.length / sr;
    const n = Math.max(1, Math.ceil((total - OVERLAP) / (WIN - OVERLAP)));
    const allWords = [];
    let lastEnd = 0;
    for (let w = 0; w < n; w++) {
      const off = w * (WIN - OVERLAP);
      const len = Math.min(WIN, total - off);
      if (len <= 0.05) break;
      const slice = msg.pcm.subarray(Math.round(off * sr), Math.round((off + len) * sr));
      const basePct = 0.1 + 0.85 * (w / n);
      const rangePct = 0.85 / n;
      reply({ type: "windowStart", pct: basePct, range: rangePct, window: w + 1, windows: n });
      const t0 = performance.now();
      const out = await asr(slice, {
        language: msg.lang === "auto" ? null : msg.lang,
        task: "transcribe",
        chunk_length_s: 30,
        stride_chunk_s: 5,
        return_timestamps: "word",
      });
      const secs = (performance.now() - t0) / 1000;
      reply({ type: "windowDone", pct: basePct + rangePct, window: w + 1, windows: n, secs });
      const chunks = out?.chunks ?? [];
      const winEnd = off + len;
      for (const c of chunks) {
        const text = (c.text ?? "").replace(/\\s+/g, "");
        if (!text) continue;
        const s = (c.timestamp?.[0] ?? lastEnd - off) + off;
        let e = c.timestamp?.[1];
        e = (e == null ? s - off + 0.4 : e) + off;
        if (w < n - 1 && e > winEnd - 0.35) continue;
        if (s < lastEnd - 0.06) continue;
        lastEnd = Math.max(lastEnd, e);
        allWords.push({ w: text, s, e: Math.max(s + 0.12, e) });
      }
    }
    reply({ type: "stage", stage: "transcribe", pct: 0.97, window: n, windows: n });
    reply({ type: "done", words: allWords });
  } catch (err) {
    reply({ type: "error", message: String((err && err.message) || err) });
  }
};
`;

/** Fallback SEM worker (navegadores que bloqueiam blob worker): o código antigo,
 *  só que com yield entre etapas. Usado só se o worker não abrir. */

let legacyCache = new Map<string, CallableFunction>();
let legacyEnvPosto = false;

async function transcribeLegacy(
  pcm: Float32Array,
  lang: string,
  model: WhisperModelId,
  onProgress: (p: WhisperProgress) => void,
  maxWords: number
): Promise<SubSegment[]> {
  let asr: CallableFunction | null = null;
  let lastErr: unknown = null;
  for (const id of fallbackChain(model)) {
    try {
      const cached = legacyCache.get(id);
      if (cached) {
        asr = cached;
        break;
      }
      const mod: any = await dynImport(TRANSFORMERS_URL);
      const pipeline = mod.pipeline as (t: string, m: string, o?: unknown) => Promise<unknown>;
      // [t95] o runtime local tem o mesmo env do worker: sem isso o WASM do onnxruntime
      // iria buscar os .wasm no caminho relativo da página (404 no servidor local).
      if (!legacyEnvPosto) {
        const env = mod.env;
        env.allowLocalModels = false;
        env.useBrowserCache = true;
        if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
          env.backends.onnx.wasm.numThreads = 1;
          env.backends.onnx.wasm.wasmPaths = WHISPER_WASM_PATHS; // [t95] mesma cura do worker (o default é o CDN)
        }
        legacyEnvPosto = true;
      }
      asr = (await pipeline("automatic-speech-recognition", id, {
        dtype: "q8",
        device: "wasm",
        progress_callback: (p: any) => {
          if (p?.status === "progress" && p.total) onProgress({ stage: "download", pct: p.loaded / p.total });
          else if (p?.status === "ready" || p?.status === "done") onProgress({ stage: "prepare", pct: 1 });
        },
      })) as CallableFunction;
      legacyCache.set(id, asr);
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (!asr) throw lastErr instanceof Error ? lastErr : new Error("Não consegui carregar o modelo de IA");
  onProgress({ stage: "transcribe", pct: 0.2 });
  const out: any = await asr(pcm, { language: lang, task: "transcribe", chunk_length_s: 30, stride_chunk_s: 5, return_timestamps: "word" });
  const words = parseWords(out);
  onProgress({ stage: "transcribe", pct: 0.98 });
  if (words.length) return groupWords(words, Math.max(1, Math.min(6, maxWords))); // [t39] honra-o-1: clamp 1..6 real — a caixinha de 1 palavra (hormozi/TikTok) é alcançável pelo words_per_batch da tool
  const out2: any = await asr(pcm, { language: lang, task: "transcribe", chunk_length_s: 30, stride_chunk_s: 5, return_timestamps: true });
  const chunks: { text: string; timestamp: [number | null, number | null] }[] =
    out2?.chunks && out2.chunks.length ? out2.chunks : out2?.text ? [{ text: out2.text, timestamp: [0, null] }] : [];
  return polish(chunkToSegments(chunks));
}

/** Renderiza o áudio composto da timeline (todos os clipes em seus devidos pontos e velocidades) a 16 kHz mono */
export async function extractTimelinePcm16k(
  targetClips: Clip[],
  totalDuration: number
): Promise<Float32Array> {
  const dur = Math.max(0.5, totalDuration);
  const OAC: typeof OfflineAudioContext =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const off = new OAC(1, Math.max(1, Math.ceil(dur * 16000)), 16000);

  // Decodifica áudios únicos para não decodificar o mesmo blob 2 vezes
  const audioBufferCache = new Map<string, AudioBuffer>();
  for (const c of targetClips) {
    if (!c.mediaId || c.muted || c.videoHidden) continue;
    if (!audioBufferCache.has(c.mediaId)) {
      const blob = registry.getBlob(c.mediaId);
      if (blob) {
        try {
          const ab = await decodeAudioOf(blob, 5);
          if (ab) audioBufferCache.set(c.mediaId, ab);
        } catch {}
      }
    }
  }

  for (const c of targetClips) {
    if (!c.mediaId || c.muted || c.videoHidden) continue;
    const buf = audioBufferCache.get(c.mediaId);
    if (!buf) continue;

    const src = off.createBufferSource();
    src.buffer = buf;
    const speed = c.speed || 1;
    src.playbackRate.value = speed;

    const gainNode = off.createGain();
    gainNode.gain.value = c.volume ?? 1;
    src.connect(gainNode);
    gainNode.connect(off.destination);

    const playDuration = Math.min(c.duration, Math.max(0, buf.duration - c.inPoint) / speed);
    if (playDuration > 0.05) {
      src.start(c.start, Math.max(0, c.inPoint), playDuration * speed);
    }
  }

  const resampled = await off.startRendering();
  return new Float32Array(resampled.getChannelData(0));
}

/** Extrai PCM mono 16 kHz de qualquer arquivo de áudio ou vídeo */
async function extractPcm16k(blob: Blob): Promise<Float32Array> {
  const buf = await decodeAudioOf(blob);
  const OAC: typeof OfflineAudioContext =
    window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const off = new OAC(1, Math.max(1, Math.ceil(buf.duration * 16000)), 16000);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start(0);
  const resampled = await off.startRendering();
  return new Float32Array(resampled.getChannelData(0));
}

interface RawWord {
  w: string;
  s: number;
  e: number;
}

/** Transcreve tentando os modelos da cadeia no worker PERSISTENTE
 *  (fallback: pedido → base → tiny). O pcm é clonado por tentativa porque o
 *  postMessage TRANSFERE o buffer (que fica neutroizado). */
async function transcribeInWorkerWithFallback(
  pcm: Float32Array,
  lang: string,
  model: WhisperModelId,
  onProgress: (p: WhisperProgress) => void,
  maxWords: number
): Promise<SubSegment[]> {
  let lastErr: unknown = null;
  for (const repoId of fallbackChain(model)) {
    const pass = pcm.slice();
    try {
      return await transcribeInWorkerOnce(pass, repoId, lang, onProgress, maxWords);
    } catch (e) {
      const msgStr = String((e as Error)?.message ?? "");
      if (msgStr.includes("cancel")) throw e;
      // [v1.7.11/campo] TETO DE SEGURANÇA NÃO TEM FALLBACK: o dogfood provou o
      // multiplicador (base 120s + tiny 120s = 240s de parede, SEMPRE acima do
      // teto do turno). Vencido o teto, o worker já foi morto — descer a cadeia
      // só compra outra morte igual. O erro honesto sobe na hora.
      if (msgStr.includes("timeout de segurança")) throw e;
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Não consegui carregar o modelo de IA");
}

/**
 * [t43] Transcreve um ARQUIVO direto (word-level) — a porta que a tool
 * subtitle_generate_word_sync usa. Mesmo motor do editor (worker persistente
 * + cadeia de fallback + tempos POR PALAVRA). Se o worker não abrir ou o
 * modelo não carregar (sem rede na 1ª vez), LANÇA — o caller decide o
 * honest-fail (blocos de fala por RMS), nunca inventa palavra.
 */
export async function transcribeFileWordSync(
  file: Blob,
  lang: string,
  model: WhisperModelId,
  maxWords: number,
  onProgress: (p: WhisperProgress) => void
): Promise<SubSegment[]> {
  onProgress({ stage: "prepare", pct: 0.02 });
  const pcm = await extractPcm16k(file);
  onProgress({ stage: "prepare", pct: 0.08 });
  const segs = await transcribeInWorkerWithFallback(pcm, lang, model, onProgress, maxWords);
  if (!segs.length) throw new Error("sem fala detectada no áudio");
  return segs;
}

/**
 * [r17/t66·d2] Transcreve um PCM 16k mono JÁ EXTRAÍDO (o MIX da janela da
 * timeline do harness) — o MESMO motor do transcribeFileWordSync (worker
 * persistente + cadeia de fallback + tempos POR PALAVRA), sem re-decodificar
 * arquivo: o caller misturou os clipes ele mesmo e entrega o PCM pronto.
 * Os SEGMENTS voltam com tempos RELATIVOS AO PCM (janela) — o caller converte
 * para absolutos da timeline e aplica a guarda (whisperGuard).
 */
export async function transcribePcmWordSync(
  pcm: Float32Array,
  lang: string,
  model: WhisperModelId,
  maxWords: number,
  onProgress: (p: WhisperProgress) => void
): Promise<SubSegment[]> {
  onProgress({ stage: "prepare", pct: 0.08 });
  const segs = await transcribeInWorkerWithFallback(pcm.slice(), lang, model, onProgress, maxWords);
  if (!segs.length) throw new Error("sem fala detectada no áudio");
  return segs;
}

/** MATA o worker suspeito — compartilhado pelo teto de segurança (transcrição/
 * download pendurado) e pelo cancelamento. A próxima chamada recria o worker
 * e repega o modelo do cache do navegador em segundos. */
function killSuspectWorker() {
  if (whisperWorker) {
    whisperWorker.terminate();
    whisperWorker = null;
  }
}

/** [t61/bug3] Pre-flight da tool: existe ALGUM modelo da cadeia em cache?
 * Sem cache a transcrição penduraria no download dentro do worker — a tool
 * recusa RÁPIDO com instrução clara em vez de engolir o turno inteiro. */
export function hasCachedWhisperModel(model: WhisperModelId): boolean {
  try {
    return fallbackChain(model).some((repoId) => modelCached(repoId));
  } catch {
    return false;
  }
}

/** Roda UMA transcrição no worker persistente com protocolo de jobs (as
 *  mensagens voltam etiquetadas — nada de resposta cruzada entre tentativas). */
async function transcribeInWorkerOnce(
  pcm: Float32Array,
  repoId: string,
  lang: string,
  onProgress: (p: WhisperProgress) => void,
  maxWords: number
): Promise<SubSegment[]> {
  const worker = ensureWhisperWorker();
  const job = ++whisperJobSeq;
  const cached = modelCached(repoId);
  const est = makeEstimatingProgress(onProgress, cached);
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const words = await new Promise<RawWord[]>((resolve, reject) => {
      pendingCancels.set(job, reject);
      workerListeners.set(job, (m) => {
        if (m.job !== job) return; // resposta de outro job
        if (m.type === "asrReady") {
          markModelCached(String(m.model ?? repoId));
          return;
        }
        if (m.type === "done") {
          resolve(m.words ?? []);
          return;
        }
        if (m.type === "error") {
          reject(new Error(m.message ?? "falha na transcrição"));
          return;
        }
        est.feed(m);
      });
      // [t61/bug3] TETO DE SEGURANÇA: WASM pendurado = promessa órfã = ponte
      // morta (dogfood: lastId congelado, comandos órfãos, app fechado na
      // mão). Vencido o teto: mata o worker suspeito e devolve erro honesto.
      // [v1.7.11/campo] o teto é PROPORCIONAL à duração do PCM (16k mono) —
      // o clipe de voz do short (19,25s) rodava ~2min no base/wasm do dono
      // e morria no fio da navalha do 120s fixo.
      const timeoutMs = transcribeTimeoutMsFor(pcm.length / 16_000);
      timer = setTimeout(() => {
        killSuspectWorker();
        reject(
          new Error(
            `timeout de segurança de ${Math.round(timeoutMs / 1000)}s na transcrição — ` +
              `o worker pendurou e foi morto (recria sozinho na próxima). Tente de novo, use um modelo mais leve (tiny) ` +
              `ou corte o áudio em pedaços menores.`
          )
        );
      }, timeoutMs);
      worker.postMessage({ job, type: "run", pcm, lang, model: repoId });
    });
    onProgress({ stage: "transcribe", pct: 0.98, perWinSec: est.perWinSec });
    if (!words.length) return [];
    return groupWords(words, Math.max(1, Math.min(6, maxWords))); // [t39] honra-o-1: idem — mínimo REAL 1
  } finally {
    if (timer != null) clearTimeout(timer);
    est.stop();
    workerListeners.delete(job);
    pendingCancels.delete(job);
  }
}

/**
 * Baixa um modelo de IA pra deixar pronto (onboarding). Worker persistente com
 * progresso REAL por arquivo — o app nunca trava, e o modelo fica em cache.
 */
export async function downloadModel(
  model: WhisperModelId,
  onProgress: (p: WhisperProgress) => void
): Promise<void> {
  const repoId = MODEL_IDS[model];
  if (modelCached(repoId)) {
    // já baixou outra vez: só esquenta o worker (a carga sai do cache em segundos)
    onProgress({ stage: "prepare", pct: 0.02 });
  }
  const worker = ensureWhisperWorker();
  const job = ++whisperJobSeq;
  const cached = modelCached(repoId);
  const est = makeEstimatingProgress(onProgress, cached);
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    await new Promise<void>((resolve, reject) => {
      pendingCancels.set(job, reject);
      workerListeners.set(job, (m) => {
        if (m.job !== job) return;
        if (m.type === "asrReady") {
          markModelCached(String(m.model ?? repoId));
          return;
        }
        if (m.type === "done") {
          resolve();
          return;
        }
        if (m.type === "error") {
          reject(new Error(m.message ?? "falha no download do modelo"));
          return;
        }
        est.feed(m);
      });
      // [t61/bug3] download também tem teto: rede estacada pendura o botão
      // Baixar para sempre — 5min e erro honesto (progresso REAL até lá).
      timer = setTimeout(() => {
        killSuspectWorker();
        reject(
          new Error(
            `timeout de segurança de ${Math.round(DOWNLOAD_TIMEOUT_MS / 60000)}min no download do modelo — ` +
              `a rede estacou; o worker foi morto e recria sozinho. Tente de novo com rede estável.`
          )
        );
      }, DOWNLOAD_TIMEOUT_MS);
      worker.postMessage({ job, type: "download", model: repoId });
    });
  } finally {
    if (timer != null) clearTimeout(timer);
    est.stop();
    workerListeners.delete(job);
    pendingCancels.delete(job);
  }
}

/**
 * Transcreve toda a composição da timeline (ou grupo de clipes) com timestamps
 * absolutos 100% alinhados com o relógio da timeline.
 */
export async function transcribeTimeline(
  targetClips: Clip[],
  totalDuration: number,
  lang: string,
  onProgress: (p: WhisperProgress) => void,
  model: WhisperModelId = "base",
  maxWords: number = 4
): Promise<SubSegment[]> {
  onProgress({ stage: "prepare", pct: 0.02 });
  const pcm = await extractTimelinePcm16k(targetClips, totalDuration);
  onProgress({ stage: "prepare", pct: 0.08 });

  try {
    const segs = await transcribeInWorkerWithFallback(pcm, lang, model, onProgress, maxWords);
    if (segs.length) return segs;
    throw new Error("sem fala detectada");
  } catch (err) {
    const msg = String((err as Error)?.message ?? err);
    if (msg.includes("cancel")) throw err;
    return transcribeLegacy(pcm.slice(), lang, model, onProgress, maxWords);
  }
}

/**
 * Transcreve um blob de mídia e devolve segmentos com timestamps —
 * inclusive POR PALAVRA (usado pro karaokê da legenda).
 * v7: roda num Web Worker (a UI não trava, dá pra cancelar e o progresso
 * é real, janela por janela). Se o worker não abrir, cai no caminho antigo.
 */
export async function transcribe(
  mediaId: string,
  lang: string,
  onProgress: (p: WhisperProgress) => void,
  model: WhisperModelId = "base",
  maxWords: number = 4
): Promise<SubSegment[]> {
  const blob = registry.getBlob(mediaId);
  if (!blob) throw new Error("Mídia não encontrada neste navegador — reimporte o arquivo antes de gerar legendas.");
  onProgress({ stage: "prepare", pct: 0.02 });
  const pcm = await extractPcm16k(blob);
  onProgress({ stage: "prepare", pct: 0.08 });

  try {
    const segs = await transcribeInWorkerWithFallback(pcm, lang, model, onProgress, maxWords);
    if (segs.length) return segs;
    // worker abriu mas não achou fala → tenta o caminho antigo por trechos
    throw new Error("sem fala detectada");
  } catch (err) {
    const msg = String((err as Error)?.message ?? err);
    if (msg.includes("cancel")) throw err;
    // worker indisponível (bloqueado?) ou sem fala → caminho antigo na thread principal
    return transcribeLegacy(pcm.slice(), lang, model, onProgress, maxWords);
  }
}

function parseWords(out: any): RawWord[] {
  const chunks: { text: string; timestamp: [number | null, number | null] }[] = out?.chunks ?? [];
  const words: RawWord[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    const w = (c.text ?? "").replace(/\s+/g, "").trim();
    if (!w) continue;
    const s = c.timestamp?.[0] ?? (words.length ? words[words.length - 1].e : 0);
    let e = c.timestamp?.[1] ?? null;
    if (e === null) {
      const next = chunks.slice(i + 1).find((x) => x.timestamp?.[0] != null)?.timestamp?.[0];
      e = next ?? s + 0.4;
    }
    words.push({ w, s, e: Math.max(s + 0.12, e) });
  }
  return words;
}

/** Agrupa palavras em caixinhas de legenda (1–6 palavras, corta em pontuação e pausas).
 *  [t39/honra-o-1] O flush por pausa agora fecha a caixinha a partir de 1
 *  palavra — o clamp 1..4 da tool (words_per_batch) vale DE VERDADE. */
function groupWords(words: RawWord[], maxWords = 4): SubSegment[] {
  const segs: SubSegment[] = [];
  let cur: RawWord[] = [];
  const flush = () => {
    if (!cur.length) return;
    const start = cur[0].s;
    const end = cur[cur.length - 1].e;
    segs.push({
      start,
      end,
      text: cur.map((x) => x.w).join(" "),
      words: cur.map((x) => ({ w: x.w, s: x.s - start, e: x.e - start })),
    });
    cur = [];
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    // pausa natural da fala antes desta palavra → fecha a caixinha anterior
    // [t39/honra-o-1] >= 1: caixinha de 1 palavra fecha na pausa também
    if (cur.length >= 1 && w.s - cur[cur.length - 1].e > 0.42) flush();
    const dur = cur.length ? w.e - cur[0].s : 0;
    const chars = cur.reduce((a, x) => a + x.w.length, 0) + w.w.length;
    cur.push(w);
    const endsSentence = /[.!?…]$/.test(w.w);
    const commaBreak = /[,]$/.test(w.w) && cur.length >= 3;
    if (endsSentence || commaBreak || cur.length >= maxWords || dur >= 1.8 || chars >= 40) flush();
  }
  flush();
  return polish(segs);
}

function chunkToSegments(chunks: { text: string; timestamp: [number | null, number | null] }[]): SubSegment[] {
  const segs: SubSegment[] = [];
  let prevEnd = 0;
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    const s = c.timestamp?.[0] ?? prevEnd;
    let e = c.timestamp?.[1] ?? null;
    if (e === null) {
      const next = chunks[i + 1]?.timestamp?.[0];
      e = next ?? s + 2.5;
    }
    prevEnd = e;
    const text = (c.text ?? "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    segs.push({ start: s, end: Math.max(s + 0.4, e), text });
  }
  return segs;
}

/** Estima tempos por palavra (quando a IA não deu) — distribui proporcional ao tamanho. */
export function estimateWords(text: string, start: number, end: number): KaraokeWord[] {
  const ws = text.split(/\s+/).filter(Boolean);
  if (!ws.length) return [];
  const totalChars = ws.reduce((a, w) => a + w.length + 1, 0);
  const dur = Math.max(0.4, end - start);
  let t = start;
  return ws.map((w) => {
    const d = ((w.length + 1) / totalChars) * dur;
    const item = { w, s: t - start, e: t + d - start };
    t += d;
    return item;
  });
}

function polish(segs: SubSegment[]): SubSegment[] {
  const merged: SubSegment[] = [];
  for (const s of segs) {
    const last = merged[merged.length - 1];
    // só junta caixinhas MUITO curtas quando nenhuma tem tempo por palavra
    // (juntar destruiria o karaokê e inundaria a tela — o dono pediu 2–4 palavras)
    const canMerge =
      !s.words && !last?.words &&
      last && (s.end - s.start) < 0.8 && (last.text.length + s.text.length) < 30 && s.start - last.end < 0.4;
    if (canMerge) {
      last.end = s.end;
      last.text = `${last.text} ${s.text}`.trim();
      last.words = undefined; // sem tempos confiáveis por palavra
    } else {
      merged.push({ ...s });
    }
  }
  const out: SubSegment[] = [];
  for (const s of merged) {
    if (s.words) {
      out.push(s);
      continue;
    }
    if (s.text.length <= 46 || !s.text.includes(" ")) {
      out.push({ ...s, words: estimateWords(s.text, s.start, s.end) });
      continue;
    }
    // divide em duas linhas no meio (mais próximo do espaço central)
    const words = s.text.split(" ");
    let best = 1;
    let bestDiff = Infinity;
    for (let i = 1; i < words.length; i++) {
      const leftLen = words.slice(0, i).join(" ").length;
      const diff = Math.abs(leftLen - s.text.length / 2);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = i;
      }
    }
    const mid = s.start + (s.end - s.start) * (words.slice(0, best).join(" ").length / s.text.length);
    const leftText = words.slice(0, best).join(" ");
    const rightText = words.slice(best).join(" ");
    out.push({ start: s.start, end: mid, text: leftText, words: estimateWords(leftText, s.start, mid) });
    out.push({ start: mid, end: s.end, text: rightText, words: estimateWords(rightText, mid, s.end) });
  }
  return out;
}

// ---------------- trabalho de legendas em 2º plano ----------------
// O diálogo pode ser minimizado (botão "−") enquanto a IA continua transcrevendo;
// a barrinha flutuante mostra a % e a aba abre de novo com 1 clique.

interface SubtitleJob {
  running: boolean;
  stage: string; // "download" | "prepare" | "transcribe"
  pct: number; // 0..1
  open: boolean; // diálogo aberto?
  minimized: boolean; // rodando em 2º plano (barrinha em cima)?
  window?: number; // janela atual (progresso real da transcrição)
  windows?: number; // total de janelas
  perWinSec?: number; // v7.3: segundos estimados por janela (pro ~restante)
  setProg: (p: WhisperProgress & { window?: number; windows?: number }) => void;
  setOpen: (v: boolean) => void;
  setMinimized: (v: boolean) => void;
  start: () => void;
  finish: () => void;
}

export const useSubtitleJob = create<SubtitleJob>((set) => ({
  running: false,
  stage: "prepare",
  pct: 0,
  open: false,
  minimized: false,
  setProg: (p) => set({ stage: p.stage, pct: p.pct, window: p.window, windows: p.windows, perWinSec: p.perWinSec }),
  setOpen: (v) => set({ open: v }),
  setMinimized: (v) => set({ minimized: v }),
  start: () => set({ running: true, stage: "prepare", pct: 0, window: undefined, windows: undefined, perWinSec: undefined }),
  finish: () => set({ running: false, pct: 1, minimized: false }),
}));
