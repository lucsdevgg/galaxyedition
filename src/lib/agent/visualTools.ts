/**
 * GalaxyCut AI — [t34] Lib PURA das tools visuais do agente editor.
 *
 * Efeitos, transições, animações de entrada e presets de legenda aplicados
 * pela IA — tudo DERIVADO VIVO dos catálogos do motor (src/lib/editor/types,
 * read-only): o enum que o LLM vê e o que o render desenha são o MESMO array
 * por construção, no padrão REAL_CODEC_ENUM da t32.
 *
 * A tool escreve nos campos que o Clip REAL tem (emenda t34): `effects`
 * (ClipEffect[]), `transitionIn` (Transition), `animation` (ClipAnimation),
 * `text` (TextProps) + `isCaption` — NENHUM formato paralelo. Quem carrega
 * isso pro render é a ponte t32 (harnessExportBridge.toEditorClip), que a
 * t34 estende; sem o carry a preview não desenharia e a tool seria teatro.
 *
 * Honestidade (EX2): toda entrada impossível devolve um veredito com o
 * motivo verbatim e a direção — lista de ids disponíveis, nomes do catálogo,
 * a regra da junção, os ids reais de preset. Nunca "ok" falso.
 */

import {
  EFFECT_CATALOG,
  TRANSITIONS,
  ANIMATIONS_IN,
  CAPTION_PRESETS,
  defaultTextProps,
  type EffectMeta,
  type ClipEffect,
  type Transition,
  type TransitionType,
  type ClipAnimation,
  type AnimationInType,
  type CaptionPreset,
  type TextProps,
} from '../editor/types';

/* ------------------------------------------------------------------ */
/* Catálogos vivos (derivados, nunca copiados na mão — EX4)           */
/* ------------------------------------------------------------------ */

export const EFFECT_IDS: string[] = EFFECT_CATALOG.map((e) => e.type);
export const TRANSITION_IDS: string[] = TRANSITIONS.map((t) => t.type);
export const ANIMATION_IN_IDS: string[] = ANIMATIONS_IN.map((a) => a.type);
export const CAPTION_PRESET_IDS: string[] = CAPTION_PRESETS.map((p) => p.id);

/** Nome legível (pro honest-fail citar do jeito que o catálogo da UI cita). */
export function effectDisplayName(type: string): string {
  return EFFECT_CATALOG.find((e) => e.type === type)?.name ?? type;
}

/* ------------------------------------------------------------------ */
/* Tipo de trabalho: o clipe LITE do executor (campo aberto)          */
/* ------------------------------------------------------------------ */

export interface VisualClip {
  id: string;
  name: string;
  trackIndex: number;
  startSec: number;
  durationSec: number;
  speed?: number;
  zoomPct?: number;
  tsxCode?: string;
  notes?: string;
  mediaUrl?: string;
  [k: string]: any;
}

export type VisualVerdict =
  | { ok: true; clips: VisualClip[]; summary: string }
  | { ok: false; summary: string };

/* ------------------------------------------------------------------ */
/* Efeito visual contínuo (visual_apply_effect)                       */
/* ------------------------------------------------------------------ */

