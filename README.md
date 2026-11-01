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

## 🖥️ Desktop (Electron) — build encadeado

```bash
# Uma vez por clone (web + desktop):
npm install
npm --prefix desktop install

# AppImage testável (Linux) — 1 comando, cadeia inteira:
npm run build:desktop        # sync-version → next build → sync-www → electron-builder

# Outras plataformas:
npm run build:desktop:win    # NSIS installer
npm run build:desktop:mac    # DMG
```

A cadeia é **fail-loud por projeto**: `scripts/sync-www.mjs` aborta o build (antes
de empacotar) se o export do site estiver vazio, se `version.json` não existir, ou
se a versão do site divergir da versão de `desktop/package.json` — as duas causas
raiz conhecidas da *tela cinza* e do *loop de "update disponível" a cada boot*.
O resultado sai em `desktop/release/` (AppImage + `latest-linux.yml`).

---

## 🌉 Modo Ponte — adaptação do ponte-local

O **Modo Ponte** (conecte a IA que você já usa, sem API key) adapta o modelo do
[ponte-local](https://github.com/MicaelSanPedro/ponte-local) de **MicaelSanPedro**
(MIT © 2026): o transporte (relay + poller de saída só, tokens por pareamento,
fila com lease, fresh no religamento) é o molde original; a superfície mudou por
decisão de produto — **as 21 ações de arquivo e o `run_command` do original foram
substituídos pela superfície de edição do app** (as tools do registry, com gates,
plano e reversão). A LICENSE íntegra acompanha em
[`docs/licenses/ponte-local-LICENSE`](docs/licenses/ponte-local-LICENSE) e o
crédito é visível no produto (painel do Modo Ponte e hub de Modelos & APIs).

---

## 📁 Pasta do Agente — uma pasta do seu PC, por concessão sua

O GalaxyCut nunca varre seu disco. A **Pasta do Agente** é **UMA pasta** que
você concede pelo chat (`/pasta` → diálogo nativo de escolha de pasta) e pode
revogar quando quiser — a concessão vive só na sessão (nada persiste em disco)
e o agente **nunca** escolhe caminho algum; quem aponta é você, no diálogo.

Com a pasta concedida o agente:

- **Vê** a mídia de lá (banco de poses, gameplay, take de voz): nomes com
  subpasta e tipo, até 4 níveis e 2.000 arquivos — o **nome do arquivo é
  contrato** (um banco de poses nomeado por frase funciona assim);
  arquivos que não são mídia ficam **invisíveis** (só a contagem, sem nomes);
- **Importa** direto pra biblioteca do projeto **com medição real** de duração
  e dimensões (`pasta_import_media` com os `rel_paths` da listagem);
- **Grava** o resultado do trabalho numa subpasta dedicada
  `<sua-pasta>/galaxycut/` — roteiros `.md`, mapas de edição, notas — e o
  **export do projeto aponta pra lá por padrão** (o diálogo de export abre na
  subpasta; vídeo, GIF, SRT, o que você exportar sai no lugar que você escolheu).

Fronteiras de propósito: nada é executado, nada fora de `galaxycut/` é escrito,
sobrescrever pede confirmação explícita, e a **ponte externa não conhece a
pasta** — as 4 tools (`pasta_status`/`pasta_list_media`/`pasta_import_media`/
`pasta_export_file`) são internas do cérebro do app. A especificação completa
vive em [`docs/spec-t60-pasta-agente.md`](docs/spec-t60-pasta-agente.md).

---

## 👁️ Os Olhos do Agente — a IA edita VENDO o vídeo

O relatório de QA visual (`timeline_audit_visual`, 8 checks) **ensina com
endereço** — e desde a t64 cada achado traz um `capture_address`
(`clipId@segundos`). A IA (a externa do Modo Ponte, que tem olhos
multimodais) passa esse endereço pra `timeline_capture_frame` e **recebe o
frame daquele momento** (JPEG ≤640px, ≤64KB, decodado do **arquivo fonte em
disco** no processo main — os mesmos codecs do preview) no campo `bulk` do
resultado. O loop de trabalho vira regra, não promessa:

```
timeline_audit_visual → para cada achado: timeline_capture_frame
(capture_address) → VEJA o frame → corrija → timeline_audit_visual (re-audit)
```

Fronteiras de propósito: a tool é **read-only** (fora das mutantes), o frame é
do **fonte** (não da composição renderizada — o que senta em cima continua
descrito pelo relatório medido), e o custo fica **sob controle por
construção**: 8 decodes por janela de 180s (cache em disco não conta — mesma
fonte+tempo = mesmo frame), largura teto de 640px, JPEG teto de 64KB com
qualidade adaptativa (0,82 → 0,62 → 0,45 antes de recusar ensinando). O
cérebro interno do app lê só `summary`+`data` — o base64 viaja **apenas** no
canal da ponte externa (`bulk`), nunca no contexto do LLM interno. A
especificação completa vive em
[`docs/spec-t64-olhos-agente.md`](docs/spec-t64-olhos-agente.md).

---

## 🎬 Pacote Cinema — o vocabulário de cinema no motor que já é nosso

O decreto "editor nível marvel" virou produto por rodada (r16), em três
camadas — tudo **determinístico** (função pura de `(spec, t)` ou de
`(type, p, W, H)`: a prévia e o export desenham pela MESMA função):

- **7 overlays de motion** (catálogo 16→23): `cinema_lower`,
  `comment_card`, `follow_cta`, `music_card`, `post_card`,
  `anamorphic_flare`, `liquid_glass` — cards sociais e look cinema com a
  física herdada do codeLayer (intensity/easing/direction/countTo).
- **8 transições/câmera** (vocabulário 9→17): `whipPan` (corrida 1,5× com
  smear de 8 fatias), `dollyZoom` (Vertigo — sujeito invariante, fundo
  escala), `beatFreezeCut` (ramp → freeze + flash → hard cut com punch),
  `dissolveFilm` (dither Bayer progressivo), `pushUp` (shove com
  overshoot), `radial`, `scalePunch` (blow-up 2,5×), `blurCross`.
- **Export de confiança**: loudness **-14 LUFS integrado (BS.1770-4)**
  medido no mix inteiro com clamp de pico aproximado (sample-peak com
  margem — o relatório diz exatamente o que aplicou), e **presets por
  plataforma** (TikTok/Reels/Shorts/YouTube/Universal) que calibram
  tamanho, bitrate e a **zona morta do rodapé em px** — o QA visual
  (`a2.safe`) acusa legenda invadindo o território que a UI da plataforma
  come.

A IA alcança tudo por skill: `cinema-arsenal` (os 15 blocos por nome com o
spec textual) e `shorts-regua-de-mercado` (duração×conclusão, hook de 1s,
pacing, zonas mortas — a régua de mercado do short-form). A coreografia foi
adaptada quadro a quadro do **HyperFrames** (HeyGen, Apache-2.0) — adaptação
com atribuição em [`NOTICE.md`](NOTICE.md), implementação independente em
Canvas 2D. Especificação:
[`docs/spec-r16-pacote-cinema.md`](docs/spec-r16-pacote-cinema.md).

---

## 🤖 A Ponte Autônoma — o dono pede, a IA monta (t65)

O campo provou os 6 furos da autonomia (o dono: *"o app não está autônomo,
eu tenho que fazer tudo"*) e a rodada 17 curou todos na ponte:

- **`timeline_add_clip` (a 59ª tool)** — a IA **monta** mídia da sessão na
  timeline: resolve pelo nome, deriva a faixa pelo tipo (vídeo→V1,
  imagem→V2, áudio→A1) e posiciona **sem empilhar** (ponto ocupado → vão
  livre mais próximo, com nota). Incompatibilidade tipo↔faixa = recusa que
  ensina. Entra na ponte externa sozinha (lista viva).
- **Import por caminho** — `media_import_local_folder` agora lê o
  `folder_path` **dentro da concessão da Pasta do Agente** e importa com
  medição real (duração/dimensões) e tipo derivado da extensão — o mp3 nunca
  mais vira "vídeo". O diálogo nativo só abre com `use_dialog: true`
  (explícito, nunca surpresa).
- **A resposta do dono chega INTEIRA** — os cards de clarificação da ponte
  viram evento estruturado no `ponte_get_context` (sem truncagem), e nunca
  mais disparam o "Nenhum modelo configurado" no cérebro errado.
- **O plano-fantasma morre** — plano de sessão morta é revalidado na primeira
  mutação: alvo evaporado → recusado UMA vez com pedido de re-proposta.
- **O contexto não mente pra ponte** — as dicas da seção da pasta são
  filtradas pela lista viva de tools proibidas: a IA externa só recebe
  recomendação do que a ponte liberta.
- **Jobs visíveis 10-em-10** — transcrição e export reportam progresso
  quantizado (a régua do dono) no `ponte_status`, e o resultado que conclui
  **depois** do teto de segurança fica **preservado** no job marcado `late`
  (o limbo do #158 morreu).

Especificação: [`docs/spec-t65-ponte-autonoma.md`](docs/spec-t65-ponte-autonoma.md).

---

## 🎚️ Tracks Certos — a faixa certa, a barra que nasce, o ouvido que acha a voz (t67)

O campo da v1.6.0 provou as 6 feridas de **faixas** (o dono: *"o áudio entrou
na camada errada, ficou na V1"* / *"criar nova barra de timeline de alguns dos
V1, V2… se precisar"*) e a rodada 17 fechou a autoridade completa da barra:

- **O drop da UI roteia por tipo** — inserir mídia pela aba Mídia segue a
  MESMA régua da tool (`mp3 → A1`, `png → V2`, `mp4 → V1`), posiciona sem
  empilhar e o clipe nasce com `mediaKind` sempre. O "mp3 anexado após o
  vídeo na V1" morreu no nascedouro.
- **`timeline_update_clip` ganha `track`** — a IA **arruma a camada** (move o
  clipe entre faixas, com guarda de compatibilidade por categoria e recusa
  que ensina).
- **`timeline_add_track` (a 60ª tool)** — a barra que ainda não existe nasce:
  `video → V3`, `audio → A3` (faixa de SFX dedicada),
  `text → T2`. As faixas extras aparecem na UI, viajam pro export com
  kind/nome corretos e **sobrevivem ao restart** (persistência t62 v2 —
  registros v1 continuam lidos intactos).
- **`timeline_update_track` / `timeline_remove_track` (61ª/62ª)** — mute,
  hide e rename por atribuição declarada; remoção COM GUARDA (faixa com
  clipes exige `remove_clips: true` explícito — destrutivo auditável; a
  espinha de 5 não se apaga). Toda operação da barra da UI tem caminho por
  ferramenta ou recusa honesta documentada (o princípio ratificado).
- **O ducking acha a voz** — um clipe portador de voz (t61) NUNCA é música
  pro algoritmo: o veto roda dentro do filtro e o resultado declara quem foi
  defendido. O *"nenhum trecho de fala detectado"* com a voz a −11.3 LUFS
  morreu.
- **O insertBroll resolve o que baixou** — causa raiz curada na fonte (o
  snapshot velho do closure) + resolução unificada por nome (a mesma do
  `timeline_add_clip`); e o **zoom estica o piso pra 40** (logo paisagem
  cabe na zona de topo da skill — régua única entre tool e export).

Especificação: [`docs/spec-t67-tracks-certos.md`](docs/spec-t67-tracks-certos.md)
— com o **apêndice de lacunas de autoridade** (o princípio ratificado virando
fila organizada, não surpresa de campo).

---

## 🔊 A Prévia Canta — o dono OUVE o que a IA montou, sem exportar (t70)

O campo da v1.6.0 gritou (o dono: *"não to conseguindo ouvir NENHUM som do
app"") e a A2 provou com endereço: o Bridge Mode tinha **um único `.play()`**
— o `<video>` do clipe V1. Voz, música e SFX **nunca tocaram** na prévia; o
E2E Dynamic Shorts (voz + música + legendas, sem vídeo V1) era uma timeline
estrutural **muda**. A régua de ouro da R18: **a prévia é o ouvido do dono**,
como a UI é a janela dele.

- **A física do editor real, espelhada** (`harnessPreviewAudio.ts`): pool de
  `<audio>` **por clipe** (nasce e morre com o clipe), `expected =
  (t − start) × speed`, `playbackRate` por velocidade, drift `0.6` salto
  duro / `0.08` micro-ajuste / `0.03` nominal — as MESMAS constantes do
  `playback.ts`. Uma verdade só.
- **O ganho é o t48 de verdade**: `(volume ?? 1) × envelope de ducking`
  (`buildClipEnvelope`/`evalGainPoints` — a MESMA lib do export,
  *preview ≡ export por construção*), aplicado pela MESMA cadeia WebAudio do
  editor. `track.muted` e o mute da UI (agora **mute mestre** da prévia)
  zeram. O `<video>` do V1 é **adotado** pelo motor — o volume REAL do clipe
  de vídeo manda nele também.
- **O relógio mestre único** substituiu as duas engrenagens desconectadas
  (a que derivava do `v.currentTime` multiplicando onde o editor divide, e o
  walker que só nascia com o `<video>` desmontado — clipe de vídeo que
  terminava **congelava** a prévia com `isPlaying=true`): o líder é o
  elemento tocando (o relógio trava no hardware de som), sem líder avança
  por dt, o fim **para** no fim, e a prévia canta o tempo inteiro — com ou
  sem vídeo.
- **Fronteiras honestas espelhando a ponte**: clipe sem mídia na biblioteca
  não canta (o export avisa, a prévia cala), código/legenda são mudos por
  natureza, faixa desconhecida cala, e a guarda `el.ended` (com causa: no
  harness `speed > 1` consome o arquivo antes do fim do clipe) impede o
  replay em loop do arquivo morto. Zero tools novas — o registry segue 62.

Especificação: [`docs/spec-t70-previa-canta.md`](docs/spec-t70-previa-canta.md)
— com o espelho ponto a ponto da física e as diferenças do editor declaradas
por causa.

---

## 🔉 Melhorador de Áudio — a cadeia do dono na mão da IA (t71)

O dono pediu (R18, ratificado): *"quero que o melhorador de áudio **o agente
mesmo possa executar**, copie somente a arquitetura do que esse melhorador
faz do galaxycut"*. A resposta é a **63ª tool** — e a morte de duas verdades
que o campo mediu:

- **`audio_enhance_voice` (a 63ª tool)** — o caminho PRIMÁRIO: a IA executa
  por comando, no molde da `audio_normalize_loudness` (t48). Sem `clip_id`
  melhora **todos os clipes de voz** da timeline (a régua t61 — a mesma
  fonte de PCM do ducking; trilha `music_*` e SFX `sfx_*` poupados);
  `enabled: false` desliga (o gesto completo na mão da IA — o estado do
  campo, não um parâmetro de estúdio). Idempotente, com nota honesta do que
  a cadeia fez em cada clipe.
- **A arquitetura é EXATA e TRAVADA** — "nada além, nada a menos":
  `highpass 85Hz` (corta o ruído grave) → `compressor −24dB/knee 14/ratio
  3.5` (suave) → `limitador −1.5dB/20:1` (não deixa estourar) → `makeup
  1.2×` (+20%). Os valores vivem na constante **`ENHANCE_CHAIN`** (lib pura
  `audioTools`) — a fonte ÚNICA que o motor da sessão E o export offline
  consomem.
- **O export offline lê o MESMO campo** — a cura da segunda verdade: o
  caminho DOMINANTE de export misturava áudio cru (só a prévia e o fallback
  realtime aplicavam a cadeia). Agora o `renderAudioMix` monta os nós reais
  (highpass → compressor → limitador → makeup) na MESMA ordem do grafo da
  sessão para cada clipe com `enhance` — **o toggle do Inspector do editor
  real também passa a valer no export**.
- **O carry da ponte** — `HarnessClip.enhance` viaja pro `Clip` real no
  MESMO molde do `volume`/`ducking` (t48); a ponte externa ganha a tool por
  **derivação viva** (editing 57→58).
- **O toggle humano é conveniência** — `ClipPropertiesPanel` → seção Mídia →
  "Melhorar áudio" (o nome do editor original), 1 clique lendo/escrevendo o
  MESMO campo da tool — nunca duas verdades.

Especificação: [`docs/spec-t71-melhorador-audio.md`](docs/spec-t71-melhorador-audio.md)
— com o apêndice de lacunas da frente de áudio e os defaults registrados com
causa (inclusive o MUTATING que fica 21: a família de áudio nunca teve gate).

---

## 🗄️ Mídia Durável — a biblioteca que renasce + o autosave silencioso (t78)

O dono fechou o app pra dormir e voltou no dia seguinte: *"não tinha mais
**nenhuma mídia** no app... na timeline ainda tava tudo, mais ficou sem
mídia. tinha que ter **autosalve de tudo** que faz (sem ficar aparecendo
'salvando... salvo')"*. A timeline sobrevivia (t62), a **biblioteca vivia em
estado React** e morria no restart junto com os `blob:`. A cura ataca a raiz
e os dois estratos:

- **A cópia durável na entrada** — todo `addMedia` (tool do agente, painel
  Mídia, mídia da criação) agenda uma cópia pro **`media/` do projeto** via
  IPC `project:ensure-media` (`~/Documentos/GalaxyCut/Projetos/…` — a infra
  que já existia). `sourcePath` = cópia barata (`copyFile` no main);
  blob puro = bytes do File registrado, com **teto honesto de 512 MB**
  (gameplay de horas não atravessa a ponte — nota no worklog, a edição
  **nunca** bloqueia). `durableId` determinístico = re-entrada idempotente.
- **O registro v3: clips + tracks + MÍDIA no mesmo save** — o store t62
  ganha o campo `media` (o índice da biblioteca: `id/name/kind/duration/
  localPath/originalPath`). v1/v2 seguem **lidos intactos**. O `diffMediaIndex`
  da lib pura **mata o churn**: salvamento-sem-mudança não regrava (o
  `savedAt` não re-aniversa).
- **O restore que re-ata de verdade** — no mount, o índice é lido e os
  **objectURLs renascem dos arquivos duráveis** (`project:read-media`,
  guardado no main: só lê dentro de `<Projetos>/<proj>/media/`, com peneira
  de extensão). A biblioteca alimentada dispara o **efeito reativo t62/C3
  que já existia** — os órfãos re-atam sozinhos, zero máquina nova. Com o
  `localPath` real no item, o remap re-ata os clipes **e o `capture_frame`
  volta a ver** (a t72 morta pela raiz). Arquivo sumiu = órfão honesto com
  causa no worklog.
- **O autosave é SILENTE** — a palavra literal do dono: **zero** indicador de
  "salvando/salvo". Só um **badge discreto (8s) em caso de FALHA** de
  gravação — honestidade > silêncio (a sessão segue viva em memória).
- **Web sem desktop**: durabilidade OFF honesta (nota no worklog) — o
  localStorage da timeline segue funcionando como sempre.

Especificação: [`docs/spec-t78-midia-duravel-autosave.md`](docs/spec-t78-midia-duravel-autosave.md)
— com o apêndice A1 do A1 (o fold da t72 com causa, o exame bytes×sourcePath,
o design fino das decisões com default).

### 👁️‍🗨️ O fold: os olhos voltam no restore (t72 → t78)

A cura v3 só beneficia saves v3; os **saves v1/v2 que já existem** nas
máquinas do dono não têm índice. A **cascata de 4 canais** do
`timeline_capture_frame` (a t72, absorvida como defesa-em-profundidade)
abre os olhos exatamente aí: o fonte em disco resolve na **ordem exata do
remap t62** — `blob:` vivo com caminho → **a ÂNCORA do save**
(`mediaLocalPath`) → `mediaName` → `name` (a semântica do
`resolveMediaByName` t65/t67: homônimos = ambiguidade declarada). O fluxo do
campo: órfão → o dono re-importa pelo seletor (nasce blob sem caminho) → o
remap re-ata **preservando a âncora** → a capture resolve pelo canal
`clip-path` com `healed=true` → `ctx.patchMedia` **compartilha a descoberta**
(o item ganha o caminho uma vez; o save seguinte ancora fresco). O summary
conta a história ("fonte re-atacado pela ÂNCORA do save") e as recusas
**ensinam** o gesto de voltar pro disco.

Especificação: [`docs/spec-t72-olhos-restore.md`](docs/spec-t72-olhos-restore.md)
— com a nota de re-ancoragem do fold e o apêndice de alternativas examinadas.

---

## 🔒 License & Repository

- **Repository**: Private (`lucasgabrieldevgg/galaxycut-ai`)
- **Author**: Lucas Gabriel
