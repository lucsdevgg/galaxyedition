'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { Terminal, Trash2 } from 'lucide-react';

interface TerminalConsoleProps {
  /** Linhas injetadas pelo agente/runtime (além das digitadas aqui). */
  externalLines?: string[];
  /** Reseta o console quando muda (nova sessão). */
  sessionKey?: string;
}

export function TerminalConsole({ externalLines = [], sessionKey }: TerminalConsoleProps) {
  const [command, setCommand] = useState('');
  const [history, setHistory] = useState<string[]>([
    'GalaxyCut AI Integrated Terminal',
    'Digite "help" para ver os comandos integrados. Ações do agente também aparecem aqui.',
  ]);

  const bottomRef = useRef<HTMLDivElement>(null);
  const seenExternal = useRef<string[]>([]);

  useEffect(() => {
    // adiciona apenas linhas externas novas
    const fresh = externalLines.filter((l) => !seenExternal.current.includes(l));
    if (fresh.length > 0) {
      seenExternal.current = [...seenExternal.current, ...fresh];
      setHistory((prev) => [...prev, ...fresh]);
    }
  }, [externalLines]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history]);

  const handleRun = () => {
    if (!command.trim()) return;
    const cmd = command.trim();
    setCommand('');

    setHistory((prev) => [...prev, `$ ${cmd}`]);

    if (cmd === 'clear') {
      setHistory([]);
      return;
    }

    if (cmd === 'help') {
      setHistory((prev) => [
        ...prev,
        'Comandos integrados:',
        '  help      Mostra esta ajuda',
        '  clear     Limpa o console',
        'Comandos do sistema (ffmpeg, shot_detect, yt-dlp) rodam no app desktop.',
      ]);
      return;
    }

    setHistory((prev) => [...prev, `[echo] ${cmd} — comandos do sistema rodam no app desktop.`]);
  };

  return (
    <div className="h-full flex flex-col font-mono text-xs overflow-hidden terminal-surface select-text cursor-text">
      {/* Header */}
      <div className="px-4 py-2 border-b border-[var(--term-border)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 text-[var(--term-text)]">
          <Terminal className="w-3.5 h-3.5 text-[var(--term-dim)]" />
          <span className="font-medium text-xs">CLI Console</span>
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => setHistory([])}
              className="text-[var(--term-dim)] hover:text-[var(--term-text)] transition-colors p-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent>Limpar console</TooltipContent>
        </Tooltip>
      </div>

      {/* Terminal Output */}
      <div className="flex-1 p-3 overflow-y-auto space-y-1 text-[var(--term-text)] leading-relaxed bg-[var(--term-head)] timeline-scroll">
        {history.map((line, idx) => (
          <div
            key={idx}
            className={
              line.startsWith('$')
                ? 'text-[var(--term-blue)] font-semibold'
                : line.startsWith('[exec]')
                ? 'text-[var(--term-green)]'
                : 'text-[var(--term-dim)]'
            }
          >
            {line}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Prompt Input */}
      <div className="p-2.5 border-t border-[var(--term-border)] bg-[var(--term-bg)] flex items-center gap-2">
        <span className="text-[var(--term-blue)] pl-2">$</span>
        <input
          type="text"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleRun();
          }}
          placeholder="Digite um comando (ex: ffmpeg, shot_detect)…"
          className="flex-1 bg-transparent text-[var(--term-text)] placeholder:text-[var(--term-faint)] outline-none text-xs"
        />
        <button
          type="button"
          onClick={handleRun}
          className="px-2.5 py-1 rounded-md bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white text-xs transition-colors"
        >
          Enviar
        </button>
      </div>
    </div>
  );
}
