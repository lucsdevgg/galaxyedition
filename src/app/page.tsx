'use client';

import React, { useState, useEffect, Component, ErrorInfo, ReactNode } from 'react';
import { ModelProvisioningWizard } from '@/components/setup/ModelProvisioningWizard';
import { ProjectLauncherHub, NewProjectFormData } from '@/components/setup/ProjectLauncherHub';
import { AgentHarnessWorkspace } from '@/components/harness/AgentHarnessWorkspace';
import { StartupUpdateOverlay } from '@/components/common/StartupUpdateOverlay';
import { UpdateDialog } from '@/components/editor/UpdateDialog';
import { APP_VERSION } from '@/lib/editor/version';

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
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[var(--s0)] p-6 text-[var(--t1)] select-none font-sans">
          <div className="max-w-md w-full p-8 rounded-2xl bg-[var(--s0)] border border-[var(--b1)] shadow-[0_8px_30px_rgba(20,30,70,0.06)] space-y-5 text-center">
            <div className="w-11 h-11 rounded-full bg-[var(--err-soft)] border border-[var(--err)]/30 text-[var(--err)] flex items-center justify-center mx-auto">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold text-[var(--t1)]">Recuperação de Sessão</h3>
              <p className="text-sm text-[var(--t2)] leading-relaxed">
                Um estado transitório foi interceptado com sucesso. Clique abaixo para restaurar a interface do estúdio.
              </p>
            </div>
            {this.state.error?.message && (
              <pre className="p-3 rounded-lg bg-[var(--s2)] border border-[var(--b1)] text-[var(--err)] font-mono text-[11px] overflow-x-auto text-left max-h-24 timeline-scroll">
                {this.state.error.message}
              </pre>
            )}
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, error: null });
                window.location.reload();
              }}
              className="w-full py-2.5 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white text-sm font-medium transition-all btn-tactile"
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
  // [lint] o estado inicial é LIDO (não "setado" depois do mount): setState dentro
  // de useEffect dispara render em cascata e pisca o "loading" sem motivo.
  const [appState, setAppState] = useState<'loading' | 'setup' | 'launcher' | 'workspace'>(() => {
    try {
      return localStorage.getItem('galaxycut_ai_configured') === 'true' ? 'launcher' : 'setup';
    } catch {
      return 'setup';
    }
  });
  const [activeProjectData, setActiveProjectData] = useState<NewProjectFormData>({
    projectName: 'Edição Sem Título',
    aspectRatio: '16:9',
    fps: 60,
    initialPrompt: '',
    mediaFiles: [],
  });

  if (appState === 'loading') {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[var(--s0)] select-none">
        <div className="flex flex-col items-center gap-4">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-[var(--gc-blue)] border-t-transparent" />
          <p className="text-sm text-[var(--t2)]">Carregando GalaxyCut AI…</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* atualização automática na inicialização (desktop): overlay com % do
          download + reinício do app. Fora do ErrorBoundary de propósito — o
          download continua mesmo se a interface der algum problema. */}
      <StartupUpdateOverlay />
      <ClientErrorBoundary>
      {appState === 'setup' && (
        <ModelProvisioningWizard
          onComplete={() => setAppState('launcher')}
          isInitialSetup={true}
        />
      )}

      {appState === 'launcher' && (
        <ProjectLauncherHub
          appVersion={APP_VERSION}
          onStartNewProject={(data) => {
            setActiveProjectData(data);
            setAppState('workspace');
          }}
          onOpenRecentProject={(projectId) => {
            setActiveProjectData({
              projectName: `Projeto ${projectId.replace('project_', '')}`,
              // [t62/C1] o recente abre pela MESMA identidade que gravou a
              // timeline — o restore do mount usa ela (sem id não há âncora)
              projectId,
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
      {/* diálogo de atualização (fluxo manual) — montado na raiz pra existir
          em TODAS as telas: wizard, launcher e workspace */}
      <UpdateDialog />
    </>
  );
}
