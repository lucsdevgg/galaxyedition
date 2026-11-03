/**
 * GalaxyCut AI — [t30/P3] WIRE NO EXECUTOR — a fronteira é código, não promessa.
 *
 * O C3 da diretriz: todo comando da IA-web atravessa o MESMO createToolExecutor
 * do cérebro interno — "dois cérebros, UMA superfície de edição, nunca dois
 * runtimes" (spec §0, invariante A3/líder). Este módulo é o fio entre o
 * relay-client (commit 2) e o executor real:
 *
 *   poller.step() → [bridge] → parseExternalCommand (camadas 1/3, commit 1)
 *                            → meta-ações ponte_* (protocol, dados REAIS)
 *                            → AÇÕES DE EDIÇÃO → cfg.executor(action, args)
 *                              (gates t24, orçamento do plano, snapshots t25/J7,
 *                               desvio EX3, clarificação t18 — TUDO dentro do
 *                               executor; a ponte não reimplementa NADA disso)
 *                            → resultPayload §13 + auditoria DUPLA (EX2)
 *
 * Honestidade (família t12/t13/J11 + camadas da spec):
 * - P9: ação fora da lista fixa → recusa dura do molde original + linha de
 *   auditoria + NADA executado (o executor nem é chamado);
 * - dedup por id: o lease de 120 s do relay pode REENTREGAR um comando cujo
 *   result não chegou a confirmar — reexecutar seria dupla mutação. O id já
 *   visto devolve o MESMO payload, executor ZERO vezes (invariante do §5:
 *   "nunca dupla execução — entrega exclusiva do claim");
 * - preflight: o host recusa ANTES de executar quando não há condição de
 *   rodar (turno interno em curso, ponte pausada pelo usuário) — com motivo
 *   que ENSINA (a IA reenvia; o lease cobre o erro de transporte);
 * - auditoria DUPLA (EX2): cada comando deixa a linha JSONL da ponte
 *   (camada 5, campos fixos, token sem campo) E uma decision no worklog da
 *   sessão — o MESMO lugar onde o modo interno narra, os DOIS atravessáveis
 *   na aba Memória;
 * - token NUNCA chega aqui por construção: o pareamento é estado do HOST
 *   (ponteStore) e do poller (relayClient) — o bridge não o conhece, logo
 *   não pode vazar.
 *
 * Lib PURA: zero React, zero rede, zero timers, zero storage — provável em
 * Node puro (scripts/verify-ponte-bridge.mjs, executor STUBADO).
 */

import type { ToolExecutor } from '../toolExecutor';
import {
  parseExternalCommand,
  pontePingData,
  ponteStatusData,
  ponteGetContextData,
  resultPayload,
  ponteAuditLine,
  maxCommandCharsFor,
  type PonteMode,
  type PonteResultPayload,
  type PonteRefusalKind,
  type PonteJobView,
} from './protocol';
import { buildProjectContext } from '../projectContextBuilder';

/* ------------------------------------------------------------------ */
/* Config (tudo injetável — o host decide, a lib obedece)               */
/* ------------------------------------------------------------------ */

/** Estado de link que o poller mantém (para ponte_status dizer a verdade). */
export interface PonteLinkFacts {
  lastSeenMs: number | null;
  unconfirmedResults: number;
}

export interface PonteBridgeConfig {
  /** Modo FÍSICO corrente (camada 3) — getter: o toggle do painel muda vivo. */
  mode: () => PonteMode;
  /** O MESMO produto do createToolExecutor — gates, plano e reversão dentro. */
  executor: ToolExecutor;
  /** Getters ref-frescos do t23 para o ponte_get_context (um só dono do estado). */
  getContextCtx: () => Parameters<typeof buildProjectContext>[0]['ctx'];
  /** Fatos de transporte do poller (lastSeen/nao-confirmados) pro status REAL. */
  link: () => PonteLinkFacts;
  /** [t65/d6] Jobs VIVOS do host (transcrição/export): o ponte_status serve
   *  progresso QUANTIZADO 10-em-10 e os resultados pós-teto PRESERVADOS
   *  (state 'late' + lateResult — o limbo do #158 morre). Getter: o host
   *  mantém a fonte (ponteStore/estado do hook). */
  jobs?: () => PonteJobView[];
  /** [t65/d3] Respostas do dono aos cards de clarificação da ponte — as
   *  NOVAS (não servidas) viajam INTEIRAS na seção "### Respostas do dono"
   *  do ponte_get_context; a leitura as marca servidas (entrega garantida
   *  UMA vez inteira, histórico curto capped depois). */
  clarifications?: () => {
    question: string;
    answer: string;
    cmdId: number | null;
    atMs: number;
    served: boolean;
  }[];
  /** Fecha o ciclo de entrega: chamado após servir as novas no get_context. */
  ackClarifications?: () => void;
  /** Fase da máquina de planos (t24) — a IA externa lê a aprovação daqui. */
  getPlanPhase?: () => string;
  /** Recusa operacional ANTES de executar (motivo = recusa que ensina) —
   *  null = pode rodar. Host usa para pausa (P14) e turno interno em curso. */
  preflight?: () => string | null;
  /** Camada 5: a linha JSONL (formatada por ponteAuditLine) — o host escreve. */
  auditLine: (line: string) => void;
  /** EX2: decision no worklog da sessão (o MESMO lugar do modo interno). */
  logDecision: (tool: string, reason: string) => void;
  /** Relógio injetável (prova determinística). */
  now?: () => number;
}

