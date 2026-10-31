# Spec — t67 TRACKS CERTOS: a faixa certa, a barra que nasce, o ouvido que acha a voz (GalaxyCut-AI)

> **Status:** SPEC-FIRST para veredito do líder (decreto R17 `mvv5yvqzm9m7y` + emenda `mvv6dhcg0kvup` [d3/d4 + princípio da autoridade] + emenda 2 `mvvdgynucgtc2` [d5/d6] — "o áudio entrou na camada errada, ficou na V1… a IA poderia mexer e arrumar tudo isso" / "criar nova barra de timeline de alguns dos V1, V2… se precisar, move pra onde quiser os clipes").
> **Base medida:** `agZ/fase-1` @`daffd44` (v1.6.0 no ar; tudo abaixo tem endereço nesta árvore).
> **Molde:** spec-t55/spec-t60/spec-t65 (§0–§10). Nenhuma linha de runtime antes da palavra do líder — GO contínuo decretado nos defaults d1–d6.
> **Autor:** A1·Arquiteto (ag1) · branch `ag1/t67-tracks-certos`.

---

## §0 O que isto é (e o que não é)

**É** a cura das 6 feridas de tracks do campo (v1.6.0, skill Dynamic Shorts do dono, livro de razão da A2 re-verificado endereço por endereço pelo líder): o **drop/insert da UI roteia por tipo** (mp3 nunca mais nasce na V1), a IA **move clipe entre faixas** (`track` no `timeline_update_clip`), a IA **cria/apaga/silencia faixa** (`timeline_add_track` / `timeline_remove_track` / `timeline_update_track` — a autoridade completa da barra, princípio ratificado: toda operação da UI tem caminho por ferramenta ou recusa honesta documentada), o **ducking acha a voz** (o portador de voz nunca é música), e o **insertBroll resolve o que baixou** (causa raiz medida: a biblioteca lida no MESMO turno devolvia o array do closure velho) com **zoom que encolhe** (piso 40 — o logo paisagem cabe na zona de topo).

**Não é** refactor do modelo de clipes: `TimelineClipItem.trackIndex: number` segue o contrato; o que nasce é a **lista de faixas viva** (`harnessTracks`) — a espinha estrutural de 5 (V1/V2/T1/A1/A2) **intocável** + as extras que o agente cria. **Não é** a t70 (prévia com áudio — A3) nem t68 (barrinha da concessão — A3): território disjunto declarado (§8). **Não é** a t71 (melhorador de áudio): a minha próxima, corta do trunk pós-merge da t67 com re-ancora 62→63 (agulha minha, §8.3).

---

## §1 O inventário do que dorme (medido @daffd44, com endereço)

### 1.1 As 6 feridas, cada uma com o endereço exato

