#!/usr/bin/env node
/**
 * GalaxyCut AI — [r16/§B] PIPELINE DEFS v1 (camada 4): prova re-executável.
 *
 * O desenho (spec docs/spec-r16-ouvido-cinema.md §B, veredito d4 SIM linear · d7
 * plan_propose checkpoint único · d8 teto temporal sem USD): estágios encadeados
 * POR ARTEFATOS com checkpoint e retomada de falha por artefato (a lição t62
 * "o que tem âncora tem volta" virando produto), YAML NOSSO (esquema estudado do
 * padrão OM — AGPL: esquema sim, código zero), orçamento temporal derivado do
 * teto de turno 150s t61. A máquina t24 INTOCADA (d7): o pipeline É o plano
 * estendido — pipelineToPlanSteps deixa os estágios prontos pro plan_propose.
 *
 *     node scripts/verify-r16b-pipeline.mjs
 *
 * CENÁRIOS:
 *   A — COMPILA: pipelineDefs (lib PURA) + o CONSUMIDOR workflowSkills (o
 *        trilho viaja DENTRO da skill — zero código morto).
 *   B — PARSER: o YAML embutido vira árvore EXATA (5 estágios, artefatos,
 *        tools, flow, checkpoints, budget) · determinístico · erros ensinam
 *        (linha + esperado).
 *   C — VALIDAÇÃO contra NOMES REAIS: registry (tools) + WORKFLOW_SKILLS
 *        (skill-diretoras) · negativos ensinam: tool inexistente, skill
 *        desconhecida, consume órfão (v1 LINEAR, d4), id duplicado, produces
 *        vazio, version errada, flow desconhecido.
 *   D — RETOMADA POR ARTEFATO: nada pousado → estágio 1 · script.md pousado →
 *        scene_plan · âncora faltando aponta o missing · TUDO pousado →
 *        pipeline COMPLETO (stageId null) — a âncora da t62 virando produto.
 *   E — ORÇAMENTO TEMPORAL (d8): 1500s/5 estágios = 300s por estágio (a
 *        derivação DOCUMENTADA do teto de turno 150s t61) · estágio
 *        desconhecido recusa honesta.
 *   F — PLAN STEPS (d7): o trilho vira passo de plan_propose com done_criterion
 *        = o ARTEFATO · o fluxo harness-export NÃO é tool (o ExportHub dispara o
 *        motor — molde t29) · só o 1º estágio vai no plano do começo (o resto
 *        pousa por artefato).
 *   G — TERRITÓRIO: a máquina t24 (planMode.ts) segue SEM pipelineDefs (a
 *        máquina atual intocada — as agulhas do verify-plan-mode já provam as
 *        fases; aqui a fronteira declarada).
 */

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const failures = [];
function assert(cond, label) {
  if (cond) { pass++; console.log(`  ok — ${label}`); }
  else { fail++; failures.push(label); console.log(`  FALHOU — ${label}`); }
}
function hr(title) {
  const line = '='.repeat(88);
  console.log(`\n${line}\n${title}\n${line}`);
}
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

const tmp = fs.mkdtempSync(path.join(repoRoot, '.r16verify-'));
function findCompiled(dir, name) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = findCompiled(p, name); if (r) return r; }
    else if (e.name === name) return p;
  }
  return null;
}
const tscArgs = (out) => [
  '--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom',
  '--esModuleInterop', '--skipLibCheck', '--outDir', out,
];

