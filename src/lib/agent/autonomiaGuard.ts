/* ------------------------------------------------------------------ */
/* [t65/C2] autonomiaGuard — a régua da PONTE AUTÔNOMA em LIB PURA.    */
/* ------------------------------------------------------------------ */
/**
 * Tudo o que decide "o que a IA montadora pode" vive AQUI, puro: zero
 * React, zero DOM, zero storage, zero relógio — o toolExecutor (renderer)
 * consome a MESMA régua que a prova `verify-t65-ponte-autonoma.mjs`
 * exercita em Node puro (molde pastaGuard do t60 / skillPackage do t55:
 * determinística, Node-safe, sem dependências).
 *
 * O contrato de quem chama (spec docs/spec-t65-ponte-autonoma.md, §2-§7):
 * - `resolveMediaByName` — o NOME é o contrato da biblioteca (d1/§2.1):
 *   match exato, recusa que ensina com candidatos, ambiguidade declarada;
 * - `trackForKind`/`compatibleTrack` — routing POR TIPO e a compatibilidade
 *   declarada (d1/§2.2): incompatível = recusa honesta, NUNCA redireção
 *   silenciosa (a IA decide, o guard declara);
 * - `findHarnessSlot` — o posicionamento canônico (d1/§2.3, molde
 *   `findFreeSlot` do store): nunca empilha, espaço livre mais próximo;
 * - `buildHarnessClip` — o clipe novo com `mediaKind` SEMPRE preenchido
 *   (a lição da ferida `AgentHarnessWorkspace.ts:388` aplicada no nascimento);
 * - `resolveFolderInGrant` — folder_path DENTRO da concessão ativa (d2/§3.1,
 *   reexport vivo da régua pastaGuard — defesa em profundidade idem);
 * - `resolveFolderInConcession` — [t68/d2] a concessão ESTENDIDA: dentro
 *   da pasta OU de uma raiz de busca-fora autorizada pelo dono (nada fora
 *   sem a concessão acesa — a recusa ensina o gesto);
 * - `quantize10` — o progresso na régua do dono (d6/§7.1): 10 em 10,
 *   100 SÓ quando concluiu de verdade;
 * - `revalidatePlanTargets` — o plano-fantasma morre (d4/§5): nenhum alvo
 *   resolve → rejected UMA vez com motivo; alguns → nota e segue;
 * - `lateResultNote` — o limbo do #158 morre (d6/§7.2): o job `late`
 *   carrega o resultado preservado, servido na próxima leitura.
 */

import {
  canonicalize,
  containingRoot,
  isInsideGrant,
  safeRelPath,
} from './pastaGuard';

/* ------------------------------------------------------------------ */
/* d1 — resolução de mídia por NOME (o contrato da sessão)             */
/* ------------------------------------------------------------------ */

/** O item de mídia que o executor enxerga (subconjunto de LauncherMediaItem). */
export interface AutonomousMediaLike {
  name: string;
  kind?: 'video' | 'audio' | 'image' | 'other';
  durationSec?: number;
  objectUrl?: string;
}

export type MediaResolution =
  | { ok: true; media: AutonomousMediaLike; index: number }
  | { ok: false; reason: 'empty' | 'not-found' | 'ambiguous'; candidates: string[]; note: string };

/**
 * Resolve `media_name` na biblioteca DA SESSÃO. NOME = contrato (spec §2.1):
 * - vazio → recusa ensinando o formato;
 * - sem match → recusa com os CANDIDATOS (até 12) — a IA corrige na hora;
 * - 2+ homônimos → recusa de ambiguidade pedindo o nome com subpasta
 *   (os nomes repetidos são listados para desambiguação).
 */
export function resolveMediaByName(
  mediaName: string,
  library: ReadonlyArray<AutonomousMediaLike>,
): MediaResolution {
  const wanted = String(mediaName || '').trim();
  if (!wanted) {
    return {
      ok: false,
      reason: 'empty',
      candidates: [],
      note: 'Informe media_name exato como aparece na sua biblioteca (o mesmo nome do meu contexto de turno).',
    };
  }
  if (!library.length) {
    return {
      ok: false,
      reason: 'not-found',
      candidates: [],
      note: 'Biblioteca vazia — importe primeiro (media_import_local_folder com folder_path dentro da pasta concedida).',
    };
  }
  const exact = library.map((m, i) => ({ m, i })).filter((x) => x.m.name === wanted);
  if (exact.length === 1) return { ok: true, media: exact[0].m, index: exact[0].i };
  if (exact.length > 1) {
    return {
      ok: false,
      reason: 'ambiguous',
      candidates: exact.map((x) => x.m.name),
      note: `"${wanted}" aparece ${exact.length}× na biblioteca (arquivos homônimos). Remova a duplicata ou importe com nome único.`,
    };
  }
  // [v1.7.7/campo] teto de candidatos 12→40: o campo gastou ~6 chamadas
  // só descobrindo nomes exatos de arquivo (biblioteca de 17 mídias e a
  // lista parava em 12 — os nomes de baixo do alfabeto nunca apareciam).
  // 40 cobre a biblioteca de uma sessão real de Shorts sem estourar o
  // result (nomes ~60-90 chars ⇒ <4 KB).
  const candidates = library.slice(0, 40).map((m) => m.name);
  return {
    ok: false,
    reason: 'not-found',
    candidates,
    note: `"${wanted}" não está na biblioteca desta sessão. Candidatos: ${candidates.join(', ')}.`,
  };
}

