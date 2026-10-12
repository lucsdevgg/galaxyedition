// GalaxyCut — Rastreamento de elementos na tela (recurso 3 do roadmap).
// Permite que QUALQUER elemento visual (texto, legenda, imagem, sticker, vídeo)
// acompanhe o movimento de algo dentro do vídeo: a pessoa seleciona o objeto ou
// a região a seguir, o motor rastreia quadro a quadro (template matching em
// escala de cinza, 100% no browser/WebView) e o caminho resultante alimenta a
// posição do elemento durante reprodução e exportação. O ajuste manual é feito
// movendo os pontos do caminho (cada ponto é um keyframe de posição).
"use client";

import { uid, Clip } from "./types";

export interface TrackPoint {
  /** segundos (relativos ao INÍCIO da mídia de origem) */
  t: number;
  /** posição do centro do objeto: -1..1 (espaço do projeto) */
  x: number;
  y: number;
  /** tamanho do objeto rastreado: 0..1 relativo à tela (opcional, p/ escala) */
  s?: number;
}

export interface TrackPath {
  id: string;
  name: string;
  mediaId: string;
  /** ponto de partida da seleção (normalizado 0..1 na mídia) */
  origin: { x: number; y: number; w: number; h: number };
  points: TrackPoint[];
  createdAt: number;
  fps: number; // amostragem usada na análise
}

export interface TrackProgress {
  pct: number; // 0..1
  phase: "preparando" | "rastreando" | "suavizando" | "pronto";
}

const WORK_W = 256; // largura da análise (proporcional)
const TEMPLATE_BASE = 28; // tamanho do template em px de análise
const SEARCH_RADIUS = 14; // janela de busca por amostra
const SMOOTH_WINDOW = 3; // média móvel do caminho

/** Retorna o caminho de rastreio de um clipe (ou undefined). */
export function pathOf(paths: TrackPath[] | undefined, id?: string): TrackPath | undefined {
  if (!id || !paths) return undefined;
  return paths.find((p) => p.id === id);
}

/**
 * Rastreia a região `origin` (normalizada 0..1) da mídia ao longo do vídeo.
 * Devolve o caminho com posição do centro do objeto por amostra.
 */
export async function trackRegion(opts: {
  blobUrl: string;
  mediaDuration: number;
  /** janela de rastreio na MÍDIA (segundos) */
  from: number;
  to: number;
  origin: { x: number; y: number; w: number; h: number };
  sampleFps?: number;
  onProgress?: (p: TrackProgress) => void;
  signal?: { aborted: boolean };
}): Promise<TrackPath> {
  const { blobUrl, mediaDuration, from, to, origin, onProgress, signal } = opts;
  const sampleFps = Math.max(2, Math.min(12, opts.sampleFps ?? 6));
  const report = (pct: number, phase: TrackProgress["phase"]) =>
    onProgress?.({ pct: Math.max(0, Math.min(1, pct)), phase });

  report(0, "preparando");

  const video = document.createElement("video");
  video.src = blobUrl;
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  await new Promise<void>((res, rej) => {
    video.onloadedmetadata = () => res();
    video.onerror = () => rej(new Error("Não consegui abrir o vídeo para rastrear"));
  });

  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 360;
  const workH = Math.max(64, Math.round((WORK_W * vh) / vw));
  const canvas = document.createElement("canvas");
  canvas.width = WORK_W;
  canvas.height = workH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

  const grab = async (t: number): Promise<{ gray: Float32Array; w: number; h: number }> => {
    await seek(video, Math.max(0, Math.min(mediaDuration - 0.05, t)));
    ctx.drawImage(video, 0, 0, WORK_W, workH);
    return { gray: toGray(ctx.getImageData(0, 0, WORK_W, workH)), w: WORK_W, h: workH };
  };

  // ---- template inicial a partir da seleção ----
  const frame0 = await grab(from);
  if (signal?.aborted) throw new Error("cancelado");
  const tpl = makeTemplate(frame0.gray, frame0.w, frame0.h, origin);
  report(0.05, "rastreando");

  const t0 = Math.max(0, from);
  const t1 = Math.min(mediaDuration, Math.max(to, from + 0.2));
  const step = 1 / sampleFps;
  const samples: { t: number; cx: number; cy: number; ok: boolean }[] = [];
  let cx = (origin.x + origin.w / 2) * frame0.w;
  let cy = (origin.y + origin.h / 2) * frame0.h;

  const total = Math.max(1, Math.ceil((t1 - t0) / step));
  let done = 0;
  for (let t = t0; t <= t1 + 0.001; t += step) {
    if (signal?.aborted) throw new Error("cancelado");
    const frame = await grab(t);
    const match = matchTemplate(frame.gray, frame.w, frame.h, tpl, cx, cy, SEARCH_RADIUS);
    if (match) {
      cx = match.x;
      cy = match.y;
      samples.push({ t, cx: cx / frame.w, cy: cy / frame.h, ok: true });
    } else {
      samples.push({ t, cx: cx / frame.w, cy: cy / frame.h, ok: false });
    }
    done++;
    if (done % 4 === 0 || done === total) report(0.05 + 0.9 * (done / total), "rastreando");
  }

  report(0.97, "suavizando");
  const sx = smooth(samples.map((s) => s.cx));
  const sy = smooth(samples.map((s) => s.cy));
  const points: TrackPoint[] = samples.map((s, i) => ({
    t: s.t,
    x: (sx[i] * 2) - 1, // 0..1 → -1..1
    y: (sy[i] * 2) - 1,
    s: Math.max(0.05, Math.min(1.5, origin.w)),
  }));
  report(1, "pronto");

  try {
    video.pause();
    video.removeAttribute("src");
  } catch {
    /* noop */
  }

  return {
    id: uid(),
    name: `Rastreio ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`,
    mediaId: "",
    origin,
    points,
    createdAt: Date.now(),
    fps: sampleFps,
  };
}

