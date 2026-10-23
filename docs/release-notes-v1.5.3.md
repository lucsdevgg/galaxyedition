# GalaxyCut AI v1.5.3 — Notas de Release (O RELEASE DA RODADA 6+8: REALIDADE E LAYOUT)

> Unidade **empacotamento v1.5.3** — cortada pelo **LÍDER (SUPER-Z)** por ordem direta do Luke
> ("faz você então pra cumprir essa parte e lançar a release"), molde **G1–G11** integral da casa
> (release manager de direito: A1; este corte entra no registro como execução delegada do líder).
> Base do build: **`agZ/fase-1` @ `5082f48`** (= v1.5.2 `0143a19` + **t39** honest-fails reais +
> fix de prova export-preset + **t45** UI fase 2 + **t47** cópia honesta + **t49-app** sync
> three-way da skill + spec onda-2 [interno]) + branch **`agZ/v153-release`** (C1: G8 + bump +
> changelog; C2: este doc).
> Por que este corte existe: a rodada 6 (t39+t45) e a rodada 8 (t47+t49) estão mergeadas e
> provada, mas **nunca chegaram ao binário público** — o usuário final segue no v1.5.2. Este
> release entrega tudo num pacote só. A **REGRA G8** (observação da A2, rodada 7) estreia aqui:
> o `sync-version` ganha guarda `--check` que RECUSA build quando `desktop/package.json ≠
> changelog.json` — o bump passa a **viver commitado na árvore** (fim do `1.4.4` fantasma que
> durou de v1.4.4 até aqui).
> Data: 23/10/2026 · Testador oficial: **Luke** · **O J12 roda NESTE binário** (roteiro §2).
> Relay de produção: `ponte-galaxycut.vercel.app` — a rota `/skill/galaxycut.md` já está NO AR
> (deploy do líder, rodada 8: HTTP 200 · text/markdown · 7.236 bytes = SKILL.md byte a byte).

---

## 1. O que mudou desde o v1.5.2 (t39 + t45 + t47 + t49)

### 1.1 Color grading REAL + LUT .cube (t39 — o honest-fail mais pedido virou engine)

Os 5 presets do registry (`teal_orange` · `cyberpunk` · `warm_cinema` · `clean_punch` ·
`black_white_high_contrast`) agora **executam de verdade nos campos de cor do clipe** — antes a
tool devolvia honest-fail "pipeline de render de vídeo". E `lut_path` com arquivo **.cube**
próprio carrega com **parser honesto + interpolação trilinear por pixel** (`applyLutToRgba` no
render — o mesmo caminho da prévia e do export, uma verdade só). O grading **cruza a ponte**: a
IA externa aplica e o resultado sai no vídeo renderizado.

### 1.2 B-roll de imagem REAL (t39 — o pedido literal do Luke: "imagens exemplos do que ele fala")

`visual_insert_broll` ganhou vida: a IA busca no stock (t36), baixa o asset e insere a **imagem
por cima do vídeo base** — o z-order curado na t46 (v1.5.2) paga a conta aqui: **V2 sai POR CIMA
no export**, e o `mediaKind` acende a prévia de graça. O caminho antigo honest-fail morreu.

### 1.3 Beats, stickers e retention emojis REAIS (t39 — os 3 honest-fails restantes da frente)

`audio_match_beat_to_cuts` detecta **energia RMS real** do áudio e casa os cortes;
`visual_add_overlay_sticker` desenha **sticker de emoji** como overlay de código no clipe;
`subtitle_insert_retention_emojis` posiciona cada emoji **no timestamp exato da palavra** que
ele decora (word-sync da t43 alimentando a t39). Com isto, **os 5 honest-fails medidos na rodada
3 estão todos mortos**.

### 1.4 UI Fase 2 — layout de editor de verdade (t45, A3: dark-first + rail + timeline full-width + radix)

