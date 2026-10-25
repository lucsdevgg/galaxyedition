#!/usr/bin/env node
/**
 * GalaxyCut AI — [t58] Prova dos BUGS DO UPDATE (dogfood do dono na v1.5.6).
 *
 * Relato do dono (25/10, app Linux): "atualiza ainda fica em cinza e tenho
 * que fechar e abrir de novo" — e ao reabrir a versão nova estava lá:
 * instalou, só não renasceu sozinho. Além disso os 3 botões do diálogo de
 * atualização transbordavam o card max-w-md em PT-BR (sem flex-wrap) e
 * textos PT hard-coded furavam o i18n EN/ES.
 *
 *     node scripts/verify-t58-update-bugs.mjs
 *
 * CENÁRIOS:
 *   C1 — MAIN REAL EM NODE (electron/electron-updater FALSOS, relógio do
 *        setTimeout acelerado só na prova): o handler update:install
 *        carrega de verdade, quitAndInstall no-op (o caso Linux/AppImage)
 *        → guard de 10s dispara → app.relaunch() + app.exit(0) na ordem;
 *        clique DUPLO não rearma o guard; caminho de throw devolve
 *        {ok:false} sem derrubar nada
 *   C2 — TELEMETRIA VIVA: logs/update-flow.log escrito em JSONL de verdade
 *        pela própria main — sequência exata de eventos (install-requested →
 *        quit-and-install-called → install-guard-fired → fallback-exit) com
 *        guardMs=10000 e relaunched=true; nenhum evento perde o timestamp ISO
 *   C3 — OVERLAY: botão 'Reiniciar agora' SEMPRE visível no 'restarting'
 *        (não depende do stalled), timeout de segurança 30s com cleanup no
 *        useEffect, fuga 'Continuar nesta versão' devolve o app, textos
 *        pelas chaves suo.* (zero PT novo hard-coded)
 *   C4 — DIÁLOGO + i18n: DialogFooter flex-wrap (botões whitespace-nowrap/
 *        shrink-0 não transbordam mais o card), os 4 textos PT que furavam
 *        EN/ES agora são chaves nos 3 idiomas, e cada chave nova existe
 *        exatamente 3× no dicionário (pt/en/es)
 *   C5 — LIMITES: quitAndInstall segue PRIMÁRIO (a designação manda manter),
 *        autoInstallOnAppQuit/autoDownload intocados, caminho de falha
 *        t6/P0-c (startup-update-failed) preservado, território irmão
 *        (agentRuntime setTimeout=2) intocado, whitelist .gitignore da prova
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const nodeRequire = createRequire(import.meta.url);
const Module = nodeRequire('node:module');

const failures = [];
let checks = 0;
function assert(cond, label) {
  checks++;
  if (cond) console.log(`  ✓ ${label}`);
  else { failures.push(label); console.log(`  ✗ FALHOU: ${label}`); }
}
function hr(t) { console.log(`\n${'='.repeat(68)}\n${t}\n${'='.repeat(68)}`); }
const sleep = (ms) => new Promise((r) => { nodeRequire('node:timers').setTimeout(r, ms); });

const src = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

/* =========================== C1 — MAIN REAL =========================== */

