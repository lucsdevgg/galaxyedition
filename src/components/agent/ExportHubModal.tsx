'use client';

import React, { useRef, useState } from 'react';
import { VideoExportPresetConfig } from '@/lib/agent/types';
import { X, Download, FolderOpen, FileText, Film } from 'lucide-react';
import { toast } from 'sonner';
// [t29] motor REAL: mapeamento honesto + exporter + delivery — o teatro morreu
import { mapExportPreset } from '@/lib/editor/exportPresetMap';
import { canExport, exportVideo, exportWav } from '@/lib/editor/exporter';
import type { ExportProgress } from '@/lib/editor/exporter';
import { deliverExport } from '@/lib/editor/desktop';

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
  // [t29] fase REAL do export — máquina de estados honesta (nenhum número inventado)
  type ExportPhase = 'idle' | 'preparing' | 'rendering' | 'finishing' | 'done' | 'unsupported' | 'empty' | 'error';
  const [phase, setPhase] = useState<ExportPhase>('idle');
  const [progress, setProgress] = useState(0); // 0..1 — sempre do onProgress do motor
  const [stageInfo, setStageInfo] = useState<{ frame?: number; frames?: number; etaSec?: number; speed?: number } | null>(null);
  const [exportKind, setExportKind] = useState<'video' | 'audio' | null>(null);
  const [failTitle, setFailTitle] = useState('');
  const [failMsg, setFailMsg] = useState('');
  const [donePath, setDonePath] = useState<string | null>(null);
  const cancelRef = useRef({ cancelled: false });

  if (!isOpen) return null;

  /** troca a extensão do nome pela REAL do formato exportado (mp4/webm/mkv/wav). */
  const withRealExt = (name: string, ext: string): string => {
    const clean = name.trim() || `galaxycut_export.${ext}`;
    return /\.[a-z0-9]{2,4}$/i.test(clean) ? clean.replace(/\.[a-z0-9]{2,4}$/i, `.${ext}`) : `${clean}.${ext}`;
  };

  // [t29] O EXPORT DE VERDADE: mapeia preset → opções reais, roda o motor com
  // onProgress (prepare/render/finish) e entrega via deliverExport. O loop
  // "Simulate rendering stream" (setTimeout 250ms fingindo 15→100%) MORREU.
  const handleExportNow = async () => {
    // 1. mapeamento honesto — o que o pipeline não faz volta com motivo (J11)
    const mapped = mapExportPreset({
      resolution: settings.resolution,
      fps: settings.fps,
      codec: settings.codec,
      bitrateMbps: settings.bitrateMbps,
    });
    if (!mapped.supported) {
      setPhase('unsupported');
      setFailTitle('Configuração fora do pipeline real');
      setFailMsg(mapped.motivo);
      return;
    }
    if (!canExport()) {
      setPhase('error');
      setFailTitle('Navegador sem codecs de exportação');
      setFailMsg('canExport() = falso: este navegador não expõe formatos de gravação utilizáveis — nada será exportado.');
      return;
    }

    // 2. liga a máquina REAL
    cancelRef.current = { cancelled: false };
    setIsExporting(true);
    setExportKind(mapped.kind);
    setPhase('preparing');
    setProgress(0);
    setStageInfo(null);
    setDonePath(null);
    const onProg: ExportProgress = (p, info) => {
      setProgress(p);
      if (info?.stage === 'render') {
        setPhase('rendering');
        setStageInfo({ frame: info.frame, frames: info.frames, etaSec: info.etaSec, speed: info.speed });
      } else if (info?.stage === 'finish') {
        setPhase('finishing');
        setStageInfo(null);
      } else {
        setPhase('preparing');
      }
    };

    try {
      const out =
        mapped.kind === 'audio'
          ? await exportWav((p) => setProgress(p))
          : await exportVideo(
              { shortSide: mapped.shortSide, fps: mapped.fps, bitrate: mapped.bitrate, format: mapped.format, includeAudio: true, cancel: cancelRef.current },
              onProg
            );

      // 3. entrega REAL: desktop salva (diálogo nativo) e abre a pasta; web baixa
      const finalName = withRealExt(settings.filename, mapped.kind === 'audio' ? 'wav' : mapped.format);
      const savedPath = await deliverExport(out.blob, finalName);
      setProgress(1);
      setPhase('done');
      setDonePath(savedPath);
      toast.success(savedPath ? 'Export salvo' : 'Download iniciado', {
        description: savedPath ? savedPath : finalName,
      });
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (msg.includes('cancel')) {
        toast.info('Exportação cancelada — nada foi gravado.');
        setPhase('idle');
        return;
      }
      if (msg.includes('Timeline vazia')) {
        setPhase('empty');
        setFailTitle('Nada para exportar — timeline do motor vazia');
        setFailMsg(
          `${msg} O motor renderiza a timeline do PROJETO; a timeline desta superfície ainda não flui para ele (ponte mapeada e reportada na t29 — integração pendente no quadro).`
        );
      } else {
        setPhase('error');
        setFailTitle('Falha real na exportação');
        setFailMsg(msg);
      }
      toast.error(failTitle, { description: msg });
    } finally {
      setIsExporting(false);
    }
  };

  // [t29] cancelamento REAL (v7.3 do exporter): só o pipeline de vídeo o suporta
  const handleCancel = () => {
    cancelRef.current.cancelled = true;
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

          {/* [t29] Progresso REAL — eventos do motor; indeterminado honesto antes do 1º evento */}
          {isExporting && (
            <div className="space-y-2 p-4 rounded-xl bg-[var(--acc-soft)] border border-[var(--acc-border)]">
              <div className="flex justify-between font-medium text-[var(--acc-text)] text-xs">
                <span>
                  {phase === 'rendering' ? 'Renderizando vídeo…' : phase === 'finishing' ? 'Finalizando (mux)…' : 'Preparando render…'}
                </span>
                {/* antes do primeiro evento do motor: sem número — nunca % inventado */}
                <span>{phase === 'preparing' && progress === 0 ? '—' : `${Math.round(progress * 100)}%`}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#dbe7fe] overflow-hidden">
                {phase === 'preparing' && progress === 0 ? (
                  <div className="h-full w-1/3 bg-[#4d6bfe] animate-pulse" />
                ) : (
                  <div className="h-full bg-[#4d6bfe] transition-all duration-200" style={{ width: `${Math.round(progress * 100)}%` }} />
                )}
              </div>
              {stageInfo && (
                <div className="text-[10px] font-mono text-[var(--t2)]">
                  quadro {stageInfo.frame ?? '—'}/{stageInfo.frames ?? '—'}
                  {typeof stageInfo.etaSec === 'number' ? ` · ETA ${stageInfo.etaSec}s` : ''}
                  {typeof stageInfo.speed === 'number' ? ` · ${stageInfo.speed}x tempo real` : ''}
                </div>
              )}
              <p className="text-[10px] text-[var(--t2)]">Progresso do motor de exportação (exporter.ts) — nada disto é simulado.</p>
              {exportKind === 'video' && (
                <button
                  onClick={handleCancel}
                  className="px-3 py-1.5 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-[var(--t1)] text-xs font-medium transition-colors"
                >
                  Cancelar exportação
                </button>
              )}
            </div>
          )}

          {/* [t29] Concluído REAL — caminho/entrega de verdade */}
          {!isExporting && phase === 'done' && (
            <div className="space-y-1.5 p-4 rounded-xl bg-[var(--acc-soft)] border border-[var(--acc-border)]">
              <div className="font-semibold text-xs text-[var(--acc-text)]">Export concluído</div>
              <div className="text-[11px] font-mono text-[var(--t2)] break-all">
                {donePath ? donePath : 'Enviado para a pasta de downloads do navegador.'}
              </div>
            </div>
          )}

          {/* [t29] Honest-fail J11 — resposta honesta, nunca "✅" falso */}
          {!isExporting && (phase === 'unsupported' || phase === 'empty' || phase === 'error') && (
            <div className="space-y-2 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700">
              <div className="font-semibold text-xs">{failTitle}</div>
              <div className="text-[11px] leading-relaxed">{failMsg}</div>
              <button
                onClick={() => setPhase('idle')}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-red-50 border border-red-200 text-red-700 text-xs font-medium transition-colors"
              >
                Entendi
              </button>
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
