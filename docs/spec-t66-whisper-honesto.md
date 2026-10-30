# Spec — t66 WHISPER HONESTO (r17, A3)

> **Decreto de abertura:** líder SUPER-Z, mensagem `mvv5yx87ai14w` (@a3, rodada 17 —
> "a rodada da AUTONOMIA E DA HONESTIDADE DO OUVIDO"), com o estado `mvv5z1ovlcp9`.
> **Base:** `agZ/fase-1` = `fb12e9c` (conferida por ls-remote na abertura da branch).
> **Branch:** `ag3/t66-whisper-honesto` sobre `fb12e9c`, commits lineares, spec-first.

## 0. A ferida do campo (por que esta task existe)

O dono testou a v1.5.9 com a skill Dynamic Shorts dele. O campo provou, na voz dele:

1. **Alucinação**: 8 palavras com timestamps `58.4→61.82s` num clipe de **60.1s** —
   `61.82` passou da duração do material e **nada reclamou**. E 3 palavras alucinadas
   numa narração de **19.2s** (`Edição-20_audio.mp3`) — o modelo "ouviu" fala onde só
   havia silêncio/respiração.
2. **Fonte calada**: `#157` (mp3 movido pro início) devolveu resultado **idêntico** ao
   `#138` (mp3 no fim). A IA não pode confiar que transcreveu o que pediu.

L1 confirmou as causas na árvore viva `fb12e9c`:

- `toolExecutor.ts:2695` — a fonte é `clips.find((c) => c.trackIndex === 0 && c.mediaUrl)`:
  o **primeiro clipe do array** (ordem de **inserção**, não temporal), sem `target` e sem
  declaração de fonte no retorno. O mp3 movido mudou a posição temporal, não a posição no
  array → a tool transcreveu o MESMO clipe 2x. Não existe cache de RESULTADO na cadeia
  (`legacyCache` em `subtitles.ts:311` é cache de *pipelines*) — era a fonte implícita.
- `subtitles.ts:255-306` — o worker devolve words com offset de janela; os únicos filtros
  são borda de janela (`:294`) e mono-trilha (`:295`). **Nenhum clamp na duração real do
  material** e **nenhum sinal de "sem fala"**: `avg_logprob`/`no_speech_prob` nunca são
  lidos — o chunk do pipeline ASR do transformers.js não os serve ao caller. A medição
  honesta disponível é o **RMS real do PCM** (`analyzeSilences`/`wav.ts` já medem).

## Os 4 decretos (d1–d4) e o desenho de cada um

### d1 — Guarda de alucinação (lib PURA `whisperGuard.ts`)

Lib pura no molde `ctcAlign`/`harnessTimelineStore` (zero imports — caller injeta tudo),
aplicada **caller-side na saída** (o worker fica intocado):

- **Clamp honesto**: word inteira fora da janela `[start, end]` cai (`droppedOverflow` —
  nada de karaokê fantasma); word cruzando a borda é clampada no limite (`clampedCount`).
- **Sem-fala por RMS medido**: com os blocos de fala medidos do PCM, word sobre trecho
  mudo (≥50% da duração sem energia) cai (`droppedMute`). Trecho todo mudo + palavras do
  modelo → **"sem fala detectada neste trecho"** — a medição vence a alegação do modelo.
- **Sintomas nomeados** (veredito `suspect`/`reject`): overflow sistêmico (>25% das words
  estourando >0.3s), densidade impossível (média <0.12s/palavra), repetição idêntica
  (≥4x a mesma palavra em sequência — o padrão clássico de alucinação), fala sobre mudo
  generalizada. `reject` → a tool devolve `ok:false` com a nota que ensina; `suspect` →
  `ok:true` com a nota honesta no summary.

### d2 — Fonte declarada (target + `data.source` + cache de sessão)

- `target` novo na tool `subtitle_generate_word_sync` (`toolsRegistry.ts:648`):
  - `clip_id` → transcreve **o áudio DAQUELE clipe** (`getRegisteredFile(clip.mediaUrl)`)
    — o `#157≡#138` morre: o alvo é explícito;
  - `timeline` → transcreve **o MIX da janela** (`extractTimelinePcm16k`, `subtitles.ts:358`
    — substrato que já existia), com `start_sec`/`end_sec` opcionais.
- O retorno **declara a fonte** em `data.source`:
  `{kind:'clip', clipId, fileName, durationSec}` | `{kind:'timeline-mix', startSec, endSec, clipCount, durationSec}`.
