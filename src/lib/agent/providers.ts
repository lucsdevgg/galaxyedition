/**
 * GalaxyCut AI — Provedores: cliente real de listagem/teste de modelos
 * e armazenamento de provedores personalizados (Adicionar Provedor).
 *
 * Nada de simulação: cada chamada aqui vai na API do provedor.
 */

import {
  AIProvider,
  CustomProviderDefinition,
  CustomProviderProtocol,
  ProviderModelCatalogItem,
} from './types';

/* ------------------------------------------------------------------ */
/* Endpoints base por provedor                                         */
/* ------------------------------------------------------------------ */

export const PROVIDER_BASE_URLS: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  deepseek: 'https://api.deepseek.com/v1',
  groq: 'https://api.groq.com/openai/v1',
  mistral: 'https://api.mistral.ai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  ollama_local: 'http://127.0.0.1:11434',
};

export const PROVIDER_LABELS: Record<string, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic Claude',
  gemini: 'Google Gemini',
  deepseek: 'DeepSeek',
  groq: 'Groq Cloud',
  mistral: 'Mistral AI',
  openrouter: 'OpenRouter',
  ollama_local: 'Ollama (Local)',
};

export function protocolOfProvider(provider: AIProvider, custom?: CustomProviderDefinition): CustomProviderProtocol {
  if (provider === 'custom') return custom?.protocol || 'openai-compatible';
  if (provider === 'anthropic') return 'anthropic';
  if (provider === 'gemini') return 'gemini';
  if (provider === 'ollama_local') return 'ollama';
  return 'openai-compatible';
}

export function baseUrlOfProvider(
  provider: AIProvider,
  apiKeyOrEndpoint: string,
  custom?: CustomProviderDefinition
): string {
  if (provider === 'custom') return (custom?.baseUrl || apiKeyOrEndpoint || '').replace(/\/+$/, '');
  if (provider === 'ollama_local') return (apiKeyOrEndpoint || PROVIDER_BASE_URLS.ollama_local).replace(/\/+$/, '');
  return PROVIDER_BASE_URLS[provider] || apiKeyOrEndpoint.replace(/\/+$/, '');
}

/* ------------------------------------------------------------------ */
/* Provedores personalizados (localStorage)                             */
/* ------------------------------------------------------------------ */

const CUSTOM_PROVIDERS_KEY = 'galaxycut_custom_providers';

export function loadCustomProviders(): CustomProviderDefinition[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_PROVIDERS_KEY);
    return raw ? (JSON.parse(raw) as CustomProviderDefinition[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomProviders(list: CustomProviderDefinition[]): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_PROVIDERS_KEY, JSON.stringify(list));
  } catch {
    /* quota — ignora */
  }
}

export function upsertCustomProvider(def: CustomProviderDefinition): CustomProviderDefinition[] {
  const list = loadCustomProviders();
  const idx = list.findIndex((p) => p.id === def.id);
  if (idx >= 0) list[idx] = def;
  else list.push(def);
  saveCustomProviders(list);
  return list;
}

export function deleteCustomProvider(id: string): CustomProviderDefinition[] {
  const list = loadCustomProviders().filter((p) => p.id !== id);
  saveCustomProviders(list);
  return list;
}

export function findCustomProvider(id: string | undefined): CustomProviderDefinition | undefined {
  if (!id) return undefined;
  return loadCustomProviders().find((p) => p.id === id);
}


/* ------------------------------------------------------------------ */
/* Fetch que funciona no desktop (sem CORS) e no browser               */
/* ------------------------------------------------------------------ */

/**
 * fetch normal no browser; no app desktop usa a ponte IPC (net:fetch),
 * que não sofre restrição de CORS — resolve Ollama e hosts locais.
 */
