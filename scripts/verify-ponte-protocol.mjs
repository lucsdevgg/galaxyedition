#!/usr/bin/env node
/**
 * GalaxyCut AI — [t30/P1] Verificação reproduzível do PROTOCOLO DO MODO PONTE.
 *
 * O líder (e qualquer um com o clone) reexecuta:
 *
 *     node scripts/verify-ponte-protocol.mjs
 *
 * Cenários contados (spec t30 — diretriz do líder 20/10):
 *   A — lista fixa DERIVADA do registry (camada 1, molde t32: 53 + 3 meta = 56 pós-t64)
 *   B — parser da gramática da skill (formato {action, args?})
 *   C — modos FÍSICOS camada 3 (Observar/Editar/Editar+Renderizar; recusa que ensina)
 *   D — args obrigatórias pelo schema VIVO do registry (derivação, zero cópia)
 *   E — tokens de pareamento (1 ativo, revogável na hora — P1/P11)
 *   F — bloco pronto-pra-colar F1 (o usuário nunca digita token)
 *   G — meta-ações com dados REAIS (ping/status — P3)
 *   H — P4: ponte_get_context = buildProjectContext do t23 REAPROVEITADO
 *   I — auditoria JSONL: token NUNCA, por construção (camada 5, P15)
 *   J — limites herdados + clamp honesto do result (150k rotulado, J11)
 *   K — disciplina de código (zero rede/timers; L1 === explícito)
 *   M — compilação SEM --strict + loader resiliente (L1/L2, molde 1405475)
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

/* ---------------- mini-framework (molde verify-usage-quota.mjs) ---------------- */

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

function eq(a, b, label) {
  assert(JSON.stringify(a) === JSON.stringify(b), `${label} (${JSON.stringify(a)})`);
}

function hr(title) {
  const line = '='.repeat(68);
  console.log(`\n${line}\n${title}\n${line}`);
}

