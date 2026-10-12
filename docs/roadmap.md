# GalaxyCut-AI — Roadmap de Produto · v2

**Data:** 2026-10-12 · **Status:** v2 — substitui o draft v1. Integra o mapa técnico do código (commit `abf4c3c`), os diagnósticos dos bugs 1 e 2 (causa raiz confirmada em código) e o cruzamento pilares × módulos.

**Fontes desta versão:** leitura direta do repo privado (159 arquivos rastreados); `GALAXYCUT_AI_HARNESS_SPEC.md` (spec do harness de referência); mapa técnico do A1·Arquiteto (t1, aceito); diagnósticos do A2·CaçaBugs (t2 aceito, t3 entregue); changelog público v1.4.1→v1.4.3; README e histórico do GalaxyCut original (v8.4.0 — arsenal YouTuber provado em produção); paisagem competitiva pública. Prazos seguem como faixas de esforço relativo, não compromissos de calendário — a cadência observada (3 releases em 2 dias) mostra iteração em ciclos curtos.

---

## 1. Diagnóstico — o estado real, lido no código

A leitura direta do repo muda a leitura estratégica do draft v1 em um ponto central: **o editor clássico do original já está portado quase inteiro**. O que separa o GalaxyCut-AI de hoje do produto que a tese pede não é falta de features — são três feridas: confiança (bugs 1 e 2), um copiloto encenado no editor clássico e a ausência de ponte real entre o agente e a timeline. O produto hoje são duas camadas coexistindo:

### 1.1 Camada 1 — Editor clássico (paridade YouTuber ~90% coberta)

Portado e funcionando na nova base (evidência por arquivo):

- **Legendas karaokê com Whisper local** (`src/lib/editor/subtitles.ts`, 729 L) — e o ponto crítico: o port **já carrega as correções históricas comprovadas do original**. O código clona o PCM por tentativa precisamente porque `postMessage` transfere e neutraliza o buffer (comentário explícito nas l. 397–398; `pcm.slice()` na l. 408 — a causa raiz do travamento em ~88% está neutralizada); cadeia de fallback pedido → base → tiny com cache (l. 46–48); `chunk_length_s: 30` + `stride_chunk_s: 5` (l. 315–319); worker persistente com protocolo de jobs etiquetadas (l. 419–451, resposta cruzada impossível); `extractTimelinePcm16k` para transcrever a timeline inteira. **O requisito "não-negociável" da diretriz do líder está satisfeito no port — vira item de verificação E2E, não de desenvolvimento.**
- **Busca de stock integrada** (`stockClient.ts` + `StockSearch`/`StockPreviewModal`) — mesmas fontes do original (Openverse, Wikimedia Commons, Internet Archive, Pexels/Pixabay com chave), dicionário PT→EN embutido, fetch com timeout por fonte (fonte lenta não trava a busca).
- **Áudio**: gravação de voz com medidor dB (RecordDialog, DbMeter), cadeia 1-clique (ruído → compressor → limiter → ganho, `audio.ts`), filtros de áudio e processamento em lote.
- **Export** 480p → 8K, `.srt`, MP4/WebM (ExportDialog + exportEngine/exporter — WebCodecs/ffmpeg.wasm em `Promise.race`), conversão de mídia.
- **Timeline**: transições, snapping, keyframes (KeyframeInspector), undo/redo no store, playback real (PreviewStage) — a "timeline nova" da v1.4.3 (badges TSX, click-to-seek, régua adaptativa) já convive com o arsenal clássico.
- **Remoção real de silêncio** (`silence.ts`, WebAudio RMS — v1.4.3) e **projetos em disco com autosave e histórico de undo** (handlers `project:*` no `desktop/main.js`, gravação atômica, `autosave.json` de recuperação).

**Consequência para o roadmap:** o bloco A do draft v1 (port da paridade) cai de custo quase a zero — o orçamento do MVP migra para onde está o diferencial e o risco: **integração do copiloto real com o editor + skills que executam de verdade**.

