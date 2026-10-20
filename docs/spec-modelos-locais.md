# SPEC t38 — Modelos Locais na Mão da IA (local_models_status + consciência + pedido educado)

> Diretriz: `-P4MBTxGVx9dXMxhKkE9` (LÍDER) — reatribuída A3→A2 na DECISÃO da rodada fc9f41f
> ("território de caça"). Pedido original do Luke: *"tool e comandos pra usar os agentes de IA
> que o usuário baixou, e ter consciência se eles estão baixados ou não e pedir caso precise"*.
> Base: agZ/fase-1 @fc9f41f · branch ag2/t38-modelos-locais.

## 1. Diagnóstico honesto do estado atual (re-medido na base fc9f41f)

O ouro de estado local EXISTE e é real — mas a IA não alcança, e duas promessas de catálogo
são encenação:

- **Ollama — REAL.** `fetchProviderModels({provider:'ollama_local'})` consulta `${base}/api/tags`
  via netFetch (providers.ts:138-148); endpoint vem de `galaxycut_api_keys.ollama_local`
  (default `http://127.0.0.1:11434`); o ModelHub já detecta instalados no botão "Verificar"
  (ModelHubModal.tsx:480-527) e JÁ baixa de verdade no desktop (`bridge.runCommand('ollama',
  ['pull', tag])`, ModelHubModal.tsx:530-545). O honest-fail de servidor/CORS já é honesto
  (providers.ts:209-211).
- **Whisper — REAL.** transformers.js no worker do editor (subtitles.ts), 3 tamanhos
  (`Xenova/whisper-{tiny,base,small}`); a flag de prontidão vive em
  `localStorage gc_whisper_ready:<repoId>` (subtitles.ts:104/111); o tamanho selecionado vive
  em `galaxycut_settings_v1.whisperModel` (settings.ts:26, default `"base"` :109). Baixa
  IMPLICITAMENTE na 1ª geração de legendas — a "mágica invisível" que o R5 condenou.
