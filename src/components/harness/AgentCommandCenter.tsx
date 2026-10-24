'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { AgentChatMessage, AgentClarificationQuestion } from '@/lib/agent/types';
import { AgentRuntime, AgentRuntimeEvents, runSubAgentOnce } from '@/lib/agent/agentRuntime';
import { ToolExecutionContext, createToolExecutor } from '@/lib/agent/toolExecutor';
import { SLASH_COMMANDS, filterSlashCommands, SlashCommand } from '@/lib/agent/slashCommands';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { skillsListingForChat } from '@/lib/agent/skills';
import { approveGate, approveRecentGates, looksLikeApproval } from '@/lib/agent/toolExecutor';
// [t24/P0] PLAN MODE — a UI reflete a MESMA máquina do executor: o card
// Aprovar/Editar/Rejeitar nasce dentro do turno que propôs o plano.
import { planMode, PlanView, MUTATING_TOOLS } from '@/lib/agent/planMode';
import { PlanCard } from '@/components/agent/PlanCard';
// [t25/P0] REVERTER TURNO (J6-J7) — contagem REAL de mutações do turno
// (eventos onToolEnd × MUTATING_TOOLS) e narração no worklog.
import { worklogManager } from '@/lib/agent/worklogManager';
// [t20/J10] HUD da sessão (spec §5.1): a conta na cara, ao vivo — o gargalo
// do llmClient anota cada chamada no usageStore e este chip re-renderiza na
// hora (Q2/Q3), SEM timers (subscribe, molde planMode).
import { usageStore } from '@/lib/agent/usageStore';
import { usageChip } from '@/lib/agent/usageFormat';
// [t30/C3-C4] MODO PONTE — dois cérebros, UMA superfície: o turno EXTERNO
// atravessa o MESMO createToolExecutor (gates t24, snapshots t25, plan P7) e
// vira um ChatTurn IGUAL ao interno (cards, clarificação, plano, reversão).
// O poller/bridge são libs PURAS (commits 1-3); AQUI vive só o HOST renderer
// que dirige a cadência — o A1 puxa pro main/IPC pós-t28 (spec §2).
import { ponteStore } from '@/lib/agent/ponte/ponteStore';
import { createPontePoller } from '@/lib/agent/ponte/relayClient';
import { createPonteBridge } from '@/lib/agent/ponte/bridge';
import { resultPayload, type PonteExternalCommand, type PonteResultPayload } from '@/lib/agent/ponte/protocol';
// [t21/P1] ThinkingBox (ex-órfã da t22) = bloco do pensamento do MODELO no
// ThinkingCard — dois blocos rotulados: atividade do agente × pensamento real.
import { ThinkingBox } from '@/components/agent/ThinkingBox';
// [t21/P1] thinking REAL: nível do turno + rótulo honesto — a lib é a fonte
// única (pref por provider:model); o runtime lê a MESMA chave.
import { getEffectiveThinkingLevel, ThinkingLevel, THINKING_LEVELS } from '@/lib/agent/thinkingLevels';
import { subAgentRouter } from '@/lib/agent/subAgentRouter';
// [t33] fluxo de export (decisão t31-B do Luke): briefing no início com specs
// REAIS + auto-export no fim do turno mutado + grelha de modos.
import {
  buildExportFlowQuestion,
  describeProjectForExport,
  modeFromClarificationAnswer,
  applyExportFlowDecision,
  createBrowserExportFlowStore,
  hasAskedExportFlow,
  markExportFlowAsked,
  readExportFlowState,
} from '@/lib/agent/exportFlow';
import { AgentMode } from '@/lib/agent/types';
import { mapExportPreset } from '@/lib/editor/exportPresetMap';
import { canExport, exportVideo, exportWav } from '@/lib/editor/exporter';
import { deliverExport } from '@/lib/editor/desktop';
import { useProject } from '@/lib/editor/store';
import { toast } from 'sonner';
import {
  ChevronRight,
  ChevronDown,
  Send,
  Loader2,
  Wrench,
  Bot,
  Scissors,
  Type,
  Code2,
  Volume2,
  Check,
  Square,
  ArrowUp,
  Zap,
  ShieldCheck,
  PenLine,
  Command,
  HelpCircle,
  RotateCcw,
  X,
} from 'lucide-react';

/* ------------------------------------------------------------------ */

interface AgentCommandCenterProps {
  /** Contexto real de ferramentas fornecido pelo workspace. */
  toolContext: Omit<ToolExecutionContext, 'runSubAgent'>;
  project: {
    projectName?: string;
    aspectRatio?: string;
    fps?: number;
    environmentNote?: string;
  };
  onStatusChange?: (status: 'idle' | 'thinking' | 'executing') => void;
}

interface ActiveToolCard {
  key: string;
  name: string;
  params: Record<string, any>;
  status: 'running' | 'success' | 'failed';
  result?: string;
  durationMs?: number;
}

interface SubagentCard {
  key: string;
  role: string;
  task: string;
  status: 'running' | 'done' | 'failed';
  result?: string;
}

/**
 * Um turno = uma interação completa, em ORDEM CRONOLÓGICA REAL:
 * pergunta do usuário → raciocínio → sub-agentes → ferramentas → resposta final.
 * A resposta fica sempre EMBAIXO do que a produziu (nunca mais em cima).
 */
interface ChatTurn {
  id: string;
  userText: string;
  status: 'running' | 'done';
  thinkingSteps: string[];
  /** [t21] pensamento REAL do modelo neste turno — só provenance measured
   *  (c1): cada entrada é o que o provedor de fato devolveu, nunca sintético. */
  modelThoughts: { text: string; tokens?: number }[];
  /** [t21] nível de thinking ATIVO quando o turno começou (captura por
   *  turno: trocar nível vale para a PRÓXIMA mensagem, spec §6). */
  thinkingLevel: ThinkingLevel;
  thinkingTimeSec?: number;
  subagents: SubagentCard[];
  tools: ActiveToolCard[];
  finalMessage?: string;
  error?: string;
  clarification?: AgentClarificationQuestion & { gateKey?: string };
  /** [t24] plano proposto neste turno — o PlanCard fica ancorado aqui. */
  planId?: string;
  /** [t24] chip de aprovação (turno sintético pós-botão Aprovar). */
  approvalChip?: string;
  /** [t25/J6] snapshot pré-turno (evento onTurnSnapshot) — a âncora do botão. */
  revertSnapshotId?: string;
  /** [t25/c1] o turno mutou de VERDADE (mutação bem-sucedida contada em
   *  onToolEnd × MUTATING_TOOLS) — gate do botão "Reverter turno". */
  turnMutated?: boolean;
  /** [t25/J6] quando o turno foi revertido pelo usuário. */
  revertedAt?: number;
  /** [t25/c2] narração da reversão (chip honesto, molde approvalChip). */
  revertChip?: string;
  /** [t25/EX3] falha honesta da reversão (sem restauração vazia). */
  revertError?: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  edição: 'Edição',
  animação: 'Animação',
  áudio: 'Áudio',
  sessão: 'Sessão',
  ajuda: 'Ajuda',
};

