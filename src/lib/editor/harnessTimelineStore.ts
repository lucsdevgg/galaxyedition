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

// [t67] a definição de faixa é da LIB PURA (autonomiaGuard) — import de
// TIPO apenas: zero runtime, o duck-typing da casa segue intacto pros
// consumers; a lib é a fonte única do modelo (espinha + extras).
import type { HarnessTrackDef } from '../agent/autonomiaGuard';
// [t78] MÍDIA DURÁVEL — a lib PURA do índice (serialize/diff: uma verdade,
// zero reimplementação; o parse defensivo da lib valida o que volta do disco
// local — corrompido = null inteiro, molde t62).
import {
  serializeMediaIndex,
  diffMediaIndex,
  parseMediaIndex,
  MEDIA_INDEX_VERSION,
  type MediaIndexItem,
} from '../agent/mediaDurability';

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

/** O registro GRAVADO — campo versionado (decreto C1). [t67/v2] `tracks`
 * opcionais: as faixas EXTRAS do agente (timeline_add_track) e o estado
 * da barra (muted/hidden/label) sobrevivem ao restart. A espinha DEFAULT
 * não se grava (o registro não polui); v1 lido intacto (compat).
 * [t78/v3] `media` opcional: o ÍNDICE DE MÍDIA DURÁVEL (a biblioteca que
 * renasce — {id, name, kind, duration, localPath, originalPath?} por item,
 * só quem TEM cópia no media/ do projeto). Sem duráveis o campo NÃO nasce;
 * v1/v2 seguem LIDOS intactos (quem gravou v2 não perde nada — a fronteira). */
export interface StoredHarnessTimeline {
  version: number;
  savedAt: number;
  clips: HarnessTimelineClip[];
  /** [t67] presente SÓ quando a lista difere da espinha default. */
  tracks?: HarnessTrackDef[];
  /** [t78] presente SÓ quando existe mídia durável — o índice da
   *  biblioteca (spec t78 §2/C4.2: clips + tracks + media NO MESMO
   *  registro, a MESMA chave e janela de debounce do autosave). */
  media?: MediaIndexItem[];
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
  /** [t67/v2] faixas restauradas (extras + estado da barra) — presentes SÓ
   *  quando o registro gravou tracks; sem elas a espinha default monta. */
  tracks?: HarnessTrackDef[];
}

export const HARNESS_TIMELINE_STORE_VERSION = 3;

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
/* [t67] A ESPINHA DEFAULT — a régua de “gravar tracks só quando mudam”:  */
/* o registro v1 segue lido intacto; a espinha de 5 é contrato, não dado. */
/* ------------------------------------------------------------------ */

function spineDefaultJson(): string {
  return JSON.stringify([
    { id: 'V1', kind: 'video', label: 'V1 · Principal' },
    { id: 'V2', kind: 'video', label: 'V2 · Sobreposição' },
    { id: 'T1', kind: 'text', label: 'T1 · Legendas' },
    { id: 'A1', kind: 'audio', label: 'A1 · Trilha' },
    { id: 'A2', kind: 'audio', label: 'A2 · Efeitos' },
  ]);
}

/** Valida a FORMA de uma lista de faixas gravada (id/kind/label presentes). */
function isValidTrackList(t: unknown): t is HarnessTrackDef[] {
  if (!Array.isArray(t) || t.length === 0) return false;
  return t.every(
    (x) =>
      x && typeof x === 'object' &&
      typeof (x as HarnessTrackDef).id === 'string' && (x as HarnessTrackDef).id.length > 0 &&
      typeof (x as HarnessTrackDef).kind === 'string' &&
      ['video', 'audio', 'text'].includes((x as HarnessTrackDef).kind) &&
      typeof (x as HarnessTrackDef).label === 'string',
  );
}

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
 * [t78/v3] Quando o caller injeta `isDurablePath` (só quem fala com o main
 * conhece o media/ do projeto), o ÍNDICE DE MÍDIA DURÁVEL viaja NO MESMO
 * registro — clips + tracks + media, a mesma chave/janela do autosave
 * (spec §2/C4.2/C4.3). O diff da lib MATA O CHURN: registro idêntico =>
 * a escrita vira no-op (o savedAt não re-aniversa em salvamento-sem-
 * mudança — o efeito reativo re-dispara em identidade de array nova com
 * conteúdo igual e a escrita morta não gasta quota).
 * Devolve false honesto em: storage ausente, projectId vazio, quota cheia.
 */
