'use client';

import React, { useState } from 'react';
import { DEFAULT_STYLE_PRESETS, styleDnaEngine } from '@/lib/agent/styleDna';
import { StyleDnaMetrics } from '@/lib/agent/types';
import { Dna, Sliders, Play, Check, Search, Sparkles, Layers, Volume2, Film, Video, ArrowRight, Loader2 } from 'lucide-react';

interface StyleDnaPanelProps {
  onApplyStyle?: (style: StyleDnaMetrics) => void;
}

export function StyleDnaPanel({ onApplyStyle }: StyleDnaPanelProps) {
  const [styles, setStyles] = useState<StyleDnaMetrics[]>(() => {
    try {
      const all = styleDnaEngine.getAllStyles();
      return all && all.length > 0 ? all : DEFAULT_STYLE_PRESETS;
    } catch {
      return DEFAULT_STYLE_PRESETS;
    }
  });

  const [selectedStyle, setSelectedStyle] = useState<StyleDnaMetrics>(styles[0] || DEFAULT_STYLE_PRESETS[0]);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [applied, setApplied] = useState(false);

  const handleApply = (style: StyleDnaMetrics) => {
    setSelectedStyle(style);
    if (onApplyStyle) {
      onApplyStyle(style);
    }
    setApplied(true);
    setTimeout(() => setApplied(false), 2000);
  };

  const handleAnalyzeYoutube = () => {
    if (!youtubeUrl.trim() || isAnalyzing) return;
    setIsAnalyzing(true);

    setTimeout(() => {
      const extracted: StyleDnaMetrics = {
        id: `yt_${Date.now()}`,
        styleName: 'DNA Desconstruído do YouTube',
        sourceType: 'analyzed_youtube_video',
        author: 'Referência Externa',
        dateCreated: new Date().toISOString().split('T')[0],
        pacing: {
          targetAvgShotDurationSec: 1.8,
          silenceCutoffThresholdSec: 0.15,
          jumpCutFrequencyPercent: 90,
          zoomInIntervalSec: 3.5,
          zoomScaleDefault: 1.15,
        },
        soundDesign: {
          backgroundMusicLufs: -24,
          voiceDuckingAttenuationDb: -14,
          sfxFrequencyPerMinute: 4.5,
          riserBuildDurationSec: 2.0,
          favoriteSfxCategories: ['whoosh', 'punch', 'camera_shutter'],
        },
        visuals: {
          colorGradePreset: 'Cinematic High Contrast',
          contrastBoost: 1.15,
          saturationBoost: 1.1,
          vignetteIntensity: 0.15,
          grainIntensity: 0.05,
        },
        typography: {
          fontFamily: 'Montserrat ExtraBold',
          primaryColorHex: '#FFFFFF',
          highlightColorHex: '#FACC15',
          outlineWidthPx: 3,
          animationStyle: 'pop_bounce',
          maxWordsPerLine: 3,
        },
        motionGraphics: {
          styleKeywords: ['highlight_marker', 'arrow_pointers'],
          preferredAnimationPhysics: 'spring_punch',
          chartStyle: 'neon_bar',
        },
      };

      setStyles((prev) => [extracted, ...prev]);
      setSelectedStyle(extracted);
      setIsAnalyzing(false);
      setYoutubeUrl('');
      handleApply(extracted);
    }, 1400);
  };

  const pacing = selectedStyle?.pacing || {
    targetAvgShotDurationSec: 2.2,
    silenceCutoffThresholdSec: 0.2,
    jumpCutFrequencyPercent: 85,
    zoomInIntervalSec: 4.0,
    zoomScaleDefault: 1.15,
  };

  const sound = selectedStyle?.soundDesign || {
    backgroundMusicLufs: -24,
    voiceDuckingAttenuationDb: -12,
    sfxFrequencyPerMinute: 3.5,
    riserBuildDurationSec: 1.5,
    favoriteSfxCategories: ['whoosh', 'impact'],
  };

  return (
    <div className="h-full flex flex-col bg-[#07080b] font-sans text-xs text-zinc-200 select-none overflow-hidden">
      {/* Header */}
      <div className="px-3.5 py-2 border-b border-hairline bg-[#0c0e14] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Dna className="w-3.5 h-3.5 text-cyan-400" />
          <span className="font-mono font-medium text-xs text-zinc-200">Style DNA Engine</span>
          <span className="text-[10px] font-mono text-zinc-500">Mapeamento de Ritmo e Áudio</span>
        </div>

        {applied && (
          <span className="text-[11px] font-mono text-emerald-400 flex items-center gap-1 animate-in fade-in">
            <Check className="w-3.5 h-3.5" /> Aplicado à Timeline
          </span>
        )}
      </div>

      {/* Main 2-Pane Content */}
      <div className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* Left Column: Presets & YouTube Extractor (5 cols) */}
        <div className="col-span-5 border-r border-hairline bg-[#090b10] p-3 space-y-3 overflow-y-auto timeline-scroll">
          {/* YouTube Style Extractor */}
          <div className="p-2.5 rounded-lg bg-[#0c0e14] border border-hairline space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-300">
              <Video className="w-3.5 h-3.5 text-cyan-400" />
              <span>Desconstruir URL de Vídeo</span>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="https://youtube.com/watch?v=..."
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded bg-[#12151e] border border-hairline text-zinc-100 placeholder:text-zinc-600 outline-none text-[11px] font-mono"
              />
              <button
                type="button"
                onClick={handleAnalyzeYoutube}
                disabled={!youtubeUrl.trim() || isAnalyzing}
                className="px-2.5 py-1.5 rounded bg-zinc-100 hover:bg-white disabled:opacity-40 text-zinc-950 font-semibold text-[10px] transition-all btn-tactile shrink-0"
              >
                {isAnalyzing ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Extrair'}
              </button>
            </div>
          </div>

          {/* Style Presets List */}
          <div className="space-y-1.5">
            <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider block px-1">
              Perfis de Estilo Salvos ({styles.length})
            </span>

            <div className="space-y-1">
              {styles.map((style) => {
                const isSel = selectedStyle.id === style.id;
                return (
                  <div
                    key={style.id}
                    onClick={() => handleApply(style)}
                    className={`p-2.5 rounded-lg border cursor-pointer transition-all btn-tactile ${
                      isSel
                        ? 'bg-[#161a26] border-zinc-600 text-white shadow-inner'
                        : 'bg-[#0c0e14] border-hairline text-zinc-400 hover:text-zinc-200 hover:bg-[#12151e]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="font-semibold text-zinc-200 truncate">{style.styleName}</span>
                      <span className="text-[9px] font-mono text-cyan-400 uppercase">
                        {style.pacing.targetAvgShotDurationSec}s/corte
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-500 line-clamp-1">{style.author}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Style Metrics Breakdown (7 cols) */}
        <div className="col-span-7 p-4 bg-[#07080b] space-y-4 overflow-y-auto timeline-scroll">
          <div className="border-b border-hairline pb-2 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">{selectedStyle.styleName}</h3>
              <p className="text-[11px] text-zinc-500">{selectedStyle.author}</p>
            </div>

            <button
              type="button"
              onClick={() => handleApply(selectedStyle)}
              className="px-3 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs transition-all shadow-sm btn-tactile"
            >
              Aplicar à Edição
            </button>
          </div>

          {/* Pacing Breakdown */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold text-zinc-300">
              <Sliders className="w-3.5 h-3.5 text-cyan-400" />
              <span>Métricas de Ritmo e Cortes de Cena</span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
              <div className="p-2 rounded bg-[#0c0e14] border border-hairline">
                <span className="text-zinc-500 block text-[10px]">Duração Média por Tomada:</span>
                <span className="text-zinc-200 font-semibold">{pacing.targetAvgShotDurationSec}s</span>
              </div>
              <div className="p-2 rounded bg-[#0c0e14] border border-hairline">
                <span className="text-zinc-500 block text-[10px]">Corte de Silêncio:</span>
                <span className="text-zinc-200 font-semibold">{pacing.silenceCutoffThresholdSec}s</span>
              </div>
              <div className="p-2 rounded bg-[#0c0e14] border border-hairline">
                <span className="text-zinc-500 block text-[10px]">Frequência de Jump-Cuts:</span>
                <span className="text-zinc-200 font-semibold">{pacing.jumpCutFrequencyPercent}%</span>
              </div>
              <div className="p-2 rounded bg-[#0c0e14] border border-hairline">
                <span className="text-zinc-500 block text-[10px]">Intervalo de Zoom Dinâmico:</span>
                <span className="text-zinc-200 font-semibold">{pacing.zoomInIntervalSec}s ({pacing.zoomScaleDefault}x)</span>
              </div>
            </div>
          </div>

          {/* Sound Design Breakdown */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold text-zinc-300">
              <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Engenharia de Áudio & Auto-Ducking</span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
              <div className="p-2 rounded bg-[#0c0e14] border border-hairline">
                <span className="text-zinc-500 block text-[10px]">Volume Alvo Trilha (BGM):</span>
                <span className="text-zinc-200 font-semibold">{sound.backgroundMusicLufs} LUFS</span>
              </div>
              <div className="p-2 rounded bg-[#0c0e14] border border-hairline">
                <span className="text-zinc-500 block text-[10px]">Atenuação de Voz (Ducking):</span>
                <span className="text-zinc-200 font-semibold">{sound.voiceDuckingAttenuationDb} dB</span>
              </div>
              <div className="p-2 rounded bg-[#0c0e14] border border-hairline">
                <span className="text-zinc-500 block text-[10px]">Densidade de SFX / min:</span>
                <span className="text-zinc-200 font-semibold">{sound.sfxFrequencyPerMinute} efeitos</span>
              </div>
              <div className="p-2 rounded bg-[#0c0e14] border border-hairline">
                <span className="text-zinc-500 block text-[10px]">Duração de Riser:</span>
                <span className="text-zinc-200 font-semibold">{sound.riserBuildDurationSec}s</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