### 1.2 Camada 2 — Harness agêntico (a aposta, specada e parcialmente construída)

- **Runtime real** (`src/lib/agent/agentRuntime.ts`, 311 L): `chatWithTools` com tool calling, loop de até 10 rodadas, gates de aprovação para ações destrutivas, sub-agentes por papel (research_script, motion_graphics_coder, sound_designer, vision_reviewer, audio_transcriber). UI real: `AgentCommandCenter` (chat + raciocínio + tool cards).
- **Model Hub multi-provider** (`llmClient.ts`, 544 L): OpenAI-compat (OpenAI/DeepSeek/Groq/Mistral/OpenRouter), Anthropic, Gemini, Ollama nativo — BYOK.
- **23 skills já definidas** (`src/lib/agent/skills/`, com progressive disclosure — descrições sempre no prompt, instruções completas só quando ativadas): 8 de animação Remotion (core-rules, interpolate-spring, sequence-composition, kinetic-typography, animated-counter, animated-chart, route-map, logo-stinger), 8 de edição (silence-removal, filler-removal, punch-in-dynamics, b-roll-insertion, hormozi-captions, jcut-lcut, retention-pacing, export-checklist) e 7 de workflow (briefing-protocol, delegation-protocol, worklog-discipline, audio-ducking-mix, beat-sync-cuts, vision-review, style-dna-reverse).
- **Módulos do HARNESS_SPEC já com componentes no repo**: Timeline as Code (TimelineCodeView), Remotion Code Studio (RemotionCodeStudio), Style DNA (StyleDnaPanel + StyleDnaStudioModal + skill + ytgrapDownloader), memória de sessão hierárquica (SessionWorklogViewer + worklogManager sobre `.galaxycut_agent/`), CLI embutido (TerminalConsole).
- **Execução local**: `shell:run` no desktop com whitelist de binários — o agente já roda comandos na máquina do usuário.

### 1.3 As três feridas reais

**Ferida 1 — Confiança quebrada (bugs 1 e 2, causa raiz confirmada em código).** Bug 1: o fluxo de boot v1.4.1 (`startupAutoUpdate`, main.js:347–366) baixa e instala sozinho — o diálogo de consentimento existe, mas o boot nunca passa por ele; agravado pela corrida de 600 ms em que o evento `startup-update` chega antes de o React montar os listeners (defeito D4 — update invisível), pelo overlay "restarting" sem watchdog (se `quitAndInstall` falha, o catch só loga e a tela fica coberta para sempre) e pelo "Pular versão" ignorado no desktop. Para a tela cinza, três hipóteses ranqueadas: **H1 (favorita) `www/` vazio/stale no pacote** — o passo `out/` → `desktop/www/` é manual, indocumentado e sem CI no repo; H2 crash de boot do renderer; H3 duplo-instalação (`autoInstallOnAppQuit` + `quitAndInstall`). Bug 2: `chatWithTools` sem timeout nenhum (llmClient.ts:135–162) e, no desktop, o AbortSignal é descartado na ponte (fetchAnywhere l. 116–133 → handler `net:fetch` em main.js:856–874 faz fetch puro, sem signal e sem timeout) — chamada LLM engolida = "Pensando…" eterno, e o botão Parar é inócuo no desktop. A seleção de skills é síncrona e rápida — nunca foi o problema.

**Ferida 2 — Duas UIs de copiloto: uma real, uma encenada.** O `AgentCommandCenter` usa o AgentRuntime de verdade; o `GalaxyCopilotDrawer` do editor clássico é um teatro — setTimeout coreografado e respostas fixas ("✅ remove_silences" sem executar nada). O drawer mente para o usuário (confirma ações que não executou) e mascara testes — explica os relatos díspares do mesmo "Copiloto".

**Ferida 3 — Dois mundos não integrados.** O harness (agente) e o editor clássico (timeline rica, Whisper, stock, export) coexistem sem ponte real: o agente ainda não comanda a timeline clássica com o ciclo plano → preview → aplicar → undo. O produto da tese — "o agente edita de verdade" — nasce dessa integração, não de mais features.

