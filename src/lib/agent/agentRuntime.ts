/**
 * GalaxyCut AI — Runtime do agente diretor.
 *
 * Loop real de execução:
 *  1. monta o system prompt v2 + skills selecionadas para a tarefa
 *  2. conversa com o LLM configurado (tool calling)
 *  3. executa ferramentas reais (toolExecutor) e devolve os resultados
 *  4. delega sub-tarefas para sub-agentes quando configurados
 *
 * Emite eventos que a UI (AgentCommandCenter) renderiza.
 */

import { chatWithTools, ChatMessageIn, ChatToolDef } from './llmClient';
// [t21/P1] thinking REAL: nível por provider:model (fonte única da lib) +
// avisos honestos de degradação consumidos por turno.
import { getEffectiveThinkingLevel, resetThinkingWarned, consumeThinkingNotice } from './thinkingLevels';
import { createToolExecutor, ToolExecutionContext, looksLikeApproval, approveRecentGates } from './toolExecutor';
import { buildSystemPrompt } from './systemPrompt';
import { selectSkillsForTask, skillInstructionsForPrompt } from './skills';
import { GALAXYCUT_AI_TOOLS } from './toolsRegistry';
import { subAgentRouter } from './subAgentRouter';
import { SubAgentRole, AgentChatMessage } from './types';
// [t23/P0] estado real estruturado por turno (timeline, mídia, worklog, playhead)
import { buildProjectContext, estimateTokens } from './projectContextBuilder';
// [t24/P0] PLAN MODE — a máquina de estados: blocos de prompt por fase,
// orçamento de execução (EX 2) e parada honesta em passo falho (J5).
import { planMode } from './planMode';
// [t25/P0] REVERTER TURNO — o snapshot pré-turno (J6) nasce no run():
// worklogManager fotografando ctx.getClips() ANTES de qualquer tool.
import { worklogManager } from './worklogManager';
// [t53/P1.5] MEMÓRIA MULTI-TURN (Copiloto v3, parte 1): o corte fixo de 20
// mensagens morre — janela verbatim ORÇADA + resumo do histórico velho +
// fatos duráveis do worklog; lib pura determinística (relógio injetado).
import { buildConversationMemory } from './conversationMemory';

/* ------------------------------------------------------------------ */
/* Prompts de papel dos sub-agentes                                    */
/* ------------------------------------------------------------------ */

export const SUBAGENT_ROLE_PROMPTS: Record<SubAgentRole, string> = {
  director: 'Você é o diretor de edição.',
  research_script:
    'Você é o sub-agente de Pesquisa & Roteiro. Analisa conteúdo, extrai tópicos e sugere ganchos virais. Responda em PT-BR, objetivo e estruturado.',
  motion_graphics_coder:
    'Você é o sub-agente Coder de Motion Graphics. Escreve componentes React/TSX (Remotion) frame a frame. REGRAS OBRIGATÓRIAS: funções puras de useCurrentFrame(); proibido transition CSS/@keyframes/setInterval/Date.now()/Math.random(); todo interpolate() temporal com extrapolateLeft/Right "clamp"; spring() sempre com fps de useVideoConfig(). Responda em PT-BR. Quando pedirem código, retorne APENAS o bloco de código TSX completo, sem explicações longas.',
  sound_designer:
    'Você é o sub-agente de Sound Design. Curadoria de trilhas, ducking (redução 6-12 dB sob fala, attack 10-50 ms, release 300-500 ms), SFX sutis (-12 a -18 dB relativo à voz). Responda em PT-BR com valores concretos.',
  vision_reviewer:
    'Você é o sub-agente de Visão & Enquadramento. Analisa frames, rostos, regra dos terços, contraste e legibilidade. Responda em PT-BR com achados objetivos.',
  audio_transcriber:
    'Você é o sub-agente de Transcrição & Áudio. Produz transcrições com timestamps palavra por palavra em JSON {words:[{w,start,end}]}. Se não tiver acesso ao áudio, diga honestamente.',
  general_assistant:
    'Você é um assistente de edição geral. Responda em PT-BR de forma objetiva.',
};

