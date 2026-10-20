/**
 * GalaxyCut AI — Cliente LLM unificado (multi-provider, tool calling real).
 *
 * Suporta:
 * - OpenAI-compatible: OpenAI, DeepSeek, Groq, Mistral, OpenRouter, Ollama (/api/chat), custom
 * - Anthropic: /v1/messages (tools)
 * - Gemini: v1beta generateContent (functionDeclarations)
 *
 * Formato normalizado de entrada/saída para o agentRuntime.
 */

import {
  AIProvider,
  CustomProviderDefinition,
  SubAgentAPIConfig,
} from './types';
import {
  protocolOfProvider,
  baseUrlOfProvider,
  loadCustomProviders,
  PROVIDER_LABELS,
} from './providers';
// [t19] fetch único do app (a impl t11 deste arquivo foi promovida a
// src/lib/agent/netFetch.ts — timeout/race/signal em dupla camada seguem lá).
import { netFetch } from './netFetch';
// [t21/P1] thinking REAL: parâmetros nativos por protocolo (lib única) +
// override JSON versionado aplicado no bundle (docs/thinking-support.json).
import {
  thinkingParams,
  thinkingAttemptBodies,
  noteThinkingOnce,
  pushThinkingNotice,
  ThinkingLevel,
} from './thinkingLevels';
import './thinkingSupportData';
// [t20/J10] CONTADOR DE USO/CUSTO — ponto único de instrumentação (spec
// t16 v2 §4): este arquivo é o gargalo por onde TODA chamada passa
// (diretor, sub-agentes, plan mode — princípio 5: todo cérebro paga a
// mesma conta). Extratores por protocolo + store + tabela de preços são
// da etapa 1 (usageStore.ts) — o parser de usage mora LÁ, um por fato,
// disjunto do parser de pensamento da t21 (contrato A2×A3).
import {
  usageStore,
  extractUsageOpenAICompatible,
  extractUsageAnthropic,
  extractUsageGemini,
  extractUsageOllama,
  UsageStat,
  CallOutcome,
} from './usageStore';

/* ------------------------------------------------------------------ */
/* Tipos normalizados                                                  */
/* ------------------------------------------------------------------ */

export interface ChatToolDef {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, any>;
    required?: string[];
  };
}

export interface ChatToolCall {
  id: string;
  name: string;
  arguments: Record<string, any>;
}

export interface ChatMessageIn {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  /** chamadas de ferramenta feitas pelo assistente nesta mensagem */
  toolCalls?: ChatToolCall[];
  /** para role 'tool': id da chamada que originou o resultado */
  toolCallId?: string;
  /** [t43] para role 'tool': NOME da função que originou o resultado.
   * Gemini exige functionResponse.name === nome da função (mandávamos o
   * toolCallId "gcall_0" — o modelo não associava resposta a chamada e
   * agia como se a tool não tivesse retornado nada); Ollama usa tool_name
   * no mesmo papel. Sem isso, o payload rico de tools como
   * local_models_status se PERDIA no protocolo — a IA "não sabia" das coisas. */
  toolName?: string;
}

export interface ChatResult {
  text: string;
  toolCalls: ChatToolCall[];
  finishReason: 'stop' | 'tool_calls' | 'length' | 'error';
  raw?: unknown;
  /** [t11] true quando a chamada foi interrompida pelo USUÁRIO (Parar) — não é erro. */
  aborted?: boolean;
  /** [t21] pensamento REAL que o provedor devolveu (parser único extractReasoning —
   *  provenance measured, nunca sintético). Provedor não expõe → ausente. */
  reasoning?: string;
  /** [t21] tokens de raciocínio REPORTADOS pelo provedor — coluna INFORMATIVA
   *  (contrato t20: NUNCA multiplicador/soma por cima de completion_tokens). */
  reasoningTokens?: number;
  /** [t20/J10] uso reportado pelo provedor NESTA chamada — extraído pelo
   *  parser único por protocolo da usageStore (campos exatos da spec §4.2:
   *  prompt/completion/total/cached). DISJUNTO de reasoning/reasoningTokens
   *  (contrato A2×A3: um parser por fato). Provedor não reporta → ausente,
   *  nunca estimado (regra 1). */
  usage?: UsageStat;
}

