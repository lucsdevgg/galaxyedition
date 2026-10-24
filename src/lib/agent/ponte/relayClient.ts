/**
 * GalaxyCut AI — [t30/P2] Relay-client do Modo Ponte — poller de SAÍDA só.
 *
 * Molde de transporte: ponte-local (MIT © 2026 MicaelSanPedro), agent.js
 * transplantado para lib PURA — três diferenças deliberadas da casa:
 *
 * 1. ZERO TIMERS AQUI: a lib NUNCA espera sozinha. Cada step() devolve
 *    `waitMs` e quem dirige a cadência é o HOST (Electron main via IPC, A1;
 *    a prova em Node chama step() sem esperar). Assim o "zero timer
 *    coreográfico" da casa é verdadeiro POR CONSTRUÇÃO, não por vigilância
 *    (o original dorme com sleep(); aqui o host dorme).
 * 2. ZERO REDE PRÓPRIA: fetchImpl é INJETADO (main = net.fetch do Electron;
 *    prova = stub determinístico). Zero rede na lib = prova sem rede.
 * 3. ESTADO IMUTÁVEL puro: snapshot() devolve cópia; nenhuma global.
 *
 * Honestidade (spec t30 §4/§5 + P11/P12/P13):
 * - offline honesto: relay fora → status 'desconectado' + waitMs 5000
 *   (badge "desconectado — religando em 5 s"); o editor segue 100% funcional
 *   — a ponte nunca degrada o app;
 * - fresh/cursor: primeiro poll SEM cursor → relay responde fresh=true e o
 *   backlog antigo é PULADO, nunca executado (P13); o contador de descartes
 *   vem do relay (`skipped`) — ausente = null honesto (não inventamos N);
 * - revogação: 401 = pareamento morto → status 'revogado' + halted=true:
 *   o HOST PARA de pollar (desemparelhar mata na hora, P11) — a lib não
 *   fica rodando token morto;
 * - resultados não-confirmados: POST /result que falha entra numa fila
 *   limitada e é reenviado ANTES do próximo poll; se o relay reentregar o
 *   comando pelo lease (120 s), o wire (commit 3) deduplica por id em vez de
 *   re-executar — o transporte é honesto sobre o que não confirmou;
 * - token NUNCA em erro/estado: todo texto de erro passa pelo redactToken
 *   (camada 5 em dobro).
 */

import {
  redactToken,
  type PonteResultPayload,
  type PonteExternalCommand,
} from './protocol';

/* ------------------------------------------------------------------ */
/* Constantes herdadas do original (spec §2/§4)                        */
/* ------------------------------------------------------------------ */

/** Poll com fluxo: 1,5 s (original). */
export const PONTE_POLL_FAST_MS = 1_500;
/** Poll em repouso: ~20 polls vazios → recua para 5 s (spec §4.1). */
export const PONTE_POLL_SLOW_MS = 5_000;
/** Erro de rede → reconexão em 5 s (original: "erro → reconexão em 5 s"). */
export const PONTE_BACKOFF_MS = 5_000;
/** Vazio consecutivo antes de recuar o poll. */
export const PONTE_EMPTY_POLLS_BEFORE_SLOW = 20;
/** Fila de resultados não-confirmados (bounded — o lease do relay limita a dor). */
export const PONTE_MAX_UNCONFIRMED = 100;
/**
 * [t47 — race do 1º poll, achado de campo 23/10] Janela de tolerância ao 401
 * ANTES do primeiro contato: o POST /pair do pareamento leva ~2,3 s pousando
 * no Firebase do relay (sweep + escritas) — um poller que nasce no clique
 * polla um canal que ainda não existe e toma 401. Isso NÃO é revogação (o
 * usuário não desemparelhou nada): é registro em trânsito. Dentro desta
 * janela o 401 pré-contato vira retry honesto (desconectado + backoff 5 s);
 * esgotada a janela sem contato, revoga de verdade (canal que nunca nasceu
 * é pareamento morto). 401 DEPOIS de um contato bem-sucedido continua
 * terminal NA HORA (P11 intocado — desemparelhar mata mesmo).
 */
