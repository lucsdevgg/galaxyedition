// GalaxyCut — Exibição de modelos de IA (recursos 6 e 11 do roadmap).
// Mostra os modelos disponíveis no editor: funções, idiomas, tamanho,
// requisitos e INDICA quais recursos cada modelo pode executar (capacidades —
// inclusive as além da transcrição: stems, ruído, TTS, fundo, tradução).
"use client";

import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Brain, CheckCircle2, Cpu, Globe2, HardDrive, MemoryStick, WifiOff } from "lucide-react";
import {
  AI_MODELS,
  AiCapability,
  CAPABILITY_META,
  extraTasksOf,
  fmtSize,
  modelsWithCapability,
} from "@/lib/editor/aiModels";
import { installedAiModelIds } from "@/lib/editor/packages";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

export function AIModelsDialog({ open, onOpenChange }: Props) {
  const [cap, setCap] = useState<AiCapability | "todos">("todos");
  const enabledIds = useMemo(() => installedAiModelIds(), [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const caps = Object.keys(CAPABILITY_META) as AiCapability[];
  const list = cap === "todos" ? AI_MODELS : modelsWithCapability(cap);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[620px] border-[#2a3546] bg-[#0d1119] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Brain className="h-4 w-4 text-[var(--gc-accent)]" /> Modelos de IA disponíveis
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Cada modelo mostra suas funções, idiomas, tamanho, requisitos e os recursos que
            executa. Modelos de IA habilitados pelos pacotes instalados aparecem prontos.
          </DialogDescription>
        </DialogHeader>

        {/* filtro por capacidade */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCap("todos")}
            className={`rounded-full border px-2.5 py-1 text-[11px] ${
              cap === "todos" ? "border-[var(--gc-accent)] bg-[var(--gc-accent)]/15 text-[var(--gc-accent)]" : "border-[#2a3546] text-zinc-400"
            }`}
          >
            Todos ({AI_MODELS.length})
          </button>
          {caps.map((c) => {
            const n = modelsWithCapability(c).length;
            if (!n) return null;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCap(c)}
                className={`rounded-full border px-2.5 py-1 text-[11px] ${
                  cap === c ? "border-[var(--gc-accent)] bg-[var(--gc-accent)]/15 text-[var(--gc-accent)]" : "border-[#2a3546] text-zinc-400"
                }`}
              >
                {CAPABILITY_META[c].icon} {CAPABILITY_META[c].label} ({n})
              </button>
            );
          })}
        </div>

        <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
          {list.map((m) => {
            const enabled = m.bundled || enabledIds.includes(m.id);
            const extras = extraTasksOf(m);
            return (
              <div key={m.id} className="rounded-lg border border-[#2a3546] bg-[#0a0e15] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-zinc-200">{m.name}</span>
                      <Badge
                        className={`h-4 px-1 text-[9px] ${
                          enabled
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                            : "border-zinc-600 bg-zinc-800/60 text-zinc-400"
                        }`}
                      >
                        {enabled ? "pronto p/ usar" : "requer pacote de IA"}
                      </Badge>
                      {extras.length > 0 && (
                        <Badge className="h-4 border-sky-500/40 bg-sky-500/10 px-1 text-[9px] text-sky-400">
                          {extras.length} função(ões) além da transcrição
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-500">{m.summary}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[9px] text-zinc-600">
                      <span className="flex items-center gap-0.5 rounded bg-[#141b28] px-1.5 py-0.5">
                        <HardDrive className="h-2.5 w-2.5" /> {fmtSize(m.sizeMb)}
                      </span>
                      <span className="flex items-center gap-0.5 rounded bg-[#141b28] px-1.5 py-0.5">
                        <MemoryStick className="h-2.5 w-2.5" /> {fmtSize(m.requirements.ramMb)} RAM
                      </span>
                      <span className="flex items-center gap-0.5 rounded bg-[#141b28] px-1.5 py-0.5">
                        <Globe2 className="h-2.5 w-2.5" /> {m.languages.slice(0, 3).join(", ")}
                        {m.languages.length > 3 ? "…" : ""}
                      </span>
                      <span className="flex items-center gap-0.5 rounded bg-[#141b28] px-1.5 py-0.5">
                        {m.requirements.offline ? <WifiOff className="h-2.5 w-2.5" /> : <Cpu className="h-2.5 w-2.5" />}
                        {m.requirements.offline ? "offline" : "nuvem"}
                      </span>
                      {m.requirements.gpuRecommended && (
                        <span className="rounded bg-[#141b28] px-1.5 py-0.5">GPU recomendada</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1 border-t border-[#1c2534] pt-1.5">
                  {m.capabilities.map((c) => (
                    <span key={c} className="flex items-center gap-0.5 text-[9px] text-zinc-400">
                      <CheckCircle2 className="h-2.5 w-2.5 text-emerald-500" /> {CAPABILITY_META[c].label}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
