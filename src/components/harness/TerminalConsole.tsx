'use client';

import React, { useState, useRef, useEffect } from 'react';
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
    <div className="h-full flex flex-col font-mono text-xs select-none overflow-hidden terminal-surface">
      {/* Header */}
      <div className="px-4 py-2 border-b border-[#333438] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 text-[#d4d4d4]">
          <Terminal className="w-3.5 h-3.5 text-[#9b9ea7]" />
          <span className="font-medium text-xs">CLI Console</span>
        </div>

        <button
          type="button"
          onClick={() => setHistory([])}
          className="text-[#9b9ea7] hover:text-[#d4d4d4] transition-colors p-1"
          title="Limpar console"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Terminal Output */}
      <div className="flex-1 p-3 overflow-y-auto space-y-1 text-[#d4d4d4] leading-relaxed bg-[#1e1f20] timeline-scroll">
        {history.map((line, idx) => (
          <div
            key={idx}
            className={
              line.startsWith('$')
                ? 'text-[#7ea0ff] font-semibold'
                : line.startsWith('[exec]')
                ? 'text-[#6fd59a]'
                : 'text-[#9b9ea7]'
            }
          >
            {line}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Prompt Input */}
      <div className="p-2.5 border-t border-[#333438] bg-[#242526] flex items-center gap-2">
        <span className="text-[#7ea0ff] pl-2">$</span>
        <input
          type="text"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleRun();
          }}
          placeholder="Digite um comando (ex: ffmpeg, shot_detect)…"
          className="flex-1 bg-transparent text-[#d4d4d4] placeholder:text-[#5b5e66] outline-none text-xs"
        />
        <button
          type="button"
          onClick={handleRun}
          className="px-2.5 py-1 rounded-md bg-[#4d6bfe] hover:bg-[#3a56e8] text-white text-xs transition-colors"
        >
          Enviar
        </button>
      </div>
    </div>
  );
}
