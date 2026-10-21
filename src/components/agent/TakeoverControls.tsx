'use client';

/* ------------------------------------------------------------------ */
/* [t33] TakeoverControls — o freio visível (órfã t22 VIVE)            */
/* ------------------------------------------------------------------ */
/**
 * CONTRATO HONESTO (régua da casa: botão só existe se a máquina existe):
 * - status REAL do turno corrente (executando/ocioso);
 * - PARAR = runtime.abort() real (AbortController do agentRuntime);
 * - REVERTER ÚLTIMO TURNO = a máquina t25 real (handleRevertTurn da UI);
 * - desabilitado com tooltip quando não há o que reverter.
 *
 * O componente original (órfã t22) esperava takeover/resume/paused de uma
 * máquina que nunca existiu — reescrito para o que é REAL em @398909e.
 * Presente em TODOS os modos da grelha t33: Full Access remove a PERGUNTA,
 * nunca o FREIO.
 */

import React from 'react';

export interface TakeoverControlsProps {
  /** Turno corrente rodando? (dot + habilita PARAR) */
  isRunning: boolean;
  /** Descrição curta do que o agente está fazendo (passo corrente) — honesto. */
  stepDescription?: string;
  /** PARAR: aborta o turno (real). */
  onStop: () => void;
  /** REVERTER: desfaz o último turno mutado (máquina t25). */
  onRevertLast: () => void;
  /** Há turno mutável para reverter? (gate c1 do t25) */
  canRevert: boolean;
  /** Tooltip quando canRevert=false. */
  revertDisabledHint?: string;
}

export function TakeoverControls({
  isRunning,
  stepDescription,
  onStop,
  onRevertLast,
  canRevert,
  revertDisabledHint = 'Nada mudou ainda — não há o que reverter',
}: TakeoverControlsProps) {
  if (!isRunning && !canRevert) return null; // nada pra frear nem reverter: some

  return (
    <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[var(--cog-surface)] border border-purple-500/40 shadow-[0_10px_30px_rgba(0,0,0,0.8),0_0_20px_rgba(168,85,247,0.2)] backdrop-blur-xl animate-in fade-in slide-in-from-bottom-3 duration-200">
      {/* Status indicator — REAL: rodando ou não */}
      <div className="flex items-center gap-2.5 pr-2 border-r border-zinc-800">
        <span
          className={`w-2.5 h-2.5 rounded-full ${
            isRunning ? 'bg-purple-500 animate-ping' : 'bg-emerald-400'
          }`}
        />
        <div className="flex flex-col">
          <span className="text-[11px] font-bold text-white uppercase tracking-wider">
            {isRunning ? 'Agente executando' : 'Controle seu'}
          </span>
          {stepDescription && (
            <span className="text-[10px] text-zinc-400 max-w-[220px] truncate" title={stepDescription}>
              {stepDescription}
            </span>
          )}
        </div>
      </div>

      {/* PARAR — abort real */}
      {isRunning && (
        <button
          type="button"
          onClick={onStop}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-red-500/50 bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
          title="Para o turno do agente agora (o que já foi feito permanece — e continua revertível)"
        >
          ⏹ Parar agente
        </button>
      )}

      {/* REVERTER — máquina t25 real */}
      <button
        type="button"
        disabled={!canRevert}
        onClick={onRevertLast}
        title={canRevert ? 'Restaura a timeline ao estado de antes do último turno que mudou algo' : revertDisabledHint}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
          canRevert
            ? 'border-amber-500/50 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
            : 'border-zinc-800 bg-zinc-900/50 text-zinc-600 cursor-not-allowed'
        }`}
      >
        ↺ Reverter último turno
      </button>
    </div>
  );
}
