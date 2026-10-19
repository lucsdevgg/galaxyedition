#!/usr/bin/env node
/**
 * GalaxyCut AI — [t23/P0] Verificação reproduzível do Project Context Builder.
 *
 * PROVA DA t23: executa o builder REAL (src/lib/agent/projectContextBuilder.ts)
 * em Node puro, sem navegador e sem mocks do builder em si — só stubs dos
 * getters do ToolExecutionContext (exatamente o que o agentRuntime passa).
 * O líder pode reexecutar este script a qualquer momento:
 *
 *     node scripts/verify-context-builder.mjs
 *
 * Como funciona:
 * 1. Compila a cadeia mínima (projectContextBuilder + worklogManager +
 *    toolsRegistry + types) com o tsc LOCAL do repo para um diretório
 *    temporário em CommonJS (import type apaga toolExecutor/mediaFile da
 *    cadeia — nada de React/DOM entra).
 * 2. Carrega o módulo compilado via createRequire e roda 3 RENDERS REAIS:
 *    - RENDER 1: timeline VAZIA honesta (estado inicial — vazio declarado)
 *    - RENDER 2: projeto POBLADO (5 clipes/3 tracks, mídia, worklog ativo)
 *    - RENDER 3: worklog TRUNCADO (orçamento apertado força rótulo honesto)
 * 3. Asserções + saída dos blocos no stdout. Exit 0 só se TUDO passar.
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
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

function printBlock(block) {
  console.log(`${'-'.repeat(68)}\n${block}${'-'.repeat(68)}`);
}

/* ------------------------------------------------------------------ */
/* Compilação da cadeia mínima                                         */
/* ------------------------------------------------------------------ */

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'galaxycut-t23-verify-'));

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'projectContextBuilder.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* ------------------------------------------------------------------ */
/* Stubs dos getters — o que o agentRuntime passa de verdade           */
/* ------------------------------------------------------------------ */

function makeCtx(clips, media, active) {
  return {
    getClips: () => clips,
    getMediaLibrary: () => media,
    getActiveMediaInfo: () => active,
  };
}

const ACTIVE_IDLE = { currentTimeSec: 0, isPlaying: false, activeClipId: null };

const MEDIA_POPULADO = [
  { name: 'entrevista-luke.mp4', size: 84_000_000, type: 'video/mp4', kind: 'video', durationSec: 182.4, width: 1920, height: 1080, localPath: '/home/luke/Videos/entrevista-luke.mp4' },
  { name: 'b-roll-cidade.mp4', size: 51_400_000, type: 'video/mp4', kind: 'video', durationSec: 45.2, width: 1080, height: 1920, objectUrl: 'blob:ses-2' },
  { name: 'trilha-corte.mp3', size: 3_800_000, type: 'audio/mpeg', kind: 'audio', durationSec: 63.0 },
];

const CLIPS_POPULADO = [
  { id: 'clip-a', name: 'abertura-entrevista', trackIndex: 0, startSec: 0, durationSec: 12.5 },
  { id: 'clip-b', name: 'trecho-ponte', trackIndex: 0, startSec: 12.5, durationSec: 8.0, speed: 1.5, notes: 'corte no questionamento do Luke sobre a v1.4.4' },
  { id: 'clip-c', name: 'b-roll-01', trackIndex: 1, startSec: 2.0, durationSec: 6.0, zoomPct: 130 },
  { id: 'clip-d', name: 'titulo-remotion', trackIndex: 2, startSec: 0, durationSec: 3.0, tsxCode: '<GalaxyTitle texto="v1.4.4" />' },
  { id: 'clip-e', name: 'trilha-fundo', trackIndex: 1, startSec: 8.0, durationSec: 10.0 },
];

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

