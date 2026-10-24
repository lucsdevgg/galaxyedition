'use client';

import React from 'react';
import { HelpCircle } from 'lucide-react';
import { AgentClarificationQuestion } from '@/lib/agent/types';

/* [onda2/F7a] movido MECANICAMENTE do AgentCommandCenter.tsx (MOVER COMO ESTÁ). */
export function ClarificationCard({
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
              className="flex-1 px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-sm text-[var(--t1)] outline-none focus:border-[var(--gc-blue)] placeholder:text-[var(--t3)]"
            />
            <button
              type="button"
              disabled={!answerDraft.trim()}
              onClick={() => onAnswer(answerDraft.trim())}
              className="px-3 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:bg-[var(--b2)] text-white text-xs font-medium transition-all"
            >
              Enviar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
