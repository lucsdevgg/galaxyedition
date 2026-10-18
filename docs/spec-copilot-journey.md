# SPEC — A Jornada do Copiloto (Fase 1 · "Copiloto de Verdade")

> Unidade: **t27** (A3·Produto) · Data: 18/10/2026 · Base: `agZ/release-v1.4.4` @292f10b (v1.4.4 publicada)
> Promessa central do humano (Luke, dono do produto): **"TOTAL SUPORTE A IA — uma IA que RACIOCINA, PLANEJA
> e USA o editor de verdade"** — é isso que define o teste de verdade dele, rodando em cima da v1.4.4+.
> Este doc define o **PRONTO da Fase 1**: cenários de aceitação ponta a ponta, do "abri o app e importei
> mídia" até "o agente planejou, executou e eu reverti o que não gostei". É também o **roteiro de teste do
> Luke** (mesma gramática T1–T8 das release notes que ele já conhece).
> Companheiros: «research/t27-referencias-ux.md» (vereditos das referências) · «roadmap.md» v3 (reordenação
> era AI-first) · specs t16/t20 (conta de tokens) e t17/t21 (thinking levels).

---

## 0. A jornada em 7 momentos (mapa)

A jornada inteira cabe numa frase: **chego com mídia, peço em português, vejo o agente pensar e planejar,
aprovo, vejo executar passo a passo na timeline de verdade, e reverto o que não gostei.** Sete momentos:

| # | Momento | O que o usuário VÊ | O que roda por trás (real) | Unidade |
|---|---|---|---|---|
| M1 | **Chegada** | App abre limpo; importa mídias; timeline vazia honesta; aba Memória vazia de verdade | boot t18, project:*, context builder vazio honesto | ✔ feito (F0) |
| M2 | **Pedido** | Escreve pedido curto em linguagem natural num ÚNICO chat ("corta os silêncios e aplica cadência dinâmica") | AgentRuntime real em toda conversa; zero coreografia | t22 ✔ |
| M3 | **Raciiocínio** | Espaço de pensamento com conteúdo real streamado; o agente responde perguntas sobre o PROJETO com dados que batem | thinking real (t21) + project context builder por turno (t23 ✔) | t23 ✔, t21 |
| M4 | **Plano** | Card de PLANO numerado: passos + ferramenta + alvo + critério de pronto observável; botões Aprovar / Editar / Rejeitar | plan mode: read-only no toolExecutor, roughPlan do worklog vira plano vivo | t24 (coração) |
| M5 | **Execução** | Cada passo executa com progresso REAL; a timeline muda na frente dele; pausa entre passos; desvio aparece com justificativa | execução passo a passo contra o plano; 42 tools reais; logDecision por passo | t24 |
| M6 | **Reversão** | "Reverter turno" restaura o estado pré-turno; reverter PARCIAL desfaz só os passos escolhidos | auto-snapshot por turno + rollback real (já existem, falta o wire) | t25 |
| M7 | **Fechamento** | Exporta; vê a conta de tokens/custo da sessão; worklog da sessão narra tudo que aconteceu | export real; usage por protocolo (t20); worklogManager | t20 |

**Critério de pronto da Fase (proposta do líder, validada aqui — o Luke assina embaixo):** abrir o app,
importar mídia, pedir *"corta os silêncios e aplica cadência dinâmica"* e o agente **PLANEA visível,
EXECUTA na timeline real passo a passo**, e o Luke **REVERTE o que quiser**. Isso é "total suporte a IA".
É o cenário **J12** — que só fica verde quando J1–J11 estão verdes.

---

## 1. Cenários de aceitação J0–J12 (testáveis, ponta a ponta)

Formato de cada cenário: **pré-condição → passos → resultado esperado → onde verificar** (UI, aba Memória
`decisions.md`/`execution.log`, `main.log`, terminal `ctx.log`). As unidades entre colchetes sustentam o
cenário. Cenários são cumulativos: J12 pressupõe todos.

### J0 — Chegada limpa (base da jornada)
**Pré:** app v1.4.4+ recém-instalado, sem projeto aberto.
**Passos:** abrir o app; criar projeto; importar 2 mídias de vídeo; olhar a aba Memória SEM ter conversado.
**Esperado:** abre direto na tela inicial (sem overlay de update); mídias aparecem no inventário; timeline
vazia; aba Memória mostra `plan.md` vazio honesto, `execution.log` "0 eventos", snapshots vazio, Restaurar
desabilitado. Nada de "Há 5 minutos" plantado.
**Onde ver:** UI + aba Memória. [t18/t12 — ✔ feito]

