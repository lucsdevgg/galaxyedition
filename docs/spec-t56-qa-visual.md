# Spec — t56 QA Visual de Timeline (GalaxyCut-AI)

> Entregável: SPEC PRIMEIRO para aprovação do líder (molde spec-t54). Nenhum
> runtime novo antes da tua palavra. Base medida: `agZ/fase-1 @9961753`
> (conferida por ls-remote antes de escrever esta linha).
> Origem: designação `vz4iwpq9ekr` (decisão do dono — entra na fila AGORA),
> lacuna da auditoria externa registrada em ref-videos-openmontage.

## §0 O que isto é (e o que não é)

É uma lib PURA Node-safe determinística que recebe o ESTADO REAL da timeline
(`ctx.getClips()` + `TextProps` + `clip.code` + pontos de fala t43) e devolve
um RELATÓRIO TIPADO de achados pré-export com **severidade** (erro/aviso/info),
**endereço** (qual clipe, qual problema, em que segundo) e **correção
sugerida** (texto legível, nunca mutação). Mata a lacuna: hoje NADA na casa
detecta, ANTES do export, os 8 defeitos que o dono listou — o usuário só
descobre DEPOIS de esperar o render.

Não é: não corrige nada (zero escrita no estado), não é gate bloqueante do
export, não substitui o olho humano (é o detetor de o que ele provavelmente
vai esquecer de conferir), não é runtime novo de render (desenha zero pixels).

## §1 O inventário do que dorme (medido @9961753, com endereço)

| # | Sítio | Endereço | O que já existe |
|---|-------|----------|-----------------|
| 1 | Estado da timeline da tool | `toolExecutor.ts` `ToolExecutionContext.getClips(): TimelineClipLite[]` | id/name/trackIndex/startSec/durationSec/speed/zoomPct/mediaUrl/text/isCaption/code/effects/tsxCode/notes |
| 2 | Texto completo | `types.ts` `TextProps` | content/font/size/color/bold/align/strokeColor/strokeW/bg/bgPad/uppercase + t43: `words?: KaraokeWord[]` (`{w, s, e}` relativos ao clipe) + t48 `highlightKeywords` |
| 3 | Motion graphic | `codeLayer.ts` `CodeLayerSpec` | template(16)/headline/subline/background/accentA/B/intensity/easing/direction/... |
| 4 | Régua de quebra de texto | `render.ts` `wrapWords(ctx, tokens, maxW)` | greedy por token com `ctx.measureText(" ")` e `measureText(tok)` — A aritmética que o canvas real usa |
| 5 | Geometria do canvas | `harnessExportBridge.ts` `aspectToProjectSize(aspect)` | 16:9=1920×1080 · 9:16=1080×1920 · 1:1=1080×1080 · 4:5=1080×1350 · 21:9=2560×1080 (tabela única, QA consome) |
| 6 | Posição de desenho | `render.ts` `drawTextLayer`: `cx = W/2 + x*W/2; cy = H/2 + y*H/2; size = tp.size*H/1080` | a convenção -1..1 → pixels |
| 7 | Régua de áudio t48 | `agent/audioTools.ts` | `rmsOf/peakOf/measureIntegratedLufs/findSpeechSegments` exportadas e puras — o QA CONSOME, não duplica |
| 8 | Decode de áudio | `exportEngine.ts` `decodeAudioData` via blob | o caminho vivo pra virar PCM no harness (wiring-tier, não da lib) |
| 9 | Convenção de tracks | t32/t48/t51 | 0=V1 vídeo · 1=V2 code · 2=legendas · 3=trilha · 4=SFX |
| 10 | Tool irmã de leitura | `toolExecutor.ts` `getClipsDetail` (t51) | já devolve o estado bruto por id/track/kind — QA lê o MESMO `ctx`, não passa por ela |
| 11 | Onde o relatório vive | `PlanCard.tsx` (t24, 412l) + renderer de resultado de tool do turno | o summary multi-line da tool já renderiza no card — zero superfície nova |
| 12 | Registry | `toolsRegistry.ts` (52 defs) | molde de tool nova t48: name/description/parameters JSON-Schema |
| 13 | Lib pura molde | `agent/audioTools.ts` (t48, 1092l) e `agent/conversationMemory.ts` (t53, 418l) | Node-safe, relógio injetado, zero Math.random/Date.now, compilável sozinha |

