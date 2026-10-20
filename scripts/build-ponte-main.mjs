#!/usr/bin/env node
/**
 * GalaxyCut AI — [t28-c/C3] build do artefato da PONTE pro processo MAIN.
 *
 * O main.js do desktop é Node/CommonJS puro — ele NÃO consegue require() em
 * TypeScript. Este script compila a cadeia de transporte da ponte (lib PURA)
 * para JS consumível pelo main:
 *
 *   src/lib/agent/ponte/pollHost.ts   (host de loop — t28/C2)
 *     └─ relayClient.ts               (motor de transporte — t30/P2, A3)
 *          └─ protocol.ts             (lista fixa derivada do registry vivo)
 *
 *   → desktop/ponte/*.js              (o artefato que o main require)
 *
 * Regra da casa (derivação viva, zero duplicação): NADA de cópia de código
 * aqui — o artefato NASCE da MESMA fonte que o renderer consome; o verify
 * do seed (verify-ponte-seed.mjs) compila a MESMA cadeia e roda o round-trip
 * nela, então o binário embarca exatamente o que a prova exercitou.
 *
 * Fluxo do empacotamento (ritual G1-G10 do AppImage v1.5.0):
 *   build web (www) → sync-www → **node scripts/build-ponte-main.mjs**
 *   → electron-builder (package.json "files" já inclui o diretório ponte)
 *
 * Sem o artefato, o main.js declara honestamente que o transporte main-side
 * não está disponível naquele build (try/catch no require — a ponte continua
 * funcionando no renderer, como está hoje na t30).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const outDir = path.join(repoRoot, 'desktop', 'ponte');

const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
const args = [
  '--module', 'commonjs',
  '--target', 'es2020',
  '--lib', 'es2020,dom',
  '--esModuleInterop',
  '--skipLibCheck',
  '--declaration', 'false',
  '--outDir', outDir,
  // A cadeia de TRANSPORTE (o main nunca executa tools — fronteira t32-C4).
  // O bridge (execução) fica de FORA deliberadamente: ele mora no renderer,
  // ao lado do toolExecutor e dos gates.
  path.join('src', 'lib', 'agent', 'ponte', 'pollHost.ts'),
];

console.log('[build-ponte-main] compilando a cadeia de transporte da ponte →', path.relative(repoRoot, outDir));
fs.rmSync(outDir, { recursive: true, force: true });
if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });

const expected = ['pollHost.js', 'relayClient.js', 'protocol.js'];
const missing = expected.filter((f) => {
  // o tsc achata a árvore conforme a raiz comum dos inputs — aceita os
  // layouts que a casa já viu (loader resiliente dos verifies, molde L2)
  return ['.', 'ponte', 'agent/ponte', 'lib/agent/ponte', 'src/lib/agent/ponte'].every(
    (sub) => !fs.existsSync(path.join(outDir, sub, f))
  );
});
if (missing.length > 0) {
  console.error(`[build-ponte-main] FALHOU: artefatos ausentes (${missing.join(', ')}) — inspecione ${outDir}`);
  process.exit(1);
}
console.log('[build-ponte-main] OK — artefato pronto pro main require()');
