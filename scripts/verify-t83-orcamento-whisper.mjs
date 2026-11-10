#!/usr/bin/env node
/**
 * GalaxyCut AI — [t83/P0] Prova reproduzível: O WHISPER SE ORÇA ANTES DE
 * GASTAR 5 MINUTOS.
 *
 * O campo mediu: word-sync de 339 s que acabou em NADA — o wasm estourou o
 * teto, o worker foi morto e o honest-fall devolveu blocos de fala SEM
 * tempos por palavra. Cinco minutos queimados para não ter palavra-por-
 * palavra é o pior resultado possível, e era PREVISÍVEL: no hardware do
 * dono o wasm base roda ~6–8× o tempo real do áudio.
 *
 * A CORREÇÃO (t83): o orçamento é avaliado ANTES do modelo e de qualquer
 * decode. Se a transcrição não cabe no teto, a tool RECUSA NA HORA
 * (nada roda, a ponte não fica presa) declarando o custo estimado e o
 * menu que destrava (o clipe com fala, uma janela menor, o servidor
 * Whisper local ou o modelo tiny). E o custo REAL (tempo de parede + razão
 * medida nesta máquina) entra no relato do sucesso.
 *
 * Esta prova roda a máquina REAL (toolExecutor.ts + whisperBudget.ts
 * compilados) em Node puro. O líder pode reexecutar:
 *
 *     node scripts/verify-t83-orcamento-whisper.mjs
 *
 * CENÁRIOS CONTADOS:
 *   A — a lib do orçamento: razão do dogfood, medição real e estimativa
 *   B — o clip longo é recusado NA HORA (e nada roda)
 *   C — a janela grande (o caminho de 339 s) é recusida NA HORA
 *   D — a janela curta PASSA pelo orçamento (o gate não é um muro)
 *   E — o CUSTO REAL e a medição da razão estão no caminho do sucesso
 *   F — o schema e o contrato ensinam o orçamento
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
/* Compilação da cadeia mínima (molde do verify-plan-mode.mjs)         */
/* ------------------------------------------------------------------ */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t83verify-'));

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
/* Stub do ToolExecutionContext (o que o agentRuntime passa de verdade)  */
/* ------------------------------------------------------------------ */

