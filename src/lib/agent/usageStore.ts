/**
 * GalaxyCut AI — [t20/J10] Contador de uso & custo por modelo (SPEC t16 v2).
 *
 * ETAPA 1 (diretriz do líder, 19/10): store puro + parsing por protocolo +
 * tabela de preços — ZERO llmClient, ZERO UI. O wiring dos extratores nos
 * 4 callX do llmClient é a ETAPA 2 (só após FEITO t21 na sala — contrato
 * da zona compartilhada) e o chip/painel é a ETAPA 3.
 *
 * Princípios da spec t16 v2 (docs/spec-usage-quota-panel.md):
 *   1. Só dados reais — cada número vem do campo de uso da resposta do
 *      provedor; provedor não reporta → campo fica AUSENTE, nunca estimado.
 *   2. Custo é sempre ESTIMATIMA (a fatura real é do provedor — BYOK).
 *   3. 100% local — nada sai do dispositivo; zero rede, zero telemetria.
 *   4. Ollama local = sem custo ("local").
 *   5. Todo cérebro paga a mesma conta — diretor, sub-agentes e plan mode
 *      passam pelo MESMO gargalo e contam igual (agente anota no momento
 *      da chamada; este store não conhece caminhos alternativos).
 *
 * Contrato da zona compartilhada (A2×A3, aprovado pelo líder como EX2 da
 * diretriz t21): ChatResult ganha `usage` (nosso) DISJUNTO de
 * `reasoning?:string` + `reasoningTokens?:number` (do A2/t21). UM PARSER
 * POR FATO: os extratores abaixo NÃO tocamm em campos de pensamento
 * (`usage.reasoning_tokens`, `thoughtsTokenCount`, blocos `thinking`) —
 * esses são fatos do A2. `thinkingTokens` chega aqui como parâmetro
 * informativo de `recordCall` (fonte única: ChatResult.reasoningTokens) e
 * é COLUNA INFORMATIVA: nunca entra no multiplicador de custo — provedores
 * que já contam o raciocínio dentro de completion_tokens (deepseek-reasoner,
 * o-series) não podem ter a conta inflada por cima.
 */

/* Tabela local versionada (spec §6) — o app nunca baixa tabela remota. */
import pricesJson from '../../../docs/prices.json';

/* ------------------------------------------------------------------ */
/* Tipos                                                               */
/* ------------------------------------------------------------------ */

/** Uso reportado pelo provedor numa chamada. Campos ausentes = o provedor
 *  não reportou (princípio 1) — ficam `undefined`, nunca 0 chutado. */
export interface UsageStat {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  cachedTokens?: number;
}

/** Resultado honesto da chamada (spec §3: ChatResult.finishReason + aborted).
 *  Sem formatação/idioma — a UI resolve (§4.3). */
export type CallOutcome = 'success' | 'error' | 'timeout' | 'aborted';

/** Consumo agregado por `provider:model` (chave igual à da tabela de preços). */
export interface ModelUsage {
  provider: string;
  model: string;
  calls: number;
  /** split honesto: chamadas onde o provedor de fato reportou usage */
  callsWithUsage: number;
  outcomes: { success: number; error: number; timeout: number; aborted: number };
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  /** coluna informativa (t21 reasoningTokens) — NÃO entra no custo (contrato) */
  thinkingTokens: number;
  latenciesMs: number[];
}

export interface UsageSnapshot {
  models: Record<string, ModelUsage>;
  startedAt: number;
}

/** Storage-injetável (localStorage no browser; Map no Node p/ verify). */
export interface UsageStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const STORAGE_KEY = 'galaxycut_usage_v1';
const DOC_VERSION = 1;

/* ------------------------------------------------------------------ */
/* Parsing por protocolo (spec §4.2) — campos exatos da resposta        */
/* ------------------------------------------------------------------ */

function finiteNonNegative(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
}

function pick(o: unknown, key: string): unknown {
  return typeof o === 'object' && o !== null ? (o as Record<string, unknown>)[key] : undefined;
}

