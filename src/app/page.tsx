'use client';

import React, { useState, useEffect, Component, ErrorInfo, ReactNode } from 'react';
import { ModelProvisioningWizard } from '@/components/setup/ModelProvisioningWizard';
import { ProjectLauncherHub, NewProjectFormData } from '@/components/setup/ProjectLauncherHub';
import { AgentHarnessWorkspace } from '@/components/harness/AgentHarnessWorkspace';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ClientErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('GalaxyCut AI Client Exception caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#07080b] p-6 text-zinc-200 select-none font-sans">
          <div className="max-w-md w-full p-6 rounded-2xl bg-[#0c0e14] border border-hairline shadow-2xl space-y-4 text-center">
            <div className="w-10 h-10 rounded-xl bg-rose-950/60 border border-rose-800/40 text-rose-400 flex items-center justify-center mx-auto text-lg font-bold">
              !
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-zinc-100 font-mono">Recuperação de Sessão</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Um estado transitório foi interceptado com sucesso. Clique abaixo para restaurar a interface do estúdio.
              </p>
            </div>
            {this.state.error?.message && (
              <pre className="p-2.5 rounded bg-[#08090d] border border-hairline text-rose-300 font-mono text-[10px] overflow-x-auto text-left max-h-24 timeline-scroll">
                {this.state.error.message}
              </pre>
            )}
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, error: null });
                window.location.reload();
              }}
              className="w-full py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-all btn-tactile shadow-sm"
            >
              Restaurar Estúdio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function Page() {
  const [appState, setAppState] = useState<'loading' | 'setup' | 'launcher' | 'workspace'>('loading');
  const [activeProjectData, setActiveProjectData] = useState<NewProjectFormData>({
    projectName: 'Edição Sem Título',
    aspectRatio: '16:9',
    fps: 60,
    initialPrompt: '',
    mediaFiles: [],
  });

  useEffect(() => {
    try {
      const isConfigured = localStorage.getItem('galaxycut_ai_configured');
      if (isConfigured === 'true') {
        setAppState('launcher');
      } else {
        setAppState('setup');
      }
    } catch {
      setAppState('setup');
    }
  }, []);

  if (appState === 'loading') {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#07080c] select-none">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan-500 border-t-transparent shadow-lg" />
          <p className="text-xs font-mono text-cyan-300">Inicializando GalaxyCut AI Engine...</p>
        </div>
      </div>
    );
  }

  return (
    <ClientErrorBoundary>
      {appState === 'setup' && (
        <ModelProvisioningWizard
          onComplete={() => setAppState('launcher')}
          isInitialSetup={true}
        />
      )}

      {appState === 'launcher' && (
        <ProjectLauncherHub
          onStartNewProject={(data) => {
            setActiveProjectData(data);
            setAppState('workspace');
          }}
          onOpenRecentProject={(projectId) => {
            setActiveProjectData({
              projectName: `Projeto ${projectId.replace('project_', '')}`,
              aspectRatio: '16:9',
              fps: 60,
              initialPrompt: '',
              mediaFiles: [],
            });
            setAppState('workspace');
          }}
          onOpenModelSettings={() => setAppState('setup')}
        />
      )}

      {appState === 'workspace' && (
        <AgentHarnessWorkspace
          projectData={activeProjectData}
          onReturnToLauncher={() => setAppState('launcher')}
          onOpenModelSettings={() => setAppState('setup')}
        />
      )}
    </ClientErrorBoundary>
  );
}
