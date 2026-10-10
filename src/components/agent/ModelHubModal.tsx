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
import { X, Check, Search, Crown, Users, Package, Brain, Star, Download, Cpu } from 'lucide-react';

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
      <div className="flex items-center justify-between mb-1.5">
        <label className="text-xs text-[#8a8f99] block font-medium">{label}</label>
        <span className="text-xs text-[#8a8f99]">
          {allProviderModels.length} modelo(s) disponível(is)
        </span>
      </div>

      {/* Trigger Button */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-3 py-2.5 rounded-lg bg-white border border-[#d5dae3] hover:border-[#c7d6fe] cursor-pointer flex items-center justify-between text-[#333333] transition-all text-sm"
      >
        <div className="flex items-center gap-2 overflow-hidden truncate">
          <span className="text-[#1d2f9e] font-medium truncate">
            {currentModelInfo ? currentModelInfo.name : selectedModelId || 'Selecionar modelo…'}
          </span>
          {currentModelInfo?.badge && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#eff6ff] text-[#1d2f9e] border border-[#c7d6fe] whitespace-nowrap">
              {currentModelInfo.badge}
            </span>
          )}
        </div>
        <span className="text-[#8a8f99] text-xs ml-2">▾</span>
      </div>

      {/* Dropdown Search Panel */}
      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-[#e4e8ef] rounded-xl shadow-[0_10px_35px_rgba(20,30,70,0.14)] overflow-hidden flex flex-col max-h-72 animate-in fade-in zoom-in-95 duration-150">
          {/* Search Header */}
          <div className="p-2.5 border-b border-[#e4e8ef] bg-[#f9fbff] flex items-center gap-2">
            <Search className="text-[#8a8f99] w-3.5 h-3.5 shrink-0" />
            <input
              type="text"
              placeholder={`Filtrar ${allProviderModels.length} modelos…`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
              className="w-full bg-transparent border-none text-[#333333] text-sm outline-none placeholder:text-[#b9c0cc]"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="text-[#8a8f99] hover:text-[#333333] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Model Items List */}
          <div className="overflow-y-auto p-1.5 space-y-1 flex-1 timeline-scroll">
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
                    className={`p-2.5 rounded-lg cursor-pointer transition-all text-sm flex flex-col gap-0.5 ${
                      isSelected
                        ? 'bg-[#eff6ff] border border-[#c7d6fe] text-[#1d2f9e]'
                        : 'hover:bg-[#f2f4f7] text-[#333333] border border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 font-medium">
                        <span className="text-[13px]">{m.name}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#4d6bfe]" />}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#f2f4f7] text-[#8a8f99] border border-[#e4e8ef]">
                          {m.contextWindow}
                        </span>
                        {m.badge && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#eff6ff] text-[#1d2f9e] border border-[#c7d6fe]">
                            {m.badge}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-[11px] text-[#8a8f99] font-mono">{m.id}</div>
                    {m.description && <p className="text-xs text-[#8a8f99] leading-tight mt-0.5">{m.description}</p>}
                  </div>
                );
              })
            ) : (
              <div className="p-3 text-center text-[#8a8f99] text-sm">
                Nenhum modelo encontrado para "{searchQuery}".
              </div>
            )}
          </div>

          {/* Custom Model Direct Input */}
          <div className="p-2.5 border-t border-[#e4e8ef] bg-[#f9fbff] flex flex-col gap-1.5">
            <span className="text-xs text-[#8a8f99] font-medium">
              Ou digite um ID de modelo personalizado:
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="Ex: claude-3-7-sonnet-custom / gpt-4o-2024-11-20"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#d5dae3] text-[#333333] text-xs outline-none focus:border-[#4d6bfe] transition-colors placeholder:text-[#b9c0cc]"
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
                className="px-3 py-1.5 rounded-lg bg-[#4d6bfe] hover:bg-[#3a56e8] disabled:bg-[#d5dae3] text-white text-xs font-medium transition-all"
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-3xl rounded-2xl bg-white border border-[#e4e8ef] shadow-[0_16px_50px_rgba(20,30,70,0.14)] overflow-hidden flex flex-col max-h-[88vh] text-[#333333]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#e4e8ef] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#eff6ff] border border-[#c7d6fe] flex items-center justify-center">
              <Cpu className="w-5 h-5 text-[#4d6bfe]" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold">Central de IA e Sub-Agentes</h2>
              <p className="text-xs text-[#8a8f99] mt-0.5">
                Configure chaves de API, catálogo de modelos com busca e sub-agentes especializados
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[#f2f4f7] text-[#8a8f99] hover:text-[#333333] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-[#e4e8ef] px-6 gap-6 text-sm font-medium overflow-x-auto">
          <button
            onClick={() => setActiveTab('apis')}
            className={`py-3 border-b-2 transition-all whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'apis'
                ? 'border-[#4d6bfe] text-[#1d2f9e]'
                : 'border-transparent text-[#8a8f99] hover:text-[#333333]'
            }`}
          >
            <Crown className="w-3.5 h-3.5" />
            Agente Diretor
          </button>
          <button
            onClick={() => setActiveTab('subagents')}
            className={`py-3 border-b-2 transition-all whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'subagents'
                ? 'border-[#4d6bfe] text-[#1d2f9e]'
                : 'border-transparent text-[#8a8f99] hover:text-[#333333]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Sub-Agentes
          </button>
          <button
            onClick={() => setActiveTab('local_models')}
            className={`py-3 border-b-2 transition-all whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'local_models'
                ? 'border-[#4d6bfe] text-[#1d2f9e]'
                : 'border-transparent text-[#8a8f99] hover:text-[#333333]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            Modelos Locais
          </button>
          <button
            onClick={() => setActiveTab('thinking')}
            className={`py-3 border-b-2 transition-all whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'thinking'
                ? 'border-[#4d6bfe] text-[#1d2f9e]'
                : 'border-transparent text-[#8a8f99] hover:text-[#333333]'
            }`}
          >
            <Brain className="w-3.5 h-3.5" />
            Níveis de Thinking
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-sm timeline-scroll">
          {activeTab === 'apis' && (
            <div className="space-y-4">
              <div className="p-5 rounded-xl bg-white border border-[#e4e8ef] space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-[#333333]">
                    <span>Agente Diretor Principal</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#eff6ff] text-[#1d2f9e] border border-[#c7d6fe]">
                      Orquestrador Master
                    </span>
                  </div>
                </div>
                <p className="text-xs text-[#8a8f99] leading-relaxed">
                  Coordena todo o fluxo de edição, diálogo de briefing, cortes na timeline, worklogs em subpastas e exportação.
                </p>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-[#8a8f99] mb-1 block font-medium">Provedor:</label>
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
                      className="w-full px-3 py-2.5 rounded-lg bg-white border border-[#d5dae3] text-[#333333] focus:border-[#4d6bfe] outline-none text-[13px]"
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
                    <label className="text-xs text-[#8a8f99] mb-1 block font-medium">Chave de API:</label>
                    <input
                      type="password"
                      placeholder="sk-ant-… / sk-proj-… / gsk_…"
                      value={config.mainDirector.apiKey || ''}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          mainDirector: { ...config.mainDirector, apiKey: e.target.value },
                        })
                      }
                      className="w-full px-3 py-2.5 rounded-lg bg-white border border-[#d5dae3] text-[#333333] focus:border-[#4d6bfe] outline-none text-[13px] placeholder:text-[#b9c0cc]"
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
                    label="Modelo selecionado para o Diretor:"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'subagents' && (
            <div className="space-y-4">
              <p className="text-[#8a8f99] text-xs leading-relaxed">
                O Diretor pode delegar tarefas especializadas para modelos dedicados para economizar tokens e acelerar a edição. Cada sub-agente possui seu próprio catálogo com busca:
              </p>

              {[
                {
                  role: 'research_script' as SubAgentRole,
                  title: 'Sub-Agente de Pesquisa & Roteiro',
                  desc: 'Analisa o conteúdo bruto, extrai tópicos e sugere ganchos virais.',
                  defaultProv: 'openai' as AIProvider,
                  defaultModel: 'gpt-4o',
                },
                {
                  role: 'motion_graphics_coder' as SubAgentRole,
                  title: 'Sub-Agente Coder de Motion Graphics',
                  desc: 'Escreve componentes React/TSX/Canvas frame a frame para gráficos e animações.',
                  defaultProv: 'anthropic' as AIProvider,
                  defaultModel: 'claude-3-5-sonnet-20241022',
                },
                {
                  role: 'sound_designer' as SubAgentRole,
                  title: 'Sub-Agente de Sound Design',
                  desc: 'Seleciona músicas instrumentais e sincroniza efeitos de Whoosh, Pop e Ducking.',
                  defaultProv: 'gemini' as AIProvider,
                  defaultModel: 'gemini-2.0-flash',
                },
                {
                  role: 'vision_reviewer' as SubAgentRole,
                  title: 'Sub-Agente de Visão & Enquadramento',
                  desc: 'Inspeciona enquadramento 9:16, rostos e leitura visual de texto.',
                  defaultProv: 'gemini' as AIProvider,
                  defaultModel: 'gemini-2.0-flash',
                },
                {
                  role: 'audio_transcriber' as SubAgentRole,
                  title: 'Sub-Agente de Transcrição & Áudio',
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
                  <div key={sub.role} className="p-4 rounded-xl bg-white border border-[#e4e8ef] space-y-3">
                    <div className="flex items-center justify-between font-medium text-[#333333]">
                      <span>{sub.title}</span>
                      <span className="text-xs text-[#8a8f99] font-normal">Opcional (usa Diretor se vazio)</span>
                    </div>
                    <p className="text-xs text-[#8a8f99]">{sub.desc}</p>

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="text-xs text-[#8a8f99] mb-1 block">Provedor:</label>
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
                          className="w-full px-3 py-2 rounded-lg bg-white border border-[#d5dae3] text-[#333333] text-[13px] outline-none focus:border-[#4d6bfe]"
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
                        <label className="text-xs text-[#8a8f99] mb-1 block">Chave de API dedicada:</label>
                        <input
                          type="password"
                          placeholder="Vazio = chave do Diretor"
                          value={current.apiKey || ''}
                          onChange={(e) => {
                            const updated = (config.delegatedSubAgents || []).filter((s) => s.role !== sub.role);
                            updated.push({ ...current, apiKey: e.target.value });
                            setConfig({ ...config, delegatedSubAgents: updated });
                          }}
                          className="w-full px-3 py-2 rounded-lg bg-white border border-[#d5dae3] text-[#333333] text-[13px] outline-none focus:border-[#4d6bfe] placeholder:text-[#b9c0cc]"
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
              <div className="p-3.5 rounded-xl bg-[#ecfdf5] border border-[#a7f3d0] text-[#065f46] text-xs leading-relaxed">
                <strong>Modelos locais:</strong> executam diretamente no hardware do seu computador (WASM / CPU / GPU) sem consumir tokens de API e com privacidade total.
              </div>

              <div className="space-y-2.5">
                {localModels.map((m) => (
                  <div
                    key={m.id}
                    className={`p-4 rounded-xl border transition-all ${
                      m.isPrimary
                        ? 'bg-[#ecfdf5]/60 border-[#6ee7b7]'
                        : 'bg-white border-[#e4e8ef]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#333333] text-sm">{m.name}</span>
                          {m.isPrimary && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#065f46] border border-[#a7f3d0] flex items-center gap-1">
                              <Star className="w-2.5 h-2.5" /> Principal offline
                            </span>
                          )}
                          <span className="text-xs text-[#8a8f99]">({m.sizeFormatted})</span>
                        </div>
                        <p className="text-xs text-[#8a8f99]">{m.description}</p>
                        <div className="text-xs text-[#8a8f99] font-mono">
                          Requisito: {m.ramRequirement}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => toggleDownloadLocalModel(m.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 ${
                            m.downloaded
                              ? 'bg-[#f2f4f7] text-[#333333] hover:bg-[#e4e8ef]'
                              : 'bg-[#4d6bfe] hover:bg-[#3a56e8] text-white'
                          }`}
                        >
                          {m.downloaded ? (
                            <>
                              <Check className="w-3 h-3" /> Baixado
                            </>
                          ) : (
                            <>
                              <Download className="w-3 h-3" /> Baixar
                            </>
                          )}
                        </button>
                        {m.downloaded && !m.isPrimary && (
                          <button
                            onClick={() => setPrimaryLocalModel(m.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#f2f4f7] text-[#333333] text-xs border border-[#e4e8ef] transition-colors"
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
              <p className="text-[#8a8f99] text-xs leading-relaxed">
                O nível de reflexão define quantos passos de raciocínio e validação o agente executa antes de mexer na timeline:
              </p>

              <div className="grid grid-cols-3 gap-3">
                {[
                  {
                    id: 'fast_action',
                    title: 'Ação Rápida',
                    desc: 'Executa comandos diretos na timeline imediatamente.',
                    sub: 'Ideal para cortes manuais e ajustes pontuais.',
                  },
                  {
                    id: 'balanced_director',
                    title: 'Diretor Criativo',
                    desc: 'Cria plano em 3 etapas, valida coerência e sugere melhorias.',
                    sub: 'Recomendado para edições completas e vídeos de YouTube.',
                  },
                  {
                    id: 'deep_research',
                    title: 'Retenção & Análise',
                    desc: 'Calcula curva de retenção, sincronia BPM e Style DNA.',
                    sub: 'Para documentários, ensaios visuais e alta retenção.',
                  },
                ].map((t) => (
                  <div
                    key={t.id}
                    onClick={() => setConfig({ ...config, thinkingLevel: t.id as any })}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${
                      config.thinkingLevel === t.id
                        ? 'bg-[#eff6ff] border-[#4d6bfe]'
                        : 'bg-white border-[#e4e8ef] hover:border-[#c7d6fe]'
                    }`}
                  >
                    <h3 className={`font-semibold text-sm mb-1.5 ${config.thinkingLevel === t.id ? 'text-[#1d2f9e]' : 'text-[#333333]'}`}>{t.title}</h3>
                    <p className="text-xs text-[#333333] mb-2 leading-relaxed">{t.desc}</p>
                    <p className="text-xs text-[#8a8f99]">{t.sub}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#e4e8ef] flex items-center justify-between bg-white">
          <div className="text-xs text-[#8a8f99]">
            {savedSuccess ? (
              <span className="text-[#16a34a] font-medium flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" /> Configurações salvas com sucesso!
              </span>
            ) : (
              <span>Todas as configurações são salvas localmente no seu computador.</span>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-white hover:bg-[#f2f4f7] border border-[#e4e8ef] text-[#333333] text-sm font-medium transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={handleSave}
              className="px-5 py-2 rounded-lg bg-[#4d6bfe] hover:bg-[#3a56e8] text-white text-sm font-medium transition-colors"
            >
              Salvar Configurações
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