/** openai-compatible (OpenAI, DeepSeek, Groq, Mistral, OpenRouter, NVIDIA, custom):
 *  `usage: { prompt_tokens, completion_tokens, total_tokens,
 *  prompt_tokens_details.cached_tokens? }`. Campos de pensamento
 *  (`usage.reasoning_tokens`) ficam FORA — fato do parser da t21 (contrato). */
export function extractUsageOpenAICompatible(raw: unknown): UsageStat | undefined {
  const usage = pick(raw, 'usage');
  const promptTokens = finiteNonNegative(pick(usage, 'prompt_tokens'));
  const completionTokens = finiteNonNegative(pick(usage, 'completion_tokens'));
  const totalTokens = finiteNonNegative(pick(usage, 'total_tokens'));
  const cachedTokens = finiteNonNegative(pick(pick(usage, 'prompt_tokens_details'), 'cached_tokens'));
  if (promptTokens === undefined && completionTokens === undefined && totalTokens === undefined) {
    return undefined; // provedor não reportou usage (regra 1)
  }
  return { promptTokens, completionTokens, totalTokens, cachedTokens };
}

/** anthropic: `usage: { input_tokens, output_tokens, cache_read_input_tokens? }`. */
export function extractUsageAnthropic(raw: unknown): UsageStat | undefined {
  const usage = pick(raw, 'usage');
  const promptTokens = finiteNonNegative(pick(usage, 'input_tokens'));
  const completionTokens = finiteNonNegative(pick(usage, 'output_tokens'));
  const cachedTokens = finiteNonNegative(pick(usage, 'cache_read_input_tokens'));
  if (promptTokens === undefined && completionTokens === undefined) {
    return undefined;
  }
  return { promptTokens, completionTokens, cachedTokens };
}

/** gemini: `usageMetadata: { promptTokenCount, candidatesTokenCount,
 *  totalTokenCount, thoughtsTokenCount? }`. `thoughtsTokenCount` fica FORA
 *  — fato do parser da t21 (contrato: um-parser-por-fato). */
export function extractUsageGemini(raw: unknown): UsageStat | undefined {
  const meta = pick(raw, 'usageMetadata');
  const promptTokens = finiteNonNegative(pick(meta, 'promptTokenCount'));
  const completionTokens = finiteNonNegative(pick(meta, 'candidatesTokenCount'));
  const totalTokens = finiteNonNegative(pick(meta, 'totalTokenCount'));
  if (promptTokens === undefined && completionTokens === undefined && totalTokens === undefined) {
    return undefined;
  }
  return { promptTokens, completionTokens, totalTokens };
}

/** ollama nativo (/api/chat): `prompt_eval_count`, `eval_count` no topo. */
export function extractUsageOllama(raw: unknown): UsageStat | undefined {
  const promptTokens = finiteNonNegative(pick(raw, 'prompt_eval_count'));
  const completionTokens = finiteNonNegative(pick(raw, 'eval_count'));
  if (promptTokens === undefined && completionTokens === undefined) {
    return undefined;
  }
  return { promptTokens, completionTokens };
}

/* ------------------------------------------------------------------ */
/* Tabela de preços (docs/prices.json — dados, não código)              */
/* ------------------------------------------------------------------ */

export type PriceEntry =
  | { in: number; out: number }
  | { local: true }
  | { unknown: true };

export type ResolvedPrice =
  | { kind: 'priced'; inPerMtok: number; outPerMtok: number }
  | { kind: 'local' }
  | { kind: 'unknown' };

const PRICES = pricesJson as Record<string, unknown>;

/** Resolve `provider:model` → preço. Ordem: chave exata → wildcard do
 *  provedor → unknown. Metadados (`_*`) nunca resolvem. Nunca inventa
 *  0,00: sem preço honesto na tabela → `unknown` (UI mostra '—').
 *
 *  LIÇÃO L1 do líder (fix 1405475): união com discriminante booleano exige
 *  `=== true` EXPLÍCITO — esta prova compila SEM --strict e a negação
 *  `!x.local` NÃO estreia a união em TS 5.9/5.7. */
