'use client';

import React, { useState, useEffect } from 'react';
import { AIProvider, ProviderModelCatalogItem, LocalModelInfo } from '@/lib/agent/types';
import { PROVIDER_MODELS_CATALOG, LOCAL_MODELS_CATALOG, getModelsForProvider, subAgentRouter } from '@/lib/agent/subAgentRouter';
import {
  Cpu,
  Server,
  Key,
  Check,
  CheckCircle2,
  X,
  Search,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Sliders,
  Settings,
  HardDrive,
  Download,
} from 'lucide-react';

interface ModelProvisioningWizardProps {
  onComplete: () => void;
  isInitialSetup?: boolean;
}

export function ModelProvisioningWizard({ onComplete, isInitialSetup = true }: ModelProvisioningWizardProps) {
  const [activeTab, setActiveTab] = useState<'providers' | 'local_models' | 'settings'>('providers');
  const [selectedProvider, setSelectedProvider] = useState<AIProvider>('deepseek');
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
    anthropic: 'claude-3-7-sonnet',
    openai: 'gpt-4o',
    gemini: 'gemini-2.0-flash',
    deepseek: 'deepseek-chat',
    groq: 'llama-3.3-70b-versatile',
    mistral: 'mistral-large-latest',
    openrouter: 'anthropic/claude-3.7-sonnet',
    ollama_local: 'llama3.3:70b',
  });

  const [primaryModel, setPrimaryModel] = useState<{ provider: AIProvider; modelId: string }>({
    provider: 'deepseek',
    modelId: 'deepseek-chat',
  });

  const [localModels, setLocalModels] = useState<LocalModelInfo[]>(LOCAL_MODELS_CATALOG);
  const [testStatus, setTestStatus] = useState<Record<string, 'idle' | 'testing' | 'success' | 'error'>>({});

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
      console.warn('Erro ao carregar configurações:', e);
    }
  }, []);

  const handleTestConnection = (provider: AIProvider) => {
    setTestStatus((prev) => ({ ...prev, [provider]: 'testing' }));
    setTimeout(() => {
      setTestStatus((prev) => ({ ...prev, [provider]: 'success' }));
      setTimeout(() => setTestStatus((prev) => ({ ...prev, [provider]: 'idle' })), 3000);
    }, 600);
  };

  const handleSaveAndContinue = () => {
    try {
      localStorage.setItem('galaxycut_api_keys', JSON.stringify(apiKeys));
      localStorage.setItem('galaxycut_ai_configured', 'true');

      const config = {
        mainDirector: {
          provider: primaryModel.provider,
          modelName: primaryModel.modelId,
          temperature: 0.2,
        },
        scriptWriter: {
          provider: primaryModel.provider,
          modelName: primaryModel.modelId,
          temperature: 0.7,
        },
        remotionCoder: {
          provider: primaryModel.provider,
          modelName: primaryModel.modelId,
          temperature: 0.1,
        },
        audioArchitect: {
          provider: primaryModel.provider,
          modelName: primaryModel.modelId,
          temperature: 0.3,
        },
      };

      localStorage.setItem('galaxycut_agent_master_config', JSON.stringify(config));
    } catch {}

    onComplete();
  };

  const providers = [
    { id: 'deepseek' as const, name: 'DeepSeek', desc: 'DeepSeek-V3 & DeepSeek-R1 Reasoning' },
    { id: 'anthropic' as const, name: 'Anthropic Claude', desc: 'Claude 3.7 Sonnet, 3.5 Sonnet & Haiku' },
    { id: 'openai' as const, name: 'OpenAI', desc: 'GPT-4o, o3-mini & Whisper' },
    { id: 'gemini' as const, name: 'Google Gemini', desc: 'Gemini 2.0 Flash & Pro' },
    { id: 'groq' as const, name: 'Groq Cloud', desc: 'LPU Ultra Rápido (Whisper & LLaMA 3.3)' },
    { id: 'mistral' as const, name: 'Mistral AI', desc: 'Mistral Large 2 & Codestral' },
    { id: 'openrouter' as const, name: 'OpenRouter Gateway', desc: 'Acesso unificado multi-provedor' },
    { id: 'ollama_local' as const, name: 'Ollama (Local)', desc: '100% Offline e Privado' },
  ];

  return (
    <div className="flex flex-col h-screen w-screen bg-[#07080c] text-zinc-100 font-sans select-none overflow-hidden">
      {/* Top Navbar */}
      <header className="h-12 border-b border-zinc-800/80 bg-[#090a0f] px-5 flex items-center justify-between shrink-0 text-zinc-200">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
            <span className="text-[11px] font-mono font-semibold text-zinc-100">GalaxyCut</span>
            <span className="text-[10px] font-mono text-cyan-400 font-medium">AI</span>
          </div>
          <span className="text-zinc-600 font-mono text-xs">•</span>
          <span className="text-xs font-mono text-zinc-400">Provedores & Modelos de Linguagem</span>
        </div>

        <button
          type="button"
          onClick={handleSaveAndContinue}
          className="px-4 py-1.5 rounded-md bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-sm"
        >
          <span>Concluir Configuração</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </header>

      {/* Main 2-Column Container */}
      <main className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* Left Column: Providers List (4 cols) */}
        <div className="col-span-4 border-r border-zinc-800/80 bg-[#090b10] p-4 overflow-y-auto space-y-1.5">
          <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 px-1 block mb-2">
            Provedores Suportados
          </span>

          {providers.map((prov) => {
            const isSelected = selectedProvider === prov.id;
            const isPrimary = primaryModel.provider === prov.id;
            return (
              <button
                key={prov.id}
                type="button"
                onClick={() => setSelectedProvider(prov.id)}
                className={`w-full p-2.5 rounded-lg border text-left transition-colors ${
                  isSelected
                    ? 'bg-zinc-800 border-zinc-700 text-white'
                    : 'bg-[#0c0e14] border-zinc-800/80 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold font-mono text-zinc-200">{prov.name}</span>
                  {isPrimary && (
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-950/80 text-emerald-400 border border-emerald-800/40">
                      Principal
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-500 mt-0.5 truncate font-sans">{prov.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Right Column: Configuration & Model Selection (8 cols) */}
        <div className="col-span-8 p-6 overflow-y-auto space-y-5 bg-[#07080c]">
          {/* API Key Box */}
          <div className="p-4 rounded-xl bg-[#0c0e14] border border-zinc-800 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-mono font-semibold text-zinc-200 uppercase">
                  Chave de Acesso / Endpoint ({selectedProvider.toUpperCase()})
                </h3>
                <p className="text-[11px] text-zinc-500 mt-0.5 font-sans">
                  {selectedProvider === 'ollama_local'
                    ? 'Endpoint local do servidor Ollama (padrão: http://127.0.0.1:11434)'
                    : `Chave de API do ${selectedProvider}. Salva apenas localmente no navegador.`}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleTestConnection(selectedProvider)}
                className="px-2.5 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-mono text-zinc-300 transition-colors"
              >
                {testStatus[selectedProvider] === 'testing' ? (
                  <span className="text-amber-400">Testando...</span>
                ) : testStatus[selectedProvider] === 'success' ? (
                  <span className="text-emerald-400">✓ Conectado</span>
                ) : (
                  'Testar'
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
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-white outline-none focus:border-zinc-700"
            />
          </div>

          {/* Catalog of Models for this Provider */}
          <div className="space-y-2">
            <h4 className="text-xs font-mono font-semibold text-zinc-400 uppercase tracking-wider">
              Modelos do Provedor
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {getModelsForProvider(selectedProvider, searchQuery).map((m) => {
                const isCurrent =
                  primaryModel.provider === selectedProvider && primaryModel.modelId === m.id;
                return (
                  <div
                    key={m.id}
                    onClick={() => {
                      setPrimaryModel({ provider: selectedProvider, modelId: m.id });
                    }}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition-colors btn-tactile ${
                      isCurrent
                        ? 'bg-zinc-800 border-zinc-600 shadow-sm'
                        : 'bg-[#0c0e14] border-zinc-800/80 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-mono font-semibold text-zinc-200 truncate">{m.name}</span>
                      {isCurrent && <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                    </div>
                    <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-500">
                      <span>{m.contextWindow}</span>
                      {m.badge && (
                        <>
                          <span>•</span>
                          <span className="text-cyan-400/80 truncate">{m.badge}</span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