export function AgentCommandCenter({ toolContext, project, onStatusChange }: AgentCommandCenterProps) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [prompt, setPrompt] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  // [t33] grelha de modos (full_access×supervisionado×plano) — master config é
  // a fonte única; o seletor grava lá e o planMode lê SEMPRE (sem cópia local).
  const [agentMode, setAgentMode] = useState<AgentMode>(() => {
    try {
      return subAgentRouter.getConfig().agentMode ?? 'supervised';
    } catch {
      return 'supervised';
    }
  });
  // [t33] mutação REAL do turno corrente — âncora do auto-export no fim.
  const turnMutatedRef = useRef(false);
  const [isThinkingOpen, setIsThinkingOpen] = useState(true);
  const [clarificationAnswer, setClarificationAnswer] = useState('');
  const [slashIndex, setSlashIndex] = useState(0);
  // [t25/EX2] confirmação em 2 cliques SEM timer e SEM setTimeout: o 1º clique
  // arma ("confirmar reversão?"), o 2º executa; "cancelar" desarma. Clique
  // acidental não destrói trabalho — e zero coreografia (família t22 morta).
  const [confirmRevertId, setConfirmRevertId] = useState<string | null>(null);

  const runtimeRef = useRef<AgentRuntime | null>(null);
  const toolContextRef = useRef(toolContext);
  // [t30/rt] sync pós-render (react-hooks/refs): o runtime/executor lê o ref
  // na HORA DA CHAMADA (nunca durante render), então a frescorância "a cada
  // render o runtime vê o estado mais fresco" continua idêntica — só a
  // atribuição mudou de lugar (era durante a renderização, regra nova proíbe).
  useEffect(() => {
    toolContextRef.current = toolContext;
  });
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const runningTurnIdRef = useRef<string | null>(null);

  // [t24] PLAN MODE — a UI assina a MESMA máquina do executor: cada mudança
  // de fase/passo re-renderiza o card. O callback usa apenas valores
  // estáveis (setPlanView/setTurns/runningTurnIdRef), então assinar uma vez
  // é seguro — e refs só são LIDAS dentro do callback, nunca na renderização.
  const [planView, setPlanView] = useState<PlanView | null>(() => planMode.buildView());
  useEffect(
    () =>
      planMode.subscribe(() => {
        const v = planMode.buildView();
        setPlanView(v);
        // plano recém-proposto dentro do turno em execução → ancora o card no turno
        const turnId = runningTurnIdRef.current;
        if (v && v.phase === 'proposed' && turnId) {
          setTurns((prev) => prev.map((t) => (t.id === turnId && !t.planId ? { ...t, planId: v.plan.id } : t)));
        }
      }),
    []
  );

  // [t20/J10] liveness do HUD sem timers (Q2: o usuário vê o turno "engordar"
  // a conta em tempo real): o gargalo anota → o store emite → o chip re-renderiza.
  const [, setUsageTick] = useState(0);
  useEffect(() => usageStore.subscribe(() => setUsageTick((v) => v + 1)), []);

  /* ---------------- [t30/C3-C4] HOST DA PONTE — turno externo ----------------- */

  // O RENDERER é o host da cadência HOJE: a lib é PURA (step() devolve waitMs
  // e o HOST dorme — commit 2); o A1 puxa o poller pro main/IPC pós-t28
  // (spec §2) e este bloco encolhe pro wire dele. O setTimeout abaixo agenda
  // o POLL REAL (o waitMs que a lib mandou), não coreografia — a família D9
  // não mora aqui, e src/lib/agent/ponte segue ZERO timers por construção.
  const [, setPonteTick] = useState(0);
  useEffect(() => ponteStore.subscribe(() => setPonteTick((v) => v + 1)), []);

  // espelhos frescos pro loop — sync PÓS-render (react-hooks/refs: a leitura
  // dos refs em render é proibida; o efeito roda a cada commit e o loop só
  // lê os refs na hora da chamada, então a frescorância é a mesma)
  const isRunningRef = useRef(isRunning);
  const onStatusRef = useRef(onStatusChange);
  const askClarPonteRef = useRef<(q: {
    question: string;
    options: { label: string; value: string }[];
    allowCustom: boolean;
    gateKey?: string;
  }) => void>(() => {});

  // P6: o gate da ponte abre NO APP, ancorado no turno externo corrente —
  // a MESMA interceptação do modo interno, um só vocabulário de card.
  // (inlined o corpo do updateRunningTurn: a closure não pode ler a
  //  declaração que vem depois — setTurns/runningTurnIdRef já existem aqui)
  useEffect(() => {
    isRunningRef.current = isRunning;
    onStatusRef.current = onStatusChange;
    askClarPonteRef.current = (q) => {
      const turnId = runningTurnIdRef.current;
      if (turnId === null) return;
      setTurns((prev) => {
        const idx = prev.findIndex((t) => t.id === turnId);
        if (idx < 0) return prev;
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          clarification: {
            id: `q_${Date.now()}`,
            question: q.question,
            category: 'custom',
            options: q.options.map((o, i) => ({ id: `opt_${i}`, label: o.label, dataPayload: { value: o.value } })),
            allowCustomText: q.allowCustom,
            customTextPlaceholder: 'Resposta personalizada…',
            gateKey: q.gateKey,
          },
        };
        return next;
      });
    };
  });

  const ponteBridgeRef = useRef<ReturnType<typeof createPonteBridge> | null>(null);
  const runExternalTurnRef = useRef<(cmd: PonteExternalCommand) => Promise<PonteResultPayload>>(
    async () => resultPayload(0, { ok: false, error: 'host da ponte não ativo' }),
  );

  /** Um comando externo = UM turno com cards reais (P5/P7/P8/P14). */
  const runExternalTurn = async (cmd: PonteExternalCommand): Promise<PonteResultPayload> => {
    const bridge = ponteBridgeRef.current;
    if (bridge === null) return resultPayload(cmd.id, { ok: false, error: 'host da ponte não ativo' });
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
    const executor = createToolExecutor({
      getClips: (...a) => toolContextRef.current.getClips(...a),
      setClips: (...a) => toolContextRef.current.setClips(...a),
      log: (...a) => toolContextRef.current.log(...a),
      openExport: () => toolContextRef.current.openExport(),
      setRemotionCode: (c) => toolContextRef.current.setRemotionCode(c),
      getMediaLibrary: () => toolContextRef.current.getMediaLibrary?.() ?? [],
      addMedia: (items) => toolContextRef.current.addMedia?.(items),
      seekTo: (t) => toolContextRef.current.seekTo?.(t),
      getActiveMediaInfo: () =>
        toolContextRef.current.getActiveMediaInfo?.() ?? { currentTimeSec: 0, isPlaying: false, activeClipId: null },
      askClarification: (q) => askClarPonteRef.current(q), // P6: o gate abre NO APP
      // sub-agente = o MESMO cérebro de delegação (sem key: falha honesta do provider)
      runSubAgent: (role, task, context) => runSubAgentOnce(role, task, context),
    });
    ponteBridgeRef.current = createPonteBridge({
      mode: () => ponteStore.getState().pairing.mode, // camada 3 física, viva
      executor,
      getContextCtx: () => toolContextRef.current, // P4: o builder do t23, getters ref-frescos
      link: () => {
        const s = ponteStore.getState().link;
        return { lastSeenMs: s?.lastSeenMs ?? null, unconfirmedResults: s?.unconfirmedResults ?? 0 };
      },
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
      fetchImpl: (u, init) => window.fetch(u, init), // renderer hoje; main = net:fetch do A1
    });

    // holder de objeto: narrowing literal de closure não atravessa await (strict)
    const halt = { flag: false };
    const halted = (): boolean => halt.flag;
    let timer = 0;
    const loop = async () => {
      while (halt.flag !== true) {
        const outcome = await poller.step();
        ponteStore.recordLink(outcome.snapshot); // P3/P12/P13: o painel lê o REAL
        for (const cmd of outcome.commands) {
          if (halted() === true) break;
          const payload = await runExternalTurnRef.current(cmd);
          await poller.postResult(payload); // U3-U5: resultado antes do próximo poll
        }
        if (outcome.halted === true) break; // 401: pareamento morto (P11) — para de pollar
        const wait = Math.max(250, outcome.waitMs);
        await new Promise<void>((resolve) => {
          timer = window.setTimeout(resolve, wait);
        });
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


  const slashQuery = prompt.startsWith('/') ? prompt : '';
  const slashMatches = useMemo(() => filterSlashCommands(slashQuery), [slashQuery]);
  const showSlashPalette = slashQuery !== '' && slashMatches.length > 0 && !isRunning;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns]);

  useEffect(() => {
    if (!showSlashPalette) setSlashIndex(0);
  }, [showSlashPalette]);

  /** Atualiza o turno em execução (o último com status running). */
  const updateRunningTurn = (fn: (t: ChatTurn) => ChatTurn) => {
    // captura o id AGORA (sync) — o updater do setTurns roda no próximo
    // render, quando o ref pode já ter sido limpo pelo finishTurn()
    const turnId = runningTurnIdRef.current;
    if (!turnId) return;
    setTurns((prev) => {
      const idx = prev.findIndex((t) => t.id === turnId);
      if (idx < 0) return prev;
      const next = [...prev];
      next[idx] = fn(next[idx]);
      return next;
    });
  };

  /* ---------------- [t33] auto-export no fim do turno ---------------- */

  /**
   * O MOTOR REAL com o preset salvo (mesmo caminho do hub: mapExportPreset
   * → exportVideo/exportWav → deliverExport). Honestidade EX2: preset fora
   * do pipeline → diz o motivo; sem codecs → diz; falha → diz. Pasta: o
   * deliverExport pergunta no desktop (askExportPath) quando não há default,
   * e o path salvo vira a nova default (lembra pra próxima).
   */
  const maybeAutoExport = async () => {
    const store = createBrowserExportFlowStore();
    const state = readExportFlowState({
      readAutoExport: () => store.readAutoExport(),
      readLastFolder: () => store.readLastFolder(),
    });
    if (!state.autoExportOnFinish) return; // não foi pedido — nada a fazer
    const es = subAgentRouter.getConfig().exportSettings;
    if (!es) return;
    const mapped = mapExportPreset({ resolution: es.resolution, fps: es.fps, codec: es.codec });
    if (!mapped.supported) {
      toast.error(`Auto-export não rodou: ${mapped.motivo}`);
      return;
    }
    if (!canExport()) {
      toast.error('Auto-export não rodou: este navegador não expõe codecs de exportação utilizáveis.');
      return;
    }
    const toastId = `autoexport_${Date.now()}`;
    toast.loading('Auto-export: preparando…', { id: toastId });
    try {
      const out =
        mapped.kind === 'audio'
          ? await exportWav((p) => toast.loading(`Auto-export: ${Math.round(p * 100)}%`, { id: toastId }))
          : await exportVideo(
              { shortSide: mapped.shortSide, fps: mapped.fps, bitrate: mapped.bitrate, format: mapped.format, includeAudio: true },
              (p) => toast.loading(`Auto-export: ${Math.round(p * 100)}%`, { id: toastId })
            );
      const ext = mapped.kind === 'audio' ? 'wav' : mapped.format;
      const base = (es.filename || 'video_editado').replace(/\.[a-z0-9]+$/i, '');
      const finalName = `${base}.${ext}`;
      const savedPath = await deliverExport(out.blob, finalName);
      toast.success(savedPath ? `Auto-export salvo: ${savedPath}` : 'Auto-export: download iniciado', { id: toastId });
      // lembra a pasta (dirname do arquivo salvo) — a default da próxima
      if (savedPath) {
        const dir = savedPath.replace(/[\\/][^\\/]+$/, '');
        if (dir && dir !== savedPath) store.writeLastFolder(dir);
      }
    } catch (e: any) {
      toast.error(`Auto-export falhou: ${e?.message || e}`, { id: toastId });
    }
  };

  /* ---------------- [t33] briefing de export (1ª vez com mídia) ---------------- */

  /**
   * A pergunta nasce quando há mídia NA MESA e ainda não foi feita — card
   * de clarificação (mesma máquina do askClarification) com as specs REAIS
   * do projeto no texto. A resposta é MÁQUINA (grava direto, sem LLM).
   */
  useEffect(() => {
    if (turns.length > 0) return; // conversa já começou — não interrompe
    if (hasAskedExportFlow()) return; // uma vez por máquina
    const media = toolContextRef.current.getMediaLibrary?.() ?? [];
    if (media.length === 0) return; // sem mídia: a pergunta não faz sentido
    const st = useProject.getState();
    const clips = toolContextRef.current.getClips();
    const dur = clips.reduce((acc: number, c: any) => Math.max(acc, (c.startSec || 0) + (c.durationSec || 0)), 0);
    const specs = describeProjectForExport({
      width: st.project?.width,
      height: st.project?.height,
      fps: st.project?.fps,
      durationSec: dur,
      clipCount: clips.length,
    });
    const q = buildExportFlowQuestion(specs);
    markExportFlowAsked();
    setTurns([
      {
        id: `briefing_export_${Date.now()}`,
        userText: '',
        status: 'done' as const,
        thinkingSteps: [],
        modelThoughts: [],
        // [t21] turno de MÁQUINA (briefing de export): nenhum modelo é
        // chamado — nível 'off' honesto, mesmo molde do comando local.
        thinkingLevel: 'off' as const,
        tools: [],
        subagents: [],
        approvalChip: 'Briefing de export — decida como quer exportar quando a edição terminar',
        clarification: {
          id: 'export_flow',
          question: q.question,
          category: 'export' as const,
          options: q.options.map((o) => ({ id: o.id, label: o.label, dataPayload: { value: o.label } })),
          allowCustomText: false,
        },
      },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- runtime ---------------- */

  const ensureRuntime = (): AgentRuntime => {
    if (runtimeRef.current) return runtimeRef.current;

    // IMPORTANTE: delegação via ref — espalhar ...toolContext capturaria
    // closures VELHOS (o agente deixaria de ver mídia/clipes adicionados depois)
    const localCtx: ToolExecutionContext = {
      getClips: (...a) => toolContextRef.current.getClips(...a),
      setClips: (...a) => toolContextRef.current.setClips(...a),
      log: (...a) => toolContextRef.current.log(...a),
      openExport: () => toolContextRef.current.openExport(),
      setRemotionCode: (c) => toolContextRef.current.setRemotionCode(c),
      getMediaLibrary: () => toolContextRef.current.getMediaLibrary?.() ?? [],
      addMedia: (items) => toolContextRef.current.addMedia?.(items),
      seekTo: (t) => toolContextRef.current.seekTo?.(t),
      getActiveMediaInfo: () => toolContextRef.current.getActiveMediaInfo?.() ?? { currentTimeSec: 0, isPlaying: false, activeClipId: null },
      // intercepta askClarification para renderizar o card de pergunta no chat
      askClarification: (q) => {
        updateRunningTurn((t) => ({
          ...t,
          clarification: {
            id: `q_${Date.now()}`,
            question: q.question,
            category: 'custom',
            options: q.options.map((o, i) => ({
              id: `opt_${i}`,
              label: o.label,
              dataPayload: { value: o.value },
            })),
            allowCustomText: q.allowCustom,
            customTextPlaceholder: 'Resposta personalizada…',
            gateKey: (q as any).gateKey,
          },
        }));
      },
    };

    const events: AgentRuntimeEvents = {
      onThinkingStep: (step) => updateRunningTurn((t) => ({ ...t, thinkingSteps: [...t.thinkingSteps, step] })),
      // [t21/c1] pensamento do modelo em bloco PRÓPRIO (separado da atividade
      // do agente) — só o que de fato voltou no response.
      onModelThought: ({ text, tokens }) =>
        updateRunningTurn((t) => ({ ...t, modelThoughts: [...t.modelThoughts, { text, tokens }] })),
      onToolStart: ({ name, params }) => {
        onStatusChange?.('executing');
        updateRunningTurn((t) => ({
          ...t,
          tools: [
            ...t.tools,
            { key: `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name, params, status: 'running' },
          ],
        }));
      },
      onToolEnd: ({ name, ok, result, durationMs }) => {
        updateRunningTurn((t) => {
          const idx = [...t.tools].reverse().findIndex((c) => c.name === name && c.status === 'running');
          if (idx < 0) return t;
          const realIdx = t.tools.length - 1 - idx;
          const tools = [...t.tools];
          tools[realIdx] = { ...tools[realIdx], status: ok ? 'success' : 'failed', result, durationMs };
          // [t25/c1] o gate do botão "Reverter turno" é a MUTAÇÃO REAL do
          // turno: mutante bem-sucedida conta AQUI, no evento REAL da
          // máquina — turno de conversa pura nunca ganha botão ativo.
          const mutatedNow = ok === true && MUTATING_TOOLS.has(name);
          // [t33] o auto-export do fim de turno precisa do mesmo fato REAL.
          if (mutatedNow) turnMutatedRef.current = true;
          return mutatedNow ? { ...t, tools, turnMutated: true } : { ...t, tools };
        });
      },
      onSubagentStart: (role, task) => {
        onStatusChange?.('executing');
        updateRunningTurn((t) => ({
          ...t,
          subagents: [
            ...t.subagents,
            { key: `s_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, role, task, status: 'running' },
          ],
        }));
      },
      onSubagentEnd: (role, result) => {
        updateRunningTurn((t) => {
          const idx = [...t.subagents].reverse().findIndex((c) => c.role === role && c.status === 'running');
          if (idx < 0) return t;
          const realIdx = t.subagents.length - 1 - idx;
          const subagents = [...t.subagents];
          subagents[realIdx] = { ...subagents[realIdx], status: result.startsWith('Sub-agente') && result.includes('falhou') ? 'failed' : 'done', result };
          return { ...t, subagents };
        });
      },
      onFinalMessage: (text) => {
        updateRunningTurn((t) => ({ ...t, finalMessage: text, status: 'done' }));
        finishTurn();
        // [t33] AUTO-EXPORT (decisão t31-B): fim de turno COM mutação real +
        // autoExportOnFinish=true no master config → o motor roda sozinho.
        if (turnMutatedRef.current) {
          turnMutatedRef.current = false;
          void maybeAutoExport();
        }
      },
      onError: (message) => {
        updateRunningTurn((t) => ({ ...t, error: message, status: 'done' }));
        finishTurn();
      },
      // [t25/J6] o nascedouro do turno fotografa a timeline ANTES de qualquer
      // tool (agentRuntime.run) — a UI ancora o id no turno vivo (d1).
      onTurnSnapshot: (snapshotId) => {
        updateRunningTurn((t) => ({ ...t, revertSnapshotId: snapshotId }));
      },
    };

    runtimeRef.current = new AgentRuntime(localCtx, events, project);
    return runtimeRef.current;
  };

  const finishTurn = () => {
    updateRunningTurn((t) => ({ ...t, status: 'done' }));
    runningTurnIdRef.current = null;
    setIsRunning(false);
    onStatusChange?.('idle');
  };

  /* ---------------- execução ---------------- */

  /** Histórico plano (para o LLM) derivado dos turnos concluídos. */
  const historyFromTurns = (): AgentChatMessage[] =>
    turns
      .filter((t) => t.finalMessage || t.error)
      .flatMap((t) => [
        { id: `u_${t.id}`, sender: 'user' as const, timestamp: 0, text: t.userText },
        { id: `a_${t.id}`, sender: 'agent' as const, timestamp: 0, text: t.finalMessage || t.error || '' },
      ]);

  const runPrompt = async (rawText: string) => {
    const textToRun = rawText.trim();
    if (!textToRun || isRunning) return;
    // [t33] novo turno, nova contagem de mutação (âncora do auto-export)
    turnMutatedRef.current = false;

    setPrompt('');

    // comandos locais que não passam pelo LLM
    if (textToRun === '/skills' || textToRun === '/help') {
      const answer = textToRun === '/skills' ? skillsListingForChat() : HELP_TEXT;
      setTurns((prev) => [
        ...prev,
        {
          id: `local_${Date.now()}`,
          userText: textToRun,
          status: 'done',
          thinkingSteps: [],
          // [t21] comando local: NENHUM modelo é chamado — nível 'off' honesto
          modelThoughts: [],
          thinkingLevel: 'off',
          subagents: [],
          tools: [],
          finalMessage: answer,
        },
      ]);
      return;
    }

    const turnId = `turn_${Date.now()}`;
    runningTurnIdRef.current = turnId;
    // [t21] captura o nível no INSTANTE do turno (mesma fonte que o runtime
    // lê — trocar nível depois só vale para a próxima mensagem, spec §6)
    const dir = subAgentRouter.getConfig().mainDirector;
    const turnLevel = getEffectiveThinkingLevel(dir.provider, dir.modelName, dir.customProviderId);
    setTurns((prev) => [
      ...prev,
      {
        id: turnId,
        userText: textToRun,
        status: 'running',
        thinkingSteps: [],
        modelThoughts: [],
        thinkingLevel: turnLevel,
        subagents: [],
        tools: [],
      },
    ]);

    setIsThinkingOpen(true);
    setIsRunning(true);
    onStatusChange?.('thinking');

    const history = historyFromTurns();
    const runtime = ensureRuntime();
    await runtime.run(textToRun, history);

    // registra tempo total no turno
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId && t.thinkingTimeSec === undefined ? { ...t, thinkingTimeSec: 0.1 } : t
      )
    );
  };

  const handleSlashSelect = (cmd: SlashCommand) => {
    if (cmd.action === 'list_skills') {
      setPrompt('');
      runPrompt('/skills');
      return;
    }
    if (cmd.action === 'clear_chat') {
      setTurns([]);
      return;
    }
    setPrompt(cmd.insert || `${cmd.cmd} `);
    inputRef.current?.focus();
  };

  const handleClarificationAnswer = (answer: string) => {
    setClarificationAnswer('');

    // [t33] BRIEFING DE EXPORT — a resposta é MÁQUINA: grava a decisão no
    // master config real (autoExportOnFinish) e NÃO vira prompt pro LLM.
    // Sem match com as opções → o card permanece (pergunta de novo).
    const pendingExport = turns.find((t) => t.clarification?.id === 'export_flow');
    if (pendingExport) {
      const mode = modeFromClarificationAnswer(answer);
      if (!mode) {
        toast.info('Escolha uma das opções do card (Manual, Auto ou Não exportar).');
        return;
      }
      const res = applyExportFlowDecision({ mode }, createBrowserExportFlowStore());
      setTurns((prev) =>
        prev.map((t) =>
          t.clarification?.id === 'export_flow'
            ? {
                ...t,
                clarification: undefined,
                approvalChip:
                  mode === 'auto'
                    ? `Auto-export ATIVO — exporta sozinho ao concluir a edição (preset salvo: ${subAgentRouter.getConfig().exportSettings?.resolution ?? '1080p'})`
                    : mode === 'manual'
                      ? 'Export MANUAL — o diálogo abre quando você quiser (botão Exportar)'
                      : 'Export desativado — o botão Exportar continua disponível quando mudar de ideia',
              }
            : t
        )
      );
      toast.success(
        mode === 'auto'
          ? 'Auto-export ativado: ao concluir uma edição, o vídeo exporta sozinho com o preset salvo.'
          : mode === 'manual'
            ? 'Export manual: use o botão Exportar quando quiser.'
            : 'Sem export automático.'
      );
      return; // decisão gravada pela máquina — nada vai pro LLM
    }

    // a pergunta foi respondida: remove o card e, se era um gate aprovado,
    // registra a aprovação para a reexecução da ferramenta

    // [t30/P6] se a pergunta veio de um turno EXTERNO, a resposta do usuário
    // aprova o gate e NARRA no worklog (a IA lê via ponte_get_context e
    // reenvia com confirmed:true) — NÃO disparamos turno interno: seria o
    // cérebro errado (ou puro ruído de erro sem API key).
    let answeredPonte = { value: false };
    setTurns((prev) =>
      prev.map((t) => {
        if (looksLikeApproval(answer)) {
          if (t.clarification?.gateKey) approveGate(t.clarification.gateKey);
          // mesmo sem gate_key na pergunta, a resposta positiva destrava a operação
          approveRecentGates();
        }
        if (t.clarification === undefined) return t;
        if (t.userText.startsWith('[ponte]')) {
          answeredPonte.value = true;
          worklogManager.logDecision('ponte_clarification', `usuário respondeu no app: "${answer}"`);
          return { ...t, clarification: undefined, approvalChip: `Usuário respondeu: ${answer.slice(0, 120)}` };
        }
        return t.clarification ? { ...t, clarification: undefined } : t;
      })
    );
    if (answeredPonte.value === true) return;
    runPrompt(answer);
  };

  /* ---------------- [t24] PLAN MODE: gate do plano ---------------- */

  /** Botão Aprovar — aprova e DISPARA a execução automática (decisão (c)
   *  aprovada: o passo 5 do J12 é "assistir sem tocar em nada"). */
  const handlePlanApprove = () => {
    const r = planMode.approve();
    if (r.ok !== true) return;
    const v = planMode.buildView();
    if (v === null) return;
    const n = v.plan.steps.length;
    // [t30/P7] plano proposto pelo cérebro EXTERNO: aprovar LIBERA a máquina —
    // os passos chegam pela ponte UM A UM (a skill ensina a ler planPhase no
    // ponte_status). NÃO disparamos turno interno: sem API key seria ruído de
    // erro; com key, seria o cérebro ERRADO executando o plano do outro.
    if (ponteStore.getState().planOrigin === 'ponte') {
      ponteStore.markPlanOrigin(null);
      setTurns((prev) => {
        const idx = [...prev].reverse().findIndex((t) => t.planId === v.plan.id);
        if (idx < 0) return prev;
        const i = prev.length - 1 - idx;
        const next = [...prev];
        next[i] = {
          ...next[i],
          approvalChip: `Plano aprovado — ${n} passo${n > 1 ? 's' : ''} · a IA externa envia os passos pela ponte`,
        };
        return next;
      });
      worklogManager.logDecision(
        'plan_approved',
        `[ponte] usuário aprovou o plano externo (${n} passos) — os comandos dos passos vêm pela ponte`,
      );
      return;
    }
    // turno sintético: chip de aprovação no chat + diretiva para o LLM
    const turnId = `turn_${Date.now()}`;
    runningTurnIdRef.current = turnId;
    // [t21] nível do turno sintético = mesmo instante de captura do runtime
    const dir = subAgentRouter.getConfig().mainDirector;
    const turnLevel = getEffectiveThinkingLevel(dir.provider, dir.modelName, dir.customProviderId);
    setTurns((prev) => [
      ...prev,
      {
        id: turnId,
        userText: `[APROVAÇÃO DO PLANO]`,
        approvalChip: `Plano aprovado — ${n} passo${n > 1 ? 's' : ''}`,
        status: 'running',
        thinkingSteps: [],
        modelThoughts: [],
        thinkingLevel: turnLevel,
        subagents: [],
        tools: [],
      },
    ]);
    setIsThinkingOpen(true);
    setIsRunning(true);
    onStatusChange?.('thinking');
    const runtime = ensureRuntime();
    const history = historyFromTurns();
    void runtime.run(
      `[APROVAÇÃO DO PLANO REGISTRADA PELO USUÁRIO — ${n} passos. Execute-os na ordem: para cada passo, chame a ferramenta do passo com os parâmetros aprovados; o snapshot antes de cada mutação é automático; ferramenta fora do passo corrente exige deviation_reason; se um passo falhar, PARE com erro honesto. Ao concluir todos, reporte o resultado final (o que mudou, duração antes→depois, próximo passo sugerido).]`,
      history
    );
  };

  const handlePlanReject = (reason?: string) => {
    // [t30/P7] rejeição de plano externo limpa a origem (o próximo plan_propose
    // renova) — a IA lê a fase "idle" pelo ponte_status e re-proponha com o motivo.
    if (ponteStore.getState().planOrigin === 'ponte') ponteStore.markPlanOrigin(null);
    planMode.reject(reason);
  };

  const handlePlanEdit = (steps: { n: number; action: string; tool: string; target?: string; doneCriterion: string; params?: Record<string, any> }[]) => {
    planMode.applyUserEdit(steps);
  };

  /* ---------------- [t25] REVERTER TURNO / PASSO (J6-J7) ---------------- */

  /**
   * J6 — Reverter o TURNO inteiro: a máquina valida, restaura via
   * ctx.setClips (o mesmo caminho do rollbackSnapshot), marca os passos
   * executados no turno e NARRA (chip + logDecision, c2). O turno id
   * `turn_<Date.now()>` carrega o início dele — a âncora da marcação.
   * Falha honesta: nada de restauração vazia (EX 3).
   */
  const handleRevertTurn = (turnId: string) => {
    setConfirmRevertId(null);
    const turn = turns.find((t) => t.id === turnId);
    if (!turn || !turn.revertSnapshotId) return;
    if (turn.revertedAt) return; // já revertido — nunca botão morto-enganador
    const turnStartedAt = Number(String(turnId).replace(/^turn_/, '')) || 0;
    const r = planMode.revertTurn(
      turn.revertSnapshotId,
      turnStartedAt,
      (clips) => toolContextRef.current.setClips(clips as any[])
    );
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId
          ? r.ok === true
            ? { ...t, revertedAt: Date.now(), revertChip: r.chip, revertError: undefined }
            : { ...t, revertError: r.summary }
          : t
      )
    );
    if (r.ok !== true) {
      // erro honesto na cara — NADA foi restaurado (EX 3)
      worklogManager.logDecision('turno_revert_falhou', `tentativa de reversão falhou (snapshot ${turn.revertSnapshotId}): ${r.summary}`);
    }
  };

  /**
   * J7 — Reverter SÓ o passo (o "reverti o que não gostei"): a máquina faz
   * validação → restauro → marcação em cascata → narração; o chip honesto
   * ancora no turno que hospeda o PlanCard (c2 — narração nos dois níveis).
   */
  const handleRevertStep = (stepN: number) => {
    const r = planMode.revertStepByUser(
      stepN,
      (clips) => toolContextRef.current.setClips(clips as any[]),
      'desfazer pedido pelo usuário no card do plano'
    );
    const planId = planMode.getPlan()?.id;
    setTurns((prev) =>
      prev.map((t) => {
        if (planId && t.planId === planId) {
          return r.ok === true
            ? { ...t, revertChip: r.chip, revertError: undefined }
            : { ...t, revertError: r.summary };
        }
        return t;
      })
    );
    if (r.ok !== true) {
      worklogManager.logDecision('plan_step_revert_falhou', `tentativa de reversão do passo ${stepN} falhou: ${r.summary}`);
    }
  };

  /* ---------------- render ---------------- */

  // [t20/J10] HUD da sessão (§5.1) — recalculado a cada render: o subscribe
  // acima garante render novo a cada chamada anotada no gargalo.
  const chip = usageChip(usageStore.getSession());

  return (
    <div className="flex flex-col h-full bg-[var(--s0)] text-[var(--t1)] select-none overflow-hidden font-sans">
      {/* [t20/J10] HUD DA SESSÃO (spec §5.1): chamadas/tokens/custo do filtro
          "sessão atual" sempre visíveis no topo do copiloto; tooltip com o
          split entrada/saída. Q0: "· 0 chamadas · 0 tokens" é zero DE VERDADE,
          declarado — nunca "—" fingindo carregamento. */}
      {/* [t43] UMA barra de sessão, compacta e profissional (antes: 3 barras
          empilhadas — HUD + grelha de modos com emoji + faixa — roubando ~90px
          do feed; a dor do teste: "design muito bagunçado"). Modos com ÍCONES
          lucide à esquerda, HUD de uso (t20 §5.1) à direita. A faixa honesta
          da Ponte (t35/MC3) segue logo abaixo, só quando o Diretor é Ponte. */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-5 pt-3 pb-2 bg-[var(--s0)]">
        <div className="flex items-center gap-1">
          {([
            { id: 'full_access', label: 'Full Access', icon: Zap, hint: 'Sem perguntas: plano auto-aprovado, executa direto — parar e reverter seguem ativos' },
            { id: 'supervised', label: 'Supervisionado', icon: ShieldCheck, hint: 'Padrão: o agente propõe o plano e espera você aprovar' },
            { id: 'plan_only', label: 'Plano', icon: PenLine, hint: 'Só rascunha: o agente planeja mas nada executa' },
          ] as { id: AgentMode; label: string; icon: typeof Zap; hint: string }[]).map((m) => {
            const Icon = m.icon;
            const active = agentMode === m.id;
            return (
              <Tooltip key={m.id}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => {
                      setAgentMode(m.id);
                      try {
                        subAgentRouter.updateConfig({ agentMode: m.id });
                      } catch {
                        /* config indisponível: o estado local segura a UI até gravar */
                      }
                      toast.info(
                        m.id === 'full_access'
                          ? 'Full Access: o agente executa sem pedir aprovação — o freio (parar/reverter) segue na barra inferior.'
                          : m.id === 'supervised'
                            ? 'Supervisionado: planos esperam sua aprovação.'
                            : 'Modo Plano: o agente só rascunha, nada executa.'
                      );
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                      active
                        ? 'bg-[var(--acc-soft)] border-[var(--gc-blue)] text-[var(--t1)]'
                        : 'bg-[var(--s2)] border-[var(--b1)] text-[var(--t3)] hover:text-[var(--t2)]'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{m.label}</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>{m.hint}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className="font-mono text-[11px] text-[var(--t3)] select-none cursor-default whitespace-nowrap"
            >
              {chip.label}
            </span>
          </TooltipTrigger>
          <TooltipContent>{chip.tooltip}</TooltipContent>
        </Tooltip>
      </div>

      {/* [t35/MC3] FAIXA HONESTA — Diretor=Ponte: o cérebro interno está
          DESLIGADO por escolha do usuário (spec-modelcenter §3.5); sem isto o
          usuário digita num chat que não responde sem saber por quê. Leitura
          render-fresh do master config (mesma fonte que o runtime lê a cada
          turno) — zero estado duplicado, zero timer. */}
      {subAgentRouter.getConfig().mainDirector.provider === 'ponte' && (
        <div
          data-ponte-runtime-strip
          className="shrink-0 mx-5 mb-2 px-3 py-2 rounded-lg bg-[var(--acc-soft)] border border-[var(--acc-border)] text-xs text-[var(--t2)] leading-relaxed"
        >
          Cérebro ativo: <b className="text-[var(--t1)]">Ponte (IA externa)</b> — runtime interno desligado (zero
          gasto de API local enquanto o cérebro externo dirige). Os comandos chegam colando o bloco de pareamento no
          chat da sua IA-web; os turnos externos continuam neste mesmo chat, com plano, gates e reversão.
        </div>
      )}

      {/* Feed cronológico: cada turno na ordem real em que aconteceu */}
      <div className="flex-1 overflow-y-auto py-6 timeline-scroll select-text cursor-text">
        <div className="max-w-2xl mx-auto w-full px-5 space-y-6">
          {turns.length === 0 && <EmptyState onQuickAction={(cmd) => runPrompt(cmd)} />}

          {turns.map((turn) => (
            <div key={turn.id} className="space-y-3">
              {/* 1. pergunta do usuário — ou chip de aprovação (turno sintético t24) */}
              {turn.approvalChip ? (
                <div className="flex justify-end">
                  <div className="flex items-center gap-2 max-w-[85%] rounded-2xl rounded-br-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-300">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>{turn.approvalChip}</span>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[var(--acc-soft)] px-4 py-2.5 text-sm text-[var(--t1)] leading-relaxed whitespace-pre-wrap">
                    {turn.userText}
                  </div>
                </div>
              )}

              {/* 2. raciocínio — atividade do AGENTE × pensamento do MODELO
                  em blocos separados (spec t17 v2 §5) */}
              {turn.thinkingSteps.length > 0 && (
                <ThinkingCard
                  steps={turn.thinkingSteps}
                  modelThoughts={turn.modelThoughts}
                  level={turn.thinkingLevel}
                  isOpen={isThinkingOpen}
                  onToggle={() => setIsThinkingOpen(!isThinkingOpen)}
                  isRunning={turn.status === 'running'}
                  seconds={turn.thinkingTimeSec ?? 0}
                />
              )}

              {/* 3. sub-agentes */}
              {turn.subagents.map((s) => (
                <SubagentCardView key={s.key} card={s} />
              ))}

              {/* 4. ferramentas */}
              {turn.tools.map((t) => (
                <ToolCardView key={t.key} card={t} />
              ))}

              {/* 5. RESPOSTA FINAL — sempre embaixo, após tudo que a produziu */}
              {turn.finalMessage && (
                <div className="flex gap-3 items-start">
                  <div className="w-7 h-7 rounded-full bg-[var(--gc-blue)] text-white flex items-center justify-center shrink-0 text-[10px] font-semibold">
                    GC
                  </div>
                  <div className="flex-1 pt-1 text-sm text-[var(--t1)] leading-relaxed whitespace-pre-wrap">
                    {renderMarkdownLite(turn.finalMessage)}
                  </div>
                </div>
              )}

              {/* erro do turno */}
              {turn.error && !turn.finalMessage && (
                <div className="flex gap-3 items-start">
                  <div className="w-7 h-7 rounded-full bg-[var(--err)] text-white flex items-center justify-center shrink-0 text-[10px] font-semibold">
                    !
                  </div>
                  <div className="flex-1 pt-1 text-sm text-[var(--err)] leading-relaxed whitespace-pre-wrap">
                    {renderMarkdownLite(turn.error)}
                  </div>
                </div>
              )}

              {/* [t25/J6] REVERTER TURNO — no FIM do turno concluído (J8: o
                  parcial de um turno abortado também é revertível). Nasce
                  habilitado SÓ em turno que mutou de VERDADE (c1); turno de
                  conversa pura = desabilitado com tooltip honesto. 2 cliques
                  SEM timer (EX2): o 1º arma, o 2º executa, "cancelar" desarma. */}
              {turn.status === 'done' && turn.revertSnapshotId && !turn.revertedAt && (
                <div className="flex items-center justify-end gap-2 flex-wrap">
                  {turn.revertError && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="text-[11px] text-[var(--err)] max-w-[70%] text-right">
                          {turn.revertError.slice(0, 140)}
                          {turn.revertError.length > 140 ? '…' : ''}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>{turn.revertError}</TooltipContent>
                    </Tooltip>
                  )}
                  {confirmRevertId === turn.id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleRevertTurn(turn.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-red-500/50 bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Confirmar reversão do turno?</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRevertId(null)}
                        className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs border border-[var(--b1)] bg-[var(--s0)] text-[var(--t2)] hover:bg-[var(--s2)] transition-colors"
                      >
                        <X className="w-3 h-3" />
                        <span>cancelar</span>
                      </button>
                    </>
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          disabled={turn.turnMutated !== true}
                          onClick={() => setConfirmRevertId(turn.id)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                            turn.turnMutated === true
                              ? 'bg-[var(--s0)] hover:bg-[var(--s2)] text-[var(--t1)] border-[var(--b1)]'
                              : 'bg-[var(--s2)] text-[var(--t2)] border-[var(--b1)] opacity-60 cursor-not-allowed'
                          }`}
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reverter turno</span>
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>
                        {turn.turnMutated === true
                          ? 'Restaura a timeline ao estado exato de antes deste turno (clipes, velocidades, código de track) — passos posteriores voltam junto'
                          : 'Nada mudou neste turno — não há o que reverter'}
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>
              )}

              {/* [t25/c2] narração da reversão — chip honesto no fim do turno
                  (molde approvalChip): a reversão também é real e narrada. */}
              {turn.revertChip && (
                <div className="flex justify-end">
                  <div className="flex items-center gap-2 max-w-[85%] rounded-2xl rounded-br-md border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm text-amber-300">
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>{turn.revertChip}</span>
                  </div>
                </div>
              )}

              {/* pergunta pendente: continua visível mesmo depois do turno fechar —
                  o agente pode terminar esperando a resposta do usuário */}
              {turn.clarification && (
                <ClarificationCard
                  question={turn.clarification}
                  answerDraft={clarificationAnswer}
                  onAnswerDraft={setClarificationAnswer}
                  onAnswer={handleClarificationAnswer}
                />
              )}

              {/* [t24] PLAN CARD — ancorado no turno que propôs o plano; os
                  estados de passo são reflexo dos eventos REAIS da máquina
                  (zero coreografia — família t22 morta). [t25/J7] cada passo
                  executado carrega seu "Desfazer" com a cascata anunciada. */}
              {turn.planId && planView && planView.plan.id === turn.planId && (
                <PlanCard
                  view={planView}
                  busy={isRunning}
                  onApprove={handlePlanApprove}
                  onReject={handlePlanReject}
                  onEdit={handlePlanEdit}
                  onRevertStep={handleRevertStep}
                />
              )}
            </div>
          ))}

          {/* [t24] plano pendente sem turno-vivo (sessão restaurada do
              localStorage ou chat limpo): o gate NUNCA some — o card flutua
              no fim do feed até o usuário decidir. */}
          {planView && planView.pendingGate && !turns.some((t) => t.planId === planView.plan.id) && (
            <PlanCard
              view={planView}
              busy={isRunning}
              onApprove={handlePlanApprove}
              onReject={handlePlanReject}
              onEdit={handlePlanEdit}
              onRevertStep={handleRevertStep}
            />
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input + paleta de comandos */}
      <div className="p-4 shrink-0 bg-[var(--s0)]">
        <div className="max-w-2xl mx-auto w-full relative">
          {showSlashPalette && (
            <SlashPalette
              commands={slashMatches}
              activeIndex={slashIndex}
              onSelect={handleSlashSelect}
              onActiveChange={setSlashIndex}
            />
          )}

          <div className="rounded-2xl border border-[var(--b2)] bg-[var(--s0)] focus-within:border-[var(--gc-blue)] focus-within:ring-2 focus-within:ring-[var(--gc-blue)]/15 transition-all shadow-[0_2px_8px_rgba(20,30,70,0.04)] overflow-hidden">
            <Textarea
              ref={inputRef}
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (showSlashPalette) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSlashIndex((i) => Math.min(i + 1, slashMatches.length - 1));
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSlashIndex((i) => Math.max(i - 1, 0));
                    return;
                  }
                  if (e.key === 'Tab' || (e.key === 'Enter' && slashMatches.length === 1)) {
                    e.preventDefault();
                    handleSlashSelect(slashMatches[slashIndex] || slashMatches[0]);
                    return;
                  }
                  if (e.key === 'Escape') {
                    setPrompt('');
                    return;
                  }
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (showSlashPalette) {
                    handleSlashSelect(slashMatches[slashIndex] || slashMatches[0]);
                  } else {
                    runPrompt(prompt);
                  }
                }
              }}
              placeholder="Descreva a edição, ou digite / para ver os comandos…"
              className="w-full min-h-0 field-sizing-fixed rounded-none border-none shadow-none bg-transparent dark:bg-transparent px-4 pt-3 pb-1 text-sm text-[var(--t1)] placeholder:text-[var(--t3)] outline-none resize-none font-sans focus-visible:ring-0"
            />

            <div className="px-3 pb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-[var(--t2)]">
                <span className="px-2 py-0.5 rounded-md bg-[var(--s2)] border border-[var(--b1)] text-[var(--t2)] flex items-center gap-1">
                  <Command className="w-3 h-3" /> comandos
                </span>
                <span className="hidden sm:inline">Shift+Enter quebra linha</span>
              </div>

              {isRunning ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      onClick={() => runtimeRef.current?.abort()}
                      className="w-8 h-8 rounded-full p-0 gap-0 shadow-none bg-[var(--err)] hover:bg-[var(--err)] text-white flex items-center justify-center transition-all btn-tactile focus-visible:ring-0"
                    >
                      <Square className="size-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Parar execução</TooltipContent>
                </Tooltip>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      onClick={() => runPrompt(prompt)}
                      disabled={!prompt.trim()}
                      className="w-8 h-8 rounded-full p-0 gap-0 shadow-none bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:bg-[var(--b2)] disabled:opacity-100 text-white flex items-center justify-center transition-all btn-tactile focus-visible:ring-0"
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Executar</TooltipContent>
                </Tooltip>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* [t51] widget de takeover REMOVIDO por pedido de campo ("a tela que
          aparece que o agente está sendo executado ou o controle é seu pode
          remover"). Nada se perde: PARAR segue no composer (vira ⏹ durante o
          turno) e REVERTER segue por turno nos cards do feed. */}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Subcomponentes                                                      */
/* ------------------------------------------------------------------ */

function EmptyState({ onQuickAction }: { onQuickAction: (cmd: string) => void }) {
  const quickActions = [
    { cmd: '/silence', title: 'Remover silêncios', desc: 'Corta pausas mortas da fala', icon: Scissors },
    { cmd: '/subtitles', title: 'Legendas sincronizadas', desc: 'Palavra por palavra, estilo viral', icon: Type },
    { cmd: '/remotion', title: 'Motion graphic TSX', desc: 'Animação gerada por código', icon: Code2 },
    { cmd: '/ducking', title: 'Auto-ducking', desc: 'Música baixa sob a fala', icon: Volume2 },
  ];

  return (
    <div className="flex flex-col items-center justify-center text-center py-12 space-y-6">
      <div className="w-11 h-11 rounded-full bg-[var(--acc-soft)] border border-[var(--acc-border)] flex items-center justify-center">
        <Bot className="w-5 h-5 text-[var(--gc-blue)]" />
      </div>

      <div className="space-y-1.5">
        <h3 className="text-lg font-medium text-[var(--t1)] tracking-tight">
          Em que vamos trabalhar hoje?
        </h3>
        <p className="text-sm text-[var(--t2)] leading-relaxed max-w-sm mx-auto">
          Descreva a edição em linguagem natural ou use um comando. Digite <span className="font-mono text-[var(--acc-text)]">/</span> no campo abaixo para ver todos os comandos.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5 w-full text-left text-sm pt-2">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.cmd}
              type="button"
              onClick={() => onQuickAction(action.cmd)}
              className="p-3.5 rounded-xl border border-[var(--b1)] bg-[var(--s0)] hover:bg-[var(--s1)] hover:border-[var(--acc-border)] transition-all text-[var(--t1)] btn-tactile group text-left"
            >
              <div className="flex items-center gap-2 mb-1">
                <Icon className="w-4 h-4 text-[var(--gc-blue)]" />
                <span className="font-mono text-xs font-medium text-[var(--acc-text)]">{action.cmd}</span>
              </div>
              <span className="text-[13px] font-medium text-[var(--t1)] block leading-tight">
                {action.title}
              </span>
              <span className="text-xs text-[var(--t2)] block truncate mt-0.5">
                {action.desc}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ThinkingCard({
  steps,
  modelThoughts,
  level,
  isOpen,
  onToggle,
  isRunning,
  seconds,
}: {
  steps: string[];
  /** [t21] pensamento REAL do modelo — cada entrada é provenance measured. */
  modelThoughts: { text: string; tokens?: number }[];
  level: ThinkingLevel;
  isOpen: boolean;
  onToggle: () => void;
  isRunning: boolean;
  seconds: number;
}) {
  const levelLabel = THINKING_LEVELS.find((l) => l.id === level)?.label || level;
  // [t21/c1] spinner honesto: enquanto o modelo não devolveu raciocínio
  // NENHUM, dizemos exatamente isso (nada de "Pensando…" sem provenance)
  const awaitingModel = isRunning === true && modelThoughts.length === 0;
  return (
    <div className="rounded-xl border border-[var(--b1)] bg-[var(--s2)] overflow-hidden text-sm">
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-4 py-2.5 bg-[var(--s2)] flex items-center justify-between text-[var(--t1)] hover:bg-[var(--s2)] transition-colors"
      >
        <div className="flex items-center gap-2">
          {isOpen ? <ChevronDown className="w-3.5 h-3.5 text-[var(--t2)]" /> : <ChevronRight className="w-3.5 h-3.5 text-[var(--t2)]" />}
          <span className="text-[13px] font-medium text-[var(--t1)]">
            {/* [t21] bloco do AGENTE: rótulo honesto — o trabalho do agente,
                não "Pensando…" do modelo (c2) */}
            {isRunning ? 'Agente trabalhando…' : `Processou por ${seconds}s`}
          </span>
        </div>
        {isRunning ? (
          <div className="flex items-center gap-1.5 text-[var(--warn)] text-xs">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>Executando</span>
          </div>
        ) : (
          <span className="text-[var(--ok)] text-xs flex items-center gap-1">
            <Check className="w-3 h-3" /> Concluído
          </span>
        )}
      </button>

      {isOpen && (
        <div className="p-4 space-y-2 text-[13px] text-[var(--t2)] border-t border-[var(--b1)] bg-[var(--s2)] leading-relaxed">
          {awaitingModel === true && (
            <div className="flex items-center gap-2 text-xs text-[var(--t2)]">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>aguardando o modelo… nível {levelLabel}</span>
            </div>
          )}
          {steps.slice(-8).map((step, idx) => (
            <div key={idx} className="flex items-start gap-2.5">
              <span className="text-[var(--t3)] select-none text-xs w-4 shrink-0 text-right font-mono pt-0.5">
                {idx + 1}.
              </span>
              <span className={idx === Math.min(steps.length, 8) - 1 && isRunning ? 'text-[var(--t1)] font-medium' : 'text-[var(--t2)]'}>
                {step}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* [t21/spec §5.1] bloco PRÓPRIO do pensamento do modelo via ThinkingBox
          (órfã da t22 ganha consumidor real): só renderiza conteúdo REAL
          (N4 — nunca placeholder, nunca animação fake) */}
      <div className="px-4 pb-3">
        <ThinkingBox thinkingLevel={level} modelThoughts={modelThoughts} isThinking={isRunning} />
      </div>
    </div>
  );
}

function ToolCardView({ card }: { card: ActiveToolCard }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="rounded-xl border border-[var(--b1)] bg-[var(--s0)] overflow-hidden text-sm shadow-[0_1px_3px_rgba(20,30,70,0.04)]">
      <div className="px-4 py-2.5 bg-[var(--s2)] border-b border-[var(--b1)] flex items-center justify-between">
        <div className="flex items-center gap-2 text-[var(--t1)] min-w-0">
          <Wrench className="w-3.5 h-3.5 text-[var(--gc-blue)] shrink-0" />
          <span className="font-mono font-medium text-[13px] text-[var(--acc-text)] truncate">{card.name}</span>
        </div>
        <div className="flex items-center gap-2 text-[var(--t2)] text-xs shrink-0">
          {card.durationMs !== undefined && <span>{card.durationMs}ms</span>}
          <span
            className={
              card.status === 'success'
                ? 'text-[var(--ok)] font-medium'
                : card.status === 'running'
                ? 'text-[var(--warn)]'
                : 'text-[var(--err)]'
            }
          >
            {card.status === 'success' ? 'concluído' : card.status === 'running' ? 'executando…' : 'falhou'}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="w-full text-left px-4 py-2 text-xs text-[var(--t2)] hover:bg-[var(--s1)] transition-colors flex items-center justify-between"
      >
        <span className="font-mono truncate">{JSON.stringify(card.params).slice(0, 120)}</span>
        <span className="text-[var(--t3)] ml-2 shrink-0">{expanded ? 'ocultar' : 'detalhes'}</span>
      </button>

      {expanded && (
        <div className="px-4 pb-3 space-y-2 text-xs">
          <div>
            <span className="text-[var(--t2)] block mb-1">Parâmetros</span>
            <pre className="text-[var(--t1)] bg-[var(--s2)] p-3 rounded-lg border border-[var(--b1)] overflow-x-auto font-mono text-[11px] leading-relaxed">
              {JSON.stringify(card.params, null, 2)}
            </pre>
          </div>
          {card.result && (
            <div>
              <span className="text-[var(--t2)] block mb-1">Resultado</span>
              <pre
                className={`p-3 rounded-lg border border-[var(--b1)] overflow-x-auto font-mono text-[11px] leading-relaxed ${
                  card.status === 'failed' ? 'text-[var(--err)] bg-[var(--err-soft)]' : 'text-[var(--ok-text)] bg-[var(--ok-soft)]'
                }`}
              >
                {card.result}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SubagentCardView({ card }: { card: SubagentCard }) {
  const [expanded, setExpanded] = useState(false);
  const failed = card.status === 'failed';

  return (
    <div className={`rounded-xl border overflow-hidden text-sm ${failed ? 'border-[var(--err)]/30' : 'border-[var(--acc-border)]'}`}>
      <div className={`px-4 py-2.5 flex items-center justify-between ${failed ? 'bg-[var(--err-soft)]' : 'bg-[var(--acc-soft)]'}`}>
        <div className="flex items-center gap-2 text-[var(--acc-text)] min-w-0">
          <Zap className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[13px] font-medium truncate">
            Sub-agente · {roleLabel(card.role)}
          </span>
        </div>
        <span className="text-xs text-[var(--t2)] shrink-0">
          {card.status === 'running' ? <span className="text-[var(--warn)]">executando…</span> : failed ? <span className="text-[var(--err)]">falhou</span> : <span className="text-[var(--ok)]">concluído</span>}
        </span>
      </div>
      <div className="px-4 py-2.5 space-y-2 text-xs">
        <p className="text-[var(--t2)] leading-relaxed">{card.task.slice(0, 260)}{card.task.length > 260 ? '…' : ''}</p>
        {card.result && (
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="text-[var(--acc-text)] hover:underline"
          >
            {expanded ? 'Ocultar resposta' : 'Ver resposta completa'}
          </button>
        )}
        {expanded && card.result && (
          <pre className="text-[var(--t1)] bg-[var(--s2)] p-3 rounded-lg border border-[var(--b1)] overflow-x-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap max-h-64 overflow-y-auto timeline-scroll">
            {card.result}
          </pre>
        )}
      </div>
    </div>
  );
}

function ClarificationCard({
  question,
  answerDraft,
  onAnswerDraft,
  onAnswer,
}: {
  question: AgentClarificationQuestion;
  answerDraft: string;
  onAnswerDraft: (v: string) => void;
  onAnswer: (answer: string) => void;
}) {
  return (
    <div className="rounded-xl border border-[var(--acc-border)] bg-[var(--acc-soft)] overflow-hidden">
      <div className="px-4 py-3 flex items-start gap-2.5 border-b border-[var(--acc-border)]">
        <HelpCircle className="w-4 h-4 text-[var(--acc-text)] shrink-0 mt-0.5" />
        <p className="text-sm text-[var(--t1)] leading-relaxed">{question.question}</p>
      </div>
      <div className="p-3 space-y-2">
        {question.options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onAnswer(opt.label)}
            className="w-full text-left px-3.5 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b1)] hover:border-[var(--acc-border)] text-sm text-[var(--t1)] transition-colors btn-tactile"
          >
            {opt.label}
          </button>
        ))}
        {question.allowCustomText && (
          <div className="flex items-center gap-1.5 pt-1">
            <input
              type="text"
              value={answerDraft}
              onChange={(e) => onAnswerDraft(e.target.value)}
              placeholder={question.customTextPlaceholder || 'Resposta personalizada…'}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && answerDraft.trim()) onAnswer(answerDraft.trim());
              }}
              className="flex-1 px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-sm text-[var(--t1)] outline-none focus:border-[var(--gc-blue)] placeholder:text-[var(--t3)]"
            />
            <button
              type="button"
              disabled={!answerDraft.trim()}
              onClick={() => onAnswer(answerDraft.trim())}
              className="px-3 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:bg-[var(--b2)] text-white text-xs font-medium transition-all"
            >
              Enviar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function SlashPalette({
  commands,
  activeIndex,
  onSelect,
  onActiveChange,
}: {
  commands: SlashCommand[];
  activeIndex: number;
  onSelect: (cmd: SlashCommand) => void;
  onActiveChange: (i: number) => void;
}) {
  return (
    <div className="absolute bottom-full left-0 right-0 mb-2 z-40 bg-[var(--s0)] border border-[var(--b1)] rounded-xl shadow-[0_10px_35px_rgba(20,30,70,0.14)] overflow-hidden flex flex-col max-h-72 animate-in fade-in zoom-in-95 duration-150">
      <div className="px-3 py-2 border-b border-[var(--b1)] bg-[var(--s1)] flex items-center justify-between text-[11px] text-[var(--t2)]">
        <span>{commands.length} comando(s) — setas navegam, Tab/Enter seleciona, Esc fecha</span>
      </div>
      <div className="overflow-y-auto p-1.5 space-y-0.5 flex-1 timeline-scroll">
        {commands.map((cmd, idx) => {
          const active = idx === activeIndex;
          return (
            <div
              key={cmd.cmd}
              onMouseEnter={() => onActiveChange(idx)}
              onClick={() => onSelect(cmd)}
              className={`px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                active ? 'bg-[var(--acc-soft)] border border-[var(--acc-border)]' : 'border border-transparent hover:bg-[var(--s2)]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-[13px] font-mono font-medium ${active ? 'text-[var(--acc-text)]' : 'text-[var(--t1)]'}`}>
                  {cmd.cmd}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--s2)] border border-[var(--b1)] text-[var(--t2)]">
                  {CATEGORY_LABELS[cmd.category] || cmd.category}
                </span>
              </div>
              <div className="text-xs text-[var(--t2)] mt-0.5">
                <span className="font-medium text-[var(--t1)]">{cmd.title}</span> — {cmd.desc}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function roleLabel(role: string): string {
  const map: Record<string, string> = {
    research_script: 'Pesquisa & Roteiro',
    motion_graphics_coder: 'Motion Graphics Coder',
    sound_designer: 'Sound Designer',
    vision_reviewer: 'Visão & Enquadramento',
    audio_transcriber: 'Transcrição & Áudio',
    general_assistant: 'Assistente',
  };
  return map[role] || role;
}

/** Markdown mínimo: **negrito**, `código`, blocos ``` ```. */
function renderMarkdownLite(text: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  const blockRegex = /```(\w*)\n?([\s\S]*?)```/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = blockRegex.exec(text)) !== null) {
    if (match.index > lastIdx) parts.push(<InlineMd key={key++} text={text.slice(lastIdx, match.index)} />);
    parts.push(
      <pre
        key={key++}
        className="my-2 p-3 rounded-lg bg-[var(--s2)] border border-[var(--b1)] overflow-x-auto font-mono text-[11px] leading-relaxed text-[var(--t1)]"
      >
        {match[2].replace(/\n$/, '')}
      </pre>
    );
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) parts.push(<InlineMd key={key++} text={text.slice(lastIdx)} />);
  return parts;
}

function InlineMd({ text }: { text: string }) {
  const segments = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {segments.map((seg, i) => {
        if (seg.startsWith('**') && seg.endsWith('**')) return <strong key={i}>{seg.slice(2, -2)}</strong>;
        if (seg.startsWith('`') && seg.endsWith('`') && seg.length > 2)
          return <code key={i} className="font-mono text-[12px] bg-[var(--s2)] px-1 py-0.5 rounded">{seg.slice(1, -1)}</code>;
        return <React.Fragment key={i}>{seg}</React.Fragment>;
      })}
    </>
  );
}

const HELP_TEXT = `**Como eu funciono**

Sou o GalaxyCopilot, o agente diretor desta edição. Meu fluxo:

1. **Briefing** — confirmo objetivo e formato (quando não estiver claro).
2. **Plano** — apresento o plano de edição ANTES de executar.
3. **Execução** — opero a timeline com ferramentas reais: cortar, reordenar, punch-ins, injeção de código Remotion, snapshots e worklog.
4. **Delegação** — tarefas especializadas vão para sub-agentes (roteiro, motion graphics, som, visão, transcrição) quando configurados.

**Comandos rápidos**: digite **/** no campo de mensagem para ver a lista completa.
**Skills**: digite **/skills** para ver meus playbooks instalados.
**Configuração**: modelos e chaves ficam em Modelos & APIs (topo).

**Honestidade**: se algo não for possível neste ambiente, eu digo — nunca finjo uma execução.`;