### J1 — Uma superfície de conversa, zero teatro [t22 ✔]
**Pré:** J0 feito.
**Passos:** abrir o chat do copiloto (harness); mandar: *"quantos clipes tem minha timeline agora?"*;
depois um pedido simples qualquer (*"me diz o que você consegue fazer aqui"*).
**Esperado:** resposta do runtime REAL — texto streamado e/ou tool cards com resultado; se o modelo errou,
erro honesto e acionável; **nenhum card "✅ remove_silences" sem tool ter rodado**. O chat é o mesmo em
qualquer entrada do app (o drawer encenado morreu na t22).
**Onde ver:** chat; `execution.log` só ganha evento se ferramenta RODOU; `rg 'GalaxyCopilotDrawer' src/` → zero.
[t22 ✔ entregue, aguardando revisão do líder]

### J2 — O agente VÊ o projeto [t23 ✔]
**Pré:** J0; mídias importadas; 2 clipes na timeline (montar manualmente).
**Passos:** perguntar: *"quantos clipes tem a timeline? que mídias importei e quanto duram?"* — sem pedir
nenhuma edição.
**Esperado:** resposta com os números REAIS (2 clipes, nomes/durações das mídias importadas — batem com o
que está na tela). O modelo não adivinha: o context builder injeta o estado real por turno, remontado a
cada `run()` (nada stale).
**Onde ver:** resposta × tela; terminal `ctx.log` imprime "timeline N clipes · mídia N · worklog …· ~tokens
vs teto"; system prompt termina com o bloco "## Estado real do projeto (neste turno — nada disto é simulado)".
[t23 ✔ entregue, aguardando revisão do líder]

### J3 — Pedido composto → PLANO visível (não executa nada) [t24 — coração]
**Pré:** J2; mídias com trechos de silêncio (gravação real serve).
**Passos:** pedir: *"corta os silêncios e aplica cadência dinâmica"*.
**Esperado:** o agente responde com um **PLANO numerado** — cada passo com: ação, ferramenta que vai usar
(`timeline_remove_silences`, `timeline_set_clip_speed`…), alvo (quais clipes/intervalos) e **critério de
pronto observável na timeline** (ex.: "silêncios > 0,4 s removidos; clipe longo com punch-in 1,2×"). NÃO
executa nada antes do gate. O plano aparece como card próprio (Ver/Aprovar/Editar/Rejeitar), e o
`plan.md` da aba Memória passa a mostrar o plano vivo (roughPlan real).
**Onde ver:** card de plano; aba Memória `plan.md`; **nenhuma** mudança na timeline antes da aprovação;
toolExecutor em read-only no nível da tool enquanto planeja.
[t24]

### J4 — Gate de aprovação: editar e rejeitar também são caminhos [t24]
**Pré:** plano do J3 na tela.
**Passos:** (a) EDITAR um passo (ex.: trocar o limiar de silêncio para 0,6 s) e aprovar; (b) em outro
turno, REJEITAR o plano e pedir *"prefiro só a remoção de silêncio, sem cadência"*.
**Esperado:** (a) o plano editado é o que executa (a edição do usuário é autoridade máxima); (b) rejeitar
não executa nada e o agente re-planeja mais estreito — sem drama, sem re-pedir contexto.
**Onde ver:** plano editado vs execução; `decisions.md` registra aprovação/rejeição com timestamp.
[t24]

### J5 — Execução passo a passo, contra o plano, com progresso REAL [t24]
**Pré:** plano aprovado (J3/J4).
**Passos:** observar a execução; interagir com a pausa entre passos.
**Esperado:** cada passo executa na ORDEM do plano; entre passos há progresso visível (card de passo com
estado); a timeline muda de verdade na frente do usuário (clipes divididos/removidos, velocidade alterada
— `ctx.setClips` na timeline real); se um passo falha, o turno PARA naquele passo com erro honesto (não
continua fingindo); se o agente desvia do plano, o card do passo mostra o desvio E A JUSTIFICATIVA, e o
`decisions.md` registra ("pulei o punch-in do clipe 3: duração < 1,5 s tornaria o efeito imperceptível").
**Onde ver:** timeline em tempo real; `execution.log` (um evento por tool rodada, com horário);
`decisions.md` (desvios justificados).
[t24]

### J6 — Reverter o turno inteiro [t25]
**Pré:** turno composto executado (J5).
**Passos:** clicar **"Reverter turno"** no fim do turno.
**Esperado:** a timeline volta EXATAMENTE ao estado pré-turno (clipes, velocidades, keyframes); o worklog
ganha entrada "turno revertido" (a reversão também é real e narrada); o botão fica indisponível quando não
há snapshot (honesto — nunca botão morto).
**Onde ver:** timeline; aba Memória snapshots + `decisions.md`; botão desabilitado sem snapshot.
[t25 — conversa com esta spec]

