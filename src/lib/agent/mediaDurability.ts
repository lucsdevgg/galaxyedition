/**
 * GalaxyCut AI — [t78] MÍDIA DURÁVEL: a lib PURA do índice de mídia.
 *
 * A ferida de campo que fecha esta tarefa (palavra do dono 01/11): "fechei o
 * app, voltei no outro dia e não tinha mais nenhuma mídia no app... na
 * timeline ainda tava tudo mais ficou sem mídia" — o store t62 gravava SÓ
 * os clipes; a BIBLIOTECA vivia em estado React e morria no restart junto
 * com os blob:. Esta lib é a parte PURA da cura: o plano de cópia durável,
 * o índice versionado que viaja NO MESMO registro da timeline e o diff que
 * mata o churn do autosave.
 *
 * Contratos (spec t78 §2/C2 + apêndice A1.3 do A1):
 * - ZERO DOM/IPC/fs — funções de (dados, dependências injetadas); o dir do
 *   projeto é um PREDICADO (`isDurablePath`) porque só quem fala com o main
 *   o conhece (molde relógio injetável do t62);
 * - índice v1 `{version, savedAt, items}` com parse DEFENSIVO: forma
 *   desconhecida => null honesto (nada restaurado pela metade — molde t62);
 * - o índice carrega SÓ o que pode renascer: itens com localPath DENTRO do
 *   `media/` do projeto (a cópia durável). Item sem cópia não entra — no
 *   restore ele é órfão honesto como sempre foi (pré-t78), nunca teatro;
 * - `durableId` estável (o que o renderer gera na cópia; fallback
 *   determinístico por hash quando o item é durável sem id — a idempotência
 *   da re-cópia em ambos os casos);
 * - o diff compara por id e por CONTEÚDO: o autosave debounced só regrava
 *   quando a verdade mudou (savedAt não re-grava em salvamento-sem-mudança).
 *
 * Honestidade:
 * - `duration`/`originalPath` opcionais e tolerados ausentes no parse;
 * - kind aceita 'other' (a peneira de extensão do main cuida do disco; a
 *   lib não inventa categoria que não veio);
 * - funções PURAS: mesma entrada => mesma saída (a prova A roda em Node).
 */

/* ------------------------------------------------------------------ */
/* Tipos (duck-typed — a lib nunca importa o dono de volta)            */
/* ------------------------------------------------------------------ */

/** O item de mídia como a lib o vê (LauncherMediaItem serve por duck-typing). */
export interface DurableMediaLike {
  name: string;
  size?: number;
  objectUrl?: string;
  /** Caminho absoluto em disco — durável quando DENTRO do media/ do projeto. */
  localPath?: string;
  /** [t78] identidade estável da cópia durável (gerada no renderer, persiste
   *  no índice e renasce no restore — a idempotência da re-cópia). */
  durableId?: string;
  kind?: 'video' | 'audio' | 'image' | 'other';
  durationSec?: number;
  /** [t78] proveniência: onde o arquivo vivia ANTES da cópia durável. */
  originalPath?: string;
}

/** Uma entrada do índice — o que sobrevive ao restart (spec §2/C2). */
export interface MediaIndexItem {
  id: string;
  name: string;
  kind: 'video' | 'audio' | 'image' | 'other';
  duration?: number;
  /** O caminho durável DENTRO do `<Projetos>/<proj>/media/`. */
  localPath: string;
  /** Onde o arquivo vivia antes da cópia (proveniência honesta). */
  originalPath?: string;
}

/** O registro versionado do índice (viaja NO registro v3 da timeline). */
export interface MediaIndex {
  version: 1;
  savedAt: number;
  items: MediaIndexItem[];
}

/** Por que um item precisa de cópia durável (a recusa-que-ensina da spec). */
export type DurableEnsureReason = 'sem-local-path' | 'fora-do-projeto';

/** O plano de cópia: o que falta, o que já é durável — contado honesto. */
export interface DurableMediaPlan {
  toEnsure: Array<{ item: DurableMediaLike; reason: DurableEnsureReason }>;
  /** Itens que JÁ vivem no media/ do projeto (re-cópia = no-op idempotente). */
  durable: number;
  /** Itens que a cópia NÃO pode planejar (sem localPath E sem objectUrl pra
   *  bytes) — o wiring registra no worklog, a edição NUNCA bloqueia. */
  unplannable: Array<{ name: string; cause: string }>;
}

