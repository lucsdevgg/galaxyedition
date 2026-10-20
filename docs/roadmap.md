# GalaxyCut-AI — Roadmap de Produto · v3 (era AI-first)

**Data:** 2026-10-18 · **Status:** v3 — reordenação era AI-first. A promessa central do produto, dita pelo dono (Luke): **"TOTAL SUPORTE A IA — uma IA que RACIOCINA, PLANEJA e USA o editor de verdade"**. A partir desta versão, o roadmap orbita o copiloto: tudo que não fortalece a jornada do agente-real espera a vez. A v2 (2026-10-12, base v1.4.3) integra o mapa técnico do código, os diagnósticos dos bugs 1 e 2 e o cruzamento pilares × módulos — permanece válida nos §1–§2; §3 foi reordenado; feridas 1 e 2 foram fechadas desde então.

**O que aconteceu entre a v2 e a v3 (registro de realidade):** Fase 0 FECHADA e PUBLICADA como **v1.4.4** (AppImage 109,4 MB no `galaxycut-ai-releases`, verificação independente do líder byte a byte — update com consentimento, timeout em 3 camadas, memória só-real, build reproduzível); t22 demoliu o copiloto encenado; t23 deu VISÃO de projeto real ao modelo por turno; specs t16/t17 (conta de tokens, thinking levels) aprovadas; a Fase 1 "Copiloto de Verdade" foi designada com a spec da jornada (t27 — «spec-copilot-journey.md») como critério de pronto.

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

### 1.3 As três feridas — status na era AI-first (18/10)

**Ferida 1 — Confiança quebrada (bugs 1 e 2): FECHADA na Fase 0 (v1.4.4 publicada).** O boot só AVISA update (D1/D5), a instalação é consentida e a falha propagada (D3), toda chamada de LLM tem timeout hard em 3 camadas + watchdogs (D7 morto — R1 resolvido), a aba Memória só mostra dados reais (D8 — R2 resolvido), o build é reproduzível em 1 comando (tela cinza estruturalmente morta), e o re-teste R1/R2 do Luke fica de plantão para o dogfood da Fase 1 (gates G1–G10 assinados internamente por quem buildar — DECISÃO do líder 18/10). Rajada de autosave: t7 fechada por análise de código (não existe por construção; verificação de log fica pro dogfood).

**Ferida 2 — Duas UIs de copiloto (uma real, uma encenada): FECHADA na t22.** O `GalaxyCopilotDrawer` (471 linhas de coreografia setTimeout 600/800/700 + respostas de vitória falsas) foi demolido; o EditorShell saiu do caminho; toda conversa usa o AgentRuntime real. Órfãs registradas para reuso honesto: TakeoverControls (candidata ao plan mode), briefingEngine, ytgrapDownloader, ThinkingBox (t21).

**Ferida 3 — Dois mundos não integrados (agente × timeline): É O TRABALHO DA FASE 1, em andamento.** A visão chegou (t23: o modelo recebe o estado real do projeto por turno — timeline, mídia, worklog, tools); o comando chega com o t24 (plan mode: o ciclo plano → aprovação → execução passo a passo → desvio justificado) e a volta com o t25 (reverter turno e parcial). A ponte `ctx.setClips` opera a timeline real desde a verificação do líder — a integração que faltava é de CONFIANÇA (plano visível + reversão), não de técnica. A spec da jornada (t27, cenários J0–J12) define o pronto.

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

## 3. Roadmap por fases (era AI-first)

### FASE 0 — Estabilização e honestidade ✔ FECHADA (18/10/2026, publicada como v1.4.4)

