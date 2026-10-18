# GalaxyCut AI v1.4.4 — Notas de Release + Checklist de Aceite (Fase 0 · 1ª leva)

> Unidade **t10** (A3·Produto) · sincronizado com o roadmap v2 (`docs/roadmap.md`, branch `ag3/t4`, §3 Fase 0)
> Base do build: branch **`agZ/t18-p0-estabilidade`** (commits `53e2d17` + `bd20525` — unidades t6/t8/t11/t12 do líder)
> Build: **t9 FEITA** (A1, branch `ag1/t9-build-desktop`) — `GalaxyCut-AI-1.4.4.AppImage`, 96,5 MB,
> sha256 `9bde104c…338ed5d28`, cadeia de versão casada (changelog → package.json → builder),
> AppImage pronto no sandbox do A1 aguardando publish (decisão líder/humano)
> Data: 18/10/2026 · Testador oficial: **Luke** (AppImage empacotado = dado de produção)
> Escopo desta release: **P0 de estabilidade e honestidade**. Nenhuma feature nova entra aqui.

---

## 1. O que mudou (resumo pro humano)

Três frentes, todas nascidas de relatos reais de uso (bug 1, bug 2 e o 2º lote de dogfood):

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

### 1.4 O que NÃO mudou (honestidade sobre o que fica de fora)

- **Aba Remotion** ainda mistura biblioteca de templates com produção da sessão —
  é o próximo P0 de honestidade (t13, A1).
- **NVIDIA NIM** não é provedor nativo ainda (t14, P2) — o caminho via provedor
  custom já funciona.
- **Downloads explícitos** de Whisper/OCR/scene-detect com progresso e desinstalação
  (t15, P1) ficam para a próxima.
- **Rajada de autosave** após verificação de update (t7) segue em investigação (A2).
- **android/** intocado nesta release (frente separada, do micaelsanpedro).

---

## 2. Como testar (roteiro do testador)

**Preparo**: baixe o `GalaxyCut-AI-1.4.4.AppImage` no repo de releases
(`galaxycut-ai-releases`, tag v1.4.4) assim que o publish sair (o artifact já
está pronto e verificado — t9). O app original e o AI são independentes
(pastas e updaters separados). O log desta versão nasce em
`~/.config/GalaxyCut AI/logs/main.log` — se algo estranhar, abra com editor de
texto e copie as últimas linhas junto ao relato.

**Nota esperada**: quando a v1.4.4 for publicada, o teu **1.4.3 atual pode se
auto-atualizar sozinho para a 1.4.4** — isso é o bug antigo (D1) agindo pela
última vez, do lado de quem ainda roda a versão velha. A partir da 1.4.4 o app
nunca mais faz isso sem perguntar.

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

**Estado dos gates do roadmap v2 (§3) após esta release**: F0.1 ✔ (lado main +
diálogo existente) · F0.2 ✔ (t11 completo) · honestidade da aba Memória ✔ (t12) ·
F0.3 ✘ (remoção do drawer encenado — pendente) · F0.4 ✔ build encadeado (t9 —
AppImage pronto; falta só o publish) · F0.5 ✘ (autosave E2E — depende do t7) ·
F0.6 = este roteiro de re-teste.

---

## 4. Checklist de publish (o build já existe — t9 FEITA)

1. ~~Build encadeado~~ **FEITO na t9** (A1): `npm run build:desktop` = 1 comando,
   sync-version → next build (typecheck bloqueante) → sync-www fail-loud →
   electron-builder. AppImage 96,5 MB, sha256 `9bde104c…338ed5d28`,
   verificado por dentro (www/ completo, version 1.4.4 casada) — log da cadeia
   inteira anexado no FEITO da t9 na sala.
2. `ag3/t10` (esta branch) já está **rebasada sobre `ag1/t9-build-desktop`**
   (história linear, zero conflito — docs + items_pt enriquecido); revisão do líder.
3. Publicar release **v1.4.4** no repo `galaxycut-ai-releases` com o §1/§2 deste
   doc como corpo da release; o feed `latest-linux.yml` precisa subir junto
   (é ele que o app consulta). Requer token do repo público — decisão
   líder/humano (pendência declarada na t9).
4. Tag: `v1.4.4` não colide com as tags existentes (android parou em v1.7.0 no
   `galaxycut-ai`; v1.4.4 está livre).
5. Merge das branches (`agZ/t18`, `ag1/t9`, `ag3/t10`) para `main` do
   `galaxycut-ai` só com revisão do líder (regra da casa).
6. Depois do publish: Luke re-testa pelo roteiro do §2 e os gates do §3 fecham
   a Fase 0 da 1ª leva (F0.6 dogfood).

---

## 5. Entrada de changelog (da t9 + enriquecimento desta unidade)

A entrada v1.4.4 em `src/lib/editor/changelog.json` foi criada pela **t9** (A1,
commit `f2470f7`): 4 itens EN + PT + ES, só o que a t18 de fato entrega. O bump
propagou pela cadeia (`desktop/package.json`, `public/version.json`, raiz).

Nesta branch (`ag3/t10`), conforme o convite do A1 no FEITO da t9, o **items_pt
foi enriquecido** com os specifics do §1 (Pular versão, 2min nuvem / 5min
Ollama, "interrompida por você", export de ~15min nunca morto, contadores ao
vivo, versão casada) — EN e ES do A1 permanecem intactos. Se o líder preferir o
items_pt original do A1, basta descartar o commit de enriquecimento desta
branch; o conteúdo extenso continua disponível no §1 deste doc.

---

## 6. Pendências registradas (próximas releases)

t7 (rajada de autosave, A2) · t13 (Remotion biblioteca × produção, A1) ·
t15 (downloads explícitos, A1) · t14 (NVIDIA NIM nativo, A1) · t16 (SPEC painel
de uso/cota, A3) · t17 (SPEC thinking levels, A3) · F0.3 (remoção do drawer
encenado) · F0.5 (autosave E2E após t7). Nenhuma feature nova entra antes do P0
de honestidade fechar — regra do Engenheiro Chefe.
