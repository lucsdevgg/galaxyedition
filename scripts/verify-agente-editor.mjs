#!/usr/bin/env node
/**
 * GalaxyCut AI — [t34/P1] Verificação reproduzível do AGENTE EDITOR COMPLETO.
 *
 * PROVA DA t34 (diretriz -P4M8is4L + emendas -P4MBU2 e -P4ML--): executa a
 * lib REAL (visualTools.ts), o REGISTRY REAL (enums derivados), o planMode
 * REAL (gate t25), a PONTE REAL (harnessExportBridge) e o systemPrompt
 * REAL em Node puro, sem mocks da máquina. O líder pode reexecutar:
 *
 *     node scripts/verify-agente-editor.mjs
 *
 * CENÁRIOS CONTADOS:
 *   C1 — LIB visualTools runtime: catálogos DERIVADOS VIVOS dos arrays do
 *        motor (EX4), clamps medidos (intensity 0..2, speed 0.1..3, janela
 *        dentro do clipe, transição <= 50% do clipe), honest-fail EX2
 *        sempre com ids reais + direção, advisory de moderação, restyle
 *        PRESERVA o conteúdo da legenda (bug do placeholder apanhado aqui)
 *   C2 — REGISTRY runtime: os enums das 3 defs são EXATAMENTE os arrays da
 *        lib (deep-eq — zero cópia), descrições com contagens interpoladas,
 *        o enum mentiroso amarelao/mrbeast/clean_box MORTO, header 50
 *   C3 — GATE t25 + EXECUTOR: as 3 tools em MUTATING_TOOLS, roteamento
 *        real toolExecutor→lib por nome, L1 (veredito === explícito),
 *        zero setTimeout no território novo
 *   C4 — PONTE t32 runtime: carry effects/transitionIn/animation +
 *        zoomPct->scale (punch-in deixa de morrer na ponte), legenda
 *        atravessa como kind text SEM mídia, warnings honestos
 *   C5 — CONHECIMENTO runtime: skill grammar-de-efeitos com crédito MIT
 *        visível (régua P15) + seleção por relatedTools + systemPrompt com
 *        as 3 tools citadas e TODOS os nomes interpolados VIVOS (derivação
 *        por construção, não regex), citações da skill = ids reais
 *
 * [L1/EX1] Compila SEM --strict: a lib e a ponte usam === explícito em
 * discriminante booleano (veredito.ok !== true), nunca !x. [L2] Loader
 * resiliente: probeia os 5 rootDir que o tsc já produziu na casa.
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const req = createRequire(import.meta.url);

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

function deepEq(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Lê código-fonte do repo para as checagens de L1/derivação. */
function srcOf(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8');
}

