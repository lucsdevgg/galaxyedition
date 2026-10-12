// GalaxyCut — Estabilizador de vídeo (recurso 2 do roadmap).
// Reduz tremores e movimentos indesejados da câmera: a análise estima o
// movimento global (translação) da câmera quadro a quadro — downsampling
// grayscale + busca SAD, tudo 100% no browser/WebView — suaviza a trajetória
// e guarda a CORREÇÃO por instante. Na reprodução/exportação o clipe recebe
// um contra-movimento (dx/dy compensados) que "ancora" a cena.
"use client";

import { uid } from "./types";

export interface StabSample {
  /** segundos na MÍDIA de origem */
  t: number;
  /** correção a aplicar: -1..1 (espaço do projeto). É o oposto do movimento bruto */
  dx: number;
  dy: number;
}

export interface StabilizationData {
  id: string;
  mediaId: string;
  createdAt: number;
  /** 0..1 — quanto da suavização aplicar (força do estabilizador) */
  strength: number;
  samples: StabSample[];
  /** zoom interno mínimo p/ esconder as bordas ao compensar (0 = sem borda) */
  cropZoom: number;
}

const WORK_W = 128; // resolução da análise (rápida de propósito)
const SEARCH_RADIUS = 6; // ±px na análise = movimento máximo detectado por quadro
const SAMPLE_FPS = 8;

/**
 * Analisa o vídeo da mídia e devolve os dados de estabilização.
 * O caminho bruto da câmera é suavizado (média móvel) e a correção é a
 * diferença entre o caminho suave e o bruto, escalada pela força.
 */
export async function analyzeStabilization(opts: {
  blobUrl: string;
  mediaDuration: number;
  /** força 0.2..1 */
  strength?: number;
  from?: number;
  to?: number;
  onProgress?: (pct: number, phase: string) => void;
  signal?: { aborted: boolean };
}): Promise<StabilizationData> {
  const strength = Math.max(0.2, Math.min(1, opts.strength ?? 0.85));
  const report = (pct: number, phase: string) => opts.onProgress?.(Math.max(0, Math.min(1, pct)), phase);
  report(0, "preparando");

  const video = document.createElement("video");
  video.src = opts.blobUrl;
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  await new Promise<void>((res, rej) => {
    video.onloadedmetadata = () => res();
    video.onerror = () => rej(new Error("Não consegui abrir o vídeo para estabilizar"));
  });

  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 360;
  const workH = Math.max(48, Math.round((WORK_W * vh) / vw));
  const canvas = document.createElement("canvas");
  canvas.width = WORK_W;
  canvas.height = workH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

  const grab = async (t: number): Promise<Float32Array> => {
    await seek(video, t);
    ctx.drawImage(video, 0, 0, WORK_W, workH);
    const img = ctx.getImageData(0, 0, WORK_W, workH);
    const gray = new Float32Array(WORK_W * workH);
    for (let i = 0, p = 0; i < img.data.length; i += 4, p++) {
      gray[p] = (img.data[i] * 0.299 + img.data[i + 1] * 0.587 + img.data[i + 2] * 0.114) / 255;
    }
    return gray;
  };

  const t0 = Math.max(0, opts.from ?? 0);
  const t1 = Math.min(opts.mediaDuration, opts.to ?? opts.mediaDuration);
  const step = 1 / SAMPLE_FPS;

  // 1) movimento global bruto quadro a quadro (SAD em janelas de borda)
  const raw: { t: number; mx: number; my: number }[] = [];
  let prev = await grab(t0);
  if (opts.signal?.aborted) throw new Error("cancelado");
  const total = Math.max(1, Math.ceil((t1 - t0) / step));
  let done = 0;
  for (let t = t0 + step; t <= t1 + 0.001; t += step) {
    if (opts.signal?.aborted) throw new Error("cancelado");
    const cur = await grab(t);
    const m = estimateShift(prev, cur, WORK_W, workH, SEARCH_RADIUS);
    raw.push({ t, mx: m.x, my: m.y });
    prev = cur;
    done++;
    if (done % 4 === 0 || done === total) report(0.05 + 0.85 * (done / total), "analisando movimento");
  }

  // 2) trajetória acumulada + suavização
  const pathX: number[] = [0];
  const pathY: number[] = [0];
  for (const r of raw) {
    pathX.push(pathX[pathX.length - 1] + r.mx);
    pathY.push(pathY[pathY.length - 1] + r.my);
  }
  report(0.93, "suavizando trajetória");
  const smX = smooth(pathX, Math.max(2, Math.round(SAMPLE_FPS * 0.6)));
  const smY = smooth(pathY, Math.max(2, Math.round(SAMPLE_FPS * 0.6)));

  // 3) correção = suave − bruto, normalizada (−1..1 em relação à tela) e escalada
  const norm = 2 / WORK_W; // px de análise → fração da largura
  const samples: StabSample[] = [{ t: t0, dx: 0, dy: 0 }];
  for (let i = 0; i < raw.length; i++) {
    const corrX = (smX[i + 1] - pathX[i + 1]) * norm * strength;
    const corrY = (smY[i + 1] - pathY[i + 1]) * norm * strength * (workH / WORK_W);
    samples.push({ t: raw[i].t, dx: clampN(corrX), dy: clampN(corrY) });
  }

  // 4) zoom interno p/ esconder borda durante a compensação
  const maxDx = Math.max(...samples.map((s) => Math.abs(s.dx)), 0);
  const maxDy = Math.max(...samples.map((s) => Math.abs(s.dy)), 0);
  const cropZoom = Math.min(0.35, Math.max(maxDx, maxDy) * 1.6);

  report(1, "pronto");
  try {
    video.pause();
    video.removeAttribute("src");
  } catch {
    /* noop */
  }

  return { id: uid(), mediaId: "", createdAt: Date.now(), strength, samples, cropZoom };
}