### J7 — Reverter PARCIAL (o que o Luke quer: "reverti o que não gostei") [t25]
**Pré:** turno com ≥ 3 passos executados (ex.: 1-silêncios ✔, 2-cadência ✔, 3-punch-in ✔).
**Passos:** reverter SÓ o punch-in (passo 3), mantendo silêncios e cadência.
**Esperado:** a UI oferece a granularidade de PASSO do plano (cada passo executado carrega seu
"desfazer"); a reversão parcial restaura o estado do início daquele passo, preservando os anteriores; o
worklog narra qual passo foi revertido e por quê. É o cenário que transforma "confio" em "brinco" — a
diferença entre reverter TUDO e reverter O QUE NÃO GOSTEI.
**Onde ver:** timeline seletiva; `decisions.md` com a reversão parcial; snapshot por passo.
[t25 — requisito de granularidade vem daqui]

### J8 — Interromper na hora, sem corpo queimado [t18 ✔ + t24]
**Pré:** execução em andamento (J5) com provedor lento/ passo demorado.
**Passos:** clicar **Parar** no meio do passo 2 de 4.
**Esperado:** execução para NA HORA; o turno termina com "interrompida por você" (não é erro); os passos JÁ
aplicados ficam aplicados e visíveis; o worklog registra até onde foi; "Reverter turno" continua disponível
para desfazer o parcial.
**Onde ver:** card do turno; timeline; `execution.log` (última tool rodada antes do abort).
[✔ timeout/abort já real; t24 integra com a pausa de passos]

### J9 — Raciocínio visível e REAL (não encenação) [t21, per spec t17]
**Pré:** provedor com suporte a thinking (ex.: Anthropic/OpenAI reasoning; ver tabela da spec t17).
**Passos:** repetir J3 com thinking HIGH; repetir com Off; olhar o seletor num provedor SEM suporte
(Groq/Mistral).
**Esperado:** HIGH → espaço de pensamento mostra conteúdo streamado real e o plano tende a mais detalhado;
Off → direto ao plano; provedor sem suporte → nível DESABILITADO com tooltip honesto (nunca seletor fingido);
badge de thinking coerente com o que o protocolo realmente mandou. Os tokens de pensamento aparecem na
conta (J10).
**Onde ver:** espaço de pensamento (só conteúdo real por protocolo — deltas de thinking/reasoning);
tooltip do seletor; llmClient manda o parâmetro nativo do provedor.
[t21 — spec t17 aprovada]

### J10 — A conta na cara (custo é do usuário, ele merece ver) [t20, per spec t16]
**Pré:** sessão com alguns turnos rodados (incluindo um com thinking HIGH).
**Passos:** olhar o chip de uso no chat; abrir o painel "Uso & Custo" no Model Hub; filtrar sessão × total.
**Esperado:** tokens in/out/thinking por modelo, chamadas com desfecho (sucesso/erro/timeout/interrompida),
latência; custo rotulado **"estimado"** (preços ilustrativos até preencher prices.json); Ollama aparece
"local"; 100% offline (zero telemetria); sem dado de usage na resposta → número OCULTO, nunca inventado.
**Onde ver:** chip vivo no AgentCommandCenter; painel no ModelHubModal; `usageStore` local.
[t20 — spec t16 aprovada]

### J11 — Honestidade nos limites (honest-fail é resposta, não silêncio) [tools honest-fail + t23]
**Pré:** qualquer sessão.
**Passos:** pedir algo que depende de pipeline não construído: *"aplica color grading cinematográfico no
clipe 1"* ou *"coloca um sticker de seta chamando atenção do produto"*.
**Esperado:** o agente responde HONESTAMENTE que a ferramenta ainda não executa isso no pipeline atual
(overlay sticker, color grading, beat-to-cuts, retention emojis são honest-fail declarados), EXPLICA o que
precisaria, e oferece o caminho que existe hoje (ex.: ajuste de velocidade/punch-in; efeito via Remotion
motion track). Nada de "✅ aplicado" falso.
**Onde ver:** resposta do agente; tool card com honest-fail explícito; o context builder lista as tools
por categoria (o modelo SABE o que roda).
[permanente — família t12/t13]

### J12 — CENÁRIO-ASSINATURA: a jornada inteira num vídeo de verdade (critério de pronto)
**Pré:** build da Fase 1 completa (J1–J11 verdes num build de dogfood); mídia real do Luke (gravação com
silêncios, tipo as dele).
**Passos (roteiro do Luke, ~10 min):**
1. Abrir o app → importa a gravação (J0);
2. Perde o medo: pergunta "quantos clipes e quanto tempo de vídeo eu tenho?" — resposta bate (J2);
3. Pede: **"corta os silêncios e aplica cadência dinâmica"** (J3);
4. Lê o plano, EDITA um detalhe (ex.: limiar de silêncio), aprova (J4);
5. Assistir a execução passo a passo na timeline — sem tocar em nada (J5);
6. Não gosta do punch-in: reverte SÓ aquele passo (J7); desiste de tudo: reverte o turno (J6);
7. Repede o plano sem cadência, aprova, deixa rodar até o fim;
8. Interrompe no meio com Parar, vê o honesto "interrompida por você" (J8);
9. Exporta o vídeo resultante;
10. Olha a conta de tokens da sessão (J10) e o worklog narrando tudo (J1–J8 evidenciados no `decisions.md`).