/* ------------------------------------------------------------------ */
/* d1 — routing de track POR TIPO e compatibilidade declarada           */
/* ------------------------------------------------------------------ */

/** As 5 tracks estruturais do harness (spec §2, TRACK_NAMES do bridge). */
export const HARNESS_TRACK_IDS = ['V1', 'V2', 'T1', 'A1', 'A2'] as const;
export type HarnessTrackId = (typeof HARNESS_TRACK_IDS)[number];

/** trackIndex do harness por id (0/1 vídeo · 2 texto · 3/4 áudio). */
export const HARNESS_TRACK_INDEX: Record<HarnessTrackId, number> = {
  V1: 0,
  V2: 1,
  T1: 2,
  A1: 3,
  A2: 4,
};

export type HarnessMediaKind = 'video' | 'image' | 'audio';

/**
 * O track DEFAULT para o kind (spec §2.2 — antecipa a régua da t67-d1):
 * vídeo→V1 (principal), imagem→V2 (sobreposição), áudio→A1 (trilha).
 */
export function trackForKind(kind: HarnessMediaKind): HarnessTrackId {
  if (kind === 'audio') return 'A1';
  if (kind === 'image') return 'V2';
  return 'V1';
}

/**
 * Compatibilidade DECLARADA kind↔track (molde `dropMediaAt` do store):
 * vídeo-track aceita vídeo/imagem; áudio-track aceita áudio; texto-track
 * não recebe mídia de arquivo (é das legendas/captions — irmãs delas).
 */
export function compatibleTrack(kind: HarnessMediaKind, track: HarnessTrackId): boolean {
  if (track === 'V1' || track === 'V2') return kind === 'video' || kind === 'image';
  if (track === 'A1' || track === 'A2') return kind === 'audio';
  return false; // T1: território das legendas
}

/** A recusa que ensina quando o track pedido não casa com o kind. */
export function trackMismatchNote(kind: HarnessMediaKind, track: HarnessTrackId): string {
  const right = trackForKind(kind);
  return (
    `track "${track}" não recebe ${kind} (${track === 'T1' ? 'T1 é das legendas' : 'vídeo-track aceita vídeo/imagem, áudio-track aceita áudio'}). ` +
    `Peça track "${right}" — ou omita o track e eu derivo pelo tipo.`
  );
}

/* ------------------------------------------------------------------ */
/* d1 — posicionamento canônico (nunca empilha)                         */
/* ------------------------------------------------------------------ */

/** O clipe do harness que o executor enxerga (subconjunto de HarnessClip). */
export interface HarnessClipLike {
  id: string;
  trackIndex: number;
  startSec: number;
  durationSec: number;
}

export interface SlotResult {
  start: number;
  moved: boolean;
  note: string;
}

/**
 * O espaço livre mais próximo na track que caiba `dur` (spec §2.3, molde
 * `findFreeSlot` do store.ts:145 — o ant "só em cima, embaixo ou entre
 * clipes"). Nada de empilhar: o ponto pedido ocupado → vão mais próximo.
 */
export function findHarnessSlot(
  clips: ReadonlyArray<HarnessClipLike>,
  trackIndex: number,
  want: number,
  dur: number,
): SlotResult {
  const sorted = clips
    .filter((c) => c.trackIndex === trackIndex)
    .sort((a, b) => a.startSec - b.startSec);
  const gaps: { g0: number; g1: number }[] = [];
  let cursor = 0;
  for (const c of sorted) {
    if (c.startSec > cursor + 0.001) gaps.push({ g0: cursor, g1: c.startSec });
    cursor = Math.max(cursor, c.startSec + c.durationSec);
  }
  gaps.push({ g0: cursor, g1: Infinity });
  let best: { start: number; dist: number } | null = null;
  for (const g of gaps) {
    if (g.g1 - g.g0 < dur - 0.001) continue;
    const s = Math.max(g.g0, Math.min(want, g.g1 - dur));
    const dist = Math.abs(s - want);
    if (!best || dist < best.dist - 0.001) best = { start: s, dist };
  }
  const clampedWant = Math.max(0, want);
  if (best) {
    const start = Math.max(0, best.start);
    const moved = Math.abs(start - clampedWant) > 0.01;
    return {
      start,
      moved,
      note: moved ? `start ${start.toFixed(2)}s (pedido ${clampedWant.toFixed(2)}s — clipes ocupavam o ponto; nunca empilho)` : `start ${start.toFixed(2)}s`,
    };
  }
  // track lotada (clipes coladíssimos): fim da track — declarado, nunca mudo
  return {
    start: cursor,
    moved: true,
    note: `start ${cursor.toFixed(2)}s (pedido ${clampedWant.toFixed(2)}s — track sem vão que caiba ${dur.toFixed(2)}s; anexei no fim)`,
  };
}

