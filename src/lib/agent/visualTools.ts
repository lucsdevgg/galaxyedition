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
    // [v1.7.11/campo] DELAY da entrada: a animação começa inDelay segundos
    // DEPOIS do início do clipe — a IA deixa de atrasar o CLIPE pra casar a
    // animação com a palavra (o dono sentiu “a logo demorou pra aparecer”).
    const inDelay = clamp(num(params.delay, 0), 0, 10);
    const base: ClipAnimation = clip.animation ?? {};
    const next = [...clips];
    next[idx] = {
      ...clip,
      animation: { ...base, inType: anim.type as AnimationInType, inDuration, inDelay },
    };
    return {
      ok: true,
      clips: next,
      summary:
        `Animação de entrada "${anim.label}" (${inDuration.toFixed(2)}s${inDelay > 0 ? `, delay ${inDelay.toFixed(2)}s` : ''}) aplicada ao clipe "${clip.name ?? clip.id}".` +
        (inDelay > 0 ? ' O clipe entra no tempo dele — a animação espera o delay (nada de atrasar o clipe pra sincronizar).' : ''),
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
  /** [t59] tempos por palavra relativos AO SEGMENTO (o
   * subtitle_generate_word_sync devolve embutido em cada segment). Quando
   * presentes, viajam pro clipe como TextProps.words (KaraokeWord, relativos
   * ao INÍCIO DO CLIPE — o clipe nasce do segmento, mesma origem) e a
   * transcrição PERSISTE na timeline em vez de morrer no turno. */
  words?: { w: string; s: number; e: number }[];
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
    // [t39] stickers de overlay (visual_add_overlay_sticker / retention
    // emojis) NÃO são legendas — desligar legenda não pode apagá-los.
    const isLegend = (c: VisualClip) => num(c.trackIndex, 0) === CAPTION_TRACK_INDEX && c.text && !c.sticker;
    const antes = clips.filter(isLegend).length;
    if (antes === 0) {
      return { ok: false, summary: 'Não há clipes de legenda na timeline para remover (trilha T1 vazia).' };
    }
    const next = clips.filter((c) => !isLegend(c));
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
        // [t59] words embutidos do word-sync passam pela validação igual ao
        // resto: só tokens com tempo finito sobrevivem (nada de meia-word).
        ...(Array.isArray(s?.words)
          ? {
              words: (s.words as any[])
                .map((w: any) => ({ w: String(w?.w ?? ''), s: num(w?.s, NaN), e: num(w?.e, NaN) }))
                .filter((w: { w: string; s: number; e: number }) => w.w && Number.isFinite(w.s) && Number.isFinite(w.e)),
            }
          : {}),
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
      // [t59] KaraokeWord RELATIVO AO CLIPE (convenção TextProps.words do
      // editor — SubtitleDialog l.177 grava igual). O clipe nasce do
      // segment com startSec = s.start, então relativo-ao-segmento ==
      // relativo-ao-clipe; o render (drawTextLayer) e o painel de
      // transcrição leem a MESMA fonte. Sem words no segment: campo
      // ausente, nada muda (highlight segue estimado como antes).
      const segWords =
        Array.isArray(s.words) && s.words.length
          ? s.words.map((w) => ({ w: w.w, s: Math.max(0, w.s), e: Math.max(w.s + 0.12, w.e) }))
          : undefined;
      const clip: VisualClip = {
        id: `cap_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`,
        name: s.text.slice(0, 24),
        trackIndex: CAPTION_TRACK_INDEX,
        startSec: s.start,
        durationSec: Math.max(0.1, s.end - s.start),
        text: { ...textProps, content, ...(segWords ? { words: segWords } : {}) },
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
    .filter(({ c }) => num(c.trackIndex, 0) === CAPTION_TRACK_INDEX && c.text && !c.sticker) // [t39] sticker não é legenda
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

  // [v1.7.11/campo] O RESTYLE NÃO É MAIS CEGO NEM DESTRUTIVO — a sessão do
  // short GTA 6 provou os dois danos: (1) o restyle global APAGAVA o estilo
  // custom do clipe de impacto (o contorno vermelho #EF4444 editado com
  // timeline_update_clip morria no "estilo novo"); (2) a reconstrução do
  // text SEM carregar prev.words MATAVA o karaokê word-sync (perda de dado
  // real). Agora: clipe com styleCustom (flag escrita pelo update_clip ao
  // editar estilo individual) é PULADO e LISTADO (include_styled:true
  // força o restyle em cima — decisão explícita), e as words sobrevivem.
  const forceStyled = params.include_styled === true;
  const styledNames: string[] = [];
  const skipped: number[] = [];
  const styledIdx = new Set(
    captionIdx.filter((i) => (clips[i] as VisualClip & { styleCustom?: boolean }).styleCustom === true),
  );
  const targetIdx = forceStyled ? captionIdx : captionIdx.filter((i) => !styledIdx.has(i));
  if (targetIdx.length === 0) {
    return {
      ok: true,
      clips,
      summary:
        `Nada restilado: TODOS os ${captionIdx.length} clipes de legenda têm estilo custom editado individualmente ` +
        `(poupados de propósito — o restyle global apagaria o trabalho fino). ` +
        `Reenvie com include_styled:true para restilar por cima de tudo.`,
    };
  }

  const next = [...clips];
  for (const i of targetIdx) {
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
    // [v1.7.11/campo] as WORDS do karaokê sobrevivem ao restyle (o campo
    // perdeu o word-sync num restyle global — perda de dado silenciosa).
    const updated: VisualClip = {
      ...prev,
      text: {
        ...textProps,
        content: preserved,
        ...(prev.text?.words ? { words: prev.text.words } : {}),
      },
      isCaption: true,
    };
    applyCaptionPosition(updated, pos);
    next[i] = updated;
  }
  for (const i of captionIdx) {
    if (styledIdx.has(i) && forceStyled !== true) {
      skipped.push(i);
      styledNames.push(String(clips[i].name ?? clips[i].id));
    }
  }
  return {
    ok: true,
    clips: next,
    summary:
      `Preset "${preset.name}" aplicado a ${targetIdx.length} clipes de legenda existentes na trilha T1` +
      (pos ? ` — posição ${pos.label} (${Math.round(pos.fracTop * 100)}% do topo, travada por clipe).` : '.') +
      (skipped.length > 0
        ? ` ${skipped.length} clipe(s) com estilo custom POUPADO(S) (${styledNames.slice(0, 4).join(', ')}${styledNames.length > 4 ? '…' : ''}) — o karaokê (words) foi preservado em todos. Reenvie com include_styled:true pra restilar tudo.`
        : ' O karaokê (words) foi preservado em todos.'),
  };
}

/* ================================================================== */
/* [t39/C1] COLOR GRADING 5/5 REAL + .cube LUT                         */
/*                                                                    */
/* Os 5 presets prometidos no registry viram transformações de cor     */
/* REAIS escritas nos campos que o Clip do motor JÁ TEM e o render JÁ  */
/* compõe (brightness/contrast/saturation/hue/sepia/grayscale →        */
/* buildEvaluatedFilter → ctx.filter — preview≡export pela mesma via  */
/* do punch-in/efeitos). Zero pipeline novo, zero formato paralelo.    */
/*                                                                    */
/* .cube: parser LUT_3D honesto (SIZE + TABLE), intensidade            */
/* interpolada, parse-erro = honest-fail com direção — nunca finge.    */
/* A tabela parseada viaja no clipe (lut) e o render a aplica por      */
/* pixel (render.ts, caminho aditivo guardado).                        */
/* ================================================================== */

export interface GradeTransform {
  brightness?: number; // 1 = neutro
  contrast?: number;
  saturation?: number;
  hue?: number; // graus
  sepia?: number; // 0..1
  grayscale?: number; // 0..1
}

export interface GradePreset {
  id: string;
  label: string;
  transform: GradeTransform;
  note: string;
}

/** Os 5 presets do registry (enum ↔ realidade, padrão REAL_CODEC_ENUM). */
export const GRADE_PRESETS: GradePreset[] = [
  {
    id: 'teal_orange',
    label: 'Teal & Orange',
    transform: { brightness: 1.02, contrast: 1.08, saturation: 1.35, hue: -12, sepia: 0.18 },
    note: 'sombras frias / pele quente (look blockbuster)',
  },
  {
    id: 'cyberpunk',
    label: 'Cyberpunk Neon',
    transform: { brightness: 0.95, contrast: 1.2, saturation: 1.8, hue: -35 },
    note: 'frio elétrico, alto contraste (tech/noite)',
  },
  {
    id: 'warm_cinema',
    label: 'Cinema Quente',
    transform: { brightness: 1.04, contrast: 1.06, saturation: 1.12, sepia: 0.28, hue: 6 },
    note: 'dourado nostálgico (vlog/palestra)',
  },
  {
    id: 'clean_punch',
    label: 'Clean Punch',
    transform: { brightness: 1.06, contrast: 1.22, saturation: 1.28 },
    note: 'claro e socado (tela/UX/tutorials)',
  },
  {
    id: 'black_white_high_contrast',
    label: 'P&B Alto Contraste',
    transform: { grayscale: 1, contrast: 1.35, brightness: 1.02 },
    note: 'preto-e-branco dramático (documentário)',
  },
];

export const GRADE_PRESET_IDS: string[] = GRADE_PRESETS.map((g) => g.id);

const GRADE_INTENSITY_DEFAULT = 0.8;

/** Interpola a transformação pela intensidade: 0 = neutro, 0.8 = look
 *  desenhado, até 2 = exagerado. Multiplicativos lerp em torno de 1;
 *  0..1 e graus escalam direto. */
export function scaleGradeTransform(t: GradeTransform, intensity: number): Required<GradeTransform> {
  const s = clamp(num(intensity, GRADE_INTENSITY_DEFAULT), 0, 2) / GRADE_INTENSITY_DEFAULT;
  const mult = (v?: number) => 1 + ((v ?? 1) - 1) * s;
  const zeroOne = (v?: number) => (v ?? 0) * s;
  return {
    brightness: mult(t.brightness),
    contrast: mult(t.contrast),
    saturation: mult(t.saturation),
    hue: (t.hue ?? 0) * s,
    sepia: zeroOne(t.sepia),
    grayscale: zeroOne(t.grayscale),
  };
}

/* ---------------- .cube LUT (parser honesto) ---------------- */

export interface ParsedCubeLut {
  size: number; // N de LUT_3D_SIZE (tabela N³ entradas)
  table: number[]; // N³ × 3, ordem red-first (convenção Adobe .cube)
  domainMin: [number, number, number];
  domainMax: [number, number, number];
}

/** Parser .cube honesto: LUT_3D_SIZE + DOMAIN_* + tabela N³×3.
 *  Qualquer desvio (sem SIZE, size<2, tabela incompleta, valor não
 *  numérico) vira Error COM DIREÇÃO — o caller devolve honest-fail. */
export function parseCubeLut(text: string): ParsedCubeLut {
  let size = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const table: number[] = [];
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('TITLE')) continue;
    if (line.startsWith('LUT_3D_SIZE')) {
      const n = Number(line.split(/\s+/)[1]);
      if (!Number.isInteger(n) || n < 2 || n > 129) {
        throw new Error(`LUT_3D_SIZE inválido ("${line}") — use N entre 2 e 129 (linhas da tabela = N³).`);
      }
      size = n;
      continue;
    }
    if (line.startsWith('LUT_1D_SIZE')) {
      throw new Error('Isto é uma LUT 1D — a tool aplica LUT_3D (.cube com LUT_3D_SIZE).');
    }
    if (line.startsWith('DOMAIN_MIN')) {
      domainMin = line.split(/\s+/).slice(1, 4).map(Number) as [number, number, number];
      continue;
    }
    if (line.startsWith('DOMAIN_MAX')) {
      domainMax = line.split(/\s+/).slice(1, 4).map(Number) as [number, number, number];
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length === 3) {
      const rgb = parts.map(Number);
      if (rgb.some((v) => !Number.isFinite(v))) {
        throw new Error(`Linha da tabela não numérica ("${line.slice(0, 40)}") — o .cube precisa de N³ linhas com R G B.`);
      }
      table.push(rgb[0], rgb[1], rgb[2]);
    }
  }
  if (size === 0) {
    throw new Error('O arquivo não declara LUT_3D_SIZE — o formato .cube suportado é LUT 3D (Adobe/Resolve).');
  }
  const expected = size * size * size * 3;
  if (table.length !== expected) {
    throw new Error(`Tabela incompleta: ${table.length / 3} entradas de ${size * size * size} (N³ de LUT_3D_SIZE).`);
  }
  return { size, table, domainMin, domainMax };
}

