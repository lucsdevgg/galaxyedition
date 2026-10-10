'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Terminal, Send, Play, Trash2 } from 'lucide-react';

export function TerminalConsole() {
  const [command, setCommand] = useState('');
  const [history, setHistory] = useState<string[]>([
    'GalaxyCut AI Integrated Terminal v1.1.0',
    'Type "help" to see available built-in commands (ffmpeg, remotion, shot_detect, yt-dlp).',
  ]);

  const bottomRef = useRef<HTMLDivElement>(null);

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
        'Available commands:',
        '  ffmpeg -i <input> -vf <filter> <output>  Run video filtering',
        '  shot_detect --threshold 27.5              Scan video transitions',
        '  yt-dlp <url>                             Download video asset',
        '  remotion preview                         Open Remotion live preview',
        '  clear                                    Clear terminal output',
      ]);
      return;
    }

    setTimeout(() => {
      setHistory((prev) => [...prev, `[exec] ${cmd} completed successfully (0.12s)`]);
    }, 200);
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
