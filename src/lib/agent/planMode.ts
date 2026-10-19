/**
 * GalaxyCut AI — [t24/P0] PLAN MODE: a máquina de estados do copiloto.
 *
 * O plano deixa de ser convenção de prompt (systemPrompt §PROTOCOLO item 2)
 * e vira ESTADO DE MÁQUINA verificado no NÍVEL DA TOOL (lição do doc §1 do
 * líder: read-only no nível da tool, não como sugestão):
 *
 *   planning ──plan_propose──▶ proposed ──aprovação do usuário──▶ executing
 *      ▲                          │ rejeita/edita                   │
 *      └──────────────────────────┘                      todos os passos
 *   (read-only: mutantes               (mutantes abertas CONTRA o plano:
 *    bloqueadas)                        passo corrente + desvio justificado
 *                                        + parada honesta em falha)
 *
 * Substrato REAL que já existia e agora ganha callers (t24):
 * - roughPlan do worklogManager = o "plan file" vivo (aba Memória → plan.md)
 * - decisions com timestamp = auditoria de aprovação/rejeição/edição/desvio
 * - saveSnapshot por passo = insumo J7 da reversão parcial (t25)
 *
 * Regras da DIRETRIZ t24 do líder implementadas aqui:
 * - EX 1 (cegueira): só as MUTANTES são bloqueadas — leitura/análise livres
 *   em TODAS as fases (o agente precisa ler pra propor e pra executar).
 * - EX 3 (gramática do desvio): tool fora do passo corrente exige
 *   deviation_reason na 1ª chamada; re-chamada justificada executa e loga.
 * - COND 1 (informação): passo que mapeia mutação com gate EXIBE a quantidade
 *   disparadora no card ("descarta ~35% da duração", "2x na track INTEIRA").
 * - COND 2 (materialidade): o gate satisfeito ancora nos PARÂMETROS
 *   APROVADOS — divergência material (params ou % real vs estimado) RE-ARMA
 *   o gate; plano aprovado não é cheque em branco de parâmetro.
 * - EX 2 (orçamento): executionBudget() sobe o teto de iterações quando há
 *   plano aprovado legítimo em execução; truncagem silenciosa = J5 violada.
 *
 * Node-puro de propósito: imports só de toolsRegistry + worklogManager
 * (ambos sem DOM) — a prova scripts/verify-plan-mode.mjs roda esta máquina
 * REAL sem navegador, no molde do verify-context-builder.mjs da t23.
 */

import { GALAXYCUT_AI_TOOLS } from './toolsRegistry';
import { worklogManager } from './worklogManager';

/* ------------------------------------------------------------------ */
/* Tipos                                                               */
/* ------------------------------------------------------------------ */

export type PlanPhase = 'planning' | 'proposed' | 'executing';

export type StepState =
  | 'pending'    /* ainda não executado */
  | 'running'    /* em execução neste turno */
  | 'done'       /* executado com sucesso */
  | 'done_deviation' /* executado, mas fora da ordem (desvio justificado) */
  | 'failed'     /* falhou — retomável (J5: parada honesta, nunca silêncio) */
  | 'skipped';   /* não executado (ex.: rejeitado pelo usuário na edição) */

export interface PlanStep {
  n: number;
  action: string;
  tool: string;
  target?: string;
  doneCriterion: string;
  params?: Record<string, any>;
  state: StepState;
  /** nota do estado: motivo do desvio, resumo da falha… */
  stateNote?: string;
  updatedAt?: number;
}

export type PlanStatus = 'proposed' | 'approved' | 'executing' | 'done' | 'rejected';

export interface AgentPlan {
  id: string;
  request: string;
  steps: PlanStep[];
  status: PlanStatus;
  createdAt: number;
  approvedAt?: number;
  rejectedReason?: string;
  editedByUser?: boolean;
}

/** View imutável para a UI (PlanCard) — nada de estado interno vaza. */
export interface PlanView {
  phase: PlanPhase;
  plan: AgentPlan;
  currentStepN: number | null;
  progressLine: string;
  pendingGate: boolean;
}

/* ------------------------------------------------------------------ */
/* Classificação de ferramentas (EX 1 — só as MUTANTES são bloqueadas)  */
/* ------------------------------------------------------------------ */

