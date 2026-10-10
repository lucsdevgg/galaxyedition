'use client';

import React, { useState } from 'react';
import { VideoExportPresetConfig } from '@/lib/agent/types';

interface ExportHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartExport?: (settings: VideoExportPresetConfig) => void;
  timelineDurationSec?: number;
}

export function ExportHubModal({ isOpen, onClose, onStartExport, timelineDurationSec }: ExportHubModalProps) {
  const [settings, setSettings] = useState<VideoExportPresetConfig>({
    resolution: '1080p',
    aspectRatio: '16:9',
    fps: 60,
    codec: 'h264',
    bitrateMbps: 25,
    outputDirectory: '/home/user/Videos/GalaxyCut_Exports',
    filename: 'video_final_galaxycut.mp4',
    generateThumbnail: true,
  });

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);

  if (!isOpen) return null;

  const handleExportNow = async () => {
    setIsExporting(true);
    setExportProgress(5);

    // Simulate rendering stream
    for (let p = 15; p <= 100; p += 15) {
      await new Promise((r) => setTimeout(r, 250));
      setExportProgress(Math.min(p, 100));
    }

    if (onStartExport) {
      onStartExport(settings);
    }
    setTimeout(() => {
      setIsExporting(false);
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-xl rounded-2xl bg-[#08080c] border border-cyan-500/30 shadow-[0_0_50px_rgba(6,182,212,0.15)] overflow-hidden flex flex-col text-xs">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-950/60">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">🚀</span>
            <div>
              <h2 className="text-base font-bold text-white">Central de Exportação & Renderização</h2>
              <p className="text-[11px] text-zinc-400">Resoluções de 8K a 480p, taxa de quadros e formatos profissionais</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isExporting}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 text-sm"
          >
            ✕
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5 overflow-y-auto max-h-[70vh]">
          {/* Resolution Selector */}
          <div>
            <label className="text-zinc-300 font-bold mb-2 block">📐 Resolução de Vídeo:</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: '8k', label: '8K Ultra HD', desc: '7680 x 4320' },
                { id: '4k', label: '4K Ultra HD', desc: '3840 x 2160' },
                { id: '2k', label: '2K Quad HD', desc: '2560 x 1440' },
                { id: '1080p', label: '1080p Full HD', desc: '1920 x 1080' },
                { id: '720p', label: '720p HD', desc: '1280 x 720' },
                { id: '480p', label: '480p SD', desc: '854 x 480' },
              ].map((res) => (
                <button
                  key={res.id}
                  onClick={() => setSettings({ ...settings, resolution: res.id as any })}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    settings.resolution === res.id
                      ? 'bg-cyan-950/40 border-cyan-500 text-white shadow-[0_0_15px_rgba(6,182,212,0.2)]'
                      : 'bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <div className="font-bold text-white">{res.label}</div>
                  <div className="text-[10px] text-zinc-500">{res.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Aspect Ratio Selector */}
          <div>
            <label className="text-zinc-300 font-bold mb-1.5 block">📱 Proporção de Tela:</label>
            <div className="grid grid-cols-4 gap-2">
              {[
                { id: '16:9', label: '16:9', desc: 'YouTube' },
                { id: '9:16', label: '9:16', desc: 'Shorts' },
                { id: '1:1', label: '1:1', desc: 'Feed' },
                { id: '21:9', label: '21:9', desc: 'Cinema' },
              ].map((asp) => (
                <button
                  key={asp.id}
                  onClick={() => setSettings({ ...settings, aspectRatio: asp.id as any })}
                  className={`p-2 rounded-lg border text-center transition-all ${
                    settings.aspectRatio === asp.id
                      ? 'bg-purple-950/40 border-purple-500 text-white shadow-[0_0_10px_rgba(168,85,247,0.2)]'
                      : 'bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <span className="font-bold block">{asp.label}</span>
                  <span className="text-[9px] text-zinc-500">{asp.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* FPS & Codec */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-zinc-300 font-bold mb-1.5 block">⏱️ Taxa de Quadros (FPS):</label>
              <select
                value={settings.fps}
                onChange={(e) => setSettings({ ...settings, fps: Number(e.target.value) as any })}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-white focus:border-cyan-500 outline-none"
              >
                <option value={24}>24 FPS (Cinematográfico)</option>
                <option value={30}>30 FPS (Padrão Web)</option>
                <option value={60}>60 FPS (Ultra Fluido / Games)</option>
                <option value={120}>120 FPS (Alta Taxa de Atualização)</option>
              </select>
            </div>

            <div>
              <label className="text-zinc-300 font-bold mb-1.5 block">🎞️ Formato & Codec:</label>
              <select
                value={settings.codec}
                onChange={(e) => setSettings({ ...settings, codec: e.target.value as any })}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-white focus:border-cyan-500 outline-none"
              >
                <option value="h264">MP4 (H.264 - Universal)</option>
                <option value="h265">MP4 / MKV (H.265 HEVC - Alta Eficiência)</option>
                <option value="prores">Apple ProRes / MOV (Qualidade Master)</option>
                <option value="webm">WebM (VP9 / AV1)</option>
                <option value="audio_only">Apenas Áudio (MP3 / WAV)</option>
              </select>
            </div>
          </div>

          {/* Destination Folder & File Name */}
          <div className="space-y-3 p-4 rounded-xl bg-zinc-900/50 border border-zinc-800">
            <div>
              <label className="text-zinc-400 text-[11px] mb-1 block">📁 Pasta de Destino:</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={settings.outputDirectory}
                  onChange={(e) => setSettings({ ...settings, outputDirectory: e.target.value })}
                  className="flex-1 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-300 font-mono text-[11px]"
                />
              </div>
            </div>

            <div>
              <label className="text-zinc-400 text-[11px] mb-1 block">📄 Nome do Arquivo:</label>
              <input
                type="text"
                value={settings.filename}
                onChange={(e) => setSettings({ ...settings, filename: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-300 font-mono text-[11px]"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="thumb_gen"
                checked={settings.generateThumbnail}
                onChange={(e) => setSettings({ ...settings, generateThumbnail: e.target.checked })}
                className="rounded accent-purple-500"
              />
              <label htmlFor="thumb_gen" className="text-zinc-300 select-none cursor-pointer">
                Gerar capa (Thumbnail) otimizada para YouTube automaticamente
              </label>
            </div>
          </div>

          {/* Export Progress Bar */}
          {isExporting && (
            <div className="space-y-2 p-3 rounded-xl bg-cyan-950/20 border border-cyan-500/30">
              <div className="flex justify-between font-semibold text-cyan-300 text-xs">
                <span>Renderizando Vídeo...</span>
                <span>{exportProgress}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-purple-500 to-cyan-400 transition-all duration-200"
                  style={{ width: `${exportProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-zinc-800 bg-zinc-950/80 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            disabled={isExporting}
            className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold"
          >
            Fechar
          </button>
          <button
            onClick={handleExportNow}
            disabled={isExporting}
            className="px-6 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-purple-600 hover:from-cyan-500 hover:to-purple-500 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.4)] flex items-center gap-2"
          >
            <span>{isExporting ? '⏳ Renderizando...' : '🎬 Exportar Vídeo Agora'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
