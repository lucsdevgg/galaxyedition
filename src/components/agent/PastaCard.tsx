"use client";

/* ------------------------------------------------------------------ */
/* [t60/C5] PastaCard — o estado da Pasta do Agente no composer do      */
/* chat. O dono VÊ a concessão viva: pasta, contagem de mídia (o que   */
/* o agente enxerga), não-mídia invisível e truncagem — e os gestos    */
/* [Atualizar] e [Revogar]. A concessão em si nasce do /pasta (ou      */
/* botão "Pasta"), sempre por diálogo nativo — nunca caminho digitado. */
/*                                                                     */
/* [t68/d1-EMENDA] A PORTA passou a ser o ÍCONE: PastaTrigger (abaixo) */
/* mora no CANTO da barra do composer e é SEMPRE VISÍVEL no desktop —  */
/* com e sem concessão (a ferida: sem concessão o dono não via NADA   */
/* e o único caminho era descobrir o /pasta sozinho). Sem concessão o */
/* clique abre o diálogo nativo (grantPastaFlow — o MESMO gesto); com  */
/* concessão abre as CONFIGURAÇÕES em popover (pasta, contagens,       */
/* nível de permissão, [Atualizar], [Revogar] e o toggle da busca-     */
/* fora d2). NENHUMA aba nova (o dono foi explícito); o /pasta segue  */
/* como atalho, não como porta.                                        */
/* ------------------------------------------------------------------ */

import { useCallback, useState, useSyncExternalStore } from "react";
import { Folder, FolderSearch, RefreshCw, ShieldOff, HardDrive } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/editor/i18n";
import { pastaStore, type PastaGrantSnapshot } from "@/lib/agent/pastaStore";
import { isDesktopBuild } from "@/lib/editor/desktop";
import { toast } from "sonner";

type GalaxyDesktopPasta = {
  isDesktop?: boolean;
  pastaStatus?: () => Promise<{ granted: boolean; path: string | null; searchOutside?: string[] }>;
  listPasta?: () => Promise<{ error?: string; path?: string; entries?: unknown[]; ignoredCount?: number; truncated?: boolean }>;
  revokePasta?: () => Promise<{ granted: boolean }>;
  // [t68/d2] o nível a mais da concessão — os 4 irmãos da busca-fora
  grantPastaSearchOutside?: () => Promise<{ granted: boolean; roots: string[] }>;
  revokePastaSearchOutside?: () => Promise<{ granted: boolean; roots: string[] }>;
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

/** [t68] Os gestos da concessão — compartilhados pelo card e pelo popover. */
function usePastaActions(t: (k: string, v?: Record<string, string | number>) => string) {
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
    pastaStore.setGranted(null); // mata a concessão INTEIRA (busca-fora é nível dela)
    toast.info(t("psta.revokedToast"));
  }, [t]);

  // [t68/d2] o toggle da busca-fora: ligar = diálogo nativo MULTI-pasta (o
  // gesto é do dono); desligar = as raízes morrem da memória do main.
  const handleToggleSearchOutside = useCallback(
    async (on: boolean) => {
      const br = bridge();
      if (!br) return;
      if (on) {
        if (!br.grantPastaSearchOutside) {
          toast.info(t("psta.webHint"));
          return;
        }
        const res = await br.grantPastaSearchOutside();
        if (!res.granted) {
          toast.info(t("psta.canceled"));
          return;
        }
        pastaStore.setSearchOutside(res.roots);
        toast.success(t("t68.searchGranted", { n: res.roots.length }));
      } else {
        await br.revokePastaSearchOutside?.();
        pastaStore.setSearchOutside([]);
        toast.info(t("t68.searchRevoked"));
      }
    },
    [t]
  );

  return { handleRefresh, handleRevoke, handleToggleSearchOutside };
}

/** O rótulo curto do nível de permissão (d1 original: o dono VÊ o nível). */
function levelLabel(t: (k: string, v?: Record<string, string | number>) => string, snap: PastaGrantSnapshot): string {
  return snap.searchOutside.length ? t("t68.levelSearch") : t("t68.levelRead");
}

