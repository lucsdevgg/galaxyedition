# Spec — Onda 2 shadcn: painéis + AgentCommandCenter (GalaxyCut-AI)

**Status: PRÉVIA (pré-cozinhada sob green light da rodada 7) — ANÁLISE, ZERO CÓDIGO.**
**Base medida: `bcaad1e` (agZ/fase-1).** Endereços de linha valem PARA ESTE commit;
ver §8 regra de re-ancoragem (a t47 anda os endereços dos 2 modais radix).

Autor: A3·Produto · Branch: `ag3/onda2-spec` (só este documento) · Código da onda 2
abre APÓS o v1.5.3, como combinado com o líder.

---

## §0 O que isto é (e o que não é)

- É o inventário medido + mapa do ACC + plano de commits por famílias — os 4
  entregáveis do green light (`@a3`, rodada 7).
- NÃO é código, NÃO é decisão fechada: os pontos d1-d6 (§5) ficam para a palavra do
  líder na abertura da onda. Este doc é o insumo pra essa diretriz.
- Herda o método do dossiê (`dossier-editor-classico.md`): cada número com endereço,
  cada região com tarefa-dona, cada proposta com o porquê — nada de "achismo".

## §1 O contabil medido na bcaad1e (números com endereço)

**Primitivas shadcn disponíveis em `src/components/ui/`: 24 arquivos.** Consumo REAL
no território vivo (`rg "components/ui/" src/ -g '!ui/**'`): **apenas `dialog` — 4
consumidores** (os 4 modais da onda 1: `ModelHubModal`, `PontePanelModal`,
`StyleDnaStudioModal`, `ExportHubModal`). As outras **23 primitivas estão DORMENTES**
desde v1.4.3 — pagas no lockfile (d2), esperando consumo. A onda 2 é isso: ligar a UI
viva ao que JÁ está na casa, com zero pacote novo.

**Padrões handmade contados no território vivo** (harness/ + agent/ inline):

| Padrão handmade | Onde | Contagem | Primitiva candidata |
|---|---|---|---|
| Tooltip nativo `title=` | ACC 6 · Workspace 4 · TopNav 3 · Worklog 4 · Timeline 6 · MediaLib 1 · Rail 1 · Terminal 1 · PlanCard 4 · Takeover 3 | **29** | `tooltip` |
| Dropdown com fora-clique manual (`menuOpen` + listener) | HarnessTopNav L53-64, L177-190 | 1 máquina | `dropdown-menu` |
| Botão `btn` com className manuscrito por sítio | todos os painéis | ~40 sítios | `button` |
| `<textarea>` crua com moldura desenhada à mão | ACC composer L1245-1283 | 1 | `textarea` |
| `<input>` cru (file + texto) | StyleDnaPanel L90 · MediaLibrary L70-102 (file oculto) | 2 sítios | `input` |
| Scroll com classe própria temática | ACC feed, Worklog, Terminal, MediaLib (`timeline-scroll`, globals.css L249-263) | 4 | `scroll-area` (ver d4) |

**O feed de scroll**: a `timeline-scroll` (globals.css L249-263) é temática, fina e
tokenizada (`--b2`) — NÃO é dívida. A `scroll-area` do radix seria um re-estilo sem
ganho de comportamento em feed de chat (ver decisão d4 — proposta default: MANTER a
classe própria; primitiva só onde há máquina de foco/teclado a matar).

