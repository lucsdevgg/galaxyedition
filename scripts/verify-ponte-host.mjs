#!/usr/bin/env node
/**
 * GalaxyCut AI — [t28-c/C2] Verificação reproduzível do POLL-HOST da ponte
 * (o lado main do transporte — lib pura que dirige o relayClient do A3).
 *
 * O líder (e qualquer um com o clone) reexecuta:
 *
 *     node scripts/verify-ponte-host.mjs
 *
 * Comportamental com fetchImpl STUBADO e sleep em PORTÃO determinístico
 * (zero rede, zero espera real — a lib não tem timers próprios):
 *   M — compilação da cadeia viva (pollHost → relayClient → protocol)
 *   H — host: ciclo step→comando→postResult→dorme; stop gracioso entre
 *       comandos; 401 terminal; executeCommand que lança → erro honesto;
 *       onLink com bug não mata o transporte; idempotência do start
 *   D — disciplina: zero timers/Electron/DOM/storage; L1 === explícito
 *   S — superfície e estado inicial honesto
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

/* ---------------- mini-framework (molde verify-ponte-relay.mjs) ---------- */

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

function hr(title) {
  const line = '='.repeat(68);
  console.log(`\n${line}\n${title}\n${line}`);
}

/* ---------------- compilação da cadeia (L1: SEM --strict) ----------------- */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t28hverify-'));
process.on('exit', () => {
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {
    /* melhor esforço */
  }
});

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    // o host puxa relayClient → protocol → toolsRegistry/projectContextBuilder:
    // o MESMO grafo que o seed do commit 3 e o artefato do main consomem.
    path.join('src', 'lib', 'agent', 'ponte', 'pollHost.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

function strippedSource(relPath) {
  const src = fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/* ---------------- fetch stub (molde relay) + portão de sleep ------------- */

function makeFetch(script) {
  const calls = [];
  let i = 0;
  const impl = async (url, init) => {
    calls.push({ url, init, index: calls.length });
    const step = script[Math.min(i, script.length - 1)];
    i += 1;
    const result = typeof step === 'function' ? step(url, init) : step;
    if (result instanceof Error) throw result;
    if (result === undefined) throw new Error('script de fetch esgotado');
    return result;
  };
  return { impl, calls };
}

const RESP = (status, body) => ({
  status,
  json: async () => body,
});

/** Sleep em PORTÃO: cada chamada fica pendente até o teste liberar. */
function makeSleepGate() {
  const entries = [];
  const impl = (ms) =>
    new Promise((resolve) => {
      entries.push({ ms, resolve });
    });
  return {
    impl,
    entries,
    release: () => {
      const e = entries.shift();
      if (e) e.resolve();
    },
    pending: () => entries.length,
  };
}

/** Espera determinística por uma condição (microtasks; a prova pode). */
async function waitFor(pred, label) {
  for (let i = 0; i < 500; i++) {
    if (pred()) return true;
    await new Promise((r) => setImmediate(r));
  }
  throw new Error(`timeout esperando: ${label}`);
}

const tick = () => new Promise((r) => setImmediate(r));

/* --------------------------------- main --------------------------------- */

async function main() {
  console.log('[t28-verify] GalaxyCut AI — verificação do POLL-HOST da ponte (commit 2)');
  const ms = compileChain();
  console.log(`[t28-verify] cadeia compilada em ${tmp} (${ms} ms, SEM --strict)`);

  const req = createRequire(import.meta.url);
  const candidates = [
    path.join(tmp, 'ponte', 'pollHost.js'),
    path.join(tmp, 'agent', 'ponte', 'pollHost.js'),
    path.join(tmp, 'src', 'lib', 'agent', 'ponte', 'pollHost.js'),
  ];
  const compiledPath = candidates.find((p) => fs.existsSync(p));
  assert(compiledPath !== undefined, 'M1 loader resiliente: pollHost.js compilado encontrado (L2, molde 1405475)');
  const H = req(compiledPath);
  const relayCandidates = [
    path.join(tmp, 'ponte', 'relayClient.js'),
    path.join(tmp, 'agent', 'ponte', 'relayClient.js'),
  ];
  assert(relayCandidates.some((p) => fs.existsSync(p)), 'M2 cadeia viva: relayClient.js no mesmo compilado (o host dirige o motor do A3)');
  const protCandidates = [
    path.join(tmp, 'ponte', 'protocol.js'),
    path.join(tmp, 'agent', 'ponte', 'protocol.js'),
  ];
  assert(protCandidates.some((p) => fs.existsSync(p)), 'M3 cadeia viva: protocol.js no mesmo compilado (payload §13/resultPayload)');

  const RELAY = 'https://relay-da-casa.vercel.app/';
  const TOKEN = 'gcpt_host_verify_2ab7';

  /* ---------------- S — superfície + estado inicial ---------------------- */

  hr('S — superfície e estado inicial honesto');

  assert(typeof H.createPontePollHost === 'function', 'S1 exporta createPontePollHost (a fábrica do host)');
  assert(H.PONTE_HOST_MIN_WAIT_MS === 250, 'S2 PONTE_HOST_MIN_WAIT_MS = 250 (o mesmo piso do renderer da t30)');

  const fxS = makeFetch([]);
  const gateS = makeSleepGate();
  const hostS = H.createPontePollHost({
    relayUrl: RELAY,
    agentToken: TOKEN,
    fetchImpl: fxS.impl,
    executeCommand: async () => ({ id: 0, ok: true }),
    sleep: gateS.impl,
  });
  const s0 = hostS.snapshot();
  assert(s0.running === false && s0.halted === false, 'S3 nasce PARADO: running=false, halted=false (nada polla sem start)');
  assert(s0.polls === 0 && s0.dispatched === 0, 'S4 contadores nascem zerados (transporte e execução separados)');
  assert(s0.link.status === 'nunca_conectou' && s0.link.cursor === null, 'S5 link inicial é o snapshot REAL do poller (nunca_conectou, cursor null)');
  assert(s0.lastError === null, 'S6 lastError nasce limpo');

  /* ---------------- H — o ciclo do host ---------------------------------- */

  hr('H — ciclo: step → comando → postResult → dorme a cadência da lib');

  const executed = [];
  const postedBodies = [];
  const links = [];
  // captura os POSTs de result (posição de função no script)
  const fxC2 = makeFetch([
    RESP(200, { ok: true, commands: [], nextCursor: 10, fresh: true, skipped: 2, pollMs: 1500 }),
    RESP(200, {
      ok: true,
      commands: [{ id: 11, action: 'timeline_remove_silences', args: { threshold_db: -35 }, ts: 1792500000000 }],
      nextCursor: 11,
      pollMs: 1500,
    }),
    (url, init) => {
      postedBodies.push({ url, init });
      return RESP(200, { ok: true });
    },
    RESP(200, { ok: true, commands: [], nextCursor: 11, pollMs: 1500 }),
    RESP(200, { ok: true, commands: [], nextCursor: 11, pollMs: 1500 }),
  ]);
  const gateC = makeSleepGate();
  const hostC = H.createPontePollHost({
    relayUrl: RELAY,
    agentToken: TOKEN,
    fetchImpl: fxC2.impl,
    executeCommand: async (cmd) => {
      executed.push(cmd);
      return { id: cmd.id, ok: true, data: { done: true } };
    },
    onLink: (snap) => links.push(snap),
    sleep: gateC.impl,
  });

  const st = hostC.start();
  assert(st.started === true, 'H1 start liga o loop (started=true)');

  await waitFor(() => gateC.pending() > 0, 'primeiro sleep após fresh poll');
  assert(fxC2.calls[0].url === 'https://relay-da-casa.vercel.app/api/ponte/poll', 'H2 primeiro poll SEM cursor (fresh P13 — herdado do motor, provado pelo caminho do host)');
  assert(hostC.snapshot().polls === 1, 'H3 um step executado (polls=1)');
  assert(links.length === 1 && links[0].freshSkipped === 2, 'H4 onLink recebeu o snapshot com fresh/skipped REAIS (o painel lê o transporte)');
  assert(executed.length === 0, 'H5 fresh: backlog PULADO, zero execuções (P13 pelo caminho do host)');

  gateC.release();
  await waitFor(() => executed.length === 1, 'comando executado após liberar o sleep');
  assert(
    executed[0].id === 11 && executed[0].action === 'timeline_remove_silences' && executed[0].args.threshold_db === -35,
    'H6 comando entregue ÍNTEGRO ao executeCommand (id/action/args sem toque)'
  );
  await waitFor(() => gateC.pending() > 0, 'sleep após o comando');
  const post = postedBodies[0];
  assert(post !== undefined && post.url.endsWith('/api/ponte/result') && post.init.method === 'POST', 'H7 resultado postado ANTES do próximo poll (POST /api/ponte/result, U3-U5 pelo caminho do host)');
  const body = JSON.parse(post.init.body);
  assert(body.id === 11 && body.ok === true, 'H8 corpo do result no formato §13 (id + ok)');
  assert(hostC.snapshot().dispatched === 1, 'H9 dispatched conta a execução REAL (1)');
  assert(gateC.entries[0].ms === 1500, 'H10 dorme o waitMs da LIB (1500 — a cadência é do motor, o host obedece)');

  hostC.stop();
  gateC.release();
  await hostC.done;
  assert(hostC.snapshot().running === false && hostC.snapshot().halted === false, 'H11 stop() gracioso: loop termina sem halt');

  /* ---------------- H — stop ENTRE comandos da mesma leva ----------------- */

  hr('H — stop gracioso ENTRE comandos (o em curso termina; o próximo espera o lease)');

  const executed2 = [];
  const posts2 = [];
  const fxG = makeFetch([
    RESP(200, {
      ok: true,
      commands: [
        { id: 21, action: 'ponte_ping', args: {} },
        { id: 22, action: 'ponte_ping', args: {} },
      ],
      nextCursor: 22,
      pollMs: 1500,
    }),
    (url, init) => {
      posts2.push({ url, init });
      return RESP(200, { ok: true });
    },
  ]);
  const gateG = makeSleepGate();
  const hostG = H.createPontePollHost({
    relayUrl: RELAY,
    agentToken: TOKEN,
    fetchImpl: fxG.impl,
    executeCommand: async (cmd) => {
      executed2.push(cmd);
      hostG.stop(); // o usuário freou DURANTE o primeiro comando
      return { id: cmd.id, ok: true, data: 'pong' };
    },
    sleep: gateG.impl,
  });
  hostG.start();
  await hostG.done;
  assert(executed2.length === 1 && executed2[0].id === 21, 'H12 comando EM CURSO termina (id 21 executado); o 22 é PULADO');
  assert(posts2.length === 1 && JSON.parse(posts2[0].init.body).id === 21, 'H13 o resultado do comando em curso É postado (nada executado fica sem resposta)');
  assert(hostG.snapshot().dispatched === 1, 'H14 dispatched=1 (só o que rodou de verdade)');
  assert(gateG.pending() === 0, 'H15 parada durante a leva NÃO dorme (sai limpo, sem coreografia)');

  /* ---------------- H — 401 terminal (P11) ------------------------------- */

  hr('H — 401 PÓS-contato: pareamento morto é TERMINAL');

  // [t47] o 401 que mata na hora é o que vem DEPOIS de um contato real —
  // o script dá um poll vivo primeiro (o cenário P11: usuário
  // desemparelhou um pareamento que FUNCIONAVA).
  const fx401 = makeFetch([
    RESP(200, { ok: true, commands: [], nextCursor: 1, pollMs: 1500 }),
    RESP(401, { ok: false, error: 'Não autorizado' }),
  ]);
  const gate401 = makeSleepGate();
  const host401 = H.createPontePollHost({
    relayUrl: RELAY,
    agentToken: TOKEN,
    fetchImpl: fx401.impl,
    executeCommand: async () => ({ id: 0, ok: true }),
    sleep: gate401.impl,
  });
  host401.start();
  await waitFor(() => gate401.pending() > 0, 'sono do 1º step (contato)');
  gate401.release(); // o 401 chega no step seguinte
  await host401.done;
  const s401 = host401.snapshot();
  assert(s401.halted === true && s401.running === false, 'H16 401 pós-contato: halted=true, running=false (desemparelhar mata na hora — P11)');
  assert(gate401.pending() === 0, 'H17 sem coreografia extra: um sono (o do contato), o 401 saiu no próprio step');
  const fetchesBefore = fx401.calls.length;
  await tick();
  assert(fx401.calls.length === fetchesBefore, 'H18 pós-halt: rede CONGELADA (token morto não polla)');
  const retry = host401.start();
  assert(retry.started === false && retry.reason === 'halted', 'H19 start() após halted: recusa honesta com motivo (token novo = host novo)');

  /* ------------- H2 — 401 PRÉ-contato: janela do race (t47) --------------- */

  hr('H2 — 401 pré-contato: a janela respira, depois mata (t47 — race do 1º poll)');

  // host NOVO tomando 401 no 1º poll (o /pair ainda pousando no banco do
  // relay): dentro da janela o host segue VIVO re-tentando; esgotada a
  // janela sem contato, halt honesto.
  let fakeNowH2 = 500;
  const fxH2 = makeFetch([RESP(401, { ok: false, error: 'Não autorizado' })]);
  const gateH2 = makeSleepGate();
  const hostH2 = H.createPontePollHost({
    relayUrl: RELAY,
    agentToken: TOKEN,
    fetchImpl: fxH2.impl,
    executeCommand: async () => ({ id: 0, ok: true }),
    sleep: gateH2.impl,
    now: () => fakeNowH2,
  });
  hostH2.start();
  await waitFor(() => gateH2.pending() > 0, 'sono do step 1 (401 dentro da janela)');
  gateH2.release(); // step 2 (401 dentro da janela)
  await waitFor(() => gateH2.pending() > 0, 'sono do step 2');
  const sH2a = hostH2.snapshot();
  assert(
    sH2a.halted === false && sH2a.running === true,
    'H2.1 401 pré-contato dentro da janela: host VIVO re-tentando (o race do 1º poll não mata mais na hora)',
  );
  assert(fxH2.calls.length >= 2, 'H2.2 re-tentou o poll (rede não congelada durante a janela)');
  gateH2.release(); // step 3 (ainda dentro)
  await waitFor(() => gateH2.pending() > 0, 'sono do step 3');
  fakeNowH2 += 61_000; // janela esgotada SEM contato nenhum
  gateH2.release(); // step 4: o 401 agora é terminal
  await hostH2.done;
  const sH2b = hostH2.snapshot();
  assert(
    sH2b.halted === true && sH2b.running === false,
    'H2.3 janela esgotada sem contato: halted terminal (canal que nunca nasceu é pareamento morto)',
  );
  const callsH2 = fxH2.calls.length;
  await tick();
  assert(fxH2.calls.length === callsH2, 'H2.4 pós-halt: rede CONGELADA');

  /* ---------------- H — start idempotente -------------------------------- */

  hr('H — start idempotente (um só loop por host)');

  const fxI = makeFetch([RESP(200, { ok: true, commands: [], nextCursor: 1, pollMs: 1500 })]);
  const gateI = makeSleepGate();
  const hostI = H.createPontePollHost({
    relayUrl: RELAY,
    agentToken: TOKEN,
    fetchImpl: fxI.impl,
    executeCommand: async () => ({ id: 0, ok: true }),
    sleep: gateI.impl,
  });
  hostI.start();
  const second = hostI.start();
  assert(second.started === false && second.reason === 'already-running', 'H20 segundo start: recusa com motivo (already-running)');
  await waitFor(() => gateI.pending() > 0, 'sleep do primeiro ciclo');
  gateI.release();
  await waitFor(() => gateI.pending() > 0, 'sleep do segundo ciclo');
  gateI.release();
  await waitFor(() => gateI.pending() > 0, 'sleep do terceiro ciclo');
  assert(hostI.snapshot().polls === 3, 'H21 UM loop só: 3 steps = 3 sleeps (o segundo start não abriu corrente paralela)');
  hostI.stop();
  gateI.release();
  await hostI.done;

  /* ---------------- H — executeCommand que LANÇA -------------------------- */

  hr('H — executeCommand que lança: erro honesto §13, transporte segue');

  const postsE = [];
  const fxE = makeFetch([
    RESP(200, { ok: true, commands: [{ id: 31, action: 'ponte_ping', args: {} }], nextCursor: 31, pollMs: 1500 }),
    (url, init) => {
      postsE.push({ url, init });
      return RESP(200, { ok: true });
    },
    RESP(200, { ok: true, commands: [], nextCursor: 31, pollMs: 1500 }),
    RESP(200, { ok: true, commands: [], nextCursor: 31, pollMs: 1500 }),
  ]);
  const gateE = makeSleepGate();
  const hostE = H.createPontePollHost({
    relayUrl: RELAY,
    agentToken: TOKEN,
    fetchImpl: fxE.impl,
    executeCommand: async () => {
      throw new Error('renderer evaporou no meio do IPC');
    },
    sleep: gateE.impl,
  });
  hostE.start();
  await waitFor(() => gateE.pending() > 0, 'sleep após comando que lançou');
  const bodyE = postsE[0] ? JSON.parse(postsE[0].init.body) : null;
  assert(bodyE !== null && bodyE.ok === false && String(bodyE.error).includes('falha do host'), 'H22 throw vira payload §13 ok:false com o motivo (nunca silêncio pro relay)');
  assert(hostE.snapshot().running === true, 'H23 o transporte SOBREVIVE ao executeCommand quebrado (loop segue)');
  hostE.stop();
  gateE.release();
  await hostE.done;

  /* ---------------- H — onLink com bug não mata --------------------------- */

  hr('H — onLink com bug: convidado, não dono (molde subscribe t20)');

  const fxL = makeFetch([RESP(200, { ok: true, commands: [], nextCursor: 1, pollMs: 1500 })]);
  const gateL = makeSleepGate();
  const hostL = H.createPontePollHost({
    relayUrl: RELAY,
    agentToken: TOKEN,
    fetchImpl: fxL.impl,
    executeCommand: async () => ({ id: 0, ok: true }),
    onLink: () => {
      throw new Error('painel explodiu');
    },
    sleep: gateL.impl,
  });
  hostL.start();
  await waitFor(() => gateL.pending() > 0, 'primeiro sleep com observer quebrado');
  const sL = hostL.snapshot();
  assert(sL.running === true && sL.polls === 1, 'H24 loop vivo apesar do observer lançando a cada step');
  assert(sL.lastError !== null && sL.lastError.includes('onLink falhou'), 'H25 lastError registra o defeito da BORDA (visível, não fatal)');
  hostL.stop();
  gateL.release();
  await hostL.done;

  /* ---------------- D — disciplina de código ------------------------------ */

  hr('D — disciplina: zero timers/Electron/DOM; L1 === explícito; imports únicos');

  const src = strippedSource('src/lib/agent/ponte/pollHost.ts');
  assert(/\bsetTimeout\b|\bsetInterval\b/.test(src) !== true, 'D1 zero setTimeout/setInterval: o host NUNCA dorme sozinho — sleep INJETADO (a cadência é do main/prova)');
  assert(/window\.|document\.|localStorage|sessionStorage/.test(src) !== true, 'D2 zero DOM/storage (Node puro — o main consome)');
  assert(/\belectron\b/i.test(src) !== true, 'D3 zero Electron na lib (o wire IPC vive no desktop/main.js — commit 3)');
  assert(/=== true|!== true/.test(src) === true, 'D4 L1 aplicada: === true/!== true explícitos presentes');
  assert(/!\s*[a-zA-Z_]+\.(ok|posted|halted|rotated|running)\b/.test(src) !== true, 'D5 L1: zero negação nua em discriminante booleano (código despido de comentário)');
  const importBlock = src.match(/^import[\s\S]*?from\s+'[^']+';/gm) ?? [];
  const importSources = importBlock.map((b) => (b.match(/from\s+'([^']+)'/) ?? ['', ''])[1]).join(',');
  assert(
    importSources === './relayClient,./protocol' || importSources === './relayClient',
    `D6 imports APENAS do núcleo da ponte (./relayClient [+./protocol] — zero dependência de runtime alheio; recebi: ${importSources})`
  );

  /* ---------------- RESUMO -------------------------------------------------- */

  hr(`RESUMO — ${checks} asserções`);
  if (failures.length > 0) {
    console.log(`✗ ${failures.length} FALHA(S):`);
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
  console.log(`✓ TODAS ${checks} asserções verdes — node scripts/verify-ponte-host.mjs reproduz isto`);
  process.exit(0);
}

main().catch((e) => {
  console.error('ERRO FATAL:', e);
  process.exit(1);
});
