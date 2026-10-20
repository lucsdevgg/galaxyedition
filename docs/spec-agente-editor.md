# Spec t34 — Agente Editor Completo (efeitos, transições, legendas REAIS)

> **Intent (formato projects skill):**
> **done-when** — a IA aplica efeitos, transições/animações de entrada e presets de legenda
> através de tools que mutam o estado real da timeline; os campos escritos sobrevivem à
> ponte t32 e desenham no MESMO `drawFrame` que o export usa (`render.ts`); o catálogo que
> o LLM vê é DERIVADO VIVO dos catálogos do motor (zero cópia na mão); skills ensinam QUANDO
> usar; honest-fail triplo verificado por prova contada.
> **must-not-change** — `src/lib/editor/types.ts` (catálogos: read-only); comportamento das
> 11 tools mutantes existentes; gate t25 (MUTATING_TOOLS automático); formatação e contagem
> das provas irmãs (8 scripts seguem idênticas + a nova).
> **out-of-scope** — efeitos NOVOS no motor (só os 25 existentes — FASE 2 abaixo propõe, código
> só após lista aprovada); análise visual de frames (t28); Remotion TSX (já coberto); briefing
> (t33); `subtitle_highlight_keywords`/`subtitle_insert_retention_emojis` (seguem honest-fail —
> fora da diretriz); UI nova (nenhum componente).

## Diagnóstico medido (base 398909e)

- O motor tem **25 efeitos** (`EFFECT_CATALOG`, types.ts:248-281 — a diretriz citava 24; a
  máquina conta 25), **10 transições** (`TRANSITIONS`:63), **18 animações de entrada**
  (`ANIMATIONS_IN`:151) e **12 presets de legenda** (`CAPTION_PRESETS`:548) — e a IA não tinha
  tool para NENHUM. `subtitle_apply_preset` = honest-fail (toolExecutor:297-300); o enum do
  registry cita ids que NÃO existem (`amarelao`, `mrbeast`, `neon_glow`…).
- **A mentira estrutural latente**: a ponte t32 (`toEditorClip`, harnessExportBridge:101)
  constrói o Clip do editor com defaults neutros e NÃO carrega campos visuais — nem sequer o
  `zoomPct` do punch-in (morto na ponte desde a t32). Tool que escreve efeito sem o carry na
  ponte = teatro: o export desenha sem o efeito e ninguém sabe. A emenda da diretriz é
  explícita: "se a tool escrever no lugar errado a preview não desenha".
- Corrente fechada por leitura direta: `drawFrame` (render.ts:46) é o MESMO renderer do
  preview e do export (`exportEngine:509` importa `drawFrame`); ele lê `clip.effects`
  (`applyPostEffects`:248/260), `clip.transitionIn` (:100) e `clip.animation` (:910). Logo:
  tool → `TimelineClipLite` (campo aberto `[k:string]:any`, sobrevive ao cast do
  AgentHarnessWorkspace:334) → ponte → Clip real → desenha. O elo faltante é a ponte.

## Escopo fase 1 (3 commits)

**Commit 1 — lib pura + spec:**
- `src/lib/agent/visualTools.ts` (novo): funções puras sem React. `resolveEffect`/
  `applyClipEffect` (intensity 0..2 clamp, speed 0.1..3, start>=0, duration<=resto do clipe),
  `resolveTransition`/`applyTransition` (duration honesta: default 0.5s, clamp >0 e
  <=50% do clipe), `resolveAnimationIn`/`applyEntranceAnimation` (inDuration 0.1..3),
  `resolveCaptionPreset`/`buildCaptionTextProps` (`defaultTextProps` + preset.props +
  overrides), `applyCaptionPreset` (cria da lista `segments` OU restyla existentes da
  trilha T1 OU `none` remove — senão honest-fail com direção). Derivação 100% viva dos
  catálogos de `../editor/types` (read-only).

**Commit 2 — wiring real (executor + registry + ponte + planMode):**
- `toolExecutor`: 2 cases novos (`visual_apply_effect`, `timeline_apply_transition`) +
  `subtitle_apply_preset` sai do `subtitleNotImplemented` e vira real. `TimelineClipLite`
  ganha os campos visuais opcionais documentados (o campo aberto continua).
- `toolsRegistry`: 2 defs novas com enums DERIVADOS (`EFFECT_CATALOG.map(t=>t.type)`,
  `TRANSITIONS`, `ANIMATIONS_IN`, ids de `CAPTION_PRESETS`) — padrão `REAL_CODEC_ENUM` da
  t32; def de `subtitle_apply_preset` reescrita com enum real + `segments` opcional.
- `planMode.MUTATING_TOOLS` += as 3 tools (gate t25 automático, exige plano aprovado).
- `harnessExportBridge`: `HarnessClip` += campos visuais; `toEditorClip` carrega
  `effects`/`transitionIn`/`animation`/`text`/`isCaption` **e `zoomPct`→`scale`** (fix
  adjacente: punch-in deixa de morrer na ponte); clipes de legenda (sem `mediaUrl`, com
  `text`) atravessam como `kind:"text"` na trilha T1 — o motor não exige blob pra texto
  (`exportEngine:301` filtra só vídeo/imagem).