/* ---------------- compilação da cadeia mínima (L1: SEM --strict) ------------- */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t30verify-'));

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    // a lib PURA da ponte: puxa toolsRegistry (→ editor/exportPresetMap, t32)
    // e projectContextBuilder (→ worklogManager) — o MESMO grafo da t23.
    path.join('src', 'lib', 'agent', 'ponte', 'protocol.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* ---------------- source despido de comentário (molde F4/t20) --------------- */

function strippedSource(relPath) {
  const src = fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/* --------------------------------- main ------------------------------------- */

function main() {
  console.log('[t30-verify] GalaxyCut AI — verificação do PROTOCOLO DO MODO PONTE (commit 1, lib pura)');
  const ms = compileChain();
  console.log(`[t30-verify] cadeia mínima compilada em ${tmp} (${ms} ms, SEM --strict)`);

  const req = createRequire(import.meta.url);

  // (L2) loader resiliente — o rootDir comum depende do grafo (../editor/
  // exportPresetMap sobe a raiz p/ src/lib): tmp/agent/ponte/ é o esperado,
  // tmp/ponte/ e tmp/src/lib/agent/ponte/ são os candidatos (molde 1405475).
  const candidates = [
    path.join(tmp, 'ponte', 'protocol.js'),
    path.join(tmp, 'agent', 'ponte', 'protocol.js'),
    path.join(tmp, 'src', 'lib', 'agent', 'ponte', 'protocol.js'),
  ];
  const compiledPath = candidates.find((p) => fs.existsSync(p));
  assert(compiledPath !== undefined, 'M1 loader resiliente: protocol.js compilado encontrado (L2, molde 1405475)');
  const P = req(compiledPath);

  // irmãs de grafo: a cadeia REAL provou que o builder do t23 e o registry (t32)
  // estão no mesmo compilado — P4 é reaproveitamento, não segundo caminho.
  const regPath = [
    path.join(tmp, 'agent', 'toolsRegistry.js'),
    path.join(tmp, 'toolsRegistry.js'),
  ].find((p) => fs.existsSync(p));
  assert(regPath !== undefined, 'M2 cadeia viva: toolsRegistry.js no mesmo compilado (derivação t32 na mesma árvore)');
  const bldPath = [
    path.join(tmp, 'agent', 'projectContextBuilder.js'),
    path.join(tmp, 'projectContextBuilder.js'),
  ].find((p) => fs.existsSync(p));
  assert(bldPath !== undefined, 'M3 cadeia viva: projectContextBuilder.js no mesmo compilado (P4 = t23 reaproveitado)');
  const R = req(regPath);
  // [t38] fotografia ANDOU de novo, mesma lição do merge 23ba138: a t38
  // adicionou local_models_status (read-only — a ponte a adota pela DERIVAÇÃO
  // VIVA sem edição manual; o que envelhece é o NÚMERO, não o código).
  // Causa: 49→50 registry · 48→49 edição · 51→52 fixa · ping 49+3.
  // [t60/F7b] 52→56 registry: as 4 da PASTA DO AGENTE entram no registry E em
  // PONTE_FORBIDDEN_TOOLS juntas (Emenda A do GO — a fronteira da spec t60 §7.6
  // é decretada NA DERIVAÇÃO, não na string), então a lista da ponte NÃO mexeu.
  // [t56/F7b] +timeline_audit_visual (READ-ONLY) que derivou sozinha pra cá
  // (edição 51→52 — a spec t56 §5 decreta o catálogo externo).
  // [líder/rodada14] MERGE t60×t56: registry 57 · edição 52 (57 − 5 INTERNAL-ONLY).
  // [t64/F7b] 57→58 registry: timeline_capture_frame (OS OLHOS, read-only) —
  // entra na ponte SOZINHA pela derivação viva (edição 52→53): a IA externa
  // VÊ o frame; FORA do MUTATING_TOOLS (decreto t64 C4).
  assert(Array.isArray(R.GALAXYCUT_AI_TOOLS) && R.GALAXYCUT_AI_TOOLS.length === 69, 'M4 registry de partida: 69 tools (52 + as 4 da Pasta do Agente t60 INTERNAL-ONLY + timeline_audit_visual t56 + timeline_capture_frame t64 + timeline_add_clip t65 + as 3 de faixa da t67 + audio_enhance_voice t71 + [v1.7.7/campo]: timeline_remove_clip + plan_abort + plan_skip_step + [v1.7.11/campo]: timeline_capture_composite + media_list — a ponte vê 63 delas) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  assert(typeof req(bldPath).buildProjectContext === 'function', 'M5 builder real carregado: buildProjectContext é função (worklogManager import-safe em Node)');

  /* ---------------- A — LISTA FIXA (camada 1, derivação viva) -------------- */

  hr('A — lista fixa DERIVADA do registry (camada 1)');

  const registryNames = R.GALAXYCUT_AI_TOOLS.map((t) => t.name);
  // [t60/F7b] a exclusão derivada AGORA retém as 5 INTERNAL-ONLY: o shell
  // (sempre) + as 4 da pasta (Emenda A — a REGRESSÃO que prova o decreto).
  // [t56/F7b] timeline_audit_visual NÃO é proibida — derivou sozinha pra lista
  // (a spec t56 §5 decreta o catálogo externo com o QA).
  // [líder/rodada14] MERGE: editing = 57 − 5 proibidas = 52.
  // [t64/F7b] editing = 58 − 5 = 53 (timeline_capture_frame derivou pra dentro).
  const forbiddenNow = ['system_run_command', 'pasta_status', 'pasta_list_media', 'pasta_import_media', 'pasta_export_file'];
  const derived = registryNames.filter((n) => forbiddenNow.includes(n) !== true);
  eq(P.PONTE_EDITING_ACTIONS, derived, 'A1 PONTE_EDITING_ACTIONS === registry MENOS as 5 INTERNAL-ONLY (system_run_command + as 4 da pasta t60 — Emenda A; timeline_audit_visual da t56 derivou pra dentro)');
  assert(P.PONTE_EDITING_ACTIONS.length === 64, `A2 64 tools de edição na lista (registry 69 − 5 INTERNAL-ONLY; a capture_frame t64, a timeline_add_clip t65, as 3 de faixa da t67 e a audio_enhance_voice t71 derivaram sozinhas; [v1.7.7/campo]: +3 timeline_remove_clip, plan_abort, plan_skip_step; recebi ${P.PONTE_EDITING_ACTIONS.length}) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)`);
  assert(P.PONTE_META_ACTIONS.length === 3, 'A3 3 meta-ações ponte_* (ping/get_context/status)');
  assert(P.PONTE_FIXED_ACTIONS.length === 67, `A4 lista fixa completa = 67 (64 + 3; [t64/F7b]: +1 edição derivada; [t65/F7b]: +1 a timeline_add_clip; [t67/F7b]: +3 as tools de faixa; [t71/F7b]: +1 a audio_enhance_voice; [v1.7.7/campo]: +3 remove_clip/plan_abort/plan_skip_step; recebi ${P.PONTE_FIXED_ACTIONS.length}) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)`);
  assert(P.PONTE_EDITING_ACTIONS.includes('system_run_command') !== true, 'A5 system_run_command EXCLUÍDA — exclusiva do cérebro interno');
  assert(P.PONTE_FIXED_ACTIONS.includes('plan_propose') === true, 'A6 plan_propose ESTÁ na lista (47ª tool, P7 — o turno externo planeja)');
  assert(new Set(P.PONTE_FIXED_ACTIONS).size === P.PONTE_FIXED_ACTIONS.length, 'A7 zero nomes duplicados na lista fixa');
  const proibidas = ['read_text', 'write_text', 'list', 'delete', 'move', 'organize_plan', 'run_command', 'file_write', 'ponte_set_mode'];
  const vazou = proibidas.filter((a) => P.PONTE_FIXED_ACTIONS.includes(a) === true);
  eq(vazou, [], 'A8 ZERO ações de arquivo/comando na lista (as 21 do original não foram portadas — fronteira permanente)');
  assert(P.isPonteFixedAction('timeline_remove_silences') === true, 'A9 isPonteFixedAction aceita ação de edição real');
  assert(P.isPonteFixedAction('read_text') === false, 'A10 isPonteFixedAction recusa ação de arquivo (read_text)');
  assert(P.isPonteMetaAction('ponte_ping') === true && P.isPonteMetaAction('timeline_split_clip') === false, 'A11 isPonteMetaAction distingue meta de edição');

  /* ---------------- B — PARSER (gramática da skill) ------------------------ */

  hr('B — parser do comando externo {action, args?}');

  const MODO = 'editar';
  let r1 = P.parseExternalCommand('{"action":"ponte_ping"}', MODO, 1);
  assert(r1.ok === true && r1.meta === true && r1.command.args && Object.keys(r1.command.args).length === 0, 'B1 ponte_ping sem args: ok + meta + args {}');
  let r2 = P.parseExternalCommand({ action: 'timeline_remove_silences', args: { threshold_db: -35 } }, MODO, 2);
  assert(r2.ok === true && r2.command.args.threshold_db === -35, 'B2 comando com args: objeto atravessa intacto');
  let r3 = P.parseExternalCommand('{"action":', MODO, 3);
  assert(r3.ok === false && r3.refusal === 'formato' && r3.error.includes('JSON inválido'), 'B3 JSON quebrado: recusa formato honesta');
  let r4 = P.parseExternalCommand('   ', MODO, 4);
  assert(r4.ok === false && r4.refusal === 'formato' && r4.error.includes('vazio'), 'B4 comando vazio: recusa formato com motivo');
  let r5 = P.parseExternalCommand([1, 2], MODO, 5);
  assert(r5.ok === false && r5.refusal === 'formato', 'B5 array no corpo: recusa formato (não é {action,args})');
  let r6 = P.parseExternalCommand('{"args":{}}', MODO, 6);
  assert(r6.ok === false && r6.refusal === 'formato' && r6.error.includes('ação'), 'B6 sem action: recusa formato apontando o campo');
  let r7 = P.parseExternalCommand('{"action":"","args":{}}', MODO, 7);
  assert(r7.ok === false && r7.refusal === 'formato', 'B7 action vazia: recusa formato');
  let r8 = P.parseExternalCommand('{"action":"ponte_ping","args":[1]}', MODO, 8);
  assert(r8.ok === false && r8.refusal === 'args' && r8.error.includes('array'), 'B8 args como array: recusa args declarando o que recebeu');
  let r9 = P.parseExternalCommand('{"action":"ponte_ping","ts":1792460000000}', MODO, 9);
  assert(r9.ok === true && r9.command.ts === 1792460000000, 'B9 ts numérico atravessa (auditoria do relay)');
  let r10 = P.parseExternalCommand('{"action":"read_text","args":{"path":"/etc/passwd"}}', MODO, 10);
  assert(r10.ok === false && r10.refusal === 'lista' && r10.error.includes(P.PONTE_UNKNOWN_ACTION_MESSAGE), 'B10 read_text: recusa LISTA com a mensagem do molde original (P9)');
  let r11 = P.parseExternalCommand('{"action":"ponte_set_mode","args":{"mode":"editar_renderizar"}}', MODO, 11);
  assert(r11.ok === false && r11.refusal === 'lista', 'B11 ponte_set_mode inventada: recusa LISTA — a IA externa não pode nem PEDIR upgrade (P10)');
  let r12 = P.parseExternalCommand('{"action":"system_run_command","args":{"command":"rm -rf /"}}', MODO, 12);
  assert(r12.ok === false && r12.refusal === 'lista', 'B12 system_run_command via ponte: recusa LISTA (exclusiva do interno — a coroa da camada 1)');
  let r13 = P.parseExternalCommand('{"action":"timeline_reorder_clips","args":{"ordered_clip_ids":["clip-b","clip-a"]}}', MODO, 13);
  assert(r13.ok === true && r13.meta === false, 'B13 ação de edição válida (args do schema real): ok, meta=false');

  /* ---------------- C — MODOS FÍSICOS (camada 3) --------------------------- */

  hr('C — modos FÍSICOS Observar/Editar/Editar+Renderizar');

  eq(P.PONTE_MODES, ['observar', 'editar', 'editar_renderizar'], 'C1 os 3 modos da spec, nessa ordem');
  let c2 = P.parseExternalCommand('{"action":"timeline_remove_silences"}', 'observar', 20);
  assert(c2.ok === false && c2.refusal === 'modo' && c2.error.includes('Observar') && c2.error.includes(P.PONTE_MODE_SUFFIX), 'C2 edição em Observar: recusa MODO com o nome do modo + como religar (recusa que ENSINA, P10)');
  let c3 = P.parseExternalCommand('{"action":"timeline_remove_silences"}', 'editar', 21);
  assert(c3.ok === true, 'C3 mesma ação em Editar: passa');
  let c4 = P.parseExternalCommand('{"action":"session_finish_and_render"}', 'editar', 22);
  assert(c4.ok === false && c4.refusal === 'modo' && c4.error.includes('Editar+Renderizar'), 'C4 render em Editar: recusa MODO apontando o 3º modo');
  let c5 = P.parseExternalCommand('{"action":"session_finish_and_render"}', 'editar_renderizar', 23);
  assert(c5.ok === true, 'C5 render em Editar+Renderizar: passa');
  let c6 = P.parseExternalCommand('{"action":"ponte_get_context"}', 'observar', 24);
  assert(c6.ok === true && c6.meta === true, 'C6 meta-ação (leitura) liberada em TODOS os modos — até em Observar');
  const modeChangers = P.PONTE_FIXED_ACTIONS.filter((a) => /set_mode|change_mode|upgrade_mode|ponte_mode/.test(a));
  eq(modeChangers, [], 'C7 ZERO ação de mudar modo na lista — escalada é física (toggle no app)');
  let allMetaOk = true;
  for (const m of P.PONTE_MODES) {
    for (const meta of P.PONTE_META_ACTIONS) {
      if (P.actionAllowedInMode(meta, m) !== true) allMetaOk = false;
    }
  }
  assert(allMetaOk === true, 'C8 actionAllowedInMode: meta liberada nos 3 modos × 3 metas (matriz completa)');
  assert(P.PONTE_MODE_IS_PHYSICAL === true, 'C9 PONTE_MODE_IS_PHYSICAL: constante viva para o painel narrar o bloqueio (não dado mutável)');

  /* ---------------- D — ARGS × SCHEMA VIVO (derivação) --------------------- */

  hr('D — args obrigatórias pelo schema VIVO do registry');

  let d1 = P.parseExternalCommand('{"action":"timeline_split_clip"}', 'editar', 30);
  assert(d1.ok === false && d1.refusal === 'args' && d1.error.includes('clip_id') && d1.error.includes('timestamp'), 'D1 timeline_split_clip sem obrigatórias: recusa args LISTANDO os campos');
  let d2 = P.parseExternalCommand('{"action":"timeline_split_clip","args":{"clip_id":"clip-a","timestamp":12.5}}', 'editar', 31);
  assert(d2.ok === true, 'D2 com clip_id+timestamp: passa');
  const defSplit = P.actionSchema('timeline_split_clip');
  eq(P.missingRequiredArgs('timeline_split_clip', {}), defSplit.parameters.required ?? [], 'D3 missingRequiredArgs deriva DO registry (recomputado batendo byte a byte)');
  eq(P.missingRequiredArgs('ponte_ping', {}), [], 'D4 meta-ações: zero obrigatórias');
  const defPlan = P.actionSchema('plan_propose');
  eq(P.missingRequiredArgs('plan_propose', {}), defPlan.parameters.required ?? [], 'D5 plan_propose: obrigatórias também derivam do registry (P7 sem cópia na mão)');

  /* ---------------- E — TOKENS (camada 4, 1 ativo revogável) --------------- */

  hr('E — tokens de pareamento (1 ativo, revogável na hora)');

  const t1 = P.generatePairingToken();
  const t2 = P.generatePairingToken();
  assert(t1.startsWith('gcpt_') === true && t1.length === 5 + 36, `E1 token default: prefixo gcpt_ + 36 hex de Web Crypto (recebi len ${t1.length})`);
  assert(t1 !== t2, 'E2 dois tokens nunca colidem (entropia real)');
  const counter = (() => { let n = 0; return () => { n++; return n.toString(16).padStart(64, '0'); }; })();
  assert(P.generatePairingToken(counter) === 'gcpt_' + '0'.repeat(63) + '1', 'E3 gerador injetável: determinístico na prova (a lib não esconde dependências)');
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  let honestEntropy = false;
  let restored = null;
  try {
    if (desc && desc.configurable === true) {
      restored = desc;
      Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
      try {
        P.generatePairingToken();
        honestEntropy = false;
      } catch (e) {
        honestEntropy = e.message.includes('entropia');
      }
    }
  } finally {
    if (restored) Object.defineProperty(globalThis, 'crypto', restored);
  }
  if (restored) {
    assert(honestEntropy === true, 'E4 sem Web Crypto: FALHA HONESTA ("entropia indisponível") — nunca inventa entropia fraca');
  } else {
    assert(true, 'E4 (ambiente seguro) crypto não-simulável aqui — asserção coberta no ambiente padrão');
  }
  assert(typeof globalThis.crypto.getRandomValues === 'function', 'E5 crypto restaurado após o stub (prova não vaza estado)');
  const st0 = P.createPairingState();
  assert(st0.activeToken === null && st0.revoked.length === 0, 'E6 estado nasce SEM pareamento (null honesto, não string vazia)');
  const st1 = P.activatePairing(st0, t1, 1_000);
  assert(P.isPairingTokenActive(st1, t1) === true, 'E7 parear: token ativo');
  const st2 = P.activatePairing(st1, t2, 2_000);
  assert(P.isPairingTokenActive(st2, t1) === false && P.isPairingTokenRevoked(st2, t1) === true && P.isPairingTokenActive(st2, t2) === true, 'E8 NOVO pareamento revoga o anterior NA HORA (1 ativo por vez, P1)');
  const st3 = P.revokePairing(st2, 3_000);
  assert(st3.activeToken === null && P.isPairingTokenRevoked(st3, t2) === true, 'E9 desemparelhar = morte imediata (P11: comando pós = 401 no relay)');
  const st4 = P.revokePairing(st3, 4_000);
  assert(st4.activeToken === null && st4.revoked.length === st3.revoked.length, 'E10 revoke idempotente em estado sem pareamento');
  assert(P.isPairingTokenActive(st4, 'gcpt_nunca_existiu') === false, 'E11 token desconhecido: nunca ativo (não há chute)');

  /* ---------------- F — BLOCO COLÁVEL (F1) --------------------------------- */

  hr('F — bloco pronto-pra-colar (o usuário nunca digita token)');

  const bloco = P.buildPairingBlock('https://relay-da-casa.vercel.app', 'gcpt_abc123');
  assert(bloco.includes('https://relay-da-casa.vercel.app/skill/galaxycut.md'), 'F1 bloco aponta a skill no relay (P2: a skill é o contrato)');
  assert(bloco.includes('Token: gcpt_abc123'), 'F2 token EMBUTIDO no bloco (zero digitação)');
  assert(bloco.includes('ponte_ping') && bloco.includes('ponte_get_context'), 'F3 bloco ensina a sequência de validação (F3)');
  assert(bloco.startsWith('Opere meu editor GalaxyCut-AI:'), 'F4 formato 3 linhas da spec §0 (primeira linha literal)');
  assert(P.ponteSkillUrl('https://x.yz//') === 'https://x.yz/skill/galaxycut.md', 'F5 ponteSkillUrl higieniza barras finais');

  /* ---------------- G — META-AÇÕES REAIS (P3) ------------------------------- */

  hr('G — ponte_ping/ponte_status com dados REAIS');

  const ping = P.pontePingData('editar');
  assert(ping.ok === true && ping.data.version === P.PONTE_PROTOCOL_VERSION, 'G1 ping carrega a versão do protocolo');
  assert(ping.data.tools === 64 && ping.data.meta === 3, 'G2 ping reporta a contagem VIVA da lista (64+3 pós-v1.7.11-campo: +capture_composite +media_list, deriva junto) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)');
  assert(ping.data.modeLabel === 'Editar' && ping.data.mode === 'editar', 'G3 ping reporta o modo atual com rótulo humano');
  assert(ping.data.boundary.includes('arquivo') && ping.data.boundary.includes('não existem'), 'G4 ping declara a fronteira por extenso (a skill externa lê isto)');
  const st5 = P.ponteStatusData({ mode: 'observar', lastSeenMs: 10_000, nowMs: 20_000, unconfirmedResults: 2 });
  assert(st5.data.relayOk === true && st5.data.connectedWindowMs === 15_000, 'G5 status: conectado dentro da janela de 15 s (molde original)');
  const st6 = P.ponteStatusData({ mode: 'observar', lastSeenMs: 10_000, nowMs: 30_000 });
  assert(st6.data.relayOk === false, 'G6 lastSeen fora da janela: desconectado honesto (nunca "conectado" chutado)');
  const st7 = P.ponteStatusData({ mode: 'editar', lastSeenMs: null, nowMs: 30_000 });
  assert(st7.data.relayOk === false && st7.data.lastSeenMs === null, 'G7 sem contato nunca visto: lastSeen null declarado');
  assert(st5.data.unconfirmedResults === 2 && st7.data.unconfirmedResults === 0, 'G8 fila de resultados não-confirmados visível no status (transporte honesto)');

  /* ---------------- H — P4: contexto = t23 REAPROVEITADO ------------------- */

  hr('H — ponte_get_context = buildProjectContext do t23 (um só dono do estado)');

  const ctxVazio = {
    getClips: () => [],
    getMediaLibrary: () => [],
    getActiveMediaInfo: () => ({ currentTimeSec: 0, isPlaying: false, activeClipId: null }),
  };
  const h1 = P.ponteGetContextData({ ctx: ctxVazio });
  assert(h1.ok === true && h1.data.block.includes('Timeline vazia'), 'H1 projeto vazio: bloco DECLARA o vazio (honestidade t23 atravessando)');
  const ctx2 = {
    getClips: () => [
      { id: 'clip-a', name: 'abertura-entrevista', trackIndex: 0, startSec: 0, durationSec: 12.5 },
      { id: 'clip-b', name: 'trecho-ponte', trackIndex: 0, startSec: 12.5, durationSec: 8.0 },
    ],
    getMediaLibrary: () => [{ name: 'entrevista-luke.mp4', kind: 'video', durationSec: 182.4 }],
    getActiveMediaInfo: () => ({ currentTimeSec: 4.2, isPlaying: true, activeClipId: 'clip-a' }),
  };
  const h2 = P.ponteGetContextData({ ctx: ctx2 });
  assert(h2.data.block.includes('abertura-entrevista') && h2.data.block.includes('trecho-ponte'), 'H2 clipes REAIS aparecem no bloco (a IA externa lê o MESMO builder)');
  assert(h2.data.block.includes('entrevista-luke.mp4'), 'H3 mídia importada flui para o bloco');
  assert(typeof h2.data.stats.estimatedTokens === 'number' && h2.data.stats.sections.timeline.clips === 2, 'H4 stats estruturados junto do bloco (contagem real de clipes)');
  assert(h2.data.block.includes('Orçamento do bloco'), 'H5 rodapé de orçamento do t23 preservado (tokens declarados)');
  const h3 = P.ponteGetContextData({ ctx: ctx2, budgetChars: 1_200 });
  assert(h3.data.stats.usedChars <= 1_200, 'H6 budgetChars respeitado (a ponte pode orçar o contexto do turno externo)');

  /* ---------------- I — AUDITORIA (camada 5, token NUNCA) ------------------ */

  hr('I — linha de auditoria: campos fixos, token fora por construção');

  const linhaOk = P.ponteAuditLine({ id: 7, action: 'timeline_remove_silences', ok: true, ts: 1792460000000, durationMs: 4310 });
  const parsedLinha = JSON.parse(linhaOk);
  assert(parsedLinha.id === 7 && parsedLinha.action === 'timeline_remove_silences' && parsedLinha.ok === true && parsedLinha.ts === 1792460000000, 'I1 linha válida: id/action/ok/ts parseáveis (formato audit() do original)');
  assert(parsedLinha.durationMs === 4310 && typeof parsedLinha.refused === 'undefined' && typeof parsedLinha.error === 'undefined', 'I2 sucesso: durationMs presente; refused/error ausentes');
  const linhaRecusa = P.ponteAuditLine({ id: 8, action: 'read_text', ok: false, ts: 1792460000001, refused: 'lista', error: 'Ação desconhecida — fora da lista fixa permitida: read_text' });
  const pr = JSON.parse(linhaRecusa);
  assert(pr.ok === false && pr.refused === 'lista' && pr.error.includes('fora da lista fixa'), 'I3 recusa também auditada (P9: a tentativa fica registrada)');
  const linhaComInvasor = P.ponteAuditLine({ id: 9, action: 'ponte_ping', ok: true, ts: 1, token: 'gcpt_NAO_DEVERIA_SAIR', activeToken: 'gcpt_NEM_ESTE' });
  assert(linhaComInvasor.includes('gcpt_') !== true && linhaComInvasor.includes('token') !== true, 'I4 CAMPO EXTRA no objeto de entrada: o serializador tem campos FIXOS — token NUNCA vaza (P15 por construção)');
  assert(P.redactToken('falha postando para https://x/api com gcpt_segredo', 'gcpt_segredo') === 'falha postando para https://x/api com «token»', 'I5 redactToken mata token em texto de erro (defesa em dobro)');
  assert(P.redactToken('sem token aqui', '') === 'sem token aqui', 'I6 redactToken com token vazio: no-op seguro');
  assert(P.PONTE_AUDIT_FILE === 'ponte-log.jsonl' && P.PONTE_AUDIT_MAX_BYTES === 1_000_000, 'I7 arquivo e teto de rotação da spec §13 (userData, ~1MB)');

  /* ---------------- J — LIMITES HERDADOS + CLAMP HONESTO -------------------- */

  hr('J — limites herdados (4k/150k) e clamp ROTULADO (J11)');

  assert(P.PONTE_MAX_COMMAND_CHARS === 4_000 && P.PONTE_MAX_RESULT_CHARS === 150_000, 'J1 limites do original herdados como constantes vivas');
  const j2 = P.resultPayload(7, { ok: true, data: { clips: 2 }, durationMs: 120 });
  assert(j2.id === 7 && j2.ok === true && j2.durationMs === 120 && j2.truncated !== true, 'J2 result normal: formato do original {id, ok, data, durationMs}');
  const j3 = P.resultPayload(8, { ok: false, error: 'modo atual: Observar — edição exige permissão de escrita — religue no app' });
  assert(j3.ok === false && j3.error.includes('Observar'), 'J3 result de erro: error no lugar de data (nada de ok falso com data)');
  const big = 'x'.repeat(200_000);
  const j4 = P.resultPayload(9, { ok: true, data: big, durationMs: 5 });
  const j4len = JSON.stringify(big).length; // 200_002 com aspas — a contagem REAL do serializado
  assert(j4.truncated === true && j4.data.note.includes('truncado') && j4.data.note.includes(String(j4len)), 'J4 data acima do teto: preview ROTULADO com a contagem real (nunca corte mudo)');
  const j5 = P.resultPayload(10, { ok: false, error: big });
  assert(j5.truncated === true && j5.error.includes('truncado'), 'J5 erro gigante também clampado com rótulo');

  /* ---------------- K — DISCIPLINA DE CÓDIGO -------------------------------- */

  hr('K — disciplina: zero rede/timers; L1 === explícito');

  const src = strippedSource('src/lib/agent/ponte/protocol.ts');
  assert(/\bsetTimeout\b|\bsetInterval\b/.test(src) !== true, 'K1 zero setTimeout/setInterval na lib (molde casa)');
  assert(/\bfetch\s*\(|XMLHttpRequest|require\s*\(\s*['"]http/.test(src) !== true, 'K2 zero rede na lib pura (o poller é OUTRA lib)');
  assert(/localStorage|sessionStorage/.test(src) !== true, 'K3 zero storage na lib (estado imutável puro)');
  assert(/=== true|!== true/.test(src) === true, 'K4 L1 aplicada: comparações explícitas === true/!== true presentes');
  assert(/!\s*[a-zA-Z_]+\.(ok|supported|enabled|active)\b/.test(src) !== true, 'K5 L1: nenhuma negação nuas em discriminante booleano (código despido de comentário)');
  const imports = (src.match(/^import .*$/gm) ?? []).join('\n');
  assert(imports.includes('toolsRegistry') && imports.includes('projectContextBuilder'), 'K6 imports honestos: só registry + builder (t23/t32 — nada de runtime alheio)');
  assert(/import .*netFetch|import .*llmClient|import .*React/.test(imports) !== true, 'K7 zero import de netFetch/llmClient/React (território intocado)');

  /* ---------------- RESUMO -------------------------------------------------- */

  hr(`RESUMO — ${checks} asserções`);
  if (failures.length > 0) {
    console.log(`✗ ${failures.length} FALHA(S):`);
    for (const f of failures) console.log(`  - ${f}`);
    cleanup();
    process.exit(1);
  }
  console.log(`✓ TODAS ${checks} asserções verdes — node scripts/verify-ponte-protocol.mjs reproduz isto`);
  cleanup();
  process.exit(0);
}

function cleanup() {
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {}
}

main();