/**
 * As 11 ferramentas que MUTAM estado real (timeline/sistema/mídia) — o mesmo
 * conjunto auditado pelo líder na revisão do diagnóstico (2 com gate +
 * 9 livres). Leitura/análise/diálogo/memória não bloqueiam: o agente precisa
 * LER o projeto em planning (pra propor) e em executing (pra preencher
 * parâmetros do passo corrente) — EX 1 da diretriz.
 */
export const MUTATING_TOOLS: ReadonlySet<string> = new Set([
  'timeline_split_clip',
  'timeline_reorder_clips',
  'timeline_remove_silences',
  'timeline_apply_pacing_curve',
  'timeline_apply_speed_ramping',
  'visual_apply_punch_in',
  'code_inject_to_timeline_track',
  'style_apply_dna_to_timeline',
  'memory_rollback_to_snapshot',
  'system_run_command',
  'media_import_local_folder',
]);

/** Tools com gate broad-mutation no executor — as únicas com ancoragem COND 2. */
export const GATED_TOOLS: ReadonlySet<string> = new Set([
  'timeline_remove_silences',
  'timeline_apply_speed_ramping',
]);

/* ------------------------------------------------------------------ */
/* Ancoragem de gates (COND 2 — tolerâncias documentadas)              */
/* ------------------------------------------------------------------ */

/** Essência de parâmetros que ancora um gate: o que o usuário aprovou. */
export function gateEssenceOf(tool: string, params: Record<string, any> | undefined): Record<string, number> {
  if (tool === 'timeline_remove_silences') {
    return {
      threshold_db: Number(params?.threshold_db ?? -32),
      min_silence_duration: Number(params?.min_silence_duration ?? 0.35),
      padding_ms: Number(params?.padding_ms ?? 80),
    };
  }
  if (tool === 'timeline_apply_speed_ramping' || tool === 'timeline_apply_pacing_curve') {
    return { speed: Number(params?.speed ?? params?.speed_factor ?? 1.5) };
  }
  return {};
}

/**
 * Parâmetros reais divergem MATERIALEMTE dos aprovados?
 * Tolerâncias deliberadas (documentadas, testadas no verify-plan-mode.mjs):
 * threshold ±2 dB · min_silence ±0,08 s · padding ±30 ms · speed ±25%.
 */
export function essenceDiverges(
  tool: string,
  approved: Record<string, number>,
  actual: Record<string, number>
): boolean {
  if (tool === 'timeline_remove_silences') {
    if (Math.abs((approved.threshold_db ?? -32) - (actual.threshold_db ?? -32)) > 2) return true;
    if (Math.abs((approved.min_silence_duration ?? 0.35) - (actual.min_silence_duration ?? 0.35)) > 0.08) return true;
    if (Math.abs((approved.padding_ms ?? 80) - (actual.padding_ms ?? 80)) > 30) return true;
    return false;
  }
  if (tool === 'timeline_apply_speed_ramping' || tool === 'timeline_apply_pacing_curve') {
    const a = approved.speed ?? 1.5;
    const b = actual.speed ?? 1.5;
    return Math.abs(b - a) / a > 0.25;
  }
  return false;
}

/**
 * Valor pós-análise (%, speed real) diverge materialmente do aprovado?
 * COND 2 literal do líder: "plano diz ~20%, análise acha 38% → RE-ARMA".
 * Tolerância: +10 pp absolutos OU 1,6× o aprovado.
 */
export function pctDivergesFromApproved(approvedPct: number, actualPct: number): boolean {
  return actualPct - approvedPct > 10 || actualPct > approvedPct * 1.6;
}

/** Speed real diverge do aprovado (>25% de variação relativa). */
export function speedDivergesFromApproved(approvedSpeed: number, actualSpeed: number): boolean {
  if (approvedSpeed <= 0) return actualSpeed !== approvedSpeed;
  return Math.abs(actualSpeed - approvedSpeed) / approvedSpeed > 0.25;
}

/* ------------------------------------------------------------------ */
/* Resultado de gate ancorado no plano                                 */
/* ------------------------------------------------------------------ */

export interface PlanGateResult {
  ok: boolean;
  stepN?: number;
  reason?: 'no-plan' | 'divergence';
  /** valores que fundamentam a decisão (para mensagens honestas) */
  approved?: Record<string, number>;
  actual?: Record<string, number>;
  approvedPct?: number;
  approvedSpeed?: number;
}

/* ------------------------------------------------------------------ */
/* Controlador (singleton — mesmo padrão do worklogManager)            */
/* ------------------------------------------------------------------ */

