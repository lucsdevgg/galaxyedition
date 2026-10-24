# Spec — Onda 2 shadcn: painéis + AgentCommandCenter (GalaxyCut-AI)

**Status: RE-ANCORADA NA ABERTURA — GO da rodada 10 (d1-d6 resolvidas pelo líder).**
**Base medida: `e74fecb` (agZ/fase-1 = v1.5.5 público).** Endereços de linha valem
PARA ESTE commit. Medida original: `bcaad1e`; o que andou desde lá está registrado
abaixo (regra §8 cumprida: RE-MEDIR por REGEX antes do 1º commit de código).

Autor: A3·Produto · Branch do código: `ag3/onda2-ui` (este commit = PASSO 0:
spec re-ancorada + erratas; código anda por F2-F8 do §5). Zero dependência nova (d2).

---

## §0 O que isto é (e o que não é)

- Inventário medido + mapa do ACC + plano de commits por famílias — agora com a
  diretriz do líder destravada (rodada 10): **código aberto**, ordem do §5.
- Herda o método do dossiê (`dossier-editor-classico.md`): cada número com
  endereço, cada região com tarefa-dona, cada proposta com o porquê.
- Erratas da medição original incorporadas AQUI (método da casa — correção honesta):
  (a) tabela `title=` §1: 29 era soma errada das próprias linhas — o certo é
  **33** no escopo famílias A+B+C (58 no território vivo inteiro);
  (b) hex do editor clássico: **656**, não 655 (rg E git grep, dois padrões).

## §1 O contabil medido na e74fecb (números com endereço)

**Primitivas shadcn disponíveis em `src/components/ui/`: 24 arquivos.** Consumo REAL
no território vivo (harness/ + agent/ + common/ + setup/; conferido de novo na
e74fecb — t47/t50/t51 não ligaram NENHUMA): **apenas `dialog` — 4 consumidores**
(`ModelHubModal`, `PontePanelModal`, `StyleDnaStudioModal`, `ExportHubModal`, os 4
modais da onda 1). As outras **23 primitivas estão DORMENTES** desde v1.4.3 —
pagas no lockfile (d2), esperando consumo. A onda 2 é isso: ligar a UI viva ao
que JÁ está na casa, com zero pacote novo.

**Padrões handmade contados no território vivo** (escopo famílias A+B+C):

| Padrão handmade | Onde (endereço e74fecb) | Contagem | Primitiva candidata |
|---|---|---|---|
| Tooltip nativo `title=` | TopNav 3 (L115·L137·L181) · Rail 1 (L66) · Workspace 4 (L672·L686·L694·L776) · ACC 6 (L996·L1025·L1127·L1155·L1297·L1307) · Worklog 4 (L124·L153·L200·L221) · Timeline 6 (L357·L373·L419·L505·L519·L524) · ClipProperties 6 (L56·L141·L159·L236·L244·L340) · MediaLib 1 (L137) · Terminal 1 (L75) · PlanCard 4 (L262·L323·L332·L342) · Takeover 3 (morre com o arquivo — ver §9) | **39** (33 da contagem original + 6 do ClipProperties t51) | `tooltip` |
| Dropdown com fora-clique manual (`menuOpen` + listener) | HarnessTopNav L53-64 (listener fora-clique) + L177/L190 (render) — endereços IDÊNTICOS à bcaad1e | 1 máquina | `dropdown-menu` |
| Botão `btn` com className manuscrito por sítio | todos os painéis | ~40 sítios | `button` |
| `<textarea>` crua com moldura desenhada à mão | ACC composer L1244-1282 (teclado slash L1249-1271) | 1 | `textarea` |
| `<input>` cru | StyleDnaPanel L90-93 (texto) · MediaLibrary L81-85 (file oculto `className="hidden"`) | 2 sítios | `input` + label acessível no file |
| Scroll com classe própria temática | ACC feed, Worklog, Terminal, MediaLib (`timeline-scroll`, globals.css L249-263 — IDÊNTICO à bcaad1e) | 4 | nenhum (d4: MANTER) |

