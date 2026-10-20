# t28 — Research Spike: o Substrato (medição final)

> Unidade: t28 (research spike) · Autor: A1·Arquiteto · Base medida: `agZ/fase-1` @fc9f41f
> Data: 21/10/2026 · TAREFA id `1a156f99915-a1` · DIRETRIZ id `mvh2mabor83jm` (código liberado)
> Método: leitura direta endereço por endereço (rg + arquivo aberto), re-medida NA base corrente —
> o diagnóstico original foi publicado na 651a265, re-conferido na 398909e e re-medido na fc9f41f
> (t33/t34/t30 andaram: 49 tools, 25 efeitos, `subtitle_apply_preset` virou REAL).
> Companion: `docs/research/fase1-bases-e-referencias.md` (doc-base do líder, era v1.4.4).

## §0 Sumário executivo (vereditos)

| Frente | Veredito | Base |
|---|---|---|
| t28-a useChat×IPC | **DESCARTAR com prova escrita** — tudo que o hook promete já é nativo no runtime renderer-side | §1 |
| t28-a truncation | **SOBREVIVE** — vira lib pura de rolling summary na fila Fase 1.5 "Copiloto v3" | §1.3 |
| t28-b etro | **DESCARTAR** — duplicaria o motor nativo de timeline/render que já é produção | §2.5 |
| t28-b ffmpeg.wasm | **DESCARTAR por ora** — ~25-32 MB no binário e NENHUMA das 4 tools precisa dele | §2.5 |
| t28-b WebCodecs | **ADOTAR a metade que falta** — só `VideoDecoder` (rg=0 em src/), e só se t39 precisar de análise visual frame-a-frame | §2.3 |
| t28-b as 4 honest-fail | **Implementáveis com ZERO dependência nova** — o substrato já existe; implementação vira **t39** (pós-v1.5.0) | §2.4 |
| t28-c ponte seed | **GO por inteiro** — poller host lib pura + round-trip REAL em Node + wire estrutural ipcMain/preload | §3 |

A frase que resume o spike: **as 4 tools honest-fail não esperam um pipeline novo — esperam
que alguém ligue o que o motor já desenha.** O render único (preview = export, `drawFrame`)
já sabe aplicar 25 efeitos, props nativas de cor por `ctx.filter`, legenda com estilo, imagem
posicionável e texto queimado; o WebCodecs já vive no export (`VideoEncoder`); o áudio já
decodifica de verdade (`decodeAudioData`); o word-sync já é real (`generateWordSync`). O que
não existe é o MAPEAMENTO tool→primitiva — matemática e ligação de gramática, não pipeline.

---

## §1 t28-a — useChat × IPC: DESCARTADO com prova escrita

### 1.1 O que o hook do AI SDK 5 prometia (doc-base §2)

`useChat` oferece: streaming UI com stop/erro/estado, loop multi-step, tool-render pronto.
O doc-base mandava: spike de 1 dia; "se a UX de streaming/stop/tool-render ganhar visivelmente,
ADOTAMOS; se der atrito com IPC, descartamos com a prova escrita".

### 1.2 O que a medição achou (a prova escrita)

Cada promessa do hook já tem implementação REAL no runtime renderer-side BYOK:

- **stop** — `AgentCommandCenter` aborta o turno via runtime (`abort()`); o AbortSignal
  NÃO cruza o IPC (t11) — o `netFetch` único (t19, `netFetch.ts:41-56`) resolve com corrida
  no renderer entre a bridge e o abort do caller + timeout em dupla camada (main aplica
  `AbortSignal.timeout` em `desktop/main.js:866-868`);
- **tool-render** — cards de tool `running→success/failed` com `durationMs` REAL por
  chamada; a ponte t30 (commit 4) provou que o turno EXTERNO usa os MESMOS cards;
- **erro/estado** — outcomes mapeados no `chatWithTools` (erro/timeout/abort distintos,
  t18/t20) e HUD de uso por `subscribe` (t20: chip + painel "Uso & Custo");
- **pensamento real** — eventos de reasoning do modelo fluem nativos (t21
  `onModelThought`, blocos thinking por protocolo);
- **a barreira estrutural segue de pé** — streaming exigiria SSE em toda a stack de
  IPC (`llmClient` negocia `stream:false`), e `useChat` assume rota Next.js — nosso
  runtime é renderer-side com fetch IPC. Migrar = reescrever o race t11/t19 inteiro.

### 1.3 O que sobrevive (fila Fase 1.5)

