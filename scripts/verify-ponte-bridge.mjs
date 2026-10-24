#!/usr/bin/env node
/**
 * GalaxyCut AI — [t30/P3] Verificação reproduzível do WIRE NO EXECUTOR.
 *
 * O líder (e qualquer um com o clone) reexecuta:
 *
 *     node scripts/verify-ponte-bridge.mjs
 *
 * Comportamental com executor STUBADO (zero rede, zero timers, zero storage
 * real — storage do store = Map fake):
 *   W — o fio inteiro: parse → MESMO executor → payload §13 com duração medida
 *   P — recusa dura da lista fixa (P9/B12: run_command, arquivo, ação inventada)
 *       com executor ZERO vezes + auditoria refused + worklog narrado
 *   M — modo FÍSICO da camada 3 (P10): Observar/Editar/Editar+Renderizar
 *   G — gates atravessam INTOCADOS (confirmed/deviation_reason chegam 1:1)
 *   D — dedup por id (lease reentrega → MESMO payload, executor 1×)
 *   X — preflight do host (P14 pausa / turno interno): recusa que ENSINA
 *   T — teto herdado 4k chars: recusa de formato, nunca silêncio
 *   E — meta-ações REAIS: ping contagem viva, status com planPhase, contexto
 *       do builder (P3/P4) — clamps e janelas do protocolo atravessando
 *   A — auditoria DUPLA (EX2): 1 linha JSONL por comando (campos fixos,
 *       token sem campo por construção) + decision no worklog em TODO caminho
 *   S — store da ponte: 2 tokens independentes, revogação na hora (P1/P11),
 *       modo físico, pausa, fresh-notice P13, cauda de auditoria bounded,
 *       persistência round-trip, subscribe
 *   L — disciplina: zero timers/rede/storage direto na lib; L1 === explícito
 *       no discriminante; compilação SEM --strict + loader resiliente
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const req = createRequire(import.meta.url);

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

/* ---------------- compilação da cadeia (L1: SEM --strict) ------------------- */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t30bverify-'));
// o tmp morre em QUALQUER saída (exit normal, process.exit, erro não capturado)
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
    // o wire + o store puxam protocol → toolsRegistry (derivação viva) e
    // projectContextBuilder (t23) — o MESMO grafo do commit 1. [t47] a
    // cerimônia de registro do pareamento entra na cadeia (relayPairing).
    path.join('src', 'lib', 'agent', 'ponte', 'bridge.ts'),
    path.join('src', 'lib', 'agent', 'ponte', 'ponteStore.ts'),
    path.join('src', 'lib', 'agent', 'ponte', 'relayPairing.ts'),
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

/* ---------------- executor stub + coletores de auditoria --------------------- */

function makeHarnessedExecutor(script) {
  const calls = [];
  const impl = async (tool, params) => {
    calls.push({ tool, params });
    const r = typeof script === 'function' ? script(tool, params, calls.length) : script;
    if (r instanceof Error) throw r;
    return r;
  };
  return { impl, calls };
}

function makeAudit() {
  const lines = [];
  const decisions = [];
  return {
    lines,
    decisions,
    auditLine: (l) => lines.push(l),
    logDecision: (tool, reason) => decisions.push({ tool, reason }),
  };
}

/** Relógio determinístico: cada call avança N ms. */
function makeClock(startMs, stepMs) {
  let t = startMs;
  return () => {
    const v = t;
    t += stepMs;
    return v;
  };
}

/* ---------------- main ------------------------------------------------------ */

const compileMs = compileChain();
console.log(`cadeia compilada em ${compileMs} ms (SEM --strict, commonjs) → ${tmp}`);