/**
 * O NOVO clipe do harness (spec §2.2): `mediaKind` SEMPRE preenchido, id
 * determinístico-suficiente pro caller, duração honesta (real medida;
 * imagem sem duração → 4.8s do molde dropMediaAt; sem medida → declarada).
 */
export function buildHarnessClip(opts: {
  id: string;
  name: string;
  mediaKind: HarnessMediaKind;
  trackIndex: number;
  startSec: number;
  durationSec: number;
  mediaUrl?: string;
  inPointSec?: number;
  outPointSec?: number;
}): {
  id: string;
  name: string;
  trackIndex: number;
  startSec: number;
  durationSec: number;
  mediaUrl?: string;
  mediaKind: HarnessMediaKind;
  inPoint: number;
  outPoint: number;
  color: string;
} {
  return {
    id: opts.id,
    name: opts.name,
    trackIndex: opts.trackIndex,
    startSec: opts.startSec,
    durationSec: opts.durationSec,
    mediaUrl: opts.mediaUrl,
    mediaKind: opts.mediaKind,
    inPoint: Math.max(0, opts.inPointSec ?? 0),
    // [t90/P0] o trecho termina onde COMEÇA + a duração na fonte (antes o
    // outPoint default ignorava o inPoint e dizia que o clipe lia 0..dur).
    outPoint: opts.outPointSec ?? Math.max(0, opts.inPointSec ?? 0) + opts.durationSec,
    color: opts.trackIndex === 0 ? 'clip-v1' : opts.trackIndex === 1 ? 'clip-v2' : 'clip-a1',
  };
}

/** Duração honesta da mídia pro clipe (spec §2: 4.8s de imagem, molde store). */
export function clipDurationFor(media: AutonomousMediaLike): { durationSec: number; measured: boolean; note: string } {
  if (media.kind === 'image') {
    return { durationSec: 4.8, measured: true, note: '4.8s (default de imagem)' };
  }
  if (typeof media.durationSec === 'number' && media.durationSec > 0) {
    return { durationSec: media.durationSec, measured: true, note: `${media.durationSec.toFixed(2)}s medidos` };
  }
  return {
    durationSec: 30,
    measured: false,
    note: '30s DEFAULT — duração NÃO medida (importe com media_import_local_folder para medir de verdade)',
  };
}

/* ------------------------------------------------------------------ */
/* d2 — folder_path DENTRO da concessão ativa                           */
/* ------------------------------------------------------------------ */

export type FolderInGrantResult =
  | { ok: true; relPath: string | null; isGrantRoot: boolean }
  | { ok: false; reason: 'no-grant' | 'outside' | 'invalid'; note: string };

/**
 * Resolve um folder_path (arquivo OU diretório) contra a concessão ATIVA
 * (spec §3.1 — `pasta_status` é a fonte). Defesa em profundidade: usa a
 * MESMA régua da pastaGuard (canonicalize + isInsideGrant + safeRelPath).
 * FORA da concessão → recusa com a fronteira declarada (nunca silêncio).
 */