/** Aplica a LUT 3D por pixel (trilinear) com mistura por intensidade.
 *  rgba in/out = mesma forma (Uint8ClampedArray do getImageData ou
 *  equivalente) — puro, provável em Node. intensity 1 = LUT cheia. */
export function applyLutToRgba(rgba: Uint8ClampedArray | number[], lut: ParsedCubeLut, intensity: number): void {
  const mix = clamp(intensity, 0, 1);
  if (mix <= 0) return;
  const { size, table } = lut;
  const max = size - 1;
  const n = rgba.length;
  for (let i = 0; i < n; i += 4) {
    const r = rgba[i] / 255,
      g = rgba[i + 1] / 255,
      b = rgba[i + 2] / 255;
    const fx = r * max,
      fy = g * max,
      fz = b * max;
    const x0 = Math.min(max, Math.floor(fx)),
      y0 = Math.min(max, Math.floor(fy)),
      z0 = Math.min(max, Math.floor(fz));
    const x1 = Math.min(max, x0 + 1),
      y1 = Math.min(max, y0 + 1),
      z1 = Math.min(max, z0 + 1);
    const dx = fx - x0,
      dy = fy - y0,
      dz = fz - z0;
    const at = (x: number, y: number, z: number, c: number) =>
      table[((z * size + y) * size + x) * 3 + c];
    for (let c = 0; c < 3; c++) {
      const c00 = at(x0, y0, z0, c) * (1 - dx) + at(x1, y0, z0, c) * dx;
      const c01 = at(x0, y1, z0, c) * (1 - dx) + at(x1, y1, z0, c) * dx;
      const c10 = at(x0, y0, z1, c) * (1 - dx) + at(x1, y0, z1, c) * dx;
      const c11 = at(x0, y1, z1, c) * (1 - dx) + at(x1, y1, z1, c) * dx;
      const c0 = c00 * (1 - dy) + c01 * dy;
      const c1 = c10 * (1 - dy) + c11 * dy;
      const mapped = c0 * (1 - dz) + c1 * dz;
      const orig = rgba[i + c];
      rgba[i + c] = Math.round(orig + (mapped * 255 - orig) * mix);
    }
  }
}

