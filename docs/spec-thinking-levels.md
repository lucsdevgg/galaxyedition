# SPEC t17 — Thinking Levels reais + Espaço de Pensamento visível (GalaxyCut AI)

> Unidade **t17** (A3·Produto, P2) · SPEC para o **A1** implementar no `llmClient` + UI
> Diretriz do líder: mapa de níveis nativos por provedor/modelo + fallback Off/Low/High/Max
> + o 'espaço de pensamento' visível pré-resposta (evoluir ThinkingBox)
> Estado: proposta · data 18/10/2026 · integra com: t16 (tokens de pensamento), t11 (timeout)

---

## 1. Diagnóstico honesto do estado atual (a ferida)

`ThinkingLevel` **existe, mas é encenação** — mesma família dos bugs t12/t13:

- `src/lib/agent/types.ts:5` — tipo `'fast_action' | 'balanced_director' | 'deep_research'`;
- selecionável no `ModelHubModal.tsx:798`, badge no `ThinkingBox.tsx`, default
  `'balanced_director'` em `subAgentRouter.ts:245`;
- `GalaxyCopilotDrawer.tsx:269` **hardcoda** `thinkingLevel="balanced_director"`;
- **`llmClient.ts` não tem uma única referência a thinking/reasoning** — o nível
  escolhido nunca sai da UI. O usuário escolhe "Deep Director (Nível 3)" e nada muda.

O corte cirúrgico desta SPEC: tornar o controle **real por provedor** e, quando o
provedor não suporta, **dizer isso na cara** (nunca fingir).

## 2. Modelo normalizado: Off / Low / High / Max

Quatro níveis normalizados, migrando os 3 nomes atuais (tradução honesta na UI):

| Nível | Rótulo na UI (pt) | Equivalente atual | Intenção |
|---|---|---|---|
| `off` | Direto | — (não existia) | sem raciocínio estendido; mais barato/rápido |
| `low` | Rápido | `fast_action` | raciocínio enxuto |
| `high` | Equilibrado | `balanced_director` | padrão do dia a dia |
| `max` | Pesquisador | `deep_research` | orçamento de pensamento generoso |

Persistência: escolha por `provider:model` em `localStorage` (mudar de modelo lembra a
última escolha daquele modelo). Default global: `high` (paridade com o comportamento
que a UI já promete); sugerir `off` no onboarding para quem prioriza custo.

## 3. Mapa de suporte nativo por provedor (o coração da SPEC)

Cada protocolo injeta o parâmetro REAL; sem suporte → UI desabilita a opção e mostra
"não suportado neste modelo" (regra de honestidade: **nunca fingir suporte**).

| Provedor (protocolo) | Mecanismo nativo | off | low | high | max | Observações |
|---|---|---|---|---|---|---|
| OpenAI (`openai-compatible`, modelos o-series/gpt-5) | `reasoning_effort` | (1) | `low`/`minimal` | `medium`→`high` mapear | `high` | (1) modelos só-raciocínio não têm off: UI desabilita `off` |
| Anthropic (`anthropic`) | `thinking: { type: 'enabled', budget_tokens: N }` | ausente | ~2.000 | ~8.000 | ~32.000 (clamp no teto do modelo, mínimo 1.024) | thoughts streamam como delta (ver §5) |
| Google Gemini (`gemini`) | `generationConfig.thinkingConfig.thinkingBudget` | `0` | ~2.000 | ~8.000 | ~24.000 (teto 2.5-pro) | `includeThoughts: true` para o espaço de pensamento |
| DeepSeek (`openai-compatible`) | **não é parâmetro — é o modelo** (`deepseek-chat` vs `deepseek-reasoner`) | chat | — | reasoner | — | UI mostra "controle nativo não disponível: troque o modelo" em vez de fingir nível |
| OpenRouter (`openai-compatible`) | `reasoning: { effort: 'low'\|'medium'\|'high' }` | omitir campo | `low` | `medium` | `high` | roteia para modelos que suportam; modelo sem suporte ignora (mostrar aviso 1×) |
| Ollama (`ollama`) | campo `think` | `false`/ausente | `true` (ou `'low'` se aceitar nível) | `'medium'` | `'high'` | degradar com graça: se a string de nível der 400, tentar boolean |
| Groq (`openai-compatible`) | sem parâmetro nativo | ✔(nada a fazer) | ✘ | ✘ | ✘ | modelos de raciocínio hospedados rodam sempre; UI desabilita low/high/max |
| Mistral (`openai-compatible`) | sem parâmetro (hoje) | ✔ | ✘ | ✘ | ✘ | reavaliar quando a API publicar controle |
| NVIDIA NIM / custom (`openai-compatible`) | tentar `reasoning_effort` | ✔ | ? | ? | ? | se 400, desligar silenciosamente E avisar 1× ("não suportado") — nunca loopar erro |

