'use client';

import React, { useState, useEffect, useRef } from 'react';
import { AIProvider } from '@/lib/agent/types';
import { checkForUpdate, UpdateInfo } from '@/lib/editor/updater';
import { useUpdatePrompt } from '@/components/editor/UpdateDialog';
import { APP_VERSION } from '@/lib/editor/version';
import { desktop } from '@/lib/editor/desktop';
import { useTheme } from '@/lib/theme';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import {
  ArrowLeft,
  Cpu,
  Download,
  RefreshCw,
  Radio,
  Settings,
  Sun,
  Moon,
} from 'lucide-react';

interface HarnessTopNavProps {
  currentModel: string;
  provider: AIProvider;
  onOpenModelHub: () => void;
  /** [t30/P0] abre o painel do Modo Ponte (entrada de 1ª classe ao lado do BYOK). */
  onOpenPonte: () => void;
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
  onOpenModelHub,
  onOpenPonte,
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
  // [t43] menu de configurações (⚙): os clusters soltos da top bar (update
  // pill, modelo, ponte, tema) moram AGORA num lugar só — a top bar fica
  // [status · ⚙ · Exportar], clean profissional (a dor: "design bagunçado").
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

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

  // [t45/C3] navTabs central MORREU — o seletor de vistas agora é a rail
  // esquerda (WorkspaceRail), com atalhos ⌘/Ctrl+1..7 wired. O topnav fica
  // no design limpo da t43: [marca/projeto · status · ⚙ · Exportar].