function makeCtx(clips) {
  const state = { clips, logs: [], asked: [] };
  return {
    state,
    ctx: {
      getClips: () => state.clips,
      setClips: (c) => { state.clips = c; },
      log: (l) => { state.logs.push(l); },
      askClarification: (q) => { state.asked.push(q); },
      openExport: () => {},
      setRemotionCode: () => {},
    },
  };
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  console.log('[t83-verify] GalaxyCut AI — o whisper se orça antes de gastar 5 min (t83/P0)');
  const ms = compileChain();
  console.log(`[t83-verify] cadeia mínima compilada em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  const compiled = (f) => {
    const root = fs.existsSync(path.join(tmp, f)) ? tmp : path.join(tmp, 'agent');
    return req(path.join(root, f));
  };
  const { createToolExecutor } = compiled('toolExecutor.js');
  const { wasmRatioFor, estimateWasmMs, noteWasmRatio, resetWasmRatios, WASM_RATIO_FALLBACK } =
    compiled('whisperBudget.js');

  /* ---------------- A — a lib do orçamento ---------------- */
  hr('A — a LIB do orçamento: razão do dogfood, medição real, estimativa');

  resetWasmRatios();
  assert(WASM_RATIO_FALLBACK === 7, 'sem medição, a razão é a do dogfood (7× o tempo real)');
  assert(wasmRatioFor('base').measured === false, 'sem medição, a razão é DECLARADA como estimativa');
  assert(wasmRatioFor('base').ratio === 7, 'a razão do dogfood é 7×');
  assert(estimateWasmMs('base', 60) === 420_000, 'a estimativa de 60s no wasm base é 420s (7min)');

  noteWasmRatio('base', 20, 120_000); // 20s de áudio em 120s → 6×
  assert(Math.abs(wasmRatioFor('base').ratio - 6) < 0.01, 'a razão MEDIDA (120s ÷ 20s = 6×) entra no orçamento');
  assert(wasmRatioFor('base').measured === true, 'a razão medida é marcada como medida (não estimativa)');
  assert(estimateWasmMs('base', 20) === 120_000, 'a estimativa passa a usar a razão medida (120s)');

  noteWasmRatio('base', 0.1, 5000); // áudio curto: o overhead domina → ignorado
  assert(wasmRatioFor('base').ratio === 6, 'medição inútil (áudio < 0,5s) é ignorada — a razão boa fica');
  noteWasmRatio('base', 30, 100); // < 1s de parede → ignorado
  assert(wasmRatioFor('base').ratio === 6, 'medição inútil (< 1s de parede) é ignorada');
  resetWasmRatios();
  assert(wasmRatioFor('base').measured === false, 'o reset volta ao zero (a prova começa limpa)');

  /* ---------------- B — o clip longo é recusado NA HORA ---------------- */
  hr('B — o CLIP longo é recusado NA HORA (nada roda)');

  const { ctx, state } = makeCtx([
    { id: 'clip-a', name: 'voz longa', trackIndex: 0, startSec: 0, durationSec: 180 },
  ]);
  const exec = createToolExecutor(ctx);

  const t0 = Date.now();
  const longo = await exec('subtitle_generate_word_sync', { target: 'clip_id', clip_id: 'clip-a' });
  const dt = Date.now() - t0;

  assert(longo.ok === false, 'clip de 180s com confirmed nada → RECUSADO (o orçamento estourou)');
  assert(/ORÇAMENTO ESTOURADO/.test(longo.summary), 'a recusa nomeia o ORÇAMENTO');
  assert(/razão/.test(longo.summary), 'a recusa declara a razão (estimada ou medida)');
  assert(/Nenhuma transcrição rodou/.test(longo.summary), 'a recusa diz que NADA rodou');
  assert(/target=clip_id/.test(longo.summary), 'o menu oferece o caminho do campo (o clipe com fala)');
  assert(/start_sec/.test(longo.summary), 'o menu oferece a janela menor');
  assert(/servidor Whisper local/.test(longo.summary), 'o menu oferece o servidor local (o motor rápido)');
  assert(/tiny/.test(longo.summary), 'o menu oferece o modelo tiny');
  assert(dt < 3000, `a recusa é RÁPIDA (${dt} ms — nem decode, nem transcrição, a ponte não fica presa)`);
  assert(longo.data?.budget?.estimateMs > longo.data?.budget?.ceilingMs, 'data.budget traz a estimativa e o teto');
  assert(longo.data?.budget?.durationSec === 180, 'data.budget traz a duração considered');

  /* ---------------- C — a janela grande (o caminho de 339 s) ---------------- */
  hr('C — a JANELA grande (o caminho de 339 s) é recusida NA HORA');

  state.clips = [
    { id: 'clip-a', name: 'voz', trackIndex: 0, startSec: 0, durationSec: 20 },
    { id: 'clip-b', name: 'voz 2', trackIndex: 0, startSec: 20, durationSec: 25 },
    { id: 'clip-c', name: 'voz 3', trackIndex: 0, startSec: 45, durationSec: 25 },
  ];
  const janela = await exec('subtitle_generate_word_sync', { target: 'timeline' });
  assert(janela.ok === false, 'a timeline inteira (70s) → RECUSADA pelo orçamento');
  assert(/ORÇAMENTO ESTOURADO/.test(janela.summary), 'a recusa da janela nomeia o ORÇAMENTO');
  assert(/mix da janela/.test(janela.summary), 'a recusa nomeia o escopo (o mix da janela)');
  assert(janela.data?.budget?.durationSec === 70, 'data.budget traz a duração da janela');

  /* ---------------- D — a janela curta PASSA ---------------- */
  hr('D — a janela CURTA passa pelo orçamento (o gate não é um muro)');

  const curta = await exec('subtitle_generate_word_sync', {
    target: 'timeline',
    start_sec: 0,
    end_sec: 10,
  });
  assert(!/ORÇAMENTO ESTOURADO/.test(curta.summary), 'janela de 10s NÃO é barrada pelo orçamento');
  assert(
    /NÃO está em cache|Nenhuma transcrição rodou|modelo/i.test(curta.summary),
    'a janela curta segue o fluxo (a recusa seguinte é a do modelo em cache — o t61)'
  );

  /* ---------------- E — o CUSTO REAL e a medição ---------------- */
  hr('E — o CUSTO REAL e a medição da razão estão no caminho do sucesso');

  const src = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'toolExecutor.ts'), 'utf8');
  assert(/whisperCostNote\(/.test(src), 'o custo real entra no relato (tempo de parede + razão)');
  assert(/CUSTO REAL/.test(src), 'a frase do custo real existe');
  assert(/noteWasmRatio\(/.test(src), 'a razão medida é registrada nas DUAS vias (clipe e mix)');
  const medidas = (src.match(/noteWasmRatio\(/g) ?? []).length;
  assert(medidas >= 2, `a medição acontece no clip E no mix (achou ${medidas - 1} chamadas)`);
  assert(/orçamento estourado/.test(src), 'o worklog registra a recusa de orçamento');

  /* ---------------- F — o schema e o contrato ensinam ---------------- */
  hr('F — o SCHEMA e o CONTRATO ensinam o orçamento');

  const reg = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'toolsRegistry.ts'), 'utf8');
  assert(/t83\/P0\] ORÇAMENTO/.test(reg), 'o registry declara o orçamento no word-sync');
  assert(/CUSTO REAL/.test(reg), 'o registry avisa que o retorno traz o custo real');
  const skillSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'ponte', 'skill.ts'), 'utf8');
  assert(/t83\/P0\]/.test(skillSrc), 'o contrato (fonte única) declara o orçamento');
  assert(/ORÇAMENTO/.test(skillSrc), 'o contrato nomeia o ORÇAMENTO');
  const doc = fs.readFileSync(path.join(repoRoot, 'docs', 'skill-galaxycut-ponte.md'), 'utf8');
  assert(/ORÇAMENTO/.test(doc), 'o doc gerado traz o orçamento (fonte única sem drift)');

  /* ---------------- resumo ---------------- */
  hr(`RESULTADO — ${checks - failures.length}/${checks} asserções`);
  if (failures.length > 0) {
    console.log('FALHAS:');
    for (const f of failures) console.log(`  - ${f}`);
    console.log('\n[t83-verify] FALHOU');
    process.exit(1);
  }
  console.log('\n[t83-verify] OK — o whisper se orça antes: ou cabe no teto, ou recusa na hora com o menu.');
  process.exit(0);
}

main().catch((e) => {
  console.error('[t83-verify] ERRO:', e);
  process.exit(1);
});
