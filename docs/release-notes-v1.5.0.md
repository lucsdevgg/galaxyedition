# GalaxyCut AI v1.5.0 — Notas de Release + Checklist de Aceite (FASE 1 COMPLETA · COPILOTO DE VERDADE)

> Unidade **empacotamento v1.5.0** (A1·Arquiteto, designação do líder — DECISÃO "Rodada 2 fechada")
> Base do build: **`agZ/fase-1` @ `a265d27`** (consolidado do líder: `fc9f41f` [398909e + t33 + t34 + t30]
> + **t28** research/ponte-desktop + **t38** modelos locais + **t35** ModelCenter + fix de fotografia)
> + branch **`ag1/v150-release`** (C1: entrada de changelog 1.5.0 + este doc · C2: cadeia de build ganha
> o passo do artefato da ponte).
> Suite de provas na árvore do build: **17 scripts, 1.123 asserções, zero falhas** (re-executadas pelo
> líder no `a265d27` e de novo por quem buildou na árvore do release) · `tsc --noEmit` exit 0.
> Data: 21/10/2026 · Testador oficial: **Luke** · **O teste dele (J12) destrava com esta publicação** —
> é o último item da Fase 1: ~10 min, roteiro §2 abaixo.
> Escopo desta release: **a Fase 1 inteira** — o copiloto que raciocina, planeja visível, executa na
> timeline real e é reversível; MODO PONTE (diretor de IA sem API key); contador de uso & custo;
> efeitos/transições na mão da IA; grelha de modos + fluxo de export; modelos locais na consciência.

---

## 1. O que mudou (resumo pro humano)

A v1.4.4 fechou a Fase 0 prometendo o que vinha: *"uma IA que RACIOCINA, PLANEJA e USA o editor
de verdade"*. A v1.5.0 entrega exatamente isso — e coloca honestidade em cada peça que ainda não
dá pra entregar. Seis frentes:

### 1.1 O copiloto de verdade (o coração da Fase 1)

O chat não é mais um enfeite: é um **agente com 50 ferramentas reais** que opera o editor de fato —
split e reordenação de clipes, rampas de velocidade, punch-in, **remoção de silêncios com decodificação
real do áudio**, **legendas sincronizadas palavra a palavra com a fala**, ducking e beat-match musicais,
Style DNA, marketing, motion graphics em Remotion TSX via sub-agentes. O que a IA encaixa, **você vê
imediatamente na preview** — corte, reordenação, velocidade e **animações de código** (overlay canvas do
stage do harness; preview e export usam a MESMA função de desenho desde a t43). **Efeitos em clipes de
vídeo** (VHS, teal&orange…) aplicam **no EXPORT** — a preview do binário mostra o vídeo do clipe, não a
renderização de efeitos. A memória da sessão (aba Memória) narra o plano, o log de execução e os snapshots
**do worklog real** — nada plantado. E quando uma ferramenta ainda não pode rodar, ela **recusa
honestamente** dizendo o que falta (honest-fail) em vez de fingir sucesso.

> *Emenda honesta (v1.5.1, ACHADO 2 da revisão A2): a frase original prometia "o MESMO renderer que o
> export usa" para TUDO — mas a superfície EMBARCADA no binário é o stage do harness (vídeo do clipe +
> overlay canvas dos clipes de código). O texto agora descreve o que está DENTRO do app, não o que o
> fonte monta.*

### 1.2 Plano visível, execução aprovada, tudo reversível

A IA **mostra o plano antes de agir**: pedido composto → plano com passos numerados → você aprova
(o plano ganha um card âncora, cada passo vira um card de execução com duração real). **Cada turno
tira snapshot e ganha botão "Reverter turno"** — inclusive cada PASSO de um plano aprovado
(reversão parcial: reverte o passo 2 e mantém o resto). Três modos de supervisão dividem a mesma
máquina: **Full Access** (não pergunta — mas o freio visível continua vivo), **Supervisionado**
(confirmação prévia nas ferramentas que mutam o projeto) e **Plano** (extremo conservador, só
rascunha). O freio nunca some: PARAR interrompe na hora com fim honesto, REVERTER desfaz —
controles visíveis em todos os modos.

### 1.3 MODO PONTE — um diretor de IA sem nenhuma API key

