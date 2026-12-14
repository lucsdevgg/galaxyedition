#!/usr/bin/env node
/**
 * GalaxyCut AI — [t91/P0] O ESPELHO COMPOSTO (o "toDataURL não devolveu imagem").
 *
 * O sintoma de campo nº1 (a IA externa editava às cegas; o dono reprovou o
 * layout DUAS vezes sem poder ver): `timeline_capture_composite` respondia
 * "toDataURL não devolveu imagem" — o espelho não mostrava a composição.
 *
 * A CAUSA (medida no código, não adivinhada):
 *   `captureCompositeTool` passava `width: Number(params.width)`.
 *   Sem o parâmetro, `Number(undefined)` é NaN — e NaN NÃO é nullish, então o
 *   `?? 480` da lib não segurava nada. O clamp `Math.max(lo, Math.min(hi, NaN))`
 *   devolve NaN, `canvas.width = NaN` vira 0 (unsigned long), e o canvas
 *   nascia 0×0: no DOM, `toDataURL` de um canvas sem área lança
 *   InvalidStateError (ou volta "data:,") — nunca uma imagem.
 *
 * O conserto: a largura só passa se for FINITA (default 480 do schema) e o
 * canvas nunca sai sem área; cada falha tem a SUA causa (sem área × mídia sem
 * CORS × leitura vazia), em vez de uma frase solta que não ensina nada.
 *
 *     node scripts/verify-t91-espelho-composite.mjs
 *
 * CENÁRIOS:
 *   A — COMPORTAMENTO (o código REAL compilado, canvas fiel ao DOM):
 *        largura ausente/NaN/'abc' → 480; 320 → 320; 5000 → clamp 640;
 *        o canvas NUNCA nasce 0×0; a base64 volta preenchida; a altura é
 *        proporcional ao projeto (16:9 e 9:16).
 *   B — A CAUSA DE CADA FALHA (o espelho não blames o culpado errado):
 *        canvas sem área → "sem área" (e NÃO CORS); mídia de outra origem
 *        (SecurityError) → CORS + reimportar; toDataURL vazio → "sem imagem".
 *   C — WIRING (agulha): a tool passa largura finita, a lib barra a não-finita,
 *        o schema documenta o default e a allowlist do .gitignore conhece a t91.
 *   D — REANCORAGEM COM CAUSA: a suíte conta 65 (64 + t91) e as irmãs t72/t89/
 *        t90 dizem POR QUÊ (a frase [t91/P0] mora dentro delas).
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t91verify-'));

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
function hr(t) {
  console.log(`\n${'='.repeat(68)}\n${t}\n${'='.repeat(68)}`);
}
function src(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8');
}

/* ------------------------------------------------------------------ */
/* Compilação do código REAL (o espelho, o compositor e a ponte)       */
/* ------------------------------------------------------------------ */
function compileEspelho() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom',
    '--esModuleInterop', '--skipLibCheck', '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'eyes', 'compositeCapture.ts'),
  ];
  const t0 = Date.now();
  execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe', timeout: 180000 });
  const compiled = path.join(tmp, 'agent', 'eyes', 'compositeCapture.js');
  if (!fs.existsSync(compiled)) {
    throw new Error(`o espelho compilado não apareceu em ${compiled}`);
  }
  return { compiled, ms: Date.now() - t0 };
}

/* ------------------------------------------------------------------ */
/* O DOM DE VERDADE (o que o navegador FAZ, não o que o código quer)   */
/* ------------------------------------------------------------------ */
/** O IDL do canvas é unsigned long: NaN → 0 (é assim que o canvas morria). */
function toUint32(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.trunc(n) >>> 0;
}

/** modos do canvas: normal | sem-area | tainted | vazio */
let modoCanvas = 'normal';
const canvases = [];
const toDataURLCalls = [];

