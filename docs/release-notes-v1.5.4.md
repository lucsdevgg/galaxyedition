# GalaxyCut AI v1.5.4 — Notas de Release (O RELEASE DA CURA DO RACE DA PONTE)

> Unidade **empacotamento v1.5.4** — cortada pela **IA-web (modo ponte)** por ordem direta do Luke
> ("você tem que fazer um commit de versão pra eu atualizar no app e eu testar"), molde **G1–G11**
> integral da casa + **REGRA G8** (bump commitado, estreada na v1.5.3).
> Base do build: **`agZ/fase-1` @ `09a8fde`** (= v1.5.3 `5c59e19` + **merge do
> `agZ/t47-ponte-race` @ `a0c1e53`**, a cura do race do 1º poll) + branch
> **`agZ/v154-release`** (C1: bump 1.5.4 + changelog 5×3; C2: este doc).
> Nota de numeração: o **t47 da v1.5.3** foi o clipboard (cópia honesta do bloco). O branch deste
> fix chama-se `t47-ponte-race` por escolha da sessão que o cortou — **é outro trabalho**; onde
> este doc diz "a cura do race", leia "o merge `09a8fde`", sem relação com o t47 da v1.5.3.
> Por que este release existe: a **v1.5.3 foi publicada ~20 h antes de o race ser diagnosticado**
> — o bug do "app nunca polla" atravessa v1.5.2 E v1.5.3. Foi ele que travou o teste de campo
> inteiro do Modo Ponte (a saga dos blocos 401): **8 pareamentos no banco, ZERO polls, ZERO
> resultados** — `lastSeenAgent` congelado no `createdAt` de todos os canais já pareados. A prova
> empírica contra o relay de produção (`scripts/ponte_race_proof.py` na sessão): /pair completa
> em **2,28 s** (sweep + escritas RTDB) enquanto o primeiro poll, disparado **50 ms** depois do
> clique, tomava **401 em 1,96 s** — lia um canal que ainda não tinha nascido. O `relayClient`
> marcava `revogado` + `halted` TERMINAL: o canal nascia órfão e ninguém pollava jamais.
> A cura é dupla, nas duas pontas do clique: **(1)** a cerimônia virou estrutural — `gerar →
> registrar no relay → SÓ com 200 ativar no store` (a ordem deixou de ser timing); **(2)** o
> transporte ganhou janela de tolerância — 401 **pré-contato** não é mais terminal, é retry
> honesto com backoff por **60 s** (`PONTE_UNAUTH_GRACE_MS`); 401 **pós-contato** continua
> terminal na hora (revogação real, P11 intocado). E de quebra morreu o **2º bug da família**: o
> card da Ponte no Modelos & APIs mintava pareamento **sem nunca chamar /pair** — tokens que o
> relay jamais viu (a segunda família dos 401 de campo).
> Data: 24/10/2026 · Testador oficial: **Luke** · Relay de produção:
> `ponte-galaxycut.vercel.app` (RTDB `galaxy-ponte` persistente, verificado E2E na t42).

---

## 1. O que mudou desde o v1.5.3 (a cura do race — merge `09a8fde`)

### 1.1 A cerimônia virou ESTRUTURA (o race morre na fonte)

`PontePanelModal.handleConnect` não toca mais no store antes do relay responder. Fluxo novo,
irreversível por construção: `newPairingTokens()` (par fresco **sem ativar nada**) →
`registerPairingAtRelay()` (POST /pair, timeout 10 s, mensagens t44 preservadas) → **só com 200**
`ponteStore.activatePairingTokens()`. O `useEffect` do `AgentCommandCenter` que sobe o poller
só enxerga `pairing.agentToken` quando o canal **já existe no RTDB** — o primeiro poll acha um
canal nascido, não um órfão. O módulo é novo (`src/lib/agent/ponte/relayPairing.ts`) e o header
dele carrega o achado de campo (pair ~2,3 s no RTDB) para a próxima geração não reintroduzir o
race. `generatePairing` foi REMOVIDO do store: ativar-sem-registrar não existe mais como API.

### 1.2 401 pré-contato = retry honesto, não sentença (a rede de segurança)

O `relayClient` distinguia só revogado-vs-ok. Agora: 401 com `lastSeenMs === null` (nunca
houve contato) entra em **janela de tolerância de 60 s** — estado desconectado com backoff, e a
mensagem de erro diz o que está acontecendo ("ainda não registrou"), não inventa revogação.
Contato real zera a janela (`unauthSinceMs`); **401 pós-contato continua terminal NA HORA**
(revogação real, P11 intocado); janela esgotada sem contato = o veredito antigo, só atrasado.
Isto cura também o caminho do app que religou com pareamento persistido num canal que o sweep
ainda não varreu.