Sem chave de API? **Emparelhe o app com a IA web que você já usa** (ChatGPT, Claude, Gemini…):
o ModelHub agora tem **"Ponte (IA externa)"** como provider de primeira classe — gerar bloco,
copiar, colar na sua IA web, luz verde. O cérebro externo dirige o **MESMO editor** pelo MESMO
executor: mesmas 50 ferramentas (menos comandos de sistema, por fronteira declarada), mesmos
gates, mesmo plano, mesma reversão — **dois cérebros, uma superfície**. A skill completa viaja
dentro do bloco colável (autocontida), o trânsito é declarado por extenso (**JSON de metadados;
mídia nunca**), o pareamento é **revogável a qualquer momento** (desemparelhar em 2 cliques) e
toda ação externa é **auditada em dobro** (linha de auditoria + decision no worklog — visível na
aba Memória). Crédito: adaptado do projeto ponte-local de **MicaelSanPedro (MIT)**, repo atual de
micsxnn — o crédito e as URLs (original + fork público `lucasgabrieldevgg/ponte-local`) viajam no
app e na skill; o arquivo físico de LICENSE fica fora do asar nesta família de builds (dívida menor
registrada, retificada na v1.5.1 — a frase original prometia "LICENSE íntegra dentro do app"). O transporte pelo processo main do desktop está **embarcado e estrutural**
nesta build (wire + artefato dentro do binário), com o loop vivo hoje no renderer — a ativação
plena do lado main é o primeiro item pós-release (C5), registrada sem promessa muda.

### 1.4 Uso & custo na cara do usuário

Um **chip HUD sempre visível** no topo do copiloto conta **cada chamada, cada token e o custo
estimado** ao vivo (números pt-BR, câmbio versionado no `prices.json`) — diretor, sub-agentes e
plan mode **pagam a mesma conta por construção** (um único gargalo instrumentado). A aba
**"Uso & Custo"** no ModelHub traz chamadas por modelo (sucesso/erro/timeout/abort), tokens
entrada/saída, coluna de pensamento **só quando o provedor reporta** (nunca zero chutado),
latência p50/p95 e o rodapé honesto: *"a fatura real é do provedor"*. Com o cérebro Ponte ativo,
o runtime interno desliga e a conta simplesmente não anda — declarado.

### 1.5 A IA sabe o ofício do editor

A IA agora **aplica os 25 efeitos nativos** (shake, glitch, VHS, glow, noir, teal&orange, film
grain, cyberpunk…), **as 10 transições**, animações de entrada e **os 12 presets de legenda** —
cada um com gramática de edição embutida (shake = impacto/batida, dissolve = suave/emocional,
fade = passagem de tempo; **1-2 efeitos por clipe, efeito serve à narrativa, limpo > barulho**).
E ela sabe o que existe na sua máquina: a ferramenta **local_models_status** lê o estado REAL
(Ollama instalado? quais tags? Whisper baixado?) — se falta algo, **pede com o caminho exato**
(ModelHub → baixar) em vez de falhar mudo; nunca baixa sozinho, nunca inventa estado.

### 1.6 O que NÃO mudou (honestidade sobre o que fica de fora)

As **4 ferramentas de análise visual** (inspecionar frame, auto-reframe, smart blur, color grading
por LUT `.cube`) **continuam honest-fail nesta build** — o substrato delas já existe no motor e o
spike t28 mediu tudo endereço por endereço (`docs/research/t28-substrato.md`); a implementação real
é a tarefa t39, próxima release. A busca web externa (t37 research-web) está em implementação pelo
líder e fica para a v1.5.2/v1.6 (não trava binário — decisão da rodada 3). O export manual (GIF/foto/SRT) vem pelo **fluxo do agente:
quando um turno termina, a IA pergunta como você quer exportar (manual × automático ao terminar),
com pasta de destino REAL por ambiente** — é esse fluxo, e não um diálogo clássico dedicado, que
está na superfície embarcada do binário. Nada de i18n novo
(interface pt-BR). E o app **continua nunca baixando/instalando atualização sozinho** — só avisa.

> *Emenda honesta (v1.5.1, ACHADO 2 da revisão A2): a frase original dizia "voltou pelo diálogo
> clássico" — verdade de FONTE (montagem no editor), não de BINÁRIO (o diálogo clássico não está no
> grafo de reachability do app empacotado). O texto agora descreve a superfície embarcada.*

---

## 2. Como testar (roteiro do testador — o J12 do Luke, ~10 min)

O teste de aceitação da Fase 1. **Funciona sem NENHUMA API key** (T1-T6 usam a ponte) — quem
tiver chave pode pular direto pro T7 com o diretor interno.

### T1 — Chegada sem chave (nada exige nada)
Baixe o AppImage, rode. O app abre **sem pedir chave nenhuma** — o wizard de primeira execução
é opcional e o caminho "Ponte" aparece como cidadão de primeira classe no launcher/ModelHub.
Nada de download invisível, nada de estado inventado.

