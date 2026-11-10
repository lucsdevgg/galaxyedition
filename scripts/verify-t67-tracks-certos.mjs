#!/usr/bin/env node
/* ------------------------------------------------------------------ */
/* [t67] verify-t67-tracks-certos.mjs — a prova dos TRACKS CERTOS.     */
/* ------------------------------------------------------------------ */
/**
 * Estrutura (contada, molde t60/t64/t65):
 *   A — a LIB compila sozinha (tsc --strict em tmp) e require() vive em Node
 *       + pureza (zero fs/DOM/storage/relógio) + as 10 funções t67 exportadas
 *   B — o modelo: defaultHarnessTracks (espinha 0..4), nextTrackId (V3/A3/T2
 *       por kind), resolveTrackId (case-insensitive, a fonte ÚNICA),
 *       looksLikeTrackId (gatilho da recusa-ensina)
 *   C — addHarnessTrack: kind inválido recusa; label default/custom (trunc 40);
 *       append no fim (índice = length, zero remap)
 *   D — removeHarnessTrack COM GUARDA: espinha não se apaga; extra com
 *       clipes exige remove_clips; última do kind fica; inexistente ensina;
 *       vazia sai limpa; REMAP honesto (clipes das seguintes sobem 1)
 *   E — updateHarnessTrack (atribuição declarada, nunca flip cego) +
 *       allowedTrackIdsForClipCategory (a régua unificada por categoria)
 *   F — wiring (C4/C5): registry 59→62 (as 3 tools + param track + zoom
 *       40..200), executor (3 handlers + updateClip.track + ducking com o
 *       veto isVoiceCarrierClip + insertBroll unificado + clamps), ponte
 *       por derivação (editing 54→57), MUTATING 18→21, workspace (routing
 *       por tipo + harnessTracks + ref de mídia + save v2), bridge SEM
 *       clamp + zoom >= 40, TimelineCodeView tracks, forwarding da ponte
 *   G — runtime REAL: buildEditorState com tracks extras (kind/nome da
 *       LISTA, clip em faixa desconhecida → warning honesto, zoom 40 →
 *       scale 0.4, código em T1 → V2 byte a byte, muted/hidden viajam) +
 *       derivação viva da ponte compilada (62/57/5/60) + persistência v2
 *       (localStorage mockado: v1 lido intacto, v2 grava tracks só com
 *       extras, round-trip fiel)
 *   H — não-regressão: espinha byte a byte os TRACK_NAMES do bridge de
 *       hoje; resolveMediaByName segue o contrato (a resolução unificada
 *       do d6a); punch-in na régua única 40..200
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
const TMP = join(ROOT, '.t67verify');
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
  const fns = ['defaultHarnessTracks', 'nextTrackId', 'resolveTrackId', 'looksLikeTrackId',
    'addHarnessTrack', 'removeHarnessTrack', 'updateHarnessTrack',
    'allowedTrackIdsForClipCategory', 'removedClipsNote'];
  ok(fns.every((f) => typeof AG[f] === 'function'), 'A2 as 9 funções t67 exportadas vivem');
  // as 14 da t65 seguem vivas (a lib cresce sem quebrar)
  const t65fns = ['resolveMediaByName', 'trackForKind', 'compatibleTrack', 'trackMismatchNote',
    'findHarnessSlot', 'buildHarnessClip', 'clipDurationFor', 'resolveFolderInGrant',
    'quantize10', 'jobViewsForStatus', 'lateResultNote', 'revalidatePlanTargets',
    'trackJobProgress', 'closeJob'];
  ok(t65fns.every((f) => typeof AG[f] === 'function'), 'A3 as 14 da t65 seguem vivas (a lib cresce, não quebra)');
} catch (e) {
  hr('A — lib pura');
  ok(false, `A1 compilação da lib falhou: ${String(e).slice(0, 200)}`);
}

/* pureza: sem fs/DOM/storage/relógio no FONTE (a régua da casa p/ lib pura) */
{
  const src = readFileSync(join(ROOT, 'src/lib/agent/autonomiaGuard.ts'), 'utf8');
  hr('A4 — pureza da lib (zero fs/DOM/storage/timer)');
  ok(!/require\(['"]node:(fs|path|timers)/.test(src), 'A4a zero require node:fs/path/timers');
  ok(!/\bdocument\b|\bwindow\b|\blocalStorage\b/.test(src), 'A4b zero DOM/storage');
  ok(!/\bnew Date\b|\bDate\.now\b|setTimeout|setInterval/.test(src), 'A4c zero relógio/timer');
  ok(/from '\.\/pastaGuard'/.test(src), 'A4d reexporta a régua da pastaGuard (uma verdade só)');
}

/* ------------------------------------------------------------------ */
/* B — o modelo: espinha + sequência + resolução ÚNICA                 */
/* ------------------------------------------------------------------ */
if (AG) {
  hr('B — espinha/nextTrackId/resolveTrackId (§4.1)');
  const spine = AG.defaultHarnessTracks();
  ok(Array.isArray(spine) && spine.length === 5, 'B1 a espinha tem as 5 faixas estruturais');
  ok(JSON.stringify(spine.map((t) => t.id)) === JSON.stringify(['V1', 'V2', 'T1', 'A1', 'A2']), 'B2 ids da espinha byte a byte os atuais (o contrato de trackIndex)');
  ok(spine[0].kind === 'video' && spine[1].kind === 'video' && spine[2].kind === 'text' && spine[3].kind === 'audio' && spine[4].kind === 'audio', 'B3 kinds da espinha (0/1 vídeo · 2 texto · 3/4 áudio — harnessTrackKind hoje)');
  ok(JSON.stringify(spine.map((t) => t.label)) === JSON.stringify(['V1 · Principal', 'V2 · Sobreposição', 'T1 · Legendas', 'A1 · Trilha', 'A2 · Efeitos']), 'B4 labels da espinha byte a byte os TRACK_NAMES do bridge de hoje');

  ok(AG.nextTrackId(spine, 'video') === 'V3', 'B5 próximo vídeo → V3');
  ok(AG.nextTrackId(spine, 'audio') === 'A3', 'B6 próximo áudio → A3 (a faixa da skill do dono: A1 voz · A2 música · A3 SFX)');
  ok(AG.nextTrackId(spine, 'text') === 'T2', 'B7 próximo texto → T2');
  const comExtras = [...spine, { id: 'A3', kind: 'audio', label: 'A3 · SFX' }];
  ok(AG.nextTrackId(comExtras, 'audio') === 'A4', 'B8 a sequência CONTINUA por kind (A3 existe → A4)');
  ok(AG.nextTrackId(comExtras, 'video') === 'V3', 'B9 sequências independentes por kind');

  const r1 = AG.resolveTrackId('A1', comExtras);
  ok(r1 && r1.index === 3 && r1.def.kind === 'audio', 'B10 resolveTrackId: espinha → índice do contrato');
  const r2 = AG.resolveTrackId('a3', comExtras);
  ok(r2 && r2.index === 5 && r2.def.id === 'A3', 'B11 resolveTrackId case-insensitive (o LLM escreve como lê)');
  ok(AG.resolveTrackId('V9', comExtras) === null, 'B12 inexistente → null (o caller recusa ensinando)');
  ok(AG.resolveTrackId('', comExtras) === null, 'B13 vazio → null');
  ok(AG.looksLikeTrackId('V3') === true && AG.looksLikeTrackId('a7') === true && AG.looksLikeTrackId('T2') === true, 'B14 looksLikeTrackId reconhece o padrão');
  ok(AG.looksLikeTrackId('banana') === false && AG.looksLikeTrackId('V') === false && AG.looksLikeTrackId('') === false, 'B15 texto livre NÃO é track spec (cai no routing default da t65)');
}

/* ------------------------------------------------------------------ */
/* C — addHarnessTrack                                                 */
/* ------------------------------------------------------------------ */
if (AG) {
  hr('C — addHarnessTrack (§4.2)');
  const spine = AG.defaultHarnessTracks();
  const bad = AG.addHarnessTrack(spine, 'overlay');
  ok(bad.ok === false && /inválido/.test(bad.note), 'C1 kind inválido → recusa ensinando os 3 kinds');
  const sfx = AG.addHarnessTrack(spine, 'audio', 'A3 · SFX');
  ok(sfx.ok === true && sfx.track.id === 'A3' && sfx.track.kind === 'audio', 'C2 cria A3 de áudio (a faixa que a skill pede)');
  ok(sfx.tracks.length === 6 && sfx.tracks[5].id === 'A3', 'C3 append NO FIM (índice 5 — zero remap de clipes)');
  ok(sfx.track.label === 'A3 · SFX', 'C4 label custom respeitada');
  const def = AG.addHarnessTrack(spine, 'video');
  ok(def.ok === true && def.track.label === 'V3 · Vídeo', 'C5 label default derivado (id · kind)');
  const longo = AG.addHarnessTrack(spine, 'audio', 'X'.repeat(80));
  ok(longo.ok === true && longo.track.label.length === 40, 'C6 label truncado em 40 (a barra da UI não estica)');
}

/* ------------------------------------------------------------------ */
/* D — removeHarnessTrack COM GUARDA (§5.1)                            */
/* ------------------------------------------------------------------ */
if (AG) {
  hr('D — removeHarnessTrack (a recusa EM SILÊNCIO da engine não é o contrato do agente)');
  const spine = AG.defaultHarnessTracks();
  const clipsVazios = [];

  const espinha = AG.removeHarnessTrack(spine, 'V1', { clips: clipsVazios });
  ok(espinha.ok === false && /ESTRUTURAL/.test(espinha.note), 'D1 espinha NÃO se apaga (recusa documentada com o porquê)');
  const a1espinha = AG.removeHarnessTrack(spine, 'A1', { clips: clipsVazios });
  ok(a1espinha.ok === false && /ESTRUTURAL/.test(a1espinha.note), "D2 A1 idem (a espinha é as 5)");

  const inexistente = AG.removeHarnessTrack(spine, 'V9', { clips: clipsVazios });
  ok(inexistente.ok === false && /não existe/.test(inexistente.note) && /V1, V2/.test(inexistente.note), 'D3 inexistente → recusa LISTANDO as faixas reais');

  const comA3 = [...spine, { id: 'A3', kind: 'audio', label: 'A3 · SFX' }];
  const clipsNaA3 = [
    { id: 'c1', trackIndex: 0 },
    { id: 'c2', trackIndex: 5 },
    { id: 'c3', trackIndex: 5 },
  ];
  const destrutiva = AG.removeHarnessTrack(comA3, 'A3', { clips: clipsNaA3 });
  ok(destrutiva.ok === false && /2 clipe/.test(destrutiva.note) && /remove_clips/.test(destrutiva.note), 'D4 extra COM clipes sem remove_clips → recusa com contagem + o caminho da intenção explícita');
  const explicita = AG.removeHarnessTrack(comA3, 'A3', { clips: clipsNaA3, removeClips: true });
  ok(explicita.ok === true && JSON.stringify(explicita.removedClipIds) === JSON.stringify(['c2', 'c3']), 'D5 remove_clips:true → a intenção explícita remove faixa E clipes (ids auditáveis)');
  ok(explicita.clips.length === 1 && explicita.clips[0].id === 'c1', 'D6 os clipes das OUTRAS faixas sobrevivem');

  const vazia = AG.removeHarnessTrack(comA3, 'A3', { clips: clipsNaA3.filter((c) => c.trackIndex !== 5) });
  ok(vazia.ok === true && vazia.removedClipIds.length === 0, 'D7 extra VAZIA sai limpa (sem drama)');

  const ultima = AG.removeHarnessTrack(comA3, 'A3', { clips: [] });
  ok(ultima.ok === true, 'D8 A3 vazia com A1/A2 vivas → remove (não é última do kind)');

  // REMAP honesto: remover a faixa 5 com clipes na 6 → os da 6 sobem pra 5
  const comA3A4 = [...spine, { id: 'A3', kind: 'audio', label: 'A3' }, { id: 'A4', kind: 'audio', label: 'A4' }];
  const clipsRemap = [
    { id: 'x', trackIndex: 6 },
    { id: 'y', trackIndex: 5 },
  ];
  const remap = AG.removeHarnessTrack(comA3A4, 'A3', { clips: clipsRemap, removeClips: true });
  ok(remap.ok === true && remap.tracks.length === 6 && remap.tracks[5].id === 'A4', 'D9 a lista fecha o buraco (A4 assume o índice 5)');
  const moved = remap.clips.find((c) => c.id === 'x');
  ok(moved && moved.trackIndex === 5, 'D10 o clipe da faixa SEGUINTE sobe 1 índice (remap honesto — trackIndex nunca aponta pro nada)');

  // última do kind: só V1/V2 de vídeo → remover V2 recusa
  const soVideo = [spine[0], spine[1]];
  const ultimaVideo = AG.removeHarnessTrack(soVideo, 'V2', { clips: [] });
  // (soVideo não é a espinha completa — o índice 1 É espinha, então a guarda estrutural dispara antes; prova a PRECEDÊNCIA das guardas)
  ok(ultimaVideo.ok === false && /ESTRUTURAL/.test(ultimaVideo.note), 'D11 precedência das guardas: espinha antes de última-do-kind');

  const extrasAudio = [spine[0], spine[1], spine[2], { id: 'V9', kind: 'video', label: 'V9' }, { id: 'V8', kind: 'video', label: 'V8' }, { id: 'A9', kind: 'audio', label: 'A9' }];
  const ultimaAudio = AG.removeHarnessTrack(extrasAudio, 'A9', { clips: [] });
  ok(ultimaAudio.ok === false && /última faixa/.test(ultimaAudio.note), 'D12 última do kind → recusa (defesa em profundidade: registro v2 SEM a espinha de áudio — o agrupamento nunca fica órfão, molde engine store.ts:986)');
}

/* ------------------------------------------------------------------ */
/* E — updateHarnessTrack + a régua por categoria                      */
/* ------------------------------------------------------------------ */
if (AG) {
  hr('E — updateHarnessTrack + allowedTrackIdsForClipCategory (§5.2/§3.2)');
  const spine = AG.defaultHarnessTracks();
  const m = AG.updateHarnessTrack(spine, 'A1', { muted: true });
  ok(m.ok === true && m.tracks[3].muted === true, 'E1 muted declarado (atribuição, nunca flip cego)');
  ok(/muted=true/.test(m.note), 'E2 a nota narra o campo mudado');
  const h = AG.updateHarnessTrack(m.tracks, 'A1', { hidden: true, label: 'A1 · Narração' });
  ok(h.ok === true && h.tracks[3].hidden === true && h.tracks[3].label === 'A1 · Narração', 'E3 hidden + label juntos (o toggleTrack da engine exposto com estado)');
  const noOp = AG.updateHarnessTrack(spine, 'A1', { muted: false });
  ok(noOp.ok === true && /nada a mudar/.test(noOp.note), 'E4 pedido igual ao estado → ok com nota honesta (não é erro)');
  const ruim = AG.updateHarnessTrack(spine, 'V9', { muted: true });
  ok(ruim.ok === false && /não existe/.test(ruim.note), 'E5 faixa inexistente → recusa listando as reais');

  const comA3 = [...spine, { id: 'A3', kind: 'audio', label: 'A3 · SFX' }];
  const legendas = AG.allowedTrackIdsForClipCategory({ isCaption: true }, comA3);
  ok(JSON.stringify(legendas) === JSON.stringify(['T1']), 'E6 legenda → faixas de TEXTO');
  const code = AG.allowedTrackIdsForClipCategory({ tsxCode: 'x' }, comA3);
  ok(JSON.stringify(code) === JSON.stringify(['V1', 'V2']), 'E7 código TSX → faixas de VÍDEO');
  const mp3 = AG.allowedTrackIdsForClipCategory({ mediaKind: 'audio' }, comA3);
  ok(JSON.stringify(mp3) === JSON.stringify(['A1', 'A2', 'A3']), 'E8 mp3 → faixas de ÁUDIO (A3 extra INCLUSA — a régua é viva)');
  const mp4 = AG.allowedTrackIdsForClipCategory({ mediaKind: 'video' }, comA3);
  ok(JSON.stringify(mp4) === JSON.stringify(['V1', 'V2']), 'E9 vídeo → faixas de VÍDEO');
  const png = AG.allowedTrackIdsForClipCategory({ mediaKind: 'image' }, comA3);
  ok(JSON.stringify(png) === JSON.stringify(['V1', 'V2']), 'E10 imagem → faixas de VÍDEO (o gêmeo do allowedTracks humano TimelineCodeView:144-150)');
  const textoClip = AG.allowedTrackIdsForClipCategory({ text: { content: 'oi' } }, comA3);
  ok(JSON.stringify(textoClip) === JSON.stringify(['T1']), 'E11 clipe de texto sem mídia → TEXTTrack (a mesma detecção da UI)');
  ok(AG.removedClipsNote([]) === '', 'E12 nota de removidos vazia = string vazia');
  ok(/clipes removidos/.test(AG.removedClipsNote(['a.mp3', 'b.wav'])), 'E13 a nota do destrutivo auditável nomeia os clipes');
}

/* ------------------------------------------------------------------ */
/* F — wiring (commit C4/C5) — registry/executor/ponte/workspace       */
/* ------------------------------------------------------------------ */
{
  hr('F — wiring registry/executor/ponte/workspace/bridge/store');
  const reg = readFileSync(join(ROOT, 'src/lib/agent/toolsRegistry.ts'), 'utf8');
  ok(/name: 'timeline_add_track'/.test(reg), 'F1 timeline_add_track NASCE no registry (d3)');
  ok(/name: 'timeline_update_track'/.test(reg), 'F2 timeline_update_track NASCE (d4 — o toggleTrack exposto)');
  ok(/name: 'timeline_remove_track'/.test(reg), 'F3 timeline_remove_track NASCE (d4 — a guarda destrutiva)');
  const total = (reg.match(/name: '/g) || []).length;
  ok(total === 69, `F4 registry 59→69 exato ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; [t71/F7b] +audio_enhance_voice; [v1.7.7/campo] +3 tools do campo; contado ${total}) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
  ok(/69 Official/.test(reg), 'F5 header honesto: 69 Official ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; [v1.7.7/campo] +3 do campo ([t71/F7b] +audio_enhance_voice) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  ok(/name: 'timeline_update_clip'[\s\S]{0,3000}track: \{ type: 'string'/.test(reg), 'F6 update_clip ganha param track (d2)');
  ok(/name: 'timeline_update_clip'[\s\S]{0,4800}volume: \{ type: 'number'/.test(reg), 'F6b update_clip ganha param volume (fix-volume — schema anuncia 0..2.0: [t82/P0] 0 = MUDO, o piso 0.05 tornava impossível silenciar uma cama)');
  ok(/40\.\.200|40\.\. 200/.test(reg), 'F7 a descrição do zoom_pct declara o piso 40 (d6b)');
  ok(!/zoom\/punch-in da mídia \(100\.\.200\)/.test(reg), 'F8 o "(100..200)" do registry MORREU');

  const exec = readFileSync(join(ROOT, 'src/lib/agent/toolExecutor.ts'), 'utf8');
  ok(/case 'timeline_add_track'/.test(exec), 'F9 executor despacha timeline_add_track');
  ok(/const vol = num\(params\.volume, 0, 2\.0\)/.test(exec), 'F12 executor aplica volume no clipe REAL (0..2.0 — [t82/P0] o piso 0.05 clampava o pedido "volume 0" em −26 dB; 0 = mudo de verdade, e a prévia/export já tratam 0 como silêncio)');
  ok(/next\.volume = vol;/.test(exec), 'F13 volume escreve no campo REAL (prévia e export leem o mesmo campo)');
  ok(/case 'timeline_update_track'/.test(exec), 'F10 executor despacha timeline_update_track');
  ok(/case 'timeline_remove_track'/.test(exec), 'F11 executor despacha timeline_remove_track');
  ok(/getTracks\?:/.test(exec) && /setTracks\?:/.test(exec), 'F12 ToolExecutionContext ganha getTracks/setTracks (a lista viva chega ao executor)');
  ok(/allowedTrackIdsForClipCategory/.test(exec), 'F13 o param track do update_clip bebe da régua UNIFICADA por categoria');
  ok(/resolveTrackId/.test(exec), 'F14 a resolução de faixa é a FONTE ÚNICA (resolveTrackId contra a lista)');
  ok(/num\(params\.zoom_pct, 40, 200\)/.test(exec), 'F15 o clamp do zoom estica o piso pra 40 (d6b)');
  ok(!/num\(params\.zoom_pct, 100, 200\)/.test(exec), 'F16 o clamp 100..200 MORREU');
  // d5 — o veto DENTRO do filtro de música
  ok(/defendedVoice/.test(exec) && /voice_defended/.test(exec), 'F17 ducking: o portador de voz é DEFENDIDO com nota (d5)');
  const duckFn = exec.slice(exec.indexOf('async function applyAutoDuckingTool'));
  const filterSrc = duckFn.slice(0, duckFn.indexOf('const gainDb'));
  ok(/isVoiceCarrierClip\(c\)/.test(filterSrc), 'F18 o veto isVoiceCarrierClip roda DENTRO do filtro de music (a ordem que o campo provou errada, curada)');
  ok(/!music\.includes\(c\)/.test(duckFn), 'F19 o saved-life t61 (trackIndex <= 1) e o captions-first seguem intactos');
  // d6a — resolução unificada
  ok(/resolveMediaByName\(name, lib\)|resolveMediaByName\(name,\s*lib\)/.test(exec), 'F20 insertBroll resolve pela FONTE ÚNICA (resolveMediaByName — a mesma do add_clip)');
  ok(!/\[\.\.\.lib\]\.reverse\(\)\.find/.test(exec), 'F21 o lookup exato-reverse MORREU (a segunda verdade)');
  // d1 — o punch-in na régua única
  ok(/visual_apply_punch_in/.test(exec) && /Math\.min\(200, Math\.max\(40/.test(exec), 'F22 punch-in ganha o MESMO clamp 40..200 (régua única do campo)');

  const pm = readFileSync(join(ROOT, 'src/lib/agent/planMode.ts'), 'utf8');
  const mutatingBlock = pm.slice(pm.indexOf('MUTATING_TOOLS'), pm.indexOf(']);', pm.indexOf('MUTATING_TOOLS')));
  const mutatingCount = (mutatingBlock.match(/'/g) || []).length / 2;
  ok(/'timeline_add_track'/.test(mutatingBlock) && /'timeline_update_track'/.test(mutatingBlock) && /'timeline_remove_track'/.test(mutatingBlock), 'F23 as 3 tools são MUTANTES (gate t24 no molde das irmãs)');
  ok(mutatingCount === 22, `F24 MUTATING_TOOLS 18→22 ([v1.7.7/campo] +timeline_remove_clip — destrutiva como a irmã remove_track; contado ${mutatingCount})`);

  const ws = readFileSync(join(ROOT, 'src/components/harness/AgentHarnessWorkspace.tsx'), 'utf8');
  const insertFn = ws.slice(ws.indexOf('const insertMediaToTimeline'), ws.indexOf('const insertRemotionToTimeline'));
  ok(/trackForKind/.test(insertFn), 'F25 insertMediaToTimeline roteia POR TIPO (a lib da t65 — d1)');
  ok(/findHarnessSlot/.test(insertFn), 'F26 o insert da UI NUNCA EMPILHA (o mesmo findHarnessSlot da tool)');
  ok(/buildHarnessClip/.test(insertFn), 'F27 o clipe nasce pela MESMA construtora (mediaKind sempre — a lição :388)');
  ok(!/trackIndex: 0,/.test(insertFn), 'F28 o trackIndex: 0 hardcoded do insert MORREU');
  ok(/harnessTracks/.test(ws), 'F29 o workspace ganha o estado harnessTracks (a lista viva)');
  ok(/getTracks:/.test(ws) && /setTracks:/.test(ws), 'F30 o toolContext expõe getTracks/setTracks');
  ok(/mediaItemsRef/.test(ws), 'F31 o espelho síncrono da biblioteca (a causa raiz do d6a: closure-stale)');
  const ctxBlock = ws.slice(ws.indexOf('getMediaLibrary:'), ws.indexOf('addMedia:') + 600);
  ok(/mediaItemsRef\.current/.test(ctxBlock), 'F32 getMediaLibrary lê o REF (frescor no MESMO turno)');
  ok(/saveHarnessTimeline\(\s*pid,\s*timelineClips,\s*mediaItems,\s*\{\s*tracks: harnessTracks,\s*isDurablePath/.test(ws), 'F33 o save t62 leva as tracks (persistência v2 — opts.tracks) E o índice de mídia durável junto ([t78/F7b] isDurablePath injetado — clips+tracks+media no MESMO registro, a MESMA janela)');

  const store = readFileSync(join(ROOT, 'src/lib/editor/harnessTimelineStore.ts'), 'utf8');
  ok(/HARNESS_TIMELINE_STORE_VERSION = 3/.test(store), 'F34 a store versiona pra 3 ([t78/F7b]: v2 somou tracks; v3 soma o campo media opcional — o índice de mídia durável; v1/v2 seguem LIDOS intactos)');
  ok(/tracks\?:/.test(store), 'F35 StoredHarnessTimeline ganha tracks opcional (v1 lido intacto)');

  const bridge = readFileSync(join(ROOT, 'src/lib/editor/harnessExportBridge.ts'), 'utf8');
  ok(!/Math\.min\(4, c\.trackIndex\)/.test(bridge), 'F36 o CLAMP SILENTE 0..4 do export MORREU (a segunda verdade)');
  ok(/tracks\?:/.test(bridge) && /opts\?\.tracks/.test(bridge), 'F37 buildEditorState recebe a LISTA de faixas');
  ok(/c\.zoomPct >= 40/.test(bridge), 'F38 o carry do zoom estende (>= 40 → scale — sem isso o export mentiria p/ zoom <100)');
  ok(!/c\.zoomPct && c\.zoomPct >= 100/.test(bridge), 'F39 o >= 100 do carry MORREU');

  const tcv = readFileSync(join(ROOT, 'src/components/harness/TimelineCodeView.tsx'), 'utf8');
  ok(/tracks\?:/.test(tcv), 'F40 TimelineCodeView aceita a lista de faixas (lanes dinâmicas)');
  ok(/allowedTrackIdsForClipCategory/.test(tcv), 'F41 o clamp humano do drag bebe da régua UNIFICADA (o gêmeo visual)');
  ok(!/const allowedTracks = useCallback\(\(c: TimelineClipItem\): number\[\] => \{\s*const isCap/.test(tcv), 'F42 a régua LOCAL por categoria da UI morre (uma verdade só)');

  const acc = readFileSync(join(ROOT, 'src/components/harness/AgentCommandCenter.tsx'), 'utf8');
  ok(/getTracks:/.test(acc), 'F43 o AgentCommandCenter fornece getTracks à ponte');
  const pet = readFileSync(join(ROOT, 'src/components/harness/hooks/usePonteExternalTurn.ts'), 'utf8');
  ok(/getTracks:/.test(pet), 'F44 o usePonteExternalTurn fornece getTracks à ponte (o cérebro externo monta faixas)');
}

/* ------------------------------------------------------------------ */
/* G — runtime REAL: ponte derivada + bridge com extras + persistência */
/* ------------------------------------------------------------------ */
{
  hr('G — derivação viva da ponte + bridge com tracks extras (runtime)');
  try {
    const PTMP = join(ROOT, '.t67verify-ponte');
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
    ok(R.GALAXYCUT_AI_TOOLS.length === 69, `G1 registry VIVO com 69 ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; [t71/F7b] +audio_enhance_voice; [v1.7.7/campo] +3 do campo); achou ${R.GALAXYCUT_AI_TOOLS.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
    const editing = PROTO.PONTE_EDITING_ACTIONS;
    ok(Array.isArray(editing) && editing.includes('timeline_add_track') && editing.includes('timeline_update_track') && editing.includes('timeline_remove_track'), 'G2 as 3 tools entram na PONTE SOZINHAS (derivação viva)');
    ok(Array.isArray(editing) && editing.length === 64, `G3 editing 54→64 exato ([v1.7.11/campo] 61→63: +timeline_capture_composite +media_list; [v1.7.7/campo] +3 do campo ([t71/F7b] +audio_enhance_voice derivou; contado ${editing ? editing.length : 'n/a'})`);
    ok(PROTO.PONTE_FORBIDDEN_TOOLS.length === 5, 'G4 FORBIDDEN segue 5 (fronteira intacta)');
    ok(PROTO.PONTE_FIXED_ACTIONS.length === 67, `G5 fixed = 64+3 meta ([v1.7.11/campo] 64→66: +2 de edição; [v1.7.7/campo] +3 do campo ([t71/F7b] +audio_enhance_voice; contado ${PROTO.PONTE_FIXED_ACTIONS.length}) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)`);
    rmSync(PTMP, { recursive: true, force: true });
  } catch (e) {
    ok(false, `G1-G5 compilação do protocolo falhou: ${String(e).slice(0, 240)}`);
  }

  // bridge REAL compilado (molde verify-harness-bridge/t32) com extras
  try {
    const BTMP = join(ROOT, '.t67verify-bridge');
    rmSync(BTMP, { recursive: true, force: true });
    mkdirSync(BTMP, { recursive: true });
    execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
      '--moduleResolution', 'node', '--lib', 'es2020,dom', '--esModuleInterop',
      '--skipLibCheck', '--outDir', BTMP,
      'src/lib/editor/harnessExportBridge.ts', 'src/lib/editor/exporter.ts',
      'src/lib/editor/exportPresetMap.ts', 'src/lib/agent/toolsRegistry.ts'],
      { cwd: ROOT, stdio: 'pipe', timeout: 240000 });
    const bridge = require(join(BTMP, 'editor', 'harnessExportBridge.js'));

    const tracks = [
      ...AG.defaultHarnessTracks(),
      { id: 'V3', kind: 'video', label: 'V3 · B-roll 2', muted: true },
      { id: 'A3', kind: 'audio', label: 'A3 · SFX' },
    ];
    const media = [{ name: 'a.mp4', objectUrl: 'blob:u1', kind: 'video', durationSec: 5, width: 1080, height: 1920 }];
    const clips = [
      { id: 'c1', name: 'a', trackIndex: 5, startSec: 0, durationSec: 5, mediaUrl: 'blob:u1', mediaKind: 'video' }, // V3 extra
      { id: 'c2', name: 'b', trackIndex: 9, startSec: 0, durationSec: 3, mediaUrl: 'blob:u1', mediaKind: 'video' }, // faixa desconhecida
      { id: 'c3', name: 'z', trackIndex: 1, startSec: 0, durationSec: 2, mediaUrl: 'blob:u1', mediaKind: 'video', zoomPct: 40 }, // zoom encolhe
    ];
    const st = bridge.buildEditorState(media, clips, '9:16', { tracks });
    const t5 = st.tracks.find((t) => t.id === 'htrack_5');
    ok(!!t5 && t5.kind === 'video' && t5.name === 'V3 · B-roll 2', 'G6 faixa EXTRA vira track REAL no export (kind e nome da LISTA — o clamp silente morreu)');
    ok(t5 && t5.muted === true, 'G7 o muted da faixa viaja (o estado declarado pelo agente)');
    ok(st.warnings.some((w) => /trackIndex 9|não existe na lista/.test(w)), 'G8 clip em faixa DESCONHECIDA → warning honesto (nunca clamp calado)');
    const c3 = st.clips.find((c) => Math.abs(c.scale - 0.4) < 0.001);
    ok(!!c3, 'G9 zoom 40% → scale 0.4 no export (o piso estica e o EXPORT segue a tool — uma verdade só)');
    const orphan = st.clips.find((c) => c.id.includes('c2'));
    ok(!orphan, 'G10 o clip de faixa desconhecida NÃO entra clamped (sai da lista com warning)');

    // não-regressão do clamp de código: T1 → V2 (byte a byte o comportamento t43)
    const codeClips = [{ id: 'cx', name: 'titulo', trackIndex: 2, startSec: 0, durationSec: 4, tsxCode: '<Remotion/>', code: { template: 'fallback', headline: 't' } }];
    const st2 = bridge.buildEditorState([], codeClips, '16:9', { tracks });
    const codeClip = st2.clips.find((c) => c.kind === 'code');
    ok(!!codeClip && codeClip.trackId === 'htrack_1', 'G11 código em T1 → V2 (comportamento t43 byte a byte — a lista não mudou a espinha)');

    // default SEM tracks = espinha (não-regressão total do caller atual)
    const st3 = bridge.buildEditorState(media, [clips[0]], '9:16');
    ok(st3.warnings.some((w) => /trackIndex 5|não existe na lista/.test(w)), 'G12 sem a lista → espinha (clip na 5 é honesto warning, igual ao clamp de hoje — MAS declarado)');
    rmSync(BTMP, { recursive: true, force: true });
  } catch (e) {
    ok(false, `G6-G12 compilação do bridge falhou: ${String(e).slice(0, 240)}`);
  }

  // persistência v2 com localStorage mockado (molde verify-t62)
  try {
    const STMP = join(ROOT, '.t67verify-store');
    rmSync(STMP, { recursive: true, force: true });
    mkdirSync(STMP, { recursive: true });
    execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
      '--moduleResolution', 'node', '--strict', '--skipLibCheck',
      '--outDir', STMP, 'src/lib/editor/harnessTimelineStore.ts', 'src/lib/agent/autonomiaGuard.ts'],
      { cwd: ROOT, stdio: 'pipe', timeout: 120000 });
    const mem = new Map();
    globalThis.window = {};
    globalThis.localStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
    };
    const HTS = require(join(STMP, 'editor', 'harnessTimelineStore.js'));
    ok(HTS.HARNESS_TIMELINE_STORE_VERSION === 3, 'G13 a store versiona 3 ([t78/F7b] — tracks da v2 + media da v3; compat de leitura nas duas direções)');

    // v1 legado lido intacto
    const legacyClip = { id: 'lc1', name: 'voz.mp3', trackIndex: 3, startSec: 0, durationSec: 19.2 };
    mem.set('galaxycut_harness_timeline_p1', JSON.stringify({ version: 1, savedAt: 1, clips: [legacyClip] }));
    const v1 = HTS.loadHarnessTimeline('p1');
    ok(Array.isArray(v1) && v1.length === 1 && v1[0].id === 'lc1', 'G14 registro v1 lido intacto (round-trip t62 preservado)');

    // v2 grava tracks SÓ quando extras existem (opts.tracks — o contrato do save)
    const saved2 = HTS.saveHarnessTimeline('p2', [legacyClip], [], { tracks: AG.defaultHarnessTracks() });
    const raw2 = JSON.parse(mem.get('galaxycut_harness_timeline_p2'));
    ok(saved2 === true && raw2.version === 3 && raw2.tracks === undefined, 'G15 espinha default → tracks NÃO gravadas (o registro não polui) — e v3 sem isDurablePath => media também NÃO nasce ([t78/F7b] o campo só existe com duráveis)');
    const extras = [...AG.defaultHarnessTracks(), { id: 'A3', kind: 'audio', label: 'A3 · SFX' }];
    HTS.saveHarnessTimeline('p3', [legacyClip], [], { tracks: extras });
    const raw3 = JSON.parse(mem.get('galaxycut_harness_timeline_p3'));
    ok(raw3.tracks && raw3.tracks.length === 6 && raw3.tracks[5].id === 'A3', 'G16 extras → gravadas (a faixa do agente sobrevive ao restart)');
    const back = HTS.loadHarnessTimelineTracks('p3');
    ok(Array.isArray(back) && back.length === 6 && back[5].id === 'A3' && back[5].kind === 'audio', 'G17 loadHarnessTimelineTracks devolve a lista fiel (o restore semeia as extras)');

    delete globalThis.window;
    delete globalThis.localStorage;
    rmSync(STMP, { recursive: true, force: true });
  } catch (e) {
    ok(false, `G13-G17 persistência v2 falhou: ${String(e).slice(0, 240)}`);
  }
}

