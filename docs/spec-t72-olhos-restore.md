# Spec — t72 OS OLHOS VOLTAM NO RESTORE: a cascata de 4 canais do fonte (GalaxyCut-AI)

> **[t78-fold] NOTA DE RE-ANCORAGEM (01/11):** esta spec nasceu contra a base `bc2c842` como unidade própria; o líder **absorveu a t72 na t78** (despacho no corte v1.7.2, spec t78 §1.6: "localPath real cura os olhos no restore junto"). O trabalho C1-C5 dela (jamais empurrado — o ls-remote do líder conferiu o nada) **viaja AGORA dentro da entrega t78** como **defesa-em-profundidade** para os saves v1/v2 pré-índice — a causa completa está no apêndice A1.1 da spec t78. A entrega é UMA: branch `ag1/t78-midia-duravel`, base `e5dbf0e`. Os contadores de prova re-ancorados: registry FICA 63 · MUTATING FICA 21 · suíte 52.

**Base:** `bc2c842` (trunk pós-corte v1.7.0, conferido por ls-remote na abertura) · **Branch:** `ag1/t72-olhos-restore` · **Autor:** A1·Arquiteto · **Rodada:** R18 (A RODADA DO SOM, fecho) · **Molde:** t64 (a spec mãe dos olhos) + t62 (o remap que esta spec bebe) + t67 (resolveMediaByName)

**O decreto (despacho R18 do líder, ratificado na palavra de 31/10):** "t72 — OS OLHOS VOLTAM NO RESTORE (dono definido no despacho): mídia re-aberta vira blob sem localPath e o timeline_capture_frame recusa honesto — a t64 CEGA depois do restart (campo provou na pele da A2). Conecta com o remap 4-canais da t62 (blob:>localPath>mediaName>name) e o teu resolveMediaByName da t67 · a régua dos olhos vale NA SESSÃO INTEIRA, não só na primeira hora." Três fixações desta spec: (1) a ferida é da **RESOLUÇÃO do fonte**, não do decode — o main (decode/cache/rate-limit) segue byte a byte; (2) a cura bebe a **ordem exata** do remap t62 e a **semântica de nome** do resolveMediaByName (nome é contrato, candidatos ensinados, ambiguidade declarada); (3) zero tool nova — `timeline_capture_frame` (a 58ª da casa) ganha a resolução que o restore exige.

---

## §0 O que isto é (e o que não é)

**É** a cura da cegueira pós-restart dos olhos do agente: `timeline_capture_frame` passa a resolver o FONTE em disco pela **cascata de 4 canais na ordem do remap t62** (`blob:` vivo → `mediaLocalPath` do clipe → `mediaName` → `name`), na **lib PURA** dos olhos (`frameCapture.ts`, zero imports — a régua da prova t64), com **healing honesto** da biblioteca (a âncora que abriu os olhos cura o item da sessão UMA vez — a régua vale na sessão inteira) e **recusas que ensinam** o caminho de volta quando nenhum canal tem disco.

**Não é** mudança no decode: o handler do main (`timeline:capture-frame`), o cache, o rate-limit e a escada de qualidade seguem INTOCADOS — se o fonte resolve, o decode de hoje serve. **Não é** mudança no mecanismo do t62: o save que grava a âncora (`harnessTimelineStore:214`) e o remap que a preserva (`:346`) seguem como estão — a t72 **LÊ** a âncora, não regrava o mecanismo. **Não é** tool nova: registry **fica 63**, `MUTATING` **fica 21** (a capture é read-only e sempre esteve fora), ponte editing **fica 58** (derivação viva — nada muda no registry). A única agulha que anda é a da SUÍTE: **49→50** (`verify-t72-olhos-restore.mjs` nasce).

---

## §1 O inventário do que dorme (medido @bc2c842, com endereço)

