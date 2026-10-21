# Spec — t45 UI Fase 2 (GalaxyCut-AI)

> Base: `agZ/fase-1 @0143a19` · Branch: `ag3/t45-ui-fase2` (rebaseada de ca81313 → 0143a19,
> fast-forward limpo, zero commits próprios antes de agora).
> Autor: A3·Produto · Confirmada pelo líder: "PLANO DE 5 COMMITS · GREEN LIGHT DE CÓDIGO"
> (green light na 9f5e870; base andou 9f5e870→4bbac99→609b48a→0143a19 com SÓ
> docs/changelog/build/PontePanelModal — zero conflito esperado, por construção).
> d1–d5 TODAS ACEITAS na palavra do líder. Presentes herdados da t46: timeline controlável
> (seleção/mover/trim/faixa/delete/nudge com clamp por categoria) + mini-prévia no canto da
> aba timeline. Régua do líder para esta frente: **os gates conferem COMPORTAMENTOS, não só layout.**

## §0 Correção honesta de diagnóstico (régua da casa: registrar, não esconder)

Na TAREFA (mmvheoyma3t45ta) eu escrevi: *"components/ui/ NÃO existe"* e *"dark-first:
default .dark honesto, toggle real no ⚙·Aparência persistido"*. **As duas frases estavam
DESATUALIZADAS em relação ao que o repo já carrega desde o v1.4.3 (commit abf4c3c)**:

1. `src/components/ui/` **EXISTE** — 24 peças shadcn (dialog/button/select/tabs/tooltip/…)
   nascidas no v1.4.3 e **consumidas SÓ pelo editor clássico morto** (+ `hooks/use-toast`,
   que por sua vez só alimenta as peças ui/toast+toaster órfãs no grafo vivo). Nenhuma peça
   de `ui/` é importada pela UI viva (harness/agent/setup/common). O C5 é então
   **MIGRAÇÃO da UI viva pra consumir o que existe**, não criação de camada nova.
2. `src/lib/theme.ts` **EXISTE** — dark é default desde sempre (`localStorage
   'galaxycut_theme'`, script inline no `<head>` do layout reaplicando `.dark`,
   `useLayoutEffect` pós-hidratação React 19 sem flash), com toggle REAL no `⚙·Aparência`
   (HarnessTopNav). O C2 entrega o que falta: **a varredura dos hex hardcoded → tokens**
   (o tema claro hoje QUEBRA em 21 arquivos da UI viva porque pintam hex de tema escuro
   em qualquer tema) + asserção de máquina de que a UI viva não regressa a hex cru.

A régua ACHADO 2 do A2 (grafo do www = o que é vivo) foi aplicada às DUAS correções:
o que existe mas só serve a morto é dívida de ORGANIZAÇÃO, não de inexistência.

## §1 Diagnóstico medido na 0143a19 (cada número com endereço)

- **Hex cru na UI viva: 153 ocorrências em 21 arquivos** (régua `rg '#[0-9a-fA-F]{3,8}\b'`
  sobre `src/components/{harness,agent,setup,common}` + `app/page.tsx`; o motor
  `globals.css` tem 139 hex LEGÍTIMOS — são as definições dos tokens). Líderes:
  `#4d6bfe` ×112 (accent único), terminal ×17, ModelHubModal ×17, TimelineCodeView ×13,
  PlanCard ×12, wizard ×18, TerminalConsole ×17.
- **Tokens do motor: par claro/escuro COMPLETO** (`:root` × `.dark` em globals.css):
  `--s0..s2 · --t1..t3 · --b1/b2 · --acc-soft/text/border · --ok/--warn/--err (+soft)
  · --gc-blue(-hover/soft/border) · --clip-*` (6 famílias de faixa, t43).
- **UI viva: 9.637 linhas em 24 arquivos** (ModelHubModal 1.756 · AgentCommandCenter 1.749 ·
  AgentHarnessWorkspace 924 · wizard 916 · TimelineCodeView 597 · ProjectLauncherHub 488 ·
  RemotionCodeStudio 461 · PontePanelModal 451 · PlanCard 394 · ExportHubModal 372 · …).
- **Editor clássico: 12.936 linhas em 30 arquivos** — único órgão VIVO do diretório é
  `UpdateDialog.tsx` (consumidores vivos: app/page.tsx:8, HarnessTopNav:6, ProjectLauncherHub:6).
  `StartupUpdateOverlay` JÁ mora em `common/` (d4 refina: só o UpdateDialog muda de casa).
