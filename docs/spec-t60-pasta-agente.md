# Spec — t60 Pasta do Agente: uma pasta do dono, concessão explícita, troca bidirecional (GalaxyCut-AI)

> **Status:** SPEC-FIRST para aprovação do líder (gatilho do dono dado no veredito t55, msg `mvo4dawnkan7p`).
> **Base medida:** `agZ/fase-1` @`097846a` (t55+t57 mergeados; tudo abaixo tem endereço nesta árvore).
> **Molde:** spec-t55 (§0–§10). Nenhuma linha de runtime antes da palavra do líder.
> **Autor:** A1·Arquiteto (ag1) · branch `ag1/t60-pasta-spec`.

---

## §0 O que isto é (e o que não é)

**É** a **Pasta do Agente**: UMA pasta do PC do dono, concedida por gesto dele na sessão, que vira zona de troca entre o dono e o cérebro interno do app — o agente **lista** mídia de lá (banco de poses, gameplay, take de voz), **importa** direto pra biblioteca de edição com probe real, e **escreve** o resultado do trabalho (render, projeto, assets) numa subpasta própria de volta pra lá. A dor que mata: o dono não consegue exportar os arquivos dele (veredito: "a pasta resolve import E export"), e o fluxo Dynamic Shorts v1.2 vive de assets que hoje não chegam por link.

**Não é** acesso a disco: **allowlist de UMA pasta**, jamais o disco, jamais caminho escolhido pelo agente. **Não é** execução de arquivos, nem leitura de não-mídia (§3). **Não é** fronteira nova na ponte EXTERNA: `ponte/bridge.ts` segue sem tocar `fs` (medido: zero matches) — a pasta é feature do cérebro INTERNO, decretado na designação. **Não é** repeat do que a UI já faz: o `MediaPanel` já importa pasta via input `webkitdirectory` e drag-drop recursivo (§1.1) — o t60 dá ao **agente** o mesmo poder, **com fronteiras que a UI não precisa ter** porque o agente é LLM.

---

## §1 O inventário do que dorme (medido @097846a, com endereço)

### 1.1 O caminho de import HOJE — e as três mentiras honestas dele

| Sítio | Endereço | Estado medido |
|---|---|---|
| Tool declarada | `toolsRegistry.ts:759-769` — `media_import_local_folder`, params `folder_path` **required** | o parâmetro é **IGNORADO** pelo executor |
| Executor | `toolExecutor.ts:1816-1848` — `importLocalMedia`: abre `dialog:pick-media` nativo de **arquivos soltos** | nunca viu uma pasta |
| Kind hardcoded | `toolExecutor.ts:1831` — `kind: 'video'` fixo para tudo que entra | áudio/png entram rotulados de vídeo |
| Sem probe | idem — sem `registry.importFile`, sem duração/dims | o `projectContextBuilder.ts:100-124` mostra a mídia **sem duração** (contexto cego pro agente) |
| Diálogo nativo | `desktop/main.js:988-1005` — `dialog:pick-media` (`openFile`+`multiSelections`, filtro de 16 extensões) | escolhe o DONO, arquivo por arquivo |

**A UI já tem o poder que o agente não tem:** `MediaPanel.tsx:293-312` (`handleFolderUpload`, via `webkitRelativePath`) e `:314+` (`scanEntry` recursivo no drag-drop) → `registry.importFile` (`src/lib/editor/media.ts:79+`) com probe real → `MediaMeta` completa (`src/lib/editor/types.ts:442-460`). E `LauncherMediaItem.localPath` **já existe** (`mediaFile.ts:29-30`). O t60 não inventa import — **desce o que existe até a mão do agente, com régua**.

### 1.2 O caminho de export HOJE (a dor #1 do dono)

