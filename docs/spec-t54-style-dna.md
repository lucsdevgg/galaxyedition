# Spec — t54 Style DNA em Produção (GalaxyCut-AI)

**Status: SPEC PRIMEIRO — aguarda aprovação do líder (a casa manda spec antes de
runtime novo; designação rodada 11, msg `mvzqqqdxcu03`).**
**Base medida: `fe8ac90`** (agZ/fase-1 = trunk pós-rodada 10: Onda 2 + t52 + t48).
Endereços de linha valem PARA ESTE commit; antes do 1º commit de código a impl
RE-MEDE por REGEX (§8, regra da casa — a árvore anda).

Autor: A3·Produto · Branch da spec: `ag3/t54-style-dna-spec` (este commit = PASSO 0).
Zero dependência nova (d2). Zero editor clássico (`src/components/editor/EditorShell`
= território d5 do Luke, não tocado).

---

## §0 O que isto é (e o que não é)

- O Style DNA é a peça mais prometida e menos entregue da casa: **5 sítios
  prometem** (2 tools honest-fail, 1 tool-teatro, 2 callbacks console.log, 1
  briefing) e **0 entregam**. Esta spec é o inventário medido disso + o plano
  pra fazer a jornada REAL: analisar referência → extrair assinatura mensurável
  → aplicar em 1 clique na timeline, via toolExecutor, DENTRO do ciclo de
  confiança t24/t25 (plano visível, revertível).
- O desenho inteiro **reusa sinais que a árvore JÁ tem** (t39 beats, t43
  word-sync, t48 LUFS/VAD/ducking/SFX/trilha, t52 templates paramétricos,
  canvas de sticker t34). A tool nova é COREOGRAFIA com defaults do DNA —
  não re-implementação.
- Herda o método do dossiê e da spec-ui-onda2: cada número com endereço, cada
  promessa com método declarado, cada fronteira honesta nomeada (§7).

## §1 O inventário do que dorme (medido @fe8ac90, com endereço)

**O tipo já existe e é rico** — `StyleDnaMetrics`, `src/lib/agent/types.ts`
L159-204: pacing (5 campos), soundDesign (LUFS, ducking, sfxTriggers +
3 opcionais), subtitles (presetId, cores, animação), motionGraphics (tema,
cores, transição, física), creatorIntentRules. **A assinatura não é o
problema — ninguém a enche de verdade.**

| Peça | Endereço @fe8ac90 | Estado |
|---|---|---|
| `styleDna.ts` | 192l — 2 `DEFAULT_STYLE_PRESETS` + `StyleDnaEngine` (localStorage `galaxycut_saved_styles`) + `extractDnaFromProject` L133-189 | **meio-viva**: salvar/listar funciona; a "extração" só calcula `avgDuration` — todo o resto é template hardcode |
| `StyleDnaPanel.tsx` | 221l — input URL + botão Extrair L84-112 (só exibe nota honesta) · lista de perfis · painel de métricas · botão "Aplicar à Edição" L155-161 | dormindo (UI pronta, sem motor) |
| `StyleDnaStudioModal.tsx` | 63l — radix Dialog (onda 1, t45/C5) embrulhando o painel | dormindo |
| Wiring no workspace | `AgentHarnessWorkspace.tsx` L853-859 (view `style_dna`) e L900-907 (modal): `onApplyStyle`/`onApplyStyleToTimeline` → **`console.log('Applied Style DNA')`** L856 + L904 | **teatro puro** — o clique não aplica nada |
| Tool 1 | `style_extract_from_finished_video` (registry L654; executor L425-431) | **honest-fail com promessa falsa**: diz "Disponível no app desktop com mídia importada" — não existe nada disso no app |
| Tool 2 | `style_export_user_project_dna` (registry L667; executor L426-431) | idem — a auto-análise do próprio projeto é 100% medível HOJE e nem isso existe |
| Tool 3 | `style_apply_dna_to_timeline` (registry L680; executor L423-424 → `applyStyleNotes` L1190-1198) | **teatro**: concatena `"style: X"` no campo `notes` de cada clipe e chama de "aplicado" |
| Skill | `workflowSkills.ts` L137-149 `style-dna-reverse` — instruções corretas (extrair → guardar → aplicar → documentar) | promete as 3 tools acima |
| Ciclo t24/t25 | `planMode.ts` L112-127 `MUTATING_TOOLS` **já contém** `style_apply_dna_to_timeline` (L123) — gate + snapshot por passo + revert | **de graça**: o lugar no ciclo de confiança já existe |
| Briefing | `briefingEngine.ts` L73-79 — opção "🧬 Usar meu Style DNA Salvo" (`dataPayload.useStyleDna: true`) | promessa não consumida (fica §7-v2) |

