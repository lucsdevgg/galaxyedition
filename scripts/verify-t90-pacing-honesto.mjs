#!/usr/bin/env node
/**
 * GalaxyCut AI — [t90/P0] Prova reproduzível: O PACING É RETIME, NÃO CORTE NOVO.
 *
 * O campo mediu (feedback v1.7.11, F3): `timeline_apply_pacing_curve`
 * prometia "cadência média de cortes" com `target_avg_shot_duration_sec` e
 * `style_preset`, mas o dispatch caía no `applySpeed`, que IGNORAVA os dois
 * e aplicava 1,5× fixo na V1 — sem número, sem antes/depois e sem dizer que
 * o alvo não foi cumprido.
 *
 * A cura provada aqui:
 *   A — OFFSET NA FONTE: timeline ⇄ arquivo com speed/inPoint (split não
 *       volta ao zero; retime preserva o trecho)
 *   B — O PACING HONESTO: alvo/preset honrados, teto por preset, média
 *       antes/depois, residual declarado, cuts_created = 0
 *   C — O EXECUTOR USA A LIB: pacing deixa de cair no applySpeed; split,
 *       remove_silences, remove_fillers e a curva por segmentos propagam
 *       inPoint/outPoint; a prévia e a ponte leem o MESMO trecho
 *   D — O PLANO ACEITA ALVO/PRESET (não só segments), com a régua única
 *   E — O SCHEMA ENSINA ANTES: retime, tetos e o caminho do residual
 *   F — O CONTRATO ENSINA A MESMA VERDADE + allowlist + âncoras COM CAUSA
 *
 * As libs são PURAS (Node-safe): a prova roda a decisão sem navegador.
 *
 *     node scripts/verify-t90-pacing-honesto.mjs
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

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
  const line = '='.repeat(70);
  console.log(`\n${line}\n${title}\n${line}`);
}

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t90verify-'));

function compileLibs() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'sourceOffset.ts'),
    path.join('src', 'lib', 'agent', 'pacingCurve.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

function read(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8');
}

async function main() {
  console.log('[t90-verify] GalaxyCut AI — o pacing é RETIME, não corte novo (t90)');
  const ms = compileLibs();
  console.log(`[t90-verify] libs puras compiladas em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  const compiled = (f) => {
    const root = fs.existsSync(path.join(tmp, f)) ? tmp : path.join(tmp, 'agent');
    return req(path.join(root, f));
  };
  const SO = compiled('sourceOffset.js');
  const PC = compiled('pacingCurve.js');

  /* ---------------- A — OFFSET NA FONTE ---------------- */
  hr('A — OFFSET NA FONTE: timeline ⇄ arquivo (speed + inPoint)');

  {
    const c = { startSec: 4, durationSec: 5, speed: 2, inPoint: 10 };
    assert(SO.clipSpeedOf(c) === 2 && SO.clipInPointOf(c) === 10, 'A1 speed 2× e inPoint 10s são lidos como estão');
    assert(SO.clipSourceDurationOf(c) === 10, 'A2 o trecho da fonte = 5s de timeline × 2× = 10s de arquivo');
    assert(SO.clipOutPointOf(c) === 20, 'A3 outPoint derivado = inPoint 10 + 10 = 20 (não confia no campo solto)');
    assert(SO.sourceTimeAt(c, 4) === 10 && SO.sourceTimeAt(c, 6) === 14, 'A4 fonte em t=4 é 10s e em t=6 é 14s (inPoint + (t−start)×speed)');
    assert(SO.timelineTimeAt(c, 14) === 6, 'A5 o INVERSO volta para t=6 (source ⇄ timeline é bijetivo)');
    const span = SO.sourceSpanForTimeline(c, 5, 7);
    assert(span && span.inPoint === 12 && span.outPoint === 16 && span.durationSec === 2, 'A6 o intervalo 5–7s da timeline consome 12–16s da fonte');
    assert(SO.sourceSpanForTimeline(c, 20, 22) === null, 'A7 fora do clipe → null (o caller recusa, não inventa)');
  }
  {
    const c = { startSec: 4, durationSec: 5, speed: 2, inPoint: 10 };
    const s = SO.splitSourceAt(c, 6);
    assert(s !== null && s.cutSourceSec === 14, 'A8 o corte em t=6 cai em 14s da FONTE (o número que a IA precisa ver)');
    assert(s.first.durationSec === 2 && s.first.inPoint === 10 && s.first.outPoint === 14, 'A9 primeiro pedaço: 2s de timeline, fonte 10–14');
    assert(s.second.startSec === 6 && s.second.durationSec === 3, 'A10 segundo pedaço começa em t=6 e dura 3s');
    assert(s.second.inPoint === 14 && s.second.outPoint === 20, 'A11 ★ o segundo NÃO volta ao zero: fonte 14–20 (o bug do split)');
    assert(SO.splitSourceAt(c, 4) === null && SO.splitSourceAt(c, 9) === null, 'A12 corte na borda/fora do clipe → null (recusa que ensina)');
  }
  {
    assert(SO.clipSpeedOf({ speed: 0 }) === 1 && SO.clipSpeedOf({ speed: Number.NaN }) === 1, 'A13 speed inválido → 1 (não explode)');
    assert(SO.clipSpeedOf({ speed: 100 }) === 16 && SO.clipSpeedOf({ speed: 0.01 }) === 0.0625, 'A14 o clamp é o MESMO do playback/export (0.0625..16)');
    assert(SO.clipInPointOf({ inPoint: -5 }) === 0 && SO.clipInPointOf({ inPoint: Number.NaN }) === 0, 'A15 inPoint negativo/NaN → 0');
    assert(SO.clipSourceDurationOf({ durationSec: -1 }) === 0, 'A16 duração inválida → trecho vazio (0), nunca negativo');
  }

  /* ---------------- B — O PACING HONESTO ---------------- */
  hr('B — O PACING HONESTO: alvo/preset honrados, teto, antes/depois e residual');

  {
    assert(PC.PACING_PRESETS.mrbeast_fast.targetSec === 1.6 && PC.PACING_PRESETS.mrbeast_fast.maxSpeed === 2.5, 'B1 preset mrbeast: 1,6s/tomada e teto 2,5×');
    assert(PC.PACING_PRESETS.educational_balanced.targetSec === 3 && PC.PACING_PRESETS.educational_balanced.maxSpeed === 1.75, 'B2 preset educacional: 3,0s e teto 1,75×');
    assert(PC.PACING_PRESETS.cinematic_calm.targetSec === 6 && PC.PACING_PRESETS.cinematic_calm.maxSpeed === 1.25, 'B3 preset cinema: 6,0s e teto 1,25×');
    assert(PC.PACING_PRESETS.custom.targetSec === null, 'B4 custom NÃO tem alvo implícito (exige o número)');
  }
  {
    const d = PC.resolvePacingTarget({});
    assert(d.ok && d.targetSec === 1.6 && d.preset === 'mrbeast_fast', 'B5 sem opções → preset default mrbeast 1,6s (o schema diz isso)');
    assert(d.notes.some((n) => /preset mrbeast_fast define 1\.6s/.test(n)), 'B6 a nota declara que o preset definiu o alvo (não é número escondido)');
    assert(PC.resolvePacingTarget({ stylePreset: 'educational_balanced' }).targetSec === 3, 'B7 o preset educacional define 3,0s');
    assert(PC.resolvePacingTarget({ stylePreset: 'cinematic_calm' }).targetSec === 6, 'B8 o preset cinema define 6,0s');
    const explicit = PC.resolvePacingTarget({ stylePreset: 'cinematic_calm', targetAvgShotDurationSec: 2.1 });
    assert(explicit.targetSec === 2.1, 'B9 o alvo EXPLÍCITO vence o preset (2,1s pedido, 2,1s honrado)');
  }
  {
    const custom = PC.resolvePacingTarget({ stylePreset: 'custom' });
    assert(custom.ok === false && /custom exige target_avg_shot_duration_sec/.test(custom.refusal), 'B10 custom sem alvo → RECUSA que ensina (não existe "personalizado" sem número)');
    assert(PC.resolvePacingTarget({ stylePreset: 'custom', targetAvgShotDurationSec: 4.2 }).targetSec === 4.2, 'B11 custom COM alvo funciona (4,2s)');
    const low = PC.resolvePacingTarget({ targetAvgShotDurationSec: 0.01 });
    assert(low.targetSec === 0.2 && low.notes.some((n) => /clampado/.test(n)), 'B12 alvo abaixo da régua → 0,2s COM nota (não silêncio)');
    const high = PC.resolvePacingTarget({ targetAvgShotDurationSec: 99 });
    assert(high.targetSec === 30 && high.notes.some((n) => /clampado/.test(n)), 'B13 alvo acima da régua → 30s COM nota');
    const unknown = PC.resolvePacingTarget({ stylePreset: 'ritmo_do_futuro' });
    assert(unknown.preset === 'mrbeast_fast' && unknown.notes.some((n) => /não existe/.test(n)), 'B14 preset desconhecido → default DECLARADO (o schema não mente)');
    const proto = PC.resolvePacingTarget({ stylePreset: 'toString' });
    assert(
      proto.preset === 'mrbeast_fast' && proto.targetSec === 1.6 && proto.notes.some((n) => /não existe/.test(n)),
      'B14b ★ preset "toString" (chave de protótipo) NÃO passa pelo `in` — cai no default declarado'
    );
    const protoPlan = PC.planPacingCurve(
      [{ id: 'a', name: 'a', trackIndex: 0, startSec: 0, durationSec: 4, mediaUrl: 'blob:a', mediaKind: 'video' }],
      { stylePreset: '__proto__' },
    );
    assert(
      protoPlan.ok && protoPlan.targetSec === 1.6 && Number.isFinite(protoPlan.avgAfterSec) && protoPlan.avgAfterSec === 1.6,
      'B14c plano com preset de protótipo não vira NaN (alvo 1,6s honrado: 4s → 1,6s a 2,5×)'
    );
  }

  {
    // c3 curto (já no alvo), c1 e c2 longos; c2 já tem speed 2× e inPoint 20s
    const CLIPS = [
      { id: 'c3', name: 'curto', trackIndex: 0, startSec: 0, durationSec: 1.5, speed: 1, inPoint: 0, mediaUrl: 'blob:3', mediaKind: 'video' },
      { id: 'c1', name: 'longo A', trackIndex: 0, startSec: 1.5, durationSec: 10, speed: 1, inPoint: 0, mediaUrl: 'blob:1', mediaKind: 'video' },
      { id: 'c2', name: 'longo B', trackIndex: 0, startSec: 11.5, durationSec: 6, speed: 2, inPoint: 20, mediaUrl: 'blob:2', mediaKind: 'video' },
    ];
    const plan = PC.planPacingCurve(CLIPS, { targetAvgShotDurationSec: 2, stylePreset: 'mrbeast_fast' });
    assert(plan.ok === true, 'B15 o plano roda (ok) com alvo 2s e preset mrbeast');
    assert(plan.eligible === 3, 'B16 as 3 tomadas de V1 entram na média (curto + 2 longos)');
    assert(plan.changes.length === 2, 'B17 2 tomadas aceleram (o curto já está no alvo)');
    assert(plan.cutsCreated === 0, 'B18 ★ cuts_created = 0 — o pacing NÃO inventa cortes novos');
    const c1 = plan.changes.find((x) => x.id === 'c1');
    const c2 = plan.changes.find((x) => x.id === 'c2');
    assert(c1 && c1.before_speed === 1 && c1.after_speed === 2.5 && c1.capped === true, 'B19 c1: 1×→2,5× (teto do preset), capped declarado');
    assert(c1.before_duration_sec === 10 && c1.after_duration_sec === 4, 'B20 c1: 10s → 4s de timeline — o alvo de 2s NÃO foi alcançado');
    assert(c2 && c2.before_speed === 2 && c2.after_speed === 2.5, 'B21 c2: 2×→2,5× (o speed REAL do clipe é respeitado, não 1×)');
    assert(c2.before_duration_sec === 6 && c2.after_duration_sec === 4.8, 'B22 c2: fonte de 12s / 2,5× = 4,8s de timeline');
    const skipped = plan.skipped.find((s) => s.id === 'c3');
    assert(skipped && /já em/.test(skipped.reason) && /não desacelero/.test(skipped.reason), 'B23 o curto é PULADO com motivo (não desacelera para "atingir" a média)');
    assert(plan.avgBeforeSec === 5.833 && plan.avgAfterSec === 3.433, `B24 média antes/depois MEDIDA: 5,833s → 3,433s (achou ${plan.avgBeforeSec} → ${plan.avgAfterSec})`);
    assert(plan.v1BeforeSec === 17.5 && plan.v1AfterSec === 10.3, 'B25 V1: 17,5s → 10,3s (a aceleração encolhe o material)');
    assert(plan.timelineBeforeSec === 17.5 && plan.timelineAfterSec === 16.3, 'B26 timeline: 17,5s → 16,3s (só o último trecho encurta o fim)');
    const outC2 = plan.clips.find((x) => x.id === 'c2');
    assert(outC2.inPoint === 20 && outC2.outPoint === 32, 'B27 ★ o retime PRESERVA a fonte de c2: inPoint 20, outPoint 32');
    assert(plan.clips.find((x) => x.id === 'c1').inPoint === 0, 'B28 c1 nasce/continua no zero da própria fonte');
    assert(CLIPS[1].durationSec === 10 && CLIPS[1].speed === 1, 'B29 o plano NÃO muta a lista de entrada (puro — o executor aplica)');
    assert(plan.notes.some((n) => /seguintes NÃO foram movidos/.test(n)), 'B30 a nota declara que os vizinhos não se moveram (a aceleração abre espaço)');
    assert(plan.notes.some((n) => /teto do preset impediu/.test(n)), 'B31 a nota nomeia o teto que impediu o alvo');
  }
  {
    const phrase = PC.describePacingPlan(
      PC.planPacingCurve(
        [
          { id: 'c1', name: 'longo A', trackIndex: 0, startSec: 1.5, durationSec: 10, mediaUrl: 'blob:1', mediaKind: 'video' },
          { id: 'c3', name: 'curto', trackIndex: 0, startSec: 0, durationSec: 1.5, mediaUrl: 'blob:3', mediaKind: 'video' },
        ],
        { targetAvgShotDurationSec: 2, stylePreset: 'mrbeast_fast' },
      ),
    );
    assert(/Ritmo: alvo 2 s\/tomada/.test(phrase), 'B32 a frase começa pelo alvo em segundos por tomada');
    assert(/média 5\.8 s\/tomada → 2\.8 s\/tomada/.test(phrase), 'B33 a frase diz a média antes/depois (5,8 → 2,8)');
    assert(/NÃO criei cortes novos/.test(phrase), 'B34 ★ a frase declara que NÃO houve corte novo (a promessa do schema morreu)');
    assert(/NÃO foi atingido/.test(phrase) && /teto de 2\.5×/.test(phrase), 'B35 o residual é declarado com o teto que o causou');
    assert(/CORTE conteúdo \(timeline_remove_silences\)/.test(phrase) && /b-roll/.test(phrase), 'B36 o residual ensina o caminho: cortar conteúdo ou inserir b-roll');
  }
  {
    const two = [
      { id: 'a', name: 'a', trackIndex: 0, startSec: 0, durationSec: 4, mediaUrl: 'blob:a', mediaKind: 'video' },
      { id: 'b', name: 'b', trackIndex: 0, startSec: 4, durationSec: 4, mediaUrl: 'blob:b', mediaKind: 'video' },
    ];
    const plan = PC.planPacingCurve(two, { targetAvgShotDurationSec: 2, stylePreset: 'mrbeast_fast' });
    assert(plan.ok && plan.changes.length === 2 && plan.avgAfterSec === 2, 'B37 quando o teto permite, a média CHEGA ao alvo (2s)');
    const phrase = PC.describePacingPlan(plan);
    assert(!/NÃO foi atingido/.test(phrase), 'B38 sem residual quando o alvo é cumprido (não inventa culpa)');
  }
  {
    const noop = PC.planPacingCurve(
      [{ id: 'a', name: 'curto', trackIndex: 0, startSec: 0, durationSec: 1.5, mediaUrl: 'blob:a', mediaKind: 'video' }],
      { targetAvgShotDurationSec: 2, stylePreset: 'mrbeast_fast' },
    );
    assert(noop.ok && noop.changes.length === 0, 'B39 nada a acelerar é SUCESSO idempotente (não falha que induz retry)');
    assert(/Nada a fazer/.test(PC.describePacingPlan(noop)) && /NÃO criei cortes novos/.test(PC.describePacingPlan(noop)), 'B40 a frase do nada-a-fazer também declara cuts_created 0');
  }
  {
    const imageOnly = PC.planPacingCurve(
      [{ id: 'img', name: 'foto', trackIndex: 0, startSec: 0, durationSec: 4, mediaUrl: 'blob:img', mediaKind: 'image' }],
      { targetAvgShotDurationSec: 2 },
    );
    assert(imageOnly.ok === false && /Nenhuma tomada de V1/.test(imageOnly.refusal), 'B41 V1 só com imagem → RECUSA que ensina (não inventa tomada)');
    assert(/imagem não é tomada/.test(imageOnly.refusal), 'B42 a recusa nomeia o motivo (imagem não é tomada com movimento)');
    const noUrl = PC.planPacingCurve(
      [{ id: 'x', name: 'estrutural', trackIndex: 0, startSec: 0, durationSec: 4, mediaKind: 'video' }],
      { targetAvgShotDurationSec: 2 },
    );
    assert(noUrl.ok === false && /sem arquivo de mídia/.test(noUrl.refusal), 'B43 clipe sem arquivo → recusa (timeline estrutural não vira média)');
    const custom = PC.planPacingCurve(
      [{ id: 'a', name: 'a', trackIndex: 0, startSec: 0, durationSec: 4, mediaUrl: 'blob:a', mediaKind: 'video' }],
      { stylePreset: 'custom' },
    );
    assert(custom.ok === false && /custom exige target_avg_shot_duration_sec/.test(custom.refusal), 'B44 custom sem alvo recusa TAMBÉM no plano (não só no resolve)');
  }
  {
    const src = read(path.join('src', 'lib', 'agent', 'pacingCurve.ts'));
    const so = read(path.join('src', 'lib', 'agent', 'sourceOffset.ts'));
    assert(!/\bdocument\b|\bwindow\b/.test(src) && !/\bdocument\b|\bwindow\b/.test(so), 'B45 as libs são PURAS (zero DOM — a prova roda em Node)');
    assert(/from '\.\/sourceOffset'/.test(src), 'B46 o pacing consome a régua de sourceOffset (uma verdade só)');
    assert(!/^import /m.test(so), 'B47 sourceOffset não importa nada (régua base)');
  }

  /* ---------------- C — O EXECUTOR USA A LIB ---------------- */
  hr('C — o executor usa as libs: pacing, split, silêncios, fillers e a prévia');

  {
    const ex = read(path.join('src', 'lib', 'agent', 'toolExecutor.ts'));
    assert(/case 'timeline_apply_pacing_curve':\s*\n\s*return applyPacingCurve\(ctx, params\);/.test(ex), 'C1 dispatch vivo: pacing → applyPacingCurve (o applySpeed deixou de ser o destino)');
    assert(/case 'timeline_apply_speed_ramping':\s*\n\s*return applySpeed\(ctx, params\);/.test(ex), 'C2 speed ramping continua indo para applySpeed (nada regrediu)');

    const pacing = ex.slice(ex.indexOf('function applyPacingCurve'), ex.indexOf('function applySpeed'));
    assert(/planPacingCurve\(clips, \{/.test(pacing), 'C3 o executor chama a LIB do plano (não reimplementa a conta)');
    assert(/ctx\.setClips\(plan\.clips\)/.test(pacing), 'C4 aplica a lista do plano (uma verdade)');
    assert(/cuts_created: plan\.cutsCreated/.test(pacing), 'C5 o retorno leva cuts_created (a promessa explícita)');
    assert(/avg_before_sec: plan\.avgBeforeSec/.test(pacing) && /avg_after_sec: plan\.avgAfterSec/.test(pacing), 'C6 o retorno leva a média antes/depois');
    assert(/describePacingPlan\(plan\)/.test(pacing), 'C7 o summary usa a frase da lib (residual incluído)');
    assert(/segments\.length > 0/.test(pacing) && /ambíguas/.test(pacing), 'C8 segments + alvo juntos → recusa de ambiguidade');
    assert(/return applySpeed\(ctx, params\)/.test(pacing), 'C9 segments puro continua na curva explícita (compatibilidade)');

    const split = ex.slice(ex.indexOf('function splitClip'), ex.indexOf('function reorderClips'));
    assert(/splitSourceAt\(clip, timestamp\)/.test(split), 'C10 split usa a régua pura de sourceOffset');
    assert(/first\.inPoint|inPoint: split\.first\.inPoint/.test(split) && /inPoint: split\.second\.inPoint/.test(split), 'C11 ★ os dois pedaços carregam inPoint (o segundo não volta ao zero)');
    assert(/cut_source_sec/.test(split), 'C12 o retorno diz o tempo na FONTE do corte (a IA precisa do número)');

    const silences = ex.slice(ex.indexOf('async function removeSilences'), ex.indexOf('function applySpeed'));
    assert(/const windowSpeech = speechSegments/.test(silences) && /clipInPointOf\(target\)/.test(silences), 'C13 remove_silences recorta DENTRO do trecho do clipe (não no arquivo inteiro)');
    assert(/inPoint: seg\.start/.test(silences) && /outPoint: seg\.end/.test(silences), 'C14 os clipes de fala apontam para o TRECHO da fonte');
    assert(/durationSec: dur/.test(silences) && /targetSpeed/.test(silences), 'C15 a duração da timeline divide pelo speed (fonte × speed)');

    const fillers = ex.slice(ex.indexOf('async function removeFillers'), ex.indexOf('async function removeFillers') + 9000);
    assert(/const sourceIn = clipInPointOf\(target\)/.test(fillers) && /const sourceOut =/.test(fillers), 'C16 remove_fillers usa o trecho da fonte (inPoint..outPoint)');
    assert(/inPoint: s,/.test(fillers) && /outPoint: e,/.test(fillers) && /durationSec: dur/.test(fillers), 'C17 os pedaços de filler preservam a fonte e dividem pelo speed');

    const speed = ex.slice(ex.indexOf('function applySpeed'), ex.indexOf('function applyPunchIn'));
    assert(/inPoint: sourceTimeAt\(clip, s\)/.test(speed) && /outPoint: sourceTimeAt\(clip, e\)/.test(speed), 'C18 a curva por segmentos fatia a FONTE junto (in/out por trecho)');
    assert(/c\.durationSec = clipSourceDurationOf\(c\) \/ speed/.test(speed), 'C19 speed único parte do trecho da fonte (2× sobre 1,5× não encolhe duas vezes)');
  }
  {
    const bridge = read(path.join('src', 'lib', 'editor', 'harnessExportBridge.ts'));
    const iface = bridge.slice(bridge.indexOf('export interface HarnessClip'), bridge.indexOf('/* ------------------------------------------------------------------ */\n/* Hash determinístico'));
    assert(/inPoint\?: number/.test(iface) && /outPoint\?: number/.test(iface), 'C20 HarnessClip carrega inPoint/outPoint (o offset viaja no tipo)');
    assert(/const inPoint = clipInPointOf\(c\)/.test(bridge) && /const outPoint = clipOutPointOf\(c\)/.test(bridge), 'C21 toEditorClip deriva in/out da régua única (não fixa 0)');
    assert(/inPoint,\n    outPoint,/.test(bridge), 'C22 o Clip REAL recebe inPoint/outPoint (prévia e export leem o mesmo campo)');

    const preview = read(path.join('src', 'lib', 'editor', 'harnessPreviewAudio.ts'));
    assert(/inPoint \+ \(t - c\.startSec\) \* speedOf\(c\)/.test(preview), 'C23 expectedFileTime inclui o inPoint (a prévia busca o trecho certo)');
    assert(/\(el\.currentTime - inPoint\) \/ speedOf\(c\)/.test(preview), 'C24 leaderTime subtrai o inPoint (o relógio não trava no zero do arquivo)');

    const guard = read(path.join('src', 'lib', 'agent', 'autonomiaGuard.ts'));
    assert(/opts\.outPointSec \?\? Math\.max\(0, opts\.inPointSec \?\? 0\) \+ opts\.durationSec/.test(guard), 'C25 buildHarnessClip deriva outPoint de inPoint + duração (o default não mente)');
  }

  /* ---------------- D — O PLANO ACEITA ALVO/PRESET ---------------- */
  hr('D — o plan mode aceita alvo/preset (a porta não é só segments)');

  {
    const pm = read(path.join('src', 'lib', 'agent', 'planMode.ts'));
    assert(/from '\.\/pacingCurve'/.test(pm) && /PACING_PRESETS/.test(pm), 'D1 o plano importa a régua ÚNICA dos presets (não duplica constantes)');
    const i = pm.indexOf("tool === 'timeline_apply_pacing_curve' && !hasSegments");
    const block = pm.slice(i, i + 1400);
    assert(/target_avg_shot_duration_sec/.test(block) && /PACING_MIN_TARGET_SEC/.test(block) && /PACING_MAX_TARGET_SEC/.test(block), 'D2 valida o alvo numérico na faixa (0,2–30s)');
    assert(/hasOwnProperty\.call\(PACING_PRESETS, preset\)/.test(block) && /custom exige o alvo/.test(block), 'D3 valida o preset com hasOwnProperty (protótipo não engana) e a regra do custom (com a mesma régua)');
    assert(!/pacing curve exige params\.segments/.test(pm), 'D4 a exigência antiga de segments morreu (o retime por alvo é a forma principal)');
  }

  /* ---------------- E — O SCHEMA ENSINA ANTES ---------------- */
  hr('E — o schema ensina o mecanismo e o caminho do residual');

  {
    const reg = read(path.join('src', 'lib', 'agent', 'toolsRegistry.ts'));
    const i = reg.indexOf("name: 'timeline_apply_pacing_curve'");
    const j = reg.indexOf("name: 'timeline_apply_speed_ramping'", i);
    const bloco = reg.slice(i, j);
    assert(i > 0 && j > i, 'E1 o bloco do pacing existe (até a vizinha speed ramping)');
    const description = bloco.slice(bloco.indexOf('description:'), bloco.indexOf('parameters:'));
    assert(!/cadência média de cortes/.test(description), 'E2 ★ a promessa falsa "cadência média de cortes" morreu (o comentário histórico pode citá-la; a description não)');
    assert(/RETIME — NÃO cria cortes novos/.test(bloco) && /cuts_created=0/.test(bloco), 'E3 o schema diz o mecanismo (retime) e o número (cuts_created=0)');
    assert(/teto 2\.5×/.test(bloco) && /1\.75×/.test(bloco) && /1\.25×/.test(bloco), 'E4 os três tetos dos presets estão declarados ANTES da chamada');
    assert(/residual/.test(bloco) && /timeline_remove_silences/.test(bloco) && /b-roll/.test(bloco), 'E5 o schema ensina o caminho do residual (cortar conteúdo ou b-roll)');
    assert(/mutuamente exclusiva com o alvo médio/.test(bloco), 'E6 segments e alvo médio são declarados mutuamente exclusivos');
    assert(/minimum: 0\.2/.test(bloco) && /maximum: 30/.test(bloco), 'E7 o alvo declara a faixa aceita (0,2–30s)');
    assert(/required: \[\],/.test(bloco), 'E8 nenhum campo é obrigatório (preset default define o alvo)');
  }

  /* ---------------- F — CONTRATO, ALLOWLIST E ÂNCORAS ---------------- */
  hr('F — o contrato ensina a mesma verdade; a prova tem allowlist e âncoras COM CAUSA');

  {
    const skill = read(path.join('src', 'lib', 'agent', 'ponte', 'skill.ts'));
    const doc = read(path.join('docs', 'skill-galaxycut-ponte.md'));
    for (const [nome, src] of [['skill.ts', skill], ['doc gerado', doc]]) {
      assert(/timeline_apply_pacing_curve/.test(src), `F1 ${nome}: a skill nomeia a tool`);
      assert(/RETIME, não corte novo/.test(src), `F2 ${nome}: a skill diz o mecanismo (retime, não corte novo)`);
      assert(/cuts_created: 0/.test(src), `F3 ${nome}: a skill promete cuts_created 0`);
      assert(/1,6 s\/2,5×/.test(src) && /1,75×/.test(src) && /1,25×/.test(src), `F4 ${nome}: a skill declara os tetos dos presets`);
      assert(/residual/.test(src) && /b-roll/.test(src), `F5 ${nome}: a skill ensina o residual (cortar conteúdo ou b-roll)`);
    }
    assert(skill.includes('timeline_apply_pacing_curve') && doc.includes('RETIME, não corte novo'), 'F6 o doc contém a MESMA verdade da fonte única (gen-ponte-skill-doc rodado)');

    const gi = read('.gitignore');
    assert(gi.includes('!/scripts/verify-t90-pacing-honesto.mjs'), 'F7 a prova t90 está na allowlist do .gitignore (a régua da casa)');
    assert(gi.includes('.t90verify*'), 'F8 o tmp da prova está ignorado (.t90verify*)');

    const t72 = read(path.join('scripts', 'verify-t72-olhos-restore.mjs'));
    assert(/verifies\.length === 70/.test(t72), 'F9 a âncora da suíte foi reancorada para 70 (69 + [t96] — o boot que esperava o Google Fonts e rebaixava 30 chunks por abertura; o anterior 66 + [t93] — o boot que subia um degrau por morte, o log de 1,3 GB e os snapshots sem poda; a anterior 65 → 66 foi o [t92/P0], e antes dela o [t91/P0] — o espelho sem imagem por canvas 0×0)');
    assert(/\[t90\/P0\]/.test(t72), 'F10 a reancoragem DIZ A CAUSA no próprio texto ([t90/P0] — não é número cravado)');

    const t89 = read(path.join('scripts', 'verify-t89-normalize-escopo.mjs'));
    assert(/length === 70/.test(t89) && /\[t90\/P0\]/.test(t89) && /\[t91\/P0\]/.test(t89) && /\[t92\/P0\]/.test(t89) && /\[t93\]/.test(t89), 'F11 a prova irmã t89 foi reancorada COM CAUSA (69 → 70, [t96] — a âncora de 66 foi o [t92/P0])');

    const t70 = read(path.join('scripts', 'verify-t70-previa-canta.mjs'));
    assert(/currentTime - inPoint/.test(t70), 'F12 a prova da prévia foi reancorada COM CAUSA (o inPoint deixou de ser 0)');

    const verifies = fs.readdirSync(path.join(repoRoot, 'scripts')).filter((f) => f.startsWith('verify-') && f.endsWith('.mjs'));
    assert(verifies.length === 70, `F13 ★ a SUÍTE conta 70 verifies (67 + [t94] — o boot, o log, os snapshots e o painel que não se fechava; a anterior 65 + [t92/P0]); achou ${verifies.length} + [t95] verify-t95-whisper-local — o Whisper nao espera o CDN: o motor das legendas mora em public/whisper e o worker o importa por caminho relativo; o pipeline virou carga sob demanda (o nome exportado e uma CLASSE) + [t96] verify-t96-feedback-casa — o feedback do app nao despeja mais em repo publico alheio: a rota galaxycut.vercel.app/api/feedback era de OUTRO projeto (issue PUBLICA com o token do dono) e agora o envio abre a issue escrita no galaxycut-ai privado`);;
    assert(verifies.includes('verify-t90-pacing-honesto.mjs'), 'F14 esta prova está na fotografia viva da suíte');
  }

  /* ---------------- veredito ---------------- */
  console.log('\n' + '='.repeat(70));
  console.log(`[t90-verify] ${checks} asserções, ${failures.length} falha(s)`);
  if (failures.length) {
    console.error('FALHAS:');
    failures.forEach((f) => console.error('  ✗ ' + f));
    process.exitCode = 1;
  } else {
    console.log('[t90-verify] OK — o pacing diz o alvo, mede antes/depois e não inventa cortes.');
  }
}

main().catch((err) => {
  console.error('[t90-verify] ERRO FATAL:', err);
  process.exitCode = 1;
});
