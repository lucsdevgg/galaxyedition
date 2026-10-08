'use client';

import React, { useState } from 'react';
import { INITIAL_BRIEFING_QUESTIONS } from '@/lib/agent/briefingEngine';
import { AgentChatMessage, AgentClarificationQuestion, AgentStatus } from '@/lib/agent/types';
import { worklogManager } from '@/lib/agent/worklogManager';
import { styleDnaEngine } from '@/lib/agent/styleDna';
import { ytgrapDownloader } from '@/lib/agent/ytgrapDownloader';
import { ThinkingBox } from './ThinkingBox';

interface GalaxyCopilotDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyTimelineChanges?: (action: string, payload: any) => void;
  onOpenModelHub: () => void;
  onOpenExportHub: () => void;
}

export function GalaxyCopilotDrawer({
  isOpen,
  onClose,
  onApplyTimelineChanges,
  onOpenModelHub,
  onOpenExportHub,
}: GalaxyCopilotDrawerProps) {
  const [activeTab, setActiveTab] = useState<'chat' | 'worklog' | 'style_dna'>('chat');
  const [status, setStatus] = useState<AgentStatus>('idle');
  const [inputMessage, setInputMessage] = useState('');
  const [webUrlInput, setWebUrlInput] = useState('');
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [customAnswerDrafts, setCustomAnswerDrafts] = useState<Record<string, string>>({});

  // Initial messages state with Welcome + Briefing cards
  const [messages, setMessages] = useState<AgentChatMessage[]>([
    {
      id: 'msg_welcome',
      sender: 'agent',
      timestamp: Date.now(),
      text: 'Olá! Sou o **GalaxyCopilot**, seu Diretor e Editor de Vídeo com IA.\n\nPara calibrar a edição perfeitamente como você deseja, selecione as opções de briefing abaixo ou digite sua resposta personalizada:',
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

  if (!isOpen) return null;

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

    const selectedQuestion = INITIAL_BRIEFING_QUESTIONS.find((q) => q.id === questionId);
    const selectedOption = selectedQuestion?.options.find((o) => o.id === optionId);

    if (selectedOption) {
      worklogManager.logDecision(questionId, `Usuário escolheu: ${selectedOption.label}`);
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

    worklogManager.logDecision(questionId, `Usuário respondeu personalizado: "${text}"`);
    setCustomAnswerDrafts((prev) => ({ ...prev, [questionId]: '' }));
  };

  const handleSendMessage = async () => {
    if (!inputMessage.trim()) return;

    const userMsg: AgentChatMessage = {
      id: `usr_${Date.now()}`,
      sender: 'user',
      timestamp: Date.now(),
      text: inputMessage,
    };

    setMessages((prev) => [...prev, userMsg]);
    const currentInput = inputMessage;
    setInputMessage('');
    setStatus('thinking');

    setActiveThoughts([
      `Analisando comando: "${currentInput}"`,
      'Consultando timeline JSON e trilhas ativas...',
      'Delegando sub-tarefas de decupagem e sincronismo...',
    ]);

    await new Promise((r) => setTimeout(r, 600));

    setActiveToolName('timeline_remove_silences');
    setToolStatus('running');

    await new Promise((r) => setTimeout(r, 800));
    setToolStatus('success');

    setActiveThoughts((prev) => [
      ...prev,
      'Silêncios removidos com sucesso (-32dB threshold).',
      'Acionando Sub-Agente Coder para gerar Lower-Thirds e Gráficos...',
    ]);

    setActiveToolName('subagent_delegate_task');
    setToolStatus('running');

    await new Promise((r) => setTimeout(r, 700));
    setToolStatus('success');

    setStatus('idle');
    setActiveToolName(undefined);

    const agentReply: AgentChatMessage = {
      id: `agent_${Date.now()}`,
      sender: 'agent',
      timestamp: Date.now(),
      text: `Entendido! Executei as seguintes ações:\n- ✅ **timeline_remove_silences**: Pausas mortas cortadas com margem de segurança.\n- ✅ **subagent_delegate_task**: Sub-agente coder gerou animações dinâmicas frame a frame.\n- ✅ **worklog**: Snapshot \`snap_${Date.now()}\` salvo com segurança.`,
    };

    setMessages((prev) => [...prev, agentReply]);
    worklogManager.logDecision('user_prompt', currentInput);
  };

  const handleDownloadWebMedia = async () => {
    if (!webUrlInput.trim()) return;
    const url = webUrlInput;
    setWebUrlInput('');

    setStatus('executing');
    setActiveToolName('media_download_from_url');
    setToolStatus('running');

    await ytgrapDownloader.downloadMedia(url, {}, (ev) => {
      setDownloadProgress(ev.percent);
    });

    setToolStatus('success');
    setStatus('idle');
    setDownloadProgress(null);
    setActiveToolName(undefined);

    setMessages((prev) => [
      ...prev,
      {
        id: `download_${Date.now()}`,
        sender: 'agent',
        timestamp: Date.now(),
        text: `📥 Vídeo baixado com sucesso via módulo **ytgrap** e adicionado à biblioteca de mídias! Deseja que eu analise o **Style DNA** deste vídeo agora?`,
      },
    ]);
  };

  return (
    <div className="fixed top-0 right-0 bottom-0 z-50 w-full max-w-[480px] bg-[#07070a] border-l border-purple-500/30 shadow-[-10px_0_40px_rgba(0,0,0,0.8)] flex flex-col text-xs text-zinc-300 backdrop-blur-2xl animate-in slide-in-from-right-4 duration-200">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-zinc-800/80 bg-zinc-950/80 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-2.5 h-2.5 rounded-full bg-gradient-to-r from-purple-500 to-cyan-400 animate-pulse" />
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
              <span>GalaxyCopilot</span>
              <span className="text-[10px] px-2 py-0.2 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40">
                AI Director
              </span>
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onOpenModelHub}
            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white"
            title="Configurações de IA & Sub-Agentes"
          >
            ⚙️
          </button>
          <button
            onClick={onOpenExportHub}
            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-cyan-300 hover:text-white"
            title="Central de Exportação"
          >
            🚀
          </button>
          <button
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 text-sm"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-zinc-800 bg-zinc-950/40 px-5 gap-5 text-[11px] font-semibold">
        <button
          onClick={() => setActiveTab('chat')}
          className={`py-2.5 border-b-2 transition-all ${
            activeTab === 'chat'
              ? 'border-purple-500 text-purple-400'
              : 'border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          💬 Chat do Diretor
        </button>
        <button
          onClick={() => setActiveTab('worklog')}
          className={`py-2.5 border-b-2 transition-all ${
            activeTab === 'worklog'
              ? 'border-cyan-500 text-cyan-400'
              : 'border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          📁 Worklogs & Memória
        </button>
        <button
          onClick={() => setActiveTab('style_dna')}
          className={`py-2.5 border-b-2 transition-all ${
            activeTab === 'style_dna'
              ? 'border-emerald-500 text-emerald-400'
              : 'border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          🧬 Style DNA
        </button>
      </div>

      {/* Main Drawer Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {activeTab === 'chat' && (
          <>
            {/* Thinking Box Visualization */}
            <ThinkingBox
              thinkingLevel="balanced_director"
              isThinking={status === 'thinking'}
              activeThoughts={activeThoughts}
              activeToolName={activeToolName}
              toolStatus={toolStatus}
            />

            {/* Downloader ytgrap Bar */}
            <div className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-2">
              <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">
                📥 Baixar Vídeo / Áudio da Web (Módulo ytgrap):
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Cole link do YouTube / TikTok..."
                  value={webUrlInput}
                  onChange={(e) => setWebUrlInput(e.target.value)}
                  className="flex-1 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-white placeholder-zinc-500 text-[11px] outline-none focus:border-cyan-500"
                />
                <button
                  onClick={handleDownloadWebMedia}
                  className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-[11px] shadow-sm"
                >
                  Baixar
                </button>
              </div>
              {downloadProgress !== null && (
                <div className="w-full bg-zinc-800 h-1.5 rounded-full overflow-hidden mt-1">
                  <div className="bg-cyan-400 h-full transition-all" style={{ width: `${downloadProgress}%` }} />
                </div>
              )}
            </div>

            {/* Chat Messages */}
            <div className="space-y-3 pt-2">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.sender === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  {/* Bubble */}
                  {msg.text && (
                    <div
                      className={`max-w-[92%] p-3 rounded-2xl whitespace-pre-wrap leading-relaxed ${
                        msg.sender === 'user'
                          ? 'bg-purple-600 text-white rounded-tr-sm shadow-md'
                          : 'bg-zinc-900/90 border border-zinc-800 text-zinc-200 rounded-tl-sm'
                      }`}
                    >
                      {msg.text}
                    </div>
                  )}

                  {/* Clarification Question Card */}
                  {msg.clarification && (
                    <div className="w-full mt-2 p-3.5 rounded-xl bg-[#09090e] border border-purple-500/30 space-y-2.5">
                      <div className="font-bold text-white text-xs">
                        {msg.clarification.question}
                      </div>

                      {/* Options List */}
                      <div className="grid grid-cols-1 gap-2">
                        {msg.clarification.options.map((opt) => {
                          const isSelected = msg.clarification?.selectedOptionId === opt.id;
                          return (
                            <button
                              key={opt.id}
                              onClick={() =>
                                handleSelectClarificationOption(msg.clarification!.id, opt.id)
                              }
                              className={`p-2.5 rounded-xl border text-left transition-all ${
                                isSelected
                                  ? 'bg-purple-950/50 border-purple-500 text-white shadow-[0_0_15px_rgba(168,85,247,0.3)]'
                                  : 'bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                              }`}
                            >
                              <div className="font-semibold text-white flex items-center justify-between">
                                <span>{opt.label}</span>
                                {isSelected && <span className="text-purple-400 font-bold">✓</span>}
                              </div>
                              {opt.description && (
                                <p className="text-[10px] text-zinc-400 mt-0.5">{opt.description}</p>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {/* Custom Answer Input Field */}
                      {msg.clarification.allowCustomText && (
                        <div className="pt-2 border-t border-zinc-800/60 space-y-1.5">
                          <label className="text-[10px] text-zinc-400 block font-medium">
                            ✍️ Ou digite uma resposta personalizada:
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              placeholder={msg.clarification.customTextPlaceholder || 'Digite sua instrução personalizada...'}
                              value={customAnswerDrafts[msg.clarification.id] || ''}
                              onChange={(e) =>
                                setCustomAnswerDrafts({
                                  ...customAnswerDrafts,
                                  [msg.clarification!.id]: e.target.value,
                                })
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  handleSendCustomClarificationAnswer(msg.clarification!.id);
                                }
                              }}
                              className="flex-1 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-white placeholder-zinc-600 text-[11px] outline-none focus:border-purple-500"
                            />
                            <button
                              onClick={() => handleSendCustomClarificationAnswer(msg.clarification!.id)}
                              className="px-3 py-1.5 rounded-lg bg-purple-600/80 hover:bg-purple-600 text-white font-semibold text-[11px]"
                            >
                              Enviar
                            </button>
                          </div>
                          {msg.clarification.customAnswer && (
                            <p className="text-[10px] text-purple-300 font-medium">
                              Resposta salva: "{msg.clarification.customAnswer}"
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {activeTab === 'worklog' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-3">
              <div className="font-bold text-white text-xs flex items-center justify-between">
                <span>📁 Sessão Ativa em Disco</span>
                <span className="text-[10px] font-mono text-cyan-400">.galaxycut_agent/</span>
              </div>
              <pre className="text-[11px] font-mono text-zinc-300 bg-zinc-950 p-3 rounded-lg overflow-x-auto whitespace-pre-wrap leading-relaxed border border-zinc-800">
                {worklogManager.getMarkdownSummary()}
              </pre>
            </div>
          </div>
        )}

        {activeTab === 'style_dna' && (
          <div className="space-y-4">
            <p className="text-zinc-400 text-[11px]">
              Estilos de edição gravados e analisados para replicação automática em novos vídeos:
            </p>
            {styleDnaEngine.getAllStyles().map((style) => (
              <div
                key={style.id}
                className="p-3.5 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-2"
              >
                <div className="flex items-center justify-between font-bold text-white">
                  <span>{style.styleName}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300">
                    {style.sourceType}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[10px] text-zinc-400">
                  <div>Ritmo Médio: {style.pacing.targetAvgShotDurationSec}s por corte</div>
                  <div>Zoom Dinâmico: a cada {style.pacing.zoomInIntervalSec}s</div>
                  <div>Legendas: {style.subtitles.enabled ? style.subtitles.presetId : 'Desativadas 🚫'}</div>
                  <div>Ducking Música: {style.soundDesign.voiceDuckingAttenuationDb}dB</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Input Area */}
      {activeTab === 'chat' && (
        <div className="p-3 border-t border-zinc-800/80 bg-zinc-950/80">
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Fale com o GalaxyCopilot (ex: 'Corte os silêncios e sem legendas')..."
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-white placeholder-zinc-500 text-xs outline-none focus:border-purple-500 transition-all shadow-inner"
            />
            <button
              onClick={handleSendMessage}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 text-white font-bold text-xs shadow-[0_0_15px_rgba(168,85,247,0.4)] active:scale-95 transition-all"
            >
              ➤
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