- **Truncation/rolling summary**: `agentRuntime.ts:256` manda `slice(-20)` do histórico
  TEXTO INTEIRO — sem resumo, sem orçamento. O catálogo completo de skills entra no prompt
  todo turno (`systemPrompt.ts:141-144`, agora com derivação viva t34). A lib de rolling
  summary (pura, provável em Node) vira item da fila **Fase 1.5 "Copiloto v3"** — o
  `projectContextBuilder` (t23) já prova o padrão de budget por seção.
- **SSE/streaming**: tarefa PRÓPRIA da Fase 1.5 (toca o race do t11 inteiro).
- Ambos registrados em `docs/roadmap.md` §FASE 1.5 neste mesmo commit, como a DIRETRIZ pediu.

---

## §2 t28-b — o substrato das 4 honest-fail (a grande descoberta)

### 2.1 A base que JÁ existe (endereço por endereço, base fc9f41f)

| Substrato | Endereço | Estado |
|---|---|---|
| Render ÚNICO preview×export | `src/lib/editor/render.ts` (`drawFrame`; header: "preview e exportação usam a mesma função") | produção |
| 25 efeitos nativos | `types.ts:201-226` (`EffectType`) + `EFFECT_CATALOG:248` + render `applyPostEffects:248` (cases até :506+, ex. `tealOrange:437`) | produção |
| Props nativas de cor no clipe | `types.ts:349-356` (`brightness/contrast/saturation/blur/hue/sepia/grayscale`) → `render.ts:221-231` (`buildEvaluatedFilter` → `ctx.filter`) | produção |
| Clip visual posicionável | `types.ts:333-346` (`x/y/scale/rotation/opacity`) + `ClipKind` inclui `image` (`types.ts:2`) | produção |
| Texto com estilo queimado | `types.ts:364` (`text?: TextProps`) + `render.ts:877` (`drawTextLayer`); presets visuais de legenda REAIS desde t34 | produção |
| WebCodecs ENCODER | `src/lib/editor/exportEngine.ts:55` (probe `VideoEncoder`+`VideoFrame`), `:107` (`isConfigSupported`), `:424` (`new VideoEncoder`) | produção |
| WebCodecs DECODER | **`rg 'VideoDecoder' src/` = ZERO** — o único elo do pipeline visual que não existe | buraco |
| Frame de vídeo real decodificado | `src/lib/editor/media.ts:199-260` — probe com `<video>` + seek + `thumbFromVideo` (canvas `drawImage`, `:323-334`) | produção (thumbnails/probe) |
| Áudio real | `src/lib/editor/wav.ts:81/85/159` (`decodeAudioData` + fallback ffmpeg) e `exportEngine.ts:150` | produção |
| Word-sync real | `toolExecutor.ts:917` (`generateWordSync` — transcrição + clipes de legenda palavra a palavra) | produção |
| Split de clipe real | `timeline_split_clip` (registry, usado pelo plan mode t24) | produção |
| Punch-in real | `visual_apply_punch_in` → `applyPunchIn` (`toolExecutor.ts:294`) — escreve `x/y/scale` | produção (t34 corrigiu o carry `zoomPct→scale` na ponte) |

### 2.2 As 4 honest-fail HOJE (a fotografia honesta, J11)

| Tool | Sitío do honest-fail | Motivo declarado |
|---|---|---|
| `visual_apply_color_grading` | `toolExecutor.ts:295-296` (`mediaAnalysisRequired`) | "color grading (pipeline de render de vídeo)" |
| `audio_match_beat_to_cuts` | `toolExecutor.ts:308` (`mediaAnalysisRequired`) | "processamento/render de áudio (mixagem real)" |
| `visual_add_overlay_sticker` | `toolExecutor.ts:288` (`mediaAnalysisRequired`) | "análise visual dos frames (decodificação de vídeo)" |
| `subtitle_insert_retention_emojis` | `toolExecutor.ts:324` (`subtitleNotImplemented`) | família subtitle visual |

(Familiares no mesmo barco, fora dos 4 nomeados: `visual_inspect_frame`/`smart_blur`/
`auto_reframe`/`insert_broll` :284-292; `audio_insert_sfx`/`ducking`/`stems`/`normalize`
:303-312; `subtitle_highlight_keywords` :323; `style_extract` :330-336. `rg` completo no
FEITO. `subtitle_apply_preset` SAIU deste barco na t34 — agora é REAL :321-322.)

### 2.3 O mapeamento 5/5 que mata o "pipeline novo"

**Grading** (`visual_apply_color_grading`, 5 presets no registry `toolsRegistry.ts:362`):
- `teal_orange` → efeito nativo `tealOrange` (`EffectType`, render case :437) OU props
  `saturation`+`hue` via `ctx.filter`;
