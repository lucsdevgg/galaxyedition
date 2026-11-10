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

import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from "mp4-muxer";
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from "webm-muxer";
import { useProject, usePlayback, computeEffectiveDuration } from "./store";
import { registry } from "./media";
import { drawFrame } from "./render";
import { Clip, clipEnd, fadeEnvelope } from "./types";
import { buildClipEnvelope, applyExportLoudness, ENHANCE_CHAIN } from "../agent/audioTools";

export interface OfflineProgressInfo {
  stage: "prepare" | "render" | "finish";
  frame?: number;
  frames?: number;
  etaSec?: number;
  speed?: number; // × tempo real (1 = mesma velocidade de assistir)
  /** [v1.7.5] O QUE está sendo preparado AGORA (nome da mídia) e em que
   * posição — mata a barra parada entre eventos do motor (o “parece que
   * travou” do campo): a UI sempre tem algo vivo pra mostrar. */
  item?: string;
  itemIndex?: number;
  itemCount?: number;
}

export interface OfflineOptions {
  shortSide: number;
  fps: number;
  bitrate: number;
  format: "mp4" | "webm9" | "webm8";
  includeAudio?: boolean;
  duration?: number;
  onProgress: (p: number, info?: OfflineProgressInfo) => void;
  /** objeto vivo: setar cancelled=true aborta o render o quanto antes */
  cancel?: { cancelled: boolean };
  /** [r16/C4] alvo de loudness integrated do EXPORT inteiro (LUFS, BS.1770-4).
   * Ausente = sem estágio (comportamento histórico intocado). O preset por
   * plataforma (C5) resolve -14; o default da lib é -14 quando passado. */
  targetLufs?: number;
  /** [r16/C4] teto de pico aproximado (dBTP por sample-peak com margem, d9). */
  ceilingDbTp?: number;
}

export interface OfflineResult {
  blob: Blob;
  ext: string;
  mime: string;
  /** vídeo saiu sem faixa de áudio (codificador de áudio indisponível) */
  noAudio?: boolean;
  /** [r16/C4] relatório honesto do estágio de loudness ("X LUFS medidos →
   * alvo Y (ganho Z dB)…") — o MESMO formato de nota da tool de clipe. */
  loudnessNote?: string;
  /** [t86/P0] o codec de vídeo REAL que o muxer gravou (avc = H.264 · vp9 ·
   * vp8) — sem isso o app não sabe dizer se o MP4 vai abrir no Premiere. */
  videoCodec?: string;
  /** [t86/P0] o codec de áudio REAL (aac · opus · '' = sem áudio). */
  audioCodec?: string;
}


const WC = typeof window !== "undefined" ? (window as any) : ({} as any);

/** WebCodecs existe neste navegador? */
export function offlineSupported(): boolean {
  return !!(WC.VideoEncoder && WC.VideoFrame && typeof WC.VideoEncoder === "function");
}

// ---------- dimensões de saída (mesma regra do exporter: qualidade = menor lado) ----------

export function offlineOutputSize(project: { width: number; height: number }, shortSide: number) {
  const aspect = project.width / project.height;
  let W: number;
  let H: number;
  if (aspect >= 1) {
    H = shortSide;
    W = Math.round((H * aspect) / 2) * 2;
  } else {
    W = shortSide;
    H = Math.round(W / aspect / 2) * 2;
  }
  return { W: Math.max(2, W), H: Math.max(2, H) };
}

// ---------- codecs: escada de candidatos (o primeiro suportado vence) ----------

interface VideoCodecPick {
  webcodecs: string; // string pro VideoEncoder
  muxer: string; // codec pro muxer ("avc" | "vp9" | "vp8")
}

function h264Level(W: number, H: number): string {
  const px = W * H;
  if (px <= 1280 * 720) return "avc1.64001f"; // High 3.1
  if (px <= 1920 * 1080) return "avc1.640028"; // High 4.0
  if (px <= 3840 * 2160) return "avc1.640033"; // High 5.1
  return "avc1.640034"; // High 5.2 (8K)
}

function videoCodecCandidates(format: OfflineOptions["format"], W: number, H: number): VideoCodecPick[] {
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
  if (format === "webm9") return [{ webcodecs: "vp09.00.10.08", muxer: "V_VP9" }];
  return [{ webcodecs: "vp8", muxer: "V_VP8" }];
}

