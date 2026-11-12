#!/usr/bin/env node
/**
 * GalaxyCut AI — [t84/P0] Prova reproduzível: O MAPA DO CORTE.
 *
 * O campo pediu o mapa e não recebeu: depois de `timeline_remove_silences`
 * (e da irmã `remove_fillers`) a IA ficava sem saber QUAL clipe novo é
 * QUAL trecho de fala, e sem os tempos na TIMELINE. O retorno agora amarra
 * os três: trecho no arquivo ⇄ clip_id novo ⇄ onde ele ficou na timeline.
 *
 * A prova roda a lib PURA (src/lib/agent/corteMapa.ts) — a matemática do
 * mapa fora do navegador — e confere que o EXECUTOR devolve esses campos
 * nas DUAS irmãs e que o schema e o contrato ensinam o mapa.
 *
 *     node scripts/verify-t84-mapa-do-corte.mjs
 *
 * CENÁRIOS CONTADOS:
 *   A — a matemática do mapa (a amarra com a timeline)
 *   B — o mapa do que SAIU (os trechos cortados)
 *   C — a linha compacta do summary
 *   D — o executor devolve o mapa NAS DUAS irmãs
 *   E — o schema e o contrato ensinam o mapa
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
/* Compilação da lib pura (molde do verify-t81)                         */
/* ------------------------------------------------------------------ */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t84verify-'));