### 1.3 O card do hub registra no relay de verdade (o 2º bug da família)

O `PonteProviderCard` do `ModelHubModal` mintava estado de pareamento **sem nunca chamar /pair**
— era a fonte da segunda família de 401 de campo (blocos gerados pelo hub que o relay nunca
viu). O card agora roda a MESMA cerimônia do painel completo (mesmo módulo `relayPairing`):
estado próprio `registrando`, botão desabilitado durante o registro, erro honesto em falha.
As duas superfícies de pareamento não podem mais divergir — chamam o mesmo código.

### 1.4 Registro falhado não mata o pareamento velho

Se o /pair falha (timeout, relay caído, URL errada), o pareamento ativo anterior fica
**intocado** — o `unpair` saiu do caminho de erro DE PROPÓSITO. O usuário só tenta de novo; o
canal funcionando sobrevive à retry. (Na v1.5.2, uma falha de registro podia derrubar um
pareamento são junto.)

### 1.5 O que NÃO mudou

O protocolo do relay (janela 15 s, lease 120 s, fila 100, cmd 4k, result 150k), o
fresh-skip do religamento (backlog antigo é descartado DE PROPÓSITO no primeiro poll fresco —
ping precisa ser reenviado), a luz verde (`lastSeenMs < 15 s`), os modos Observar/Editar/
Editar+Renderizar (só o usuário troca, no app), o gate `gate_key` em destrutivo, e TODA a
frente v1.5.3 (grading real, b-roll, UI fase 2, cópia honesta, skill servida) — intocada.

---

## 2. Como testar (roteiro do testador — o foco é a PONTE, ~10 min)

### T0 — A ATUALIZAÇÃO em si (o pedido literal do Luke: "pra eu atualizar no app")

