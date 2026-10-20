# Spec — ModelCenter (t35)

**GalaxyCut-AI · Fase 1 · frente de produto (A3)**
Data: 21/10 · Base: `agZ/fase-1 @fc9f41f` · Branch: `ag3/t35-modelcenter` · Tipo: spec curta
**antes do código** (item 4 da diretriz do líder, 20/10: "SPEC CURTA em docs/ ANTES do código").
Fonte do escopo: input do Luke (4 perguntas de produto, NOTA do líder 20/10) + diretriz t35 +
emenda P16 da spec t30 (registrada lá, executada aqui).
Entrega: spec (C1) → commits lineares (C2-C3) → FEITO com prova contada. Líder revisa e mergeia.

---

## 0. O que é e por quê

O Luke usou o ModelHub e sentiu na pele o que o líder mediu: o usuário troca de modelo principal e
quer que **todas as funções sigam o mesmo cérebro** — hoje são 5 sub-agentes configuráveis um a um,
um botão de cada vez; e o usuário **sem API key** (o público da ponte, t30) entra no hub "Central de
IA" e não vê a Ponte em lugar nenhum do seletor — a descoberta mora num banner de texto que aponta
pra fora. O ModelCenter fecha os dois: **o hub vira o endereço único de escolha de cérebro** —
"usar este modelo em todas as funções" com 1 clique (e o inverso), e a Ponte como provider de
primeira classe ao lado de openai/anthropic/gemini/deepseek/ollama/custom.

A régua da casa segue inteira: nenhum setting silencioso, nenhum estado inventado, nenhuma conta
inflada. A ponte não vira roteador por função (não-meta da diretriz) — ela é o cérebro ÚNICO do
Diretor; funções dedicadas continuam precisando de um provedor real.

---

## 1. Requisitos (medidos na base fc9f41f)

| ID | Requisito | Fonte |
|----|-----------|-------|
| MC1 | Botão "usar este modelo em todas as funções" + inverso "todos herdam", com confirmação visual do que mudou | diretriz t35 item 1 |
| MC2 | "Ponte (IA externa)" como entrada do seletor do Diretor; escolhida: campos de API key somem, pareamento da t30 (gerar bloco, copiar, luz verde, desemparelhar revoga) | diretriz t35 item 2 |
| MC3 | Runtime interno DESLIGA com Diretor=Ponte — zero gasto de API local enquanto o cérebro externo dirige; estado persiste no settings real (zero setting inerte) | diretriz t35 item 2 |
| MC4 | EMENDA P16 à spec t30: F0 muda de endereço — a ponte vive DENTRO do ModelHub como provider; banner da Home vira ATALHO que abre o hub já na opção Ponte | diretriz t35 item 3 |
| MC5 | EX2 honestidade de estado — decisão ABAIXO (§4), registrada com motivo | diretriz t35 EX2 |
| MC6 | EX1 irmãs + EX3 zero i18n novo | diretriz t35 EX1/EX3 |

**Não-metas (herdadas da diretriz, sem nova palavra):** roteamento por-função na ponte (o cérebro
externo é a IA que o usuário escolheu — funções dedicadas seguem exigindo provedor real) · novos
providers · billing · mudar o painel completo da Ponte (PontePanelModal segue o cockpit do
operador: modos P10, pausa P14, auditoria P9 — o hub embute o card COMPACTO, a máquina é uma só:
o ponteStore).

---

## 2. MC1 — Usar em todas as funções / Todos herdam

**Semântica (a literal da diretriz):**
- **"Usar este modelo em todas as funções"**: aplica `provider+modelo` do Diretor em TODOS os
  sub-agentes habilitados (enabled=true) de uma vez. Funções que já herdavam continuam herdando —
  efeito final idêntico (todas usam o modelo do Diretor), mecanismo preservado (não ligo o toggle
  dedicado de quem estava herdando: herdar é o estado mais saudável e o inverso do botão).
- **"Todos herdam"** (o inverso): TODOS os sub-agentes voltam a enabled=false (herdam o Diretor).