- `cyberpunk` → efeito nativo `cyberpunk` (catálogo) + `hue`;
- `warm_cinema` → `brightness`+`saturation`+`sepia` (props nativas :349-356);
- `clean_punch` → `contrast`+`saturation` (props nativas);
- `black_white_high_contrast` → `grayscale:1`+`contrast` (props nativas) — irmão do `noir`.
- **Único buraco genuíno: `.cube` LUT** (`lut_path` no registry). Parse de .cube + aplicação
  per-pixel = matemática pura em Node/canvas (sem dependência). **vira t39** junto com as 4.

**Beat→cuts** (`audio_match_beat_to_cuts`): PCM real já decodifica (`wav.ts:81`); onset
detection = energia RMS por janela + limiar (matemática pura); cortes = `timeline_split_clip`
JÁ REAL. Zero decodificação de vídeo envolvida — o honest-fail é conservador demais.

**Sticker** (`visual_add_overlay_sticker`): clipe `kind:'image'` com `x/y/scale/opacity`
JÁ posiciona (mesma máquina do punch-in); FONTE do PNG: **DECISÃO DO LÍDER — emoji→PNG via
canvas** (auto-suficiente, zero dependência, offline-first; o stock da t36 enriquece depois).
`document.createElement('canvas')` + `fillText` do emoji + `toDataURL` → mídia importável.

**Retention emojis** (`subtitle_insert_retention_emojis`): word-sync real (:917) dá timing
palavra a palavra; a t34 fez `subtitle_apply_preset` REAL (estilo visual + criação de clipes
de legenda); o que falta é o CONTROLE — inserir o emoji no momento da palavra-chave usando
a mesma máquina de clipes de texto. Zero pipeline novo.

### 2.4 t39 — a unidade que promete realidade (pós-v1.5.0)

A DIRETRIZ fixou: **v1.5.0 sai com as 4 honest-fail COMO honest-fail (J11 compliance);
t39 as promete realidade depois** — era do "editor completo", zero dependência nova:
1. grading 5/5 presets → primitivas nativas (acima);
2. `.cube` LUT parse + per-pixel em canvas (o único buraco genuíno);
3. beat_to_cuts: onset math sobre PCM + `timeline_split_clip`;
4. sticker: trilha de imagem + emoji→PNG canvas;
5. retention_emojis: word-sync + máquina de legenda t34;
6. (candidatas da mesma família: `visual_inspect_frame` via `VideoDecoder` se a medição de
   custo justificar — ver §2.5 WebCodecs.)

### 2.5 Vereditos dos candidatos (a parte que o doc-base mandou estudar)

- **etro — DESCARTAR.** Framework de edição programática (timeline, efeitos, export via
  canvas/WebCodecs). Nós JÁ TEMOS timeline real + render único + efeitos nativos + export
  WebCodecs. Adotar etro = segundo motor = formato paralelo = a mentira estrutural que a
  casa não aceita (a mesma régua da emenda corretiva t34: efeito que o render não lê não
  existe). Zero ganho mensurável, custo de manutenção real.
- **ffmpeg.wasm — DESCARTAR POR ORA.** ~25-32 MB no binário (o AppImage v1.4.4 pesa
  109,4 MB — +25-30% de peso) e NENHUMA das 4 tools precisa: grading é `ctx.filter`,
  beat é PCM matemático, sticker é canvas, retention é legenda. No desktop, o ffmpeg
  BINÁRIO já é caminho real via `shell:run` (transcoder/wav fallback). Volta à mesa só
  se t39+ medirem uma necessidade real (ex.: LUT per-pixel pesada ou decodificação de
  codecs exóticos SEM binário instalado).
- **WebCodecs — ADOTAR A METADE QUE FALTA.** `VideoEncoder` já é produção (export). O
  `VideoDecoder` (rg=0) é o único elo novo — e só a família VISÃO precisa dele
  (`visual_inspect_frame`/`auto_reframe`/`smart_blur` frame-a-frame de verdade). É API
  nativa do Chromium (Electron), zero bytes no binário. Decisão de t39: medir custo
  real (configure+decode de N frames) contra o caminho `<video>`+seek já existente
  (media.ts) — que para análise pontual (1 frame) já basta e é o que o probe usa.

---

## §3 t28-c — o seed da ponte: GO por inteiro (provado em código)

A DIRETRIZ liberou o t28-c "por inteiro — a última peça da ponte no app de verdade".
O que a medição encontrou ANTES de codar: o A3 já entregara o MOTOR (t30 commits 1-5) —
`relayClient.ts` desenhado com `step()→waitMs` e `fetchImpl` INJETÁVEL exatamente para o
main dirigir ("Electron main via IPC, A1" — comentário do próprio motor); o bridge (commit 3)
com dedup por id e auditoria dupla; a interface IPC no papel (spec §2:
`ponte:command` main→renderer / `ponte:result` renderer→main, família `net:fetch` t19).
O trabalho do t28-c foi o que FALTAVA: o HOST de loop main-side + a prova de round-trip
REAL + o wire estrutural no desktop.