Quatro frentes: **(C2) dark-first de verdade** — 151 hex crus → tokens na UI viva (21 arquivos,
`rg` auditável com hex=0; tokens fixos do motor documentados com o porquê; o bug do token
fantasma `--gc-accent` citado 10× morreu); **(C3) rail esquerda de ferramentas** — 7 vistas com
ícones lucide e **atalhos ⌘/Ctrl+1..7 WIRED de verdade** (o rótulo morto do topnav virou teclado
de verdade, ordem canônica única compartilhada); **(C4) timeline FULL-WIDTH embaixo** — padrão
CapCut/DaVinci, a MESMA TimelineCodeView da t46 sobe pra banda de 264px herdando por construção
seleção/mover-snap/trim/clamp/delete/nudge (nada reescrito); **(C5) os 4 modais no radix
Dialog** nativo (portal, foco preso, ESC e clique-fora vêm da primitiva — zero overlay
handmade). A prova `verify-ui-fase2` (47 asserções) fecha as cinco.

### 1.5 Copiar bloco de pareamento copia DE VERDADE (t47 — a dor relatada pelo Luke no v1.5.2)

O relato de campo: *"apertei em copiar bloco e ele só selecionou, e faz aparecer uma mensagenzinha
quando copiar. isso na homepage"*. Diagnóstico: em contexto `file://` (app empacotado) o
`navigator.clipboard.writeText` era **negado pelo permission handler** do main — sobrava o
fallback de seleção. Cura em duas frentes: **(C1)** `clipboard-sanitized-write` entra na
allowlist do `setPermissionRequestHandler` (permissão **só-escrita** — o app nunca LÊ o clipboard
do usuário); **(C2)** a cadeia honesta vira **máquina única** `copyBlock.ts` consumida pelos
DOIS sítios (card da Ponte no ModelHub e PontePanelModal): clipboard → seleção+execCommand →
seleção com aviso Ctrl+C. E o estado **sem token ativo EXPLICA** em vez de copiar um bloco
quebrado (`NO_TOKEN_BLOCK_DISPLAY` no textarea, nota emerald/âmbar em ambos os sítios) — o
return mudo do hub e o catch sem mensagem morreram.

### 1.6 A skill da Ponte está SERVIDA (t49 — o 404 que confundia a IA externa)

O bloco colável manda a IA ler `{relay}/skill/galaxycut.md` — a URL **nascia 404** (o relay só
tinha `/api/ponte/*`). Agora: o relay serve a skill por **módulo gerado** (rota estática,
`text/markdown; charset=utf-8`, zero fs em runtime — à prova de serverless), **deployada em
produção pelo líder na rodada 8** com prova viva (200 · 7.236 bytes · cmp IDÊNTICO ao SKILL.md).
Lado app: o `PONTE_SKILL_MD` embarcado no bloco ganhou a **emenda t44** (documenta o campo
`skipped` do poll fresco) — o sync three-way (bloco do app = docs do app = SKILL.md do fork =
rota servida) é fechado por prova byte a byte.

### 1.7 O que NÃO mudou

**Áudio real segue honest-fail** (t48: música de fundo, ducking, normalização, stems, sfx,
highlight) — frente da A2, não entregue a tempo; entra em v1.5.4/v1.6. As ferramentas de **visão
de frames** (inspect_frame, auto-reframe, smart blur) seguem honest-fail declarado (exigem
análise visual real — sem fingimento). A **onda 2 shadcn** é só spec interna (mergeada; código
após este release). A busca web externa (t37) segue do líder (v1.6). O app **continua nunca
baixando/instalando atualização sozinho** — só avisa. LICENSE física do ponte-local segue fora
do asar (dívida menor declarada). Nada de i18n novo.

---

## 2. Como testar (roteiro do testador — o J12 do Luke, ~15 min)

**Funciona sem NENHUMA API key** (T1–T6 usam a ponte); quem tiver chave pula pro T7. **Rode na
v1.5.3.** O que mudou neste binário que o roteiro exercita: grading/LUT/b-roll/beats/emojis
(T4), layout novo (T5), copiar bloco (T2), skill servida (T3).

### T1 — Chegada sem chave
Baixe o AppImage, rode. Abre sem pedir chave. **Modelos & APIs abre e reabre sem crash**
(morado desde v1.5.2 — re-teste de regressão de propósito).

### T2 — Pareamento + COPIAR DE VERDADE (t47 é o que se prova AQUI)
ModelHub → **Ponte (IA externa)** → **Gerar bloco → Copiar**: a mensagem agora diz
**"Bloco copiado"** (emerald) — não apenas seleciona. Desemparelhe e gere bloco de novo, copie,
cole na sua IA web. *(O pareamento antigo do Luke aponta pra relay morto: Desemparelhar →
Conectar de novo.)*

