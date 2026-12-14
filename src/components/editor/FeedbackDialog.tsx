// GalaxyCut — botão de feedback do editor: escreve aqui e ENVIA
// (abre a issue JÁ ESCRITA no nosso repo privado — o GitHub só pede confirmar).
// O "copiar" existe pra quem preferir levar o texto por fora.
"use client";

import { useState } from "react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useT, useLang } from "@/lib/editor/i18n";
import { APP_VERSION } from "@/lib/editor/version";
import { desktop, isDesktopBuild } from "@/lib/editor/desktop";
import { toast } from "sonner";
import { MessageSquareHeart, Copy, Check, Send, Loader2, ExternalLink } from "lucide-react";

const REPO = "lucasgabrieldevgg/galaxycut-ai";

export function FeedbackDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);

  const platform = isDesktopBuild() ? `app (${desktop?.platform ?? "?"})` : "web";

  const issueUrl = () => {
    const body = [text.trim() || "…", "", "---", `GalaxyCut v${APP_VERSION} · ${platform}`].join("\n");
    return (
      `https://github.com/${REPO}/issues/new?title=` +
      encodeURIComponent("[Feedback] ") +
      "&body=" +
      encodeURIComponent(body)
    );
  };

  function openIssue() {
    const url = issueUrl();
    if (desktop) desktop.openExternal(url);
    else window.open(url, "_blank", "noreferrer");
    onOpenChange(false);
  }

  /** envio: abre a issue AQUI (nosso repo privado) já escrita — nada de
   * POST para a rota de outro projeto. Devolve o caminho real do usuário. */
  async function send() {
    if (!text.trim()) return;
    setSending(true);
    try {
      openIssue();
      toast.success(t("fb.sent"), { description: t("fb.sentDesc") });
    } finally {
      setSending(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText([text.trim() || "…", "", "---", `GalaxyCut v${APP_VERSION} · ${platform}`].join("\n"));
      setCopied(true);
      toast.success(t("fb.copied"));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard bloqueado */
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md border-[#232d3d] bg-[#121722] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquareHeart className="h-4 w-4 text-[var(--gc-accent)]" /> {t("fb.title")}
          </DialogTitle>
          <DialogDescription className="text-zinc-500">{t("fb.hint")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("fb.ph")}
            rows={5}
            maxLength={4000}
            className="border-[#2a3546] bg-[#0e1320] text-sm text-zinc-200 placeholder:text-zinc-600"
          />
          <p className="text-[10px] text-zinc-600">{t("fb.meta", { v: APP_VERSION, platform })}</p>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => void copy()} className="gap-1.5 border-[#2a3546] bg-transparent text-zinc-300 hover:bg-[#1c2430]">
            {copied ? <Check className="h-4 w-4 text-[var(--gc-accent)]" /> : <Copy className="h-4 w-4" />} {t("fb.copy")}
          </Button>
          <Button
            onClick={() => void send()}
            disabled={sending || !text.trim()}
            className="gap-1.5 bg-[var(--gc-accent)] font-semibold text-black hover:bg-[var(--gc-accent-hover)]"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{" "}
            {sending ? t("fb.sending") : t("fb.send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