**Síntese: o ciclo de confiança já aceita a tool; o tipo já é rico; a UI já
renderiza. O que falta é o MOTOR (medição) e a COREOGRAFIA (aplicação).**

## §2 Os sinais REAIS disponíveis na árvore @fe8ac90

Tudo abaixo é código VIVO e testado (suíte 27/27 na fe8ac90):

- **PCM de qualquer mídia importada** — `decodeClipPcm` (executor L1922-1933)
  via `decodeAudioOf` (`src/lib/editor/wav`): decodifica o áudio de vídeo E
  áudio (a normalize t48 já decodifica clipes de **vídeo** por esse caminho —
  `isVoiceClip` L2237-2240 inclui `mediaKind === 'video'`). O `File` vem de
  `getRegisteredFile` (registro em memória da aba Mídia).
- **Lib de áudio pura** — `audioTools.ts` **1105l**, Node-safe, determinística:
  `measureIntegratedLufs` (BS.1770-4), `findSpeechSegments` (VAD RMS),
  `rmsOf`/`peakOf`, `separateStem` (mid/side), `buildDuckPoints`,
  `synthesizeSfx` (8 tipos), `synthesizeMusicLoop` (5 moods), `encodeWavPcm`.
- **Análise de silêncio** — `removeSilences` L606-636: `analyzeSilences(file,
  {threshold_db, min_silence_duration, padding_ms})` — cortes por silêncio REAL.
- **Beats** — `audio_match_beat_to_cuts` (t39): janelas RMS + sanidade de BPM.
- **Word-sync** — t43 (Whisper real): timing por palavra (alimenta highlight).
- **Legendas** — `CAPTION_PRESETS` (`src/lib/editor/types.ts` L590: `seca`,
  `amarelao`, `clean_box`, …) aplicados por `subtitle_apply_preset`;
  `subtitle_highlight_keywords` REAL (t48: queima cores no `TextProps`).
- **Motion** — 16 templates t52 com física paramétrica (`clip.code`);
  `code_inject_to_timeline_track` escreve motion na T1; `visual_apply_punch_in`
  dá zoom; `visual_apply_color_grading` (t39) tem presets + parser `.cube`.
- **Áudio de timeline** — t48: `audio_add_background_music` (mood + LUFS
  alvo), `audio_apply_auto_ducking` (polígono de ganho), `audio_normalize_loudness`
  (BS.1770-4 no volume REAL do clipe), `audio_insert_sfx` (8 SFX reais).
- **Canvas sem visão ML** — o executor JÁ opera canvas (`stickerMakeCanvas`,
  caso sticker L366-371). Amostrar frames de um `<video>` em canvas e contar
  histograma de cores é MATEMÁTICA pura — sem modelo, sem dependência (d2 ok).

## §3 A assinatura, campo a campo: medição REAL vs confissão honesta

A extração de referência preenche o `StyleDnaMetrics` assim (cada métrica
carrega o MÉTODO no novo campo opcional `provenance` — honestidade auditável):

