#!/usr/bin/env node
/* ------------------------------------------------------------------ */
/* [t71] verify-t71-melhorador-audio.mjs — a prova do MELHORADOR.     */
/* ------------------------------------------------------------------ */
/**
 * Estrutura (contada, molde t67/t65):
 *   A — a LIB pura (audioTools t71): ENHANCE_CHAIN byte a byte o ramo
 *       'Padrão OBS Voz Clara' do audio.ts (a fonte histórica) ·
 *       describeEnhanceChain (a frase honesta ÚNICA) · planEnhanceVoice
 *       (clip_id específico com recusa-que-ensina · todos os portadores
 *       com a régua INJETADA · idempotência com notas honestas · on/off)
 *   B — registry: 63 Official (a agulha declarada na spec t67 §8.3) · a
 *       tool audio_enhance_voice com a vizinha normalize · ZERO parâmetros
 *       de estúdio (só clip_id/enabled — o campo em si)
 *   C — executor: o case despacha · o handler no molde do normalize
 *       (régua isVoiceCarrierClip, setClips no campo REAL, logDecision,
 *       summary com a cadeia + 'prévia e export leem o mesmo') ·
 *       TimelineClipLite.enhance DECLARADO
 *   D — bridge: HarnessClip.enhance ao lado do carry t48 · toEditorClip
 *       carrega (molde volume) · code/caption seguem false byte a byte ·
 *       TimelineClipItem.enhance
 *   E — export offline: renderAudioMix lê c.enhance e monta a cadeia NA
 *       ORDEM DO GRAFO DA SESSÃO (src→hp→comp→limiter→makeup→gain) com os
 *       valores de ENHANCE_CHAIN (import — zero número mágico) · o
 *       caminho sem-enhance segue byte a byte
 *   F — AudioEngine: o ramo enhance lê ENHANCE_CHAIN (import) · o ramo
 *       audioFilters OBS segue intocado · o toggle humano do
 *       ClipPropertiesPanel (label do editor orig + patch no MESMO campo) ·
 *       o campo REAL Clip.enhance intocado no types
 *   G — runtime REAL: ponte compilada — registry 63 · editing 58 ·
 *       FORBIDDEN 5 · fixed 61 · a tool na lista SOZINHA (derivação viva) ·
 *       MUTATING 21 (FICA — a família de áudio segue sem gate, §10.2)
 *   H — cascata F7b: as irmãs re-ancoradas 62→63 / 57→58 / 60→61 COM
 *       CAUSA (grep vivo nos próprios arquivos)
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
const read = (p) => readFileSync(join(ROOT, p), 'utf-8');

let pass = 0;
let fail = 0;
const failures = [];
function ok(cond, label) {
  if (cond) { pass++; }
  else { fail++; failures.push(label); console.error(`  ✗ ${label}`); }
}
function hr(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 66 - t.length))}`); }

/* ------------------------------------------------------------------ */
/* A — a LIB pura compila sozinha e require() vive                     */
/* ------------------------------------------------------------------ */
const TMP = join(ROOT, '.t71verify');
let AT = null;
try {
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
  execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
    '--moduleResolution', 'node', '--strict', '--skipLibCheck',
    '--outDir', TMP, 'src/lib/agent/audioTools.ts'], { cwd: ROOT, stdio: 'pipe', timeout: 120000 });
  AT = require(join(TMP, 'audioTools.js'));
  hr('A — lib pura (audioTools t71) compila sozinha + require() vivo');
  ok(!!AT, 'A1 audioTools compila com tsc --strict e require() funciona em Node');
  ok(typeof AT.ENHANCE_CHAIN === 'object' && AT.ENHANCE_CHAIN !== null, 'A2 ENHANCE_CHAIN exportada');

  const C = AT.ENHANCE_CHAIN;
  ok(C.highpassHz === 85, 'A3 highpass 85Hz (byte a byte o ramo enhance do audio.ts:159)');
  ok(C.compressor.thresholdDb === -24 && C.compressor.kneeDb === 14 && C.compressor.ratio === 3.5
    && C.compressor.attackSec === 0.006 && C.compressor.releaseSec === 0.25,
    'A4 compressor −24dB/knee 14/ratio 3.5/attack 0.006/release 0.25 (audio.ts:161-169)');
  ok(C.limiter.thresholdDb === -1.5 && C.limiter.ratio === 20
    && C.limiter.attackSec === 0.002 && C.limiter.releaseSec === 0.1,
    'A5 limitador −1.5dB/20:1/attack 0.002/release 0.1 (audio.ts:173-175)');
  ok(C.makeupGain === 1.2, 'A6 makeup 1.2× (+20% — audio.ts:171)');
  // a fonte histólica segue dizendo a MESMA coisa (audio.ts doc :2-3)
  const audioSrc = read('src/lib/editor/audio.ts');
  ok(audioSrc.includes('highpass 85Hz') && audioSrc.includes('+20%'), 'A7 o header histórico do audio.ts documenta a MESMA cadeia (a fonteoriginal segue coerente)');

  ok(typeof AT.describeEnhanceChain === 'function', 'A8 describeEnhanceChain exportada');
  const desc = AT.describeEnhanceChain();
  ok(desc.includes('85Hz') && desc.includes('-24dB') && desc.includes('-1.5dB') && desc.includes('20%'),
    'A9 a frase honesta narra as 4 etapas (highpass/compressor/limitador/ganho)');

  ok(typeof AT.planEnhanceVoice === 'function', 'A10 planEnhanceVoice exportada (o plano PURO)');

  // A11 — clip_id específico liga UM clipe
  const r1 = AT.planEnhanceVoice(
    [{ id: 'c1', name: 'take.mp3', enhance: false }, { id: 'c2', name: 'music_lofi', enhance: false }],
    { clipId: 'c1', enabled: true, isVoiceCarrier: (c) => c.id === 'c1' },
  );
  ok(r1.ok && r1.changes.length === 1 && r1.changes[0].id === 'c1' && r1.changes[0].action === 'on' && r1.changes[0].already === false,
    'A11 clip_id específico → UM alvo, action on, já estava desligado');

  // A12 — clip_id inexistente → recusa que ensina com candidatos
  const r2 = AT.planEnhanceVoice([{ id: 'c1', name: 'take.mp3' }], { clipId: 'nope', enabled: true, isVoiceCarrier: () => true });
  ok(!r2.ok && /não existe/.test(r2.reason) && r2.reason.includes('c1'),
    'A12 clip_id inexistente → recusa-que-ensina lista os candidatos');

  // A13 — sem clip_id → TODOS os portadores (a régua injetada decide)
  const r3 = AT.planEnhanceVoice(
    [{ id: 'v1', name: 'take.mp3' }, { id: 'v2', name: 'video.mp4' }, { id: 'm1', name: 'music_lofi' }, { id: 's1', name: 'sfx_whoosh' }],
    { enabled: true, isVoiceCarrier: (c) => !/^ (music_|sfx_)/.test(' ' + c.name) && c.name !== 'music_lofi' && c.name !== 'sfx_whoosh' },
  );
  ok(r3.ok && r3.changes.length === 2 && r3.changes.every((c) => c.id.startsWith('v')),
    'A13 sem clip_id → todos os PORTADORES (trilha music_* e SFX sfx_* poupados pela régua)');

  // A14 — nenhum portador → recusa honesta no molde do normalize
  const r4 = AT.planEnhanceVoice([{ id: 'm1', name: 'music_lofi' }], { enabled: true, isVoiceCarrier: () => false });
  ok(!r4.ok && /Nenhum clipe com voz/.test(r4.reason) && /music_\*|sfx_\*/.test(r4.reason),
    'A14 nenhum portador → recusa honesta com a régua explicada (molde normalize)');

  // A15 — idempotência: já ligado → nota honesta, nada muda
  const r5 = AT.planEnhanceVoice([{ id: 'c1', name: 'take.mp3', enhance: true }],
    { enabled: true, isVoiceCarrier: () => true });
  ok(r5.ok && r5.changes[0].already === true && r5.notes.length === 1 && /já estava ligado/.test(r5.notes[0]),
    'A15 idempotente: já ligado → nota honesta "já estava ligado (nada mudou)"');

  // A16 — desligar é o gesto completo (enabled false → action off)
  const r6 = AT.planEnhanceVoice([{ id: 'c1', name: 'take.mp3', enhance: true }],
    { enabled: false, isVoiceCarrier: () => true });
  ok(r6.ok && r6.changes[0].action === 'off' && r6.changes[0].already === false,
    'A16 enabled:false → action off (o estado do CAMPO, o mesmo gesto do toggle humano)');

  // A17 — pureza: zero DOM/fs/relógio na lib (a régua da casa)
  const libSrc = read('src/lib/agent/audioTools.ts');
  const t71Slice = libSrc.slice(libSrc.indexOf('[t71/C2]'));
  ok(!/document\.|window\.|localStorage|new Date\(|Math\.random\(\)/.test(t71Slice),
    'A17 a seção t71 segue zero-DOM/zero-fs/zero-relógio (determinística em Node)');

  rmSync(TMP, { recursive: true, force: true });
} catch (e) {
  ok(false, `A1-A17 compilação da lib falhou: ${String(e).slice(0, 240)}`);
}

