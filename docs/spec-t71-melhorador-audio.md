# Spec — t71 MELHORADOR DE ÁUDIO: a cadeia do dono na mão da IA (GalaxyCut-AI)

**Base:** `fc1fcfa` (trunk pós-merge t67+t68, conferido por ls-remote na abertura) · **Branch:** `ag1/t71-melhorador-audio` · **Autor:** A1·Arquiteto · **Rodada:** R18 (A RODADA DO SOM) · **Molde:** t48 (crédito A2) + t67 (a spec irmã mais recente)

**A palavra do dono (ratificada pelo líder, -P5E0OkYLmQTsDx2xvs-):** "quero que o melhorador de áudio O AGENTE MESMO POSSA EXECUTAR, copie somente a arquitetura do que esse melhorador faz do galaxycut". Duas fixações do líder: (1) a TOOL é o caminho PRIMÁRIO — o agente executa por comando, a ponte entra por derivação viva, o toggle humano é CONVENIÊNCIA que lê o MESMO campo — nunca duas verdades; (2) a arquitetura é EXATAMENTE a cadeia do original — nada além, nada a menos: sem presets, sem modos, sem parâmetros de estúdio.

---

## §0 O que isto é (e o que não é)

**É** a tool `audio_enhance_voice` na mão da IA (registry 62→63) que liga a cadeia "Melhorar áudio" do editor original no campo REAL do clipe (`Clip.enhance`), com a cadeia travada como CONSTANTE ÚNICA consumida pelos DOIS motores (o `AudioEngine` da sessão E o `renderAudioMix` do export offline), o toggle humano de 1 clique no `ClipPropertiesPanel` lendo o MESMO campo, e o carry da ponte (`HarnessClip.enhance`) — o mesmo molde que o t48 executou para `volume`/`ducking`.

**Não é** um estúdio de áudio: nenhum parâmetro da cadeia é exposto (a arquitetura é travada byte a byte — "somente a arquitetura do que esse melhorador faz"). **Não é** a t70 (A PRÉVIA CANTA — A3, o `<audio>` por clipe no harness): a t70 espelhará a física do `playback.ts`, que JÁ lê `c.enhance` — os territórios se costuram no MESMO campo, sem agulha cruzada. **Não é** a t72 (olhos no restore — A2).

---

## §1 O inventário do que dorme (medido @fc1fcfa, com endereço)

