'use client';

import React, { useState, useMemo } from 'react';
import {
  LOCAL_MODELS_CATALOG,
  PROVIDER_MODELS_CATALOG,
  getModelsForProvider,
  subAgentRouter,
} from '@/lib/agent/subAgentRouter';
import {
  AIAgentMasterConfig,
  AIProvider,
  ProviderModelCatalogItem,
  SubAgentAPIConfig,
  SubAgentRole,
} from '@/lib/agent/types';

interface ModelHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentConfig?: AIAgentMasterConfig;
  onSaveConfig?: (config: AIAgentMasterConfig) => void;
}

interface ModelSearchPickerProps {
  provider: AIProvider;
  selectedModelId: string;
  onSelectModel: (modelId: string) => void;
  label?: string;
}

function ModelSearchPicker({
  provider,
  selectedModelId,
  onSelectModel,
  label = 'Modelo:',
}: ModelSearchPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [customInput, setCustomInput] = useState('');

  const availableModels = useMemo(() => {
    return getModelsForProvider(provider, searchQuery);
  }, [provider, searchQuery]);

  const allProviderModels = useMemo(() => {
    return getModelsForProvider(provider, '');
  }, [provider]);

  const currentModelInfo = useMemo(() => {
    return PROVIDER_MODELS_CATALOG.find((m) => m.provider === provider && m.id === selectedModelId);
  }, [provider, selectedModelId]);

  return (
    <div className="relative">
      <div className="flex items-center justify-between mb-1">
        <label className="text-[11px] text-zinc-400 block font-medium">{label}</label>
        <span className="text-[10px] text-zinc-500">
          {allProviderModels.length} modelo(s) disponível(is)
        </span>
      </div>

      {/* Trigger Button */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700 hover:border-purple-500/80 cursor-pointer flex items-center justify-between text-white transition-all text-xs"
      >
        <div className="flex items-center gap-2 overflow-hidden truncate">
          <span className="font-mono text-purple-300 font-semibold truncate">
            {currentModelInfo ? currentModelInfo.name : selectedModelId || 'Selecionar Modelo...'}
          </span>
          {currentModelInfo?.badge && (
            <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 whitespace-nowrap">
              {currentModelInfo.badge}
            </span>
          )}
        </div>
        <span className="text-zinc-500 text-xs ml-2">▼</span>
      </div>

      {/* Dropdown Search Panel */}
      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-[#0c0d14] border border-purple-500/40 rounded-xl shadow-[0_10px_35px_rgba(0,0,0,0.8)] overflow-hidden flex flex-col max-h-72 animate-in fade-in zoom-in-95 duration-150">
          {/* Search Header */}
          <div className="p-2 border-b border-zinc-800 bg-zinc-900/60 flex items-center gap-2">
            <span className="text-zinc-400 text-xs pl-1">🔍</span>
            <input
              type="text"
              placeholder={`Filtrar ${allProviderModels.length} modelos de ${provider}...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
              className="w-full bg-transparent border-none text-white text-xs outline-none placeholder:text-zinc-500 font-mono"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="text-zinc-400 hover:text-white text-xs px-1.5"
              >
                ✕
              </button>
            )}
          </div>

          {/* Model Items List */}
          <div className="overflow-y-auto p-1.5 space-y-1 flex-1">
            {availableModels.length > 0 ? (
              availableModels.map((m) => {
                const isSelected = m.id === selectedModelId;
                return (
                  <div
                    key={m.id}
                    onClick={() => {
                      onSelectModel(m.id);
                      setIsOpen(false);
                      setSearchQuery('');
                    }}
                    className={`p-2 rounded-lg cursor-pointer transition-all text-xs flex flex-col gap-0.5 ${
                      isSelected
                        ? 'bg-purple-600/25 border border-purple-500/50 text-white'
                        : 'hover:bg-zinc-800/70 text-zinc-300 hover:text-white border border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 font-bold">
                        <span className="text-purple-300 font-mono text-[11px]">{m.name}</span>
                        {isSelected && <span className="text-purple-400 text-[10px]">✓</span>}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-zinc-800 text-zinc-300 border border-zinc-700">
                          {m.contextWindow}
                        </span>
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                          {m.badge}
                        </span>
                      </div>
                    </div>
                    <div className="text-[10px] text-zinc-500 font-mono">{m.id}</div>
                    <p className="text-[10px] text-zinc-400 leading-tight mt-0.5">{m.description}</p>
                  </div>
                );
              })
            ) : (
              <div className="p-3 text-center text-zinc-500 text-xs">
                Nenhum modelo padrão encontrado para "{searchQuery}".
              </div>
            )}
          </div>

          {/* Custom Model Direct Input */}
          <div className="p-2 border-t border-zinc-800/80 bg-zinc-950 flex flex-col gap-1.5">
            <span className="text-[10px] text-zinc-400 font-medium">
              ✏️ Ou digite qualquer ID de modelo customizado:
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="Ex: claude-3-7-sonnet-custom / gpt-4o-2024-11-20"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-white text-xs font-mono outline-none focus:border-purple-500"
              />
              <button
                type="button"
                disabled={!customInput.trim()}
                onClick={() => {
                  if (customInput.trim()) {
                    onSelectModel(customInput.trim());
                    setIsOpen(false);
                    setCustomInput('');
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-[11px] font-bold transition-all"
              >
                Aplicar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ModelHubModal({ isOpen, onClose, currentConfig, onSaveConfig }: ModelHubModalProps) {
  const [config, setConfig] = useState<AIAgentMasterConfig>(currentConfig || subAgentRouter.getConfig());
  const [localModels, setLocalModels] = useState(LOCAL_MODELS_CATALOG);
  const [activeTab, setActiveTab] = useState<'apis' | 'subagents' | 'local_models' | 'thinking'>('apis');
  const [savedSuccess, setSavedSuccess] = useState(false);

  if (!isOpen) return null;

  const handleSave = () => {
    subAgentRouter.updateConfig(config);
    if (onSaveConfig) {
      onSaveConfig(config);
    }
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 700);
  };

  const toggleDownloadLocalModel = (id: string) => {
    setLocalModels((prev) =>
      prev.map((m) => {
        if (m.id === id) {
          const nextDown = !m.downloaded;
          return { ...m, downloaded: nextDown, active: nextDown };
        }
        return m;
      })
    );
  };

  const setPrimaryLocalModel = (id: string) => {
    setLocalModels((prev) =>
      prev.map((m) => ({
        ...m,
        isPrimary: m.id === id,
      }))
    );
    setConfig((prev) => ({ ...prev, primaryLocalModelId: id }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-3xl rounded-2xl bg-[#08080c] border border-purple-500/30 shadow-[0_0_60px_rgba(168,85,247,0.2)] overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-950/70">
          <div className="flex items-center gap-3">
            <span className="text-xl">⚙️</span>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Central de Inteligência Artificial & Sub-Agentes
              </h2>
              <p className="text-xs text-zinc-400">
                Configure chaves de API, catálogo completo de modelos com busca e sub-agentes especializados
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 text-sm transition-all"
          >
            ✕
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-zinc-800 bg-zinc-950/40 px-6 gap-6 text-xs font-semibold overflow-x-auto">
          <button
            onClick={() => setActiveTab('apis')}
            className={`py-3 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'apis'
                ? 'border-purple-500 text-purple-400'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            👑 Agente Diretor
          </button>
          <button
            onClick={() => setActiveTab('subagents')}
            className={`py-3 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'subagents'
                ? 'border-cyan-500 text-cyan-400'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            👥 Sub-Agentes Especializados
          </button>
          <button
            onClick={() => setActiveTab('local_models')}
            className={`py-3 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'local_models'
                ? 'border-emerald-500 text-emerald-400'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            📦 Central de Modelos Locais
          </button>
          <button
            onClick={() => setActiveTab('thinking')}
            className={`py-3 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'thinking'
                ? 'border-amber-500 text-amber-400'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            🧠 Níveis de Thinking
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {activeTab === 'apis' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-zinc-900/60 border border-purple-500/30 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-white text-sm">
                    <span>👑 Agente Diretor Principal</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      Orquestrador Master
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Coordena todo o fluxo de edição, diálogo de briefing, cortes na timeline, worklogs em subpastas e exportação.
                </p>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-zinc-400 mb-1 block font-medium">Provedor:</label>
                    <select
                      value={config.mainDirector.provider}
                      onChange={(e) => {
                        const newProv = e.target.value as AIProvider;
                        const defaultModels = getModelsForProvider(newProv);
                        setConfig({
                          ...config,
                          mainDirector: {
                            ...config.mainDirector,
                            provider: newProv,
                            modelName: defaultModels[0]?.id || 'default',
                          },
                        });
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700 text-white focus:border-purple-500 outline-none"
                    >
                      <option value="anthropic">Anthropic (Claude 3.7 / 3.5)</option>
                      <option value="openai">OpenAI (GPT-4o / o3-mini / o1)</option>
                      <option value="gemini">Google Gemini (Gemini 2.0 Flash / Pro)</option>
                      <option value="deepseek">DeepSeek (DeepSeek V3 / R1)</option>
                      <option value="groq">Groq (LLaMA 3.3 70B / Whisper)</option>
                      <option value="mistral">Mistral AI (Mistral Large / Codestral)</option>
                      <option value="openrouter">OpenRouter (Multi-Provider Unificado)</option>
                      <option value="ollama_local">Ollama Local (100% Offline)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] text-zinc-400 mb-1 block font-medium">Chave de API:</label>
                    <input
                      type="password"
                      placeholder="sk-ant-... / sk-proj-... / gsk_..."
                      value={config.mainDirector.apiKey || ''}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          mainDirector: { ...config.mainDirector, apiKey: e.target.value },
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700 text-white focus:border-purple-500 outline-none font-mono text-xs"
                    />
                  </div>
                </div>

                {/* Searchable Model Selector */}
                <div className="pt-1">
                  <ModelSearchPicker
                    provider={config.mainDirector.provider}
                    selectedModelId={config.mainDirector.modelName}
                    onSelectModel={(modelId) =>
                      setConfig({
                        ...config,
                        mainDirector: { ...config.mainDirector, modelName: modelId },
                      })
                    }
                    label="Modelo Selecionado para o Diretor:"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'subagents' && (
            <div className="space-y-4">
              <p className="text-zinc-400 text-xs">
                O Diretor pode delegar tarefas especializadas para modelos dedicados para economizar tokens e acelerar a edição. Cada sub-agente possui seu próprio catálogo com busca:
              </p>

              {[
                {
                  role: 'research_script' as SubAgentRole,
                  title: '📝 Sub-Agente de Pesquisa & Roteiro',
                  desc: 'Analisa o conteúdo bruto, extrai tópicos e sugere ganchos virais.',
                  defaultProv: 'openai' as AIProvider,
                  defaultModel: 'gpt-4o',
                },
                {
                  role: 'motion_graphics_coder' as SubAgentRole,
                  title: '🎨 Sub-Agente Coder de Motion Graphics',
                  desc: 'Escreve componentes React/TSX/Canvas frame a frame para gráficos e animações.',
                  defaultProv: 'anthropic' as AIProvider,
                  defaultModel: 'claude-3-5-sonnet-20241022',
                },
                {
                  role: 'sound_designer' as SubAgentRole,
                  title: '🎧 Sub-Agente de Sound Design',
                  desc: 'Seleciona músicas instrumentais e sincroniza efeitos de Whoosh, Pop e Ducking.',
                  defaultProv: 'gemini' as AIProvider,
                  defaultModel: 'gemini-2.0-flash',
                },
                {
                  role: 'vision_reviewer' as SubAgentRole,
                  title: '👁️ Sub-Agente de Visão & Enquadramento',
                  desc: 'Inspeciona enquadramento 9:16, rostos e leitura visual de texto.',
                  defaultProv: 'gemini' as AIProvider,
                  defaultModel: 'gemini-2.0-flash',
                },
                {
                  role: 'audio_transcriber' as SubAgentRole,
                  title: '🎙️ Sub-Agente de Transcrição & Áudio',
                  desc: 'Gera alinhamento palavra por palavra e separação de faixas.',
                  defaultProv: 'groq' as AIProvider,
                  defaultModel: 'whisper-large-v3',
                },
              ].map((sub) => {
                const current: SubAgentAPIConfig = config.delegatedSubAgents?.find((s) => s.role === sub.role) || {
                  role: sub.role,
                  provider: sub.defaultProv,
                  modelName: sub.defaultModel,
                  apiKey: '',
                };

                return (
                  <div key={sub.role} className="p-3.5 rounded-xl bg-zinc-900/50 border border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between font-bold text-white">
                      <span>{sub.title}</span>
                      <span className="text-[10px] text-zinc-500">Opcional (Usa Diretor se chave vazia)</span>
                    </div>
                    <p className="text-[10px] text-zinc-400">{sub.desc}</p>

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="text-[10px] text-zinc-400 mb-1 block">Provedor:</label>
                        <select
                          value={current.provider}
                          onChange={(e) => {
                            const newProv = e.target.value as AIProvider;
                            const defaultList = getModelsForProvider(newProv);
                            const updated = (config.delegatedSubAgents || []).filter((s) => s.role !== sub.role);
                            updated.push({
                              ...current,
                              provider: newProv,
                              modelName: defaultList[0]?.id || 'default',
                            });
                            setConfig({ ...config, delegatedSubAgents: updated });
                          }}
                          className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-white text-[11px]"
                        >
                          <option value="anthropic">Anthropic (Claude)</option>
                          <option value="openai">OpenAI (GPT / o3)</option>
                          <option value="gemini">Google (Gemini 2.0)</option>
                          <option value="deepseek">DeepSeek (V3 / R1)</option>
                          <option value="groq">Groq (Ultra-Fast)</option>
                          <option value="mistral">Mistral AI</option>
                          <option value="openrouter">OpenRouter</option>
                          <option value="ollama_local">Ollama Local</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] text-zinc-400 mb-1 block">Chave de API Dedicada:</label>
                        <input
                          type="password"
                          placeholder="Vazio = chave do Diretor"
                          value={current.apiKey || ''}
                          onChange={(e) => {
                            const updated = (config.delegatedSubAgents || []).filter((s) => s.role !== sub.role);
                            updated.push({ ...current, apiKey: e.target.value });
                            setConfig({ ...config, delegatedSubAgents: updated });
                          }}
                          className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-white font-mono text-[11px]"
                        />
                      </div>
                    </div>

                    {/* Searchable Model Selector for SubAgent */}
                    <div className="pt-1">
                      <ModelSearchPicker
                        provider={current.provider}
                        selectedModelId={current.modelName}
                        onSelectModel={(modelId) => {
                          const updated = (config.delegatedSubAgents || []).filter((s) => s.role !== sub.role);
                          updated.push({ ...current, modelName: modelId });
                          setConfig({ ...config, delegatedSubAgents: updated });
                        }}
                        label="Modelo do Sub-Agente:"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'local_models' && (
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-emerald-950/30 border border-emerald-500/30 text-emerald-300 text-xs">
                💡 <strong>Modelos Locais:</strong> Executam diretamente no hardware do seu computador (WASM / CPU / GPU) sem consumir tokens de API e com privacidade total.
              </div>

              <div className="space-y-2.5">
                {localModels.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-xl border transition-all ${
                      m.isPrimary
                        ? 'bg-emerald-950/20 border-emerald-500/50'
                        : 'bg-zinc-900/50 border-zinc-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white text-xs">{m.name}</span>
                          {m.isPrimary && (
                            <span className="text-[9px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                              ⭐ Modelo Principal Offline
                            </span>
                          )}
                          <span className="text-[10px] text-zinc-500">({m.sizeFormatted})</span>
                        </div>
                        <p className="text-[11px] text-zinc-400">{m.description}</p>
                        <div className="text-[10px] text-zinc-500 font-mono">
                          Requisito: {m.ramRequirement}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => toggleDownloadLocalModel(m.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                            m.downloaded
                              ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          }`}
                        >
                          {m.downloaded ? '✓ Baixado' : '⬇️ Baixar'}
                        </button>
                        {m.downloaded && !m.isPrimary && (
                          <button
                            onClick={() => setPrimaryLocalModel(m.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs transition-all"
                            title="Tornar este o modelo padrão para tarefas locais"
                          >
                            Tornar Principal
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'thinking' && (
            <div className="space-y-4">
              <p className="text-zinc-400 text-xs">
                O nível de reflexão define quantos passos de raciocínio e validação o agente executa antes de mexer na timeline:
              </p>

              <div className="grid grid-cols-3 gap-3">
                {[
                  {
                    id: 'fast_action',
                    title: '⚡ Ação Rápida',
                    desc: 'Executa comandos diretos na timeline imediatamente.',
                    sub: 'Ideal para cortes manuais e ajustes pontuais.',
                  },
                  {
                    id: 'balanced_director',
                    title: '🎬 Diretor Criativo',
                    desc: 'Cria plano em 3 etapas, valida coerência e sugere melhorias.',
                    sub: 'Recomendado para edições completas e vídeos de YouTube.',
                  },
                  {
                    id: 'deep_research',
                    title: '🔬 Retenção & Análise',
                    desc: 'Calcula curva de retenção, sincronia BPM e Style DNA.',
                    sub: 'Para documentários, ensaios visuais e alta retenção.',
                  },
                ].map((t) => (
                  <div
                    key={t.id}
                    onClick={() => setConfig({ ...config, thinkingLevel: t.id as any })}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${
                      config.thinkingLevel === t.id
                        ? 'bg-amber-950/20 border-amber-500/50 shadow-[0_0_20px_rgba(245,158,11,0.15)]'
                        : 'bg-zinc-900/50 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <h3 className="font-bold text-white text-xs mb-1">{t.title}</h3>
                    <p className="text-[11px] text-zinc-300 mb-2 leading-relaxed">{t.desc}</p>
                    <p className="text-[10px] text-zinc-500">{t.sub}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-zinc-800 flex items-center justify-between bg-zinc-950/70">
          <div className="text-[11px] text-zinc-400">
            {savedSuccess ? (
              <span className="text-emerald-400 font-semibold animate-pulse">✓ Configurações salvas com sucesso!</span>
            ) : (
              <span>Todas as configurações são salvas localmente no seu computador.</span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold transition-all"
            >
              Cancelar
            </button>
            <button
              onClick={handleSave}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 text-white text-xs font-bold shadow-lg shadow-purple-500/20 transition-all"
            >
              Salvar Configurações
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