export function resolvePrice(
  provider: string,
  model: string,
  table: Record<string, unknown> = PRICES
): ResolvedPrice {
  if (typeof provider !== 'string' || typeof model !== 'string') return { kind: 'unknown' };
  if (provider.startsWith('_') || model.startsWith('_')) return { kind: 'unknown' };
  const entry = table[`${provider}:${model}`] ?? table[`${provider}:*`];
  if (typeof entry !== 'object' || entry === null) return { kind: 'unknown' };
  const e = entry as Record<string, unknown>;
  if (e.local === true) return { kind: 'local' }; // anti-regressão L1: === true, nunca !e.local
  if (e.unknown === true) return { kind: 'unknown' }; // anti-regressão L1
  const inPerMtok = finiteNonNegative(e.in);
  const outPerMtok = finiteNonNegative(e.out);
  if (inPerMtok === undefined || outPerMtok === undefined) return { kind: 'unknown' };
  return { kind: 'priced', inPerMtok, outPerMtok };
}

/** Custo estimado em USD. Só prompt/completion entram na aritmética:
 *  `thinkingTokens` NÃO é parâmetro (nem poderia) — onde o provedor já
 *  conta raciocínio dentro de completion_tokens, somar por cima inflaria
 *  a conta (contrato EX2: coluna informativa, nunca multiplicador). */
export function estimateCostUSD(
  usage: { promptTokens?: number; completionTokens?: number },
  price: { inPerMtok: number; outPerMtok: number }
): number {
  const p = (usage.promptTokens ?? 0) / 1e6;
  const c = (usage.completionTokens ?? 0) / 1e6;
  return p * price.inPerMtok + c * price.outPerMtok;
}

/** Câmbio versionado no prices.json (`_usdToBrl`) — o chip da spec §5.1
 *  fala a língua do usuário (R$). Sem fetch de cotação: dado versionado,
 *  atualização = commit novo (mesma disciplina da tabela de preços). */
export function usdToBrl(usd: number, table: Record<string, unknown> = PRICES): number | undefined {
  const meta = table['_usdToBrl'];
  const rate = finiteNonNegative(pick(meta, 'rate'));
  if (rate === undefined || rate <= 0) return undefined;
  return usd * rate;
}

/** p50/p95 por modelo (spec §3). Nearest-rank; vazio → undefined (nunca 0 chutado). */
export function percentile(values: number[], p: number): number | undefined {
  if (!Array.isArray(values) || values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((p / 100) * sorted.length)));
  return sorted[rank - 1];
}

/* ------------------------------------------------------------------ */
/* Store (spec §4.3)                                                   */
/* ------------------------------------------------------------------ */

function emptyBucket(provider: string, model: string): ModelUsage {
  return {
    provider,
    model,
    calls: 0,
    callsWithUsage: 0,
    outcomes: { success: 0, error: 0, timeout: 0, aborted: 0 },
    promptTokens: 0,
    completionTokens: 0,
    cachedTokens: 0,
    thinkingTokens: 0,
    latenciesMs: [],
  };
}

function emptySnapshot(): UsageSnapshot {
  return { models: {}, startedAt: Date.now() };
}

/** Fábrica: `createUsageStore()` usa o localStorage do browser quando
 *  existir; no Node (verify) roda em memória ou com storage injetada.
 *  `createUsageStore(myFakeStorage)` isola cada cenário da prova. */
