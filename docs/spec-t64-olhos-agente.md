# Spec t64 — OS OLHOS DO AGENTE v1 (timeline_capture_frame)

Status: ENTREGA ÚNICA (corte sem fatias) · Base: `agZ/fase-1 = 0deac0d` · Branch: `ag1/t64-olhos-agente`
Autor: A1·Arquiteto · Decreto: líder SUPER-Z, rodada 15 (msg `mvogeyobln3cj`), sprint de 2 meses do dono
Molde: spec-t55/t60 (§0-§10, decisões d* com default SIM, números propostos com justificativa)

---

## §0 — O problema e a entrega

A t56 deu ao agente o RELATÓRIO tipado (severity/address/fix), mas a IA ainda corrige
no escuro: ela lê "texto cortado em 12,3s" sem nunca ter VISTO o frame daquele
momento. A t64 fecha o loop decretado: **audit → capture → see → fix → re-audit**.
A IA (a EXTERNA primariamente — é quem tem olhos multimodais hoje) captura o frame
do FONTE no tempo T e olha a imagem antes de corrigir.

Entregável: tool `timeline_capture_frame` (READ-ONLY) exposta na ponte por derivação
viva (registry 57→58, editing 52→53), com decode no main (janela oculta Chromium),
cache em disco, teto de tamanho, rate-limit honesto, endereço capturável no relatório
t56 e o contrato documentado na skill da ponte (seção nova).

NÃO é da v1: UI (i18n intocado — decreto do líder), captura da COMPOSIÇÃO renderizada
(overlay de legenda desenhado — o frame é do FONTE; a composição segue no motor),
mudança de modo (a tool é editing action, segue a régua física de modos).

## §1 — Invariantes (a lei da casa aplicada)

1. **Dois cérebros, uma superfície**: a tool entra no REGISTRY; a ponte deriva
   (protocol.ts:61) — nunca uma segunda lista. `PONTE_FORBIDDEN_TOOLS` INTOCADO (5).
2. **READ-ONLY de verdade**: fora de `MUTATING_TOOLS` (16 intocado); zero escrita no
   estado da timeline; zero `setClips`. O cinto extra do decreto: snapshot pré-turno
   já cobre reversão (nada a reverter — mas o turno segue snapshottado).
3. **O main decoda, do DISCO**: o fonte é o ARQUIVO registrado (localPath na
   mediaLibrary) — não o blob em memória (Files não atravessam IPC; o disco
   sobrevive ao restart, a dor da t62 não nasce aqui). Renderer nunca manda bytes.
4. **Custo sob controle por construção**: width ≤ 640, JPEG ≤ 64KB, rate-limit
   8/180s, base64 só no `bulk` (nunca no `data` que viaja pro LLM interno).
5. **Zero dependência nova**: o decoder é o próprio Chromium do Electron (os MESMOS
   codecs do preview do dono — se o preview reproduz, a captura decoda). ffmpeg é
   ferramenta de PROVA no verify, NÃO dependência do app.

## §2 — A tool (contrato do registry, 58ª)

```ts
name: 'timeline_capture_frame'
category: 'Qualidade & Export'  // irmã da timeline_audit_visual
description: captura o frame do FONTE do clipe no tempo T (timeline) e devolve
  JPEG base64 (≤640px, ≤64KB) + metadados; aceita o capture_address do relatório
  timeline_audit_visual (o loop audit→capture→see→fix→re-audit)
parameters:
  address?: string    // "clipId@atSec" do relatório t56 (tempo de TIMELINE)
  clip_id?: string    // alternativa: clipe direto (vídeo com fonte)
  track_index?: number // alternativa: clipe de vídeo ativo na faixa no at_sec
  at_sec?: number     // tempo de TIMELINE (obrigatório com clip_id/track_index)
  width?: number      // default 640; clamp [320, 640] (o teto É o controle de custo)
required: []           // address OU (clip_id|track_index + at_sec) — validação semântica na tool
```

Resolução do alvo (lib pura, determinística): `address` → clipe do endereço; se o
clipe do endereço NÃO é vídeo com fonte (legenda/código — o caso típico dos findings
a1/a4), resolve o clipe de **vídeo ATIVO em atSec** (trackIndex de vídeo de menor
índice com cobertura do tempo). `t_fonte = at_sec − clip.startSec`, clamped a
[0, duração do fonte]. Recusas ensinam: endereço de clipe morto → "re-audite";
tempo fora → o clamp com aviso no summary; sem fonte de vídeo no momento →
honest-fail com o porquê.

Retorno:
```ts
{ ok, summary,                                    // card t24 + LLM interno
  data: { clip_id, clip_name, at_sec, t_fonte, width, height, mime,
          size_bytes, cached, source: { name, localPath } },   // metadados (leve)
  bulk: { image_base64, mime } }                  // SÓ a ponte embute (ver §5)
```

## §3 — Decode no main (handler `timeline:capture-frame`)

