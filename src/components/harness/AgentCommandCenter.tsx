'use client';

import React, { useState, useRef, useEffect } from 'react';
import { INITIAL_BRIEFING_QUESTIONS } from '@/lib/agent/briefingEngine';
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
  CornerDownLeft,
  Sliders,
  Send,
  Loader2,
  Wrench,
  FileCode,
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
  const [thinkingSteps, setThinkingSteps] = useState<string[]>([
    'Analisando parâmetros do briefing inicial e resolução do projeto...',
    'Carregando índice temporal de clipes na timeline.',
    'Aguardando comando ou meta de edição do usuário.',
  ]);
  const [thinkingTimeSec, setThinkingTimeSec] = useState<number>(1.8);
  const [isThinkingOpen, setIsThinkingOpen] = useState(true);
  const [activeTool, setActiveTool] = useState<{
    name: string;
    params: Record<string, any>;
    output?: Record<string, any>;
    status: 'running' | 'completed' | 'failed';
    durationMs?: number;
  } | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({});

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [messages, setMessages] = useState<AgentChatMessage[]>([
    {
      id: 'm_intro',
      sender: 'agent',
      timestamp: Date.now(),
      text: 'GalaxyCut AI Harness pronto para orquestrar sua edição. Selecione as preferências de estilo ou descreva o objetivo no prompt abaixo:',
    },
    ...INITIAL_BRIEFING_QUESTIONS.map((q, idx) => ({
      id: `q_${idx}`,
      sender: 'agent' as const,
      timestamp: Date.now() + idx * 5,
      text: '',
      clarification: q,
    })),
  ]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinkingSteps, activeTool]);

  const handleSelectOption = (qId: string, optId: string) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.clarification?.id === qId) {
          return {
            ...m,
            clarification: {
              ...m.clarification,
              selectedOptionId: optId,
              customAnswer: undefined,
            },
          };
        }
        return m;
      })
    );

    const q = INITIAL_BRIEFING_QUESTIONS.find((item) => item.id === qId);
    const opt = q?.options.find((item) => item.id === optId);
    if (opt) {
      worklogManager.logDecision(qId, `Decisão: ${opt.label}`);
      if (qId === 'brief_format') {
        if (optId === 'opt_shorts_reels') onApplyFormat('9:16');
        if (optId === 'opt_youtube_standard') onApplyFormat('16:9');
        if (optId === 'opt_square_feed') onApplyFormat('1:1');
        if (optId === 'opt_cinema_219') onApplyFormat('21:9');
      }
    }
  };

  const handleCustomAnswer = (qId: string) => {
    const text = customDrafts[qId]?.trim();
    if (!text) return;

    setMessages((prev) =>
      prev.map((m) => {
        if (m.clarification?.id === qId) {
          return {
            ...m,
            clarification: {
              ...m.clarification,
              selectedOptionId: 'custom',
              customAnswer: text,
            },
          };
        }
        return m;
      })
    );

    worklogManager.logDecision(qId, `Resposta customizada: "${text}"`);
    setCustomDrafts((prev) => ({ ...prev, [qId]: '' }));
  };

  const handleRunCommand = () => {
    if (!prompt.trim() || isRunning) return;
    const userPrompt = prompt.trim();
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
        text: userPrompt,
      },
    ]);

    setThinkingSteps([
      `Compreendendo objetivo: "${userPrompt}"`,
      'Executando shot boundary detection para mapear transições...',
      'Calculando curva de retenção e cortes de silêncio...',
      'Gerando plano de composição e sincronização de trilha sonora...',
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
        durationMs: 420,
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
            text: `Análise concluída com sucesso. 6 pontos de corte otimizados aplicados à timeline com curva de ritmo ajustada.`,
          },
        ]);
      }, 1200);
    }, 1400);
  };

  return (
    <div className="flex flex-col h-full bg-[#08090d] text-zinc-200 select-none overflow-hidden font-sans">
      {/* Top Section Header */}
      <div className="px-4 py-2.5 border-b border-zinc-800/80 bg-[#0c0e14] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-zinc-400" />
          <span className="text-xs font-mono font-medium text-zinc-300">Agent Task Runner & Reasoning</span>
        </div>
        <span className="text-[10px] font-mono text-zinc-500">Autonomous Mode</span>
      </div>

      {/* Main Conversation & Scratchpad Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Messages */}
        {messages.map((m) => (
          <div key={m.id} className="space-y-2">
            {m.sender === 'user' ? (
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-lg bg-zinc-800 px-3 py-2 text-xs text-zinc-100 border border-zinc-700/60 leading-relaxed font-sans">
                  {m.text}
                </div>
              </div>
            ) : m.text ? (
              <div className="flex gap-2.5 items-start">
                <div className="w-5 h-5 rounded bg-zinc-800 border border-zinc-700/60 text-zinc-300 flex items-center justify-center shrink-0 text-[10px] font-mono font-semibold">
                  A
                </div>
                <div className="flex-1 text-xs text-zinc-300 leading-relaxed font-sans bg-zinc-900/60 border border-zinc-800/80 rounded-lg p-3">
                  {m.text}
                </div>
              </div>
            ) : null}

            {/* Clarification Briefing Questions */}
            {m.clarification && (
              <div className="ml-7 rounded-lg border border-zinc-800 bg-[#0e1017] p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-zinc-200">{m.clarification.question}</span>
                  {m.clarification.selectedOptionId && (
                    <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                      <Check className="w-3 h-3" /> Definido
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  {m.clarification.options.map((opt) => {
                    const isSelected = m.clarification?.selectedOptionId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectOption(m.clarification!.id, opt.id)}
                        className={`flex flex-col text-left p-2 rounded-md border text-[11px] transition-all ${
                          isSelected
                            ? 'bg-zinc-800 border-zinc-600 text-white font-medium shadow-sm'
                            : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                        }`}
                      >
                        <span className="font-semibold">{opt.label}</span>
                        {opt.description && (
                          <span className="text-[10px] text-zinc-500 mt-0.5 line-clamp-1">
                            {opt.description}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Custom Text Option */}
                {m.clarification.allowCustom && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      placeholder="Ou digite uma instrução específica..."
                      value={customDrafts[m.clarification.id] ?? ''}
                      onChange={(e) =>
                        setCustomDrafts((prev) => ({ ...prev, [m.clarification!.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCustomAnswer(m.clarification!.id);
                      }}
                      className="flex-1 bg-zinc-900 px-2.5 py-1 text-[11px] rounded border border-zinc-800 text-zinc-200 placeholder:text-zinc-600 outline-none focus:border-zinc-700"
                    />
                    <button
                      type="button"
                      onClick={() => handleCustomAnswer(m.clarification!.id)}
                      className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded text-[11px] font-mono border border-zinc-700"
                    >
                      Salvar
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {/* DeepSeek Style Thinking Scratchpad */}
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

        {/* Active Tool Calling Telemetry Card */}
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

      {/* Clean Bottom Command Input Bar */}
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
            placeholder="Descreva o que deseja editar, adicionar legendas, cortar silêncio ou gerar componente..."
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
              onClick={handleRunCommand}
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
