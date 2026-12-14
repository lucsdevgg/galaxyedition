#!/usr/bin/env node
/* ------------------------------------------------------------------ */
/* [t72] verify-t72-olhos-restore.mjs — a prova dos OLHOS NO RESTORE. */
/* ------------------------------------------------------------------ */
/**
 * Estrutura (contada, molde t71/t70):
 *   A — a LIB pura (frameCapture t72): a CASCATA DE 4 CANAIS na ordem do
 *       remap t62 (blob: > localPath/clip-path > mediaName > name) · o
 *       cenário DO CAMPO (blob re-aberto sem localPath + âncora do save →
 *       olhos abertos no canal clip-path com healed=true) · a recusa que
 *       ensina quando nenhum canal tem disco · a ambiguidade DECLARADA ·
 *       o órfão endereçado ensinando o re-import · idempotência · o
 *       outcome com a HISTÓRIA (channel/healed no summary e no data.source)
 *   B — ESPELHO: a ordem da cascata é a ordem VIVA do remap t62 (lida do
 *       harnessTimelineStore.ts, não cravada) · a semântica de nome é a do
 *       resolveMediaByName t65/t67 (lida do autonomiaGuard.ts)
 *   C — wiring vivo: captureFrameTool bebe resolveCaptureSource · o find de
 *       canal ÚNICO morreu · a recusa velha "não tem caminho em disco"
 *       morreu · o healing patchMedia DECLARADO no ToolExecutionContext e
 *       chamado quando healed · o harness liga o membro (molde addMedia,
 *       ref síncrono) · o hint do registry honesto
 *   D — FRONTEIRA por refs fixas ([t78-fold] RE-ANCORADA: BASE_REF e5dbf0e —
 *       o corte v1.7.2 onde a spec t78 despachou a absorção · ENTREGA_REF
 *       ancorada ANTES do push, lição 8): o território é o da ENTREGA t78
 *       (a t72 viaja DENTRO dela); main.js SÓ GANHA a porta t78 (diff sem
 *       remoções — o decode gêmeo do capture segue byte a byte); o REMAP
 *       t62 INTOCADO por dentro (a store ganhou o v3 do t78 — o save/load
 *       cresceram, a FUNÇÃO que a cascata espelha não); package.json
 *       INTOCADO (zero dependência)
 *   E — contadores vivos: registry FICA 63 (a t72 é cura de RESOLUÇÃO, não
 *       tool nova) · MUTATING FICA 21 (read-only segue fora) · a suíte
 *       conta 53 verifies ([t79-fold] re-ancorada: t77 50ª + t78 51ª + esta
 *       52ª — a fotografia viva, não número cravado)
 *   F — a ÂNCORA: ENTREGA_REF é SHA40 fixa (nasce 'HEAD', a C5·âncora troca
 *       ANTES do push — a fronteira é a ENTREGA, imutável)
 *
 * Roda em Node puro contra a árvore corrente. Exit 0 = tudo verde.
 * (A lição t48/t70: o process.exit vem DEPOIS do finally — o tmp da prova
 * nunca fica na árvore de quem rodar depois.)
 */

