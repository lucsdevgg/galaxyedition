/**
 * GalaxyCut AI — [t20/J10] Formatação de USO & CUSTO (SPEC t16 v2 §5).
 *
 * ETAPA 3 (diretriz do líder): strings **pt fixas** (EX2 — a casa não cria
 * mecanismo de i18n; internacionalizar nasce tarefa própria). Módulo PURO:
 * zero React, zero rede, zero timers — toda a matemática de exibição do chip
 * (§5.1) e do painel (§5.2) mora aqui e é provável em Node pelo verify; os
 * componentes ficam finos e honestos.
 *
 * Números pt-BR determinísticos (vírgula decimal, ponto de milhar) — sem
 * depender de ICU do ambiente: a prova afirma a STRING exata.
 */

import {
  UsageSnapshot,
  ModelUsage,
  ResolvedPrice,
  estimateCostUSD,
  percentile,
  resolvePrice,
  usdToBrl,
} from './usageStore';

/* ------------------------------------------------------------------ */
/* Números pt-BR (determinísticos — nunca "34.5" onde a casa fala "34,5") */
/* ------------------------------------------------------------------ */

function thousandsSep(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 12345 → "12.345" · -1234 → "-1.234" (agrupa milhar com ponto, pt-BR). */
export function formatIntPt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const neg = n < 0 ? '-' : '';
  return neg + thousandsSep(String(Math.round(Math.abs(n))));
}

/** 30.385 → "30,39" · 1234.5 → "1.234,50" (vírgula decimal, pt-BR). */
export function formatNumberPt(n: number, decimals = 2): string {
  if (!Number.isFinite(n)) return formatNumberPt(0, decimals);
  const fixed = Math.abs(n).toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');
  return (n < 0 ? '-' : '') + thousandsSep(intPart) + (decPart ? ',' + decPart : '');
}

/** 34500 → "34,5k" · 1500000 → "1,5M" · 999 → "999" · 123456 → "123k". */
export function formatTokensCompact(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n < 1000) return formatIntPt(n);
  if (n < 1_000_000) {
    const k = n / 1000;
    return formatNumberPt(k, k >= 100 ? 0 : 1) + 'k';
  }
  const m = n / 1_000_000;
  return formatNumberPt(m, m >= 100 ? 0 : 1) + 'M';
}

/** USD → "R$ 30,39" com o câmbio versionado (_usdToBrl do prices.json);
 *  sem câmbio honesto na tabela → "US$ 6,01" (nunca inventa conversão). */
export function formatCostPt(usd: number): string {
  const brl = usdToBrl(usd);
  if (brl !== undefined) return 'R$ ' + formatNumberPt(brl, 2);
  return 'US$ ' + formatNumberPt(usd, 2);
}

/** 840 → "840 ms" · 1234 → "1,2 s". */
export function formatLatencyPt(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1000) return formatNumberPt(ms, 0) + ' ms';
  return formatNumberPt(ms / 1000, 1) + ' s';
}

/* ------------------------------------------------------------------ */
/* Resumo da sessão (alimentação do chip §5.1)                          */
/* ------------------------------------------------------------------ */

export interface UsageSummary {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  /** coluna informativa (t21) — NUNCA entra no custo (contrato EX2) */
  thinkingTokens: number;
  /** houve modelo local (Ollama) → chip pode dizer "local" (Q4) */
  hasLocal: boolean;
  /** houve modelo SEM preço honesto na tabela → chip diz "custo —" (c2) */
  hasUnknown: boolean;
  /** soma APENAS dos modelos com preço — nunca 0,00 inventado por cima */
  costUSD: number;
}

