/**
 * GalaxyCut AI — [t30/P4] Store do Modo Ponte — estado de pareamento + link.
 *
 * O lugar ÚNICO de verdade da ponte no lado renderer (molde usageStore: factory
 * + singleton + subscribe; SEM timers, SEM React). Guarda:
 * - o PAREAMENTO (relay URL, token do agente, estado de revogação do token do
 *   operador, modo FÍSICO camada 3, pausa P14) — persistido no localStorage
 *   (vida do pareamento, spec §7: o token do agente mora no app e NUNCA sai);
 * - o espelho do LINK (snapshot do poller: status/lastSeen/fresh/não-conf.);
 * - a CAUDA de auditoria (últimas linhas do ponte-log.jsonl para o painel
 *   mostrar — P9: "o usuário SABE que a IA tentou");
 * - a ORIGEM do plano pendente ('ponte' quando quem propôs foi o cérebro
 *   externo — o Aprovar da UI precisa saber se dispara turno interno ou se
 *   apenas libera a máquina e a IA externa envia os passos).
 *
 * Honestidade:
 * - storage INJETÁVEL (prova = Map fake; renderer = localStorage guardado por
 *   typeof — sem storage, persistência desativa honesta, nada de erro oculto);
 * - um token ativo por vez: gerar de novo revoga o anterior NA HORA (P1/P11);
 * - a UI nunca renderiza o token do agente (ele não tem campo em estado que
 *   o painel exibe por extenso — e o bloco colável leva o do OPERADOR);
 * - P13: o fresh do poller vira aviso visível ("N descartados") que só sai
 *   da tela por.dismiss explícito — nada some em silêncio (família J11).
 */

import {
  createPairingState,
  activatePairing,
  revokePairing,
  isPairingTokenActive,
  PONTE_MODES,
  type PonteMode,
  type PontePairingState,
  type PonteJobView,
} from './protocol';
// [t65/d6] a régua do dono em lib PURA: progresso quantizado de 10 em 10
// (100 SÓ quando concluiu de verdade) — a MESMA da prova verify-t65.
import { quantize10 } from '../autonomiaGuard';

/* ------------------------------------------------------------------ */
/* Tipos públicos                                                       */
/* ------------------------------------------------------------------ */

export const PONTE_PAIRING_STORAGE_KEY = 'galaxycut_ponte_pairing';
export const PONTE_AUDIT_TAIL_MAX = 200;
/** [t65/d3] cauda de respostas do dono guardadas (as novas + histórico curto). */
export const PONTE_CLARIFICATIONS_MAX = 30;
/** [t65/d6] jobs concluídos/late retidos no ponte_status (régua bounded). */
export const PONTE_JOBS_FINISHED_MAX = 20;

/**
 * Relay DA CASA — deploy público da conta lucasgabrieldevgg (Vercel,
 * projeto ponte-galaxycut, fork github.com/lucasgabrieldevgg/ponte-local).
 * Primeiro parâgrafo da fricção-zero: o usuário abre o painel e a URL já
 * está lá — colar URL vira coisa do PASSADO (era o único campo manual que
 * restava). Quem já usa self-host mantém a escolha salva (§6 da spec t30).
 */
export const PONTE_DEFAULT_RELAY_URL = 'https://ponte-galaxycut.vercel.app';

export interface PontePairing {
  /** Relay da casa ou self-host (§6 — cidadão de 2ª classe CONSCIENTE). */
  relayUrl: string;
  /** Token app↔relay: mora no app, vida do pareamento, nunca sai dele. */
  agentToken: string | null;
  /** Token IA-web↔relay: viaja no bloco colado; 1 ativo, revogável (P11). */
  operator: PontePairingState;
  /** Modo FÍSICO da camada 3 — só muda por toggle do usuário, aqui. */
  mode: PonteMode;
  /** P14: pausa honesta — comandos chegam e são recusados com motivo. */
  paused: boolean;
}

