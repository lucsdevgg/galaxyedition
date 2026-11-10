// GaláxiaCut — exportação de vídeo (offline quadro-a-quadro, tempo real só
// como plano B), GIF, WAV e legendas SRT
// v7.3: o padrão é o motor OFFLINE (WebCodecs + muxer) — mais rápido que tempo
// real, sem "mídia não carregada" queimada e com a proporção certa em qualquer
// resolução. O MediaRecorder antigo virou fallback para navegadores sem
// WebCodecs (com os mesmos consertos de proporção e pré-carga).
"use client";

import { useProject, usePlayback } from "./store";
import { engine } from "./playback";
import { audioEngine } from "./audio";
import { drawFrame } from "./render";
import { Clip, ProjectMeta, clipEnd, fmtSrtTime } from "./types";
import { GIFEncoder, quantize, applyPalette } from "gifenc";
import { exportOffline, offlineSupported, OfflineProgressInfo, renderAudioMix } from "./exportEngine";
// [t61/inst] instrumento de medida (diagnóstico de main thread no export)
import { perfBegin } from "../agent/perfTrace";
// [r16/C4] o estágio de loudness do export (spec r16 §4) — irmã da
// normalizeLoudness, a MESMA física BS.1770-4 que as tools de clipe usam
import { applyExportLoudness, dbToGain } from "../agent/audioTools";
// [t86/P0] a verdade do contêiner/codec — o export diz o que ele gravou.
import { decideContainer } from "./exportTruth";

export type VideoFormat = "mp4" | "webm9" | "webm8" | "mov" | "mkv" | "gif" | "wav" | "mp3" | "png" | "jpg";

export interface ExportOptions {
  shortSide: number; // qualidade = menor lado da saída (240…4320)
  fps: number; // 24…60 (GIF usa o próprio)
  bitrate: number; // bits/s
  format: VideoFormat;
  includeAudio?: boolean;
  duration?: number;
  /** v7.3: cancelamento — setar cancelled=true aborta o render na hora */
  cancel?: { cancelled: boolean };
  /** [r16/C4] alvo de loudness do export inteiro (LUFS BS.1770-4) — ausente
   * = sem estágio. Flui pro motor offline (estágio no buffer pós-mix) E pro
   * fallback realtime (pre-pass por master gain) — os dois caminhos bebem
   * da MESMA medida (spec r16 §4). */
  targetLufs?: number;
  /** [r16/C4] teto de pico aproximado (dBTP por sample-peak com margem, d9). */
  ceilingDbTp?: number;
}

export type ExportProgress = (p: number, info?: OfflineProgressInfo) => void;

export interface ExportResult {
  blob: Blob;
  ext: string;
  mime: string;
  /** [r16/C4] relatório honesto do estágio de loudness (quando houver alvo). */
  loudnessNote?: string;
  /** [t86/P0] o que o app DIZ sobre o arquivo que saiu (o codec real, o
   * contêiner real, e o aviso quando o MP4 não é H.264). */
  codecNote?: string;
  /** [t86/P0] o codec de vídeo REAL (avc = H.264 · vp9 · vp8). */
  videoCodec?: string;
  /** [t86/P0] o codec de áudio REAL (aac · opus · '' = sem áudio). */
  audioCodec?: string;
}

/** candidatos de gravação por formato — o primeiro suportado vence */
const MIME_BY_FORMAT: Record<string, { mime: string; ext: string }[]> = {
  mp4: [
    { mime: 'video/mp4;codecs="avc1.640028,mp4a.40.2"', ext: "mp4" },
    { mime: "video/mp4", ext: "mp4" },
  ],
  webm9: [{ mime: "video/webm;codecs=vp9,opus", ext: "webm" }],
  webm8: [{ mime: "video/webm;codecs=vp8,opus", ext: "webm" }],
  mov: [
    { mime: 'video/mp4;codecs="avc1.640028,mp4a.40.2"', ext: "mov" },
    { mime: "video/mp4", ext: "mov" },
  ],
  mkv: [
    { mime: "video/webm;codecs=vp9,opus", ext: "mkv" },
    { mime: 'video/mp4;codecs="avc1.640028,mp4a.40.2"', ext: "mkv" },
  ],
};