/** Agrega um snapshot em números de chip (código lê snapshot CLONADO). */
export function summarizeUsage(snap: UsageSnapshot): UsageSummary {
  let calls = 0;
  let promptTokens = 0;
  let completionTokens = 0;
  let thinkingTokens = 0;
  let hasLocal = false;
  let hasUnknown = false;
  let costUSD = 0;
  for (const key of Object.keys(snap.models)) {
    const b = snap.models[key];
    calls += b.calls;
    promptTokens += b.promptTokens;
    completionTokens += b.completionTokens;
    thinkingTokens += b.thinkingTokens;
    const price = resolvePrice(b.provider, b.model);
    // L1: discriminante de união com === explícito (a prova compila SEM strict)
    if (price.kind === 'local') {
      hasLocal = true;
      continue;
    }
    if (price.kind === 'unknown') {
      hasUnknown = true;
      continue;
    }
    costUSD += estimateCostUSD(b, price);
  }
  return { calls, promptTokens, completionTokens, thinkingTokens, hasLocal, hasUnknown, costUSD };
}

export interface UsageChip {
  /** "· 12 chamadas · 34,5k tokens · ~R$ 0,42" (§5.1) */
  label: string;
  /** split entrada/saída + honestidade do custo (tooltip do HUD) */
  tooltip: string;
}

/**
 * HUD da sessão (spec §5.1): conta na cara, sempre visível.
 * Q0: "· 0 chamadas · 0 tokens" — zero DE VERDADE, declarado (não é "—").
 * Custo: só modelos com preço honesto somam; sessão só-local → "local" (Q4);
 * modelo sem preço → "custo —" (c2: nunca 0,00 inventado).
 */
export function usageChip(snap: UsageSnapshot): UsageChip {
  const s = summarizeUsage(snap);
  const tokens = s.promptTokens + s.completionTokens;
  const parts = [
    `· ${formatIntPt(s.calls)} chamada${s.calls === 1 ? '' : 's'} · ${formatTokensCompact(tokens)} tokens`,
  ];
  if (s.calls > 0) {
    if (s.costUSD > 0) {
      parts.push(`~${formatCostPt(s.costUSD)}`);
    } else if (s.hasLocal === true && s.hasUnknown === false) {
      parts.push('local');
    } else {
      parts.push('custo —');
    }
  }
  const tooltip = [
    `entrada ${formatIntPt(s.promptTokens)} tokens`,
    `saída ${formatIntPt(s.completionTokens)} tokens`,
    s.thinkingTokens > 0
      ? `pensamento ${formatIntPt(s.thinkingTokens)} tokens (coluna informativa — não entra no custo)`
      : null,
    'custo estimado a partir de tabela local de preços — a fatura real é do provedor',
  ]
    .filter((x): x is string => x !== null)
    .join(' · ');
  return { label: parts.join(' · '), tooltip };
}

/* ------------------------------------------------------------------ */
/* Linhas do painel (§5.2)                                              */
/* ------------------------------------------------------------------ */

export interface UsagePanelRow {
  provider: string;
  model: string;
  /** "provider:model" — a mesma chave da tabela de preços (§6) */
  key: string;
  calls: number;
  outcomes: ModelUsage['outcomes'];
  promptTokens: number;
  completionTokens: number;
  thinkingTokens: number;
  p50: number | undefined;
  p95: number | undefined;
  priceKind: ResolvedPrice['kind'];
  /** 0 quando o preço não é 'priced' — a UI mostra "local"/"—" honestos */
  costUSD: number;
}

/** Tabela por modelo do painel: maior custo primeiro, depois mais chamadas. */
export function usagePanelRows(snap: UsageSnapshot): UsagePanelRow[] {
  return Object.keys(snap.models)
    .map((key) => {
      const b = snap.models[key];
      const price = resolvePrice(b.provider, b.model);
      const costUSD = price.kind === 'priced' ? estimateCostUSD(b, price) : 0;
      return {
        provider: b.provider,
        model: b.model,
        key,
        calls: b.calls,
        outcomes: b.outcomes,
        promptTokens: b.promptTokens,
        completionTokens: b.completionTokens,
        thinkingTokens: b.thinkingTokens,
        p50: percentile(b.latenciesMs, 50),
        p95: percentile(b.latenciesMs, 95),
        priceKind: price.kind,
        costUSD,
      };
    })
    .sort((a, z) => z.costUSD - a.costUSD || z.calls - a.calls);
}