export interface ChatRequestOptions {
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  /** [t11/P0] timeout hard da chamada em ms. Default: 120s (cloud) / 300s (Ollama). */
  timeoutMs?: number;
  /** [t21] nível de raciocínio NATIVO (irmão do timeoutMs do t11) — vira
   *  parâmetro real do protocolo; ausente = body inalterado (comportamento
   *  atual, zero risco p/ callers legados). */
  thinkingLevel?: ThinkingLevel;
}

/**
 * [t11/P0] Timeouts default (defaults por provedor do plano t5):
 * Ollama local pode estar frio (modelo carregando) → 300s;
 * provedores cloud respondem ou falham rápido → 120s.
 * Quem chama pode sobrescrever via opts.timeoutMs.
 */
const DEFAULT_TIMEOUT_CLOUD_MS = 120_000;
const DEFAULT_TIMEOUT_OLLAMA_MS = 300_000;

/* ------------------------------------------------------------------ */
/* Resolução de credenciais                                            */
/* ------------------------------------------------------------------ */

interface ResolvedEndpoint {
  protocol: 'openai-compatible' | 'anthropic' | 'gemini' | 'ollama';
  baseUrl: string;
  apiKey: string;
  model: string;
  /** [t21] provedor real + custom id — a capacidade de thinking é por provider:model. */
  provider: AIProvider;
  customProviderId?: string;
}

