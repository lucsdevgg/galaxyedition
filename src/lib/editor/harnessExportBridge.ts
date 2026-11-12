/**
 * GalaxyCut AI — [t32/P1] Ponte harness → motor de export.
 *
 * O t29 deixou o motor de export REAL rodando no ExportHubModal, mas mediu
 * que o motor lê o store do editor (useProject + registry de blobs) — um
 * mundo que o t22 desmontou: a timeline do harness vive em useState local
 * e NUNCA chegava ao motor. Exportar no app vivo = "Timeline vazia".
 *
 * Esta ponte resolve AS DUAS metades (medido, nada de ouvido):
 *   1. metadados no store  → useProject.loadSnapshot({project, tracks, clips, media})
 *   2. blobs no registry   → registry.put(mediaId, File) — o pool do exportEngine
 *                            exige registry.hasBlob(mediaId) (exportEngine l.306);
 *                            sem isso o motor devolve "Mídia não está carregada".
 *
 * O File ORIGINAL vive no fileRegistry do harness (mediaFile.ts —
 * getRegisteredFile(objectUrl)), em memória: zero re-download, zero upload.
 *
 * HONESTIDADE (J11 → [t43] REVISTA): clip de código (tsxCode Remotion)
 * agora É ponteado — o motor renderiza motion graphics de verdade via
 * codeLayer (função pura de canvas, mesma função da preview). O que segue
 * fora do export com warning honesto é mídia sem File registrado.
 *
 * IDs determinísticos (fnv1a do objectUrl): exportar 2× não duplica blobs
 * no registry nem no IndexedDB.
 */

import type { MediaMeta, Track, Clip, ProjectMeta, ClipEffect, Transition, ClipAnimation, TextProps } from "./types";
import type { LauncherMediaItem } from "../agent/mediaFile";
import { getRegisteredFile } from "../agent/mediaFile";
import { registry } from "./media";
import { useProject, usePlayback, computeEffectiveDuration } from "./store";
// [t43] o spec do motion graphic vive na codeLayer (fonte única do desenho)
import { parseCodeLayerSpec, type CodeLayerSpec } from "./codeLayer";
// [t34] posição global das legendas — mesma convenção do SubtitleDialog
// (captionPos ?? {x:0, y:0.62}); posLock fica false pra legenda seguir a global.
import { useSettings } from "./settings";
// [t90/P0] O OFFSET NA FONTE — a MESMA régua do executor/prévia (uma verdade
// só): o clipe do harness carrega inPoint/outPoint até o Clip REAL do motor.
import { clipInPointOf, clipOutPointOf } from "../agent/sourceOffset";

/**
 * Clip da timeline do harness (tipo ESTRUTURAL — compatível com
 * TimelineClipItem de components/harness/TimelineCodeView sem importar
 * component: lib de editor não depende de UI, e o mesmo shape entra aqui).
 *
 * [t34] campos visuais: os mesmos campos do Clip REAL que o render lê
 * (render.ts: effects → applyPostEffects, transitionIn → activeTransition,
 * animation → drawFrame, text+isCaption → trilha de legendas). A tool do
 * agente escreve aqui; sem este carry a preview não desenharia e a tool
 * seria teatro (emenda t34: "nada de formato paralelo").
 */
