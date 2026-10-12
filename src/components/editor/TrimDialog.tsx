// GalaxyCut — Corte de mídia (recurso 1 do roadmap).
// Corta trechos de vídeos/áudios DIRETO na área de mídia, ANTES de adicionar
// à timeline: a mídia guarda o trecho escolhido e qualquer clipe criado a
// partir dela já nasce cortado (addClipFromMedia/dropMediaAt respeitam o trim).
"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Scissors, Plus, RotateCcw, Play, Pause } from "lucide-react";
import { useProject } from "@/lib/editor/store";
import { registry } from "@/lib/editor/media";
import { engine } from "@/lib/editor/playback";
import { fmtTime, MediaMeta } from "@/lib/editor/types";
import { toast } from "sonner";

interface Props {
  media: MediaMeta | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

export function TrimDialog({ media, open, onOpenChange }: Props) {
  const updateMedia = useProject((s) => s.updateMedia);
  const addClipFromMedia = useProject((s) => s.addClipFromMedia);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [range, setRange] = useState<[number, number]>([0, 1]);

  const duration = media?.duration ?? 0;
  const trimS = media?.trimStart ?? 0;
  const trimE = media?.trimEnd ?? duration;

  useEffect(() => {
    if (open && media) {
      setRange([media.trimStart ?? 0, media.trimEnd ?? media.duration]);
      setCur(media.trimStart ?? 0);
      setPlaying(false);
    }
  }, [open, media]);

  // reproduce só dentro do corte (loop do trecho escolhido)
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !playing) return;
    const tick = () => {
      if (el.currentTime < range[0] - 0.05 || el.currentTime > range[1]) {
        try {
          el.currentTime = range[0];
        } catch {
          /* noop */
        }
      }
      setCur(el.currentTime);
      raf = requestAnimationFrame(tick);
    };
    let raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, range]);

  if (!media) return null;
  const isVideo = media.kind === "video";
  const url = registry.getUrl(media.id);
  const trimmedDur = Math.max(0.1, range[1] - range[0]);

  function seekTo(t: number) {
    const el = videoRef.current;
    if (!el) return;
    try {
      el.currentTime = t;
    } catch {
      /* noop */
    }
    setCur(t);
  }

  async function addToTimeline() {
    // aplica o corte e já joga na timeline (no fim da faixa certa)
    updateMedia(media!.id, { trimStart: range[0], trimEnd: range[1] });
    const clip = addClipFromMedia(media!.id);
    if (clip) {
      toast.success(`Trecho de ${fmtTime(trimmedDur)} adicionado à timeline`);
      engine.markDirty();
      onOpenChange(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[560px] border-[#2a3546] bg-[#0d1119] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Scissors className="h-4 w-4 text-[var(--gc-accent)]" /> Cortar mídia — {media.name}
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Escolha o trecho antes de adicionar à timeline. O corte fica salvo na mídia: novos
            clipes já nascem com esse pedaço.
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-hidden rounded-lg border border-[#2a3546] bg-black">
          {isVideo && url ? (
            <video
              ref={videoRef}
              src={url}
              className="max-h-[240px] w-full object-contain"
              onLoadedMetadata={(e) => seekTo(range[0])}
              loop
            />
          ) : (
            <div className="flex h-[120px] items-center justify-center text-3xl">
              {media.kind === "audio" ? "🎵" : "🖼️"}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          <Button
            size="icon"
            variant="outline"
            className="h-8 w-8 border-[#2a3546]"
            onClick={() => {
              const el = videoRef.current;
              if (!el) return;
              if (el.paused) {
                seekTo(range[0]);
                void el.play();
                setPlaying(true);
              } else {
                el.pause();
                setPlaying(false);
              }
            }}
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </Button>
          <span className="font-mono text-[10px] text-zinc-500">
            {fmtTime(Math.max(0, cur - range[0]))} / {fmtTime(trimmedDur)}
          </span>
          <span className="ml-auto text-[10px] text-zinc-600">
            fonte: {fmtTime(range[0])} → {fmtTime(range[1])}
          </span>
        </div>

        {/* faixa dupla: início e fim do corte */}
        <div className="space-y-3 rounded-lg border border-[#2a3546] bg-[#0a0e15] p-3">
          <div>
            <div className="mb-1 flex justify-between text-[10px] text-zinc-500">
              <span>INÍCIO do corte</span>
              <span className="font-mono text-[var(--gc-accent)]">{fmtTime(range[0])}</span>
            </div>
            <Slider
              value={[range[0]]}
              min={0}
              max={Math.max(0.1, duration - 0.2)}
              step={0.05}
              onValueChange={([v]) => {
                const s = Math.min(v, range[1] - 0.2);
                setRange([s, range[1]]);
                seekTo(s);
              }}
            />
          </div>
          <div>
            <div className="mb-1 flex justify-between text-[10px] text-zinc-500">
              <span>FIM do corte</span>
              <span className="font-mono text-[var(--gc-accent)]">{fmtTime(range[1])}</span>
            </div>
            <Slider
              value={[range[1]]}
              min={0.2}
              max={Math.max(0.2, duration)}
              step={0.05}
              onValueChange={([v]) => {
                const e = Math.max(v, range[0] + 0.2);
                setRange([range[0], e]);
                seekTo(Math.max(range[0], e - 0.3));
              }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between">
          <Button
            variant="ghost"
            size="sm"
            className="text-xs text-zinc-400"
            onClick={() => setRange([0, duration])}
          >
            <RotateCcw className="mr-1 h-3 w-3" /> Limpar corte
          </Button>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="border-[#2a3546] text-xs text-zinc-300"
              onClick={() => {
                updateMedia(media.id, { trimStart: range[0], trimEnd: range[1] });
                toast.success("Corte salvo na mídia");
                onOpenChange(false);
              }}
            >
              Salvar corte
            </Button>
            <Button size="sm" className="bg-[var(--gc-accent)] text-xs text-white" onClick={() => void addToTimeline()}>
              <Plus className="mr-1 h-3 w-3" /> Adicionar à timeline
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