export function saveHarnessTimeline(
  projectId: string,
  clips: HarnessTimelineClip[],
  mediaLibrary?: readonly HarnessMediaLike[],
  opts?: {
    nowMs?: number;
    tracks?: readonly HarnessTrackDef[];
    /** [t78] o predicado do media/ do projeto (INJETADO — molde relógio do
     *  t62): presente => o índice durável grava junto; ausente => o campo
     *  NÃO nasce (a verdade do caller é "sem durabilidade agora"). */
    isDurablePath?: (p: string) => boolean;
  },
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
    // [t67/v2] tracks gravadas SÓ quando a lista difere da espinha default
    // (extras existem OU o estado da barra mudou — muted/hidden/label): o
    // registro v1 não polui e o restore default monta a espinha sozinho.
    const tracksChanged =
      opts?.tracks && JSON.stringify(opts.tracks) !== spineDefaultJson() ? opts.tracks : undefined;
    // [t78/v3] o índice de mídia durável — a LIB decide quem entra (só quem
    // TEM cópia no media/ do projeto; sem predicado o campo não nasce).
    const media = opts?.isDurablePath
      ? serializeMediaIndex(mediaLibrary ?? [], { isDurablePath: opts.isDurablePath, nowMs: opts?.nowMs ?? Date.now() })
      : undefined;
    const mediaItems = media && media.items.length > 0 ? media.items : undefined;
    const record: StoredHarnessTimeline = {
      version: HARNESS_TIMELINE_STORE_VERSION,
      savedAt: opts?.nowMs ?? Date.now(),
      clips: enriched,
      ...(tracksChanged ? { tracks: tracksChanged.map((t) => ({ ...t })) } : {}),
      ...(mediaItems ? { media: mediaItems } : {}),
    };
    // [t78] o DIFF MATA O CHURN (spec §2/C2): nada mudou (clips por JSON,
    // tracks por JSON, mídia pelo diff da lib por id E conteúdo) => a
    // escrita vira no-op e o savedAt NÃO re-aniversa. Só vale entre dois
    // registros V3 (v1/v2 migram na primeira gravação que mudar algo).
    try {
      const prevRaw = st.getItem(harnessTimelineKey(projectId));
      if (prevRaw) {
        const prev = JSON.parse(prevRaw) as Partial<StoredHarnessTimeline> | null;
        if (
          prev &&
          prev.version === HARNESS_TIMELINE_STORE_VERSION &&
          Array.isArray(prev.clips) &&
          JSON.stringify(prev.clips) === JSON.stringify(enriched) &&
          JSON.stringify(prev.tracks ?? null) === JSON.stringify(tracksChanged ?? null) &&
          diffMediaIndex(prev.media ?? [], mediaItems ?? []).changed === false
        ) {
          return true; // idêntico byte a byte — a escrita morre, a verdade vive
        }
      }
    } catch {
      /* registro velho corrompido: grava por cima (o caminho de sempre) */
    }
    st.setItem(harnessTimelineKey(projectId), JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

/** Lê os clips salvos do projeto — null em: ausência, JSON corrompido,
 *  versão desconhecida (futura), lista fora da forma. NADA é restaurado
 *  pela metade: null => o mount segue o flatten de projeto novo.
 *  [t67/v2] registros v1 continuam LIDOS (a forma do clip é a mesma — v2
 *  só SOMA o campo opcional tracks): compat de leitura, honestidade nas
 *  duas direções. [t78/v3] idem v2: a forma do clip segue a mesma — v3
 *  SÓ SOMA o campo opcional media; quem gravou v1/v2 não perde nada. */
export function loadHarnessTimeline(projectId: string): HarnessTimelineClip[] | null {
  const st = storage();
  if (!st || !projectId) return null;
  try {
    const raw = st.getItem(harnessTimelineKey(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredHarnessTimeline> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (
      parsed.version !== 1 &&
      parsed.version !== 2 &&
      parsed.version !== HARNESS_TIMELINE_STORE_VERSION
    ) return null;
    const clips = parsed.clips;
    if (!Array.isArray(clips) || !clips.every(isValidClip)) return null;
    return clips;
  } catch {
    return null;
  }
}

/** [t78/v3] Lê o ÍNDICE DE MÍDIA DURÁVEL do projeto — null em: ausência,
 *  registro v1/v2 (sem índice — o caminho de órfão honesto pré-t78), campo
 *  ausente (v3 sem duráveis) ou índice CORROMPIDO. A validação é da LIB
 * (parseMediaIndex — uma verdade): UMA entrada fora da forma reprova o
 * índice INTEIRO (nada restaurado pela metade — molde t62). Nunca lança. */
export function loadHarnessTimelineMedia(projectId: string): MediaIndexItem[] | null {
  const st = storage();
  if (!st || !projectId) return null;
  try {
    const raw = st.getItem(harnessTimelineKey(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredHarnessTimeline> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.version !== HARNESS_TIMELINE_STORE_VERSION) return null; // v1/v2: sem índice
    if (parsed.media === undefined) return null; // v3 sem duráveis: nada gravado
    if (!Array.isArray(parsed.media)) return null; // corrompido = null, nunca meia-biblioteca
    // o validador da lib decide (id/name/kind/localPath/duration/originalPath)
    const idx = parseMediaIndex({ version: MEDIA_INDEX_VERSION, savedAt: 0, items: parsed.media });
    return idx ? idx.items : null;
  } catch {
    return null;
  }
}

/** [t67/v2] Lê as FAIXAS salvas do projeto (extras + estado da barra) —
 *  null em: ausência, registro v1 (sem tracks — o caller monta a espinha
 *  default), forma inválida. Nunca lança; nunca devolve pela metade. */
export function loadHarnessTimelineTracks(projectId: string): HarnessTrackDef[] | null {
  const st = storage();
  if (!st || !projectId) return null;
  try {
    const raw = st.getItem(harnessTimelineKey(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredHarnessTimeline> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.version !== HARNESS_TIMELINE_STORE_VERSION && parsed.version !== 2) return null; // v1: sem tracks
    if (parsed.tracks === undefined) return null; // v2/v3 da espinha default: nada gravado
    if (!isValidTrackList(parsed.tracks)) return null; // corrompido = espinha default, nunca meia-lista
    return parsed.tracks.map((t) => ({ ...t }));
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
      // [t67/v2] as faixas extras/estado vêm JUNTO (quando gravadas) — a
      // barra do agente sobrevive ao restart como os clipes sobrevivem.
      const tracks = loadHarnessTimelineTracks(projectData.projectId) ?? undefined;
      return { clips, restored: true, savedCount: saved.length, remapped, orphans, tracks };
    }
  }
  return { clips: flattenMediaLibraryToClips(projectData.mediaFiles ?? []), restored: false, savedCount: 0, remapped: 0, orphans: 0 };
}
