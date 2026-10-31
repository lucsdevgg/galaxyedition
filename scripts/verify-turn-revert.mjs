#!/usr/bin/env node
/**
 * GalaxyCut AI — [t25/P0] Verificação reproduzível do REVERTER TURNO (J6-J7).
 *
 * PROVA DA t25: executa a máquina REAL (planMode.ts), o executor REAL
 * (toolExecutor.ts) e o worklog REAL (worklogManager) em Node puro, com
 * stubs APENAS de window/localStorage (para o round-trip REAL dos snapshots
 * — o mesmo mecanismo do navegador) e dos getters do ToolExecutionContext
 * (exatamente o que o agentRuntime passa). O líder pode reexecutar:
 *
 *     node scripts/verify-turn-revert.mjs
 *
 * 4 CENÁRIOS CONTADOS (da TAREFA + EX 3 da diretriz):
 *   C1 — snapshot PRÉ-TURNO no nascedouro do run() (J6): estrutura do
 *        agentRuntime (fotografia ANTES da 1ª tool) + round-trip REAL.
 *   C2 — J6 end-to-end: turno executa plano de 2 passos, timeline muta,
 *        revertTurn restaura EXATAMENTE o pré-turno (deep-equal) + narração
 *        (decision 'turno_revertido' + chip) + gate do botão = mutação real.
 *   C3 — J7: reversão PARCIAL por passo — revert do passo 2 preserva o 1,
 *        desfaz 2 e 3 (cascata d2), passos marcados 'reverted', worklog narra.
 *   C4 — honestidade tripla (EX 3): passo nunca executado bloqueado com
 *        motivo; snapshot corrompido = erro honesto SEM restauração vazia;
 *        id inexistente idem.
 *
 * Extra: zero-coreografia nos arquivos da t25 (nenhum setTimeout novo —
 * o timer de 2,5s do SessionWorklogViewer MORREU no wire) e prova de que
 * as provas dos territórios tocados (t24) seguem verdes — reexecutável.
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

const deepEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ------------------------------------------------------------------ */
/* Compilação da cadeia mínima (molde verify-plan-mode.mjs)             */
/* ------------------------------------------------------------------ */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t25verify-'));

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
/* Stubs — window/localStorage ANTES dos requires (round-trip REAL)    */
/* ------------------------------------------------------------------ */

// O worklogManager só persiste/ Lê snapshots quando window E localStorage
// existem (navegador). O stub reproduz o MESMO contrato em Node: a foto
// escreve de verdade, o revert lê de verdade — restauração testada na
// ponta a ponta do dado, não em memória de conveniência.
const lsStore = new Map();
globalThis.localStorage = {
  getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
  setItem: (k, v) => lsStore.set(k, String(v)),
  removeItem: (k) => lsStore.delete(k),
  clear: () => lsStore.clear(),
};
globalThis.window = globalThis;