export function createUsageStore(storage?: UsageStorage | null) {
  let store: UsageStorage | null = null;
  if (storage !== undefined) {
    store = storage ?? null; // null explícito = memória pura
  } else if (typeof globalThis.localStorage === 'object' && globalThis.localStorage !== null) {
    store = globalThis.localStorage as UsageStorage;
  }

  let session = emptySnapshot();
  let total = emptySnapshot();

  // [etapa 3/Q2] observadores da UI — atualização AO VIVO sem timers: cada
  // recordCall/resetSession/clearAll emite e o HUD (chip §5.1) e o painel
  // (§5.2) re-renderizam na hora. A casa não usa coreografia de intervalo.
  const listeners = new Set<() => void>();

  function emit() {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        // listener com bug não pode derrubar a conta — causa isolada
      }
    }
  }

  if (store) {
    try {
      const saved = store.getItem(STORAGE_KEY);
      if (saved) {
        const doc = JSON.parse(saved);
        if (doc && doc.v === DOC_VERSION && doc.session && doc.total) {
          session = doc.session;
          total = doc.total;
        }
      }
    } catch {
      // storage corrompida → recomeça vazia, sem fingir dados (gramática t12)
    }
  }

  function persist() {
    if (!store) return;
    try {
      store.setItem(STORAGE_KEY, JSON.stringify({ v: DOC_VERSION, savedAt: Date.now(), session, total }));
    } catch {
      // cota estourada → mantém em memória; o app segue contando
    }
  }

  function record(
    snap: UsageSnapshot,
    provider: string,
    model: string,
    usage: UsageStat | undefined,
    outcome: CallOutcome,
    latencyMs: number | undefined,
    thinkingTokens: number | undefined
  ) {
    const key = `${provider}:${model}`;
    if (!snap.models[key]) snap.models[key] = emptyBucket(provider, model);
    const b = snap.models[key];
    b.calls += 1;
    if (usage) {
      b.callsWithUsage += 1;
      b.promptTokens += usage.promptTokens ?? 0;
      b.completionTokens += usage.completionTokens ?? 0;
      b.cachedTokens += usage.cachedTokens ?? 0;
    }
    // coluna informativa (contrato): registra, não custa
    b.thinkingTokens += thinkingTokens ?? 0;
    if (typeof outcome === 'string' && outcome in b.outcomes) {
      b.outcomes[outcome as keyof typeof b.outcomes] += 1;
    } else {
      b.outcomes.error += 1; // estado não reconhecido = anomalia honesta
    }
    if (typeof latencyMs === 'number' && Number.isFinite(latencyMs) && latencyMs >= 0) {
      b.latenciesMs.push(latencyMs);
    }
  }

  /** Registra UMA chamada. `usage` ausente = provedor não reportou (conta a
   *  chamada/latência/resultado, não inventa tokens — §7 borda streaming).
   *  `thinkingTokens` = ChatResult.reasoningTokens da t21 (informativo). */
  function recordCall(
    model: string,
    provider: string,
    usage: UsageStat | undefined,
    outcome: CallOutcome,
    latencyMs?: number,
    thinkingTokens?: number
  ): void {
    const p = typeof provider === 'string' && provider ? provider : 'unknown';
    const m = typeof model === 'string' && model ? model : 'unknown';
    record(session, p, m, usage, outcome, latencyMs, thinkingTokens);
    record(total, p, m, usage, outcome, latencyMs, thinkingTokens);
    persist();
    emit();
  }

  function clone(snap: UsageSnapshot): UsageSnapshot {
    return {
      startedAt: snap.startedAt,
      models: JSON.parse(JSON.stringify(snap.models)),
    };
  }

  function getSession(): UsageSnapshot {
    return clone(session);
  }

  function getTotals(): UsageSnapshot {
    return clone(total);
  }

  /** Zera o filtro "sessão atual" sem apagar o acumulado (§7). */
  function resetSession(): void {
    session = emptySnapshot();
    persist();
    emit();
  }

  /** Limpa TUDO e persiste o estado vazio (Q6: zera E sobrevive ao reload). */
  function clearAll(): void {
    session = emptySnapshot();
    total = emptySnapshot();
    if (store) {
      try {
        store.removeItem(STORAGE_KEY);
      } catch {
        // sem storage escrevível → estado em memória já zerado
      }
    }
    persist();
    emit();
  }

  /** [etapa 3/Q2] Assina mudanças do store (retorna cancelamento) — o chip
   *  §5.1 e o painel §5.2 atualizam AO VIVO a cada chamada anotada no
   *  gargalo, SEM setInterval/setTimeout (a casa não coreografa estado). */
  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return { recordCall, getSession, getTotals, resetSession, clearAll, subscribe, STORAGE_KEY };
}

/** Instância do app (localStorage do browser; memória no Node/verify). */
export const usageStore = createUsageStore();
