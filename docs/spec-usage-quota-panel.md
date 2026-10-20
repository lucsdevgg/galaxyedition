# SPEC t16 — Painel de Uso & Custo por Modelo (GalaxyCut AI)

> Unidade **t16** (A3·Produto, P2) · SPEC para o **A3** executar na **t20** (o AUTOR implementa
> a própria spec — redistribuição do líder, 18/10) · Referência de UX: **Zcode da Z.ai**
> (HUD compacto por modelo, expansível) · **v2 REBASEADA para agZ/fase-1 @609c9a9** (mundo
> pós-t22/t23/t24: uma superfície de conversa, context builder por turno, plan mode no nível
> da tool) · Original: ag3/t16 @e362b8c (aprovada pelo líder, base antiga) · depende de:
> nada (caminho limpo); CONVERSA com t21 (tokens de pensamento) na zona compartilhada
> `llmClient.ts` — regiões distintas, A2 aterra primeiro (diretriz do líder)

---

## 1. Problema e objetivo

O GalaxyCut AI é **BYOK**: o usuário paga os provedores diretamente pelas próprias chaves.
Hoje o app consome tokens nas chamadas do copiloto (o loop de até 10 iterações de tool calls
do `agentRuntime` por turno — e, desde a t24, **também** a `plan_propose` e as chamadas de
execução passo a passo) e não dá **nenhuma visibilidade** disso: nem tokens, nem chamadas,
nem latência, nem custo estimado. Quem usa o app não sabe o que uma sessão de edição custou,
nem qual modelo está comendo o orçamento — e o app que pede confiança não pode esconder o
consumo (mesma família de honestidade do t12/t13, agora com endereço no **J10 da spec da
jornada**: "a conta na cara, porque o custo é do usuário").

**Objetivo**: visibilidade local e rotulada do uso por modelo/provedor/sessão, medida na
fonte (resposta real do provedor), com custo **estimado** (nunca apresentado como fatura).

## 2. Princípios (inegociáveis)

1. **Só dados reais** — provenance `measured`: cada número exibido vem do campo de uso da
   resposta do provedor. Provedor não reporta → o campo fica **oculto**, nunca estimado
   por média ou palavra. (Mesma gramática do t23: vazio declarado, nada inventado.)
2. **Custo é sempre "estimado"** — rótulo visível; BYOK significa que a fonte de verdade
   do billing é o provedor. O painel é planejamento, não fatura.
3. **100% local** — nada sai do dispositivo (sem telemetria, sem endpoint). O mesmo
   princípio das chaves de API se aplica aos dados de uso.
4. **Ollama local = sem custo** — tokens e chamadas contam normal; custo mostra "local".
5. **Todo cérebro paga a mesma conta** — chamadas do diretor, de sub-agentes
   (`subagent_delegate_task`, `agentRuntime.ts:249`) e do plan mode da t24 passam pelo
   MESMO gargalo e contam igual. Não existe consumo invisível por caminho alternativo.

## 3. O que medir

**Por chamada** (granularidade mínima; agregações derivam dela):

| Medida | Fonte real | Nota |
|---|---|---|
| tokens de entrada (prompt) | campo de uso da resposta | inclui contexto de tool results das iterações e o bloco do builder t23 |
| tokens de saída (completion) | idem | |
| tokens de pensamento | `ChatResult.reasoningTokens` (t21 — contrato A2×A3 selado, um-parser-por-fato; aprovação do líder EX2) | exibir linha própria só se reportado — é o cross-link J9→J10 |
| tokens em cache | quando reportado (ex.: OpenRouter/OpenAI cached) | informativo |
| resultado da chamada | `ChatResult.finishReason` + `aborted` (t11/t18 ✔ já na base) | sucesso / erro / timeout / interrompida |
| latência total | tempo de volta da chamada em `chatWithTools` | p50/p95 por modelo na agregação |

**Agregações**: por modelo · por provedor · por sessão atual · acumulado (persistido).
O loop do `agentRuntime` chama `chatWithTools` até 10× por turno; o plano da t24 adiciona
a chamada de proposta e uma por passo aprovado — cada uma é uma chamada contável (é isso
que torna o painel honesto sobre turnos com ferramentas E sobre o preço do plan mode).

## 4. Onde medir (ponto único de instrumentação)