hr('C1 — MAIN REAL EM NODE: guard dispara relaunch+exit quando o quitAndInstall no-opa (caso Linux/AppImage)');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 't58verify-'));
  const calls = { relaunch: 0, exit: [], quitAndInstall: 0, quitAndInstallThrew: false, sends: [] };
  const guardTimers = [];
  // relógio da prova: o setTimeout do main com delay >= 5s é acelerado pra
  // 30ms — o guard é 10s DE PROPÓSITO na vida real; aqui a prova espera o
  // comportamento, não o relógio (a constante segue auditada por needle)
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...rest) => {
    if (typeof ms === 'number' && ms >= 5000) { guardTimers.push(ms); ms = 30; }
    return realSetTimeout(fn, ms, ...rest);
  };

  const handlers = {};
  const fakeAutoUpdater = {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    logger: null,
    on: () => {},
    quitAndInstall: () => { calls.quitAndInstall++; },
    downloadUpdate: async () => {},
    checkForUpdates: async () => ({}),
  };
  const neverReady = new Promise(() => {});
  const fakeApp = {
    commandLine: { appendSwitch() {} },
    getPath: (k) => (k === 'userData' ? tmp : os.tmpdir()),
    on: () => {},
    whenReady: () => neverReady,
    requestSingleInstanceLock: () => true,
    isReady: () => false,
    relaunch: () => { calls.relaunch++; return true; },
    exit: (code) => { calls.exit.push(code); },
    quit: () => {},
  };
  const fakeElectron = {
    app: fakeApp,
    BrowserWindow: class { constructor() {} loadURL() {} on() {} isDestroyed() { return false; } webContents = { send: (ch, d) => calls.sends.push([ch, d]) }; },
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; } },
    shell: { openExternal() {}, showItemInFolder() {}, openPath() {} },
    dialog: {},
    Menu: { buildFromTemplate: () => ({}), setApplicationMenu() {}, popup() {} },
    session: { defaultSession: { setPermissionRequestHandler() {} } },
  };

  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'electron') return fakeElectron;
    if (request === 'electron-updater') return { autoUpdater: fakeAutoUpdater };
    return origLoad.apply(this, arguments);
  };
  let main;
  try {
    main = nodeRequire(path.join(repoRoot, 'desktop', 'main.js'));
  } finally {
    Module._load = origLoad;
  }

  assert(!!handlers['update:install'], 'handler update:install registrado pela main real');
  assert(!!handlers['update:download'], 'handler update:download registrado pela main real');
  assert(fakeAutoUpdater.autoDownload === false, 'autoDownload segue FALSE (download só por consentimento — t6 intacto)');
  assert(fakeAutoUpdater.autoInstallOnAppQuit === true, 'autoInstallOnAppQuit TRUE aplicado pela main (o fallback usa isto pra instalar no quit)');
  assert(calls.relaunch === 0 && calls.exit.length === 0, 'nada de relaunch/exit antes do install (boot limpo)');

  // CENÁRIO 1 — o caso do dono: quitAndInstall no-op silencioso (Linux/AppImage)
  const r1 = handlers['update:install']();
  assert(r1 && r1.ok === true, '1º install devolve {ok:true} (quitAndInstall primário acionado)');
  assert(calls.quitAndInstall === 1, 'quitAndInstall chamado 1× no 1º clique');
  assert(guardTimers.length === 1 && guardTimers[0] === 10000, `guard armado UMA vez com UPDATE_INSTALL_GUARD_MS=10000 (armado: ${guardTimers.join(', ')})`);

  // clique duplo: o usuário aperta 'Reiniciar agora' de novo enquanto o guard conta
  const r2 = handlers['update:install']();
  assert(r2 && r2.ok === true, '2º install (clique duplo) também devolve {ok:true}');
  assert(calls.quitAndInstall === 2, 'quitAndInstall chamado de novo (re-tenta, inócuo)');
  assert(guardTimers.length === 1, `clique duplo NÃO rearma o guard (continua ${guardTimers.length} timer — o guard é single-flight)`);

  await sleep(200); // guard acelerado (30ms) já disparou com folga

  assert(calls.relaunch === 1, 'GUARD DISPAROU: app.relaunch() chamado exatamente 1× (processo vivo após quitAndInstall)');
  assert(calls.exit.length === 1 && calls.exit[0] === 0, `app.exit(0) chamado exatamente 1× com código 0 (veio ${JSON.stringify(calls.exit)})`);
  assert(calls.relaunch === 1 && calls.quitAndInstall === 2, 'ordem do desenho: quitAndInstall primário primeiro, fallback relaunch+exit só depois');

  // CENÁRIO 2 — caminho de throw síncrono (t6/P0-c preservado): falha honesta
  fakeAutoUpdater.quitAndInstall = () => { calls.quitAndInstallThrew = true; throw new Error('boom: installer sumiu'); };
  const r3 = handlers['update:install']();
  assert(calls.quitAndInstallThrew === true, 'quitAndInstall lançou (simulação de falha síncrona)');
  assert(r3 && r3.ok === false, 'throw devolve {ok:false} — falha PROPAGADA ao renderer (comportamento t6/P0-c intacto)');
  assert(calls.exit.length === 1, 'throw NÃO chama app.exit (a UI decide o que fazer com o {ok:false})');

  /* ================== C2 — TELEMETRIA VIVA (JSONL real) ================== */

  hr('C2 — TELEMETRIA VIVA: logs/update-flow.log escrito pela própria main com a sequência exata');
  {
    const logPath = path.join(tmp, 'logs', 'update-flow.log');
    assert(fs.existsSync(logPath), 'update-flow.log existe no userData/logs (escrito pela main real)');
    const evs = fs.readFileSync(logPath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));

    const seq = evs.map((e) => e.ev);
    const esperado = [
      'install-requested', 'quit-and-install-called',
      'install-requested', 'quit-and-install-called',
      'install-guard-fired', 'fallback-exit',
      'install-requested', 'install-error',
    ];
    assert(JSON.stringify(seq) === JSON.stringify(esperado), `sequência JSONL exata: ${seq.join(' → ')}`);
    assert(evs.every((e) => typeof e.t === 'string' && !Number.isNaN(Date.parse(e.t))), 'todo evento carrega timestamp ISO válido');
    assert(evs.every((e) => e.running === '1.0.0'), 'todo evento carrega a versão corrente (running)');
    const reqs = evs.filter((e) => e.ev === 'install-requested');
    assert(reqs.length === 3 && reqs.every((e) => e.via === 'update:install'), 'install-requested registra a via (canal do ipc)');
    assert(evs[0].guardMs === 10000, 'install-requested registra guardMs=10000 (a constante auditável)');
    const fired = evs.find((e) => e.ev === 'install-guard-fired');
    assert(fired && fired.aliveAfterMs === 10000, 'install-guard-fired confessa o prazo que esperou (aliveAfterMs)');
    const fb = evs.find((e) => e.ev === 'fallback-exit');
    assert(fb && fb.relaunched === true, 'fallback-exit registra relaunched=true (o app renasce)');
    const err = evs.find((e) => e.ev === 'install-error');
    assert(err && /boom/.test(err.error), 'install-error registra a mensagem do throw');
    assert(fs.readFileSync(path.join(tmp, 'logs', 'main.log'), 'utf8').includes('[update-flow]'), 'eventos ecoam também no main.log (régua de sempre)');

    // marcos de download: só saltos de 10% (o evento cru chega a cada poucos ms)
    const mainSrc = src('desktop/main.js');
    assert(/Math\.floor\(pct \* 10\)/.test(mainSrc), 'progressMilestone registra marcos de 10% (sem inchar o log)');
  }

  // limpeza do sandbox da prova (fora do repo — os.tmpdir(); nada suja o git status)
  fs.rmSync(tmp, { recursive: true, force: true });
  assert(!fs.existsSync(tmp), 'sandbox da prova removido (tmp em os.tmpdir — zero sujeira no repo)');
}