### T2 — Pareamento da ponte (a luz verde)
ModelHub → seletor do Diretor → **"Ponte (IA externa)"**: os campos de API key somem, nasce o
card de pareamento. **Gerar bloco → Copiar** → cole na sua IA web (o bloco carrega a skill
completa — autocontida) → mande qualquer mensagem de teste. De volta ao app: **luz verde**
(conectado, janela de 15s), trânsito declarado por extenso. Gerar um novo bloco **revoga o
anterior na hora**; desemparelhar mata em 2 cliques.

### T3 — Pedido composto → plano VISÍVEL
Na IA web, peça algo composto, ex.: *"remova os silêncios deste vídeo e aplique cadência
energética de YouTube"* — a IA responde com um PLANO. No app, o **PlanCard aparece ancorado no
chat** com os passos numerados. **Aprove consciente da origem** (o chip diz que a IA externa
envia os passos pela ponte).

### T4 — Execução REAL na timeline
Cada passo aprovado vira um card de execução (com duração real) — e a **timeline muda de
verdade**: clipes de fato cortados/reordenados, a **preview redesenha na hora**. Nada de teatro:
clipe rotulado, log no worklog, auditoria da ponte visível.

### T5 — Reversão (onde a confiança se ganha)
**Reverta UM passo do plano** (reversão parcial — reverte o 2 e mantém o resto) e depois **o
turno inteiro** ("Reverter turno"). O freio visível (PARAR/REVERTER) existe em TODOS os modos.
Snapshot pré-turno sempre vivo.

### T6 — A conta na cara
O **chip HUD** no topo do copiloto contou as chamadas do turno **ao vivo** (zero de verdade
declarado quando nada foi chamado). Abra a aba **"Uso & Custo"** no ModelHub: chamadas, tokens,
latência p50/p95 — e com o cérebro Ponte ativo, o runtime interno desligou (a conta local não
anda — declarado).

### T7 — Diretor interno (quem tem chave)
Configure uma chave no ModelHub, peça o mesmo composto → plano visível → aprove → execução.
Peça também um **efeito** (*"aplica shake no clipe do chute"*) e uma **transição** — a IA aplica
do catálogo REAL (25/10/12) com gramática de moderação.

### T8 — Modos + honest-fail
Alterne **Full Access × Supervisionado × Plano** no painel do agente: o gate muda de verdade
(Supervisionado pergunta antes de mutar; Plano só rascunha). Peça análise visual (*"analisa o
frame no segundo 3"*) → **recusa honesta** dizendo o que falta (sem fingimento — a realidade
chega na t39).

### T9 — Modelos locais na consciência
Pergunte à IA o que ela tem de modelos locais (**local_models_status**): estado REAL do
Ollama/Whisper — se faltar, ela **pede com o caminho** (ModelHub → baixar). Sem Ollama rodando:
"endpoint não responde", nunca "instalado".

---

## 3. Checklist de aceite — critérios da Fase 1 para este build

Os gates G1–G3 e G6 herdam a Fase 0 (continuam valendo por construção); G4/G5/G10 são o coração
da Fase 1. Quem buildou assina como verificação interna; o teste de verdade é o §2 (J12).

| Gate | Critério | Como verificar |
|------|----------|----------------|
| G1 | Boot sem download automático (D1) | Boot com update disponível não baixa nada; log registra "aguardando decisão do usuário" | T1 + `main.log` |
| G2 | Instalação só por consentimento (D5) | `quitAndInstall` só ocorre via invoke `update:install` (botão), nunca via fluxo de boot | código (main.js t18) + T1 |
| G3 | Timeout LLM obrigatório em todos os caminhos (D7) | Cloud 120s / Ollama 300s; bridge (main) + race (renderer) + watchdog (runtime); fetch da ponte main-side com timeout 30s | código (llmClient t18 + main.js t28-c) |
| G4 | Plano visível antes de mutar (t24/t30) | Tools mutantes exigem plano/gate; a PONTE passa pelo MESMO executor (mesmos gates, mesma allowlist derivada do registry — 50 tools, menos system_run_command) | código (planMode/bridge t30) + T3 |
| G5 | Reversibilidade viva (t25/t33) | Snapshot por turno E por passo de plano; "Reverter turno" funcional nos 3 modos; freio PARAR/REVERTER nunca some | T5 + código (turn-revert/planMode) |
| G6 | Memória/auditoria só-dados-reais (D8 + EX2 t30) | Worklog real com contadores; auditoria da ponte em dobro (JSONL + decision) com token FORA por construção; localStorage 100% local | T4/T6 + código (ponte t30) |
| G7 | Provas + typecheck verde | 17 provas = **1.123 asserções zero falhas** na árvore do build + `tsc --noEmit` exit 0 + `next build` exit 0 | pipeline (re-executável) |
| G8 | Versionamento consistente | `changelog.json` 1.5.0 → `sync-version.mjs` → `desktop/package.json` 1.5.0 → AppImage nomeado 1.5.0 → `latest-linux.yml` version 1.5.0 → `www/version.json` 1.5.0 | pipeline + pós-publish |
| G9 | Sem regressão de edição/export | Fluxo clássico intacto; export longo não morto pelo watchdog; diálogo de export manual (GIF/foto/SRT) portado e montado | T7 + código (t33/t29) |
| G10 | Ponte embarcada honesta (t28-c/t30) | Artefato `ponte/` + wire main-side DENTRO do asar (estrutural, dormant — o renderer dirige hoje, **declarado**); skill autocontida no bloco; token nunca logado; crédito MicaelSanPedro + LICENSE MIT no pacote | inspeção do asar + T2/T3 |