/* ---------------- tool: visual_apply_color_grading ---------------- */

const isGradeableClip = (c: VisualClip) =>
  !c.text && !c.tsxCode && (num(c.trackIndex, 0) === 0 || num(c.trackIndex, 0) === 1);

function gradeClip(clip: VisualClip, fields: Required<GradeTransform>, lut: ParsedCubeLut | null, intensity: number, presetId: string): VisualClip {
  return {
    ...clip,
    brightness: fields.brightness,
    contrast: fields.contrast,
    saturation: fields.saturation,
    hue: fields.hue,
    sepia: fields.sepia,
    grayscale: fields.grayscale,
    colorGrade: { preset: presetId, intensity },
    ...(lut ? { lut } : {}),
  };
}

export function applyColorGrading(clips: VisualClip[], params: Record<string, any>): VisualVerdict {
  const presetId = String(params.preset ?? params.preset_id ?? '').trim();
  const intensity = num(params.intensity, GRADE_INTENSITY_DEFAULT);

  // LUT .cube: conteúdo INLINE é o caminho honesto do harness — caminho de
  // arquivo local não é legível aqui (leitura de fs é do app desktop).
  const lutText = typeof params.lut_content === 'string' ? params.lut_content : null;
  const lutPath = typeof params.lut_path === 'string' && params.lut_path.trim() ? params.lut_path : null;
  let lut: ParsedCubeLut | null = null;

  // alvo: clip_id único, ou TODOS os clipes visuais de V1/V2
  const id = params.clip_id != null ? String(params.clip_id) : null;
  let targets: number[] = [];
  if (id) {
    const idx = clips.findIndex((c) => c.id === id);
    if (idx < 0 || !isGradeableClip(clips[idx])) {
      const vis = clips.filter(isGradeableClip).map((c) => c.id).join(', ') || '(nenhum clipe visual)';
      return {
        ok: false,
        summary: `Clipe "${id}" não existe ou não é um clipe visual (legenda/código não recebe grading). Ids reais: ${vis}. Ou omita clip_id para aplicar o look a TODOS os clipes de vídeo/imagen.`,
      };
    }
    targets = [idx];
  } else {
    targets = clips.map((c, i) => (isGradeableClip(c) ? i : -1)).filter((i) => i >= 0);
    if (targets.length === 0) {
      return {
        ok: false,
        summary: 'Nenhum clipe de vídeo/imagen na timeline para receber grading — importe mídia primeiro (V1/V2).',
      };
    }
  }

  // 'none' = pedido legítimo de REMOVER o grading (neutraliza os campos reais)
  if (presetId === 'none') {
    const next = [...clips];
    for (const i of targets) {
      const prev = next[i] as Record<string, any>;
      const cleaned: Record<string, any> = {
        ...prev,
        brightness: 1, contrast: 1, saturation: 1, hue: 0, sepia: 0, grayscale: 0,
      };
      delete cleaned.lut;
      delete cleaned.colorGrade;
      next[i] = cleaned as unknown as VisualClip;
    }
    return { ok: true, clips: next, summary: `Grading removido de ${targets.length} clipe(s) — cor neutra.` };
  }

  if (lutPath && !lutText) {
    return {
      ok: false,
      summary:
        `Não consigo ler arquivos locais neste ambiente (lut_path "${lutPath.slice(0, 40)}…"). ` +
        'Cole o CONTEÚDO do .cube no parâmetro lut_content — o parser real (LUT_3D_SIZE + tabela) faz o resto — ou use um dos 5 presets.',
    };
  }
  if (lutText) {
    try {
      lut = parseCubeLut(lutText);
    } catch (e: any) {
      return {
        ok: false,
        summary: `.cube inválido: ${String(e?.message || e)} — confira o arquivo e cole o texto completo em lut_content.`,
      };
    }
  }

  const preset = GRADE_PRESETS.find((p) => p.id === presetId);
  if (!preset && !lut) {
    return {
      ok: false,
      summary:
        `Preset "${presetId}" fora do catálogo. Os ${GRADE_PRESETS.length} reais: ${GRADE_PRESET_IDS.join(', ')} — ` +
        `ou 'none' para remover o grading, ou lut_content com um .cube 3D completo.`,
    };
  }

  const fields = preset ? scaleGradeTransform(preset.transform, intensity) : { brightness: 1, contrast: 1, saturation: 1, hue: 0, sepia: 0, grayscale: 0 };
  const label = preset ? preset.label : 'LUT .cube (arquivo próprio)';
  const next = [...clips];
  for (const i of targets) next[i] = gradeClip(next[i], fields, lut, intensity, preset ? preset.id : 'lut');

  const quantos = targets.length;
  return {
    ok: true,
    clips: next,
    summary:
      `Color grading "${label}" aplicado a ${quantos} clipe(s)${preset ? ` (${preset.note})` : ''} — ` +
      `transformação REAL nos campos de cor do clipe, desenhada no preview e no export (intensity ${intensity}).` +
      (lut ? ` LUT ${lut.size}³ aplicada por pixel no render.` : ''),
  };
}

