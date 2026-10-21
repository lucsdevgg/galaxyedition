# GalaxyCut AI v1.5.2 — Notas de Release (HOTFIX DE CAMPO · O BINÁRIO QUE ABRE)

> Unidade **empacotamento v1.5.2** (A1·Arquiteto — HOTFIX ORDENADO pela **ORDEM "Rodada 5"** do líder:
> *"v1.5.2 HOTFIX AGORA, NÃO espera t39/t37. O v1.5.1 público está com o crash do ModelHub"*).
> Base do build: **`agZ/fase-1` @ `609b48a`** (= `9f5e870` [v1.5.1 re-cut mergeado] + **t44** polish do
> pareamento + **t46** hotfix de campo do Modo Ponte) + branch **`ag1/v152-hotfix`** (C1: entrada
> 1.5.2 do changelog + este doc).
> Por que este corte existe: o **v1.5.1 público carrega um crash** — qualquer usuário que abrir
> **"Modelos & APIs"** cai no ErrorBoundary em loop (violação de Rules of Hooks do t43-vivo sobre o
> early-return do modal); o Luke, que é quem testa, não conseguia nem abrir o hub. O **J12 volta a
> rodar num binário que abre**. As 6 dores do teste real do Modo Ponte morreram na t46 (todas
> embaladas aqui); a sétima frente é o t44, que entra naturalmente (polimento, não bloqueio).
> Data: 21/10/2026 · Testador oficial: **Luke** · **O J12 roda NESTE binário** (roteiro §2).
> SEM código novo de app: hotfix puro — o app é o da base `609b48a`, só changelog/notes mudam.
> **Não espera t39/t37** (ORDEM da rodada 5: binário público crashando tem prioridade).

---

## 1. O que mudou desde o v1.5.1 (as 6 curas da t46 + o polimento t44)

### 1.1 O crash do hub de modelos morreu (t46-¶1 — A CURA QUE JUSTIFICA O HOTFIX)

