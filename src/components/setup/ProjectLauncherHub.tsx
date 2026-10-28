'use client';

import React, { useState, useEffect, useRef } from 'react';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { checkForUpdate } from '@/lib/editor/updater';
import { useUpdatePrompt } from '@/components/editor/UpdateDialog';
import { APP_VERSION } from '@/lib/editor/version';
import { LauncherMediaItem, probeMediaFiles } from '@/lib/agent/mediaFile';
// [t51] A PONTE SAI DO LAUNCHER (pedido de campo): o Modo Ponte só funciona
// DENTRO de um projeto (o poller vive no AgentCommandCenter do workspace) —
// parear fora era a receita do canal órfão. Aqui fica só o AVISO de que
// existe e o caminho: abrir projeto → ⚙ → Modo Ponte.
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
  Radio,
  Sparkles,
  Check,
  Pencil,
  Trash2,
} from 'lucide-react';

export interface NewProjectFormData {
  projectName: string;
  /** [t62/C1] identidade do projeto — a âncora da persistência da timeline
   *  do harness (launcher gera proj_*; recentes abrem pelo MESMO id).
   *  Opcional: formulários antigos/sem identidade não persistem (honesto —
   *  sem id não há âncora). */
  projectId?: string;
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:5' | '21:9' | 'custom';
  customResolution?: { width: number; height: number };
  fps: number;
  initialPrompt: string;
  mediaFiles: LauncherMediaItem[];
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
  appVersion = APP_VERSION,
  onCheckUpdates,
}: ProjectLauncherHubProps) {
  const [isCreatingModalOpen, setIsCreatingModalOpen] = useState(false);
  // [t51] isModelHubOpen morreu com o atalho da Ponte — provedores/configuram
  // DENTRO do projeto; o launcher não abre mais hub nenhum.
  const [projectName, setProjectName] = useState('Edição Sem Título');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1' | '4:5' | '21:9' | 'custom'>('16:9');
  const [fps, setFps] = useState(60);
  const [initialPrompt, setInitialPrompt] = useState('');
  const [mediaFiles, setMediaFiles] = useState<LauncherMediaItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // renomear/apagar sessão da homepage — persiste direto no localStorage
  const persistRecentProjects = (next: typeof recentProjects) => {
    setRecentProjects(next);
    try {
      localStorage.setItem('galaxycut_recent_projects', JSON.stringify(next));
    } catch {}
  };

  const handleRenameProject = (id: string) => {
    const proj = recentProjects.find((p) => p.id === id);
    if (!proj) return;
    const name = window.prompt('Novo nome da sessão:', proj.name);
    if (name === null) return; // cancelou
    persistRecentProjects(recentProjects.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name } : p)));
  };

  const handleDeleteProject = (id: string) => {
    const proj = recentProjects.find((p) => p.id === id);
    if (!proj) return;
    if (!window.confirm(`Apagar a sessão "${proj.name}" da lista?`)) return;
    persistRecentProjects(recentProjects.filter((p) => p.id !== id));
  };

  // clicar na área de mídia também abre o seletor de arquivos (não só arrastar)
  const [probingCount, setProbingCount] = useState(0);

  // clicar na área de mídia também abre o seletor (não só arrastar).
  // Desde v1.4.3: lê a duração REAL do arquivo antes de criar o clipe.
  const handlePickMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length) {
      setProbingCount((p) => p + files.length);
      const probed = await probeMediaFiles(files);
      setProbingCount((p) => Math.max(0, p - files.length));
      if (probed.length) setMediaFiles((prev) => [...prev, ...probed]);
    }
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
  };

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

  const handleDropMedia = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const files = Array.from(e.dataTransfer.files);
      setProbingCount((p) => p + files.length);
      const probed = await probeMediaFiles(files);
      setProbingCount((p) => Math.max(0, p - files.length));
      setMediaFiles((prev) => [...prev, ...probed]);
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
      // [t62/C1] o id do card é a MESMA identidade da timeline persistida
      projectId: newProject.id,
      projectName: projectName.trim() || 'Nova Edição',
      aspectRatio,
      fps,
      initialPrompt,
      mediaFiles,
    });
  };

  const handleCheckUpdateClick = async () => {
    setUpdateStatus('Verificando…');
    try {
      const info = await checkForUpdate(); // verificação REAL (desktop: GitHub; web: version.json)
      if (info) {
        useUpdatePrompt.getState().show(info); // diálogo com changelog + botão baixar
        setUpdateStatus(`v${info.version} disponível`);
      } else {
        setUpdateStatus(`v${appVersion} (mais recente)`);
      }
    } catch {
      setUpdateStatus('Não foi possível verificar');
    }
    setTimeout(() => setUpdateStatus(null), 4000);
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-[var(--s0)] text-[var(--t1)] font-sans select-none overflow-hidden">
      {/* Top Navbar */}
      <header className="h-14 border-b border-[var(--b1)] bg-[var(--s0)] px-6 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-md bg-[var(--gc-blue)] flex items-center justify-center">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 24 V 10 M 15 24 V 4 M 10 24 v-9 M 5 24 V 8" transform="scale(0.85) translate(2, 0)" />
            </svg>
          </div>
          <span className="text-[15px] font-semibold tracking-tight">GalaxyCut AI</span>
          <span className="text-[var(--b2)]">·</span>
          <span className="text-sm text-[var(--t2)]">Workstation v{appVersion}</span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCheckUpdateClick}
            className="px-3 py-1.5 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-[var(--t1)] text-sm transition-colors flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[var(--t2)]" />
            <span>{updateStatus || 'Atualizações'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenModelSettings}
            className="px-3 py-1.5 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-[var(--t1)] text-sm transition-colors flex items-center gap-1.5"
          >
            <Cpu className="w-3.5 h-3.5 text-[var(--t2)]" />
            <span>Modelos & APIs</span>
          </button>

          <ThemeToggle />
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 p-10 overflow-y-auto max-w-4xl mx-auto w-full space-y-8 timeline-scroll">
        {/* Hero Section */}
        <div className="pt-8 space-y-5">
          <div className="space-y-3 max-w-xl">
            <h2 className="text-2xl font-medium tracking-tight text-[var(--t1)]">
              Edição de vídeo agentic, autônoma e programática.
            </h2>
            <p className="text-[15px] text-[var(--t2)] leading-relaxed">
              Análise semântica de cortes, alinhamento temporal de fala, código Remotion React e auto-ducking orquestrados por LLM.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsCreatingModalOpen(true)}
              className="px-5 py-2.5 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white text-sm font-medium transition-colors flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Nova Edição</span>
            </button>

            <button
              type="button"
              onClick={onOpenModelSettings}
              className="px-4 py-2.5 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] text-[var(--t1)] text-sm transition-colors border border-[var(--b1)] flex items-center gap-2"
            >
              <Cpu className="w-4 h-4 text-[var(--t2)]" />
              <span>Modelo: {configuredPrimaryModel}</span>
            </button>

            {/* [t51] AVISO da Ponte (não é mais botão): o pareamento foi
                MOVIDO pra DENTRO do projeto — fora dele o poller não existe e
                o canal nasceria órfão. O chip AVISA que existe e ensina o
                caminho, sem abrir nada daqui. */}
            <span
              data-ponte-launcher-hint
              title="O Modo Ponte (IA externa dirigindo o editor) é configurado DENTRO do projeto: abra ou crie uma edição → ⚙ → Modo Ponte."
              className="px-3.5 py-2 rounded-lg bg-[var(--s1)] text-[var(--t2)] text-xs border border-[var(--b1)] flex items-center gap-2 select-text"
            >
              <Radio className="w-3.5 h-3.5 shrink-0" />
              <span>
                Modo Ponte: <b className="text-[var(--t1)]">dentro do projeto</b> → ⚙ → Modo Ponte
              </span>
            </span>
          </div>

          {/* [t30/P0] o convite literal da spec F0: não é modo de emergência */}
          <p className="text-xs text-[var(--t3)]">
            Não tem API key? Conecte a IA que você já usa e ganhe um Diretor no editor — plano visível, gates e reversão.
          </p>
        </div>

        {/* Recent Projects Section */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-[var(--t1)]">
              Projetos recentes
            </h3>
            <span className="text-xs text-[var(--t2)]">{recentProjects.length} sessões</span>
          </div>

          {recentProjects.length === 0 ? (
            <div className="p-10 rounded-xl bg-[var(--s1)] border border-dashed border-[var(--b2)] text-center space-y-2">
              <Film className="w-7 h-7 text-[var(--t3)] mx-auto" />
              <h4 className="text-sm text-[var(--t1)] font-medium">Nenhum projeto recente</h4>
              <p className="text-sm text-[var(--t2)] max-w-sm mx-auto">
                Clique em "Nova Edição" acima para iniciar um novo corte com mídias e instruções.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {recentProjects.map((p) => (
                <div
                  key={p.id}
                  onClick={() => onOpenRecentProject(p.id)}
                  className="p-4 rounded-xl bg-[var(--s0)] border border-[var(--b1)] hover:border-[var(--acc-border)] cursor-pointer transition-colors space-y-2 group relative"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[var(--t1)] truncate">
                      {p.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-xs text-[var(--t2)]">{p.date}</span>
                      <button
                        type="button"
                        title="Renomear sessão"
                        onClick={(e) => { e.stopPropagation(); handleRenameProject(p.id); }}
                        className="w-6 h-6 rounded-md items-center justify-center text-[var(--t2)] hover:text-[var(--t1)] hover:bg-[var(--s2)] hidden group-hover:flex"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Apagar sessão"
                        onClick={(e) => { e.stopPropagation(); handleDeleteProject(p.id); }}
                        className="w-6 h-6 rounded-md items-center justify-center text-[var(--t2)] hover:text-[var(--err)] hover:bg-[var(--s2)] hidden group-hover:flex"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-xs text-[var(--t2)]">
                    {p.clipsCount} {p.clipsCount === 1 ? 'mídia' : 'mídias'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* [t51] o hub de modelos do launcher MORREU junto com o atalho da
          Ponte — a configuração de provedores vive DENTRO do projeto
          (⚙ → Modelos & IAs). Fora do projeto, nada de pareamento. */}

      {/* Modal: Criar Nova Edição */}
      {isCreatingModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/25 flex items-center justify-center p-4 select-none">
          <div className="w-full max-w-lg bg-[var(--s0)] border border-[var(--b1)] rounded-2xl overflow-hidden shadow-[0_16px_50px_rgba(20,30,70,0.14)] flex flex-col text-[var(--t1)]">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-[var(--b1)] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Film className="w-4 h-4 text-[var(--t2)]" />
                <h3 className="text-[15px] font-semibold">
                  Criar Nova Edição
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCreatingModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-[var(--s2)] text-[var(--t2)] hover:text-[var(--t1)] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleCreateSubmit} className="p-6 space-y-5 overflow-y-auto max-h-[75vh] timeline-scroll">
              {/* Project Name */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--t2)] block">
                  Nome do projeto
                </label>
                <input
                  type="text"
                  placeholder="Ex: Corte YouTube #01, Reel TikTok…"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-sm text-[var(--t1)] outline-none focus:border-[var(--gc-blue)] focus:ring-2 focus:ring-[var(--gc-blue)]/15 transition-shadow placeholder:text-[var(--t3)]"
                />
              </div>

              {/* Format / Aspect Ratio */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--t2)] block">
                  Proporção e formato
                </label>
                <div className="grid grid-cols-5 gap-2">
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
                      className={`p-2.5 rounded-lg border text-center transition-colors ${
                        aspectRatio === fmt.id
                          ? 'bg-[var(--acc-soft)] border-[var(--gc-blue)] text-[var(--acc-text)]'
                          : 'bg-[var(--s0)] border-[var(--b1)] text-[var(--t1)] hover:border-[var(--acc-border)]'
                      }`}
                    >
                      <div className="text-sm font-medium">{fmt.label}</div>
                      <div className="text-[10px] text-[var(--t2)] truncate">{fmt.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Media Import Dropzone */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--t2)] block">
                  Mídias iniciais (opcional)
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDropMedia}
                  onClick={() => fileInputRef.current?.click()}
                  title="Clique para escolher arquivos (ou arraste para cá)"
                  className={`p-6 rounded-xl border border-dashed text-center transition-colors cursor-pointer ${
                    isDragging
                      ? 'border-[var(--gc-blue)] bg-[var(--acc-soft)] text-[var(--acc-text)]'
                      : 'border-[var(--b2)] bg-[var(--s1)] text-[var(--t2)] hover:border-[var(--acc-border)]'
                  }`}
                >
                  <Upload className="w-5 h-5 mx-auto mb-2 text-[var(--t2)]" />
                  <span className="text-sm block text-[var(--t1)]">
                    Arraste arquivos para cá — ou clique para escolher do computador
                  </span>
                  <span className="text-xs text-[var(--t2)]">
                    MKV, MP4, WebM, MOV, WAV, MP3 aceitos diretamente
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="video/*,audio/*,image/*,.mkv,.mov,.webm"
                    onChange={handlePickMedia}
                    className="hidden"
                  />
                </div>

                {mediaFiles.length > 0 && (
                  <div className="pt-1.5 space-y-1">
                    <span className="text-xs text-[var(--t2)] block">
                      {mediaFiles.length} arquivos prontos para importar
                    </span>
                    <div className="max-h-24 overflow-y-auto space-y-1 pr-1 text-xs timeline-scroll">
                      {mediaFiles.map((f, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between p-2 rounded-lg bg-[var(--s2)] border border-[var(--b1)] text-[var(--t1)]"
                        >
                          <span className="truncate">{f.name}</span>
                          <span className="text-[10px] text-[var(--t2)] shrink-0">
                            {(f.size / (1024 * 1024)).toFixed(1)} MB
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Submit Buttons */}
              <div className="pt-4 flex items-center justify-end gap-2 border-t border-[var(--b1)]">
                <button
                  type="button"
                  onClick={() => setIsCreatingModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-[var(--t1)] text-sm transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white text-sm font-medium transition-colors flex items-center gap-1.5"
                >
                  <span>Iniciar Edição</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