// L2 loader resiliente (molde 1405475): o outDir varia conforme a raiz comum
// dos inputs — candidatos cobrem os layouts que o tsc já produziu na casa.
function loadCompiled(name) {
  const candidates = [
    path.join(tmp, 'ponte', name),
    path.join(tmp, 'agent', 'ponte', name),
    path.join(tmp, 'lib', 'agent', 'ponte', name),
    path.join(tmp, 'src', 'lib', 'agent', 'ponte', name),
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  assert(found !== undefined, `L2 loader resiliente: ${name} compilado encontrado`);
  return req(found);
}

const B = loadCompiled('bridge.js');
const S = loadCompiled('ponteStore.js');
const P = loadCompiled('protocol.js');
const RP = loadCompiled('relayPairing.js');

const CTX_STUB = {
  getClips: () => [{ id: 'c1', name: 'entrevista', trackIndex: 0, startSec: 0, durationSec: 30 }],
  getMediaLibrary: () => [{ name: 'a.mp4', kind: 'video', durationSec: 12 }],
  getActiveMediaInfo: () => ({ currentTimeSec: 0, isPlaying: false, activeClipId: 'c1' }),
};

function makeBridge(over) {
  const audit = over?.audit ?? makeAudit();
  const exec = over?.executor ?? makeHarnessedExecutor({ ok: true, summary: 'fechou', data: { n: 1 } });
  const clock = over?.clock ?? makeClock(1_000_000, 7);
  const bridge = B.createPonteBridge({
    mode: over?.mode ?? (() => 'editar'),
    executor: exec.impl,
    getContextCtx: () => CTX_STUB,
    link: over?.link ?? (() => ({ lastSeenMs: 999_000, unconfirmedResults: 0 })),
    getPlanPhase: over?.planPhase,
    preflight: over?.preflight,
    auditLine: audit.auditLine,
    logDecision: audit.logDecision,
    now: clock,
  });
  return { bridge, audit, exec };
}

/* ---------------- W — o fio inteiro ------------------------------------------ */

hr('W — comando de edição atravessa o MESMO executor');

{
  const { bridge, audit, exec } = makeBridge();
  const payload = await bridge.executeExternalCommand(
    JSON.stringify({ action: 'timeline_remove_silences', args: { threshold_db: -40, confirmed: true } }),
    101,
  );
  assert(exec.calls.length === 1 && exec.calls[0].tool === 'timeline_remove_silences', 'W1 executor chamado EXATAMENTE 1× com a ação pedida');
  assert(exec.calls[0].params.threshold_db === -40 && exec.calls[0].params.confirmed === true, 'W2 args atravessam INTOCADOS (gates/t24 leem o que a IA externa mandou)');
  assert(payload.id === 101 && payload.ok === true && payload.durationMs >= 0, 'W3 payload §13: {id, ok, durationMs medido}');
  assert(typeof payload.data.summary === 'string' && payload.truncated !== true, 'W4 data = {summary, data} do executor (resultado real, nada inventado)');
  assert(audit.lines.length === 1 && JSON.parse(audit.lines[0]).action === 'timeline_remove_silences', 'W5 UMA linha JSONL com a ação real');
  assert(audit.decisions.length === 1 && audit.decisions[0].tool === 'timeline_remove_silences', 'W6 UMA decision no worklog (EX2: os dois canais vivos)');
}

/* ---------------- P — recusa dura da lista fixa (P9/B12) --------------------- */

hr('P — fora da lista fixa: recusa do molde, executor ZERO');

{
  const { bridge, audit, exec } = makeBridge();
  const probes = ['system_run_command', 'read_text', 'write_text', 'delete', 'organize_plan', 'ponte_set_mode'];
  let i = 200;
  for (const a of probes) {
    const p = await bridge.executeExternalCommand({ action: a, args: {} }, i++);
    assert(p.ok === false && p.error.includes('fora da lista fixa permitida'), `P1 ${a}: recusa dura com a mensagem do molde original`);
  }
  assert(exec.calls.length === 0, `P2 executor NUNCA chamado (${probes.length} tentativas — B12/coroa da camada 1)`);
  assert(audit.lines.length === probes.length, 'P3 TODA tentativa deixa linha de auditoria (P9: o usuário SABE)');
  assert(audit.lines.every((l) => JSON.parse(l).refused === 'lista'), 'P4 recusas marcadas refused:"lista" na linha');
  assert(audit.decisions.length === probes.length, 'P5 recusas narradas no worklog (camada 5 dupla)');
}

/* ---------------- M — modo físico (camada 3, P10) ---------------------------- */

hr('M — modo FÍSICO: a recusa ENSINA, o toggle é do usuário');

{
  let mode = 'observar';
  const { bridge, audit, exec } = makeBridge({ mode: () => mode });
  const r1 = await bridge.executeExternalCommand({ action: 'timeline_remove_silences', args: {} }, 300);
  assert(r1.ok === false && r1.error.includes('modo atual: Observar') && r1.error.includes('religue no app'), 'M1 Observar recusa edição ensinando (P10)');
  assert(r1.error.includes('edição exige permissão de escrita'), 'M2 motivo específico de edição na cara');
  assert(JSON.parse(audit.lines[0]).refused === 'modo', 'M3 recusa auditada como refused:"modo"');
  assert(exec.calls.length === 0, 'M4 nada executado em Observar');

  mode = 'editar';
  const r2 = await bridge.executeExternalCommand({ action: 'ponte_ping' }, 301);
  assert(r2.ok === true && r2.data.mode === 'editar', 'M5 meta-ação liberada em QUALQUER modo (leitura)');
  const r3 = await bridge.executeExternalCommand({ action: 'session_finish_and_render', args: {} }, 302);
  assert(r3.ok === false && r3.error.includes('Editar+Renderizar'), 'M6 Editar recusa render (3º modo é fronteira física)');

  mode = 'editar_renderizar';
  const r4 = await bridge.executeExternalCommand({ action: 'session_finish_and_render', args: {} }, 303);
  assert(exec.calls.length === 1 && exec.calls[0].tool === 'session_finish_and_render', 'M7 3º modo libera render → executor chamado');
  assert(r4.ok === true, 'M8 render atravessa quando o usuário religou fisicamente');
}

/* ---------------- G — gates atravessam 1:1 ---------------------------------- */

hr('G — gates do executor: args intocados (t24/t18 lêem direto)');

{
  const { bridge, exec } = makeBridge();
  await bridge.executeExternalCommand(
    { action: 'timeline_apply_speed_ramping', args: { clip_id: 'c1', speed_multiplier: 2, deviation_reason: 'aprovado no plano passo 3' } },
    400,
  );
  assert(exec.calls[0].params.deviation_reason === 'aprovado no plano passo 3', 'G1 deviation_reason atravessa (desvio EX3 é problema do executor, não da ponte)');
  assert(exec.calls[0].params.speed_multiplier === 2, 'G1b args pelo schema VIVO do registry (clip_id+speed_multiplier — a gramática da ponte deriva dele)');
  const { bridge: b2, exec: e2 } = makeBridge({
    executor: makeHarnessedExecutor((tool) => ({ ok: false, summary: 'Pergunte ao usuário com session_ask_clarification (gate_key: "g1")' })),
  });
  const r = await b2.executeExternalCommand({ action: 'timeline_remove_silences', args: {} }, 401);
  assert(r.ok === false && r.error.includes('session_ask_clarification'), 'G2 gate bloqueado vira result honesto — a IA externa lê e PERGUNTA (P6)');
  assert(e2.calls.length === 1, 'G3 o gate do executor respondeu 1× — sem retry escondido na ponte');
}

/* ---------------- D — dedup por id (lease reentrega) ------------------------ */

hr('D — dedup por id: nunca dupla execução (entrega exclusiva do claim)');

{
  const { bridge, exec } = makeBridge();
  const first = await bridge.executeExternalCommand({ action: 'timeline_split_clip', args: { clip_id: 'c1', timestamp: 5 } }, 500);
  const again = await bridge.executeExternalCommand({ action: 'timeline_split_clip', args: { clip_id: 'c1', timestamp: 5 } }, 500);
  assert(exec.calls.length === 1, 'D1 id reentregado pelo lease: executor chamado UMA vez só');
  assert(again === first, 'D2 MESMO objeto de payload devolvido (o resultado não muda no reenvio)');
  assert(bridge.dedupHits() === 1, 'D3 contador de dedup registra o Serviço de memória');
  const other = await bridge.executeExternalCommand({ action: 'timeline_split_clip', args: { clip_id: 'c1', timestamp: 5 } }, 501);
  assert(exec.calls.length === 2 && other !== first, 'D4 id DIFERENTE executa de novo (ids são a fronteira)');
}

/* ---------------- X — preflight do host (P14/turno interno) ------------------ */

hr('X — preflight: recusa operacional que ENSINA o reenvio');

{
  let gate = 'execução pausada pelo usuário no app — retome no painel da ponte';
  const { bridge, audit, exec } = makeBridge({ preflight: () => gate });
  const r1 = await bridge.executeExternalCommand({ action: 'timeline_remove_silences', args: {} }, 600);
  assert(r1.ok === false && r1.error.includes('pausada'), 'X1 pausa (P14): recusa honesta com motivo na cara');
  assert(JSON.parse(audit.lines[0]).refused === undefined, 'X2 recusa operacional NÃO é gramática — sem refused (é estado, não protocolo)');
  assert(audit.decisions.length === 1, 'X3 narrada no worklog do mesmo jeito');
  gate = null;
  const r2 = await bridge.executeExternalCommand({ action: 'timeline_remove_silences', args: {} }, 601);
  assert(exec.calls.length === 1 && r2.ok === true, 'X4 preflight liberado: executa normalmente');
}

/* ---------------- T — teto 4k do comando ------------------------------------- */

hr('T — limite herdado: comando de 4k chars');

{
  const { bridge, audit, exec } = makeBridge();
  const huge = JSON.stringify({ action: 'ponte_ping', args: { pad: 'x'.repeat(5_000) } });
  const r = await bridge.executeExternalCommand(huge, 700);
  assert(r.ok === false && r.error.includes('4000 chars'), 'T1 string acima do teto: recusa de formato honesta (nada silencioso)');
  assert(JSON.parse(audit.lines[0]).refused === 'formato', 'T2 auditada como refused:"formato"');
  assert(exec.calls.length === 0, 'T3 nada executado');
}

/* ---------------- E — meta-ações REAIS (P3/P4) ------------------------------- */

hr('E — meta-ações: ping/status/contexto com dados vivos');

{
  const { bridge } = makeBridge({ planPhase: () => 'executing' });
  const ping = await bridge.executeExternalCommand({ action: 'ponte_ping' }, 800);
  assert(ping.ok === true && ping.data.version === '1.0.0', 'E1 ping devolve a versão do protocolo');
  assert(ping.data.tools === P.PONTE_EDITING_ACTIONS.length && ping.data.meta === P.PONTE_META_ACTIONS.length, 'E2 contagem VIVA derivada do registry (bate byte a byte com a lista fixa)');
  assert(ping.data.boundary.includes('arquivo'), 'E3 fronteira declarada por extenso (a skill lê isto)');

  const st = await bridge.executeExternalCommand({ action: 'ponte_status' }, 801);
  assert(st.ok === true && st.data.planPhase === 'executing', 'E4 status enriquecido com a fase do plano (getPlanPhase injetado — a IA lê a aprovação)');
  assert(st.data.unconfirmedResults === 0 && typeof st.data.lastSeenMs === 'number', 'E5 status de transporte REAL do poller (nada chutado)');

  const ctx = await bridge.executeExternalCommand({ action: 'ponte_get_context' }, 802);
  assert(ctx.ok === true && ctx.data.block.includes('entrevista'), 'E6 get_context = builder do t23 (clipe real no bloco)');
  assert(typeof ctx.data.stats.sections.timeline.clips === 'number', 'E7 stats estruturados junto (mesma honestidade do turno interno)');
}

/* ---------------- A — auditoria dupla, campos fixos, token NUNCA ------------- */

hr('A — camada 5: UMA linha por comando, token sem campo (P15)');

{
  const { bridge, audit } = makeBridge();
  await bridge.executeExternalCommand({ action: 'ponte_ping' }, 900);
  await bridge.executeExternalCommand({ action: 'timeline_remove_silences', args: {} }, 901);
  await bridge.executeExternalCommand({ action: 'read_text', args: {} }, 902);
  assert(audit.lines.length === 3, 'A1 exatamente UMA linha por comando (meta, edição, recusa)');
  const fields = audit.lines.map((l) => Object.keys(JSON.parse(l)).sort().join(','));
  assert(fields.every((f) => f.includes('id') && f.includes('action') && f.includes('ts') && f.includes('ok')), 'A2 campos FIXOS id/action/ts/ok em todas');
  assert(audit.lines.every((l) => l.includes('gcpt_') !== true), 'A3 ZERO token na auditoria (não há nem campo — por construção)');
  assert(audit.decisions.length === 3, 'A4 TODO caminho narra no worklog (EX2 — nenhum comando mudo)');
}

/* ---------------- S — store da ponte ------------------------------------------ */

hr('S — store: pareamento, revogação, modo, fresh-notice, persistência');

{
  const calls = [];
  let persisted = new Map();
  const storage = {
    getItem: (k) => (persisted.has(k) ? persisted.get(k) : null),
    setItem: (k, v) => persisted.set(k, v),
    removeItem: (k) => persisted.delete(k),
  };
  const clock = makeClock(2_000_000, 5);
  const store = S.createPonteStore({ storage, now: clock });
  const off = store.subscribe(() => calls.push(calls.length));
  assert(store.pairingActive() === false, 'S1 sem pareamento: inativo por definição');

  let seq = 0;
  const hex = () => { seq += 1; return seq.toString(16).padStart(36, '0'); }; // cada CHAMADA gera hex diferente (determinístico)
  // [t47] o store NÃO gera mais pareamento sozinho: os tokens nascem no
  // protocol (como os modais fazem via relayPairing.newPairingTokens) e a
  // ativação só acontece DEPOIS do /pair dar 200 — o race do 1º poll morre
  // por construção de API.
  assert(store.generatePairing === undefined, 'S1b [t47] store sem generatePairing: ativar sem registrar é o bug do race — a API não deixa nem começar');
  const p1op = P.generatePairingToken(hex);
  const p1ag = P.generatePairingToken(hex);
  store.activatePairingTokens('https://relay-da-casa.vercel.app', p1ag, p1op);
  assert(p1op.startsWith('gcpt_') && p1ag.startsWith('gcpt_'), 'S2 DOIS tokens independentes com o prefixo da casa (§7: agente+operador)');
  assert(p1ag !== p1op, 'S3 agente ≠ operador (nunca o mesmo segredo dos dois lados)');
  assert(store.pairingActive() === true, 'S4 pareamento ativo (URL + token do agente)');
  assert(store.activeOperatorToken() === p1op, 'S5 token do operador ATIVO visível pro bloco colável');

  const st = store.getState();
  assert(st.pairing.mode === 'observar', 'S6 modo de fábrica = Observar (camada 3, default físico)');
  assert(st.pairing.paused === false, 'S7 pausado = false de fábrica (P14 não nasce armado)');

  store.setMode('editar_renderizar');
  assert(store.getState().pairing.mode === 'editar_renderizar', 'S8 toggle físico muda o modo (só aqui)');
  store.setMode('modo_inventado');
  assert(store.getState().pairing.mode === 'editar_renderizar', 'S9 modo inválido morre no set (validação contra PONTE_MODES)');

  store.setPaused(true);
  assert(store.getState().pairing.paused === true, 'S10 pausa (P14) é estado do store');
  store.setPaused(false);

  // revogação: novo pareamento mata o anterior NA HORA (P1/P11)
  const p2op = P.generatePairingToken(hex);
  const p2ag = P.generatePairingToken(hex);
  store.activatePairingTokens('https://relay-da-casa.vercel.app', p2ag, p2op);
  assert(store.activeOperatorToken() === p2op, 'S11 novo pareamento vira o ATIVO');
  assert(
    store.getState().pairing.operator.revoked.some((r) => r.token === p1op) === true,
    'S12 token anterior REVOGADO no registro (auditoria local da camada 4)',
  );

  // P13: fresh do poller vira aviso; some por dismiss, não por silêncio
  store.recordLink({ status: 'conectado', lastSeenMs: clock(), lastError: null, freshSkipped: 3, unconfirmedResults: 0, pollMs: 1500, cursor: 9 });
  assert(store.getState().freshNotice !== null && store.getState().freshNotice.skipped === 3, 'S13 fresh com 3 descartados → aviso nasce (P13)');
  store.dismissFreshNotice();
  assert(store.getState().freshNotice === null, 'S14 aviso sai por dismiss explícito');
  store.recordLink({ status: 'conectado', lastSeenMs: clock(), lastError: null, freshSkipped: 3, unconfirmedResults: 0, pollMs: 1500, cursor: 10 });
  assert(store.getState().freshNotice === null, 'S15 MESMO skipped de novo: não reaccusa a atenção (aviso é por EVENTO novo)');

  // cauda de auditoria bounded
  for (let i = 0; i < S.PONTE_AUDIT_TAIL_MAX + 40; i++) store.recordAuditLine(`{"id":${i}}`);
  assert(store.getState().auditTail.length === S.PONTE_AUDIT_TAIL_MAX, `S16 cauda de auditoria bounded (${S.PONTE_AUDIT_TAIL_MAX})`);
  assert(store.getState().auditTail[store.getState().auditTail.length - 1].includes(`"id":${S.PONTE_AUDIT_TAIL_MAX + 39}`), 'S17 as MAIS NOVAS ficam (as velhas saem)');

  // origem do plano (o Aprovar precisa saber qual cérebro propose)
  store.markPlanOrigin('ponte');
  assert(store.getState().planOrigin === 'ponte', 'S18 origem do plano registrada (ponte)');
  store.markPlanOrigin(null);

  // persistência round-trip: segundo store LÊ o mesmo pareamento
  const store2 = S.createPonteStore({ storage, now: clock });
  assert(store2.activeOperatorToken() === p2op, 'S19 round-trip: pareamento sobrevive ao reload (vida do pareamento, §7)');
  assert(store2.getState().pairing.mode === 'editar_renderizar', 'S20 modo físico também persiste');
  assert(store2.getState().pairing.agentToken === p2ag, 'S21 token do agente persiste LOCAL (nunca sai do app)');

  store2.unpair();
  assert(store2.pairingActive() === false && store2.activeOperatorToken() === null, 'S22 desemparelhar mata na hora (P11)');

  const persistedPairing = JSON.parse(persisted.get(S.PONTE_PAIRING_STORAGE_KEY));
  assert(persistedPairing.pairing === undefined && typeof persistedPairing.operator === 'object', 'S23 persistência guarda o PAREAMENTO seco (sem envelope, sem campo de token livre)');
  assert(persistedPairing.operator.activeToken === null, 'S24 persistência reflete a revogação (sem token ativo após unpair)');
  assert(persistedPairing.operator.revoked.some((r) => r.token === p2op), 'S25 o token morto fica NO REGISTRO (auditoria da camada 4)');
  assert(persistedPairing.operator.revoked.some((r) => r.token === p1op), 'S25b o histórico é COMPLETO (p1 e p2 mortos registrados)');

  assert(calls.length > 10, 'S26 subscribe disparou em TODAS as mutações (molde usageStore)');
  off();

  assert(S.isValidRelayUrl('https://relay-da-casa.vercel.app') === true, 'S27 URL https válida aceita');
  assert(S.isValidRelayUrl('ftp://x') === false && S.isValidRelayUrl('') === false, 'S28 URL vazia/esquema esquisito recusado (self-host é https)');
}

/* --------- R — registro do pareamento: a ORDEM é a lei (t47) ------------------ */

hr('R — relayPairing: gera → registra → SÓ DEPOIS ativa (a cura do race do 1º poll)');

{
  // R1 — os DOIS tokens nascem independentes e com o prefixo da casa
  const toks = RP.newPairingTokens();
  assert(
    toks.agentToken.startsWith('gcpt_') && toks.operatorToken.startsWith('gcpt_') && toks.agentToken !== toks.operatorToken,
    'R1 newPairingTokens: dois gcpt_ independentes (agente ≠ operador, §7)',
  );

  // fetch stubado capturando o contrato do POST /pair
  const pairCalls = [];
  const makePairFetch = (status, body, throws) => async (url, init) => {
    pairCalls.push({ url, init });
    if (throws instanceof Error) throw throws;
    return { status, json: async () => body };
  };

  // R2 — registro OK: o contrato do fio (POST /api/ponte/pair com o par de tokens)
  pairCalls.length = 0;
  const ok = await RP.registerPairingAtRelay('https://relay-da-casa.vercel.app/', 'gcpt_aaa', 'gcpt_bbb', makePairFetch(200, { ok: true }));
  assert(ok.ok === true, 'R2 200 {ok:true}: registro OK');
  assert(
    pairCalls.length === 1 &&
      pairCalls[0].init.method === 'POST' &&
      pairCalls[0].url === 'https://relay-da-casa.vercel.app/api/ponte/pair' &&
      JSON.parse(pairCalls[0].init.body).agentToken === 'gcpt_aaa' &&
      JSON.parse(pairCalls[0].init.body).operatorToken === 'gcpt_bbb' &&
      typeof pairCalls[0].init.signal !== 'undefined',
    'R3 contrato do fio: POST /api/ponte/pair, corpo com os DOIS tokens, timeout 10s embutido (t44 preservado, URL com barra final normalizada)',
  );

  // R4 — 404: relay sem /pair ensina o fork (mensagem t44)
  const r404 = await RP.registerPairingAtRelay('https://relay-da-casa.vercel.app', 'a', 'b', makePairFetch(404, {}));
  assert(r404.ok === false && r404.error.includes('/api/ponte/pair') && r404.error.includes('ponte-local'), 'R4 404: ensina o relay do fork (mensagem t44 intacta)');

  // R5 — status esquisito: erro honesto com o código visível
  const r500 = await RP.registerPairingAtRelay('https://relay-da-casa.vercel.app', 'a', 'b', makePairFetch(503, {}));
  assert(r500.ok === false && r500.error.includes('503'), 'R5 5xx: código visível no erro honesto');

  // R6 — 200 sem ok:true: NÃO é registro (silêncio do relay não vira sucesso)
  const rNoOk = await RP.registerPairingAtRelay('https://relay-da-casa.vercel.app', 'a', 'b', makePairFetch(200, { nope: true }));
  assert(rNoOk.ok === false, 'R6 200 sem ok:true: registro recusado (nunca otimista)');

  // R7 — timeout (DOMException TimeoutError): mensagem dos 10 s do t44
  const rTmo = await RP.registerPairingAtRelay('https://relay-da-casa.vercel.app', 'a', 'b', makePairFetch(0, {}, new DOMException('timeout', 'TimeoutError')));
  assert(rTmo.ok === false && rTmo.error.includes('10s'), 'R7 TimeoutError: mensagem dos 10 s (relay em blackhole não pendura o botão)');

  // R8 — erro de rede genérico: mensagem de rede/URL
  const rNet = await RP.registerPairingAtRelay('https://relay-da-casa.vercel.app', 'a', 'b', makePairFetch(0, {}, new Error('ECONNREFUSED')));
  assert(rNet.ok === false && rNet.error.includes('rede'), 'R8 erro de rede: mensagem honesta de rede/URL');

  // R9-R12 — A ORDEM NOS DOIS MODAIS: registrar ANTES de ativar; nada ativa
  // pareamento sem passar pelo relay (o race do 1º poll morre na fonte)
  const panelSrc2 = fs.readFileSync(path.join(repoRoot, 'src', 'components', 'agent', 'PontePanelModal.tsx'), 'utf8');
  const hubSrc2 = fs.readFileSync(path.join(repoRoot, 'src', 'components', 'agent', 'ModelHubModal.tsx'), 'utf8');
  for (const [nome, src] of [['painel', panelSrc2], ['hub', hubSrc2]]) {
    const iGen = src.indexOf('newPairingTokens()');
    const iReg = src.indexOf('await registerPairingAtRelay(');
    const iAct = src.indexOf('ponteStore.activatePairingTokens(');
    assert(iGen >= 0 && iReg >= 0 && iAct >= 0, `R9 ${nome}: as três peças da cerimônia presentes (gera, registra, ativa)`);
    assert(iReg < iAct, `R10 ${nome}: registra no relay ANTES de ativar no store (a ordem é a cura do race do 1º poll)`);
    assert(src.includes('ponteStore.generatePairing') !== true, `R11 ${nome}: o caminho velho (ativar sem registrar) MORREU — não existe mais nem chamado morto`);
  }
  const pairLibSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'ponte', 'relayPairing.ts'), 'utf8');
  assert(/\bsetTimeout\b|\bsetInterval\b/.test(strippedSource('src/lib/agent/ponte/relayPairing.ts')) !== true, 'R12 relayPairing: zero timers (a régua das libs da ponte)');
  assert(
    strippedSource('src/lib/agent/ponte/relayPairing.ts').includes('ponteStore') !== true,
    'R13 relayPairing NÃO toca no store (código, não comentário): registrar é rede, ativar é do modal (fronteira limpa)',
  );
}