export function PastaCard() {
  const t = useT();
  const snap = usePastaGrant();
  const b = bridge();
  const isDesktop = isDesktopBuild() || !!b;
  const { handleRefresh, handleRevoke } = usePastaActions(t);

  if (!isDesktop) return null; // web: a pasta não existe — nada renderiza
  if (!snap.granted) return null; // sem concessão: a superfície passiva não existe — mas o ÍCONE (PastaTrigger) segue visível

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
      {/* [t68/d1] o chip do NÍVEL de permissão — a barrinha declara o que o
          agente pode: leitura de mídia (a concessão de sempre) ou leitura +
          busca-fora (as raízes escolhidas pelo dono, no tooltip). */}
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className="shrink-0 rounded-md bg-[var(--s2)] px-1.5 py-0.5 inline-flex items-center gap-1"
            data-testid="pasta-level"
          >
            {snap.searchOutside.length > 0 && <FolderSearch className="size-3 text-[var(--gc-blue)]" />}
            {levelLabel(t, snap)}
          </span>
        </TooltipTrigger>
        <TooltipContent>
          {snap.searchOutside.length
            ? t("t68.levelTipSearch", {
                roots: snap.searchOutside.map((r) => r.split(/[\\/]/).filter(Boolean).pop() ?? r).join(", "),
              })
            : t("t68.levelTipRead")}
        </TooltipContent>
      </Tooltip>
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

/* ------------------------------------------------------------------ */
/* [t68/d1-EMENDA] PastaTrigger — A PORTA: ícone de pasta no canto do   */
/* composer, SEMPRE visível no desktop. Sem concessão → diálogo nativo */
/* (o nascimento); com concessão → popover de CONFIGURAÇÕES da pasta.  */
/* ------------------------------------------------------------------ */

export function PastaTrigger() {
  const t = useT();
  const snap = usePastaGrant();
  const b = bridge();
  const isDesktop = isDesktopBuild() || !!b;
  const [open, setOpen] = useState(false);
  const { handleRefresh, handleRevoke, handleToggleSearchOutside } = usePastaActions(t);

  // web: a pasta não existe no navegador — o ícone também não (o card
  // sempre se calou na web; a PORTA não pode mentir caminho inexistente)
  if (!isDesktop) return null;

  const granted = !!snap.granted;

  const triggerBtn = (
    <button
      type="button"
      onClick={granted ? undefined : () => void grantPastaFlow(t)}
      className={
        "flex items-center gap-1.5 px-1.5 py-1 rounded-md text-[11px] font-semibold border transition-colors " +
        (granted
          ? "border-[var(--gc-blue)]/40 bg-[var(--gc-blue)]/10 text-[var(--gc-blue)] hover:bg-[var(--gc-blue)]/15"
          : "border-[var(--b1)] bg-[var(--s2)] text-[var(--t3)] hover:text-[var(--t2)]")
      }
      aria-label={granted ? t("t68.triggerTipOn", { name: snap.folderName ?? "" }) : t("t68.triggerTip")}
      data-testid="pasta-trigger"
      data-granted={granted ? "1" : "0"}
    >
      <Folder className="size-3.5" />
      <span className="hidden sm:inline">{granted ? snap.folderName : t("t68.triggerLabel")}</span>
    </button>
  );

  // SEM concessão: o clique NASCE a concessão — o MESMO diálogo nativo do
  // /pasta (o gesto físico do dono continua sendo o gesto).
  if (!granted) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{triggerBtn}</TooltipTrigger>
        <TooltipContent>{t("t68.triggerTip")}</TooltipContent>
      </Tooltip>
    );
  }

  // COM concessão: o clique abre as CONFIGURAÇÕES (popover ancorado ao ícone)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{triggerBtn}</PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-80 p-3 text-xs" data-testid="pasta-settings">
        <div className="flex items-center gap-2">
          <Folder className="size-4 shrink-0 text-[var(--gc-blue)]" />
          <span className="min-w-0 truncate font-medium text-[var(--t1)]" title={snap.path ?? undefined}>
            {snap.path}
          </span>
        </div>
        <div className="mt-2 flex items-center gap-2 text-[var(--t2)]">
          <span className="rounded-md bg-[var(--s2)] px-1.5 py-0.5">{t("psta.mediaCount", { n: snap.entries.length })}</span>
          {!!snap.ignoredCount && (
            <span className="rounded-md bg-[var(--s2)] px-1.5 py-0.5 inline-flex items-center gap-1">
              <ShieldOff className="size-3" />
              {t("psta.ignored", { n: snap.ignoredCount })}
            </span>
          )}
          <span className="ml-auto rounded-md bg-[var(--s2)] px-1.5 py-0.5 inline-flex items-center gap-1">
            {snap.searchOutside.length > 0 && <FolderSearch className="size-3 text-[var(--gc-blue)]" />}
            {levelLabel(t, snap)}
          </span>
        </div>

        {/* [t68/d2] o toggle da BUSCA-FORA — o nível a mais, gesto do dono */}
        <div className="mt-3 rounded-lg border border-[var(--b1)] bg-[var(--s1)] p-2.5">
          <label className="flex items-center justify-between gap-2" data-testid="pasta-search-toggle">
            <span className="font-medium text-[var(--t1)] inline-flex items-center gap-1.5">
              <FolderSearch className="size-3.5 text-[var(--t2)]" />
              {t("t68.searchToggle")}
            </span>
            <Switch
              checked={snap.searchOutside.length > 0}
              onCheckedChange={(v) => void handleToggleSearchOutside(v)}
            />
          </label>
          <p className="mt-1.5 leading-relaxed text-[var(--t3)]">{t("t68.searchDesc")}</p>
          {snap.searchOutside.length > 0 && (
            <ul className="mt-1.5 space-y-0.5" data-testid="pasta-search-roots">
              {snap.searchOutside.map((r) => (
                <li key={r} className="truncate text-[var(--t2)]" title={r}>
                  · {r}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="rounded-md px-2 py-1 text-[var(--t2)] hover:bg-[var(--s2)] hover:text-[var(--t1)] transition-colors inline-flex items-center gap-1.5"
          >
            <RefreshCw className="size-3.5" />
            {t("psta.refresh")}
          </button>
          <button
            type="button"
            onClick={() => void handleRevoke()}
            className="ml-auto rounded-md px-2 py-1 text-[var(--t2)] hover:bg-[var(--s2)] hover:text-[var(--err)] transition-colors"
          >
            {t("psta.revoke")}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** A ação do /pasta e do gatilho sem concessão: diálogo nativo → reflexo no store. */
export async function grantPastaFlow(t: (k: string, v?: Record<string, string | number>) => string): Promise<boolean> {
  const br = bridge();
  if (!br?.pastaStatus) {
    toast.info(t("psta.webHint"));
    return false;
  }
  const g = (window as unknown as { galaxyDesktop?: { grantPasta?: () => Promise<{ granted: boolean; path: string | null; searchOutside?: string[] }> } })
    .galaxyDesktop;
  const res = await g?.grantPasta?.();
  if (!res?.granted) {
    toast.info(t("psta.canceled"));
    return false;
  }
  // [t68] concessão NOVA zera o nível de busca-fora (uma verdade só: o main
  // devolve o estado fresco e o store reflete — nunca duas verdades)
  pastaStore.setGranted(res.path, res.searchOutside ?? []);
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