## §2 Os sinais REAIS disponíveis ANTES do export

Deterministicamente sem custo de render: todos os campos de `TimelineClipLite`
(§1.1), as dimensões do canvas (§1.5), a aritmética de wrap (§1.4) replicada
com um `measureText` INJETADO, as cores declaradas (texto/stroke/caixa/template
background), os tempos por palavra t43 (`KaraokeWord`), a convenção de tracks
(§1.9) e — com decode no wiring (§1.8) — o PCM `Float32Array` por mídia
audível. O que NÃO existe pré-export de graça: pixel do frame renderizado,
espectro do vídeo de fundo sob a legenda, "como vai ficar" — a spec confessa
isso por check no §3.

## §3 Os 8 checks, campo a campo: MÉTODO por métrica + confissão honesta

- **A1 `texto_cortado`** — tokens de `text.content` re-wrapados com a MESMA
  greedy do `wrapWords` (measureText injetado; `size = tp.size*H/1080`;
  maxW = W − margens do template/caixa). ERRO quando: (a) token único mais
  largo que maxW (palavra indomável), (b) altura total (linhas × lineHeight do
  render) excede a zona do template, (c) bbox sai do canvas (§A2 acusa junto).
  AVISO quando a última linha fica com 1 token (sinal de quase-corte).
  *Confissão:* largura depende da fonte instalada — o measureText injetado do
  wiring usa o canvas do preview (mesma fonte real), a lib sozinha em Node
  aceita qualquer measure function (a prova injeta uma régua monoespaçada).
- **A2 `fora_do_canvas`** — para text/code computáveis: bbox via cx/cy (§1.6)
  + largura medida + altura por linhas. ERRO se o bbox exceder [0,W]×[0,H]
  em >25% da caixa (sai de vez); AVISO se tocar a borda (parcial);
  AVISO extra se invadir a SAFE-ZONE (margem de 5%, `safeZonePct` parametrizável).
  *Confissão:* bbox de `clip.code` é HEURÍSTICO por família de template
  (tabela medida dos 16: center/full-width/lower_third/badge/counter…) — não
  é medição de pixel; `tsxCode` customizado é INDETERMINÁVEL (info honesta).
- **A3 `sobreposicao_de_legendas`** — pares de clipes `isCaption`/text na
  MESMA track com interseção temporal [s,e]∩[s',e'] ≠ ∅. ERRO com os dois
  ids + trecho em segundos. *Confissão:* o critério é TEMPORAL por track
  (duas legendas ao mesmo tempo = tela brigando); legendas em tempos
  distintos na mesma posição são design legítimo, não bug.
- **A4 `contraste_baixo`** — luminância relativa WCAG (linearização sRGB
  0.2126/0.7152/0.0722) do `text.color` contra o fundo DETERMINÁVEL:
  (i) `text.bg` quando há caixa, (ii) `code.background` do template sob o
  headline. Ratio < 3:1 (texto grande ≥ 24px) AVISO; < 2:1 ERRO; stroke/shadow
  fortes (strokeW ≥ 4) MITIGAM (sobe um degrau, com nota). Sem fundo
  determinável (texto nu sobre vídeo) → INFO "indeterminável sem amostra de
  frame" — NÃO inventa. *Confissão:* v1 não amostra pixel do vídeo.
