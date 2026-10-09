'use client';

import React, { useState } from 'react';
import { Layers, Code2, Play, Pause, ZoomIn, ZoomOut, Scissors, Plus, Trash2 } from 'lucide-react';

export interface TimelineClipItem {
  id: string;
  name: string;
  trackIndex: number;
  startSec: number;
  durationSec: number;
  color?: string;
}

interface TimelineCodeViewProps {
  initialClips?: TimelineClipItem[];
  aspectRatio?: string;
  fps?: number;
  onClipsChange?: (clips: TimelineClipItem[]) => void;
}

export function TimelineCodeView({
  initialClips = [],
  aspectRatio = '16:9',
  fps = 60,
  onClipsChange,
}: TimelineCodeViewProps) {
  const [activeTab, setActiveTab] = useState<'visual' | 'json'>('visual');
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [totalDurationSec, setTotalDurationSec] = useState(60);
  const [clips, setClips] = useState<TimelineClipItem[]>(initialClips);

  const TRACKS = [
    { index: 0, name: 'Video 1 (Primary)', color: 'border-blue-500/40 bg-blue-950/40' },
    { index: 1, name: 'Remotion Graphics', color: 'border-purple-500/40 bg-purple-950/40' },
    { index: 2, name: 'Subtitles', color: 'border-amber-500/40 bg-amber-950/40' },
    { index: 3, name: 'BGM (Audio)', color: 'border-emerald-500/40 bg-emerald-950/40' },
    { index: 4, name: 'SFX Cues', color: 'border-rose-500/40 bg-rose-950/40' },
  ];

  const jsonRepresentation = JSON.stringify(
    {
      version: '1.0.0',
      fps: fps,
      aspectRatio: aspectRatio,
      durationSec: totalDurationSec,
      tracks: TRACKS.map((t) => ({
        index: t.index,
        name: t.name,
        clips: clips.filter((c) => c.trackIndex === t.index),
      })),
    },
    null,
    2
  );

  const formatTimecode = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.floor((sec % 1) * 100);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
  };

  return (
    <div className="h-full flex flex-col bg-[#07080c] overflow-hidden select-none font-sans">
      {/* Header */}
      <div className="px-4 py-2 border-b border-zinc-800/80 bg-[#0c0e14] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-zinc-400" />
          <span className="text-xs font-mono font-medium text-zinc-200">Timeline as Code</span>
          <span className="text-[10px] font-mono text-zinc-500">[{aspectRatio} • {fps}fps]</span>
        </div>

        {/* View Switcher */}
        <div className="flex items-center bg-[#090b10] p-0.5 rounded-md border border-zinc-800 gap-0.5 text-xs font-mono">
          <button
            type="button"
            onClick={() => setActiveTab('visual')}
            className={`px-2.5 py-0.5 rounded text-[11px] transition-colors ${
              activeTab === 'visual' ? 'bg-zinc-800 text-white font-medium' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Faixas
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('json')}
            className={`px-2.5 py-0.5 rounded text-[11px] transition-colors ${
              activeTab === 'json' ? 'bg-zinc-800 text-white font-medium' : 'text-zinc-400 hover:text-white'
            }`}
          >
            JSON Code
          </button>
        </div>
      </div>

      {/* Main Timeline Body */}
      <div className="flex-1 p-3 overflow-y-auto">
        {activeTab === 'visual' ? (
          <div className="space-y-3">
            {/* Scrubber & Timecode Bar */}
            <div className="p-2.5 rounded-lg bg-[#0e1017] border border-zinc-800/80 flex items-center justify-between font-mono text-xs">
              <div className="flex items-center gap-2">
                <span className="text-cyan-400 font-semibold">{formatTimecode(currentTimeSec)}</span>
                <span className="text-zinc-600">/</span>
                <span className="text-zinc-400">{formatTimecode(totalDurationSec)}</span>
              </div>

              <div className="flex-1 max-w-md mx-4">
                <input
                  type="range"
                  min={0}
                  max={totalDurationSec}
                  step={0.1}
                  value={currentTimeSec}
                  onChange={(e) => setCurrentTimeSec(Number(e.target.value))}
                  className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-zinc-800 rounded-lg"
                />
              </div>

              <span className="text-[10px] text-zinc-500">{clips.length} clipes na timeline</span>
            </div>

            {/* Tracks Container */}
            <div className="space-y-1.5 rounded-lg border border-zinc-800 bg-[#090b10] p-2">
              {TRACKS.map((track) => {
                const trackClips = clips.filter((c) => c.trackIndex === track.index);
                return (
                  <div key={track.index} className="flex items-center gap-2 text-xs">
                    {/* Track Header */}
                    <div className="w-32 shrink-0 px-2 py-2 rounded bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-zinc-400 truncate">
                      {track.name}
                    </div>

                    {/* Track Lane */}
                    <div className="flex-1 h-8 rounded bg-[#07080c] border border-zinc-800/60 relative overflow-hidden flex items-center px-1">
                      {trackClips.length === 0 ? (
                        <span className="text-[10px] font-mono text-zinc-700 pl-2">Vazio</span>
                      ) : (
                        trackClips.map((clip) => {
                          const leftPct = (clip.startSec / totalDurationSec) * 100;
                          const widthPct = Math.max(5, (clip.durationSec / totalDurationSec) * 100);
                          return (
                            <div
                              key={clip.id}
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                              className={`absolute h-6 rounded px-2 flex items-center justify-between text-[10px] font-mono border text-zinc-200 truncate cursor-pointer transition-colors ${track.color}`}
                              title={`${clip.name} (${clip.durationSec}s)`}
                            >
                              <span className="truncate">{clip.name}</span>
                              <span className="opacity-60 text-[9px] shrink-0 ml-1">{clip.durationSec}s</span>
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
          <div className="h-full rounded-lg border border-zinc-800 bg-[#090b10] p-3">
            <pre className="font-mono text-xs text-emerald-400 leading-relaxed overflow-x-auto">
              {jsonRepresentation}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