Abre o app com o binário atual (v1.5.2 ou v1.5.3). No boot (ou menu → "Verificar
atualizações"), o diálogo oferece **v1.5.4** com os 5 itens do changelog. Aceita → o
electron-updater baixa (blockmap, diferencial) → instala ao reiniciar. Confere no rodapé:
versão **1.5.4**. Sem diálogo = o feed ainda aponta pra versão velha; espera 6 h ou usa o menu.

### T1 — Pareamento NOVO pelo painel completo (A PROVA DO RACE — o que era impossível na v1.5.3)

Painel da Ponte → desemparelha o que houver → URL `https://ponte-galaxycut.vercel.app` →
**"Conectar e gerar o bloco"** → o botão vira "Registrando no relay…" (~2 s) → luz verde em
**até 15 s SEM reiniciar o app e sem re-parear**. Na v1.5.2/v1.5.3 isso era o bug: o primeiro
poll tomava 401 e a luz nunca acendia (canal órfão). Se a luz acender de primeira, o race
morreu NESTE clique — é a prova de campo número 1.

### T2 — Pareamento pelo CARD do hub (o 2º bug da família morre aqui)

Modelos & APIs → card da Ponte → "Conectar" → mesmo ritual: "Registrando no relay…" → o bloco
gerado pelo hub agora É registrado no relay (o da v1.5.2/3 nascia mint — 401 na cara da IA).
Confere: a IA externa aceita o bloco do hub sem 401.

### T3 — Falha honesta (registro que não completa)

Digita uma URL de relay inválida (ex.: `https://relay-que-nao-existe.vercel.app`) → Conectar →
erro honesto em segundos (não trava, não derruba o pareamento ativo, o botão volta). É a
Seção 1.4 viva: tenta de novo com a URL certa e o estado anterior sobreviveu.

### T4 — O roundtrip de verdade com a IA externa (o teste que o Luke pediu desde o início)

Com a luz verde (T1 ou T2): copia o bloco → cola no chat da IA externa → pede `ponte_ping` →
espera o pong chegar no chat (~5–15 s de RTT; o app polla a cada 1,5 s). Depois
`ponte_get_context`. Se o pong e o contexto voltarem, **o Modo Ponte está funcionando de ponta
a ponta no binário novo** — a novela dos 8 pares/0 polls está fechada.

### T5 — Regressões de 30 s (a v1.5.3 tem que estar intacta)

Copiar bloco ainda copia de verdade (t47 da v1.5.3), UI fase 2 no lugar (dark/rail/full-width),
timeline editável, grading real na prévia. Qualquer regressão aqui é bug MEU no merge — grita.

---

## 3. Checklist de aceite — gates (v1.5.4)

1. **Suíte na árvore do merge** (09a8fde): **24/24** verify-*.mjs verdes (re-rodadas na árvore
   do merge, não nas branches de origem) + **tsc --noEmit 0 erros**. Provas do fix:
   `verify-ponte-relay` (bateria B2), `verify-ponte-host` (bateria H/H2 pós-contato),
   `verify-ponte-bridge` (bateria R: contrato do /pair + agulhas de ORDEM nos dois modais +
   S1b API-sem-generatePairing), `verify-modelcenter` (C7 atualizado).
2. **Needles no binário extraído** (G11, molde v1.5.3): do AppImage, extrair e conferir —
   `PONTE_UNAUTH_GRACE_MS`, `activatePairingTokens`, `registerPairingAtRelay`,
   `relayPairing`, `Registrando no relay` (nos DOIS sítios), `copyPairingBlock` (regressão
   v1.5.3 intacta), `unauthSinceMs`. Tudo no `app.asar` do empacotado, não no fonte.
3. **G8**: `desktop/package.json` = `changelog.json` = `public/version.json` = **1.5.4**,
   commitados juntos (commit 99f578a) — a guarda `--check` recusaria o build se divergisse.
4. **Coerência do merge**: auditoria hex (C2 da t45) limpa nos dois modais tocados
   (zero hex cru reintroduzido pelo merge); radix Dialog (C5) preservado; sem duplicação de
   import.

---

## 4. Checklist de publish

1. **Cadeia encadeada (1 comando)**: `npm run build:desktop` = sync-version `--check` (G8) →
   `next build` (typecheck bloqueante) → `sync-www` fail-loud → `build-ponte-main` →
   electron-builder (`--publish never`) → `GalaxyCut-AI-1.5.4.AppImage` + `latest-linux.yml`.
2. **Base**: `agZ/fase-1` @ `09a8fde` + branch `agZ/v154-release` (C1 bump · C2 este doc).
   Suíte re-executada na árvore do build ANTES de empacotar; o sha256 novo é o que vale.
3. Release **v1.5.4** no repo público `galaxycut-ai-releases` com §1/§2 como corpo; assets
   `GalaxyCut-AI-1.5.4.AppImage` + `latest-linux.yml` (376 bytes, formato do updater).
4. Tag **v1.5.4** no repo de releases (target `main`), publicação como release completa
   (não-draft, não-prerelease) — é ela que vira `releases/latest` e alimenta o feed do updater.
5. Pós-publish: baixar do link público e conferir **sha256 byte a byte**;
   `releases/latest/download/latest-linux.yml` HTTP 200 com `version: 1.5.4` e o sha512 do
   asset local.
6. Merge `agZ/v154-release` → `agZ/fase-1` (revisão do executor deste corte) + push.

---

## 5. Entrada de changelog

`src/lib/editor/changelog.json` 1.5.4: **5 itens × EN/PT/ES** — a cerimônia estrutural (gera →
registra → ativa) · 401 pré-contato com janela de 60 s · o card do hub registra no relay ·
registro falhado não mata o pareamento velho · a prova de campo vive no fonte. O diálogo de
atualização no app mostra exatamente estes itens; vindo do 1.5.2, vê 1.5.3→1.5.4 em cadeia sem
salto mudo.

---

## 6. Pendências registradas (próximas releases — herdadas da v1.5.3 + novas)

1. **t48** (A1, na fila desde a rodada 5): mixagem de áudio REAL + queima de highlight — os
   stubs honestos da Fase 1 documentados.
2. **Onda 2 shadcn** (spec prévia mergeada `5082f48`): aguarda green light da rodada 7.
3. **t37** (research web) e **d3/d5** do diagnóstico t2 — ver release notes v1.5.3 §6.
4. **NOVA — a sessão de campo da ponte**: quando o Luke estiver no binário 1.5.4, reenviar
   `ponte_ping` + `ponte_get_context` pelo canal ativo (o workaround "reiniciar o app" deixa
   de ser necessário; pareamento persistido reconecta sozinho pela janela de tolerância).
5. **NOVA — numeração de tarefas**: o líder deve registrar a cura do race com número próprio
   (houve colisão cosmética: dois "t47" — clipboard vs race); este doc fixa a leitura pelo
   commit (`a0c1e53` / merge `09a8fde`), que é o que importa.
