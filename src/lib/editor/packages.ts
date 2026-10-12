// GalaxyCut — Sistema de Pacotes Complementares (recursos 9 e 10 do roadmap).
// Instala e desinstala recursos separadamente, organizados em abas por
// categoria (Efeitos, Stickers, Áudios, Modelos de IA, Texto e Outros), com
// tamanho, versão, compatibilidade, dependências e atualizações. O objetivo é
// modular: cada usuário instala apenas o que precisa, sem sobrecarregar a
// instalação principal.
"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { ClipEffect, EffectType, uid, CAPTION_PRESETS, CaptionPreset } from "./types";

export type PackageCategory = "efeitos" | "stickers" | "audios" | "ia" | "texto" | "outros";

export const CATEGORY_META: Record<PackageCategory, { label: string; icon: string; description: string }> = {
  efeitos: { label: "Efeitos", icon: "✨", description: "Filtros, transições, animações e efeitos visuais" },
  stickers: { label: "Stickers", icon: "🧩", description: "Adesivos, sobreposições e elementos animados" },
  audios: { label: "Áudios", icon: "🎵", description: "Músicas, efeitos sonoros e sons diversos" },
  ia: { label: "Modelos de IA", icon: "🤖", description: "Modelos para transcrição e outras tarefas" },
  texto: { label: "Texto", icon: "🔤", description: "Fontes, títulos, estilos de legendas e templates" },
  outros: { label: "Outros", icon: "📦", description: "Suporte para futuras categorias de complementos" },
};

export interface PackEffectRecipe {
  name: string;
  icon: string;
  /** efeitos aplicados juntos em 1 clique */
  chain: { type: EffectType; intensity: number }[];
}

export interface PackageMeta {
  id: string;
  name: string;
  description: string;
  category: PackageCategory;
  version: string;
  sizeMb: number;
  compat: "web+desktop" | "desktop";
  dependencies: string[]; // ids de pacotes exigidos
  author: string;
  /** conteúdo entregue (por categoria) */
  effects?: PackEffectRecipe[];
  stickers?: { name: string; emoji: string }[];
  sfx?: { name: string; kind: SfxKind }[];
  captionStyles?: string[]; // ids de estilos de legenda extras (referência aos presets)
  /** modelos de IA que este pacote habilita (catalogId do aiModels) */
  aiModels?: string[];
  notes?: string[]; // changelog curto
}

export type SfxKind = "pop" | "whoosh" | "ding" | "riser" | "impact" | "click" | "drum" | "sparkle";

// ---------------- catálogo base ----------------

