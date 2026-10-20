/**
 * GalaxyCut AI — [t28-c] HOST do poller da ponte — o lado MAIN do transporte.
 *
 * A DIRETRIZ mvh2mabor83jm (t28-c GO POR INTEIRO): "poller LIB PURA (loop
 * poll/cursor/fresh/lease 120s/reconnect-5s + JSONL sem token, zero import
 * Electron)". Este módulo é o HOST de loop que o processo main do Electron
 * (e o seed de prova em Node) dirigem — o MOTOR de transporte é o
 * relayClient (t30/P2, do A3), cujo desenho já esperava exatamente este
 * hospedeiro: `step()` devolve `waitMs` e QUEM DIRIGE A CADÊNCIA é o host
 * ("Electron main via IPC, A1" — comentário do próprio relayClient).
 *
 * Fronteira (spec t30 §2, molde t32-C4 — DECLARADA AQUI, verificada no
 * scripts/verify-ponte-seed.mjs):
 *   main = TRANSPORTE (poll, cursor, POST /result, JSONL de auditoria);
 *   renderer = EXECUÇÃO (o MESMO createToolExecutor via bridge — gates,
 *   plano, reversão). O host NUNCA executa tools: `executeCommand` é
 *   INJETADO — no main ele encaminha por IPC `ponte:command` e aguarda o
 *   `ponte:result`; no seed ele chama o bridge compilado direto.
 *
 * Lib PURA (a mesma régua do relayClient):
 * 1. ZERO TIMERS: `sleep` é INJETADO — main passa setTimeout real; a prova
 *    passa um portão determinístico. "Zero coreografia" por construção.
 * 2. ZERO REDE PRÓPRIA: `fetchImpl` desce pro relayClient injetado.
 * 3. ZERO ELECTRON/STORAGE/DOM: Node puro, compilável sem --strict.
 *
 * Semântica do loop (espelha o host renderer provado na t30 commit 4 —
 * AgentCommandCenter: step → recordLink → comandos → postResult → dorme):
 * - fresh/cursor/lease/401 vivem DENTRO do relayClient; aqui só obedeço o
 *   contrato do `PonteStepOutcome` (waitMs/halted);
 * - o resultado de UM comando executado é postado ANTES do próximo poll
 *   (U3-U5 do relayClient: "o relay recebe a resposta antes da pergunta");
 * - stop() é GRACIOSO: o comando em execução termina e tem o resultado
 *   postado; os ainda não iniciados da mesma leva são PULADOS (o lease do
 *   relay os reentrega depois — nada se perde, nada executa duas vezes);
 * - 401 (halted) é TERMINAL: pareamento morto não re-polla (P11). start()
 *   após halted é recusa honesta — token novo exige host novo;
 * - executeCommand que LANÇA vira payload §13 de erro honesto (o relay
 *   merece resposta mesmo quando o host engasga — nunca silêncio);
 * - onLink com bug NÃO mata o transporte (o observer é convidado, não
 *   dono — molde subscribe do usageStore t20).
 */

import {
  createPontePoller,
  type PonteFetchImpl,
  type PontePollerSnapshot,
} from './relayClient';
import { resultPayload, type PonteExternalCommand, type PonteResultPayload } from './protocol';

/* ------------------------------------------------------------------ */
/* Config (tudo injetável — o host decide, a lib obedece)              */
/* ------------------------------------------------------------------ */

export interface PonteHostConfig {
  relayUrl: string;
  agentToken: string;
  /** Rede INJETADA (main: fetch do Node sem CORS; prova: stub). */
  fetchImpl: PonteFetchImpl;
  /**
   * Executa UM comando externo → payload §13. No main: IPC ponte:command →
   * renderer (bridge + toolExecutor); no seed: bridge compilado direto.
   */
  executeCommand: (cmd: PonteExternalCommand) => Promise<PonteResultPayload>;
  /** Snapshot do link a cada step (o painel/JSONL do host lê o REAL). */
  onLink?: (snapshot: PontePollerSnapshot) => void;
  /** Dorme INJETÁVEL — a lib NUNCA espera sozinha (molde relayClient). */
  sleep: (ms: number) => Promise<void>;
  /** Piso de espera entre steps (default 250 ms, o mesmo do renderer). */
  minWaitMs?: number;
  /** Relógio injetável (prova determinística; desce pro poller). */
  now?: () => number;
}

/** Piso do sleep entre steps (o renderer usa 250; o main herda). */
export const PONTE_HOST_MIN_WAIT_MS = 250;

/* ------------------------------------------------------------------ */
/* Estado (imutável por fora)                                          */
/* ------------------------------------------------------------------ */

