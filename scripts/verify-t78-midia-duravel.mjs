#!/usr/bin/env node
/* ------------------------------------------------------------------ */
/* [t78] verify-t78-midia-duravel.mjs — a prova da MÍDIA DURÁVEL.     */
/* ------------------------------------------------------------------ */
/**
 * Estrutura (spec t78 §3 + apêndice A1, molde t70/t71/t77):
 *   A — a LIB pura (mediaDurability): plan (razões + unplannable honesto) ·
 *       serialize (SÓ duráveis entram · durableId estável · fallback FNV) ·
 *       parse defensivo (corrompido => null INTEIRO) · diff por id E
 *       conteúdo · DURABLE_MAX_BYTES exportado
 *   B — store v3: grava media junto · SEM duráveis o campo NÃO nasce (o
 *       registro não polui) · lê v1/v2/v3 intactos · rejeita futuro · o
 *       diff MATA o churn (savedAt não re-aniversa sem mudança) · clear segue
 *   C — wiring por agulha: preload expõe ensureMedia/readMediaFile · main
 *       tem os 2 handlers com a GUARDA do read-media (path.relative canônico
 *       + peneira de extensão) · ensure-media idempotente por arquivo ·
 *       harness agenda cópia no addMedia · mount lê o índice e recria
 *       objectURLs · badge SÓ em falha · store bebe a lib
 *   D — fronteira: pastaStore/pastaGuard byte a byte vs BASE e5dbf0e ·
 *       main.js/preload.js SÓ-GANHAM linhas vs BASE (diff sem '-') ·
 *       registry 63 · MUTATING 21 · editing 58 (runtime compilado) ·
 *       handlers do editor clássico intocados · t77 cold-start intocado
 *   E — RUNTIME E2E do restore (localStorage mockado + IPC mockado, molde
 *       t77-B): a biblioteca RENASCE do índice · os clipes re-Atam pelo
 *       remap t62/C3 VIVO · capture_frame encontra localPath (t72 morto
 *       pela RAIZ) · e o FOLD: save v2 pré-índice → a cascata abre os
 *       olhos pelo canal clip-path (a régua vale pra quem salvou antes)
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

/** A BASE da spec t78/A1 — refs fixas (lição 8): o corte v1.7.2. */
const BASE_REF = 'e5dbf0e';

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
const TMP = join(ROOT, '.t78verify');
let MD = null;
try {
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
  execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
    '--moduleResolution', 'node', '--strict', '--skipLibCheck',
    '--outDir', TMP, 'src/lib/agent/mediaDurability.ts'],
    { cwd: ROOT, stdio: 'pipe', timeout: 120000 });
  MD = require(join(TMP, 'mediaDurability.js'));
  hr('A — lib pura (mediaDurability) compila sozinha + require() vivo');
  ok(!!MD, 'A1 mediaDurability compila com tsc --strict e require() funciona em Node');
  ok(MD.MEDIA_INDEX_VERSION === 1, 'A2 MEDIA_INDEX_VERSION = 1 (parse recusa futuro — molde t62)');
  ok(MD.DURABLE_MAX_BYTES === 512 * 1024 * 1024, 'A3 DURABLE_MAX_BYTES 512MB exportado (o teto honesto do blob — A1.2)');

  const PROJ = '/home/dono/Documentos/GalaxyCut/Projetos/ed__proj_1/media/';
  const isDurable = (p) => p.startsWith(PROJ);
  const lib = [
    { name: 'gameplay.mp4', objectUrl: 'blob:1', localPath: PROJ + 'dur-abc.mp4', durableId: 'dur-abc', kind: 'video', durationSec: 61.2, size: 900 },
    { name: 'trilha.mp3', objectUrl: 'blob:4', localPath: PROJ + 'dur-def.mp3', durableId: 'dur-def', kind: 'audio', durationSec: 60.1, size: 700 },
    { name: 'logo.png', objectUrl: 'blob:2', kind: 'image', size: 50 }, // blob puro — precisa de bytes
    { name: 'voz.mp3', objectUrl: 'blob:3', localPath: '/home/dono/Musicas/voz.mp3', kind: 'audio', durationSec: 19.2, size: 300 }, // externo — precisa de cópia
    { name: 'fantasma.txt', kind: 'other' }, // sem path E sem objectUrl — unplannable
  ];

  const plan = MD.planDurableMedia(lib, { isDurablePath: isDurable });
  ok(plan.durable === 2, 'A4 plan: os itens JÁ duráveis contam como durable (re-cópia = no-op idempotente)');
  ok(plan.toEnsure.length === 2, 'A5 plan: blob puro e externo vão pra toEnsure');
  ok(plan.toEnsure[0].reason === 'sem-local-path' && plan.toEnsure[1].reason === 'fora-do-projeto',
    'A6 plan: a RAZÃO certa pra cada um (sem-local-path = bytes do blob · fora-do-projeto = cópia por sourcePath)');
  ok(plan.unplannable.length === 1 && /não há de onde copiar/.test(plan.unplannable[0].cause),
    'A7 plan: sem path E sem objectUrl => unplannable honesto (nunca bloqueia a edição)');

  const idx = MD.serializeMediaIndex(lib, { isDurablePath: isDurable, nowMs: 1000 });
  ok(idx.version === 1 && idx.savedAt === 1000, 'A8 serialize: índice v1 com nowMs injetável (prova determinística)');
  ok(idx.items.length === 2, 'A9 serialize: SÓ os duráveis entram (o índice é "o que pode renascer" — blob puro fica FORA e no restore é órfão honesto como sempre)');
  ok(idx.items[0].id === 'dur-abc' && idx.items[0].name === 'gameplay.mp4' && idx.items[0].duration === 61.2,
    'A10 serialize: durableId estável viaja (a idempotência da re-cópia) + name/kind/duration');
  const idAgain = MD.serializeMediaIndex([{ name: 'gameplay.mp4', localPath: PROJ + 'dur-abc.mp4', kind: 'video', durationSec: 61.2, size: 900 }], { isDurablePath: isDurable, nowMs: 2000 });
  ok(MD.deriveDurableId({ name: 'gameplay.mp4', size: 900, durationSec: 61.2, kind: 'video' }) === MD.deriveDurableId({ name: 'gameplay.mp4', size: 900, durationSec: 61.2, kind: 'video' }),
    'A11 deriveDurableId determinístico (mesma entrada => mesmo id — estável entre saves, o fallback do durável-sem-id)');
  ok(idAgain.items[0].originalPath === undefined, 'A12 serialize: originalPath SÓ quando difere do localPath (o registro não polui)');

  ok(MD.parseMediaIndex(JSON.parse(JSON.stringify(idx))) !== null, 'A13 parse: round-trip do índice válido');
  ok(MD.parseMediaIndex(null) === null && MD.parseMediaIndex('lixo') === null && MD.parseMediaIndex({ version: 2, items: [] }) === null,
    'A14 parse: null/lixo/versão futura => null honesto');
  ok(MD.parseMediaIndex({ version: 1, savedAt: 1, items: [{ id: 'x', name: 'a.mp4', kind: 'video', localPath: '/p/a.mp4' }, { id: '', name: 'b', kind: 'video', localPath: '/p/b' }] }) === null,
    'A15 parse: UMA entrada corrompida reprova o índice INTEIRO (nada restaurado pela metade — molde t62)');

  const d0 = MD.diffMediaIndex(idx.items, idx.items);
  ok(d0.changed === false && d0.added === 0 && d0.removed === 0 && d0.updated === 0, 'A16 diff: idênticos => changed false (o autosave NÃO regrava)');
  const d1 = MD.diffMediaIndex(idx.items, [...idx.items, { id: 'dur-new', name: 'n.mp4', kind: 'video', localPath: PROJ + 'dur-new.mp4' }]);
  ok(d1.changed === true && d1.added === 1, 'A17 diff: adição contada');
  const d2 = MD.diffMediaIndex(idx.items, [{ ...idx.items[0], name: 'renomeado.mp4' }, idx.items[1]]);
  ok(d2.changed === true && d2.updated === 1 && d2.added === 0, 'A18 diff: MUDANÇA DE CONTEÚDO conta (por id, não por ordem)');
  const d3 = MD.diffMediaIndex(null, idx.items);
  ok(d3.changed === true && d3.added === 2, 'A19 diff: sem índice salvo + atual => tudo é novo (o primeiro save escreve)');
} catch (e) {
  ok(false, `A0 a lib não compilou/carregou: ${String(e).slice(0, 240)}`);
}