export function resolveFolderInGrant(folderPath: string, grantedPath: string | null): FolderInGrantResult {
  if (!grantedPath) {
    return {
      ok: false,
      reason: 'no-grant',
      note: 'Nenhuma pasta concedida nesta sessão — peça ao dono o ÍCONE DE PASTA no canto do chat (ou o atalho /pasta; a concessão é sempre gesto dele). Alternativa explícita: use_dialog:true abre o diálogo nativo.',
    };
  }
  const candidate0 = String(folderPath || '').trim();
  if (!candidate0) {
    return { ok: false, reason: 'invalid', note: 'folder_path vazio — informe o caminho DENTRO da pasta concedida (ou use_dialog:true para o diálogo nativo).' };
  }
  // [v1.7.11/campo] RELATIVO resolve contra a raiz da concessão ANTES do
  // canonicalize — o teste de campo provou o beco: o contexto da ponte mostra
  // só o BASENAME da concessão ("Galaxycut past") e a recusa dizia que a
  // PRÓPRIA concessão estava "fora" dela mesma. Agora "Galaxycut past" → a
  // raiz, "Personagem" → raiz/Personagem. Caminho absoluto (ou drive) segue
  // como sempre foi — nada muda pra quem já usa o absoluto.
  let candidate = candidate0;
  // [t88/P2] O NOME DA PRÓPRIA CONCESSÃO (e o ".") resolvem a RAIZ: o
  // campo reproduziu que o nome da concessão precisava virar "." pra passar
  // (P2 da rodada v1.7.11). O basename da concessão é a MESMA pasta — tratá-
  // lo como tal é a verdade, não um atalho.
  const grantBase = grantedPath.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? '';
  const ehNomeDaConcessao =
    candidate0 === '.' ||
    (grantBase.length > 0 && candidate0 === grantBase);
  if (ehNomeDaConcessao) {
    return { ok: true, relPath: null, isGrantRoot: true };
  }
  if (candidate.startsWith('/') !== true && /^[a-zA-Z]:[\\/]/.test(candidate) !== true) {
    candidate = `${grantedPath.replace(/[\\/]+$/, '')}/${candidate.replace(/^[\\/]+/, '')}`;
  }
  const c = canonicalize(candidate);
  const g = canonicalize(grantedPath);
  if (!isInsideGrant(g, c)) {
    return {
      ok: false,
      reason: 'outside',
      note: `"${candidate0}" está FORA da concessão ativa (${grantedPath}). Importe de dentro dela — a fronteira é o gesto do dono. Dica: caminho relativo resolve contra a raiz (ex.: "Personagem" = ${grantedPath}/Personagem).`,
    };
  }
  if (c === g) return { ok: true, relPath: null, isGrantRoot: true };
  // relPath seguro (o guarda `..`/drive da pastaGuard — defesa em profundidade)
  const rel = safeRelPath(c.slice(g.length + 1));
  if (!rel) return { ok: false, reason: 'invalid', note: `Caminho inválido dentro da concessão: "${candidate}".` };
  return { ok: true, relPath: rel, isGrantRoot: false };
}

/* ------------------------------------------------------------------ */
/* [t68/d2] a concessão ESTENDIDA — concessão OU raízes de busca-fora   */
/* ------------------------------------------------------------------ */

export type FolderInConcessionResult =
  | { ok: true; scope: 'grant'; relPath: string | null; isGrantRoot: boolean }
  | { ok: true; scope: 'outside'; root: string; relPath: string; absPath: string }
  | { ok: false; reason: 'no-grant' | 'outside' | 'invalid' | 'folder-outside'; note: string };

/**
 * [t68/d2] Resolve um folder_path contra a concessão INTEIRA: a pasta
 * concedida (a rota 2 da t65, intocada) OU, se — e SÓ se — a busca-fora
 * estiver ACESA (raízes não vazias), um ARQUIVO específico dentro de uma
 * raiz autorizada pelo dono. Fora de ambos → recusa que ensina o gesto
 * (ativar a busca-fora no ícone de pasta) — NADA de leitura fora sem a
 * concessão acesa. Pasta (diretório) fora da concessão → recusa
 * `folder-outside`: a busca-fora é de ARQUIVO por nome/caminho, nunca
 * varredura de pasta estranha (a fronteira honesta da spec t68 §d2).
 */
export function resolveFolderInConcession(
  folderPath: string,
  grantedPath: string | null,
  searchRoots: readonly string[]
): FolderInConcessionResult {
  // 1) a concessão de SEMPRE primeiro (byte a byte a régua da t65)
  const inGrant = resolveFolderInGrant(folderPath, grantedPath);
  if (inGrant.ok === true) {
    return { ok: true, scope: 'grant', relPath: inGrant.relPath, isGrantRoot: inGrant.isGrantRoot };
  }
  if (inGrant.reason !== 'outside') {
    // no-grant/invalid: a concessão-base não existe ou o caminho é inválido —
    // a busca-fora é NÍVEL da concessão, não substituto dela
    return inGrant;
  }

  // 2) busca-fora: SÓ com raízes autorizadas (concessão acesa)
  const candidate = String(folderPath || '').trim();
  const roots = (searchRoots ?? []).filter(Boolean);
  if (!roots.length) {
    return {
      ok: false,
      reason: 'outside',
      note:
        `"${candidate}" está fora da concessão ativa${grantedPath ? ` (${grantedPath})` : ''}. ` +
        'A busca-fora está DESLIGADA — o dono ativa no ícone de pasta do chat (ou /pasta) escolhendo as pastas onde eu posso procurar.',
    };
  }
  const root = containingRoot(roots, candidate);
  if (!root) {
    return {
      ok: false,
      reason: 'outside',
      note:
        `"${candidate}" está fora da concessão ativa e das raízes de busca-fora autorizadas (${roots.join(', ')}). ` +
        'A fronteira é sempre o gesto do dono — peça a pasta certa ou uma nova raiz.',
    };
  }

  // 3) dentro de uma raiz: ARQUIVO de mídia por caminho (a busca-fora é
  // descoberta+import de arquivo, não varredura de pasta estranha)
  const c = canonicalize(candidate);
  const r = canonicalize(root);
  if (c === r) {
    return {
      ok: false,
      reason: 'folder-outside',
      note: `A própria raiz "${candidate}" não se importa (pasta). Nas raízes de busca-fora eu importo ARQUIVO específico por caminho — use pasta_list_media com search_outside para achar mídia por nome nelas.`,
    };
  }
  const rel = safeRelPath(c.slice(r.length + 1));
  if (!rel) {
    return { ok: false, reason: 'invalid', note: `Caminho inválido dentro da raiz de busca: "${candidate}".` };
  }
  return { ok: true, scope: 'outside', root: r, relPath: rel, absPath: c };
}

