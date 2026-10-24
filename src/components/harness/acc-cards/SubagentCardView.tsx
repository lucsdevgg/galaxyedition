'use client';

import React, { useState } from 'react';
import { Zap } from 'lucide-react';
import type { SubagentCard } from './types';

/* [onda2/F7a] movidos MECANICAMENTE do AgentCommandCenter.tsx (MOVER COMO ESTÁ):
   SubagentCardView + roleLabel (só consumido aqui — segue privado no arquivo). */
export function SubagentCardView({ card }: { card: SubagentCard }) {
  const [expanded, setExpanded] = useState(false);
  const failed = card.status === 'failed';

  return (
    <div className={`rounded-xl border overflow-hidden text-sm ${failed ? 'border-[var(--err)]/30' : 'border-[var(--acc-border)]'}`}>
      <div className={`px-4 py-2.5 flex items-center justify-between ${failed ? 'bg-[var(--err-soft)]' : 'bg-[var(--acc-soft)]'}`}>
        <div className="flex items-center gap-2 text-[var(--acc-text)] min-w-0">
          <Zap className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[13px] font-medium truncate">
            Sub-agente · {roleLabel(card.role)}
          </span>
        </div>
        <span className="text-xs text-[var(--t2)] shrink-0">
          {card.status === 'running' ? <span className="text-[var(--warn)]">executando…</span> : failed ? <span className="text-[var(--err)]">falhou</span> : <span className="text-[var(--ok)]">concluído</span>}
        </span>
      </div>
      <div className="px-4 py-2.5 space-y-2 text-xs">
        <p className="text-[var(--t2)] leading-relaxed">{card.task.slice(0, 260)}{card.task.length > 260 ? '…' : ''}</p>
        {card.result && (
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="text-[var(--acc-text)] hover:underline"
          >
            {expanded ? 'Ocultar resposta' : 'Ver resposta completa'}
          </button>
        )}
        {expanded && card.result && (
          <pre className="text-[var(--t1)] bg-[var(--s2)] p-3 rounded-lg border border-[var(--b1)] overflow-x-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap max-h-64 overflow-y-auto timeline-scroll">
            {card.result}
          </pre>
        )}
      </div>
    </div>
  );
}

function roleLabel(role: string): string {
  const map: Record<string, string> = {
    research_script: 'Pesquisa & Roteiro',
    motion_graphics_coder: 'Motion Graphics Coder',
    sound_designer: 'Sound Designer',
    vision_reviewer: 'Visão & Enquadramento',
    audio_transcriber: 'Transcrição & Áudio',
    general_assistant: 'Assistente',
  };
  return map[role] || role;
}
