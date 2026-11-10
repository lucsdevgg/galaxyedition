'use client';

/**
 * GalaxyCut AI — [t24/P0] PlanCard: o gate do PLAN MODE no chat.
 *
 * O card do plano (Aprovar / Editar / Rejeitar) segue o padrão do
 * ClarificationCard (card interativo DENTRO do turno que o produziu —
 * zero nova superfície de conversa, invariante t22 preservado).
 *
 * HonESTIDADE do progresso (família t22 morta): os estados de passo vêm de
 * eventos REAIS do executor (onToolStart/onToolEnd via planMode) — NENHUM
 * setTimeout coreográfico existe neste arquivo; o card é puro reflexo da
 * máquina. COND 1 da diretriz: passo com gate de mutação abrangente EXIBE
 * a quantidade disparadora ("descarta ~35% da duração", "2x na track
 * INTEIRA") — aprovação informada, não bypass silencioso com cara de UX.
 */

import React, { useMemo, useState } from 'react';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import {
  CheckCircle2,
  XCircle,
  Play,
  AlertTriangle,
  Pencil,
  GitBranch,
  ListChecks,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react';
import { PlanView, PlanStep } from '@/lib/agent/planMode';

interface PlanCardProps {
  view: PlanView;
  /** turno em execução — botões desabilitados enquanto o agente trabalha */
  busy?: boolean;
  onApprove: () => void;
  onReject: (reason?: string) => void;
  onEdit: (steps: { n: number; action: string; tool: string; target?: string; doneCriterion: string; params?: Record<string, any> }[]) => void;
  /** [t25/J7] desfazer POR PASSO — cada passo executado carrega seu próprio
   *  "desfazer" (requisito literal da spec J7); ausente = sem o botão. */
  onRevertStep?: (stepN: number) => void;
}

/** COND 1 — a quantidade disparadora do gate, no rosto do passo. */
function gateQuantityLine(step: PlanStep): string | null {
  if (step.tool === 'timeline_remove_silences') {
    const pct = Number(step.params?.expected_removed_pct);
    if (Number.isFinite(pct)) {
      const gate = pct > 20 ? ' — acima do limite de 20% que exige gate' : '';
      return `descartará ~${Math.round(pct)}% da duração (gate de mutação abrangente${gate})`;
    }
    return null;
  }
  if (step.tool === 'timeline_apply_speed_ramping') {
    // [t82/P0] speed_multiplier é o nome canônico do schema — sem ele o
    // card mostrava "NaNx" (undefined) e o usuário aprovava um valor vazio.
    const speed = Number(step.params?.speed_multiplier ?? step.params?.speed ?? step.params?.speed_factor);
    if (Number.isFinite(speed)) return `aplicará ${speed}x na track INTEIRA (gate de mutação abrangente)`;
  }
  return null;
}

function StepStateIcon({ state }: { state: PlanStep['state'] }) {
  switch (state) {
    case 'done':
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
    case 'done_deviation':
      return <GitBranch className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
    case 'running':
      return <Loader2 className="w-3.5 h-3.5 text-[var(--gc-blue)] shrink-0 animate-spin" />;
    case 'failed':
      return <XCircle className="w-3.5 h-3.5 text-[var(--err)] shrink-0" />;
    case 'reverted':
      // [t25] revertido pelo usuário — desfeito junto com o que veio depois
      return <RotateCcw className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
    default:
      return <span className="w-3.5 h-3.5 rounded-full border border-[var(--b2)] shrink-0 inline-block" />;
  }
}

export function PlanCard({ view, busy, onApprove, onReject, onEdit, onRevertStep }: PlanCardProps) {
  const { plan, phase, pendingGate, progressLine } = view;
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState<{ action: string; tool: string; target: string; doneCriterion: string; paramsJson: string }[]>([]);
  const [editError, setEditError] = useState('');
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectDraft, setRejectDraft] = useState('');
  // [t25/EX2] confirmação do "Desfazer" em 2 cliques SEM timer/setTimeout:
  // o 1º clique arma (o aviso de cascata fica no lugar), o 2º executa.
  const [armedStepN, setArmedStepN] = useState<number | null>(null);

  const statusChip = useMemo(() => {
    if (plan.status === 'proposed') return { label: 'aguardando sua aprovação', cls: 'text-amber-300 border-amber-500/40 bg-amber-500/10' };
    if (plan.status === 'approved') return { label: 'aprovado', cls: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10' };
    if (plan.status === 'executing') return { label: `em execução — ${progressLine}`, cls: 'text-[var(--gc-blue)] border-[var(--gc-blue)]/40 bg-[var(--gc-blue)]/10' };
    if (plan.status === 'done') return { label: `concluído — ${progressLine}`, cls: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10' };
    return { label: `rejeitado — ${plan.rejectedReason || 'sem motivo'}`, cls: 'text-zinc-400 border-[var(--b2)] bg-[var(--s2)]' };
  }, [plan, progressLine]);

  const startEdit = () => {
    setEditDraft(
      plan.steps.map((s) => ({
        action: s.action,
        tool: s.tool,
        target: s.target || '',
        doneCriterion: s.doneCriterion,
        paramsJson: s.params ? JSON.stringify(s.params, null, 0) : '',
      }))
    );
    setEditError('');
    setEditing(true);
  };

  const saveEdit = () => {
    try {
      const steps = editDraft.map((d, i) => {
        let params: Record<string, any> | undefined;
        const pj = d.paramsJson.trim();
        if (pj) {
          params = JSON.parse(pj);
          if (typeof params !== 'object' || Array.isArray(params)) throw new Error(`passo ${i + 1}: params precisa ser um objeto JSON`);
        }
        return { n: i + 1, action: d.action.trim(), tool: d.tool.trim(), target: d.target.trim() || undefined, doneCriterion: d.doneCriterion.trim(), params };
      });
      if (steps.some((s) => !s.action || !s.doneCriterion)) throw new Error('action e critério de pronto são obrigatórios em todos os passos');
      onEdit(steps);
      setEditing(false);
      setEditError('');
    } catch (e: any) {
      setEditError(e?.message || String(e));
    }
  };

  return (
    <div className="rounded-xl border border-[var(--acc-border)] bg-[var(--acc-soft)] overflow-hidden">
      {/* cabeçalho */}
      <div className="px-4 py-3 flex items-start gap-2.5 border-b border-[var(--acc-border)]">
        <ListChecks className="w-4 h-4 text-[var(--acc-text)] shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-[var(--t1)]">
              Plano de edição — {plan.steps.length} passo{plan.steps.length > 1 ? 's' : ''}
            </span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${statusChip.cls}`}>{statusChip.label}</span>
            {plan.editedByUser && (
              <span className="text-[10px] px-2 py-0.5 rounded-full border border-[var(--b2)] bg-[var(--s2)] text-[var(--t2)]">editado por você</span>
            )}
          </div>
          <p className="text-xs text-[var(--t2)] mt-0.5 truncate">Pedido: {plan.request}</p>
        </div>
      </div>

      {/* passos */}
      <div className="p-3 space-y-2">
        {plan.steps.map((s, i) => {
          const gateLine = gateQuantityLine(s);
          return (
            <div key={s.n} className="rounded-lg bg-[var(--s0)] border border-[var(--b1)] px-3 py-2.5">
              {editing ? (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-[11px] text-[var(--t2)]">
                    <span className="font-mono">{s.n}.</span>
                    <input
                      value={editDraft[i]?.action || ''}
                      onChange={(e) => setEditDraft((d) => d.map((x, j) => (j === i ? { ...x, action: e.target.value } : x)))}
                      placeholder="ação"
                      className="flex-1 px-2 py-1 rounded border border-[var(--b2)] bg-[var(--s1)] text-xs text-[var(--t1)] outline-none focus:border-[var(--gc-blue)]"
                    />
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      value={editDraft[i]?.tool || ''}
                      onChange={(e) => setEditDraft((d) => d.map((x, j) => (j === i ? { ...x, tool: e.target.value } : x)))}
                      placeholder="tool"
                      className="w-56 px-2 py-1 rounded border border-[var(--b2)] bg-[var(--s1)] font-mono text-[11px] text-[var(--t1)] outline-none focus:border-[var(--gc-blue)]"
                    />
                    <input
                      value={editDraft[i]?.target || ''}
                      onChange={(e) => setEditDraft((d) => d.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)))}
                      placeholder="alvo (opcional)"
                      className="flex-1 px-2 py-1 rounded border border-[var(--b2)] bg-[var(--s1)] text-xs text-[var(--t1)] outline-none focus:border-[var(--gc-blue)]"
                    />
                  </div>
                  <input
                    value={editDraft[i]?.doneCriterion || ''}
                    onChange={(e) => setEditDraft((d) => d.map((x, j) => (j === i ? { ...x, doneCriterion: e.target.value } : x)))}
                    placeholder="critério de pronto observável"
                    className="w-full px-2 py-1 rounded border border-[var(--b2)] bg-[var(--s1)] text-xs text-[var(--t1)] outline-none focus:border-[var(--gc-blue)]"
                  />
                  <textarea
                    value={editDraft[i]?.paramsJson || ''}
                    onChange={(e) => setEditDraft((d) => d.map((x, j) => (j === i ? { ...x, paramsJson: e.target.value } : x)))}
                    placeholder='params JSON — ex.: {"threshold_db": -32, "expected_removed_pct": 28}'
                    rows={2}
                    className="w-full px-2 py-1 rounded border border-[var(--b2)] bg-[var(--s1)] font-mono text-[10px] text-[var(--t1)] outline-none focus:border-[var(--gc-blue)]"
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="flex items-start gap-2">
                    <StepStateIcon state={s.state} />
                    <div className="flex-1 min-w-0">
                      <div className="text-[13px] text-[var(--t1)] leading-snug">
                        <span className="font-mono text-[11px] text-[var(--t2)]">{s.n}.</span> {s.action}
                      </div>
                      <div className="text-[11px] text-[var(--t2)] mt-0.5 flex flex-wrap gap-x-2">
                        <code className="font-mono bg-[var(--s2)] px-1 py-0.5 rounded">{s.tool}</code>
                        {s.target && <span>alvo: {s.target}</span>}
                      </div>
                      <div className="text-[11px] text-[var(--t2)] mt-0.5">pronto quando: {s.doneCriterion}</div>
                      {gateLine && (
                        <div className="flex items-center gap-1.5 mt-1 text-[11px] text-amber-300">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>{gateLine}</span>
                        </div>
                      )}
                      {s.state === 'failed' && s.stateNote && (
                        <div className="text-[11px] text-[var(--err)] mt-1 break-words">✗ {s.stateNote}</div>
                      )}
                      {s.state === 'done_deviation' && s.stateNote && (
                        <div className="text-[11px] text-amber-300 mt-1 break-words">↩ {s.stateNote}</div>
                      )}
                      {s.state === 'reverted' && (
                        <div className="text-[11px] text-amber-400 mt-1">
                          ↩ revertido por você — desfeito junto com o que veio depois dele
                        </div>
                      )}
                      {s.state === 'running' && (
                        <div className="flex items-center gap-1.5 mt-1 text-[11px] text-[var(--gc-blue)]">
                          <Play className="w-3 h-3" />
                          <span>executando agora…</span>
                        </div>
                      )}
                      {/* [t25/J7] o DESFAZER do passo — só em passo EXECUTADO com
                          snapshot (o card nunca oferta o que não pode entregar);
                          aviso honesto da cascata: restaurar o momento desfez
                          o que veio depois (d2 aprovada). 2 cliques sem timer. */}
                      {onRevertStep && !editing && !busy && (s.state === 'done' || s.state === 'done_deviation') && s.snapshotId && (
                        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                          {armedStepN === s.n ? (
                            <>
                              <button
                                type="button"
                                onClick={() => { setArmedStepN(null); onRevertStep(s.n); }}
                                className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] border border-red-500/50 bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>confirmar desfazer do passo {s.n}?</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setArmedStepN(null)}
                                className="flex items-center gap-1 px-1.5 py-1 rounded-md text-[10px] border border-[var(--b1)] bg-[var(--s0)] text-[var(--t2)] hover:bg-[var(--s2)] transition-colors"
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
                                  onClick={() => setArmedStepN(s.n)}
                                  className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] border border-[var(--b1)] bg-[var(--s0)] text-[var(--t2)] hover:bg-[var(--s2)] hover:text-[var(--t1)] transition-colors"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Desfazer</span>
                                </button>
                              </TooltipTrigger>
                              <TooltipContent>Restaura o momento ANTES deste passo — o que veio depois também volta (passos posteriores executados voltam junto). Para re fazer, peça ao agente: um pedido novo re-propõe plano limpo.</TooltipContent>
                            </Tooltip>
                          )}
                          <span className="text-[10px] text-[var(--t2)]">(o que veio depois volta junto)</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {editError && <p className="text-xs text-[var(--err)] px-1">{editError}</p>}
      </div>

      {/* gate — Aprovar / Editar / Rejeitar (só com plano pendente) */}
      {pendingGate && !editing && (
        <div className="px-3 pb-3 space-y-2">
          {rejectMode ? (
            <div className="space-y-1.5">
              <input
                autoFocus
                value={rejectDraft}
                onChange={(e) => setRejectDraft(e.target.value)}
                placeholder="motivo do descarte (opcional — o agente re-planeja mais estreito)"
                className="w-full px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-sm text-[var(--t1)] outline-none focus:border-[var(--err)] placeholder:text-[var(--t3)]"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onReject(rejectDraft.trim() || undefined);
                  if (e.key === 'Escape') setRejectMode(false);
                }}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onReject(rejectDraft.trim() || undefined)}
                  className="px-3.5 py-2 rounded-lg bg-[var(--err)] hover:opacity-90 text-white text-xs font-semibold transition-all btn-tactile"
                >
                  Confirmar rejeição
                </button>
                <button
                  type="button"
                  onClick={() => setRejectMode(false)}
                  className="px-3 py-2 rounded-lg bg-[var(--s2)] border border-[var(--b1)] text-[var(--t2)] text-xs transition-colors"
                >
                  Voltar
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onApprove}
                    className="flex-1 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold transition-all btn-tactile"
                  >
                    Aprovar e executar
                  </button>
                </TooltipTrigger>
                <TooltipContent>Aprovar e executar os passos na ordem — snapshot automático antes de cada mutação</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={startEdit}
                    className="px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b1)] hover:border-[var(--acc-border)] text-[var(--t1)] text-sm transition-colors btn-tactile flex items-center gap-1.5"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Editar
                  </button>
                </TooltipTrigger>
                <TooltipContent>Editar passos — sua edição é a autoridade máxima</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setRejectMode(true)}
                    className="px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--err)]/40 text-[var(--err)] text-sm transition-colors btn-tactile"
                  >
                    Rejeitar
                  </button>
                </TooltipTrigger>
                <TooltipContent>Rejeitar — nada executa e o agente re-planeja</TooltipContent>
              </Tooltip>
            </div>
          )}
          <p className="text-[10px] text-[var(--t3)] px-1">
            Aprovar executa os passos na ordem, com snapshot automático antes de cada mutação — você assiste pela timeline e pode parar a qualquer momento.
          </p>
        </div>
      )}

      {/* edição: salvar/cancelar */}
      {pendingGate && editing && (
        <div className="px-3 pb-3 flex items-center gap-2">
          <button
            type="button"
            onClick={saveEdit}
            className="px-3.5 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white text-sm font-semibold transition-all btn-tactile"
          >
            Salvar edição
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="px-3 py-2 rounded-lg bg-[var(--s2)] border border-[var(--b1)] text-[var(--t2)] text-sm transition-colors"
          >
            Cancelar
          </button>
          <span className="text-[10px] text-[var(--t3)]">a versão editada volta ao gate de aprovação</span>
        </div>
      )}

      {/* estados finais */}
      {plan.status === 'rejected' && (
        <div className="px-4 py-2.5 border-t border-[var(--b1)] text-xs text-[var(--t2)]">
          Nada foi executado. Peça a edição que quiser — o agente re-planeja do zero com o contexto que já tem.
        </div>
      )}
      {plan.status === 'done' && (
        <div className="px-4 py-2.5 border-t border-[var(--b1)] text-xs text-emerald-400">
          Plano concluído — {progressLine}. Os snapshots por passo ficam na aba Memória.
        </div>
      )}
      {phase === 'executing' && plan.status !== 'done' && (
        <div className="px-4 py-2.5 border-t border-[var(--b1)] text-xs text-[var(--gc-blue)] flex items-center gap-1.5">
          <Loader2 className="w-3 h-3 animate-spin" />
          {progressLine} — os estados acima vêm das ferramentas reais em execução
        </div>
      )}
    </div>
  );
}
