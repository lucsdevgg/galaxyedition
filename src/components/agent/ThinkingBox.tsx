'use client';

import React, { useState } from 'react';
import { ThinkingLevel, THINKING_LEVELS } from '@/lib/agent/thinkingLevels';

/**
 * [t21] Bloco do PENSAMENTO DO MODELO (spec t17 v2 §5.1) — ex-órfã da t22,
 * agora consumida pelo ThinkingCard (AgentCommandCenter) na superfície única.
 *
 * Honestidade estrutural (c1/N4): só renderiza conteúdo que de fato voltou
 * no response do provedor (provenance measured) — nunca placeholder, nunca
 * animação fake, nunca pensamento sintético (família t12/t13 morta na t22).
 */
interface ThinkingBoxProps {
  /** Nível ATIVO do turno — badge honesto dos 4 valores reais. */
  thinkingLevel: ThinkingLevel;
  /** Pensamento REAL do modelo: cada entrada é o que o provedor devolveu. */
  modelThoughts?: { text: string; tokens?: number }[];
  /** true enquanto a chamada do modelo está em andamento (spinner honesto). */
  isThinking: boolean;
}

export function ThinkingBox({
  thinkingLevel,
  modelThoughts = [],
  isThinking,
}: ThinkingBoxProps) {
  const [isExpanded, setIsExpanded] = useState(true);

  // N4: sem conteúdo REAL e sem chamada em andamento → nada renderiza
  if (modelThoughts.length === 0 && isThinking === false) {
    return null;
  }

  const levelLabel = THINKING_LEVELS.find((l) => l.id === thinkingLevel)?.label || thinkingLevel;
  // c1: enquanto o modelo não devolveu raciocínio NENHUM, a espera diz a verdade
  const awaitingModel = isThinking === true && modelThoughts.length === 0;
  const thoughtTokens = modelThoughts.reduce(
    (a, m) => a + (typeof m.tokens === 'number' ? m.tokens : 0),
    0
  );

  return (
    <div className="rounded-xl border border-purple-500/30 bg-[var(--cog-surface)] backdrop-blur-md text-xs shadow-lg transition-all">
      <div className="flex items-center justify-between px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-purple-300">Pensamento do modelo</span>
          <span className="px-2 py-0.5 rounded-full border text-[10px] font-semibold border-purple-500/40 bg-purple-500/20 text-purple-300">
            nível {levelLabel}
          </span>
          {awaitingModel === true && (
            <span className="flex items-center gap-1.5 text-purple-400 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-ping" />
              aguardando o modelo… nível {levelLabel}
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

      {isExpanded && modelThoughts.length > 0 && (
        <div className="px-3 pb-3 pt-1 border-t border-zinc-800/60 space-y-1.5 max-h-56 overflow-y-auto timeline-scroll">
          {modelThoughts.map((m, idx) => (
            <div key={idx} className="text-zinc-300 leading-relaxed font-mono text-[11px] whitespace-pre-wrap break-words">
              {m.text}
            </div>
          ))}
          {thoughtTokens > 0 && (
            <div className="text-[10px] text-zinc-500 pt-1">
              {thoughtTokens} tokens de pensamento reportados pelo provedor
            </div>
          )}
        </div>
      )}
    </div>
  );
}