Fluxo (renderer executor → IPC → main → volta):
1. O executor resolve o alvo (lib §2), acha o fonte em `ctx.getMediaLibrary()` por
   `objectUrl === mediaUrl` e extrai `localPath` + `size` + `mtime` (stat via
   preload? NÃO: o main stat'a de novo — fonte de verdade do disco).
2. IPC `{localPath, size, at_sec_timeline?, t_fonte, width}` — o main valida
   tipos, clampa width, rate-limita (§6), consulta o cache (§4).
3. Cache MISS → decode: **janela oculta dedicada** (BrowserWindow `show:false`,
   reutilizada entre capturas, morta no quit): o main garante
   `userData/frame-capture.html` (página mínima escrita 1× pelo main — zero mudança
   no packaging: `files` do electron-builder intocado), `loadFile` dela (origem
   `file://` — o vídeo `file://` é mesma origem, canvas limpo), e via
   `executeJavaScript` faz: `<video src=file://…>` → `loadedmetadata` →
   `currentTime = t_fonte` → `seeked` → canvas 2d com resize proporcional a width →
   `toDataURL('image/jpeg', q)`. Timeout honesto (12s) → erro que ensina.
4. **Qualidade adaptativa** (o teto é lei): q 0,82 → se bytes > 64KB → q 0,62 →
   0,45 → se AINDA > 64KB → erro honesto ("frame denso demais em 640px — capture
   com width 480"). Never silently-large.
5. Grava no cache (gravação atômica `.gctmp` → rename, molde export:saveat),
   devolve `{ok, frame:{mime,width,height,size_bytes,base64,cached}}`.

Gêmeos citados (molde t60): os números (640/64KB/8/180s/12s/0,5s) vivem NA LIB
(TS, renderer+prova) e NO MAIN (CJS standalone) um ao lado do outro, e o
verify-t64 prova que os DOIS lados carregam os MESMOS valores (bloco de gêmeos).

## §4 — Cache em disco

- Diretório: `userData/frame-cache/` (irmão do `ponte-log.jsonl`).
- Chave: `f<mediaKey8>-<tq>-<width>.jpg` onde `mediaKey = sha256(localPath|size|mtime).slice(0,8)`
  (estável entre sessões; muda sozinho se o arquivo muda — cache honesto invalida)
  e `tq` = `t_fonte` quantizada a 0,5s ("tempo arredondado" do decreto — o frame a
  ±0,25s é o mesmo julgamento visual).
- HIT: serve o arquivo, `cached: true` no resultado (e NÃO conta no rate-limit —
  cache não é trabalho; o contador conta DECODES).
- Evict: no boot do handler, varre o diretório; > 200 arquivos ou > 100MB → remove
  os mais velhos por mtime (LRU honesto, log 1 linha). Nunca cresce sem teto.

## §5 — O `bulk` (o base64 NÃO viaja pro LLM interno)

Medido: `agentRuntime.ts:390` serializa `{ok,summary,data}` INTEIRO como content da
message `role:'tool'`. Base64 de 87k chars ali = contexto do LLM interno detonado.
A resposta da casa: **campo opcional `bulk?: unknown` no `ToolExecutionResult`** —
o runtime NÃO muda (JSON.stringify omite o que não existe; o resultText interno
segue `{ok,summary,data}` byte a byte como hoje), e o **bridge da ponte embute**
(`data: {summary, data, bulk}` em bridge.ts — a IA externa recebe o frame). Uma
linha de wiring, zero segundo caminho, o custo fica onde a visão está.
O `data` segue LEVE (metadados) — card do plano t24 e LLM interno intactos.

## §6 — Rate-limit (a régua única, no main)

Uma fronteira só, os DOIS cérebros atravessam o mesmo handler:
**janela deslizante de 8 decodes / 180s** (timestamps em memória do main).
"Por turno" do decreto materializa assim, medido: turno interno vive dentro da
janela (watchdogs t11 limitam o turno; 8 frames cobrem o relatório t56 inteiro —
os 8 checks, 1 frame por finding crítico); turno-comando da ponte = 1 captura
estrutural (1 action = 1 tool call), e a janela apara a rajada de comandos — o
custo real lá é base64 acumulado no chat da IA externa.
Cache HIT não conta (não é trabalho). O erro ensina: "teto de 8 capturas em 180s
atingido — faltam Xs; priorize os findings severity=erro ou reutilize frames em
cache". SEM fila de espera: a tool falha honesta NA HORA (a IA decide o que fazer).

## §7 — Integração t56 (o endereço capturável)

`QaFinding` ganha campo derivado: `capture_address?: string` = `"clipId@atSec"`
(clipId+atSec que JÁ existem no finding) — presente quando há vídeo com fonte
cobrindo o momento (a lib do t56 calcula com a mesma régua de resolução da §2;
finding sem fundo de vídeo → campo ausente, o summary segue honesto).
`formatQaSummary` cita o endereço 1× por finding (a IA copia e cola).
Doc do schema da audit_visual: "cada finding traz capture_address — alimente
timeline_capture_frame com ele". ZERO reescrita dos checks existentes.

## §8 — Skill da ponte (seção NOVA, as 9 existentes intocadas)

Entre "As ações" e "Fronteira PERMANENTE": `## Os olhos — capture e VEJA o frame`:
o contrato (address do relatório → base64 no `bulk` do resultado), o loop
audit→capture→see→fix→re-audit como REGRA (não sugestão), os tetos (640px/64KB/
8-180s) e a honestidade (frame do FONTE, não da composição; cache reutilizável).
`docs/skill-galaxycut-ponte.md` REGENERADO pelo gen-ponte-skill-doc.mjs (o par
byte a byte do verify-ponte-skill segue travando).

## §9 — Prova (verify-t64-olhos-agente.mjs)

Blocos (molde t56: lib real em Node + wiring por agulha + cascata):
- **A — LIB PURA**: compilação tsc standalone (molde t53/t61); resolução de alvo
  (address/clip_id/track_index; legenda→vídeo ativo; clamp; recusas que ensinam);
  chave de cache (quantização 0,5s, estabilidade entre sessões, invalidação por
  mtime); envelope (data leve vs bulk; width clamp; quality adaptativa).
- **B — DECODE REAL (não stub)**: fixture de VÍDEO gerado por ffmpeg no tmpdir
  (testsrc2 com padrão conhecido + 3s) → decoder ffmpeg INJETADO na lib (molde
  `pcmOf` t56: a lib aceita qualquer decoder do contrato) → pixels conferidos
  (amostrados contra o padrão do testsrc2 no tempo), dimensões reais, resize real.
  ffmpeg ausente → FAIL honesto que ensina (ferramenta de PROVA — o app não
  depende dela).
- **C — CACHE/TETO/RATE-LIMIT**: 2ª captura do mesmo {fonte,t} = HIT sem chamar o
  decoder (contador de chamadas); teto 64KB provado (frame denso → quality cai →
  cabe; frame impossível → erro honesto); janela 8/180s (9ª = recusa que ensina;
  HIT não conta; envelhecimento da janela com relógio injetável).
- **D — WIRING POR AGULHA**: registry 58 (a 58ª = timeline_capture_frame com schema
  §2); executor case; DesktopBridge.captureFrame; preload; main handler + página
  de captura + gravação atômica + LRU; MUTATING 16 INTOCADO; PONTE_FORBIDDEN 5
  INTOCADO; skill seção nova + doc regenerado byte a byte; gêmeos de números
  lib↔main idênticos; agentRuntime intocado (o bulk não vaza pro resultText).
- **E — CASCATA F7b**: re-ancoragem 57→58 / 52→53 COM CAUSA em cada verify irmão
  (t59 D, t60 G1/H1/H2, t56 B/C, t36 S0a/S6c, t39, local-models, plan-mode,
  ponte-protocol M4/A2) — a derivação viva prova o resto (verify-ponte-seed verde
  sem re-ancorar, como na Emenda A do t60).

Suíte: 38/38 (o verify-t64 entra na família) + tsc 0 NA ÁRVORE EMPURRADA.

## §10 — Decisões (default SIM; o líder ratifica ou emenda no veredito)

- d1 — width default 640, clamp [320, 640] (640 é o TETO — custo controlado por
  construção). SIM
- d2 — Teto do JPEG: 64KB (base64 ~87k chars; envelope ponte 150k → folga 2×;
  room pro data+summary). SIM
- d3 — Qualidade adaptativa 0,82→0,62→0,45 antes de recusar; recusa final sugere
  width 480. SIM
- d4 — Rate-limit: UMA régua no main, janela 8 decodes/180s; HIT não conta; sem
  fila de espera (falha honesta imediata que ensina). SIM (ver §6)
- d5 — Quantização do tempo no cache: 0,5s. SIM
- d6 — LRU do cache: 200 arquivos / 100MB. SIM
- d7 — Campo `bulk` no ToolExecutionResult (bridge embute; runtime intocado;
  LLM interno fora do custo). SIM (ver §5)
- d8 — `capture_address` como string `"clipId@atSec"` no QaFinding (derivado,
  presente só com vídeo cobrindo o momento). SIM
- d9 — Página de captura em `userData/frame-capture.html` escrita pelo main (zero
  mudança no packaging/files). SIM
- d10 — Timeout de decode 12s por frame (vídeo pesado/codec exótico → erro que
  ensina; nada pendura o turno — watchdog t11 segue de vigia). SIM
- d11 — Decoder de prova = ffmpeg do ambiente (FAIL honesto se ausente); decoder
  do app = Chromium da janela oculta (mesmos codecs do preview). SIM
- d12 — Tempo de captura é sempre TEMPO DE TIMELINE (a régua do relatório e da
  preview; t_fonte derivado e devolvido no data). SIM

Plano de commits (lineares): C1 esta spec · C2 lib `src/lib/agent/eyes/frameCapture.ts` ·
C3 verify-t64 (blocos A-C nascem com a lib) · C4 main+preload (handler, janela,
cache, rate-limit, gêmeos) · C5 wiring (registry 58ª, executor case, bulk, bridge,
QaFinding capture_address, skill §8 + doc regen, F7b) · C6 README (seção Os Olhos).