/* ------------------------------------------------------------------ */
/* Eventos para a UI                                                   */
/* ------------------------------------------------------------------ */

export interface AgentRuntimeEvents {
  /** passo da atividade do AGENTE exibido no card de raciocínio (bloco
   *  "agente" — separado do pensamento real do modelo, que vive no
   *  onModelThought desde a t21). */
  onThinkingStep: (step: string) => void;
  /** [t21/c1] pensamento REAL do modelo — SÓ o que de fato voltou no
   *  response (parser único extractReasoning; provenance measured);
   *  zero pensamento sintético (família t12/t13 morta na t22). */
  onModelThought: (thought: { text: string; tokens?: number }) => void;
  /** ferramenta iniciada. */
  onToolStart: (call: { name: string; params: Record<string, any> }) => void;
  /** ferramenta concluída. */
  onToolEnd: (call: { name: string; params: Record<string, any>; ok: boolean; result: string; durationMs: number }) => void;
  /** sub-agente iniciado. */
  onSubagentStart: (role: string, task: string) => void;
  /** sub-agente concluído. */
  onSubagentEnd: (role: string, result: string) => void;
  /** resposta final do agente. */
  onFinalMessage: (text: string) => void;
  /** erro. */
  onError: (message: string) => void;
  /** [t25/J6] snapshot PRÉ-TURNO salvo — a UI ancora o id no turno vivo
   *  (d1: ledger via evento, sem módulo global, sem bifurcar a máquina). */
  onTurnSnapshot: (snapshotId: string, label: string) => void;
}

/* ------------------------------------------------------------------ */
/* Runtime                                                             */
/* ------------------------------------------------------------------ */

const MAX_TOOL_ITERATIONS = 10;

/**
 * [t11/P0] Watchdogs hard — 3ª camada contra o turno eterno (relato R1).
 * LLM: folga sobre o timeout do llmClient (120s cloud / 300s ollama + 90s).
 * Tool: generosa de propósito — export ffmpeg legítimo roda até ~15min
 * (teto do shell:run); só mata tool REALMENTE travada (20min).
 */
const LLM_WATCHDOG_MS = 390_000;
const TOOL_WATCHDOG_MS = 20 * 60_000;

