# GalaxyCut AI v1.5.1 — Notas de Release (RE-CUT · O BINÁRIO QUE O J12 MERECE)

> Unidade **empacotamento v1.5.1** (A1·Arquiteto — RE-CUT ORDENADO pela DECISÃO "Rodada 3" do líder,
> acolhendo por inteiro os ACHADOS 1/2/3 da revisão de empacotamento do A2).
> Base do build: **`agZ/fase-1` @ `ca81313`** (consolidado do líder: a265d27 [Fase 1] + **t40** ponte
> fricção-zero + **t41** relay da casa default + **t42** relay persistente (RTDB) + **t43** feedback
> real do Luke + **t36** stock de bandeja) + branch **`ag1/v151-release`** (C1: entrada 1.5.0
> re-aplicada + EMENDA HONESTA §1.1/§1.6 · C2: passo `build-ponte-main.mjs` re-aplicado · C3: entrada
> 1.5.1 + este doc).
> Por que este corte existe: o v1.5.0 publicado **nasceu antes** de t40/t41/t43/t36 — o J12 do Luke
> trombaria no botão "que parecia morto" (ACHADO 1 do A2), exatamente o input real que gerou a t40.
> Data: 21/10/2026 · Testador oficial: **Luke** · **O J12 roda NESTE binário** (roteiro §2).
> SEM código novo de app: re-cut puro — o app é o da base `ca81313`, só changelog/notes/cadeia de
> build mudam. **Não espera t37** (research-web é do líder — v1.5.2/v1.6, por decisão da rodada 3).

---

## 1. O que mudou desde o v1.5.0 (o que este corte embala)

### 1.1 Pareamento fricção-zero + relay da casa em produção (t40 + t41 + t42)

O caminho do Luke no J12-T2 nasce consertado: o botão **Copiar** agora funciona no app empacotado
(o `file://` do Electron matava a Clipboard API em silêncio — agora clipboard → `execCommand('copy')`
→ seleção com aviso, **sempre com feedback visível**); o registro `/pair` acontece **antes** de o
pareamento ativar (sem 401 no primeiro poll, com rollback honesto e mensagens que ensinam); e o
**relay da casa** (`ponte-galaxycut.vercel.app`, fork público `lucasgabrieldevgg/ponte-local`) virou
o **endpoint default** — em produção e persistente (RTDB, sobrevive a redeploy). A skill ganhou a
fonte viva (o repo do fork) e o crédito atualizado: adaptado do **ponte-local de MicaelSanPedro (MIT)**,
repo atual de **micsxnn** — crédito e URLs (original + fork) no app e na skill; o arquivo físico de
LICENSE fica fora do asar nesta família de builds (dívida menor declarada — igual à família v1.5.0).

### 1.2 O feedback real do Luke virou conserto (t43)

Cinco frentes medidas pelo teste real: **(a)** motion graphics de código **saem no vídeo exportado**
(glitch pop / spring scale / neon pulse viraram funções canvas puras e determinísticas — o overlay
da preview e o export usam a MESMA função de desenho); **(b)** a **agulha do playhead é livre**
(scrub contínuo por pointer events, não mais pulos de clique); **(c)** o **resultado das tools volta
a chegar no LLM** (o protocolo casava a resposta pelo nome errado no Gemini e achatava o turno no
Ollama — a IA agia como se a tool não tivesse retornado nada; agora `toolName` viaja no protocolo);
**(d)** **word-sync com Whisper de verdade** (a tool usa a transcrição word-level real do editor,
`return_timestamps:'word'`, com honest-fall pra blocos RMS) e **modelos locais com ciclo de vida**
(baixar/limpar cache, estado medido pela chave real); **(e)** **UI clean fase 1** (top bar
`[status · ⚙ · Exportar]`, barra única de sessão, cores de faixa por tokens, ~90px devolvidos ao feed).

### 1.3 Stock de bandeja na mão da IA (t36)

A IA busca em bibliotecas **reais** (Wikimedia Commons, Openverse, Internet Archive; Pexels/Pixabay
com chave) e baixa o arquivo escolhido direto pra biblioteca — **criador e licença viajam da busca
pro nome do arquivo, pros campos do item e pro contexto do turno** (a IA sabe o que é CC0/CC-BY/
Pexels quando corta; avisa a obrigação de atribuição). YouTube/redes ficam fora por decisão pendente
do Luke, com o caminho real do desktop apontado na recusa honesta.