**hex×token — a conta do C2 fechou:** `rg '#[0-9a-fA-F]{3,6}'` nos componentes vivos
(harness/agent/common/setup/ui) devolve **1 ocorrência**: `AgentHarnessWorkspace.tsx`
L264 `ctx.fillStyle = '#000'` — o EXENTO documentado da t45 (pintura do FILME, não
chrome; regra no `verify-ui-fase2.mjs` L68-82). O que resta de hex na casa e POR QUÊ
é legítimo: `globals.css` 151 ocorrências em 127 linhas (rg `-o` vs `-c` — DEFINIÇÃO
dos tokens, onde hex NASCE), `styleDna.ts`
15 + skills/registry 5 (DADO de paleta do filme em defaults de tool e docs de skill
— toolsRegistry L547/L727, editorSkills L110-111, animationSkills L68), `layout.tsx`
meta themeColor (browser chrome, exento d1), `components/editor/` 655 (editor
clássico — território do dossiê, palavra do Luke d3/d5, FORA da onda 2). **Conclusão: onda 2 NÃO é frente de tokens — o C2
pagou a dívida de chrome. Onda 2 é frente de PRIMITIVAS.**

## §2 Inventário dos painéis vivos @bcaad1e, por família

Família = território de commit (o plano §5 anda por aqui). Linhas: `wc -l`.

**FAMÍLIA A — MOLDURA (frame do workspace):**
- `AgentHarnessWorkspace.tsx` — **881l**. O shell: rail + chat|stage + banda
  timeline; roteamento das 7 vistas (L473-482 lê `WORKSPACE_VIEWS`); atalhos ⌘1..7;
  ponte com o editor (`harnessExportBridge`); o único hex vivo (exento fillStyle).
- `HarnessTopNav.tsx` — **267l**. Design limpo t43 `[arca/projeto · status · ⚙ ·
  Exportar]`; o ⚙ abre o ÚNICO dropdown manual da casa (L53-64 listener
  fora-clique + L190 render condicional); 3 status dots tokenizados t45.
- `WorkspaceRail.tsx` — **85l**. Feito na t45/C3; a11y já honesta (`aria-current`,
  `focus-visible`); tabela canônica `WORKSPACE_VIEWS` L26-34 (a rail, os atalhos e o
  roteamento leem DAQUI — mudança de ordem/vista toca 1 lugar).

**FAMÍLIA B — VISTAS DA RAIL (as 7):**
- `AgentCommandCenter.tsx` — **1749l** (ver mapa §3).
- `TimelineCodeView.tsx` — **597l**. A máquina interativa t46 (seleção/mover-snap/
  trim/faixa-clamp/delete/nudge/mini-prévia) + scrub t43. **must-not-change por
  comportamento**; onda 2 só pode trocar `title=`→Tooltip sem tocar na máquina.
- `RemotionCodeStudio.tsx` — **461l**. Estúdio de código Remotion (t13/t29
  território); `--stage-canvas` fixo (filme é escuro nos 2 temas).
- `SessionWorklogViewer.tsx` — **253l**. Memória (t12): worklogs reais + Restaurar;
  4 tooltips nativos.
- `StyleDnaPanel.tsx` — **220l**. View desde a t45/C3; 1 input cru (L90);
  conversa com `StyleDnaStudioModal` (63l, onda 1, radix Dialog).
- `MediaLibraryPanel.tsx` — **159l**. Biblioteca t36: file oculto + botões
  manuscritos; etiqueta criador+licença junto do clipe.
- `TerminalConsole.tsx` — **123l**. Janela de console sempre-escura, família fixa
  `--term-*` da t45 (NÃO segue tema — régua documentada).

**FAMÍLIA C — CARTÕES INLI­NES DO CHAT (dentro do fluxo do ACC):**
- `PlanCard.tsx` — **394l** (t24: máquina planning→proposed→executing).
- `TakeoverControls.tsx` — **95l** (t33: freio visível PARAR/REVERTER — órfã t22
  VIVE por decisão da casa; `--cog-surface` vidro de cognição).
- `ThinkingBox.tsx` — **83l** (t21: níveis de pensamento reais; `--cog-surface`).
- Sub-componentes INTERNOS do ACC (§3 mapa, região L1353-1749): `EmptyState`,
  `ThinkingCard`, `ToolCardView`, `SubagentCardView`, `ClarificationCard`,
  `SlashPalette`, `roleLabel`, `renderMarkdownLite`, `InlineMd`, `HELP_TEXT`.