- `export:askpath` (`main.js:761-780`) — diálogo nativo, default `exportDir()` (Vídeos/GalaxyCut) · `export:saveat` (`:782-796`) — gravação atômica `.gctmp`→rename · `save-export` legado (`:799-810`).
- `dialog:save-skill` (`:889-912`) — o irmão t55: o app **já sabe gravar onde o usuário escolhe**.
- Projetos persistem em `Documentos/GalaxyCut/Projetos/<nome>__<id>/` com `media/` + `projeto.json` (`projectsRoot`/`project:save`, `main.js:599-613` e `:656-676`) — o dono abre a pasta (`open-projects-folder`, `:749`) mas não leva os arquivos DELE pra onde ELE quer. A frase dele: *"pegar de lá, alterar e etc"*.

### 1.3 A fronteira hoje (o que o desenho NÃO precisa criar)

- `desktop/preload.js` (105l) expõe 33 membros (`galaxyDesktop`) — **zero leitura de conteúdo/diretório arbitrário**. O `readFileAsBase64` declarado na interface `DesktopBridge` (`toolExecutor.ts:249`) **não existe nem no preload nem no main** — membro morto, a evidência de que a fronteira sempre foi diálogo nativo + whitelist.
- `shell:run` (`main.js:951-985`) com `COMMAND_WHITELIST` de 17 binários (`:946-949`) — sandbox de processo que o t60 **reusa como molde, não como caminho** (a pasta é IPC dedicado com allowlist de caminho; `ls`/`cat` por shell não dão probe nem File pro renderer).
- Gate de mutação: `MUTATING_TOOLS` (`planMode.ts:112-127`) **já inclui** `media_import_local_folder` e `system_run_command` — as tools novas de mutação entram no mesmo Set (§5).
- `ponte/bridge.ts`: **zero** `fs`/`readFile`/`readdir` (medido por rg) — fronteira externa limpa; o t60 não a toca.
- Persistência de configuração: `settings:load/save` (`main.js:923-941`, `userData/settings.json`) — o sítio onde a concessão de pasta **poderia** persistir (decisão d2).
- i18n: 96 chaves `skl.*` × PT/EN/ES (`src/lib/editor/i18n.ts:826/1637/2448`) — a régua de 3 idiomas do t55 aplicada desde o dia 1 (chaves `psta.*`).

### 1.4 O contrato dos NOMES (por que a listagem importa)

A skill Dynamic Shorts v1.2 §2 decreta: **NOME DE ARQUIVO do banco de poses é contrato** ("troca no fim da frase, hard cut"). A gameplay de Minecraft e o take de voz vivem na mesma pasta. Logo a tool de listagem devolve **nomes + tipo + tamanho + subpasta** — o agente LÊ o contrato e monta o mapa de edição §8 da skill apontando poses POR NOME, sem importar nada ainda. Listar é barato; importar é o gesto que pesa.

---

## §2 A máquina de UMA pasta (o desenho do estado)

**Concessão** (gesto do dono, nunca do agente): o dono digita `/pasta` no chat (ou concorda com o card que o agente pede via `session_ask_clarification`) → **diálogo nativo de diretório** (`dialog.showOpenDialog` `openDirectory`, irmão do pick-media) → o main guarda `{ path, grantedAt }` **em memória** (d2: não persiste entre sessões sem a palavra do líder) → o card na sala mostra o que foi concedido.

**Estado:** uma pasta por vez. Nova concessão **substitui** a anterior (uma só, decretado). Revogação a qualquer momento (`/pasta revogar` ou o botão do card). Sem concessão, toda tool de pasta responde honest-fail ensinando o gesto (régua EX2).

**Escopo de leitura:** a pasta concedida + **subpastas recursivas**, profundidade ≤ 4, cap de 2.000 entradas de mídia — acima disso, honest-fail "pasta grande demais, aponte uma subpasta" (d10). Caminho canônico (`path.resolve`) + guarda de separador (anti `/home/dono/minha-pasta-2` passar por dentro de `/home/dono/mina-pasta`).

**Escopo de escrita:** subpasta dedicada `<pasta>/galaxycut/` (d8) — o app **nunca** escreve na raiz da pasta do dono, nunca fora dela, nunca sobrescreve sem confirmação (d3). Nomeação única dentro da subpasta (molde `exportName`). O que se escreve: render final (vídeo), `projeto.json` + media do projeto (um "pacote de projeto" — o dono pega, altera, e pode re-importar), e arquivos de texto gerados pelo agente (roteiro `.md`, mapas de edição) — sempre mídia/texto, nunca executável.