export const PACKAGE_CATALOG: PackageMeta[] = [
  // ---- EFEITOS ----
  {
    id: "fx-cinematic",
    name: "Pacote Cinema",
    description: "Receitas de color grading cinematográfico: Teal&Orange + granulação + vinheta em 1 clique",
    category: "efeitos",
    version: "1.2.0",
    sizeMb: 0.4,
    compat: "web+desktop",
    dependencies: [],
    author: "GalaxyCut",
    effects: [
      { name: "Look de Cinema", icon: "🎬", chain: [{ type: "tealOrange", intensity: 1 }, { type: "filmGrain", intensity: 0.6 }, { type: "vignette", intensity: 0.8 }] },
      { name: "Golden Documentary", icon: "🌅", chain: [{ type: "goldenHour", intensity: 1.1 }, { type: "glow", intensity: 0.5 }] },
      { name: "Noir Detetive", icon: "🎩", chain: [{ type: "noir", intensity: 1 }, { type: "filmGrain", intensity: 0.9 }, { type: "vignette", intensity: 1 }] },
    ],
    notes: ["v1.2.0: adiciona Golden Documentary", "v1.1.0: intensidades calibradas"],
  },
  {
    id: "fx-retro",
    name: "Pacote Retrô 90s",
    description: "Combinações VHS, glitch e matrix para visual de fita antiga e internet dos anos 90",
    category: "efeitos",
    version: "1.0.1",
    sizeMb: 0.3,
    compat: "web+desktop",
    dependencies: [],
    author: "GalaxyCut",
    effects: [
      { name: "Fita VHS Completa", icon: "📼", chain: [{ type: "vhs", intensity: 1.2 }, { type: "chromatic", intensity: 0.7 }] },
      { name: "Transmissão Hacker", icon: "💻", chain: [{ type: "matrix", intensity: 1 }, { type: "glitch", intensity: 0.8 }] },
    ],
  },
  {
    id: "fx-impact",
    name: "Pacote Impacto",
    description: "Tremor + flash + zoom radial sincronizados para batidas e cortes agressivos",
    category: "efeitos",
    version: "1.1.0",
    sizeMb: 0.2,
    compat: "web+desktop",
    dependencies: [],
    author: "GalaxyCut",
    effects: [
      { name: "Batida de Trailer", icon: "💥", chain: [{ type: "shake", intensity: 1.3 }, { type: "radialBlur", intensity: 0.9 }, { type: "flash", intensity: 0.6 }] },
      { name: "Zoom Sônico", icon: "⚡", chain: [{ type: "radialBlur", intensity: 1.4 }, { type: "chromatic", intensity: 1 }] },
    ],
  },
  // ---- STICKERS ----
  {
    id: "stk-reacoes",
    name: "Stickers de Reação",
    description: "Emojis grandes de reação prontos pra jogar na timeline (estilo Shorts/TikTok)",
    category: "stickers",
    version: "1.3.0",
    sizeMb: 0.1,
    compat: "web+desktop",
    dependencies: [],
    author: "GalaxyCut",
    stickers: [
      { name: "Choque", emoji: "😱" },
      { name: "Rindo", emoji: "😂" },
      { name: "Fogo", emoji: "🔥" },
      { name: "Coração", emoji: "❤️" },
      { name: "Cérebro", emoji: "🧠" },
      { name: "Certo", emoji: "✅" },
      { name: "Errado", emoji: "❌" },
      { name: "Pensando", emoji: "🤔" },
    ],
  },
  {
    id: "stk-objetos",
    name: "Stickers de Objetos",
    description: "Setas, círculos, molduras e marcadores para destacar o que importa na cena",
    category: "stickers",
    version: "1.0.2",
    sizeMb: 0.1,
    compat: "web+desktop",
    dependencies: [],
    author: "GalaxyCut",
    stickers: [
      { name: "Seta", emoji: "➡️" },
      { name: "Alvo", emoji: "🎯" },
      { name: "Lupa", emoji: "🔍" },
      { name: "Estrela", emoji: "⭐" },
      { name: "Raio", emoji: "⚡" },
      { name: "Moldura", emoji: "🖼️" },
    ],
  },
  // ---- ÁUDIOS ----
  {
    id: "sfx-interface",
    name: "SFX de Interface",
    description: "Efeitos sonoros sintetizados na hora: pops, dings, clicks e sparkles (offline)",
    category: "audios",
    version: "1.4.0",
    sizeMb: 0.05,
    compat: "web+desktop",
    dependencies: [],
    author: "GalaxyCut",
    sfx: [
      { name: "Pop", kind: "pop" },
      { name: "Ding", kind: "ding" },
      { name: "Click", kind: "click" },
      { name: "Sparkle", kind: "sparkle" },
    ],
  },
  {
    id: "sfx-cinema",
    name: "SFX de Cinema",
    description: "Whoosh, riser e impactos graves para transições e trailers (offline)",
    category: "audios",
    version: "1.2.1",
    sizeMb: 0.05,
    compat: "web+desktop",
    dependencies: [],
    author: "GalaxyCut",
    sfx: [
      { name: "Whoosh", kind: "whoosh" },
      { name: "Riser", kind: "riser" },
      { name: "Impacto", kind: "impact" },
      { name: "Tambor", kind: "drum" },
    ],
  },
  // ---- IA ----
  {
    id: "ia-transcricao",
    name: "Modelos de Transcrição",
    description: "Whisper tiny/base/small para legendas automáticas com karaokê por palavra",
    category: "ia",
    version: "1.0.0",
    sizeMb: 0.1,
    compat: "web+desktop",
    dependencies: [],
    author: "GalaxyCut",
    aiModels: ["whisper-tiny", "whisper-base", "whisper-small"],
    notes: ["Os pesos dos modelos baixam na primeira transcrição (40–250 MB)"],
  },
  {
    id: "ia-avancada",
    name: "Modelos Avançados",
    description: "Separador de stems (Demucs), remoção de fundo (U²-Net), TTS (Piper) e tradução (NLLB)",
    category: "ia",
    version: "0.9.0",
    sizeMb: 0.1,
    compat: "desktop",
    dependencies: ["ia-transcricao"],
    author: "GalaxyCut",
    aiModels: ["demucs-v4", "u2net-bg", "piper-tts", "nllb-200", "silero-vad"],
    notes: ["Pacote experimental: modelos baixam sob demanda no uso"],
  },
  // ---- TEXTO ----
  {
    id: "txt-titulos",
    name: "Templates de Título",
    description: "Estilos de legenda extra: tarja de podcast, nota de rodapé e alerta de notícia",
    category: "texto",
    version: "1.1.0",
    sizeMb: 0.02,
    compat: "web+desktop",
    dependencies: [],
    author: "GalaxyCut",
    captionStyles: ["podcast-tarja", "rodape-nota", "alerta-noticia"],
  },
  // ---- OUTROS ----
  {
    id: "out-atualizacoes",
    name: "Canal Beta",
    description: "Receba recursos experimentais antes de todo mundo (estabilizador, rastreio...)",
    category: "outros",
    version: "0.1.0",
    sizeMb: 0,
    compat: "web+desktop",
    dependencies: [],
    author: "GalaxyCut",
  },
];

