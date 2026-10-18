# SPEC t16 — Painel de Uso & Custo por Modelo (GalaxyCut AI)

> Unidade **t16** (A3·Produto, P2) · SPEC para o **A1** arquitetar o contador no `llmClient`
> Referência de UX indicada pelo líder: **Zcode da Z.ai** (HUD compacto por modelo, expansível)
> Estado: proposta · data 18/10/2026 · depende de: nenhuma unidade (caminho limpo)

---

## 1. Problema e objetivo

O GalaxyCut AI é **BYOK**: o usuário paga os provedores diretamente pelas próprias chaves.
Hoje o app consome tokens nas chamadas do copiloto (inclusive o loop de até 10 iterações
de tool calls do `agentRuntime`) e não dá **nenhuma visibilidade** disso: nem tokens, nem
chamadas, nem latência, nem custo estimado. Quem usa o app não sabe o que uma sessão de
edição custou, nem qual modelo está comendo o orçamento — e o app que pede confiança não
pode esconder o consumo (mesma família de honestidade do t12/t13).

**Objetivo**: visibilidade local e rotulada do uso por modelo/provedor/sessão, medida na
fonte (resposta real do provedor), com custo **estimado** (nunca apresentado como fatura).

## 2. Princípios (inegociáveis)

1. **Só dados reais** — provenance `measured`: cada número exibido vem do campo de uso da
   resposta do provedor. Provedor não reporta → o campo fica **oculto**, nunca estimado
   por média ou palavra.
2. **Custo é sempre "estimado"** — rótulo visível; BYOK significa que a fonte de verdade
   do billing é o provedor. O painel é planejamento, não fatura.
3. **100% local** — nada sai do dispositivo (sem telemetria, sem endpoint). O mesmo
   princípio das chaves de API se aplica aos dados de uso.
4. **Ollama local = sem custo** — tokens e chamadas contam normal; custo mostra "local".

## 3. O que medir

**Por chamada** (granularidade mínima; agregações derivam dela):

| Medida | Fonte real | Nota |
|---|---|---|
| tokens de entrada (prompt) | campo de uso da resposta | inclui contexto de tool results das iterações |
| tokens de saída (completion) | idem | |
| tokens de pensamento | quando o provedor separa (t17: `thinkingTokens`) | exibir linha própria só se reportado |
| tokens em cache | quando reportado (ex.: OpenRouter/OpenAI cached) | informativo |
| resultado da chamada | `ChatResult.finishReason` + `aborted` | sucesso / erro / timeout / interrompida |
| latência total | tempo de volta da chamada em `chatWithTools` | p50/p95 por modelo na agregação |

**Agregações**: por modelo · por provedor · por sessão atual · acumulado (persistido).
O loop do `agentRuntime` chama `chatWithTools` até 10× por turno — cada iteração é uma
chamada contável (é isso que torna o painel honesto sobre turnos com ferramentas).

## 4. Onde medir (ponto único de instrumentação)

`src/lib/agent/llmClient.ts` — gargalo por onde TODA chamada passa
(`chatWithTools` → `callOpenAICompatible` / `callAnthropic` / `callGemini` / `callOllama`).

1. **Estender `ChatResult`** com `usage?: { promptTokens?: number; completionTokens?: number;
   totalTokens?: number; cachedTokens?: number; thinkingTokens?: number }` — campo
   opcional: se o provedor não reportar, fica `undefined` (regra 1).
2. **Parsing por protocolo** (campos exatos da resposta):

   | Protocolo | Campo na resposta |
   |---|---|
   | `openai-compatible` (OpenAI, DeepSeek, Groq, Mistral, OpenRouter, NVIDIA, custom) | `usage: { prompt_tokens, completion_tokens, total_tokens, prompt_tokens_details.cached_tokens? }` |
   | `anthropic` | `usage: { input_tokens, output_tokens, cache_read_input_tokens? }` |
   | `gemini` | `usageMetadata: { promptTokenCount, candidatesTokenCount, totalTokenCount, thoughtsTokenCount? }` |
   | `ollama` (nativo) | `prompt_eval_count`, `eval_count` |

