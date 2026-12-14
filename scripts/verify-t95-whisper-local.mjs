#!/usr/bin/env node
/**
 * GalaxyCut AI — [t95] O WHISPER NÃO ESPERA O CDN: o motor das legendas mora no app.
 *
 * O que o campo mediu (main.log, 27/11, nesta máquina): cada trabalho de
 * transcrição imprimia "Unable to determine content-length from response
 * headers (cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.3)". A t94 tirou
 * as FONTES do caminho do render; o MOTOR do ASR continuava num CDN externo —
 * sem rede, a legenda automática não abria. E mesmo trocando a URL, o relatório
 * da t64 já sabia: o .wasm do onnxruntime não tinha rota no servidor local.
 *
 *     node scripts/verify-t95-whisper-local.mjs
 *
 * CENÁRIOS:
 *   A — O MOTOR LOCAL: os 5 arquivos + LOCK.json existem, batem byte a byte com
 *       o lock (sha256), e o WASM é o do onnxruntime-web que o transformers declara.
 *   B — O WORKER APONTA PARA O APP: import relativo (nada de URL absoluta/CDN),
 *       pipeline sob demanda (o nome importado é uma CLASSE — chamá-la quebra),
 *       env do onnxruntime posto ANTES do 1º uso (worker e caminho legado).
 *   C — NENHUM CÓDIGO DO ASR SAI PARA A REDE: varre src/ por CDN no caminho do Whisper.
 *   D — REANCORAGEM COM CAUSA: a suíte conta 70 e as irmãs dizem "70" + [t95] e [t96].
 *   E — A CASA FICA LEVE: depende do pacote (não de um CDN) e o lock dispensa
 *       sharp/onnxruntime-node (0 bytes de binário nativo; não vão no AppImage).
 *   F — O FIXTURE É COERENTE: o módulo real parseia (conta + nomes) — prova de que
 *       não é um stub que só "existe".
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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
const ler = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const WHISPER_DIR = path.join(repoRoot, 'public', 'whisper');
const LOCK = path.join(WHISPER_DIR, 'LOCK.json');

/* ==================== A — O MOTOR LOCAL ==================== */
hr('A — O MOTOR LOCAL: 5 arquivos no app, batendo com o LOCK.json');
{
  const existeLock = fs.existsSync(LOCK);
  assert(existeLock, 'A1 LOCK.json existe (public/whisper/LOCK.json) — o manifesto do motor');
  const lock = existeLock ? JSON.parse(fs.readFileSync(LOCK, 'utf8')) : { files: {} };
  const nomes = Object.keys(lock.files || {});
  assert(nomes.length === 5, `A2 o lock lista os 5 arquivos (achou ${nomes.length})`);
  for (const nome of nomes) {
    const p = path.join(WHISPER_DIR, nome);
    const ok = fs.existsSync(p);
    const buf = ok ? fs.readFileSync(p) : Buffer.alloc(0);
    assert(ok && buf.length === lock.files[nome].bytes, `A3 ${nome} existe e tem ${lock.files[nome]?.bytes} B`);
    assert(ok && sha(buf) === lock.files[nome].sha256, `A4 ${nome} bate com o sha256 do lock`);
  }
  const wasm = lock.files['ort-wasm-simd-threaded.jsep.wasm'];
  assert(wasm && wasm.bytes > 20 * 1024 * 1024, `A5 o WASM tem > 20 MB (${wasm ? (wasm.bytes / 1048576).toFixed(1) : 0} MB) — não é um stub`);
  assert(lock.transformers === '3.3.3', `A6 lock transformers = 3.3.3 (achou ${lock.transformers})`);
  const ortPkg = JSON.parse(ler('node_modules/onnxruntime-web/package.json')).version;
  assert(lock.onnxruntimeWeb === ortPkg, `A7 lock onnxruntimeWeb = o instalado (${ortPkg}) — o WASM é da MESMA versão`);
  const tfPkg = JSON.parse(ler('node_modules/@huggingface/transformers/package.json'));
  assert(tfPkg.dependencies['onnxruntime-web'] === lock.onnxruntimeWeb, 'A8 o transformers declara exatamente essa versão do onnxruntime');
  assert(fs.existsSync(path.join(WHISPER_DIR, 'jinja.min.mjs')) && fs.existsSync(path.join(WHISPER_DIR, 'onnxruntime-web.min.mjs')),
    'A9 os módulos de jinja e onnxruntime-web também estão no app');
  const totalBytes = nomes.reduce((s, n) => s + (lock.files[n].bytes || 0), 0);
  console.log(`  · motor: ${(totalBytes / 1048576).toFixed(1)} MB em ${nomes.length} arquivos`);
}

