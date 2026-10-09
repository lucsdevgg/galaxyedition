'use client';

import React, { useState } from 'react';
import { HarnessTopNav } from './HarnessTopNav';
import { AgentCommandCenter } from './AgentCommandCenter';
import { TimelineCodeView, TimelineClipItem } from './TimelineCodeView';
import { SessionWorklogViewer } from './SessionWorklogViewer';
import { TerminalConsole } from './TerminalConsole';
import { RemotionCodeStudio } from '@/components/agent/RemotionCodeStudio';
import { StyleDnaPanel } from './StyleDnaPanel';
import { StyleDnaStudioModal } from '@/components/agent/StyleDnaStudioModal';
import { ModelHubModal } from '@/components/agent/ModelHubModal';
import { ExportHubModal } from '@/components/agent/ExportHubModal';
import { subAgentRouter } from '@/lib/agent/subAgentRouter';
import { NewProjectFormData } from '@/components/setup/ProjectLauncherHub';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Maximize2,
  Film,
  Layers,
  Code2,
  FileText,
  Terminal,
  Dna,
  Sliders,
} from 'lucide-react';

interface AgentHarnessWorkspaceProps {
  projectData: NewProjectFormData;
  onReturnToLauncher: () => void;
  onOpenModelSettings: () => void;
}

