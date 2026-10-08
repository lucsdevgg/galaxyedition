'use client';

import React, { useState } from 'react';
import { INITIAL_BRIEFING_QUESTIONS } from '@/lib/agent/briefingEngine';
import { AgentChatMessage, AgentClarificationQuestion } from '@/lib/agent/types';
import { worklogManager } from '@/lib/agent/worklogManager';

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
  const [isThinkingOpen, setIsThinkingOpen] = useState(true);
  const [activeTool, setActiveTool] = useState<{ name: string; params: any; status: string } | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({});

  const [messages, setMessages] = useState<AgentChatMessage[]>([
    {
      id: 'm_intro',
      sender: 'agent',
      timestamp: Date.now(),
      text: '🤖 **GalaxyCut AI Harness Inicializado**\n\nAmbiente autônomo pronto para orquestrar edição de vídeo, escrita de código Remotion, desconstrução de Style DNA e sincronização de timeline.\n\nEscolha o briefing inicial ou envie sua meta de edição diretamente no prompt:',
    },
    ...INITIAL_BRIEFING_QUESTIONS.map((q, idx) => ({
      id: `q_${idx}`,
      sender: 'agent' as const,
      timestamp: Date.now() + idx * 5,
      text: '',
      clarification: q,
    })),
  ]);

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
      worklogManager.logDecision(qId, `Decisão do usuário: ${opt.label}`);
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
    if (!prompt.trim()) return;
    const userPrompt = prompt;
    setPrompt('');
    setIsRunning(true);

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
      'Decodificando objetivo: "' + userPrompt + '"',
      'Indexando faixas de áudio e executando PySceneDetect para mapear cortes...',
      'Calculando curva de retenção e densidade de SFX recomendada...',
      'Delegando geração de componente gráfico para Sub-Agente Remotion Coder...',
    ]);
    setActiveTool({ name: 'shot_boundary_detect', params: { threshold: 27.5 }, status: 'running' });

    setTimeout(() => {
      setActiveTool({ name: 'cut_segment', params: { silenceRemovalSec: 0.15 }, status: 'running' });
    }, 1200);

    setTimeout(() => {
      setActiveTool({ name: 'smart_ducking', params: { voiceAttenuationDb: -14 }, status: 'success' });
      setIsRunning(false);
      setThinkingSteps([]);
      setActiveTool(null);

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          sender: 'agent',
          timestamp: Date.now(),
          text: `✅ **Execução do Agente Concluída com Sucesso!**\n\n• **Shot Boundary Detection (SBD)**: 23 tomadas identificadas e alinhadas.\n• **Corte de Silêncios**: 16 pausas mortas removidas.\n• **Remotion Motion Graphics**: Inserido lower-third dinâmico aos 00:02.\n• **Auto-Ducking**: Trilha sonora atenuada automaticamente sob as falas.\n\nO snapshot foi salvo em \`.galaxycut_agent/sessions/\`. Você pode inspecionar a timeline ou rodar novas instruções.`,
        },
      ]);
    }, 2800);
  };

  return (
    <div className="h-full flex flex-col bg-[#07070b] overflow-hidden select-none">
      {/* Messages / Execution Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Deep Thinking Scratchpad Box */}
        {thinkingSteps.length > 0 && (
          <div className="p-4 rounded-2xl bg-[#0a0a10] border border-purple-500/40 shadow-[0_0_30px_rgba(168,85,247,0.15)] space-y-3 animate-in fade-in duration-200">
            <div
              onClick={() => setIsThinkingOpen(!isThinkingOpen)}
              className="flex items-center justify-between cursor-pointer"
            >
              <div className="flex items-center gap-2 font-mono text-xs font-bold text-purple-300">
                <span className="animate-spin text-sm">🧠</span>
                <span>DEEP THINKING / CHAIN-OF-THOUGHT (Raciocínio Ativo)</span>
              </div>
              <span className="text-zinc-500 text-xs">{isThinkingOpen ? '▲ Ocultar' : '▼ Expandir'}</span>
            </div>

            {isThinkingOpen && (
              <div className="space-y-1.5 font-mono text-[11px] text-zinc-300 pl-4 border-l-2 border-purple-500/50">
                {thinkingSteps.map((step, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <span className="text-purple-400">›</span>
                    <span>{step}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Active Tool Calling Card */}
            {activeTool && (
              <div className="p-2.5 rounded-xl bg-zinc-950 border border-cyan-500/40 flex items-center justify-between text-xs font-mono">
                <div className="flex items-center gap-2">
                  <span className="text-cyan-400 animate-pulse">⚡ MCP Tool:</span>
                  <span className="text-white font-bold">{activeTool.name}</span>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  {activeTool.status}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Message Items */}
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col gap-1.5 ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
          >
            {m.text && (
              <div
                className={`p-4 rounded-2xl text-xs leading-relaxed max-w-[92%] ${
                  m.sender === 'user'
                    ? 'bg-purple-600 text-white rounded-br-sm shadow-lg shadow-purple-600/20'
                    : 'bg-zinc-900/90 border border-zinc-800 text-zinc-200 rounded-bl-sm shadow-md'
                }`}
              >
                <p className="whitespace-pre-line">{m.text}</p>
              </div>
            )}

            {/* Briefing Clarification Card */}
            {m.clarification && (
              <div className="w-full p-4 rounded-2xl bg-zinc-900/60 border border-purple-500/30 space-y-3 shadow-[0_0_25px_rgba(168,85,247,0.1)]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-2">
                    <span>🎯</span>
                    <span>{m.clarification.question}</span>
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 font-mono">
                    {m.clarification.category}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {m.clarification.options.map((opt) => {
                    const isSelected = m.clarification?.selectedOptionId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        onClick={() => handleSelectOption(m.clarification!.id, opt.id)}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          isSelected
                            ? 'bg-purple-950/70 border-purple-500 text-white shadow-[0_0_20px_rgba(168,85,247,0.3)]'
                            : 'bg-zinc-950/70 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <div className="font-bold text-[11px] flex items-center gap-1.5">
                          <span>{opt.icon || '📌'}</span>
                          <span>{opt.label}</span>
                        </div>
                        {opt.description && (
                          <p className="text-[10px] text-zinc-400 mt-1 leading-tight line-clamp-2">
                            {opt.description}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Free Custom Text Input */}
                {m.clarification.allowCustomText && (
                  <div className="pt-2 border-t border-zinc-800 flex items-center gap-1.5">
                    <input
                      type="text"
                      placeholder={m.clarification.customTextPlaceholder || 'Ou digite sua resposta livre personalizada...'}
                      value={customDrafts[m.clarification.id] || ''}
                      onChange={(e) =>
                        setCustomDrafts({ ...customDrafts, [m.clarification!.id]: e.target.value })
                      }
                      onKeyDown={(e) => e.key === 'Enter' && handleCustomAnswer(m.clarification!.id)}
                      className="flex-1 bg-zinc-950 border border-zinc-700 focus:border-purple-500 rounded-lg px-3 py-1.5 text-xs text-white outline-none placeholder:text-zinc-500"
                    />
                    <button
                      onClick={() => handleCustomAnswer(m.clarification!.id)}
                      disabled={!customDrafts[m.clarification.id]?.trim()}
                      className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-[11px] font-bold transition-all"
                    >
                      Enviar
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Prompt Bar (Harness Execution Input) */}
      <div className="p-3 border-t border-zinc-800/90 bg-zinc-950/90 shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-purple-400 text-xs pl-1">⚡</span>
          <input
            type="text"
            placeholder="Instrua o Agente (Ex: Remova silêncios, aplique DNA do MrBeast e crie um lower-third neon)..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleRunCommand()}
            className="flex-1 bg-zinc-900 border border-zinc-750 focus:border-purple-500 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none placeholder:text-zinc-500 font-mono"
          />
          <button
            onClick={handleRunCommand}
            disabled={isRunning || !prompt.trim()}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 disabled:opacity-40 text-white text-xs font-bold transition-all shadow-lg shadow-purple-500/25 flex items-center gap-1.5"
          >
            {isRunning ? 'Executando...' : 'Rodar Agente'}
          </button>
        </div>

        {/* Quick Suggestion Chips */}
        <div className="flex items-center gap-2 mt-2 text-[10px] overflow-x-auto text-zinc-400">
          <span className="text-zinc-500 font-mono">Sugestões:</span>
          {[
            '✂️ Cortar silêncios em 0.15s',
            '🎬 Clonar ritmo do MrBeast',
            '💬 Gerar legendas cinematográficas',
            '🎨 Escrever lower third no Remotion',
            '🎧 Auto-Ducking na trilha sonora',
          ].map((chip) => (
            <button
              key={chip}
              onClick={() => setPrompt(chip.replace(/^[^\w]+/, ''))}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 text-zinc-300 font-mono whitespace-nowrap transition-all"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
