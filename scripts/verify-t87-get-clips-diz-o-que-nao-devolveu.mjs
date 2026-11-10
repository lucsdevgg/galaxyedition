#!/usr/bin/env node
/**
 * GalaxyCut AI — [t87/P0] Prova reproduzível: O GET_CLIPS DIZ O QUE NÃO DEVOLVEU.
 *
 * O campo escreveu a causa em uma frase (§4.4): *"cortado silenciosamente
 * para mim é igual a 'não existe'"*. O dono voltou do campo com um
 * "get_clips vazio pós-split". A lista cortava em 200 clipes e o filtro
 * podia voltar vazio — sem dizer o total, sem dizer o resto, sem dizer o
 * próximo passo.
 *
 * A prova mede a lib PURA (src/lib/agent/clipListTruth.ts) — a decisão fora
 * do navegador — e confere que o executor conta, pagina e DECLARA, e que
 * o schema ensina a paginação.
 *
 *     node scripts/verify-t87-get-clips-diz-o-que-nao-devolveu.mjs
 *
 * CENÁRIOS CONTADOS:
 *   A — o vazio tem nome e chão (a timeline NÃO está vazia)
 *   B — o corte declara o resto e o próximo passo (offset)
 *   C — a página inteira é declarada
 *   D — o executor conta, pagina e declara; o schema ensina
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

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t87verify-'));

function compileLib() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'clipListTruth.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

async function main() {
  console.log('[t87-verify] GalaxyCut AI — o get_clips diz o que não devolveu (t87/P0)');
  const ms = compileLib();
  console.log(`[t87-verify] lib pura compilada em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  const compiled = (f) => {
    const root = fs.existsSync(path.join(tmp, f)) ? tmp : path.join(tmp, 'agent');
    return req(path.join(root, f));
  };
  const { clipListTruth } = compiled('clipListTruth.js');

  /* ---------------- A — o vazio tem nome e chão ---------------- */
  hr('A — o VAZIO tem nome e chão (a timeline NÃO está vazia)');

  const vazio = clipListTruth({
    total: 53,
    filtered: 0,
    returned: 0,
    offset: 0,
    limit: 200,
    filters: ['kind=video'],
    tracks: [0, 1, 2],
  });
  assert(vazio.vazio.length > 0, 'o resultado vazio TEM uma frase própria');
  assert(/NÃO está vazia/.test(vazio.vazio), 'a frase diz que a timeline NÃO está vazia');
  assert(/53/.test(vazio.vazio), 'a frase declara o TOTAL (53 clipe(s))');
  assert(/kind=video/.test(vazio.vazio), 'a frase nomeia o filtro que não casou');
  assert(/0 clipe\(s\) lido/.test(vazio.summary), 'o summary também diz que não devolveu nenhum');

  const vazioDeFato = clipListTruth({ total: 0, filtered: 0, returned: 0, offset: 0, limit: 200, filters: [], tracks: [] });
  assert(/realmente vazia/.test(vazioDeFato.summary), 'a timeline VAZIA de verdade é declarada como tal');
  assert(vazioDeFato.vazio === '', 'a timeline vazia não ganha a frase de "filtro que não casa"');

  /* ---------------- B — o corte declara o resto ---------------- */
  hr('B — o CORTE declara o resto e o próximo passo');

  const corte = clipListTruth({
    total: 1300,
    filtered: 1300,
    returned: 200,
    offset: 0,
    limit: 200,
    filters: [],
    tracks: [0, 1, 2, 3],
  });
  assert(corte.truncated === true, 'o corte é declarado (truncated)');
  assert(corte.nextOffset === 200, 'o próximo passo é declarado (offset=200)');
  assert(/200 de 1300/.test(corte.summary), 'o summary diz 200 de 1300');
  assert(/o resto EXISTE/.test(corte.summary), 'o summary diz que o resto EXISTE (não é "não existe")');
  assert(/offset=200/.test(corte.summary), 'o summary ensina o próximo passo');
  assert(/track_index/.test(corte.summary), 'o summary oferece a divisão por faixa');

  const segunda = clipListTruth({
    total: 1300,
    filtered: 1300,
    returned: 200,
    offset: 200,
    limit: 200,
    filters: [],
    tracks: [0, 1, 2, 3],
  });
  assert(segunda.nextOffset === 400, 'a segunda página aponta para a terceira (offset=400)');

  const ultima = clipListTruth({
    total: 1300,
    filtered: 1300,
    returned: 100,
    offset: 1200,
    limit: 200,
    filters: [],
    tracks: [0, 1, 2, 3],
  });
  assert(ultima.truncated === false, 'a última página NÃO é declarada como cortada');
  assert(ultima.nextOffset === null, 'a última página não tem próximo passo (null)');

  /* ---------------- C — a página inteira é declarada ---------------- */
  hr('C — a PÁGINA inteira é declarada');

  const inteiro = clipListTruth({ total: 12, filtered: 12, returned: 12, offset: 0, limit: 200, filters: [], tracks: [0, 1] });
  assert(inteiro.truncated === false, 'a lista inteira não é declarada como cortada');
  assert(/12 clipe\(s\) lido/.test(inteiro.summary), 'a lista inteira diz quantos clipes lidos');
  assert(/A timeline tem 12/.test(inteiro.summary), 'a lista inteira declara o total');

  /* ---------------- D — o executor e o schema ---------------- */
  hr('D — o EXECUTOR conta, pagina e declara; o SCHEMA ensina');

  const ex = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'toolExecutor.ts'), 'utf8');
  const bloco = ex.slice(ex.indexOf('function getClipsDetail'), ex.indexOf('function getClipsDetail') + 9000);
  assert(/clipListTruth\(/.test(bloco), 'o executor usa a lib pura (a mesma que a prova mede)');
  assert(/total: totalTimeline/.test(bloco), 'o retorno declara o total da timeline');
  assert(/filtered: ordenados\.length/.test(bloco), 'o retorno declara quantos casaram com o filtro');
  assert(/returned: out\.length/.test(bloco), 'o retorno declara quantos vieram');
  assert(/truncated: verdade\.truncated/.test(bloco), 'o retorno declara o corte');
  assert(/next_offset: verdade\.nextOffset/.test(bloco), 'o retorno declara o próximo offset');
  assert(/filters: filtros/.test(bloco), 'o retorno nomeia os filtros aplicados');
  assert(/offset\b/.test(bloco) && /limit\b/.test(bloco), 'o executor aceita offset/limit (a página)');
  assert(/Math\.min\(200/.test(bloco), 'a página tem teto (o payload da ponte)');
  assert(/params\.offset/.test(bloco) && /params\.limit/.test(bloco), 'os parâmetros entram pelo schema');

  const reg = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/toolsRegistry.ts'), 'utf8');
  const blocoReg = reg.slice(reg.indexOf("name: 'timeline_get_clips'"), reg.indexOf("name: 'timeline_get_clips'") + 1600);
  assert(/offset:/.test(blocoReg), 'o schema ensina offset');
  assert(/limit:/.test(blocoReg), 'o schema ensina limit');
  assert(/next_offset/.test(blocoReg), 'o schema cita o next_offset (o contrato ensina o que a resposta traz)');

  hr(`RESULTADO — ${checks - failures.length}/${checks} asserções`);
  fs.rmSync(tmp, { recursive: true, force: true });
  if (failures.length > 0) {
    console.log('FALHAS:');
    for (const f of failures) console.log(`  - ${f}`);
    console.log('\n[t87-verify] FALHOU');
    process.exit(1);
  }
  console.log('\n[t87-verify] OK — a lista diz o que veio, o que não veio e como ver o resto.');
  process.exit(0);
}

main().catch((e) => {
  console.error('[t87-verify] ERRO:', e);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  process.exit(1);
});