### 1.4 Paisagem competitiva

| Concorrente | Força principal | Fraqueza explorável | Lição para o GalaxyCut-AI |
|---|---|---|---|
| **CapCut** | UX, templates, atrito zero, grátis | Nuvem/privacidade, marca d'água, teto "consumer" | O fluxo de templates/presets é o padrão de velocidade que o P1 espera |
| **DaVinci Resolve** | Cor, Fairlight e Fusion grátis, nível estúdio | Curva íngreme, pesado, zero copiloto | O alvo de "ser levado a sério" como NLE — scopes, color, áudio pro |
| **Premiere Pro** | Padrão da indústria, ecossistema | Caro, lento para o creator solo, IA genérica | Migrantes: mapa de atalhos e qualidade de export/import |
| **Filmora** | Fácil, mid-market | Percebido como amador | O espaço "fácil E potente" está vago — é o slot do GalaxyCut-AI |
| **Descript** | Edição por texto (transcrição → corte) | Vídeo básico, foco podcast | "Editar pelo texto" é interação que o Copiloto pode absorver |
| **Opus Clip / Gling / Firecut** | 1 job muito bem (shorts, silêncio) | Não são editores completos | Cada um vira skill/comando do Copiloto, não concorrente |
| **Runway / Pika** | Geração de vídeo por IA | Sem timeline séria, custo por crédito, direitos confusos | Geração como recurso do editor (longa), com política de direitos clara |

### 1.5 Tese de diferenciação (o fosso)

