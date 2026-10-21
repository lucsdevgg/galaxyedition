'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  AIProvider,
  CustomProviderDefinition,
  CustomProviderProtocol,
  ProviderModelCatalogItem,
} from '@/lib/agent/types';
import { getModelsForProvider, subAgentRouter } from '@/lib/agent/subAgentRouter';
import {
  loadCustomProviders,
  upsertCustomProvider,
  deleteCustomProvider,
  fetchProviderModels,
  apiModelsToCatalogItems,
  PROVIDER_BASE_URLS,
} from '@/lib/agent/providers';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import {
  Check,
  ArrowRight,
  Search,
  Plus,
  RefreshCw,
  Trash2,
  Key,
  Server,
  AlertCircle,
  Loader2,
} from 'lucide-react';

interface ModelProvisioningWizardProps {
  onComplete: () => void;
  isInitialSetup?: boolean;
}

type FetchState = {
  status: 'idle' | 'loading' | 'ok' | 'error';
  models: ProviderModelCatalogItem[];
  error?: string;
};

const PROTOCOL_LABELS: Record<CustomProviderProtocol, string> = {
  'openai-compatible': 'OpenAI-compatible (/v1/models, /v1/chat/completions)',
  anthropic: 'Anthropic (/v1/messages)',
  gemini: 'Google Gemini (v1beta)',
  ollama: 'Ollama (/api/chat)',
};

