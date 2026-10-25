// GalaxyCut — diálogo "tem versão nova": mostra o changelog (no idioma do app)
// e, no app de desktop, BAIXA a atualização sozinho e instala com 1 clique
// (nada de baixar outro arquivo e apagar o antigo — v7.1).
"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Rocket, Check, Clock, SkipForward, Download, Loader2, RefreshCw } from "lucide-react";
import { UpdateInfo, skipVersion } from "@/lib/editor/updater";
import { APP_VERSION } from "@/lib/editor/version";
import { desktop } from "@/lib/editor/desktop";
import { toast } from "sonner";
import { useT } from "@/lib/editor/i18n";

interface UpdatePromptState {
  info: UpdateInfo | null;
  show: (i: UpdateInfo) => void;
  clear: () => void;
}

export const useUpdatePrompt = create<UpdatePromptState>((set) => ({
  info: null,
  show: (i) => set({ info: i }),
  clear: () => set({ info: null }),
}));

export function UpdateDialog() {
  const info = useUpdatePrompt((s) => s.info);
  const clear = useUpdatePrompt((s) => s.clear);
  const t = useT();
  // no app: 0 = ainda não baixou · 0..1 = baixando · 1 = pronto pra instalar
  const [dlState, setDlState] = useState<"idle" | "downloading" | "ready">("idle");
  const [pct, setPct] = useState(0);

  // o main avisa o progresso do download e quando tá pronto
  useEffect(() => {
    if (!desktop || !info) return;
    const bridge = desktop;
    const offP = bridge.onUpdateProgress?.((p) => {
      setDlState("downloading");
      setPct(p.pct);
    });
    const offR = bridge.onUpdateReady?.(() => {
      setDlState("ready");
      setPct(1);
      // [t58] era PT hard-coded furando o i18n — agora vem do dicionário
      toast.success(t("upd.downloadedToast"));
      setTimeout(() => {
        void bridge.installUpdate();
      }, 1500);
    });
    return () => {
      offP?.();
      offR?.();
    };
  }, [info, desktop]);

  if (!info) return null;

  /** app: baixa (se precisar) e instala — reinicia sozinho */
  async function install() {
    if (!desktop || !info) return;
    try {
      if (dlState === "ready") {
        toast.info(t("upd.installToast"));
        const r = await desktop.installUpdate();
        if (!r?.ok) throw new Error("install failed");
      } else {
        setDlState("downloading");
        const r = await desktop.downloadUpdate();
        if (!r?.ok) throw new Error("download failed");
        // o progresso chega via onUpdateProgress; quando terminar, vira "ready"
      }
    } catch {
      setDlState("idle");
      // plano antigo: abre a página do release
      if (info.url) desktop.openExternal(info.url);
      toast.info(t("upd.webNote"));
    }
  }

  const applyWeb = () => {
    clear();
    location.reload(); // web: recarregar já pega os arquivos novos
  };

  return (
    <Dialog open onOpenChange={(v) => !v && clear()}>
      <DialogContent className="max-w-md border-[var(--b1)] bg-[var(--s0)] text-[var(--t1)]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Rocket className="h-4 w-4 text-[#4d6bfe]" /> {t("upd.available", { v: info.version })}
          </DialogTitle>
          <DialogDescription className="text-[var(--t2)]">
            {t("upd.current", { v: APP_VERSION })}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[46vh] space-y-1.5 overflow-y-auto rounded-lg border border-[var(--b1)] bg-[var(--s2)] p-3 timeline-scroll">
          {(info.notes || []).map((n, i) => (
            <p key={i} className="flex items-start gap-2 text-[13px] leading-relaxed text-[var(--t1)]">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4d6bfe]" />
              {n}
            </p>
          ))}
        </div>

        {/* download da atualização em andamento (app) */}
        {desktop && dlState === "downloading" && (
          <div className="space-y-2 rounded-lg border border-[var(--acc-border)] bg-[var(--acc-soft)] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-[var(--t1)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#4d6bfe]" /> {t("upd.downloading")}
              </span>
              <span className="font-mono text-[var(--acc-text)]">{Math.round(pct * 100)}%</span>
            </div>
            <Progress value={pct * 100} className="h-1.5 bg-[#dbe7fe]" />
          </div>
        )}
        {desktop && dlState === "ready" && (
          <p className="flex items-center gap-2 rounded-lg border border-[var(--ok-border)] bg-[var(--ok-soft)] p-2.5 text-xs text-[var(--ok-text)]">
            <Check className="h-4 w-4 shrink-0" /> {t("upd.downloaded")}
          </p>
        )}

        {/* Dica de atualização sem desinstalar ([t58] textos externos pro dicionário — eram PT hard-coded) */}
        <div className="rounded-lg border border-[var(--b1)] bg-[var(--s1)] p-3 space-y-1.5 text-xs">
          <p className="text-[var(--t2)] leading-relaxed">
            <strong>{t("upd.noWipe")}</strong> {t("upd.noWipeNote")}
          </p>
          <div className="flex items-center justify-between gap-2 rounded border border-[var(--b1)] bg-[var(--s0)] px-2 py-1 font-mono text-[10px] text-[var(--t1)]">
            <span className="truncate">github.com/lucasgabrieldevgg/galaxycut-ai-releases</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText("https://github.com/lucasgabrieldevgg/galaxycut-ai-releases");
                toast.success(t("upd.linkCopied"));
              }}
              className="shrink-0 text-[#4d6bfe] hover:underline font-sans text-[10px]"
            >
              {t("upd.copyLink")}
            </button>
          </div>
        </div>

        {/* [t58] flex-wrap: os botões são whitespace-nowrap/shrink-0 por padrão —
            sem wrap os 3 labels somados transbordam o card max-w-md em PT-BR
            (e pioram no zoom 125%); com wrap eles quebram pra linha de baixo
            DENTRO do card em qualquer largura/zoom/idioma. */}
        <DialogFooter className="flex-wrap gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-[var(--t2)] hover:text-[var(--t1)]"
            onClick={() => {
              skipVersion(info.version);
              clear();
            }}
          >
            <SkipForward className="h-3.5 w-3.5" /> {t("upd.skip")}
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5 border-[var(--b1)] bg-transparent text-[var(--t1)] hover:bg-[var(--s2)]" onClick={clear}>
            <Clock className="h-3.5 w-3.5" /> {t("upd.later")}
          </Button>
          <Button
            onClick={() => (desktop ? void install() : applyWeb())}
            disabled={desktop && dlState === "downloading"}
            className="gap-1.5 bg-[#4d6bfe] font-medium text-white hover:bg-[var(--gc-blue-hover)]"
          >
            {desktop ? (
              dlState === "downloading" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> {t("upd.downloading")}
                </>
              ) : dlState === "ready" ? (
                <>
                  <RefreshCw className="h-4 w-4" /> {t("upd.install")}
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" /> {t("upd.downloadNow")}
                </>
              )
            ) : (
              <>
                <Rocket className="h-4 w-4" /> {t("upd.updateNow")}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
