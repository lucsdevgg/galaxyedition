#!/usr/bin/env node
/**
 * GalaxyCut AI — [t24/P0] Verificação reproduzível do PLAN MODE.
 *
 * PROVA DA t24: executa a máquina REAL (src/lib/agent/planMode.ts) e o
 * executor REAL (src/lib/agent/toolExecutor.ts) em Node puro, sem
 * navegador e sem mocks da máquina — só stubs do ToolExecutionContext
 * (exatamente o que o agentRuntime passa). O líder pode reexecutar:
 *
 *     node scripts/verify-plan-mode.mjs
 *
 * 4 CENÁRIOS CONTADOS (3 do plano + o 4º exigido na diretriz p/ COND 2):
 *   C1 — read-only no nível da tool + plan_propose valida contra o registry
 *   C2 — aprovação vira roughPlan vivo + execução por passos com snapshot
 *   C3 — desvio exige deviation_reason (EX 3) e passo falho = parada honesta (J5)
 *   C4 — COND 2: gate satisfeito ANCORA nos parâmetros aprovados;
 *        divergência material (params, % estimado, speed) RE-ARMA o gate
 *
 * Extra: orçamento EX 2, bloco de prompt por fase (C) e o rg de
 * zero-coreografia nos arquivos da t24 (nenhum setTimeout de progresso).
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

/* ------------------------------------------------------------------ */
/* Mini-framework de asserção                                          */
/* ------------------------------------------------------------------ */

const failures = [];
let checks = 0;

function assert(cond, label) {
  checks++;
  if (cond) console.log(`  ✓ ${label}`);
  else {
    failures.push(label);
    console.log(`  ✗ FALHOU: ${label}`);
  }
}

function hr(title) {
  const line = '='.repeat(68);
  console.log(`\n${line}\n${title}\n${line}`);
}

/* ------------------------------------------------------------------ */
/* Compilação da cadeia mínima (molde do verify-context-builder.mjs)   */
/* ------------------------------------------------------------------ */

// tmp DENTRO do repoRoot: resolução de node_modules funciona para a cadeia
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t24verify-'));

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'toolExecutor.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* ------------------------------------------------------------------ */
/* Stubs — o que o agentRuntime passa de verdade                       */
/* ------------------------------------------------------------------ */

