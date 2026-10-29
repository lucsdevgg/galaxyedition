#!/usr/bin/env node
/**
 * GalaxyCut AI — [r16/A.1+G0] FORCED ALIGNMENT CTC: prova re-executável.
 *
 * O desenho (spec docs/spec-r16-ouvido-cinema.md §A.1, veredito d1-d8 GO) e o
 * gate decretado no veredito (mvsp5vyxglq6x): "G0 é o gate que decide A.1 ANTES
 * de qualquer commit de produto (±20ms no corpus de 1 vídeo) — se não segurar,
 * a peça VOLTA pra pauta com a medição na mão". A MEDIÇÃO rodou (docs/g0-r16a1-
 * alinhamento.md): gate ±20ms NÃO SEGURA (mediana 40ms · máx 80ms contra GT por
 * envelope; fp16 ≡ q4) → A.1 VOLTOU pra pauta — ZERO wiring de produto pousa
 * (sem capability no ModelCenter, sem worker, registry 57 intocado). O que ESTA
 * prova guarda: a LIB medida (ctcAlign.ts — o algoritmo pronto pra pauta) + os
 * artefatos da medição (POC + corpus + GT + relatório).
 *
 *     node scripts/verify-r16a1-alinhamento.mjs
 *
 * CENÁRIOS:
 *   A — COMPILA: tsc local compila ctcAlign (lib PURA, zero imports — molde
 *        t59 findCompiled) e require() volta vivo.
 *   B — TOKENIZAÇÃO: tokenizeWord/tokenizeTranscript com o vocab REAL commitado
 *        (fixture do G0): acentos PT entram, pontuação cai, palavra só-de-lixo →
 *        null; spans por palavra SEM contar o separador '|'.
 *   C — LOG-SOFTMAX: logProbsFromLogits — exp soma 1 por frame, determinístico,
 *        não toca no input.
 *   D — DP VITERBI (logits SINTÉTICOS determinísticos — o algoritmo sem modelo):
 *        D1 token único em frames exatos · D2 dois tokens com pausa · D3 tokens
 *        IDÊNTICOS exigem o blank no meio (regra CTC — nunca pulam) · D4 tokens
 *        DISTINCTOS pular o blank quando ótimo (o move de skip) e NÃO pular
 *        quando o blank domina · D5 alignWords ponta a ponta: palavras → tempos
 *        em s (frameSec 0.02, arredondado a ms).
 *   E — EXTREMOS HONESTOS: transcrição vazia → [], só-lixo → [], logits vazios → [].
 *   F — A MEDIÇÃO NA MÃO (artefatos do G0): fixtures presentes e coerentes
 *        (corpus 12,96s · GT 11 palavras método envelope_sustendado_20ms ·
 *        vocab 46 com <pad>=0 e |=4), POC re-executável com o modelo e dtype,
 *        relatório com o veredito NÃO SEGURA e os números, lib com NOTICE BSD-2.
 */

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const failures = [];
function assert(cond, label) {
  if (cond) { pass++; console.log(`  ok — ${label}`); }
  else { fail++; failures.push(label); console.log(`  FALHOU — ${label}`); }
}
function hr(title) {
  const line = '='.repeat(88);
  console.log(`\n${line}\n${title}\n${line}`);
}

const tmp = fs.mkdtempSync(path.join(repoRoot, '.r16verify-'));
function findCompiled(dir, name) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = findCompiled(p, name); if (r) return r; }
    else if (e.name === name) return p;
  }
  return null;
}

