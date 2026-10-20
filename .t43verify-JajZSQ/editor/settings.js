// GalaxyCut — configurações do app (playhead, encaixe, legendas, chaves de busca)
"use client";
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.useSettings = exports.PLAYHEAD_MODES = void 0;
const zustand_1 = require("zustand");
const theme_1 = require("./theme");
const desktop_1 = require("./desktop");
exports.PLAYHEAD_MODES = [
    { id: "free", label: "Livre", hint: "A seta segue o mouse sem parar em nada" },
    { id: "smooth", label: "Suave", hint: "A seta desliza com inércia até o ponto" },
    { id: "frames", label: "Quadro a quadro", hint: "A seta pula de quadro em quadro (estilo Kdenlive)" },
    { id: "magnet", label: "Magnético", hint: "A seta gruda em cortes e na borda dos clipes ao passar perto" },
];
const LS_KEY = "galaxycut_settings_v1";
function load() {
    if (typeof window === "undefined")
        return {};
    try {
        // migra das versões antigas (v1..v3) — ignora o antigo gerenciador de IA
        const raw = localStorage.getItem(LS_KEY) ??
            localStorage.getItem("galaxiacut_settings_v3") ??
            localStorage.getItem("galaxiacut_settings_v2") ??
            localStorage.getItem("galaxiacut_settings_v1");
        const parsed = raw ? JSON.parse(raw) : {};
        delete parsed.aiProviders;
        delete parsed.activeAiId;
        return {
            ...parsed,
            captionMaxWords: parsed.captionMaxWords ?? 4,
            captionPos: parsed.captionPos ?? { x: 0, y: 0.62 },
            keys: { pexels: "", pixabay: "", ...(parsed.keys ?? {}) },
            autoUpdateCheck: parsed.autoUpdateCheck ?? true,
            autosaveMin: parsed.autosaveMin ?? 2,
            accent: parsed.accent ?? "galaxy",
            onboarded: parsed.onboarded ?? false,
            magnetMove: parsed.magnetMove ?? true,
            resetInspectorOnSelect: parsed.resetInspectorOnSelect ?? true,
        };
    }
    catch {
        return {};
    }
}
function persist(s) {
    try {
        localStorage.setItem(LS_KEY, JSON.stringify({
            playheadMode: s.playheadMode,
            snapEnabled: s.snapEnabled,
            showWaveOnVideo: s.showWaveOnVideo,
            captionPreset: s.captionPreset,
            captionMaxWords: s.captionMaxWords,
            captionPos: s.captionPos,
            whisperModel: s.whisperModel,
            keys: s.keys,
            autoUpdateCheck: s.autoUpdateCheck,
            autosaveMin: s.autosaveMin,
            accent: s.accent,
            onboarded: s.onboarded,
            magnetMove: s.magnetMove,
            resetInspectorOnSelect: s.resetInspectorOnSelect,
        }));
    }
    catch {
        /* noop */
    }
}
const boot = load();
exports.useSettings = (0, zustand_1.create)((set, get) => ({
    playheadMode: "free",
    snapEnabled: true,
    showWaveOnVideo: true,
    captionPreset: "amarelo",
    captionMaxWords: 4,
    captionPos: { x: 0, y: 0.62 },
    whisperModel: "base",
    keys: { pexels: "", pixabay: "" },
    autoUpdateCheck: true,
    autosaveMin: 2,
    accent: "galaxy",
    onboarded: false,
    magnetMove: true,
    resetInspectorOnSelect: true,
    ...boot,
    set: (patch) => {
        set(patch);
        const updated = get();
        persist(updated);
        if (desktop_1.desktop?.settingsSave) {
            void desktop_1.desktop.settingsSave(updated);
        }
        // a cor do app aplica na hora (as vars CSS mudam e tudo acompanha)
        if (patch.accent !== undefined)
            (0, theme_1.applyAccent)(patch.accent);
    },
}));
// aplica a cor salva já no boot e sincroniza com disco no desktop
if (typeof window !== "undefined") {
    (0, theme_1.applyAccent)(exports.useSettings.getState().accent);
    if (desktop_1.desktop?.settingsLoad) {
        void desktop_1.desktop.settingsLoad().then((saved) => {
            if (saved && typeof saved === "object") {
                exports.useSettings.setState((s) => ({ ...s, ...saved }));
                if (saved.accent && typeof saved.accent === "string") {
                    (0, theme_1.applyAccent)(saved.accent);
                }
            }
        });
    }
}