/** Teto de ids lembrados para dedup (molde bounded do unconfirmed: 100). */
export const PONTE_MAX_DEDUP_IDS = 100;

/* ------------------------------------------------------------------ */
/* O bridge                                                            */
/* ------------------------------------------------------------------ */

export function createPonteBridge(cfg: PonteBridgeConfig): {
  /** Executa UM comando externo (raw = corpo vindo do relay) → payload §13. */
  executeExternalCommand: (raw: string | unknown, id: number) => Promise<PonteResultPayload>;
  /** Quantos ids o dedup já serviu de memória (transporte reentregando). */
  dedupHits: () => number;
} {
  const now = cfg.now ?? (() => Date.now());
  const seen = new Map<number, PonteResultPayload>();
  let dedupServed = 0;

  function audit(entry: {
    id: number;
    action: string;
    ok: boolean;
    ts: number;
    durationMs?: number;
    refused?: PonteRefusalKind;
    error?: string;
  }): void {
    cfg.auditLine(ponteAuditLine(entry));
  }

  /**
   * Caminho de recusa: UM só lugar — audita (ok:false + refused quando é
   * gramática), narra no worklog e devolve payload §13 com o motivo honesto.
   * O executor NUNCA é chamado por aqui (P9: nada executado).
   */
  function refuse(
    id: number,
    action: string,
    error: string,
    refused: PonteRefusalKind | undefined,
    t0: number,
  ): PonteResultPayload {
    audit({ id, action, ok: false, ts: now(), refused, error, durationMs: now() - t0 });
    cfg.logDecision('ponte_recusa', `comando #${id} (${action}) recusado${refused ? ` (${refused})` : ''}: ${error}`);
    return resultPayload(id, { ok: false, error, durationMs: now() - t0 });
  }

  async function executeExternalCommand(raw: string | unknown, id: number): Promise<PonteResultPayload> {
    const t0 = now();

    // dedup por id (lease do relay reentrega; NUNCA dupla execução)
    const cached = seen.get(id);
    if (typeof cached !== 'undefined') {
      dedupServed += 1;
      return cached;
    }

    // [v1.7.11/campo] gramática PRIMEIRO (o parse é barato e o relay já limita
    // o corpo a 64k), teto DEPOIS — porque o teto agora é POR AÇÃO: o
    // code_inject_to_timeline_track carrega tsx_code multi-KB e morria no teto
    // único de 4k ANTES do parse, obrigando o campo a cortar o deviation_reason
    // "opcional" pra caber (o beco do "code_* não aceita desvio").
    const parsed = parseExternalCommand(raw, cfg.mode(), id);
    if (parsed.ok !== true) {
      const attempted = typeof raw === 'string' || typeof raw === 'object' ? actionAttemptOf(raw) : '(desconhecida)';
      return refuse(id, attempted, parsed.error, parsed.refusal, t0);
    }
    const cmd = parsed.command;

    // limite por ação (§2 do original + emenda v1.7.11): strings gigantes
    // morrem AQUI com recusa que ensina (nada silencioso).
    const cmdCharCap = maxCommandCharsFor(cmd.action);
    if (typeof raw === 'string' && raw.length > cmdCharCap) {
      return refuse(
        id,
        cmd.action,
        `comando passa do teto de ${cmdCharCap} chars desta ação — envie args menores (tsx_code enxuto, sem comentários)`,
        'formato',
        t0,
      );
    }

    // preflight do host (pausa P14 / turno interno em curso): recusa honesta
    // ANTES de tocar o executor — o motivo ensina o reenvio.
    const pre = cfg.preflight === undefined ? null : cfg.preflight();
    if (pre !== null && typeof pre === 'string' && pre.length > 0) {
      return refuse(id, cmd.action, pre, undefined, t0);
    }

    const started = now();

    // meta-ações: leitura/status, dados REAIS do protocolo (P3/P4).
    if (parsed.meta === true) {
      let data: { [k: string]: unknown };
      if (cmd.action === 'ponte_ping') {
        data = { ...pontePingData(cfg.mode()).data };
      } else if (cmd.action === 'ponte_status') {
        const facts = cfg.link();
        data = {
          ...ponteStatusData({
            mode: cfg.mode(),
            lastSeenMs: facts.lastSeenMs,
            nowMs: now(),
            unconfirmedResults: facts.unconfirmedResults,
            jobs: cfg.jobs ? cfg.jobs() : [],
          }).data,
        };
        const phase = cfg.getPlanPhase === undefined ? undefined : cfg.getPlanPhase();
        if (typeof phase === 'string' && phase.length > 0) data.planPhase = phase;
      } else {
        // ponte_get_context = builder do t23 (P4: um só dono do estado)
        data = { ...ponteGetContextData({ ctx: cfg.getContextCtx() }).data };
        // [t65/d3] AS RESPOSTAS DO DONO — o evento estruturado: as NOVAS
        // desde a última leitura INTEIRAS (sem cap — a cura da resposta
        // truncada em 90 chars e enterrada entre 5 decisões do worklog) +
        // as 3 últimas já servidas (capped, histórico honesto). A leitura
        // marca servidas: entrega UMA vez inteira, garantida.
        const clars = cfg.clarifications ? cfg.clarifications() : [];
        if (clars.length > 0) {
          const novas = clars.filter((c) => c.served !== true);
          const servidas = clars.filter((c) => c.served === true).slice(-3);
          data.clarifications = {
            novas: novas.map((c) => ({
              pergunta: cap90(c.question),
              resposta: c.answer, // INTEIRA — sem cap (spec t65 §4.2)
              comando: c.cmdId,
              at: c.atMs,
            })),
            recentes: servidas.map((c) => cap90(`${c.question} → ${c.answer}`)),
          };
          if (novas.length > 0 && typeof cfg.ackClarifications === 'function') {
            cfg.ackClarifications();
          }
        }
      }
      const payload = resultPayload(id, { ok: true, data, durationMs: now() - started });
      audit({ id, action: cmd.action, ok: true, ts: now(), durationMs: now() - started });
      cfg.logDecision(cmd.action, `[ponte #${id}] leitura servida ao cérebro externo`);
      remember(seen, id, payload);
      return payload;
    }

    // AÇÕES DE EDIÇÃO → o MESMO executor (gates t24 + orçamento do plano +
    // snapshots t25/J7 + desvio EX3 + clarificação t18: tudo DENTRO dele).
    // [t64] o campo bulk (payload grande — ex: base64 do frame capturado)
    // viaja NO payload da ponte: a IA externa VÊ; o agentRuntime do cérebro
    // interno não o serializa (custo de token sob controle, spec t64 §5/d7).
    let outcome: { ok: boolean; summary: string; data?: unknown; bulk?: unknown };
    try {
      outcome = await cfg.executor(cmd.action, cmd.args);
    } catch (e) {
      const summary = e instanceof Error ? e.message : String(e);
      outcome = { ok: false, summary };
    }
    const durationMs = now() - started;

    if (outcome.ok === true) {
      const payload = resultPayload(id, {
        ok: true,
        data: { summary: outcome.summary, data: outcome.data, bulk: outcome.bulk },
        durationMs,
      });
      audit({ id, action: cmd.action, ok: true, ts: now(), durationMs });
      cfg.logDecision(cmd.action, `[ponte #${id}] ${outcome.summary}`);
      remember(seen, id, payload);
      return payload;
    }

    // executou e falhou honesto (gate bloqueou, honest-fail, exceção real):
    // audita SEM refused (não é gramática — é execução de verdade que disse não).
    const payload = resultPayload(id, { ok: false, error: outcome.summary, durationMs });
    audit({ id, action: cmd.action, ok: false, ts: now(), error: outcome.summary, durationMs });
    cfg.logDecision(cmd.action, `[ponte #${id}] falhou: ${outcome.summary}`);
    remember(seen, id, payload);
    return payload;
  }

  return {
    executeExternalCommand,
    dedupHits: () => dedupServed,
  };
}