`src/lib/agent/llmClient.ts` — gargalo por onde TODA chamada passa
(`chatWithTools` → `callOpenAICompatible` / `callAnthropic` / `callGemini` / `callOllama`).
Verificado na base 609c9a9: `ChatResult` (llmClient.ts:55-62) hoje tem
`text/toolCalls/finishReason/raw/aborted` — **`usage` ainda NÃO existe** (o ponto de
extensão está livre, sem conflito com o que já entrou).

1. **Estender `ChatResult`** com `usage?: { promptTokens?: number; completionTokens?: number;
   totalTokens?: number; cachedTokens?: number }` — campo opcional: se o provedor
   não reportar, fica `undefined` (regra 1). **[contrato A2×A3, aprovado pelo líder
   EX2]** `thinkingTokens` NÃO mora aqui: pensamento vem do campo DISJUNTO
   `reasoningTokens` (t21) — um-parser-por-fato.
2. **Parsing por protocolo** (campos exatos da resposta):

   | Protocolo | Campo na resposta |
   |---|---|
   | `openai-compatible` (OpenAI, DeepSeek, Groq, Mistral, OpenRouter, NVIDIA, custom) | `usage: { prompt_tokens, completion_tokens, total_tokens, prompt_tokens_details.cached_tokens? }` |
   | `anthropic` | `usage: { input_tokens, output_tokens, cache_read_input_tokens? }` |
   | `gemini` | `usageMetadata: { promptTokenCount, candidatesTokenCount, totalTokenCount, thoughtsTokenCount? }` |
   | `ollama` (nativo) | `prompt_eval_count`, `eval_count` |

   Campos de PENSAMENTO (`usage.reasoning_tokens`, `thoughtsTokenCount`, blocos
   `type:'thinking'`) ficam FORA do parsing de usage — fato único do parser da t21
   (contrato: o painel CONSUME `reasoningTokens`, não reparsa o raw).
3. **Store novo** `src/lib/agent/usageStore.ts` (nome da t20): contador em memória +
   persistência `localStorage` (`galaxycut_usage_v1`), APIs: `recordCall(model, provider,
   usage, outcome, latencyMs, thinkingTokens?)` (o 6º parâmetro consome
   `ChatResult.reasoningTokens` da t21 — coluna informativa, nunca multiplicador de
   custo), `getSession()`, `getTotals()`, `clearAll()`, `resetSession()` e
   **[etapa 3]** `subscribe(listener)` — liveness da UI SEM timers: o gargalo anota,
   o store emite, chip e painel re-renderizam na hora (Q2 em tempo real por
   eventos, molde `planMode.subscribe`; a casa não coreografa estado com intervalo).
   Sem formatação/idioma no store — a formatação pt é módulo puro próprio
   (`src/lib/agent/usageFormat.ts`, etapa 3), testável em Node; a UI só renderiza.

## 5. Onde mostrar (UI)

Referência Zcode: **HUD compacto sempre visível + painel completo sob demanda**.

1. **Chip da sessão** no cabeçalho do `AgentCommandCenter`
   (`src/components/harness/AgentCommandCenter.tsx`): faixa HUD fixa no TOPO do painel
   do copiloto (acima do feed, sempre visível): `· 12 chamadas · 34,5k tokens · ~R$ 0,42`
   (pt: vírgula decimal) — tooltip com split entrada/saída (+ pensamento quando houver).
   Atualiza ao vivo a cada chamada via `subscribe` (zero timers). Sem custo quando só
   Ollama: `· local`; modelo sem preço honesto: `· custo —` (nunca 0,00 inventado).
2. **Painel completo** como bloco novo do `ModelHubModal`
   (`src/components/agent/ModelHubModal.tsx`, 844 linhas) — "Uso & Custo":
   - tabela por modelo: chamadas (✓/✗/⏱), tokens in/out, tokens de pensamento (se houver),
     latência p50/p95, custo estimado acumulado;
   - filtro `sessão atual | total`; botão "Limpar dados" (com confirmação);
   - rodapé fixo: "Custos estimados a partir de tabela local de preços — a fatura real é
     do provedor." (princípio 2, sempre visível).

## 6. Tabela de preços (dados, não código)

