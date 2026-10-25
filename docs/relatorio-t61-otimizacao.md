# Relatório t61 — Revisão de Otimização (diagnóstico medido + plano P0/P1)

**Designação:** direta do dono — "aproveita e reve a otimização" (SUPER-Z, msg
`mvo1krcv11nv4`, rodada 13). **Método ratificado pelo líder:** instrumento
primeiro, número medido ou confissão honesta por frente. **Base:** `agZ/fase-1
= 097846a` (t55+t57 mergeados), branch de execução `ag2/t61-otimizacao`.

---

## §1 Bug 3 — Whisper "bloqueante" (~106s congelando UI+poller): o diagnóstico medido

### 1.1 O que a reprodução mostrou (campo, 3 reproduções do líder)

`ponte_ping`/`ponte_get_context` respondiam em 0–6ms; ao enfileirar
`subtitle_generate_word_sync`, o app **parava de pollar**: `ponte_status`
enfileirado ficava órfão, `lastId` congelava, zero resultados por 2,5–5+ min,
só reiniciando o app. O dono confirmou congelamento real (fechou na mão).
`local_models_status` via ponte: Whisper base **em cache e PRONTO**
(`gc_whisper_ready:Xenova/whisper-base` = a chave que só o worker grava ao
carregar o modelo) — a causa **não** era modelo ausente.

### 1.2 O que o código prova (medido na árvore, não especulado)

1. **A transcrição NÃO roda na thread principal.** O caminho da tool é
   `subtitle_generate_word_sync → transcribeFileWordSync →
   transcribeInWorkerOnce` — o Whisper WASM mora num **Web Worker persistente**
   (`subtitles.ts` v7.3; blob module + transformers.js). A hipótese (i) do líder
   ("WASM bloqueante no thread principal") está **refutada para a rota da
   tool**: a UI não congela pelo WASM — o que congela é a PONTE (abaixo).
   O caminho `transcribeLegacy` (que roda no main thread) **só é alcançado por
   `transcribeTimeline`/`transcribe`** (o painel Legendas), nunca pela tool —
   a tool lança e o caller decide o honest-fail por RMS.
2. **A ponte processa UM comando por vez e só volta a pollar DEPOIS do
   resultado.** Em `usePonteExternalTurn.ts` (loop do host, linhas da base):
   `for (const cmd of outcome.commands) { const payload = await
   runExternalTurnRef.current(cmd); await poller.postResult(payload); }` —
   um `await` **sem teto**. O transporte (`relayClient.step/postResult`) é à
   prova de balas (toda falha vira `{commands:[], waitMs, halted:false}` +
   `lastError`) — o buraco é o TURNO.
3. **A promessa da transcrição só vence por mensagem do worker.** Se a
   inferência pendura (classe de falha real e documentada: transformers.js q8/
   wasm com `return_timestamps:"word"` — o próprio código comenta o tail de
   cross-attentions da v7.1), **a promessa fica órfã para sempre**: sem
   timeout, sem watchdog, sem `onerror` (o worker não crashou — está vivo e
   mudo). Resultado medido em código: o `await` do turno nunca vence → o loop
   nunca volta a `step()` → `lastId` congela no id anterior, comandos
   posteriores ficam órfãos no relay, pings nunca são respondidos. **É
   exatamente a assinatura das 3 repros.** Os ~106s são o tempo REAL de uma
   transcrição bem-sucedida do áudio de 21,9s no base — o caso pendurado não
   tem teto nenhum (2,5–5+ min observados).
4. **Agravante de concorrência (achado da caçada):** a escuta do worker era
   UMA variável global (`workerListener`) — duas transcrições sobrepostas
   roubam a resposta uma da outra e a primeira vira órfã. Com o turno da ponte
   serial isso não podia acontecer pela ponte, mas podia pela UI; o fix elimina
   a classe.
5. **Guard de processo ausente no main:** `desktop/main.js` não registrava
   `unhandledRejection`/`uncaughtException` — a hipótese (ii) do líder ficava
   invisível no campo (ninguém contava a história). Registrado agora (§1.3).

### 1.3 A cura (entregue, molde do fix esperado do t58)

