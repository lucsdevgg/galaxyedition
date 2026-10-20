#!/usr/bin/env node
/**
 * Gera docs/skill-galaxycut-ponte.md a partir do PONTE_SKILL_MD (skill.ts) —
 * a doc servida é BYTE A BYTE a skill que viaja no bloco. Fonte única: o código.
 * Roda UMA vez; depois a prova verify-ponte-skill.mjs trava o par (K3).
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const req = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t30sgen-'));
try {
  const tsc = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = ['--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom', '--esModuleInterop', '--skipLibCheck', '--outDir', tmp, path.join('src', 'lib', 'agent', 'ponte', 'skill.ts')];
  if (fs.existsSync(tsc)) execFileSync(tsc, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  const candidates = [
    path.join(tmp, 'ponte', 'skill.js'),
    path.join(tmp, 'agent', 'ponte', 'skill.js'),
    path.join(tmp, 'lib', 'agent', 'ponte', 'skill.js'),
    path.join(tmp, 'src', 'lib', 'agent', 'ponte', 'skill.js'),
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (found === undefined) throw new Error('skill.js compilado não encontrado');
  const SK = req(found);
  const out = path.join(repoRoot, 'docs', 'skill-galaxycut-ponte.md');
  fs.writeFileSync(out, SK.PONTE_SKILL_MD);
  console.log(`gerado ${out} (${SK.PONTE_SKILL_MD.length} chars)`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