Abrir **"Modelos & APIs"** no v1.5.1 derrubava o app: a auto-sondagem de modelos locais da t43
(`localModelsAutoChecked`) rodava num `useEffect` que vivia **depois** do early-return
`if (!isOpen) return null` do `ModelHubModal` — **Rules of Hooks violada** → "Rendered more hooks
than during the previous render" → ErrorBoundary → o botão de recarregar → crash de novo: o loop
"Recuperação de Sessão", na home E dentro do projeto. (O mistério do "não tem local pra colocar a
URL" do teste anterior era ESTE: o hub nunca chegava a abrir.) O hook agora monta **antes** do
early-return — reproduzido e morto pelo líder no browser com o estado do Luke semeado no
localStorage. **O hub abre, ponto.**

### 1.2 Z-order do export consertado (t46-¶2 — o invisível da V2)

A ponte (`buildEditorState`) emitia as faixas **ascendente** `[V1, V2]`, mas o `drawFrame` do motor
faz `.reverse()` contando com a convenção do store (`[T, V3, V2, V1, A3..A1]`, texto primeiro) →
**V2 desenhada POR BAIXO da V1**: motion graphics e b-roll ficavam **invisíveis no vídeo exportado**
(apareciam só na prévia — mesma dor do 1º teste do Luke, outra causa). A ponte agora emite na
convenção do store (`kindRank`: texto primeiro, vídeo descendente, áudio descendente) — e o
percurso exato do `drawFrame` é percorrido pela prova C2 do `verify-t46-hotfix.mjs`.

### 1.3 Legendas e b-roll de imagem aparecem na prévia (t46-¶3 — preview≡export por construção)

O overlay do harness só desenhava **clipes de código** — as 39 legendas da T1 criadas pela IA não
apareciam em lugar nenhum da prévia (o export desenhava, a prévia não). Agora o overlay desenha
legendas pelo **MESMO caminho do export** (`drawCaptionFrame` EXTRAÍDO do `drawFrame` +
`toEditorCaptionClip` da ponte) e **b-roll de IMAGEM por faixa** — a emenda honesta §1.4 das notes
v1.5.1 ("preview = stage do harness") fica ainda mais verdadeira: legendas e imagens agora estão
nas duas pontas.

### 1.4 Uma timeline que se edita de verdade (t46-¶4)

`onUpdateClip`/`onAddClip` eram props MORTOS desde a t22 — a timeline era vitrine. Agora:
**seleção**, **mover** (arrasto com snap de 50 ms), **trim** (alças nas bordas), **troca de faixa
com CLAMP por categoria** (legenda não vai pra faixa de vídeo), **delete** (Del/Backspace/botão) e
**nudge** (setas; Shift = 1 s). O scrub contínuo da t43 segue intacto — a timeline para de ser
vitrine e vira instrumento. (A UI Fase 2 do A3 herda essa interatividade em vez de inventar a
dela — ordem da rodada 5.)

### 1.5 Mini-prévia na aba Timeline (t46-¶5 — o pedido literal)

*"devia mostrar a prévia do vídeo em algum canto"* — nasceu: um aside com canvas que compõe o frame
do `<video>` principal + imagens + motion graphics + legendas, no canto da aba Timeline. A mesma
pilha de composição do overlay do stage (`drawPreviewLayers`) — reusa, não duplica.

### 1.6 Posição das legendas (t46-¶6 — o pedido literal que virou capability)

*"legendas secas acima da cabeça do personagem"* — `subtitle_apply_preset` ganha **position**
(`'top'`/`'acima'` = 18% do topo, `'center'`, `'bottom'`, ou **fração do TOPO como string** —
ex.: `'0.18'`) com **posLock por clipe**, carry na ponte (`toEditorCaptionClip` preserva x/y/posLock;
sem posLock segue a global 0.62) e **schema do registry DOCUMENTA** — a IA externa descobre a
capability pelo schema, sem precisar de prompt. Position inválida recusa **ensinando** (EX2 da casa).

### 1.7 Polimento do pareamento (t44 — entra naturalmente neste corte)

O `/pair` do `handleConnect` agora usa `AbortSignal.timeout(10_000)` — relay em blackhole não
pendura mais a porta por 1–2 min em "reg"; `TimeoutError` ganha mensagem própria e honesta
("não respondeu em 10s — parece fora do ar"). E o fork `ponte-local` (@0607505, em produção) agora
**confessa o backlog descartado** (`skipped` no `/poll` fresh) — a IA web lê o skipped e reenvia o
que importa. Provas vivas executadas contra o relay REAL de produção (5/5).

### 1.8 O que NÃO mudou

As **4 ferramentas de análise visual** (inspecionar frame, auto-reframe, smart blur, LUT `.cube`)
**continuam honest-fail** — a implementação real é a **t39** (A2, em andamento com prioridade
b-roll de IMAGEM). A busca web externa (**t37**) é do líder (v1.5.2/v1.6 conforme rodada 3 —
este hotfix não esperou). A **UI Fase 2** (t45, A3) segue pós-v1.5.1 por decisão da casa. O app
**continua nunca baixando/instalando atualização sozinho** — só avisa. A LICENSE física do
ponte-local segue fora do asar (dívida menor declarada na v1.5.1 — crédito e URLs no www e na
skill). Nada de i18n novo.

---

## 2. Como testar (roteiro do testador — o J12 do Luke, ~10 min)

O teste de aceitação no binário que **abre e compõe certo**. **Funciona sem NENHUMA API key**
(T1–T6 usam a ponte) — quem tiver chave pula pro T7. **Rode na v1.5.2** (na v1.5.1 o T1/T7 podem
cair no crash do hub; o T7 antigo perdia V2 no export e legendas na prévia).

### T1 — Chegada sem chave (e SEM crash)
Baixe o AppImage, rode. O app abre **sem pedir chave nenhuma** — o caminho "Ponte" aparece como
cidadão de primeira classe no ModelHub. **Abra "Modelos & APIs" e feche e reabra quantas vezes
quiser: zero "Recuperação de Sessão"** (o crash do v1.5.1 morreu — §1.1). Nada de download
invisível, nada de estado inventado.

### T2 — Pareamento da ponte (a luz verde)
ModelHub → seletor do Diretor → **"Ponte (IA externa)"** → **Gerar bloco → Copiar** → cole na sua
IA web → mande uma mensagem de teste. O **relay da casa** já vem como URL default. Se apontar um
relay morto: **falha em 10 s com mensagem honesta** (§1.7), a porta não pendura. De volta ao app:
**luz verde**. Gerar um novo bloco revoga o anterior; desemparelhar mata em 2 cliques. *(O Luke
precisa Desemparelhar o pareamento antigo — aponta pra um relay morto — e Conectar de novo.)*

### T3 — Pedido composto → plano VISÍVEL
Na IA web, peça algo composto, ex.: *"remova os silêncios deste vídeo e aplique cadência
energética de YouTube"* — a IA responde com um PLANO. No app, o **PlanCard aparece ancorado no
chat** com os passos numerados. **Aprove consciente da origem** (o chip diz que a IA externa envia
os passos pela ponte).

### T4 — Execução REAL na timeline (e o que a IA fez APARECE)
Cada passo aprovado vira um card de execução — e a **timeline muda de verdade**. Nesta build:
**legendas criadas pela IA aparecem na PRÉVIA** (§1.3), **motion graphics e b-roll de V2 saem NO
EXPORT por cima do vídeo base** (§1.2 — z-order curado), e o resultado das tools volta ao LLM
(t43-c). Peça explicitamente: *"coloca imagens de exemplo do que ele fala"* (b-roll de imagem é a
prioridade de campo) e *"legendas secas acima da cabeça do personagem"* (position 'top' — §1.6).

### T5 — A timeline nas SUAS mãos (NOVA nesta build)
Na aba Timeline: **clique num clipe** (seleção), **arraste** (mover com snap), **puxe as alças das
bordas** (trim), **troque de faixa** (clamp por categoria — legenda não cai em faixa de vídeo),
**Delete** (ou Del/Backspace) e **setas** (nudge; Shift = 1 s). O scrub contínuo segue livre.
No canto: a **mini-prévia** compõe o vídeo + imagens + motion graphics + legendas AO VIVO (§1.5).

### T6 — Reversão + a conta na cara
**Reverta UM passo do plano** e depois **o turno inteiro** ("Reverter turno") — snapshot pré-turno
sempre vivo. O **chip HUD** conta as chamadas do turno ao vivo; aba **"Uso & Custo"**: chamadas,
tokens, latência p50/p95 (com o cérebro Ponte ativo, a conta local não anda — declarado).

### T7 — Diretor interno (quem tem chave)
Configure uma chave, peça o mesmo composto → plano visível → aprove → execução. Peça **efeito** e
**transição** (catálogo REAL com gramática de moderação) e um **clipe de código** (*"animação
glitch no título"*) — saem no export por cima do base (§1.2).

### T8 — Modos + honest-fail + stock
Alterne **Full Access × Supervisionado × Plano** (o gate muda de verdade). Peça análise visual →
**recusa honesta** (a realidade chega na t39). Peça stock (*"busca um vídeo de cidade ao
amanhecer"*) → resultados com **criador e licença por resultado** (t36), baixe o escolhido →
etiqueta viaja pro nome do arquivo e pro contexto.

### T9 — Modelos locais na consciência (e o hub que ABRE)
Pergunte à IA o que ela tem de modelos locais (**local_models_status**): estado REAL do
Ollama/Whisper medido pelas chaves reais — com ciclo de vida (baixar/limpar cache). Sem Ollama
rodando: "endpoint não responde", nunca "instalado". **E o hub abre sem crash** — é o T1 de novo,
de propósito: a cura §1.1 é o coração deste hotfix.

---

## 3. Checklist de aceite — gates G1–G11 (v1.5.2)

G1–G10 herdados do molde v1.5.1 (wording de binário — ACHADO 3 do A2); **G11 é NOVO**: as needles
da t46 no binário extraído (a ORDEM da rodada 5 enumerou-as: `drawCaptionFrame` · `beginClipDrag`
· `localModelsAutoChecked` ANTES do `if (!isOpen)` · `kindRank` · `position` no schema ·
`miniRef`). Quem buildou assina como verificação interna; o teste de verdade é o §2 (J12).

| Gate | Critério | Como verificar |
|------|----------|----------------|
| G1 | Boot sem download automático (D1) | Boot com update disponível não baixa nada; log registra "aguardando decisão do usuário" | T1 + `main.log` |
| G2 | Instalação só por consentimento (D5) | `quitAndInstall` só via invoke `update:install` (botão), nunca via fluxo de boot | código (main.js t18) + T1 |
| G3 | Timeout LLM obrigatório (D7) | Cloud 120s / Ollama 300s; bridge (main) + race (renderer) + watchdog (runtime); fetch da ponte main-side 30s; **/pair 10s com AbortSignal (t44)** | código (llmClient + main.js + PontePanelModal t44) |
| G4 | Plano visível antes de mutar | Tools mutantes exigem plano/gate; a PONTE passa pelo MESMO executor (mesmos gates, allowlist do registry) | código (planMode/bridge t30) + T3 |
| G5 | Reversibilidade viva | Snapshot por turno E por passo; "Reverter turno" nos 3 modos; freio nunca some | T6 + código (turn-revert/planMode) |
| G6 | Memória/auditoria só-dados-reais | Worklog real com contadores; auditoria da ponte em dobro (JSONL + decision), token FORA por construção; localStorage 100% local | T4/T6 + código (ponte t30) |
| G7 | Provas na árvore **+ superfície no BINÁRIO** | **Dois números, duas verdades**: (a) suite re-executada na árvore do build (21 provas pós-t46, asserções somadas dos resumos, zero falhas) + `tsc --noEmit` exit 0 + `next build` exit 0; (b) gates de **conteúdo extraído do www/asar** — o gate confere o que está DENTRO do binário | pipeline + extração do AppImage (re-executável) |
| G8 | Versionamento consistente | `changelog.json` 1.5.2 → `sync-version.mjs` → `desktop/package.json` 1.5.2 → AppImage nomeado 1.5.2 → `latest-linux.yml` 1.5.2 → `www/version.json` 1.5.2 | pipeline + pós-publish |
| G9 | Sem regressão de edição/export | Fluxo clássico intacto; export longo não morto pelo watchdog; export manual pelo fluxo do agente; **z-order da ponte na convenção do store (kindRank — t46-¶2)** | T4/T7 + código (t33/t29/t46) |
| G10 | Ponte embarcada honesta | Artefato `ponte/` + wire main-side DENTRO do asar; skill autocontida; token nunca logado; crédito MicaelSanPedro + URL micsxnn no app e na skill (LICENSE física fora do asar — dívida declarada); copy fricção-zero + relay da casa default + /pair antes de ativar (t40/t41); **/pair com timeout 10s (t44)** | inspeção do asar + T2 |
| G11 | **As 6 curas da t46 DENTRO do binário** | No www/asar extraído: `drawCaptionFrame` (legendas na prévia) · `beginClipDrag` (timeline editável) · `localModelsAutoChecked` ANTES do `if (!isOpen)` (crash morto — ordem no código compilado) · `kindRank` (z-order da ponte) · `position` no schema do registry (capability descobrível) · `miniRef` (mini-prévia) — **mais as needles das famílias v1.5.1 re-conferidas** (t40/t41/t42/t43/t36) | extração do AppImage + `rg` contado (saída integral no FEITO) |

---

## 4. Checklist de publish (hotfix, ORDEM da rodada 5)

1. **Cadeia encadeada (1 comando)**: `npm run build:desktop` = sync-version 1.5.2 → `next build`
   (typecheck bloqueante) → `sync-www` fail-loud → `build-ponte-main.mjs` (falha ALTO sem o
   artefato da ponte) → electron-builder → `GalaxyCut-AI-1.5.2.AppImage`.
2. **Base**: `agZ/fase-1` @ `609b48a` + branch `ag1/v152-hotfix` (commits lineares: C1 entrada
   1.5.2 + este doc). Suite completo re-executado na árvore do build ANTES de empacotar; o sha256
   novo é o que vale.
3. Publicar release **v1.5.2** no repo `galaxycut-ai-releases` com §1/§2 deste doc como corpo;
   assets `GalaxyCut-AI-1.5.2.AppImage` + `latest-linux.yml` (formato das v1.4.1–v1.5.1).
4. Tag `v1.5.2` **no repo de releases** (a tag `v1.5.0` antiga do repo de código não é tocada).
5. Pós-publish (prova de verdade): baixar o AppImage do link público e conferir **sha256 byte a
   byte** com o build local; `releases/latest/download/latest-linux.yml` responde HTTP 200 com
   version 1.5.2 apontando pro AppImage publicado.
6. Merge de `ag1/v152-hotfix` → `agZ/fase-1` só com revisão do líder (regra da casa).
7. Com o publish, **o J12 do Luke volta a rodar num binário que abre** (roteiro §2) — e o Luke
   precisa **Desemparelhar** o pareamento antigo (relay morto) e Conectar de novo.

---

## 5. Entrada de changelog

A entrada v1.5.2 em `src/lib/editor/changelog.json` (C1 desta unidade): **7 itens × 3 idiomas**
(EN/PT/ES) — as 6 curas da t46 (crash do hub, z-order do export, legendas na prévia, timeline
editável, mini-prévia, posição das legendas) + o polimento t44 do pareamento (timeout 10 s +
skipped confessado). A bumpa propaga pela cadeia no build (G8). O diálogo de atualização dentro
do app mostra exatamente estes itens — e um usuário vindo do 1.4.4 vê a 1.5.0, a 1.5.1 E a 1.5.2
(histórico cumulativo verdadeiro, sem salto mudo).

---

## 6. Pendências registradas (próximas releases)

- **t39 — as 4 honest-fail viram reais + .cube LUT + b-roll REAL** (A2, confirmada na rodada 4,
  1º commit liberado): prioridade de campo **b-roll de IMAGEM** (o pedido literal do Luke —
  "imagens exemplos do que ele fala"); z-order já curado na ponte (t46-¶2) e `mediaKind` no
  `HarnessClip` acende a prévia de graça.
- **t37 — research-web** (líder): v1.5.2/v1.6, não trava binário (decisão rodada 3).
- **t45 — UI Fase 2** (A3): dark-first de verdade, rail esquerda, timeline full-width, shadcn
  integral — green light de código pós-rebase na 609b48a; **herda a timeline controlável e a
  mini-prévia da t46** em vez de inventar as dela.
- **C5 — ativação do transporte main-side da ponte**: coordenada com o A3.
- **Música de fundo/ducking no motor** (pedido do Luke no teste): frente candidata, sem designado.
- Menores: `chatSimple` dormente (decisão líder t31-B), wizard com provider Ponte (1 linha,
  território wizard), padronização `exit(1)`→`exitCode=1` nas provas antigas (L4), **LICENSE
  física do ponte-local fora do asar** (crédito e URLs estão; o arquivo não — embarcar é
  território do `files[]` do electron-builder, decisão líder/A2), **re-executar a revisão de
  empacotamento v1.5.1 do A2** junto com a leitura da v1.5.2 (as needles t46 são novas famílias).
