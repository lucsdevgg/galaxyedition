'use client';

import React, { useState } from 'react';
import { HarnessTopNav } from './HarnessTopNav';
import { AgentCommandCenter } from './AgentCommandCenter';
import { TimelineCodeView, TimelineClipItem } from './TimelineCodeView';
import { SessionWorklogViewer } from './SessionWorklogViewer';
import { TerminalConsole } from './TerminalConsole';
import { RemotionCodeStudio } from '@/components/agent/RemotionCodeStudio';
import { StyleDnaStudioModal } from '@/components/agent/StyleDnaStudioModal';
import { ModelHubModal } from '@/components/agent/ModelHubModal';
import { ExportHubModal } from '@/components/agent/ExportHubModal';
import { subAgentRouter } from '@/lib/agent/subAgentRouter';
import { NewProjectFormData } from '@/components/setup/ProjectLauncherHub';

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
  const [agentStatus, setAgentStatus] = useState<'idle' | 'thinking' | 'executing' | 'paused'>('idle');
  const [agentConfig, setAgentConfig] = useState(subAgentRouter.getConfig());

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

  // Real Project Media & Timeline Clips State (starts clean based on initial media)
  const [importedMedia, setImportedMedia] = useState<{ name: string; size: number; type: string }[]>(
    projectData.mediaFiles || []
  );
  const [timelineClips, setTimelineClips] = useState<TimelineClipItem[]>(() => {
    // If user provided media files in project creation, map them to initial video track
    return (projectData.mediaFiles || []).map((file, idx) => ({
      id: `clip_${idx + 1}`,
      name: file.name,
      trackIndex: 0,
      startSec: idx * 10,
      durationSec: 10,
      color: 'bg-indigo-600',
    }));
  });

  const handleMediaDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const newItems: { name: string; size: number; type: string }[] = [];
      const newClips: TimelineClipItem[] = [];

      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const file = e.dataTransfer.files[i];
        newItems.push({
          name: file.name,
          size: file.size,
          type: file.type || file.name.split('.').pop() || 'media',
        });

        newClips.push({
          id: `clip_${Date.now()}_${i}`,
          name: file.name,
          trackIndex: 0,
          startSec: (timelineClips.length + i) * 10,
          durationSec: 10,
          color: 'bg-indigo-600',
        });
      }

      setImportedMedia((prev) => [...prev, ...newItems]);
      setTimelineClips((prev) => [...prev, ...newClips]);
    }
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-[#07080c] text-zinc-100 font-sans select-none overflow-hidden">
      {/* Top Navigation */}
      <HarnessTopNav
        currentModel={agentConfig.mainDirector.modelName}
        provider={agentConfig.mainDirector.provider}
        activeView={activeView}
        onSelectView={(v) => {
          if (v === 'style_dna') {
            setIsStyleDnaOpen(true);
          } else {
            setActiveView(v);
          }
        }}
        onOpenModelHub={() => setIsModelHubOpen(true)}
        onOpenExport={() => setIsExportOpen(true)}
        onReturnToLauncher={onReturnToLauncher}
        agentStatus={agentStatus}
        projectName={projectData.projectName}
      />

      {/* Main Workspace Body */}
      <main className="flex-1 overflow-hidden relative">
        {activeView === 'harness' && (
          <div className="h-full grid grid-cols-12 overflow-hidden">
            {/* Left 6 cols: Agent Task Runner Command Center */}
            <div className="col-span-6 border-r border-white/5 bg-[#090b10] overflow-hidden flex flex-col">
              <AgentCommandCenter
                onExecuteTool={(tool, params) => {
                  setAgentStatus('executing');
                  setTimeout(() => setAgentStatus('idle'), 1500);
                }}
                onApplyFormat={(f) => setAspectRatio(f)}
                onOpenModelHub={() => setIsModelHubOpen(true)}
              />
            </div>

            {/* Right 6 cols: Live Viewport, Timeline Strip & Media Bin */}
            <div className="col-span-6 bg-[#07080c] flex flex-col overflow-hidden">
              {/* Top Viewport Frame */}
              <div className="flex-1 p-4 flex flex-col items-center justify-center relative border-b border-white/5">
                <div className="w-full flex items-center justify-between mb-2 text-xs font-mono">
                  <div className="flex items-center gap-1.5">
                    <span className="text-zinc-500">Proporção:</span>
                    {(['16:9', '9:16', '1:1', '4:5', '21:9'] as const).map((r) => (
                      <button
                        key={r}
                        onClick={() => setAspectRatio(r)}
                        className={`px-2 py-0.5 rounded text-[10px] transition-all active:scale-[0.98] ${
                          aspectRatio === r
                            ? 'bg-indigo-600 text-white font-bold'
                            : 'bg-black/40 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>

                  <span className="text-indigo-300 font-bold font-mono">
                    {projectData.fps} FPS • Canvas WebGL
                  </span>
                </div>

                {/* Video Preview Canvas */}
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleMediaDrop}
                  className={`rounded-2xl border border-white/10 bg-black flex items-center justify-center relative shadow-2xl overflow-hidden ${
                    aspectRatio === '9:16'
                      ? 'h-[75%] aspect-[9/16]'
                      : aspectRatio === '1:1'
                      ? 'h-[75%] aspect-square'
                      : aspectRatio === '4:5'
                      ? 'h-[75%] aspect-[4/5]'
                      : aspectRatio === '21:9'
                      ? 'w-[95%] aspect-[21/9]'
                      : 'w-[95%] aspect-video'
                  }`}
                >
                  <div className="absolute inset-0 bg-gradient-to-tr from-indigo-950/20 via-black to-slate-950/20 flex flex-col items-center justify-center p-6 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-xl text-indigo-400 mb-2">
                      🎬
                    </div>
                    <div className="text-white font-black text-xs tracking-wider uppercase font-mono">
                      {projectData.projectName}
                    </div>
                    <p className="text-[11px] text-zinc-500 font-sans mt-1 max-w-xs">
                      {importedMedia.length > 0
                        ? `${importedMedia.length} mídias carregadas no pool`
                        : 'Arraste vídeos ou pastas para este quadro'}
                    </p>
                  </div>
                </div>

                {/* Player Transport Bar */}
                <div className="w-[95%] mt-3 flex items-center justify-between px-4 py-2 rounded-xl bg-[#0f1118] border border-white/5">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setIsPlaying(!isPlaying)}
                      className="w-7 h-7 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center text-xs font-bold shadow-md shadow-indigo-600/30 active:scale-[0.98]"
                    >
                      {isPlaying ? '⏸' : '▶'}
                    </button>
                    <span className="font-mono text-xs text-zinc-300">
                      {new Date(currentTime * 1000).toISOString().substr(14, 5)} / 01:00
                    </span>
                  </div>

                  <div className="flex-1 mx-4">
                    <input
                      type="range"
                      min={0}
                      max={60}
                      step={0.1}
                      value={currentTime}
                      onChange={(e) => setCurrentTime(parseFloat(e.target.value))}
                      className="w-full accent-indigo-500 cursor-pointer h-1.5 bg-black/60 rounded-lg"
                    />
                  </div>

                  <span className="text-[10px] font-mono text-emerald-400">● 60 FPS</span>
                </div>
              </div>

              {/* Bottom Quick Timeline Strip */}
              <div className="h-44 bg-[#090b10] p-3 overflow-hidden flex flex-col border-t border-white/5">
                <div className="flex items-center justify-between text-xs font-mono text-zinc-400 mb-2">
                  <span className="font-bold text-white flex items-center gap-1.5">
                    <span>⏱️</span>
                    <span>Timeline Multi-Faixas ({timelineClips.length} clipes)</span>
                  </span>
                  <button
                    onClick={() => setActiveView('timeline')}
                    className="text-[10px] text-indigo-300 hover:text-indigo-200 underline"
                  >
                    Abrir no Editor de Timeline ↗
                  </button>
                </div>

                <div className="flex-1 space-y-1 overflow-y-auto">
                  {[
                    { label: '📹 VÍDEO', color: 'bg-indigo-600' },
                    { label: '🎨 MOTION', color: 'bg-cyan-500' },
                    { label: '💬 LEGENDAS', color: 'bg-amber-500' },
                    { label: '🎧 BGM', color: 'bg-emerald-600' },
                    { label: '🔊 SFX', color: 'bg-pink-500' },
                  ].map((track, trackIdx) => {
                    const trkClips = timelineClips.filter((c) => c.trackIndex === trackIdx);
                    return (
                      <div key={track.label} className="flex items-center h-5 gap-2 font-mono text-[9px]">
                        <span className="w-20 text-zinc-500 truncate">{track.label}</span>
                        <div className="flex-1 h-full bg-black/40 rounded border border-white/5 relative overflow-hidden flex items-center px-1">
                          {trkClips.map((c) => (
                            <div
                              key={c.id}
                              style={{ width: `${Math.min(c.durationSec * 2, 80)}%` }}
                              className={`h-3 rounded ${c.color} opacity-80 mr-1 truncate px-1 text-[8px] text-white`}
                            >
                              {c.name}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeView === 'timeline' && (
          <TimelineCodeView
            initialClips={timelineClips}
            aspectRatio={aspectRatio}
            fps={projectData.fps}
            onClipsChange={(c) => setTimelineClips(c)}
          />
        )}

        {activeView === 'remotion' && (
          <RemotionCodeStudio
            onInsertToTimeline={(compName, dur) => {
              const newClip: TimelineClipItem = {
                id: `remotion_${Date.now()}`,
                name: compName,
                trackIndex: 1,
                startSec: 0,
                durationSec: dur,
                color: 'bg-cyan-500',
              };
              setTimelineClips((prev) => [...prev, newClip]);
              alert(`Componente Remotion "${compName}" (${dur}s) inserido na faixa de Motion Graphics!`);
            }}
          />
        )}

        {activeView === 'worklogs' && <SessionWorklogViewer />}

        {activeView === 'terminal' && <TerminalConsole />}
      </main>

      {/* Global Modals */}
      <ModelHubModal isOpen={isModelHubOpen} onClose={() => setIsModelHubOpen(false)} />
      <ExportHubModal isOpen={isExportOpen} onClose={() => setIsExportOpen(false)} />
      <StyleDnaStudioModal
        isOpen={isStyleDnaOpen}
        onClose={() => setIsStyleDnaOpen(false)}
        onApplyStyleToTimeline={(s) => {
          setAgentStatus('thinking');
          setTimeout(() => setAgentStatus('idle'), 1500);
        }}
      />
    </div>
  );
}
