#!/usr/bin/env node
/**
 * GalaxyCut AI — [t95] O WHISPER NÃO ESPERA O CDN: o runtime do transformers.js mora no app.
 *
 * O que o campo mediu (main.log, 27/11): cada trabalho de transcrição imprimia o
 * aviso "Unable to determine content-length from response headers
 * (cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.3)" — o worker do Whisper
 * ainda importava a biblioteca de um CDN externo. A t94 tirou as FONTES do caminho
 * do render; o MOTOR das legendas continuava fora: sem jsdelivr (offline, bloqueio
 * de rede, CDN fora do ar) a legenda automática não abria.
 *
 * Este passo apara os módulos já-bundelados do esm.sh (mesma versão 3.3.3, a do
 * CDN que o app carregava) e os copia para `public/whisper/`:
 *
 *   transformers.min.mjs      — o módulo servido por esm.sh (com as deps "bindadas");
 *   onnxruntime-web.min.mjs   — build "deno" do onnxruntime-web (a versão que o transformers declara);
 *   jinja.min.mjs             — o template de prompt do transformers;
 *   ort-wasm-simd-threaded.jsep.wasm (+ .mjs loader) — do node_modules, mesma versão.
 *
 * O worker (src/lib/editor/subtitles.ts) importa `/whisper/transformers.min.mjs` — um
 * caminho RELATIVO ao app, então funciona no servidor local e no site estático — e
 * configura o transformers ANTES do primeiro uso. Este passo anota, módulo por módulo,
 * qualquer URL externa que ainda sobrar; a prova confere o resto.
 *
 * SAÍDA VERIFICÁVEL: cada arquivo é achatado de `export * from "/<caminho>/<nome>.mjs"`
 * (o re-export do esm.sh) e registrado em LOCK.json com bytes + sha256. A prova
 * (verify-t95) reconfere o disco contra o LOCK — o artefato é a prova, não o script.
 *
 * Rede só na 1ª vez: os upstreams baixados ficam em `.whisper-upstreams/` (fora do
 * git). Depois disso, o build roda OFFLINE — o requisito do app local.
 *
 *     node scripts/build-whisper-runtime.mjs            # gera public/whisper/
 *     node scripts/build-whisper-runtime.mjs --check    # baixa (se preciso) e mede, sem escrever
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'public', 'whisper');
const upstreamsDir = path.join(root, '.whisper-upstreams');

function fail(msg) {
  console.error(`\n[whisper-runtime] FALHA: ${msg}\n`);
  process.exit(1);
}
const log = (msg) => console.log(`[whisper-runtime] ${msg}`);
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/* ---------------- 1. versões (fonte única: o próprio transformers instalado) ---------------- */
const tfPkgPath = path.join(root, 'node_modules', '@huggingface', 'transformers', 'package.json');
if (!fs.existsSync(tfPkgPath)) fail('@huggingface/transformers não está em node_modules — rode "npm ci" antes.');
const tfPkg = JSON.parse(fs.readFileSync(tfPkgPath, 'utf8'));
if (tfPkg.version !== '3.3.3') {
  fail(
    `a versão instalada do transformers é ${tfPkg.version}, mas o worker promete 3.3.3 ` +
      `(src/lib/editor/subtitles.ts). Mudança intencional = mudar os DOIS lados e re-apar e este bundle.`
  );
}
const ORT_VERSION = tfPkg.dependencies['onnxruntime-web'];
// jinja: o transformers pede "^0.3.3" (um RANGE). A versão que vale é a que o npm resolveu em node_modules.
const JINJA_VERSION = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', '@huggingface', 'jinja', 'package.json'), 'utf8')).version;
if (!tfPkg.dependencies['@huggingface/jinja'].includes(JINJA_VERSION) && !JINJA_VERSION.startsWith('0.3')) {
  fail(`jinja instalado é ${JINJA_VERSION}, fora do que o transformers declara (${tfPkg.dependencies['@huggingface/jinja']}).`);
}
const ORT_PKG = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'onnxruntime-web', 'package.json'), 'utf8')).version;
if (ORT_PKG !== ORT_VERSION) {
  fail(`onnxruntime-web instalado é ${ORT_PKG} mas o transformers declara ${ORT_VERSION} — o WASM local tem que ser o do transformers.`);
}

