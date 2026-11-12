/**
 * GalaxyCut AI — [t89/P0] O ESCOPO DO NORMALIZE (e o preço dito ANTES e DEPOIS).
 *
 * O campo mediu: `audio_normalize_loudness` levou 5 minutos com 0% de
 * progresso. A causa está no desenho, não no PCM: sem argumento a tool mede
 * o LUFS de TODOS os portadores de voz, um a um, e cada medição decodifica o
 * ARQUIVO-FONTE INTEIRO — numa timeline longa isso é minutos. O ganho sempre
 * viveu no campo REAL `volume` do clipe (a prévia e o export leem o MESMO
 * campo), então o custo não comprava nada além da própria medida.
 *
 * A cura tem dois lados:
 *   1. ESCOPO — `clip_id` paga UM clipe; `track_index` paga UMA faixa; sem
 *      nada, a timeline inteira (o comportamento antigo, agora declarado);
 *   2. PREÇO — o schema diz o modelo do custo ANTES da chamada e o retorno
 *      narra o custo MEDIDO (PCM decodificado × relógio) DEPOIS.
 *
 * Este módulo é a decisão PURA (Node-safe, zero DOM): a régua de portador de
 * voz é INJETADA — a MESMA fonte de PCM do ducking (voiceCarrier.ts) — para
 * que a prova rode sem navegador e o executor não tenha duas verdades.
 */

/** Mínimo estrutural que o escopo precisa — aceita TimelineClipLite sem
 *  importar o dono do tipo de volta (duck-typed, molde da régua t61). */
export interface LoudnessScopeClipLike {
  id: string;
  name?: string | null;
  mediaUrl?: string | null;
  trackIndex?: number;
  durationSec?: number;
}

export interface LoudnessScopeOptions<T extends LoudnessScopeClipLike = LoudnessScopeClipLike> {
  /** Escopo de UM clipe (o id vem do timeline_get_clips / ponte_get_context). */
  clipId?: string;
  /** Escopo de UMA faixa (0/1 = visuais, 2 = legendas, 3/4 = áudio). */
  trackIndex?: number;
  /** A régua de voz INJETADA (a mesma fonte de PCM do ducking/normalize). */
  isVoiceCarrier: (c: T) => boolean;
}

export type LoudnessScopeKind = 'clip' | 'track' | 'timeline' | 'none';

export interface LoudnessScopePlan<T extends LoudnessScopeClipLike = LoudnessScopeClipLike> {
  ok: boolean;
  kind: LoudnessScopeKind;
  /** Os clipes que serão medidos, na ordem da timeline. */
  targets: T[];
  /** URLs únicas das fontes — cada uma é decodificada UMA vez (cache do caller). */
  sources: string[];
  /** Soma das durações na timeline dos alvos (quanto do vídeo é coberto). */
  timelineSec: number;
  /** Recusa que ensina (só quando ok=false). */
  refusal?: string;
  /** Notas honestas do escopo (ex.: o resto que ficou fora). */
  notes: string[];
  /** Faixa do escopo 'track' (para a narração). */
  trackIndex?: number;
}

const MAX_CANDIDATES = 8;

function shortName(c: LoudnessScopeClipLike): string {
  return String(c.name ?? c.id).slice(0, 24);
}

function candidatesOf(clips: LoudnessScopeClipLike[]): string {
  return clips.slice(0, MAX_CANDIDATES).map((c) => `${c.id} (${shortName(c)})`).join(' · ') || 'timeline vazia';
}

/** Soma as durações positivas dos alvos (o "quanto de timeline" do escopo). */
export function scopeTimelineSeconds(targets: LoudnessScopeClipLike[]): number {
  return targets.reduce((acc, c) => acc + Math.max(0, Number(c.durationSec) || 0), 0);
}

/** Fontes únicas (mediaUrl) na ordem em que aparecem — o caller decodifica
 *  cada uma UMA vez: dois clipes do MESMO arquivo não podem pagar dois PCMs. */
