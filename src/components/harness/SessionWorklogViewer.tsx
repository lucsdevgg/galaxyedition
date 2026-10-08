'use client';

import React, { useState, useEffect } from 'react';
import { worklogManager } from '@/lib/agent/worklogManager';

interface SessionWorklogViewerProps {
  onRollback?: (snapshotId: string) => void;
}

export function SessionWorklogViewer({ onRollback }: SessionWorklogViewerProps) {
  const [session, setSession] = useState(() => worklogManager.getCurrentSession());
  const [activeFileTab, setActiveFileTab] = useState<'plan' | 'log' | 'decisions' | 'snapshots'>('plan');
  const [rollbackSuccess, setRollbackSuccess] = useState<string | null>(null);

  useEffect(() => {
    const s = worklogManager.getCurrentSession();
    if (!s) {
      // Initialize a clean session if none exists
      const clean = worklogManager.startNewSession('Edição autônoma em andamento');
      setSession(clean);
    } else {
      setSession(s);
    }
  }, []);

  const handleRollbackClick = (snapId: string) => {
    setRollbackSuccess(snapId);
    if (onRollback) onRollback(snapId);
    setTimeout(() => setRollbackSuccess(null), 2500);
  };

  const sessionId = session?.sessionId || 'session_master';
  const goal = session?.goal || 'Aguardando definição de objetivo pelo criador.';
  const decisions = session?.decisions || [];
  const snapshots = session?.snapshots || [];

  return (
    <div className="h-full flex flex-col bg-[#07080c] overflow-hidden select-none">
      {/* Header */}
      <div className="px-5 py-3 border-b border-white/5 bg-[#0c0e14] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs font-mono">
            🗂️
          </div>
          <div>
            <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
              Hierarchical Session Memory & Worklogs
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                .galaxycut_agent/sessions/
              </span>
            </h3>
            <p className="text-[11px] text-zinc-400">
              Rastreabilidade de decisões, histórico de ferramentas e rollback determinístico de timeline
            </p>
          </div>
        </div>

        <div className="text-xs font-mono text-zinc-400 bg-black/40 px-3 py-1 rounded-lg border border-white/5">
          Sessão: <span className="text-indigo-300 font-bold">{sessionId}</span>
        </div>
      </div>

      {/* Main Container */}
      <div className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* Left Explorer (4 cols) */}
        <div className="col-span-4 border-r border-white/5 bg-[#090b10] p-4 space-y-4 overflow-y-auto">
          {/* Goal Card */}
          <div className="p-3.5 rounded-2xl bg-[#0f1118] border border-white/5 space-y-1.5">
            <span className="text-[10px] font-bold text-indigo-300 uppercase tracking-wider font-mono block">
              🎯 Objetivo da Sessão (goal.md)
            </span>
            <p className="text-xs text-zinc-300 leading-relaxed font-sans">{goal}</p>
          </div>

          {/* Subfolders Navigation */}
          <div className="space-y-1">
            <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider font-mono block mb-1 px-1">
              Arquivos da Sessão
            </span>

            {[
              { id: 'plan', label: '📋 plan.md (Roteiro do Agente)', count: session?.roughPlan ? 'Ativo' : 'Vazio' },
              { id: 'log', label: '⚡ execution.log (Chamadas MCP)', count: `${decisions.length} registros` },
              { id: 'decisions', label: '💡 decisions.md (Decisões do Usuário)', count: `${decisions.length} itens` },
              { id: 'snapshots', label: '📸 timeline_snapshots/ (Rollback)', count: `${snapshots.length} versões` },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setActiveFileTab(f.id as any)}
                className={`w-full p-2.5 rounded-xl border text-left transition-all active:scale-[0.98] flex items-center justify-between text-xs font-mono ${
                  activeFileTab === f.id
                    ? 'bg-indigo-950/40 border-indigo-500/50 text-white shadow-md'
                    : 'bg-[#0f1118] border-white/5 text-zinc-400 hover:text-white hover:border-white/10'
                }`}
              >
                <span>{f.label}</span>
                <span className="text-[10px] text-zinc-500">{f.count}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Right Content Viewer (8 cols) */}
        <div className="col-span-8 bg-[#07080c] p-6 overflow-y-auto text-xs font-mono">
          {activeFileTab === 'plan' && (
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-indigo-400 uppercase tracking-wider font-mono">
                # plan.md — Roteiro de Edição do Agente
              </h4>
              {session?.roughPlan ? (
                <div className="p-4 rounded-2xl bg-[#0f1118] border border-white/5 text-zinc-300 leading-relaxed whitespace-pre-wrap font-sans text-xs">
                  {session.roughPlan}
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-[#0f1118] border border-dashed border-white/10 text-center space-y-2">
                  <span className="text-2xl block">📝</span>
                  <div className="text-zinc-400 font-mono text-xs">Nenhum plano gerado ainda</div>
                  <p className="text-[11px] text-zinc-500 font-sans max-w-sm mx-auto">
                    Envie um comando no Agent Command Center para que o modelo decomponha a edição em etapas determinísticas.
                  </p>
                </div>
              )}
            </div>
          )}

          {activeFileTab === 'log' && (
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-indigo-400 uppercase tracking-wider font-mono">
                # execution.log — Registro Cronológico de Ferramentas MCP
              </h4>
              {decisions.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#0f1118] border border-dashed border-white/10 text-center text-zinc-500">
                  Nenhuma chamada registrada na sessão ativa.
                </div>
              ) : (
                <div className="space-y-2">
                  {decisions.map((dec, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl bg-[#0f1118] border border-white/5 flex items-center justify-between"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-zinc-500">[{new Date(dec.timestamp).toLocaleTimeString()}]</span>
                          <span className="text-indigo-300 font-bold font-mono">{dec.toolCalled}()</span>
                        </div>
                        <p className="text-zinc-400 text-[11px] font-sans">{dec.reason}</p>
                      </div>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono">
                        success
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeFileTab === 'decisions' && (
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-amber-400 uppercase tracking-wider font-mono">
                # decisions.md — Preferências & Escolhas do Briefing
              </h4>
              {decisions.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#0f1118] border border-dashed border-white/10 text-center text-zinc-500">
                  Nenhuma decisão gravada ainda.
                </div>
              ) : (
                <div className="space-y-2">
                  {decisions.map((dec, idx) => (
                    <div key={idx} className="p-3.5 rounded-xl bg-[#0f1118] border border-white/5 space-y-1">
                      <div className="text-amber-300 font-bold font-mono">{dec.toolCalled}</div>
                      <div className="text-zinc-300 text-[11px] font-sans">↳ {dec.reason}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeFileTab === 'snapshots' && (
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-emerald-400 uppercase tracking-wider font-mono">
                # timeline_snapshots/ — Histórico de Versões & Rollback 1-Click
              </h4>
              {snapshots.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#0f1118] border border-dashed border-white/10 text-center text-zinc-500">
                  Nenhum snapshot de timeline salvo na sessão atual. Os snapshots são gravados automaticamente a cada grande modificação feita pelo agente.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {snapshots.map((snap) => (
                    <div
                      key={snap.snapshotId}
                      className="p-3.5 rounded-xl bg-[#0f1118] border border-white/5 flex items-center justify-between"
                    >
                      <div className="space-y-0.5">
                        <div className="text-white font-bold font-mono">{snap.stepName}</div>
                        <div className="text-zinc-500 text-[10px]">
                          Timestamp: {new Date(snap.timestamp).toLocaleTimeString()} • Hash: {snap.timelineDataHash}
                        </div>
                      </div>

                      <button
                        onClick={() => handleRollbackClick(snap.snapshotId)}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-bold text-xs transition-all flex items-center gap-1.5 active:scale-[0.98]"
                      >
                        {rollbackSuccess === snap.snapshotId ? (
                          <span className="text-emerald-300 animate-pulse">✓ Timeline Restaurada!</span>
                        ) : (
                          <>
                            <span>↺</span>
                            <span>Rollback para Esta Versão</span>
                          </>
                        )}
                      </button>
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
