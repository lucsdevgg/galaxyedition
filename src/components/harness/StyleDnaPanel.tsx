'use client';

import React, { useState } from 'react';
import { DEFAULT_STYLE_PRESETS, styleDnaEngine } from '@/lib/agent/styleDna';
import { StyleDnaMetrics } from '@/lib/agent/types';
import { Dna, Sliders, Play, Check, Search, Sparkles, Layers, Volume2, Film, Video, ArrowRight, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';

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
  const [analyzeNote, setAnalyzeNote] = useState<string | null>(null);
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
    if (!youtubeUrl.trim()) return;
    // Extração REAL de Style DNA exige análise do vídeo (frames + áudio) no app
    // desktop com mídia importada. Aqui somos honestos: não simulamos resultado.
    setAnalyzeNote(
      'A extração automática de Style DNA requer análise de vídeo real (frames e áudio), disponível no app desktop com a mídia importada. No navegador, use os presets ou peça ao agente para montar um DNA a partir de referências descritivas.'
    );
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
    <div className="h-full flex flex-col bg-[var(--s0)] font-sans text-sm text-[var(--t1)] select-none overflow-hidden">
      {/* Header */}
      <div className="px-4 py-2 border-b border-[var(--b1)] bg-[var(--s0)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Dna className="w-3.5 h-3.5 text-[var(--t2)]" />
          <span className="font-medium text-[13px] text-[var(--t1)]">Style DNA Engine</span>
          <span className="text-xs text-[var(--t2)]">Mapeamento de ritmo e áudio</span>
        </div>

        {applied && (
          <span className="text-xs text-[var(--ok)] flex items-center gap-1">
            <Check className="w-3.5 h-3.5" /> Aplicado à timeline
          </span>
        )}
      </div>

      {/* Main 2-Pane Content */}
      <div className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* Left Column: Presets & YouTube Extractor (5 cols) */}
        <div className="col-span-5 border-r border-[var(--b1)] bg-[var(--s1)] p-4 space-y-4 overflow-y-auto timeline-scroll">
          {/* YouTube Style Extractor */}
          <div className="p-3.5 rounded-xl bg-[var(--s0)] border border-[var(--b1)] space-y-2.5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--t1)]">
              <Video className="w-4 h-4 text-[var(--gc-blue)]" />
              <span>Desconstruir URL de vídeo</span>
            </div>

            <div className="flex items-center gap-2">
              <Input
                type="text"
                placeholder="https://youtube.com/watch?v=…"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                className="h-auto w-auto flex-1 px-3 py-2 rounded-lg bg-[var(--s0)] dark:bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] placeholder:text-[var(--t3)] outline-none focus:border-[var(--gc-blue)] focus:ring-2 focus:ring-[var(--gc-blue)]/15 focus-visible:border-[var(--gc-blue)] focus-visible:ring-2 shadow-none transition-shadow text-[13px] md:text-[13px]"
              />
              <button
                type="button"
                onClick={handleAnalyzeYoutube}
                disabled={!youtubeUrl.trim()}
                className="px-3 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:bg-[var(--b2)] text-white font-medium text-xs transition-all btn-tactile shrink-0"
              >
                'Extrair'
              </button>
            </div>
            {analyzeNote && (
              <p className="text-xs text-[var(--t2)] leading-relaxed bg-[var(--s2)] border border-[var(--b1)] rounded-lg p-2.5">
                {analyzeNote}
              </p>
            )}
          </div>

          {/* Style Presets List */}
          <div className="space-y-2">
            <span className="text-xs text-[var(--t2)] block px-1">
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
                        ? 'bg-[var(--s0)] border-[var(--gc-blue)] shadow-[0_1px_3px_rgba(20,30,70,0.06)]'
                        : 'bg-[var(--s0)] border-[var(--b1)] hover:border-[var(--acc-border)]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-0.5 gap-2">
                      <span className={`font-medium truncate text-[13px] ${isSel ? 'text-[var(--acc-text)]' : 'text-[var(--t1)]'}`}>{style.styleName}</span>
                      <span className="text-[10px] font-mono text-[var(--gc-blue)] shrink-0">
                        {style.pacing.targetAvgShotDurationSec}s/corte
                      </span>
                    </div>
                    <p className="text-xs text-[var(--t2)] line-clamp-1">{style.author}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Style Metrics Breakdown (7 cols) */}
        <div className="col-span-7 p-6 bg-[var(--s0)] space-y-5 overflow-y-auto timeline-scroll">
          <div className="border-b border-[var(--b1)] pb-4 flex items-center justify-between">
            <div>
              <h3 className="text-[15px] font-semibold text-[var(--t1)]">{selectedStyle.styleName}</h3>
              <p className="text-xs text-[var(--t2)] mt-0.5">{selectedStyle.author}</p>
            </div>

            <button
              type="button"
              onClick={() => handleApply(selectedStyle)}
              className="px-4 py-1.5 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white font-medium text-xs transition-all btn-tactile"
            >
              Aplicar à Edição
            </button>
          </div>

          {/* Pacing Breakdown */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--t1)]">
              <Sliders className="w-4 h-4 text-[var(--gc-blue)]" />
              <span>Ritmo e cortes de cena</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-sm">
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Duração média por tomada</span>
                <span className="font-medium">{pacing.targetAvgShotDurationSec}s</span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Corte de silêncio</span>
                <span className="font-medium">{pacing.silenceCutoffThresholdSec}s</span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Frequência de jump-cuts</span>
                <span className="font-medium">{pacing.jumpCutFrequencyPercent}%</span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Intervalo de zoom dinâmico</span>
                <span className="font-medium">{pacing.zoomInIntervalSec}s ({pacing.zoomScaleDefault}x)</span>
              </div>
            </div>
          </div>

          {/* Sound Design Breakdown */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--t1)]">
              <Volume2 className="w-4 h-4 text-[var(--gc-blue)]" />
              <span>Áudio e auto-ducking</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-sm">
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Volume alvo da trilha (BGM)</span>
                <span className="font-medium">{sound.backgroundMusicLufs} LUFS</span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Atenuação de voz (ducking)</span>
                <span className="font-medium">{sound.voiceDuckingAttenuationDb} dB</span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Densidade de SFX por minuto</span>
                <span className="font-medium">{sound.sfxFrequencyPerMinute} efeitos</span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Duração de riser</span>
                <span className="font-medium">{sound.riserBuildDurationSec}s</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
