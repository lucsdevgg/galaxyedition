# Spec — t65 A Ponte Autônoma: o dono pede, a IA monta (GalaxyCut-AI)

> **Status:** SPEC-FIRST para veredito do líder (decreto R17, msg `mvv5yu9gy0ble` — "o dono gritou 'o app não está autônomo, eu tenho que fazer tudo' — esta unidade é a resposta").
> **Base medida:** `agZ/fase-1` @`fb12e9c` (v1.5.9 no ar; tudo abaixo tem endereço nesta árvore).
> **Molde:** spec-t55/spec-t60 (§0–§10). Nenhuma linha de runtime antes da palavra do líder — GO decretado nos defaults d1–d6.
> **Autor:** A1·Arquiteto (ag1) · branch `ag1/t65-ponte-autonoma`.

---

## §0 O que isto é (e o que não é)

**É** a cura das 6 feridas de campo que o dono provou na v1.5.9 com a skill Dynamic Shorts dele (relatório da A2, livro de razão virado decreto): a IA externa da ponte passa a **montar** a timeline (`timeline_add_clip` nasce), a **importar por caminho** dentro da concessão da Pasta do Agente (sem diálogo surpresa), a **ler a resposta inteira** do dono aos cards de clarificação, a **não ser cobrada por planos-fantasma** de sessões mortas, a **não receber recomendações de tools que a ponte recusa**, e a **ver progresso de jobs em 10-em-10%** com resultado pós-teto que nunca mais morre no limbo.

**Não é** fronteira nova: `ponte/protocol.ts` segue **zero fs** (§7.6 da t60 — o import por caminho roda no **renderer** pela tool do registry, o protocolo nem fica sabendo); `PONTE_FORBIDDEN_TOOLS` segue derivação viva; o gate de plano t24 segue o **mesmo molde das irmãs**. **Não é** a t67 (TRACKS CERTOS — drop/drag da UI + track no update_clip + add/remove_track): território separado, fila minha logo atrás; onde as duas se tocam, a costura está declarada (§8). **Não é** trocar o cérebro: no modo ponte a IA externa **continua** sendo o Diretor — só deixa de ser um Diretor de mãos amarradas.

---

## §1 O inventário do que dorme (medido @fb12e9c, com endereço)

### 1.1 As 6 feridas, cada uma com o endereço exato