- **Layout atual**: topnav [status·⚙·Exportar] + tabs centrais (Runner…Terminal);
  view 'harness' = grid 12 cols (chat 6 | stage 6 com 46% + inspector tabs embaixo);
  view 'timeline' = full + aside mini-prévia (t46). Views sempre montadas + `hidden`.

## §2 Frentes (commits lineares, cada um verde sozinho)

### F1 (C1) — Spec + Dossiê (ESTE documento)
Papel antes do código (ritual da casa). Dossiê: `docs/dossier-editor-classico.md` —
régua t31-B, SEM decisão (d3): a palavra sobre as 12.936 linhas é do Luke.

### F2 (C2) — Dark-first de verdade: varredura hex → tokens
- d1 confirmada pelo líder: dark é DEFAULT (JÁ É, desde v1.4.3 — fica registrado); a
  escolha explícita do usuário vence `prefers-color-scheme` (JÁ É — `getStoredTheme` só
  lê localStorage; o meta themeColor do layout segue como metadata de browser, EXENTO).
- **Mapa hex → token (auditável, o verify casa 1:1):**
  - `#4d6bfe` → `var(--gc-blue)` · `#3a56e8` → `var(--gc-blue-hover)` ·
    `#dbe7fe` → `var(--acc-soft)` · `#d5dae3` → `var(--b2)` (disabled).
  - Status dots (HarnessTopNav): `#b9c0cc`→`--t3` · `#d97706`→`--warn` ·
    `#16a34a`→`--ok` · `#e5484d`→`--err`.
  - Barras de faixa (TimelineCodeView TRACKS): `#4d6bfe`→`--gc-blue` ·
    `#8b5cf6`→`--clip-v2-border` · `#eab308`→`--clip-cap-border` ·
    `#10b981`→`--clip-a1-border` · `#ef4444`→`--clip-a2-border` (a barra da faixa
    casa com a família de tokens dos clipes da MESMA faixa — par claro/escuro já t43).
  - **Tokens fixos novos** (não seguem tema — cada um com o PORQUÊ aqui):
    - `--stage-canvas: #1c1d21` — palco de vídeo/canvas (AHW) e player do Remotion
      Studio (`#1e1f20`→idem, Δ imperceptível registrado). Filme é escuro nos dois temas.
    - `--term-bg/-head/-border/-text/-dim/-faint/-blue/-green` — TerminalConsole é uma
      JANELA de console: sempre escura (`#242526/#1e1f20/#333438/#d4d4d4/#9b9ea7/
      #5b5e66/#7ea0ff/#6fd59a`).
    - `--cog-surface: rgb(7 7 10 / 0.95)` — vidro de cognição (ThinkingBox `#07070a`,
      TakeoverControls `#09090d`; Δ registrado, alpha embutida no token).
    - `--brand-bg/purple/cyan` (`#050507/#A855F7/#06B6D4`) — identidade da marca (SVG
      do BrandLogoAI), fixa como um PNG seria.
  - **Exentos (documentados, o verify os ignora por REGRA, não por folga):**
    `ctx.fillStyle = '#000'` em AgentHarnessWorkspace:268 (pintura do FILME no canvas
    2D, não chrome); `themeColor` meta do layout.tsx (browser chrome metadata).
- Done-when: `rg '#[0-9a-fA-F]{3,8}'` em `src/components/{harness,agent,setup,common}`
  + `app/page.tsx` devolve **ZERO** (globals.css/`ui/`/`editor/` fora da régua) e o tema
  claro deixa de quebrar onde hex escuro pintava em tema claro.

### F3 (C3) — Rail esquerda de ferramentas
- `WorkspaceRail` (novo, harness/): strip vertical `w-12`, ícones lucide SEM emoji
  (régua t43), 7 vistas na ordem da casa: Runner(Bot) · Mídia(Clapperboard) ·
  Timeline(Layers) · Remotion(Code2) · Style DNA(Dna) · Memória(FileText) ·
  Terminal(Terminal). Estado ativo: `--acc-soft` + `--acc-text` + indicador vertical
  `--gc-blue` na borda esquerda. `title` + `aria-label` + `aria-current="page"` +
  focus-visible honesto. Atalhos **⌘/Ctrl+1..7 ficam WIRED de verdade** (hoje são só
  rótulo no topnav — teclado honesto), e o rótulo do atalho mora no tooltip da rail.