**Objetivo era:** o app volta a ser confiável para dogfood diário, sem feature nova. **Resultado:** FECHADA — todas as unidades entregues, o consolidado `agZ/release-v1.4.4` @292f10b (t9 build encadeado + t13 aba Remotion honesta + t10-v2 release notes + t19 netFetch única) foi publicado e verificado independentemente pelo líder (AppImage 109,4 MB, sha256 `a2df8f4f…`, feed do updater HTTP 200, contagens de strings no binário batendo uma a uma). Defeitos mortos: D1/D5/D3 (update consentido), D7 (timeout 3 camadas + watchdogs — R1), D8 (memória só-real — R2), D9 parcial (aba Remotion), classe D7 das listagens (t19). O dogfood do Luke migrou para a Fase 1 (decisão dele: testa quando o app entregar a promessa central, rodando em cima da v1.4.4+; gates G1–G10 = checklist interno assinado por quem buildar). Registros: «docs/release-notes-v1.4.4.md» (roteiro T1–T8 + gates G1–G10).

### FASE 1 — "COPILOTO DE VERDADE" (o eixo central · em andamento)

**Objetivo:** entregar a promessa do dono do produto — **uma IA que raciocina, planeja e USA o editor de verdade** — com o ciclo de confiança completo: o agente VÊ o projeto real, mostra o PLANO, executa PASSO A PASSO na timeline real, e o usuário REVERTE o que não gostou. **Critério de pronto: o cenário J12 da spec da jornada («spec-copilot-journey.md», t27) — o Luke faz a jornada inteira sem chamar dev.** A referência de mercado que valida o desenho: o harness de confiança dos agentes de código (plano + checkpoint + rewind — Cursor/Claude Code) aplicado à timeline de vídeo, num editor local com BYOK — ninguém entrega isso hoje.

| Pilar | Unidade | O que entrega | Cenário J | Status 18/10 |
|---|---|---|---|---|
| **RACIOCINAR** | t23 ✔ | Estado real do projeto no prompt a cada turno (timeline, mídia, worklog, tools, orçamento 8k chars, honestidade t12/t13) | J2 | entregue, agd. revisão |
| | t21 (spec t17 ✔) | Thinking real por provedor (Off/Low/High/Max, honesto quando não suporta) + espaço de pensamento visível | J9 | fila A2, após t24 |
| **PLANEJAR** | **t24 (CORAÇÃO)** | PLAN MODE: read-only no toolExecutor, roughPlan vira plano vivo, aprovar/editar/rejeitar, execução passo a passo com desvio justificado no worklog | J3, J4, J5 | fila A1 (próxima) |
| **USAR** | t22 ✔ | UMA superfície de conversa — drawer encenado demolido, runtime real em todo chat | J1 | entregue, agd. revisão |
| | t25 | REVERTER TURNO: auto-snapshot por turno + reversão PARCIAL por passo + botão "Reverter turno" | J6, J7 | fila A2, após t24 |
| **SUPORTE** | t27 (esta spec) | Jornada + cenários de aceite = roteiro de teste do Luke; roadmap era AI-first | J0–J12 | esta entrega |
| | t20 (spec t16 ✔) | Conta de uso/custo por modelo (tokens reais, custo 'estimado', 100% local) | J10 | fila A1, após t24 |
| | t28 (A1) | Research spikes com prova: useChat×IPC + truncation; WebCodecs×etro×ffmpeg.wasm; modo ponte t28-c | fundação | anda junto |
| **HONESTIDADE contínua** | t29 (A2) | ExportHubModal: progresso de export REAL ou estado honesto (família D9) | J5-adjacente | fila A2 |

**Ordem da fase (líder):** t22 ✔ + t23 ✔ (paralelo) → **t24** → t21 + t25 → t20; t27/t28/t29 andam junto. Qualidade acima de velocidade (palavra do humano). **Não-metas da fase:** geração de vídeo IA, edição por transcrição estilo Descript (bloco de fase média), modo ponte antes do t24 (spec t30 pronto, código espera), templates de moda, qualquer telemetria.

### FASE 1.5 — Confiança contínua da base (v1.4.5+, depois do coração)