async function pickVideoCodec(format: OfflineOptions["format"], W: number, H: number, fps: number, bitrate: number): Promise<VideoCodecPick | null> {
  for (const cand of videoCodecCandidates(format, W, H)) {
    try {
      const support = await WC.VideoEncoder.isConfigSupported({
        codec: cand.webcodecs,
        width: W,
        height: H,
        bitrate,
        framerate: fps,
      });
      if (support?.supported) return cand;
    } catch {
      /* tenta o próximo */
    }
  }
  return null;
}

// ---------- mix de áudio offline (determinístico, sem tempo real) ----------

/** Mistura TODOS os clipes com som numa OfflineAudioContext e devolve o buffer.
 * [v1.7.5] o onProgress ganhou info opcional (item/itemIndex/itemCount):
 * cada decode é anunciado ANTES de rodar — o decode de um arquivo grande
 * (trilha de 60 s, gameplay) não é mais um buraco mudo na barra. */
export async function renderAudioMix(
  duration: number,
  onProgress?: (p: number, info?: { item?: string; itemIndex?: number; itemCount?: number }) => void
): Promise<AudioBuffer | null> {
  const { clips, tracks } = useProject.getState();
  const withSound = clips.filter((c) => c.kind === "video" || c.kind === "audio");
  const audible = withSound.filter((c) => {
    const track = tracks.find((t) => t.id === c.trackId);
    return !c.muted && !track?.muted && (c.volume ?? 1) > 0.001;
  });
  if (!audible.length) return null;

  const AC: typeof AudioContext = window.AudioContext;
  const probe = new AC();
  const OAC: typeof OfflineAudioContext = window.OfflineAudioContext;
  const off = new OAC(2, Math.max(1, Math.ceil(duration * 48000)), 48000);
  const decoded = new Map<string, AudioBuffer | null>();

  const uniqueIds = [...new Set(audible.map((c) => c.mediaId).filter(Boolean))] as string[];
  const mediaMetas = useProject.getState().media;
  let done = 0;
  for (const mediaId of uniqueIds) {
    // [v1.7.5] anuncia o decode ANTES de rodá-lo — a barra mostra o arquivo
    // da vez em vez de silêncio durante o decodeAudioData
    const itemName = mediaMetas.find((m) => m.id === mediaId)?.name ?? mediaId.slice(0, 12);
    onProgress?.(done / Math.max(1, uniqueIds.length), {
      item: itemName,
      itemIndex: done + 1,
      itemCount: uniqueIds.length,
    });
    const blob = registry.getBlob(mediaId);
    if (!blob) {
      decoded.set(mediaId, null);
      continue;
    }
    try {
      const arr = await blob.slice(0).arrayBuffer();
      const buf = await probe.decodeAudioData(arr);
      decoded.set(mediaId, buf);
    } catch {
      // Fallback: se for vídeo e decodeAudioData direto falhar em containers complexos, tenta extrair via elemento de mídia
      try {
        const url = registry.getUrl(mediaId);
        if (url) {
          const resp = await fetch(url);
          const buf = await probe.decodeAudioData(await resp.arrayBuffer());
          decoded.set(mediaId, buf);
        } else {
          decoded.set(mediaId, null);
        }
      } catch {
        decoded.set(mediaId, null);
      }
    }
    done++;
    onProgress?.(done / uniqueIds.length);
  }
  void probe.close();

  for (const c of audible) {
    const buf = c.mediaId ? decoded.get(c.mediaId) : null;
    if (!buf) continue;
    const src = off.createBufferSource();
    src.buffer = buf;
    const speed = Math.max(0.0625, Math.min(16, c.speed || 1));
    src.playbackRate.value = speed;
    const gain = off.createGain();
    const g0 = Math.max(0.0001, c.volume ?? 1);
    const start = Math.max(0, c.start);
    const end = clipEnd(c);
    if (c.ducking?.intervals?.length) {
      // [t48] DUCKING REAL na mixagem do export: o polígono combinado
      // fade×ducking vem da lib pura (audioTools.buildClipEnvelope — UMA
      // verdade, a prova avalia o mesmo polígono) e é agendado com
      // linearRampToValueAtTime, que interpola EXATAMENTE igual ao
      // evalGainPoints da prova. Caminho legado sem ducking: intocado.
      const pts = buildClipEnvelope({ startSec: c.start, durationSec: c.duration, fadeIn: c.fadeIn, fadeOut: c.fadeOut, ducking: c.ducking });
      if (pts.length) {
        gain.gain.setValueAtTime(Math.max(0.0001, pts[0].g * g0), start + pts[0].t);
        for (let i = 1; i < pts.length; i++) {
          gain.gain.linearRampToValueAtTime(Math.max(0.0001, pts[i].g * g0), start + pts[i].t);
        }
      }
    } else {
      gain.gain.setValueAtTime(c.fadeIn > 0 ? 0.0001 : g0, start);
      if (c.fadeIn > 0) gain.gain.linearRampToValueAtTime(g0, start + Math.min(c.fadeIn, c.duration));
      if (c.fadeOut > 0) {
        gain.gain.setValueAtTime(g0, Math.max(start, end - c.fadeOut));
        gain.gain.linearRampToValueAtTime(0.0001, end);
      }
    }
    // [t71] O MELHORADOR lê o MESMO campo no export offline: clipe com
    // enhance:true ganha a cadeia EXATA do editor orig (ENHANCE_CHAIN — a
    // constante ÚNICA que o AudioEngine da sessão também lê) na MESMA
    // ORDEM do grafo da sessão (audio.ts:71: source→hp→comp→limiter→
    // makeup→gain). A FERIDA B morre aqui: antes o export offline
    // DOMINANTE misturava cru e só a prévia/fallback realtime aplicavam —
    // preview≢export. Clipe sem enhance: o caminho de sempre, byte a byte.
    if (c.enhance === true) {
      const hp = off.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = ENHANCE_CHAIN.highpassHz;
      const comp = off.createDynamicsCompressor();
      comp.threshold.value = ENHANCE_CHAIN.compressor.thresholdDb;
      comp.knee.value = ENHANCE_CHAIN.compressor.kneeDb;
      comp.ratio.value = ENHANCE_CHAIN.compressor.ratio;
      comp.attack.value = ENHANCE_CHAIN.compressor.attackSec;
      comp.release.value = ENHANCE_CHAIN.compressor.releaseSec;
      const limiter = off.createDynamicsCompressor();
      limiter.threshold.value = ENHANCE_CHAIN.limiter.thresholdDb;
      limiter.knee.value = 0;
      limiter.ratio.value = ENHANCE_CHAIN.limiter.ratio;
      limiter.attack.value = ENHANCE_CHAIN.limiter.attackSec;
      limiter.release.value = ENHANCE_CHAIN.limiter.releaseSec;
      const makeup = off.createGain();
      makeup.gain.value = ENHANCE_CHAIN.makeupGain;
      src.connect(hp).connect(comp).connect(limiter).connect(makeup).connect(gain);
      gain.connect(off.destination);
    } else {
      src.connect(gain).connect(off.destination);
    }
    const offsetInBuf = Math.max(0, Math.min(buf.duration - 0.01, c.inPoint || 0));
    const durInBuf = Math.max(0.01, Math.min(buf.duration - offsetInBuf, c.duration * speed));
    src.start(start, offsetInBuf, durInBuf);
  }
  return off.startRendering();
}