function compileLib() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'corteMapa.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  console.log('[t84-verify] GalaxyCut AI — o mapa do corte (t84/P0)');
  const ms = compileLib();
  console.log(`[t84-verify] lib pura compilada em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  const compiled = (f) => {
    const root = fs.existsSync(path.join(tmp, f)) ? tmp : path.join(tmp, 'agent');
    return req(path.join(root, f));
  };
  const { buildFalaMapa, buildCortadoMapa, mapaResumo } = compiled('corteMapa.js');

  /* ---------------- A — a matemática do mapa ---------------- */
  hr('A — a MATEMÁTICA do mapa (a amarra com a timeline)');

  const trechos = [
    { start: 0.4, end: 3.2 },
    { start: 5.1, end: 9.8 },
    { start: 12.0, end: 15.25 },
  ];
  const clipes = [
    { id: 'c1_s0_ab12', startSec: 0, durationSec: 2.8 },
    { id: 'c1_s1_cd34', startSec: 2.8, durationSec: 4.7 },
    { id: 'c1_s2_ef56', startSec: 7.5, durationSec: 3.25 },
  ];
  const mapa = buildFalaMapa(trechos, clipes);

  assert(mapa.length === 3, 'o mapa tem um bloco por trecho de fala');
  assert(mapa[0].clip_id === 'c1_s0_ab12', 'o bloco amarra com o clip_id novo');
  assert(Math.abs(mapa[0].dur - 2.8) < 1e-6, 'a duração do bloco é a do trecho');
  assert(mapa[0].timeline_start_sec === 0, 'o bloco sabe onde ficou na timeline');
  assert(Math.abs(mapa[1].timeline_start_sec - 2.8) < 1e-6, 'o segundo bloco começa onde o primeiro termina');
  assert(Math.abs(mapa[2].timeline_end_sec - 10.75) < 1e-6, 'o último bloco fecha o fim na timeline');
  assert(mapa[2].start === 12 && mapa[2].end === 15.25, 'o bloco guarda o trecho NO ARQUIVO ORIGINAL');
  assert(mapa[0].index === 0 && mapa[2].index === 2, 'os blocos são numerados (a IA pode citar "bloco 3")');

  const semClipes = buildFalaMapa(trechos, []);
  assert(semClipes[0].clip_id === '', 'sem clipe novo, o mapa não inventa id (campo vazio, não mentira)');
  assert(Math.abs(semClipes[0].timeline_end_sec - 2.8) < 1e-6, 'sem clipe, o fim na timeline cai no trecho (degradada honesta)');

  /* ---------------- B — o mapa do que SAIU ---------------- */
  hr('B — o mapa do que SAIU (os trechos cortados)');

  const cortados = buildCortadoMapa([
    { start: 3.2, end: 5.1 },
    { start: 9.8, end: 12.0 },
  ]);
  assert(cortados.length === 2, 'os trechos cortados vêm no mapa');
  assert(Math.abs(cortados[0].dur - 1.9) < 1e-6, 'a duração do corte é calculada');
  assert(cortados[1].start === 9.8 && cortados[1].end === 12, 'o corte guarda os limites exatos');

  /* ---------------- C — a linha compacta do summary ---------------- */
  hr('C — a LINHA compacta do summary');

  const linha = mapaResumo(mapa);
  assert(/MAPA DA FALA \(3 blocos\)/.test(linha), 'o summary diz quantos blocos são');
  assert(/0\.4–3\.2s→c1_s0_ab12@0\.0s/.test(linha), 'o summary amarra trecho ⇄ clip ⇄ timeline');
  assert(!/\.\.\./.test(linha), 'com poucos blocos, o summary não corta nada');
  const linhaLonga = mapaResumo(buildFalaMapa(Array.from({ length: 9 }, (_, i) => ({ start: i, end: i + 0.5 })), []));
  assert(/…\(\+3\)/.test(linhaLonga), 'com muitos blocos, o summary resume o resto honestamente (+3)');
  assert(mapaResumo([]) === '', 'sem blocos, o summary não inventa mapa');

  /* ---------------- D — o executor devolve o mapa NAS DUAS irmãs ---------------- */
  hr('D — o EXECUTOR devolve o mapa NAS DUAS irmãs');

  const src = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'toolExecutor.ts'), 'utf8');
  const blocoSilences = src.slice(src.indexOf('async function removeSilences'), src.indexOf('function applySpeed'));
  const blocoFillers = src.slice(src.indexOf('async function removeFillers'), src.indexOf('async function removeFillers') + 9000);

  for (const [nome, bloco] of [['remove_silences', blocoSilences], ['remove_fillers', blocoFillers]]) {
    assert(/speech_segments:/.test(bloco), `${nome}: o retorno traz data.speech_segments`);
    assert(/removed_ranges:/.test(bloco), `${nome}: o retorno traz data.removed_ranges`);
    assert(/clips_created:/.test(bloco), `${nome}: o retorno traz data.clips_created`);
    assert(/buildFalaMapa\(/.test(bloco), `${nome}: o mapa vem da lib pura (a mesma que a prova mede)`);
  }
  assert(/new_duration_sec:/.test(blocoSilences), 'remove_silences: o retorno traz a duração nova');
  assert(/mapaResumo\(/.test(blocoSilences) && /mapaResumo\(/.test(blocoFillers), 'o mapa também vai no summary das DUAS');
  assert(/segments: (speechSegments|windowSpeech)\.map/.test(blocoSilences), 'a chave antiga `segments` continua (nada quebra quem já lia) — [t90/P0] agora mapeia windowSpeech (o trecho do clipe, não o arquivo inteiro)');

  /* ---------------- E — o schema e o contrato ensinam ---------------- */
  hr('E — o SCHEMA e o CONTRATO ensinam o mapa');

  const reg = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/toolsRegistry.ts'), 'utf8');
  assert(/t84\/P0\] Devolve o MAPA/.test(reg), 'o registry declara o mapa no remove_silences');
  assert(/t84\/P0\] Devolve o MAPA/.test(reg), 'o registry declara o mapa no remove_fillers');
  const skillSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/ponte/skill.ts'), 'utf8');
  assert(/t84\/P0\]/.test(skillSrc), 'o contrato (fonte única) declara o mapa');
  assert(/speech_segments/.test(skillSrc), 'o contrato nomeia o campo speech_segments');
  const doc = fs.readFileSync(path.join(repoRoot, 'docs/skill-galaxycut-ponte.md'), 'utf8');
  assert(/speech_segments/.test(doc), 'o doc gerado traz o mapa (fonte única sem drift)');

  /* ---------------- resumo ---------------- */
  hr(`RESULTADO — ${checks - failures.length}/${checks} asserções`);
  if (failures.length > 0) {
    console.log('FALHAS:');
    for (const f of failures) console.log(`  - ${f}`);
    console.log('\n[t84-verify] FALHOU');
    process.exit(1);
  }
  console.log('\n[t84-verify] OK — o corte devolve o mapa: trecho ⇄ clipe novo ⇄ timeline.');
  process.exit(0);
}

main().catch((e) => {
  console.error('[t84-verify] ERRO:', e);
  process.exit(1);
});
