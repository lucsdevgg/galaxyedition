#!/usr/bin/env node
/**
 * GalaxyCut AI — [t62] PERSISTÊNCIA DA TIMELINE DO HARNESS: prova re-executável.
 *
 * A designação (líder, rodada 15 — mvod8fv2xb7e7, escopo C1-C4): o dogfood
 * do dono pegou PERDA REAL de dados (43 clipes/5 tracks evaporaram no
 * religamento; o mount ACHATAVA a biblioteca na track 0 e NADA consultava
 * os clips salvos). C1 persistir · C2 restaurar (flatten = fallback
 * EXCLUSIVO de projeto novo) · C3 re-atar por name/localPath com órfão
 * honesto VISÍVEL · C4 esta prova.
 *
 *     node scripts/verify-t62-persistencia-timeline.mjs
 *
 * CENÁRIOS:
 *   A — COMPILA: tsc local compila harnessTimelineStore (lib PURA, zero
 *        imports — molde t59 findCompiled) + a cadeia mínima do builder
 *        (molde t23) para o bloco F.
 *   B — STORE C1: save→load round-trip (storage fake injetado no global —
 *        a lib guarda por typeof, régua worklogManager), campo VERSIONADO
 *        (versão desconhecida → null), corrompido → null honesto (JSON
 *        ruim/clip fora da forma/lista pela metade — NADA restaurado vazio),
 *        clear, relógio INJETÁVEL (nowMs), enrich da âncora de re-atação
 *        (mediaName/mediaLocalPath gravados no save), round-trip de campos
 *        vivos não-declarados, sem storage → false/null SEM erro oculto.
 *   C — FLATTEN: a lógica migrada do useState — forma byte a byte
 *        (clip_1/clip_2…, trackIndex 0, cursor sequencial, duração REAL com
 *        fallback honesto 30, cores v1/v1b, mediaUrl do objectUrl).
 *   D — REMAP C3: mesma-sessão viva intocada; re-ata por mediaLocalPath
 *        (canal MAIS forte — desktop t60) com clip.name divergente; por
 *        mediaName; por name do clipe; sem match → ÓRFÃO HONESTO
 *        (mediaMissing true + mediaUrl AUSENTE + estrutura preservada);
 *        legenda/código intocados; órfão re-Atado quando o arquivo volta
 *        (reattach vivo); idempotência (2ª corrida não conta 2x).
 *   E — RESOLVE C2: clips salvos QUANDO existirem (lista completa, zero
 *        merge) + remap na saída; zero salvos → flatten; SEM projectId →
 *        flatten (sem identidade não há âncora); store corrompido →
 *        flatten (fallback honesto de projeto novo).
 *   F — CONTEXTO: buildProjectContext REAL com órfão — contagem no
 *        CABEÇALHO + [mídia ausente: arquivo] na linha (a IA LÊ e
 *        re-importa); sem órfãos → header EXATO de sempre (não-regressão
 *        do formato vivo do t23).
 *   G — WIRING: initializer restaura (flatten inline MORREU no harness —
 *        migrou pra lib), efeito de persistência debounced 800 +
 *        pagehide/beforeunload flush, efeito reativo de re-atar, os DOIS
 *        caminhos do projectId (launcher novo + page.tsx recente), badge
 *        SEM tooltip nativo (régua F5 do verify-onda2 segue), i18n t62.*
 *        nos 3 idiomas, TimelineClipLite com mediaMissing/mediaName.
 *   H — FRONTEIRA: diff entre REFS FIXAS da entrega (0deac0d..HEAD —
 *        lição rodada 019: fronteira só vale com os COMMITS FEITOS) nos
 *        10 arquivos decretados; package.json/lock INTOCADOS (zero
 *        dependência nova); TERRITÓRIO COMPARTILHADO intocado (registry,
 *        planMode/MUTATING, ponte inteira, main.js, preload.js — o t62 é
 *        zero tools/ponte/main); tmp da prova no .gitignore.
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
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
  const line = '='.repeat(68);
  console.log(`\n${line}\n${title}\n${line}`);
}

const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t62verify-'));
/** O tsc preserva a árvore relativa ao rootDir — acha o .js gerado (molde t59). */
function findCompiled(dir, name) {
  const hit = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of hit) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = findCompiled(p, name); if (r) return r; }
    else if (e.name === name) return p;
  }
  return null;
}

