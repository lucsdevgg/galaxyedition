// GalaxyCut — [r16/§B] PIPELINE DEFS v1: o "cérebro de direção" declarativo.
//
// Camada 4 do MAPA CINEMA ("pipeline defs no planner" — MAPA DE ENCAIXE: "o que
// falta é o ENCADEAMENTO declarativo por artefatos com checkpoints por estágio").
// Estágios encadeados POR ARTEFATOS (não por tools), cada um declarando a skill-
// diretora, as tools REAIS do registry, checkpoint e o fluxo. O ESQUEMA é NOSSO
// (estudado o padrão do clip-factory do OpenMontage — AGPL: esquema sim, código
// zero; o parser é TS da casa).
//
// Lib PURA: zero imports — molde harnessTimelineStore/ctcAlign. A máquina t24
// (planMode.ts) segue INTOCADA: o pipeline É o plano ESTENDIDO (d7) —
// pipelineToPlanSteps() deixa os estágios prontos pro plan_propose (o checkpoint
// do estágio 1; approve/reject/edit existentes governam TODOS os checkpoints).
//
// Retomada de falha POR ARTEFATO (a lição t62 "o que tem âncora tem volta" virando
// produto): resumePoint() acha o 1º estágio cujos consumes NÃO estão pousados —
// falha no estágio 4 = retoma do artefato do 3, sem re-editar o feito.
//
// Orçamento TEMPORAL (d8): max_wall_time_s no pipeline, teto por estágio derivado
// por divisão uniforme (150s de turno do t61 → 1500s pro pipeline de 5 estágios =
// 300s por estágio, declarado na derivação) + max_revisions_per_stage +
// max_send_backs. USD fica FORA até haver billing (d8).

/** Esquema v1 — estágio por artefatos. */
export interface PipelineStage {
  id: string;
  /** O ARTEFATO é o contrato — o que este estágio pousa (ex.: 'script.md'). */
  produces: string[];
  /** Artefatos que este estágio consome (saídas de estágios anteriores — v1 LINEAR, d4). */
  consumes: string[];
  /** skill-diretora (das oficiais — validável contra workflowSkills). */
  skill?: string;
  /** tools DECLARADAS com nomes reais (validável contra o registry). */
  tools: string[];
  /** 'harness-export' = o fluxo de export do harness (NÃO é tool: ExportHub dispara o motor). */
  flow?: string;
  checkpoint?: { required: boolean; human_approval?: boolean };
}

export interface PipelineBudget {
  max_wall_time_s: number;
  max_revisions_per_stage: number;
  max_send_backs?: number;
}

export interface PipelineDef {
  version: number;
  name: string;
  goal?: string;
  budget: PipelineBudget;
  stages: PipelineStage[];
}

/** Um passo de plano pronto pro plan_propose (d7 — a máquina t24 intocada). */
export interface PlanStepDraft {
  action: string;
  tool: string;
  done_criterion: string;
  stage: string;
  checkpoint_required: boolean;
}

// ------------------------------------------------------------------ parser
// MINI-YAML estrito pro NOSSO esquema (2 espaços, '-' de lista, {..} e [..]
// inline). Não é um parser YAML geral — é o leitor do FORMATO NOSSO, com erros
// que ensinam (linha + o que esperava). Determinístico: mesmo texto, mesma árvore.

interface Line { n: number; indent: number; text: string }