/* ---------------- L — disciplina (molde 1405475) ------------------------------- */

hr('L — disciplina: zero timers/rede/storage na lib; L1 === explícito');

{
  for (const rel of ['src/lib/agent/ponte/bridge.ts', 'src/lib/agent/ponte/ponteStore.ts']) {
    const src = strippedSource(rel);
    assert(/\bsetTimeout\b|\bsetInterval\b/.test(src) !== true, `L1 ${path.basename(rel)}: zero setTimeout/setInterval (o host dirige)`);
    assert(/\bfetch\(/.test(src) !== true, `L2 ${path.basename(rel)}: zero rede na lib`);
    assert(/document\.|window\./.test(src) !== true, `L4 ${path.basename(rel)}: zero DOM`);
  }
  const storeSrc = strippedSource('src/lib/agent/ponte/ponteStore.ts');
  assert((storeSrc.match(/localStorage/g) || []).length === 1, 'L3 storage do store: UMA menção única no adapter guardado (tudo mais é injetável)');
  const bridgeSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/ponte/bridge.ts'), 'utf8');
  assert(bridgeSrc.includes('system_run_command') !== true, 'L5 o WIRE não nomeia a ação proibida (ela só vive na constante de EXCLUSÃO do protocolo — rt1 intacto)');
  assert(/!\s*[a-zA-Z_(]/.test(strippedSource('src/lib/agent/ponte/bridge.ts')) !== true, 'L6 discriminantes com === explícito no bridge (narrow-safety SEM strict, lição 1405475)');
  assert(/!\s*[a-zA-Z_(]/.test(strippedSource('src/lib/agent/ponte/ponteStore.ts')) !== true, 'L7 idem no store');
}

/* ---------------- verdict ----------------------------------------------------- */

console.log('\n' + '='.repeat(68));
if (failures.length === 0) {
  console.log(`WIRE DA PONTE VERDE — ${checks}/${checks} asserções, zero falhas.`);
  console.log('Re-executável: node scripts/verify-ponte-bridge.mjs');
  process.exit(0);
} else {
  console.log(`FALHOU: ${failures.length}/${checks} asserções não passaram:`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