export function AgentHarnessWorkspace({
  projectData,
  onReturnToLauncher,
  onOpenModelSettings,
}: AgentHarnessWorkspaceProps) {
  const [activeView, setActiveView] = useState<'harness' | 'timeline' | 'remotion' | 'style_dna' | 'terminal' | 'worklogs'>('harness');
  const [rightInspectorTab, setRightInspectorTab] = useState<'timeline' | 'remotion' | 'style_dna' | 'worklogs' | 'terminal'>('timeline');
  const [agentStatus, setAgentStatus] = useState<'idle' | 'thinking' | 'executing' | 'paused'>('idle');
  const [agentConfig, setAgentConfig] = useState(subAgentRouter.getConfig());
  const [projectName, setProjectName] = useState(projectData.projectName || 'Edição Sem Título');

  // Modals
  const [isModelHubOpen, setIsModelHubOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isStyleDnaOpen, setIsStyleDnaOpen] = useState(false);

  // Video State
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1' | '4:5' | '21:9'>(
    (projectData.aspectRatio === 'custom' ? '16:9' : projectData.aspectRatio) as any
  );
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);

  // Real Project Media & Timeline Clips State
  const [timelineClips, setTimelineClips] = useState<TimelineClipItem[]>(() => {
    return (projectData.mediaFiles || []).map((file, idx) => ({
      id: `clip_${idx + 1}`,
      name: file.name,
      trackIndex: 0,
      startSec: idx * 10,
      durationSec: 10,
      color: 'bg-blue-600',
    }));
  });

  return (
    <div className="flex flex-col h-screen w-screen bg-[#07080c] text-zinc-100 font-sans select-none overflow-hidden">
      {/* Top Navigation */}
      <HarnessTopNav
        currentModel={agentConfig.mainDirector.modelName}
        provider={agentConfig.mainDirector.provider}
        activeView={activeView}
        onSelectView={(v) => {
          if (v === 'style_dna') {
            setRightInspectorTab('style_dna');
            setActiveView('harness');
          } else {
            setActiveView(v);
          }
        }}
        onOpenModelHub={() => setIsModelHubOpen(true)}
        onOpenExport={() => setIsExportOpen(true)}
        onReturnToLauncher={onReturnToLauncher}
        agentStatus={agentStatus}
        projectName={projectName}
        onUpdateProjectName={setProjectName}
      />

      {/* Main Workspace Body */}
      <main className="flex-1 overflow-hidden relative">
        {activeView === 'harness' && (
          <div className="h-full grid grid-cols-12 overflow-hidden">
            {/* Left 6 cols: Agent Task Runner Command Center & Reasoning Scratchpad */}
            <div className="col-span-6 border-r border-zinc-800/80 bg-[#08090d] overflow-hidden flex flex-col">
              <AgentCommandCenter
                onExecuteTool={(tool, params) => {
                  setAgentStatus('executing');
                  setTimeout(() => setAgentStatus('idle'), 1500);
                }}
                onApplyFormat={(f) => setAspectRatio(f)}
                onOpenModelHub={() => setIsModelHubOpen(true)}
              />
            </div>

            {/* Right 6 cols: Minimalist Dual-Pane Workstation (Preview Player + Studio Inspector) */}
            <div className="col-span-6 flex flex-col h-full bg-[#07080c] overflow-hidden">
              {/* Top Half: Video Preview Canvas */}
              <div className="h-[46%] border-b border-zinc-800/80 bg-[#090b10] flex flex-col overflow-hidden relative">
                {/* Preview Stage Header */}
                <div className="px-3 py-1.5 border-b border-zinc-800/60 bg-[#0c0e14] flex items-center justify-between text-xs font-mono shrink-0">
                  <div className="flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-zinc-400" />
                    <span className="text-[11px] font-medium text-zinc-300">Dual Preview Stage</span>
                  </div>

                  {/* Aspect Ratio Selector */}
                  <div className="flex items-center gap-1 text-[10px]">
                    {(['16:9', '9:16', '1:1', '21:9'] as const).map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => setAspectRatio(ratio)}
                        className={`px-1.5 py-0.5 rounded transition-colors ${
                          aspectRatio === ratio
                            ? 'bg-zinc-800 text-white font-semibold'
                            : 'text-zinc-500 hover:text-zinc-300'
                        }`}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Canvas Box */}
                <div className="flex-1 flex items-center justify-center p-3 overflow-hidden bg-black/40">
                  <div
                    style={{
                      aspectRatio:
                        aspectRatio === '16:9'
                          ? '16 / 9'
                          : aspectRatio === '9:16'
                          ? '9 / 16'
                          : aspectRatio === '1:1'
                          ? '1 / 1'
                          : '21 / 9',
                    }}
                    className="max-h-full max-w-full rounded-md border border-zinc-800 bg-[#0b0d13] flex flex-col items-center justify-center relative overflow-hidden shadow-2xl"
                  >
                    <div className="text-center p-4 space-y-1">
                      <span className="text-[11px] font-mono font-medium text-zinc-400 block">
                        Preview Canvas [{aspectRatio}]
                      </span>
                      <p className="text-[10px] text-zinc-600 font-mono">
                        {timelineClips.length > 0 ? `${timelineClips.length} clipes mapeados` : 'Aguardando render do agente'}
                      </p>
                    </div>

                    {/* Simple Bottom Player Bar */}
                    <div className="absolute bottom-0 inset-x-0 p-2 bg-gradient-to-t from-black/90 to-transparent flex items-center justify-between text-xs font-mono">
                      <button
                        type="button"
                        onClick={() => setIsPlaying(!isPlaying)}
                        className="w-6 h-6 rounded bg-zinc-800 hover:bg-zinc-700 text-white flex items-center justify-center transition-colors"
                      >
                        {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      </button>

                      <span className="text-[10px] text-zinc-400">00:00:00 / 00:01:00</span>

                      <button
                        type="button"
                        onClick={() => setMuted(!muted)}
                        className="text-zinc-400 hover:text-white transition-colors"
                      >
                        {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Half: Tabbed Studio Inspector */}
              <div className="flex-1 flex flex-col overflow-hidden bg-[#07080c]">
                {/* Inspector Tabs */}
                <div className="px-3 py-1 border-b border-zinc-800/80 bg-[#0c0e14] flex items-center gap-1 shrink-0 text-xs font-mono">
                  {[
                    { id: 'timeline' as const, label: 'Timeline as Code', icon: Layers },
                    { id: 'remotion' as const, label: 'Remotion Studio', icon: Code2 },
                    { id: 'style_dna' as const, label: 'Style DNA', icon: Dna },
                    { id: 'worklogs' as const, label: 'Session Memory', icon: FileText },
                    { id: 'terminal' as const, label: 'CLI Console', icon: Terminal },
                  ].map((tab) => {
                    const isActive = rightInspectorTab === tab.id;
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setRightInspectorTab(tab.id)}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] transition-colors ${
                          isActive
                            ? 'bg-zinc-800 text-white font-medium border border-zinc-700/60'
                            : 'text-zinc-500 hover:text-zinc-300'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Tab Content */}
                <div className="flex-1 overflow-hidden">
                  {rightInspectorTab === 'timeline' && (
                    <TimelineCodeView initialClips={timelineClips} aspectRatio={aspectRatio} />
                  )}
                  {rightInspectorTab === 'remotion' && <RemotionCodeStudio />}
                  {rightInspectorTab === 'style_dna' && <StyleDnaPanel />}
                  {rightInspectorTab === 'worklogs' && <SessionWorklogViewer />}
                  {rightInspectorTab === 'terminal' && <TerminalConsole />}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Full View Modes */}
        {activeView === 'timeline' && (
          <TimelineCodeView initialClips={timelineClips} aspectRatio={aspectRatio} />
        )}
        {activeView === 'remotion' && <RemotionCodeStudio />}
        {activeView === 'worklogs' && <SessionWorklogViewer />}
        {activeView === 'terminal' && <TerminalConsole />}
      </main>

      {/* Clean Modals */}
      <ModelHubModal
        isOpen={isModelHubOpen}
        onClose={() => setIsModelHubOpen(false)}
        currentConfig={agentConfig}
        onSaveConfig={(cfg) => setAgentConfig(cfg)}
      />

      <ExportHubModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        aspectRatio={aspectRatio}
        durationSec={60}
      />

      <StyleDnaStudioModal
        isOpen={isStyleDnaOpen}
        onClose={() => setIsStyleDnaOpen(false)}
        onApplyPreset={(preset) => {
          setIsStyleDnaOpen(false);
        }}
      />
    </div>
  );
}