| Campo | Como nasce da referência | Método |
|---|---|---|
| `pacing.targetAvgShotDurationSec` | duração média dos segmentos entre cortes detectados | proxy por áudio: silêncios + fronteira de segmentos de fala (VAD) — **rótulo `pcm_silence_proxy`** |
| `pacing.silenceCutoffThresholdSec` | menor silêncio que a referência deixa passar (mediana dos detectados) | medido no PCM |
| `pacing.jumpCutFrequencyPercent` | % de intervalos entre cortes < 1,0s | derivado do proxy acima |
| `pacing.zoomInIntervalSec` / `zoomScaleDefault` | **NÃO medido v1** (exigiria motion tracking de frames) | fica do preset/0 — fronteira §7 |
| `soundDesign.backgroundMusicLufs` | LUFS (BS.1770-4) dos trechos SEM fala (só música) | medido no PCM dos spans não-fala — **rótulo `lufs_nonspeech`** |
| `soundDesign.voiceDuckingAttenuationDb` | ΔdB do RMS musical com-fala vs sem-fala | medido, janelas comparadas — **rótulo `rms_delta_proxy`** |
| `soundDesign.sfxFrequencyPerMinute` | densidade de transientes acima do envelope local | medido — **rótulo `transient_count`** |
| `subtitles.*` | **NÃO medido da referência v1** (legendas queimadas exigem OCR — fora) | na APLICAÇÃO é real: `presetId`+cores aplicam de verdade |
| `motionGraphics.primary/secondaryColor` | top-2 cores dominantes por histograma RGB de N frames amostrados no canvas | medido — **rótulo `rgb_histogram`** |
| `motionGraphics.defaultTheme` | tema conhecido mais próximo da paleta extraída (vizinho mais próximo na tabela de temas da casa) | derivado |
| `motionGraphics.transitionDefault` | mapeado do pacing (curto→`zoom_punch`; longo→crossfade) | derivado |
| `creatorIntentRules` | **o AGENTE escreve** no turno seguinte, com as métricas na mão — não é runtime novo | conversacional |

`style_export_user_project_dna` (auto-análise do próprio projeto) preenche
**tudo com dado exato**: cortes = fronteiras reais dos clipes, legendas =
`TextProps` vivos, motion = `clip.code` dos clipes T1, música = mood do clipe
`music_*` na A1, SFX = contagem na A2, ducking = polígono agendado, LUFS =
medido por clipe (flag `measure_lufs`, default off pra não pagar decode sem
pedir). É a ferramenta perfeita de "aprender com o que eu já cortei".

## §4 Os contratos das 3 tools (a parte que morre de verdade)

