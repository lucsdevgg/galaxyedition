/**
 * GalaxyCut AI — [t62] Persistência da timeline do harness POR PROJETO.
 *
 * A ferida de campo que fechou esta tarefa: 43 clipes em 5 tracks do dono
 * evaporaram num religamento porque timelineClips vivia SÓ no useState —
 * o mount ACHATAVA a biblioteca de mídia na track 0 (a "timeline fantasma")
 * e nada consultava os clips da sessão anterior. Este módulo é a âncora.
 *
 * Contratos (decreto t62/C1-C3):
 * - save a cada mutação, DEBOUNCED (o efeito no harness é a única porta de
 *   saída — as 7 portas de mutação passam por setTimelineClips);
 * - campo VERSIONADO {version, savedAt, clips}: versão desconhecida ou forma
 *   corrompida => null honesto (NADA restaurado vazio, NADA restaurado pela
 *   metade — a lista restaurada é completa e determinística, zero merge);
 * - remap por name/localPath contra a biblioteca FRESCA no restore (blob:
 *   morre no restart); órfão = mediaMissing honesto, NUNCA clipe teatro;
 * - transporte localStorage por projectId — o MESMO caminho onde o
 *   projectData do harness nasce (launcher → galaxycut_recent_projects) e o
 *   mesmo transporte dos snapshots t25, que JÁ provaram sobreviver ao
 *   religamento de campo do dono. O caminho de DISCO (diskProjects) fica
 *   v2 declarado: exigiria IPC + hidratação de mídia — fronteira maior.
 *
 * Honestidade:
 * - storage guardado por typeof (sem window/localStorage = no-op que devolve
 *   false/null — nada de erro oculto; molde worklogManager);
 * - SEM import do dono do tipo (TimelineCodeView) — duck-typed como
 *   voiceCarrier/harnessExportBridge mandam; o consumer cast na borda;
 * - relógio INJETÁVEL no save (opts.nowMs) — prova determinística, runtime
 *   com Date.now (régua qaVisualAudit/pastaGuard);
 * - quota cheia/storage travado no save => false: a sessão segue viva em
 *   memória, nada de exceção estourando o turno do agente.
 */

/* ------------------------------------------------------------------ */
/* Tipos (duck-typed — régua da casa: nunca importar o dono de volta)  */
/* ------------------------------------------------------------------ */

/** Clip de timeline do harness — estruturalmente TimelineClipItem.
 * Campos vivos não declarados aqui (effects/animation/... de casts do
 * executor) atravessam o round-trip ilesos EM RUNTIME: gravamos o clip
 * COMO VEIO e validamos só a forma mínima — o JSON não apaga nada. */
export interface HarnessTimelineClip {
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
  /** CodeLayerSpec (t43) — duck-typed: round-trip fiel, zero import. */
  code?: unknown;
  notes?: string;
  /** TextProps da legenda (t46) — duck-typed idem. */
  text?: unknown;
  isCaption?: boolean;
  x?: number;
  y?: number;
  posLock?: boolean;
  mediaKind?: 'video' | 'image' | 'audio';
  /** [t62/C1] âncora de re-atação: o nome do ARQUIVO original do clipe
   * (derivado da biblioteca no save — sobrevive à morte do blob:). */
  mediaName?: string;
  /** [t62/C1] âncora de re-atação no desktop: caminho absoluto do arquivo
   * na máquina (t60 importLocalMedia seta) — o canal MAIS forte do remap. */
  mediaLocalPath?: string;
}

/** Mídia da biblioteca — estruturalmente LauncherMediaItem (duck-typed). */
export interface HarnessMediaLike {
  name: string;
  objectUrl?: string;
  durationSec?: number;
  localPath?: string;
}

/** O registro GRAVADO — campo versionado (decreto C1). */
export interface StoredHarnessTimeline {
  version: number;
  savedAt: number;
  clips: HarnessTimelineClip[];
}

/** Diagnóstico do restore no mount (molde do handleSnapshotRestore t25/F:
 *  sucesso vira log no terminal + worklog; ausência/corrupção vira fallback
 *  honesto de projeto novo — o flatten). */
export interface HarnessTimelineInit {
  clips: HarnessTimelineClip[];
  /** true = veio da store; false = flatten de projeto novo (zero salvos). */
  restored: boolean;
  /** quantos clips estavam gravados (contagem do terminal). */
  savedCount: number;
}

export const HARNESS_TIMELINE_STORE_VERSION = 1;

/** [t62/C1] o debounce do save no harness (decreto: "a cada mutação,
 *  debounced"). 800ms absorve rajadas de mutação do agente (b-roll N
 *  clipes, word-sync) sem perder a última gravação — o pagehide/beforeunload
 *  no wiring FLUSHA a pendência síncrono antes do app morrer. */
export const HARNESS_TIMELINE_PERSIST_DEBOUNCE_MS = 800;

/** Chave por projeto — a identidade que o formData carrega (launcher gera
 * proj_*; recentes abrem pelo MESMO id). Mesma família galaxycut_* do
 * localStorage (recentes/snapshots/worklogs). */
export function harnessTimelineKey(projectId: string): string {
  return `galaxycut_harness_timeline_${projectId}`;
}

/* ------------------------------------------------------------------ */
/* Storage (guard por typeof — molde worklogManager)                    */
/* ------------------------------------------------------------------ */