O que não pode esperar a fase média mas não pode atrapalhar o t24: **t19 ✔ já no binário** (netFetch única) · **t14** (NVIDIA NIM nativo no catálogo, P2) · **t15** (downloads explícitos de Whisper/OCR/scene-detect com progresso e desinstalação, P1) · limpeza n1/n2 da revisão A2 da t18 · backlog UX (n3 botão "Reiniciar agora") · **[t28 registro]** duas frentes herdadas do research spike t28 (vereditos em `docs/research/t28-substrato.md` §1): (a) **SSE/streaming** — migrar o loop de chat para streaming toca o race do t11 inteiro, tarefa PRÓPRIA; (b) **truncation/rolling summary** como lib pura (`agentRuntime.ts:256` manda `slice(-20)` texto inteiro sem resumo) — primeiro item da fila **Copiloto v3**, junto do b-roll por palavra-chave e edição por transcrição. Peso mínimo, merges pequenos, sempre com revisão do líder.

### MVP — "o agente edita de verdade no editor de verdade" (0–3 meses, recalibrado pela Fase 1)

**Objetivo:** a persona P1 produz um vídeo completo (16:9 e 9:16) em uma sessão, sem abrir outro editor — **com o agente executando ações reais na timeline dentro do ciclo de confiança da Fase 1**. A leitura do código na v2 já tinha dito: o bloco A vira verificação (port feito); o orçamento migra para o copiloto. A Fase 1 formaliza: os blocos abaixo se reencaixam EM FUNÇÃO do copiloto real.

**A) Paridade — verificação E2E (P0, custo baixo).** Whisper karaokê, stock, gravação, cadeia de áudio, export 480p–8K + srt, silêncio real: tudo já portado — exercitar o fluxo completo ponta a ponta no harness, fechar gaps pontuais (presets Shorts no fluxo novo, atalhos, textos de erro acionáveis). **Na era AI-first, esta verificação roda DENTRO da jornada J12** (o export do cenário-assinatura é a prova viva).

**B) Núcleo NLE — afiar o que existe (P1).** Keyframes, transições, snapping, undo e playback já existem: manter qualidade, medir desempenho 1080p no dogfood, documentar atalhos. (Proxy 4K fica na fase média — o P1 do MVP edita 1080p.) O que a Fase 1 acrescenta: a UI de execução do t24 (cards de passo, plano vivo) precisa deixar o usuário clicar na timeline entre passos — o motor para, o editor continua dele.

**C) Copiloto v2 — É A FASE 1 (P0, coração — absorvida).** O bloco C da v2 ("AgentRuntime real comanda a timeline com plano → preview → aplicar → undo") virou a Fase 1 inteira, com o gate de aprovação do t24 e a reversão do t25 substituindo o "undo único" — o usuário reverte por PASSO, não só por turno. As specs t16/t17 (t20/t21) completam o pacote de confiança (conta de tokens + thinking real).

**D) Skills que executam de verdade (P0).** As 23 existentes passam por gate de execução real — cada uma chama ferramentas/efeitos reais e nada "confirma" sem executar. Launch com 15–18 prontas: as 8 Remotion (kinetic-typography, animated-counter, animated-chart, route-map, logo-stinger, sequence-composition…), hormozi-captions, silence-removal, filler-removal, punch-in-dynamics, b-roll-insertion, jcut-lcut, retention-pacing, audio-ducking-mix, beat-sync-cuts, export-checklist.

**E) Aceleração YouTuber (P1).** Templates de hook/intro/outro; guia de thumbnail (canvas sobre frame congelado, export 1280×720).

**Métricas de saída:** TTFE < 15 min para usuário novo; ≥ 70% dos exports usam ≥ 1 skill; sessões crash-free > 99%; NPS dogfood > 40; **zero skills simuladas no catálogo**.

### Fase média — "nível profissional percebido + Style DNA" (3–9 meses · reencaixada em função do copiloto)

**Objetivo:** a P2 adota como ferramenta principal de trabalho pago; a P1 nunca bate no teto. Na era AI-first, a regra de reencaixe é simples: **cada bloco sobe ou desce em função de quanto fortalece o copiloto já confiável da Fase 1** — primeiro o que o Diretor ganha de repertório (Style DNA, Copiloto v3, skills v2), depois o que é polish profissional percebido (color, áudio, desempenho).