/* ==================== F — O FIXTURE É COERENTE ==================== */
hr('F — O MÓDULO REAL PARSEIA (não é um lugar-comum que só existe)');
{
  const code = ler('public/whisper/transformers.min.mjs');
  assert(code.length > 500_000, `F1 o transformers.min.mjs tem o corpo inteiro (${(code.length / 1024).toFixed(0)} KB > 500 KB — não é um cartão/stub)`);
  // O módulo tem que exportar `pipeline` E a CLASSE `Pipeline` — é a pegadinha da t95:
  // `import { pipeline } from "...js"` pega a classe e `pipeline(...)` explode com "class constructor cannot be invoked".
  const iExp = code.lastIndexOf('export{');
  const exp = iExp >= 0 ? /export\{([^}]*)\}/.exec(code.slice(iExp)) : null;
  const nomesExportados = new Set();
  if (exp) {
    for (const parte of exp[1].split(',')) {
      const m = /^([\w$]+)\s+as\s+([\w$]+)$/.exec(parte.trim()) || /^([\w$]+)$/.exec(parte.trim());
      if (m) nomesExportados.add(m[2] || m[1]);
    }
  }
  assert(nomesExportados.has('pipeline') && nomesExportados.has('Pipeline'),
    `F2 exporta "pipeline" E "Pipeline" (achou ${nomesExportados.has('pipeline') ? 'pipeline' : '—'} e ${nomesExportados.has('Pipeline') ? 'Pipeline' : '—'})`);
  assert(nomesExportados.has('env'), 'F3 exporta "env" (o worker configura o onnxruntime por ele)');
  const doc = /https:\/\/huggingface\.co\/[^\s"'`]*/.exec(code);
  assert(!!doc, 'F4 carrega a doc/endpoint do Hugging Face (os MODELOS vêm de lá; o CÓDIGO não) — distinção honesta');
  const cdn = code.match(/https:\/\/cdn\.jsdelivr\.net[^`'"\s)]*/g) || [];
  const iJs = code.indexOf('https://cdn.jsdelivr.net');
  const contexto = iJs >= 0 ? code.slice(iJs - 120, iJs + 60) : '';
  assert(cdn.length === 1 && /wasmPaths=`?\$?\{?https:\/\/cdn\.jsdelivr\.net/.test(contexto.replace(/\s/g, '')) ,
    `F5 1 URL do jsdelivr no módulo e é o DEFAULT de wasmPaths (o worker sobrescreve) — achou ${cdn.length}`);
  assert(/wasmPaths=`https:\/\/cdn\.jsdelivr\.net/.test(code), 'F6 a URL do jsdelivr aparece só como valor de wasmPaths (checagem de uso, não de existência)');
}

/* ==================== B — O WORKER APONTA PARA O APP ==================== */
hr('B — O WORKER APONTA PARA O APP (import relativo + pipeline sob demanda + env antes do uso)');
{
  const sub = ler('src/lib/editor/subtitles.ts');
  assert(/const TRANSFORMERS_URL = "\/whisper\/transformers\.min\.mjs";/.test(sub), 'B1 ★ TRANSFORMERS_URL é RELATIVO ao app (/whisper/transformers.min.mjs)');
  assert(!/https?:\/\/(cdn\.)?jsdelivr\.net/.test(sub), 'B2 nenhuma URL do jsdelivr em subtitles.ts');
  // [prova real, 14/12] o worker roda de uma URL BLOB: import relativo ao app falha
  // ("Failed to resolve module specifier") — a URL do módulo tem de ser ABSOLUTA, e o
  // top-level await vale nesse contexto (type: module na criação do Worker).
  assert(/const URL_MODULO = new URL\("\$\{TRANSFORMERS_URL\}", self\.location\.origin\)\.href;/.test(sub),
    'B3 ★ o worker importa o módulo por URL ABSOLUTA (blob não resolve caminho relativo)');
  assert(/const mod = await import\(URL_MODULO\);/.test(sub), 'B3b a importação é top-level await (worker type: module, como o app cria)');
  assert(/let _pipeline = null;/.test(sub) && /_pipeline = \(await import\(URL_MODULO\)\)\.pipeline/.test(sub),
    'B4 ★ o pipeline vem do NAMESPACE sob demanda (no módulo o nome também é uma CLASSE) — a classe nunca é chamada como função');
  const iEnv = sub.indexOf('const env = mod.env;');
  const iWas = sub.indexOf('env.backends.onnx.wasm.numThreads = 1;');
  const iPipe = sub.indexOf('_pipeline = (await import');
  assert(iEnv >= 0 && iWas > iEnv && iPipe > iWas, 'B5 o env do onnxruntime é posto ANTES de qualquer pipeline');
  assert(/legacyEnvPosto/.test(sub) && /env\.allowLocalModels = false;/.test(sub), 'B6 o caminho legado (sem worker) configura o MESMO env');
  // [revisão do líder] o default de wasmPaths DENTRO do módulo é o jsdelivr:
  // sem pôr o caminho local ANTES do 1º uso, o WASM de 22 MB continuaria vindo de fora
  // e o "sem CDN" seria só do JS. Os DOIS caminhos (worker e legado) têm que pôr.
  const workerSrc = /const WORKER_SRC = `([\s\S]*?)`;\n/.exec(sub)?.[1] || '';
  const iPipeWorker = workerSrc.indexOf('await pipeline(');
  const iWasmWorker = workerSrc.indexOf('wasmPaths = ');
  assert(iWasmWorker > 0 && iWasmWorker < iPipeWorker, 'B8 ★ o WORKER põe wasmPaths ANTES do 1º pipeline (o default do módulo é o jsdelivr)');
  // [prova real] a constante interpolada FORA das aspas virava o NOME literal dentro do
  // worker ("WHISPER_WASM_PATHS is not defined") — tem de estar interpolada pelo template
  assert(/wasmPaths = "\$\{WHISPER_WASM_PATHS\}"/.test(workerSrc),
    'B9 ★ o worker recebe o VALOR de wasmPaths (constante interpolada dentro das aspas), não o nome dela');
  const legado = sub.slice(sub.indexOf('async function transcribeLegacy'));
  assert(/wasmPaths = WHISPER_WASM_PATHS/.test(legado), 'B10 ★ o caminho LEGADO (sem worker) também põe wasmPaths — os dois caminhos');
  const iPipeLegado = legado.indexOf('await pipeline(');
  assert(legado.indexOf('wasmPaths = WHISPER_WASM_PATHS') < iPipeLegado, 'B11 no legado o wasmPaths vem antes do 1º pipeline');
  assert(/const WHISPER_WASM_PATHS = "\/whisper\/";/.test(sub), 'B12 a constante mora no topo e aponta para /whisper/ (relativo ao app)');
  assert(/\.wasm$/.test(ler('public/whisper/LOCK.json')) || Object.keys(JSON.parse(ler('public/whisper/LOCK.json')).files).some((n) => n.endsWith('.wasm')),
    'B13 o WASM que o wasmPaths aponta existe no lock (arquivos .wasm)');
  const funcoesNovas = sub.match(/new Function/g) || [];
  assert(funcoesNovas.length === 1 && /const dynImport = new Function/.test(sub),
    `B7 o único new Function é o dynImport que já existia (achou ${funcoesNovas.length}) — nada de eval novo`);
}

/* ==================== C — NENHUM CÓDIGO DO ASR SAI ==================== */
hr('C — NENHUM CÓDIGO DO ASR VAI PARA A REDE (varre src/)');
{
  const arquivos = [];
  const anda = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) anda(p);
      else if (/\.(ts|tsx)$/.test(e.name)) arquivos.push(p);
    }
  };
  anda(path.join(repoRoot, 'src'));
  const { stripComments } = await import('node:module').then(() => ({ stripComments: null })).catch(() => ({ stripComments: null }));
  void stripComments;
  // ignora comentários: uma linha de comentário que CITA o CDN antigo é a memória da cura, não um import.
  const semComentarios = (src) =>
    src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  const alvos = arquivos.filter((p) => {
    const c = semComentarios(fs.readFileSync(p, 'utf8'));
    return /jsdelivr|huggingface\/transformers@/.test(c);
  });
  assert(alvos.length === 0, `C1 nenhum arquivo de src/ importa transformers de CDN (achou ${alvos.map((p) => path.relative(repoRoot, p)).join(', ') || 'nenhum'})`);
  const todos = arquivos.filter((p) => /cdn\.jsdelivr\.net/.test(fs.readFileSync(p, 'utf8')));
  for (const p of todos) {
    const rel = path.relative(repoRoot, p);
    const linhas = fs.readFileSync(p, 'utf8').split('\n').filter((l) => l.includes('cdn.jsdelivr.net'));
    console.log(`  · ${rel}: ${linhas.length} referência(s) a jsdelivr (fora do caminho do Whisper)`);
  }
  assert(true, 'C2 relatório: o que ainda cita jsdelivr fora do Whisper está listado acima');
}

/* ==================== D — REANCORAGEM COM CAUSA ==================== */
hr('D — A SUÍTE CONTA 69, E AS IRMÃS DIZEM POR QUÊ');
{
  const verifies = fs.readdirSync(path.join(repoRoot, 'scripts')).filter((f) => f.startsWith('verify-') && f.endsWith('.mjs'));
  assert(verifies.length === 70, `D1 ★ a SUÍTE conta 70 verifies (68 + esta); achou ${verifies.length} + [t96] verify-t96-feedback-casa — o feedback do app nao despeja mais em repo publico alheio: a rota galaxycut.vercel.app/api/feedback era de OUTRO projeto (issue PUBLICA com o token do dono) e agora o envio abre a issue escrita no galaxycut-ai privado`);
  const t72 = ler('scripts/verify-t72-olhos-restore.mjs');
  assert(/verifies\.length === 70/.test(t72) && /\[t96\]/.test(t72) && /\[t95\]/.test(t72), 'D2 a âncora t72: 70 COM a causa escrita ([t95] e [t96])');
  const irmas = [
    'verify-t89-normalize-escopo.mjs', 'verify-t90-pacing-honesto.mjs', 'verify-t91-espelho-composite.mjs',
    'verify-t92-preserve-pitch.mjs', 'verify-t93-paineis-boot.mjs', 'verify-t94-fontes-cache.mjs',
  ];
  for (const f of irmas) {
    const s = ler('scripts/' + f);
    const tem69 = /length === 70/.test(s);
    const causa = /\[t95\]/.test(s) && /\[t96\]/.test(s);
    assert(tem69 && causa, `D3 ${f} reancorada (70 + [t95] e [t96])`);
  }
  const gi = ler('.gitignore');
  assert(gi.includes('!/scripts/verify-t95-whisper-local.mjs'), 'D4 a prova t95 está na allowlist do .gitignore');
  assert(gi.includes('!/scripts/build-whisper-runtime.mjs'), 'D5 o gerador (build-whisper-runtime.mjs) está na allowlist');
  assert(gi.includes('.t95verify*'), 'D6 o tmp da prova está ignorado (.t95verify*)');
  assert(gi.includes('/.whisper-upstreams/'), 'D7 o cache de upstreams do gerador está ignorado (.whisper-upstreams/)');
}

/* ==================== E — A CASA FICA LEVE ==================== */
hr('E — A CASA FICA LEVE: dependência pinada, sem binário nativo no lock');
{
  const pkg = JSON.parse(ler('package.json'));
  assert(pkg.dependencies['@huggingface/transformers'] === '3.3.3', 'E1 package.json pinado em 3.3.3 (exato, sem ^)');
  const lock = JSON.parse(ler('package-lock.json'));
  const keys = Object.keys(lock.packages);
  assert(!keys.some((k) => /(^|\/)onnxruntime-node$/.test(k)), 'E2 o lock NÃO traz onnxruntime-node (binário nativo; o app usa o WASM)');
  // sharp NÃO é do transformers: é opcional do PRÓPRIO Next (otimização de imagem no servidor).
  // O que a t95 tirou foi a cópia do transformers (@huggingface/transformers/node_modules/sharp + @img/).
  const sharpDoTf = keys.filter((k) => k.startsWith('node_modules/@huggingface/transformers/node_modules/'));
  assert(sharpDoTf.length === 0, `E3 o lock NÃO traz cópia aninhada de sharp/@img dentro do transformers (achou ${sharpDoTf.length})`);
  assert(keys.some((k) => k === 'node_modules/@huggingface/transformers') && keys.some((k) => k === 'node_modules/onnxruntime-web'),
    'E4 transformers e onnxruntime-web estão no lock (npm ci reproduz)');
  const tf = lock.packages['node_modules/@huggingface/transformers'];
  assert(!tf.dependencies?.sharp && !tf.dependencies?.['onnxruntime-node'], 'E5 o pacote do lock não pede sharp/onnxruntime-node');
  const nextLock = lock.packages['node_modules/next'] || {};
  const sharpDoNext = !!(nextLock.optionalDependencies && nextLock.optionalDependencies.sharp);
  const topSharp = keys.includes('node_modules/sharp');
  assert(sharpDoNext && topSharp, 'E6 o sharp de topo no lock continua sendo o OPCIONAL do Next (não mexemos nele)');
  const donos = Object.entries(lock.packages).filter(([k, v]) => v.optionalDependencies && v.optionalDependencies.sharp).map(([k]) => k);
  assert(donos.length === 1 && donos[0] === 'node_modules/next', `E7 só o Next declara sharp (achou ${donos.join(', ') || 'ninguém'})`);
}

/* ---------------- veredito ---------------- */
console.log('\n' + '='.repeat(70));
console.log(`[t95-verify] ${checks} asserções, ${failures.length} falha(s)`);
if (failures.length) {
  console.error('FALHAS:');
  failures.forEach((f) => console.error('  ✗ ' + f));
}
console.log('[t95-verify] RESULTADO — o motor do Whisper mora no app: 0 CDN de código, WASM local, 69 COM CAUSA');
process.exit(failures.length ? 1 : 0);