function resolveEndpoint(cfg: SubAgentAPIConfig): ResolvedEndpoint {
  const custom: CustomProviderDefinition | undefined =
    cfg.provider === 'custom'
      ? loadCustomProviders().find((p) => p.id === cfg.customProviderId)
      : undefined;

  const protocol = protocolOfProvider(cfg.provider, custom);

  // chave: config > custom storage > galaxycut_api_keys
  let apiKey = cfg.apiKey || custom?.apiKey || '';
  if (!apiKey && typeof localStorage !== 'undefined') {
    try {
      const keys = JSON.parse(localStorage.getItem('galaxycut_api_keys') || '{}');
      apiKey = keys[cfg.provider] || '';
    } catch {
      /* noop */
    }
  }

  let baseUrl: string;
  if (cfg.provider === 'custom') {
    baseUrl = (custom?.baseUrl || '').replace(/\/+$/, '');
  } else if (cfg.provider === 'ollama_local') {
    baseUrl = (apiKey || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  } else {
    baseUrl = baseUrlOfProvider(cfg.provider, '');
  }

  return { protocol, baseUrl, apiKey, model: cfg.modelName, provider: cfg.provider, customProviderId: cfg.customProviderId };
}

/* ------------------------------------------------------------------ */
/* Chamada principal                                                   */
/* ------------------------------------------------------------------ */

export async function chatWithTools(
  cfg: SubAgentAPIConfig,
  messages: ChatMessageIn[],
  tools: ChatToolDef[],
  opts: ChatRequestOptions = {}
): Promise<ChatResult> {
  // [t35/MC3] RUNTIME INTERNO DESLIGA com Diretor=Ponte (spec-modelcenter §3):
  // o cérebro externo dirige pela t30 — recusa honesta de CONFIGURAÇÃO, não de
  // rede. ANTES de resolveEndpoint (não há protocolo/base a resolver) e ANTES
  // da instrumentação do t20: chamada que não houve não entra na conta (mesmo
  // molde do config-error "Nenhum modelo configurado", §4 da spec t16 v2).
  // Uma porta só — cobre diretor, sub-agentes herdeiros, plan mode e chatSimple.
  if (cfg.provider === 'ponte') {
    return {
      text: '',
      toolCalls: [],
      finishReason: 'error',
      raw: '[ponte] Runtime interno desligado — o cérebro externo (Ponte) é quem dirige. Gere o bloco de pareamento em Modelos & APIs e cole no chat da sua IA-web.',
    };
  }
  const ep = resolveEndpoint(cfg);
  if (!ep.model) {
    return { text: '', toolCalls: [], finishReason: 'error', raw: 'Nenhum modelo configurado.' };
  }
  if (!ep.baseUrl) {
    return { text: '', toolCalls: [], finishReason: 'error', raw: 'Nenhuma URL/endpoint configurado.' };
  }

  // [t20/J10] instrumentação do GARGALO (spec §4): a chamada começa AQUI.
  // Latência, resultado, usage e tokens de pensamento (t21) são anotados
  // num ÚNICO sítio ao final — válido para diretor, sub-agentes e plan mode
  // (§7/Q3: o plano tem preço visível, nada de consumo invisível). Erros de
  // configuração acima NÃO contam: chamada que não houve não entra na conta.
  const startedAt = Date.now();

  let outcome: CallOutcome = 'success';
  let result: ChatResult;
  try {
    // [t11/P0] timeout hard obrigatório — sem isto o ThinkingCard gira para
    // sempre (relato R1). Default por protocolo, sobrescrevível via opts.timeoutMs.
    const timeoutMs =
      opts.timeoutMs && opts.timeoutMs > 0
        ? opts.timeoutMs
        : ep.protocol === 'ollama'
          ? DEFAULT_TIMEOUT_OLLAMA_MS
          : DEFAULT_TIMEOUT_CLOUD_MS;

    if (ep.protocol === 'anthropic') {
      result = await callAnthropic(ep, messages, tools, opts, timeoutMs);
    } else if (ep.protocol === 'gemini') {
      result = await callGemini(ep, messages, tools, opts, timeoutMs);
    } else if (ep.protocol === 'ollama') {
      result = await callOllama(ep, messages, tools, opts, timeoutMs);
    } else {
      result = await callOpenAICompatible(ep, messages, tools, opts, timeoutMs);
    }
  } catch (e: any) {
    // [t11] distinguir INTERRUPÇÃO DO USUÁRIO (Parar) de timeout/falha:
    // abort não é erro — o runtime trata como fim de turno honesto.
    if (e?.name === 'AbortError') {
      outcome = 'aborted';
      result = {
        text: '',
        toolCalls: [],
        finishReason: 'error',
        raw: 'Interrompido por você.',
        aborted: true,
      };
    } else {
      const isTimeout = e?.name === 'TimeoutError';
      outcome = isTimeout ? 'timeout' : 'error';
      result = {
        text: '',
        toolCalls: [],
        finishReason: 'error',
        raw: isTimeout
          ? 'Tempo esgotado sem resposta do provedor. Verifique a conexão ou troque de modelo em Modelos & APIs.'
          : e?.message || String(e),
      };
    }
  }

  // [t20/J10] toda chamada que passou pelo gargalo é anotada — com ou sem
  // usage reportado (a chamada/latência/resultado contam; tokens nunca são
  // inventados). reasoningTokens (t21) entra como coluna INFORMATIVA do
  // pensamento — nunca no custo (contrato EX2, anti-inflação por construção).
  usageStore.recordCall(ep.model, ep.provider, result.usage, outcome, Date.now() - startedAt, result.reasoningTokens);
  return result;
}

/** Chat simples sem ferramentas (sub-agentes, resumos). */
export async function chatSimple(
  cfg: SubAgentAPIConfig,
  systemPrompt: string,
  userPrompt: string,
  opts: ChatRequestOptions = {}
): Promise<string> {
  const res = await chatWithTools(
    cfg,
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    [],
    opts
  );
  if (res.finishReason === 'error') {
    throw new Error(String(res.raw));
  }
  return res.text;
}

/* ------------------------------------------------------------------ */
/* [t21] POST com degradação com graça (spec N2 + diretriz (f))          */
/* ------------------------------------------------------------------ */

/**
 * Se o provedor rejeitar o parâmetro de raciocínio (400), tenta o próximo
 * corpo da cadeia (thinkingAttemptBodies: com thinking → formato simples →
 * sem thinking). Nunca loopa: no máximo bodies.length tentativas, TODAS com
 * o mesmo timeout/abort (race do t11 intocado). Sem thinking no corpo →
 * corpo único → comportamento idêntico ao anterior.
 */
async function postJsonDegrading(
  url: string,
  headers: Record<string, string>,
  bodies: Record<string, unknown>[],
  signal: AbortSignal | undefined,
  timeoutMs: number,
  ep: ResolvedEndpoint
): Promise<{ res: Response; usedIndex: number }> {
  let res: Response | undefined;
  let usedIndex = 0;
  for (let i = 0; i < bodies.length; i++) {
    usedIndex = i;
    res = await netFetch(
      url,
      { method: 'POST', headers, body: JSON.stringify(bodies[i]), signal },
      timeoutMs
    );
    if (res.status !== 400) break;
  }
  // degradou de fato E a resposta é boa → aviso honesto 1× por turno/chave
  if (res !== undefined && res.ok === true && usedIndex > 0) {
    if (noteThinkingOnce(`${ep.provider}:${ep.model}`) === true) {
      const label = PROVIDER_LABELS[ep.provider] || ep.provider;
      const stripped = usedIndex === bodies.length - 1;
      pushThinkingNotice(
        stripped === true
          ? `Nota: ${label} rejeitou o parâmetro de raciocínio — enviei sem thinking nesta chamada. Se repetir, troque o nível em Modelos & APIs.`
          : `Nota: ${label} não aceita o nível de raciocínio escolhido — enviei com o formato simples que o modelo aceita.`
      );
    }
  }
  return { res: res as Response, usedIndex };
}

/* ------------------------------------------------------------------ */
/* [t21] Extração honesta do pensamento REAL (não-streaming)           */
/* ------------------------------------------------------------------ */

export interface ExtractedReasoning {
  /** Texto de raciocínio que o provedor DE FATO devolveu (c1: provenance
   *  measured — zero pensamento sintético, família t12/t13 morta). */
  reasoning?: string;
  /** Tokens REPORTADOS pelo provedor; sem report → ausente (nunca estimado). */
  reasoningTokens?: number;
}

/**
 * UM PARSER POR FATO (contrato t20×t21): esta função é a fonte ÚNICA do
 * pensamento do modelo. Regiões do response disjuntas do usage (EX3/N5):
 * este parser nunca toca prompt/completion tokens — o parser de usage da
 * t20 lê o raw intacto.
 */
export function extractReasoning(protocol: 'openai-compatible' | 'anthropic' | 'gemini' | 'ollama', json: any): ExtractedReasoning {
  const out: ExtractedReasoning = {};
  if (json === null || json === undefined || typeof json !== 'object') return out;

  if (protocol === 'anthropic') {
    // blocos type:'thinking' (extended thinking) — texto que streamaria como
    // thinking_delta no modo stream, aqui chega inteiro (não-streaming)
    const blocks = Array.isArray(json.content) === true ? json.content : [];
    const text = blocks
      .filter((b: any) => b.type === 'thinking')
      .map((b: any) => (typeof b.thinking === 'string' ? b.thinking : ''))
      .filter((t: string) => t !== '')
      .join('\n');
    if (text !== '') out.reasoning = text;
    // Anthropic não reporta contagem separada (output_tokens já inclui o
    // pensamento) — ausência honesta, nunca estimada.
    return out;
  }

  if (protocol === 'gemini') {
    // parts com thought:true (includeThoughts) + usageMetadata.thoughtsTokenCount
    const parts = json.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts) === true) {
      const thought = parts
        .filter((p: any) => p.thought === true && typeof p.text === 'string')
        .map((p: any) => p.text)
        .filter((t: string) => t !== '')
        .join('\n');
      if (thought !== '') out.reasoning = thought;
    }
    const tt = json.usageMetadata?.thoughtsTokenCount;
    if (typeof tt === 'number') out.reasoningTokens = tt;
    return out;
  }

  if (protocol === 'ollama') {
    // campo message.thinking (think: true, não-streaming)
    const t = json.message?.thinking;
    if (typeof t === 'string' && t !== '') out.reasoning = t;
    return out;
  }

  // openai-compatible: deepseek-reasoner (reasoning_content), OpenRouter
  // (message.reasoning); o-series não devolve texto — só tokens contados
  // (usage.completion_tokens_details.reasoning_tokens)
  const msg = json.choices?.[0]?.message;
  if (typeof msg === 'object' && msg !== null) {
    if (typeof msg.reasoning_content === 'string' && msg.reasoning_content !== '') {
      out.reasoning = msg.reasoning_content;
    } else if (typeof msg.reasoning === 'string' && msg.reasoning !== '') {
      out.reasoning = msg.reasoning;
    }
  }
  const rt = json.usage?.completion_tokens_details?.reasoning_tokens;
  if (typeof rt === 'number') out.reasoningTokens = rt;
  return out;
}

