'use client';

import React, { useState } from 'react';
import { Layers, Code2, Play, Pause, ZoomIn, ZoomOut, Scissors, Plus, Trash2, Copy, Check } from 'lucide-react';

export interface TimelineClipItem {
  id: string;
  name: string;
  trackIndex: number;
  startSec: number;
  durationSec: number;
  color?: string;
}

interface TimelineCodeViewProps {
  clips?: TimelineClipItem[];
  currentTime?: number;
  onSeek?: (timeSec: number) => void;
  onUpdateClip?: (clip: TimelineClipItem) => void;
  onAddClip?: (clip: TimelineClipItem) => void;
  aspectRatio?: string;
  fps?: number;
}

export function TimelineCodeView({
  clips = [],
  currentTime = 0,
  onSeek,
  onUpdateClip,
  onAddClip,
  aspectRatio = '16:9',
  fps = 60,
}: TimelineCodeViewProps) {
  const [activeTab, setActiveTab] = useState<'visual' | 'json'>('visual');
  const [copied, setCopied] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);

  const totalDurationSec = Math.max(30, clips.reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 30));

  const TRACKS = [
    { index: 0, name: 'V1 Vídeo Principal', color: 'bg-cyan-950/60 border-cyan-700/50 text-cyan-200' },
    { index: 1, name: 'V2 Remotion TSX Graphics', color: 'bg-indigo-950/60 border-indigo-700/50 text-indigo-200' },
    { index: 2, name: 'T1 Legendas Sincronizadas', color: 'bg-amber-950/60 border-amber-700/50 text-amber-200' },
    { index: 3, name: 'A1 Trilha Sonora (BGM)', color: 'bg-emerald-950/60 border-emerald-700/50 text-emerald-200' },
    { index: 4, name: 'A2 Efeitos Sonoros (SFX)', color: 'bg-rose-950/60 border-rose-700/50 text-rose-200' },
  ];

  const jsonSchema = JSON.stringify(
    {
      $schema: 'https://galaxycut.ai/schemas/timeline-v1.json',
      version: '1.2.0',
      fps,
      aspectRatio,
      durationSec: totalDurationSec,
      tracks: TRACKS.map((t) => ({
        index: t.index,
        label: t.name,
        clips: clips.filter((c) => c.trackIndex === t.index),
      })),
    },
    null,
    2
  );

  const handleCopyJson = () => {
    navigator.clipboard.writeText(jsonSchema);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  const formatTimecode = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const f = Math.floor((sec % 1) * 30);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
  };

  return (
    <div className="h-full flex flex-col bg-[#07080b] overflow-hidden select-none font-sans">
      {/* View Switcher Header */}
      <div className="px-3.5 py-2 border-b border-hairline bg-[#0c0e14] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-xs font-mono font-medium text-zinc-200">Timeline as Code</span>
          <span className="text-[10px] font-mono text-zinc-500">[{aspectRatio} • {fps} FPS]</span>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center bg-[#07080b] p-0.5 rounded border border-hairline gap-0.5 text-xs font-mono">
          <button
            type="button"
            onClick={() => setActiveTab('visual')}
            className={`px-2.5 py-0.5 rounded text-[10px] transition-all btn-tactile ${
              activeTab === 'visual'
                ? 'bg-[#1a1e2b] text-white font-semibold shadow-inner border border-zinc-700/60'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Faixas Visuais
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('json')}
            className={`px-2.5 py-0.5 rounded text-[10px] transition-all btn-tactile ${
              activeTab === 'json'
                ? 'bg-[#1a1e2b] text-white font-semibold shadow-inner border border-zinc-700/60'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            JSON Schema
          </button>
        </div>
      </div>

      {/* Main Track Workspace */}
      <div className="flex-1 p-3 overflow-y-auto timeline-scroll">
        {activeTab === 'visual' ? (
          <div className="space-y-3">
            {/* Scrubber & Timecode Ruler */}
            <div className="p-2.5 rounded-lg bg-[#0e1017] border border-hairline flex items-center justify-between font-mono text-xs shadow-inner">
              <div className="flex items-center gap-2">
                <span className="text-cyan-400 font-semibold">{formatTimecode(currentTime)}</span>
                <span className="text-zinc-600">/</span>
                <span className="text-zinc-400">{formatTimecode(totalDurationSec)}</span>
              </div>

              <div className="flex-1 max-w-md mx-4">
                <input
                  type="range"
                  min={0}
                  max={totalDurationSec}
                  step={0.1}
                  value={currentTime}
                  onChange={(e) => onSeek?.(Number(e.target.value))}
                  className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-[#1a1e2b] rounded-lg"
                />
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoomLevel((z) => Math.max(0.5, z - 0.2))}
                  className="w-6 h-6 rounded bg-[#161a24] hover:bg-[#202534] text-zinc-300 flex items-center justify-center border border-hairline btn-tactile"
                >
                  <ZoomOut className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomLevel((z) => Math.min(3, z + 0.2))}
                  className="w-6 h-6 rounded bg-[#161a24] hover:bg-[#202534] text-zinc-300 flex items-center justify-center border border-hairline btn-tactile"
                >
                  <ZoomIn className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Tracks Stack */}
            <div className="space-y-1.5 rounded-lg border border-hairline bg-[#090b10] p-2">
              {TRACKS.map((track) => {
                const trackClips = clips.filter((c) => c.trackIndex === track.index);
                return (
                  <div key={track.index} className="flex items-center gap-2 text-xs font-mono">
                    {/* Track Header */}
                    <div className="w-40 shrink-0 px-2.5 py-2 rounded bg-[#0e1017] border border-hairline text-zinc-300 text-[10px] truncate flex items-center justify-between">
                      <span className="truncate">{track.name}</span>
                      <span className="text-zinc-600 text-[9px]">{trackClips.length}</span>
                    </div>

                    {/* Track Lane */}
                    <div className="flex-1 h-8 rounded bg-[#050608] border border-hairline/60 relative overflow-hidden flex items-center px-1">
                      {trackClips.length === 0 ? (
                        <span className="text-[10px] text-zinc-700 italic select-none pl-2">Vazio</span>
                      ) : (
                        trackClips.map((clip) => {
                          const leftPct = (clip.startSec / totalDurationSec) * 100;
                          const widthPct = Math.max(4, (clip.durationSec / totalDurationSec) * 100);
                          return (
                            <div
                              key={clip.id}
                              style={{
                                left: `${leftPct}%`,
                                width: `${widthPct}%`,
                              }}
                              className={`absolute h-6 rounded px-2 flex items-center justify-between text-[10px] border shadow-sm truncate ${track.color} transition-all`}
                            >
                              <span className="truncate font-semibold">{clip.name}</span>
                              <span className="text-[9px] opacity-70 ml-1">{clip.durationSec}s</span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="relative h-full">
            <button
              type="button"
              onClick={handleCopyJson}
              className="absolute top-2 right-2 px-2.5 py-1 rounded bg-[#1a1e2b] hover:bg-[#252b3d] text-zinc-200 border border-hairline text-xs font-mono flex items-center gap-1.5 transition-colors z-10 btn-tactile"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-zinc-400" />}
              <span>{copied ? 'Copiado!' : 'Copiar JSON'}</span>
            </button>
            <pre className="p-3 bg-[#08090d] border border-hairline rounded-lg text-emerald-400 font-mono text-[11px] overflow-x-auto leading-relaxed h-full timeline-scroll">
              {jsonSchema}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