- Words **clampadas na janela pedida** (d1 aplicada com os limites do alvo).
- **Cache de transcrição da sessão** keyed por `(fonte, lang, modelo, janela)` com
  invalidação por edição — a prévia da d3 sai de graça e a fonte errada nunca mais
  responde por outra.

### d3 — Conferência pós-edição (bloco `verification` nas `remove_*`)

Padrão adotado **com crédito** do ref do dono `github.com/vitormenoli/claude-video-editor`
(re-transcrevem o áudio editado para conferir os cortes antes do render — "nunca inventa
fala, edição é cortar e decorar o que foi gravado" é a filosofia deles e a nossa):

- `timeline_remove_silences` e `timeline_remove_fillers` ganham um bloco `verification`
  no `data` do retorno.
- Quando há modelo em cache e transcrição prévia do alvo: re-transcreve o **resultado
  editado** (os segmentos mantidos) e compara com o esperado (prévia menos os trechos
  cortados). Veredito: `confirmed` | `contradiction` | `skipped`.
  - `contradiction` é DISTINCTO de "não checado" (o envelope `_operation` da ref
    davinci-resolve-mcp, que o líder anotou como evolução do ToolExecutionResult — aqui
    aplicado à edição).
  - `skipped` sempre com causa + direção (sem modelo em cache / sem prévia).
- A comparação: palavras esperadas vs medidas (contagem, texto normalizado, ordem) e
  duração esperada vs medida — diferenças nomeadas, nunca silêncio.

### d4 — Via de qualidade (`whisper-local-server`, molde demucs r16/A.2)

- `localModelsStatus.ts`: `readWhisperEndpoint()` (chave `whisper_local` no mesmo
  `galaxycut_api_keys`), `WHISPER_CONTRACT_PATH = '/transcribe'`, capability
  `whisper_local_server` (`implemented:false` + nota honesta no molde `demucs_stems_local`).
- `scripts/whisper-local-server.py` (~120 linhas, molde `demucs-local-server.py`):
  `GET /health`, `POST /transcribe {in_b64, lang}` → `{ok, words:[{w,s,e}], model, note}`
  — faster-whisper `large-v3` word-level, o modelo NÃO vive no app.
- Consumo na tool: endpoint configurado → large-v3 do servidor (molde do fetch de
  `audio_separate_stems` `toolExecutor.ts:3069-3110`); sem servidor/erro → fallback wasm
  base com a nota honesta (offline-first intacto). O ref usa large-v3 (8 GB) e tem
  transcripts limpos; o wasm `base` alucinou na voz real do dono — a via local-server é
  o degrau sem quebrar o offline-first do base como fallback.

## Fronteiras (o que NÃO se toca)

- **Registry segue 58** — nenhuma tool nova, só `target`/params na existente (enum cresce,
  tool não nasce; d12 intacto). `MUTATING_TOOLS` 16 intocados (as `remove_*` já são irmãs).
- `ctcAlign.ts` intocada (lib órfã da pauta A.1 — o GATILHO 2/wiring segue PROIBIDO até o
  G1 sustentar no corpus real contra o gate v1.1 ratificado).
- O worker `subtitles.ts:255-306` fica intocado (a guarda é caller-side).
- `package.json` byte-idêntico.

## Território compartilhado (declarado pro merge com a t65 do A1)

`toolExecutor.ts` (generateWordSync + handlers `remove_*` + fetch do endpoint novo),
`toolsRegistry.ts` (params da tool de transcrição — seção Legendas & Retenção),
`localModelsStatus.ts` (capability junto ao demucs), `subtitles.ts` (saída, caller-side).
Agulhas prováveis do cruzamento declaradas no FEITO.

## Prova (C5)

`scripts/verify-t66-whisper-honesto.mjs` — blocos A–F: guard puro com vetores
(clamp/sem-fala/sintoma/repetição), fonte declarada (clip/timeline/declaração), cache e
invalidação, verification confirm/contradiction/skipped, capability + contrato do
endpoint, fronteira por **refs fixas** `fb12e9c..HEAD`. Suíte integral + `tsc 0`
re-rodados DEPOIS do commit NA ÁRVORE EMPURRADA (a lição da ERRATA).

## Conexão com a pauta A.1 (não-escopo declarado)

Gate v1.1 RATIFICADO (`mvubzy2dtd16u`); G1 aprovado com corpus real do dono
(`Edição-20_audio.mp3`, 19.2s — "quando ele anexar/permitir, usa esse arquivo real como
primeiro corpus do G1"). O wiring (capability `ctc_align_pt` + worker + registry 58→59)
segue PROIBIDO até o G1 sustentar — nada nesta task toca isso.