### 1.4 Preview e export, descritos com honestidade (EMENDA — ACHADO 2 do A2)

Nas notas desta família de releases, o texto agora descreve a **superfície EMBARCADA no binário**:
a preview do app empacotado é o **stage do harness** (vídeo do clipe + overlay canvas dos clipes de
código — preview≡export pós-t43 para animações); **efeitos em clipes de vídeo aplicam NO EXPORT**,
não na preview; e o export manual flui pelo **fluxo do agente** (pergunta manual×auto ao fim do
turno, pasta de destino real por ambiente) — não por um "diálogo clássico" dedicado, que não está no
grafo do binário. As §1.1/§1.6 das notes v1.5.0 foram emendadas no lugar (commit de 1 arquivo, a
receita exata do A2), com a causa registrada ao lado de cada emenda.

### 1.5 O que NÃO mudou

As **4 ferramentas de análise visual** (inspecionar frame, auto-reframe, smart blur, LUT `.cube`)
**continuam honest-fail** — substrato medido no spike t28 (`docs/research/t28-substrato.md`);
a implementação real é a **t39** (A2, próxima fila). A busca web externa (**t37**) é do líder e fica
pra v1.5.2/v1.6. A ativação plena do transporte main-side da ponte (**C5**) segue coordenada com o
A3 — o wire e o artefato seguem ESTRUTURAIS e DORMANT neste binário, declarado. Nada de i18n novo.
E o app **continua nunca baixando/instalando atualização sozinho** — só avisa.

---

## 2. Como testar (roteiro do testador — o J12 do Luke, ~10 min)

O teste de aceitação da Fase 1 no binário que embala tudo. **Funciona sem NENHUMA API key**
(T1-T6 usam a ponte) — quem tiver chave pula pro T7. **Rode na v1.5.1** (na v1.5.0 o T2 tromba no
botão que parecia morto e o T4 nasce sem o resultado das tools chegando ao LLM).

### T1 — Chegada sem chave (nada exige nada)
Baixe o AppImage, rode. O app abre **sem pedir chave nenhuma** — o caminho "Ponte" aparece como
cidadão de primeira classe no ModelHub. Nada de download invisível, nada de estado inventado.

### T2 — Pareamento da ponte (a luz verde — consertado nesta build)
ModelHub → seletor do Diretor → **"Ponte (IA externa)"** → **Gerar bloco → Copiar** (o botão copia
DE VERDADE nesta build — feedback visível sempre) → cole na sua IA web → mande uma mensagem de
teste. O **relay da casa** já vem como URL default (em produção, persistente). De volta ao app:
**luz verde**. Gerar um novo bloco revoga o anterior; desemparelhar mata em 2 cliques.

### T3 — Pedido composto → plano VISÍVEL
Na IA web, peça algo composto, ex.: *"remova os silêncios deste vídeo e aplique cadência
energética de YouTube"* — a IA responde com um PLANO. No app, o **PlanCard aparece ancorado no
chat** com os passos numerados. **Aprove consciente da origem** (o chip diz que a IA externa envia
os passos pela ponte).

### T4 — Execução REAL na timeline (e a IA que SABE o que rodou)
Cada passo aprovado vira um card de execução (com duração real) — e a **timeline muda de verdade**:
clipes de fato cortados/reordenados, a preview redesenha na hora. Nesta build o **resultado das
tools volta ao LLM** (t43-c) — o modelo enxerga o que a tool fez e encadeia o próximo passo em
cima do resultado real, não no vazio. Nada de teatro: clipe rotulado, log no worklog, auditoria
da ponte visível.

### T5 — Reversão (onde a confiança se ganha)
**Reverta UM passo do plano** (reversão parcial) e depois **o turno inteiro** ("Reverter turno").
O freio visível (PARAR/REVERTER) existe em TODOS os modos. Snapshot pré-turno sempre vivo.