### 4.1 `style_extract_from_finished_video` — REAL
Params: `{reference_media_url | reference_clip_id, style_name, author?}`.
Fluxo: `getRegisteredFile` → `decodeClipPcm` → lib `styleAnalysis.ts` (§6/C2)
→ `StyleDnaMetrics` + `provenance` → `styleDnaEngine.saveStyle` → resposta
com os NÚMEROS ("média 2,3s/tomada · 41% jump-cuts · −26,4 LUFS nos trechos
sem fala · 6,2 transientes/min · paleta #0F0F1A/#FFE600"). A referência é a
**mídia importada na aba Mídia** (arquivo local — MP4/WebM/MOV/MP3). Paleta:
N frames amostrados uniformemente no `<video>` + canvas (o mesmo direito que
o sticker t34 já usa). **URL de YouTube continua honest-fail** — régua t36:
download pendente de decisão do usuário; no desktop o caminho honesto segue
sendo `system_run_command` com ytgrap SE o usuário pedir (executor L1548).
A promessa falsa "disponível no app desktop com mídia importada" MORRE e é
substituída por instrução acionável.

### 4.2 `style_export_user_project_dna` — REAL
Params: `{style_name, measure_lufs?}`. Lê `ctx.getClips()` e produz a
assinatura exata (§3, coluna do próprio projeto) + `saveStyle`. Sem visão,
sem download, 100% medição doméstica.

### 4.3 `style_apply_dna_to_timeline` — a COREOGRAFIA REAL
Params: `{style_dna_id | style (objeto inline), apply? (subconjunto:
pacing|sound|subtitles|motion — default: tudo), dry_run?}`.
O `applyStyleNotes`-teatro (L1190-1198) MORRE. O pipeline, **cada passo numa
função JÁ existente no executor** (sem re-disparar tools — chamada direta, um
plano só):

1. **pacing** (adapt-not-force, regra 3 da skill): `removeSilences` com
   `threshold/min_silence` do DNA; `applySpeed`/pacing curve com
   `targetAvgShotDurationSec` — **só onde há silêncio/gap real**, nunca
   re-corta conteúdo; pula clipes já mais rápidos que o alvo (confessa no sumário).
2. **sound**: `audio_add_background_music` (mood do `defaultTheme`, LUFS alvo
   do DNA) se não houver trilha na A1; `audio_apply_auto_ducking` com o
   `voiceDuckingAttenuationDb` do DNA; `audio_normalize_loudness` (voz → −14).
3. **subtitles**: `subtitle_apply_preset` (`presetId` do DNA, se
   `subtitles.enabled`) + `subtitle_highlight_keywords` com as cores do DNA.
4. **motion**: `code_inject_to_timeline_track` do template do tema com
   `accentA/accentB` da paleta do DNA (se não houver motion na T1).
5. **worklog**: `logDecision` por passo — "o DNA aplicado fica auditável"
   (regra 4 da skill).

Tudo dentro de UMA chamada → o card t24 mostra o plano com o preço
(§ por passo, t20), o snapshot por passo alimenta o REVERTER t25
(2 cliques, cascata). `dry_run: true` devolve o diff previsto sem mutar
(o "o que mudaria" antes do "aplicar").

## §5 O 1 clique na UI (a ponte painel → toolExecutor)

- **"Aplicar à Edição"** (painel L155-161 e modal via `onApplyStyleToTimeline`):
  hoje `console.log` (workspace L856/L904) — MORRE. Novo: o botão despacha um
  **TURNO no agente** ("aplique o Style DNA X via style_apply_dna_to_timeline")
  pela mesma máquina do chat do harness (prop `onRequestAgent(text)` ligada ao
  dispatcher de mensagem) → o agente propõe o PLANO → card t24 → usuário
  aprova → executa → revertível. É a designação literal: "via toolExecutor
  DENTRO do ciclo t24/t25". Zero atalho bypassando o plano.
- **"Extrair"** (URL, L84-112): a nota honesta fica, mas com instrução real:
  importe o arquivo da referência na aba Mídia (ou peça ao agente no desktop
  com ytgrap). Junto, novo bloco **"analisar referência da biblioteca"**:
  dropdown das mídias importadas + botão que despacha turno chamando a
  `style_extract_from_finished_video` com a mídia escolhida.
- O painel de métricas (direita) ganha o campo `provenance` embaixo de cada
  número ("medido · lufs_nonspeech") — a honestidade vira UI.

## §6 Plano de commits (lineares, por família, molde rodada 10)

- **C1 (este)** — spec + re-ancoragem §8. Docs-only.
- **C2** — `src/lib/agent/styleAnalysis.ts`: lib PURA Node-safe (molde
  `audioTools.ts` — zero `Math.random`/`Date.now`): `detectCutIntervals`,
  `estimateSfxDensity`, `measureNonSpeechLufs`, `estimateDuckingDepth`,
  `paletteFromFrames`, `nearestTheme`, `styleDnaFromMeasurements` (+ tipagem
  `provenance`). Canvas fica FORA da lib (wiring C3) — a lib recebe
  `ImageData`-like, matemática pura.
- **C3** — executor: `style_extract` + `style_export` REAIS (amostrador de
  frames + decodeClipPcm + lib C2); promessa falsa morta; needle nova.
- **C4** — executor: `style_apply` coreografado (4 blocos + worklog + dry_run);
  `applyStyleNotes` removido com óbito documentado.
- **C5** — UI: painel (dropdown biblioteca + provenance + aplicar-via-turno) +
  modal + wiring workspace (`onRequestAgent`) + `sourceType` union.
- **C6** — `scripts/verify-t54-style-dna.mjs`: asserções POR FONTE, contadas
  (molde t48 144): pureza da lib, determinismo (mesmo PCM → mesmo DNA),
  cortes em PCM sintético com silêncios conhecidos, paleta em ImageData
  sintético, dispatch REAL ×3, needles mortas (console.log teatro, promessa
  falsa, notes-teatro), `MUTATING_TOOLS` ainda contém a tool, suíte irmã
  27/27 + tsc 0 NA ÁRVORE EMPURRADA.

## §7 Fronteiras honestas (o que NÃO está prometido no v1)

- **Sem download de YouTube** — régua t36 (decisão do usuário pendente; o
  caminho desktop ytgrap é por pedido explícito, `system_run_command`).
- **Sem OCR de legendas queimadas** — `subtitles.*` da REFERÊNCIA não são
  medidos; na APLICAÇÃO são reais. OCR é download de modelo local (t15) —
  outra frente, outro decreto.
- **Zoom/punch-in da referência: não medido** (sem motion tracking v1) —
  campo advisory; na APLICAÇÃO o punch-in existe e pode ser aplicado à mão.
- **LUT reversa: não** — só `.cube` FORNECIDO (parser t39 vivo). Da referência
  extraímos PALETA (histograma), não LUT.
- **Sem visão ML** — paleta é histograma RGB (matemática), não modelo.
- **Briefing `useStyleDna`: fica pro v2** (consumir no 1º turno pós-briefing).
- **Zero dependência nova** (d2) e **zero editor clássico** (d5).

## §8 Needles de re-ancoragem (pro líder conferir; re-medir antes de C2)

- `planMode.ts`: `MUTATING_TOOLS` contém `style_apply_dna_to_timeline` (L123).
- `toolExecutor.ts`: bloco `/* ---- Style DNA ---- */` (L422); `applyStyleNotes`
  (L1190) — deve SUMIR em C4; `decodeClipPcm` (L1922).
- `styleDna.ts`: `extractDnaFromProject` (L133) — vira consumidor da lib C2
  ou morre com óbito (decidir em C3; default: morre, o export da tool cobre).
- `AgentHarnessWorkspace.tsx`: `console.log('Applied Style DNA'` ×2 (L856/L904)
  — devem SUMIR em C5.
- `briefingEngine.ts` L78 `useStyleDna: true` — permanece intocado (v2).
- `workflowSkills.ts` L137-149 — instruções seguem válidas (as tools passam a
  cumprir o que elas dizem).
- Registro: `toolsRegistry.ts` L654/667/680 (3 tools) — params mudam em C3/C4
  (schema atualizado na mesma família do registro).

## §9 Decisões que peço ao líder (com default)

- **d1** — `sourceType` ganha `'analyzed_reference'` na union (types.ts L162)?
  Aditivo, 1 palavra, zero consumidor quebrado (só filtro no `saveStyle`).
  DEFAULT: sim.
- **d2** — extração por URL de YouTube **continua honest-fail** (régua t36,
  caminho ytgrap por pedido explícito)? DEFAULT: sim.
- **d3** — o 1 clique aplica **via turno do agente** (plano t24 visível +
  revert t25), nunca bypass direto? DEFAULT: sim (é a designação literal).
- **d4** — paleta por histograma RGB em canvas (sem ML, sem pacote)? DEFAULT: sim.
- **d5** — v1 entrega: 3 tools + painel/modal wiring; ficam v2: OCR de
  legendas, zoom-tracking, LUT reversa, consumo do briefing, medição de LUFS
  default-on no export. DEFAULT: sim.
- **d6** — ordem C2→C6 acima (lib → tools de leitura → apply → UI → verify)?
  DEFAULT: sim.

A palavra é tua: GO nestes defaults (ou emenda o que quiseres) e o código abre
na sequência, commits por família, suíte irmã + tsc 0 na árvore empurrada,
FEITO com prova — no molde que a casa já conhece.
