#!/usr/bin/env node
/**
 * GalaxyCut AI — [t30/P2] Verificação reproduzível do RELAY-CLIENT da ponte.
 *
 * O líder (e qualquer um com o clone) reexecuta:
 *
 *     node scripts/verify-ponte-relay.mjs
 *
 * Comportamental com fetchImpl STUBADO (zero rede, zero timers reais — a lib
 * não tem nenhum: o host dirige a cadência via waitMs):
 *   P — poll de SAÍDA: fresh/cursor (P13), entrega de comandos, janela viva
 *   Q — cadência adaptativa (1,5s → 5s após 20 vazios; relay negocia pollMs)
 *   B — offline honesto (backoff 5s, P12) + revogação 401 (P11, halted)
 *   U — resultados não-confirmados: fila bounded, flush antes do poll, idempotente
 *   J — escritor de auditoria: rotação por tamanho, token NUNCA
 *   D — disciplina: zero timers/rede/storage no código; L1 === explícito
 *   M — compilação SEM --strict + loader resiliente (L1/L2, molde 1405475)
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

/* ---------------- mini-framework (molde verify-ponte-protocol.mjs) ---------- */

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

/* ---------------- compilação da cadeia mínima (L1: SEM --strict) ------------- */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t30rverify-'));

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'ponte', 'relayClient.ts'),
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

/* ---------------- fetch stub — registra TUDO, rede ZERO ---------------------- */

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
  return { impl, calls, reset: () => { i = 0; }, used: () => i };
}

const RESP = (status, body) => ({
  status,
  json: async () => body,
});

/* --------------------------------- main ------------------------------------- */

