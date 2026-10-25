# Release Notes — v1.5.8 "O Pacote de Campo"

> Suíte **37/37** · tsc 0 erros · contagem viva de tools: **57 no registry**
> (52 da v1.5.7 + 4 da Pasta do Agente + timeline_audit_visual), 16 mutantes.
> Base: as rodadas 13 e 14 inteiras no trunk `1fe3891` — merges de **t61**
> otimização (`5578a67`), **t59** copiloto v3 p2 (`3c5652d`), **t55** Skills v2,
> **t57** skills de roteiro (`097846a`), **t60** Pasta do Agente (`be6ff38`),
> **t56** QA visual (`2c07055`) e a **extração turn-handlers** do ACC (`2e3caab`).
> Objetivo declarado pelo líder: *o pacote de campo completo — os 2 bugs do
> dono curados na raiz, b-roll por palavra-chave, transcrição clicável, QA
> visual antes do export e a pasta do banco de poses na mão do agente*.

## §1 — O que entrou (rodadas 13+14)

| Frente | Autor | O que foi feito |
|--------|-------|-----------------|
| t61 — Bugs 3/4 na raiz | A2·CaçaBugs | Transcrição supervisionada com teto 120s (mata o worker pendurado, erro honesto) · dispatchPolicy pura (ping na hora com turno em voo, teto 150s, loop com catch) · guards de processo JSONL no main · régua de voz única `isVoiceCarrierClip` (normalize + measure_lufs) · perfTrace |
| t59 — Copiloto v3 p2 | A3·Produto | `visual_insert_broll` estendida com keyword (1 download → N clipes no tempo de CADA palavra, guarda max_insertions) · TranscriptionPanel (8ª vista, ⌘8): palavra clicável → seleciona clipe + seekTo exato · word-sync PERSISTE na timeline (KaraokeWord no clipe) |
| t56 — QA Visual | A2·CaçaBugs | `timeline_audit_visual` read-only: 8 checks pré-export com PCM-tier que ESCUTA o trecho (teto 12 mídias/60s, acima cai pro estático com nota) · relatório tipado (severidade/endereço/correção) no card do plano · i18n nos 3 idiomas no nascedouro |
| t60 — Pasta do Agente | A1·Arquiteto | `/pasta` → diálogo nativo → concessão de UMA pasta do dono · 4 tools INTERNAL-ONLY (a ponte externa retida por `PONTE_FORBIDDEN_TOOLS`) · listagem com NOME=contrato ≤4 níveis/≤2000 · import com probe REAL · export defaulta `<pasta>/galaxycut/` · escrita SÓ em galaxycut/ com needsConfirm |
| t55 — Skills v2 | A1·Arquiteto | O artefato `.galaxycut-skill` (markdown+frontmatter): tiers oficial/importada (importada NUNCA auto-ativa) · sandbox de conteúdo em lib pura com rótulos de injeção por linha · params no shape do registry com UI · semver com diálogo lado a lado · marketplace local zero-rede · SkillHubModal + `/skill` |
| t57 — Skills de roteiro | A3·Produto | 2 skills oficiais novas de roteiro (24→26), curadas no formato vivo |
| Extração turn-handlers | A3·Produto | ACC **1725→843 linhas (−51%)**: a família inteira de handlers de turno (8) extraída pro hook `useTurnHandlers` MOVER COMO ESTÁ — byte-check 235/235 na fatia, zero mudança de runtime, import do grant_pasta do t60 transplantado pelo líder com causa |

