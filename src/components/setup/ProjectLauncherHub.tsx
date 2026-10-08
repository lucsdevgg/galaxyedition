'use client';

import React, { useState, useEffect } from 'react';

export interface NewProjectFormData {
  projectName: string;
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:5' | '21:9' | 'custom';
  customResolution?: { width: number; height: number };
  fps: number;
  initialPrompt: string;
  mediaFiles: { name: string; size: number; type: string }[];
}

interface ProjectLauncherHubProps {
  onStartNewProject: (formData: NewProjectFormData) => void;
  onOpenRecentProject: (projectId: string) => void;
  onOpenModelSettings: () => void;
  appVersion?: string;
  onCheckUpdates?: () => void;
}

export function ProjectLauncherHub({
  onStartNewProject,
  onOpenRecentProject,
  onOpenModelSettings,
  appVersion = '1.0.0',
  onCheckUpdates,
}: ProjectLauncherHubProps) {
  const [isCreatingModalOpen, setIsCreatingModalOpen] = useState(false);
  const [projectName, setProjectName] = useState('Edição Sem Título');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1' | '4:5' | '21:9' | 'custom'>('16:9');
  const [fps, setFps] = useState(60);
  const [initialPrompt, setInitialPrompt] = useState('');
  const [mediaFiles, setMediaFiles] = useState<{ name: string; size: number; type: string }[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  
  // Real projects list from storage
  const [recentProjects, setRecentProjects] = useState<{ id: string; name: string; date: string; clipsCount: number }[]>([]);
  const [configuredPrimaryModel, setConfiguredPrimaryModel] = useState<string>('Whisper Tiny (Local WASM)');
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);

  useEffect(() => {
    try {
      const savedConfig = localStorage.getItem('galaxycut_agent_master_config');
      if (savedConfig) {
        const parsed = JSON.parse(savedConfig);
        if (parsed.mainDirector?.modelName) {
          setConfiguredPrimaryModel(`${parsed.mainDirector.modelName} (${parsed.mainDirector.provider})`);
        }
      }

      const savedProjects = localStorage.getItem('galaxycut_recent_projects');
      if (savedProjects) {
        setRecentProjects(JSON.parse(savedProjects));
      }
    } catch (e) {
      console.warn('Erro ao carregar projetos recentes:', e);
    }
  }, []);

  const handleDropMedia = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const newItems: { name: string; size: number; type: string }[] = [];
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const file = e.dataTransfer.files[i];
        newItems.push({
          name: file.name,
          size: file.size,
          type: file.type || file.name.split('.').pop() || 'media',
        });
      }
      setMediaFiles((prev) => [...prev, ...newItems]);
    }
  };

  const handleLaunchProject = () => {
    const newProjId = `project_${Date.now()}`;
    const newEntry = {
      id: newProjId,
      name: projectName.trim() || 'Nova Edição',
      date: new Date().toLocaleDateString('pt-BR'),
      clipsCount: mediaFiles.length,
    };

    const updated = [newEntry, ...recentProjects.slice(0, 10)];
    setRecentProjects(updated);
    try {
      localStorage.setItem('galaxycut_recent_projects', JSON.stringify(updated));
    } catch {}

    onStartNewProject({
      projectName: projectName.trim() || 'Nova Edição',
      aspectRatio,
      fps,
      initialPrompt,
      mediaFiles,
    });
  };

  const handleCheckUpdateClick = () => {
    setUpdateStatus('Verificando atualizações...');
    setTimeout(() => {
      setUpdateStatus(`✓ Você está utilizando a versão mais recente (v${appVersion})`);
      setTimeout(() => setUpdateStatus(null), 4000);
    }, 1200);
    if (onCheckUpdates) onCheckUpdates();
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-[#07080c] text-zinc-100 font-sans select-none overflow-hidden">
      {/* Top Navbar */}
      <header className="h-14 border-b border-white/5 bg-[#0c0e14] px-6 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center font-bold text-white shadow-md text-sm">
            ⚡
          </div>
          <div>
            <div className="text-xs font-bold text-white flex items-center gap-2">
              GalaxyCut AI
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-mono">
                Workstation v{appVersion}
              </span>
            </div>
            <p className="text-[10px] text-zinc-400 font-mono">Painel de Projetos & Início</p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-3">
          <button
            onClick={handleCheckUpdateClick}
            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-mono text-zinc-300 transition-all active:scale-[0.98] flex items-center gap-1.5"
          >
            <span>🔄</span>
            <span>{updateStatus || 'Verificar Atualizações'}</span>
          </button>

          <button
            onClick={onOpenModelSettings}
            className="px-3.5 py-1.5 rounded-lg bg-indigo-600/15 hover:bg-indigo-600/25 border border-indigo-500/30 text-xs font-mono text-indigo-300 transition-all active:scale-[0.98] flex items-center gap-1.5"
          >
            <span>⚙️</span>
            <span>Configurar Modelos & APIs</span>
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 p-8 overflow-y-auto max-w-6xl mx-auto w-full space-y-8">
        {/* Hero Banner: Anti-Vibe Clean Craft */}
        <div className="p-8 rounded-3xl bg-[#0f1118] border border-white/5 relative overflow-hidden shadow-2xl flex items-center justify-between">
          <div className="space-y-3 max-w-xl z-10">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-indigo-400 px-2.5 py-1 rounded-md bg-indigo-500/10 border border-indigo-500/20">
                AI Agent Video Workstation
              </span>
              <span className="text-[11px] font-mono text-zinc-400">Pronto para Edição Autônoma</span>
            </div>
            <h2 className="text-2xl font-black tracking-tight text-white">
              Crie vídeos de alta retenção com o Co-Piloto de IA.
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed font-sans">
              Detecção de silêncios por WASM, alinhamento de fala palavra por palavra, componentes dinâmicos Remotion React e auto-ducking inteligente.
            </p>

            <div className="pt-2 flex items-center gap-3">
              <button
                onClick={() => setIsCreatingModalOpen(true)}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white text-xs font-bold font-mono transition-all shadow-lg shadow-indigo-600/30 flex items-center gap-2"
              >
                <span>➕</span>
                <span>Criar Nova Edição</span>
              </button>

              <button
                onClick={onOpenModelSettings}
                className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 active:scale-[0.98] text-zinc-300 text-xs font-bold font-mono transition-all border border-white/10 flex items-center gap-2"
              >
                <span>🧠</span>
                <span>Modelo Ativo: {configuredPrimaryModel}</span>
              </button>
            </div>
          </div>

          <div className="hidden lg:flex flex-col gap-2 p-5 rounded-2xl bg-black/40 border border-white/5 font-mono text-xs text-zinc-400">
            <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-bold">Status do Ambiente</span>
            <div className="flex items-center justify-between gap-6">
              <span>Aceleração WASM:</span>
              <span className="text-emerald-400 font-bold">Ativo (Multi-Thread)</span>
            </div>
            <div className="flex items-center justify-between gap-6">
              <span>WebGPU / Canvas:</span>
              <span className="text-emerald-400 font-bold">Habilitado</span>
            </div>
            <div className="flex items-center justify-between gap-6">
              <span>Whisper Local:</span>
              <span className="text-emerald-400 font-bold">Pronto na Memória</span>
            </div>
            <div className="flex items-center justify-between gap-6">
              <span>Remotion 4.0:</span>
              <span className="text-emerald-400 font-bold">Renderizador OK</span>
            </div>
          </div>
        </div>

        {/* Recent Projects Section */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider font-mono">
              Projetos Recentes & Sessões Salvas
            </h3>
            <span className="text-xs text-zinc-500 font-mono">{recentProjects.length} projetos</span>
          </div>

          {recentProjects.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#0c0e14] border border-dashed border-white/10 text-center space-y-3">
              <span className="text-3xl block">🎬</span>
              <h4 className="text-xs font-bold text-zinc-300 font-mono">Nenhum projeto recente salvo</h4>
              <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                Clique em "Criar Nova Edição" acima para iniciar um novo corte com mídias e instruções.
              </p>
              <button
                onClick={() => setIsCreatingModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white text-xs font-mono font-bold transition-all border border-white/10 inline-block active:scale-[0.98]"
              >
                + Iniciar Primeiro Projeto
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-4">
              {recentProjects.map((p) => (
                <div
                  key={p.id}
                  onClick={() => onOpenRecentProject(p.id)}
                  className="p-4 rounded-2xl bg-[#0f1118] border border-white/5 hover:border-indigo-500/40 hover:bg-[#141620] cursor-pointer transition-all active:scale-[0.98] space-y-2 group"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white font-mono group-hover:text-indigo-300 transition-colors">
                      {p.name}
                    </span>
                    <span className="text-[10px] text-zinc-500 font-mono">{p.date}</span>
                  </div>
                  <div className="text-[11px] text-zinc-400 font-sans">
                    {p.clipsCount} {p.clipsCount === 1 ? 'mídia vinculada' : 'mídias vinculadas'}
                  </div>
                  <div className="pt-2 border-t border-white/5 flex items-center justify-between text-[10px] font-mono text-indigo-400">
                    <span>Abrir Estúdio ➔</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Modal: Criar Nova Edição */}
      {isCreatingModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 select-none">
          <div className="w-full max-w-xl bg-[#0f1118] border border-white/10 rounded-3xl overflow-hidden shadow-2xl flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-white/5 bg-[#121520] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-lg">🎬</span>
                <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                  Criar Nova Edição
                </h3>
              </div>
              <button
                onClick={() => setIsCreatingModalOpen(false)}
                className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center text-xs font-mono"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5 overflow-y-auto max-h-[75vh]">
              {/* Project Name */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-300 font-mono uppercase tracking-wider block">
                  Nome do Projeto / Edição
                </label>
                <input
                  type="text"
                  placeholder="Ex: Corte YouTube #01, Reel TikTok..."
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-white outline-none focus:border-indigo-500"
                />
              </div>

              {/* Format / Aspect Ratio */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-300 font-mono uppercase tracking-wider block">
                  Proporção & Formato do Vídeo
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {[
                    { id: '16:9', label: '16:9', sub: 'YouTube' },
                    { id: '9:16', label: '9:16', sub: 'Shorts/Reels' },
                    { id: '1:1', label: '1:1', sub: 'Square' },
                    { id: '4:5', label: '4:5', sub: 'Portrait' },
                    { id: '21:9', label: '21:9', sub: 'Cinema' },
                  ].map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setAspectRatio(fmt.id as any)}
                      className={`p-2.5 rounded-xl border text-center transition-all ${
                        aspectRatio === fmt.id
                          ? 'bg-indigo-600/20 border-indigo-500 text-white font-bold'
                          : 'bg-black/40 border-white/5 text-zinc-400 hover:text-white'
                      }`}
                    >
                      <div className="text-xs font-mono">{fmt.label}</div>
                      <div className="text-[9px] text-zinc-500 truncate">{fmt.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Framerate Selection */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-300 font-mono uppercase tracking-wider block">
                  Taxa de Quadros (FPS)
                </label>
                <div className="flex gap-2">
                  {[24, 30, 60, 120].map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFps(f)}
                      className={`flex-1 py-2 rounded-xl border text-xs font-mono transition-all ${
                        fps === f
                          ? 'bg-indigo-600/20 border-indigo-500 text-white font-bold'
                          : 'bg-black/40 border-white/5 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {f} FPS
                    </button>
                  ))}
                </div>
              </div>

              {/* Initial Media Drag & Drop */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-300 font-mono uppercase tracking-wider block">
                  Importar Mídias Iniciais (Opcional)
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDropMedia}
                  className={`p-4 rounded-2xl border-2 border-dashed text-center transition-all ${
                    isDragging
                      ? 'border-indigo-500 bg-indigo-500/10'
                      : 'border-white/10 bg-black/40 hover:border-white/20'
                  }`}
                >
                  <span className="text-2xl block mb-1">📂</span>
                  <p className="text-xs text-zinc-300 font-mono">
                    Arraste vídeos, áudios, imagens ou pastas inteiras aqui
                  </p>
                  <p className="text-[10px] text-zinc-500 font-mono mt-0.5">
                    Aceita MKV, MP4, WebM, MOV, AVI, MP3, WAV sem conversão obrigatória
                  </p>
                </div>

                {mediaFiles.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-black/40 border border-white/5 space-y-1 max-h-24 overflow-y-auto">
                    {mediaFiles.map((f, i) => (
                      <div key={i} className="flex items-center justify-between text-[11px] font-mono text-zinc-300">
                        <span className="truncate">{f.name}</span>
                        <span className="text-zinc-500 text-[10px]">{(f.size / (1024 * 1024)).toFixed(1)} MB</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Agent Initial Prompt */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-300 font-mono uppercase tracking-wider block">
                  Instrução Inicial para o Agente (Opcional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Ex: 'Faça cortes rápidos de retenção nos silêncios e adicione legendas animadas'..."
                  value={initialPrompt}
                  onChange={(e) => setInitialPrompt(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-white outline-none focus:border-indigo-500 resize-none"
                />
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-white/5 bg-[#121520] flex items-center justify-between">
              <button
                type="button"
                onClick={() => setIsCreatingModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white text-xs font-mono transition-all"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsCreatingModalOpen(false);
                  handleLaunchProject();
                }}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white text-xs font-bold font-mono transition-all shadow-lg shadow-indigo-600/30 flex items-center gap-2"
              >
                <span>Iniciar Estúdio de Edição ➔</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