export const PONTE_UNAUTH_GRACE_MS = 60_000;

/* ------------------------------------------------------------------ */
/* Estado (imutável)                                                   */
/* ------------------------------------------------------------------ */

export type PonteLinkStatus = 'nunca_conectou' | 'conectado' | 'desconectado' | 'revogado';

export interface PontePollerSnapshot {
  status: PonteLinkStatus;
  /** null = próximo poll é o PRIMEIRO (sem cursor → fresh, P13). */
  cursor: number | null;
  /** Cadência atual devolvida ao host (o relay pode negociar via pollMs). */
  pollMs: number;
  emptyPolls: number;
  lastSeenMs: number | null;
  lastError: string | null;
  /** Backlog descartado no religamento (o relay informa; null = não informado). */
  freshSkipped: number | null;
  /** Resultados aguardando confirmação do relay (transporte honesto). */
  unconfirmedResults: number;
}

export interface PonteStepOutcome {
  commands: PonteExternalCommand[];
  /** Quanto o host espera antes do próximo step (a lib NUNCA dorme). */
  waitMs: number;
  /** true = pareamento morto (401): o host DEVE parar de chamar step(). */
  halted: boolean;
  snapshot: PontePollerSnapshot;
}

/* ------------------------------------------------------------------ */
/* fetch contract (injetável; main = net.fetch, prova = stub)         */
/* ------------------------------------------------------------------ */

export interface PonteFetchLike {
  status: number;
  json: () => Promise<unknown>;
}

export type PonteFetchImpl = (url: string, init?: {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}) => Promise<PonteFetchLike>;

/* ------------------------------------------------------------------ */
/* O poller                                                            */
/* ------------------------------------------------------------------ */

export interface PontePollerConfig {
  relayUrl: string;
  agentToken: string;
  fetchImpl: PonteFetchImpl;
  /** Relógio injetável (prova determinística; default = Date.now). */
  now?: () => number;
}

interface PollerInternal {
  config: PontePollerConfig;
  state: PontePollerSnapshot;
  unconfirmed: PonteResultPayload[];
}

function baseUrl(relayUrl: string): string {
  return relayUrl.replace(/\/+$/, '');
}

/**
 * Cria o poller. Estado interno mutável, exposto SÓ via snapshot() (cópia).
 * O host chama step() em loop: `outcome = poller.step(); await sleep(outcome.waitMs)`
 * — e PARA quando outcome.halted === true.
 */