| # | O que existe | Endereço medido |
|---|---|---|
| 1.1 | **A cadeia real é ÚNICA e viva** — o ramo `opts.enhance` "Padrão OBS Voz Clara" do `AudioEngine.update`: hp 85Hz → comp −24dB/knee 14/ratio 3.5/attack 0.006/release 0.25 → makeup 1.2× → limiter −1.5dB/release 0.1 | `audio.ts:156-175` (hp `:159`, comp `:161-169`, makeup `:171`, limiter `:173-175`); o grafo da sessão encadeia `source→hp→comp→limiter→makeup→gain→master` (`:71`); o header `:2-3` documenta a cadeia que o decreto chama de "audio.ts:2-13" |
| 1.2 | **O campo REAL existe no editor original** — `Clip.enhance: boolean` (default `false`) | `types.ts:389` + default `:869`; a PRÉVIA lê em `playback.ts:559` (`audioEngine.update(key, {gain, enhance: c.enhance, …})`); o toggle humano do editor em `Inspector.tsx:626-627` e menu direito `Timeline.tsx:1437-1442`; o NOME do decreto é o i18n do editor: `"ins.enhance" = "Melhorar áudio (limpa o ruído)"` (`i18n.ts:254`) |
| 1.3 | **FERIDA A — o campo nunca chega ao motor pelo agente**: `HarnessClip` tem o carry [t48] `volume`/`ducking` mas NÃO tem `enhance`; `toEditorClip` carrega `volume`/`ducking` e escreve `enhance: false` HARDCODED | `harnessExportBridge.ts:88-92` (o carry t48), `:181` (o `enhance: false` cravado), `:206-207` (o molde do carry que falta o enhance) |
| 1.4 | **FERIDA B (causa raiz medida ALÉM do decreto) — o export offline principal IGNORA a cadeia**: o caminho dominante (`offlineSupported()` → `exportOffline`) mistura áudio pelo `renderAudioMix` com grafo de GAIN PURO — `src.connect(gain).connect(off.destination)` — sem hp/comp/limiter/makeup. Só o fallback realtime (que grava o stream do `AudioEngine`) aplica. No editor REAL de hoje: `enhance:true` toca na prévia e no fallback, mas o export offline PRINCIPAL exporta cru — preview≢export, a classe exata de ferida que o t48 matou pro volume/ducking e o enhance escapou (a cadeia vivia só no `AudioEngine` da sessão) | `exporter.ts:141` (a escolha do caminho), `:193` (o realtime grava o AudioEngine — cadeia aplicada); `exportEngine.ts:135-230` (`renderAudioMix`), `:224` (o grafo gain-puro) |
| 1.5 | **A tool não existe**: o máximo do agente é `audio_normalize_loudness` (o molde t48 — mede LUFS, escreve `volume` REAL, nota honesta). Zero menção a enhance no registry (62 Official) | `toolsRegistry.ts:708-721` (o molde), `toolExecutor.ts:4503-4560` (`normalizeLoudnessTool` — o molde do handler), `:566` (o case dispatch) |
| 1.6 | **A régua de portador de voz existe** (t61): `isVoiceCarrierClip` — a MESMA fonte de PCM do ducking/normalize decide quem é voz (vídeo/áudio-de-voz, poupando `music_*`/`sfx_*`) | `voiceCarrier.ts:52` (lib pura Node-safe) |
| 1.7 | **A conveniência humana não existe no harness**: `ClipPropertiesPanel` seção Mídia tem Velocidade/Zoom, nenhum controle de áudio | `ClipPropertiesPanel.tsx:600-628` (a seção), `:187` (o componente `Toggle` pronto) |
| 1.8 | **A ponte deriva viva**: `PONTE_EDITING_ACTIONS` = registry MENOS `PONTE_FORBIDDEN_TOOLS`(5) — a tool nova entra SOZINHA quando o registry a ganha | `ponte/protocol.ts:48-63` |

---

## §2 d1 — `audio_enhance_voice` NASCE (o caminho PRIMÁRIO, molde t48 do normalize)

**Registry 62→63** (header honesto `63 Official`), categoria `Sound Design & Áudio`, vizinha da `audio_normalize_loudness`. A 63ª tool é a agulha declarada na spec t67 §8.3 ("a t71 re-ancora 62→63").

**Schema — ZERO parâmetros de estúdio:**

```ts
{
  clip_id?: string,   // default: TODOS os portadores de voz da timeline
  enabled?: boolean,  // default true — o estado do CAMPO (o mesmo boolean do toggle humano)
}
```

