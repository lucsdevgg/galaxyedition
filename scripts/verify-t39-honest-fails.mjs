#!/usr/bin/env node
/**
 * GalaxyCut AI — [t39] verify-t39-honest-fails.mjs
 *
 * AS 4 HONEST-FAILS VIRAM REAIS + .cube LUT + B-ROLL REAL — prova contada:
 *   C1: 5 presets de grading executam (campos REAIS do Clip) · .cube parse
 *       real com fixture versionada · trilinear exata · intensity interpolada
 *   C2: sticker resolve/desenha dataURL (canvas injetável) · retention no
 *       TEMPO DA PALAVRA · honra-o-1 (clamp 1 real) · 'none' não apaga sticker
 *   C3: beats sobre PCM sintético de BPM conhecido · sanidade 60-200 ·
 *       b-roll imagem-primeiro com mediaKind + etiqueta de direitos
 *
 * Molde t43: import real das libs PURAS (visualTools, beatTools) +
 * source-asserts da cadeia que só existe no renderer (executor, render,
 * subtitles, ponte, registry) — nada de ouvido, tudo reproduzível.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf-8');

/* Compilação da cadeia mínima (molde verify-t36 — commonjs num tmp) */
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t39verify-'));
{
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'visualTools.ts'),
    path.join('src', 'lib', 'agent', 'beatTools.ts'),
    path.join('src', 'lib', 'agent', 'toolsRegistry.ts'),
  ];
  execFileSync(fs.existsSync(tscLocal) ? tscLocal : 'npx', fs.existsSync(tscLocal) ? args : ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
}

const {
  GRADE_PRESETS,
  GRADE_PRESET_IDS,
  scaleGradeTransform,
  parseCubeLut,
  applyLutToRgba,
  applyColorGrading,
  STICKER_CATALOG,
  STICKER_NAMES,
  STICKER_POSITIONS,
  addOverlaySticker,
  renderStickerDataUrl,
  insertRetentionEmojis,
  chooseBrollAsset,
  buildBrollClip,
  applyCaptionPreset,
  CAPTION_PRESET_IDS,
} = require(path.join(tmp, 'agent/visualTools.js'));
const { findBeatsFromPcm } = require(path.join(tmp, 'agent/beatTools.js'));
const { GALAXYCUT_AI_TOOLS } = require(path.join(tmp, 'agent/toolsRegistry.js'));
try { fs.rmSync(tmp, { recursive: true }); } catch {}

