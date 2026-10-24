'use client';

import React from 'react';
import { ChevronDown, ChevronRight, Loader2, Check } from 'lucide-react';
import { ThinkingBox } from '@/components/agent/ThinkingBox';
import { ThinkingLevel, THINKING_LEVELS } from '@/lib/agent/thinkingLevels';

/* [onda2/F7a] movido MECANICAMENTE do AgentCommandCenter.tsx (MOVER COMO ESTÁ). */
export function ThinkingCard({
  steps,
  modelThoughts,
  level,
  isOpen,
  onToggle,
  isRunning,
  seconds,
}: {
  steps: string[];
  /** [t21] pensamento REAL do modelo — cada entrada é provenance measured. */
  modelThoughts: { text: string; tokens?: number }[];
  level: ThinkingLevel;
  isOpen: boolean;
  onToggle: () => void;
  isRunning: boolean;
  seconds: number;
}) {
  const levelLabel = THINKING_LEVELS.find((l) => l.id === level)?.label || level;
  // [t21/c1] spinner honesto: enquanto o modelo não devolveu raciocínio
  // NENHUM, dizemos exatamente isso (nada de "Pensando…" sem provenance)
  const awaitingModel = isRunning === true && modelThoughts.length === 0;
  return (
    <div className="rounded-xl border border-[var(--b1)] bg-[var(--s2)] overflow-hidden text-sm">
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-4 py-2.5 bg-[var(--s2)] flex items-center justify-between text-[var(--t1)] hover:bg-[var(--s2)] transition-colors"
      >
        <div className="flex items-center gap-2">
          {isOpen ? <ChevronDown className="w-3.5 h-3.5 text-[var(--t2)]" /> : <ChevronRight className="w-3.5 h-3.5 text-[var(--t2)]" />}
          <span className="text-[13px] font-medium text-[var(--t1)]">
            {/* [t21] bloco do AGENTE: rótulo honesto — o trabalho do agente,
                não "Pensando…" do modelo (c2) */}
            {isRunning ? 'Agente trabalhando…' : `Processou por ${seconds}s`}
          </span>
        </div>
        {isRunning ? (
          <div className="flex items-center gap-1.5 text-[var(--warn)] text-xs">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>Executando</span>
          </div>
        ) : (
          <span className="text-[var(--ok)] text-xs flex items-center gap-1">
            <Check className="w-3 h-3" /> Concluído
          </span>
        )}
      </button>

      {isOpen && (
        <div className="p-4 space-y-2 text-[13px] text-[var(--t2)] border-t border-[var(--b1)] bg-[var(--s2)] leading-relaxed">
          {awaitingModel === true && (
            <div className="flex items-center gap-2 text-xs text-[var(--t2)]">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>aguardando o modelo… nível {levelLabel}</span>
            </div>
          )}
          {steps.slice(-8).map((step, idx) => (
            <div key={idx} className="flex items-start gap-2.5">
              <span className="text-[var(--t3)] select-none text-xs w-4 shrink-0 text-right font-mono pt-0.5">
                {idx + 1}.
              </span>
              <span className={idx === Math.min(steps.length, 8) - 1 && isRunning ? 'text-[var(--t1)] font-medium' : 'text-[var(--t2)]'}>
                {step}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* [t21/spec §5.1] bloco PRÓPRIO do pensamento do modelo via ThinkingBox
          (órfã da t22 ganha consumidor real): só renderiza conteúdo REAL
          (N4 — nunca placeholder, nunca animação fake) */}
      <div className="px-4 pb-3">
        <ThinkingBox thinkingLevel={level} modelThoughts={modelThoughts} isThinking={isRunning} />
      </div>
    </div>
  );
}
