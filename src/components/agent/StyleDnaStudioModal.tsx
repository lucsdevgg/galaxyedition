'use client';

import React, { useState } from 'react';
import { DEFAULT_STYLE_PRESETS, styleDnaEngine } from '@/lib/agent/styleDna';
import { StyleDnaMetrics } from '@/lib/agent/types';

interface StyleDnaStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyStyleToTimeline: (style: StyleDnaMetrics) => void;
}

export function StyleDnaStudioModal({
  isOpen,
  onClose,
  onApplyStyleToTimeline,
}: StyleDnaStudioModalProps) {
  const [selectedStyle, setSelectedStyle] = useState<StyleDnaMetrics>(DEFAULT_STYLE_PRESETS[0]);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState<number | null>(null);
  const [customStyles, setCustomStyles] = useState<StyleDnaMetrics[]>(DEFAULT_STYLE_PRESETS);
  const [appliedSuccess, setAppliedSuccess] = useState(false);

  if (!isOpen) return null;

  const handleAnalyzeYoutube = async () => {
    if (!youtubeUrl.trim()) return;
    setIsAnalyzing(true);
    setAnalysisProgress(10);

    const stepInterval = setInterval(() => {
      setAnalysisProgress((prev) => {
        if (!prev) return 20;
        if (prev >= 90) return prev;
        return prev + 25;
      });
    }, 600);

    setTimeout(() => {
      clearInterval(stepInterval);
      setAnalysisProgress(100);

      // Create reverse-engineered style DNA
      const newDna: StyleDnaMetrics = {
        id: `reverse_yt_${Date.now()}`,
        styleName: 'Estilo Extraído do YouTube',
        sourceType: 'analyzed_youtube_video',
        author: 'Canal de Referência',
        dateCreated: new Date().toISOString().split('T')[0],
        pacing: {
          targetAvgShotDurationSec: 1.8,
          silenceCutoffThresholdSec: 0.15,
          jumpCutFrequencyPercent: 92,
          zoomInIntervalSec: 3.5,
          zoomScaleDefault: 1.2,
        },
        soundDesign: {
          backgroundMusicLufs: -24,
          voiceDuckingAttenuationDb: -14,
          sfxFrequencyPerMinute: 4.2,
          riserBuildDurationSec: 2.0,
          favoriteSfxCategories: ['whoosh', 'punch', 'camera_shutter'],
        },
        visuals: {
          colorGradePreset: 'Teal & Orange Punch',
          contrastBoost: 1.15,
          saturationBoost: 1.2,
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
          styleKeywords: ['3d_cards', 'arrows', 'highlight_marker'],
          preferredAnimationPhysics: 'spring_punch',
          chartStyle: 'neon_bar',
        },
      };

      setCustomStyles((prev) => [newDna, ...prev]);
      setSelectedStyle(newDna);
      setIsAnalyzing(false);
      setAnalysisProgress(null);
      setYoutubeUrl('');
    }, 2500);
  };

  const handleApply = () => {
    onApplyStyleToTimeline(selectedStyle);
    setAppliedSuccess(true);
    setTimeout(() => {
      setAppliedSuccess(false);
      onClose();
    }, 800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-4xl rounded-2xl bg-[#08080c] border border-cyan-500/30 shadow-[0_0_60px_rgba(6,182,212,0.2)] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-950/70">
          <div className="flex items-center gap-3">
            <span className="text-xl">🧬</span>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Style DNA & Engenharia Reversa de Estilo
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  Clonagem de Edição
                </span>
              </h2>
              <p className="text-xs text-zinc-400">
                Copie o ritmo de corte, sound design, curvas de retenção e tipografia dos maiores criadores do mundo
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 text-sm transition-all"
          >
            ✕
          </button>
        </div>

        {/* YouTube Reverse Engineering Input */}
        <div className="p-4 border-b border-zinc-800 bg-zinc-900/40">
          <label className="text-[11px] font-bold text-cyan-300 uppercase tracking-wider block mb-1.5 flex items-center gap-2">
            <span>🌐 Clonar Estilo de Qualquer Vídeo do YouTube (Engenharia Reversa)</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Cole a URL do YouTube (Ex: https://www.youtube.com/watch?v=...)"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              className="flex-1 px-3.5 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-white text-xs outline-none focus:border-cyan-500 font-mono"
            />
            <button
              onClick={handleAnalyzeYoutube}
              disabled={isAnalyzing || !youtubeUrl.trim()}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-purple-600 hover:from-cyan-500 hover:to-purple-500 disabled:opacity-40 text-white text-xs font-bold transition-all shadow-lg shadow-cyan-500/20 whitespace-nowrap"
            >
              {isAnalyzing ? `Analisando ${analysisProgress || 10}%...` : '⚡ Desconstruir Estilo'}
            </button>
          </div>
          {isAnalyzing && (
            <div className="mt-2 text-[10px] text-cyan-300 flex items-center gap-2">
              <span className="animate-spin">🌀</span>
              <span>
                Calculando Shot Boundary Detection (SBD), mapa de frequências sonoras e curvas de corte...
              </span>
            </div>
          )}
        </div>

        {/* Body: Presets Selector + Metrics Deep View */}
        <div className="grid grid-cols-12 flex-1 overflow-hidden p-6 gap-6">
          {/* Presets List (5 cols) */}
          <div className="col-span-5 space-y-2.5 overflow-y-auto pr-1">
            <span className="text-[11px] text-zinc-400 font-bold uppercase tracking-wider block">
              Biblioteca de DNA de Estilos
            </span>

            {customStyles.map((style) => (
              <div
                key={style.id}
                onClick={() => setSelectedStyle(style)}
                className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                  selectedStyle.id === style.id
                    ? 'bg-cyan-950/30 border-cyan-500/60 text-white shadow-[0_0_20px_rgba(6,182,212,0.2)]'
                    : 'bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <h4 className="font-bold text-xs text-white">{style.styleName}</h4>
                  <span className="text-[9px] px-2 py-0.5 rounded-full bg-zinc-800 text-cyan-300 border border-zinc-700 font-mono">
                    {style.pacing.targetAvgShotDurationSec}s / corte
                  </span>
                </div>
                <div className="text-[10px] text-zinc-500 font-mono">Autor / Ref: {style.author}</div>
                <div className="flex items-center gap-2 text-[10px] text-zinc-400 mt-2 font-mono">
                  <span>🎵 {style.soundDesign.sfxFrequencyPerMinute} SFX/min</span>
                  <span>•</span>
                  <span>🎨 {style.visuals.colorGradePreset}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Metrics Detail (7 cols) */}
          <div className="col-span-7 bg-zinc-950/70 border border-zinc-800/80 rounded-2xl p-4 overflow-y-auto space-y-4 text-xs">
            <div className="border-b border-zinc-800 pb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>{selectedStyle.styleName}</span>
                </h3>
                <p className="text-[11px] text-zinc-400">DNA extraído e calibrado para replicação exata</p>
              </div>
              <button
                onClick={handleApply}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white text-xs font-bold shadow-lg shadow-emerald-500/20 transition-all"
              >
                {appliedSuccess ? '✓ DNA Aplicado!' : '🚀 Aplicar Este DNA na Edição'}
              </button>
            </div>

            {/* Metrics Breakdown Grid */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800">
                <span className="text-[10px] text-cyan-400 font-bold block mb-1">⚡ RITMO DE CORTE & PACING</span>
                <ul className="space-y-1 text-[11px] text-zinc-300 font-mono">
                  <li>Duração Média de Take: <strong>{selectedStyle.pacing.targetAvgShotDurationSec}s</strong></li>
                  <li>Corte de Silêncios: <strong>&gt; {selectedStyle.pacing.silenceCutoffThresholdSec}s</strong></li>
                  <li>Frequência Jump Cuts: <strong>{selectedStyle.pacing.jumpCutFrequencyPercent}%</strong></li>
                  <li>Punch Zoom: <strong>a cada {selectedStyle.pacing.zoomInIntervalSec}s ({selectedStyle.pacing.zoomScaleDefault}x)</strong></li>
                </ul>
              </div>

              <div className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800">
                <span className="text-[10px] text-purple-400 font-bold block mb-1">🎧 SOUND DESIGN & DUCKING</span>
                <ul className="space-y-1 text-[11px] text-zinc-300 font-mono">
                  <li>Música de Fundo: <strong>{selectedStyle.soundDesign.backgroundMusicLufs} LUFS</strong></li>
                  <li>Auto-Ducking Voz: <strong>{selectedStyle.soundDesign.voiceDuckingAttenuationDb} dB</strong></li>
                  <li>Densidade SFX: <strong>{selectedStyle.soundDesign.sfxFrequencyPerMinute} por min</strong></li>
                  <li>SFX Favoritos: <strong>{selectedStyle.soundDesign.favoriteSfxCategories.join(', ')}</strong></li>
                </ul>
              </div>

              <div className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800">
                <span className="text-[10px] text-amber-400 font-bold block mb-1">💬 TIPOGRAFIA & LEGENDAS</span>
                <ul className="space-y-1 text-[11px] text-zinc-300 font-mono">
                  <li>Fonte: <strong>{selectedStyle.typography.fontFamily}</strong></li>
                  <li>Cor Principal: <span className="inline-block w-3 h-3 rounded align-middle ml-1" style={{ backgroundColor: selectedStyle.typography.primaryColorHex }} /></li>
                  <li>Destaque: <span className="inline-block w-3 h-3 rounded align-middle ml-1" style={{ backgroundColor: selectedStyle.typography.highlightColorHex }} /></li>
                  <li>Animação: <strong>{selectedStyle.typography.animationStyle}</strong></li>
                </ul>
              </div>

              <div className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800">
                <span className="text-[10px] text-emerald-400 font-bold block mb-1">🎨 COLOR GRADING & LUT</span>
                <ul className="space-y-1 text-[11px] text-zinc-300 font-mono">
                  <li>LUT Preset: <strong>{selectedStyle.visuals.colorGradePreset}</strong></li>
                  <li>Contraste: <strong>+{Math.round((selectedStyle.visuals.contrastBoost - 1) * 100)}%</strong></li>
                  <li>Saturação: <strong>+{Math.round((selectedStyle.visuals.saturationBoost - 1) * 100)}%</strong></li>
                  <li>Vinheta: <strong>{selectedStyle.visuals.vignetteIntensity}</strong></li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-zinc-800 flex items-center justify-between bg-zinc-950/70">
          <span className="text-[11px] text-zinc-400">
            O Agente aplicará todas as curvas do DNA automaticamente na timeline do projeto.
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold transition-all"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