/* O re-export do esm.sh → o arquivo real por trás dele. */
const UPSTREAMS = [
  {
    file: 'transformers.min.mjs',
    url: `https://esm.sh/@huggingface/transformers@${tfPkg.version}?target=es2022&bundle-deps`,
    re: /\/@huggingface\/transformers@[^/]+\/es2022\/transformers\.bundle\.mjs$/,
  },
  {
    file: 'onnxruntime-web.min.mjs',
    url: `https://esm.sh/onnxruntime-web@${ORT_VERSION}?target=es2022&target=deno`,
    re: /\/onnxruntime-web@[^/]+\/deno\/onnxruntime-web\.mjs$/,
  },
  {
    file: 'jinja.min.mjs',
    url: `https://esm.sh/@huggingface/jinja@${JINJA_VERSION}?target=es2022`,
    re: /\/@huggingface\/jinja@[^/]+\/es2022\/jinja\.mjs$/,
  },
];
const WASM_FROM = path.join(root, 'node_modules', 'onnxruntime-web', 'dist');
const WASM_FILES = [
  { from: 'ort-wasm-simd-threaded.jsep.wasm', to: 'ort-wasm-simd-threaded.jsep.wasm', minBytes: 10 * 1024 * 1024 },
  { from: 'ort-wasm-simd-threaded.jsep.mjs', to: 'ort-wasm-simd-threaded.jsep.mjs', minBytes: 20 * 1024 },
];

/* ---------------- 2. download + desembrulho do re-export ---------------- */
async function baixar(url) {
  const res = await fetch(url);
  if (!res.ok) fail(`download falhou (${res.status}) — ${url}`);
  return res.text();
}

async function resolver(u) {
  const cartaoArq = path.join(upstreamsDir, u.file);
  const corpoArq = path.join(upstreamsDir, u.file.replace(/\.mjs$/, '.bundle.mjs'));
  const ler = (p, min) => (fs.existsSync(p) && fs.statSync(p).size > min ? fs.readFileSync(p, 'utf8') : '');
  const baixarPara = async (url, alvo, { cartao = false } = {}) => {
    log(`baixando ${url}`);
    const c = await baixar(url);
    if (!cartao && !/export\s*\{/.test(c)) fail(`o corpo de ${url} não parece um módulo ESM`);
    if (cartao && !/export\b/.test(c)) fail(`${url} não exporta nada`);
    fs.mkdirSync(path.dirname(alvo), { recursive: true });
    fs.writeFileSync(alvo, c);
    return c;
  };
  // O esm.sh devolve um "cartão" com `export * from "/<pkg>/<build>/<arq>.mjs"`.
  let cartao = ler(cartaoArq, 0);
  if (!cartao) cartao = await baixarPara(u.url, cartaoArq, { cartao: true });
  if (/export\s*\{/.test(cartao) && !/^\/\* esm\.sh/.test(cartao.trim())) return cartao; // já é o corpo real
  const reexport = /export\s*\*\s*from\s*"([^"]+)"/.exec(cartao)?.[1];
  if (!reexport) fail(`${u.file}: o esm.sh não devolveu nem corpo nem re-export (${cartao.slice(0, 120)})`);
  if (!u.re.test(reexport)) fail(`${u.file}: o esm.sh aponta para ${reexport}, fora do padrão esperado (${u.re})`);
  const min = u.file.startsWith('transformers') ? 100_000 : u.file.startsWith('onnx') ? 50_000 : 5_000;
  const cache = ler(corpoArq, min);
  if (cache) return cache;
  return baixarPara(new URL(reexport, 'https://esm.sh').href, corpoArq); // sobrescreve truncado/ausente
}