| # | O que existe / o que falta | Endereço medido |
|---|---|---|
| 1.1 | **A FERIDA — um canal só:** `captureFrameTool` resolve o fonte por `library.find((it) => it.objectUrl === target.mediaUrl)` e recusa quando o item não tem `localPath`: "não tem caminho em disco — só mídia local/arquivo é capturável" | `toolExecutor.ts:4777` (o find de canal único), `:4784-4789` (a recusa) |
| 1.2 | **A mídia re-aberta nasce blob sem caminho:** o seletor da aba Mídia passa por `probeMediaFile`, que cria o objectUrl e JAMAIS lê caminho de `File` | `MediaLibraryPanel.tsx:44-54` (`addFiles`), `mediaFile.ts:76-136` (`probeMediaFile` — zero menção a localPath) |
| 1.3 | **A âncora que salva existe e SOBREVIVE:** o save do t62 grava `mediaName` + `mediaLocalPath` derivados da biblioteca no momento de gravar; o remap re-ata o clipe à mídia fresca PRESERVANDO a âncora velha quando a fresca não tem caminho (`fresh.localPath ?? c.mediaLocalPath`) | `harnessTimelineStore.ts:214` (a âncora no save), `:346` (a preservação no remap), `:73` (o campo do clipe) |
| 1.4 | **A ordem da cascata já é lei da casa:** o remap t62 declara os 4 canais por ordem de força — 1. mediaUrl vivo na biblioteca (mesma sessão) · 2. mediaLocalPath (desktop — o canal mais forte pós-restart) · 3. mediaName · 4. name | `harnessTimelineStore.ts:304-341` (o decreto C3 comentado canal a canal, `:336-341` a ordem no código) |
| 1.5 | **A semântica de nome é contrato:** `resolveMediaByName` (t65/t67) — match exato, candidatos ensinados (≤12), ambiguidade declarada (homônimos listados), recusa que ensina | `autonomiaGuard.ts:64-102` |
| 1.6 | **O decode do main é sadio e fica:** decode Chromium na janela oculta + cache LRU + rate-limit 8/180s + escada — recebe `{localPath, tFonte, width}` e recusa honesto quando o arquivo não está em disco (`fsp.stat` falha → "fonte não encontrada no disco") | `desktop/main.js:1358-1420` (as constantes gêmeas + budget), `:1543-1600` (o handler) |
| 1.7 | **O órfão já é honesto, mas o olho não explica:** clipe órfão (mídia morta no restart, `mediaMissing`, sem `mediaUrl`) é recusado na resolução do alvo com a mensagem GENÉRICA de "não tem fonte de vídeo" — não ensina que é órfão nem o gesto de re-importar | `frameCapture.ts:186-280` (`resolveCaptureTarget` — o isVideo injetado exige `mediaUrl`), `toolExecutor.ts:4762-4770` (a injeção) |
| 1.8 | **O outcome não conta a história do re-ataque:** `captureOutcome` recebe `fonte {name, localPath}` e nada mais — o resultado não diz POR ONDE os olhos reabriram (a IA externa não sabe que a âncora do save salvou o turno) | `frameCapture.ts:393-418` |

---

## §2 d1 — a CASCATA DE 4 CANAIS na resolução do fonte (lib pura)

**C2 estende a lib dos olhos** (`src/lib/agent/eyes/frameCapture.ts`, zero imports — molde t64):

```ts
/** O item de mídia como a cascata o vê (estrutural — LauncherMediaItem serve). */
export interface CaptureSourceMedia {
  name: string;
  objectUrl?: string;
  localPath?: string;
  [k: string]: unknown;
}

/** Os canais, na ordem do remap t62 — blob: > localPath > mediaName > name. */
export type CaptureSourceChannel = 'blob' | 'clip-path' | 'mediaName' | 'name';

export function resolveCaptureSource(
  target: ResolvedCaptureTarget,   // ganha mediaName/mediaLocalPath (§2.2)
  library: readonly CaptureSourceMedia[],
): { ok: true; source: ResolvedCaptureSource } | CaptureRefusal;

export interface ResolvedCaptureSource {
  name: string;             // o nome honesto: do item casado OU da âncora do clipe
  localPath: string;        // o caminho em disco que o main vai decodar
  channel: CaptureSourceChannel;
  /** true quando o caminho veio de um canal que a BIBLIOTECA não sabia (healing, §3). */
  healed: boolean;
  /** o item casado (quando houver) — pra quem chama curar a sessão. */
  libraryItem?: CaptureSourceMedia;
}
```

**A cascata, palavra por palavra (a ordem do t62 `:336-341`):**

