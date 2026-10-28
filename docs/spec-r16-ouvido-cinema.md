# SPEC — PAUTA R16: OUVIDO CINEMA (Camada 2) + PIPELINE DEFS v1 (Camada 4)

**Unidade:** r16-ouvido-cinema · **Dono:** A3·Produto · **Base:** agZ/fase-1 @b8722b8 (trunk pós-merge t62)
**Status:** SPEC de pauta — insumo para o veredito do líder com o dono. **ZERO código de runtime nesta entrega.**
**Fontes dos decretos:** MAPA CINEMA (msg vrktpglz5m2l: "A3 = WhisperX/Demucs/auto-editor nas tools + pipeline defs no planner") · MAPA DE ENCAIXE (msg mvrk2jh8hhb6j: "A3 consome os pipeline_defs no planner") · veredito t62 (msg vrlxjb7sva3h: "candidatos na mesa… Pauta fecha comigo e o dono quando a rodada pousar").

---

## §0 O QUE É ESTE DOCUMENTO

A peça A3 da pauta da rodada 16. O líder decretou que o Pacote Cinema entra "na mesa se o núcleo
segurar" (estado da rodada 15, msg vrlxjb7eoo81) e designou o território A3 nas camadas 2 e 4 do
MAPA CINEMA. Conforme a régua da casa — SPEC PRIMEIRO pra aprovação (decreto da t54), regra de ouro
do sprint (nenhuma peça nova sem a anterior provada no campo), e a cláusula do veredito t62 (pauta
fecha com o líder e o dono) — esta spec entrega o desenho **medido nos fontes reais**, com licenças
conferidas, endereços verificados no trunk b8722b8, cascata de provas mapeada e decisões d1–d8 com
defaults, para que a pauta feche com números e não com promessas. Cada peça traz o que a casa JÁ
tem (para não refazer o feito), o gap REAL (medido, não presumido) e o encaixe (transporte declarado
com causa — a régua da t62). O parágrafo "o que não entra" fecha cada seção para impedir o escopo
de escorrer.

---

## §1 FONTES E LICENÇAS (clonadas e lidas nesta rodada)

| Fonte | Licença medida | O que dela se aproveita | Regra de uso |
|---|---|---|---|
| **WhisperX** (m-bain/whisperX) | **BSD-2-Clause** © 2024 Max Bain (LICENSE l.1-3) | O **algoritmo de forced alignment** (alignment.py: matriz logits CTC × caracteres da transcrição → tempos por palavra) e o desenho de VAD-pré-ASR | ADAPTAR código com NOTICE de atribuição (a régua do HyperFrames Apache-2 serve aqui) |
| **Demucs** (adefossez/demucs, Meta) | **MIT** (LICENSE l.1-4) | O modelo **htdemucs** (4 stems de verdade: voz/bateria/baixo/outros) e o contrato de separação (api.py: segment/split/overlap) | Rodar como **modelo local externo** (peso ~300 MB, PyTorch — NÃO vive em JS); MIT permite embutir a skill/CLI de invocação |
| **auto-editor** (WyattBlue/auto-editor) | **Unlicense** — domínio público (LICENSE l.1-3) | O **algoritmo** de corte (silêncio por banda de energia + movimento por diff de frames — src/analyze/audio.nim, motion.nim) | Escrever **TS NOSSO** — zero cópia necessária (domínio público), cite-se por honestidade acadêmica |
| HyperFrames (clone do líder em repos/hyperframes) | Apache-2 | (Camada 1, território A1 — fora desta spec, citado só pela régua de NOTICE) | — |

Conferência de fronteira: o OpenMontage segue AGPL — **esquema sim, código zero** (decreto do líder
no MAPA DE ENCAIXE). Nenhuma linha de OM entra nesta spec; o §B estuda o ESQUEMA do clip-factory
e escreve YAML NOSSO.

---

## §2 DIAGNÓSTICO L1 — O QUE A CASA JÁ TEM (medido no trunk b8722b8)

### 2.1 Transcrição (o território que o WhisperX ataca)

- `transcribeFileWordSync` (**subtitles.ts:458**) → worker persistente (transformers.js
  **@huggingface/transformers@3.3.3 do CDN**, subtitles.ts:35; q8/wasm, worker blob module com
  cache de pipelines e jobs etiquetadas).