/* ---------------- 3. leitura: o que este módulo ainda puxa de fora ---------------- */
function externas(code) {
  const urls = new Set();
  // Specifiers entre aspas que começam em "/" ou "http" e NÃO são comentários/banner.
  const pareceModulo = (v) => !v.includes(' ') && !v.startsWith('/home/') && !v.startsWith('//') && (/^https?:\/\//.test(v) || /\.m?js$/.test(v) || /^\/@|^\/node_modules\//.test(v));
  for (const m of code.matchAll(/(['"])(\/[^'"\n]+|https?:\/\/[^'"\n]+)\1/g)) {
    if (pareceModulo(m[2])) urls.add(m[2]);
  }
  const jDsURLs = new Set();
  for (const m of code.matchAll(/https:\/\/cdn\.jsdelivr\.net[^`'"\s)]*/g)) jDsURLs.add(m[0]);
  return { rel: [...urls], cdn: [...jDsURLs] };
}

/* ---------------- 4. escrita ---------------- */
function escrever(arquivos) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const lock = { transformers: tfPkg.version, onnxruntimeWeb: ORT_VERSION, jinja: JINJA_VERSION, files: {} };
  for (const [nome, buf, origem] of arquivos) {
    const alvo = path.join(dest, nome);
    if (!path.resolve(alvo).startsWith(path.resolve(dest) + path.sep)) fail(`destino fora de public/whisper: ${nome}`);
    fs.writeFileSync(alvo, buf);
    lock.files[nome] = { bytes: buf.length, sha256: sha(buf), source: origem };
  }
  fs.writeFileSync(path.join(dest, 'LOCK.json'), JSON.stringify(lock, null, 2) + '\n');
  const total = arquivos.reduce((s, [, b]) => s + b.length, 0);
  log(`gerado: ${arquivos.length} arquivos, ${(total / 1024 / 1024).toFixed(1)} MB → public/whisper/`);
}

/* ---------------- 5. main ---------------- */
const check = process.argv.includes('--check');
log(`transformers ${tfPkg.version} · onnxruntime-web ${ORT_VERSION} · jinja ${JINJA_VERSION}`);
fs.mkdirSync(upstreamsDir, { recursive: true });

const arquivos = [];
const resumo = [];
for (const u of UPSTREAMS) {
  const corpo = await resolver(u);
  if (!/export\s*\{/.test(corpo)) fail(`${u.file} não exporta nada — não parece um módulo ESM`);
  const ex = externas(corpo);
  resumo.push({ nome: u.file, bytes: Buffer.byteLength(corpo), externas: ex.rel, cdn: ex.cdn });
  if (Buffer.byteLength(corpo) < 1000) fail(`${u.file} saiu com ${Buffer.byteLength(corpo)} B — é um cartão, não o corpo`);
  arquivos.push([u.file, Buffer.from(corpo), u.url]);
}
for (const w of WASM_FILES) {
  const p = path.join(WASM_FROM, w.from);
  if (!fs.existsSync(p)) fail(`WASM ausente no node_modules: ${path.relative(root, p)} (rode "npm ci")`);
  const buf = fs.readFileSync(p);
  if (buf.length < w.minBytes) fail(`${w.from} pequeno demais (${buf.length} B) — pacote truncado?`);
  arquivos.push([w.to, buf, `onnxruntime-web@${ORT_VERSION} (local)`]);
}

log('demonstrativo — o que cada módulo ainda puxa de fora:');
for (const r of resumo) {
  log(`  ${r.nome}: ${(r.bytes / 1024).toFixed(0)} KB · URLs externas: ${r.externas.length} · URLs do jsdelivr: ${r.cdn.length}`);
  for (const c of r.cdn) log(`      jsdelivr → ${c.slice(0, 120)}`);
  for (const e of r.externas.filter((x) => !x.startsWith('/ort-') && !x.startsWith('/@huggingface/')).slice(0, 6)) log(`      externa → ${e.slice(0, 120)}`);
}

if (check) {
  log(`--check: ${arquivos.length} arquivos prontos; public/whisper/ ${fs.existsSync(dest) ? 'existe' : 'ainda não gerado'}`);
  process.exit(0);
}
escrever(arquivos);
log('OK — sem jsdelivr: o worker importa /whisper/transformers.min.mjs e o WASM é /whisper/ort-wasm-simd-threaded.jsep.wasm');