// estilos de legenda extra entregues pelo pacote de texto
export const EXTRA_CAPTION_PRESETS: Record<string, CaptionPreset> = {
  "podcast-tarja": {
    id: "podcast-tarja",
    name: "Tarja de Podcast",
    props: { font: "Anton, Impact, sans-serif", size: 64, color: "#FFFFFF", bg: "#111827E6", bgPad: 22, bgRadius: 14, strokeW: 0, bold: true, highlight: true, highlightColor: "#F97316", highlightScale: 1.12, highlightAnim: "pop" },
  },
  "rodape-nota": {
    id: "rodape-nota",
    name: "Nota de Rodapé",
    props: { font: "Arial, Helvetica, sans-serif", size: 46, color: "#0B1220", bg: "#F8FAFCE6", bgPad: 16, bgRadius: 8, strokeW: 0, bold: false, shadow: true, highlight: false },
  },
  "alerta-noticia": {
    id: "alerta-noticia",
    name: "Alerta de Notícia",
    props: { font: "'Arial Black', Arial, sans-serif", size: 58, color: "#FFFFFF", bg: "#DC2626", bgPad: 20, bgRadius: 4, strokeW: 0, bold: true, uppercase: true, highlight: false },
  },
};

// ---------------- estado (persistido) ----------------

interface InstalledPack {
  version: string;
  installedAt: number;
}

interface PackagesState {
  installed: Record<string, InstalledPack>;
  install: (id: string) => { ok: boolean; reason?: string };
  uninstall: (id: string) => { ok: boolean; dependents?: string[] };
  applyUpdate: (id: string) => boolean;
  availableUpdate: (id: string) => string | null; // versão mais nova simulada
}

const UPDATE_CHANNEL: Record<string, string> = {
  "fx-cinematic": "1.3.0",
  "stk-reacoes": "1.4.0",
  "sfx-cinema": "1.3.0",
};

export const usePackages = create<PackagesState>()(
  persist(
    (set, get) => ({
      installed: {},
      install: (id) => {
        const pack = PACKAGE_CATALOG.find((p) => p.id === id);
        if (!pack) return { ok: false, reason: "pacote inexistente" };
        // resolve dependências em cadeia (instala o que faltar)
        for (const dep of pack.dependencies) {
          if (!get().installed[dep]) {
            const r = get().install(dep);
            if (!r.ok) return { ok: false, reason: `dependência "${dep}" falhou` };
          }
        }
        set((s) => ({ installed: { ...s.installed, [id]: { version: pack.version, installedAt: Date.now() } } }));
        return { ok: true };
      },
      uninstall: (id) => {
        const dependents = PACKAGE_CATALOG.filter(
          (p) => p.dependencies.includes(id) && get().installed[p.id],
        ).map((p) => p.name);
        if (dependents.length) return { ok: false, dependents };
        set((s) => {
          const next = { ...s.installed };
          delete next[id];
          return { installed: next };
        });
        return { ok: true };
      },
      applyUpdate: (id) => {
        const pack = PACKAGE_CATALOG.find((p) => p.id === id);
        const newer = UPDATE_CHANNEL[id];
        if (!pack || !newer || !get().installed[id]) return false;
        set((s) => ({ installed: { ...s.installed, [id]: { version: newer, installedAt: Date.now() } } }));
        return true;
      },
      availableUpdate: (id) => {
        const cur = get().installed[id];
        const newer = UPDATE_CHANNEL[id];
        if (!cur || !newer || newer === cur.version) return null;
        return newer;
      },
    }),
    { name: "galaxycut.packages" },
  ),
);

// ---------------- acesso ao conteúdo instalado ----------------

export function isPackInstalled(id: string): boolean {
  return !!usePackages.getState().installed[id];
}

/** Receitas de efeitos de TODOS os pacotes de efeitos instalados. */
export function installedEffectRecipes(): { pack: PackageMeta; recipe: PackEffectRecipe }[] {
  const out: { pack: PackageMeta; recipe: PackEffectRecipe }[] = [];
  for (const pack of PACKAGE_CATALOG) {
    if (pack.category !== "efeitos" || !isPackInstalled(pack.id)) continue;
    for (const recipe of pack.effects ?? []) out.push({ pack, recipe });
  }
  return out;
}

/** Stickers de todos os pacotes de stickers instalados. */
export function installedStickers(): { name: string; emoji: string }[] {
  const out: { name: string; emoji: string }[] = [];
  for (const pack of PACKAGE_CATALOG) {
    if (pack.category !== "stickers" || !isPackInstalled(pack.id)) continue;
    out.push(...(pack.stickers ?? []));
  }
  return out;
}

