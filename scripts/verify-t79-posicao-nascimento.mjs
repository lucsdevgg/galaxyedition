#!/usr/bin/env node
/* ------------------------------------------------------------------ */
/* [t79] verify-t79-posicao-nascimento.mjs — O CLIPE NASCE POSICIONADO. */
/* ------------------------------------------------------------------ */
/**
 * A ferida do campo (teste GTA 6, 01/11): a IA montava o frame da skill
 * Dynamic Shorts em DOIS passos por elemento — timeline_add_clip criava
 * TUDO no default e a posição só chegava com um timeline_update_clip
 * extra (que a IA esquecia → fila_posicoes do líder corrigindo na mão).
 * Pior: timeline_get_clips só reportava posição de LEGENDA — fotos,
 * personagem e motion eram invisíveis à auditoria da IA.
 *
 * A cura t79 (uma régua só, a mesma resolveCaptionPosition da t46):
 *   A — fotografia viva: registry 63 tools; add_clip com os 5 params
 *       novos (position/x/zoom_pct/volume/name); b-roll com 3; docs de
 *       x (−1..1, 0=centro) e 'bottom' (0.81) RETIFICADAS no update_clip
 *   B — add_clip NASCE POSICIONADO (executor REAL): foto '0.20' →
 *       y −0.6 + posLock; personagem 'bottom' → y 0.62; música nasce
 *       music_* volume 0.7; logo zoom 70 + x −0.4; inválida recusa
 *       ANTES de mutar (timeline intacta)
 *   C — get_clips REPORTA POSIÇÃO DE TODO CLIPE: mídia com frac_top
 *       0.2/y −0.6/locked; volume da música visível; sem posLock →
 *       locked false (honesto)
 *   D — buildBrollClip NASCE NA ZONA DE FOTOS: '0.20' trava posLock;
 *       inválida recusa sem criar; zoom_pct aplicado
 *   E — não-regressão: sem position → nasce LIVRE (t65 intacto);
 *       update_clip position '0.43' → y −0.14 (régua única); x sozinho
 *       trava posLock; posição de legenda segue no ar (t51/t46 vivos)
 *
 * Roda em Node puro contra a árvore corrente. Exit 0 = tudo verde.
 */

import { readFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

let pass = 0;
let fail = 0;
const failures = [];
function ok(cond, label) {
  if (cond) { pass++; }
  else { fail++; failures.push(label); console.error(`  ✗ ${label}`); }
}
function hr(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 66 - t.length))}`); }

/* ------------------------------------------------------------------ */
/* Compilação da cadeia (o executor REAL + a lib REAL)                  */
/* ------------------------------------------------------------------ */
const tmp = join(ROOT, '.t79verify');

function compileChain() {
  const tscLocal = join(ROOT, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    join('src', 'lib', 'agent', 'toolExecutor.ts'),
    join('src', 'lib', 'editor', 'harnessExportBridge.ts'),
  ];
  const t0 = Date.now();
  if (existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: ROOT, stdio: 'pipe', timeout: 240000 });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: ROOT, stdio: 'pipe', timeout: 240000 });
  return Date.now() - t0;
}

/* ------------------------------------------------------------------ */
/* Stubs de AMBIENTE (o contrato do navegador, antes dos requires)      */
/* ------------------------------------------------------------------ */
const lsStore = new Map();
globalThis.localStorage = {
  getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
  setItem: (k, v) => lsStore.set(k, String(v)),
  removeItem: (k) => lsStore.delete(k),
  clear: () => lsStore.clear(),
};
globalThis.window = globalThis;
let objUrlSeq = 0;
globalThis.URL.createObjectURL = (file) => `blob:node-${++objUrlSeq}`;
globalThis.URL.revokeObjectURL = () => {};

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */
async function main() {
  console.log('[t79-verify] GalaxyCut AI — O CLIPE NASCE POSICIONADO (t79)');
  const ms = compileChain();
  console.log(`[t79-verify] cadeia compilada em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  const compiled = (f) => {
    const root = existsSync(join(tmp, f)) ? tmp : join(tmp, 'agent');
    return req(join(root, f));
  };
  const executorMod = compiled('toolExecutor.js');
  const registry = compiled('toolsRegistry.js');
  const visualTools = compiled('visualTools.js');
  const planModeMod = compiled('planMode.js');
  const bridgeMod = compiled(join('editor', 'harnessExportBridge.js'));
  const createExec = executorMod.createToolExecutor;
  const planMode = planModeMod.planMode;

  /* ctx stub — o mesmo molde da t36 */
  function makeCtx(media) {
    const state = { clips: [], logs: [], addedMedia: media ?? [] };
    return {
      ctx: {
        getClips: () => state.clips,
        setClips: (c) => { state.clips = c; },
        log: (l) => { state.logs.push(l); },
        askClarification: () => {},
        openExport: () => {},
        setRemotionCode: () => {},
        addMedia: (items) => { state.addedMedia.push(...items); },
        getMediaLibrary: () => state.addedMedia,
      },
      state,
    };
  }

  const LIB = [
    { name: 'gameplay-60s.mp4', kind: 'video', durationSec: 60.1, objectUrl: 'blob:v1' },
    { name: 'gta-couple.png', kind: 'image', objectUrl: 'blob:i1' },
    { name: 'maos-no-bolso-do-casaco.png', kind: 'image', objectUrl: 'blob:i2' },
    { name: 'rockstar-logo-wide.png', kind: 'image', objectUrl: 'blob:i3' },
    { name: 'fundo-shorts-luke.mp3', kind: 'audio', durationSec: 60.0, objectUrl: 'blob:a1' },
  ];

  /* ================================================================ */
  /* A — FOTOGRAFIA VIVA: registry + docs retificadas                  */
  /* ================================================================ */
  hr('A — fotografia viva (registry e docs)');
  const tools = registry.GALAXYCUT_AI_TOOLS;
  ok(tools.length === 69, `A1 registry com EXATAMENTE 69 tools ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; 63 da t79 + [v1.7.7/campo] +3: remove_clip/plan_abort/plan_skip_step; a t79 em si seguiu só params; achei ${tools.length}) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
  const addDef = tools.find((t) => t.name === 'timeline_add_clip');
  ok(!!addDef, 'A2 timeline_add_clip existe');
  const addProps = addDef?.parameters?.properties ?? {};
  ok(!!addProps.position && /0\.02[–-]0\.98 do TOPO/.test(String(addProps.position.description)), 'A3 add_clip param position (fração do TOPO + presets)');
  ok(!!addProps.position && /'0\.20'/.test(String(addProps.position.description)), "A4 a doc ensina o exemplo '0.20' (zona alta de fotos/b-roll)");
  ok(!!addProps.x && /−1\.\.1/.test(String(addProps.x.description)) && /0 = centro/.test(String(addProps.x.description)), 'A5 add_clip param x (−1..1, 0 = centro — a doc nova)');
  ok(!!addProps.zoom_pct && /40\.\.200/.test(String(addProps.zoom_pct.description)), 'A6 add_clip param zoom_pct (40..200)');
  ok(!!addProps.volume && /0\.\.2\.0/.test(String(addProps.volume.description)), 'A7 add_clip param volume (0..2.0 — [t82/P0] 0 = MUDO: o piso 0.05 impedia a IA silenciar a cama de música no nascimento)');
  ok(!!addProps.name && /music_\*/.test(String(addProps.name.description)), 'A8 add_clip param name (contrato music_*)');
  const brollDef = tools.find((t) => t.name === 'visual_insert_broll');
  const brollProps = brollDef?.parameters?.properties ?? {};
  ok(!!brollProps.position && !!brollProps.x && !!brollProps.zoom_pct, 'A9 visual_insert_broll com position/x/zoom_pct');
  const updDef = tools.find((t) => t.name === 'timeline_update_clip');
  const updProps = updDef?.parameters?.properties ?? {};
  ok(!!updProps.x && /−1\.\.1/.test(String(updProps.x.description)) && !/0\.5 = centro/.test(String(updProps.x.description)), 'A10 update_clip doc de X RETIFICADA (era "0..1, 0.5 = centro" — mentira; agora −1..1, 0 = centro)');
  ok(!!updProps.position && /'bottom' \(0\.81 do topo/.test(String(updProps.position.description)), 'A11 update_clip doc de BOTTOM retificada (0.81 do topo, não 0.62)');
  const getDef = tools.find((t) => t.name === 'timeline_get_clips');
  ok(/TODO clipe/.test(String(getDef?.description)), 'A12 get_clips promete posição de TODO clipe (mídia inclusa)');
  // [decreto 1014b75] O FORMATO DO DONO NÃO VIAJA NO CONTRATO: a skill de
  // edição pessoal (Dynamic Shorts) fica no repo dele (galaxycut-skills);
  // o contrato ensina a RÉGUA. Nenhuma superfície servida cita o formato.
  const skillContract = readFileSync(join(ROOT, 'src/lib/agent/ponte/skill.ts'), 'utf8');
  ok(!/Dynamic Shorts|fundo-shorts-luke/.test(skillContract), 'A13 DECRETO: o contrato servido (PONTE_SKILL_MD) não carrega o nome do formato do dono — a régua sim, o formato não');
  const registrySrc = readFileSync(join(ROOT, 'src/lib/agent/toolsRegistry.ts'), 'utf8');
  ok(!/Dynamic Shorts|fundo-shorts-luke/.test(registrySrc), 'A14 DECRETO: as descrições do registry (viajam pelo schema) não carregam o nome do formato');

  /* ================================================================ */
  /* B — add_clip NASCE POSICIONADO (executor REAL)                    */
  /* ================================================================ */
  hr('B — timeline_add_clip com posição no nascimento');
  const { ctx, state } = makeCtx(LIB);
  const exec = createExec(ctx);

  // O gate t24 é REAL: mutante exige plano aprovado (a máquina de estados
  // da casa — testada à parte em verify-plan-mode com as próprias provas).
  // Aqui: um plano de montagem aprovado + deviation_reason nas chamadas de
  // prova (desvio justificado sempre executa e fica registrado — gramática
  // EX3). O objeto da prova é o NASCIMENTO POSICIONADO, não a máquina.
  const plan = await exec('plan_propose', {
    request: 'montar o frame da skill Dynamic Shorts (prova t79)',
    steps: [
      { action: 'Montar b-roll na zona de fotos', tool: 'timeline_add_clip', target: 'gta-couple.png', done_criterion: 'foto em 0.20 com posLock', params: { media_name: 'gta-couple.png', position: '0.20' } },
      { action: 'Montar personagem bottom-anchored', tool: 'timeline_add_clip', target: 'maos-no-bolso-do-casaco.png', done_criterion: 'pose em bottom', params: { media_name: 'maos-no-bolso-do-casaco.png', position: 'bottom' } },
      { action: 'Montar a cama de música', tool: 'timeline_add_clip', target: 'fundo-shorts-luke.mp3', done_criterion: 'music_* volume 0.7', params: { media_name: 'fundo-shorts-luke.mp3', volume: 0.7 } },
      { action: 'Montar logo largo no topo', tool: 'timeline_add_clip', target: 'rockstar-logo-wide.png', done_criterion: 'logo 0.12 zoom 70', params: { media_name: 'rockstar-logo-wide.png', position: '0.12' } },
      { action: 'Montar o gameplay de fundo', tool: 'timeline_add_clip', target: 'gameplay-60s.mp4', done_criterion: 'V1 contínua', params: { media_name: 'gameplay-60s.mp4' } },
      { action: 'Ajustar posição fina da foto', tool: 'timeline_update_clip', target: 'gta-couple.png', done_criterion: 'strip 0.43', params: { position: '0.43' } },
      { action: 'Ajustar x do logo', tool: 'timeline_update_clip', target: 'rockstar-logo-wide.png', done_criterion: 'x −0.6', params: { x: -0.6 } },
      { action: 'Reserva de passos da prova (a máquina segue executando)', tool: 'timeline_add_clip', target: 'gta-couple.png', done_criterion: 'n/a', params: { media_name: 'gta-couple.png' } },
      { action: 'Reserva 2', tool: 'timeline_add_clip', target: 'gta-couple.png', done_criterion: 'n/a', params: { media_name: 'gta-couple.png' } },
      { action: 'Reserva 3', tool: 'timeline_update_clip', target: 'gta-couple.png', done_criterion: 'n/a', params: {} },
    ],
  });
  ok(plan.ok === true, 'B0 plano proposto (gate t24 real — a prova atravessa a máquina da casa)');
  planMode.approve();
  const DR = { deviation_reason: 'prova t79: nascimento posicionado' };

  // B1 — foto de b-roll da skill: position '0.20' → y −0.6, posLock, x 0
  const foto = await exec('timeline_add_clip', { media_name: 'gta-couple.png', track: 'V2', start_sec: 0.6, duration_sec: 2.5, position: '0.20', ...DR });
  ok(foto.ok === true, 'B1a foto criada com position 0.20 (ok)');
  const fotoClip = state.clips.find((c) => c.name === 'gta-couple.png');
  ok(!!fotoClip && Math.abs((fotoClip.y ?? 99) - -0.6) < 0.001, `B1b y = −0.60 (centro da zona 5–35%; achei ${fotoClip?.y})`);
  ok(fotoClip?.posLock === true, 'B1c posLock travado no nascimento');
  ok((fotoClip?.x ?? 1) === 0, 'B1d x = 0 (centro) quando omitido com position');
  ok(foto.data && foto.data.position && Math.abs(foto.data.position.frac_top - 0.2) < 0.001, 'B1e o result devolve a posição aplicada (frac_top 0.2)');

  // B2 — personagem: 'bottom' → 0.81 do topo → y 0.62
  const pose = await exec('timeline_add_clip', { media_name: 'maos-no-bolso-do-casaco.png', track: 'V2', start_sec: 0, duration_sec: 20.5, position: 'bottom', ...DR });
  ok(pose.ok === true, 'B2a personagem criado com position bottom');
  const poseClip = state.clips.find((c) => c.name === 'maos-no-bolso-do-casaco.png');
  ok(!!poseClip && Math.abs((poseClip.y ?? 99) - 0.62) < 0.001, `B2b y = 0.62 (bottom-anchored, 0.81 do topo; achei ${poseClip?.y})`);
  ok(poseClip?.posLock === true, 'B2c posLock (o frame da skill nunca desgruda)');

  // B3 — música da skill: nasce music_* com volume 0.7
  const mus = await exec('timeline_add_clip', { media_name: 'fundo-shorts-luke.mp3', track: 'A1', start_sec: 0, duration_sec: 20.5, name: 'music_fundo-shorts-luke', volume: 0.7, ...DR });
  ok(mus.ok === true, 'B3a música criada em UM passo (add + name + volume)');
  const musClip = state.clips.find((c) => c.name === 'music_fundo-shorts-luke');
  ok(!!musClip, 'B3b nasceu já renomeada music_* (as tools de áudio poupam)');
  ok(Math.abs((musClip?.volume ?? 0) - 0.7) < 0.001, 'B3c volume 0.7 (≈ −3 dB — a cama da skill) desde o nascimento');

  // B4 — logo largo: zoom 70 encolhe + x desloca
  const logo = await exec('timeline_add_clip', { media_name: 'rockstar-logo-wide.png', track: 'V2', start_sec: 1.2, duration_sec: 2, position: '0.12', x: -0.4, zoom_pct: 70, ...DR });
  ok(logo.ok === true, 'B4a logo criado no topo com zoom');
  const logoClip = state.clips.find((c) => c.name === 'rockstar-logo-wide.png');
  ok(Math.abs((logoClip?.y ?? 99) - -0.76) < 0.001, 'B4b y = −0.76 (0.12 do topo — zona de UI/logo)');
  ok(Math.abs((logoClip?.x ?? 0) - -0.4) < 0.001, 'B4c x = −0.4 (deslocado à esquerda, com position)');
  ok((logoClip?.zoomPct ?? 0) === 70, 'B4d zoomPct 70 (abaixo de 100 encolhe — contain-fit)');
  ok(logoClip?.posLock === true, 'B4e posLock');

  // B5 — posição inválida: recusa que ensina ANTES de mutar
  const antes = state.clips.length;
  const invalida = await exec('timeline_add_clip', { media_name: 'gta-couple.png', track: 'V2', position: 'topo', ...DR });
  ok(invalida.ok === false && /0\.02\.\.0\.98 do TOPO/.test(String(invalida.summary)), 'B5a position inválida → recusa ensinando a régua');
  ok(state.clips.length === antes, 'B5b NADA criado com position inválida (validação antes da mutação)');

  // B6 — a recusa cita a constante da skill
  ok(/0\.20/.test(String(invalida.summary)) && /skill de estilo/.test(String(invalida.summary)), "B6 a recusa cita o exemplo '0.20' e aponta pra skill de estilo (sem nomear o formato do dono)");

  /* ================================================================ */
  /* C — get_clips REPORTA POSIÇÃO DE TODO CLIPE                       */
  /* ================================================================ */
  hr('C — timeline_get_clips enxerga posição de mídia');
  const leitura = await exec('timeline_get_clips', {});
  ok(leitura.ok === true && Array.isArray(leitura.data?.clips), 'C1 get_clips ok');
  const lidos = leitura.data?.clips ?? [];
  const fotoLida = lidos.find((c) => c.name === 'gta-couple.png');
  ok(!!fotoLida?.position, 'C2 clipe de MÍDIA agora tem position (antes só legenda tinha)');
  ok(fotoLida?.position && Math.abs(fotoLida.position.y - -0.6) < 0.001, 'C3 y −0.6 reportado');
  ok(fotoLida?.position && Math.abs(fotoLida.position.frac_top - 0.2) < 0.001, 'C4 frac_top 0.2 (a régua do param position — a IA lê na MESMA convenção que escreve)');
  ok(fotoLida?.position?.locked === true, 'C5 locked true (posLock visível)');
  const musLida = lidos.find((c) => c.name === 'music_fundo-shorts-luke');
  ok(Math.abs((musLida?.volume ?? 0) - 0.7) < 0.001, 'C6 volume 0.7 da música visível no get_clips');
  const poseLida = lidos.find((c) => c.name === 'maos-no-bolso-do-casaco.png');
  ok(poseLida?.position && Math.abs(poseLida.position.frac_top - 0.81) < 0.001, 'C7 personagem frac_top 0.81 (bottom) visível');

  /* ================================================================ */
  /* D — b-roll do stock NASCE NA ZONA (lib visualTools REAL)          */
  /* ================================================================ */
  hr('D — buildBrollClip nasce na zona de fotos');
  const VT = visualTools;
  const mediaStub = { objectUrl: 'blob:st1', kind: 'image', name: 'cidade-amanhecer.jpg' };
  const d1 = VT.buildBrollClip([], mediaStub, { start_timestamp: 3, duration: 2.5, position: '0.20' });
  ok(d1.ok === true, 'D1 b-roll com position 0.20 criado');
  const brClip = d1.clips?.[0];
  ok(!!brClip && Math.abs((brClip.y ?? 99) - -0.6) < 0.001, 'D2 y −0.6 na criação');
  ok(brClip?.posLock === true, 'D3 posLock');
  const d2 = VT.buildBrollClip([], mediaStub, { start_timestamp: 3, position: 'meio-todo' });
  ok(d2.ok === false && /0\.02[–-]0\.98/.test(String(d2.summary)), 'D4 position inválida → recusa ensinando (sem criar)');
  ok((d2.clips ?? []).length === 0, 'D5 nada criado na recusa');
  const d3 = VT.buildBrollClip([], mediaStub, { start_timestamp: 3, position: '0.20', zoom_pct: 65 });
  ok((d3.clips?.[0]?.zoomPct ?? 0) === 65, 'D6 zoom_pct 65 aplicado na criação');

  /* ================================================================ */
  /* E — não-regressão (t65/t46/t51 intactas)                          */
  /* ================================================================ */
  hr('E — não-regressão');
  // E1 — sem position: nasce LIVRE (comportamento t65 intacto)
  const livre = await exec('timeline_add_clip', { media_name: 'gameplay-60s.mp4', track: 'V1', start_sec: 0, ...DR });
  ok(livre.ok === true, 'E1a add_clip SEM position segue ok (t65 intacto)');
  const v1Clip = state.clips.find((c) => c.name === 'gameplay-60s.mp4');
  ok(v1Clip?.posLock !== true && v1Clip?.y == null, 'E1b nasce sem posLock (livre — nada mudou para quem não pediu)');

  // E2 — update_clip position '0.43' → y −0.14 (régua única, t46 viva)
  const upd = await exec('timeline_update_clip', { clip_id: fotoClip?.id, position: '0.43', ...DR });
  ok(upd.ok === true, 'E2a update_clip position 0.43 ok');
  const fotoApos = state.clips.find((c) => c.id === fotoClip?.id);
  ok(!!fotoApos && Math.abs((fotoApos.y ?? 99) - -0.14) < 0.001, `E2b y = −0.14 (a strip universal; achei ${fotoApos?.y})`);

  // E3 — x sozinho trava posLock
  const updX = await exec('timeline_update_clip', { clip_id: logoClip?.id, x: -0.6, ...DR });
  ok(updX.ok === true, 'E3a update_clip x sozinho ok');
  const logoApos = state.clips.find((c) => c.id === logoClip?.id);
  ok(Math.abs((logoApos?.x ?? 0) - -0.6) < 0.001 && logoApos?.posLock === true, 'E3b x −0.6 aplicado e travado');

  // E4 — legenda continua reportando posição no get_clips (t51/t46)
  const capId = 'cap_teste_1';
  state.clips.push({ id: capId, name: 'a rockstar', trackIndex: 2, startSec: 1.5, durationSec: 1, text: { content: 'a rockstar' }, isCaption: true, y: -0.14, x: 0, posLock: true });
  const leitura2 = await exec('timeline_get_clips', { clip_id: capId });
  const capLido = leitura2.data?.clips?.[0];
  ok(!!capLido?.position && capLido.position.y === -0.14 && capLido.position.locked === true, 'E4 legenda segue com posição no get_clips (formato anterior preservado + frac_top)');

  /* ================================================================ */
  /* F — a SEGUNDA VERDADE morre: export e prévia desenham onde a IA pôs */
  /* ================================================================ */
  hr('F — ponte de export carrega posição (mídia e motion)');
  const mediaItems = [
    { name: 'gta-couple.png', kind: 'image', objectUrl: 'blob:i1', durationSec: 4.8 },
    { name: 'trilha.mp3', kind: 'audio', objectUrl: 'blob:a1', durationSec: 60 },
  ];
  const stPos = bridgeMod.buildEditorState(mediaItems, [
    { id: 'foto', name: 'gta-couple.png', trackIndex: 1, startSec: 0, durationSec: 2.5, mediaUrl: 'blob:i1', mediaKind: 'image', x: 0, y: -0.6, posLock: true, zoomPct: 80 },
    { id: 'livre', name: 'gta-couple.png', trackIndex: 0, startSec: 5, durationSec: 2, mediaUrl: 'blob:i1', mediaKind: 'image' },
    { id: 'card', name: 'card', trackIndex: 0, startSec: 0, durationSec: 3, tsxCode: 'animation_style="glitch_pop" headline="X"', x: 0, y: -0.14, posLock: true },
  ], '9:16');
  const fotoEditor = stPos.clips.find((c) => c.id.includes('foto') || (c.kind === 'image' && c.start === 0));
  ok(!!fotoEditor, 'F1 mídia ponteada para o editor');
  ok(fotoEditor && Math.abs((fotoEditor.x ?? 99) - 0) < 0.001 && Math.abs((fotoEditor.y ?? 99) - -0.6) < 0.001, `F2 a posição ATRAVESSA: foto nasce y −0.6 no Clip do editor (antes x:0,y:0 cravados — o export desenhava no centro); achei x=${fotoEditor?.x} y=${fotoEditor?.y}`);
  ok(fotoEditor?.posLock === true, 'F3 posLock atravessa');
  ok(Math.abs((fotoEditor?.scale ?? 1) - 0.8) < 0.001, 'F4 zoom 80% continua virando scale 0.8 (não-regressão t67/d6b)');
  const livreEditor = stPos.clips.find((c) => c.start === 5);
  ok(livreEditor && (livreEditor.x ?? 0) === 0 && (livreEditor.y ?? 0) === 0 && livreEditor.posLock !== true, 'F5 mídia SEM posLock segue no centro (comportamento anterior intacto)');
  const codeEditor = stPos.clips.find((c) => c.kind === 'code');
  ok(codeEditor && Math.abs((codeEditor.y ?? 99) - -0.14) < 0.001 && codeEditor.posLock === true, 'F6 motion graphic posicionado atravessa (y −0.14)');

  // F7-F10 — wiring por FONTE (molde da casa): o render passa pos ao
  // drawCodeLayer e a PRÉVIA usa a MESMA matemática do export pra imagem.
  const renderSrc = readFileSync(join(ROOT, 'src/lib/editor/render.ts'), 'utf8');
  ok(/c\.posLock === true && Number\.isFinite\(c\.x\)/.test(renderSrc) && /\{ x: c\.x, y: c\.y \}/.test(renderSrc), 'F7 render (export) passa o pos do clipe ao drawCodeLayer');
  const codeLayerSrc = readFileSync(join(ROOT, 'src/lib/editor/codeLayer.ts'), 'utf8');
  ok(/pos\?: \{ x: number; y: number \}/.test(codeLayerSrc) && /ctx\.translate\(\(pos\.x \* W\) \/ 2, \(pos\.y \* H\) \/ 2\)/.test(codeLayerSrc), 'F8 drawCodeLayer aceita pos e translada o layer (depois do fundo full-frame)');
  const wsSrc = readFileSync(join(ROOT, 'src/components/harness/AgentHarnessWorkspace.tsx'), 'utf8');
  ok(/PREVIA ≡ EXPORT/.test(wsSrc) && /Math\.min\(w \/ cached\.naturalWidth, h \/ cached\.naturalHeight\)/.test(wsSrc) && !/cover-fit: b-roll ocupa o frame inteiro/.test(wsSrc), 'F9 prévia: imagem com a MESMA matemática do export (contain × zoom + posLock cx/cy — o cover-fit grudado morreu)');
  ok(/c\.posLock === true && typeof c\.x === 'number'/.test(wsSrc), 'F10 prévia passa o pos ao drawCodeLayer (mesmo valor do export)');

  /* ================================================================ */
  console.log(`\n[t79-verify] ${pass} provadas · ${fail} falharam`);
  if (fail > 0) {
    console.error('[t79-verify] FALHOU:');
    for (const f of failures) console.error(`  ✗ ${f}`);
    process.exit(1);
  }
  console.log('[t79-verify] RESULTADO: verde — o clipe NASCE posicionado, a IA enxerga tudo.');
}

main().catch((e) => {
  console.error('[t79-verify] erro fatal:', e);
  process.exit(1);
});
