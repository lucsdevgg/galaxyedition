'use client';

import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { Layers, Play, Pause, ZoomIn, ZoomOut, Copy, Check, Gauge, Focus, Trash2, FileWarning } from 'lucide-react';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
// [t62/C3] o órfão honesto fala todos os idiomas da casa (régua t58/t60:
// string nova de UI nasce com chave nos 3 idiomas, zero PT hard-coded).
import { useT } from '@/lib/editor/i18n';
// [t67] TRACKS CERTOS — a régua por categoria em lib PURA (autonomiaGuard):
// o drag humano e o param track da IA bebem da MESMA regra (uma verdade só).
import { allowedTrackIdsForClipCategory, type HarnessTrackDef } from '@/lib/agent/autonomiaGuard';

export interface TimelineClipItem {
  id: string;
  name: string;
  trackIndex: number;
  startSec: number;
  durationSec: number;
  color?: string;
  /** URL do arquivo de mídia (preview real no stage). */
  mediaUrl?: string;
  /** Metadados aplicados pelo agente (opcionais). */
  speed?: number;
  zoomPct?: number;
  tsxCode?: string;
  /** [t43] spec do motion graphic — desenhado na preview e no export (codeLayer). */
  code?: import('@/lib/editor/codeLayer').CodeLayerSpec;
  notes?: string;
  /** [t46] legenda: TextProps + posição travada (position do subtitle_apply_preset). */
  text?: import('@/lib/editor/types').TextProps;
  isCaption?: boolean;
  x?: number;
  y?: number;
  posLock?: boolean;
  /** [t46] kind REAL da mídia — preview decide o que desenha no overlay. */
  mediaKind?: 'video' | 'image' | 'audio';
  /** [t71] o MELHORADOR de áudio (cadeia do editor orig): a tool
   *  audio_enhance_voice e o toggle do ClipPropertiesPanel escrevem AQUI
   *  (o MESMO campo — nunca duas verdades); a ponte carrega pro Clip REAL. */
  enhance?: boolean;
  /** [t62/C3] órfão honesto: a mídia morreu no religamento e o arquivo não
   *  foi re-importado — o clipe mantém a estrutura, o badge conta a verdade. */
  mediaMissing?: boolean;
  /** [t62] âncora de re-atação: nome do ARQUIVO original (o remap usa). */
  mediaName?: string;
  /** [t62] âncora de re-atação no desktop: caminho absoluto (t60). */
  mediaLocalPath?: string;
}

interface TimelineCodeViewProps {
  clips?: TimelineClipItem[];
  currentTime?: number;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  onSeek?: (timeSec: number) => void;
  onUpdateClip?: (clip: TimelineClipItem) => void;
  onAddClip?: (clip: TimelineClipItem) => void;
  /** [t46] deletar o clipe selecionado (Del/botão) — sem isto a timeline é só leitura. */
  onDeleteClip?: (clipId: string) => void;
  aspectRatio?: string;
  fps?: number;
  /** [t67/d3] a LISTA DE FAIXAS VIVA (espinha + extras do timeline_add_track
   *  — default: a espinha de 5 de sempre, byte a byte). */
  tracks?: readonly HarnessTrackDef[];
  /** [t51] seleção CONTROLÁVEL: o painel de propriedades (aba Timeline)
   * assina o clipe selecionado. Sem estas props o estado é interno. */
  selectedId?: string | null;
  onSelectClip?: (id: string | null) => void;
}

// [t43] cores das faixas por TOKENS (globals.css .clip-*) — um só lugar,
// par claro/escuro (antes: pastéis hardcoded que gritavam no tema escuro).
const TRACKS = [
  { index: 0, name: 'V1 · Vídeo Principal', color: 'clip-v1', bar: 'bg-[var(--gc-blue)]' },
  { index: 1, name: 'V2 · Remotion TSX', color: 'clip-v2', bar: 'bg-[var(--clip-v2-border)]' },
  { index: 2, name: 'T1 · Legendas', color: 'clip-cap', bar: 'bg-[var(--clip-cap-border)]' },
  { index: 3, name: 'A1 · Trilha (BGM)', color: 'clip-a1', bar: 'bg-[var(--clip-a1-border)]' },
  { index: 4, name: 'A2 · Efeitos (SFX)', color: 'clip-a2', bar: 'bg-[var(--clip-a2-border)]' },
];

