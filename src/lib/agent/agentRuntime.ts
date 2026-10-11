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
import { createToolExecutor, ToolExecutionContext, looksLikeApproval, approveRecentGates } from './toolExecutor';
import { buildSystemPrompt } from './systemPrompt';
import { selectSkillsForTask, skillInstructionsForPrompt } from './skills';
import { GALAXYCUT_AI_TOOLS } from './toolsRegistry';
import { subAgentRouter } from './subAgentRouter';
import { SubAgentRole, AgentChatMessage } from './types';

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
  /** passo de raciocínio exibido no card "Pensando…". */
  onThinkingStep: (step: string) => void;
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
}

/* ------------------------------------------------------------------ */
/* Runtime                                                             */
/* ------------------------------------------------------------------ */

const MAX_TOOL_ITERATIONS = 10;

export class AgentRuntime {
  private abortController: AbortController | null = null;
  private running = false;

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

  public abort(): void {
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
    this.abortController = new AbortController();

    const directorConfig = subAgentRouter.getConfig().mainDirector;
    const signal = this.abortController.signal;

    try {
      if (!directorConfig.modelName) {
        this.events.onError(
          'Nenhum modelo configurado para o Diretor. Abra "Configurar Modelo" no topo ou Modelos & APIs e selecione um modelo.'
        );
        return;
      }

      // Skills relevantes para esta tarefa
      const skillIds = selectSkillsForTask(userText);
      const skillBlock = skillInstructionsForPrompt(skillIds);

      const systemPrompt = buildSystemPrompt({
        projectName: this.project.projectName,
        aspectRatio: this.project.aspectRatio,
        fps: this.project.fps,
        clipsCount: this.ctx.getClips().length,
        environmentNote: this.project.environmentNote,
      });

      const fullSystem = skillBlock
        ? `${systemPrompt}\n\n## Skills ativadas para esta tarefa (siga rigorosamente)\n${skillBlock}`
        : systemPrompt;

      const tools: ChatToolDef[] = GALAXYCUT_AI_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      }));

      // Se o usuário está respondendo a um gate pendente (a última resposta do agente
      // pediu confirmação) e a resposta parece uma aprovação, marcamos isso
      // explicitamente para o modelo reexecutar a ferramenta com confirmed: true.
      let finalUserText = userText;
      const lastAgentMsg = history.length ? history[history.length - 1].text : '';
      const gatePending = /confirmed: ?true|gate_key|Aguardo sua (confirmação|resposta)|Podemos prosseguir/i.test(lastAgentMsg);
      if (gatePending && looksLikeApproval(userText)) {
        approveRecentGates(); // o usuário aprovou: destrava a operação bloqueada
        finalUserText =
          userText +
          '\n\n[APROVAÇÃO REGISTRADA: o usuário aprovou a operação que estava aguardando confirmação. Reexecute agora a ferramenta bloqueada com os MESMOS parâmetros + confirmed: true, sem perguntar de novo.]';
      }

      const messages: ChatMessageIn[] = [
        { role: 'system', content: fullSystem },
        ...history
          .filter((m) => m.sender === 'user' || m.sender === 'agent')
          .slice(-20)
          .map((m) => ({
            role: m.sender === 'user' ? ('user' as const) : ('assistant' as const),
            content: m.text,
          })),
        { role: 'user', content: finalUserText },
      ];

      const executor = createToolExecutor({
        ...this.ctx,
        runSubAgent: (role, task, context) => this.runSubAgent(role, task, context, signal),
      });

      this.events.onThinkingStep('Analisando o pedido e consultando skills relevantes…');

      for (let iteration = 0; iteration < MAX_TOOL_ITERATIONS; iteration++) {
        if (signal.aborted) return;

        const res = await chatWithTools(directorConfig, messages, tools, { signal, temperature: 0.3 });

        if (res.finishReason === 'error') {
          const raw = String(res.raw || '');
          this.events.onError(friendlyLlmError(raw, directorConfig.provider));
          return;
        }

        if (res.text && res.text.trim()) {
          this.events.onThinkingStep(res.text.trim().slice(0, 140));
        }

        if (res.toolCalls.length === 0) {
          this.events.onFinalMessage(res.text || '(sem resposta do modelo)');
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
            const result = await executor(call.name, call.arguments);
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

          messages.push({ role: 'tool', toolCallId: call.id, content: resultText });
        }

        this.events.onThinkingStep(`Ferramentas executadas (${iteration + 1}/${MAX_TOOL_ITERATIONS}). Avaliando próximos passos…`);
      }

      this.events.onFinalMessage(
        'Parei após ' + MAX_TOOL_ITERATIONS + ' rodadas de ferramentas por segurança. A edição parcial está aplicada — posso continuar a partir daqui se você quiser.'
      );
    } catch (e: any) {
      if (e?.name === 'AbortError') return;
      this.events.onError(e?.message || String(e));
    } finally {
      this.running = false;
    }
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
    { signal, temperature: role === 'motion_graphics_coder' ? 0.1 : 0.4, maxTokens: 4096 }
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
