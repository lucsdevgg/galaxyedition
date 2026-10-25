/**
 * GalaxyCut AI — [t53/P1.5] Conversation Memory (Copiloto v3 — parte 1)
 *
 * Memória multi-turn REAL do copiloto. O problema (diagnóstico medido no
 * t28-a, sítio agentRuntime.ts:256): o diretor mandava slice(-20) do texto
 * INTEIRO — os turnos velhos caíam fora do prompt SEM resumo (o copiloto
 * "esquecia" o projeto a cada ~20 mensagens) e os 20 recentes entravam
 * inteiros SEM orçamento (turnos longos queimavam o contexto com história).
 *
 * O que a lib produz, por turno, de forma DETERMINÍSTICA:
 * 1. JANELA VERBATIM — turnos recentes INTEIROS (user/assistant), de trás
 *    pra frente, até o orçamento. Verbatim é inteiro-ou-resumido, nunca
 *    texto picado no meio (honestidade t12/t13).
 * 2. RESUMO POR JANELAS do histórico velho — EXTRATIVO por ranqueamento
 *    (ferramentas citadas, medidas numéricas, verbos de decisão, pedidos
 *    curtos e diretos). Zero LLM: a lib é pura e testável, sem chamada
 *    extra por janela e sem recursão no próprio copiloto.
 * 3. FATOS DURÁVEIS do worklog CONSOLIDADOS — só as facetas que o bloco
 *    t23 ("Estado real do projeto") NÃO mostra: tarefas abertas LISTADAS e
 *    decisões agrupadas por tool com contagem e idade. Goal e plano
 *    seguem sendo do bloco t23 — zero duplicação de faceta (família D7).
 *
 * Orçamento (regime t23): cota PRÓPRIA de 8k chars para o CONJUNTO
 * (bloco + janela verbatim), contada no rodapé e no ctx.log; truncamento
 * declara a contagem real do que ficou fora.
 *
 * Honras de pureza (molde audioTools.ts da t48):
 * - Node-safe: zero dependências, zero DOM, zero persistência de navegador;
 * - ZERO aleatoriedade nativa, ZERO leitura de relógio interna, ZERO
 *   timers — o instante atual entra por parâmetro (nowMs) e a lib é
 *   determinística byte a byte;
 * - estado 100% derivado da ENTRADA: recomputar por turno é idempotente
 *   (nada stale, nada escondido — a fonte da verdade é o próprio log do
 *   chat, filosofia t23 de rebuild por run()).
 *
 * Re-executável: node scripts/verify-t53-copiloto-v3.mjs
 */

/* ------------------------------------------------------------------ */
/* Orçamento e constantes                                              */
/* ------------------------------------------------------------------ */

/** Teto default do CONJUNTO (bloco + janela verbatim) — mesmo regime 8k do t23. */
export const DEFAULT_MEMORY_BUDGET_CHARS = 8_000;

/** Fatos duráveis ≤ 25% da cota; resumo do velho ≤ 35%; verbatim herda o resto. */
const DURABLE_SHARE = 0.25;
const SUMMARY_SHARE = 0.35;

/** Turnos por janela de resumo. */
const WINDOW_TURNS = 5;

/** Teto por snippet extraído (resumo) — verbatim nunca é picado. */
const SNIPPET_CHARS = 140;

/** Assoalho da janela verbatim: ao menos turnos curtos recentes inteiros. */
const MIN_VERBATIM_CHARS = 600;

/** Heurística local de tokens — chars/4 (mesma régua do t23), sem dependência. */
export function estimateMemoryTokens(chars: number): number {
  return Math.round(chars / 4);
}

/* ------------------------------------------------------------------ */
/* Tipos (entrada estrutural — a sessão do worklogManager é compatível) */
/* ------------------------------------------------------------------ */

export interface MemoryTurn {
  sender: 'user' | 'agent';
  text: string;
  /** 0/ausente = desconhecido (o app passa 0 hoje): rótulo por ordinal, idade nunca inventada. */
  timestamp?: number;
}

export interface MemoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * Faceta estrutural do worklog que a lib consome (tudo opcional). O
 * AgentWorklogSession do app é compatível por estrutura — a lib não
 * importa NADA do runtime (cadeia Node-safe p/ prova reproduzível).
 */
export interface MemoryWorklogInput {
  pendingTasks?: { title?: string; completed?: boolean }[];
  decisions?: { toolCalled?: string; reason?: string; timestamp?: number }[];
}

export interface MemoryStats {
  budgetChars: number;
  usedChars: number;
  estimatedTokens: number;
  blockChars: number;
  verbatimChars: number;
  turnsGiven: number;
  turnsVerbatim: number;
  turnsSummarized: number;
  windows: number;
  windowsDropped: number;
  factsDurable: number;
  durableTruncated: boolean;
}

