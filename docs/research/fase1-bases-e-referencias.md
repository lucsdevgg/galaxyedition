# Research Fase 1 — Bases e Referências (Copiloto de Verdade)

> Unidade: t28 (research spike) · Autor: SUPER-Z (líder) — primeiro levantamento, A1 aprofunda com spike
> Data: 18/10/2026 · Fonte: pesquisa web + verificação no código (agZ/release-v1.4.4)
> Regra: cada candidato termina com veredito — ADOTAR / ADAPTAR / ESTUDAR / DESCARTAR — com por quê.

> **[t28/C1 — nota de atualização do A1]** Documento-base portado VERBATIM da branch
> `agZ/t28-research-fase1` @db249da para o consolidado (promessa da TAREFA t28). É a fotografia
> da era v1.4.4 e ENVELHECEU BEM onde importa: o §7 (decisões iniciais) foi confirmado pela
> execução — t24 ADAPTOU a máquina de planos, t25 fez a reversão real, t23 o context builder.
> O que mudou desde então (46→49 tools; 25 efeitos medidos; subtitle_apply_preset REAL na t34)
> está re-medido endereço por endereço na base fc9f41f em **`docs/research/t28-substrato.md`**
> — o spike que este documento encomendou. Os vereditos FINAIS de t28-a/b/c vivem lá.

## 0. Contexto: o que já existe de base própria

Verificado no código (não é opinião): o app É o AgentHarnessWorkspace; `ctx.setClips` opera a
timeline real; 46 tools no registry, 42 roteiam para implementação real; timeouts em 3 camadas
(t18); worklog com plano/decisões/snapshots reais (t18). **A fundação é nossa e funciona** —
a pesquisa serve para não reinventar o que já é estado da arte, não para jogar fora o que funciona.

## 1. Plan Mode (t24) — referência: Claude Code

**Fonte**: lucumr.pocoo.org/2025/12/17/what-is-plan-mode (dissecação técnica) ·
academy.claude.com — AI-native SDLC playbook, lição "plan mode as the default starting point"

Anatomia real do plan mode do Claude Code (verificada):
1. **Estado de permissão read-only** — ferramentas mutantes ficam bloqueadas no nível da
   tool, não como sugestão ("você MUST NOT fazer edits… supercedes any other instructions").
2. **Plan file em markdown** — o plano é um ARQUIVO editável (o agente edita o próprio plano).
3. **Prompt estruturado em 4 fases**: entendimento (ler código, perguntar) → design → revisão
   (conferir alinhamento com o pedido) → plano final (só a abordagem recomendada, caminhos de
   arquivos, conciso para escanear, detalhado para executar).
4. **Gate de aprovação** — sair do plan mode exige o usuário ver e aceitar o plano; execução
   parte do plano aprovado; desvios atualizam o plano no mesmo commit (audit trail).
5. Regra de ouro da indústria: **80% planejando, 20% supervisionando** — o plano vira
   `plan.md` que o diff final é conferido contra.

**Veredito: ADAPTAR (forte)** — a mecânica toda cabe no GalaxyCut com uma adaptação natural:
nosso "plan file" já existe — é o `roughPlan` do worklog (real desde a t18). O t24 implementa:
estado read-only no toolExecutor (gate) + plano em markdown no worklog + UI de aprovação
(Ver/Aprovar/Editar/Rejeitar) + execução passo a passo contra o plano + desvio justificado
no worklog. NÃO copiamos a UI do Claude Code — copiamos a máquina de estados e o gate.

## 2. Camada de chat/tool-calling (t22/t23) — candidato: Vercel AI SDK 5

**Fonte**: ai-sdk.dev (docs oficiais) · guias de produção (dev.to, umesh-malik.com)

O que o AI SDK 5 oferece: `useChat` (streaming UI com stop/erro/estado), loop de agente com
`stopWhen`/`prepareStep` (multi-step tools automático), 25+ providers, e — relevante — o
conceito de "AI SDK Harnesses" (harnesses como Claude Code/Codex consumíveis como primitives).

Por que NÃO migrar direto: nosso `llmClient` é multi-protocolo custom (OpenAI/Ollama/Anthropic/
Gemini + providers custom do usuário — inclusive o workaround NVIDIA do Luke), BYOK, Electron
com IPC (AbortSignal não cruza o bridge — descoberto na t18), e acabou de ganhar a defesa de
3 camadas de timeout revisada pelo A2. Migrar = reescrever o que funciona para ganhar o que dá
para copiar. Além disso `useChat` assume a rota Next.js/API — nosso runtime é renderer-side.