const STORAGE_KEY = 'galaxycut_agent_plan_mode_v1';
const MAX_STEPS = 12;

export class PlanModeController {
  private plan: AgentPlan | null = null;
  private fatalFailure: string | null = null;
  private listeners = new Set<() => void>();
  /** último passo iniciado por notifyMutationStart (para o resultado voltar pro passo certo) */
  private lastStartedStepN: number | null = null;

  constructor() {
    this.restore();
  }

  /* ---------------- estado ---------------- */

  phase(): PlanPhase {
    if (!this.plan) return 'planning';
    if (this.plan.status === 'proposed') return 'proposed';
    if (this.plan.status === 'approved' || this.plan.status === 'executing') return 'executing';
    return 'planning'; // done | rejected → volta a planejar
  }

  getPlan(): AgentPlan | null {
    return this.plan;
  }

  currentStep(): PlanStep | null {
    if (!this.plan) return null;
    // pendente, em execução ou FALHADO (retomável — J5) são candidatos;
    // concluído/desviado-concluído/pulado são passados.
    return (
      this.plan.steps.find((s) => s.state === 'failed') ??
      this.plan.steps.find((s) => s.state === 'running') ??
      this.plan.steps.find((s) => s.state === 'pending') ??
      null
    );
  }

  progressLine(): string {
    if (!this.plan) return '';
    const done = this.plan.steps.filter((s) => s.state === 'done' || s.state === 'done_deviation').length;
    const failed = this.plan.steps.filter((s) => s.state === 'failed').length;
    const total = this.plan.steps.length;
    const cur = this.currentStep();
    const base = `passos ${done}/${total} feitos`;
    if (failed > 0) return `${base}, ${failed} falhou (retomável)${cur ? ` — próximo: passo ${cur.n}` : ''}`;
    if (cur) return `${base} — em andamento no passo ${cur.n}`;
    return `${base}`;
  }