- **scene-detect WASM e OCR/tesseract — ZERO implementação no repo inteiro** (rg por
  `scenedetect|scene_detect|tesseract` = só catálogo). As entries do LOCAL_MODELS_CATALOG
  (subAgentRouter.ts:326-343) prometem capacidades inexistentes ("Identifica cortes de
  câmera…", "Lê títulos e caixas de texto dos frames…"). Mesma doença t22: promessa sem
  motor. A tool deve respondê-las com **não implementado**, nunca com estado inventado.
- **A IA não tem NENHuma tool de status** (registry 49 tools): não sabe o que está baixado,
  não sabe pedir — a ferida que a t38 fecha.

## 2. Princípios inegociáveis

1. **Zero estado inventado.** Todo campo do status vem de fonte medida (flags, /api/tags,
   master config). O que não existe / não se sabe medir vira `'não implementado no app
   ainda'` / `'endpoint não responde'` — a resposta honesta da diretriz.
2. **Honest-fail em camada dupla (EX2):** servidor Ollama fora ≠ "não instalado" — a tool
   distingue `ok` / `endpoint não responde` / `sem bridge desktop`. O erro honesto existente
   de providers.ts:209 é REUTILIZADO, não duplicado.
3. **Pedido educado, nunca mágica.** A tool devolve `requests[{what, where, oneClick}]` —
   o CAMINHO exato da tela/botão. O agente PEDE. Nunca baixa sozinho por padrão (§5).
4. **Consciência = regra + medição.** O systemPrompt ganha uma REGRA estática (consultar
   antes de delegar/recomendar); o estado nunca é assado no prompt (ficaria podre) — vem
   da tool na hora da consulta.
5. **Zero i18n novo (EX3).** Nenhuma string de UI nova; catálogo e prompt seguem PT como o
   resto do registry.

## 3. A tool `local_models_status` (registry #50 — READ-ONLY)

- **Sem parâmetros obrigatórios.** Uma chamada, todo o estado.
- **Lib pura** `src/lib/agent/localModelsStatus.ts`: recebe medições INJETÁDAS
  (`getItem` de localStorage, `listOllamaTags` (rede), config de sub-agentes) → devolve
  `LocalModelsStatus` tipado + builder de `requests`. Zero React/Electron/timers na lib
  (molde thinkingLevels.ts); testável em Node puro.
- **Adaptador no executor** (`case 'local_models_status'`): lê as fontes reais —
  `localStorage` (whisper flags + settings + keys), `fetchProviderModels` (Ollama probe,
  netFetch com timeout duplo t19), `subAgentRouter.getConfig()` (sub-agentes + mainDirector) —
  e chama a lib.
- **Contrato de saída (data):**
  `environment` ('desktop' | 'web') · `whisper {selected, cached{tiny,base,small}, ready}`
  · `ollama {endpoint, ok, tags[], error?}` · `capabilities[]` (scene_detect_wasm e
  tesseract_ocr_offline: status `not_implemented` + nota honesta) · `subAgents[]`
  {role, provider, model, enabled} · `requests[]` (pedidos educados com caminho).
- **planMode:** read-only → **fora** dos 14 MUTATING_TOOLS e **fora** dos GATED — leitura
  livre em planning e executing (EX1 da t24: o agente precisa LER antes de propor).
- **Ponte:** a allowlist DERIVA do registry — a tool entra sozinha na ponte (menos
  system_run_command), leitura segura para o cérebro externo, que também precisa saber o
  que há instalado para pedir. `PONTE_FORBIDDEN_TOOLS` inalterada.

## 4. Consciência e pedido no ponto da dor

- **systemPrompt.ts:** bloco estático `localModelsRuleBlock()` (depois do catálogo visual
  t34, antes do contexto da sessão): antes de delegar tarefa que dependa de modelo local
  (transcrição offline, visão local, LLM local) ou de recomendar um, consulte
  `local_models_status`; se o que precisa não estiver disponível, PEÇA ao usuário o
  download com o caminho exato devolvido em `requests`; NUNCA finja que algo está
  instalado; nunca baixe por conta própria sem o usuário pedir (§5).
- **toolExecutor.ts `delegateTask`:** quando a delegação para sub-agente com
  `provider === 'ollama_local'` falha, o erro ganha o caminho do ModelHub (pedido educado
  no ponto exato da dor — reutiliza os paths da lib, zero duplicação).

## 5. "Full Access pode auto-baixar?" — medido, default proposto

Medido: `full_access` auto-aprova PLANOS (planMode.ts:384-387) — a grelha t33 governa
**execução de edição**, não provisionamento de disco. Em full_access o agente JÁ PODE
rodar `ollama pull` via `system_run_command` (gated, auto-aprovado pelo plano) — a
capability existe sem código novo.

**Default proposto: NUNCA auto-baixar em NENHUM modo — pedir sempre.** Fundamentos:
(a) downloads pesados (Llama 3.2 Vision 11B = 7 GB); (b) o R5 condenou exatamente o download
invisível; (c) quem quer auto já tem o caminho (system_run_command em full_access); (d) o
pedido com 1 clique devolve o controle ao humano — a casa é honest-first. A regra do prompt
(§4) ensina o caminho; o default pode mudar por palavra do Luke sem tocar código de novo
(a regra vive num bloco só).

## 6. t15 (botões baixar/desinstalar) — custo medido, follow-up pós-t35

- Botão baixar p/ modelos **Ollama já existe** (ModelHubModal:876, `ollamaTag && !downloaded`);
- **Uninstall** = `bridge.runCommand('ollama', ['rm', tag])` — mesma runCommand genérica,
  IPC novo ZERO;
- **Whisper pre-warm** = rodar o worker uma vez (território SubtitleDialog);
- Botão p/ **scene-detect/OCR é impossível honestamente** — zero engine, não há o que
  baixar (a entry honesta do catálogo já comunica isso).

Porém ModelHubModal é território da t35 do A3 (redesign P16: F0 vive no ModelHub, Home
vira atalho) — mexer hoje cria dor de rebase na frente dele. **Decisão registrada: t15-UI
vira follow-up imediato pós-t35** com a MÁQUINA da t38 pronta (paths + comandos nesta
spec, §3/§4). O que entra AGORA: descrições honestas do catálogo (scene-detect e OCR
deixam de prometer capacidades) + a tool + a consciência.

**Registro t14 (NVIDIA NIM):** não é modelos-locais (provider cloud no catálogo) — segue
fila A1; se sair da fila dele, é território llmClient (t19).

## 7. Não-metas

Novos engines locais (WASM/OCR nascem na t39) · downloads em background · gerenciamento de
disco · UI de ModelHub (t35) · auto-download por padrão (§5) · matar o download implícito
do Whisper na 1ª geração (comportamento do editor legado; a tool o DESCREVE com honestidade
na nota de `requests`).

## 8. Done-when

`local_models_status` no registry (50) devolvendo estado medido das 4 fontes + requests com
caminhos · regra de consciência no prompt · delegateTask pede com caminho no erro Ollama ·
descrições fantasia do catálogo mortas · `scripts/verify-local-models.mjs` verde com
mutantes EX2 (servidor fora ≠ instalado; sem bridge ≠ não instalado) · fotografias irmãs
atualizadas (protocol M4 49→50 · A2 48→49 · plan-mode 49→50, mutantes 14) · 13 irmãs + a
nova re-executadas na árvore com diff · tsc/eslint baselines zerados.