function makeCtx() {
  const state = {
    clips: [
      { id: 'clip-a', name: 'entrevista', trackIndex: 0, startSec: 0, durationSec: 30 },
      { id: 'clip-b', name: 'b-roll', trackIndex: 1, startSec: 4, durationSec: 6 },
    ],
    logs: [],
    asked: [],
  };
  return {
    ctx: {
      getClips: () => state.clips,
      setClips: (c) => { state.clips = c; },
      log: (l) => { state.logs.push(l); console.log(`    | ${l}`); },
      askClarification: (q) => { state.asked.push(q); },
      openExport: () => {},
      setRemotionCode: () => {},
    },
    state,
  };
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  console.log('[t24-verify] GalaxyCut AI — verificação do PLAN MODE (t24/P0)');
  const ms = compileChain();
  console.log(`[t24-verify] cadeia mínima compilada em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  // (t32-merge) o grafo compilado cresceu: o toolExecutor agora importa
  // ../editor/exportPresetMap, o rootDir comum subiu de src/lib/agent para
  // src/lib — o compilado mora em tmp/ (t24 pura) ou tmp/agent/ (com t32).
  // As 63 asserções seguem IDÊNTICAS; só o loader ficou resiliente.
  const compiled = (f) => {
    const root = fs.existsSync(path.join(tmp, f)) ? tmp : path.join(tmp, 'agent');
    return req(path.join(root, f));
  };
  const { planMode, MUTATING_TOOLS, pctDivergesFromApproved, speedDivergesFromApproved } = compiled('planMode.js');
  const { createToolExecutor } = compiled('toolExecutor.js');
  const { GALAXYCUT_AI_TOOLS } = compiled('toolsRegistry.js');
  const { worklogManager } = compiled('worklogManager.js');

  const { ctx, state } = makeCtx();
  const exec = createToolExecutor(ctx);
  const session = () => worklogManager.getCurrentSession();

  /* ---------------- invariantes de base ---------------- */
  hr('BASE — registry e classificação');
  // [t38] fotografia 49→50: local_models_status entra como a 50ª (read-only,
  // fora dos MUTATING_TOOLS — leitura livre em planning/executing; a ponte a
  // adota pela derivação viva). Causa comentada, molde do fc9f41f.
  // [t60/F7b] 52→56 (+ as 4 da Pasta do Agente) e 14→16 (+ as 2 mutantes
  // pasta_import_media/pasta_export_file): entrega própria t60, prova
  // acompanha a realidade COM CAUSA (mesma lição do fc9f41f citada acima).
  // [t56/F7b] +timeline_audit_visual (READ-ONLY — fora de MUTATING_TOOLS por contrato).
  // [líder/rodada14] MERGE t60×t56: contagem unificada registry 57 · MUTATING 16.
  // [t64/F7b] 57→58: timeline_capture_frame (read-only, FORA do MUTATING_TOOLS).
  // [merge do líder t65+t66] 58→59: timeline_add_clip da t65 (a t66 não soma tool — enum cresce, tool não nasce).
  assert(GALAXYCUT_AI_TOOLS.length === 69, `registry tem 69 tools ([v1.7.11/campo] +timeline_capture_composite +media_list; prova acompanha a realidade) — encontrado ${GALAXYCUT_AI_TOOLS.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
  // [merge do líder t65+t66] RE-ANCORAGEM F7b 17→18: remove_fillers (t66/d3) + timeline_add_clip (t65/d1).
  assert(MUTATING_TOOLS.size === 22, `21 mutantes bloqueáveis (14 + pasta_import_media/pasta_export_file da t60 + o timeline_remove_fillers real do t66/d3 + o timeline_add_clip da t65/d1 + as 3 de faixa da t67/d3-d4) — encontrado ${MUTATING_TOOLS.size}`);
  assert(planMode.phase() === 'planning', 'fase inicial = planning');

  /* ---------------- C1: read-only + plan_propose ---------------- */
  hr('C1 — read-only no nível da tool + plan_propose');

  const splitBlocked = await exec('timeline_split_clip', { clip_id: 'clip-a', timestamp: 5 });
  assert(splitBlocked.ok === false, 'mutante BLOQUEADA em planning (read-only de verdade)');
  assert(/modo planejamento/i.test(splitBlocked.summary), 'mensagem de bloqueio ensina o caminho (plan_propose)');
  assert(state.clips.length === 2, 'timeline INTOCADA pelo bloqueio (2 clipes originais)');

  const read = await exec('memory_read_worklog', {});
  assert(read.ok === true, 'leitura LIVRE em planning (EX 1 — agente não cego)');

  const invalidTool = await exec('plan_propose', {
    request: 'cortar silêncios',
    steps: [{ action: 'remover silêncios', tool: 'timeline_remove_silence', done_criterion: 'sem pausas > 0,4s' }],
  });
  assert(invalidTool.ok === false && /não existe no registry/.test(invalidTool.summary), 'plan_propose REJEITA tool inexistente (validação contra o registry)');

  const noCriterion = await exec('plan_propose', {
    request: 'cortar silêncios',
    steps: [{ action: 'remover silêncios', tool: 'timeline_remove_silences' }],
  });
  assert(noCriterion.ok === false && /done_criterion/.test(noCriterion.summary), 'plan_propose REJEITA passo sem critério de pronto (J3)');

  const noPct = await exec('plan_propose', {
    request: 'cortar silêncios',
    steps: [{ action: 'remover silêncios', tool: 'timeline_remove_silences', done_criterion: 'sem pausas' }],
  });
  assert(noPct.ok === false && /expected_removed_pct/.test(noPct.summary), 'passo de remoção de silêncios EXIGE expected_removed_pct (COND 1)');

  const proposed = await exec('plan_propose', {
    request: 'corta os silêncios e aplica cadência',
    steps: [
      { action: 'Dividir o clipe no ponto de ênfase', tool: 'timeline_split_clip', target: 'clip-a @ 12s', done_criterion: 'dois clipes no ponto de ênfase', params: { clip_id: 'clip-a', timestamp: 12 } },
      { action: 'Dividir de novo no segundo corte', tool: 'timeline_split_clip', target: 'clip-a (parte 1)', done_criterion: 'segundo corte aplicado', params: { clip_id: 'clip-a', timestamp: 5 } },
      { action: 'Punch-in na ênfase', tool: 'visual_apply_punch_in', target: 'b-roll', done_criterion: 'zoom 110% visível no clipe', params: { clip_id: 'clip-b', zoom_pct: 110 } },
    ],
  });
  assert(proposed.ok === true, 'plan_propose VÁLIDO aceito (3 passos)');
  assert(planMode.phase() === 'proposed', 'fase → proposed após propor');
  const rough = session()?.roughPlan || '';
  assert(rough.includes('# Plano') && rough.includes('corta os silêncios'), 'roughPlan VIVO escrito com o conteúdo real do plano (plan.md — J3)');
  assert(rough.includes('timeline_split_clip') && rough.includes('pronto quando:'), 'roughPlan renderiza tool + critério de pronto por passo');
  assert(session()?.decisions.some((d) => d.toolCalled === 'plan_propose'), 'decision registrada: plano proposto');

  const mutantProposed = await exec('timeline_split_clip', { clip_id: 'clip-a', timestamp: 5 });
  assert(mutantProposed.ok === false && /pendente de aprova\u00e7\u00e3o/i.test(mutantProposed.summary), 'mutante continua bloqueada em proposed (o gate é o usuário)');

  /* ---------------- C2: aprovação + execução por passos ---------------- */
  hr('C2 — aprovação vira execução contra o plano');

  const ap = planMode.approve();
  assert(ap.ok === true && planMode.phase() === 'executing', 'approve() → fase executing');
  assert(!!planMode.getPlan().approvedAt, 'approvedAt registrado (auditoria J4)');
  assert(session()?.decisions.some((d) => d.toolCalled === 'plan_approved'), 'decision com aprovação do usuário');
  assert(planMode.executionBudget(10) === 3 * 3 + 8, `EX 2: orçamento sobe p/ plano aprovado (${planMode.executionBudget(10)} = 3 passos × 3 + 8)`);

  const promptExecuting = planMode.promptBlock();
  assert(/EXECU\u00c7\u00c3O CONTRA PLANO APROVADO/.test(promptExecuting), 'bloco de prompt executing (C) presente');
  assert(/deviation_reason/.test(promptExecuting), 'bloco explica a gramática do desvio (EX 3)');

  const snapsBefore = session()?.snapshots.length ?? 0;
  const splitOk = await exec('timeline_split_clip', { clip_id: 'clip-a', timestamp: 12, reason: 'ponto de ênfase' });
  assert(splitOk.ok === true, 'passo corrente (split) executa após aprovação');
  assert(state.clips.length === 3, 'timeline mudou DE VERDADE (clipe dividido — ctx.setClips real)');
  const snaps = session()?.snapshots ?? [];
  assert(snaps.length === snapsBefore + 1, 'snapshot automático ANTES da mutação (insumo J7 do t25)');
  assert(/plano .*passo 1/.test(snaps[snaps.length - 1]?.stepName || ''), `snapshot nomeado por passo: "${snaps[snaps.length - 1]?.stepName}"`);
  assert(planMode.getPlan().steps[0].state === 'done', 'passo 1 marcado done');
  assert((session()?.roughPlan || '').includes('feito'), 'roughPlan atualizado com progresso vivo');

  /* ---------------- C3: desvio (EX 3) + parada honesta (J5) ---------------- */
  hr('C3 — desvio é o CAMINHO NORMAL (registrado, sem bloquear); falha = parada honesta');

  // [t88] A EX 3 FOI SUBSTITUÍDA PELO CAMPO (feedback v1.7.11 §3, item 4):
  // "se o plano é uma lista de intenções, o desvio deveria ser o caminho
  // normal para 'ferramenta vizinha que faz a mesma coisa', com registro —
  // só isso, sem bloquear". O comportamento NOVO: a tool fora do passo
  // corrente EXECUTA (sem justificativa ou com) e fica REGISTRADA. O
  // registro sem justificativa é honesto ("(sem justificativa)").
  const punchNoReason = await exec('visual_apply_punch_in', { clip_id: 'clip-b', zoom_pct: 110 });
  assert(punchNoReason.ok === true, '[t88] tool fora do passo corrente SEM justificativa → EXECUTA (o desvio é o caminho normal, não a exceção)');
  assert(session()?.decisions.some((d) => d.toolCalled === 'DESVIO'), '[t88] o desvio SEM justificativa ainda é REGISTRADO no worklog (a auditoria não se perde)');
  assert(/sem justificativa/.test(session()?.decisions.find((d) => d.toolCalled === 'DESVIO')?.reason || ''), '[t88] o registro sem justificativa DIZ que não houve justificativa (honesto)');

  const punchReason = await exec('visual_apply_punch_in', { clip_id: 'clip-b', zoom_pct: 110, deviation_reason: 'b-roll curto demais: cadência aqui seria imperceptível' });
  assert(punchReason.ok === true, 'mesma tool COM deviation_reason → executa');
  assert(session()?.decisions.some((d) => d.toolCalled === 'DESVIO'), 'DESVIO registrado no worklog com a justificativa');
  assert(planMode.getPlan().steps[2].state === 'done_deviation', 'passo 3 marcado done_deviation');

  const splitFail = await exec('timeline_split_clip', { clip_id: 'clip-inexistente', timestamp: 5 });
  assert(splitFail.ok === false, 'passo corrente com params errados falha honestamente');
  const fatal = planMode.consumeFatalFailure();
  assert(!!fatal && /Parei no passo 2/.test(fatal), 'J5: parada honesta no passo que falhou — "Parei no passo 2"');
  assert(/retom/.test(fatal || ''), 'mensagem declara o plano RETOMÁVEL');
  assert(planMode.phase() === 'executing', 'fase segue executing (retomável no próximo turno)');
  assert(planMode.getPlan().steps[1].state === 'failed', 'passo 2 marcado failed');
  assert(planMode.consumeFatalFailure() === null, 'fatal é consumido UMA vez (sem eco duplicado)');

  // retomada: o passo falho volta a ser o corrente — retry com params certos
  const retry = await exec('timeline_split_clip', { clip_id: 'clip-a', timestamp: 5, reason: 'retry do passo 2' });
  assert(retry.ok === true, 'retry do passo falho executa (plano retomável)');
  assert(planMode.getPlan().steps[1].state === 'done', 'passo 2 recuperado → done');
  assert(planMode.getPlan().status === 'done', 'todos os passos terminais → plano concluído');
  assert(planMode.phase() === 'planning', 'fase volta a planning (máquina cicla)');
  assert(session()?.decisions.some((d) => d.toolCalled === 'plan_complete'), 'decision de conclusão registrada');

  /* ---------------- C4: COND 2 — âncora e re-arme ---------------- */
  hr('C4 — COND 2: gate satisfeito ANCORA nos parâmetros aprovados');

  assert(pctDivergesFromApproved(20, 38) === true, 'puro: 20% aprovado → 38% real = divergência (exemplo literal do líder)');
  assert(pctDivergesFromApproved(35, 38) === false, 'puro: 35% → 38% dentro da tolerância (não re-arma à toa)');
  assert(pctDivergesFromApproved(10, 25) === true, 'puro: 10% → 25% re-arma (+15pp > 10pp)');
  assert(speedDivergesFromApproved(1.5, 2.2) === true, 'puro: speed 1,5 aprovado → 2,2 real = divergência');
  assert(speedDivergesFromApproved(1.5, 1.6) === false, 'puro: speed 1,5 → 1,6 dentro da tolerância');

  // plano 2: remove_silences ancorado (threshold -32, estimativa 20%)
  const p2 = await exec('plan_propose', {
    request: 'só tirar os silêncios',
    steps: [{ action: 'Remover silêncios', tool: 'timeline_remove_silences', done_criterion: 'sem pausas longas', params: { threshold_db: -32, min_silence_duration: 0.35, padding_ms: 80, expected_removed_pct: 20 } }],
  });
  assert(p2.ok === true, 'plano 2 proposto (cenário da COND 2)');
  planMode.approve();

  // âncora de PARÂMETROS: chamada real divergente é barrada ANTES de executar
  const paramDiverged = planMode.checkToolGate('timeline_remove_silences', { threshold_db: -45, min_silence_duration: 0.35, padding_ms: 80 });
  assert(paramDiverged !== null && paramDiverged.ok === false && /RE-ARMADO/.test(paramDiverged.summary), 'parâmetro divergente (threshold -45 vs aprovado -32) → RE-ARMADO no nível da tool');

  const paramMatch = planMode.checkToolGate('timeline_remove_silences', { threshold_db: -32, min_silence_duration: 0.35, padding_ms: 80 });
  assert(paramMatch === null, 'parâmetros casando com o aprovado → liberada');

  // âncora de VALOR pós-análise (o sítio exato que removeSilences consulta)
  planMode.notifyMutationStart('timeline_remove_silences', { threshold_db: -32, min_silence_duration: 0.35, padding_ms: 80 });
  const gOk = planMode.consumesPlanGate('timeline_remove_silences', { threshold_db: -32, min_silence_duration: 0.35, padding_ms: 80 }, 18);
  assert(gOk.ok === true && gOk.stepN === 1, 'análise real 18% vs aprovado 20% → gate satisfeito pelo plano (passo 1)');
  const gDiv = planMode.consumesPlanGate('timeline_remove_silences', { threshold_db: -32, min_silence_duration: 0.35, padding_ms: 80 }, 38);
  assert(gDiv.ok === false && gDiv.reason === 'divergence' && gDiv.approvedPct === 20, 'análise real 38% vs aprovado 20% → RE-ARMA (a mensagem do executor cita ~20% vs 38%)');
  // fecha o plano 2 com sucesso (a análise de 18% teria executado de verdade)
  planMode.notifyMutationResult('timeline_remove_silences', true, 'gate satisfeito pelo plano aprovado (passo 1)');
  assert(planMode.getPlan().status === 'done', 'plano 2 concluído — máquina cicla antes do próximo cenário');

  // caminho EXECUTOR end-to-end com SPEED (sem áudio, gate real do applySpeed):
  const p3 = await exec('plan_propose', {
    request: 'acelerar tudo',
    steps: [{ action: 'Speed 1,5x na track inteira', tool: 'timeline_apply_speed_ramping', done_criterion: 'duração total 2/3 da original', params: { speed: 1.5 } }],
  });
  assert(p3.ok === true, 'plano 3 (speed whole-track) proposto');
  planMode.approve();

  const durBefore = state.clips.reduce((a, c) => Math.max(a, c.startSec + c.durationSec), 0);
  const speedOk = await exec('timeline_apply_speed_ramping', {});
  assert(speedOk.ok === true, 'speed whole-track aprovado no plano EXECUTA sem confirmed:true (gate satisfeito pelo plano)');
  assert(session()?.decisions.some((d) => d.toolCalled === 'timeline_apply_speed_ramping' && /gate broad-mutation satisfeito pelo plano aprovado/.test(d.reason)), "execution.log: 'gate satisfeito pelo plano aprovado (passo N)' registrado");
  const durAfter = state.clips.reduce((a, c) => Math.max(a, c.startSec + c.durationSec), 0);
  assert(durAfter < durBefore, `timeline realmente acelerada (${durBefore.toFixed(1)}s → ${durAfter.toFixed(1)}s)`);

  // re-arme end-to-end: plano 4 aprovado 1,5×, chamada real 2,2×
  const p4 = await exec('plan_propose', {
    request: 'acelerar mais ainda',
    steps: [{ action: 'Speed 1,5x na track', tool: 'timeline_apply_speed_ramping', done_criterion: 'mais curto', params: { speed: 1.5 } }],
  });
  assert(p4.ok === true, 'plano 4 proposto (âncora 1,5×)');
  planMode.approve();
  const speedDiv = await exec('timeline_apply_speed_ramping', { speed: 2.2 });
  assert(speedDiv.ok === false && /RE-ARMADO/.test(speedDiv.summary) && /2\.2/.test(speedDiv.summary), 'chamada real 2,2× vs aprovada 1,5× → RE-ARMADO end-to-end');

  /* ---------------- zero-coreografia (família t22 morta) ---------------- */
  hr('ZERO-COREOGRAFIA — nenhum setTimeout de progresso na t24');
  const t24Files = ['src/lib/agent/planMode.ts', 'src/components/agent/PlanCard.tsx'];
  for (const f of t24Files) {
    const src = fs.readFileSync(path.join(repoRoot, f), 'utf8');
    assert(!/setTimeout\s*\(/.test(src), `${f}: zero setTimeout( no código (progresso vem de eventos reais)`);
  }
  const accSrc = fs.readFileSync(path.join(repoRoot, 'src/components/harness/AgentCommandCenter.tsx'), 'utf8');
  assert(!/setTimeout\(\s*\d/.test(accSrc), 'AgentCommandCenter: nenhum timer de progresso novo (partes de plano = eventos)');

  /* ---------------- resumo ---------------- */
  hr(`RESULTADO — ${checks - failures.length}/${checks} asserções`);
  if (failures.length > 0) {
    console.log('FALHAS:');
    failures.forEach((f) => console.log(`  ✗ ${f}`));
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(failures.length > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error('[t24-verify] ERRO FATAL:', e);
  process.exit(1);
});