**hex×token — a conta do C2 segue fechada na e74fecb:** `globals.css` **151
ocorrências em 127 linhas** (definição de tokens, onde hex NASCE — idêntico à
bcaad1e) · `styleDna.ts` 15 · `components/editor/` **656** (errata: 655 na
medição original; território do dossiê, d5 FORA da onda 2) · skills/registry:
**11 ocorrências em 6 linhas** (toolsRegistry L165·L600·L780 + editorSkills
L110-111 + animationSkills L68 — a t51 registrou as tools novas com a `#FFE600`;
na bcaad1e eram 10 em 5 linhas) · `layout.tsx` meta themeColor (browser chrome,
exento d1) · **hex vivo de chrome no território vivo: 0** — o único é o EXENTO
documentado da t45: `AgentHarnessWorkspace.tsx` **L275** (era L264 na bcaad1e;
o arquivo andou 881→894) `ctx.fillStyle = '#000'` — pintura do FILME, não chrome.
**Conclusão: onda 2 NÃO é frente de tokens — é frente de PRIMITIVAS.**

## §2 Inventário dos painéis vivos @e74fecb, por família

Família = território de commit (o plano §5 anda por aqui). Linhas: `wc -l`.
Endereços que ANDARAM da bcaad1e marcados com Δ.

**FAMÍLIA A — MOLDURA (frame do workspace):**
- `AgentHarnessWorkspace.tsx` — **894l** (Δ 881). O shell: rail + chat|stage +
  banda timeline; roteamento das 7 vistas (tabela `WORKSPACE_VIEWS`); atalhos
  ⌘1..7; ponte com o editor (`harnessExportBridge`); o único hex vivo (exento
  fillStyle L275). t51: import `ClipPropertiesPanel` L9 · render L791.
- `HarnessTopNav.tsx` — **267l** (idêntico). O ⚙ abre o ÚNICO dropdown manual da
  casa (L53-64 listener fora-clique + L190 render condicional); 3 status dots
  tokenizados t45; 3 title= (L115·L137·L181).
- `WorkspaceRail.tsx` — **85l** (idêntico). t45/C3; a11y honesta (`aria-current`,
  `focus-visible`); tabela canônica `WORKSPACE_VIEWS` L26-34; 1 title= (L66).

**FAMÍLIA B — VISTAS DA RAIL (as 7 + telinha):**
- `AgentCommandCenter.tsx` — **1725l** (Δ 1749; ver mapa §3).
- `TimelineCodeView.tsx` — **612l** (Δ 597). A máquina interativa t46 + scrub
  t43 + Δ t51 (tools de timeline; máquina tocada POR PEDIDO DE CAMPO).
  **must-not-change por comportamento** — onda 2 SÓ troca `title=`→Tooltip,
  zero toques na máquina. 6 title= (L357·L373·L419·L505·L519·L524).
- `ClipPropertiesPanel.tsx` — **481l** (NOVO, t51: telinha própria do clipe).
  Membro novo das famílias B por palavra do líder (rodada 10): herda os padrões
  da onda 2 quando F5 tocar — tooltips/botões no mesmo molde, **ZERO mudança de
  comportamento da telinha**. 6 title= (L56·L141·L159·L236·L244·L340); ZERO
  primitivas ui/ consumidas (tudo manuscrito); wired no Workspace (import L9,
  render L791).
- `RemotionCodeStudio.tsx` — **461l** (idêntico). Estúdio de código Remotion
  (t13/t29); `--stage-canvas` fixo (filme escuro nos 2 temas). Zero title=.
- `SessionWorklogViewer.tsx` — **253l** (idêntico). Memória (t12); 4 title=
  (L124·L153·L200·L221).
- `StyleDnaPanel.tsx` — **220l** (idêntico). 1 input cru de texto (L90-93);
  conversa com `StyleDnaStudioModal` (63l, onda 1, radix Dialog).
- `MediaLibraryPanel.tsx` — **159l** (idêntico). Biblioteca t36: file oculto
  L81-85 + botões manuscritos; 1 title= (L137).
- `TerminalConsole.tsx` — **123l** (idêntico). Janela sempre-escura, família
  fixa `--term-*` (NÃO segue tema); 1 title= (L75).

**FAMÍLIA C — CARTÕES INLINES DO CHAT (dentro do fluxo do ACC):**
- `PlanCard.tsx` — **394l** (idêntico). t24: máquina planning→proposed→executing;
  4 title= (L262·L323·L332·L342).
