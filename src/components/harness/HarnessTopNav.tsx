'use client';

import React from 'react';
import { AIProvider } from '@/lib/agent/types';
import {
  Bot,
  Play,
  Pause,
  Download,
  Settings,
  ArrowLeft,
  Cpu,
  Layers,
  Code2,
  FileText,
  Terminal,
  Sparkles,
  Dna,
} from 'lucide-react';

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
  onUpdateProjectName?: (name: string) => void;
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
  projectName = 'Edição Sem Título',
  onUpdateProjectName,
}: HarnessTopNavProps) {
  const views = [
    { id: 'harness' as const, label: 'Agent Runner', icon: Bot },
    { id: 'timeline' as const, label: 'Timeline as Code', icon: Layers },
    { id: 'remotion' as const, label: 'Remotion Studio', icon: Code2 },
    { id: 'style_dna' as const, label: 'Style DNA', icon: Dna },
    { id: 'worklogs' as const, label: 'Session Memory', icon: FileText },
    { id: 'terminal' as const, label: 'Terminal', icon: Terminal },
  ];

  return (
    <header className="h-12 border-b border-zinc-800/80 bg-[#090a0f] px-4 flex items-center justify-between shrink-0 select-none text-zinc-200">
      {/* Brand & Project Identity */}
      <div className="flex items-center gap-3 min-w-0">
        {onReturnToLauncher && (
          <button
            onClick={onReturnToLauncher}
            className="w-7 h-7 rounded-md bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center transition-colors border border-zinc-800 text-xs"
            title="Voltar ao início"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        )}

        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
            <span className="text-[11px] font-mono font-semibold tracking-tight text-zinc-100">GalaxyCut</span>
            <span className="text-[10px] font-mono text-cyan-400 font-medium">AI</span>
          </div>

          <span className="text-zinc-700 text-xs">/</span>

          <input
            type="text"
            value={projectName}
            onChange={(e) => onUpdateProjectName?.(e.target.value)}
            className="bg-transparent hover:bg-zinc-900/60 focus:bg-zinc-900 px-1.5 py-0.5 rounded text-xs text-zinc-200 focus:text-white border border-transparent focus:border-zinc-700 outline-none font-mono truncate max-w-[180px] transition-all"
            title="Clique para renomear"
          />
        </div>
      </div>

      {/* Navigation View Switcher (DeepSeek / Linear minimalist tabs) */}
      <nav className="flex items-center bg-[#0d0f17] p-0.5 rounded-lg border border-zinc-800/80 gap-0.5">
        {views.map((tab) => {
          const isActive = activeView === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => onSelectView(tab.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
                isActive
                  ? 'bg-zinc-800 text-zinc-100 shadow-sm border border-zinc-700/60'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
              }`}
            >
              <Icon className="w-3.5 h-3.5 opacity-80" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right Controls: Model Pill, Status & Export */}
      <div className="flex items-center gap-2">
        {/* Model Trigger */}
        <button
          onClick={onOpenModelHub}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono transition-colors ${
            currentModel
              ? 'bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 text-zinc-300'
              : 'bg-amber-950/40 hover:bg-amber-900/50 border border-amber-800/60 text-amber-300 font-semibold'
          }`}
          title="Configurações de Modelos e Provedores"
        >
          <Cpu className={`w-3 h-3 ${currentModel ? 'text-cyan-400' : 'text-amber-400'}`} />
          {currentModel ? (
            <>
              <span className="font-semibold text-zinc-200 truncate max-w-[130px]">{currentModel}</span>
              <span className="text-[9px] text-zinc-500 uppercase">{provider?.replace('_', ' ')}</span>
            </>
          ) : (
            <span>Configurar Modelo</span>
          )}
        </button>

        {/* Agent Status Indicator */}
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-zinc-950 border border-zinc-800/80 text-[11px] font-mono">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              agentStatus === 'idle'
                ? 'bg-zinc-500'
                : agentStatus === 'thinking'
                ? 'bg-amber-400 animate-pulse'
                : agentStatus === 'executing'
                ? 'bg-emerald-400 animate-pulse'
                : 'bg-red-400'
            }`}
          />
          <span className="text-zinc-400 text-[10px]">
            {agentStatus === 'idle' && 'Pronto'}
            {agentStatus === 'thinking' && 'Pensando'}
            {agentStatus === 'executing' && 'Executando'}
            {agentStatus === 'paused' && 'Pausado'}
          </span>
        </div>

        {/* Export Button */}
        <button
          onClick={onOpenExport}
          className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-zinc-100 hover:bg-white text-zinc-950 text-[11px] font-semibold transition-colors shadow-sm"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Exportar</span>
        </button>
      </div>
    </header>
  );
}
