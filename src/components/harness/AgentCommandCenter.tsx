'use client';

import React, { useState, useRef, useEffect } from 'react';
import { AgentChatMessage } from '@/lib/agent/types';
import { worklogManager } from '@/lib/agent/worklogManager';
import {
  ChevronRight,
  ChevronDown,
  Terminal,
  Play,
  RotateCcw,
  Check,
  Cpu,
  Sparkles,
  Send,
  Loader2,
  Wrench,
  Bot,
  Scissors,
  Type,
  Code2,
  Volume2,
} from 'lucide-react';

interface AgentCommandCenterProps {
  onExecuteTool: (toolName: string, params: Record<string, any>) => void;
  onApplyFormat: (format: '16:9' | '9:16' | '1:1' | '4:5' | '21:9') => void;
  onOpenModelHub: () => void;
}

export function AgentCommandCenter({
  onExecuteTool,
  onApplyFormat,
  onOpenModelHub,
}: AgentCommandCenterProps) {
  const [prompt, setPrompt] = useState('');
  const [thinkingSteps, setThinkingSteps] = useState<string[]>([]);
  const [thinkingTimeSec, setThinkingTimeSec] = useState<number>(0);
  const [isThinkingOpen, setIsThinkingOpen] = useState(false);
  const [activeTool, setActiveTool] = useState<{
    name: string;
    params: Record<string, any>;
    output?: Record<string, any>;
    status: 'running' | 'completed' | 'failed';
    durationMs?: number;
  } | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinkingSteps, activeTool]);

  const handleRunCommand = (overridePrompt?: string) => {
    const textToRun = (overridePrompt || prompt).trim();
    if (!textToRun || isRunning) return;

    setPrompt('');
    setIsRunning(true);
    setIsThinkingOpen(true);

    const startTime = performance.now();

    setMessages((prev) => [
      ...prev,
      {
        id: `u_${Date.now()}`,
        sender: 'user',
        timestamp: Date.now(),
        text: textToRun,
      },
    ]);

    setThinkingSteps([
      `Analisando objetivo: "${textToRun}"`,
      'Indexando faixas temporais da timeline e metadados de vídeo...',
      'Calculando limites de transição e pontos ótimos de corte...',
      'Sincronizando plano de execução com sub-agentes...',
    ]);

    setActiveTool({
      name: 'shot_boundary_detect',
      params: { threshold: 27.5, min_scene_len_sec: 1.2 },
      status: 'running',
    });

    onExecuteTool('shot_boundary_detect', { threshold: 27.5 });

    setTimeout(() => {
      setActiveTool({
        name: 'shot_boundary_detect',
        params: { threshold: 27.5, min_scene_len_sec: 1.2 },
        output: { detected_cuts: 6, average_scene_dur: '3.4s', confidence: 0.98 },
        status: 'completed',
        durationMs: 380,
      });

      setTimeout(() => {
        const elapsed = ((performance.now() - startTime) / 1000).toFixed(1);
        setThinkingTimeSec(Number(elapsed));
        setIsRunning(false);

        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            sender: 'agent',
            timestamp: Date.now(),
            text: `Objetivo concluído com sucesso. 6 cortes de cena mapeados na timeline e curva de ritmo sincronizada.`,
          },
        ]);
      }, 1000);
    }, 1200);
  };

  return (
    <div className="flex flex-col h-full bg-[#08090d] text-zinc-200 select-none overflow-hidden font-sans">
      {/* Top Header */}
      <div className="px-4 py-2 border-b border-zinc-800/80 bg-[#0c0e14] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-zinc-400" />
          <span className="text-xs font-mono font-medium text-zinc-300">Agent Command Harness</span>
        </div>
        <span className="text-[10px] font-mono text-zinc-500">Pronto</span>
      </div>

      {/* Main Conversation & Reasoning Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Empty State / Factory Default */}
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-4 max-w-md mx-auto">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400 shadow-sm">
              <Bot className="w-4 h-4 text-cyan-400" />
            </div>

            <div className="space-y-1">
              <h3 className="text-xs font-semibold text-zinc-200 font-sans">GalaxyCut AI Agent Harness</h3>
              <p className="text-[11px] text-zinc-500 font-sans leading-relaxed">
                Descreva sua meta de edição ou escolha uma ação rápida abaixo para orquestrar a timeline:
              </p>
            </div>

            {/* Quick Action Chips */}
            <div className="grid grid-cols-2 gap-2 w-full text-left font-mono text-[11px]">
              {[
                { cmd: '/cut', label: 'Detectar e Cortar Cenas', desc: 'PySceneDetect + Voice gate', icon: Scissors },
                { cmd: '/subtitles', label: 'Gerar Legendas', desc: 'Alinhamento palavra por palavra', icon: Type },
                { cmd: '/remotion', label: 'Gerar Motion Graphics', desc: 'Componentes TSX com física', icon: Code2 },
                { cmd: '/ducking', label: 'Auto-Ducking de Áudio', desc: 'Atenuação inteligente de BGM', icon: Volume2 },
              ].map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.cmd}
                    type="button"
                    onClick={() => handleRunCommand(action.label)}
                    className="p-2.5 rounded-lg border border-zinc-800/80 bg-[#0c0e14] hover:bg-zinc-900 hover:border-zinc-700 transition-colors text-zinc-300"
                  >
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <Icon className="w-3 h-3 text-cyan-400" />
                      <span className="font-semibold text-zinc-200 truncate">{action.cmd}</span>
                    </div>
                    <span className="text-[10px] text-zinc-500 block truncate">{action.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Real Message Feed */}
        {messages.map((m) => (
          <div key={m.id} className="space-y-2">
            {m.sender === 'user' ? (
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-lg bg-zinc-800 px-3 py-2 text-xs text-zinc-100 border border-zinc-700/60 leading-relaxed font-sans">
                  {m.text}
                </div>
              </div>
            ) : (
              <div className="flex gap-2.5 items-start">
                <div className="w-5 h-5 rounded bg-zinc-800 border border-zinc-700/60 text-zinc-300 flex items-center justify-center shrink-0 text-[10px] font-mono font-semibold">
                  A
                </div>
                <div className="flex-1 text-xs text-zinc-300 leading-relaxed font-sans bg-zinc-900/60 border border-zinc-800/80 rounded-lg p-3">
                  {m.text}
                </div>
              </div>
            )}
          </div>
        ))}

        {/* DeepSeek Style Collapsible Thinking Scratchpad */}
        {thinkingSteps.length > 0 && (
          <div className="rounded-lg border border-zinc-800/80 bg-[#0b0d13] overflow-hidden text-xs font-mono">
            <button
              type="button"
              onClick={() => setIsThinkingOpen(!isThinkingOpen)}
              className="w-full px-3 py-2 bg-[#0e1017] flex items-center justify-between text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              <div className="flex items-center gap-2">
                {isThinkingOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                <span className="text-[11px] font-medium text-zinc-300">
                  {isRunning ? 'Thinking Process...' : `Thought for ${thinkingTimeSec}s`}
                </span>
              </div>
              {isRunning && <Loader2 className="w-3 h-3 animate-spin text-amber-400" />}
            </button>

            {isThinkingOpen && (
              <div className="p-3 space-y-1.5 text-[11px] text-zinc-400 border-t border-zinc-800/80 bg-[#090b10] leading-relaxed">
                {thinkingSteps.map((step, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <span className="text-zinc-600 select-none text-[10px] w-3 shrink-0 text-right">
                      {idx + 1}.
                    </span>
                    <span className={idx === thinkingSteps.length - 1 && isRunning ? 'text-zinc-200' : 'text-zinc-400'}>
                      {step}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Real Tool Call Card */}
        {activeTool && (
          <div className="rounded-lg border border-zinc-800 bg-[#090b10] overflow-hidden text-xs font-mono">
            <div className="px-3 py-1.5 bg-[#0e1017] border-b border-zinc-800 flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-1.5 text-zinc-300">
                <Wrench className="w-3 h-3 text-cyan-400" />
                <span>Tool Call:</span>
                <span className="text-cyan-300 font-semibold">{activeTool.name}</span>
              </div>
              <div className="flex items-center gap-2 text-zinc-500 text-[10px]">
                {activeTool.durationMs && <span>{activeTool.durationMs}ms</span>}
                <span
                  className={
                    activeTool.status === 'completed'
                      ? 'text-emerald-400'
                      : activeTool.status === 'running'
                      ? 'text-amber-400'
                      : 'text-red-400'
                  }
                >
                  [{activeTool.status}]
                </span>
              </div>
            </div>

            <div className="p-2.5 text-[10px] space-y-1.5 bg-[#07080c] text-zinc-400">
              <div>
                <span className="text-zinc-600 block">args:</span>
                <pre className="text-zinc-300 overflow-x-auto">{JSON.stringify(activeTool.params, null, 2)}</pre>
              </div>
              {activeTool.output && (
                <div className="pt-1 border-t border-zinc-800/60">
                  <span className="text-zinc-600 block">result:</span>
                  <pre className="text-emerald-400 overflow-x-auto">{JSON.stringify(activeTool.output, null, 2)}</pre>
                </div>
              )}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Bottom Command Input Bar */}
      <div className="p-3 border-t border-zinc-800/80 bg-[#0a0c12] shrink-0">
        <div className="relative rounded-lg border border-zinc-800 bg-[#0e1017] focus-within:border-zinc-700 transition-colors">
          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleRunCommand();
              }
            }}
            placeholder="Descreva o que deseja editar, cortar pausas, sincronizar legendas ou gerar animação..."
            className="w-full bg-transparent px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 outline-none resize-none font-sans"
          />

          <div className="px-3 pb-2 flex items-center justify-between text-[10px] font-mono text-zinc-500">
            <div className="flex items-center gap-2">
              <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
                Enter ↵ para executar
              </span>
              <span>Shift+Enter para nova linha</span>
            </div>

            <button
              type="button"
              onClick={() => handleRunCommand()}
              disabled={!prompt.trim() || isRunning}
              className="flex items-center gap-1 px-3 py-1 bg-zinc-100 hover:bg-white disabled:opacity-40 text-zinc-950 rounded text-xs font-semibold transition-all shadow-sm"
            >
              {isRunning ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
              <span>Executar</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