/* Storage fake INJETADO no global — a lib guarda por typeof (régua
 * worklogManager): em Node puro, sem window/localStorage, ela desativa
 * HONESTA; com o fake, o round-trip vive. */
function installFakeStorage() {
  const mem = new Map();
  globalThis.window = {};
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
    _mem: mem,
  };
  return mem;
}
function dropStorage() {
  delete globalThis.window;
  delete globalThis.localStorage;
}

try {
  /* ---------------- A: compila as libs ---------------- */
  hr('A — COMPILA: tsc local → tmp commonjs (store pura + cadeia mínima do builder)');
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const tscArgs = (out) => [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', out,
  ];
  execFileSync(
    tscLocal,
    [...tscArgs(path.join(tmp, 'hts')), path.join('src', 'lib', 'editor', 'harnessTimelineStore.ts')],
    { cwd: repoRoot, stdio: 'pipe' },
  );
  const HTS = require(findCompiled(path.join(tmp, 'hts'), 'harnessTimelineStore.js'));
  assert(
    !!HTS.saveHarnessTimeline && !!HTS.loadHarnessTimeline && !!HTS.clearHarnessTimeline &&
    !!HTS.flattenMediaLibraryToClips && !!HTS.resolveInitialHarnessClips && !!HTS.remapHarnessClips &&
    HTS.HARNESS_TIMELINE_STORE_VERSION === 3 && HTS.HARNESS_TIMELINE_PERSIST_DEBOUNCE_MS === 800 &&
    HTS.harnessTimelineKey('p1') === 'galaxycut_harness_timeline_p1',
    'A: harnessTimelineStore require() vivo — 8 funções (loadHarnessTimelineTracks nasceu [t67]; loadHarnessTimelineMedia nasceu [t78/F7b: o índice de mídia durável]) + constantes exportam (version 3 com media opcional [t78/F7b — v1/v2 seguem LIDOS intactos], debounce 800, chave por projectId)',
  );

  execFileSync(
    tscLocal,
    [...tscArgs(path.join(tmp, 'ctx')), path.join('src', 'lib', 'agent', 'projectContextBuilder.ts')],
    { cwd: repoRoot, stdio: 'pipe' },
  );
  const BPC = require(findCompiled(path.join(tmp, 'ctx'), 'projectContextBuilder.js'));
  assert(!!BPC.buildProjectContext, 'A: projectContextBuilder require() vivo (cadeia mínima, molde t23)');

  /* ---------------- B: STORE C1 ---------------- */
  hr('B — STORE C1: round-trip versionado + honestidade nos extremos');
  const mem = installFakeStorage();

  const clipTake = { id: 'c1', name: 'take.mp4', trackIndex: 0, startSec: 0, durationSec: 182.4, mediaUrl: 'blob:s1', animation: { type: 'pulse' } };
  assert(HTS.saveHarnessTimeline('p1', [clipTake], [{ name: 'take.mp4', objectUrl: 'blob:s1', localPath: '/banco/take.mp4' }], { nowMs: 1757000000000 }) === true, 'B: save devolve true com storage vivo');
  const back = HTS.loadHarnessTimeline('p1');
  assert(Array.isArray(back) && back.length === 1 && back[0].id === 'c1' && back[0].durationSec === 182.4, 'B: load devolve a lista COMPLETA (round-trip fiel)');
  assert(back[0].mediaName === 'take.mp4' && back[0].mediaLocalPath === '/banco/take.mp4', 'B: save ENRIQUECEU a âncora de re-atação (mediaName + mediaLocalPath derivados da biblioteca)');
  assert(back[0].animation && back[0].animation.type === 'pulse', 'B: campo vivo NÃO-declarado atravessa o round-trip (o JSON não apaga nada)');
  const rawRec = JSON.parse(mem.get('galaxycut_harness_timeline_p1'));
  assert(rawRec.version === 3 && rawRec.savedAt === 1757000000000, 'B: campo VERSIONADO gravado {version: 3, savedAt} — [t67] v2 somou tracks opcionais; [t78/F7b] v3 soma o campo media opcional (o índice de mídia durável — sem isDurablePath injetado o campo NÃO nasce: rawRec.media === undefined aqui); relógio INJETÁVEL (prova determinística)');
  assert(rawRec.media === undefined, 'B [t78/F7b]: sem predicado isDurablePath a store NÃO grava índice (a verdade do caller é "sem durabilidade agora" — o registro não polui)');

  // corrompidos → null honesto (nada restaurado vazio/pela metade)
  mem.set('galaxycut_harness_timeline_bad1', '{não é json');
  mem.set('galaxycut_harness_timeline_bad2', JSON.stringify({ version: 99, clips: [] }));
  mem.set('galaxycut_harness_timeline_bad3', JSON.stringify({ version: 1 }));
  mem.set('galaxycut_harness_timeline_bad4', JSON.stringify({ version: 1, clips: { not: 'array' } }));
  mem.set('galaxycut_harness_timeline_bad5', JSON.stringify({ version: 1, clips: [{ id: 'x', name: 'n', trackIndex: 0, startSec: 0, durationSec: 0 }] }));
  mem.set('galaxycut_harness_timeline_bad6', JSON.stringify({ version: 1, clips: [{ name: 'sem-id', trackIndex: 0, startSec: 0, durationSec: 5 }, { id: 'ok', name: 'n', trackIndex: 0, startSec: 0, durationSec: 5 }] }));
  assert(
    HTS.loadHarnessTimeline('bad1') === null && HTS.loadHarnessTimeline('bad2') === null &&
    HTS.loadHarnessTimeline('bad3') === null && HTS.loadHarnessTimeline('bad4') === null &&
    HTS.loadHarnessTimeline('bad5') === null && HTS.loadHarnessTimeline('bad6') === null,
    'B: corrompido/versão desconhecida/sem array/clip fora da forma/lista pela metade → TODOS null (zero merge silencioso — corrompido = nada restaurado)',
  );

  assert(HTS.clearHarnessTimeline('p1') === true && HTS.loadHarnessTimeline('p1') === null, 'B: clear apaga a âncora (porta de saída da gestão de sessão)');
  assert(HTS.loadHarnessTimeline('nunca-escrito') === null, 'B: chave ausente → null (projeto novo segue o flatten)');

  // sem storage → no-op honesto, sem erro oculto
  dropStorage();
  assert(HTS.saveHarnessTimeline('p9', [clipTake]) === false && HTS.loadHarnessTimeline('p9') === null, 'B: SEM window/localStorage → false/null honesto (a sessão segue viva em memória, nada de exceção)');
  installFakeStorage();

  /* ---------------- C: FLATTEN (a lógica migrada do useState) ---------------- */
  hr('C — FLATTEN: fallback EXCLUSIVO de projeto novo, forma byte a byte de sempre');
  const flat = HTS.flattenMediaLibraryToClips([
    { name: 'a.mp4', durationSec: 12.5, objectUrl: 'blob:a' },
    { name: 'b.mp4' },
    { name: 'pose.png', durationSec: 30, objectUrl: 'blob:c' },
  ]);
  assert(flat.length === 3, 'C: um clipe por mídia da biblioteca');
  assert(flat[0].id === 'clip_1' && flat[0].trackIndex === 0 && flat[0].startSec === 0 && flat[0].durationSec === 12.5 && flat[0].mediaUrl === 'blob:a' && flat[0].color === 'clip-v1', 'C: 1º clipe — id clip_1, track 0 FIXA, start 0, duração REAL, objectUrl, cor v1');
  assert(flat[1].startSec === 12.5 && flat[1].durationSec === 30 && flat[1].color === 'clip-v1b', 'C: cursor sequencial (12.5) + fallback honesto 30s quando o probe não leu + cor v1b alternada');
  assert(flat[2].startSec === 42.5, 'C: cursor acumulando (12.5 + 30 = 42.5)');
  assert(HTS.flattenMediaLibraryToClips([]).length === 0, 'C: biblioteca vazia → timeline vazia (flatten de sempre)');

  /* ---------------- D: REMAP C3 ---------------- */
  hr('D — REMAP C3: re-atar por name/localPath; órfão = honesto VISÍVEL, nunca teatro');
  const fresh = [
    { name: 'take.mp4', objectUrl: 'blob:novo1', localPath: '/banco/take.mp4', kind: 'video' },
    { name: 'pose-01.png', objectUrl: 'blob:novo2', kind: 'image' },
  ];
  const salvo = [
    { id: 'c1', name: 'take.mp4', trackIndex: 0, startSec: 0, durationSec: 182.4, mediaUrl: 'blob:morto1', mediaName: 'take.mp4' },
    { id: 'c2', name: '[Biblioteca] take.mp4', trackIndex: 1, startSec: 0, durationSec: 5, mediaUrl: 'blob:morto2', mediaLocalPath: '/banco/take.mp4' },
    { id: 'c3', name: 'pose-01.png', trackIndex: 0, startSec: 20, durationSec: 30, mediaUrl: 'blob:morto3' },
    { id: 'c4', name: 'sfx-boom.wav', trackIndex: 4, startSec: 1.5, durationSec: 2, mediaUrl: 'blob:morto4' },
    { id: 'c5', name: 'legenda-1', trackIndex: 2, startSec: 0, durationSec: 3, text: { content: 'oi' }, isCaption: true },
    { id: 'c6', name: 'vivo.mp4', trackIndex: 0, startSec: 5, durationSec: 4, mediaUrl: 'blob:novo1' },
  ];
  const r1 = HTS.remapHarnessClips(salvo, fresh);
  assert(r1.remapped === 3 && r1.orphans === 1, `D: contagens honestas — 3 re-Atados + 1 órfão (achou ${r1.remapped}/${r1.orphans})`);
  assert(r1.clips[0].mediaUrl === 'blob:novo1' && r1.clips[0].mediaMissing !== true, 'D: c1 re-Atado por mediaName (o nome do ARQUIVO gravado no save)');
  assert(r1.clips[1].mediaUrl === 'blob:novo1', 'D: c2 re-Atado por mediaLocalPath — o canal MAIS FORTE acerta mesmo com clip.name renomeado/etiquetado');
  assert(r1.clips[2].mediaUrl === 'blob:novo2' && r1.clips[2].mediaKind === 'image', 'D: c3 re-Atado pelo name do CLIPE + mediaKind da mídia fresca');
  const orph = r1.clips[3];
  assert(orph.mediaMissing === true && orph.mediaUrl === undefined && orph.startSec === 1.5 && orph.trackIndex === 4 && orph.name === 'sfx-boom.wav', 'D: c4 ÓRFÃO HONESTO — mediaMissing true, SEM mediaUrl (preview não desenha o que não existe), ESTRUTURA preservada (tempos/track/nome)');
  assert(r1.clips[4].text && r1.clips[4].text.content === 'oi' && r1.clips[4].mediaMissing !== true && r1.clips[4].mediaUrl === undefined, 'D: c5 legenda intocada — clipe estrutural não é órfão nem teatro');
  assert(r1.clips[5].mediaUrl === 'blob:novo1' && !('mediaName' in r1.clips[5]) || r1.clips[5].mediaName === undefined, 'D: c6 mesma-sessão (blob: ainda vivo na biblioteca) — intocado');
  const r2 = HTS.remapHarnessClips(r1.clips, fresh);
  assert(r2.remapped === 0 && r2.orphans === 0, 'D: idempotência — a 2ª corrida não conta 2x (remap reativo sem loop)');

  // o órfão RE-ATA quando o arquivo volta pra biblioteca (efeito vivo do harness)
  const r3 = HTS.remapHarnessClips(
    [{ id: 'o1', name: 'sfx-boom.wav', trackIndex: 4, startSec: 1.5, durationSec: 2, mediaMissing: true, mediaName: 'sfx-boom.wav' }],
    [{ name: 'sfx-boom.wav', objectUrl: 'blob:volta', kind: 'audio' }],
  );
  assert(r3.remapped === 1 && r3.clips[0].mediaUrl === 'blob:volta' && r3.clips[0].mediaMissing === false, 'D: órfão SEM mediaUrl re-ata pelos canais name/localPath quando o arquivo volta (o early-return não engole o órfão)');

  /* ---------------- E: RESOLVE C2 (restore vs flatten) ---------------- */
  hr('E — RESOLVE C2: clips salvos QUANDO existirem; flatten = fallback EXCLUSIVO');
  const memE = globalThis.localStorage?._mem; // o storage corrente (drop/reinstall no bloco B troca o Map)
  assert(memE instanceof Map, 'E: pré-vo — storage fake corrente acessível (_mem)');
  memE.set('galaxycut_harness_timeline_proj_x', JSON.stringify({ version: 1, savedAt: 1, clips: salvo }));
  const ini1 = HTS.resolveInitialHarnessClips({ projectId: 'proj_x', mediaFiles: fresh });
  assert(ini1.restored === true && ini1.savedCount === 6 && ini1.clips.length === 6 && ini1.remapped === 3 && ini1.orphans === 1, 'E: COM clips salvos → restored true + lista completa + diagnóstico do remap (6 clipes, 3 re-Atados, 1 órfão)');
  assert(ini1.clips[3].mediaMissing === true && ini1.clips[3].mediaUrl === undefined, 'E: a lista restaurada já vem RE-ATADA à biblioteca fresca (remap C3 na saída)');
  const ini2 = HTS.resolveInitialHarnessClips({ projectId: 'proj_vazio', mediaFiles: fresh });
  assert(ini2.restored === false && ini2.savedCount === 0 && ini2.clips.length === 2 && ini2.clips[0].id === 'clip_1', 'E: SEM clips salvos → flatten da biblioteca (projeto novo — o fallback EXCLUSIVO do decreto)');
  const ini3 = HTS.resolveInitialHarnessClips({ mediaFiles: fresh });
  assert(ini3.restored === false && ini3.clips.length === 2, 'E: SEM projectId → flatten (sem identidade não há âncora — o launcher agora sempre fornece)');
  memE.set('galaxycut_harness_timeline_proj_z', 'lixo total {');
  const ini4 = HTS.resolveInitialHarnessClips({ projectId: 'proj_z', mediaFiles: fresh });
  assert(ini4.restored === false && ini4.clips.length === 2 && ini4.clips[0].id === 'clip_1', 'E: store CORROMPIDA → flatten honesto (nada restaurado vazio — projeto novo por dentro)');

  /* ---------------- F: CONTEXTO (a IA LÊ o órfão) ---------------- */
  hr('F — CONTEXTO: órfão no cabeçalho + na linha; sem órfãos = formato de sempre');
  const makeCtx = (clips, media) => ({
    getClips: () => clips,
    getMediaLibrary: () => media,
    getActiveMediaInfo: () => ({ currentTimeSec: 0, isPlaying: false, activeClipId: null }),
  });
  const clipsOrf = [
    { id: 'k1', name: 'take.mp4', trackIndex: 0, startSec: 0, durationSec: 10 },
    { id: 'k2', name: 'sfx.wav', trackIndex: 4, startSec: 1, durationSec: 2, mediaMissing: true, mediaName: 'sfx.wav' },
  ];
  const rf = BPC.buildProjectContext({ ctx: makeCtx(clipsOrf, []), budgetChars: 8000 });
  assert(rf.block.includes('### Timeline — 2 clipes em 2 track(s)') && rf.block.includes('1 clipe(s) com mídia ausente (reimporte os arquivos para re-atar)'), 'F: CABEÇALHO conta os órfãos do projeto em uma linha');
  assert(rf.block.includes('[mídia ausente: sfx.wav — reimporte o arquivo para re-atar]'), 'F: LINHA do clipe órfão ensina QUAL arquivo re-importar (a IA age na sequência)');
  const rf2 = BPC.buildProjectContext({ ctx: makeCtx([clipsOrf[0]], []), budgetChars: 8000 });
  assert(rf2.block.includes('### Timeline — 1 clipes em 1 track(s)') && !rf2.block.includes('mídia ausente'), 'F: sem órfãos → header EXATO de sempre (o template do t23 não singulariza — não-regressão do formato vivo)');

  /* ---------------- G: wiring da entrega ---------------- */
  hr('G — WIRING: as 7 portas cobertas por 1 efeito; identidade nos 2 caminhos; órfão visível');
  const awh = read('src/components/harness/AgentHarnessWorkspace.tsx');
  assert(awh.includes('resolveInitialHarnessClips(projectData)') && awh.includes('harnessInitRef.current = init'), 'G: initializer do timelineClips RESTAURA pela lib (diagnóstico no ref pro efeito de mount)');
  assert(!awh.includes('cursor += dur'), 'G: o flatten INLINE morreu no harness (migrado pra lib — a timeline fantasma não volta)');
  assert(/saveHarnessTimeline\(pid, timelineClips, mediaItems, \{\s*tracks: harnessTracks,\s*isDurablePath/.test(awh) && awh.includes('HARNESS_TIMELINE_PERSIST_DEBOUNCE_MS'), 'G: efeito de persistência: 1 porta de saída para as 7 de mutação (setTimelineClips) — [t67] o save carrega as faixas (opts.tracks); [t78/F7b] carrega o índice de mídia durável junto (isDurablePath injetado — clips+tracks+media no MESMO registro)');
  assert(awh.includes("'pagehide'") && awh.includes("'beforeunload'"), 'G: flush síncrono no pagehide/beforeunload — fechar o app no meio do debounce não perde a última mutação');
  assert(awh.includes('if (!pid) return;'), 'G: sem projectId → sem persistência (sem identidade não há âncora)');
  assert(awh.includes('remapHarnessClips(timelineClips, mediaItems)') && awh.includes('c.mediaMissing'), 'G: efeito REATIVO de re-atar — a biblioteca ganhou mídia, os órfãos casam, re-Atam NA HORA');
  assert(awh.includes('timeline_restored_from_project') && awh.includes('timeline_orphans_reattached'), 'G: confessionário vivo — restore e re-atação logados no worklog (painel Memória)');
  assert(awh.includes('nenhum clipe evaporou neste religamento'), 'G: a frase pro dono no terminal (a ferida de campo, respondida)');

  const launcher = read('src/components/setup/ProjectLauncherHub.tsx');
  assert(launcher.includes('projectId?: string;') && launcher.includes('projectId: newProject.id'), 'G: NewProjectFormData com projectId + launcher passa o proj_* real no caminho NOVO');
  const page = read('src/app/page.tsx');
  assert(page.includes('projectId,') && page.includes('o recente abre pela MESMA identidade'), 'G: page.tsx — abrir RECENTE carrega o MESMO id que gravou a timeline (o formData órfão morreu)');

  const tcv = read('src/components/harness/TimelineCodeView.tsx');
  assert(tcv.includes('mediaMissing?: boolean;') && tcv.includes('mediaName?: string;') && tcv.includes('mediaLocalPath?: string;'), 'G: TimelineClipItem tipa o órfão + as âncoras');
  assert(tcv.includes("t('t62.missing')") && !/title=\{t\('t62/.test(tcv), 'G: badge do órfão SEM tooltip nativo (a régua F5 do verify-onda2 segue: só as 2 alças de trim)');
  assert(tcv.includes("t('t62.missingTip'"), 'G: a dica completa vive no TooltipContent do clipe (reimporte {name} para re-atar)');

  const i18n = read('src/lib/editor/i18n.ts');
  assert((i18n.match(/"t62\.missing":/g) || []).length === 3 && (i18n.match(/"t62\.missingTip":/g) || []).length === 3, 'G: i18n no nascadouro — t62.missing + t62.missingTip nos 3 idiomas (régua t58/t60, zero PT hard-coded novo)');
  assert(i18n.includes('"mídia ausente"') && i18n.includes('"media missing"') && i18n.includes('"medio ausente"'), 'G: os 3 catálogos traduzem o órfão honesto');

  const lite = read('src/lib/agent/toolExecutor.ts');
  assert(lite.includes('mediaMissing?: boolean;') && lite.includes('mediaName?: string;'), 'G: TimelineClipLite tipa o órfão (o contexto consome)');

  /* ---------------- H: fronteira por refs fixas ---------------- */
  hr('H — FRONTEIRA: refs fixas 0deac0d..ENTREGA_REF (congelada na entrega, molde t59), 10 arquivos decretados, território compartilhado intocado');
  const gitOut = (args) =>
    execFileSync('git', args, { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  // REFS FIXAS da entrega: base declarada 0deac0d (trunk pós-merge v1.5.8 —
  // o rebase decretado na abertura da tarefa) .. ENTREGA_REF (a branch da
  // entrega, CONGELADA — molde t59: verify-t59-broll-transcript.mjs:314).
  // [r16-spec/A1, re-ancoragem F7b COM CAUSA] era ..HEAD: HEAD cresce com o
  // trunk (specs/docs irmãs, merges futuros) e quebrava a fronteira em
  // QUALQUER árvore além da entrega — a A3 declarou na TAREFA dela que a
  // prova "sobrevive ao merge no MESMO molde do t59"; o t59 congela na ref
  // da entrega. Congelamos aqui igual: o diff 0deac0d..ENTREGA_REF segue
  // provando EXATAMENTE o decreto (só os 10 arquivos dela) — para sempre,
  // em qualquer árvore que tenha a ref remota (merge --no-ff não a apaga).
  const ENTREGA_REF = 'origin/ag3/t62-persistencia-timeline';
  const diffFiles = gitOut(['diff', '--name-only', '0deac0de3db9d8d38f4b2fc663d1014e9c5ed538..' + ENTREGA_REF]).split('\n').filter(Boolean);
  const ALLOWED = new Set([
    'src/lib/editor/harnessTimelineStore.ts',
    'src/components/harness/AgentHarnessWorkspace.tsx',
    'src/components/harness/TimelineCodeView.tsx',
    'src/components/setup/ProjectLauncherHub.tsx',
    'src/app/page.tsx',
    'src/lib/editor/i18n.ts',
    'src/lib/agent/toolExecutor.ts',
    'src/lib/agent/projectContextBuilder.ts',
    'scripts/verify-t62-persistencia-timeline.mjs',
    '.gitignore',
  ]);
  const fora = diffFiles.filter((f) => !ALLOWED.has(f));
  assert(fora.length === 0, `H: diff 0deac0d..${ENTREGA_REF} só nos 10 arquivos decretados (fora da linha: ${fora.join(', ') || 'nenhum'})`);

  const diffDeps = gitOut(['diff', '0deac0de3db9d8d38f4b2fc663d1014e9c5ed538..' + ENTREGA_REF, '--', 'package.json', 'package-lock.json', 'bun.lock']);
  assert(diffDeps === '', 'H: package.json/lock INTOCADOS — zero dependência nova');

  // TERRITÓRIO COMPARTILHADO (lição rodada 14): registry/MUTATING/ponte/main
  // são contagens e listas VIVAS de 7+ irmãs — o t62 é zero tools/ponte/main.
  const diffCompart = gitOut(['diff', '--name-only', '0deac0de3db9d8d38f4b2fc663d1014e9c5ed538..' + ENTREGA_REF, '--',
    'src/lib/agent/toolsRegistry.ts',
    'src/lib/agent/planMode.ts',
    'src/lib/agent/ponte',
    'desktop/main.js',
    'desktop/preload.js',
  ]);
  assert(diffCompart === '', 'H: registry 57 + MUTATING 16 + ponte inteira + main/preload INTOCADOS (context-builder/ponte-* sobrevivem sem re-ancoragem — o decreto C4)');

  const gi = read('.gitignore');
  assert(gi.includes('.t62verify-'), 'H: tmp da prova no .gitignore (lição t48)');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* best effort */ }
}

console.log(`\n${'='.repeat(68)}`);
if (failures.length === 0) {
  console.log(`T62 OK — ${checks} verificações, 0 falhas.`);
  console.log('Re-executável: node scripts/verify-t62-persistencia-timeline.mjs');
  process.exit(0);
} else {
  console.log(`T62 FALHOU — ${failures.length} de ${checks} verificações falharam:`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