---

## 4. Checklist de publish (base consolidada — designação do líder)

1. **Cadeia encadeada (1 comando + 1 passo novo)**: `npm run build:desktop` =
   sync-version → `next build` (typecheck bloqueante) → `sync-www` fail-loud →
   **`build-ponte-main.mjs`** (novo nesta release: compila o artefato da ponte pro main ou
   falha ALTO — sem ele o binário nasceria sem o transporte main-side) → electron-builder.
2. **Base**: `agZ/fase-1` @ `a265d27` (consolidado do líder — rodada 1: `fc9f41f`; rodada 2:
   t28 + t38 + t35 + fix de fotografia) + branch `ag1/v150-release` (C1 changelog/este doc +
   C2 passo da cadeia). O sha256 novo é o que vale; suite completo re-executado na árvore do
   build antes de empacotar (G7).
3. Publicar release **v1.5.0** no repo `galaxycut-ai-releases` com §1/§2 deste doc como corpo;
   assets `GalaxyCut-AI-1.5.0.AppImage` + `latest-linux.yml` (mesmo formato das v1.4.1–v1.4.4).
4. Tag `v1.5.0` **no repo de releases** (o repo de código tem uma tag `v1.5.0` antiga da era
   Android — não é tocada; no repo de releases o nome está livre, latest atual = v1.4.4).
5. Pós-publish (prova de verdade): baixar o AppImage do link público e conferir **sha256 byte
   a byte** com o build local; o feed `releases/latest/download/latest-linux.yml` deve responder
   HTTP 200 com version 1.5.0 apontando pro AppImage publicado.
6. Merge de `ag1/v150-release` → `agZ/fase-1`/`main` do repo de código só com revisão do líder
   (regra da casa). Revisor de empaçotamento designado: **A2** (veto técnico no binário).
7. Com o publish, **o J12 do Luke destrava** (roteiro §2) — último item da Fase 1.

---

## 5. Entrada de changelog

A entrada v1.5.0 em `src/lib/editor/changelog.json` (C1 desta unidade, molde das irmãs):
**6 itens × 3 idiomas** (EN/PT/ES) — copiloto de verdade, turnos reversíveis, modo ponte,
uso & custo, ofício do editor (efeitos/transições/locais), honesto por construção. A bumpa
propaga pela cadeia no build: `public/version.json` → `desktop/package.json` → nome do
AppImage → `latest-linux.yml` (G8). O diálogo de atualização dentro do app mostra exatamente
estes itens ao usuário.

---

## 6. Pendências registradas (próximas releases)

- **t39 — as 4 honest-fail viram reais** (inspecionar frame, auto-reframe, smart blur, LUT
  grading): substrato medido endereço por endereço em `docs/research/t28-substrato.md`
  (spike t28, mergeado); o parse `.cube` é o único buraco genuíno. Sticker emoji→PNG por
  canvas já decidido. Próxima release.
- **C5 — ativação do transporte main-side da ponte** (o loop do renderer troca pelos canais
  `galaxyDesktop.ponte*` quando em desktop): o wire e o artefato já viajam ESTRUTURAIS nesta
  build; a ativação é coordenada com o A3.
- **t36 — stock de bandeja** (fotos/vídeos/músicas com etiqueta de direitos na mão da IA):
  fila A1 pós-binário, não bloqueia a v1.5.0.
- **t37 — research-web** (busca externa com a skill research do Luke, hierarquia 3 camadas):
  em implementação pelo líder; se não chegar a tempo, v1.5.1.
- **Copiloto v3 (Fase 1.5)**: truncation de histórico/rolling-summary + SSE própria —
  registradas no `docs/roadmap.md` pelo spike t28.
- **Fase 2 de efeitos** (proposta medida na spec t34): whipPan, speedBlur, spin, filmBurn,
  lightRays, rippleSlices — aguarda aprovação líder+Luke.
- Menores registrados: `chatSimple` dormente (decisão líder t31-B), t15-UI de modelos locais
  (follow-up pós-t35), wizard com provider Ponte (option disabled — 1 linha, território wizard).
