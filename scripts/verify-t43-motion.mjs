#!/usr/bin/env node
/**
 * GalaxyCut AI — [t43] Verificação reproduzível da CAMADA DE MOTION GRAPHICS.
 *
 * A dor real do teste do usuário: a animação em código aparecia na "prévia
 * ilustrativa" (mock estático) e NÃO saía no vídeo exportado. Esta prova
 * exercita a correção de ponta a ponta em Node puro:
 *
 *     node scripts/verify-t43-motion.mjs
 *
 * 4 CENÁRIOS CONTADOS:
 *   C1 — parseCodeLayerSpec: params explícitos vencem; extração do TSX real
 *        (literais headline/animation_style); TSX desconhecido → fallback
 *        honesto (nunca promete efeito que não desenha)
 *   C2 — drawCodeLayer DETERMINÍSTA: mesmo (spec,t) → mesmos traços; t
 *        diferente → traços diferentes (animação viva); zero Math.random/
 *        Date.now no fonte (regra nuclear Remotion — prova estática)
 *   C3 — drawFrame INTEGRA kind "code": a MESMA função de composição do
 *        export desenha o headline dentro do range do clipe e NADA fora
 *        (runtime com a cadeia real compilada + ctx gravador)
 *   C4 — schema↔handler ALINHADOS: registry exige tsx_code+duration_sec
 *        (o que o handler lê de verdade), track default 1 nos dois lados,
 *        injectCode grava clip.code + start_sec opcional real
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t43verify-'));

const failures = [];
let checks = 0;
function assert(cond, label) {
  checks++;
  if (cond) console.log(`  ✓ ${label}`);
  else { failures.push(label); console.log(`  ✗ FALHOU: ${label}`); }
}
function hr(t) { console.log(`\n${'='.repeat(68)}\n${t}\n${'='.repeat(68)}`); }

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom',
    '--esModuleInterop', '--skipLibCheck', '--outDir', tmp,
    // a codeLayer + o compositor REAL (drawFrame — a mesma função do export)
    path.join('src', 'lib', 'editor', 'codeLayer.ts'),
    path.join('src', 'lib', 'editor', 'render.ts'),
    // a ponte (buildEditorState — onde o clip code nasce)
    path.join('src', 'lib', 'editor', 'harnessExportBridge.ts'),
    // o registry REAL (o schema que o LLM Vê)
    path.join('src', 'lib', 'agent', 'toolsRegistry.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
function load(rel) {
  return require(path.join(tmp, rel));
}

/** ctx gravador: registra cada operação de desenho como um traço serializável */
function recorderCtx() {
  const ops = [];
  const grad = { addColorStop: (o, c) => ops.push(['grad-stop', Number(o.toFixed(3)), c]) };
  const ctx = {
    canvas: { width: 1920, height: 1080 },
    save: () => ops.push(['save']),
    restore: () => ops.push(['restore']),
    fillRect: (x, y, w, h) => ops.push(['fillRect', +x.toFixed(2), +y.toFixed(2), +w.toFixed(2), +h.toFixed(2)]),
    fillText: (txt, x, y) => ops.push(['fillText', txt, +x.toFixed(2), +y.toFixed(2)]),
    // [t51] templates cinematográficos usam strokeText (contorno de título)
    strokeText: (txt, x, y) => ops.push(['strokeText', txt, +x.toFixed(2), +y.toFixed(2)]),
    stroke: () => ops.push(['stroke']),
    arc: (x, y, r, a0, a1) => ops.push(['arc', +x.toFixed(2), +y.toFixed(2), +r.toFixed(2), +a0.toFixed(2), +a1.toFixed(2)]),
    moveTo: (x, y) => ops.push(['moveTo', +x.toFixed(2), +y.toFixed(2)]),
    lineTo: (x, y) => ops.push(['lineTo', +x.toFixed(2), +y.toFixed(2)]),
    rotate: (a) => ops.push(['rotate', +a.toFixed(4)]),
    measureText: (t) => ({ width: String(t).length * 42 }),
    translate: (x, y) => ops.push(['translate', +x.toFixed(2), +y.toFixed(2)]),
    scale: (x, y) => ops.push(['scale', +x.toFixed(4), +y.toFixed(4)]),
    beginPath: () => ops.push(['beginPath']),
    roundRect: (x, y, w, h, r) => ops.push(['roundRect', +x.toFixed(2), +y.toFixed(2), +w.toFixed(2), +h.toFixed(2)]),
    fill: () => ops.push(['fill']),
    createLinearGradient: (x1, y1, x2, y2) => { ops.push(['grad', +x1.toFixed(2), +y1.toFixed(2), +x2.toFixed(2), +y2.toFixed(2)]); return grad; },
    clearRect: (x, y, w, h) => ops.push(['clearRect']),
    clip: () => ops.push(['clip']),
  };
  const props = {};
  const handler = {
    get(target, k) { return k in target ? target[k] : props[k]; },
    set(target, k, v) { props[k] = v; ops.push(['set', k, String(v).slice(0, 40)]); return true; },
  };
  return { ctx: new Proxy(ctx, handler), ops, props };
}

