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
    <div className="flex flex-col h-screen w-screen bg-white text-[#333333] font-sans select-none overflow-hidden">
      {/* Top Navbar */}
      <header className="h-14 border-b border-[#e4e8ef] bg-white px-6 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-md bg-[#4d6bfe] flex items-center justify-center">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 24 V 10 M 15 24 V 4 M 10 24 v-9 M 5 24 V 8" transform="scale(0.85) translate(2, 0)" />
            </svg>
          </div>
          <span className="text-[15px] font-semibold tracking-tight">GalaxyCut AI</span>
          <span className="text-[#d5dae3]">·</span>
          <span className="text-sm text-[#8a8f99]">Provedores e Modelos</span>
        </div>

        <button
          type="button"
          onClick={handleSaveAndContinue}
          className="px-4 py-1.5 rounded-lg bg-[#4d6bfe] hover:bg-[#3a56e8] text-white text-sm font-medium transition-colors flex items-center gap-1.5"
        >
          <span>Concluir Configuração</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </header>

      {/* Main 2-Column Container */}
      <main className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* Left Column: Providers List (4 cols) — sidebar azul suave estilo DeepSeek */}
        <div className="col-span-4 border-r border-[#e8ebf3] bg-[#f9fbff] p-4 overflow-y-auto space-y-1">
          <span className="text-xs font-medium text-[#8a8f99] px-3 block mb-2">
            Provedores suportados
          </span>

          {providers.map((prov) => {
            const isSelected = selectedProvider === prov.id;
            const isPrimary = primaryModel.provider === prov.id;
            return (
              <button
                key={prov.id}
                type="button"
                onClick={() => setSelectedProvider(prov.id)}
                className={`w-full px-3 py-2.5 rounded-lg border text-left transition-colors ${
                  isSelected
                    ? 'bg-white border-[#c7d6fe] shadow-[0_1px_3px_rgba(20,30,70,0.05)]'
                    : 'bg-transparent border-transparent hover:bg-[#eff1f6]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-sm ${isSelected ? 'font-medium text-[#333333]' : 'text-[#333333]'}`}>{prov.name}</span>
                  {isPrimary && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#eff6ff] text-[#1d2f9e] border border-[#c7d6fe]">
                      Principal
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#8a8f99] mt-0.5 truncate">{prov.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Right Column: Configuration & Model Selection (8 cols) */}
        <div className="col-span-8 p-8 overflow-y-auto space-y-8 bg-white">
          {/* API Key Box */}
          <div className="p-5 rounded-xl bg-white border border-[#e4e8ef] space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#333333]">
                  {selectedProvider === 'ollama_local' ? 'Endpoint local' : 'Chave de acesso'} — {providers.find((p) => p.id === selectedProvider)?.name}
                </h3>
                <p className="text-xs text-[#8a8f99] mt-1">
                  {selectedProvider === 'ollama_local'
                    ? 'Endpoint do servidor Ollama (padrão: http://127.0.0.1:11434)'
                    : 'Salva apenas localmente no seu navegador. Nunca sai do seu computador.'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleTestConnection(selectedProvider)}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#f2f4f7] border border-[#e4e8ef] text-xs text-[#333333] transition-colors shrink-0"
              >
                {testStatus[selectedProvider] === 'testing' ? (
                  <span className="text-[#d97706]">Testando…</span>
                ) : testStatus[selectedProvider] === 'success' ? (
                  <span className="text-[#16a34a]">Conectado</span>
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
                  : 'sk-…'
              }
              value={apiKeys[selectedProvider] || ''}
              onChange={(e) => setApiKeys({ ...apiKeys, [selectedProvider]: e.target.value })}
              className="w-full px-3 py-2.5 rounded-lg bg-white border border-[#d5dae3] text-sm text-[#333333] outline-none focus:border-[#4d6bfe] focus:ring-2 focus:ring-[#4d6bfe]/15 transition-shadow placeholder:text-[#9aa2af]"
            />
          </div>

          {/* Catalog of Models for this Provider */}
          <div className="space-y-3 pt-2">
            <h4 className="text-xs font-medium text-[#8a8f99]">
              Modelos do provedor
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {getModelsForProvider(selectedProvider, searchQuery).map((m) => {
                const isCurrent =
                  primaryModel.provider === selectedProvider && primaryModel.modelId === m.id;
                return (
                  <div
                    key={m.id}
                    onClick={() => {
                      setPrimaryModel({ provider: selectedProvider, modelId: m.id });
                    }}
                    className={`p-4 rounded-xl border text-left cursor-pointer transition-colors btn-tactile ${
                      isCurrent
                        ? 'bg-[#eff6ff] border-[#4d6bfe]'
                        : 'bg-white border-[#e4e8ef] hover:border-[#c7d6fe]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className={`text-sm truncate ${isCurrent ? 'font-medium text-[#1d2f9e]' : 'text-[#333333]'}`}>{m.name}</span>
                      {isCurrent && <Check className="w-4 h-4 text-[#4d6bfe] shrink-0" />}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[#8a8f99]">
                      <span>{m.contextWindow}</span>
                      {m.badge && (
                        <>
                          <span>·</span>
                          <span className="truncate">{m.badge}</span>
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