function storage(): Storage | null {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

/** Forma mínima de um clip VÁLIDO — id/nome/track e tempos numéricos.
 *  Qualquer clip fora da forma reprova a lista INTEIRA: restaurar 42 de 43
 *  seria merge silencioso — corrompido = nada restaurado (fallback honesto). */
function isValidClip(c: unknown): c is HarnessTimelineClip {
  if (!c || typeof c !== 'object') return false;
  const o = c as Record<string, unknown>;
  return (
    typeof o.id === 'string' && o.id.length > 0 &&
    typeof o.name === 'string' &&
    typeof o.trackIndex === 'number' && Number.isFinite(o.trackIndex) &&
    typeof o.startSec === 'number' && Number.isFinite(o.startSec) && o.startSec >= 0 &&
    typeof o.durationSec === 'number' && Number.isFinite(o.durationSec) && o.durationSec > 0
  );
}

/* ------------------------------------------------------------------ */
/* C1 — persistir                                                       */
/* ------------------------------------------------------------------ */

/**
 * Grava os clips do projeto. Enriquece cada clip que tem mídia com a
 * âncora de re-atação (mediaName/mediaLocalPath) derivada da biblioteca —
 * é o que permite ao C3 re-atar DEPOIS da morte do blob:.
 * Devolve false honesto em: storage ausente, projectId vazio, quota cheia.
 */
export function saveHarnessTimeline(
  projectId: string,
  clips: HarnessTimelineClip[],
  mediaLibrary?: readonly HarnessMediaLike[],
  opts?: { nowMs?: number },
): boolean {
  const st = storage();
  if (!st || !projectId) return false;
  try {
    const byUrl = new Map<string, HarnessMediaLike>();
    for (const m of mediaLibrary ?? []) {
      if (m.objectUrl) byUrl.set(m.objectUrl, m);
    }
    const enriched = clips.map((c) => {
      const m = c.mediaUrl ? byUrl.get(c.mediaUrl) : undefined;
      if (!m) return c; // legenda/código (sem mídia) ou mídia fora da biblioteca: clip segue como está
      return { ...c, mediaName: m.name, mediaLocalPath: m.localPath };
    });
    const record: StoredHarnessTimeline = {
      version: HARNESS_TIMELINE_STORE_VERSION,
      savedAt: opts?.nowMs ?? Date.now(),
      clips: enriched,
    };
    st.setItem(harnessTimelineKey(projectId), JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

/** Lê os clips salvos do projeto — null em: ausência, JSON corrompido,
 *  versão desconhecida (futura), lista fora da forma. NADA é restaurado
 *  pela metade: null => o mount segue o flatten de projeto novo. */
export function loadHarnessTimeline(projectId: string): HarnessTimelineClip[] | null {
  const st = storage();
  if (!st || !projectId) return null;
  try {
    const raw = st.getItem(harnessTimelineKey(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredHarnessTimeline> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.version !== HARNESS_TIMELINE_STORE_VERSION) return null;
    const clips = parsed.clips;
    if (!Array.isArray(clips) || !clips.every(isValidClip)) return null;
    return clips;
  } catch {
    return null;
  }
}

/** Apaga a âncora do projeto (o "novo projeto" sobre um id reusado começa
 *  limpo — e a UI de gerência de sessões tem a porta de saída). */
export function clearHarnessTimeline(projectId: string): boolean {
  const st = storage();
  if (!st || !projectId) return false;
  try {
    st.removeItem(harnessTimelineKey(projectId));
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* C2 — restaurar no mount (flatten = fallback EXCLUSIVO de novo projeto) */
/* ------------------------------------------------------------------ */

/** A timeline de SEMPRE para a biblioteca recém-apontada: clips sequenciais
 *  na track 0 (cursor += duração REAL, fallback 30s quando o probe não
 *  leu). É a MESMA lógica que vivia no useState do harness — migrada PARA
 *  CÁ byte a byte na forma, agora testável e reusável pelo initializer. */
export function flattenMediaLibraryToClips(mediaFiles: readonly HarnessMediaLike[]): HarnessTimelineClip[] {
  let cursor = 0;
  return (mediaFiles || []).map((file, idx) => {
    const dur = file.durationSec && file.durationSec > 0 ? file.durationSec : 30; // fallback honesto 30s apenas se não conseguiu ler
    const clip: HarnessTimelineClip = {
      id: `clip_${idx + 1}`,
      name: file.name,
      trackIndex: 0,
      startSec: cursor,
      durationSec: dur,
      mediaUrl: file.objectUrl,
      color: idx % 2 === 0 ? 'clip-v1' : 'clip-v1b',
    };
    cursor += dur;
    return clip;
  });
}

/**
 * O initializer do harness: clips salvos QUANDO existirem (lista completa,
 * determinística, zero merge — o MESMO contrato do restore t25/F); senão o
 * flatten de projeto novo. O remap C3 rodeia esta chamada no wiring.
 */
export function resolveInitialHarnessClips(projectData: {
  projectId?: string;
  mediaFiles?: readonly HarnessMediaLike[];
}): HarnessTimelineInit {
  if (projectData.projectId) {
    const saved = loadHarnessTimeline(projectData.projectId);
    if (saved) return { clips: saved, restored: true, savedCount: saved.length };
  }
  return { clips: flattenMediaLibraryToClips(projectData.mediaFiles ?? []), restored: false, savedCount: 0 };
}
