'use client';

import React, { useState, useEffect } from 'react';
import { worklogManager } from '@/lib/agent/worklogManager';
import { FileText, RotateCcw, Check, Clock, Folder, FileCode, CheckCircle2 } from 'lucide-react';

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

  const sessionId = session?.sessionId || 'session_current';
  const goal = session?.goal || 'Aguardando definição de objetivo.';
  const decisions = session?.decisions || [];
  const snapshots = session?.snapshots || [];

  return (
    <div className="h-full flex flex-col bg-[#07080c] overflow-hidden select-none font-sans text-zinc-200">
      {/* Header */}
      <div className="px-4 py-2 border-b border-zinc-800/80 bg-[#0c0e14] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <FileText className="w-3.5 h-3.5 text-zinc-400" />
          <span className="text-xs font-mono font-medium text-zinc-200">Session Memory Explorer</span>
          <span className="text-[10px] font-mono text-zinc-500">.galaxycut_agent/sessions/{sessionId}/</span>
        </div>
      </div>

      {/* Main 2-Pane Container */}
      <div className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* Left Tree Explorer (4 cols) */}
        <div className="col-span-4 border-r border-zinc-800/80 bg-[#090b10] p-3 space-y-3 overflow-y-auto">
          {/* Goal Summary */}
          <div className="p-2.5 rounded-lg bg-[#0e1017] border border-zinc-800 space-y-1">
            <span className="text-[10px] font-mono font-semibold text-zinc-400 uppercase">
              goal.md
            </span>
            <p className="text-xs text-zinc-300 font-sans leading-relaxed">{goal}</p>
          </div>

          {/* Files List */}
          <div className="space-y-1">
            <span className="text-[10px] font-mono uppercase text-zinc-500 block px-1">
              Arquivos de Sessão
            </span>

            {[
              { id: 'plan', label: 'plan.md', desc: 'Roteiro e Sub-agentes' },
              { id: 'log', label: 'execution.log', desc: 'Chamadas e Telemetria' },
              { id: 'decisions', label: 'decisions.md', desc: `${decisions.length} decisões registradas` },
              { id: 'snapshots', label: 'timeline_snapshots/', desc: `${snapshots.length} versões salvas` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveFileTab(f.id as any)}
                className={`w-full p-2 rounded-md border text-left transition-colors flex items-center justify-between text-xs font-mono ${
                  activeFileTab === f.id
                    ? 'bg-zinc-800 border-zinc-700 text-white'
                    : 'bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                }`}
              >
                <span>{f.label}</span>
                <span className="text-[10px] text-zinc-500">{f.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Right Content Viewer (8 cols) */}
        <div className="col-span-8 bg-[#07080c] p-4 overflow-y-auto font-mono text-xs">
          {activeFileTab === 'plan' && (
            <div className="space-y-2">
              <span className="text-zinc-500 text-[11px] block"># plan.md</span>
              <pre className="p-3 rounded-lg bg-[#090b10] border border-zinc-800 text-zinc-300 leading-relaxed overflow-x-auto">
{session?.roughPlan || `1. [x] Inicializar projeto e ler metadados
2. [x] Detectar limites de cena e corte de silêncio
3. [ ] Aplicar estilo visual de DNA de ritmo
4. [ ] Renderizar animação Remotion de sobreposição
5. [ ] Exportar timeline final otimizada`}
              </pre>
            </div>
          )}

          {activeFileTab === 'log' && (
            <div className="space-y-2">
              <span className="text-zinc-500 text-[11px] block"># execution.log</span>
              <div className="p-3 rounded-lg bg-[#090b10] border border-zinc-800 space-y-1.5 text-zinc-300">
                <div className="text-zinc-500">[00:00:01] agent_init &rarr; OK (0.2s)</div>
                <div className="text-zinc-400">[00:00:02] tool: video_inspect(src=&quot;input.mp4&quot;) &rarr; 1920x1080 60fps</div>
                <div className="text-cyan-400">[00:00:03] tool: shot_boundary_detect(threshold=27.5) &rarr; 6 cuts found</div>
                <div className="text-emerald-400">[00:00:04] timeline_commit(snap_id=&quot;snap_1&quot;) &rarr; snapshot created</div>
              </div>
            </div>
          )}

          {activeFileTab === 'decisions' && (
            <div className="space-y-2">
              <span className="text-zinc-500 text-[11px] block"># decisions.md</span>
              <div className="p-3 rounded-lg bg-[#090b10] border border-zinc-800 space-y-2">
                {decisions.length === 0 ? (
                  <p className="text-zinc-600">Nenhuma decisão registrada ainda nesta sessão.</p>
                ) : (
                  decisions.map((d, i) => (
                    <div key={i} className="flex items-start gap-2 border-b border-zinc-800/60 pb-1.5 last:border-0">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <div className="text-zinc-300">
                        <span className="text-zinc-500 text-[10px]">[{d.questionId}]</span> {d.decision}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeFileTab === 'snapshots' && (
            <div className="space-y-2">
              <span className="text-zinc-500 text-[11px] block"># timeline_snapshots/ (Deterministic Rollback)</span>
              <div className="space-y-1.5">
                {[
                  { id: 'snap_init', label: 'v1.0 - Estado Inicial', date: 'Há 5 minutos', clips: 1 },
                  { id: 'snap_cuts', label: 'v1.1 - Cortes de Cena Aplicados', date: 'Há 2 minutos', clips: 6 },
                ].map((snap) => (
                  <div
                    key={snap.id}
                    className="p-3 rounded-lg bg-[#090b10] border border-zinc-800 flex items-center justify-between"
                  >
                    <div>
                      <span className="text-zinc-200 font-medium block">{snap.label}</span>
                      <span className="text-[10px] text-zinc-500">{snap.date} • {snap.clips} clipes</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRollbackClick(snap.id)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-mono border border-zinc-700 transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{rollbackSuccess === snap.id ? 'Restaurado!' : 'Rollback'}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