/** Correção interpolada no instante `t` da mídia (ou null fora dos dados). */
export function stabAt(stab: StabilizationData, t: number): { dx: number; dy: number; zoom: number } | null {
  const s = stab.samples;
  if (!s.length) return null;
  if (t <= s[0].t) return { dx: s[0].dx, dy: s[0].dy, zoom: stab.cropZoom };
  if (t >= s[s.length - 1].t) return { dx: s[s.length - 1].dx, dy: s[s.length - 1].dy, zoom: stab.cropZoom };
  for (let i = 0; i < s.length - 1; i++) {
    if (t >= s[i].t && t <= s[i + 1].t) {
      const span = s[i + 1].t - s[i].t;
      const p = span > 0.0001 ? (t - s[i].t) / span : 0;
      return {
        dx: s[i].dx + (s[i + 1].dx - s[i].dx) * p,
        dy: s[i].dy + (s[i + 1].dy - s[i].dy) * p,
        zoom: stab.cropZoom,
      };
    }
  }
  return null;
}

// ---------------- internos ----------------

function clampN(v: number): number {
  return Math.max(-1, Math.min(1, v));
}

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
    setTimeout(done, 400);
  });
}

/** Estima o deslocamento (dx,dy) entre dois frames em escala de cinza. */
function estimateShift(
  a: Float32Array,
  b: Float32Array,
  w: number,
  h: number,
  radius: number,
): { x: number; y: number } {
  // amostra janelas centrais (borda é onde mais aparecem cortes/legendas)
  const x0 = Math.round(w * 0.25);
  const x1 = Math.round(w * 0.75);
  const y0 = Math.round(h * 0.25);
  const y1 = Math.round(h * 0.75);
  let best = Infinity;
  let bx = 0;
  let by = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      let sad = 0;
      for (let y = y0; y < y1; y += 2) {
        const rowA = (y + dy) * w;
        const rowB = y * w;
        for (let x = x0; x < x1; x += 2) {
          sad += Math.abs(a[rowA + (x + dx)] - b[rowB + x]);
        }
      }
      if (sad < best) {
        best = sad;
        bx = dx;
        by = dy;
      }
    }
  }
  return { x: bx, y: by };
}

function smooth(values: number[], window: number): number[] {
  const out = values.slice();
  for (let i = 0; i < values.length; i++) {
    let acc = 0;
    let n = 0;
    for (let k = -window; k <= window; k++) {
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
