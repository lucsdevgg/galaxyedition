// GalaxyCut — Efeitos de voz (recurso 7 do roadmap).
// Modifica vozes gravadas com efeitos: voz grave, aguda, robótica, rádio e
// outras variações. O processamento é 100% local (OfflineAudioContext) e
// devolve um clipe de áudio novo na timeline — o original fica intacto.
"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AudioWaveform, Loader2, Play } from "lucide-react";
import { useProject } from "@/lib/editor/store";
import { registry } from "@/lib/editor/media";
import { engine } from "@/lib/editor/playback";
import { Clip, clipEnd, makeClip } from "@/lib/editor/types";
import { VOICE_EFFECTS, VoiceEffectId, applyVoiceEffect } from "@/lib/editor/voiceEffects";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** clipe de origem: vídeo com som ou áudio */
  clip: Clip;
}

export function VoiceEffectsDialog({ open, onOpenChange, clip }: Props) {
  const media = useProject((s) => s.media);
  const tracks = useProject((s) => s.tracks);
  const addClip = useProject((s) => s.addClip);
  const [busyId, setBusyId] = useState<VoiceEffectId | null>(null);
  const [previewId, setPreviewId] = useState<VoiceEffectId | null>(null);
  const [previewAudio, setPreviewAudio] = useState<HTMLAudioElement | null>(null);

  const meta = media.find((m) => m.id === clip.mediaId);
  const blob = meta ? registry.getBlob(meta.id) : undefined;

  async function decodeOf(blob: Blob): Promise<AudioBuffer> {
    const arr = await blob.arrayBuffer();
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const tmp = new AC();
    const buf = await tmp.decodeAudioData(arr);
    void tmp.close();
    return buf;
  }

  async function apply(id: VoiceEffectId, alsoPreview: boolean) {
    if (!blob) return;
    setBusyId(id);
    try {
      const buf = await decodeOf(blob);
      // recorta pro trecho do clipe (inPoint..outPoint) antes do efeito
      const s = Math.max(0, clip.inPoint);
      const e = Math.min(buf.duration, clip.outPoint > clip.inPoint ? clip.outPoint : buf.duration);
      let src = buf;
      if (s > 0.01 || e < buf.duration - 0.01) {
        const len = Math.max(1, Math.floor((e - s) * buf.sampleRate));
        const cut = new AudioBuffer({ numberOfChannels: buf.numberOfChannels, length: len, sampleRate: buf.sampleRate });
        for (let ch = 0; ch < buf.numberOfChannels; ch++) {
          cut.getChannelData(ch).set(buf.getChannelData(ch).subarray(Math.floor(s * buf.sampleRate), Math.floor(s * buf.sampleRate) + len));
        }
        src = cut;
      }
      const { wavBlob, buffer: renderedBuf, duration } = await applyVoiceEffect(id, src);
      if (alsoPreview) {
        // só toca
        const u = URL.createObjectURL(wavBlob);
        previewAudio?.pause();
        const a = new Audio(u);
        void a.play();
        setPreviewAudio(a);
        setPreviewId(id);
        setTimeout(() => URL.revokeObjectURL(u), (duration + 1) * 1000);
        setBusyId(null);
        return;
      }
      // cria a mídia de áudio nova + clipe na faixa de áudio livre
      const newId = crypto.randomUUID();
      registry.put(newId, wavBlob);
      const project = useProject.getState();
      project.addMedia({
        id: newId,
        name: `${meta?.name ?? "voz"} · ${VOICE_EFFECTS.find((v) => v.id === id)?.name ?? id}`,
        kind: "audio",
        duration,
        width: 0,
        height: 0,
        source: "local",
      });
      void (async () => {
        // picos pra waveform (mesma convenção do editor)
        const { peaksFromBuffer } = await import("@/lib/editor/wav");
        try {
          const peaks = await peaksFromBuffer(renderedBuf);
          useProject.getState().updateMedia(newId, { peaks });
        } catch {
          /* sem picos */
        }
      })();
      const trackId = tracks.find((t) => t.kind === "audio")?.id ?? "A2";
      const trackClips = project.clips.filter((c) => c.trackId === trackId);
      const start = trackClips.reduce((acc, c) => Math.max(acc, clipEnd(c)), 0);
      const newClip = makeClip({ kind: "audio", mediaId: newId, trackId, start, duration, inPoint: 0, outPoint: duration });
      addClip(newClip);
      engine.markDirty();
      toast.success(`Efeito "${VOICE_EFFECTS.find((v) => v.id === id)?.name}" aplicado — clipe criado na timeline`);
      onOpenChange(false);
    } catch (err) {
      toast.error(`Não consegui processar o áudio: ${String((err as Error)?.message ?? err)}`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[520px] border-[#2a3546] bg-[#0d1119] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <AudioWaveform className="h-4 w-4 text-[var(--gc-accent)]" /> Efeitos de voz
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Modifica a voz do clipe selecionado. Toque no ▶ para ouvir uma amostra e no nome
            para aplicar — o áudio original continua salvo na mídia.
          </DialogDescription>
        </DialogHeader>

        <div className="grid max-h-[320px] grid-cols-2 gap-2 overflow-y-auto pr-1">
          {VOICE_EFFECTS.map((v) => (
            <div
              key={v.id}
              className={`group rounded-lg border p-2.5 transition-colors ${
                previewId === v.id ? "border-[var(--gc-accent)] bg-[var(--gc-accent)]/10" : "border-[#2a3546] bg-[#0a0e15] hover:border-[#3a4657]"
              }`}
            >
              <button
                type="button"
                className="flex w-full items-center gap-2 text-left"
                disabled={!blob || busyId !== null}
                onClick={() => void apply(v.id, false)}
              >
                <span className="text-lg">{v.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-zinc-200">{v.name}</span>
                  <span className="block truncate text-[10px] text-zinc-500">{v.description}</span>
                </span>
                {busyId === v.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--gc-accent)]" />
                ) : (
                  <Play
                    className="h-3.5 w-3.5 shrink-0 cursor-pointer text-zinc-500 hover:text-[var(--gc-accent)]"
                    onClick={(e) => {
                      e.stopPropagation();
                      void apply(v.id, true);
                    }}
                  />
                )}
              </button>
            </div>
          ))}
        </div>

        {!blob && (
          <p className="text-center text-[11px] text-amber-400">
            O arquivo deste clipe não está carregado — recarregue a mídia na área de mídia.
          </p>
        )}

        <div className="flex justify-end">
          <Button variant="outline" size="sm" className="border-[#2a3546] text-xs text-zinc-300" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
