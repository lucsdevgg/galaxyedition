#!/usr/bin/env node
/**
 * GalaxyCut AI — [t28-c/C3] Verificação reproduzível do ROUND-TRIP REAL da
 * ponte em Node — o seed que alimenta o C5 (main/IPC).
 *
 * O líder (e qualquer um com o clone) reexecuta:
 *
 *     node scripts/verify-ponte-seed.mjs
 *
 * Diferente das provas irmãs (fetch stubado), esta aqui é REDE DE VERDADE:
 * um RELAY FALSO http.Server em 127.0.0.1:PORTA recebendo os HTTP reais do
 * Node, e a CADEIA REAL COMPILADA (pollHost → relayClient → protocol →
 * registry vivo + bridge) rodando o fluxo completo do C5:
 *
 *   [IA-web falso: POST /cmd] → relay fila+lease → pollHost (fetch REAL)
 *   → bridge (executor stubado — no app é o toolExecutor) → resultPayload §13
 *   → POST /result → auditoria JSONL em disco REAL (token NUNCA)
 *
 *   T — round-trip: fresh/P13, entrega, meta-ação com lista VIVA do registry,
 *       result 500 → fila não-confirmada → flush ANTES do próximo poll,
 *       lease reentregue → DEDUP do bridge (nunca dupla execução),
 *       JSONL em disco sem token, offline honesto → reconexão, 401 terminal
 *   W — WIRE ESTRUTURAL (molde t32-C4): desktop/main.js + preload.js +
 *       package.json + build-ponte-main.mjs lidos como fonte (despidos de
 *       comentário) — canais IPC da spec §2, fronteira DECLARADA (main
 *       transporta, renderer executa), artefato compilado no empacotamento
 *   M — compilação SEM --strict + loader resiliente (L1/L2)
 *
 * Escala de tempo: o sleep do seed é CAPADO em 25ms (a cadência integral
 * waitMs-é-a-lei é provada no verify-ponte-host H10; aqui o que importa é o
 * CICLO com tempos reais de lease/HTTP). O lease do relay falso é 400ms real.
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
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

async function waitFor(pred, label, ms = 4000) {
  const t0 = Date.now();
  for (;;) {
    if (pred()) return true;
    if (Date.now() - t0 > ms) throw new Error(`timeout esperando: ${label}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

/* ---------------- compilação da cadeia REAL (L1: SEM --strict) ------------ */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t28sverify-'));
const auditDir = fs.mkdtempSync(path.join(repoRoot, '.t28saudit-'));
process.on('exit', () => {
  for (const d of [tmp, auditDir]) {
    try {
      fs.rmSync(d, { recursive: true, force: true });
    } catch {
      /* melhor esforço */
    }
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
    // transporte (pollHost→relayClient→protocol) + execução (bridge) — o
    // MESMO grafo do C5; no main embarca só o de transporte (build-ponte-main)
    path.join('src', 'lib', 'agent', 'ponte', 'pollHost.ts'),
    path.join('src', 'lib', 'agent', 'ponte', 'bridge.ts'),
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

function loadCompiled(name) {
  const candidates = [
    path.join(tmp, 'agent', 'ponte', name),
    path.join(tmp, 'ponte', name),
    path.join(tmp, 'lib', 'agent', 'ponte', name),
    path.join(tmp, 'src', 'lib', 'agent', 'ponte', name),
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  return { found, req: () => createRequire(import.meta.url)(found) };
}

/* ---------------- RELAY FALSO (http real, fila+lease+seq) ---------------- */

function makeFakeRelay({ agentToken, operatorToken, leaseMs }) {
  const state = {
    seq: 0,
    queue: [],
    inflight: new Map(), // id → { cmd, leaseUntil }
    confirmed: new Set(),
    skipped: 0,
    freshDone: false,
    revoked: false,
    failNextResult: false,
    resultsById: new Map(), // id → [{ status, body }]
    polls: 0,
  };

  function readBody(req) {
    return new Promise((resolve) => {
      let raw = '';
      req.on('data', (c) => {
        raw += c;
      });
      req.on('end', () => resolve(raw));
    });
  }

  async function handler(req, res) {
    const url = String(req.url || '/');
    const token = req.headers['x-ponte-token'];
    const reply = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    // IA-web enfileira comando (token de OPERADOR — separação §7 da spec)
    if (req.method === 'POST' && url === '/api/ponte/cmd') {
      if (state.revoked === true || token !== operatorToken) return reply(401, { ok: false, error: 'token de operador inválido' });
      const body = JSON.parse((await readBody(req)) || '{}');
      if (typeof body.action !== 'string' || body.action.length === 0) {
        return reply(400, { ok: false, error: 'comando sem action' });
      }
      state.seq += 1;
      const cmd = { id: state.seq, action: body.action, args: body.args ?? {}, ts: Date.now() };
      state.queue.push(cmd);
      return reply(200, { ok: true, id: cmd.id });
    }

    // o app polla (token do AGENTE)
    if (req.method === 'GET' && url.startsWith('/api/ponte/poll')) {
      state.polls += 1;
      if (state.revoked === true || token !== agentToken) return reply(401, { ok: false, error: 'token do agente inválido' });
      if (state.freshDone !== true && url.includes('cursor=') !== true) {
        // primeiro contato: backlog PULADO, nunca executado (P13)
        state.freshDone = true;
        const dropped = state.queue.length + state.inflight.size;
        state.skipped += dropped;
        state.queue = [];
        state.inflight.clear();
        return reply(200, { ok: true, commands: [], nextCursor: state.seq, fresh: true, skipped: state.skipped, pollMs: 1500 });
      }
      state.freshDone = true;
      const now = Date.now();
      const deliver = [];
      for (const [id, entry] of state.inflight) {
        if (entry.leaseUntil < now) deliver.push(entry.cmd); // lease vencido: reentrega
      }
      while (state.queue.length > 0 && deliver.length < 10) {
        const cmd = state.queue.shift();
        state.inflight.set(cmd.id, { cmd, leaseUntil: now + leaseMs });
        deliver.push(cmd);
      }
      const maxId = deliver.length > 0 ? Math.max(...deliver.map((c) => c.id)) : state.seq;
      return reply(200, { ok: true, commands: deliver, nextCursor: maxId, pollMs: 1500 });
    }

    // o app devolve o resultado (token do AGENTE)
    if (req.method === 'POST' && url === '/api/ponte/result') {
      if (state.revoked === true || token !== agentToken) return reply(401, { ok: false, error: 'token do agente inválido' });
      const body = JSON.parse((await readBody(req)) || '{}');
      const id = typeof body.id === 'number' ? body.id : null;
      const bucket = state.resultsById.get(id) ?? [];
      if (state.failNextResult === true) {
        state.failNextResult = false;
        bucket.push({ status: 500, body });
        state.resultsById.set(id, bucket);
        return reply(500, { ok: false, error: 'relay engasgou (injeção de falha da prova)' });
      }
      bucket.push({ status: 200, body });
      state.resultsById.set(id, bucket);
      state.inflight.delete(id);
      state.confirmed.add(id);
      return reply(200, { ok: true });
    }

    return reply(404, { ok: false, error: `rota desconhecida ${req.method} ${url}` });
  }

  let server = null;
  let port = 0;
  const api = {
    state,
    url: () => `http://127.0.0.1:${port}`,
    listen: async () => {
      server = http.createServer(handler);
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      port = server.address().port;
    },
    /** derruba o listener e as conexões (offline DE VERDADE p/ o fetch do Node) */
    close: () =>
      new Promise((resolve) => {
        if (!server) return resolve();
        try {
          server.closeAllConnections();
        } catch {
          /* versões antigas */
        }
        server.close(() => resolve());
      }),
    /** religa na MESMA porta — o ciclo de reconexão do relayClient */
    reopen: async () => {
      server = http.createServer(handler);
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', resolve);
      });
    },
    /** IA-web falso: enfileira um comando via HTTP REAL (token de operador) */
    postCmd: async (action, args) => {
      const res = await fetch(`${api.url()}/api/ponte/cmd`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-ponte-token': operatorToken },
        body: JSON.stringify({ action, args: args ?? {} }),
      });
      return { status: res.status, body: await res.json() };
    },
    /** injeção de falha: o relay "perde" a confirmação e reentrega pelo lease.
     * O corpo não importa — o DEDUP do bridge é POR ID. */
    reinject: (id) => {
      const cmd = { id, action: 'timeline_remove_silences', args: {}, ts: Date.now() };
      state.inflight.set(id, { cmd, leaseUntil: Date.now() - 1 });
      state.confirmed.delete(id);
    },
  };
  return api;
}

/* --------------------------------- main --------------------------------- */

async function main() {
  console.log('[t28-seed] GalaxyCut AI — round-trip REAL da ponte em Node (commit 3: seed + wire)');
  const ms = compileChain();
  console.log(`[t28-seed] cadeia REAL compilada em ${tmp} (${ms} ms, SEM --strict)`);

  const HOST = loadCompiled('pollHost.js');
  const BRIDGE = loadCompiled('bridge.js');
  const RELAYC = loadCompiled('relayClient.js');
  const PROTO = loadCompiled('protocol.js');
  assert(HOST.found !== undefined, 'M1 loader resiliente: pollHost.js (o host do transporte)');
  assert(BRIDGE.found !== undefined, 'M2 loader resiliente: bridge.js (a execução — no app vive no renderer)');
  assert(RELAYC.found !== undefined && PROTO.found !== undefined, 'M3 loader resiliente: relayClient.js + protocol.js (o motor e a gramática)');
  assert(typeof fetch === 'function', 'M4 fetch REAL do Node disponível (a rede desta prova é de verdade)');
  const H = HOST.req();
  const B = BRIDGE.req();
  const RC = RELAYC.req();

  const AGENT_TOKEN = 'gcpt_seed_agente_a1x';
  const OPERATOR_TOKEN = 'gcpt_seed_operador_b2y';
  const relay = makeFakeRelay({ agentToken: AGENT_TOKEN, operatorToken: OPERATOR_TOKEN, leaseMs: 400 });
  await relay.listen();
  console.log(`[t28-seed] relay falso no ar em ${relay.url()} (fila+lease 400ms+seq)`);

  /* ---------- a composição do C5 (menos Electron): transporte×execução ---------- */

  const auditFile = path.join(auditDir, 'ponte-log.jsonl');
  const auditWriter = RC.createPonteAuditWriter({
    appendLine: (l) => fs.appendFileSync(auditFile, `${l}\n`),
    rotate: () => {
      try {
        fs.rmSync(`${auditFile}.1`, { force: true });
        fs.renameSync(auditFile, `${auditFile}.1`);
      } catch {
        /* melhor esforço */
      }
    },
    maxBytes: 1_000_000,
  });

  const executorCalls = [];
  const decisions = [];
  const linkSnaps = [];
  const sleeps = [];

  const bridge = B.createPonteBridge({
    mode: () => 'editar',
    executor: async (tool, params) => {
      executorCalls.push({ tool, params });
      return { ok: true, summary: `stub executou ${tool}`, data: { tool, params } };
    },
    getContextCtx: () => ({ /* o builder t23 roda no renderer; nada aqui é exercitado
                                nesta prova — as ações testadas não pedem contexto */ }),
    link: () => ({ lastSeenMs: linkSnaps.at(-1)?.lastSeenMs ?? null, unconfirmedResults: linkSnaps.at(-1)?.unconfirmedResults ?? 0 }),
    preflight: () => null,
    auditLine: (l) => auditWriter.write(l),
    logDecision: (tool, reason) => decisions.push({ tool, reason }),
  });

  const host = H.createPontePollHost({
    relayUrl: relay.url(),
    agentToken: AGENT_TOKEN,
    fetchImpl: (u, init) => fetch(u, init), // REDE DE VERDADE
    executeCommand: (cmd) => bridge.executeExternalCommand(cmd, cmd.id), // no main real: IPC ponte:command→renderer
    onLink: (snap) => linkSnaps.push(snap),
    sleep: (ms) => {
      sleeps.push(ms);
      return new Promise((r) => setTimeout(r, Math.min(ms, 25))); // escala de prova (25ms) — H10 prova o waitMs integral
    },
  });

  /* ---------------- T — ROUND-TRIP ---------------------------------------- */

  hr('T — round-trip REAL: fresh, entrega, meta-viva, flush, dedup, JSONL, offline, 401');

  // separação de tokens (§7): o token do AGENTE não enfileira comando
  const wrongCmd = await fetch(`${relay.url()}/api/ponte/cmd`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-ponte-token': AGENT_TOKEN },
    body: JSON.stringify({ action: 'ponte_ping' }),
  });
  assert(wrongCmd.status === 401, 'T1 separação de tokens: o token do AGENTE é recusado no /cmd do operador (§7)');

  // backlog PRÉ-pareamento: 2 comandos velhos de sessão passada
  await relay.postCmd('timeline_remove_silences', {});
  await relay.postCmd('timeline_remove_silences', {});
  const started = host.start();
  assert(started.started === true, 'T2 host liga contra o relay REAL');

  await waitFor(() => linkSnaps.some((s) => s.freshSkipped === 2), 'fresh com 2 descartados');
  assert(executorCalls.length === 0, 'T3 P13 no ar: backlog velho PULADO no fresh — zero execuções (relay confirmou 2 skipped)');
  assert(linkSnaps.some((s) => s.status === 'conectado'), 'T4 luz verde com base REAL: conectado ao relay localhost');

  // comando NOVO da IA-web → entrega → executor → resultado §13 → confirmação
  const cmd3 = await relay.postCmd('timeline_remove_silences', { threshold_db: -35 });
  await waitFor(() => executorCalls.length === 1, 'comando novo executado');
  assert(executorCalls[0].tool === 'timeline_remove_silences' && executorCalls[0].params.threshold_db === -35, 'T5 comando atravessa INTEIRO: relay→poller→bridge→executor (args sem toque)');
  await waitFor(() => relay.state.confirmed.has(cmd3.body.id), 'resultado confirmado no relay');
  assert((relay.state.resultsById.get(cmd3.body.id) ?? []).some((r) => r.status === 200 && r.body.ok === true), 'T6 payload §13 REAL no relay (POST /result com id+ok)');

  // meta-ação: a lista VIVA do registry atravessa até a IA-web
  const cmd4 = await relay.postCmd('ponte_ping', {});
  await waitFor(() => (relay.state.resultsById.get(cmd4.body.id) ?? []).length > 0, 'ping respondido');
  const pingBody = (relay.state.resultsById.get(cmd4.body.id) ?? []).find((r) => r.status === 200);
  assert(
    // [t51] fotografia ATUALIZADA: 49→51 — timeline_get_clips + timeline_update_clip (registry 52).
    // [t56/F7b] fotografia ANDOU: registry 53 (+timeline_audit_visual, read-only) —
    // a lista VIVA derivou 51→52 sozinha; causa documentada na entrega t56.
  pingBody !== undefined && pingBody.body.ok === true && pingBody.body.data.tools === 64 && pingBody.body.data.meta === 3, // [t85/P0] 63→64: audio_analyze_peaks (a derivação viva da ponte) · [v1.7.11/campo] 61→63: timeline_capture_composite + media_list; [t64/F7b] 52→53: timeline_capture_frame; [t65/F7b] 53→54: timeline_add_clip; [t71/F7b] 57→58: audio_enhance_voice; [v1.7.7/campo] 58→61: remove_clip + plan_abort + plan_skip_step
    'T7 ponte_ping serviu a lista VIVA (63 tools + 3 meta — derivação do registry na ponta da rede; [t64/F7b] 52→53: capture_frame; [t65/F7b] 53→54: timeline_add_clip; [v1.7.11/campo] 61→63: capture_composite + media_list; [v1.7.7/campo] 58→61: remove_clip + plan_abort + plan_skip_step)'
  );
  assert(executorCalls.length === 1, 'T8 meta-ação NÃO toca o executor (leitura pura, gates intactos)');

  // falha no POST /result → fila não-confirmada → flush ANTES do próximo poll
  relay.state.failNextResult = true;
  const cmd5 = await relay.postCmd('timeline_remove_silences', {});
  await waitFor(() => relay.state.confirmed.has(cmd5.body.id), 'flush do resultado não-confirmado');
  const attempts5 = relay.state.resultsById.get(cmd5.body.id) ?? [];
  assert(attempts5.some((r) => r.status === 500) && attempts5.some((r) => r.status === 200), 'T9 result 500 → reenviado e confirmado (a fila honesta venceu a falha)');
  assert(executorCalls.length === 2, 'T10 a falha de transporte NÃO re-executa o comando (1 execução por id)');

  // lease reentregue → DEDUP do bridge → nunca dupla execução
  const cmd6 = await relay.postCmd('timeline_remove_silences', { padding_ms: 120 });
  await waitFor(() => relay.state.confirmed.has(cmd6.body.id), 'comando 6 confirmado');
  const callsBefore = executorCalls.length;
  relay.reinject(cmd6.body.id); // injeção de falha: o relay "perdeu" a confirmação
  await waitFor(() => (relay.state.resultsById.get(cmd6.body.id) ?? []).length >= 2, 'reentrega respondida');
  assert(executorCalls.length === callsBefore, 'T11 lease reentregou e o executor NÃO rodou de novo (dedup por id — nunca dupla execução)');
  assert(bridge.dedupHits() === 1, 'T12 o dedup do bridge serviu o MESMO payload da memória (1 hit)');
  assert((relay.state.resultsById.get(cmd6.body.id) ?? []).every((r) => r.body.ok === true), 'T13 a reentrega recebeu a MESMA resposta verdadeira (idempotente de ponta a ponta)');

  // auditoria JSONL em disco REAL — token NUNCA (P15)
  await new Promise((r) => setTimeout(r, 50));
  const auditRaw = fs.existsSync(auditFile) ? fs.readFileSync(auditFile, 'utf8') : '';
  const auditLines = auditRaw.split('\n').filter((l) => l.trim().length > 0);
  assert(auditLines.length === 4, 'T14 JSONL em disco com 4 linhas — 4 comandos DISTINTOS auditados (a reentrega do dedup NÃO re-audita: a linha original já é a verdade)');
  let allParse = true;
  let allFields = true;
  for (const l of auditLines) {
    try {
      const o = JSON.parse(l);
      if (typeof o.id !== 'number' || typeof o.action !== 'string' || typeof o.ts !== 'number' || typeof o.ok !== 'boolean') allFields = false;
    } catch {
      allParse = false;
    }
  }
  assert(allParse === true && allFields === true, 'T15 cada linha: JSON com campos FIXOS id/action/ts/ok (formato ponteAuditLine)');
  assert(auditRaw.includes(AGENT_TOKEN) !== true && auditRaw.includes(OPERATOR_TOKEN) !== true, 'T16 P15: NENHUM token no arquivo de auditoria (camada 5 por construção)');
  assert(decisions.length === 4, 'T17 EX2 auditoria dupla: 4 decisions no worklog da sessão (uma por comando distinto — mesmo lugar do modo interno)');

  // offline DE VERDADE → desconectado honesto → religa → conectado de novo
  await relay.close();
  await waitFor(
    () => linkSnaps.some((s) => s.status === 'desconectado'),
    'relay caído: badge desconectado'
  );
  assert(sleeps.includes(5000) === true, 'T18 offline honesto: backoff 5s exigido pela lib (P12 — a reconexão tem cadência, não spam)');
  const errSnap = linkSnaps.find((s) => s.status === 'desconectado');
  assert(errSnap.lastError !== null && errSnap.lastError.length > 0, 'T19 o erro REAL da queda visível no snapshot (nada escondido)');
  await relay.reopen();
  await waitFor(
    () => linkSnaps.at(-1)?.status === 'conectado' && linkSnaps.at(-1)?.lastError === null,
    'relay religado: conectado de novo'
  );
  assert(linkSnaps.at(-1).status === 'conectado' && linkSnaps.at(-1).lastError === null, 'T20 reconexão: conectado E o erro velho APAGA (não colecionamos medo passado)');

  // revogação: 401 no poll → halted TERMINAL (P11)
  relay.state.revoked = true;
  await host.done;
  const finalState = host.snapshot();
  assert(finalState.halted === true && finalState.running === false, 'T21 401: pareamento morto é TERMINAL — o host para sozinho (P11)');
  const pollsAtHalt = relay.state.polls;
  await new Promise((r) => setTimeout(r, 100));
  assert(relay.state.polls === pollsAtHalt, 'T22 pós-revogação: rede CONGELADA (o relay falso não recebeu nem um poll a mais)');
  assert(host.start().started === false, 'T23 restart após halt: recusado (token novo = host novo)');

  await relay.close();
  const dispatchTotal = host.snapshot().dispatched;
  assert(
    dispatchTotal === 5 && executorCalls.length === 3,
    `T24 contabilidade honesta: 5 despachos = 3 execuções reais + 1 meta (executor intocado) + 1 reentrega dedup — transporte e execução são contas SEPARADAS`
  );

  /* ---------------- W — WIRE ESTRUTURAL (molde t32-C4) ------------------- */

  hr('W — wire estrutural no desktop (canais §2 da spec; fronteira declarada)');

  const mainSrc = strippedSource('desktop/main.js');
  const preloadSrc = strippedSource('desktop/preload.js');
  const pkgRaw = fs.readFileSync(path.join(repoRoot, 'desktop', 'package.json'), 'utf8');
  const buildSrc = fs.readFileSync(path.join(repoRoot, 'scripts', 'build-ponte-main.mjs'), 'utf8');

  assert(
    mainSrc.includes('ipcMain.handle("ponte:host-start"') && mainSrc.includes('ipcMain.handle("ponte:host-stop"') && mainSrc.includes('ipcMain.handle("ponte:host-status"'),
    'W1 main: handles ponte:host-start/stop/status (o renderer manda no transporte; o pareamento mora nele)'
  );
  assert(mainSrc.includes('ipcMain.handle("ponte:result"') && mainSrc.includes('ipcMain.handle("ponte:audit"'), 'W2 main: handles ponte:result + ponte:audit (a volta do renderer e o sink JSONL)');
  assert(mainSrc.includes('"ponte:command"') && mainSrc.includes('"ponte:link"'), 'W3 main: pushes ponte:command + ponte:link (família net:fetch t19 — main→renderer)');
  assert(mainSrc.includes('createPontePollHost') && mainSrc.includes('ponte/agent/ponte/pollHost.js'), 'W4 main: consome o ARTEFATO COMPILADO (build-ponte-main) com loader de candidatos resiliente');
  assert(mainSrc.includes('createPonteBridge') !== true && mainSrc.includes('toolExecutor') !== true, 'W5 FRONTEIRA DECLARADA: o main NÃO executa — zero bridge/toolExecutor no main (transporte puro, molde t32-C4)');
  assert(mainSrc.includes('PONTE_AUDIT_FILE') && mainSrc.includes('createPonteAuditWriter') && mainSrc.includes('getUserDataDir()'), 'W6 JSONL de auditoria em userData com o NOME do protocolo (derivação, não cópia na mão)');
  assert(mainSrc.includes('AbortSignal.timeout(PONTE_FETCH_TIMEOUT_MS)'), 'W7 fetch do transporte com timeout honesto (hang = offline, nunca pendurado)');
  assert(mainSrc.includes('before-quit') && mainSrc.includes('ponteTransport.host.stop()'), 'W8 parada graciosa no encerramento (o comando em curso termina; o resto espera o lease)');

  assert(
    preloadSrc.includes('ponteHostStart') && preloadSrc.includes('ponteHostStop') && preloadSrc.includes('ponteHostStatus'),
    'W9 preload: invokes do transporte expostos com segurança (contextBridge)'
  );
  assert(
    preloadSrc.includes('onPonteCommand') && preloadSrc.includes('onPonteLink') && preloadSrc.includes('removeListener'),
    'W10 preload: listeners push com UNSUBSCRIBE (molde onUpdateAvailable — sem vazamento de handler)'
  );
  assert(preloadSrc.includes('ponteResult') && preloadSrc.includes('ponteAudit'), 'W11 preload: ponteResult + ponteAudit (a volta do comando e a linha de auditoria formatada)');

  assert(pkgRaw.includes('"ponte/**/*"'), 'W12 package.json: o artefato ponte/ EMBARCA no binário (files do electron-builder)');
  assert(buildSrc.includes('pollHost.ts') && buildSrc.includes(path.join('desktop', 'ponte')), 'W13 build-ponte-main.mjs: compila a cadeia de TRANSPORTE → desktop/ponte (derivação viva do artefato)');
  assert(buildSrc.includes('bridge') !== true || buildSrc.includes('bridge.ts') !== true, 'W14 o build do main NÃO compila o bridge (execução fica no renderer — fronteira no empacotamento também)');

  /* ---------------- RESUMO -------------------------------------------------- */

  hr(`RESUMO — ${checks} asserções`);
  if (failures.length > 0) {
    console.log(`✗ ${failures.length} FALHA(S):`);
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
  console.log(`✓ TODAS ${checks} asserções verdes — node scripts/verify-ponte-seed.mjs reproduz isto`);
  process.exit(0);
}

main().catch(async (e) => {
  console.error('ERRO FATAL:', e);
  process.exit(1);
});
