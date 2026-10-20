# Spec — Research-Web: busca externa na mão da IA (t37)

> **Origem:** input do Luke (20/10) — *"caso ela precise de informação externa e
> buscar"*. Base de conhecimento: a skill **research** dele
> (github.com/lucasgabrieldevgg/research, MIT) — método de 6 estágios
> (Frame→Plan→Gather→Verify→Synthesize→Deliver) + catálogo de 50+ APIs gratuitas
> verificadas vivas + regras de honestidade (fato×síntese, lacunas declaradas).
> Esta spec adapta esse grão ao agente do app com **crédito visível** (mesma
> régua do P15 da ponte).
>
> **Dono:** líder (SUPER-Z) — precedentes t32 (input direto do Luke + território
> netFetch da t19). Revisor: A2 (veto técnico). Base `agZ/fase-1` @398909e,
> branch `agZ/t37-research-web`.

---

## 0. Diagnóstico medido (base 398909e)

- **O sub-agente `research_script` roteiriza só do que o modelo sabe.** Nenhuma
  fonte externa é consultada; para o canal do Luke (curiosidades de games), cada
  "fato" do roteiro é memória do LLM — sem verificação, sem citação.
- **47 tools no registry, ZERO de pesquisa web.** A categoria não existe.
- **`netFetch` (t19) é o fetch único do app**, com timeout duplo (main +
  renderer) e, no desktop, sem restrição de CORS — pronto para ser a base.
- **A skill research do Luke** traz o método (6 estágios, 12 tipos de pesquisa,
  3 profundidades) e o catálogo free-first. O que NÃO transportamos direto:
  APIs pagas (ver §5 — liberadas pelo Luke em 20/10 como opcional-com-chave),
  MCP servers, scraping — ver não-metas.

## 1. Fontes da primeira versão (sem chave, free-first)

| Fonte | API | CORS no browser | Papel |
|---|---|---|---|
| Wikipedia pt+en | `api.wikipedia.org` (origin=*) | sim | fato geral, o coração do caso de uso |
| OpenAlex | `api.openalex.org` | sim | papers/acadêmico |
| arXiv | `export.arxiv.org` | **não** (desktop OK via IPC) | pré-prints |
| Hacker News | Algolia `hn.algolia.com/api` | sim | tech/comunidade |
| StackExchange | `api.stackexchange.com` | sim | dúvidas técnicas |

- Regra de ouro: **desktop = todas** (netFetch IPC não sofre CORS);
  **web = só as CORS-friendly**, e a tool **declara na resposta** quais fontes
  ficaram de fora por ambiente (honestidade por construção, padrão t29).
- Cache em memória por sessão (Map, chave = fonte+query normalizada) — a
  segunda busca do mesmo fato no mesmo turno não paga rede de novo.
- Timeout herdado do netFetch (30s default); fonte lenta **não trava o turno**.

## 2. A tool `research_web_search`

- **Params:** `query` (obrigatório), `foco` (fato|papel|tech|comunidade —
  roteia fontes), `profundidade` (rasa|padrão|profunda — nº de resultados 3/5/8).
- **Resposta:** resultados com trecho + URL + fonte + idioma; e a assinatura de
  honestidade da skill do Luke **embutida no formato**:
  - cada afirmação factual vem **com fonte** (URL) — fato;
  - o que o modelo concluir **sem** fonte é marcado **síntese**;
  - busca que não achou nada ou fonte que caiu → **lacuna declarada**,
    nunca preenchida com invenção.
- **Honest-fail:** sem rede / todas as fontes caíram → `ok: false` com a lista
  do que foi tentado e o timeout de cada uma. O agente segue o turno SEM o dado
  e diz isso ao usuário — nunca inventa resultado.

## 3. Gramática de quando buscar (a parte do conhecimento)

- `docs/skill-research.md`: método 6 estágios do Luke adaptado (Frame→Plan→
  Gather→Verify→Synthesize→Deliver), com crédito e link do repo na cabeçalho.
- Regras para o systemPrompt + sub-agente `research_script`:
  - roteiro factual (curiosidades, dados, datas) → **busca antes de afirmar**;
  - criativo (nomes, piadas, estética) → não gasta rede;
  - números com risco (estatísticas, lançamentos) → verify (2 fontes quando
    houver divergência);
  - a resposta final do agente cita as fontes que sustentam os fatos.

## 4. Plano de commits

1. `lib researchSources.ts` — uma função por fonte (fetch via netFetch, parse,
  cache, honest-fail) + `availableSources(isDesktop)` derivado do CORS medido;
2. `tool research_web_search` — registry (categoria nova "Pesquisa externa") +
  executor (params, roteamento por foco, formato fato×síntese×lacuna);
3. `docs/skill-research.md` + systemPrompt — gramática de quando buscar +
  conhecimento no sub-agente research_script (crédito MIT visível);
4. `scripts/verify-research-web.mjs` — asserções: fontes declaradas sem chave,
  cache hit na 2ª chamada, honest-fail com lista quando tudo cai, formato
  fato×síntese distinguível, citação presente, zero regressão das irmãs.

## 5. Hierarquia de busca em 3 camadas (emenda 20/10 — palavra do Luke) e não-metas

**Palavra dele (2ª emenda):** *"se for um agente web talvez ele já tenha e
possa usar a dele... web ou API pode usar as APIs grátis, as pagas só se o
usuário poder pagar"*. Cada cérebro paga a conta certa:

- **CAMADA 1 — PONTE (cérebro externo web):** a IA da web (ChatGPT/Claude/Gemini
  com navegação) já tem busca própria — geralmente mais atualizada que qualquer
  API nossa. A skill da ponte diz: *se tens busca própria, USE A TUA; as tools
  `research_web_search` do app são opcionais*. A t37 não precisa rodar no
  cérebro externo: busca é problema dele, não nosso custo.
- **CAMADA 2 — API (cérebro interno BYOK) — DEFAULT:** as grátis do §1, sem
  chave, sem custo. É o caminho padrão da tool.
- **CAMADA 3 — PAGAS (as 6 da skill research do Luke: Tavily, Brave, Exa,
  SerpAPI, Serper, Perplexity):** só se (a) o usuário registrou a chave nos
  settings E (b) sabe que paga. Quando as grátis não derem conta, a tool AVISA
  que existe camada paga e PERGUNTA antes de gastar (espelho da t20: custo
  sempre visível, nunca silencioso — *"a grátis não achou, a paga talvez
  ache — quer usar? custa ~X"*).

**Zero gasto silencioso** (asserção do verify): sem chave registrada + ordem
explícita do turno, nenhuma URL paga é chamada.

Não-metas:

- GDELT, Open Library, World Bank (no catálogo dele, fora do caso de uso do
  canal) — entram por demanda.
- MCP servers, scraping, RSS — não.
- Busca de IMAGENS/vídeos (isso é a t36, stock) — esta tarefa é FATOS/TEXTO.

## 6. Aceitação (unidade = verify-research-web.mjs, exit 0)

- C1: cada fonte declarada na lib responde SEM chave (parse real, fixtures
  offline para o verify não depender de rede — rede viva é spot-check manual).
- C2: cache — 2ª busca igual não refaz fetch (contador de chamadas).
- C3: honest-fail — simulação de queda total devolve lista de tentativas +
  timeouts, `ok: false`, zero invenção.
- C4: formato — resposta tem fato-com-fonte, síntese marcada e lacuna declarada
  em cenário construído.
- C5: crédito — `docs/skill-research.md` cita o repo do Luke e a licença MIT.