**FAMÍLIA D — MODAIS: onda 1 FECHOU (radix Dialog). NÃO reabre na onda 2**, exceto
os endereços que a t47 anda (ver §8). `ModelHubModal` 1768l segue o maior arquivo
vivo, mas é TERRITÓRIO FECHADO da onda 1 + t47 (handlers de cópia) — a onda 2 não
toca, só re-testa as irmãs (`t46-hotfix` toca os hooks do ModelHub).

## §3 Mapa do AgentCommandCenter (1749l) por região — herdeiro do dossiê

Método do dossiê: endereço a endereço, cada região com dona (tarefa de origem) e
veredito de tratamento na onda 2 (⇒ primitiva / ⇒ extração / ⇒ preservar).

**CABEÇA — tipos e tabelas (L1-156):** imports L1-81 · `AgentCommandCenterProps`
L82-93 · `ActiveToolCard` L94-102 · `SubagentCard` L103-115 · `ChatTurn` L116-149 ·
`CATEGORY_LABELS` L150-156. Donas: t20/t23/t24. ⇒ preservar (contrato de dados).

**NÚCLEO — estado e runtime (L158-970):**
- refs do núcleo L172-270 (`turnMutatedRef`, `runtimeRef`, `inputRef`,
  `ponteBridgeRef`...). Donas: t18/t30. ⇒ extração candidata: hook
  `usePonteHost` (ver d1).
- runtime externo Ponte: `runExternalTurn` L277-340 · pareamento/host
  L341-421. Dona: t30 (modo ponte) + t40/t42 (relay da casa). ⇒ extração candidata
  `hooks/usePonteExternalTurn.ts` — o bloco mais isolável do arquivo.
- paleta slash L422-433 (`filterSlashCommands`). Dona: t38.
- helpers de turno L435-455 (`updateRunningTurn`). Dona: t23.
- `maybeAutoExport` L458-551 (93l). Dona: t31-B (Luke) + t33. ⇒ extração candidata
  `hooks/useAutoExport.ts`.
- `ensureRuntime` L552-664 (112l): constrói o AgentRuntime com gates t24, thinking
  t21, context builder t23. Donas: t18/t21/t23/t24. ⇒ extração candidata, MAS é
  o coração — só se mover COMO está (movimento mecânico, zero reescrita).
- fim de turno L665-682 (`finishTurn` + `historyFromTurns`).
- `runPrompt` L683-747 — a porta de entrada de tudo. ⇒ preservar no arquivo.
- handlers: slash L748-761 · clarificação L762-833 (t23) · plano aprova/rejeita/
  edita L834-913 (t24) · reverter turno/passo L914-970 (t25). ⇒ extração candidata
  em família `turn-handlers` (d1).

**JSX (L973-1346):**
- barra de modos Full Access/Supervisionado/Plano + HUD chip uso/custo L984-1031.
  Donas: t43 (grelha de modos) + t20/J10 (HUD honesto zero). ⇒ primitiva candidata:
  `toggle-group` (d3) — 3 botões manuscritos viram 1 máquina acessível.
- faixa honesta Ponte (Diretor=Ponte) L1033-1050. Dona: t35/MC3. ⇒ preservar
  (condicional render-fresh, zero estado duplicado — régua da spec t35).
- FEED de turnos L1050-1241: usuário L~1057-1075 · raciocínio (ThinkingCard)
  L~1072-1086 · sub-agentes · ferramentas (ToolCardView) · resposta final · erro ·
  reverter-turno t25/J6-J8 L~1120-1176 · narração da reversão L~1176-1187 ·
  pergunta pendente L~1187-1198 · PlanCard ancorado L~1198-1215 · plano órfão
  restaurado L~1215-1235. Donas: t23/t24/t25. ⇒ extração candidata: `TurnList`
  (d1) — o maior bloco JSX.
