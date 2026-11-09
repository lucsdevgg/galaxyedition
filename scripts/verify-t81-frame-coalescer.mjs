#!/usr/bin/env node
/**
 * GalaxyCut AI — [t81] O COALESCER DE FRAME (1× por frame): prova re-executável.
 *
 * A designação (líder Z, rodada 22 — F2b "perf + CORS" do app): o editor
 * reagiu a CADA evento de ponteiro (até 120+/s num mouse de alto polling) e
 * a CADA escrita do store. Cada evento pagava um hit-test de snap, uma
 * escrita do store, um re-render do React e (no playback) uma varredura
 * O(clipes × mídias) do pool de mídia. O trabalho era o mesmo várias vezes
 * dentro do mesmo frame — e o frame é a unidade honesta de trabalho visível.
 *
 * O conserto: uma lib PURA (`src/lib/editor/frameCoalescer.ts`) que
 * "no máximo uma vez por frame", com a ÚLTIMA chamada do frame vencendo
 * (o drag quer a posição mais recente, não a primeira). Três call-sites:
 * o subscribe do playback, o drag da timeline e o laço de seleção.
 *
 *     node scripts/verify-t81-frame-coalescer.mjs
 *
 * CENÁRIOS:
 *   A — COMPILA: a lib pura por tsc local (sem DOM, sem navegador).
 *   B — SEMÂNTICA (runtime, scheduler falso): N chamadas no mesmo frame →
 *        UMA execução; a ÚLTIMA vence; o frame seguinte executa de novo;
 *        `cancel()` descarta o frame pendente; `pending()` é honesto.
 *   C — WIRING (agulha): os TRÊS call-sites usam o coalescer; o `pointerup`
 *        cancela o frame pendente e aplica o estado final de forma
 *        SÍNCRONA (o drop nunca fica um frame atrasado).
 *   D — FALHA HONESTA: onde o app lê pixels (o espelho da IA e o export),
 *        o bloqueio do navegador (canvas "tainted" — mídia de outra origem
 *        sem CORS) vira erro que EXPLICA, não SecurityError cru.
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const repoRoot = path.resolve(__dirname);
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t81verify-'));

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
function hr(t) {
  console.log(`\n${'='.repeat(68)}\n${t}\n${'='.repeat(68)}`);
}
function src(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8');
}

function compileLib() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom',
    '--esModuleInterop', '--skipLibCheck', '--outDir', tmp,
    path.join('src', 'lib', 'editor', 'frameCoalescer.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

async function main() {
  console.log('[t81-verify] GalaxyCut AI — O COALESCER DE FRAME (t81/F2b)');
  const ms = compileLib();
  console.log(`[t81-verify] lib pura compilada em ${tmp} (${ms} ms)`);

  const require = createRequire(import.meta.url);
  const compiled = path.join(tmp, 'lib', 'editor', 'frameCoalescer.js');
  const modPath = fs.existsSync(compiled) ? compiled : path.join(tmp, 'frameCoalescer.js');
  const { createFrameCoalescer } = require(modPath);

  /* ==================== B — SEMÂNTICA (scheduler falso) ==================== */
  hr('B — SEMÂNTICA: no máximo uma vez por frame, e a última vence');
  {
    // scheduler falso: os frames são disparados à mão (o teste não depende de
    // relógio, navegador ou quadro de animação).
    let frameNo = 0;
    const fila = [];
    const scheduler = {
      request: (cb) => {
        frameNo += 1;
        fila.push({ id: frameNo, cb });
        return frameNo;
      },
      cancel: (id) => {
        const i = fila.findIndex((f) => f.id === id);
        if (i >= 0) fila.splice(i, 1);
      },
    };
    const roda = () => {
      const lote = fila.splice(0, fila.length);
      for (const f of lote) f.cb();
    };

    let executadas = 0;
    let ultima = '';
    const co = createFrameCoalescer(scheduler);

    co.schedule(() => {
      executadas += 1;
      ultima = 'a';
    });
    co.schedule(() => {
      executadas += 1;
      ultima = 'b';
    });
    co.schedule(() => {
      executadas += 1;
      ultima = 'c';
    });
    assert(co.pending() === true, 'há um frame agendado depois da 1ª chamada (pending() honesto)');
    assert(executadas === 0, 'nada rodou ANTES do frame (o trabalho espera o frame)');
    roda();
    assert(executadas === 1, `3 chamadas no mesmo frame → 1 execução (rodou ${executadas})`);
    assert(ultima === 'c', `a ÚLTIMA chamada venceu (rodou "${ultima}")`);
    assert(co.pending() === false, 'depois do frame não há nada pendente');

    co.schedule(() => {
      executadas += 1;
      ultima = 'd';
    });
    roda();
    assert(executadas === 2 && ultima === 'd', 'o frame seguinte executa de novo (nada se perde entre frames)');

    // cancel: o frame pendente é descartado de verdade
    let rodouCancelado = false;
    co.schedule(() => {
      rodouCancelado = true;
    });
    assert(co.pending() === true, 'há frame pendente antes do cancel');
    co.cancel();
    assert(co.pending() === false, 'cancel() limpa o estado (pending() falso)');
    roda();
    assert(rodouCancelado === false, 'o frame cancelado NÃO executou (o drop aplica o estado final à mão)');

    // o cancel não impede o uso seguinte
    let depois = 0;
    co.schedule(() => {
      depois += 1;
    });
    roda();
    assert(depois === 1, 'depois do cancel o coalescer volta a funcionar');
  }

  /* ==================== C — WIRING (agulha nos 3 call-sites) ==================== */
  hr('C — WIRING: playback, drag da timeline e laço de seleção');
  {
    const pb = src('src/lib/editor/playback.ts');
    assert(/import \{ browserFrameScheduler, createFrameCoalescer \} from ["']\.\/frameCoalescer["']/.test(pb), 'playback: importa o coalescer da lib da casa');
    assert(pb.includes('createFrameCoalescer(browserFrameScheduler)'), 'playback: o coalescer é criado com o agendador do navegador');
    assert(pb.includes('this.syncCoalescer.schedule('), 'playback: a sincronização do pool é AGENDADA (não roda na hora da escrita)');
    const subStart = pb.indexOf('useProject.subscribe(');
    const subEnd = pb.indexOf('});', subStart);
    const subscribeBloco = pb.slice(subStart, subEnd);
    assert(!subscribeBloco.includes('this.syncPool()'), 'playback: o subscribe NÃO chama syncPool direto (a varredura virou 1×/frame)');
    assert(subscribeBloco.includes('this.scheduleSync()'), 'playback: o subscribe agenda a sincronização');
    assert(pb.includes('this.syncCoalescer.cancel();'), 'playback: o dispose cancela o frame pendente');

    const tl = src('src/components/editor/Timeline.tsx');
    assert(tl.includes('import { browserFrameScheduler, createFrameCoalescer } from "@/lib/editor/frameCoalescer"'), 'timeline: importa o coalescer da lib da casa');
    assert(tl.includes('const positions = createFrameCoalescer(browserFrameScheduler);'), 'timeline: o drag tem o SEU coalescer');
    assert(tl.includes('positions.schedule(updatePositions);'), 'timeline: o pointermove AGENDA a posição (1×/frame)');
    assert(tl.includes('positions.cancel();') && tl.includes('updatePositions();'), 'timeline: o pointerup cancela o frame e aplica a posição final de forma SÍNCRONA');
    assert(tl.includes('const marqueeFrame = createFrameCoalescer(browserFrameScheduler);'), 'timeline: o laço de seleção tem o SEU coalescer');
    assert(tl.includes('marqueeFrame.schedule('), 'timeline: o laço de seleção agenda (1×/frame)');
    assert(tl.includes('marqueeFrame.cancel();'), 'timeline: o soltar do laço cancela o frame pendente');
    assert(!tl.includes('setMarquee({ ...m });\n      updateSelection(curX, curY);'), 'timeline: o pointermove do laço NÃO escreve o store por evento (era o custo)');
  }

  /* ==================== D — FALHA HONESTA na leitura de pixels ==================== */
  hr('D — FALHA HONESTA: o bloqueio do navegador vira erro que explica');
  {
    const eyes = src('src/lib/agent/eyes/compositeCapture.ts');
    assert(eyes.includes("canvas.toDataURL('image/jpeg', q)") && /try\s*\{[\s\S]{0,600}toDataURL/.test(eyes), 'espelho (a IA): a leitura do canvas é protegida por try/catch');
    assert(eyes.includes('CORS') && eyes.includes('Reimporte o arquivo localmente'), 'espelho (a IA): o erro explica o CORS e o que fazer');

    const ex = src('src/lib/editor/exporter.ts');
    assert((ex.match(/toBlob\(/g) || []).length === 2, 'export: os DOIS toBlob (PNG e JPG) continuam onde estavam');
    const blocoPng = ex.slice(ex.indexOf('exportPng'), ex.indexOf('exportJpg'));
    const blocoJpg = ex.slice(ex.indexOf('exportJpg'), ex.indexOf('downloadBlob'));
    assert(/try\s*\{[\s\S]{0,500}toBlob\(/.test(blocoPng) && /image\/png/.test(blocoPng), 'export: o PNG protegido por try/catch');
    assert(/try\s*\{[\s\S]{0,500}toBlob\(/.test(blocoJpg) && /image\/jpeg/.test(blocoJpg), 'export: o JPG protegido por try/catch');
    assert((ex.match(/getImageData\(0, 0, gw, gh\)/g) || []).length === 1 && /try\s*\{[\s\S]{0,400}getImageData/.test(ex), 'export: o GIF (getImageData) também protegido');
    assert((ex.match(/CORS/g) || []).length >= 3, 'export: as três saídas explicam o CORS (o erro ensina, não estoura)');
  }

  console.log(`\n${'='.repeat(68)}\nRESUMO\n${'='.repeat(68)}`);
  console.log(`verify-t81-frame-coalescer: ${checks} asserções — ${failures.length} FALHAS:`);
  failures.forEach((f) => console.log(`  ✗ ${f}`));
  console.log('SUITE: 54→55 provas (verify-t81-frame-coalescer.mjs entra na família).');
  process.exitCode = failures.length ? 1 : 0;
}

try {
  await main();
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
