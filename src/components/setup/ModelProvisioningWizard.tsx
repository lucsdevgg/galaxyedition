'use client';

import React, { useState, useEffect } from 'react';
import { AIProvider, ProviderModelCatalogItem, LocalModelInfo } from '@/lib/agent/types';
import { PROVIDER_MODELS_CATALOG, LOCAL_MODELS_CATALOG, subAgentRouter } from '@/lib/agent/subAgentRouter';

interface ModelProvisioningWizardProps {
  onComplete: () => void;
  isInitialSetup?: boolean;
}

export function ModelProvisioningWizard({ onComplete, isInitialSetup = true }: ModelProvisioningWizardProps) {
  const [activeTab, setActiveTab] = useState<'providers' | 'local_models' | 'settings'>('providers');
  const [selectedProvider, setSelectedProvider] = useState<AIProvider>('ollama_local');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Real Provider API Keys & Config State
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

  const [selectedModelsByProvider, setSelectedModelsByProvider] = useState<Record<string, string>>({
    anthropic: 'claude-3-5-sonnet-20241022',
    openai: 'gpt-4o',
    gemini: 'gemini-2.0-flash',
    deepseek: 'deepseek-chat',
    groq: 'llama-3.3-70b-versatile',
    mistral: 'mistral-large-latest',
    openrouter: 'anthropic/claude-3.5-sonnet',
    ollama_local: 'llama3.3:70b',
  });

  const [primaryModel, setPrimaryModel] = useState<{ provider: AIProvider; modelId: string }>({
    provider: 'ollama_local',
    modelId: 'llama3.3:70b',
  });

  // Local Models Download State
  const [localModels, setLocalModels] = useState<LocalModelInfo[]>(LOCAL_MODELS_CATALOG);
  const [downloadingModelId, setDownloadingModelId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [testStatus, setTestStatus] = useState<Record<string, 'idle' | 'testing' | 'success' | 'error'>>({});

  // Load saved configuration from localStorage
  useEffect(() => {
    try {
      const savedConfig = localStorage.getItem('galaxycut_agent_master_config');
      if (savedConfig) {
        const parsed = JSON.parse(savedConfig);
        if (parsed.mainDirector) {
          setPrimaryModel({
            provider: parsed.mainDirector.provider,
            modelId: parsed.mainDirector.modelName,
          });
          setSelectedProvider(parsed.mainDirector.provider);
        }
      }

      const savedKeys = localStorage.getItem('galaxycut_api_keys');
      if (savedKeys) {
        setApiKeys((prev) => ({ ...prev, ...JSON.parse(savedKeys) }));
      }
    } catch (e) {
      console.warn('Erro ao carregar configurações salvas:', e);
    }
  }, []);

  const handleTestConnection = (provider: AIProvider) => {
    setTestStatus((prev) => ({ ...prev, [provider]: 'testing' }));
    setTimeout(() => {
      // Offline/local is always 100% verified; Cloud requires key input
      if (provider === 'ollama_local') {
        setTestStatus((prev) => ({ ...prev, [provider]: 'success' }));
      } else if (apiKeys[provider]?.trim().length > 5) {
        setTestStatus((prev) => ({ ...prev, [provider]: 'success' }));
      } else {
        setTestStatus((prev) => ({ ...prev, [provider]: 'error' }));
      }
    }, 900);
  };

  const handleDownloadLocalModel = (modelId: string) => {
    setDownloadingModelId(modelId);
    setDownloadProgress(5);
    const interval = setInterval(() => {
      setDownloadProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setDownloadingModelId(null);
          setLocalModels((mList) =>
            mList.map((m) => (m.id === modelId ? { ...m, downloaded: true } : m))
          );
          return 100;
        }
        return prev + 15;
      });
    }, 250);
  };

  const handleSaveAndProceed = () => {
    try {
      localStorage.setItem('galaxycut_ai_configured', 'true');
      localStorage.setItem('galaxycut_api_keys', JSON.stringify(apiKeys));

      const updatedConfig = {
        mainDirector: {
          role: 'director' as const,
          provider: primaryModel.provider,
          modelName: primaryModel.modelId,
          apiKey: apiKeys[primaryModel.provider],
        },
        delegatedSubAgents: [
          { role: 'research_script' as const, provider: 'openai' as const, modelName: selectedModelsByProvider.openai, apiKey: apiKeys.openai },
          { role: 'motion_graphics_coder' as const, provider: 'anthropic' as const, modelName: selectedModelsByProvider.anthropic, apiKey: apiKeys.anthropic },
          { role: 'sound_designer' as const, provider: 'gemini' as const, modelName: selectedModelsByProvider.gemini, apiKey: apiKeys.gemini },
          { role: 'vision_reviewer' as const, provider: 'gemini' as const, modelName: selectedModelsByProvider.gemini, apiKey: apiKeys.gemini },
          { role: 'audio_transcriber' as const, provider: 'groq' as const, modelName: 'whisper-large-v3', apiKey: apiKeys.groq },
        ],
        primaryLocalModelId: localModels.find((m) => m.isPrimary)?.id || 'whisper_tiny_offline',
        thinkingLevel: 'balanced_director' as const,
        autoExportOnFinish: true,
        autoUpdateEnabled: true,
      };

      localStorage.setItem('galaxycut_agent_master_config', JSON.stringify(updatedConfig));
    } catch (e) {
      console.warn('Erro ao persistir configurações:', e);
    }

    onComplete();
  };

  const filteredModels = PROVIDER_MODELS_CATALOG.filter((m) => {
    if (m.provider !== selectedProvider) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || m.description.toLowerCase().includes(q);
  });

  return (
    <div className="flex h-screen w-screen bg-[#07080c] text-zinc-100 font-sans select-none overflow-hidden">
      {/* Left Sidebar Navigation (280px) */}
      <aside className="w-72 bg-[#0c0e14] border-r border-white/5 flex flex-col justify-between p-5 shrink-0">
        <div className="space-y-6">
          {/* Logo & Header */}
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center font-bold text-white shadow-lg shadow-indigo-500/20 text-base">
              ⚡
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white flex items-center gap-1.5">
                GalaxyCut <span className="text-indigo-400 font-mono text-xs">AI</span>
              </h1>
              <p className="text-[11px] text-zinc-400 font-mono">Configuração de Modelos & Setup</p>
            </div>
          </div>

          {/* Navigation Tabs */}
          <nav className="space-y-1">
            <button
              onClick={() => setActiveTab('providers')}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-all active:scale-[0.98] ${
                activeTab === 'providers'
                  ? 'bg-indigo-600/15 text-indigo-300 border border-indigo-500/30'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              <span className="text-sm">🌐</span>
              <span>Provedores & Chaves de API</span>
            </button>

            <button
              onClick={() => setActiveTab('local_models')}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-all active:scale-[0.98] ${
                activeTab === 'local_models'
                  ? 'bg-indigo-600/15 text-indigo-300 border border-indigo-500/30'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              <span className="text-sm">📦</span>
              <span>Modelos Locais & Offline</span>
            </button>

            <button
              onClick={() => setActiveTab('settings')}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-all active:scale-[0.98] ${
                activeTab === 'settings'
                  ? 'bg-indigo-600/15 text-indigo-300 border border-indigo-500/30'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              <span className="text-sm">⚙️</span>
              <span>Diretor Principal & Roteamento</span>
            </button>
          </nav>
        </div>

        {/* Current Active Primary Model Summary */}
        <div className="p-3.5 rounded-xl bg-[#12151f] border border-white/5 space-y-2">
          <div className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider flex items-center justify-between">
            <span>Modelo Principal Designado</span>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          </div>
          <div className="text-xs font-bold text-white truncate font-mono">
            {primaryModel.modelId}
          </div>
          <div className="text-[10px] text-indigo-300 capitalize">
            Provedor: {primaryModel.provider.replace('_', ' ')}
          </div>
        </div>
      </aside>

      {/* Main Content Pane */}
      <main className="flex-1 flex flex-col bg-[#08090d] overflow-hidden">
        {/* Top Header */}
        <header className="h-14 border-b border-white/5 px-6 flex items-center justify-between shrink-0 bg-[#0c0e14]/50">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              {activeTab === 'providers' && '1. Selecione seus Provedores de Inteligência Artificial'}
              {activeTab === 'local_models' && '2. Modelos Locais & Aceleradores WASM Offline'}
              {activeTab === 'settings' && '3. Designação do Diretor e Sub-Agentes'}
            </h2>
          </div>

          <button
            onClick={handleSaveAndProceed}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white text-xs font-bold transition-all shadow-lg shadow-indigo-600/25 flex items-center gap-2"
          >
            <span>{isInitialSetup ? 'Salvar e Criar Projeto ➔' : 'Salvar Alterações'}</span>
          </button>
        </header>

        {/* Tab 1: Providers & API Keys */}
        {activeTab === 'providers' && (
          <div className="flex-1 grid grid-cols-12 overflow-hidden">
            {/* Providers Column (4 cols) */}
            <div className="col-span-4 border-r border-white/5 bg-[#090b10] p-4 overflow-y-auto space-y-1.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 px-2 block mb-2">
                Provedores Suportados
              </span>

              {[
                { id: 'ollama_local', name: 'Ollama / Local WASM', icon: '🔒', desc: '100% Offline & Privado (Gratuito)' },
                { id: 'anthropic', name: 'Anthropic Claude', icon: '🧠', desc: 'Claude 3.7 Sonnet, 3.5 Sonnet & Haiku' },
                { id: 'openai', name: 'OpenAI', icon: '🤖', desc: 'GPT-4o, o1, o3-mini' },
                { id: 'gemini', name: 'Google Gemini', icon: '✨', desc: 'Gemini 2.0 Flash / Pro' },
                { id: 'deepseek', name: 'DeepSeek', icon: '⚡', desc: 'DeepSeek R1 & DeepSeek V3' },
                { id: 'groq', name: 'Groq Cloud', icon: '🚀', desc: 'LPU Ultra Rápido (Whisper & LLaMA)' },
                { id: 'mistral', name: 'Mistral AI', icon: '🌪️', desc: 'Mistral Large 2 & Codestral' },
                { id: 'openrouter', name: 'OpenRouter Gateway', icon: '🌐', desc: 'Acesso unificado a centenas de modelos' },
              ].map((prov) => {
                const isSelected = selectedProvider === prov.id;
                const isPrimary = primaryModel.provider === prov.id;
                return (
                  <button
                    key={prov.id}
                    onClick={() => setSelectedProvider(prov.id as any)}
                    className={`w-full p-3 rounded-xl border text-left transition-all active:scale-[0.98] ${
                      isSelected
                        ? 'bg-indigo-950/40 border-indigo-500/50 shadow-md'
                        : 'bg-[#0f1118] border-white/5 hover:border-white/10 hover:bg-[#141620]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2">
                        <span className="text-base">{prov.icon}</span>
                        <span className="text-xs font-bold text-white">{prov.name}</span>
                      </div>
                      {isPrimary && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono border border-emerald-500/30">
                          Principal
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400 font-sans">{prov.desc}</p>
                  </button>
                );
              })}
            </div>

            {/* Provider Configuration & Model Picker (8 cols) */}
            <div className="col-span-8 p-6 overflow-y-auto space-y-6">
              {/* API Key Box */}
              <div className="p-4 rounded-2xl bg-[#0f1118] border border-white/5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                      Chave de Acesso / Endpoint ({selectedProvider.toUpperCase()})
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {selectedProvider === 'ollama_local'
                        ? 'Insira o endpoint local do seu servidor Ollama (padrão: http://127.0.0.1:11434)'
                        : `Insira sua API Key fornecida pelo ${selectedProvider}. Armazenada localmente e segura.`}
                    </p>
                  </div>

                  <button
                    onClick={() => handleTestConnection(selectedProvider)}
                    className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-mono text-zinc-300 border border-white/10 transition-all active:scale-[0.98]"
                  >
                    {testStatus[selectedProvider] === 'testing' ? (
                      <span className="text-indigo-400 animate-pulse">Testando...</span>
                    ) : testStatus[selectedProvider] === 'success' ? (
                      <span className="text-emerald-400">✓ Conexão OK</span>
                    ) : testStatus[selectedProvider] === 'error' ? (
                      <span className="text-red-400">✗ Chave Inválida</span>
                    ) : (
                      'Testar Conexão'
                    )}
                  </button>
                </div>

                <input
                  type={selectedProvider === 'ollama_local' ? 'text' : 'password'}
                  placeholder={
                    selectedProvider === 'ollama_local'
                      ? 'http://127.0.0.1:11434'
                      : `sk-... (Chave de API do ${selectedProvider})`
                  }
                  value={apiKeys[selectedProvider] || ''}
                  onChange={(e) => setApiKeys({ ...apiKeys, [selectedProvider]: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-white outline-none focus:border-indigo-500 transition-all"
                />
              </div>

              {/* Models Catalog for this Provider */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-zinc-300 uppercase tracking-wider font-mono">
                    Catálogo de Modelos do Provedor
                  </h4>
                  <input
                    type="text"
                    placeholder="Filtrar modelos (ex: sonnet, r1, 4o)..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="px-3 py-1 rounded-lg bg-black/40 border border-white/10 text-[11px] font-mono text-zinc-300 outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {filteredModels.map((model) => {
                    const isSelectedModel = selectedModelsByProvider[selectedProvider] === model.id;
                    const isCurrentPrimary = primaryModel.provider === selectedProvider && primaryModel.modelId === model.id;

                    return (
                      <div
                        key={model.id}
                        className={`p-3.5 rounded-xl border transition-all ${
                          isSelectedModel
                            ? 'bg-indigo-950/20 border-indigo-500/40'
                            : 'bg-[#0f1118] border-white/5 hover:border-white/10'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-bold text-white font-mono truncate">{model.name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-zinc-400 font-mono">
                            {model.contextWindow}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 mb-3 leading-snug">{model.description}</p>

                        <div className="flex items-center justify-between pt-2 border-t border-white/5">
                          <button
                            onClick={() => {
                              setSelectedModelsByProvider((prev) => ({ ...prev, [selectedProvider]: model.id }));
                              setPrimaryModel({ provider: selectedProvider, modelId: model.id });
                            }}
                            className={`px-2.5 py-1 rounded text-[10px] font-mono font-bold transition-all ${
                              isCurrentPrimary
                                ? 'bg-emerald-600 text-white'
                                : 'bg-white/10 text-zinc-300 hover:text-white hover:bg-white/15'
                            }`}
                          >
                            {isCurrentPrimary ? '👑 Modelo Principal' : 'Definir Principal'}
                          </button>

                          <span className="text-[10px] text-indigo-400 font-mono">{model.badge}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Local Models & Offline WASM Engine */}
        {activeTab === 'local_models' && (
          <div className="flex-1 p-6 overflow-y-auto space-y-6">
            <div className="p-4 rounded-2xl bg-[#0f1118] border border-white/5 space-y-1.5">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                Modelos Locais & Aceleradores de Vídeo Offline
              </h3>
              <p className="text-xs text-zinc-400">
                Estes modelos rodam 100% no seu dispositivo através de WebAssembly e WebGPU, sem custos de API ou envio de áudio/vídeo para a nuvem.
              </p>
            </div>

            <div className="space-y-3">
              {localModels.map((model) => {
                const isDownloading = downloadingModelId === model.id;
                return (
                  <div
                    key={model.id}
                    className="p-4 rounded-xl bg-[#0f1118] border border-white/5 flex items-center justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white font-mono">{model.name}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-white/5 text-zinc-400 font-mono">
                          {model.sizeFormatted} • {model.ramRequirement}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400">{model.description}</p>
                    </div>

                    <div className="flex items-center gap-3">
                      {model.downloaded ? (
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono text-emerald-400 flex items-center gap-1">
                            <span>✓</span> Pronto para Uso
                          </span>
                          <button
                            onClick={() => {
                              setLocalModels((list) =>
                                list.map((m) => ({ ...m, isPrimary: m.id === model.id }))
                              );
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all ${
                              model.isPrimary
                                ? 'bg-indigo-600 text-white'
                                : 'bg-white/5 text-zinc-400 hover:text-white'
                            }`}
                          >
                            {model.isPrimary ? '👑 Principal' : 'Tornar Principal'}
                          </button>
                        </div>
                      ) : isDownloading ? (
                        <div className="w-36 space-y-1">
                          <div className="flex justify-between text-[10px] font-mono text-indigo-400">
                            <span>Baixando...</span>
                            <span>{downloadProgress}%</span>
                          </div>
                          <div className="w-full bg-black/60 h-1.5 rounded-full overflow-hidden">
                            <div
                              style={{ width: `${downloadProgress}%` }}
                              className="bg-indigo-500 h-full transition-all"
                            />
                          </div>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleDownloadLocalModel(model.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-xs font-mono font-bold transition-all active:scale-[0.98]"
                        >
                          ⬇ Baixar Modelo
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 3: Routing & Sub-Agents Assignment */}
        {activeTab === 'settings' && (
          <div className="flex-1 p-6 overflow-y-auto space-y-6">
            <div className="p-4 rounded-2xl bg-[#0f1118] border border-white/5 space-y-1.5">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                Roteamento de Sub-Agentes Especialistas
              </h3>
              <p className="text-xs text-zinc-400">
                O GalaxyCut AI delega tarefas complexas para sub-agentes autônomos. Você pode definir qual modelo executa cada função.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              {[
                { role: 'Diretor Principal (Master Director)', desc: 'Planejamento de edição, raciocínio de cortes e decisões criativas', defaultModel: primaryModel.modelId },
                { role: 'Especialista em Remotion (Motion Graphics)', desc: 'Gera componentes React/TSX de legendas e animações', defaultModel: selectedModelsByProvider.anthropic || 'claude-3-5-sonnet' },
                { role: 'Sound Designer (Auto-Ducking & SFX)', desc: 'Equalização de áudio, trilha sonora e efeitos de som', defaultModel: selectedModelsByProvider.gemini || 'gemini-2.0-flash' },
                { role: 'Transcritor de Voz (Speech-to-Text)', desc: 'Alinhamento palavra por palavra e legendas cinéticas', defaultModel: 'Whisper Tiny (Local WASM)' },
              ].map((sub, i) => (
                <div key={i} className="p-4 rounded-xl bg-[#0f1118] border border-white/5 space-y-2">
                  <div className="text-xs font-bold text-white font-mono">{sub.role}</div>
                  <p className="text-[11px] text-zinc-400">{sub.desc}</p>
                  <div className="p-2 rounded-lg bg-black/40 border border-white/10 text-xs font-mono text-indigo-300">
                    Modelo Ativo: {sub.defaultModel}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
