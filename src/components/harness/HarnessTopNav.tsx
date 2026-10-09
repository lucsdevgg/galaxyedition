'use client';

import React, { useState, useEffect } from 'react';
import { AIProvider } from '@/lib/agent/types';
import { checkForUpdate, UpdateInfo } from '@/lib/editor/updater';
import { useUpdatePrompt } from '@/components/editor/UpdateDialog';
import { APP_VERSION } from '@/lib/editor/version';
import { desktop } from '@/lib/editor/desktop';
import {
  ArrowLeft,
  Cpu,
  Layers,
  Code2,
  FileText,
  Terminal,
  Dna,
  Download,
  Bot,
  RefreshCw,
  CheckCircle2,
  Sparkles,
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
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState<UpdateInfo | null>(null);
  const [downloadPct, setDownloadPct] = useState<number | null>(null);

  const showPrompt = useUpdatePrompt((s) => s.show);

  useEffect(() => {
    // Check for updates on mount
    checkForUpdate().then((info) => {
      if (info) setUpdateAvailable(info);
    });

    if (desktop) {
      const offP = desktop.onUpdateProgress?.((p) => {
        setDownloadPct(Math.round(p.pct * 100));
      });
      const offR = desktop.onUpdateReady?.(() => {
        setDownloadPct(100);
      });
      return () => {
        offP?.();
        offR?.();
      };
    }
  }, []);

  const handleManualCheck = async () => {
    setIsCheckingUpdate(true);
    try {
      const info = await checkForUpdate();
      if (info) {
        setUpdateAvailable(info);
        showPrompt(info);
      } else {
        setUpdateAvailable(null);
      }
    } finally {
      setTimeout(() => setIsCheckingUpdate(false), 600);
    }
  };

  const navTabs = [
    { id: 'harness' as const, label: 'Runner & Scratchpad', icon: Bot, shortcut: '⌘1' },
    { id: 'timeline' as const, label: 'Timeline as Code', icon: Layers, shortcut: '⌘2' },
    { id: 'remotion' as const, label: 'Remotion TSX', icon: Code2, shortcut: '⌘3' },
    { id: 'style_dna' as const, label: 'Style DNA', icon: Dna, shortcut: '⌘4' },
    { id: 'worklogs' as const, label: 'Session Memory', icon: FileText, shortcut: '⌘5' },
    { id: 'terminal' as const, label: 'Terminal CLI', icon: Terminal, shortcut: '⌘6' },
  ];

  return (
    <header className="h-11 border-b border-hairline bg-[#090b10] px-3.5 flex items-center justify-between shrink-0 select-none text-zinc-200 z-30">
      {/* Left: Brand Identity & Project Name */}
      <div className="flex items-center gap-2.5 min-w-0">
        {onReturnToLauncher && (
          <button
            onClick={onReturnToLauncher}
            className="w-7 h-7 rounded bg-[#12151e] hover:bg-[#1a1e2b] text-zinc-400 hover:text-zinc-100 flex items-center justify-center transition-colors border border-hairline text-xs btn-tactile"
            title="Voltar ao Painel de Projetos"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        )}

        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#10131b] border border-hairline shadow-inner">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(56,189,248,0.6)]" />
            <span className="text-[11px] font-mono font-semibold tracking-tight text-zinc-100">GalaxyCut</span>
            <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-800/40">
              AI
            </span>
          </div>

          <span className="text-zinc-700 text-xs">/</span>

          <input
            type="text"
            value={projectName}
            onChange={(e) => onUpdateProjectName?.(e.target.value)}
            className="bg-transparent hover:bg-[#12151e] focus:bg-[#12151e] px-2 py-0.5 rounded text-xs text-zinc-200 focus:text-white border border-transparent focus:border-zinc-700 outline-none font-sans font-medium truncate max-w-[200px] transition-all"
            title="Clique para renomear a edição"
          />
        </div>
      </div>

      {/* Center: Workstation Tab Switcher */}
      <nav className="flex items-center bg-[#0d0f16] p-0.5 rounded-lg border border-hairline gap-0.5">
        {navTabs.map((tab) => {
          const isActive = activeView === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => onSelectView(tab.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition-all btn-tactile ${
                isActive
                  ? 'bg-[#1a1e2b] text-zinc-100 shadow-sm border border-zinc-700/60 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#141722]/50'
              }`}
            >
              <Icon className="w-3.5 h-3.5 opacity-85" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right Telemetry: Auto-Updater, Model Pill & Export CTA */}
      <div className="flex items-center gap-2">
        {/* Auto-Updater Pill */}
        <button
          onClick={handleManualCheck}
          disabled={isCheckingUpdate}
          className={`flex items-center gap-1.5 px-2 py-1 rounded text-[10px] font-mono transition-all btn-tactile border ${
            updateAvailable
              ? 'bg-amber-950/40 hover:bg-amber-900/50 border-amber-800/60 text-amber-300 animate-pulse'
              : downloadPct !== null
              ? 'bg-cyan-950/40 border-cyan-800/60 text-cyan-300'
              : 'bg-[#12151e] hover:bg-[#181c28] border-hairline text-zinc-400 hover:text-zinc-200'
          }`}
          title="Verificar atualizações do GalaxyCut AI"
        >
          <RefreshCw className={`w-3 h-3 ${isCheckingUpdate ? 'animate-spin text-cyan-400' : 'opacity-70'}`} />
          <span>
            {downloadPct !== null
              ? `Baixando ${downloadPct}%`
              : updateAvailable
              ? `v${updateAvailable.version} Disp.`
              : `v${APP_VERSION}`}
          </span>
        </button>

        {/* Model Trigger */}
        <button
          onClick={onOpenModelHub}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono transition-all btn-tactile border ${
            currentModel
              ? 'bg-[#12151e] hover:bg-[#181c28] border-hairline hover:border-zinc-700 text-zinc-200'
              : 'bg-amber-950/40 hover:bg-amber-900/50 border-amber-800/60 text-amber-300 font-semibold'
          }`}
          title="Configurações de Modelos e Provedores"
        >
          <Cpu className={`w-3 h-3 ${currentModel ? 'text-cyan-400' : 'text-amber-400'}`} />
          {currentModel ? (
            <>
              <span className="font-semibold text-zinc-100 truncate max-w-[120px]">{currentModel}</span>
              <span className="text-[9px] text-zinc-500 uppercase">{provider?.replace('_', ' ')}</span>
            </>
          ) : (
            <span>[Configurar Modelo]</span>
          )}
        </button>

        {/* Agent Status Pill */}
        <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#0b0d13] border border-hairline text-[10px] font-mono">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              agentStatus === 'idle'
                ? 'bg-zinc-500'
                : agentStatus === 'thinking'
                ? 'bg-amber-400 animate-pulse'
                : agentStatus === 'executing'
                ? 'bg-emerald-400 animate-pulse'
                : 'bg-rose-400'
            }`}
          />
          <span className="text-zinc-400">
            {agentStatus === 'idle' && 'Idle'}
            {agentStatus === 'thinking' && 'Thinking'}
            {agentStatus === 'executing' && 'Active'}
            {agentStatus === 'paused' && 'Paused'}
          </span>
        </div>

        {/* Export CTA Button */}
        <button
          onClick={onOpenExport}
          className="flex items-center gap-1.5 px-3 py-1 rounded bg-zinc-100 hover:bg-white text-zinc-950 text-[11px] font-semibold transition-all shadow-sm btn-tactile"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Exportar</span>
        </button>
      </div>
    </header>
  );
}
