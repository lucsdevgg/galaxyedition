# SPEC t17 — Thinking Levels reais + Espaço de Pensamento visível (GalaxyCut AI)

> Unidade **t17** (A3·Produto, P2) · SPEC para o **A2** executar na **t21** (território dele:
> `llmClient`/providers desde a t19 — redistribuição do líder, 18/10) · Diretriz original do
> líder: mapa de níveis nativos por provedor/modelo + fallback Off/Low/High/Max + o 'espaço
> de pensamento' visível pré-resposta · **v2 REBASEADA para agZ/fase-1 @609c9a9** (mundo
> pós-t22/t23/t24: drawer demolido, uma superfície, plan mode na tool) · Original: ag3/t17
> @c4e7e08 (aprovada pelo líder, base antiga) · integra com: t16/t20 (tokens de pensamento
> na conta — J9↔J10), t11/t18 (timeouts/abort) · CONVERSA com t20 na zona compartilhada
> `llmClient.ts` — A2 aterra primeiro (diretriz do líder)

---

## 1. Diagnóstico honesto do estado atual (a ferida, re-medida na base 609c9a9)

`ThinkingLevel` **existe, mas é encenação** — mesma família dos bugs t12/t13:

- `src/lib/agent/types.ts:5` — tipo `'fast_action' | 'balanced_director' | 'deep_research'`
  (inalterado desde a spec v1);
- selecionável no `ModelHubModal.tsx:784` (v1 dizia :798 — o arquivo andou), badge no
  `ThinkingBox.tsx:30`, default `'balanced_director'` em `subAgentRouter.ts:245` e uso em
  `ModelProvisioningWizard.tsx:200`;
- **`llmClient.ts` não tem uma única referência a thinking/reasoning** (re-conferido na
  base 609c9a9: zero ocorrências) — o nível escolhido nunca sai da UI. O usuário escolhe
  "Deep Director (Nível 3)" e nada muda;
- **NOVIDADE da t22 que MELHORA esta spec**: o hardcode `GalaxyCopilotDrawer.tsx:269`
  (`thinkingLevel="balanced_director"`) **morreu com o drawer demolido** — o pior sítio
  de encenação já saiu do mapa por conta da t22. E o `ThinkingBox.tsx` (88 linhas) é hoje
  **órfã registrada** (`EditorShell.tsx:28`, endossada pelo líder "fica pro t21") — a
  superfície de exibição EXISTE, está limpa, e espera consumidor de verdade.

O corte cirúrgico desta SPEC segue o mesmo: tornar o controle **real por provedor** e, quando
o provedor não suporta, **dizer isso na cara** (nunca fingir). Na base nova há ainda o
padrão-mestre a seguir: o t24 fez o plano sair do prompt e virar máquina de estados NO NÍVEL
DA TOOL — o thinking sai da UI e vira parâmetro REAL na chamada, mesma lição.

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
que a UI já promete — hoje `balanced_director`); sugerir `off` no onboarding para quem
prioriza custo (a conta do J10 mostra o porquê).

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
   config por sub-agente existir no router — `subAgentRouter.ts:245` é o default vivo).
4. Migração do tipo: `ThinkingLevel` vira `'off' | 'low' | 'high' | 'max'`; os 3 valores
   antigos em `localStorage` migram (`fast_action→low`, `balanced_director→high`,
   `deep_research→max`) com migration one-shot.
5. ~~`GalaxyCopilotDrawer` deixa de hardcodar~~ **[REMOVIDO na v2 — a t22 demoliu o drawer
   inteiro]**: o único consumidor vivo da UI agora é a superfície única
   (`AgentHarnessWorkspace` → `AgentCommandCenter`, 976 linhas) e o `ModelProvisioningWizard`
   (setup, `:200`); nenhum hardcode de nível sobreviveu à t22 — a t21 só PRECISA fazer o
   parâmetro ser real e o seletor honesto.

## 5. O espaço de pensamento visível pré-resposta (evoluir ThinkingBox — órfã da t22)

**Hoje** o usuário vê: seletor (encenação — não afeta nada), `activeThoughts`
(etapas sintéticas do runtime no `ThinkingCard`, `AgentCommandCenter.tsx:425/655`) e
status de tool. O `ThinkingBox.tsx` (88 linhas) é órfã registrada AGUARDANDO este
consumidor de verdade. **Amanhã**:

1. **Pensamento REAL do modelo** em bloco próprio, colapsável, monoespaçado, rótulo
   "Pensamento do modelo" com provenance `measured` (só renderiza o que de fato
   streamou): deltas de thinking do Anthropic (`thinking_delta`), thoughts do Gemini
   (`includeThoughts`), `reasoning_content` do DeepSeek-reasoner, reasoning do OpenRouter.
   Provedor não expõe → bloco não aparece (não é placeholder, não é animação fake).
2. **Atividade do agente** (etapas do runtime, tool calls, watchdogs do t11/t18) continua —
   mas visualmente SEPARADA do pensamento do modelo (dois blocos distintos, dois rótulos:
   "agente" × "modelo"). O `ThinkingCard` do `AgentCommandCenter` ganha a mesma separação.
3. **Enquanto espera** (pré-primeiro-token): spinner honesto com o que é verdade no
   momento ("aguardando o modelo…" + nível ATIVO mostrado — agora verdadeiro). Nada de
   passos inventados. (Família J11: honest-fail como resposta; aqui, honest-espera.)
4. Contagem de tokens de pensamento no painel da t16/t20 (quando o provedor reporta
   `thoughtsTokenCount`/equivalente) — fecha o ciclo custo×raciocínio (J9→J10).

