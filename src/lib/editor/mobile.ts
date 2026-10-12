// GalaxyCut — ponte com o app ANDROID (Capacitor). Espelha a DesktopApi do
// Electron usando o plugin Filesystem: os MESMOS fluxos de projeto-em-disco,
// export e settings do desktop funcionam no celular sem tocar no motor de edição.
// Este arquivo precisa ser importado ANTES de qualquer módulo que leia
// `window.galaxyDesktop` (desktop.ts captura a ponte na avaliação do módulo).
"use client";

import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { Browser } from "@capacitor/browser";
import { App as CapApp } from "@capacitor/app";
import type { DesktopApi, DesktopProjectCard, DesktopProjectSave, DesktopSavedMedia } from "./desktop";
import { APP_VERSION } from "./version";

const ROOT = "GalaxyCut";
const PROJECTS = `${ROOT}/projects`;
const EXPORTS = `${ROOT}/exports`;
const DIR = Directory.External; // armazenamento próprio do app — sem permissão

function isNativeApp(): boolean {
  try {
    return typeof window !== "undefined" && !!Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

// ---------- helpers base64 (o plugin fala base64, o editor fala ArrayBuffer) ----------
function bufToB64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CHUNK)) as unknown as number[]);
  }
  return btoa(bin);
}

function b64ToBuf(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function ensureDir(path: string): Promise<void> {
  try {
    await Filesystem.mkdir({ path, directory: DIR, recursive: true });
  } catch {
    /* já existe */
  }
}

async function readJson<T>(path: string): Promise<T | null> {
  try {
    const res = await Filesystem.readFile({ path, directory: DIR, encoding: Encoding.UTF8 });
    return JSON.parse(res.data as string) as T;
  } catch {
    return null;
  }
}

async function writeJson(path: string, data: unknown): Promise<void> {
  await Filesystem.writeFile({
    path,
    directory: DIR,
    data: JSON.stringify(data),
    encoding: Encoding.UTF8,
    recursive: true,
  });
}

function safeName(name: string): string {
  return (name || "video").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80) || "video";
}

