'use client';

import React from 'react';
import { SlashCommand } from '@/lib/agent/slashCommands';

/* [onda2/F7a] movidos MECANICAMENTE do AgentCommandCenter.tsx (MOVER COMO ESTÁ):
   SlashPalette + CATEGORY_LABELS (só consumido aqui — segue privado no arquivo). */
const CATEGORY_LABELS: Record<string, string> = {
  edição: 'Edição',
  animação: 'Animação',
  áudio: 'Áudio',
  sessão: 'Sessão',
  ajuda: 'Ajuda',
};

export function SlashPalette({
  commands,
  activeIndex,
  onSelect,
  onActiveChange,
}: {
  commands: SlashCommand[];
  activeIndex: number;
  onSelect: (cmd: SlashCommand) => void;
  onActiveChange: (i: number) => void;
}) {
  return (
    <div className="absolute bottom-full left-0 right-0 mb-2 z-40 bg-[var(--s0)] border border-[var(--b1)] rounded-xl shadow-[0_10px_35px_rgba(20,30,70,0.14)] overflow-hidden flex flex-col max-h-72 animate-in fade-in zoom-in-95 duration-150">
      <div className="px-3 py-2 border-b border-[var(--b1)] bg-[var(--s1)] flex items-center justify-between text-[11px] text-[var(--t2)]">
        <span>{commands.length} comando(s) — setas navegam, Tab/Enter seleciona, Esc fecha</span>
      </div>
      <div className="overflow-y-auto p-1.5 space-y-0.5 flex-1 timeline-scroll">
        {commands.map((cmd, idx) => {
          const active = idx === activeIndex;
          return (
            <div
              key={cmd.cmd}
              onMouseEnter={() => onActiveChange(idx)}
              onClick={() => onSelect(cmd)}
              className={`px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                active ? 'bg-[var(--acc-soft)] border border-[var(--acc-border)]' : 'border border-transparent hover:bg-[var(--s2)]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-[13px] font-mono font-medium ${active ? 'text-[var(--acc-text)]' : 'text-[var(--t1)]'}`}>
                  {cmd.cmd}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--s2)] border border-[var(--b1)] text-[var(--t2)]">
                  {CATEGORY_LABELS[cmd.category] || cmd.category}
                </span>
              </div>
              <div className="text-xs text-[var(--t2)] mt-0.5">
                <span className="font-medium text-[var(--t1)]">{cmd.title}</span> — {cmd.desc}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