function parseInlineValue(raw: string, ctx: string): unknown {
  const s = raw.trim();
  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
  }
  if (s.startsWith('{') && s.endsWith('}')) {
    const inner = s.slice(1, -1).trim();
    const out: Record<string, unknown> = {};
    if (!inner) return out;
    for (const pair of inner.split(',')) {
      const i = pair.indexOf(':');
      if (i < 0) throw new Error(`${ctx}: par "${pair.trim()}" sem ':' (formato {chave: valor, …})`);
      const k = pair.slice(0, i).trim();
      const v = pair.slice(i + 1).trim().replace(/^["']|["']$/g, '');
      out[k] = v === 'true' ? true : v === 'false' ? false : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
    }
    return out;
  }
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s.replace(/^["']|["']$/g, '');
}

export function parsePipelineYaml(yaml: string): PipelineDef {
  const lines: Line[] = yaml
    .split('\n')
    .map((text, i) => ({ n: i + 1, indent: text.length - text.trimStart().length, text: text.trim() }))
    .filter((l) => l.text && !l.text.startsWith('#'));
  if (!lines.length) throw new Error('pipeline vazio — nada além de comentários');

  const top: Record<string, unknown> = {};
  const stagesRaw: Record<string, unknown>[] = [];
  let curStage: Record<string, unknown> | null = null;
  let inStages = false;

  for (const l of lines) {
    if (l.text === 'stages:') { inStages = true; curStage = null; continue; }
    if (inStages) {
      if (l.text.startsWith('- ')) {
        curStage = {};
        stagesRaw.push(curStage);
        const rest = l.text.slice(2);
        const i = rest.indexOf(':');
        if (i > 0) curStage[rest.slice(0, i).trim()] = parseInlineValue(rest.slice(i + 1), `linha ${l.n}`);
        continue;
      }
      if (!curStage) throw new Error(`linha ${l.n}: esperava '- id: …' dentro de stages`);
      const i = l.text.indexOf(':');
      if (i < 0) throw new Error(`linha ${l.n}: "${l.text}" sem ':' (chave: valor)`);
      curStage[l.text.slice(0, i).trim()] = parseInlineValue(l.text.slice(i + 1), `linha ${l.n}`);
      continue;
    }
    const i = l.text.indexOf(':');
    if (i < 0) throw new Error(`linha ${l.n}: "${l.text}" sem ':' (chave: valor)`);
    top[l.text.slice(0, i).trim()] = parseInlineValue(l.text.slice(i + 1), `linha ${l.n}`);
  }

  const budget = (top.budget ?? {}) as Record<string, unknown>;
  const def: PipelineDef = {
    version: Number(top.version ?? 0),
    name: String(top.name ?? ''),
    goal: top.goal ? String(top.goal) : undefined,
    budget: {
      max_wall_time_s: Number(budget.max_wall_time_s ?? 0),
      max_revisions_per_stage: Number(budget.max_revisions_per_stage ?? 0),
      ...(budget.max_send_backs != null ? { max_send_backs: Number(budget.max_send_backs) } : {}),
    },
    stages: stagesRaw.map((s, i) => {
      const cp = (s.checkpoint ?? {}) as Record<string, unknown>;
      return {
        id: String(s.id ?? `stage_${i + 1}`),
        produces: Array.isArray(s.produces) ? (s.produces as string[]) : s.produces != null ? [String(s.produces)] : [],
        consumes: Array.isArray(s.consumes) ? (s.consumes as string[]) : s.consumes != null ? [String(s.consumes)] : [],
        ...(s.skill ? { skill: String(s.skill) } : {}),
        tools: Array.isArray(s.tools) ? (s.tools as string[]) : [],
        ...(s.flow ? { flow: String(s.flow) } : {}),
        ...(s.checkpoint ? { checkpoint: { required: cp.required === true, ...(cp.human_approval != null ? { human_approval: cp.human_approval === true } : {}) } } : {}),
      };
    }),
  };
  return def;
}

// ------------------------------------------------------------- validação
export interface PipelineValidation {
  ok: boolean;
  errors: string[];
}

/** Valida o pipeline: forma, cadeia LINEAR por artefatos (d4), tools/skills REAIS. */
export function validatePipeline(
  def: PipelineDef,
  knownTools: string[],
  knownSkills: string[]
): PipelineValidation {
  const errors: string[] = [];
  const add = (m: string) => errors.push(m);
  if (def.version !== 1) add(`version ${def.version} inválida — a casa fala esquema v1`);
  if (!def.name) add('sem name — todo pipeline tem nome');
  if (!(def.budget.max_wall_time_s > 0)) add('budget.max_wall_time_s precisa ser > 0 (d8: teto temporal SEM USD)');
  if (!(def.budget.max_revisions_per_stage > 0)) add('budget.max_revisions_per_stage precisa ser > 0');
  if (!def.stages.length) add('pipeline sem estágios');

  const ids = new Set<string>();
  const pousados = new Set<string>();
  for (const st of def.stages) {
    if (!st.id) add('estágio sem id');
    if (ids.has(st.id)) add(`estágio "${st.id}" duplicado`);
    ids.add(st.id);
    if (!st.produces.length) add(`estágio "${st.id}" sem produces — o ARTEFATO é o contrato`);
    // v1 LINEAR (d4): consome só o que o estágio ANTERIOR pousou
    for (const art of st.consumes) {
      if (!pousados.has(art)) add(`estágio "${st.id}" consome "${art}" que NENHUM estágio anterior produz (v1 é linear, d4)`);
    }
    for (const t of st.tools) {
      if (!knownTools.includes(t)) add(`estágio "${st.id}": tool "${t}" não existe no registry (nomes REAIS)`);
    }
    if (st.skill && !knownSkills.includes(st.skill)) add(`estágio "${st.id}": skill "${st.skill}" não é oficial`);
    if (st.flow && st.flow !== 'harness-export') add(`estágio "${st.id}": flow "${st.flow}" desconhecido (v1: harness-export — export é fluxo, NÃO tool)`);
    for (const art of st.produces) pousados.add(art);
  }
  return { ok: errors.length === 0, errors };
}

// -------------------------------------------------------------- retomada
export interface ResumePoint {
  stageId: string | null;
  /** artifacts que faltam pra aquele estágio rodar (vazio = pipeline COMPLETO). */
  missing: string[];
}

/**
 * Retomada de falha POR ARTEFATO: dado o conjunto de artefatos já POUSADOS
 * (âncoras — a lição t62 virando produto), devolve o 1º estágio que não pode
 * rodar ainda. Pipeline completo → {stageId: null, missing: []}.
 */
export function resumePoint(def: PipelineDef, artifacts: string[]): ResumePoint {
  const have = new Set(artifacts);
  for (const st of def.stages) {
    const missing = st.consumes.filter((a) => !have.has(a));
    if (missing.length) return { stageId: st.id, missing };
    const done = st.produces.every((a) => have.has(a));
    if (!done) return { stageId: st.id, missing: [] };
  }
  return { stageId: null, missing: [] };
}

// ------------------------------------------------------------- orçamento
/** Teto TEMPORAL por estágio (d8): derivação declarada — o wall-time do pipeline
 *  dividido uniformemente entre estágios (o 150s de turno do t61 generalize: o
 *  trilho de 5 estágios herda 1500s = 300s/estágio). Estágio pode sobrescrever. */
export function stageBudget(def: PipelineDef, stageId: string): { wall_time_s: number; max_revisions: number; max_send_backs?: number } {
  const st = def.stages.find((s) => s.id === stageId);
  if (!st) throw new Error(`estágio "${stageId}" não existe no pipeline "${def.name}"`);
  return {
    wall_time_s: def.budget.max_wall_time_s / Math.max(1, def.stages.length),
    max_revisions: def.budget.max_revisions_per_stage,
    ...(def.budget.max_send_backs != null ? { max_send_backs: def.budget.max_send_backs } : {}),
  };
}

// ------------------------------------------------- o trilho → plan_propose
/** d7: plan_propose é o checkpoint ÚNICO — os estágios viram passos de plano com
 *  done_criterion = o ARTEFATO pousado (a máquina t24 segue intocada; o approve/
 *  reject/edit dela governa os checkpoints). Só o 1º estágio vai no plan_propose
 *  do começo (o resto pousa conforme os artefatos caem — retomada por artefato). */
export function pipelineToPlanSteps(def: PipelineDef, stageId?: string): PlanStepDraft[] {
  const from = stageId ? def.stages.filter((s) => s.id === stageId) : def.stages.slice(0, 1);
  return from.map((st) => ({
    action: `${st.id}: produzir ${st.produces.join(', ')}${st.skill ? ` (skill-diretor: ${st.skill})` : ''}`,
    tool: st.flow === 'harness-export' ? 'timeline_audit_visual' : st.tools[0] ?? 'plan_propose',
    done_criterion: `artefato pousado: ${st.produces.join(' + ')}`,
    stage: st.id,
    checkpoint_required: st.checkpoint?.required !== false,
  }));
}

// ------------------------------------------- o trilho EMBUTIDO (v1, r16)
/** O pipeline da casa — os 5 estágios da spec §B.1, tools com NOMES REAIS do
 *  registry (conferidos no verify), export como FLUXO (não tool, d7 molde t29).
 *  A skill de roteiro carrega este YAML como TRILHO DECLARADO (insumo do
 *  plan_propose; os checkpoints são da máquina t24 — zero máquina nova). */
export const BUILT_IN_SHORT_PIPELINE_YAML = `# galaxycut pipeline v1 — o TRILHO DA CASA (r16/§B; esquema NOSSO, molde estudado do padrão OM — AGPL: esquema sim, código zero)
version: 1
name: short-de-reels-30s
goal: "Short de 30s com hook de 1s e pacing 1-3s (specs de mercado como DADOS — régua da skill)"
budget: { max_wall_time_s: 1500, max_revisions_per_stage: 3 }
stages:
  - id: script
    produces: script.md
    skill: roteiro-pergunta-climax
    tools: [plan_propose]
    checkpoint: { required: true, human_approval: true }
  - id: scene_plan
    consumes: [script.md]
    produces: scene_plan.json
    tools: [plan_propose, timeline_audit_visual]
    checkpoint: { required: true }
  - id: assets
    consumes: [scene_plan.json]
    produces: [broll/, voiceover.wav]
    skill: audio-ducking-mix
    tools: [media_search_stock_assets, audio_insert_sfx, audio_separate_stems]
  - id: edit
    consumes: [scene_plan.json, broll/]
    produces: timeline.json
    skill: auto-cut-cinema
    tools: [timeline_remove_silences, subtitle_apply_preset, timeline_audit_visual]
  - id: compose
    produces: export.mp4
    flow: harness-export
    checkpoint: { required: true }
`;

/** Parseado na carga (a forma do YAML embutido é garantida pelo verify).
 *  NOTA d6: a skill Dynamic Shorts do dono é ARTEFATO IMPORTADO dele — SOBERANA
 *  e intocada; por isso o trilho não a declara como skill-diretora de estágio
 *  (ela conversa por referência na régua, como o veredito da camada 1 decretou). */
export function builtInShortPipeline(): PipelineDef {
  return parsePipelineYaml(BUILT_IN_SHORT_PIPELINE_YAML);
}