/** O resultado do diff — o autosave só escreve quando changed === true. */
export interface MediaIndexDiff {
  changed: boolean;
  added: number;
  removed: number;
  /** ids cujo CONTEÚDO mudou (nome/kind/duração/caminho/procedência). */
  updated: number;
}

/* ------------------------------------------------------------------ */
/* Constantes (a verdade única — o wiring bebe daqui)                  */
/* ------------------------------------------------------------------ */

/** Versão do índice (parse recusa futuro — molde t62). */
export const MEDIA_INDEX_VERSION = 1;

/** [t78/A1.2] O teto honesto da cópia por BYTES via IPC: blob puro acima
 *  disso não atravessa a ponte (gameplay de horas); a cópia é pulada com
 *  nota no worklog — nunca bloqueia a edição. O caminho `sourcePath`
 *  (copyFile no main) NÃO paga este teto. */
export const DURABLE_MAX_BYTES = 512 * 1024 * 1024;

/* ------------------------------------------------------------------ */
/* FNV-1a (gêmeo da eyes lib — estável entre sessões, zero dependência) */
/* ------------------------------------------------------------------ */

function fnv1a(str: string): string {
  let h = 0x811c9dc5 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/** id determinístico para o item durável SEM durableId (o caso exótico:
 *  localPath já dentro do media/ sem id — a re-serialização é estável). */
export function deriveDurableId(item: DurableMediaLike): string {
  const seed = `${item.name}|${item.size ?? 0}|${item.durationSec ?? 0}|${item.kind ?? ''}`;
  return `dur-${fnv1a(seed)}`;
}

/* ------------------------------------------------------------------ */
/* O plano de cópia (spec §2/C2 — planDurableMedia)                    */
/* ------------------------------------------------------------------ */

/**
 * Planeja a cópia durável da biblioteca: quem precisa de cópia (e POR QUÊ),
 * quem já é durável (no-op) e quem não é planejável (nota honesta). A lib é
 * PURA: saber se um caminho vive no `media/` do projeto é o predicado
 * `isDurablePath` INJETADO por quem fala com o main (molde relógio do t62).
 */
export function planDurableMedia(
  items: readonly DurableMediaLike[],
  opts: { isDurablePath: (p: string) => boolean },
): DurableMediaPlan {
  const toEnsure: DurableMediaPlan['toEnsure'] = [];
  const unplannable: DurableMediaPlan['unplannable'] = [];
  let durable = 0;
  for (const item of items ?? []) {
    const p = typeof item.localPath === 'string' ? item.localPath : '';
    if (p && opts.isDurablePath(p)) {
      durable += 1; // já vive no media/ do projeto — re-cópia é no-op
      continue;
    }
    if (p) {
      toEnsure.push({ item, reason: 'fora-do-projeto' }); // cópia barata (sourcePath)
      continue;
    }
    if (item.objectUrl) {
      toEnsure.push({ item, reason: 'sem-local-path' }); // bytes do blob registrado
      continue;
    }
    unplannable.push({
      name: item.name,
      cause: 'sem localPath e sem objectUrl — não há de onde copiar (a edição segue viva na sessão)',
    });
  }
  return { toEnsure, durable, unplannable };
}

/* ------------------------------------------------------------------ */
/* O índice (serialize / parse / diff)                                 */
/* ------------------------------------------------------------------ */

/**
 * Serializa a biblioteca no índice v1: entram SÓ os itens DURÁVEIS (localPath
 * dentro do media/ do projeto) — o índice é "o que pode renascer". O id é o
 * `durableId` do item quando existe (o caminho da idempotência) e o hash
 * determinístico quando não (estável entre saves). `nowMs` injetável — a
 * prova é determinística, o runtime usa Date.now (régua da casa).
 */
export function serializeMediaIndex(
  items: readonly DurableMediaLike[],
  opts: { isDurablePath: (p: string) => boolean; nowMs: number },
): MediaIndex {
  const out: MediaIndexItem[] = [];
  for (const item of items ?? []) {
    const p = typeof item.localPath === 'string' ? item.localPath : '';
    if (!p || !opts.isDurablePath(p)) continue; // sem cópia durável => fora do índice (órfão honesto no restore, como sempre)
    const kind: MediaIndexItem['kind'] =
      item.kind === 'video' || item.kind === 'audio' || item.kind === 'image' ? item.kind : 'other';
    const entry: MediaIndexItem = {
      id: item.durableId ?? deriveDurableId(item),
      name: item.name,
      kind,
      ...(typeof item.durationSec === 'number' && Number.isFinite(item.durationSec) && item.durationSec > 0
        ? { duration: item.durationSec }
        : {}),
      localPath: p,
    };
    if (typeof item.originalPath === 'string' && item.originalPath && item.originalPath !== p) {
      entry.originalPath = item.originalPath;
    }
    out.push(entry);
  }
  return { version: MEDIA_INDEX_VERSION, savedAt: opts.nowMs, items: out };
}

/** Forma mínima de uma entrada VÁLIDA — qualquer item fora da forma reprova
 *  o índice INTEIRO (corrompido = null, nunca meia-biblioteca — molde t62). */
function isValidIndexItem(x: unknown): x is MediaIndexItem {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.id === 'string' && o.id.length > 0 &&
    typeof o.name === 'string' && o.name.length > 0 &&
    typeof o.localPath === 'string' && o.localPath.length > 0 &&
    (o.kind === 'video' || o.kind === 'audio' || o.kind === 'image' || o.kind === 'other') &&
    (o.duration === undefined || (typeof o.duration === 'number' && Number.isFinite(o.duration) && o.duration > 0)) &&
    (o.originalPath === undefined || typeof o.originalPath === 'string')
  );
}

