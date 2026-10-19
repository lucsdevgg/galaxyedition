/**
 * GalaxyCut AI — [t21/P1] Thinking levels REAIS (spec t17 v2, docs/spec-thinking-levels.md).
 *
 * O ThinkingLevel deixa de ser encenação (família t12/t13) e vira parâmetro
 * NATIVO por protocolo (tabela §3 da spec) + pensamento medido extraído da
 * resposta. Quem não suporta diz isso na cara — nunca fingimos suporte.
 *
 * Regra da casa aplicada aqui:
 * - [L1/EX1] união com discriminante booleano → sempre `===` explícito, nunca
 *   `!x` (este arquivo compila SEM --strict nas provas; molde 1405475);
 * - puro (verify roda em Node puro): zero import de UI, localStorage sempre
 *   com guarda typeof, zero side-effect no import;
 * - override manual: docs/thinking-support.json (mesma gramática de
 *   manutenção do prices.json da t16) aplicado em runtime pelo
 *   thinkingSupportData.ts (importado pelo llmClient) via applyThinkingOverrides;
 * - os literais antigos ('fast_action' etc.) só existem como DADOS do
 *   mapeamento one-shot da migração N6 — nunca como valores vivos.
 */

import { AIProvider, CustomProviderProtocol } from './types';

/* ------------------------------------------------------------------ */
/* Modelo normalizado: Off / Low / High / Max (spec §2)                 */
/* ------------------------------------------------------------------ */

export type ThinkingLevel = 'off' | 'low' | 'high' | 'max';

export const THINKING_LEVELS: { id: ThinkingLevel; label: string; hint: string }[] = [
  { id: 'off', label: 'Direto', hint: 'Sem raciocínio estendido — mais rápido e mais barato.' },
  { id: 'low', label: 'Rápido', hint: 'Raciocínio enxuto do próprio modelo.' },
  { id: 'high', label: 'Equilibrado', hint: 'Padrão do dia a dia — orçamento de pensamento médio.' },
  { id: 'max', label: 'Pesquisador', hint: 'Orçamento de pensamento generoso — mais lento e mais caro.' },
];

/** Default global quando o usuário nunca escolheu (spec §2: paridade com o que a UI prometia). */
export const DEFAULT_THINKING_LEVEL: ThinkingLevel = 'high';

/** Mecanismos nativos por provedor/protocolo (tabela §3). */
export type ThinkingMechanism =
  | 'reasoning_effort' // OpenAI o-series/gpt-5, NVIDIA/custom (tentativa com degradação)
  | 'reasoning_effort_openrouter' // OpenRouter reasoning.effort
  | 'thinking_budget' // Anthropic thinking.budget_tokens
  | 'thinking_budget_gemini' // Gemini thinkingConfig.thinkingBudget
  | 'think_ollama' // Ollama campo think
  | 'model_only' // DeepSeek: o controle é o modelo (chat × reasoner)
  | 'none';

export interface ThinkingCapability {
  mechanism: ThinkingMechanism;
  /** Níveis que o usuário pode escolher honestamente para ESTE modelo. */
  levels: Record<ThinkingLevel, boolean>;
  /** Nota honesta exibida na UI quando aplicável (tooltip/banner). */
  note?: string;
}

const ALL_LEVELS: Record<ThinkingLevel, boolean> = { off: true, low: true, high: true, max: true };
const OFF_ONLY: Record<ThinkingLevel, boolean> = { off: true, low: false, high: false, max: false };
const NO_OFF: Record<ThinkingLevel, boolean> = { off: false, low: true, high: true, max: true };
const NOTHING: Record<ThinkingLevel, boolean> = { off: false, low: false, high: false, max: false };

/* ------------------------------------------------------------------ */
/* Detecção por model-id (defaults de código — spec §3/§4)             */
/* ------------------------------------------------------------------ */

/** Modelos OpenAI com reasoning_effort: o-series (sem off) e gpt-5 (off = minimal). */
function isOpenAIReasoningModel(model: string): boolean {
  return /^(o[134]|o4-mini|gpt-5)/i.test(model);
}
function isOpenAIOSeries(model: string): boolean {
  return /^o[134]/i.test(model);
}