- A rail **paga o próprio espaço**: o chat mantém a MESMA base de largura que tinha
  (50% do workspace); quem absorve o custo é o STAGE (que o C4 devolve em ALTURA).
  O feed devolvido pela t43 continua devolvido.
- O cluster central de tabs do topnav MORRE (era o seletor de vistas) — o topnav fica
  no design limpo da t43: [marca/projeto · status · ⚙ · Exportar]. Nenhum duplo seletor.
- `style_dna` deixa de ser caso especial de prop (`setRightInspectorTab`+harness) e
  vira VIEW de verdade (mesma máquina das outras 6) — simplificação SUPERSEDE o
  mecanismo duplo, comportamento final idêntico: clicar Style DNA abre o painel.

### F4 (C4) — Timeline full-width embaixo (padrão CapCut/DaVinci)
- View 'harness' vira pilha vertical: `[chat | stage]` em `flex-1` (stage agora coluna
  INTEIRA — herda os ~54% que eram do inspector) + **banda de timeline full-width no
  rodapé** (`h-[264px]`, borda superior, resize NÃO — altura fixa honesta).
- A banda recebe a MESMA `TimelineCodeView` com os MESMOS handlers
  (`onUpdateClip/onAddClip/onDeleteClip/onSeek/isPlaying/onTogglePlay`) — os
  comportamentos t46 (beginClipDrag + allowedTracks + teclado + snap 50ms) vivem DENTRO
  do componente e são preservados POR CONSTRUÇÃO (herda, não reescreve).
- Scrub de agulha livre t43 + pxPerSec ao vivo: INTOCADOS por esta frente.
- Os inspector-tabs do quadrante inferior-direito MORREM (eram duplicação das views
  full: Timeline/Remotion/StyleDNA/Memória/Terminal já existiam como views; a única
  exclusiva — Timeline — vira a banda permanente). Uma máquina só, zero duplicação.
- Mini-prévia da t46 (aside da view timeline) segue como está — o <video> principal
  continua montado no stage escondido (`views sempre montadas + hidden`, régua do líder;
  `drawImage` funciona com `display:none`).
- Done-when: a banda existe full-width com TODOS os comportamentos t46 provados por
  asserção (o verify casa os handlers DENTRO do componente e a banda no layout).

### F5 (C5) — shadcn na UI viva, onda 1: modais
- `components/ui/` EXISTE (v1.4.3) mas só serve o morto. Onda 1 desta frente:
  **os modais vivos migram para `ui/dialog`**: StyleDnaStudioModal (48l) →
  ExportHubModal (372l) → PontePanelModal (451l) → ModelHubModal (1.756l, o maior,
  por último dentro do commit). Portal/overlay/escape/foco que eram feitos à mão
  passam a ser do radix Dialog (instalado desde v1.4.3 — d2: ZERO pacote novo,
  package.json/lockfile INTOCIDOS).
- Tudo que é conteúdo/props/estados fica IGUAL — migração de CAMADA de overlay, não de
  conteúdo. Visual dentro do DialogContent preserva as classes atuais (tokens t45).
- Painéis (StyleDnaPanel, MediaLibraryPanel…) e AgentCommandCenter ficam PARA ONDAS
  SEGUINTAS (a t45 declara as ondas; cada onda futura é commit próprio, provado).
- Done-when: os 4 modais vivos montam via `ui/dialog`; `rg "fixed inset-0"` nos
  modais vivos = 0; tsc/eslint verdes; irmãs t35/t30/t43/t46 re-executadas verdes.

## §3 Must-not-change (regua de comportamentos — a palavra do líder)
1. Scrub de agulha livre + pxPerSec ao vivo (t43) — herdados, não reescritos.
2. Toda a interatividade t46: seleção, mover com snap 50ms, trim, troca de faixa com
   clamp por categoria, delete (Del/Backspace), nudge (setas; Shift=1s), mini-prévia
   com `drawPreviewLayers` (a MESMA pilha do overlay do stage — reuso, não duplicação).