export interface HarnessClip {
  id: string;
  name: string;
  trackIndex: number;
  startSec: number;
  durationSec: number;
  color?: string;
  mediaUrl?: string;
  speed?: number;
  /** [t90/P0] o trecho da FONTE que este clipe consome (segundos no
   *  arquivo). Antes a ponte fixava `inPoint: 0` e todo split voltava a
   *  tocar do início; agora o offset viaja harness → motor (prévia e export
   *  leem o MESMO campo do Clip). `sourceOffset.ts` é a régua única. */
  inPoint?: number;
  outPoint?: number;
  zoomPct?: number;
  tsxCode?: string;
  /** [t43] spec do motion graphic — se ausente, a ponte deriva do tsxCode */
  code?: CodeLayerSpec;
  notes?: string;
  effects?: ClipEffect[];
  transitionIn?: Transition;
  animation?: ClipAnimation;
  text?: TextProps;
  isCaption?: boolean;
  /** [t46] posição da legenda quando o pedido da IA especifica ('top' etc.) —
   *  posLock=true trava na própria clipe em vez de seguir a captionPos global
   *  (mesma semântica do Clip.posLock do editor / effectiveCaptionPos). */
  x?: number;
  y?: number;
  posLock?: boolean;
  /** [t46] kind REAL da mídia (video|image|audio) — usado pela prévia do
   *  harness pra saber o que desenhar no overlay (imagens de b-roll em V2)
   *  e pela ponte pra conferir o meta.kind da biblioteca. */
  mediaKind?: 'video' | 'image' | 'audio';
  /** [t39] grading: campos de cor REAIS do Clip + LUT parseada + marcador.
   *  Sem este carry o grading morria na ponte (lição t34 do punch-in). */
  brightness?: number;
  contrast?: number;
  saturation?: number;
  hue?: number;
  sepia?: number;
  grayscale?: number;
  lut?: import("./types").ClipLut;
  colorGrade?: { preset: string; intensity: number };
  /** [t48] áudio: volume REAL do clipe (normalize escreve aqui — o mix do
   *  export e o playback leem o mesmo campo) e o ducking (o polígono que
   *  o renderAudioMix agenda e a prévia avalia). */
  volume?: number;
  ducking?: import("./types").ClipDucking;
  /** [t71] o MELHORADOR de áudio (a cadeia do editor orig): a tool
   *  audio_enhance_voice escreve AQUI e o toEditorClip carrega pro Clip
   *  REAL — a prévia (playback lê c.enhance) e o export (renderAudioMix
   *  lê c.enhance) bebem do MESMO campo (o MESMO molde do volume [t48]). */
  enhance?: boolean;
}

/* ------------------------------------------------------------------ */
/* Hash determinístico FNV-1a (32 bits, hex) — ids estáveis por mídia  */
/* ------------------------------------------------------------------ */

/** Hash fnv1a 32 bits em hex — id determinístico do objectUrl. [v1.7.11]
 *  Exportada: o espelho composto (agent/eyes/compositeCapture) deriva o
 *  MESMO mediaId `hmedia_${fnv1a(objectUrl)}` pra amarrar elemento → clipe. */