/* ------------------------------------------------------------------ */
/* d6 — progresso quantizado 10-em-10 (a régua do dono)                 */
/* ------------------------------------------------------------------ */

/**
 * Quantiza o progresso de 10 em 10 (spec §7.1, palavras do dono: "ver só
 * de 10 em 10 até o 100 caso queira verificar"). 100 SÓ quando concluiu
 * DE VERDADE — o parâmetro `done` decide; nunca 100 durante o trabalho.
 */
export function quantize10(pct: number, done = false): number {
  const p = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  if (done) return 100;
  const q = Math.floor(p / 10) * 10;
  return q >= 100 ? 90 : q;
}

/** O rótulo honesto do job pro ponte_status (spec §7.1). */
export interface PonteJobView {
  id: number;
  action: string;
  label?: string;
  progressPct?: number;
  state: 'running' | 'done' | 'late';
  startedAtMs?: number;
  doneAtMs?: number;
}

/**
 * Jobs do ponte_status: os `running` com progresso QUANTIZADO; os
 * concluídos/late ROTACIONAM (últimos 20 — régua bounded do dedup).
 */
export function jobViewsForStatus(
  jobs: ReadonlyArray<PonteJobView>,
  limit = 20,
): PonteJobView[] {
  const running = jobs.filter((j) => j.state === 'running');
  const finished = jobs.filter((j) => j.state !== 'running').slice(-limit);
  return [...running, ...finished].slice(-Math.max(limit, running.length));
}

/**
 * A nota do resultado tardio (spec §7.2 — o limbo do #158 morre): o job
 * `late` declara QUE concluiu depois do teto e ONDE o resultado está.
 */
export function lateResultNote(jobId: number, summary: string): string {
  const s = String(summary || '(sem sumário)');
  return `job #${jobId} concluiu DEPOIS do teto — resultado preservado: ${s}`;
}

/* ------------------------------------------------------------------ */
/* d4 — o plano-fantasma morre (revalidação de alvos)                   */
/* ------------------------------------------------------------------ */

/** O passo do plano que o guard enxerga (subconjunto de AgentPlanStep). */
export interface PlanStepLike {
  n: number;
  tool: string;
  target?: string;
  state: string;
}

export interface PlanRevalidation {
  verdict: 'dead' | 'partial' | 'alive';
  note: string;
  unresolved: number[];
}

/**
 * Revalida os alvos de um plano RESTAURADO de sessão morta (spec §5.2):
 * um passo-alvo resolve se algum clipe/mídia atual casa com o texto do
 * target (match de nome, molde resolveMediaByName). Chama-se UMA vez,
 * na primeira consulta de guard pós-restore.
 * - `dead`   → nenhum alvo resolve: o plano vira `rejected` com motivo
 *              honesto (a cobrança 3× morre — é UM veredito, não loop);
 * - `partial`→ alguns resolvem: segue com nota; os não-resolvidos ficam
 *              em recusa honesta até re-proposta;
 * - `alive`  → tudo resolve: `restoredSession` limpa, plano segue.
 */
export function revalidatePlanTargets(
  steps: ReadonlyArray<PlanStepLike>,
  currentNames: ReadonlyArray<string>,
): PlanRevalidation {
  const pending = steps.filter((s) => s.state === 'pending' || s.state === 'running' || s.state === 'failed');
  const targeted = pending.filter((s) => typeof s.target === 'string' && s.target.trim().length > 0);
  if (!targeted.length) {
    return { verdict: 'alive', note: 'plano restaurado sem alvos nominais pendentes — segue valendo', unresolved: [] };
  }
  const names = currentNames.map((n) => String(n || '').toLowerCase());
  const unresolved: number[] = [];
  for (const s of targeted) {
    const t = String(s.target).toLowerCase().trim();
    const hit = names.some((n) => n === t || n.includes(t) || t.includes(n));
    if (!hit) unresolved.push(s.n);
  }
  if (unresolved.length === targeted.length) {
    return {
      verdict: 'dead',
      note: `plano de sessão anterior — NENHUM alvo existe mais (${unresolved.length} passos órfãos: ${unresolved.join(', ')}). Re-proponha com plan_propose; os passos pendentes não serão mais cobrados.`,
      unresolved,
    };
  }
  if (unresolved.length > 0) {
    return {
      verdict: 'partial',
      note: `plano de sessão anterior: alvos ${unresolved.join(', ')} não existem mais — esses passos ficarão em recusa honesta até re-proposta; o resto segue valendo.`,
      unresolved,
    };
  }
  return { verdict: 'alive', note: 'plano restaurado: todos os alvos resolvidos no estado atual', unresolved: [] };
}

