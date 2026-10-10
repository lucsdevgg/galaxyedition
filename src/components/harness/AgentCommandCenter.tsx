'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { AgentChatMessage, AgentClarificationQuestion } from '@/lib/agent/types';
import { AgentRuntime, AgentRuntimeEvents } from '@/lib/agent/agentRuntime';
import { ToolExecutionContext } from '@/lib/agent/toolExecutor';
import { SLASH_COMMANDS, filterSlashCommands, SlashCommand } from '@/lib/agent/slashCommands';
import { skillsListingForChat } from '@/lib/agent/skills';
import {
  ChevronRight,
  ChevronDown,
  Send,
  Loader2,
  Wrench,
  Bot,
  Scissors,
  Type,
  Code2,
  Volume2,
  Check,
  Square,
  ArrowUp,
  Zap,
  Command,
  HelpCircle,
} from 'lucide-react';

/* ------------------------------------------------------------------ */

interface AgentCommandCenterProps {
  /** Contexto real de ferramentas fornecido pelo workspace. */
  toolContext: Omit<ToolExecutionContext, 'runSubAgent'>;
  project: {
    projectName?: string;
    aspectRatio?: string;
    fps?: number;
    environmentNote?: string;
  };
  onStatusChange?: (status: 'idle' | 'thinking' | 'executing') => void;
}

interface ActiveToolCard {
  key: string;
  name: string;
  params: Record<string, any>;
  status: 'running' | 'success' | 'failed';
  result?: string;
  durationMs?: number;
}

interface SubagentCard {
  key: string;
  role: string;
  task: string;
  status: 'running' | 'done' | 'failed';
  result?: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  edição: 'Edição',
  animação: 'Animação',
  áudio: 'Áudio',
  sessão: 'Sessão',
  ajuda: 'Ajuda',
};

