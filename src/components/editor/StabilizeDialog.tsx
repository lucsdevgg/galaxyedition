// GalaxyCut — Estabilizador de vídeo (recurso 2 do roadmap).
// Analisa o clipe de vídeo, estima o tremor da câmera e anexa a correção ao
// clipe: na reprodução e no export o quadro recebe o contra-movimento que
// reduz tremores e movimentos indesejados.
"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Loader2, MoveVertical, Unlink } from "lucide-react";
import { useProject } from "@/lib/editor/store";
import { registry } from "@/lib/editor/media";
import { engine } from "@/lib/editor/playback";
import { Clip } from "@/lib/editor/types";
import { StabilizationData, analyzeStabilization } from "@/lib/editor/stabilizer";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** o clipe de VÍDEO que vai ser estabilizado */
  clip: Clip;
}

export function StabilizeDialog({ open, onOpenChange, clip }: Props) {
  const media = useProject((s) => s.media);
  const update = useProject((s) => s.updateClip);
  const [running, setRunning] = useState(false);
  const [pct, setPct] = useState(0);
  const [phase, setPhase] = useState("preparando");
  const [strength, setStrength] = useState(0.85);
  const abortRef = useRef<{ aborted: boolean }>({ aborted: false });

  const meta = media.find((m) => m.id === clip.mediaId);
  const url = meta ? registry.getUrl(meta.id) : undefined;

  useEffect(() => {
    if (open) {
      setRunning(false);
      setPct(0);
      setPhase("preparando");
      if (clip.stabilization) setStrength(clip.stabilization.strength);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function run() {
    if (!meta || !url) return;
    setRunning(true);
    abortRef.current = { aborted: false };
    void analyzeStabilization({
      blobUrl: url,
      mediaDuration: meta.duration,
      strength,
      from: clip.inPoint,
      to: clip.outPoint,
      signal: abortRef.current,
      onProgress: (p, ph) => {
        setPct(p);
        setPhase(ph);
      },
    })
      .then((data: StabilizationData) => {
        data.mediaId = meta.id;
        update(clip.id, { stabilization: data }, { history: true });
        engine.markDirty();
        toast.success("Vídeo estabilizado — tremor reduzido na reprodução e no export");
        setRunning(false);
        onOpenChange(false);
      })
      .catch((err) => {
        setRunning(false);
        if (String(err?.message).includes("cancel")) toast.info("Análise cancelada");
        else toast.error(`Falha na estabilização: ${String(err?.message ?? err)}`);
      });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[420px] border-[#2a3546] bg-[#0d1119] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <MoveVertical className="h-4 w-4 text-[var(--gc-accent)]" /> Estabilizar vídeo
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Reduz tremores e movimentos indesejados da câmera. A análise roda no próprio
            aparelho e a correção vale para o preview e para o vídeo final.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 rounded-lg border border-[#2a3546] bg-[#0a0e15] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-zinc-400">Força da estabilização</span>
            <span className="font-mono text-[11px] text-[var(--gc-accent)]">{Math.round(strength * 100)}%</span>
          </div>
          <Slider
            value={[strength]}
            min={0.2}
            max={1}
            step={0.05}
            disabled={running}
            onValueChange={([v]) => setStrength(v)}
          />
          <p className="text-[10px] leading-relaxed text-zinc-600">
            Força alta = mais suave, mas pode "flutuar" em movimentos intencionais (pans).
            O app aplica um leve zoom interno para esconder as bordas durante a correção.
          </p>
        </div>

        {running && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="flex items-center gap-1.5">
                <Loader2 className="h-3 w-3 animate-spin" /> {phase}…
              </span>
              <span>{Math.round(pct * 100)}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[#1c2534]">
              <div className="h-full rounded-full bg-[var(--gc-accent)] transition-all" style={{ width: `${pct * 100}%` }} />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          {clip.stabilization ? (
            <Button
              variant="outline"
              size="sm"
              className="border-[#2a3546] text-xs text-zinc-300"
              disabled={running}
              onClick={() => {
                update(clip.id, { stabilization: undefined }, { history: true });
                engine.markDirty();
                toast.success("Estabilização removida do clipe");
                onOpenChange(false);
              }}
            >
              <Unlink className="mr-1 h-3 w-3" /> Remover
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
            <Button size="sm" className="bg-[var(--gc-accent)] text-xs text-white" disabled={running || !url} onClick={run}>
              {clip.stabilization ? "Reanalisar" : "Estabilizar"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