export interface ConversationMemoryResult {
  /** Bloco markdown ('' quando não há nada velho nem fatos) para o system prompt. */
  block: string;
  /** Turnos recentes INTEIROS na ordem cronológica (era o slice(-20)). */
  verbatimMessages: MemoryMessage[];
  stats: MemoryStats;
}

/* ------------------------------------------------------------------ */
/* Sinais mensuráveis (ranqueamento extrativo determinístico)          */
/* ------------------------------------------------------------------ */

/** Nomes de tools em snake_case (timeline_split_clip, media_import_local_folder…). */
const TOOL_RE = /\b[a-z]{4,}_[a-z0-9_]{2,}\b/g;
/** Medidas e alvos numéricos (12s, 0:30, 1080p, 16:9, 30%, 3x, −14 dB…). */
const MEASURE_RE = /(\d+([.,]\d+)?\s*(s\b|seg\b|min\b|kb\b|mb\b|px\b|%|fps\b|db\b|x\b))|\b(1080|720|4k|16:9|9:16|1:1)\b/i;
/** Verbos de decisão/pedido do dono (o que MANDA no projeto). */
const DECISION_RE = /\b(aprov\w*|rejeit\w*|decidi\w*|escolh\w*|prefere\w*|quero|queremos|mud\w*|troca\w*|deixa|mant\w*)\b/i;

function scoreTurn(t: MemoryTurn): number {
  let s = 0;
  if (t.sender === 'user') s += 3;
  const tools = new Set((t.text.match(TOOL_RE) ?? []).map((x) => x.toLowerCase()));
  s += Math.min(4, tools.size * 2);
  if (MEASURE_RE.test(t.text)) s += 2;
  if (DECISION_RE.test(t.text)) s += 2;
  const len = t.text.trim().length;
  if (len > 0 && len < 240) s += 1; // pedidos curtos e diretos pontuam
  return s;
}

/** Snippet aplanado com corte em fronteira de palavra — determinístico. */
function snippetOf(text: string, max = SNIPPET_CHARS): string {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const at = cut.lastIndexOf(' ');
  return `${cut.slice(0, at > 60 ? at : max - 1)}…`;
}

/* ------------------------------------------------------------------ */
/* Idade (relógio INJETADO — a lib nunca lê o relógio sozinha)         */
/* ------------------------------------------------------------------ */

function fmtAge(ms: number): string {
  if (!isFinite(ms) || ms < 0) return '—';
  const min = Math.floor(ms / 60_000);
  if (min < 1) return 'agora';
  if (min < 60) return `${min}min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

/* ------------------------------------------------------------------ */
/* Fatos duráveis (worklog consolidado — facetas que o t23 NÃO mostra) */
/* ------------------------------------------------------------------ */

interface DurableFacts {
  text: string;
  facts: number;
  truncated: boolean;
}

function buildDurableFacts(worklog: MemoryWorklogInput | null | undefined, cap: number, nowMs?: number): DurableFacts {
  if (!worklog || cap <= 0) return { text: '', facts: 0, truncated: false };
  const lines: string[] = [];

  const open = (worklog.pendingTasks ?? []).filter((t) => !t.completed && (t.title ?? '').trim());
  if (open.length) {
    lines.push(`Tarefas abertas (${open.length}):`);
    for (const t of open) lines.push(`- [ ] ${snippetOf(t.title ?? '', 90)}`);
  }

  const groups = new Map<string, { tool: string; count: number; lastTs: number; example: string }>();
  for (const d of worklog.decisions ?? []) {
    const tool = (d.toolCalled ?? '').trim() || 'sessão';
    const g = groups.get(tool) ?? { tool, count: 0, lastTs: 0, example: snippetOf(d.reason ?? '', 80) };
    g.count += 1;
    if ((d.timestamp ?? 0) > g.lastTs) g.lastTs = d.timestamp ?? 0;
    groups.set(tool, g);
  }
  if (groups.size) {
    const ranked = [...groups.values()].sort(
      (a, b) => b.count - a.count || b.lastTs - a.lastTs || a.tool.localeCompare(b.tool)
    );
    const total = [...(worklog.decisions ?? [])].length;
    lines.push(`Decisões consolidadas (${total} no total, por ferramenta):`);
    for (const g of ranked) {
      const age = nowMs && g.lastTs > 0 ? ` (última há ${fmtAge(nowMs - g.lastTs)})` : '';
      lines.push(`- ${g.tool} × ${g.count}${age} — ex.: ${g.example}`);
    }
  }

  // cota: corta do fim (decisões antes das tarefas, mais operacionais) e rotula
  let out = lines;
  let truncated = false;
  const label = () => '\n…(fatos duráveis truncados no orçamento — worklog integral via memory_read_worklog)\n';
  while (out.length > 1 && out.join('\n').length + 1 + label().length > cap) {
    out = out.slice(0, -1);
    truncated = true;
  }
  const visibleGroups = out.filter((l) => l.includes(' × ')).length;
  const droppedGroups = Math.max(0, groups.size - visibleGroups);
  const text = out.length
    ? `### Fatos duráveis do projeto (worklog consolidado)\n${out.join('\n')}\n${truncated ? label() : ''}\n`
    : '';
  // conta FATOS renderizados (linhas de tarefa + grupos de decisão visíveis)
  const facts = out.filter((l) => l.startsWith('- ')).length;
  return { text, facts, truncated: truncated || droppedGroups > 0 };
}