- `TakeoverControls.tsx` — **95l** (idêntico ao arquivo). **ÓRFÃ desde a t51**
  (o ACC removeu o USO — comentário `[t51]` na L1317 do ACC; o arquivo ficou).
  **DESTINO DECRETADO pelo líder (rodada 10): EXCLUIR em commit próprio na
  família C.** Fundamento: pedido de campo literal do Luke. Needles do commit:
  freio PARAR/REVERTER do t25 NO FEED segue vivo (o freio mora no feed, não no
  Takeover) + `rg TakeoverControls` = 0 na árvore final.
- `ThinkingBox.tsx` — **83l** (idêntico). t21: níveis de pensamento reais.
- Sub-componentes INTERNOS do ACC (§3 mapa, região L1329-1725): `EmptyState`,
  `ThinkingCard`, `ToolCardView`, `SubagentCardView`, `ClarificationCard`,
  `SlashPalette`, `roleLabel`, `renderMarkdownLite`, `InlineMd`, `HELP_TEXT`.

**FAMÍLIA D — MODAIS: onda 1 FECHOU (radix Dialog). NÃO reabre na onda 2.**
`ModelHubModal` **1818l** (Δ 1768; t47+t50 — handlers de cópia + cerimônia
newPairingTokens→registerPairingAtRelay→activate) e `PontePanelModal` **435l**
(Δ 462; t47) são território FECHADO — a onda 2 não toca, só as provas irmãs
re-rodam (t47 36/36, t46 53, ui-fase2 50).

## §3 Mapa do AgentCommandCenter (1725l @ e74fecb) por região

Método do dossiê: endereço a endereço, dona por tarefa, veredito de tratamento.
Δ da bcaad1e: −1 linha em todo o núcleo (import do TakeoverControls saiu da
cabeça) e −24 no final (uso do Takeover removido pela t51 com comentário L1317).

**CABEÇA — tipos e tabelas (L1-156):** imports L1-78 · `AgentCommandCenterProps`
L82-93 · `ActiveToolCard` L94-102 · `SubagentCard` L103-115 · `ChatTurn` L116-149 ·
`CATEGORY_LABELS` L149-156. Donas: t20/t23/t24. ⇒ preservar (contrato de dados).

**NÚCLEO — estado e runtime (L158-970):** refs L172-270 (t18/t30) ⇒ extração
candidata `usePonteHost` (d1) · `runExternalTurn` L276-340 + pareamento/host
L341-421 (t30/t40/t42) ⇒ `hooks/usePonteExternalTurn.ts` · paleta slash L422-433
(t38) · helpers de turno L434-456 (t23) · `maybeAutoExport` L457-550 (t31-B/t33)
⇒ `hooks/useAutoExport.ts` · `ensureRuntime` L551-663 (t18/t21/t23/t24) ⇒
extração candidata, MAS é o coração — movimento MECÂNICO só · fim de turno L664-681
· `runPrompt` L682-746 — a porta de entrada de tudo ⇒ preservar no arquivo ·
handlers: slash L748-761 · clarificação L762-833 (t23) · plano aprova/rejeita/
edita L834-913 (t24) · reverter turno/passo L914-970 (t25) ⇒ família
`turn-handlers` (d1).

**JSX (L972-1314):**
- barra de sessão t43: grelha de modos Full Access/Supervisionado/Plano (config
  L986, botões com `title={m.hint}` L996) + HUD chip uso/custo t20 (título
  L1025) L982-1031. Donas: t43 + t20/J10. d3 RESOLVIDO: MANTER botões
  manuscritos — só Tooltip no lugar do title=.
- faixa honesta Ponte (Diretor=Ponte) L1032-1050. Dona: t35/MC3. ⇒ preservar
  (condicional render-fresh, zero estado duplicado).
- FEED de turnos L1050-1230: usuário · raciocínio (ThinkingCard) · sub-agentes ·
  ferramentas (ToolCardView) · resposta final · erro · reverter-turno t25/J6-J8
  (title= L1127 `turn.revertError` · L1155 botão reverter) · narração da reversão
  · pergunta pendente · PlanCard ancorado · plano órfão restaurado. Donas:
  t23/t24/t25. ⇒ extração candidata: `TurnList` (d1) — o maior bloco JSX.
- COMPOSER L1232-1314: SlashPalette flutuante L1234-1243 · textarea L1244-1282
  (teclado slash: ↓↑/Tab/Enter/Esc L1249-1271) · rodapé com dicas + enviar/parar
  L1285-1313 (title= L1297 "Parar execução" · L1307 "Executar"). Donas: t38/t43.
  ⇒ primitivas: `textarea` + `button`; Tooltip de graça; teclado PRESERVADO.
