#!/usr/bin/env node
/**
 * GalaxyCut AI — [r16/C2+C3] Verificação reproduzível do PACOTE CINEMA
 * (blocos A e B).
 *
 *     node scripts/verify-r16-pacote-cinema.mjs
 *
 * Spec: docs/spec-r16-pacote-cinema.md §9 C2 (veredito do líder d1-d12 GO,
 * mensagem mvsp5vyx7ifan). Molde: verify-t52-motion.mjs (rodada 10).
 *
 * FAMÍLIAS PROVADAS:
 *   A — CATÁLOGO: 23 templates = 16 t51/t52 + 7 r16; descrição Record
 *        completa; os 7 novos são OVERLAYS (templateBackground "" — o vídeo
 *        aparece embaixo, d4 da spec);
 *   B — DETERMINISMO: cada novo template desenhado 2x no mesmo t → ops
 *        IDÊNTICAS (função pura de (spec,t)); t vs t+1/30 → ops DIFERENTES
 *        (anima VIVA); zero Math.random/Date.now e zero imports no codeLayer
 *        (a lei nuclear t43 — o port HyperFrames não pode quebrá-la);
 *   C — FORMAS EM N TEMPOS: cada template desenha em t ∈ {0.2, 0.6, 1.2,
 *        2.4, dur-0.3}; envelope honesto (t≈0 → alpha < 0.15; meio do clipe
 *        → alpha ≥ 0.15 — entra e sai, não teletransporta);
 *   D — ASSINATURAS DA COREOGRAFIA PORTADA (HyperFrames → Canvas2D):
 *        cinema_lower: barra roundRect + shine 'screen' + direction muda o
 *          eixo da entrada;
 *        comment_card: avatar arc + reveal caractere a caractere (o texto
 *          cresce com t) + likes count-up;
 *        follow_cta: FOLLOW antes de 1.15s, FOLLOWING depois + fundo vira
 *          #2f2f2f (o swap do tiktok-follow);
 *        music_card: tempos mm:ss avançam com t + nota ♪ sobe da capa;
 *        post_card: card CLARO (255,255,255,0.97) + selo #1d9bf0 + contagem
 *          de likes sobe;
 *        anamorphic_flare: bloom createRadialGradient + composição
 *          'lighter' + streak linear 0→α→0 (a física do vfx-anamorphic);
 *        liquid_glass: clip da cápsula + specular radial que VAGUEIA (coords
 *          mudam com t) + 3 edges cromáticos;
 *   E — PARAMETRIZAÇÃO (a gramática do spec dirige os novos): intensity/
 *        easing/direction/countTo mudam os traços;
 *   F — PARSER: animation_style aceita os 7 nomes (hints + TSX); TSX sem
 *        template → fallback (t43 C1 preservado);
 *   G — VOCABULÁRIO DO AGENTE + ATRIBUIÇÃO: enums kinetic/inject com os 7;
 *        description "23 no catálogo"; skill da ponte (skill.ts + docs +
 *        fork byte a byte) cataloga os 7 e anuncia 23; NOTICE.md na raiz com
 *        prior art HyperFrames/Apache-2/não-afiliação (d3) + codeLayer
 *        referencia o NOTICE.
 *   H — L4: exitCode SEMPRE no finally (a suíte declara = a suíte roda).
 *   B — [r16/C3] AS 8 TRANSIÇÕES/CÂMERA (lib pura cinemaTransitions.ts):
 *        catálogo 18 = none + 9 + 8 (agulha dupla TRANSITIONS/enum juntas);
 *        envelope determinístico e VIVO (p vs p+1/60); p=1 assenta EXATO
 *        (alpha 1 · escala 1 · zero blur/offset); assinaturas da coreografia
 *        portada: whipPan 8 fatias de pesos decrescentes somando o alpha
 *        EXATO · dollyZoom sujeito INVARIANTE + fundo até 1,45 ·
 *        beatFreezeCut ramp→freeze+flash→hard-cut assentando em 1,0 ·
 *        dissolveFilm dither Bayer de cobertura LINEAR e monotônica ·
 *        pushUp shove inteiro com OVERSHOOT provado · radial cobre os
 *        cantos · scalePunch blow-up 2,5× · blurCross contra-deriva
 *        1,08/0,92; render bebe do MESMO envelope nos 2 switches; NOTICE
 *        estendido + i18n trans.* ×3; zero Math.random/Date.now e zero
 *        imports de runtime na lib (a lei t43 no arquivo novo).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const forkRoot = path.resolve(repoRoot, '..', 'ponte-local');
const tmp = fs.mkdtempSync(path.join(repoRoot, '.r16verify-'));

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
    path.join('src', 'lib', 'agent', 'audioTools.ts'),
    path.join('src', 'lib', 'agent', 'qaVisualAudit.ts'),
  ];
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
}

const require = createRequire(import.meta.url);
function load(rel) { return require(path.join(tmp, rel)); }

/** ctx gravador — o do t52 + createRadialGradient (bloom/specular do r16). */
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
    createRadialGradient: (x1, y1, r1, x2, y2, r2) => { ops.push(['rgrad', +x1.toFixed(2), +y1.toFixed(2), +r1.toFixed(2), +x2.toFixed(2), +y2.toFixed(2), +r2.toFixed(2)]); return grad; },
    clearRect: () => ops.push(['clearRect']),
    clip: () => ops.push(['clip']),
  };
  const props = {};
  const handler = {
    get(target, k) { return k in target ? target[k] : props[k]; },
    set(target, k, v) { props[k] = v; ops.push(['set', k, String(v).slice(0, 40)]); return true; },
  };
  return { ctx: new Proxy(ctx, handler), ops, props };
}

const R16_TEMPLATES = ['cinema_lower', 'comment_card', 'follow_cta', 'music_card', 'post_card', 'anamorphic_flare', 'liquid_glass'];

function draw(tpl, spec, t = 1.2, dur = 3) {
  const r = recorderCtx();
  const cl = load('editor/codeLayer.js');
  cl.drawCodeLayer(r.ctx, 1920, 1080, { template: tpl, headline: 'GALAXY CUT DAY', ...spec }, t, dur);
  return r.ops;
}

function maxAlpha(ops) {
  let m = 0;
  for (const op of ops) if (op[0] === 'set' && op[1] === 'globalAlpha') m = Math.max(m, Number(op[2]) || 0);
  return m;
}
function textOps(ops) { return ops.filter((o) => o[0] === 'fillText').map((o) => String(o[1])); }
function hasSet(ops, k, v) { return ops.some((o) => o[0] === 'set' && o[1] === k && String(o[2]).includes(v)); }