// ---------- implementação da DesktopApi no Android ----------
function buildApi(): DesktopApi {
  const listeners: ((...args: unknown[]) => void)[] = [];
  return {
    isDesktop: true,
    appVersion: APP_VERSION,
    platform: "android",

    async saveExport(buffer: ArrayBuffer, ext: string): Promise<string> {
      await ensureDir(EXPORTS);
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const path = `${EXPORTS}/GalaxyCut-${stamp}.${ext.replace(/[^a-z0-9]/gi, "") || "mp4"}`;
      await Filesystem.writeFile({ path, directory: DIR, data: bufToB64(buffer), recursive: true });
      return path;
    },

    async saveExportAt(path: string, buffer: ArrayBuffer): Promise<string> {
      const clean = safeName(path || `GalaxyCut-${Date.now()}`);
      await ensureDir(EXPORTS);
      const full = `${EXPORTS}/${clean}`;
      await Filesystem.writeFile({ path: full, directory: DIR, data: bufToB64(buffer), recursive: true });
      return full;
    },

    async checkUpdates() {
      // atualizações no Android vão pela loja / APK novo — sem auto-update
      return { hasUpdate: false };
    },
    async downloadUpdate() {
      return { ok: false };
    },
    async installUpdate() {
      return { ok: false };
    },

    openExternal(url: string): void {
      void Browser.open({ url });
    },

    showInFolder(path: string): void {
      // no Android o equivalente de "mostrar na pasta" é a folha de compartilhar
      void (async () => {
        try {
          const uri = await Filesystem.getUri({ path, directory: DIR });
          await Share.share({ url: uri.uri, title: "Arquivo do GalaxyCut" });
        } catch {
          /* usuário cancelou */
        }
      })();
    },

    onUpdateAvailable(cb: (info: { version: string; notes: string[]; url: string }) => void): void {
      listeners.push(cb as (...args: unknown[]) => void);
    },
    onStartupUpdate(cb: (info: { version: string }) => void): () => void {
      void cb;
      return () => undefined;
    },
    onStartupUpdateFailed(cb: () => void): () => void {
      void cb;
      return () => undefined;
    },
    onUpdateProgress(cb: (info: { pct: number; transferred?: number; total?: number; bps?: number }) => void): () => void {
      void cb;
      return () => undefined;
    },
    onUpdateReady(cb: (info: { version?: string }) => void): () => void {
      void cb;
      return () => undefined;
    },

    // ---- projetos em disco (mesma estrutura do Electron: <id>/projeto.json + media/) ----
    async projectPrepare(id: string, _name: string) {
      const dir = `${PROJECTS}/${id}`;
      await ensureDir(dir);
      await ensureDir(`${dir}/media`);
      let savedMediaIds: string[] = [];
      try {
        const files = await Filesystem.readdir({ path: `${dir}/media`, directory: DIR });
        savedMediaIds = files.files.filter((f) => f.type !== "directory").map((f) => f.name.replace(/\.[^.]+$/, ""));
      } catch {
        /* pasta vazia */
      }
      return { dir, savedMediaIds };
    },

    async projectSave(payload: DesktopProjectSave): Promise<string> {
      const dir = `${PROJECTS}/${payload.id}`;
      await ensureDir(`${dir}/media`);
      for (const m of payload.newMedia ?? []) {
        await Filesystem.writeFile({
          path: `${dir}/media/${m.id}.${(m.ext || "bin").replace(/[^a-z0-9]/gi, "")}`,
          directory: DIR,
          data: bufToB64(m.buffer),
          recursive: true,
        });
      }
      const file = payload.autosave ? `${dir}/autosave.json` : `${dir}/projeto.json`;
      await writeJson(file, payload.snapshot);
      return file;
    },

    async projectList(): Promise<DesktopProjectCard[]> {
      const cards: DesktopProjectCard[] = [];
      try {
        const dirs = await Filesystem.readdir({ path: PROJECTS, directory: DIR });
        for (const d of dirs.files) {
          if (d.type === "file") continue;
          const snap = (await readJson<Record<string, unknown>>(`${PROJECTS}/${d.name}/projeto.json`))
            ?? (await readJson<Record<string, unknown>>(`${PROJECTS}/${d.name}/autosave.json`));
          if (!snap) continue;
          const project = snap.project as { name?: string } | undefined;
          const clips = (snap.clips as { start?: number; duration?: number }[] | undefined) ?? [];
          const st = await Filesystem.stat({ path: `${PROJECTS}/${d.name}/projeto.json`, directory: DIR }).catch(() => null);
          cards.push({
            id: d.name,
            name: project?.name ?? d.name,
            savedAt: (st?.mtime as number) ?? Date.now(),
            duration: clips.reduce((acc, c) => Math.max(acc, (c.start ?? 0) + (c.duration ?? 0)), 0),
            clipCount: clips.length,
          });
        }
      } catch {
        /* sem projetos */
      }
      return cards;
    },

    async projectLoad(id: string): Promise<{ snapshot: Record<string, unknown>; media: DesktopSavedMedia[] } | null> {
      const dir = `${PROJECTS}/${id}`;
      const snapshot = (await readJson<Record<string, unknown>>(`${dir}/projeto.json`))
        ?? (await readJson<Record<string, unknown>>(`${dir}/autosave.json`));
      if (!snapshot) return null;
      const media: DesktopSavedMedia[] = [];
      try {
        const files = await Filesystem.readdir({ path: `${dir}/media`, directory: DIR });
        for (const f of files.files) {
          if (f.type === "directory") continue;
          const dot = f.name.lastIndexOf(".");
          const idMedia = dot > 0 ? f.name.slice(0, dot) : f.name;
          const ext = dot > 0 ? f.name.slice(dot + 1) : "bin";
          const raw = await Filesystem.readFile({ path: `${dir}/media/${f.name}`, directory: DIR });
          media.push({ id: idMedia, ext, buffer: b64ToBuf(raw.data as string) });
        }
      } catch {
        /* sem mídia */
      }
      return { snapshot, media };
    },

    async projectDelete(id: string): Promise<boolean> {
      try {
        await Filesystem.rmdir({ path: `${PROJECTS}/${id}`, directory: DIR, recursive: true });
        return true;
      } catch {
        return false;
      }
    },

    openProjectsFolder(): void {
      void (async () => {
        try {
          const uri = await Filesystem.getUri({ path: PROJECTS, directory: DIR });
          await Share.share({ url: uri.uri, title: "Projetos do GalaxyCut" });
        } catch {
          /* noop */
        }
      })();
    },

    async settingsLoad() {
      return readJson<Record<string, unknown>>(`${ROOT}/settings.json`);
    },
    async settingsSave(data: unknown) {
      try {
        await ensureDir(ROOT);
        await writeJson(`${ROOT}/settings.json`, data);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** Instala a ponte Android em window.galaxyDesktop (uma única vez, no boot). */
export function installMobileBridge(): boolean {
  if (!isNativeApp()) return false;
  const w = window as Window & { galaxyDesktop?: DesktopApi };
  if (!w.galaxyDesktop) {
    w.galaxyDesktop = buildApi();
    // botão "voltar" do Android: fecha diálogo aberto (Esc) ou minimiza o app
    void CapApp.addListener?.("backButton", () => {
      const dialogOpen = document.querySelector('[role="dialog"], [data-radix-popper-content-wrapper]');
      if (dialogOpen) {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      } else {
        void CapApp.minimizeApp();
      }
    });
    console.info("[GalaxyCut] ponte Android instalada (Capacitor)");
  }
  return true;
}

if (typeof window !== "undefined") {
  installMobileBridge();
}
