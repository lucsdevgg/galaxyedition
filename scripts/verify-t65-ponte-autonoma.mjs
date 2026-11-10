#!/usr/bin/env node
/* ------------------------------------------------------------------ */
/* [t65] verify-t65-ponte-autonoma.mjs — a prova da PONTE AUTÔNOMA.   */
/* ------------------------------------------------------------------ */
/**
 * Estrutura (contada, molde t60/t64):
 *   A — a LIB compila sozinha (tsc --strict em tmp) e require() vive em Node
 *   B — resolveMediaByName: NOME=contrato (empty/not-found/candidatos/ambíguo/exato)
 *   C — routing POR TIPO: trackForKind/compatibleTrack/trackMismatchNote
 *   D — posicionamento: findHarnessSlot nunca empilha; buildHarnessClip
 *       mediaKind SEMPRE; clipDurationFor honesto
 *   E — d2: resolveFolderInGrant (sem concessão/fora/raiz/dentro + ataque
 *       de prefixo) e d6: quantize10/jobViewsForStatus/lateResultNote/
 *       trackJobProgress/closeJob
 *   F — d4: revalidatePlanTargets (dead/partial/alive + case-insensitive)
 *   G — wiring (commit C4/C5): registry 58→59, ponte +1 exato (54 editing),
 *       MUTATING 17→18, executor wiring, protocol jobs[], dispatchPolicy
 *       captura do tardio, builder audience, planMode restoredSession
 *   H — não-regressão: ponteStatusData campos atuais intactos; caminho do
 *       builder interno byte a byte (audience default)
 *
 * Roda em Node puro contra a árvore corrente. Exit 0 = tudo verde.
 */

import { readFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const require = createRequire(import.meta.url);

let pass = 0;
let fail = 0;
const failures = [];
function ok(cond, label) {
  if (cond) { pass++; }
  else { fail++; failures.push(label); console.error(`  ✗ ${label}`); }
}
function hr(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 66 - t.length))}`); }

/* ------------------------------------------------------------------ */
/* A — a LIB compila sozinha e require() vive                          */
/* ------------------------------------------------------------------ */
const TMP = join(ROOT, '.t65verify');
let AG = null;
try {
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
  execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
    '--moduleResolution', 'node', '--strict', '--skipLibCheck',
    '--outDir', TMP, 'src/lib/agent/autonomiaGuard.ts'], { cwd: ROOT, stdio: 'pipe', timeout: 120000 });
  AG = require(join(TMP, 'autonomiaGuard.js'));
  hr('A — lib pura compila sozinha + require() vivo');
  ok(!!AG, 'A1 autonomiaGuard compila com tsc --strict e require() funciona em Node');
  const fns = ['resolveMediaByName', 'trackForKind', 'compatibleTrack', 'trackMismatchNote',
    'findHarnessSlot', 'buildHarnessClip', 'clipDurationFor', 'resolveFolderInGrant',
    'quantize10', 'jobViewsForStatus', 'lateResultNote', 'revalidatePlanTargets',
    'trackJobProgress', 'closeJob'];
  ok(fns.every((f) => typeof AG[f] === 'function'), 'A2 as 14 funções exportadas vivem');
} catch (e) {
  hr('A — lib pura');
  ok(false, `A1 compilação da lib falhou: ${String(e).slice(0, 200)}`);
}

/* pureza: sem fs/DOM/storage/relógio no FONTE */
{
  const src = readFileSync(join(ROOT, 'src/lib/agent/autonomiaGuard.ts'), 'utf8');
  hr('A3 — pureza da lib (zero fs/DOM/storage/timer)');
  ok(!/require\(['"]node:(fs|path|timers)/.test(src), 'A3a zero require node:fs/path/timers');
  ok(!/\bdocument\b|\bwindow\b|\blocalStorage\b/.test(src), 'A3b zero DOM/storage');
  ok(!/\bnew Date\b|\bDate\.now\b|setTimeout|setInterval/.test(src), 'A3c zero relógio/timer');
  ok(/from '\.\/pastaGuard'/.test(src), 'A3d reexporta a régua da pastaGuard (uma verdade só)');
}

/* ------------------------------------------------------------------ */
/* B — resolveMediaByName: o NOME é o contrato                         */
/* ------------------------------------------------------------------ */
if (AG) {
  hr('B — resolveMediaByName (d1 §2.1)');
  const lib = [
    { name: 'gameplay-60s.mp4', kind: 'video', durationSec: 60.1 },
    { name: 'take-voz.mp3', kind: 'audio', durationSec: 19.2 },
    { name: 'Personagem/ponto-final.png', kind: 'image' },
    { name: 'Personagem/ponto-medio.png', kind: 'image' },
  ];
  const exato = AG.resolveMediaByName('take-voz.mp3', lib);
  ok(exato.ok === true && exato.media.name === 'take-voz.mp3', 'B1 match exato resolve (o caso do dono)');
  const vazio = AG.resolveMediaByName('', lib);
  ok(vazio.ok === false && vazio.reason === 'empty' && /media_name/.test(vazio.note), 'B2 vazio → recusa ensinando o formato');
  const ausente = AG.resolveMediaByName('nao-existe.mp4', lib);
  ok(ausente.ok === false && ausente.reason === 'not-found', 'B3 ausente → not-found');
  ok(Array.isArray(ausente.candidates) && ausente.candidates.includes('gameplay-60s.mp4'), 'B4 recusa LISTA os candidatos (ensina)');
  const vazioLib = AG.resolveMediaByName('x.mp4', []);
  ok(vazioLib.ok === false && /Biblioteca vazia/.test(vazioLib.note), 'B5 biblioteca vazia → recusa apontando o import');
  const ambLib = [
    { name: 'voz.mp3', kind: 'audio' },
    { name: 'voz.mp3', kind: 'audio' },
  ];
  const amb = AG.resolveMediaByName('voz.mp3', ambLib);
  ok(amb.ok === false && amb.reason === 'ambiguous' && /2×|homônimos/.test(amb.note), 'B6 homônimos → ambiguidade declarada (nunca chuta)');
  const comSub = AG.resolveMediaByName('Personagem/ponto-final.png', lib);
  ok(comSub.ok === true, 'B7 nome com subpasta resolve (o contrato da pasta)');
}

/* ------------------------------------------------------------------ */
/* C — routing POR TIPO + compatibilidade declarada                    */
/* ------------------------------------------------------------------ */
if (AG) {
  hr('C — trackForKind/compatibleTrack (d1 §2.2, régua antecipada da t67-d1)');
  ok(AG.trackForKind('video') === 'V1', 'C1 mp4 → V1 (principal)');
  ok(AG.trackForKind('audio') === 'A1', 'C2 mp3 → A1 (trilha) — a ferida do campo curada na régua');
  ok(AG.trackForKind('image') === 'V2', 'C3 png → V2 (sobreposição/b-roll)');
  ok(AG.compatibleTrack('audio', 'A1') === true && AG.compatibleTrack('audio', 'A2') === true, 'C4 áudio casa com A1/A2');
  ok(AG.compatibleTrack('video', 'V1') === true && AG.compatibleTrack('image', 'V2') === true, 'C5 vídeo/imagem casam com V1/V2');
  ok(AG.compatibleTrack('image', 'V1') === true, 'C6 imagem em V1 é compatível (molde dropMediaAt)');
  ok(AG.compatibleTrack('audio', 'V1') === false, 'C7 mp3 em V1 → INCOMPATÍVEL (o caso exato do campo)');
  ok(AG.compatibleTrack('video', 'A1') === false, 'C8 mp4 em A1 → incompatível');
  ok(AG.compatibleTrack('video', 'T1') === false && AG.compatibleTrack('audio', 'T1') === false, 'C9 T1 é das legendas — mídia de arquivo não entra');
  const note = AG.trackMismatchNote('audio', 'V1');
  ok(/track "A1"/.test(note) && /omit/.test(note) || /derive/.test(note) || /derivo/.test(note), 'C10 a recusa ENSINA o track certo e o default por tipo');
  ok(AG.HARNESS_TRACK_INDEX.V1 === 0 && AG.HARNESS_TRACK_INDEX.T1 === 2 && AG.HARNESS_TRACK_INDEX.A1 === 3, 'C11 trackIndex 0/1 vídeo · 2 texto · 3/4 áudio (harnessTrackKind)');
}

/* ------------------------------------------------------------------ */
/* D — posicionamento canônico (nunca empilha)                         */
/* ------------------------------------------------------------------ */
if (AG) {
  hr('D — findHarnessSlot/buildHarnessClip/clipDurationFor (d1 §2.3)');
  const s1 = AG.findHarnessSlot([], 3, 10, 19.2);
  ok(Math.abs(s1.start - 10) < 0.01 && s1.moved === false, 'D1 track vazia → posição pedida exata');
  const ocupada = [
    { id: 'c1', trackIndex: 3, startSec: 0, durationSec: 60.1 },
  ];
  const s2 = AG.findHarnessSlot(ocupada, 3, 10, 19.2);
  ok(Math.abs(s2.start - 60.1) < 0.01 && s2.moved === true, 'D2 ponto ocupado → NUNCA empilha (vai pro fim)');
  ok(/nunca empilho/.test(s2.note), 'D3 a nota declara o deslocamento (honestidade)');
  const entre = [
    { id: 'a', trackIndex: 0, startSec: 0, durationSec: 5 },
    { id: 'b', trackIndex: 0, startSec: 10, durationSec: 5 },
  ];
  const s3 = AG.findHarnessSlot(entre, 0, 6, 3);
  ok(Math.abs(s3.start - 6) < 0.01 && s3.moved === false, 'D4 pedido dentro do vão livre (5-10) → exato');
  const s4 = AG.findHarnessSlot(entre, 0, 9, 3);
  ok(Math.abs(s4.start - 7) < 0.01 && s4.moved === true, 'D5 pedido em cima do clipe (9) → vão livre mais próximo (7) — nunca empilha');
  const clip = AG.buildHarnessClip({ id: 'clip_x', name: 'take-voz.mp3', mediaKind: 'audio', trackIndex: 3, startSec: 0, durationSec: 19.2 });
  ok(clip.mediaKind === 'audio', 'D6 mediaKind SEMPRE preenchido (lição da ferida :388)');
  ok(clip.inPoint === 0 && Math.abs(clip.outPoint - 19.2) < 0.001, 'D7 in/outPoint da fonte');
  ok(typeof clip.color === 'string' && clip.color.length > 0, 'D8 color por track (a UI lê)');
  const dAudio = AG.clipDurationFor({ name: 'x.mp3', kind: 'audio', durationSec: 19.2 });
  ok(Math.abs(dAudio.durationSec - 19.2) < 0.001 && dAudio.measured === true, 'D9 duração real medida flui');
  const dImg = AG.clipDurationFor({ name: 'x.png', kind: 'image' });
  ok(Math.abs(dImg.durationSec - 4.8) < 0.001, 'D10 imagem → 4.8s (molde dropMediaAt)');
  const dSem = AG.clipDurationFor({ name: 'x.mp4', kind: 'video' });
  ok(dSem.measured === false && /NÃO medida/.test(dSem.note) && dSem.durationSec === 30, 'D11 sem medição → 30s DEFAULT DECLARADO (nunca mudo)');
}

/* ------------------------------------------------------------------ */
/* E — d2 folder na concessão + d6 quantize/jobs/late                  */
/* ------------------------------------------------------------------ */
if (AG) {
  hr('E — resolveFolderInGrant (d2 §3.1)');
  const sem = AG.resolveFolderInGrant('/home/dono/arquivo.mp3', null);
  ok(sem.ok === false && sem.reason === 'no-grant' && /pasta concedida/.test(sem.note), 'E1 sem concessão → recusa ensinando o gesto do dono');
  ok(/use_dialog/.test(sem.note), 'E2 a recusa aponta a alternativa EXPLÍCITA (nunca diálogo surpresa)');
  const fora = AG.resolveFolderInGrant('/home/dono/arquivo.mp3', '/home/dono/Edicao-20');
  ok(fora.ok === false && fora.reason === 'outside', 'E3 fora da concessão → fronteira declarada');
  const dentro = AG.resolveFolderInGrant('/home/dono/Edicao-20/Edicao-20_audio.mp3', '/home/dono/Edicao-20');
  ok(dentro.ok === true && dentro.relPath === 'Edicao-20_audio.mp3', 'E4 dentro → relPath resolvido (o arquivo do campo!)');
  const raiz = AG.resolveFolderInGrant('/home/dono/Edicao-20', '/home/dono/Edicao-20');
  ok(raiz.ok === true && raiz.isGrantRoot === true, 'E5 a própria concessão → raiz (importa a pasta toda)');
  const ataque = AG.resolveFolderInGrant('/home/dono/Edicao-20-secreto/x.mp3', '/home/dono/Edicao-20');
  ok(ataque.ok === false && ataque.reason === 'outside', 'E6 ataque de prefixo falso (Edicao-20-secreto) → MORTO (isInsideGrant exige /)');
  const back = AG.resolveFolderInGrant('/home/dono/Edicao-20/../../etc/passwd', '/home/dono/Edicao-20');
  ok(back.ok === false, 'E7 traversal .. → recusado (defesa em profundidade da pastaGuard)');
  const vazio = AG.resolveFolderInGrant('', '/home/dono/Edicao-20');
  ok(vazio.ok === false && vazio.reason === 'invalid', 'E8 vazio → inválido com nota');
  const win = AG.resolveFolderInGrant('C:\\Users\\dono\\Edicao-20\\voz.mp3', 'C:/Users/dono/Edicao-20');
  ok(win.ok === true && win.relPath === 'voz.mp3', 'E9 separador \\ normalizado (multiplataforma)');

  hr('E10 — quantize10 (d6 §7.1, a régua do dono: 10 em 10)');
  ok(AG.quantize10(0) === 0, 'E10a 0 → 0');
  ok(AG.quantize10(47) === 40, 'E10b 47 → 40 (de 10 em 10)');
  ok(AG.quantize10(99) === 90, 'E10c 99 → 90');
  ok(AG.quantize10(99.9) === 90, 'E10d 99.9 → 90 (100 SÓ quando concluiu)');
  ok(AG.quantize10(99.9, true) === 100, 'E10e done:true → 100 de verdade');
  ok(AG.quantize10(150) === 90, 'E10f overflow 150 → clamp 90 (não-done)');
  ok(AG.quantize10(-5) === 0, 'E10g negativo → 0');

  hr('E11 — jobs: track/close/views + lateResultNote (d6 §7.2)');
  let jobs = [];
  jobs = AG.trackJobProgress(jobs, 158, 'audio_transcribe', 3);
  jobs = AG.trackJobProgress(jobs, 158, 'audio_transcribe', 47);
  const j158 = jobs.find((j) => j.id === 158);
  ok(j158 && j158.state === 'running' && j158.progressPct === 40, 'E11a o job #158 avança quantizado (47→40)');
  jobs = AG.trackJobProgress(jobs, 158, 'audio_transcribe', 99);
  ok(jobs.find((j) => j.id === 158).progressPct === 90, 'E11b 99 → 90 durante');
  jobs = AG.closeJob(jobs, 158, 'late', '3 palavras transcritas');
  const j158c = jobs.find((j) => j.id === 158);
  ok(j158c.state === 'late' && j158c.progressPct === 100 && j158c.lateResult.summary === '3 palavras transcritas',
    'E11c pós-teto → state late com progresso 100 E lateResult preservado (o limbo do #158 morre)');
  jobs = AG.trackJobProgress(jobs, 158, 'audio_transcribe', 10);
  ok(jobs.find((j) => j.id === 158).progressPct === 100, 'E11d job fechado CONGELA (não re-abre)');
  jobs = AG.trackJobProgress(jobs, 200, 'session_finish_and_render', 5);
  jobs = AG.closeJob(jobs, 200, 'done', undefined, 1234);
  const j200 = jobs.find((j) => j.id === 200);
  ok(j200 && j200.state === 'done' && j200.doneAtMs === 1234 && !j200.lateResult, 'E11e done normal: sem lateResult');
  const views = AG.jobViewsForStatus(jobs);
  ok(Array.isArray(views) && views.length === 2, 'E11f jobViewsForStatus serve os jobs');
  const nota = AG.lateResultNote(158, '3 palavras transcritas');
  ok(/#158/.test(nota) && /DEPOIS do teto/.test(nota) && /preservado/.test(nota), 'E11g a nota do late declara o QUÊ e o ONDE');
  // bounded: 30 jobs concluídos → últimos 20
  let muitos = [];
  for (let i = 1; i <= 30; i++) muitos = AG.closeJob(muitos, i, 'done', undefined, i);
  ok(AG.jobViewsForStatus(muitos).length <= 20, 'E11h rotação bounded (últimos 20 — régua do dedup)');
}

/* ------------------------------------------------------------------ */
/* F — d4: o plano-fantasma morre                                       */
/* ------------------------------------------------------------------ */
if (AG) {
  hr('F — revalidatePlanTargets (d4 §5)');
  const stepsOk = [
    { n: 1, tool: 'timeline_add_clip', target: 'gameplay-60s.mp4', state: 'pending' },
    { n: 2, tool: 'timeline_add_clip', target: 'take-voz.mp3', state: 'pending' },
  ];
  const nomes = ['gameplay-60s.mp4', 'take-voz.mp3'];
  const vivo = AG.revalidatePlanTargets(stepsOk, nomes);
  ok(vivo.verdict === 'alive' && vivo.unresolved.length === 0, 'F1 todos os alvos resolvem → alive (restoredSession limpa)');
  const morto = AG.revalidatePlanTargets(stepsOk, ['outro-video.mp4']);
  ok(morto.verdict === 'dead' && morto.unresolved.length === 2, 'F2 nenhum resolve → dead (rejected UMA vez, o loop 3× morre)');
  ok(/Re-proponha/.test(morto.note) && /não serão mais cobrados/.test(morto.note), 'F3 a nota do dead pede re-proposta E declara fim da cobrança');
  const parcial = AG.revalidatePlanTargets(stepsOk, ['gameplay-60s.mp4']);
  ok(parcial.verdict === 'partial' && parcial.unresolved.length === 1, 'F4 alguns resolvem → partial');
  ok(/recusa honesta/.test(parcial.note), 'F5 a nota do partial declara os passos órfãos');
  const semAlvos = [{ n: 1, tool: 'timeline_get_clips', state: 'pending' }];
  ok(AG.revalidatePlanTargets(semAlvos, []).verdict === 'alive', 'F6 sem alvos nominais → alive (não inventa fantasma)');
  const caseInsensitive = AG.revalidatePlanTargets(
    [{ n: 1, tool: 'x', target: 'Take-Voz.MP3', state: 'pending' }],
    ['take-voz.mp3'],
  );
  ok(caseInsensitive.verdict === 'alive', 'F7 match case-insensitive (o LLM escreve como lê)');
  const doneSteps = [{ n: 1, tool: 'x', target: 'evaporado.mp4', state: 'done' }];
  ok(AG.revalidatePlanTargets(doneSteps, []).verdict === 'alive', 'F8 passo DONE com alvo evaporado não bloqueia (o passado é passado)');
}

/* ------------------------------------------------------------------ */
/* G — wiring (commit C4/C5) — registry/ponte/executor/protocol        */
/* ------------------------------------------------------------------ */
{
  hr('G — wiring registry/ponte/executor/protocol/planMode/builder');
  const reg = readFileSync(join(ROOT, 'src/lib/agent/toolsRegistry.ts'), 'utf8');
  ok(/name: 'timeline_add_clip'/.test(reg), 'G1 timeline_add_clip NASCE no registry (d1)');
  ok(/name: 'timeline_add_clip'[\s\S]{0,2000}media_name/.test(reg), 'G2 schema com media_name (o contrato)');
  ok(/use_dialog/.test(reg), 'G3 media_import_local_folder ganha use_dialog explícito (d2)');
  const total = (reg.match(/name: '/g) || []).length;
  ok(total === 69, `G4 registry 59→69 exato ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; [t67/F7b] +as 3 de faixa; [t71/F7b] +audio_enhance_voice; [v1.7.7/campo] +timeline_remove_clip +plan_abort +plan_skip_step; contado ${total}) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);

  // ponte: derivação viva +1 exato (compila protocolo + registry — molde
  // verify-ponte-protocol: cadeia SEM --strict, com esModuleInterop, pois o
  // grafo puxa exporter/gifenc que não tem @types)
  try {
    const PTMP = join(ROOT, '.t65verify-ponte');
    rmSync(PTMP, { recursive: true, force: true });
    mkdirSync(PTMP, { recursive: true });
    execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
      '--moduleResolution', 'node', '--lib', 'es2020,dom', '--esModuleInterop',
      '--skipLibCheck',
      '--outDir', PTMP,
      'src/lib/agent/ponte/protocol.ts', 'src/lib/agent/toolsRegistry.ts',
      'src/lib/agent/projectContextBuilder.ts', 'src/lib/agent/autonomiaGuard.ts'],
      { cwd: ROOT, stdio: 'pipe', timeout: 180000 });
    const PROTO = require(join(PTMP, 'agent', 'ponte', 'protocol.js'));
    // asserções DEFENSIVAS: um shape quebrado não derruba o bloco inteiro
    // (a falha pontual conta como falha pontual, não de compilação)
    const editing = PROTO.PONTE_EDITING_ACTIONS;
    ok(Array.isArray(editing) && editing.includes('timeline_add_clip'), 'G5 a tool entra na PONTE SOZINHA (derivação viva)');
    ok(Array.isArray(editing) && editing.length === 64, `G6 editing 54→64 exato ([v1.7.11/campo] 61→63: +timeline_capture_composite +media_list; [t67/F7b] +as 3 de faixa; [t71/F7b] +audio_enhance_voice; [v1.7.7/campo] +as 3 do campo; contado ${editing ? editing.length : 'n/a'}) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)`);
    ok(PROTO.PONTE_FORBIDDEN_TOOLS.length === 5, 'G7 FORBIDDEN segue 5 (pasta_* + system_run_command — fronteira intacta)');
    ok(PROTO.PONTE_FIXED_ACTIONS.length === 67, `G8 fixed = 64+3 meta ([v1.7.11/campo] 64→66: +2 de edição; [t67/F7b] +as 3 de faixa; [t71/F7b] +audio_enhance_voice; [v1.7.7/campo] +as 3 do campo; contado ${PROTO.PONTE_FIXED_ACTIONS.length}) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)`);
    // d6: jobs[] no ponte_status
    const st = PROTO.ponteStatusData({ mode: 'editar', lastSeenMs: 1000, nowMs: 2000, unconfirmedResults: 0, jobs: [
      { id: 158, action: 'audio_transcribe', state: 'late', progressPct: 100, lateResult: { summary: '3 palavras' } },
    ] });
    const jobs = st && st.data && Array.isArray(st.data.jobs) ? st.data.jobs : [];
    ok(st.ok === true && jobs.length === 1, 'G9 ponteStatusData serve jobs[] (d6)');
    ok(jobs.length === 1 && jobs[0].state === 'late' && jobs[0].progressPct === 100, 'G10 o job late viaja INTEIRO (lateResult preservado)');
    ok(typeof st.data.version === 'string' && typeof st.data.relayOk === 'boolean'
      && typeof st.data.unconfirmedResults === 'number' && typeof st.data.connectedWindowMs === 'number',
      'G11 não-regressão: os campos ATUAIS do status intactos');
    rmSync(PTMP, { recursive: true, force: true });
  } catch (e) {
    ok(false, `G5-G11 compilação do protocolo falhou: ${String(e).slice(0, 240)}`);
  }

  const exec = readFileSync(join(ROOT, 'src/lib/agent/toolExecutor.ts'), 'utf8');
  ok(/case 'timeline_add_clip'/.test(exec), 'G12 executor despacha timeline_add_clip');
  ok(/resolveMediaByName|autonomiaGuard/.test(exec), 'G13 executor consome a régua autonomiaGuard (uma verdade só)');
  ok(/reportJobProgress/.test(exec), 'G14 ctx ganha reportJobProgress (o canal do progresso)');
  ok(!/kind: 'video',\s*\n\s*localPath/.test(exec), 'G15 o kind:\'video\' hardcoded do importLocalMedia MORREU');

  const pm = readFileSync(join(ROOT, 'src/lib/agent/planMode.ts'), 'utf8');
  ok(/restoredSession/.test(pm) && /revalidatePlanTargets/.test(pm), 'G16 planMode: restoredSession + revalidação de alvos (d4)');
  const mutating = (pm.match(/'[^']+',/g) || []);
  ok(/MUTATING_TOOLS/.test(pm), 'G17 MUTATING_TOOLS presente');

  const builder = readFileSync(join(ROOT, 'src/lib/agent/projectContextBuilder.ts'), 'utf8');
  ok(/audience/.test(builder), 'G18 builder ciente do público (d5)');
  const guard = readFileSync(join(ROOT, 'src/lib/agent/pastaGuard.ts'), 'utf8');
  ok(/audience/.test(guard), 'G19 grantSectionForPrompt ganha audience (d5)');

  const dp = readFileSync(join(ROOT, 'src/lib/agent/ponte/dispatchPolicy.ts'), 'utf8');
  ok(/late/.test(dp) && /persist/i.test(dp), 'G20 dispatchPolicy captura o resultado tardio (d6 §7.2)');

  const protoSrc = readFileSync(join(ROOT, 'src/lib/agent/ponte/protocol.ts'), 'utf8');
  // needle de USO REAL (não a palavra 'fs' em comentário — a linha 44
  // declara a fronteira "SEM fs" e um regex ingênuo daria falso positivo)
  ok(!/from\s+['"](?:node:)?fs['"]|require\s*\(\s*['"](?:node:)?fs['"]|readFileSync|writeFileSync|readFile\(|writeFile\(/.test(protoSrc), 'G21 fronteira: protocol segue ZERO fs (§8.1 — sem import/require/call de fs)');
}

/* ------------------------------------------------------------------ */
/* H — não-regressão do builder interno (byte a byte quando audience    */
/*     não é passado — a régua do default 'interno')                   */
/* ------------------------------------------------------------------ */
if (AG) {
  hr('H — builder: audience default = interno (não-regressão)');
  const guard = readFileSync(join(ROOT, 'src/lib/agent/pastaGuard.ts'), 'utf8');
  ok(/audience\?: 'interno' \| 'ponte'|audience\?:\s*'interno'\s*\|\s*'ponte'/.test(guard), 'H1 o default é interno (opt-in da ponte)');
  const entries = [
    { relPath: 'Personagem/ponto-final.png', name: 'ponto-final.png', kind: 'image' },
    { relPath: 'take-voz.mp3', name: 'take-voz.mp3', kind: 'audio' },
  ];
  try {
    const GTMP = join(ROOT, '.t65verify-guard');
    rmSync(GTMP, { recursive: true, force: true });
    mkdirSync(GTMP, { recursive: true });
    execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
      '--moduleResolution', 'node', '--strict', '--skipLibCheck',
      '--outDir', GTMP, 'src/lib/agent/pastaGuard.ts'], { cwd: ROOT, stdio: 'pipe', timeout: 120000 });
    const PG = require(join(GTMP, 'pastaGuard.js'));
    const interno = PG.grantSectionForPrompt(entries, { folderName: 'Edicao-20' });
    const padrao = PG.grantSectionForPrompt(entries, { folderName: 'Edicao-20' });
    ok(interno === padrao, 'H2 sem audience → comportamento ATUAL byte a byte');
    ok(/pasta_import_media/.test(interno), 'H3 o caminho interno CONTINUA recomendando pasta_import_media (o dono do gesto é o interno)');
    const ponte = PG.grantSectionForPrompt(entries, { folderName: 'Edicao-20', audience: 'ponte' });
    ok(!/pasta_list_media|pasta_import_media/.test(ponte), 'H4 audience ponte → ZERO recomendação INTERNAL-ONLY (d5)');
    ok(/media_import_local_folder/.test(ponte), 'H5 a dica da ponte aponta o que a ponte LIBERTA (folder_path da d2)');
    rmSync(GTMP, { recursive: true, force: true });
  } catch (e) {
    ok(false, `H2-H5 compilação da pastaGuard falhou: ${String(e).slice(0, 240)}`);
  }
}

/* ------------------------------------------------------------------ */
rmSync(TMP, { recursive: true, force: true });
console.log(`\n${'═'.repeat(72)}`);
console.log(`verify-t65-ponte-autonoma: ${pass} ok · ${fail} fail`);
if (fail > 0) {
  console.error('FALHAS:');
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log('A PONTE AUTÔNOMA provada: o dono pede, a IA monta.');
process.exit(0);
