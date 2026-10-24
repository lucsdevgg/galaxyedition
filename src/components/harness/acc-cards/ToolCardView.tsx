'use client';

import React, { useState } from 'react';
import { Wrench } from 'lucide-react';
import type { ActiveToolCard } from './types';

/* [onda2/F7a] movido MECANICAMENTE do AgentCommandCenter.tsx (MOVER COMO ESTÁ). */
export function ToolCardView({ card }: { card: ActiveToolCard }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="rounded-xl border border-[var(--b1)] bg-[var(--s0)] overflow-hidden text-sm shadow-[0_1px_3px_rgba(20,30,70,0.04)]">
      <div className="px-4 py-2.5 bg-[var(--s2)] border-b border-[var(--b1)] flex items-center justify-between">
        <div className="flex items-center gap-2 text-[var(--t1)] min-w-0">
          <Wrench className="w-3.5 h-3.5 text-[var(--gc-blue)] shrink-0" />
          <span className="font-mono font-medium text-[13px] text-[var(--acc-text)] truncate">{card.name}</span>
        </div>
        <div className="flex items-center gap-2 text-[var(--t2)] text-xs shrink-0">
          {card.durationMs !== undefined && <span>{card.durationMs}ms</span>}
          <span
            className={
              card.status === 'success'
                ? 'text-[var(--ok)] font-medium'
                : card.status === 'running'
                ? 'text-[var(--warn)]'
                : 'text-[var(--err)]'
            }
          >
            {card.status === 'success' ? 'concluído' : card.status === 'running' ? 'executando…' : 'falhou'}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="w-full text-left px-4 py-2 text-xs text-[var(--t2)] hover:bg-[var(--s1)] transition-colors flex items-center justify-between"
      >
        <span className="font-mono truncate">{JSON.stringify(card.params).slice(0, 120)}</span>
        <span className="text-[var(--t3)] ml-2 shrink-0">{expanded ? 'ocultar' : 'detalhes'}</span>
      </button>

      {expanded && (
        <div className="px-4 pb-3 space-y-2 text-xs">
          <div>
            <span className="text-[var(--t2)] block mb-1">Parâmetros</span>
            <pre className="text-[var(--t1)] bg-[var(--s2)] p-3 rounded-lg border border-[var(--b1)] overflow-x-auto font-mono text-[11px] leading-relaxed">
              {JSON.stringify(card.params, null, 2)}
            </pre>
          </div>
          {card.result && (
            <div>
              <span className="text-[var(--t2)] block mb-1">Resultado</span>
              <pre
                className={`p-3 rounded-lg border border-[var(--b1)] overflow-x-auto font-mono text-[11px] leading-relaxed ${
                  card.status === 'failed' ? 'text-[var(--err)] bg-[var(--err-soft)]' : 'text-[var(--ok-text)] bg-[var(--ok-soft)]'
                }`}
              >
                {card.result}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
