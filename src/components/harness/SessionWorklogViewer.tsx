'use client';

import React, { useState, useEffect } from 'react';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { worklogManager } from '@/lib/agent/worklogManager';
import { FileText, RotateCcw, Check, Clock, Folder, FileCode, CheckCircle2, Inbox } from 'lucide-react';

interface SessionWorklogViewerProps {
  /** [t25/F] restauro REAL da timeline pelo snapshot — retorna SUCESSO
   *  (booleano): só sucesso vira "Restaurado", falha fica honesta. */
  onRollback?: (snapshotId: string) => boolean;
}

/**
 * [t12/P0] Memória da Sessão — SÓ DADOS REAIS.
 *
 * Regra de honestidade (relato R2 do testador, confirmado pelo líder):
 * nenhuma linha desta tela pode ser plantada/demo. Sem dado real → estado
 * vazio explícito dizendo O QUE preencheria aquele espaço. As fontes são
 * exclusivamente `worklogManager` (decisions/logDecision, roughPlan,
 * pendingTasks, snapshots) — gravadas pelo toolExecutor em tempo real.
 */
export function SessionWorklogViewer({ onRollback }: SessionWorklogViewerProps) {
  const [session, setSession] = useState(() => worklogManager.getCurrentSession());
  const [activeFileTab, setActiveFileTab] = useState<'plan' | 'log' | 'decisions' | 'snapshots'>('plan');
  const [rollbackSuccess, setRollbackSuccess] = useState<string | null>(null);

  useEffect(() => {
    const s = worklogManager.getCurrentSession();
    if (!s) {
      const clean = worklogManager.startNewSession('Edição autônoma em andamento');
      setSession(clean);
    } else {
      setSession(s);
    }
  }, []);

  const handleRollbackClick = (snapId: string) => {
    if (!onRollback) return; // sem handler real não há theatre de "Restaurado"
    // [t25/F] o rótulo reflete o RESULTADO REAL do restauro: só sucesso
    // marca "Restaurado" (o label fica como "você está aqui" do último
    // restauro — zero timer, zero coreografia); falha não marca nada.
    const restored = onRollback(snapId);
    if (restored === true) setRollbackSuccess(snapId);
  };

  const sessionId = session?.sessionId || 'session_current';
  const goal = session?.goal || 'Aguardando definição de objetivo.';
  const decisions = session?.decisions || [];
  const snapshots = session?.snapshots || [];
  const roughPlan = (session?.roughPlan || '').trim();
  const tasks = session?.pendingTasks || [];

  const fmtTime = (ts: number) => {
    try {
      return new Date(ts).toLocaleTimeString('pt-BR', { hour12: false });
    } catch {
      return '--:--:--';
    }
  };

  return (
    <div className="h-full flex flex-col bg-[var(--s0)] overflow-hidden font-sans text-[var(--t1)] select-text">
      {/* Header */}
      <div className="px-4 py-2 border-b border-[var(--b1)] bg-[var(--s0)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <FileText className="w-3.5 h-3.5 text-[var(--t2)]" />
          <span className="text-[13px] font-medium text-[var(--t1)]">Memória da Sessão</span>
          <span className="text-xs text-[var(--t2)] font-mono truncate">.galaxycut_agent/sessions/{sessionId}/</span>
        </div>
      </div>

      {/* Main 2-Pane Container */}
      <div className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* Left Tree Explorer (4 cols) */}
        <div className="col-span-4 border-r border-[var(--b1)] bg-[var(--s1)] p-3.5 space-y-3 overflow-y-auto timeline-scroll">
          {/* Goal Summary */}
          <div className="p-3 rounded-xl bg-[var(--s0)] border border-[var(--b1)] space-y-1.5">
            <span className="text-xs text-[var(--t2)] font-mono">
              goal.md
            </span>
            <p className="text-sm text-[var(--t1)] leading-relaxed">{goal}</p>
          </div>

          {/* Files List */}
          <div className="space-y-1">
            <span className="text-xs text-[var(--t2)] block px-1 mb-1">
              Arquivos da sessão
            </span>

            {[
              { id: 'plan', label: 'plan.md', desc: 'Roteiro desta sessão' },
              { id: 'log', label: 'execution.log', desc: `${decisions.length} eventos` },
              { id: 'decisions', label: 'decisions.md', desc: `${decisions.length} decisões` },
              { id: 'snapshots', label: 'timeline_snapshots/', desc: `${snapshots.length} versões` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveFileTab(f.id as any)}
                className={`w-full p-2.5 rounded-lg text-left transition-colors flex items-center justify-between text-xs font-mono ${
                  activeFileTab === f.id
                    ? 'bg-[var(--s0)] border border-[var(--acc-border)] text-[var(--acc-text)] shadow-[0_1px_3px_rgba(20,30,70,0.05)]'
                    : 'bg-transparent border border-transparent text-[var(--t1)] hover:bg-[var(--s2)]'
                }`}
              >
                <span className="truncate">{f.label}</span>
                <span className="text-[10px] text-[var(--t2)] shrink-0 pl-2">{f.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Right Content Viewer (8 cols) */}
        <div className="col-span-8 bg-[var(--s0)] p-5 overflow-y-auto text-sm timeline-scroll">
          {activeFileTab === 'plan' && (
            <div className="space-y-2">
              <span className="text-[var(--t2)] text-xs block font-mono"># plan.md</span>
              {roughPlan ? (
                <pre className="p-4 rounded-xl bg-[var(--s2)] border border-[var(--b1)] text-[var(--t1)] font-mono text-xs leading-relaxed overflow-x-auto whitespace-pre-wrap">
{roughPlan}
                </pre>
              ) : (
                <EmptyState
                  title="Nenhum plano registrado nesta sessão"
                  hint="O plano aparece aqui quando um sub-agente Planejador gravar o roteiro de edição via worklog. Nada é simulado — sem registro real, este espaço fica vazio."
                />
              )}
              {tasks.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[var(--t2)] text-xs block font-mono"># tasks.md</span>
                  <div className="p-4 rounded-xl bg-[var(--s2)] border border-[var(--b1)] space-y-2 text-xs font-mono">
                    {tasks.map((t) => (
                      <div key={t.id} className="flex items-center gap-2">
                        <span className={t.completed ? 'text-[var(--ok)]' : 'text-[var(--t2)]'}>
                          [{t.completed ? 'x' : ' '}]
                        </span>
                        <span className={t.completed ? 'text-[var(--t2)] line-through' : 'text-[var(--t1)]'}>
                          {t.title}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeFileTab === 'log' && (
            <div className="space-y-2">
              <span className="text-[var(--t2)] text-xs block font-mono"># execution.log — eventos reais da sessão</span>
              {decisions.length === 0 ? (
                <EmptyState
                  title="Nenhuma ação executada ainda"
                  hint="Cada ferramenta chamada pelo copiloto (corte, snapshot, importação…) é registrada aqui em tempo real, com carimbo de tempo. Execute uma ação para ver o log nascer."
                />
              ) : (
                <div className="p-4 rounded-xl bg-[var(--s2)] border border-[var(--b1)] space-y-1.5 text-xs font-mono text-[var(--t1)] max-h-[420px] overflow-y-auto timeline-scroll">
                  {[...decisions].reverse().map((d, i) => (
                    <div key={`${d.timestamp}-${i}`} className="text-[var(--t2)]">
                      <span className="text-[var(--t2)]">[{fmtTime(d.timestamp)}]</span>{' '}
                      <span className="text-[var(--acc-text)]">{d.toolCalled}</span>
                      {d.reason ? <span> → {d.reason}</span> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeFileTab === 'decisions' && (
            <div className="space-y-2">
              <span className="text-[var(--t2)] text-xs block font-mono"># decisions.md</span>
              <div className="p-4 rounded-xl bg-[var(--s2)] border border-[var(--b1)] space-y-2.5">
                {decisions.length === 0 ? (
                  <p className="text-sm text-[var(--t2)]">Nenhuma decisão registrada ainda nesta sessão.</p>
                ) : (
                  [...decisions].reverse().map((d, i) => (
                    <div key={`${d.timestamp}-${i}`} className="flex items-start gap-2.5 border-b border-[var(--b1)] pb-2.5 last:border-0 last:pb-0">
                      <CheckCircle2 className="w-4 h-4 text-[var(--ok)] shrink-0 mt-0.5" />
                      <div className="text-sm text-[var(--t1)]">
                        <span className="text-[var(--t2)] text-xs font-mono">[{fmtTime(d.timestamp)}]</span>{' '}
                        <span className="font-mono text-xs text-[var(--acc-text)]">{d.toolCalled}</span>
                        {d.reason ? <> — {d.reason}</> : null}
                        {d.delegatedToRole ? (
                          <span className="text-[var(--t2)] text-xs font-mono"> (delegado: {d.delegatedToRole})</span>
                        ) : null}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeFileTab === 'snapshots' && (
            <div className="space-y-2">
              <span className="text-[var(--t2)] text-xs block font-mono"># timeline_snapshots/ (rollback determinístico)</span>
              {snapshots.length === 0 ? (
                <EmptyState
                  title="Nenhum snapshot de timeline nesta sessão"
                  hint="Snapshots são criados quando o copiloto chama a ferramenta de snapshot (ou pede para salvar um ponto de restauração). Cada versão real aparece aqui com dados reais."
                />
              ) : (
                <div className="space-y-2">
                  {[...snapshots].reverse().map((snap) => (
                    <div
                      key={snap.snapshotId}
                      className="p-4 rounded-xl bg-[var(--s0)] border border-[var(--b1)] flex items-center justify-between"
                    >
                      <div>
                        <span className="text-sm font-medium text-[var(--t1)] block">{snap.stepName}</span>
                        <span className="text-xs text-[var(--t2)] font-mono">
                          {fmtTime(snap.timestamp)} · {snap.timelineDataHash}
                        </span>
                      </div>

                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            disabled={!onRollback}
                            onClick={() => handleRollbackClick(snap.snapshotId)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                              onRollback
                                ? 'bg-[var(--s0)] hover:bg-[var(--s2)] text-[var(--t1)] border-[var(--b1)]'
                                : 'bg-[var(--s2)] text-[var(--t2)] border-[var(--b1)] opacity-60 cursor-not-allowed'
                            }`}
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{rollbackSuccess === snap.snapshotId ? 'Restaurado' : 'Restaurar'}</span>
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>{onRollback ? 'Restaurar a timeline deste snapshot' : 'Restauração ainda não conectada nesta tela'}</TooltipContent>
                      </Tooltip>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="p-5 rounded-xl bg-[var(--s2)] border border-dashed border-[var(--b1)] flex items-start gap-3">
      <Inbox className="w-4 h-4 text-[var(--t2)] shrink-0 mt-0.5" />
      <div className="space-y-1">
        <span className="text-sm text-[var(--t1)] block">{title}</span>
        <span className="text-xs text-[var(--t2)] leading-relaxed block">{hint}</span>
      </div>
    </div>
  );
}