/* ------------------------------------------------------------------ */
/* Compilação da cadeia (SEM --strict — L1/EX1)                        */
/* ------------------------------------------------------------------ */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t34verify-'));

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--resolveJsonModule',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'visualTools.ts'),
    path.join('src', 'lib', 'agent', 'toolsRegistry.ts'),
    path.join('src', 'lib', 'agent', 'planMode.ts'),
    path.join('src', 'lib', 'editor', 'harnessExportBridge.ts'),
    path.join('src', 'lib', 'agent', 'systemPrompt.ts'),
    path.join('src', 'lib', 'agent', 'skills', 'index.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* (L2) Loader resiliente — o rootDir espelha o grafo compilado: raiz comum
 * src/lib → tmp/agent + tmp/editor; com JSON no grafo a raiz sobe → as
 * variantes tmp/src/lib/*. As asserções não mudam com o lugar. */
function compiled(f) {
  const roots = [
    path.join(tmp, 'src', 'lib', 'agent'),
    path.join(tmp, 'agent'),
    path.join(tmp, 'src', 'lib', 'editor'),
    path.join(tmp, 'editor'),
    tmp,
  ];
  for (const r of roots) {
    if (fs.existsSync(path.join(r, f))) return req(path.join(r, f));
  }
  throw new Error(`[t34-verify] compilado não achado: ${f} (probei ${roots.join(' | ')})`);
}

/* Seguro de execução: worklogManager/settings tocam localStorage de forma
 * guardada — o stub dá o mesmo contrato do browser sem inventar estado. */
globalThis.localStorage = {
  _s: new Map(),
  getItem(k) { return this._s.has(k) ? this._s.get(k) : null; },
  setItem(k, v) { this._s.set(k, String(v)); },
  removeItem(k) { this._s.delete(k); },
  clear() { this._s.clear(); },
};

/* Fixture padrão da timeline (trilha 0: fala; T1: legenda) */
function mkClips() {
  return [
    { id: 'a', name: 'Fala 1', trackIndex: 0, startSec: 0, durationSec: 4, mediaUrl: 'blob:x' },
    { id: 'b', name: 'Fala 2', trackIndex: 0, startSec: 4, durationSec: 4, mediaUrl: 'blob:x' },
    { id: 'cap1', name: 'legenda', trackIndex: 2, startSec: 0, durationSec: 1.2, text: { content: 'oi mundo' } },
  ];
}

async function main() {
  const ms = compileChain();
  console.log(`[t34-verify] cadeia compilada em ${tmp} (${ms} ms, SEM --strict — L1)`);

  const V = compiled('visualTools.js');
  const ET = compiled('editor/types.js');
  const R = compiled('toolsRegistry.js');
  const PM = compiled('planMode.js');
  const B = compiled('harnessExportBridge.js');
  const SP = compiled('systemPrompt.js');
  const SK = compiled('skills/index.js');

  /* ================================================================ */
  hr('C1 — LIB visualTools: catálogos derivados VIVOS + clamps + honest-fail');
  /* ================================================================ */

  // --- derivação viva (EX4): os IDs da lib SÃO os arrays do motor ---
  assert(deepEq(V.EFFECT_IDS, ET.EFFECT_CATALOG.map((e) => e.type)), `EFFECT_IDS derivado de EFFECT_CATALOG (${V.EFFECT_IDS.length} efeitos, zero cópia)`);
  assert(deepEq(V.TRANSITION_IDS, ET.TRANSITIONS.map((t) => t.type)), `TRANSITION_IDS derivado de TRANSITIONS (${V.TRANSITION_IDS.length})`);
  assert(deepEq(V.ANIMATION_IN_IDS, ET.ANIMATIONS_IN.map((a) => a.type)), `ANIMATION_IN_IDS derivado de ANIMATIONS_IN (${V.ANIMATION_IN_IDS.length})`);
  assert(deepEq(V.CAPTION_PRESET_IDS, ET.CAPTION_PRESETS.map((p) => p.id)), `CAPTION_PRESET_IDS derivado de CAPTION_PRESETS (${V.CAPTION_PRESET_IDS.length})`);
  // [r16/C3 RE-ANCORAGEM COM CAUSA] 10 → 18 transições: as 8 do Pacote Cinema
  // (whipPan/dollyZoom/beatFreezeCut/dissolveFilm/pushUp/radial/scalePunch/
  // blurCross) entraram no TransitionType E na tabela TRANSITIONS no mesmo
  // commit — TRANSITION_IDS segue DERIVADO (a agulha :160 acima continua
  // provando a derivação dupla sem re-ancorar, a lei EX4 intacta).
  assert(V.EFFECT_IDS.length === 25 && V.TRANSITION_IDS.length === 18 && V.ANIMATION_IN_IDS.length === 18 && V.CAPTION_PRESET_IDS.length === 12, 'contagens medidas do diretriz: 25 efeitos · 18 transições (10 + 8 r16/C3) · 18 animações · 12 presets');

  // --- honest-fail EX2: clipe inexistente lista os ids REAIS ---
  const fxClipFail = V.applyClipEffect(mkClips(), { clip_id: 'zzz', effect: 'shake' });
  assert(fxClipFail.ok === false && fxClipFail.summary.includes('a, b, cap1'), 'efeito em clipe inexistente: recusa + ids reais da timeline');

  // --- honest-fail EX2: efeito fora do catálogo lista os nomes REAIS ---
  const fxFail = V.applyClipEffect(mkClips(), { clip_id: 'a', effect: 'naoexiste' });
  assert(fxFail.ok === false && fxFail.summary.includes('fora do catálogo') && fxFail.summary.includes('shake') && fxFail.summary.includes('filmGrain'), 'efeito fora do catálogo: recusa + nomes reais');

  // --- ok: efeito aplicado com clamps medidos ---
  const fxOk = V.applyClipEffect(mkClips(), { clip_id: 'a', effect: 'shake', intensity: 2.5 });
  assert(fxOk.ok === true && fxOk.clips[0].effects.length === 1 && fxOk.clips[0].effects[0].type === 'shake' && fxOk.clips[0].effects[0].intensity === 2, 'efeito ok: escreve clip.effects com intensity clamp 2.5→2');
  const fxNeg = V.applyClipEffect(mkClips(), { clip_id: 'a', effect: 'shake', intensity: -1 });
  assert(fxNeg.clips[0].effects[0].intensity === 0, 'intensity clamp -1→0 (não negativa)');
  const fxSpeed = V.applyClipEffect(mkClips(), { clip_id: 'a', effect: 'shake', speed: 5 });
  assert(fxSpeed.clips[0].effects[0].speed === 3, 'speed clamp 5→3');
  const fxNoSpeed = V.applyClipEffect(mkClips(), { clip_id: 'a', effect: 'shake' });
  assert(fxNoSpeed.clips[0].effects[0].speed === undefined, 'speed 1 (default) não serializa campo');
  const fxWin = V.applyClipEffect(mkClips(), { clip_id: 'a', effect: 'shake', start: 10, duration: 5 });
  const wStart = fxWin.clips[0].effects[0].start;
  const wDur = fxWin.clips[0].effects[0].duration;
  assert(Math.abs(wStart - 3.9) < 0.001 && Math.abs(wDur - 0.1) < 0.001, 'janela puxada pra dentro do clipe (start 10→≈3.9, duration clamp→≈0.1 no fim do clipe)');
  assert(fxOk.clips[1].effects === undefined && fxOk.clips[2].id === 'cap1', 'efeito não vaza pra outros clipes (imutável por construção)');

  // --- moderação (decisão b): tool AVISA, skill ensina ---
  let triple = mkClips();
  triple = V.applyClipEffect(triple, { clip_id: 'a', effect: 'shake' }).clips;
  triple = V.applyClipEffect(triple, { clip_id: 'a', effect: 'glow' }).clips;
  const adv = V.applyClipEffect(triple, { clip_id: 'a', effect: 'vhs' });
  assert(adv.ok === true && adv.summary.includes('ATENÇÃO') && adv.summary.includes('1-2 por clipe'), '3º efeito no mesmo clipe: advisory de moderação no summary (não recusa — papel da skill)');

  // --- transição: kind inválido explica os 2 kinds ---
  const trKind = V.applyTimelineTransition(mkClips(), { clip_id: 'b', kind: 'x' });
  assert(trKind.ok === false && trKind.summary.includes('kind="transition"') && trKind.summary.includes('kind="entrance_animation"'), 'kind inválido: os dois kinds reais no motivo');

  // --- honest-fail EX2: transição de junção exige clipe anterior ---
  const trSingle = V.applyTimelineTransition([mkClips()[0]], { clip_id: 'a', transition: 'dissolve' });
  assert(trSingle.ok === false && trSingle.summary.includes('junção') && trSingle.summary.includes('entrance_animation'), 'clipe único: regra da junção + alternativa honesta');

  // --- ok: transição na junção com duration clamp <= 50% do clipe ---
  const trOk = V.applyTimelineTransition(mkClips(), { clip_id: 'b', transition: 'dissolve', duration: 5 });
  assert(trOk.ok === true && deepEq(trOk.clips[1].transitionIn, { type: 'dissolve', duration: 2 }), 'transição ok: transitionIn com duration clamp 5s→2s (50% do clipe de 4s)');

  // --- ok: animação de entrada (kind da emenda) ---
  const anOk = V.applyTimelineTransition(mkClips(), { clip_id: 'a', kind: 'entrance_animation', animation: 'zoomIn', duration: 0.5 });
  assert(anOk.ok === true && anOk.clips[0].animation.inType === 'zoomIn' && anOk.clips[0].animation.inDuration === 0.5, 'entrance_animation ok: animation.inType + inDuration no clipe');
  const anFail = V.applyTimelineTransition(mkClips(), { clip_id: 'a', kind: 'entrance_animation', animation: 'none' });
  assert(anFail.ok === false && anFail.summary.includes('fora do catálogo'), "'none' não é animação de entrada: recusa com catálogo real");

  // --- legenda: preset fora lista os 12 reais + 'none' ---
  const capFail = V.applyCaptionPreset(mkClips(), { preset_id: 'naoexiste' });
  assert(capFail.ok === false && capFail.summary.includes(String(V.CAPTION_PRESET_IDS.length)) && capFail.summary.includes('hormozi') && capFail.summary.includes('none'), 'preset fora do catálogo: os 12 reais + none no motivo');

  // --- legenda: criação a partir de segments (convencão SubtitleDialog) ---
  const capCreate = V.applyCaptionPreset(mkClips(), { preset_id: V.CAPTION_PRESET_IDS[0], segments: [{ text: 'olá mundo', start: 0.5, end: 1.5 }] });
  const created = capCreate.clips[capCreate.clips.length - 1];
  assert(capCreate.ok === true && created.trackIndex === 2 && created.isCaption === true && created.durationSec === 1 && String(created.text.content).toLowerCase() === 'olá mundo', 'segments → clipe de legenda REAL na trilha T1 (texto + tempos + isCaption)');
  const capBadSeg = V.applyCaptionPreset(mkClips(), { preset_id: V.CAPTION_PRESET_IDS[0], segments: [{ text: '', start: 0, end: 1 }] });
  assert(capBadSeg.ok === false && capBadSeg.summary.includes('nenhum válido'), 'segments inválidos: recusa com a regra (text/start/end)');

  // --- legenda: restyle PRESERVA o conteúdo (fix do placeholder) ---
  const capRestyle = V.applyCaptionPreset(mkClips(), { preset_id: 'minimal' });
  const restyled = capRestyle.clips[2];
  assert(capRestyle.ok === true && restyled.text.content === 'oi mundo' && restyled.isCaption === true, 'restyle: estilo novo, CONTEÚDO preservado (bug do "Texto do GaláxiaCut" morto)');
  const capOverride = V.applyCaptionPreset(mkClips(), { preset_id: 'minimal', custom_style_rules: { content: 'substituído' } });
  assert(capOverride.clips[2].text.content === 'substituído', 'restyle com override explícito de content: override vence');

  // --- legenda: 'none' remove com contagem; sem legenda, honesto ---
  const capNone = V.applyCaptionPreset(mkClips(), { preset_id: 'none' });
  assert(capNone.ok === true && capNone.clips.length === 2 && capNone.summary.includes('1'), "'none' remove as legendas da T1 com contagem");
  const capEmpty = V.applyCaptionPreset([mkClips()[0]], { preset_id: 'none' });
  assert(capEmpty.ok === false && capEmpty.summary.toLowerCase().includes('não há'), "'none' sem legendas: honesto, não finge");

  /* ================================================================ */
  hr('C2 — REGISTRY: enums DERIVADOS VIVOS (deep-eq com a lib)');
  /* ================================================================ */

  const defs = R.GALAXYCUT_AI_TOOLS;
  const defEff = defs.find((t) => t.name === 'visual_apply_effect');
  const defTr = defs.find((t) => t.name === 'timeline_apply_transition');
  const defCap = defs.find((t) => t.name === 'subtitle_apply_preset');
  assert(!!defEff && !!defTr && !!defCap, 'as 3 defs existem no registry (nomes exatos da skill e do prompt)');

  assert(deepEq(defEff.parameters.properties.effect.enum, V.EFFECT_IDS), 'enum de efeitos = array DERIVADO da lib (zero cópia na mão)');
  assert(deepEq(defTr.parameters.properties.transition.enum, V.TRANSITION_IDS.filter((t) => t !== 'none')), 'enum de transições = derivado (sem none)');
  assert(deepEq(defTr.parameters.properties.animation.enum, V.ANIMATION_IN_IDS.filter((a) => a !== 'none')), 'enum de animações de entrada = derivado (sem none)');
  assert(deepEq(defCap.parameters.properties.preset_id.enum, [...V.CAPTION_PRESET_IDS, 'none']), 'enum de presets = 12 reais + none');
  assert(defEff.description.includes(`um dos ${V.EFFECT_IDS.length} efeitos`), 'descrição de efeitos com contagem INTERPOLADA (acompanha o catálogo)');
  assert(defCap.description.includes(`um dos ${V.CAPTION_PRESET_IDS.length} presets`), 'descrição de presets com contagem interpolada');
  assert(defTr.description.includes('slideLeft/slideRight') && !defTr.description.includes('slide, wipe,'), 'descrição de transições cita ids REAIS (drift slide/wipe corrigido)');

  const regSrc = srcOf(path.join('src', 'lib', 'agent', 'toolsRegistry.ts'));
  assert(!regSrc.includes("'amarelao'") && !regSrc.includes("'mrbeast'") && !regSrc.includes("'clean_box'"), "enum mentiroso morto: 'amarelao'/'mrbeast'/'clean_box' zerados no registry (o 'mrbeast_fast' do pacing é OUTRO valor, achado adjacente registrado no FEITO)");
  assert(defCap.parameters.properties.segments && deepEq(defCap.parameters.properties.segments.items.required, ['text', 'start', 'end']), 'segments documentado no registry com shape {text,start,end}');
  // [t38] header andou 49→50 (local_models_status, read-only): a prova
  // acompanha a realidade, mesma lição do fc9f41f.
  // [t60/F7b] header 50→56: o header tinha DERIVADO (50) enquanto o registry
  // real já era 52 (pós-t51) — a entrega t60 re-mede e CONSERTA o drift.
  // [t56/F7b] +timeline_audit_visual (53ª, read-only).
  // [líder/rodada14] MERGE t60×t56: contagem unificada 52 + 4 pasta + 1 audit
  // = 57 — ambas as causas em camadas, o header segue honesto pela medida.
  // [t64/F7b] 57→58: timeline_capture_frame (OS OLHOS, read-only) — header re-medido.
  assert(regSrc.includes('69 Official'), 'header do registry honesto: 69 tools pela medida ([v1.7.11/campo] 66→68: +timeline_capture_composite (o ESPELHO) +media_list (a biblioteca INTEIRA); [t71/F7b] 62→63: audio_enhance_voice; [v1.7.7/campo] 63→66: remove_clip/plan_abort/plan_skip_step — 52 reais + as 4 da pasta t60 + timeline_audit_visual da t56 + timeline_capture_frame da t64 + timeline_add_clip da t65 + as 3 de faixa da t67 + audio_enhance_voice da t71 ([t71/F7b]) — o drift 50→52 consertado no caminho) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');

  await partTwo({ V, PM, B, SP, SK });
}

async function partTwo({ V, PM, B, SP, SK }) {
  /* ================================================================ */
  hr('C3 — GATE t25 + EXECUTOR: roteamento real, L1, zero setTimeout');
  /* ================================================================ */

  assert(PM.MUTATING_TOOLS.has('visual_apply_effect') === true, 'gate t25: visual_apply_effect é mutante (bloqueada em read-only sem plano)');
  assert(PM.MUTATING_TOOLS.has('timeline_apply_transition') === true, 'gate t25: timeline_apply_transition mutante');
  assert(PM.MUTATING_TOOLS.has('subtitle_apply_preset') === true, 'gate t25: subtitle_apply_preset mutante');

  const execSrc = srcOf(path.join('src', 'lib', 'agent', 'toolExecutor.ts'));
  assert(
    execSrc.includes("runVisualTool(ctx, 'visual_apply_effect', applyClipEffect, params)") &&
    execSrc.includes("runVisualTool(ctx, 'timeline_apply_transition', applyTimelineTransition, params)") &&
    execSrc.includes("runVisualTool(ctx, 'subtitle_apply_preset', applyCaptionPreset, params)"),
    'executor: as 3 cases roteiam para a lib REAL por nome (zero teatro)'
  );
  assert(execSrc.includes('verdict.ok !== true'), 'L1: veredito booleano lido com === explícito (nunca !x — lição do merge t32)');
  const noSetTimeout = [
    path.join('src', 'lib', 'agent', 'visualTools.ts'),
    path.join('src', 'lib', 'agent', 'systemPrompt.ts'),
    path.join('src', 'lib', 'agent', 'skills', 'editorSkills.ts'),
  ].every((f) => !srcOf(f).includes('setTimeout'));
  assert(noSetTimeout, 'zero setTimeout no território do t34');

  /* ================================================================ */
  hr('C4 — PONTE t32: carry visual + zoomPct→scale + legenda SEM mídia');
  /* ================================================================ */

  const fxBridge = [{ id: 'fx_bridge', type: 'filmGrain', enabled: true, intensity: 1 }];
  const media4 = [
    { name: 'entrevista.mp4', size: 65536, type: 'video/mp4', kind: 'video', objectUrl: 'blob:p-a', durationSec: 30, width: 1920, height: 1080 },
  ];
  const clips4 = [
    {
      id: 'v1', name: 'Vídeo 1', trackIndex: 0, startSec: 0, durationSec: 6, mediaUrl: 'blob:p-a', zoomPct: 115,
      effects: fxBridge,
      transitionIn: { type: 'dissolve', duration: 0.5 },
      animation: { inType: 'zoomIn', inDuration: 0.4 },
    },
    { id: 'cap', name: 'Legenda', trackIndex: 2, startSec: 1, durationSec: 2, text: { content: 'PROVA CARRY' }, isCaption: true },
  ];
  const st = B.buildEditorState(media4, clips4, '16:9');
  const vClip = st.clips.find((c) => c.kind === 'video');
  assert(
    !!vClip && deepEq(vClip.effects, fxBridge) &&
    deepEq(vClip.transitionIn, { type: 'dissolve', duration: 0.5 }) &&
    deepEq(vClip.animation, { inType: 'zoomIn', inDuration: 0.4 }),
    'carry na ponte: effects/transitionIn/animation chegam INTEIROS no Clip do editor (o render desenha)'
  );
  assert(!!vClip && vClip.scale === 1.15, 'zoomPct 115 → scale 1.15: punch-in deixa de morrer na ponte (fix adjacente)');
  const tClip = st.clips.find((c) => c.kind === 'text');
  assert(!!tClip && tClip.isCaption === true && !!tClip.text && tClip.text.content === 'PROVA CARRY', 'legenda atravessa como kind text com conteúdo preservado');
  assert(st.warnings.length === 0, 'zero warnings: os 2 clipes entraram no motor — legenda NÃO exige mídia/blob');

  const st90 = B.buildEditorState(
    media4,
    [{ id: 'v2', name: 'V2', trackIndex: 0, startSec: 0, durationSec: 5, mediaUrl: 'blob:p-a', zoomPct: 90 }],
    '16:9',
  );
  assert(Math.abs(st90.clips.find((c) => c.kind === 'video').scale - 0.9) < 1e-9, 'zoomPct 90 vira scale 0.9 ([t67/d6b] o piso esticou pra 40 — imagem menor que o contain-fit é legítima; o neutro agora é lá embaixo)');
  const stNo = B.buildEditorState(
    media4,
    [{ id: 'v3', name: 'V3', trackIndex: 0, startSec: 0, durationSec: 5, mediaUrl: 'blob:p-a' }],
    '16:9',
  );
  assert(stNo.clips.find((c) => c.kind === 'video').scale === 1, 'sem zoomPct: scale neutro 1');

  /* ================================================================ */
  hr('C5 — CONHECIMENTO: skill com crédito + seleção runtime + systemPrompt VIVO');
  /* ================================================================ */

  const skill = SK.AGENT_SKILLS.find((s) => s.id === 'grammar-de-efeitos');
  assert(!!skill && skill.category === 'editing', 'skill grammar-de-efeitos instalada, categoria editing');
  assert(
    !!skill && ['visual_apply_effect', 'timeline_apply_transition', 'subtitle_apply_preset']
      .every((t) => skill.relatedTools.includes(t)),
    'relatedTools = as 3 tools reais (o plan puxa a skill sozinho)'
  );
  assert(
    !!skill && skill.instructions.includes('lucasgabrieldevgg/design') && skill.instructions.includes('MIT'),
    'crédito VISÍVEL da skill design do Luke (régua P15, NOTA do líder)'
  );
  assert(
    !!skill && skill.instructions.includes('DE-SLOP') && skill.instructions.includes('STUDY') && skill.instructions.includes('Tropes proibidos'),
    'camada visual da skill design: DE-SLOP/STUDY/Tropes proibidos adaptados pra edição'
  );
  const sel = SK.selectSkillsForTask('aplica um efeito de shake no clipe 2', ['visual_apply_effect']);
  assert(sel.includes('grammar-de-efeitos'), 'seleção runtime: tool planejada ativa a skill (relatedTools +5)');

  // --- citações da skill são ids REAIS dos catálogos (anti-enum-mentiroso) ---
  assert(['hormozi', 'cinema-box', 'minimal', 'amarelo'].every((p) => V.CAPTION_PRESET_IDS.includes(p)), 'presets citados na skill = ids reais');
  assert(['dissolve', 'fade', 'slideLeft', 'wipeLeft', 'zoom', 'flash', 'blurIn'].every((t) => V.TRANSITION_IDS.includes(t)), 'transições citadas na skill = ids reais');
  assert(['zoomIn', 'popIn', 'spinIn', 'typewriter'].every((a) => V.ANIMATION_IN_IDS.includes(a)), 'animações citadas na skill = ids reais');
  assert(['shake', 'glitch', 'filmGrain', 'tealOrange', 'noir', 'vhs'].every((e) => V.EFFECT_IDS.includes(e)), 'efeitos citados na skill = ids reais');

  // --- systemPrompt: 3 tools citadas + catálogos interpolados VIVOS ---
  const prompt = SP.buildSystemPrompt({ projectName: 'Prova t34' });
  assert(
    prompt.includes('visual_apply_effect') && prompt.includes('timeline_apply_transition') && prompt.includes('subtitle_apply_preset'),
    'systemPrompt: o parágrafo novo cita as 3 tools reais'
  );
  const listLine = (label) => {
    const line = prompt.split('\n').find((l) => l.startsWith(`- ${label} (`));
    if (!line) return null;
    return line
      .slice(line.indexOf(':') + 1)
      .replace(/\.$/, '')
      .split(',')
      .map((s) => s.trim());
  };
  assert(deepEq(listLine('Efeitos'), V.EFFECT_IDS), `linha de efeitos do prompt = array VIVO (${V.EFFECT_IDS.length}, ordem inclusa — derivação, não regex)`);
  assert(deepEq(listLine('Transições'), V.TRANSITION_IDS.filter((t) => t !== 'none')), 'linha de transições = array VIVO sem none');
  assert(deepEq(listLine('Animações de entrada'), V.ANIMATION_IN_IDS.filter((a) => a !== 'none')), 'linha de animações = array VIVO sem none');
  assert(deepEq(listLine('Presets de legenda'), V.CAPTION_PRESET_IDS), 'linha de presets = array VIVO (12, ordem inclusa)');
  assert(prompt.includes('Gramática de efeitos, transições e legendas'), 'prompt aponta pra skill antes de qualquer aplicação');

  // --- fonte: interpolação por join, zero cópia hardcoded ---
  const spSrc = srcOf(path.join('src', 'lib', 'agent', 'systemPrompt.ts'));
  assert(spSrc.includes('EFFECT_IDS.join') && !spSrc.includes('filmGrain'), 'systemPrompt.ts interpola por join: derivação por construção, zero lista na mão');
  const esSrc = srcOf(path.join('src', 'lib', 'agent', 'skills', 'editorSkills.ts'));
  assert(!esSrc.includes('Defja') && esSrc.includes('Defina o alvo'), 'typo adjacente corrigido: Defja→Defina — [t90/P0] a instrução virou "Defina o alvo" (o pacing é retime que honra o número; a curva por segmentos é o speed ramping)');

  /* ---------------------------------------------------------------- */
  console.log(`\n[t34-verify] ${checks} asserções, ${failures.length} falhas`);
  fs.rmSync(tmp, { recursive: true, force: true });
  if (failures.length > 0) {
    console.log('FALHAS:');
    failures.forEach((f) => console.log('  -', f));
    process.exit(1);
  }
  console.log('AGENTE EDITOR COMPLETO verificado — catálogo vivo, ponte honesta, skill com crédito.');
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