  return (
    <header className="h-12 border-b border-[var(--b1)] bg-[var(--s0)] px-4 flex items-center justify-between shrink-0 select-none text-[var(--t1)] z-30">
      {/* Left: Brand Identity & Project Name */}
      <div className="flex items-center gap-2.5 min-w-0">
        {onReturnToLauncher && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={onReturnToLauncher}
                className="w-7 h-7 rounded-lg hover:bg-[var(--s2)] text-[var(--t2)] hover:text-[var(--t1)] flex items-center justify-center transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent>Voltar ao Painel de Projetos</TooltipContent>
          </Tooltip>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="w-5 h-5 rounded-md bg-[var(--gc-blue)] flex items-center justify-center">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 24 V 10 M 15 24 V 4 M 10 24 v-9 M 5 24 V 8" transform="scale(0.85) translate(2, 0)" />
            </svg>
          </div>
          <span className="text-[13px] font-semibold tracking-tight text-[var(--t1)]">GalaxyCut</span>
        </div>

        <span className="text-[var(--b2)] text-xs">/</span>

        <Tooltip>
          <TooltipTrigger asChild>
            <input
              type="text"
              value={projectName}
              onChange={(e) => onUpdateProjectName?.(e.target.value)}
              className="bg-transparent hover:bg-[var(--s2)] focus:bg-[var(--s2)] px-2 py-0.5 rounded-md text-[13px] text-[var(--t1)] border border-transparent focus:border-[var(--acc-border)] outline-none font-medium truncate max-w-[200px] transition-all"
            />
          </TooltipTrigger>
          <TooltipContent>Clique para renomear a edição</TooltipContent>
        </Tooltip>
      </div>

      {/* [t45/C3] o cluster central de tabs morreu — as vistas moram na rail
          esquerda; o centro do topnav fica LIMPO (respiração da marca) */}
      <div className="flex-1" aria-hidden="true" />

      {/* Right: status · menu de config (⚙) · Export — [t43] um cluster só */}
      <div className="flex items-center gap-2">
        {/* Agent Status Pill */}
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[var(--s2)] border border-[var(--b1)] text-xs text-[var(--t2)]">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              agentStatus === 'idle'
                ? 'bg-[var(--t3)]'
                : agentStatus === 'thinking'
                ? 'bg-[var(--warn)] animate-pulse'
                : agentStatus === 'executing'
                ? 'bg-[var(--ok)] animate-pulse'
                : 'bg-[var(--err)]'
            }`}
          />
          <span>
            {agentStatus === 'idle' && 'Em espera'}
            {/* [t21/c2] o "Pensando" antigo morreu sem provenance — o status
                honesto do turno em andamento é o agente trabalhando (o
                pensamento REAL do modelo, quando existe, vive no bloco próprio) */}
            {agentStatus === 'thinking' && 'Agente trabalhando'}
            {agentStatus === 'executing' && 'Executando'}
            {agentStatus === 'paused' && 'Pausado'}
          </span>
        </div>

        {/* ⚙ Config — modelos, ponte, tema, atualizações num menu só */}
        <div className="relative" ref={menuRef}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className={`relative w-8 h-8 rounded-lg flex items-center justify-center transition-colors btn-tactile border ${
                  menuOpen
                    ? 'bg-[var(--s2)] border-[var(--acc-border)] text-[var(--t1)]'
                    : 'bg-[var(--s0)] hover:bg-[var(--s2)] border-[var(--b1)] text-[var(--t2)] hover:text-[var(--t1)]'
                }`}
              >
                <Settings className="w-4 h-4" />
            {/* badge: atualização disponível/baixando nunca fica invisível */}
                {(updateAvailable || downloadPct !== null) && (
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[var(--warn)] border border-[var(--s0)]" />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent>Configurações — modelos, ponte, tema e atualizações</TooltipContent>
          </Tooltip>

          {menuOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-64 rounded-xl bg-[var(--s0)] border border-[var(--b1)] shadow-[0_12px_40px_rgba(20,30,70,0.16)] overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-150">
              <div className="px-3 pt-2.5 pb-1.5 text-[10px] font-medium text-[var(--t3)] uppercase tracking-wide">Configurações</div>

              <button
                type="button"
                onClick={() => { setMenuOpen(false); onOpenModelHub(); }}
                className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-[var(--s2)] text-left transition-colors"
              >
                <Cpu className="w-4 h-4 text-[var(--t2)] shrink-0" />
                <span className="min-w-0">
                  <span className="block text-[13px] text-[var(--t1)] font-medium">Modelos & APIs</span>
                  <span className="block text-[11px] text-[var(--t2)] truncate">
                    {currentModel ? `${currentModel} · ${provider?.replace('_', ' ')}` : 'Configurar provedor'}
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => { setMenuOpen(false); onOpenPonte(); }}
                className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-[var(--s2)] text-left transition-colors"
              >
                <Radio className="w-4 h-4 text-[var(--t2)] shrink-0" />
                <span className="min-w-0">
                  <span className="block text-[13px] text-[var(--t1)] font-medium">Modo Ponte</span>
                  <span className="block text-[11px] text-[var(--t2)]">Conecte a IA que você já usa</span>
                </span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-[var(--s2)] text-left transition-colors"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-[var(--t2)] shrink-0" /> : <Moon className="w-4 h-4 text-[var(--t2)] shrink-0" />}
                <span className="min-w-0">
                  <span className="block text-[13px] text-[var(--t1)] font-medium">Aparência</span>
                  <span className="block text-[11px] text-[var(--t2)]">Tema {theme === 'dark' ? 'escuro — mudar para claro' : 'claro — mudar para escuro'}</span>
                </span>
              </button>

              <div className="border-t border-[var(--b1)] my-1" />

              <button
                type="button"
                onClick={handleManualCheck}
                disabled={isCheckingUpdate}
                className="w-full px-3 py-2.5 flex items-center gap-2.5 hover:bg-[var(--s2)] text-left transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 shrink-0 ${isCheckingUpdate ? 'animate-spin text-[var(--gc-blue)]' : 'text-[var(--t2)]'}`} />
                <span className="min-w-0">
                  <span className="block text-[13px] text-[var(--t1)] font-medium">Atualizações</span>
                  <span className="block text-[11px] text-[var(--t2)]">
                    {downloadPct !== null
                      ? `Baixando… ${downloadPct}%`
                      : updateAvailable
                      ? `v${updateAvailable.version} disponível`
                      : `Você está na v${APP_VERSION}`}
                  </span>
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Export CTA Button */}
        <button
          onClick={onOpenExport}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white text-xs font-medium transition-all btn-tactile"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Exportar</span>
        </button>
      </div>
    </header>
  );
}