  buildView(): PlanView | null {
    if (!this.plan) return null;
    return {
      phase: this.phase(),
      plan: JSON.parse(JSON.stringify(this.plan)) as AgentPlan,
      currentStepN: this.currentStep()?.n ?? null,
      progressLine: this.progressLine(),
      pendingGate: this.plan.status === 'proposed',
    };
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        /* listener não pode derrubar a máquina */
      }
    }
  }

  /* ---------------- ciclo de vida do plano ---------------- */

  /**
   * plan_propose — valida contra o registry e propõe. Substitui plano
   * pendente (EX 3: "plan_propose durante proposed SUBSTITUI o plano
   * pendente; não empilha"); bloqueada durante execução (EX 3).
   */
  propose(input: { request?: string; steps?: any[] }): { ok: boolean; summary: string; plan?: AgentPlan } {
    if (this.phase() === 'executing') {
      const cur = this.currentStep();
      return {
        ok: false,
        summary: `plan_propose bloqueada: há um plano EM EXECUÇÃO (${this.progressLine()}${
          cur ? `, no passo ${cur.n}` : ''
        }). Conclua os passos restantes ou peça ao usuário para abortar antes de propor outro plano.`,
      };
    }

    const problems: string[] = [];
    const request = String(input.request || '').trim();
    if (!request) problems.push('request (o pedido original do usuário em 1 frase) é obrigatório');

    const rawSteps = Array.isArray(input.steps) ? input.steps : [];
    if (rawSteps.length < 1) problems.push('steps precisa de ao menos 1 passo');
    if (rawSteps.length > MAX_STEPS) problems.push(`máximo de ${MAX_STEPS} passos por plano`);

    const steps: PlanStep[] = [];
    rawSteps.forEach((raw, i) => {
      const action = String(raw?.action || '').trim();
      const tool = String(raw?.tool || '').trim();
      const doneCriterion = String(raw?.done_criterion || raw?.doneCriterion || '').trim();
      if (!action) problems.push(`passo ${i + 1}: action (o que será feito) é obrigatório`);
      if (!tool) problems.push(`passo ${i + 1}: tool é obrigatório`);
      else if (!GALAXYCUT_AI_TOOLS.find((t) => t.name === tool)) {
        problems.push(`passo ${i + 1}: tool "${tool}" não existe no registry — use uma das 46+ tools reais`);
      }
      if (!doneCriterion) {
        problems.push(
          `passo ${i + 1}: done_criterion (critério de pronto OBSERVÁVEL na timeline) é obrigatório — J3 da spec`
        );
      }
      // COND 1: passo com gate precisa declarar a quantidade disparadora
      if (tool === 'timeline_remove_silences') {
        const pct = Number(raw?.params?.expected_removed_pct ?? raw?.expected_removed_pct);
        if (!Number.isFinite(pct) || pct <= 0) {
          problems.push(
            `passo ${i + 1}: remoção de silêncios exige params.expected_removed_pct (estimativa % — é o número exibido ao usuário no card e a âncora do re-arme se a análise real divergir)`
          );
        }
      }
      if ((tool === 'timeline_apply_speed_ramping' || tool === 'timeline_apply_pacing_curve') && raw?.params) {
        const hasSpeed = Number.isFinite(Number(raw.params.speed ?? raw.params.speed_factor));
        const hasSegments = Array.isArray(raw.params.segments) && raw.params.segments.length > 0;
        if (tool === 'timeline_apply_speed_ramping' && !hasSegments && !hasSpeed) {
          problems.push(`passo ${i + 1}: speed ramping exige params.speed (o valor exibido ao usuário no card)`);
        }
        if (tool === 'timeline_apply_pacing_curve' && !hasSegments) {
          problems.push(`passo ${i + 1}: pacing curve exige params.segments [{start_sec,end_sec,speed}]`);
        }
      }
      steps.push({
        n: i + 1,
        action: action || '(sem ação)',
        tool: tool || '(sem tool)',
        target: raw?.target ? String(raw.target) : undefined,
        doneCriterion: doneCriterion || '(sem critério)',
        params: raw?.params && typeof raw.params === 'object' ? raw.params : undefined,
        state: 'pending',
      });
    });

    if (problems.length > 0) {
      return {
        ok: false,
        summary: `Plano INVÁLIDO — corrija e re-proponha com plan_propose: (1) ${problems.join('; (2) ')}.`,
      };
    }

    const plan: AgentPlan = {
      id: `plan_${Date.now().toString(36)}`,
      request,
      steps,
      status: 'proposed',
      createdAt: Date.now(),
    };
    this.plan = plan;
    this.fatalFailure = null;

    worklogManager.updateRoughPlan(renderPlanMarkdown(plan));
    worklogManager.logDecision('plan_propose', `plano de ${steps.length} passos proposto para aprovação: ${request}`);
    this.persist();
    this.notify();

    return {
      ok: true,
      plan,
      summary: `Plano de ${steps.length} passos proposto — card Aprovar/Editar/Rejeitar renderizado para o usuário. ENCERRE O TURNO apresentando o plano em 2-4 linhas e AGUARDE a decisão: ferramentas mutantes continuam bloqueadas (read-only) até o gate. Não execute nada.`,
    };
  }

  /** Aprovação pelo usuário (botão ou resposta afirmativa) — J4. */
  approve(): { ok: boolean; summary: string } {
    if (this.phase() !== 'proposed' || !this.plan) {
      return { ok: false, summary: 'Nada pendente de aprovação.' };
    }
    this.plan.status = 'approved';
    this.plan.approvedAt = Date.now();
    worklogManager.logDecision(
      'plan_approved',
      `plano aprovado pelo usuário (${this.plan.steps.length} passos)${this.plan.editedByUser ? ' — versão EDITADA pelo usuário' : ''}`
    );
    worklogManager.updateRoughPlan(renderPlanMarkdown(this.plan));
    this.persist();
    this.notify();
    return { ok: true, summary: 'Plano aprovado — execução liberada contra os passos, na ordem.' };
  }

  /** Rejeição — nada executa; o agente re-planeja estreito no turno seguinte (J4b). */
  reject(reason?: string): { ok: boolean; summary: string } {
    if (this.phase() !== 'proposed' || !this.plan) {
      return { ok: false, summary: 'Nada pendente de aprovação.' };
    }
    const r = (reason || '').trim();
    this.plan.status = 'rejected';
    this.plan.rejectedReason = r || 'sem motivo informado';
    worklogManager.logDecision('plan_rejected', `plano rejeitado pelo usuário: ${this.plan.rejectedReason}`);
    worklogManager.updateRoughPlan(renderPlanMarkdown(this.plan));
    this.persist();
    this.notify();
    return { ok: true, summary: 'Plano rejeitado — nada foi executado.' };
  }

  /** Edição do usuário — AUTORIDADE MÁXIMA (J4a). Mantém o plano proposto. */
  applyUserEdit(edited: { n: number; action: string; tool: string; target?: string; doneCriterion: string; params?: Record<string, any> }[]):
    { ok: boolean; summary: string } {
    if (!this.plan || this.plan.status !== 'proposed') {
      return { ok: false, summary: 'Só é possível editar um plano pendente de aprovação.' };
    }
    if (!Array.isArray(edited) || edited.length < 1) {
      return { ok: false, summary: 'Edição vazia.' };
    }
    const problems: string[] = [];
    const steps: PlanStep[] = edited.map((e, i) => {
      if (!String(e.action || '').trim()) problems.push(`passo ${i + 1}: action obrigatória`);
      if (!GALAXYCUT_AI_TOOLS.find((t) => t.name === e.tool)) problems.push(`passo ${i + 1}: tool "${e.tool}" não existe no registry`);
      return {
        n: i + 1,
        action: String(e.action || '').trim(),
        tool: String(e.tool || '').trim(),
        target: e.target ? String(e.target) : undefined,
        doneCriterion: String(e.doneCriterion || '').trim() || '(sem critério)',
        params: e.params,
        state: 'pending' as StepState,
      };
    });
    if (problems.length > 0) {
      return { ok: false, summary: `Edição INVÁLIDA: ${problems.join('; ')}` };
    }
    this.plan.steps = steps;
    this.plan.editedByUser = true;
    worklogManager.logDecision('plan_edited', `plano editado pelo usuário (autoridade máxima) — ${steps.length} passos`);
    worklogManager.updateRoughPlan(renderPlanMarkdown(this.plan));
    this.persist();
    this.notify();
    return { ok: true, summary: 'Plano editado — a versão do usuário é a que vale.' };
  }

  /* ---------------- gate de ferramenta (o coração do read-only) ------ */

  /**
   * O executor chama isto NO TOPO de toda tool. Retorna um resultado de
   * bloqueio (com mensagem que ENSINA) ou null quando liberada.
   * EX 1: leitura/análise/diálogo/memória → SEMPRE livres (null).
   */
  checkToolGate(tool: string, params: Record<string, any>): { ok: boolean; summary: string } | null {
    if (!MUTATING_TOOLS.has(tool)) return null;
    const phase = this.phase();

    if (phase === 'planning') {
      return {
        ok: false,
        summary: `Bloqueada (modo planejamento — read-only): ${tool} não executa antes de um plano aprovado. Proponha o plano com plan_propose (passos com action, tool, target, done_criterion observável e params; para remoção de silêncios inclua expected_removed_pct). Leitura e análise continuam livres.`,
      };
    }
    if (phase === 'proposed') {
      return {
        ok: false,
        summary: `Bloqueada (plano pendente de aprovação): ${tool} só executa depois de o usuário aprovar o plano no card (Aprovar/Editar/Rejeitar). Se o pedido mudou, re-proponha com plan_propose (substitui o plano pendente).`,
      };
    }

    // executing: passo corrente, desvio justificado, ou bloqueio que ensina
    const current = this.currentStep();
    const stepForTool = this.plan?.steps.find(
      (s) => s.tool === tool && (s.state === 'pending' || s.state === 'running' || s.state === 'failed')
    );

    if (current && stepForTool && stepForTool.n === current.n) {
      // COND 2 (estágio 1 — parâmetros): gate ancorado nos valores aprovados
      if (GATED_TOOLS.has(tool)) {
        const anchor = this.consumesPlanGate(tool, gateEssenceOf(tool, params));
        if (!anchor.ok && anchor.reason === 'divergence') {
          return {
            ok: false,
            summary: `RE-ARMADO — divergência material dos parâmetros aprovados no passo ${current.n}: aprovado ${formatEssence(anchor.approved)}, chamada real ${formatEssence(anchor.actual)}. O gate de mutação abrangente volta a exigir confirmação explícita do usuário (confirmed: true via session_ask_clarification) — ou re-proponha o plano com os valores corrigidos.`,
          };
        }
      }
      return null; // passo corrente, âncora ok (ou tool sem gate) → liberada
    }

    // fora do passo corrente → gramática do desvio (EX 3)
    const reason = typeof params?.deviation_reason === 'string' ? params.deviation_reason.trim() : '';
    if (reason) return null; // desvio justificado: executa e fica registrado

    return {
      ok: false,
      summary: `Desvio do plano: ${tool} não é a ferramenta do passo corrente${
        current ? ` (passo ${current.n}: ${current.action} → ${current.tool})` : ''
      }. Se o desvio for justificado, re-chame a MESMA ferramenta com deviation_reason: "por quê" — o desvio executa e fica registrado no worklog. Caso contrário, siga o plano na ordem.`,
    };
  }

  /**
   * COND 2 — o gate broad-mutation do executor (remove_silences >20%,
   * speed na track inteira) consulta o plano ANTES de exigir confirmed.
   * Só satisfaz quando a chamada pertence a um passo planejado com âncora
   * compatível; mutação FORA de plano mantém o gate vivo (palavra do líder).
   * `actualValue` = % real (pós-análise) ou speed real — checagem material.
   */
  consumesPlanGate(
    tool: string,
    actualEssence: Record<string, number>,
    actualValue?: number
  ): PlanGateResult {
    if (!GATED_TOOLS.has(tool)) return { ok: false, reason: 'no-plan' };
    const step = this.plan?.steps.find(
      (s) => s.tool === tool && (s.state === 'pending' || s.state === 'running' || s.state === 'failed')
    );
    if (!step || !this.plan || this.phase() !== 'executing') {
      return { ok: false, reason: 'no-plan' };
    }

    const approvedEssence = gateEssenceOf(tool, step.params);
    if (essenceDiverges(tool, approvedEssence, actualEssence)) {
      return { ok: false, reason: 'divergence', approved: approvedEssence, actual: actualEssence, stepN: step.n };
    }

    if (actualValue !== undefined) {
      if (tool === 'timeline_remove_silences') {
        const approvedPct = Number(step.params?.expected_removed_pct);
        if (Number.isFinite(approvedPct) && pctDivergesFromApproved(approvedPct, actualValue)) {
          return { ok: false, reason: 'divergence', approvedPct, stepN: step.n };
        }
      } else if (tool === 'timeline_apply_speed_ramping') {
        const approvedSpeed = Number(step.params?.speed ?? step.params?.speed_factor);
        if (Number.isFinite(approvedSpeed) && speedDivergesFromApproved(approvedSpeed, actualValue)) {
          return { ok: false, reason: 'divergence', approvedSpeed, stepN: step.n };
        }
      }
    }

    return { ok: true, stepN: step.n };
  }

  /* ---------------- execução acompanhada ---------------- */

  /**
   * O executor chama ANTES de despachar uma mutante liberada: marca o passo
   * em execução (ou registra o DESVIO com a justificativa) e devolve o nome
   * do snapshot automático do passo (insumo J7 do t25).
   */
  notifyMutationStart(
    tool: string,
    params: Record<string, any>
  ): { snapshotName: string; stepN: number | null; deviation?: { fromStepN: number | null; reason: string } } | null {
    if (!MUTATING_TOOLS.has(tool) || this.phase() !== 'executing' || !this.plan) return null;

    const current = this.currentStep();
    const stepForTool = this.plan.steps.find(
      (s) => s.tool === tool && (s.state === 'pending' || s.state === 'running' || s.state === 'failed')
    );

    let deviation: { fromStepN: number | null; reason: string } | undefined;
    if (!stepForTool || (current && stepForTool.n !== current.n)) {
      const reason = String(params?.deviation_reason || '').trim();
      deviation = { fromStepN: current?.n ?? null, reason };
      worklogManager.logDecision(
        'DESVIO',
        `${tool} fora do passo corrente${stepForTool ? ` (passo ${stepForTool.n} adiantado)` : ' (fora do plano)'}${
          current ? `, deixando o passo ${current.n} pendente` : ''
        }: ${reason || '(sem justificativa)'}`
      );
      if (stepForTool) {
        stepForTool.state = 'running';
        stepForTool.stateNote = `desvio: ${reason}`;
        stepForTool.updatedAt = Date.now();
      }
    } else if (stepForTool) {
      stepForTool.state = 'running';
      stepForTool.updatedAt = Date.now();
    }

    this.lastStartedStepN = stepForTool?.n ?? null;
    const snapshotName = `plano ${this.plan.id} passo ${stepForTool?.n ?? '—'}: ${stepForTool?.action ?? tool}`;
    this.persist();
    this.notify();
    return { snapshotName, stepN: stepForTool?.n ?? null, deviation };
  }

  /**
   * O executor chama DEPOIS do resultado: fecha o passo (feito/desviado/
   * falhou). Falha = parada honesta J5 (consumeFatalFailure) — nunca silêncio.
   */
  notifyMutationResult(tool: string, ok: boolean, summary: string): void {
    if (!MUTATING_TOOLS.has(tool) || !this.plan) return;
    const stepN = this.lastStartedStepN;
    this.lastStartedStepN = null;
    if (stepN === null) return; // mutação fora de plano — desvio já logado no início

    const step = this.plan.steps.find((s) => s.n === stepN);
    if (!step || (step.state !== 'running' && step.state !== 'pending' && step.state !== 'failed')) return;

    if (ok) {
      step.state = step.stateNote?.startsWith('desvio:') ? 'done_deviation' : 'done';
      if (step.state === 'done') step.stateNote = undefined;
      step.updatedAt = Date.now();
    } else {
      step.state = 'failed';
      step.stateNote = summary.slice(0, 300);
      step.updatedAt = Date.now();
      const total = this.plan.steps.length;
      this.fatalFailure = `Parei no passo ${step.n} de ${total} — ${summary} Nada depois disso foi executado; a timeline está no estado pós-snapshot do passo. O plano fica retomável: peça para continuar do passo ${step.n}.`;
    }

    // conclusão: todos os passos em estado terminal positivo
    const allDone = this.plan.steps.every((s) => s.state === 'done' || s.state === 'done_deviation' || s.state === 'skipped');
    if (allDone) {
      this.plan.status = 'done';
      worklogManager.logDecision('plan_complete', `plano concluído — ${this.plan.steps.length} passos executados`);
    }

    worklogManager.updateRoughPlan(renderPlanMarkdown(this.plan));
    this.persist();
    this.notify();
  }

  /**
   * J5 — o runtime consome UMA vez a falha do passo corrente e encerra o
   * turno com mensagem honesta (não continua "improvisando por cima").
   */
  consumeFatalFailure(): string | null {
    const f = this.fatalFailure;
    this.fatalFailure = null;
    return f;
  }

  /** EX 2 — orçamento de iterações sobe quando há plano legítimo em curso. */
  executionBudget(base: number): number {
    if (this.phase() !== 'executing' || !this.plan) return base;
    // trabalho aprovado é trabalho legítimo: 3 iterações por passo
    // (chamada + leitura de apoio + retry leve) + folga de leitura
    return Math.max(base, this.plan.steps.length * 3 + 8);
  }

  /* ---------------- bloco de prompt por fase (C) ---------------- */

  /**
   * [t24/C] A fase corrente da máquina como diretiva no fim do system
   * prompt (a instrução MAIS operacional do turno). Em Node puro a string
   * é idêntica — a prova verify-plan-mode.mjs verifica o conteúdo.
   */
  promptBlock(): string {
    const phase = this.phase();
    if (phase === 'planning') {
      return [
        '## MODO PLANEJAMENTO (read-only — estado de máquina, não sugestão)',
        'Ferramentas mutantes estão BLOQUEADAS neste turno; leitura, análise, diálogo e worklog seguem livres.',
        'Para qualquer edição real, siga as 4 fases: (1) ENTENDIMENTO — leia o projeto e o worklog, pergunte o essencial via session_ask_clarification;',
        '(2) DESIGN — decida a abordagem; (3) REVISÃO — confira alinhamento com o pedido; (4) PLANO FINAL — proponha com a ferramenta plan_propose:',
        'passos numerados (1-12) com action (o que), tool (nome EXATO do catálogo), target (quais clipes/intervalos),',
        'done_criterion (critério de pronto OBSERVÁVEL na timeline) e params sugeridos (para timeline_remove_silences, inclua',
        'expected_removed_pct — estimativa % que o usuário verá no card). Depois de propor, ENCERRE o turno aguardando o gate do usuário.',
        'Pedidos triviais de leitura/pergunta respondem direto — plano é para trabalho de edição.',
      ].join('\n');
    }
    if (phase === 'proposed' && this.plan) {
      return [
        '## PLANO PENDENTE DE APROVAÇÃO (read-only)',
        `O plano abaixo (${this.plan.steps.length} passos) aguarda o gate do usuário no card Aprovar/Editar/Rejeitar:`,
        renderPlanMarkdown(this.plan),
        '',
        'NÃO execute mutações (bloqueadas) e NÃO re-proponha sem motivo. Responda dúvidas sobre o plano; se o usuário pedir',
        'mudanças, re-proponha com plan_propose (substitui o plano pendente). Se o usuário aprovar (botão ou resposta afirmativa),',
        'a execução abre no turno seguinte — não antes.',
      ].join('\n');
    }
    if (phase === 'executing' && this.plan) {
      return [
        '## EXECUÇÃO CONTRA PLANO APROVADO',
        `Pedido original: ${this.plan.request}`,
        `Progresso: ${this.progressLine()}`,
        '',
        'Regras deste turno:',
        '- Execute o passo corrente NA ORDEM; para cada passo chame a ferramenta do passo com os parâmetros aprovados.',
        '- O snapshot antes de cada mutação é AUTOMÁTICO (não gaste uma chamada com memory_save_timeline_snapshot a cada passo).',
        '- Ferramenta mutante FORA do passo corrente exige deviation_reason: "por quê" — o desvio executa e fica registrado no worklog.',
        '- Parâmetros que divergem materialmente do aprovado RE-ARMAM o gate de confirmação do usuário.',
        '- Se um passo falhar, o turno PARA com erro honesto — não improvise por cima do erro.',
        '- Ao concluir todos os passos, reporte o resultado final (o que mudou, duração antes→depois, próximo passo sugerido).',
        '',
        renderPlanMarkdown(this.plan),
      ].join('\n');
    }
    return '';
  }

  /* ---------------- persistência ---------------- */

  private persist(): void {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
      if (this.plan) localStorage.setItem(STORAGE_KEY, JSON.stringify({ plan: this.plan }));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* quota cheia não derruba a máquina — roughPlan/decisions seguem no worklog */
    }
  }

  private restore(): void {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.plan?.id && Array.isArray(parsed.plan.steps)) {
        this.plan = parsed.plan as AgentPlan;
      }
    } catch {
      this.plan = null;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Render do plano — o plan.md VIVO (J3: aba Memória mostra o plano)   */
/* ------------------------------------------------------------------ */

export function renderPlanMarkdown(plan: AgentPlan): string {
  const hhmm = (ts?: number) => (ts ? new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');

  let estado: string;
  if (plan.status === 'proposed') estado = `proposto ${hhmm(plan.createdAt)} · aguardando aprovação do usuário`;
  else if (plan.status === 'rejected') estado = `rejeitado — ${plan.rejectedReason || 'sem motivo'}`;
  else if (plan.status === 'approved') estado = `aprovado ${hhmm(plan.approvedAt)} · execução liberada`;
  else if (plan.status === 'done') estado = 'concluído ✓';
  else estado = `em execução`;

  const lines: string[] = [`# Plano — ${plan.request}`, `> estado: ${estado}${plan.editedByUser ? ' · editado pelo usuário' : ''}`, ''];

  for (const s of plan.steps) {
    lines.push(`${s.n}. **${s.action}** · \`${s.tool}\`${s.target ? ` · alvo: ${s.target}` : ''}`);
    lines.push(`   pronto quando: ${s.doneCriterion}`);
    if (s.params && Object.keys(s.params).length > 0) {
      lines.push(`   params: ${JSON.stringify(s.params)}`);
    }
    if (s.state === 'running') lines.push(`   ▶ em execução`);
    else if (s.state === 'done') lines.push(`   ✓ feito ${hhmm(s.updatedAt)}`);
    else if (s.state === 'done_deviation') lines.push(`   ✓ feito (por desvio) — ${s.stateNote || ''}`);
    else if (s.state === 'failed') lines.push(`   ✗ falhou: ${s.stateNote || ''} — retomável`);
    else if (s.state === 'skipped') lines.push(`   — pulado`);
  }

  const done = plan.steps.filter((s) => s.state === 'done' || s.state === 'done_deviation').length;
  if (plan.status === 'executing' || plan.status === 'done') {
    lines.push('', `> progresso: ${done}/${plan.steps.length} passos`);
  }
  return lines.join('\n');
}

function formatEssence(e?: Record<string, number>): string {
  if (!e) return '(vazio)';
  return Object.entries(e)
    .map(([k, v]) => `${k}=${v}`)
    .join(' ');
}

/** Singleton — o runtime, o executor e a UI compartilham a MESMA máquina. */
export const planMode = new PlanModeController();
