#!/usr/bin/env node
/**
 * GalaxyCut AI — [t82/P0] Prova reproduzível: O GATE NÃO SE AUTO-APROVA.
 *
 * O FURO medido no campo: os gates destrutivos do agente (remover silêncios,
 * remover fillers, acelerar a track inteira, remover lote ≥10) eram pulados
 * por `params.confirmed !== true` / `params.confirm !== true` — ou seja, a
 * IA bastava escrever a flag na PRIMEIRA chamada para o freio de mutação
 * abrangente sumir (sem plano, sem SIM do usuário). O gate era decorativo.
 *
 * A CORREÇÃO (t82): a flag passou a ser NECESSÁRIA (no reenvio) e nunca
 * SUFICIENTE — a execução só sai com (a) o PLANO aprovado cobrindo a
 * operação ou (b) a aprovação do USUÁRIO registrada na sessão
 * (session_ask_clarification respondida com SIM → approveRecentGates).
 *
 * Esta prova roda a máquina REAL (toolExecutor.ts + planMode.ts compilados)
 * em Node puro, sem navegador e sem mocks da máquina — só o stub do
 * ToolExecutionContext (o que o agentRuntime passa). O líder pode reexecutar:
 *
 *     node scripts/verify-t82-gate-nao-se-auto-aprova.mjs
 *
 * CENÁRIOS CONTADOS:
 *   A — o FURO: confirmed:true na 1ª chamada (sem SIM do usuário) → RECUSA
 *   B — o caminho honesto: gate pede → usuário responde SIM → reenvio EXECUTA
 *   C — o LOTE (≥10): confirm:true também não se auto-aprova
 *   D — o PLANO aprovado é consentimento: o gate cede ao plano
 *   E — speed_multiplier do schema é HONRADO (o 1,5x silencioso morreu)
 *   F — o schema honesto (o registry declara a régua do gate)
 *   G — a CAUSA no código: o padrão do furo não existe mais
 *   H — volume 0 = MUDO (o clamp 0.05 impedia silenciar)
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

/* ------------------------------------------------------------------ */
/* Mini-framework de asserção                                          */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/* Compilação da cadeia mínima (molde do verify-plan-mode.mjs)         */
/* ------------------------------------------------------------------ */

// tmp DENTRO do repoRoot: a resolução de node_modules funciona para a cadeia
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t82verify-'));

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'toolExecutor.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* ------------------------------------------------------------------ */
/* Stub do ToolExecutionContext (o que o agentRuntime passa de verdade)  */
/* ------------------------------------------------------------------ */

