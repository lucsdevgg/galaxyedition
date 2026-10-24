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
} from './protocol';

/* ------------------------------------------------------------------ */
/* Tipos públicos                                                       */
/* ------------------------------------------------------------------ */

export const PONTE_PAIRING_STORAGE_KEY = 'galaxycut_ponte_pairing';
export const PONTE_AUDIT_TAIL_MAX = 200;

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
}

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