export function listVideoFormats(): { id: VideoFormat; label: string; hint: string }[] {
  const out: { id: VideoFormat; label: string; hint: string }[] = [];
  const tryMime = (cands: { mime: string }[]) =>
    cands.some((c) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(c.mime));
  out.push({ id: "mp4", label: "MP4", hint: "H.264 / AAC · Máxima compatibilidade (YouTube, Insta, TikTok, TV)" });
  out.push({ id: "webm9", label: "WebM (VP9)", hint: "VP9 / Opus · Alta compressão e qualidade para web" });
  out.push({ id: "webm8", label: "WebM (VP8)", hint: "VP8 / Opus · Compatibilidade web universal" });
  out.push({ id: "mov", label: "MOV (QuickTime)", hint: "Apple QuickTime · Perfeito para edição e macOS" });
  out.push({ id: "mkv", label: "MKV (Matroska)", hint: "Matroska Video · Preservação e múltiplos fluxos" });
  return out;
}

function pickMime(format: Exclude<VideoFormat, "gif" | "wav" | "png">): { mime: string; ext: string } | null {
  for (const c of MIME_BY_FORMAT[format]) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(c.mime)) return c;
  }
  return null;
}

export function canExport(): boolean {
  return listVideoFormats().length > 0;
}

/** rótulo curto do formato padrão (o que o botão Exportar mostra) */
export function exportFormatLabel(): string {
  const f = listVideoFormats()[0];
  return f ? f.label.toUpperCase() : "—";
}

/** Dimensões de saída mantendo o aspecto do projeto. QUALIDADE = MENOR LADO:
 *  1080p num projeto 9:16 sai 1080×1920 (antes saía 608×1080 — corrigido). */
export function outputSize(project: { width: number; height: number }, shortSide: number): { W: number; H: number } {
  const aspect = project.width / project.height;
  let W: number;
  let H: number;
  if (aspect >= 1) {
    H = shortSide;
    W = Math.round(H * aspect / 2) * 2;
  } else {
    W = shortSide;
    H = Math.round(W / aspect / 2) * 2;
  }
  return { W: Math.max(2, W), H: Math.max(2, H) };
}

/** bitrate sugerido pela resolução (14 Mbps @1080p "alta") */
export function suggestBitrate(shortSide: number, aspect: number): number {
  const { W, H } = outputSize({ width: 1920, height: Math.max(2, Math.round(1920 / aspect)) }, shortSide);
  const px = W * H;
  const base1080 = 1920 * 1080;
  return Math.round(Math.max(1_500_000, Math.min(120_000_000, 14_000_000 * (px / base1080))));
}

/**
 * Exporta a timeline inteira. v7.3: OFFLINE quadro a quadro (WebCodecs) —
 * mais rápido que tempo real e determinístico. Sem WebCodecs (ou sem codec
 * compatível) cai no plano B: gravação em tempo real com pré-carga total
 * da mídia (nada de "não carregada" no meio do vídeo) e proporção corrigida.
 */
