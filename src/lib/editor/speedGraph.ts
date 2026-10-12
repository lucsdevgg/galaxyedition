// GalaxyCut — Curva de velocidade personalizada (recurso 8 do roadmap).
// Um gráfico de pontos de controle que define a velocidade do clipe ao longo
// do tempo (estilo CapCut "Velocidade → Curva"): acelerar, desacelerar e criar
// rampas personalizadas. A velocidade é interpolada linearmente entre pontos.
"use client";

import { uid } from "./types";
import type { Clip } from "./types";

export interface SpeedPoint {
  id: string;
  /** posição relativa no clipe: 0 = início, 1 = fim */
  t: number;
  /** multiplicador de velocidade (0.1..8) neste ponto */
  speed: number;
}

export interface SpeedGraph {
  enabled: boolean;
  points: SpeedPoint[]; // sempre ordenado por t
}

export const SPEED_MIN = 0.1;
export const SPEED_MAX = 8;

export function defaultSpeedPoint(speed: number): SpeedPoint {
  return { id: uid(), t: 0, speed: Math.max(SPEED_MIN, Math.min(SPEED_MAX, speed)) };
}

/** Cria um gráfico com um único ponto constante = velocidade atual do clipe. */
export function makeSpeedGraph(speed: number): SpeedGraph {
  return { enabled: false, points: [defaultSpeedPoint(speed)] };
}

function sortPoints(points: SpeedPoint[]): SpeedPoint[] {
  return [...points].sort((a, b) => a.t - b.t);
}

/**
 * Velocidade instantânea em `tRel` (segundos desde o início do clipe).
 * Sem gráfico ativo (ou com um ponto só) devolve a velocidade fixa do clipe.
 */
export function speedAt(clip: Clip, tRel: number): number {
  const g = clip.speedGraph;
  const base = Math.max(0.0625, Math.min(16, clip.speed || 1));
  if (!g || !g.enabled || g.points.length === 0) return base;
  const pts = sortPoints(g.points);
  const dur = Math.max(0.0001, clip.duration);
  const u = Math.max(0, Math.min(1, tRel / dur));
  // antes do primeiro / depois do último ponto: usa a ponta
  if (u <= pts[0].t) return clampSpeed(pts[0].speed);
  if (u >= pts[pts.length - 1].t) return clampSpeed(pts[pts.length - 1].speed);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (u >= a.t && u <= b.t) {
      const span = b.t - a.t;
      if (span <= 0.00001) return clampSpeed(b.speed);
      const p = (u - a.t) / span;
      return clampSpeed(a.speed + (b.speed - a.speed) * p);
    }
  }
  return base;
}

function clampSpeed(v: number): number {
  return Math.max(SPEED_MIN, Math.min(SPEED_MAX, v));
}

/**
 * Tempo DA FONTE correspondente ao instante `t` (tempo absoluto na timeline).
 * Integra a curva de velocidade: fonte = inPoint + ∫ velocidade dt.
 * Com a curva desligada cai no caso clássico `inPoint + (t - start) * speed`.
 */
export function srcTimeAt(clip: Clip, t: number): number {
  const tRel = Math.max(0, Math.min(clip.duration, t - clip.start));
  const g = clip.speedGraph;
  const base = clip.speed || 1;
  if (!g || !g.enabled || g.points.length <= 1) {
    return clip.inPoint + tRel * base;
  }
  const pts = sortPoints(g.points);
  const dur = Math.max(0.0001, clip.duration);
  const u = tRel / dur;
  // integral piecewise-linear da velocidade entre 0 e u
  let acc = 0; // ∫ até o segmento anterior (em segundos de timeline)
  let src = clip.inPoint;
  const u0 = Math.min(u, pts[0].t);
  // trecho antes do primeiro ponto: velocidade constante do primeiro
  acc += u0 * clampSpeed(pts[0].speed);
  src += u0 * dur * clampSpeed(pts[0].speed);
  if (u <= pts[0].t) return src;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (u >= b.t) {
      // segmento inteiro (trapézio)
      const w = b.t - a.t;
      src += w * dur * (clampSpeed(a.speed) + clampSpeed(b.speed)) / 2;
      acc += w;
    } else if (u > a.t) {
      // segmento parcial (trapezinho até u)
      const w = u - a.t;
      const sA = clampSpeed(a.speed);
      const sB = clampSpeed(b.speed);
      const sU = sA + (sB - sA) * (w / Math.max(0.00001, b.t - a.t));
      src += w * dur * (sA + sU) / 2;
      acc += w;
      break;
    }
  }
  // trecho depois do último ponto (u além do fim do gráfico)
  const last = pts[pts.length - 1];
  if (u > last.t) {
    src += (u - last.t) * dur * clampSpeed(last.speed);
  }
  return src;
}

/** Velocidade MÉDIA efetiva do clipe (para mostrar na UI). */
export function averageSpeed(clip: Clip): number {
  const g = clip.speedGraph;
  if (!g || !g.enabled || g.points.length === 0) return clip.speed || 1;
  const pts = sortPoints(g.points);
  // integral completa / duração total
  let total = 0;
  let covered = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const w = pts[i + 1].t - pts[i].t;
    total += w * (clampSpeed(pts[i].speed) + clampSpeed(pts[i + 1].speed)) / 2;
    covered += w;
  }
  if (pts[0].t > 0) total += pts[0].t * clampSpeed(pts[0].speed);
  if (pts[pts.length - 1].t < 1) total += (1 - pts[pts.length - 1].t) * clampSpeed(pts[pts.length - 1].speed);
  void covered;
  return Math.max(SPEED_MIN, total);
}

/** Normaliza/valida o gráfico vindo de projetos antigos ou importados. */
export function sanitizeSpeedGraph(g: SpeedGraph | undefined): SpeedGraph | undefined {
  if (!g || !Array.isArray(g.points) || g.points.length === 0) return undefined;
  const points = sortPoints(
    g.points.map((p) => ({
      id: p.id || uid(),
      t: Math.max(0, Math.min(1, Number(p.t) || 0)),
      speed: clampSpeed(Number(p.speed) || 1),
    })),
  );
  return { enabled: !!g.enabled, points };
}

/** true quando o clipe tem curva de velocidade ATIVA (gráfico ligado, 2+ pontos). */
export function hasActiveGraph(clip: Clip): boolean {
  const g = clip.speedGraph;
  return !!(g && g.enabled && g.points.length > 1);
}