/* ------------------------------------------------------------------ */
/* Auxiliares                                                          */
/* ------------------------------------------------------------------ */

/** Memória de dedup bounded (o MAIS VELHO sai — o lease limita a dor). */
function remember(seen: Map<number, PonteResultPayload>, id: number, payload: PonteResultPayload): void {
  seen.set(id, payload);
  if (seen.size > PONTE_MAX_DEDUP_IDS) {
    const oldest = seen.keys().next();
    if (oldest.done !== true) seen.delete(oldest.value);
  }
}

/** Nome da ação tentada (para a linha de auditoria de recusa) — sem throw. */
function actionAttemptOf(raw: unknown): string {
  if (typeof raw === 'string') {
    try {
      const v = JSON.parse(raw);
      if (typeof v?.action === 'string') return v.action.slice(0, 120);
      return '(desconhecida)';
    } catch {
      return '(desconhecida)';
    }
  }
  if (typeof raw === 'object' && raw !== null) {
    const a = (raw as { action?: unknown }).action;
    if (typeof a === 'string') return a.slice(0, 120);
  }
  return '(desconhecida)';
}

/** [t65/d3] Cap 90 honesto pro HISTÓRICO de respostas (as novas são inteiras). */
function cap90(text: string): string {
  const t = String(text || '');
  return t.length > 90 ? `${t.slice(0, 89)}…` : t;
}