export function fnv1a(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

/* ------------------------------------------------------------------ */
/* Aspect ratio do harness → dimensões do projeto                      */
/* ------------------------------------------------------------------ */

const ASPECT_SIZES: Record<string, { w: number; h: number }> = {
  "16:9": { w: 1920, h: 1080 },
  "9:16": { w: 1080, h: 1920 },
  "1:1": { w: 1080, h: 1080 },
  "4:5": { w: 1080, h: 1350 },
  "21:9": { w: 2560, h: 1080 },
};

export function aspectToProjectSize(aspect: string): { w: number; h: number } {
  return ASPECT_SIZES[aspect] ?? ASPECT_SIZES["16:9"];
}

/* ------------------------------------------------------------------ */
/* Trilhas do harness (V1/V2/T1/A1/A2) espelhadas no formato do editor */
/* ------------------------------------------------------------------ */

function harnessTrackKind(trackIndex: number): Track["kind"] {
  // harness: 0/1 = vídeo (principal/Remotion), 2 = legendas, 3/4 = áudio
  if (trackIndex <= 1) return "video";
  if (trackIndex === 2) return "text";
  return "audio";
}

const TRACK_NAMES = ["V1 · Principal", "V2 · Sobreposição", "T1 · Legendas", "A1 · Trilha", "A2 · Efeitos"];

// [t67] A LISTA DE FAIXAS VIVA chega por opts.tracks (espinha default quando
// ausente — byte a byte o comportamento pré-t67): kind/nome/estado da LISTA,
// SEM clamp silente — clip em faixa desconhecida vira warning honesto.
import type { HarnessTrackDef } from "../agent/autonomiaGuard";

function trackDefFor(trackIndex: number, tracks: readonly HarnessTrackDef[]): HarnessTrackDef | null {
  return Number.isInteger(trackIndex) && trackIndex >= 0 && trackIndex < tracks.length ? tracks[trackIndex] : null;
}

function editorTrackId(trackIndex: number): string {
  return `htrack_${trackIndex}`;
}

/* ------------------------------------------------------------------ */
/* Clip do harness → Clip do editor (defaults neutros do motor)        */
/* ------------------------------------------------------------------ */

function toEditorClip(c: HarnessClip, mediaId: string): Clip {
  // [t90/P0] o trecho REAL da fonte: o split/trim do harness não volta ao
  // zero do arquivo. `outPoint` é derivado do trecho (duration × speed),
  // nunca do campo solto — o motor usa os dois para seek/export.
  const inPoint = clipInPointOf(c);
  const outPoint = clipOutPointOf(c);
  return {
    id: `hclip_${fnv1a(c.id + ":" + c.mediaUrl)}`,
    kind: "video", // ajustado pelo caller conforme o kind real da mídia
    mediaId,
    trackId: editorTrackId(c.trackIndex),
    start: c.startSec,
    duration: c.durationSec,
    inPoint,
    outPoint,
    x: 0,
    y: 0,
    scale: 1,
    rotation: 0,
    opacity: 1,
    brightness: 1,
    contrast: 1,
    saturation: 1,
    blur: 0,
    hue: 0,
    sepia: 0,
    grayscale: 0,
    speed: c.speed && c.speed > 0 ? c.speed : 1,
    fadeIn: 0,
    fadeOut: 0,
    volume: 1,
    muted: false,
    enhance: false,
    // [t34] carry visual — os campos que o render lê (emenda: sem isso a
    // preview não desenha e a tool mente estruturalmente):
    // zoomPct do punch-in vira scale (fix adjacente: punch-in morria na ponte)
    // [t67/d6b] o piso 40 chega AQUI: zoom <100 (imagem menor que o
    // contain-fit — logo paisagem na zona de topo) também vira scale, senão
    // a tool diria 40% e o export desenharia 100% (segunda verdade).
    ...(c.zoomPct && c.zoomPct >= 40 ? { scale: c.zoomPct / 100 } : {}),
    // [t79] carry da POSIÇÃO — a ferida do campo do teste GTA 6: o clipe
    // NASCE posicionado (skill Dynamic Shorts: foto '0.20', personagem
    // 'bottom') mas a ponte fixava x:0,y:0 → o export desenhava TUDO no
    // centro (segunda verdade: o audit via a posição, o vídeo não).
    // Agora x/y do harness (fração −1..1, a MESMA régua do editor)
    // atravessam com posLock — prévia e export desenham onde a IA pôs.
    ...(c.posLock === true && typeof c.x === 'number' && Number.isFinite(c.x) && typeof c.y === 'number' && Number.isFinite(c.y)
      ? { x: c.x, y: c.y, posLock: true }
      : {}),
    ...(c.effects && c.effects.length ? { effects: c.effects } : {}),
    ...(c.transitionIn ? { transitionIn: c.transitionIn } : {}),
    ...(c.animation ? { animation: c.animation } : {}),
    // [t39] carry do GRADING: presets escrevem nos campos de cor REAIS do
    // Clip (buildEvaluatedFilter compõe) e a LUT viaja pro drawMediaLayer
    // aplicar por pixel — mesma via da preview e do export.
    ...(typeof c.brightness === 'number' && c.brightness !== 1 ? { brightness: c.brightness } : {}),
    ...(typeof c.contrast === 'number' && c.contrast !== 1 ? { contrast: c.contrast } : {}),
    ...(typeof c.saturation === 'number' && c.saturation !== 1 ? { saturation: c.saturation } : {}),
    ...(typeof c.hue === 'number' && c.hue !== 0 ? { hue: c.hue } : {}),
    ...(typeof c.sepia === 'number' && c.sepia > 0 ? { sepia: c.sepia } : {}),
    ...(typeof c.grayscale === 'number' && c.grayscale > 0 ? { grayscale: c.grayscale } : {}),
    ...(c.lut ? { lut: c.lut } : {}),
    ...(c.colorGrade ? { colorGrade: c.colorGrade } : {}),
    // [t48] carry do ÁUDIO: volume (normalize ganha no volume REAL do
    // clipe — o mix do export e o playback leem o mesmo campo) e o ducking
    // (polígono que o renderAudioMix agenda).
    ...(typeof c.volume === 'number' && c.volume > 0 ? { volume: c.volume } : {}),
    ...(c.ducking ? { ducking: c.ducking } : {}),
    // [t71] carry do MELHORADOR: o enhance da tool viaja pro Clip REAL no
    // MESMO molde do volume — a prévia e o export leem o mesmo campo.
    ...(c.enhance === true ? { enhance: true } : {}),
  };
}

/**
 * [t43] Clipe de CÓDIGO (motion graphic) do harness → Clip "code" do editor.
 * Sem mídia/blob (como legendas) — o drawFrame desenha pela codeLayer.
 * Track: faixa de VÍDEO — o índice é resolvido pelo CALLER contra a lista
 * viva ([t67]: faixa de vídeo atual quando já é vídeo; senão o clamp do
 * molde t43 → V2 da espinha, byte a byte o comportamento que a casa provou).
 */
function toEditorCodeClip(c: HarnessClip, trackIndex: number): Clip {
  const spec = c.code ?? parseCodeLayerSpec(undefined, c.tsxCode);
  return {
    id: `hclip_${fnv1a(c.id + ":code")}`,
    kind: "code",
    trackId: editorTrackId(trackIndex),
    start: Math.max(0, c.startSec),
    duration: Math.max(0.1, c.durationSec),
    inPoint: 0,
    outPoint: c.durationSec,
    x: 0,
    y: 0,
    scale: 1,
    rotation: 0,
    opacity: 1,
    brightness: 1,
    contrast: 1,
    saturation: 1,
    blur: 0,
    hue: 0,
    sepia: 0,
    grayscale: 0,
    speed: 1,
    fadeIn: 0,
    fadeOut: 0,
    volume: 0,
    muted: true,
    enhance: false,
    code: spec,
    // [t79] carry da POSIÇÃO — mesma régua do toEditorClip: o motion
    // graphic posicionado (update_clip position) desenha onde a IA pôs,
    // na prévia E no export (uma verdade só).
    ...(c.posLock === true && typeof c.x === 'number' && Number.isFinite(c.x) && typeof c.y === 'number' && Number.isFinite(c.y)
      ? { x: c.x, y: c.y, posLock: true }
      : {}),
  };
}

/**
 * [t34] Clipe de LEGENDA do harness → Clip text do editor. Legenda não
 * precisa de mídia/blob (o exportEngine só exige blob pra vídeo/imagem,
 * l.301 do filtro `needed`) — a mesma convenção do SubtitleDialog:
 * posição da captionPos global (posLock false), isCaption true, conteúdo
 * já vem no TextProps do visualTools.
 *
 * [t46] exportada: a PREVIA do harness usa este MESMO conversor + o
 * drawCaptionFrame do render.ts — a legenda que o usuário vê na prévia é
 * desenhada pelo caminho EXATO do export (uma verdade só).
 */
export function toEditorCaptionClip(c: HarnessClip): Clip {
  // [t46] posição: o pedido explícito da IA (position do subtitle_apply_preset)
  // VENCE com posLock — sem ele, segue a posição global (convenção intacta).
  const global = useSettings.getState().captionPos ?? { x: 0, y: 0.62 };
  const hasOwn = c.posLock === true && typeof c.y === 'number' && Number.isFinite(c.y);
  return {
    id: `hclip_${fnv1a(c.id + ":caption")}`,
    kind: "text",
    trackId: editorTrackId(c.trackIndex),
    start: Math.max(0, c.startSec),
    duration: c.durationSec,
    inPoint: 0,
    outPoint: c.durationSec,
    x: hasOwn ? (c.x as number) : global.x,
    y: hasOwn ? (c.y as number) : global.y,
    posLock: hasOwn,
    isCaption: true,
    scale: 1,
    rotation: 0,
    opacity: 1,
    brightness: 1,
    contrast: 1,
    saturation: 1,
    blur: 0,
    hue: 0,
    sepia: 0,
    grayscale: 0,
    speed: 1,
    fadeIn: 0,
    fadeOut: 0,
    volume: 1,
    muted: false,
    enhance: false,
    ...(c.text ? { text: c.text } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Estado completo para o motor                                        */
/* ------------------------------------------------------------------ */

export interface BridgeResult {
  project: ProjectMeta;
  tracks: Track[];
  clips: Clip[];
  media: MediaMeta[];
  /** clipes do harness que NÃO entraram — e o porquê, verbatim (J11). */
  warnings: string[];
}

export function buildEditorState(
  mediaItems: LauncherMediaItem[],
  clips: HarnessClip[],
  aspect: string,
  opts?: { fps?: number; projectName?: string; tracks?: readonly HarnessTrackDef[] },
): BridgeResult {
  const { w, h } = aspectToProjectSize(aspect);
  const warnings: string[] = [];
  // [t67] a espinha default quando a lista não veio (callers antigos e
  // provas Node) — os índices 0..4 são contrato, nada muda para eles.
  const tracks = opts?.tracks && opts.tracks.length ? [...opts.tracks] : TRACK_NAMES.map((label, i) => ({
    id: label.split(' ')[0],
    kind: harnessTrackKind(i) as HarnessTrackDef["kind"],
    label,
  }));

  // ---- mídia: metadados com id determinístico do objectUrl ----
  const mediaByUrl = new Map<string, MediaMeta>();
  const media: MediaMeta[] = [];
  for (const item of mediaItems) {
    if (!item.objectUrl) continue; // sem objectUrl não há referência real
    const id = `hmedia_${fnv1a(item.objectUrl)}`;
    if (mediaByUrl.has(item.objectUrl)) continue;
    const meta: MediaMeta = {
      id,
      name: item.name,
      kind: item.kind === "image" ? "image" : item.kind === "audio" ? "audio" : "video",
      duration: item.durationSec && item.durationSec > 0 ? item.durationSec : 0,
      width: item.width ?? 0,
      height: item.height ?? 0,
      source: "local",
    };
    mediaByUrl.set(item.objectUrl, meta);
    media.push(meta);
  }

  // ---- trilhas usadas pelos clipes PONTEADOS (track sem clipe é ruído no
  // motor). [t34] legendas usam T1; [t43] clipes de código usam V1/V2. ----
  const isCaptionClip = (c: HarnessClip) =>
    c.isCaption === true || (!!c.text && !c.mediaUrl && !c.tsxCode);
  const isCodeClip = (c: HarnessClip) => !!c.tsxCode || !!c.code;
  const bridged: { c: HarnessClip; meta: MediaMeta }[] = [];
  const captions: HarnessClip[] = [];
  const codeClips: HarnessClip[] = [];
  const unknownTrack: HarnessClip[] = [];
  for (const c of clips) {
    if (isCodeClip(c)) {
      codeClips.push(c); // [t43] motion graphic ponteado de verdade (codeLayer)
      continue;
    }
    if (isCaptionClip(c)) {
      captions.push(c); // [t34] legenda não exige mídia/blob — vira Clip text
      continue;
    }
    if (!c.mediaUrl) continue; // warning adiante (abaixo)
    const meta = mediaByUrl.get(c.mediaUrl);
    if (meta) bridged.push({ c, meta });
  }
  // [t67] SEM CLAMP SILENTE: clip em trackIndex SEM faixa na lista é
  // WARNING honesto (nunca aterrissa calado na A2 — a segunda verdade que
  // a t67 matou). A régua dos olhos vale no export também: declara, não
  // disfarça.
  const usedTracks = new Set<number>();
  for (const { c } of bridged) {
    if (trackDefFor(c.trackIndex, tracks)) usedTracks.add(c.trackIndex);
    else unknownTrack.push(c);
  }
  for (const c of captions) {
    if (trackDefFor(c.trackIndex, tracks)) usedTracks.add(c.trackIndex);
    else unknownTrack.push(c);
  }
  for (const c of codeClips) {
    // código é camada VISUAL: faixa de vídeo da lista quando a atual é de
    // vídeo; senão o clamp do molde t43 (V2 da espinha — byte a byte).
    const def = trackDefFor(c.trackIndex, tracks);
    const codeIdx =
      def && def.kind === "video"
        ? c.trackIndex
        : tracks[1]?.kind === "video"
          ? 1
          : Math.max(0, tracks.findIndex((t) => t.kind === "video"));
    usedTracks.add(codeIdx);
  }
  // [t46] Z-ORDER FIX — a convenção do store do editor (store.ts:207-215) é
  // TEXTO primeiro, vídeo DESCENDENTE (V3→V1) e áudio DESCENDENTE (A3→A1);
  // o drawFrame faz `.reverse()` contando com ela pra desenhar V1 no fundo e
  // as sobreposições POR CIMA. A ponte emitia ascendente puro [V1, V2] → o
  // reverse virava [V2, V1] → V2 desenhada ABAIXO da V1: motion graphics e
  // b-roll de V2 ficavam INVISÍVEIS no vídeo exportado (apareciam só na
  // prévia, que desenha por cima — a mesma dor do 1º teste real, por outra
  // causa). Agora a ponte fala a MESMA ordem do editor: uma verdade só.
  const kindRank = (i: number): number => {
    const def = trackDefFor(i, tracks);
    const kind = def ? def.kind : harnessTrackKind(i);
    return kind === "text" ? 0 : kind === "video" ? 1 : 2; // texto < vídeo < áudio
  };
  const tracksOut: Track[] = [...usedTracks]
    .sort((a, b) => kindRank(a) - kindRank(b) || b - a)
    .map((i) => {
      const def = trackDefFor(i, tracks);
      return {
        id: editorTrackId(i),
        kind: def ? (def.kind as Track["kind"]) : harnessTrackKind(i),
        name: def ? def.label : TRACK_NAMES[i] ?? `Trilha ${i}`,
        muted: def?.muted === true,
        hidden: def?.hidden === true,
      };
    });

  // ---- clipes: mídia real ponteada + legendas text; o resto vira warning honesto ----
  const editorClips: Clip[] = [];
  const bridgedIds = new Set(bridged.map((b) => b.c.id));
  const captionIds = new Set(captions.map((c) => c.id));
  const codeIds = new Set(codeClips.map((c) => c.id));
  for (const c of clips) {
    if (bridgedIds.has(c.id) || captionIds.has(c.id) || codeIds.has(c.id)) continue;
    // [t43] clipes de código saíram daqui — viram Clip "code" ponteado;
    // só mídia SEM arquivo na biblioteca continua virando warning honesto.
    warnings.push(
      `“${c.name}” não entrou no export: a mídia “${String(c.mediaUrl || "?").slice(0, 24)}…” não está mais na biblioteca do harness.`,
    );
  }
  // [t67] os clipes de faixa DESCONHECIDA: warning honesto com o índice —
  // nunca clamp silencioso (a segunda verdade morre com a declaração).
  for (const c of unknownTrack) {
    warnings.push(
      `“${c.name}” não entrou no export: trackIndex ${c.trackIndex} não existe na lista de faixas (as faixas: ${tracks.map((t) => t.id).join(", ")}).`,
    );
  }
  for (const { c, meta } of bridged) {
    const clip = toEditorClip(c, meta.id);
    clip.kind = meta.kind; // video/image/audio conforme a mídia REAL
    editorClips.push(clip);
  }
  for (const c of captions) {
    editorClips.push(toEditorCaptionClip(c));
  }
  for (const c of codeClips) {
    const def = trackDefFor(c.trackIndex, tracks);
    const codeIdx =
      def && def.kind === "video"
        ? c.trackIndex
        : tracks[1]?.kind === "video"
          ? 1
          : Math.max(0, tracks.findIndex((t) => t.kind === "video"));
    editorClips.push(toEditorCodeClip(c, codeIdx));
  }

  if (editorClips.length === 0 && clips.length > 0) {
    warnings.push("Nenhum clipe ponteável: a timeline não tem mídia real carregada.");
  }

  return {
    project: {
      name: opts?.projectName ?? "Sessão do Agente",
      width: w,
      height: h,
      fps: opts?.fps ?? 30,
    },
    tracks: tracksOut,
    clips: editorClips,
    media,
    warnings,
  };
}

/* ------------------------------------------------------------------ */
/* Sincronização: registry de blobs + store — as DUAS metades          */
/* ------------------------------------------------------------------ */

export interface SyncResult {
  ok: boolean;
  bridgedMedia: number;
  bridgedClips: number;
  warnings: string[];
  /** presente quando ok=false — o erro honesto, verbatim. */
  error?: string;
}

/**
 * Empurra o estado do harness para o motor: registra os blobs no registry
 * (com os Files ORIGINAIS do fileRegistry do harness — em memória) e
 * carrega o snapshot no useProject. O playback recomputa a duração
 * sozinho (useProject.subscribe → recomputeDuration).
 */
export function syncHarnessToEditorState(
  mediaItems: LauncherMediaItem[],
  clips: HarnessClip[],
  aspect: string,
  opts?: { fps?: number; projectName?: string; tracks?: readonly HarnessTrackDef[] },
): SyncResult {
  const state = buildEditorState(mediaItems, clips, aspect, opts);

  // metade 2 — blobs no registry ANTES do snapshot (o motor valida na entrada)
  let bridgedMedia = 0;
  for (const item of mediaItems) {
    if (!item.objectUrl) continue;
    const id = `hmedia_${fnv1a(item.objectUrl)}`;
    const file = getRegisteredFile(item.objectUrl);
    if (!file) {
      // sem o File original não há export real possível — honest-fail
      return {
        ok: false,
        bridgedMedia,
        bridgedClips: 0,
        warnings: state.warnings,
        error:
          `A mídia “${item.name}” não tem o arquivo em memória (recarregou a página?). ` +
          "Reimporte o arquivo antes de exportar — a ponte não exporta o que não existe.",
      };
    }
    registry.put(id, file);
    bridgedMedia++;
  }

  if (state.clips.length === 0) {
    return {
      ok: false,
      bridgedMedia,
      bridgedClips: 0,
      warnings: state.warnings,
      error:
        state.warnings[0] ??
        "Timeline vazia — adicione mídia antes de exportar.",
    };
  }

  // metade 1 — snapshot no store; playback e motor ligam sozinhos
  useProject.getState().loadSnapshot({
    project: state.project,
    tracks: state.tracks,
    clips: state.clips,
    media: state.media,
    folders: [],
    past: [],
    future: [],
  });
  // [fix-export-duracao] O RELÓGIO DO MOTOR NA MESMA PORTA. O recompute
  // "automático" da duração vivia só no subscribe do PlaybackEngine.bind()
  // (playback.ts:75-81) — que SÓ EXISTE no PreviewStage do editor antigo
  // (PreviewStage.tsx:186). Na superfície do harness (onde a ponte opera)
  // nenhum engine faz bind: o subscribe nunca roda, usePlayback.duration
  // fica 0 e o exportVideo morre em "Timeline vazia" com a timeline
  // CARREGADA (a ferida de campo do teste da arena 01/11 — o agente montou
  // 41 clipes e o export disse que não tinha nada). A ponte acerta a
  // duração ela mesma, na mesma porta do snapshot: o editor ligado segue
  // re-computando pelo subscribe (idempotente — mesma conta, MESMA régua
  // computeEffectiveDuration do playback).
  const duracao = computeEffectiveDuration(useProject.getState().clips, useProject.getState().tracks);
  const pb = usePlayback.getState();
  if (Math.abs(pb.duration - duracao) > 0.0001) pb.setDuration(duracao);
  if (pb.playhead > duracao) pb.setPlayhead(duracao);

  return {
    ok: true,
    bridgedMedia,
    bridgedClips: state.clips.length,
    warnings: state.warnings,
  };
}