`docs/prices.json` versionado (não existe na base — a t20 o cria): USD por Mtok
(entrada/saída) por `provider:model`, com wildcard por provedor como fallback e
`"unknown": true` para modelos sem preço (colunas de custo exibem "—", nunca 0 nem chute).
Exemplo de formato (**valores ilustrativos** — preencher com valores consultados na
implementação, fonte e data em cada entrada):

```json
{
  "_provenance": "ilustrativo — substituir por valores consultados (provider pricing page) na implementação",
  "openai:gpt-4o": { "in": 2.5, "out": 10, "src": "openai.com/pricing", "date": "2026-10-18" },
  "anthropic:claude-*": { "in": 3, "out": 15, "src": "…", "date": "…" },
  "deepseek:deepseek-chat": { "in": 0.27, "out": 1.1, "src": "…", "date": "…" },
  "ollama_local:*": { "local": true }
}
```

Manutenção: o app nunca baixa tabela remota; atualizar = commit novo (revisável).

## 7. Casos de borda

- **Streaming sem usage** → omitir tokens daquela chamada; chamada/latência/resultado
  contam normal (honesto: "tokens não reportados nesta chamada").
- **Abort do usuário** (t11/t18 → `aborted:true` na base) → conta como chamada com outcome
  `interrompida` + tokens que o provedor reportou (geralmente nenhum).
- **Timeout** (t11) → outcome `timeout`; custo 0 tokens.
- **Erro 4xx/5xx** → outcome `erro`; sem tokens.
- **Troca de modelo no meio da sessão** → linhas separadas por modelo (é o objetivo).
- **Turno com plano aprovado (t24)** → `plan_propose` + uma chamada por passo aparecem
  como chamadas normais do turno — o usuário vê que o plano tem preço.
- **Reset de sessão do worklog** → `resetSession()` zera o filtro "sessão atual" sem
  apagar o acumulado.

## 8. Não-metas

Enforcement de cota/limite (é visibilidade, não bloqueio) · multiusuário · telemetria
remota · billing real · estimativa de custo para modelos sem preço · medir consumo do
plan mode externo (o da ponte, t30 — outra conta, outro relógio).

## 9. Cenários de aceitação Q0–Q6 (gramática J: pré · passos · esperado · onde ver · unidade)

> Estes cenários **sustentam o J10** da `spec-copilot-journey.md` (a conta na cara).
> Executáveis por um humano sem dev, no estilo do roteiro J12.

### Q0 — Estado zero honesto
**Pré:** app recém-instalado / dados limpos; sessão nova.
**Passos:** abrir o copiloto (superfície única, `AgentHarnessWorkspace`).
**Esperado:** chip "· 0 chamadas · 0 tokens"; painel em zero com estado declarado —
não "—" fingindo carregamento, é zero DE VERDADE.
**Onde ver:** chip no `AgentCommandCenter`; painel "Uso & Custo" no `ModelHubModal`.
[t20]

### Q1 — Uma mensagem, números reais
**Pré:** Q0; BYOK configurado com provedor que reporta usage.
**Passos:** mandar uma mensagem simples; abrir o painel.
**Esperado:** chamadas ≥ 1; tokens > 0 vindos da resposta REAL; custo aparece com rótulo
"estimado"; nenhuma célula inventada.
**Onde ver:** painel; (cruzamento opcional) painel de usage do provedor.
[t20]

### Q2 — Turno com ferramentas
**Pré:** Q1; pedir uma edição que use tools.
**Passos:** acompanhar o painel durante o turno.
**Esperado:** chamadas sobem por iteração do loop (até 10×); o usuário vê o turno
"engordando" a conta em tempo real.
**Onde ver:** painel com filtro "sessão atual"; `usageStore`.
[t20]

### Q3 — O plano tem preço visível (mundo t24)
**Pré:** Q1; plan mode ativo (t24 ✔ na base).
**Passos:** pedir algo composto; aprovar o plano; deixar executar 3 passos.
**Esperado:** a `plan_propose` e as chamadas por passo aparecem como chamadas normais do
turno (nada de consumo invisível); a conta do turno reflete plano+execução.
**Onde ver:** chip vivo durante a execução passo a passo; painel detalhado.
[t20 × t24]