/* ------------------------------------------------------------------ */
/* Resumo por janelas (extrativo, ranqueado, truncamento rotulado)     */
/* ------------------------------------------------------------------ */

interface WindowLine {
  line: string;
  score: number;
  order: number;
}

function buildWindowLines(oldTurns: MemoryTurn[], firstIdx: number, allowance: number): { lines: string[]; windows: number; dropped: number } {
  if (!oldTurns.length || allowance <= 0) return { lines: [], windows: 0, dropped: 0 };

  const wins: WindowLine[] = [];
  for (let start = 0; start < oldTurns.length; start += WINDOW_TURNS) {
    const chunk = oldTurns.slice(start, start + WINDOW_TURNS);
    const n1 = firstIdx - oldTurns.length + start + 1; // ordinal 1-based ORIGINAL
    const n2 = n1 + chunk.length - 1;
    let bestUser: MemoryTurn | null = null;
    let bestAgent: MemoryTurn | null = null;
    let score = 0;
    for (let i = 0; i < chunk.length; i++) {
      const t = chunk[i];
      score += scoreTurn(t);
      if (t.sender === 'user' && (!bestUser || scoreTurn(t) >= scoreTurn(bestUser))) bestUser = t;
      if (t.sender === 'agent' && (!bestAgent || scoreTurn(t) >= scoreTurn(bestAgent))) bestAgent = t;
    }
    const parts: string[] = [];
    const u = bestUser ? snippetOf(bestUser.text) : '';
    const a = bestAgent ? snippetOf(bestAgent.text) : '';
    if (u) parts.push(u);
    if (a) parts.push(`→ ${a}`);
    const line = parts.length
      ? `- Turnos ${n1}–${n2}: ${parts.join(' ')}`
      : `- Turnos ${n1}–${n2}: (sem conteúdo aproveitável)`;
    wins.push({ line, score, order: wins.length });
  }

  // orçamento: caem as janelas de MENOR peso (desempate = mais velha primeiro)
  const kept: WindowLine[] = [];
  const byWeight = [...wins].sort((a, b) => b.score - a.score || b.order - a.order);
  const totalLen = (list: WindowLine[]) => list.reduce((acc, w) => acc + w.line.length + 1, 0) + 90;
  for (const w of byWeight) {
    kept.push(w);
    if (totalLen(kept) > allowance) {
      kept.pop();
      break;
    }
  }
  const dropped = wins.length - kept.length;

  // ordem CRONOLÓGICA das janelas mantidas (ordinais originais honestos)
  kept.sort((a, b) => a.order - b.order);
  return { lines: kept.map((w) => w.line), windows: wins.length, dropped };
}

/* ------------------------------------------------------------------ */
/* Builder principal                                                   */
/* ------------------------------------------------------------------ */

/**
 * Monta a memória do turno: janela verbatim + bloco (resumo do velho +
 * fatos duráveis). Determinística: mesma entrada → mesma saída byte a byte.
 */