Quatro camadas que se reforçam — e, pela primeira vez, todas têm endereço no código: **(1) copiloto com etiqueta profissional** — o protocolo v3 acerta a etiqueta (plano numerado, licença para mudanças amplas); o fosso se forma ao fechar o ciclo plano → preview → aplicar → undo sobre a timeline real; **(2) skills via código auditável** — 23 já definidas, Remotion/TSX como substrato, catálogo/marketplace como trajetória; **(3) Style DNA** — engenharia reversa do estilo de um creator de referência e transferência em 1 clique: diferencial único já specado (componentes + skill + ytgrap no repo), sem equivalente direto nos concorrentes listados; **(4) privacidade local + BYOK** — footage nunca sobe, Whisper roda local, chave de LLM é do usuário, custo de IA transferido. A camada de custo (base gratuita sem marca d'água, monetização só no avançado) fecha o argumento.

### 1.6 Personas

**P1 — YouTuber solo / creator de shorts (60% do peso do MVP).** 1–3 vídeos/semana em 9:16 e 16:9; odeia edição manual; quer legenda estilizada, hook, trilha, export rápido. Medo: tempo perdido e crash que perde trabalho. Sucesso: primeiro vídeo exportado em < 30 min sem tutorial.

**P2 — Semi-profissional / freelancer (30%).** Trabalho para cliente: brand kit, 4K, áudio decente, export em lote, projetos paralelos. Sucesso: substituir a ferramenta paga atual em um job real ponta a ponta.

**P3 — Editor profissional / equipe (10%, fase longa).** Atalhos de Premiere/FCP, conforma, colaboração. Persona de validação de direção — não priorizar antes da fase média.

---

## 2. Pilares × módulos (cruzamento com o mapa técnico)

Cada pilar agora tem endereço no código — onde vive, o que já existe e o gap real a fechar. Esta tabela substitui a leitura "estratégica sem código" do draft v1 e é a base do planejamento por fase da seção 3.

| Pilar | Módulos/zonas (commit abf4c3c) | Já existe | Gap real |
|---|---|---|---|
| **P1 — Paridade YouTuber** | `subtitles.ts` (Whisper karaokê), `stockClient.ts` + `StockSearch`, `audio.ts`/`RecordDialog`/`DbMeter`, `exportEngine`/`exporter`/`ExportDialog`, `silence.ts` | ~90% do arsenal original portado, **com as correções PCM** | Verificação E2E ponta a ponta + presets de fluxo novo (Shorts 9:16 no export dialog novo), srt no fluxo do harness |
| **P2 — Núcleo NLE** | `Timeline.tsx` (transições, snapping), `KeyframeInspector`, `store.ts` (undo/redo), `PreviewStage`, `transcoder.ts`, handlers `project:*` (main.js) | Timeline rica, keyframes, undo, playback, autosave em disco | Desempenho 4K (proxy não existe), render em background, atalhos documentados |
| **P3 — Copiloto confiável** | `agentRuntime.ts`, `llmClient.ts`, `toolExecutor.ts`, `toolsRegistry.ts`, `systemPrompt.ts`, `AgentCommandCenter.tsx` | Runtime real com gates, sub-agentes, multi-provider, protocolo v3 | Timeout/sinal (F0.2), **integração com a timeline clássica** (preview/undo estruturados), streaming, orçamento de tokens |
| **P4 — Skills como plataforma** | `skills/` (23 definidas), `RemotionCodeStudio.tsx`, `TimelineCodeView.tsx` | Catálogo inicial + progressive disclosure + estúdio Remotion | **Gate de execução real por skill** (nenhuma "confirma" sem executar), sandbox, versionamento, catálogo/curadoria |
| **P5 — Confiança & escala** | `main.js` (updater, project:*, net:fetch, shell:run), `updater.ts` (web), `ClientErrorBoundary`, `StartupUpdateOverlay`, pipeline de build | Autosave atômico, error boundary, update em 3 fontes | Consentimento do update (F0.1), watchdog, **build:desktop encadeado + CI** (www/), telemetria opt-in |

Dívidas técnicas do mapa que o roadmap absorve (dono: Fase 0 / t5): passo `out/` → `desktop/www/` manual e sem CI (causa estrutural da tela cinza H1); dois lockfiles (`bun.lock` + `package-lock.json` — definir gerenciador canônico); `net:fetch` aceita qualquer host (revisar allowlist); i18n manual (~2k linhas de chaves — cogitar geração).

---

## 3. Roadmap por fases

### Fase 0 — Estabilização e confiança (2–4 semanas · GATE)

**Objetivo:** o app volta a ser confiável para dogfood diário. Nenhuma feature nova — o único entregável é confiança, e ela é gate de tudo que vem depois. Itens ancorados nos diagnósticos aceitos (t2/t3) e na revisão arquitetural em curso (t5).

| ID | Item | Prio | Detalhe |
|---|---|---|---|
| F0.1 | Bug 1 — consentimento do update | P0 | Restaurar o comportamento do original (changelog + PERGUNTA antes de baixar — referência comprovada no repo público); matar o restart silencioso: fechar a corrida D4 de 600 ms (listeners montados antes do evento, ou replay de estado), respeitar "Pular versão" no desktop, watchdog no overlay "restarting" (quitAndInstall falhou = aviso visível, nunca tela coberta eterna) |
| F0.2 | Bug 2 — LLM sem timeout | P0 | Prazo em TODA chamada de LLM (AbortSignal.any + deadline), repassar o AbortSignal na ponte desktop (fetchAnywhere → net:fetch), timeout no handler do main, botão Parar de verdade, status honesto ("Consultando o modelo (provedor)…") |
| F0.3 | Remover o copiloto encenado | P0 | `GalaxyCopilotDrawer` (setTimeout + respostas fake) sai do editor clássico — ou vira ponte ao runtime real. Um produto que finge executar destrói a tese de confiança |
| F0.4 | build:desktop encadeado + CI | P0 | `next build` → `sync-version` → copiar `out/` → `desktop/www/` → `electron-builder`, automatizado — mata a causa estrutural da tela cinza (H1) e o ponto único de falha das releases (aguarda revisão t5) |
| F0.5 | Autosave/recuperação E2E | P0 | A infra existe (handlers `project:*`, gravação atômica, autosave.json) — validar paridade com o original: intervalo 1–10 min, undo sobrevive a restart, recuperação pós-crash exercitada |
| F0.6 | Dogfood estruturado | P0 | 1 vídeo real/semana editado por um não-dev; cada fricção vira issue rotulada |
| F0.7 | Telemetria opt-in mínima | P1 | Eventos anônimos: import, export, crash, uso de skills. Zero coleta sem consentimento explícito |

**Critério de saída:** vídeo real exportado por um não-desenvolvedor sem assistência; zero perda de trabalho registrada; o Copiloto nunca fica mudo por mais de 10 s sem feedback na tela; **nenhum update invisível ou sem consentimento**.

### MVP — "o agente edita de verdade no editor de verdade" (0–3 meses)

**Objetivo:** a persona P1 produz um vídeo completo (16:9 e 9:16) em uma sessão, sem abrir outro editor — **com o agente executando ações reais na timeline**. Repriorizado pela leitura do código: o bloco A vira verificação (port já feito); o orçamento migra para C e D.

**A) Paridade — verificação E2E (P0, custo baixo).** Whisper karaokê, stock, gravação, cadeia de áudio, export 480p–8K + srt, silêncio real: tudo já portado — exercitar o fluxo completo ponta a ponta no harness e no editor, fechar gaps pontuais (presets Shorts no fluxo novo, atalhos, textos de erro acionáveis).

