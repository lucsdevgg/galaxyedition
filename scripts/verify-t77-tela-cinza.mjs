#!/usr/bin/env node
/**
 * verify-t77 — TELA CINZA PÓS-UPDATE: cold start na troca de versão + auto-cura.
 *
 * A palavra do dono (01/11): "quando ocorre atualização, o app reinicia de
 * novo neh? mais ainda fica com tela cinza. o app meio que tem que abrir como
 * se tivesse abrindo na nova versão mesmo porque isso ainda acontece".
 *
 * A — AGULHAS por fonte no desktop/main.js (molde da casa)
 * B — RUNTIME REAL: coldStartIfVersionChanged extraído e executado em vm com
 *     mocks (primeira execução · mesma versão · versão mudou)
 * C — RUNTIME REAL: rescueAllowed (guarda anti-loop de 10 min)
 * D — FRONTEIRAS (dados do usuário intocados · quitAndInstall t58 intacto)
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mainSrc = readFileSync(path.join(root, 'desktop', 'main.js'), 'utf8');

let pass = 0;
let fail = 0;
function assert(cond, label) {
  if (cond) pass++;
  else {
    fail++;
    console.log('  ✗ ' + label);
  }
}
function hr(t) {
  console.log('\n---- ' + t + ' ----');
}

/** extrai UMA função do main.js por contagem de chaves (as funções da t77
 *  não têm chaves literais em strings — seguro e re-executável). */
function extractFn(name) {
  const start = mainSrc.indexOf('function ' + name + '(');
  if (start < 0) return null;
  const open = mainSrc.indexOf('{', start);
  let depth = 0;
  for (let j = open; j < mainSrc.length; j++) {
    if (mainSrc[j] === '{') depth++;
    else if (mainSrc[j] === '}') {
      depth--;
      if (depth === 0) return mainSrc.slice(start, j + 1);
    }
  }
  return null;
}