- COMPOSER L1242-1314: SlashPalette flutuante L1235-1242 · textarea L1245-1283
  (teclado slash: ↓↑/Tab/Enter/Esc L1250-1271) · rodapé com dicas + enviar/parar
  L1285-1313. Donas: t38/t43. ⇒ primitivas candidatas: `textarea` + `button`
  (enviar/parar já são acessíveis por `title`; Tooltip ganha de graça).
- `TakeoverControls` L1318-1344. Dona: t33. ⇒ preservar (órfã t22 vive, régua).

**SUB-COMPONENTES INTERNOS (L1353-1749):** `EmptyState` L1353-1403 (quick actions)
· `ThinkingCard` L1404-1483 (t21, `--cog-surface`) · `ToolCardView` L1484-1543
(categoria `CATEGORY_LABELS`) · `SubagentCardView` L1544-1581 (falha honesta) ·
`ClarificationCard` L1582-1636 (t23) · `SlashPalette` L1637-1685 (t38, navegação
por teclado já honesta) · `roleLabel` L1686-1698 · `renderMarkdownLite` L1699-1721 ·
`InlineMd` L1722-1735 · `HELP_TEXT` L1736-1749. ⇒ extração candidata: pasta
`harness/acc-cards/` (família C, d1) — movimentos mecânicos.

**Leitura de conjunto:** o ACC é o ÚNICO arquivo vivo >900l com 4 donas de
comportamento coabitando (t23/t24/t25/t30+t20/t35/t38/t43 nos cantos). A onda 2 não
precisa "arrumar" o que funciona — mas o mapa acima permite extrair POR FAMÍLIA sem
reescrita, se o líder quiser (d1), e cada extração é um commit verificável sozinho.

## §4 O que a onda 2 PROPÕE fazer (frentes) — e o que NÃO

**Não-metas (herda t45 §4 e soma):** revival do editor clássico (d3/d5 = Luke) ·
tocar em `ModelHubModal`/`PontePanelModal` (território t47 — só endereços de prova
re-ancorados) · re-estilizar a `timeline-scroll` (temática e boa — d4 default
MANTÉM) · redesign visual novo (a onda troca MOTORES de interação, não o desenho) ·
WCAG total (herda) · motion nova · render de efeitos na prévia (§1.1 v1.5.1) ·
i18n · qualquer dependência nova (d2 ABSOLUTO).

## §5 Plano de commits por famílias (proposta — a palavra final é do líder)

Ordem pensada pra cada commit ficar verde sozinho e o risco crescer devagar:

- **F1 — spec:** este documento + revisão do líder (d1-d6).
- **F2 — Família A, tooltips:** `tooltip` na moldura (TopNav ⚙ + status, Rail,
  Workspace) — 8 sítios. Menor risco, aquece a primitiva.
- **F3 — Família A, dropdown:** TopNav `menuOpen` manual L53-64/L190 →
  `dropdown-menu` (mata a ÚNICA máquina de fora-clique manual da casa; ganha foco
  preso, Esc, teclado).
- **F4 — Família C, cartões do chat:** Tooltip nos 7 sítios (PlanCard 4, Takeover
  3) + `button`/`badge` onde houver botão manuscrito.
- **F5 — Família B, painéis:** Tooltips restantes (Worklog 4, MediaLib 1, Terminal
  1) + `input` no StyleDnaPanel L90 + file oculto do MediaLibrary ganha label
  acessível. Timeline: SÓ tooltip (6 sítios) — máquina intocada.
- **F6 — ACC, composer + barra de modos:** `textarea` no composer, `button` nos
  enviar/parar, d3 (toggle-group?) decidido na F1. Teclado slash PRESERVADO
  byte a byte (verify casa os 5 atalhos).
- **F7 — ACC, extração por famílias (SE d1 aprovado):** 1 commit por movimento
  mecânico: `acc-cards/` (sub-componentes L1353-1749) → `hooks/usePonteExternalTurn`
  (L277-421) → `hooks/useAutoExport` (L458-551) → `TurnList` (feed L1050-1241).
  Cada commit: `git mv`-equivalente + imports + SUÍTE RE-RODADA (L10) — zero
  reescrita de lógica, needle-regex prova que o comportamento não mudou de casa.