/* ------------------------------------------------------------------ */
/* B — registry: 63 Official + a tool com ZERO parâmetros de estúdio   */
/* ------------------------------------------------------------------ */
{
  hr('B — registry 63 Official · a tool nasce ao lado da normalize');
  const reg = read('src/lib/agent/toolsRegistry.ts');
  ok(reg.includes('69 Official'), 'B1 header honesto: 69 Official ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; 63 + [v1.7.7/campo] +3 do campo — remove_clip/plan_abort/plan_skip_step) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  const names = reg.match(/name: '([a-z_0-9]+)'/g) || [];
  ok(names.length === 69, `B2 contado pelo regex da casa: 69 tools ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; 63 da t71 + [v1.7.7/campo] +3; achou ${names.length}) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
  const idx = reg.indexOf("name: 'audio_enhance_voice'");
  ok(idx > 0, 'B3 audio_enhance_voice NASCE no registry');
  const normIdx = reg.indexOf("name: 'audio_normalize_loudness'");
  // [t89/P0 RE-ANCORAGEM COM CAUSA] o bloco da normalize cresceu com o
  // ESCOPO = PREÇO (clip_id/track_index + a nota de custo medida): a
  // distância viva agora é 2626 (era <2600). O teto 3000 segue guardando a
  // VIZINHANÇA da família Sound Design & Áudio sem cravar bytes.
  const normDist = idx - normIdx;
  ok(normIdx > 0 && idx > normIdx && normDist < 3000, `B4 vizinha da audio_normalize_loudness (a família Sound Design & Áudio, o molde t48) — [t89/P0] bloco cresceu com ESCOPO=PREÇO (clip_id/track_index+custo): distância viva ${normDist}, teto 3000`);
  const entry = reg.slice(idx, idx + 1600);
  ok(entry.includes('Sound Design & Áudio'), 'B5 a categoria da família de áudio');
  ok(/pr[ée]via e o export/.test(entry) || /preview≡export|o MESMO campo/.test(entry),
    'B6 a description declara a régua t48: o campo REAL — prévia e export leem o mesmo');
  ok(/audio\.ts/.test(entry), 'B7 a description cita a fonte da cadeia (audio.ts — o "Melhorar áudio" do galaxycut orig)');
  const paramsBlock = entry.slice(entry.indexOf('parameters'), entry.indexOf('required') > 0 ? entry.indexOf('required') + 40 : entry.length);
  ok(paramsBlock.includes('clip_id') && paramsBlock.includes('enabled'), 'B8 os 2 params: clip_id (opcional) e enabled (default true — o estado do campo)');
  ok(!/highpass|threshold|knee|ratio|makeup|attack|release|preset|mode/.test(paramsBlock),
    'B9 ZERO parâmetros de estúdio (a cadeia travada — "nada além nada a menos")');
}

/* ------------------------------------------------------------------ */
/* C — executor: o handler no molde do normalize                       */
/* ------------------------------------------------------------------ */
{
  hr('C — executor: case + handler + campo declarado');
  const ex = read('src/lib/agent/toolExecutor.ts');
  ok(/case 'audio_enhance_voice':\s*\n\s*return enhanceVoiceTool\(ctx, params\);/.test(ex),
    'C1 o case despacha enhanceVoiceTool');
  const hIdx = ex.indexOf('async function enhanceVoiceTool');
  ok(hIdx > 0, 'C2 o handler enhanceVoiceTool vive no executor');
  const handler = ex.slice(hIdx, hIdx + 4200);
  ok(handler.includes('planEnhanceVoice'), 'C3 bebe do PLANO PURO (planEnhanceVoice — a decisão sem I/O)');
  ok(handler.includes('isVoiceCarrierClip'), 'C4 a régua t61 injetada (a MESMA fonte de PCM do ducking/normalize)');
  ok(handler.includes('describeEnhanceChain()'), 'C5 o summary narra a cadeia pela frase ÚNICA (describeEnhanceChain)');
  ok(handler.includes('setClips'), 'C6 escreve no campo REAL via ctx.setClips (molde t48 do normalize)');
  ok(/worklogManager\.logDecision\(\s*'audio_enhance_voice'/.test(handler), 'C7 logDecision no worklog (o rastro auditável)');
  ok(/pr[ée]via e o export leem o mesmo/.test(handler), 'C8 o summary declara a régua t48 (o campo vive no clipe REAL)');
  ok(/Nenhum clipe com voz/.test(handler) || handler.includes('reason'), 'C9 a recusa honesta sobe pro caller (ok:false com o porquê)');
  ok(ex.includes('enhance?: boolean'), 'C10 TimelineClipLite.enhance DECLARADO (o campo deixa de ser [k: string]: any implícito)');
}

/* ------------------------------------------------------------------ */
/* D — bridge: o carry HarnessClip.enhance no molde do volume          */
/* ------------------------------------------------------------------ */
{
  hr('D — bridge: o carry da ponte (a FERIDA A morre)');
  const br = read('src/lib/editor/harnessExportBridge.ts');
  ok(/enhance\?: boolean/.test(br), 'D1 HarnessClip.enhance?: boolean DECLARADO (ao lado do carry t48 volume/ducking)');
  const carryIdx = br.indexOf("...(c.enhance === true ? { enhance: true } : {})");
  ok(carryIdx > 0, 'D2 toEditorClip carrega o enhance (o MESMO molde do carry de volume)');
  const volIdx = br.indexOf("...(typeof c.volume === 'number' && c.volume > 0 ? { volume: c.volume } : {})");
  ok(volIdx > 0 && carryIdx > volIdx && carryIdx - volIdx < 400, 'D3 o carry nasce colado ao do volume (a mesma família [t48])');
  // code/caption seguem false byte a byte (sem mídia audível)
  const codeClip = br.slice(br.indexOf('function toEditorCodeClip'), br.indexOf('function toEditorCodeClip') + 1400);
  const capClip = br.slice(br.indexOf('export function toEditorCaptionClip'), br.indexOf('export function toEditorCaptionClip') + 1400);
  ok(/enhance: false/.test(codeClip) && /enhance: false/.test(capClip),
    'D4 code/caption seguem enhance:false byte a byte (motion graphic é mudo; legenda é texto)');
  const tcv = read('src/components/harness/TimelineCodeView.tsx');
  ok(/enhance\?: boolean/.test(tcv), 'D5 TimelineClipItem.enhance DECLARADO (o campo nos 3 mundos)');
}

/* ------------------------------------------------------------------ */
/* E — export offline: a cadeia lê o MESMO campo (a FERIDA B morre)    */
/* ------------------------------------------------------------------ */
{
  hr('E — export offline: renderAudioMix lê c.enhance com a cadeia ÚNICA');
  const ee = read('src/lib/editor/exportEngine.ts');
  const mixIdx = ee.indexOf('export async function renderAudioMix');
  const mix = ee.slice(mixIdx, mixIdx + 6500);
  ok(mix.includes('c.enhance'), 'E1 renderAudioMix lê c.enhance (o campo REAL — a FERIDA B morre)');
  ok(/ENHANCE_CHAIN/.test(mix), 'E2 os valores vêm de ENHANCE_CHAIN (import — zero número mágimo duplicado)');
  ok(/createBiquadFilter/.test(mix), 'E3 o highpass vira nó real no grafo offline');
  ok(/createDynamicsCompressor/.test(mix), 'E4 compressor e limitador viram nós reais');
  ok(mix.includes('makeup'), 'E5 o makeup 1.2× vira gain real');
  // a ORDEM do grafo da sessão: hp → comp → limiter → makeup → gain
  const orderRe = /hp[^;]{0,200}comp[^;]{0,200}limiter[^;]{0,200}makeup[^;]{0,200}gain/s;
  ok(orderRe.test(mix) || /connect\(hp\)[\s\S]{0,300}connect\(comp\)[\s\S]{0,300}connect\(limiter\)[\s\S]{0,300}connect\(makeup\)[\s\S]{0,300}connect\(gain\)/.test(mix),
    'E6 a ORDEM espelha o grafo da sessão (audio.ts:71): src→hp→comp→limiter→makeup→gain→destination');
  ok(mix.includes("src.connect(gain).connect(off.destination)"), 'E7 o caminho SEM enhance segue byte a byte (src→gain→destination intocado)');
  ok(/import \{[^}]*ENHANCE_CHAIN[^}]*\}/.test(ee), 'E8 o import da constante no exportEngine');
}

/* ------------------------------------------------------------------ */
/* F — AudioEngine lê a constante + o toggle humano + o campo types    */
/* ------------------------------------------------------------------ */
{
  hr('F — o motor da sessão lê a MESMA constante · o toggle do painel');
  const au = read('src/lib/editor/audio.ts');
  ok(/import \{ ENHANCE_CHAIN \}/.test(au), 'F1 o AudioEngine importa ENHANCE_CHAIN (uma verdade só)');
  const branchIdx = au.indexOf('else if (opts.enhance)');
  const branch = au.slice(branchIdx, branchIdx + 1700);
  ok(branchIdx > 0 && /ENHANCE_CHAIN/.test(branch), 'F2 o ramo enhance lê a constante (o valor segue 85/−24/14/3.5/1.2/−1.5 — comportamento idêntico)');
  ok(au.includes('AudioFilterConfig') && /if \(f && f\.enabled\)/.test(au), 'F3 o ramo audioFilters OBS custom segue intocado (o estúdio humano do editor real)');
  const ty = read('src/lib/editor/types.ts');
  ok(/enhance: boolean; \/\/ melhoria de [áa]udio/.test(ty), 'F4 o campo REAL Clip.enhance intocado no types (o contrato do editor original)');
  const cpp = read('src/components/harness/ClipPropertiesPanel.tsx');
  ok(/Melhorar [áa]udio/.test(cpp), 'F5 o toggle no ClipPropertiesPanel com o NOME do editor orig ("Melhorar áudio")');
  ok(/patch\(\{ enhance: v \}\)/.test(cpp), 'F6 escreve no MESMO campo via patch (nunca duas verdades)');
  ok(/mediaKind !== 'image'/.test(cpp), 'F7 o toggle só aparece pra mídia com PCM (imagem não tem voz)');
  ok(/describeEnhanceChain|a mesma cadeia|highpass/.test(cpp), 'F8 o hint narra a cadeia (a régua do painel: cada controle ensina)');
}

/* ------------------------------------------------------------------ */
/* G — runtime REAL: a ponte compilada com a derivação viva           */
/* ------------------------------------------------------------------ */
{
  hr('G — runtime: registry 63 · editing 58 · FORBIDDEN 5 · fixed 61');
  try {
    const PTMP = join(ROOT, '.t71verify-ponte');
    rmSync(PTMP, { recursive: true, force: true });
    mkdirSync(PTMP, { recursive: true });
    execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
      '--moduleResolution', 'node', '--lib', 'es2020,dom', '--esModuleInterop',
      '--skipLibCheck', '--outDir', PTMP,
      'src/lib/agent/ponte/protocol.ts', 'src/lib/agent/toolsRegistry.ts',
      'src/lib/agent/projectContextBuilder.ts', 'src/lib/agent/autonomiaGuard.ts'],
      { cwd: ROOT, stdio: 'pipe', timeout: 180000 });
    const PROTO = require(join(PTMP, 'agent', 'ponte', 'protocol.js'));
    const R = require(join(PTMP, 'agent', 'toolsRegistry.js'));
    ok(R.GALAXYCUT_AI_TOOLS.length === 69, `G1 registry VIVO com 69 ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; a audio_enhance_voice da t71 + [v1.7.7/campo] +3 do campo); achou ${R.GALAXYCUT_AI_TOOLS.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
    const editing = PROTO.PONTE_EDITING_ACTIONS;
    ok(Array.isArray(editing) && editing.includes('audio_enhance_voice'),
      'G2 a tool entra na PONTE SOZINHA (derivação viva — o caminho PRIMÁRIO da ratificação)');
    ok(Array.isArray(editing) && editing.length === 64, `G3 editing 57→64 exato ([v1.7.11/campo] 61→63: +timeline_capture_composite +media_list; [v1.7.7/campo] +3 do campo (contado ${editing ? editing.length : 'n/a'}) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)`);
    ok(PROTO.PONTE_FORBIDDEN_TOOLS.length === 5, 'G4 FORBIDDEN segue 5 (a fronteira intacta)');
    ok(PROTO.PONTE_FIXED_ACTIONS.length === 67, `G5 fixed = 64+3 meta ([v1.7.11/campo] 64→66: +2 de edição; [v1.7.7/campo] +3 do campo (contado ${PROTO.PONTE_FIXED_ACTIONS.length}) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)`);
    rmSync(PTMP, { recursive: true, force: true });
  } catch (e) {
    ok(false, `G1-G5 compilação do protocolo falhou: ${String(e).slice(0, 240)}`);
  }
  // MUTATING fica 21 — a família de áudio segue sem gate (spec §10.2)
  try {
    const MTMP = join(ROOT, '.t71verify-plan');
    rmSync(MTMP, { recursive: true, force: true });
    mkdirSync(MTMP, { recursive: true });
    execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
      '--moduleResolution', 'node', '--lib', 'es2020,dom', '--esModuleInterop',
      '--skipLibCheck', '--outDir', MTMP, 'src/lib/agent/planMode.ts'],
      { cwd: ROOT, stdio: 'pipe', timeout: 180000 });
    const PM = require(join(MTMP, 'agent', 'planMode.js'));
    ok(PM.MUTATING_TOOLS.size === 22, `G6 MUTATING FICA 22 ([v1.7.7/campo] +timeline_remove_clip (a família de áudio — normalize/ducking/sfx — nunca teve gate; o molde do decreto é o normalize); achou ${PM.MUTATING_TOOLS.size}`);
    ok(!PM.MUTATING_TOOLS.has('audio_enhance_voice'), 'G7 audio_enhance_voice NÃO é mutante (a escolha registrada §10.2 — errata barata se o líder quiser gate)');
    rmSync(MTMP, { recursive: true, force: true });
  } catch (e) {
    ok(false, `G6-G7 compilação do planMode falhou: ${String(e).slice(0, 240)}`);
  }
}

