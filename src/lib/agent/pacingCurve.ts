/**
 * GalaxyCut AI — [t90/P0] O PACING É RETIME, NÃO CORTE NOVO.
 *
 * O BUG (contrato x comportamento, campo v1.7.11): o schema de
 * `timeline_apply_pacing_curve` prometia "cadência média de cortes" com
 * `target_avg_shot_duration_sec`/`style_preset`; o dispatch caía no
 * `applySpeed`, que IGNORAVA os dois e aplicava 1,5× fixo na V1. O agente
 * pedia 2,1 s/tomada e recebia um speed arbitrário — sem número, sem
 * antes/depois, sem saber que o alvo não foi cumprido.
 *
 * A decisão de produto (provada aqui) é o RETIME HONESTO:
 *   - o pacing ACELERA as tomadas longas até a duração média alvo — o
 *     número de cortes NÃO muda (não inventamos cortes invisíveis: dividir
 *     um clipe contínuo em subclipes com inPoint contíguo produz o MESMO
 *     vídeo, então seria uma segunda mentira);
 *   - cada preset tem um TETO de velocidade (mrbeast 2,5× · educacional
 *     1,75× · cinema 1,25×) — passar disso destrói fala e movimento;
 *   - se o teto impede o alvo, o retorno diz a média ANTES/DEPOIS e o que
 *     sobrou — "para chegar ao alvo, CORTE conteúdo (remove_silences) ou
 *     insira b-roll", nunca "pronto" sem número.
 *
 * Para cortes REAIS o app já tem `timeline_remove_silences`,
 * `timeline_split_clip` e b-roll — e o contrato passa a dizer isso.
 *
 * Lib PURA (Node-safe, zero DOM): a prova roda a decisão sem navegador.
 * O `inPoint` é preservado (sourceOffset.ts) — o retime não volta ao zero
 * da fonte.
 */

import {
  clipInPointOf,
  clipSourceDurationOf,
  clipSpeedOf,
  type SourceOffsetClipLike,
} from './sourceOffset';

export type PacingPreset = 'mrbeast_fast' | 'educational_balanced' | 'cinematic_calm' | 'custom';

export interface PacingPresetSpec {
  /** alvo padrão em segundos por tomada (null = o caller PRECISA do número) */
  targetSec: number | null;
  /** teto de aceleração do preset (nunca desacelera: 1.0 = piso) */
  maxSpeed: number;
  label: string;
}

/** A régua dos presets — o schema e o executor leem DAQUI (uma verdade). */
export const PACING_PRESETS: Record<PacingPreset, PacingPresetSpec> = {
  mrbeast_fast: { targetSec: 1.6, maxSpeed: 2.5, label: 'MrBeast rápido' },
  educational_balanced: { targetSec: 3.0, maxSpeed: 1.75, label: 'educacional equilibrado' },
  cinematic_calm: { targetSec: 6.0, maxSpeed: 1.25, label: 'cinema calmo' },
  custom: { targetSec: null, maxSpeed: 2.0, label: 'personalizado' },
};

/** A faixa aceita do alvo (fora dela o número é clampado COM nota). */
export const PACING_MIN_TARGET_SEC = 0.2;
export const PACING_MAX_TARGET_SEC = 30;

/** O mínimo estrutural do clipe do harness — aceita TimelineClipLite. */
export interface PacingClipLike extends SourceOffsetClipLike {
  id: string;
  name?: string | null;
  trackIndex?: number | null;
  mediaUrl?: string | null;
  mediaKind?: string | null;
  tsxCode?: string | null;
  code?: unknown;
  notes?: string | null;
  [k: string]: unknown;
}

export interface PacingOptions {
  /** O alvo explícito (vence o preset; clamp 0,2..30 s com nota). */
  targetAvgShotDurationSec?: number;
  /** mrbeast_fast | educational_balanced | cinematic_calm | custom */
  stylePreset?: string;
}

export interface PacingChange {
  id: string;
  name: string;
  before_speed: number;
  after_speed: number;
  before_duration_sec: number;
  after_duration_sec: number;
  /** true quando o teto do preset impediu chegar ao alvo */
  capped: boolean;
}

export interface PacingSkip {
  id: string;
  name: string;
  reason: string;
}

export interface PacingPlan<T extends PacingClipLike = PacingClipLike> {
  ok: boolean;
  /** recusa que ensina (só quando ok=false) */
  refusal?: string;
  targetSec: number;
  preset: PacingPreset;
  maxSpeed: number;
  /** a timeline INTEIRA (clipes não alvo intactos) quando ok=true */
  clips: T[];
  changes: PacingChange[];
  skipped: PacingSkip[];
  /** tomadas de V1 elegíveis (mídia de vídeo) — o denominador da média */
  eligible: number;
  avgBeforeSec: number;
  avgAfterSec: number;
  v1BeforeSec: number;
  v1AfterSec: number;
  timelineBeforeSec: number;
  timelineAfterSec: number;
  /** sempre 0: o pacing NÃO cria cortes novos (a promessa do contrato) */
  cutsCreated: number;
  notes: string[];
}