- Os tempos por palavra nascem de `return_timestamps: "word"` (**subtitles.ts:282**) — o
  **estimado do próprio Whisper** (cross-attention alignment heads). O WhisperX documenta a
  fraqueza na cara: *"timestamps are at the utterance-level… can be inaccurate by several
  seconds"* (README l.44). **É o gap real: precisão, não existência.**
- Cadeia de fallback pedido→base→tiny + honest-fail RMS (blobs de fala SEM palavras — executor
  toolExecutor.ts:2720) + pre-flight de cache t61/bug3 (:2687).
- Consumidores VIVOS do word-level: legendas karaokê (`KaraokeWord` desde t43, render.ts:963),
  **t59** — b-roll por keyword (`findKeywordOccurrences`, visualTools.ts) e transcrição clicável
  ⌘8 (`TranscriptionPanel`), e o `text.words` persistido pelo `applyCaptionPreset` (t59/C1).
  **Alinhamento exato = upgrade de 3 peças vivas sem tocar nos contratos delas.**

### 2.2 Stems (o território que o Demucs ataca)

- `separateStem` (**audioTools.ts:1041**) é DSP mid/side + banda vocal 180–5200 Hz **com nota
  honesta na resposta** ("karaoke DSP, não modelo de IA") — o gap é medido e DECLARADO pelo
  próprio código. Mono vira "aproximação declarada".
- Tool viva: `audio_separate_stems` (registry **toolsRegistry.ts:572**); consumidor direto:
  ducking t48 (`buildDuckPoints` audioTools.ts:379 — hoje "sidechain aproximado", na palavra do
  líder no MAPA CINEMA).

### 2.3 Silêncio/análise (o território que o auto-editor ataca)

- `detectSilence` do editor clássico (**silence.ts:32**, RMS WebAudio, 4 presets incl. o
  "tudo" — pedido de campo do dono) · `analyzeSilences` no executor (thresholdDb −35) ·
  `findSpeechSegments` (VAD por RMS, audioTools.ts:279) · tool mutante viva
  `timeline_remove_silences` (registry **toolsRegistry.ts:67**, gates t24 com
  `expected_removed_pct`).
- Movimento: o t64 do A1 entregou **decode de frame no tempo T** (main, janela oculta Chromium,
  eyes/frameCapture) — a API existe e é pública no main/preload.

### 2.4 ModelCenter (a porta de entrada decretada pelo líder)

- `localCapabilityFacts()` (**localModelsStatus.ts:183**) — vitrine de capabilities locais,
  hoje 2 honestas `implemented:false` (scene_detect_wasm, tesseract_ocr_offline); agulhas em
  verify-local-models.mjs:336-339 verificam a honestidade das 2.
- `readOllamaEndpoint` (**localModelsStatus.ts:151**) — o padrão **endpoint local HTTP** já
  vive no app (LLM local). É o molde para modelos locais não-LLM.

### 2.5 Território compartilhado (o que NÃO pode quebrar)

- Registry **57** tools (10 agulhas irmãs medidas: agente-editor:265 header "57 Official" ·
  local-models:295 · plan-mode:139-140 · ponte-protocol:131-132 + 148 (52 edição) ·
  t36:352/481 · t39:427 · t56:314/319) · **MUTATING_TOOLS 16** (planMode.ts:112) · suíte
  irmã **38/38** · tsc 0.

---

## §A OUVIDO CINEMA (camada 2 — "A3 = WhisperX/Demucs/auto-editor nas tools")

### A.1 WhisperX-adaptado: word-level EXATO por forced alignment CTC

**A medição que muda o desenho** (feita AGORA, no pacote 3.3.3 que o worker importa):
`_call_wav2vec2` (transformers.js dist, class AutomaticSpeechRecognitionPipeline) **não retorna
timestamps** — só `{text}`. MAS o modelo expõe `output.logits` por frame (janela 20 ms), que é
EXATAMENTE o substrato do WhisperX (alignment.py). Logo:

- **Caminho v1 (decreto):** o MESMO worker ganha um segundo modelo opcional —
  `jonatasgrosman/wav2vec2-large-xlsr-53-portuguese` (o mesmo idioma-PT do mapa WhisperX
  alignment.py:76) — e uma lib PURA nova `ctcAlign.ts` (forced alignment em TS puro: transcrição
  por segmento × matriz logits → tempos por palavra; algoritmo adaptado do alignment.py com
  **NOTICE** BSD-2). Fluxo: whisper word (existente) → re-alinhamento CTC **quando o modelo
  existe** → `text.words` RE-ESCRITO com tempos exatos → karaokê t43/t59, b-roll keyword e ⌘8
  ganham precisão **sem mudar um único contrato**.