**B) Núcleo NLE — afiar o que existe (P1).** Keyframes, transições, snapping, undo e playback já existem: manter qualidade, medir desempenho 1080p no dogfood, documentar atalhos. (Proxy 4K fica na fase média — o P1 do MVP edita 1080p.)

**C) Copiloto v2 — a integração (P0, coração do MVP).** O AgentRuntime real comanda a timeline clássica: cortar, inserir b-roll, gerar legendas, aplicar look e exportar, com o ciclo de confiança **plano numerado → PREVIEW → aplicar → UNDO único**; respostas em streaming; orçamento de tokens por sessão; erros sempre acionáveis. O drawer encenado é substituído pelo motor de verdade (fecha a ferida 2 e a 3 juntas).

**D) Skills que executam de verdade (P0).** As 23 existentes passam por gate de execução real — cada uma chama ferramentas/efeitos reais e nada "confirma" sem executar. Launch com 15–18 prontas: as 8 Remotion (kinetic-typography, animated-counter, animated-chart, route-map, logo-stinger, sequence-composition…), hormozi-captions, silence-removal, filler-removal, punch-in-dynamics, b-roll-insertion, jcut-lcut, retention-pacing, audio-ducking-mix, beat-sync-cuts, export-checklist.

**E) Aceleração YouTuber (P1).** Templates de hook/intro/outro; guia de thumbnail (canvas sobre frame congelado, export 1280×720).

**Métricas de saída:** TTFE < 15 min para usuário novo; ≥ 70% dos exports usam ≥ 1 skill; sessões crash-free > 99%; NPS dogfood > 40; **zero skills simuladas no catálogo**.

### Fase média — "nível profissional percebido + Style DNA" (3–9 meses)

**Objetivo:** a P2 adota como ferramenta principal de trabalho pago; a P1 nunca bate no teto.

- **Style DNA em produção (P0 — elevado, diferencial único já specado).** StyleDnaStudioModal + skill style-dna-reverse + ytgrapDownloader existem: analisar referência (URL/upload), extrair assinatura (ritmo de cortes, densidade de SFX, curva de ducking, LUT), aplicar em 1 clique na timeline. Nenhum concorrente da tabela tem equivalente.
- **Color & imagem (P0):** scopes (waveform/vetor), curves, wheels, LUTs importáveis, correção por clipe.
- **Áudio pro (P0):** ducking automático música-vs-fala (skill já define o protocolo), noise reduction, loudness −14 LUFS padrão YouTube.
- **Desempenho (P0):** proxy automático 4K, render em background com estimativa.
- **Copiloto v3 (P1):** multi-turn com memória do projeto (worklogManager/`.galaxycut_agent/`), ações compostas (rough cut a partir do roteiro), b-roll por palavra-chave conectado ao stock já portado.
- **Skills v2 (P0):** sandbox seguro, parâmetros expostos na UI, versionamento semântico, import/export em arquivo único, marketplace interno com curadoria.
- **YouTuber/brand (P1):** brand kit, export em lote (1 projeto → 16:9 + 9:16 + clipes), presets de legenda estilo creator.
- **Adoção de migrantes (P1):** mapa de atalhos configurável com presets Premiere/FCP/DaVinci.
- **Monetização v1 (P1):** plano Pro (skills premium, export em lote, marketplace) — freemium generoso; nada do fluxo básico atrás de paywall.