| # | Ferida (campo do dono) | Endereço medido |
|---|---|---|
| d1 | mp3 arrastado aterrissou na **V1**, anexado APÓS o vídeo (60.1→79.3s, mesma track) | `AgentHarnessWorkspace.tsx:378-399` `insertMediaToTimeline` — `trackIndex: 0` **hardcoded** (`:388`), `mediaKind` **ausente**, insere no lastEnd **global** (`:381` — a conta exata do campo: 60.1+19.2) |
| d2 | IA move start/position mas **NÃO a camada** ("a IA poderia mexer e arrumar") | `toolsRegistry.ts:193-232` `timeline_update_clip` sem param `track`; handler `updateClip` (`toolExecutor.ts:1277`) |
| d3 | "às vezes a trilha certa AINDA NÃO EXISTE" (2ª narração, música/SFX separados) — IA **não cria faixa** | Modelo FIXO: `HARNESS_TRACK_IDS` 5 (`autonomiaGuard.ts:105`); lanes `TRACKS` 5 (`TimelineCodeView.tsx:63-69`); `harnessTrackKind` por índice (`harnessExportBridge.ts:128`); **clamp silente 0..4 no export** (`:350-352` — clip em faixa 5+ viraria A2 calado: a segunda verdade que esta spec MATA); t62 persiste **só clips** (`StoredHarnessTimeline` v1, `harnessTimelineStore.ts:86-90`); a engine REAL já é dinâmica (`store.ts:967-990`) — o poder existe, o registry não expõe |
| d4 | IA não apaga/silencia faixa; a engine recusa **em silêncio** | `store.ts:981-990` `removeTrack`: `if (used) return` (`:984`), última-do-tipo `return` (`:986`) — zero feedback; `toggleTrack` (`:965`) viva e nunca exposta |
| d5 | ducking **cego pra voz**: "nenhum trecho de fala detectado" com a voz a −11.3 LUFS (3 repros #176/#208/#211) | `toolExecutor.ts:3949` `applyAutoDuckingTool` — `music` = `audio && trackIndex===3` (`:3950-3953`) engole a VOZ mp3; `!music.includes(c)` (`:3984`) a exclui dos voiceClips **ANTES** de `isVoiceCarrierClip` (`:3987`) avaliar |
| d6a | insertBroll baixa o asset e **não acha** ("insira pelo botão da aba Mídia", 3 repros #204/#212/#213) | **CAUSA RAIZ medida (além do decreto):** `AgentHarnessWorkspace.tsx:591-592` — `getMediaLibrary: () => mediaItems` lê o **closure do render**; `addMedia: setMediaItems` é assíncrono → na MESMA execução (download `:2667` → lookup `:2816`) a leitura devolve o array **velho**. O `timeline_add_clip` acerta porque roda no **turno seguinte** (closure novo). O lookup em si (`:2816` `[...lib].reverse().find(nome exato)`) é a segunda verdade: resolve diferente do `resolveMediaByName` |
| d6b | logo 2730×2178 (AR 1.25) **não cabe** na zona de topo sem cortar | `toolExecutor.ts:1321` clamp `num(params.zoom_pct, 100, 200)` proíbe imagem MENOR que o contain-fit; registry `:216` "(100..200)". **Agulha cruzada:** `harnessExportBridge.ts:176` `c.zoomPct >= 100` — zoom <100 hoje **não vira scale**; esticar o piso sem estender o carry nasce segunda verdade (tool diz 40%, export desenha 100%) |

### 1.2 As peças que JÁ existem (o t65/t62 pagaram a entrada)

- **Routing por kind pronto pra consumir**: `trackForKind`/`compatibleTrack`/`trackMismatchNote`/`findHarnessSlot`/`buildHarnessClip`/`clipDurationFor` (`autonomiaGuard.ts` — a lib PURA da t65; o `insertMediaToTimeline` passa a beber da MESMA fonte que a tool do agente: uma verdade só).
- **Resolução por nome única**: `resolveMediaByName` (`autonomiaGuard.ts:60`) — exato/ambíguo/candidatos; o `timeline_add_clip` já usa (`toolExecutor.ts:754`); o insertBroll adota (§7.1).
- **Engine dinâmica real**: `addTrack`/`removeTrack`/`toggleTrack` (`store.ts:967-990`) — o export bridge constrói tracks do zero a cada sync (`buildEditorState:299-370`), já tolera índices além de 4 no NOME (`TRACK_NAMES[i] ?? 'Trilha ${i}'` `:367`) — falta o KIND certo e o fim do clamp.
- **Persistência versionada**: `StoredHarnessTimeline.version` (`harnessTimelineStore.ts:108`) — o campo v2 nasce sem quebrar v1 (§4.4).
- **Guarda humana por categoria**: `allowedTracks` (`TimelineCodeView.tsx:144-150`) — legenda→[2], código→[0,1], áudio→[3,4], mídia→[0,1]: a régua de compatibilidade que a lib unifica (§3.2).
- **O portador de voz existe**: `isVoiceCarrierClip` (`voiceCarrier.ts`, t61) — só precisa ser consultado ANTES da exclusão de música (§6).

---

## §2 d1 — o drop/insert da UI roteia POR TIPO

**A cura** (`AgentHarnessWorkspace.tsx` `insertMediaToTimeline`): o item da biblioteca entra pela MESMA régua da tool — `kindOfMedia`-equivalente (`item.kind`), `trackForKind` → `video→V1 · image→V2 · audio→A1`, `findHarnessSlot` (nunca empilha, **vão na track ALVO**, não o lastEnd global — o "anexado após o vídeo" morre), `buildHarnessClip` (com `mediaKind` **sempre** e `color` por faixa), `clipDurationFor` (duração REAL; imagem 4.8s default declarado). Sem `kind` no item (legado) → `video` com nota no terminal (comportamento atual declarado, nunca silêncio). Terminal + worklog continuam narrando (a diferença: agora narram a FAIXA certa).

**Não muda**: `insertRemotionToTimeline` (já roteia V2 por design, t13); o drag-entre-lanes humano (`allowedTracks` da UI segue o clamp por categoria — o humano NUNCA pôde arrastar mp3 pra V1; a ferida era o NASCIMENTO, §1.1-d1).

---

## §3 d2 — `timeline_update_clip` ganha `track` (a IA ARRUMA a camada)

```
track  enum  — 'V1'|'V2'|'T1'|'A1'|'A2'|<id extra: 'V3','A3','T2'…> (faixa destino do clipe)
```

**§3.1 Resolução contra a LISTA viva** (`ctx.getTracks()`): id estrutural → índice 0..4; id extra → índice da lista; id inexistente → **recusa que ensina** listando as faixas reais (+ se casa com `add_track`, aponta §4.3).

**§3.2 Compatibilidade por CATEGORIA (regra unificada na lib)** — `allowedTrackIdsForClipCategory(clip)`: legenda/caption → faixas de **texto**; código TSX → faixas de **vídeo**; `mediaKind audio` → faixas de **áudio**; mídia vídeo/imagem → faixas de **vídeo**. Pedido fora da categoria → **recusa honesta que ensina** ("mp3 é áudio — peça 'A1' ou crie 'A3' com timeline_add_track"), NUNCA redirecionamento silencioso (a IA decide; o guard declara — a mesma régua do `trackMismatchNote` da t65, agora por categoria). A régua mora na **lib pura** (§4.1); o clamp humano da UI (`allowedTracks`) é o gêmeo visual — unificação completa registrada no apêndice (§10.1).

**§3.3 Mutação** — `trackIndex` do clipe reescrito, `changes` narra ("faixa V1→A1"), worklog decide (`timeline_update_clip` com a origem/destino). Gate t24: a tool **já é** MUTATING — o param novo segue o mesmo gate (zero mudança em `MUTATING_TOOLS` por causa do d2).

---

## §4 d3 — `timeline_add_track` NASCE (+ o modelo de faixas vivo)

### 4.1 O modelo (lib pura, `autonomiaGuard.ts`)

```ts
interface HarnessTrackDef { id: string; kind: 'video'|'text'|'audio'; label: string; }
defaultHarnessTracks(): HarnessTrackDef[]          // a espinha: V1,V2,T1,A1,A2
nextTrackId(tracks, kind): string                  // V3/A3/T2… (continua a sequência POR kind)
addHarnessTrack(tracks, kind, label?): {tracks, def}   // appends {id, kind, label: label ?? `${id} · ${nome}`}
removeHarnessTrack(tracks, id, opts): Result       // GUARDA (§5)
toggleHarnessTrack(tracks, id, field): tracks      // muted/hidden flip
resolveTrackId(id, tracks): {index, def} | null    // resolução ÚNICA (d2/d3/add_clip bebem daqui)
allowedTrackIdsForClipCategory(clip, tracks): string[]  // §3.2
```

**Estado no workspace**: `harnessTracks: HarnessTrackDef[]` (default espinha; restaurado da persistência v2 §4.4). Lanes da UI (`TimelineCodeView`) recebem `tracks?: HarnessTrackDef[]` (default = espinha — zero quebra dos 2 call sites atuais). Extra track = **índice = posição na lista** (5, 6, …) — o `trackIndex` do clipe segue sendo o contrato.

### 4.2 A tool

```
timeline_add_track(kind*, label?)  →  kind: 'video'|'audio'|'text'  (MUTATING — gate t24 no molde das irmãs)
```
Retorno: `{track_id, track_index, kind, label}` + summary ensinando o passo seguinte ("monte clipes nela com timeline_add_clip(track='A3')"). `muted/hidden` nascem `false`. O `HARNESS_TRACK_INDEX` fixo da t65 vira consulta à lista (as 5 primeiras posições são a espinha — **byte a byte** os índices atuais).

### 4.3 A costura com a t65 (a escolha REGISTRADA que o decreto pediu)

`timeline_add_clip` com `track` **inexistente**: **RECUSA QUE ENSINA apontando o add_track** — NÃO criação automática. Causa registrada: criar faixa é mutação **estrutural visível** (a barra nasce na UI do dono); a casa não muda estrutura às costas do usuário; o agente tem a tool explícita a um comando de distância; `add_clip` fica puro (monta clipe, nunca nasce barra como efeito colateral). Padrão reconhecível (`/^[VAT]\d+$/i`) → recusa com o caminho; texto livre → routing default por kind (comportamento t65 intacto, declarado no retorno).

### 4.4 Persistência t62 v2 (a faixa sobrevive ao restart)

`StoredHarnessTimeline` v2 = `{version: 2, savedAt, clips, tracks?: HarnessTrackDef[]}` — **tracks gravadas SÓ quando extras existem** (espinha default não polui o registro). v1 lido intacto (sem `tracks` → espinha). O save debounce/pagehide existente grava as tracks junto; o restore semeia as extras. Round-trip t62 preservado (a prova re-ancorada roda verde — §9/C4).

### 4.5 O export bridge SEM clamp (a segunda verdade morre)

`buildEditorState(…, opts.tracks?)`: `usedTracks`/`kind`/`name` vêm da **LISTA** (default espinha); clip em `trackIndex` **sem faixa** → warning honesto (`"X" não entrou no export: trackIndex N não existe na lista de faixas`), **nunca** clamp silencioso. `harnessTrackKind` consulta a lista (a aritmética por índice vira fallback declarado). Código TSX continua em faixas de **vídeo** da lista (camada visual — nota do `toEditorCodeClip` preservada).

### 4.6 Registry: **59→62** (três nascimentos, um conceito cada)

`timeline_add_track` · `timeline_update_track` · `timeline_remove_track` — header honesto `62 Official`; `PONTE_EDITING_ACTIONS` deriva viva (**editing 54→57**); `MUTATING_TOOLS` **18→21** (as três são mutantes no molde das irmãs). A contagem é design meu como decretaste ("add_track entra onde fizer sentido, sem duplicar conceito"): cada operação da UI de faixa (criar/apagar/toggle) = 1 ferramenta = 1 verdade. **Cascata declarada:** a t71 (`audio_enhance_voice`) re-ancora **62→63** (agulha minha, §8.3).

---

## §5 d4 — autoridade COMPLETA da barra (remove + mute/hide)

**§5.1 `timeline_remove_track(track*, remove_clips?)`** (MUTATING). Guarda no molde das irmãs destrutivas:
- faixa **estrutural** (as 5 da espinha) → **recusa honesta documentada** ("V1/A1 são a espinha do harness — a estrutura mínima do projeto não se apaga"); a engine real segue podendo (a UI do editor clássico é território dela);
- extra **com clipes** e sem `remove_clips` → recusa com o porquê + contagem ("A3 tem 4 clipe(s) — apagar camada cheia é destrutivo; confirme com remove_clips=true");
- extra com clipes e `remove_clips: true` → **intenção explícita**: remove a faixa E os clipes, worklog narra os nomes (destrutivo auditável);
- **última do kind** → recusa (molde `store.ts:986` — o agrupamento por tipo nunca fica órfão);
- vazia → remove limpa.
A recusa **em silêncio da engine** (`store.ts:984-986`) não é mais o contrato do agente: a tool consulta ANTES e responde COM CAUSA (a régua da casa, nunca mudo).

**§5.2 `timeline_update_track(track*, muted?, hidden?, label?)`** (MUTATING). Expõe o `toggleTrack` da engine (`store.ts:965`): `muted`/`hidden` boolean → flip declarado (o áudio/visual da faixa no mix — o campo viaja no `Track` do export bridge); `label` renomeia (a barra da UI mostra). Retorno com o estado novo completo da faixa. Id inexistente → recusa ensinando (§3.1).

**§5.3 Apêndice ratificado** — ver §10.1 (as lacunas de autoridade mapeadas viram fila organizada, não surpresa de campo).

---

## §6 d5 — o ducking ACERTA a voz (o portador de voz nunca é música)

**A cura em UMA ordem** (`applyAutoDuckingTool:3950`): o veto entra DENTRO do filtro de música —

```ts
const music = clips.filter((c) =>
  c.mediaUrl && c.mediaKind === 'audio' && (c.trackIndex === 3 || musicNome) && !isVoiceCarrierClip(c));
```

Um clipe **portador de voz** (t61) NUNCA é música pro ducking — ele cai nos `voiceClips` (o `!music.includes(c)` de `:3984` passa a não excluir a voz porque a voz já não está em `music`). **Nota honesta no resultado**: `data.voice_defended: [{clip, why: 'portador de voz (t61) — excluído do filtro de música'}]` + menção no summary quando defender alguém — o campo ("a voz mp3 NA MESMA A1 vira música pro algoritmo") vê a defesa. **Vetor que diferencia**: voz `kind=audio` na trackIndex 3 + música wav na MESMA faixa → o ducking **acha a voz** (o caso exato do dono, 3 repros). O caminho captions-first (`:3969`) segue byte a byte (legendas word-sync nem passam pelo VAD — a régua da A2 preservada).

---

## §7 d6 — o insertBroll HONESTO (a biblioteca fresca + a régua única de zoom)

### 7.1 A causa raiz cura-se NA FONTE (espelho síncrono)

`AgentHarnessWorkspace.tsx`: `mediaItemsRef` (espelho síncrono) — `addMedia` atualiza o ref **e** o state; `getMediaLibrary` lê o **ref**. O closure-stale morre para TODAS as tools que baixam-e-lem na mesma execução (insertBroll, download, import por caminho), não só para o lookup do b-roll. O state segue sendo a verdade das renders (o ref é o espelho de leitura síncrona — mesma família do `toolContextRef`).

### 7.2 A resolução UNIFICADA (a segunda verdade morre)

O lookup `:2816` (`[...lib].reverse().find(nome exato)`) é substituído por **`resolveMediaByName`** (a MESMA fonte do `timeline_add_clip`): exato único → usa; homônimos → recusa de ambiguidade (o `.reverse()` "último vence" morre — ambiguidade ENSINA, casa nunca chuta); ausente → recusa com candidatos (a IA corrige na hora em vez de "insira pelo botão da aba Mídia"). O `buildBrollClip` segue byte a byte (substrato t59 intacto).

### 7.3 O zoom que ENCOLHE (piso 40, escolha REGISTRADA)

**Escolha: esticar o piso para 40** (não `fit_to: top_zone`). Causa registrada: o zoom já é a régua única de sizing da tool — um segundo conceito (`fit_to`) duplicaria a verdade; a matemática da zona é da IA/skill (a skill do dono manda a régua por zona); o piso 40 resolve o caso medido (2730×2178 → contain 1080×862 → ×0.4 = **432×345**, cabe na zona de topo ~20-30% sem cortar). Mudanças: clamp `num(params.zoom_pct, 40, 200)` (`:1321`) + registry `:216` "(40..200 — abaixo de 100 encolhe sob o contain-fit; p/ logo paisagem em zona de topo)" + **o carry do bridge** (`harnessExportBridge.ts:176`): `c.zoomPct >= 40 → scale = zoomPct/100` (sem isso o export mentiria para todo zoom <100) + o punch-in (`:1085`) ganha o MESMO clamp 40..200 (régua única do campo). **Nota honesta**: a prévia do harness desenha b-roll contain-fit (o zoom materializa no EXPORT — preview por frame é território t70/t51; registrado, não escondido).

---

## §8 Fronteiras e costuras

**§8.1 Território desta entrega** (disjunto dos outros agentes, pro merge do líder): `toolsRegistry.ts` (3 tools + param `track` + zoom desc) · `toolExecutor.ts` (handlers + `updateClip.track` + ducking `:3950` + insertBroll `:2816` + clamps `:1321/:1085` + `ToolExecutionContext.getTracks/setTracks`) · `autonomiaGuard.ts` (lib §4.1) · `AgentHarnessWorkspace.tsx` (insertMediaToTimeline + `harnessTracks` + ref mídia + ctx + save/restore v2) · `harnessTimelineStore.ts` (v2) · `harnessExportBridge.ts` (tracks + sem clamp + zoom carry) · `TimelineCodeView.tsx` (prop tracks) · `AgentCommandCenter.tsx` + `usePonteExternalTurn.ts` (forwarding `getTracks/setTracks`) · `planMode.ts` (MUTATING 21) · verify-t67 NOVO + re-ancoras F7b irmãs · README/docs. **A3-t68** (PastaCard/composer) e **A3-t70** (áudio da prévia em `AgentHarnessWorkspace` — o `.play()` `:509`) não têm arquivo em comum com as minhas agulhas (o t70 toca o workspace, mas nas costuras de playback — agulhas declaradas no FEITO pro merge).

**§8.2 O que NÃO muda**: `PONTE_FORBIDDEN_TOOLS` (5) · derivação viva da ponte · gate t24 no molde das irmãs · `resolveMediaByName` byte a byte · a espinha de 5 (índices e nomes) · t62 round-trip (v1 lido intacto) · captions-first do ducking · `buildBrollClip`/substrato t36/t59 · offline-first.

**§8.3 Cascata F7b declarada** (pro teu merge e pro planejamento): registry **59→62** · editing **54→57** · fixed **56→59** · MUTATING **18→21** · worklog/turn-revert/plan-mode/local-models/t60/t64/t56/t36/t39/t59/r16/r16a3/agente-editor/ponte-protocol/ponte-seed re-ancorados COM CAUSA (a lista exata no FEITO) · **t71 do líder re-ancora 62→63** (a tua nota "59→60" foi escrita antes do meu design de contagem — a agulha é minha e está declarada aqui).

---

## §9 Plano de execução (commits lineares na `ag1/t67-tracks-certos`)

- **C1** — esta spec (`docs/spec-t67-tracks-certos.md`).
- **C2** — lib: `autonomiaGuard.ts` ganha `HarnessTrackDef` + `defaultHarnessTracks`/`nextTrackId`/`addHarnessTrack`/`removeHarnessTrack` (guardas §5.1)/`toggleHarnessTrack`/`resolveTrackId`/`allowedTrackIdsForClipCategory`.
- **C3** — suíte irmã `scripts/verify-t67-tracks-certos.mjs` (blocos A–H: lib pura red→green; wiring acende as needles).
- **C4** — wiring vivo: registry 62 + 3 handlers + `updateClip.track` + ducking d5 + insertBroll d6 + insertMediaToTimeline d1 + `harnessTracks` + ref mídia + persistência v2 + bridge sem clamp + forwarding ctx + MUTATING 21 + cascata F7b re-ancorada COM CAUSA.
- **C5** — README (seção Tracks Certos) + spec linkada VIAJANDO com a entrega (molde r16/t65).
- **C6** — push · ls-remote = HEAD byte a byte · suíte integral + tsc 0 re-rodados NA ÁRVORE EMPURRADA (a lição da errata) · FEITO com anexo.

---

## §10 Decisões com default (GO decretado; emendas cabem) + APÊNDICE

### 10.1 APÊNDICE — lacunas de autoridade mapeadas (o princípio ratificado virando fila)

Toda operação da UI da timeline sem caminho por ferramenta, REGISTRADA (vira fila organizada — nenhuma é desta entrega):

| Operação da UI | Estado hoje | Fila sugerida |
|---|---|---|
| Mover clipe no tempo (drag) | ✅ já tem (`timeline_update_clip.start_sec`) | — |
| Trim de bordas (alças) | ✅ já tem (`duration_sec`/`start_sec`) | — |
| Trocar faixa (drag vertical) | ✅ **esta entrega** (d2) | — |
| Criar/apagar/mute/hide faixa | ✅ **esta entrega** (d3/d4) | — |
| `allowedTracks` do drag humano | régua local da UI (gêmea da §3.2) | unificação na lib (cosmética, zero comportamento) |
| Keyframes/efeitos do inspetor | UI only (`ClipPropertiesPanel` parcial) | candidato a frente futura |
| Zoom da prévia por frame | prévia desenha contain-fit (nota §7.3) | t70/t51 (a prévia é o próximo grande trato) |
| Undo/redo da timeline | UI only (painel Memória/snapshots t25) | candidato (o worklog já é o rastro) |

### 10.2 Defaults assumidos (emendas do líder cabem antes do merge)

1. 3 tools novas (§4.6) — contagem e nomes.
2. Recusa-ensina no add_clip (§4.3) — não auto-create.
3. Faixa estrutural não removível pelo agente (§5.1) — a espinha é contrato do harness.
4. Persistência v2 opcional (§4.4) — extras gravadas, espinha implícita.
5. Zoom piso 40 (§7.3) — não fit_to.
6. `remove_clips` como a intenção explícita destrutiva (§5.1) — nome do param registrado.