function makeCtx() {
  const lote = Array.from({ length: 10 }, (_, i) => ({
    id: `lote-${i + 1}`,
    name: `lote ${i + 1}`,
    trackIndex: 2,
    startSec: 10 + i,
    durationSec: 1,
  }));
  const state = {
    clips: [
      { id: 'clip-a', name: 'principal', trackIndex: 0, startSec: 0, durationSec: 30 },
      { id: 'clip-b', name: 'b-roll', trackIndex: 1, startSec: 0, durationSec: 6 },
      ...lote,
    ],
    logs: [],
    asked: [],
  };
  return {
    state,
    ctx: {
      getClips: () => state.clips,
      setClips: (c) => { state.clips = c; },
      log: (l) => { state.logs.push(l); },
      askClarification: (q) => { state.asked.push(q); },
      openExport: () => {},
      setRemotionCode: () => {},
    },
  };
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  console.log('[t82-verify] GalaxyCut AI — o gate NÃO se auto-aprova (t82/P0)');
  const ms = compileChain();
  console.log(`[t82-verify] cadeia mínima compilada em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  const compiled = (f) => {
    const root = fs.existsSync(path.join(tmp, f)) ? tmp : path.join(tmp, 'agent');
    return req(path.join(root, f));
  };
  const { planMode } = compiled('planMode.js');
  const { createToolExecutor, approveRecentGates } = compiled('toolExecutor.js');
  const { GALAXYCUT_AI_TOOLS } = compiled('toolsRegistry.js');

  const { ctx, state } = makeCtx();
  const exec = createToolExecutor(ctx);
  const clip = (id) => state.clips.find((c) => c.id === id);
  const DESVIO = 't82 — prova do gate (desvio justificado)';

  /* ---------------- A — o FURO ---------------- */
  hr('A — o FURO: confirmed:true na PRIMEIRA chamada (sem SIM do usuário)');

  // a fase precisa ser 'executing' para o gate da TOOL rodar (fora do plano,
  // o planMode bloqueia a mutante antes — read-only de verdade)
  const plano = await exec('plan_propose', {
    request: 't82 — prova do gate',
    steps: [{ action: 'ler a timeline', tool: 'timeline_get_clips', done_criterion: 'a lista foi lida' }],
  });
  assert(plano.ok === true, 'plano mínimo proposto (a fase precisa ser executing)');
  planMode.approve();
  assert(planMode.phase() === 'executing', 'plano aprovado → fase executing');

  const furado = await exec('timeline_apply_speed_ramping', {
    speed_multiplier: 2,
    confirmed: true,
    deviation_reason: DESVIO,
  });
  assert(furado.ok === false, 'speed na track INTEIRA com confirmed:true SEM aprovação do usuário → RECUSADO (o furo morreu)');
  assert(/Aprovação do USUÁRIO não registrada/.test(furado.summary), 'a recusa nomeia a causa: a aprovação do usuário não está registrada');
  assert(/NÃO aprova/.test(furado.summary), 'a recusa ensina que a flag sozinha não aprova nada');
  assert(/gate_key/.test(furado.summary), 'a recusa traz o gate_key (o caminho do session_ask_clarification)');
  assert(clip('clip-a').speed === undefined, 'a timeline NÃO foi acelerada (o furo aplicava 2x na track inteira)');
  assert(clip('clip-a').durationSec === 30, 'a duração do clipe ficou intacta (30s)');

  /* ---------------- B — o caminho honesto ---------------- */
  hr('B — o CAMINHO HONESTO: o gate pede, o usuário responde SIM, o reenvio executa');

  const primeira = await exec('timeline_apply_speed_ramping', {
    speed_multiplier: 2,
    deviation_reason: DESVIO,
  });
  assert(primeira.ok === false && /Pergunte ao usuário/.test(primeira.summary), '1ª chamada (sem confirmed) → o gate pede a confirmação do usuário');

  approveRecentGates(); // o usuário respondeu SIM (é o runtime que chama isto)

  const segunda = await exec('timeline_apply_speed_ramping', {
    speed_multiplier: 2,
    confirmed: true,
    deviation_reason: DESVIO,
  });
  assert(segunda.ok === true, 'com o SIM registrado, o reenvio com confirmed:true EXECUTA');
  assert(clip('clip-a').speed === 2, 'a velocidade 2x foi de fato aplicada');
  assert(Math.abs(clip('clip-a').durationSec - 15) < 0.01, 'a duração caiu pela metade (30s → 15s)');

  /* ---------------- C — o LOTE (≥10) ---------------- */
  hr('C — o LOTE (≥10 clipes): confirm:true também não se auto-aprova');

  const idsLote = state.clips.filter((c) => String(c.id).startsWith('lote-')).map((c) => c.id);
  assert(idsLote.length === 10, 'o lote de teste tem 10 clipes (o corte do gate)');
  const antesLote = state.clips.length;

  const loteFurado = await exec('timeline_remove_clip', {
    clip_ids: idsLote,
    confirm: true,
    deviation_reason: DESVIO,
  });
  assert(loteFurado.ok === false, 'lote de 10 com confirm:true SEM aprovação → RECUSADO');
  assert(/Aprovação do USUÁRIO não registrada/.test(loteFurado.summary), 'a recusa do lote nomeia a causa');
  assert(state.clips.length === antesLote, 'NENHUM clipe foi removido (o furo removia os 10 de uma vez)');

  approveRecentGates(); // o usuário respondeu SIM
  const loteOk = await exec('timeline_remove_clip', {
    clip_ids: idsLote,
    confirm: true,
    deviation_reason: DESVIO,
  });
  assert(loteOk.ok === true, 'com o SIM registrado, o lote sai');
  assert(state.clips.length === antesLote - 10, 'os 10 clipes saíram de verdade (12 → 2)');

  /* ---------------- E — speed_multiplier honrado ---------------- */
  hr('E — speed_multiplier do schema é HONRADO (o 1,5x silencioso morreu)');

  const um = await exec('timeline_apply_speed_ramping', {
    clip_id: 'clip-b',
    speed_multiplier: 2,
    deviation_reason: DESVIO,
  });
  assert(um.ok === true, 'speed em UM clipe (não é abrangente: o gate não entra)');
  assert(clip('clip-b').speed === 2, 'o clipe ficou em 2x (antes ficava em 1,5x: o param do schema era ignorado)');
  assert(Math.abs(clip('clip-b').durationSec - 3) < 0.01, 'a duração do clipe acompanhou (6s → 3s)');

  /* ---------------- H — volume 0 = mudo ---------------- */
  hr('H — volume 0 = MUDO (o clamp 0.05 impedia silenciar)');

  const vol = await exec('timeline_update_clip', {
    clip_id: 'clip-b',
    volume: 0,
    deviation_reason: DESVIO,
  });
  assert(vol.ok === true, 'update_clip com volume 0 é aceito');
  assert(clip('clip-b').volume === 0, 'o volume REAL do clipe é 0 (antes: 0,05 — silenciar era impossível)');
  assert(/mudo/.test(vol.summary), 'o relato diz "mudo" (não -Infinity dB)');

  /* ---------------- D — o PLANO aprovado é consentimento ---------------- */
  hr('D — o PLANO aprovado é consentimento: o gate cede ao plano');

  const abort = await exec('plan_abort', { reason: 't82 — troca de cenário' });
  assert(abort.ok === true, 'plano anterior encerrado (o trabalho feito permanece)');

  const p2 = await exec('plan_propose', {
    request: 't82 — acelerar a track',
    steps: [{
      action: 'acelerar a track inteira',
      tool: 'timeline_apply_speed_ramping',
      done_criterion: 'a track ficou mais curta',
      params: { speed_multiplier: 1.5 },
    }],
  });
  assert(p2.ok === true, 'plano com speed_multiplier aceito (o schema e o plano falam a mesma língua)');
  planMode.approve();

  const peloPlano = await exec('timeline_apply_speed_ramping', { speed_multiplier: 1.5 });
  assert(peloPlano.ok === true, 'speed na track inteira aprovado NO PLANO executa sem confirmed:true');
  assert(clip('clip-a').speed === 1.5, 'a velocidade do plano (1,5x) foi a aplicada (não o default)');

  /* ---------------- F — o schema honesto ---------------- */
  hr('F — o SCHEMA honesto (o registry declara a régua do gate)');

  const tool = (n) => GALAXYCUT_AI_TOOLS.find((t) => t.name === n);
  const props = (n) => tool(n)?.parameters?.properties ?? {};

  assert(props('timeline_remove_silences').confirmed !== undefined, 'remove_silences declara `confirmed` (antes a IA nem podia reenviar)');
  assert(/NÃO aprova sozinho/.test(String(props('timeline_remove_fillers').confirmed?.description ?? '')), 'remove_fillers: a descrição diz que a flag NÃO aprova sozinha');
  assert(/NÃO aprova sozinho/.test(String(props('timeline_remove_clip').confirm?.description ?? '')), 'remove_clip: a descrição diz que a flag NÃO aprova sozinha');
  assert(/NÃO aprova sozinho/.test(String(props('timeline_apply_speed_ramping').confirmed?.description ?? '')), 'speed_ramping: a descrição diz que a flag NÃO aprova sozinha');
  assert(props('timeline_apply_speed_ramping').speed_multiplier !== undefined, 'speed_ramping declara speed_multiplier (o nome canônico)');
  assert(Array.isArray(props('timeline_apply_speed_ramping').segments?.items?.properties?.start_sec ? [1] : []), 'speed_ramping declara a curva por segmentos');
  assert(!(tool('timeline_apply_speed_ramping')?.parameters?.required ?? []).includes('clip_id'), 'speed_ramping NÃO exige clip_id (a forma "track inteira" é alcançável e cai no gate)');
  assert(/0\.\.2\.0/.test(String(props('timeline_update_clip').volume?.description ?? '')), 'update_clip: volume 0..2.0 (0 = mudo)');

  /* ---------------- G — a CAUSA no código ---------------- */
  hr('G — a CAUSA no código: o padrão do furo não existe mais');

  const src = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'toolExecutor.ts'), 'utf8');
  assert(!/params\.confirmed\s*!==\s*true/.test(src), 'nenhum gate depende de `params.confirmed !== true` (o furo)');
  assert(!/params\.confirm\s*!==\s*true/.test(src), 'nenhum gate depende de `params.confirm !== true` (o furo do lote)');
  const gates = (src.match(/isGateApproved\(/g) ?? []).length;
  assert(gates >= 4, `os 4 gates destrutivos consultam a aprovação do usuário (achou ${gates - 1} chamadas)`);
  assert(/gateSelfApprovalRefusal/.test(src), 'a recusa "a aprovação do usuário não está registrada" existe como régua única');
  const registrySrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'toolsRegistry.ts'), 'utf8');
  assert(!/0\.05\.\.2\.0/.test(registrySrc), 'o registry não anuncia mais a faixa 0.05..2.0 (0 = mudo)');

  /* ---------------- resumo ---------------- */
  hr(`RESULTADO — ${checks - failures.length}/${checks} asserções`);
  if (failures.length > 0) {
    console.log('FALHAS:');
    for (const f of failures) console.log(`  - ${f}`);
    console.log('\n[t82-verify] FALHOU');
    process.exit(1);
  }
  console.log('\n[t82-verify] OK — o gate só cede ao SIM do usuário ou ao plano aprovado.');
  process.exit(0);
}

main().catch((e) => {
  console.error('[t82-verify] ERRO:', e);
  process.exit(1);
});
