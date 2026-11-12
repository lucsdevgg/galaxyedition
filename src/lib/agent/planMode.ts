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
import { subAgentRouter } from './subAgentRouter';
// [t90/P0] os presets do pacing são a MESMA régua do executor/schema — o
// plano não pode exigir segments (o retime por alvo é a forma principal).
import { PACING_MAX_TARGET_SEC, PACING_MIN_TARGET_SEC, PACING_PRESETS } from './pacingCurve';
import { AgentMode } from './types';
// [t65/d4] a régua da revalidação de plano-fantasma em lib PURA (spec §5):
// o guard consulta revalidatePlanTargets com os nomes REAIS que o executor
// entrega do ctx — nunca rejeita às cegas (prova em Node sem lista pula).
import { revalidatePlanTargets } from './autonomiaGuard';
// [t88] PLAN HEALTH — a lib pura do "plano que não envenena": expiração
// (órfão), critério de pronto VERIFICÁVEL pelo app e desvio como caminho
// NORMAL (registrado, sem bloquear). O motor chama; a lib decide.
import {
  PLAN_IDLE_TTL_MS,
  isPlanOrphaned,
  orphanNote,
  decideDeviation,
  stepAlreadySatisfied,
  type TimelineFacts,
} from './planHealth';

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
  | 'skipped'    /* não executado (ex.: rejeitado pelo usuário na edição) */
  | 'reverted';  /* [t25] executou e foi DESFEITO pelo usuário (J6/J7) */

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
  /** [t25/J7] snapshot do MOMENTO ANTES deste passo executar — o "desfazer"
   *  por passo ancora aqui (anexado pelo executor no saveSnapshot). */
  snapshotId?: string;
  /** [t25] quando o passo foi revertido pelo usuário (narrativa J6/J7). */
  revertedAt?: number;
}

export type PlanStatus = 'proposed' | 'approved' | 'executing' | 'done' | 'rejected' | 'abandoned';

export interface AgentPlan {
  id: string;
  request: string;
  steps: PlanStep[];
  status: PlanStatus;
  createdAt: number;
  approvedAt?: number;
  /** [t33] Full Access: auto-aprovação registrada (badge honesto no card). */
  autoApprovedBy?: 'full_access';
  rejectedReason?: string;
  editedByUser?: boolean;
  /** [t65/d4] PLANO-FANTASMA: true quando o restore reidratou um plano em
   *  execução de uma SESSÃO MORTA — a 1ª consulta de guard dispara a
   *  revalidação de alvos (nenhum resolve → rejected UMA vez com motivo;
   *  alguns → nota e segue; todos → limpa). Sem isto o guard cobra
   *  deviation_reason pra sempre contra um alvo que nem existe mais. */
  restoredSession?: boolean;
  /** [t88] Último COMANDO (tool do dono/IA) que tocou o plano — o batimento
   *  que decide se o plano ainda respira. Sem isto, um plano em execução
   *  esquecido envenena a sessão seguinte inteira (campo §3). */
  lastActivityMs?: number;
  /** [t88] Motivo do abandono (o plano morreu sozinho — ócio/render). */
  abandonedReason?: string;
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
 * As 14 ferramentas que MUTAM estado real (timeline/sistema/mídia) — o mesmo
 * conjunto auditado pelo líder na revisão do diagnóstico (2 com gate +
 * 9 livres) + as 3 da t34 (efeito, transição/animação, preset de legenda).
 * Leitura/análise/diálogo/memória não bloqueiam: o agente precisa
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
  'visual_apply_effect',
  'timeline_apply_transition',
  'subtitle_apply_preset',
  'code_inject_to_timeline_track',
  'style_apply_dna_to_timeline',
  'memory_rollback_to_snapshot',
  'system_run_command',
  'media_import_local_folder',
  // [t60] as 2 mutantes da Pasta do Agente: importa pra biblioteca e
  // grava na pasta do dono (galaxycut/) — o gate t24 exige plano/
  // confirmação antes de tocar disco do dono (d3/d8 da spec t60).
  'pasta_import_media',
  'pasta_export_file',
  // [r17/t66·d3] o timeline_remove_fillers virou REAL (era stub honesto que
  // recusava): agora CORTA trechos do clipe e reconstrói a timeline — mutante
  // como a irmã timeline_remove_silences.
  // [r17/t65·d1] o "arrastar" do agente: montar mídia na timeline é mutação
  // aditiva — gate no molde das irmãs de decupagem (a âncora é o passo).
  // [merge do líder] 16→18: remove_fillers (t66) + add_clip (t65) somados.
  'timeline_remove_fillers',
  'timeline_add_clip',
  // [r17/t67·d3-d4] TRACKS CERTOS — a autoridade completa da barra (18→21):
  // criar faixa muda a ESTRUTURA do projeto; update muta o estado da barra
  // (mudo/ocultar/renomear); remove é DESTRUTIVO com guarda (remove_clips
  // explícito) — todas no molde das irmãs, gate t24 exige plano/passos.
  'timeline_add_track',
  'timeline_update_track',
  'timeline_remove_track',
  // [v1.7.7/campo] O DELETAR QUE FALTAVA — destrutivo como a irmã
  // remove_track (21→22): o gate t24 exige plano/passos; o worklog audita
  // os nomes de tudo que sai. O campo provou a falta na pele (contornos
  // de zero-width e clipe estacionado em x:1).
  'timeline_remove_clip',
]);

