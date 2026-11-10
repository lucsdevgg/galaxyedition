'use client';

import React, { useEffect, useRef, useState } from 'react';
import { VideoExportPresetConfig } from '@/lib/agent/types';
import { X, Download, FolderOpen, FileText, Film, Target } from 'lucide-react';
import { toast } from 'sonner';
// [t29] motor REAL: mapeamento honesto + exporter + delivery — o teatro morreu
import { mapExportPreset, CODEC_OPTIONS, SUPPORTED_FPS, PLATFORM_PRESETS, PlatformId, platformDeadZonePx } from '@/lib/editor/exportPresetMap';
import { canExport, exportVideo, exportWav } from '@/lib/editor/exporter';
import type { ExportProgress } from '@/lib/editor/exporter';
import { deliverExport, isDesktopBuild } from '@/lib/editor/desktop';
import { useProject } from '@/lib/editor/store';
// [r16/C5] a escolha de plataforma persiste no config do agente (o audit
// a2.safe e o auto-export de fim de turno leem dela — uma fonte só)
import { subAgentRouter } from '@/lib/agent/subAgentRouter';
// [r16/C5] as chaves pexp.* nas três línguas (régua t55/t60)
import { t } from '@/lib/editor/i18n';

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

/**
 * [t45/C5] Onda 1 shadcn: overlay manual → radix Dialog (portal, foco preso,
 * ESC e clique-fora de graça; d2: zero pacote novo). Conteúdo/visual preservados.
 */
interface ExportHubModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** [t29] o que a UI realmente controla — campos sem pipeline morreram:
 *  seletor de aspecto ignorado pelo motor, campo de pasta que não alimentava
 *  nada, checkbox de capa sem consumidor, bitrate sem controle na UI. */
interface PresetSettings {
  resolution: VideoExportPresetConfig['resolution'];
  fps: VideoExportPresetConfig['fps'];
  codec: VideoExportPresetConfig['codec'];
  filename: string;
  /** [r16/C5] plataforma alvo — 'none' = fluxo genérico de hoje (regressão zero). */
  platform: PlatformId | 'none';
}

/** proporção real (W×H → rótulo aproximado) — só exibição honesta. */
function ratioLabel(w: number, h: number): string {
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a);
  const d = g(w, h) || 1;
  const rw = Math.round(w / d);
  const rh = Math.round(h / d);
  return rw <= 32 && rh <= 32 ? `${rw}:${rh}` : `${(w / h).toFixed(2)}:1`;
}

