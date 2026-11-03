/**
 * GalaxyCut AI — [t30/P1] Protocolo do Modo Ponte (lib PURA).
 *
 * O Modo Ponte dá ao usuário SEM API key um Diretor: a IA de chat da web dele
 * (Claude/ChatGPT/Gemini…) comanda o editor pelo MESMO toolExecutor do cérebro
 * interno — dois cérebros, UMA superfície de edição, nunca dois runtimes.
 * Molde de transporte: ponte-local (MIT © 2026 MicaelSanPedro), com uma
 * diferença estrutural deliberada: o original lê/escreve o DISCO; o nosso
 * protocolo SÓ conhece o editor — nenhuma ação de arquivo ou comando de
 * sistema existe aqui, nem como campo, nem como string (spec t30 §3,
 * fronteira PERMANENTE — verificação rg no verify-ponte-protocol.mjs).
 *
 * Esta lib é PURA: zero React, zero DOM, zero rede, zero timers, zero
 * localStorage — provável em Node puro (scripts/verify-ponte-protocol.mjs,
 * molde t23/t32). O poller (relayClient.ts) e o wire (toolExecutor) a consomem.
 *
 * Honestidade (família t12/t13/J11 + camadas da spec t30):
 * - Camada 1: lista fixa DERIVADA do registry (menos system_run_command) +
 *   3 meta-ações ponte_* — gerada, nunca escrita à mão (zero drift por
 *   construção, molde t32);
 * - Camada 3: 3 modos FÍSICOS (a IA externa não pode nem PEDIR upgrade —
 *   não existe ação de mudar modo na lista); recusa que ENSINA (P10);
 * - Camada 4: token de operador por pareamento, 1 ativo, revogável na hora
 *   (P11); o token viaja no chat da IA-web por DESIGNE — revogabilidade +
 *   auditoria são o colchão (spec §7);
 * - Camada 5: linha de auditoria com campos FIXOS — o token NÃO TEM campo,
 *   logo NUNCA aparece no log (P15);
 * - P4: ponte_get_context = buildProjectContext do t23 REAPROVEITADO —
 *   um só dono do estado do projeto, zero segundo caminho de leitura.
 */

import { GALAXYCUT_AI_TOOLS, type ToolDefinition } from '../toolsRegistry';
import { buildProjectContext, type ProjectContextResult } from '../projectContextBuilder';

/* ------------------------------------------------------------------ */
/* Camada 1 — a lista fixa (derivação viva, molde t32)                 */
/* ------------------------------------------------------------------ */

/**
 * Tools do registry EXCLUÍDAS da ponte. `system_run_command` é exclusiva do
 * cérebro interno: a IA externa não ganha shell nem por trás de nome bonito.
 * [t60/Emenda A do GO] As 4 da PASTA DO AGENTE são INTERNAL-ONLY também: a
 * concessão de UMA pasta do dono é gesto do chat interno (diálogo nativo),
 * e a fronteira da spec t60 §7.6 decretou ponte externa SEM fs — como
 * PONTE_EDITING_ACTIONS deriva AO VIVO do registry (fotografia viva: o que
 * entrar aqui sai da lista sozinho), sem isto elas VAZARIAM pra ponte.
 */
export const PONTE_FORBIDDEN_TOOLS: readonly string[] = [
  'system_run_command',
  'pasta_status',
  'pasta_list_media',
  'pasta_import_media',
  'pasta_export_file',
];

/** Meta-ações da própria ponte — leitura/status, sempre presentes (P3/P4). */
export const PONTE_META_ACTIONS = ['ponte_ping', 'ponte_get_context', 'ponte_status'] as const;
export type PonteMetaAction = (typeof PONTE_META_ACTIONS)[number];

/** Tools de edição que a ponte expõe = registry MENOS as proibidas. */
export const PONTE_EDITING_ACTIONS: readonly string[] = GALAXYCUT_AI_TOOLS
  .map((t) => t.name)
  .filter((name) => PONTE_FORBIDDEN_TOOLS.includes(name) !== true);

/** A LISTA FIXA completa: edição + meta. O protocolo não conhece outra. */
export const PONTE_FIXED_ACTIONS: readonly string[] = [
  ...PONTE_EDITING_ACTIONS,
  ...PONTE_META_ACTIONS,
];