export interface PonteLinkState {
  status: 'nunca_conectou' | 'conectado' | 'desconectado' | 'revogado';
  lastSeenMs: number | null;
  lastError: string | null;
  freshSkipped: number | null;
  unconfirmedResults: number;
  pollMs: number;
  cursor: number | null;
}

export interface PonteLastCommand {
  id: number;
  action: string;
  ok: boolean;
  atMs: number;
}

export interface PonteState {
  pairing: PontePairing;
  link: PonteLinkState | null;
  lastCommand: PonteLastCommand | null;
  auditTail: string[];
  /** Quem propôs o plano pendente — decide o comportamento do Aprovar. */
  planOrigin: 'ponte' | 'interno' | null;
  /** P13: aviso de backlog descartado no religamento (fresh=true). */
  freshNotice: { skipped: number } | null;
  /** [t65/d3] RESPOSTAS DO DONO aos cards de clarificação pedidos pela
   *  ponte — INTEIRAS (sem cap), com o comando que perguntou. O
   *  ponte_get_context serve as NOVAS desde a última leitura; o ack é o
   *  próximo comando de edição. A resposta deixa de ser uma linha de
   *  worklog truncada em 90 chars enterrada entre 5 decisões. */
  clarifications: PonteClarification[];
  /** [t65/d6] Jobs VIVOS (transcrição/export): progresso QUANTIZADO 10-em-10
   *  (a régua do dono) e os resultados pós-teto PRESERVADOS (state 'late' —
   *  o limbo do #158 morre: servidos no próximo ponte_status, nunca
   *  re-postados ao relay). Bounded (últimos 20 + os running). */
  jobs: PonteJobEntry[];
}

/** [t65/d3] Uma resposta do dono — o evento estruturado da ponte. */
export interface PonteClarification {
  id: string;
  /** a pergunta que a IA externa fez (via session_ask_clarification). */
  question: string;
  /** a resposta do dono — INTEIRA, sem cap (spec t65 §4.1). */
  answer: string;
  /** o comando da ponte que perguntou (null se o turno já fechara). */
  cmdId: number | null;
  atMs: number;
  /** true depois que o ponte_get_context serviu como NOVA ao externo. */
  served: boolean;
}

/** [t65/d6] O registro de job no host (a fonte do ponte_status jobs[]). */
export interface PonteJobEntry extends PonteJobView {
  /** resultado preservado quando concluiu APÓS o teto (spec §7.2).
   *  [v1.7.11/campo] `data` carrega o payload COMPLETO (bounded) — o campo
   *  provou que o sumário-vírgula jogava fora os segments do word-sync. */
  lateResult?: { summary: string; atMs: number; data?: unknown };
}

/** [v1.7.11/campo] Teto do payload tardio preservado (o corte é ROTULADO,
 *  família J11 — nada some em silêncio). 120k cobre os segments de um
 *  word-sync de short com folga; acima disso vira preview honesto. */
export const PONTE_LATE_DATA_MAX_CHARS = 120_000;