3. **Store novo** `src/lib/agent/usageStore.ts` (A1 decide o nome): contador em memória +
   persistência `localStorage` (`galaxycut_usage_v1`), APIs: `recordCall(model, provider,
   usage, outcome, latencyMs)`, `getSession()`, `getTotals()`, `clearAll()`, `resetSession()`.
   Sem formatação/idioma — UI resolve.

## 5. Onde mostrar (UI)

Referência Zcode: **HUD compacto sempre visível + painel completo sob demanda**.

1. **Chip da sessão** no cabeçalho do `AgentCommandCenter` (harness): 
   `· 12 chamadas · 34.5k tokens · ~R$ 0,42` — tooltip com split entrada/saída.
   Atualiza ao vivo a cada chamada. Sem custo quando Ollama: `· local`.
2. **Painel completo** como bloco novo do `ModelHubModal` ("Uso & Custo"):
   - tabela por modelo: chamadas (✓/✗/⏱), tokens in/out, tokens de pensamento (se houver),
     latência p50/p95, custo estimado acumulado;
   - filtro `sessão atual | total`; botão "Limpar dados" (com confirmação);
   - rodapé fixo: "Custos estimados a partir de tabela local de preços — a fatura real é
     do provedor." (princípio 2, sempre visível).

## 6. Tabela de preços (dados, não código)

`docs/prices.json` versionado: USD por Mtok (entrada/saída) por `provider:model`,
com wildcard por provedor como fallback e `"unknown": true` para modelos sem preço
(colunas de custo exibem "—", nunca 0 nem chute). Exemplo de formato
(**valores ilustrativos** — preencher com valores consultados na implementação,
fonte e data em cada entrada):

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
- **Abort do usuário** (t11) → conta como chamada com outcome `interrompida` + tokens
  que o provedor reportou (germente nenhum).
- **Timeout** (t11) → outcome `timeout`; custo 0 tokens.
- **Erro 4xx/5xx** → outcome `erro`; sem tokens.
- **Troca de modelo no meio da sessão** → linhas separadas por modelo (é o objetivo).
- **Reset de sessão do worklog** → `resetSession()` zera o filtro "sessão atual" sem
  apagar o acumulado.

## 8. Não-metas

Enforcement de cota/limite (é visibilidade, não bloqueio) · multiusuário · telemetria
remota · billing real · estimativa de custo para modelos sem preço.

## 9. Critérios de aceite (roteiro do testador)

1. Sessão nova → chip e painel em zero (estado honesto).
2. Uma mensagem simples ao copiloto → chamadas ≥ 1; tokens > 0 se o provedor reporta
   (confirmar com o painel do provedor se quiser cruzar); custo aparece com "estimado".
3. Turno com ferramentas → chamadas sobem por iteração do loop (visível no painel).
4. Ollama local → tokens contam, custo mostra "local".
5. "Limpar dados" → zera e persiste após reload.
6. Nenhum número exibido sem proveniência medida (revisão de código: sem fallback plantado).

## 10. Notas de implementação (para o A1)

- Tocar em: `llmClient.ts` (parsing + `usage` em `ChatResult`), `usageStore.ts` (novo),
  `AgentCommandCenter.tsx` (chip), `ModelHubModal.tsx` (bloco), `docs/prices.json` (novo).
- **Não** instrumentar `providers.ts` (listagem/teste de modelo) na 1ª versão — só
  conversas do runtime; listing de catálogo é outra unidade se valer a pena.
- i18n: strings em `i18n.ts` (en/pt/es) seguindo o padrão dos componentes existentes.
- Rótulo de provenance no painel ("medido na resposta do provedor") — mesma gramática do
  protocolo experiment-suite (`measured`) indicado pelo líder para t12/t13.