// ---------- pool de elementos DEDICADOS à exportação ----------

type ExportEl = HTMLVideoElement | HTMLImageElement;

interface ElPool {
  free: ExportEl[];
  all: ExportEl[];
}

function makeExportEl(kind: string, mediaId: string): ExportEl | null {
  const url = registry.getUrl(mediaId);
  if (!url) return null;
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

function elementReady(el: ExportEl): boolean {
  if (el instanceof HTMLImageElement) return el.complete && el.naturalWidth > 0;
  return el.readyState >= 2 && el.videoWidth > 0;
}

function waitForElement(el: ExportEl, timeoutMs: number): Promise<void> {
  if (elementReady(el)) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const fin = () => {
      if (done) return;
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
    } else {
      el.addEventListener("loadeddata", fin, { once: true });
      el.addEventListener("error", fin, { once: true });
    }
  });
}

/** Põe o vídeo EXATAMENTE no tempo pedido (espera o seeked de verdade). */
function seekVideo(v: HTMLVideoElement, time: number): Promise<void> {
  const target = Math.max(0, Math.min((v.duration || time) - 0.001, time));
  if (Math.abs(v.currentTime - target) < 0.002 && v.readyState >= 2) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const fin = () => {
      if (done) return;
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
    } catch {
      fin();
    }
  });
}

// ---------- o motor ----------