| # | Fix esperado (líder) | Entregue | Onde |
|---|---|---|---|
| 1 | Transcrição em worker isolado — poller nunca bloqueia | O WASM **já** é isolado (worker); o que faltava era **teto + supervisão**: `TRANSCRIBE_TIMEOUT_MS=120s` — vencido, **mata o worker suspeito** (`killSuspectWorker`), devolve erro honesto que ensina (tentar de novo / modelo tiny / áudio menor) e a próxima transcrição recria o worker (modelo do cache em segundos) | `subtitles.ts` |
| 2 | Timeout ~120s devolvendo {ok:false} pela ponte | Dupla camada: o teto interno (120s) resolve o turno com honest-fail; e o **turno inteiro** corre contra `PONDE_EXTERNAL_TURN_TIMEOUT_MS=150s` (`dispatchPolicy.withTurnDeadline`) — vencido, payload honesto postado e o host **segue vivo pollando** | `subtitles.ts` + `dispatchPolicy.ts` + loop do hook |
| 3 | Sem modelo em cache: falhar RÁPIDO com instrução | Pre-flight `hasCachedWhisperModel` na tool: sem a chave `gc_whisper_ready` em NENHUM modelo da cadeia → recusa **na hora** com instrução (aba Modelos → Baixar; `local_models_status` mostra o estado) — nada de download pendurado dentro do worker. O download explícito ganhou `DOWNLOAD_TIMEOUT_MS=300s` (rede estacada morre honesta) | `toolExecutor.generateWordSync` + `subtitles.ts` |
| 4 | (emenda) Guard de unhandledRejection | `process.on("unhandledRejection")` + `process.on("uncaughtException")` no main — JSONL `logs/runtime-guards.log` + eco no `main.log`, processo mantido vivo; o loop do hook ganhou catch com registro no worklog (o `void loop()` silencioso morreu) | `desktop/main.js` + loop do hook |

**E2E de campo (aceite do líder, roda no dogfood com o app do dono religado):**
com o app aberto e pareado, enfileirar `subtitle_generate_word_sync` e
**AINDA ASSIM receber `ponte_ping` durante o processamento** (meta-ações são
servidas na hora, mesmo com turno pesado em voo — o loop segue pollando); o
resultado (ok ou erro honesto) volta pela ponte **sem reiniciar**. Caso
pendurado real: em ≤120s o turno devolve erro honesto e a ponte nunca morre.
Execução: o líder roda quando eu pedir (a ponte do app do dono).

---

## §2 Bug 4 — normalize cego pra clipes kind 'media': causa raiz e cura

**Causa raiz (medida no código):** os clipes criados pelo harness a partir da
biblioteca **nascem SEM `mediaKind`** (`AgentHarnessWorkspace` cria
id/name/trackIndex/startSec/durationSec/mediaUrl — nada de kind) e o
`clipKindOf` os rotula 'media'. As réguas de voz do `toolExecutor` testavam
`c.mediaKind === 'video'` — **um valor que não existe nesse caminho: régua
morta**. O ducking sobrevivia no campo por um salva-vidas extra
(`trackIndex <= 1`); o normalize e o `measure_lufs` do Style DNA não o tinham.
Por isso o ducking achava 9 intervalos de fala (VAD RMS −34 dBFS no PCM do
MESMO clip_1) enquanto o normalize dizia "Nenhum clipe com voz".

**Cura (critério do líder aplicado à letra):** régua única
`isVoiceCarrierClip` (lib pura `voiceCarrier.ts`) — clipes 'media'/sem kind
com **fonte de vídeo** contam como portadores de voz, decidindo pela MESMA
fonte de PCM que o ducking usa: **o arquivo registrado** (`kindOfMedia` sobre
`File.type`/`File.name`). Imagens nunca; `music_*`/`sfx_*` poupados; voz-over
de áudio sem kind agora conta (bônus da mesma fonte). Aplicada ao normalize,
ao `measure_lufs` do Style DNA e unificada no ducking **preservando o
salva-vidas `trackIndex <= 1`** (zero regressão de campo). Aceite e2e da
designação: normalize aplicado sobre o clip_1 e **retorna o LUFS medido** —
provado em Node pela verify (o caso exato do dono: clip_1 vídeo.mp4 sem kind
→ portador).

---

## §3 As outras frentes (diagnóstico na base 097846a)

### 3.1 Autosave — "a rajada do t7 ainda vive?" → **MORREU (medido)**

O `t7` foi fechado em v1.4.x e a base atual tem **debounce de 800ms**
(`EditorShell.tsx`: `useProject.subscribe → clearTimeout; setTimeout(saveToStorage,
800)`) + autosave em disco por intervalo (`autosaveMin` minutos) + flush no
teardown. A rajada não existe: N mutações seguidas = **1** flush, 800ms após a
última. Rastro honesto que sobra: cada flush serializa o snapshot INTEIRO do
projeto (clips+tracks+media) — custo O(timeline); em projetos gigantes o flush
é mais caro, mas coalescido. Sem ação P0/P1 necessária; se o campo reclamar de
microstutter em projeto ≥ centenas de clipes, medir com `perfBegin` antes de
mexer (instrumento já no lugar).

