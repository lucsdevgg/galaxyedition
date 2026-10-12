# 🌌 GalaxyCut AI — Autonomous Agentic Video Editor

> **The first native video editor built from the ground up for Autonomous AI Agents and Content Creators.**

---

## 🏛️ Architecture & Core Pillars

GalaxyCut AI transforms video editing from manual timeline dragging into a **collaborative co-creative partnership with autonomous AI Agents**.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              GALAXYCUT AI                                   │
├──────────────────┬──────────────────┬──────────────────┬────────────────────┤
│ 1. Agent Engine  │ 2. Style DNA     │ 3. Deep Memory   │ 4. Co-Pilot UI     │
│ (46 MCP Tools &  │ (Reverse Video   │ (Hierarchical    │ (Realtime Thinking,│
│  Sub-Agents)     │  Engineering)    │  Worklogs)       │  Human Takeover)   │
└──────────────────┴──────────────────┴──────────────────┴────────────────────┘
```

---

## ✨ Key Features

### 👑 1. Lead Video Director Agent (*GalaxyCopilot*)
- Driven by a strict, English-based Master System Prompt guaranteeing deterministic execution, frame-accurate motion graphics, and creative discipline.
- **Interactive Briefing Protocol**: Asks structured clarifying questions upfront (aspect ratio, pacing, subtitle preferences, export target) with single-click options AND free-text custom inputs.

### 👥 2. General-Purpose Sub-Agent Task Delegation (`subagent_delegate_task`)
- **`research_script`**: Long-form footage analysis, key takeaway extraction, and hook generation.
- **`motion_graphics_coder`**: Frame-accurate TSX / Canvas generation (animated charts, maps, lower-thirds).
- **`sound_designer`**: Dynamic soundtrack curation, impact SFX triggers, and voice auto-ducking.
- **`vision_reviewer`**: Keyframe inspection, facial tracking for 9:16 reframing, and visual readability.
- **`audio_transcriber`**: Word-level timestamp synchronization and stem separation.

### 🎨 3. Video-as-Code & Remotion Integration
- Generates dynamic motion graphics in React/TSX or Canvas using discrete frame interpolation (`interpolate()`) and spring physics (`spring()`).
- Instant 0ms pre-render timeline preview in Web Workers without waiting for MP4 rendering.

### 🧬 4. Style DNA Engine (Reverse Engineering & Style Transfer)
- Extracts pacing curves, shot boundary intervals (SBD), audio loudness envelopes, SFX triggers, and subtitle styles from finished YouTube/MP4 reference videos into structured `style_dna.json`.
- Exports user project DNA with creator intent notes for automated replication across future projects.

### 📁 5. Persistent Worklogs in Subfolders (`.galaxycut_agent/`)
- Hierarchical session persistence:
  - `01_goal.md`: Master creative brief.
  - `02_rough_plan.md`: Storyboard and narrative arc.
  - `03_execution.log`: Append-only tool invocation history.
  - `04_decisions.md`: Explanations of editorial choices.
  - `05_pending_tasks.md`: Dynamic task checklist.
  - `snapshots/`: Full timeline state snapshots for instant zero-loss rollbacks.

### 🎮 6. Real-Time Co-Pilot & Human Takeover
- Floating takeover pill: Touching or adjusting the timeline automatically pauses the AI (`⏸️ Controle Manual Ativo`).
- Resuming the AI (`▶️ Retomar IA`) computes a deterministic diff of human edits, updates the worklog, and continues seamlessly.

### 🚀 7. Total Export Hub (8K to 480p)
- **Resolutions**: 8K Ultra HD (7680x4320), 4K, 2K, 1080p, 720p, 480p, and custom dimensions.
- **Framerates**: 24 fps (Cinema), 30 fps (Web), 60 fps (Fluid), 120 fps.
- **Codecs**: MP4 (H.264), H.265 / HEVC, Apple ProRes / MOV, WebM (VP9/AV1), MKV, Audio only (MP3/WAV 24-bit).

---

## 🛠️ Quick Start

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Run typecheck
npm run typecheck

# Production build
npm run build
```

---

## 📱 Versão Android (v1.5.0)

O GalaxyCut AI roda como app nativo Android: o mesmo export estático do Next.js
empacotado com **Capacitor 7** (WebView Chromium), com a ponte `window.galaxyDesktop`
implementada pelo plugin Filesystem — projetos, ajustes e exports persistem como no
desktop Linux (em `GalaxyCut/projects`, `GalaxyCut/settings.json` e `GalaxyCut/exports`).

### Requisitos

- JDK 17+ (usado: OpenJDK 21)
- Android SDK: platform 35 + build-tools 35.0.0 (`ANDROID_HOME` configurado)
- Node 18+

### Build do APK

```bash
# 1. build web estático (pasta out/)
npm run build

# 2. sincroniza no projeto Android
npx cap sync android

# 3. gera o APK de debug
cd android && ./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

Para release assinado: `./gradlew assembleRelease` com seu `keystore.properties`.

### Configuração

- `capacitor.config.ts` — appId `ai.galaxycut.app`, WebView 94+ (WebCodecs do motor de mídia)
- `android/variables.gradle` — minSdk 26 (Android 8.0+), target/compile 35
- Permissões de mídia (READ_MEDIA_*) e microfone já declaradas no manifest

---

## 🔒 License & Repository

- **Repository**: Private (`lucasgabrieldevgg/galaxycut-ai`)
- **Author**: Lucas Gabriel
