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
  /** Metadados aplicados pelo agente (opcionais). */
  speed?: number;
  zoomPct?: number;
  tsxCode?: string;
  notes?: string;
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
    { index: 0, name: 'V1 · Vídeo Principal', color: 'bg-[#dbe7fe] border-[#93b4fe] text-[#1e3a8a]' },
    { index: 1, name: 'V2 · Remotion TSX', color: 'bg-[#ede9fe] border-[#c4b5fd] text-[#5b21b6]' },
    { index: 2, name: 'T1 · Legendas', color: 'bg-[#fef3c7] border-[#fcd34d] text-[#92400e]' },
    { index: 3, name: 'A1 · Trilha (BGM)', color: 'bg-[#d1fae5] border-[#6ee7b7] text-[var(--ok-text)]' },
    { index: 4, name: 'A2 · Efeitos (SFX)', color: 'bg-[#fee2e2] border-[#fca5a5] text-[#991b1b]' },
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
    <div className="h-full flex flex-col bg-[var(--s0)] overflow-hidden select-none font-sans">
      {/* View Switcher Header */}
      <div className="px-4 py-2 border-b border-[var(--b1)] bg-[var(--s0)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-[var(--t2)]" />
          <span className="text-[13px] font-medium text-[var(--t1)]">Timeline as Code</span>
          <span className="text-xs text-[var(--t2)] font-mono">{aspectRatio} · {fps} FPS</span>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center bg-[var(--s2)] p-0.5 rounded-lg border border-[var(--b1)] gap-0.5 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('visual')}
            className={`px-2.5 py-0.5 rounded-md text-xs transition-all btn-tactile ${
              activeTab === 'visual'
                ? 'bg-[var(--s0)] text-[var(--t1)] font-medium shadow-[0_1px_2px_rgba(20,30,70,0.08)]'
                : 'text-[var(--t2)] hover:text-[var(--t1)]'
            }`}
          >
            Faixas visuais
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('json')}
            className={`px-2.5 py-0.5 rounded-md text-xs transition-all btn-tactile ${
              activeTab === 'json'
                ? 'bg-[var(--s0)] text-[var(--t1)] font-medium shadow-[0_1px_2px_rgba(20,30,70,0.08)]'
                : 'text-[var(--t2)] hover:text-[var(--t1)]'
            }`}
          >
            JSON Schema
          </button>
        </div>
      </div>

      {/* Main Track Workspace */}
      <div className="flex-1 p-4 overflow-y-auto timeline-scroll">
        {activeTab === 'visual' ? (
          <div className="space-y-3">
            {/* Scrubber & Timecode Ruler */}
            <div className="p-3 rounded-xl bg-[var(--s1)] border border-[var(--b1)] flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 font-mono">
                <span className="text-[var(--acc-text)] font-semibold">{formatTimecode(currentTime)}</span>
                <span className="text-[var(--t3)]">/</span>
                <span className="text-[var(--t2)]">{formatTimecode(totalDurationSec)}</span>
              </div>

              <div className="flex-1 max-w-md mx-4">
                <input
                  type="range"
                  min={0}
                  max={totalDurationSec}
                  step={0.1}
                  value={currentTime}
                  onChange={(e) => onSeek?.(Number(e.target.value))}
                  className="w-full accent-[#4d6bfe] cursor-pointer h-1.5 bg-[#d5dae3] rounded-lg"
                />
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoomLevel((z) => Math.max(0.5, z - 0.2))}
                  className="w-7 h-7 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] text-[var(--t1)] flex items-center justify-center border border-[var(--b1)] btn-tactile"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomLevel((z) => Math.min(3, z + 0.2))}
                  className="w-7 h-7 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] text-[var(--t1)] flex items-center justify-center border border-[var(--b1)] btn-tactile"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Tracks Stack */}
            <div className="space-y-2 rounded-xl border border-[var(--b1)] bg-[var(--s0)] p-2.5">
              {TRACKS.map((track) => {
                const trackClips = clips.filter((c) => c.trackIndex === track.index);
                return (
                  <div key={track.index} className="flex items-center gap-2.5">
                    {/* Track Header */}
                    <div className="w-44 shrink-0 px-3 py-2 rounded-lg bg-[var(--s2)] border border-[var(--b1)] text-[var(--t1)] text-[13px] truncate flex items-center justify-between">
                      <span className="truncate">{track.name}</span>
                      <span className="text-[var(--t2)] text-[11px]">{trackClips.length}</span>
                    </div>

                    {/* Track Lane */}
                    <div className="flex-1 h-10 rounded-lg bg-[var(--s2)] border border-[var(--b1)] relative overflow-hidden flex items-center px-1">
                      {trackClips.length === 0 ? (
                        <span className="text-xs text-[var(--t3)] italic select-none pl-2">Vazio</span>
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
                              className={`absolute h-7 rounded-md px-2 flex items-center justify-between text-[11px] border transition-all ${track.color}`}
                            >
                              <span className="truncate font-medium">{clip.name}</span>
                              <span className="text-[10px] opacity-70 ml-1 font-mono">{clip.durationSec}s</span>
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
              className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] text-[var(--t1)] border border-[var(--b1)] text-xs flex items-center gap-1.5 transition-colors z-10 btn-tactile"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[var(--ok)]" /> : <Copy className="w-3.5 h-3.5 text-[var(--t2)]" />}
              <span>{copied ? 'Copiado' : 'Copiar JSON'}</span>
            </button>
            <pre className="p-4 bg-[var(--s2)] border border-[var(--b1)] rounded-xl text-[var(--t1)] font-mono text-[11px] overflow-x-auto leading-relaxed h-full timeline-scroll">
              {jsonSchema}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