/** Gemini 2.5 expõe thinkingConfig.thinkingBudget (1.5 não expõe). */
function isGemini25(model: string): boolean {
  return /(^|[-.])2\.5/i.test(model);
}

/** Modelos Ollama com campo think (qwen3, família r1). */
function isOllamaThinkModel(model: string): boolean {
  return /(qwen3|deepseek-r1|^r1)/i.test(model);
}

/** Default de CÓDIGO por provedor (spec §3) — o JSON de override pode estreitar. */
function defaultCapability(provider: AIProvider, model: string, protocol: CustomProviderProtocol): ThinkingCapability {
  if (provider === 'openai') {
    if (isOpenAIReasoningModel(model)) {
      return {
        mechanism: 'reasoning_effort',
        levels: isOpenAIOSeries(model) ? NO_OFF : ALL_LEVELS,
        note: isOpenAIOSeries(model)
          ? 'Modelos só-raciocínio não têm modo direto (off).'
          : undefined,
      };
    }
    return {
      mechanism: 'none',
      levels: OFF_ONLY,
      note: 'Este modelo não expõe controle de raciocínio.',
    };
  }
  if (provider === 'anthropic') {
    return { mechanism: 'thinking_budget', levels: ALL_LEVELS };
  }
  if (provider === 'gemini') {
    if (isGemini25(model)) {
      return { mechanism: 'thinking_budget_gemini', levels: ALL_LEVELS };
    }
    return {
      mechanism: 'none',
      levels: OFF_ONLY,
      note: 'Este modelo não expõe controle de raciocínio (thinking existe a partir do Gemini 2.5).',
    };
  }
  if (provider === 'deepseek') {
    return {
      mechanism: 'model_only',
      levels: NOTHING,
      note: 'No DeepSeek o controle é o modelo: deepseek-reasoner sempre raciocina, deepseek-chat nunca — troque o modelo para mudar.',
    };
  }
  if (provider === 'groq') {
    return {
      mechanism: 'none',
      levels: OFF_ONLY,
      note: 'Groq não expõe controle de raciocínio (modelos de raciocínio rodam sempre).',
    };
  }
  if (provider === 'mistral') {
    return {
      mechanism: 'none',
      levels: OFF_ONLY,
      note: 'Mistral não expõe controle de raciocínio hoje.',
    };
  }
  if (provider === 'openrouter') {
    return {
      mechanism: 'reasoning_effort_openrouter',
      levels: ALL_LEVELS,
      note: 'O OpenRouter encaminha o parâmetro para o modelo; modelos sem suporte o ignoram.',
    };
  }
  if (provider === 'ollama_local') {
    if (isOllamaThinkModel(model)) {
      return { mechanism: 'think_ollama', levels: ALL_LEVELS };
    }
    return {
      mechanism: 'none',
      levels: OFF_ONLY,
      note: 'Este modelo local não expõe controle de raciocínio (think).',
    };
  }
  // custom: tentamos o mecanismo NATIVO do protocolo e degradamos com aviso
  // se o provedor rejeitar (decisão (f) da diretriz — nunca loopa erro).
  if (protocol === 'anthropic') return { mechanism: 'thinking_budget', levels: ALL_LEVELS };
  if (protocol === 'gemini') return { mechanism: 'thinking_budget_gemini', levels: ALL_LEVELS };
  if (protocol === 'ollama') return { mechanism: 'think_ollama', levels: ALL_LEVELS };
  return {
    mechanism: 'reasoning_effort',
    levels: ALL_LEVELS,
    note: 'Provedor personalizado: tento o parâmetro nativo e degrado com aviso se for rejeitado.',
  };
}

/* ------------------------------------------------------------------ */
/* Override manual — docs/thinking-support.json (gramática t16)         */
/* ------------------------------------------------------------------ */

/**
 * Overrides aplicados em runtime (bundle importa o JSON via
 * thinkingSupportData.ts). Chaves: "provider:model*" (wildcard final) ou
 * "provider" — mesma gramática do prices.json da t16. Ordem de precedência:
 * exato > wildcard > provedor > default de código.
 */
const overrides: Map<string, Partial<ThinkingCapability>> = new Map();

