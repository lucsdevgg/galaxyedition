"use client";

/* ------------------------------------------------------------------ */
/* [t60/C5] PastaCard — o estado da Pasta do Agente no composer do     */
/* chat. O dono VÊ a concessão viva: pasta, contagem de mídia (o que   */
/* o agente enxerga), não-mídia invisível e truncagem — e os gestos    */
/* [Atualizar] e [Revogar]. A concessão em si nasce do /pasta (ou      */
/* botão "Pasta"), sempre por diálogo nativo — nunca caminho digitado. */
/* ------------------------------------------------------------------ */

import { useCallback, useSyncExternalStore } from "react";
import { Folder, RefreshCw, ShieldOff, HardDrive } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useT } from "@/lib/editor/i18n";
import { pastaStore, type PastaGrantSnapshot } from "@/lib/agent/pastaStore";
import { isDesktopBuild } from "@/lib/editor/desktop";
import { toast } from "sonner";

type GalaxyDesktopPasta = {
  pastaStatus?: () => Promise<{ granted: boolean; path: string | null }>;
  listPasta?: () => Promise<{ error?: string; path?: string; entries?: unknown[]; ignoredCount?: number; truncated?: boolean }>;
  revokePasta?: () => Promise<{ granted: boolean }>;
};

function bridge(): GalaxyDesktopPasta | null {
  if (typeof window === "undefined") return null;
  const b = (window as unknown as { galaxyDesktop?: { isDesktop?: boolean } & GalaxyDesktopPasta }).galaxyDesktop;
  return b && b.isDesktop ? b : null;
}

/** Lê o store por useSyncExternalStore — sem estado local duplicado. */
function usePastaGrant(): PastaGrantSnapshot {
  return useSyncExternalStore(pastaStore.subscribe, pastaStore.get, pastaStore.get);
}

export function PastaCard() {
  const t = useT();
  const snap = usePastaGrant();
  const b = bridge();
  const isDesktop = isDesktopBuild() || !!b;

  const handleRefresh = useCallback(async () => {
    const br = bridge();
    if (!br?.listPasta) return;
    const res = await br.listPasta();
    if (res.error === "no-grant") {
      pastaStore.setGranted(null);
      return;
    }
    if (res.error) {
      toast.error(String(res.error));
      return;
    }
    pastaStore.setGranted(res.path ?? null);
    pastaStore.setListing(
      (res.entries ?? []) as PastaGrantSnapshot["entries"],
      res.ignoredCount ?? 0,
      !!res.truncated
    );
  }, []);

  const handleRevoke = useCallback(async () => {
    const br = bridge();
    if (!br?.revokePasta) return;
    await br.revokePasta();
    pastaStore.setGranted(null);
    toast.info(t("psta.revokedToast"));
  }, [t]);

  if (!isDesktop) return null; // web: a pasta não existe — nada renderiza
  if (!snap.granted) return null; // sem concessão: o composer segue limpo

  return (
    <div
      className="mx-3 mb-1.5 flex items-center gap-2 rounded-lg border border-[var(--b1)] bg-[var(--s1)] px-3 py-2 text-xs text-[var(--t2)]"
      data-testid="pasta-card"
    >
      <Folder className="size-3.5 shrink-0 text-[var(--gc-blue)]" />
      <span className="min-w-0 truncate font-medium text-[var(--t1)]" title={snap.path ?? undefined}>
        {t("psta.cardTitle")}: {snap.folderName}
      </span>
      <span className="shrink-0 rounded-md bg-[var(--s2)] px-1.5 py-0.5">
        {t("psta.mediaCount", { n: snap.entries.length })}
      </span>
      {!!snap.ignoredCount && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="shrink-0 rounded-md bg-[var(--s2)] px-1.5 py-0.5 inline-flex items-center gap-1">
              <ShieldOff className="size-3" />
              {snap.ignoredCount}
            </span>
          </TooltipTrigger>
          <TooltipContent>{t("psta.ignored", { n: snap.ignoredCount })}</TooltipContent>
        </Tooltip>
      )}
      {snap.truncated && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="shrink-0 rounded-md bg-[var(--warn)]/15 px-1.5 py-0.5 inline-flex items-center gap-1">
              <HardDrive className="size-3" />2000+
            </span>
          </TooltipTrigger>
          <TooltipContent>{t("psta.truncated")}</TooltipContent>
        </Tooltip>
      )}
      <span className="ml-auto flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              className="rounded-md p-1.5 text-[var(--t2)] hover:bg-[var(--s2)] hover:text-[var(--t1)] transition-colors"
              aria-label={t("psta.refresh")}
            >
              <RefreshCw className="size-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent>{t("psta.refresh")}</TooltipContent>
        </Tooltip>
        <button
          type="button"
          onClick={() => void handleRevoke()}
          className="rounded-md px-2 py-1 text-[var(--t2)] hover:bg-[var(--s2)] hover:text-[var(--err)] transition-colors"
        >
          {t("psta.revoke")}
        </button>
      </span>
    </div>
  );
}

/** Ação do /pasta e do botão "Pasta": diálogo nativo → reflexo no store. */
export async function grantPastaFlow(t: (k: string, v?: Record<string, string | number>) => string): Promise<boolean> {
  const br = bridge();
  if (!br?.pastaStatus) {
    toast.info(t("psta.webHint"));
    return false;
  }
  const g = (window as unknown as { galaxyDesktop?: { grantPasta?: () => Promise<{ granted: boolean; path: string | null }> } })
    .galaxyDesktop;
  const res = await g?.grantPasta?.();
  if (!res?.granted) {
    toast.info(t("psta.canceled"));
    return false;
  }
  pastaStore.setGranted(res.path);
  const list = await br.listPasta?.();
  if (list && !list.error) {
    pastaStore.setListing(
      (list.entries ?? []) as PastaGrantSnapshot["entries"],
      list.ignoredCount ?? 0,
      !!list.truncated
    );
  }
  const base = (res.path ?? "").split(/[\\/]/).filter(Boolean).pop() ?? "";
  toast.success(t("psta.grantedToast", { name: base }));
  return true;
}