/* ---------------- A: agulhas por fonte ---------------- */
hr('A — AGULHAS: a cura vive no main.js');
assert(/const RENDER_CACHE_DIRS = \[[\s\S]*?"GPUCache"[\s\S]*?"Code Cache"[\s\S]*?\];/.test(mainSrc), 'A1 RENDER_CACHE_DIRS inclui GPUCache e Code Cache (os suspeitos clássicos da tela cinza)');
{
  const idxLog = mainSrc.indexOf('log(`GalaxyCut v${APP_VERSION} iniciado');
  const idxCold = mainSrc.indexOf('coldStartIfVersionChanged();', idxLog);
  const idxMenu = mainSrc.indexOf('buildMenu();', idxLog);
  assert(idxLog >= 0 && idxCold > idxLog, 'A2 cold start chamado DEPOIS de ler a versão (só sabe QUE mudou lendo a fresca)');
  assert(idxMenu > idxCold && idxCold >= 0, 'A3 cold start chamado ANTES de buildMenu/createWindow (caches mortos antes da primeira janela)');
}
assert(mainSrc.includes('win.webContents.on("render-process-gone"'), 'A4 handler render-process-gone EXISTE (antes da t77: renderer morto = cinza pra sempre)');
assert(mainSrc.includes('details.reason === "clean-exit"'), 'A5 clean-exit ignorado (saída normal não é crash)');
assert(/rendererCrashes <= 3/.test(mainSrc), 'A6 crash -> reload com teto de 3 tentativas');
assert(/else if \(rescueAllowed\(\)\)/.test(mainSrc) && mainSrc.includes('doRescueRelaunch("renderer-morto-3x")'), 'A7 persistindo -> resgate (relaunch limpo), não loop');
assert(mainSrc.includes('win.webContents.on("did-fail-load"'), 'A8 handler did-fail-load existe (carga principal que falha -> retry)');
assert(mainSrc.includes('errorCode === -3') && /isMain \|\| errorCode === -3/.test(mainSrc.replace(/, errorCode === -3/, ' || errorCode === -3')) === false ? mainSrc.includes('if (!isMain || errorCode === -3) return;') : mainSrc.includes('if (!isMain || errorCode === -3) return;'), 'A9 -3 ABORTED ignorado (carga trocada no meio não é erro)');
assert(/}, 20000\);/.test(mainSrc) && mainSrc.includes('não veio em 20s'), 'A10 watchdog de 20s: página que não carrega ganha reload');
assert(mainSrc.includes('10 * 60 * 1000'), 'A11 guarda anti-loop do resgate: 1 resgate a cada 10 min no máximo');
assert(/for \(const dir of RENDER_CACHE_DIRS\) \{[\s\S]*?rmSync/.test(mainSrc), 'A12 o resgate LIMPA os caches antes do relaunch (a causa morre junto)');
assert(mainSrc.includes('ok = app.relaunch();'), 'A13 resgate termina em relaunch (não em exit seco)');

/* ---------------- B: runtime real do cold start ---------------- */
hr('B — RUNTIME: coldStartIfVersionChanged (extraído, mocks)');
{
  const dirs = mainSrc.match(/const RENDER_CACHE_DIRS = \[[\s\S]*?\];/);
  const fns = ['readLastRunVersion', 'writeLastRunVersion', 'coldStartIfVersionChanged'].map(extractFn);
  assert(dirs !== null && fns.every(Boolean), 'B1 funções extraídas vivas');
  if (dirs && fns.every(Boolean)) {
    const code = [dirs[0], ...fns].join('\n');
    const runCold = ({ stored, current }) => {
      const cleared = [];
      const written = {};
      const ctx = {
        fs: {
          readFileSync: () => {
            if (stored === null) throw new Error('ENOENT');
            return JSON.stringify({ version: stored });
          },
          writeFileSync: (p, s) => {
            written[p] = s;
          },
          mkdirSync: () => {},
        },
        fsp: { rm: (p) => { cleared.push(p); return { catch: () => {} }; } },
        path: { join: (...a) => a.join('/') },
        getUserDataDir: () => '/ud',
        log: () => {},
        APP_VERSION: current,
      };
      vm.createContext(ctx);
      vm.runInContext(code + '\ncoldStartIfVersionChanged();', ctx);
      return { cleared, written };
    };
    const first = runCold({ stored: null, current: '1.7.2' });
    assert(first.cleared.length === 0, 'B2 primeira execução: NÃO limpa cache (não há versão anterior)');
    assert((first.written['/ud/last-run.json'] || '').includes('1.7.2'), 'B3 primeira execução: grava a versão atual');
    const same = runCold({ stored: '1.7.2', current: '1.7.2' });
    assert(same.cleared.length === 0, 'B4 mesma versão: NÃO limpa (cold start é 1x por versão — startup normal fica rápido)');
    assert((same.written['/ud/last-run.json'] || '').includes('1.7.2'), 'B5 mesma versão: regrava o last-run');
    const changed = runCold({ stored: '1.7.0', current: '1.7.2' });
    assert(changed.cleared.length === 6, 'B6 versão mudou: limpa TODOS os 6 caches de renderização (achei ' + changed.cleared.length + ')');
    assert(changed.cleared.includes('/ud/GPUCache') && changed.cleared.includes('/ud/Code Cache'), 'B7 limpa exatamente GPUCache e Code Cache (os da ferida)');
    assert((changed.written['/ud/last-run.json'] || '').includes('1.7.2'), 'B8 versão mudou: last-run atualiza (o cold start não repete no próximo boot)');
  }
}

/* ---------------- C: runtime real da guarda anti-loop ---------------- */
hr('C — RUNTIME: rescueAllowed (guarda de 10 min, extraída, mocks)');
{
  const fn = extractFn('rescueAllowed');
  assert(fn !== null, 'C1 rescueAllowed extraída viva');
  if (fn) {
    const run = ({ markerAgeMs }) => {
      const NOW = 1_000_000;
      const written = {};
      const ctx = {
        fs: {
          statSync: () => {
            if (markerAgeMs === null) throw new Error('ENOENT');
            return { mtimeMs: NOW - markerAgeMs };
          },
          writeFileSync: (p, s) => {
            written[p] = s;
          },
        },
        path: { join: (...a) => a.join('/') },
        getUserDataDir: () => '/ud',
        Date: { now: () => NOW },
      };
      vm.createContext(ctx);
      const r = vm.runInContext(fn + '\nrescueAllowed();', ctx);
      return { r, written };
    };
    const fresh = run({ markerAgeMs: 60_000 });
    assert(fresh.r === false, 'C2 resgate há 1 min: BLOQUEADO (anti-loop)');
    const old = run({ markerAgeMs: 601_000 });
    assert(old.r === true, 'C3 resgate há >10 min: liberado');
    assert((old.written['/ud/last-rescue.json'] || '').length > 0, 'C4 liberado grava o marker (o próximo resgate espera 10 min)');
    const none = run({ markerAgeMs: null });
    assert(none.r === true, 'C5 sem marker (primeira vez): liberado');
  }
}

/* ---------------- D: fronteiras ---------------- */
hr('D — FRONTEIRAS: dados do usuário e fluxo t58 intocados');
assert(!mainSrc.includes('clearStorageData') && !mainSrc.includes('session.clearCache'), 'D1 NENHUM clearStorageData/clearCache no main.js (localStorage/IndexedDB = timeline t62, projetos e settings — intocados)');
assert(mainSrc.includes('fetchJson(`${APP_URL}version.json`)'), 'D2 APP_VERSION continua vindo do version.json servido localmente (o build é a verdade)');
assert(mainSrc.includes('autoUpdater.quitAndInstall(false, true);'), 'D3 quitAndInstall do t58 segue PRIMÁRIO (a t77 cura o DEPOIS, não mexe no install)');
assert(mainSrc.includes('const gotLock = app.requestSingleInstanceLock();'), 'D4 single-instance lock intacto');
// [v1.7.7/campo] a INTENÇÃO segue (GPU ligada por padrão) mas o fallback
// de crash entrou: o único appendSwitch("disable-gpu") permitido é o do
// bloco condicional v1.7.7 (após 2 quedas de GPU, com flag em userData —
// nunca um default). A contagem textual prova a unidade.
// [t93] REANCORADO: o switch da escada mora agora na lib PURA
// (desktop/escada.js) e é aplicado pelo degrau 1 (que é o fallback
// condicional do crash de GPU) — o main.js não tem mais o literal. A
// INTENÇÃO é a mesma: GPU ligada por padrão, desligada só no degrau de
// fallback. A prova passa a olhar AS DUAS fontes.
{
  const escadaSrc = readFileSync(path.join(root, 'desktop', 'escada.js'), 'utf8');
  const gpuOffMain = (mainSrc.match(/appendSwitch\("disable-gpu"\)/g) || []).length;
  assert(gpuOffMain === 0, `D5a o main.js não desliga a GPU por conta própria (o switch foi para a lib da escada); achei ${gpuOffMain}`);
  assert(/nivel >= 1\) sw\.push\("disable-gpu"\)/.test(escadaSrc),
    'D5b ★ a GPU só é desligada no DEGRAU 1 da escada (o fallback condicional do crash de GPU) — nunca no boot normal');
  assert(/if \(nivel >= 1\) sw\.push\("disable-gpu"\);/.test(escadaSrc) && !/appendSwitch\("disable-gpu"\)/.test(escadaSrc),
    'D5c a escada ENTREGA o switch (o main.js aplica) — a GPU segue LIGADA por padrão');
  assert(mainSrc.includes('gpuCrashCount') && mainSrc.includes('escada.degrauMinimoPara'),
    'D5d o fallback de crash de GPU continua vivo (a escada decide o degrau pela CAUSA)');
}

console.log('\n====================================================================');
if (fail === 0) console.log(`T77 TELA CINZA VERDE — ${pass}/${pass + fail} asserções, zero falhas.`);
else console.log(`T77 FALHOU: ${fail}/${pass + fail} não passaram.`);
console.log('Re-executável: node scripts/verify-t77-tela-cinza.mjs');
process.exit(fail === 0 ? 0 : 1);