---

## §3 O sandbox de leitura (só mídia, nada executado, nada espiado)

1. **Filtro de extensão** — o MESMO Set do `dialog:pick-media` (`main.js:993`: mp4/mkv/webm/mov/avi/mp3/wav/aac/ogg/flac/m4a/png/jpg/jpeg/webp/gif) **+ avif** (o `kindOfMedia` de `mediaFile.ts:65` já aceita). Fora do Set: **invisível** — não listado, não lido; a listagem informa apenas a contagem agregada ("14 arquivos ignorados — não são mídia"), **sem nomes** (nome de arquivo não-mídia vaza informação do disco do dono; d5).
2. **Nada executado** — arquivo da pasta nunca vira argumento de `shell:run` pelas tools de pasta; o conteúdo chega ao renderer como `File` (buffer + nome), entra no `registry.importFile` existente. A leitura de conteúdo usa o handler dedicado (§4), não shell.
3. **Sem leitura de metadados além de `stat`** — nome/extensão/tamanho/mtime/subpasta. Zero parse de EXIF, zero indexação de conteúdo.
4. **Membro morto removido** — `readFileAsBase64` sai da interface `DesktopBridge` (`toolExecutor.ts:249`): interface honesta, sem promessa fantasma (d9). A leitura real de conteúdo é o handler `pasta:read-media`, que SÓ abre caminho canônico dentro da concessão.
5. **Navegador** — sem `galaxyDesktop`, as tools de pasta honest-fail no molde de `importLocalMedia` web (`toolExecutor.ts:1843-1847`): orientam o gesto, não prometem.

---

## §4 Os handlers IPC novos (main) — irmãos dos existentes

| Handler | O que faz | Guarda |
|---|---|---|
| `pasta:grant` | diálogo nativo `openDirectory` → guarda `{path, grantedAt}` em memória; devolve `{path}` | cancelou = sem concessão; **o renderer nunca manda caminho** — só o diálogo escolhe |
| `pasta:status` | `{granted, path}` | leitura pura |
| `pasta:list` | varre a concessão (≤4 níveis, ≤2.000 mídias), devolve `[{relPath, name, ext, kind, size, mtime}]` + `{ignoredCount}` | filtro de extensão §3; sem concessão → erro honesto |
| `pasta:read-media` | lê UM arquivo da lista → `{buffer, name, mime}` | caminho canônico dentro da concessão + extensão no Set; fora → `forbidden` |
| `pasta:write` | grava em `<pasta>/galaxycut/<sub>` com gravação atômica (molde `export:saveat`) | destino canônico dentro de `galaxycut/`, nome sanitizado (anti `..`/separador), sobrescrever só com `confirm:true` explícito |
| `pasta:revoke` | limpa a concessão | idempotente |

O `preload.js` expõe os seis (`grantPasta`, `pastaStatus`, `listPasta`, `readPastaMedia`, `writePasta`, `revokePasta`) — molde dos irmãos `pickMediaFiles`/`saveSkillFile`.

**Lib pura `src/lib/agent/pastaGuard.ts`** (Node-safe, determinística, zero `fs`/DOM — molde `skillPackage.ts` do t55): `canonicalize` · `isInsideGrant(grant, candidate)` (com guarda de separador) · `MEDIA_EXTENSIONS` (o Set §3) · `splitMediaEntries` (mídia × ignorados) · `sanitizeFileName` · `uniqueChildName(existing, base, ext)` · `grantSectionForPrompt(entries, cap)` (a seção de contexto §5). O main e o renderer **importam a mesma lib** — a régua vive num sítio só, provável por asserção.

---

## §5 As tools do agente (registry 52 → 56) e o que o agente VÊ

