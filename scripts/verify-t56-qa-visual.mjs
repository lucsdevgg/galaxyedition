#!/usr/bin/env node
/**
 * verify-t56-qa-visual.mjs — A PROVA da t56 QA VISUAL (spec t56, C3).
 *
 * O que esta prova prova (e ela roda em Node de verdade):
 *   A — A LIB REAL (compilada por tsc commonjs num tmp, molde t53/t61):
 *       os 8 checks acertam clipes/segundos/severidades em timelines
 *       plantadas; as confissões são HONESTAS (sem words/sem PCM/sem fundo
 *       = info, nunca achado inventado); determinismo byte a byte; ordem
 *       estável; tetos 500/2000 com truncagem ROTULADA; os 3 idiomas
 *       COMPLETOS chave a chave (régua t58); performance <50ms/100 clipes.
 *   B — O WIRING por fonte (molde da casa — o executor é provado por
 *       agulha de fonte, a lib por baixo é que roda): registry 52→53 com
 *       schema dos checks; executor lê ctx.getClips() DIRETO (t51 intacto);
 *       aspect pela tabela ÚNICA (agulha §8); PCM pela MESMA fonte do
 *       ducking com teto 12/60; FORA de MUTATING_TOOLS (read-only);
 *       skill editora ensinando o caminho "audita antes de exportar".
 *   C — A CASCATA F7b RE-ANCORADA COM CAUSA (a lição do t59/t61): o
 *       registry 52→53 quebrou 16 agulhas em 8 verifies irmãos — cada
 *       re-ancoragem é CONFERIDA aqui de volta (o mapa inteiro num lugar
 *       só, auditável pelo líder).
 *
 * Uso: node scripts/verify-t56-qa-visual.mjs  (exit 0 = tudo verde)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const repoRoot = process.cwd();
const src = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf-8');
const okAll = [];
let n = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error(`\nT56 FALHOU: ${msg}`);
    process.exit(1);
  }
  n++;
  okAll.push(msg);
}
function hr(t) {
  console.log(`\n== ${t}`);
  console.log('');
}

hr('A — LIB REAL em Node (compilação tsc commonjs, molde t53/t61)');
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t56verify-'));
let QA = null;
try {
  execFileSync(
    path.join(repoRoot, 'node_modules', '.bin', 'tsc'),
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
  const req = createRequire(path.join(tmp, 'noop.js'));
  QA = req(path.join(tmp, 'qaVisualAudit.js'));

  // ---------- A0: contrato ----------
  assert(typeof QA.auditTimelineVisual === 'function', 'A0 auditTimelineVisual exportada');
  assert(typeof QA.formatQaSummary === 'function', 'A0 formatQaSummary exportada');
  assert(QA.QA_CHECK_IDS.length === 8, 'A0 os 8 checks a1..a8 no contrato');
  assert(QA.QA_CLIP_CEILING === 500 && QA.QA_FINDING_CEILING === 2000, 'A0 tetos da spec §7 (500 clipes / 2000 achados)');
  assert(typeof QA.isVideoSourceClip === 'function', 'A0 régua de vídeo exportada (UMA fonte pro executor)');

  // ---------- A0b: i18n RÉGUA t58 — as 3 línguas COMPLETAS ----------
  const langs = ['pt', 'en', 'es'];
  const keysets = langs.map((l) => Object.keys(QA.QA_TEXT[l]).sort().join(','));
  assert(keysets[0] === keysets[1] && keysets[1] === keysets[2], 'A0b QA_TEXT: mesmas chaves em PT/EN/ES');
  const fixsets = langs.map((l) => Object.keys(QA.QA_FIX[l]).sort().join(','));
  assert(fixsets[0] === fixsets[1] && fixsets[1] === fixsets[2], 'A0b QA_FIX: mesmas chaves de correção em PT/EN/ES');
  assert(langs.every((l) => Object.values(QA.QA_TEXT[l]).every((v) => typeof v === 'string' && v.length > 0)), 'A0b nenhum texto vazio nos 3 dicionários');
  const libSrc = src('src/lib/agent/qaVisualAudit.ts');
  // zero PT NOVO hard-coded fora dos catálogos: os textos do corpo usam fmt/fixOf
  assert(!/evidence: '[A-ZÀ-Úa-zà-ú]/.test(libSrc) && !/fix: '[A-ZÀ-Úa-zà-ú]/.test(libSrc), 'A0b zero literal PT/EN/ES fora dos catálogos (evidence/fix passam por fmt/fixOf)');

  // ---------- régua de medida determinística ----------
  const ruler = (text, fontPx) => text.length * fontPx * 0.6;
  const canvas = { w: 1920, h: 1080 };
  const cap = (id, s, d, text = 'x', extra = {}) => ({
    id, trackIndex: 2, startSec: s, durationSec: d, isCaption: true,
    text: { content: text, font: 'Inter', size: 80, color: '#ffffff', bold: false, align: 'center', strokeW: 0, bg: '', bgPad: 0, ...extra },
  });
  const audit = (clips, deps = {}, input = {}) =>
    QA.auditTimelineVisual({ clips, canvas, ...input }, { measureText: ruler, ...deps });

  // ---------- A1: texto_cortado ----------
  {
    const unruly = audit([cap('c1', 0, 2, 'A'.repeat(400))]); // 400 chars × 48px > 1690px
    const f1 = unruly.findings.find((f) => f.check === 'a1');
    assert(f1 && f1.severity === 'erro' && f1.clipId === 'c1' && f1.atSec === 0, 'A1 palavra indomável → erro endereçado no clipe/segundo');
    const tall = audit([cap('c2', 0, 2, 'x', { size: 900 })]); // lineH 900*1.24=1116 > 1080
    assert(tall.findings.some((f) => f.check === 'a1' && f.severity === 'erro' && f.evidence.includes('parágrafo')), 'A1 altura total > canvas → erro (confessão da régua espelhada)');
    // espelho do wrapWords: tokens de 6 chars a 48px = 288px cada, maxW=1690
    // → 5 por linha (5×288 + 4×48 = 1632 ≤ 1690; a 6ª estoura) → 21 tokens =
    // 4 linhas cheias + ÚLTIMA COM 1 (o sinal de quase-corte da spec §3)
    const words = Array.from({ length: 21 }, (_, i) => `w${String(i).padStart(2, '0')}ord`);
    const multi = audit([cap('c3', 0, 2, words.join(' '))]);
    const f3 = multi.findings.find((f) => f.check === 'a1');
    assert(f3 && f3.severity === 'aviso' && f3.evidence.includes('w20ord'), 'A1 última linha com 1 token → aviso de quase-corte com o token na evidência');
  }

  // ---------- A2: fora_do_canvas + safe-zone ----------
  {
    const r = QA.auditTimelineVisual({
      clips: [{ id: 'c4', trackIndex: 2, startSec: 3, durationSec: 2, x: 1.4, y: 0, text: { content: 'olá', font: 'Inter', size: 80, color: '#fff', bold: false, align: 'center', strokeW: 0, bg: '', bgPad: 0 } }],
      canvas,
    }, { measureText: ruler });
    const f = r.findings.find((x) => x.check === 'a2');
    assert(f && f.severity === 'erro' && f.atSec === 3, 'A2 bbox >25% fora → erro no segundo certo');
    const near = QA.auditTimelineVisual({
      clips: [{ id: 'c5', trackIndex: 2, startSec: 0, durationSec: 2, x: 0.93, y: 0, text: { content: 'olá', font: 'Inter', size: 80, color: '#fff', bold: false, align: 'center', strokeW: 0, bg: '', bgPad: 0 } }],
      canvas,
    }, { measureText: ruler });
    // cx = 960 + 0.93*960 = 1852.8; caixa ~86px → borda direita 1895 < 1920 mas > safe 1824 → aviso safe
    assert(near.findings.some((x) => x.check === 'a2' && x.severity === 'aviso'), 'A2 dentro do canvas mas na safe-zone → aviso (spec d6: 5%)');
    const code = QA.auditTimelineVisual({
      clips: [{ id: 'm1', trackIndex: 1, startSec: 0, durationSec: 2, tsxCode: '<Foo/>' }],
      canvas,
    }, { measureText: ruler });
    assert(code.findings.some((x) => x.check === 'a2' && x.severity === 'info'), 'A2 tsxCode cru → info honesto (indeterminável)');
  }

  // ---------- A3: sobreposição temporal por faixa ----------
  {
    const r = audit([cap('c6', 0, 2, 'primeira'), cap('c7', 1.5, 2, 'segunda')]);
    const f = r.findings.find((x) => x.check === 'a3');
    assert(f && f.severity === 'erro' && f.atSec === 1.5, 'A3 cruzamento 1.5s–2s → erro com o início do trecho');
    const other = audit([cap('c8', 0, 2), { ...cap('c9', 1.5, 2), trackIndex: 3 }]);
    assert(!other.findings.some((x) => x.check === 'a3'), 'A3 faixas DISTINTAS não acusam (cruzamento é por faixa)');
  }

  // ---------- A4: contraste WCAG ----------
  {
    const bad = audit([cap('cA', 0, 2, 'oi', { color: '#ffff00', bg: '#ffffff' })]);
    const f = bad.findings.find((x) => x.check === 'a4');
    assert(f && f.severity === 'erro' && f.evidence.includes('1.07'), 'A4 1.07:1 < 2:1 → erro com a razão medida');
    const mid = audit([cap('cB', 0, 2, 'oi', { color: '#999999', bg: '#ffffff' })]); // razão ≈2.85:1
    const fm = mid.findings.find((x) => x.check === 'a4');
    assert(fm && fm.severity === 'aviso', 'A4 razão na banda 2..3:1 (#999999/branco ≈ 2.85) → aviso (texto grande)');
    const mitig = audit([cap('cC', 0, 2, 'oi', { color: '#ffff00', bg: '#ffffff', strokeW: 6 })]);
    const fx = mitig.findings.find((x) => x.check === 'a4');
    assert(fx && fx.severity === 'aviso' && fx.evidence.includes('mitiga'), 'A4 strokeW 6 MITIGA um degrau (erro→aviso com nota, spec §3)');
    const naked = audit([cap('cD', 0, 2, 'oi')]); // sem bg
    assert(naked.findings.some((x) => x.check === 'a4' && x.severity === 'info'), 'A4 texto nu sobre vídeo → info (não inventa, confissão §3)');
    const code = audit([{ id: 'm2', trackIndex: 1, startSec: 0, durationSec: 2, code: { template: 'cinematic_title', headline: 'TÍTULO', background: '#a6a6a6' } }]);
    // headline BRANCO do codeLayer sobre fundo #a6a6a6 → razão ≈2.43:1 (banda do aviso)
    assert(code.findings.some((x) => x.check === 'a4' && x.severity === 'aviso'), 'A4 code com background cheio-canvas → contraste branco-vs-fundo medido (heurística documentada)');
  }

  // ---------- A5: cena_vazia ----------
  {
    const v = (id, s, d) => ({ id, trackIndex: 0, startSec: s, durationSec: d });
    const huge = audit([v('v1', 0, 2), v('v2', 5, 2)]);
    const f = huge.findings.find((x) => x.check === 'a5');
    assert(f && f.severity === 'erro' && f.evidence.includes('43%'), 'A5 gap 3s/7s = 43% ≥ 30% → erro com o percentual');
    const below = audit([v('v3', 0, 2), v('v4', 2.4, 2)]);
    assert(!below.findings.some((x) => x.check === 'a5'), 'A5 gap 0.4s < min_gap 1.0s → NENHUM achado (corte de beat não é cena vazia)');
    const small = audit([v('v5', 0, 2), v('v6', 3.5, 2)]); // gap 1.5s/5.5s = 27% < 30%
    assert(small.findings.some((x) => x.check === 'a5' && x.severity === 'aviso'), 'A5 gap 1.5s (27% da duração) → aviso de gap interno');
    const none = audit([{ id: 'c', trackIndex: 2, startSec: 0, durationSec: 2, isCaption: true, text: { content: 'oi', font: 'Inter', size: 80, color: '#fff', bold: false, align: 'center', strokeW: 0, bg: '', bgPad: 0 } }]);
    assert(none.findings.some((x) => x.check === 'a5' && x.severity === 'erro'), 'A5 faixa 0 sem NENHUM clipe → erro (o export sai preto)');
  }

  // ---------- A6: vídeo mudado sob narração ----------
  {
    const vid = (id, extra) => ({ id, trackIndex: 0, startSec: 0, durationSec: 4, mediaUrl: `blob:${id}`, mediaKind: 'video', ...extra });
    const mutedMain = audit([vid('vm', { muted: true }), cap('cE', 1, 2, 'fala')]);
    const f = mutedMain.findings.find((x) => x.check === 'a6');
    assert(f && f.severity === 'erro' && f.clipId === 'vm', 'A6 vídeo principal mudado sob legenda → erro (faixa 0)');
    const overlay = audit([{ id: 'vo', trackIndex: 1, startSec: 0, durationSec: 4, mediaUrl: 'blob:vo', mediaKind: 'video', muted: true }, cap('cF', 1, 2, 'fala')]);
    const fo = overlay.findings.find((x) => x.check === 'a6');
    assert(fo && fo.severity === 'aviso' && fo.clipId === 'vo', 'A6 b-roll mudado na faixa 1 → AVISO (silêncio é design comum da casa)');
    assert(mutedMain.findings.some((x) => x.check === 'meta' && x.severity === 'info'), 'A6 sem PCM → nota honesta de rodada (meta estático)');
    // PCM-tier: silêncio REAL sob a legenda
    const sr = 48000;
    const pcm = new Float32Array(sr * 4);
    const silent = audit([vid('vs'), cap('cG', 1, 2, 'fala')], { pcmOf: (c) => (c.id === 'vs' ? { pcm, sampleRate: sr } : null) });
    const fs = silent.findings.find((x) => x.check === 'a6');
    assert(fs && fs.severity === 'erro' && fs.evidence.includes('silêncio'), 'A6-ii PCM-tier ouve o trecho: 100% abaixo de −60dBFS → erro');
    const audible = new Float32Array(sr * 4).fill(0.3);
    const fine = audit([vid('va'), cap('cH', 1, 2, 'fala')], { pcmOf: (c) => (c.id === 'va' ? { pcm: audible, sampleRate: sr } : null) });
    assert(!fine.findings.some((x) => x.check === 'a6'), 'A6-ii com áudio real sob a legenda → nenhum achado');
  }

  // ---------- A7: dessincronia de word-sync ----------
  {
    const ov = audit([cap('cI', 0, 1, 'uma palavra', { words: [{ w: 'uma', s: 0, e: 0.4 }, { w: 'palavra', s: 0.4, e: 3 }] })]);
    const f = ov.findings.find((x) => x.check === 'a7');
    assert(f && f.severity === 'erro' && f.evidence.includes('3s'), 'A7a palavra termina 3s num clipe de 1s → erro');
    const tail = audit([cap('cJ', 0, 5, 'curta', { words: [{ w: 'curta', s: 0, e: 1 }] })]);
    const ft = tail.findings.find((x) => x.check === 'a7');
    assert(ft && ft.severity === 'aviso' && ft.evidence.includes('sobra morta'), 'A7b fala termina 1s num clipe de 5s → aviso de sobra');
    const structural = audit([cap('cK', 0, 2, 'ordem', { words: [{ w: 'a', s: 1, e: 0.5 }, { w: 'b', s: 1, e: 1.5 }] })]);
    const fx = structural.findings.find((x) => x.check === 'a7');
    assert(fx && fx.severity === 'erro' && fx.evidence.includes('words[0]'), 'A7c s≥e → erro estrutural com o índice');
    const nowords = audit([cap('cL', 0, 2, 'sem sync')]);
    assert(nowords.findings.some((x) => x.check === 'a7' && x.severity === 'info'), 'A7 SEM words → info (a casa não estima)');
    const good = audit([cap('cM', 0, 2, 'ok', { words: [{ w: 'ok', s: 0, e: 1.8 }] })]);
    assert(!good.findings.some((x) => x.check === 'a7' && x.severity !== 'info'), 'A7 word-sync saudável → zero achados (só o info de ausência não existe aqui porque words existem)');
  }

  // ---------- A8: clipping ----------
  {
    const sr = 48000;
    const square = new Float32Array(sr); // 1s de square no teto
    for (let i = 0; i < sr; i++) square[i] = i % 2 === 0 ? 1 : -1;
    const r8 = audit([{ id: 'a1', trackIndex: 3, startSec: 0, durationSec: 1, mediaUrl: 'blob:a1' }], { pcmOf: () => ({ pcm: square, sampleRate: sr }) });
    const f8 = r8.findings.find((x) => x.check === 'a8');
    assert(f8 && f8.severity === 'aviso' && f8.evidence.includes('0s–'), 'A8 square no teto → aviso de clipping sustentado com o trecho');
    const clean = new Float32Array(sr).fill(0.2);
    const r8b = audit([{ id: 'a2', trackIndex: 3, startSec: 0, durationSec: 1, mediaUrl: 'blob:a2' }], { pcmOf: () => ({ pcm: clean, sampleRate: sr }) });
    assert(!r8b.findings.some((x) => x.check === 'a8'), 'A8 áudio saudável → zero achados');
    const nop = audit([{ id: 'a3', trackIndex: 3, startSec: 0, durationSec: 1, mediaUrl: 'blob:a3' }]);
    assert(nop.findings.some((x) => x.check === 'meta' && x.severity === 'info'), 'A8 sem PCM injetado → nota honesta (meta estático)');
  }

  // ---------- determinismo + ordem ----------
  {
    const clipsD = [
      { id: 'v', trackIndex: 0, startSec: 0, durationSec: 3, mediaUrl: 'blob:v', mediaKind: 'video' },
      cap('cc', 1, 4, 'oi'),
    ];
    const deps = { measureText: ruler, nowMs: () => 123456 };
    const d1 = JSON.stringify(QA.auditTimelineVisual({ clips: clipsD, canvas }, deps));
    const d2 = JSON.stringify(QA.auditTimelineVisual({ clips: clipsD, canvas }, deps));
    assert(d1 === d2, 'DETERMINISMO: duas corridas idênticas → JSON byte a byte');
    assert(JSON.parse(d1).generatedAtMs === 123456, 'relógio INJETADO respeitado (generatedAtMs fixo)');
    const order = audit([cap('zz', 0, 2, 'oi'), cap('aa', 0, 2, 'oi'), { id: 'm9', trackIndex: 0, startSec: 0, durationSec: 1 }]);
    const seq = order.findings.map((f) => f.check);
    const rank = (c) => [...QA.QA_CHECK_IDS, 'meta'].indexOf(c);
    assert(seq.every((c, i) => i === 0 || rank(seq[i - 1]) <= rank(c)), 'ordem por check estável (a1..a8, meta)');
    const ids = order.findings.filter((f) => f.check === 'a7').map((f) => f.clipId);
    assert(ids.length >= 2 && ids[0] === 'aa' && ids[1] === 'zz', 'ordem estável por clipId dentro do check');
  }

  // ---------- tetos com truncagem rotulada ----------
  {
    const many = Array.from({ length: 501 }, (_, i) => v0501(i));
    function v0501(i) {
      return { id: `clip${i}`, trackIndex: i === 0 ? 0 : 2, startSec: i, durationSec: 0.5, isCaption: i > 0, text: i > 0 ? { content: 'oi', font: 'Inter', size: 80, color: '#fff', bold: false, align: 'center', strokeW: 0, bg: '', bgPad: 0 } : undefined };
    }
    const r = QA.auditTimelineVisual({ clips: many, canvas }, { measureText: ruler });
    assert(r.clipsAudited === 500, 'teto de clipes: 501 → 500 auditados');
    assert(r.findings.some((f) => f.check === 'meta' && f.evidence.includes('acima do teto de 500') && f.evidence.includes('1 clipe')), 'truncagem de clipes ROTULADA com contagem (1 suprimido, molde t53)');
    // 2500+ achados: legendas cruzadas em massa
    const swarm = Array.from({ length: 600 }, (_, i) => cap(`s${i}`, 0, 10, 'x'));
    const r2 = QA.auditTimelineVisual({ clips: swarm, canvas }, { measureText: ruler });
    assert(r2.findings.length === QA.QA_FINDING_CEILING + 1, `teto de achados: 2000 + 1 de rótulo (recebi ${r2.findings.length})`);
    assert(r2.findings[r2.findings.length - 1].check === 'meta' && r2.findings[r2.findings.length - 1].evidence.includes('suprimidos'), 'truncagem de achados ROTULADA com a contagem suprimida');
  }

  // ---------- subconjunto de checks + canvas ausente ----------
  {
    const clips = [
      { id: 'v', trackIndex: 0, startSec: 0, durationSec: 3, mediaUrl: 'blob:v', mediaKind: 'video', muted: true },
      cap('cc', 0, 2, 'oi'),
    ];
    const only5 = QA.auditTimelineVisual({ clips, canvas, checks: ['a5'] }, { measureText: ruler });
    assert(only5.findings.every((f) => f.check === 'a5' || f.check === 'meta'), 'subconjunto checks: só a5 roda (o pedido é respeitado)');
    assert(!only5.findings.some((f) => f.check === 'a6'), 'subconjunto checks: a6 não roda quando não pedido');
    const noCanvas = QA.auditTimelineVisual({ clips }, { measureText: ruler });
    assert(noCanvas.findings.some((f) => f.check === 'meta' && f.severity === 'info' && f.evidence.includes('Canvas')), 'sem canvas → nota honesta (a1/a2 não medem, os temporais rodam)');
  }

  // ---------- performance (spec §7: <50ms/100 clipes estático) ----------
  {
    const perf = Array.from({ length: 100 }, (_, i) => cap(`p${i}`, i * 0.5, 0.4, 'uma legenda decente pra medir', { bg: '#000000', words: [{ w: 'uma', s: 0, e: 0.2 }, { w: 'legenda', s: 0.2, e: 0.35 }] }));
    const t0 = Date.now();
    QA.auditTimelineVisual({ clips: perf, canvas }, { measureText: ruler, nowMs: () => 1 });
    const dt = Date.now() - t0;
    assert(dt < 50, `performance: 100 clipes estáticos em ${dt}ms (teto 50ms)`);
  }

  // ---------- summary multi-line ----------
  {
    const r = QA.auditTimelineVisual({
      clips: [{ id: 'vm', trackIndex: 0, startSec: 0, durationSec: 4, mediaUrl: 'blob:vm', mediaKind: 'video', muted: true }, cap('cc', 1, 2, 'fala')],
      canvas,
    }, { measureText: ruler });
    const s = QA.formatQaSummary(r, 'pt');
    assert(s.split('\n').length >= 3, 'summary multi-line (o card t24 renderiza por linha)');
    assert(s.includes('QA visual (2 clipe(s), 8 checks): 1 erro(s) · 0 aviso(s) · 4 info(s)'), 'summary com a contagem viva (clipes auditados + severidades endereçadas)');
    const en = QA.formatQaSummary(r, 'en');
    assert(en.includes('Visual QA'), 'summary no idioma pedido (EN)');
  }

  hr('B — WIRING por fonte (o executor é provado por agulha, molde da casa)');

  const reg = src('src/lib/agent/toolsRegistry.ts');
  const ex = src('src/lib/agent/toolExecutor.ts');
  const ws = src('src/components/harness/AgentHarnessWorkspace.tsx');
  const pHook = src('src/components/harness/hooks/usePonteExternalTurn.ts');
  const skill = src('src/lib/agent/skills/editorSkills.ts');
  const libS = src('src/lib/agent/qaVisualAudit.ts');
  const audio = src('src/lib/agent/audioTools.ts');
  const plan = src('src/lib/agent/planMode.ts');
  const render = src('src/lib/editor/render.ts');
  const agentRt = src('src/lib/agent/agentRuntime.ts');
  const planCard = src('src/components/agent/PlanCard.tsx');
  const proto = src('src/lib/agent/ponte/protocol.ts');
  const bridge = src('src/lib/editor/harnessExportBridge.ts');

  // registry 52→53 + schema documentando cada check
  // [t64/F7b] 57→58: timeline_capture_frame (OS OLHOS, read-only) — irmã de
  // categoria da audit (Qualidade & Export); o bloco B segue provando a def.
  // [t65/F7b] 58→59: timeline_add_clip (a ponte autônoma).
  assert((reg.match(/^    name: '/gm) || []).length === 69, 'B registry com EXATAMENTE 69 defs ([v1.7.11/campo] 66→68: +timeline_capture_composite (o ESPELHO) +media_list (a biblioteca INTEIRA); 63 da t71 + [v1.7.7/campo] +3 do campo: remove_clip/plan_abort/plan_skip_step) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  assert(reg.includes("name: 'timeline_audit_visual'"), 'B def timeline_audit_visual presente');
  assert(reg.includes("category: 'Qualidade & Export'"), 'B categoria nova e honesta');
  for (const c of ['a1','a2','a3','a4','a5','a6','a7','a8']) assert(reg.includes(`'${c}'`), `B schema enum com o check ${c}`);
  assert(reg.includes("'pt', 'en', 'es'"), 'B schema com o idioma do relatório (régua t58 na porta)');
  // [t64/F7b] header re-medido: 58 (57 + timeline_capture_frame t64).
  assert(reg.includes('69 Official'), 'B header do registry HONESTO (69 Official — [v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; [v1.7.7/campo] 63 + as 3 do campo — [t64/F7b] 57 + capture_frame; [t65/F7b] + timeline_add_clip; [t67/F7b] +as 3 de faixa; [t71/F7b] +audio_enhance_voice) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');

  // executor: case + auditVisualTool + fronteira intacta
  assert(ex.includes("case 'timeline_audit_visual':") && ex.includes('return auditVisualTool(ctx, params);'), 'B case despachando auditVisualTool');
  assert(ex.includes('function auditVisualTool'), 'B auditVisualTool implementada');
  assert(ex.includes("import { auditTimelineVisual, formatQaSummary, isVideoSourceClip"), 'B executor consome a LIB (isVideoSourceClip = UMA fonte de régua de vídeo)');
  assert(ex.includes("import { aspectToProjectSize } from '../editor/harnessExportBridge'"), 'B aspect pela tabela ÚNICA consumida (agulha §8 — molde t43 codeLayer)');
  assert(ex.includes('MAX_PCM_FILES = 12') && ex.includes('MAX_PCM_SECONDS = 60'), 'B PCM-tier com teto 12 mídias/60s (spec d4)');
  assert(ex.includes('getRegisteredFile(cand.url)') && ex.includes('decodeClipPcm(file, cand.dur)'), 'B PCM pela MESMA fonte do ducking/normalize');
  assert(ex.includes('summary: formatQaSummary(report, lang), data: report'), 'B summary pro card t24 + data = QaReport tipado');
  assert(ex.includes('getProjectAspect?: () => string;'), 'B ctx conhece o aspecto (opcional — schema documenta o fallback)');
  const gk = ex.indexOf("case 'timeline_audit_visual'");
  const gcd = ex.indexOf('function getClipsDetail');
  // [t87/P0] a agulha §8 continua valendo (o getClipsDetail tem o filtro
  // params.kind), mas a JANELA cresceu: a t87 reescreveu a listagem (a
  // verdade do total/truncamento/paginação) — a janela de 500 chars era
  // resto da t51 e media o TAMANHO do código, não o fato.
  assert(gcd > 0 && ex.slice(gcd, gcd + 3000).includes('params.kind'), 'B getClipsDetail (t51) INTOCADO pela t56 (agulha §8) — [t87/P0] a janela cresceu com a reescrita honesta da listagem (total/truncated/next_offset), o FATO (o filtro params.kind) segue lá');

  // read-only de verdade
  assert(!plan.includes("'timeline_audit_visual'"), 'B FORA de MUTATING_TOOLS (read-only — o relatório ensina, não muta)');
  const mutCount = (plan.match(/MUTATING_TOOLS/g) || []).length;
  assert(mutCount >= 1, 'B planMode com o bloco MUTATING_TOOLS no lugar');
  assert(!/auditVisualTool[\s\S]{0,4000}setClips/.test(ex), 'B auditVisualTool não escreve no estado (zero setClips no corpo dela)');

  // lib pura: consumo único, zero duplicação
  assert(libS.includes("import { rmsOf, peakOf } from './audioTools'"), 'B audioTools IMPORTADA (UMA fonte — agulha §8)');
  assert(!/function rmsOf|function peakOf/.test(libS), 'B lib NÃO duplica rmsOf/peakOf');
  assert(audio.includes('export function rmsOf') && audio.includes('export function peakOf'), 'B as origens seguem exportadas na audioTools');
  assert((bridge.match(/const ASPECT_SIZES/g) || []).length === 1, 'B tabela de aspectos DECLARADA uma única vez (harnessExportBridge — usos à parte)');
  assert(!/const ASPECT_SIZES|"16:9": \{ w: 1920/.test(libS), 'B lib SEM tabela de aspectos própria (injeção via canvas)');
  assert((render.match(/function wrapWords/g) || []).length === 1, 'B wrapWords segue ÚNICO no render (dono da verdade)');
  assert(render.includes('measureText(" ")'), 'B a aritmética do espaço segue viva no render (o espelho é honesto)');
  assert((agentRt.match(/setTimeout/g) || []).length === 2, 'B agentRuntime setTimeout = 2 (t11/t21 — a t56 não mexeu)');
  const pcTimers = (planCard.match(/setTimeout|setInterval/g) || []).length;
  assert(pcTimers === 2, `B PlanCard com ${pcTimers} timers pré-existentes — ZERO timer novo (o relatório é reflexo do evento da tool)`);
  // [líder/rodada14] re-ancoragem (molde F7b): o t60 expandiu a lista pro
  // formato multilinha com as 4 pasta_* INTERNAL-ONLY (Emenda A do GO dele).
  // A INTENÇÃO desta needle segue: timeline_audit_visual NÃO é proibida —
  // ela DERIVA pra ponte pela lista viva (spec §5).
  const forb = proto.slice(proto.indexOf('PONTE_FORBIDDEN_TOOLS'), proto.indexOf(']', proto.indexOf('PONTE_FORBIDDEN_TOOLS')));
  assert(!forb.includes('timeline_audit_visual'), 'B PONTE_FORBIDDEN_TOOLS sem a tool nova → ela DERIVA pra ponte pela lista viva (spec §5; [rodada14] forma multilinha do t60 com as 4 pasta_* INTERNAL-ONLY)');
  assert(!proto.includes("'timeline_audit_visual'"), 'B protocol sem edição manual (derivação viva — a fotografia re-ancorada prova o valor)');
  assert(ws.includes('getProjectAspect: () => aspectRatio,'), 'B workspace injeta o aspecto REAL do projeto');
  assert(pHook.includes("getProjectAspect: () => toolContextRef.current.getProjectAspect?.() ?? '16:9'"), 'B ponte herda o aspecto com fallback honesto');
  assert(skill.includes("'timeline_audit_visual'") && skill.includes('8 checks pré-export'), 'B skill export-checklist ensina o caminho (catálogo vivo — "audita antes de exportar")');

  hr('C — CASCATA F7b RE-ANCORADA COM CAUSA (16+6 agulhas em 9 verifies irmãos)');

  // o mapa inteiro conferido de volta: cada re-ancoragem landed
  // [t64/F7b] o mapa ANDOU de novo: registry 57→58, edição 52→53 (a
  // timeline_capture_frame — OS OLHOS, read-only — entrou no registry E
  // derivou pra ponte pela lista viva; causa no próprio verify-ponte-protocol).
  const vp = src('scripts/verify-ponte-protocol.mjs');
  assert(vp.includes("=== 69, 'M4 registry de partida: 69 tools"), 'C ponte-protocol M4: 69 no trunk v1.7.11/campo (causa no próprio arquivo — [t67/F7b] +as 3 de faixa; [t71/F7b] +audio_enhance_voice) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  assert(vp.includes('PONTE_EDITING_ACTIONS.length === 64'), 'C ponte-protocol A2: edição 64 ([v1.7.7/campo] +3 do campo) (derivação viva +3 pelas tools de faixa da t67 +1 audio_enhance_voice t71) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)');
  assert(vp.includes('PONTE_FIXED_ACTIONS.length === 67'), 'C ponte-protocol A4: fixa 67 ([v1.7.7/campo] +3 do campo) ([t67/F7b] +as 3 de faixa; [t71/F7b] +audio_enhance_voice) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)');
  assert(vp.includes('ping.data.tools === 64 && ping.data.meta === 3'), 'C ponte-protocol G2: ping 64+3 ([v1.7.7/campo]) ([t67/F7b] +3; [t71/F7b] +1) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)');
  const vs = src('scripts/verify-ponte-seed.mjs');
  assert(vs.includes('data.tools === 64 && pingBody.body.data.meta === 3'), 'C ponte-seed T7: a ponta da rede vê 64 ([v1.7.7/campo] +3) ([t67/F7b] +3; [t71/F7b] +1) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)');
  const v36 = src('scripts/verify-t36-stock-ia.mjs');
  assert((v36.match(/GALAXYCUT_AI_TOOLS\.length === 69/g) || []).length === 2, 'C t36 S0a+S6c: as duas fotografias 69 ([v1.7.7/campo] +3) ([t67/F7b] 59 + as 3 de faixa) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  const v39 = src('scripts/verify-t39-honest-fails.mjs');
  assert(v39.includes('GALAXYCUT_AI_TOOLS.length === 69'), 'C t39 formal: 69 ([t71/F7b] +3; [v1.7.7/campo] +3) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  const vlm = src('scripts/verify-local-models.mjs');
  assert(vlm.includes('GALAXYCUT_AI_TOOLS.length === 69'), 'C local-models: 69 ([t71/F7b] +3; [v1.7.7/campo] +3) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  const vpm = src('scripts/verify-plan-mode.mjs');
  assert(vpm.includes('GALAXYCUT_AI_TOOLS.length === 69'), 'C plan-mode: 69 ([t71/F7b] +3; [v1.7.7/campo] +3) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  const vae = src('scripts/verify-agente-editor.mjs');
  assert(vae.includes("includes('69 Official')"), 'C agente-editor: header honesto 69 Official ([t67/F7b] header re-medido; [t71/F7b] +audio_enhance_voice) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  const v59 = src('scripts/verify-t59-broll-transcript.mjs');
  assert(v59.includes('GALAXYCUT_AI_TOOLS.length === 69'), 'C t59 D: 69 ([v1.7.7/campo] +3) ([t67/F7b] — a intenção segue: visual_insert_broll continua ÚNICA) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  // e o contrário: nenhum 57/52 de registry órfão ficou
  for (const f of ['verify-ponte-protocol.mjs','verify-t36-stock-ia.mjs','verify-t39-honest-fails.mjs','verify-local-models.mjs','verify-plan-mode.mjs','verify-t59-broll-transcript.mjs']) {
    const s2 = src(`scripts/${f}`);
    assert(!/GALAXYCUT_AI_TOOLS\.length === 52\b/.test(s2), `C ${f}: zero agulha órfã de 52 (a fotografia ANDOU)`);
    assert(!/GALAXYCUT_AI_TOOLS\.length === 66\b/.test(s2), `C ${f}: zero agulha velha de 66 ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list)`);
    assert(!/GALAXYCUT_AI_TOOLS\.length === 68\b/.test(s2), `C ${f}: zero agulha velha de 68 ([t85/P0] a contagem viva é 69 — o 68 morreu com a audio_analyze_peaks)`);
    assert(!/PONTE_EDITING_ACTIONS\.length === 63\b/.test(s2), `C ${f}: zero agulha velha de edição 63 ([t85/P0] a ponte herdou +1: edição 64)`);
    assert(!/PONTE_FIXED_ACTIONS\.length === 66\b/.test(s2), `C ${f}: zero agulha velha de fixa 66 ([t85/P0] a ponte herdou +1: fixa 67)`);
  }
  const vt60 = src('scripts/verify-t60-pasta-agente.mjs');
  assert(vt60.includes('names.length === 69') && vt60.includes('R.GALAXYCUT_AI_TOOLS.length === 69') && vt60.includes("includes('69 Official')"), 'C t60 G1/G5/H1 re-ancoradas 59→69 ([t67/F7b] +as 3 de faixa; [t71/F7b] +audio_enhance_voice — causa no próprio arquivo) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  assert(vt60.includes('PONTE_EDITING_ACTIONS.length === 64') && vt60.includes('PONTE_FIXED_ACTIONS.length === 67'), 'C t60 H2/H3 re-ancoradas 64/67 ([v1.7.7/campo] +3) (as 3 de faixa da t67 + a audio_enhance_voice t71 derivaram; as 4 da pasta SEGUEM retidas) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)');

  console.log(`\nverify-t56-qa-visual: ${n} asserções — 0 falhas`);
  console.log('SUITE: 34→35 provas (verify-t56-qa-visual.mjs entra na família).');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