### 3.2 Import de mídia grande (b-roll 14MB → ~10s download+index)

Achados medidos no código: (a) o probe é **sequencial por arquivo**
(`probeMediaFiles`: for…await — lote de N arquivos paga N× a decodificação de
metadata); (b) **cada tool decodifica o MESMO arquivo de novo** — `decodeClipPcm`
não tem cache de AudioBuffer por sessão (ducking → normalize → stems no mesmo
turno = 3 decodes do mesmo PCM; a `extractTimelinePcm16k` só cacheia por
chamada). O instrumento entregue (`perfTrace.ts`) marca `import.probe`,
`import.probe-batch` e `tool.decode-pcm` — **o número real dos ~10s sai no
devtools do dono** na próxima importação. Plano: cache de AudioBuffer por
sessão (P1) e probe paralelo limitado (P2).

### 3.3 Poller da ponte sob carga

O transporte já é defensivo (step/postResult nunca lançam; lease+dedup
reentrega). O gargalo era o turno serial sem teto — **curado** (§1.3): pings
respondem durante turno pesado, duplicata de lease é pulada (dedup serve),
concorrente pesado recebe recusa que ensina. Medida da política: verify C1/C2
em Node (determinística) + E2E de campo (§1.3).

### 3.4 Render/export — onde trava o main thread (achados de código)

- `render.ts`: com LUT ativa, `getImageData` + varredura por pixel **por
  quadro** na composição (V1+V2+efeitos: grain/wave/slices somam drawImage
  em loop) — custo O(W×H) JS por quadro na thread principal durante preview
  e export.
- `exporter.ts`: `encodeWavFromBuffer` — loop **síncrono** O(amostras×canais)
  (30s stereo 48kHz ≈ 2,88M iterações + setInt16) — centenas de ms sem
  respirar; marca `export.encode-wav` entregue.
- Plano: LUT via tabela LUT + `putImageData` em worker OffscreenCanvas (P1,
  esforço M); encode WAV em chunk com yield (P1, P); preview com
  `requestIdleCallback` quando aba oculta (P2). **Confissão honesta:** o
  número real por frame exige o app do dono rodando com projeto dele — o
  instrumento está no lugar, o E2E do §1.3 coleta as primeiras medidas.

---

## §4 Plano P0/P1 (priorizado, com esforço)

| Pri | Item | Esforço | Estado |
|---|---|---|---|
| **P0** | Bug 3: teto 120s + worker morto no vencimento + escuta por job | P | ✅ entregue |
| **P0** | Bug 3: pre-flight de cache (falha rápida) + teto de download 300s | P | ✅ entregue |
| **P0** | Bug 3: teto de turno 150s + meta na hora + um pesado por vez + catch do loop | M | ✅ entregue |
| **P0** | Bug 3: guards de processo no main (JSONL runtime-guards.log) | P | ✅ entregue |
| **P0** | Bug 4: régua de portador de voz pela fonte (normalize + styleDNA + ducking unificado) | P | ✅ entregue |
| **P0** | Instrumento de campo: perfTrace (import.probe / tool.decode-pcm / export.encode-wav) | P | ✅ entregue |
| **P0** | E2E dogfood: transcrição + ping durante processamento + resultado sem reinício | líder executa | ⏳ pedido no FEITO |
| **P1** | Cache de AudioBuffer por sessão (mata o re-decode entre tools) | M | proposto |
| **P1** | LUT/encode fora do main thread (OffscreenCanvas/worker + encode em chunks) | M/G | proposto |
| **P2** | Probe de import paralelo limitado (lote de N arquivos) | P | proposto |
| **P2** | Autosave incremental (só o diff do snapshot) — só se o campo medir dor | M | proposto |

Esforço: P = horas (< meio dia); M = 1–2 dias; G = 3+ dias. P0s entregues
somam ~1,5 dias de assento A2 na base 097846a.

---

## §5 Prova

`node scripts/verify-t61-otimizacao.mjs` — asserções contadas na saída:
dispatch policy (C1), teto do turno com relógio real (C2), régua de voz com o
caso exato do clip_1 (C3), subtitles supervisionada + pre-flight real em Node
(C4), hook + main real com electron falso e emit de unhandledRejection (C5),
limites/fronteiras/whitelist + este relatório (C6).