export function ModelProvisioningWizard({ onComplete, isInitialSetup = true }: ModelProvisioningWizardProps) {
  const [selectedProvider, setSelectedProvider] = useState<AIProvider>('deepseek');
  const [selectedCustomId, setSelectedCustomId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [apiKeys, setApiKeys] = useState<Record<string, string>>({
    openai: '',
    anthropic: '',
    gemini: '',
    deepseek: '',
    groq: '',
    mistral: '',
    openrouter: '',
    ollama_local: 'http://127.0.0.1:11434',
  });

  const [customProviders, setCustomProviders] = useState<CustomProviderDefinition[]>([]);
  const [fetchState, setFetchState] = useState<Record<string, FetchState>>({});
  const [showAddProvider, setShowAddProvider] = useState(false);

  const [primaryModel, setPrimaryModel] = useState<{
    provider: AIProvider;
    customProviderId?: string;
    modelId: string;
  }>({ provider: 'deepseek', modelId: '' });

  /* ---------------- persistência ---------------- */

  useEffect(() => {
    try {
      setCustomProviders(loadCustomProviders());
      const savedKeys = localStorage.getItem('galaxycut_api_keys');
      if (savedKeys) setApiKeys((prev) => ({ ...prev, ...JSON.parse(savedKeys) }));

      const savedConfig = localStorage.getItem('galaxycut_agent_master_config');
      if (savedConfig) {
        const parsed = JSON.parse(savedConfig);
        if (parsed.mainDirector?.modelName) {
          setPrimaryModel({
            provider: parsed.mainDirector.provider,
            customProviderId: parsed.mainDirector.customProviderId,
            modelId: parsed.mainDirector.modelName,
          });
          setSelectedProvider(parsed.mainDirector.provider);
          setSelectedCustomId(parsed.mainDirector.customProviderId || null);
        }
      }
    } catch (e) {
      console.warn('Erro ao carregar configurações:', e);
    }
  }, []);

  const currentKey = () => {
    if (selectedProvider === 'custom') {
      const cp = customProviders.find((p) => p.id === selectedCustomId);
      return cp?.apiKey || '';
    }
    return apiKeys[selectedProvider] || '';
  };

  const setKeyFor = (provider: AIProvider, value: string) => {
    if (provider === 'custom') {
      setCustomProviders((prev) =>
        prev.map((p) => (p.id === selectedCustomId ? { ...p, apiKey: value } : p))
      );
    } else {
      setApiKeys((prev) => ({ ...prev, [provider]: value }));
    }
  };

  const providerKey = (p: AIProvider, customId?: string | null) =>
    p === 'custom' ? `custom:${customId || 'none'}` : p;

  /* ---------------- listagem real da conta ---------------- */

  const loadAccountModels = useCallback(
    async (provider: AIProvider, customId?: string | null, opts?: { silent?: boolean }) => {
      const key = providerKey(provider, customId);
      const custom = provider === 'custom' ? customProviders.find((p) => p.id === customId) : undefined;
      const apiKeyOrEndpoint =
        provider === 'custom'
          ? custom?.apiKey || ''
          : provider === 'ollama_local'
          ? apiKeys.ollama_local
          : apiKeys[provider] || '';

      if (!apiKeyOrEndpoint && provider !== 'ollama_local') {
        setFetchState((prev) => ({
          ...prev,
          [key]: { status: 'idle', models: [] },
        }));
        return;
      }

      setFetchState((prev) => ({
        ...prev,
        [key]: { status: 'loading', models: prev[key]?.models || [] },
      }));

      const res = await fetchProviderModels({
        provider,
        apiKeyOrEndpoint,
        customProvider: custom,
      });

      setFetchState((prev) => ({
        ...prev,
        [key]: res.ok
          ? { status: 'ok', models: apiModelsToCatalogItems(res.models, provider, custom?.id) }
          : { status: 'error', models: [], error: res.error },
      }));

      // cache dos IDs no provedor personalizado
      if (res.ok && provider === 'custom' && custom) {
        const updated = upsertCustomProvider({
          ...custom,
          cachedModelIds: res.models.map((m) => m.id),
        });
        setCustomProviders(loadCustomProviders());
        void updated;
      }
    },
    [apiKeys, customProviders]
  );

  // ao trocar de provedor: tenta carregar a lista da conta automaticamente
  useEffect(() => {
    loadAccountModels(selectedProvider, selectedCustomId, { silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProvider, selectedCustomId]);

  /* ---------------- concluir ---------------- */

  const handleSaveAndContinue = () => {
    try {
      // persiste chaves (nativas + custom já salvos no upsert)
      const nativeKeys = { ...apiKeys };
      localStorage.setItem('galaxycut_api_keys', JSON.stringify(nativeKeys));
      localStorage.setItem('galaxycut_ai_configured', 'true');

      const directorConfig: Record<string, unknown> = {
        mainDirector: {
          role: 'director',
          provider: primaryModel.provider,
          customProviderId: primaryModel.customProviderId,
          modelName: primaryModel.modelId,
          apiKey: currentKeyFor(primaryModel),
          enabled: true,
        },
        // [t21] thinkingLevel não é mais campo do master config: a escolha
        // vive por provider:model (thinkingLevels) com default high.
      };

      const existing = localStorage.getItem('galaxycut_agent_master_config');
      const existingParsed = existing ? JSON.parse(existing) : {};
      localStorage.setItem(
        'galaxycut_agent_master_config',
        JSON.stringify({ ...existingParsed, ...directorConfig })
      );
    } catch {
      /* noop */
    }
    onComplete();
  };

  const currentKeyFor = (m: { provider: AIProvider; customProviderId?: string }) => {
    if (m.provider === 'custom') {
      return customProviders.find((p) => p.id === m.customProviderId)?.apiKey || '';
    }
    return apiKeys[m.provider] || '';
  };

  /* ---------------- listas de modelos ---------------- */

  const activeFetch = fetchState[providerKey(selectedProvider, selectedCustomId)] || {
    status: 'idle' as const,
    models: [],
  };

  const accountModels = (activeFetch.models || []).filter((m) =>
    matchesQuery(m, searchQuery)
  );

  const suggestions = getModelsForProvider(
    selectedProvider,
    searchQuery,
    selectedProvider === 'custom'
      ? customProviders.find((p) => p.id === selectedCustomId)
      : undefined
  ).filter((m) => !accountModels.some((a) => a.id === m.id));

  const isOllama = selectedProvider === 'ollama_local';
  const isCustom = selectedProvider === 'custom';
  const customSelected = customProviders.find((p) => p.id === selectedCustomId);

  const providerName = isCustom
    ? customSelected?.name || 'Provedor personalizado'
    : NATIVE_PROVIDERS.find((p) => p.id === selectedProvider)?.name || '';

  /* ---------------- render ---------------- */

  return (
    <div className="flex flex-col h-screen w-screen bg-[var(--s0)] text-[var(--t1)] font-sans select-none overflow-hidden">
      {/* Top Navbar */}
      <header className="h-14 border-b border-[var(--b1)] bg-[var(--s0)] px-6 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-md bg-[var(--gc-blue)] flex items-center justify-center">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 24 V 10 M 15 24 V 4 M 10 24 v-9 M 5 24 V 8" transform="scale(0.85) translate(2, 0)" />
            </svg>
          </div>
          <span className="text-[15px] font-semibold tracking-tight">GalaxyCut AI</span>
          <span className="text-[var(--b2)]">·</span>
          <span className="text-sm text-[var(--t2)]">Provedores e Modelos</span>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={handleSaveAndContinue}
            className="px-4 py-1.5 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white text-sm font-medium transition-colors flex items-center gap-1.5"
          >
            <span>Concluir Configuração</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main 2-Column Container */}
      <main className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* Left Column: Providers List */}
        <div className="col-span-4 border-r border-[var(--b1)] bg-[var(--s1)] p-4 overflow-y-auto space-y-1 timeline-scroll">
          <span className="text-xs font-medium text-[var(--t2)] px-3 block mb-2">
            Provedores
          </span>

          {NATIVE_PROVIDERS.map((prov) => (
            <ProviderRow
              key={prov.id}
              name={prov.name}
              desc={prov.desc}
              selected={selectedProvider === prov.id}
              isPrimary={primaryModel.provider === prov.id}
              onClick={() => {
                setSelectedProvider(prov.id);
                setSelectedCustomId(null);
                setSearchQuery('');
              }}
            />
          ))}

          {customProviders.length > 0 && (
            <span className="text-xs font-medium text-[var(--t2)] px-3 block mb-2 mt-4">
              Seus provedores
            </span>
          )}
          {customProviders.map((cp) => (
            <ProviderRow
              key={cp.id}
              name={cp.name}
              desc={`Personalizado · ${cp.protocol}`}
              selected={selectedProvider === 'custom' && selectedCustomId === cp.id}
              isPrimary={primaryModel.provider === 'custom' && primaryModel.customProviderId === cp.id}
              onClick={() => {
                setSelectedProvider('custom');
                setSelectedCustomId(cp.id);
                setSearchQuery('');
              }}
              onDelete={
                isCustom && selectedCustomId === cp.id
                  ? () => {
                      const rest = deleteCustomProvider(cp.id);
                      setCustomProviders(rest);
                      setSelectedCustomId(rest[0]?.id || null);
                      if (!rest.length) setSelectedProvider('deepseek');
                    }
                  : undefined
              }
            />
          ))}

          {/* Adicionar Provedor — sempre no final da lista */}
          <button
            type="button"
            onClick={() => setShowAddProvider(true)}
            className="w-full mt-3 px-3 py-2.5 rounded-lg border border-dashed border-[var(--b2)] text-left transition-colors hover:border-[var(--acc-border)] hover:bg-[var(--acc-soft)] group"
          >
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-[var(--s2)] border border-[var(--b1)] flex items-center justify-center group-hover:bg-[var(--acc-soft)] transition-colors">
                <Plus className="w-3.5 h-3.5 text-[var(--t2)] group-hover:text-[var(--acc-text)]" />
              </span>
              <div>
                <span className="text-sm text-[var(--t1)] font-medium block leading-tight">
                  Adicionar Provedor
                </span>
                <span className="text-xs text-[var(--t2)]">
                  Conecte qualquer API compatível
                </span>
              </div>
            </div>
          </button>
        </div>

        {/* Right Column: Configuration & Model Selection */}
        <div className="col-span-8 p-8 overflow-y-auto space-y-8 bg-[var(--s0)] timeline-scroll">
          {showAddProvider ? (
            <AddProviderForm
              onSaved={(cp) => {
                const list = upsertCustomProvider(cp);
                setCustomProviders(list);
                setShowAddProvider(false);
                setSelectedProvider('custom');
                setSelectedCustomId(cp.id);
                setSearchQuery('');
              }}
              onCancel={() => setShowAddProvider(false)}
            />
          ) : (
            <>
              {/* API Key Box */}
              <div className="p-5 rounded-xl bg-[var(--s0)] border border-[var(--b1)] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[var(--t1)] flex items-center gap-2">
                      {isOllama || isCustom ? <Server className="w-4 h-4 text-[var(--t2)]" /> : <Key className="w-4 h-4 text-[var(--t2)]" />}
                      {isOllama ? 'Endpoint local' : isCustom ? 'Configuração do provedor' : 'Chave de acesso'} — {providerName}
                    </h3>
                    <p className="text-xs text-[var(--t2)] mt-1">
                      {isOllama
                        ? 'Endpoint do servidor Ollama (padrão: http://127.0.0.1:11434)'
                        : isCustom
                        ? 'Chave salva junto com o provedor personalizado, apenas no seu navegador.'
                        : 'Salva apenas localmente no seu navegador. Nunca sai do seu computador.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={!isOllama && !currentKey()}
                    onClick={() => loadAccountModels(selectedProvider, selectedCustomId)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-xs text-[var(--t1)] transition-colors shrink-0 flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {activeFetch.status === 'loading' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--t2)]" />
                        <span className="text-[var(--t2)]">Testando…</span>
                      </>
                    ) : activeFetch.status === 'ok' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[var(--ok)]" />
                        <span className="text-[var(--ok)] font-medium">
                          Conectado · {activeFetch.models.length} modelos
                        </span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Testar e listar</span>
                      </>
                    )}
                  </button>
                </div>

                <input
                  type={isOllama || (isCustom && customSelected?.protocol === 'ollama') ? 'text' : 'password'}
                  placeholder={
                    isOllama
                      ? 'http://127.0.0.1:11434'
                      : isCustom
                      ? customSelected?.apiKey
                        ? '•••••••••••••••••••• (salva)'
                        : 'sk-…'
                      : 'sk-…'
                  }
                  value={currentKey()}
                  onChange={(e) => setKeyFor(selectedProvider, e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-sm text-[var(--t1)] outline-none focus:border-[var(--gc-blue)] focus:ring-2 focus:ring-[var(--gc-blue)]/15 transition-shadow placeholder:text-[var(--t3)]"
                />

                {activeFetch.status === 'error' && (
                  <div className="flex items-start gap-2 text-xs text-[var(--err)] bg-[var(--err-soft)] border border-[var(--err)]/20 rounded-lg p-2.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{activeFetch.error}</span>
                  </div>
                )}
              </div>

              {/* Search bar — sempre visível */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-xs font-medium text-[var(--t2)]">
                    Modelos {searchQuery && `· ${accountModels.length + suggestions.length} resultado(s)`}
                  </h4>
                </div>

                <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-[var(--b2)] bg-[var(--s0)] focus-within:border-[var(--gc-blue)] focus-within:ring-2 focus-within:ring-[var(--gc-blue)]/15 transition-shadow">
                  <Search className="w-4 h-4 text-[var(--t3)] shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      activeFetch.status === 'ok'
                        ? `Buscar entre ${activeFetch.models.length} modelos da sua conta…`
                        : 'Buscar modelos…'
                    }
                    className="flex-1 bg-transparent text-sm text-[var(--t1)] outline-none placeholder:text-[var(--t3)]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="text-[var(--t3)] hover:text-[var(--t1)] text-xs"
                    >
                      limpar
                    </button>
                  )}
                </div>

                {/* Modelos da conta (API real) */}
                {activeFetch.status === 'ok' && (
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[var(--t2)]">
                      Da sua conta ({activeFetch.models.length})
                    </span>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {accountModels.slice(0, 24).map((m) => (
                        <ModelCard
                          key={`api_${m.id}`}
                          model={m}
                          isCurrent={
                            primaryModel.provider === selectedProvider &&
                            primaryModel.modelId === m.id
                          }
                          onSelect={() =>
                            setPrimaryModel({
                              provider: selectedProvider,
                              customProviderId: selectedCustomId || undefined,
                              modelId: m.id,
                            })
                          }
                        />
                      ))}
                      {accountModels.length > 24 && (
                        <p className="text-xs text-[var(--t2)] col-span-2 px-1">
                          Mostrando os 24 primeiros de {accountModels.length}. Use a busca acima para filtrar.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {activeFetch.status === 'idle' && !isOllama && (
                  <p className="text-xs text-[var(--t2)] leading-relaxed px-1">
                    Insira sua chave acima e clique em <strong>Testar e listar</strong> para carregar todos
                    os modelos da sua conta. Enquanto isso, estas são sugestões do app:
                  </p>
                )}

                {/* Sugestões (sem precisar de chave) */}
                {suggestions.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[var(--t2)]">
                      Sugestões ({suggestions.length})
                    </span>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {suggestions.map((m) => (
                        <ModelCard
                          key={`sug_${m.id}`}
                          model={m}
                          isCurrent={
                            primaryModel.provider === selectedProvider &&
                            primaryModel.modelId === m.id
                          }
                          onSelect={() =>
                            setPrimaryModel({
                              provider: selectedProvider,
                              customProviderId: selectedCustomId || undefined,
                              modelId: m.id,
                            })
                          }
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Modelo por ID manual */}
                <ManualModelInput
                  currentId={primaryModel.provider === selectedProvider ? primaryModel.modelId : ''}
                  onApply={(id) =>
                    setPrimaryModel({
                      provider: selectedProvider,
                      customProviderId: selectedCustomId || undefined,
                      modelId: id,
                    })
                  }
                />
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Subcomponentes                                                      */
/* ------------------------------------------------------------------ */

const NATIVE_PROVIDERS: { id: AIProvider; name: string; desc: string }[] = [
  { id: 'deepseek', name: 'DeepSeek', desc: 'DeepSeek-V3 e DeepSeek-R1' },
  { id: 'anthropic', name: 'Anthropic Claude', desc: 'Claude Sonnet, Haiku e Opus' },
  { id: 'openai', name: 'OpenAI', desc: 'GPT-4o, o3 e Whisper' },
  { id: 'gemini', name: 'Google Gemini', desc: 'Gemini 2.0 Flash e Pro' },
  { id: 'groq', name: 'Groq Cloud', desc: 'Inferência ultrarrápida (LLaMA, Whisper)' },
  { id: 'mistral', name: 'Mistral AI', desc: 'Mistral Large e Codestral' },
  { id: 'openrouter', name: 'OpenRouter', desc: 'Acesso unificado multi-provedor' },
  { id: 'ollama_local', name: 'Ollama (Local)', desc: '100% offline e privado' },
];

function matchesQuery(m: ProviderModelCatalogItem, q: string): boolean {
  if (!q.trim()) return true;
  const s = q.toLowerCase().trim();
  return (
    m.id.toLowerCase().includes(s) ||
    m.name.toLowerCase().includes(s) ||
    m.badge.toLowerCase().includes(s) ||
    m.description.toLowerCase().includes(s)
  );
}

function ProviderRow({
  name,
  desc,
  selected,
  isPrimary,
  onClick,
  onDelete,
}: {
  name: string;
  desc: string;
  selected: boolean;
  isPrimary: boolean;
  onClick: () => void;
  onDelete?: () => void;
}) {
  return (
    <div
      className={`group w-full px-3 py-2.5 rounded-lg border text-left transition-colors ${
        selected
          ? 'bg-[var(--s0)] border-[var(--acc-border)] shadow-[0_1px_3px_rgba(20,30,70,0.05)]'
          : 'bg-transparent border-transparent hover:bg-[var(--s2)]'
      }`}
    >
      <div className="flex items-center justify-between" onClick={onClick} role="button">
        <span className="text-sm text-[var(--t1)] cursor-pointer">{name}</span>
        {isPrimary && (
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--acc-soft)] text-[var(--acc-text)] border border-[var(--acc-border)]">
            Principal
          </span>
        )}
      </div>
      <div className="flex items-center justify-between">
        <p className="text-xs text-[var(--t2)] mt-0.5 truncate cursor-pointer" onClick={onClick}>
          {desc}
        </p>
        {onDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="opacity-0 group-hover:opacity-100 text-[var(--t3)] hover:text-[var(--err)] transition-all p-1"
            title="Remover provedor"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

function ModelCard({
  model,
  isCurrent,
  onSelect,
}: {
  model: ProviderModelCatalogItem;
  isCurrent: boolean;
  onSelect: () => void;
}) {
  return (
    <div
      onClick={onSelect}
      className={`p-4 rounded-xl border text-left cursor-pointer transition-colors btn-tactile ${
        isCurrent
          ? 'bg-[var(--acc-soft)] border-[var(--gc-blue)]'
          : 'bg-[var(--s0)] border-[var(--b1)] hover:border-[var(--acc-border)]'
      }`}
    >
      <div className="flex items-center justify-between mb-1">
        <span
          className={`text-sm truncate ${
            isCurrent ? 'font-medium text-[var(--acc-text)]' : 'text-[var(--t1)]'
          }`}
        >
          {model.name}
        </span>
        {isCurrent && <Check className="w-4 h-4 text-[var(--gc-blue)] shrink-0" />}
      </div>
      <div className="flex items-center gap-2 text-xs text-[var(--t2)]">
        <span className="font-mono truncate">{model.id}</span>
      </div>
      <div className="flex items-center gap-2 text-xs text-[var(--t2)] mt-1">
        <span>{model.contextWindow}</span>
        {model.badge && (
          <>
            <span>·</span>
            <span className="truncate">{model.badge}</span>
          </>
        )}
      </div>
    </div>
  );
}

function ManualModelInput({
  currentId,
  onApply,
}: {
  currentId: string;
  onApply: (id: string) => void;
}) {
  const [value, setValue] = useState('');
  return (
    <div className="p-2.5 rounded-xl border border-[var(--b1)] bg-[var(--s1)] space-y-1.5">
      <span className="text-xs font-medium text-[var(--t2)]">
        Usar um ID de modelo específico
      </span>
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          placeholder="ex: deepseek-chat, gpt-4o-2024-11-20, llama3.3:70b"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] text-xs outline-none focus:border-[var(--gc-blue)] transition-colors placeholder:text-[var(--t3)]"
        />
        <button
          type="button"
          disabled={!value.trim()}
          onClick={() => {
            if (value.trim()) {
              onApply(value.trim());
              setValue('');
            }
          }}
          className="px-3 py-1.5 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:bg-[var(--b2)] text-white text-xs font-medium transition-all"
        >
          Aplicar
        </button>
      </div>
      {currentId && (
        <p className="text-[11px] text-[var(--t2)]">
          Selecionado: <span className="font-mono text-[var(--acc-text)]">{currentId}</span>
        </p>
      )}
    </div>
  );
}

function AddProviderForm({
  onSaved,
  onCancel,
}: {
  onSaved: (cp: CustomProviderDefinition) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [protocol, setProtocol] = useState<CustomProviderProtocol>('openai-compatible');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<
    { ok: boolean; count?: number; error?: string } | null
  >(null);

  const canSave = name.trim() && baseUrl.trim().startsWith('http') && testResult?.ok;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await fetchProviderModels({
      provider: 'custom',
      apiKeyOrEndpoint: apiKey,
      customProvider: {
        id: 'preview',
        name: name.trim() || 'Provedor',
        protocol,
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim() || undefined,
        createdAt: Date.now(),
      },
    });
    setTesting(false);
    setTestResult(
      res.ok ? { ok: true, count: res.models.length } : { ok: false, error: res.error }
    );
  };

  const handleSave = () => {
    onSaved({
      id: `cp_${Date.now().toString(36)}`,
      name: name.trim(),
      protocol,
      baseUrl: baseUrl.trim().replace(/\/+$/, ''),
      apiKey: apiKey.trim() || undefined,
      cachedModelIds: [],
      createdAt: Date.now(),
    });
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-[var(--t1)]">Adicionar Provedor</h2>
        <p className="text-sm text-[var(--t2)] mt-1 leading-relaxed">
          Conecte qualquer serviço compatível (ex.: vLLM, LM Studio, Together, Fireworks,
          Cerebras, OpenAI-compatible self-hosted). Tudo fica salvo apenas no seu navegador.
        </p>
      </div>

      <div className="space-y-4">
        <div>
          <label className="text-xs font-medium text-[var(--t2)] block mb-1.5">
            Nome do provedor
          </label>
          <input
            type="text"
            placeholder="ex.: LM Studio, vLLM local, Together AI"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-sm text-[var(--t1)] outline-none focus:border-[var(--gc-blue)] focus:ring-2 focus:ring-[var(--gc-blue)]/15 transition-shadow placeholder:text-[var(--t3)]"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-[var(--t2)] block mb-1.5">
            Protocolo da API
          </label>
          <select
            value={protocol}
            onChange={(e) => setProtocol(e.target.value as CustomProviderProtocol)}
            className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-sm text-[var(--t1)] outline-none focus:border-[var(--gc-blue)] transition-colors"
          >
            {Object.entries(PROTOCOL_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs font-medium text-[var(--t2)] block mb-1.5">
            URL base
          </label>
          <input
            type="text"
            placeholder={
              protocol === 'ollama'
                ? 'http://127.0.0.1:11434'
                : protocol === 'gemini'
                ? 'https://generativelanguage.googleapis.com/v1beta'
                : 'https://api.exemplo.com/v1'
            }
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-sm text-[var(--t1)] outline-none focus:border-[var(--gc-blue)] focus:ring-2 focus:ring-[var(--gc-blue)]/15 transition-shadow placeholder:text-[var(--t3)] font-mono text-[13px]"
          />
          <p className="text-xs text-[var(--t2)] mt-1.5 leading-relaxed">
            {protocol === 'ollama'
              ? 'Endpoint do Ollama. Listamos os modelos com /api/tags.'
              : protocol === 'anthropic'
              ? 'Listamos os modelos em {URL}/models e conversamos com {URL}/messages.'
              : protocol === 'gemini'
              ? 'Usamos {URL}/models e {URL}/models/{modelo}:generateContent.'
              : 'Listamos os modelos em {URL}/models e conversamos com {URL}/chat/completions.'}
          </p>
        </div>

        <div>
          <label className="text-xs font-medium text-[var(--t2)] block mb-1.5">
            Chave de API (opcional para serviços locais)
          </label>
          <input
            type="password"
            placeholder="sk-… (deixe vazio se o serviço não exigir)"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-sm text-[var(--t1)] outline-none focus:border-[var(--gc-blue)] focus:ring-2 focus:ring-[var(--gc-blue)]/15 transition-shadow placeholder:text-[var(--t3)]"
          />
        </div>

        {/* Teste real antes de salvar */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={!name.trim() || !baseUrl.trim().startsWith('http') || testing}
            onClick={handleTest}
            className="px-4 py-2 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-sm text-[var(--t1)] font-medium transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {testing ? (
              <Loader2 className="w-4 h-4 animate-spin text-[var(--t2)]" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            {testing ? 'Testando conexão…' : 'Testar conexão'}
          </button>

          {testResult?.ok && (
            <span className="text-sm text-[var(--ok)] font-medium flex items-center gap-1.5">
              <Check className="w-4 h-4" />
              Conectado · {testResult.count} modelos encontrados
            </span>
          )}
          {testResult && !testResult.ok && (
            <span className="text-xs text-[var(--err)] flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {testResult.error}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5 pt-2 border-t border-[var(--b1)]">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-sm text-[var(--t1)] font-medium transition-colors"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={!canSave}
          onClick={handleSave}
          className="px-5 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:bg-[var(--b2)] disabled:cursor-not-allowed text-white text-sm font-medium transition-all flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Adicionar provedor
        </button>
        {!canSave && (
          <span className="text-xs text-[var(--t2)]">
            Teste a conexão antes de salvar.
          </span>
        )}
      </div>
    </div>
  );
}