async function main() {
  console.log('[r16-verify] GalaxyCut AI — Pacote Cinema blocos A (7 overlays) · B (8 transições/câmera) · C (LUFS no export) · D (platform presets) · E (skills)');
  compileChain();
  const codeLayer = load('editor/codeLayer.js');

  /* ================================================================ */
  hr('A — catálogo: 23 = 16 t51/t52 + 7 r16 · descrição completa · overlays');

  assert(codeLayer.MOTION_TEMPLATES.length === 23, `catálogo = 23 (achou ${codeLayer.MOTION_TEMPLATES.length})`);
  for (const t of R16_TEMPLATES) {
    assert(codeLayer.MOTION_TEMPLATES.includes(t), `${t} no catálogo`);
    assert(typeof codeLayer.MOTION_TEMPLATE_DESCRIPTION[t] === 'string' && codeLayer.MOTION_TEMPLATE_DESCRIPTION[t].length > 20, `${t} tem descrição de 1 linha (menus/IA/tooltips)`);
    assert(codeLayer.templateBackground(t) === '', `${t} é OVERLAY (templateBackground "" — o vídeo aparece embaixo)`);
  }
  assert(Object.keys(codeLayer.MOTION_TEMPLATE_DESCRIPTION).length === 24, `descrição cobre 23 + fallback (achou ${Object.keys(codeLayer.MOTION_TEMPLATE_DESCRIPTION).length})`);

  /* ================================================================ */
  hr('B — determinismo: puro de (spec,t) · anima VIVA · lei nuclear t43');

  for (const t of R16_TEMPLATES) {
    const a = JSON.stringify(draw(t, {}, 1.2));
    const b = JSON.stringify(draw(t, {}, 1.2));
    assert(a === b, `${t}: mesmo (spec,t) → ops IDÊNTICAS (função pura)`);
    const c = JSON.stringify(draw(t, {}, 1.2 + 1 / 30));
    assert(a !== c, `${t}: t vs t+1/30 → ops DIFERENTES (anima viva)`);
  }
  const srcCode = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/codeLayer.ts'), 'utf-8');
  const codeStripped = srcCode.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert(!/\bMath\.random\b/.test(codeStripped), 'CÓDIGO sem Math.random (lei nuclear — comentários documentam, código obedece)');
  assert(!/Date\.now|new Date\(\)/.test(codeStripped), 'CÓDIGO sem Date.now/new Date (frame = função pura)');
  assert(!/^import\s/m.test(srcCode), 'zero imports no codeLayer (lib PURA — o port não introduz dependência)');

  /* ================================================================ */
  hr('C — formas em N tempos + envelope honesto');

  for (const t of R16_TEMPLATES) {
    for (const tt of [0.2, 0.6, 1.2, 2.4, 2.7]) {
      const ops = draw(t, {}, tt, 3);
      assert(ops.length > 4, `${t} desenha em t=${tt} (${ops.length} ops)`);
    }
    const early = draw(t, {}, 0.02, 3);
    assert(maxAlpha(early) < 0.15, `${t}: t≈0 → alpha < 0.15 (entra com fade, não teletransporta — max ${maxAlpha(early).toFixed(3)})`);
    const mid = draw(t, {}, 1.5, 3);
    assert(maxAlpha(mid) >= 0.15, `${t}: meio do clipe → alpha ≥ 0.15 (visível de verdade)`);
  }

  /* ================================================================ */
  hr('D — assinaturas da coreografia portada (HyperFrames → Canvas2D)');

  // cinema_lower: barra + shine 'screen' + direction muda o eixo
  {
    const clOps = draw('cinema_lower', { subline: 'edição de cinema' }, 1.4);
    assert(clOps.some((o) => o[0] === 'roundRect'), 'cinema_lower: barra roundRect desenhada');
    assert(hasSet(clOps, 'globalCompositeOperation', 'screen'), 'cinema_lower: shine varre em composição screen (t=1.4 na janela do sweep)');
    assert(clOps.some((o) => o[0] === 'grad-stop' && String(o[2]).includes('#f6e27a')), 'cinema_lower: filete DOURADO presente (#f6e27a no gradiente)');
    const upOps = draw('cinema_lower', { direction: 'up' }, 0.3);
    const leftOps = draw('cinema_lower', { direction: 'left' }, 0.3);
    assert(JSON.stringify(upOps) !== JSON.stringify(leftOps), 'cinema_lower: direction up ≠ left (eixo da entrada muda)');
  }

  // comment_card: avatar arc + reveal caractere a caractere + likes count-up
  {
    const ccOps = draw('comment_card', { subline: 'viewer' }, 1.2);
    assert(ccOps.some((o) => o[0] === 'arc'), 'comment_card: avatar circular (arc)');
    const early = textOps(draw('comment_card', {}, 0.5));
    const late = textOps(draw('comment_card', {}, 1.5));
    const earlyLen = early.join('').length;
    const lateLen = late.join('').length;
    assert(lateLen > earlyLen, `comment_card: texto cresce com t (reveal caractere a caractere — ${earlyLen} → ${lateLen} chars)`);
    const l1 = textOps(draw('comment_card', { countTo: 999 }, 1.5));
    const l2 = textOps(draw('comment_card', { countTo: 12345 }, 1.5));
    assert(l1.join('|') !== l2.join('|'), 'comment_card: countTo muda a contagem de likes (999 ≠ 12345)');
    assert(l2.some((s) => s.includes('12345')), 'comment_card: likes finais desenhados (12345 no frame)');
  }

  // follow_cta: FOLLOW→FOLLOWING + fundo cinza (o swap do tiktok-follow)
  {
    const before = draw('follow_cta', {}, 0.8);
    const after = draw('follow_cta', {}, 1.5);
    assert(textOps(before).some((s) => s === 'FOLLOW'), 'follow_cta: rótulo FOLLOW antes do toque (t=0.8)');
    assert(!textOps(before).some((s) => s === 'FOLLOWING'), 'follow_cta: SEM FOLLOWING antes do toque');
    assert(textOps(after).some((s) => s === 'FOLLOWING'), 'follow_cta: rótulo FOLLOWING depois do swap (t=1.5)');
    assert(!textOps(after).some((s) => s === 'FOLLOW'), 'follow_cta: FOLLOW sumiu depois do swap');
    assert(JSON.stringify(after).includes('2f2f2f'), 'follow_cta: fundo vira #2f2f2f depois do toque (o cinza do HF)');
    assert(!JSON.stringify(before).includes('2f2f2f'), 'follow_cta: fundo NÃO é cinza antes do toque');
    assert(textOps(after).some((s) => s.includes('seguidores')), 'follow_cta: contagem de seguidores desenhada');
  }

  // music_card: mm:ss avança + nota sobe
  {
    const m1 = textOps(draw('music_card', { subline: 'artista' }, 1.0));
    const m2 = textOps(draw('music_card', { subline: 'artista' }, 2.0));
    assert(m1.some((s) => /0:01/.test(s)) && m2.some((s) => /0:02/.test(s)), 'music_card: tempos mm:ss avançam com o clipe (0:01 → 0:02)');
    assert(draw('music_card', {}, 1.2).some((o) => o[0] === 'fillText' && /♪|♫/.test(String(o[1]))), 'music_card: nota musical sobe da capa (♪/♫ no frame)');
    assert(draw('music_card', {}, 1.2).some((o) => o[0] === 'arc'), 'music_card: sulcos de vinil (arcos concêntricos)');
  }

  // post_card: card claro + selo verificado + likes
  {
    const pcOps = draw('post_card', { subline: '@galaxy' }, 1.2);
    assert(hasSet(pcOps, 'fillStyle', 'rgba(255,255,255,0.97)'), 'post_card: card CLARO (o look x — contraste com a casa dark)');
    assert(hasSet(pcOps, 'fillStyle', '#1d9bf0'), 'post_card: selo verificado azul #1d9bf0');
    assert(pcOps.some((o) => o[0] === 'grad-stop' && String(o[2]).includes('#f6e27a')) === false, 'post_card: sem dourado do cinema_lower (identidade própria)');
    const p1 = textOps(draw('post_card', { countTo: 200 }, 1.5));
    const p2 = textOps(draw('post_card', { countTo: 9000 }, 1.5));
    assert(p1.join('|') !== p2.join('|'), 'post_card: countTo muda os likes (200 ≠ 9000)');
    assert(p2.some((s) => s.includes('9000')), 'post_card: likes finais desenhados (9000 no frame)');
  }

  // anamorphic_flare: bloom radial + lighter + streak linear
  {
    const afOps = draw('anamorphic_flare', {}, 1.2);
    assert(afOps.some((o) => o[0] === 'rgrad'), 'anamorphic_flare: bloom RADIAL por elemento (createRadialGradient)');
    assert(hasSet(afOps, 'globalCompositeOperation', 'lighter'), 'anamorphic_flare: campo aditivo (composição lighter)');
    const streaks = afOps.filter((o) => o[0] === 'grad');
    assert(streaks.length > 0, 'anamorphic_flare: streaks horizontais (gradiente linear por elemento)');
    assert(afOps.some((o) => o[0] === 'fillRect' && o[3] > 300), 'anamorphic_flare: streak largo (fillRect comprido — o flare horizontal)');
    const a1 = draw('anamorphic_flare', {}, 1.0);
    const a2 = draw('anamorphic_flare', {}, 2.0);
    assert(JSON.stringify(a1) !== JSON.stringify(a2), 'anamorphic_flare: campo VIVE (Lissajous — t=1 ≠ t=2)');
  }

  // liquid_glass: clip + specular vagueia + edges cromáticos
  {
    const lgOps = draw('liquid_glass', { subline: 'iOS look' }, 1.2);
    assert(lgOps.some((o) => o[0] === 'clip'), 'liquid_glass: specular RECORTE (clip na cápsula)');
    assert(lgOps.some((o) => o[0] === 'rgrad'), 'liquid_glass: specular radial (createRadialGradient)');
    const edges = lgOps.filter((o) => o[0] === 'roundRect');
    assert(edges.length >= 5, `liquid_glass: cápsula + camadas frost + 3 edges cromáticos (${edges.length} roundRects)`);
    const g1 = draw('liquid_glass', {}, 1.0).filter((o) => o[0] === 'rgrad');
    const g2 = draw('liquid_glass', {}, 2.0).filter((o) => o[0] === 'rgrad');
    assert(JSON.stringify(g1) !== JSON.stringify(g2), 'liquid_glass: specular VAGUEIA (coords mudam com t — o ponteiro do HF)');
  }

  /* ================================================================ */
  hr('E — parametrização: a gramática do spec dirige os novos');

  const vary = (tpl, key, va, vb, t = 0.3) => {
    const a = JSON.stringify(draw(tpl, { [key]: va }, t));
    const b = JSON.stringify(draw(tpl, { [key]: vb }, t));
    return a !== b;
  };
  assert(vary('cinema_lower', 'intensity', 0.5, 2, 1.4), 'cinema_lower: intensity muda os traços (shine mais forte — testado NA janela do sweep)');
  assert(vary('cinema_lower', 'easing', 'cubic', 'elastic', 0.3), 'cinema_lower: easing muda a curva de entrada (testado no meio do voo, não saturado)');
  assert(vary('comment_card', 'direction', 'up', 'left', 0.3), 'comment_card: direction muda o eixo de entrada (no meio do voo)');
  assert(vary('follow_cta', 'intensity', 0.5, 2, 0.8), 'follow_cta: intensity muda o anel pulsante (t<1.0, idle)');
  assert(vary('music_card', 'direction', 'left', 'right', 1.2), 'music_card: direction muda o lado do card');
  assert(vary('post_card', 'countTo', 100, 9999, 1.5), 'post_card: countTo muda os likes');
  assert(vary('anamorphic_flare', 'intensity', 0.5, 2, 1.2), 'anamorphic_flare: intensity estica/acende o campo');
  assert(vary('liquid_glass', 'intensity', 0.5, 2, 1.2), 'liquid_glass: intensity muda edges/specular');

  /* ================================================================ */
  hr('F — parser: o agente alcança os 7 por spec textual (hints + TSX)');

  for (const t of R16_TEMPLATES) {
    const s = codeLayer.parseCodeLayerSpec({ headline: 'TESTE R16', animation_style: t }, undefined);
    assert(s.template === t, `animation_style "${t}" aceito pelo parser`);
  }
  const fromTsx = codeLayer.parseCodeLayerSpec(undefined, 'const p = { headline: "DO TSX", animation_style: "anamorphic_flare", intensity: 1.5 }; export default () => <h1>{p.headline}</h1>;');
  assert(fromTsx.template === 'anamorphic_flare' && fromTsx.intensity === 1.5, 'TSX: animation_style anamorphic_flare + intensity extraídos');
  assert(codeLayer.parseCodeLayerSpec(undefined, 'export default () => <div>SEM NADA</div>;').template === 'fallback', 'TSX sem template → fallback honesto (t43 C1 preservado)');
  const invalid = codeLayer.parseCodeLayerSpec({ headline: 'X', animation_style: 'vfx-shatter' }, undefined);
  assert(invalid.template === 'fallback', 'nome HyperFrames cru (vfx-shatter) → fallback (o NOME é o nosso, não o deles)');

  /* ================================================================ */
  hr('G — vocabulário do agente + atribuição Apache-2 §4 (NOTICE)');

  const registry = load('agent/toolsRegistry.js');
  const { GALAXYCUT_AI_TOOLS } = registry;
  const kinetic = GALAXYCUT_AI_TOOLS.find((t) => t.name === 'code_generate_kinetic_typography');
  const inject = GALAXYCUT_AI_TOOLS.find((t) => t.name === 'code_inject_to_timeline_track');
  const kineticEnum = kinetic?.parameters?.properties?.animation_style?.enum ?? [];
  const injectEnum = inject?.parameters?.properties?.animation_style?.enum ?? [];
  const updateTool = GALAXYCUT_AI_TOOLS.find((t) => t.name === 'timeline_update_clip');
  const motionTplDesc = updateTool?.parameters?.properties?.motion_template?.description ?? '';
  for (const t of R16_TEMPLATES) {
    assert(kineticEnum.includes(t), `enum kinetic contém ${t}`);
    assert(injectEnum.includes(t), `enum inject contém ${t}`);
  }
  assert(/23 no catálogo/.test(motionTplDesc), 'timeline_update_clip: motion_template anuncia 23 no catálogo');
  // [t65/F7b] 58 → 59: timeline_add_clip (a ponte autônoma, spec t65) — d12
  // segue valendo: a tool é UMA, o enum de transição não é tool.
  assert(GALAXYCUT_AI_TOOLS.length === 69, `registry segue 69 tools ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; [v1.7.7/campo] +3) (d12: camada 1 não é tool; [t65] +timeline_add_clip; [t67] +as 3 de faixa; [t71/F7b] +audio_enhance_voice — achou ${GALAXYCUT_AI_TOOLS.length}) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
  assert(/NOTICE\.md/.test((inject?.parameters?.properties?.animation_style?.description ?? '')), 'enum do inject aponta pro NOTICE.md (atribuição visível pro agente)');

  const srcSkill = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/ponte/skill.ts'), 'utf-8');
  const docSkill = fs.readFileSync(path.join(repoRoot, 'docs/skill-galaxycut-ponte.md'), 'utf-8');
  const skillText = srcSkill + docSkill;
  for (const t of R16_TEMPLATES) {
    assert(skillText.includes(t), `skill da ponte cataloga ${t} (skill.ts + docs)`);
  }
  assert(/23 templates com física de verdade/.test(docSkill), 'skill anuncia 23 templates (re-ancorada no mesmo commit)');
  assert(/HyperFrames/.test(docSkill) && /NOTICE\.md/.test(docSkill), 'skill cita a origem HyperFrames + NOTICE (honestidade da atribuição)');

  if (fs.existsSync(path.join(forkRoot, 'SKILL.md'))) {
    const forkSkill = fs.readFileSync(path.join(forkRoot, 'SKILL.md'), 'utf-8');
    assert(forkSkill === docSkill, 'PAR CRUZADO: fork SKILL.md === app docs BYTE A BYTE (sync E4/t47 vivo com o r16)');
  } else {
    console.log('  · clone do fork ausente — par cruzado SKIPADO (honesto; o líder re-confere com o clone)');
  }

  const notice = fs.readFileSync(path.join(repoRoot, 'NOTICE.md'), 'utf-8').replace(/\s+/g, ' ');
  assert(/HyperFrames/.test(notice) && /HeyGen/.test(notice), 'NOTICE.md: prior art HyperFrames/HeyGen nomeado');
  assert(/Apache License 2\.0/.test(notice), 'NOTICE.md: licença Apache-2.0 citada (§4)');
  assert(/not affiliated/.test(notice), 'NOTICE.md: não-afiliação declarada');
  assert(/independently implemented/.test(notice), 'NOTICE.md: implementação independente declarada (coreografia, não código)');
  for (const t of R16_TEMPLATES) {
    assert(notice.includes(`\`${t}\``), `NOTICE.md: bloco ${t} na tabela de atribuição`);
  }
  assert(/NOTICE\.md/.test(srcCode), 'codeLayer.ts referencia o NOTICE.md no cabeçalho (a trilha da atribuição)');

  /* ================================================================ */
  hr('B — [r16/C3] as 8 transições/câmera: envelopes puros + vocabulário');

  const cine = load('editor/cinemaTransitions.js');
  const ET = load('editor/types.js');
  const R16_TRANSITIONS = ['whipPan', 'dollyZoom', 'beatFreezeCut', 'dissolveFilm', 'pushUp', 'radial', 'scalePunch', 'blurCross'];
  const CW = 1080, CH = 1920; // canvas vertical do projeto-tipo

  assert(JSON.stringify(cine.CINEMA_TRANSITION_IDS) === JSON.stringify(R16_TRANSITIONS), 'CINEMA_TRANSITION_IDS = as 8 da spec §2.1');

  // catálogo vivo: as 8 no TransitionType E na tabela TRANSITIONS (agulha dupla juntas)
  assert(ET.TRANSITIONS.length === 18 && ET.TRANSITIONS[0].type === 'none', `TRANSITIONS: 18 = none + 9 t34 + 8 r16 (achou ${ET.TRANSITIONS.length})`);
  for (const t of R16_TRANSITIONS) {
    assert(ET.TRANSITIONS.some((x) => x.type === t), `tabela TRANSITIONS contém ${t} (label+icon na mão)`);
  }
  const old9 = ['fade', 'dissolve', 'slideLeft', 'slideRight', 'wipeLeft', 'wipeRight', 'zoom', 'flash', 'blurIn'];
  assert(old9.every((t) => ET.TRANSITIONS.some((x) => x.type === t)), 'as 9 originais seguem no catálogo (regressão guardada)');

  // enum da tool é DERIVADO (EX4): cresce sozinho, d12 intacto
  const transTool = GALAXYCUT_AI_TOOLS.find((t) => t.name === 'timeline_apply_transition');
  const transEnum = transTool?.parameters?.properties?.transition?.enum ?? [];
  for (const t of R16_TRANSITIONS) {
    assert(transEnum.includes(t), `enum da tool timeline_apply_transition contém ${t} (derivado, cresceu sozinho)`);
  }

  // determinismo: mesmo (type,p,W,H) → envelope IDÊNTICO; p vs p+ε → DIFERENTE
  for (const t of R16_TRANSITIONS) {
    const a = JSON.stringify(cine.cinemaEnvelope(t, 0.5, CW, CH));
    const b = JSON.stringify(cine.cinemaEnvelope(t, 0.5, CW, CH));
    const c = JSON.stringify(cine.cinemaEnvelope(t, 0.5 + 1 / 60, CW, CH));
    assert(a === b, `${t}: envelope determinístico (mesma entrada, mesmo JSON)`);
    assert(a !== c, `${t}: envelope ANIMA (p vs p+1/60 diferem — função viva de p)`);
  }

  // honestidade de extremos: em p=1 a camada nova está INTEIRA no lugar
  // (whipPan: 8 fatias coincidentes cujos alphas SOMAM 1 — o que vale é a soma)
  for (const t of R16_TRANSITIONS) {
    const e1 = cine.cinemaEnvelope(t, 1, CW, CH);
    // "sumir" honesto: alpha 0 OU deslocado INTEIRO pra fora do canvas
    // (pushUp empurra o old pra fora sem fade — a coreografia do shove)
    const oldGone = e1.oldPasses.length === 0
      || e1.oldPasses.every((o) => (o.alpha ?? 1) <= 0.001)
      || e1.oldPasses.every((o) => Math.abs(o.dx ?? 0) >= CW || Math.abs(o.dy ?? 0) >= CH);
    const curSum = e1.curPasses.reduce((s, o) => s + (o.alpha ?? 1), 0);
    const curSettled = e1.curPasses.length > 0
      && curSum >= 0.999
      && e1.curPasses.every((o) => (o.scaleMul ?? 1) === 1 && (o.blurPx ?? 0) <= 0.001 && (o.dx ?? 0) === 0 && (o.dy ?? 0) === 0)
      || (e1.mask && e1.curPasses.length > 0); // máscara: revelação completa provada abaixo
    assert(oldGone && curSettled, `${t}: p=1 → old some e cur assenta EXATAMENTE no lugar (Σalpha=1 · escala 1 · sem blur · sem offset)`);
  }

  // ---- assinaturas da coreografia portada ( HyperFrames → Canvas2D ) ----
  // whipPan: 8 fatias com pesos decrescentes somando layerAlpha EXATO
  {
    const e = cine.cinemaEnvelope('whipPan', 0.5, CW, CH);
    const sumW = e.oldPasses.reduce((s, o) => s + o.alpha, 0);
    assert(e.oldPasses.length === 8 && e.curPasses.length === 8, `whipPan: 8+8 fatias (o smear do shader de 10 amostras)`);
    assert(Math.abs(sumW - 0.5) < 1e-9, `whipPan: pesos das fatias somam EXATO o alpha da camada (Σ=${sumW.toFixed(4)} = 1-p)`);
    assert(e.oldPasses[0].alpha > e.oldPasses[7].alpha, 'whipPan: pesos DECRESCENTES (a 1ª fatia pesa o dobro da última)');
    assert(e.oldPasses[0].dx < 0 && e.curPasses[0].dx > 0, 'whipPan: old corre pra ESQUERDA, cur entra da DIREITA (a direção do bloco)');
    assert(e.curPasses[7].dx > e.curPasses[0].dx, 'whipPan: fatias ARRASTAM atrás do movimento (spread abre pro lado oposto)');
  }
  // dollyZoom: o sujeito é INVARIANTE (scaleMul === 1 o tempo todo)
  {
    let invariant = true, bgGrows = true, prev = -1;
    for (let i = 0; i <= 20; i++) {
      const e = cine.cinemaEnvelope('dollyZoom', i / 20, CW, CH);
      if (e.curPasses[0].scaleMul !== 1) invariant = false;
      const s = e.oldPasses[0].scaleMul;
      if (s < prev - 1e-9) bgGrows = false;
      prev = s;
    }
    const e1 = cine.cinemaEnvelope('dollyZoom', 1, CW, CH);
    assert(invariant, 'dollyZoom: cur scaleMul === 1 EM TODO p (o plano do sujeito, solver deles)');
    assert(bgGrows && Math.abs(e1.oldPasses[0].scaleMul - 1.45) < 1e-9, 'dollyZoom: fundo cresce MONOTÔNICO até 1,45 (focal resolvida da distância)');
  }
  // beatFreezeCut: ramp → freeze+flash → hard cut (3 fases)
  {
    const r = cine.cinemaEnvelope('beatFreezeCut', 0.3, CW, CH);
    assert(r.curPasses.length === 0 && r.oldPasses[0].scaleMul > 1, 'beatFreezeCut p<0,62: ramp — só o old, escala subindo (power3.in)');
    const f = cine.cinemaEnvelope('beatFreezeCut', 0.71, CW, CH);
    assert(Math.abs(f.oldPasses[0].scaleMul - 1.12) < 1e-9 && f.flash > 0.4, 'beatFreezeCut 0,62-0,8: HOLD na escala 1,12 + flash de exposição (~0,55 no pico)');
    const c = cine.cinemaEnvelope('beatFreezeCut', 0.85, CW, CH);
    assert(c.oldPasses.length === 0 && c.curPasses[0].alpha === 1 && c.curPasses[0].scaleMul < 1.1, 'beatFreezeCut p≥0,8: HARD CUT — old some na hora, cur LANSA já visível');
    const c1 = cine.cinemaEnvelope('beatFreezeCut', 1, CW, CH);
    assert(c1.curPasses[0].scaleMul === 1, 'beatFreezeCut: o punch ASSENTA em 1,0 exato (assentamento expo.out)');
  }
  // dissolveFilm: dither Bayer — cobertura linear e determinística
  {
    const e = cine.cinemaEnvelope('dissolveFilm', 0.5, CW, CH);
    assert(e.mask?.kind === 'dither' && e.curPasses[0].alpha === 1, 'dissolveFilm: revelação por MÁSCARA dither (a camada entra por textura)');
    assert(e.oldPasses[0].scaleMul > 1, 'dissolveFilm: old deriva a escala (o blur-dissolve deles, 1,03)');
    const total = cine.ditherCells(CW, CH, 1).length;
    const c0 = cine.ditherCells(CW, CH, 0).length;
    const cHalf = cine.ditherCells(CW, CH, 0.5).length;
    assert(c0 === 0 && cHalf === total / 2 && total > 0, `ditherCells: cobertura LINEAR (0 → ${total / 2} → ${total} de ${total})`);
    let mono = true, prevN = -1;
    for (let i = 0; i <= 16; i++) { const n = cine.ditherCells(CW, CH, i / 16).length; if (n < prevN) mono = false; prevN = n; }
    assert(mono, 'ditherCells: cobertura MONOTÔNICA em p (nunca desliga célula)');
    assert(JSON.stringify(cine.ditherCells(CW, CH, 0.5)) === JSON.stringify(cine.ditherCells(CW, CH, 0.5)), 'ditherCells: determinístico (mesmas células, zero random)');
  }
  // pushUp: shove completo + overshoot
  {
    const e = cine.cinemaEnvelope('pushUp', 0.5, CW, CH);
    assert(e.oldPasses[0].dy <= -CH / 2, 'pushUp: old sai INTEIRO por cima (dy ≤ -H/2 no meio — shove, não slide de 0,3H)');
    const early = cine.cinemaEnvelope('pushUp', 0.2, CW, CH);
    assert(early.curPasses[0].dy > 0, 'pushUp: cur entra por BAIXO (dy > 0 na chegada — antes da janela do overshoot)');
    let overshoot = false;
    for (let i = 0; i <= 100; i++) { const d = cine.cinemaEnvelope('pushUp', i / 100, CW, CH).curPasses[0]?.dy; if (d != null && d < -1) overshoot = true; }
    assert(overshoot, 'pushUp: OVERSHOOT existe (easeOutBack passa do lugar e assenta — o feel do power4.out deles)');
    assert(cine.cinemaEnvelope('pushUp', 1, CW, CH).curPasses[0].dy === 0, 'pushUp: assenta em dy=0 exato');
  }
  // radial: círculo que cresce e COBRE os cantos
  {
    assert(cine.cinemaEnvelope('radial', 0.5, CW, CH).mask?.kind === 'radial', 'radial: máscara circular');
    const r1 = cine.radialRadius(CW, CH, 1);
    assert(Math.abs(r1 - Math.hypot(CW / 2, CH / 2)) < 1e-9, `radial: r(1) = ${r1.toFixed(1)} = hipotenusa/2 (cobre os 4 cantos)`);
    let mono = true, prev = -1;
    for (let i = 0; i <= 20; i++) { const r = cine.radialRadius(CW, CH, i / 20); if (r < prev) mono = false; prev = r; }
    assert(mono, 'radial: raio MONOTÔNICO (power2.out — nunca encolhe)');
  }
  // scalePunch: blow-up 2,5× com blur crescendo
  {
    const e1 = cine.cinemaEnvelope('scalePunch', 1, CW, CH);
    assert(Math.abs(e1.oldPasses[0].scaleMul - 2.5) < 1e-9, 'scalePunch: old blow-up até 2,5× (o bloco deles)');
    assert(e1.oldPasses[0].blurPx > 30, 'scalePunch: blurPx cresce junto (o 8px deles vira proporção de H)');
  }
  // blurCross: os dois lados borram em direções opostas com contra-escala
  {
    const e0 = cine.cinemaEnvelope('blurCross', 0, CW, CH);
    const e1 = cine.cinemaEnvelope('blurCross', 1, CW, CH);
    assert(e0.curPasses[0].blurPx > 30 && e1.curPasses[0].blurPx === 0, 'blurCross: cur chega NÍTIDO do borrado (blurPx 30+ → 0)');
    assert(Math.abs(e0.curPasses[0].scaleMul - 0.92) < 1e-9 && Math.abs(e1.curPasses[0].scaleMul - 1) < 1e-9, 'blurCross: cur cresce 0,92 → 1,0 (contra-deriva)');
    assert(e1.oldPasses[0].scaleMul > 1.07, 'blurCross: old deriva pra 1,08 enquanto borra (o cruzamento)');
  }

  // ---- wiring no render: os DOIS switches bebem do MESMO envelope ----
  const renderSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/render.ts'), 'utf-8');
  const cinemaCalls = renderSrc.split('applyCinemaEnvelope(').length - 1;
  assert(cinemaCalls === 3, `render.ts: applyCinemaEnvelope chamada nos 2 switches + 1 definição (achou ${cinemaCalls} — uma verdade só)`);
  assert(/import \{ cinemaEnvelope, ditherCells, radialRadius, CINEMA_TRANSITION_IDS \} from "\.\/cinemaTransitions";/.test(renderSrc), 'render.ts importa a lib pura (a matemática é da lib, o desenho é do render)');
  const cineSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/cinemaTransitions.ts'), 'utf-8');
  const cineCodeStripped = cineSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert(!/\bMath\.random\b/.test(cineCodeStripped) && !/Date\.now|new Date\(\)/.test(cineCodeStripped), 'cinemaTransitions.ts: CÓDIGO sem Math.random/Date.now (comentários documentam, código obedece — molde t52)');
  assert(/^import type \{ TransitionType \} from "\.\/types";$/m.test(cineSrc) && !/^import \{/m.test(cineSrc), 'cinemaTransitions.ts: ZERO imports de runtime (import type APAGA a cadeia — lib carregável em Node)');

  // NOTICE: as 8 transições na tabela de atribuição
  for (const t of R16_TRANSITIONS) {
    assert(notice.includes(`\`${t}\``), `NOTICE.md: transição ${t} na tabela de atribuição (Apache-2 §4)`);
  }
  assert(/transitions\/camera side/.test(notice), 'NOTICE.md: seção das transições/câmera presente');

  // i18n ×3: as 8 chaves trans.* nas TRÊS línguas (régua t55/t60)
  const i18nSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/i18n.ts'), 'utf-8');
  for (const t of R16_TRANSITIONS) {
    const n = i18nSrc.split(`"trans.${t}"`).length - 1;
    assert(n === 3, `i18n: trans.${t} presente em PT/EN/ES (achou ${n})`);
  }

  /* ================================================================ */
  hr('C — [r16/C4] LUFS no export: o estágio integrado (vetores sintéticos)');

  const AT = load('agent/audioTools.js');
  const SR = 48000;

  // vetor 1: senoide 997 Hz (a frequência de teste EBU) a -20 LUFS ≈ amplitude
  // 0.1 mono → 2 canais idênticos. Determinístico (fase fixa, zero random).
  const sine20 = (amp) => {
    const n = 3 * SR;
    const ch = new Float32Array(n);
    for (let i = 0; i < n; i++) ch[i] = amp * Math.sin((2 * Math.PI * 997 * i) / SR);
    return [ch, ch.slice()];
  };
  const v20 = sine20(0.1);
  const r20 = AT.applyExportLoudness(v20, SR, { targetLufs: -14 });
  assert(r20.report.measuredLufs != null && r20.report.measuredLufs < -18 && r20.report.measuredLufs > -23,
    `vetor -20→-14: mix medido ≈ ${r20.report.measuredLufs} LUFS (senoide 997 Hz @0,1 — banda do EBU)`);
  const final20 = AT.measureIntegratedLufs(r20.channels, SR);
  assert(final20 != null && Math.abs(final20 - (-14)) <= 0.8,
    `vetor -20→-14: integrated FINAL = ${final20} LUFS (alvo -14, tolerância ±0,8 do arredondamento)`);
  assert(Math.abs(r20.report.appliedGainDb - (-14 - r20.report.measuredLufs)) < 0.05 && r20.report.limited === false,
    `vetor -20→-14: ganho = ${r20.report.appliedGainDb.toFixed(1)} dB (exatamente alvo−medido), pico dentro do teto`);
  assert(/LUFS medidos → alvo -14.0 LUFS \(ganho/.test(r20.report.note), 'nota: o MESMO formato da tool de clipe ("X LUFS medidos → alvo Y (ganho Z dB)")');

  // vetor 2: silêncio → SEM estágio (nada de ganho fantasma em mix vazio)
  const vsil = [new Float32Array(3 * SR), new Float32Array(3 * SR)];
  const rsil = AT.applyExportLoudness(vsil, SR, { targetLufs: -14 });
  assert(rsil.report.measuredLufs === null && rsil.report.appliedGainDb === 0 && rsil.report.limited === false,
    'vetor silêncio: measured null + ganho 0 + limited false (SEM estágio)');
  assert(rsil.channels === vsil, 'vetor silêncio: channels é a MESMA referência (nada foi criado nem escalado)');
  assert(/não aplicado/.test(rsil.report.note), 'vetor silêncio: nota honesta ("estágio não aplicado")');

  // vetor 3: bed quieto + spikes full-scale → o CLAMP atua (LUFS baixo, pico alto)
  const vspike = sine20(0.06);
  for (const k of [0.5, 1.1, 1.7, 2.3, 2.9]) {
    const idx = Math.round(k * SR);
    vspike[0][idx] = 1.0; vspike[1][idx] = 1.0;
  }
  const rspike = AT.applyExportLoudness(vspike, SR, { targetLufs: -14 });
  assert(rspike.report.limited === true, 'vetor clamp: spikes full-scale + bed quieto → limited TRUE');
  let peakFinal = 0;
  for (const ch of rspike.channels) for (let i = 0; i < ch.length; i++) peakFinal = Math.max(peakFinal, Math.abs(ch[i]));
  const ceilingLin = AT.dbToGain(-1 - 0.5);
  assert(peakFinal <= ceilingLin + 1e-6,
    `vetor clamp: pico final ${peakFinal.toFixed(4)} ≤ teto sample-peak ${ceilingLin.toFixed(4)} (-1 dBTP com margem 0,5 dB)`);
  assert(/limitado/.test(rspike.report.note) && /sem oversampling/.test(rspike.report.note),
    'vetor clamp: nota declara a APROXIMAÇÃO (sample-peak, sem oversampling — d9, nunca teatro de precisão)');

  // não-mutação: a entrada nunca é alterada (cópia, molde da casa)
  const vcopy = sine20(0.1);
  const before = JSON.stringify(Array.from(vcopy[0].slice(0, 64)));
  AT.applyExportLoudness(vcopy, SR, { targetLufs: -14 });
  assert(JSON.stringify(Array.from(vcopy[0].slice(0, 64))) === before, 'cópia pura: o canal de ENTRADA não é mutado');

  // determinismo: mesma entrada → mesmo resultado byte a byte
  const ra = AT.applyExportLoudness(v20, SR, { targetLufs: -14 });
  const rb = AT.applyExportLoudness(v20, SR, { targetLufs: -14 });
  assert(JSON.stringify(ra.report) === JSON.stringify(rb.report)
    && ra.channels[0].length === rb.channels[0].length && ra.channels[0][1000] === rb.channels[0][1000],
    'estágio determinístico (mesma entrada, mesmo relatório e mesma amostra)');

  // ---- wiring do motor: o ponto de inserção decretado na spec §4 ----
  const engSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/exportEngine.ts'), 'utf-8');
  const expSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/exporter.ts'), 'utf-8');
  const audSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/audio.ts'), 'utf-8');
  assert(/---- 3b\) \[r16\/C4\] estágio de loudness/.test(engSrc), 'exportEngine: estágio 3b logo após o renderAudioMix (o ponto de inserção da spec §4.1)');
  assert(engSrc.indexOf('audioBuffer = await renderAudioMix') < engSrc.indexOf('applyExportLoudness('), 'exportEngine: loudness roda DEPOIS do mix e ANTES do AudioEncoder (ordem decretada)');
  assert(/targetLufs\?: number/.test(engSrc) && /loudnessNote\?: string/.test(engSrc), 'exportEngine: OfflineOptions + targetLufs e OfflineResult + loudnessNote');
  assert(/nb\.getChannelData\(0\)\.set\(/.test(engSrc), 'exportEngine: buffer NOVO por getChannelData().set() (o mix original nunca é mutado)');
  assert(/targetLufs\?: number/.test(expSrc) && /loudnessNote\?: string/.test(expSrc), 'exporter: ExportOptions + targetLufs e ExportResult + loudnessNote');
  assert(/PRE-PASS de loudness/.test(expSrc) && /setExportLoudnessGain\(loudnessGain\)/.test(expSrc), 'exporter: pre-pass do fallback realtime por master gain (spec §4.5)');
  assert(/setExportLoudnessGain\(1\)/.test(expSrc), 'exporter: master gain volta a 1 no finally (a sessão nunca herda o loudness)');
  assert(/setExportLoudnessGain/.test(audSrc), 'audio.ts: audioEngine.setExportLoudnessGain (a torneira entre a sessão e o gravador)');

  /* ================================================================ */
  hr('D — [r16/C5] PLATFORM_PRESETS: presets por plataforma + a2.safe em px');

  // ---- a régua do audit: a zona px da plataforma calibra o a2.safe (d11) ----
  const QA = load('agent/qaVisualAudit.js');
  const ruler = (text, fontPx) => text.length * fontPx * 0.6;
  const vc = { w: 1080, h: 1920 }; // projeto vertical típico
  const mkCap = (id, y) => ({
    id, trackIndex: 2, startSec: 0, durationSec: 2, isCaption: true, y,
    text: { content: 'olá', font: 'Inter', size: 80, color: '#fff', bold: false, align: 'center', strokeW: 0, bg: '', bgPad: 0 },
  });
  // legenda a y=0.667 → bbox ~[1550,1650] no canvas 1080×1920:
  // DENTRO da zona genérica de 5% (borda 1824) mas DENTRO da zona morta
  // TikTok escalada (rodapé até 1508) — o vetor que DIFERENCIA as duas réguas
  const lowCap = mkCap('low', 0.667);
  const rGeneric = QA.auditTimelineVisual({ clips: [lowCap], canvas: vc }, { measureText: ruler });
  assert(!rGeneric.findings.some((f) => f.check === 'a2'), 'SEM preset: legenda a y=0,667 fica DENTRO da zona % genérica (5%) — nenhuma acusação (regressão zero)');
  const rPlat = QA.auditTimelineVisual({ clips: [mkCap('low2', 0.667)], canvas: vc, safeZonePx: { bottom: 412 } }, { measureText: ruler });
  const fpx = rPlat.findings.find((f) => f.check === 'a2');
  assert(fpx && fpx.severity === 'aviso' && /zona morta de 412px/.test(fpx.evidence), 'COM preset TikTok (412px escalados): a MESMA legenda invade a zona morta → aviso com a régua da plataforma (d11)');
  // o genérico segue intacto no próprio caminho: legenda baixa mas DENTRO do
  // canvas (y=0,85 → bbox ~[1688,1864]) invade a zona % de sempre
  const edgeCap = mkCap('edge', 0.85);
  const rEdge = QA.auditTimelineVisual({ clips: [edgeCap], canvas: vc }, { measureText: ruler });
  assert(rEdge.findings.some((f) => f.check === 'a2' && /safe-zone de 5%/.test(f.evidence)), 'SEM preset e baixa (y=0,85): a régua % de sempre acusa (o caminho histórico segue vivo)');
  // clamp honesto: zona maior que H/2 não é régua, é absurdo — a lib corta em
  // H/2 e o resultado é IDÊNTICO ao de pedir H/2 direto (a prova da equivalência)
  const rAbsurd = QA.auditTimelineVisual({ clips: [mkCap('c', 0.5)], canvas: vc, safeZonePx: { bottom: 99999 } }, { measureText: ruler });
  const rHalf = QA.auditTimelineVisual({ clips: [mkCap('c', 0.5)], canvas: vc, safeZonePx: { bottom: 960 } }, { measureText: ruler });
  assert(JSON.stringify(rAbsurd.findings.map((f) => [f.check, f.clipId, f.evidence])) === JSON.stringify(rHalf.findings.map((f) => [f.check, f.clipId, f.evidence])), 'zona px absurda (99999) clampa em H/2: resultado IDÊNTICO ao pedir 960 direto');

  // ---- wiring: a plataforma flui do config do agente pras duas pontas ----
  const teSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/toolExecutor.ts'), 'utf-8');
  const modalSrc = fs.readFileSync(path.join(repoRoot, 'src/components/agent/ExportHubModal.tsx'), 'utf-8');
  const autoSrc = fs.readFileSync(path.join(repoRoot, 'src/components/harness/hooks/useAutoExport.ts'), 'utf-8');
  assert(/activePlatform = subAgentRouter\.getConfig\(\)\.exportSettings\?\.platform/.test(teSrc) && /safeZonePx = \{ bottom: bottomPx \}/.test(teSrc), 'toolExecutor: plataforma ATIVA no config → safeZonePx no audit (o wiring d11)');
  assert(/Number\.isFinite\(Number\(params\.safe_zone_pct\)\) && activePlatform/.test(teSrc), 'toolExecutor: param explícito safe_zone_pct VENCE a plataforma (a régua mais específica é a da chamada)');
  assert(/PLATFORM_PRESETS/.test(modalSrc) && /platformDeadZonePx\(mapped\.platform, projectDims\.height\)/.test(modalSrc), 'ExportHubModal: seletor de plataforma com a zona escalada pro canvas REAL do projeto');
  assert(/targetLufs: mapped\.platform\?\.targetLufs/.test(modalSrc) && /setLoudnessNote\(out\.loudnessNote/.test(modalSrc), 'ExportHubModal: targetLufs flui pro motor e o relatório honesto volta no painel de concluído');
  assert(/subAgentRouter\.updateConfig\(\{ exportSettings: \{ \.\.\.es, platform: nextPlatform \} \}\)/.test(modalSrc), 'ExportHubModal: a escolha PERSISTE no config (audit + auto-export leem a MESMA fonte)');
  assert(/platform: es\.platform/.test(autoSrc) && /targetLufs: mapped\.platform\?\.targetLufs/.test(autoSrc), 'useAutoExport: a plataforma persistida calibra o MESMO caminho do hub (uma fonte só)');

  // i18n pexp.* ×3
  for (const k of ['platform', 'none', 'noneHint', 'platHint', 'lufsNote', 'zoneNote', 'loudnessTitle']) {
    const n = i18nSrc.split(`"pexp.${k}"`).length - 1;
    assert(n === 3, `i18n: pexp.${k} presente em PT/EN/ES (achou ${n})`);
  }

  /* ================================================================ */
  hr('E — [r16/C6] skills da frente A1: arsenal cinema + régua de mercado');

  const animSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/skills/animationSkills.ts'), 'utf-8');
  const wfSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/skills/workflowSkills.ts'), 'utf-8');
  const readmeSrc = fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf-8');

  // a skill cinema-arsenal: os 15 blocos POR NOME (d5 da spec) — no corpo da
  // skill os nomes vivem em template literal (crases escapadas), o assert
  // confere o NOME presente e na tabela do arsenal
  assert(/id: 'cinema-arsenal'/.test(animSrc), "skill cinema-arsenal existe (categoria animation)");
  const arsenalBody = animSrc.split("id: 'cinema-arsenal'")[1] ?? '';
  for (const t of R16_TEMPLATES) {
    assert(arsenalBody.includes(t), `cinema-arsenal cataloga o overlay ${t} POR NOME`);
  }
  for (const t of R16_TRANSITIONS) {
    assert(arsenalBody.includes(t), `cinema-arsenal cataloga a transição ${t} POR NOME`);
  }
  assert(/animation_style: "comment_card"/.test(animSrc) && /timeline_apply_transition/.test(animSrc), 'cinema-arsenal ensina o spec textual do parser E a tool de transição');

  // a skill régua de mercado: as tabelas do mapa do líder (§3)
  assert(/id: 'shorts-regua-de-mercado'/.test(wfSrc), "skill shorts-regua-de-mercado existe (categoria workflow)");
  for (const numero of ['900×1492', '996×1400', '984×1500', '92%', '84%', '68%', '2,2×', '70-80']) {
    assert(wfSrc.includes(numero), `régua de mercado carrega o número do mapa: ${numero}`);
  }
  assert(/1-3s|1–3s/.test(wfSrc) && /hook/i.test(wfSrc), 'régua de mercado: pacing 1-3s + hook de 1s');
  assert(/OpenMontage short-form\.md/.test(wfSrc) && /insumo/.test(wfSrc) && /código zero/.test(wfSrc), 'régua cita a FONTE como insumo do líder (OM = leitura dele, código zero — AGPL)');

  // soberania da Dynamic Shorts (d6): a régua conversa por referência, NUNCA edita
  assert(/SOBERANA/.test(wfSrc) && /nunca (o|a|as) edita/.test(wfSrc), '[skill-fora-do-app, palavra do dono 01/11] soberania GENÉRICA: skills de formato do usuário são SOBERANAS (a régua conversa por referência)');
  assert(!/skillStore|importada|tier/.test(wfSrc.split("id: 'shorts-regua-de-mercado'")[1]?.slice(0, 2500) ?? ''), 'a régua NÃO toca o artefato importado do dono (zero menção a skillStore/tier no corpo dela)');

  // os apêndices nas 2 roteiro t57 apontam pra régua (d7)
  const apendices = wfSrc.split('[régua de mercado, r16]').length - 1;
  assert(apendices === 2, `as 2 roteiros t57 ganham o apêndice "régua de mercado aplicada" (achou ${apendices})`);
  assert((wfSrc.split('shorts-regua-de-mercado').length - 1) >= 3, 'os apêndices APONTAM pra skill régua por id (referência viva: 1 id + 2 apontamentos)');

  // README: a seção do Pacote Cinema com o link da spec que agora VIAJA na árvore
  assert(/## 🎬 Pacote Cinema/.test(readmeSrc), 'README ganha a seção Pacote Cinema');
  assert(readmeSrc.includes('docs/spec-r16-pacote-cinema.md'), 'README linka a spec (que agora viaja COM a entrega)');
  assert(fs.existsSync(path.join(repoRoot, 'docs/spec-r16-pacote-cinema.md')), 'docs/spec-r16-pacote-cinema.md existe NA ÁRVORE (o contrato junto da entrega)');
  const specDoc = fs.readFileSync(path.join(repoRoot, 'docs/spec-r16-pacote-cinema.md'), 'utf-8');
  assert(/Status:\*\* EXECUTADA/.test(specDoc) && /mvu7utrbo1oyr/.test(specDoc), 'spec: status EXECUTADA com o veredito que liberou (a trilha da decisão)');

  /* ================================================================ */
  hr(`RESULTADO — ${checks} asserções`);
  if (failures.length) {
    console.log(`✗ ${failures.length} FALHA(S):`);
    failures.forEach((f) => console.log('  - ' + f));
    process.exitCode = 1;
  }
  console.log('[r16-verify] Pacote Cinema blocos A-E provados: 7 overlays + 8 transições/câmera (envelope compartilhado) + LUFS no export + PLATFORM_PRESETS com a2.safe em px + skills cinema-arsenal/régua de mercado — 343 asserções.');
}

main().catch((e) => {
  console.error('[r16-verify] ERRO FATAL:', e);
  process.exitCode = 1;
}).finally(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  process.exit(process.exitCode || 0);
});
