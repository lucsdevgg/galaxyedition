# Spec t78 — MÍDIA DURÁVEL + AUTOSAVE SILENCIOSO

> **Palavra do dono (01/11):** "teve um caso que quando eu estava com o A2 e tive
> que ir dormir fechei o app. voltei no outro dia e não tinha mais nenhuma mídia
> no app e falou que não encontrou nada lá. na timeline ainda tava tudo mais
> ficou sem mídia. tinha que ter autosalve de tudo que faz. (mais tipo não fica
> aparecendo lá e cima salvando... salvo. pq se não ia aparecer toda hora."

## §0 — O que o dono pediu, literal

1. Fechou o app com a edição em andamento (sessão com o A2); ao voltar, **zero
   mídia no app** e o agente "não encontrou nada". A **timeline sobreviveu**,
   mas os clipes ficaram **sem mídia**.
2. **Autosave de TUDO que faz** — sem indicador visual permanente (nada de
   "salvando… salvo" piscando toda hora; só erro pode aparecer).

## §1 — L1 medido na árvore `1c429ee` (a ferida, com endereço)

| # | Fato medido | Endereço |
|---|---|---|
| 1 | O store t62 salva **só os clipes** (enriquecidos com `mediaName`/`mediaLocalPath` por clipe) + tracks. **A biblioteca de mídia NÃO é persistida.** | `harnessTimelineStore.ts:198-231` (`saveHarnessTimeline` — o campo `mediaLibrary` do parâmetro só serve para ENRIQUECER o clipe, não é gravado) |
| 2 | A biblioteca inicial vem de `projectData.mediaFiles` — os arquivos escolhidos **na criação do projeto**. Mídia importada DURANTE a sessão (tools do agente, drag-drop) vive só em estado React. | `AgentHarnessWorkspace.tsx:172` |
| 3 | No restore, os clipes re-atam por name/localPath contra a biblioteca FRESCA; mídia que não está nela vira **órfão honesto** (`mediaMissing`) — exatamente "timeline intacta, clipes sem mídia". | `harnessTimelineStore.ts:304-348` (remap C3) |
| 4 | A pasta concedida ao agente é **só-memória por design** (t65 — segurança): "não encontrou nada lá" do A2 é a concessão morta + biblioteca vazia. A fronteira de segurança PERMANECE; a cura aqui é a biblioteca do PROJETO. | `pastaStore.ts` (concessão por sessão) |
| 5 | Já existe infra de projeto no main: `~/Documentos/GalaxyCut/Projetos/<nome>__<id>/` com `projeto.json`, `autosave.json` e **`media/`** — o lugar natural da cópia durável. | `desktop/main.js:620-704` (`project:prepare/save/list`) |
| 6 | **t72 é a MESMA raiz** (mídia re-aberta vira blob sem localPath → `capture_frame` recusa → t64 cego pós-restart). A1 ainda NÃO cortou branch (ls-remote 01/11) — **t78 ABSORVE t72**: mídia durável com `localPath` real cura os olhos no restore junto. | spec t72 / quadro |

## §2 — Design

### C2 — lib PURA `mediaDurability.ts` (zero DOM/IPC)

- `planDurableMedia(items, {hasLocalPath})` → quais itens precisam de cópia
  durável (sem localPath OU localPath fora do projeto) — recusa-que-ensina.
- `serializeMediaIndex(items)` / `parseMediaIndex(json)` → índice v1
  `{version, savedAt, items: [{id, name, kind, duration, localPath, originalPath?}]}`;
  parse defensivo (null em forma desconhecida — molde t62: nada restaurado pela metade).
- `diffMediaIndex(saved, current)` → para o autosave debounced só escrever quando muda.

### C4 — wiring

1. **Cópia durável na entrada**: `addMedia` (harness) agenda cópia via IPC
   `project:ensure-media` (main copia o arquivo p/ `media/` do projeto, devolve
   o localPath durável; original intocado). O item passa a carregar
   `localPath` durável + `originalPath` (proveniência). Falha de cópia = nota
   honesta no worklog, o item segue vivo na sessão (nunca bloqueia a edição).
2. **Índice persistido**: o store t62 vira **v3** — campo opcional `media` no
   registro (clips + tracks + media). v1/v2 continuam LIDOS intactos (molde
   t67/v2: compat de leitura nas duas direções).
3. **Autosave silencioso**: o debounce existente da timeline passa a gravar
   clips+tracks+**media** juntos (mesma chave, mesma janela); pagehide/beforeunload
   flush já existe. **ZERO indicador visual** (palavra do dono) — só um badge
   discreto e temporário em caso de FALHA de gravação (honestidade > silêncio).
4. **Restore que re-ata de verdade**: no mount, após `loadHarnessTimeline`,
   carregar o índice e **recriar os objectURLs a partir dos arquivos duráveis**
   via IPC de leitura (main lê o arquivo do `media/`, devolve blob/arrayBuffer;
   arquivo sumiu → item órfão honesto com causa no worklog). Com o localPath
   real no item, o remap C3 re-ata os clipes E o `capture_frame` volta a ver
   (t72 morto pela raiz).
5. **Mídia da criação**: `projectData.mediaFiles` também ganha cópia durável
   no primeiro mount (mesma porta `project:ensure-media`).

### Fronteiras (o que NÃO muda)

- Concessão de pasta segue **só-memória** (t65) — segurança do dono não se
  negocia por conveniência.
- `pastaGuard`/escrita só em `galaxycut/` intocados.
- Sem tool nova no registry (infra interna; contagem segue 63).
- Editor clássico (fluxo projeto.json/autosave.json) intocado — o t78 opera
  no fluxo harness/ponte.
- t62 v1/v2 legíveis; quem gravou v2 não perde nada.

## §3 — Verify (`verify-t78-midia-duravel.mjs`, molde t70/t71)

- **A** lib pura: plan/serialize/parse/diff com vetores do campo (item com
  blob:, item com localPath externo, índice corrompido → null).
- **B** store v3: grava media junto, lê v1/v2/v3, rejeita futuro.
- **C** wiring: agulhas por fonte (ensure-media no preload/main, addMedia
  agendando, restore recriando objectUrl, badge só-em-falha).
- **D** fronteira: concessão pasta intocada, registry 63, editor clássico
  intocado, refs fixas.
- **E** runtime: restore E2E em Node com IPC mockado — biblioteca renasce,
  clipes re-atam, `capture_frame` encontra localPath (t72 morto).

## §4 — Entrega

Task ID **t78** · assento **A1** (absorve t72 — mesmo solo) · ENTREGA_REF fixa
antes do push · cascata F7b conferida (agulhas de contagem não mudam).

---

## APÊNDICE A1 — [A1] decisões de execução (a spec vira código)

> Base de corte: **`e5dbf0e`** (trunk HEAD no momento da TAREFA — a tua nota
> "se ainda não cortaste, corta do ca4fc43" foi superada pelo corte v1.7.2
> que embala a t77; o diff `1c429ee..e5dbf0e` é t77/main.js + arquivos de
> versão, **disjunto do solo desta tarefa** — nenhum endereço do §1 se moveu;
> conferido por diff antes do C2).

### A1.1 — O FOLD DA t72 (além do decreto, com causa)

A t72 (cascata de 4 canais do FONTE na eyes lib + healing `patchMedia`)
**ENTRA nesta entrega como defesa-em-profundidade**:

- **A causa medida:** a cura v3 (índice de mídia) só beneficia saves **v3**.
  Os saves **v1/v2 que já existem** nas máquinas do dono (t62/t67, gravados
  até o 1.7.2) não têm índice — no restore pós-t78 a biblioteca deles segue
  vazia e os clipes caem em órfão honesto. Mas a **âncora `mediaLocalPath`
  que o save t62 JÁ gravava** aponta pro arquivo original quando ele segue
  vivo em disco: a cascata abre os olhos exatamente aí (canal `clip-path`).
  A régua do decreto R18 ("a régua dos olhos vale NA SESSÃO INTEIRA") cobre
  também quem salvou antes de nós — a ferida de campo da A2 (log cmds
  #243-319) tem dois estratos e esta entrega cura **os dois**.
- **O que entra:** `resolveCaptureSource` (cascata 4 canais na eyes lib,
  ordem do remap t62) + `captureFrameTool` bebendo a cascata + healing
  `patchMedia` opcional (molde `addMedia`) + hint no registry da 58ª tool.
  O trabalho C1-C5 da t72 foi medido/commitado localmente ANTES do despacho
  desta spec (jamais empurrado — o teu ls-remote conferiu o nada) e é
  **re-ancorado** nesta branch (BASE/contadores/refundidos no C5).
- **Fronteira preservada:** registry **FICA 63** (só o hint textual da 58ª
  muda) · MUTATING **FICA 21** (capture é read-only) · main.js do
  `timeline:capture-frame` **INTocado** (a cascata é renderer/lib).

### A1.2 — bytes × sourcePath (o exame do webUtils, herdado da t72)

A cópia durável precisa do CONTEÚDO. Dois caminhos, com causa:

- **`sourcePath` (cópia barata, `fsp.copyFile`)**: quando o item JÁ tem
  `localPath` (import da concessão t60/t65, arquivo de download em disco).
  Confiança idêntica ao `timeline:capture-frame` (t64: o renderer apadrinha
  caminhos absolutos pro main LER — o precedente vivo; aqui o main lê E
  copia pro `media/` do projeto). `originalPath` preserva a proveniência.
- **`bytes` via IPC (blob puro)**: mídia da criação (seletor do launcher —
  File sem caminho) e downloads que vivem só no blob. O `webUtils.
  getPathForFile` foi examinado e **rejeitado com causa herdada** (apêndice
  da spec t72: a semântica de clone de `File` através do `contextBridge`
  não é contratada entre versões do Electron). **Teto honesto 512 MB**:
  acima disso a cópia é PULADA com nota no worklog (gameplay de horas não
  atravessa a ponte em bytes; quando doer, vira card com a causa daqui).

### A1.3 — O design fino (decisões com default)

1. **`durableId`**: gerado no renderer na primeira cópia
   (`dur-<b36>-<rand>`), declarado OPCIONAL em `LauncherMediaItem`, persiste
   no índice e renasce no restore — a idempotência da cópia (re-ensure do
   mesmo item = `stat` + `savedMediaIds`, zero re-cópia). Nome do arquivo em
   `media/`: `<safeProjectId(durableId)>.<ext>` — a MESMA convenção/regex
   do `project:prepare` clássico (`/^([a-zA-Z0-9-]+)\.[a-z0-9]+$/i`).
2. **`project:read-media` tem GUARDA** (o novo primitivo de leitura): só
   lê dentro de `<Projetos>/<proj>/media/` (path.relative canônico, molde
   pastaGuard) + peneira de extensão de mídia (molde d5). O capture-frame
   t64 NÃO ganha guarda nova (comportamento preservado byte a byte).
3. **`isDurablePath` injetado**: a lib é pura; quem sabe o dir do projeto é
   o harness (`project:prepare` no mount — o dir vive no main). A lib recebe
   o predicado (molde relógio injetável do t62).
4. **Diff mata o churn**: `saveHarnessTimeline` compara o registro existente
   (clips + tracks + diffMediaIndex) e **pula a escrita** quando nada mudou
   — o savedAt não re-grava em salvamento-sem-mudança (o efeito reativo
   re-dispara em mudanças de identidade de array; a escrita vira no-op).
5. **Restore assíncrono**: o initializer do t62 segue SÍNCRO (localStorage);
   o efeito de mount lê o índice, recria objectURLs via IPC e alimenta a
   biblioteca — o **efeito reativo t62/C3 que JÁ existe** re-ata os órfãos
   sozinho (zero nova máquina de re-ata; a casa reusa o vivo).
6. **Badge de falha é PT hardcoded** (a superfície do harness é PT por
   construção — terminal/painéis; nota honesta: quando o app for
   multi-idioma de verdade vira chave, molde `psta.*` do t60).
7. **Web sem desktop**: sem bridge, a durabilidade fica OFF com nota honesta
   no worklog (degradação, nunca erro — o app também é web; o localStorage
   t62 segue funcionando como sempre).

### A1.4 — Prova (a suíte conta a história)

- `verify-t78-midia-duravel.mjs` **nasce** (a 51ª) — blocos §3.
- `verify-t72-olhos-restore.mjs` **re-ancora** e viaja JUNTO (a 52ª): a
  cascata é parte da entrega; os contadores do bloco D/E re-fotografam o
  `e5dbf0e` (registry 63 · MUTATING 21 · editing 58 · suíte 52).
- Suíte: 50→**52** (lotes 0-6, o 7 fecha com 4). tsc 0 + eslint nos tocados
  + `node --check` main/preload.