Registro honesto da casa: o pacote de PROJETO via tool ficou **v2** (a tool
grava texto do agente; o render/vídeo sai pelo fluxo de export, que já aponta
pra `galaxycut/` — a dor #1 morre no d7). A contagem de registry virou
**território compartilhado**: quem mexer, re-mede o header e as agulhas irmãs
(lição do cruzamento tripartido da rodada 14).

## §2 — A Pasta do Agente (a dor #1 do dono morre aqui)

No chat, `/pasta` abre o **diálogo nativo** e o dono aponta a pasta do banco
(poses/gameplay/takes). A concessão é um **gesto do dono** — o renderer nunca
manda caminho, a ponte externa nunca fica sabendo (as 4 `pasta_*` são
INTERNAL-ONLY por decreto de `PONTE_FORBIDDEN_TOOLS`). Daí em diante:

- o agente **VÊ os nomes dos arquivos** — o NOME é o contrato que a skill
  Dynamic Shorts v1.2 já fala (`poses/...`, `gameplay/...`, `take-...`);
- listagem de mídia até 4 níveis/2000 entradas, ordem determinística, lote
  ≤50 por chamada; **não-mídia é invisível** (contagem no card, nome nunca);
- import com **probe REAL** (`probeMediaFile`): duração e dimensões medidas —
  o `kind:'video'` hardcoded e o `folder_path` declarado-e-ignorado da tool
  velha morreram (a tool velha segue intacta por não-regressão, d6);
- **escrita só em `<pasta>/galaxycut/[sub]`** com whitelist de mídia+texto
  (zero executável), gravação atômica `.gctmp`, e sobrescrever JAMAIS é
  silencioso: `needsConfirm` com sugestão de nome novo;
- **export defaulta `<pasta>/galaxycut/`** (criando-a com fallback honesto) —
  pegar de lá, alterar, re-importar: o ciclo que o dono pediu;
- concessão em memória por sessão (re-concede com 1 clique), revogável no
  PastaCard do composer, seção de contexto sempre-presente no turno (sem
  concessão, byte a byte o prompt de hoje — não-regressão provada).

A régua vive em `pastaGuard.ts` (lib pura, 262l — allowlist com guarda de
separador que mata o ataque de prefixo falso) e a enforçação no main usa
`path.relative` canônico: a prova (136 asserções) mostra que os DOIS matam
os mesmos ataques.

## §3 — Copiloto v3: o texto vira alavanca (t59+t56)

**B-roll por palavra-chave**: "b-roll de cerejeira" → `findKeywordOccurrences`
acha CADA ocorrência na transcrição (words do word-sync OU `text.words` das
legendas) e o b-roll entra NO TEMPO DE CADA PALAVRA — 1 download vira N
clipes. Keyword que não casa → honest-fail que ENSINA (gerar word-sync ou
legendas primeiro), distinguindo os 2 casos.

**Edição pela transcrição**: a aba Transcrição (⌘8) renderiza a transcrição
como TEXTO CLICÁVEL — clique na palavra seleciona o clipe de legenda
correspondente (painel de propriedades abre) e o playback pula pro momento
exato da fala. Sem legendas, CTA honesto "Transcrever com o agente" pela
ponte (mesmo chat, mesmo plano, mesmo revert). O substrato: o word-sync que
era efêmero no turno agora **PERSISTE no clipe** (KaraokeWord relativo).

**QA visual antes do export**: `timeline_audit_visual` roda os 8 checks
(a1 texto cortado · a2 fora do canvas · a3 sobreposição temporal · a4
contraste WCAG onde determinável · a5 cena vazia · a6 vídeo mudado sob
narração · a7 dessincronia word-sync · a8 clipping) com determinismo byte a
byte e tetos rotulados; o PCM-tier **escuta** o trecho acusado (mesma fonte
de PCM do ducking) com teto 12 mídias/60s. Severidade por faixa no a6:
faixa 0 mudada = ERRO (o caso de campo); b-roll silencioso em faixa >0 =
AVISO com nota — o falso-positivo em TODO Dynamic Short correto morre.

## §4 — Os bugs 3 e 4 do dogfood, curados na raiz (t61)

**Bug 3 (transcrição congela a ponte)**: a causa raiz era uma promessa órfã
do worker do Whisper sem teto — o poller da ponte ficava preso esperando pra
sempre. Agora: transcrição supervisionada com **teto de 120s** que mata o
worker pendurado e devolve erro honesto; escuta por job; pre-flight de
cache; `dispatchPolicy` pura que responde o ping **na hora** mesmo com
trabalho pesado em voo (a meta chega com o turno rodando; teto de 150s do
turno; loop com catch); guards de processo no main (JSONL) pra o app seguir
vivo mesmo quando um filho morre.

**Bug 4 (normalize cego)**: a régua `=== video` nunca contava clipe de
biblioteca como voz (clipes nascem sem mediaKind). Agora a FONTE decide —
`isVoiceCarrierClip`: arquivo registrado + kind real de mídia, a MESMA fonte
de PCM que o ducking lê. O `clip_1 vídeo.mp4` do dono finalmente conta como
voz; imagem nunca; `music_*`/`sfx_*` poupados; voz-over de áudio sem kind
conta (bônus da mesma régua).

## §5 — Gates de release (a conferir no build)

- G8: bump 1.5.8 commitado na árvore (changelog + desktop/package.json +
  public/version.json) — `sync-version --check` verde no build:desktop
- Suíte **37/37** + tsc 0 na árvore do corte (7 provas novas, **696
  asserções**: verify-t55 111 · verify-t56 110 · verify-t57 84 · verify-t59
  79 · verify-t60 136 · verify-t61 75 · verify-acc 101)
- Needles no binário extraído (asar), medidas no AppImage REAL: `pastaGuard`
  (14) · `pasta:grant` (3) · `/pasta` (17) · `pasta_` (61) · `probeMediaFile`
  (11) · `galaxycut/` (34) · `audit_visual` (20) · `qaVisualAudit` (5) ·
  `findKeywordOccurrences` (4) · `KaraokeWord` (1) · `Transcrição` (88) ·
  `isVoiceCarrierClip` (5) · `JSONL` (26) · `perfTrace` (11) · `120000` (13) ·
  `skl.` (230) · `"version": "1.5.8"` (3). Errata honesta da medição: nomes
  de SÍMBOLO (`TranscriptionPanel`, `SkillHubModal`, `useTurnHandlers`,
  `dispatchPolicy`) são minificados pelo webpack de produção e dão 0 no asar —
  a agulha certa é a STRING que sobrevive (label de rail, chave de i18n, nome
  de tool/canal IPC, constante de teto); cada feature das rodadas 13+14 tem
  ao menos uma needle viva na lista acima.

## §6 — Como atualizar e o E2E de campo

Fechar o app → aceitar a oferta da **1.5.8** no boot (ou menu → Verificar
atualizações) → instala ao sair → reabrir. O pareamento ativo sobrevive.

Com o binário novo na mão, o roteiro de campo que a casa pede ao dono
(10 min quando puder): religar o app e parear — o líder roda o **E2E dos
bugs 3/4** (enfileirar uma transcrição e provar que a ponte responde durante
o processamento; conferir o normalize contando a voz do clipe de vídeo) e o
dono já testa **a pasta do agente com o banco de poses de verdade**
(`/pasta` → apontar a pasta → pedir um short com as poses → conferir o
export caindo em `<pasta>/galaxycut/`). A tool `timeline_audit_visual` fica
no caminho de 1 clique antes de todo export. O **J12** (teste-assinatura da
Fase 1) segue pendente do binário público anterior — este corte o carrega.
