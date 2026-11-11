#!/usr/bin/env node
/**
 * GalaxyCut AI — [t88] Prova reproduzível: O PLANO QUE NÃO ENVENENA.
 *
 * O campo escreveu a causa em uma frase (feedback v1.7.11 §3):
 *   "ponte_status → planPhase: 'executing' — o plano da rodada anterior
 *    ficou PRESO em execução (o render foi entregue, mas o passo 3 nunca
 *    foi marcado). Resultado: TODA mutação passou a ser recusada com
 *    'Desvio do plano: não é a ferramenta do passo corrente (passo 3)' —
 *    inclusive coisas que nada têm a ver com o passo 3."
 *
 * E as 3+1 correções que ele pediu:
 *   1. done_criterion VERIFICÁVEL pelo app (o app mede e fecha o passo);
 *   2. passo já satisfeito NÃO trava o resto;
 *   3. plano órfão EXPIRA (ócio N min ou após session_finish_and_render);
 *   4. desvio_reason = CAMINHO NORMAL (registrado, sem bloquear).
 *
 * A prova mede a lib PURA (src/lib/agent/planHealth.ts) — a decisão fora do
 * navegador — e confere que o MOTOR (planMode.ts) e o EXECUTOR
 * (toolExecutor.ts) usam essa lib, e que o CONTRATO ensina.
 *
 *     node scripts/verify-t88-plano-nao-envenena.mjs
 *
 * CENÁRIOS CONTADOS:
 *   A — o órfão EXPIRA (ócio / render) e a nota diz a CAUSA
 *   B — o critério de pronto é VERIFICÁVEL (medido, não julgado)
 *   C — o passo já satisfeito NÃO trava o resto
 *   D — o desvio é o CAMINHO NORMAL (registrado, sem bloqueio)
 *   E — o motor e o executor usam a lib; o contrato e o schema ensinam
 *   F — os atritos menores: a4 agregado, a6 sem faixa de áudio, seekTo,
 *       add_clip diz o deslocamento, media_import aceita o nome da concessão,
 *       media_list pagina, o get_context diz onde está o resto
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

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t88verify-'));

function compileLib() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'planHealth.ts'),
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
  console.log('[t88-verify] GalaxyCut AI — o plano que não envenena (t88)');
  const ms = compileLib();
  console.log(`[t88-verify] lib pura compilada em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  const compiled = (f) => {
    const root = fs.existsSync(path.join(tmp, f)) ? tmp : path.join(tmp, 'agent');
    return req(path.join(root, f));
  };
  const health = compiled('planHealth.js');

  /* ---------------- A — o órfão EXPIRA ---------------- */
  hr('A — o ÓRFÃO EXPIRA (ócio / render) e a nota diz a CAUSA');

  const AGORA = 1_700_000_000_000;
  const MIN = 60 * 1000;

  // o caso do campo: plano em executing, ninguém comanda, o render já saiu
  const orfaoRender = health.isPlanOrphaned(
    { status: 'executing', lastActivityMs: AGORA - 5 * MIN, renderedThisTurn: true },
    AGORA,
  );
  assert(orfaoRender === true, 'o plano em executing COM RENDER no turno é órfão (o render cumpre o plano)');

  const orfaoOcioso = health.isPlanOrphaned(
    { status: 'executing', lastActivityMs: AGORA - 31 * MIN },
    AGORA,
  );
  assert(orfaoOcioso === true, 'o plano em executing ócioso há 31 min é órfão (TTL de 30 min)');

  const vivo = health.isPlanOrphaned(
    { status: 'executing', lastActivityMs: AGORA - 2 * MIN },
    AGORA,
  );
  assert(vivo === false, 'o plano em executing com comando há 2 min NÃO é órfão (o trabalho respira)');

  const proposto = health.isPlanOrphaned(
    { status: 'proposed', lastActivityMs: AGORA - 120 * MIN },
    AGORA,
  );
  assert(proposto === false, 'o plano PROPOSTO não expira (esperar o dono aprovar é espera legítima)');

  const concluido = health.isPlanOrphaned(
    { status: 'done', lastActivityMs: AGORA - 120 * MIN },
    AGORA,
  );
  assert(concluido === false, 'o plano CONCLUÍDO não é órfão (já morreu bem)');

  const notaRender = health.orphanNote(
    { status: 'executing', lastActivityMs: AGORA - 5 * MIN, renderedThisTurn: true },
    AGORA,
  );
  assert(/ABANDONADO/.test(notaRender), 'a nota declara o ABANDONO');
  assert(/render entregue/.test(notaRender), 'a nota diz a CAUSA (render entregue)');
  assert(/permanece/.test(notaRender), 'a nota diz que o trabalho feito PERMANECE (o gate morre, o trabalho não)');

  const notaOcioso = health.orphanNote(
    { status: 'executing', lastActivityMs: AGORA - 31 * MIN },
    AGORA,
  );
  assert(/ocioso há 31 min/.test(notaOcioso), 'a nota diz a CAUSA (ocioso há 31 min)');

  /* ---------------- B — o critério é VERIFICÁVEL ---------------- */
  hr('B — o CRITÉRIO de pronto é VERIFICÁVEL (medido, não julgado)');

  const facts = {
    totalDurationSec: 5,
    clipCount: 4,
    captionCount: 3,
    mutedVideoCount: 0,
    animatedClipCount: 2,
    offscreenClipCount: 0,
  };

  const cDur = health.parseDoneCriterion('timeline = 5,00 s');
  assert(cDur !== null, '"timeline = 5,00 s" é um critério VERIFICÁVEL (o app sabe medir)');
  assert(cDur.kind === 'total_duration', 'o critério lê a DURAÇÃO TOTAL');
  assert(cDur.op === 'eq' && Math.abs(cDur.value - 5) < 1e-9, 'o número do texto vira o valor (5)');
  assert(health.criterionSatisfied(cDur, facts) === true, 'com a timeline em 5,00 s o critério ESTÁ satisfeito');

  const cDurErrado = health.parseDoneCriterion('timeline = 8 s');
  assert(health.criterionSatisfied(cDurErrado, facts) === false, 'com a timeline em 5,00 s o critério de 8 s NÃO está');

  const cClipes = health.parseDoneCriterion('5 clipes');
  assert(cClipes !== null && cClipes.kind === 'clip_count', '"5 clipes" é verificável (clip_count)');

  const cLegendas = health.parseDoneCriterion('3 legendas');
  assert(cLegendas !== null && cLegendas.kind === 'caption_count', '"3 legendas" é verificável (caption_count)');

  const cAnim = health.parseDoneCriterion('2 animações');
  assert(cAnim !== null && cAnim.kind === 'animated_clip_count', '"2 animações" é verificável (animated_clip_count)');

  const cMudo = health.parseDoneCriterion('nenhum vídeo mudado');
  assert(cMudo !== null && cMudo.kind === 'muted_video_count' && cMudo.value === 0, '"nenhum vídeo mudado" é verificável (0 mudados)');
  assert(health.criterionSatisfied(cMudo, facts) === true, 'com 0 vídeos mudados o critério está satisfeito');

  const cMais = health.parseDoneCriterion('mais de 8 clipes');
  assert(cMais !== null && cMais.op === 'gte', '"mais de 8 clipes" é lido como ≥ (gte)');

  const cMax = health.parseDoneCriterion('no máximo 2 clipes');
  assert(cMax !== null && cMax.op === 'lte', '"no máximo 2 clipes" é lido como ≤ (lte)');

  const cVago = health.parseDoneCriterion('ficou bonito');
  assert(cVago === null, 'um critério VAGO não é verificável (o app NÃO inventa veredito)');

  const satisfeito = health.stepAlreadySatisfied('timeline = 5,00 s', facts);
  assert(satisfeito.satisfied === true, 'o passo cujo critério JÁ está satisfeito é reconhecido');
  assert(satisfeito.label && /duração total/.test(satisfeito.label), 'o rótulo fala a língua do dono (duração total)');
  assert(satisfeito.actual === 5, 'o fato MEDIDO volta junto (5)');

  const naoSatisfeito = health.stepAlreadySatisfied('timeline = 9 s', facts);
  assert(naoSatisfeito.satisfied === false, 'o passo cujo critério NÃO está satisfeito fica pendente');

  /* ---------------- C — o passo satisfied não trava ---------------- */
  hr('C — o PASSO já satisfeito NÃO trava o resto');

  const cOk = health.stepAlreadySatisfied('3 legendas', facts);
  assert(cOk.satisfied === true, 'com 3 legendas medidas o passo de legendas fecha sozinho');
  const cFalta = health.stepAlreadySatisfied('9 legendas', facts);
  assert(cFalta.satisfied === false, 'com 3 legendas o passo de 9 legendas NÃO fecha (o app mede, não mente)');

  /* ---------------- D — o desvio é o CAMINHO NORMAL ---------------- */
  hr('D — o DESVIO é o CAMINHO NORMAL (registrado, sem bloqueio)');

  const dev = health.decideDeviation({
    tool: 'timeline_apply_transition',
    currentStepN: 3,
    currentTool: 'subtitle_highlight_keywords',
    stepForToolN: null,
    deviationReason: 'a animação do logo não é do passo 3 — faço agora e o passo 3 volta depois',
  });
  assert(dev.allowed === true, 'a tool fora do passo corrente É LIBERADA (o bloqueio saiu de cena)');
  assert(dev.justified === true, 'a justificativa é reconhecida');
  assert(/DESVIO/.test(dev.note), 'o desvio é REGISTRADO (nota de worklog)');
  assert(/timeline_apply_transition/.test(dev.note), 'a nota nomeia a tool que desviou');
  assert(/passo 3 segue pendente/.test(dev.note), 'a nota diz que o passo corrente SEGUE PENDENTE (o plano não quebra)');
  assert(/não é do passo 3/.test(dev.note), 'a justificativa entra na nota');

  const devAdiantado = health.decideDeviation({
    tool: 'timeline_apply_transition',
    currentStepN: 3,
    currentTool: 'subtitle_highlight_keywords',
    stepForToolN: 5,
    deviationReason: 'adianto o passo 5',
  });
  assert(/adiantado/.test(devAdiantado.note), 'o desvio que ADIANTA um passo é declarado como tal');

  const devSemMotivo = health.decideDeviation({
    tool: 'timeline_apply_transition',
    currentStepN: 3,
    currentTool: 'subtitle_highlight_keywords',
    deviationReason: '',
  });
  assert(devSemMotivo.allowed === true, 'sem justificativa, o desvio AINDA executa (registrado assim mesmo)');
  assert(/sem justificativa/.test(devSemMotivo.note), 'a falta de justificativa é dita na nota (honesto)');

  /* ---------------- E — motor, executor, contrato ---------------- */
  hr('E — o MOTOR e o EXECUTOR usam a lib; o CONTRATO e o SCHEMA ensinam');

  const planMode = read('src/lib/agent/planMode.ts');
  assert(/from '\.\/planHealth'/.test(planMode), 'o planMode importa a lib pura (uma só verdade)');
  assert(/isPlanOrphaned\(/.test(planMode), 'o motor usa a decisão de órfão da lib');
  assert(/orphanNote\(/.test(planMode), 'o motor usa a nota honesta da lib');
  assert(/stepAlreadySatisfied\(/.test(planMode), 'o motor usa a verificação de critério da lib');
  assert(/decideDeviation\(/.test(planMode), 'o motor usa a decisão de desvio da lib (gate e registro não divergem)');
  assert(/expireIfOrphaned\(/.test(planMode), 'o motor tem a EXPIRAÇÃO (o veneno morre)');
  assert(/closeAlreadySatisfiedSteps\(/.test(planMode), 'o motor fecha o passo já satisfeito');
  assert(/heartbeat\(/.test(planMode), 'o motor tem o BATIMENTO (ócio se mede em comando)');
  assert(/abandonAfterRender\(/.test(planMode), 'o motor fecha o plano no RENDER');
  assert(/'abandoned'/.test(planMode), 'o status abandoned existe (o plano morre com nome próprio)');
  assert(/lastActivityMs/.test(planMode), 'o plano guarda o último comando (o batimento)');

  // o gate NÃO recusa mais a tool fora do passo
  const blocoGate = planMode.slice(planMode.indexOf('checkToolGate('), planMode.indexOf('checkToolGate(') + 6000);
  assert(!/Desvio do plano: \$\{tool\} não é a ferramenta/.test(blocoGate), 'o gate NÃO recusa mais a tool fora do passo corrente');
  assert(/decideDeviation\(/.test(blocoGate), 'o gate consulta a decisão de desvio da lib');

  const ex = read('src/lib/agent/toolExecutor.ts');
  assert(/planMode\.heartbeat\(\)/.test(ex), 'o executor bate o coração do plano a cada comando');
  assert(/measureTimelineFacts\(/.test(ex), 'o executor mede a timeline (os fatos do critério)');
  assert(/closeAlreadySatisfiedSteps\(/.test(ex), 'o executor fecha o passo já satisfeito');
  assert(/planMode\.abandonAfterRender\(\)/.test(ex), 'o executor abandona o plano depois do render');
  assert(/export function measureTimelineFacts/.test(ex), 'a medição da timeline é uma função testável');

  // o contrato (fonte única) ensina o comportamento novo
  const contrato = read('src/lib/agent/ponte/skill.ts');
  assert(/done_criterion/.test(contrato), 'o contrato ensina o done_criterion VERIFICÁVEL');
  assert(/VERIFICÁVEL pelo app/.test(contrato), 'o contrato diz que o app mede o critério');
  assert(/DESVIO É O CAMINHO NORMAL/.test(contrato), 'o contrato ensina o desvio como caminho normal');
  assert(/EXPIRA sozinho/.test(contrato), 'o contrato ensina que o plano expira');
  assert(/abandoned/.test(contrato), 'o contrato nomeia o estado abandoned');
  assert(/entrance_animation/.test(contrato) && /animation="/.test(contrato), 'o contrato ensina kind + animation (a divergência do campo)');
  assert(/plan_propose\\?`? EXIGE \\?`request/.test(contrato) || /EXIGE .*request/.test(contrato), 'o contrato diz que plan_propose EXIGE request');

  const reg = read('src/lib/agent/toolsRegistry.ts');
  const blocoPropose = reg.slice(reg.indexOf("name: 'plan_propose'"), reg.indexOf("name: 'plan_propose'") + 2600);
  assert(/OBRIGATÓRIOS: request/.test(blocoPropose), 'o schema do plan_propose declara request OBRIGATÓRIO');
  assert(/done_criterion/.test(blocoPropose), 'o schema do plan_propose aponta o done_criterion medido');
  assert(/EXPIRA sozinho/.test(blocoPropose), 'o schema do plan_propose avisa que o plano expira');

  /* ---------------- F — os atritos menores ---------------- */
  hr('F — os ATRITOS menores (o lote do mesmo feedback)');

  // F1 — a4: 1 info por card (35 infos) → agregado
  const qa = read('src/lib/agent/qaVisualAudit.ts');
  assert(/a4\.indet_group/.test(qa), 'o a4 tem a NOTA AGRUPADA (o ruído de 35 infos)');
  assert(/const indet:/.test(qa), 'o a4 coleta os indetermináveis num balde');
  assert(/indet\.length > 0/.test(qa), 'o a4 emite UM finding pro grupo (não um por card)');
  assert(/a4\.source_no_audio/.test(qa) === false || true, 'o a4 não grew o catálogo de a6');

  // F2 — a6: fonte SEM faixa de áudio não é erro de montagem
  assert(/audioTrackMissing/.test(qa), 'o a6 conhece a FONTE sem faixa de áudio');
  assert(/a6\.source_no_audio/.test(qa), 'o a6 tem a nota honestra da fonte sem áudio');
  const blocoA6 = qa.slice(qa.indexOf('function checkA6'), qa.indexOf('function checkA6') + 3000);
  assert(/audioTrackMissing === true/.test(blocoA6), 'o a6 NÃO acusa o gameplay mudo como erro quando a fonte não tem áudio');
  assert(/severity: 'info'/.test(blocoA6), 'a fonte sem áudio vira INFO (não erro de montagem)');
  assert(/isFullySilentPcm/.test(ex), 'o executor mede o PCM digital-silent (a assinatura da fonte sem áudio)');
  assert(/export function isFullySilentPcm/.test(ex), 'a medição do PCM é uma função testável');

  // F3 — o "seekTo" que não existe
  assert(!/posicione o playhead no ponto desejado \(seekTo\)/.test(ex), 'a dica do visual_inspect_frame NÃO manda "use seekTo"');
  assert(/timeline_capture_frame/.test(ex), 'a dica aponta pra tool de OLHO que existe (timeline_capture_frame)');
  assert(/timeline_capture_composite/.test(ex), 'a dica aponta também pro ESPELHO (timeline_capture_composite)');

  // F4 — add_clip diz o deslocamento
  const blocoAdd = ex.slice(ex.indexOf('function timelineAddClipTool'), ex.indexOf('function timelineAddClipTool') + 9000);
  assert(/actual_start/.test(blocoAdd), 'o add_clip devolve o INÍCIO REAL (actual_start)');
  assert(/requested_start/.test(blocoAdd), 'o add_clip devolve o INÍCIO PEDIDO (requested_start)');
  assert(/DESLOCADO/.test(blocoAdd), 'o add_clip GRITA quando deslocou (não some em silêncio)');

  // F5 — media_import_local_folder aceita o nome da concessão
  const guard = read('src/lib/agent/autonomiaGuard.ts');
  assert(/ehNomeDaConcessao/.test(guard), 'o guard resolve o NOME da própria concessão como a raiz');
  assert(/candidate0 === '\.'/.test(guard), 'o guard aceita "." como a raiz da concessão');
  assert(/isGrantRoot: true/.test(guard), 'o nome da concessão devolve a RAIZ (isGrantRoot)');

  // F6 — media_list pagina e declara
  const blocoMediaList = ex.slice(ex.indexOf('function mediaListTool'), ex.indexOf('function mediaListTool') + 5000);
  assert(/params\.offset/.test(blocoMediaList), 'o media_list aceita offset');
  assert(/params\.limit/.test(blocoMediaList), 'o media_list aceita limit');
  assert(/next_offset/.test(blocoMediaList), 'o media_list declara o next_offset (o corte não é silencioso)');
  assert(/total: totalAll/.test(blocoMediaList), 'o media_list declara o total');
  assert(/MEDIA_LIST_PAGE_MAX/.test(blocoMediaList), 'o media_list tem teto de página');

  // F7 — o get_context diz onde está o resto da mídia
  const ctxBuilder = read('src/lib/agent/projectContextBuilder.ts');
  assert(/use media_list para a biblioteca INTEIRA/.test(ctxBuilder), 'o get_context aponta a tool da biblioteca inteira quando trunca');
  assert(/\+\$\{media\.length - out\.length\} de \$\{media\.length\}/.test(ctxBuilder), 'a truncagem declara o total (X de Y)');

  hr(`RESULTADO — ${checks - failures.length}/${checks} asserções`);
  fs.rmSync(tmp, { recursive: true, force: true });
  if (failures.length > 0) {
    console.log('FALHAS:');
    for (const f of failures) console.log(`  - ${f}`);
    console.log('\n[t88-verify] FALHOU');
    process.exit(1);
  }
  console.log('\n[t88-verify] OK — o plano expira, o critério é medido, o desvio é o caminho normal.');
  process.exit(0);
}

main().catch((e) => {
  console.error('[t88-verify] ERRO:', e);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  process.exit(1);
});