Capacidade por MODELO, não só por provedor: a detecção usa padrão de model-id
(ex.: OpenAI `o1|o3|o4|gpt-5*`; Gemini `2.5*`; Ollama `qwen3|r1*`), com override manual
possível em `docs/thinking-support.json` (mesma gramática de manutenção do `prices.json`
da t16 — tabela de dados revisável, não código).

## 4. Integração técnica

1. `ChatRequestOptions` ganha `thinkingLevel?: 'off' | 'low' | 'high' | 'max'`
   (irmão do `timeoutMs` do t11).
2. `llmClient.ts`: um helper `thinkingParams(protocol, model, level)` retorna o corpo
   extra por protocolo (tabela do §3) — os 4 `callX()` apenas fazem spread no body.
   Nível `off` + protocolo sem mecanismo = **não enviar nada** (comportamento atual).
3. `agentRuntime.run()` passa o nível da config do diretor (e dos sub-agentes, se a
   config por sub-agente existir no router).
4. Migração do tipo: `ThinkingLevel` vira `'off' | 'low' | 'high' | 'max'`; os 3 valores
   antigos em `localStorage` migram (`fast_action→low`, `balanced_director→high`,
   `deep_research→max`) com migration one-shot.
5. `GalaxyCopilotDrawer` deixa de hardcodar — lê da config (mata o último ponto de
   encenação do drawer; o drawer inteiro cai no F0.3).

## 5. O espaço de pensamento visível pré-resposta (evoluir ThinkingBox)

**Hoje** o usuário vê: badge do nível (mentira — não afeta nada), `activeThoughts`
(etapas sintéticas do runtime: "analisando mídia…") e status de tool. **Amanhã**:

1. **Pensamento REAL do modelo** em bloco próprio, colapsável, monoespaçado, rótulo
   "Pensamento do modelo" com provenance `measured` (só renderiza o que de fato
   streamou): deltas de thinking do Anthropic (`thinking_delta`), thoughts do Gemini
   (`includeThoughts`), `reasoning_content` do DeepSeek-reasoner, reasoning do OpenRouter.
   Provedor não expõe → bloco não aparece (não é placeholder, não é animação fake).
2. **Atividade do agente** (etapas do runtime, tool calls, watchdogs do t11) continua —
   mas visualmente SEPARADA do pensamento do modelo (dois blocos distintos, dois rótulos:
   "agente" × "modelo"). O ThinkingCard do AgentCommandCenter ganha a mesma separação.
3. **Enquanto espera** (pré-primeiro-token): spinner honesto com o que é verdade no
   momento ("aguardando o modelo…" + nível ATIVO mostrado — agora verdadeiro). Nada de
   passos inventados.
4. Contagem de tokens de pensamento no painel da t16 (quando o provedor reporta
   `thoughtsTokenCount`/equivalente) — fecha o ciclo custo×raciocínio.

## 6. UX do seletor (ModelHubModal + Command Center)

- Seletor segmentado Off/Direto · Low/Rápido · High/Equilibrado · Max/Pesquisador;
  opções não suportadas pelo modelo atual ficam **desabilitadas com tooltip**
  ("este modelo não expõe controle de raciocínio").
- Trocar nível = vale para a próxima mensagem (sem retrabalhar a conversa).
- Modelos fixos (DeepSeek): banner inline honesto — "este modelo sempre raciocina
  (reasoner) ou nunca raciocina (chat); o controle muda com a troca de modelo".

## 7. Critérios de aceite (roteiro do testador)

1. Com DeepSeek-chat selecionado: seletor mostra "sem controle neste modelo" — e a
   requisição NÃO envia parâmetro de raciocínio (verificável no log de rede/retorno).
2. Com Anthropic + `max`: latência e tokens de saída/pensamento sobem visivelmente vs
   `low`; o espaço de pensamento mostra conteúdo real streamado.
3. Com Ollama qwen3 + `think`: saída muda entre off e high (presença de raciocínio).
4. Com Groq/Mistral: low/high/max desabilitados; `off` selecionável e inócuo.
5. Drawer do copiloto não hardcoda mais o nível (código).
6. Nenhum texto de "raciocínio" renderiza sem conteúdo real de modelo (revisão).

## 8. Não-metas

Benchmark de qualidade por nível · seleção automática de nível · reescrever o ThinkingCard
inteiro (só a separação de blocos) · suportar provedores não listados sem tabela.

## 9. Notas de implementação (para o A1)

- Ordem sugerida: `llmClient` (params + deltas de thinking no stream) → tipos/migração →
  `ThinkingBox`/`AgentCommandCenter` (blocos separados) → ModelHub (seletor) →
  `docs/thinking-support.json`.
- Os deltas de thinking precisam sobreviver ao race do t11 (o race resolve a PROMISE
  inteira; o streaming de deltas acontece no evento incremental — instrumentar sem
  quebrar o abort do Parar).
- Riscos: APIs mudam rápido (reasoning_effort/thinkingBudget) → tabela de dados +
  degradação com graça (400 → desliga e avisa 1×) são a defesa.
- i18n en/pt/es no padrão da casa.