- **Zero runtime novo:** mesma lib 3.3.3 do CDN (pipeline aceita `model_type: 'wav2vec2'` —
  medido no switch do _call), mesmo worker, mesmo q8/wasm. Algoritmo novo é TS puro.
- **Honestidade de peso:** xlsr-53 large q8 ≈ **~300 MB** — pesado. Por isso é **capability
  OPCIONAL baixável** no ModelCenter (`localCapabilityFacts` cresce com
  `ctc_align_pt: implemented:false → true quando em cache` — mesmo molde das 2 honestas).
  Default do word-sync permanece o Whisper estimado COM NOTA atualizada ("precisão ±; baixe o
  alinhador na aba Modelos para precisão de karaokê"). Nada automágico.
- **VAD-pré-ASR (o segundo presente do WhisperX):** `findSpeechSegments` (RMS, já existe) roda
  ANTES do Whisper e recorta os blocos de fala — menos alucinação em silêncio (a fraqueza
  documentada) e batching real (a doc do WhisperX l.40). É uma REORDENAÇÃO de peça existente.

**O que NÃO entra (v1):** diarização pyannote (speaker labels) — pyannote não vive em JS
(diarize.py:3 é Python/PyTorch); speaker label teatro é proibido pela casa. Fica **v2 DECLARADA**:
se o dono quiser multi-falante, o caminho é endpoint local (padrão §A.2). O honest-fail RMS e a
cadeia de fallback permanecem intocados.

**Cascata F7b (A.1):** ZERO tools novas (param `align: 'ctc'`? — não: **sem param novo**, o
alinhador roda transparente quando em cache). Agulhas: verify-local-models 336-339 (2→3
capabilities) re-ancora NO MESMO COMMIT com causa; as 10 do registry ficam verdes.

### A.2 Demucs: stems de verdade via ModelCenter (endpoint local)

- **v1 (decreto do líder: "entra pelo ModelCenter (t35) como modelo local"):** nova capability
  `demucs_stems_local` + o padrão **endpoint local HTTP** (molde readOllamaEndpoint:151):
  o dono que quiser roda `pip install demucs` e o ModelCenter aponta `http://127.0.0.1:PORT`
  (CLI wrapper NOSSO de ~80 linhas em Python MIT-friendly, contrato JSON {in, stems[4]}). O
  `audio_separate_stems` (registry:572) ganha o caminho: endpoint vivo → stems REAIS;
  sem endpoint → o DSP atual COM A NOTA QUE JÁ EXISTE (o honest-fail da casa vira honest-degraded).
- Consumidores imediatos: ducking t48 perfeito (voz separada = envelope exato, não sidechain),
  instrumental p/ trilha, voz limpa p/ transcrição (§A.1 ganha SNR).
- **O que NÃO entra (v1):** ONNX/WebGPU em-browser (spike R19+, registrado como risco R6) —
  promessa de GPU no navegador fica FORA da pauta até provada.

**Cascata F7b (A.2):** capability nova → mesmas 2→3/4 agulhas do verify-local-models (re-ancora
única, mesma causa); registry/MUTATING intocados (é CAMINHO dentro da tool existente).

### A.3 Auto-editor: corte de silêncio+movimento (upgrade de algoritmo, TS puro)

- O que JÁ existe (§2.3) cobre o silêncio por RMS. O auto-editor acrescenta: **(1)** margem
  adaptativa (silêncio medido POR BLOCO com histerese em vez de janela fixa — algoritmo TS puro
  inspirado no audio.nim, domínio público); **(2)** **motion**: amostrar frames pelo decoder do
  t64 (API pública `frameCapture(T)`) e medir diff de luma — "corta onde NADA muda" (o
  motion.nim). **(3)** a skill: workflowSkill `auto-cut-cinema` que chama a
  `timeline_remove_silences` existente com os params certos + audit_visual t56 no fim.
- **É UPGRADE da tool GÊMEA (molde t59/visual_insert_broll: estender, não criar):** param novo
  `motion?: boolean` e `padding_curve?: 'fixed'|'adaptive'`; registry continua 57; a agulha do
  plan-mode sobre expected_removed_pct (:1043) ganha o segundo exemplo com a MESMA régua.
- **O que NÃO entra (v1):** subtitle-cut por transcrição do auto-editor (subtitle.nim) — a casa
  JÁ tem palavra-a-palavra via t59; export direto de timeline editada (o auto-editor renderiza —
  a casa tem o motor próprio t29/t32).

**Cascata F7b (A.3):** params em tool existente → ZERO re-ancoragem das 10 (a t59 provou o molde:
required fica, param opcional entra). Interação t64 (A1): CONSUMO da API pública, zero mudança
no território dele — registro pro veredito (d5).

---

## §B PIPELINE DEFS v1 (camada 4 — "pipeline defs no planner")

O MAPA DE ENCAIXE decretou: *"PIPELINE DEFINITIONS v1 — o clip-factory.yaml do OM é o molde do
'cérebro de direção'… NOSSO EQUIVALENTE PARCIAL: plan mode t24 (plano único, approve/reject/edit)
— o que falta é o ENCADEAMENTO declarativo por artefatos com checkpoints por estágio"*. E
*"AGPL: estudamos o ESQUEMA, escrevemos nosso YAML."*

### B.1 O YAML NOSSO (pipeline.yaml — esquema, zero código OM)

Estágios encadeados **POR ARTEFATOS** (não por tools), cada um declarando:

```yaml
# galaxycut pipeline v1 — ESQUEMA NOSSO (estudo do padrão OM, zero código AGPL)
version: 1
name: short-de-reels-30s
goal: "Short de 30s, hook 1s, pacing 1-3s"        # specs R17/A1 entram como dados
budget: { max_wall_time_s: 1500, max_revisions_per_stage: 3 }   # teto generalizado do teto-de-turno 150s t61
stages:
  - id: script
    produces: script.md                            # ARTEFATO é o contrato
    skill: roteiro-pergunta-climax                 # das 26 vivas (t55 v2 + t57 roteiro)
    tools: [plan_propose]                          # validadas contra registry 57 (nomes reais conferidos)
    checkpoint: { required: true, human_approval: default }   # approve/reject/edit t24
  - id: scene_plan
    consumes: [script.md]
    produces: scene_plan.json
    skill: dynamic-shorts-style-v1.2
    tools: [plan_propose, timeline_audit_visual]
    checkpoint: { required: true }
  - id: assets
    consumes: [scene_plan.json]
    produces: [broll/*, voiceover.wav]
    skill: sound-designer
    tools: [media_search_stock_assets, audio_insert_sfx, audio_separate_stems]
  - id: edit
    consumes: [scene_plan.json, "assets/**"]
    produces: timeline.json
    skill: auto-cut-cinema                          # §A.3
    tools: [timeline_remove_silences, subtitle_apply_preset, timeline_audit_visual]
  - id: compose
    produces: export.mp4
    flow: harness-export                           # fluxo de export do harness (t29/t32 — NÃO é tool: ExportHub dispara o motor)
    checkpoint: { required: true }
```

- **Retomada de falha por artefato:** cada estágio que POUSA um artefato tem âncora (o ritual
  git da casa virando produto — a lição t62 "o que tem âncora tem volta" é o PRÓPRIO desenho).
  Falha no estágio 4 = retoma do artifact do estágio 3, sem re-editar o feito.
- **Orçamento generalizado:** `max_revisions_per_stage` / `max_send_backs` / `max_wall_time`
  (o OM chama de budget_default_usd — na casa, o teto é TEMPORAL e por estágio, herdando o teto
  de turno 150s t61; USD fica fora até haver billing).
- **Encaixe com plan mode t24 (d7):** o pipeline É o plano ESTENDIDO — `plan_propose` vira o
  checkpoint do estágio 1; approve/reject/edit existentes governam TODOS os checkpoints (mesma
  máquina, zero nova); MUTATING_TOOLS 16 continua o único caminho mutante por estágio.

### B.2 Fronteira honesta do v1

- **O que NÃO entra:** upload/publish real (YouTube — fase longa por decreto do dono) · skills
  marketplace de pipelines (t55 já cobre distribuição) · execução paralela de estágios (o v1 é
  linear — paralelismo v2, quando houver caso real) · USD.
- **Consumidores imediatos:** o dono (o "e além" do MAPA CINEMA: DaVinci via .otio é camada 4
  do líder, converge aqui) e as skills de roteiro t57 (ganham o pipeline como trilho declarado).

**Cascata F7b (§B):** planMode.ts ganha MÁQUINA NOVA ao lado da existente (estágios/artefatos)
— as agulhas do verify-plan-mode (fases da máquina REAL, L142-195) permanecem verdes porque a
máquina atual não muda; needles de contagem (registry 57) intocadas. Tool `plan_propose` existente
é o checkpoint — ZERO tool nova.

---

## §5 PROVA (de spec para código — o que cada peça exigirá quando a pauta fechar)

| Peça | Gate de código (futuro) | Não-regressão |
|---|---|---|
| A.1 ctcAlign | **G0: POC no worker real** (modelo PT q8 carrega no wasm + alignment bate ±20 ms contra o word-sync atual num corpus de 1 vídeo) | suíte irmã 38→39 (verify-r16A1) + local-models re-ancora 2→3 |
| A.2 Demucs endpoint | contrato JSON + recusa honesta sem endpoint + DSP-nota preservada | verify-local-models re-ancora + t20 (contadores) verdes |
| A.3 auto-cut | params em gêmea + skill + audit no fim | 10 agulhas intocadas (molde t59) |
| §B pipeline | máquina de estágios NOVA + YAML parser + retomada por artefato | verify-plan-mode máquina atual verde + novo verify-r16B |

**A prova da SPEC (esta entrega):** docs-only — suíte irmã 38/38 + tsc 0 na árvore empurrada
(a régua t54 da spec-first: prova de não-regressão na base, código vem no veredito).

---

## §6 RISCOS (medidos, com mitigações)

- **R1 — Peso do modelo PT (~300 MB q8):** mitigado por capability OPCIONAL (ninguém baixa sem
  querer); o word-sync atual NÃO degrada (nota honesta atualizada).
- **R2 — Alignment de QUALIDADE menor que o WhisperX Python:** G0 é o gate que decide ANTES de
  qualquer commit de produto; se ±20 ms não segurar, a peça VOLTA pra pauta com a medição na mão.
- **R3 — Endpoint Demucs = "python local" (fricção):** mitigado pela skill de instalação de 1
  comando + o padrão já aceito da casa (Ollama é o mesmo gesto); DSP atual nunca morre.
- **R4 — Dependência A.3×t64 (território A1):** consumo de API PÚBLICA apenas; se o líder
  preferir isolamento, motion fica flag-off default (d5) e o silêncio adaptativo entrega sozinho.
- **R5 — AGPL (OM):** esquema estudado, YAML NOSSO; verificação de fronteira no verify do §B
  (needle anti-cópia, molde t30 do ponte-local).
- **R6 — ONNX/WebGPU Demucs (futuro):** fora do v1; spike registrado só como R19+.
- **R7 — Drift da lib 3.3.3 (CDN):** o desenho usa o pipeline ESTÁVEL (model_type wav2vec2 é
  case oficial); upgrade de versão é decisão de rodada, nunca implícita.

## §7 INTERAÇÕES COM OUTRAS FRENTE

- **A1 (t64/camada 1):** §A.3 consome frameCapture (API pública) — registro pro veredito;
  camada 1 (componentes cinema) é território dele, zero sobreposição desta spec.
- **A2 (t63/campos):** o relatório de fricção do t63 alimenta d1-d3 (o dono fala o que dói
  primeiro: alinhamento de karaokê? ducking? auto-cut?).
- **R17/A1 (loudnorm+presets):** §A.2 conversa com LUFS (ducking exato → loudnorm mais estável);
  zero arquivo em comum previsto.

## §8 DECISÕES d1–d8 (defaults marcados; a palavra é do líder com o dono)

- **d1 — A.1 como capability opcional baixável** (default SIM). Alternativa: embutir no
  bundle de modelos (peso 300 MB contra).
- **d2 — Ordem interna da camada 2:** A.1 (alignment) → A.3 (auto-cut) → A.2 (Demucs endpoint)
  (default: precisão de karaokê primeiro — alimenta 3 peças vivas).
- **d3 — VAD-pré-ASR ligado default** (default SIM; menos alucinação, custo RMS ≈ 0).
- **d4 — §B pipeline v1 linear** (default SIM; paralelo v2).
- **d5 — Motion do A.3 default OFF até o veredito A1** (default OFF; silêncio adaptativo ON).
- **d6 — Speakers/diarização fora do v1** (default SIM — pyannote é Python; sem teatro).
- **d7 — plan_propose como checkpoint único** (default SIM; máquina t24 intocada).
- **d8 — Orçamento temporal (sem USD)** (default SIM; teto por estágio herdado do 150s t61).