export async function exportVideo(
  opts: ExportOptions,
  onProgress: ExportProgress
): Promise<ExportResult> {
  const duration = usePlayback.getState().duration;
  if (duration <= 0) throw new Error("Timeline vazia — adicione mídia antes de exportar.");

  const formatKey: "webm8" | "webm9" | "mp4" = opts.format === "webm8" ? "webm8" : opts.format === "webm9" ? "webm9" : "mp4";
  // [t86/P0] o formato PEDIDO não decide mais o nome do arquivo: quem decide
  // é o contêiner REAL (decideContainer) — era o que reinava o mp4 quebrado.

  if (offlineSupported()) {
    try {
      const res = await exportOffline({
        shortSide: opts.shortSide,
        fps: opts.fps,
        bitrate: opts.bitrate,
        format: formatKey,
        includeAudio: opts.includeAudio,
        duration: opts.duration,
        onProgress,
        cancel: opts.cancel,
        targetLufs: opts.targetLufs,
        ceilingDbTp: opts.ceilingDbTp,
      });
      // [t86/P0] o contêiner e o codec DECLARADOS são os REAIS: um MP4 com
      // VP9 dentro (o H.264 não existe nesta máquina) ou um webm disfarçado
      // de mp4 não podem sair daqui em silêncio.
      const truth = decideContainer({
        requested: opts.format,
        realExt: res.ext,
        realMime: res.mime,
        videoCodec: res.videoCodec,
        audioCodec: res.audioCodec,
      });
      return {
        blob: res.blob,
        ext: truth.ext,
        mime: truth.mime,
        loudnessNote: res.loudnessNote,
        codecNote: truth.note,
        videoCodec: res.videoCodec,
        audioCodec: res.audioCodec,
      };
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (msg.includes("cancel")) throw e;
      // sem codec offline disponível → plano B (tempo real). Qualquer outra
      // falha no meio do render é erro de verdade (não refaz tudo do zero).
      if (!msg.includes("no-offline-codec")) throw e;
    }
  }
  const realRes = await exportRealtime(opts, onProgress);
  // [t86/P0] o fallback de gravação devolve o contêiner REAL (o MediaRecorder
  // pode não gravar mp4) — aqui ele é respeitado: o arquivo salvo leva a
  // extensão que o conteúdo tem de verdade.
  const truthReal = decideContainer({
    requested: opts.format,
    realExt: realRes.ext,
    realMime: realRes.mime,
    videoCodec: realRes.videoCodec,
    audioCodec: realRes.audioCodec,
  });
  return {
    blob: realRes.blob,
    ext: truthReal.ext,
    mime: truthReal.mime,
    loudnessNote: realRes.loudnessNote,
    codecNote: truthReal.note,
    videoCodec: realRes.videoCodec,
    audioCodec: realRes.audioCodec,
  };
}

/** Plano B: gravação em tempo real (MediaRecorder) — só quando o navegador não
 *  tem WebCodecs. v7.3: espera TODA a mídia carregar antes de gravar (nada de
 *  "mídia não carregada" queimada no vídeo) e escala o espaço do projeto pro
 *  canvas de saída (a proporção fica certa em qualquer resolução). */