export function createPontePoller(config: PontePollerConfig): {
  snapshot: () => PontePollerSnapshot;
  step: () => Promise<PonteStepOutcome>;
  postResult: (payload: PonteResultPayload) => Promise<{ posted: boolean; error?: string }>;
} {
  const now = config.now ?? (() => Date.now());
  const self: PollerInternal = {
    config,
    state: {
      status: 'nunca_conectou',
      cursor: null,
      pollMs: PONTE_POLL_FAST_MS,
      emptyPolls: 0,
      lastSeenMs: null,
      lastError: null,
      freshSkipped: null,
      unconfirmedResults: 0,
    },
    unconfirmed: [],
  };
  /** [t47] 1º instante do 401 pré-contato (janela PONTE_UNAUTH_GRACE_MS). */
  let unauthSinceMs: number | null = null;

  function snapshot(): PontePollerSnapshot {
    return { ...self.state, unconfirmedResults: self.unconfirmed.length };
  }

  /** POST /api/ponte/result — resultado de UM comando de volta pro relay. */
  async function postResultRaw(payload: PonteResultPayload): Promise<{ posted: boolean; error?: string; unauthorized?: boolean }> {
    try {
      const res = await config.fetchImpl(`${baseUrl(config.relayUrl)}/api/ponte/result`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-ponte-token': config.agentToken,
        },
        body: JSON.stringify(payload),
      });
      if (res.status === 200) return { posted: true };
      const unauthorized = res.status === 401;
      const error =
        unauthorized
          ? 'pareamento revogado (401) — desemparelhe e gere um novo bloco'
          : `relay respondeu ${res.status} ao result`;
      return { posted: false, error: redactToken(error, config.agentToken), unauthorized };
    } catch (e) {
      return { posted: false, error: redactToken(`falha de rede postando result: ${msg(e)}`, config.agentToken) };
    }
  }

  async function postResult(payload: PonteResultPayload): Promise<{ posted: boolean; error?: string }> {
    const outcome = await postResultRaw(payload);
    if (outcome.posted === true) {
      // remove da fila de não-confirmados se estava lá (idempotente por id)
      self.unconfirmed = self.unconfirmed.filter((p) => p.id !== payload.id);
    } else if (outcome.unauthorized === true) {
      // pareamento morto NÃO enfileira resultado: 401 é revogação (P11)
      self.state.status = 'revogado';
      self.state.lastError = outcome.error ?? null;
    } else {
      rememberUnconfirmed(payload);
    }
    self.state.unconfirmedResults = self.unconfirmed.length;
    return outcome;
  }

  function rememberUnconfirmed(payload: PonteResultPayload): void {
    const jaTem = self.unconfirmed.some((p) => p.id === payload.id);
    if (jaTem === true) return;
    self.unconfirmed.push(payload);
    if (self.unconfirmed.length > PONTE_MAX_UNCONFIRMED) {
      // honesto e limitado: o MAIS VELHO sai — o lease do relay (120 s) já
      // reentrega o comando dele; duplicar fila não traria nada de volta.
      self.unconfirmed.shift();
    }
  }

  /** step = 1 ciclo: (1) drena resultados não-confirmados; (2) polla. */
  async function step(): Promise<PonteStepOutcome> {
    if (self.state.status === 'revogado') {
      // pareamento morto: não polla mais (P11) — estado estável, host lê halted.
      return { commands: [], waitMs: PONTE_BACKOFF_MS, halted: true, snapshot: snapshot() };
    }

    // (1) resultados não-confirmados ANTES do poll: o relay merece a resposta
    //     o quanto antes; o lease é quem limita a dor, não a nossa paciência.
    while (self.unconfirmed.length > 0) {
      const next = self.unconfirmed[0];
      const outcome = await postResultRaw(next);
      if (outcome.posted === true) {
        self.unconfirmed = self.unconfirmed.slice(1);
      } else {
        if (outcome.unauthorized === true) {
          self.state.status = 'revogado';
          self.state.lastError = outcome.error ?? null;
          return { commands: [], waitMs: PONTE_BACKOFF_MS, halted: true, snapshot: snapshot() };
        }
        break; // relay ainda fora — o poll abaixo reporta o offline honesto
      }
    }
    self.state.unconfirmedResults = self.unconfirmed.length;

    // (2) poll — SEM cursor no primeiro contato (fresh, P13).
    const url =
      self.state.cursor === null
        ? `${baseUrl(config.relayUrl)}/api/ponte/poll`
        : `${baseUrl(config.relayUrl)}/api/ponte/poll?cursor=${self.state.cursor}`;
    try {
      const res = await config.fetchImpl(url, {
        method: 'GET',
        headers: { 'x-ponte-token': config.agentToken },
      });
      if (res.status === 401) {
        // [t47] 401 PRÉ-contato: o /pair pode estar pousando no banco do
        // relay (race do 1º poll) — tolerância com janela em vez de morte
        // instantânea. 401 PÓS-contato é revogação real: terminal na hora.
        if (self.state.lastSeenMs === null) {
          if (unauthSinceMs === null) unauthSinceMs = now();
          if (now() - unauthSinceMs < PONTE_UNAUTH_GRACE_MS) {
            self.state.status = 'desconectado';
            self.state.lastError = redactToken(
              'relay ainda não registrou o pareamento (401) — re-tentando em 5s; se persistir, gere um novo bloco',
              config.agentToken,
            );
            return { commands: [], waitMs: PONTE_BACKOFF_MS, halted: false, snapshot: snapshot() };
          }
        }
        self.state.status = 'revogado';
        self.state.lastError = 'token recusado pelo relay (401) — desemparelhar mata na hora';
        return { commands: [], waitMs: PONTE_BACKOFF_MS, halted: true, snapshot: snapshot() };
      }
      if (res.status !== 200) {
        return offline(`relay respondeu ${res.status} no poll`);
      }
      const body = (await res.json()) as {
        ok?: boolean;
        commands?: Array<{ id: number; action: string; args?: Record<string, unknown>; ts?: number }>;
        nextCursor?: number;
        fresh?: boolean;
        pollMs?: number;
        skipped?: number;
      };
      if (body.ok !== true) {
        return offline('relay respondeu sem ok no poll');
      }

      // contato REAL: acende a luz e apaga o erro velho
      self.state.status = 'conectado';
      self.state.lastSeenMs = now();
      self.state.lastError = null;
      unauthSinceMs = null; // [t47] contato real zera a janela do 401 pré-contato

      // fresh: backlog antigo PULADO, nunca executado (P13)
      if (body.fresh === true) {
        self.state.freshSkipped = typeof body.skipped === 'number' ? body.skipped : null;
      }

      const commands: PonteExternalCommand[] = (body.commands ?? []).map((c) => ({
        id: c.id,
        action: c.action,
        args: c.args ?? {},
        ...(typeof c.ts === 'number' ? { ts: c.ts } : {}),
      }));
      if (typeof body.nextCursor === 'number') {
        self.state.cursor = body.nextCursor;
      }

      // cadência: o relay pode negociar pollMs; vazio consecutivo recua (§4.1)
      const negotiated = typeof body.pollMs === 'number' && body.pollMs > 0 ? body.pollMs : PONTE_POLL_FAST_MS;
      if (commands.length > 0) {
        self.state.emptyPolls = 0;
        self.state.pollMs = negotiated;
      } else {
        self.state.emptyPolls += 1;
        self.state.pollMs = self.state.emptyPolls >= PONTE_EMPTY_POLLS_BEFORE_SLOW ? PONTE_POLL_SLOW_MS : negotiated;
      }
      return { commands, waitMs: self.state.pollMs, halted: false, snapshot: snapshot() };
    } catch (e) {
      return offline(`falha de rede no poll: ${msg(e)}`);
    }
  }

  function offline(error: string): PonteStepOutcome {
    self.state.status = 'desconectado';
    self.state.lastError = redactToken(error, config.agentToken);
    return { commands: [], waitMs: PONTE_BACKOFF_MS, halted: false, snapshot: snapshot() };
  }

  return { snapshot, step, postResult };
}