export function isPonteFixedAction(action: string): boolean {
  return PONTE_FIXED_ACTIONS.includes(action) === true;
}

export function isPonteMetaAction(action: string): boolean {
  return (PONTE_META_ACTIONS as readonly string[]).includes(action);
}

/* ------------------------------------------------------------------ */
/* Camada 3 — modos FÍSICOS (a troca é no app, pelo usuário)            */
/* ------------------------------------------------------------------ */

export type PonteMode = 'observar' | 'editar' | 'editar_renderizar';

export const PONTE_MODES: readonly PonteMode[] = ['observar', 'editar', 'editar_renderizar'];

export const PONTE_MODE_LABEL: Record<PonteMode, string> = {
  observar: 'Observar',
  editar: 'Editar',
  editar_renderizar: 'Editar+Renderizar',
};

/** Ação que só o 3º modo libera (export = fronteira de render, camada 3). */
export const PONTE_RENDER_ACTION = 'session_finish_and_render';

/**
 * Não existe ação de mudar modo — a escalada é FÍSICA (toggle no app).
 * Este boolean existe para o painel RENDERIZAR o motivo do bloqueio,
 * não como dado mutável: sempre true por construção da lista.
 */
export const PONTE_MODE_IS_PHYSICAL = true as const;

export function actionAllowedInMode(action: string, mode: PonteMode): boolean {
  if (isPonteMetaAction(action) === true) return true; // meta = leitura: todo modo permite
  if (mode === 'observar') return false;               // Observar: só leitura
  if (action === PONTE_RENDER_ACTION && mode === 'editar') return false; // render exige 3º modo
  return true;
}

/* ------------------------------------------------------------------ */
/* Parser do comando externo (a gramática da skill)                    */
/* ------------------------------------------------------------------ */

/** Recusa dura da camada 1 — texto herdado do original (molde de honestidade). */
export const PONTE_UNKNOWN_ACTION_MESSAGE = 'Ação desconhecida — fora da lista fixa permitida';

/** Sufixo pedagógico da recusa de modo (P10: a recusa ENSINA, pro usuário). */
export const PONTE_MODE_SUFFIX = ' — religue no app';

export interface PonteExternalCommand {
  id: number;
  action: string;
  args: Record<string, unknown>;
  ts?: number;
}

export type PonteRefusalKind = 'formato' | 'lista' | 'modo' | 'args';

export interface PonteParseOk {
  ok: true;
  command: PonteExternalCommand;
  meta: boolean;
}
export interface PonteParseFail {
  ok: false;
  refusal: PonteRefusalKind;
  error: string;
}
export type PonteParseResult = PonteParseOk | PonteParseFail;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && Array.isArray(v) !== true;
}

/**
 * Valida UM comando vindo do relay contra a gramática da ponte:
 * formato JSON {action, args?} → lista fixa (camada 1) → modo físico
 * (camada 3) → args obrigatórias do schema do registry (derivação viva).
 * NADA executa aqui: parse puro. Recusas carregam o motivo honesto.
 */