// [t67/d3] A LISTA VIVA — as faixas EXTRAS do timeline_add_track viram
// lanes de verdade (a barra que o agente criou aparece pro dono). Sem a
// prop → a espinha de sempre (byte a byte — callers atuais não mudam).
const KIND_STYLE: Record<string, { color: string; bar: string }> = {
  video: { color: 'clip-v2', bar: 'bg-[var(--gc-blue)]' },
  text: { color: 'clip-cap', bar: 'bg-[var(--clip-cap-border)]' },
  audio: { color: 'clip-a1', bar: 'bg-[var(--clip-a1-border)]' },
};

function lanesFor(tracks?: readonly HarnessTrackDef[]) {
  if (!tracks || !tracks.length) return TRACKS;
  return tracks.map((t, index) => {
    const base = TRACKS[index];
    const style = base ?? KIND_STYLE[t.kind] ?? KIND_STYLE.video;
    return {
      index,
      name: base ? base.name : t.label,
      color: style.color,
      bar: style.bar,
      muted: t.muted === true,
      hidden: t.hidden === true,
    };
  });
}

function formatRulerLabel(sec: number): string {
  if (sec < 60) return `${Math.round(sec * 10) / 10}s`;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  if (m < 60) return `${m}:${String(s).padStart(2, '0')}`;
  const h = Math.floor(m / 60);
  return `${h}:${String(m % 60).padStart(2, '0')}`;
}

