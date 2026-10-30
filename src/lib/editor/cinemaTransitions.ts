/**
 * GalaxyCut AI — [r16/C3] Envelopes das TRANSIÇÕES CINEMA (lib PURA).
 *
 * As 8 transições/câmera do Pacote Cinema (spec
 * docs/spec-r16-pacote-cinema.md §2.1, veredito d1-d12 GO):
 * whipPan · dollyZoom · beatFreezeCut · dissolveFilm · pushUp · radial ·
 * scalePunch · blurCross.
 *
 * A coreografia de cada uma foi lida quadro a quadro nos blocos do
 * HyperFrames (Apache-2.0, ver NOTICE.md na raiz) e re-expressa em
 * matemática Canvas 2D determinística — ADAPTAÇÃO de coreografia, não
 * cópia de código (o runtime deles é HTML+GSAP+WebGL; o nosso é função
 * pura de (type, p, W, H)).
 *
 * PUREZA (a lei nuclear t43/t52): zero imports de runtime, zero
 * Math.random, zero Date.now — o MESMO envelope alimenta o switch de
 * MÍDIA e o switch de TEXTO no render.ts (uma verdade só: o que a prévia
 * desenha é o que o export desenha), e o verify-r16-pacote-cinema.mjs
 * carrega ESTE arquivo em Node puro.
 */

import type { TransitionType } from "./types";

/* ------------------------------------------------------------------ */
/* Easings (puros, clampados — os mesmos feels dos blocos-fonte)       */
/* ------------------------------------------------------------------ */

/** power2.inOut — o ease do whip-pan deles (gsap easeInOut quad). */
export function cineEaseInOutQuad(p: number): number {
  const x = Math.max(0, Math.min(1, p));
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

/** power3.in — aceleração do ramp do beat-freeze e do punch do scale. */
export function cineEaseInCubic(p: number): number {
  const x = Math.max(0, Math.min(1, p));
  return x * x * x;
}

/** power3.out — o assentamento do punch do beat-freeze. */
export function cineEaseOutCubic(p: number): number {
  const x = Math.max(0, Math.min(1, p));
  return 1 - Math.pow(1 - x, 3);
}

/** power1.inOut — o drift simétrico do blur-cross. */
export function cineEaseInOutSine(p: number): number {
  const x = Math.max(0, Math.min(1, p));
  return -(Math.cos(Math.PI * x) - 1) / 2;
}

/* ------------------------------------------------------------------ */
/* Máscara de dissolução — dither Bayer 4×4 determinístico            */
/* ------------------------------------------------------------------ */

/**
 * Matriz Bayer 4×4 (thresholds 0..15). A célula (i,j) acende quando
 * (bayer+1)/16 <= p — a cobertura cresce MONOTÔNICA com p e é função
 * PURA das coords da célula: mesmo p, mesmas células (sem ruído de
 * sessão). É a aproximação Canvas2D honesta do dissolve com textura
 * ("pixelação progressiva", spec §2.1) — o ruído é ordenado, não aleatório.
 */
const BAYER_4x4: readonly number[] = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

/** Células da máscara dither acesas no progresso p — rects em px do projeto.
 * p<=0 → nenhuma; p>=1 → a grade INTEIRA (o caller nunca clipa nada). */
export function ditherCells(
  W: number,
  H: number,
  p: number
): { x: number; y: number; w: number; h: number }[] {
  const cell = Math.max(14, Math.round(Math.min(W, H) / 36)); // ~36 células no menor lado
  const cols = Math.ceil(W / cell);
  const rows = Math.ceil(H / cell);
  const q = Math.max(0, Math.min(1, p));
  const threshold = q * 16;
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const b = BAYER_4x4[(j % 4) * 4 + (i % 4)];
      if (b + 1 <= threshold || q >= 1) {
        out.push({ x: i * cell, y: j * cell, w: cell, h: cell });
      }
    }
  }
  return out;
}

/** Raio do círculo de revelação radial — cobre os cantos em p=1. */
export function radialRadius(W: number, H: number, p: number): number {
  return cineEaseOutCubic(Math.max(0, Math.min(1, p))) * Math.hypot(W / 2, H / 2);
}

/* ------------------------------------------------------------------ */
/* O envelope compartilhado                                           */
/* ------------------------------------------------------------------ */