export function scopeSources(targets: LoudnessScopeClipLike[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of targets) {
    const url = String(c.mediaUrl ?? '');
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

/** Duração legível (relógio/PCM) — uma régua só para summary e notas. */
export function formatAudioSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0 s';
  if (sec < 60) {
    const rounded = Math.round(sec * 10) / 10;
    return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)} s`;
  }
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return s ? `${m} min ${s} s` : `${m} min`;
}

/**
 * O ESCOPO do normalize — a decisão pura, molde do planEnhanceVoice (t71).
 *
 * Regras:
 * - `clip_id` + `track_index` juntos = ambíguo (recusa que ensina);
 * - `clip_id` inexistente = recusa com candidatos (nunca cai em silêncio
 *   para "todos" — o silêncio que mede a timeline inteira é o bug do campo);
 * - `clip_id` que não é portador de voz = recusa com a régua nomeada;
 * - `track_index` sem portadores = recusa que diz ONDE estão os portadores;
 * - sem escopo = TODOS os portadores (o comportamento antigo, agora com o
 *   preço declarado pelo chamador).
 */
export function resolveLoudnessScope<T extends LoudnessScopeClipLike>(
  clips: T[],
  opts: LoudnessScopeOptions<T>,
): LoudnessScopePlan<T> {
  const notes: string[] = [];
  const clipId = typeof opts.clipId === 'string' && opts.clipId.trim() !== '' ? opts.clipId.trim() : undefined;
  const hasTrack = opts.trackIndex !== undefined && opts.trackIndex !== null && Number.isFinite(Number(opts.trackIndex));

  const fail = (refusal: string): LoudnessScopePlan<T> => ({
    ok: false,
    kind: 'none',
    targets: [],
    sources: [],
    timelineSec: 0,
    refusal,
    notes,
  });

  if (clipId !== undefined && hasTrack) {
    return fail(
      'Escopo ambíguo: passe clip_id (UM clipe) OU track_index (UMA faixa) — os dois juntos não dizem qual manda. ' +
        'Um por chamada; para a timeline inteira, omita os dois.',
    );
  }

  if (clipId !== undefined) {
    const target = clips.find((c) => c.id === clipId);
    if (!target) {
      return fail(
        `Clipe "${clipId}" não existe na timeline. Candidatos: ${candidatesOf(clips)}. ` +
          'Os ids vêm do timeline_get_clips / ponte_get_context.',
      );
    }
    if (!opts.isVoiceCarrier(target)) {
      return fail(
        `"${shortName(target)}" (${target.id}) NÃO é portador de voz pela régua da casa: o ARQUIVO precisa ser vídeo ou áudio de voz ` +
          '(a mesma fonte de PCM que o ducking lê); trilha music_* e SFX sfx_* são poupados. ' +
          'Se ele TEM fala, o arquivo dele precisa estar em memória (aba Mídia).',
      );
    }
    const targets = [target];
    const all = clips.filter((c) => opts.isVoiceCarrier(c));
    if (all.length > targets.length) {
      notes.push(
        `os outros ${all.length - targets.length} portador(es) de voz da timeline ficaram FORA por escopo (sem clip_id a tool paga todos)`,
      );
    }
    return {
      ok: true,
      kind: 'clip',
      targets,
      sources: scopeSources(targets),
      timelineSec: scopeTimelineSeconds(targets),
      notes,
    };
  }

  if (hasTrack) {
    const track = Number(opts.trackIndex);
    const onTrack = clips.filter((c) => Number(c.trackIndex) === track);
    const targets = onTrack.filter((c) => opts.isVoiceCarrier(c));
    if (!targets.length) {
      const all = clips.filter((c) => opts.isVoiceCarrier(c));
      if (!all.length) {
        return fail(
          'Nenhum clipe com voz pra normalizar — a régua: clipes cujo ARQUIVO é vídeo ou áudio de voz ' +
            '(a mesma fonte de PCM que o ducking lê), poupando trilha/SFX (music_*/sfx_*). ' +
            'Se o clipe veio da aba Mídia, o arquivo dele precisa estar em memória.',
        );
      }
      const tracks = [...new Set(all.map((c) => Number(c.trackIndex)))].sort((a, b) => a - b);
      const nomes = all.slice(0, MAX_CANDIDATES).map((c) => `"${shortName(c)}" (faixa ${Number(c.trackIndex)})`).join(' · ');
      return fail(
        `A faixa ${track} não tem portador de voz (${onTrack.length} clipe(s) nela, nenhum com PCM de voz). ` +
          `Os portadores estão nas faixas ${tracks.join(', ')}: ${nomes}. ` +
          'Sem track_index a tool mede todos; com clip_id mede um.',
      );
    }
    return {
      ok: true,
      kind: 'track',
      targets,
      sources: scopeSources(targets),
      timelineSec: scopeTimelineSeconds(targets),
      notes,
      trackIndex: track,
    };
  }

  const targets = clips.filter((c) => opts.isVoiceCarrier(c));
  if (!targets.length) {
    return fail(
      'Nenhum clipe com voz pra normalizar — a régua: clipes cujo ARQUIVO é vídeo ou áudio de voz ' +
        '(a mesma fonte de PCM que o ducking lê), poupando trilha/SFX (music_*/sfx_*). ' +
        'Se o clipe veio da aba Mídia, o arquivo dele precisa estar em memória.',
    );
  }
  return {
    ok: true,
    kind: 'timeline',
    targets,
    sources: scopeSources(targets),
    timelineSec: scopeTimelineSeconds(targets),
    notes,
  };
}

/** A frase do escopo — o que foi medido e por quê. */
export function describeLoudnessScope(plan: LoudnessScopePlan): string {
  if (!plan.ok) return plan.refusal ?? 'Escopo inválido.';
  const onde =
    plan.kind === 'clip'
      ? `só o clipe "${shortName(plan.targets[0])}"`
      : plan.kind === 'track'
        ? `a faixa ${plan.trackIndex}`
        : 'a timeline inteira';
  return (
    `ESCOPO: ${onde} — ${plan.targets.length} clipe(s) de voz em ${plan.sources.length} arquivo(s)-fonte, ` +
    `${formatAudioSeconds(plan.timelineSec)} de timeline. Cada fonte é decodificada INTEIRA uma vez ` +
    '(o PCM paga o arquivo, não só o trecho).'
  );
}

/** O aviso de preço — só quando o escopo é a timeline inteira e há mais de um
 *  clipe: é exatamente o caso do campo (5 min sem saber por quê). */
export function loudnessCostWarning(plan: LoudnessScopePlan): string | null {
  if (!plan.ok || plan.kind !== 'timeline' || plan.targets.length <= 1) return null;
  return (
    `CUSTO: sem clip_id/track_index a tool paga a timeline inteira (${plan.sources.length} fonte(s) para decodificar) — ` +
    'em projeto longo isto leva MINUTOS (5 min no campo). Para pagar só um clipe, passe clip_id; para uma faixa, track_index.'
  );
}

export interface LoudnessMeasuredCost {
  /** Soma REAL dos PCMs decodificados (só fontes únicas). */
  decodedSec: number;
  /** Relógio da medição (decode + LUFS), do primeiro ao último clipe. */
  elapsedMs: number;
  /** Fontes que reaproveitaram o PCM já decodificado nesta chamada. */
  cacheHits: number;
}

/** O preço MEDIDO — o campo pediu números, não adjetivos. */
export function describeMeasuredCost(cost: LoudnessMeasuredCost): string {
  const ms = Math.max(0, Number(cost.elapsedMs) || 0);
  const relogio = ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms >= 10_000 ? 0 : 1)} s`;
  const cache = cost.cacheHits > 0 ? ` · ${cost.cacheHits} reúso(s) de PCM já decodificado` : '';
  return `CUSTO MEDIDO: ${formatAudioSeconds(cost.decodedSec)} de PCM em ${relogio} de relógio${cache}.`;
}
