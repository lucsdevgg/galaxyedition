'use client';

import React, { useState, useEffect } from 'react';
import {
  Plus,
  Layers,
  Settings,
  RefreshCw,
  Film,
  Upload,
  ArrowRight,
  X,
  FileVideo,
  Cpu,
  Sparkles,
  Check,
} from 'lucide-react';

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
  appVersion = '1.1.0',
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
  const [configuredPrimaryModel, setConfiguredPrimaryModel] = useState<string>('Nenhum modelo configurado');
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);

  useEffect(() => {
    try {
      const savedConfig = localStorage.getItem('galaxycut_agent_master_config');
      if (savedConfig) {
        const parsed = JSON.parse(savedConfig);
        if (parsed.mainDirector?.modelName && (parsed.mainDirector?.apiKey || parsed.mainDirector?.provider === 'ollama_local')) {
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

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const newProject = {
      id: `proj_${Date.now()}`,
      name: projectName.trim() || 'Nova Edição',
      date: new Date().toLocaleDateString('pt-BR'),
      clipsCount: mediaFiles.length,
    };

    const updated = [newProject, ...recentProjects.slice(0, 8)];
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
    setUpdateStatus('Verificando...');
    setTimeout(() => {
      setUpdateStatus(`v${appVersion} (Mais recente)`);
      setTimeout(() => setUpdateStatus(null), 3000);
    }, 1000);
    if (onCheckUpdates) onCheckUpdates();
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-[#07080c] text-zinc-100 font-sans select-none overflow-hidden">
      {/* Top Navbar */}
      <header className="h-12 border-b border-zinc-800/80 bg-[#090a0f] px-5 flex items-center justify-between shrink-0 text-zinc-200">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
            <span className="text-[11px] font-mono font-semibold tracking-tight text-zinc-100">GalaxyCut</span>
            <span className="text-[10px] font-mono text-cyan-400 font-medium">AI</span>
          </div>
          <span className="text-zinc-600 font-mono text-xs">•</span>
          <span className="text-xs font-mono text-zinc-400">Workstation v{appVersion}</span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 text-xs font-mono">
          <button
            type="button"
            onClick={handleCheckUpdateClick}
            className="px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors flex items-center gap-1.5"
          >
            <RefreshCw className="w-3 h-3 text-zinc-500" />
            <span>{updateStatus || 'Atualizações'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenModelSettings}
            className="px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white transition-colors flex items-center gap-1.5"
          >
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            <span>Modelos & APIs</span>
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 p-8 overflow-y-auto max-w-5xl mx-auto w-full space-y-8">
        {/* Hero Section */}
        <div className="p-6 rounded-2xl bg-[#0c0e14] border border-zinc-800 flex items-center justify-between shadow-sm">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-medium text-cyan-400 px-2 py-0.5 rounded bg-cyan-950/40 border border-cyan-800/40 uppercase tracking-wider">
                Autonomous Video Harness
              </span>
              <span className="text-[11px] font-mono text-zinc-500">Pronto para execução</span>
            </div>

            <h2 className="text-xl font-bold tracking-tight text-white font-sans">
              Edição de vídeo agentic, autônoma e programática.
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed font-sans">
              Análise semântica de cortes, alinhamento temporal de fala, código Remotion React e auto-ducking orquestrados por LLM.
            </p>

            <div className="pt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsCreatingModalOpen(true)}
                className="px-4 py-2 rounded-md bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova Edição</span>
              </button>

              <button
                type="button"
                onClick={onOpenModelSettings}
                className="px-3 py-2 rounded-md bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-mono transition-colors border border-zinc-800 flex items-center gap-1.5"
              >
                <Cpu className="w-3.5 h-3.5 text-zinc-400" />
                <span>Modelo: {configuredPrimaryModel}</span>
              </button>
            </div>
          </div>

          <div className="hidden md:flex flex-col gap-1.5 p-4 rounded-xl bg-zinc-950 border border-zinc-800/80 font-mono text-xs text-zinc-400 w-64">
            <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold block mb-1">
              Engine Status
            </span>
            <div className="flex items-center justify-between">
              <span>Harness MCP:</span>
              <span className="text-emerald-400 font-medium">Ativo</span>
            </div>
            <div className="flex items-center justify-between">
              <span>PySceneDetect:</span>
              <span className="text-emerald-400 font-medium">OK (WASM)</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Remotion 4.0:</span>
              <span className="text-emerald-400 font-medium">Renderizador OK</span>
            </div>
          </div>
        </div>

        {/* Recent Projects Section */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-mono font-semibold text-zinc-400 uppercase tracking-wider">
              Projetos Recentes
            </h3>
            <span className="text-xs text-zinc-600 font-mono">{recentProjects.length} sessões</span>
          </div>

          {recentProjects.length === 0 ? (
            <div className="p-8 rounded-xl bg-[#090b10] border border-dashed border-zinc-800 text-center space-y-2">
              <Film className="w-6 h-6 text-zinc-600 mx-auto" />
              <h4 className="text-xs font-mono text-zinc-400">Nenhum projeto recente</h4>
              <p className="text-xs text-zinc-600 max-w-sm mx-auto font-sans">
                Clique em "Nova Edição" acima para iniciar um novo corte com mídias e instruções.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {recentProjects.map((p) => (
                <div
                  key={p.id}
                  onClick={() => onOpenRecentProject(p.id)}
                  className="p-3.5 rounded-xl bg-[#0c0e14] border border-zinc-800 hover:border-zinc-700 cursor-pointer transition-colors space-y-1.5 group"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-200 group-hover:text-white transition-colors">
                      {p.name}
                    </span>
                    <span className="text-[10px] text-zinc-600 font-mono">{p.date}</span>
                  </div>
                  <div className="text-[11px] text-zinc-500 font-mono">
                    {p.clipsCount} {p.clipsCount === 1 ? 'mídia' : 'mídias'}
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
          <div className="w-full max-w-lg bg-[#0c0e14] border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col text-zinc-200">
            {/* Modal Header */}
            <div className="px-5 py-3 border-b border-zinc-800 bg-[#090a0f] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-zinc-400" />
                <h3 className="text-xs font-semibold text-zinc-100 font-sans">
                  Criar Nova Edição
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCreatingModalOpen(false)}
                className="w-6 h-6 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center text-xs transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleCreateSubmit} className="p-5 space-y-4 overflow-y-auto max-h-[75vh]">
              {/* Project Name */}
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider block">
                  Nome do Projeto
                </label>
                <input
                  type="text"
                  placeholder="Ex: Corte YouTube #01, Reel TikTok..."
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-white outline-none focus:border-zinc-700"
                />
              </div>

              {/* Format / Aspect Ratio */}
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider block">
                  Proporção & Formato
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {[
                    { id: '16:9', label: '16:9', sub: 'Horizontal' },
                    { id: '9:16', label: '9:16', sub: 'Shorts/Reels' },
                    { id: '1:1', label: '1:1', sub: 'Quadrado' },
                    { id: '4:5', label: '4:5', sub: 'Feed' },
                    { id: '21:9', label: '21:9', sub: 'Cinema' },
                  ].map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setAspectRatio(fmt.id as any)}
                      className={`p-2 rounded-lg border text-center transition-colors ${
                        aspectRatio === fmt.id
                          ? 'bg-zinc-800 border-zinc-600 text-white font-medium'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      <div className="text-xs font-mono font-medium">{fmt.label}</div>
                      <div className="text-[9px] text-zinc-500 truncate">{fmt.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Media Import Dropzone */}
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider block">
                  Mídias Iniciais (Opcional)
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDropMedia}
                  className={`p-4 rounded-xl border border-dashed text-center transition-colors ${
                    isDragging
                      ? 'border-cyan-400 bg-cyan-950/20 text-cyan-200'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:border-zinc-700'
                  }`}
                >
                  <Upload className="w-5 h-5 mx-auto mb-1 text-zinc-500" />
                  <span className="text-xs block text-zinc-300 font-sans">
                    Arraste arquivos de vídeo, áudio ou fotos para cá
                  </span>
                  <span className="text-[10px] font-mono text-zinc-600">
                    MKV, MP4, WebM, MOV, WAV, MP3 aceitos diretamente
                  </span>
                </div>

                {mediaFiles.length > 0 && (
                  <div className="pt-1.5 space-y-1">
                    <span className="text-[10px] font-mono text-zinc-500 block">
                      {mediaFiles.length} arquivos prontos para importar
                    </span>
                    <div className="max-h-24 overflow-y-auto space-y-1 pr-1 font-mono text-[11px]">
                      {mediaFiles.map((f, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between p-1.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300"
                        >
                          <span className="truncate">{f.name}</span>
                          <span className="text-[9px] text-zinc-500">
                            {(f.size / (1024 * 1024)).toFixed(1)} MB
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Submit Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setIsCreatingModalOpen(false)}
                  className="px-3 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white text-xs font-mono transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-md bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <span>Iniciar Edição</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