async function exportRealtime(
  opts: ExportOptions,
  onProgress: ExportProgress
): Promise<ExportResult> {
  const { project, tracks, clips } = useProject.getState();
  const effectiveDur = (clips ?? []).reduce((acc, c) => Math.max(acc, c.start + c.duration), 0);
  const duration = opts.duration && opts.duration > 0 ? opts.duration : effectiveDur;
  const picked = pickMime(opts.format === "webm8" ? "webm8" : opts.format === "webm9" ? "webm9" : "mp4");
  if (!picked) throw new Error("Seu navegador não suporta gravação de vídeo (MediaRecorder). Use Chrome/Edge atualizado.");

  const { W, H } = outputSize(project, opts.shortSide);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const scaledProject = { ...project, width: W, height: H }; // proporção certa ✔

  const videoStream = canvas.captureStream(opts.fps);
  let audioStream: MediaStream | null = null;
  if (opts.includeAudio !== false) {
    try {
      audioStream = audioEngine.getRecordingStream();
    } catch {
      audioStream = null;
    }
  }
  const tracksAll: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
  if (audioStream) tracksAll.push(...audioStream.getAudioTracks().filter((t) => t.readyState === "live"));
  const combined = new MediaStream(tracksAll);

  const chunks: BlobPart[] = [];
  const rec = new MediaRecorder(combined, {
    mimeType: picked.mime,
    videoBitsPerSecond: opts.bitrate,
    audioBitsPerSecond: 128000,
  });
  rec.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  // v7.3: espera a mídia carregar INTEIRA antes de gravar (o mesmo critério
  // do play) — sem isso o vídeo podia sair com quadros de "carregando"
  engine.pause();
  engine.seek(0);
  const waitReady = async () => {
    for (let i = 0; i < 600; i++) {
      if (engine.allMediaReady()) return;
      onProgress(Math.min(0.15, 0.002 * i), { stage: "prepare" });
      await new Promise((r) => setTimeout(r, 250));
    }
  };
  await waitReady();
  await new Promise((r) => setTimeout(r, 350)); // deca os seeks assentarem

  // [r16/C4] PRE-PASS de loudness do fallback realtime (spec r16 §4.5): mede
  // o mix offline (a MESMA renderAudioMix do motor offline — os dois caminhos
  // bebem da mesma medida) e aplica o ganho LÍQUIDO no master gain da sessão
  // de gravação. O ganho volta a 1 no finally — a sessão do usuário nunca
  // herda o loudness do export.
  let loudnessNote: string | undefined;
  let loudnessGain = 1;
  if (opts.targetLufs != null && Number.isFinite(opts.targetLufs) && opts.includeAudio !== false) {
    try {
      // [v1.7.5] o mix do pre-pass agora REPORTA progresso (preparando áudio,
      // 0.09–0.149) — antes era um silêncio de segundos na barra do plano B
      const mix = await renderAudioMix(
        duration,
        (p) => onProgress(Math.min(0.149, 0.09 + 0.06 * p), { stage: "prepare" })
      );
      if (mix) {
        const chL = mix.getChannelData(0);
        const chR = mix.numberOfChannels > 1 ? mix.getChannelData(1) : chL;
        const pre = applyExportLoudness([chL, chR], mix.sampleRate, {
          targetLufs: opts.targetLufs,
          ceilingDbTp: opts.ceilingDbTp,
        });
        loudnessNote = pre.report.note;
        loudnessGain = dbToGain(pre.report.appliedGainDb);
      }
    } catch {
      // segue SEM estágio — honesto: a gravação sai como o mix está
    }
  }

  try {
    audioEngine.ensureContext();
    audioEngine.setExportLoudnessGain(loudnessGain);

    const done = new Promise<void>((resolve) => {
      rec.onstop = () => resolve();
    });
    rec.start(250);
    usePlayback.getState().setPlaying(true);
    if (opts.includeAudio !== false) {
      audioEngine.ensureContext();
    }

    await new Promise<void>((resolve) => {
      const step = () => {
        if (opts.cancel?.cancelled) {
          resolve();
          return;
        }
        const pb = usePlayback.getState();
        const t = pb.playhead;
        drawFrame(ctx, scaledProject, tracks, clips, t, { getElement: (id) => engine.getElement(id) });
        onProgress(Math.min(0.999, t / duration), { stage: "render" });
        if (!pb.playing || t >= duration - 0.001) {
          resolve();
          return;
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });

    usePlayback.getState().setPlaying(false);
    engine.pause();
    await new Promise((r) => setTimeout(r, 300));
    rec.stop();
    await done;
    if (opts.cancel?.cancelled) throw new Error("exportação cancelada");
    onProgress(1, { stage: "finish" });
  } finally {
    // o master gain volta a 1 SEMPRE — a sessão do usuário nunca herda o
    // loudness do export (cancelamento incluso)
    audioEngine.setExportLoudnessGain(1);
  }

  const blob = new Blob(chunks, { type: picked.mime });
  // [t86/P0] o codec REAL do fallback (vem do mime que o navegador aceitou)
  const codecOf = (mime: string, needle: string) => (mime.includes(needle) ? needle : '');
  return {
    blob,
    ext: picked.ext,
    mime: picked.mime,
    loudnessNote,
    videoCodec: codecOf(picked.mime, 'vp9') || codecOf(picked.mime, 'vp8') || codecOf(picked.mime, 'avc1') || '',
    audioCodec: codecOf(picked.mime, 'opus') || codecOf(picked.mime, 'mp4a') || '',
  };
}

/**
 * GIF animado — renderiza QUADRO A QUADRO (offline, mais rápido que tempo real)
 * e codifica com gifenc. Sem áudio (GIF não tem som).
 */
export async function exportGif(
  opts: { shortSide: number; fps: number },
  onProgress: (p: number) => void
): Promise<ExportResult> {
  const { project, tracks, clips } = useProject.getState();
  const duration = usePlayback.getState().duration;
  if (duration <= 0) throw new Error("Timeline vazia — adicione mídia antes de exportar.");
  const { W, H } = outputSize(project, Math.min(opts.shortSide, 720)); // GIF grande fica pesado demais
  const scale = Math.min(1, 640 / Math.max(W, H)); // largura máxima 640px no GIF
  const gw = Math.max(2, Math.round(W * scale / 2) * 2);
  const gh = Math.max(2, Math.round(H * scale / 2) * 2);

  const canvas = document.createElement("canvas");
  canvas.width = gw;
  canvas.height = gh;
  const ctx = canvas.getContext("2d")!;

  const enc = GIFEncoder();
  const frameGap = 1 / Math.max(5, Math.min(25, opts.fps));
  const total = Math.max(1, Math.ceil(duration / frameGap));
  // pausa o preview: o GIF renderiza a timeline offline
  engine.pause();

  for (let i = 0; i < total; i++) {
    const t = Math.min(duration, i * frameGap);
    drawFrame(ctx, { ...project, width: gw, height: gh }, tracks, clips, t, { getElement: (id) => engine.getElement(id) });
    // [t81/F2b] o getImageData do canvas "tainted" (mídia de outra origem sem
    // CORS) estourava SecurityError cru — agora a falha é honesta e diz o
    // que fazer (reimportar o arquivo localmente).
    let data: Uint8ClampedArray;
    let width: number;
    let height: number;
    try {
      ({ data, width, height } = ctx.getImageData(0, 0, gw, gh));
    } catch {
      throw new Error(
        "Não consegui ler os quadros: a mídia veio de outra origem (sem CORS) e o navegador bloqueia a leitura do canvas. Reimporte o arquivo localmente e tente de novo.",
      );
    }
    const palette = quantize(data, 256);
    const index = applyPalette(data, palette);
    enc.writeFrame(index, width, height, { palette, delay: Math.round(frameGap * 1000) });
    if (i % 3 === 0) {
      onProgress(i / total);
      // devolve o fôlego pra UI (o loop é síncrono e pesado)
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  enc.finish();
  onProgress(1);
  const blob = new Blob([enc.bytesView()], { type: "image/gif" });
  return { blob, ext: "gif", mime: "image/gif" };
}

/**
 * WAV do projeto inteiro — mixa TODOS os clipes com som offline (determinístico,
 * sem tempo real). v7.3: usa o mesmo renderAudioMix do motor de exportação.
 */
export async function exportWav(onProgress: (p: number) => void): Promise<ExportResult> {
  const duration = usePlayback.getState().duration;
  if (duration <= 0) throw new Error("Timeline vazia — adicione mídia antes de exportar.");
  const rendered = await renderAudioMix(duration, (p) => onProgress(0.05 + 0.6 * p));
  if (!rendered) throw new Error("Esta edição não tem áudio para exportar.");
  onProgress(0.9);

  // AudioBuffer → WAV 16-bit (o mesmo empacotador do "extrair áudio")
  const wav = encodeWavFromBuffer(rendered);
  onProgress(1);
  return { blob: wav, ext: "wav", mime: "audio/wav" };
}

function encodeWavFromBuffer(buf: AudioBuffer): Blob {
  // [t61/inst] frente 5 (render/export): loop SINCRONO de amostras no main
  // thread (O(len x canais)) — medida de campo de quanto tempo o UI/ponte
  // ficam sem respirar durante o encode do áudio do export.
  const m = perfBegin('export.encode-wav', `${buf.numberOfChannels}ch ${(buf.length / buf.sampleRate).toFixed(1)}s`);
  const numCh = Math.min(2, buf.numberOfChannels);
  const len = buf.length;
  const bytes = 44 + len * numCh * 2;
  const ab = new ArrayBuffer(bytes);
  const view = new DataView(ab);
  const wr = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  wr(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  wr(8, "WAVE");
  wr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, buf.sampleRate, true);
  view.setUint32(28, buf.sampleRate * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  wr(36, "data");
  view.setUint32(40, len * numCh * 2, true);
  let off = 44;
  const chans = Array.from({ length: numCh }, (_, i) => buf.getChannelData(i));
  for (let i = 0; i < len; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      const s = Math.max(-1, Math.min(1, chans[ch][i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  m.end();
  return new Blob([ab], { type: "audio/wav" });
}

/** PNG do quadro atual (a setinha) — captura de tela da cena em alta definição. */
export async function exportPng(): Promise<ExportResult> {
  const { project, tracks, clips } = useProject.getState();
  const t = usePlayback.getState().playhead;
  const { W, H } = outputSize(project, project.height >= project.width ? project.width : project.height);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  drawFrame(ctx, project, tracks, clips, t, { getElement: (id) => engine.getElement(id) });
  // [t81/F2b] a leitura de pixels pode ser bloqueada pelo navegador (canvas
  // "tainted": mídia de outra origem, sem CORS) — antes isso era um
  // SecurityError cru. Agora o erro é HONESTO e diz o que fazer.
  let blob: Blob | null = null;
  try {
    blob = await new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), "image/png"));
  } catch {
    throw new Error(
      "Não consegui ler este quadro: a mídia veio de outra origem (sem CORS) e o navegador bloqueia a leitura do canvas. Reimporte o arquivo localmente e tente de novo.",
    );
  }
  if (!blob) throw new Error("Não consegui gerar o PNG deste quadro.");
  return { blob, ext: "png", mime: "image/png" };
}

/** JPG do quadro atual (a setinha) — captura de tela leve da cena. */
export async function exportJpg(): Promise<ExportResult> {
  const { project, tracks, clips } = useProject.getState();
  const t = usePlayback.getState().playhead;
  const { W, H } = outputSize(project, project.height >= project.width ? project.width : project.height);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  drawFrame(ctx, project, tracks, clips, t, { getElement: (id) => engine.getElement(id) });
  // [t81/F2b] mesma falha honesta do PNG (canvas "tainted" = mídia de outra
  // origem sem CORS) — o erro explica, em vez de estourar SecurityError cru.
  let blob: Blob | null = null;
  try {
    blob = await new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), "image/jpeg", 0.92));
  } catch {
    throw new Error(
      "Não consegui ler este quadro: a mídia veio de outra origem (sem CORS) e o navegador bloqueia a leitura do canvas. Reimporte o arquivo localmente e tente de novo.",
    );
  }
  if (!blob) throw new Error("Não consegui gerar o JPG deste quadro.");
  return { blob, ext: "jpg", mime: "image/jpeg" };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Gera SRT a partir dos clipes de texto na track de legendas. */
export function buildSrt(project: ProjectMeta, clips: Clip[]): string {
  const textClips = clips
    .filter((c) => c.kind === "text" && c.text)
    .sort((a, b) => a.start - b.start);
  const blocks: string[] = [];
  let idx = 1;
  for (const c of textClips) {
    const content = (c.text!.content || "").trim();
    if (!content) continue;
    blocks.push(
      `${idx}\n${fmtSrtTime(c.start)} --> ${fmtSrtTime(Math.min(clipEnd(c), 36000))}\n${content}\n`
    );
    idx++;
  }
  void project;
  return blocks.join("\n");
}

export function sanitizeName(name: string): string {
  return (name || "video").replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/-+/g, "-").slice(0, 60);
}