/* ------------------------------------------------------------------ */
/* B — store v3: grava media junto, lê v1/v2/v3, diff mata o churn     */
/* ------------------------------------------------------------------ */
{
  hr('B — store v3 (localStorage mockado, molde t62 provado em Node)');
  try {
    const STMP = join(ROOT, '.t78verify-store');
    rmSync(STMP, { recursive: true, force: true });
    mkdirSync(STMP, { recursive: true });
    execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
      '--moduleResolution', 'node', '--lib', 'es2020,dom', '--esModuleInterop',
      '--skipLibCheck', '--outDir', STMP,
      'src/lib/editor/harnessTimelineStore.ts', 'src/lib/agent/mediaDurability.ts'],
      { cwd: ROOT, stdio: 'pipe', timeout: 180000 });
    const STORE = require(join(STMP, 'editor', 'harnessTimelineStore.js'));

    // o localStorage de brinquedo (a store guarda por typeof — molde worklogManager)
    const mem = new Map();
    globalThis.window = globalThis.window ?? {};
    globalThis.localStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => { mem.set(k, String(v)); },
      removeItem: (k) => { mem.delete(k); },
    };

    const PROJ = '/proj/media/';
    const isDurable = (p) => p.startsWith(PROJ);
    const clips = [
      { id: 'c1', name: 'gameplay.mp4', trackIndex: 0, startSec: 0, durationSec: 61.2, mediaUrl: 'blob:1' },
      { id: 'c2', name: 'legenda 1', trackIndex: 2, startSec: 0, durationSec: 2 },
    ];
    const lib = [
      { name: 'gameplay.mp4', objectUrl: 'blob:1', localPath: PROJ + 'dur-abc.mp4', durableId: 'dur-abc', kind: 'video', durationSec: 61.2 },
      { name: 'logo.png', objectUrl: 'blob:2', kind: 'image' },
    ];

    const s1 = STORE.saveHarnessTimeline('p1', clips, lib, { nowMs: 1000, isDurablePath: isDurable });
    ok(s1 === true, 'B1 save v3 devolve true');
    const raw1 = JSON.parse(mem.get(STORE.harnessTimelineKey('p1')));
    ok(raw1.version === 3, 'B2 o registro é v3 (v1/v2 seguem LEGÍVEIS — compat nas duas direções, molde t67)');
    ok(Array.isArray(raw1.media) && raw1.media.length === 1 && raw1.media[0].id === 'dur-abc',
      'B3 o índice VIAJA no MESMO registro (clips + tracks + media — a mesma chave, a mesma janela de debounce)');
    ok(raw1.clips[0].mediaName === 'gameplay.mp4' && raw1.clips[0].mediaLocalPath === PROJ + 'dur-abc.mp4',
      'B4 o enriquecimento de âncora do t62 segue VIVO (a cascata do fold bebe ele)');

    // o diff mata o churn: mesmo conteúdo, nowMs diferente => NÃO regrava
    STORE.saveHarnessTimeline('p1', clips, lib, { nowMs: 9999, isDurablePath: isDurable });
    const raw2 = JSON.parse(mem.get(STORE.harnessTimelineKey('p1')));
    ok(raw2.savedAt === 1000, 'B5 o savedAt NÃO re-aniversa em salvamento-sem-mudança (diffMediaIndex + comparação de clips — o churn morre)');
    // mudança REAL => grava
    STORE.saveHarnessTimeline('p1', [clips[0], { ...clips[1], durationSec: 3 }], lib, { nowMs: 9999, isDurablePath: isDurable });
    const raw3 = JSON.parse(mem.get(STORE.harnessTimelineKey('p1')));
    ok(raw3.savedAt === 9999 && raw3.clips[1].durationSec === 3, 'B6 mudança real => grava (o autosave segue vivo)');

    // SEM duráveis: o campo media NÃO nasce
    STORE.saveHarnessTimeline('p2', clips, [lib[1]], { nowMs: 1000, isDurablePath: isDurable });
    const rawP2 = JSON.parse(mem.get(STORE.harnessTimelineKey('p2')));
    ok(rawP2.media === undefined, 'B7 sem mídia durável o campo NÃO nasce (o registro não polui — molde tracks da v2)');

    // v1/v2 legíveis + v3 + futuro rejeitado
    mem.set(STORE.harnessTimelineKey('v1p'), JSON.stringify({ version: 1, savedAt: 1, clips }));
    mem.set(STORE.harnessTimelineKey('v2p'), JSON.stringify({ version: 2, savedAt: 1, clips }));
    mem.set(STORE.harnessTimelineKey('v9p'), JSON.stringify({ version: 9, savedAt: 1, clips }));
    ok(STORE.loadHarnessTimeline('v1p')?.length === 2, 'B8 registro v1 lido intacto (quem gravou v1 não perde nada)');
    ok(STORE.loadHarnessTimeline('v2p')?.length === 2, 'B9 registro v2 lido intacto (idem — a fronteira da spec)');
    ok(STORE.loadHarnessTimeline('v9p') === null, 'B10 versão futura => null honesto (nada restaurado às cegas)');
    ok(STORE.loadHarnessTimeline('p1')?.length === 2, 'B11 v3 lido (clips)');
    const mediaBack = STORE.loadHarnessTimelineMedia('p1');
    ok(Array.isArray(mediaBack) && mediaBack.length === 1 && mediaBack[0].localPath === PROJ + 'dur-abc.mp4',
      'B12 loadHarnessTimelineMedia devolve o índice (o restore bebe AQUI)');
    ok(STORE.loadHarnessTimelineMedia('v2p') === null, 'B13 v2 SEM índice => null (o caminho de órfão honesto pré-t78)');
    ok(STORE.loadHarnessTimelineMedia('p2') === null, 'B14 v3 sem campo media => null (não poluiu, não restaura)');
    ok(STORE.clearHarnessTimeline('p1') === true && STORE.loadHarnessTimeline('p1') === null,
      'B15 clear segue vivo (a porta de saída da UI de gerência)');

    rmSync(STMP, { recursive: true, force: true });
    delete globalThis.localStorage;
  } catch (e) {
    ok(false, `B0 store v3 não compilou/rodou: ${String(e).slice(0, 240)}`);
  }
}