export interface PonteStorageAdapter {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

/* ------------------------------------------------------------------ */
/* Storage default (localStorage guardado; Node = sem persistência)     */
/* ------------------------------------------------------------------ */

function defaultStorage(): PonteStorageAdapter | null {
  try {
    // ÚNICA menção a storage do módulo inteiro — o adapter injetável cobre
    // a prova (Map fake); sem storage no ambiente (Node puro), persistência
    // desliga honesta em vez de crashar.
    const ls = (globalThis as Record<string, unknown>)['localStorage'] as PonteStorageAdapter | undefined;
    if (ls === undefined || typeof ls.getItem !== 'function') return null;
    return ls;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Factory                                                             */
/* ------------------------------------------------------------------ */

export function createPonteStore(opts?: { storage?: PonteStorageAdapter | null; now?: () => number }) {
  const storage = opts?.storage === undefined ? defaultStorage() : opts.storage;
  const now = opts?.now ?? (() => Date.now());
  const listeners = new Set<() => void>();

  function emit(): void {
    for (const l of [...listeners]) l();
  }

  function initialPairing(): PontePairing {
    const fresh: PontePairing = {
      relayUrl: PONTE_DEFAULT_RELAY_URL,
      agentToken: null,
      operator: createPairingState(),
      mode: 'observar',
      paused: false,
    };
    if (storage === null) return fresh;
    try {
      const raw = storage.getItem(PONTE_PAIRING_STORAGE_KEY);
      if (raw === null) return fresh;
      const parsed = JSON.parse(raw) as Partial<PontePairing>;
      const mode: PonteMode =
        typeof parsed.mode === 'string' && (PONTE_MODES as readonly string[]).includes(parsed.mode) === true
          ? (parsed.mode as PonteMode)
          : 'observar';
      return {
        // salvo vence (self-host consciente §6); ausente/corrompido → casa
        relayUrl:
          typeof parsed.relayUrl === 'string' && parsed.relayUrl.trim().length > 0
            ? parsed.relayUrl
            : PONTE_DEFAULT_RELAY_URL,
        agentToken: typeof parsed.agentToken === 'string' ? parsed.agentToken : null,
        operator:
          typeof parsed.operator === 'object' && parsed.operator !== null
            ? { ...createPairingState(), ...parsed.operator }
            : createPairingState(),
        mode,
        paused: parsed.paused === true,
      };
    } catch {
      return fresh; // estado corrompido = pareamento limpo honesto, nunca crash
    }
  }

  let state: PonteState = {
    pairing: initialPairing(),
    link: null,
    lastCommand: null,
    auditTail: [],
    planOrigin: null,
    freshNotice: null,
    clarifications: [],
    jobs: [],
  };

  function persistPairing(): void {
    if (storage === null) return;
    try {
      storage.setItem(PONTE_PAIRING_STORAGE_KEY, JSON.stringify(state.pairing));
    } catch {
      /* storage cheio/indisponível: a ponte segue viva em memória — honesto */
    }
  }

  function set(next: PonteState): void {
    state = next;
    emit();
  }

  /* ---------------- leitura ---------------- */

  function getState(): PonteState {
    return state;
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /** Pareamento capaz de pollar: token do agente + URL existem. */
  function pairingActive(): boolean {
    return state.pairing.agentToken !== null && state.pairing.relayUrl.trim().length > 0;
  }

  /* ---------------- pareamento (P1/P11) ---------------- */

  /**
   * [t47] Ativa o pareamento com tokens JÁ REGISTRADOS no relay — a cura
   * do race do 1º poll (achado de campo 23/10): o modal gera os DOIS tokens
   * (relayPairing.newPairingTokens), o relay os registra via POST /pair
   * (relayPairing.registerPairingAtRelay) e SÓ DEPOIS isto ativa o
   * pareamento — o poller que o useEffect do AgentCommandCenter sobe
   * encontra o canal PRONTO no relay (a v1.5.2 ativava antes de registrar:
   * o 1º poll a ~50 ms tomava 401 pré-contato e a lib matava o pareamento
   * — canal órfão, luz que nunca acendia). A geração de tokens NÃO mora
   * mais no store: quem gera é o protocol (via relayPairing), quem ativa
   * é o modal DEPOIS do /pair dar 200. Ativar revoga o operador anterior
   * NA HORA (P1 segue valendo — um token ativo por vez).
   */
  function activatePairingTokens(relayUrl: string, agentToken: string, operatorToken: string): void {
    set({
      ...state,
      pairing: {
        ...state.pairing,
        relayUrl: relayUrl.trim(),
        agentToken,
        operator: activatePairing(state.pairing.operator, operatorToken, now()),
      },
    });
    persistPairing();
  }

  /** Desemparelhar = morte imediata dos dois lados (P11: pós = 401 no relay). */
  function unpair(): void {
    set({
      ...state,
      pairing: {
        ...state.pairing,
        agentToken: null,
        operator: revokePairing(state.pairing.operator, now()),
      },
      link: null,
    });
    persistPairing();
  }

  function setRelayUrl(relayUrl: string): void {
    set({ ...state, pairing: { ...state.pairing, relayUrl: relayUrl.trim() } });
    persistPairing();
  }

  /** O token do operador ativo (para o painel montar o bloco) — null = sem. */
  function activeOperatorToken(): string | null {
    return state.pairing.operator.activeToken;
  }

  /* ---------------- modo físico (camada 3, P10) + pausa (P14) ---------------- */

  function setMode(mode: PonteMode): void {
    if ((PONTE_MODES as readonly string[]).includes(mode) !== true) return;
    set({ ...state, pairing: { ...state.pairing, mode } });
    persistPairing();
  }

  function setPaused(paused: boolean): void {
    set({ ...state, pairing: { ...state.pairing, paused } });
    persistPairing();
  }

  /* ---------------- espelho do link (poller → painel) ---------------- */

  function recordLink(link: PonteLinkState): void {
    const prev = state.link;
    const next: PonteState = { ...state, link };
    // P13: novo fresh com backlog descartado → aviso nasce (some por dismiss)
    if (link.freshSkipped !== null && link.freshSkipped !== prev?.freshSkipped) {
      next.freshNotice = { skipped: link.freshSkipped };
    }
    set(next);
  }

  function dismissFreshNotice(): void {
    set({ ...state, freshNotice: null });
  }

  /* ---------------- auditoria + último comando (camada 5/P9) ---------------- */

  function recordAuditLine(line: string): void {
    const tail = [...state.auditTail, line];
    if (tail.length > PONTE_AUDIT_TAIL_MAX) tail.splice(0, tail.length - PONTE_AUDIT_TAIL_MAX);
    set({ ...state, auditTail: tail });
  }

  function recordCommandResult(cmd: PonteLastCommand): void {
    set({ ...state, lastCommand: { ...cmd, atMs: cmd.atMs } });
  }

  /* ---------------- origem do plano (Aprovar consciente) ---------------- */

  function markPlanOrigin(origin: 'ponte' | 'interno' | null): void {
    set({ ...state, planOrigin: origin });
  }

  /* ---------------- [t65/d3] respostas do dono (o evento da ponte) ---------------- */

  /** Registra a resposta INTEIRA do dono a um card de clarificação da ponte. */
  function recordClarification(entry: {
    question: string;
    answer: string;
    cmdId: number | null;
  }): void {
    const clarification: PonteClarification = {
      id: `clar_${now().toString(36)}`,
      question: String(entry.question || ''),
      answer: String(entry.answer || ''),
      cmdId: typeof entry.cmdId === 'number' ? entry.cmdId : null,
      atMs: now(),
      served: false,
    };
    const tail = [...state.clarifications, clarification];
    if (tail.length > PONTE_CLARIFICATIONS_MAX) tail.splice(0, tail.length - PONTE_CLARIFICATIONS_MAX);
    set({ ...state, clarifications: tail });
  }

  /** As respostas NOVAS (não servidas) — o ponte_get_context as entrega INTEIRAS. */
  function pendingClarifications(): PonteClarification[] {
    return state.clarifications.filter((c) => c.served !== true);
  }

  /** Marca como servidas (a leitura do get_context VÊ as novas e as fecha). */
  function markClarificationsServed(): void {
    // [t65] discriminante EXPLÍCITO (régua L7 do verify-ponte-bridge — lição
    // 1405475: zero `!identificador` no store sem strict)
    if (state.clarifications.every((c) => c.served === true)) return;
    set({ ...state, clarifications: state.clarifications.map((c) => (c.served === true ? c : { ...c, served: true })) });
  }

  /* ---------------- [t65/d6] jobs (progresso 10-em-10 + pós-teto) ---------------- */

  /** Avança o progresso de um job (canal reportJobProgress do executor). */
  function recordJobProgress(jobId: number, action: string, pct: number, label?: string): void {
    const idx = state.jobs.findIndex((j) => j.id === jobId);
    if (idx >= 0) {
      const j = state.jobs[idx];
      if (j.state !== 'running') return; // fechado congela
      const jobs = [...state.jobs];
      jobs[idx] = { ...j, progressPct: quantize10(pct), label: label ?? j.label };
      set({ ...state, jobs });
      return;
    }
    set({
      ...state,
      jobs: [...state.jobs, { id: jobId, action, label, progressPct: quantize10(pct), state: 'running' }],
    });
  }

  /** Fecha um job: 'done' normal ou 'late' (concluiu pós-teto, resultado
   *  preservado). [v1.7.11/campo] o payload COMPLETO do tardio entra em
   *  lateResult.data (bounded por PONTE_LATE_DATA_MAX_CHARS, corte rotulado)
   *  — os segments do word-sync deixam de morrer num sumário-vírgula. */
  function closeJob(jobId: number, kind: 'done' | 'late', lateSummary?: string, latePayload?: unknown): void {
    const idx = state.jobs.findIndex((j) => j.id === jobId);
    if (idx < 0) return;
    const jobs = [...state.jobs];
    const j = jobs[idx];
    const closed: PonteJobEntry = { ...j, state: kind, progressPct: 100, doneAtMs: now() };
    if (kind === 'late') {
      const summary = typeof lateSummary === 'string' ? lateSummary : undefined;
      let data: unknown;
      if (latePayload !== undefined && latePayload !== null) {
        try {
          const serialized = JSON.stringify(latePayload);
          if (serialized.length <= PONTE_LATE_DATA_MAX_CHARS) {
            data = JSON.parse(serialized) as unknown;
          } else {
            // corte ROTULADO (nunca mudo): preview + aviso do quanto sobrou
            data = {
              truncated: true,
              note: `payload tardio de ${serialized.length} chars cortado em ${PONTE_LATE_DATA_MAX_CHARS} — reenvie o comando (cache interno responde instantâneo)`,
              preview: JSON.parse(serialized.slice(0, PONTE_LATE_DATA_MAX_CHARS)) as unknown,
            };
          }
        } catch {
          data = undefined; // não serializável: o sumário carrega
        }
      }
      closed.lateResult = { summary: summary ?? '(concluído sem sumário)', atMs: now(), ...(data !== undefined ? { data } : {}) };
    }
    jobs[idx] = closed;
    // bounded: running SEMPRE ficam; concluídos/late rodam na cauda de 20
    const running = jobs.filter((x) => x.state === 'running');
    const finished = jobs.filter((x) => x.state !== 'running').slice(-PONTE_JOBS_FINISHED_MAX);
    set({ ...state, jobs: [...running, ...finished] });
  }

  /** A vista pro ponte_status (o bridge consome pelo getter). */
  function jobViews(): PonteJobView[] {
    return state.jobs.map(({ lateResult, ...rest }) =>
      lateResult ? { ...rest, lateResult } : rest,
    );
  }

  return {
    getState,
    subscribe,
    pairingActive,
    activatePairingTokens,
    unpair,
    setRelayUrl,
    activeOperatorToken,
    setMode,
    setPaused,
    recordLink,
    dismissFreshNotice,
    recordAuditLine,
    recordCommandResult,
    markPlanOrigin,
    recordClarification,
    pendingClarifications,
    markClarificationsServed,
    recordJobProgress,
    closeJob,
    jobViews,
  };
}

export type PonteStore = ReturnType<typeof createPonteStore>;

export const ponteStore = createPonteStore();

/** Usada pelo painel para validar antes de gerar (o motivo é o placeholder). */
export function isValidRelayUrl(url: string): boolean {
  const u = url.trim();
  if (u.length === 0) return false;
  return /^https?:\/\/.+/.test(u) === true;
}