/**
 * Override REAL: casa as chaves do JSON contra o modelo (gramática t16).
 * Chave "provider:model" = exata; "provider:model*" = família (prefixo);
 * "provider" puro = nível de provedor. Precedência documentada no JSON:
 * exata > wildcard (prefixo mais longo) > provider.
 */
function findOverride(provider: string, model: string, customProviderId?: string): Partial<ThinkingCapability> | undefined {
  const prov = provider === 'custom' && customProviderId ? `custom:${customProviderId}` : provider;
  const providerLevel = overrides.get(prov);
  let best: Partial<ThinkingCapability> | undefined;
  let bestLen = -1;
  for (const [key, patch] of overrides) {
    if (key.startsWith(`${prov}:`) !== true) continue;
    let pat = key.slice(prov.length + 1);
    const isFamily = pat.endsWith('*') === true;
    if (isFamily === true) {
      pat = pat.slice(0, -1);
      if (model.startsWith(pat) === true && pat.length > bestLen) {
        best = patch;
        bestLen = pat.length;
      }
    } else if (model === pat) {
      return patch; // chave exata SEMPRE vence
    }
  }
  if (best !== undefined) return best;
  return providerLevel;
}

/** Aplica uma tabela de overrides (merge por campos presentes). Uso: bundle + verify. */
export function applyThinkingOverrides(entries: Record<string, Partial<ThinkingCapability>>): void {
  for (const [k, v] of Object.entries(entries || {})) {
    if (k.startsWith('_')) continue; // _provenance/_grammar: metadados, não dados
    if (v === null || v === undefined) continue;
    overrides.set(k, v as Partial<ThinkingCapability>);
  }
}

/** Limpa os overrides (uso exclusivo do verify: medir os defaults de código isolados). */
export function resetThinkingOverrides(): void {
  overrides.clear();
}

function mergeCapability(base: ThinkingCapability, patch: Partial<ThinkingCapability> | undefined): ThinkingCapability {
  if (patch === undefined) return base;
  const levels =
    patch.levels === undefined
      ? base.levels
      : { ...ALL_LEVELS, ...patch.levels };
  return {
    mechanism: patch.mechanism === undefined ? base.mechanism : patch.mechanism,
    levels,
    note: patch.note === undefined ? base.note : patch.note,
  };
}

/**
 * Capacidade REAL de um modelo: overrides (JSON versionado) por cima dos
 * defaults de código (spec §3). Nunca lança; modelo vazio = sem controle.
 */
export function thinkingSupport(
  provider: AIProvider,
  model: string,
  protocol: CustomProviderProtocol = 'openai-compatible',
  customProviderId?: string
): ThinkingCapability {
  if (model === '' || model === null || model === undefined) {
    return { mechanism: 'none', levels: OFF_ONLY, note: 'Nenhum modelo selecionado.' };
  }
  const base = defaultCapability(provider, model, protocol);
  const patch = findOverride(provider, model, customProviderId);
  if (patch !== undefined) return mergeCapability(base, patch);
  return base;
}

/* ------------------------------------------------------------------ */
/* Parâmetros nativos por protocolo (tabela §3 → corpo da requisição)   */
/* ------------------------------------------------------------------ */

/** Clamp do budget Anthropic: mínimo 1.024 (spec §3), teto default 32k. */
const ANTHROPIC_MIN_BUDGET = 1024;
const ANTHROPIC_CEILING_DEFAULT = 32_768;

function anthropicBudget(level: ThinkingLevel): number {
  const raw: Record<ThinkingLevel, number> = { off: 0, low: 2048, high: 8192, max: 32768 };
  const wanted = raw[level];
  const clamped = Math.min(Math.max(wanted, ANTHROPIC_MIN_BUDGET), ANTHROPIC_CEILING_DEFAULT);
  return clamped;
}

function geminiBudget(level: ThinkingLevel): number {
  const raw: Record<ThinkingLevel, number> = { off: 0, low: 2048, high: 8192, max: 24000 };
  return raw[level];
}

function openAIEffort(model: string, level: ThinkingLevel): string {
  // gpt-5 aceita minimal como modo direto; o-series não tem off (cap já bloqueia)
  if (level === 'off') return isOpenAIOSeries(model) ? 'low' : 'minimal';
  const map: Record<Exclude<ThinkingLevel, 'off'>, string> = { low: 'low', high: 'medium', max: 'high' };
  return map[level];
}

