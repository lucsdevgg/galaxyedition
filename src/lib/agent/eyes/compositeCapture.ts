/**
 * GalaxyCut AI — [v1.7.11/campo] O ESPELHO DO AGENTE (compositeCapture).
 *
 * O PEDIDO DE CAMPO (a prioridade nº 1 da avaliação do short GTA 6):
 * `timeline_capture_frame` devolve o frame do FONTE; o `visual_inspect_frame`
 * não existe no ambiente — a IA posiciona pose, foto, legenda e contorno POR
 * FÓRMULA e quem aprova é o dono. Naquela sessão o dono reprovou DUAS vezes
 * (texto grande demais; imagem grande demais) e nas duas a IA não tinha como
 * ver. Esta lib é a cura: compõe o frame MONTADO de qualquer instante
 * (fundo + poses + imagens + legendas + motion graphics de código) e devolve
 * JPEG base64 ≤64KB — o MESMO julgamento visual que o export entrega.
 *
 * A RÉGUA DA CASA (uma verdade só): o compositor é o `drawFrame` do
 * render.ts — a MESMA função da prévia e do export. Nada de desenhinho
 * paralelo que deriva (a lição t79 da mini-prévia do harness). O caminho é
 * 1 iteração do padrão do exportEngine: elementos DOM SÓ dos clipes ativos
 * no instante pedido, seek REAL com teto, drawFrame, toDataURL.
 *
 * Renderer-only (document): a tool recusa honesto fora do app — igual ao
 * captureFrameTool com o main, mas aqui tudo vive no renderer.
 */

import { buildEditorState, fnv1a } from '../../editor/harnessExportBridge';
import type { HarnessClip } from '../../editor/harnessExportBridge';
import type { HarnessTrackDef } from '../autonomiaGuard';
import { drawFrame } from '../../editor/render';
import type { LauncherMediaItem } from '../mediaFile';

/** Teto de bytes do JPEG (mesma régua do t64: o base64 viaja no result). */
const MAX_JPEG_BYTES = 64 * 1024;
/** Escada de qualidade (mesma régua do t64): desce até caber no teto. */
const QUALITY_LADDER = [0.82, 0.62, 0.45] as const;
/** Teto de espera por elemento (carregamento) — PC fraco não trava o turno. */
const ELEMENT_TIMEOUT_MS = 8_000;
/** Teto de espera por seek de vídeo (mesma régua do exportEngine). */
const SEEK_TIMEOUT_MS = 4_000;

export interface CompositeFrameInfo {
  mime: string;
  width: number;
  height: number;
  sizeBytes: number;
  jpegBase64: string;
  /** qualidade da escada efetivamente usada (0.82/0.62/0.45). */
  quality: number;
}

export interface CompositeCaptureResult {
  ok: boolean;
  error?: string;
  frame?: CompositeFrameInfo;
  warnings: string[];
  /** o que está de fato composto naquele instante (a IA confere o endereço). */
  activeClips: { id: string; name: string; kind: string }[];
}

type DomEl = HTMLImageElement | HTMLVideoElement;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function elementReady(el: DomEl): boolean {
  if (el instanceof HTMLImageElement) return el.complete && el.naturalWidth > 0;
  return el.readyState >= 2 && el.videoWidth > 0;
}

/** Espera o elemento carregar (molde do exportEngine, teto próprio). */
function waitForElement(el: DomEl, timeoutMs: number): Promise<void> {
  if (elementReady(el)) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const fin = () => {
      if (done) return;
      done = true;
      el.removeEventListener('loadeddata', fin);
      el.removeEventListener('error', fin);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(fin, timeoutMs);
    if (el instanceof HTMLImageElement) {
      el.addEventListener('load', fin, { once: true });
      el.addEventListener('error', fin, { once: true });
    } else {
      el.addEventListener('loadeddata', fin, { once: true });
      el.addEventListener('error', fin, { once: true });
    }
  });
}

/** Põe o vídeo EXATAMENTE no tempo pedido (espera o seeked — molde do export). */
function seekVideo(v: HTMLVideoElement, time: number): Promise<void> {
  const target = Math.max(0, Math.min((v.duration || time) - 0.001, time));
  if (Math.abs(v.currentTime - target) < 0.002 && v.readyState >= 2) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const fin = () => {
      if (done) return;
      done = true;
      v.removeEventListener('seeked', fin);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(fin, SEEK_TIMEOUT_MS);
    v.addEventListener('seeked', fin, { once: true });
    try {
      v.currentTime = target;
    } catch {
      fin();
    }
  });
}

