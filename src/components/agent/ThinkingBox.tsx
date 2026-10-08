'use client';

import React, { useState } from 'react';
import { ThinkingLevel } from '@/lib/agent/types';

interface ThinkingBoxProps {
  thinkingLevel: ThinkingLevel;
  activeThoughts?: string[];
  isThinking: boolean;
  activeToolName?: string;
  toolStatus?: 'running' | 'success' | 'failed';
}

export function ThinkingBox({
  thinkingLevel,
  activeThoughts = [],
  isThinking,
  activeToolName,
  toolStatus,
}: ThinkingBoxProps) {
  const [isExpanded, setIsExpanded] = useState(true);

  if (!isThinking && activeThoughts.length === 0 && !activeToolName) {
    return null;
  }

  const levelBadge =
    thinkingLevel === 'deep_research'
      ? { label: '🧠 Deep Director (Nível 3)', color: 'bg-purple-500/20 text-purple-300 border-purple-500/40' }
      : thinkingLevel === 'balanced_director'
      ? { label: '⚖️ Balanced Director (Nível 2)', color: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' }
      : { label: '⚡ Fast Action (Nível 1)', color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' };

  return (
    <div className="rounded-xl border border-purple-500/30 bg-[#07070a]/95 backdrop-blur-md p-3 text-xs shadow-lg transition-all">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${levelBadge.color}`}>
            {levelBadge.label}
          </span>
          {isThinking && (
            <span className="flex items-center gap-1.5 text-purple-400 animate-pulse font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-ping" />
              Raciocinando...
            </span>
          )}
        </div>

        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="text-zinc-400 hover:text-white text-[11px] font-medium"
        >
          {isExpanded ? 'Ocultar' : 'Expandir'}
        </button>
      </div>

      {isExpanded && (
        <div className="space-y-1.5 pt-1 border-t border-zinc-800/60">
          {activeThoughts.map((thought, idx) => (
            <div key={idx} className="flex items-start gap-2 text-zinc-300 leading-relaxed font-mono text-[11px]">
              <span className="text-purple-400 select-none">›</span>
              <span>{thought}</span>
            </div>
          ))}

          {activeToolName && (
            <div className="mt-2 flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-zinc-900/90 border border-zinc-800">
              <div className="flex items-center gap-2">
                <span className="text-cyan-400 font-mono font-semibold">⚙️ {activeToolName}</span>
              </div>
              <span
                className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${
                  toolStatus === 'running'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 animate-pulse'
                    : toolStatus === 'success'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                }`}
              >
                {toolStatus === 'running' ? 'Executando' : toolStatus === 'success' ? 'Sucesso' : 'Erro'}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