function msg(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}

/* ------------------------------------------------------------------ */
/* Auditoria JSONL — escrita com rotação e token NUNCA (camada 5)      */
/* ------------------------------------------------------------------ */

export interface PonteAuditWriterConfig {
  /** O host escreve a linha no arquivo (fs.appendFile no main). */
  appendLine: (line: string) => void;
  /** Rotação: chamado quando o arquivo corrente passa do teto. */
  rotate: () => void;
  maxBytes?: number;
  now?: () => number;
}

/**
 * Escritor do ponte-log.jsonl: cada linha é a ponteAuditLine do protocolo
 * (campos fixos — token não tem campo). A rotação é POR TAMANHO e avisada:
 * o host renomeia o arquivo velho (ponte-log.jsonl.1) e o contador recomeça.
 */
export function createPonteAuditWriter(config: PonteAuditWriterConfig): {
  /** Registra execução/recusa de comando (a linha JÁ vem formatada do protocolo). */
  write: (line: string) => { rotated: boolean };
  bytesWritten: number;
} {
  const maxBytes = config.maxBytes ?? 1_000_000;
  let written = 0;
  return {
    write(line: string): { rotated: boolean } {
      let rotated = false;
      if (written + line.length + 1 > maxBytes) {
        config.rotate();
        written = 0;
        rotated = true;
      }
      config.appendLine(line);
      written += line.length + 1; // +\n
      return { rotated };
    },
    get bytesWritten() {
      return written;
    },
  };
}
