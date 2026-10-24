'use client';

import React from 'react';
import { Bot, Scissors, Type, Code2, Volume2 } from 'lucide-react';

/* [onda2/F7a] movido MECANICAMENTE do AgentCommandCenter.tsx (MOVER COMO ESTÁ). */
export function EmptyState({ onQuickAction }: { onQuickAction: (cmd: string) => void }) {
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
