 'use client';

/**
 * [onda2/F7d] TurnList — o feed cronológico de turnos do ACC, movido
 * MECANICAMENTE do AgentCommandCenter.tsx (MOVER COMO ESTÁ): o JSX abaixo é
 * byte-igual ao da base e74fecb (apenas de-indentado 2 espaços, de membro do
 * return para corpo de componente); todos os handlers entram por props com
 * os MESMOS nomes que tinham como closures.
 */

import React from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { PlanCard } from '@/components/agent/PlanCard';
import type { PlanView } from '@/lib/agent/planMode';
import type { ChatTurn } from './types';
import { EmptyState } from './EmptyState';
import { ThinkingCard } from './ThinkingCard';
import { ToolCardView } from './ToolCardView';
import { SubagentCardView } from './SubagentCardView';
import { ClarificationCard } from './ClarificationCard';
import { renderMarkdownLite } from './markdown';

export function TurnList({
  turns,
  runPrompt,
  isThinkingOpen,
  setIsThinkingOpen,
  confirmRevertId,
  setConfirmRevertId,
  handleRevertTurn,
  clarificationAnswer,
  setClarificationAnswer,
  handleClarificationAnswer,
  planView,
  isRunning,
  handlePlanApprove,
  handlePlanReject,
  handlePlanEdit,
  handleRevertStep,
  messagesEndRef,
}: {
  turns: ChatTurn[];
  runPrompt: (raw: string) => void;
  isThinkingOpen: boolean;
  setIsThinkingOpen: (v: boolean) => void;
  confirmRevertId: string | null;
  setConfirmRevertId: (v: string | null) => void;
  handleRevertTurn: (turnId: string) => void;
  clarificationAnswer: string;
  setClarificationAnswer: (v: string) => void;
  handleClarificationAnswer: (answer: string) => void;
  planView: PlanView | null;
  isRunning: boolean;
  handlePlanApprove: () => void;
  handlePlanReject: () => void;
  handlePlanEdit: (editedSteps: { n: number; action: string; tool: string; target?: string; doneCriterion: string; params?: Record<string, any>; }[]) => void;
  handleRevertStep: (stepN: number) => void;
  messagesEndRef: React.RefObject<HTMLDivElement | null>;
}) {
  /* Feed cronológico: cada turno na ordem real em que aconteceu
     (comentário JSX re-casado como JS: comentário de expressão não pode
     preceder o elemento raiz — texto verbatim, casa nova F7d). */
  return (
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
  );
}