async function main() {
  console.log('[t30-verify] GalaxyCut AI — verificação do RELAY-CLIENT da ponte (commit 2)');
  const ms = compileChain();
  console.log(`[t30-verify] cadeia mínima compilada em ${tmp} (${ms} ms, SEM --strict)`);

  const req = createRequire(import.meta.url);
  const candidates = [
    path.join(tmp, 'ponte', 'relayClient.js'),
    path.join(tmp, 'agent', 'ponte', 'relayClient.js'),
    path.join(tmp, 'src', 'lib', 'agent', 'ponte', 'relayClient.js'),
  ];
  const compiledPath = candidates.find((p) => fs.existsSync(p));
  assert(compiledPath !== undefined, 'M1 loader resiliente: relayClient.js compilado encontrado (L2, molde 1405475)');
  const C = req(compiledPath);
  const protCandidates = [
    path.join(tmp, 'ponte', 'protocol.js'),
    path.join(tmp, 'agent', 'ponte', 'protocol.js'),
  ];
  assert(protCandidates.some((p) => fs.existsSync(p)), 'M2 cadeia viva: protocol.js no mesmo compilado (o poller consome o protocolo)');
  const P = req(protCandidates.find((p) => fs.existsSync(p)));

  const RELAY = 'https://relay-da-casa.vercel.app/';
  const TOKEN = 'gcpt_agente_local_9f1c';

  /* ---------------- P — POLL DE SAÍDA (fresh/cursor/entrega) ---------------- */

  hr('P — poll de SAÍDA: fresh (P13), cursor, entrega de comandos');

  const scriptP = [
    RESP(200, { ok: true, commands: [], nextCursor: 42, fresh: true, pollMs: 1500, skipped: 3 }),
    RESP(200, { ok: true, commands: [{ id: 43, action: 'timeline_remove_silences', args: { threshold_db: -35 }, ts: 1792460000000 }], nextCursor: 43, pollMs: 1500 }),
  ];
  const fx = makeFetch(scriptP);
  let clock = 1_000_000;
  const poller = C.createPontePoller({ relayUrl: RELAY, agentToken: TOKEN, fetchImpl: fx.impl, now: () => clock });

  let s0 = poller.snapshot();
  assert(s0.status === 'nunca_conectou' && s0.cursor === null && s0.pollMs === C.PONTE_POLL_FAST_MS, 'P1 estado nasce honesto: nunca_conectou, cursor null, cadência rápida');

  const o1 = await poller.step();
  assert(o1.halted === false && o1.commands.length === 0, 'P2 primeiro poll: zero comandos executados no fresh (backlog PULADO, não executado)');
  assert(fx.calls[0].url === 'https://relay-da-casa.vercel.app/api/ponte/poll', 'P3 primeiro poll SEM ?cursor= (fresh, P13) e URL higienizada (sem barra extra)');
  assert(fx.calls[0].init.headers['x-ponte-token'] === TOKEN, 'P4 header x-ponte-token presente (contrato do original)');
  let snap = poller.snapshot();
  assert(snap.cursor === 42 && snap.freshSkipped === 3, 'P5 fresh: cursor salta pro nextCursor e o relay informa 3 descartados (P13 com N REAL)');
  assert(snap.status === 'conectado' && snap.lastSeenMs === clock, 'P6 contato real: status conectado + lastSeen do relógio injetado (luz verde tem base verdadeira)');

  const o2 = await poller.step();
  assert(fx.calls[1].url.includes('/api/ponte/poll?cursor=42'), 'P7 segundo poll carrega ?cursor=42 (não re-recebe o que já viu)');
  assert(o2.commands.length === 1 && o2.commands[0].id === 43 && o2.commands[0].action === 'timeline_remove_silences' && o2.commands[0].args.threshold_db === -35 && o2.commands[0].ts === 1792460000000, 'P8 comando entregue intacto (id/action/args/ts atravessam sem toque)');

  /* fresh sem skipped: null honesto, nunca 0 chutado */
  const fxP9 = makeFetch([
    RESP(200, { ok: true, commands: [], nextCursor: 7, fresh: true }),
  ]);
  const p9 = C.createPontePoller({ relayUrl: RELAY, agentToken: TOKEN, fetchImpl: fxP9.impl, now: () => 1 });
  await p9.step();
  assert(p9.snapshot().freshSkipped === null, 'P9 relay sem contador de descartes: null honesto (a lib NÃO inventa o N)');

  /* body sem ok:true → offline honesto, não crash */
  const fxP10 = makeFetch([RESP(200, { nope: true })]);
  const p10 = C.createPontePoller({ relayUrl: RELAY, agentToken: TOKEN, fetchImpl: fxP10.impl, now: () => 1 });
  const o10 = await p10.step();
  assert(o10.snapshot.status === 'desconectado' && o10.waitMs === C.PONTE_BACKOFF_MS, 'P10 corpo sem ok: offline honesto com backoff (nunca "conectado" por otimismo)');

  /* ---------------- Q — CADÊNCIA ADAPTATIVA --------------------------------- */

  hr('Q — cadência: 1,5 s com fluxo → 5 s em repouso → volta com comando');

  const vazio = RESP(200, { ok: true, commands: [], nextCursor: 1, pollMs: 1500 });
  const comCmd = RESP(200, { ok: true, commands: [{ id: 2, action: 'ponte_ping', args: {} }], nextCursor: 2, pollMs: 1500 });
  const fxQ = makeFetch([
    ...Array(20).fill(vazio),
    RESP(200, { ok: true, commands: [], nextCursor: 1, pollMs: 1500 }), // 21º vazio
    comCmd,
    RESP(200, { ok: true, commands: [], nextCursor: 3, pollMs: 2500 }), // servidor negocia 2500
  ]);
  const q = C.createPontePoller({ relayUrl: RELAY, agentToken: TOKEN, fetchImpl: fxQ.impl, now: () => 1 });
  let last;
  for (let i = 0; i < 21; i++) last = await q.step();
  assert(last.waitMs === C.PONTE_POLL_SLOW_MS && q.snapshot().pollMs === C.PONTE_POLL_SLOW_MS, 'Q1 21 polls vazios: recua para 5 s (repouso, §4.1)');
  assert(q.snapshot().emptyPolls === 21, 'Q2 contador de vazios honesto (21, não resetado por baixo da mesa)');
  const oq22 = await q.step();
  assert(oq22.waitMs === C.PONTE_POLL_FAST_MS && q.snapshot().emptyPolls === 0, 'Q3 comando chega: cadência volta a 1,5 s e o contador zera');
  await q.step();
  assert(q.snapshot().pollMs === 2500, 'Q4 relay negocia pollMs=2500: a casa honra o que o relay pede (contrato do original)');

  /* ---------------- B — OFFLINE/BACKOFF/REVOGAÇÃO --------------------------- */

  hr('B — offline honesto (P12) e revogação 401 (P11)');

  const fxB = makeFetch([
    new Error(`ECONNREFURED ao alcancar ${TOKEN}/api`), // erro carregando o token à revelia
    RESP(200, { ok: true, commands: [], nextCursor: 5, pollMs: 1500 }),
    RESP(401, { ok: false, error: 'Não autorizado' }),
  ]);
  const b = C.createPontePoller({ relayUrl: RELAY, agentToken: TOKEN, fetchImpl: fxB.impl, now: () => 2 });
  const ob1 = await b.step();
  assert(ob1.snapshot.status === 'desconectado' && ob1.waitMs === C.PONTE_BACKOFF_MS, 'B1 rede fora: desconectado + religando em 5 s (badge honesto, P12)');
  assert(ob1.snapshot.lastError.includes('«token»') === true && ob1.snapshot.lastError.includes(TOKEN) !== true, 'B2 erro com o token embutido: REDACTED antes de expor (camada 5 em dobro)');
  const ob2 = await b.step();
  assert(ob2.snapshot.status === 'conectado' && ob2.snapshot.lastError === null, 'B3 recuperação: conectado de novo e o erro velho APAGA (não colecionamos medo passado)');
  const ob3 = await b.step();
  assert(ob3.snapshot.status === 'revogado' && ob3.halted === true, 'B4 401 no poll: revogado + halted=true (desemparelhar mata na hora — P11)');
  const fetchesBefore = fxB.calls.length;
  const ob4 = await b.step();
  assert(ob4.halted === true && fxB.calls.length === fetchesBefore, 'B5 pós-revogação: step NÃO toca a rede de novo (pareamento morto não polla)');

  const fx500 = makeFetch([RESP(500, { ok: false })]);
  const b5 = C.createPontePoller({ relayUrl: RELAY, agentToken: TOKEN, fetchImpl: fx500.impl, now: () => 3 });
  const o500 = await b5.step();
  assert(o500.snapshot.status === 'desconectado' && o500.snapshot.lastError.includes('500'), 'B6 5xx: offline honesto com o código visível');

  /* ---------------- B2 — 401 PRÉ-contato: janela do race do 1º poll (t47) --- */

  hr('B2 — 401 pré-contato: tolerância do race do 1º poll (t47 — achado de campo 23/10)');

  assert(
    typeof C.PONTE_UNAUTH_GRACE_MS === 'number' && C.PONTE_UNAUTH_GRACE_MS === 60_000,
    'B2.1 janela exportada: 60 s (o /pair pousa no Firebase em ~2,3 s — sobra margem de sobra)',
  );

  // poller NOVO (nunca contato) tomando 401: NÃO é terminal — o /pair pode
  // estar pousando no banco do relay (o race que matava a v1.5.2)
  let fakeNow = 1_000;
  const fxR = makeFetch([RESP(401, { ok: false, error: 'Não autorizado' })]);
  const gr1 = C.createPontePoller({ relayUrl: RELAY, agentToken: TOKEN, fetchImpl: fxR.impl, now: () => fakeNow });
  const or1 = await gr1.step();
  assert(
    or1.halted === false && or1.snapshot.status === 'desconectado' && or1.waitMs === C.PONTE_BACKOFF_MS,
    'B2.2 401 pré-contato DENTRO da janela: NÃO terminal — desconectado + backoff 5 s (o /pair pode estar pousando)',
  );
  assert(
    or1.snapshot.lastError !== null && or1.snapshot.lastError.includes('registrou') === true,
    'B2.3 erro honesto: diz que o registro está pendente (não acusa revogação à toa)',
  );
  await gr1.step();
  await gr1.step();
  assert(fxR.calls.length === 3, 'B2.4 dentro da janela CONTINUA pollando (3 tentativas — rede não congelada)');

  // janela esgotada SEM contato nenhum: aí sim revogado (canal que nunca nasceu)
  fakeNow += C.PONTE_UNAUTH_GRACE_MS + 1;
  const or4 = await gr1.step();
  assert(
    or4.halted === true && or4.snapshot.status === 'revogado',
    'B2.5 janela esgotada sem contato: revogado TERMINAL (pareamento morto de verdade)',
  );
  const callsAtHalt = fxR.calls.length;
  await gr1.step();
  assert(fxR.calls.length === callsAtHalt, 'B2.6 pós-halt: rede CONGELADA (token morto não polla)');

  // contato real zera a janela: 401 depois de conectado é revogação NA HORA (P11 intocado)
  fakeNow = 10_000;
  const fxR2 = makeFetch([
    RESP(401, { ok: false, error: 'Não autorizado' }), // 1º poll: /pair pousando
    RESP(200, { ok: true, commands: [], nextCursor: 1, pollMs: 1500 }), // /pair pousou
    RESP(401, { ok: false, error: 'Não autorizado' }), // usuário desemparelhou de verdade
  ]);
  const gr2 = C.createPontePoller({ relayUrl: RELAY, agentToken: TOKEN, fetchImpl: fxR2.impl, now: () => fakeNow });
  const c1 = await gr2.step();
  assert(c1.halted === false, 'B2.7 race vivo: 1º 401 tolerado (era o /pair pousando)');
  fakeNow += 5_000;
  const c2 = await gr2.step();
  assert(c2.snapshot.status === 'conectado', 'B2.8 /pair pousou: contato real, conectado (a luz acende)');
  fakeNow += C.PONTE_UNAUTH_GRACE_MS + 10_000; // janela inteira passou — irrelevante pós-contato
  const c3 = await gr2.step();
  assert(
    c3.halted === true && c3.snapshot.status === 'revogado',
    'B2.9 401 PÓS-contato: terminal NA HORA, janela não protege revogação real (P11 intocado)',
  );

  /* ---------------- U — RESULTADOS NÃO-CONFIRMADOS -------------------------- */

  hr('U — resultados: fila bounded, flush ANTES do poll, idempotente por id');

  // fluxo limpo: UM poller, fetch com script sequencial (post falha → flush → poll)
  const fxU = makeFetch([
    new Error('rede caiu postando result'), // post inicial: falha
    RESP(200, { ok: true }),                 // flush do pendente (POST /result)
    RESP(200, { ok: true, commands: [], nextCursor: 3, pollMs: 1500 }), // poll
  ]);
  const u = C.createPontePoller({ relayUrl: RELAY, agentToken: TOKEN, fetchImpl: fxU.impl, now: () => 4 });
  const rFail = await u.postResult({ id: 13, ok: true, data: { done: true }, durationMs: 30 });
  assert(rFail.posted === false && u.snapshot().unconfirmedResults === 1, 'U1 POST result cai: posted=false + entra na fila honesta (o relay ainda não sabe)');
  assert(fxU.calls[0].init.method === 'POST' && fxU.calls[0].url.endsWith('/api/ponte/result') && fxU.calls[0].init.headers['x-ponte-token'] === TOKEN, 'U2 contrato do result: POST /api/ponte/result + header do token (formato original)');
  const oU = await u.step();
  assert(fxU.calls.length === 3, 'U3 step com pendente: 3 chamadas na ordem (flush 1º, poll 2º)');
  assert(fxU.calls[1].url.endsWith('/api/ponte/result') && fxU.calls[2].url.includes('/api/ponte/poll'), 'U4 flush ANTES do poll: o relay recebe a resposta antes da pergunta');
  assert(oU.snapshot.unconfirmedResults === 0, 'U5 fila drenada: resultado não-confirmado chegou ao relay no próximo step');

  // idempotência por id: mesmo id 2× não duplica a fila
  const fxDup = makeFetch([new Error('sempre cai')]); // última entrada repete → sempre falha
  const ud = C.createPontePoller({ relayUrl: RELAY, agentToken: TOKEN, fetchImpl: fxDup.impl, now: () => 5 });
  await ud.postResult({ id: 77, ok: true, data: 1 });
  await ud.postResult({ id: 77, ok: true, data: 1 });
  assert(ud.snapshot().unconfirmedResults === 1, 'U6 result idêntico 2×: fila não duplica por id (reentrega do lease não vira lista infinita)');

  // fila bounded: 105 resultados sem confirmação → teto 100
  const fxBig = makeFetch([new Error('sempre cai')]);
  const big = C.createPontePoller({ relayUrl: RELAY, agentToken: TOKEN, fetchImpl: fxBig.impl, now: () => 7 });
  for (let i = 0; i < 105; i++) await big.postResult({ id: 1000 + i, ok: true, data: i });
  assert(big.snapshot().unconfirmedResults === C.PONTE_MAX_UNCONFIRMED, `U7 fila limitada a ${C.PONTE_MAX_UNCONFIRMED} (bounded: o lease do relay é quem limita a dor, não a nossa memória)`);

  // 401 no postResult: revogação imediata (não enfileira resultado de token morto)
  const fx401 = makeFetch([RESP(401, { ok: false, error: 'Não autorizado' })]);
  const u401 = C.createPontePoller({ relayUrl: RELAY, agentToken: TOKEN, fetchImpl: fx401.impl, now: () => 8 });
  const r401 = await u401.postResult({ id: 21, ok: true, data: 1 });
  assert(r401.posted === false && r401.error.includes('revogado') === true, 'U8 result 401: erro aponta a causa (revogado)');
  assert(u401.snapshot().status === 'revogado' && u401.snapshot().unconfirmedResults === 0, 'U9 401 no result: revoga o pareamento na hora e NÃO enfileira (token morto não guarda nada — P11)');

  /* ---------------- J — AUDIT WRITER (rotação por tamanho) ----------------- */

  hr('J — escritor de auditoria: rotação por tamanho, ordem correta');

  const eventos = [];
  const writer = C.createPonteAuditWriter({
    appendLine: (l) => eventos.push({ tipo: 'append', l }),
    rotate: () => eventos.push({ tipo: 'rotate' }),
    maxBytes: 200,
  });
  const linha1 = P.ponteAuditLine({ id: 1, action: 'ponte_ping', ok: true, ts: 1 });
  const r1 = writer.write(linha1);
  assert(r1.rotated === false && eventos[0].tipo === 'append', 'J1 linha normal: appenda sem rotação');
  assert(writer.bytesWritten === linha1.length + 1, 'J2 contador de bytes conta a linha + \\n (teto honesto)');
  const linhaG = P.ponteAuditLine({ id: 2, action: 'x'.repeat(150), ok: true, ts: 2 });
  const r2 = writer.write(linhaG);
  assert(r2.rotated === true, 'J3 linha que passa o teto: ROTACIONA antes de escrever (nada cresce sem limite)');
  const tipos = eventos.map((e) => e.tipo);
  assert(tipos.indexOf('rotate') < tipos.lastIndexOf('append'), 'J4 ordem da rotação: rotate() ANTES do appendLine (o host renomeia o arquivo velho primeiro)');
  assert(writer.bytesWritten === linhaG.length + 1, 'J5 contador zera na rotação e recomeça pela linha nova');

  /* ---------------- D — DISCIPLINA DE CÓDIGO -------------------------------- */

  hr('D — disciplina: zero timers/rede/storage; L1 === explícito');

  const src = strippedSource('src/lib/agent/ponte/relayClient.ts');
  assert(/\bsetTimeout\b|\bsetInterval\b/.test(src) !== true, 'D1 zero setTimeout/setInterval: a lib NUNCA dorme — o host dirige via waitMs (zero coreografia por construção)');
  assert(/localStorage|sessionStorage|document\.|window\./.test(src) !== true, 'D2 zero storage/DOM no relay-client (main/Node puro)');
  assert(/config\.now \?\?/.test(src) === true, 'D3 relógio INJETÁVEL: now ?? default (prova determinística, cadência nunca escondida)');
  assert(/=== true|!== true/.test(src) === true, 'D4 L1 aplicada: === true/!== true explícitos presentes');
  assert(/!\s*[a-zA-Z_]+\.(ok|posted|halted|rotated)\b/.test(src) !== true, 'D5 L1: zero negação nua em discriminante booleano (código despido de comentário)');
  const importBlock = src.match(/^import[\s\S]*?from\s+'[^']+';/gm) ?? [];
  const importSources = importBlock.map((b) => (b.match(/from\s+'([^']+)'/) ?? ['', ''])[1]).join(',');
  assert(importSources.includes('./protocol') === true && /netFetch|llmClient|React/.test(importSources) !== true, `D6 import único: ./protocol (zero dependência de runtime alheio — a rede é injetada; recebi: ${importSources})`);

  /* ---------------- RESUMO -------------------------------------------------- */

  hr(`RESUMO — ${checks} asserções`);
  if (failures.length > 0) {
    console.log(`✗ ${failures.length} FALHA(S):`);
    for (const f of failures) console.log(`  - ${f}`);
    cleanup();
    process.exit(1);
  }
  console.log(`✓ TODAS ${checks} asserções verdes — node scripts/verify-ponte-relay.mjs reproduz isto`);
  cleanup();
  process.exit(0);
}

function cleanup() {
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {}
}

main().catch((e) => {
  console.error('ERRO FATAL:', e);
  cleanup();
  process.exit(1);
});