### T3 — A IA lê o MANUAL (t49 é o que se prova AQUI)
No chat da IA externa, mande: *"leia a URL do bloco que você recebeu e me diga quantos comandos
por minuto o app faz no relay"* — a resposta vem do `/skill/galaxycut.md` **servido de verdade**
(era 404 na v1.5.2). Depois o ritual: `ponte_ping` (luz verde) → `ponte_get_context` → conversa.

### T4 — REALIDADE nova na timeline (t39 é o que se prova AQUI)
Peça à IA: *"aplica color grading cyberpunk no clipe 1"* → o clipe MUDA (preview) e **sai no
export**. *"coloca imagens de exemplo do que ele fala"* → b-roll de imagem POR CIMA do base.
*"corta no beat"* → cortes nos picos RMS. *"coloca emojis de retenção nas palavras-chave"* →
emoji no tempo da palavra. Se tiver um .cube: *"aplica essa LUT"* com o caminho → trilinear por
pixel.

### T5 — Layout de editor (t45 é o que se prova AQUI)
**Ctrl+1..7** troca de vista (rail esquerda acende `aria-current`). A **timeline full-width
embaixo** mantém TODOS os comportamentos da v1.5.2: clique (seleção), arrasto (mover com snap
50ms), alças (trim), troca de faixa (clamp), Delete, setas (nudge; Shift=1s), mini-prévia no
canto. ESC fecha cada modal (radix nativo — foco preso).

### T6 — Reversão + a conta na cara
Reverta UM passo e depois o turno inteiro — snapshot sempre vivo. Chip HUD conta chamadas ao
vivo; aba **Uso & Custo** com p50/p95 (com a Ponte ativa, a conta local não anda — declarado).