- `clip_id` ausente → todos os portadores de voz (a régua `isVoiceCarrierClip`, a mesma do normalize/ducking — uma verdade só). `clip_id` que não existe → recusa honesta listando os candidatos (molde da casa).
- `enabled` **é o próprio campo**, não um modo: ligar e desligar é o gesto completo do melhorador na mão da IA (princípio da autoridade ratificado na t67 — toda operação da UI tem caminho por ferramenta). A CADEIA não tem um único parâmetro exposto: highpass/compressor/limiter/makeup seguem TRAVADOS na constante (§3).
- **Idempotente com nota honesta**: clipe já melhorado + `enabled:true` → "já estava ligado (nada mudou)"; já desligado + `enabled:false` → "já estava desligado". A nota por clipe narra O QUE A CADEIA FAZ (molde t48): "highpass 85Hz corta o ruído grave · compressor −24dB suaviza a dinâmica · limitador −1.5dB não deixa estourar · +20% de ganho".
- **Escreve no campo REAL**: `enhance` no clipe do harness (`ctx.setClips`) — a prévia (t70 do A3, via `playback.ts`) e o export (§4) leem o MESMO campo.
- **Recusa honesta sem alvo**: nenhum portador de voz → "Nenhum clipe com voz pra melhorar — a régua: clipes cujo ARQUIVO é vídeo ou áudio de voz (a mesma fonte de PCM do ducking), poupando trilha/SFX (`music_*`/`sfx_*`)" (molde do normalize).
- **Família e gate**: segue as irmãs de áudio (`audio_normalize_loudness`, `audio_apply_auto_ducking`, `audio_insert_sfx`…) — **NÃO entra em `MUTATING_TOOLS`** (fica 21): a família inteira escreve campos de clipe sem gate de plano; o molde declarado é o normalize ("igual a IA já faz com split/normalize" — o normalize é o vizinho imediato e o gate-par da família). Escolha REGISTRADA com causa (§10.2).

**Handler** `enhanceVoiceTool` no `toolExecutor.ts` (molde `normalizeLoudnessTool` `:4503`): seleção → idempotência → escrita → `worklogManager.logDecision('audio_enhance_voice', …)` → summary com a nota da cadeia + "o campo vive no clipe REAL — prévia e export leem o mesmo" (molde t48) + `data { enhanced, disabled, chain, clips[] }`.

---

## §3 d2 — a cadeia como CONSTANTE ÚNICA (a arquitetura travada, "nada além nada a menos")

**C2 lib pura** em `audioTools.ts` (a lib Node-safe do t48 — zero DOM, determinística):

```ts
export const ENHANCE_CHAIN = {
  highpassHz: 85,
  compressor: { thresholdDb: -24, kneeDb: 14, ratio: 3.5, attackSec: 0.006, releaseSec: 0.25 },
  limiter: { thresholdDb: -1.5, ratio: 20, attackSec: 0.002, releaseSec: 0.1 },
  makeupGain: 1.2,
} as const;
```

- Os valores são **byte a byte o ramo `opts.enhance` do `audio.ts:156-175`** (a fonte histórica da cadeia — o "Melhorar áudio" do galaxycut orig). A partir daqui ELA é a fonte: `AudioEngine.update` passa a ler `ENHANCE_CHAIN` no ramo enhance (comportamento idêntico, uma verdade só), e o `renderAudioMix` (§4) consome a MESMA constante — o motor da sessão e o motor do export nunca mais divergem.
- `describeEnhanceChain()`: a frase honesta ("highpass 85Hz corta o ruído grave → compressor −24dB suave → limitador −1.5dB não deixa estourar → +20% de ganho") — a tool, o summary e o hint do toggle bebem da MESMA descrição.
- `planEnhanceVoice(clips, { clipId?, enabled })`: a seleção PURA (alvos por régua de voz, idempotência, notas por clipe) — testável em Node no verify (molde `autonomiaGuard`).

---

## §4 d3 — o export offline lê o MESMO campo (a cura da FERIDA B)

`renderAudioMix` (`exportEngine.ts:135`): para cada clipe audível com `c.enhance === true`, o grafo ganha a cadeia ENTRE a fonte e o gain de mistura — **a MESMA ordem do grafo da sessão** (`audio.ts:71`: `source→hp→comp→limiter→makeup→gain`):

```
src → hp(85) → comp(−24/14/3.5/0.006/0.25) → limiter(−1.5/20/0.002/0.1) → makeup(1.2) → gain(volume/fade/ducking) → destination
```

