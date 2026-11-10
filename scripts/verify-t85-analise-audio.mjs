#!/usr/bin/env node
/**
 * GalaxyCut AI — [t85/P0] Prova reproduzível: A ANÁLISE DE ÁUDIO.
 *
 * O campo (rodada v1.7.11, `feedback-fluidez-v1711`) mediu e reclamou:
 * **"Sem análise de áudio"** — nenhuma das 12 ferramentas de áudio testadas
 * existia; e o resumo de uma linha do feedback foi: *"o que impede a qualidade
 * não é velocidade: é eu estar cego (sem frame composto) e surdo (sem mapa de
 * fala)"*. Sem o áudio medido, toda sincronia sai PROPORCIONAL: a imagem entra
 * onde o agente chutou, o corte cai no meio da palavra, o b-roll cobre a voz.
 *
 * A prova roda a lib PURA (src/lib/agent/audioPeaks.ts) contra um SINAL
 * SINTÉTICO de tempo CONHECIDO (burst em 1,0 s e 2,0 s) — a matemática é
 * conferida em milissegundos, sem navegador — e depois confere que o
 * EXECUTOR devolve os campos, que o schema e o contrato ensinam a régua.
 *
 *     node scripts/verify-t85-analise-audio.mjs
 *
 * CENÁRIOS CONTADOS:
 *   A — a matemática: envelope, fala e silêncios (sinal sintético)
 *   B — os ataques de sílaba (o onset cai NA SÍLABA)
 *   C — o executor: os campos, o envelope enxuto e os tempos na timeline
 *   D — o schema e o contrato ensinam a régua
 *   E — a ponte herda a tool (a lista viva)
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
/* Compilação da lib pura (molde do verify-t84)                        */
/* ------------------------------------------------------------------ */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t85verify-'));

function compileLib() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'audioPeaks.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* ------------------------------------------------------------------ */
/* O SINAL SINTÉTICO — a verdade conocida                             */
/* ------------------------------------------------------------------ */

