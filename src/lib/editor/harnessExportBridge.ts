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
 * HONESTIDADE (J11): clip sem mídia real (tsxCode Remotion, por ex.) NÃO é
 * ponteado — o motor não renderiza TSX. Vira warning explícito, nunca
 * export falso. Mídia sem File registrado idem: erro honesto.
 *
 * IDs determinísticos (fnv1a do objectUrl): exportar 2× não duplica blobs
 * no registry nem no IndexedDB.
 */

import type { MediaMeta, Track, Clip, ProjectMeta } from "./types";
import type { LauncherMediaItem } from "../agent/mediaFile";
import { getRegisteredFile } from "../agent/mediaFile";
import { registry } from "./media";
import { useProject } from "./store";

/**
 * Clip da timeline do harness (tipo ESTRUTURAL — compatível com
 * TimelineClipItem de components/harness/TimelineCodeView sem importar
 * component: lib de editor não depende de UI, e o mesmo shape entra aqui).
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
  zoomPct?: number;
  tsxCode?: string;
  notes?: string;
}

/* ------------------------------------------------------------------ */
/* Hash determinístico FNV-1a (32 bits, hex) — ids estáveis por mídia  */
/* ------------------------------------------------------------------ */

function fnv1a(str: string): string {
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

function editorTrackId(trackIndex: number): string {
  return `htrack_${trackIndex}`;
}

/* ------------------------------------------------------------------ */
/* Clip do harness → Clip do editor (defaults neutros do motor)        */
/* ------------------------------------------------------------------ */

function toEditorClip(c: HarnessClip, mediaId: string): Clip {
  return {
    id: `hclip_${fnv1a(c.id + ":" + c.mediaUrl)}`,
    kind: "video", // ajustado pelo caller conforme o kind real da mídia
    mediaId,
    trackId: editorTrackId(c.trackIndex),
    start: c.startSec,
    duration: c.durationSec,
    inPoint: 0, // a ponte entrega a fonte inteira; trim fino é trabalho do editor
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
    speed: c.speed && c.speed > 0 ? c.speed : 1,
    fadeIn: 0,
    fadeOut: 0,
    volume: 1,
    muted: false,
    enhance: false,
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
  opts?: { fps?: number; projectName?: string },
): BridgeResult {
  const { w, h } = aspectToProjectSize(aspect);
  const warnings: string[] = [];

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

  // ---- trilhas usadas pelos clipes PONTEADOS (clip TSX que fica de fora
  // não ganha track órfã — track sem clipe é ruído no motor) ----
  const bridged: { c: HarnessClip; meta: MediaMeta }[] = [];
  for (const c of clips) {
    if (!c.mediaUrl) continue; // warning adiante (abaixo)
    const meta = mediaByUrl.get(c.mediaUrl);
    if (meta) bridged.push({ c, meta });
  }
  const usedTracks = new Set<number>();
  for (const { c } of bridged) usedTracks.add(Math.max(0, Math.min(4, c.trackIndex)));
  const tracks: Track[] = [...usedTracks]
    .sort((a, b) => a - b)
    .map((i) => ({
      id: editorTrackId(i),
      kind: harnessTrackKind(i),
      name: TRACK_NAMES[i] ?? `Trilha ${i}`,
      muted: false,
      hidden: false,
    }));

  // ---- clipes: só o que tem mídia REAL; o resto vira warning honesto ----
  const editorClips: Clip[] = [];
  const bridgedIds = new Set(bridged.map((b) => b.c.id));
  for (const c of clips) {
    if (bridgedIds.has(c.id)) continue;
    if (!c.mediaUrl) {
      warnings.push(
        `“${c.name}” (trilha ${c.trackIndex + 1}) não entrou no export: é um clipe de código Remotion/TSX — o motor atual exporta mídia real (vídeo/imagem/áudio), não renderiza TSX.`,
      );
    } else {
      warnings.push(
        `“${c.name}” não entrou no export: a mídia “${c.mediaUrl.slice(0, 24)}…” não está mais na biblioteca do harness.`,
      );
    }
  }
  for (const { c, meta } of bridged) {
    const clip = toEditorClip(c, meta.id);
    clip.kind = meta.kind; // video/image/audio conforme a mídia REAL
    editorClips.push(clip);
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
    tracks,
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
  opts?: { fps?: number; projectName?: string },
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

  return {
    ok: true,
    bridgedMedia,
    bridgedClips: state.clips.length,
    warnings: state.warnings,
  };
}
