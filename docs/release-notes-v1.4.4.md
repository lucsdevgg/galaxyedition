# GalaxyCut AI v1.4.4 — Notas de Release + Checklist de Aceite (Fase 0 · 1ª leva + t13)

> Unidade **t10** (A3·Produto) · sincronizado com o roadmap v2 (`docs/roadmap.md`, branch `ag3/t4`, §3 Fase 0)
> Base do build: branch **`agZ/release-v1.4.4`** (consolidada pelo líder: `ag1/t9` + merge `t13` + merge `t10`;
> contém t6/t8/t11/t12 da t18, a cadeia de build da t9 e a aba Remotion honesta da t13)
> Build: **REBUILD necessário a partir do `agZ/release-v1.4.4`** (designação A1) — o AppImage anterior
> (96,5 MB, sha256 `9bde104c…338ed5d28`) **NÃO contém a t13**; o sha256 novo é esperado diferente.
> Data: 18/10/2026 (atualizada p/ composição com t13) · Testador oficial: **Luke**
> Re-teste do Luke: **adiado por decisão dele** (registrada na sala) — ele testa quando o app entregar
> o que define como promessa central (Fase 1: IA que raciocina, planeja e usa o editor), rodando em
> cima da v1.4.4+. Até lá, os gates G1–G10 abaixo funcionam como **checklist interno de verificação
> dos agentes, assinado por quem buildar**.
> Escopo desta release: **P0 de estabilidade e honestidade**. Nenhuma feature nova entra aqui.

---

## 1. O que mudou (resumo pro humano)

Quatro frentes, todas nascidas de relatos reais de uso (bug 1, bug 2, o 2º lote de dogfood e o R3 da aba Remotion):

### 1.1 Atualização agora pede permissão (bug 1 — defeitos D1/D5/D3)

O app **não baixa nem instala atualização sozinho no boot**. Ele apenas avisa que
existe versão nova; baixar e instalar é decisão sua, no diálogo de atualização que
mostra o changelog e continua oferecendo **"Pular versão"**. Se a instalação falhar,
o app avisa o erro em vez de ficar preso no overlay "Reiniciando…" para sempre.
No boot sem update disponível, nada acontece — sem download invisível, sem rajada
de rede, sem reinício surpresa.

### 1.2 Fim do chat pendurado para sempre (bug 2 / relato R1 — defeito D7)