/** Tools com gate broad-mutation no executor — as únicas com ancoragem COND 2. */
export const GATED_TOOLS: ReadonlySet<string> = new Set([
  'timeline_remove_silences',
  'timeline_apply_speed_ramping',
  // [r17/t66·d3] o remove_fillers REAL ganhou o MESMO gate broad-mutation
  // (>20% do material cortado exige confirmação/plano — a régua da irmã).
  'timeline_remove_fillers',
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
    // [t82/P0] speed_multiplier é o nome canônico do schema — ignorá-lo
    // fazia a âncora do plano comparar 1.5 com 1.5 (divergência morta).
    return { speed: Number(params?.speed_multiplier ?? params?.speed ?? params?.speed_factor ?? 1.5) };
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
    return 'planning'; // done | rejected | abandoned → volta a planejar
  }

  /**
   * [t88] BATIMENTO — o executor chama a cada tool (leitura ou mutação):
   * o plano em execução só morre por ÓCIO, e ócio se mede em comando.
   */
  heartbeat(): void {
    if (!this.plan) return;
    if (this.plan.status === 'approved' || this.plan.status === 'executing') {
      this.plan.lastActivityMs = Date.now();
      this.persist();
    }
  }

  /**
   * [t88] O PLANO ÓRFÃO EXPIRA — o veneno do campo §3.
   *
   * "Plano em `executing` sem comando há N minutos (ou após
   *  `session_finish_and_render`) deveria virar `concluído`/`abandonado`
   *  sozinho — ou `plan_abort` deveria ser automático no fim do turno.
   *  Hoje ele envenena a sessão seguinte inteira."
   *
   * O gate morre; o TRABALHO fica (mesma régua do abort do t25 — o que
   * importa é o estado da timeline, não o rótulo do plano). A nota vai
   * para o worklog com a CAUSA (ocioso/render), nunca um silêncio.
   */
  expireIfOrphaned(opts?: { renderedThisTurn?: boolean; nowMs?: number; ttlMs?: number }): {
    expired: boolean;
    summary?: string;
  } {
    if (!this.plan) return { expired: false };
    const now = opts?.nowMs ?? Date.now();
    const ttl = opts?.ttlMs ?? PLAN_IDLE_TTL_MS;
    const hb = {
      status: this.plan.status,
      lastActivityMs: this.plan.lastActivityMs ?? this.plan.approvedAt ?? this.plan.createdAt,
      renderedThisTurn: opts?.renderedThisTurn === true,
    };
    if (!isPlanOrphaned(hb, now, ttl)) return { expired: false };
    const note = orphanNote(hb, now, ttl);
    const doneCount = this.plan.steps.filter((s) => s.state === 'done' || s.state === 'done_deviation').length;
    this.plan.status = 'abandoned';
    this.plan.abandonedReason = note;
    worklogManager.logDecision(
      'plan_abandoned',
      `${note} ${doneCount}/${this.plan.steps.length} passo(s) já executados PERMANECEM na timeline — o gate foi liberado para um plano novo.`,
    );
    worklogManager.updateRoughPlan(renderPlanMarkdown(this.plan));
    this.persist();
    this.notify();
    return {
      expired: true,
      summary:
        `Plano ABANDONADO automaticamente (${note}) ${doneCount}/${this.plan.steps.length} passo(s) já executados permanecem na timeline — ` +
        'a execução está liberada: proponha um plano novo se ainda houver trabalho.',
    };
  }

  /**
   * [t88] O RENDER FECHA O PLANO — a fronteira é o render entregue.
   * Depois do render, o plano cumpriu seu papel; continuar "executing"
   * envenena a sessão seguinte (o caso exato do campo §3).
   */
  abandonAfterRender(): { expired: boolean; summary?: string } {
    return this.expireIfOrphaned({ renderedThisTurn: true });
  }

  /**
   * [t88] PASSO JÁ SATISFEITO — o app MEDE o critério de pronto e fecha o
   * passo sozinho. O deadlock lógico do campo ("timeline = 5,00 s" só
   * fecha depois do passo 2, então o passo 1 só podia terminar fazendo o
   * passo 2) morre aqui: o que já está pronto é reconhecido como pronto.
   */
  closeAlreadySatisfiedSteps(facts: TimelineFacts): { closed: number; notes: string[] } {
    if (!this.plan || this.phase() !== 'executing') return { closed: 0, notes: [] };
    const notes: string[] = [];
    let closed = 0;
    for (const s of this.plan.steps) {
      if (s.state !== 'pending' && s.state !== 'running' && s.state !== 'failed') continue;
      const verdict = stepAlreadySatisfied(s.doneCriterion, facts);
      if (!verdict.satisfied) continue;
      s.state = 'done';
      s.stateNote = `critério já satisfeito (${verdict.label}: medido ${verdict.actual})`;
      s.updatedAt = Date.now();
      closed += 1;
      notes.push(`Passo ${s.n} (${s.tool}) já estava satisfeito — ${verdict.label}: medido ${verdict.actual} (o app fechou o passo, sem esperar pela tool).`);
    }
    if (closed > 0) {
      for (const n of notes) worklogManager.logDecision('plan_step_satisfied', n);
      const allDone = this.plan.steps.every((x) => x.state === 'done' || x.state === 'done_deviation' || x.state === 'skipped');
      if (allDone) {
        this.plan.status = 'done';
        worklogManager.logDecision('plan_complete', 'plano concluído — todos os passos foram medidos como satisfeitos');
      }
      worklogManager.updateRoughPlan(renderPlanMarkdown(this.plan));
      this.persist();
      this.notify();
    }
    return { closed, notes };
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
        }). Conclua os passos restantes — ou, se o passo está IRRECUPERÁVEL (ex.: word-sync que estoura o worker de 120 s), use plan_skip_step (pula o passo corrente com motivo) ou plan_abort (encerra o plano; o trabalho feito permanece) antes de propor outro.`,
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
        // [t82/P0] speed_multiplier é o nome canônico do schema — exigir
        // só `speed` rejeitava o plano de quem seguiu o schema.
        const hasSpeed = Number.isFinite(Number(raw.params.speed_multiplier ?? raw.params.speed ?? raw.params.speed_factor));
        const hasSegments = Array.isArray(raw.params.segments) && raw.params.segments.length > 0;
        if (tool === 'timeline_apply_speed_ramping' && !hasSegments && !hasSpeed) {
          problems.push(`passo ${i + 1}: speed ramping exige params.speed_multiplier (o valor exibido ao usuário no card; speed/speed_factor também são aceitos)`);
        }
        if (tool === 'timeline_apply_pacing_curve' && !hasSegments) {
          // [t90/P0] o alvo médio (target/preset) é a forma principal do
          // retime — segments é a curva explícita, não a única porta.
          const target = Number(raw.params.target_avg_shot_duration_sec);
          const validTarget =
            Number.isFinite(target) && target >= PACING_MIN_TARGET_SEC && target <= PACING_MAX_TARGET_SEC;
          const preset = String(raw.params.style_preset ?? '').trim();
          // [t90] hasOwnProperty: "toString"/"__proto__" não são presets (a
          // cadeia de protótipo enganaria o `in`).
          const validPreset =
            preset !== '' &&
            Object.prototype.hasOwnProperty.call(PACING_PRESETS, preset) &&
            (preset !== 'custom' || validTarget);
          if (!validTarget && !validPreset) {
            problems.push(
              `passo ${i + 1}: pacing curve exige params.target_avg_shot_duration_sec (${PACING_MIN_TARGET_SEC}–${PACING_MAX_TARGET_SEC}s) ou params.style_preset válido (${Object.keys(
                PACING_PRESETS,
              ).join(' · ')}; custom exige o alvo) — ou params.segments para a curva explícita`
            );
          }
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
      // [t88] o batimento começa agora — o plano só morre por ÓCIO real.
      lastActivityMs: Date.now(),
    };
    this.plan = plan;
    this.fatalFailure = null;

    worklogManager.updateRoughPlan(renderPlanMarkdown(plan));
    worklogManager.logDecision('plan_propose', `plano de ${steps.length} passos proposto para aprovação: ${request}`);
    this.persist();

    // [t33] FULL ACCESS: sem gate de pergunta — o plano auto-aprova com
    // badge honesto. Snapshot por passo e reversão CONTINUAM (invariante:
    // Full Access remove a PERGUNTA, nunca o DESFAZER).
    if (this.getAgentMode() === 'full_access') {
      this.plan.status = 'approved';
      this.plan.approvedAt = Date.now();
      this.plan.autoApprovedBy = 'full_access';
      worklogManager.logDecision(
        'plan_auto_approved',
        `plano de ${steps.length} passos AUTO-APROVADO (modo Full Access) — snapshot por passo e reversão seguem ativos`
      );
      worklogManager.updateRoughPlan(renderPlanMarkdown(this.plan));
      this.persist();
      this.notify();
      return {
        ok: true,
        plan,
        summary: `Plano de ${steps.length} passos AUTO-APROVADO (Full Access): execute os passos na ordem — o card mostra o andamento e cada passo carrega o próprio Desfazer. O usuário pode reverter o turno inteiro quando quiser.`,
      };
    }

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
    // [t33] PLAN_ONLY: read-only eterno — a aprovação recusa com honestidade
    // (o plano continua VISÍVEL; só a execução é que não abre).
    if (this.getAgentMode() === 'plan_only') {
      return {
        ok: false,
        summary:
          'Modo Plano: a execução está desativada — o agente só rascunha. Para executar, troque o modo (Supervisionado ou Full Access) no painel do agente e aprove de novo.',
      };
    }
    this.plan.status = 'approved';
    this.plan.approvedAt = Date.now();
    // [t88] o batimento ZERA na aprovação: o ócio do plano começa aqui.
    this.plan.lastActivityMs = Date.now();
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

  /**
   * [v1.7.7/campo] plan_abort — A CURA DO DEADLOCK DE CAMPO.
   *
   * O campo provou (skill v1.8, Short GTA 6, 03/11): transcrição word-sync
   * morre no worker de 120 s, o passo 1 nunca conclui, e TODA mutante fora
   * do passo corrente é recusada ("não é a ferramenta do passo corrente") —
   * o plano aprovado vira CADEADO SEM CHAVE. O botão de aborto da UI fica
   * invisível pós-aprovação; o dono fica sem caminho; a IA improvisa com
   * deviation_reason em tudo (o que funciona, mas não ensina ninguém).
   *
   * Aqui a chave volta: aborta o plano EM EXECUÇÃO com motivo no worklog.
   * Os passos JÁ EXECUTADOS ficam (o histórico é verdade; a reversão
   * continua sendo o ciclo t25) — o que morre é o GATE, não o trabalho.
   */
  abort(reason?: string): { ok: boolean; summary: string } {
    if (!this.plan || this.phase() !== 'executing') {
      return { ok: false, summary: `Nenhum plano em execução para abortar (fase atual: ${this.phase()}).` };
    }
    const r = (reason || '').trim();
    const doneCount = this.plan.steps.filter((s) => s.state === 'done' || s.state === 'done_deviation').length;
    const totalSteps = this.plan.steps.length;
    this.plan.status = 'rejected';
    this.plan.rejectedReason = `ABORTADO durante a execução: ${r || 'sem motivo informado'}`;
    worklogManager.logDecision(
      'plan_aborted',
      `${this.plan.rejectedReason} — ${doneCount}/${totalSteps} passo(s) já haviam executado e PERMANECEM (reversão pelo ciclo t25 se necessária)`,
    );
    worklogManager.updateRoughPlan(renderPlanMarkdown(this.plan));
    this.persist();
    this.notify();
    return {
      ok: true,
      summary:
        `Plano abortado (${r || 'sem motivo'}). ${doneCount} de ${totalSteps} passo(s) já executado(s) e PERMANECEM na timeline — ` +
        'a execução está liberada para propor um plano novo. Trabalho feito não foi desfeito (o ciclo de reversão segue disponível se precisar).',
    };
  }

  /**
   * [v1.7.7/campo] plan_skip_step — o passo que não passa, passa.
   *
   * O campo: o word-sync estoura o worker (120 s) e o passo fica 'failed'
   * retomável para sempre — a IA fica re-tentando o impossível enquanto o
   * resto do vídeo espera. Pular é o caminho honesto ("não vou fazer este
   * passo, eis por quê"): registrado no worklog, visível no card, e o
   * plano segue pelo próximo passo.
   */
  skipCurrentStep(reason?: string): { ok: boolean; summary: string; stepN?: number } {
    if (!this.plan || this.phase() !== 'executing') {
      return { ok: false, summary: `Nenhum plano em execução — nada a pular (fase atual: ${this.phase()}).` };
    }
    const cur = this.currentStep();
    if (!cur) {
      return {
        ok: false,
        summary: 'Não há passo corrente a pular — todos já concluídos/pulados (o plano fecha sozinho no próximo resultado de mutação).',
      };
    }
    const r = (reason || '').trim();
    const tool = cur.tool;
    cur.state = 'skipped';
    cur.stateNote = `pulado pela IA: ${r || 'sem motivo informado'}`;
    cur.updatedAt = Date.now();
    worklogManager.logDecision('plan_step_skipped', `passo ${cur.n} (${tool}) PULADO: ${r || 'sem motivo informado'}`);
    // mesma régua do fim natural (notifyMutationResult): todos resolvidos → done
    const allDone = this.plan.steps.every((s) => s.state === 'done' || s.state === 'done_deviation' || s.state === 'skipped');
    if (allDone) {
      this.plan.status = 'done';
      worklogManager.logDecision('plan_done', 'plano concluído (último passo pendente foi pulado)');
    }
    worklogManager.updateRoughPlan(renderPlanMarkdown(this.plan));
    this.persist();
    this.notify();
    const next = this.currentStep();
    return {
      ok: true,
      stepN: cur.n,
      summary:
        `Passo ${cur.n} (${tool}) pulado${r ? ` — "${r}"` : ''}. ` +
        (allDone
          ? 'Plano ENCERRADO: todos os passos resolvidos (feitos ou pulados).'
          : `Próximo passo corrente: ${next ? `${next.n} (${next.tool})` : '—'}.`),
    };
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

  /* ---------------- [t33] grelha de modos ---------------- */

  /** Modo corrente do master config (sempre relê — o seletor grava direto). */
  getAgentMode(): AgentMode {
    try {
      return subAgentRouter.getConfig().agentMode ?? 'supervised';
    } catch {
      return 'supervised'; // sem config (Node puro): supervised = comportamento t24
    }
  }

  /* ---------------- gate de ferramenta (o coração do read-only) ------ */

  /**
   * O executor chama isto NO TOPO de toda tool. Retorna um resultado de
   * bloqueio (com mensagem que ENSINA) ou null quando liberada.
   * EX 1: leitura/análise/diálogo/memória → SEMPRE livres (null).
   * [t65/d4] `sessionNames` = os nomes do estado ATUAL (clipes + mídia da
   * sessão, fornecidos pelo executor que TEM o ctx): a 1ª consulta de um
   * plano restaurado revalida os alvos contra o estado real — sem a lista
   * (prova em Node sem ctx) a revalidação NÃO roda (nunca rejeita às cegas).
   */
  checkToolGate(
    tool: string,
    params: Record<string, any>,
    sessionNames?: string[],
  ): { ok: boolean; summary: string } | null {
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

    // [t65/d4] PLANO-FANTASMA: a 1ª consulta de guard de um plano RESTAURADO
    // de sessão morta revalida os alvos AGORA (lazy — o estado da timeline
    // já existe neste momento, e o executor entrega os nomes REAIS do ctx).
    // UM veredito, nunca loop: nenhum alvo resolve → rejected com motivo (a
    // cobrança 3× morre); alguns → nota no worklog e segue; todos → limpa.
    if (
      this.plan?.restoredSession === true &&
      this.plan.status === 'executing' &&
      Array.isArray(sessionNames)
    ) {
      const verdict = revalidatePlanTargets(this.plan.steps, sessionNames);
      if (verdict.verdict === 'dead') {
        this.plan = {
          ...this.plan,
          status: 'rejected',
          rejectedReason: verdict.note,
          restoredSession: undefined,
        };
        this.persist();
        this.notify();
        return {
          ok: false,
          summary: `PLANO-FANTASMA MORTO: ${verdict.note}`,
        };
      }
      // alive/partial: o plano segue valendo (parcial com nota honesta)
      this.plan = { ...this.plan, restoredSession: undefined };
      this.persist();
      if (verdict.verdict === 'partial') {
        worklogManager.logDecision('plan_revalidated', verdict.note);
      }
    }

    // [t88] O PLANO ÓRFÃO EXPIRA ANTES DO GATE: um plano em execução
    // parado (sem comando há N min) não pode mais recusar mutação —
    // o veneno do campo §3 ("toda mutação recusada com 'não é a
    // ferramenta do passo corrente'"). O gate morre; o trabalho fica.
    const orphan = this.expireIfOrphaned();
    if (orphan.expired) {
      return {
        ok: false,
        summary: `${orphan.summary} A tool ${tool} NÃO executou — proponha um plano novo (plan_propose) para ela.`,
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

    // [t88] DESVIO = CAMINHO NORMAL (feedback §3, item 4). A tool fora do
    // passo corrente EXECUTA e fica REGISTRADA — a auditoria continua
    // intacta, o bloqueio sai de cena. O passo corrente NÃO quebra: ele
    // segue pendente (quando a tool é de um passo adiante, aquele passo
    // avança). Sem isso, "ferramenta vizinha que faz a mesma coisa" virava
    // 14 round-trips de burocracia por 2 animações.
    const decision = decideDeviation({
      tool,
      currentStepN: current?.n ?? null,
      currentTool: current?.tool,
      stepForToolN: stepForTool?.n ?? null,
      deviationReason: typeof params?.deviation_reason === 'string' ? params.deviation_reason : '',
    });
    return null; // liberada: o desvio é registrado em notifyMutationStart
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
        const approvedSpeed = Number(step.params?.speed_multiplier ?? step.params?.speed ?? step.params?.speed_factor);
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
      // [t88] DESVIO = CAMINHO NORMAL: a mesma decisão da lib (uma só
      // verdade — o gate e o registro não podem divergir entre si).
      const decision = decideDeviation({
        tool,
        currentStepN: current?.n ?? null,
        currentTool: current?.tool,
        stepForToolN: stepForTool?.n ?? null,
        deviationReason: String(params?.deviation_reason || ''),
      });
      const reason = decision.reason;
      deviation = { fromStepN: current?.n ?? null, reason };
      worklogManager.logDecision('DESVIO', decision.note);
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
    // [t88] BATIMENTO: um comando no plano = o plano respira. Sem isto, o
    // ócio nunca zera e o plano em execução morre mesmo durante o trabalho.
    this.plan.lastActivityMs = Date.now();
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

  /* ---------------- [t25] REVERTER TURNO / REVERTER PASSO (J6-J7) ----- */

  /**
   * [t25/J7] O executor anexa ao passo o snapshot que fotografou o momento
   * ANTES da mutação dele — o passo executado CARREGA seu "desfazer"
   * (requisito literal da spec J7: "cada passo executado carrega seu desfazer").
   */
  attachStepSnapshot(stepN: number | null, snapId: string): void {
    if (stepN === null || !this.plan) return;
    const step = this.plan.steps.find((s) => s.n === stepN);
    if (!step) return;
    step.snapshotId = snapId;
    this.persist(); // dado interno — sem notify (a UI não renderiza snapshotId)
  }

  /**
   * [t25/J7] Valida o revert do passo (SEM executar nada): só passo
   * EXECUTADO com snapshot anexado tem desfazer; devolve a cascata para o
   * aviso honesto ("o que veio depois também volta").
   */
  getStepSnapshot(stepN: number): { ok: boolean; summary: string; snapshotId?: string; cascade?: number[] } {
    if (!this.plan) return { ok: false, summary: 'Não há plano ativo — nada a reverter.' };
    const step = this.plan.steps.find((s) => s.n === stepN);
    if (!step) return { ok: false, summary: `Passo ${stepN} não existe neste plano.` };
    if (step.state !== 'done' && step.state !== 'done_deviation') {
      return {
        ok: false,
        summary: `Passo ${stepN} não pode ser revertido — só passo EXECUTADO tem desfazer (estado atual: ${step.state}). Nada foi alterado.`,
      };
    }
    if (!step.snapshotId) {
      return {
        ok: false,
        summary: `Passo ${stepN} executou sem snapshot anexado (sessão antiga?) — não há ponto de retorno confiável. Nada foi alterado.`,
      };
    }
    const cascade = this.plan.steps
      .filter((s) => s.n >= stepN && (s.state === 'done' || s.state === 'done_deviation'))
      .map((s) => s.n);
    return {
      ok: true,
      snapshotId: step.snapshotId,
      cascade,
      summary: `Snapshot pré-passo ${stepN} disponível — voltam junto: passos ${cascade.join(', ')}.`,
    };
  }

  /**
   * [t25/J7] Confirma o revert do passo: marca N..fim dos EXECUTADOS como
   * 'reverted' (d2 — o snapshot é de um MOMENTO; restaurar desfez tudo que
   * veio depois) e narra no worklog. O plano NÃO reabre execução: um pedido
   * novo re-propõe pelo caminho J3 já provado.
   */
  markStepsRevertedFrom(stepN: number, motivo?: string): { ok: boolean; summary: string; count: number } {
    if (!this.plan) return { ok: false, summary: 'Não há plano ativo.', count: 0 };
    const targets = this.plan.steps.filter(
      (s) => s.n >= stepN && (s.state === 'done' || s.state === 'done_deviation')
    );
    if (targets.length === 0) {
      return { ok: false, summary: `Nenhum passo executado a partir do ${stepN} — nada marcado.`, count: 0 };
    }
    const now = Date.now();
    for (const s of targets) {
      s.state = 'reverted';
      s.revertedAt = now;
      s.updatedAt = now;
      if (s.stateNote?.startsWith('desvio:')) s.stateNote = undefined;
    }
    const m = (motivo || '').trim();
    worklogManager.logDecision(
      'plan_step_reverted',
      `passo ${stepN} revertido pelo usuário${m ? ` — ${m}` : ''}; voltaram junto: passos ${targets
        .map((s) => s.n)
        .join(', ')} (o snapshot é de um momento — restaurar desfez o que veio depois)`
    );
    worklogManager.updateRoughPlan(renderPlanMarkdown(this.plan));
    this.persist();
    this.notify();
    return {
      ok: true,
      count: targets.length,
      summary: `Passo ${stepN} revertido — ${targets.length} passo(s) voltaram junto.`,
    };
  }

  /**
   * [t25/J6] Turno revertido: marca como revertidos os passos EXECUTADOS
   * DURANTE aquele turno (updatedAt >= início dele) — sem isso o PlanCard
   * diria "done" com a timeline desfeita (mentira por omissão). Passos de
   * turnos ANTERIORES ficam done (os efeitos deles estão no snapshot
   * pré-turno que acabou de ser restaurado).
   */
  markStepsRevertedSince(sinceMs: number, motivo: string): number {
    if (!this.plan) return 0;
    const targets = this.plan.steps.filter(
      (s) =>
        (s.state === 'done' || s.state === 'done_deviation') &&
        (s.updatedAt ?? 0) >= sinceMs - 1
    );
    const now = Date.now();
    for (const s of targets) {
      s.state = 'reverted';
      s.revertedAt = now;
      s.updatedAt = now;
      if (s.stateNote?.startsWith('desvio:')) s.stateNote = undefined;
    }
    if (targets.length > 0) {
      worklogManager.logDecision(
        'plan_turn_reverted',
        `${motivo}; efeitos desfeitos dos passos ${targets.map((s) => s.n).join(', ')}`
      );
      worklogManager.updateRoughPlan(renderPlanMarkdown(this.plan));
      this.persist();
      this.notify();
    }
    return targets.length;
  }

  /**
   * [t25/J6] REVERTER O TURNO INTEIRO — validação → restauro → marcação →
   * narração, nesta ordem: snapshot ausente/corrompido = erro honesto SEM
   * restauração vazia (EX 3). `restore` é o ctx.setClips (o mesmo caminho
   * do rollbackSnapshot — restauração determinística, lista completa).
   */
  revertTurn(
    snapshotId: string,
    turnStartedAt: number,
    restore: (clips: unknown[]) => void
  ): { ok: boolean; summary: string; chip?: string } {
    const data = worklogManager.getSnapshotData(snapshotId);
    if (!data || !Array.isArray(data)) {
      return {
        ok: false,
        summary: `Snapshot do turno (${snapshotId}) não encontrado ou corrompido — NADA foi restaurado, a timeline segue como está.`,
      };
    }
    restore(data);
    const undone = this.markStepsRevertedSince(
      turnStartedAt,
      `turno revertido pelo usuário (restaurado ao snapshot pré-turno ${snapshotId})`
    );
    worklogManager.logDecision(
      'turno_revertido',
      `timeline restaurada ao estado PRÉ-TURNO (snapshot ${snapshotId}, ${data.length} clipes)${
        undone > 0 ? `; efeitos desfeitos de ${undone} passo(s) do plano` : ''
      } — a reversão também é real e narrada (J6)`
    );
    return {
      ok: true,
      summary: `Timeline restaurada (${data.length} clipes) ao estado de antes do turno.`,
      chip: `Turno revertido — timeline no estado de antes do pedido (${data.length} clipes)`,
    };
  }

  /**
   * [t25/J7] REVERTER SÓ ESTE PASSO — o cenário que transforma "confio" em
   * "brinco" (spec J7): restaura o momento pré-passo preservando os
   * anteriores, com a cascata anunciada no card e narrada no worklog.
   * Falha honesta idem revertTurn (EX 3).
   */
  revertStepByUser(
    stepN: number,
    restore: (clips: unknown[]) => void,
    motivo?: string
  ): { ok: boolean; summary: string; chip?: string } {
    const check = this.getStepSnapshot(stepN);
    if (check.ok !== true || !check.snapshotId) {
      return { ok: false, summary: check.summary };
    }
    const data = worklogManager.getSnapshotData(check.snapshotId);
    if (!data || !Array.isArray(data)) {
      return {
        ok: false,
        summary: `Snapshot do passo ${stepN} (${check.snapshotId}) não encontrado ou corrompido — NADA foi restaurado, a timeline segue como está.`,
      };
    }
    restore(data);
    const mark = this.markStepsRevertedFrom(stepN, motivo);
    if (mark.ok !== true) {
      return { ok: false, summary: mark.summary };
    }
    return {
      ok: true,
      summary: mark.summary,
      chip: `Passo ${stepN} revertido — ${mark.count} passo(s) voltaram junto (o snapshot é de um momento: o que veio depois também voltou)`,
    };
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
        // [t65/d4] PLANO-FANTASMA: plano em EXECUÇÃO reidratado de uma sessão
        // morta ganha a marca — a 1ª consulta de guard revalida os alvos
        // (spec §5). Sem isto o guard cobra deviation_reason contra alvos
        // que nem existem mais (o caso de campo: 3× seguidas).
        if (this.plan.status === 'executing' || this.plan.status === 'approved') {
          this.plan = { ...this.plan, restoredSession: true };
        }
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
  else if (plan.status === 'abandoned') estado = `abandonado — ${plan.abandonedReason || 'sem motivo'}`;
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
    else if (s.state === 'reverted') lines.push(`   ↩ revertido pelo usuário ${hhmm(s.revertedAt)} — desfeito junto com o que veio depois`);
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