const INTENSITY_MIN = 0;
const INTENSITY_MAX = 2;
const SPEED_MIN = 0.1;
const SPEED_MAX = 3;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function num(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function applyClipEffect(
  clips: VisualClip[],
  params: Record<string, any>,
): VisualVerdict {
  const id = String(params.clip_id ?? '');
  const idx = clips.findIndex((c) => c.id === id);
  if (idx < 0) {
    const disponiveis = clips.map((c) => c.id).join(', ') || '(timeline vazia)';
    return {
      ok: false,
      summary: `Clipe "${id}" não existe. Ids reais na timeline: ${disponiveis}.`,
    };
  }

  const effectName = String(params.effect ?? params.effect_type ?? '');
  const meta: EffectMeta | undefined = EFFECT_CATALOG.find((e) => e.type === effectName);
  if (!meta) {
    return {
      ok: false,
      summary:
        `Efeito "${effectName}" fora do catálogo. Os ${EFFECT_CATALOG.length} reais: ` +
        EFFECT_IDS.join(', ') +
        '.',
    };
  }

  const clip = clips[idx];
  const clipDur = num(clip.durationSec, 0);

  // intensity/speed dentro do range que o ClipEffect documenta (types.ts:232-233)
  const intensity = clamp(num(params.intensity, meta.defaultIntensity), INTENSITY_MIN, INTENSITY_MAX);
  const speed = clamp(num(params.speed, 1), SPEED_MIN, SPEED_MAX);

  // janela temporal relativa ao clipe — duration undefined = clipe inteiro
  let start = Math.max(0, num(params.start, 0));
  if (clipDur > 0 && start > clipDur) start = Math.max(0, clipDur - 0.1);
  let duration: number | undefined = params.duration != null ? num(params.duration, 0) : undefined;
  if (duration != null && clipDur > 0) {
    duration = clamp(duration, 0.1, Math.max(0.1, clipDur - start));
  }

  const effect: ClipEffect = {
    id: `fx_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`,
    type: meta.type,
    enabled: true,
    intensity,
    ...(speed !== 1 ? { speed } : {}),
    ...(start > 0 ? { start } : {}),
    ...(duration != null ? { duration } : {}),
  };

  const existing: ClipEffect[] = Array.isArray(clip.effects) ? clip.effects.filter((e) => e && e.type) : [];
  const next = [...clips];
  next[idx] = { ...clip, effects: [...existing, effect] };

  const janela = duration != null ? `janela ${start.toFixed(2)}s+${duration.toFixed(2)}s` : 'clipe inteiro';
  const advisory =
    existing.length >= 2
      ? ` ATENÇÃO: o clipe já tem ${existing.length + 1} efeitos — a skill manda 1-2 por clipe (efeito serve à narrativa, não à ostentação); considere remover um antes de exportar.`
      : '';

  return {
    ok: true,
    clips: next,
    summary: `Efeito "${meta.name}" (${meta.category}) aplicado ao clipe "${clip.name ?? clip.id}" — intensity ${intensity}, ${janela}.${advisory}`,
  };
}

/* ------------------------------------------------------------------ */
/* Transição de junção + animação de entrada (timeline_apply_transition)
 * Uma tool só com kind, na sugestão literal da emenda — o LLM escolhe. */
/* ------------------------------------------------------------------ */

const TRANSITION_DURATION_DEFAULT = 0.5;
const TRANSITION_DURATION_MAX_RATIO = 0.5; // metade do clipe: a transição desenhou, o resto do clipe fica intacto

export function applyTimelineTransition(
  clips: VisualClip[],
  params: Record<string, any>,
): VisualVerdict {
  const id = String(params.clip_id ?? '');
  const idx = clips.findIndex((c) => c.id === id);
  if (idx < 0) {
    const disponiveis = clips.map((c) => c.id).join(', ') || '(timeline vazia)';
    return {
      ok: false,
      summary: `Clipe "${id}" não existe. Ids reais na timeline: ${disponiveis}.`,
    };
  }

  const clip = clips[idx];
  const kind = String(params.kind ?? 'transition');

  /* ---- animação de entrada: ClipAnimation.inType (emenda t34) ---- */
  if (kind === 'entrance_animation') {
    const animName = String(params.animation ?? params.animation_type ?? '');
    const anim = ANIMATIONS_IN.find((a) => a.type === animName && a.type !== 'none');
    if (!anim) {
      return {
        ok: false,
        summary:
          `Animação de entrada "${animName}" fora do catálogo. As ${ANIMATIONS_IN.length - 1} reais: ` +
          ANIMATION_IN_IDS.filter((a) => a !== 'none').join(', ') +
          '.',
      };
    }
    const inDuration = clamp(num(params.duration, 0.5), 0.1, 3);
    const base: ClipAnimation = clip.animation ?? {};
    const next = [...clips];
    next[idx] = { ...clip, animation: { ...base, inType: anim.type as AnimationInType, inDuration } };
    return {
      ok: true,
      clips: next,
      summary: `Animação de entrada "${anim.label}" (${inDuration.toFixed(2)}s) aplicada ao clipe "${clip.name ?? clip.id}".`,
    };
  }

  /* ---- transição de junção: Transition no campo transitionIn ---- */
  if (kind !== 'transition') {
    return {
      ok: false,
      summary: `kind "${kind}" não existe. Use kind="transition" (junção com o clipe anterior) ou kind="entrance_animation" (entrada do clipe).`,
    };
  }

  const transName = String(params.transition ?? params.transition_type ?? '');
  const trans = TRANSITIONS.find((t) => t.type === transName && t.type !== 'none');
  if (!trans) {
    return {
      ok: false,
      summary:
        `Transição "${transName}" fora do catálogo. As ${TRANSITIONS.length - 1} reais: ` +
        TRANSITION_IDS.filter((t) => t !== 'none').join(', ') +
        '.',
    };
  }

  // EX2: transição vive na JUNÇÃO — sem clipe anterior na mesma trilha, não há com
  // o que cruzar. O render (activeTransition + prevClip, render.ts:100) desenha o
  // par; clipe único não tem par.
  const track = num(clip.trackIndex, 0);
  const hasPrev = clips.some(
    (c) =>
      c.id !== clip.id &&
      num(c.trackIndex, 0) === track &&
      num(c.startSec, 0) + num(c.durationSec, 0) <= num(clip.startSec, 0) + 0.001 &&
      num(c.startSec, 0) + num(c.durationSec, 0) >= num(clip.startSec, 0) - 0.001,
  );
  if (!hasPrev) {
    return {
      ok: false,
      summary:
        `Transição de junção exige um clipe anterior encostado na mesma trilha — o clipe "${clip.name ?? clip.id}" é o primeiro/único da trilha ${track + 1}. ` +
        'Alternativas honestas: kind="entrance_animation" para animar a entrada dele, ou aplique a transição no clipe seguinte.',
    };
  }

  const clipDur = num(clip.durationSec, 0);
  const maxDur = Math.max(0.1, clipDur * TRANSITION_DURATION_MAX_RATIO);
  const duration = clamp(num(params.duration, TRANSITION_DURATION_DEFAULT), 0.1, maxDur);

  const tr: Transition = { type: trans.type as TransitionType, duration };
  const next = [...clips];
  next[idx] = { ...clip, transitionIn: tr };
  return {
    ok: true,
    clips: next,
    summary: `Transição "${trans.label}" (${duration.toFixed(2)}s) aplicada na entrada do clipe "${clip.name ?? clip.id}" — desenhada na junção com o clipe anterior da trilha ${track + 1}.`,
  };
}

/* ------------------------------------------------------------------ */
/* Preset de legenda (subtitle_apply_preset REAL)                     */
/* ------------------------------------------------------------------ */

/** Trilha de legendas do harness (T1 — TRACK_NAMES da ponte t32). */
export const CAPTION_TRACK_INDEX = 2;

export interface CaptionSegment {
  text: string;
  start: number;
  end: number;
}

/* ------------------------------------------------------------------ */
/* [t46] Posição vertical da legenda — o pedido real do usuário: "legendas  */
/* secas ACIMA DA CABEÇA do personagem". O editor tem UMA posição global   */
/* (captionPos, padrão y 0.62 = rodapé); agora o pedido da IA pode travar   */
/* a posição NA CLIPE (posLock) — mesma semântica do Clip.posLock que o     */
/* render já respeita (effectiveCaptionPos). Fração é do TOPO do frame     */
/* (intuitiva pra IA e humano); a conversão pra convenção do editor         */
/* (y: -1=topo, 0=centro, 0.62=padrão) vive SÓ aqui.                        */
/* ------------------------------------------------------------------ */

export const CAPTION_POSITION_PRESETS: Record<string, number> = {
  top: 0.18, // acima da cabeça (rosto centro-superior em Shorts 9:16)
  acima: 0.18,
  above_head: 0.18,
  center: 0.5,
  meio: 0.5,
  middle: 0.5,
  bottom: 0.81, // ≈ o padrão global do editor (y 0.62)
  baixo: 0.81,
  embaixo: 0.81,
};

/** Resolve o param position → {fracTop, yEditor} ou null (não especificado).
 *  Inválido devolve 'invalid' pra o caller recusar ensinando (EX2). */
export function resolveCaptionPosition(
  position: unknown
): { fracTop: number; yEditor: number; label: string } | 'invalid' | null {
  if (position === undefined || position === null || position === '') return null;
  let fracTop: number | null = null;
  let label = '';
  if (typeof position === 'number' && Number.isFinite(position)) {
    fracTop = position;
    label = `${(position * 100).toFixed(0)}% do topo`;
  } else if (typeof position === 'string') {
    const key = position.trim().toLowerCase();
    if (key in CAPTION_POSITION_PRESETS) {
      fracTop = CAPTION_POSITION_PRESETS[key];
      label = key;
    } else if (/^[0-9.]+$/.test(key)) {
      fracTop = Number(key);
      label = `${key} do topo`;
    }
  }
  if (fracTop === null) return 'invalid';
  if (fracTop < 0.02 || fracTop > 0.98) return 'invalid'; // margem: legenda inteira visível
  // fração do TOPO → convenção do editor (drawTextLayer: cy = H/2 + y*H/2)
  return { fracTop, yEditor: (fracTop - 0.5) * 2, label };
}

/** Aplica a posição resolvida num clipe de legenda (mutação local do objeto). */
function applyCaptionPosition(
  clip: VisualClip,
  pos: { fracTop: number; yEditor: number; label: string } | null
): void {
  if (pos === null) return;
  clip.x = 0;
  clip.y = pos.yEditor;
  clip.posLock = true;
}

export function buildCaptionTextProps(
  preset: CaptionPreset,
  overrides?: Record<string, any>,
): TextProps {
  const base = defaultTextProps();
  const props: TextProps = { ...base, ...preset.props };
  if (overrides && typeof overrides === 'object') {
    for (const [k, v] of Object.entries(overrides)) {
      if (v !== undefined && v !== null && k in props) {
        (props as Record<string, any>)[k] = v;
      }
    }
  }
  return props;
}

export function applyCaptionPreset(
  clips: VisualClip[],
  params: Record<string, any>,
): VisualVerdict {
  const presetId = String(params.preset_id ?? '');

  // 'none' = pedido legítimo de desligar (o registry sempre prometeu isso):
  // remove os clipes de legenda da T1. Sem clipes de legenda, responde honesto.
  if (presetId === 'none') {
    const antes = clips.filter((c) => num(c.trackIndex, 0) === CAPTION_TRACK_INDEX && c.text).length;
    if (antes === 0) {
      return { ok: false, summary: 'Não há clipes de legenda na timeline para remover (trilha T1 vazia).' };
    }
    const next = clips.filter((c) => !(num(c.trackIndex, 0) === CAPTION_TRACK_INDEX && c.text));
    return {
      ok: true,
      clips: next,
      summary: `${antes} clipes de legenda removidos da trilha T1 — legendas desligadas.`,
    };
  }

  const preset = CAPTION_PRESETS.find((p) => p.id === presetId);
  if (!preset) {
    return {
      ok: false,
      summary:
        `Preset de legenda "${presetId}" fora do catálogo. Os ${CAPTION_PRESETS.length} reais: ` +
        CAPTION_PRESET_IDS.join(', ') +
        ' (ou "none" para desligar).',
    };
  }

  // [t46] posição vertical — 'top' = acima da cabeça (pedido real do teste
  // de campo). Inválida = recusa honesta que ensina os valores (EX2).
  const pos = resolveCaptionPosition(params.position);
  if (pos === 'invalid') {
    return {
      ok: false,
      summary:
        `position "${String(params.position)}" não é uma posição válida. Use 'top' (acima da cabeça), 'center', 'bottom', ou uma fração 0.02–0.98 do TOPO do frame (ex: 0.18).`,
    };
  }

  const textProps = buildCaptionTextProps(preset, params.custom_style_rules);

  // segments [{text,start,end}] = criação: word-sync/sub-agente entregam os
  // tempos, a tool queima o estilo VISUAL como clipes de legenda REAIS na T1.
  const rawSegs = Array.isArray(params.segments) ? params.segments : null;
  if (rawSegs && rawSegs.length > 0) {
    const segs: CaptionSegment[] = rawSegs
      .map((s: any) => ({
        text: String((s && (s.text ?? s.content)) ?? '').trim(),
        start: num(s?.start, NaN),
        end: num(s?.end, NaN),
      }))
      .filter((s: CaptionSegment) => s.text && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start);
    if (segs.length === 0) {
      return {
        ok: false,
        summary: 'segments presentes, mas nenhum válido: cada item precisa de text não vazio, start e end (end > start).',
      };
    }
    const next = [...clips];
    for (const s of segs) {
      // convenção do editor (SubtitleDialog.applySegments): content é o texto
      // do segmento, uppercased quando o pedido pede (TextProps.uppercase)
      const content = textProps.uppercase ? s.text.toUpperCase() : s.text;
      const clip: VisualClip = {
        id: `cap_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`,
        name: s.text.slice(0, 24),
        trackIndex: CAPTION_TRACK_INDEX,
        startSec: s.start,
        durationSec: Math.max(0.1, s.end - s.start),
        text: { ...textProps, content },
        isCaption: true,
      };
      applyCaptionPosition(clip, pos);
      next.push(clip);
    }
    return {
      ok: true,
      clips: next,
      summary:
        `Preset "${preset.name}" aplicado: ${segs.length} clipes de legenda criados na trilha T1 ` +
        `(${segs[0].start.toFixed(2)}s a ${segs[segs.length - 1].end.toFixed(2)}s)` +
        (pos ? ` — posição ${pos.label} (${Math.round(pos.fracTop * 100)}% do topo, travada por clipe).` : '.'),
    };
  }

  // sem segments: restyla os clipes de legenda que JÁ existem na T1
  const captionIdx = clips
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => num(c.trackIndex, 0) === CAPTION_TRACK_INDEX && c.text)
    .map(({ i }) => i);
  if (captionIdx.length === 0) {
    return {
      ok: false,
      summary:
        'Nenhum clipe de legenda na trilha T1 para estilizar. Passe segments [{text,start,end}] ' +
        '(do subtitle_generate_word_sync + transcrição) para eu criar as legendas com este preset, ' +
        'ou gere as legendas antes de pedir o estilo.',
    };
  }

  const next = [...clips];
  for (const i of captionIdx) {
    // [t34/fix] O RESTYLE PRESERVA O CONTEÚDO: defaultTextProps() carrega
    // o placeholder "Texto do GaláxiaCut" — restilar com ele por cima
    // apagaria a legenda real (bug apanhado na redação do verify C1).
    // Precedência honesta: override explícito de content > conteúdo
    // existente > default do preset. O SubtitleDialog (l.176) faz igual:
    // estilo novo, texto do segmento preservado.
    const prev = next[i];
    const overrideContent =
      params.custom_style_rules && typeof params.custom_style_rules === 'object' &&
      typeof (params.custom_style_rules as Record<string, any>).content === 'string';
    const preserved =
      !overrideContent && typeof prev.text?.content === 'string'
        ? prev.text.content
        : textProps.content;
    const updated: VisualClip = { ...prev, text: { ...textProps, content: preserved }, isCaption: true };
    applyCaptionPosition(updated, pos);
    next[i] = updated;
  }
  return {
    ok: true,
    clips: next,
    summary:
      `Preset "${preset.name}" aplicado a ${captionIdx.length} clipes de legenda existentes na trilha T1` +
      (pos ? ` — posição ${pos.label} (${Math.round(pos.fracTop * 100)}% do topo, travada por clipe).` : '.'),
  };
}
