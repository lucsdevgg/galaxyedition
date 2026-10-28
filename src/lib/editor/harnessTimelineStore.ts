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
  /** [t62/C3] órfão honesto: a mídia morreu (blob: do restart) e o
   * arquivo NÃO está na biblioteca fresca — o clipe mantém a ESTRUTURA
   * (tempos/track/legenda/código) mas o preview NUNCA desenha o que não
   * existe (mediaUrl removido — nunca clipe teatro). */
  mediaMissing?: boolean;
}

/** Mídia da biblioteca — estruturalmente LauncherMediaItem (duck-typed). */
export interface HarnessMediaLike {
  name: string;
  objectUrl?: string;
  durationSec?: number;
  localPath?: string;
  kind?: 'video' | 'image' | 'audio' | 'other';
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
  /** [t62/C3] mídias re-Atadas no restore (blob: morto → objectUrl fresco). */
  remapped: number;
  /** [t62/C3] órfãos honestos: a mídia morreu e o arquivo não está na
   *  biblioteca fresca — ficam VISÍVEIS (badge + contexto + terminal). */
  orphans: number;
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
/* C3 — re-atar a mídia (remap por name/localPath contra a fresca)       */
/* ------------------------------------------------------------------ */

/** Resultado do remap — contagens honestas pro terminal/worklog. */
export interface HarnessTimelineRemap {
  clips: HarnessTimelineClip[];
  /** mídias re-Atadas (blob: morto → objectUrl fresco da biblioteca). */
  remapped: number;
  /** órfãos honestos (mediaMissing: true, mediaUrl removido). */
  orphans: number;
}

/**
 * RE-ATA os clips restaurados à biblioteca FRESCA (decreto C3): os blob:
 * da sessão velha morrem no restart. Canais em ordem de força:
 * 1. mediaUrl ainda vivo na biblioteca (mesma sessão — remount, não restart);
 * 2. mediaLocalPath (desktop — caminho absoluto, o canal mais forte);
 * 3. mediaName (o NOME do arquivo original, gravado no save);
 * 4. name do clipe (o fallback — clip de biblioteca carrega o file.name).
 * Sem match => órfão honesto: mediaMissing true + mediaUrl removido — o
 * clipe mantém a ESTRUTURA (tempos/track/legenda/código) mas NUNCA é clipe
 * teatro: o preview não desenha mídia que não existe. Idempotente:
 * re-Atado não re-ata de novo, órfão re-Atado deixa de ser órfão (o efeito
 * reativo do harness pode chamar a cada mudança da biblioteca sem loop).
 */
export function remapHarnessClips(
  clips: readonly HarnessTimelineClip[],
  freshMedia: readonly HarnessMediaLike[],
): HarnessTimelineRemap {
  const byUrl = new Map<string, HarnessMediaLike>();
  const byName = new Map<string, HarnessMediaLike>();
  const byPath = new Map<string, HarnessMediaLike>();
  for (const m of freshMedia) {
    if (m.objectUrl) byUrl.set(m.objectUrl, m);
    if (m.name) byName.set(m.name, m);
    if (m.localPath) byPath.set(m.localPath, m);
  }
  let remapped = 0;
  let orphans = 0;
  const out = clips.map((c) => {
    // clipe estrutural (legenda/código): sem mídia pra re-atar, sem teatro —
    // segue como está. O órfão (mediaMissing, mediaUrl removido) SEGUE: são
    // os canais name/localPath dele que o re-Atam quando o arquivo volta.
    if (!c.mediaUrl && !c.mediaMissing) return c;
    // 1) mesma sessão: o blob: gravado continua vivo e é a própria mídia
    if (c.mediaUrl && byUrl.has(c.mediaUrl)) return c;
    // 2-4) canais que sobrevivem ao restart (decreto: name/localPath)
    const fresh =
      (c.mediaLocalPath ? byPath.get(c.mediaLocalPath) : undefined) ??
      (c.mediaName ? byName.get(c.mediaName) : undefined) ??
      byName.get(c.name);
    if (fresh?.objectUrl) {
      remapped += 1;
      // 'other' não é kind de PREVIEW (o clip só conhece video/image/audio)
      const kind = fresh.kind && fresh.kind !== 'other' ? fresh.kind : c.mediaKind;
      return { ...c, mediaUrl: fresh.objectUrl, mediaKind: kind, mediaName: fresh.name, mediaLocalPath: fresh.localPath ?? c.mediaLocalPath, mediaMissing: false };
    }
    // órfão honesto: o blob: morreu e o arquivo não veio na biblioteca fresca
    // (órfão que JÁ era órfão não conta 2x — idempotência do remap reativo)
    if (!c.mediaMissing) orphans += 1;
    const { mediaUrl: _dead, ...rest } = c;
    return { ...rest, mediaMissing: true };
  });
  return { clips: out, remapped, orphans };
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
    if (saved) {
      // [t62/C3] o restore JÁ re-Ata à biblioteca fresca (decreto: remap por
      // name/localPath) — o diagnóstico conta re-Atados E órfãos pro
      // confessionário do mount (terminal + worklog).
      const { clips, remapped, orphans } = remapHarnessClips(saved, projectData.mediaFiles ?? []);
      return { clips, restored: true, savedCount: saved.length, remapped, orphans };
    }
  }
  return { clips: flattenMediaLibraryToClips(projectData.mediaFiles ?? []), restored: false, savedCount: 0, remapped: 0, orphans: 0 };
}
