'use client';

import React from 'react';

/* [onda2/F7a] movidos MECANICAMENTE do AgentCommandCenter.tsx (MOVER COMO ESTÁ):
   renderMarkdownLite (exporta) + InlineMd (privado — só consumido aqui). */
/** Markdown mínimo: **negrito**, `código`, blocos ``` ```. */
export function renderMarkdownLite(text: string): React.ReactNode {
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