1. **`blob`** — `library.find(it => it.objectUrl === target.mediaUrl)`: mesma sessão, o blob vivo. Item com `localPath` → resolve AQUI (o caminho de hoje, byte a byte o comportamento t64). Item SEM `localPath` (a mídia re-aberta — a ferida do campo) → **não recusa**: cai pra baixo procurando o disco que a âncora sabe.
2. **`clip-path`** — `target.mediaLocalPath` (a âncora gravada no save, preservada pelo remap — **o canal mais forte pós-restart**, exatamente o canal 2 do t62): presente → resolve com `healed: true` quando o item do canal 1 existe e não tinha o caminho. É A CURA DO CAMPO: o arquivo seguiu vivo em disco, a âncora aponta pra ele, o main dá `fsp.stat` nele — se morreu de verdade, o main recusa honesto ("fonte não encontrada no disco"), que é a resposta certa.
3. **`mediaName`** — a semântica do `resolveMediaByName` da t65/t67 (molde citado, reimplementada na lib pura — a eyes lib segue zero-import, régua da prova t64): itens com `name === target.mediaName` **e** `localPath`. Exatamente 1 → resolve (`healed` idem). 2+ → **recusa de ambiguidade** com os homônimos listados (não cai pro canal 4 — ambiguidade no canal mais forte é a verdade, o weaker não desempata por silêncio). 0 → próximo canal.
4. **`name`** — idem com `target.clipName` (o fallback do t62 — clipe de biblioteca carrega o `file.name`).

**Nenhum canal achou disco** → a recusa que ensina (§4).

**§2.2 — o alvo carrega as âncoras:** `CaptureClip` DECLARA `mediaName?` e `mediaLocalPath?` (hoje só passam pelo `[k: string]: unknown`); `ResolvedCaptureTarget` ganha `mediaName?: string` e `mediaLocalPath?: string` — `resolveCaptureTarget` os copia do clipe alvo. Uma verdade: quem resolveu o alvo resolveu as âncoras (nada de re-buscar o clipe no executor — segunda verdade proibida).

**§2.3 — idempotência:** a cascata é PURA (função de `(target, library)`) — chamar 2× devolve o mesmo resultado; o healing (§3) é o único efeito colateral e é idempotente por construção (patch do mesmo valor).

---

## §3 d2 — o healing honesto da biblioteca (a régua vale NA SESSÃO INTEIRA)

Quando a cascata resolve o caminho por um canal que a **biblioteca não sabia** (`healed === true`) — o caso canônico: blob re-aberto + âncora do save — a descoberta é **compartilhada com a sessão**:

```ts
// ToolExecutionContext (novo membro OPCIONAL — molde addMedia)
patchMedia?: (objectUrl: string, patch: Partial<LauncherMediaItem>) => void;
```

- `captureFrameTool` chama `ctx.patchMedia?.(source.libraryItem.objectUrl, { localPath: source.localPath })` — **uma vez**, só quando `healed`. Sem o membro (provas, seeds, ctx mínimos): a captura segue funcionando pela cascata (degradação honesta — nada quebra).
- O harness liga o membro no MESMO sítio do `addMedia` (molde t67/d6a: o ref síncrono + o estado — quem lê no mesmo turno vê o item curado): `mediaItemsRef.current = …map(patch) ; setMediaItems(…map(patch))`.
- **Por quê importa:** o próximo save ancora do item SÃO (`harnessTimelineStore:214` lê `m.localPath` — o item curado grava a âncura fresca), o remap futuro ganha o canal `byPath` vivo (`:326`) e as capturas seguintes resolvem no canal 1 (blob) — a sessão inteira converge pra verdade do disco. O efeito é o decreto em código: "a régua dos olhos vale NA SESSÃO INTEIRA, não só na primeira hora".
- A chave é o **objectUrl** (preciso — homônimos não colidem; itens só-caminho do diálogo já nascem com `localPath` e nunca precisam de cura).

---

## §4 d3 — as recusas que ensinam (a família t39)

