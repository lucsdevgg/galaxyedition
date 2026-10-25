'use client';

/**
 * [t45/C3] Rail esquerda de ferramentas — o seletor de vistas muda de casa:
 * sai do cluster central do topnav (que fica [status·⚙·Exportar], design t43)
 * e vira strip vertical de ícones lucide, SEM emoji (régua t43).
 *
 * A rail PAGA o próprio espaço (w-12); o chat mantém a largura que tinha —
 * quem absorve o custo é o stage (o C4 devolve em altura).
 * Atalhos ⌘/Ctrl+1..8 são WIRED (o keydown vive no AgentHarnessWorkspace).
 * [t59] a 8ª vista é a TRANSCRIÇÃO — edição por texto: clique na palavra
 * seleciona o trecho da timeline (o caminho de entrada pelo texto).
 */
import React from 'react';
import { Bot, Clapperboard, Layers, Code2, Dna, FileText, Terminal, Captions } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';

export type WorkspaceView =
  | 'harness'
  | 'media'
  | 'timeline'
  | 'remotion'
  | 'style_dna'
  | 'worklogs'
  | 'terminal'
  | 'transcript';

/** Ordem CANÔNICA das vistas — a rail, os atalhos ⌘1..8 e o roteamento leem DAQUI.
 * [t59] 'transcript' entrou NO FIM (⌘8): a ordem das 7 primeiras é a mesma
 * de sempre — atalho e muscle memory de nada mudam. */
export const WORKSPACE_VIEWS: readonly WorkspaceView[] = [
  'harness',
  'media',
  'timeline',
  'remotion',
  'style_dna',
  'worklogs',
  'terminal',
  'transcript',
];

const ITEMS: { id: WorkspaceView; label: string; icon: LucideIcon; shortcut: string }[] = [
  { id: 'harness', label: 'Runner', icon: Bot, shortcut: '1' },
  { id: 'media', label: 'Mídia', icon: Clapperboard, shortcut: '2' },
  { id: 'timeline', label: 'Timeline', icon: Layers, shortcut: '3' },
  { id: 'remotion', label: 'Remotion', icon: Code2, shortcut: '4' },
  { id: 'style_dna', label: 'Style DNA', icon: Dna, shortcut: '5' },
  { id: 'worklogs', label: 'Memória', icon: FileText, shortcut: '6' },
  { id: 'terminal', label: 'Terminal', icon: Terminal, shortcut: '7' },
  { id: 'transcript', label: 'Transcrição', icon: Captions, shortcut: '8' },
];

interface WorkspaceRailProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
}

export function WorkspaceRail({ activeView, onSelectView }: WorkspaceRailProps) {
  return (
    <nav
      aria-label="Ferramentas do workspace"
      className="w-12 shrink-0 border-r border-[var(--b1)] bg-[var(--s1)] flex flex-col items-center gap-1 py-2 z-20 select-none"
    >
      {ITEMS.map(({ id, label, icon: Icon, shortcut }) => {
        const isActive = activeView === id;
        return (
          <Tooltip key={id}>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => onSelectView(id)}
                aria-label={`${label} (⌘/Ctrl+${shortcut})`}
                aria-current={isActive ? 'page' : undefined}
                className={`relative w-9 h-9 rounded-lg flex items-center justify-center border transition-colors btn-tactile focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-blue)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--s1)] ${
                  isActive
                    ? 'bg-[var(--acc-soft)] text-[var(--acc-text)] border-[var(--acc-border)]'
                    : 'text-[var(--t2)] hover:text-[var(--t1)] hover:bg-[var(--s2)] border-transparent'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden
                    className="absolute -left-2 top-1.5 bottom-1.5 w-0.5 rounded-r bg-[var(--gc-blue)]"
                  />
                )}
                <Icon className="w-4 h-4" strokeWidth={isActive ? 2.4 : 2} />
              </button>
            </TooltipTrigger>
            <TooltipContent>{`${label} — ⌘/Ctrl+${shortcut}`}</TooltipContent>
          </Tooltip>
        );
      })}
    </nav>
  );
}