export function buildConversationMemory(opts: {
  turns: MemoryTurn[];
  worklog?: MemoryWorklogInput | null;
  budgetChars?: number;
  /** Relógio INJETADO pelo caller (o runtime injeta o instante atual; testes passam fixo). */
  nowMs?: number;
}): ConversationMemoryResult {
  const budgetChars =
    opts.budgetChars && opts.budgetChars > 0 ? opts.budgetChars : DEFAULT_MEMORY_BUDGET_CHARS;

  const turns = (opts.turns ?? []).filter(
    (t) =>
      t &&
      (t.sender === 'user' || t.sender === 'agent') &&
      typeof t.text === 'string' &&
      t.text.trim().length > 0
  );

  /* 1) fatos duráveis primeiro (pequenos e conhecidos — cota própria) */
  const durable = buildDurableFacts(opts.worklog ?? null, Math.floor(budgetChars * DURABLE_SHARE), opts.nowMs);

  /* 2) janela verbatim de trás pra frente dentro da SOBRA da cota */
  const totalForTurns = budgetChars - durable.text.length;
  const summaryCap = Math.floor(budgetChars * SUMMARY_SHARE);
  const verbatimAllowance = Math.max(MIN_VERBATIM_CHARS, totalForTurns - summaryCap);
  const verbatimIdx: number[] = [];
  let verbatimChars = 0;
  for (let i = turns.length - 1; i >= 0; i--) {
    const len = turns[i].text.length + 1;
    const room = verbatimIdx.length === 0 ? totalForTurns : verbatimAllowance;
    if (verbatimChars + len > room) break;
    verbatimIdx.push(i);
    verbatimChars += len;
    if (verbatimChars >= verbatimAllowance) break;
  }
  const firstVerbatim = verbatimIdx.length ? Math.min(...verbatimIdx) : turns.length;

  const verbatimMessages: MemoryMessage[] = verbatimIdx
    .slice()
    .sort((a, b) => a - b)
    .map((i) => ({
      role: (turns[i].sender === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
      content: turns[i].text,
    }));

  /* 3) resumo por janelas do histórico velho (tudo antes da janela verbatim) */
  const oldTurns = turns.slice(0, firstVerbatim);
  const summaryAllowance = Math.min(summaryCap, Math.max(0, budgetChars - durable.text.length - verbatimChars));
  const summary = buildWindowLines(oldTurns, firstVerbatim, summaryAllowance);

  /* 4) montagem do bloco: rótulo de corte à parte, rodapé auto-consistente
   *    (o número exibido é o REAL do bloco final — contando o rodapé) e
   *    trim determinístico se algo ainda estourar o teto. */
  const header =
    '## Memória da conversa (o que ficou atrás — turnos recentes seguem na íntegra na conversa)\n';
  const mkFooter = (shown: number, summaryChars: number) =>
    `Orçamento da memória: ${shown} chars (~${estimateMemoryTokens(shown)} tokens, teto ${budgetChars}) — verbatim ${verbatimChars} · resumo ${summaryChars} · fatos ${durable.facts}.\n`;

  const assemble = (realLines: string[], droppedCount: number, durableText: string): string => {
    const withLabel =
      droppedCount > 0
        ? [...realLines, `…(+${droppedCount} janela(s) de menor peso fora do orçamento — turnos recentes seguem na íntegra abaixo)`]
        : realLines;
    const parts: string[] = [];
    if (withLabel.length) {
      parts.push(
        `### Resumo da conversa anterior (turnos 1–${firstVerbatim}, janelas de ${WINDOW_TURNS})\n${withLabel.join('\n')}\n`
      );
    }
    if (durableText.trim()) parts.push(durableText.trimEnd());
    if (!parts.length) return '';
    const preFooter = header + parts.join('\n\n');
    const summaryChars = withLabel.reduce((a, l) => a + l.length + 1, 0);
    // rodapé de contagem REAL: ponto-fixo em ≤8 passos (só a largura dos dígitos muda)
    let shown = preFooter.length + verbatimChars + 170; // estimativa inicial do rodapé
    for (let i = 0; i < 8; i++) {
      const footer = mkFooter(shown, summaryChars);
      const candidate = preFooter.length + footer.length + 1 + verbatimChars; // +1: o \n da junção
      if (candidate === shown) break;
      shown = candidate;
    }
    return `${preFooter}\n${mkFooter(shown, summaryChars)}`;
  };

  let realLines = summary.lines.slice();
  let droppedCount = summary.dropped;
  let durableText = durable.text;
  let block = assemble(realLines, droppedCount, durableText);
  // trim: 1 linha real do resumo por passo (rótulo SEMPRE recontado), depois fatos
  let guard = 0;
  while (block && block.length + verbatimChars > budgetChars && guard < 50) {
    guard++;
    if (realLines.length > 0) {
      realLines.pop();
      droppedCount += 1;
      const next = assemble(realLines, droppedCount, durableText);
      if (next === block) break; // nada encolheu (pathological) — aceita honesto
      block = next;
    } else if (durableText) {
      const dl = durableText.split('\n');
      if (dl.length > 2) {
        durableText = dl.slice(0, -2).join('\n') + '\n';
        const next = assemble(realLines, droppedCount, durableText);
        if (next === block) break;
        block = next;
      } else {
        durableText = '';
        const next = assemble(realLines, droppedCount, durableText);
        if (next === block) break;
        block = next;
      }
    } else {
      break; // só resta o rótulo: nada mais a cortar, teto reportado honesto
    }
  }

  const blockChars = block.length;
  const usedChars = blockChars + verbatimChars;
  return {
    block,
    verbatimMessages,
    stats: {
      budgetChars,
      usedChars,
      estimatedTokens: estimateMemoryTokens(usedChars),
      blockChars,
      verbatimChars,
      turnsGiven: turns.length,
      turnsVerbatim: verbatimMessages.length,
      turnsSummarized: oldTurns.length,
      windows: summary.windows,
      windowsDropped: droppedCount,
      factsDurable: durable.facts,
      durableTruncated: durable.truncated,
    },
  };
}