- **F8 — prova:** `verify-onda2.mjs` (§6) + suíte irmãs + tsc + eslint baseline.

**F2-F6 podem ser re-ordenadas/re-cortadas pela diretriz; F7 é opcional por
design (d1) — a onda 2 tem valor entregue mesmo SEM extração (F2-F6+F8).**

## §6 Prova (molde da casa, régua L10)

- Contagens: `title=` vivos deve CAIR de 29 → 0 nos arquivos tocados (exceções
  documentadas viram needle); dropdown manual do TopNav morre (rg `menuOpen` = 0);
  `components/ui/` consumido por N arquivos ≥ contagem declarada; package.json
  byte-idêntico (d2).
- Needles por REGEX no comportamento (régua da diretriz t47, lição C5): teclado do
  slash (ArrowDown/ArrowUp/Tab/Enter/Escape na MESMA ordem), gates do t24, HUD
  honesto "0 chamadas", faixa Ponte render-fresh, freio t33 em todos os modos.
- Suíte: re-rodada NA ÁRVORE FINAL EMPURRADA, prova a prova, exit code conferido
  (L10 — suíte DECLARADA = suíte RE-RODADA); irmãs do território: t20, t24, t25,
  t35, t38, t43, t46-hotfix, t23, ponte-* (a onda 2 não pode regredir nenhuma).
- tsc --noEmit 0 · eslint 0 errors (baseline).

## §7 Riscos

1. **Tooltip muda timing/hover** vs `title=` nativo (delay do radix) — risco
   baixo, percebível; registrar no relato e no roteiro de aceitação.
2. **Toggle-group na barra de modos** muda markup — os gates t24 leem
   comportamento via regex, não linha; ainda assim F6 só entra com d3 explícito.
3. **Extração F7** é o maior risco (1.749l em movimento) — por isso opcional (d1),
   um commit por família, suíte re-rodada em cada.
4. **t47 pode cruzar F2-F6** (os 2 modais) — a onda 2 NÃO toca os modais; conflito
   esperado ZERO; mas o REBASE da onda 2 acontece APÓS a t47 entrar na fase-1.

## §8 Nota protraída pra minha futura eu (re-ancoragem — régua do líder)

- A t47 vai mexer em `ModelHubModal` e `PontePanelModal` (handlers de cópia,
  conteúdo interno) — **os endereços L(ções) da onda 1 andam de novo**. Este spec
  NÃO depende deles: os endereços acima são ACC/harness/painéis, não modais.
- MESMO ASSIM: ao abrir a branch da onda 2, **REBASA no HEAD da fase-1 da ocasião
  e RE-MEDE cada endereço desta tabela** antes de escrever needle de linha; needles
  de PROVA por regex de comportamento, nunca por número de linha.
- Se a base andou na família B (ex.: t48 áudio tocar painéis), re-inventariar §2
  antes de codar; o spec é vivo enquanto a base anda.

## §9 Decisões que a onda 2 pede ao líder (d1-d6 — defaults anotados)

- **d1 — extração do ACC (F7):** default PROPONHO SIM-por-famílias (4 commits
  mecânicos, suíte a cada um) — o mapa §3 existe pra isso; MAS a onda vale sem ele.
- **d2 — zero dependência nova:** FECHADO (herança t45), sem decisão.
- **d3 — barra de modos → toggle-group:** default MANTER botões (visual idêntico,
  ganho marginal; trocar só se o líder quiser a máquina radix).
- **d4 — scroll-area:** default MANTER `timeline-scroll` temática (§1); adotar
  primitiva apenas onde houver máquina de foco a matar (hoje: nenhuma).
- **d5 — editor clássico:** FORA (Luke, dossiê).
- **d6 — escopo de F2-F6:** cortar/re-ordenar famílias à vontade do líder.