/** SFX de todos os pacotes de áudio instalados. */
export function installedSfx(): { name: string; kind: SfxKind }[] {
  const out: { name: string; kind: SfxKind }[] = [];
  for (const pack of PACKAGE_CATALOG) {
    if (pack.category !== "audios" || !isPackInstalled(pack.id)) continue;
    out.push(...(pack.sfx ?? []));
  }
  return out;
}

/** Estilos de legenda extras instalados (pacote de texto). */
export function installedExtraCaptionPresets(): CaptionPreset[] {
  const out: CaptionPreset[] = [];
  for (const pack of PACKAGE_CATALOG) {
    if (pack.category !== "texto" || !isPackInstalled(pack.id)) continue;
    for (const id of pack.captionStyles ?? []) {
      if (EXTRA_CAPTION_PRESETS[id]) out.push(EXTRA_CAPTION_PRESETS[id]);
    }
  }
  return out;
}

/** Presets de legenda completos = os de fábrica + os dos pacotes instalados. */
export function allCaptionPresets(): CaptionPreset[] {
  return [...CAPTION_PRESETS, ...installedExtraCaptionPresets()];
}

/** Modelos de IA habilitados pelos pacotes instalados (ids do catálogo). */
export function installedAiModelIds(): string[] {
  const out: string[] = [];
  for (const pack of PACKAGE_CATALOG) {
    if (!isPackInstalled(pack.id)) continue;
    out.push(...(pack.aiModels ?? []));
  }
  return out;
}

// ---------------- geração de SFX (100% offline, WebAudio) ----------------

/** Gera o efeito sonoro do pacote como WAV Blob (síntese local, sem download). */
export async function renderSfx(kind: SfxKind): Promise<Blob> {
  const rate = 44100;
  const dur = sfxDuration(kind);
  const ctx = new OfflineAudioContext(2, Math.ceil(rate * dur), rate);
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);
  buildSfx(ctx, master, kind);
  const rendered = await ctx.startRendering();
  const { audioBufferToWav } = await import("./voiceEffects");
  return new Blob([audioBufferToWav(rendered)], { type: "audio/wav" });
}

function sfxDuration(kind: SfxKind): number {
  switch (kind) {
    case "pop": return 0.22;
    case "ding": return 0.9;
    case "whoosh": return 0.75;
    case "riser": return 1.6;
    case "impact": return 1.2;
    case "click": return 0.09;
    case "drum": return 0.6;
    case "sparkle": return 0.85;
  }
}

function buildSfx(ctx: OfflineAudioContext, out: AudioNode, kind: SfxKind): void {
  const t0 = 0;
  const osc = (type: OscillatorType, f0: number, f1: number, dur: number, gain: number, delay = 0) => {
    const o = ctx.createOscillator();
    o.type = type;
    const g = ctx.createGain();
    o.frequency.setValueAtTime(f0, t0 + delay);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + delay + dur);
    g.gain.setValueAtTime(gain, t0 + delay);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + delay + dur);
    o.connect(g).connect(out);
    o.start(t0 + delay);
    o.stop(t0 + delay + dur + 0.02);
  };
  const noise = (dur: number, gain: number, f: number, q = 1) => {
    const len = Math.ceil(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = f;
    bp.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    src.connect(bp).connect(g).connect(out);
    src.start(t0);
  };
  switch (kind) {
    case "pop":
      osc("sine", 640, 110, 0.16, 0.8);
      noise(0.05, 0.25, 2400, 2);
      break;
    case "ding":
      osc("sine", 1180, 1160, 0.8, 0.5);
      osc("sine", 1780, 1760, 0.6, 0.22);
      break;
    case "whoosh":
      noise(0.7, 0.5, 900, 0.8);
      break;
    case "riser":
      osc("sawtooth", 140, 2100, 1.55, 0.3);
      noise(1.55, 0.16, 1600, 0.6);
      break;
    case "impact":
      osc("sine", 120, 32, 1.1, 1.0);
      noise(0.28, 0.4, 220, 0.7);
      break;
    case "click":
      noise(0.03, 0.6, 3200, 3);
      break;
    case "drum":
      osc("sine", 170, 48, 0.5, 0.95);
      noise(0.1, 0.3, 900, 1);
      break;
    case "sparkle":
      for (let i = 0; i < 7; i++) osc("triangle", 1500 + i * 320, 1500 + i * 320, 0.16, 0.16, i * 0.075);
      break;
  }
}

/** Aplica a receita do pacote como efeitos de clipe (1 clique). */
export function recipeToClipEffects(chain: { type: EffectType; intensity: number }[]): ClipEffect[] {
  return chain.map((c) => ({
    id: uid(),
    type: c.type,
    enabled: true,
    intensity: c.intensity,
    speed: 1,
  }));
}