/* ================================================================== */
/* [t39/C2] STICKER emoji→PNG + RETENTION EMOJIS                       */
/*                                                                    */
/* O sticker é um clipe OVERLAY de texto na T1 (drawTextLayer já       */
/* desenha glyphs de emoji — zero engine novo) com posição travada     */
/* (posLock, a mesma convenção t46 das legendas). O PNG via canvas 2D  */
/* (fonte INJETÁVEL, padrão t38) é a prévia viva que viaja no data da   */
/* tool; sem canvas (harness Node) o clipe segue real — quem desenha é */
/* o render do app. Stickers são MARCADOS (sticker:true) e sobrevivem  */
/* ao 'none' das legendas — desligar legenda não apaga sticker.         */
/* ================================================================== */

export const STICKER_CATALOG: Record<string, string> = {
  fire: '🔥', fogo: '🔥',
  rocket: '🚀', foguete: '🚀',
  money: '💰', dinheiro: '💰',
  heart: '❤️', coracao: '❤️',
  laughing: '😂', risada: '😂',
  star: '⭐', estrela: '⭐',
  mind_blown: '🤯', explosao_mental: '🤯',
  hundred: '💯', cem: '💯',
  clap: '👏', palmas: '👏',
  party: '🎉', festa: '🎉',
  eyes: '👀', olhos: '👀',
  check: '✅', certo: '✅',
  arrow_up: '📈', subindo: '📈',
  warning: '⚠️', atencao: '⚠️',
};