/** Uma passada de desenho de camada (o render.ts multiplica por IDENTITY). */
export interface CinePass {
  alpha?: number;
  dx?: number;
  dy?: number;
  scaleMul?: number;
  blurPx?: number;
}

/** O que o envelope manda desenhar num dado (type, p, W, H). */
export interface CinemaEnvelope {
  /** passadas da camada ANTERIOR (vazio/ausente = some na hora, ex. hard cut). */
  oldPasses: CinePass[];
  /** passadas da camada NOVA (vazio/ausente = ainda invisível). */
  curPasses: CinePass[];
  /** clarão branco por cima de tudo [0..1] — o flash do beat-freeze. */
  flash: number;
  /** revelação da camada nova por máscara em vez de alpha. */
  mask?: { kind: "radial" | "dither"; p: number };
}

/** As 8 transições cinema — catálogo vivo desta lib (a spec §2.1). */
export const CINEMA_TRANSITION_IDS: readonly TransitionType[] = [
  "whipPan",
  "dollyZoom",
  "beatFreezeCut",
  "dissolveFilm",
  "pushUp",
  "radial",
  "scalePunch",
  "blurCross",
];

/**
 * whip-pan: 8 fatias com peso DECRESCENTE e soma exata 1 — a média das
 * amostras do shader deles vira passes sobrepostos que se somam em
 * layerAlpha onde coincidem (perto de p=0/1 o spread ~0 → nítido; no meio
 * da corrida as fatias abrem em rastro). Aproximação Canvas2D honesta da
 * média de 10 amostras do bloco-fonte.
 */
function whipSlices(baseDx: number, spread: number, alpha: number): CinePass[] {
  const N = 8;
  let total = 0;
  const raw: number[] = [];
  for (let i = 0; i < N; i++) {
    const f = i / (N - 1);
    const w = 1 - 0.5 * f; // decrescente: 1ª fatia pesa o dobro da última
    raw.push(w);
    total += w;
  }
  const passes: CinePass[] = [];
  for (let i = 0; i < N; i++) {
    const f = i / (N - 1);
    passes.push({ dx: baseDx + f * spread, alpha: alpha * (raw[i] / total) });
  }
  return passes;
}

/**
 * O envelope — FUNÇÃO PURA de (type, p, W, H).
 *
 * Mapeamento dos blocos-fonte (endereço = registry/blocks/<bloco>):
 * - whipPan      ← whip-pan (shader :311): from sai 1,5W ←, to entra 1,5W,
 *                 smear 10 amostras spread 0,08W, easeInOut quad → 8 fatias.
 * - dollyZoom    ← camera-dolly-zoom (:325): o sujeito é INVARIANTE
 *                 (SUBJECT_SCALE=1, plano z=0) e o fundo resolve a focal
 *                 da distância — old escala até 1,45, cur fica em 1,0.
 * - beatFreezeCut← beat-freeze-cut (:649-790): ramp power3.in até o freeze
 *                 (scale 1,12), flash único 0,55 (não estroboscópio),
 *                 hard cut com punch expo.out 1,1→1,0 — shot B "lands
 *                 immediately" (sem gap preto).
 * - dissolveFilm ← transitions-dissolve (:326): crossfade com drift de
 *                 escala 1,03 no old + revelação por dither Bayer (a
 *                 "pixelação progressiva" da spec — ruído ordenado).
 * - pushUp       ← transitions-push (:324/:336): o "shove" — old sai
 *                 INTEIRO por cima (H, não 0,3H), cur entra por baixo com
 *                 easeOutBack (overshoot + assentamento, o feel power4.out).
 * - radial       ← transitions-radial (:283): clipPath circle crescendo
 *                 (power2.out) — círculo que cobre os cantos em p=1.
 * - scalePunch   ← transitions-scale (:305): old blow-up 2,5× com blur
 *                 8px power3.in, cur já assentado em 1,0.
 * - blurCross    ← transitions-blur (:355): old blur 30px + 1,08 fade-out,
 *                 cur blur 30px + 0,92→1,0 power1.out — os dois borram
 *                 em direções opostas (o cruzamento).
 */