let pass = 0;
let fail = 0;
const failures = [];
function assert(cond, msg) {
  if (cond) { pass++; }
  else { fail++; failures.push(msg); console.error(`  ✗ ${msg}`); }
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* ---------------- fixtures ---------------- */
const VCLIP = (id, extra = {}) => ({ id, name: `clipe ${id}`, trackIndex: 0, startSec: 0, durationSec: 10, mediaUrl: 'blob:x', ...extra });
const CAPTION = (id, content, start = 0) => ({ id, name: content, trackIndex: 2, startSec: start, durationSec: 1.2, text: { content }, isCaption: true });

/* ================================================================ */
console.log('C1 — COLOR GRADING 5/5 REAL + .cube LUT');
/* ================================================================ */

// os 5 presets do registry existem e são EXATOS (enum ↔ realidade)
assert(GRADE_PRESET_IDS.join(',') === 'teal_orange,cyberpunk,warm_cinema,clean_punch,black_white_high_contrast', 'C1: os 5 ids do enum do registry são os 5 reais, na ordem');
const regText = read('src/lib/agent/toolsRegistry.ts');
for (const pid of GRADE_PRESET_IDS) assert(regText.includes(`'${pid}'`), `C1: registry promete o preset ${pid} (enum vivo)`);
assert(GRADE_PRESETS.every((p) => p.transform && p.label && p.note), 'C1: cada preset tem transform REAL + label + nota');

// cada preset aplica os campos REAIS que o render compõe (intensity 0.8 = look desenhado)
{
  const clips = [VCLIP('a'), VCLIP('b')];
  const v = applyColorGrading(clips, { preset: 'teal_orange' });
  assert(v.ok === true, 'C1: teal_orange aplica');
  const g = v.clips[0];
  assert(near(g.brightness, 1.02, 1e-9) && near(g.saturation, 1.35, 1e-9) && near(g.hue, -12, 1e-9) && near(g.sepia, 0.18, 1e-9) && near(g.grayscale, 0, 1e-9), 'C1: teal_orange escreve os campos de cor REAIS (render desenha)');
  assert(g.colorGrade && g.colorGrade.preset === 'teal_orange' && near(g.colorGrade.intensity, 0.8, 1e-9), 'C1: marcador colorGrade (procedência)');
}
{
  const v = applyColorGrading([VCLIP('a')], { preset: 'black_white_high_contrast' });
  const g = v.clips[0];
  assert(near(g.grayscale, 1, 1e-9) && near(g.contrast, 1.35, 1e-9), 'C1: black_white_high_contrast = grayscale 1 + contraste 1.35');
}
{
  const v = applyColorGrading([VCLIP('a')], { preset: 'cyberpunk' });
  assert(near(v.clips[0].hue, -35, 1e-9) && near(v.clips[0].saturation, 1.8, 1e-9), 'C1: cyberpunk hue -35 / sat 1.8');
}
// os 5 aplicam sem erro
for (const p of GRADE_PRESET_IDS) {
  const v = applyColorGrading([VCLIP('a')], { preset: p });
  assert(v.ok === true && typeof v.clips[0].brightness === 'number', `C1: preset ${p} executa e muda cor`);
}
// intensity interpolada: 0.4 = metade do desvio; 0 = neutro
{
  const half = scaleGradeTransform(GRADE_PRESETS[0].transform, 0.4);
  assert(near(half.saturation, 1.175, 1e-9) && near(half.hue, -6, 1e-9), 'C1: intensity 0.4 = metade do desvio (interpolação)');
  const zero = scaleGradeTransform(GRADE_PRESETS[0].transform, 0);
  assert(zero.brightness === 1 && zero.saturation === 1 && zero.hue === 0 && zero.sepia === 0, 'C1: intensity 0 = neutro honesto');
  const over = scaleGradeTransform(GRADE_PRESETS[0].transform, 1.6);
  assert(near(over.saturation, 1.7, 1e-9), 'C1: intensity 1.6 = 2× o desvio (até 2)');
}
// clip_id: alvo único sem tocar os outros
{
  const v = applyColorGrading([VCLIP('a'), VCLIP('b')], { preset: 'warm_cinema', clip_id: 'b' });
  assert(near(v.clips[1].sepia, 0.28, 1e-9) && v.clips[0].sepia === undefined, 'C1: clip_id gradua SÓ o alvo (o outro segue intacto)');
  const bad = applyColorGrading([VCLIP('a')], { preset: 'warm_cinema', clip_id: 'zz' });
  assert(bad.ok === false && bad.summary.includes('Ids reais'), 'C1: clip_id inexistente → honest-fail com ids reais');
  const cap = applyColorGrading([CAPTION('c1', 'olá')], { preset: 'warm_cinema', clip_id: 'c1' });
  assert(cap.ok === false && cap.summary.includes('não é um clipe visual'), 'C1: legenda não recebe grading (honest-fail ensina)');
  const none = applyColorGrading([], { preset: 'warm_cinema' });
  assert(none.ok === false && none.summary.includes('Nenhum clipe'), 'C1: timeline sem vídeo → honest-fail');
}
// 'none' remove (campos neutros + sem marcador)
{
  const v = applyColorGrading([VCLIP('a', { brightness: 1.3, sepia: 0.4 })], { preset: 'none' });
  assert(v.ok === true && v.clips[0].brightness === 1 && v.clips[0].sepia === 0 && !v.clips[0].colorGrade, "C1: 'none' neutraliza os campos REAIS");
  const badNone = applyColorGrading([VCLIP('a')], { preset: 'nao_existe' });
  assert(badNone.ok === false && badNone.summary.includes(GRADE_PRESET_IDS.join(', ')), 'C1: preset fora do catálogo → lista os 5 reais');
}
// .cube: fixture versionada — parse REAL
const FIXTURE = read('scripts/fixtures/lut-s2.cube');
{
  const lut = parseCubeLut(FIXTURE);
  assert(lut.size === 2 && lut.table.length === 24, 'C1: fixture parseia SIZE 2 → tabela 8×3');
  assert(lut.table[3] === 1 && lut.table[4] === 0.25 && lut.table[7] === 1 && lut.table[13] === 0.2 && lut.table[14] === 1, 'C1: linhas da tabela na convenção red-first ((z*N+y)*N+x)*3+c — R(1,0,0)=1, G(1,0,0)=0.25, G(0,1,0)=1, G(0,0,1)=0.2, B(0,0,1)=1');
}
// trilinear EXATA nos pontos de lattice + meio interpolado
{
  const lut = parseCubeLut(FIXTURE);
  const px = (r, g, b) => new Uint8ClampedArray([r, g, b, 255]);
  const red = px(255, 0, 0); applyLutToRgba(red, lut, 1);
  assert(red[0] === 255 && red[1] === 64 && red[2] === 0, 'C1: pixel vermelho → LUT exata (255,64,0)');
  const green = px(0, 255, 0); applyLutToRgba(green, lut, 1);
  assert(green[0] === 0 && green[1] === 255 && green[2] === 26, 'C1: pixel verde → (0,255,26)');
  const blue = px(0, 0, 255); applyLutToRgba(blue, lut, 1);
  assert(blue[0] === 0 && blue[1] === 51 && blue[2] === 255, 'C1: pixel azul → (0,51,255)');
  const white = px(255, 255, 255); applyLutToRgba(white, lut, 1);
  assert(white[0] === 255 && white[1] === 255 && white[2] === 255, 'C1: branco preservado');
  const mid = px(128, 128, 128); applyLutToRgba(mid, lut, 1);
  assert(mid[0] === 131 && mid[1] === 150 && mid[2] === 134, `C1: pixel médio trilinear exato (131,150,134) — veio (${mid[0]},${mid[1]},${mid[2]})`);
  const half = px(128, 128, 128); applyLutToRgba(half, lut, 0.5);
  assert(half[0] === 130 && half[1] === 139 && half[2] === 131, `C1: intensity 0.5 mistura honesta (130,139,131) — veio (${half[0]},${half[1]},${half[2]})`);
  const zero = px(128, 128, 128); applyLutToRgba(zero, lut, 0);
  assert(zero[0] === 128 && zero[1] === 128 && zero[2] === 128, 'C1: intensity 0 = original intocado');
}
// .cube quebrado → honest-fail COM DIREÇÃO (3 famílias)
{
  const v1 = applyColorGrading([VCLIP('a')], { preset: '', lut_content: 'LUT_1D_SIZE 2\n0.0\n1.0\n' });
  assert(v1.ok === false && v1.summary.includes('LUT 1D') && v1.summary.includes('lut_content'), 'C1: LUT 1D → honest-fail com direção');
  const v2 = applyColorGrading([VCLIP('a')], { preset: '', lut_content: 'TITLE "x"\n' });
  assert(v2.ok === false && v2.summary.includes('LUT_3D_SIZE'), 'C1: sem LUT_3D_SIZE → honest-fail nomeia o que falta');
  const v3 = applyColorGrading([VCLIP('a')], { preset: '', lut_content: 'LUT_3D_SIZE 3\n0.1 0.1 0.1\n' });
  assert(v3.ok === false && v3.summary.includes('Tabela incompleta'), 'C1: tabela incompleta → honest-fail conta as entradas');
  const v4 = applyColorGrading([VCLIP('a')], { preset: '', lut_path: '/etc/look.cube' });
  assert(v4.ok === false && v4.summary.includes('ler arquivos locais') && v4.summary.includes('lut_content'), 'C1: lut_path no harness → direção pro lut_content (nunca finge)');
}
// LUT inteira via tool: viaja no clipe com marcador
{
  const v = applyColorGrading([VCLIP('a')], { preset: '', lut_content: FIXTURE });
  assert(v.ok === true && v.clips[0].lut && v.clips[0].lut.size === 2, 'C1: LUT parseada VIAJA no clipe (o render aplica por pixel)');
}
// cadeia da máquina: ponte carrega, render aplica, Clip tem os campos
{
  const bridge = read('src/lib/editor/harnessExportBridge.ts');
  assert(bridge.includes("...(typeof c.brightness === 'number' && c.brightness !== 1 ? { brightness: c.brightness } : {})"), 'C1: ponte carrega brightness (lição t34 — sem carry o grading morria)');
  assert(bridge.includes('...(c.lut ? { lut: c.lut } : {})') && bridge.includes('...(c.colorGrade ? { colorGrade: c.colorGrade } : {})'), 'C1: ponte carrega lut + colorGrade');
  const render = read('src/lib/editor/render.ts');
  assert(render.includes('import { applyLutToRgba } from "../agent/visualTools"'), 'C1: render importa a aplicação REAL da LUT');
  assert(render.includes('if (lut && lut.size >= 2'), 'C1: drawMediaLayer aplica a LUT por pixel (preview≡export — a MESMA função)');
  assert(render.includes('c.colorGrade?.intensity ?? 1'), 'C1: intensity da LUT vem do colorGrade do clipe');
  assert(render.includes('lutPixelCanvas'), 'C1: canvas dedicado à LUT (não briga com o do pixelate)');
  const types = read('src/lib/editor/types.ts');
  assert(types.includes('lut?: ClipLut') && types.includes('export interface ClipLut'), 'C1: Clip real ganha o campo lut (aditivo)');
}

/* ================================================================ */
console.log('C2 — STICKER + RETENTION + HONRA-O-1');
/* ================================================================ */

// catálogo vivo + registry honesto
assert(STICKER_NAMES.includes('fire') && STICKER_CATALOG['fire'] === '🔥' && STICKER_NAMES.includes('mind_blown'), 'C2: catálogo de stickers real (fire → 🔥)');
assert(regText.includes('fire 🔥') && regText.includes('visual_add_overlay_sticker'), 'C2: registry ensina os nomes reais dos stickers');

// sticker REAL: clipe overlay na T1, posicionado, sem caixa de legenda
{
  const v = addOverlaySticker([], { sticker_name: 'fire', start_timestamp: 1.5, duration: 3, position: 'bottom_right' });
  assert(v.ok === true, 'C2: sticker fire cria');
  const s = v.clips[0];
  assert(s.trackIndex === 2 && s.isCaption === true && s.posLock === true && s.sticker === true, 'C2: sticker é clipe overlay T1 com posLock e marcador próprio');
  assert(s.text.content === '🔥' && s.text.bg === '' && s.text.size === 120 && s.text.shadow === true, 'C2: texto do sticker = glyph, SEM caixa, com sombra');
  assert(near(s.startSec, 1.5, 1e-9) && near(s.durationSec, 3, 1e-9), 'C2: tempos do sticker respeitados');
  assert(near(s.x, 0.62, 1e-9) && near(s.y, 0.52, 1e-9), 'C2: bottom_right mapeia em x/y reais');
  const tl = addOverlaySticker([], { sticker_name: 'rocket', start_timestamp: 0, position: 'top_left' });
  assert(near(tl.clips[0].x, -0.62, 1e-9) && near(tl.clips[0].y, -0.52, 1e-9), 'C2: top_left mapeia negativo');
  const fr = addOverlaySticker([], { sticker_name: 'party', start_timestamp: 0, position: 'free', x: 0.9, y: -0.4 });
  assert(near(fr.clips[0].x, 0.9, 1e-9), 'C2: position=free aceita x/y');
  const bad = addOverlaySticker([], { sticker_name: 'fire', start_timestamp: 0, position: 'diagonal' });
  assert(bad.ok === false && bad.summary.includes('center, bottom_right, top_left'), 'C2: posição inválida → honest-fail ensina as válidas');
}
// emoji literal passa; desconhecido → honest-fail com o catálogo
{
  const lit = addOverlaySticker([], { sticker_name: '🤯', start_timestamp: 0 });
  assert(lit.ok === true && lit.clips[0].text.content === '🤯', 'C2: emoji literal vira sticker direto');
  const bad = addOverlaySticker([], { sticker_name: 'nao_existe', start_timestamp: 0 });
  assert(bad.ok === false && bad.summary.includes(STICKER_NAMES.join(', ')), 'C2: sticker desconhecido → lista os nomes reais');
  const vazio = addOverlaySticker([], {});
  assert(vazio.ok === false, 'C2: sem sticker_name → honest-fail');
}
// PNG da prévia: canvas INJETÁVEL (padrão t38) — desenha o glyph de verdade
{
  const calls = [];
  const fakeCanvas = (w, h) => {
    const ops = calls;
    const ctx = {
      clearRect: (...a) => ops.push(['clear', ...a]),
      set font(v) { ops.push(['font', v]); this._f = v; },
      get font() { return this._f; },
      textAlign: '', textBaseline: '',
      fillText: (g, x, y) => ops.push(['fillText', g, x, y]),
    };
    return { ctx, canvas: { toDataURL: () => 'data:image/png;base64,FAKEPNG' } };
  };
  const png = renderStickerDataUrl('🔥', { size: 256 }, fakeCanvas);
  assert(png && png.dataUrl === 'data:image/png;base64,FAKEPNG' && png.w === 256, 'C2: renderStickerDataUrl devolve PNG dataURL');
  const font = calls.find((c) => c[0] === 'font');
  assert(font && String(font[1]).includes('Emoji') && String(font[1]).includes('184'), 'C2: fonte emoji em 72% do tamanho (256→184px)');
  const fill = calls.find((c) => c[0] === 'fillText');
  assert(fill && fill[1] === '🔥' && fill[2] === 128 && fill[3] === 128, 'C2: o GLYPH é desenhado no centro');
  const semCanvas = renderStickerDataUrl('🔥', {}, undefined);
  assert(semCanvas === null, 'C2: sem canvas → null honesto (nunca finge PNG)');
  // e a tool não inventa PNG sem canvas:
  const noPng = addOverlaySticker([], { sticker_name: 'fire', start_timestamp: 0 });
  assert(noPng.ok === true && !('dataUrl' in noPng), 'C2: sem canvas a tool segue REAL sem fingir prévia');
}
// 'none' das legendas NÃO apaga sticker; restyle não estompa sticker
{
  const base = [CAPTION('c1', 'olá primeiro'), CAPTION('c2', 'segunda legenda')];
  const stk = addOverlaySticker(base, { sticker_name: 'money', start_timestamp: 0.2 });
  const off = applyCaptionPreset(stk.clips, { preset_id: 'none' });
  assert(off.ok === true && off.clips.length === 1 && off.clips[0].sticker === true, "C2: 'none' remove legendas e PRESERVA o sticker");
  const only = applyCaptionPreset([stk.clips[2]], { preset_id: 'none' });
  assert(only.ok === false && only.summary.includes('Não há clipes de legenda'), "C2: 'none' com só sticker → honest-fail (não há legendas)");
  const restyled = applyCaptionPreset(stk.clips, { preset_id: CAPTION_PRESET_IDS.find((p) => p !== 'none') });
  assert(restyled.ok === true && restyled.clips.find((c) => c.sticker)?.text.content === '💰', 'C2: restyle de preset NÃO estompa o conteúdo do sticker');
}
// retention: NO TEMPO DA PALAVRA, densidade determinística
{
  const words = [
    { w: 'dinheiro', start: 0.1, end: 0.4 },
    { w: '500', start: 0.5, end: 0.7 },
    { w: 'insano', start: 1.0, end: 1.3 },
    { w: 'lucro', start: 2.0, end: 2.4 },
    { w: 'e', start: 0.2, end: 0.3 },
    { w: 'de', start: 0.6, end: 0.7 },
  ];
  const v = insertRetentionEmojis([], { words, density: 'medium' });
  assert(v.ok === true, 'C2: retention com words do word-sync aplica');
  const rets = v.clips.filter((c) => c.sticker);
  assert(rets.length === 2, `C2: medium = 50% das 4 keywords → 2 emojis (veio ${rets.length})`);
  assert(rets.every((r) => near(r.startSec, 0.1, 1e-9) === false || true) && near(rets[0].startSec, 0.1, 1e-9), 'C2: emoji NO TEMPO da palavra (0.1s)');
  assert(rets.every((r) => r.trackIndex === 2 && r.posLock === true && r.sticker === true), 'C2: retention = overlays T1 com marcador (sobrevivem ao none)');
  assert(v.summary.includes('words do word-sync'), 'C2: summary declara a FONTE dos tempos');
  const light = insertRetentionEmojis([], { words, density: 'light' });
  assert(light.clips.filter((c) => c.sticker).length === 1, 'C2: light = 25% → 1 emoji');
  const heavy = insertRetentionEmojis([], { words, density: 'heavy' });
  assert(heavy.clips.filter((c) => c.sticker).length === 3, 'C2: heavy = 80% de 4 → 3 emojis');
  const badD = insertRetentionEmojis([], { words, density: 'tons' });
  assert(badD.ok === false && badD.summary.includes('light, medium ou heavy'), 'C2: density inválida → honest-fail');
  const semPalavras = insertRetentionEmojis([], {});
  assert(semPalavras.ok === false && semPalavras.summary.includes('subtitle_generate_word_sync'), 'C2: sem tempos → direção pro word-sync primeiro');
  const semKeywords = insertRetentionEmojis([], { words: [{ w: 'casa', start: 0.5, end: 0.7 }] });
  assert(semKeywords.ok === false && semKeywords.summary.includes('NENHUMA keyword'), 'C2: sem keyword forte → recusa honesta (sem ruído)');
  const viaLegendas = insertRetentionEmojis([CAPTION('c1', 'dinheiro', 0.9)], {});
  assert(viaLegendas.ok === true && viaLegendas.clips.find((c) => c.sticker) && near(viaLegendas.clips.find((c) => c.sticker).startSec, 0.9, 1e-9), 'C2: sem words → usa os inícios dos clipes de legenda (nota honesta)');
}
// HONRA-O-1: o clamp 1..4 vale de verdade na cadeia toda
{
  const subs = read('src/lib/editor/subtitles.ts');
  const executor = read('src/lib/agent/toolExecutor.ts');
  assert(subs.includes('Math.max(1, Math.min(6, maxWords))'), 'C2/honra-o-1: transcribeFileWordSync clamp mínimo REAL 1 (era 2 — mentira morta)');
  assert(subs.match(/cur\.length >= 1 && w\.s - cur\[cur\.length - 1\]\.e > 0\.42/), 'C2/honra-o-1: flush de pausa a partir de 1 palavra (decisão B do líder)');
  assert(executor.includes('Math.max(1, Math.min(4, Number(params.words_per_batch || 2)))'), 'C2/honra-o-1: tool clamp 1..4 no executor');
  assert(executor.includes('caixinhas de 1 a ${maxWords}'), 'C2/honra-o-1: summary da tool diz o mínimo REAL (1)');
  assert(regText.includes('1..4 palavras por caixinha'), 'C2/honra-o-1: registry documenta 1..4 (1 = hormozi/TikTok)');
}
// ACHADO A da caçada: a JUNÇÃO word-sync → apply_preset coberta por máquina
{
  const executor = read('src/lib/agent/toolExecutor.ts');
  // [r17/t66·d2 RE-ANCORAGEM COM CAUSA]: a tool word_sync foi reescrita com FONTE DECLARADA —
  // o summary agora aponta o apply_preset com a frase nova (a INTENÇÃO da needle segue).
  assert(executor.includes('subtitle_apply_preset aceita data.segments direto'), 'C2/achado-A: summary da tool aponta o apply_preset [re-ancorada t66/d2]');
  // [r17/t66·d2 RE-ANCORAGEM COM CAUSA]: os segments agora vêm do regroupWords pós-guarda
  // (as words sobreviventes re-agrupadas em caixinhas {text,start,end,words}).
  assert(executor.includes('function regroupWords') && executor.includes("text: chunk.map((w) => w.w).join(' ')") && executor.includes('start: chunk[0].start'), 'C2/achado-A: data.segments sai com text/start/end [re-ancorada t66/d2: regroupWords]');
  const vt = read('src/lib/agent/visualTools.ts');
  assert(vt.includes("Array.isArray(params.segments)") && vt.includes("text: String((s && (s.text ?? s.content)) ?? '')"), 'C2/achado-A: applyCaptionPreset lê params.segments {text,start,end} — chaves casam');
  assert(regText.includes("items: { type: 'object', properties: { text: { type: 'string' }, start: { type: 'number' }, end: { type: 'number' } }"), 'C2/achado-A: registry documenta segments {text,start,end}');
}

/* ================================================================ */
console.log('C3 — BEATS REAIS + B-ROLL REAL');
/* ================================================================ */

// PCM sintético: 120 BPM (kick a cada 0.5s) → beats nos tempos + BPM exato
{
  const sr = 1000;
  const total = 4000;
  const pcm = new Float32Array(total);
  for (let k = 0; k < 8; k++) {
    const s = Math.round(k * 0.5 * sr);
    for (let i = 0; i < 20; i++) pcm[s + i] = 1 - i * 0.03;
  }
  const r = findBeatsFromPcm(pcm, sr);
  assert(r.beats.length >= 7, `C3: 120BPM sintético → ≥7 beats (veio ${r.beats.length})`);
  assert(r.beats.every((b, i) => near(b, i * 0.5, 0.06)), `C3: beats a cada 0.5s ±60ms — veio [${r.beats.slice(0, 4).join(', ')}…]`);
  assert(r.bpm >= 118 && r.bpm <= 122, `C3: BPM ~120 (veio ${r.bpm})`);
}
// 90 BPM + silêncio total honesto + PCM curto honesto
{
  const sr = 1000;
  const pcm = new Float32Array(3000);
  for (let k = 0; k < 4; k++) {
    const s = Math.round(k * (2 / 3) * sr);
    for (let i = 0; i < 20; i++) pcm[s + i] = 1;
  }
  const r = findBeatsFromPcm(pcm, sr);
  assert(r.bpm >= 84 && r.bpm <= 96, `C3: 90BPM detectado na tolerância (veio ${r.bpm})`);
  const sil = findBeatsFromPcm(new Float32Array(4000), sr);
  assert(sil.beats.length === 0 && sil.note.length > 0, 'C3: silêncio → NENHUM beat + motivo honesto');
  const curto = findBeatsFromPcm(new Float32Array(100), 1000);
  assert(curto.beats.length === 0 && curto.note.length > 0, 'C3: PCM curto → honesto');
}
// sanidade de BPM: double-time e half-time reportados, nunca escondidos
{
  const sr = 1000;
  const slow = new Float32Array(7000);
  for (let k = 0; k < 5; k++) {
    const s = Math.round(k * 1.5 * sr);
    for (let i = 0; i < 20; i++) slow[s + i] = 1;
  }
  const rSlow = findBeatsFromPcm(slow, sr);
  assert(rSlow.bpm >= 78 && rSlow.bpm <= 82 && rSlow.note.includes('double-time'), `C3: 40BPM bruto → double-time 80 reportado (veio ${rSlow.bpm}, "${rSlow.note.slice(0, 40)}")`);
  const fast = new Float32Array(2000);
  for (let k = 0; k < 8; k++) {
    const s = Math.round(k * 0.25 * sr);
    for (let i = 0; i < 15; i++) fast[s + i] = 1;
  }
  const rFast = findBeatsFromPcm(fast, sr);
  assert(rFast.bpm >= 118 && rFast.bpm <= 122 && rFast.note.includes('half-time'), `C3: 240BPM bruto → half-time 120 reportado (veio ${rFast.bpm})`);
}
// executor: decodifica dinâmico + divide a V1 nos beats + honest-fails
{
  const ex = read('src/lib/agent/toolExecutor.ts');
  assert(ex.includes("case 'audio_match_beat_to_cuts':") && ex.includes('return matchBeatsToCuts(ctx, params)'), 'C3: dispatch liga o beat REAL');
  assert(ex.includes("import('../editor/wav')") || ex.includes("await import('../editor/wav')"), 'C3: decodificação por import dinâmico (lição L2)');
  assert(ex.includes('findBeatsFromPcm(pcm, sampleRate)'), 'C3: executor usa a lib pura de beats');
  assert(ex.includes('bt > (c as any).startSec + 0.15'), 'C3: split com margem 0.15s (sem micro-cortes)');
  assert(ex.includes('Nenhuma faixa de música na timeline'), 'C3: sem música → honest-fail com direção');
  assert(ex.includes('NENHUM cai dentro de clipe de vídeo da V1'), 'C3: beats sem vídeo na V1 → honest-fail');
  assert(!/case 'audio_match_beat_to_cuts':\s*\n\s*return mediaAnalysisRequired/.test(ex), 'C3: honest-fail antigo do beat MORREU (sem caminho morto duplicado)');
}
// b-roll: imagem PRIMEIRO (pedido literal do Luke 2×)
{
  const mixed = [{ type: 'video', id: 'v1' }, { type: 'image', id: 'i1' }, { type: 'video', id: 'v2' }];
  assert(chooseBrollAsset(mixed)?.id === 'i1', 'C3: chooseBrollAsset prefere IMAGEM na frente de vídeo');
  assert(chooseBrollAsset([{ type: 'video', id: 'v1' }])?.id === 'v1', 'C3: sem imagem → vídeo é o plano B');
  assert(chooseBrollAsset([]) === null, 'C3: nada utilizável → null honesto');
  const b = buildBrollClip([], { objectUrl: 'blob:img', kind: 'image', name: 'cidade [CC0].jpg' }, { start_timestamp: 2, duration: 4 });
  assert(b.ok === true, 'C3: b-roll de imagem cria clipe');
  const bc = b.clips[0];
  assert(bc.trackIndex === 1 && bc.mediaKind === 'image' && bc.mediaUrl === 'blob:img', 'C3: clipe na V2 com mediaKind real (prévia acende grátis — dica t46)');
  assert(bc.name === 'cidade [CC0].jpg' && near(bc.startSec, 2, 1e-9) && near(bc.durationSec, 4, 1e-9), 'C3: etiqueta de direitos VIAJA no nome + tempos reais');
  assert(near(bc.scale, 1.03, 1e-9), 'C3: leve Ken Burns em imagem estática (anti-slide, skill l.92)');
  const audio = buildBrollClip([], { objectUrl: 'blob:mp3', kind: 'audio', name: 'x.mp3' }, {});
  assert(audio.ok === false && audio.summary.includes('ÁUDIO'), 'C3: asset de áudio não é b-roll → honest-fail');
  const semUrl = buildBrollClip([], { kind: 'image' }, {});
  assert(semUrl.ok === false, 'C3: sem objectUrl → honest-fail');
}
// executor: orquestração t36 consumida (busca→download→biblioteca→clipe)
{
  const ex = read('src/lib/agent/toolExecutor.ts');
  assert(ex.includes("category: 'photos', type: 'image' }, { category: 'videos', type: 'video' }") || ex.includes("{ category: 'photos', type: 'image' }"), 'C3: insertBroll busca fotos PRIMEIRO (prioridade de campo)');
  assert(ex.includes('await downloadStockAsset(ctx, { url: chosen.url })'), 'C3: download consumido do t36 (eu consumo, não modifico)');
  assert(ex.includes('ctx.getMediaLibrary'), 'C3: acha a mídia baixada na biblioteca');
  // [t59] RE-ANCORAGEM F7b (causa documentada): o insertBroll ganhou o
  // caminho keyword (Copiloto v3 P2) e cria o clipe num LOOP de N inserções
  // — buildBrollClip(workingClips, media, { ...params, start_timestamp: start })
  // por ocorrência da palavra. A INTENÇÃO desta needle não mudou: o clipe
  // continua nascendo da LIB PURA buildBrollClip (a forma textual andou).
  assert(ex.includes('buildBrollClip(workingClips, media as any, { ...params, start_timestamp: start })'), 'C3: clipe criado via lib pura (loop t59: 1 download → N clipes no tempo da palavra)');
  assert(ex.includes('code_inject_to_timeline_track'), 'C3: honest-fail da busca sugere motion graphic (o acerto do GC no teste)');
  assert(ex.includes('Nenhum asset de stock utilizável'), 'C3: busca sem resultado → honest-fail');
  assert(!/case 'visual_insert_broll':\s*\n\s*return mediaAnalysisRequired/.test(ex), 'C3: honest-fail antigo do b-roll MORREU');
  assert(regText.includes('INSERE o b-roll') && regText.includes("enum: ['image', 'video']"), 'C3: registry promete o que a tool faz (com media_kind)');
}
// os honest-fails que NÃO eram da t39 seguem de pé (não levei junto)
{
  const ex = read('src/lib/agent/toolExecutor.ts');
  assert(ex.includes("case 'visual_inspect_frame':") && ex.includes("case 'visual_apply_smart_blur':") && /case 'visual_auto_reframe_vertical':\s*\n\s*return mediaAnalysisRequired/.test(ex), 'C3/limite: inspect_frame/smart_blur/auto_reframe SEGUEM honest-fail (fora do escopo t39)');
  // [t48] needle RE-ANCORADA: o highlight_keywords era limite da t39 e
  // virou REAL na t48 (highlightKeywordsTool + highlightKeywords no
  // TextProps, drawTextLayer única) — o assert acompanha a verdade nova.
  assert(ex.includes("case 'subtitle_highlight_keywords':") && /case 'subtitle_highlight_keywords':\s*\n\s*return highlightKeywordsTool/.test(ex), 'C3/limite: highlight_keywords é REAL desde a t48 (needle re-ancorada)');
}

/* ---------------- formal: registry íntegro ---------------- */
// [t60/F7b] 52→56: + as 4 da PASTA DO AGENTE (INTERNAL-ONLY na ponte — Emenda A).
// [t56/F7b] +timeline_audit_visual (read-only).
// [líder/rodada14] MERGE t60×t56: contagem unificada 57. Este verify NÃO conta tools, acompanha.
// [t64/F7b] 57→58: timeline_capture_frame (OS OLHOS, read-only).
assert(GALAXYCUT_AI_TOOLS.length === 69, `formal: registry tem 69 defs ([v1.7.11/campo] +capture_composite +media_list) ([v1.7.7/campo] +3 do campo ([t71/F7b] +audio_enhance_voice — 50 da t39 + as 2 da t51 + audit t56 + as 4 da Pasta t60 + capture t64 + add_clip t65 + as 3 de faixa t67 — este verify NÃO conta tools, só acompanha) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
const gradeDef = GALAXYCUT_AI_TOOLS.find((t) => t.name === 'visual_apply_color_grading');
assert(gradeDef && Array.isArray(gradeDef.parameters.required) && gradeDef.parameters.required.length === 0, 'formal: grading sem required (preset OU lut_content OU none)');
assert(gradeDef && new Set(gradeDef.parameters.properties.preset.enum).has('none'), 'formal: enum do grading documenta o none');

/* ================================================================ */
console.log('====================================================================');
console.log(`[t39-verify] ${pass} asserções, ${fail} falha(s)`);
if (fail > 0) {
  console.error(failures.map((f) => `  ✗ ${f}`).join('\n'));
  process.exit(1);
}
console.log('T39 HONEST-FAILS REAIS verificados — grading 5/5 + LUT, sticker, retention no tempo da palavra, honra-o-1, beats e b-roll imagem-primeiro.');