/**
 * Compõe e captura o frame MONTADO em `atSec`.
 *
 * @param opts.mediaItems biblioteca da sessão (objectUrl vivo — a mesma que
 *        o harness usa; sem ela os clipes de mídia viram warning honesto).
 * @param opts.clips      clipes do harness (ctx.getClips()).
 * @param opts.aspect     formato do projeto (ctx.getProjectAspect()).
 * @param opts.tracks     espinha de faixas viva (ctx.getTracks?.()), se houver.
 * @param opts.atSec      instante de TIMELINE a compor.
 * @param opts.width      largura alvo (default 480; clamp [320, 640]).
 */
export async function captureCompositeFrame(opts: {
  mediaItems: LauncherMediaItem[];
  clips: HarnessClip[];
  aspect: string;
  tracks?: readonly HarnessTrackDef[];
  atSec: number;
  width?: number;
}): Promise<CompositeCaptureResult> {
  const warnings: string[] = [];
  if (typeof document === 'undefined') {
    return { ok: false, error: 'captura composta exige o renderer do app (canvas 2D) — não disponível neste ambiente', warnings, activeClips: [] };
  }
  const atSec = opts.atSec;
  if (Number.isFinite(atSec) !== true || atSec < 0) {
    return { ok: false, error: 'at_sec inválido — passe o instante de timeline em segundos (ex.: 12.34)', warnings, activeClips: [] };
  }

  // 1) estado do editor pela ponte oficial (uma verdade só: toEditorClip
  //    carrega zoomPct→scale, posLock, effects, animation, LUT, texto).
  const built = buildEditorState(opts.mediaItems, opts.clips, opts.aspect, opts.tracks ? { tracks: opts.tracks } : undefined);
  for (const w of built.warnings) warnings.push(w);
  if (built.clips.length === 0) {
    return { ok: false, error: 'timeline sem clipes ponteáveis — monte a timeline antes de pedir o espelho', warnings, activeClips: [] };
  }

  // 2) o canvas alvo (default 480px — julgamento visual, não master).
  // [t91/P0] largura AUSENTE ou não-finita → 480. O clamp de Math.min/max
  // devolve NaN quando a entrada é NaN, e um canvas 0×0 faz o toDataURL
  // devolver "data:," (base64 vazio) — o "toDataURL não devolveu imagem"
  // que matou o espelho no campo. A entrada é fronteira (a IA externa pode
  // omitir o width), então é aqui que a absurdo vira default.
  const rawWidth = Number(opts.width);
  const width = clamp(Number.isFinite(rawWidth) ? Math.round(rawWidth) : 480, 320, 640);
  const projectRatio = built.project.height / built.project.width;
  const height = Math.max(2, Math.round(width * (Number.isFinite(projectRatio) ? projectRatio : 9 / 16)));

  // 3) elementos DOM SÓ dos clipes de mídia ativos no instante (o padrão do
  //    exportEngine: nada de preload da timeline inteira pra 1 frame).
  const active = built.clips.filter(
    (c) =>
      (c.kind === 'video' || c.kind === 'image') &&
      c.mediaId &&
      c.videoHidden !== true &&
      c.start <= atSec + 0.0001 &&
      c.start + c.duration > atSec - 0.0001,
  );
  const urlByMediaId = new Map<string, string>();
  for (const item of opts.mediaItems) {
    if (item.objectUrl) urlByMediaId.set(`hmedia_${fnv1a(item.objectUrl)}`, item.objectUrl);
  }
  const nameByMediaId = new Map(built.media.map((m) => [m.id, m.name]));
  const clipLabel = (c: { mediaId?: string; id: string }): string =>
    (c.mediaId ? nameByMediaId.get(c.mediaId) : undefined) ?? c.id;
  const bindings = new Map<string, DomEl>();
  for (const c of active) {
    const url = c.mediaId ? urlByMediaId.get(c.mediaId) : undefined;
    if (!url) {
      warnings.push(`“${clipLabel(c)}” sem arquivo na biblioteca — entra no espelho como placeholder declarado`);
      continue;
    }
    try {
      if (c.kind === 'image') {
        const img = new Image();
        img.src = url;
        bindings.set(c.id, img);
        await waitForElement(img, ELEMENT_TIMEOUT_MS);
      } else {
        const v = document.createElement('video');
        v.src = url;
        v.preload = 'auto';
        v.muted = true;
        v.playsInline = true;
        void v.load();
        bindings.set(c.id, v);
        await waitForElement(v, ELEMENT_TIMEOUT_MS);
        await seekVideo(v, c.inPoint + (atSec - c.start) * (c.speed || 1));
      }
    } catch {
      warnings.push(`“${clipLabel(c)}” não decodificou a tempo — placeholder declarado no espelho`);
    }
  }

  // 4) desenha pelo compositor ÚNICO (o MESMO drawFrame da prévia e do export).
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  // [t91/P0] o canvas NÃO pode sair sem área: no DOM, toDataURL de um canvas
  // 0×0 lança InvalidStateError (ou volta "data:,") e o espelho morria sem
  // imagem. A largura já é finita acima; esta é a rede final, e ela fala a
  // verdade em vez de repetir "não devolveu imagem".
  if (!(canvas.width > 0) || !(canvas.height > 0)) {
    return {
      ok: false,
      error:
        `o canvas do espelho saiu ${canvas.width}×${canvas.height} (sem área) — nenhuma imagem pode ser lida assim. ` +
        'Isso é defeito do app, não da timeline: refaça a captura; se persistir, o defeito é o tamanho pedido no frame.',
      warnings,
      activeClips: [],
    };
  }
  const ctx = canvas.getContext('2d', { alpha: false });
  if (ctx === null) {
    return { ok: false, error: 'canvas 2D indisponível no renderer', warnings, activeClips: [] };
  }
  const scaledProject = { ...built.project, width, height };
  drawFrame(ctx, scaledProject, built.tracks, built.clips, atSec, {
    getElement: (clipId) => bindings.get(clipId),
  });

  // 5) JPEG com escada de qualidade até caber no teto (régua do t64).
  // [t81/F2b] a leitura de pixels pode ser BLOQUEADA pelo navegador (canvas
  // "tainted": a mídia veio de outra origem, sem CORS). Antes isso estourava
  // um SecurityError cru — o espelho morria sem explicar. Agora é uma falha
  // HONESTA: o erro diz o que houve e o que fazer (reimportar local).
  // [t91/P0] cada falha tem a SUA causa: canvas sem área (InvalidStateError)
  // não é a mesma coisa que mídia de outra origem (SecurityError).
  let jpegBase64 = '';
  let sizeBytes = 0;
  let qualityUsed = QUALITY_LADDER[QUALITY_LADDER.length - 1];
  try {
    for (const q of QUALITY_LADDER) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      jpegBase64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      sizeBytes = Math.floor((jpegBase64.length * 3) / 4);
      qualityUsed = q;
      if (sizeBytes <= MAX_JPEG_BYTES) break;
    }
  } catch (e) {
    const nome = (e as { name?: string } | null)?.name ?? '';
    if (nome === 'InvalidStateError') {
      return {
        ok: false,
        error:
          `o navegador recusou ler o canvas (${nome}) — o frame saiu sem área (${canvas.width}×${canvas.height}). ` +
          'Refaça a captura; se persistir, o defeito é o tamanho pedido no frame.',
        warnings,
        activeClips: [],
      };
    }
    return {
      ok: false,
      error:
        'o frame não pôde ser lido: a mídia veio de outra origem (sem CORS) e o navegador bloqueia a leitura do canvas. ' +
        'Reimporte o arquivo localmente (a biblioteca do app usa blob: e o espelho lê) e peça o espelho de novo.',
      warnings,
      activeClips: [],
    };
  }
  if (jpegBase64.length === 0) {
    return {
      ok: false,
      error:
        `o canvas saiu sem imagem (toDataURL devolveu vazio em ${canvas.width}×${canvas.height}) — o espelho não tem o que mostrar. ` +
        'Refaça a captura; se persistir, o defeito é do renderizador do app.',
      warnings,
      activeClips: [],
    };
  }

  return {
    ok: true,
    warnings,
    frame: { mime: 'image/jpeg', width, height, sizeBytes, jpegBase64, quality: qualityUsed },
    activeClips: built.clips
      .filter((c) => c.start <= atSec + 0.0001 && c.start + c.duration > atSec - 0.0001)
      .map((c) => ({ id: c.id, name: clipLabel(c), kind: String(c.kind) })),
  };
}