**O que entrou (3 peças, commits 2-3):**

1. **`src/lib/agent/ponte/pollHost.ts`** (C2) — o HOST lib-puro do loop: dirige o
   relayClient com `sleep` INJETADO (zero timers na lib), `executeCommand` INJETADO (no
   main: IPC `ponte:command`→renderer; no seed: bridge direto), stop GRACIOSO (comando em
   curso termina e posta; não-iniciados esperam o lease), 401 TERMINAL (P11),
   executeCommand que lança → payload §13 de erro honesto, onLink com bug não mata o
   transporte. Prova: `verify-ponte-host.mjs` **40/40**.
2. **`scripts/build-ponte-main.mjs` + artefato `desktop/ponte/`** — o main é Node/CommonJS
   puro e não requer TypeScript; o build compila a cadeia de TRANSPORTE
   (pollHost→relayClient→protocol→registry vivo) para JS. O bridge fica FORA
   deliberadamente: execução mora no renderer. `package.json` "files" embarca `ponte/**`
   no AppImage (ritual G1-G10 chama o build antes do electron-builder).
3. **Wire estrutural em `desktop/main.js` + `desktop/preload.js`** (C3, molde t32-C4):
   handles `ponte:host-start/stop/status` (o renderer manda no transporte — o pareamento
   mora nele), pushes `ponte:command`/`ponte:link`, volta `ponte:result` (resolve o
   pendente; timeout honesto = lease 120s), sink `ponte:audit` → JSONL
   `ponte-log.jsonl` em userData com rotação (a cauda fs que o A3 deixou registrada como
   "do main/A1" — rt3 da t30), fetch com timeout 30s, parada graciosa no before-quit.
   FRONTEIRA DECLARADA: o main NUNCA executa tools — zero bridge/toolExecutor no main;
   o wire é ESTRUTURAL (nada no renderer o ativa ainda; o poller renderer-side da t30
   segue no comando — o C5 da integração troca o fetchImpl por estes canais).

**A prova do round-trip REAL** (`verify-ponte-seed.mjs`, **42/42**): relay FALSO
`http.Server` em 127.0.0.1 real (fila+lease 400ms+seq, tokens agente/operador SEPARADOS)
+ cadeia REAL compilada + `fetch` do Node de verdade + JSONL em disco real. Provado de
ponta a ponta: fresh/P13 (backlog pulado, zero execuções) · comando íntegro
relay→poller→bridge→executor · `ponte_ping` servindo a lista VIVA (48 tools + 3 meta —
derivação do registry atravessando a rede até a IA-web) · result 500 → fila
não-confirmada → flush ANTES do próximo poll · lease reentregue → DEDUP do bridge (nunca
dupla execução) · JSONL com campos fixos e NENHUM token (P15) · offline de verdade
(backoff 5s exigido, erro visível) → reconexão (erro velho apaga) · 401 terminal (rede
congelada) · contabilidade separada (5 despachos = 3 execuções + 1 meta + 1 dedup).

**O que fica pro C5 (a integração, próxima parada depois do FEITO/merge):** trocar no
renderer (AgentCommandCenter) o loop window.fetch pelo consumo dos canais
`galaxyDesktop.ponteHostStart/onPonteCommand/ponteResult/onPonteLink` quando
`isDesktop` — coordenado com o A3 (é o território dele no commit 4); a escalada física
de modo segue no painel (P10, já real). O binário v1.5.0 embarca o wire + artefato; o
J12 do Luke assina a ponte funcionando de ponta a ponta com o relay da casa no ar.

---

## §4 O que envelheceu no doc-base (re-medida fc9f41f)

| Doc-base (v1.4.4) | Hoje (fc9f41f) |
|---|---|
| 46 tools, 42 reais | **49 tools** (t34: `visual_apply_effect` + `timeline_apply_transition`) |
| 24 efeitos citados | **25 efeitos** medidos (`EFFECT_CATALOG`) + 10 transições + 18 animações de entrada |
| `subtitle_apply_preset` honest-fail | **REAL** (t34 :321-322 — cria/restyla clipes de legenda) |
| t24/t25/t23 como proposta | PRODUÇÃO: plan mode + reversão de turno + context builder |
| spike useChat pendente | §1: DESCARTADO com prova escrita |
| 4 honest-fail aguardando spike | §2: substrato mapeado, implementação = t39 pós-v1.5.0 |
| "esqueleto = t28-c" (spec t30 §2) | §3: pollHost + round-trip + wire estrutural (commits 2-3) |