function formatDurationShort(sec: number): string {
  if (sec < 60) return `${sec.toFixed(sec < 10 ? 1 : 0)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  if (m < 60) return `${m}m${String(s).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}

export function TimelineCodeView({
  clips = [],
  currentTime = 0,
  isPlaying = false,
  onTogglePlay,
  onSeek,
  onUpdateClip,
  onAddClip,
  onDeleteClip,
  aspectRatio = '16:9',
  fps = 60,
  tracks: tracksProp,
  selectedId: selectedIdProp,
  onSelectClip,
}: TimelineCodeViewProps) {
  // [t67] as LANES da lista viva (extras incluídas) — a régua visual bebe
  // da MESMA fonte que as tools de faixa do agente.
  const LANES = useMemo(() => lanesFor(tracksProp), [tracksProp]);
  // [t62/C3] i18n no nascadouro — o badge do órfão honesto segue o idioma do app
  const t = useT();
  const [activeTab, setActiveTab] = useState<'visual' | 'json'>('visual');
  const [copied, setCopied] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const laneRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  // [t43] drag do playhead: agulha segue o ponteiro em MOVIMENTO CONTÍNUO
  // (antes: só onClick — a agulha "pulava" de clique em clique, a dor real
  // do teste do usuário: "mover pausadamente").
  const dragRef = useRef<{ dragging: boolean } | null>(null);

  /* ---------------- [t46] CONTROLE REAL DOS ELEMENTOS ----------------
   * A dor de campo: "não consigo controlar os elementos que estão na
   * timeline". Os props onUpdateClip/onAddClip existiam desde a t22 mas
   * NUNCA foram ligados — a timeline era vitrine. Agora: selecionar (clique),
   * mover (arrastar o corpo), trimar (alças das bordas), trocar de faixa
   * (arrasto vertical com clamp por categoria), deletar (Del ou botão) e
   * nudge (setas). Sem onUpdateClip/onDeleteClip a vista volta a ser só
   * leitura — honesta, nunca teatro. */
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);
  // [t51] dual-mode: controlado (painel de propriedades) × interno (outras vistas)
  const selectedId = selectedIdProp !== undefined ? selectedIdProp : internalSelectedId;
  const setSelectedId = useCallback(
    (id: string | null) => {
      if (selectedIdProp !== undefined) onSelectClip?.(id);
      else setInternalSelectedId(id);
    },
    [selectedIdProp, onSelectClip]
  );
  const selectedClip = useMemo(() => clips.find((c) => c.id === selectedId) ?? null, [clips, selectedId]);
  const editable = onUpdateClip !== undefined;
  const clipDragRef = useRef<{
    mode: 'move' | 'trimL' | 'trimR';
    id: string;
    grabOffsetSec: number;
    origStart: number;
    origDur: number;
  } | null>(null);

  /** Faixas permitidas por categoria — [t67] a régua UNIFICADA da lib
   * pura (allowedTrackIdsForClipCategory): o drag humano e o param track
   * da IA seguem a MESMA regra, uma verdade só (legenda→texto · código→
   * vídeo · áudio→áudio · mídia→vídeo — as EXTRAS incluídas). */
  const allowedTracks = useCallback(
    (c: TimelineClipItem): number[] => {
      const list = tracksProp && tracksProp.length ? tracksProp : undefined;
      if (!list) {
        // espinha de sempre (a régua da lib aplicada na lista default)
        const ids = allowedTrackIdsForClipCategory(c, [
          { id: 'V1', kind: 'video', label: 'V1' },
          { id: 'V2', kind: 'video', label: 'V2' },
          { id: 'T1', kind: 'text', label: 'T1' },
          { id: 'A1', kind: 'audio', label: 'A1' },
          { id: 'A2', kind: 'audio', label: 'A2' },
        ]);
        const indexOf = { V1: 0, V2: 1, T1: 2, A1: 3, A2: 4 } as Record<string, number>;
        return ids.map((id) => indexOf[id] ?? 0);
      }
      return allowedTrackIdsForClipCategory(c, list).map((id) => list.findIndex((t) => t.id === id));
    },
    [tracksProp]
  );

  const SNAP = 0.05; // grade de 50ms — fluido sem ficar escorregadio
  const snap = (v: number) => Math.max(0, Math.round(v / SNAP) * SNAP);

  // teclado: Del apaga, Esc solta, setas fazem nudge — só quando ESTA vista
  // está visível (as duas instâncias ficam montadas com 'hidden')
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const el = rootRef.current;
      if (!el || el.offsetParent === null) return; // display:none = invisível
      if (e.key === 'Escape') {
        setSelectedId(null);
        return;
      }
      if (!selectedClip) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (onDeleteClip) {
          e.preventDefault();
          onDeleteClip(selectedClip.id);
          setSelectedId(null);
        }
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (!editable) return;
        e.preventDefault();
        const step = e.shiftKey ? 1 : 0.1;
        const dir = e.key === 'ArrowLeft' ? -1 : 1;
        onUpdateClip!({ ...selectedClip, startSec: Math.max(0, selectedClip.startSec + dir * step) });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedClip, onDeleteClip, editable, onUpdateClip]);

  const totalDurationSec = useMemo(
    () => Math.max(clips.reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0), 1),
    [clips]
  );

  // [t43] largura da faixa medida AO VIVO (ResizeObserver) — antes o useMemo
  // lia clientWidth uma vez e o pxPerSec ficava STALE após resize da janela.
  const [laneWidth, setLaneWidth] = useState(900);
  useEffect(() => {
    const el = laneRef.current;
    if (!el) return;
    setLaneWidth(el.clientWidth || 900);
    const ro = new ResizeObserver((entries) => {
      for (const en of entries) setLaneWidth(en.contentRect.width || 900);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // pixels por segundo: base 90px/s, escala com zoom; mínimo garante folga de 15%
  const pxPerSec = useMemo(() => {
    const fit = laneWidth / Math.max(totalDurationSec, 1);
    return Math.max(fit, 0.02) * zoomLevel;
  }, [laneWidth, totalDurationSec, zoomLevel]);

  const contentWidth = Math.max(600, totalDurationSec * pxPerSec + 24);

  // régua: escolhe passo "redondo" que rende ~1 label a cada 90px
  const rulerStep = useMemo(() => {
    const candidates = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
    for (const c of candidates) if (c * pxPerSec >= 72) return c;
    return 3600;
  }, [pxPerSec]);

  const rulerTicks = useMemo(() => {
    const out: number[] = [];
    for (let t = 0; t <= totalDurationSec + rulerStep; t += rulerStep) out.push(Number(t.toFixed(2)));
    return out;
  }, [totalDurationSec, rulerStep]);

  const jsonSchema = JSON.stringify(
    {
      $schema: 'https://galaxycut.ai/schemas/timeline-v1.json',
      version: '1.2.0',
      fps,
      aspectRatio,
      durationSec: totalDurationSec,
      tracks: LANES.map((t) => ({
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

  // [t43] conversão pixel → segundo com o scrollLeft DO PRÓPRIO container
  // rolável (antes somava parentElement.scrollLeft — com scroll horizontal
  // o clique errava o tempo).
  const timeFromClientX = useCallback(
    (clientX: number): number => {
      if (!laneRef.current) return 0;
      const rect = laneRef.current.getBoundingClientRect();
      const x = clientX - rect.left + laneRef.current.scrollLeft;
      return Math.max(0, x / pxPerSec);
    },
    [pxPerSec]
  );

  // SCRUB CONTÍNUO: pointerdown → seek imediato + captura do movimento até
  // o pointerup (a agulha acompanha o mouse/dedo quadro a quadro, sem saltos).
  const onLanePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!onSeek || e.button !== 0) return;
      setSelectedId(null); // clique na pista = scrub — solta a seleção (o clipe faz stopPropagation)
      dragRef.current = { dragging: true };
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* sem capture, os listeners de janela seguram o drag */ }
      onSeek(timeFromClientX(e.clientX));
      const onMove = (ev: PointerEvent) => {
        if (!dragRef.current?.dragging) return;
        onSeek(timeFromClientX(ev.clientX));
      };
      const onUp = () => {
        dragRef.current = null;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [onSeek, timeFromClientX]
  );

  const playheadLeftPx = currentTime * pxPerSec;

  /* [t46] drag dos ELEMENTOS — definido AQUI (depois do pxPerSec) porque lê
   * a escala viva; corpo = mover, alças = trim, vertical = trocar faixa
   * (com clamp por categoria). stopPropagation: drag de clipe NUNCA vira
   * scrub da pista. */
  const beginClipDrag = useCallback(
    (e: React.PointerEvent, clip: TimelineClipItem, mode: 'move' | 'trimL' | 'trimR') => {
      if (!editable || e.button !== 0) {
        setSelectedId(clip.id); // mesmo sem edição, o clique seleciona (inspeção)
        return;
      }
      e.stopPropagation();
      setSelectedId(clip.id);
      const laneEl = laneRef.current;
      const rect = laneEl?.getBoundingClientRect();
      const grabSec =
        laneEl && rect ? Math.max(0, (e.clientX - rect.left + laneEl.scrollLeft) / pxPerSec) : clip.startSec;
      clipDragRef.current = {
        mode,
        id: clip.id,
        grabOffsetSec: mode === 'move' ? Math.max(0, grabSec - clip.startSec) : 0,
        origStart: clip.startSec,
        origDur: clip.durationSec,
      };
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* window listeners seguram */ }
      const px = pxPerSec;
      const onMove = (ev: PointerEvent) => {
        const d = clipDragRef.current;
        if (!d) return;
        const el = laneRef.current;
        const r = el?.getBoundingClientRect();
        if (!el || !r) return;
        const secAt = (ev.clientX - r.left + el.scrollLeft) / px;
        const cur = clips.find((c) => c.id === d.id);
        if (!cur) return;
        if (d.mode === 'move') {
          const nextStart = snap(secAt - d.grabOffsetSec);
          // troca de faixa vertical com clamp por categoria
          const laneH = 44; // h-11 por faixa (mesma medida do render)
          const hovered = Math.floor((ev.clientY - r.top) / laneH);
          const allowed = allowedTracks(cur);
          const target = allowed.includes(hovered) ? hovered : cur.trackIndex;
          onUpdateClip!({ ...cur, startSec: nextStart, trackIndex: target });
        } else if (d.mode === 'trimL') {
          const maxStart = d.origStart + d.origDur - 0.1;
          const nextStart = Math.min(snap(secAt), maxStart);
          const delta = nextStart - d.origStart;
          onUpdateClip!({ ...cur, startSec: Math.max(0, nextStart), durationSec: Math.max(0.1, d.origDur - delta) });
        } else {
          const dur = Math.max(0.1, snap(secAt) - cur.startSec);
          onUpdateClip!({ ...cur, durationSec: dur });
        }
      };
      const onUp = () => {
        clipDragRef.current = null;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pxPerSec/clips lidos vivos no closure por render
    [editable, onUpdateClip, pxPerSec, clips, allowedTracks, snap]
  );

  return (
    <div ref={rootRef} className="h-full flex flex-col bg-[var(--s0)] overflow-hidden select-none font-sans">
      {/* View Switcher Header */}
      <div className="px-4 py-2 border-b border-[var(--b1)] bg-[var(--s0)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-[var(--t2)]" />
          <span className="text-[13px] font-medium text-[var(--t1)]">Timeline as Code</span>
          <span className="text-xs text-[var(--t2)] font-mono">{aspectRatio} · {fps} FPS</span>
          <span className="text-[11px] text-[var(--t3)] font-mono tabular-nums">
            duração {formatDurationShort(totalDurationSec)}
          </span>
          {selectedClip && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="text-[10px] text-[var(--acc-text)] font-mono truncate max-w-[220px]">
                  · selecionado: {selectedClip.name}
                </span>
              </TooltipTrigger>
              <TooltipContent>{selectedClip.name}</TooltipContent>
            </Tooltip>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* [t46] deletar o selecionado — botão visível (Del/Backspace também) */}
          {selectedClip && onDeleteClip && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteClip(selectedClip.id);
                    setSelectedId(null);
                  }}
                  className="px-2 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/40 text-[var(--err)] text-xs font-medium flex items-center gap-1.5 transition-colors btn-tactile"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Deletar</span>
                </button>
              </TooltipTrigger>
              <TooltipContent>Deletar clipe selecionado (Del)</TooltipContent>
            </Tooltip>
          )}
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
      </div>

      {/* Main Track Workspace */}
      <div className="flex-1 p-4 overflow-y-auto timeline-scroll">
        {activeTab === 'visual' ? (
          <div className="flex flex-col gap-1.5">
            {/* Scrubber & Timecode Ruler */}
            <div className="p-2.5 rounded-xl bg-[var(--s1)] border border-[var(--b1)] flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={onTogglePlay}
                      disabled={!onTogglePlay}
                      className="w-7 h-7 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:opacity-40 text-white flex items-center justify-center transition-colors btn-tactile"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Reproduzir / Pausar (Espaço)</TooltipContent>
                </Tooltip>
                <div className="flex flex-col leading-none">
                  <span className="text-[var(--acc-text)] font-mono text-[12px] font-semibold tabular-nums">
                    {formatTimecodeFull(currentTime)}
                  </span>
                  <span className="text-[var(--t3)] font-mono text-[10px] tabular-nums">
                    / {formatTimecodeFull(totalDurationSec)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[10px] text-[var(--t3)] font-mono mr-1">{zoomLevel.toFixed(1)}x</span>
                <button
                  type="button"
                  onClick={() => setZoomLevel((z) => Math.max(0.3, Number((z - 0.2).toFixed(2))))}
                  className="w-6 h-6 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] text-[var(--t1)] flex items-center justify-center border border-[var(--b1)] btn-tactile"
                >
                  <ZoomOut className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomLevel((z) => Math.min(8, Number((z + 0.2).toFixed(2))))}
                  className="w-6 h-6 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] text-[var(--t1)] flex items-center justify-center border border-[var(--b1)] btn-tactile"
                >
                  <ZoomIn className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Track Stack com régua + playhead — scrub contínuo (t43) */}
            <div className="rounded-xl border border-[var(--b1)] bg-[var(--s0)] overflow-hidden">
              <div
                className="overflow-x-auto timeline-scroll cursor-ew-resize"
                ref={laneRef as any}
                style={{ touchAction: 'none' }}
                onPointerDown={onLanePointerDown}
              >
                <div style={{ width: contentWidth }} className="relative">
                  {/* Régua de tempo (DISCRETA: labels 9px cinza) */}
                  <div className="relative h-6 border-b border-[var(--b1)] bg-[var(--s1)] cursor-pointer">
                    {rulerTicks.map((t) => (
                      <div key={t} style={{ left: t * pxPerSec }} className="absolute top-0 h-full flex flex-col items-start">
                        <div className="w-px h-2 bg-[var(--b2)]" />
                        <span className="text-[9px] text-[var(--t3)] font-mono tabular-nums -translate-x-0 ml-1 leading-none mt-0.5">
                          {formatRulerLabel(t)}
                        </span>
                      </div>
                    ))}
                    {/* sub-ticks */}
                    {rulerTicks.slice(0, -1).map((t) => (
                      <div key={`sub-${t}`} style={{ left: (t + rulerStep / 2) * pxPerSec }} className="absolute bottom-0 w-px h-1.5 bg-[var(--b1)]" />
                    ))}
                    {/* marcador do playhead na régua */}
                    <div style={{ left: playheadLeftPx }} className="absolute top-0 h-full flex items-center pointer-events-none">
                      <div className="w-0 h-0 border-l-[5px] border-r-[5px] border-b-[7px] border-l-transparent border-r-transparent border-b-[var(--gc-blue)] -translate-x-[5px]" />
                    </div>
                  </div>

                  {/* Lanes */}
                  <div className="relative cursor-ew-resize">
                    {LANES.map((track) => {
                      const trackClips = clips.filter((c) => c.trackIndex === track.index);
                      return (
                        <div key={track.index} className="flex items-stretch h-11 border-b border-[var(--b1)] last:border-b-0">
                          {/* faixa de fundo com grid sutil alinhado à régua */}
                          <div className="relative flex-1 bg-[var(--s1)]">
                            {rulerTicks.map((t) => (
                              <div key={`g-${t}`} style={{ left: t * pxPerSec }} className="absolute top-0 h-full w-px bg-[var(--b1)]/60" />
                            ))}
                            {trackClips.length === 0 ? (
                              <span className="text-[10px] text-[var(--t3)] italic select-none pl-2 leading-[2.6rem]">Vazio</span>
                            ) : (
                              trackClips.map((clip) => {
                                const left = clip.startSec * pxPerSec;
                                const width = Math.max(3, clip.durationSec * pxPerSec);
                                const showName = width > 70;
                                const showDuration = width > 34;
                                const isSelected = clip.id === selectedId;
                                return (
                                  <Tooltip key={clip.id}>
                                    <TooltipTrigger asChild>
                                      <div
                                        style={{ left, width, cursor: editable ? (isSelected ? 'grab' : 'pointer') : 'default' }}
                                        onPointerDown={(e) => beginClipDrag(e, clip, 'move')}
                                        className={`absolute top-1 bottom-1 rounded-md px-1.5 flex items-center gap-1 overflow-hidden text-[10px] border transition-shadow ${track.color} ${
                                          isSelected
                                            ? 'ring-2 ring-[var(--gc-blue)] ring-offset-1 ring-offset-[var(--s1)] shadow-[0_0_0_3px_rgba(77,107,254,0.18)] z-[5]'
                                            : 'hover:shadow-[0_0_0_2px_var(--acc-soft)]'
                                        }`}
                                      >
                                        {/* [t46] alças de trim — visíveis no selecionado (máquina intocada: handlers e cursor no MESMO lugar) */}
                                        {isSelected && editable && (
                                          <>
                                            <span
                                              onPointerDown={(e) => beginClipDrag(e, clip, 'trimL')}
                                              className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize bg-[var(--gc-blue)]/70 rounded-l-md"
                                              title="Trimar início"
                                            />
                                            <span
                                              onPointerDown={(e) => beginClipDrag(e, clip, 'trimR')}
                                              className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize bg-[var(--gc-blue)]/70 rounded-r-md"
                                              title="Trimar fim"
                                            />
                                          </>
                                        )}
                                        {showName && (
                                          <span className="truncate font-medium leading-none pointer-events-none">{clip.name}</span>
                                        )}
                                        {/* [t62/C3] o órfão honesto é VISÍVEL na grelha: a mídia
                                            morreu no religamento e o arquivo não voltou — o
                                            clipe mantém a estrutura, o badge conta a verdade.
                                            SEM tooltip nativo aqui (régua F5 do verify-onda2:
                                            só as 2 alças de trim) — a dica vive no TooltipContent
                                            do clipe, onde já instrui o trim. */}
                                        {clip.mediaMissing && (
                                          <span className="inline-flex items-center gap-0.5 px-1 py-px rounded bg-black/10 text-[9px] font-mono leading-none text-[var(--err)] shrink-0 pointer-events-none">
                                            <FileWarning className="w-2.5 h-2.5" />{t('t62.missing')}
                                          </span>
                                        )}
                                        <span className="ml-auto flex items-center gap-1 shrink-0 pointer-events-none">
                                          {clip.speed && clip.speed !== 1 && (
                                            <span className="inline-flex items-center gap-0.5 px-1 py-px rounded bg-black/10 text-[9px] font-mono leading-none">
                                              <Gauge className="w-2.5 h-2.5" />{clip.speed}x
                                            </span>
                                          )}
                                          {clip.zoomPct && clip.zoomPct !== 100 && (
                                            <span className="inline-flex items-center gap-0.5 px-1 py-px rounded bg-black/10 text-[9px] font-mono leading-none">
                                              <Focus className="w-2.5 h-2.5" />{clip.zoomPct}%
                                            </span>
                                          )}
                                          {clip.tsxCode && (
                                            <span className="px-1 py-px rounded bg-black/10 text-[9px] font-mono leading-none">TSX</span>
                                          )}
                                        {showDuration && (
                                          <span className="text-[9px] opacity-70 font-mono tabular-nums leading-none">
                                            {formatDurationShort(clip.durationSec)}
                                          </span>
                                        )}
                                      </span>
                                      </div>
                                    </TooltipTrigger>
                                    <TooltipContent>{`${clip.name} · ${formatDurationShort(clip.durationSec)}${clip.speed ? ` · ${clip.speed}x` : ''}${clip.zoomPct ? ` · zoom ${clip.zoomPct}%` : ''}${clip.notes ? ` · ${clip.notes}` : ''}${clip.mediaMissing ? ` · ${t('t62.missingTip', { name: clip.mediaName ?? clip.name })}` : ''}${editable ? ' · arraste para mover, alças para trimar, Del para deletar' : ''}`}</TooltipContent>
                                  </Tooltip>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* PLAYHEAD — a agulha que atravessa todas as faixas */}
                    <div
                      style={{ left: playheadLeftPx }}
                      className="absolute top-0 bottom-0 w-px bg-[var(--gc-blue)] pointer-events-none z-10"
                    >
                      <div className="absolute -top-0.5 -translate-x-1/2 w-2 h-2 rounded-full bg-[var(--gc-blue)] shadow-[0_0_4px_rgba(77,107,254,0.6)]" />
                      <div className="absolute top-0 bottom-0 w-3 -translate-x-1/2 bg-[var(--gc-blue)]/10" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Track headers (fixos à esquerda, fora do scroll horizontal) */}
              <div className="border-t border-[var(--b1)]">
                {LANES.map((track) => {
                  const trackClips = clips.filter((c) => c.trackIndex === track.index);
                  return (
                    <div key={track.index} className="flex items-center gap-2.5 px-2.5 h-8 border-b border-[var(--b1)] last:border-b-0 bg-[var(--s2)]/60">
                      <span className={`w-1.5 h-1.5 rounded-full ${track.bar} shrink-0`} />
                      <span className="text-[11px] text-[var(--t1)] truncate">{track.name}</span>
                      <span className="ml-auto text-[10px] text-[var(--t3)] font-mono">{trackClips.length}</span>
                    </div>
                  );
                })}
              </div>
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
            <pre className="p-4 bg-[var(--s2)] border border-[var(--b1)] rounded-xl text-[var(--t1)] font-mono text-[11px] overflow-x-auto leading-relaxed h-full timeline-scroll select-text cursor-text">
              {jsonSchema}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

function formatTimecodeFull(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const f = Math.floor((sec % 1) * 30);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
}