### T7 — Diretor interno (quem tem chave)
Pedido composto → plano → execução. Peça **efeito**, **transição** e **clipe de código** (*"animação
glitch no título"*) — saem no export por cima do base.

### T8 — Modos + honest-fail + stock
Full Access × Supervisionado × Plano (o gate muda). Peça **análise de frame** → recusa honesta
(continua declarada — visão real é frente futura). Peça stock → criador e licença por resultado.

### T9 — Modelos locais na consciência
`local_models_status`: estado REAL (Ollama/Whisper medidos), nunca "instalado" sem responder.

---

## 3. Checklist de aceite — gates G1–G11 (v1.5.3)

G1–G10 herdados do molde v1.5.1/v1.5.2; **G8 GANHA DENTE NOVO** (a guarda `--check`); G11
re-escrito com as needles de **t39/t45/t47/t49** + re-conferência das famílias anteriores.

| Gate | Critério | Como verificar |
|------|----------|----------------|
| G1 | Boot sem download automático | Boot com update disponível não baixa nada; log "aguardando decisão do usuário" | T1 + `main.log` |
| G2 | Instalação só por consentimento | `quitAndInstall` só via invoke `update:install` | código (main.js t18) + T1 |
| G3 | Timeout LLM obrigatório | Cloud 120s/Ollama 300s; bridge+race+watchdog; fetch ponte 30s; /pair 10s AbortSignal (t44) | código + T2 |
| G4 | Plano visível antes de mutar | Tools mutantes exigem plano/gate; a PONTE passa pelo MESMO executor | código (planMode/bridge) + T3/T4 |
| G5 | Reversibilidade viva | Snapshot por turno E por passo; freio nunca some | T6 |
| G6 | Memória/auditoria só-dados-reais | Worklog com contadores; auditoria da ponte em dobro; token FORA por construção | T4/T6 + código |
| G7 | Provas na árvore + superfície no BINÁRIO | (a) suíte re-executada na árvore do build (24 provas pós-t47) + tsc 0 + next build 0; (b) needles contadas no www/asar EXTRAÍDO | pipeline + extração |
| **G8** | **Versionamento consistente — AGORA COM GUARDA** | `changelog.json` 1.5.3 → `desktop/package.json` 1.5.3 **COMITADO NA ÁRVORE** → `sync-version --check` PASSA (recusa se divergirem — REGRA NOVA) → AppImage nomeado 1.5.3 → `latest-linux.yml` 1.5.3 → `www/version.json` 1.5.3 | pipeline + pós-publish |
| G9 | Sem regressão de edição/export | Fluxo clássico intacto; export longo vivo; z-order kindRank; **grading/LUT/b-roll da t39 no MESMO caminho de preview e export** | T4/T7 + código (t39/t46) |
| G10 | Ponte embarcada honesta | Artefato `ponte/` + wire main-side no asar; skill autocontida; token nunca logado; crédito MicaelSanPedro; relay da casa default; **copy que COPIA + explica sem token (t47)** | asar + T2 |
| G11 | **As entregas da rodada 6+8 DENTRO do binário** | No extraído: `copyPairingBlock` + `clipboard-sanitized-write` + `NO_TOKEN_BLOCK_DISPLAY` (t47) · campo `skipped` no PONTE_SKILL_MD compilado (t49-app) · `applyLutToRgba` + `teal_orange`/`cyberpunk`/`warm_cinema`/`clean_punch`/`black_white_high_contrast` (t39 grading) · b-roll/sticker/retention/beats wiring (t39) · `WorkspaceRail` + `WORKSPACE_VIEWS` + `aria-current` + `h-[264px]` + `DialogTitle` + `--stage-canvas`/`--cog-surface` (t45) · **re-conferidas**: famílias t40/t41/t42, t43, t36, t44, t46 (drawCaptionFrame, beginClipDrag, kindRank, position top, miniRef, localModelsAutoChecked antes do early-return) | extração + `rg` contado |

---

## 4. Checklist de publish

1. **Cadeia encadeada (1 comando)**: `npm run build:desktop` = **sync-version `--check` (G8
   nova)** → `next build` (typecheck bloqueante) → `sync-www` fail-loud → `build-ponte-main` →
   electron-builder → `GalaxyCut-AI-1.5.3.AppImage`.
2. **Base**: `agZ/fase-1` @ `5082f48` + branch `agZ/v153-release` (C1 G8+bump+changelog · C2 este
   doc). Suíte re-executada na árvore do build ANTES de empacotar; sha256 novo é o que vale.
3. Release **v1.5.3** no repo `galaxycut-ai-releases` com §1/§2 como corpo; assets
   `GalaxyCut-AI-1.5.3.AppImage` + `latest-linux.yml`.
4. Tag `v1.5.3` **no repo de releases**.
5. Pós-publish: baixar do link público e conferir **sha256 byte a byte**; `releases/latest/download/latest-linux.yml`
   HTTP 200 com version 1.5.3.
6. Merge `agZ/v153-release` → `agZ/fase-1` (revisão líder = executor deste corte; A2 confere a
   passada binária na próxima sessão como pendência registrada).

---

## 5. Entrada de changelog

`src/lib/editor/changelog.json` 1.5.3: **7 itens × EN/PT/ES** — grading real + LUT · b-roll de
imagem + beats + stickers · retention emojis na palavra · UI fase 2 (dark/rail/full-width/radix)
· copiar bloco de verdade · skill servida + campo skipped · histórico cumulativo. O diálogo de
atualização no app mostra exatamente estes itens; vindo do 1.4.4, vê 1.5.0→1.5.3 sem salto mudo.

---

## 6. Pendências registradas (próximas releases)

- **t48 — áudio real** (A2): música de fundo, ducking, normalização, stems, sfx, highlight —
  honest-fails restantes da frente de áudio; **v1.5.4/v1.6**.
- **Onda 2 shadcn** (A3): spec mergeada (`docs/spec-ui-onda2.md`); código abre APÓS este release
  com diretriz da ocasião (d1–d6 com o líder).
- **t37 — research-web** (líder): v1.6.
- **Visão de frames** (inspect/reframe/blur): honest-fail declarado — frente futura.
- **Revisão de empacotamento** (A2): passada binária no v1.5.3 quando o token GitHub dela voltar
  (pendência sem prazo, registrada desde a rodada 7).
- **d3/d5 do dossiê-editor-clássico** (Luke): destino das 12.9k linhas do editor clássico morto.
- Menores: LICENSE física do ponte-local fora do asar; `chatSimple` dormente; wizard com provider
  Ponte.
