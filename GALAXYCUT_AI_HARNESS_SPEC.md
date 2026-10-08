# 🌌 GalaxyCut AI — Autonomous Video Agent Harness & Workstation

**GalaxyCut AI** is a next-generation autonomous AI Agent Harness and Workstation for programmatic video editing, motion design, and audio post-production. It combines a high-level Agent Command Center with deep reasoning, deterministic tool execution (MCP JSON-RPC 2.0), code-to-video synthesis (Remotion & HyperFrames), style reverse engineering, and hierarchical session memory with 1-click snapshot rollback.

---

## 🏗️ System Architecture

```
┌────────────────────────────────────────────────────────────────────────┐
│                        GALAXYCUT AI HARNESS TOP NAV                    │
│   [Model: Claude 3.7 / GPT-4o / Gemini 2.0 / DeepSeek R1] [Thinking: ON]  │
│   [⚡ Harness] [⏱️ Timeline as Code] [💻 Remotion] [🧬 Style DNA] [📋 Memory] [🖥️ CLI] │
└────────────────────────────────────┬───────────────────────────────────┘
                                     │
     ┌───────────────────────────────┴──────────────────────────────┐
     │                                                              │
┌────▼───────────────────────────────────┐    ┌─────────────────────▼─────────────────────────┐
│        AGENT COMMAND CENTER            │    │            LIVE PREVIEW & TIMELINE            │
│                                        │    │                                               │
│ 1. Deep Thinking Chain-of-Thought      │    │ • Dual-modality Realtime Preview Canvas       │
│    (Collapsible live reasoning stream) │    │   (16:9, 9:16 Shorts, 1:1, 4:5, 21:9 Ultra)  │
│ 2. Interactive Briefings               │    │ • Transport Bar with Millisecond Precision   │
│    (Chips + Custom Free-Text Input)    │    │ • Multi-Track Visual Timeline Strip           │
│ 3. Tool Telemetry Cards (JSON-RPC)     │    │   (Video, Remotion Motion, Subtitles, Audio,   │
│    (Parameters, return status, timing) │    │    SFX with zero-stutter playback)            │
│ 4. Sub-Agent Delegation Monitor        │    │ • Media Pool & Asset Bin                     │
└────────────────────────────────────────┘    └───────────────────────────────────────────────┘
```

---

## 🧩 Core Workstation Modules

### 1. ⚡ Agent Task Runner & Deep Thinking Scratchpad (`AgentCommandCenter.tsx`)
- **Real-Time Reasoning Stream**: Expandable Chain-of-Thought scratchpad showing the model's step-by-step editorial reasoning (silence detection cutoffs, pacing decisions, audio ducking thresholds).
- **Non-Blocking Briefings**: Dynamic interactive options with both quick chips and free-text inputs for custom instructions.
- **Visual MCP Tool Cards**: Real-time telemetry displaying parameters, execution time, and JSON returns for all tools (`shot_boundary_detect`, `whisper_transcribe`, `cut_timeline`, `remotion_code_gen`, `smart_audio_ducking`, `color_grade_lut`, etc.).

### 2. ⏱️ Timeline as Code (`TimelineCodeView.tsx`)
- Dual-mode multi-track visual editor and synchronized JSON-RPC 2.0 representation.
- Direct JSON-as-Code editing allowing the Agent or the user to modify clip metadata, keyframes, transitions, and audio curves programmatically.
- Zero audio stuttering / buffer flushing during timeline needle scrubbing.

### 3. 💻 Remotion Code Studio (`RemotionCodeStudio.tsx`)
- Programmatic React/TSX video composition powered by Remotion and HyperFrames rules.
- Live canvas renderer for spring animations (`spring()`, `interpolate()`), kinetic typography, glowing lower-thirds, and progress bars.
- 1-Click insertion into the active multi-track timeline as an editable code component.

### 4. 🧬 Style DNA & Reverse Engineering Engine (`StyleDnaStudioModal.tsx`)
- Analyze YouTube reference URLs (`ytgrap` / frame extraction) or uploaded videos to reverse-engineer creator editing styles (MrBeast pacing, Hormozi kinetic text, documentary LUTs, SFX density curves).
- 1-Click style transfer applying cuts, BGM ducking, and color grading across the entire timeline.

### 5. 📋 Hierarchical Session Memory & Worklogs (`SessionWorklogViewer.tsx`)
- Dedicated file tree explorer inspecting `.galaxycut_agent/sessions/<session_id>/`:
  * `goal.md`: Master high-level goal and criteria.
  * `plan.md`: Step-by-step roadmap maintained by the Agent.
  * `execution.log`: Chronological MCP tool calling trace.
  * `decisions.md`: User briefing responses and design preferences.
  * `timeline_snapshots/`: Deterministic 1-click rollback checkpoints.

### 6. 🖥️ Interactive CLI & Terminal Console (`TerminalConsole.tsx`)
- In-app terminal for system commands, ffmpeg codec inspection, `ytgrap` reference downloader, and WASM runtime status.

### 7. 🌐 Universal Model Hub & Search (`ModelHubModal.tsx`)
- Live search and filter across the complete model catalog:
  - **OpenAI**: GPT-4o, GPT-4o mini, o1, o3-mini
  - **Anthropic**: Claude 3.7 Sonnet (Hybrid Thinking), Claude 3.5 Sonnet, Claude 3.5 Haiku
  - **Google Gemini**: Gemini 2.0 Flash, Gemini 2.0 Pro, Gemini 1.5 Pro
  - **DeepSeek**: DeepSeek R1, DeepSeek V3
  - **Groq**: Llama 3.3 70B Versatile, DeepSeek R1 Distill 70B
  - **Mistral**: Mistral Large 2, Codestral
  - **OpenRouter & Ollama**: Local and customized open-source models

---

## 📦 Distribution & Packaging

- **Linux AppImage**: `desktop/release/GalaxyCut-AI-1.0.0.AppImage`
- **Gear Lever Integration**: Compliant `.desktop` specification (`Icon=galaxycut-ai`, `Exec=galaxycut-ai %U`, Categories: `AudioVideo;Video;AudioVideoEditing;Recorder;`).
- **Portable Tarball**: `desktop/release/GalaxyCut-AI-1.0.0-linux-x64.tar.gz`
- **Checksums**: Verified SHA-512 in `desktop/release/latest-linux.yml`.
