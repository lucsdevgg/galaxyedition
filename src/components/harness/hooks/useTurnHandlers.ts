'use client';

/**
 * [onda3/§3] useTurnHandlers — a família turn-handlers do copiloto, movida
 * MECANICAMENTE do AgentCommandCenter.tsx (MOVER COMO ESTÁ, zero reescrita),
 * ratificada pelo líder na rodada 13 (candidatura §3 da onda 2): slash ·
 * ativação explícita de skill (t55/C5 — nasceu DEPOIS da spec, mesma
 * natureza de handler de turno, entra com a causa registrada) ·
 * clarificação (t23 + t30/P6 + t33) · plano aprova/rejeita/edita (t24 +
 * t30/P7) · reverter turno/passo (t25/J6-J7). Os corpos abaixo são
 * byte-iguais aos que viviam no ACC; as dependências de closure entram por
 * parâmetro com os MESMOS nomes, por isso nenhuma linha interna precisou
 * mudar (molde F7b do usePonteExternalTurn). runPrompt/ensureRuntime/
 * historyFromTurns FICAM no ACC (porta de entrada + coração, decreto da
 * própria spec §3) e entram aqui como parâmetros com os mesmos nomes.
 */

import { planMode } from '@/lib/agent/planMode';
import { ponteStore } from '@/lib/agent/ponte/ponteStore';
import { worklogManager } from '@/lib/agent/worklogManager';
import { subAgentRouter } from '@/lib/agent/subAgentRouter';
import { getEffectiveThinkingLevel } from '@/lib/agent/thinkingLevels';
import { approveGate, approveRecentGates, looksLikeApproval } from '@/lib/agent/toolExecutor';
import { getSkillRegistry } from '@/lib/agent/skills';
import { t as i18nT } from '@/lib/editor/i18n';
import { grantPastaFlow } from '../../agent/PastaCard'; // [t60] concessão da Pasta do Agente (transplantada no merge rodada14)
import {
  modeFromClarificationAnswer,
  applyExportFlowDecision,
  createBrowserExportFlowStore,
} from '@/lib/agent/exportFlow';
import { toast } from 'sonner';
import type { ToolExecutionContext } from '@/lib/agent/toolExecutor';
import type { AgentChatMessage } from '@/lib/agent/types';
import type { AgentRuntime } from '@/lib/agent/agentRuntime';
import type { SlashCommand } from '@/lib/agent/slashCommands';
import type { ChatTurn } from '../acc-cards/types';

export function useTurnHandlers({
  turns,
  setTurns,
  setPrompt,
  setClarificationAnswer,
  setConfirmRevertId,
  setSkillHubOpen,
  setSkillHubFocus,
  setIsRunning,
  setIsThinkingOpen,
  onStatusChange,
  inputRef,
  toolContextRef,
  runningTurnIdRef,
  runPrompt,
  ensureRuntime,
  historyFromTurns,
}: {
  turns: ChatTurn[];
  setTurns: React.Dispatch<React.SetStateAction<ChatTurn[]>>;
  setPrompt: React.Dispatch<React.SetStateAction<string>>;
  setClarificationAnswer: React.Dispatch<React.SetStateAction<string>>;
  setConfirmRevertId: React.Dispatch<React.SetStateAction<string | null>>;
  setSkillHubOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSkillHubFocus: React.Dispatch<React.SetStateAction<string | null>>;
  setIsRunning: (v: boolean) => void;
  setIsThinkingOpen: (v: boolean) => void;
  onStatusChange?: (status: 'idle' | 'thinking' | 'executing') => void;
  inputRef: React.MutableRefObject<HTMLTextAreaElement | null>;
  toolContextRef: React.MutableRefObject<Omit<ToolExecutionContext, 'runSubAgent'>>;
  runningTurnIdRef: React.MutableRefObject<string | null>;
  runPrompt: (rawText: string) => Promise<void>;
  ensureRuntime: () => AgentRuntime;
  historyFromTurns: () => AgentChatMessage[];
}) {
  const handleSlashSelect = (cmd: SlashCommand) => {
    if (cmd.action === 'list_skills') {
      setPrompt('');
      runPrompt('/skills');
      return;
    }
    if (cmd.action === 'open_skill_hub') {
      setPrompt('');
      setSkillHubFocus(null);
      setSkillHubOpen(true);
      return;
    }
    if (cmd.action === 'clear_chat') {
      setTurns([]);
      return;
    }
    // [t60] concessão da Pasta do Agente: diálogo nativo SEM virar turno do
    // LLM — o gesto é do dono, o reflexo mora no pastaStore (card + contexto).
    // [líder/rodada14] transplantado pelo merge t60×onda3: o caso nasceu no ACC
    // e o handleSlashSelect mora AQUI desde a extração §3 — mesma intenção.
    if (cmd.action === 'grant_pasta') {
      setPrompt('');
      void grantPastaFlow(i18nT);
      return;
    }
    setPrompt(cmd.insert || `${cmd.cmd} `);
    inputRef.current?.focus();
  };

  // [t55/C5] ativação explícita do hub: força a skill no próximo turno
  // (a ÚNICA rota de uma importada) e dispara o turno com texto honesto —
  // o usuário VÊ no chat o que entrou (régua de transparência do t24).
  const handleActivateSkill = (id: string, paramValues?: Record<string, string | number | boolean>) => {
    const entry = getSkillRegistry().find((s) => s.def.id === id);
    if (!entry) return;
    ensureRuntime().forceSkillForNextTurn(id, paramValues);
    const msg = i18nT('skl.activatedMsg', { name: entry.def.name, id });
    void runPrompt(msg);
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

    // [t30/P6 + t65/d3] se a pergunta veio de um turno EXTERNO (ou a ponte
    // está PAREADA — o cérebro externo é o Diretor dele), a resposta do
    // usuário vira EVENTO ESTRUTURADO na ponte: INTEIRA no ponte_get_context
    // (data.clarifications), sem cap e sem ficar enterrada entre as últimas
    // 5 decisões do worklog cortadas em 90 chars (spec t65 §4) — e NUNCA
    // disparamos turno interno: seria o cérebro ERRADO (ou puro ruído de
    // erro 'Nenhum modelo configurado' — o 3× do campo).
    let answeredPonte = { value: false };
    const pontePareada = ponteStore.getState().pairing.agentToken !== null;
    setTurns((prev) =>
      prev.map((t) => {
        if (looksLikeApproval(answer)) {
          if (t.clarification?.gateKey) approveGate(t.clarification.gateKey);
          // mesmo sem gate_key na pergunta, a resposta positiva destrava a operação
          approveRecentGates();
        }
        if (t.clarification === undefined) return t;
        if (t.userText.startsWith('[ponte]') || pontePareada) {
          answeredPonte.value = true;
          const cmdIdMatch = /#(\d+)/.exec(t.userText || '');
          ponteStore.recordClarification({
            question: t.clarification.question,
            answer,
            cmdId: cmdIdMatch ? Number(cmdIdMatch[1]) : null,
          });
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

  return {
    handleSlashSelect,
    handleActivateSkill,
    handleClarificationAnswer,
    handlePlanApprove,
    handlePlanReject,
    handlePlanEdit,
    handleRevertTurn,
    handleRevertStep,
  };
}