- L1317: comentário `[t51] TakeoverControls REMOVIDO` — o uso morreu; o arquivo
  sai na família C.

**SUB-COMPONENTES INTERNOS (L1329-1725):** `EmptyState` L1329 · `ThinkingCard`
L1380 · `ToolCardView` L1460 · `SubagentCardView` L1520 · `ClarificationCard`
L1558 · `SlashPalette` L1613 (navegação por teclado honesta) · `roleLabel` L1662 ·
`InlineMd` L1698 · `HELP_TEXT` L1712-1725. ⇒ extração candidata: pasta
`harness/acc-cards/` (família C, d1) — movimentos mecânicos.

**Leitura de conjunto:** o ACC segue o ÚNICO arquivo vivo >900l com várias donas
de comportamento coabitando. A onda 2 não "arruma" o que funciona — extrai POR
FAMÍLIA sem reescrita (d1 aprovado), cada commit verificável sozinho.

## §4 O que a onda 2 FAZ (destravado) — e o que NÃO

**Não-metas (herda t45 §4 e soma):** revival do editor clássico (d5 = Luke) ·
tocar em `ModelHubModal`/`PontePanelModal` (território t47/t50) · re-estilizar a
`timeline-scroll` (d4: MANTER) · redesign visual novo (a onda troca MOTORES de
interação, não o desenho) · WCAG total (herda) · motion nova · i18n · qualquer
dependência nova (d2 ABSOLUTO) · **comportamento da máquina t46 do
TimelineCodeView** (SÓ tooltip) · **comportamento da telinha t51
ClipPropertiesPanel** (SÓ troca de motores de interação, ZERO mudança de
comportamento).

## §5 Plano de commits por famílias (DIRETRIZ rodada 10 — ordem destravada)

- **F1 (este commit) — spec re-ancorada:** endereços RE-MEDIDOS por REGEX na
  e74fecb + 2 erratas + ClipPropertiesPanel família B + decretos d1-d6.
- **F2 — Família A, tooltips:** `tooltip` na moldura — TopNav 3 + Rail 1 +
  Workspace 4 = **8 sítios**. Menor risco, aquece a primitiva.
- **F3 — Família A, dropdown:** TopNav `menuOpen` manual L53-64/L177/L190 →
  `dropdown-menu` (mata a ÚNICA máquina de fora-clique manual da casa; ganha
  foco preso, Esc, teclado). Needle: `rg menuOpen` = 0 na árvore final.
- **F4 — Família C, cartões do chat:** (a) commit próprio EXCLUINDO o arquivo
  `TakeoverControls.tsx` (órfã desde a t51; needles: freio PARAR/REVERTER t25
  NO FEED vivo + `rg TakeoverControls` = 0) · (b) Tooltip no PlanCard nos 4
  sítios (L262·L323·L332·L342).
- **F5 — Família B, painéis:** Tooltips Worklog 4 · MediaLib 1 · Terminal 1 ·
  Timeline 6 (máquina intocada) · ClipProperties 6 (mesmo molde, zero
  comportamento) + `input` no StyleDnaPanel L90-93 + label acessível no file
  oculto do MediaLibrary L81-85.
- **F6 — ACC, composer + barra:** `textarea` no composer · `button` nos
  enviar/parar · Tooltip nos 6 title= do ACC (barra L996/L1025 · feed
  L1127/L1155 · composer L1297/L1307) · barra de modos MANTÉM botões manuscritos
  (d3). Teclado slash PRESERVADO byte a byte (verify casa os 5 atalhos na
  MESMA ordem: ↓↑/Tab/Enter/Esc).
- **F7 — ACC, extração por famílias (d1 APROVADO, POR ÚLTIMO — só com F2-F6
  verdes):** 1 commit por movimento MECÂNICO, MOVER COMO ESTÁ, zero reescrita:
  `acc-cards/` (L1329-1725) → `hooks/usePonteExternalTurn` (L276-421) →
  `hooks/useAutoExport` (L457-550) → `TurnList` (feed L1050-1230). Suíte
  re-rodada em CADA commit (L10) + needle-regex provando que o comportamento
  não mudou de casa.
- **F8 — prova:** `verify-onda2.mjs` (§6) + suíte irmãs + tsc + eslint baseline.

## §6 Prova (molde da casa, régua L10)