const SR = 16000;
function sinalDeTeste() {
  const dur = 3.0;
  const pcm = new Float32Array(Math.round(SR * dur));
  const janelas = [
    { start: 1.0, end: 1.2, amp: 0.5 },
    { start: 2.0, end: 2.25, amp: 0.25 },
  ];
  for (const j of janelas) {
    const i0 = Math.round(j.start * SR);
    const i1 = Math.round(j.end * SR);
    for (let i = i0; i < i1 && i < pcm.length; i++) {
      // tom senoidal: energia constante dentro da janela
      pcm[i] = j.amp * Math.sin((2 * Math.PI * 440 * i) / SR);
    }
  }
  return pcm;
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  console.log('[t85-verify] GalaxyCut AI — a análise de áudio (t85/P0)');
  const ms = compileLib();
  console.log(`[t85-verify] lib pura compilada em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  const compiled = (f) => {
    const root = fs.existsSync(path.join(tmp, f)) ? tmp : path.join(tmp, 'agent');
    return req(path.join(root, f));
  };
  const { analyzePeaks, ampToDb } = compiled('audioPeaks.js');

  /* ---------------- A — a matemática ---------------- */
  hr('A — a MATEMÁTICA (envelope, fala e silêncios)');

  const pcm = sinalDeTeste();
  const res = analyzePeaks(pcm, SR, { windowMs: 25, thresholdDb: -32, minSilenceMs: 250 });

  assert(res.envelope.length === Math.ceil(pcm.length / (SR * 0.025)), 'o envelope tem uma janela por 25 ms');
  const janelaDe = (t) => res.envelope[Math.floor(t / (res.windowMs / 1000))];
  assert(janelaDe(0.5) <= -60, `o silêncio mede o piso (${janelaDe(0.5)} dBFS em 0,5 s)`);
  // o RMS de uma senoide de amplitude A é A/√2 → 20·log10(0,5/√2) = −9,03 dBFS
  const rmsEsperado = (amp) => 20 * Math.log10(amp / Math.SQRT2);
  assert(Math.abs(janelaDe(1.1) - rmsEsperado(0.5)) < 0.5, `o burst forte mede o RMS da senoide (~${rmsEsperado(0.5).toFixed(2)} dBFS; medido ${janelaDe(1.1).toFixed(2)})`);
  assert(Math.abs(janelaDe(2.1) - rmsEsperado(0.25)) < 0.5, `o burst fraco mede ~${rmsEsperado(0.25).toFixed(2)} dBFS (medido ${janelaDe(2.1).toFixed(2)})`);
  assert(Math.abs(res.peakDb - (-6.02)) < 0.2, `o pico global mede -6 dBFS (medido ${res.peakDb})`);
  assert(Math.abs(res.durationSec - 3.0) < 1e-6, 'a duração medida bate com o sinal (3,00 s)');

  assert(res.speechSegments.length === 2, `a fala foi dividida em 2 trechos (veio ${res.speechSegments.length})`);
  const s0 = res.speechSegments[0];
  assert(Math.abs(s0.start - 1.0) < 0.03, `o primeiro trecho começa no burst (1,00 s; veio ${s0.start})`);
  assert(Math.abs(s0.end - 1.2) < 0.05, `o primeiro trecho fecha no fim do burst (1,20 s; veio ${s0.end})`);
  const s1 = res.speechSegments[1];
  assert(Math.abs(s1.start - 2.0) < 0.03, `o segundo trecho começa no segundo burst (2,00 s; veio ${s1.start})`);
  assert(Math.abs(s1.end - 2.25) < 0.05, `o segundo trecho fecha no fim (2,25 s; veio ${s1.end})`);

  assert(res.silences.length >= 3, `os vãos foram medidos (${res.silences.length} silêncios)`);
  const vao = res.silences.find((s) => Math.abs(s.start - 1.2) < 0.06);
  assert(!!vao, 'o vão entre os dois bursts existe');
  if (vao) assert(Math.abs(vao.len - 0.8) < 0.06, `o vão entre 1,2 s e 2,0 s dura ~0,8 s (medido ${vao.len})`);
  assert(res.silences.every((s) => s.len >= 0.25 - 1e-9), 'nenhum silêncio abaixo do mínimo entrou na lista');

  /* ---------------- B — os ataques de sílaba ---------------- */
  hr('B — os ATAQUES de sílaba (o onset cai NA sílaba)');

  assert(res.onsets.length >= 2, `os ataques foram detectados (${res.onsets.length})`);
  const o0 = res.onsets.find((t) => Math.abs(t - 1.0) < 0.06);
  assert(!!o0, `o primeiro ataque cai no início do burst (1,00 s; veio ${o0 ?? 'nenhum'})`);
  const o1 = res.onsets.find((t) => Math.abs(t - 2.0) < 0.06);
  assert(!!o1, `o segundo ataque cai no início do segundo burst (2,00 s; veio ${o1 ?? 'nenhum'})`);
  assert(res.onsets.every((t) => t >= 0.95 && t <= 2.1), 'NENHUM ataque inventado no silêncio');

  // um sinal com SÍLÁBAS marcadas: 4 ataques separados por 150 ms
  const silabas = new Float32Array(SR * 2);
  for (const t0 of [0.2, 0.45, 0.7, 0.95]) {
    const i0 = Math.round(t0 * SR);
    for (let i = i0; i < i0 + SR * 0.06 && i < silabas.length; i++) {
      silabas[i] = 0.4 * Math.sin((2 * Math.PI * 500 * i) / SR) * (1 - (i - i0) / (SR * 0.06));
    }
  }
  const res2 = analyzePeaks(silabas, SR, { windowMs: 25, thresholdDb: -32 });
  assert(res2.onsets.length >= 3, `as sílabas separadas viram ataques distintos (${res2.onsets.length} em 4 sílabas)`);

  assert(ampToDb(0) === -120, 'o silêncio absoluto mede o piso declarado (-120 dBFS, não -Infinity)');
  assert(Math.abs(ampToDb(1) - 0) < 1e-9, 'a amplitude 1 mede 0 dBFS');

  /* ---------------- C — o executor ---------------- */
  hr('C — o EXECUTOR (os campos, o envelope enxuto, os tempos na timeline)');

  const ex = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'toolExecutor.ts'), 'utf8');
  const bloco = ex.slice(ex.indexOf('async function analyzePeaksTool'), ex.indexOf('async function analyzePeaksTool') + 9000);
  assert(/case 'audio_analyze_peaks':/.test(ex), 'o executor despacha audio_analyze_peaks');
  assert(/return analyzePeaksTool\(ctx, params\);/.test(ex), 'o case chama analyzePeaksTool');
  assert(/analyzePeaks\(/.test(bloco), 'o executor usa a lib pura (a mesma que a prova mede)');
  assert(/speech_segments:/.test(bloco), 'o retorno traz data.speech_segments');
  assert(/silences,/.test(bloco), 'o retorno traz data.silences');
  assert(/onsets: res\.onsets/.test(bloco), 'o retorno traz data.onsets');
  assert(/envelope,/.test(bloco), 'o retorno traz data.envelope');
  assert(/timeline_start:/.test(bloco) && /timeline_end:/.test(bloco), 'os tempos vêm NA TIMELINE (não só no arquivo)');
  assert(/MAX_POINTS = 600/.test(bloco), 'o envelope viaja enxuto (teto de pontos declarado — a ponte tem teto de payload)');
  assert(/envelope_step_ms: stepMs/.test(bloco), 'o passo real do envelope é declarado (nada de dado inventado)');
  assert(/decodeClipPcm\(/.test(bloco), 'o áudio é o PCM DECODIFICADO de verdade (não uma estimativa)');

  /* ---------------- D — o schema e o contrato ensinam ---------------- */
  hr('D — o SCHEMA e o CONTRATO ensinam a régua');

  const reg = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/toolsRegistry.ts'), 'utf8');
  assert(/name: 'audio_analyze_peaks'/.test(reg), 'a tool está no registry');
  assert(/audio_analyze_peaks/.test(reg) && /onsets/.test(reg), 'o schema nomeia os ataques de sílaba');
  assert(/clip_id/.test(reg.slice(reg.indexOf("name: 'audio_analyze_peaks'"), reg.indexOf("name: 'audio_analyze_peaks'") + 1400)), 'o schema aceita clip_id');
  assert(/media_name/.test(reg.slice(reg.indexOf("name: 'audio_analyze_peaks'"), reg.indexOf("name: 'audio_analyze_peaks'") + 1400)), 'o schema aceita media_name');
  assert(/69 Official/.test(reg), 'o header do registry re-medido (69 tools)');

  const skillSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/ponte/skill.ts'), 'utf8');
  assert(/t85\/P0\]/.test(skillSrc), 'o contrato (fonte única) declara a análise de áudio');
  assert(/audio_analyze_peaks/.test(skillSrc), 'o contrato nomeia a tool');
  assert(/onsets/.test(skillSrc), 'o contrato ensina o uso (ataque de sílaba, não chute)');
  const doc = fs.readFileSync(path.join(repoRoot, 'docs/skill-galaxycut-ponte.md'), 'utf8');
  assert(/audio_analyze_peaks/.test(doc), 'o doc gerado traz a tool (fonte única sem drift)');

  /* ---------------- E — a ponte herda a tool ---------------- */
  hr('E — a PONTE herda a tool (a lista viva)');

  const proto = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/ponte/protocol.ts'), 'utf8');
  const proibidas = proto.slice(proto.indexOf('PONTE_FORBIDDEN_TOOLS'), proto.indexOf('PONTE_FORBIDDEN_TOOLS') + 700);
  assert(!/audio_analyze_peaks/.test(proibidas), 'a análise de áudio NÃO é INTERNAL-ONLY (a IA externa precisa dela)');
  assert(/PONTE_EDITING_ACTIONS: readonly string\[\] = GALAXYCUT_AI_TOOLS/.test(proto), 'a ponte deriva a lista do registry (a tool entra sozinha)');

  /* ---------------- resumo ---------------- */
  hr(`RESULTADO — ${checks - failures.length}/${checks} asserções`);
  fs.rmSync(tmp, { recursive: true, force: true });
  if (failures.length > 0) {
    console.log('FALHAS:');
    for (const f of failures) console.log(`  - ${f}`);
    console.log('\n[t85-verify] FALHOU');
    process.exit(1);
  }
  console.log('\n[t85-verify] OK — o áudio é medido: envelope, fala, silêncios e ataques de sílaba.');
  process.exit(0);
}

main().catch((e) => {
  console.error('[t85-verify] ERRO:', e);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  process.exit(1);
});