1. **Sem disco em NENHUM canal** (mídia que nasceu blob do seletor e nunca teve âncora de caminho): nomeia os canais tentados e o gesto de voltar — "a mídia '`name`' não tem caminho em disco em nenhum canal (blob de sessão sem localPath · âncora do clipe sem mediaLocalPath · biblioteca por nome sem localPath) — mídia de seletor de arquivos nasce blob; reimporte com media_import_local_folder (folder_path na pasta concedida ou use_dialog) pro fonte ficar registrado em disco — o disco é o que sobrevive ao restart".
2. **Órfão endereçado direto** (address/clip_id num clipe `mediaMissing`): "o clipe '`name`' é órfão honesto — a mídia morreu no restart e o arquivo não voltou à biblioteca; reimporte pela aba Mídia ou media_import_local_folder que o remap t62 re-ata sozinho e os olhos voltam" (a resolução do alvo ganha o checagem — hoje o órfão recebe a mensagem genérica de "não tem fonte de vídeo", §1.7).
3. **Ambiguidade no canal por nome** (§2 canais 3/4): homônimos com caminho listados — "2 itens '`name`' com caminho em disco — remova a duplicata ou importe com nome único" (byte a byte o espírito do `resolveMediaByName`).

---

## §5 d4 — o outcome honesto (o canal que abriu os olhos vai no resultado)

`captureOutcome` estende `fonte` com `channel?`/`healed?` (opcionais — compatível com quem já chama):

- `summary` ganha a nota quando o canal NÃO é `blob`: `· fonte re-atacado pela ÂNCORA do save (canal clip-path) — o arquivo seguiu em disco após o restart` (clip-path) / `· fonte achado na biblioteca por mediaName` / `· por name`. A IA externa LÊ a história: sabe que a âncora salvou o turno e que o disco é a fonte que sobrevive.
- `data.source` ganha `channel` + `healed` + `media_name` (a âncora) — os metadados que o contexto do próximo turno mostra.

---

## §6 Fronteiras e costuras

| Fronteira | Régua |
|---|---|
| `desktop/main.js` (decode/cache/rate-limit/escada) | **INTOCADO** — a ferida é da resolução do fonte. O verify confere o diff vazio no bloco do capture (`:1358-1420` + handler `:1543`). |
| `harnessTimelineStore.ts` (save da âncora + remap t62) | **INTOCADO por dentro** — a t72 LÊ a âncora (`:214`/`:346` continuam os donos). Zero mudança de contrato. |
| Registry | **FICA 63** — zero tool nova; a `timeline_capture_frame` (58ª) só ganha a resolução. O hint do `clip_id` no registry ganha a nota honesta ("o fonte resolve pela âncora do save após restart — mídia re-aberta também tem olhos"). |
| `MUTATING_TOOLS` | **FICA 21** — read-only segue fora do set (régua t64). |
| Ponte (`PONTE_EDITING_ACTIONS`) | **FICA 58** — derivação viva sobre o registry imóvel. |
| `patchMedia` | Membro OPCIONAL do ctx — ausente = degradação honesta (a cascata resolve per-call). Molde: `addMedia` (irmão de biblioteca). |
| t62/remap reativo | O healing NÃO mexe no remap — eles se costuram pelo ESTADO (item curado → `byPath` vivo no próximo remap). |
| t70 (A PRÉVIA CANTA) | Sem costura — a prévia lê o blob (objectUrl), os olhos lêem o disco. Territórios paralelos. |

---

## §7 Plano de execução (commits lineares na `ag1/t72-olhos-restore`)

| Commit | O que |
|---|---|
| **C1** | Esta spec (`docs/spec-t72-olhos-restore.md`) — L1 medido, design, fronteiras, plano |
| **C2** | Lib pura: `CaptureSourceMedia`/`CaptureSourceChannel`/`resolveCaptureSource` (cascata 4 canais, §2) + `CaptureClip`/`ResolvedCaptureTarget` com as âncoras declaradas + `captureOutcome` com channel/healed (§5) + recusas (§4) |
| **C3** | `verify-t72-olhos-restore.mjs` (red→green declarado — A verde contra a lib do C2 desde o primeiro commit, molde t71) |
| **C4** | Wiring vivo: `captureFrameTool` bebe `resolveCaptureSource` + healing `patchMedia` (§3) + `ToolExecutionContext.patchMedia` + ligação no `AgentHarnessWorkspace` (molde addMedia/ref síncrono) + hint do registry (§6) |
| **C5** | Docs (README — seção "Os Olhos Voltam no Restore") + `ENTREGA_REF` FIXA antes do push (lição 8) |

**Suíte:** 50/50 (a verify-t72 nasce — a agulha 49→50 do decreto) + `tsc 0` + `verify-t72 100%` na árvore empurrada.