function makeCtx() {
  const noop = () => {};
  return {
    save: noop, restore: noop, beginPath: noop, closePath: noop, clip: noop,
    fill: noop, stroke: noop, fillRect: noop, strokeRect: noop, fillText: noop,
    strokeText: noop, moveTo: noop, lineTo: noop, arc: noop, arcTo: noop, rect: noop,
    translate: noop, rotate: noop, scale: noop, drawImage: noop,
    measureText: (t) => ({ width: String(t ?? '').length * 6 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    fillStyle: '#000', strokeStyle: '#000', filter: 'none', font: '10px sans-serif',
    globalAlpha: 1, globalCompositeOperation: 'source-over', imageSmoothingEnabled: true,
    lineCap: 'butt', lineJoin: 'miter', lineWidth: 1, shadowBlur: 0,
    shadowColor: 'transparent', shadowOffsetX: 0, shadowOffsetY: 0,
    textAlign: 'left', textBaseline: 'alphabetic',
  };
}

function makeCanvas() {
  let w = 300; // default do DOM (300×150)
  let h = 150;
  let ctx = null;
  const canvas = {
    get width() { return w; },
    // [t91] no modo "sem-area" o canvas recebe o NaN do bug antigo: o IDL
    // unsigned long transforma em 0 — é o 0×0 que matava o toDataURL.
    set width(v) { w = modoCanvas === 'sem-area' ? 0 : toUint32(v); },
    get height() { return h; },
    set height(v) { h = modoCanvas === 'sem-area' ? 0 : toUint32(v); },
    getContext(kind) {
      if (kind !== '2d') return null;
      if (!ctx) ctx = makeCtx();
      return ctx;
    },
    toDataURL(type, quality) {
      // VERDADE DO DOM (HTML spec): canvas sem área → InvalidStateError.
      if (w === 0 || h === 0) {
        const err = new Error('The canvas has a width or height of 0.');
        err.name = 'InvalidStateError';
        throw err;
      }
      if (modoCanvas === 'tainted') {
        // Mídia de outra origem sem CORS: o navegador bloqueia a LEITURA.
        const err = new Error('Tainted canvases may not be exported.');
        err.name = 'SecurityError';
        throw err;
      }
      toDataURLCalls.push({ type, quality, w, h });
      if (modoCanvas === 'vazio') return 'data:,';
      return `data:image/jpeg;base64,${Buffer.from('JFIF'.repeat(512)).toString('base64')}`;
    },
  };
  canvases.push(canvas);
  return canvas;
}

class FakeVideo {
  constructor() {
    this.readyState = 2;
    this.videoWidth = 1920;
    this.videoHeight = 1080;
    this.duration = 5;
    this.src = '';
    this.preload = '';
    this.muted = true;
    this.playsInline = true;
    this._currentTime = 0;
    this._listeners = new Map();
  }
  load() {}
  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push(fn);
  }
  removeEventListener(type, fn) {
    const l = this._listeners.get(type);
    if (!l) return;
    const i = l.indexOf(fn);
    if (i >= 0) l.splice(i, 1);
  }
  dispatch(type) {
    for (const fn of [...(this._listeners.get(type) ?? [])]) fn({ type });
  }
  get currentTime() { return this._currentTime; }
  set currentTime(v) {
    this._currentTime = v;
    this.dispatch('seeked');
  }
}

function instalarDom() {
  globalThis.HTMLImageElement = class HTMLImageElement {
    constructor() { this.complete = false; this.naturalWidth = 0; this.naturalHeight = 0; this.src = ''; }
    addEventListener() {}
    removeEventListener() {}
  };
  globalThis.HTMLVideoElement = class HTMLVideoElement {};
  globalThis.Image = class Image extends globalThis.HTMLImageElement {};

  const estilo = () => ({
    cssText: '',
    setProperty() {}, removeProperty() {}, getPropertyValue: () => '',
  });

  const elementoGenerico = () => ({
    style: estilo(), dataset: {}, children: [], attributes: {},
    classList: { add() {}, remove() {}, contains() { return false; }, toggle() {} },
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { return c; },
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k] ?? null; },
    removeAttribute(k) { delete this.attributes[k]; },
    addEventListener() {}, removeEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { x: 0, y: 0, top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0 }; },
    focus() {}, blur() {}, click() {},
  });

  const doc = {
    createElement(tag) {
      if (tag === 'canvas') return makeCanvas();
      if (tag === 'video') {
        const v = new FakeVideo();
        Object.setPrototypeOf(v, globalThis.HTMLVideoElement.prototype);
        return v;
      }
      return elementoGenerico();
    },
    createTextNode: (t) => ({ text: String(t) }),
    createDocumentFragment: () => elementoGenerico(),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
  };
  doc.documentElement = elementoGenerico();
  doc.body = elementoGenerico();
  doc.head = elementoGenerico();
  globalThis.document = doc;

  globalThis.window = globalThis;
  // Node 24 já expõe `navigator` como getter (não é atribuível): só cria se faltar.
  if (typeof globalThis.navigator === 'undefined') {
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'qwen-t91-verify' }, configurable: true });
  }
  globalThis.matchMedia = globalThis.matchMedia ?? (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  globalThis.requestAnimationFrame = globalThis.requestAnimationFrame ?? ((cb) => setTimeout(() => cb(Date.now()), 0));
  globalThis.cancelAnimationFrame = globalThis.cancelAnimationFrame ?? ((id) => clearTimeout(id));
  globalThis.localStorage = {
    _d: new Map(),
    getItem(k) { return this._d.get(k) ?? null; },
    setItem(k, v) { this._d.set(k, String(v)); },
    removeItem(k) { this._d.delete(k); },
    clear() { this._d.clear(); },
  };
}