/**
 * Parse DEFENSIVO do índice: null em ausência, JSON inválido, versão
 * desconhecida (futura) ou forma corrompida. NADA é restaurado pela metade —
 * o caller segue o caminho de órfão honesto (molde loadHarnessTimeline).
 */
export function parseMediaIndex(raw: unknown): MediaIndex | null {
  if (!raw || typeof raw !== 'object') return null;
  try {
    const o = raw as Record<string, unknown>;
    if (o.version !== MEDIA_INDEX_VERSION) return null;
    if (typeof o.savedAt !== 'number' || !Number.isFinite(o.savedAt)) return null;
    if (!Array.isArray(o.items)) return null;
    if (!o.items.every(isValidIndexItem)) return null;
    return { version: MEDIA_INDEX_VERSION, savedAt: o.savedAt, items: o.items as MediaIndexItem[] };
  } catch {
    return null;
  }
}

/** Assinatura de conteúdo de uma entrada (o diff compara isto, não a ordem). */
function itemSignature(it: MediaIndexItem): string {
  return JSON.stringify([it.name, it.kind, it.duration ?? null, it.localPath, it.originalPath ?? null]);
}

/**
 * O diff que mata o churn (spec §2/C2): compara por id — adições, remoções e
 * MUDANÇAS DE CONTEÚDO. `changed === false` => o autosave debounced NÃO
 * regrava o registro (o savedAt não re-aniversa em salvamento-sem-mudança).
 */
export function diffMediaIndex(
  saved: readonly MediaIndexItem[] | null | undefined,
  current: readonly MediaIndexItem[],
): MediaIndexDiff {
  const byId = new Map<string, MediaIndexItem>();
  for (const it of saved ?? []) byId.set(it.id, it);
  const cur = new Map<string, MediaIndexItem>();
  for (const it of current ?? []) cur.set(it.id, it);
  let added = 0;
  let removed = 0;
  let updated = 0;
  for (const [id, it] of cur) {
    const prev = byId.get(id);
    if (!prev) added += 1;
    else if (itemSignature(prev) !== itemSignature(it)) updated += 1;
  }
  for (const id of byId.keys()) if (!cur.has(id)) removed += 1;
  return { changed: added > 0 || removed > 0 || updated > 0, added, removed, updated };
}
