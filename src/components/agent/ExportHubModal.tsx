'use client';

import React, { useState } from 'react';
import { VideoExportPresetConfig } from '@/lib/agent/types';
import { X, Download, FolderOpen, FileText, Film } from 'lucide-react';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-xl rounded-2xl bg-[var(--s0)] border border-[var(--b1)] shadow-[0_16px_50px_rgba(20,30,70,0.14)] overflow-hidden flex flex-col text-sm text-[var(--t1)]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--b1)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Film className="w-4 h-4 text-[var(--t2)]" />
            <div>
              <h2 className="text-[15px] font-semibold">Central de Exportação</h2>
              <p className="text-xs text-[var(--t2)] mt-0.5">Resoluções de 8K a 480p, taxa de quadros e formatos profissionais</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isExporting}
            className="w-8 h-8 rounded-lg hover:bg-[var(--s2)] text-[var(--t2)] hover:text-[var(--t1)] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6 overflow-y-auto max-h-[70vh] timeline-scroll">
          {/* Resolution Selector */}
          <div>
            <label className="text-xs font-medium text-[var(--t2)] mb-2 block">Resolução de vídeo</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: '8k', label: '8K Ultra HD', desc: '7680 × 4320' },
                { id: '4k', label: '4K Ultra HD', desc: '3840 × 2160' },
                { id: '2k', label: '2K Quad HD', desc: '2560 × 1440' },
                { id: '1080p', label: '1080p Full HD', desc: '1920 × 1080' },
                { id: '720p', label: '720p HD', desc: '1280 × 720' },
                { id: '480p', label: '480p SD', desc: '854 × 480' },
              ].map((res) => (
                <button
                  key={res.id}
                  onClick={() => setSettings({ ...settings, resolution: res.id as any })}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    settings.resolution === res.id
                      ? 'bg-[var(--acc-soft)] border-[#4d6bfe] text-[var(--acc-text)]'
                      : 'bg-[var(--s0)] border-[var(--b1)] text-[var(--t1)] hover:border-[var(--acc-border)]'
                  }`}
                >
                  <div className="font-medium text-[13px]">{res.label}</div>
                  <div className="text-[10px] text-[var(--t2)] font-mono">{res.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Aspect Ratio Selector */}
          <div>
            <label className="text-xs font-medium text-[var(--t2)] mb-1.5 block">Proporção de tela</label>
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
                      ? 'bg-[var(--acc-soft)] border-[#4d6bfe] text-[var(--acc-text)]'
                      : 'bg-[var(--s0)] border-[var(--b1)] text-[var(--t1)] hover:border-[var(--acc-border)]'
                  }`}
                >
                  <span className="font-medium block text-[13px]">{asp.label}</span>
                  <span className="text-[10px] text-[var(--t2)]">{asp.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* FPS & Codec */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-[var(--t2)] mb-1.5 block">Taxa de quadros (FPS)</label>
              <select
                value={settings.fps}
                onChange={(e) => setSettings({ ...settings, fps: Number(e.target.value) as any })}
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] focus:border-[#4d6bfe] outline-none text-[13px]"
              >
                <option value={24}>24 FPS (Cinematográfico)</option>
                <option value={30}>30 FPS (Padrão Web)</option>
                <option value={60}>60 FPS (Ultra Fluido / Games)</option>
                <option value={120}>120 FPS (Alta Taxa de Atualização)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-[var(--t2)] mb-1.5 block">Formato e codec</label>
              <select
                value={settings.codec}
                onChange={(e) => setSettings({ ...settings, codec: e.target.value as any })}
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] focus:border-[#4d6bfe] outline-none text-[13px]"
              >
                <option value="h264">MP4 (H.264 — Universal)</option>
                <option value="h265">MP4 / MKV (H.265 HEVC — Alta Eficiência)</option>
                <option value="prores">Apple ProRes / MOV (Qualidade Master)</option>
                <option value="webm">WebM (VP9 / AV1)</option>
                <option value="audio_only">Apenas Áudio (MP3 / WAV)</option>
              </select>
            </div>
          </div>

          {/* Destination Folder & File Name */}
          <div className="space-y-3 p-4 rounded-xl bg-[var(--s1)] border border-[var(--b1)]">
            <div>
              <label className="text-xs text-[var(--t2)] mb-1 block flex items-center gap-1.5"><FolderOpen className="w-3.5 h-3.5" /> Pasta de destino</label>
              <input
                type="text"
                value={settings.outputDirectory}
                onChange={(e) => setSettings({ ...settings, outputDirectory: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] font-mono text-xs outline-none focus:border-[#4d6bfe] transition-colors"
              />
            </div>

            <div>
              <label className="text-xs text-[var(--t2)] mb-1 block flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> Nome do arquivo</label>
              <input
                type="text"
                value={settings.filename}
                onChange={(e) => setSettings({ ...settings, filename: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] font-mono text-xs outline-none focus:border-[#4d6bfe] transition-colors"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="thumb_gen"
                checked={settings.generateThumbnail}
                onChange={(e) => setSettings({ ...settings, generateThumbnail: e.target.checked })}
                className="rounded accent-[#4d6bfe] w-4 h-4"
              />
              <label htmlFor="thumb_gen" className="text-[13px] text-[var(--t1)] select-none cursor-pointer">
                Gerar capa (thumbnail) otimizada para YouTube automaticamente
              </label>
            </div>
          </div>

          {/* Export Progress Bar */}
          {isExporting && (
            <div className="space-y-2 p-4 rounded-xl bg-[var(--acc-soft)] border border-[var(--acc-border)]">
              <div className="flex justify-between font-medium text-[var(--acc-text)] text-xs">
                <span>Renderizando vídeo…</span>
                <span>{exportProgress}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#dbe7fe] overflow-hidden">
                <div
                  className="h-full bg-[#4d6bfe] transition-all duration-200"
                  style={{ width: `${exportProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[var(--b1)] bg-[var(--s0)] flex items-center justify-end gap-2.5">
          <button
            onClick={onClose}
            disabled={isExporting}
            className="px-4 py-2 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-[var(--t1)] text-sm font-medium transition-colors disabled:opacity-50"
          >
            Fechar
          </button>
          <button
            onClick={handleExportNow}
            disabled={isExporting}
            className="px-5 py-2 rounded-lg bg-[#4d6bfe] hover:bg-[var(--gc-blue-hover)] text-white text-sm font-medium transition-colors flex items-center gap-2 disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>{isExporting ? 'Renderizando…' : 'Exportar Vídeo Agora'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
