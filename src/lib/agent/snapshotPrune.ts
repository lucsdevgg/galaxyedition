// [t93] PODA DOS SNAPSHOTS — o localStorage do renderer não é um cofre.
//
// O que foi medido (22/11): **1.649 snapshots** em 1.693 chaves do localStorage
// (`galaxycut_snapshot_*`). Cada snapshot é a timeline inteira em JSON: o
// navegador engasga, o "undo" fica lento e o espaço some — e nada no app avisa
// que está guardando cópias para sempre.
//
// ESTA LIB É PURA (Node-safe): a prova roda sem DOM.
export const SNAPSHOT_PREFIX = 'galaxycut_snapshot_';
export const SNAPSHOT_MAX = 40; // o que a casa guarda (o suficiente para desfazer)

/**
 * Quais chaves de snapshot sairão (as mais antigas), para sobrar no máximo
 * `max` snapshots. A ordem é pelo id — que carrega o timestamp (`snap_<ms>_<n>`).
 */
export function snapshotKeysParaRemover(chaves: string[], max = SNAPSHOT_MAX): string[] {
  const snapshots = chaves.filter((k) => k.startsWith(SNAPSHOT_PREFIX));
  if (snapshots.length <= max) return [];
  // mais recente primeiro (id tem timestamp), e o que sobra é o que sai
  const ordenados = [...snapshots].sort((a, b) => timestampDe(b) - timestampDe(a));
  return ordenados.slice(max);
}

/** O timestamp dentro do id `snap_<ms>_<n>` (0 se não houver). */
export function timestampDe(chave: string): number {
  const m = chave.match(/snap_(\d+)_/);
  return m ? Number(m[1]) : 0;
}

/**
 * Aplica a poda num Storage (localStorage do navegador ou qualquer
 * implementing de getItem/setItem/removeItem). Devolve quantas saíram.
 */
export function podarSnapshots(
  storage: { length: number; key(i: number): string | null; removeItem(k: string): void },
  max = SNAPSHOT_MAX,
): number {
  const chaves: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k) chaves.push(k);
  }
  const remover = snapshotKeysParaRemover(chaves, max);
  for (const k of remover) {
    try { storage.removeItem(k); } catch { /* storage lleno/negado: segue */ }
  }
  return remover.length;
}