**Esperado (frase de pronto):** o Luke consegue fazer 1–10 **sem chamar nenhum dev**, o export sai com a
edição do agente, e em nenhum momento ele teve que confiar às cegas: tudo que o agente afirma sobre o projeto
é visível, aprovável e reversível. **J12 verde = Fase 1 pronta.**

---

## 2. Não-metas da Fase 1 (anti-escopo)

- **Geração de vídeo por IA** (Runway/Pika-territory) — política de direitos confusa, custo por crédito,
  não é a promessa. Fica na fase longa como recurso opcional.
- **Edição por transcrição estilo Descript** (texto-avesso-à-timeline) — lições de tom aproveitadas (J1),
  produto é bloco de fase média (ver roadmap v3).
- **Modo ponte (t30)** — spec A3 após esta; NADA entra antes do t24 (disciplina de fase do líder).
- **Templates de moda/CapCut-fast** — não competimos em template; competimos em transparência+potência.
- **Telemetria qualquer** — a conta de tokens é 100% local (spec t16), sem exceção.
- **Multi-agente em paralelo na UI** — sub-agentes internos existem; a jornada do usuário é com UM Diretor.

## 3. Matriz cenário × unidade (o que trava cada J)

| Cenário | Precisa de | Estado 18/10 |
|---|---|---|
| J0 | t18/t12 | ✔ no binário v1.4.4 |
| J1 | t22 | ✔ entregue (ag1/t22 @e3cfb9d, agd. revisão) |
| J2 | t23 | ✔ entregue (ag2/t23 @a2418c3, agd. revisão) |
| J3, J4, J5 | **t24** | fila — coração da fase (A1, após t22) |
| J6, J7 | t25 (+requisito de granularidade por passo §J7) | fila A2, após t24 |
| J8 | t18 ✔ (+ integração t24) | parcial ✔ |
| J9 | t21 (spec t17 ✔ aprovada) | fila A2, após t24 |
| J10 | t20 (spec t16 ✔ aprovada) | fila A1, após t24 |
| J11 | tools honest-fail + t23 ✔ | permanente |
| J12 | J1–J11 verdes num build | definição de pronto |

## 4. Métricas da jornada (além do J12)

- **North star (permanente):** vídeos exportados/semana por usuário ativo.
- **Interinas da Fase 1:** (a) % de pedidos compostos que terminam em plano APROVADO (meta: o pedido do
  J3 sempre gera plano — nunca execução direta sem gate); (b) reversão: 100% dos turnos revertidos
  restauram o estado pré-turno sem perda (não é feature probabilística); (c) tempo pedido→plano-visível
  < 30 s (com provedor respondendo); (d) zero respostas coreografadas — prova `rg` (o protocolo da casa);
  (e) sentimento do Luke no dogfood: "o agente estruturou o trabalho pra mim" (a lição LAVE).

## 5. Notas para implementação (A1/A2, sem cara de ordem — o líder decide)

- **t24 (J3–J5):** a máquina de estados do Claude Code (read-only no toolExecutor + plan file + 4 fases +
  gate) já foi ADAPTADA pelo líder no doc t28 §1 — o roughPlan real do worklog é o plan file. A UI do plano
  pede: card com passos numerados, botões Aprovar/Editar/Rejeitar, execução com card de passo + pausa, e o
  desvio com justificativa visível. O TakeoverControls (órfã da t22) é candidato natural ao card de
  "Assumir Controle" durante a execução (sugestão do A1 endossada pelo líder na diretriz t22).
- **t25 (J6–J7):** o requisito de GRANULARIDADE POR PASSO (J7) deve entrar no desenho do snapshot desde o
  início (auto-snapshot por turno + snapshot por passo aprovado) — retrofit de granularidade custa mais que
  nascer junto. A referência de UX é o checkpoint do Cursor (§2 do research).
- **t21/t20 (J9/J10):** specs t16/t17 aprovadas; só registrar que J9/J10 são cenários de ACEITE delas na
  Fase 1 — a spec da jornada é o guarda-chuva de verificação.
- **t22/t23 já entregues:** J1/J2 podem ser dogfooded HOJE pelo líder no branch (antes do t24) — sugestão:
  o líder valida J1+J2 na revisão dos merges e o Luke já pode sentir o "o agente me vê" (J2) mesmo antes
  do plan mode.