/** Posição do caminho no instante `t` da MÍDIA (interpolada). */
export function samplePath(path: TrackPath, t: number): TrackPoint | null {
  const pts = path.points;
  if (!pts.length) return null;
  if (t <= pts[0].t) return pts[0];
  if (t >= pts[pts.length - 1].t) return pts[pts.length - 1];
  for (let i = 0; i < pts.length - 1; i++) {
    if (t >= pts[i].t && t <= pts[i + 1].t) {
      const span = pts[i + 1].t - pts[i].t;
      const p = span > 0.0001 ? (t - pts[i].t) / span : 0;
      const s0 = pts[i].s;
      const s1 = pts[i + 1].s;
      return {
        t,
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * p,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * p,
        s: s0 != null && s1 != null ? s0 + (s1 - s0) * p : undefined,
      };
    }
  }
  return pts[pts.length - 1];
}

/**
 * Converte os tempos do caminho (MÍDIA do vídeo rastreado) para o tempo
 * RELATIVO do elemento que vai seguir o objeto — assim o evaluateClipState
 * do elemento acha o ponto certo em qualquer velocidade/trim do vídeo.
 */
export function remapPathToClip(path: TrackPath, video: Clip, elem: Clip): TrackPath {
  const speed = video.speed || 1;
  const points = path.points
    .map((p) => {
      const timelineT = video.start + (p.t - video.inPoint) / speed;
      return { ...p, t: timelineT - elem.start };
    })
    .filter((p) => p.t >= -0.05 && p.t <= elem.duration + 0.05)
    .map((p) => ({ ...p, t: Math.max(0, Math.min(elem.duration, p.t)) }));
  return { ...path, points };
}

// ---------------- internos ----------------

function seek(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((res) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener("seeked", done);
      res();
    };
    video.addEventListener("seeked", done);
    try {
      video.currentTime = t;
    } catch {
      done();
    }
    setTimeout(done, 400); // trava de segurança
  });
}

function toGray(img: ImageData): Float32Array {
  const { data, width, height } = img;
  const gray = new Float32Array(width * height);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    gray[p] = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
  }
  return gray;
}

function makeTemplate(gray: Float32Array, w: number, h: number, origin: { x: number; y: number; w: number; h: number }) {
  // converte a seleção normalizada → px de análise; fixa o tamanho do template
  const cx = (origin.x + origin.w / 2) * w;
  const cy = (origin.y + origin.h / 2) * h;
  const side = Math.max(8, Math.min(48, Math.round(TEMPLATE_BASE * Math.max(0.5, Math.min(2, origin.w * 3)))));
  const half = side >> 1;
  const x0 = Math.max(0, Math.round(cx - half));
  const y0 = Math.max(0, Math.round(cy - half));
  const tw = Math.max(4, Math.min(side, w - x0));
  const th = Math.max(4, Math.min(side, h - y0));
  const tpl = new Float32Array(tw * th);
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      tpl[y * tw + x] = gray[(y0 + y) * w + (x0 + x)];
    }
  }
  return { data: tpl, w: tw, h: th };
}

/** Busca o template numa janela ao redor de (cx,cy). SAD (soma de diferenças). */
function matchTemplate(
  gray: Float32Array,
  w: number,
  h: number,
  tpl: { data: Float32Array; w: number; h: number },
  cx: number,
  cy: number,
  radius: number,
): { x: number; y: number } | null {
  const { data: tplData, w: tw, h: th } = tpl;
  const bx = Math.round(cx);
  const by = Math.round(cy);
  let best = Infinity;
  let bestX = bx;
  let bestY = by;
  for (let dy = -radius; dy <= radius; dy += 2) {
    const py = by + dy - (th >> 1);
    if (py < 0 || py + th > h) continue;
    for (let dx = -radius; dx <= radius; dx += 2) {
      const px = bx + dx - (tw >> 1);
      if (px < 0 || px + tw > w) continue;
      let sad = 0;
      for (let y = 0; y < th; y += 2) {
        const row = (py + y) * w + px;
        const trow = y * tw;
        for (let x = 0; x < tw; x += 2) {
          sad += Math.abs(gray[row + x] - tplData[trow + x]);
        }
      }
      if (sad < best) {
        best = sad;
        bestX = px + (tw >> 1);
        bestY = py + (th >> 1);
      }
    }
  }
  if (!isFinite(best)) return null;
  return { x: bestX, y: bestY };
}

function smooth(values: number[]): number[] {
  const out = values.slice();
  for (let i = 0; i < values.length; i++) {
    let acc = 0;
    let n = 0;
    for (let k = -SMOOTH_WINDOW; k <= SMOOTH_WINDOW; k++) {
      const j = i + k;
      if (j >= 0 && j < values.length) {
        acc += values[j];
        n++;
      }
    }
    out[i] = acc / Math.max(1, n);
  }
  return out;
}