try {
  /* ---------------- A: compila lib + consumidor ---------------- */
  hr('A — COMPILA: pipelineDefs (lib PURA) + workflowSkills (o consumidor vivo)');
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  execFileSync(tscLocal, [...tscArgs(path.join(tmp, 'pd')), path.join('src', 'lib', 'agent', 'pipelineDefs.ts')], { cwd: repoRoot, stdio: 'pipe' });
  const PD = require(findCompiled(path.join(tmp, 'pd'), 'pipelineDefs.js'));
  assert(!!PD.parsePipelineYaml && !!PD.validatePipeline && !!PD.resumePoint && !!PD.stageBudget && !!PD.pipelineToPlanSteps && !!PD.BUILT_IN_SHORT_PIPELINE_YAML && !!PD.builtInShortPipeline, 'A: pipelineDefs require() vivo — parser, validação, retomada, orçamento, plan steps, YAML embutido');
  const pdSrc = read(path.join('src', 'lib', 'agent', 'pipelineDefs.ts'));
  assert(!/^import /m.test(pdSrc), 'A: lib PURA de verdade — zero imports no topo (molde harnessTimelineStore/ctcAlign)');

  execFileSync(tscLocal, [...tscArgs(path.join(tmp, 'sk')), path.join('src', 'lib', 'agent', 'skills', 'workflowSkills.ts')], { cwd: repoRoot, stdio: 'pipe' });
  const SK = require(findCompiled(path.join(tmp, 'sk'), 'workflowSkills.js'));
  const railSkill = SK.WORKFLOW_SKILLS.find((s) => s.id === 'short-pipeline-30s');
  assert(!!railSkill, 'A: o consumidor existe — skill short-pipeline-30s (o trilho viaja na skill, zero código morto)');

  /* ---------------- B: parser ---------------- */
  hr('B — PARSER: o YAML embutido vira árvore exata; determinístico; erros ensinam');
  const def = PD.builtInShortPipeline();
  assert(def.version === 1 && def.name === 'short-de-reels-30s', 'B: version 1 + name do trilho da casa');
  assert(def.budget.max_wall_time_s === 1500 && def.budget.max_revisions_per_stage === 3, 'B: orçamento temporal (1500s de parede, 3 revisões/estágio — d8, sem USD)');
  assert(def.stages.length === 5, 'B: 5 estágios (script · scene_plan · assets · edit · compose)');
  const st1 = def.stages[0];
  assert(st1.produces[0] === 'script.md' && st1.skill === 'roteiro-pergunta-climax' && st1.tools[0] === 'plan_propose' && st1.checkpoint?.required === true && st1.checkpoint?.human_approval === true, 'B: estágio script — artefato + skill-diretora + tool REAL + checkpoint humano');
  const stAssets = def.stages[2];
  assert(stAssets.produces.join(',') === 'broll/,voiceover.wav' && stAssets.consumes[0] === 'scene_plan.json', 'B: produces/consumes como LISTAS (assets pousa 2 artefatos, consome scene_plan)');
  const stCompose = def.stages[4];
  assert(stCompose.flow === 'harness-export' && stCompose.tools.length === 0, 'B: compose é FLUXO harness-export, ZERO tool (o ExportHub dispara o motor — d7/molde t29)');
  const def2 = PD.builtInShortPipeline();
  assert(JSON.stringify(def) === JSON.stringify(def2), 'B: determinístico (2 parses = mesma árvore byte a byte)');
  let threw = '';
  try { PD.parsePipelineYaml('version: 1\nname: x\nsem dois pontos'); } catch (e) { threw = String(e.message); }
  assert(threw.includes('linha 3') && threw.includes(':'), 'B: erro do parser ENSINA (linha + o problema)');

  /* ---------------- C: validação contra NOMES REAIS ---------------- */
  hr('C — VALIDAÇÃO: tools do registry REAL + skills oficiais; negativos ensinam');
  execFileSync(tscLocal, [...tscArgs(path.join(tmp, 'reg')), path.join('src', 'lib', 'agent', 'toolsRegistry.ts')], { cwd: repoRoot, stdio: 'pipe' });
  const REG = require(findCompiled(path.join(tmp, 'reg'), 'toolsRegistry.js'));
  const toolNames = REG.GALAXYCUT_AI_TOOLS.map((t) => t.name);
  const skillIds = SK.WORKFLOW_SKILLS.map((s) => s.id);
  const v = PD.validatePipeline(def, toolNames, skillIds);
  assert(v.ok, `C: o trilho EMBUTIDO valida contra os NOMES REAIS do registry (${toolNames.length} tools) e das skills oficiais (${skillIds.length}) — zero ${v.ok ? '' : JSON.stringify(v.errors)}`);

  const clone = JSON.parse(JSON.stringify(def));
  clone.stages[3].tools.push('tool_que_nao_existe');
  const v1 = PD.validatePipeline(clone, toolNames, skillIds);
  assert(!v1.ok && v1.errors.some((e) => e.includes('não existe no registry')), 'C: tool inventada → erro aponta o registry (nomes REAIS)');

  const clone2 = JSON.parse(JSON.stringify(def));
  clone2.stages[0].skill = 'skill-fantasma';
  const v2 = PD.validatePipeline(clone2, toolNames, skillIds);
  assert(!v2.ok && v2.errors.some((e) => e.includes('não é oficial')), 'C: skill-diretora desconhecida → erro (só skill oficial dirige estágio)');

  const clone3 = JSON.parse(JSON.stringify(def));
  clone3.stages[1].consumes = ['artefato_que_ninguem_produziu.json'];
  const v3 = PD.validatePipeline(clone3, toolNames, skillIds);
  assert(!v3.ok && v3.errors.some((e) => e.includes('v1 é linear, d4')), 'C: consume órfão → erro cita a LINEARIDADE do v1 (d4)');

  const clone4 = JSON.parse(JSON.stringify(def));
  clone4.stages.push({ ...clone4.stages[0] });
  const v4 = PD.validatePipeline(clone4, toolNames, skillIds);
  assert(!v4.ok && v4.errors.some((e) => e.includes('duplicado')), 'C: id de estágio duplicado → erro');

  const clone5 = JSON.parse(JSON.stringify(def));
  clone5.stages[0].produces = [];
  const v5 = PD.validatePipeline(clone5, toolNames, skillIds);
  assert(!v5.ok && v5.errors.some((e) => e.includes('o ARTEFATO é o contrato')), 'C: estágio sem produces → erro (o artefato é o contrato)');

  const clone6 = JSON.parse(JSON.stringify(def));
  clone6.version = 2;
  const v6 = PD.validatePipeline(clone6, toolNames, skillIds);
  assert(!v6.ok && v6.errors.some((e) => e.includes('v1')), 'C: version 2 → recusa honesta (a casa fala esquema v1)');

  const clone7 = JSON.parse(JSON.stringify(def));
  clone7.stages[0].flow = 'youtube-upload';
  const v7 = PD.validatePipeline(clone7, toolNames, skillIds);
  assert(!v7.ok && v7.errors.some((e) => e.includes('desconhecido') || e.includes('fase longa')), 'C: flow desconhecido → erro (v1: harness-export; upload pro YouTube é fase longa por decreto do dono — §B.2)');

  /* ---------------- D: retomada por artefato ---------------- */
  hr('D — RETOMADA POR ARTEFATO: a lição t62 (âncora) virando produto');
  assert(PD.resumePoint(def, []).stageId === 'script', 'D: nada pousado → retoma no estágio 1 (script)');
  assert(PD.resumePoint(def, ['script.md']).stageId === 'scene_plan', 'D: script.md pousado → o próximo é scene_plan (não refaz o feito)');
  const rAssets = PD.resumePoint(def, ['script.md', 'scene_plan.json']);
  assert(rAssets.stageId === 'assets' && rAssets.missing.length === 0, 'D: scene_plan pousado → assets roda (produces ainda não pousado = é ELE o próximo)');
  const rMiss = PD.resumePoint(def, ['script.md']);
  assert(rMiss.stageId === 'scene_plan' && rMiss.missing.includes('script.md') === false, 'D: consumido presente não aparece no missing');
  const rEdit = PD.resumePoint(def, ['script.md', 'scene_plan.json', 'broll/', 'voiceover.wav']);
  assert(rEdit.stageId === 'edit', 'D: assets pousados → edit (retoma do artefato do 3, sem re-editar o feito)');
  const rCompose = PD.resumePoint(def, ['script.md', 'scene_plan.json', 'broll/', 'voiceover.wav', 'timeline.json']);
  assert(rCompose.stageId === 'compose', 'D: timeline pousada → compose');
  const rDone = PD.resumePoint(def, ['script.md', 'scene_plan.json', 'broll/', 'voiceover.wav', 'timeline.json', 'export.mp4']);
  assert(rDone.stageId === null && rDone.missing.length === 0, 'D: TUDO pousado → pipeline COMPLETO (stageId null — nada a re-fazer)');

  /* ---------------- E: orçamento ---------------- */
  hr('E — ORÇAMENTO TEMPORAL (d8): a derivação documentada do teto de turno');
  const sb = PD.stageBudget(def, 'script');
  assert(sb.wall_time_s === 300 && sb.max_revisions === 3, 'E: 1500s / 5 estágios = 300s por estágio (a derivação do 150s t61 generalizada) · 3 revisões');
  let bthrew = '';
  try { PD.stageBudget(def, 'estagio-fantasma'); } catch (e) { bthrew = String(e.message); }
  assert(bthrew.includes('não existe'), 'E: estágio desconhecido → recusa honesta com nome');

  /* ---------------- F: plan steps (d7) ---------------- */
  hr('F — PLAN STEPS: o trilho vira plano; a máquina t24 intocada');
  const steps = PD.pipelineToPlanSteps(def);
  assert(steps.length === 1 && steps[0].stage === 'script', 'F: o começo do trilho propõe SÓ o estágio 1 (o resto pousa por artefato)');
  assert(steps[0].tool === 'plan_propose' && steps[0].done_criterion === 'artefato pousado: script.md' && steps[0].checkpoint_required === true, 'F: plan_propose é o checkpoint (d7) com done_criterion = o ARTEFATO');
  const editSteps = PD.pipelineToPlanSteps(def, 'edit');
  assert(editSteps.length === 1 && editSteps[0].tool === 'timeline_remove_silences', 'F: retomada do estágio edit começa pela tool declarada dele');
  const composeSteps = PD.pipelineToPlanSteps(def, 'compose');
  assert(composeSteps[0].tool === 'timeline_audit_visual', 'F: compose (fluxo harness-export) planeja pela AUDITORIA — o export é disparado pelo ExportHub, NÃO por tool (molde t29)');

  /* ---------------- G: consumidor + território ---------------- */
  hr('G — CONSUMIDOR VIVO + TERRITÓRIO da máquina t24');
  assert(String(railSkill.instructions).includes('short-de-reels-30s') && String(railSkill.instructions).includes('produces: timeline.json'), 'G: a skill carrega o YAML REAL interpolado (o trilho viaja no contexto do agente)');
  assert(String(railSkill.instructions).includes('o que tem âncora tem volta'), 'G: a lição t62 escrita na cara do agente (retomada por artefato)');
  const s1 = SK.WORKFLOW_SKILLS.find((s) => s.id === 'roteiro-pergunta-climax');
  const s2 = SK.WORKFLOW_SKILLS.find((s) => s.id === 'roteiro-premissa-etapas');
  assert(String(s1.instructions).includes('trilho declarado short-de-reels-30s') && String(s2.instructions).includes('trilho declarado short-de-reels-30s'), 'G: as DUAS skills de roteiro apontam o trilho (o consumidor da spec §B.2)');
  const pmSrc = read(path.join('src', 'lib', 'agent', 'planMode.ts'));
  assert(!pmSrc.includes('pipelineDefs'), 'G: planMode.ts SEM pipelineDefs — a máquina t24 segue INTOCADA (d7: o pipeline é o plano ESTENDIDO ao lado, zero máquina nova)');
  assert(pdSrc.includes('AGPL: esquema sim, código zero'), 'G: a fronteira AGPL declarada na fonte (estudamos o ESQUEMA do clip-factory, escrevemos NOSSO YAML)');

  hr(`RESULTADO: ${pass} ok · ${fail} falhou`);
  if (fail > 0) { console.log('\nFALHAS:'); failures.forEach((f) => console.log(' — ' + f)); process.exit(1); }
  process.exit(0);
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