export function parseExternalCommand(raw: string | unknown, mode: PonteMode, id = 0): PonteParseResult {
  let body: unknown;
  if (typeof raw === 'string') {
    if (raw.trim().length === 0) {
      return { ok: false, refusal: 'formato', error: 'Comando vazio — o protocolo é JSON {action: string, args?: object}' };
    }
    try {
      body = JSON.parse(raw);
    } catch {
      return { ok: false, refusal: 'formato', error: 'JSON inválido — o protocolo é {action: string, args?: object}' };
    }
  } else {
    body = raw;
  }
  if (isPlainObject(body) !== true) {
    return { ok: false, refusal: 'formato', error: 'Comando deve ser objeto JSON {action, args?} — nada de array ou escalar' };
  }
  const obj = body as Record<string, unknown>;
  if (typeof obj.action !== 'string' || obj.action.length === 0) {
    return { ok: false, refusal: 'formato', error: 'Falta a ação — o corpo é {action: string, args?: object}' };
  }
  const action = obj.action;

  // Camada 1 — lista fixa: recusa dura, logada, NADA executado (P9).
  if (isPonteFixedAction(action) !== true) {
    return { ok: false, refusal: 'lista', error: `${PONTE_UNKNOWN_ACTION_MESSAGE}: ${action}` };
  }

  // args: objeto opcional (ausente = {})
  let args: Record<string, unknown> = {};
  if (typeof obj.args !== 'undefined') {
    if (isPlainObject(obj.args) !== true) {
      return { ok: false, refusal: 'args', error: `args deve ser objeto — recebi ${Array.isArray(obj.args) ? 'array' : typeof obj.args}` };
    }
    args = obj.args;
  }

  // [v1.7.11/campo] deviation_reason de NÍVEL-TOPO entra em args — o campo
  // provou que a IA externa às vezes manda o motivo fora de args (o schema
  // dele documenta o param no comando, não aninhado) e ele era descartado em
  // silêncio: o gate de plano recusava por falta de motivo que a IA JÚRA que
  // enviou. Dentro de args sempre vence (o caminho documentado).
  if (typeof obj.deviation_reason === 'string' && obj.deviation_reason.trim().length > 0 && typeof args.deviation_reason === 'undefined') {
    args = { ...args, deviation_reason: obj.deviation_reason };
  }

  // Camada 3 — modo físico: a recusa ENSINA o que fazer (P10).
  if (actionAllowedInMode(action, mode) !== true) {
    const motivo =
      action === PONTE_RENDER_ACTION
        ? 'renderização/export exige o modo Editar+Renderizar'
        : 'edição exige permissão de escrita';
    return { ok: false, refusal: 'modo', error: `modo atual: ${PONTE_MODE_LABEL[mode]} — ${motivo}${PONTE_MODE_SUFFIX}` };
  }

  // Schema do registry (derivação viva): args obrigatórias pela frente.
  const missing = missingRequiredArgs(action, args);
  if (missing.length > 0) {
    return { ok: false, refusal: 'args', error: `faltam argumentos obrigatórios de ${action}: ${missing.join(', ')}` };
  }

  const cmd: PonteExternalCommand = { id, action, args };
  if (typeof obj.ts === 'number') cmd.ts = obj.ts;
  return { ok: true, command: cmd, meta: isPonteMetaAction(action) };
}

/** Schema vivo do registry para uma ação da lista de edição. */
export function actionSchema(action: string): ToolDefinition | undefined {
  return GALAXYCUT_AI_TOOLS.find((t) => t.name === action);
}

/** Args obrigatórias ausentes, segundo o próprio registry (zero cópia na mão). */
export function missingRequiredArgs(action: string, args: Record<string, unknown>): string[] {
  if (isPonteMetaAction(action) === true) return []; // meta-ações: sem obrigatórias
  const def = actionSchema(action);
  if (def === undefined) return []; // fora do registry já caiu na camada 1 — aqui é inofensivo
  const required = def.parameters.required ?? [];
  return required.filter((k) => typeof args[k] === 'undefined' || args[k] === null);
}

/* ------------------------------------------------------------------ */
/* Camada 4 — tokens de pareamento (1 ativo, revogável na hora)         */
/* ------------------------------------------------------------------ */

export const PONTE_TOKEN_PREFIX = 'gcpt_';
export const PONTE_TOKEN_BYTES = 18; // 36 hex chars de entropia + prefixo

/** Entropia honesta: Web Crypto (Chromium/Node ≥19). Injetável p/ prova. */
export function generatePairingToken(randomHex?: (bytes: number) => string): string {
  const gen = randomHex ?? defaultRandomHex;
  return PONTE_TOKEN_PREFIX + gen(PONTE_TOKEN_BYTES);
}

