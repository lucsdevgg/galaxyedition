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
import { UpdateDialog } from '@/components/editor/UpdateDialog';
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
  Columns,
  Maximize,
  Sparkles,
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
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);

  // Real Project Media & Timeline Clips State
  const [timelineClips, setTimelineClips] = useState<TimelineClipItem[]>(() => {
    return (projectData.mediaFiles || []).map((file, idx) => ({
      id: `clip_${idx + 1}`,
      name: file.name,
      trackIndex: 0,
      startSec: idx * 8,
      durationSec: 8,
      color: idx % 2 === 0 ? 'bg-[#dbe7fe] border-[#93b4fe] text-[#1e3a8a]' : 'bg-[#ede9fe] border-[#c4b5fd] text-[#5b21b6]',
    }));
  });

  const totalDurationSec = timelineClips.reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 30);

  const formatTimecode = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const f = Math.floor((sec % 1) * 30);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-white text-[#333333] font-sans select-none overflow-hidden">
      {/* Top Navigation Bar with HUD & Updater status */}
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
      <main className="flex-1 overflow-hidden relative bg-white">
        {activeView === 'harness' && (
          <div className="h-full grid grid-cols-12 overflow-hidden">
            {/* Left Column: Autonomous Agent Task Runner (6 cols) */}
            <div className="col-span-6 border-r border-[#e4e8ef] bg-white overflow-hidden flex flex-col">
              <AgentCommandCenter
                onExecuteTool={(tool, params) => {
                  setAgentStatus('executing');
                  setTimeout(() => setAgentStatus('idle'), 1500);
                }}
                onApplyFormat={(f) => setAspectRatio(f)}
                onOpenModelHub={() => setIsModelHubOpen(true)}
              />
            </div>

            {/* Right Column: Dual Workstation Stage (6 cols) */}
            <div className="col-span-6 flex flex-col h-full bg-white overflow-hidden">
              {/* Top Half: Real Video Preview Stage & Timecode */}
              <div className="h-[46%] border-b border-[#e4e8ef] bg-[#f9fbff] flex flex-col overflow-hidden relative">
                {/* Stage Header */}
                <div className="px-4 py-2 border-b border-[#e4e8ef] bg-white flex items-center justify-between text-xs shrink-0">
                  <div className="flex items-center gap-2">
                    <Film className="w-3.5 h-3.5 text-[#8a8f99]" />
                    <span className="text-[13px] font-medium text-[#333333]">Pré-visualização</span>
                  </div>

                  {/* Aspect Ratio Selector Pills */}
                  <div className="flex items-center bg-[#f2f4f7] p-0.5 rounded-lg border border-[#e4e8ef] gap-0.5">
                    {(['16:9', '9:16', '1:1', '4:5', '21:9'] as const).map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => setAspectRatio(ratio)}
                        className={`px-2 py-0.5 rounded-md text-xs font-mono transition-all btn-tactile ${
                          aspectRatio === ratio
                            ? 'bg-white text-[#1d2f9e] font-medium shadow-[0_1px_2px_rgba(20,30,70,0.08)]'
                            : 'text-[#8a8f99] hover:text-[#333333]'
                        }`}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Preview Viewport Canvas Box */}
                <div className="flex-1 flex items-center justify-center p-3 overflow-hidden bg-[#f2f4f7] relative">
                  <div
                    style={{
                      aspectRatio:
                        aspectRatio === '16:9'
                          ? '16 / 9'
                          : aspectRatio === '9:16'
                          ? '9 / 16'
                          : aspectRatio === '1:1'
                          ? '1 / 1'
                          : aspectRatio === '4:5'
                          ? '4 / 5'
                          : '21 / 9',
                    }}
                    className="max-h-full max-w-full rounded-xl border border-[#d5dae3] bg-[#2a2b2f] flex flex-col items-center justify-center relative overflow-hidden shadow-[0_4px_16px_rgba(20,30,70,0.10)]"
                  >
                    <div className="text-center p-4 space-y-1.5 select-none">
                      <span className="text-xs font-mono font-medium text-[#d4d4d4] block">
                        Composição Principal [{aspectRatio}]
                      </span>
                      <p className="text-[11px] text-[#9b9ea7] font-mono">
                        {timelineClips.length > 0
                          ? `${timelineClips.length} clipes mapeados`
                          : 'Aguardando render da IA ou mídia importada'}
                      </p>
                    </div>

                    {/* Integrated Mini Control HUD */}
                    <div className="absolute bottom-0 inset-x-0 p-2.5 bg-gradient-to-t from-black/80 via-black/50 to-transparent flex items-center justify-between text-xs font-mono">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIsPlaying(!isPlaying)}
                          className="w-7 h-7 rounded-full bg-white/95 hover:bg-white text-[#333333] flex items-center justify-center transition-colors btn-tactile shadow-sm"
                          title="Reproduzir / Pausar (Barra de Espaço)"
                        >
                          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                        <span className="text-[11px] font-mono font-medium text-white">
                          {formatTimecode(currentTimeSec)} / {formatTimecode(totalDurationSec)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setMuted(!muted)}
                          className="text-white/80 hover:text-white transition-colors"
                          title="Alternar Mudo"
                        >
                          {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Half: Tabbed Studio Workstation Inspector */}
              <div className="flex-1 flex flex-col overflow-hidden bg-white">
                {/* Inspector Tabs Switcher */}
                <div className="px-4 py-1.5 border-b border-[#e4e8ef] bg-white flex items-center gap-1 shrink-0 text-xs">
                  {[
                    { id: 'timeline' as const, label: 'Timeline as Code', icon: Layers },
                    { id: 'remotion' as const, label: 'Remotion TSX', icon: Code2 },
                    { id: 'style_dna' as const, label: 'Style DNA', icon: Dna },
                    { id: 'worklogs' as const, label: 'Sessão', icon: FileText },
                    { id: 'terminal' as const, label: 'Terminal', icon: Terminal },
                  ].map((tab) => {
                    const isActive = rightInspectorTab === tab.id;
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setRightInspectorTab(tab.id)}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition-all btn-tactile ${
                          isActive
                            ? 'bg-[#eff6ff] text-[#1d2f9e] font-medium border border-[#c7d6fe]'
                            : 'text-[#8a8f99] hover:text-[#333333] hover:bg-[#f2f4f7] border border-transparent'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Tab Content Display */}
                <div className="flex-1 overflow-hidden">
                  {rightInspectorTab === 'timeline' && (
                    <TimelineCodeView
                      clips={timelineClips}
                      currentTime={currentTimeSec}
                      onSeek={setCurrentTimeSec}
                      onUpdateClip={(updated) => {
                        setTimelineClips((prev) =>
                          prev.map((c) => (c.id === updated.id ? updated : c))
                        );
                      }}
                      onAddClip={(newClip) => {
                        setTimelineClips((prev) => [...prev, newClip]);
                      }}
                    />
                  )}

                  {rightInspectorTab === 'remotion' && (
                    <RemotionCodeStudio
                      defaultCode={`import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';

export const KineticTitle: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const scale = spring({
    frame,
    fps,
    config: { damping: 12, mass: 0.6, stiffness: 120 },
  });

  return (
    <AbsoluteFill className="bg-[#07080b] flex items-center justify-center">
      <h1
        style={{ transform: \`scale(\${scale})\` }}
        className="text-5xl font-mono font-bold text-white tracking-tight"
      >
        GALAXYCUT AI
      </h1>
    </AbsoluteFill>
  );
};`}
                    />
                  )}

                  {rightInspectorTab === 'style_dna' && (
                    <StyleDnaPanel
                      onApplyStyle={(style) => {
                        console.log('Applied Style DNA:', style);
                      }}
                    />
                  )}

                  {rightInspectorTab === 'worklogs' && <SessionWorklogViewer />}

                  {rightInspectorTab === 'terminal' && <TerminalConsole />}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Dedicated Full Views */}
        {activeView === 'timeline' && (
          <div className="h-full bg-white">
            <TimelineCodeView
              clips={timelineClips}
              currentTime={currentTimeSec}
              onSeek={setCurrentTimeSec}
              onUpdateClip={(updated) => {
                setTimelineClips((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
              }}
              onAddClip={(newClip) => setTimelineClips((prev) => [...prev, newClip])}
            />
          </div>
        )}

        {activeView === 'remotion' && (
          <div className="h-full bg-white">
            <RemotionCodeStudio />
          </div>
        )}

        {activeView === 'worklogs' && (
          <div className="h-full bg-white">
            <SessionWorklogViewer />
          </div>
        )}

        {activeView === 'terminal' && (
          <div className="h-full bg-white">
            <TerminalConsole />
          </div>
        )}
      </main>

      {/* Global Modals & Dialogs */}
      <ModelHubModal
        isOpen={isModelHubOpen}
        onClose={() => {
          setIsModelHubOpen(false);
          setAgentConfig(subAgentRouter.getConfig());
        }}
      />

      <ExportHubModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        timelineDurationSec={totalDurationSec}
      />

      <StyleDnaStudioModal
        isOpen={isStyleDnaOpen}
        onClose={() => setIsStyleDnaOpen(false)}
        onApplyStyleToTimeline={(style) => {
          console.log('Applied Style DNA:', style);
          setIsStyleDnaOpen(false);
        }}
      />

      <UpdateDialog />
    </div>
  );
}