- Contagens na árvore final: `title=` = 0 nos arquivos tocados (36 sítios
  F2+F4+F5+F6; Takeover 3 morrem com o arquivo) · `rg menuOpen` = 0 ·
  `rg TakeoverControls` = 0 · `components/ui/` consumido por ≥7 arquivos
  (4 modais + Tooltip em 9 painéis + dropdown/textarea/button/input no molde) ·
  `package.json` byte-idêntico (d2) · hex chrome = 0 (exento fillStyle L275
  documentado).
- Needles por REGEX no comportamento: teclado do slash (ArrowDown/ArrowUp/Tab/
  Enter/Escape na MESMA ordem) · gates do t24 · HUD honesto "0 chamadas" ·
  faixa Ponte render-fresh · freio t25 NO FEED em todos os modos · render dos
  cards do feed inalterado de casa.
- Suíte: TODAS as 24 re-rodadas NA ÁRVORE EMPURRADA, exit code conferido (L10).
  Irmãs do território: t20, t23, t24, t25, t35, t38, t43, t46, t47, ui-fase2.
- tsc --noEmit 0 · eslint 0 errors (baseline preservada).
- Nota de ambiente: `verify-t47` E4 precisa do fork ponte-local @5146ac2 —
  `PONTE_FORK_ROOT` apontando pro clone certo (registro da sessão).

## §7 Riscos

1. **Tooltip muda timing/hover** vs `title=` nativo (radix com delayDuration=0
   embutido na primitiva — aparece instantâneo; o nativo tinha delay do SO).
   Percebível, sem impacto funcional — registrado no relato e no roteiro.
2. **Dropdown-menu no TopNav** muda markup — a máquina manual (listener
   fora-clique) morre; teclado/foco ganham motor radix. Ajustar classes para
   manter o visual tokenizado t45 (família fixa, sem hex).
3. **Extração F7** é o maior risco (1725l em movimento) — por isso POR ÚLTIMO,
   um commit por família, suíte re-rodada em cada, zero reescrita.
4. **t51 pode andar de novo** (sessões de campo do Luke): se a fase-1 andar
   antes de F2 abrir, re-re-meço os endereços AFETADOS por REGEX na nova base
   antes do commit — os needles de prova são de COMPORTAMENTO, nunca de linha.

## §8 Re-ancoragem — EXECUTADA (nota protraída, agora cumprida)

- CUMPRIDO NA ABERTURA: base re-ancorada bcaad1e→e74fecb, todos os endereços
  deste documento RE-MEDIDOS por REGEX na e74fecb antes do 1º commit de código.
  Δ registrados: ACC −24 (t51) · Workspace +13 (t51) · Timeline +15 (t51) ·
  ModelHub +50 (t47+t50) · PontePanel −27 (t47) · toolsRegistry +1 hex (t51).
- A régua segue: SE a base andar de novo durante a onda 2, re-medir por REGEX
  no HEAD da ocasião antes de cada commit; needle de prova = comportamento.

## §9 Decisões d1-d6 — RESOLVIDAS pelo líder (rodada 10)

- **d1 — extração do ACC (F7): APROVADO, SIM-por-famílias.** F7 POR ÚLTIMO,
  depois de F2-F6 verdes. 4 commits mecânicos na ordem: acc-cards/ →
  usePonteExternalTurn → useAutoExport → TurnList. MOVER COMO ESTÁ; ensureRuntime
  é coração: movimento mecânico só.
- **d2 — zero dependência nova:** FECHADO (herança t45). Sem palavra nova.
- **d3 — barra de modos:** MANTER botões manuscritos (ganho marginal não
  justifica markup novo em território t24).
- **d4 — scroll-area:** MANTER a `timeline-scroll` temática (§1).
- **d5 — editor clássico:** FORA (palavra do Luke no dossiê, inalterada).
- **d6 — escopo/ordem:** ORDEM DA SPEC — F2 tooltips moldura → F3 dropdown
  TopNav → F4 cartões (Takeover exclui + PlanCard) → F5 painéis → F6
  composer+barra → F7 extração POR ÚLTIMO → F8 prova.
- **DECRETOS EXTRA:** TakeoverControls ÓRFÃ: EXCLUIR (commit próprio família C;
  needles §5-F4a). ClipPropertiesPanel (481l, t51): membro das famílias B, herda
  os padrões no F5 com ZERO mudança de comportamento.