async function withHardWatchdog<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const e = new Error(
            `Watchdog: ${what} não respondeu em ${Math.round(ms / 1000)}s. Interrompi para não deixar você esperando sem fim — tente de novo ou troque de modelo.`
          );
          e.name = 'WatchdogError';
          reject(e);
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class AgentRuntime {
  private abortController: AbortController | null = null;
  private running = false;
  /** [t11] true quando o USUÁRIO pediu parada — o turno precisa terminar com mensagem honesta. */
  private userAborted = false;
  /** [t11] true quando algum evento de fim de turno já foi emitido (evita duplicar). */
  private turnConcluded = false;
  /**
   * [t55/d2] Skill forçada pelo gesto EXPLÍCITO do usuário (/skill <id>): a
   * única rota por onde uma skill IMPORTADA entra no turno — nunca o
   * auto-score. Consumida no próximo run() e limpa (um turno, um gesto).
   */
  private forcedSkill: { id: string; paramValues?: Record<string, string | number | boolean> } | null =
    null;

  constructor(
    private ctx: ToolExecutionContext,
    private events: AgentRuntimeEvents,
    private project: {
      projectName?: string;
      aspectRatio?: string;
      fps?: number;
      environmentNote?: string;
    } = {}
  ) {}

  public isRunning(): boolean {
    return this.running;
  }

  /**
   * [t55] Força uma skill no PRÓXIMO turno (ativação explícita do /skill).
   * Importada ou oficial — o gesto do usuário é o passe. Params do
   * formulário entram no bloco via substituição (escape-first na lib).
   */
  public forceSkillForNextTurn(id: string, paramValues?: Record<string, string | number | boolean>): void {
    this.forcedSkill = { id, paramValues };
  }

  public abort(): void {
    if (this.running) this.userAborted = true; // [t11] registra INTENÇÃO do usuário
    this.abortController?.abort();
    this.running = false;
  }

  /**
   * Executa um turno completo do agente diretor.
   * `history` são as mensagens anteriores do chat (formato interno do app).
   */
  public async run(userText: string, history: AgentChatMessage[] = []): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.userAborted = false;
    this.turnConcluded = false;
    this.abortController = new AbortController();

    // [t25/J6] SNAPSHOT PRÉ-TURNO: a fotografia do estado da timeline ANTES
    // de qualquer coisa que o turno possa fazer — a âncora do botão
    // "Reverter turno". Sempre salvo (d3 aprovada): barato, uniforme e
    // auditável na aba Memória; o GATE do botão é a mutação REAL do turno
    // (contada pela UI nos eventos onToolEnd — zero coreografia).
    const turnLabel = `turno: ${userText.slice(0, 60)}${userText.length > 60 ? '…' : ''}`;
    const turnSnapId = worklogManager.saveSnapshot(turnLabel, this.ctx.getClips());
    this.events.onTurnSnapshot(turnSnapId, turnLabel);
    this.ctx.log(`[t25] snapshot pré-turno ${turnSnapId} salvo (${this.ctx.getClips().length} clipes) — âncora do "Reverter turno"`);

    const directorConfig = subAgentRouter.getConfig().mainDirector;
    const signal = this.abortController.signal;

    // [t21] nível REAL: pref por provider:model (fonte única da lib — a UI
    // escreve a mesma chave). Avisos de degradação re-armam a cada turno (1×
    // por chave — decisão (f)).
    resetThinkingWarned();
    const thinkingLevel = getEffectiveThinkingLevel(
      directorConfig.provider,
      directorConfig.modelName,
      directorConfig.customProviderId
    );

    try {
      if (!directorConfig.modelName) {
        this.emitError(
          'Nenhum modelo configurado para o Diretor. Abra "Configurar Modelo" no topo ou Modelos & APIs e selecione um modelo.'
        );
        return;
      }

      // Skills relevantes para esta tarefa
      // [t55] a skill FORÇADA pelo usuário (/skill) entra na FRENTE — é o
      // gesto explícito, a única rota de uma importada (d2). Auto-score
      // segue só com oficiais; conflito de id resolve pela frente (forced).
      const forced = this.forcedSkill;
      this.forcedSkill = null; // consumida: um turno, um gesto
      const autoIds = selectSkillsForTask(userText);
      const skillIds = forced ? [forced.id, ...autoIds.filter((x) => x !== forced.id)] : autoIds;
      const paramValues = forced?.paramValues ? { [forced.id]: forced.paramValues } : undefined;
      const skillBlock = skillInstructionsForPrompt(skillIds, paramValues);

      // [t23/P0] PROJECT CONTEXT BUILDER — estado REAL estruturado montado
      // a CADA turno (timeline, mídia, worklog, playhead) com orçamento e
      // honestidade t12/t13. Antes: o modelo via apenas um clipsCount.
      // Os getters são ref-frescos (AgentCommandCenter delega via ref) —
      // nada stale entra no turno.
      const projectContext = buildProjectContext({ ctx: this.ctx });
      this.ctx.log(
        `[contexto do turno] timeline ${projectContext.stats.sections.timeline.clips} clipes · mídia ${projectContext.stats.sections.media.items} itens · worklog ${
          projectContext.stats.sections.worklog.active
            ? `ativo (${projectContext.stats.sections.worklog.decisions} decisões)`
            : 'inativo'
        } · bloco ~${projectContext.stats.estimatedTokens} tokens (teto ${estimateTokens(projectContext.stats.budgetChars)})`
      );

      const systemPrompt = buildSystemPrompt({
        projectName: this.project.projectName,
        aspectRatio: this.project.aspectRatio,
        fps: this.project.fps,
        environmentNote: this.project.environmentNote,
      });

      // [t53/P1.5] MEMÓRIA MULTI-TURN: o histórico velho vira RESUMO por
      // janelas + fatos duráveis do worklog (bloco com cota própria no
      // regime 8k do t23) e os turnos recentes seguem VERBATIM na conversa.
      // A lib é determinística: o relógio é INJETADO aqui (nunca lido na
      // lib), e o recomputo por turno é idempotente — a fonte da verdade é
      // o log integral do chat (filosofia t23: nada stale, nada escondido).
      const conversationMemory = buildConversationMemory({
        turns: history
          .filter((m): m is AgentChatMessage & { sender: 'user' | 'agent' } => m.sender === 'user' || m.sender === 'agent')
          .map((m) => ({ sender: m.sender, text: m.text, timestamp: m.timestamp })),
        worklog: worklogManager.getCurrentSession(),
        nowMs: Date.now(),
      });
      this.ctx.log(
        `[memória t53] verbatim ${conversationMemory.stats.turnsVerbatim} turno(s) (${conversationMemory.stats.verbatimChars} chars) · resumo ${conversationMemory.stats.turnsSummarized} turno(s) em ${conversationMemory.stats.windows} janela(s)${conversationMemory.stats.windowsDropped ? `, ${conversationMemory.stats.windowsDropped} fora do orçamento` : ''} · fatos duráveis ${conversationMemory.stats.factsDurable} · total ${conversationMemory.stats.usedChars} chars (~${conversationMemory.stats.estimatedTokens} tokens, teto ${conversationMemory.stats.budgetChars})`
      );

      const withSkills = skillBlock
        ? `${systemPrompt}\n\n## Skills ativadas para esta tarefa (siga rigorosamente)\n${skillBlock}`
        : systemPrompt;
      // [t23] contexto por ÚLTIMO: recência máxima no fim do system prompt
      const withContext = `${withSkills}\n\n${projectContext.block}`;
      // [t53/P1.5] memória da conversa (resumo do velho + fatos duráveis)
      // entra DEPOIS do estado do projeto e ANTES do planMode — a fase
      // corrente continua sendo a diretiva MAIS operacional do turno.
      const withMemory = conversationMemory.block
        ? `${withContext}\n\n${conversationMemory.block}`
        : withContext;
      // [t24/P0] PLAN MODE por último de todos: a fase corrente da máquina
      // de estados é a diretiva MAIS operacional do turno (read-only em
      // planning/proposed; execução contra o plano em executing).
      const fullSystem = `${withMemory}\n\n${planMode.promptBlock()}`;

      const tools: ChatToolDef[] = GALAXYCUT_AI_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      }));

      // Se o usuário está respondendo a um gate pendente (a última resposta do agente
      // pediu confirmação) e a resposta parece uma aprovação, marcamos isso
      // explicitamente para o modelo reexecutar a ferramenta com confirmed: true.
      let finalUserText = userText;
      // [t24] plano pendente + resposta afirmativa = APROVAÇÃO DO PLANO (o
      // botão Aprovar do card faz o mesmo por outro caminho — a UI dispara o
      // turno pós-aprovação; aqui é a via digitada, mesma gramática do gate).
      if (planMode.phase() === 'proposed' && looksLikeApproval(userText)) {
        planMode.approve();
        finalUserText =
          userText +
          '\n\n[APROVAÇÃO DO PLANO REGISTRADA: o usuário aprovou o plano pendente. Execute agora os passos 1..N NA ORDEM: para cada passo, chame a ferramenta do passo com os parâmetros aprovados; o snapshot antes de cada mutação é automático; ferramenta fora do passo corrente exige deviation_reason; se um passo falhar, PARE com erro honesto. Ao concluir todos, reporte o resultado final.]';
      } else {
        const lastAgentMsg = history.length ? history[history.length - 1].text : '';
        const gatePending = /confirmed: ?true|gate_key|Aguardo sua (confirmação|resposta)|Podemos prosseguir/i.test(lastAgentMsg);
        if (gatePending && looksLikeApproval(userText)) {
          approveRecentGates(); // o usuário aprovou: destrava a operação bloqueada
          finalUserText =
            userText +
            '\n\n[APROVAÇÃO REGISTRADA: o usuário aprovou a operação que estava aguardando confirmação. Reexecute agora a ferramenta bloqueada com os MESMOS parâmetros + confirmed: true, sem perguntar de novo.]';
        }
      }

      const messages: ChatMessageIn[] = [
        { role: 'system', content: fullSystem },
        // [t53/P1.5] janela verbatim ORÇADA da lib (antes: corte fixo das
        // últimas 20 mensagens inteiras, sem resumo e sem teto — t28-a)
        ...conversationMemory.verbatimMessages,
        { role: 'user', content: finalUserText },
      ];

      const executor = createToolExecutor({
        ...this.ctx,
        runSubAgent: (role, task, context) => this.runSubAgent(role, task, context, signal),
      });

      this.events.onThinkingStep('Analisando o pedido e consultando skills relevantes…');

      // [t24/EX 2] orçamento de iterações: trabalho aprovado é trabalho
      // legítimo — o teto sobe quando há plano em execução, e o fim de
      // orçamento vira parada honesta retomável (nunca truncagem silenciosa).
      const iterationBudget = planMode.executionBudget(MAX_TOOL_ITERATIONS);

      for (let iteration = 0; iteration < iterationBudget; iteration++) {
        if (signal.aborted) return;

        // [t11/P0] watchdog de chamada LLM: 3ª camada de defesa contra o
        // pendurado eterno (relato R1). O timeout principal vive no llmClient
        // (dupla camada main+renderer); aqui garantimos que mesmo que ele
        // regrida, o turno TERMINA com mensagem honesta em vez de girar.
        const res = await withHardWatchdog(
          chatWithTools(directorConfig, messages, tools, { signal, temperature: 0.3, thinkingLevel }),
          LLM_WATCHDOG_MS,
          `resposta do modelo (iteração ${iteration + 1})`
        );

        if (res.finishReason === 'error') {
          // [t11] interrupção do usuário NÃO é erro: sai em silêncio e o
          // finally emite o fim honesto ("interrompida por você")
          if ((res as any).aborted) return;
          const raw = String(res.raw || '');
          this.emitError(friendlyLlmError(raw, directorConfig.provider));
          return;
        }

        // [t21/c1] pensamento do modelo = SÓ o medido, extraído do response
        // pelo parser único; nada é inventado aqui.
        if (res.reasoning !== undefined && res.reasoning !== '') {
          this.events.onModelThought({ text: res.reasoning, tokens: res.reasoningTokens });
        }
        // [t21/(f)] degradação honesta (provedor rejeitou o parâmetro) vira
        // nota do AGENTE no log do turno — 1× por turno por chave.
        const thinkingNotice = consumeThinkingNotice();
        if (thinkingNotice !== null) {
          this.events.onThinkingStep(thinkingNotice);
        }

        if (res.text && res.text.trim()) {
          this.events.onThinkingStep(res.text.trim().slice(0, 140));
        }

        if (res.toolCalls.length === 0) {
          this.emitFinal(res.text || '(sem resposta do modelo)');
          return;
        }

        // registra a mensagem do assistente com as tool calls
        messages.push({
          role: 'assistant',
          content: res.text || '',
          toolCalls: res.toolCalls,
        });

        for (const call of res.toolCalls) {
          if (signal.aborted) return;

          this.events.onToolStart({ name: call.name, params: call.arguments });
          const t0 = performance.now();

          let resultText: string;
          let ok = false;
          try {
            // [t11/P0] watchdog de tool: tools legítimas podem demorar (export
            // ffmpeg até 15min), então o limite é generoso — só mata tool
            // REALMENTE travada. Falha vira resultado de erro e o loop segue.
            const result = await withHardWatchdog(
              executor(call.name, call.arguments),
              TOOL_WATCHDOG_MS,
              `ferramenta ${call.name}`
            );
            ok = result.ok;
            resultText = JSON.stringify({ ok: result.ok, summary: result.summary, data: result.data ?? null });
          } catch (e: any) {
            resultText = JSON.stringify({ ok: false, summary: `Erro: ${e?.message || e}` });
          }

          const durationMs = Math.round(performance.now() - t0);
          this.events.onToolEnd({
            name: call.name,
            params: call.arguments,
            ok,
            result: resultText,
            durationMs,
          });

          // [t43] toolName junto do toolCallId: Gemini casa functionResponse
          // pelo NOME, Ollama pelo tool_name — sem isso o resultado rico da
          // tool se perdia no protocolo e o modelo agia às cegas.
          messages.push({ role: 'tool', toolCallId: call.id, toolName: call.name, content: resultText });

          // [t24/J5] passo do plano FALHOU → o turno PARA com erro honesto
          // (nada de "improvisar por cima"); os passos já aplicados ficam e o
          // plano segue retomável no turno seguinte.
          const fatal = planMode.consumeFatalFailure();
          if (fatal) {
            this.emitFinal(fatal);
            return;
          }
        }

        this.events.onThinkingStep(`Ferramentas executadas (${iteration + 1}/${iterationBudget}). Avaliando próximos passos…`);
      }

      // [t24/EX 2] fim de orçamento com plano em andamento = parada honesta
      // e retomável (J5) — não a mensagem genérica de antes.
      if (planMode.phase() === 'executing') {
        this.emitFinal(
          `Limite de iterações do turno atingido com o plano em andamento: ${planMode.progressLine()}. O que já foi aplicado está na timeline e o plano retoma no próximo turno — é só pedir para continuar.`
        );
        return;
      }
      this.emitFinal(
        'Parei após ' + iterationBudget + ' rodadas de ferramentas por segurança. A edição parcial está aplicada — posso continuar a partir daqui se você quiser.'
      );
    } catch (e: any) {
      if (e?.name === 'AbortError') return;
      this.emitError(e?.message || String(e));
    } finally {
      this.running = false;
      // [t11/P0] nenhum turno termina em silêncio: se o usuário abortou (ou
      // o fluxo saiu sem mensagem final), emitimos um fim honesto para a UI
      // destravar (finishTurn) — mata o ThinkingCard eterno (relato R1).
      if (!this.turnConcluded) {
        this.turnConcluded = true;
        if (this.userAborted) {
          this.events.onFinalMessage('Execução interrompida por você. O que já foi aplicado na timeline continua válido.');
        } else {
          this.events.onError('O turno terminou sem resposta do modelo. Tente de novo — se persistir, verifique o provedor em Modelos & APIs.');
        }
      }
    }
  }

  /** [t11] Emissores com flag: garantem que o finally não duplique fim de turno. */
  private emitFinal(text: string): void {
    this.turnConcluded = true;
    this.events.onFinalMessage(text);
  }

  private emitError(text: string): void {
    this.turnConcluded = true;
    this.events.onError(text);
  }

  /** Executa um sub-agente: config dedicada se habilitada, senão o Diretor. */
  private async runSubAgent(role: SubAgentRole, task: string, context: string, signal?: AbortSignal): Promise<string> {
    this.events.onSubagentStart(role, task);
    try {
      const answer = await runSubAgentOnce(role, task, context, signal);
      this.events.onSubagentEnd(role, answer);
      return answer;
    } catch (e: any) {
      const msg = `Sub-agente ${role} falhou: ${e?.message || e}`;
      this.events.onSubagentEnd(role, msg);
      throw e;
    }
  }
}

