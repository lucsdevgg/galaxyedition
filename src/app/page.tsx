'use client';

import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { ModelProvisioningWizard } from '@/components/setup/ModelProvisioningWizard';
import { ProjectLauncherHub, NewProjectFormData } from '@/components/setup/ProjectLauncherHub';
import { AgentHarnessWorkspace } from '@/components/harness/AgentHarnessWorkspace';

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
        // Starts on Setup screen if not configured yet!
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
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent shadow-lg" />
          <p className="text-xs font-mono text-indigo-300">Inicializando GalaxyCut AI Engine...</p>
        </div>
      </div>
    );
  }

  if (appState === 'setup') {
    return (
      <ModelProvisioningWizard
        onComplete={() => setAppState('launcher')}
        isInitialSetup={true}
      />
    );
  }

  if (appState === 'launcher') {
    return (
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
    );
  }

  return (
    <AgentHarnessWorkspace
      projectData={activeProjectData}
      onReturnToLauncher={() => setAppState('launcher')}
      onOpenModelSettings={() => setAppState('setup')}
    />
  );
}