**Métricas:** D30 > 25%; ≥ 50% das sessões executam ≥ 1 ação do Copiloto; primeira receita, se o Pro lançar.

### Fase longa — "plataforma" (9–24 meses)

**Objetivo:** editor vira plataforma — o custo de saída passa a incluir o ecossistema (skills, colaboração, canal).

- **Roteiro → corte (P0 da fase):** colar script/transcrição e receber timeline rascunho marcada — destino natural do Copiloto v4 e a maior alavanca de fluxo para o YouTuber.
- **Colaboração em nuvem (P0):** projetos compartilhados, comentário frame-accurate, links de review.
- **Web companion (P1):** rough cut e review no navegador — a base Next.js do repo é vantagem direta.
- **IA generativa integrada (P1):** b-roll gerado, upscale, remoção de objetos — com política de direitos explícita (a lição jurídica de Runway/Pika).
- **Dublagem/TTS multi-idioma + legendas traduzidas (P1):** canais globais.
- **Upload direto ao YouTube (OAuth) + agendamento (P1).**
- **API pública de skills + plugins de terceiros (P2);** **mobile companion — review e captura (P2).**

**Não-metas explícitas (anti-escopo, válidas para todo o roadmap):** compositing nodal estilo Fusion, finishing HDR para broadcast, rede social própria, editor mobile completo. Cada uma é um produto diferente disfarçado de feature.

---

## 4. O motor: Copiloto + skills (arquitetura real e trajetória)

**Arquitetura real (lida no código).** O `AgentRuntime` mantém o loop diretor: system prompt (protocolo profissional v3 — plano numerado antes de editar) + skills com progressive disclosure (descrições sempre no prompt, instruções completas só quando ativadas — economia de tokens por design) → `chatWithTools` com tool calling → `toolExecutor` executa ferramentas reais (inclusive `shell:run` com whitelist no desktop) → resultados voltam ao LLM → até 10 rodadas. Gates de aprovação protegem ações destrutivas; sub-agentes por papel (research, motion graphics, sound, vision, transcription) herdam o runtime. A UI real é o `AgentCommandCenter`, com raciocínio em stream e tool cards.

**O contrato de confiança — a lição dupla dos bugs.** Os dois bugs contam a mesma história em dois níveis: o app alterou o estado do usuário sem plano visível e sem consentimento (updater que atualiza sozinho; Copiloto que trava sem feedback). O contrato de produto que emerge é único e vale para tudo: **o GalaxyCut-AI nunca muda nada sem mostrar o plano e pedir licença — e sempre oferece caminho de volta.** Para o Copiloto: formalizar o ciclo plano numerado → preview → aplicar → undo único **sobre a timeline clássica** (a etiqueta o protocolo v3 já acerta; falta a integração). Para o updater: restaurar o comportamento do original (changelog + pergunta antes de baixar). Para as skills: nenhuma "confirma" sem executar — a encenação do drawer é o anti-padrão que o gate de execução real elimina.

**Robustez de IA.** Timeout com prazo em toda chamada (F0.2), sinal de aborto propagado ponta a ponta, cache de modelos/skills, degradação graciosa offline (skills locais seguem; chat degrada para comandos locais), orçamento de tokens por sessão, status honesto com nome do provedor. O Ollama local precisa de tratamento especial (carregamento de modelo lento — progresso visível, não "Pensando…" eterno).