/**
 * Executa um sub-agente UMA vez, fora do loop do runtime
 * (usado pelo estúdio Remotion e por componentes externos).
 */
export async function runSubAgentOnce(
  role: SubAgentRole,
  task: string,
  context: string = '',
  signal?: AbortSignal
): Promise<string> {
  const cfg = subAgentRouter.getSubAgentForRole(role);

  // [t21/(b)] sub-agentes herdam o nível por provider:model (default
  // migrado da lib) — sem UI própria (não-meta da spec §8); a lib é a
  // fonte única. O pensamento extraído de sub-agente fica em res.reasoning
  // sem superfície própria (spec §8) — nada sintético é exibido.
  const thinkingLevel = getEffectiveThinkingLevel(cfg.provider, cfg.modelName, cfg.customProviderId);

  const skillIds = selectSkillsForTask(task);
  const skillBlock = skillInstructionsForPrompt(skillIds);

  const prompt = [
    SUBAGENT_ROLE_PROMPTS[role] || SUBAGENT_ROLE_PROMPTS.general_assistant,
    skillBlock ? `\n## Skills relevantes\n${skillBlock}` : '',
    '\n## Tarefa\n' + task,
    context ? `\n## Contexto fornecido\n${context}` : '',
    '\nResponda exatamente no formato pedido pela tarefa. Se algo for impossível, diga honestamente.',
  ].join('\n');

  const res = await chatWithTools(
    cfg,
    [
      { role: 'system', content: prompt },
      { role: 'user', content: task },
    ],
    [],
    { signal, temperature: role === 'motion_graphics_coder' ? 0.1 : 0.4, maxTokens: 4096, thinkingLevel }
  );

  if (res.finishReason === 'error') {
    throw new Error(friendlyLlmError(String(res.raw || ''), cfg.provider));
  }
  return res.text || '(sub-agente sem resposta)';
}

