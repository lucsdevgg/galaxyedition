'use client';

import React from 'react';
import { AgentStatus } from '@/lib/agent/types';

interface TakeoverControlsProps {
  status: AgentStatus;
  currentStepDescription?: string;
  onTakeover: () => void;
  onResumeAgent: () => void;
  onCancelAgent: () => void;
}

export function TakeoverControls({
  status,
  currentStepDescription,
  onTakeover,
  onResumeAgent,
  onCancelAgent,
}: TakeoverControlsProps) {
  if (status === 'idle') return null;

  const isExecuting = status === 'executing' || status === 'thinking' || status === 'briefing';
  const isPaused = status === 'paused';

  return (
    <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#09090d]/95 border border-purple-500/40 shadow-[0_10px_30px_rgba(0,0,0,0.8),0_0_20px_rgba(168,85,247,0.2)] backdrop-blur-xl animate-in fade-in slide-in-from-bottom-3 duration-200">
      {/* Status indicator */}
      <div className="flex items-center gap-2.5 pr-2 border-r border-zinc-800">
        <span
          className={`w-2.5 h-2.5 rounded-full ${
            isExecuting
              ? 'bg-purple-500 animate-ping'
              : isPaused
              ? 'bg-amber-400'
              : 'bg-emerald-400'
          }`}
        />
        <div className="flex flex-col">
          <span className="text-[11px] font-bold text-white uppercase tracking-wider">
            {isExecuting ? '🤖 IA Editando Timeline...' : isPaused ? '⏸️ Controle Manual Ativo' : '✅ Concluído'}
          </span>
          {currentStepDescription && (
            <span className="text-[10px] text-zinc-400 max-w-[220px] truncate">
              {currentStepDescription}
            </span>
          )}
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex items-center gap-2">
        {isExecuting && (
          <button
            onClick={onTakeover}
            className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm active:scale-95"
          >
            <span>⏸️</span>
            <span>Assumir Controle</span>
          </button>
        )}

        {isPaused && (
          <button
            onClick={onResumeAgent}
            className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-[0_0_15px_rgba(168,85,247,0.4)] active:scale-95"
          >
            <span>▶️</span>
            <span>Retomar IA</span>
          </button>
        )}

        <button
          onClick={onCancelAgent}
          className="px-2.5 py-1.5 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 hover:text-white text-xs font-medium transition-all active:scale-95"
          title="Parar agente"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
