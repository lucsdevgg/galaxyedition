/* ------------------------------------------------------------------ */
/* [t60/C5] pastaStore — o estado VIVO da concessão no renderer.       */
/* ------------------------------------------------------------------ */
/**
 * Molde worklogManager/skillStore: módulo com estado em memória +
 * subscribe — a UI (PastaCard), o contexto do turno
 * (projectContextBuilder via ctx.getPastaGrant) e as tools leem o
 * MESMO sítio; quem escreve são os executores (pasta_status/list) e
 * o comando /pasta, sempre REFLETINDO o que o main respondeu (a
 * verdade da concessão mora no main — d2: nada persiste em disco).
 *
 * SEM relógio e SEM localStorage de propósito: a concessão é
 * intrinsecamente POR SESSÃO (d2) e o store não precisa de timestamp
 * pra nada — determinístico e re-executável nas provas.
 */

import type { PastaMediaEntry } from './pastaGuard';

/** O retrato que o contexto do turno e a UI leem. */
export interface PastaGrantSnapshot {
  granted: boolean;
  /** caminho absoluto da concessão (só pra EXIBIR — tools usam relPath) */
  path: string | null;
  /** nome da pasta (basename) pro header da seção */
  folderName: string | null;
  /** listagem em cache (a última que o main devolveu) */
  entries: PastaMediaEntry[];
  /** contagem de não-mídia (d5: só o número, nomes invisíveis) */
  ignoredCount: number;
  /** a listagem bateu no teto de 2000? (honestidade na seção) */
  truncated: boolean;
}

const initial: PastaGrantSnapshot = {
  granted: false,
  path: null,
  folderName: null,
  entries: [],
  ignoredCount: 0,
  truncated: false,
};

let state: PastaGrantSnapshot = initial;
const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      /* listener doente não derruba o store */
    }
  }
}

export const pastaStore = {
  get(): PastaGrantSnapshot {
    return state;
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  /** concessão concedida/revogada (reflexo do que o main respondeu) */
  setGranted(path: string | null): void {
    if (path === null) {
      state = { ...initial };
    } else {
      const base = path.split(/[\\/]/).filter(Boolean).pop() ?? path;
      state = { ...state, granted: true, path, folderName: base };
    }
    emit();
  },
  /** listagem fresca do main (pasta_list_media / /pasta Atualizar) */
  setListing(entries: PastaMediaEntry[], ignoredCount: number, truncated: boolean): void {
    state = { ...state, entries, ignoredCount, truncated };
    emit();
  },
  /** provas: reset determinístico */
  resetForTest(): void {
    state = { ...initial };
    emit();
  },
};

/** Hook-friendly: leitura por useSyncExternalStore no PastaCard. */
export function getPastaGrant(): PastaGrantSnapshot {
  return pastaStore.get();
}