/* ------------------------------------------------------------------ */
/* d6 — jobs: o estado vivo do host (para o ponteStore consumir)        */
/* ------------------------------------------------------------------ */

/** Registro de job vivo no host (a fonte do ponte_status jobs[]). */
export interface PonteJobEntry extends PonteJobView {
  /** Resultado preservado quando concluiu APÓS o teto (spec §7.2). */
  lateResult?: { summary: string; atMs: number };
}

/**
 * Registra/avança o progresso de um job (chamado pelo canal
 * reportJobProgress do executor): cria se novo, quantiza SEMPRE,
 * fecha em `done`/`late` conforme o fim.
 */
export function trackJobProgress(
  jobs: PonteJobEntry[],
  jobId: number,
  action: string,
  pct: number,
  label?: string,
): PonteJobEntry[] {
  const idx = jobs.findIndex((j) => j.id === jobId);
  if (idx >= 0) {
    const j = jobs[idx];
    if (j.state === 'running') {
      const next = { ...j, progressPct: quantize10(pct), label: label ?? j.label };
      jobs[idx] = next;
      return jobs;
    }
    return jobs; // done/late: congela (100 só quando concluiu de verdade)
  }
  jobs.push({ id: jobId, action, label, progressPct: quantize10(pct), state: 'running' });
  return jobs;
}

/** Fecha um job: `done` normal ou `late` (concluiu após o teto, resultado preservado). */
export function closeJob(
  jobs: PonteJobEntry[],
  jobId: number,
  kind: 'done' | 'late',
  lateSummary?: string,
  atMs?: number,
): PonteJobEntry[] {
  const idx = jobs.findIndex((j) => j.id === jobId);
  if (idx < 0) return jobs;
  const j = jobs[idx];
  const closed: PonteJobEntry = {
    ...j,
    state: kind,
    progressPct: 100,
    doneAtMs: atMs,
  };
  if (kind === 'late' && typeof lateSummary === 'string') {
    closed.lateResult = { summary: lateSummary, atMs: atMs ?? 0 };
  }
  jobs[idx] = closed;
  return jobs;
}

/* ------------------------------------------------------------------ */
/* [t67] TRACKS CERTOS — o modelo de faixas VIVO (espinha + extras)     */
/* spec docs/spec-t67-tracks-certos.md §4.1/§5: a espinha de 5 é        */
/* contrato; as extras nascem do timeline_add_track e sobrevivem no     */
/* restart (persistência t62 v2). PURA: zero imports, testável em Node. */
/* ------------------------------------------------------------------ */

/** Kind estrutural de uma faixa (o agrupamento da engine, store.ts:967). */
export type HarnessTrackKind = 'video' | 'text' | 'audio';

/** UMA faixa — a espinha de 5 + as extras do agente (§4.1). `muted`/`hidden`
 * são o estado vivo da barra (§5.2 — o agente declara, a UI e o export
 * bridge leem o MESMO campo: uma verdade só). */
export interface HarnessTrackDef {
  id: string;
  kind: HarnessTrackKind;
  label: string;
  muted?: boolean;
  hidden?: boolean;
}

const TRACK_KIND_LABEL: Record<HarnessTrackKind, string> = {
  video: 'Vídeo',
  audio: 'Áudio',
  text: 'Texto',
};

/**
 * A ESPINHA estrutural do harness (spec §4.1 — intocável pelo agente, §5.1):
 * os índices 0..4 são contrato de `trackIndex` (byte a byte os atuais).
 */
export function defaultHarnessTracks(): HarnessTrackDef[] {
  return [
    { id: 'V1', kind: 'video', label: 'V1 · Principal' },
    { id: 'V2', kind: 'video', label: 'V2 · Sobreposição' },
    { id: 'T1', kind: 'text', label: 'T1 · Legendas' },
    { id: 'A1', kind: 'audio', label: 'A1 · Trilha' },
    { id: 'A2', kind: 'audio', label: 'A2 · Efeitos' },
  ];
}

/** O prefixo de id por kind (a sequência V3/A3/T2… por tipo). */
function trackIdPrefix(kind: HarnessTrackKind): 'V' | 'T' | 'A' {
  return kind === 'video' ? 'V' : kind === 'text' ? 'T' : 'A';
}