try {
  /* ---------------- A: compila a lib ---------------- */
  hr('A — COMPILA: tsc local → tmp commonjs (lib PURA, zero imports)');
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  execFileSync(
    tscLocal,
    ['--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom',
     '--esModuleInterop', '--skipLibCheck', '--outDir', path.join(tmp, 'lib'),
     path.join('src', 'lib', 'editor', 'ctcAlign.ts')],
    { cwd: repoRoot, stdio: 'pipe' },
  );
  const LIB = require(findCompiled(path.join(tmp, 'lib'), 'ctcAlign.js'));
  assert(
    !!LIB.alignWords && !!LIB.forcedAlignCtc && !!LIB.logProbsFromLogits &&
    !!LIB.tokenizeTranscript && !!LIB.tokenizeWord,
    'A: ctcAlign require() vivo — 5 exports (alignWords, forcedAlignCtc, logProbsFromLogits, tokenize*)',
  );
  const libSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'editor', 'ctcAlign.ts'), 'utf8');
  assert(!/^import /m.test(libSrc), 'A: lib PURA de verdade — zero imports no topo (molde harnessTimelineStore)');
  assert(libSrc.includes('BSD-2-Clause') && libSrc.includes('Max Bain'), 'A: NOTICE BSD-2 da adaptação no cabeçalho (WhisperX alignment.py)');

  /* ---------------- B: tokenização ---------------- */
  hr('B — TOKENIZAÇÃO com o vocab REAL do G0 (fixture commitado)');
  const VOCAB = JSON.parse(fs.readFileSync(path.join(repoRoot, 'scripts', 'fixtures', 'g0', 'vocab-wav2vec2-xlsr53-pt.json'), 'utf8'));
  assert(VOCAB['<pad>'] === 0 && VOCAB['|'] === 4 && Object.keys(VOCAB).length === 46, 'B: fixture do vocab integra (46 tokens, <pad>=0 blank, |=4 separador)');

  let t = LIB.tokenizeWord('Galáxia', VOCAB);
  assert(JSON.stringify(t) === JSON.stringify([VOCAB.g, VOCAB.a, VOCAB.l, VOCAB['á'], VOCAB.x, VOCAB.i, VOCAB.a]), 'B: tokenizeWord minúscula + acento (galáxia → g,a,l,á,x,i,a)');
  assert(LIB.tokenizeWord('—…!@#%', VOCAB) === null, 'B: palavra só de pontuação → null honesto (não alinha, o caller pula)');
  t = LIB.tokenizeWord('«vídeo»', VOCAB);
  assert(JSON.stringify(t) === JSON.stringify([VOCAB.v, VOCAB['í'], VOCAB.d, VOCAB.e, VOCAB.o]), 'B: «» caem fora sem quebrar a palavra');

  const tt = LIB.tokenizeTranscript('olá, mundo!', VOCAB);
  assert(tt.words.length === 2 && tt.words[0] === 'olá,' && tt.words[1] === 'mundo!', 'B: tokenizeTranscript preserva as palavras originais (o texto é do Whisper, caem com acentos E pontuação)');
  assert(
    JSON.stringify(tt.tokens) === JSON.stringify([VOCAB.o, VOCAB.l, VOCAB['á'], VOCAB['|'], VOCAB.m, VOCAB.u, VOCAB.n, VOCAB.d, VOCAB.o, VOCAB['|']]),
    'B: stream de tokens com separador | DEPOIS de cada palavra (ancora a ordem e absorve as pausas)',
  );
  assert(
    JSON.stringify(tt.wordTokenSpans) === JSON.stringify([[0, 3], [4, 9]]),
    'B: spans por palavra SEM contar o separador (a fronteira da palavra é dos chars DELA)',
  );

  /* ---------------- C: log-softmax ---------------- */
  hr('C — LOG-SOFTMAX por frame');
  {
    const T = 3, V = 4;
    const logits = new Float32Array([1, 2, 0, 0, 0, 0, 3, 1, 0.5, 0.5, 0.5, 0.5]);
    const snapshot = Float32Array.from(logits);
    const logp = LIB.logProbsFromLogits(logits, T, V);
    for (let f = 0; f < T; f++) {
      let sum = 0;
      for (let v = 0; v < V; v++) sum += Math.exp(logp[f * V + v]);
      assert(Math.abs(sum - 1) < 1e-6, `C: exp(log-probs) soma 1 no frame ${f} (softmax honesto)`);
    }
    assert(Math.abs(logp[1 * V + 2] - (3 - Math.log(Math.exp(3) + Math.exp(1) + 2))) < 1e-6, 'C: valores exatos (tolerância f32: o logp vive em Float32Array) (frame 1: dominante 3, contrário 1, e os dois 0 somam e^0 cada — softmax completo)');
    assert(Float32Array.from(logits).every((x, i) => x === snapshot[i]), 'C: pura — NÃO toca no input');
  }

  /* ---------------- D: DP Viterbi com logits sintéticos ---------------- */
  hr('D — DP VITERBI: o algoritmo sem modelo (logits sintéticos determinísticos)');
  const BLANK = 0;
  // fundo BLANK-DOMINANTE (+4 em todo frame) e bump de token (+8): sem empates,
  // o path ótimo é único e os frames esperados são exatos — a prova é determinística
  const mk = (T, V) => { const lg = new Float32Array(T * V); for (let t = 0; t < T; t++) lg[t * V] = 4; return lg; };
  const setTok = (lg, t, id, V, val = 8) => { lg[t * V + id] = val; };

  // D1: 'a' ouvido nos frames 3..5
  {
    const V = 3; // 0=blank 1=a 2=b
    const lg = mk(8, V);
    for (let f = 3; f <= 5; f++) setTok(lg, f, 1, V);
    const { starts, ends } = LIB.forcedAlignCtc(LIB.logProbsFromLogits(lg, 8, V), [1], BLANK, V);
    assert(starts[0] === 3 && ends[0] === 5, 'D1: token único — frames exatos 3..5 (começa NO onset, não 1 frame depois)');
  }
  // D2: 'a' 2..4, pausa, 'b' 7..9
  {
    const V = 3;
    const lg = mk(12, V);
    for (let f = 2; f <= 4; f++) setTok(lg, f, 1, V);
    for (let f = 7; f <= 9; f++) setTok(lg, f, 2, V);
    const { starts, ends } = LIB.forcedAlignCtc(LIB.logProbsFromLogits(lg, 12, V), [1, 2], BLANK, V);
    assert(starts[0] === 2 && ends[0] === 4 && starts[1] === 7 && ends[1] === 9, 'D2: dois tokens com pausa — cada um na sua janela exata');
  }
  // D3: tokens IDÊNTICOS exigem o blank no meio (a@2-4, a@7-9): o path NÃO pula
  {
    const V = 3;
    const lg = mk(12, V);
    for (let f = 2; f <= 4; f++) setTok(lg, f, 1, V);
    for (let f = 7; f <= 9; f++) setTok(lg, f, 1, V);
    const { starts, ends } = LIB.forcedAlignCtc(LIB.logProbsFromLogits(lg, 12, V), [1, 1], BLANK, V);
    assert(starts[0] === 2 && ends[0] === 4, "D3a: 1º a nos frames 2..4");
    assert(starts[1] === 7 && ends[1] === 9, "D3b: 2º a idêntico em 7..9 — o blank do meio foi visitado (regra CTC: tokens iguais NUNCA pulam)");
  }
  // D4a: DISTINCTOS adjacentes ótimos no skip — 'a'@5-6, 'b'@7: b começa em 7
  {
    const V = 3;
    const lg = mk(9, V);
    for (let f = 5; f <= 6; f++) setTok(lg, f, 1, V);
    setTok(lg, 7, 2, V);
    const { starts, ends } = LIB.forcedAlignCtc(LIB.logProbsFromLogits(lg, 9, V), [1, 2], BLANK, V);
    assert(starts[0] === 5 && ends[0] === 6, 'D4a: a em 5..6');
    assert(starts[1] === 7 && ends[1] === 7, 'D4a: b começa em 7 — o SKIP sobre o blank entre tokens distintos removeu o atraso sistemático de 1 frame no onset (medido no G0)');
  }
  // D4b: com blank DOMINANTE entre eles, o path respeita o blank: b começa 8
  {
    const V = 3;
    const lg = mk(10, V);
    for (let f = 5; f <= 6; f++) setTok(lg, f, 1, V);
    setTok(lg, 7, 0, V, 9); // blank forte no 7
    setTok(lg, 8, 2, V);
    const { starts } = LIB.forcedAlignCtc(LIB.logProbsFromLogits(lg, 10, V), [1, 2], BLANK, V);
    assert(starts[1] === 8, 'D4b: com o blank dominante o path passa POR ele — b em 8 (o skip é ótimo-quando-ótimo, nunca obrigatório)');
  }
  // D5: alignWords ponta a ponta — mini-vocab SINTÉTICO coerente com a largura V=4
  // do logit (o vocab real do G0 tem ids até 45 — incompatível com logits V=3)
  {
    const V = 4; // 0=blank 1=a 2=b 3='|'
    const MINI = { '<pad>': 0, a: 1, b: 2, '|': 3 };
    const lg = mk(12, V);
    for (let f = 2; f <= 3; f++) setTok(lg, f, 1, V);  // 'a' 2..3
    for (let f = 5; f <= 6; f++) setTok(lg, f, 3, V, 6); // '|' 5..6 (o separador também tem casa)
    for (let f = 8; f <= 10; f++) setTok(lg, f, 2, V);   // 'b' 8..10
    const words = LIB.alignWords(lg, V, MINI['<pad>'], MINI, 'a b', 0.02);
    assert(words.length === 2, 'D5: 2 palavras alinhadas');
    assert(words[0].word === 'a' && words[0].start === 0.04 && words[0].end === 0.08, 'D5: a em 0.040..0.080 (frames 2..3 × 0.02, end fecha o frame — SEM contar o separador)');
    assert(words[1].word === 'b' && words[1].start === 0.16 && words[1].end === 0.22, 'D5: b em 0.160..0.220 (frames 8..10)');
  }

  /* ---------------- E: extremos honestos ---------------- */
  hr('E — EXTREMOS HONESTOS');
  {
    const V = 3;
    assert(LIB.alignWords(mk(5, V), V, BLANK, VOCAB, '', 0.02).length === 0, 'E: transcrição vazia → [] (nada inventado)');
    assert(LIB.alignWords(mk(5, V), V, BLANK, VOCAB, '!!! ???', 0.02).length === 0, 'E: transcrição só-de-lixo → [] (palavras sem token nenhum caem honestas)');
    assert(LIB.alignWords(new Float32Array(0), V, BLANK, VOCAB, 'olá mundo', 0.02).length === 0, 'E: logits vazios (T=0) → [] (guarda da divisão)');
  }

  /* ---------------- F: a medição na mão ---------------- */
  hr('F — A MEDIÇÃO NA MÃO (artefatos do G0 commitados — a peça volta pra pauta COM os números)');
  const FIX = path.join(repoRoot, 'scripts', 'fixtures', 'g0');
  assert(fs.existsSync(path.join(FIX, 'corpus-r16a1.wav')), 'F: corpus commitado (scripts/fixtures/g0/corpus-r16a1.wav)');
  const gt = JSON.parse(fs.readFileSync(path.join(FIX, 'ground-truth.json'), 'utf8'));
  assert(gt.gt_metodo === 'envelope_sustentado_20ms' && gt.palavras.length === 11 && Math.abs(gt.duracao_s - 12.9593) < 0.01, 'F: ground truth commitado — 11 palavras, método envelope_sustentado_20ms, 12.96s');
  assert(gt.palavras.every((p) => typeof p.start_s === 'number' && typeof p.end_s === 'number' && p.start_s < p.end_s), 'F: GT por palavra com start < end (span válido, quantizado a 20ms)');
  const poc = fs.readFileSync(path.join(repoRoot, 'scripts', 'poc-r16a1-g0.mjs'), 'utf8');
  assert(poc.includes('onnx-community/wav2vec2-large-xlsr-53-portuguese-ONNX') && poc.includes('Xenova/whisper-base') && poc.includes('return_timestamps: "word"'), 'F: POC re-executável — o MESMO modelo w2v2 PT + a régua whisper word-sync (a cadeia do worker)');
  assert(poc.includes('ctcAlign.ts'), 'F: o POC mede a LIB REAL (transpila do fonte — nada de cópia do algoritmo na prova)');
  const doc = fs.readFileSync(path.join(repoRoot, 'docs', 'g0-r16a1-alinhamento.md'), 'utf8');
  assert(doc.includes('NÃO SEGURA') && doc.includes('mediana 40') && doc.includes('máx 80'), 'F: relatório G0 com o veredito de números (gate NÃO SEGURA — mediana 40ms · máx 80ms) na mesa');
  assert(doc.includes('VOLTA pra pauta'), 'F: relatório registra o decreto cumprido (A.1 volta pra pauta com a medição na mão)');
  assert(doc.includes('fp16') && doc.includes('q4'), 'F: relatório registra o achado de dtype (fp16 ≡ q4 — a quantização NÃO é o limitante)');

  hr(`RESULTADO: ${pass} ok · ${fail} falhou`);
  if (fail > 0) { console.log('\nFALHAS:'); failures.forEach((f) => console.log(' — ' + f)); process.exit(1); }
  process.exit(0);
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