/* ------------------------------------------------------------------ */
/* OpenAI-compatible                                                   */
/* ------------------------------------------------------------------ */

async function callOpenAICompatible(
  ep: ResolvedEndpoint,
  messages: ChatMessageIn[],
  tools: ChatToolDef[],
  opts: ChatRequestOptions,
  timeoutMs: number
): Promise<ChatResult> {
  const body: Record<string, unknown> = {
    model: ep.model,
    messages: messages.map(toOpenAIMessage),
    temperature: opts.temperature ?? 0.3,
    max_tokens: opts.maxTokens ?? 4096,
  };
  if (tools.length > 0) {
    body.tools = tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    }));
    body.tool_choice = 'auto';
  }

  // [t21] parâmetro NATIVO de raciocínio (lib única) + cadeia de degradação
  const thinking = thinkingParams(ep.protocol, ep.provider, ep.model, opts.thinkingLevel, ep.customProviderId);
  const bodies = thinkingAttemptBodies(ep.protocol, body, thinking);

  const { res } = await postJsonDegrading(
    `${ep.baseUrl}/chat/completions`,
    {
      'Content-Type': 'application/json',
      ...(ep.apiKey ? { Authorization: `Bearer ${ep.apiKey}` } : {}),
    },
    bodies,
    opts.signal,
    timeoutMs,
    ep
  );

  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`API ${res.status}: ${err.slice(0, 300)}`);
  }

  const json = await res.json();
  const choice = json.choices?.[0];
  const msg = choice?.message || {};
  const toolCalls: ChatToolCall[] = (msg.tool_calls || []).map((tc: any, i: number) => ({
    id: tc.id || `call_${i}`,
    name: tc.function?.name,
    arguments: safeParseJSON(tc.function?.arguments) || {},
  }));
  const thought = extractReasoning('openai-compatible', json);

  return {
    text: msg.content || '',
    toolCalls,
    finishReason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
    raw: json,
    reasoning: thought.reasoning,
    reasoningTokens: thought.reasoningTokens,
    // [t20] parser único de usage por protocolo (usageStore, campos exatos §4.2)
    usage: extractUsageOpenAICompatible(json),
  };
}

