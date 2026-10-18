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
} from './providers';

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
}

export interface ChatResult {
  text: string;
  toolCalls: ChatToolCall[];
  finishReason: 'stop' | 'tool_calls' | 'length' | 'error';
  raw?: unknown;
  /** [t11] true quando a chamada foi interrompida pelo USUÁRIO (Parar) — não é erro. */
  aborted?: boolean;
}

export interface ChatRequestOptions {
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  /** [t11/P0] timeout hard da chamada em ms. Default: 120s (cloud) / 300s (Ollama). */
  timeoutMs?: number;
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

  return { protocol, baseUrl, apiKey, model: cfg.modelName };
}

/* ------------------------------------------------------------------ */
/* Chamada principal                                                   */
/* ------------------------------------------------------------------ */


/**
 * fetch normal no browser; no app desktop usa a ponte IPC (net:fetch) sem CORS
 * — necessário para conversar com Ollama e provedores localhost.
 *
 * [t11/P0] TIMEOUT OBRIGATÓRIO em ambos os caminhos (relato R1 do testador:
 * chat travado para sempre em "Pensando…" quando o provedor não responde):
 * - caminho bridge: repassa signal E timeoutMs ao main (net:fetch com
 *   AbortSignal.timeout — patch t6/t8 já aplicado no desktop/main.js);
 * - caminho browser: combina o signal do caller com o timeout default
 *   via AbortSignal.any quando disponível.
 */
async function fetchAnywhere(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const bridge = typeof window !== 'undefined' ? (window as any).galaxyDesktop : null;
  if (bridge?.isDesktop && typeof bridge.netFetch === 'function') {
    const headers: Record<string, string> = {};
    const h = init.headers as Record<string, string> | undefined;
    if (h) for (const k of Object.keys(h)) headers[k] = String(h[k]);

    // [t11] AbortSignal NÃO é serializável via IPC — nunca mandar o objeto.
    // Em vez disso: corrida no renderer entre a bridge e (a) o abort do
    // caller (botão Parar) e (b) um timeout LOCAL de dupla camada — se o
    // timeout do main (options.timeoutMs) falhar/regredir, este dispara.
    const bridgePromise: Promise<any> = bridge.netFetch(url, {
      method: init.method || 'POST',
      headers,
      body: typeof init.body === 'string' ? init.body : undefined,
      timeoutMs,
    });
    const res = await raceAbortTimeout(bridgePromise, init.signal, timeoutMs);
    return new Response(res.body || '', {
      status: res.status > 0 ? res.status : 502,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // caminho browser: fetch nativo + timeout combinado com o signal do caller
  const signal = combineSignals(init.signal, timeoutMs);
  return fetch(url, { ...init, signal });
}

/**
 * [t11/P0] Corrida: promise × abort do caller × timeout local.
 * Garante que o caller NUNCA fica pendurado esperando a bridge — o Parar
 * desbloqueia na hora e o timeout é aplicado em dupla camada (main + renderer).
 */
function raceAbortTimeout<T>(p: Promise<T>, signal: AbortSignal | undefined | null, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn();
    };
    const onAbort = () =>
      done(() => {
        const e = new Error('Requisição interrompida.');
        e.name = 'AbortError';
        reject(e);
      });
    const timer =
      timeoutMs > 0
        ? setTimeout(
            () =>
              done(() => {
                const e = new Error(`Tempo esgotado (${Math.round(timeoutMs / 1000)}s) sem resposta do provedor.`);
                e.name = 'TimeoutError';
                reject(e);
              }),
            timeoutMs
          )
        : null;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    if (signal?.aborted) return onAbort();
    signal?.addEventListener('abort', onAbort);
    p.then((v) => done(() => resolve(v))).catch((err) => done(() => reject(err)));
  });
}

/** Combina o signal do caller com um timeout hard; degrada com graça em runtimes antigos. */
function combineSignals(callerSignal: AbortSignal | undefined | null, timeoutMs: number): AbortSignal | undefined {
  if (timeoutMs <= 0) return callerSignal || undefined;
  const timeoutSignal: AbortSignal | undefined =
    typeof AbortSignal !== 'undefined' && typeof (AbortSignal as any).timeout === 'function'
      ? (AbortSignal as any).timeout(timeoutMs)
      : undefined;
  if (!timeoutSignal) return callerSignal || undefined;
  if (callerSignal && typeof (AbortSignal as any).any === 'function') {
    return (AbortSignal as any).any([callerSignal, timeoutSignal]);
  }
  return timeoutSignal;
}

