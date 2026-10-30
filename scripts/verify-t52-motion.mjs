#!/usr/bin/env node
/**
 * GalaxyCut AI — [t52] Verificação reproduzível do MOTION CINEMA EXPANDIDO.
 *
 *     node scripts/verify-t52-motion.mjs
 *
 * FAMÍLIAS PROVADAS:
 *   A — FÍSICA dampedSpring: determinística (mesma p → mesmo valor),
 *        paramétrica DE VERDADE (stiffness muda a curva; damping muda o
 *        overshoot), extremos honestos (0→0, 1→1), zero Math.random/
 *        Date.now no código executável (lei nuclear t43 re-aplicada)
 *   B — 6 TEMPLATES novos: cada um DESENHA, EVOLUI no tempo, respeita a
 *        janela do clipe (via drawFrame, a mesma fn do export) e a
 *        PARAMETRIZAÇÃO muda os traços (intensity/direction/easing/
 *        impactCount/stiffness+damping) — o painel e a tool escrevem no
 *        mesmo spec que o motor lê
 *   C — NÃO-REGRESSO: catálogo 16 = 10 antigos + 6 novos; spring() da t51
 *        intacto por REGEX; spec antigo sem campos novos continua idêntico;
 *        typewriter (errata) honesto: rejeitado → fallback
 *   D — PREVIEW≡EXPORT por REGEX de comportamento: render.ts (export),
 *        AgentHarnessWorkspace (prévia do harness) e MotionCatalogPreview
 *        (catálogo animado) consomem a MESMA drawCodeLayer; o painel
 *        escreve clip.code; o catálogo limpa o rAF (sem leak)
 *   E — REGISTRY+SKILL sincronizados com o catálogo real: enums das 2 tools
 *        com os 6 novos e SEM typewriter; skill app (PONTE_SKILL_MD + docs
 *        regenerada) cataloga os 16; par cruzado app↔fork byte a byte
 *        (quando o clone do fork está presente); timeline_update_clip expõe
 *        motion_intensity/motion_easing/motion_direction
 *   F — L4: exitCode SEMPRE no finally (a suíte declara = a suíte roda)
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const forkRoot = path.resolve(repoRoot, '..', 'ponte-local');
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t52verify-'));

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
    path.join('src', 'lib', 'editor', 'codeLayer.ts'),
    path.join('src', 'lib', 'editor', 'render.ts'),
    path.join('src', 'lib', 'agent', 'toolsRegistry.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

const require = createRequire(import.meta.url);
function load(rel) {
  return require(path.join(tmp, rel));
}

/** ctx gravador — o do t43 + transform/closePath/rect (os novos usam). */
function recorderCtx() {
  const ops = [];
  const grad = { addColorStop: (o, c) => ops.push(['grad-stop', Number(o.toFixed(3)), c]) };
  const ctx = {
    canvas: { width: 1920, height: 1080 },
    save: () => ops.push(['save']),
    restore: () => ops.push(['restore']),
    fillRect: (x, y, w, h) => ops.push(['fillRect', +x.toFixed(2), +y.toFixed(2), +w.toFixed(2), +h.toFixed(2)]),
    fillText: (txt, x, y) => ops.push(['fillText', txt, +x.toFixed(2), +y.toFixed(2)]),
    strokeText: (txt, x, y) => ops.push(['strokeText', txt, +x.toFixed(2), +y.toFixed(2)]),
    stroke: () => ops.push(['stroke']),
    fill: () => ops.push(['fill']),
    arc: (x, y, r, a0, a1) => ops.push(['arc', +x.toFixed(2), +y.toFixed(2), +r.toFixed(2), +a0.toFixed(2), +a1.toFixed(2)]),
    moveTo: (x, y) => ops.push(['moveTo', +x.toFixed(2), +y.toFixed(2)]),
    lineTo: (x, y) => ops.push(['lineTo', +x.toFixed(2), +y.toFixed(2)]),
    closePath: () => ops.push(['closePath']),
    rect: (x, y, w, h) => ops.push(['rect', +x.toFixed(2), +y.toFixed(2), +w.toFixed(2), +h.toFixed(2)]),
    rotate: (a) => ops.push(['rotate', +a.toFixed(4)]),
    transform: (a, b, c, d, e, f) => ops.push(['transform', +a.toFixed(4), +b.toFixed(4), +c.toFixed(4), +d.toFixed(4), +e.toFixed(2), +f.toFixed(2)]),
    measureText: (t) => ({ width: String(t).length * 42 }),
    translate: (x, y) => ops.push(['translate', +x.toFixed(2), +y.toFixed(2)]),
    scale: (x, y) => ops.push(['scale', +x.toFixed(4), +y.toFixed(4)]),
    beginPath: () => ops.push(['beginPath']),
    roundRect: (x, y, w, h, r) => ops.push(['roundRect', +x.toFixed(2), +y.toFixed(2), +w.toFixed(2), +h.toFixed(2)]),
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

const T52_TEMPLATES = ['impact_frame', 'chromatic_glitch', 'comic_wipe', 'kinetic_mask', 'counter_rich', 'logo_stinger'];
const T51_TEMPLATES = ['glitch_pop', 'spring_scale', 'neon_pulse', 'cinematic_title', 'word_pop', 'zoom_punch', 'badge_stamp', 'particle_burst', 'lower_third', 'counter_badge'];
/* [r16/C2] re-ancoragem F7b COM CAUSA: o catálogo cresceu 16→23 com o Pacote
 * Cinema (7 overlays HyperFrames Apache-2 adaptados no codeLayer); esta
 * suíte guarda o catálogo INTEIRO — antigos t51, novos t52 e novos r16. */
const R16_TEMPLATES = ['cinema_lower', 'comment_card', 'follow_cta', 'music_card', 'post_card', 'anamorphic_flare', 'liquid_glass'];

function draw(tpl, spec, t = 1.2, dur = 3) {
  const r = recorderCtx();
  const cl = load('editor/codeLayer.js');
  cl.drawCodeLayer(r.ctx, 1920, 1080, { template: tpl, headline: 'GALAXY CUT DAY', ...spec }, t, dur);
  return JSON.stringify(r.ops);
}

async function main() {
  console.log('[t52-verify] GalaxyCut AI — motion cinema expandida (física + 6 templates + painel + skill)');
  const ms = compileChain();
  console.log(`[t52-verify] cadeia real compilada em ${tmp} (${ms} ms)`);

  const codeLayer = load('editor/codeLayer.js');
  const render = load('editor/render.js');
  const registry = load('agent/toolsRegistry.js');
  const srcCodeLayer = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/codeLayer.ts'), 'utf-8');

  /* ================================================================ */
  hr('A — física dampedSpring: determinística, paramétrica, honesta');

  const sA = codeLayer.dampedSpring(0.37, { stiffness: 5, damping: 0.55 });
  const sB = codeLayer.dampedSpring(0.37, { stiffness: 5, damping: 0.55 });
  assert(sA === sB, 'mesma (p, params) → MESMO valor (determinística, reproduzível)');
  assert(codeLayer.dampedSpring(0.2) !== codeLayer.dampedSpring(0.8), 'p diferente → valor diferente (a curva evolui)');

  const sum = (k, z) => Array.from({ length: 40 }, (_, i) => codeLayer.dampedSpring((i + 1) / 40, { stiffness: k, damping: z })).reduce((a, b) => a + Math.abs(b), 0);
  assert(Math.abs(sum(2, 0.55) - sum(10, 0.55)) > 0.5, 'stiffness MUDA a curva (2 vs 10 — rigidez real, não rótulo)');
  const maxOf = (z) => Array.from({ length: 60 }, (_, i) => codeLayer.dampedSpring((i + 1) / 60, { stiffness: 5, damping: z })).reduce((a, b) => Math.max(a, b), 0);
  assert(maxOf(0.12) > maxOf(0.85) + 0.01, 'damping MUDA o overshoot (0.12 quica MAIS que 0.85 — física de verdade)');

  assert(Math.abs(codeLayer.dampedSpring(0)) < 1e-9, 'p=0 → 0 (parte do repouso)');
  assert(Math.abs(codeLayer.dampedSpring(1) - 1) < 1e-9, 'p=1 → 1 exato (assenta — sem drift)');
  assert(codeLayer.dampedSpring(1.5) === 1 && codeLayer.dampedSpring(-0.3) === 0, 'p fora de [0,1] → clamp honesto (sem extrapolação)');
  assert(typeof codeLayer.dampedSpring(0.5) === 'number' && Number.isFinite(codeLayer.dampedSpring(0.5)), 'sem params também resolve (defaults stiffness 5 / damping 0.55)');

  const codeStripped = srcCodeLayer.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert(!/\bMath\.random\b/.test(codeStripped), 'CÓDIGO sem Math.random (lei nuclear — comentários documentam, código obedece)');
  assert(!/Date\.now|new Date\(\)/.test(codeStripped), 'CÓDIGO sem Date.now/new Date (frame = função pura)');
  assert(/1 - Math\.cos\(q \* Math\.PI \* 2\.2\) \* Math\.exp\(-q \* 4\.5\)/.test(srcCodeLayer), 'spring() da t51 INTACTO por REGEX (não-regresso dos 10 antigos — errata honesta: convivência, não wrapper)');

  /* ================================================================ */
  hr('B — os 6 templates: desenham, evoluem, janela, parametrizáveis');

  for (const tpl of T52_TEMPLATES) {
    const mid = draw(tpl, {}, 1.2);
    const ops = JSON.parse(mid);
    const hasText = ops.some((o) => o[0] === 'fillText' || o[0] === 'strokeText');
    assert(hasText, `${tpl}: DESENHA texto/traço (fillText|strokeText presente)`);
    assert(draw(tpl, {}, 0.5) !== draw(tpl, {}, 1.8), `${tpl}: EVOLUI no tempo (t=0.5 ≠ t=1.8)`);
  }

  // vertical também (Shorts 9:16)
  for (const tpl of ['impact_frame', 'kinetic_mask', 'logo_stinger']) {
    const r = recorderCtx();
    codeLayer.drawCodeLayer(r.ctx, 1080, 1920, { template: tpl, headline: 'TESTE VERTICAL', countTo: 500 }, 0.9, 3);
    assert(r.ops.some((o) => o[0] === 'fillText' || o[0] === 'strokeText'), `${tpl}: desenha em 1080×1920 (Shorts)`);
  }

  // janela do clipe via drawFrame (a MESMA composição do export)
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
  render.drawFrame(inside.ctx, project, tracks, [baseClip({ code: { template: 'impact_frame', headline: 'IMPACTO REAL' } })], 3.5, { getElement: () => undefined });
  assert(inside.ops.some((o) => (o[0] === 'fillText' || o[0] === 'strokeText') && /IMPACTO/i.test(String(o[1]))), 'drawFrame: impact_frame DESENHA dentro do range (export de verdade)');
  const outside = recorderCtx();
  render.drawFrame(outside.ctx, project, tracks, [baseClip({ code: { template: 'impact_frame', headline: 'IMPACTO REAL' } })], 6.5, { getElement: () => undefined });
  assert(!outside.ops.some((o) => (o[0] === 'fillText' || o[0] === 'strokeText') && /IMPACTO/i.test(String(o[1]))), 'drawFrame: NADA fora do range (janela respeitada)');

  // parametrização muda traços — o MESMO knob que o painel/slider escreve.
  // (instantes escolhidos ONDE o efeito vive: golpe em andamento, wipe
  // revelando, contagem no meio — em hold/fim o parâmetro naturalmente descansa)
  assert(draw('impact_frame', { intensity: 0.5 }, 0.15) !== draw('impact_frame', { intensity: 1.5 }, 0.15), 'impact_frame: intensity 0.5 ≠ 1.5 no meio do golpe (amplitude REAL)');
  assert(draw('impact_frame', { impactCount: 2 }, 1.5) !== draw('impact_frame', { impactCount: 4 }, 1.5), 'impact_frame: impactCount 2 ≠ 4 em t=1.5 (um segura, outro golpeia — ritmo REAL)');
  assert(draw('chromatic_glitch', { intensity: 0.5 }, 0.45) !== draw('chromatic_glitch', { intensity: 1.5 }, 0.45), 'chromatic_glitch: intensity muda os traços');
  assert(draw('comic_wipe', { direction: 'left' }, 0.3) !== draw('comic_wipe', { direction: 'right' }, 0.3), 'comic_wipe: direction left ≠ right com o wipe revelando (eixo REAL)');
  assert(draw('kinetic_mask', { direction: 'left' }, 0.6) !== draw('kinetic_mask', { direction: 'right' }, 0.6), 'kinetic_mask: direction left ≠ right (a máscara abre pro outro lado)');
  const crSpec = { countTo: 847, prefix: '+', suffix: '%', decimals: 1 };
  assert(draw('counter_rich', { ...crSpec, easing: 'expo' }, 0.6) !== draw('counter_rich', { ...crSpec, easing: 'elastic' }, 0.6), 'counter_rich: easing expo ≠ elastic no meio da contagem (curva REAL)');
  assert(draw('counter_rich', { ...crSpec, easing: 'spring', stiffness: 2 }, 0.6) !== draw('counter_rich', { ...crSpec, easing: 'spring', stiffness: 11 }, 0.6), 'counter_rich: easing spring + stiffness 2 ≠ 11 (a FÍSICA do spec dirige a curva)');
  assert(draw('counter_rich', { ...crSpec, easing: 'spring', damping: 0.1 }, 0.6) !== draw('counter_rich', { ...crSpec, easing: 'spring', damping: 0.9 }, 0.6), 'counter_rich: damping 0.1 ≠ 0.9 (quique REAL)');
  assert(draw('logo_stinger', { intensity: 0.5 }, 0.6) !== draw('logo_stinger', { intensity: 1.5 }, 0.6), 'logo_stinger: intensity muda os traços');

  // counter_rich formatos: prefix/suffix/decimais no traço
  const crDraw = draw('counter_rich', { countTo: 1234567, prefix: 'R$', suffix: '%', decimals: 1 }, 2.8);
  assert(/R\$/.test(crDraw) && /%/.test(crDraw), 'counter_rich: prefixo/sufixo DESENHADOS no frame final');
  const crMid = draw('counter_rich', { countTo: 1234567, decimals: 0 }, 0.5);
  assert(/fillText/.test(crMid), 'counter_rich: número presente durante a contagem');
  // counter com física: o valor FINAL é exato (blend terminal garante o alvo)
  const crEnd = draw('counter_rich', { countTo: 847, easing: 'spring', stiffness: 2, damping: 0.1, decimals: 0 }, 3.0);
  assert(/847/.test(crEnd), 'counter_rich + spring lento: número FINAL exato (847 — o blend terminal nunca erra o alvo)');

  /* ================================================================ */
  hr('C — não-regresso: catálogo 23 (16 t51/t52 + 7 r16), antigos intactos, errata typewriter');

  /* [r16/C2] 16→23: os 7 do Pacote Cinema entraram no MESMO commit (regra
   * da agulha: o número só muda com a causa junto). */
  assert(codeLayer.MOTION_TEMPLATES.length === 23, `catálogo = 23 templates (achou ${codeLayer.MOTION_TEMPLATES.length})`);
  for (const t of T51_TEMPLATES) {
    assert(codeLayer.MOTION_TEMPLATES.includes(t), `template antigo ${t} SEGUE no catálogo`);
  }
  for (const t of T52_TEMPLATES) {
    assert(codeLayer.MOTION_TEMPLATES.includes(t), `template novo ${t} no catálogo`);
  }
  for (const t of R16_TEMPLATES) {
    assert(codeLayer.MOTION_TEMPLATES.includes(t), `template r16 ${t} no catálogo`);
  }
  assert(codeLayer.parseCodeLayerSpec(undefined, 'export default () => <div>SEM NADA</div>;').template === 'fallback', 'TSX sem template → fallback honesto (t43 C1 preservado)');

  // spec antigo: sem hints novos → SEM campos novos (defaults = comportamento t51)
  const oldSpec = codeLayer.parseCodeLayerSpec({ headline: 'ANTIGO', animation_style: 'spring_scale' }, undefined);
  assert(!('intensity' in oldSpec) && !('easing' in oldSpec) && !('stiffness' in oldSpec), 'spec dos antigos SEM campos novos quando hints ausentes (defaults preservam byte a byte)');
  const withHints = codeLayer.parseCodeLayerSpec({ headline: 'NOVO', animation_style: 'impact_frame', intensity: 2, easing: 'spring', direction: 'right', impact_count: 4 }, undefined);
  assert(withHints.intensity === 2 && withHints.easing === 'spring' && withHints.direction === 'right' && withHints.impactCount === 4, 'hints novos chegam ao spec (params vencem)');
  const fromTsx = codeLayer.parseCodeLayerSpec(undefined, 'const p = { headline: "DO TSX", animation_style: "comic_wipe", intensity: 1.5, easing: "elastic", direction: "up" }; export default () => <h1>{p.headline}</h1>;');
  assert(fromTsx.template === 'comic_wipe' && fromTsx.intensity === 1.5 && fromTsx.easing === 'elastic' && fromTsx.direction === 'up', 'extração do TSX: literais novos lidos (intensity/easing/direction)');
  assert(codeLayer.parseCodeLayerSpec(undefined, 'const p = { headline: "X", animation_style: "typewriter" }; export default () => <h1>{p.headline}</h1>;').template === 'fallback', 'ERRATA typewriter: rejeitado → fallback (o enum não promete mais o que não desenha)');
  assert(codeLayer.templateBackground('chromatic_glitch') === '#0a0a0a' && codeLayer.templateBackground('logo_stinger') === '#08080c', 'cards de tela cheia: chromatic_glitch e logo_stinger têm fundo próprio');
  assert(codeLayer.templateBackground('impact_frame') === '' && codeLayer.templateBackground('kinetic_mask') === '', 'impact_frame/kinetic_mask são overlays (o vídeo aparece embaixo)');

  /* ================================================================ */
  hr('D — preview≡export por REGEX (uma verdade, três consumidores)');

  const srcRender = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/render.ts'), 'utf-8');
  const srcWorkspace = fs.readFileSync(path.join(repoRoot, 'src/components/harness/AgentHarnessWorkspace.tsx'), 'utf-8');
  const srcCatalog = fs.readFileSync(path.join(repoRoot, 'src/components/harness/MotionCatalogPreview.tsx'), 'utf-8');
  const srcPanel = fs.readFileSync(path.join(repoRoot, 'src/components/harness/ClipPropertiesPanel.tsx'), 'utf-8');

  assert(/import \{ drawCodeLayer \} from "\.\/codeLayer"/.test(srcRender), 'render.ts (EXPORT) importa drawCodeLayer — o motor desenha pela mesma fn');
  assert(/drawCodeLayer\(/.test(srcWorkspace), 'AgentHarnessWorkspace (PRÉVIA do harness) chama drawCodeLayer');
  assert(/drawCodeLayer\(/.test(srcCatalog), 'MotionCatalogPreview (catálogo animado) chama drawCodeLayer — o usuário vê o MESMO movimento que o export tira');
  assert(/requestAnimationFrame/.test(srcCatalog) && /cancelAnimationFrame/.test(srcCatalog), 'catálogo: rAF anima + CANCEL no cleanup (sem leak — pausa quando fechado)');
  assert(/performance\.now\(\)/.test(srcCatalog) && !/new Date\(\)/.test(srcCatalog), 'catálogo usa performance.now como fonte de TEMPO da UI (nunca Date no desenho)');
  assert(/patchCode\(/.test(srcPanel) && /patch\(\{ code: \{ \.\.\.code/.test(srcPanel), 'painel escreve clip.code REAL (patchCode → onUpdate — nada de vitrine)');
  assert(/MotionCatalogPreview onApply=\{applyTemplate\}/.test(srcPanel), 'painel monta o catálogo com applyTemplate (a MESMA cadeia do select)');
  assert(/parseCodeLayerSpec\(/.test(srcPanel), 'painel troca de template por parseCodeLayerSpec (mesma fn da tool e do motor)');

  /* ================================================================ */
  hr('E — registry + skill sincronizados com o catálogo real');

  const { GALAXYCUT_AI_TOOLS } = registry;
  const kinetic = GALAXYCUT_AI_TOOLS.find((t) => t.name === 'code_generate_kinetic_typography');
  const inject = GALAXYCUT_AI_TOOLS.find((t) => t.name === 'code_inject_to_timeline_track');
  const update = GALAXYCUT_AI_TOOLS.find((t) => t.name === 'timeline_update_clip');

  const kineticEnum = kinetic?.parameters?.properties?.animation_style?.enum ?? [];
  const injectEnum = inject?.parameters?.properties?.animation_style?.enum ?? [];
  for (const t of T52_TEMPLATES) {
    assert(kineticEnum.includes(t), `registry kinetic enum contém ${t}`);
    assert(injectEnum.includes(t), `registry inject enum contém ${t}`);
  }
  for (const t of R16_TEMPLATES) {
    assert(kineticEnum.includes(t), `registry kinetic enum contém ${t} (r16)`);
    assert(injectEnum.includes(t), `registry inject enum contém ${t} (r16)`);
  }
  assert(!kineticEnum.includes('typewriter'), 'ERRATA: typewriter FORA do enum da kinetic (enum = catálogo real)');
  assert(kineticEnum.length === 23 && injectEnum.length === 23, `enums com os 23 templates (kinetic ${kineticEnum.length} · inject ${injectEnum.length})`);
  assert(!!inject?.parameters?.properties?.intensity && !!inject?.parameters?.properties?.easing && !!inject?.parameters?.properties?.direction, 'inject expõe intensity/easing/direction (hints opcionais)');
  const updProps = update?.parameters?.properties ?? {};
  assert(!!updProps.motion_intensity && !!updProps.motion_easing && !!updProps.motion_direction, 'timeline_update_clip expõe motion_intensity/motion_easing/motion_direction (a ponte dirige a física)');

  const exeSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/toolExecutor.ts'), 'utf-8');
  assert(/intensity: params\.intensity/.test(exeSrc) && /easing: params\.easing/.test(exeSrc), 'injectCode repassa os hints de física ao parseCodeLayerSpec');
  assert(/params\.motion_intensity != null \? params\.motion_intensity : curSpec\.intensity/.test(exeSrc), 'timeline_update_clip aplica motion_intensity no spec (painel/tool: mesma fonte)');

  const srcSkill = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/ponte/skill.ts'), 'utf-8');
  const docSkill = fs.readFileSync(path.join(repoRoot, 'docs/skill-galaxycut-ponte.md'), 'utf-8');
  const skillText = srcSkill + docSkill;
  for (const t of T52_TEMPLATES) {
    assert(skillText.includes(t), `skill da ponte cataloga ${t} (skill.ts + docs)`);
  }
  for (const t of R16_TEMPLATES) {
    assert(skillText.includes(t), `skill da ponte cataloga ${t} (r16 — skill.ts + docs)`);
  }
  assert(/23 templates com física de verdade/.test(docSkill), 'docs: ' + 'catálogo anunciado com a física (23 templates — r16/C2 re-ancorado)');
  assert(/motion_intensity/.test(docSkill) && /motion_easing/.test(docSkill), 'skill ensina a gramática dos parâmetros (motion_* na update)');
  assert(/Motion graphics: pergunte o ESTILO antes/.test(docSkill), 'REGRA DE OURO 9 na skill (motion: perguntar estilo — mesma régua das legendas)');

  // par cruzado app↔fork (quando o clone do fork está presente — ambiente do
  // líder/agente; skip honesto fora dele, contado como skip, não como falha)
  if (fs.existsSync(path.join(forkRoot, 'SKILL.md'))) {
    const forkSkill = fs.readFileSync(path.join(forkRoot, 'SKILL.md'), 'utf-8');
    assert(forkSkill === docSkill, 'PAR CRUZADO: fork SKILL.md === app docs BYTE A BYTE (sync E4/t47 vivo)');
    const forkModule = fs.readFileSync(path.join(forkRoot, 'relay/src/lib/galaxycut-skill.ts'), 'utf-8');
    for (const t of ['impact_frame', 'counter_rich', 'logo_stinger']) {
      assert(forkModule.includes(t), `módulo GERADO do relay cataloga ${t} (deploy pendente = líder)`);
    }
    console.log('  · par cruzado conferido com o clone do fork em ../ponte-local');
  } else {
    console.log('  · clone do fork ausente — par cruzado SKIPADO (honesto; o líder re-confere com o clone)');
  }

  /* ================================================================ */
  hr(`RESULTADO — ${checks} asserções`);
  if (failures.length) {
    console.log(`✗ ${failures.length} FALHA(S):`);
    failures.forEach((f) => console.log('  - ' + f));
    process.exitCode = 1;
  }
  console.log(`[t52-verify] motion cinema provada: física → 6 templates → parametrização → preview≡export → skill.`);
}

main().catch((e) => {
  console.error('[t52-verify] ERRO FATAL:', e);
  process.exitCode = 1;
}).finally(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  process.exit(process.exitCode || 0);
});