function toOpenAIMessage(m: ChatMessageIn): any {
  if (m.role === 'tool') {
    return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
  }
  if (m.role === 'assistant' && m.toolCalls?.length) {
    return {
      role: 'assistant',
      content: m.content || null,
      tool_calls: m.toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
      })),
    };
  }
  return { role: m.role, content: m.content };
}

/* ------------------------------------------------------------------ */
/* Ollama nativo (/api/chat)                                           */
/* ------------------------------------------------------------------ */

async function callOllama(
  ep: ResolvedEndpoint,
  messages: ChatMessageIn[],
  tools: ChatToolDef[],
  opts: ChatRequestOptions,
  timeoutMs: number
): Promise<ChatResult> {
  const body: Record<string, unknown> = {
    model: ep.model,
    // [t43] histórico ÍNTEGRO: o assistant com tool_calls é preservado (a
    // chamada constava do lado de lá) e o resultado da tool leva tool_name —
    // antes o turno de chamada era achatado pra content vazio e o resultado
    // ficava órfão: modelos Ollama não associavam resposta a chamada nenhuma.
    messages: messages.map((m) => {
      if (m.role === 'tool') {
        return {
          role: 'tool',
          content: m.content,
          ...(m.toolName ? { tool_name: m.toolName } : {}),
        };
      }
      if (m.role === 'assistant' && m.toolCalls?.length) {
        return {
          role: 'assistant',
          content: m.content || '',
          tool_calls: m.toolCalls.map((tc) => ({
            function: { name: tc.name, arguments: tc.arguments },
          })),
        };
      }
      return { role: m.role, content: m.content };
    }),
    stream: false,
    options: { temperature: opts.temperature ?? 0.3 },
  };
  if (tools.length > 0) {
    body.tools = tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    }));
  }

  // [t21] campo think nativo (lib única) + degradação string→boolean→ausente
  const thinking = thinkingParams(ep.protocol, ep.provider, ep.model, opts.thinkingLevel, ep.customProviderId);
  const bodies = thinkingAttemptBodies(ep.protocol, body, thinking);

  const { res } = await postJsonDegrading(
    `${ep.baseUrl}/api/chat`,
    { 'Content-Type': 'application/json' },
    bodies,
    opts.signal,
    timeoutMs,
    ep
  );
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Ollama ${res.status}: ${err.slice(0, 300)}`);
  }

  const json = await res.json();
  const msg = json.message || {};
  const toolCalls: ChatToolCall[] = (msg.tool_calls || []).map((tc: any, i: number) => ({
    id: tc.id || `call_${i}`,
    name: tc.function?.name,
    arguments: safeParseJSON(tc.function?.arguments) || {},
  }));
  const thought = extractReasoning('ollama', json);

  return {
    text: msg.content || '',
    toolCalls,
    finishReason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
    raw: json,
    reasoning: thought.reasoning,
    reasoningTokens: thought.reasoningTokens,
    // [t20] prompt_eval_count/eval_count no topo (parser único §4.2)
    usage: extractUsageOllama(json),
  };
}

/* ------------------------------------------------------------------ */
/* Anthropic                                                           */
/* ------------------------------------------------------------------ */

async function callAnthropic(
  ep: ResolvedEndpoint,
  messages: ChatMessageIn[],
  tools: ChatToolDef[],
  opts: ChatRequestOptions,
  timeoutMs: number
): Promise<ChatResult> {
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');

  const converted: any[] = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'tool') {
      converted.push({
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: m.toolCallId,
            content: m.content,
          },
        ],
      });
    } else if (m.role === 'assistant' && m.toolCalls?.length) {
      converted.push({
        role: 'assistant',
        content: [
          ...(m.content ? [{ type: 'text', text: m.content }] : []),
          ...m.toolCalls.map((tc) => ({
            type: 'tool_use',
            id: tc.id,
            name: tc.name,
            input: tc.arguments,
          })),
        ],
      });
    } else {
      converted.push({ role: m.role, content: m.content });
    }
  }

  const body: Record<string, unknown> = {
    model: ep.model,
    max_tokens: opts.maxTokens ?? 4096,
    temperature: opts.temperature ?? 0.3,
    messages: converted,
  };
  if (system) body.system = system;
  if (tools.length > 0) {
    body.tools = tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters,
    }));
  }

  // [t21] bloco thinking.budget_tokens nativo (lib única) + degradação
  const thinking = thinkingParams(ep.protocol, ep.provider, ep.model, opts.thinkingLevel, ep.customProviderId);
  const bodies = thinkingAttemptBodies(ep.protocol, body, thinking);

  const { res } = await postJsonDegrading(
    `${ep.baseUrl}/messages`,
    {
      'Content-Type': 'application/json',
      'x-api-key': ep.apiKey,
      'anthropic-version': '2023-06-01',
    },
    bodies,
    opts.signal,
    timeoutMs,
    ep
  );
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Anthropic ${res.status}: ${err.slice(0, 300)}`);
  }

  const json = await res.json();
  const blocks = json.content || [];
  const text = blocks.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n');
  const toolCalls: ChatToolCall[] = blocks
    .filter((b: any) => b.type === 'tool_use')
    .map((b: any) => ({ id: b.id, name: b.name, arguments: b.input || {} }));
  const thought = extractReasoning('anthropic', json);

  return {
    text,
    toolCalls,
    finishReason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
    raw: json,
    reasoning: thought.reasoning,
    reasoningTokens: thought.reasoningTokens,
    // [t20] input/output/cache_read_input_tokens (parser único §4.2)
    usage: extractUsageAnthropic(json),
  };
}

