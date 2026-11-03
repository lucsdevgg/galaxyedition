 'use client';

/**
 * [onda2/F7b] usePonteExternalTurn — o turno EXTERNO da ponte + o host do
 * poller/bridge, movidos MECANICAMENTE do AgentCommandCenter.tsx para a casa
 * própria (MOVER COMO ESTÁ, zero reescrita): os corpos abaixo são byte-iguais
 * aos que viviam no ACC; as dependências de closure entram por parâmetro com
 * os MESMOS nomes, por isso nenhuma linha interna precisou mudar.
 */

import { useEffect, useRef } from 'react';
import { ToolExecutionContext, createToolExecutor } from '@/lib/agent/toolExecutor';
import { runSubAgentOnce } from '@/lib/agent/agentRuntime';
import { planMode, MUTATING_TOOLS } from '@/lib/agent/planMode';
import { ponteStore } from '@/lib/agent/ponte/ponteStore';
import { createPontePoller } from '@/lib/agent/ponte/relayClient';
import { createPonteBridge } from '@/lib/agent/ponte/bridge';
import { resultPayload, type PonteExternalCommand, type PonteResultPayload } from '@/lib/agent/ponte/protocol';
// [t61/bug3] política de despacho do turno externo — meta na hora, um pesado
// por vez, teto de segurança: o loop NUNCA mais morre preso num turno.
import { decideDispatch, withTurnDeadline, PONTE_EXTERNAL_TURN_TIMEOUT_MS } from '@/lib/agent/ponte/dispatchPolicy';
import { worklogManager } from '@/lib/agent/worklogManager';
import type { ThinkingLevel } from '@/lib/agent/thinkingLevels';
import type { ChatTurn } from '../acc-cards/types';