/**
 * O corpo EXTRA de thinking por protocolo (spec §4.2). Sem suporte / nível
 * desabilitado / mecanismo ausente → {} (body inalterado — comportamento
 * atual). Este é o ÚNICO lugar que decide o que vai no corpo (um-parser-por-fato).
 */
export function thinkingParams(
  protocol: CustomProviderProtocol,
  provider: AIProvider,
  model: string,
  level: ThinkingLevel | undefined,
  customProviderId?: string
): Record<string, unknown> {
  if (level === undefined || level === null) return {};
  const cap = thinkingSupport(provider, model, protocol, customProviderId);
  if (cap.levels[level] === false) return {};

  if (cap.mechanism === 'reasoning_effort') {
    return { reasoning_effort: openAIEffort(model, level) };
  }
  if (cap.mechanism === 'reasoning_effort_openrouter') {
    if (level === 'off') return {}; // omitir campo = sem raciocínio pedido
    const map: Record<Exclude<ThinkingLevel, 'off'>, string> = { low: 'low', high: 'medium', max: 'high' };
    return { reasoning: { effort: map[level] } };
  }
  if (cap.mechanism === 'thinking_budget') {
    if (level === 'off') return {}; // bloco thinking ausente = off nativo
    return { thinking: { type: 'enabled', budget_tokens: anthropicBudget(level) } };
  }
  if (cap.mechanism === 'thinking_budget_gemini') {
    // off REAL para 2.5 = thinkingBudget 0; nível ativo inclui thoughts
    return {
      thinkingConfig: {
        thinkingBudget: geminiBudget(level),
        includeThoughts: level === 'off' ? false : true,
      },
    };
  }
  if (cap.mechanism === 'think_ollama') {
    if (level === 'off') return { think: false }; // ausente = default do servidor; false = off REAL
    if (level === 'low') return { think: true };
    const map: Record<Exclude<ThinkingLevel, 'off' | 'low'>, string> = { high: 'medium', max: 'high' };
    return { think: map[level] };
  }
  // model_only (deepseek) e none (groq/mistral/sem mecanismo): enviam NADA
  return {};
}

/**
 * Cadeia de corpos para degradação com graça (spec N2 + decisão (f)):
 * [com thinking, ...passos intermediários, sem thinking]. Se o provedor
 * rejeitar o parâmetro (400), o llmClient tenta o próximo corpo — nunca
 * loopa: no máximo 3 tentativas, todas com o MESMO timeout/abort (t11).
 * Sem thinking no corpo → corpo único (comportamento atual idêntico).
 */
export function thinkingAttemptBodies(
  protocol: CustomProviderProtocol,
  baseBody: Record<string, unknown>,
  params: Record<string, unknown>
): Record<string, unknown>[] {
  if (Object.keys(params).length === 0) return [baseBody];
  const withThinking: Record<string, unknown> = { ...baseBody, ...params };
  const without: Record<string, unknown> = { ...baseBody };
  if (protocol === 'ollama') {
    // think string de nível pode não ser aceito → boolean → ausente (N2)
    if (params.think !== undefined) delete without.think;
    if (typeof params.think === 'string') {
      const asBool: Record<string, unknown> = { ...baseBody, think: true };
      return [withThinking, asBool, without];
    }
    return [withThinking, without];
  }
  for (const k of Object.keys(params)) delete without[k];
  return [withThinking, without];
}

/* ------------------------------------------------------------------ */
/* Persistência por provider:model + migração one-shot N6               */
/* ------------------------------------------------------------------ */

const PREF_PREFIX = 'galaxycut_thinking_pref_';
const MASTER_CONFIG_KEY = 'galaxycut_agent_master_config';

function prefKey(provider: string, model: string, customProviderId?: string): string {
  const prov = provider === 'custom' && customProviderId ? `custom:${customProviderId}` : provider;
  return `${PREF_PREFIX}${prov}:${model}`;
}

/**
 * Migração dos nomes antigos (spec §4.4). Os literais 'fast_action' etc.
 * são DADOS deste mapeamento one-shot — nenhum valor vivo os usa.
 */