import { readFileSync, readdirSync, rmSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const require = createRequire(import.meta.url);
const read = (p) => readFileSync(join(ROOT, p), 'utf-8');

// [t72→t78-fold] refs fixas dos DOIS lados (lição 8 — a fronteira é a ENTREGA,
// imutável). BASE original bc2c842 (corte v1.7.0); RE-ANCORADA pra e5dbf0e (o
// corte v1.7.2 onde a spec t78 despachou a ABSORÇÃO da t72 — a entrega agora
// é a t78 e a t72 viaja DENTRO dela como defesa-em-profundidade, apêndice A1.1).
// ENTREGA nasce 'HEAD' e a âncora troca pelo SHA40 ANTES do push.
const BASE_REF = 'e5dbf0e';
const ENTREGA_REF = '8c1a544ce5ad7981f33b4826a3e45aaf95f2997b';

let pass = 0;
let fail = 0;
const failures = [];
function ok(cond, label) {
  if (cond) { pass++; }
  else { fail++; failures.push(label); console.error(`  ✗ ${label}`); }
}
function hr(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 66 - t.length))}`); }

const TMP = join(ROOT, '.t72verify');
let exitCode = 0;
try {
  /* ---------------- A — a LIB pura compila sozinha e a cascata vive ------- */
  let EYES = null;
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
  execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
    '--moduleResolution', 'node', '--strict', '--skipLibCheck',
    '--outDir', TMP, 'src/lib/agent/eyes/frameCapture.ts'], { cwd: ROOT, stdio: 'pipe', timeout: 120000 });
  EYES = require(join(TMP, 'frameCapture.js'));
  hr('A — lib pura (frameCapture t72): a cascata de 4 canais');
  ok(!!EYES, 'A1 frameCapture compila com tsc --strict e require() funciona em Node (zero imports — a régua t64)');
  ok(typeof EYES.resolveCaptureSource === 'function', 'A2 resolveCaptureSource exportada');
  ok(typeof EYES.resolveCaptureTarget === 'function', 'A3 resolveCaptureTarget segue viva (a t72 estende, não substitui)');

  // A4 — O CENÁRIO DO CAMPO (a repro da A2): restart → re-import pelo seletor
  // → blob SEM localPath → a t64 recusava "não tem caminho em disco".
  // A âncora do save (mediaLocalPath) aponta pro arquivo VIVO em disco.
  const clipCampo = {
    id: 'clip_1', name: 'gameplay.mp4', trackIndex: 0, startSec: 0, durationSec: 60,
    mediaUrl: 'blob:fresh-444', mediaName: 'gameplay.mp4', mediaLocalPath: '/home/dono/Videos/gameplay.mp4',
  };
  const libCampo = [{ name: 'gameplay.mp4', objectUrl: 'blob:fresh-444', kind: 'video' }];
  const tCampo = EYES.resolveCaptureTarget([clipCampo], { clip_id: 'clip_1', at_sec: 12 });
  ok(tCampo.ok === true, 'A4 o alvo resolve (mídia re-aberta na timeline)');
  ok(tCampo.ok === true && tCampo.target.mediaLocalPath === '/home/dono/Videos/gameplay.mp4',
    'A5 a ÂNCORA de caminho viaja com o alvo (gravada no save t62:214, preservada pelo remap t62:346)');
  ok(tCampo.ok === true && tCampo.target.mediaName === 'gameplay.mp4', 'A6 a âncora de NOME viaja (o canal 3)');
  const sCampo = tCampo.ok ? EYES.resolveCaptureSource(tCampo.target, libCampo) : { ok: false, error: 'x' };
  ok(sCampo.ok === true, 'A7 ★ A CASCATA ABRE OS OLHOS — o exato cenário que CEGAVA a t64 no campo (blob sem localPath)');
  ok(sCampo.ok === true && sCampo.source.channel === 'clip-path', 'A8 canal clip-path (a âncora do save — o canal 2 do remap t62)');
  ok(sCampo.ok === true && sCampo.source.localPath === '/home/dono/Videos/gameplay.mp4', 'A9 o caminho em disco da âncora (é ele que o main decoda)');
  ok(sCampo.ok === true && sCampo.source.healed === true, 'A10 healed=true (a biblioteca NÃO sabia — o healing patchMedia bebe AQUI)');
  ok(sCampo.ok === true && sCampo.source.libraryItem && sCampo.source.libraryItem.objectUrl === 'blob:fresh-444',
    'A11 o item casado é o blob re-aberto (a chave do healing)');

  // A12 — idempotência (função pura de (target, library))
  const sCampo2 = tCampo.ok ? EYES.resolveCaptureSource(tCampo.target, libCampo) : { ok: false, error: 'x' };
  ok(sCampo2.ok === true && sCampo2.source.localPath === (sCampo.ok ? sCampo.source.localPath : '') &&
    sCampo2.source.channel === (sCampo.ok ? sCampo.source.channel : ''),
    'A12 idempotente: a 2ª chamada devolve o MESMO fonte (pura — sem estado)');

  // A13 — canal 1 blob: com path (mesma sessão — byte a byte o comportamento t64)
  const libSessao = [{ name: 'gameplay.mp4', objectUrl: 'blob:alive-1', kind: 'video', localPath: '/p/gameplay.mp4' }];
  const tSessao = EYES.resolveCaptureTarget([{ ...clipCampo, mediaUrl: 'blob:alive-1' }], { clip_id: 'clip_1', at_sec: 5 });
  const sSessao = tSessao.ok ? EYES.resolveCaptureSource(tSessao.target, libSessao) : { ok: false, error: 'x' };
  ok(sSessao.ok === true && sSessao.source.channel === 'blob' && sSessao.source.healed === false,
    'A13 canal blob puro: mesmo caminho de hoje, SEM healing (a t64 preservada)');
  // A14 — blob sem path E sem âncora → cai pros canais de nome (não recusa prematuro)
  const clipSemAncora = { id: 'clip_2', name: 'abertura.mp4', trackIndex: 0, startSec: 0, durationSec: 19, mediaUrl: 'blob:x-9', mediaName: 'abertura.mp4' };
  const libGemeos = [
    { name: 'abertura.mp4', objectUrl: 'blob:x-9', kind: 'video' },
    { name: 'abertura.mp4', objectUrl: 'blob:y-8', kind: 'video', localPath: '/pasta/abertura.mp4' },
  ];
  const tGemeo = EYES.resolveCaptureTarget([clipSemAncora], { clip_id: 'clip_2', at_sec: 3 });
  const sGemeo = tGemeo.ok ? EYES.resolveCaptureSource(tGemeo.target, libGemeos) : { ok: false, error: 'x' };
  ok(sGemeo.ok === true && sGemeo.source.channel === 'mediaName' && sGemeo.source.localPath === '/pasta/abertura.mp4',
    'A14 canal mediaName (o irmão homônimo COM path — a semântica do resolveMediaByName)');
  ok(sGemeo.ok === true && sGemeo.source.healed === true, 'A15 healed pro blob do clipe (o item casado ganha o caminho do irmão)');

  // A16 — canal 4 name (o fallback do t62)
  const clipFallback = { id: 'clip_3', name: 'logo.png', trackIndex: 1, startSec: 0, durationSec: 4, mediaUrl: 'blob:z-7' };
  const libFallback = [{ name: 'logo.png', objectUrl: 'blob:outra', kind: 'image', localPath: '/img/logo.png' }];
  const tFallback = EYES.resolveCaptureTarget([clipFallback], { clip_id: 'clip_3', at_sec: 1 });
  const sFallback = tFallback.ok ? EYES.resolveCaptureSource(tFallback.target, libFallback) : { ok: false, error: 'x' };
  ok(sFallback.ok === true && sFallback.source.channel === 'name' && sFallback.source.localPath === '/img/logo.png',
    'A16 canal name (o fallback do t62 — clipe de biblioteca carrega o file.name)');

  // A17 — ambiguidade DECLARADA (2+ com path no mesmo nome — não cai pro canal 4 em silêncio)
  const libAmb = [
    { name: 'dup.mp4', objectUrl: 'blob:a', kind: 'video', localPath: '/1/dup.mp4' },
    { name: 'dup.mp4', objectUrl: 'blob:b', kind: 'video', localPath: '/2/dup.mp4' },
  ];
  const clipAmb = { id: 'clip_5', name: 'dup.mp4', trackIndex: 0, startSec: 0, durationSec: 5, mediaUrl: 'blob:c-0', mediaName: 'dup.mp4' };
  const tAmb = EYES.resolveCaptureTarget([clipAmb], { clip_id: 'clip_5', at_sec: 2 });
  const sAmb = tAmb.ok ? EYES.resolveCaptureSource(tAmb.target, libAmb) : { ok: false, error: 'x' };
  ok(sAmb.ok === false && /homônimos/.test(sAmb.error || '') && /nome único/.test(sAmb.error || ''),
    'A17 ambiguidade DECLARADA com os homônimos (o canal mais forte não é desempatado em silêncio — a semântica do resolveMediaByName)');

  // A18 — nenhum canal tem disco → a recusa que ENSINA
  const clipPicker = { id: 'clip_6', name: 'picker.mp4', trackIndex: 0, startSec: 0, durationSec: 5, mediaUrl: 'blob:p-1' };
  const libPicker = [{ name: 'picker.mp4', objectUrl: 'blob:p-1', kind: 'video' }];
  const tPicker = EYES.resolveCaptureTarget([clipPicker], { clip_id: 'clip_6', at_sec: 2 });
  const sPicker = tPicker.ok ? EYES.resolveCaptureSource(tPicker.target, libPicker) : { ok: false, error: 'x' };
  ok(sPicker.ok === false && /nenhum canal/.test(sPicker.error || ''), 'A18 recusa nomeia os CANAIS tentados (blob · âncora · biblioteca por nome)');
  ok(sPicker.ok === false && /media_import_local_folder/.test(sPicker.error || '') && /disco é o que sobrevive ao restart/.test(sPicker.error || ''),
    'A19 a recusa ENSINA o gesto de voltar pro disco (família t39 — o caminho de volta vem no texto)');

  // A20 — o ÓRFÃO endereçado direto ensina o re-import (não a genérica)
  const orfao = { id: 'clip_7', name: 'morto.mp4', trackIndex: 0, startSec: 0, durationSec: 5, mediaMissing: true };
  const tOrf = EYES.resolveCaptureTarget([orfao], { clip_id: 'clip_7', at_sec: 2 });
  ok(tOrf.ok === false && /órfão honesto/.test(tOrf.error || '') && /remap t62 re-ata/.test(tOrf.error || ''),
    "A20 o órfão direto RECUSA ensinando ('reimporte que o remap t62 re-ata sozinho e os olhos voltam') — o check ANTES do gate isVideo (o órfão não tem mediaUrl)");

  // A21 — o outcome conta a HISTÓRIA
  if (tCampo.ok && sCampo.ok) {
    const out = EYES.captureOutcome(tCampo.target,
      { name: sCampo.source.name, localPath: sCampo.source.localPath, channel: sCampo.source.channel, healed: sCampo.source.healed },
      { mime: 'image/jpeg', width: 640, height: 360, sizeBytes: 42000, jpegBase64: 'QUJD', cached: false });
    ok(/ÂNCORA do save/.test(out.summary) && /seguiu em disco após o restart/.test(out.summary),
      "A21 summary conta a história ('fonte re-atacado pela ÂNCORA do save') — a IA lê por ONDE os olhos abriram");
    ok(out.data.source.channel === 'clip-path' && out.data.source.healed === true,
      'A22 data.source com channel/healed (os metadados do re-ataque)');
    ok(out.data.source.media_name === 'gameplay.mp4', 'A23 data.source com media_name (a âncora visível pro próximo turno)');
  }
  // A24 — o outcome SEM canal segue byte a byte (compatível — quem não passa channel não vê nota)
  if (tSessao.ok) {
    const outSemCanal = EYES.captureOutcome(tSessao.target, { name: 'gameplay.mp4', localPath: '/p/gameplay.mp4' },
      { mime: 'image/jpeg', width: 640, height: 360, sizeBytes: 42000, jpegBase64: 'QUJD', cached: true });
    ok(!/ÂNCORA/.test(outSemCanal.summary) && outSemCanal.data.source.channel === undefined,
      'A24 sem channel: outcome compatível byte a byte (campos OPCIONAIS — a t64 anterior inteira segue válida)');
  }

  /* ---------------- B — ESPELHO da ordem t62 e da semântica de nome ------- */
  hr('B — ESPELHO: a ordem da cascata é a do remap t62 VIVA no código');
  {
    const store = read('src/lib/editor/harnessTimelineStore.ts');
    const eyes = read('src/lib/agent/eyes/frameCapture.ts');
    // a ordem do remap t62 no código: byUrl → byPath (mediaLocalPath) → byName (mediaName) → byName (name)
    const iRemapUrl = store.indexOf('if (c.mediaUrl && byUrl.has(c.mediaUrl))');
    const iRemapPath = store.indexOf("(c.mediaLocalPath ? byPath.get(c.mediaLocalPath) : undefined)");
    const iRemapName = store.indexOf("(c.mediaName ? byName.get(c.mediaName) : undefined)");
    const iRemapClipName = store.indexOf('byName.get(c.name)');
    ok(iRemapUrl >= 0 && iRemapPath > iRemapUrl && iRemapName > iRemapPath && iRemapClipName > iRemapName,
      'B1 a ordem VIVA do t62 no harnessTimelineStore: blob(url) > localPath > mediaName > name (lida do arquivo, não cravada)');
    // a ordem da cascata no frameCapture: blob → clip-path → mediaName → name
    const iCanalBlob = eyes.indexOf("library.find((it) => it.objectUrl === target.mediaUrl)");
    const iCanalPath = eyes.indexOf('if (target.mediaLocalPath)');
    const iCanalMediaName = eyes.indexOf("{ key: target.mediaName, channel: 'mediaName' }");
    const iCanalName = eyes.indexOf("{ key: target.clipName, channel: 'name' }");
    ok(iCanalBlob >= 0 && iCanalPath > iCanalBlob && iCanalMediaName > iCanalPath && iCanalName > iCanalMediaName,
      'B2 a cascata da t72 declara a MESMA ordem: blob > clip-path(mediaLocalPath) > mediaName > name');
    // a semântica de nome espelha o resolveMediaByName (exact/candidatos/ambiguidade)
    const guard = read('src/lib/agent/autonomiaGuard.ts');
    ok(/homônimos|homônimos/.test(guard) || /aparece \$\{.*length\}×/.test(guard),
      'B3 o resolveMediaByName t65/t67 declara a ambiguidade (o molde da semântica por nome)');
    ok(/homônimos/.test(eyes) && /nome único/.test(eyes),
      'B4 a cascata espelha a semântica: homônimos declarados + a saída ensinada (o molde CITADO, reimplementado na lib zero-import)');
    // o comentário do molde cita a fonte
    ok(/resolveMediaByName t65\/t67/.test(eyes), 'B5 o código CITA o molde (resolveMediaByName t65/t67) — a árvore ensina de onde veio');
    ok(/blob: > localPath > mediaName > name/.test(eyes) || /blob: > localPath > mediaName > name/.test(read('docs/spec-t72-olhos-restore.md')),
      'B6 o decreto (a ordem do líder) está declarado na spec/código');
  }

  /* ---------------- C — wiring vivo no executor + healing ----------------- */
  hr('C — wiring vivo: o executor bebe a cascata + o healing da sessão');
  {
    const ex = read('src/lib/agent/toolExecutor.ts');
    ok(/resolveCaptureSource/.test(ex), 'C1 captureFrameTool bebe resolveCaptureSource (a cascata da lib)');
    ok(!/library\.find\(\(it\) => it\.objectUrl === target\.mediaUrl\)/.test(ex),
      'C2 ★ o find de canal ÚNICO morreu (toolExecutor:4777 da base — a ferida do decreto)');
    ok(!/não tem caminho em disco \(localPath\) — só mídia local\/arquivo é capturável/.test(ex),
      'C3 ★ a recusa velha morreu (a que CEGAVA a t64 pós-restart — toolExecutor:4787 da base)');
    ok(/patchMedia\?: \(\s*objectUrl:\s*string,\s*patch:\s*Partial<LauncherMediaItem>\s*\)\s*=>\s*void/.test(ex) ||
      /patchMedia\?: \(objectUrl: string, patch: Partial<LauncherMediaItem>\) => void/.test(ex),
      'C4 ToolExecutionContext DECLARA patchMedia opcional (molde addMedia — o irmão de biblioteca)');
    ok(/ctx\.patchMedia\?\.\(/.test(ex), 'C5 o healing é chamado com o encadeamento opcional (sem o membro: degradação honesta)');
    ok(/healed/.test(ex), 'C6 o healing dispara só quando healed (a âncora sabia o que a biblioteca não sabia)');
    ok(/channel/.test(ex), 'C7 o outcome leva o canal (a história do re-ataque viaja pro summary/data)');
    const ws = read('src/components/harness/AgentHarnessWorkspace.tsx');
    ok(/const patchMedia = useCallback/.test(ws) && /patchMedia,/.test(ws), 'C8 o harness LIGA o patchMedia (useCallback + membro do toolContext — o membro nasce vivo, não prometido; a MESMA porta serve a cópia durável t78)');
    ok(/mediaItemsRef\.current\s*=\s*mediaItemsRef\.current\.map/.test(ws) && /setMediaItems\(\(prev\)\s*=>\s*prev\.map/.test(ws),
      'C9 o patch segue o MOLDE t67/d6a: ref SÍNCRONO + estado (quem lê no MESMO turno vê o item curado)');
    const reg = read('src/lib/agent/toolsRegistry.ts');
    ok(/timeline_capture_frame/.test(reg) && /âncora|ancora/i.test(reg),
      'C10 o hint do registry honesto (a mídia re-aberta também tem olhos — a âncora do save)');
  }

  /* ---------------- D — FRONTEIRA por refs fixas ------------------------- */
  hr('D — FRONTEIRA por refs fixas (o território da t78 + o solo da t72 intacto)');
  {
    const changed = execFileSync('git', ['diff', '--name-only', `${BASE_REF}..${ENTREGA_REF}`], { cwd: ROOT })
      .toString().split('\n').map((s) => s.trim()).filter(Boolean);
    // [t78-fold] o território agora é o da ENTREGA t78 (a t72 viaja dentro):
    // os 4 arquivos do fold t72 + o solo t78 (spec, lib, store, IPC, harness)
    const esperados = new Set([
      '.gitignore', // allowlist dos 2 verifies + tmps (a régua da casa)
      'docs/spec-t72-olhos-restore.md',
      'docs/spec-t78-midia-duravel-autosave.md', // o apêndice A1 registra o fold COM CAUSA
      'src/lib/agent/eyes/frameCapture.ts', // a cascata (fold t72)
      'src/lib/agent/toolExecutor.ts', // o wiring da cascata (fold t72)
      'src/lib/agent/toolsRegistry.ts', // o hint da 58ª (fold t72)
      'src/lib/agent/mediaDurability.ts', // a lib do índice (t78)
      'src/lib/agent/mediaFile.ts', // durableId/originalPath declarados (t78)
      'src/lib/editor/harnessTimelineStore.ts', // v3: clips + tracks + media (t78)
      'src/lib/editor/desktop.ts', // DesktopApi: ensureMedia/readMediaFile (t78)
      'src/components/harness/AgentHarnessWorkspace.tsx', // restore/ensure/badge/patchMedia
      'desktop/main.js', // project:ensure-media + project:read-media (porta NOVA)
      'desktop/preload.js', // as 2 pontas expostas
      'scripts/verify-t72-olhos-restore.mjs', // esta prova (re-ancorada)
      'scripts/verify-t78-midia-duravel.mjs', // a prova da t78
      // a CASCATA F7b da entrega (C7): as 4 irmãs que as agulhas da t78/t72
      // moveram, re-ancoradas COM CAUSA ([t78/F7b] no próprio texto delas)
      'scripts/verify-t62-persistencia-timeline.mjs', // v3 + loadHarnessTimelineMedia + o save com isDurablePath
      'scripts/verify-t67-tracks-certos.mjs', // version 3 (media por cima das tracks)
      'scripts/verify-t64-olhos-agente.mjs', // preload 46 + a recusa que mudou de casa (executor→lib)
      'scripts/verify-t60-pasta-agente.mjs', // preload 46 (a fronteira da pasta segue intacta)
      'README.md',
    ]);
    const fora = changed.filter((f) => !esperados.has(f));
    ok(fora.length === 0, `D1 fronteira: só o território declarado da entrega t78 (fora da lista: ${fora.join(', ') || 'nenhum'})`);
    for (const f of esperados) ok(changed.includes(f), `D1 presente: ${f}`);

    // D2 — [t78-fold re-ancorada] o main SÓ GANHA a porta t78: diff SEM
    // remoções (o decode gêmeo do capture — cache/rate-limit/escada — segue
    // byte a byte; a guarda nova é do read-media, não do capture-frame)
    const mainDiff = execFileSync('git', ['diff', `${BASE_REF}..${ENTREGA_REF}`, '--', 'desktop/main.js'], { cwd: ROOT }).toString();
    const mainRemoved = mainDiff.split('\n').filter((l) => l.startsWith('-') && !l.startsWith('---')).length;
    const captureHandlerMoved = mainDiff.split('\n').some((l) => l.startsWith('+') && /ipcMain\.handle\("timeline:capture-frame"/.test(l));
    ok(mainRemoved === 0 && !captureHandlerMoved,
      'D2 ★ desktop/main.js SÓ GANHA linhas e o handler do capture NÃO é re-registrado (decode/cache/rate-limit — o dono da fronteira segue byte a byte; as citações em comentário da porta t78 são proveniência, não toque)');
    // D3 — [t78-fold re-ancorada] o REMAP t62 INTOCADO por dentro: a store
    // cresceu pro v3 do t78 (save/load com o índice), mas a FUNÇÃO que a
    // cascata espelha (a ordem byUrl > byPath > byName > name) é a mesma
    const showBase = (p) => execFileSync('git', ['show', `${BASE_REF}:${p}`], { cwd: ROOT }).toString();
    const sliceRemap = (src) => {
      const a = src.indexOf('export function remapHarnessClips(');
      const b = src.indexOf('export function flattenMediaLibraryToClips(');
      return a >= 0 && b > a ? src.slice(a, b) : null;
    };
    const remapNow = sliceRemap(read('src/lib/editor/harnessTimelineStore.ts'));
    const remapBase = sliceRemap(showBase('src/lib/editor/harnessTimelineStore.ts'));
    ok(remapNow !== null && remapBase !== null && remapNow === remapBase,
      'D3 ★ o REMAP t62 INTOCADO por dentro (a ordem que a cascata espelha segue byte a byte — o save/load cresceram pro v3, a função não)');
    // D4 — zero dependência nova
    const pkgDiff = execFileSync('git', ['diff', `${BASE_REF}..${ENTREGA_REF}`, '--', 'package.json'], { cwd: ROOT }).toString();
    ok(pkgDiff.trim() === '', 'D4 package.json byte-idêntico (zero dependência nova — a cascata e o índice são código puro)');
    // D5 — [t78-fold re-ancorada] o preload SÓ GANHA as 2 pontas do t78 (a
    // t72 continua sem superfície IPC PRÓPRIA — o webUtils segue no APÊNDICE)
    const preDiff = execFileSync('git', ['diff', `${BASE_REF}..${ENTREGA_REF}`, '--', 'desktop/preload.js'], { cwd: ROOT }).toString();
    const preRemoved = preDiff.split('\n').filter((l) => l.startsWith('-') && !l.startsWith('---')).length;
    ok(preRemoved === 0, 'D5 desktop/preload.js SÓ GANHA ensureMedia/readMediaFile (zero IPC da t72 — o webUtils ficou no APÊNDICE com causa)');
  }

  /* ---------------- E — contadores vivos --------------------------------- */
  hr('E — contadores vivos: registry 63 · MUTATING 21 · suíte 52');
  {
    const reg = read('src/lib/agent/toolsRegistry.ts');
    const names = reg.match(/^    name: '/gm) || [];
    ok(names.length === 69, `E1 registry com EXATAMENTE 69 defs ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; 63 + [v1.7.7/campo] +3 do campo — a t72 em si segue zero tool nova; a 58ª timeline_capture_frame ganhou a cascata); achou ${names.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
    // MUTATING vive no planMode (Set) — contado no lugar certo (molde t70/t71)
    const planSrc = read('src/lib/agent/planMode.ts');
    const setStart = planSrc.indexOf('export const MUTATING_TOOLS');
    const mset = planSrc.slice(setStart, planSrc.indexOf(']);', setStart));
    const mutatingCount = (mset.match(/'[a-z_0-9]+'/g) || []).length;
    ok(mutatingCount === 22, `E2 MUTATING_TOOLS 22 (21 + [v1.7.7/campo] timeline_remove_clip; a capture é read-only e segue fora); contado ${mutatingCount}`);
    ok(!mset.includes('timeline_capture_frame'), 'E2b timeline_capture_frame FORA do set (a régua t64 — os olhos nunca pedem gate)');
    const verifies = readdirSync(join(ROOT, 'scripts')).filter((f) => f.startsWith('verify-') && f.endsWith('.mjs'));
    ok(verifies.length === 70, `E3 ★ a SUÍTE conta 70 verifies (53 + [v1.7.7/campo] verify-v177-campo + [t80] verify-t80-snapshot-estrutural + [t81] verify-t81-frame-coalescer + [t82/P0] verify-t82-gate-nao-se-auto-aprova + [t83/P0] verify-t83-orcamento-whisper + [t84/P0] verify-t84-mapa-do-corte + [t85/P0] verify-t85-analise-audio + [t86/P0] verify-t86-verdade-do-export + [t87/P0] verify-t87-get-clips-diz-o-que-nao-devolveu + [t88] verify-t88-plano-nao-envenena — o plano órfão que envenenava a sessão seguinte (expiração/critério medido/desvio como caminho normal) + os atritos menores do mesmo feedback + [t89/P0] verify-t89-normalize-escopo — o normalize que media a timeline inteira em 5 min sem dizer o preço (escopo clip_id/track_index + custo medido PCM × relógio) + [t90/P0] verify-t90-pacing-honesto — o pacing que ignorava o alvo e aplicava 1,5× fixo (retime com teto + cuts_created 0 + source offset) + [t91/P0] verify-t91-espelho-composite — o espelho que morria com "toDataURL não devolveu imagem" porque o width ausente virava NaN e o canvas nascia 0×0 + [t92/P0] verify-t92-preserve-pitch — o preserve_pitch que o schema prometia e o motor não cumpria (o tom muda: playbackRate sem time-stretch) + [t93] verify-t93-paineis-boot — o boot que subia um degrau por morte (agora vai direto ao L3 medido), o log de 1,3 GB sem teto, os 1.649 snapshots no localStorage e o painel que não se fechava sozinho + [t94] verify-t94-fontes-cache — o boot não espera a internet (as 4 fontes de legenda/thumbnail moram no app) e o cache do servidor local é de verdade (o renderer parou de re-baixar ~30 chunks por abertura); a fotografia viva, não número cravado + [t95] verify-t95-whisper-local — o Whisper nao espera o CDN: o motor das legendas mora em public/whisper e o worker o importa por caminho relativo; o pipeline virou carga sob demanda (o nome exportado e uma CLASSE); achou ${verifies.length} + [t96] verify-t96-feedback-casa — o feedback do app nao despeja mais em repo publico alheio: a rota galaxycut.vercel.app/api/feedback era de OUTRO projeto (issue PUBLICA com o token do dono) e agora o envio abre a issue escrita no galaxycut-ai privado`);;
    ok(verifies.includes('verify-t72-olhos-restore.mjs') && verifies.includes('verify-t78-midia-duravel.mjs'), 'E4 as DUAS provas da entrega estão na suíte (a t78 e o fold t72 — a fotografia viva)');
  }

  /* ---------------- F — a ÂNCORA (lição 8) ------------------------------- */
  hr('F — a ÂNCORA: ENTREGA_REF fixa ANTES do push (lição 8)');
  {
    ok(/^HEAD$|^[0-9a-f]{40}$/.test(ENTREGA_REF), 'F1 ENTREGA_REF é HEAD (nascimento) ou SHA40 (pós-âncora) — nunca vazio');
    ok(ENTREGA_REF !== 'HEAD'
      ? (/^[0-9a-f]{40}$/.test(ENTREGA_REF) && ENTREGA_REF !== BASE_REF)
      : true,
      'F2 ★ quando ancorada: SHA40 ≠ BASE (a fronteira é a ENTREGA, imutável — a C5·âncora troca ANTES do push)');
  }
} finally {
  // (a lição t48/t70: o tmp compilado SAI da árvore SEMPRE — o exit vem depois)
  rmSync(TMP, { recursive: true, force: true });
}

console.log(`\nT72 RESULTADO — ${pass} verificações, ${fail} falhas.`);
if (fail > 0) {
  console.error('T72 FALHOU — os olhos no restore não estão provados:');
  for (const f of failures) console.error(`  ✗ ${f}`);
  exitCode = 1;
} else {
  console.log('T72 OK — os olhos voltam no restore: a cascata de 4 canais provada, a âncora do save abre os olhos, a sessão inteira cura.');
}
process.exit(exitCode);