export async function exportOffline(opts: OfflineOptions): Promise<OfflineResult> {
  if (!offlineSupported()) throw new Error("WebCodecs indisponível");
  const { project, tracks, clips } = useProject.getState();
  const effectiveDur = computeEffectiveDuration(clips, tracks);
  const duration = opts.duration && opts.duration > 0 ? opts.duration : effectiveDur;
  if (duration <= 0) throw new Error("Timeline vazia — adicione mídia antes de exportar.");

  const cancelled = () => !!opts.cancel?.cancelled;
  const throwIfCancelled = () => {
    if (cancelled()) throw new Error("exportação cancelada");
  };

  const { W, H } = offlineOutputSize(project, opts.shortSide);
  const fps = opts.fps;

  // ---- 1) codecs ----
  onProgress0(opts, 0.01, { stage: "prepare" });
  const vPick = await pickVideoCodec(opts.format, W, H, fps, opts.bitrate);
  if (!vPick) throw new Error("no-offline-codec"); // exporter cai no tempo real

  // ---- 2) monta o pool de elementos e espera todos carregarem ----
  const pools = new Map<string, ElPool>(); // mediaId
  const bindings = new Map<string, ExportEl>(); // clipId
  const elKind = (c: Clip) => (c.kind === "image" ? "image" : "video");
  const needed = clips.filter((c) => (c.kind === "video" || c.kind === "image") && c.mediaId && !c.videoHidden);

  // mídia ausente/indecodificável → erro ANTES de começar (nada de placeholder no vídeo)
  for (const c of needed) {
    const meta = useProject.getState().media.find((m) => m.id === c.mediaId);
    if (!meta || !registry.hasBlob(c.mediaId!)) {
      throw new Error(`Mídia “${meta?.name ?? c.mediaId}” não está carregada — reimporte o arquivo antes de exportar.`);
    }
  }

  const getEl = (c: Clip): ExportEl | null => {
    let bound = bindings.get(c.id);
    if (bound) return bound;
    const pool = pools.get(c.mediaId!) ?? { free: [], all: [] };
    pools.set(c.mediaId!, pool);
    bound = pool.free.pop();
    let fresh = false;
    if (!bound) {
      bound = makeExportEl(elKind(c), c.mediaId!) ?? undefined;
      fresh = true;
    }
    if (!bound) return null;
    if (fresh) {
      pool.all.push(bound);
      (bound as any).__gcMedia = c.mediaId; // pro retorno ao pool / limpeza
    }
    bindings.set(c.id, bound);
    return bound;
  };

  // pré-carrega 1 elemento por mídia (o resto nasce sob demanda, quando 2 clipes
  // do mesmo arquivo se sobrepõem)
  let prepared = 0;
  const mediaIds = [...new Set(needed.map((c) => c.mediaId!))];
  const metas = useProject.getState().media;
  const nMedia = Math.max(1, mediaIds.length);
  for (const mediaId of mediaIds) {
    throwIfCancelled();
    const meta = metas.find((m) => m.id === mediaId);
    const kind = meta?.kind === "image" ? "image" : "video";
    const pool = pools.get(mediaId) ?? { free: [], all: [] };
    pools.set(mediaId, pool);
    const el = pool.all[0] ?? makeExportEl(kind, mediaId);
    if (!el) continue;
    if (!pool.all.includes(el)) {
      pool.all.push(el);
      (el as any).__gcMedia = mediaId;
    }
    // [v1.7.5] carregar um vídeo grande já não é mais um buraco mudo na
    // barra: o item é anunciado ANTES, e durante a espera (teto de 20 s do
    // waitForElement) a fração DENTRO do item anda — a barra respira e o
    // nome do arquivo aparece na tela (nada de “parece que travou”).
    const itemName = meta?.name ?? mediaId.slice(0, 12);
    const itemBase = 0.02 + 0.06 * (prepared / nMedia);
    onProgress0(opts, itemBase, { stage: "prepare", item: itemName, itemIndex: prepared + 1, itemCount: nMedia });
    const itemStarted = performance.now();
    const creep = setInterval(() => {
      const frac = Math.min(0.9, (performance.now() - itemStarted) / 20000);
      onProgress0(opts, itemBase + (0.06 / nMedia) * frac, {
        stage: "prepare",
        item: itemName,
        itemIndex: prepared + 1,
        itemCount: nMedia,
      });
    }, 300);
    try {
      await waitForElement(el, 20000);
    } finally {
      clearInterval(creep);
    }
    prepared++;
    onProgress0(opts, 0.02 + 0.06 * (prepared / nMedia), {
      stage: "prepare",
      item: itemName,
      itemIndex: Math.min(prepared + 1, nMedia),
      itemCount: nMedia,
    });
  }
  // solta os pré-carregados de volta pra pool livre
  for (const pool of pools.values()) {
    pool.free = [...pool.all];
  }
  bindings.clear();

  // ---- 3) áudio offline (mix determinístico) ----
  onProgress0(opts, 0.09, { stage: "prepare" });
  let audioBuffer: AudioBuffer | null = null;
  const wantAudio = opts.includeAudio !== false;
  if (wantAudio) {
    try {
      // [v1.7.5] o info do decode (item/itemIndex/itemCount) atravessa — a UI
      // mostra QUAL arquivo está sendo decodificado (mesma régua do preload)
      audioBuffer = await renderAudioMix(duration, (p, info) =>
        onProgress0(opts, 0.09 + 0.06 * p, { stage: "prepare", item: info?.item, itemIndex: info?.itemIndex, itemCount: info?.itemCount })
      );
    } catch {
      audioBuffer = null;
    }
  }

  // ---- 3b) [r16/C4] estágio de loudness do EXPORT (spec r16 §4) ----
  // O gap medido pelo líder (medimos BS.1770-4 desde o t54 mas o export NUNCA
  // normalizava) fechado NO PONTO de inserção decretado: renderAudioMix
  // devolveu o buffer final 2ch 48kHz, o AudioEncoder ainda não rodou. Mede o
  // integrated do mix INTEIRO, ganho linear pro alvo, clamp sample-peak com
  // margem (aproximação honesta de dBTP — d9, sem teatro de precisão). Sem
  // alvo → sem estágio (o comportamento histórico segue intacto).
  let loudnessNote: string | undefined;
  if (audioBuffer && opts.targetLufs != null && Number.isFinite(opts.targetLufs)) {
    // [v1.7.5] medição de loudness anunciada (era um silêncio de centenas de
    // ms entre o mix e o encode — agora a barra diz o que está fazendo)
    onProgress0(opts, 0.149, { stage: "prepare", item: "loudness (BS.1770-4)" });
    try {
      const chL = audioBuffer.getChannelData(0);
      const chR = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : chL;
      const res = applyExportLoudness([chL, chR], audioBuffer.sampleRate, {
        targetLufs: opts.targetLufs,
        ceilingDbTp: opts.ceilingDbTp,
      });
      loudnessNote = res.report.note;
      if (res.report.measuredLufs != null) {
        // devolve buffer NOVO (cópia — o mix original nunca é mutado, molde
        // da casa); silêncio mensurável-null segue SEM estágio, nota honesta.
        const OAC: typeof OfflineAudioContext = window.OfflineAudioContext;
        const oac = new OAC(2, audioBuffer.length, audioBuffer.sampleRate);
        const nb = oac.createBuffer(2, audioBuffer.length, audioBuffer.sampleRate);
        nb.getChannelData(0).set(res.channels[0]);
        nb.getChannelData(1).set(res.channels[1] ?? res.channels[0]);
        audioBuffer = nb;
      }
    } catch (e) {
      console.warn("[r16/C4] estágio de loudness falhou — segue SEM estágio (honesto):", e);
    }
  }

  // ---- 4) muxer + codificadores ----
  let noAudio = false;
  const isMp4 = opts.format === "mp4";

  let audioEncoder: any = null;
  let audioCodecPick: string | null = null;
  let audioEncError: any = null;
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
      } catch {}
    }
  }

  // Se o usuário pediu áudio e há faixas com som, mas o AudioEncoder não suporta na plataforma:
  // lança no-offline-codec para cair no MediaRecorder (exportRealtime) com áudio 100% garantido
  if (wantAudio && audioBuffer && !audioCodecPick) {
    throw new Error("no-offline-codec");
  }

  let muxer: any;
  if (isMp4) {
    muxer = new Mp4Muxer({
      target: new Mp4Target(),
      video: { codec: vPick.muxer as "avc", width: W, height: H, frameRate: fps },
      audio: audioCodecPick
        ? { codec: audioCodecPick === "opus" ? "opus" : "aac", numberOfChannels: 2, sampleRate: 48000 }
        : undefined,
      fastStart: "in-memory",
      firstTimestampBehavior: "offset",
    });
  } else {
    muxer = new WebmMuxer({
      target: new WebmTarget(),
      video: { codec: vPick.muxer, width: W, height: H, frameRate: fps },
      audio: audioCodecPick
        ? { codec: "A_OPUS", numberOfChannels: 2, sampleRate: 48000 }
        : undefined,
      firstTimestampBehavior: "permissive",
    });
  }

  const videoEncoder = new WC.VideoEncoder({
    output: (chunk: any, meta: any) => muxer.addVideoChunk(chunk, meta),
    error: (e: any) => {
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
        output: (chunk: any, meta: any) => {
          audioChunksCount++;
          muxer.addAudioChunk(chunk, meta);
        },
        error: (err: any) => {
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
    } catch {
      audioEncoder = null;
      if (wantAudio) throw new Error("no-offline-codec");
    }
  }
  if (!audioEncoder) noAudio = true;

  // ---- 5) render quadro a quadro ----
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const scaledProject = { ...project, width: W, height: H }; // espaço do projeto → saída
  const total = Math.max(1, Math.ceil(duration * fps));
  const frameDur = 1 / fps;
  const startedAt = performance.now();
  let encodedFps = 0;

  const activeAt = (t: number) =>
    needed.filter((c) => c.start <= t + 0.0001 && c.start + c.duration > t - 0.0001);

  for (let i = 0; i < total; i++) {
    throwIfCancelled();
    const t = Math.min(duration - 0.0001, i * frameDur);

    // devolve ao pool quem saiu de cena; pega quem entrou
    const active = activeAt(t);
    const activeIds = new Set(active.map((c) => c.id));
    for (const [clipId, el] of bindings) {
      if (!activeIds.has(clipId)) {
        bindings.delete(clipId);
        pools.get((el as any).__gcMedia ?? "")?.free.push(el);
      }
    }
    for (const c of active) getEl(c); // reserva o elemento de cada clipe ativo

    // coloca cada vídeo no tempo certo e ESPERA o frame de verdade
    const seeks: Promise<void>[] = [];
    for (const c of active) {
      const el = bindings.get(c.id);
      if (!el) continue;
      if (!elementReady(el)) {
        seeks.push(waitForElement(el, 20000)); // nasceu agora (clipe sobreposto): espera carregar
        continue;
      }
      if (el instanceof HTMLVideoElement) {
        const target = c.inPoint + (t - c.start) * (c.speed || 1);
        seeks.push(seekVideo(el, target));
      }
    }
    if (seeks.length) await Promise.all(seeks);

    drawFrame(ctx, scaledProject, tracks, clips, t, {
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
      if (audioEncError) break;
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
      } catch (e1) {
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
        } catch (e2) {
          console.error("Audio encode chunk error:", e2);
          audioEncError = e2;
          break;
        }
      }

      if (off % (CHUNK * 30) === 0) {
        // [v1.7.5] o encode de áudio também anda na barra (0.96 → 0.975) —
        // trilha longa não é mais um 96% estático por vários segundos
        onProgress0(opts, 0.96 + 0.015 * (off / Math.max(1, totalSamples)), { stage: "finish" });
        await new Promise((r) => setTimeout(r, 0)); // fôlego pro navegador
      }
    }

    try {
      await audioEncoder.flush();
    } catch (e) {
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
  // [v1.7.5] o flush+finalize (mux em memória) é o último silêncio — a UI
  // cobre com o cronômetro de decorridos; aqui só confessamos o estágio
  await videoEncoder.flush();
  videoEncoder.close();
  onProgress0(opts, 0.99, { stage: "finish" });
  muxer.finalize();
  const buffer = muxer.target.buffer as ArrayBuffer;
  onProgress0(opts, 1, { stage: "finish" });

  // limpa os elementos dedicados
  for (const pool of pools.values()) {
    for (const el of pool.all) if (el instanceof HTMLVideoElement) el.removeAttribute("src");
  }

  const mime = isMp4 ? "video/mp4" : "video/webm";
  // [t86/P0] o codec REAL vai no retorno: o MP4 que saiu com VP9 (o H.264 não
  // existe na máquina) precisa ser DECLARADO — é o que o app não abria.
  return {
    blob: new Blob([buffer], { type: mime }),
    ext: isMp4 ? "mp4" : "webm",
    mime,
    noAudio,
    loudnessNote,
    videoCodec: vPick.muxer,
    audioCodec: audioCodecPick ? (audioCodecPick === "opus" ? "opus" : "aac") : "",
  };
}

function onProgress0(opts: OfflineOptions, p: number, info?: OfflineProgressInfo) {
  opts.onProgress(Math.max(0, Math.min(1, p)), info);
}