export function cinemaEnvelope(
  type: TransitionType,
  p: number,
  W: number,
  H: number
): CinemaEnvelope {
  const q = Math.max(0, Math.min(1, p));
  switch (type) {
    case "whipPan": {
      const e = cineEaseInOutQuad(q);
      const off = 1.5 * W; // deslocamento total: 1,5× a largura (shader)
      const spread = 0.08 * W; // spread do smear (shader: .08*f)
      return {
        oldPasses: whipSlices(-e * off, e * spread, 1 - q),
        curPasses: whipSlices((1 - e) * off, (1 - e) * spread, q),
        flash: 0,
      };
    }
    case "dollyZoom": {
      const e = cineEaseInOutQuad(q);
      return {
        // o fundo resolve a focal da distância: cresce até 1,45
        oldPasses: [{ scaleMul: 1 + 0.45 * e, alpha: 1 - q }],
        // o sujeito é INVARIANTE — scaleMul exatamente 1 o tempo todo
        curPasses: [{ scaleMul: 1, alpha: q }],
        flash: 0,
      };
    }
    case "beatFreezeCut": {
      const RAMP = 0.62;
      const CUT = 0.8;
      if (q < RAMP) {
        // fase 1 — speed ramp INTO freeze (power3.in)
        return { oldPasses: [{ scaleMul: 1 + 0.12 * cineEaseInCubic(q / RAMP) }], curPasses: [], flash: 0 };
      }
      if (q < CUT) {
        // fase 2 — freeze hit: HOLD + flash único de exposição
        const u = (q - RAMP) / (CUT - RAMP);
        return { oldPasses: [{ scaleMul: 1.12 }], curPasses: [], flash: Math.sin(u * Math.PI) * 0.55 };
      }
      // fase 3 — hard cut: cur LANSA já visível com punch que assenta em 1,0
      const u = (q - CUT) / (1 - CUT);
      return { oldPasses: [], curPasses: [{ alpha: 1, scaleMul: 1.1 - 0.1 * cineEaseOutCubic(u) }], flash: 0 };
    }
    case "dissolveFilm": {
      return {
        oldPasses: [{ alpha: 1 - q, scaleMul: 1 + 0.03 * q }],
        curPasses: [{ alpha: 1 }],
        mask: { kind: "dither", p: q },
        flash: 0,
      };
    }
    case "pushUp": {
      const e = cineEaseInOutQuad(q);
      // shove: old sai INTEIRO por cima; cur entra com overshoot (easeOutBack
      // passa de 1 → dy negativo — passa do lugar e assenta)
      const b = easeOutBackClamped(q);
      return {
        oldPasses: [{ dy: -e * H }],
        curPasses: [{ dy: (1 - b) * H }],
        flash: 0,
      };
    }
    case "radial": {
      return {
        oldPasses: [{ alpha: 1 - q }],
        curPasses: [{ alpha: 1 }],
        mask: { kind: "radial", p: q },
        flash: 0,
      };
    }
    case "scalePunch": {
      const e = cineEaseInCubic(q);
      return {
        // blow-up: 1 → 2,5 com blur crescendo (power3.in)
        oldPasses: [{ scaleMul: 1 + 1.5 * e, blurPx: e * H * 0.02, alpha: 1 - q }],
        curPasses: [{ alpha: q }],
        flash: 0,
      };
    }
    case "blurCross": {
      const blurMax = H * 0.028; // 30px @1080 — resolução-independente
      const e = cineEaseInOutSine(q);
      return {
        // old: borra AUMENTANDO e cresce 1,08 (fade-out com drift)
        oldPasses: [{ blurPx: e * blurMax, scaleMul: 1 + 0.08 * e, alpha: 1 - q }],
        // cur: borra DIMINUINDO e cresce de 0,92 até 1,0 (power1.out)
        curPasses: [{ blurPx: (1 - cineEaseOutCubic(q)) * blurMax, scaleMul: 0.92 + 0.08 * cineEaseOutCubic(q), alpha: 1 }],
        flash: 0,
      };
    }
    default:
      return { oldPasses: [], curPasses: [{ alpha: 1 }], flash: 0 };
  }
}

/** easeOutBack com clamp (o overshoot do pushUp — irmão do types.ts). */
function easeOutBackClamped(p: number): number {
  const x = Math.max(0, Math.min(1, p));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}