- **Style DNA em produção (P0 — elevado, diferencial único já specado).** StyleDnaStudioModal + skill style-dna-reverse + ytgrapDownloader existem: analisar referência (URL/upload), extrair assinatura (ritmo de cortes, densidade de SFX, curva de ducking, LUT), aplicar em 1 clique na timeline. Nenhum concorrente da tabela tem equivalente.
- **Color & imagem (P0):** scopes (waveform/vetor), curves, wheels, LUTs importáveis, correção por clipe.
- **Áudio pro (P0):** ducking automático música-vs-fala (skill já define o protocolo), noise reduction, loudness −14 LUFS padrão YouTube.
- **Desempenho (P0):** proxy automático 4K, render em background com estimativa.
- **Copiloto v3 (P0 na era AI-first — repertório do Diretor):** multi-turn com memória do projeto (worklogManager/`.galaxycut_agent/`, ampliado pela truncation/summarization do t28-a), ações compostas (rough cut a partir do roteiro), b-roll por palavra-chave conectado ao stock já portado, e **edição por transcrição estilo Descript** (texto-avesso-à-timeline — a lição de UX «Google Doc feel» do research t27: a infra Whisper local + timeline real já cobre ~70% do que falta).
- **Skills v2 (P0):** sandbox seguro, parâmetros expostos na UI, versionamento semântico, import/export em arquivo único, marketplace interno com curadoria. **As 4 tools honest-fail da Fase 1 (overlay sticker, color grading, beat-to-cuts, retention emojis) caem aqui se o spike t28-b (WebCodecs×etro×ffmpeg.wasm) aprovar a base.**
- **YouTuber/brand (P1):** brand kit, export em lote (1 projeto → 16:9 + 9:16 + clipes), presets de legenda estilo creator.
- **Adoção de migrantes (P1):** mapa de atalhos configurável com presets Premiere/FCP/DaVinci.
- **Monetização v1 (P1):** plano Pro (skills premium, export em lote, marketplace) — freemium generoso; nada do fluxo básico atrás de paywall.

**Métricas:** D30 > 25%; ≥ 50% das sessões executam ≥ 1 ação do Copiloto; primeira receita, se o Pro lançar.

### Fase longa — "plataforma" (9–24 meses · reencaixada)

**Objetivo:** editor vira plataforma — o custo de saída passa a incluir o ecossistema (skills, colaboração, canal).

- **Modo Ponte (P0 da fase, spec t30 — fila A3 após t27):** edição por agente-externo SEM depender de API key — pareamento app ↔ qualquer IA de chat via relay (adaptação do ponte-local do MicaelSanPedro, MIT, crédito visível); o agente adaptado vive no Electron main e chama o MESMO toolExecutor (as 47 tools — uma superfície de edição, dois cérebros possíveis: API key interna OU ponte externa). "O usuário sem API key ganha Diretor do mesmo jeito." Nada entra antes do t24 (disciplina de fase).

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

**North star: vídeos exportados por semana, por usuário ativo.** Toda métrica existe para explicar movimentos da north star. **Interinas da Fase 1 (definidas pela spec da jornada t27 §4):** % de pedidos compostos que terminam em plano aprovado; 100% dos turnos revertidos sem perda; tempo pedido→plano-visível < 30 s; zero respostas coreografadas (prova `rg`); sentimento do Luke: "o agente estruturou o trabalho pra mim".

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
| R1 — Escopo infinito | Fases com gates e não-metas; Fase 1 orbita o copiloto (era AI-first) e o J12 é o gate; a leitura do código JÁ reduziu o escopo do MVP (bloco A → verificação) |
| R2 — Desempenho 4K no Electron | Proxy na fase média; medição de playback 1080p no dogfood desde o MVP; spike t28-b mede o custo real de pipeline de mídia antes de comprometer |
| R3 — Custo de tokens | BYOK + ações determinísticas locais (Whisper/silêncio) + progressive disclosure + orçamento por sessão + conta visível (t20) — modo ponte (t30) elimina a barreira de entrada pra quem nem chave tem |
| R4 — Quebra de confiança (updater/Copiloto) | ✔ Fase 0 fechada + contrato plano→aprovação→execução→reversão (t24+t25) + remoção do drawer encenado (✔ t22) |
| R5 — Marketplace cedo demais | Curadoria interna até a fase média; catálogo pequeno e sem falhas |
| R6 — Monetização prematura | Freemium generoso até provar D30 |
| R7 — Bus factor | Mapa técnico t1 no repo (docs/), CI de build:desktop (✔ F0.4/t9), testes com fixtures herdados do original, worklog auditável por unidade |
| R8 — Dupla personalidade de UI (harness vs editor clássico) | ✔ t22 demoliciu o teatro; a UI de execução do t24 unifica: um motor, uma timeline, dois níveis de interface (assistir o plano / clicar na timeline) |
| R9 — Segurança do modo ponte (agente externo) | Spec t30 ✔ define o modelo (edição+mídia SIM; arquivo/comando do sistema NÃO); escalada física como no ponte-local; gate do líder em qualquer dependência · spec viva: `docs/spec-modo-ponte.md` (cenários P0–P15, 6 camadas de segurança) |

