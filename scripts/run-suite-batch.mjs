#!/usr/bin/env node
/** R16 C2 — roda a suíte irmã em LOTES (o sandbox mata processos longos).
 *  Uso: node scripts/run-suite-batch.mjs <lote>   (lote = 0..N-1, N = ceil(total/8))
 *  Cada lote = 8 verifies sequenciais; exit code 1 se qualquer falhar.
 *  [t91/P0] o cabeçalho dizia "0..4" e "X/5" — número cravado que mentia
 *  (a suíte já era de 8 lotes). Agora o total é calculado: o lote vale o que
 *  a fotografia viva diz, e o último lote pode vir parcial. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const all = fs.readdirSync(path.join(repoRoot, 'scripts'))
  .filter((f) => f.startsWith('verify-') && f.endsWith('.mjs'))
  .sort();
const BATCH = 8;
const TOTAL_LOTES = Math.ceil(all.length / BATCH);
const idx = Number(process.argv[2] ?? 0);
const slice = all.slice(idx * BATCH, (idx + 1) * BATCH);
if (slice.length === 0) { console.log(`lote ${idx}: vazio (total ${all.length} scripts, ${TOTAL_LOTES} lotes)`); process.exit(0); }
console.log(`\n===== LOTE ${idx + 1}/${TOTAL_LOTES} — ${slice.length} de ${all.length} =====`);
let failed = 0;
for (const f of slice) {
  const t0 = Date.now();
  try {
    const out = execFileSync('node', [path.join('scripts', f)], { cwd: repoRoot, stdio: 'pipe', timeout: 240000 });
    const line = out.toString().split('\n').filter((l) => /RESULTADO|provad|provada/.test(l)).pop() ?? '';
    console.log(`  ✓ ${f} (${((Date.now() - t0) / 1000).toFixed(0)}s) ${line.slice(0, 90)}`);
  } catch (e) {
    failed++;
    const tail = (e.stdout?.toString() ?? '').split('\n').filter((l) => /FALHOU|✗/.test(l)).slice(0, 4);
    console.log(`  ✗ ${f} FALHOU (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    tail.forEach((l) => console.log('      ' + l.slice(0, 120)));
  }
}
console.log(`LOTE ${idx + 1}: ${slice.length - failed}/${slice.length} verdes`);
process.exit(failed ? 1 : 0);