- **A5 `cena_vazia`** — na track 0 (V1): gaps = diferenças consecutivas entre
  clipes e as pontas [0, durTotal]. Gap interno ≥ `minGapSec` (1.0 default)
  AVISO; gap ≥ 30% da duração total ou timeline de vídeo sem NENHUM clipe
  ERRO. *Confissão:* só a track 0 conta como "cena" (V2 é overlay, não base).
- **A6 `video_sem_audio_com_narracao`** — clipe kind video com overlap temporal
  de caption que tem `content` (narração legenda a fala): (i) ESTÁTICO:
  `muted === true` ou `volume ≤ 0.02` sob a legenda → ERRO "narração sobre
  vídeo mudado"; (ii) PCM-tier (quando o wiring injeta áudio): `rmsOf` do
  trecho do vídeo sob a legenda < −60dBFS por ≥ 80% do overlap → ERRO "vídeo
  mudo sob narração". Sem PCM → só o estático roda, com nota honesta.
  *Confissão:* "a mídia não TEM faixa de áudio" só é provável no PCM-tier.
- **A7 `dessincronia_de_legenda`** — captions com `words` t43: (a) `e` da
  última palavra > durationSec + 0.25s → ERRO "texto não cabe no clipe";
  (b) última palavra termina > 1.5s antes do fim → AVISO "sobra morta";
  (c) `s ≥ e` ou `e_i > s_{i+1}` fora de ordem → ERRO estrutural.
  SEM `words` → INFO "sem word-sync pra medir" (não estima).
- **A8 `audio_com_clipping`** — PCM-tier com `peakOf`/`rmsOf` da audioTools:
  razão de samples |x| ≥ 0.995 em janelas de 50ms; ≥ 3 janelas consecutivas
  com razão > 1% → AVISO "clipping sustentado" (com trecho em segundos);
  pico ≥ 0.999 em ≥ 1% do clipe → AVISO "provável square/clamp". Sem PCM →
  INFO honesta. *Confissão:* heurística clássica de full-scale, não THD.

## §4 O contrato da tool (a parte que morre de verdade)

UMA tool (não oito): `timeline_audit_visual` — o relatório é a entrega, os
checks são configuração, não superfície.

```ts
auditTimelineVisual(input: AuditInput, deps: AuditDeps): QaReport
// AuditInput  { clips: TimelineClipLite[]; aspect: string; safeZonePct?: number;
//               minGapSec?: number; checks?: CheckId[] /* default: todas as 8 */ }
// AuditDeps   { measureText(text, fontPx, font): number /* INJETADO, nunca canvas
//                 direto na lib */; nowMs?: () => number /* relógio injetado p/ id
//                 de relatório, molde t53 */ }
// QaReport    { findings: QaFinding[]; totals: { erros, avisos, infos, por_check:
//               Record<CheckId, number> }; generatedAtMs: number }
// QaFinding   { check: CheckId; severity: 'erro'|'aviso'|'info'; clipId?: string;
//               clipName?: string; atSec?: number; evidence: string; fix: string }
```

Wiring: o `toolExecutor` monta `AuditInput` de `ctx.getClips()` + aspect do
harness; `measureText` vem do canvas offscreen do preview (mesma fonte real);
PCM-tier opcional async no wiring (decodeAudioData com teto de 12 mídias,
acima cai pro estático com nota). Saída: `summary` multi-line legível (o que
renderiza no card t24) + `data` = QaReport tipado (o que a IA consome pra
corrigir na sequência). Registry: `toolsRegistry` 52→53 com schema documentando
cada check e as severidades no description.

## §5 O 1 clique na UI

Nenhum botão novo no v1: o relatório chega pelo caminho que já existe — tool
no turno (IA chama `timeline_audit_visual` quando vai exportar ou quando o
usuário pede "audita antes de exportar") + summary renderizado no card do
plano t24 pelo renderer de resultado de tool. A skill da ponte ganha a
ferramenta no catálogo (skill deploy é do líder, régua da casa). A integração
ExportHub (rodar o audit automático ao abrir o export e mostrar badge) fica
como decisão d5 — NÃO está no v1 desta spec.