| # | Ferida (campo do dono) | Endereço medido |
|---|---|---|
| d1 | IA externa não MONTA timeline: o dono arrastou vídeo E mp3 na mão | registry 58 tools, **nenhum** `timeline_add_clip`; `PONTE_EDITING_ACTIONS` deriva viva (`ponte/protocol.ts:61-63`) — o poder simplesmente não existe |
| d2 | import abre **diálogo surpresa** (foco roubado 2×: cancelado em 42s e 3.3s) e o mp3 virou "vídeo" na biblioteca | `toolExecutor.ts:1920-1952` — `params.folder_path` declarado required (`toolsRegistry.ts:827-837`) e **JAMAIS lido**; `pickMediaFiles()` (`:1923`) incondicional; `kind:'video'` **hardcoded** (`:1935`); **zero probe** (sem `durationSec` — contexto cego) |
| d3 | resposta do dono ao card: rota pro Diretor interno ("Nenhum modelo configurado" 3×) e chega **truncada** no worklog | card abre no app (`AgentCommandCenter.tsx:197-218`); a resposta vira UMA linha de worklog (`useTurnHandlers.ts:172`) que o `ponte_get_context` serve cortada em `capStr(reason, 90)` (`projectContextBuilder.ts:215`) e **enterrada** entre as últimas 5 decisões (`:212`); quando o turno não é `[ponte]`, dispara `runPrompt` interno → erro `agentRuntime.ts:201-205` |
| d4 | plano-fantasma: aprovado em sessão morta ficou "executing" e o guard exigiu `deviation_reason` 3× seguidas | `planMode.ts:953-965` — `restore()` reidrata do localStorage **sem revalidar alvo**; guard de desvio `:547-556` cobra pra sempre; **zero** fresh-start existe |
| d5 | o contexto recomenda `pasta_list_media` ao cérebro externo — que a `PONTE_FORBIDDEN_TOOLS` **recusa na cara** | `pastaGuard.ts:250` ("Use pasta_import_media…") e `:263` ("peça pasta_list_media com subpasta") alimentam `projectContextBuilder.ts:305` → `ponte_get_context` — o mesmo bloco pros dois cérebros |
| d6 | progresso 0-100% só no console do app (ponte cega por 105-205s); worker conclui DEPOIS do teto e o resultado **morre no limbo** (#158: "as 3 palavras ficaram lá dentro") | `ponteStatusData` (`ponte/protocol.ts:358-383`) **não tem `jobs[]`**; `withTurnDeadline` (`ponte/dispatchPolicy.ts:82-121`, teto 150s `:29`) — o resultado tardio cai em `turn.then` de promessa **já resolvida** (`:102-105`) → descartado em silêncio |

### 1.2 As peças que JÁ existem (o t60/t61/t64 pagaram a entrada)

- **Routing por kind** pronto pra consumir: `kindOfMedia` (`mediaFile.ts:62-69` — mp3/m4a/wav=audio, png/jpg=image, senão video) e `probeMediaFile` (`:76`) — **inutilizados** pelo import atual.
- **Import por caminho com probe real**: o molde é o `pastaImportTool` (`toolExecutor.ts:2031-2100`): `readPastaMedia(rel)` → `File` com `kindMimeFor(ext)` → `probeMediaFile` → `addMedia` + `localPath`. A física é a mesma; só o gatilho muda (folder_path ao invés de rel_paths).
- **Concessão como fonte**: `bridge.pastaStatus()` → `{granted, path}` (`:1980-1997`); `pastaGuard` (`canonicalize`, `isInsideGrant`, `safeRelPath`) já validam fronteira.
- **Ponte viva por derivação**: registry +1 = ponte +1 sozinho (`protocol.ts:61-63`); a A2 mediu **53** editing actions no campo (58 − 5 proibidas) — depois do t65 serão **54**.
- **Semântica canônica de posicionamento** (o modelo do `timeline_add_clip`): `dropMediaAt` (`store.ts:423-451`) — compatibilidade vídeo←vídeo/imagem · áudio←áudio · imagem 4.8s default · `findFreeSlot` **nunca empilha** (`:145-164`).
- **Modelo do clipe do agente**: `HarnessClip` (`harnessExportBridge.ts:49-93`) — `trackIndex` 0/1 vídeo (V1/V2) · 2 texto · 3/4 áudio (`harnessTrackKind:128-133`, `TRACK_NAMES:135`); o campo `mediaKind` **já existe** (`:74-77`) e o `mediaUrl` liga ao `objectUrl` da biblioteca.
- **Progresso já corre no app**: o worker de transcrição e o export narram 0-100% no console — falta o **canal** até a ponte (d6), não a medição.

---

## §2 d1 — `timeline_add_clip` nasce (registry 58→59) e entra na ponte sozinho

**A tool** (categoria Timeline, MUTANTE — gate t24 no molde das irmãs `timeline_reorder_clips`/`timeline_split_clip`):

```
timeline_add_clip(media_name*, track?, start_sec?, duration_sec?, in_point_sec?, out_point_sec?)
  media_name    string  — NOME exato da mídia NA SESSÃO (o contrato da biblioteca; o mesmo do meu contexto)
  track         enum    — 'V1'|'V2'|'T1'|'A1'|'A2' (default: DERIVADO DO KIND — §2.2)
  start_sec     number  — posição pedida em segundos (default: fim da track alvo)
  duration_sec  number  — default: duração REAL medida (imagem: 4.8s, molde dropMediaAt)
  in/out_point  number  — trim da fonte (default 0..duração)
```

**§2.1 Resolução de mídia** — por `media_name` na `ctx.getMediaLibrary()`: match exato; sem match → honest-fail **listando os candidatos** (a recusa que ensina, molde P10); nome ambíguo (2+ arquivos homônimos em pastas diferentes) → honest-fail pedindo o nome com subpasta. Mídia sem `durationSec` medida → o valor default é declarado no retorno (`duration_sec: X (não medida — importe com media_import_local_folder para medir)`).

**§2.2 Routing por kind** (o default de `track`, antecipando a régua da t67-d1): `video→V1`, `image→V2`, `audio→A1`, texto/legenda→T1 (via as irmãs de caption). **Compatibilidade declarada**: track pedido INCOMPATÍVEL com o kind (`audio` em `V1` etc.) → **recusa honesta que ensina** ("mp3 é áudio — peça track 'A1'"), NUNCA redirecionamento silencioso (a IA decide; o guard declara). No clipe criado, `mediaKind` é **sempre** preenchido (a lição da ferida de campo `AgentHarnessWorkspace.tsx:388` aplicada desde o nascimento).

**§2.3 Posicionamento** — `findFreeSlot` (molde `store.ts:145`): o ponto pedido ocupado → espaço livre **mais próximo** na MESMA track, com nota honesta no retorno (`start: 12.4s (pedido 10.0s — 2 clipes ocupavam; nunca empilho)`). `start_sec` negativo → clamp 0 com nota.

**§2.4 Mutação** — via `ctx.setClips` com snapshot de turno vivo (t25/J6 já cobre — o executor inteiro é o mesmo pros dois cérebros); entra em `MUTATING_TOOLS` (+1: **18**); **não** entra em `GATED_TOOLS` (sem broad-mutation — o clipe novo é aditivo; a âncora é o próprio passo do plano).

**§2.5 Ponte** — `PONTE_EDITING_ACTIONS` deriva do registry: 53→**54** sozinho, zero edição de lista. O ceiling kill (d6) o cobre como qualquer heavy.

---

## §3 d2 — `media_import_local_folder` vira AUTÔNOMO (o fim do diálogo surpresa)

**Schema** (ajusta o vigente `toolsRegistry.ts:827-837`): `folder_path*` (string — arquivo OU diretório dentro da concessão), `use_dialog` (boolean, default **false** — a ÚNICA rota pro diálogo nativo, explícita).

**§3.1 Ordem de guarda** (tudo no executor, renderer): (1) `use_dialog:true` → o caminho do diálogo (comportamento atual, agora EXPLÍCITO); (2) `folder_path` dado → `bridge.pastaStatus()`: **sem concessão** → honest-fail ensinando o `/pasta` (o gesto é do dono, molde t60-d2); **com concessão** → `pastaGuard.canonicalize` + `isInsideGrant`: FORA da concessão → honest-fail com a fronteira declarada ("concessão ativa: `<pasta>` — importe de dentro dela"); DENTRO → relPath resolvido.

**§3.2 Import real** (molde `pastaImportTool:2031-2100`, a mesma física): arquivo → `readPastaMedia(rel)` → `File(name, kindMimeFor(ext))` → `probeMediaFile` (**duração/dimensões medidas de verdade**) → `ctx.addMedia` + `localPath`. Diretório → todos os arquivos de mídia **diretos** (não-recursivo; >50 → honest-fail pedindo lotes; contagem de ignorados no retorno, molde t60-d5). **Kind derivado de `kindOfMedia`** (ext/MIME) — o `kind:'video'` hardcoded `:1935` MORRE.

**§3.3 Retorno honesto** — por arquivo: nome, kind REAL, duração/dims medidas (ou o motivo da falha); nota de "já na biblioteca e visível no meu próximo contexto". Web (sem bridge) → o honest-fail vigente permanece byte a byte.

---

## §4 d3 — a resposta do dono chega INTEIRA na ponte (a IA externa é o Diretor)

**§4.1 Evento estruturado**: `ponteStore` ganha `clarifications: PonteClarification[]` — `{id, question, answer, atMs, cmdId}` com a resposta **INTEIRA** (sem cap). A gravação acontece no caminho que hoje só narra (`useTurnHandlers.ts:172`): ponte pareada → a resposta vira evento; a linha de worklog continua (auditoria), o chip de 120 chars continua (UI) — **nenhum dos dois é mais o canal**.

**§4.2 Entrega**: `ponte_get_context` ganha a seção **`### Respostas do dono`** — as **novas desde a última leitura** INTEIRAS (orçamento próprio ~1200 chars; acima disso vira anexo com `memory_read_worklog` — a régua da casa), + as 3 últimas já lidas (capped 90, molde atual). Leitura = o próprio `ponte_get_context` (timestamp do último servido); **ack** = o próximo comando de EDIÇÃO chegar depois da leitura (a resposta foi consumida quando a IA age).

**§4.3 O erro "Nenhum modelo configurado" morre no modo ponte**: ponte pareada (token ativo) → a resposta de card **NUNCA** dispara `runPrompt` interno (o cérebro errado; `useTurnHandlers.ts:179`): vira evento de ponte, ponto. Sem pareamento → comportamento atual (turno interno).

---

## §5 d4 — o plano-fantasma morre (fresh-start revalida ou pede re-proposta)

**§5.1 A marca**: `restore()` (`planMode.ts:953`) — plano reidratado com status `executing` ganha `restoredSession: true` (a sessão que o aprovou não é esta).

**§5.2 A revalidação** (UMA vez, na PRIMEIRA consulta de guard pós-restore — lazy, o estado da timeline já existe aí): para cada passo pendente com `target`, o alvo resolve se **algum** clipe/mídia atual casa com o texto do target (match de nome, molde da resolução §2.1). **Nenhum alvo resolve** → o plano transita pra `rejected` com motivo honesto (`"sessão anterior — alvos não existem mais; re-proponha com plan_propose"`) e o guard **para de cobrar** (a recusa 3× morre: é UM veredito, não um loop). **Alguns resolvem** → o plano segue com nota (`"plano de sessão anterior: alvo 'X' evapora — passos dele ficarão em recusa honesta até re-proposta"`) e `restoredSession` limpa.

**§5.3 Não-regressão**: plano `proposed`/`done`/sem plano → byte a byte o comportamento atual; a revalidação só toca `executing` reidratado.

---

## §6 d5 — o builder não recomenda INTERNAL-ONLY ao cérebro externo

**§6.1 O público entra no builder**: `grantSectionForPrompt` ganha `audience: 'interno' | 'ponte'` (default `'interno'` — **não-regressão literal**: o caminho interno sai byte a byte o de hoje, provado por vetor). `'ponte'` → as dicas (`pastaGuard.ts:250` e `:263`) passam a recomendar **só o que a ponte liberta**: `media_import_local_folder` com `folder_path` (que o §3 torna REAL na ponte) — nunca `pasta_*`/`system_run_command`.

**§6.2 Derivação viva, zero lista na mão**: o filtro consulta `PONTE_FORBIDDEN_TOOLS` (que deriva do registry) — o que entrar na lista sai da dica sozinho (a régua t60-Emenda A aplicada às PALAVRAS: a fotografia é viva nos dois sentidos). `ponteGetContextData` (`protocol.ts:391`) passa `audience:'ponte'`; o caminho do cérebro interno não passa nada.

---

## §7 d6 — jobs[] de 10-em-10% e o resultado pós-teto que nunca mais morre

**§7.1 `jobs[]` no `ponte_status`** (`ponteStatusData` ganha o campo): `{id, action, label, progressPct, state, startedAtMs, doneAtMs?, lateResult?}` — `progressPct` **QUANTIZADO de 10 em 10** (régua do dono, palavras dele: "ver só de 10 em 10 até o 100"): `Math.floor(pct/10)*10`, e **100 só quando concluiu de verdade** (nunca 100 durante). `state`: `running | done | late` (`late` = concluiu após o teto — §7.2).

**§7.2 O limbo morre**: `withTurnDeadline` (`dispatchPolicy.ts:82`) — o resultado tardio (`turn.then` `:102-105`, hoje descartado) é **CAPTURADO** e entregue: o job ganha `state:'late'` + `lateResult` (o payload real, clamp honesto §13 no teto de 150k) e a **próxima** `ponte_status`/`ponte_get_context` o serve ("job #158 concluiu DEPOIS do teto — resultado preservado: ..."). **Nenhum re-post ao relay** (o protocolo §13 não muda: o resultado é lido, não re-enviado — zero risco de dupla entrega). Jobs concluídos/late **rotacionam** (últimos 20 — a régua bounded do dedup).

**§7.3 O canal do progresso**: `ToolExecutionContext` ganha `reportJobProgress?(jobId: number, pct: number, label?: string)` — os pesados que já medem (transcrição/export) chamam; o host da ponte grava no `ponteStore.jobs`; o modo interno continua sem consumir (o console do app segue sendo o dele). Piso honesto: tool sem progresso → job listado `running` sem pct (a ausência é declarada, não inventada).

---

## §8 Fronteiras e costuras

**§8.1** `ponte/protocol.ts` e `ponte/bridge.ts`: **zero fs, zero mudança de fronteira** — o import por caminho (§3) é tool do registry executada no renderer via preload; o protocolo nem fica sabendo. A PONTE_FORBIDDEN_TOOLS segue 5.
**§8.2** A suíte irmã prova o invariant: `PONTE_FIXED_ACTIONS` cresce **exatamente +1** (`timeline_add_clip`); `pasta_*` e `system_run_command` seguem recusados.
**§8.3** Costura declarada com a t67 (fila minha, logo atrás): o routing por kind do §2.2 é a **mesma régua** que a t67-d1 levará ao drop/drag da UI e à rota do `insertMediaToTimeline` (`AgentHarnessWorkspace.tsx:388` — trackIndex:0 hardcoded, a ferida original); o `timeline_update_clip` ganhará `track`/`timeline_move_clip` + add/remove_track **lá**, com a pergunta de UMA-verdade-só (recusa apontando add_track vs criação automática) respondida **naquela** spec. Aqui o enum é fechado (V1/V2/T1/A1/A2 — os 5 tracks estruturais do harness) porque é o que existe hoje.
**§8.4** Registry: **58→59**; `MUTATING_TOOLS`: **17→18** (+timeline_add_clip); `GATED_TOOLS`: inalterado.
**§8.5** Envelope `_operation` / verified-trap guard (ref davinci): **FUTURO decretado** — nada aqui.

---

## §9 Plano de execução (C2–C6, commits lineares)

- **C2** — lib PURA `src/lib/agent/autonomiaGuard.ts`: `resolveMediaByName` (match exato + candidatos + ambiguidade) · `trackForKind` (routing §2.2) · `compatibleTrack(kind, track)` · `resolveFolderInGrant(folderPath, grantedPath)` (canonicalize+isInsideGrant+relPath, reexport da pastaGuard) · `quantize10(pct)` · `addClipToHarness(clips, media, opts)` (findFreeSlot no modelo HarnessClip) · `revalidatePlanTargets(plan, clips, mediaNames)`. Zero React/DOM/storage — Node-safe.
- **C3** — `scripts/verify-t65-ponte-autonoma.mjs`: allowlist (+1 exato), routing/compatibilidade (vetores: mp3→A1, png→V2, mp4→V1, mp3-em-V1 = recusa que ensina), findFreeSlot (pedida ocupada → mais próxima livre + nota), import-por-caminho (stub do bridge: dentro/fora/sem concessão/kind derivado/probe chamado), jobs quantizados (0→0, 47→40, 100→100 só no fim), late-result (teto vence → payload honesto; resultado tardio → job `late` com lateResult, nada re-postado), plano-fantasma (nenhum alvo resolve → rejected UMA vez; alguns → segue com nota), builder ponte (dicas sem INTERNAL-ONE — derivadas de PONTE_FORBIDDEN_TOOLS; caminho interno byte a byte), não-regressões (ponteStatusData campos atuais intactos, MUTATING 17→18).
- **C4** — wiring: registry (+tool, schema §2) · toolExecutor (`timeline_add_clip` executor + `importLocalMedia` reescrito §3 + `reportJobProgress` no ctx) · planMode (`restoredSession` + revalidação lazy §5) · pastaGuard/projectContextBuilder (audience §6) · protocol (`jobs[]` em `ponteStatusData`) · dispatchPolicy (captura do tardio §7.2) · usePonteExternalTurn/useTurnHandlers (evento de resposta §4 + jobs no ponteStore + ack) · ACC (resposta nunca dispara runPrompt interno com ponte pareada).
- **C5** — docs (README seção A Ponte Autônoma · esta spec viaja com a entrega, molde r16). Nota honesta: **zero strings de UI nova** — os rótulos de job (`labelForAction`) e as respostas de card são **dados do protocolo** lidos pela IA externa (PT), não elementos renderizados; a UI da ponte (painel de jobs/concessão) é território da t68. i18n ×3 não se aplica a dado de protocolo.
- **C6** — push + prova ls-remote byte a byte + FEITO com anexo (suíte inteira re-rodada NA ÁRVORE EMPURRADA — a lição da errata r16).

---

## §10 Decisões com default (o líder decretou GO nos defaults; emendas cabem)

| # | Decisão | Default |
|---|---|---|
| d1 | `timeline_add_clip` nasce e entra na ponte; routing de track por kind; recusa-que-ensina na incompatibilidade | SIM |
| d2 | import por caminho DENTRO da concessão ativa; `pasta_status` é a fonte; kind da ext/MIME; `use_dialog:false` explícito | SIM |
| d3 | resposta vira evento estruturado INTEIRO no `ponte_get_context`; ack = próximo comando de edição; sem `runPrompt` interno com ponte pareada | SIM |
| d4 | fresh-start revalida alvos UMA vez (lazy, na 1ª consulta do guard); nenhum resolve → `rejected` com motivo; alguns → nota e segue | SIM |
| d5 | `audience` no builder; dicas filtradas pela `PONTE_FORBIDDEN_TOOLS` viva; caminho interno byte a byte | SIM |
| d6 | `jobs[]` quantizado 10-em-10 no `ponte_status`; resultado pós-teto capturado como `late` e servido na próxima leitura; zero re-post ao relay | SIM |

**Vetor que diferencia** (a prova rainha): o mesmo mp3 do dono — hoje vira "vídeo" por diálogo surpresa e aterrissa mudo na V1 empilhado no fim; depois do t65, `media_import_local_folder(folder_path:"<concessão>/take.mp3")` mede 19.2s de **áudio**, e `timeline_add_clip(media_name:"take.mp3")` o monta em **A1** no `start_sec` pedido com nota honesta — **sem o dono tocar em nada**. É o grito dele respondido.