export async function chatWithTools(
  cfg: SubAgentAPIConfig,
  messages: ChatMessageIn[],
  tools: ChatToolDef[],
  opts: ChatRequestOptions = {}
): Promise<ChatResult> {
  const ep = resolveEndpoint(cfg);
  if (!ep.model) {
    return { text: '', toolCalls: [], finishReason: 'error', raw: 'Nenhum modelo configurado.' };
  }
  if (!ep.baseUrl) {
    return { text: '', toolCalls: [], finishReason: 'error', raw: 'Nenhuma URL/endpoint configurado.' };
  }

  try {
    // [t11/P0] timeout hard obrigatório — sem isto o ThinkingCard gira para
    // sempre (relato R1). Default por protocolo, sobrescrevível via opts.timeoutMs.
    const timeoutMs =
      opts.timeoutMs && opts.timeoutMs > 0
        ? opts.timeoutMs
        : ep.protocol === 'ollama'
          ? DEFAULT_TIMEOUT_OLLAMA_MS
          : DEFAULT_TIMEOUT_CLOUD_MS;

    if (ep.protocol === 'anthropic') return await callAnthropic(ep, messages, tools, opts, timeoutMs);
    if (ep.protocol === 'gemini') return await callGemini(ep, messages, tools, opts, timeoutMs);
    if (ep.protocol === 'ollama') return await callOllama(ep, messages, tools, opts, timeoutMs);
    return await callOpenAICompatible(ep, messages, tools, opts, timeoutMs);
  } catch (e: any) {
    // [t11] distinguir INTERRUPÇÃO DO USUÁRIO (Parar) de timeout/falha:
    // abort não é erro — o runtime trata como fim de turno honesto.
    if (e?.name === 'AbortError') {
      return {
        text: '',
        toolCalls: [],
        finishReason: 'error',
        raw: 'Interrompido por você.',
        aborted: true,
      };
    }
    const isTimeout = e?.name === 'TimeoutError';
    return {
      text: '',
      toolCalls: [],
      finishReason: 'error',
      raw: isTimeout
        ? 'Tempo esgotado sem resposta do provedor. Verifique a conexão ou troque de modelo em Modelos & APIs.'
        : e?.message || String(e),
    };
  }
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

  const res = await fetchAnywhere(`${ep.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(ep.apiKey ? { Authorization: `Bearer ${ep.apiKey}` } : {}),
    },
    body: JSON.stringify(body),
    signal: opts.signal,
  }, timeoutMs);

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

  return {
    text: msg.content || '',
    toolCalls,
    finishReason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
    raw: json,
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
    messages: messages
      .filter((m) => m.role !== 'tool' || true)
      .map((m) => {
        if (m.role === 'tool') return { role: 'tool', content: m.content };
        if (m.role === 'assistant' && m.toolCalls?.length) {
          return { role: 'assistant', content: m.content || '' };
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

  const res = await fetchAnywhere(`${ep.baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: opts.signal,
  }, timeoutMs);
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

  return {
    text: msg.content || '',
    toolCalls,
    finishReason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
    raw: json,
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

  const res = await fetchAnywhere(`${ep.baseUrl}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': ep.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(body),
    signal: opts.signal,
  }, timeoutMs);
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

  return {
    text,
    toolCalls,
    finishReason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
    raw: json,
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
      // resposta de função vem como user com functionResponse (empacotamos no turno anterior abaixo)
      contents.push({
        role: 'user',
        parts: [
          {
            functionResponse: {
              name: m.toolCallId || 'tool',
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

  const res = await fetchAnywhere(
    `${ep.baseUrl}/models/${encodeURIComponent(ep.model)}:generateContent?key=${encodeURIComponent(ep.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: opts.signal,
    },
    timeoutMs
  );
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Gemini ${res.status}: ${err.slice(0, 300)}`);
  }

  const json = await res.json();
  const parts = json.candidates?.[0]?.content?.parts || [];
  const text = parts.filter((p: any) => p.text).map((p: any) => p.text).join('\n');
  const toolCalls: ChatToolCall[] = parts
    .filter((p: any) => p.functionCall)
    .map((p: any, i: number) => ({
      id: `gcall_${i}`,
      name: p.functionCall.name,
      arguments: p.functionCall.args || {},
    }));

  return {
    text,
    toolCalls,
    finishReason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
    raw: json,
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