export function ExportHubModal({ isOpen, onClose }: ExportHubModalProps) {
  // [r16/C5] a plataforma inicial é a PERSISTIDA no config do agente (o audit
  // e o auto-export leem dela); sem plataforma salva = fluxo genérico de hoje
  const persistedPlatform = (subAgentRouter.getConfig().exportSettings as VideoExportPresetConfig | undefined)?.platform;
  const [settings, setSettings] = useState<PresetSettings>({
    resolution: '1080p',
    fps: 60,
    codec: 'h264',
    filename: 'video_final_galaxycut.mp4',
    platform: persistedPlatform ?? 'none',
  });

  // [t29] aspecto REAL do projeto no motor (store) — o export deriva a saída dele
  const projectDims = useProject((s) => s.project);

  const [isExporting, setIsExporting] = useState(false);
  // [t29] fase REAL do export — máquina de estados honesta (nenhum número inventado)
  type ExportPhase = 'idle' | 'preparing' | 'rendering' | 'finishing' | 'saving' | 'done' | 'unsupported' | 'empty' | 'error';
  const [phase, setPhase] = useState<ExportPhase>('idle');
  const [progress, setProgress] = useState(0); // 0..1 — sempre do onProgress do motor
  // [v1.7.5] O CRONÔMETRO DO MOTOR — bate a cada meio segundo INDEPENDENTE dos
  // eventos do export: mesmo quando o motor está silencioso (decode de um
  // vídeo grande, mux, gravação em disco), os segundos decorridos andam na
  // tela e o render nunca parece travado. O pedido veio do campo: "% quando
  // o vídeo estiver sendo renderizado, se não a pessoa acha que travou".
  const startedAtRef = useRef(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  useEffect(() => {
    if (!isExporting) return;
    const iv = setInterval(() => {
      setElapsedSec(Math.max(0, Math.round((performance.now() - startedAtRef.current) / 1000)));
    }, 500);
    return () => clearInterval(iv);
  }, [isExporting]);
  const [stageInfo, setStageInfo] = useState<{
    frame?: number; frames?: number; etaSec?: number; speed?: number;
    item?: string; itemIndex?: number; itemCount?: number;
  } | null>(null);
  const [exportKind, setExportKind] = useState<'video' | 'audio' | null>(null);
  const [failTitle, setFailTitle] = useState('');
  const [failMsg, setFailMsg] = useState('');
  const [donePath, setDonePath] = useState<string | null>(null);
  // [r16/C4] o relatório honesto de loudness do motor ("X LUFS medidos → alvo Y…")
  const [loudnessNote, setLoudnessNote] = useState<string | null>(null);
  // [t86/P0] o que o app grava de verdade (H.264? VP9 dentro de MP4?)
  const [codecNote, setCodecNote] = useState<string | null>(null);
  const cancelRef = useRef({ cancelled: false });

  if (!isOpen) return null;

  /** troca a extensão do nome pela REAL do formato exportado (mp4/webm/mkv/wav). */
  const withRealExt = (name: string, ext: string): string => {
    const clean = name.trim() || `galaxycut_export.${ext}`;
    return /\.[a-z0-9]{2,4}$/i.test(clean) ? clean.replace(/\.[a-z0-9]{2,4}$/i, `.${ext}`) : `${clean}.${ext}`;
  };

  // [t29] O EXPORT DE VERDADE: mapeia preset → opções reais, roda o motor com
  // onProgress (prepare/render/finish) e entrega via deliverExport. O loop
  // FAKE de progresso (setTimeout 250ms fingindo 15→100% sem render nenhum)
  // MORREU — barra agora só sobe com evento real do motor.
  const handleExportNow = async () => {
    // 1. mapeamento honesto — o que o pipeline não faz volta com motivo (J11)
    // (bitrate: default honesto 25 Mbps da lib — a UI nunca expôs controle;
    //  [r16/C5] plataforma presente calibra bitrate/resolução/LUFS/zona)
    const mapped = mapExportPreset({
      resolution: settings.resolution,
      fps: settings.fps,
      codec: settings.codec,
      platform: settings.platform === 'none' ? undefined : settings.platform,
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

    // [r16/C5] a escolha PERSISTE no config do agente: o audit a2.safe (zona
    // em px) e o auto-export de fim de turno leem a MESMA fonte (uma só)
    try {
      const es = subAgentRouter.getConfig().exportSettings;
      const nextPlatform = settings.platform === 'none' ? undefined : settings.platform;
      if ((es?.platform ?? undefined) !== nextPlatform) {
        subAgentRouter.updateConfig({ exportSettings: { ...es, platform: nextPlatform } });
      }
    } catch {
      // config é acessório aqui — o export segue (honesto: nada trava por isso)
    }

    // 2. liga a máquina REAL
    cancelRef.current = { cancelled: false };
    startedAtRef.current = performance.now();
    setElapsedSec(0);
    setIsExporting(true);
    setExportKind(mapped.kind);
    setPhase('preparing');
    setProgress(0);
    setStageInfo(null);
    setDonePath(null);
    setLoudnessNote(null);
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
        // [v1.7.5] detalhe do prepare: qual mídia está carregando/decodificando
        setStageInfo(
          info && (info.item || info.itemIndex != null)
            ? { item: info.item, itemIndex: info.itemIndex, itemCount: info.itemCount }
            : null
        );
      }
    };

    try {
      const out =
        mapped.kind === 'audio'
          ? await exportWav((p) => setProgress(p))
          : await exportVideo(
              { shortSide: mapped.shortSide, fps: mapped.fps, bitrate: mapped.bitrate, format: mapped.format, includeAudio: true, cancel: cancelRef.current,
                // [r16/C4+C5] o alvo de loudness da plataforma flui pro estágio
                // do motor (ausente = sem estágio, comportamento histórico)
                targetLufs: mapped.platform?.targetLufs },
              onProg
            );

      // 3. entrega REAL: desktop salva (diálogo nativo) e abre a pasta; web baixa
      // [v1.7.5] fase 'saving' — o diálogo nativo + a gravação em disco são as
      // últimas etapas visíveis: a tela diz «Salvando arquivo…» em vez de ficar
      // presa num «Finalizando (mux)… 98%» eterno enquanto o disco trabalha
      // [t86/P0] o nome do arquivo leva a extensão REAL do que saiu (o
      // fallback de gravação pode entregar webm quando o pedido era mp4) —
      // o nome mentia e o arquivo ficava indecodificável.
      const finalName = withRealExt(settings.filename, mapped.kind === 'audio' ? 'wav' : (out.ext || mapped.format));
      setPhase('saving');
      setStageInfo(null);
      const savedPath = await deliverExport(out.blob, finalName);
      setProgress(1);
      setPhase('done');
      setDonePath(savedPath);
      setLoudnessNote(out.loudnessNote ?? null);
      // [t86/P0] a verdade do codec/contêiner vai para a tela do dono
      setCodecNote(out.codecNote ?? null);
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
      // [v1.7.5] título em variável LOCAL — o toast usava o estado failTitle
      // ainda vazio do render anterior (toast sem título em todo 1º erro)
      let title = 'Falha real na exportação';
      if (msg.includes('Timeline vazia')) {
        setPhase('empty');
        title = 'Nada para exportar — timeline do motor vazia';
        setFailTitle(title);
        setFailMsg(
          `${msg} A ponte t32 sincroniza a timeline do agente ao motor ao abrir este hub (e acerta a duração do playback). Se esta mensagem apareceu, o snapshot chegou vazio: confira se há clipes/mídia na sessão e reabra o hub de export — nada é renderizado de uma timeline vazia.`
        );
      } else {
        setPhase('error');
        setFailTitle(title);
        setFailMsg(msg);
      }
      toast.error(title, { description: msg });
    } finally {
      setIsExporting(false);
    }
  };

  // [t29] cancelamento REAL (v7.3 do exporter): só o pipeline de vídeo o suporta
  const handleCancel = () => {
    cancelRef.current.cancelled = true;
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isExporting) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="w-full max-w-xl rounded-2xl bg-[var(--s0)] border border-[var(--b1)] shadow-[0_16px_50px_rgba(20,30,70,0.14)] overflow-hidden flex flex-col text-sm text-[var(--t1)] gap-0 p-0 animate-in fade-in duration-200"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--b1)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Film className="w-4 h-4 text-[var(--t2)]" />
            <div>
              <DialogTitle className="text-[15px] font-semibold">Central de Exportação</DialogTitle>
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
          {/* [r16/C5] SELETOR DE PLATAFORMA — o t29 ganha identidade: TikTok/
              Reels/Shorts/YouTube calibram tamanho/bitrate/LUFS/zona morta;
              'none' = o fluxo genérico de hoje (regressão zero, spec §5) */}
          <div>
            <label className="text-xs font-medium text-[var(--t2)] mb-2 block flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5" /> {t('pexp.platform')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={() => setSettings({ ...settings, platform: 'none' })}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  settings.platform === 'none'
                    ? 'bg-[var(--acc-soft)] border-[var(--gc-blue)] text-[var(--acc-text)]'
                    : 'bg-[var(--s0)] border-[var(--b1)] text-[var(--t1)] hover:border-[var(--acc-border)]'
                }`}
              >
                <div className="font-medium text-[13px]">{t('pexp.none')}</div>
                <div className="text-[10px] text-[var(--t2)] font-mono">{t('pexp.noneHint')}</div>
              </button>
              {(Object.keys(PLATFORM_PRESETS) as PlatformId[]).map((pid) => {
                const p = PLATFORM_PRESETS[pid];
                const active = settings.platform === pid;
                return (
                  <button
                    key={pid}
                    onClick={() => setSettings({ ...settings, platform: pid })}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      active
                        ? 'bg-[var(--acc-soft)] border-[var(--gc-blue)] text-[var(--acc-text)]'
                        : 'bg-[var(--s0)] border-[var(--b1)] text-[var(--t1)] hover:border-[var(--acc-border)]'
                    }`}
                  >
                    <div className="font-medium text-[13px]">{p.label}</div>
                    <div className="text-[10px] text-[var(--t2)] font-mono">{p.canvas.w}×{p.canvas.h}</div>
                  </button>
                );
              })}
            </div>
            {(() => {
              // as notas honestas do preset ativo (LUFS + zona morta escalada
              // pro canvas REAL do projeto — a mesma régua do audit a2.safe)
              if (settings.platform === 'none') return null;
              const mapped = mapExportPreset({ resolution: settings.resolution, fps: settings.fps, codec: settings.codec, platform: settings.platform });
              if (!mapped.supported || !mapped.platform) return null;
              const zonePx = platformDeadZonePx(mapped.platform, projectDims.height);
              return (
                <div className="mt-2 space-y-1 p-3 rounded-lg bg-[var(--s1)] border border-[var(--b1)] text-[11px] text-[var(--t2)] leading-relaxed">
                  <div>{t('pexp.platHint', { hint: mapped.platform.hint })}</div>
                  <div className="font-mono text-[10px]">
                    {t('pexp.lufsNote', { lufs: mapped.platform.targetLufs })}
                    {zonePx != null ? ` · ${t('pexp.zoneNote', { px: zonePx })}` : ''}
                  </div>
                </div>
              );
            })()}
          </div>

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
                      ? 'bg-[var(--acc-soft)] border-[var(--gc-blue)] text-[var(--acc-text)]'
                      : 'bg-[var(--s0)] border-[var(--b1)] text-[var(--t1)] hover:border-[var(--acc-border)]'
                  }`}
                >
                  <div className="font-medium text-[13px]">{res.label}</div>
                  <div className="text-[10px] text-[var(--t2)] font-mono">{res.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* [t29] Aspecto REAL do projeto — o motor deriva a saída dele (outputSize); seletor que não alimentava nada morreu */}
          <div>
            <label className="text-xs font-medium text-[var(--t2)] mb-1.5 block">Proporção de tela</label>
            <div className="p-2.5 rounded-lg bg-[var(--s1)] border border-[var(--b1)] flex items-center justify-between gap-3">
              <div className="text-center flex-1">
                <span className="font-medium block text-[13px] text-[var(--t1)]">{ratioLabel(projectDims.width, projectDims.height)}</span>
                <span className="text-[10px] text-[var(--t2)] font-mono">{projectDims.width} × {projectDims.height} (projeto)</span>
              </div>
              <span className="text-[10px] text-[var(--t2)] max-w-[55%] text-right leading-tight">
                A saída mantém o aspecto real do projeto — definido na criação, não aqui.
              </span>
            </div>
          </div>

          {/* FPS & Codec */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-[var(--t2)] mb-1.5 block">Taxa de quadros (FPS)</label>
              <select
                value={settings.fps}
                onChange={(e) => setSettings({ ...settings, fps: Number(e.target.value) as any })}
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] focus:border-[var(--gc-blue)] outline-none text-[13px]"
              >
                <option value={24}>24 FPS (Cinematográfico)</option>
                <option value={30}>30 FPS (Padrão Web)</option>
                <option value={60}>60 FPS (Ultra Fluido / Games)</option>
              </select>
              {/* [t29] fps 120 morreu — o motor renderiza 24/30/60 reais; 120 nunca rodou */}
            </div>

            <div>
              <label className="text-xs font-medium text-[var(--t2)] mb-1.5 block">Formato e codec</label>
              <select
                value={settings.codec}
                onChange={(e) => setSettings({ ...settings, codec: e.target.value as PresetSettings['codec'] })}
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] focus:border-[var(--gc-blue)] outline-none text-[13px]"
              >
                {/* [t29] catálogo da lib (UMA fonte de verdade) — não suportados
                    ficam VISÍVEIS mas desabilitados com o motivo (J11: anunciar o limite) */}
                {CODEC_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id} disabled={!c.supported}>
                    {c.label}
                    {c.supported ? '' : ' — não suportado pelo pipeline atual'}
                  </option>
                ))}
              </select>
              {(() => {
                const cur = CODEC_OPTIONS.find((c) => c.id === settings.codec);
                return cur && !cur.supported ? (
                  <p className="text-[10px] text-[var(--t2)] mt-1 leading-relaxed">{cur.motivo}</p>
                ) : null;
              })()}
            </div>
          </div>

          {/* [t29] destino honesto: campo de pasta morto — a entrega real pergunta (desktop) ou baixa (web) */}
          <div className="space-y-3 p-4 rounded-xl bg-[var(--s1)] border border-[var(--b1)]">
            <div>
              <label className="text-xs text-[var(--t2)] mb-1 block flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> Nome do arquivo</label>
              <input
                type="text"
                value={settings.filename}
                onChange={(e) => setSettings({ ...settings, filename: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] font-mono text-xs outline-none focus:border-[var(--gc-blue)] transition-colors"
              />
            </div>
            <p className="text-[10px] text-[var(--t2)] flex items-center gap-1.5">
              <FolderOpen className="w-3.5 h-3.5 shrink-0" />
              {isDesktopBuild()
                ? 'O destino é escolhido no momento do salvamento (diálogo nativo do sistema).'
                : 'No navegador, o arquivo vai para a pasta de downloads do sistema.'}
            </p>
          </div>

          {/* [t29] checkbox «Gerar capa (thumbnail)» MORREU — nenhum pipeline de
              thumbnail existe (rg: zero consumidores); promessa falsa, família t12 */}

          {/* [t29] Progresso REAL — eventos do motor; [v1.7.5] SEM TELA MORTA:
              % desde o primeiro clique, cronômetro de decorridos que bate sozinho
              (meio segundo), detalhe do arquivo da vez no prepare e fase
              «Salvando arquivo…» na entrega — o render nunca parece travado. */}
          {isExporting && (
            <div className="space-y-2 p-4 rounded-xl bg-[var(--acc-soft)] border border-[var(--acc-border)]">
              <div className="flex justify-between font-medium text-[var(--acc-text)] text-xs">
                <span className="min-w-0">
                  {phase === 'rendering'
                    ? 'Renderizando vídeo…'
                    : phase === 'finishing'
                      ? 'Finalizando (mux)…'
                      : phase === 'saving'
                        ? 'Salvando arquivo…'
                        : 'Preparando render…'}
                </span>
                {/* % desde o clique (0% honesto) + segundos decorridos: mesmo
                    entre eventos do motor, o cronômetro anda — nada de «—» mudo */}
                <span className="shrink-0 tabular-nums">
                  {Math.round(progress * 100)}% · {elapsedSec}s
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[var(--acc-soft)] overflow-hidden">
                <div
                  className={`h-full bg-[var(--gc-blue)] transition-all duration-200 ${
                    phase === 'rendering' ? '' : 'animate-pulse'
                  }`}
                  style={{ width: `${Math.max(2, Math.round(progress * 100))}%` }}
                />
              </div>
              {(phase === 'rendering' ? (
                <div className="text-[10px] font-mono text-[var(--t2)]">
                  quadro {stageInfo?.frame ?? '—'}/{stageInfo?.frames ?? '—'}
                  {typeof stageInfo?.etaSec === 'number' ? ` · ETA ${stageInfo.etaSec}s` : ''}
                  {typeof stageInfo?.speed === 'number' ? ` · ${stageInfo.speed}x tempo real` : ''}
                </div>
              ) : phase === 'preparing' && stageInfo?.item ? (
                <div className="text-[10px] font-mono text-[var(--t2)] truncate">
                  {stageInfo.itemIndex != null && stageInfo.itemCount != null
                    ? `(${stageInfo.itemIndex}/${stageInfo.itemCount}) `
                    : ''}
                  {stageInfo.item}
                </div>
              ) : null)}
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
              {/* [r16/C4] o relatório honesto de loudness do MOTOR (não da UI):
                  "X LUFS medidos → alvo Y LUFS (ganho Z dB)…" — a mesma nota da tool */}
              {loudnessNote && (
                <div className="pt-1.5 mt-1.5 border-t border-[var(--acc-border)] text-[10px] font-mono text-[var(--t2)] leading-relaxed">
                  {t('pexp.loudnessTitle')}: {loudnessNote}
                </div>
              )}
              {/* [t86/P0] a verdade do arquivo: contêiner e codec REAIS (o MP4
                  que saiu com VP9 dentro não abre no Premiere — o app diz) */}
              {codecNote && (
                <div className="pt-1.5 mt-1.5 border-t border-[var(--acc-border)] text-[10px] font-mono text-[var(--t2)] leading-relaxed">
                  {codecNote}
                </div>
              )}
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
            className="px-5 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white text-sm font-medium transition-colors flex items-center gap-2 disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            {/* [v1.7.5] o % no PRÓPRIO botão — visível mesmo com a lista de
                configurações rolada pra cima do bloco de progresso */}
            <span className="tabular-nums">
              {isExporting ? `Renderizando… ${Math.round(progress * 100)}%` : 'Exportar Vídeo Agora'}
            </span>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