export function usePonteExternalTurn({
  toolContextRef,
  runningTurnIdRef,
  isRunningRef,
  onStatusRef,
  askClarPonteRef,
  setTurns,
  setIsRunning,
  setIsThinkingOpen,
}: {
  toolContextRef: React.MutableRefObject<Omit<ToolExecutionContext, 'runSubAgent'>>;
  runningTurnIdRef: React.MutableRefObject<string | null>;
  isRunningRef: React.MutableRefObject<boolean>;
  onStatusRef: React.MutableRefObject<((status: 'idle' | 'thinking' | 'executing') => void) | undefined>;
  askClarPonteRef: React.MutableRefObject<(q: {
    question: string;
    options: { label: string; value: string }[];
    allowCustom: boolean;
    gateKey?: string;
  }) => void>;
  setTurns: React.Dispatch<React.SetStateAction<ChatTurn[]>>;
  setIsRunning: (v: boolean) => void;
  setIsThinkingOpen: (v: boolean) => void;
}) {
  const ponteBridgeRef = useRef<ReturnType<typeof createPonteBridge> | null>(null);
  const runExternalTurnRef = useRef<(cmd: PonteExternalCommand) => Promise<PonteResultPayload>>(
    async () => resultPayload(0, { ok: false, error: 'host da ponte não ativo' }),
  );
  /** [t65/d6] O comando externo CORRENTE (o jobId dos pesados) — setado por
   *  runExternalTurn, lido pelo canal reportJobProgress do ctx. */
  const currentJobIdRef = useRef<number | null>(null);

  /** [t65/d6] O rótulo humano do job (o dono lê no ponte_status). */
  function labelForAction(action: string): string {
    if (action.includes('transcribe') || action.includes('subtitle')) return 'Transcrição (whisper local)';
    if (action.includes('render') || action.includes('export')) return 'Renderização/Export';
    if (action === 'timeline_audit_visual') return 'QA visual';
    return action;
  }

  /** [t65/d6] A ação de UM jobId vivo (o job já nasceu no despacho com a
   *  ação real; o canal reportJobProgress só a usa se criar sozinho). */
  function currentActionFor(jobId: number): string {
    const j = ponteStore.getState().jobs.find((x) => x.id === jobId);
    return j ? j.action : 'job';
  }

  /** Um comando externo = UM turno com cards reais (P5/P7/P8/P14). */
  const runExternalTurn = async (cmd: PonteExternalCommand): Promise<PonteResultPayload> => {
    const bridge = ponteBridgeRef.current;
    if (bridge === null) return resultPayload(cmd.id, { ok: false, error: 'host da ponte não ativo' });
    // [v1.7.11/campo] o jobId corrente agora é SAVE/RESTORE — antes, uma
    // meta-ação (ponte_status/ponte_ping) servida DURANTE um turno pesado
    // roubava o slot: o progresso da transcrição era atribuído ao id do
    // status (job fantasma 'running' que nunca fechava) e depois caía em
    // null e era DESCARTADO. O campo lia isso como "o job nunca volta".
    const prevJobId = currentJobIdRef.current;
    currentJobIdRef.current = cmd.id;
    try {
    // [t25/J6] snapshot pré-turno externo — a MESMA âncora do "Reverter turno"
    const snapId = worklogManager.saveSnapshot(`ponte: comando #${cmd.id} (${cmd.action})`, toolContextRef.current.getClips());
    const turnId = `turn_${Date.now()}`; // id na gramática J6 (revertTurn extrai o ts)
    runningTurnIdRef.current = turnId;
    setTurns((prev) => [
      ...prev,
      {
        id: turnId,
        userText: `[ponte] comando #${cmd.id} · ${cmd.action}`,
        status: 'running',
        thinkingSteps: ['comando recebido da IA externa pela ponte'],
        modelThoughts: [],
        thinkingLevel: 'off' as ThinkingLevel, // cérebro externo: o pensamento é DELE, não nosso
        subagents: [],
        tools: [{ key: `ponte_${cmd.id}`, name: cmd.action, params: cmd.args, status: 'running' }],
        revertSnapshotId: snapId,
      },
    ]);
    setIsThinkingOpen(true);
    setIsRunning(true);
    onStatusRef.current?.('executing');
    // P7: quem propôs o plano pendente foi o cérebro EXTERNO — o Aprovar da UI
    // precisa saber que NÃO dispara turno interno (a IA-web envia os passos).
    if (cmd.action === 'plan_propose') ponteStore.markPlanOrigin('ponte');

    const payload = await bridge.executeExternalCommand({ action: cmd.action, args: cmd.args }, cmd.id);
    const summary = (() => {
      if (payload.ok !== true) return payload.error ?? 'falhou';
      const d = payload.data as { summary?: string } | null | undefined;
      return typeof d?.summary === 'string' ? d.summary : 'ok';
    })();
    setTurns((prev) =>
      prev.map((t) => {
        if (t.id !== turnId) return t;
        const mutated = payload.ok === true && MUTATING_TOOLS.has(cmd.action);
        return {
          ...t,
          status: 'done',
          turnMutated: mutated || t.turnMutated === true,
          tools: t.tools.map((c) =>
            c.key === `ponte_${cmd.id}`
              ? { ...c, status: payload.ok === true ? 'success' : 'failed', result: summary, durationMs: payload.durationMs }
              : c,
          ),
          finalMessage: payload.ok === true ? summary : `✗ ${summary}`,
        };
      }),
    );
    runningTurnIdRef.current = null;
    setIsRunning(false);
    onStatusRef.current?.('idle');
    ponteStore.recordCommandResult({ id: cmd.id, action: cmd.action, ok: payload.ok === true, atMs: Date.now() });
    return payload;
    } finally {
      currentJobIdRef.current = prevJobId;
    }
  };
  // sync PÓS-render (react-hooks/refs): o loop lê na hora da chamada
  useEffect(() => {
    runExternalTurnRef.current = runExternalTurn;
  });

  // ciclo de vida do host: sobe com o pareamento, MORRE com unpair/unmount —
  // a chave muda só quando pareamento/URL mudam (tick de status não remonta).
  const pontePairingKey = `${ponteStore.getState().pairing.relayUrl}|${ponteStore.getState().pairing.agentToken ?? ''}`;
  const ponteHostRef = useRef<{ agentToken: string; stop: () => void } | null>(null);
  useEffect(() => {
    const st = ponteStore.getState();
    const token = st.pairing.agentToken;
    const url = st.pairing.relayUrl;
    if (token === null || url.length === 0) return; // sem pareamento: efeito colateral ZERO
    if (ponteHostRef.current !== null && ponteHostRef.current.agentToken === token) return; // mesmo pareamento: loop já vivo

    // (re)monta o host pro pareamento corrente — o MESMO executor do interno:
    // gates t24, orçamento do plano, snapshots por passo J7 e desvio EX3 vivem
    // DENTRO dele; a ponte não reimplementa nada (invariante da spec §0).
    // [t65/d6] o ctx ganha o canal de progresso: os jobs PESADOS (transcrição/
    // export) narram 0-100% pro host da ponte, que quantiza 10-em-10 (a régua
    // do dono) e serve no ponte_status — a ponte deixa de ser CEGA por
    // 105-205s (o grito nº2 do campo).
    const executor = createToolExecutor({
      getClips: (...a) => toolContextRef.current.getClips(...a),
      setClips: (...a) => toolContextRef.current.setClips(...a),
      log: (...a) => toolContextRef.current.log(...a),
      openExport: () => toolContextRef.current.openExport(),
      setRemotionCode: (c) => toolContextRef.current.setRemotionCode(c),
      getMediaLibrary: () => toolContextRef.current.getMediaLibrary?.() ?? [],
      addMedia: (items) => toolContextRef.current.addMedia?.(items),
      // [t67] a LISTA DE FAIXAS VIVA atravessa a ponte (o cérebro externo
      // ganha as tools de faixa da t67 — derivação viva do registry).
      getTracks: () => toolContextRef.current.getTracks?.() ?? [],
      setTracks: (tracks) => toolContextRef.current.setTracks?.(tracks),
      seekTo: (t) => toolContextRef.current.seekTo?.(t),
      getActiveMediaInfo: () =>
        toolContextRef.current.getActiveMediaInfo?.() ?? { currentTimeSec: 0, isPlaying: false, activeClipId: null },
      // [t56] o QA visual precisa do formato REAL do projeto (fallback 16:9
      // honesto quando o ref não preenche — o schema documenta o default)
      getProjectAspect: () => toolContextRef.current.getProjectAspect?.() ?? '16:9',
      askClarification: (q) => askClarPonteRef.current(q), // P6: o gate abre NO APP
      // sub-agente = o MESMO cérebro de delegação (sem key: falha honesta do provider)
      runSubAgent: (role, task, context) => runSubAgentOnce(role, task, context),
      // [t65/d6] canal de progresso: o host resolve o jobId do comando
      // externo CORRENTE (currentJobIdRef) — a tool só narra a porcentagem
      reportJobProgress: (pct, label) => {
        const jobId = currentJobIdRef.current;
        if (jobId !== null) ponteStore.recordJobProgress(jobId, currentActionFor(jobId), pct, label);
      },
    });
    ponteBridgeRef.current = createPonteBridge({
      mode: () => ponteStore.getState().pairing.mode, // camada 3 física, viva
      executor,
      getContextCtx: () => toolContextRef.current, // P4: o builder do t23, getters ref-frescos
      link: () => {
        const s = ponteStore.getState().link;
        return { lastSeenMs: s?.lastSeenMs ?? null, unconfirmedResults: s?.unconfirmedResults ?? 0 };
      },
      // [t65/d6] os jobs do host: o ponte_status serve progresso 10-em-10
      // e os resultados pós-teto PRESERVADOS (o limbo do comando 158 do campo morre)
      jobs: () => ponteStore.jobViews(),
      // [t65/d3] as respostas do dono: as NOVAS viajam INTEIRAS no
      // ponte_get_context (a cura da resposta truncada/enterrada do campo)
      clarifications: () => ponteStore.getState().clarifications,
      ackClarifications: () => ponteStore.markClarificationsServed(),
      getPlanPhase: () => planMode.phase(), // a IA lê a aprovação no ponte_status
      preflight: () => {
        const s = ponteStore.getState().pairing;
        if (s.paused === true) return 'execução pausada pelo usuário no app — retome no painel da ponte';
        if (isRunningRef.current === true) return 'turno interno em execução — reenvie quando ele terminar';
        return null;
      },
      auditLine: (line) => ponteStore.recordAuditLine(line), // camada 5: JSONL (o fs é do main/A1)
      logDecision: (tool, reason) => worklogManager.logDecision(tool, reason), // EX2: worklog da sessão
    });
    const poller = createPontePoller({
      relayUrl: url,
      agentToken: token,
      // [v1.7.11/campo] TODO fetch da ponte com teto de 30s — o campo provou
      // o furo: postResult com window.fetch puro pendurava PARA SEMPRE num
      // relay meio-morto (resultado de turno perdido, fila unconfirmed nunca
      // alimentada, download "que nunca responde"). Com AbortSignal, o POST
      // sempre settle: falha de rede entra no catch → unconfirmed → retentativa.
      fetchImpl: (u, init) => window.fetch(u, { ...init, signal: AbortSignal.timeout(30_000) }),
    });

    // holder de objeto: narrowing literal de closure não atravessa await (strict)
    const halt = { flag: false };
    const halted = (): boolean => halt.flag;
    let timer = 0;
    // [t61/bug3] UM turno pesado por vez, SEM TRAVAR O LOOP: o turno em voo é
    // cronometrado pelo teto (dispatchPolicy) e o loop SEGUE pollando — o ping
    // responde DURANTE a transcrição (E2E do líder). Reentrega do MESMO id é
    // pulada (o dedup do bridge serve o resultado quando ele chegar).
    let inflight: { id: number } | null = null;
    const loop = async () => {
      while (halt.flag !== true) {
        try {
          const outcome = await poller.step();
          ponteStore.recordLink(outcome.snapshot); // P3/P12/P13: o painel lê o REAL
          for (const cmd of outcome.commands) {
            if (halted() === true) break;
            const decision = decideDispatch(cmd, inflight);
            if (decision === 'heavy-duplicate-skip') continue; // lease reentregou o turno em voo
            if (decision === 'heavy-busy-refuse') {
              await poller.postResult(
                resultPayload(cmd.id, {
                  ok: false,
                  error: 'turno externo em execução (um comando pesado por vez) — reenvie quando o atual terminar',
                  durationMs: 0,
                }),
              );
              continue;
            }
            if (decision === 'meta-serve') {
              // leitura rápida (ping/status/context): NA HORA, mesmo com turno pesado em voo
              const payload = await runExternalTurnRef.current(cmd);
              await poller.postResult(payload); // U3-U5
              continue;
            }
            // heavy-execute: com teto de segurança, SEM await — o loop segue pollando
            inflight = { id: cmd.id };
            // [t65/d6] o job NASCE no host: o externo vê o pesado CORRENDO
            ponteStore.recordJobProgress(cmd.id, cmd.action, 0, labelForAction(cmd.action));
            void withTurnDeadline(runExternalTurnRef.current(cmd), cmd, {
              set: (fn, ms) => window.setTimeout(fn, ms),
              clear: (h) => window.clearTimeout(h as number),
            }, resultPayload, PONTE_EXTERNAL_TURN_TIMEOUT_MS, (jobId, action, kind, summary, payload) => {
              // 'done' = venceu antes do teto; 'late' = concluiu DEPOIS (o
              // limbo do comando 158 do campo morre: resultado preservado no ponte_status)
              // [v1.7.11/campo] o payload COMPLETO viaja junto — os segments
              // do word-sync tardio ficam utilizáveis no lateResult.data.
              ponteStore.closeJob(jobId, kind, summary, payload);
            })
              .then(async (payload) => {
                await poller.postResult(payload); // U3-U5: resultado postado assim que vence
              })
              .catch(async (e: unknown) => {
                // o transporte pega tudo — isto aqui é cinto E suspenso
                await poller.postResult(
                  resultPayload(cmd.id, {
                    ok: false,
                    error: `host falhou fora do contrato postando o turno: ${e instanceof Error ? e.message : String(e)}`,
                    durationMs: 0,
                  }),
                );
              })
              .finally(() => {
                if (inflight !== null && inflight.id === cmd.id) inflight = null;
              });
          }
          if (outcome.halted === true) break; // 401: pareamento morto (P11) — para de pollar
          const wait = Math.max(250, outcome.waitMs);
          await new Promise<void>((resolve) => {
            timer = window.setTimeout(resolve, wait);
          });
        } catch (e) {
          // [t61/bug3] o loop NÃO morre mais em silêncio: buraco fora do contrato
          // é registrado no worklog e o transporte respira e segue (backoff 1s).
          worklogManager.logDecision(
            'ponte_loop',
            `exceção fora do contrato (loop segue vivo): ${e instanceof Error ? e.message : String(e)}`,
          );
          await new Promise<void>((resolve) => {
            timer = window.setTimeout(resolve, 1000);
          });
        }
      }
    };
    void loop();
    const stop = () => {
      halt.flag = true;
      window.clearTimeout(timer);
    };
    ponteHostRef.current = { agentToken: token, stop };
    return stop;
  }, [pontePairingKey]);
}
