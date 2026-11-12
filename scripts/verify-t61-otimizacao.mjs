#!/usr/bin/env node
/**
 * GalaxyCut AI — [t61] Prova da REVISÃO DE OTIMIZAÇÃO (bugs 3+4 + ponte viva).
 *
 * O dogfood do dono (v1.5.7, relatos do líder): BUG 3 — enfileirar
 * subtitle_generate_word_sync congelava a ponte INTEIRA (lastId parado,
 * comandos órfãos, ping sem resposta, app fechado na mão — 3 repros) porque
 * o loop do host aguardava o turno SEM TETO e a transcrição não tinha
 * supervisão de vida. BUG 4 — audio_normalize_loudness dizia "Nenhum clipe
 * com voz" na MESMA timeline em que o ducking achava 9 trechos de fala: os
 * clipes da biblioteca nascem SEM mediaKind e a régua '=== video' era morta.
 *
 *     node scripts/verify-t61-otimizacao.mjs
 *
 * CENÁRIOS:
 *   C1 — DISPATCH POLICY REAL (lib compilada em Node): decideDispatch puro —
 *        meta (ping/status/context) servido NA HORA mesmo com turno pesado
 *        em voo (o E2E do líder: ping DURANTE a transcrição); sem turno em
 *        voo → heavy-execute; reentrega do MESMO id (lease) → pulada;
 *        pesado concorrente → recusa honesta que ensina o reenvio.
 *   C2 — TETO DO TURNO REAL (relógio de verdade, curto): turno que NUNCA
 *        vence → payload {ok:false} honesto com o texto que ensina (o loop
 *        segue vivo); turno que vence antes do teto → payload REAL passa
 *        INTACTO; turno que REJEITA (fora do contrato) → payload honesto,
 *        nunca vaza rejeição pra fora.
 *   C3 — RÉGUA DE PORTADOR DE VOZ (bug 4) REAL: clip SEM mediaKind +
 *        arquivo video.mp4 registrado (o caso EXATO do clip_1 do dono) →
 *        portador de voz; b-roll com mediaKind 'video' → portador; IMAGEM
 *        → nunca; voz-over de áudio sem kind → portador; music_/sfx_
 *        poupados; sem arquivo em memória → false honesto.
 *   C4 — SUBTITLES SUPERVISIONADA (bug 3): TRANSCRIBE_TIMEOUT_MS=120s e
 *        DOWNLOAD_TIMEOUT_MS=300s exportados; teto REAL que MATA o worker
 *        (killSuspectWorker) e devolve erro honesto; escuta POR JOB (Map —
 *        duas transcrições não se roubam mais); pre-flight REAL em Node:
 *        hasCachedWhisperModel com localStorage falso (com chave → true,
 *        sem chave → false — falha RÁPIDO na tool).
 *   C5 — PONTE VIVA (hook + main): o loop do hook usa decideDispatch +
 *        withTurnDeadline (um pesado por vez, sem await travando o loop,
 *        catch registrado no worklog); main.js com guards de processo
 *        (unhandledRejection/uncaughtException) — MAIN REAL EM NODE com
 *        electron falso (molde t58): emit de unhandledRejection → o guard
 *        da main dispara, escreve logs/runtime-guards.log em JSONL e o
 *        processo SEGUE VIVO.
 *   C6 — LIMITES: transporte (relayClient) intocado; réguas-irmãs curadas
 *        (style-DNA LUFS + normalize) SEM regredir o salva-vidas do ducking
 *        (trackIndex <= 1); recusa rápida do generateWordSync com instrução
 *        de download; whitelist .gitignore da prova; a prova usa
 *        process.exitCode (nunca process.exit — o finally sempre limpa).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const nodeRequire = createRequire(import.meta.url);
const Module = nodeRequire('node:module');

const failures = [];
let checks = 0;
function assert(cond, label) {
  checks++;
  if (cond) console.log(`  ✓ ${label}`);
  else { failures.push(label); console.error(`  ✗ FALHOU: ${label}`); }
}
function hr(t) { console.log(`\n${'='.repeat(68)}\n${t}\n${'='.repeat(68)}`); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const src = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

/* ------------------------------------------------------------------ */
/* Compilação das libs puras (molde t53 — commonjs num tmp do repo)    */
/* ------------------------------------------------------------------ */
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t61verify-'));
try {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  execFileSync(
    tscLocal,
    [
      '--module', 'commonjs',
      '--target', 'es2020',
      '--lib', 'es2020,dom',
      '--esModuleInterop',
      '--skipLibCheck',
      '--outDir', tmp,
      path.join('src', 'lib', 'agent', 'ponte', 'dispatchPolicy.ts'),
      path.join('src', 'lib', 'agent', 'voiceCarrier.ts'),
    ],
    { cwd: repoRoot, stdio: 'pipe' },
  );
  const DP = nodeRequire(path.join(tmp, 'ponte', 'dispatchPolicy.js'));
  const VC = nodeRequire(path.join(tmp, 'voiceCarrier.js'));

  /* ==================== C1 — DISPATCH POLICY ==================== */
  hr('C1 — DISPATCH POLICY: meta na hora, um pesado por vez (E2E: ping DURANTE a transcrição)');
  {
    assert(DP.PONTE_EXTERNAL_TURN_TIMEOUT_MS === 240_000, 'teto do turno = 240s ([v1.7.11/campo] 150s→240s: o teto do worker virou PROPORCIONAL — 8× a duração do clipe, piso 120s, cap 300s — e o turno precisa cobrir 1 tentativa inteira + margem do pipeline; o que sobrar chega INTEIRO no job late do ponte_status)');
    assert(DP.PONTE_META_ACTIONS.has('ponte_ping') && DP.PONTE_META_ACTIONS.has('ponte_status') && DP.PONTE_META_ACTIONS.has('ponte_get_context'), 'meta-actions: ping/status/context');

    // O CENÁRIO DO DONO: transcrição em voo (pesado) e um ping chega
    const inflight = { id: 53 }; // cmd 53 = subtitle_generate_word_sync (repro 2 do líder)
    assert(DP.decideDispatch({ id: 54, action: 'ponte_ping' }, inflight) === 'meta-serve', 'ping #54 com turno #53 em voo → servido NA HORA (não vira órfão)');
    assert(DP.decideDispatch({ id: 55, action: 'ponte_status' }, inflight) === 'meta-serve', 'status #55 com turno em voo → servido NA HORA');
    assert(DP.decideDispatch({ id: 56, action: 'ponte_get_context' }, inflight) === 'meta-serve', 'get_context #56 com turno em voo → servido NA HORA');

    // reentrega do lease do MESMO comando em voo
    assert(DP.decideDispatch({ id: 53, action: 'subtitle_generate_word_sync' }, inflight) === 'heavy-duplicate-skip', 'reentrega do lease do turno #53 → PULADA (dedup serve o resultado quando chegar)');

    // pesado concorrente: outro id pesado durante o turno em voo
    assert(DP.decideDispatch({ id: 60, action: 'audio_normalize_loudness' }, inflight) === 'heavy-busy-refuse', 'pesado #60 com turno em voo → RECUSA honesta que ensina o reenvio');

    // sem turno em voo: pesado executa
    assert(DP.decideDispatch({ id: 61, action: 'subtitle_generate_word_sync' }, null) === 'heavy-execute', 'pesado #61 SEM turno em voo → executa com teto');
    assert(DP.decideDispatch({ id: 62, action: 'ponte_ping' }, null) === 'meta-serve', 'ping sem turno em voo → meta na hora do mesmo jeito');
  }

  /* ==================== C2 — TETO DO TURNO ==================== */
  hr('C2 — TETO DO TURNO: turno pendurado devolve {ok:false} honesto e o host segue vivo');
  {
    const clock = {
      set: (fn, ms) => setTimeout(fn, ms),
      clear: (h) => clearTimeout(h),
    };
    const built = [];
    const builder = (id, outcome) => { built.push({ id, ...outcome }); return { id, ...outcome }; };

    // CENÁRIO 1 — o turno que NUNCA vence (o Whisper pendurado do dono)
    const hung = new Promise(() => {});
    const t0 = Date.now();
    const p1 = DP.withTurnDeadline(hung, { id: 53, action: 'subtitle_generate_word_sync' }, clock, builder, 40);
    const r1 = await p1;
    const took = Date.now() - t0;
    assert(r1 && r1.ok === false, 'turno pendurado → payload {ok:false} honesto (não fica órfão)');
    assert(String(r1.error).includes('teto de segurança'), 'erro honesto fala o nome (teto de segurança)');
    assert(String(r1.error).includes('Reenvie o comando'), 'erro honesto ENSINA: reenvie o comando');
    assert(String(r1.error).includes('120s') && String(r1.error).includes('300s') && String(r1.error).includes('240s'), 'erro honesto aponta o teto interno da transcrição COM NÚMERO (piso 120s, cap 300s, turno 240s — [v1.7.11/campo] o teto proporcional; o dono/IA lê a régua, não um "não sei")');
    assert(r1.durationMs === 40, 'durationMs confessa o teto que estourou (40ms na prova)');
    assert(took >= 35 && took < 2000, `o teto venceu por tempo REAL (${took}ms — não é sorte de microtask)`);
    assert(built.length === 1 && built[0].id === 53, 'o payload veio do builder INJETADO (um só dono do formato)');

    // CENÁRIO 2 — turno que vence antes do teto: payload REAL passa intacto
    const real = { id: 54, ok: true, data: { summary: 'transcrição ok: 78 palavras' }, durationMs: 8500 };
    const p2 = DP.withTurnDeadline(Promise.resolve(real), { id: 54, action: 'subtitle_generate_word_sync' }, clock, builder, 5000);
    const r2 = await p2;
    assert(r2 === real && r2.ok === true, 'turno rápido → payload REAL passa INTACTO (mesma referência)');
    assert(built.length === 1, 'teto NÃO disparou no turno rápido (timer cancelado — nada de payload fantasma)');

    // CENÁRIO 3 — turno que REJEITA (fora do contrato): vira payload honesto
    const p3 = DP.withTurnDeadline(Promise.reject(new Error('boom fora do contrato')), { id: 55, action: 'x' }, clock, builder, 5000);
    const r3 = await p3;
    assert(r3 && r3.ok === false && String(r3.error).includes('boom fora do contrato'), 'rejeição fora do contrato → payload honesto (rejeição NUNCA vaza)');
    assert(built.length === 2, 'o builder fabricou só o payload do teto e o da rejeição (cada um na sua vez)');
  }

  /* ==================== C3 — RÉGUA DE PORTADOR DE VOZ ==================== */
  hr('C3 — RÉGUA DE PORTADOR DE VOZ (bug 4): o caso EXATO do clip_1 do dono');
  {
    // registry REAL da lib (mediaFile compilado junto — Map em memória)
    const urlVideo = 'blob:video-clip1';
    const urlAudio = 'blob:audio-voz';
    const urlMusic = 'blob:music-trilha';
    const urlImage = 'blob:image-brl';
    const urlFantasma = 'blob:sumiu-da-memoria';
    const asFile = (type, name) => ({ type, name }); // duck-typed: o registry aceita
    VC.registerMediaFile ? null : null; // (não exportado — o registro entra pelo próprio voiceCarrier)
    // o fileRegistry do mediaFile vive no módulo compilado: registramos pelo
    // caminho público que o app usa (registerMediaFile não exporta? exporta.)
    const MF = nodeRequire(path.join(tmp, 'mediaFile.js'));
    MF.registerMediaFile(urlVideo, asFile('video/mp4', 'video.mp4'));
    MF.registerMediaFile(urlAudio, asFile('audio/mpeg', 'voz-over-take.mp3'));
    MF.registerMediaFile(urlMusic, asFile('audio/mpeg', 'music_electronic_hype.mp3'));
    MF.registerMediaFile(urlImage, asFile('image/png', 'poses_001.png'));

    // O CLIPE DO DONO: clip_1 = vídeo.mp4, SEM mediaKind (harness não preenche)
    const clip1 = { id: 'clip_1', name: 'vídeo.mp4', trackIndex: 0, startSec: 0, durationSec: 21.867, mediaUrl: urlVideo };
    assert(VC.isVoiceCarrierClip(clip1) === true, 'clip_1 vídeo.mp4 SEM mediaKind → PORTADOR de voz (o bug 4 morre aqui)');

    // b-roll t39 com mediaKind explícito
    assert(VC.isVoiceCarrierClip({ id: 'brl_1', name: 'b-roll', mediaUrl: urlImage, mediaKind: 'video' }) === true, 'b-roll com mediaKind video → portador');

    // imagem: NUNCA portador (nem por kind, nem por arquivo)
    assert(VC.isVoiceCarrierClip({ id: 'brl_2', name: 'poses_001.png', mediaUrl: urlImage, mediaKind: 'image' }) === false, 'imagem com mediaKind image → NÃO portador');
    assert(VC.isVoiceCarrierClip({ id: 'brl_3', name: 'poses_001.png', mediaUrl: urlImage }) === false, 'imagem SEM kind (arquivo png) → NÃO portador (a fonte decide)');

    // áudio: voz-over sim, trilha/SFX poupados
    assert(VC.isVoiceCarrierClip({ id: 'aud_1', name: 'voz-over-take.mp3', mediaUrl: urlAudio }) === true, 'voz-over de áudio SEM kind (arquivo mp3) → portador');
    assert(VC.isVoiceCarrierClip({ id: 'aud_2', name: 'music_electronic_hype.mp3', mediaUrl: urlMusic, mediaKind: 'audio' }) === false, 'trilha music_* com mediaKind audio → POUPADO');
    assert(VC.isVoiceCarrierClip({ id: 'aud_3', name: 'sfx_whoosh.mp3', mediaUrl: urlMusic, mediaKind: 'audio' }) === false, 'SFX sfx_* → POUPADO');
    assert(VC.isVoiceCarrierClip({ id: 'aud_4', name: 'music_eletrônica.mp3', mediaUrl: urlMusic }) === false, 'trilha music_* SEM kind (arquivo) → POUPADO pela FONTE+nome');

    // honestidade: sem arquivo em memória e sem kind → false (o caller recusa com a nota dele)
    assert(VC.isVoiceCarrierClip({ id: 'clip_x', name: 'video.mp4', mediaUrl: urlFantasma }) === false, 'sem arquivo em memória → false honesto (não inventa voz)');

    // o trio de réguas no toolExecutor usa a régua compartilhada
    const te = src('src/lib/agent/toolExecutor.ts');
    // [t89/P0 RE-ANCORAGEM COM CAUSA] o filter paralelo do normalize virou
    // ESCOPO na lib loudnessScope (clip_id/track_index) — a régua continua a
    // MESMA (isVoiceCarrierClip injetada), só mudou de lugar.
    assert(/isVoiceCarrier: \(c\) => !!c\.mediaUrl && isVoiceCarrierClip\(c\)/.test(te), '[t89/P0] normalize: régua = isVoiceCarrierClip INJETADA no escopo (a cura do bug 4 segue viva; o filtro virou lib loudnessScope)');
    assert(/const voice = clips\.filter\(\(c\) => c\.mediaUrl && isVoiceCarrierClip\(c\)\)/.test(te), 'style-DNA measure_lufs: régua = isVoiceCarrierClip (mesma família curada)');
    assert(/\(isVoiceCarrierClip\(c\) \|\| c\.trackIndex <= 1\)/.test(te), 'ducking VAD: régua unificada + salva-vidas trackIndex<=1 PRESERVADO (zero regressão)');
    assert(!/c\.mediaKind === 'video' \|\| \(c\.mediaKind === 'audio'/.test(te), 'a régua morta (=== video) morreu de vez no executor');
    // [t89/P0 RE-ANCORAGEM COM CAUSA] a recusa que ensina a fonte de PCM
    // acompanhou o escopo para a lib pura (a mesma frase, uma dona só).
    const ls = src('src/lib/agent/loudnessScope.ts');
    assert(/a mesma fonte de PCM que o ducking lê/.test(ls), '[t89/P0] a mensagem do normalize ENSINA a régua nova (fonte de PCM) — agora na lib do escopo, sem duas verdades');
  }

  /* ==================== C4 — SUBTITLES SUPERVISIONADA ==================== */
  hr('C4 — SUBTITLES (bug 3): teto de 120s, worker morto no vencimento, escuta por job, pre-flight rápido');
  {
    const sub = src('src/lib/editor/subtitles.ts');
    assert(/export const TRANSCRIBE_TIMEOUT_MS = 120_000/.test(sub), 'TRANSCRIBE_TIMEOUT_MS = 120s exportado (o número do líder)');
    assert(/export const DOWNLOAD_TIMEOUT_MS = 300_000/.test(sub), 'DOWNLOAD_TIMEOUT_MS = 300s exportado (rede estacada morre honesta)');
    assert(/export function hasCachedWhisperModel/.test(sub), 'hasCachedWhisperModel exportado (pre-flight da tool)');
    assert(/const workerListeners = new Map<number, \(m: WorkerMsg\) => void>\(\)/.test(sub), 'escuta POR JOB: Map<job, listener> — transcrições não se roubam mais');
    assert(/const pendingCancels = new Map<number, \(reason: Error\) => void>\(\)/.test(sub), 'cancelamentos POR JOB: Map<job, reject>');
    assert(/killSuspectWorker\(\);\s*\n\s*reject\(/.test(sub) || /timer = setTimeout\(\(\) => \{\s*killSuspectWorker\(\);/.test(sub), 'vencido o teto: MATA o worker suspeito ANTES de rejeitar (recria sozinho na próxima)');
    assert(/workerListeners\.delete\(job\)/.test(sub) && /pendingCancels\.delete\(job\)/.test(sub), 'finally limpa a escuta e o cancel do job (zero vazamento)');
    assert(/for \(const listener of \[\.\.\.workerListeners\.values\(\)\]\) listener\(err\)/.test(sub), 'crash do worker (onerror sem job) avisa TODOS os escutantes vivos');
    assert(/timeout de segurança de .*s na transcrição/.test(sub), 'erro honesto do teto fala: timeout de segurança na transcrição');

    // PRE-FLIGHT REAL EM NODE: localStorage falso (a lib de legendas é browser-first)
    execFileSync(
      tscLocal,
      [
        '--module', 'commonjs',
        '--target', 'es2020',
        '--lib', 'es2020,dom',
        '--esModuleInterop',
        '--skipLibCheck',
        '--outDir', path.join(tmp, 'sub'),
        path.join('src', 'lib', 'editor', 'subtitles.ts'),
      ],
      { cwd: repoRoot, stdio: 'pipe' },
    );
    const store = { m: new Map() };
    globalThis.localStorage = {
      getItem: (k) => (store.m.has(k) ? store.m.get(k) : null),
      setItem: (k, v) => { store.m.set(k, String(v)); },
      removeItem: (k) => { store.m.delete(k); },
    };
    const SUB = nodeRequire(path.join(tmp, 'sub', 'subtitles.js'));
    assert(SUB.TRANSCRIBE_TIMEOUT_MS === 120_000, 'constante do teto REAL na lib compilada');
    assert(SUB.hasCachedWhisperModel('base') === false, 'pre-flight SEM cache → false (falha RÁPIDO com instrução de download)');
    globalThis.localStorage.setItem('gc_whisper_ready:Xenova/whisper-base', '1');
    assert(SUB.hasCachedWhisperModel('base') === true, 'pre-flight COM a chave do cache (gc_whisper_ready:Xenova/whisper-base) → true');
    globalThis.localStorage.removeItem('gc_whisper_ready:Xenova/whisper-base');
    assert(SUB.hasCachedWhisperModel('base') === false, 'chave removida → false de novo (o estado é lido, não memorizado)');

    // a tool recusa rápido com instrução (needle no executor)
    const te2 = src('src/lib/agent/toolExecutor.ts');
    assert(/hasCachedWhisperModel\(model as 'tiny' \| 'base' \| 'small'\)/.test(te2), 'generateWordSync chama o pre-flight ANTES de transcrever');
    assert(/NÃO está em cache neste app — para não pendurar o comando/.test(te2), 'a recusa rápida CONFESSA o motivo (nada pendurado)');
    assert(/aba Modelos → Baixar/.test(te2), 'a recusa ENSINA o caminho (aba Modelos → Baixar)');
    assert(/local_models_status mostra o estado/.test(te2), 'a recusa aponta o local_models_status (fonte única do estado)');
  }

  /* ==================== C5 — PONTE VIVA: hook + main real ==================== */
  hr('C5 — PONTE VIVA: loop do hook com teto + guards de processo na main REAL');
  {
    const hook = src('src/components/harness/hooks/usePonteExternalTurn.ts');
    assert(/decideDispatch\(cmd, inflight\)/.test(hook), 'o loop do hook DECIDE pela política pura (decideDispatch)');
    assert(/withTurnDeadline\(runExternalTurnRef\.current\(cmd\), cmd,/.test(hook), 'o turno pesado corre CONTRA o teto (withTurnDeadline)');
    assert(/'heavy-duplicate-skip'\) continue/.test(hook), 'reentrega do lease em voo é PULADA no loop');
    assert(/'heavy-busy-refuse'/.test(hook) && /um comando pesado por vez/.test(hook), 'pesado concorrente: recusa honesta postada');
    assert(/'meta-serve'/.test(hook) && /mesmo com turno pesado em voo/.test(hook), 'meta servido NA HORA no loop (ping durante a transcrição)');
    assert(/exceção fora do contrato \(loop segue vivo\)/.test(hook), 'o loop tem catch com worklog — NÃO morre mais em silêncio');
    assert(!/const payload = await runExternalTurnRef\.current\(cmd\);\s*\n\s*await poller\.postResult\(payload\); \/\/ U3-U5: resultado antes do próximo poll\s*\n\s*\}\s*\n\s*if \(outcome\.halted/.test(hook), 'o await CEGO do turno inteiro morreu (a causa raiz da ponte congelada)');

    // MAIN REAL EM NODE (molde t58): guards de processo pegam unhandledRejection e NÃO derrubam
    const tmpMain = fs.mkdtempSync(path.join(os.tmpdir(), 't61main-'));
    const neverReady = new Promise(() => {});
    const fakeApp = {
      commandLine: { appendSwitch() {} },
      getPath: (k) => (k === 'userData' ? tmpMain : os.tmpdir()),
      on: () => {},
      whenReady: () => neverReady,
      requestSingleInstanceLock: () => true,
      isReady: () => false,
    };
    const fakeElectron = {
      app: fakeApp,
      BrowserWindow: class { constructor() {} loadURL() {} on() {} isDestroyed() { return false; } webContents = { send: () => {} }; },
      ipcMain: { handle: () => {} },
      shell: { openExternal() {}, showItemInFolder() {}, openPath() {} },
      dialog: {},
      Menu: { buildFromTemplate: () => ({}), setApplicationMenu() {}, popup() {} },
      session: { defaultSession: { setPermissionRequestHandler() {} } },
    };
    const origLoad = Module._load;
    Module._load = function (request) {
      if (request === 'electron') return fakeElectron;
      return origLoad.apply(this, arguments);
    };
    try {
      nodeRequire(path.join(repoRoot, 'desktop', 'main.js'));
    } finally {
      Module._load = origLoad;
    }
    // dispara uma rejeição não-tratada NO PROCESSO DA PROVA: o guard da main
    // (registrado nela) tem que capturar, registrar em JSONL e o processo vive
    const reason = new Error('prova t61: rejeição fora do contrato');
    process.emit('unhandledRejection', reason, Promise.resolve());
    await sleep(150); // o handler do main escreve síncrono — folga pro event loop

    const guardPath = path.join(tmpMain, 'logs', 'runtime-guards.log');
    assert(fs.existsSync(guardPath), 'runtime-guards.log existe no userData/logs (escrito pela guard da main REAL)');
    const evs = fs.readFileSync(guardPath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert(evs.length >= 1 && evs[0].event === 'unhandled-rejection', 'evento unhandled-rejection registrado em JSONL');
    assert(String(evs[0].message).includes('prova t61'), 'a mensagem da rejeição viaja inteira (nada de resumo mudo)');
    assert(typeof evs[0].ts === 'string' && !Number.isNaN(Date.parse(evs[0].ts)), 'timestamp ISO válido no registro do guard');
    assert(true, 'o processo SEGUE VIVO (a prova continua rodando = o guard não matou ninguém)');

    const mainSrc = src('desktop/main.js');
    assert(/process\.on\("unhandledRejection"/.test(mainSrc) && /process\.on\("uncaughtException"/.test(mainSrc), 'main registra AMBOS os guards (rejeição + exceção)');
    assert(/app segue vivo/.test(mainSrc), 'os guards confessam a política: registrar e MANTER o processo vivo');
    fs.rmSync(tmpMain, { recursive: true, force: true });
  }

  /* ==================== C6 — LIMITES E FRONTeIRAS ==================== */
  hr('C6 — LIMITES: transporte intocado, réguas sem regressão, whitelist da prova');
  {
    const relay = src('src/lib/agent/ponte/relayClient.ts');
    assert(/function step\(\): Promise<PonteStepOutcome>/.test(relay), 'transporte intocado: step() segue o contrato (pura, sem throw)');
    const hook = src('src/components/harness/hooks/usePonteExternalTurn.ts');
    assert(/await poller\.step\(\)/.test(hook) && /poller\.postResult\(payload\)/.test(hook), 'U3-U5 vivo: o loop segue pollando e postando pelo transporte de sempre');

    const gi = src('.gitignore');
    assert(gi.includes('!/scripts/verify-t61-otimizacao.mjs'), 'verify-t61-otimizacao.mjs na whitelist do .gitignore');
    assert(gi.includes('.t61verify-'), 'tmp .t61verify- da prova ignorado (lição t48)');

    // o RELATÓRIO da t61 existe e traz o diagnóstico medido + plano P0/P1
    const relPath = path.join(repoRoot, 'docs', 'relatorio-t61-otimizacao.md');
    assert(fs.existsSync(relPath), 'docs/relatorio-t61-otimizacao.md existe (a ENTREGA da designação)');
    const rel = fs.readFileSync(relPath, 'utf8');
    assert(/bug 3/i.test(rel) && /bug 4/i.test(rel), 'relatório cobre os bugs 3 e 4');
    assert(/P0/.test(rel) && /P1/.test(rel), 'relatório traz o plano P0/P1 priorizado');
    assert(/autosave/i.test(rel) && /render/i.test(rel), 'relatório cobre as frentes autosave e render/export');
    assert(/E2E/i.test(rel), 'relatório traz o protocolo E2E pro dogfood (o líder executa)');

    const my = src('scripts/verify-t61-otimizacao.mjs');
    assert(!/process\.exit\(/.test(my), 'a prova usa process.exitCode (nunca process.exit — o finally sempre limpa)');
  }

  fs.rmSync(tmp, { recursive: true, force: true });
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* já limpo */ }
}

hr(checks && failures.length === 0 ? `PROVA t61 COMPLETA: ${checks} asserções, 0 falhas` : `PROVA t61: ${checks} asserções, ${failures.length} FALHAS`);
for (const f of failures) console.error(`  ✗ ${f}`);
process.exitCode = failures.length === 0 ? 0 : 1;