/* ------------------------------------------------------------------ */
/* H — não-regressão: a espinha é o contrato; o zoom na régua única    */
/* ------------------------------------------------------------------ */
if (AG) {
  hr('H — não-regressão da espinha e da resolução por nome');
  const spine = AG.defaultHarnessTracks();
  ok(spine.every((t) => t.muted !== true && t.hidden !== true), 'H1 a espinha nasce limpa (muted/hidden ausentes)');
  const lib = [{ name: 'take-voz.mp3', kind: 'audio', durationSec: 19.2 }];
  const r = AG.resolveMediaByName('take-voz.mp3', lib);
  ok(r.ok === true && r.media.kind === 'audio', 'H2 resolveMediaByName segue o contrato (a fonte unificada do d6a)');
  const reg = readFileSync(join(ROOT, 'src/lib/agent/toolsRegistry.ts'), 'utf8');
  const addClip = reg.slice(reg.indexOf("name: 'timeline_add_clip'"), reg.indexOf("name: 'timeline_update_clip'"));
  ok(/enum: \['V1', 'V2', 'T1', 'A1', 'A2'\]/.test(addClip) || /V3/.test(addClip), 'H3 o add_clip declara a régua de faixas (espinha + extras)');
}

/* ------------------------------------------------------------------ */
rmSync(TMP, { recursive: true, force: true });
console.log(`\n${'═'.repeat(72)}`);
console.log(`verify-t67-tracks-certos: ${pass} ok · ${fail} fail`);
if (fail > 0) {
  console.error('FALHAS:');
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log('TRACKS CERTOS provados: a faixa certa, a barra que nasce, o ouvido que acha a voz.');
process.exit(0);