## 6. UX do seletor (ModelHubModal + Command Center)

- Seletor segmentado Off/Direto · Low/Rápido · High/Equilibrado · Max/Pesquisador
  (`ModelHubModal.tsx:784` é o sítio vivo hoje);
  opções não suportadas pelo modelo atual ficam **desabilitadas com tooltip**
  ("este modelo não expõe controle de raciocínio").
- Trocar nível = vale para a próxima mensagem (sem retrabalhar a conversa).
- Modelos fixos (DeepSeek): banner inline honesto — "este modelo sempre raciocina
  (reasoner) ou nunca raciocina (chat); o controle muda com a troca de modelo".

## 7. Cenários de aceitação N0–N6 (gramática J: pré · passos · esperado · onde ver · unidade)

> Estes cenários **sustentam o J9** da `spec-copilot-journey.md` (raciocínio visível e
> REAL). Executáveis por um humano sem dev.

### N0 — Sem controle é dito na cara
**Pré:** modelo SEM parâmetro de thinking (ex.: `deepseek-chat`, Groq, Mistral).
**Passos:** abrir o seletor; mandar uma mensagem; inspecionar a requisição.
**Esperado:** seletor mostra "sem controle neste modelo" (desabilitado com tooltip); a
requisição NÃO envia parâmetro de raciocínio (verificável no log de rede); nenhuma
opção fingida selecionável.
**Onde ver:** `ModelHubModal` (tooltip); requisição no devtools.
[t21]

### N1 — Nível alto muda o mundo REAL
**Pré:** Anthropic configurado (budget_tokens suportado).
**Passos:** repetir um pedido composto com `max` e depois com `low`; comparar.
**Esperado:** latência e tokens de saída/pensamento sobem visivelmente no `max`; o espaço
de pensamento mostra conteúdo streamado REAL (delta `thinking_delta`), colapsável.
**Onde ver:** espaço de pensamento; painel de uso da t20 (linha thinking, N5).
[t21 × t20]

### N2 — Ollama degrada com graça
**Pré:** Ollama com `qwen3` (campo `think`).
**Passos:** alternar off ↔ high.
**Esperado:** saída muda entre os níveis (presença de raciocínio); se a string de nível
der 400, degrada pra boolean e avisa 1× — nunca loopa erro.
**Onde ver:** resposta do modelo; log do turno.
[t21]

### N3 — Sem suporte não é mengação
**Pré:** Groq ou Mistral selecionado.
**Passos:** abrir o seletor.
**Esperado:** low/high/max desabilitados com tooltip honesto; `off` selecionável e
inócuo (nada enviado).
**Onde ver:** `ModelHubModal`.
[t21]

### N4 — Nenhum "raciocínio" sem conteúdo real
**Pré:** qualquer provedor que NÃO expõe pensamento (ex.: OpenAI sem o-series).
**Passos:** rodar um turno; revisar o código/render.
**Esperado:** bloco de pensamento NÃO aparece (não é placeholder, não é animação); o
que sobra é a atividade do AGENTE em bloco separado e rotulado; revisão de código:
nenhum texto de "raciocínio" renderiza sem delta real de modelo.
**Onde ver:** chat; `rg` na revisão (zero hardcode de thoughts).
[t21 × t22 (padrão de honestidade)]

### N5 — O pensamento entra na conta (J9→J10)
**Pré:** provedor que reporta tokens de pensamento (Anthropic/Gemini).
**Passos:** turno com thinking HIGH; abrir painel "Uso & Custo" (t20).
**Esperado:** linha "tokens de pensamento" com o número REPORTADO pelo provedor; sem
report → linha oculta. O cross-link do J9 vira código.
**Onde ver:** painel da t20; spec t16 cenário Q5.
[t21 × t20]

### N6 — Migração sem perda
**Pré:** `localStorage` com nível antigo (`balanced_director` de instalações passadas).
**Passos:** atualizar o app; abrir o seletor.
**Esperado:** migração one-shot `fast_action→low · balanced_director→high ·
deep_research→max`; a escolha do usuário sobrevive; nenhuma UI quebra com valor velho.
**Onde ver:** seletor refletindo o nível migrado; zero erros no console.
[t21]

## 8. Não-metas

Benchmark de qualidade por nível · seleção automática de nível · reescrever o ThinkingCard
inteiro (só a separação de blocos) · suportar provedores não listados sem tabela ·
expor thinking dos SUB-agentes em UI própria (o router usa default; UI fica pra depois).

## 9. Notas de implementação (para o A2 — t21)

- Ordem sugerida: `llmClient` (params + deltas de thinking no stream) → tipos/migração →
  `ThinkingBox`/`AgentCommandCenter` (blocos separados — ThinkingBox órfã da t22 ganha
  consumidor na superfície única) → ModelHub (seletor honesto) →
  `docs/thinking-support.json`.
- **Zona compartilhada `llmClient.ts`** com a t20 (A3: parsing de `usage`) — regiões
  distintas; A2 aterra primeiro (diretriz do líder 18/10); a t20 rebasa cedo.
- Os deltas de thinking precisam sobreviver ao race do t11 (o race resolve a PROMISE
  inteira; o streaming de deltas acontece no evento incremental — instrumentar sem
  quebrar o abort do Parar).
- Riscos: APIs mudam rápido (reasoning_effort/thinkingBudget) → tabela de dados +
  degradação com graça (400 → desliga e avisa 1×) são a defesa.
- i18n en/pt/es no padrão da casa.
- Prova de unidade no padrão da casa: verify re-executável com asserções contadas
  (molde: 63 do t24) — thinkingParams por protocolo, migração, honest-fail do seletor.