export function migrateLegacyLevel(value: string): ThinkingLevel {
  if (value === 'fast_action') return 'low';
  if (value === 'balanced_director') return 'high';
  if (value === 'deep_research') return 'max';
  if (value === 'off' || value === 'low' || value === 'high' || value === 'max') return value;
  return DEFAULT_THINKING_LEVEL;
}

let migrationAttempted = false;

/** Uso exclusivo do verify: permite re-executar a migração em vários cenários. */
export function resetThinkingMigrationForVerify(): void {
  migrationAttempted = false;
}

function readMasterConfigRaw(): Record<string, any> | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(MASTER_CONFIG_KEY);
    if (raw === null || raw === '') return null;
    const parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object') return null;
    return parsed as Record<string, any>;
  } catch {
    return null;
  }
}

function writeMasterConfigRaw(cfg: Record<string, any>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(MASTER_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    /* quota — ignora */
  }
}

/**
 * [N6] Migração one-shot: o campo thinkingLevel do master config (fonte de
 * verdade MORTA — decisão (c)) vira pref do modelo do diretor atual, e o
 * campo é removido do config. Idempotente por construção (segunda passada
 * não encontra o campo). Sem localStorage = no-op honesto.
 */
export function ensureThinkingMigration(): void {
  if (migrationAttempted) return;
  migrationAttempted = true;
  if (typeof localStorage === 'undefined') return;
  const cfg = readMasterConfigRaw();
  if (cfg === null) return;
  const legacy = cfg.thinkingLevel;
  if (legacy === undefined || legacy === null) return;

  const level = migrateLegacyLevel(String(legacy));
  const dir = cfg.mainDirector;
  if (dir !== null && typeof dir === 'object' && typeof dir.modelName === 'string' && dir.modelName !== '') {
    const key = prefKey(String(dir.provider || ''), dir.modelName, dir.customProviderId);
    try {
      if (localStorage.getItem(key) === null || localStorage.getItem(key) === '') {
        localStorage.setItem(key, JSON.stringify(level));
      }
    } catch {
      /* quota — a escolha não sobrevive, mas o campo morre igual (honesto) */
    }
  }
  delete cfg.thinkingLevel;
  writeMasterConfigRaw(cfg);
}

export function getThinkingLevelPref(
  provider: string,
  model: string,
  customProviderId?: string
): ThinkingLevel | undefined {
  if (typeof localStorage === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(prefKey(provider, model, customProviderId));
    if (raw === null || raw === '') return undefined;
    const parsed = JSON.parse(raw);
    if (parsed === 'off' || parsed === 'low' || parsed === 'high' || parsed === 'max') return parsed;
    return undefined;
  } catch {
    return undefined;
  }
}

export function setThinkingLevelPref(
  provider: string,
  model: string,
  level: ThinkingLevel,
  customProviderId?: string
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(prefKey(provider, model, customProviderId), JSON.stringify(level));
  } catch {
    /* quota — ignora */
  }
}

/** Nível efetivo de um modelo: pref individual ?? default global. Migra na 1ª chamada. */
export function getEffectiveThinkingLevel(
  provider: string,
  model: string,
  customProviderId?: string
): ThinkingLevel {
  ensureThinkingMigration();
  const pref = getThinkingLevelPref(provider, model, customProviderId);
  if (pref === undefined) return DEFAULT_THINKING_LEVEL;
  return pref;
}

/* ------------------------------------------------------------------ */
/* Avisos 1× por turno (degradação honesta — decisão (f) / N2)          */
/* ------------------------------------------------------------------ */

let pendingNotice: string | null = null;
const warnedKeys: Set<string> = new Set();

/** Início de cada turno do diretor: re-arma os avisos (1× POR TURNO). */
export function resetThinkingWarned(): void {
  warnedKeys.clear();
}

/** true somente na primeira ocorrência da chave neste turno. */
export function noteThinkingOnce(key: string): boolean {
  if (warnedKeys.has(key)) return false;
  warnedKeys.add(key);
  return true;
}

export function pushThinkingNotice(message: string): void {
  pendingNotice = message;
}

/** O runtime consome (e limpa) após cada chamada — vira passo honesto do agente. */
export function consumeThinkingNotice(): string | null {
  const n = pendingNotice;
  pendingNotice = null;
  return n;
}