/* ==================== C3 — OVERLAY (fuga + timeout) ==================== */

hr('C3 — StartupUpdateOverlay: botão SEMPRE visível + timeout 30s com cleanup + fuga honesta');
{
  const ovl = src('src/components/common/StartupUpdateOverlay.tsx');
  assert(/const RESTARTING_TIMEOUT_MS = 30000;/.test(ovl), 'RESTARTING_TIMEOUT_MS = 30000 (o prazo da designação)');
  assert(/const \[stalled, setStalled\] = useState\(false\);/.test(ovl), 'estado stalled (o timeout liga a fuga)');
  assert(/import \{ useT \} from '@\/lib\/editor\/i18n';/.test(ovl), 'overlay usa o dicionário (useT importado — zero PT NOVO hard-coded)');
  assert(/const t = useT\(\);/.test(ovl), 'useT chamado no componente');

  // timeout: timer criado SÓ no 'restarting' e limpo no cleanup
  assert(/state\.phase !== 'restarting'[\s\S]{0,120}return;/.test(ovl), 'efeito do timeout só arma no phase=restarting');
  assert(/setTimeout\(\(\) => setStalled\(true\), RESTARTING_TIMEOUT_MS\);/.test(ovl), 'timeout chama setStalled(true) no prazo');
  assert(/return \(\) => clearTimeout\(id\);/.test(ovl), 'cleanup do timer no return do useEffect (nenhum timer pendurado)');

  // botão SEMPRE visível: está FORA do bloco {stalled && ...}
  const btnIdx = ovl.indexOf("t('suo.restartNow')");
  const stalledIdx = ovl.indexOf('{stalled && (');
  assert(btnIdx > 0 && stalledIdx > btnIdx, 'botão Reiniciar agora vem ANTES do bloco stalled (visível desde o primeiro segundo do restarting)');
  assert(/void desktop\?\.installUpdate\(\)/.test(ovl), 'clique chama o mesmo canal update:install (guard de 10s do main atrás)');
  assert(/bg-\[var\(--gc-blue\)\]/.test(ovl) && /w-full/.test(ovl), 'botão com o estilo primário da casa (destaque — é a fuga)');

  assert(/t\('suo\.stalledHint'\)/.test(ovl), 'mensagem do timeout pela chave suo.stalledHint');
  assert(/t\('suo\.keepCurrent'\)/.test(ovl), 'link de fuga pela chave suo.keepCurrent');
  assert(/setStalled\(false\);[\s\S]{0,80}phase: 'idle'/.test(ovl), 'fuga devolve o app (phase → idle) e reseta o stalled');

  // o overlay pré-existente era 100% PT: os textos VELHOS ficaram (escopo),
  // mas nenhum texto NOVO entrou sem dicionário
  const newLabels = ovl.match(/suo\.[a-zA-Z]+/g) || [];
  assert(new Set(newLabels).size === 3, `as 3 chaves suo.* usadas no overlay (restartNow/stalledHint/keepCurrent)`);

  // coerência do desenho: guard do main (10s) < timeout da UI (30s) — o app
  // renasce sozinho ANTES de a mensagem de fuga aparecer
  const mainSrc2 = src('desktop/main.js');
  assert(/const UPDATE_INSTALL_GUARD_MS = 10000;/.test(mainSrc2), 'guard do main = 10000ms (constante auditável)');
  assert(/const RESTARTING_TIMEOUT_MS = 30000;/.test(ovl) && /const UPDATE_INSTALL_GUARD_MS = 10000;/.test(mainSrc2), 'guard 10s < timeout UI 30s (renasce sozinho primeiro — a mensagem é o plano B)');
}

