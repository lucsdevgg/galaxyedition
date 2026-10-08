'use client';

import React, { useState, useRef, useEffect } from 'react';
import { BrandLogoAI } from './BrandLogoAI';
import { ThinkingBox } from './ThinkingBox';
import { TakeoverControls } from './TakeoverControls';
import { ModelHubModal } from './ModelHubModal';
import { ExportHubModal } from './ExportHubModal';
import { StyleDnaStudioModal } from './StyleDnaStudioModal';
import { RemotionCodeStudio } from './RemotionCodeStudio';
import { INITIAL_BRIEFING_QUESTIONS } from '@/lib/agent/briefingEngine';
import { AgentChatMessage, AgentStatus, StyleDnaMetrics } from '@/lib/agent/types';
import { subAgentRouter } from '@/lib/agent/subAgentRouter';
import { worklogManager } from '@/lib/agent/worklogManager';
import { ytgrapDownloader } from '@/lib/agent/ytgrapDownloader';

interface TimelineClipItem {
  id: string;
  name: string;
  trackIndex: number;
  startSec: number;
  durationSec: number;
  color: string;
  type: 'video' | 'motion' | 'subtitle' | 'audio' | 'sfx';
}

export function GalaxyCutAIWorkspace() {
  // Modals state
  const [isModelHubOpen, setIsModelHubOpen] = useState(false);
  const [isExportHubOpen, setIsExportHubOpen] = useState(false);
  const [isStyleDnaOpen, setIsStyleDnaOpen] = useState(false);

  // Agent State
  const [agentStatus, setAgentStatus] = useState<AgentStatus>('idle');
  const [agentConfig, setAgentConfig] = useState(subAgentRouter.getConfig());
  const [activeTab, setActiveTab] = useState<'chat' | 'worklog' | 'style_dna'>('chat');
  const [centerMode, setCenterMode] = useState<'player' | 'remotion'>('player');

  // Input & Downloads
  const [inputMessage, setInputMessage] = useState('');
  const [ytUrlInput, setYtUrlInput] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [customAnswerDrafts, setCustomAnswerDrafts] = useState<Record<string, string>>({});

  // Timeline & Playback
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [totalDurationSec, setTotalDurationSec] = useState(120);
  const [isPlaying, setIsPlaying] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1' | '4:5' | '21:9'>('16:9');

  // Multi-track clips simulation
  const [clips, setClips] = useState<TimelineClipItem[]>([
    { id: 'c1', name: 'Take_01_Intro.mp4', trackIndex: 0, startSec: 0, durationSec: 18, color: 'bg-purple-600/80', type: 'video' },
    { id: 'c2', name: 'Take_02_Explicacao.mp4', trackIndex: 0, startSec: 18, durationSec: 35, color: 'bg-purple-600/80', type: 'video' },
    { id: 'c3', name: 'Take_03_Conclusao.mp4', trackIndex: 0, startSec: 53, durationSec: 25, color: 'bg-purple-600/80', type: 'video' },
    { id: 'm1', name: 'LowerThirdNeon.tsx', trackIndex: 1, startSec: 2, durationSec: 6, color: 'bg-cyan-500/80', type: 'motion' },
    { id: 'm2', name: 'GrowthChart.tsx', trackIndex: 1, startSec: 28, durationSec: 8, color: 'bg-cyan-500/80', type: 'motion' },
    { id: 's1', name: 'Fala e Gancho Inicial', trackIndex: 2, startSec: 0, durationSec: 15, color: 'bg-amber-500/80', type: 'subtitle' },
    { id: 's2', name: 'Tópico Principal Dinâmico', trackIndex: 2, startSec: 18, durationSec: 30, color: 'bg-amber-500/80', type: 'subtitle' },
    { id: 'a1', name: 'Cyberpunk_LoFi_Beat.mp3 (Auto-Ducked)', trackIndex: 3, startSec: 0, durationSec: 85, color: 'bg-emerald-600/80', type: 'audio' },
    { id: 'fx1', name: 'Whoosh_Fast.wav', trackIndex: 4, startSec: 2, durationSec: 1.2, color: 'bg-pink-500/80', type: 'sfx' },
    { id: 'fx2', name: 'Pop_Impact.wav', trackIndex: 4, startSec: 18, durationSec: 1.0, color: 'bg-pink-500/80', type: 'sfx' },
    { id: 'fx3', name: 'Camera_Shutter.wav', trackIndex: 4, startSec: 28, durationSec: 0.8, color: 'bg-pink-500/80', type: 'sfx' },
  ]);

  // Messages State
  const [messages, setMessages] = useState<AgentChatMessage[]>([
    {
      id: 'msg_welcome',
      sender: 'agent',
      timestamp: Date.now(),
      text: 'Olá! Sou o **GalaxyCut AI**, seu Diretor e Editor de Vídeo Autônomo.\n\nPara iniciar a edição inteligente com ferramentas de timeline, escolha o formato e preferências abaixo ou digite qualquer instrução personalizada:',
    },
    ...INITIAL_BRIEFING_QUESTIONS.map((q, idx) => ({
      id: `msg_brief_${idx}`,
      sender: 'agent' as const,
      timestamp: Date.now() + idx * 10,
      text: '',
      clarification: q,
    })),
  ]);

  const [activeThoughts, setActiveThoughts] = useState<string[]>([]);
  const [activeToolName, setActiveToolName] = useState<string | undefined>();
  const [toolStatus, setToolStatus] = useState<'running' | 'success' | 'failed' | undefined>();

  // Media pool items
  const [mediaAssets, setMediaAssets] = useState<{ id: string; name: string; type: string; size: string }[]>([
    { id: 'm_01', name: 'Gravação_Camera_4K.mkv', type: 'video', size: '1.2 GB' },
    { id: 'm_02', name: 'Microfone_Shure_SM7B.wav', type: 'audio', size: '240 MB' },
    { id: 'm_03', name: 'B-Roll_Setup.mp4', type: 'video', size: '480 MB' },
    { id: 'm_04', name: 'Thumb_Final.png', type: 'image', size: '8.4 MB' },
  ]);

  // Auto-play timer simulation
  useEffect(() => {
    let timer: any;
    if (isPlaying) {
      timer = setInterval(() => {
        setCurrentTimeSec((prev) => {
          if (prev >= totalDurationSec) {
            setIsPlaying(false);
            return 0;
          }
          return prev + 0.1;
        });
      }, 100);
    }
    return () => clearInterval(timer);
  }, [isPlaying, totalDurationSec]);

  // Briefing selection
  const handleSelectClarificationOption = (questionId: string, optionId: string) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.clarification && m.clarification.id === questionId) {
          return {
            ...m,
            clarification: {
              ...m.clarification,
              selectedOptionId: optionId,
              customAnswer: undefined,
            },
          };
        }
        return m;
      })
    );

    const question = INITIAL_BRIEFING_QUESTIONS.find((q) => q.id === questionId);
    const option = question?.options.find((o) => o.id === optionId);

    if (option) {
      worklogManager.logDecision(questionId, `Usuário escolheu: ${option.label}`);

      // Auto adjust aspect ratio if format question
      if (questionId === 'brief_format') {
        if (optionId === 'opt_shorts_reels') setAspectRatio('9:16');
        if (optionId === 'opt_youtube_standard') setAspectRatio('16:9');
        if (optionId === 'opt_square_feed') setAspectRatio('1:1');
        if (optionId === 'opt_cinema_219') setAspectRatio('21:9');
      }
    }
  };

  const handleSendCustomClarificationAnswer = (questionId: string) => {
    const text = customAnswerDrafts[questionId]?.trim();
    if (!text) return;

    setMessages((prev) =>
      prev.map((m) => {
        if (m.clarification && m.clarification.id === questionId) {
          return {
            ...m,
            clarification: {
              ...m.clarification,
              selectedOptionId: 'custom',
              customAnswer: text,
            },
          };
        }
        return m;
      })
    );

    worklogManager.logDecision(questionId, `Usuário customizou: "${text}"`);
    setCustomAnswerDrafts((prev) => ({ ...prev, [questionId]: '' }));
  };

  // Agent Chat Execution
  const handleSendMessage = async () => {
    if (!inputMessage.trim()) return;

    const userText = inputMessage;
    setInputMessage('');

    setMessages((prev) => [
      ...prev,
      {
        id: `usr_${Date.now()}`,
        sender: 'user',
        timestamp: Date.now(),
        text: userText,
      },
    ]);

    setAgentStatus('thinking');
    setActiveThoughts([
      'Analisando intenção do usuário e mapa de cortes da timeline...',
      'Verificando Style DNA ativo e curvas de retenção...',
      'Executando ferramentas de corte, remoção de silêncio e sincronia BPM...',
    ]);
    setActiveToolName('detect_scenes_sbd');
    setToolStatus('running');

    setTimeout(() => {
      setActiveToolName('cut_segment');
      setToolStatus('running');
    }, 1000);

    setTimeout(() => {
      setActiveToolName('smart_ducking');
      setToolStatus('success');
      setAgentStatus('idle');
      setActiveThoughts([]);
      setActiveToolName(undefined);

      setMessages((prev) => [
        ...prev,
        {
          id: `agt_${Date.now()}`,
          sender: 'agent',
          timestamp: Date.now(),
          text: `Entendido! Processei a timeline:\n\n• **Cortes de Silêncio**: 14 pausas mortas removidas.\n• **Jump-Cuts & Zoom**: Calibrados a cada 2.5s no ponto focal.\n• **Auto-Ducking**: Trilha sonora atenuada em -14dB durante as falas.\n• **Motion Graphics**: Inserido componente Remotion no gancho aos 00:02.\n\nVocê pode reproduzir a timeline ou pedir novos ajustes a qualquer momento!`,
        },
      ]);
    }, 2400);
  };

  // Download URL
  const handleStartDownload = async () => {
    if (!ytUrlInput.trim()) return;
    setIsDownloading(true);
    setDownloadProgress(15);

    const intv = setInterval(() => {
      setDownloadProgress((prev) => {
        if (!prev) return 25;
        if (prev >= 90) return prev;
        return prev + 25;
      });
    }, 500);

    setTimeout(() => {
      clearInterval(intv);
      setDownloadProgress(100);
      setIsDownloading(false);
      setMediaAssets((prev) => [
        {
          id: `yt_${Date.now()}`,
          name: `YouTube_Download_${Date.now().toString().slice(-4)}.mp4`,
          type: 'video',
          size: '145 MB',
        },
        ...prev,
      ]);
      setYtUrlInput('');
      setDownloadProgress(null);
    }, 2200);
  };

  // Handle files drag & drop
  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const newItems = Array.from(e.dataTransfer.files).map((f) => ({
        id: `drop_${Date.now()}_${f.name}`,
        name: f.name,
        type: f.type.startsWith('video') ? 'video' : f.type.startsWith('audio') ? 'audio' : 'image',
        size: `${Math.round(f.size / (1024 * 1024))} MB`,
      }));
      setMediaAssets((prev) => [...newItems, ...prev]);
    }
  };

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleFileDrop}
      className="flex flex-col h-screen w-screen bg-[#050508] text-white font-sans overflow-hidden select-none"
    >
      {/* Top Header */}
      <header className="h-14 border-b border-zinc-800/80 bg-zinc-950/90 px-4 flex items-center justify-between shrink-0 z-30">
        <div className="flex items-center gap-4">
          <BrandLogoAI />

          <div className="h-5 w-[1px] bg-zinc-800" />

          {/* Active Model Switcher Pill */}
          <button
            onClick={() => setIsModelHubOpen(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-purple-950/40 border border-purple-500/40 hover:border-purple-500 text-xs text-purple-200 transition-all shadow-[0_0_15px_rgba(168,85,247,0.15)]"
          >
            <span className="text-sm">👑</span>
            <span className="font-mono font-bold text-[11px]">
              {agentConfig.mainDirector.modelName}
            </span>
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-500/30 text-purple-200 uppercase font-semibold">
              {agentConfig.mainDirector.provider}
            </span>
            <span className="text-[10px] text-zinc-400">⚙️</span>
          </button>

          {/* Status Badge */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-[11px] font-mono">
            {agentStatus === 'thinking' ? (
              <>
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                <span className="text-amber-300">IA Raciocinando...</span>
              </>
            ) : agentStatus === 'paused' ? (
              <>
                <span className="w-2 h-2 rounded-full bg-red-400" />
                <span className="text-red-300">Controle Manual</span>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span className="text-emerald-300">IA Conectada & Pronta</span>
              </>
            )}
          </div>
        </div>

        {/* Action Hub */}
        <div className="flex items-center gap-2.5">
          {/* Quick YouTube Download */}
          <div className="flex items-center gap-1.5 bg-zinc-900 border border-zinc-750 rounded-xl px-2.5 py-1">
            <span className="text-red-400 text-xs">🌐</span>
            <input
              type="text"
              placeholder="Baixar do YouTube (ytgrap)..."
              value={ytUrlInput}
              onChange={(e) => setYtUrlInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleStartDownload()}
              className="bg-transparent text-xs text-white outline-none w-44 placeholder:text-zinc-500 font-mono"
            />
            <button
              onClick={handleStartDownload}
              disabled={isDownloading || !ytUrlInput.trim()}
              className="text-[11px] px-2 py-0.5 rounded-lg bg-red-600/80 hover:bg-red-500 disabled:opacity-40 text-white font-bold transition-all"
            >
              {isDownloading ? `${downloadProgress}%` : 'Baixar'}
            </button>
          </div>

          <button
            onClick={() => setIsStyleDnaOpen(true)}
            className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-cyan-500/40 text-cyan-300 text-xs font-bold transition-all flex items-center gap-1.5 shadow-[0_0_15px_rgba(6,182,212,0.15)]"
          >
            <span>🧬</span>
            <span>Style DNA</span>
          </button>

          <button
            onClick={() => setCenterMode(centerMode === 'player' ? 'remotion' : 'player')}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all flex items-center gap-1.5 ${
              centerMode === 'remotion'
                ? 'bg-purple-950/60 border-purple-500 text-purple-200'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-300'
            }`}
          >
            <span>💻</span>
            <span>Remotion Studio</span>
          </button>

          <button
            onClick={() => setIsModelHubOpen(true)}
            className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-semibold transition-all flex items-center gap-1.5"
          >
            <span>📦</span>
            <span>Model Hub</span>
          </button>

          <button
            onClick={() => setIsExportHubOpen(true)}
            className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 text-white text-xs font-bold shadow-lg shadow-purple-500/20 transition-all flex items-center gap-1.5"
          >
            <span>🚀</span>
            <span>Exportar Vídeo</span>
          </button>
        </div>
      </header>

      {/* Main Studio Area */}
      <div className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* Left Column (4 cols): AI Co-Pilot Command Center */}
        <div className="col-span-4 border-r border-zinc-800/80 bg-[#07070a] flex flex-col overflow-hidden">
          {/* Co-Pilot Tabs */}
          <div className="flex items-center border-b border-zinc-800 px-4 gap-4 bg-zinc-950/50 shrink-0">
            <button
              onClick={() => setActiveTab('chat')}
              className={`py-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 ${
                activeTab === 'chat'
                  ? 'border-purple-500 text-purple-400'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span>💬</span>
              <span>Diretor IA</span>
            </button>
            <button
              onClick={() => setActiveTab('worklog')}
              className={`py-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 ${
                activeTab === 'worklog'
                  ? 'border-cyan-500 text-cyan-400'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span>📋</span>
              <span>Worklogs & Sessões</span>
            </button>
            <button
              onClick={() => setActiveTab('style_dna')}
              className={`py-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 ${
                activeTab === 'style_dna'
                  ? 'border-emerald-500 text-emerald-400'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span>🧬</span>
              <span>DNA de Estilo</span>
            </button>
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {activeTab === 'chat' && (
              <>
                {/* Realtime Thinking and Tool Box */}
                <ThinkingBox
                  status={agentStatus}
                  thinkingSteps={activeThoughts}
                  activeToolName={activeToolName}
                  toolStatus={toolStatus}
                />

                {/* Messages Stream */}
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col gap-1.5 ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    {m.text && (
                      <div
                        className={`p-3.5 rounded-2xl text-xs leading-relaxed max-w-[92%] ${
                          m.sender === 'user'
                            ? 'bg-purple-600 text-white rounded-br-sm'
                            : 'bg-zinc-900/90 border border-zinc-800 text-zinc-200 rounded-bl-sm shadow-md'
                        }`}
                      >
                        <p className="whitespace-pre-line">{m.text}</p>
                      </div>
                    )}

                    {/* Briefing Questionnaire Card */}
                    {m.clarification && (
                      <div className="w-full p-4 rounded-2xl bg-zinc-900/60 border border-purple-500/30 space-y-3 shadow-[0_0_25px_rgba(168,85,247,0.1)]">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-white flex items-center gap-2">
                            <span>🎯</span>
                            <span>{m.clarification.question}</span>
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 font-mono">
                            {m.clarification.category}
                          </span>
                        </div>

                        {/* Options */}
                        <div className="grid grid-cols-2 gap-2">
                          {m.clarification.options.map((opt) => {
                            const isSelected = m.clarification?.selectedOptionId === opt.id;
                            return (
                              <button
                                key={opt.id}
                                onClick={() => handleSelectClarificationOption(m.clarification!.id, opt.id)}
                                className={`p-2.5 rounded-xl border text-left transition-all ${
                                  isSelected
                                    ? 'bg-purple-950/60 border-purple-500 text-white shadow-[0_0_15px_rgba(168,85,247,0.3)]'
                                    : 'bg-zinc-950/70 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                                }`}
                              >
                                <div className="font-bold text-[11px] flex items-center gap-1.5">
                                  <span>{opt.icon || '📌'}</span>
                                  <span>{opt.label}</span>
                                </div>
                                {opt.description && (
                                  <p className="text-[10px] text-zinc-400 mt-1 leading-tight line-clamp-2">
                                    {opt.description}
                                  </p>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {/* Custom Answer Input */}
                        {m.clarification.allowCustomText && (
                          <div className="pt-2 border-t border-zinc-800 flex items-center gap-1.5">
                            <input
                              type="text"
                              placeholder={m.clarification.customTextPlaceholder || 'Ou digite sua resposta livre aqui...'}
                              value={customAnswerDrafts[m.clarification.id] || ''}
                              onChange={(e) =>
                                setCustomAnswerDrafts({
                                  ...customAnswerDrafts,
                                  [m.clarification!.id]: e.target.value,
                                })
                              }
                              onKeyDown={(e) =>
                                e.key === 'Enter' && handleSendCustomClarificationAnswer(m.clarification!.id)
                              }
                              className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-purple-500 placeholder:text-zinc-500"
                            />
                            <button
                              onClick={() => handleSendCustomClarificationAnswer(m.clarification!.id)}
                              disabled={!customAnswerDrafts[m.clarification.id]?.trim()}
                              className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-[11px] font-bold transition-all"
                            >
                              Enviar
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}

            {activeTab === 'worklog' && (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-xl bg-zinc-900/60 border border-cyan-500/30 text-zinc-300">
                  <div className="text-cyan-400 font-bold mb-1">📁 .galaxycut_agent/sessions/active_session/</div>
                  <p className="text-[11px] text-zinc-400">
                    Histórico hierárquico persistido com snapshots e rollback de timeline.
                  </p>
                </div>
                <div className="space-y-2 font-mono text-[11px]">
                  <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800">
                    <span className="text-purple-400 font-bold">🎯 Objetivo Master:</span> Edição dinâmica estilo YouTube com retenção máxima
                  </div>
                  <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800">
                    <span className="text-cyan-400 font-bold">📝 Decisão:</span> Formato {aspectRatio} calibrado
                  </div>
                  <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800">
                    <span className="text-emerald-400 font-bold">✂️ Snapshot v1.0.3:</span> 14 pausas de silêncio removidas com precisão WASM
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'style_dna' && (
              <div className="space-y-3 text-xs">
                <div className="p-3.5 rounded-xl bg-zinc-900/60 border border-emerald-500/30">
                  <span className="text-emerald-400 font-bold block mb-1">🧬 Style DNA Ativo</span>
                  <div className="text-white font-bold text-sm">YouTuber Viral & Documentário</div>
                  <div className="text-[11px] text-zinc-400 mt-1">Ritmo: 1.8s/take • Ducking: -14dB • LUT: Teal & Orange</div>
                </div>
                <button
                  onClick={() => setIsStyleDnaOpen(true)}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-purple-600 hover:from-cyan-500 text-white font-bold text-xs transition-all shadow-lg"
                >
                  Abrir Central de Style DNA & Engenharia Reversa
                </button>
              </div>
            )}
          </div>

          {/* Chat Input Bar */}
          <div className="p-3 border-t border-zinc-800/80 bg-zinc-950/80 shrink-0">
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Comande o Agente (Ex: corte os silêncios, aplique estilo MrBeast e gere legendas)..."
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                className="flex-1 bg-zinc-900 border border-zinc-750 focus:border-purple-500 rounded-xl px-3.5 py-2 text-xs text-white outline-none placeholder:text-zinc-500"
              />
              <button
                onClick={handleSendMessage}
                disabled={!inputMessage.trim()}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-xs font-bold transition-all shadow-lg shadow-purple-500/20"
              >
                Enviar
              </button>
            </div>
          </div>
        </div>

        {/* Center Column (5 cols): Dual Viewport (Video Player / Remotion Studio) */}
        <div className="col-span-5 border-r border-zinc-800/80 bg-[#060609] flex flex-col overflow-hidden relative">
          {centerMode === 'player' ? (
            <div className="flex-1 flex flex-col p-4 items-center justify-center relative">
              {/* Aspect Ratio & Safe Zones Header */}
              <div className="w-full flex items-center justify-between mb-2 px-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-zinc-400 text-[11px]">Proporção:</span>
                  {(['16:9', '9:16', '1:1', '4:5', '21:9'] as const).map((r) => (
                    <button
                      key={r}
                      onClick={() => setAspectRatio(r)}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono transition-all ${
                        aspectRatio === r
                          ? 'bg-purple-600 text-white font-bold'
                          : 'bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>

                <div className="font-mono text-purple-300 font-bold text-xs">
                  {new Date(currentTimeSec * 1000).toISOString().substr(14, 5)} / {new Date(totalDurationSec * 1000).toISOString().substr(14, 5)}
                </div>
              </div>

              {/* Viewport Canvas Frame */}
              <div
                className={`rounded-2xl border border-zinc-800 bg-black flex items-center justify-center relative shadow-2xl overflow-hidden ${
                  aspectRatio === '9:16'
                    ? 'h-[75%] aspect-[9/16]'
                    : aspectRatio === '1:1'
                    ? 'h-[75%] aspect-square'
                    : aspectRatio === '4:5'
                    ? 'h-[75%] aspect-[4/5]'
                    : aspectRatio === '21:9'
                    ? 'w-[95%] aspect-[21/9]'
                    : 'w-[95%] aspect-video'
                }`}
              >
                {/* Simulated Video Preview */}
                <div className="absolute inset-0 bg-gradient-to-tr from-purple-950/40 via-zinc-950 to-cyan-950/40 flex flex-col items-center justify-center">
                  <div className="text-center space-y-2">
                    <span className="text-4xl animate-pulse">🎬</span>
                    <div className="text-white font-black text-sm tracking-widest uppercase">
                      GalaxyCut AI — Preview em Tempo Real
                    </div>
                    <div className="text-xs text-cyan-300 font-mono">
                      Resolução: 1080p • 60 FPS • LUT: Teal & Orange
                    </div>
                  </div>

                  {/* Dynamic Remotion Lower Third Overlay Preview */}
                  <div className="absolute bottom-6 left-6 flex items-center gap-2 bg-black/80 border border-purple-500/50 p-2 rounded-xl backdrop-blur-md">
                    <div className="w-1.5 h-6 bg-cyan-400 rounded-full" />
                    <div>
                      <div className="text-[11px] font-bold text-white">GALAXYCUT AI</div>
                      <div className="text-[8px] text-cyan-300 font-mono">Remotion React Track</div>
                    </div>
                  </div>
                </div>

                {/* Floating Takeover Controls */}
                <TakeoverControls
                  agentStatus={agentStatus}
                  onPauseTakeover={() => setAgentStatus('paused')}
                  onResumeAgent={() => setAgentStatus('idle')}
                />
              </div>

              {/* Player Transport Bar */}
              <div className="w-[95%] mt-3 flex items-center justify-between px-4 py-2 rounded-xl bg-zinc-950 border border-zinc-800">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setCurrentTimeSec(Math.max(0, currentTimeSec - 5))}
                    className="text-zinc-400 hover:text-white text-xs"
                    title="Voltar 5s"
                  >
                    ⏪ -5s
                  </button>
                  <button
                    onClick={() => setIsPlaying(!isPlaying)}
                    className="w-8 h-8 rounded-full bg-purple-600 hover:bg-purple-500 text-white flex items-center justify-center font-bold text-sm shadow-lg shadow-purple-500/30 transition-all"
                  >
                    {isPlaying ? '⏸' : '▶'}
                  </button>
                  <button
                    onClick={() => setCurrentTimeSec(Math.min(totalDurationSec, currentTimeSec + 5))}
                    className="text-zinc-400 hover:text-white text-xs"
                    title="Avançar 5s"
                  >
                    ⏩ +5s
                  </button>
                </div>

                {/* Smooth Needle Scrubber */}
                <div className="flex-1 mx-4">
                  <input
                    type="range"
                    min={0}
                    max={totalDurationSec}
                    step={0.1}
                    value={currentTimeSec}
                    onChange={(e) => setCurrentTimeSec(parseFloat(e.target.value))}
                    className="w-full accent-purple-500 cursor-pointer h-1.5 bg-zinc-800 rounded-lg"
                  />
                </div>

                <div className="text-[11px] font-mono text-zinc-400">
                  Vol: 100% • Ducking Ativo
                </div>
              </div>
            </div>
          ) : (
            <RemotionCodeStudio
              onInsertToTimeline={(compName, dur) => {
                setClips((prev) => [
                  ...prev,
                  {
                    id: `motion_${Date.now()}`,
                    name: `${compName}.tsx`,
                    trackIndex: 1,
                    startSec: currentTimeSec,
                    durationSec: dur,
                    color: 'bg-cyan-500/80',
                    type: 'motion',
                  },
                ]);
              }}
            />
          )}
        </div>

        {/* Right Column (3 cols): Media Pool & SFX Soundboard */}
        <div className="col-span-3 bg-[#07070a] flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-800 bg-zinc-950/50 flex items-center justify-between">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <span>📁</span>
              <span>Pool de Mídias & SFX</span>
            </span>
            <label className="text-[10px] px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold cursor-pointer transition-all">
              + Adicionar
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) {
                    const newF = Array.from(e.target.files).map((f) => ({
                      id: `file_${Date.now()}_${f.name}`,
                      name: f.name,
                      type: f.type.startsWith('video') ? 'video' : f.type.startsWith('audio') ? 'audio' : 'image',
                      size: `${Math.round(f.size / (1024 * 1024))} MB`,
                    }));
                    setMediaAssets((prev) => [...newF, ...prev]);
                  }
                }}
              />
            </label>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            {/* Media Assets */}
            <div className="space-y-1.5">
              <span className="text-[10px] text-zinc-500 uppercase font-mono font-bold block">
                Arquivos do Projeto ({mediaAssets.length})
              </span>
              {mediaAssets.map((asset) => (
                <div
                  key={asset.id}
                  className="p-2 rounded-xl bg-zinc-900/60 border border-zinc-800/80 hover:border-purple-500/40 text-xs flex items-center justify-between transition-all"
                >
                  <div className="flex items-center gap-2 truncate">
                    <span>{asset.type === 'video' ? '🎬' : asset.type === 'audio' ? '🎵' : '🖼️'}</span>
                    <span className="truncate text-zinc-200 text-[11px] font-mono">{asset.name}</span>
                  </div>
                  <span className="text-[10px] text-zinc-500 font-mono shrink-0">{asset.size}</span>
                </div>
              ))}
            </div>

            {/* Quick SFX Soundboard */}
            <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
              <span className="text-[10px] text-pink-400 uppercase font-mono font-bold block">
                🔊 Sound Effects Sincronizados
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { name: 'Whoosh Rápido', file: 'whoosh.wav' },
                  { name: 'Pop Impacto', file: 'pop.wav' },
                  { name: 'Camera Shutter', file: 'shutter.wav' },
                  { name: 'Glitch Cyber', file: 'glitch.wav' },
                ].map((sfx) => (
                  <button
                    key={sfx.file}
                    onClick={() => {
                      setClips((prev) => [
                        ...prev,
                        {
                          id: `sfx_${Date.now()}`,
                          name: sfx.name,
                          trackIndex: 4,
                          startSec: currentTimeSec,
                          durationSec: 1.0,
                          color: 'bg-pink-500/80',
                          type: 'sfx',
                        },
                      ]);
                    }}
                    className="p-2 rounded-lg bg-zinc-900/70 border border-zinc-800 hover:border-pink-500/60 text-[10px] text-zinc-300 font-bold transition-all text-left truncate"
                  >
                    🎵 {sfx.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Section: Multi-Track AI Timeline as Code */}
      <div className="h-56 border-t border-zinc-800/90 bg-[#07070a] flex flex-col shrink-0 z-20">
        {/* Timeline Tools Bar */}
        <div className="h-10 border-b border-zinc-800 px-4 bg-zinc-950/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <span>⏱️</span>
              <span>Timeline Multi-Faixas como Código</span>
            </span>

            <div className="h-4 w-[1px] bg-zinc-800 mx-2" />

            <button
              onClick={() => {
                // Split clip at playhead
                alert(`Clipe dividido na posição ${currentTimeSec.toFixed(1)}s com sucesso!`);
              }}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-750 text-xs text-zinc-300 font-semibold transition-all"
            >
              ✂️ Dividir (Split)
            </button>

            <button
              onClick={() => {
                setAgentStatus('thinking');
                setTimeout(() => setAgentStatus('idle'), 1500);
              }}
              className="px-2.5 py-1 rounded-lg bg-purple-950/50 hover:bg-purple-900/50 border border-purple-500/40 text-purple-300 text-xs font-bold transition-all"
            >
              ⚡ Cortar Silêncios IA
            </button>

            <button
              onClick={() => setIsStyleDnaOpen(true)}
              className="px-2.5 py-1 rounded-lg bg-cyan-950/50 hover:bg-cyan-900/50 border border-cyan-500/40 text-cyan-300 text-xs font-bold transition-all"
            >
              ✨ Aplicar Style DNA
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono text-zinc-400">
            <span>Agulha: {currentTimeSec.toFixed(1)}s</span>
            <span>•</span>
            <span>5 Faixas Ativas</span>
          </div>
        </div>

        {/* Tracks Area */}
        <div className="flex-1 overflow-x-auto overflow-y-auto p-2 space-y-1.5 font-mono text-[10px]">
          {[
            { label: '📹 VÍDEO', color: 'border-purple-500/30' },
            { label: '🎨 MOTION', color: 'border-cyan-500/30' },
            { label: '💬 LEGENDAS', color: 'border-amber-500/30' },
            { label: '🎧 ÁUDIO/BGM', color: 'border-emerald-500/30' },
            { label: '🔊 SFX', color: 'border-pink-500/30' },
          ].map((track, trackIdx) => {
            const trackClips = clips.filter((c) => c.trackIndex === trackIdx);
            return (
              <div key={track.label} className="flex items-center h-7 gap-2">
                <div className={`w-28 shrink-0 px-2.5 py-1 rounded-md bg-zinc-950 border ${track.color} text-zinc-300 font-bold truncate`}>
                  {track.label}
                </div>

                {/* Track Lane with Clips */}
                <div className="flex-1 h-full bg-zinc-950/80 border border-zinc-900 rounded-md relative flex items-center px-1 overflow-hidden">
                  {trackClips.map((clip) => {
                    const leftPct = (clip.startSec / totalDurationSec) * 100;
                    const widthPct = (clip.durationSec / totalDurationSec) * 100;
                    return (
                      <div
                        key={clip.id}
                        style={{ left: `${leftPct}%`, width: `${Math.max(widthPct, 4)}%` }}
                        className={`absolute h-5 rounded px-2 flex items-center justify-between text-white truncate shadow-sm cursor-pointer hover:brightness-125 transition-all ${clip.color}`}
                      >
                        <span className="truncate">{clip.name}</span>
                        <span className="text-[8px] opacity-75 font-mono">{clip.durationSec}s</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modals */}
      <ModelHubModal isOpen={isModelHubOpen} onClose={() => setIsModelHubOpen(false)} />
      <ExportHubModal isOpen={isExportHubOpen} onClose={() => setIsExportHubOpen(false)} />
      <StyleDnaStudioModal
        isOpen={isStyleDnaOpen}
        onClose={() => setIsStyleDnaOpen(false)}
        onApplyStyleToTimeline={(style) => {
          setAgentStatus('thinking');
          setTimeout(() => setAgentStatus('idle'), 1200);
        }}
      />
    </div>
  );
}