export const STICKER_NAMES: string[] = Object.keys(STICKER_CATALOG);

/** Position do registry (center/bottom_right/top_left/free) → x/y do
 *  editor (-1..1, convenção do drawTextLayer). */
export const STICKER_POSITIONS: Record<string, { x: number; y: number }> = {
  center: { x: 0, y: 0 },
  bottom_right: { x: 0.62, y: 0.52 },
  top_left: { x: -0.62, y: -0.52 },
};

export interface StickerRenderResult {
  dataUrl: string;
  w: number;
  h: number;
  glyph: string;
}

/** Desenha o glyph num canvas 2D (FONTE INJETÁVEL — renderer passa
 *  document.createElement, prova passa canvas falso) e devolve PNG
 *  dataURL. Sem makeCanvas → null honesto (o caller não inventa). */
export function renderStickerDataUrl(
  glyph: string,
  opts: { size?: number } = {},
  makeCanvas?: (w: number, h: number) => { ctx: CanvasRenderingContext2D; canvas: { toDataURL: () => string } } | null,
): StickerRenderResult | null {
  if (!makeCanvas) return null;
  const sizePx = clamp(num(opts.size, 256), 64, 1024);
  try {
    const made = makeCanvas(sizePx, sizePx);
    if (!made) return null;
    const ctx = made.ctx;
    ctx.clearRect(0, 0, sizePx, sizePx);
    ctx.font = `${Math.round(sizePx * 0.72)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, sizePx / 2, sizePx / 2);
    return { dataUrl: made.canvas.toDataURL(), w: sizePx, h: sizePx, glyph };
  } catch {
    return null; // canvas falhou (headless sem fonte emoji, etc.) — honesto
  }
}

export interface StickerClip extends VisualClip {
  sticker: true;
}

export function stickerId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** tool: visual_add_overlay_sticker — emoji REAL na T1, posicionado. */
export function addOverlaySticker(
  clips: VisualClip[],
  params: Record<string, any>,
  makeCanvas?: Parameters<typeof renderStickerDataUrl>[2],
): VisualVerdict {
  const rawName = String(params.sticker_name ?? params.emoji ?? '').trim();
  if (!rawName) {
    return {
      ok: false,
      summary: 'Informe sticker_name — um dos nomes reais do catálogo ou o próprio emoji (ex.: "fire" ou "🔥").',
    };
  }
  const glyph = STICKER_CATALOG[rawName.toLowerCase()] ?? (/^\p{Extended_Pictographic}{1,2}(\uFE0F)?$/u.test(rawName) ? rawName : null);
  if (!glyph) {
    return {
      ok: false,
      summary:
        `Sticker "${rawName}" não existe. Nomes reais: ${STICKER_NAMES.join(', ')} — ou passe o emoji literal (🔥 🚀 💰 …).`,
    };
  }

  const position = String(params.position ?? 'center').trim().toLowerCase();
  const pos = STICKER_POSITIONS[position];
  let x = pos?.x ?? 0;
  let y = pos?.y ?? 0;
  if (!pos && position === 'free') {
    x = clamp(num(params.x, 0), -1, 1);
    y = clamp(num(params.y, 0), -1, 1);
  } else if (!pos) {
    return {
      ok: false,
      summary: `position "${position}" inválida — use center, bottom_right, top_left, ou free com x/y (-1..1).`,
    };
  }

  const start = Math.max(0, num(params.start_timestamp ?? params.start, 0));
  const duration = Math.max(0.2, num(params.duration, 2));

  const clip: StickerClip = {
    id: stickerId('stk'),
    name: `sticker ${glyph}`,
    trackIndex: CAPTION_TRACK_INDEX, // T1: overlay textual desenhado POR CIMA do vídeo
    startSec: start,
    durationSec: duration,
    text: {
      ...defaultTextProps(),
      content: glyph,
      size: 120,
      bg: '', // sticker não tem caixa de legenda
      strokeW: 0,
      shadow: true,
      highlight: false,
      uppercase: false,
    },
    isCaption: true,
    posLock: true,
    x,
    y,
    sticker: true,
  };

  const png = renderStickerDataUrl(glyph, { size: 256 }, makeCanvas);
  const next = [...clips, clip];
  return {
    ok: true,
    clips: next,
    summary:
      `Sticker ${glyph} (${rawName}) inserido em ${start.toFixed(2)}s por ${duration.toFixed(2)}s na posição ${position}` +
      (png ? ` — PNG de prévia gerado (${png.w}×${png.h}px, disponível em data.preview_png).` : ' — desenhado pelo drawTextLayer no preview e no export (a mesma função).'),
    ...(png ? { dataUrl: png.dataUrl } : {}),
  } as VisualVerdict;
}

/* ---------------- tool: subtitle_insert_retention_emojis ---------------- */

/** Padrões de keyword (molde do highlight_keywords): dinheiro, número, emoção. */
const KEYWORD_MONEY = /(dinheiro|grana|caro|barato|lucro|fatur|mil|h?[aã]o mil|d[oó]lar|real\b|renda|investir)/i;
const KEYWORD_NUMBER = /\d/;
const KEYWORD_EMOTION = /(insan\w*|louc\w*|impression\w*|incr[ií]vel|absurd\w*|nunca|sempre|impressiona\w*|crazy|wow|uau|nossa|s[eé]rio\??!|amei|odei\w*|medo|amanh[aã]|urgente|proibid\w*|secreto\w*)/i;

/** [t48] Classificador de keyword de impacto COMPARTILHADO entre o
 *  retention_emojis (t39) e o subtitle_highlight_keywords (t48) — UMA
 *  fonte dos padrões de dinheiro/número/emoção (o comentário de cima
 *  sempre disse "molde do highlight_keywords"). */
export function classifyImpactKeyword(word: string): 'money' | 'number' | 'emotion' | null {
  if (KEYWORD_MONEY.test(word)) return 'money';
  if (KEYWORD_NUMBER.test(word)) return 'number';
  if (KEYWORD_EMOTION.test(word)) return 'emotion';
  return null;
}

const RETENTION_EMOJI: [RegExp, string][] = [
  [KEYWORD_MONEY, '💰'],
  [KEYWORD_NUMBER, '🔢'],
  [KEYWORD_EMOTION, '🤯'],
];

const DENSITY_RATE: Record<string, number> = { light: 0.25, medium: 0.5, heavy: 0.8 };

export interface RetentionWord { w: string; start: number; end: number }

/** tool: retention_emojis REAL — emojis NO TEMPO DA PALAVRA (sobre o
 *  word-sync da t43). words [{w,start,end}] = os tempos que o
 *  subtitle_generate_word_sync devolveu; sem words, usa os inícios dos
 *  clipes de legenda (honesto, com nota). */
export function insertRetentionEmojis(clips: VisualClip[], params: Record<string, any>): VisualVerdict {
  const density = String(params.density ?? 'medium').toLowerCase();
  const rate = DENSITY_RATE[density];
  if (!rate) {
    return { ok: false, summary: `density "${density}" inválida — use light, medium ou heavy.` };
  }

  // words podem vir soltos (param) ou embutidos nos clipes de legenda (t43 style)
  let words: RetentionWord[] = [];
  if (Array.isArray(params.words)) {
    words = (params.words as any[])
      .map((w) => ({ w: String(w?.w ?? w?.word ?? ''), start: num(w?.start, NaN), end: num(w?.end, NaN) }))
      .filter((w) => w.w && Number.isFinite(w.start));
  } else {
    for (const c of clips) {
      if (num(c.trackIndex, 0) === CAPTION_TRACK_INDEX && c.text?.content && !c.sticker) {
        const tw = (c.text as any).words as { w?: string; s?: number; e?: number }[] | undefined;
        if (Array.isArray(tw) && tw.length) {
          for (const w of tw) {
            const s = num(w?.s, NaN);
            if (w?.w && Number.isFinite(s)) {
              words.push({ w: String(w.w), start: s, end: Number.isFinite(num(w?.e, NaN)) ? num(w?.e, NaN) : s + 0.4 });
            }
          }
        } else {
          words.push({ w: String(c.text.content), start: num(c.startSec, 0), end: num(c.startSec, 0) + num(c.durationSec, 1) });
        }
      }
    }
  }

  if (words.length === 0) {
    return {
      ok: false,
      summary:
        'Sem tempos por palavra para ancoraar os emojis. Rode subtitle_generate_word_sync primeiro e passe os tempos em words [{w,start,end}] ' +
        '(ou crie as legendas com subtitle_apply_preset antes — aí uso os inícios dos clipes de legenda).',
    };
  }

  // keywords casadas → (emoji, tempo) — sequência temporal, densidade na taxa
  const hits: { emoji: string; t: number; word: string }[] = [];
  for (const w of words) {
    for (const [re, emoji] of RETENTION_EMOJI) {
      if (re.test(w.w)) {
        hits.push({ emoji, t: w.start, word: w.w });
        break;
      }
    }
  }
  if (hits.length === 0) {
    return {
      ok: false,
      summary:
        `${words.length} palavras varridas e NENHUMA keyword de impacto (dinheiro/número/emoção) — emojis de retenção sem palavra forte virariam ruído. ` +
        'Considere ajustar o roteiro; as keywords fortes (grana, números, "insano"…) carregam o emoji.',
    };
  }

  // determinístico na ordem temporal + taxa da density
  hits.sort((a, b) => a.t - b.t);
  const keep = Math.max(1, Math.round(hits.length * rate));
  const chosen = hits.slice(0, keep);

  const next = [...clips];
  let inserted = 0;
  for (const h of chosen) {
    const clip: StickerClip = {
      id: stickerId('ret'),
      name: `retention ${h.emoji} (${h.word.slice(0, 12)})`,
      trackIndex: CAPTION_TRACK_INDEX,
      startSec: Math.max(0, h.t),
      durationSec: 0.8,
      text: {
        ...defaultTextProps(),
        content: h.emoji,
        size: 96,
        bg: '',
        strokeW: 0,
        shadow: true,
        highlight: false,
        uppercase: false,
      },
      isCaption: true,
      posLock: true,
      x: 0.55,
      y: 0.42, // acima das legendas do rodapé, sem cobrir o rosto central
      sticker: true,
    };
    next.push(clip);
    inserted++;
  }

  return {
    ok: true,
    clips: next,
    summary:
      `${inserted} emoji(s) de retenção inseridos NO TEMPO DA PALAVRA (${density}: ${keep}/${hits.length} keywords casadas — dinheiro/número/emoção) ` +
      `como overlays flutuantes na T1 (${chosen[0].t.toFixed(2)}s…${chosen[chosen.length - 1].t.toFixed(2)}s). Fonte dos tempos: ${Array.isArray(params.words) ? 'words do word-sync' : 'clipes de legenda'}.`,
  };
}

/* ================================================================== */
/* [t59] COPILOTO V3 P2 — keyword da fala → tempo REAL da palavra       */
/* (o molde de coleta é o do insertRetentionEmojis: words do turno OU  */
/*  text.words dos clipes de legenda — a fonte que o C1 passou a       */
/*  gravar. Pura: sem DOM, sem rede, determinística.)                  */
/* ================================================================== */

/** Ocorrência de keyword: a PALAVRA falada com tempo ABSOLUTO na timeline. */
export interface KeywordHit {
  w: string;
  start: number;
  end: number;
  /** clipe de legenda de onde a palavra veio (quando veio dos clipes). */
  clipId?: string;
}

/** Normalização de token: caixa baixa, sem acento (NFD), sem pontuação das
 *  bordas — "Insano!" casa "insano", "Renda," casa "renda". */
export function normalizeWordToken(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/**
 * [t59] Acha TODAS as ocorrências da keyword na transcrição, com tempo
 * ABSOLUTO. Fontes (ordem do molde retention): params.words [{w,start,end}]
 * absolutos do word-sync do turno → params.segments (words embutidos) →
 * clipes de legenda com text.words (RELATIVOS ao clipe: startSec + w.s).
 * Casamento EXATO por token normalizado — previsível pro LLM iterar.
 */
export function findKeywordOccurrences(clips: VisualClip[], params: Record<string, any>): KeywordHit[] {
  const keyword = normalizeWordToken(params.keyword);
  if (!keyword) return [];

  const hits: KeywordHit[] = [];
  const pushIfMatch = (rawW: unknown, start: number, end: number, clipId?: string) => {
    if (normalizeWordToken(rawW) === keyword && Number.isFinite(start)) {
      hits.push({ w: String(rawW), start, end: Number.isFinite(end) ? end : start + 0.4, ...(clipId ? { clipId } : {}) });
    }
  };

  // 1) words soltos do word-sync (tempos ABSOLUTOS) — a forma que o turno
  //    devolve em data.words; o LLM re-passa quando quer casar na hora.
  if (Array.isArray(params.words)) {
    for (const w of params.words as any[]) {
      pushIfMatch(w?.w ?? w?.word, num(w?.start, NaN), num(w?.end, NaN));
    }
    return hits.sort((a, b) => a.start - b.start);
  }

  // 2) segments com words embutidos (data.segments do word-sync) — o mesmo
  //    payload que o applyCaptionPreset aceita: s.start (absoluto) + w.s/e
  //    relativos AO SEGMENTO.
  if (Array.isArray(params.segments)) {
    for (const s of params.segments as any[]) {
      const segStart = num(s?.start, NaN);
      if (Array.isArray(s?.words) && Number.isFinite(segStart)) {
        for (const w of s.words as any[]) {
          pushIfMatch(w?.w, segStart + num(w?.s, NaN), segStart + num(w?.e, NaN));
        }
      }
    }
    return hits.sort((a, b) => a.start - b.start);
  }

  // 3) clipes de legenda com text.words (RELATIVOS ao clipe — a fonte
  //    PERSISTENTE desde o C1: word-sync gravado na timeline).
  for (const c of clips) {
    if (num(c.trackIndex, 0) !== CAPTION_TRACK_INDEX || !c.text || (c as any).sticker) continue;
    const tw = (c.text as any).words as { w?: string; s?: number; e?: number }[] | undefined;
    if (!Array.isArray(tw)) continue;
    for (const w of tw) {
      pushIfMatch(w?.w, num(c.startSec, 0) + num(w?.s, NaN), num(c.startSec, 0) + num(w?.e, NaN), c.id);
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}

/* ================================================================== */
/* [t39/C3] B-ROLL REAL — o clipe da V2 a partir do stock da t36        */
/* (busca/download são do stockClient, AQUI só o clip-shaping puro)    */
/* ================================================================== */

/** Escolhe o asset: IMAGEM primeiro (pedido literal do Luke, 2×), depois
 *  vídeo. Retorna null se a busca não tem nada usável. */
export function chooseBrollAsset<T extends { type?: string }>(results: T[]): T | null {
  const image = results.find((r) => r?.type === 'image') ?? null;
  if (image) return image;
  return results.find((r) => r?.type === 'video' || r?.type === undefined) ?? null;
}

/** Clipe REAL de b-roll na V2 a partir da mídia baixada (t36):
 *  mediaUrl = objectUrl registrado, mediaKind viaja (prévia acende
 *  grátis — dica t46), etiqueta de direitos no nome.
 *  [t79] NASCE NA ZONA DE FOTOS: position/x/zoom_pct na CRIAÇÃO — o
 *  b-roll da skill Dynamic Shorts já nasce em '0.20' (topo 5–35%) sem
 *  o passo extra de update_clip. Régua idêntica à da legenda t46. */
export function buildBrollClip(
  clips: VisualClip[],
  media: { objectUrl?: string; kind?: 'video' | 'image' | 'audio'; name?: string; durationSec?: number },
  params: Record<string, any>,
): VisualVerdict {
  if (!media?.objectUrl) {
    return { ok: false, summary: 'O asset baixado não registrou objectUrl na biblioteca — refaça o download (media_download_from_url) e tente de novo.' };
  }
  const kind = media.kind === 'image' ? 'image' : media.kind === 'audio' ? 'audio' : 'video';
  if (kind === 'audio') {
    return { ok: false, summary: 'O asset escolhido é ÁUDIO — b-roll precisa ser imagen ou vídeo. Busque na categoria photos ou videos.' };
  }
  // [t79] valida ANTES de mutar — recusa que ensina, nada meio-posicionado.
  const birthPos = resolveCaptionPosition(params.position);
  if (birthPos === 'invalid') {
    return {
      ok: false,
      summary:
        `position "${String(params.position)}" inválida — use 'top' (0.18), 'center' (0.5), 'bottom' (0.81) ou uma fração 0.02–0.98 do TOPO do frame (ex: '0.20' — a zona alta do frame, onde a skill de estilo costuma pôr as fotos).`,
    };
  }
  const birthX = (() => {
    const n = Number(params.x);
    return params.x !== undefined && Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : null;
  })();
  const birthZoom = (() => {
    const n = Number(params.zoom_pct);
    return params.zoom_pct !== undefined && Number.isFinite(n) ? Math.max(40, Math.min(200, n)) : null;
  })();
  const track = clamp(num(params.track_index, 1), 0, 1); // V2 default; V1 aceito
  const start = Math.max(0, num(params.start_timestamp ?? params.start_sec, 0));
  const duration = Math.max(0.3, num(params.duration, kind === 'image' ? 3 : 0));
  const clip: VisualClip = {
    id: stickerId('brl'),
    name: media.name || 'b-roll',
    trackIndex: track,
    startSec: start,
    durationSec: duration,
    mediaUrl: media.objectUrl,
    mediaKind: kind,
    ...(kind === 'image' ? { scale: 1.03 } : {}), // leve Ken Burns anti-slide (skill l.92)
    ...(birthPos ? { y: birthPos.yEditor, x: birthX ?? 0, posLock: true } : {}),
    ...(birthX != null && !birthPos ? { x: birthX, posLock: true } : {}),
    ...(birthZoom != null ? { zoomPct: birthZoom } : {}),
  };
  const birthBits: string[] = [];
  if (birthPos) birthBits.push(`posição ${birthPos.label} (${(birthPos.fracTop * 100).toFixed(0)}% do topo) travada`);
  if (birthX != null) birthBits.push(`x ${birthX}`);
  if (birthZoom != null) birthBits.push(`zoom ${birthZoom}%`);
  return {
    ok: true,
    clips: [...clips, clip],
    summary:
      `B-roll ${kind === 'image' ? 'de IMAGEM' : 'de vídeo'} "${clip.name}" inserido na ${track === 1 ? 'V2' : 'V1'} em ${start.toFixed(2)}s por ${duration.toFixed(2)}s ` +
      `(mediaKind '${kind}' no clipe — a prévia acende e o export desenha por cima da faixa de baixo)` +
      (birthBits.length ? ` · NASCEU COM: ${birthBits.join(', ')} [t79]` : '') +
      '. A etiqueta de direitos viaja no nome.',
  };
}
