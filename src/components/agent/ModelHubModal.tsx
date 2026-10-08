'use client';

import React, { useState } from 'react';
import { LOCAL_MODELS_CATALOG, subAgentRouter } from '@/lib/agent/subAgentRouter';
import { AIAgentMasterConfig, SubAgentAPIConfig, SubAgentRole } from '@/lib/agent/types';

interface ModelHubModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ModelHubModal({ isOpen, onClose }: ModelHubModalProps) {
  const [config, setConfig] = useState<AIAgentMasterConfig>(subAgentRouter.getConfig());
  const [localModels, setLocalModels] = useState(LOCAL_MODELS_CATALOG);
  const [activeTab, setActiveTab] = useState<'apis' | 'subagents' | 'local_models' | 'thinking'>('apis');
  const [savedSuccess, setSavedSuccess] = useState(false);

  if (!isOpen) return null;

  const handleSave = () => {
    subAgentRouter.updateConfig(config);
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
                Configure chaves de API, delegação de tarefas especializadas e modelos locais offline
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
                      Orquestrador
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Coordena todo o fluxo de edição, diálogo de briefing, cortes na timeline, worklogs em subpastas e exportação.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-zinc-400 mb-1 block">Provedor:</label>
                    <select
                      value={config.mainDirector.provider}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          mainDirector: { ...config.mainDirector, provider: e.target.value as any },
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700 text-white focus:border-purple-500 outline-none"
                    >
                      <option value="anthropic">Anthropic (Claude 3.5 Sonnet - Recomendado)</option>
                      <option value="openai">OpenAI (GPT-4o / GPT-4o-mini)</option>
                      <option value="deepseek">DeepSeek (DeepSeek V3 / R1)</option>
                      <option value="gemini">Google (Gemini 2.0 Flash / Pro)</option>
                      <option value="ollama_local">Ollama Local (100% Offline)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-zinc-400 mb-1 block">Chave de API:</label>
                    <input
                      type="password"
                      placeholder="sk-ant-... ou sk-proj-..."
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
              </div>
            </div>
          )}

          {activeTab === 'subagents' && (
            <div className="space-y-4">
              <p className="text-zinc-400 text-xs">
                O Diretor pode delegar tarefas especializadas para modelos dedicados para economizar tokens e acelerar a edição:
              </p>

              {[
                {
                  role: 'research_script' as SubAgentRole,
                  title: '📝 Sub-Agente de Pesquisa & Roteiro',
                  desc: 'Analisa o conteúdo bruto, extrai tópicos e sugere ganchos virais.',
                  defaultProv: 'openai',
                },
                {
                  role: 'motion_graphics_coder' as SubAgentRole,
                  title: '🎨 Sub-Agente Coder de Motion Graphics',
                  desc: 'Escreve componentes React/TSX/Canvas frame a frame para gráficos e animações.',
                  defaultProv: 'anthropic',
                },
                {
                  role: 'sound_designer' as SubAgentRole,
                  title: '🎧 Sub-Agente de Sound Design',
                  desc: 'Seleciona músicas instrumentais e sincroniza efeitos de Whoosh, Pop e Ducking.',
                  defaultProv: 'gemini',
                },
                {
                  role: 'vision_reviewer' as SubAgentRole,
                  title: '👁️ Sub-Agente de Visão & Enquadramento',
                  desc: 'Inspeciona enquadramento 9:16, rostos e leitura visual de texto.',
                  defaultProv: 'gemini',
                },
                {
                  role: 'audio_transcriber' as SubAgentRole,
                  title: '🎙️ Sub-Agente de Transcrição & Áudio',
                  desc: 'Gera alinhamento palavra por palavra e separação de faixas.',
                  defaultProv: 'groq',
                },
              ].map((sub) => {
                const current: SubAgentAPIConfig = config.delegatedSubAgents?.find((s) => s.role === sub.role) || {
                  role: sub.role,
                  provider: sub.defaultProv as any,
                  modelName: 'auto',
                  apiKey: '',
                };

                return (
                  <div key={sub.role} className="p-3.5 rounded-xl bg-zinc-900/50 border border-zinc-800 space-y-2">
                    <div className="flex items-center justify-between font-bold text-white">
                      <span>{sub.title}</span>
                      <span className="text-[10px] text-zinc-500">Opcional (Usa Diretor se vazio)</span>
                    </div>
                    <p className="text-[10px] text-zinc-400">{sub.desc}</p>
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <select
                        value={current.provider}
                        onChange={(e) => {
                          const updated = (config.delegatedSubAgents || []).filter((s) => s.role !== sub.role);
                          updated.push({ ...current, provider: e.target.value as any });
                          setConfig({ ...config, delegatedSubAgents: updated });
                        }}
                        className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-white text-[11px]"
                      >
                        <option value="anthropic">Anthropic (Claude)</option>
                        <option value="openai">OpenAI (GPT-4o)</option>
                        <option value="gemini">Google (Gemini Flash)</option>
                        <option value="groq">Groq (Ultra Rápido)</option>
                        <option value="deepseek">DeepSeek</option>
                      </select>
                      <input
                        type="password"
                        placeholder="Chave API Específica (Opcional)"
                        value={current.apiKey || ''}
                        onChange={(e) => {
                          const updated = (config.delegatedSubAgents || []).filter((s) => s.role !== sub.role);
                          updated.push({ ...current, apiKey: e.target.value });
                          setConfig({ ...config, delegatedSubAgents: updated });
                        }}
                        className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-white text-[11px] font-mono"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'local_models' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-zinc-400 text-xs">
                  Modelos locais que rodam diretamente na sua máquina sem custo de API:
                </p>
              </div>

              <div className="space-y-3">
                {localModels.map((model) => (
                  <div
                    key={model.id}
                    className="p-3.5 rounded-xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-between"
                  >
                    <div className="space-y-1 max-w-[65%]">
                      <div className="font-semibold text-white flex items-center gap-2">
                        <span>{model.name}</span>
                        {model.downloaded && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                            Baixado ✅
                          </span>
                        )}
                        {model.isPrimary && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                            Motor Primário ⭐
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-zinc-400">{model.description}</p>
                      <div className="text-[10px] text-zinc-500 flex items-center gap-2">
                        <span>Tamanho: {model.sizeFormatted}</span>
                        <span>·</span>
                        <span>RAM: {model.ramRequirement}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {model.downloaded && !model.isPrimary && (
                        <button
                          onClick={() => setPrimaryLocalModel(model.id)}
                          className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px]"
                          title="Tornar motor primário"
                        >
                          Definir Primário
                        </button>
                      )}

                      <button
                        onClick={() => toggleDownloadLocalModel(model.id)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                          model.downloaded
                            ? 'bg-zinc-800 hover:bg-rose-500/20 text-zinc-300 hover:text-rose-300'
                            : 'bg-gradient-to-r from-emerald-600 to-cyan-600 hover:brightness-110 text-white shadow-sm'
                        }`}
                      >
                        {model.downloaded ? 'Desinstalar' : 'Baixar Modelo'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'thinking' && (
            <div className="space-y-4">
              <p className="text-zinc-400 text-xs">
                Selecione a profundidade de raciocínio que o Agente Diretor deve usar durante as edições:
              </p>
              <div className="grid grid-cols-1 gap-3">
                {[
                  {
                    id: 'fast_action',
                    title: '⚡ Fast Action (Nível 1)',
                    desc: 'Execução direta de 1 passo sem planejamento longo. Ideal para cortes simples e tarefas rápidas.',
                  },
                  {
                    id: 'balanced_director',
                    title: '⚖️ Balanced Director (Nível 2 - Recomendado)',
                    desc: 'Cria plano de decupagem, analisa ritmo, aplica B-rolls, legendas e sound design com equilíbrio.',
                  },
                  {
                    id: 'deep_research',
                    title: '🧠 Deep Research & Retention (Nível 3)',
                    desc: 'Análise semântica de roteiro segundo a segundo, engenharia reversa completa e múltiplos rascunhos.',
                  },
                ].map((lvl) => (
                  <div
                    key={lvl.id}
                    onClick={() => setConfig({ ...config, thinkingLevel: lvl.id as any })}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${
                      config.thinkingLevel === lvl.id
                        ? 'bg-purple-950/30 border-purple-500 text-white shadow-[0_0_15px_rgba(168,85,247,0.2)]'
                        : 'bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    <div className="font-bold text-sm text-white mb-1">{lvl.title}</div>
                    <p className="text-xs text-zinc-400">{lvl.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-zinc-800 bg-zinc-950/80 flex items-center justify-between">
          <span className="text-xs text-emerald-400 font-medium">
            {savedSuccess ? '✅ Configurações salvas com sucesso!' : ''}
          </span>
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold"
            >
              Cancelar
            </button>
            <button
              onClick={handleSave}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 text-white text-xs font-bold shadow-[0_0_15px_rgba(168,85,247,0.4)]"
            >
              Salvar Alterações
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