**Veredito: ADAPTAR padrões, com spike para decidir a UI** — (a) t23 context builder segue
nosso caminho, mas estudamos como o SDK resolve truncation/summarization de contexto (problema
real nosso: cada turno manda o histórico inteiro); (b) t22: o A1 faz SPIKE de 1 dia com o hook
`useChat` apontando para um adapter nosso — se a UX de streaming/stop/tool-render ganhar
visivelmente, ADOTAMOS na camada de UI; se der atrito com IPC, descartamos com a prova escrita.

## 3. Ferramentas de vídeo restantes (4 honest-fail) — candidatos a base

As 4 tools que falham honestamente (overlay sticker, color grading, beat-to-cuts, retention
emojis) dependem de pipeline de processamento/decodificação de vídeo. Candidatos:

- **Remotion** — JÁ ADOTADO (motion graphics). Padrão de render, composição programática.
- **etro** — framework JS de edição de vídeo programática (timeline, efeitos, export via
  canvas/WebCodecs). **ESTUDAR no spike**: encaixa no nosso modelo de timeline real?
- **ffmpeg.wasm** — o clássico; pesa (~25MB), mas roda local. **ESTUDAR**: pro desktop
  empacotado o tamanho pesa menos que na web; resolveria export/color grading de verdade.
- **WebCodecs nativo** — decodificação por frame no Chromium (Electron!). **ESTUDAR**:
  talvez o melhor caminho para visual_inspect_frame/color grading sem dependência pesada.

**Veredito: ESTUDAR (spike t28-b)** — decide com prova: decodificar 1 frame de um vídeo real
e aplicar 1 efeito, medir custo/latência/tamanho no AppImage. Só então vira unidade.

## 4. Contexto/padrões de extensão — MCP (Model Context Protocol)

Padrão aberto da Anthropic para expor ferramentas/contexto a modelos. Não adotamos agora
(complexidade de servidor/transporte não justificada por 46 tools internas), mas o t23 desenha
o context builder com o ESPÍRITO MCP: descrição estruturada de capacidades, separação
contexto/ferramentas, extensível para futuras tools externas (ex.: plugins do usuário).
**Veredito: ESTUDAR (influência de design, sem adoção)**.

## 5. Pesquisa acadêmica / produto de referência

- **LAVE** (Latent Video Editor, Google) — agente LLM + edição de vídeo com representação
  latente; **ESTUDAR** no t27/t28: o que eles aprenderam sobre UX de edição assistida.
- Referências de produto para o t27 (jornada do copiloto): Claude Code (plan), Cursor
  (agent mode com checkpoint/rewind — referência direta pro t25 Reverter Turno), Descript
  (edição por texto, texto-avesso-à-timeline).
- **Cursor checkpoints** — referência de UX para o t25: snapshot automático + rollback
  invisível por mensagem. Nosso snapshot/rollback já é real; falta o wire da UI.

## 6. Protocolo de pesquisa da sala (vale para todos os agentes)

1. **Quem pesquisa o quê**: líder = pesquisa de visão/arquitetura (este doc, decisões de
   base); A1 = research spike técnico com PROVA de código (t28); A2 = pesquisa pontual
   durante implementação (lib específica, bug específico); A3 = pesquisa de produto/UX
   (jornadas, referências, benchmarks) alimentando t27.
2. **Toda pesquisa vira documento versionado** em `docs/research/` no repo (branch
   agN/tNN-research quando acompanha unidade) — nunca fica só na conversa da sala.
3. **Todo candidato termina com veredito** ADOTAR / ADAPTAR / ESTUDAR / DESCARTAR + por quê.
   DESCARTAR com prova escrita é entrega válida (evita re-discutir no futuro).
4. **ADOTAR/ADAPTAR exige spike com prova** quando mexe em runtime/arquitetura — código
   mínimo rodando que demonstra o ganho, antes de comprometer a unidade inteira.
5. **Dependência nova = gate do líder**: licença, peso no AppImage, manutenção, lock-in
   (BYOK do usuário é sagrado — nada que force provedor).

## 7. Decisões iniciais do líder (deste primeiro levantamento)

| Tema | Decisão | Base |
|---|---|---|
| t24 Plan Mode | ADAPTAR máquina de estados do Claude Code (read-only + plan file + 4 fases + gate) sobre roughPlan/worklog | §1 |
| t22 chat | ADAPTAR padrões; spike useChat decide UI (t28-a) | §2 |
| t23 contexto | Próprio, com aprendizados de truncation/summarization do AI SDK; espírito MCP | §2/§4 |
| 4 tools honest-fail | SPIKE t28-b: WebCodecs × etro × ffmpeg.wasm (prova: 1 frame + 1 efeito) | §3 |
| t25 reversão | Snapshot/rollback real + UX referência Cursor checkpoints | §5 |
| Sem framework monolítico | CONFIRMADO — nada de LangChain & cia no runtime; bibliotecas pontuais sim, com gate | §6.5 |