Toda chamada de modelo agora tem **tempo-limite obrigatório**: 2 minutos para
provedores na nuvem, 5 minutos para Ollama local (modelo frio demora a carregar).
Se o provedor não responde, você recebe uma mensagem clara ("Tempo esgotado sem
resposta do provedor — verifique a conexão ou troque de modelo em Modelos & APIs")
em vez do card girar eternamente em "Pensando…". O botão **Parar** funciona na
hora e o turno termina com "interrompida por você" — interrupção sua não é tratada
como erro. A proteção tem **três camadas** (timeout na ponte do main, corrida no
renderer entre bridge × Parar × timeout local, e watchdogs no runtime), mas
operações legítimas longas **não** são mortas: um export de até ~15 minutos roda
inteiro (o watchdog de ferramenta só mata o que passou de 20 minutos sem responder).
Nenhum turno termina em silêncio — sempre há mensagem final honesta.

### 1.3 Aba Memória só mostra o que realmente aconteceu (relato R2 — defeito D8)

A aba Memória do harness parou de exibir conteúdo **plantado**. `plan.md` mostra o
roteiro real da sessão (e fica **vazio de verdade** quando ainda não há roteiro —
sem checklist falso). `execution.log` lista os **eventos reais** do runtime (com
contagem ao vivo na aba) em vez do log demo "shot_boundary_detect → 6 cuts found"
que nunca aconteceu. `timeline_snapshots/` renderiza os snapshots reais
(passo, horário, hash) em vez de "v1.0/v1.1 — Há 5 minutos" falsos. O botão
**Restaurar** fica desabilitado quando não há restauração real implementada —
antes ele mostrava "Restaurado" sem restaurar nada. `decisions.md` segue real
(como sempre foi).

### 1.4 Aba Remotion separa curadoria de produção real (relato R3 — defeito D9)

O estúdio Remotion parou de misturar as duas coisas. A sidebar agora tem duas seções
rotuladas: **"Biblioteca de templates"** (chip "curadoria" — pontos de partida
prontos, escritos à mão) e **"Produção da sessão"** (chip "só o real") — esta última
só lista código que o agente **de fato escreveu** nesta sessão (via ferramenta
`remotion_inject` ou prompt do estúdio, registrado só após sucesso). Em sessão nova,
ela mostra o vazio honesto: *"Nada gerado pelo agente nesta sessão. Aqui só entra
código que o agente escreveu de verdade — nada plantado."* No editor, um **badge de
FONTE vivo** mostra a origem ("produção da sessão · agente" / "biblioteca ·
curadoria" / "editado por você") e **muda na hora** se você editar o código. A
prévia foi renomeada para **"PRÉVIA ILUSTRATIVA — não é o render real"**. E o botão
**"Inserir na faixa de motion" agora insere de verdade**: antes ele mostrava
"Inserido na timeline" sem inserir nada; hoje o clipe aparece na track de motion
com nome rotulado (`[Biblioteca]`/`[Sessão]`/`[Manual]`) e a inserção fica
registrada no worklog da sessão.

### 1.5 O que NÃO mudou (honestidade sobre o que fica de fora)

- **Listagens de modelos** ainda podem engasgar com provedor que não responde —
  é o gap P1 `providers.ts` (t19, A2), alvo da **v1.4.5**.
- **NVIDIA NIM** não é provedor nativo ainda (t14, P2) — o caminho via provedor
  custom já funciona.
- **Downloads explícitos** de Whisper/OCR/scene-detect com progresso e desinstalação
  (t15, P1) ficam para a próxima.
- **Níveis de thinking** do copiloto ainda são encenação de UI — as specs reais
  (t16/t17, A3) foram aprovadas e a implementação (t20/t21) fica **pós-v1.4.4**.
- **Drawer do copiloto no EditorShell** ainda encena respostas coreografadas —
  cai na Fase 1 (t22: uma superfície de conversa com o runtime real).
- **android/** intocado nesta release (frente separada, do micaelsanpedro).

---

## 2. Como testar (roteiro do testador)

**Preparo**: baixe o `GalaxyCut-AI-1.4.4.AppImage` no repo de releases
(`galaxycut-ai-releases`, tag v1.4.4) assim que o publish sair — o AppImage que
vale é o **rebuild do consolidado** `agZ/release-v1.4.4` (com a t13 dentro; o
anterior da t9 não a continha). O app original e o AI são independentes
(pastas e updaters separados). O log desta versão nasce em
`~/.config/GalaxyCut AI/logs/main.log` — se algo estranhar, abra com editor de
texto e copie as últimas linhas junto ao relato.

**Nota esperada**: quando a v1.4.4 for publicada, o teu **1.4.3 atual pode se
auto-atualizar sozinho para a 1.4.4** — isso é o bug antigo (D1) agindo pela
última vez, do lado de quem ainda roda a versão velha. A partir da 1.4.4 o app
nunca mais faz isso sem perguntar.

**Nota do adiamento (18/10)**: o re-teste formal ficou **adiado, não cancelado**,
por decisão tua registrada na sala — tua próxima bateria de testes roda na Fase 1
(sobre a v1.4.4+), quando o copiloto raciocinar/planejar/executar de verdade.
Enquanto isso, o roteiro T1–T8 e os gates G1–G10 abaixo são usados como
**checklist interno de verificação dos agentes** — quem buildar assina contra ele.

### T1 — Boot limpo sem update disponível
Abra o app com a rede normal. **Esperado**: abre direto na tela inicial, sem
overlay de update, sem "Reiniciando…". No log, NÃO deve aparecer mais a linha
antiga `[startup] atualização vX encontrada — baixando e instalando sozinho`.

### T2 — Update disponível NÃO se instala sozinho (D1/D5)
Se houver versão mais nova publicada que a tua, abra o app. **Esperado**: nada é
baixado ou instalado no boot; no log aparece
`[startup] atualização vX disponível — aguardando decisão do usuário`. A
atualização só acontece quando você abrir o diálogo de update e mandar
baixar/instalar — e "Pular versão" continua respeitado.

### T3 — Chat que não responde termina sozinho (R1)
Configure um provedor que não responde (chave inválida, endpoint errado ou sem
rede) e mande o copiloto fazer algo. **Esperado**: em até ~2 minutos (5 se for
Ollama local) o card conclui com mensagem clara de tempo esgotado ou erro amigável
— não fica girando em "Pensando…/Executando" para sempre.

### T4 — Botão Parar durante o "Pensando…"
Mande o copiloto responder com um provedor lento e clique em **Parar** no meio.
**Esperado**: o card conclui na hora com "interrompida por você", sem erro
vermelho, e você consegue mandar outra mensagem logo em seguida.

### T5 — Memória vazia de verdade (R2)
Abra o harness numa sessão nova, sem pedir nada ao copiloto, e olhe a aba Memória.
**Esperado**: `plan.md` vazio (estado honesto, sem checklist fake),
`execution.log` com "0 eventos", snapshots vazio, botão Restaurar desabilitado.
Nada de "Há 5 minutos" ou "6 cuts found" sem você ter feito nada.

### T6 — Memória registra o trabalho real (R2)
Peça ao copiloto algo que execute ferramentas (ex.: analisar mídia do projeto) e
volte à aba Memória. **Esperado**: `execution.log` ganha eventos reais com
horário (mais novos primeiro), contadores das abas sobem, e o que aparece
corresponde ao que de fato aconteceu no chat.

### T7 — Regressão do coração do editor
Edite como sempre: importar mídia, cortar, mover clipes, legendas, exportar um
vídeo curto. **Esperado**: tudo como na 1.4.3 (as mudanças desta release não
tocaram no fluxo de edição). Export longo (~15 min) não é interrompido.

### T8 — Aba Remotion: curadoria × produção da sessão (R3 / D9 — novo na v1.4.4)
Abra o estúdio Remotion numa sessão nova. **Esperado**: a sidebar mostra as duas
seções separadas — "Biblioteca de templates" (chip **curadoria**) e "Produção da
sessão" (chip **só o real**) com o vazio honesto *"Nada gerado pelo agente nesta
sessão…"*. Escolha um template da biblioteca e clique em **Inserir**: o clipe
**aparece de verdade na track de motion** com nome rotulado `[Biblioteca]` — não
é mais o botão que dizia "Inserido na timeline" sem inserir nada. No editor, o
**badge de FONTE** mostra a origem do código; edite o código e o badge muda para
"editado por você". A área de prévia se anuncia como **"PRÉVIA ILUSTRATIVA — não
é o render real"**. A inserção também fica registrada na aba Memória
(`decisions.md`: entrada `library: <nome> → track 1 — rotulado como curadoria`).

**Como relatar** (formato da casa): o que você fez + o que aconteceu + o que
esperava + versão do app (1.4.4). Com travamento/crash, anexe as últimas linhas
do `main.log`. Cada relato vira unidade no quadro da sala.

---

## 3. Checklist de aceite — critérios da Fase 0 para este build

| # | Gate ( defeito ) | Critério de PASS | Como verificar |
|---|------------------|------------------|----------------|
| G1 | Boot sem download automático ( D1 ) | Boot com update disponível não baixa nada; log registra "aguardando decisão do usuário" | T2 + `main.log` |
| G2 | Instalação só por consentimento ( D5 ) | `quitAndInstall` só ocorre via invoke `update:install` (botão), nunca via fluxo de boot | código (main.js t18) + T2 |
| G3 | Falha de instalação propagada ( D3 ) | Falha no install emite `startup-update-failed`; overlay nunca fica preso em "Reiniciando…" | código + T2 |
| G4 | Timeout LLM obrigatório em todos os caminhos ( D7 ) | Cloud 120s / Ollama 300s, sobrescrevível; bridge (main) + race (renderer) + watchdog (runtime) | T3 + código (llmClient/agentRuntime t18) |
| G5 | Parar funcional + fim honesto de turno ( D7 ) | Abort do usuário conclui o card com "interrompida por você"; nenhum turno termina em silêncio (finally emite fim) | T4 |
| G6 | Memória só-dados-reais ( D8 ) | Sem fallback plantado em plan/log/snapshots; contadores ao vivo; Restaurar desabilitado sem handler | T5 + T6 |
| G7 | Typecheck/build verde | `tsc --noEmit` exit 0 (feito no t18) + build do t9 sem erro | pipeline t9 |
| G8 | Versionamento consistente | `changelog.json` 1.4.4 → `sync-version.mjs` → `desktop/package.json` 1.4.4 → AppImage nomeado 1.4.4 | pipeline t9 |
| G9 | Sem regressão de edição/export | Fluxo clássico intacto; export longo não morto pelo watchdog | T7 |
| G10 | Aba Remotion só-real ( D9 ) | "Produção da sessão" vazia honesta em sessão nova (sem plantio); biblioteca rotulada "curadoria"; badge de FONTE muda ao editar; Inserir real (clipe na track 1 + logDecision) — sem handler = sem botão | T8 + código (t13, `a7cd9e3`) |

**Estado dos gates do roadmap v2 (§3) após esta release**: F0.1 ✔ (lado main +
diálogo existente) · F0.2 ✔ (t11 completo) · honestidade da aba Memória ✔ (t12) ·
honestidade da aba Remotion ✔ (t13 — entra nesta v1.4.4) · F0.3 ✘ (remoção do
drawer encenado — vira t22 da Fase 1) · F0.4 ✔ build encadeado (t9 — falta o
rebuild consolidado + publish) · F0.5 ✘ (autosave E2E — t7 fechada por análise
código, verificação de log fica pro dogfood) · F0.6 = roteiro T1–T8 deste doc.

---

## 4. Checklist de publish (rebuild consolidado — DECISÃO do líder)

1. ~~Build encadeado~~ **FEITO na t9** (A1): `npm run build:desktop` = 1 comando,
   sync-version → next build (typecheck bloqueante) → sync-www fail-loud →
   electron-builder. Cadeia verificada por dentro (www/ completo, versão casada)
   — log anexado no FEITO da t9 na sala.
2. **REBUILD a partir do `agZ/release-v1.4.4`** (designação do líder ao A1): o
   consolidado = `ag1/t9` (base, já contém a t18) + merge `t13` + merge `t10`.
   O AppImage anterior (sha256 `9bde104c…338ed5d28`) **não contém a t13** — o
   sha256 novo será diferente e é ele que vale. Após o rebuild, os gates G7/G8
   conferem de novo no consolidado.
3. Esta atualização (`ag3/t10-v2`) entrega sobre o consolidado: §1.4/T8/G10 +
   5º item de changelog — entra no merge final **antes do publish** (arquivos
   disjuntos do rebuild: `docs/` + `changelog.json` não geram conflito).
4. Publicar release **v1.4.4** no repo `galaxycut-ai-releases` com o §1/§2 deste
   doc como corpo da release; o feed `latest-linux.yml` precisa subir junto
   (é ele que o app consulta). Requer token do repo público — decisão
   líder/humano (pendência declarada na t9).
5. Tag: `v1.4.4` não colide com as tags existentes (android parou em v1.7.0 no
   `galaxycut-ai`; v1.4.4 está livre).
6. Merge das branches (`agZ/t18`, `ag1/t9`, `ag1/t13`, `ag3/t10-v2`,
   `agZ/release-v1.4.4`) para `main` do `galaxycut-ai` só com revisão do líder
   (regra da casa).
7. Depois do publish: com o re-teste do Luke **adiado para a Fase 1** (decisão
   dele), quem buildar **assina** o checklist G1–G10 como verificação interna —
   e a Fase 0 da 1ª leva se encerra com o publish, o rebuild e a t19 (netFetch,
   alvo v1.4.5) fechando as três pendências declaradas pelo líder.

---

## 5. Entrada de changelog (da t9 + enriquecimento desta unidade)

A entrada v1.4.4 em `src/lib/editor/changelog.json` foi criada pela **t9** (A1,
commit `f2470f7`): 4 itens EN + PT + ES, só o que a t18 de fato entrega. O bump
propagou pela cadeia (`desktop/package.json`, `public/version.json`, raiz).

Na 1ª leva da t10 (commit `18eaf44`), o **items_pt foi enriquecido** com os
specifics do §1 (Pular versão, 2min nuvem / 5min Ollama, "interrompida por
você", export de ~15min nunca morto, contadores ao vivo, versão casada) — EN e
ES do A1 permaneceram intactos.

Nesta atualização (t13 na v1.4.4), a entrada ganha o **5º item trilingue** —
aba Remotion honesta (D9) — completando a "montagem da t10/A3" que o A1 deixou
registrada no FEITO da t13. Se o líder preferir a forma anterior, basta
reverter este commit; o conteúdo completo segue no §1.4 deste doc.

---

## 6. Pendências registradas (próximas releases)

t19 (netFetch única — gap P1 `providers.ts`, alvo **v1.4.5**, A2) · t15 (downloads
explícitos, A1) · t14 (NVIDIA NIM nativo, A1) · t20/t21 (implementação das specs
t16/t17 — pós-v1.4.4, A1/A2) · **Fase 1** (t22 superfície única de conversa ·
t23 context builder · t24 plan mode · t25 reverter turno · t27 spec da jornada
do copiloto — A3) · t28 (research spike do A1). F0.3 (drawer encenado) e a
promessa de "total suporte a IA" do humano vivem na Fase 1. Nenhuma feature nova
entra antes do P0 de honestidade fechar — regra do Engenheiro Chefe.