- Clipe sem enhance: o caminho atual `src.connect(gain).connect(off.destination)` **byte a byte intocado**.
- Os valores vêm de `ENHANCE_CHAIN` (import da lib) — nada de números mágicos duplicados.
- Isso cura os DOIS mundos com UM motor: o editor real (o toggle do Inspector passa a valer no export offline — hoje não valia) e o harness (a tool do agente vale no export). O fallback realtime JÁ aplicava (grava o `AudioEngine`) — os dois caminhos de export ficam equivalentes por construção.
- **Interação declarada**: o estágio de loudness r16 (`:402-427`) roda DEPOIS do mix realçado — a ordem física é a correta (limpa primeiro, normaliza o resultado).

---

## §5 d4 — o carry da ponte (a cura da FERIDA A)

- `HarnessClip.enhance?: boolean` (`harnessExportBridge.ts`, ao lado do carry [t48] `volume`/`ducking`).
- `toEditorClip`: `...(c.enhance === true ? { enhance: true } : {})` — o MESMO molde do carry de volume (`:206`). O `enhance: false` base permanece (default honesto).
- `toEditorCodeClip`/`toEditorCaptionClip`: `enhance: false` segue byte a byte (sem mídia audível — motion graphic é mudo por construção `volume:0/muted:true`, legenda é texto).
- `TimelineClipItem.enhance?: boolean` (`TimelineCodeView.ts`) e `TimelineClipLite.enhance?: boolean` (`toolExecutor.ts`): o campo DECLARADO nos três mundos (a lib pura deixa de depender do `[k: string]: any`).
- **Persistência t62**: o store salva o clipe inteiro — `enhance` viaja sozinho no round-trip (conferido na prova; nada a versionar).

---

## §6 d5 — o toggle humano (a conveniência que lê o MESMO campo)

`ClipPropertiesPanel.tsx`, seção Mídia (junto de Velocidade/Zoom), só para `mediaKind !== 'image'`:

- `Row label="Melhorar áudio"` + `Toggle` on/off → `patch({ enhance: v })` — escreve o MESMO campo da tool (nunca duas verdades).
- hint: "limpa o ruído — a mesma cadeia da prévia e do export" (a descrição da lib, molde da régua do painel).
- O rótulo é o NOME do editor orig: **"Melhorar áudio (limpa o ruído)"** (`i18n.ts:254` — o decreto mandou usar o nome do editor; o painel do harness é PT-hardcoded como seus vizinhos "Velocidade"/"Zoom").

---

## §7 d6 — a ponte por derivação viva (zero trabalho manual)

`audio_enhance_voice` não é INTERNAL-ONLY (não toca disco do dono) → entra em `PONTE_EDITING_ACTIONS` SOZINHA quando o registry a ganha: **editing 57→58 · fixed 60→61 · ping 58+3**. A verificação é a da casa: importar a ponte compilada e contar (molde t65/t67 bloco G).

---

## §8 Fronteiras e costuras

**§8.1 Território desta entrega** (disjunto dos outros agentes, pro merge do líder): `audioTools.ts` (C2: `ENHANCE_CHAIN`/`describeEnhanceChain`/`planEnhanceVoice`) · `audio.ts` (o ramo enhance lendo a constante — comportamento idêntico) · `exportEngine.ts` (a cadeia no `renderAudioMix`) · `harnessExportBridge.ts` (o carry) · `toolsRegistry.ts` (a 63ª tool + header) · `toolExecutor.ts` (handler + case + `TimelineClipLite.enhance`) · `TimelineCodeView.ts` (`TimelineClipItem.enhance`) · `ClipPropertiesPanel.tsx` (o toggle) · verify-t71 NOVO + re-ancoras F7b irmãs (registry 62→63 / editing 57→58 / fixed 60→61) · README/docs. **A3-t70** (prévia cantando em `AgentHarnessWorkspace`/playback do harness) costura no MESMO campo sem conflito — o `playback.ts` real que ela espelha já lê `c.enhance`; nenhuma agulha cruzada (declarado no FEITO pro merge).