**Commit 3 — conhecimento + prova:**
- `editorSkills`: skill nova **grammar-de-efeitos** — QUANDO usar cada um (moderação 1-2
  por clipe, efeito serve à narrativa; shake=batida/impacto; glitch=energia/troca;
  dissolve=suave/emocional; fade=passagem de tempo; quando NÃO aplicar: limpo > barulho);
  mapeamento categoria→efeito pro sub-agente de roteiro; camada visual adaptada da skill
  design do Luke (modos DE-SLOP/STUDY traduzidos pra estética de vídeo; "desenhado, não
  gerado"; tropes proibidos versão edição; paleta/contraste conscientes) com **crédito
  visível** (régua P15): `design` de Lucas Gabriel, MIT, github.com/lucasgabrieldevgg/design.
- `systemPrompt`: 1 parágrafo citando as 3 tools com catálogo interpolado dos arrays vivos
  (agrupado por categoria).
- `scripts/verify-agente-editor.mjs`: C1 derivação (enum do registry === catálogo vivo,
  runtime, não regex) · C2 honest-fail triplo+ (clip inexistente lista ids; efeito fora do
  catálogo lista nomes; transição em clipe único explica junção; preset fora lista ids
  reais) · C3 corrente real (executor escreve → getClips reflete → ponte carrega → Clip
  real com effects/transitionIn/animation) · C4 legendas (segments → clipes T1 com props
  do preset → ponte → kind text → zoomPct vira scale) · C5 skills+prompt (skill no
  catálogo, prompt cita as 3 tools + strings derivadas). Whitelist .gitignore (molde t16).

## ADR-lites (desvios e decisões com veto)

1. **Uma tool só para transição e animação de entrada** (`timeline_apply_transition` com
   `kind: 'transition'|'entrance_animation'`) — sugestão literal da emenda; menos superfície
   no registry, o LLM escolhe pelo kind.
2. **Moderação é skill, não gate** — a tool avisa no summary quando o clipe passa de 2
   efeitos (advisory), nunca recusa; a regra "1-2 por clipe" vive na skill.
3. **Carry na ponte t32 é parte da t34** — sem ele a tool mentiria estruturalmente (emenda
   "nada de formato paralelo"); incluso o fix adjacente `zoomPct`→`scale` (mesma função,
   mesma natureza, 1 linha — se veto, cai sem quebrar nada).
4. **Legendas atravessam a ponte sem mídia** — `kind:"text"` não passa pelo filtro de blobs;
   o aviso "não entrou no export" passa a distinguir TSX de legenda.
5. **Contagem no comentário do registry** corrigida pela medida (46→49 defs: 47 + 2 novas).

## FASE 2 (proposta — código só após lista aprovada pelo líder + Luke)

Custo medido no padrão real do motor (cada efeito = 1 case no switch de `applyPostEffects`,
10-40 linhas de canvas 2D: `ctx.filter`/composite/gradient/drawImage; efeitos por pixel
exigem passe no offscreen canvas e são ~3× mais caros):

| Pedidos do Luke | Veredito | Custo |
| --- | --- | --- |
| chromatic aberration / RGB split | **JÁ EXISTE** = `chromatic` | 0 |
| shake 3D | **JÁ EXISTE** = `shake` com intensity 1.5+ (rotação+jitter) | 0 |
| zoom punch suave | **JÁ EXISTE** = punch-in + transição `zoom` + animação `zoomIn` | 0 |
| whip pan | case novo: translate + blur direcional (3 drawImage com alpha) | ~25 linhas |
| speed blur | case novo: drawImage múltiplo direcional (padrão do radialBlur) | ~20 linhas |
| spin | case novo: rotação contínua (transform + drawImage) | ~15 linhas |
| film burn | case novo: gradient quente + flash decay (composite screen) | ~25 linhas |
| light rays | case novo: feixes radiais (gradients + screen) | ~30 linhas |
| ripples | case novo: displacement por fatias (senoide vertical, molde do glitch) | ~40 linhas |
| ripples "verdadeiros" (per-pixel) | offscreen + getImageData por frame | ~100 linhas, risco perf 4K — NÃO recomendado v1.5 |

Sugestão de lista fase 2 (gosto calibrado pela skill design: efeito que serve à narrativa):
`whipPan`, `speedBlur`, `spin`, `filmBurn`, `lightRays`, `rippleSlices` — 6 cases, ~155
linhas no switch + 6 entradas nos catálogos + defs derivadas (já gratuitas). Transições
novas: nenhuma urgente (10 cobrem os 3 dials; whip pan entra melhor como efeito).

## Provas de entrega

verify-agente-editor.mjs (novo, contado) + re-execução das 8 irmãs na árvore com diff —
L3 da lição t32 aplicado em dobro: toco ponte (re-executo verify-harness-bridge) e planMode
(re-executo verify-plan-mode). `tsc --noEmit` exit 0. ESLint: baseline 9, zero novo nos
arquivos tocados. `rg` de óbitos: enum mentiroso (`amarelao|mrbeast|clean_box|minimal_white`)
só pode existir como asserção de morte na prova.
