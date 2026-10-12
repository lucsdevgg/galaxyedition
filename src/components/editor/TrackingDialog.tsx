// GalaxyCut — Rastreamento de elementos na tela (recurso 3 do roadmap).
// Seleciona o objeto/região a seguir no preview do vídeo, roda o rastreio
// quadro a quadro e anexa o caminho ao elemento selecionado (texto, legenda,
// imagem, sticker, vídeo...) — que passa a acompanhar o movimento.
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Crosshair, Loader2, Unlink } from "lucide-react";
import { useProject } from "@/lib/editor/store";
import { registry } from "@/lib/editor/media";
import { engine } from "@/lib/editor/playback";
import { Clip } from "@/lib/editor/types";
import { TrackProgress, TrackPath, trackRegion, remapPathToClip } from "@/lib/editor/tracker";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** o ELEMENTO que vai seguir o objeto (texto/imagem/vídeo) */
  clip: Clip;
}

const MINI_W = 380;

export function TrackingDialog({ open, onOpenChange, clip }: Props) {
  const clips = useProject((s) => s.clips);
  const media = useProject((s) => s.media);
  const update = useProject((s) => s.updateClip);
  const videoRef = useRef<HTMLVideoElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [running, setRunning] = useState(false);
  const [prog, setProg] = useState<TrackProgress>({ pct: 0, phase: "preparando" });
  const abortRef = useRef<{ aborted: boolean }>({ aborted: false });

  // vídeo de fundo: clipe de vídeo com maior sobreposição de tempo com o elemento
  const videoClip = useMemo(() => {
    const vids = clips.filter(
      (c) => c.kind === "video" && c.mediaId && c.id !== clip.id &&
        c.start < clip.start + clip.duration && c.start + c.duration > clip.start,
    );
    return vids.sort((a, b) => {
      const oa = Math.min(a.start + a.duration, clip.start + clip.duration) - Math.max(a.start, clip.start);
      const ob = Math.min(b.start + b.duration, clip.start + clip.duration) - Math.max(b.start, clip.start);
      return ob - oa;
    })[0];
  }, [clips, clip]);

  const vMeta = media.find((m) => m.id === videoClip?.mediaId);
  const url = vMeta ? registry.getUrl(vMeta.id) : undefined;
  const [box, setBox] = useState({ x: 0.35, y: 0.35, w: 0.3, h: 0.3 }); // normalizado

  useEffect(() => {
    if (open) {
      setRunning(false);
      setProg({ pct: 0, phase: "preparando" });
      // mostra o vídeo no meio do elemento
      void videoRef.current?.load?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function startTracking() {
    if (!videoClip || !vMeta) return;
    setRunning(true);
    abortRef.current = { aborted: false };
    // janela de rastreio: o trecho da MÍDIA que toca durante o elemento
    const speed = videoClip.speed || 1;
    const from = Math.max(0, videoClip.inPoint + (clip.start - videoClip.start) * speed);
    const to = Math.min(vMeta.duration, videoClip.inPoint + (clip.start + clip.duration - videoClip.start) * speed);
    void trackRegion({
      blobUrl: url!,
      mediaDuration: vMeta.duration,
      from,
      to,
      origin: box,
      signal: abortRef.current,
      onProgress: setProg,
    })
      .then((path: TrackPath) => {
        const remapped = remapPathToClip(path, videoClip, clip);
        update(clip.id, { followPath: remapped }, { history: true });
        engine.markDirty();
        toast.success("Rastreio concluído — o elemento segue o objeto agora");
        setRunning(false);
        onOpenChange(false);
      })
      .catch((err) => {
        setRunning(false);
        if (String(err?.message).includes("cancel")) toast.info("Rastreio cancelado");
        else toast.error(`Falha no rastreio: ${String(err?.message ?? err)}`);
      });
  }

  function removeTracking() {
    update(clip.id, { followPath: undefined }, { history: true });
    engine.markDirty();
    toast.success("Rastreio removido do elemento");
    onOpenChange(false);
  }

  // arraste da caixa de seleção (toque e mouse)
  function boxPointerDown(e: React.PointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    const el = boxRef.current!;
    const parent = el.parentElement!;
    const rect = parent.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const base = { ...box };
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / rect.width;
      const dy = (ev.clientY - startY) / rect.height;
      setBox({
        ...base,
        x: Math.max(0, Math.min(1 - base.w, base.x + dx)),
        y: Math.max(0, Math.min(1 - base.h, base.y + dy)),
      });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function cornerPointerDown(e: React.PointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    const parent = boxRef.current!.parentElement!;
    const rect = parent.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const base = { ...box };
    const move = (ev: PointerEvent) => {
      const dw = (ev.clientX - startX) / rect.width;
      const dh = (ev.clientY - startY) / rect.height;
      setBox({
        ...base,
        w: Math.max(0.08, Math.min(1 - base.x, base.w + dw)),
        h: Math.max(0.08, Math.min(1 - base.y, base.h + dh)),
      });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[460px] border-[#2a3546] bg-[#0d1119] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Crosshair className="h-4 w-4 text-[var(--gc-accent)]" /> Rastrear elemento na tela
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Arraste a caixa amarela sobre o objeto que o elemento deve seguir
            {clip.followPath ? " — este elemento JÁ segue um rastreio." : "."}
          </DialogDescription>
        </DialogHeader>

        <div className="relative overflow-hidden rounded-lg border border-[#2a3546] bg-black">
          {url ? (
            <video ref={videoRef} src={url} muted playsInline className="block w-full" />
          ) : (
            <div className="flex h-[180px] items-center justify-center text-xs text-zinc-500">
              Nenhum clipe de vídeo sob este elemento para rastrear
            </div>
          )}
          {url && (
            <div
              ref={boxRef}
              className="absolute cursor-move border-2 border-[#FACC15] bg-[#FACC151A] touch-none"
              style={{
                left: `${box.x * 100}%`,
                top: `${box.y * 100}%`,
                width: `${box.w * 100}%`,
                height: `${box.h * 100}%`,
              }}
              onPointerDown={boxPointerDown}
            >
              <span className="absolute -top-4 left-0 rounded bg-[#FACC15] px-1 text-[9px] font-semibold text-black">
                objeto a seguir
              </span>
              <span
                className="absolute -bottom-1.5 -right-1.5 h-4 w-4 cursor-nwse-resize rounded-sm border-2 border-[#0d1119] bg-[#FACC15]"
                onPointerDown={cornerPointerDown}
              />
            </div>
          )}
        </div>

        {running && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="flex items-center gap-1.5">
                <Loader2 className="h-3 w-3 animate-spin" /> {prog.phase}…
              </span>
              <span>{Math.round(prog.pct * 100)}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[#1c2534]">
              <div className="h-full rounded-full bg-[var(--gc-accent)] transition-all" style={{ width: `${prog.pct * 100}%` }} />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          {clip.followPath ? (
            <Button variant="outline" size="sm" className="border-[#2a3546] text-xs text-zinc-300" onClick={removeTracking} disabled={running}>
              <Unlink className="mr-1 h-3 w-3" /> Remover rastreio
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            {running && (
              <Button variant="ghost" size="sm" className="text-xs text-zinc-400" onClick={() => (abortRef.current.aborted = true)}>
                Cancelar
              </Button>
            )}
            <Button
              size="sm"
              className="bg-[var(--gc-accent)] text-xs text-white"
              disabled={running || !url}
              onClick={startTracking}
            >
              {clip.followPath ? "Refazer rastreio" : "Rastrear objeto"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