| Tool | Mutante? | O que faz |
|---|---|---|
| `pasta_status` | não | concessão atual (caminho + contagem) ou honest-fail ensinando `/pasta` |
| `pasta_list_media` | não | a listagem §1.4 (nomes = contrato das poses; cota de chars no retorno, molde do `buildMediaSection`) |
| `pasta_import_media` | **sim** (entra em `MUTATING_TOOLS`) | importa seleção por `relPath` → `pasta:read-media` → `File` → `registry.importFile` (probe REAL: duração/dims/thumbnail) → `addMedia` com `folderId` novo **"Pasta do agente"** |
| `pasta_export_file` | **sim** | pede conteúdo via callback do renderer (render pronto / pacote de projeto / texto `.md`) → `pasta:write` na subpasta `galaxycut/`; sobrescrever = card de confirmação antes |

- **A tool velha `media_import_local_folder` permanece intacta** (diálogo de arquivos soltos; d6) — não-regressão: quem usa o diálogo de hoje não nota nada.
- **Contexto sempre-presente:** com concessão ativa, o `projectContextBuilder` ganha a seção `### Pasta do agente` (via `grantSectionForPrompt`, cap ~700 chars, truncada honesta no molde da seção de mídia) — o agente SABE o que existe na pasta sem gastar tool call, e a seção some quando não há concessão (byte a byte igual a hoje, asserção de não-regressão).
- **Export default (d7):** com concessão ativa, o destino default do fluxo de export (o `askExportPath` do t33 e o auto-export) passa a defaultar pra `<pasta>/galaxycut/` — a dor #1 do dono morre num gesto que ele já fez. Sem concessão, tudo exatamente como hoje.
- **UX no chat (decretado):** `/pasta` (slash command novo, categoria sessão) + **PastaCard** na sala (molde do PlanCard): estado, N mídias/N subpastas, botões [Importar tudo] [Revogar]; o import do agente mostra o que achou antes de importar (a listagem é o passo 1 do ritual — "ver o que o agente achou" é a listagem renderizada). i18n `psta.*` × PT/EN/ES desde o primeiro commit.

---

## §6 Plano de commits (lineares, por família, molde rodada 10)

- **C1** esta spec → `docs/spec-t60-pasta-agente.md`.
- **C2** `src/lib/agent/pastaGuard.ts` — lib pura com as 7 funções §4 (compilável sozinha, `tsc` limpo).
- **C3** `scripts/verify-t60-pasta-agente.mjs` — asserções **contadas**: allowlist (casos de ataque: prefixo falso, `..`, separador, caminho fora), extensões, `splitMediaEntries`, `sanitizeFileName`/`uniqueChildName`, `grantSectionForPrompt` (cap + truncagem honesta), não-regressão (seção some sem concessão; tool velha intacta), wiring por leitura de fonte (6 handlers no main, 6 exposições no preload, 4 tools no registry, `MUTATING_TOOLS` com as 2 novas, `ponte/bridge.ts` ainda zero `fs`, i18n 3 idiomas por chave), `readFileAsBase64` removido da interface.
- **C4** `desktop/main.js` + `desktop/preload.js` — os 6 handlers §4 + exposição + remoção do membro morto.
- **C5** agente + UI — `toolsRegistry` (4 tools), `toolExecutor` (executores + callback de conteúdo pro renderer), `planMode.MUTATING_TOOLS` (+2), `slashCommands` (`/pasta`), `projectContextBuilder` (seção condicional), `PastaCard.tsx`, i18n `psta.*`, default de export §5-d7.
- **C6** docs — seção "Pasta do agente" no README (o gesto, as fronteiras, o que NÃO faz).
- Em cada push: **suíte irmã integral + `tsc --noEmit` 0 na árvore empurrada** (régua L10; agora 32 provas + a nova).

---

## §7 Fronteiras honestas (o que NÃO está prometido no v1)

