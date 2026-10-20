# Spec — Modo Ponte (t30)

**GalaxyCut-AI · Fase 1 · frente de produto (A3)**
Data: 18/10 · Base: `agZ/fase-1 @269f728` · Branch: `ag3/t30` · Tipo: spec (docs-only, zero código)
Fonte estudada direto da origem: [github.com/MicaelSanPedro/ponte-local](https://github.com/MicaelSanPedro/ponte-local) — MIT © 2026 MicaelSanPedro (leitura integral: README, SKILL.md, `agente/agent.js` 1.410 linhas, relay completo, `operador/ponte.py`; anatomia em `docs/research/t30-ponte-local-anatomia.md`).
Status: **spec pronta; implementação espera o t24** (disciplina de fase — palavra do líder).

---

## 0. O que é e por quê

O Modo Ponte é a resposta à barreira de entrada mais alta do produto: **o usuário que não tem
(não quer ter, não confia em ter) uma API key de LLM não ganha Diretor nenhum** — e a promessa
central da Fase 1 é "total suporte a IA". Com a ponte, o app Electron do usuário se **pareia com
qualquer IA de chat da web** (Claude, ChatGPT, Gemini, Manus…) e essa IA externa opera o editor
pela **mesma superfície de edição** que o cérebro interno usa:

> **Dois cérebros possíveis, UMA superfície de edição — nunca dois runtimes.**
> Cérebro interno: LLM via API key do usuário (BYOK, `agentRuntime`).
> Cérebro externo: IA de chat da web, via relay, comandando o MESMO `toolExecutor`.

A formulação é do líder (decisão 18/10) e é o invariante arquitetural desta spec: tudo que a
ponte fizer passa pelo `toolExecutor` (as 47 tools do registry, a superfície unificada pela t22 + t24).
Nada de caminho paralelo, nada de executor de mentira, nada de segunda máquina de estados — quem
fez a t22 sabe exatamente o que isso evita.

**A promessa de produto, numa frase:** *o usuário sem API key abre o app, cola um bloco no chat
da IA que ele já usa, e em cinco minutos tem um Diretor editando o projeto dele de verdade — com
plano visível, gates e reversão, tudo igual ao modo interno.*

### Por que o ponte-local é o molde certo

O repo do Micael resolve o problema difícil da conexão com elegância measure-zero: um **agente de
um arquivo só, Node puro, zero dependências, só com requests de SAÍDA** — funciona atrás de NAT e
firewall doméstico, sem porta aberta, sem VPN, sem SSH. O relay é Next.js (a casa já hospeda
relay/sala no Vercel). O modelo de segurança é em camadas com **escalada física** — a IA não
consegue ligar o que só o usuário digita no terminal dele. E a recusa de ação fora da lista fixa
("Ação desconhecida — fora da lista fixa permitida") é o padrão de honestidade que a casa já
adota (família t12/t13/D9).

O que NÃO vem do original: as 21 ações de ARQUIVO (list/read/write/move/delete/organize) e o
`run_command`. **O protocolo da nossa ponte não tem uma única ação de arquivo ou comando de
sistema.** A superfície é o editor — não o PC do usuário. (Detalhado no §3.)

---

## 1. A jornada de pareamento (5 fases, o usuário nunca digita token)

Inspiração direta no ritual do ponte-local (SKILL.md, Fases 1–3), adaptado: o "servidor" já existe
(relay da casa no Vercel), então o pareamento inteiro é **gerar um bloco e colar no chat**.

### Mapa da jornada

```
F0 DESCOBRIR   → F1 GERAR      → F2 COLAR            → F3 VALIDAR        → F4 DIRIGIR
sem API key?   app mostra o    usuário cola o bloco   IA faz ponte_ping,  turnos externos
"Modo Ponte"   bloco pronto    no chat da IA-web      app acende luz      como qualquer turno
na config      (URL+token+     (nada de digitar       verde "conectado"   (plano, gates,
               skill)           token à mão)                               reversão)
```

**F0 — Descobrir.** Home/Config mostra o Modo Ponte como caminho de primeira classe ao lado do
BYOK: *"Não tem API key? Conecte a IA que você já usa."* Zero constrangimento — não é modo
inferior, é modo de entrada. (Cenário P0.)

> **EMENDA P16 (t35, 21/10 — diretriz do líder: "F0 muda de endereço").** A descoberta da ponte
> deixa de ser banner na Home/Config e passa a viver **DENTRO do ModelHub como provider de
> primeira classe**: a entrada "Ponte (IA externa)" no seletor do Diretor é o novo endereço do
> F0 — escolhida, os campos de API key somem e o pareamento desta spec (gerar bloco, copiar,
> luz verde, desemparelhar revoga) nasce no lugar (detalhe na `docs/spec-modelcenter.md`, t35).
> O banner na Home continua existindo como **ATALHO que abre o ModelHub já na opção Ponte** —
> não duplica a máquina (o ponteStore é único), aponta. O cenário P0 segue válido no novo
> endereço: mesma primeira classe, mesmo tom de entrada, zero "modo limitado".

**F1 — Gerar.** O app gera: (a) um **token de pareamento** (o token de operador, revogável); (b) o
**bloco pronto para colar** — URL do relay + token embutido + instrução para a IA ler a skill
hospedada no relay. O usuário não digita nada, não abre página, não preenche placeholder — o
padrão "você embute, ele cola" do ponte-local, trasladado pro nosso app. (Cenário P1.)

O bloco gerado (exemplo do formato):

```
Opere meu editor GalaxyCut-AI:
1. Leia a skill: https://<relay-da-casa>/skill/galaxycut.md
2. Relay: https://<relay-da-casa>  ·  Token: <TOKEN_DE_PAREAMENTO>
3. Comece com ponte_ping e depois ponte_get_context — o app mostra a luz verde.
```

**F2 — Colar.** O usuário cola no chat da IA-web dele. A skill hospedada no relay (o equivalente
do `SKILL.md` do Micael — o app a serve, como o relay original serve o `agent.js` em
`/api/ponte/download`) ensina a IA: o protocolo curl (`POST /api/ponte/cmd` +
`GET /api/ponte/results?since=N`), a lista de ações, as regras de ouro (plano primeiro ·
destrutivo = confirmado · **nunca afirme ação que não executou** — a gramática de honestidade da
casa virou regra da skill). (Cenário P2.)

**F3 — Validar.** A IA manda `ponte_ping`; o app acende a luz verde com lastSeen real
(janela de 15 s, como o original). Sem luz: a skill manda a IA checar status e dizer o que vê —
falha honesta na ponta externa também. (Cenário P3.)

**F4 — Dirigir.** A IA lê o projeto (`ponte_get_context` = o builder do t23, ver §2), conversa com
o usuário sobre o que fazer, e emite comandos que viram **turnos externos** no app — com os mesmos
cards de passo, gates e reversão do modo interno. (Cenários P4–P8.)

---

## 2. Arquitetura adaptada

### Papéis (o original e o nosso)

| Papel | ponte-local (original) | GalaxyCut-AI (adaptado) |
|---|---|---|
| **Agente** (quem polla) | `agent.js` standalone no terminal do PC | **módulo ponte no Electron main** (mesmo runtime Node; esqueleto = t28-c do A1) |
| **Relay** | Next.js hospedado pelo próprio operador | relay **da casa no Vercel** (default) · self-host documentado (§6) |
| **Operador** (quem comanda) | IA + `ponte.py` na VM | **qualquer IA de chat da web**, via curl nativo dela (skill) |
| **Ações** | 21 ações de ARQUIVO + `run_command` | **46 tools de edição** + 3 meta-ações `ponte_*` (§3) |

```
┌─────────────────────────┐  poll 1,5 s (SAÍDA só)  ┌──────────────────┐  curl (skill)  ┌─────────────┐
│  APP DO USUÁRIO         │ ───────────────────────► │  relay da casa   │ ◄───────────── │  IA-WEB     │
│  Electron               │ ◄─────────────────────── │  Next.js/Vercel  │ ─────────────► │  (chat do   │
│  main: poller da ponte  │   POST /result           │  /api/ponte/*    │  resultados    │   usuário)  │
│  renderer:              │                          │  fila+lease+seq  │                └─────────────┘
│   toolExecutor (47) ─◄──┼─ IPC 'ponte:command'     └──────────────────┘
│   agentRuntime (BYOK)   │        (padrão t19 net:fetch — main↔renderer via canal)
└─────────────────────────┘
```

Fluxo de um comando externo: IA-web `POST /cmd` → relay enfileira `{id, action, args}` → app
(main) polla, recebe, repassa ao renderer por IPC `ponte:command` → renderer executa via
**toolExecutor** (a MESMA superfície; gates inclusos) → resultado volta por IPC ao main → main
`POST /result` → IA-web lê `GET /results?since`. O poller no main segue o loop do original:
`sleep(pollMs)` · erro → reconexão em 5 s · `SIGINT` limpo → vira shutdown do app com fila
drenada. **O padrão IPC main↔renderer é o do t19 (`net:fetch`) e o alvo do spike t28-a
(useChat×IPC) — a ponte nasce colada na família de padrões que a casa já validou.**

### O que o app ganha de graça do modelo original

| Mecanismo (original) | Efeito no nosso |
|---|---|
| Poll só de SAÍDA (1,5 s default, `pollMs` negociável pelo relay) | funciona atrás de NAT/firewall; sem porta aberta no PC do usuário |
| Fila com **claim/lease 120 s** (entrega exclusiva; órfão expira sozinho) | comando perdido/não respondido é reentregue ou expira — sem fantasma |
| **Cursor + `fresh=true`** no primeiro poll (sem cursor) | app religou **não executa** comando velho de sessão passada (§5) |
| **Seq persistida em disco** (`.ponte-seq`) | ids nunca voltam atrás nem com relay reiniciado |
| Corpo 12 MB · resposta 150 k chars · comando 4 k chars · fila ≤ 100 · resultados ≤ 400 | limites herdados como defaults (§4) |
| Tokens separados agente/operador + canal test isolado | base do nosso modelo de pareamento (§7) |

### A leitura do projeto: `ponte_get_context` = t23

O cérebro externo não enxerga nada por padrão — exatamente como o interno não enxergava antes do
t23. A meta-ação `ponte_get_context` devolve **o output do `buildProjectContext()`** (timeline
tabular, mídia, worklog, playhead, orçamento): mesma fonte, mesmo frescor (getters ref-frescos),
mesma honestidade (vazio declarado em texto, truncamento rotulado). **Um só dono do estado do
projeto** — o builder. A IA externa pede contexto quando precisa, como o prompt interno o recebe
por turno. (O custo de pedir contexto explícito é o preço de ser ponte; a skill ensina a pedir
antes de planejar.)

---

## 3. O modelo de segurança (PODE / NÃO PODE, em camadas)

A proposta do líder é o enunciado: **edição+mídia SIM; arquivo/comando do sistema NÃO.** A spec
traduz em 6 camadas — a primeira delas é estrutural e as demais são o colchão:

### Camada 1 — A lista fixa (o protocolo SÓ conhece o editor)

A ponte fala UMA linguagem: `{action, args}` com `action` ∈ **lista fixa** = 46 tools de edição +
3 meta-ações:

- **PODE (edição):** `timeline_*` (remove_silences, remove_fillers, pacing curve, speed ramping,
  split, reorder), `visual_*` (color grading, punch-in, smart blur, auto reframe, b-roll, overlay,
  inspect_frame), `audio_*` (ducking, normalize, stems, beat match, bg music, sfx),
  `subtitle_*` (generate word-sync, preset, highlight, emojis), `code_*` (generate TSX, inject,
  inspect), `style_*` (DNA), `marketing_*` (thumbnail, metadata), `plan_propose` (t24 — o turno externo planeja como o interno, P7), `memory_*` (read/write worklog,
  save/rollback snapshot), `subagent_delegate_task`, `session_ask_clarification`,
  `session_request_human_review`.
- **PODE (mídia):** `media_import_local_folder` (import de pasta, read-only, escopo de import),
  `media_download_from_url`, `media_search_stock_assets`.
- **PODE (meta-ações da ponte):** `ponte_ping`, `ponte_get_context`, `ponte_status`.
- **NÃO PODE (a fronteira permanente):** `system_run_command` — **exclusiva do cérebro interno**
  (nem existe na lista da ponte); qualquer acesso a arquivo do sistema (as 21 ações do original
  NÃO foram portadas: sem `list`, `read_text`, `write_text`, `move`, `delete`, `organize`…);
  execução de shell; leitura de pastas arbitrárias; mudar o próprio modo (§3 camada 3);
  mudar de canal/token.

**Nota do registry 47** [t24, registro na revisão do líder]: o registry ganhou a `plan_propose` como 47ª tool (plan mode) — ela É da lista PODE acima (o cérebro externo propõe planos, P7). O número desta spec é **fotografia da base 609c9a9**: a allowlist **DERIVA do registry** (`menos system_run_command`, sem drift por construção), então o contador acompanha o registry sozinho — 47 hoje, o que vier amanhã. A contagem por categoria do `ponte_get_context` usa a MESMA fonte (builder do t23).

Ação fora da lista → recusa dura com a mensagem do original ("fora da lista fixa permitida"),
logada, nada executado (Cenário P9). **Verificação de casa: `rg` no código da ponte não acha
`run_command` nem ação de arquivo — prova per protocolo G10.**

### Camada 2 — Os gates do executor valem para os DOIS cérebros

O executor já exige confirmação para mutações abrangentes (acelerar TODOS os clipes, cortar >20%
da duração → `session_ask_clarification` com `gateKey`). Na ponte, esse pedido **abre no app** e
espera o **usuário responder lá** — físico, não negociável pela IA externa. Os gates de
destrutividade não foram desenhados para um cenário específico: são propriedades da superfície.
(Cenário P6.)

### Camada 3 — Escalada FÍSICA de modo (o aval do run_command, trasladado)

Três modos do Modo Ponte, espelhando os 3 modos do `run_command` do original:

| Modo (default em negrito) | O que a IA externa consegue | Como religa |
|---|---|---|
| **Observar** | só `ponte_ping/get_context/status` (leitura) | é o estado de fábrica |
| Editar | + toda a lista de edição (com gates) | toggle no app, pelo usuário |
| Editar+Renderizar | + `session_finish_and_render` (export) | toggle no app, pelo usuário |

A troca é **sempre física, dentro do app** — não existe comando de mudar modo na lista, então a
IA externa não pode nem PEDIR. É o "a IA não consegue ligar o run_command sozinha, nunca" do
original, na nossa moeda. (Cenário P10.)

### Camada 4 — Tokens por pareamento, revogáveis (§7)

Token de operador **por pareamento**, um ativo por vez (novo pareamento revoga o anterior),
desemparelhar = morte imediata do token, comando pós-revogação = 401. E o enunciado honesto: **o
token viaja no chat da IA-web — desenhamos PARA isso**, não contra (revogabilidade + auditoria).

### Camada 5 — Auditoria dupla: JSONL da ponte + worklog da sessão

Todo comando externo deixa: (a) linha no `ponte-log.jsonl` local (`{id, action, ok, duração, ts}`
— o formato do `audit()` original); (b) turno narrado no worklog da sessão (decisions/execution)
— **o mesmo lugar onde o modo interno narra**. Reversão de turno externo = snapshots do t25, com
granularidade por passo J7 (Cenário P8). Token NUNCA aparece em log (regra de ouro nº 4 do
original, mantida integral).

### Camada 6 — Privacidade do trânsito (o que REALMENTE atravessa a internet)

Só **JSON de tool calls e de contexto**: nomes de tools, args (nomes de clipes/notas/caminhos de
mídia/timestamps), o snapshot textual do builder, resultados (sumários). **ZERO bytes de mídia,
ZERO conteúdo de arquivo** — a mídia é local, o editor é local. Quem opera o relay da casa VÊ os
metadados JSON (nomes de projeto/clipes) — disclosure honesto na UI do pareamento, e o
self-host (§6) é a saída documentada para quem quer isolamento total. Sem telemetria — a casa
não tem, a ponte não ganha.

---

## 4. Latência em edição interativa (orçamento honesto)

A ponte NÃO é tempo-real de scrub — é cadência de Diretor. A matemática de um round-trip:

```
IA-web pensa e POST /cmd  →  (~0 s relay ack {ok, id})
                              app polla a cada 1,5 s    →  exec começa ≤ 1,8 s (típico)
tool executa (trabalho real; ms–s)  
app POST /result           →  (~0 s)
IA-web GET /results?since  →  depende do turno do chat (a skill ensina re-checar em 3–5 s)
── round-trip percebido: 5–15 s por comando (típico), e é HONESTO esse número
```

**Regras de produto da latência:**

1. **Poll adaptativo** (o `pollMs` do relay já negocia isso): 1,5 s quando há fluxo; recua para
   5 s após ~20 polls vazios; volta a 1,5 s ao primeiro comando novo. Simples, herdado, suficiente.
2. **Sem fila de mentira:** o app mostra o estado REAL (`executando #N · timeline_remove_silences
   · há 1,2 s`) — barra de progresso simulada é família D9 (o t29 está matando a última delas no
   export; a ponte nasce sem nenhuma).
3. **Meta verificável:** comando injetado → execução iniciada **≤ 3 s (p95)**; execução → resultado
   visível no app ≤ 2 s; round-trip total reportado com timestamps reais no painel da ponte.
4. **A cadência do humano conta:** entre comandos há o usuário conversando com a IA-web — o
   gargalo dominante é o turno do chat, não o nosso poll. Por isso o alvo de 3 s é no lado que é
   nosso (poll), e o resto é declaração honesta, não promessa.

---

## 5. Comportamento offline, religamento e conflito

| Situação | Comportamento especificado |
|---|---|
| **Relay fora** | badge "desconectado — religando em 5 s" (backoff do original); **editor 100% funcional** (a ponte nunca degrada o app); fila do relay segura até 100 pendentes; lease 120 s expira órfãos |
| **App religou** | primeiro poll sem cursor → `fresh=true` → **backlog antigo é PULADO, não executado** ("evita executar lixo de sessão anterior" — original). UI honesta: *"N comandos antigos descartados no religamento"* com os ids — nada some em silêncio (família J11) |
| **IA-web fora** | nada chega; painel mostra "aguardando IA externa · último contato há X s" (lastSeen real, janela 15 s) |
| **Comando no ar quando caiu** | claim/lease: outro poll (mesma ponte religada em nova sessão, sem cursor novo… não: cursor é por sessão) — especificação: lease vence em 120 s, comando volta à fila OU expira; nunca dupla execução (entrega exclusiva do claim) |
| **Usuário edita local durante turno externo** | o executor opera sobre getters ref-frescos (t23): comandos externos agem sobre o estado ATUAL; se o plan gate está travado, esperam; se o usuário assume → |
| **Usuário assume no meio (takeover)** | **reuso direto do TakeoverControls** (órfã registrada na t22, endossada pelo líder para o t24): "Assumir Controle / Retomar IA" com step description do turno externo REAL; comandos em curso pausam honestamente; a IA-web é informada via result de cancelamento |

O takeover externo é o mesmo componente do takeover do plan mode — um só vocabulário de
"quem está no volante" para os dois cérebros.

---

## 6. Onde vive o relay

**Default: o relay da casa (Vercel).** A casa já opera relay/sala em Vercel; o relay da ponte é o
mesmo deployment com as rotas `/api/ponte/*` (nomes herdados do original — o spike t28-c e o
skill doc batem com a fonte). Deltas exigidos pelo multi-tenant da casa:

- **Canal por pareamento** (o original é single-agent): `token → channel`, como o padrão do canal
  `test` do original generalizado; fila, seq e resultados **isolados por canal**;
- **Skill servida pelo relay** (`/skill/galaxycut.md`) — o equivalente do `/api/ponte/download`
  que serve o `agent.js`;
- Limites por canal (100 pendentes · 400 resultados · corpo 12 MB) herdados como default.

**Self-host documentado** (para o usuário que quer isolamento total de metadados): o caminho do
original — copiar `relay/` para um Next.js próprio (o `RESTAURAR.md` dele é o molde do nosso doc) —
e colar a URL do relay próprio no app (campo "relay personalizado" no pareamento). A spec de UI
trata self-host como cidadão de segunda classe CONSCIENTE: suportado, documentado, sem promessa
de SLA.

**Privacidade (repetição deliberada — é o ponto que o usuário vai perguntar):** o que transita é
JSON de metadados (§3 camada 6). Mídia NUNCA. O usuário vê esse enunciado na TELA do pareamento,
não no rodapé.

---

## 7. Tokens e pareamento (o modelo, com o chat no modelo)

| Token | Quem tem | Vida | Notas |
|---|---|---|---|
| **Agente** (app↔relay) | o app gera e guarda local | vida do pareamento | nunca exibido em log; embutido na config da ponte |
| **Operador** (IA-web↔relay) | viaja no bloco colado no chat | **revogável; um ativo por vez** | novo pareamento revoga o anterior; "Desemparelhar" mata na hora |

O ponto incômodo assumido: **o token de operador mora no histórico do chat da IA-web.** Tratamos
como fato (é o preço do zero-friction) e desenhamos o colchão: revogação em 1 clique; um token
ativo (vazar o antigo não dá nada); auditoria completa de comandos por token; rate-limit por canal
no relay da casa. Para o usuário que não aceita isso: self-host + desemparelhar ao fim de cada
sessão de uso (doc de prática segura — a skill ensina).

---

## 8. Créditos e licença (obrigatório, visível, sem platitude vazia)

Adaptar e sublicenciar o MIT é juridicamente limpo **preservando o notice**. Em produtos:

1. **LICENSE íntegra** em `docs/licenses/ponte-local-LICENSE` (texto MIT © 2026 MicaelSanPedro,
   sem edição) + nota de adaptação no README do repo ("o Modo Ponte adapta o modelo do
   ponte-local; as ações de arquivo/comando foram substituídas pela superfície de edição");
2. **"Ponte Local por MicaelSanPedro"** visível na UI: painel do Modo Ponte (config) **e** diálogo
   Sobre — crédito onde o usuário vê a feature, não no rodapé de licenças;
3. **Docs**: seção do Modo Ponte na doc de usuário com o link do repo e o mesmo crédito.

(Cenário P15 — verificação manual de 3 lugares no roteiro.)

---

## 9. Cenários de aceitação P0–P15 (gramática J: pré · passos · esperado · onde ver · unidade)

> Convenção: "IA-web" = qualquer chat de LLM com curl (Claude/ChatGPT/Gemini/Manus). Os cenários
> são executáveis por um humano sem dev — o mesmo padrão assinável do J12.

### P0 — Chegada sem chave [UI]
**Pré:** app instalado (v1.5+); sem API key configurada.
**Passos:** abrir Config → área de IA.
**Esperado:** Modo Ponte apresentado como caminho de primeira classe ("não tem API key? conecte a
IA que você já usa"), com o mesmo peso visual do BYOK — sem tom de recurso de emergência.
**Onde ver:** tela de config; nenhuma menção a "modo limitado".
[UI do pareamento]

### P1 — Gerar o bloco de pareamento [UI + relay]
**Pré:** P0; usuário clica "Conectar".
**Passos:** gerar pareamento.
**Esperado:** app mostra bloco pronto (URL do relay + token + instrução de ler a skill) com botão
copiar; painel da ponte nasce em estado "aguardando IA externa" com lastSeen real; um token ativo
por vez (gerar de novo revoga o anterior e avisa).
**Onde ver:** painel do Modo Ponte; o bloco NÃO pede digitação de nada.
[UI + relay casa]

### P2 — Colar no chat (a skill é o contrato) [relay + skill]
**Pré:** P1; chat aberto numa IA-web com curl.
**Passos:** colar o bloco; a IA lê `/skill/galaxycut.md`.
**Esperado:** a skill ensina protocolo (curl cmd/results), lista fixa de ações, regras de ouro
(plano primeiro · destrutivo confirmado · nunca afirmar ação não executada) e o modo de pareamento
revogável; a IA responde sabendo operar SEM o usuário explicar nada do protocolo.
**Onde ver:** resposta da IA-web; skill servida pelo relay da casa.
[relay casa]

### P3 — Validar: luz verde [main + relay]
**Pré:** P2.
**Passos:** a IA manda `ponte_ping`.
**Esperado:** app acende "conectado" (janela 15 s pelo lastSeen); o result do ping traz versão da
ponte, modo atual (Observar/Editar/…) e contagem de tools — dados REAIS. Se falha: a IA lê
`ponte_status` e reporta o que vê (falha honesta na ponta externa).
**Onde ver:** painel da ponte (luz + modo + lastSeen); result no chat.
[main poller + relay]

### P4 — A IA externa VÊ o projeto [t23 + main]
**Pré:** P3; projeto com mídias montadas (gravação real serve).
**Passos:** a IA manda `ponte_get_context`.
**Esperado:** result = output do `buildProjectContext()` (timeline tabular, mídia, worklog,
playhead) — igualzinho ao que o cérebro interno recebe por turno; a IA descreve o projeto de
verdade no chat (clipes, durações, notas) e o usuário reconhece o PRÓPRIO projeto.
**Onde ver:** result no chat; ctx.log da ponte no painel; nada inventado (vazio declarado).
[t23 · main]

### P5 — Comando de edição ponta a ponta [toolExecutor via IPC]
**Pré:** P4; modo Editar religado fisicamente; clipes com silêncio.
**Passos:** a IA emite `timeline_remove_silences` (args reais do registry).
**Esperado:** comando vira **turno externo visível** no app (card com id, tool, alvo, progresso
REAL); executa no toolExecutor contra a timeline REAL; result volta pro relay e a IA confirma
com números que batem (clipes antes/depois); `ponte-log.jsonl` + worklog narram o turno.
**Onde ver:** card do turno; timeline mudando; JSONL; aba Memória.
[toolExecutor · t22 · main]

### P6 — Os gates valem para os DOIS cérebros [executor gates]
**Pré:** P5; a IA pede algo abrangente (ex.: acelerar TODOS os clipes).
**Passos:** a IA emite a mutação abrangente SEM confirmed.
**Esperado:** executor pede `session_ask_clarification` → **pergunta abre no app** e espera o
usuário; a IA externa NÃO consegue aprovar o próprio gate (a resposta é do usuário, no app);
timeout = rejeição (t18).
**Onde ver:** card de pergunta no app; nada muda na timeline antes da resposta.
[executor · t18]

### P7 — Plano do turno externo visível e aprovável [t24]
**Pré:** P5; plan mode implementado (t24 ✔).
**Passos:** a IA planeja (skill manda: plano ANTES de executar) e emite os comandos como lote.
**Esperado:** o app agrupa o lote como turno estruturado (passos numerados = os mesmos cards do
modo interno); se o plan gate está ON, mutações esperam aprovação **no app**; desvio justificado
aparece como no modo interno; aprovado → execução passo a passo com pausa entre passos.
**Onde ver:** card de plano; aba Memória plan.md; mesma UX do J3–J5.
[t24]

### P8 — Reverter turno externo (e parcial) [t25]
**Pré:** P5; auto-snapshot por turno implementado (t25 ✔).
**Passos:** turno externo executa 3 passos; usuário reverte o passo 2 só.
**Esperado:** reversão parcial J7 funciona IGUAL para turno externo (mesmos snapshots, mesma
granularidade); a IA é informada no próximo `get_context`/result que o estado mudou (ela lê o
worklog); nenhum estado fantasma.
**Onde ver:** botão reverter; timeline; worklog.
[t25]

### P9 — Fora da lista fixa = recusa honesta [allowlist]
**Pré:** P3; a IA (ou um atacante com o token) tenta `run_command`, `read_text`, `write_text`,
`list`, `delete`, `organize_plan`, ou inventa `ponte_set_mode`.
**Passos:** emitir a ação proibida.
**Esperado:** recusa dura "fora da lista fixa permitida" + NADA executado + linha no JSONL com a
tentativa; no app: notificação honesta de tentativa recusada (o usuário SABE que a IA tentou).
**Onde ver:** result no relay; JSONL; notificação no painel.
**Prova de casa:** `rg 'run_command|read_text|write_text|delete'` no código do módulo da ponte →
ZERO (padrão G10).
[camada 1]

### P10 — Modo só muda fisicamente [camada 3]
**Pré:** modo Observar (default).
**Passos:** a IA tenta editar (timeline_*) em modo Observar; depois tenta "pedir" upgrade de modo
por texto.
**Esperado:** edição recusada com "modo atual: Observar — religue no app" (a recusa ENSINA o que
fazer, pro usuário, não pra IA); não existe comando de mudar modo — o pedido por texto vira nada
além do usuário ler no chat; toggle físico no app funciona em 1 clique.
**Onde ver:** result da recusa; toggle no painel.
[camada 3]

### P11 — Desemparelhar revoga [tokens]
**Pré:** P5 ativo.
**Passos:** clicar "Desemparelhar"; a IA tenta comandar de novo com o token velho.
**Esperado:** relay responde 401; app mostra "nenhum pareamento ativo"; gerar novo pareamento
revoga o anterior (P1); rate-limit por canal amortiza brute force.
**Onde ver:** resposta 401 no chat; painel vazio.
[camada 4 · relay]

### P12 — Relay fora: honestidade + editor intacto [main]
**Pré:** P5 ativo.
**Passos:** derrubar o relay (ou simular) e editar local.
**Esperado:** badge "desconectado — religando em 5 s" com timestamp real; **todo o editor
funciona** (cortes, export, BYOK interno); reconexão automática; sem fila de mentira; comandos
pendentes no relay expiram pelo lease — nunca executam "de surpresa" horas depois.
**Onde ver:** badge; editor; log da ponte.
[main]

### P13 — App religou: sem lixo antigo [fresh]
**Pré:** comandos emitidos ao relay com app fechado.
**Passos:** religar o app com a ponte.
**Esperado:** primeiro poll `fresh=true` pula o backlog; painel informa "N comandos antigos
descartados" com ids (nada some em silêncio); a IA re-emite o que ainda importa (skill ensina).
**Onde ver:** painel; results no relay.
[main · relay]

### P14 — Usuário assume no meio (takeover) [TakeoverControls]
**Pré:** turno externo executando passos.
**Passos:** clicar "Assumir controle" no card do turno externo.
**Esperado:** execução pausa HONESTAMENTE (sem fingir conclusão); TakeoverControls com step
description do passo REAL em curso; result de cancelamento volta pro relay e a IA sabe que foi
interrompida; "Retomar IA" devolve o volante.
**Onde ver:** card do turno; controls; próximo result no chat.
[TakeoverControls · main]

### P15 — Créditos na cara + token fora do log [licença]
**Pré:** app com ponte implementada.
**Passos:** abrir painel do Modo Ponte e o diálogo Sobre; inspecionar `ponte-log.jsonl` e o
worklog depois de uma sessão.
**Esperado:** "Ponte Local por MicaelSanPedro" visível nos DOIS lugares + LICENSE íntegra em
`docs/licenses/ponte-local-LICENSE`; nenhum log contém token (agente ou operador); UI do
pareamento declara o que transita (JSON de metadados, mídia nunca).
**Onde ver:** config · Sobre · docs · `cat ponte-log.jsonl | grep <token>` → vazio.
[§8 · camada 5]

---

## 10. Não-metas (anti-escopo, para ninguém "melhorar" a ponte para fora do que ela é)

- **Código de ponte antes do t24.** Disciplina de fase: spec sim, runtime não (a ponte herda o
  plan gate — nascer antes dele seria nascer torta).
- **Ações de arquivo/comando.** Não é roadmap item — é **fronteira permanente** do produto. Nem
  "futuro", nem "config avançada", nem "modo poderoso". O apetite existe (o original PROVA que
  existe), a resposta é não.
- **Substituir o BYOK.** Dois cérebros coexistem; a ponte é porta de entrada, não downgrade.
- **Tempo real de colaboração** (streaming, "duas pessoas no mesmo projeto").
- **Relay hospedando mídia, projeto, ou "nuvem" alguma.** O relay é fila de JSON. Ponto.
- **Telemetria.** A casa não tem; a ponte não ganha.
- **Android.** A frente android é outra casa (e o mesmo autor — coerência, não confusão).

---

## 11. Matriz cenário × unidade

| Cenário | UI ponte | main poller | relay casa | toolExec/t22 | t23 | t24 | t25 | t18 | Takeover |
|---|---|---|---|---|---|---|---|---|---|
| P0–P1 gerar | ● | ● | ● | | | | | | |
| P2 skill | | | ● | | | | | | |
| P3 validar | ● | ● | ● | | | | | | |
| P4 ver projeto | ● | ● | ● | | ● | | | | |
| P5 editar | ● | ● | ● | ● | ● | ○ | | | |
| P6 gates | ● | ● | | ● | | ○ | | ● | |
| P7 plano | ● | ● | | ● | ● | ● | | | ○ |
| P8 reversão | ● | ● | | ● | | ○ | ● | | |
| P9 lista fixa | ● | ● | ● | ● | | | | | |
| P10 modo físico | ● | ● | ● | | | | | | |
| P11 revogar | ● | ● | ● | | | | | | |
| P12 relay fora | ● | ● | ● | | | | | | |
| P13 fresh | ● | ● | ● | | | | | | |
| P14 takeover | ● | ● | ○ | ● | | ○ | | ● | ● |
| P15 créditos | ● | | | | | | | | |

(● = requisito direto · ○ = conversa/convergência. t28-c = seed de main poller + round-trip.)

## 12. Métricas (além do P15/roteiro)

1. Pareamento → primeiro comando executado: **< 5 min** (usuário novo, sem dev, sem API key).
2. Comando injetado → execução iniciada: **≤ 3 s (p95)** (lado nosso: poll).
3. Round-trip total: reportado com timestamps reais (meta indicativa 5–15 s; honesto > rápido).
4. `rg` de zero ações de arquivo/comando no módulo da ponte (protocolo G10).
5. 100% dos comandos externos no JSONL + worklog (auditoria completa = 100%, sem exceção).
6. Revogação: comando pós-desemparelhar = 401 em < 5 s.
7. Créditos: 3 lugares verificados no roteiro (config · Sobre · docs).

## 13. Notas para implementação (t28-c e os contratos — o líder decide)

- **Contrato de comando (fixo, é o que o spike precisa bater):**
  `POST /api/ponte/cmd` → `{id, action, args}` · action = nome do registry (ex.
  `timeline_remove_silences`) OU meta-ação `ponte_*`; result = `{id, ok, data|error, durationMs}`
  — **formato idêntico ao original** (herdado de propósito: o A1 bate contra a fonte direto).
- **Canal IPC:** `ponte:command` (main→renderer) / `ponte:result` (renderer→main) — família
  `net:fetch`/t28-a. O poller no main é transplantável quase linha a linha do `agent.js`
  original (Node puro → Electron main).
- **Allowlist nasce do registry:** `GALAXYCUT_AI_TOOLS` menos `system_run_command` = 46 + as 3
  `ponte_*`. A lista fixa é GERADA, não escrita à mão — deriva uma vez, sem drift.
- **`ponte_get_context` chama `buildProjectContext()`** — nenhum segundo caminho de leitura.
- **Multi-tenant do relay da casa:** token→channel (generalização do canal test do original);
  fila/seq/resultados por canal; skill servida como rota estática. É o maior delta de
  implementação vs original (o resto é transplante).
- **JSONL:** `ponte-log.jsonl` no userData do Electron; rotação por tamanho; SEM token nunca.
- **Dois cérebros, um card de turno:** o turno externo reusa o card de passo do plan mode —
  a conversa do app tem UM vocabulário visual, independente do cérebro.

## 14. Ordem sugerida de entrega (pós-t24; líder decide)

1. **t28-c (P2, anda junto agora):** esqueleto do poller no main + 1 round-trip PROVADO contra o
   toolExecutor (contratos acima) — spike de código, sem UI.
2. **Pós-t24 — Mínimo pareável:** P0–P5 (UI de pareamento + relay multi-canal + turno externo
   básico com card real). Critério: P3 e P5 verdes.
3. **Segurança completa:** P6–P11 (gates, modos, revogação, lista fixa auditável). Critério: P9
   verde com prova rg.
4. **Resiliência + takeover:** P12–P14.
5. **Polimento de produto:** P15 + roteiro assinável do Luke (estilo J12: 10 min, sem dev) —
   o "P12 da ponte" como critério de pronto da feature.

---

*Spec viva: conversa com `docs/spec-copilot-journey.md` (mesma gramática J; J11 honest-fail e J12
roteiro são família), `docs/roadmap.md` §R9 (segurança da ponte — este doc é a resposta) e §3
Fase 1 (modo ponte = P0 pós-t24). Fonte: ponte-local (MIT © 2026 MicaelSanPedro) — adaptado com
as 21 ações de arquivo substituídas pela superfície de edição; crédito visível em produto.*