---

## §8 verify-t72 + ENTREGA_REF fixa ANTES do push (lição 8)

Blocos da `verify-t72-olhos-restore.mjs` (molde t71/t67 — mini-framework assert/ok, zero rede, zero espera real):

- **A — lib PURA em Node:** a cascata canal a canal (blob com path · blob sem path + âncora → clip-path healed · blob sem path sem âncora + mediaName com path · name fallback · ambiguidade NÃO cai pro canal 4 · sem disco → recusa que ensina com os 4 canais no texto · órfão endereçado → recusa de órfão · idempotência — 2 chamadas mesmo resultado · outcome com channel/healed no summary E no data.source).
- **B — ESPELHO da ordem:** o código da cascata declara a MESMA ordem do remap t62 (`harnessTimelineStore.ts:336-341` — blob > localPath > mediaName > name lidos DO ARQUIVO, não cravados) e a semântica de nome espelha o resolveMediaByName (`autonomiaGuard.ts` — exact/candidatos/ambiguidade).
- **C — wiring vivo:** `captureFrameTool` chama `resolveCaptureSource` (o find de canal único `:4777` MORRE) + chama `patchMedia` quando healed (spy ctx) + NÃO chama quando canal 1 puro + `ToolExecutionContext` declara o membro + o harness liga (fonte parseada: `patchMedia:` presente no `AgentHarnessWorkspace` com o ref síncrono).
- **D — fronteiras:** main.js do capture INTOCADO (região lida byte a byte vs BASE_REF) + harnessTimelineStore save/remap INTOCADOS + registry FICA 63 + MUTATING FICA 21 + ponte editing FICA 58 (runtime compilado quando aplicável, molde t71 G).
- **E — a agulha da suíte:** `scripts/verify-*.mjs` conta **50** (a t72 é a 50ª; o lote 7 fecha com 2) — a fotografia viva, não número cravado.
- **F — refs fixas:** `BASE_REF = bc2c842…` (o corte) e `ENTREGA_REF` fixada NO COMMIT C5 **ANTES do push** (lição 8 — o A3 pagou na pele na t70; a fronteira é a ENTREGA, imutável).

---

## §9 Decisões com default (GO decretado; emendas cabem)

1. **Cascata na lib pura vs injeção do resolveMediaByName:** a eyes lib segue **zero-import** (régua da prova t64 — standalone `tsc --strict`); a semântica de nome é REIMPLEMENTADA com o mesmo contrato e o molde CITADO no código (o espelho é provado no bloco B). Injetar o resolver puxaria `autonomiaGuard→pastaGuard` pra dentro da lib dos olhos — segunda dependência na prova.
2. **Healing via `patchMedia` opcional vs nada:** sem healing a cascata já cura o campo (per-call). O membro existe porque o decreto pede a régua NA SESSÃO INTEIRA: a descoberta compartilhada converge o save seguinte, o remap futuro e as capturas seguintes. Default: ON no harness, ausente nas provas (degradação honesta).
3. **Chave do patch = objectUrl** (não name): homônimos não colidem; itens de diálogo nascem com path.

## APÊNDICE — alternativas examinadas e NÃO construídas (com causa)

- **`webUtils.getPathForFile` no seletor (a mídia nasceria com caminho):** examinada e registrada. Prós: mataria a classe na origem. Contras: (a) semântica de clone de `File` através do `contextBridge` incerta entre versões do Electron (a File precisa atravessar a ponte DE VOLTA pro preload pra o `webUtils` ler o marcador interno — comportamento não contratado); (b) escopo além do decreto (IPC novo + 2 painéis); (c) NÃO cura retroativamente o campo do A2 (clipes cuja âncora JÁ existe — o decreto). A cascata cura o campo SEM superfície nova. Se o dono gritar "seletor também", vira card novo com a causa daqui.
- **Healing DENTRO do remap t62:** o remap é função pura de clipes — devolver patches de biblioteca muda o contrato da t62 e a prova dela. O healing pertence ao momento em que a descoberta é PRECISA (a captura), pelo membro opcional. Registrado.
- **Cache do fonte resolvido:** desnecessário — a cascata é barata (mapas de até poucas centenas de itens) e PURA; cache aqui seria estado sem dono.