**Confirmação visual (nenhum setting silencioso):** após o clique, o hub mostra um cartão de
confirmação **por função** — `antes → depois` (ex.: "Sound Design: gpt-4o-mini (OpenAI) →
deepseek-chat (DeepSeek)", "Visão & Enquadramento: herda o Diretor → deepseek-chat (DeepSeek)").
O cartão lista as 5 funções com o desfecho de cada uma (mudou ou já estava) e só some por dismiss
explícito — sobrevive ao clique em Salvar para o usuário ver o que fez. As mudanças são
**rascunho até Salvar** (comportamento existente do hub).

**Caso honesto — Diretor = Ponte:** o botão "usar em todas" fica **desabilitado com o motivo na
cara** (title + linha no cartão): a ponte não é roteável por função (não-meta). "Todos herdam"
segue ativo — e a confirmação avisa quando herdar significa herdar a Ponte ("funções delegadas
recusam honestamente até o Diretor ter um provedor real").

---

## 3. MC2/MC3 — Ponte como provider + runtime interno desligado

**Seletor do Diretor** ganha a entrada `Ponte (IA externa)` (depois dos nativos, antes dos
personalizados). Escolhida:
1. **Campos de API key somem** (a chave da ponte é o pareamento, não um secret de provedor).
2. **`modelName` fica vazio** — o modelo é a IA que o usuário já tem no chat web dele; o app não
   inventa id de modelo que não gerencia (a recusa do gargalo acontece ANTES de checar modelo).
3. **Card de pareamento da t30 no lugar**: sem pareamento → campo de URL do relay + "Conectar e
   gerar o bloco" (gerar de novo revoga o anterior na hora — P1); pareado → bloco colável
   read-only + "Copiar bloco" + "Desemparelhar" (2 cliques, sem timer — molde confirmRevert/P11)
   + luz verde por lastSeen janela 15s (P3) + "Abrir painel completo" (o cockpit P10/P14/P09).
   Estado 100% do `ponteStore` (máquina única; o card não tem estado próprio além do rascunho
   da URL). Crédito MicaelSanPedro (MIT) permanece visível no hub (P15 — adaptação rt6).
4. **Runtime interno DESLIGA no gargalo único**: `chatWithTools` com `provider==='ponte'` devolve
   recusa honesta **antes** de resolver endpoint e **antes** da instrumentação do t20 — chamada
   que não houve não entra na conta (mesmo molde do config-error "Nenhum modelo configurado",
   comentário §4 da spec t16 v2). Uma porta só: cobre Diretor, sub-agentes herdeiros, plan mode
   (propose interno) e chatSimple — sem espalhar if por callers.
5. **Faixa honesta no copiloto**: com Diretor=Ponte, o AgentCommandCenter declara na cara:
   "Cérebro ativo: Ponte (IA externa) — runtime interno desligado. Comandos chegam colando o
   bloco no chat da sua IA; turnos externos continuam neste mesmo chat." (o usuário não digita num
   chat morto sem saber por quê).
6. **Thinking honesto**: com Diretor=Ponte, o tab de níveis não inventa grid — declara que não há
   parâmetro nativo de thinking num cérebro externo (o nível vive na IA-web do usuário).
7. **Persistência real (zero setting inerte)**: `mainDirector.provider='ponte'` grava no master
   config (`galaxycut_agent_master_config`) — lido pelo runtime a cada turno (getConfig re-lê) e
   pela faixa do copiloto. Trocar de provedor volta o cérebro interno na hora (a ponte em
   paralelo segue viva: escolher outro provider NÃO mata pareamento — são estados independentes;
   o painel completo segue o cockpit da t30).

**Corolário registrado:** sub-agentes com modelo DEDICADO seguem vivos com Diretor=Ponte (o
`subagent_delegate_task` externo usa essa superfície — rt5 do FEITO t30); a falha honesta só
atinge quem herda o Diretor-Ponte. É o comportamento da não-meta, não um buraco.

---

## 4. EX2 — a decisão registrada e o porquê

**Decisão: salvar COMO INTENÇÃO com aviso honesto — não bloquear o save.**

Com Diretor=Ponte e sem pareamento ativo (ou sem luz verde), o hub mostra o estado "desconectado"
da ponte E salva a escolha se o usuário persistir — com o aviso na cara: salvar a Ponte como
cérebro do Diretor com a ponte desconectada significa **runtime interno desligado + nada dirigindo**
até a luz verde. **Por quê (o motivo pedido pela diretriz):**
1. Pareamento (`galaxycut_ponte_pairing`, ponteStore) e master-config são **estados independentes**
   por construção da t30 — bloquear o save criaria split-brain (usuário pareia no card, fecha sem
   salvar, e o Diretor "volta" sozinho ao provedor anterior; ou o contrário). Intenção salva +
   aviso honesto mantém os dois estados coerentes e reversíveis.
2. O dano potencial é ZERO por construção: com Ponte escolhida e desconectada, nada gasta API
   local (o gargalo recusa) e nada executa (não há cérebro) — não existe estado perigoso a
   prevenir, só um estado vazio a DECLARAR. A casa avisa, não tranca (molde P13/P12).
3. O fluxo F0→F1 exige persistir a intenção ANTES da luz verde: o usuário escolhe a Ponte no
   seletor, gera o bloco, cola no chat da IA-web, e a luz acede DEPOIS — a escolha precisa
   sobreviver a esse intervalo, senão o F0 morre no "não posso salvar".

A linha "desconectado" + o aviso ficam no card (antes do save) e na faixa do copiloto (depois).

---

## 5. Zona compartilhada — coords disjuntas

- **Master config** (`galaxycut_agent_master_config`): eu escrevo SÓ `mainDirector.provider/modelName`
  e `delegatedSubAgents[].enabled/provider/modelName` (MC1). Os campos do t33 (`exportSettings`,
  `autoExport`, `agentMode`) e o t21 (`thinkingLevel` morto/pref por provider:model) ficam
  intocados — a grelha de modos do A2 nem renderiza no ModelHub.
- **ModelHubModal**: tab "Uso & Custo" (t20) intacta; ThinkingLevelSelector só ganha o gate honesto
  do provider ponte. **PontePanelModal**: zero mudança (o card do hub o REUSA por montagem, o
  mesmo ponteStore alimenta ambos — UI que aponta, máquina que não duplica).
- **llmClient**: o guard entra ANTES da instrumentação (o gargalo t20 não conta o que não houve).
- **launcher** (`ProjectLauncherHub`): o botão "Modo Ponte" (t30/P0) muda de alvo — abre o
  ModelHub já na opção Ponte (P16); o PontePanelModal local sai do launcher (a máquina no hub).
  **TopNav "Ponte"** segue abrindo o painel completo (cockpit do operador, não é banner).

---

## 6. Prova — `scripts/verify-modelcenter.mjs` (contada como sempre)

- **A · tipos/labels**: 'ponte' na união AIProvider · PONTE_PROVIDER_LABEL existe · PROVIDER_LABELS
  NÃO ganha ponte (seletores de sub-agente seguem limpos — não-meta por construção).
- **B · gargalo**: guard do chatWithTools ANTES de resolveEndpoint/recordCall (recusa honesta
  contada em zero) · friendlyLlmError com o caso ponte (a mensagem direciona, não vira "Erro do
  provedor").
- **C · hub provider**: opção no seletor do Diretor · ausente nos seletores de sub-agente · campos
  de key condicionais · card com gerar/copiar/luz/unpair/painel completo · aviso EX2 · crédito
  MicaelSanPedro permanece (P15).
- **D · MC1**: handlers aplicar-todas/todos-herdam cobrindo os 5 papéis · confirmação por função
  com antes→depois · desabilitado honesto com Diretor=Ponte.
- **E · P16**: banner do hub clicável → tab Diretor + destaque ponte · prop focusPonte · launcher
  abre hub na opção Ponte (sem PontePanelModal no launcher) · emenda P16 presente na spec t30.
- **F · copiloto**: faixa condicional provider==='ponte' + strings honestas · thinking gate ponte.
- **G · disciplina**: zero i18n novo (EX3) · zero timers novos (liveness por subscribe) · zero
  mudança em exportSettings/autoExport/agentMode (disjunção t33) · spec antes do código (C1 docs-only).

Mais o ritual da casa: irmãs TODAS re-executadas na árvore da t35 (incluindo t33 47/47 — assinatura
de revisora na árvore onde a t33 mora) · `tsc --noEmit` · eslint sem novos nos meus tocados.

---

## 7. Cenários de aceitação

- **MC1-a** — trocar tudo: Diretor deepseek/deepseek-chat + 2 dedicados + 3 herdeiros → clicar
  "usar em todas" → cartão lista 5 desfechos → Salvar → reabrir hub: dedicados agora
  deepseek-chat. **Onde ver:** Sub-Agentes.
- **MC1-b** — todos herdam: clicar → 5 papéis enabled=false → cartão lista os 5 → confirmar.
- **MC1-c** — Diretor=Ponte: "usar em todas" desabilitado com motivo; "todos herdam" avisa.
- **MC2-a** — sem chave: seletor Diretor → "Ponte (IA externa)" → keys somem → gerar bloco →
  copiar → colar no chat da IA-web → luz verde lastSeen<15s.
- **MC2-b** — desemparelhar: 2 cliques → revoga na hora (P11) → card volta a "sem pareamento".
- **MC3-a** — runtime desligado: Diretor=Ponte → digitar no copiloto → recusa honesta que aponta
  pra ponte (não "Erro do provedor"); **Uso & Custo não ganha linha** (chamada que não houve).
- **MC3-b** — faixa honesta visível com Diretor=Ponte; some ao trocar de provedor.
- **MC5-a** — salvar desconectado: aviso EX2 no card e na faixa; nada executa até a luz verde.
- **MC4-a** — P16: banner do hub clica → seletor do Diretor com destaque na Ponte; launcher →
  hub aberto na opção Ponte.