function main() {
  console.log('[t23-verify] GalaxyCut AI — verificação do Project Context Builder (t23/P0)');
  const ms = compileChain();
  console.log(`[t23-verify] cadeia mínima compilada em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  // (t32-merge) o grafo compilado cresceu: toolExecutor (puxado por type-imports)
  // agora importa ../editor/exportPresetMap — o rootDir comum subiu de
  // src/lib/agent para src/lib e o compilado mora em tmp/agent/.
  // As asserções seguem IDÊNTICAS; só o loader ficou resiliente.
  const compiled = (f) => {
    const root = fs.existsSync(path.join(tmp, f)) ? tmp : path.join(tmp, 'agent');
    return req(path.join(root, f));
  };
  const { buildProjectContext, DEFAULT_CONTEXT_BUDGET_CHARS, estimateTokens } = compiled('projectContextBuilder.js');
  const { worklogManager } = compiled('worklogManager.js');
  const { GALAXYCUT_AI_TOOLS } = compiled('toolsRegistry.js');

  /* ---------------- RENDER 1 — timeline vazia honesta ---------------- */
  hr('RENDER 1/3 — timeline VAZIA honesta (estado inicial real, nada montado)');
  const r1 = buildProjectContext({ ctx: makeCtx([], [], ACTIVE_IDLE) });
  printBlock(r1.block);
  assert(r1.block.startsWith('## Estado real do projeto'), 'cabeçalho do bloco presente');
  assert(r1.block.includes('Timeline vazia — nada montado'), 'timeline vazia DECLARADA (honestidade t12/t13)');
  assert(r1.block.includes('Nenhuma mídia importada'), 'mídia vazia declarada');
  assert(r1.block.includes('Nenhuma sessão de worklog ativa'), 'worklog inativo declarado');
  assert(r1.block.includes('clipe ativo: nenhum'), 'playhead sem seleção declarado');
  assert(r1.stats.sections.timeline.clips === 0, 'stats: 0 clipes (real)');
  assert(r1.stats.sections.media.items === 0, 'stats: 0 itens de mídia (real)');
  assert(r1.stats.sections.worklog.active === false, 'stats: worklog inativo (real)');
  assert(r1.stats.usedChars <= r1.stats.budgetChars, `bloco dentro do orçamento (${r1.stats.usedChars}/${r1.stats.budgetChars} chars)`);
  assert(r1.stats.budgetChars === DEFAULT_CONTEXT_BUDGET_CHARS, `teto default aplicado (${DEFAULT_CONTEXT_BUDGET_CHARS})`);
  assert(!r1.block.includes('truncad'), 'sem rótulo de truncamento (nada a truncar)');

  /* ---------------- RENDER 2 — projeto populado ----------------------- */
  hr('RENDER 2/3 — projeto POBLADO (5 clipes/3 tracks · 3 mídias · worklog ativo)');
  worklogManager.startNewSession('Corte da entrevista do Luke para o vídeo de lançamento da v1.4.4');
  worklogManager.updateRoughPlan(
    '1. revisar matérias-primas importadas\n2. cortar silêncios da entrevista\n3. emendar b-roll nas pontas longas\n4. titular com Remotion (track 2)\n5. exportar 1080p'
  );
  worklogManager.logDecision('timeline_add_clip', 'abertura da entrevista no track 0');
  worklogManager.logDecision('timeline_set_speed', 'acelerar trecho da ponte para 1.5x');
  worklogManager.logDecision('timeline_add_clip', 'b-roll de cidade sobre a resposta longa');
  worklogManager.updateTasks([
    { id: 't1', title: 'cortar silêncios', completed: true },
    { id: 't2', title: 'emendar b-roll', completed: false },
    { id: 't3', title: 'exportar 1080p', completed: false },
  ]);
  worklogManager.saveSnapshot('timeline-base-montada', { clips: CLIPS_POPULADO.length });

  const active2 = { currentTimeSec: 14.2, isPlaying: true, activeClipId: 'clip-b' };
  const r2 = buildProjectContext({ ctx: makeCtx(CLIPS_POPULADO, MEDIA_POPULADO, active2) });
  printBlock(r2.block);
  assert(r2.stats.sections.timeline.clips === 5, 'stats: 5 clipes (contagem REAL)');
  assert(r2.stats.sections.timeline.tracks === 3, 'stats: 3 tracks (real)');
  assert(r2.stats.sections.media.items === 3, 'stats: 3 mídias (real)');
  assert(r2.stats.sections.worklog.active === true, 'stats: worklog ativo');
  assert(r2.stats.sections.worklog.decisions === 3, 'stats: 3 decisões (real)');
  assert(r2.block.includes('### Timeline — 5 clipes em 3 track(s)'), 'cabeçalho da timeline com contagens reais');
  assert(r2.block.includes('track 0:') && r2.block.includes('track 1:') && r2.block.includes('track 2:'), 'as 3 tracks aparecem');
  assert(r2.block.includes('abertura-entrevista') && r2.block.includes('trecho-ponte'), 'nomes dos clipes visíveis');
  assert(r2.block.includes('1.5x'), 'speed do clipe visível');
  assert(r2.block.includes('zoom 130%'), 'zoom visível');
  assert(r2.block.includes('nota: corte no questionamento'), 'notes do clipe visíveis');
  assert(r2.block.includes('[código TSX no estúdio]'), 'clip de Remotion marcado');
  assert(r2.block.includes('### Mídia importada (3)'), 'cabeçalho de mídia com contagem real');
  assert(r2.block.includes('entrevista-luke.mp4') && r2.block.includes('1920×1080'), 'mídia com nome + dimensões');
  assert(r2.block.includes('local') && r2.block.includes('sessão'), 'origem da mídia (local/sessão) visível');
  assert(r2.block.includes('Objetivo: Corte da entrevista'), 'goal do worklog no turno');
  assert(r2.block.includes('Plano atual'), 'roughPlan no turno');
  assert(r2.block.includes('Últimas decisões (3 no total'), 'decisões com contagem real');
  assert(r2.block.includes('Tarefas pendentes: 2 de 3'), 'pendências reais (2 de 3)');
  assert(r2.block.includes('Snapshots: 1'), 'snapshot real visível');
  assert(r2.block.includes('### Playhead / seleção'), 'seção de playhead presente');
  assert(r2.block.includes('14.2s · reproduzindo · clipe ativo: trecho-ponte'), 'playhead com tempo/estado/clipe ATIVO reais');
  assert(r2.block.includes(`Ferramentas: ${GALAXYCUT_AI_TOOLS.length} em`), `linha de tools com contagem real (${GALAXYCUT_AI_TOOLS.length})`);
  assert(r2.stats.usedChars <= r2.stats.budgetChars, `bloco dentro do orçamento (${r2.stats.usedChars}/${r2.stats.budgetChars} chars)`);
  assert(r2.block.includes('Orçamento do bloco:'), 'rodapé de orçamento visível');

  /* ---------------- RENDER 3 — worklog truncado ----------------------- */
  hr('RENDER 3/3 — worklog TRUNCADO (orçamento apertado, rótulo honesto)');
  // mesma sessão continua: 12 decisões novas com motivos longos
  for (let i = 1; i <= 12; i++) {
    worklogManager.logDecision(
      `timeline_refine_pass_${i}`,
      `ajuste fino da passada ${i}: reposiciona b-roll, apara silêncio residual e reconfere ganho de áudio antes do render de prova`
    );
  }
  const r3 = buildProjectContext({ ctx: makeCtx(CLIPS_POPULADO, MEDIA_POPULADO, ACTIVE_IDLE), budgetChars: 1_400 });
  printBlock(r3.block);
  assert(r3.stats.budgetChars === 1_400, 'orçamento custom respeitado (1.400 chars)');
  assert(r3.stats.sections.worklog.truncated === true, 'stats: worklog truncado (real)');
  assert(r3.stats.sections.worklog.decisions === 15, 'stats: 15 decisões reais contadas (3+12)');
  assert(r3.block.includes('worklog truncado no orçamento do turno'), 'rótulo de truncamento presente');
  assert(r3.block.includes('memory_read_worklog'), 'rótulo aponta a tool de leitura integral');
  assert(r3.block.includes('## Estado real do projeto'), 'bloco continua íntegro sob pressão');
  assert(estimateTokens(r3.stats.usedChars) === r3.stats.estimatedTokens, 'heurística local chars/4 consistente');

  /* ---------------- Resumo -------------------------------------------- */
  hr('RESUMO');
  if (failures.length) {
    console.log(`[t23-verify] ✗ ${failures.length} falha(s) em ${checks} asserções:`);
    for (const f of failures) console.log(`  ✗ ${f}`);
    process.exitCode = 1;
  } else {
    console.log(`[t23-verify] ✓ OK — ${checks} asserções, 0 falhas.`);
    console.log('[t23-verify] 3 renders reais do builder executados em Node puro (prova reproduzível).');
  }
}

try {
  main();
} catch (err) {
  console.error('[t23-verify] ERRO fatal:', err && err.message ? err.message : err);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