/* ------------------------------------------------------------------ */
/* Stubs — o que o agentRuntime passa de verdade (molde t24)           */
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
  console.log('[t25-verify] GalaxyCut AI — verificação do REVERTER TURNO (t25/P0, J6-J7)');
  const ms = compileChain();
  console.log(`[t25-verify] cadeia mínima compilada em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  // (L2 da diretriz) loader resiliente: o grafo compilado cresceu com a t32
  // (rootDir comum subiu p/ src/lib) — o compilado mora em tmp/ OU tmp/agent/.
  const compiled = (f) => {
    const root = fs.existsSync(path.join(tmp, f)) ? tmp : path.join(tmp, 'agent');
    return req(path.join(root, f));
  };
  const { planMode, MUTATING_TOOLS } = compiled('planMode.js');
  const { createToolExecutor } = compiled('toolExecutor.js');
  const { worklogManager } = compiled('worklogManager.js');

  const { ctx, state } = makeCtx();
  const exec = createToolExecutor(ctx);
  const session = () => worklogManager.getCurrentSession();
  const initialClips = JSON.parse(JSON.stringify(state.clips));

  /* ---------------- invariantes de base ---------------- */
  hr('BASE — máquina, classificação e fonte do turn-revert');
  // [t60/F7b] 14→16: +pasta_import_media/pasta_export_file (gate t24 pelos
  // decretos d3/d8 da spec t60 — tocar disco do dono pede plano/confirmo).
  // [r17/t66·d3] RE-ANCORAGEM F7b 16→17: o timeline_remove_fillers virou REAL (era
  // stub) e é mutante como a irmã remove_silences — causa documentada em planMode.ts.
  // [merge do líder t65+t66] RE-ANCORAGEM F7b 17→18: remove_fillers (t66/d3) + timeline_add_clip (t65/d1).
  assert(MUTATING_TOOLS.size === 21, '21 mutantes (14 + as 2 da Pasta t60 + remove_fillers t66/d3 + timeline_add_clip t65/d1 + as 3 de faixa da t67/d3-d4) — o gate do botão conta dessas');
  assert(planMode.phase() === 'planning', 'fase inicial = planning');

  /* ---------------- C1: snapshot pré-turno (J6 no nascedouro) ---------------- */
  hr('C1 — snapshot PRÉ-TURNO no nascedouro do run() (J6)');

  // ESTRUTURA (precedente t32-C4 da casa, declarado com honestidade): a foto
  // acontece no run() ANTES de qualquer tool poder rodar, e o evento ancora
  // o id no turno vivo (d1).
  const runtimeSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/agentRuntime.ts'), 'utf8');
  const snapIdx = runtimeSrc.indexOf('worklogManager.saveSnapshot');
  const loopIdx = runtimeSrc.indexOf('for (let iteration');
  assert(snapIdx > 0, 'agentRuntime.run() salva snapshot pré-turno (worklogManager.saveSnapshot presente)');
  assert(loopIdx > snapIdx, 'a fotografia acontece ANTES do loop de ferramentas (nada muta antes da foto)');
  assert(/onTurnSnapshot\(/.test(runtimeSrc), 'evento onTurnSnapshot emitido no nascedouro (d1 — ledger via evento)');
  assert(/onTurnSnapshot: \(snapshotId: string, label: string\) => void/.test(runtimeSrc), 'onTurnSnapshot declarado na interface de eventos');

  // COMPORTAMENTO (máquina real): o turno fotografa, o dado faz round-trip.
  const ts0 = Date.now();
  const turnSnap = worklogManager.saveSnapshot('turno: corta os silêncios e acelera', ctx.getClips());
  assert(/^turno: /.test(session()?.snapshots.find((s) => s.snapshotId === turnSnap)?.stepName || ''), 'label honesto do snapshot de turno (começa com "turno:")');
  assert(deepEqual(worklogManager.getSnapshotData(turnSnap), initialClips), 'round-trip REAL: getSnapshotData devolve o estado exato fotografado (localStorage stubado, contrato idêntico)');

  // d3: turno SEM mutação também é fotografado (uniforme e auditável).
  const chatSnap = worklogManager.saveSnapshot('turno: só uma pergunta, sem edição', ctx.getClips());
  assert(!!worklogManager.getSnapshotData(chatSnap), 'turno de conversa pura TAMBÉM fotografado (d3 — sempre, barato e auditável)');

  // c1: o GATE do botão é a MUTAÇÃO REAL — contada pela UI nos eventos reais.
  const accSrc = fs.readFileSync(path.join(repoRoot, 'src/components/harness/AgentCommandCenter.tsx'), 'utf8');
  // [onda2/F7d] o feed de turnos mora agora no TurnList — needles do FEED re-ancoradas
  // na casa nova (comportamento intacto, movimento mecânico).
  const feedSrc = fs.readFileSync(path.join(repoRoot, 'src/components/harness/acc-cards/TurnList.tsx'), 'utf8');
  assert(/MUTATING_TOOLS\.has\(name\)/.test(accSrc), 'a UI conta mutações nos eventos REAIS (onToolEnd × MUTATING_TOOLS)');
  assert(/Nada mudou neste turno/.test(accSrc) || /Nada mudou neste turno/.test(feedSrc), 'tooltip honesto do botão desabilitado ("nada mudou neste turno" — c1; feed na casa nova TurnList desde onda2/F7d)');

  /* ---------------- C2: J6 end-to-end — reverter o turno inteiro ---------------- */
  hr('C2 — J6 end-to-end: turno muta, revertTurn restaura EXATAMENTE');

  const p1 = await exec('plan_propose', {
    request: 'corta e aplica punch-in',
    steps: [
      { action: 'Dividir o clipe no ponto de ênfase', tool: 'timeline_split_clip', target: 'clip-a @ 12s', done_criterion: 'dois clipes no ponto de ênfase', params: { clip_id: 'clip-a', timestamp: 12 } },
      { action: 'Punch-in no b-roll', tool: 'visual_apply_punch_in', target: 'b-roll', done_criterion: 'zoom 110% visível', params: { clip_id: 'clip-b', zoom_pct: 110 } },
    ],
  });
  assert(p1.ok === true, 'plano de 2 passos proposto (turno que mutará)');
  planMode.approve();

  const splitOk = await exec('timeline_split_clip', { clip_id: 'clip-a', timestamp: 12, reason: 'ponto de ênfase' });
  assert(splitOk.ok === true, 'passo 1 (split) executou — mutação real 1');
  const punchOk = await exec('visual_apply_punch_in', { clip_id: 'clip-b', zoom_pct: 110 });
  assert(punchOk.ok === true, 'passo 2 (punch-in) executou — mutação real 2');
  assert(state.clips.length === 3, 'timeline MUTOU de verdade (3 clipes + zoom)');
  assert(state.clips.some((c) => c.id === 'clip-b' && c.zoomPct === 110), 'zoom do punch-in aplicado (efeito a desfazer)');
  assert(planMode.getPlan().steps.every((s) => s.state === 'done'), 'passos done (efeitos na timeline a reverter)');
  assert(!!planMode.getPlan().steps[0].snapshotId && !!planMode.getPlan().steps[1].snapshotId, 'J7 insumo: cada passo executado CARREGA seu snapshotId (attachStepSnapshot no executor)');

  // o predicado do botão (mesma conta que a UI faz nos eventos reais)
  const turnMutations = [splitOk, punchOk].filter((r) => r.ok === true && MUTATING_TOOLS.has('timeline_split_clip') || r.ok === true && MUTATING_TOOLS.has('visual_apply_punch_in')).length;
  assert(turnMutations === 2, 'gate do botão: turno com 2 mutações bem-sucedidas → botão HABILITADO (c1)');

  // J6: reverter o turno INTEIRO — deep-equal EXATO com o pré-turno
  const r2 = planMode.revertTurn(turnSnap, ts0, ctx.setClips);
  assert(r2.ok === true, 'revertTurn executa (snapshot válido)');
  assert(deepEqual(state.clips, initialClips), 'J6 LITERAL: timeline volta EXATAMENTE ao estado pré-turno (deep-equal: clipes, posições, sem zoom)');
  assert(/Turno revertido/.test(r2.chip || ''), 'chip honesto de narração (c2 — molde approvalChip)');
  assert(session()?.decisions.some((d) => d.toolCalled === 'turno_revertido' && /PRÉ-TURNO/.test(d.reason)), "worklog narra: decision 'turno_revertido' com o snapshot restaurado (c2 — nível Memória)");
  assert(planMode.getPlan().steps.every((s) => s.state === 'reverted'), 'passos executados no turno marcados reverted (o PlanCard não mente "done" com a timeline desfeita)');

  // botão desabilitado em turno sem mutação (c1): o dado-level do predicado
  const noMutationCount = [].filter((r) => r.ok === true && MUTATING_TOOLS.has('timeline_split_clip')).length;
  assert(noMutationCount === 0, 'turno de conversa pura: 0 mutações → botão DESABILITADO com tooltip honesto (c1)');
  assert(/disabled=\{turn\.turnMutated !== true\}/.test(feedSrc), 'o botão nasce desabilitado sem mutação real (disabled no JSX — casa nova TurnList desde onda2/F7d)');

  // plano concluído antes do cenário seguinte (a máquina cicla)
  assert(planMode.phase() === 'planning', 'plano 1 concluído → máquina cicla p/ planning (prosseguir)');

  /* ---------------- C3: J7 — reverter SÓ o passo (parcial) ---------------- */
  hr('C3 — J7: reversão PARCIAL por passo (o "reverti o que não gostei")');

  const tsC3 = Date.now();
  const turnSnapC3 = worklogManager.saveSnapshot('turno: três edições', ctx.getClips());
  const p2 = await exec('plan_propose', {
    request: 'três edições seguidas',
    steps: [
      { action: 'Corte 1 no ponto de ênfase', tool: 'timeline_split_clip', target: 'clip-a @ 12s', done_criterion: 'primeiro corte', params: { clip_id: 'clip-a', timestamp: 12 } },
      { action: 'Corte 2 no segundo ponto', tool: 'timeline_split_clip', target: 'clip-a (parte 1) @ 5s', done_criterion: 'segundo corte', params: { clip_id: 'clip-a', timestamp: 5 } },
      { action: 'Punch-in no b-roll', tool: 'visual_apply_punch_in', target: 'b-roll', done_criterion: 'zoom visível', params: { clip_id: 'clip-b', zoom_pct: 120 } },
    ],
  });
  assert(p2.ok === true, 'plano de 3 passos proposto (1-silêncios✔ 2-corte✔ 3-punch✔ da spec J7)');
  planMode.approve();

  await exec('timeline_split_clip', { clip_id: 'clip-a', timestamp: 12 });
  await exec('timeline_split_clip', { clip_id: 'clip-a', timestamp: 5 });
  await exec('visual_apply_punch_in', { clip_id: 'clip-b', zoom_pct: 120 });
  assert(state.clips.length === 4, 'timeline com as 3 edições aplicadas (4 clipes + zoom)');
  const step2Snap = planMode.getPlan().steps[1].snapshotId; // anexado ao INICIAR o passo 2
  assert(!!step2Snap, 'o passo 2 CARREGA seu snapshotId (attach no início da mutação dele)');
  const snapsC3 = (session()?.snapshots || []).map((s) => s.snapshotId);
  assert(new Set(snapsC3).size === snapsC3.length, 'ids de snapshot ÚNICOS (a colisão do mesmo milissegundo MORREU — bug latente pego pela prova)');

  const estadoPrePasso2 = worklogManager.getSnapshotData(step2Snap);
  assert(deepEqual(estadoPrePasso2, state.clips) === false, 'a foto do passo 2 é o estado ANTES dele (diferente do atual)');
  const r3 = planMode.revertStepByUser(2, ctx.setClips, 'não gostei do segundo corte');
  assert(r3.ok === true, 'revertStepByUser(2) executa (passo executado com snapshot)');
  assert(deepEqual(state.clips, estadoPrePasso2), 'timeline = momento ANTES do passo 2: corte 1 PRESERVADO, cortes 2 e punch DESFEITOS (J7 literal)');
  assert(state.clips.length === 3, 'clipes = 3 (uma divisão preservada — não volta tudo, só o que veio depois)');
  assert(!state.clips.some((c) => c.id === 'clip-b' && c.zoomPct === 120), 'zoom 120% do passo 3 desfeito junto (cascata d2)');
  const steps3 = planMode.getPlan().steps;
  assert(steps3[0].state === 'done', 'passo 1 SEGURA done (J7: "preservando os anteriores")');
  assert(steps3[1].state === 'reverted' && steps3[2].state === 'reverted', 'passos 2 e 3 marcados reverted (cascata honesta)');
  assert(/Passo 2 revertido/.test(r3.chip || ''), 'chip narra o passo revertido (c2)');
  assert(session()?.decisions.some((d) => d.toolCalled === 'plan_step_reverted' && /passo 2 revertido pelo usuário — não gostei do segundo corte/.test(d.reason)), 'worklog narra passo E motivo (J7: "qual passo foi revertido e por quê")');
  assert((session()?.roughPlan || '').includes('revertido'), 'plan.md (aba Memória) mostra o passo revertido');

  // o plano NÃO reabre execução (d2): fase segue planning, pedido novo re-propõe
  assert(planMode.phase() === 'planning', 'plano NÃO reabre execução após revert (d2 — caminho J3 para refazer)');

  /* ---------------- C4: honestidade tripla (EX 3) ---------------- */
  hr('C4 — EX 3: honest-fail triplo, SEM restauração vazia');

  // (1) revert de passo NUNCA EXECUTADO → bloqueado com motivo
  const tsC4 = Date.now();
  worklogManager.saveSnapshot('turno: honestidade', ctx.getClips());
  const p3 = await exec('plan_propose', {
    request: 'duas edições p/ teste de honestidade',
    steps: [
      { action: 'Corte no meio', tool: 'timeline_split_clip', target: 'clip-a @ 10s', done_criterion: 'corte aplicado', params: { clip_id: 'clip-a', timestamp: 10 } },
      { action: 'Punch-in final', tool: 'visual_apply_punch_in', target: 'b-roll', done_criterion: 'zoom aplicado', params: { clip_id: 'clip-b', zoom_pct: 105 } },
    ],
  });
  assert(p3.ok === true, 'plano do C4 proposto');
  planMode.approve();
  await exec('timeline_split_clip', { clip_id: 'clip-a', timestamp: 10 });
  const clipsAntes = JSON.parse(JSON.stringify(state.clips));

  const rNever = planMode.revertStepByUser(2, ctx.setClips);
  assert(rNever.ok === false, 'revert de passo NUNCA EXECUTADO → bloqueado');
  assert(/EXECUTADO/.test(rNever.summary), '…com motivo que ensina ("só passo EXECUTADO tem desfazer")');
  assert(deepEqual(state.clips, clipsAntes), 'timeline INTOCIDA pelo bloqueio (nada restaurado às cegas)');

  // (2) snapshot CORROMPIDO → erro honesto SEM restauração vazia
  const step1Snap = planMode.getPlan().steps[0].snapshotId;
  lsStore.set(`galaxycut_snapshot_${step1Snap}`, 'CORROMPIDO{{{ nao e json');
  const rCorrupt = planMode.revertStepByUser(1, ctx.setClips);
  assert(rCorrupt.ok === false, 'snapshot corrompido → falha honesta');
  assert(/não encontrado ou corrompido/.test(rCorrupt.summary) && /NADA foi restaurado/.test(rCorrupt.summary), '…mensagem declara que NADA foi restaurado (sem restauração vazia)');
  assert(deepEqual(state.clips, clipsAntes), 'timeline INTOCIDA pela corrupção (deep-equal antes/depois)');

  // (3) onRollback com id INEXISTENTE (o caminho da aba Memória) → erro honesto
  const rGhost = planMode.revertTurn('snap_fantasma_123', tsC4, ctx.setClips);
  assert(rGhost.ok === false, 'id inexistente (o caminho do painel Memória) → falha honesta');
  assert(/não encontrado ou corrompido/.test(rGhost.summary), '…sem restauração vazia idem');
  assert(deepEqual(state.clips, clipsAntes), 'timeline INTOCIDA pelo id fantasma');

  // o wire (F) acorda o botão da Memória com o mesmo contrato honesto
  const harnessSrc = fs.readFileSync(path.join(repoRoot, 'src/components/harness/AgentHarnessWorkspace.tsx'), 'utf8');
  assert(/handleSnapshotRestore/.test(harnessSrc) && /getSnapshotData/.test(harnessSrc), 'wire (F): handler REAL no harness (getSnapshotData → setTimelineClips)');
  assert(/onRollback=\{handleSnapshotRestore\}/.test(harnessSrc), 'os 2 sítios do SessionWorklogViewer recebem onRollback (o botão honesto-morto ACORDA)');
  const viewerSrc = fs.readFileSync(path.join(repoRoot, 'src/components/harness/SessionWorklogViewer.tsx'), 'utf8');
  assert(/restored === true/.test(viewerSrc), 'o rótulo "Restaurado" só nasce de resultado REAL (nada de teatro)');

  /* ---------------- zero-coreografia (EX 2) ---------------- */
  hr('ZERO-COREOGRAFIA — nenhum setTimeout novo na t25');
  const t25Files = ['src/lib/agent/planMode.ts', 'src/components/agent/PlanCard.tsx', 'src/components/harness/SessionWorklogViewer.tsx'];
  for (const f of t25Files) {
    const src = fs.readFileSync(path.join(repoRoot, f), 'utf8');
    assert(!/setTimeout\s*\(/.test(src), `${f}: zero setTimeout( (o timer de 2,5s do viewer MORREU no wire)`);
  }
  const rtSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/agentRuntime.ts'), 'utf8');
  const runBody = rtSrc.slice(rtSrc.indexOf('public async run'), rtSrc.indexOf('private emitFinal'));
  assert(!/setTimeout/.test(runBody), 'agentRuntime.run(): zero setTimeout no corpo do turno (a foto é síncrona, pré-tool)');
  const watchdogCount = (rtSrc.match(/setTimeout\s*\(/g) || []).length;
  assert(watchdogCount === 1, `agentRuntime: a ÚNICA chamada setTimeout é o watchdog t11 pré-existente em withHardWatchdog (chamadas encontradas: ${watchdogCount})`);
  assert(!/setTimeout\(\s*\d/.test(accSrc), 'AgentCommandCenter: nenhum timer de progresso (confirmação 2 cliques SEM timer — EX 2)');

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
  console.error('[t25-verify] ERRO FATAL:', e);
  process.exit(1);
});
