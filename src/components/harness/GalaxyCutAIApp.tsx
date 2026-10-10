'use client';

import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { ModelProvisioningWizard } from '@/components/setup/ModelProvisioningWizard';
import { ProjectLauncherHub, NewProjectFormData } from '@/components/setup/ProjectLauncherHub';
import { AgentHarnessWorkspace } from '@/components/harness/AgentHarnessWorkspace';

export function GalaxyCutAIApp() {
  const [appState, setAppState] = useState<'setup' | 'launcher' | 'workspace'>('launcher');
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
      if (isConfigured === 'false') {
        setAppState('setup');
      } else {
        setAppState('launcher');
      }
    } catch {
      setAppState('launcher');
    }
  }, []);

  return (
    <div className="min-h-screen w-full bg-[#07080b] text-zinc-100 font-sans antialiased select-none">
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
    </div>
  );
}