function presetOf(raw: unknown): { preset: PacingPreset; notes: string[] } {
  const key = String(raw ?? '').trim() as PacingPreset;
  // [t90] hasOwnProperty: `key in PACING_PRESETS` aceitava "toString"/"__proto__"
  // (cadeia de protótipo) e o plano virava NaN — só chaves PRÓPRIAS valem.
  if (key && Object.prototype.hasOwnProperty.call(PACING_PRESETS, key)) return { preset: key, notes: [] };
  const notes = key ? [`preset "${key}" não existe — usei mrbeast_fast`] : [];
  return { preset: 'mrbeast_fast', notes };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function fmtSec(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0 s';
  const r = Math.round(sec * 10) / 10;
  return `${Number.isInteger(r) ? r.toFixed(0) : r.toFixed(1)} s`;
}

export interface PacingTarget {
  ok: boolean;
  targetSec: number;
  preset: PacingPreset;
  maxSpeed: number;
  refusal?: string;
  notes: string[];
}

/**
 * Resolve o ALVO do pacing:
 *   - `target_avg_shot_duration_sec` numérico > 0 VENCE (clamp 0,2..30);
 *   - sem número, o preset define (mrbeast 1,6 s · educacional 3,0 s ·
 *     cinema 6,0 s);
 *   - `custom` sem número RECUSA (não existe "personalizado" sem alvo).
 */
export function resolvePacingTarget(opts: PacingOptions = {}): PacingTarget {
  const { preset, notes } = presetOf(opts.stylePreset);
  const spec = PACING_PRESETS[preset];
  const raw = Number(opts.targetAvgShotDurationSec);
  const hasNumber = Number.isFinite(raw) && raw > 0;
  if (!hasNumber && spec.targetSec === null) {
    return {
      ok: false,
      targetSec: 0,
      preset,
      maxSpeed: spec.maxSpeed,
      refusal:
        'O preset custom exige target_avg_shot_duration_sec (não existe "personalizado" sem número). ' +
        `Passe o alvo em segundos por tomada (ex.: 2.1) — ou use um preset: ${Object.entries(PACING_PRESETS)
          .filter(([, s]) => s.targetSec !== null)
          .map(([k, s]) => `${k} (${s.targetSec}s)`)
          .join(' · ')}.`,
      notes,
    };
  }
  if (!hasNumber) {
    notes.push(`sem target_avg_shot_duration_sec — o preset ${preset} define ${spec.targetSec}s/tomada`);
    return { ok: true, targetSec: spec.targetSec as number, preset, maxSpeed: spec.maxSpeed, notes };
  }
  const clamped = Math.min(PACING_MAX_TARGET_SEC, Math.max(PACING_MIN_TARGET_SEC, raw));
  if (Math.abs(clamped - raw) > 1e-9) {
    notes.push(`alvo ${raw}s clampado para ${clamped}s (a régua aceita ${PACING_MIN_TARGET_SEC}–${PACING_MAX_TARGET_SEC}s)`);
  }
  return { ok: true, targetSec: clamped, preset, maxSpeed: spec.maxSpeed, notes };
}

/** Por que este clipe de V1 NÃO é uma tomada de mídia que o pacing retima. */
function ineligibleReason(c: PacingClipLike): string | null {
  if (c.tsxCode || c.code) return 'código/motion graphic não é tomada de mídia';
  if (!c.mediaUrl) return 'sem arquivo de mídia nesta sessão (timeline estrutural)';
  if (c.mediaKind === 'image') return 'imagem não é tomada com movimento (o pacing não inventa corte)';
  if (c.mediaKind === 'audio') return 'áudio na V1 não é tomada visual';
  const dur = Number(c.durationSec);
  if (!Number.isFinite(dur) || dur <= 0) return 'duração inválida';
  return null;
}

/**
 * O PLANO do pacing — a decisão pura que o executor aplica sem reinterpretar.
 *
 * Regras:
 *   - só a V1 (trackIndex 0) com MÍDIA de vídeo entra na média;
 *   - clipe já <= alvo NÃO é desacelerado (o piso é 1.0×; desacelerar
 *     estenderia a timeline e empurraria os vizinhos — fora do escopo);
 *   - a velocidade nova = duração_na_fonte / alvo, com teto do preset;
 *   - o trecho da fonte é preservado (`inPoint`/`outPoint`), então um clipe
 *     que já estava cortado NÃO volta ao zero do arquivo;
 *   - o retorno declara `cutsCreated: 0` — o número de cortes não muda.
 */
export function planPacingCurve<T extends PacingClipLike>(
  clips: T[],
  opts: PacingOptions = {},
): PacingPlan<T> {
  const resolved = resolvePacingTarget(opts);
  const timelineBeforeSec = clips.reduce((acc, c) => {
    const end = Number(c.startSec) + Math.max(0, Number(c.durationSec) || 0);
    return Number.isFinite(end) ? Math.max(acc, end) : acc;
  }, 0);
  const base = (): PacingPlan<T> => ({
    ok: false,
    targetSec: resolved.targetSec,
    preset: resolved.preset,
    maxSpeed: resolved.maxSpeed,
    clips,
    changes: [],
    skipped: [],
    eligible: 0,
    avgBeforeSec: 0,
    avgAfterSec: 0,
    v1BeforeSec: 0,
    v1AfterSec: 0,
    timelineBeforeSec: round3(timelineBeforeSec),
    timelineAfterSec: round3(timelineBeforeSec),
    cutsCreated: 0,
    notes: [...resolved.notes],
  });
  if (!resolved.ok) {
    return { ...base(), refusal: resolved.refusal };
  }

  const v1 = clips.filter((c) => Number(c.trackIndex) === 0);
  const skipped: PacingSkip[] = [];
  const eligibleClips: T[] = [];
  for (const c of v1) {
    const reason = ineligibleReason(c);
    if (reason) {
      skipped.push({ id: c.id, name: String(c.name ?? c.id).slice(0, 32), reason });
    } else {
      eligibleClips.push(c);
    }
  }
  if (!eligibleClips.length) {
    const reasons = skipped.length
      ? ` A V1 tem ${skipped.length} clipe(s), mas nenhum é tomada de mídia: ${skipped
          .slice(0, 4)
          .map((s) => `${s.id} (${s.reason})`)
          .join(' · ')}.`
      : ' A V1 está vazia.';
    return {
      ...base(),
      refusal:
        `Nenhuma tomada de V1 para ritmar.${reasons} ` +
        'Importe/o clipe de vídeo para a V1 com timeline_add_clip (o pacing só retima mídia de vídeo; imagem/código/legenda ficam fora da média).',
    };
  }

  const targetSec = resolved.targetSec;
  const maxSpeed = resolved.maxSpeed;
  const nextById = new Map<string, T>();
  const changes: PacingChange[] = [];
  let v1BeforeSec = 0;
  let v1AfterSec = 0;

  for (const c of eligibleClips) {
    const beforeDur = Math.max(0, Number(c.durationSec) || 0);
    const beforeSpeed = clipSpeedOf(c);
    const sourceDur = clipSourceDurationOf(c);
    v1BeforeSec += beforeDur;
    if (sourceDur <= 0) {
      skipped.push({ id: c.id, name: String(c.name ?? c.id).slice(0, 32), reason: 'trecho de fonte vazio' });
      v1AfterSec += beforeDur;
      continue;
    }
    const rawSpeed = sourceDur / targetSec;
    if (rawSpeed <= 1.001) {
      skipped.push({
        id: c.id,
        name: String(c.name ?? c.id).slice(0, 32),
        reason: `já em ${fmtSec(beforeDur)}/tomada (alvo ${fmtSec(targetSec)}) — não desacelero`,
      });
      v1AfterSec += beforeDur;
      continue;
    }
    const capped = rawSpeed > maxSpeed + 1e-9;
    const nextSpeedRaw = Math.min(maxSpeed, rawSpeed);
    if (nextSpeedRaw <= beforeSpeed + 1e-6) {
      skipped.push({
        id: c.id,
        name: String(c.name ?? c.id).slice(0, 32),
        reason: `já no teto ${round2(maxSpeed)}× (${fmtSec(beforeDur)}/tomada; alvo ${fmtSec(targetSec)})`,
      });
      v1AfterSec += beforeDur;
      continue;
    }
    const nextSpeed = round3(nextSpeedRaw);
    const nextDur = round3(sourceDur / nextSpeed);
    const inPoint = round3(clipInPointOf(c));
    const outPoint = round3(inPoint + sourceDur);
    const next = {
      ...c,
      speed: nextSpeed,
      durationSec: nextDur,
      inPoint,
      outPoint,
      notes: [c.notes, `pacing alvo ${targetSec}s: ${round2(beforeSpeed)}×→${round2(nextSpeed)}×`]
        .filter(Boolean)
        .join(' · '),
    } as T;
    nextById.set(c.id, next);
    changes.push({
      id: c.id,
      name: String(c.name ?? c.id).slice(0, 32),
      before_speed: round3(beforeSpeed),
      after_speed: nextSpeed,
      before_duration_sec: round3(beforeDur),
      after_duration_sec: nextDur,
      capped,
    });
    v1AfterSec += nextDur;
  }

  const nextClips = clips.map((c) => nextById.get(c.id) ?? c);
  const timelineAfterSec = nextClips.reduce((acc, c) => {
    const end = Number(c.startSec) + Math.max(0, Number(c.durationSec) || 0);
    return Number.isFinite(end) ? Math.max(acc, end) : acc;
  }, 0);
  const notes = [...resolved.notes];
  const ineligible = skipped.filter((s) => /imagem|código|sem arquivo|áudio na V1/.test(s.reason)).length;
  if (ineligible > 0) {
    notes.push(`${ineligible} clipe(s) de V1 fora da média (imagem/código/sem mídia) — o pacing não os toca`);
  }
  if (changes.length > 0 && eligibleClips.length > 1) {
    notes.push('os clipes seguintes NÃO foram movidos: a aceleração abre espaço entre as tomadas (feche com timeline_update_clip/timeline_reorder_clips)');
  }
  if (changes.some((c) => c.capped)) {
    notes.push('o teto do preset impediu pelo menos uma tomada de chegar ao alvo — o número real está em avg_after_sec');
  }

  return {
    ok: true,
    targetSec,
    preset: resolved.preset,
    maxSpeed,
    clips: nextClips,
    changes,
    skipped,
    eligible: eligibleClips.length,
    avgBeforeSec: round3(v1BeforeSec / eligibleClips.length),
    avgAfterSec: round3(v1AfterSec / eligibleClips.length),
    v1BeforeSec: round3(v1BeforeSec),
    v1AfterSec: round3(v1AfterSec),
    timelineBeforeSec: round3(timelineBeforeSec),
    timelineAfterSec: round3(timelineAfterSec),
    cutsCreated: 0,
    notes,
  };
}

/**
 * A frase do resultado — o número ANTES/DEPOIS e a verdade do que o pacing
 * faz (retime) e do que ele NÃO faz (cortes novos).
 */
export function describePacingPlan(plan: PacingPlan): string {
  if (!plan.ok) return plan.refusal ?? 'Pacing inválido.';
  const target = fmtSec(plan.targetSec);
  const media = `${fmtSec(plan.avgBeforeSec)}/tomada → ${fmtSec(plan.avgAfterSec)}/tomada`;
  const residual =
    plan.avgAfterSec > plan.targetSec + 0.05
      ? ` O alvo de ${target}/tomada NÃO foi atingido (média real ${fmtSec(plan.avgAfterSec)}): o teto de ${round2(
          plan.maxSpeed,
        )}× do preset ${plan.preset} limita. Para chegar ao alvo, CORTE conteúdo (timeline_remove_silences) ou insira b-roll — nenhuma velocidade resolve sem descartar material.`
      : '';
  const skipped =
    plan.skipped.length > 0
      ? ` Fora da aceleração: ${plan.skipped
          .slice(0, 4)
          .map((s) => `"${s.name}" (${s.reason})`)
          .join(' · ')}${plan.skipped.length > 4 ? ` …(+${plan.skipped.length - 4})` : ''}.`
      : '';
  if (!plan.changes.length) {
    return (
      `Nada a fazer — ${plan.eligible} tomada(s) de V1 já estão em ${media} (alvo ${target}; preset ${plan.preset}, teto ${round2(
        plan.maxSpeed,
      )}×). NÃO criei cortes novos e não acelerei nenhuma tomada.${residual}${skipped}`
    );
  }
  const speeds = plan.changes.map((c) => c.after_speed);
  const minS = round2(Math.min(...speeds));
  const maxS = round2(Math.max(...speeds));
  return (
    `Ritmo: alvo ${target}/tomada (preset ${plan.preset}, teto ${round2(plan.maxSpeed)}×). ` +
    `${plan.changes.length}/${plan.eligible} tomada(s) de V1 acelerada(s) (${minS}×–${maxS}×): média ${media}; ` +
    `V1 ${fmtSec(plan.v1BeforeSec)} → ${fmtSec(plan.v1AfterSec)}; timeline ${fmtSec(plan.timelineBeforeSec)} → ${fmtSec(
      plan.timelineAfterSec,
    )}. ` +
    'NÃO criei cortes novos — acelerei as tomadas existentes (o número de cortes não muda; a duração total só encolhe quando o último trecho encurta). ' +
    `${residual}${skipped}` +
    ' O speed vive no campo REAL do clipe — prévia e export leem o mesmo.'
  );
}