async function fetchAnywhere(url: string, init?: RequestInit): Promise<Response> {
  const bridge = typeof window !== 'undefined' ? (window as any).galaxyDesktop : null;
  if (bridge?.isDesktop && typeof bridge.netFetch === 'function') {
    const res = await bridge.netFetch(url, {
      method: init?.method || 'GET',
      headers: (init?.headers as Record<string, string>) || {},
      body: typeof init?.body === 'string' ? init.body : init?.body ? String(init.body) : undefined,
    });
    return new Response(res.body || '', {
      status: res.status > 0 ? res.status : 502,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return fetch(url, init);
}

/* ------------------------------------------------------------------ */
/* Listagem REAL de modelos                                            */
/* ------------------------------------------------------------------ */

export interface ProviderModelFetch {
  ok: boolean;
  models: { id: string; name?: string; ownedBy?: string }[];
  error?: string;
}

/**
 * Busca a lista de modelos disponível na CONTA do usuário.
 * Serve também como teste de conexão real: se listar, a chave funciona.
 */
export async function fetchProviderModels(opts: {
  provider: AIProvider;
  apiKeyOrEndpoint: string;
  customProvider?: CustomProviderDefinition;
}): Promise<ProviderModelFetch> {
  const { provider, apiKeyOrEndpoint, customProvider } = opts;
  const key = (apiKeyOrEndpoint || '').trim();
  const protocol = protocolOfProvider(provider, customProvider);
  const base = baseUrlOfProvider(provider, key, customProvider);

  if (!base && !(provider === 'gemini' && key)) {
    return { ok: false, models: [], error: 'Configure a chave ou o endpoint antes de listar.' };
  }

  try {
    if (protocol === 'ollama') {
      const res = await fetchAnywhere(`${base}/api/tags`);
      if (!res.ok) return { ok: false, models: [], error: `Ollama respondeu ${res.status}` };
      const json = await res.json();
      return {
        ok: true,
        models: (json.models || []).map((m: any) => ({
          id: m.name || m.model,
          name: m.name,
          ownedBy: m.details?.family,
        })),
      };
    }

    if (protocol === 'anthropic') {
      const res = await fetchAnywhere(`${base}/models`, {
        headers: {
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
      });
      if (!res.ok) {
        const err = await res.text().catch(() => '');
        return { ok: false, models: [], error: `Anthropic ${res.status}: ${sliceErr(err)}` };
      }
      const json = await res.json();
      return {
        ok: true,
        models: (json.data || []).map((m: any) => ({ id: m.id, name: m.display_name })),
      };
    }

    if (protocol === 'gemini') {
      const res = await fetchAnywhere(`${base}/models?key=${encodeURIComponent(key)}`);
      if (!res.ok) {
        const err = await res.text().catch(() => '');
        return { ok: false, models: [], error: `Gemini ${res.status}: ${sliceErr(err)}` };
      }
      const json = await res.json();
      return {
        ok: true,
        models: (json.models || [])
          .filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent'))
          .map((m: any) => ({
            id: String(m.name || '').replace(/^models\//, ''),
            name: m.displayName,
          })),
      };
    }

    // OpenAI-compatible: OpenAI, DeepSeek, Groq, Mistral, OpenRouter, custom
    const res = await fetchAnywhere(`${base}/models`, {
      headers: key ? { Authorization: `Bearer ${key}` } : {},
    });
    if (!res.ok) {
      const err = await res.text().catch(() => '');
      return { ok: false, models: [], error: `API ${res.status}: ${sliceErr(err)}` };
    }
    const json = await res.json();
    const list = Array.isArray(json) ? json : json.data || [];
    return {
      ok: true,
      models: list
        .map((m: any) => ({ id: m.id || m.name, name: m.name, ownedBy: m.owned_by }))
        .filter((m: { id: string }) => !!m.id),
    };
  } catch (e: any) {
    return {
      ok: false,
      models: [],
      error: e?.message?.includes('Failed to fetch')
        ? protocol === 'ollama'
          ? 'Não foi possível conectar ao Ollama. Confira: (1) o Ollama está rodando? (ollama serve); (2) liberar o app: rode o servidor com OLLAMA_ORIGINS=* para permitir o acesso; (3) o endpoint está certo (padrão http://127.0.0.1:11434). No app desktop a conexão é feita sem CORS automaticamente.'
          : 'Não foi possível conectar (endpoint inacessível ou CORS bloqueado pelo provedor).'
        : e?.message || 'Erro de rede.',
    };
  }
}

function sliceErr(err: string): string {
  try {
    const parsed = JSON.parse(err);
    return parsed?.error?.message || err;
  } catch {
    /* não é JSON */
  }
  return err.slice(0, 140);
}

/** Converte a resposta da API em itens de catálogo do app. */
export function apiModelsToCatalogItems(
  fetched: { id: string; name?: string; ownedBy?: string }[],
  provider: AIProvider,
  customProviderId?: string
): ProviderModelCatalogItem[] {
  return fetched.map((m) => ({
    id: m.id,
    name: m.name || m.id,
    provider,
    customProviderId,
    contextWindow: m.ownedBy ? `por ${m.ownedBy}` : 'da sua conta',
    category: 'api' as const,
    badge: 'API',
    description: 'Modelo listado diretamente da sua conta neste provedor.',
    fromApi: true,
  }));
}