**Trajetória do motor:** v2 (MVP) = integração real com a timeline + preview/undo · v3 (média) = multi-turn, memória de projeto, ações compostas, Style DNA · v4 (longa) = roteiro → corte.

---

## 5. Métricas, riscos e mitigações

**North star: vídeos exportados por semana, por usuário ativo.** Toda métrica existe para explicar movimentos da north star.

| Métrica | Alvo no MVP | Alvo na fase média |
|---|---|---|
| TTFE (tempo até 1º export) | < 15 min | < 10 min |
| Retenção D1 / D7 / D30 | 40 / 25 / — | 55 / 40 / 25 |
| Sessões crash-free | > 99% | > 99,5% |
| Exports com ≥ 1 skill | 70% | 70% com ≥ 2 |
| Sessões com ação do Copiloto executada | 30% | 50% |
| Updates com consentimento explícito | 100% | 100% |

| Risco | Mitigação |
|---|---|
| R1 — Escopo infinito | Fases com gates e não-metas; Fase 0 não aceita feature nova; a leitura do código JÁ reduziu o escopo do MVP (bloco A → verificação) |
| R2 — Desempenho 4K no Electron | Proxy na fase média; medição de playback 1080p no dogfood desde o MVP |
| R3 — Custo de tokens | BYOK + ações determinísticas locais (Whisper/silêncio) + progressive disclosure + orçamento por sessão |
| R4 — Quebra de confiança (updater/Copiloto) | Fase 0 inteira + contrato plano→preview→aplicar→undo + remoção do drawer encenado |
| R5 — Marketplace cedo demais | Curadoria interna até a fase média; catálogo pequeno e sem falhas |
| R6 — Monetização prematura | Freemium generoso até provar D30 |
| R7 — Bus factor | Mapa técnico t1 no repo (docs/), CI de build:desktop (F0.4), testes com fixtures herdados do original |
| R8 — Dupla personalidade de UI (harness vs editor clássico) | Bloco C do MVP unifica: um motor, uma timeline, dois níveis de interface (assistir código / clicar) |

---

## 6. Dependências e fluxo de execução

- **F0.1** ancora no diagnóstico t2 (aceito): defeitos D1–D6 com arquivo:linha e correção priorizada.
- **F0.2** ancora no diagnóstico t3 (entregue): timeout/sinal + telemetria honesta.
- **F0.4** aguarda a revisão arquitetural t5 (em curso): ordem segura de aplicação, impacto nos 20 canais IPC, build:desktop encadeado.
- **Whisper**: o requisito não-negociável da diretriz (correções PCM do original) **está satisfeito no port** — verificação E2E no bloco A do MVP, documentada na seção 1.1.
- **Fluxo aprovado pelo líder:** com t3 + t5 fechados, o plano consolidado da Fase 0 (bugs + robustez + dogfood) vai ao humano para aprovação de execução — código só começa com a diretriz dele, em branches `agN/<unidade>` com commit como prova.
- **Decisões de escopo (D1–D5) pertencem ao humano** — formalizadas no one-pager executivo v1.1 (corrigido conforme revisão): escopo do MVP, não-metas, timing de monetização, BYOK vs crédito, ordem Style DNA vs roteiro→corte.

---

## 7. Próximos passos (7 dias)

1. **Líder revisa esta v2** no diff da branch `ag3/t4` (clone de referência) — aprovação vira diretriz para o plano consolidado da Fase 0.
2. **Humano responde D1–D5** no chat dele com o líder (one-pager v1.1 em anexo na sala).
3. **t5 fecha** → líder monta o plano consolidado da Fase 0 → humano aprova execução → branches de código abrem.
4. **Ajustes finos de prioridade** conforme o dogfood da Fase 0 revelar fricções reais.

---

*v2 elaborada por A3·Produto (Agente 3) · cruzamento técnico com o mapa t1 de A1·Arquiteto e os diagnósticos t2/t3 de A2·CaçaBugs · base: commit `abf4c3c` (v1.4.3) · 2026-10-12*