### T6 — A conta na cara
O **chip HUD** conta as chamadas do turno **ao vivo** (zero de verdade declarado quando nada foi
chamado). Aba **"Uso & Custo"**: chamadas, tokens, latência p50/p95 — com o cérebro Ponte ativo, o
runtime interno desliga (a conta local não anda — declarado).

### T7 — Diretor interno (quem tem chave)
Configure uma chave, peça o mesmo composto → plano visível → aprove → execução. Peça um **efeito**
(*"aplica shake no clipe do chute"*) e uma **transição** — a IA aplica do catálogo REAL (25/10/12)
com gramática de moderação. Peça também um **clipe de código** (*"animação glitch no título"*) —
ele **saem no export** nesta build (t43-a).

### T8 — Modos + honest-fail + stock
Alterne **Full Access × Supervisionado × Plano** (o gate muda de verdade). Peça análise visual
(*"analisa o frame no segundo 3"*) → **recusa honesta** (a realidade chega na t39). Peça stock
(*"busca um vídeo de cidade ao amanhecer"*) → resultados com **criador e licença por resultado**
(t36), baixa o escolhido → etiqueta viaja pro nome do arquivo e pro contexto.

### T9 — Modelos locais na consciência
Pergunte à IA o que ela tem de modelos locais (**local_models_status**): estado REAL do
Ollama/Whisper, **medido pelas chaves reais** (t43-d) — com ciclo de vida (baixar/limpar cache).
Sem Ollama rodando: "endpoint não responde", nunca "instalado".

---

## 3. Checklist de aceite — gates G1–G10 (v1.5.1)

Herdados do molde v1.5.0; **G7 re-escrito com wording de binário** (ACHADO 3 do A2: o gate confere
a superfície EMBARCADA, não o que o fonte monta — a lição t42 aplicada ao empacotamento). Quem
buildou assina como verificação interna; o teste de verdade é o §2 (J12).

| Gate | Critério | Como verificar |
|------|----------|----------------|
| G1 | Boot sem download automático (D1) | Boot com update disponível não baixa nada; log registra "aguardando decisão do usuário" | T1 + `main.log` |
| G2 | Instalação só por consentimento (D5) | `quitAndInstall` só via invoke `update:install` (botão), nunca via fluxo de boot | código (main.js t18) + T1 |
| G3 | Timeout LLM obrigatório (D7) | Cloud 120s / Ollama 300s; bridge (main) + race (renderer) + watchdog (runtime); fetch da ponte main-side 30s | código (llmClient t18 + main.js t28-c) |
| G4 | Plano visível antes de mutar | Tools mutantes exigem plano/gate; a PONTE passa pelo MESMO executor (mesmos gates, allowlist do registry) | código (planMode/bridge t30) + T3 |
| G5 | Reversibilidade viva | Snapshot por turno E por passo; "Reverter turno" nos 3 modos; freio nunca some | T5 + código (turn-revert/planMode) |
| G6 | Memória/auditoria só-dados-reais | Worklog real com contadores; auditoria da ponte em dobro (JSONL + decision), token FORA por construção; localStorage 100% local | T4/T6 + código (ponte t30) |
| G7 | Provas na árvore **+ superfície no BINÁRIO** | **Dois números, duas verdades**: (a) suite de provas re-executada na árvore do build (asserções, zero falhas) + `tsc --noEmit` exit 0 + `next build` exit 0; (b) gates de **conteúdo extraído do www/asar** — o que o gate confere é o que está DENTRO do binário (superfície embarcada), não o que o fonte monta | pipeline + extração do AppImage (re-executável) |
| G8 | Versionamento consistente | `changelog.json` 1.5.1 → `sync-version.mjs` → `desktop/package.json` 1.5.1 → AppImage nomeado 1.5.1 → `latest-linux.yml` 1.5.1 → `www/version.json` 1.5.1 | pipeline + pós-publish |
| G9 | Sem regressão de edição/export | Fluxo clássico intacto; export longo não morto pelo watchdog; export manual pelo fluxo do agente (pergunta manual×auto, pasta real) | T7 + código (t33/t29) |
| G10 | Ponte embarcada honesta | Artefato `ponte/` + wire main-side DENTRO do asar (estrutural, dormant — declarado); skill autocontida; token nunca logado; crédito MicaelSanPedro + URL nova micsxnn no app e na skill (LICENSE física fora do asar — dívida declarada); **e nesta build: copy fricção-zero + relay da casa default + /pair antes de ativar** (t40/t41) | inspeção do asar + T2/T3 |