async function main() {
  console.log('[t43-verify] GalaxyCut AI — camada de motion graphics (codeLayer + drawFrame)');
  const ms = compileChain();
  console.log(`[t43-verify] cadeia real compilada em ${tmp} (${ms} ms)`);

  const codeLayer = load('editor/codeLayer.js');
  const render = load('editor/render.js');
  const registry = load('agent/toolsRegistry.js');

  /* ================================================================ */
  hr('C1 — parseCodeLayerSpec: params vencem, TSX extraído, fallback honesto');

  const byParams = codeLayer.parseCodeLayerSpec(
    { headline: 'GARENA CONFIRMOU', animation_style: 'spring_scale' },
    'export default () => <div>qualquer coisa</div>;'
  );
  assert(byParams.template === 'spring_scale' && byParams.headline === 'GARENA CONFIRMOU', 'params explícitos vencem (headline + animation_style)');

  const TSX_GEN = `const props = { headline: "FREE FIRE VAI VIRAR ANIME?", animation_style: "glitch_pop" };\nexport default function Title() { return <h1>{props.headline}</h1>; }`;
  const byTsx = codeLayer.parseCodeLayerSpec(undefined, TSX_GEN);
  assert(byTsx.template === 'glitch_pop', 'animation_style EXTRAÍDO do tsx_code (o gerador da casa emite o literal)');
  assert(/FREE FIRE VAI VIRAR ANIME/.test(byTsx.headline), 'headline EXTRAÍDO do tsx_code');

  const byFallback = codeLayer.parseCodeLayerSpec(undefined, 'export default () => <div>SEM NADA AQUI</div>;');
  assert(byFallback.template === 'fallback', 'TSX sem template conhecido → fallback honesto (não finge efeito)');
  assert(/SEM NADA AQUI/.test(byFallback.headline), 'fallback ainda desenha o TEXTO do componente (o usuário nunca perde a mensagem)');

  assert(codeLayer.templateBackground('glitch_pop') === '#0a0a0a', 'glitch_pop cobre o frame (card de tela cheia, opção B do usuário)');
  assert(codeLayer.templateBackground('spring_scale') === '', 'spring_scale é overlay transparente (vídeo aparece)');

  const specClampBg = codeLayer.parseCodeLayerSpec({ background: '#101010' }, TSX_GEN);
  assert(specClampBg.background === '#101010', 'background explícito respeitado');

  /* ================================================================ */
  hr('C2 — drawCodeLayer determinístico (função pura do frame)');

  const spec = { template: 'glitch_pop', headline: 'FREE FIRE DAY BREAK — 2027' };
  const a = recorderCtx();
  codeLayer.drawCodeLayer(a.ctx, 1920, 1080, spec, 1.234, 7.9);
  const b = recorderCtx();
  codeLayer.drawCodeLayer(b.ctx, 1920, 1080, spec, 1.234, 7.9);
  assert(JSON.stringify(a.ops) === JSON.stringify(b.ops), 'mesmo (spec, t) → TRAÇOS IDÊNTICOS (render reproduzível, zero aleatório)');

  const c = recorderCtx();
  codeLayer.drawCodeLayer(c.ctx, 1920, 1080, spec, 3.5, 7.9);
  assert(JSON.stringify(a.ops) !== JSON.stringify(c.ops), 't diferente → traços diferentes (a animação EVOLUI no tempo)');

  assert(a.ops.some((o) => o[0] === 'fillText' && /FREE FIRE DAY BREAK/.test(String(o[1]))), 'o headline é DESENHADO (fillText com o texto)');

  const src = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/codeLayer.ts'), 'utf-8');
  // strip de comentários: o fonte DOCUMENTA a regra ("zero Math.random") e a
  // menção em comentário não é uso — a prova olha só o CÓDIGO executável.
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert(!/\bMath\.random\b/.test(code), 'CÓDIGO sem Math.random (regra nuclear Remotion — comentários documentam, código obedece)');
  assert(!/Date\.now|new Date\(\)/.test(code), 'CÓDIGO sem Date.now/new Date (frame = função pura)');

  for (const tpl of ['spring_scale', 'neon_pulse', 'fallback']) {
    const r = recorderCtx();
    codeLayer.drawCodeLayer(r.ctx, 1080, 1920, { template: tpl, headline: 'TESTE' }, 0.8, 3);
    assert(r.ops.some((o) => o[0] === 'fillText'), `template ${tpl} desenha (vertical 1080×1920 também)`);
  }

  /* ================================================================ */
  hr('C3 — drawFrame integra kind "code" (a MESMA função do export)');

  const project = { name: 'prova', width: 1920, height: 1080, fps: 30 };
  const tracks = [
    { id: 'htrack_0', kind: 'video', name: 'V1', muted: false, hidden: false },
    { id: 'htrack_1', kind: 'video', name: 'V2', muted: false, hidden: false },
  ];
  const baseClip = (over) => ({
    id: 'x1', kind: 'code', trackId: 'htrack_1', start: 2, duration: 3,
    inPoint: 0, outPoint: 3, x: 0, y: 0, scale: 1, rotation: 0, opacity: 1,
    brightness: 1, contrast: 1, saturation: 1, blur: 0, hue: 0, sepia: 0,
    grayscale: 0, speed: 1, fadeIn: 0, fadeOut: 0, volume: 0, muted: true, enhance: false,
    ...over,
  });

  const inside = recorderCtx();
  render.drawFrame(inside.ctx, project, tracks, [baseClip({ code: { template: 'neon_pulse', headline: 'GARENA CONFIRMOU' } })], 3.5, { getElement: () => undefined });
  assert(inside.ops.some((o) => o[0] === 'fillText' && /GARENA CONFIRMOU/.test(String(o[1]))), 't=3.5 (dentro de 2–5s): drawFrame DESENHA o motion graphic');

  const outside = recorderCtx();
  render.drawFrame(outside.ctx, project, tracks, [baseClip({ code: { template: 'neon_pulse', headline: 'GARENA CONFIRMOU' } })], 6.5, { getElement: () => undefined });
  assert(!outside.ops.some((o) => o[0] === 'fillText' && /GARENA CONFIRMOU/.test(String(o[1]))), 't=6.5 (fora do clipe): NADA desenhado (janela respeitada)');

  const before = recorderCtx();
  render.drawFrame(before.ctx, project, tracks, [baseClip({ code: { template: 'neon_pulse', headline: 'GARENA CONFIRMOU' } })], 1.0, { getElement: () => undefined });
  assert(!before.ops.some((o) => o[0] === 'fillText' && /GARENA CONFIRMOU/.test(String(o[1]))), 't=1.0 (antes do clipe): NADA desenhado');

  const fallbackNoSpec = recorderCtx();
  render.drawFrame(fallbackNoSpec.ctx, project, tracks, [baseClip({ code: undefined, id: 'x2' })], 3.0, { getElement: () => undefined });
  assert(fallbackNoSpec.ops.some((o) => o[0] === 'fillText'), 'clip code SEM spec → fallback desenha algo (nunca mudo)');

  /* ================================================================ */
  hr('C4 — schema↔handler alinhados (fim das 6 falhas do teste real)');

  const { GALAXYCUT_AI_TOOLS } = registry;
  const inject = GALAXYCUT_AI_TOOLS.find((t) => t.name === 'code_inject_to_timeline_track');
  assert(!!inject, 'tool code_inject_to_timeline_track no registry');
  const props = inject ? inject.parameters.properties : {};
  const required = inject ? inject.parameters.required : [];
  assert(JSON.stringify(required) === JSON.stringify(['tsx_code', 'duration_sec']),
    `required = [tsx_code, duration_sec] — exatamente o que o handler exige (${required.join(',')})`);
  assert(!('element_id' in props), 'element_id MORTO no schema (nunca foi lido pelo handler — a mentira acabou)');
  assert(props.track_index && props.track_index.default === 1, 'track_index default 1 (igual ao handler — era 2×1 divergente)');
  assert(!!props.deviation_reason, 'deviation_reason DOCUMENTADO no schema (o gate do plan mode exige ao desviar)');
  assert(props.animation_style && Array.isArray(props.animation_style.enum), 'animation_style com enum dos templates reais');
  assert(!!props.start_sec && !required.includes('start_sec'), 'start_sec OPCIONAL (sem = append no fim da faixa)');
  assert(/exportado|export/i.test(inject ? inject.description : ''), 'description promete o que o motor CUMPRE (aparece no export)');

  const exeSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/toolExecutor.ts'), 'utf-8');
  assert(/params\.tsx_code \|\| params\.code/.test(exeSrc), 'handler lê tsx_code (mesmo campo obrigatório do registry)');
  assert(/parseCodeLayerSpec\(/.test(exeSrc), 'handler deriva o spec (parseCodeLayerSpec) e grava no clipe');
  assert(/code: spec/.test(exeSrc), 'clip ganha code: spec (preview e export desenham)');
  assert(/params\.start_sec != null/.test(exeSrc), 'start_sec REAL no handler (IA escolhe o momento)');
  assert(/Math\.max\(0, Math\.min\(1, rawTrack\)\)/.test(exeSrc), 'track clamp 0..1 no handler (faixa visual)');

  const wordSync = GALAXYCUT_AI_TOOLS.find((t) => t.name === 'subtitle_generate_word_sync');
  assert(!!wordSync && /Whisper/i.test(wordSync.description), 'word_sync description honesta: Whisper real, sem promessa furada');

  /* ================================================================ */
  hr(`RESULTADO — ${checks} asserções`);
  if (failures.length) {
    console.log(`✗ ${failures.length} FALHA(S):`);
    failures.forEach((f) => console.log('  - ' + f));
    process.exitCode = 1;
  }
  console.log(`[t43-verify] motion graphics verificados: parse → desenho puro → drawFrame → schema (prova reproduzível).`);
}

main().catch((e) => {
  console.error('[t43-verify] ERRO FATAL:', e);
  process.exitCode = 1;
}).finally(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
});