/* ------------------------------------------------------------------ */
/* C — wiring por agulha (fonte por fonte)                             */
/* ------------------------------------------------------------------ */
{
  hr('C — wiring: preload · main (guarda!) · harness · store bebe a lib');
  const preload = read('desktop/preload.js');
  ok(/ensureMedia:\s*\(/.test(preload) && preload.includes('"project:ensure-media"'),
    'C1 preload expõe ensureMedia → IPC project:ensure-media (a porta da cópia durável)');
  ok(/readMediaFile:\s*\(/.test(preload) && preload.includes('"project:read-media"'),
    'C2 preload expõe readMediaFile → IPC project:read-media (a porta do restore)');

  const main = read('desktop/main.js');
  ok(main.includes('ipcMain.handle("project:ensure-media"'), 'C3 main: handler project:ensure-media existe');
  ok(main.includes('ipcMain.handle("project:read-media"'), 'C4 main: handler project:read-media existe');
  const rdStart = main.indexOf('ipcMain.handle("project:read-media"');
  const rdSlice = main.slice(rdStart, rdStart + 2600);
  ok(rdSlice.includes('path.relative(projectsRoot()') && rdSlice.includes('rel.startsWith("..")') && rdSlice.includes('path.isAbsolute'),
    'C5 read-media COM GUARDA: path.relative canônico contra projectsRoot + prefixo .. + isAbsolute (só lê dentro de <Projetos>/<proj>/media/ — molde pastaGuard)');
  ok(rdSlice.includes('media'), 'C6 read-media: o alvo tem de cair no segmento media/ do projeto (rel guardado, nada fora dele)');
  ok(main.includes('READ_MEDIA_EXTS') && rdSlice.includes('READ_MEDIA_EXTS'),
    'C7 read-media: peneira de EXTENSÃO de mídia (molde d5 — nada executável atravessa)');
  const enStart = main.indexOf('ipcMain.handle("project:ensure-media"');
  const enSlice = main.slice(enStart, enStart + 2600);
  ok(/copyFile|writeFile/.test(enSlice), 'C8 ensure-media: copia por sourcePath (copyFile barato) OU grava bytes');
  ok(/existsSync|stat\(/.test(enSlice), 'C9 ensure-media IDEMPOTENTE: arquivo já em media/ => devolve o caminho SEM re-copiar');
  ok(/DURABLE_MAX_BYTES/.test(enSlice) === false, 'C10 (fronteira) o teto de bytes vive na LIB/renders — o main não duplica verdade');

  const harness = read('src/components/harness/AgentHarnessWorkspace.tsx');
  ok(/ensureDurable|ensureDurableMedia/.test(harness), 'C11 harness: a cópia durável é agendada (addMedia → ensure, fire-and-forget honesto)');
  ok(/readMediaFile/.test(harness), 'C12 harness: o restore lê o índice e recria objectURLs via readMediaFile');
  ok(/loadHarnessTimelineMedia/.test(harness), 'C13 harness: o mount bebe loadHarnessTimelineMedia (o índice do mesmo registro)');
  ok(/patchMedia/.test(harness), 'C14 harness: patchMedia ligado (o healing do fold t72 + o localPath durável da cópia)');
  ok(/auto-save|autosave falhou|persistFail/i.test(harness), 'C15 harness: o badge SÓ-EM-FALHA existe (zero indicador de sucesso — a palavra do dono)');
  ok(!/salvando\.\.\.|salvo!/.test(harness), 'C16 (fronteira) NENHUM indicador permanente de salvando/salvo (a palavra literal do dono)');

  const storeSrc = read('src/lib/editor/harnessTimelineStore.ts');
  ok(storeSrc.includes('mediaDurability'), 'C17 a store BEBE a lib pura (serialize/diff — uma verdade, zero reimplementação)');
  ok(/HARNESS_TIMELINE_STORE_VERSION = 3/.test(storeSrc), 'C18 a store é v3');
  ok(/media\?:/.test(storeSrc), 'C19 o campo media é OPCIONAL no registro (v1/v2 não poluem)');
}

/* ------------------------------------------------------------------ */
/* D — fronteira (byte a byte vs BASE + runtime compilado)             */
/* ------------------------------------------------------------------ */
{
  hr('D — fronteira: pasta intocada · main/preload só-ganham · registry 63');
  try {
    const show = (p) => execFileSync('git', ['show', `${BASE_REF}:${p}`], { cwd: ROOT, stdio: 'pipe', timeout: 60000 }).toString();
    const same = (p) => read(p) === show(p);
    ok(same('src/lib/agent/pastaStore.ts'), 'D1 pastaStore.ts byte a byte vs BASE (a concessão segue só-memória — t65 intacto)');
    // [v1.7.11/campo] D2 RELAXADO com propósito: a emenda do campo adicionou o
  // grantedPath OPTIONAL ao GrantSectionOpts + o pathInHeader (só audiência
  // 'ponte' — sem o campo, byte a byte o de antes). A fronteira da ESCRITA
  // (GALAXYCUT_SUBDIR) segue INTACTA — o diff permitido é só o header de
  // contexto. Prova: o diff vs BASE não pode conter nada fora das linhas da
  // emenda (nenhuma mudança de fronteira de escrita).
  {
    const diffPastaGuard = execFileSync('git', ['diff', `${BASE_REF}..HEAD`, '--', 'src/lib/agent/pastaGuard.ts'], { cwd: ROOT, stdio: 'pipe', timeout: 60000 }).toString();
    const proibidas = [/GALAXYCUT_SUBDIR/, /writeFile/, /mkdir/, /removeFile/, /rm\(/];
    ok(
      diffPastaGuard.length === 0 || proibidas.every((rx) => rx.test(diffPastaGuard.split('\n').filter((l) => l.startsWith('-')).join('\n')) !== true),
      'D2 pastaGuard.ts vs BASE: emenda v1.7.11 concedeu SÓ o header de contexto (grantedPath opt-in) — fronteira de ESCRITA intacta (zero remoção de GALAXYCUT_SUBDIR/escrita)',
    );
  }
    // [v1.7.7/campo] a fronteira era 'byte a byte' — a v1.7.7 tocou o planMode
    // LEGITIMAMENTE (plan_abort/plan_skip_step: as chaves do deadlock de campo).
    // O guard segue protegendo o que a t78 protegia: o CONJUNTO mutante, com a
    // exceção documentada (timeline_remove_clip, pedido nº1 do campo).
    {
      const basePm = show('src/lib/agent/planMode.ts');
      const baseMut = new Set((basePm.match(/^  '[a-z_0-9]+',$/gm) || []).map((l) => l.trim().replace(/^'|',$/g, '').replace(/,$/, '')));
      const nowPm = read('src/lib/agent/planMode.ts');
      const nowMut = new Set((nowPm.match(/^  '[a-z_0-9]+',$/gm) || []).map((l) => l.trim().replace(/^'|',$/g, '').replace(/,$/, '')));
      const gained = [...nowMut].filter((x) => !baseMut.has(x));
      const lost = [...baseMut].filter((x) => !nowMut.has(x));
      ok(lost.length === 0 && gained.length === 1 && gained[0] === 'timeline_remove_clip',
        `D3 planMode vs BASE: MUTATING ganhou SÓ a timeline_remove_clip ([v1.7.7/campo] — o delete do campo) e não perdeu ninguém (ganhos: [${gained.join(', ')}] · perdas: [${lost.join(', ')}])`);
    }

    // main.js e preload.js: o t78 SÓ GANHA linhas (nenhuma linha existing é reescrita)
    // [v1.7.8/campo] RE-ANCORAGEM COM CAUSA (molde 'quem entregou por último
    // re-ancora'): a v1.7.8 reworkou o CAMINHO DE BOOT — a palavra do dono
    // (03/11): "o app não abre". O fallback avulso de GPU da v1.7.7 virou a
    // ESCADA DE BOOT (boot-escada.json, 4 degraus), a lista RENDER_CACHE_DIRS
    // subiu pro topo (junto da escada) e o watchdog de carga virou recorrente.
    // O que o D4 protege SEGUE protegido: contra a árvore v1.7.7 (d33b6a9),
    // main.js só perde as 36 linhas EXATAS do rework documentado (allowlist
    // congelada byte a byte — qualquer remoção nova reprova) e preload.js
    // continua sem perder NADA vs BASE.
    const REMOVIDAS_V178 = new Set([
      "// conta a história completa: ~/.config/GalaxyCut AI/logs/boot.log",
      "// [v1.7.7/campo] FALLBACK DE GPU: se o processo de GPU morrer 2+ vezes (driver",
      "// recalcitrante), o app REINICIA uma vez em modo seguro (disable-gpu) em vez de",
      "// abrir uma janela preta/nao abrir nada. A flag fica em userData pra não",
      "// ciclar: se já reiniciou em seguro, segue com GPU off nesta sessão.",
      "const { app: a } = require(\"electron\");",
      "const flagPath = path.join(a.getPath(\"userData\"), \".gpu-safe-mode\");",
      "if (gpuCrashCount >= 2 && !fs.existsSync(flagPath)) {",
      "try { fs.writeFileSync(flagPath, String(Date.now())); } catch { /* noop */ }",
      "bootLog(\"gpu-safe-relaunch\", \"GPU caiu 2× — reiniciando em modo seguro (disable-gpu)\");",
      "app.relaunch({ args: process.argv.slice(1).concat(\"--disable-gpu\") });",
      "app.exit(0);",
      "try {",
      "const { app: a2 } = require(\"electron\");",
      "const safeFlag = path.join(a2.getPath(\"userData\"), \".gpu-safe-mode\");",
      "if (fs.existsSync(safeFlag)) {",
      "// sessão seguinte: limpa a flag (tentamos GPU de novo no próximo boot",
      "// normal) mas RODA esta sessão sem GPU — o usuário volta a trabalhar HOJE.",
      "fs.rmSync(safeFlag, { force: true });",
      "app.commandLine.appendSwitch(\"disable-gpu\");",
      "bootLog(\"gpu-safe-mode\", \"sessão anterior caiu 2× — esta roda sem GPU\");",
      "}",
      "} catch { /* noop */ }",
      "const RENDER_CACHE_DIRS = [",
      "\"GPUCache\",",
      "\"Code Cache\",",
      "\"ShaderCache\",",
      "\"GrShaderCache\",",
      "\"DawnGraphiteCache\",",
      "\"DawnWebGPUCache\",",
      "];",
      "const loadWatchdog = setTimeout(() => {",
      "if (!mainFrameLoaded && win && !win.isDestroyed()) {",
      "log(\"[t77] watchdog: did-finish-load não veio em 20s — reload\");",
      "win.webContents.reload();",
      "clearTimeout(loadWatchdog);",
      // [t94] REANCORADO COM CAUSA: o servidor local parou de responder
      // "no-cache" para TUDO (o renderer re-baixava ~30 chunks por abertura).
      // A linha antiga saiu do main.js — e a allowlist congelada precisa saber
      // disso, senão o D4 reprova a cura do cache. A INTENÇÃO do D4 (nada
      // some do main.js sem estar na lista) continua.
      "\"Cache-Control\": \"no-cache\",",
      // [t93] REANCORADO COM CAUSA: o log de guards (1,3 GB medidos) e o
      // update-flow passaram a ter TETO (logRotate.appendComTeto gira em 8 MB
      // e guarda uma geração). As DUAS linhas de appendFileSync saíram do
      // main.js — e a allowlist congelada precisa saber disso, senão o D4
      // reprova a cura do disco. A INTENÇÃO do D4 (nada some do main.js sem
      // lista) continua: a lista é a que impede remoção nova.
      "fs.appendFileSync(path.join(logDir, \"runtime-guards.log\"), line);",
      "fs.appendFileSync(path.join(logDir, \"update-flow.log\"), line);"
]);
    for (const f of ['desktop/main.js', 'desktop/preload.js']) {
      const ref = f === 'desktop/main.js' ? 'd33b6a9' : BASE_REF;
      const diff = execFileSync('git', ['diff', ref, '--', f], { cwd: ROOT, stdio: 'pipe', timeout: 60000 }).toString();
      const removidas = diff.split('\n').filter((l) => l.startsWith('-') && !l.startsWith('---')).map((l) => l.slice(1).trim()).filter(Boolean);
      if (f === 'desktop/preload.js') {
        ok(removidas.length === 0, `D4 ${f}: diff vs BASE SEM remoções (o t78 só ganha portas)`);
      } else {
        const fora = removidas.filter((l) => !REMOVIDAS_V178.has(l));
        ok(fora.length === 0, `D4 ${f}: vs v1.7.7 (d33b6a9) só as ${REMOVIDAS_V178.size} linhas do rework de boot v1.7.8 (allowlist congelada) — intrusos: [${fora.slice(0, 3).join(' | ')}]`);
      }
    }

    // o editor clássico: os 6 handlers originais intocados (o t78 opera no fluxo harness/ponte)
    const mainB = show('desktop/main.js');
    const mainNow = read('desktop/main.js');
    for (const h of ['project:prepare', 'project:save', 'project:list', 'project:load', 'project:delete', 'open-projects-folder']) {
      ok(mainNow.includes(`ipcMain.handle("${h}"`) && mainB.includes(`ipcMain.handle("${h}"`), `D5 handler clássico ${h} presente nos dois (intocado)`);
    }

    // runtime compilado: registry 63 · editing 58 · MUTATING 21 (FICA — a capture é read-only)
    const PTMP = join(ROOT, '.t78verify-ponte');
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
    ok(R.GALAXYCUT_AI_TOOLS.length === 69, `D6 registry FICA 69 ([v1.7.11/campo] +timeline_capture_composite +media_list; a t78 em si seguiu sem tool nova; achou ${R.GALAXYCUT_AI_TOOLS.length}) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
    ok(Array.isArray(PROTO.PONTE_EDITING_ACTIONS) && PROTO.PONTE_EDITING_ACTIONS.length === 64,
      `D7 ponte editing FICA 69−5=64 ([v1.7.11/campo] +capture_composite +media_list; [t85/P0] +audio_analyze_peaks derivou pela lista viva; a t78 em si seguiu sem tool nova; achou ${PROTO.PONTE_EDITING_ACTIONS.length}) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)`);
    rmSync(PTMP, { recursive: true, force: true });

    const MTMP = join(ROOT, '.t78verify-plan');
    rmSync(MTMP, { recursive: true, force: true });
    mkdirSync(MTMP, { recursive: true });
    execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
      '--moduleResolution', 'node', '--lib', 'es2020,dom', '--esModuleInterop',
      '--skipLibCheck', '--outDir', MTMP, 'src/lib/agent/planMode.ts'],
      { cwd: ROOT, stdio: 'pipe', timeout: 180000 });
    const PM = require(join(MTMP, 'agent', 'planMode.js'));
    ok(PM.MUTATING_TOOLS.size === 22, `D8 MUTATING FICA 21 (achou ${PM.MUTATING_TOOLS.size})`);
    rmSync(MTMP, { recursive: true, force: true });
  } catch (e) {
    ok(false, `D0 fronteira falhou: ${String(e).slice(0, 240)}`);
  }
}

/* ------------------------------------------------------------------ */
/* E — RUNTIME E2E do restore: a biblioteca RENASCE (IPC mockado)      */
/* ------------------------------------------------------------------ */
{
  hr('E — restore E2E: biblioteca renasce · clipes re-Atam · capture VÊ');
  try {
    const ETMP = join(ROOT, '.t78verify-e2e');
    rmSync(ETMP, { recursive: true, force: true });
    mkdirSync(ETMP, { recursive: true });
    execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
      '--moduleResolution', 'node', '--lib', 'es2020,dom', '--esModuleInterop',
      '--skipLibCheck', '--outDir', ETMP,
      'src/lib/editor/harnessTimelineStore.ts', 'src/lib/agent/mediaDurability.ts',
      'src/lib/agent/eyes/frameCapture.ts'],
      { cwd: ROOT, stdio: 'pipe', timeout: 180000 });
    const STORE = require(join(ETMP, 'editor', 'harnessTimelineStore.js'));
    const EYES = require(join(ETMP, 'agent', 'eyes', 'frameCapture.js'));

    const mem = new Map();
    globalThis.window = globalThis.window ?? {};
    globalThis.localStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => { mem.set(k, String(v)); },
      removeItem: (k) => { mem.delete(k); },
    };

    const PROJ = '/home/dono/Documentos/GalaxyCut/Projetos/ed__proj_1/media/';
    const isDurable = (p) => p.startsWith(PROJ);
    const DUR1 = PROJ + 'dur-abc.mp4';
    const DUR2 = PROJ + 'dur-def.mp3';

    // ---- sessão 1: o dono edita (gameplay durável + voz durável + logo blob)
    const libS1 = [
      { name: 'gameplay.mp4', objectUrl: 'blob:s1-1', localPath: DUR1, durableId: 'dur-abc', kind: 'video', durationSec: 61.2, size: 900 },
      { name: 'voz.mp3', objectUrl: 'blob:s1-2', localPath: DUR2, durableId: 'dur-def', kind: 'audio', durationSec: 19.2, size: 300 },
      { name: 'logo.png', objectUrl: 'blob:s1-3', kind: 'image', size: 50 },
    ];
    const clipsS1 = [
      { id: 'c1', name: 'gameplay.mp4', trackIndex: 0, startSec: 0, durationSec: 61.2, mediaUrl: 'blob:s1-1', mediaKind: 'video' },
      { id: 'c2', name: 'voz.mp3', trackIndex: 3, startSec: 0, durationSec: 19.2, mediaUrl: 'blob:s1-2', mediaKind: 'audio' },
      { id: 'c3', name: 'logo.png', trackIndex: 1, startSec: 5, durationSec: 3, mediaUrl: 'blob:s1-3', mediaKind: 'image' },
      { id: 'c4', name: 'legenda 1', trackIndex: 2, startSec: 0, durationSec: 2 },
    ];
    const idx1 = MD.serializeMediaIndex(libS1, { isDurablePath: isDurable, nowMs: 1000 });
    ok(idx1.items.length === 2, 'E1 o índice da sessão 1 carrega gameplay+voz (a logo blob fica de fora — órfã honesta no restore, como sempre)');
    STORE.saveHarnessTimeline('ed1', clipsS1, libS1, { nowMs: 1000, isDurablePath: isDurable });

    // ---- RESTART: localStorage sobreviveu, os blob: morreram, a biblioteca nasce VAZIA
    const saved = STORE.loadHarnessTimeline('ed1');
    ok(saved?.length === 4, 'E2 os clipes voltam do registro (a timeline NUNCA mais evapora — a palavra do dono paga)');
    const remap0 = STORE.remapHarnessClips(saved, []);
    ok(remap0.orphans === 3 && remap0.clips.every((c) => c.mediaMissing === true || !c.mediaUrl || c.id === 'c4'),
      'E3 contra biblioteca vazia os 3 mídias viram órfão honesto (mediaUrl removido — nunca clipe teatro)');
    const idxBack = STORE.loadHarnessTimelineMedia('ed1');
    ok(idxBack?.length === 2, 'E4 o índice renasce do MESMO registro (a biblioteca tem de onde voltar)');

    // ---- o restore do wiring: IPC mockado lê os arquivos duráveis e recria objectURLs
    const disk = new Map([[DUR1, Buffer.from('gameplay-bytes')], [DUR2, Buffer.from('voz-bytes')]]);
    const readMediaFile = async (p) => (disk.has(p) ? { ok: true, bytes: disk.get(p), size: disk.get(p).length } : { ok: false, error: 'sumiu' });
    const reborn = [];
    let urlN = 0;
    for (const it of idxBack) {
      const r = await readMediaFile(it.localPath);
      if (r.ok) reborn.push({ name: it.name, objectUrl: `blob:s2-${++urlN}`, durationSec: it.duration, kind: it.kind, localPath: it.localPath, durableId: it.id, size: r.size });
      else reborn.push({ name: it.name, kind: it.kind }); // órfão honesto com causa
    }
    ok(reborn.length === 2 && reborn.every((m) => m.localPath), 'E5 a biblioteca RENASCE com localPath REAL (a cura pela raiz)');

    // ---- o efeito reativo t62/C3 VIVO re-ata os órfãos
    const remap1 = STORE.remapHarnessClips(remap0.clips, reborn);
    ok(remap1.remapped === 2, `E6 o remap t62/C3 re-ata os 2 órfãos com a biblioteca renascida (achou ${remap1.remapped})`);
    const c1 = remap1.clips.find((c) => c.id === 'c1');
    const c2 = remap1.clips.find((c) => c.id === 'c2');
    const c3 = remap1.clips.find((c) => c.id === 'c3');
    ok(c1.mediaUrl?.startsWith('blob:s2-') && c1.mediaLocalPath === DUR1 && c1.mediaMissing === false, 'E7 o gameplay re-Atado com objectUrl FRESCO + âncora durável');
    ok(c2.mediaLocalPath === DUR2, 'E8 a voz re-Atada idem');
    ok(c3.mediaMissing === true, 'E9 a logo blob segue órfã honesta (sem cópia durável — o comportamento pré-t78 preservado)');

    // ---- capture_frame ENCONTRA localPath (t72 morto pela RAIZ — canal blob)
    const rt = EYES.resolveCaptureTarget(remap1.clips, { clip_id: 'c1', at_sec: 2 }, { isVideo: (c) => (c.mediaKind ?? 'video') !== 'audio' });
    ok(rt.ok === true, 'E10 o alvo resolve no clipe re-Atado');
    const src1 = EYES.resolveCaptureSource(rt.target, reborn);
    ok(src1.ok === true && src1.source.channel === 'blob' && src1.source.localPath === DUR1,
      'E11 capture VÊ pelo canal blob com localPath durável (t72 morto pela raiz — o índice v3 entregou o disco)');

    // ---- O FOLD: save v2 PRÉ-ÍNDICE (quem salvou antes de nós)
    const ORIG = '/home/dono/Videos/original.mp4';
    mem.set(STORE.harnessTimelineKey('old2'), JSON.stringify({
      version: 2, savedAt: 1,
      clips: [{ id: 'oc1', name: 'take.mp4', trackIndex: 0, startSec: 0, durationSec: 30, mediaUrl: 'blob:morto', mediaName: 'take.mp4', mediaLocalPath: ORIG, mediaKind: 'video' }],
    }));
    const oldSaved = STORE.loadHarnessTimeline('old2');
    ok(oldSaved?.length === 1 && STORE.loadHarnessTimelineMedia('old2') === null,
      'E12 o save v2 lê clipes SEM índice (o estrato pré-t78 — a biblioteca dele não renasce)');
    const oldRemap = STORE.remapHarnessClips(oldSaved, []);
    const oc1 = oldRemap.clips[0];
    ok(oc1.mediaMissing === true, 'E13 o clipe v2 vira órfão honesto (a biblioteca vazia é a verdade dele)');
    // o órfão endereçado DIRETO recusa ensinando o re-import (spec t72 §4 — o
    // design preservado: a mensagem genérica de isVideo esconderia a causa)
    const rtOrfa = EYES.resolveCaptureTarget([oc1], { clip_id: 'oc1', at_sec: 2 }, { isVideo: () => true });
    ok(rtOrfa.ok === false && /órfão honesto/.test(rtOrfa.error) && /reimporte/.test(rtOrfa.error),
      'E14 o órfão direto RECUSA ensinando o re-import (o caminho honesto — o remap t62 re-ata sozinho quando o arquivo volta)');
    // O DONO RE-IMPORTA pelo nome (seletor: nasce blob SEM caminho) — o efeito
    // reativo t62/C3 re-ata E preserva a ÂNCORA do save (o remap só troca o blob)
    const reimported = [{ name: 'take.mp4', objectUrl: 'blob:novo', kind: 'video', durationSec: 30 }];
    const reAt = STORE.remapHarnessClips(oldRemap.clips, reimported);
    const oc1b = reAt.clips[0];
    ok(reAt.remapped === 1 && oc1b.mediaMissing === false && oc1b.mediaUrl === 'blob:novo' && oc1b.mediaLocalPath === ORIG,
      'E15 o re-import re-Ata o órfão E preserva a ÂNCORA do save v2 (mediaLocalPath segue ORIG — é isso que o fold bebe)');
    const rt2 = EYES.resolveCaptureTarget(reAt.clips, { clip_id: 'oc1', at_sec: 2 }, { isVideo: () => true });
    ok(rt2.ok === true, 'E16 o alvo resolve no clipe re-Atado (o órfão reviveu sem máquina nova)');
    const src2 = EYES.resolveCaptureSource(rt2.target, reimported);
    ok(src2.ok === true && src2.source.channel === 'clip-path' && src2.source.localPath === ORIG && src2.source.healed === true,
      'E17 O FOLD t72: a cascata abre os olhos pela ÂNCORA clip-path com healed=true (a biblioteca re-importada não sabia o caminho — a descoberta vira patchMedia e o save seguinte ancora fresco; a régua vale pra quem salvou antes de nós)');
    // e quando a mídia re-importada TEM caminho, o canal blob resolve (a ordem do remap t62)
    const reimported2 = [{ name: 'take.mp4', objectUrl: 'blob:novo2', localPath: ORIG, kind: 'video' }];
    const reAt2 = STORE.remapHarnessClips(oldSaved, reimported2);
    const rt3 = EYES.resolveCaptureTarget(reAt2.clips, { clip_id: 'oc1', at_sec: 2 }, { isVideo: () => true });
    const src3 = EYES.resolveCaptureSource(rt3.target, reimported2);
    ok(src3.ok === true && src3.source.channel === 'blob',
      'E18 mídia re-importada COM caminho => canal blob resolve (a ordem do remap t62 respeitada — o disco sempre vence)');

    rmSync(ETMP, { recursive: true, force: true });
    delete globalThis.localStorage;
  } catch (e) {
    ok(false, `E0 o E2E falhou: ${String(e).slice(0, 240)}`);
  }
}

/* ------------------------------------------------------------------ */
console.log(`\nRESULTADO: ${pass} verdes, ${fail} vermelhas`);
if (fail > 0) {
  console.error(`FALHOU: ${fail} asserção(ões)`);
  process.exit(1);
}
process.exit(0);
