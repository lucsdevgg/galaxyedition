// GalaxyCut — Gerenciador de pacotes complementares (recursos 9 e 10).
// Abas independentes por categoria (Efeitos, Stickers, Áudios, Modelos de IA,
// Texto, Outros), instalar/desinstalar/atualizar, com tamanho, versão,
// compatibilidade e dependências visíveis em cada pacote.
"use client";

import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Package, PackageCheck, PackageOpen, RefreshCw, Trash2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import {
  PACKAGE_CATALOG,
  PackageCategory,
  CATEGORY_META,
  usePackages,
} from "@/lib/editor/packages";
import { fmtSize } from "@/lib/editor/aiModels";

const ORDER: PackageCategory[] = ["efeitos", "stickers", "audios", "ia", "texto", "outros"];

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

export function PackageManagerDialog({ open, onOpenChange }: Props) {
  const installed = usePackages((s) => s.installed);
  const install = usePackages((s) => s.install);
  const uninstall = usePackages((s) => s.uninstall);
  const applyUpdate = usePackages((s) => s.applyUpdate);
  const availableUpdate = usePackages((s) => s.availableUpdate);
  const [cat, setCat] = useState<PackageCategory>("efeitos");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const list = useMemo(() => PACKAGE_CATALOG.filter((p) => p.category === cat), [cat]);
  const meta = CATEGORY_META[cat];
  const installedCount = Object.keys(installed).length;

  function doInstall(id: string, name: string) {
    const r = install(id);
    if (r.ok) toast.success(`"${name}" instalado`);
    else toast.error(`Não deu pra instalar "${name}": ${r.reason}`);
  }

  function doUninstall(id: string, name: string) {
    const r = uninstall(id);
    if (r.ok) toast.success(`"${name}" desinstalado`);
    else if (r.dependents?.length)
      toast.error(`"${name}" é dependência de: ${r.dependents.join(", ")}. Remova eles primeiro.`);
    setConfirmDelete(null);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[600px] border-[#2a3546] bg-[#0d1119] text-zinc-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Package className="h-4 w-4 text-[var(--gc-accent)]" /> Pacotes complementares
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Instale apenas o que precisa — {installedCount} pacote(s) ativo(s). Cada pacote entra
            como aba de conteúdo no editor.
          </DialogDescription>
        </DialogHeader>

        {/* abas por categoria */}
        <div className="flex flex-wrap gap-1.5">
          {ORDER.map((c) => {
            const m = CATEGORY_META[c];
            const n = PACKAGE_CATALOG.filter((p) => p.category === c).length;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCat(c)}
                title={m.description}
                className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                  cat === c
                    ? "border-[var(--gc-accent)] bg-[var(--gc-accent)]/15 text-[var(--gc-accent)]"
                    : "border-[#2a3546] text-zinc-400 hover:border-[#3a4657]"
                }`}
              >
                {m.icon} {m.label} <span className="opacity-60">({n})</span>
              </button>
            );
          })}
        </div>

        <p className="text-[10px] text-zinc-600">{meta.description}</p>

        <div className="max-h-[320px] space-y-2 overflow-y-auto pr-1">
          {list.map((p) => {
            const inst = installed[p.id];
            const update = availableUpdate(p.id);
            return (
              <div key={p.id} className="rounded-lg border border-[#2a3546] bg-[#0a0e15] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-zinc-200">{p.name}</span>
                      {inst && (
                        <Badge className="h-4 border-emerald-500/40 bg-emerald-500/10 px-1 text-[9px] text-emerald-400">
                          <PackageCheck className="mr-0.5 h-2.5 w-2.5" /> v{inst.version}
                        </Badge>
                      )}
                      {update && (
                        <Badge className="h-4 border-amber-500/40 bg-amber-500/10 px-1 text-[9px] text-amber-400">
                          v{update} disponível
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-500">{p.description}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[9px] text-zinc-600">
                      <span className="rounded bg-[#141b28] px-1.5 py-0.5">📦 {fmtSize(Math.round(p.sizeMb * 100) / 100)}</span>
                      <span className="rounded bg-[#141b28] px-1.5 py-0.5">
                        💻 {p.compat === "web+desktop" ? "Web + Android + Desktop" : "Só Desktop"}
                      </span>
                      <span className="rounded bg-[#141b28] px-1.5 py-0.5">👤 {p.author}</span>
                      {p.dependencies.map((d) => (
                        <span key={d} className="rounded bg-[#141b28] px-1.5 py-0.5">
                          ⇄ requer: {PACKAGE_CATALOG.find((x) => x.id === d)?.name ?? d}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1.5">
                    {!inst && (
                      <Button size="sm" className="h-7 bg-[var(--gc-accent)] px-2 text-[11px] text-white" onClick={() => doInstall(p.id, p.name)}>
                        <PackageOpen className="mr-1 h-3 w-3" /> Instalar
                      </Button>
                    )}
                    {inst && update && (
                      <Button
                        size="sm"
                        className="h-7 bg-amber-500 px-2 text-[11px] text-black"
                        onClick={() => {
                          if (applyUpdate(p.id)) toast.success(`"${p.name}" atualizado para v${update}`);
                        }}
                      >
                        <RefreshCw className="mr-1 h-3 w-3" /> Atualizar
                      </Button>
                    )}
                    {inst && !update && confirmDelete !== p.id && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 border-[#2a3546] px-2 text-[11px] text-zinc-400"
                        onClick={() => setConfirmDelete(p.id)}
                      >
                        <Trash2 className="mr-1 h-3 w-3" /> Desinstalar
                      </Button>
                    )}
                    {confirmDelete === p.id && (
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="destructive"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => doUninstall(p.id, p.name)}
                        >
                          <AlertTriangle className="mr-1 h-3 w-3" /> Confirmar
                        </Button>
                        <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => setConfirmDelete(null)}>
                          ✕
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
                {inst && p.notes && (
                  <div className="mt-2 border-t border-[#1c2534] pt-1.5">
                    {p.notes.slice(0, 2).map((n) => (
                      <p key={n} className="text-[9px] text-zinc-600">• {n}</p>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