/** O PRÓXIMO id livre do kind (V3, A3, T2… — continua a sequência POR kind). */
export function nextTrackId(tracks: ReadonlyArray<HarnessTrackDef>, kind: HarnessTrackKind): string {
  const prefix = trackIdPrefix(kind);
  let n = 1;
  for (const t of tracks) {
    const m = new RegExp(`^${prefix}(\\d+)$`).exec(t.id);
    if (m) n = Math.max(n, Number(m[1]));
  }
  return `${prefix}${n + 1}`;
}

/**
 * Resolve um id de faixa (case-insensitive) contra a LISTA viva — a fonte
 * ÚNICA de resolução do d2/d3/add_clip (spec §3.1): espinha → 0..4; extra
 * → índice na lista; inexistente → null (o caller recusa ensinando).
 */
export function resolveTrackId(
  trackId: string,
  tracks: ReadonlyArray<HarnessTrackDef>,
): { index: number; def: HarnessTrackDef } | null {
  const id = String(trackId || '').trim().toUpperCase();
  if (!id) return null;
  const index = tracks.findIndex((t) => t.id === id);
  return index >= 0 ? { index, def: tracks[index] } : null;
}

/** Padrão reconhecível de id de faixa (V3, A7, T2…) — o gatilho da recusa-ensina (§4.3). */
export function looksLikeTrackId(trackId: string): boolean {
  return /^[VAT]\d+$/i.test(String(trackId || '').trim());
}

export interface AddTrackResult {
  ok: boolean;
  tracks?: HarnessTrackDef[];
  track?: HarnessTrackDef;
  note: string;
}

/** add_track (§4.2): appends a faixa NOVA do kind — índice = fim da lista, zero remap. */
export function addHarnessTrack(
  tracks: ReadonlyArray<HarnessTrackDef>,
  kind: string,
  label?: string,
): AddTrackResult {
  if (kind !== 'video' && kind !== 'audio' && kind !== 'text') {
    return { ok: false, note: `kind "${String(kind)}" inválido — use 'video', 'audio' ou 'text' (a faixa nasce do agrupamento certo).` };
  }
  const id = nextTrackId(tracks, kind);
  const def: HarnessTrackDef = {
    id,
    kind,
    label: (String(label || '').trim() || `${id} · ${TRACK_KIND_LABEL[kind]}`).slice(0, 40),
  };
  return { ok: true, tracks: [...tracks, def], track: def, note: `faixa ${def.label} (kind ${kind}) criada no índice ${tracks.length}` };
}

/** O clipe mínimo que o remove/update de faixa precisa enxergar. */
export interface TrackClipLike {
  id: string;
  trackIndex: number;
}

export interface RemoveTrackResult {
  ok: boolean;
  tracks?: HarnessTrackDef[];
  clips?: TrackClipLike[];
  removedClipIds?: string[];
  note: string;
}

/**
 * remove_track COM GUARDA (spec §5.1 — a recusa EM SILÊNCIO da engine
 * store.ts:984-986 NÃO é o contrato do agente: aqui toda recusa tem CAUSA):
 * espinha não se apaga; extra com clipes exige remove_clips EXPLÍCITO;
 * última do kind fica (o agrupamento nunca fica órfão). O REMAP é honesto:
 * clipes das faixas DEPOIS da removida sobem 1 índice (uma verdade só).
 */
export function removeHarnessTrack(
  tracks: ReadonlyArray<HarnessTrackDef>,
  trackId: string,
  opts: { clips: ReadonlyArray<TrackClipLike>; removeClips?: boolean },
): RemoveTrackResult {
  const id = String(trackId || '').trim().toUpperCase();
  const idx = tracks.findIndex((t) => t.id === id);
  if (idx < 0) {
    return { ok: false, note: `Faixa "${String(trackId)}" não existe — as faixas reais: ${tracks.map((t) => t.id).join(', ')}.` };
  }
  if (idx < defaultHarnessTracks().length) {
    const extras = tracks.slice(defaultHarnessTracks().length);
    return {
      ok: false,
      note:
        `${id} é faixa ESTRUTURAL (a espinha de 5 do harness) — a estrutura mínima do projeto não se apaga. ` +
        `As extras${extras.length ? ` (${extras.map((t) => t.id).join(', ')})` : ' (nenhuma ainda)'} são removíveis quando vazias.`,
    };
  }
  const def = tracks[idx];
  const onTrack = opts.clips.filter((c) => c.trackIndex === idx);
  if (onTrack.length > 0 && opts.removeClips !== true) {
    return {
      ok: false,
      note:
        `${id} tem ${onTrack.length} clipe(s) — apagar camada cheia é destrutivo. ` +
        `Confirme com remove_clips:true (a faixa E os clipes saem juntos, os nomes ficam no worklog) ou mova-os antes com timeline_update_clip(track=...).`,
    };
  }
  const sameKind = tracks.filter((t) => t.kind === def.kind);
  if (sameKind.length <= 1) {
    return { ok: false, note: `${id} é a última faixa de ${TRACK_KIND_LABEL[def.kind]} — o agrupamento por tipo nunca fica órfão (molde da engine).` };
  }
  const next = tracks.filter((_, i) => i !== idx);
  const removedClipIds = onTrack.map((c) => c.id);
  const clips = opts.clips
    .filter((c) => c.trackIndex !== idx)
    .map((c) => (c.trackIndex > idx ? { ...c, trackIndex: c.trackIndex - 1 } : { ...c }));
  return {
    ok: true,
    tracks: next,
    clips,
    removedClipIds,
    note:
      `faixa ${id} (${def.label}) removida` +
      (removedClipIds.length ? ` com ${removedClipIds.length} clipe(s) (intenção explícita remove_clips)` : ' (vazia)') +
      ` — clipes das faixas seguintes remapeados`,
  };
}