/* ------------------------------------------------------------------ */
/* H — cascata F7b: as irmãs re-ancoradas COM CAUSA                   */
/* ------------------------------------------------------------------ */
{
  hr('H — cascata F7b: 62→63 / 57→58 / 60→61 com causa nas irmãs');
  const sisters = [
    'scripts/verify-agente-editor.mjs',
    'scripts/verify-local-models.mjs',
    'scripts/verify-plan-mode.mjs',
    'scripts/verify-ponte-protocol.mjs',
    'scripts/verify-r16-pacote-cinema.mjs',
    'scripts/verify-r16a3-autocut.mjs',
    'scripts/verify-t56-qa-visual.mjs',
    'scripts/verify-t59-broll-transcript.mjs',
    'scripts/verify-t60-pasta-agente.mjs',
    'scripts/verify-t64-olhos-agente.mjs',
    'scripts/verify-t65-ponte-autonoma.mjs',
    'scripts/verify-t66-whisper-honesto.mjs',
    'scripts/verify-t67-tracks-certos.mjs',
    'scripts/verify-t68-ux-concessao.mjs',
    'scripts/verify-ponte-seed.mjs',
  ];
  // [v1.7.11/campo] as âncoras ANDARAM de novo (registry 66→68, edição 61→63,
  // fixa 64→66): as irmãs re-ancoradas contam os números NOVOS e a CAUSA mora
  // no arquivo de cada irmã (a era que a re-ancorou).
  const CAUSAS = ['t71/F7b', 'v1.7.7/campo', 'v1.7.11/campo'];
  let ancoradas = 0;
  for (const s of sisters) {
    const src = read(s);
    const has68 = /=== 69\b|'69 Official'|includes\('69 Official'\)|length === 69\b|tools === 69\b|data\.tools === 69\b/.test(src);
    const has64 = /length === 64\b|tools === 64\b|data\.tools === 64\b/.test(src);
    const has67 = /PONTE_FIXED_ACTIONS\.length === 67\b/.test(src);
    const has22 = /size === 22\b|=== 22,/.test(src);
    const mentionsCausa = CAUSAS.some((c) => src.includes(c));
    if (has68 || has64 || has67 || has22) {
      ok(mentionsCausa, `H1 ${s} re-ancorada COM CAUSA (a causa mora no arquivo dela — [t71/F7b] / [v1.7.7/campo] / [v1.7.11/campo])`);
      ancoradas++;
    }
  }
  ok(ancoradas >= 12, `H2 a cascata alcança as irmãs que contam registry/ponte (${ancoradas} de ${sisters.length} — a lista exata no FEITO)`);
  // nenhuma agulha velha 62/57/60 sobrou viva, e o 66 de REGISTRY também não
  let stale = 0;
  for (const s of sisters) {
    const src = read(s);
    const bad62 = /length === 62\b|'62 Official'|includes\('62 Official'\)|tools === 62\b|data\.tools === 62\b|=== 62, 'M4/.test(src);
    const bad57 = /PONTE_EDITING_ACTIONS\.length === 57\b|editing\.length === 57\b|tools === 57 &&|data\.tools === 57\b/.test(src);
    const bad60 = /PONTE_FIXED_ACTIONS\.length === 60\b|length === 60 \(57|=== 60 \(58/.test(src);
    const bad66 = /GALAXYCUT_AI_TOOLS\.length === 66\b|names\.length === 66\b|tools\.length === 66\b|total === 66\b|'66 Official'|includes\('66 Official'\)|tools === 66\b|data\.tools === 66\b|=== 66, 'M4|=== 66 defs/.test(src);
    if (bad62 || bad57 || bad60 || bad66) {
      stale++;
      console.error(`  ✗ agulha velha em ${s}: 62=${bad62} 57=${bad57} 60=${bad60} 66-registry=${bad66}`);
    }
  }
  ok(stale === 0, `H3 zero agulhas velhas 62/57/60/66-de-registry vivas (achou ${stale})`);
}

/* ------------------------------------------------------------------ */
console.log(`\nT71 RESULTADO — ${pass} verificações, ${fail} falhas.`);
if (fail > 0) {
  console.error('T71 FALHOU — as que faltam:');
  failures.forEach((f) => console.error(`  ✗ ${f}`));
  process.exit(1);
}
console.log('T71 OK — o melhorador de áudio está provado: a cadeia ÚNICA, o campo REAL, o export lendo o mesmo.');
process.exit(0);
