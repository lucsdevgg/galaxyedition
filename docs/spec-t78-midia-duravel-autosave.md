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
