#!/usr/bin/env node
/**
 * verify-t70-previa-canta — a prova viva da t70 (r18, A3).
 *
 * A REGRA DE OURO da R18: o dono OUVIR o que a IA montou SEM exportar —
 * a prévia é o ouvido dele. A ferida do campo (A2/t69 onda 2, veredito
 * -P5DzB4TxZUj4029q7): o AgentHarnessWorkspace tinha UM único .play() (o
 * <video> do V1) — voz/música/SFX nunca tocaram ("não to conseguindo ouvir
 * NENHUM som do app").
 *
 * Blocos:
 *   A — lib PURA (runtime compilado, DOM mockado): pool <audio> POR CLIPE ·
 *       fronteiras (imagem/código/legenda/sem-biblioteca/faixa desconhecida) ·
 *       física (expected=(t−start)×speed · rate · drift 0.6/0.08/0.03 ·
 *       janela ativa ±0.05 · guarda el.ended COM CAUSA) · ganho t48
 *       (volume × envelope ducking pela MESMA lib do export; track.muted e
 *       masterMuted zeram; audioEngine COM Cadeia) · adoção do <video> ·
 *       leaderTime · seek/pauseAll/dispose
 *   B — ESPELHO da física contra o playback.ts (as constantes e fórmulas
 *       nos DOIS lados — uma verdade só)
 *   C — wiring vivo no AgentHarnessWorkspace: relógio mestre único (líder +
 *       drift 0.25/0.015×0.12 + dt 0.1 + fim QUE PARA + guarda dur<=0) ·
 *       togglePlay (ensureContext NO GESTO, replay no fim) · seekTo →
 *       engine.seek · dispose no unmount · adoção + mute mestre · Clock A/B
 *       MORTOS (a conta ×speed errada e o walker congelante)
 *   D — fronteiras por fonte (a lib declara o que não canta) + a spec
 *       viajando com a entrega
 *   E — FRONTEIRA por refs fixas fc1fcfa..ENTREGA (território + invariantes:
 *       playback.ts/audio.ts/audioTools/harnessExportBridge/toolExecutor/
 *       toolsRegistry INTOCADOS — o molde é o molde; registry 62; ctcAlign
 *       intocada: GATILHO 2 do A.1 PROIBIDO)
 *   F — runtime vivo: registry 62 · MUTATING 21 · ponte editing 57
 *
 * Molde: verify-t68-ux-concessao (blocos + findCompiled + refs fixas).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE_REF = 'fc1fcfae2d52a5a18aad2fff33acc033dea50824'; // agZ/fase-1 na abertura da t70 (veredito -P5EXeglSKbbO0rcC8f6)
// [t70] refs fixas dos DOIS lados (a lição que o líder pagou no veredito da
// t68: 'HEAD' móvel quebra pós-merge — a fronteira é a ENTREGA, imutável).
// A âncora final do ramo troca 'HEAD' pelo SHA da entrega ANTES do push.
const ENTREGA_REF = '1c1dce5591bb760d7216dda5445dec5d22069da4';

let exitCode = 0;
let pass = 0;
let fail = 0;
const fails = [];
function ok(cond, label) {
  if (cond) {
    pass++;
  } else {
    fail++;
    fails.push(label);
    console.error(`  ✗ ${label}`);
  }
}
function hr(t) {
  console.log(`\n=== ${t} ===`);
}
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf-8');

/* ---------------------------------------------------------------- */
/* Compilação da lib pura (molde findCompiled t59/t68)               */
/* ---------------------------------------------------------------- */
const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t70verify-'));
function compile(files) {
  const args = [
    '--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom',
    '--esModuleInterop', '--skipLibCheck', '--outDir', tmp, ...files,
  ];
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe', timeout: 180000 });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe', timeout: 180000 });
}

/* ---------------------------------------------------------------- */
/* DOM mockado: o pool nasce de document.createElement('audio')      */
/* ---------------------------------------------------------------- */
const createdEls = [];
function mockEl(tag) {
  const el = {
    _tag: tag,
    src: '',
    preload: '',
    muted: false,
    paused: true,
    ended: false,
    seeking: false,
    currentTime: 0,
    playbackRate: 1,
    _plays: 0,
    _pauses: 0,
    _removedAttr: [],
    play() {
      this._plays++;
      this.paused = false;
      return Promise.resolve();
    },
    pause() {
      this._pauses++;
      this.paused = true;
    },
    removeAttribute(a) {
      this._removedAttr.push(a);
    },
  };
  createdEls.push(el);
  return el;
}