/* =============== C4 — DIÁLOGO (flex-wrap) + i18n (3 idiomas) =============== */

hr('C4 — UpdateDialog: flex-wrap nos 3 botões + os 4 textos PT agora são chaves nos 3 idiomas');
{
  const dlg = src('src/components/editor/UpdateDialog.tsx');
  assert(/DialogFooter className="flex-wrap gap-2"/.test(dlg), 'DialogFooter com flex-wrap (botões quebram DENTRO do card em vez de vazar)');
  assert(!/className="gap-2">/.test(dlg), 'o footer sem-wrap antigo morreu');

  // os 4 textos PT hard-coded da designação não existem mais no componente
  assert(!dlg.includes('Atualização sem desinstalar'), 'PT "Atualização sem desinstalar" fora do componente (agora é upd.noWipe)');
  assert(!dlg.includes('Link das releases copiado!'), 'PT "Link das releases copiado!" fora (agora upd.linkCopied)');
  assert(!dlg.includes('Atualização baixada com sucesso! Reiniciando o app...'), 'PT do toast pós-download fora (agora upd.downloadedToast)');
  assert(!/>Copiar</.test(dlg), 'PT ">Copiar<" fora (agora upd.copyLink)');

  // e estão no dicionário, nos 3 idiomas, com as traduções certas
  const i18n = src('src/lib/editor/i18n.ts');
  const countKey = (k) => (i18n.match(new RegExp(`"${k}":`, 'g')) || []).length;
  for (const k of ['upd.downloadedToast', 'upd.noWipe', 'upd.noWipeNote', 'upd.copyLink', 'upd.linkCopied', 'suo.restartNow', 'suo.stalledHint', 'suo.keepCurrent']) {
    assert(countKey(k) === 3, `chave "${k}" presente exatamente 3× (pt/en/es)`);
  }
  assert(i18n.includes('"upd.noWipe": "Update without uninstalling:"'), 'EN traduzido (upd.noWipe)');
  assert(i18n.includes('"upd.noWipe": "Actualización sin desinstalar:"'), 'ES traduzido (upd.noWipe)');
  assert(i18n.includes('"suo.restartNow": "Restart now"'), 'EN do botão do overlay (suo.restartNow)');
  assert(i18n.includes('"suo.restartNow": "Reiniciar ahora"'), 'ES do botão do overlay (suo.restartNow)');
  assert(i18n.includes('"upd.linkCopied": "Releases link copied!"'), 'EN do toast de cópia');
  assert(i18n.includes('"upd.linkCopied": "¡Enlace de releases copiado!"'), 'ES do toast de cópia');

  // sanity do PORQUÊ do wrap: os botões da casa não encolhem nunca
  const btn = src('src/components/ui/button.tsx');
  assert(btn.includes('whitespace-nowrap') && btn.includes('shrink-0'), 'sanidade: botões são whitespace-nowrap+shrink-0 (sem wrap eles SOMEM pra fora do card)');
  const dialogUi = src('src/components/ui/dialog.tsx');
  assert(dialogUi.includes('sm:flex-row sm:justify-end'), 'sanidade: DialogFooter é flex-row no sm+ (o wrap entra por cima sem mudar a ui/)');

  // o diálogo pede o dicionário nos pontos certos
  assert(dlg.includes('t("upd.downloadedToast")'), 'toast pós-download via t()');
  assert(dlg.includes('t("upd.noWipe")') && dlg.includes('t("upd.noWipeNote")'), 'dica "sem desinstalar" via t()');
  assert(dlg.includes('t("upd.linkCopied")') && dlg.includes('t("upd.copyLink")'), 'botão Copiar + toast via t()');
}