---

## 6. Dependências e fluxo de execução (era AI-first)

- **A Fase 0 fechou com todas as dependências resolvidas** — t2/t3/t5 viraram patches revisados e publicados (t18/t9/t19); o build reproduzível (t9) é o pipeline oficial; o Whisper com as correções PCM segue como verificação E2E dentro do J12 (bloco A do MVP).
- **Fase 1 em execução com revisão em cada merge** (palavra do líder): t22 ✔ e t23 ✔ entregues aguardando revisão; t24 (coração) é a próxima do A1; t25 precisa da granularidade de passo definida nesta spec (§1 J7); t21/t20 seguem as specs t16/t17 aprovadas; t29 (export honesto) com o A2.
- **Research em 3 frentes anda junto** (protocolo da sala): t28-a (useChat×IPC + truncation — destrava Copiloto v3), t28-b (WebCodecs×etro×ffmpeg.wasm — destrava as 4 honest-fail), t28-c (esqueleto do modo ponte) + t30 (spec da ponte, A3) — tudo doc/spike, nada de runtime antes do t24.
- **Decisões do humano:** D1–D5 do one-pager v1.1 foram respondidas pela prática (a Fase 0 rodou, a Fase 1 foi designada com a priorização dele "total suporte a IA"); novas decisões de escopo que emergem: destino do editor legado (pendência registrada na t22 — recomendação do A1) e housekeeping de tokens antigos (lembrete do líder no fechamento da F0).

---

## 7. Próximos passos (era AI-first, 7–14 dias)

1. **Líder revisa os merges t22/t23** (branches ag1/t22 @e3cfb9d · ag2/t23 @a2418c3) — J1/J2 já podem ser dogfoodados.
2. **A1 executa o t24** (plan mode — coração) contra a spec da jornada (J3–J5) e a referência «research/fase1-bases-e-referencias.md» §1; revisão do líder em cada passo, sem pressa.
3. **A2 fecha t29** (export honesto) enquanto o t24 constrói; depois t21+t25 (a granularidade de passo do J7 entra no desenho do snapshot desde o início).
4. **A3 entrega t30** (spec do modo ponte) após esta — lê o repo do Micael direto da fonte conforme a nota de casa.
5. **A1 roda os spikes t28-a/b/c** com prova de código — destravam Copiloto v3, as 4 honest-fail e o modo ponte.
6. **Dogfood do Luke na Fase 1:** quando o t24+ t25 estiverem num build, o cenário-assinatura J12 é o roteiro dele (10 passos, ~10 min, sem chamar dev).

---

*v3 elaborada por A3·Produto (Agente 3) · 2026-10-18 · base: `agZ/release-v1.4.4` @292f10b (pós-publicação da v1.4.4) · companheiros: «spec-copilot-journey.md» (t27) e «research/t27-referencias-ux.md» · v2 (2026-10-12) integra o mapa t1 de A1·Arquiteto e os diagnósticos t2/t3 de A2·CaçaBugs*