export interface PonteHostState {
  running: boolean;
  /** 401: pareamento morto — terminal (P11). */
  halted: boolean;
  /** Steps de poll executados (transporte). */
  polls: number;
  /** Comandos processados pelo executeCommand (execução real). */
  dispatched: number;
  /** Último snapshot do poller (status/cursor/cadência/fresh). */
  link: PontePollerSnapshot;
  /** Último defeito de BORDA do host (observer/sleep quebrado) — nunca mata o transporte sozinho. */
  lastError: string | null;
}

export interface PonteHostStartOutcome {
  started: boolean;
  /** Motivo honesto quando não liga. */
  reason?: 'already-running' | 'halted';
}

/* ------------------------------------------------------------------ */
/* O host                                                              */
/* ------------------------------------------------------------------ */

/**
 * Cria o host de loop. `start()` dispara o loop (idempotente por estado);
 * `stop()` pede parada graciosa; `snapshot()` devolve cópia; `done` resolve
 * quando o loop corrente termina (stop, halt ou defeito do sleep injetado).
 * `done` NUNCA rejeita: o motivo de saídas anômalas mora em `lastError`.
 */
export function createPontePollHost(config: PonteHostConfig): {
  start: () => PonteHostStartOutcome;
  stop: () => void;
  snapshot: () => PonteHostState;
  done: Promise<void>;
} {
  const minWaitMs =
    typeof config.minWaitMs === 'number' && config.minWaitMs > 0 ? config.minWaitMs : PONTE_HOST_MIN_WAIT_MS;

  const poller = createPontePoller({
    relayUrl: config.relayUrl,
    agentToken: config.agentToken,
    fetchImpl: config.fetchImpl,
    now: config.now,
  });

  const state: PonteHostState = {
    running: false,
    halted: false,
    polls: 0,
    dispatched: 0,
    link: poller.snapshot(),
    lastError: null,
  };

  /** Promise da rodada corrente (SEM rejeição — o motivo vai pro lastError). */
  let settled: Promise<void> = Promise.resolve();

  function notifyLink(snapshot: PontePollerSnapshot): void {
    if (typeof config.onLink !== 'function') return;
    try {
      config.onLink(snapshot);
    } catch (e) {
      // observer com bug NÃO derruba o transporte (convidado, não dono)
      state.lastError = `onLink falhou (transporte segue): ${msgOf(e)}`;
    }
  }

  /** executeCommand que lança → payload §13 de erro honesto (nunca silêncio). */
  async function executeSafely(cmd: PonteExternalCommand): Promise<PonteResultPayload> {
    const t0 = typeof config.now === 'function' ? config.now() : Date.now();
    try {
      return await config.executeCommand(cmd);
    } catch (e) {
      return resultPayload(cmd.id, {
        ok: false,
        error: `falha do host ao executar o comando #${cmd.id}: ${msgOf(e)}`,
        durationMs: (typeof config.now === 'function' ? config.now() : Date.now()) - t0,
      });
    }
  }

  /** false = sleep injetado quebrou: infra do host quebrada, para HONESTO. */
  async function sleepSafely(ms: number): Promise<boolean> {
    try {
      await config.sleep(ms);
      return true;
    } catch (e) {
      state.lastError = `sleep injetado falhou (host para): ${msgOf(e)}`;
      return false;
    }
  }

  async function runLoop(): Promise<void> {
    while (state.running === true) {
      const outcome = await poller.step();
      state.polls += 1;
      state.link = outcome.snapshot;
      notifyLink(outcome.snapshot);

      for (const cmd of outcome.commands) {
        if (state.running !== true) break; // parada graciosa ANTES de iniciar
        const payload = await executeSafely(cmd);
        state.dispatched += 1;
        await poller.postResult(payload); // U3-U5: resposta antes da próxima pergunta
      }

      if (outcome.halted === true) {
        // 401: pareamento morto — terminal (P11)
        state.halted = true;
        state.running = false;
        return;
      }
      if (state.running !== true) return; // stop() durante a leva: sai sem dormir

      const ok = await sleepSafely(Math.max(minWaitMs, outcome.waitMs));
      if (ok !== true) {
        state.running = false;
        return;
      }
    }
  }

  function start(): PonteHostStartOutcome {
    if (state.running === true) return { started: false, reason: 'already-running' };
    if (state.halted === true) {
      // token morto não re-polla: host NOVO com pareamento NOVO (P11)
      return { started: false, reason: 'halted' };
    }
    state.running = true;
    settled = runLoop().catch((e) => {
      // caminho que não devia existir: para honesto e deixa o motivo registrado
      state.lastError = `loop terminou por exceção não prevista: ${msgOf(e)}`;
    });
    return { started: true };
  }

  function stop(): void {
    state.running = false;
  }

  function snapshot(): PonteHostState {
    return { ...state, link: { ...state.link } };
  }

  return {
    start,
    stop,
    snapshot,
    get done(): Promise<void> {
      return settled;
    },
  };
}

function msgOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
