/**
 * GalaxyCut AI — [t90/P0] O OFFSET NA FONTE — uma verdade só.
 *
 * O BUG (contrato x comportamento do pacing, campo v1.7.11): o harness
 * descrevia um clipe só por `startSec`/`durationSec` e a ponte fixava
 * `inPoint: 0` — todo clipe dividido ou re-ancorado voltava a tocar do
 * INÍCIO do arquivo. O editor real JÁ tem `inPoint` (playback.ts, export,
 * compositeCapture, silence.ts), mas o caminho do agente não o carregava.
 *
 * Este módulo é a régua PURA (Node-safe, zero DOM) que traduz:
 *   timeline (segundos) ⇄ fonte (segundos), com `speed` e `inPoint`.
 *
 * Quem consome (uma verdade só):
 *   - `toolExecutor.splitClip` (o segundo pedaço nasce no source offset);
 *   - `harnessPreviewAudio` (o <video>/<audio> da prévia busca a fonte certa);
 *   - `harnessExportBridge.toEditorClip` (o Clip REAL recebe in/outPoint);
 *   - `pacingCurve` (o retime preserva o trecho da fonte).
 *
 * A semântica é a do editor (types.ts): `duration` é TEMPO NA TIMELINE (já
 * com speed), `inPoint`/`outPoint` são TEMPO NA FONTE. O trecho consumido é
 * `duration × speed` segundos de fonte.
 */

/** O mínimo estrutural — aceita TimelineClipLite/HarnessClip/Clip sem
 *  importar o dono do tipo de volta (duck-typed, molde da casa). */
export interface SourceOffsetClipLike {
  startSec: number;
  durationSec: number;
  speed?: number | null;
  inPoint?: number | null;
  outPoint?: number | null;
}

/** Clamp do playback.ts/exportEngine.ts — uma régua só (0.0625..16×). */
export const MIN_CLIP_SPEED = 0.0625;
export const MAX_CLIP_SPEED = 16;

/** O speed útil do clipe (default 1; valores inválidos não explodem). */
export function clipSpeedOf(c: SourceOffsetClipLike): number {
  const raw = Number(c.speed);
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  return Math.max(MIN_CLIP_SPEED, Math.min(MAX_CLIP_SPEED, raw));
}

/** O offset na fonte (nunca negativo; NaN vira 0). */
export function clipInPointOf(c: SourceOffsetClipLike): number {
  const raw = Number(c.inPoint);
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

/** Duração do TRECHO NA FONTE (timeline × speed) — a régua do `outPoint`. */
export function clipSourceDurationOf(c: SourceOffsetClipLike): number {
  const dur = Number(c.durationSec);
  if (!Number.isFinite(dur) || dur <= 0) return 0;
  return dur * clipSpeedOf(c);
}

/** O `outPoint` DERIVADO do trecho (não confia no campo solto). */
export function clipOutPointOf(c: SourceOffsetClipLike): number {
  return clipInPointOf(c) + clipSourceDurationOf(c);
}

/**
 * Tempo no ARQUIVO que corresponde a `timelineSec` na timeline:
 *   fonte = inPoint + (t − startSec) × speed
 * Fora do clipe devolve a borda mais próxima? NÃO — devolve a fórmula crua
 * (o caller decide se está ativo); a única proteção é contra NaN.
 */
export function sourceTimeAt(c: SourceOffsetClipLike, timelineSec: number): number {
  const t = Number(timelineSec);
  const start = Number(c.startSec);
  if (!Number.isFinite(t) || !Number.isFinite(start)) return clipInPointOf(c);
  return clipInPointOf(c) + (t - start) * clipSpeedOf(c);
}

/**
 * O INVERSO — tempo na timeline que corresponde a `sourceSec` na fonte:
 *   t = startSec + (source − inPoint) / speed
 */
export function timelineTimeAt(c: SourceOffsetClipLike, sourceSec: number): number {
  const s = Number(sourceSec);
  const start = Number(c.startSec);
  if (!Number.isFinite(s) || !Number.isFinite(start)) return Number.isFinite(start) ? start : 0;
  return start + (s - clipInPointOf(c)) / clipSpeedOf(c);
}

export interface SourceSpan {
  /** segundos na fonte */
  inPoint: number;
  /** segundos na fonte */
  outPoint: number;
  /** segundos na timeline */
  durationSec: number;
}

/** O trecho de fonte que um intervalo de timeline consome. */
export function sourceSpanForTimeline(
  c: SourceOffsetClipLike,
  timelineStartSec: number,
  timelineEndSec: number,
): SourceSpan | null {
  const a = Number(timelineStartSec);
  const b = Number(timelineEndSec);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return null;
  const start = Number(c.startSec);
  const dur = Number(c.durationSec);
  if (!Number.isFinite(start) || !Number.isFinite(dur) || dur <= 0) return null;
  const lo = Math.max(a, start);
  const hi = Math.min(b, start + dur);
  if (hi <= lo) return null;
  return {
    inPoint: sourceTimeAt(c, lo),
    outPoint: sourceTimeAt(c, hi),
    durationSec: hi - lo,
  };
}

export interface SourceSplit {
  /** o pedaço que FICA no lugar (startSec intacto) */
  first: { durationSec: number; inPoint: number; outPoint: number };
  /** o pedaço que NASCE no ponto do corte */
  second: { startSec: number; durationSec: number; inPoint: number; outPoint: number };
  /** o tempo na FONTE onde o corte cai (o número que a IA precisa ver) */
  cutSourceSec: number;
}

/**
 * Divide um clipe no tempo `timelineSec` da timeline — os dois pedaços
 * apontam para trechos CONTÍGUOS da fonte (o segundo NÃO volta ao zero).
 * Devolve null para corte fora do clipe (o caller recusa ensinando).
 */
export function splitSourceAt(c: SourceOffsetClipLike, timelineSec: number): SourceSplit | null {
  const t = Number(timelineSec);
  const start = Number(c.startSec);
  const dur = Number(c.durationSec);
  if (!Number.isFinite(t) || !Number.isFinite(start) || !Number.isFinite(dur) || dur <= 0) return null;
  const offset = t - start;
  if (!(offset > 0) || offset >= dur) return null;
  const speed = clipSpeedOf(c);
  const inPoint = clipInPointOf(c);
  const cutSourceSec = inPoint + offset * speed;
  return {
    first: { durationSec: offset, inPoint, outPoint: cutSourceSec },
    second: {
      startSec: start + offset,
      durationSec: dur - offset,
      inPoint: cutSourceSec,
      outPoint: inPoint + dur * speed,
    },
    cutSourceSec,
  };
}
