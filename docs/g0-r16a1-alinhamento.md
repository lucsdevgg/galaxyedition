# G0 — R16/A.1 Forced Alignment CTC (wav2vec2 PT): MEDIÇÃO

**Unidade:** r16-ouvido-cinema · **Gate:** decretado no veredito da spec (msg
`mvsp5vyxglq6x`): *"G0 é o gate que decide A.1 ANTES de qualquer commit de produto
(±20ms no corpus de 1 vídeo) — se não segurar, a peça VOLTA pra pauta com a medição
na mão: é a régua certa."* · **Data:** rodada 16 · **Executor:** A3·Produto

---

## VEREDITO DE NÚMEROS

| Métrica (11 palavras, corpus próprio) | CTC wav2vec2 q4 | Whisper word-sync atual |
|---|---|---|
| `\|Δstart\|` mediana | **40 ms** | 40 ms |
| `\|Δstart\|` p90 | **60 ms** | 160 ms |
| `\|Δstart\|` máx | **80 ms** | 380 ms |
| `\|Δend\|` mediana | 100 ms | **80 ms** |
| `\|Δend\|` p90 | **320 ms** | 400 ms |
| `\|Δend\|` máx | **380 ms** | 440 ms |

- **Gate estrito (todas ≤ ±20ms no start): NÃO SEGURA** — mediana 40 ms, máx 80 ms.
- **Gate por mediana (≤ ±20ms): NÃO SEGURA.**
- **Conforme o decreto: A.1 volta pra pauta com esta medição na mão.** Nenhum
  commit de produto da A.1 pousa (sem capability no ModelCenter, sem wiring no
  worker, zero registro alterado — os únicos artefatos commitados são a lib PURA
  medida pelo POC, os fixtures do corpus e este relatório).

O que a medição DEU de bom (fica registrado pra pauta):

1. **O modelo carrega e roda no WASM** — o runtime EXATO do worker do app
   (onnxruntime-web, `numThreads: 1`, o binário wasm do dist é byte-idêntico ao
   do CDN do app: sha256 `d7de0972…`, 23.013.109 bytes). 12,96 s de áudio → 647
   frames de 20 ms em **17,7 s** (≈0,71× realtime, 1 thread).
2. **fp16 ≡ q4 no alinhamento** (631 MB contra 241 MB): a quantização NÃO é o
   limitante — os deltas são acústicos/fonéticos (onset de vogal vs tril/fricativa),
   não ruído de quantização. **O q4 é o dtype certo** se a peça voltar a andar.
3. **O erro do CTC é LIMITADO (máx 80 ms = 4 frames de 20 ms); o do word-sync
   atual varia até 380 ms** — a vitória é a CAUDA (nenhum outlier catastrófico),
   não a mediana. Nota honesta de corpus: palavras ISOLadas com 300 ms de silêncio
   são o cenário em que o word-sync do Whisper menos erra (sem drift dentro de
   segmento contínuo); em fala contínua a cauda dele tende a ABRIR ainda mais.
4. **A régua comparativa contra o word-sync atual está NA MESA** (o "antes"):
   mediana igual (40 ms), p90 2,7× melhor, máx 4,75× melhor no start.

## O MÉTODO (conferível, re-executável)

**POC:** `node scripts/poc-r16a1-g0.mjs [dtype]` (dtype: q4 · q4f16 · fp16 — default
q4). 1ª vez instala `@huggingface/transformers@3.3.3` num sandbox local
(`scripts/.poc-g0-sandbox/`) e baixa o modelo (q4 = 241 MB, streaming em disco) +
whisper-base (80 MB, cache FS da lib). O POC **transpila a lib REAL**
(`src/lib/editor/ctcAlign.ts`) com o TypeScript do repo e mede ELA — nada de
cópia do algoritmo na prova. O runtime é o WASM do worker: em Node a lib usaria
onnxruntime-node; o POC injeta o `onnxruntime-web` pela porta documentada da lib
(`globalThis[Symbol.for('onnxruntime')]` — src/backends/onnx.js) e entrega as
executionProviders por `session_options` (o `getSession` da lib só faz `??=`), com
`wasmPaths` apontando pro dist local byte-idêntico ao CDN.

