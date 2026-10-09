'use client';

import React, { useState, useRef, useEffect } from 'react';
import { AgentChatMessage } from '@/lib/agent/types';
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
  Sliders,
  CheckCircle2,
  ArrowRight,
  Zap,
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
    subAgent?: string;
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
      `Indexando intenção de comando: "${textToRun}"`,
      'Analisando histograma de vídeo e limites de cena com PySceneDetect...',
      'Calculando curva de atenuação de áudio (Auto-Ducking LUFS)...',
      'Gerando instruções JSON-RPC para o motor de timeline...',
    ]);

    setActiveTool({
      name: 'shot_boundary_detect',
      subAgent: 'Vision Reviewer Sub-Agent',
      params: { threshold: 27.5, min_scene_len_sec: 1.2 },
      status: 'running',
    });

    onExecuteTool('shot_boundary_detect', { threshold: 27.5 });

    setTimeout(() => {
      setActiveTool({
        name: 'shot_boundary_detect',
        subAgent: 'Vision Reviewer Sub-Agent',
        params: { threshold: 27.5, min_scene_len_sec: 1.2 },
        output: { detected_cuts: 6, average_scene_dur: '3.4s', confidence: 0.98 },
        status: 'completed',
        durationMs: 340,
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
            text: `Operação executada. 6 cortes de cena mapeados na timeline e curva de áudio balanceada com sucesso.`,
          },
        ]);
      }, 900);
    }, 1100);
  };

  const quickActions = [
    { cmd: '/cut', title: 'Corte Automático de Cenas', desc: 'PySceneDetect + Voice Gate', icon: Scissors },
    { cmd: '/subtitles', title: 'Gerar Legendas Sincronizadas', desc: 'Alinhamento palavra por palavra', icon: Type },
    { cmd: '/remotion', title: 'Motion Graphics TSX', desc: 'Animações dinâmicas com física', icon: Code2 },
    { cmd: '/ducking', title: 'Auto-Ducking de Áudio', desc: 'Atenuação inteligente de BGM', icon: Volume2 },
  ];

  return (
    <div className="flex flex-col h-full bg-[#08090d] text-zinc-200 select-none overflow-hidden font-sans">
      {/* Top Header Bar */}
      <div className="px-3.5 py-2 border-b border-hairline bg-[#0c0e14] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-xs font-mono font-medium text-zinc-200">Agent Harness Runner</span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-500">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/80" />
          <span>Diretor Autônomo Ativo</span>
        </div>
      </div>

      {/* Main Conversation & Scratchpad Feed */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 timeline-scroll">
        {/* Empty State / Factory Default */}
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-4 max-w-lg mx-auto">
            <div className="w-10 h-10 rounded-xl bg-[#12151e] border border-hairline flex items-center justify-center text-zinc-300 shadow-inner">
              <Bot className="w-5 h-5 text-cyan-400" />
            </div>

            <div className="space-y-1">
              <h3 className="text-xs font-semibold text-zinc-100 font-sans tracking-tight">
                GalaxyCut AI Agent Workstation
              </h3>
              <p className="text-[11px] text-zinc-400 font-sans leading-relaxed max-w-sm">
                Envie instruções em linguagem natural ou execute comandos de barra para orquestrar a timeline programática:
              </p>
            </div>

            {/* Quick Action Bento Grid */}
            <div className="grid grid-cols-2 gap-2 w-full text-left font-mono text-[11px] pt-1">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.cmd}
                    type="button"
                    onClick={() => handleRunCommand(action.title)}
                    className="p-3 rounded-lg border border-hairline bg-[#0c0e14] hover:bg-[#12151e] hover:border-zinc-700/80 transition-all text-zinc-300 btn-tactile group text-left"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5 text-cyan-400 group-hover:scale-105 transition-transform" />
                        <span className="font-semibold text-zinc-100">{action.cmd}</span>
                      </div>
                      <ArrowRight className="w-3 h-3 text-zinc-600 group-hover:text-cyan-400 group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <span className="text-[11px] font-sans font-medium text-zinc-300 block leading-tight">
                      {action.title}
                    </span>
                    <span className="text-[9px] font-sans text-zinc-500 block truncate mt-0.5">
                      {action.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Message Feed */}
        {messages.map((m) => (
          <div key={m.id} className="space-y-2">
            {m.sender === 'user' ? (
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-lg bg-[#1a1e2b] px-3.5 py-2.5 text-xs text-zinc-100 border border-zinc-700/60 leading-relaxed font-sans shadow-sm">
                  {m.text}
                </div>
              </div>
            ) : (
              <div className="flex gap-2.5 items-start">
                <div className="w-6 h-6 rounded bg-[#12151e] border border-hairline text-cyan-300 flex items-center justify-center shrink-0 text-[10px] font-mono font-bold shadow-inner">
                  GC
                </div>
                <div className="flex-1 text-xs text-zinc-200 leading-relaxed font-sans bg-[#0c0e14] border border-hairline rounded-lg p-3">
                  {m.text}
                </div>
              </div>
            )}
          </div>
        ))}

        {/* Deep Thinking Reasoning Scratchpad */}
        {thinkingSteps.length > 0 && (
          <div className="rounded-lg border border-hairline bg-[#0a0c12] overflow-hidden text-xs font-mono shadow-sm">
            <button
              type="button"
              onClick={() => setIsThinkingOpen(!isThinkingOpen)}
              className="w-full px-3 py-2 bg-[#0e1017] flex items-center justify-between text-zinc-300 hover:text-white transition-colors"
            >
              <div className="flex items-center gap-2">
                {isThinkingOpen ? <ChevronDown className="w-3.5 h-3.5 text-cyan-400" /> : <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />}
                <span className="text-[11px] font-medium text-zinc-200">
                  {isRunning ? 'Raciocinando e planeando passos...' : `Pensamento concluído em ${thinkingTimeSec}s`}
                </span>
              </div>
              {isRunning ? (
                <div className="flex items-center gap-1.5 text-amber-400 text-[10px]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Calculando</span>
                </div>
              ) : (
                <span className="text-emerald-400 text-[10px] flex items-center gap-1">
                  <Check className="w-3 h-3" /> Concluído
                </span>
              )}
            </button>

            {isThinkingOpen && (
              <div className="p-3 space-y-1.5 text-[11px] text-zinc-400 border-t border-hairline bg-[#07080b] leading-relaxed">
                {thinkingSteps.map((step, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <span className="text-zinc-600 select-none text-[10px] w-3 shrink-0 text-right font-mono">
                      {idx + 1}.
                    </span>
                    <span className={idx === thinkingSteps.length - 1 && isRunning ? 'text-zinc-200 font-medium' : 'text-zinc-400'}>
                      {step}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tool Call Telemetry Card */}
        {activeTool && (
          <div className="rounded-lg border border-hairline bg-[#090b10] overflow-hidden text-xs font-mono shadow-sm">
            <div className="px-3 py-1.5 bg-[#0e1017] border-b border-hairline flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-1.5 text-zinc-200">
                <Wrench className="w-3 h-3 text-cyan-400" />
                <span className="text-zinc-400">Ferramenta:</span>
                <span className="text-cyan-300 font-semibold">{activeTool.name}</span>
              </div>
              <div className="flex items-center gap-2 text-zinc-500 text-[10px]">
                {activeTool.durationMs && <span>{activeTool.durationMs}ms</span>}
                <span
                  className={
                    activeTool.status === 'completed'
                      ? 'text-emerald-400 font-medium'
                      : activeTool.status === 'running'
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }
                >
                  [{activeTool.status}]
                </span>
              </div>
            </div>

            <div className="p-3 text-[10px] space-y-2 bg-[#07080c] text-zinc-300">
              {activeTool.subAgent && (
                <div className="text-[10px] text-cyan-400/90 pb-1 border-b border-hairline flex items-center gap-1">
                  <Zap className="w-3 h-3" />
                  <span>Delegado para: <strong>{activeTool.subAgent}</strong></span>
                </div>
              )}
              <div>
                <span className="text-zinc-500 block text-[9px] uppercase tracking-wider mb-0.5">Parâmetros de Entrada:</span>
                <pre className="text-zinc-300 bg-[#0b0d13] p-2 rounded border border-hairline overflow-x-auto">
                  {JSON.stringify(activeTool.params, null, 2)}
                </pre>
              </div>
              {activeTool.output && (
                <div className="pt-1">
                  <span className="text-zinc-500 block text-[9px] uppercase tracking-wider mb-0.5">Resultado da Execução:</span>
                  <pre className="text-emerald-400 bg-[#0b0d13] p-2 rounded border border-hairline overflow-x-auto">
                    {JSON.stringify(activeTool.output, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Bottom Command Input Bar */}
      <div className="p-3 border-t border-hairline bg-[#0a0c12] shrink-0">
        <div className="rounded-lg border border-hairline bg-[#0e1017] focus-within:border-zinc-600 transition-colors shadow-inner overflow-hidden">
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
            placeholder="Descreva o que editar, cortar pausas, sincronizar legendas ou digite um comando..."
            className="w-full bg-transparent px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none resize-none font-sans"
          />

          <div className="px-3 pb-2 flex items-center justify-between text-[10px] font-mono text-zinc-500 border-t border-hairline/40 pt-1.5">
            <div className="flex items-center gap-2">
              <span className="px-1.5 py-0.5 rounded bg-[#12151e] border border-hairline text-zinc-400">
                Enter ↵ executar
              </span>
              <span>Shift+Enter quebra linha</span>
            </div>

            <button
              type="button"
              onClick={() => handleRunCommand()}
              disabled={!prompt.trim() || isRunning}
              className="flex items-center gap-1.5 px-3 py-1 bg-zinc-100 hover:bg-white disabled:opacity-40 text-zinc-950 rounded text-xs font-semibold transition-all shadow-sm btn-tactile"
            >
              {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>Executar</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