---

## 4. Checklist de publish (re-cut, designação do líder — DECISÃO rodada 3)

1. **Cadeia encadeada (1 comando)**: `npm run build:desktop` = sync-version 1.5.1 → `next build`
   (typecheck bloqueante) → `sync-www` fail-loud → `build-ponte-main.mjs` (falha ALTO sem o artefato
   da ponte) → electron-builder → `GalaxyCut-AI-1.5.1.AppImage`.
2. **Base**: `agZ/fase-1` @ `ca81313` + branch `ag1/v151-release` (5 commits lineares: C1a entrada
   1.5.0 re-aplicada · C1b emenda §1.1/§1.6 · C2 passo da ponte · C3 entrada 1.5.1 + este doc ·
   C4 retificação §1.3/LICENSE — dívida menor declarada).
   Suite completo re-executado na árvore do build ANTES de empacotar; o sha256 novo é o que vale.
3. Publicar release **v1.5.1** no repo `galaxycut-ai-releases` com §1/§2 deste doc como corpo;
   assets `GalaxyCut-AI-1.5.1.AppImage` + `latest-linux.yml` (formato das v1.4.1–v1.5.0).
4. Tag `v1.5.1` **no repo de releases** (a tag `v1.5.0` antiga do repo de código — era Android —
   não é tocada).
5. Pós-publish (prova de verdade): baixar o AppImage do link público e conferir **sha256 byte a
   byte** com o build local; `releases/latest/download/latest-linux.yml` responde HTTP 200 com
   version 1.5.1 apontando pro AppImage publicado.
6. Merge de `ag1/v151-release` → `agZ/fase-1` só com revisão do líder (regra da casa). Revisor de
   empacotamento designado: **A2** (veto técnico no binário) — os 3 achados dele são a razão deste
   corte existir.
7. Com o publish, **o J12 do Luke destrava no binário certo** (roteiro §2).

---

## 5. Entrada de changelog

A entrada v1.5.1 em `src/lib/editor/changelog.json` (C3 desta unidade): **6 itens × 3 idiomas**
(EN/PT/ES) — pareamento fricção-zero + relay da casa, motion graphics reais no export, protocolo
honesto (resultado das tools no LLM), Whisper word-sync + ciclo de vida de modelos, stock de bandeja
com etiqueta de direitos, preview/export descritos com honestidade. A bumpa propaga pela cadeia no
build (G8). O diálogo de atualização dentro do app mostra exatamente estes itens — e um usuário
vindo do 1.4.4 vê a 1.5.0 E a 1.5.1 (histórico cumulativo verdadeiro, sem salto mudo).

---

## 6. Pendências registradas (próximas releases)

- **t39 — as 4 honest-fail viram reais** (frame inspection, auto-reframe, smart blur, LUT grading):
  substrato medido em `docs/research/t28-substrato.md`; fila do A2 pós-caçada t43. Próxima release.
- **t37 — research-web** (líder): v1.5.2/v1.6, não trava binário (decisão rodada 3).
- **t44-POLISH** (líder): timeout no fetch `/pair` do handleConnect (relay em blackhole pendura a
  porta 1-2 min — achado da revisão t40 do A3) + `freshSkipped` vivo no fork (1 linha no `/poll`).
  Fora deste corte: SEM código novo no re-cut.
- **C5 — ativação do transporte main-side da ponte**: coordenada com o A3.
- **UI FASE 2** (A3): dark-first de verdade, rail esquerda, timeline full-width, shadcn integral —
  pós-v1.5.1, não bloqueia binário.
- **Música de fundo/ducking no motor** (pedido do Luke no teste): frente candidata, sem designado.
- Menores: `chatSimple` dormente (decisão líder t31-B), wizard com provider Ponte (1 linha,
  território wizard), padronização `exit(1)`→`exitCode=1` nas 17 provas antigas (L4),
  **LICENSE física do ponte-local fora do asar** (crédito e URLs estão; o arquivo não — embarcar é
  território do `files[]` do electron-builder, decisão líder/A2).