function defaultRandomHex(bytes: number): string {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (typeof c?.getRandomValues !== 'function') {
    // O renderer do Electron SEMPRE tem Web Crypto; este throw é a falha
    // honesta para ambientes exóticos — nunca inventar entropia fraca.
    throw new Error('entropia indisponível: Web Crypto ausente neste ambiente');
  }
  const arr = new Uint8Array(bytes);
  c.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface PonteRevocation {
  token: string;
  atMs: number;
}

export interface PontePairingState {
  /** Token ATIVO (um por vez) ou null quando desemparelhado. */
  activeToken: string | null;
  createdAtMs: number | null;
  /** Histórico de revogações — auditoria local (o token morto fica registrado). */
  revoked: readonly PonteRevocation[];
}

export function createPairingState(): PontePairingState {
  return { activeToken: null, createdAtMs: null, revoked: [] };
}

/** Parear = revogar o anterior NA HORA (1 ativo por vez, P1/P11). */
export function activatePairing(state: PontePairingState, token: string, nowMs: number): PontePairingState {
  const revoked =
    state.activeToken !== null
      ? [...state.revoked, { token: state.activeToken, atMs: nowMs }]
      : [...state.revoked];
  return { activeToken: token, createdAtMs: nowMs, revoked };
}

/** Desemparelhar = morte imediata do token ativo (P11: comando pós = 401 no relay). */
export function revokePairing(state: PontePairingState, nowMs: number): PontePairingState {
  if (state.activeToken === null) return { ...state }; // já sem pareamento — idempotente
  return {
    activeToken: null,
    createdAtMs: null,
    revoked: [...state.revoked, { token: state.activeToken, atMs: nowMs }],
  };
}

export function isPairingTokenActive(state: PontePairingState, token: string): boolean {
  return state.activeToken !== null && state.activeToken === token;
}

export function isPairingTokenRevoked(state: PontePairingState, token: string): boolean {
  return state.revoked.some((r) => r.token === token);
}

/* ------------------------------------------------------------------ */
/* F1 — o bloco pronto para colar (o usuário nunca digita token)       */
/* ------------------------------------------------------------------ */

/** A skill hospedada no relay é o contrato da IA externa (P2). */
export const PONTE_SKILL_PATH = '/skill/galaxycut.md';

export function ponteSkillUrl(relayUrl: string): string {
  return relayUrl.replace(/\/+$/, '') + PONTE_SKILL_PATH;
}

/** O bloco de 3 linhas que o usuário cola no chat da IA-web (spec §0). */
export function buildPairingBlock(relayUrl: string, operatorToken: string): string {
  return [
    'Opere meu editor GalaxyCut-AI:',
    `1. Leia a skill: ${ponteSkillUrl(relayUrl)}`,
    `2. Relay: ${relayUrl}  ·  Token: ${operatorToken}`,
    '3. Comece com ponte_ping e depois ponte_get_context — o app mostra a luz verde.',
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* Meta-ações — dados REAIS, nada inventado (P3/P4)                    */
/* ------------------------------------------------------------------ */

export const PONTE_PROTOCOL_VERSION = '1.0.0';

/** Janela da luz verde "conectado" (15 s, molde original; spec F3). */
export const PONTE_CONNECTED_WINDOW_MS = 15_000;

export interface PontePingData {
  version: string;
  mode: PonteMode;
  modeLabel: string;
  /** Contagem VIVA da lista fixa — deriva do registry, acompanha sozinha. */
  tools: number;
  meta: number;
  /** Enunciado da fronteira: a skill externa lê isto e sabe o limite. */
  boundary: string;
}

export const PONTE_BOUNDARY_STATEMENT =
  'a ponte opera o editor: ações de arquivo e comandos de sistema não existem no protocolo';

export function pontePingData(mode: PonteMode): { ok: true; data: PontePingData } {
  return {
    ok: true,
    data: {
      version: PONTE_PROTOCOL_VERSION,
      mode,
      modeLabel: PONTE_MODE_LABEL[mode],
      tools: PONTE_EDITING_ACTIONS.length,
      meta: PONTE_META_ACTIONS.length,
      boundary: PONTE_BOUNDARY_STATEMENT,
    },
  };
}

export interface PonteStatusInput {
  mode: PonteMode;
  /** Último contato com o relay (poll bem-sucedido) ou null. */
  lastSeenMs: number | null;
  nowMs: number;
  /** Fila de resultados ainda não confirmados pelo relay (transporte honesto). */
  unconfirmedResults?: number;
  /** [t65/d6] Jobs VIVOS do host (transcrição/export): progresso QUANTIZADO
   *  de 10 em 10 (a régua do dono — "ver só de 10 em 10 até o 100"), e os
   *  que concluíram DEPOIS do teto com o resultado PRESERVADO (state 'late'
   *  + lateResult) — o limbo do #158 morre: servido aqui, nunca re-postado. */
  jobs?: PonteJobView[];
}

/** [t65/d6] A vista de UM job pro ponte_status (régua quantize10 da lib). */
export interface PonteJobView {
  id: number;
  action: string;
  label?: string;
  /** 0..90 durante (de 10 em 10); 100 SÓ quando concluiu de verdade. */
  progressPct?: number;
  state: 'running' | 'done' | 'late';
  startedAtMs?: number;
  doneAtMs?: number;
  /** presente quando concluiu APÓS o teto: o resultado preservado.
   *  [v1.7.11/campo] `data` = o payload COMPLETO (bounded) — os segments
   *  do word-sync tardio ficam utilizáveis: alimente o
   *  subtitle_apply_preset direto do ponte_status. */
  lateResult?: { summary: string; atMs: number; data?: unknown };
}

export function ponteStatusData(input: PonteStatusInput): {
  ok: true;
  data: {
    version: string;
    mode: PonteMode;
    modeLabel: string;
    relayOk: boolean;
    lastSeenMs: number | null;
    connectedWindowMs: number;
    unconfirmedResults: number;
    /** [t65/d6] os jobs vivos/fechados — o cérebro externo VÊ o progresso. */
    jobs: PonteJobView[];
  };
} {
  const relayOk = input.lastSeenMs !== null && input.nowMs - input.lastSeenMs < PONTE_CONNECTED_WINDOW_MS;
  return {
    ok: true,
    data: {
      version: PONTE_PROTOCOL_VERSION,
      mode: input.mode,
      modeLabel: PONTE_MODE_LABEL[input.mode],
      relayOk,
      lastSeenMs: input.lastSeenMs,
      connectedWindowMs: PONTE_CONNECTED_WINDOW_MS,
      unconfirmedResults: input.unconfirmedResults ?? 0,
      jobs: input.jobs ?? [],
    },
  };
}

/**
 * P4 — ponte_get_context: o output do buildProjectContext do t23, REAPROVEITADO.
 * Um só dono do estado do projeto (o builder); a IA externa lê o MESMO bloco
 * que o cérebro interno recebe por turno — mesmo frescor, mesma honestidade
 * (vazio declarado, truncamento rotulado, nada stale).
 * [t65/d5] AUDIENCE: o bloco da PONTE nasce com `audience:'ponte'` +
 * `forbiddenTools = PONTE_FORBIDDEN_TOOLS` (a lista VIVA): a seção da pasta
 * recomenda SÓ o que a ponte liberta (media_import_local_folder por
 * folder_path + timeline_add_clip) — nunca pasta_*, que a própria ponte
 * recusaria (o achado de campo da A2, spec t65 §6).
 */
export function ponteGetContextData(opts: {
  ctx: Parameters<typeof buildProjectContext>[0]['ctx'];
  budgetChars?: number;
}): { ok: true; data: { block: string; stats: ProjectContextResult['stats'] } } {
  const r = buildProjectContext({
    ctx: opts.ctx,
    budgetChars: opts.budgetChars,
    audience: 'ponte',
    forbiddenTools: PONTE_FORBIDDEN_TOOLS,
  });
  return { ok: true, data: { block: r.block, stats: r.stats } };
}

/* ------------------------------------------------------------------ */
/* Limites herdados do original (§2 da spec) + clamps honestos          */
/* ------------------------------------------------------------------ */

/** Comando externo: 4k chars (limite do original, herdado). */
export const PONTE_MAX_COMMAND_CHARS = 4_000;

/** [v1.7.11/campo] Teto por AÇÃO: code_inject_to_timeline_track carrega o
 *  TSX multi-KB (o único mutante com payload de código) e o teto único de 4k
 *  obrigava a IA externa a CORTAR o deviation_reason "opcional" pra caber —
 *  o gate de plano então recusava por falta de motivo (o beco do campo:
 *  "code_* não aceita deviation_reason"). O relay aceita até 64k de corpo
 *  (MAX_BODY do ponte-local), então 16k aqui é seguro e suficiente pro
 *  tsx_code + params de física. Todo o resto continua em 4k. */
export const PONTE_MAX_COMMAND_CHARS_CODE_INJECT = 16_000;

export function maxCommandCharsFor(action: string | undefined): number {
  return action === 'code_inject_to_timeline_track' ? PONTE_MAX_COMMAND_CHARS_CODE_INJECT : PONTE_MAX_COMMAND_CHARS;
}

/** Resultado: 150k chars (corta150k do original — aqui com RÓTULO, nunca mudo). */
export const PONTE_MAX_RESULT_CHARS = 150_000;

export interface PonteResultPayload {
  id: number;
  ok: boolean;
  data?: unknown;
  error?: string;
  durationMs?: number;
  /** true = o payload foi reduzido para caber (nunca truncamento silencioso). */
  truncated?: boolean;
}

/**
 * Envelope de resultado no formato do original (§13: idêntico de propósito),
 * com clamp honesto: se o data serializado passa do teto, vira preview
 * ROTULADO em vez de corte mudo (família J11 — nada some em silêncio).
 */
export function resultPayload(
  id: number,
  outcome: { ok: boolean; data?: unknown; error?: string; durationMs?: number },
): PonteResultPayload {
  const base: PonteResultPayload = { id, ok: outcome.ok };
  if (typeof outcome.durationMs === 'number') base.durationMs = outcome.durationMs;
  if (outcome.ok === true) {
    base.data = outcome.data;
  } else {
    base.error = outcome.error ?? 'erro não especificado';
  }
  const serialized = JSON.stringify(base.data ?? base.error ?? '');
  if (serialized.length > PONTE_MAX_RESULT_CHARS) {
    const preview = serialized.slice(0, PONTE_MAX_RESULT_CHARS - 120);
    const honestData = {
      note: `resultado truncado: ${serialized.length} chars > teto ${PONTE_MAX_RESULT_CHARS} (limite herdado do protocolo)`,
      preview,
    };
    return outcome.ok === true
      ? { ...base, data: honestData, truncated: true }
      : { ...base, error: JSON.stringify(honestData), truncated: true };
  }
  return base;
}

/* ------------------------------------------------------------------ */
/* Camada 5 — auditoria (JSONL com token NUNCA, por construção)         */
/* ------------------------------------------------------------------ */

/** Onde o host Electron escreve o log (userData do app — spec §13). */
export const PONTE_AUDIT_FILE = 'ponte-log.jsonl';

/** Rotação por tamanho (~1MB por arquivo; o host renomeia o velho). */
export const PONTE_AUDIT_MAX_BYTES = 1_000_000;

export interface PonteAuditEntry {
  id: number;
  action: string;
  ok: boolean;
  ts: number;
  durationMs?: number;
  /** Presente nas recusas (P9: tentativa fora da lista também é auditada). */
  refused?: PonteRefusalKind;
  error?: string;
}

/**
 * A linha de auditoria tem CAMPOS FIXOS: id/action/ok/ts (+durationMs,
 * refused/error quando existem). O token NÃO TEM campo no tipo — por
 * CONSTRUÇÃO: nada que entre aqui vira JSON com token, mesmo que o
 * chamador passe campos extras (P15/camada 5).
 */
export function ponteAuditLine(entry: PonteAuditEntry): string {
  const line: Record<string, unknown> = { id: entry.id, action: entry.action, ts: entry.ts };
  if (entry.ok === true) {
    line.ok = true;
  } else {
    line.ok = false;
    if (typeof entry.refused !== 'undefined') line.refused = entry.refused;
    if (typeof entry.error !== 'undefined') line.error = entry.error;
  }
  if (typeof entry.durationMs === 'number') line.durationMs = entry.durationMs;
  return JSON.stringify(line);
}

/**
 * Redação defensiva: se um texto de erro carregar o token à revelia,
 * ele morre ANTES de qualquer log/exibição (camada 5 em dobro).
 */
export function redactToken(text: string, token: string): string {
  if (typeof token !== 'string' || token.length === 0) return text;
  return text.split(token).join('«token»');
}