**§8.2 O que NÃO muda**: `PONTE_FORBIDDEN_TOOLS` (5) · `MUTATING_TOOLS` (21 — a família de áudio segue sem gate, §2) · o caminho sem-enhance do `renderAudioMix` byte a byte · o ramo `audioFilters` do `AudioEngine` (os filtros OBS custom do editor real seguem intocados — a cadeia enhance é o ramo vizinho) · `toEditorCodeClip`/`toEditorCaptionClip` · o estágio de loudness r16 (roda após o mix realçado, ordem correta) · `isVoiceCarrierClip` byte a byte · offline-first.

**§8.3 Cascata F7b declarada** (pro teu merge): registry **62→63** (agulha minha, declarada na spec t67 §8.3 ANTES de codar) · editing **57→58** · fixed **60→61** · ping **58+3** · MUTATING **fica 21** (causa no §2) · as provas irmãs que contam registry/editing re-ancoradas COM CAUSA (a lista exata no FEITO — o grep da casa encontra cada `62 Official`/`57`/`60` vivo).

---

## §9 Plano de execução (commits lineares na `ag1/t71-melhorador-audio`)

- **C1** — esta spec (`docs/spec-t71-melhorador-audio.md`).
- **C2** — lib pura: `audioTools.ts` ganha `ENHANCE_CHAIN` + `describeEnhanceChain()` + `planEnhanceVoice()` (Node-safe, determinística).
- **C3** — suíte irmã `scripts/verify-t71-melhorador-audio.mjs` (blocos A–H: lib pura red→green; wiring acende as needles).
- **C4** — wiring vivo: registry 63 + handler + carry da ponte + toggle do painel + cadeia no `renderAudioMix` + ramo do `AudioEngine` lendo a constante + cascata F7b re-ancorada COM CAUSA.
- **C5** — README (seção Melhorador de Áudio) + spec linkada VIAJANDO com a entrega (molde r16/t65/t67).
- **C6** — push · ls-remote = HEAD byte a byte · suíte integral + tsc 0 re-rodados NA ÁRVORE EMPURRADA (a lição da errata r16) · FEITO com anexo.

---

## §10 Decisões com default (GO decretado; emendas cabem) + APÊNDICE

### 10.1 APÊNDICE — lacunas de autoridade da frente de áudio

| Operação da UI | Estado hoje | Fila sugerida |
|---|---|---|
| Melhorar áudio por clipe | ✅ **esta entrega** (tool + toggle, o MESMO campo) | — |
| Filtros OBS custom (`audioFilters`) | editor real only (`Inspector`/`BatchAudioDialog`) — o ramo vizinho do `AudioEngine` | candidato a frente futura (o agente tem a cadeia fixa; os filtros são o estúdio humano) |
| Batch de áudio (aplicar em todos) | editor real only (`BatchAudioDialog`) | coberto por huntsman da tool (sem `clip_id` = todos os portadores de voz) |
| Mute por clipe no harness | painel sem o campo | candidato (o `muted` existe no `Clip` real) |

### 10.2 Defaults assumidos (emendas do líder cabem antes do merge)

1. **`enabled` como param da tool** — é o estado do CAMPO REAL (o gesto completo do melhorador na mão da IA, princípio da autoridade da t67), NÃO um parâmetro de estúdio; a cadeia segue travada (nenhum valor exposto).
2. **Sem gate MUTATING** (fica 21) — a família de áudio inteira (`normalize`/`ducking`/`sfx`/`music`) escreve campos de clipe sem gate; o molde do decreto é o normalize. Errata barata se o líder quiser gate.
3. **A ordem da cadeia no export offline** espelha o grafo da sessão (`audio.ts:71`) — cadeia ANTES do gain de mistura.
4. **O toggle só aparece para mídia não-imagem** (`mediaKind !== 'image'`) — imagem não tem PCM.
5. **O ramo `audioFilters` do AudioEngine segue lendo os filtros OBS custom** — só o ramo `enhance` passa a ler `ENHANCE_CHAIN` (comportamento idêntico, uma verdade só).