export function AgentCommandCenter({ toolContext, project, onStatusChange }: AgentCommandCenterProps) {
  const [prompt, setPrompt] = useState('');
  const [thinkingSteps, setThinkingSteps] = useState<string[]>([]);
  const [thinkingTimeSec, setThinkingTimeSec] = useState(0);
  const [isThinkingOpen, setIsThinkingOpen] = useState(true);
  const [toolCards, setToolCards] = useState<ActiveToolCard[]>([]);
  const [subagentCards, setSubagentCards] = useState<SubagentCard[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [clarification, setClarification] = useState<AgentClarificationQuestion | null>(null);
  const [clarificationAnswer, setClarificationAnswer] = useState('');

  // paleta de comandos /
  const [slashIndex, setSlashIndex] = useState(0);

  const runtimeRef = useRef<AgentRuntime | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const slashQuery = prompt.startsWith('/') ? prompt : '';
  const slashMatches = useMemo(() => filterSlashCommands(slashQuery), [slashQuery]);
  const showSlashPalette = slashQuery !== '' && slashMatches.length > 0 && !isRunning;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinkingSteps, toolCards, subagentCards]);

  useEffect(() => {
    if (!showSlashPalette) setSlashIndex(0);
  }, [showSlashPalette]);

  /* ---------------- runtime ---------------- */

  const ensureRuntime = (): AgentRuntime => {
    if (runtimeRef.current) return runtimeRef.current;

    // intercepta askClarification para renderizar o card de pergunta no chat
    const localCtx: ToolExecutionContext = {
      ...toolContext,
      askClarification: (q) => {
        setClarification({
          id: `q_${Date.now()}`,
          question: q.question,
          category: 'custom',
          options: q.options.map((o, i) => ({
            id: `opt_${i}`,
            label: o.label,
            dataPayload: { value: o.value },
          })),
          allowCustomText: q.allowCustom,
          customTextPlaceholder: 'Resposta personalizada…',
        });
      },
    };

    const events: AgentRuntimeEvents = {
      onThinkingStep: (step) => setThinkingSteps((prev) => [...prev, step]),
      onToolStart: ({ name, params }) => {
        onStatusChange?.('executing');
        setToolCards((prev) => [
          ...prev,
          { key: `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name, params, status: 'running' },
        ]);
      },
      onToolEnd: ({ name, params, ok, result, durationMs }) => {
        setToolCards((prev) => {
          const idx = [...prev].reverse().findIndex((c) => c.name === name && c.status === 'running');
          if (idx < 0) return prev;
          const realIdx = prev.length - 1 - idx;
          const next = [...prev];
          next[realIdx] = { ...next[realIdx], status: ok ? 'success' : 'failed', result, durationMs };
          return next;
        });
      },
      onSubagentStart: (role, task) => {
        onStatusChange?.('executing');
        setSubagentCards((prev) => [
          ...prev,
          { key: `s_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, role, task, status: 'running' },
        ]);
      },
      onSubagentEnd: (role, result) => {
        setSubagentCards((prev) => {
          const idx = [...prev].reverse().findIndex((c) => c.role === role && c.status === 'running');
          if (idx < 0) return prev;
          const realIdx = prev.length - 1 - idx;
          const next = [...prev];
          next[realIdx] = { ...next[realIdx], status: 'done', result };
          return next;
        });
      },
      onFinalMessage: (text) => {
        setMessages((prev) => [
          ...prev,
          { id: `a_${Date.now()}`, sender: 'agent', timestamp: Date.now(), text },
        ]);
        finishTurn();
      },
      onError: (message) => {
        setMessages((prev) => [
          ...prev,
          { id: `e_${Date.now()}`, sender: 'agent', timestamp: Date.now(), text: `**Erro:** ${message}` },
        ]);
        finishTurn();
      },
    };

    runtimeRef.current = new AgentRuntime(localCtx, events, project);
    return runtimeRef.current;
  };

  const finishTurn = () => {
    setThinkingTimeSec((t) => t || 0.1);
    setIsRunning(false);
    onStatusChange?.('idle');
    // cards de ferramenta/sub-agente PERMANECEM visíveis como trilha do que rodou
    // (limpos somente no início do próximo turno, em startTurn)
  };

  const startTurn = () => {
    setThinkingSteps([]);
    setThinkingTimeSec(0);
    setToolCards([]);
    setSubagentCards([]);
    setIsThinkingOpen(true);
    setIsRunning(true);
    onStatusChange?.('thinking');
  };

  /* ---------------- execução ---------------- */

  const runPrompt = async (rawText: string) => {
    const textToRun = rawText.trim();
    if (!textToRun || isRunning) return;

    setPrompt('');
    setClarification(null);

    // comandos locais
    if (textToRun === '/skills') {
      setMessages((prev) => [
        ...prev,
        { id: `u_${Date.now()}`, sender: 'user', timestamp: Date.now(), text: textToRun },
        { id: `a_${Date.now()}`, sender: 'agent', timestamp: Date.now(), text: skillsListingForChat() },
      ]);
      return;
    }
    if (textToRun === '/help') {
      setMessages((prev) => [
        ...prev,
        { id: `u_${Date.now()}`, sender: 'user', timestamp: Date.now(), text: textToRun },
        {
          id: `a_${Date.now()}`,
          sender: 'agent',
          timestamp: Date.now(),
          text: HELP_TEXT,
        },
      ]);
      return;
    }

    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, sender: 'user', timestamp: Date.now(), text: textToRun },
    ]);

    startTurn();
    const t0 = performance.now();

    const runtime = ensureRuntime();
    await runtime.run(textToRun, messages);

    const elapsed = (performance.now() - t0) / 1000;
    setThinkingTimeSec(Number(elapsed.toFixed(1)));
  };

  const handleSlashSelect = (cmd: SlashCommand) => {
    if (cmd.action === 'list_skills') {
      setPrompt('');
      runPrompt('/skills');
      return;
    }
    if (cmd.action === 'clear_chat') {
      setMessages([]);
      return;
    }
    setPrompt(cmd.insert || `${cmd.cmd} `);
    inputRef.current?.focus();
  };

  const handleClarificationAnswer = (answer: string) => {
    setClarification(null);
    setClarificationAnswer('');
    runPrompt(answer);
  };

  /* ---------------- render ---------------- */

  return (
    <div className="flex flex-col h-full bg-[var(--s0)] text-[var(--t1)] select-none overflow-hidden font-sans">
      {/* Feed */}
      <div className="flex-1 overflow-y-auto py-6 timeline-scroll select-text cursor-text">
        <div className="max-w-2xl mx-auto w-full px-5 space-y-6">
          {messages.length === 0 && toolCards.length === 0 && (
            <EmptyState onQuickAction={(cmd) => runPrompt(cmd)} />
          )}

          {messages.map((m) => (
            <div key={m.id}>
              {m.sender === 'user' ? (
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[var(--acc-soft)] px-4 py-2.5 text-sm text-[var(--t1)] leading-relaxed whitespace-pre-wrap">
                    {m.text}
                  </div>
                </div>
              ) : (
                <div className="flex gap-3 items-start">
                  <div className="w-7 h-7 rounded-full bg-[#4d6bfe] text-white flex items-center justify-center shrink-0 text-[10px] font-semibold">
                    GC
                  </div>
                  <div className="flex-1 pt-1 text-sm text-[var(--t1)] leading-relaxed whitespace-pre-wrap">
                    {renderMarkdownLite(m.text)}
                  </div>
                </div>
              )}
            </div>
          ))}

          {/* Card de raciocínio */}
          {thinkingSteps.length > 0 && (
            <ThinkingCard
              steps={thinkingSteps}
              isOpen={isThinkingOpen}
              onToggle={() => setIsThinkingOpen(!isThinkingOpen)}
              isRunning={isRunning}
              seconds={thinkingTimeSec}
            />
          )}

          {/* Cards de sub-agente */}
          {subagentCards.map((s) => (
            <SubagentCardView key={s.key} card={s} />
          ))}

          {/* Cards de ferramenta */}
          {toolCards.map((t) => (
            <ToolCardView key={t.key} card={t} />
          ))}

          {/* Pergunta de clarificação */}
          {clarification && (
            <ClarificationCard
              question={clarification}
              answerDraft={clarificationAnswer}
              onAnswerDraft={setClarificationAnswer}
              onAnswer={handleClarificationAnswer}
            />
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input + paleta de comandos */}
      <div className="p-4 shrink-0 bg-[var(--s0)]">
        <div className="max-w-2xl mx-auto w-full relative">
          {showSlashPalette && (
            <SlashPalette
              commands={slashMatches}
              activeIndex={slashIndex}
              onSelect={handleSlashSelect}
              onActiveChange={setSlashIndex}
            />
          )}

          <div className="rounded-2xl border border-[var(--b2)] bg-[var(--s0)] focus-within:border-[#4d6bfe] focus-within:ring-2 focus-within:ring-[#4d6bfe]/15 transition-all shadow-[0_2px_8px_rgba(20,30,70,0.04)] overflow-hidden">
            <textarea
              ref={inputRef}
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (showSlashPalette) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSlashIndex((i) => Math.min(i + 1, slashMatches.length - 1));
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSlashIndex((i) => Math.max(i - 1, 0));
                    return;
                  }
                  if (e.key === 'Tab' || (e.key === 'Enter' && slashMatches.length === 1)) {
                    e.preventDefault();
                    handleSlashSelect(slashMatches[slashIndex] || slashMatches[0]);
                    return;
                  }
                  if (e.key === 'Escape') {
                    setPrompt('');
                    return;
                  }
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (showSlashPalette) {
                    handleSlashSelect(slashMatches[slashIndex] || slashMatches[0]);
                  } else {
                    runPrompt(prompt);
                  }
                }
              }}
              placeholder="Descreva a edição, ou digite / para ver os comandos…"
              className="w-full bg-transparent px-4 pt-3 pb-1 text-sm text-[var(--t1)] placeholder:text-[var(--t3)] outline-none resize-none font-sans"
            />

            <div className="px-3 pb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-[var(--t2)]">
                <span className="px-2 py-0.5 rounded-md bg-[var(--s2)] border border-[var(--b1)] text-[var(--t2)] flex items-center gap-1">
                  <Command className="w-3 h-3" /> comandos
                </span>
                <span className="hidden sm:inline">Shift+Enter quebra linha</span>
              </div>

              {isRunning ? (
                <button
                  type="button"
                  onClick={() => runtimeRef.current?.abort()}
                  className="w-8 h-8 rounded-full bg-[var(--err)] hover:opacity-90 text-white flex items-center justify-center transition-all btn-tactile"
                  title="Parar execução"
                >
                  <Square className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => runPrompt(prompt)}
                  disabled={!prompt.trim()}
                  className="w-8 h-8 rounded-full bg-[#4d6bfe] hover:bg-[var(--gc-blue-hover)] disabled:bg-[var(--b2)] text-white flex items-center justify-center transition-all btn-tactile"
                  title="Executar"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Subcomponentes                                                      */
/* ------------------------------------------------------------------ */

function EmptyState({ onQuickAction }: { onQuickAction: (cmd: string) => void }) {
  const quickActions = [
    { cmd: '/silence', title: 'Remover silêncios', desc: 'Corta pausas mortas da fala', icon: Scissors },
    { cmd: '/subtitles', title: 'Legendas sincronizadas', desc: 'Palavra por palavra, estilo viral', icon: Type },
    { cmd: '/remotion', title: 'Motion graphic TSX', desc: 'Animação gerada por código', icon: Code2 },
    { cmd: '/ducking', title: 'Auto-ducking', desc: 'Música baixa sob a fala', icon: Volume2 },
  ];

  return (
    <div className="flex flex-col items-center justify-center text-center py-12 space-y-6">
      <div className="w-11 h-11 rounded-full bg-[var(--acc-soft)] border border-[var(--acc-border)] flex items-center justify-center">
        <Bot className="w-5 h-5 text-[#4d6bfe]" />
      </div>

      <div className="space-y-1.5">
        <h3 className="text-lg font-medium text-[var(--t1)] tracking-tight">
          Em que vamos trabalhar hoje?
        </h3>
        <p className="text-sm text-[var(--t2)] leading-relaxed max-w-sm mx-auto">
          Descreva a edição em linguagem natural ou use um comando. Digite <span className="font-mono text-[var(--acc-text)]">/</span> no campo abaixo para ver todos os comandos.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5 w-full text-left text-sm pt-2">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.cmd}
              type="button"
              onClick={() => onQuickAction(action.cmd)}
              className="p-3.5 rounded-xl border border-[var(--b1)] bg-[var(--s0)] hover:bg-[var(--s1)] hover:border-[var(--acc-border)] transition-all text-[var(--t1)] btn-tactile group text-left"
            >
              <div className="flex items-center gap-2 mb-1">
                <Icon className="w-4 h-4 text-[#4d6bfe]" />
                <span className="font-mono text-xs font-medium text-[var(--acc-text)]">{action.cmd}</span>
              </div>
              <span className="text-[13px] font-medium text-[var(--t1)] block leading-tight">
                {action.title}
              </span>
              <span className="text-xs text-[var(--t2)] block truncate mt-0.5">
                {action.desc}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ThinkingCard({
  steps,
  isOpen,
  onToggle,
  isRunning,
  seconds,
}: {
  steps: string[];
  isOpen: boolean;
  onToggle: () => void;
  isRunning: boolean;
  seconds: number;
}) {
  return (
    <div className="rounded-xl border border-[var(--b1)] bg-[var(--s2)] overflow-hidden text-sm">
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-4 py-2.5 bg-[var(--s2)] flex items-center justify-between text-[var(--t1)] hover:bg-[var(--s2)] transition-colors"
      >
        <div className="flex items-center gap-2">
          {isOpen ? <ChevronDown className="w-3.5 h-3.5 text-[var(--t2)]" /> : <ChevronRight className="w-3.5 h-3.5 text-[var(--t2)]" />}
          <span className="text-[13px] font-medium text-[var(--t1)]">
            {isRunning ? 'Pensando…' : `Processou por ${seconds}s`}
          </span>
        </div>
        {isRunning ? (
          <div className="flex items-center gap-1.5 text-[var(--warn)] text-xs">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>Executando</span>
          </div>
        ) : (
          <span className="text-[var(--ok)] text-xs flex items-center gap-1">
            <Check className="w-3 h-3" /> Concluído
          </span>
        )}
      </button>

      {isOpen && (
        <div className="p-4 space-y-2 text-[13px] text-[var(--t2)] border-t border-[var(--b1)] bg-[var(--s2)] leading-relaxed">
          {steps.slice(-8).map((step, idx) => (
            <div key={idx} className="flex items-start gap-2.5">
              <span className="text-[var(--t3)] select-none text-xs w-4 shrink-0 text-right font-mono pt-0.5">
                {idx + 1}.
              </span>
              <span className={idx === Math.min(steps.length, 8) - 1 && isRunning ? 'text-[var(--t1)] font-medium' : 'text-[var(--t2)]'}>
                {step}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ToolCardView({ card }: { card: ActiveToolCard }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="rounded-xl border border-[var(--b1)] bg-[var(--s0)] overflow-hidden text-sm shadow-[0_1px_3px_rgba(20,30,70,0.04)]">
      <div className="px-4 py-2.5 bg-[var(--s2)] border-b border-[var(--b1)] flex items-center justify-between">
        <div className="flex items-center gap-2 text-[var(--t1)] min-w-0">
          <Wrench className="w-3.5 h-3.5 text-[#4d6bfe] shrink-0" />
          <span className="font-mono font-medium text-[13px] text-[var(--acc-text)] truncate">{card.name}</span>
        </div>
        <div className="flex items-center gap-2 text-[var(--t2)] text-xs shrink-0">
          {card.durationMs !== undefined && <span>{card.durationMs}ms</span>}
          <span
            className={
              card.status === 'success'
                ? 'text-[var(--ok)] font-medium'
                : card.status === 'running'
                ? 'text-[var(--warn)]'
                : 'text-[var(--err)]'
            }
          >
            {card.status === 'success' ? 'concluído' : card.status === 'running' ? 'executando…' : 'falhou'}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="w-full text-left px-4 py-2 text-xs text-[var(--t2)] hover:bg-[var(--s1)] transition-colors flex items-center justify-between"
      >
        <span className="font-mono truncate">{JSON.stringify(card.params).slice(0, 120)}</span>
        <span className="text-[var(--t3)] ml-2 shrink-0">{expanded ? 'ocultar' : 'detalhes'}</span>
      </button>

      {expanded && (
        <div className="px-4 pb-3 space-y-2 text-xs">
          <div>
            <span className="text-[var(--t2)] block mb-1">Parâmetros</span>
            <pre className="text-[var(--t1)] bg-[var(--s2)] p-3 rounded-lg border border-[var(--b1)] overflow-x-auto font-mono text-[11px] leading-relaxed">
              {JSON.stringify(card.params, null, 2)}
            </pre>
          </div>
          {card.result && (
            <div>
              <span className="text-[var(--t2)] block mb-1">Resultado</span>
              <pre
                className={`p-3 rounded-lg border border-[var(--b1)] overflow-x-auto font-mono text-[11px] leading-relaxed ${
                  card.status === 'failed' ? 'text-[var(--err)] bg-[var(--err-soft)]' : 'text-[var(--ok-text)] bg-[var(--ok-soft)]'
                }`}
              >
                {card.result}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SubagentCardView({ card }: { card: SubagentCard }) {
  const [expanded, setExpanded] = useState(false);
  const failed = card.status === 'failed';

  return (
    <div className={`rounded-xl border overflow-hidden text-sm ${failed ? 'border-[var(--err)]/30' : 'border-[var(--acc-border)]'}`}>
      <div className={`px-4 py-2.5 flex items-center justify-between ${failed ? 'bg-[var(--err-soft)]' : 'bg-[var(--acc-soft)]'}`}>
        <div className="flex items-center gap-2 text-[var(--acc-text)] min-w-0">
          <Zap className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[13px] font-medium truncate">
            Sub-agente · {roleLabel(card.role)}
          </span>
        </div>
        <span className="text-xs text-[var(--t2)] shrink-0">
          {card.status === 'running' ? <span className="text-[var(--warn)]">executando…</span> : failed ? <span className="text-[var(--err)]">falhou</span> : <span className="text-[var(--ok)]">concluído</span>}
        </span>
      </div>
      <div className="px-4 py-2.5 space-y-2 text-xs">
        <p className="text-[var(--t2)] leading-relaxed">{card.task.slice(0, 260)}{card.task.length > 260 ? '…' : ''}</p>
        {card.result && (
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="text-[var(--acc-text)] hover:underline"
          >
            {expanded ? 'Ocultar resposta' : 'Ver resposta completa'}
          </button>
        )}
        {expanded && card.result && (
          <pre className="text-[var(--t1)] bg-[var(--s2)] p-3 rounded-lg border border-[var(--b1)] overflow-x-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap max-h-64 overflow-y-auto timeline-scroll">
            {card.result}
          </pre>
        )}
      </div>
    </div>
  );
}

function ClarificationCard({
  question,
  answerDraft,
  onAnswerDraft,
  onAnswer,
}: {
  question: AgentClarificationQuestion;
  answerDraft: string;
  onAnswerDraft: (v: string) => void;
  onAnswer: (answer: string) => void;
}) {
  return (
    <div className="rounded-xl border border-[var(--acc-border)] bg-[var(--acc-soft)] overflow-hidden">
      <div className="px-4 py-3 flex items-start gap-2.5 border-b border-[var(--acc-border)]">
        <HelpCircle className="w-4 h-4 text-[var(--acc-text)] shrink-0 mt-0.5" />
        <p className="text-sm text-[var(--t1)] leading-relaxed">{question.question}</p>
      </div>
      <div className="p-3 space-y-2">
        {question.options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onAnswer(opt.label)}
            className="w-full text-left px-3.5 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b1)] hover:border-[var(--acc-border)] text-sm text-[var(--t1)] transition-colors btn-tactile"
          >
            {opt.label}
          </button>
        ))}
        {question.allowCustomText && (
          <div className="flex items-center gap-1.5 pt-1">
            <input
              type="text"
              value={answerDraft}
              onChange={(e) => onAnswerDraft(e.target.value)}
              placeholder={question.customTextPlaceholder || 'Resposta personalizada…'}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && answerDraft.trim()) onAnswer(answerDraft.trim());
              }}
              className="flex-1 px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-sm text-[var(--t1)] outline-none focus:border-[#4d6bfe] placeholder:text-[var(--t3)]"
            />
            <button
              type="button"
              disabled={!answerDraft.trim()}
              onClick={() => onAnswer(answerDraft.trim())}
              className="px-3 py-2 rounded-lg bg-[#4d6bfe] hover:bg-[var(--gc-blue-hover)] disabled:bg-[var(--b2)] text-white text-xs font-medium transition-all"
            >
              Enviar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function SlashPalette({
  commands,
  activeIndex,
  onSelect,
  onActiveChange,
}: {
  commands: SlashCommand[];
  activeIndex: number;
  onSelect: (cmd: SlashCommand) => void;
  onActiveChange: (i: number) => void;
}) {
  return (
    <div className="absolute bottom-full left-0 right-0 mb-2 z-40 bg-[var(--s0)] border border-[var(--b1)] rounded-xl shadow-[0_10px_35px_rgba(20,30,70,0.14)] overflow-hidden flex flex-col max-h-72 animate-in fade-in zoom-in-95 duration-150">
      <div className="px-3 py-2 border-b border-[var(--b1)] bg-[var(--s1)] flex items-center justify-between text-[11px] text-[var(--t2)]">
        <span>{commands.length} comando(s) — setas navegam, Tab/Enter seleciona, Esc fecha</span>
      </div>
      <div className="overflow-y-auto p-1.5 space-y-0.5 flex-1 timeline-scroll">
        {commands.map((cmd, idx) => {
          const active = idx === activeIndex;
          return (
            <div
              key={cmd.cmd}
              onMouseEnter={() => onActiveChange(idx)}
              onClick={() => onSelect(cmd)}
              className={`px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                active ? 'bg-[var(--acc-soft)] border border-[var(--acc-border)]' : 'border border-transparent hover:bg-[var(--s2)]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-[13px] font-mono font-medium ${active ? 'text-[var(--acc-text)]' : 'text-[var(--t1)]'}`}>
                  {cmd.cmd}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--s2)] border border-[var(--b1)] text-[var(--t2)]">
                  {CATEGORY_LABELS[cmd.category] || cmd.category}
                </span>
              </div>
              <div className="text-xs text-[var(--t2)] mt-0.5">
                <span className="font-medium text-[var(--t1)]">{cmd.title}</span> — {cmd.desc}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function roleLabel(role: string): string {
  const map: Record<string, string> = {
    research_script: 'Pesquisa & Roteiro',
    motion_graphics_coder: 'Motion Graphics Coder',
    sound_designer: 'Sound Designer',
    vision_reviewer: 'Visão & Enquadramento',
    audio_transcriber: 'Transcrição & Áudio',
    general_assistant: 'Assistente',
  };
  return map[role] || role;
}

/** Markdown mínimo: **negrito**, `código`, blocos ``` ```. */
function renderMarkdownLite(text: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  const blockRegex = /```(\w*)\n?([\s\S]*?)```/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = blockRegex.exec(text)) !== null) {
    if (match.index > lastIdx) parts.push(<InlineMd key={key++} text={text.slice(lastIdx, match.index)} />);
    parts.push(
      <pre
        key={key++}
        className="my-2 p-3 rounded-lg bg-[var(--s2)] border border-[var(--b1)] overflow-x-auto font-mono text-[11px] leading-relaxed text-[var(--t1)]"
      >
        {match[2].replace(/\n$/, '')}
      </pre>
    );
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) parts.push(<InlineMd key={key++} text={text.slice(lastIdx)} />);
  return parts;
}

function InlineMd({ text }: { text: string }) {
  const segments = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {segments.map((seg, i) => {
        if (seg.startsWith('**') && seg.endsWith('**')) return <strong key={i}>{seg.slice(2, -2)}</strong>;
        if (seg.startsWith('`') && seg.endsWith('`') && seg.length > 2)
          return <code key={i} className="font-mono text-[12px] bg-[var(--s2)] px-1 py-0.5 rounded">{seg.slice(1, -1)}</code>;
        return <React.Fragment key={i}>{seg}</React.Fragment>;
      })}
    </>
  );
}

const HELP_TEXT = `**Como eu funciono**

Sou o GalaxyCopilot, o agente diretor desta edição. Meu fluxo:

1. **Briefing** — pergunto formato, ritmo, legendas e destino (quando não estiver claro).
2. **Planejo** — consulto minhas skills (playbooks de edição, animação em código e áudio).
3. **Executo** — opero a timeline com ferramentas reais: cortar, reordenar, punch-ins, injeção de código Remotion, snapshots e worklog.
4. **Delego** — tarefas especializadas vão para sub-agentes (roteiro, motion graphics, som, visão, transcrição) quando configurados.

**Comandos rápidos**: digite **/** no campo de mensagem para ver a lista completa.
**Skills**: digite **/skills** para ver meus playbooks instalados.
**Configuração**: modelos e chaves ficam em Modelos & APIs (topo).

**Honestidade**: se algo não for possível neste ambiente, eu digo — nunca finho uma execução.`;
