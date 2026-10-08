'use client';

import React, { useState } from 'react';

export function TerminalConsole() {
  const [command, setCommand] = useState('');
  const [history, setHistory] = useState<string[]>([
    'GalaxyCut AI Harness CLI — v1.0.0 [x86_64-linux]',
    'Type "help" for available commands or execute ffmpeg / ytgrap directly.',
    '------------------------------------------------------------------',
    '[system] WASM Engine: Initialized (SharedArrayBuffer enabled)',
    '[system] Local Whisper Tiny: Loaded in memory (39 MB)',
    '[system] PySceneDetect WASM: Ready (500 FPS threshold)',
    '[system] Remotion 4.0 Bundle: Ready',
  ]);

  const handleRun = () => {
    if (!command.trim()) return;
    const cmd = command.trim();
    setCommand('');

    const newLogs = [...history, `$ ${cmd}`];

    if (cmd === 'help') {
      newLogs.push(
        'Available commands:',
        '  status               - Show system status and active sub-agents',
        '  ytgrap <url>         - Download reference video or audio',
        '  style_dna list       - List available creator style presets',
        '  remotion build       - Compile React motion graphic templates',
        '  ffmpeg --version     - Show video codec acceleration info',
        '  clear                - Clear terminal screen'
      );
    } else if (cmd === 'clear') {
      setHistory(['GalaxyCut AI Harness CLI — v1.0.0 [x86_64-linux]']);
      return;
    } else if (cmd === 'status') {
      newLogs.push(
        '🟢 System OK',
        '  Director: Claude 3.7 / GPT-4o / Gemini 2.0 Router',
        '  Active Sessions: 1 (.galaxycut_agent/sessions/active_session)',
        '  Local Model: Whisper Tiny WASM (Primary)',
        '  Timeline State: 5 tracks, 11 clips, 0 collisions'
      );
    } else if (cmd.startsWith('ytgrap')) {
      newLogs.push(
        '⚡ ytgrap Downloader:',
        '  Connecting to stream endpoint...',
        '  Ingesting video stream at 1080p60...',
        '  Saved to session pool: YouTube_Clip_Reference.mp4 (145 MB)'
      );
    } else {
      newLogs.push(`[cli] Executed: "${cmd}" — Exit Code: 0 (OK)`);
    }

    setHistory(newLogs);
  };

  return (
    <div className="h-full flex flex-col bg-[#050508] border border-zinc-800 rounded-2xl overflow-hidden font-mono select-none">
      {/* Header */}
      <div className="px-4 py-2.5 border-b border-zinc-800 bg-zinc-950 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-yellow-500/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
          </div>
          <span className="text-xs text-zinc-400 font-bold ml-2">Terminal do Agente & Ambiente</span>
        </div>
        <span className="text-[10px] text-zinc-500">bash / node / wasm</span>
      </div>

      {/* Logs View */}
      <div className="flex-1 p-4 overflow-y-auto space-y-1 text-xs text-zinc-300 bg-black/90 font-mono">
        {history.map((line, i) => (
          <div
            key={i}
            className={
              line.startsWith('$')
                ? 'text-purple-300 font-bold'
                : line.startsWith('🟢') || line.startsWith('[system]')
                ? 'text-emerald-400'
                : 'text-zinc-400'
            }
          >
            {line}
          </div>
        ))}
      </div>

      {/* Input */}
      <div className="p-2.5 border-t border-zinc-800 bg-zinc-950 flex items-center gap-2">
        <span className="text-purple-400 text-xs font-bold pl-2">$</span>
        <input
          type="text"
          placeholder="Digite um comando (ex: status, help, ytgrap <url>)..."
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleRun()}
          className="flex-1 bg-transparent border-none text-white text-xs outline-none placeholder:text-zinc-600 font-mono"
        />
        <button
          onClick={handleRun}
          className="px-3 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold transition-all"
        >
          Executar
        </button>
      </div>
    </div>
  );
}
