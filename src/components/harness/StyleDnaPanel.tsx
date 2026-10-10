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
    <div className="h-full flex flex-col bg-white font-sans text-sm text-[#333333] select-none overflow-hidden">
      {/* Header */}
      <div className="px-4 py-2 border-b border-[#e4e8ef] bg-white flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Dna className="w-3.5 h-3.5 text-[#8a8f99]" />
          <span className="font-medium text-[13px] text-[#333333]">Style DNA Engine</span>
          <span className="text-xs text-[#8a8f99]">Mapeamento de ritmo e áudio</span>
        </div>

        {applied && (
          <span className="text-xs text-[#16a34a] flex items-center gap-1">
            <Check className="w-3.5 h-3.5" /> Aplicado à timeline
          </span>
        )}
      </div>

      {/* Main 2-Pane Content */}
      <div className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* Left Column: Presets & YouTube Extractor (5 cols) */}
        <div className="col-span-5 border-r border-[#e8ebf3] bg-[#f9fbff] p-4 space-y-4 overflow-y-auto timeline-scroll">
          {/* YouTube Style Extractor */}
          <div className="p-3.5 rounded-xl bg-white border border-[#e4e8ef] space-y-2.5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[#333333]">
              <Video className="w-4 h-4 text-[#4d6bfe]" />
              <span>Desconstruir URL de vídeo</span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="https://youtube.com/watch?v=…"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg bg-white border border-[#d5dae3] text-[#333333] placeholder:text-[#b9c0cc] outline-none focus:border-[#4d6bfe] focus:ring-2 focus:ring-[#4d6bfe]/15 transition-shadow text-[13px]"
              />
              <button
                type="button"
                onClick={handleAnalyzeYoutube}
                disabled={!youtubeUrl.trim() || isAnalyzing}
                className="px-3 py-2 rounded-lg bg-[#4d6bfe] hover:bg-[#3a56e8] disabled:bg-[#d5dae3] text-white font-medium text-xs transition-all btn-tactile shrink-0"
              >
                {isAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Extrair'}
              </button>
            </div>
          </div>

          {/* Style Presets List */}
          <div className="space-y-2">
            <span className="text-xs text-[#8a8f99] block px-1">
              Perfis salvos ({styles.length})
            </span>

            <div className="space-y-1.5">
              {styles.map((style) => {
                const isSel = selectedStyle.id === style.id;
                return (
                  <div
                    key={style.id}
                    onClick={() => handleApply(style)}
                    className={`p-3 rounded-xl border cursor-pointer transition-all btn-tactile ${
                      isSel
                        ? 'bg-white border-[#4d6bfe] shadow-[0_1px_3px_rgba(20,30,70,0.06)]'
                        : 'bg-white border-[#e4e8ef] hover:border-[#c7d6fe]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-0.5 gap-2">
                      <span className={`font-medium truncate text-[13px] ${isSel ? 'text-[#1d2f9e]' : 'text-[#333333]'}`}>{style.styleName}</span>
                      <span className="text-[10px] font-mono text-[#4d6bfe] shrink-0">
                        {style.pacing.targetAvgShotDurationSec}s/corte
                      </span>
                    </div>
                    <p className="text-xs text-[#8a8f99] line-clamp-1">{style.author}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Style Metrics Breakdown (7 cols) */}
        <div className="col-span-7 p-6 bg-white space-y-5 overflow-y-auto timeline-scroll">
          <div className="border-b border-[#e4e8ef] pb-4 flex items-center justify-between">
            <div>
              <h3 className="text-[15px] font-semibold text-[#333333]">{selectedStyle.styleName}</h3>
              <p className="text-xs text-[#8a8f99] mt-0.5">{selectedStyle.author}</p>
            </div>

            <button
              type="button"
              onClick={() => handleApply(selectedStyle)}
              className="px-4 py-1.5 rounded-lg bg-[#4d6bfe] hover:bg-[#3a56e8] text-white font-medium text-xs transition-all btn-tactile"
            >
              Aplicar à Edição
            </button>
          </div>

          {/* Pacing Breakdown */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[#333333]">
              <Sliders className="w-4 h-4 text-[#4d6bfe]" />
              <span>Ritmo e cortes de cena</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-sm">
              <div className="p-3 rounded-xl bg-[#f7f8fa] border border-[#e4e8ef]">
                <span className="text-[#8a8f99] block text-xs mb-0.5">Duração média por tomada</span>
                <span className="font-medium">{pacing.targetAvgShotDurationSec}s</span>
              </div>
              <div className="p-3 rounded-xl bg-[#f7f8fa] border border-[#e4e8ef]">
                <span className="text-[#8a8f99] block text-xs mb-0.5">Corte de silêncio</span>
                <span className="font-medium">{pacing.silenceCutoffThresholdSec}s</span>
              </div>
              <div className="p-3 rounded-xl bg-[#f7f8fa] border border-[#e4e8ef]">
                <span className="text-[#8a8f99] block text-xs mb-0.5">Frequência de jump-cuts</span>
                <span className="font-medium">{pacing.jumpCutFrequencyPercent}%</span>
              </div>
              <div className="p-3 rounded-xl bg-[#f7f8fa] border border-[#e4e8ef]">
                <span className="text-[#8a8f99] block text-xs mb-0.5">Intervalo de zoom dinâmico</span>
                <span className="font-medium">{pacing.zoomInIntervalSec}s ({pacing.zoomScaleDefault}x)</span>
              </div>
            </div>
          </div>

          {/* Sound Design Breakdown */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[#333333]">
              <Volume2 className="w-4 h-4 text-[#4d6bfe]" />
              <span>Áudio e auto-ducking</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-sm">
              <div className="p-3 rounded-xl bg-[#f7f8fa] border border-[#e4e8ef]">
                <span className="text-[#8a8f99] block text-xs mb-0.5">Volume alvo da trilha (BGM)</span>
                <span className="font-medium">{sound.backgroundMusicLufs} LUFS</span>
              </div>
              <div className="p-3 rounded-xl bg-[#f7f8fa] border border-[#e4e8ef]">
                <span className="text-[#8a8f99] block text-xs mb-0.5">Atenuação de voz (ducking)</span>
                <span className="font-medium">{sound.voiceDuckingAttenuationDb} dB</span>
              </div>
              <div className="p-3 rounded-xl bg-[#f7f8fa] border border-[#e4e8ef]">
                <span className="text-[#8a8f99] block text-xs mb-0.5">Densidade de SFX por minuto</span>
                <span className="font-medium">{sound.sfxFrequencyPerMinute} efeitos</span>
              </div>
              <div className="p-3 rounded-xl bg-[#f7f8fa] border border-[#e4e8ef]">
                <span className="text-[#8a8f99] block text-xs mb-0.5">Duração de riser</span>
                <span className="font-medium">{sound.riserBuildDurationSec}s</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
