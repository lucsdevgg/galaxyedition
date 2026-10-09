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
      color: idx % 2 === 0 ? 'bg-cyan-700' : 'bg-indigo-700',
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
    <div className="flex flex-col h-screen w-screen bg-[#07080b] text-zinc-100 font-sans select-none overflow-hidden">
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
      <main className="flex-1 overflow-hidden relative">
        {activeView === 'harness' && (
          <div className="h-full grid grid-cols-12 overflow-hidden">
            {/* Left Column: Autonomous Agent Task Runner (6 cols) */}
            <div className="col-span-6 border-r border-hairline bg-[#08090d] overflow-hidden flex flex-col">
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
            <div className="col-span-6 flex flex-col h-full bg-[#07080b] overflow-hidden">
              {/* Top Half: Real Video Preview Stage & Timecode */}
              <div className="h-[46%] border-b border-hairline bg-[#090b10] flex flex-col overflow-hidden relative">
                {/* Stage Header */}
                <div className="px-3.5 py-1.5 border-b border-hairline bg-[#0c0e14] flex items-center justify-between text-xs font-mono shrink-0">
                  <div className="flex items-center gap-2">
                    <Film className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="text-[11px] font-semibold text-zinc-200">Dual Preview Stage</span>
                  </div>

                  {/* Aspect Ratio Selector Pills */}
                  <div className="flex items-center bg-[#07080b] p-0.5 rounded border border-hairline gap-0.5">
                    {(['16:9', '9:16', '1:1', '4:5', '21:9'] as const).map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => setAspectRatio(ratio)}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono transition-all btn-tactile ${
                          aspectRatio === ratio
                            ? 'bg-[#1a1e2b] text-white font-semibold shadow-sm border border-zinc-700/60'
                            : 'text-zinc-500 hover:text-zinc-300'
                        }`}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Preview Viewport Canvas Box */}
                <div className="flex-1 flex items-center justify-center p-3 overflow-hidden bg-black/60 relative">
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
                    className="max-h-full max-w-full rounded border border-hairline bg-[#0a0c12] flex flex-col items-center justify-center relative overflow-hidden shadow-2xl"
                  >
                    <div className="text-center p-4 space-y-1 select-none">
                      <span className="text-[11px] font-mono font-semibold text-zinc-300 block">
                        Composição Principal [{aspectRatio}]
                      </span>
                      <p className="text-[10px] text-zinc-500 font-mono">
                        {timelineClips.length > 0
                          ? `${timelineClips.length} faixas e clipes mapeados`
                          : 'Aguardando render da IA ou mídia importada'}
                      </p>
                    </div>

                    {/* Integrated Mini Control HUD */}
                    <div className="absolute bottom-0 inset-x-0 p-2.5 bg-gradient-to-t from-black/95 via-black/80 to-transparent flex items-center justify-between text-xs font-mono">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIsPlaying(!isPlaying)}
                          className="w-6 h-6 rounded bg-[#181c28] hover:bg-[#232838] text-white flex items-center justify-center transition-colors border border-hairline btn-tactile"
                          title="Reproduzir / Pausar (Barra de Espaço)"
                        >
                          {isPlaying ? <Pause className="w-3 h-3 text-cyan-400" /> : <Play className="w-3 h-3" />}
                        </button>
                        <span className="text-[11px] font-mono font-medium text-zinc-200">
                          {formatTimecode(currentTimeSec)} / {formatTimecode(totalDurationSec)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setMuted(!muted)}
                          className="text-zinc-400 hover:text-white transition-colors"
                          title="Alternar Mudo"
                        >
                          {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Half: Tabbed Studio Workstation Inspector */}
              <div className="flex-1 flex flex-col overflow-hidden bg-[#07080c]">
                {/* Inspector Tabs Switcher */}
                <div className="px-3.5 py-1 border-b border-hairline bg-[#0c0e14] flex items-center gap-1 shrink-0 text-xs font-mono">
                  {[
                    { id: 'timeline' as const, label: 'Timeline as Code', icon: Layers },
                    { id: 'remotion' as const, label: 'Remotion TSX', icon: Code2 },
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
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] transition-all btn-tactile ${
                          isActive
                            ? 'bg-[#1a1e2b] text-white font-medium border border-zinc-700/60 shadow-inner'
                            : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#12151e]'
                        }`}
                      >
                        <Icon className="w-3 h-3 text-cyan-400" />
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
          <div className="h-full bg-[#08090d]">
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
          <div className="h-full bg-[#08090d]">
            <RemotionCodeStudio />
          </div>
        )}

        {activeView === 'worklogs' && (
          <div className="h-full bg-[#08090d]">
            <SessionWorklogViewer />
          </div>
        )}

        {activeView === 'terminal' && (
          <div className="h-full bg-[#08090d]">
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