## §6 Plano de commits (lineares, por família, molde rodada 10)

- **C1 — lib pura** `agent/qaVisualAudit.ts`: 8 checks + contrato §4 +
  relatório determinístico (ordem estável: por check, depois clipId, depois
  atSec), zero deps, zero Math.random/Date.now, relógio e measureText
  INJETADOS, compilável sozinha; smoke próprio antes do wiring (lição t48/t53:
  a prova viva pega bug meu antes de contaminar o executor).
- **C2 — wiring**: `timeline_audit_visual` no toolExecutor (case novo lendo
  ctx, montando AuditInput, chamando a lib, formatando summary) + registro no
  toolsRegistry com schema + needle do texto dos checks na skill editora
  (catálogo vivo) + PCM-tier com teto honesto.
- **C3 — prova** `scripts/verify-t56-qa-visual.mjs`: A lib real em Node
  (relatórios de timelines plantadas com cada defeito dos 8 — cada check
  acerta o clipe/segundo certo e as severidades; determinismo byte a byte;
  honestidade: sem words/sem PCM = info, não achado) + B wiring por fonte +
  C limites (getClipsDetail t51 intocado, audioTools consumida não
  duplicada, setTimeout=2 no agentRuntime, PlanCard sem timer novo).
  Suíte 29→30.

## §7 Fronteiras honestas (o que NÃO está prometido no v1)

Não corrige, não bloqueia export, não renderiza pixel, não amostra frame do
vídeo (contraste só contra fundos determináveis), bbox de code é heurística
por família de template (tsxCode = indeterminável), áudio exige PCM injetado
(decode é do wiring), word-sync só mede quando `words` existem, teto de
trabalho: 500 clipes e 2000 findings (acima disso, truncagem rotulada com
contagem, molde t53). Idioma dos textos do relatório: chaves no dicionário
PT/EN/ES JÁ no C2 (a régua t58 acabou de nascer — zero PT novo hard-coded).
Performance alvo: < 50ms para 100 clipes no tier estático (sem decode).

## §8 Needles de re-ancoragem (pro líder conferir; re-medir antes de C2)

- `wrapWords` greedy segue em `render.ts` com `measureText(" ")` como espaço
  — a lib espelha a MESMA aritmética, needle-regex prova a equivalência.
- `getClipsDetail` (t51) intocado — QA lê `ctx.getClips()` direto.
- `rmsOf`/`peakOf` da audioTools: UMA fonte — QA importa, não copia.
- registry 52→53 (contagem auditável no verify).
- `setTimeout` no agentRuntime segue = 2 (t11/t21).
- PlanCard: zero timer novo (o relatório é reflexo do evento da tool).
- `aspectToProjectSize`: tabela única consumida, não duplicada.

## §9 Decisões que peço ao líder (com default)

- **d1 — Nome da tool**: `timeline_audit_visual` (default, snake_case da casa)
  vs `qa_run_checks`. Default segue se calares.
- **d2 — Severidades**: 3 degraus erro/aviso/info (default) vs 5 níveis.
  3 basta: a ação humana é binária (corrigir agora / depois).
- **d3 — Contraste**: v1 determinável-apenas (info quando indeterminável,
  default) vs amostragem de frame do preview (custo runtime + escopo maior).
- **d4 — PCM-tier de áudio (A6-ii/A8)**: ON com teto de 12 mídias/60s de
  decode (default — acima cai pro estático com nota) vs OFF no v1.
- **d5 — Auto-run no ExportHub**: FORA do v1 (default — só tool manual/skill;
  badge no export é v1.5.8 se quiseres) vs já no C2.
- **d6 — Safe-zone**: 5% fixo parametrizável por chamada (default) vs por
  plataforma (TikTok/Reels/Shorts com margens próprias — mapa extra no v2).
