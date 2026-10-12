// GalaxyCut — avaliação de movimento completa: keyframes + animações + efeitos
// (evaluateClipState) + NOVOS recursos de rastreio de elementos e estabilização.
// render.ts e exportEngine.ts usam ESTA função para que texto/sticker/imagem
// acompanhem o objeto rastreado e o estabilizador compense o tremor também no
// vídeo exportado — não só no preview.
"use client";

import { Clip, EvaluatedTransform, evaluateClipState } from "./types";
import { samplePath } from "./tracker";
import { stabAt } from "./stabilizer";
import { srcTimeAt } from "./speedGraph";

/**
 * Estado completo do clipe no tempo `t` (timeline), incluindo:
 * 1. evaluateClipState (keyframes ◆, animações, efeitos)
 * 2. rastreio de elementos: o clipe segue o caminho gravado (followPath)
 * 3. estabilização: contra-movimento dx/dy + zoom de recorte
 */
export function evaluateClipStateFull(c: Clip, t: number): EvaluatedTransform {
  const st = evaluateClipState(c, t);

  // tempo da MÍDIA que está na tela agora (considera inPoint + curva de velocidade)
  const mediaT = srcTimeAt(c, t);

  // ---- rastreio de elementos ----
  if (c.followPath && c.followPath.points.length > 0) {
    const pt = samplePath(c.followPath, mediaT);
    if (pt) {
      // o elemento ganha o DESLOCAMENTO do objeto: caminho relativo à origem
      // do rastreio (onde a pessoa selecionou o objeto a seguir)
      const ox = c.followPath.origin.x * 2 - 1;
      const oy = c.followPath.origin.y * 2 - 1;
      st.x = clampN(pt.x - ox);
      st.y = clampN(pt.y - oy);
    }
  }

  // ---- estabilização ----
  if (c.stabilization && c.stabilization.samples.length > 0) {
    const corr = stabAt(c.stabilization, mediaT);
    if (corr) {
      // compensa o tremor (dx/dy já são a correção, não o movimento bruto)
      st.x = clampN(st.x + corr.dx);
      st.y = clampN(st.y + corr.dy);
      if (corr.zoom > 0) {
        st.extraScale *= 1 + corr.zoom; // zoom interno esconde as bordas
      }
    }
  }

  return st;
}

function clampN(v: number): number {
  return Math.max(-1, Math.min(1, v));
}