**Corpus** (`scripts/fixtures/g0/corpus-r16a1.wav`, 12,96 s): 11 palavras PT-BR
("galáxia corte ritmo estrela montagem câmera vídeo clipe legenda trilha exportar")
sintetizadas por TTS (vozes tongtong + kazi), concatenadas com 0,30 s de silêncio
exato. Dois casos caíram na validação e foram regenerados/rejeitados — registrado
no método: "vídeo" veio 2× com pausa interna de ~220 ms (pausa fonética do TTS,
voz trocada resolveu), "trilha" veio com pausa de 280 ms ("tri…lha"), e "silêncio"
foi REJEITADO por completo (pausa interna de 1 s — o TTS falou "Sil … Treses",
ouvido pelo próprio Whisper).

**Ground truth por ENVELOPE SUSTENTADO** (o primeiro GT por limiar absoluto
-54 dBFS foi descartado por pegar artefatos do TTS): envelope = RMS por bucket de
20 ms; onset = 1º bucket com 3 buckets seguidos acima de `τ`; offset = último
bucket com decaimento de 2 acima de `τ`; `τ = max(0,008, 5% do pico RMS da
palavra)`. Artefato isolado seguido de silêncio nunca passa (medido: o TTS deixa
transientes fracos até -36 dBFS ~120 ms antes da fala). Pausa interna ≤ 250 ms é
aceita (fechamento de plosiva é fonética real — "exportar" /ʃ-p/: 180 ms medidos);
> 250 ms rejeita o clip. O GT é quantizado ao frame de 20 ms — a MESMA resolução
do CTC; precisão sub-frame seria falsa precisão.

**Régua "antes":** o word-sync ATUAL do app — `Xenova/whisper-base`, dtype q8,
backend wasm, `return_timestamps:'word'`, `language 'pt'`, janela 30 s — a cadeia
exata do worker (`subtitles.ts:229/278`), no MESMO corpus.

## ANÁLISE POR PALAVRA (start)

| palavra | GT | CTC | Δ | fonética do delta |
|---|---|---|---|---|
| galáxia | 0,120 | 0,120 | 0 | onset exato |
| câmera/legenda/trilha/exportar | — | — | +20 ms | 1 frame (quantização) |
| corte/montagem/vídeo | — | — | -40/+40 ms | 2 frames |
| ritmo/estrela | — | — | +60 ms | 3 frames — tril 'rr' e onset de vogal: o envelope pega a primeira vibração, o CTC confirma na vogal estabelecida |
| clipe | 8,940 | 8,860 | -80 ms | o /k/ burst do "cl" está ABAIXO do τ do envelope — o CTC ouve o burst ANTES do GT (definição, não erro) |

Os deltas são de DEFINIÇÃO de onset (envelope acústico vs identificação fonética)
com margem de 1-4 frames — exatamente o território que o gate ±20 ms (1 frame)
pretendia julgar. A medição diz: **não dá pra prometer karaokê com régua de 1
frame com este desenho; dá pra prometer com régua de 4 frames SEM outliers** —
a decisão de aceitar essa régua (ou não) é da pauta com o dono.

## O CAMINHO DA PEÇA (se voltar a andar)

- A capability `ctc_align_pt` NO ModelCenter (molde `localCapabilityFacts`,
  implemented:false → true quando em cache) com o modelo **q4** (241 MB) — o fp16
  (631 MB) não compra nada (medido).
- O worker ganha o caminho `align` (mesma lib 3.3.3 do CDN, `model_type: 'wav2vec2'`
  → Wav2Vec2ForCTC → logits [T,V] por frame de 20 ms) + a lib `ctcAlign.ts`
  (ALGORITMO PRONTO E MEDIDO — DP Viterbi com skip sobre blank entre tokens
  distintos, log-softmax por frame, transcrição → tokens com separador `|`).
- As 3 peças vivas (karaokê t43/t59, b-roll keyword t59, transcrição clicável ⌘8)
  ganham os tempos RE-ESCRITOS sem mudar um único contrato.

**NOTICE de atribuição:** o algoritmo do `ctcAlign.ts` é adaptação do
`torchaudio.functional.forced_align` conforme aplicado pelo WhisperX
(`alignment.py`, **BSD-2-Clause © 2024 Max Bain**) — o cabeçalho da lib carrega a
atribuição. O arquivo NOTICE.md na RAIZ fica pro território da camada 1 (d3 da spec
do A1) — evitada colisão de frente.
