'use client';

import React from 'react';
import { AIProvider } from '@/lib/agent/types';

interface HarnessTopNavProps {
  currentModel: string;
  provider: AIProvider;
  activeView: 'harness' | 'timeline' | 'remotion' | 'style_dna' | 'terminal' | 'worklogs';
  onSelectView: (view: 'harness' | 'timeline' | 'remotion' | 'style_dna' | 'terminal' | 'worklogs') => void;
  onOpenModelHub: () => void;
  onOpenExport: () => void;
  onReturnToLauncher?: () => void;
  agentStatus: 'idle' | 'thinking' | 'executing' | 'paused';
  onPauseResume?: () => void;
  projectName?: string;
}

export function HarnessTopNav({
  currentModel,
  provider,
  activeView,
  onSelectView,
  onOpenModelHub,
  onOpenExport,
  onReturnToLauncher,
  agentStatus,
  onPauseResume,
  projectName = 'Nova Edição',
}: HarnessTopNavProps) {
  return (
    <header className="h-14 border-b border-white/5 bg-[#0c0e14] px-5 flex items-center justify-between shrink-0 select-none">
      {/* Brand & Project Name */}
      <div className="flex items-center gap-3">
        {onReturnToLauncher && (
          <button
            onClick={onReturnToLauncher}
            className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center text-xs font-mono transition-all active:scale-[0.98] border border-white/5"
            title="Voltar ao Painel de Projetos"
          >
            ←
          </button>
        )}

        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center font-bold text-white shadow-md text-xs font-mono">
            ⚡
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-white tracking-tight">GalaxyCut AI</span>
              <span className="text-zinc-500 text-xs font-mono">•</span>
              <span className="text-xs text-indigo-300 font-mono font-medium truncate max-w-[140px]">
                {projectName}
              </span>
            </div>
            <p className="text-[10px] text-zinc-500 font-mono">Autonomous Video Workstation</p>
          </div>
        </div>
      </div>

      {/* Navigation View Switcher (Anti-vibe crisp tabs) */}
      <nav className="flex items-center bg-[#07080c] p-1 rounded-xl border border-white/5 gap-1">
        {[
          { id: 'harness', label: '⚡ Agent Runner', icon: '⚡' },
          { id: 'timeline', label: '⏱️ Timeline as Code', icon: '⏱️' },
          { id: 'remotion', label: '💻 Remotion Studio', icon: '💻' },
          { id: 'style_dna', label: '🧬 Style DNA', icon: '🧬' },
          { id: 'worklogs', label: '📋 Session Memory', icon: '📋' },
          { id: 'terminal', label: '🖥️ CLI Console', icon: '🖥️' },
        ].map((tab) => {
          const isActive = activeView === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onSelectView(tab.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-all active:scale-[0.98] ${
                isActive
                  ? 'bg-indigo-600 text-white font-bold shadow-sm'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Right Controls: Model Pill & Export */}
      <div className="flex items-center gap-2.5">
        {/* Model Trigger */}
        <button
          onClick={onOpenModelHub}
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#12151f] hover:bg-[#181c2b] border border-white/5 hover:border-indigo-500/30 text-xs font-mono text-zinc-300 transition-all active:scale-[0.98]"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-white font-bold truncate max-w-[130px]">{currentModel}</span>
          <span className="text-[9px] text-zinc-500 uppercase">({provider.replace('_', ' ')})</span>
        </button>

        {/* Agent Status Indicator */}
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/5 text-[11px] font-mono">
          <span className="text-zinc-500">Status:</span>
          {agentStatus === 'idle' && <span className="text-zinc-400">Pronto</span>}
          {agentStatus === 'thinking' && <span className="text-indigo-400 animate-pulse">Pensando...</span>}
          {agentStatus === 'executing' && <span className="text-emerald-400 animate-pulse">Executando</span>}
          {agentStatus === 'paused' && <span className="text-amber-400">Pausado</span>}
        </div>

        {/* Export Button */}
        <button
          onClick={onOpenExport}
          className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white text-xs font-bold font-mono transition-all shadow-md shadow-indigo-600/20 flex items-center gap-1.5"
        >
          <span>🚀</span>
          <span>Exportar</span>
        </button>
      </div>
    </header>
  );
}
