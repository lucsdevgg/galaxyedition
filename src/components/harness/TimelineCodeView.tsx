'use client';

import React, { useState } from 'react';

export interface TimelineClipItem {
  id: string;
  name: string;
  trackIndex: number;
  startSec: number;
  durationSec: number;
  color: string;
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

  const jsonRepresentation = JSON.stringify(
    {
      version: '1.0.0',
      fps: fps,
      aspectRatio: aspectRatio,
      durationSec: totalDurationSec,
      tracks: [
        { index: 0, name: 'Video Primary', clips: clips.filter((c) => c.trackIndex === 0) },
        { index: 1, name: 'Motion Graphics (Remotion)', clips: clips.filter((c) => c.trackIndex === 1) },
        { index: 2, name: 'Kinetic Subtitles', clips: clips.filter((c) => c.trackIndex === 2) },
        { index: 3, name: 'BGM Audio (Auto-Ducked)', clips: clips.filter((c) => c.trackIndex === 3) },
        { index: 4, name: 'SFX Cue Points', clips: clips.filter((c) => c.trackIndex === 4) },
      ],
    },
    null,
    2
  );

  return (
    <div className="h-full flex flex-col bg-[#07080c] overflow-hidden select-none">
      {/* Header */}
      <div className="px-5 py-3 border-b border-white/5 bg-[#0c0e14] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs font-mono">
            ⏱️
          </div>
          <div>
            <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
              Timeline as Code Engine
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                JSON-RPC 2.0
              </span>
            </h3>
            <p className="text-[11px] text-zinc-400">
              Visualizador multi-faixas sincronizado com a árvore de dados manipulada pelo agente
            </p>
          </div>
        </div>

        {/* View Switcher */}
        <div className="flex items-center bg-[#090b10] p-1 rounded-xl border border-white/5 gap-1 text-xs font-mono">
          <button
            onClick={() => setActiveTab('visual')}
            className={`px-3 py-1 rounded-lg transition-all active:scale-[0.98] ${
              activeTab === 'visual' ? 'bg-indigo-600 text-white font-bold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Faixas Visuais
          </button>
          <button
            onClick={() => setActiveTab('json')}
            className={`px-3 py-1 rounded-lg transition-all active:scale-[0.98] ${
              activeTab === 'json' ? 'bg-indigo-600 text-white font-bold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            JSON Code
          </button>
        </div>
      </div>

      {/* Main View Area */}
      <div className="flex-1 p-5 overflow-y-auto">
        {activeTab === 'visual' ? (
          <div className="space-y-4">
            {/* Scrubber and Timecode */}
            <div className="p-4 rounded-2xl bg-[#0f1118] border border-white/5 space-y-3">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="text-indigo-300 font-bold">
                  Agulha: {currentTimeSec.toFixed(2)}s / {totalDurationSec.toFixed(2)}s
                </span>
                <span className="text-zinc-500">{fps} FPS • Formato {aspectRatio} • Sincronização Suave</span>
              </div>
              <input
                type="range"
                min={0}
                max={totalDurationSec}
                step={0.05}
                value={currentTimeSec}
                onChange={(e) => setCurrentTimeSec(parseFloat(e.target.value))}
                className="w-full accent-indigo-500 h-2 bg-black/60 rounded-lg cursor-pointer"
              />
            </div>

            {/* Empty Timeline Notice if 0 clips */}
            {clips.length === 0 ? (
              <div className="p-12 rounded-2xl bg-[#0f1118] border border-dashed border-white/10 text-center space-y-3">
                <span className="text-3xl block">🎬</span>
                <div className="text-xs font-bold text-zinc-300 font-mono">Timeline Pronta e Limpa</div>
                <p className="text-[11px] text-zinc-500 max-w-md mx-auto font-sans">
                  Arraste arquivos de mídia para a área de edição ou envie instruções ao agente para que ele corte e popule as faixas automaticamente.
                </p>
              </div>
            ) : (
              /* Tracks */
              <div className="space-y-2">
                {[
                  { label: '📹 Vídeo Principal', color: 'border-indigo-500/40' },
                  { label: '🎨 Remotion Motion', color: 'border-cyan-500/40' },
                  { label: '💬 Legendas', color: 'border-amber-500/40' },
                  { label: '🎧 BGM Áudio', color: 'border-emerald-500/40' },
                  { label: '🔊 SFX', color: 'border-pink-500/40' },
                ].map((trk, idx) => {
                  const trkClips = clips.filter((c) => c.trackIndex === idx);
                  return (
                    <div key={trk.label} className="flex items-center h-12 gap-3">
                      <div
                        className={`w-36 shrink-0 h-full p-2.5 rounded-xl bg-[#0f1118] border ${trk.color} flex items-center font-bold text-xs text-zinc-200 font-mono`}
                      >
                        {trk.label}
                      </div>

                      <div className="flex-1 h-full bg-[#0c0e14] border border-white/5 rounded-xl relative flex items-center px-2 overflow-hidden">
                        {trkClips.map((clip) => {
                          const leftPct = (clip.startSec / totalDurationSec) * 100;
                          const widthPct = (clip.durationSec / totalDurationSec) * 100;
                          return (
                            <div
                              key={clip.id}
                              style={{ left: `${leftPct}%`, width: `${Math.max(widthPct, 6)}%` }}
                              className={`absolute h-8 rounded-lg px-2.5 flex items-center justify-between text-white font-mono text-[10px] shadow-md hover:brightness-125 cursor-pointer transition-all ${clip.color}`}
                            >
                              <span className="truncate">{clip.name}</span>
                              <span className="text-[9px] opacity-75">{clip.durationSec}s</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="h-full bg-[#0f1118] border border-white/5 rounded-2xl p-5 overflow-hidden flex flex-col">
            <span className="text-[10px] text-zinc-500 font-mono block mb-2 uppercase">
              // Snapshot da Timeline em Formato JSON Estruturado
            </span>
            <pre className="flex-1 overflow-auto text-emerald-400 font-mono text-xs leading-relaxed bg-black/40 p-4 rounded-xl border border-white/5">
              {jsonRepresentation}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