3. Views sempre montadas + `hidden` (estado de chat/views não se perde ao trocar aba).
4. `package.json` / lockfile — ZERO dependência nova (d2).
5. Tema: chave localStorage `galaxycut_theme`, default escuro, escolha do usuário vence
   (d1) — máquina intocada, só a dívida de hex é paga.
6. Editor clássico: nenhuma linha morre ou muda de casa nesta frente (d5) — EXCETO o
   UpdateDialog→common/ SE o líder aprovar a proposta d4 (é organização de vivos, não
   óbito; commit separado, reversível, aguardando palavra).
7. `localStorage`/settings das provas irmãs; chaves de settings; IPC do desktop.

## §4 Não-metas
Render de efeitos de vídeo na PREVIEW do stage (é motor/render.ts; emenda honesta §1.1
do v1.5.1 segue verdadeira até lá) · revival do editor clássico (decisão do Luke via
dossiê — d3/d5) · i18n (pt fixo) · motion/animática nova · mobile/Android · redesign do
wizard de primeira execução · accesibilidade total WCAG (a onda herda o radix e ganha
foco/escape de graça; auditoria completa é frente própria).

## §5 Prova (re-executável, contada — molde da casa)
`scripts/verify-ui-fase2.mjs` (whitelist do `.gitignore` ANTES do git add — lição L5,
que me mordeu no C3b da t35):
- **A. hex=0**: `rg` sobre a UI viva devolve zero hex (exentos por REGRA documentada:
  fillStyle do canvas; meta themeColor; `ui/`; `editor/`; globals.css).
- **B. tokens com par**: todo token `var(--x)` citado pela UI viva existe em `:root` E
  em `.dark` — exceto a família FIXA documentada (§2/F2), que deve existir em `:root`.
- **C. rail**: WorkspaceRail existe com os 7 itens, aria-current, atalhos ⌘1..7 wired
  no keydown do workspace; topnav SEM o cluster central de tabs.
- **D. banda full-width**: harness view contém a TimelineCodeView na banda inferior
  full-width COM os handlers t46 intactos (beginClipDrag/allowedTracks/onKey existem
  DENTRO do componente — asserção de fonte, não de pixels).
- **E. shadcn onda 1**: os 4 modais vivos importam `@/components/ui/dialog`; zero
  `fixed inset-0` handmade nos quatro.
- **F. disciplina**: L1 asserts explícitos; L4 exitCode=1 com resumo no finally (nunca
  exit(1) seco); contagem impressa no final.
- **Irmãs re-executadas na MINHA árvore** (toco AHW/ACC/ModelHub/globals/Ponte/Plan):
  t20 140 · t35 56 · t30 (92+42+92+54) · t43-experiência 41 · t46-hotfix 51 ·
  t43-motion 34 · harness-bridge 46 · local-models 71 — TODAS verdes no FEITO.
- `tsc --noEmit` exit 0 · `eslint` nos tocados (baseline preservada) ·
  `next build` opcional na hora do binário (v1.6 embala a frente).

## §6 Cenários de aceitação (a ponta VISUAL é do humano — molde t32-C4)
Roteiro §2 das release notes do binário que embalar a frente (v1.6 — versão confirmada
pelo líder na hora do FEITO): abrir o app ESCURO de verdade; trocar pra claro no ⚙ e
NADA quebrar (terminal/console seguem escuros por design — dito na nota); rail esquerda
com 7 ferramentas + atalhos ⌘1..7; banda de timeline embaixo da largura TODA com
mover/trim/faixa/delete/nudge funcionando; mini-prévia na aba Timeline; modais abrindo
com escape/foco de radix.

## §7 Registro de riscos
- **R1**: `bg-[var(--x)]/95` (alpha tailwind sobre var) — mitigado: alpha embutida no
  token (`--cog-surface` com rgb()/0.95), sem depender de color-mix do tailwind 4.
- **R2**: ModelHubModal é 1.756 linhas — se a onda 1 estourar o commit, o ModelHub sai
  para commit próprio DENTRO da t45 (registrado no FEITO, sem silêncio).
- **R3**: t46 chegou 3 dias antes — a base 0143a19 contém o hotfix mergeado; os gates
  t46 re-executam na minha árvore para provar que o C4 não regrediu os handlers.
- **R4**: aceitação visual é humana (Luke, dogfood) — nada aqui substitui o roteiro §2.