try {
  const engineSrc = read(path.join('src', 'lib', 'editor', 'harnessPreviewAudio.ts'));
  const playbackSrc = read(path.join('src', 'lib', 'editor', 'playback.ts'));
  const wsSrc = read(path.join('src', 'components', 'harness', 'AgentHarnessWorkspace.tsx'));
  const registrySrc = read(path.join('src', 'lib', 'agent', 'toolsRegistry.ts'));
  const protoSrc = read(path.join('src', 'lib', 'agent', 'ponte', 'protocol.ts'));

  /* ---------------- A — lib PURA (runtime) ---------------- */
  hr('A — lib PURA: pool por clipe + fronteiras + física + ganho t48 + adoção + relógio');
  compile([path.join('src', 'lib', 'editor', 'harnessPreviewAudio.ts')]);
  const HP = require(path.join(tmp, 'editor', 'harnessPreviewAudio.js'));
  const AT = require(path.join(tmp, 'agent', 'audioTools.js'));
  const AE = require(path.join(tmp, 'editor', 'audio.js'));

  // o audioEngine espião: a MESMA instância que o motor importa (CommonJS
  // singleton) — attach/update/dropClip/ensureContext gravados
  const aeCalls = { attach: [], update: [], drop: [], ctx: 0 };
  AE.audioEngine.attach = (key, el) => {
    aeCalls.attach.push(key);
    return null; // Node não tem AudioContext — a cadeia real é do browser
  };
  AE.audioEngine.update = (key, opts) => {
    aeCalls.update.push({ key, ...opts });
  };
  AE.audioEngine.dropClip = (key) => {
    aeCalls.drop.push(key);
  };
  AE.audioEngine.ensureContext = () => {
    aeCalls.ctx++;
    return {};
  };

  global.document = { createElement: (tag) => mockEl(tag) };

  const TRK = (over) => ({ id: 'X', kind: 'audio', label: 'X', ...over });
  const tracks = [
    { id: 'V1', kind: 'video', label: 'V1' }, // 0
    { id: 'V2', kind: 'video', label: 'V2' }, // 1
    { id: 'T1', kind: 'text', label: 'T1' }, // 2
    TRK({ id: 'A1' }), // 3 — voz
    TRK({ id: 'A2' }), // 4 — música
  ];
  const kinds = new Map([
    ['blob:voz', 'audio'],
    ['blob:musica', 'audio'],
    ['blob:sfx', 'audio'],
    ['blob:video', 'video'],
    ['blob:broll', 'video'],
    ['blob:img', 'image'],
  ]);
  const created = () => createdEls;
  const latestEl = (src) => {
    const els = created().filter((e) => e._tag === 'audio' && e.src === src);
    return els.length ? els[els.length - 1] : undefined;
  };

  const ducking = { intervals: [{ s: 12, e: 15 }], gainDb: -14, attackMs: 10, releaseMs: 200, source: 'vad' };
  const clips = [
    { id: 'c-voz', name: 'voz', trackIndex: 3, startSec: 0, durationSec: 10, mediaUrl: 'blob:voz', volume: 1 },
    { id: 'c-mus', name: 'musica', trackIndex: 4, startSec: 10, durationSec: 10, mediaUrl: 'blob:musica', volume: 0.5, speed: 2, ducking },
    { id: 'c-vid', name: 'video', trackIndex: 0, startSec: 0, durationSec: 10, mediaUrl: 'blob:video', volume: 0.8 },
    { id: 'c-img', name: 'broll', trackIndex: 1, startSec: 0, durationSec: 5, mediaUrl: 'blob:img' },
    { id: 'c-code', name: 'mg', trackIndex: 1, startSec: 5, durationSec: 5, tsxCode: '<X/>' },
    { id: 'c-cap', name: 'legenda', trackIndex: 2, startSec: 0, durationSec: 5, text: { body: 'oi' } },
    { id: 'c-fora', name: 'sem-biblioteca', trackIndex: 3, startSec: 20, durationSec: 5, mediaUrl: 'blob:fantasma' },
    { id: 'c-unk', name: 'faixa-desconhecida', trackIndex: 99, startSec: 0, durationSec: 5, mediaUrl: 'blob:sfx' },
  ];
  const mkState = (over) => ({
    clips,
    tracks,
    mediaKinds: kinds,
    masterMuted: false,
    videoEl: null,
    videoClipId: null,
    ...over,
  });

  const eng = new HP.HarnessPreviewEngine();

  // A1 — o pool nasce: <audio> POR CLIPE portador de som (voz + música; o
  // clipe de vídeo adotado NÃO ganha <audio> gêmeo — ele tem o <video>)
  const vidEl = mockEl('video');
  eng.sync(3, false, mkState({ videoEl: vidEl, videoClipId: 'c-vid' }));
  const audioEls = createdEls.filter((e) => e._tag === 'audio');
  ok(audioEls.length === 2, `A1 pool <audio> POR CLIPE: 2 elementos (voz + música), achou ${audioEls.length}`);

  // A2 — fronteiras: imagem/código/legenda/sem-biblioteca/faixa desconhecida NÃO cantam
  ok(
    !createdEls.some((e) => e.src === 'blob:img' || e.src === 'blob:fantasma' || e.src === 'blob:sfx'),
    'A2 fronteiras: NENHUM elemento nasceu pra imagem/sem-biblioteca/faixa-desconhecida (espelho da ponte t32)',
  );
  ok(HP.clipBearsSound({ mediaUrl: 'blob:img' }, mkState({})).bears === false, 'A2 imagem não porta som');
  ok(HP.clipBearsSound({ mediaUrl: 'blob:voz', tsxCode: 'x' }, mkState({})).bears === false, 'A2 clipe de CÓDIGO é mudo por natureza (ponte: volume 0)');
  ok(HP.clipBearsSound({ mediaUrl: 'blob:voz', isCaption: true }, mkState({})).bears === false, 'A2 legenda é muda por natureza');
  ok(HP.clipBearsSound({ mediaUrl: 'blob:fantasma' }, mkState({})).bears === false, 'A2 sem mídia na biblioteca NÃO canta (o export avisa, a prévia cala)');
  ok(HP.clipBearsSound({ mediaUrl: 'blob:voz' }, mkState({})).bears === true, 'A2 clipe de áudio com biblioteca PORTA som');
  ok(HP.clipBearsSound({ mediaUrl: 'blob:video' }, mkState({})).bears === true, 'A2 clipe de VÍDEO porta som (embutido)');

  // A3 — física de tempo: expected=(t−start)×speed · rate=clamp(speed) · play no ativo
  const vozEl = createdEls.find((e) => e._tag === 'audio' && e.src === 'blob:voz');
  const musEl = createdEls.find((e) => e._tag === 'audio' && e.src === 'blob:musica');
  ok(!!vozEl && !!musEl, 'A3 os elementos do pool existem (voz + música)');
  eng.sync(1, true, mkState({ videoEl: vidEl, videoClipId: 'c-vid' }));
  ok(vozEl._plays >= 1 && vozEl.paused === false, 'A3 clipe ativo TOCANDO (play() no ativo)');
  ok(vozEl.playbackRate === 1, 'A3 rate nominal 1 (speed ausente)');
  ok(vidEl._plays >= 1 && vidEl.paused === false, 'A3 o <video> ADOTADO também toca (a adoção não é decorativa)');
  // speed: música começa em 10s; aos t=11 com speed 2 → expected=(11−10)×2=2
  musEl.currentTime = 0;
  eng.sync(11, true, mkState({ videoEl: vidEl, videoClipId: 'c-vid' }));
  ok(Math.abs(musEl.currentTime - 2) < 1e-9, `A3 expected=(t−start)×speed: música com speed 2 em t=11 → seek pro arquivo em 2s (achou ${musEl.currentTime})`);

  // A4 — drift: > 0.6 salto duro (o elemento se perdeu, o seek ressincroniza)
  musEl.paused = false; // já tocando
  musEl.currentTime = 9; // esperado ~2, drift 7 → salto duro
  eng.sync(11, true, mkState({ videoEl: vidEl, videoClipId: 'c-vid' }));
  ok(Math.abs(musEl.currentTime - 2) < 1e-9, 'A4 drift > 0.6 → seek duro (constante do playback.ts)');

  // A5 — drift suave: > 0.08 micro-ajuste de rate ×0.98/1.02
  musEl.currentTime = 2.1; // drift +0.1 → rate ×0.98 (mais devagar pra voltar)
  musEl.playbackRate = 2;
  eng.sync(11, true, mkState({ videoEl: vidEl, videoClipId: 'c-vid' }));
  ok(Math.abs(musEl.playbackRate - 2 * 0.98) < 0.006, `A5 drift > 0.08 → micro-ajuste ×0.98 (achou ${musEl.playbackRate})`);

  // A6 — guarda el.ended COM CAUSA (speed>1 consome o arquivo antes do fim)
  const sfxClips = [{ id: 'c-sfx', name: 'sfx', trackIndex: 4, startSec: 0, durationSec: 10, mediaUrl: 'blob:sfx', speed: 2 }];
  eng.sync(0, true, mkState({ clips: sfxClips }));
  const sfxEl = createdEls.find((e) => e._tag === 'audio' && e.src === 'blob:sfx');
  ok(!!sfxEl && sfxEl._plays >= 1, 'A6 o SFX tocou (a faixa A3/T2 da skill do dono canta)');
  const playsAntes = sfxEl._plays;
  sfxEl.ended = true;
  sfxEl.paused = true;
  eng.sync(3, true, mkState({ clips: sfxClips }));
  ok(sfxEl._plays === playsAntes, 'A6 el.ended → SEM re-play (o arquivo acabou, a timeline segue — sem isso o play() em ended reinicia em loop)');

  // A7 — ganho t48: volume × envelope de ducking pela MESMA lib do export
  aeCalls.update.length = 0;
  eng.sync(13, true, mkState({ videoEl: null, videoClipId: null })); // t=13: no meio da fala do ducking (12..15)
  const pts = AT.buildClipEnvelope({ startSec: 10, durationSec: 10, ducking });
  const esperado = 0.5 * AT.evalGainPoints(pts, 13 - 10);
  const upd = aeCalls.update.find((u) => u.key === 'c-mus');
  ok(!!upd && Math.abs(upd.gain - esperado) < 1e-9, `A7 ganho t48 = volume × evalGainPoints (o MESMO polígono do export): esperado ${esperado.toFixed(4)}, achou ${upd ? upd.gain.toFixed(4) : 'nada'}`);
  ok(upd && upd.enhance === false, 'A7 enhance bypass (HarnessClip não tem enhance — a cadeia fica neutra)');
  // t=17: fora da fala → envelope 1 → ganho = volume
  aeCalls.update.length = 0;
  eng.sync(17, true, mkState({ videoEl: null, videoClipId: null }));
  const upd17 = aeCalls.update.find((u) => u.key === 'c-mus');
  ok(!!upd17 && Math.abs(upd17.gain - 0.5) < 1e-9, 'A7 fora da fala o ducking solta (ganho = volume puro)');
  // track muted → 0
  aeCalls.update.length = 0;
  const tracksMuted = tracks.map((t, i) => (i === 4 ? { ...t, muted: true } : t));
  eng.sync(13, true, mkState({ tracks: tracksMuted, videoEl: null, videoClipId: null }));
  const updM = aeCalls.update.find((u) => u.key === 'c-mus');
  ok(!!updM && updM.gain === 0, 'A7 track.muted → ganho 0 (a barra da t67 manda no ouvido)');
  // master muted → 0 + elemento mudo
  aeCalls.update.length = 0;
  eng.sync(13, true, mkState({ masterMuted: true, videoEl: null, videoClipId: null }));
  const updMM = aeCalls.update.find((u) => u.key === 'c-mus');
  const musElM = latestEl('blob:musica');
  ok(!!updMM && updMM.gain === 0 && musElM.muted === true, 'A7 mute MESTRE: ganho 0 E elemento mudo (o caminho que funciona mesmo sem WebAudio)');
  // o ganho do <video> adotado também é t48 (o volume REAL do clipe de vídeo manda)
  aeCalls.update.length = 0;
  eng.sync(5, true, mkState({ videoEl: vidEl, videoClipId: 'c-vid' }));
  const updV = aeCalls.update.find((u) => u.key === 'c-vid');
  ok(!!updV && Math.abs(updV.gain - 0.8) < 1e-9, 'A7 o <video> adotado ganha o MESMO regime t48 (volume 0.8 do clipe — o volume REAL manda)');

  // A8 — inativo → pausa (passou do fim do clipe, o som para)
  const vozEl8 = latestEl('blob:voz');
  vozEl8.paused = false;
  eng.sync(11, true, mkState({ videoEl: vidEl, videoClipId: 'c-vid' }));
  ok(vozEl8.paused === true, 'A8 clipe inativo → pausado (o som dele não vaza além do clipe)');

  // A9 — pool morre com o clipe: saiu da timeline → pause + src removido + dropClip
  const dropsAntes = aeCalls.drop.length;
  const musEl9 = latestEl('blob:musica');
  eng.sync(3, false, mkState({ clips: [clips[0]], videoEl: null, videoClipId: null }));
  ok(aeCalls.drop.includes('c-mus') && aeCalls.drop.length > dropsAntes, 'A9 clipe saiu → dropClip no audioEngine');
  ok(musEl9._removedAttr.includes('src'), 'A9 o elemento morto solta o src (molde syncPool do playback.ts)');

  // A10 — leaderTime: o relógio trava no hardware de som
  const leadClips = [{ id: 'c-voz2', name: 'voz', trackIndex: 3, startSec: 5, durationSec: 10, mediaUrl: 'blob:voz', speed: 2 }];
  const st2 = mkState({ clips: leadClips });
  eng.sync(6, true, st2);
  const leadEl = latestEl('blob:voz');
  leadEl.currentTime = 2; // elT = 5 + 2/2 = 6
  leadEl.paused = false;
  leadEl.ended = false;
  ok(Math.abs((eng.leaderTime(6, st2) ?? -99) - 6) < 1e-9, 'A10 leaderTime = start + currentTime/speed (a DIVISÃO do playback.ts:114)');
  leadEl.paused = true;
  ok(eng.leaderTime(6, st2) === null, 'A10 elemento pausado não lidera');
  leadEl.paused = false;
  leadEl.seeking = true;
  ok(eng.leaderTime(6, st2) === null, 'A10 elemento seekando não lidera');
  leadEl.seeking = false;
  ok(eng.leaderTime(6.9, st2) === null, 'A10 líder fora da janela ±0.5 é rejeitado');

  // A11 — seek: reposiciona TODO ativo (não só o <video>)
  const seekClips = [
    { id: 'c-a', name: 'a', trackIndex: 3, startSec: 0, durationSec: 10, mediaUrl: 'blob:voz' },
    { id: 'c-b', name: 'b', trackIndex: 4, startSec: 0, durationSec: 10, mediaUrl: 'blob:musica' },
  ];
  const st3 = mkState({ clips: seekClips });
  eng.sync(0, false, st3);
  const ea = latestEl('blob:voz');
  const eb = latestEl('blob:musica');
  eng.seek(4, st3);
  ok(Math.abs(ea.currentTime - 4) < 1e-9 && Math.abs(eb.currentTime - 4) < 1e-9, 'A11 seek reposiciona TODO clipe ativo (a seta manda na prévia inteira)');

  // A12 — play(): o unlock do WebAudio acontece NO GESTO
  const ctxAntes = aeCalls.ctx;
  eng.play(0, st3);
  ok(aeCalls.ctx === ctxAntes + 1, 'A12 engine.play() chama ensureContext (o unlock é do gesto do usuário — molde play() do editor)');

  // A13 — pauseAll + dispose
  eng.pauseAll(st3);
  ok(ea.paused === true && eb.paused === true, 'A13 pauseAll pausa o pool');
  eng.dispose();
  ok(ea._removedAttr.includes('src') && eb._removedAttr.includes('src'), 'A13 dispose solta os src (o motor morre com o workspace)');

  /* ---------------- B — ESPELHO contra o playback.ts ---------------- */
  hr('B — ESPELHO da física contra o playback.ts (uma verdade só)');
  {
    const c1 = [
      ['0.6', /0\.6/, 'drift duro 0.6'],
      ['0.08', /0\.08/, 'drift suave 0.08'],
      ['0.03', /0\.03/, 'nominal 0.03'],
      ['0.02', /0\.02/, 'seek pausado 0.02'],
      ['0.0625', /0\.0625/, 'rate piso 0.0625'],
      ['16', /Math\.min\(16/, 'rate teto 16'],
      ['0.98', /0\.98/, 'micro-ajuste 0.98'],
      ['1.02', /1\.02/, 'micro-ajuste 1.02'],
      ['0.005', /0\.005/, 'épsilon de rate 0.005'],
      ['0.05', /0\.05/, 'janela ativa 0.05'],
    ];
    for (const [k, re, label] of c1) {
      ok(re.test(playbackSrc), `B ${label} existe no playback.ts`);
      ok(re.test(engineSrc), `B ${label} ESPELHADO no motor da prévia`);
    }
    // fórmulas: o espelho das contas (não só das constantes)
    ok(/\(t - c\.startSec\) \* speedOf\(c\)/.test(engineSrc), 'B expected = (t − startSec) × speed (a fórmula do syncMedia)');
    ok(/clip\.inPoint \+ \(t - clip\.start\) \* \(clip\.speed \|\| 1\)/.test(playbackSrc), 'B a origem: playback.ts expected = inPoint + (t − start) × speed');
    ok(/c\.startSec \+ \(el\.currentTime - inPoint\) \/ speedOf\(c\)/.test(engineSrc), 'B leaderTime = start + (currentTime − inPoint) / speed (a DIVISÃO do playback.ts:114; [t90/P0] o inPoint deixou de ser 0)');
    ok(/clip\.start \+ \(el\.currentTime - clip\.inPoint\) \/ \(clip\.speed \|\| 1\)/.test(playbackSrc), 'B a origem: playback.ts elT com DIVISÃO de speed');
    ok(/Math\.max\(0, c\.volume \?\? 1\) \* evalGainPoints\(duckPts, t - c\.startSec\)/.test(engineSrc.replace(/\s+/g, ' ')), 'B ganho = (volume ?? 1) × evalGainPoints(duckPts, t − start) — o t48');
    ok(/c\.volume \* evalGainPoints\(duckPts, t - c\.start\)/.test(playbackSrc.replace(/\s+/g, ' ')), 'B a origem: playback.ts volume × evalGainPoints');
    ok(/audioEngine\.update\(key, \{ gain: eff, enhance/.test(engineSrc), 'B o ganho vai pela MESMA cadeia audioEngine do editor');
    ok(/buildClipEnvelope/.test(engineSrc) && /buildClipEnvelope/.test(playbackSrc), 'B o envelope é a MESMA lib do export nos dois lados (preview≡export por construção)');
    // a diferença declarada: a guarda ended (causa na spec)
    ok(/el\.ended/.test(engineSrc), 'B a guarda el.ended existe (diferença DECLARADA: speed>1 no mundo harness)');
  }

  /* ---------------- C — wiring vivo no workspace ---------------- */
  hr('C — wiring vivo: relógio mestre único + toggle + seek + dispose + adoção');
  {
    ok(/HarnessPreviewEngine/.test(wsSrc), 'C1 o motor está importado no workspace');
    ok(/previewEngineRef\.current = new HarnessPreviewEngine\(\)/.test(wsSrc), 'C1 o motor nasce no workspace (um por sessão)');
    ok(/useEffect\(\(\) => \(\) => previewEngineRef\.current\?\.dispose\(\), \[\]\)/.test(wsSrc), 'C1 dispose no unmount (o motor morre com o workspace)');
    // relógio mestre
    ok(/eng\.leaderTime\(timeRef\.current, state\)/.test(wsSrc), 'C2 relógio mestre consulta o líder (o hardware de som manda)');
    ok(/Math\.abs\(drift\) > 0\.25/.test(wsSrc) && /drift \* 0\.12/.test(wsSrc) && /0\.015/.test(wsSrc), 'C2 drift do relógio: >0.25 salta · >0.015 corrige ×0.12 (constantes do playback.ts)');
    ok(/Math\.min\(0\.1, \(now - last\) \/ 1000\)/.test(wsSrc), 'C2 dt com teto 0.1s (molde startLoop)');
    ok(/finalT >= dur/.test(wsSrc) && /setIsPlaying\(false\)/.test(wsSrc), 'C2 o fim PARA no fim (morre o wrap-a-zero do walker)');
    ok(/dur <= 0/.test(wsSrc), 'C2 guarda honesta: timeline esvaziada no play → para');
    ok(/eng\.sync\(timeRef\.current, true, state\)/.test(wsSrc) && /eng\.sync\(timeRef\.current, false, state\)/.test(wsSrc), 'C2 o motor sync em TODO frame (tocando E pausado — a prévia obedece à seta parada)');
    // toggle/seek
    ok(/eng\?\.play\(from, \{ \.\.\.previewStateRef\.current, videoEl: videoRef\.current \}\)/.test(wsSrc), 'C3 togglePlay chama engine.play (ensureContext NO GESTO — o unlock do WebAudio é do usuário)');
    ok(/timeRef\.current >= dur - 0\.01 \? 0 : timeRef\.current/.test(wsSrc), 'C3 replay do início quando está no fim (molde play do editor)');
    ok(/eng\?\.pauseAll\(/.test(wsSrc), 'C3 pause pausa TUDO (pool + <video> adotado)');
    ok(/previewEngineRef\.current\?\.seek\(clamped, \{/.test(wsSrc), 'C3 seekTo → engine.seek (a prévia INTEIRA obedece à seta)');
    // adoção + mute mestre + kind da biblioteca
    ok(/videoClipId: activeVideoClip\?\.id \?\? null/.test(wsSrc), 'C4 o <video> é ADOTADO pelo motor (vínculo pelo clipe ativo)');
    ok(/masterMuted: muted/.test(wsSrc), 'C4 o mute da UI vira mute MESTRE da prévia');
    ok(/item\.kind === 'image' \? 'image' : item\.kind === 'audio' \? 'audio' : 'video'/.test(wsSrc), 'C4 kind pela VERDADE da biblioteca (o MESMO critério da ponte t32)');
    // Clock A/B mortos
    ok(!/clip\.startSec \+ v\.currentTime \* \(clip\.speed \|\| 1\)/.test(wsSrc), 'C5 Clock A MORTO (a conta ×speed que multiplicava onde o playback.ts:114 divide)');
    ok(!/if \(!videoRef\.current && isPlaying\)/.test(wsSrc), 'C5 Clock B MORTO (o walker que só nascia com <video> desmontado — e congelava a prévia)');
    ok(!/onEnded=|onPause=\{|onPlay=\{/.test(wsSrc), 'C5 o <video> sem handlers de estado (o estado é a verdade, o sync enforce — molde do editor)');
  }

  /* ---------------- D — fronteiras por fonte ---------------- */
  hr('D — fronteiras: a lib declara o que não canta + a spec viaja');
  {
    ok(/export function clipBearsSound/.test(engineSrc), 'D1 clipBearsSound exportada (a fronteira é API, não acaso)');
    ok(/isCodeClip\(c\) \|\| isCaptionClip\(c\)/.test(engineSrc.replace(/\s+/g, ' ')), 'D1 código/legenda mudos por natureza');
    ok(/s\.mediaKinds\.get\(c\.mediaUrl\)/.test(engineSrc), 'D1 kind pela biblioteca (nunca palpite do clipe)');
    ok(/kind === "image"|"kind === 'image'/.test(engineSrc), 'D1 imagem não porta som');
    ok(/trackDefFor\(c, s\.tracks\)/.test(engineSrc) && /if \(!track\) continue;/.test(engineSrc), 'D1 faixa desconhecida cala (espelho do warning honesto da ponte)');
    const spec = read(path.join('docs', 'spec-t70-previa-canta.md'));
    ok(/A PRÉVIA CANTA/.test(spec), 'D2 a spec viaja com a entrega (molde r16/t65/t67)');
    ok(/inPoint` REAL|inPoint REAL/.test(spec) && /el\.ended/.test(spec), 'D2 as DIFERENÇAS do editor estão declaradas com causa na spec ([t90/P0] o inPoint = 0 morreu — a spec diz a verdade nova)');
    ok(/RÉGUA DE OURO|regra de ouro/i.test(spec), 'D2 a régua de ouro da R18 documentada (o dono OUVIR sem exportar)');
  }

  /* ---------------- E — FRONTEIRA por refs fixas ---------------- */
  hr('E — FRONTEIRA por refs fixas (território declarado + invariantes)');
  {
    const changed = execFileSync('git', ['diff', '--name-only', `${BASE_REF}..${ENTREGA_REF}`], { cwd: repoRoot })
      .toString()
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const esperados = new Set([
      '.gitignore', // whitelist do verify novo (a régua da casa: /scripts/* + allowlist)
      'docs/spec-t70-previa-canta.md',
      'src/lib/editor/harnessPreviewAudio.ts',
      'src/components/harness/AgentHarnessWorkspace.tsx',
      'scripts/verify-t70-previa-canta.mjs',
      'README.md',
    ]);
    const fora = changed.filter((f) => !esperados.has(f));
    ok(fora.length === 0, `E1 fronteira: só o território declarado (fora da lista: ${fora.join(', ') || 'nenhum'})`);
    for (const f of esperados) ok(changed.includes(f), `E1 presente: ${f}`);

    // E2 — invariantes: o MOLDE intocado (a t70 espelha, não invade)
    for (const f of ['src/lib/editor/playback.ts', 'src/lib/editor/audio.ts', 'src/lib/agent/audioTools.ts', 'src/lib/editor/harnessExportBridge.ts', 'src/lib/agent/toolExecutor.ts', 'src/lib/agent/toolsRegistry.ts']) {
      const d = execFileSync('git', ['diff', `${BASE_REF}..${ENTREGA_REF}`, '--', f], { cwd: repoRoot }).toString();
      ok(d.trim() === '', `E2 ${f} INTOCADO (o molde é o molde — a t70 espelha a física, não a reescreve)`);
    }
    const pkgDiff = execFileSync('git', ['diff', `${BASE_REF}..${ENTREGA_REF}`, '--', 'package.json'], { cwd: repoRoot }).toString();
    ok(pkgDiff.trim() === '', 'E2 package.json byte-idêntico (zero dependência nova)');
    const ctcDiff = execFileSync('git', ['diff', `${BASE_REF}..${ENTREGA_REF}`, '--', 'src/lib/editor/ctcAlign.ts'], { cwd: repoRoot }).toString();
    ok(ctcDiff.trim() === '', 'E2 ctcAlign.ts INTOCIDA (GATILHO 2 do A.1 PROIBIDO até o G1 sustentar no corpus real)');
  }

  /* ---------------- F — runtime vivo ---------------- */
  hr('F — runtime vivo: registry 63 · MUTATING 21 · ponte 58 (pós-merge t71)');
  {
    const names = registrySrc.match(/name: '([a-z_0-9]+)'/g) || [];
    // [merge-líder/t71] re-ancoragem COM CAUSA: 62→63 porque a t71 (A1) mergeou
    // DEPOIS — a audio_enhance_voice NASCEU (a agulha que esta prova previa:
    // "a próxima é a audio_enhance_voice da t71 do A1"). A t70 em si é camada
    // de engine/UI: ZERO tool nova dela.
    ok(names.length === 69, `F1 registry com EXATAMENTE 69 tools ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; [v1.7.7/campo] +3) (62 da base t70 + audio_enhance_voice da t71 mergeada depois — a t70 em si: ZERO tool nova); achou ${names.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
    // MUTATING vive no planMode (Set) — contado no lugar certo
    const planSrc = read(path.join('src', 'lib', 'agent', 'planMode.ts'));
    const setStart = planSrc.indexOf('export const MUTATING_TOOLS');
    const mset = planSrc.slice(setStart, planSrc.indexOf(']);', setStart));
    const mutatingCount = (mset.match(/'[a-z_0-9]+'/g) || []).length;
    ok(mutatingCount === 22, `F2 MUTATING_TOOLS 22 (21 + [v1.7.7/campo] timeline_remove_clip); contado ${mutatingCount}`);
    // a derivação VIVA da ponte compilada (molde G1-G5 da t67)
    const PTMP = path.join(repoRoot, '.t70verify-ponte');
    fs.rmSync(PTMP, { recursive: true, force: true });
    fs.mkdirSync(PTMP, { recursive: true });
    try {
      execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
        '--moduleResolution', 'node', '--lib', 'es2020,dom', '--esModuleInterop',
        '--skipLibCheck', '--outDir', PTMP,
        'src/lib/agent/ponte/protocol.ts', 'src/lib/agent/toolsRegistry.ts',
        'src/lib/agent/projectContextBuilder.ts', 'src/lib/agent/autonomiaGuard.ts'],
        { cwd: repoRoot, stdio: 'pipe', timeout: 180000 });
      const PROTO = require(path.join(PTMP, 'agent', 'ponte', 'protocol.js'));
      const R = require(path.join(PTMP, 'agent', 'toolsRegistry.js'));
      ok(Array.isArray(R.GALAXYCUT_AI_TOOLS) && R.GALAXYCUT_AI_TOOLS.length === 69, `F3 registry VIVO com 69 (runtime ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list;  — 63 + [v1.7.7/campo] +3 do campo); achou ${R.GALAXYCUT_AI_TOOLS.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
      // [merge-líder/t71] re-ancoragem COM CAUSA: 57→58 (a audio_enhance_voice
      // entrou na ponte por derivação viva na t71, mergeada depois desta prova)
      ok(Array.isArray(PROTO.PONTE_EDITING_ACTIONS) && PROTO.PONTE_EDITING_ACTIONS.length === 64, `F4 PONTE_EDITING_ACTIONS 64 ([v1.7.11/campo] 61→63: +timeline_capture_composite +media_list (a derivação viva seguiu a t71 mergeada depois); contado ${PROTO.PONTE_EDITING_ACTIONS.length} [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)`);
      ok(Array.isArray(PROTO.PONTE_FORBIDDEN_TOOLS) && PROTO.PONTE_FORBIDDEN_TOOLS.length === 5, 'F4 FORBIDDEN segue 5 (fronteira da ponte intacta)');
    } finally {
      fs.rmSync(PTMP, { recursive: true, force: true });
    }
    ok(!/t70|previa|harnessPreview/i.test(registrySrc), 'F5 o registry NEM SABE que a prévia existe (a cascata F7b das irmãs fica intocada)');
  }

  console.log(`\n──── RESULTADO: ${pass} ✓ · ${fail} ✗ ────`);
  if (fail > 0) {
    console.error('FALHOU:');
    fails.forEach((f) => console.error(`  ✗ ${f}`));
    exitCode = 1;
  }
} finally {
  // [t70] o exit vem DEPOIS do finally — a lição t48 da casa (process.exit
  // dentro do try pula a limpeza e o tmp compilado vira lixo de eslint na
  // árvore do líder). O finally roda SEMPRE; o exit espera ele terminar.
  fs.rmSync(tmp, { recursive: true, force: true });
  delete global.document;
}
if (exitCode) process.exit(exitCode);