/* ------------------------------------------------------------------ */
/* Erros amigáveis                                                     */
/* ------------------------------------------------------------------ */

function friendlyLlmError(raw: string, provider: string): string {
  // [t35/MC3] Diretor=Ponte não é "erro do provedor": é estado declarado da
  // casa. A recusa do gargalo direciona o usuário pro pareamento, o texto
  // não pode ser reescrito no fallback genérico.
  if (provider === 'ponte' || raw.includes('[ponte]')) {
    return 'Runtime interno desligado — a Ponte (IA externa) é o cérebro do Diretor. Cole o bloco de pareamento no chat da sua IA-web (gerar em Modelos & APIs → Ponte) e os comandos chegam neste mesmo chat.';
  }
  const s = raw.toLowerCase();
  if (s.includes('failed to fetch') || s.includes('networkerror') || s.includes('load failed')) {
    return `Não consegui conectar ao provedor (${provider}). Verifique a chave/endpoint em Modelos & APIs. Se for um servidor local, confirme que está no ar e sem CORS bloqueado.`;
  }
  if (s.includes('401') || s.includes('unauthorized') || s.includes('invalid api key')) {
    return `Chave de API inválida ou não autorizada no provedor ${provider}. Revise a chave em Modelos & APIs.`;
  }
  if (s.includes('404') || s.includes('model_not_found') || s.includes('not found')) {
    return `O modelo não foi encontrado no provedor ${provider}. Confirme o ID do modelo em Modelos & APIs.`;
  }
  if (s.includes('429') || s.includes('rate')) {
    return `Limite de requisições atingido no provedor ${provider}. Aguarde um momento e tente de novo.`;
  }
  if (s.includes('insufficient') || s.includes('quota') || s.includes('billing')) {
    return `Crédito/cota insuficiente no provedor ${provider}.`;
  }
  return raw ? `Erro do provedor ${provider}: ${raw.slice(0, 220)}` : 'Erro desconhecido ao chamar o modelo.';
}
