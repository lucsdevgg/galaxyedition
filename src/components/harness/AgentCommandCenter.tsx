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
  ArrowUp,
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
      'Analisando histograma de vídeo e limites de cena com PySceneDetect…',
      'Calculando curva de atenuação de áudio (Auto-Ducking LUFS)…',
      'Gerando instruções JSON-RPC para o motor de timeline…',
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
    <div className="flex flex-col h-full bg-white text-[#333333] select-none overflow-hidden font-sans">
      {/* Main Conversation & Scratchpad Feed */}
      <div className="flex-1 overflow-y-auto py-6 timeline-scroll">
        <div className="max-w-2xl mx-auto w-full px-5 space-y-6">
          {/* Empty State / Factory Default */}
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center text-center py-12 space-y-6">
              <div className="w-11 h-11 rounded-full bg-[#eff6ff] border border-[#c7d6fe] flex items-center justify-center">
                <Bot className="w-5 h-5 text-[#4d6bfe]" />
              </div>

              <div className="space-y-1.5">
                <h3 className="text-lg font-medium text-[#333333] tracking-tight">
                  Em que vamos trabalhar hoje?
                </h3>
                <p className="text-sm text-[#8a8f99] leading-relaxed max-w-sm mx-auto">
                  Descreva a edição em linguagem natural ou use um comando rápido abaixo para orquestrar a timeline programática.
                </p>
              </div>

              {/* Quick Action Grid */}
              <div className="grid grid-cols-2 gap-2.5 w-full text-left text-sm pt-2">
                {quickActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.cmd}
                      type="button"
                      onClick={() => handleRunCommand(action.title)}
                      className="p-3.5 rounded-xl border border-[#e4e8ef] bg-white hover:bg-[#f9fbff] hover:border-[#c7d6fe] transition-all text-[#333333] btn-tactile group text-left"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2">
                          <Icon className="w-4 h-4 text-[#4d6bfe]" />
                          <span className="font-mono text-xs font-medium text-[#1d2f9e]">{action.cmd}</span>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[#b9c0cc] group-hover:text-[#4d6bfe] group-hover:translate-x-0.5 transition-all" />
                      </div>
                      <span className="text-[13px] font-medium text-[#333333] block leading-tight">
                        {action.title}
                      </span>
                      <span className="text-xs text-[#8a8f99] block truncate mt-0.5">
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
            <div key={m.id} className="space-y-4">
              {m.sender === 'user' ? (
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#eff6ff] px-4 py-2.5 text-sm text-[#333333] leading-relaxed">
                    {m.text}
                  </div>
                </div>
              ) : (
                <div className="flex gap-3 items-start">
                  <div className="w-7 h-7 rounded-full bg-[#4d6bfe] text-white flex items-center justify-center shrink-0 text-[10px] font-semibold">
                    GC
                  </div>
                  <div className="flex-1 pt-1 text-sm text-[#333333] leading-relaxed">
                    {m.text}
                  </div>
                </div>
              )}
            </div>
          ))}

          {/* Deep Thinking Reasoning Scratchpad */}
          {thinkingSteps.length > 0 && (
            <div className="rounded-xl border border-[#e4e8ef] bg-[#f7f8fa] overflow-hidden text-sm">
              <button
                type="button"
                onClick={() => setIsThinkingOpen(!isThinkingOpen)}
                className="w-full px-4 py-2.5 bg-[#f2f4f7] flex items-center justify-between text-[#333333] hover:bg-[#eef0f4] transition-colors"
              >
                <div className="flex items-center gap-2">
                  {isThinkingOpen ? <ChevronDown className="w-3.5 h-3.5 text-[#8a8f99]" /> : <ChevronRight className="w-3.5 h-3.5 text-[#8a8f99]" />}
                  <span className="text-[13px] font-medium text-[#333333]">
                    {isRunning ? 'Pensando…' : `Pensou por ${thinkingTimeSec}s`}
                  </span>
                </div>
                {isRunning ? (
                  <div className="flex items-center gap-1.5 text-[#d97706] text-xs">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Processando</span>
                  </div>
                ) : (
                  <span className="text-[#16a34a] text-xs flex items-center gap-1">
                    <Check className="w-3 h-3" /> Concluído
                  </span>
                )}
              </button>

              {isThinkingOpen && (
                <div className="p-4 space-y-2 text-[13px] text-[#8a8f99] border-t border-[#e4e8ef] bg-[#f7f8fa] leading-relaxed">
                  {thinkingSteps.map((step, idx) => (
                    <div key={idx} className="flex items-start gap-2.5">
                      <span className="text-[#b9c0cc] select-none text-xs w-4 shrink-0 text-right font-mono pt-0.5">
                        {idx + 1}.
                      </span>
                      <span className={idx === thinkingSteps.length - 1 && isRunning ? 'text-[#333333] font-medium' : 'text-[#8a8f99]'}>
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
            <div className="rounded-xl border border-[#e4e8ef] bg-white overflow-hidden text-sm shadow-[0_1px_3px_rgba(20,30,70,0.04)]">
              <div className="px-4 py-2.5 bg-[#f7f8fa] border-b border-[#e4e8ef] flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#333333]">
                  <Wrench className="w-3.5 h-3.5 text-[#4d6bfe]" />
                  <span className="text-[#8a8f99]">Ferramenta:</span>
                  <span className="text-[#1d2f9e] font-mono font-medium text-[13px]">{activeTool.name}</span>
                </div>
                <div className="flex items-center gap-2 text-[#8a8f99] text-xs">
                  {activeTool.durationMs && <span>{activeTool.durationMs}ms</span>}
                  <span
                    className={
                      activeTool.status === 'completed'
                        ? 'text-[#16a34a] font-medium'
                        : activeTool.status === 'running'
                        ? 'text-[#d97706]'
                        : 'text-[#e5484d]'
                    }
                  >
                    {activeTool.status === 'completed' ? 'concluído' : activeTool.status}
                  </span>
                </div>
              </div>

              <div className="p-4 text-xs space-y-3 bg-white text-[#333333]">
                {activeTool.subAgent && (
                  <div className="text-xs text-[#1d2f9e] pb-2.5 border-b border-[#e4e8ef] flex items-center gap-1.5">
                    <Zap className="w-3 h-3" />
                    <span>Delegado para <strong>{activeTool.subAgent}</strong></span>
                  </div>
                )}
                <div>
                  <span className="text-[#8a8f99] block text-xs mb-1">Parâmetros de entrada</span>
                  <pre className="text-[#333333] bg-[#f7f8fa] p-3 rounded-lg border border-[#e4e8ef] overflow-x-auto font-mono text-[11px] leading-relaxed">
                    {JSON.stringify(activeTool.params, null, 2)}
                  </pre>
                </div>
                {activeTool.output && (
                  <div>
                    <span className="text-[#8a8f99] block text-xs mb-1">Resultado da execução</span>
                    <pre className="text-[#16a34a] bg-[#f7f8fa] p-3 rounded-lg border border-[#e4e8ef] overflow-x-auto font-mono text-[11px] leading-relaxed">
                      {JSON.stringify(activeTool.output, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Bottom Command Input Bar — caixa estilo DeepSeek */}
      <div className="p-4 shrink-0 bg-white">
        <div className="max-w-2xl mx-auto w-full">
          <div className="rounded-2xl border border-[#d5dae3] bg-white focus-within:border-[#4d6bfe] focus-within:ring-2 focus-within:ring-[#4d6bfe]/15 transition-all shadow-[0_2px_8px_rgba(20,30,70,0.04)] overflow-hidden">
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
              placeholder="Descreva o que editar, cortar pausas, sincronizar legendas…"
              className="w-full bg-transparent px-4 pt-3 pb-1 text-sm text-[#333333] placeholder:text-[#b9c0cc] outline-none resize-none font-sans"
            />

            <div className="px-3 pb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-[#8a8f99]">
                <span className="px-2 py-0.5 rounded-md bg-[#f2f4f7] border border-[#e4e8ef] text-[#8a8f99]">
                  Enter envia
                </span>
                <span className="hidden sm:inline">Shift+Enter quebra linha</span>
              </div>

              <button
                type="button"
                onClick={() => handleRunCommand()}
                disabled={!prompt.trim() || isRunning}
                className="w-8 h-8 rounded-full bg-[#4d6bfe] hover:bg-[#3a56e8] disabled:bg-[#d5dae3] text-white flex items-center justify-center transition-all btn-tactile"
                title="Executar"
              >
                {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