/* ------------------------------------------------------------------ */
/* Google Gemini                                                       */
/* ------------------------------------------------------------------ */

async function callGemini(
  ep: ResolvedEndpoint,
  messages: ChatMessageIn[],
  tools: ChatToolDef[],
  opts: ChatRequestOptions,
  timeoutMs: number
): Promise<ChatResult> {
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');

  const contents: any[] = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'tool') {
      // resposta de função vem como user com functionResponse.
      // [t43] o name é o NOME DA FUNÇÃO (Gemini casa functionResponse com a
      // functionCall pelo nome — pelo id "gcall_0" ele nunca casa e o
      // resultado era ignorado pelo modelo).
      contents.push({
        role: 'user',
        parts: [
          {
            functionResponse: {
              name: m.toolName || 'tool',
              response: { result: m.content },
            },
          },
        ],
      });
    } else if (m.role === 'assistant' && m.toolCalls?.length) {
      contents.push({
        role: 'model',
        parts: [
          ...(m.content ? [{ text: m.content }] : []),
          ...m.toolCalls.map((tc) => ({
            functionCall: { name: tc.name, args: tc.arguments },
          })),
        ],
      });
    } else {
      contents.push({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] });
    }
  }

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: opts.temperature ?? 0.3,
      maxOutputTokens: opts.maxTokens ?? 4096,
    },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (tools.length > 0) {
    body.tools = [
      {
        functionDeclarations: tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: geminiSchema(t.parameters),
        })),
      },
    ];
  }

  // [t21] thinkingConfig nativo (lib única) + degradação
  const thinking = thinkingParams(ep.protocol, ep.provider, ep.model, opts.thinkingLevel, ep.customProviderId);
  const bodies = thinkingAttemptBodies(ep.protocol, body, thinking);

  const { res } = await postJsonDegrading(
    `${ep.baseUrl}/models/${encodeURIComponent(ep.model)}:generateContent?key=${encodeURIComponent(ep.apiKey)}`,
    { 'Content-Type': 'application/json' },
    bodies,
    opts.signal,
    timeoutMs,
    ep
  );
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Gemini ${res.status}: ${err.slice(0, 300)}`);
  }

  const json = await res.json();
  const parts = json.candidates?.[0]?.content?.parts || [];
  // [t21] thoughts (thought:true) NÃO vazam pro texto principal — vivem no
  // bloco de pensamento (parser único); texto = só partes normais
  const text = parts.filter((p: any) => p.text && p.thought !== true).map((p: any) => p.text).join('\n');
  const toolCalls: ChatToolCall[] = parts
    .filter((p: any) => p.functionCall)
    .map((p: any, i: number) => ({
      id: `gcall_${i}`,
      name: p.functionCall.name,
      arguments: p.functionCall.args || {},
    }));
  const thought = extractReasoning('gemini', json);

  return {
    text,
    toolCalls,
    finishReason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
    raw: json,
    reasoning: thought.reasoning,
    reasoningTokens: thought.reasoningTokens,
    // [t20] usageMetadata.prompt/candidates/totalTokenCount (parser único §4.2;
    // thoughtsTokenCount fica FORA — fato do parser da t21, contrato)
    usage: extractUsageGemini(json),
  };
}

/** Gemini não aceita type: 'object' com properties direto — adapta. */
function geminiSchema(schema: any): any {
  if (!schema || typeof schema !== 'object') return { type: 'OBJECT', properties: {} };
  const out: any = { type: 'OBJECT', properties: {} };
  for (const [k, v] of Object.entries(schema.properties || {})) {
    const vv: any = v as any;
    out.properties[k] = {
      type: String(vv.type || 'string').toUpperCase(),
      description: vv.description || undefined,
    };
  }
  if (schema.required) out.required = schema.required;
  return out;
}

/* ------------------------------------------------------------------ */
/* Util                                                                */
/* ------------------------------------------------------------------ */

function safeParseJSON(s: string | undefined): Record<string, any> | null {
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