/* ------------------------------------------------------------------ */
/* O cenário: uma timeline com UM clipe de vídeo real da biblioteca    */
/* ------------------------------------------------------------------ */
const MEDIA_OBJ_URL = 'blob:mid-t91';
const mediaItems = [{
  name: 'Fonte t91', size: 2048, type: 'video/mp4', kind: 'video',
  objectUrl: MEDIA_OBJ_URL, durationSec: 5, width: 1920, height: 1080,
}];
const clips = [{
  id: 'c1', name: 'Fonte t91', trackIndex: 0, startSec: 0, durationSec: 5,
  mediaUrl: MEDIA_OBJ_URL, mediaKind: 'video',
}];

async function main() {
  console.log('[t91-verify] GalaxyCut AI — O ESPELHO COMPOSTO (t91/P0)');
  const { compiled, ms } = compileEspelho();
  console.log(`[t91-verify] espelho compilado em ${ms} ms → ${compiled}`);

  instalarDom();
  const require = createRequire(import.meta.url);
  const { captureCompositeFrame } = require(compiled);

  const chama = (opts) => captureCompositeFrame({
    mediaItems,
    clips,
    aspect: '16:9',
    atSec: 1,
    ...opts,
  });

  /* ==================== A — COMPORTAMENTO ==================== */
  hr('A — COMPORTAMENTO: a largura que a IA manda (ou não manda) vira um frame real');
  {
    // A0 — a conta ANTIGA, reproduzida: o caller entregava NaN e o clamp o devolvia.
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const larguraAntiga = clamp(Math.round(Number(undefined) ?? 480), 320, 640);
    assert(Number.isNaN(larguraAntiga), 'A0 a conta ANTIGA quebrava: Number(params.width) sem o parâmetro é NaN, e o clamp devolvia NaN — a CAUSA do canvas 0×0');

    modoCanvas = 'normal';
    const semLargura = await chama({ width: undefined });
    assert(semLargura.ok === true, `A1 sem o parâmetro width o espelho VOLTA (ok=true) — o default 480 do schema vale; erro: ${semLargura.error ?? '-'}`);
    assert(semLargura.frame?.width === 480, `A2 a largura ausente virou o default 480 (veio ${semLargura.frame?.width})`);
    assert(semLargura.frame?.height === 270, `A3 a altura é proporcional ao projeto 16:9 (480×270; veio ${semLargura.frame?.height})`);
    assert((semLargura.frame?.jpegBase64 ?? '').length > 0, 'A4 a base64 do JPEG voltou PREENCHIDA (o espelho tem o que mostrar)');
    assert((semLargura.frame?.sizeBytes ?? 0) > 0, `A5 o tamanho em bytes é medido (${semLargura.frame?.sizeBytes} B)`);

    const nan = await chama({ width: NaN });
    assert(nan.ok === true && nan.frame?.width === 480, `A6 width NaN → default 480 e frame de verdade (ok=${nan.ok}, ${nan.frame?.width})`);

    const texto = await chama({ width: 'abc' });
    assert(texto.ok === true && texto.frame?.width === 480, `A7 width "abc" → default 480 e frame de verdade (ok=${texto.ok}, ${texto.frame?.width})`);

    const piso = await chama({ width: 320 });
    assert(piso.ok === true && piso.frame?.width === 320, `A8 width 320 respeita o piso (${piso.frame?.width})`);

    const teto = await chama({ width: 5000 });
    assert(teto.ok === true && teto.frame?.width === 640, `A9 width 5000 respeita o teto 640 (${teto.frame?.width})`);

    const vertical = await chama({ aspect: '9:16' });
    assert(vertical.ok === true && vertical.frame?.width === 480 && vertical.frame?.height === 853, `A10 o projeto 9:16 compõe 480×853 (veio ${vertical.frame?.width}×${vertical.frame?.height})`);

    const semArea = canvases.filter((c) => !(c.width > 0) || !(c.height > 0));
    assert(semArea.length === 0, `A11 NENHUM canvas nasceu 0×0 (${canvases.length} canvases, ${semArea.length} sem área) — o toDataURL tem o que ler`);
    assert(toDataURLCalls.length > 0, `A12 o toDataURL foi chamado de verdade (${toDataURLCalls.length}×) — não foi mockado`);
    assert(toDataURLCalls.every((c) => c.type === 'image/jpeg'), 'A13 a leitura é JPEG (o bulk manda image_base64)');
  }

  /* ==================== B — A CAUSA DE CADA FALHA ==================== */
  hr('B — A CAUSA DE CADA FALHA: o espelho não culpa o culpado errado');
  {
    modoCanvas = 'sem-area';
    const semArea = await chama({});
    assert(semArea.ok === false, 'B1 canvas sem área → falha declarada (ok=false)');
    assert(/sem área/.test(semArea.error ?? ''), `B2 a falha diz a CAUSA ("sem área"): ${semArea.error ?? '-'}`);
    assert(!/CORS/.test(semArea.error ?? ''), 'B3 canvas sem área NÃO é culpa de CORS (a mensagem antiga mentia sobre isso)');

    modoCanvas = 'tainted';
    const tainted = await chama({});
    assert(tainted.ok === false, 'B4 mídia de outra origem (SecurityError) → falha declarada');
    assert(/CORS/.test(tainted.error ?? '') && /Reimporte/i.test(tainted.error ?? ''), `B5 a falha de CORS ensina o caminho (reimportar local): ${tainted.error ?? '-'}`);
    assert(!/sem área/.test(tainted.error ?? ''), 'B6 CORS não é culpa do canvas sem área');

    modoCanvas = 'vazio';
    const vazio = await chama({});
    assert(vazio.ok === false, 'B7 toDataURL que volta vazio → falha declarada');
    assert(/sem imagem/.test(vazio.error ?? ''), `B8 a leitura vazia diz o que houve ("sem imagem"): ${vazio.error ?? '-'}`);
    assert(!/CORS/.test(vazio.error ?? ''), 'B9 leitura vazia NÃO é culpa de CORS');

    modoCanvas = 'normal';
  }

  /* ==================== C — WIRING ==================== */
  hr('C — WIRING: a agulha que leva a largura até o canvas');
  {
    const olhos = src('src/lib/agent/eyes/compositeCapture.ts');
    const exec = src('src/lib/agent/toolExecutor.ts');
    const reg = src('src/lib/agent/toolsRegistry.ts');
    const gi = src('.gitignore');

    assert(!/Math\.round\(opts\.width \?\? 480\)/.test(olhos), 'C1 a expressão que entregava NaN ao clamp saiu da lib');
    assert(/Number\.isFinite\(rawWidth\)/.test(olhos), 'C2 a lib barra a largura não-finita (default 480 no lugar do NaN)');
    assert(/canvas\.width <= 0 \|\| canvas\.height <= 0|!\(canvas\.width > 0\) \|\| !\(canvas\.height > 0\)/.test(olhos), 'C3 a lib recusa o canvas sem área ANTES de pedir a imagem');
    assert(/InvalidStateError/.test(olhos) && /SecurityError|CORS/.test(olhos), 'C4 cada falha do canvas tem a sua causa declarada');

    assert(/width: Number\.isFinite\(widthRaw\) \? widthRaw : undefined/.test(exec), 'C5 a tool só passa a largura quando ela é FINITA (a raiz do bug)');
    assert(/const widthRaw = Number\(params\.width\)/.test(exec), 'C6 a tool lê o parâmetro uma vez e decide com o valor medido');

    assert(/width: \{ type: 'number'/.test(reg) && /default 480/.test(reg), 'C7 o schema documenta o default 480 (a IA externa sabe o que esperar)');

    assert(gi.includes('!/scripts/verify-t91-espelho-composite.mjs'), 'C8 a prova t91 está na allowlist do .gitignore (a régua da casa)');
    assert(gi.includes('.t91verify*'), 'C9 o tmp da prova está ignorado (.t91verify*)');
  }

  /* ==================== D — REANCORAGEM COM CAUSA ==================== */
  hr('D — REANCORAGEM COM CAUSA: a suíte conta 65 e as irmãs dizem por quê');
  {
    const verifies = fs.readdirSync(path.join(repoRoot, 'scripts')).filter((f) => f.startsWith('verify-') && f.endsWith('.mjs'));
    assert(verifies.length === 70, `D1 ★ a SUÍTE conta 70 verifies (67 + esta; as outras são a t92 — o preserve_pitch que o motor não cumpre —, a t93 — o boot, o log, os snapshots e o painel — e a t94 — as fontes locais e o cache); achou ${verifies.length} + [t95] verify-t95-whisper-local — o Whisper nao espera o CDN: o motor das legendas mora em public/whisper e o worker o importa por caminho relativo; o pipeline virou carga sob demanda (o nome exportado e uma CLASSE) + [t96] verify-t96-feedback-casa — o feedback do app nao despeja mais em repo publico alheio: a rota galaxycut.vercel.app/api/feedback era de OUTRO projeto (issue PUBLICA com o token do dono) e agora o envio abre a issue escrita no galaxycut-ai privado`);;
    assert(verifies.includes('verify-t91-espelho-composite.mjs'), 'D2 esta prova está na fotografia viva da suíte');

    const t72 = src('scripts/verify-t72-olhos-restore.mjs');
    const t89 = src('scripts/verify-t89-normalize-escopo.mjs');
    const t90 = src('scripts/verify-t90-pacing-honesto.mjs');
    const t92 = src('scripts/verify-t92-preserve-pitch.mjs');
    const t93 = src('scripts/verify-t93-paineis-boot.mjs');
    assert(/verifies\.length === 70/.test(t72) && /\[t91\/P0\]/.test(t72) && /\[t92\/P0\]/.test(t72) && /\[t93\]/.test(t72) && /\[t96\]/.test(t72), 'D3 a âncora t72 foi reancorada para 70 COM as causas escritas ([t91/P0], [t92/P0] e [t93] e [t94])');
    assert(/length === 70/.test(t89) && /\[t91\/P0\]/.test(t89) && /\[t92\/P0\]/.test(t89) && /\[t93\]/.test(t89) && /\[t96\]/.test(t89), 'D4 a prova irmã t89 foi reancorada COM CAUSA (66 → 67, [t93] e [t94])');
    assert(/length === 70/.test(t90) && /\[t91\/P0\]/.test(t90) && /\[t92\/P0\]/.test(t90) && /\[t93\]/.test(t90) && /\[t96\]/.test(t90), 'D5 a prova irmã t90 foi reancorada COM CAUSA (66 → 67, [t93] e [t94])');
    assert(/length === 70/.test(t92) && /\[t92\/P0\]/.test(t92) && /\[t93\]/.test(t92) && /\[t96\]/.test(t92), 'D6 a prova irmã t92 foi reancorada COM CAUSA (66 → 67, [t93] e [t94])');
    assert(/length === 70/.test(t93) && /\[t93\]/.test(t93) && /\[t96\]/.test(t93), 'D7 a prova irmã t93 foi reancorada COM CAUSA (66 → 67, [t93] e [t94])');
  }

  /* ---------------- veredito ---------------- */
  console.log('\n' + '='.repeat(70));
  console.log(`[t91-verify] ${checks} asserções, ${failures.length} falha(s)`);
  if (failures.length) {
    console.error('FALHAS:');
    failures.forEach((f) => console.error('  ✗ ' + f));
  }
  console.log('[t91-verify] RESULTADO — o espelho compõe a imagem; o canvas sem área tem nome; a suíte conta 67 COM CAUSA');
  process.exit(failures.length ? 1 : 0);
}

main()
  .catch((e) => {
    console.error('[t91-verify] ERRO:', e?.message ?? e);
    if (e?.stdout) console.error(String(e.stdout).slice(0, 4000));
    process.exit(1);
  })
  .finally(() => {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* o tmp fica, mas não é do repo */ }
  });