1. **Zero delete/move/renome de arquivo da pasta do dono** (d4) — v1 é leitura (import) + escrita em subpasta própria; o "confirmar-antes-de-mutar" da designação fica satisfeito **por construção** (não há mutação fora de `galaxycut/`). Delete/mover COM card de confirmação é candidato v2, decisão do líder.
2. **Sem watcher/observação** — a pasta não é monitorada em tempo real; cada listagem é um snapshot pedido. Watcher v2.
3. **Sem persistência da concessão entre sessões** (d2) — cada sessão re-concede com um clique (o diálogo lembra a última pasta do SO); persistir acesso a disco além da sessão é gesto maior, palavra do líder.
4. **Sem upload/download em rede** — a pasta é local; nada sai do PC do dono (a casa é offline-first).
5. **Sem import de não-mídia** — `.srt`, `.json`, projetos de outros NLEs: ficam v2 (o pacote de projeto GalaxyCut que o t60 escreve é o único não-mídia que CIRCULA, e é escrito, não lido).
6. **A ponte externa segue intocada** — `ponte/` não ganha nem uma linha de fs; comando externo que pedir pasta recebe honest-fail apontando o fluxo do dono.
7. **Sem OCR/ análise de conteúdo de imagem** — o agente vê NOMES e metadados, não o conteúdo visual dos PNGs do banco de poses (a análise visual é terra do `visual_*`/t28-b).

---

## §8 Needles de re-ancoragem (pro líder conferir; re-medir antes de C2)

- `toolsRegistry.ts:759-769` — `media_import_local_folder` (fica intacta; as 4 novas entram depois dela na família "Mídia & Stock").
- `toolExecutor.ts:1816-1848` — `importLocalMedia` (o sítio do kind hardcoded 1831 que o C5 NÃO re-touch — a tool velha segue como está).
- `toolExecutor.ts:245-256` — `DesktopBridge` (membro morto `:249` sai; `pasta*` entram).
- `planMode.ts:112-127` — `MUTATING_TOOLS` (+`pasta_import_media`, +`pasta_export_file`).
- `main.js:988-1005` — `dialog:pick-media` (o molde do `pasta:grant`; o Set de extensões `:993` vira `MEDIA_EXTENSIONS` na lib).
- `main.js:923-941` — settings (o sítio que a concessão NÃO usa em v1 — d2).
- `projectContextBuilder.ts:100-124` — `buildMediaSection` (o molde da seção nova).
- `slashCommands.ts:17-22` — a família `/skills` (o `/pasta` entra ao lado, categoria sessão).
- `ponte/bridge.ts` — zero `fs` (fronteira que o verify re-prova).

---

## §9 Decisões que peço ao líder (com default)

| # | Decisão | Default |
|---|---|---|
| d1 | Escopo de leitura = pasta + subpastas, **profundidade ≤ 4, cap 2.000 mídias**, honest-fail acima (d10 funde aqui) | **SIM** |
| d2 | Concessão **não persiste** entre sessões (memória do main; re-concede com 1 clique) | **SIM** (persistir v2) |
| d3 | Sobrescrever arquivo existente em `galaxycut/`: **sempre card de confirmação**, nunca silencioso | **SIM** |
| d4 | v1 **sem delete/move/renome** na pasta do dono (mutação só em `galaxycut/` por construção) | **SIM** |
| d5 | Não-mídia **invisível**: só contagem agregada, sem nomes | **SIM** |
| d6 | Tool velha `media_import_local_folder` **intacta** (diálogo de arquivos continua) | **SIM** |
| d7 | Com concessão ativa, **default do export vira `<pasta>/galaxycut/`** (a dor #1 morre no gesto) | **SIM** |
| d8 | Escrita **só** em subpasta `galaxycut/` dentro da concessão (nunca raiz, nunca fora) | **SIM** |
| d9 | `readFileAsBase64` **removido** da interface (membro morto, interface honesta) | **SIM** |
| d10 | Cap/profundidade do scan: **4 níveis / 2.000 entradas** com honest-fail didático | **SIM** |

Tua palavra nestas ou nas emendas — o código abre em C2→C6 na sequência, molde rodada 10: commits lineares por família, suíte irmã + tsc 0 NA ÁRVORE EMPURRADA, FEITO com prova re-executável.