### Q4 — Ollama é local de verdade
**Pré:** provedor Ollama configurado.
**Passos:** rodar um turno; olhar chip e painel.
**Esperado:** tokens e chamadas contam normal; custo mostra "local"; zero chamada a
endpoint externo de uso.
**Onde ver:** chip "· local"; painel.
[t20]

### Q5 — Tokens de pensamento na conta (cross-link J9→J10)
**Pré:** provedor que separa thinking (ex.: Anthropic; t21 ✔ com nível HIGH).
**Passos:** rodar um turno com thinking HIGH; abrir o painel.
**Esperado:** linha própria "tokens de pensamento" com o número REPORTADO; provedor sem
separação → linha OCULTA (nunca zero chutado). Fecha o ciclo custo×raciocínio do J9.
**Onde ver:** painel (linha thinking); espaço de pensamento do t21.
[t20 × t21]

### Q6 — Limpar é limpar; privacidade é privacidade
**Pré:** painel com dados.
**Passos:** "Limpar dados" → confirmar → reload → inspecionar código/rede.
**Esperado:** zera E persiste após reload; nenhum dado de uso sai do dispositivo
(revisão: `rg` do fluxo de uso não encontra fetch fora dos provedores de LLM).
**Onde ver:** painel; revisão de código.
[t20]

## 10. Notas de implementação (para o A3 — t20)

- Tocar em: `llmClient.ts` (parsing + `usage` em `ChatResult`), `usageStore.ts` (novo),
  `AgentCommandCenter.tsx` (chip), `ModelHubModal.tsx` (bloco), `docs/prices.json` (novo).
- **Zona compartilhada `llmClient.ts`** com a t21 (A2: params de thinking) — regiões
  distintas; A2 aterra primeiro; a t20 rebasa cedo (diretriz do líder 18/10).
- **Não** instrumentar `providers.ts` (listagem/teste de modelo) na 1ª versão — só
  conversas do runtime; listing de catálogo é outra unidade se valer a pena.
- i18n: **[EX2 da diretriz t20, 19/10]** SEM mecanismo de i18n novo — strings **pt fixas**
  na UI, como a superfície viva da casa hoje (decisão igual à da t21/A2);
  internacionalizar nasce tarefa própria quando a casa quiser. (A nota anterior citava
  `i18n.ts` en/pt/es — sobrevivência da v1, sobrescrita pela diretriz.)
- Entrega em 3 etapas (diretriz t20): **etapa 1** = `usageStore.ts` + `docs/prices.json` +
  `scripts/verify-usage-quota.mjs` (zero llmClient, zero UI); **etapa 2** = parsing nos
  4 callX + `usage` em `ChatResult` (só após FEITO t21 — zona compartilhada);
  **etapa 3** = chip + painel 5º tab + strings pt.
- Rótulo de provenance no painel ("medido na resposta do provedor") — mesma gramática do
  protocolo experiment-suite (`measured`) indicado pelo líder para t12/t13.
- **[etapa 2, implementada]** A instrumentação mora no GARGALO `chatWithTools` (um único
  sítio de `recordCall` em todo o llmClient): diretor, sub-agentes e plan mode pagam a
  mesma conta POR CONSTRUÇÃO (princípio 5, Q3 automático). Erro de configuração
  pré-chamada (sem modelo/URL) NÃO é anotado — chamada que não houve não entra na conta.
  `providers.ts` (listagem/teste de catálogo) segue NÃO instrumentado (nota acima viva).
- **[etapa 3, implementada]** Formatação pt em `src/lib/agent/usageFormat.ts` (puro,
  sem React/rede/timers, determinístico — vírgula decimal sem depender de ICU do
  ambiente): o verify afirma a STRING exata ("34,5k", "R$ 30,39").
- **[etapa 3, borda §7 dormente registrada]** "Reset de sessão do worklog → `resetSession()`":
  a API existe e é provada, mas NÃO existe hoje gatilho de reset de sessão do worklog na
  UI da casa — nada foi ligado a código morto (gramática EX3/t31). Quando a casa criar o
  gatilho, a ligação é 1 linha e a prova já a cobre.
- Prova de unidade no padrão da casa: script verify re-executável (nó puro, asserções
  contadas — molde: `verify-context-builder.mjs` 43 asserções t23, `verify-plan-mode.mjs`
  63 t24) + `rg` de zero telemetria.
