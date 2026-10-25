#!/usr/bin/env node
/**
 * smoke-t56-qa-visual.mjs — SMOKE da lib pura ANTES do wiring (lição t48/t53:
 * a prova viva pega bug MEU antes de contaminar o executor). O verify
 * completo (verify-t56-qa-visual.mjs) vem no C3 com wiring + limites.
 *
 * Planta um defeito por check (a1-a8) e exige: achado no check certo com a
 * severidade certa + determinismo byte a byte + os 3 idiomas vivos.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const repoRoot = process.cwd();
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t56smoke-'));
let QA = null;
try {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  execFileSync(
    tscLocal,
    [
      '--module', 'commonjs',
      '--target', 'es2020',
      '--lib', 'es2020,dom',
      '--esModuleInterop',
      '--skipLibCheck',
      '--strict',
      '--outDir', tmp,
      path.join('src', 'lib', 'agent', 'qaVisualAudit.ts'),
    ],
    { cwd: repoRoot, stdio: 'pipe' },
  );
  const nodeRequire = createRequire(path.join(tmp, 'noop.js'));
  QA = nodeRequire(path.join(tmp, 'qaVisualAudit.js'));

  // régua monoespaçada DETERMINÍSTICA injetada (a prova da lib não tem canvas)
  const ruler = (text, fontPx) => text.length * fontPx * 0.6;
  const canvas = { w: 1920, h: 1080 };
  let pass = 0;
  const ok = (cond, msg) => {
    if (!cond) {
      console.error(`SMOKE FALHOU: ${msg}`);
      process.exit(1);
    }
    pass++;
  };

  // ---- a1: palavra indomável (token > maxW=1690) ----
  // "AAAA…" 300 chars × 0.6 × size… com size=100*1080/1080=100px → 300*60=18000px > 1690 ✓
  const r1 = QA.auditTimelineVisual({
    clips: [{ id: 'cap1', trackIndex: 2, startSec: 0, durationSec: 2, text: { content: 'A'.repeat(300), font: 'Inter', size: 100, color: '#fff', bold: false, align: 'center', strokeW: 0, bg: '', bgPad: 0 } }],
    canvas,
  }, { measureText: ruler });
  ok(r1.findings.some((f) => f.check === 'a1' && f.severity === 'erro' && f.clipId === 'cap1'), 'a1 indomável = erro no clipe certo');

  // ---- a2: legenda fora do canvas (x=1.1 → cx além da borda) ----
  const r2 = QA.auditTimelineVisual({
    clips: [{ id: 'cap2', trackIndex: 2, startSec: 0, durationSec: 2, x: 1.1, y: 0, text: { content: 'olá', font: 'Inter', size: 100, color: '#fff', bold: false, align: 'center', strokeW: 0, bg: '', bgPad: 0 } }],
    canvas,
  }, { measureText: ruler });
  ok(r2.findings.some((f) => f.check === 'a2' && f.severity === 'erro' && f.clipId === 'cap2'), 'a2 fora do canvas = erro');

  // ---- a3: duas legendas cruzadas na mesma faixa ----
  const cap = (id, s, d) => ({ id, trackIndex: 2, startSec: s, durationSec: d, isCaption: true, text: { content: 'x', font: 'Inter', size: 80, color: '#fff', bold: false, align: 'center', strokeW: 0, bg: '', bgPad: 0 } });
  const r3 = QA.auditTimelineVisual({
    clips: [cap('c1', 0, 2), cap('c2', 1, 2)],
    canvas,
  }, { measureText: ruler });
  ok(r3.findings.some((f) => f.check === 'a3' && f.severity === 'erro'), 'a3 cruzamento = erro');

  // ---- a4: contraste ruim (amarelo sobre branco ≈ 1.07:1 < 2:1 = erro) ----
  const r4 = QA.auditTimelineVisual({
    clips: [{ id: 'cap4', trackIndex: 2, startSec: 0, durationSec: 2, text: { content: 'oi', font: 'Inter', size: 80, color: '#ffff00', bg: '#ffffff', bold: false, align: 'center', strokeW: 0, bgPad: 0 } }],
    canvas,
  }, { measureText: ruler });
  ok(r4.findings.some((f) => f.check === 'a4' && f.severity === 'erro'), 'a4 contraste 1:1 = erro');

  // ---- a5: gap gigante na faixa 0 (30%+ da duração) ----
  const r5 = QA.auditTimelineVisual({
    clips: [
      { id: 'v1', trackIndex: 0, startSec: 0, durationSec: 2 },
      { id: 'v2', trackIndex: 0, startSec: 5, durationSec: 2 },
    ],
    canvas,
  }, { measureText: ruler });
  ok(r5.findings.some((f) => f.check === 'a5' && f.severity === 'erro'), 'a5 gap 3s/7s = 43% = erro');

  // ---- a6: vídeo principal mudado sob legenda (estático) ----
  const r6 = QA.auditTimelineVisual({
    clips: [
      { id: 'vid', trackIndex: 0, startSec: 0, durationSec: 4, mediaUrl: 'blob:v', mediaKind: 'video', muted: true },
      cap('cap6', 0, 3),
    ],
    canvas,
  }, { measureText: ruler });
  ok(r6.findings.some((f) => f.check === 'a6' && f.severity === 'erro' && f.clipId === 'vid'), 'a6 vídeo mudado na faixa 0 = erro');
  ok(r6.findings.some((f) => f.check === 'meta' && f.severity === 'info'), 'a6 sem PCM = nota honesta de rodada (meta)');

  // ---- a7: word-sync estourando o clipe ----
  const r7 = QA.auditTimelineVisual({
    clips: [{ id: 'cap7', trackIndex: 2, startSec: 0, durationSec: 1, isCaption: true, text: { content: 'uma palavra', font: 'Inter', size: 80, color: '#fff', bold: false, align: 'center', strokeW: 0, bg: '', bgPad: 0, words: [{ w: 'palavra', s: 0, e: 3 }] } }],
    canvas,
  }, { measureText: ruler });
  ok(r7.findings.some((f) => f.check === 'a7' && f.severity === 'erro' && f.clipId === 'cap7'), 'a7 palavra termina 3s num clipe de 1s = erro');

  // ---- a8: clipping sustentado via PCM injetado (square wave no teto) ----
  const sr = 48000;
  const pcm = new Float32Array(sr * 1); // 1s de square no teto
  for (let i = 0; i < pcm.length; i++) pcm[i] = i % 2 === 0 ? 1 : -1;
  const r8 = QA.auditTimelineVisual({
    clips: [{ id: 'aud', trackIndex: 3, startSec: 0, durationSec: 1, mediaUrl: 'blob:a' }],
    canvas,
  }, { measureText: ruler, pcmOf: (c) => (c.id === 'aud' ? { pcm, sampleRate: sr } : null) });
  ok(r8.findings.some((f) => f.check === 'a8' && f.severity === 'aviso' && f.clipId === 'aud'), 'a8 square no teto = aviso de clipping');

  // ---- determinismo byte a byte (relógio fixo) ----
  const clipsD = [
    { id: 'v', trackIndex: 0, startSec: 0, durationSec: 3, mediaUrl: 'blob:v', mediaKind: 'video' },
    cap('c', 1, 4),
  ];
  const deps = { measureText: ruler, nowMs: () => 123456 };
  const d1 = JSON.stringify(QA.auditTimelineVisual({ clips: clipsD, canvas }, deps));
  const d2 = JSON.stringify(QA.auditTimelineVisual({ clips: clipsD, canvas }, deps));
  ok(d1 === d2, 'determinismo: 2 corridas idênticas = JSON byte a byte');

  // ---- os 3 idiomas vivos (mesmo achado, texto diferente) ----
  const a4clips = [{ id: 'capL', trackIndex: 2, startSec: 0, durationSec: 2, text: { content: 'oi', font: 'Inter', size: 80, color: '#ffff00', bg: '#ffffff', bold: false, align: 'center', strokeW: 0, bgPad: 0 } }];
  const ev = (lang) => QA.auditTimelineVisual({ clips: a4clips, canvas, lang }, { measureText: ruler }).findings.find((f) => f.check === 'a4').evidence;
  const pt = ev('pt');
  const en = ev('en');
  const es = ev('es');
  ok(pt !== en && en !== es, 'i18n: en difere de pt e es (pt/es podem coincidir em frases irmãs — a completude dos 3 dicionários é provada no verify C3)');
  ok(pt.includes('amarelo') || pt.toLowerCase().includes('contraste'), 'i18n pt: texto de contraste em PT');
  ok(en.includes('Contrast'), 'i18n en: texto em EN');
  ok(es.includes('Contraste'), 'i18n es: texto em ES');

  // ---- summary multi-line + contagens ----
  const s = QA.formatQaSummary(r6, 'pt');
  ok(s.includes('QA visual') && s.includes('erro'), 'summary com header e severidade');
  ok(QA.QA_CLIP_CEILING === 500 && QA.QA_FINDING_CEILING === 2000, 'tetos da spec §7');

  console.log(`SMOKE t56 qaVisualAudit: ${pass} verificações — VERDE`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