export interface UpdateTrackResult {
  ok: boolean;
  tracks?: HarnessTrackDef[];
  note: string;
}

/**
 * update_track (§5.2 — o `toggleTrack` da engine store.ts:965 exposto com
 * SEMÂNTICA DE ATRIBUIÇÃO: o agente DECLARA o estado que quer, não um flip
 * cego): muted/hidden/label — só o que vier muda, a nota narra cada campo.
 */
export function updateHarnessTrack(
  tracks: ReadonlyArray<HarnessTrackDef>,
  trackId: string,
  patch: { muted?: boolean; hidden?: boolean; label?: string },
): UpdateTrackResult {
  const id = String(trackId || '').trim().toUpperCase();
  const idx = tracks.findIndex((t) => t.id === id);
  if (idx < 0) {
    return { ok: false, note: `Faixa "${String(trackId)}" não existe — as faixas reais: ${tracks.map((t) => t.id).join(', ')}.` };
  }
  const cur = tracks[idx];
  const changed: string[] = [];
  let def: HarnessTrackDef = { ...cur };
  // [t67] normalização: ausente (undefined) e false são o MESMO estado
  // ("não mudado") — pedir muted:false numa faixa nunca mutada é no-op
  // honesto, não uma mudança fantasma.
  const curMuted = cur.muted === true;
  const curHidden = cur.hidden === true;
  if (typeof patch.muted === 'boolean' && patch.muted !== curMuted) {
    def = { ...def, muted: patch.muted };
    changed.push(`muted=${patch.muted}`);
  }
  if (typeof patch.hidden === 'boolean' && patch.hidden !== curHidden) {
    def = { ...def, hidden: patch.hidden };
    changed.push(`hidden=${patch.hidden}`);
  }
  if (typeof patch.label === 'string' && patch.label.trim() && patch.label.trim() !== cur.label) {
    def = { ...def, label: patch.label.trim().slice(0, 40) };
    changed.push(`label="${def.label}"`);
  }
  if (!changed.length) {
    return { ok: true, tracks: [...tracks], note: `${id}: nada a mudar (muted/hidden/label já estão como pedidos)` };
  }
  const next = tracks.map((t, i) => (i === idx ? def : t));
  return { ok: true, tracks: next, note: `${id}: ${changed.join(' · ')}` };
}

/**
 * A régua de compatibilidade por CATEGORIA (spec §3.2 — o gêmeo PURO do
 * `allowedTracks` humano, TimelineCodeView:144-150): legenda→faixas de
 * texto; código TSX→vídeo; áudio→áudio; mídia vídeo/imagem→vídeo. O param
 * `track` do update_clip e o add_clip bebem DAQUI — uma verdade só.
 */
export function allowedTrackIdsForClipCategory(
  clip: {
    isCaption?: boolean;
    text?: unknown;
    mediaUrl?: string;
    tsxCode?: string;
    code?: unknown;
    mediaKind?: string;
  },
  tracks: ReadonlyArray<HarnessTrackDef>,
): string[] {
  const isCap = clip.isCaption === true || (!!clip.text && !clip.mediaUrl && !clip.tsxCode);
  const kind: HarnessTrackKind = isCap
    ? 'text'
    : clip.tsxCode || clip.code
      ? 'video'
      : clip.mediaKind === 'audio'
        ? 'audio'
        : 'video';
  return tracks.filter((t) => t.kind === kind).map((t) => t.id);
}

/** A nota honesta do destrutivo auditável (remove_clips — §5.1). */
export function removedClipsNote(names: ReadonlyArray<string>): string {
  if (!names.length) return '';
  return `clipes removidos junto com a faixa: ${names.slice(0, 8).map((n) => `"${String(n).slice(0, 32)}"`).join(', ')}${names.length > 8 ? ` (+${names.length - 8})` : ''}`;
}