/* ======================= C5 — LIMITES E TERRITÓRIO ======================= */

hr('C5 — limites: desenho da designação honrado, território irmão intocado');
{
  const mainSrc3 = src('desktop/main.js');
  // (a) quitAndInstall segue PRIMÁRIO — a designação manda fallback, não troca
  assert(/autoUpdater\.quitAndInstall\(false, true\);/.test(mainSrc3), 'quitAndInstall(false, true) INTACTO como caminho primário (fallback não o substitui)');
  // (b) o fallback pedido, na forma pedida
  assert(/app\.relaunch\(\)/.test(mainSrc3) && /app\.exit\(0\)/.test(mainSrc3), 'fallback = app.relaunch() + app.exit(0) (a forma exata da designação)');
  const gi = mainSrc3.indexOf('installUpdateWithFallback');
  assert(gi > 0 && mainSrc3.indexOf('updateInstallGuard = setTimeout', gi) > 0, 'guard mora DENTRO do install com fallback (não vaza pra fora)');
  // (c) caminho de falha t6/P0-c preservado palavra por palavra
  assert(/if \(win && !win\.isDestroyed\(\)\) win\.webContents\.send\("startup-update-failed", \{\}\);/.test(mainSrc3), 'envio de startup-update-failed preservado no catch (t6/P0-c)');
  assert(mainSrc3.includes('startupFlow = false;'), 'startupFlow = false preservado no catch');
  // (d) consentimento intocado: o boot continua sem baixar nada sozinho
  const boot = mainSrc3.slice(mainSrc3.indexOf('async function startupAutoUpdate'));
  assert(!/downloadUpdate\(\)/.test(boot.slice(0, boot.indexOf('\nfunction '))), 'boot NÃO baixa update (consentimento t6/P0-a intacto)');
  // (e) território irmão: o copiloto não ganhou timers (a needle t53 segue contando 2)
  const agent = src('src/lib/agent/agentRuntime.ts');
  assert((agent.match(/setTimeout/g) || []).length === 2, `agentRuntime segue com setTimeout=2 (t11/t21) — meu timer ficou no overlay/main (${(agent.match(/setTimeout/g) || []).length})`);
  // (f) a prova nova está na whitelist do .gitignore (lição t48)
  const gi2 = src('.gitignore');
  assert(gi2.includes('!/scripts/verify-t58-update-bugs.mjs'), 'verify-t58-update-bugs.mjs na whitelist do .gitignore');
  assert(!/process\.exit\(/.test(src('scripts/verify-t58-update-bugs.mjs')), 'a prova usa process.exitCode (nunca process.exit — o finally sempre limpa)');
}

/* ============================ resultado ============================ */

hr(`RESULTADO: ${checks - failures.length}/${checks} asserções`);
if (failures.length > 0) {
  console.log('FALHAS:');
  failures.forEach((f) => console.log(`  ✗ ${f}`));
  process.exitCode = 1;
} else {
  console.log('T58 UPDATE BUGS verificado — o app renasce sozinho: guard real provado em Node com');
  console.log('electron falso, telemetria JSONL escrita pela própria main, overlay com fuga sempre');
  console.log('visível + timeout de 30s, diálogo com flex-wrap e os 4 textos no dicionário nos 3 idiomas.');
}
