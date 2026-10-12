// GalaxyCut — Editor do gráfico de velocidade (recurso 8 do roadmap).
// Controle da velocidade por gráfico: adicionar, remover e mover pontos de
// controle para criar acelerações e desacelerações personalizadas ao longo do
// vídeo. O gráfico é SVG interativo (arrastar ponto = ajustar velocidade).
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useProject, usePlayback } from "@/lib/editor/store";
import { engine } from "@/lib/editor/playback";
import { Clip } from "@/lib/editor/types";
import {
  SPEED_MAX,
  SPEED_MIN,
  averageSpeed,
  hasActiveGraph,
  makeSpeedGraph,
  speedAt,
} from "@/lib/editor/speedGraph";
import { toast } from "sonner";
import { Gauge, Plus, Trash2, X } from "lucide-react";

const W = 560;
const H = 240;
const PAD = { l: 44, r: 14, t: 14, b: 26 };

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  clip: Clip;
}

export function SpeedGraphDialog({ open, onOpenChange, clip }: Props) {
  const update = (patch: Partial<Clip>, history = true) => {
    useProject.getState().updateClip(clip.id, patch, { history });
    engine.markDirty();
  };

  const graph = useMemo(
    () => clip.speedGraph ?? makeSpeedGraph(clip.speed || 1),
    [clip.speedGraph, clip.speed],
  );
  const enabled = hasActiveGraph(clip);
  const [dragId, setDragId] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // o gráfico guarda a duração ORIGINAL do clipe: mudar a duração com a curva
  // ligada é proibido (a curva define o fluxo da fonte)
  useEffect(() => {
    if (!open) return;
    // fecha pontos duplicados na mesma posição
    if (graph.points.length > 1) {
      const seen = new Set<string>();
      const dup = graph.points.some((p) => {
        const k = p.t.toFixed(3);
        if (seen.has(k)) return true;
        seen.add(k);
        return false;
      });
      if (dup) update({ speedGraph: graph }, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const xOf = (t: number) => PAD.l + t * (W - PAD.l - PAD.r);
  const yOf = (s: number) => {
    // escala logarítmica deixa 0.1..8 legível
    const lo = Math.log10(SPEED_MIN);
    const hi = Math.log10(SPEED_MAX);
    const v = Math.log10(Math.max(SPEED_MIN, Math.min(SPEED_MAX, s)));
    const h = H - PAD.t - PAD.b;
    return PAD.t + (1 - (v - lo) / (hi - lo)) * h;
  };
  const speedOfY = (y: number) => {
    const lo = Math.log10(SPEED_MIN);
    const hi = Math.log10(SPEED_MAX);
    const h = H - PAD.t - PAD.b;
    const v = lo + (1 - (y - PAD.t) / h) * (hi - lo);
    return Math.max(SPEED_MIN, Math.min(SPEED_MAX, Math.pow(10, v)));
  };

  const pts = [...graph.points].sort((a, b) => a.t - b.t);

  const pathD = useMemo(() => {
    if (!pts.length) return "";
    let d = `M ${xOf(0)} ${yOf(pts[0].speed)}`;
    if (pts[0].t > 0) d = `M ${xOf(0)} ${yOf(pts[0].speed)} L ${xOf(pts[0].t)} ${yOf(pts[0].speed)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      d += ` L ${xOf(pts[i + 1].t)} ${yOf(pts[i + 1].speed)}`;
    }
    if (pts[pts.length - 1].t < 1) d += ` L ${xOf(1)} ${yOf(pts[pts.length - 1].speed)}`;
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph.points]);

  function clientToSvg(e: PointerEvent | React.PointerEvent): { x: number; y: number } {
    const svg = svgRef.current!;
    const rect = svg.getBoundingClientRect();
    const px = ((e as PointerEvent).clientX - rect.left) * (W / rect.width);
    const py = ((e as PointerEvent).clientY - rect.top) * (H / rect.height);
    return { x: px, y: py };
  }

  function startDrag(id: string) {
    setDragId(id);
    useProject.getState().pushHistory();
  }

  useEffect(() => {
    if (!dragId) return;
    const move = (e: PointerEvent) => {
      const { x, y } = clientToSvg(e);
      const t = Math.max(0, Math.min(1, (x - PAD.l) / (W - PAD.l - PAD.r)));
      const s = speedOfY(y);
      const next = {
        ...graph,
        points: graph.points.map((p) => (p.id === dragId ? { ...p, t, speed: s } : p)),
      };
      update({ speedGraph: next }, false);
    };
    const up = () => setDragId(null);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragId, graph]);

  function addPoint(e: React.MouseEvent<SVGSVGElement>) {
    const svg = svgRef.current!;
    const rect = svg.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (W / rect.width);
    const y = (e.clientY - rect.top) * (H / rect.height);
    const t = Math.max(0, Math.min(1, (x - PAD.l) / (W - PAD.l - PAD.r)));
    if (x < PAD.l - 6 || x > W - PAD.r + 6) return;
    const s = speedOfY(y);
    useProject.getState().pushHistory();
    const next = {
      ...graph,
      points: [...graph.points, { id: crypto.randomUUID(), t, speed: s }],
    };
    update({ speedGraph: next, ...(enabled ? {} : { speedGraph: { ...next, enabled: true } }) });
  }

  function removePoint(id: string) {
    if (graph.points.length <= 1) {
      toast.info("O gráfico precisa de pelo menos um ponto");
      return;
    }
    useProject.getState().pushHistory();
    const points = graph.points.filter((p) => p.id !== id);
    update({ speedGraph: { ...graph, points: points.length ? points : [{ id: crypto.randomUUID(), t: 0, speed: clip.speed || 1 }] } });
  }

  function toggleEnabled(v: boolean) {
    useProject.getState().pushHistory();
    update({ speedGraph: { ...graph, enabled: v } });
    toast.success(v ? "Curva de velocidade ativada" : "Curva desativada — velocidade fixa");
  }

  const avg = averageSpeed({ ...clip, speedGraph: enabled ? graph : undefined });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[640px] border-[#2a3546] bg-[#0d1119] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Gauge className="h-4 w-4 text-[var(--gc-accent)]" /> Curva de velocidade
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Clique no gráfico para adicionar um ponto, arraste para ajustar e clique no X para remover.
            Acesse acelerações e desacelerações personalizadas ao longo do clipe.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Switch checked={enabled} onCheckedChange={toggleEnabled} id="sg-on" />
            <Label htmlFor="sg-on" className="text-xs text-zinc-300">
              {enabled ? "Curva ativa" : "Velocidade fixa"}
            </Label>
          </div>
          <span className="text-[10px] text-zinc-500">
            velocidade média: <b className="text-zinc-300">{avg.toFixed(2)}×</b>
          </span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-[#2a3546] bg-[#0a0e15]">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="h-[240px] w-full min-w-[420px] touch-none select-none"
            onClick={addPoint}
          >
            {/* grade */}
            {[0.25, 0.5, 1, 2, 4].map((s) => (
              <g key={s}>
                <line x1={PAD.l} x2={W - PAD.r} y1={yOf(s)} y2={yOf(s)} stroke="#1c2534" strokeWidth={1} />
                <text x={PAD.l - 6} y={yOf(s) + 3} textAnchor="end" fontSize={9} fill="#5b6675">
                  {s}×
                </text>
              </g>
            ))}
            <line x1={PAD.l} x2={PAD.l} y1={PAD.t} y2={H - PAD.b} stroke="#2a3546" />
            <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="#2a3546" />
            <text x={W - PAD.r} y={H - 8} textAnchor="end" fontSize={9} fill="#5b6675">
              tempo do clipe →
            </text>

            {/* curva */}
            <path d={pathD} fill="none" stroke="var(--gc-accent)" strokeWidth={2.5} strokeLinejoin="round" opacity={enabled ? 1 : 0.35} />

            {/* playhead live (posição relativa no clipe) */}
            <Playhead clip={clip} xOf={xOf} yOf={yOf} enabled={enabled} />

            {/* pontos */}
            {pts.map((p) => (
              <g key={p.id} transform={`translate(${xOf(p.t)}, ${yOf(p.speed)})`}>
                <circle
                  r={11}
                  fill="transparent"
                  className="cursor-grab"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    startDrag(p.id);
                  }}
                />
                <circle r={6} fill={enabled ? "var(--gc-accent)" : "#475569"} stroke="#0a0e15" strokeWidth={2} className={enabled ? "cursor-grab" : "cursor-not-allowed"} onPointerDown={(e) => { e.stopPropagation(); if (enabled) startDrag(p.id); }} />
                <g
                  className="cursor-pointer"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    removePoint(p.id);
                  }}
                >
                  <rect x={8} y={-20} width={14} height={14} rx={3} fill="#1c2534" opacity={0.9} />
                  <X x={11} y={-17} width={8} height={8} stroke="#94a3b8" strokeWidth={2} />
                </g>
              </g>
            ))}
          </svg>
        </div>

        <div className="flex items-center justify-between">
          <p className="text-[10px] leading-relaxed text-zinc-600">
            Dica: arraste um ponto para o topo (4×) no meio do clipe e mantenha 0.25× nas pontas
            para um efeito "bala" — a fonte avança rápido só no trecho da aceleração.
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="border-[#2a3546] text-xs text-zinc-300"
              onClick={() => {
                useProject.getState().pushHistory();
                update({ speedGraph: undefined });
                toast.success("Gráfico de velocidade removido");
                onOpenChange(false);
              }}
            >
              <Trash2 className="mr-1 h-3 w-3" /> Remover curva
            </Button>
            <Button
              size="sm"
              className="bg-[var(--gc-accent)] text-xs text-white"
              onClick={() => {
                if (!enabled) toggleEnabled(true);
                else toast.success("Curva salva");
                onOpenChange(false);
              }}
            >
              <Plus className="mr-1 h-3 w-3" /> {enabled ? "Concluir" : "Ativar e usar"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** linha vertical mostrando onde o playhead está dentro do clipe */
function Playhead({ clip, xOf, yOf, enabled }: { clip: Clip; xOf: (t: number) => number; yOf: (s: number) => number; enabled: boolean }) {
  const [now, setNow] = useState(() => usePlayback.getState().playhead);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      setNow(usePlayback.getState().playhead);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const rel = (now - clip.start) / Math.max(0.001, clip.duration);
  if (rel < -0.02 || rel > 1.02 || !enabled) return null;
  const s = speedAt(clip, Math.max(0, Math.min(clip.duration, now - clip.start)));
  return (
    <g>
      <line x1={xOf(Math.max(0, Math.min(1, rel)))} x2={xOf(Math.max(0, Math.min(1, rel)))} y1={PAD.t} y2={H - PAD.b} stroke="#FACC15" strokeWidth={1} strokeDasharray="3 3" opacity={0.7} />
      <circle cx={xOf(Math.max(0, Math.min(1, rel)))} cy={yOf(s)} r={3.5} fill="#FACC15" />
    </g>
  );
}
