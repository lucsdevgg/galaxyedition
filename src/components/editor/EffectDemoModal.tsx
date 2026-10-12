// GalaxyCut — Efeitos com demonstração (recurso 5 do roadmap).
// Antes de aplicar, mostra uma DEMONSTRAÇÃO REAL do efeito: usa a MESMA
// pipeline de renderização do editor (drawFrame) sobre uma imagem de teste,
// animada — o que a pessoa vê na demo é exatamente o que vai no vídeo.
"use client";

import { useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Eye, Plus } from "lucide-react";
import { Clip, EffectMeta, ProjectMeta, Track, makeClip, uid } from "@/lib/editor/types";
import { drawFrame } from "@/lib/editor/render";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  meta: EffectMeta | null;
  onApply: () => void;
}

/** Gera uma imagem de teste colorida (círculos, gradientes e texto). */
function makeDemoImage(): HTMLImageElement {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 360;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 640, 360);
  g.addColorStop(0, "#0ea5e9");
  g.addColorStop(0.5, "#8b5cf6");
  g.addColorStop(1, "#f97316");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 640, 360);
  ctx.fillStyle = "#FACC15";
  ctx.beginPath();
  ctx.arc(150, 110, 70, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#22C55E";
  ctx.beginPath();
  ctx.arc(470, 240, 90, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0B1220";
  ctx.font = "bold 56px Impact, Arial Black, sans-serif";
  ctx.fillText("DEMO", 232, 200);
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 6;
  ctx.strokeRect(24, 24, 592, 312);
  const img = new Image();
  img.src = c.toDataURL("image/png");
  return img;
}

export function EffectDemoModal({ open, onOpenChange, meta, onApply }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const rafRef = useRef(0);

  useEffect(() => {
    if (!open || !meta) return;
    if (!imgRef.current || !imgRef.current.complete) imgRef.current = makeDemoImage();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;

    const project: ProjectMeta = { name: "demo", width: 640, height: 360, fps: 30 };
    const tracks: Track[] = [{ id: "V1", kind: "video", name: "demo", muted: false, hidden: false }];
    const demoClip: Clip = makeClip({
      id: "demo-clip",
      kind: "image",
      mediaId: "demo-media",
      trackId: "V1",
      start: 0,
      duration: 4,
      inPoint: 0,
      outPoint: 4,
      effects: [
        { id: uid(), type: meta.type, enabled: true, intensity: meta.defaultIntensity, speed: 1 },
      ],
    });

    let t0 = performance.now();
    const loop = (now: number) => {
      const t = ((now - t0) / 1000) % 4;
      drawFrame(ctx, project, tracks, [demoClip], t, {
        getElement: () => (imgRef.current?.complete ? imgRef.current : undefined),
      });
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [open, meta]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[520px] border-[#2a3546] bg-[#0d1119] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Eye className="h-4 w-4 text-[var(--gc-accent)]" /> Demonstração — {meta?.name}
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            {meta?.description}. Visualize o resultado antes de aplicar — essa demo usa o mesmo
            motor de renderização do editor.
          </DialogDescription>
        </DialogHeader>

        <canvas ref={canvasRef} width={640} height={360} className="w-full rounded-lg border border-[#2a3546] bg-black" />

        <div className="flex items-center justify-between">
          <span className="text-[10px] text-zinc-600">
            intensidade padrão: {meta?.defaultIntensity ?? 1}× — ajustável depois no inspetor
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="border-[#2a3546] text-xs text-zinc-300" onClick={() => onOpenChange(false)}>
              Fechar
            </Button>
            <Button
              size="sm"
              className="bg-[var(--gc-accent)] text-xs text-white"
              onClick={() => {
                onApply();
                onOpenChange(false);
              }}
            >
              <Plus className="mr-1 h-3 w-3" /> Aplicar no clipe
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
