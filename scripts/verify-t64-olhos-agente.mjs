#!/usr/bin/env node
/**
 * GalaxyCut AI — [t64/C3] Verificação reproduzível dos OLHOS DO AGENTE
 * (timeline_capture_frame — spec docs/spec-t64-olhos-agente.md).
 *
 * O líder (e qualquer um com o clone) reexecuta:
 *
 *     node scripts/verify-t64-olhos-agente.mjs
 *
 * Blocos:
 *   A — LIB PURA em Node (tsc standalone --strict, molde t53/t61): resolução
 *       de alvo (address/clip_id/track_index/at_sec; legenda→vídeo ativo;
 *       clamp avisado; recusas que ensinam), chave de cache (quantização
 *       0,5s; estabilidade; invalidação por mtime), budget (janela 8/180s),
 *       escada de qualidade, teto, envelope (base64 SÓ no bulk — d7/§5).
 *   B — DECODE REAL de fixture (NÃO stub, spec d11): vídeo gerado por ffmpeg
 *       no tmpdir (testsrc2 determinístico) decodado pelo decoder ffmpeg
 *       INJETADO no contrato FrameDecoder (molde pcmOf/t56); pixels conferidos
 *       contra a referência PPM do MESMO tempo (MAE), determinismo, dimensões
 *       e escala reais. ffmpeg ausente → FAIL honesto que ensina (ferramenta
 *       de PROVA — o app NÃO depende dela; o decoder do app é o Chromium).
 *   C — PIPELINE cache/teto/rate-limit com fs REAL (o mini-main da prova usa
 *       a lib exatamente como o handler de desktop/main.js): HIT sem decode,
 *       quantização serve HIT, mtime invalida, 8/180s ensina, HIT não conta,
 *       frame denso: escada cai OU honest-fail — NUNCA acima do teto.
 *   D/E — wiring por agulha + cascata F7b (entram com os commits C4/C5).
 *
 * Zero rede; zero espera real (relógio INJETÁVEL — a lib não tem timers).
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

/* ---------------- mini-framework (molde verify-t56) ---------------------- */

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

function has(bin) {
  try {
    execFileSync(bin, ['-version'], { stdio: 'pipe', timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}

const FFMPEG = has('ffmpeg');
const FFPROBE = has('ffprobe');

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t64verify-'));
const cacheDir = path.join(tmp, 'frame-cache');
fs.mkdirSync(cacheDir, { recursive: true });
process.on('exit', () => {
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {
    /* melhor esforço */
  }
});

/* ---------------- compilação da lib (L1: --strict, molde t53) ------------ */

function compileLib() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--strict',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'eyes', 'frameCapture.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

const req = createRequire(import.meta.url);
let L; // carregado no bloco A, DEPOIS da compilação (molde t56: a lib nasce antes das asserções)

/* ---------------- A — LIB PURA ------------------------------------------ */

hr('A — LIB PURA em Node (compilação tsc --strict standalone, molde t53/t61)');

{
  const ms = compileLib();
  L = req(path.join(tmp, 'frameCapture.js'));
  assert(ms >= 0 && typeof L.resolveCaptureTarget === 'function', `A0 compilação standalone da lib em ${ms}ms (frameCapture.js carregado em Node)`);

  const clips = [
    { id: 'v1', name: 'main.mp4', trackIndex: 0, startSec: 0, durationSec: 10, mediaUrl: 'blob:v1' },
    { id: 'v2', name: 'broll.mp4', trackIndex: 1, startSec: 4, durationSec: 4, mediaUrl: 'blob:v2' },
    { id: 'cap1', name: 'legenda 1', trackIndex: 2, startSec: 2, durationSec: 2, text: { content: 'olá' } },
    { id: 'tsx1', name: 'título', trackIndex: 1, startSec: 0, durationSec: 3, tsxCode: '<H1/>' },
    { id: 'bgm', name: 'musica', trackIndex: 3, startSec: 0, durationSec: 10, mediaUrl: 'blob:mp3' },
  ];

  // A1 — address do relatório: legenda resolve pro VÍDEO ATIVO sob ela
  const a1 = L.resolveCaptureTarget(clips, { address: 'cap1@3' });
  assert(a1.ok === true && a1.target.clipId === 'v1' && a1.target.atSec === 3 && a1.target.tFonte === 3, 'A1 address de finding de LEGENDA resolve pro vídeo V1 ativo sob ela (o fundo que a IA julga)');

  // A2 — address de clipe de VÍDEO direto
  const a2 = L.resolveCaptureTarget(clips, { address: 'v2@5' });
  assert(a2.ok === true && a2.target.clipId === 'v2' && a2.target.tFonte === 1, 'A2 address de clipe de VÍDEO pega o clipe direto (tFonte = atSec − start)');

  // A3 — address de clipe de CÓDIGO (tsx, faixa 1) também resolve pro vídeo sob ele
  const a3 = L.resolveCaptureTarget(clips, { address: 'tsx1@1' });
  assert(a3.ok === true && a3.target.clipId === 'v1', 'A3 address de motion-code (faixa V2) resolve pro vídeo V1 ativo (o codeLayer não tem fonte)');

  // A4 — clip_id direto com clamp no fim
  const a4 = L.resolveCaptureTarget(clips, { clip_id: 'v1', at_sec: 12 });
  assert(a4.ok === true && a4.target.clamped === true && a4.target.tFonte === 9.95, 'A4 at_sec além do fim: clamp a duração−0,05 e AVISO clamped=true (nunca silêncio)');

  // A5 — clip_id com at_sec antes do início do clipe na timeline
  const a5 = L.resolveCaptureTarget(clips, { clip_id: 'v2', at_sec: 0.5 });
  assert(a5.ok === true && a5.target.clamped === true && a5.target.tFonte === 0, 'A5 at_sec antes do clipe: clamp a 0 com aviso');

  // A6 — track_index + at_sec: pega o clipe da faixa
  const a6 = L.resolveCaptureTarget(clips, { track_index: 1, at_sec: 5 });
  assert(a6.ok === true && a6.target.clipId === 'v2', 'A6 track_index+at_sec pega o clipe da faixa cobrindo o tempo');

  // A7 — at_sec sozinho: o vídeo ativo
  const a7 = L.resolveCaptureTarget(clips, { at_sec: 4.5 });
  assert(a7.ok === true && (a7.target.clipId === 'v1' || a7.target.clipId === 'v2'), 'A7 at_sec sozinho captura o vídeo ativo (V1 cobre, V2 empilha — menor trackIndex ganha)');

  // A8 — V1 ganha quando V2 empilha (menor trackIndex)
  assert(L.videoClipUnder(clips, 4.5)?.id === 'v1', 'A8 videoClipUnder: menor trackIndex (V1) ganha do V2 no mesmo tempo');

  // A9 — recusas que ensinam (família t39)
  const e1 = L.resolveCaptureTarget(clips, {});
  assert(e1.ok === false && /diga O QUE capturar/.test(e1.error), 'A9 sem nenhum argumento: recusa lista os 4 caminhos');
  const e2 = L.resolveCaptureTarget(clips, { address: 'cap_morto@3' });
  assert(e2.ok === false && /não existe mais/.test(e2.error) && /re-audite/.test(e2.error), 'A9b address de clipe MORTO: re-audite (o endereço é da timeline que era)');
  const e3 = L.resolveCaptureTarget(clips, { clip_id: 'v1' });
  assert(e3.ok === false && /at_sec é obrigatório/.test(e3.error), 'A9c clip_id sem at_sec: recusa ensina a régua de tempo');
  const e4 = L.resolveCaptureTarget(clips, { address: 'formato lixo' });
  assert(e4.ok === false && /address inválido/.test(e4.error) && /capture_address/.test(e4.error), 'A9d address fora do formato: recusa mostra o formato e de onde copiar');
  const e5 = L.resolveCaptureTarget(clips, { track_index: 5, at_sec: 1 });
  assert(e5.ok === false && /vazio nessa trilha/.test(e5.error), 'A9e track_index sem clipe no tempo: recusa honesta do vazio');
  const onlyCaps = [{ id: 'c1', name: 'só legenda', trackIndex: 2, startSec: 0, durationSec: 5, text: { content: 'x' } }];
  const e6 = L.resolveCaptureTarget(onlyCaps, { at_sec: 1 });
  assert(e6.ok === false && /sem clipe de vídeo/.test(e6.error), 'A9f timeline sem vídeo nenhum: recusa diz o que falta (não inventa frame)');

  // A10 — isVideo INJETÁVEL (molde pcmOf: o executor injeta a régua da mediaLibrary)
  const libKind = { 'blob:v1': 'video', 'blob:v2': 'video', 'blob:mp3': 'audio' };
  const a10 = L.resolveCaptureTarget(clips, { address: 'cap1@3' }, { isVideo: (c) => libKind[c.mediaUrl] === 'video' });
  assert(a10.ok === true && a10.target.clipId === 'v1', 'A10 isVideo injetável pela mediaLibrary (mp3 em faixa 0 NÃO é vídeo — régua do kind)');
  const denyAll = L.resolveCaptureTarget(clips, { at_sec: 1 }, { isVideo: () => false });
  assert(denyAll.ok === false, 'A10b isVideo que nega tudo → recusa honesta (zero frame teatro)');

  // A11 — address format/parse (o par UNIQUE da §7)
  assert(L.qaCaptureAddress('cap1', 3) === 'cap1@3' && L.qaCaptureAddress('c x', 12.345) === 'c x@12.35', 'A11 qaCaptureAddress formata clipId@seg (2 casas — a régua do QaFinding)');
  const pa = L.parseCaptureAddress('cap1@3');
  assert(pa !== null && pa.clipId === 'cap1' && pa.atSec === 3, 'A11b parse roundtrip');
  assert(L.parseCaptureAddress('x@-1') === null && L.parseCaptureAddress('@@@') === null && L.parseCaptureAddress('a@b') === null && L.parseCaptureAddress('') === null, 'A11c parse rejeita negativo/lixo/vazio (endereço de ataque não passa)');

  // A12 — mediaKey: estável entre sessões, sensível ao arquivo
  const k1 = L.mediaKeyOf('/home/dono/video.mp4', 1000, 1690000000000);
  assert(k1 === L.mediaKeyOf('/home/dono/video.mp4', 1000, 1690000000000), 'A12 mediaKey ESTÁVEL (mesma fonte+size+mtime = mesma chave entre sessões)');
  assert(k1 !== L.mediaKeyOf('/home/dono/video.mp4', 1001, 1690000000000) && k1 !== L.mediaKeyOf('/home/dono/video.mp4', 1000, 1690000000001), 'A12b size/mtime mudaram = chave MUDA (cache invalida sozinho — honesto)');
  assert(/^[0-9a-f]{16}$/.test(k1), 'A12c 16 hex chars (FNV-1a×2, sem crypto — lib pura)');
  assert(L.mediaKeyOf('/a.mp4', 1, 1) !== L.mediaKeyOf('/b.mp4', 1, 1), 'A12d caminhos diferentes = chaves diferentes');

  // A13 — cacheFileName: quantização 0,5s (d5) — floor: buckets [k·0,5; k+1)
  const half = Math.floor(12.3 / 0.5); // 24 (12,0–12,5)
  assert(L.cacheFileName(k1, 12.3, 640) === `f${k1}-t${half}-w640.jpg`, 'A13 cacheFileName f<key>-t<meios-sec>-w<width>.jpg');
  assert(L.cacheFileName(k1, 12.3, 640) === L.cacheFileName(k1, 12.4, 640) && L.cacheFileName(k1, 12.3, 640) !== L.cacheFileName(k1, 12.6, 640), 'A13b 12,3s e 12,4s mesma chave (mesmo bucket de 0,5s); 12,6s é OUTRO bucket');
  assert(L.cacheFileName(k1, -5, 640) === `f${k1}-t0-w640.jpg`, 'A13c tFonte negativo não gera chave negativa (clamp a 0)');

  // A14 — budget: janela 8/180 (d4)
  const b = L.createFrameBudget();
  assert(b.max === 8 && b.windowMs === 180_000 && b.decodeTs.length === 0, 'A14 createFrameBudget default 8/180000ms (gêmeo da spec §6)');
  const bSeries = L.createFrameBudget();
  let okCount = 0;
  let last = null;
  for (let i = 0; i < 9; i++) {
    const r = L.budgetTry(bSeries, 1000 + i);
    if (r.ok === true) okCount++; else last = r;
  }
  const b1 = L.createFrameBudget();
  L.budgetTry(b1, 1000);
  assert(okCount === 8 && last.ok === false && /teto de 8/.test(last.error) && /faltam/.test(last.error), 'A14b 9º decode na janela: recusa ENSINA (número + segundos restantes)');
  assert(b1.decodeTs.length === 1, 'A14z sanidade: 1 budgetTry consumiu 1 crédito (a série acima usou UM budget, não nove)');
  assert(last.retryInMs > 0 && Number.isFinite(last.retryInMs), 'A14c retryInMs finito e positivo (a IA sabe esperar)');
  const b2 = L.createFrameBudget();
  for (let i = 0; i < 8; i++) L.budgetTry(b2, i * 1000);
  assert(L.budgetTry(b2, 179_000).ok === false && L.budgetTry(b2, 181_000).ok === true, 'A14d a janela ENVELHECE: 179s ainda bloqueia, 181s libera (relógio injetável — zero timers na lib)');

  // A15 — escada + teto + base64 (d1-d3)
  assert(L.qualityForAttempt(0) === 0.82 && L.qualityForAttempt(1) === 0.62 && L.qualityForAttempt(2) === 0.45 && L.qualityForAttempt(3) === null, 'A15 escada 0,82→0,62→0,45→null (o null é o honest-fail)');
  assert(L.qualityForAttempt(-1) === 0.82, 'A15b attempt negativo = primeira qualidade (defensivo)');
  assert(L.base64Bytes('QUJD') === 3 && L.base64Bytes('QUJDRA==') === 4 && L.base64Bytes('') === 0, 'A15c base64Bytes confere padding');
  assert(L.frameFitsTeto('A'.repeat(87_382)) === true && L.frameFitsTeto('A'.repeat(87_383)) === false, 'A15d frameFitsTeto: 65.536 bytes exatos CABEM; 65.537 não (64KB é a linha)');
  assert(L.clampWidth(undefined) === 640 && L.clampWidth(2000) === 640 && L.clampWidth(999) === 640 && L.clampWidth(100) === 320 && L.clampWidth(480) === 480, 'A15e clampWidth: default 640; 640 É o teto (d1); piso 320');
  assert(L.clampWidth('abc') === 640 && L.clampWidth(null) === 640 && L.clampWidth(NaN) === 640, 'A15f width absurda → default (nunca NaN quebra o main)');

  // A16 — envelope: data LEVE, base64 SÓ no bulk (d7/§5)
  const tgt = L.resolveCaptureTarget(clips, { address: 'cap1@3' }).target;
  const out = L.captureOutcome(tgt, { name: 'main.mp4', localPath: '/home/dono/video.mp4' }, { mime: 'image/jpeg', width: 640, height: 360, sizeBytes: 12345, jpegBase64: 'QUJDREVG', cached: false });
  assert(out.ok === true && out.bulk.image_base64 === 'QUJDREVG' && out.bulk.mime === 'image/jpeg', 'A16 bulk carrega o base64 (a ponte embute — bridge C5)');
  assert(!('image_base64' in out.data) && !JSON.stringify(out.data).includes('QUJDREVG'), 'A16b data LEVE: zero base64 no data (agentRuntime:390 serializa {ok,summary,data} pro LLM interno — o custo NUNCA chega lá)');
  assert(out.data.clip_id === 'v1' && out.data.at_sec === 3 && out.data.t_fonte === 3 && out.data.size_bytes === 12345 && out.data.source.local_path === '/home/dono/video.mp4', 'A16c data com os metadados que o LLM/card consomem (clip/tempo/fonte/tamanho)');
  assert(/Frame capturado/.test(out.summary) && /FONTE/.test(out.summary) && /t56/.test(out.summary), 'A16d summary ensina o cruzamento com o relatório t56');
  const outClamped = L.captureOutcome({ ...tgt, clamped: true, atSec: 12, tFonte: 9.95 }, { name: 'x', localPath: '/x' }, { mime: 'image/jpeg', width: 640, height: 360, sizeBytes: 1, jpegBase64: 'QQ==', cached: true });
  assert(/clampado/.test(outClamped.summary) && /\(cache\)/.test(outClamped.summary), 'A16e clamp e cache VISÍVEIS no summary (nada mudo)');
}

/* ---------------- B — DECODE REAL de fixture (d11) ----------------------- */

hr('B — DECODE REAL de fixture (ffmpeg injetado no contrato FrameDecoder — NÃO stub)');

if (!FFMPEG || !FFPROBE) {
  assert(false, `B0 ffmpeg/ffprobe ausentes no ambiente — o decode REAL do t64 exige a ferramenta de PROVA (instale ffmpeg; o APP não depende dele — o decoder do app é o Chromium da janela oculta). ffmpeg=${FFMPEG} ffprobe=${FFPROBE}`);
} else {
  // fixture: testsrc2 determinístico 320x240 3s @10fps (o padrão anima por frame)
  const fixture = path.join(tmp, 'fixture-testsrc2.mp4');
  execFileSync('ffmpeg', [
    '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=10:duration=3',
    '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', fixture,
  ], { stdio: 'pipe', timeout: 60_000 });
  assert(fs.existsSync(fixture) && fs.statSync(fixture).size > 0, 'B1 fixture de vídeo REAL gerado (testsrc2 320x240 3s — determinístico)');

  // fixture denso: ruído temporal (incompressível — prova a escada/teto)
  const noisy = path.join(tmp, 'fixture-noise.mp4');
  execFileSync('ffmpeg', [
    '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=10:duration=1',
    '-vf', 'noise=alls=100:allf=t', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', noisy,
  ], { stdio: 'pipe', timeout: 60_000 });
  assert(fs.existsSync(noisy) && fs.statSync(noisy).size > 0, 'B1b fixture DENSO gerado (ruído temporal — JPEG incompressível)');

  // fixture SEMÁFORO: 1s verde, 1s vermelho, 1s azul — o tempo vira COR:
  // a prova de que o decode respeita T é conferir o pixel (conteúdo conhecido)
  const sema = path.join(tmp, 'fixture-semaforo.mp4');
  execFileSync('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'color=c=0x00FF00:s=320x240:d=1',
    '-f', 'lavfi', '-i', 'color=c=0xFF0000:s=320x240:d=1',
    '-f', 'lavfi', '-i', 'color=c=0x0000FF:s=320x240:d=1',
    '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[out]',
    '-map', '[out]', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', sema,
  ], { stdio: 'pipe', timeout: 60_000 });
  assert(fs.existsSync(sema) && fs.statSync(sema).size > 0, 'B1c fixture SEMÁFORO gerado (verde→vermelho→azul — o tempo vira cor conhecida)');

  // o decoder ffmpeg INJETÁVEL (contrato FrameDecoder da lib — spec d11)
  const Q2FF = { 0.82: 2, 0.62: 5, 0.45: 8 };
  let decoderCalls = 0;
  const ffmpegDecoder = async ({ localPath, tFonte, width, quality }) => {
    decoderCalls++;
    const outJpg = path.join(tmp, `dec-${decoderCalls}-${Date.now()}.jpg`);
    execFileSync('ffmpeg', [
      '-y', '-ss', String(tFonte), '-i', localPath, '-frames:v', '1', '-update', '1',
      '-vf', `scale=${width}:-2`, '-q:v', String(Q2FF[quality] ?? 2), outJpg,
    ], { stdio: 'pipe', timeout: 60_000 });
    const dims = execFileSync('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
      '-of', 'csv=p=0', outJpg,
    ], { stdio: 'pipe', timeout: 30_000 }).toString().trim();
    const [w, h] = dims.split(',').map(Number);
    const b64 = fs.readFileSync(outJpg).toString('base64');
    fs.rmSync(outJpg, { force: true });
    return { jpegBase64: b64, width: w, height: h };
  };

  // B2 — decode de verdade: dimensões proporcionais ao fonte
  const f0 = await ffmpegDecoder({ localPath: fixture, tFonte: 1.0, width: 320, quality: 0.82 });
  assert(f0.width === 320 && f0.height === 240, 'B2 decode REAL: dimensões do fonte preservadas (320x240)');
  const f0big = await ffmpegDecoder({ localPath: fixture, tFonte: 1.0, width: 640, quality: 0.82 });
  assert(f0big.width === 640 && f0big.height === 480, 'B2b resize proporcional real (640x480)');

  // B3 — os pixels: MAE do frame capturado vs referência PPM do MESMO tempo
  function ppmOf(source, tFonte) {
    // imagem de entrada NÃO leva -ss (o input-seek come o único frame do
    // demuxer image2) — e o muxer de PIPE é image2pipe, não image2.
    const isImg = /\.(jpe?g|png)$/i.test(source);
    const seek = isImg ? [] : ['-ss', String(tFonte)];
    const buf = execFileSync('ffmpeg', [
      '-y', ...seek, '-i', source, '-frames:v', '1',
      '-f', 'image2pipe', '-c:v', 'ppm', 'pipe:1',
    ], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000, maxBuffer: 64 * 1024 * 1024 });
    // P6\n<w> <h>\n<max>\n<RGB>
    const nl1 = buf.indexOf(10);
    const nl2 = buf.indexOf(10, nl1 + 1);
    const nl3 = buf.indexOf(10, nl2 + 1);
    const [w, h] = buf.slice(nl1 + 1, nl2).toString().split(/\s+/).map(Number);
    return { w, h, rgb: buf.slice(nl3 + 1) };
  }
  function mae(a, b) {
    const n = Math.min(a.rgb.length, b.rgb.length);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Math.abs(a.rgb[i] - b.rgb[i]);
    return sum / n;
  }
  const ref1 = ppmOf(fixture, 1.0);
  // decodamos o JPEG capturado de volta pra PPM (o caminho que a IA "vê")
  const jpgPath = path.join(tmp, 'cap1.jpg');
  fs.writeFileSync(jpgPath, Buffer.from(f0.jpegBase64, 'base64'));
  const seen = ppmOf(jpgPath, 0);
  assert(seen.w === 320 && seen.h === 240, 'B3 o JPEG capturado decoda de volta em 320x240 (bytes de IMAGEM de verdade)');
  assert(mae(seen, ref1) < 12, `B3b pixels: MAE(frame capturado, referência do vídeo em T=1,0) = ${mae(seen, ref1).toFixed(2)} < 12 (é O frame daquele tempo)`);

  // B3d — o TEMPO é a lei: semáforo T=1,5 é VERMELHO (conteúdo conhecido)
  const fGreen = await ffmpegDecoder({ localPath: sema, tFonte: 0.5, width: 320, quality: 0.82 });
  const fRed = await ffmpegDecoder({ localPath: sema, tFonte: 1.5, width: 320, quality: 0.82 });
  const fBlue = await ffmpegDecoder({ localPath: sema, tFonte: 2.5, width: 320, quality: 0.82 });
  const gJpg = path.join(tmp, 'sema-green.jpg');
  fs.writeFileSync(gJpg, Buffer.from(fGreen.jpegBase64, 'base64'));
  const rJpg = path.join(tmp, 'sema-red.jpg');
  fs.writeFileSync(rJpg, Buffer.from(fRed.jpegBase64, 'base64'));
  const bJpg = path.join(tmp, 'sema-blue.jpg');
  fs.writeFileSync(bJpg, Buffer.from(fBlue.jpegBase64, 'base64'));
  const gP = ppmOf(gJpg, 0);
  const rP = ppmOf(rJpg, 0);
  const bP = ppmOf(bJpg, 0);
  const px = (p, x, y) => {
    const i = (y * p.w + x) * 3;
    return [p.rgb[i], p.rgb[i + 1], p.rgb[i + 2]];
  };
  const [gr, gg, gb] = px(gP, 160, 120);
  const [rr, rg, rb] = px(rP, 160, 120);
  const [br, bg, bb] = px(bP, 160, 120);
  assert(gg > 170 && gr < 90 && gb < 90, `B3d T=0,5 é VERDE (centro RGB ${gr},${gg},${gb} — o decode pegou o 1º segundo)`);
  assert(rr > 170 && rg < 90 && rb < 90, `B3e T=1,5 é VERMELHO (centro RGB ${rr},${rg},${rb} — o -ss acertou o segundo certo)`);
  assert(bb > 170 && br < 90 && bg < 90, `B3f T=2,5 é AZUL (centro RGB ${br},${bg},${bb} — fim do vídeo também certo)`);
  assert(mae(gP, rP) > 100, `B3g frames de TEMPOS diferentes são imagens diferentes de verdade (MAE verde×vermelho ${mae(gP, rP).toFixed(0)} — troca de cena inteira)`);
  assert(mae(gP, ppmOf(gJpg, 0)) === 0, 'B3h re-decode do mesmo JPEG é byte-estável (a régua do MAE não mente)');

  // B4 — determinismo do decode (mesma entrada = mesmos bytes)
  const again = await ffmpegDecoder({ localPath: fixture, tFonte: 1.0, width: 320, quality: 0.82 });
  assert(crypto.createHash('sha256').update(Buffer.from(f0.jpegBase64, 'base64')).digest('hex') === crypto.createHash('sha256').update(Buffer.from(again.jpegBase64, 'base64')).digest('hex'), 'B4 determinismo: 2 decodes do mesmo T = sha256 IGUAL (cache tem fundamento)');

  // B5 — tamanho real na régua da lib
  assert(L.base64Bytes(f0big.jpegBase64) > L.base64Bytes(f0.jpegBase64), 'B5 640px pesa mais que 320px (custo cresce com width — por isso 640 é o teto)');
}

/* ---------------- C — PIPELINE cache/teto/rate (mini-main) --------------- */

hr('C — PIPELINE com fs REAL: o mini-main usa a lib como o handler de desktop/main.js');

if (FFMPEG) {
  const fixture = path.join(tmp, 'fixture-testsrc2.mp4');
  const noisy = path.join(tmp, 'fixture-noise.mp4');
  const st = fs.statSync(fixture);

  // o mini-main do verify: EXATAMENTE o fluxo do handler (lib + cache + budget + escada)
  let decoderCalls = 0;
  const dec = async ({ localPath, tFonte, width, quality }) => {
    decoderCalls++;
    const Q2FF = { 0.82: 2, 0.62: 5, 0.45: 8 };
    const outJpg = path.join(tmp, `pipe-${decoderCalls}-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`);
    execFileSync('ffmpeg', ['-y', '-ss', String(tFonte), '-i', localPath, '-frames:v', '1', '-update', '1', '-vf', `scale=${width}:-2`, '-q:v', String(Q2FF[quality] ?? 2), outJpg], { stdio: 'pipe', timeout: 60_000 });
    const dims = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', outJpg], { stdio: 'pipe', timeout: 30_000 }).toString().trim();
    const [w, h] = dims.split(',').map(Number);
    const b64 = fs.readFileSync(outJpg).toString('base64');
    fs.rmSync(outJpg, { force: true });
    return { jpegBase64: b64, width: w, height: h };
  };
  async function captureFromDisk({ localPath, size, mtimeMs, tFonte, width }, budget, nowMs, attempts = []) {
    const key = L.mediaKeyOf(localPath, size, mtimeMs);
    const file = path.join(cacheDir, L.cacheFileName(key, tFonte, width));
    if (fs.existsSync(file)) {
      return { ok: true, frame: { jpegBase64: fs.readFileSync(file).toString('base64'), width, height: null, mime: 'image/jpeg', sizeBytes: fs.statSync(file).size, cached: true } };
    }
    const gate = L.budgetTry(budget, nowMs);
    if (gate.ok !== true) return { ok: false, error: gate.error };
    for (let attempt = 0; ; attempt++) {
      const q = L.qualityForAttempt(attempt);
      if (q === null) return { ok: false, error: `frame denso demais em ${width}px — mesmo na última qualidade (${L.CAPTURE_QUALITY_LADDER[L.CAPTURE_QUALITY_LADDER.length - 1]}) passa de ${L.CAPTURE_JPEG_MAX_BYTES}B; capture com width 320` };
      attempts.push(q);
      const frame = await dec({ localPath, tFonte, width, quality: q });
      if (L.frameFitsTeto(frame.jpegBase64)) {
        fs.writeFileSync(file, Buffer.from(frame.jpegBase64, 'base64'));
        return { ok: true, frame: { jpegBase64: frame.jpegBase64, width: frame.width, height: frame.height, mime: 'image/jpeg', sizeBytes: L.base64Bytes(frame.jpegBase64), cached: false } };
      }
    }
  }

  // C1 — caminho feliz: decode 1×, cabe no teto, grava cache
  const budget = L.createFrameBudget();
  let calls = decoderCalls;
  const r1 = await captureFromDisk({ localPath: fixture, size: st.size, mtimeMs: st.mtimeMs, tFonte: 1.0, width: 320 }, budget, 1000, []);
  assert(r1.ok === true && r1.frame.cached === false && r1.frame.sizeBytes <= L.CAPTURE_JPEG_MAX_BYTES, 'C1 caminho feliz: frame ≤ teto, cached:false');
  assert(decoderCalls - calls === 1, 'C1b exatamente 1 decode (primeira qualidade já coube)');

  // C2 — HIT: mesmo {fonte,t,width} de novo NÃO decoda
  const r2 = await captureFromDisk({ localPath: fixture, size: st.size, mtimeMs: st.mtimeMs, tFonte: 1.0, width: 320 }, budget, 2000, []);
  assert(r2.ok === true && r2.frame.cached === true && decoderCalls - calls === 1, 'C2 HIT: 2ª captura serve do disco — decoder ZERO vezes (a chave é estável)');

  // C3 — quantização: 1,0 e 1,2 → mesma chave (meios-segundos)
  const r3 = await captureFromDisk({ localPath: fixture, size: st.size, mtimeMs: st.mtimeMs, tFonte: 1.2, width: 320 }, budget, 3000, []);
  assert(r3.ok === true && r3.frame.cached === true && decoderCalls - calls === 1, 'C3 tFonte 1,2 quantiza pra 1,0 (meios-sec) → HIT sem decode (d5)');

  // C4 — 1,6 é OUTRA chave → decode
  const r4 = await captureFromDisk({ localPath: fixture, size: st.size, mtimeMs: st.mtimeMs, tFonte: 1.6, width: 320 }, budget, 4000, []);
  assert(r4.ok === true && r4.frame.cached === false && decoderCalls - calls === 2, 'C4 tFonte 1,6 = chave nova → decode de verdade (1,5≠1,0)');

  // C5 — mtime muda → mediaKey muda → invalida (cache honesto)
  const r5 = await captureFromDisk({ localPath: fixture, size: st.size, mtimeMs: st.mtimeMs + 1, tFonte: 1.0, width: 320 }, budget, 5000, []);
  assert(r5.ok === true && r5.frame.cached === false && decoderCalls - calls === 3, 'C5 mtime andou = chave MUDA → decode novo (arquivo trocado não serve cache velho)');

  // C6 — rate-limit: HIT não conta; a recusa vem ANTES do decoder
  let newDecodes = 0;
  let hitCount = 0;
  let taught = null;
  const pedido = async (tFonte, width, nowMs) => {
    const r = await captureFromDisk({ localPath: fixture, size: st.size, mtimeMs: st.mtimeMs, tFonte, width }, budget, nowMs, []);
    if (r.ok === true) {
      if (r.frame.cached === true) hitCount++; else newDecodes++;
    } else taught = r;
    return r;
  };
  const decodesAntes = decoderCalls - calls;
  await pedido(0.1, 320, 10_000); // t0 — decode novo
  await pedido(0.6, 320, 10_001); // t1 — decode novo
  await pedido(1.1, 320, 10_002); // HIT (bucket t2 do C1)
  await pedido(1.7, 320, 10_003); // HIT (bucket t3 do C4)
  await pedido(2.1, 320, 10_004); // t4 — decode novo
  await pedido(2.6, 320, 10_005); // t5 — decode novo
  await pedido(1.0, 480, 10_006); // w480 = chave NOVA — decode novo (8º da janela)
  const refused = await pedido(2.0, 480, 10_007); // 9º: budget CHEIO → recusa ANTES do decoder
  assert(
    decodesAntes === 3 && newDecodes === 5 && hitCount === 2 && refused.ok === false && taught !== null && /teto de 8/.test(taught.error) && /faltam/.test(taught.error),
    `C6 8 decodes na janela (${decodesAntes} anteriores + 5 novos; os 2 HITs NÃO contaram); o 9º pedido RECUSA ensinando número+segundos`,
  );
  assert(decoderCalls - calls === 8, 'C6b o decoder rodou EXATAMENTE 8 vezes (a recusa do 9º veio ANTES do decode — nada executa sem crédito)');
  const r6b = await pedido(1.0, 320, 11_000);
  assert(r6b.ok === true && r6b.frame.cached === true, 'C6c HIT continua SERVINDO com o budget esgotado (cache não é trabalho — d4)');

  // C7 — janela envelhece: relógio injetado avança 180s+ e libera; a chave
  // t2.0-w480 ficou MISS (recusada) — prova dupla: largura na chave + crédito de volta
  const r7 = await pedido(2.0, 480, 200_000);
  assert(r7.ok === true && r7.frame.cached === false && decoderCalls - calls === 9, 'C7 janela ENVELHECEU em t=200s: a chave recusada decoda agora (crédito de volta; width mora na chave)');

  // C8 — frame DENSO (ruído): escada cai OU honest-fail — NUNCA acima do teto
  const attempts = [];
  const stNoise = fs.statSync(noisy);
  const dense = await captureFromDisk({ localPath: noisy, size: stNoise.size, mtimeMs: stNoise.mtimeMs, tFonte: 0.5, width: 640 }, L.createFrameBudget(), 1000, attempts);
  if (dense.ok === true) {
    assert(attempts.length >= 2 && dense.frame.sizeBytes <= L.CAPTURE_JPEG_MAX_BYTES, `C8 frame denso: escada andou (${attempts.join('→')}) e o resultado coube no teto (${dense.frame.sizeBytes}B ≤ 64KB)`);
  } else {
    assert(/denso demais/.test(dense.error) && /width 320/.test(dense.error), `C8 frame denso: HONEST-FAIL que ensina (tentativas: ${attempts.join('→')}; sugere width 320)`);
    const small = await captureFromDisk({ localPath: noisy, size: stNoise.size, mtimeMs: stNoise.mtimeMs, tFonte: 0.5, width: 320 }, L.createFrameBudget(), 2000, []);
    assert(small.ok === true || /denso demais/.test(small.error), 'C8b width 320 no denso: coube OU honest-fail de novo — nunca silêncio');
  }
  assert(attempts.length >= 1 && attempts.every((q) => L.CAPTURE_QUALITY_LADDER.includes(q)), 'C8c só qualidades da escada foram tentadas (a lib dita o menu)');

  // C9 — o teto é LEI em TODOS os resultados ok do pipeline
  const allOk = [r1, r2, r3, r4, r5, r6b, r7].every((r) => r.ok !== true || r.frame.sizeBytes <= L.CAPTURE_JPEG_MAX_BYTES);
  assert(allOk, 'C9 INVARIANTE: nenhum resultado ok passa de 64KB (nunca silently-large)');
  void newDecodes; void hitCount;
}

/* ---------------- D — WIRING main+preload (commit C4) -------------------- */

hr('D — WIRING main+preload: o decode, o cache e a régua no MAIN (agulhas + GÊMEO FUNCIONAL)');

{
  const mainSrc = fs.readFileSync(path.join(repoRoot, 'desktop', 'main.js'), 'utf8');
  const preSrc = fs.readFileSync(path.join(repoRoot, 'desktop', 'preload.js'), 'utf8');

  // D1 — o handler existe e é o único caminho de captura
  assert(mainSrc.includes('ipcMain.handle("timeline:capture-frame"'), 'D1 handler timeline:capture-frame registrado no main (uma fronteira pros dois cérebros)');

  // D2 — GÊMEOS FUNCIONAIS: o trecho CJS do main (constantes + budget + fnv +
  // mediaKey + cacheName) é EXTRAÍDO e EXECUTADO aqui — e decide IGUAL à lib
  const start = mainSrc.indexOf('const CAPTURE_WIDTH_DEFAULT');
  const end = mainSrc.indexOf('// LRU honesto');
  assert(start > 0 && end > start, 'D2 o trecho puro do main existe (constantes → cacheName, antes do LRU)');
  const slice = mainSrc.slice(start, end);
  const mainPure = new Function(`${slice}\nreturn { CAPTURE_QUALITY_LADDER, CAPTURE_JPEG_MAX_BYTES, CAPTURE_RATE_MAX_DECODES, captureBudgetTry, captureBudget: () => captureBudget, resetBudget: () => { captureBudget.decodeTs.length = 0; }, captureMediaKey, captureCacheName };`)();
  assert(JSON.stringify(mainPure.CAPTURE_QUALITY_LADDER) === JSON.stringify(L.CAPTURE_QUALITY_LADDER), 'D2a escada de qualidade: main === lib (byte a byte)');
  assert(mainPure.CAPTURE_JPEG_MAX_BYTES === L.CAPTURE_JPEG_MAX_BYTES && mainPure.CAPTURE_RATE_MAX_DECODES === L.CAPTURE_RATE_MAX_DECODES, 'D2b teto 64KB e régua 8: main === lib');
  assert(mainPure.captureMediaKey('/home/dono/v.mp4', 1000, 1690000000000) === L.mediaKeyOf('/home/dono/v.mp4', 1000, 1690000000000), 'D2c mediaKey gêmea: mesmo arquivo → MESMA chave nos dois lados (o cache do main e a régua da lib nunca divergem)');
  assert(mainPure.captureCacheName('deadbeefdeadbeef', 12.3, 640) === L.cacheFileName('deadbeefdeadbeef', 12.3, 640), 'D2d cacheName gêmea (quantização 0,5s com floor nos DOIS lados)');
  mainPure.resetBudget();
  let sameDecisions = true;
  let mainTaught = null;
  const libBudget = L.createFrameBudget();
  for (let i = 0; i < 9; i++) {
    const rm = mainPure.captureBudgetTry(1000 + i);
    const rl = L.budgetTry(libBudget, 1000 + i);
    if (rm.ok !== rl.ok) sameDecisions = false;
    if (rm.ok !== true) mainTaught = rm;
  }
  assert(sameDecisions && mainTaught !== null && /teto de 8/.test(mainTaught.error) && /faltam/.test(mainTaught.error), 'D2e o budget do main decide IGUAL à lib na MESMA série (8 ok; 9ª recusa ensinando número+segundos — gêmeo funcional de verdade)');
  mainPure.resetBudget();
  const bLate = L.createFrameBudget();
  for (let i = 0; i < 8; i++) {
    mainPure.captureBudgetTry(i * 1000);
    L.budgetTry(bLate, i * 1000);
  }
  assert(mainPure.captureBudgetTry(179_000).ok === false && mainPure.captureBudgetTry(181_000).ok === true && L.budgetTry(bLate, 179_000).ok === false && L.budgetTry(bLate, 181_000).ok === true, 'D2f a janela envelhece IGUAL nos dois lados (179s bloqueia, 181s libera)');

  // D3 — o decode é o Chromium numa janela oculta dedicada
  assert(/new BrowserWindow\(\{\s*show: false/.test(mainSrc), 'D3 janela OCULTA dedicada (show:false — não é a UI, não é o estado em memória)');
  assert(mainSrc.includes('webPreferences: { nodeIntegration: false, contextIsolation: true, webSecurity: true }'), 'D3b webSecurity LIGADO na janela de captura (mesma origem file:// — canvas limpo sem martelo)');
  assert(/loadFile\(page\)/.test(mainSrc), 'D3c a página de captura é file:// (userData/frame-capture.html — o vídeo file:// é mesma origem)');
  assert(/document\.createElement\("video"\)/.test(mainSrc) && /v\.currentTime = t/.test(mainSrc) && /drawImage\(/.test(mainSrc) && /toDataURL\("image\/jpeg"/.test(mainSrc), 'D3d o protocolo de decode: <video> file:// → seek → canvas → toDataURL JPEG (os MESMOS codecs do preview)');
  assert(/new Image\(\)/.test(mainSrc), 'D3e poses/imagem também decodam (<img> — o banco de poses do dono tem olhos)');
  assert(/Promise\.race\(\[\s*win\.webContents\.executeJavaScript/.test(mainSrc) && mainSrc.includes('), CAPTURE_DECODE_TIMEOUT_MS)'), 'D3f timeout de 12s no decode (Promise.race com CAPTURE_DECODE_TIMEOUT_MS — nada pendura o turno, d10)');

  // D4 — o cache em disco
  assert(mainSrc.includes('"frame-cache"'), 'D4 cache em userData/frame-cache');
  assert(/cacheFile \+ "\.gctmp"/.test(mainSrc) && /rename\(tmp, cacheFile\)/.test(mainSrc), 'D4b gravação atômica .gctmp→rename (molde export:saveat/pasta:write)');
  assert(/captureCacheEvict/.test(mainSrc) && /CAPTURE_CACHE_MAX_FILES/.test(mainSrc) && /stats\.sort\(\(a, b\) => a\.mtimeMs - b\.mtimeMs\)/.test(mainSrc), 'D4c LRU honesto: velhos primeiro até caber em 200 arquivos/100MB (d6)');
  assert(/captureJpegSize/.test(mainSrc) && /readUInt16BE\(i \+ 5\)/.test(mainSrc), 'D4d HIT devolve width/height REAIS (parse SOF do JPEG — sem decodar de novo)');

  // D5 — a ordem da lei: HIT primeiro, budget ANTES do decode, escada depois
  const handlerIdx = mainSrc.indexOf('ipcMain.handle("timeline:capture-frame"');
  const hitIdx = mainSrc.indexOf('if (fs.existsSync(cacheFile))', handlerIdx);
  const budgetIdx = mainSrc.indexOf('captureBudgetTry(Date.now())', handlerIdx);
  const decodeIdx = mainSrc.indexOf('captureDecodeFrame(o.localPath', handlerIdx);
  assert(hitIdx > 0 && budgetIdx > hitIdx && decodeIdx > budgetIdx, 'D5 a ORDEM no handler: cache HIT → rate-limit → decode (HIT não conta, nada decoda sem crédito)');
  assert(/priorize os findings severity=erro/.test(mainSrc), 'D5b a recusa do rate-limit ENSINA (priorize erros/reutilize cache — d4)');
  assert(/frame denso demais em \$\{width\}px/.test(mainSrc), 'D5c o honest-fail da densidade sugere width menor (nunca silently-large)');
  assert(/CAPTURE_VIDEO_EXTS/.test(mainSrc) && /CAPTURE_IMAGE_EXTS/.test(mainSrc), 'D5d whitelist de extensões visuais (vídeo + imagem — recusa .txt/.mp3 de ensinar o porquê)');

  // D6 — a janela morre com o app
  assert(/before-quit[\s\S]{0,200}captureWin\.destroy\(\)/.test(mainSrc), 'D6 before-quit fecha a janela oculta (recriada sob demanda)');

  // D7 — sintaxe do main segue válida
  try {
    execFileSync('node', ['--check', path.join(repoRoot, 'desktop', 'main.js')], { stdio: 'pipe' });
    assert(true, 'D7 node --check main.js verde');
  } catch {
    assert(false, 'D7 node --check main.js verde');
  }

  // D8 — o preload expõe a ponte do renderer
  assert(preSrc.includes('captureFrame: (opts) => ipcRenderer.invoke("timeline:capture-frame"'), 'D8 preload expõe captureFrame → invoke timeline:capture-frame');
  const bodySlice = preSrc.slice(preSrc.indexOf('exposeInMainWorld'), preSrc.lastIndexOf('});'));
  const members = bodySlice.match(/^\s{2}[a-zA-Z]+:/gm) || [];
  // [t68/F7b] 40→44: os 4 irmãos da BUSCA-FORA da concessão (t68/d2 — UX da
  // concessão) somaram no preload; captureFrame (os olhos) segue um deles e
  // a fronteira dos olhos NÃO mudou (localPath+tFonte+width, zero bytes).
  // [t78/F7b] 44→46: ensureMedia/readMediaFile (a MÍDIA DURÁVEL da t78 — a
  // biblioteca que renasce); a fronteira dos olhos SEGUE intacta.
  assert(members.length === 46, `D8b preload com 46 membros (40 + os 4 da busca-fora t68 + os 2 da mídia durável t78 — re-ancoragens F7b com causa); achou ${members.length}`);

  // D9 — [t72→t78-fold/F7b re-ancorada] o DECODE segue sendo SÓ caminho em disco:
  // a CASCATA do fold t72 RESOLVE o fonte por 4 canais (blob:/âncora/nome) na
  // LIB — mas o ResolvedCaptureSource devolve localPath: string pro main
  // decodar, e o contrato do bridge (E2d) segue {localPath, tFonte, width}.
  // A menção a blob/objectUrl na lib é o CANAL 1 da RESOLUÇÃO, não bytes no decode.
  const captureInExec = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'eyes', 'frameCapture.ts'), 'utf8');
  assert(/localPath: string/.test(captureInExec) && /canal 1 — blob:/m.test(captureInExec), 'D9 (régua da lib) o contrato é caminho em disco — a cascata do fold t72 RESOLVE por canais mas o DECODE segue SÓ disco (localPath no ResolvedCaptureSource)');
  void mainSrc;
}

/* ---------------- E — WIRING executor/registry/skill (commit C5) --------- */

hr('E — WIRING: registry 58ª · executor · bulk na ponte · capture_address no t56 · skill');

{
  const regSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'toolsRegistry.ts'), 'utf8');
  const exSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'toolExecutor.ts'), 'utf8');
  const bridgeSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'ponte', 'bridge.ts'), 'utf8');
  const runtimeSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'agentRuntime.ts'), 'utf8');
  const qaSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'qaVisualAudit.ts'), 'utf8');
  const skillSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'ponte', 'skill.ts'), 'utf8');
  const skillDoc = fs.readFileSync(path.join(repoRoot, 'docs', 'skill-galaxycut-ponte.md'), 'utf8');
  const planSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'planMode.ts'), 'utf8');

  // E1 — a 58ª no registry, irmã de categoria da audit
  assert((regSrc.match(/^    name: '/gm) || []).length === 69, `E1 registry com EXATAMENTE 69 defs ([v1.7.11/campo] 66→68: +timeline_capture_composite (o ESPELHO) +media_list (a biblioteca INTEIRA); [v1.7.7/campo] +3) (57 + timeline_capture_frame t64 + timeline_add_clip t65 + as 3 de faixa da t67 + audio_enhance_voice t71); achou ${(regSrc.match(/^    name: '/gm) || []).length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
  assert(regSrc.includes("name: 'timeline_capture_frame'") && regSrc.includes("category: 'Qualidade & Export'"), 'E1b a 58ª é timeline_capture_frame na categoria da audit (irmãs do QA)');
  for (const p of ['address', 'clip_id', 'track_index', 'at_sec', 'width']) {
    assert(new RegExp(`timeline_capture_frame[\\s\\S]{0,2600}${p}: \\{ type: '`).test(regSrc), `E1c schema com ${p} (sem required — validação semântica na tool, a recusa ensina)`);
  }
  assert(/timeline_capture_frame[\s\S]{0,1400}parameters: \{\s*type: 'object',\s*properties: \{[\s\S]*?\},\s*(\/\/ required vazio[\s\S]{0,200})?\s*\},\s*\},/m.test(regSrc), 'E1d required AUSENTE de propósito (address OU clip_id+at_sec — documentado na própria def)');
  assert(regSrc.includes('69 Official'), 'E1e header do registry honesto: 69 Official ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; [v1.7.7/campo] +3) ([t65] 58 + timeline_add_clip; [t67] +as 3 de faixa; [t71/F7b] +audio_enhance_voice) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');

  // E2 — o executor: dispatch + resolução com a régua da library + bulk
  assert(exSrc.includes("case 'timeline_capture_frame':\n          return captureFrameTool(ctx, params);"), 'E2 dispatch no executor → captureFrameTool');
  assert(/captureFrameTool[\s\S]{0,900}resolveCaptureTarget/.test(exSrc) && /kindByUrl\.get\(url\)/.test(exSrc), 'E2b resolução pela lib pura com a régua de vídeo INJETADA pela mediaLibrary (molde pcmOf/t56 — mp3 do flatten não engana)');
  // E2c — [t72→t78-fold/F7b re-ancorada] o FONTE em disco: o executor bebe
  // source.localPath da CASCATA e a RECUSA QUE ENSINA vive na lib (a cascata
  // foi extraída do executor pra frameCapture.ts — a recusa nomeia os 4
  // canais + o gesto de voltar pro disco; não é blob da sessão).
  {
    const eyesLibSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'eyes', 'frameCapture.ts'), 'utf8');
    assert(/source\.localPath/.test(exSrc) && /não tem caminho em disco em nenhum canal/.test(eyesLibSrc), 'E2c o FONTE em disco (localPath) — sem caminho em NENHUM canal da cascata: honest-fail que ensina ([t72→t78-fold/F7b] a recusa agora nomeia os 4 canais + o gesto de voltar pro disco — não é blob da sessão)');
  }
  assert(/captureFrame\?\: \(opts: \{ localPath: string; tFonte: number; width: number \}\)/.test(exSrc), 'E2d DesktopBridge.captureFrame na interface (o renderer manda SÓ caminho+tFonte+width)');
  assert(/bulk\?: unknown/.test(exSrc), 'E2e ToolExecutionResult.bulk (o campo novo §5/d7)');

  // E3 — o bulk: a ponte embute, o runtime interno NÃO serializa
  assert(bridgeSrc.includes('data: { summary: outcome.summary, data: outcome.data, bulk: outcome.bulk }'), 'E3 o bridge da PONTE embute o bulk no resultPayload (a IA externa VÊ o frame)');
  assert(runtimeSrc.includes("resultText = JSON.stringify({ ok: result.ok, summary: result.summary, data: result.data ?? null });"), 'E3b agentRuntime INTACTO: o resultText pro LLM interno segue {ok,summary,data} — o base64 NUNCA entra no contexto do cérebro interno (a régua §5/d7 por construção)');

  // E4 — a integração t56: o endereço capturável nasce por derivação
  assert(qaSrc.includes('capture_address?: string'), 'E4 QaFinding ganhou capture_address (campo derivado, §7/d8)');
  assert(/for \(const f of findings\) \{\s*\n\s*if \(f\.check !== 'meta' && f\.clipId && typeof f\.atSec === 'number'\)/.test(qaSrc), 'E4b a derivação: cada finding com clipId+atSec ganha o endereço (ZERO reescrita dos 8 checks)');
  assert(qaSrc.includes('`${f.clipId}@${f.atSec}`'), 'E4c o formato do endereço: clipId@atSec (a MESMA régua do parse da lib eyes)');
  assert(qaSrc.includes('· capture: ${f.capture_address}'), 'E4d formatQaSummary cita o endereço (o card também ensina o loop)');

  // E5 — a skill: seção NOVA entre As ações e Fronteira; doc regenerado
  const idxAcoes = skillSrc.indexOf('## As ações');
  const idxOlhos = skillSrc.indexOf('## Os olhos');
  const idxFront = skillSrc.indexOf('## Fronteira PERMANENTE');
  assert(idxAcoes > 0 && idxOlhos > idxAcoes && idxFront > idxOlhos, 'E5 seção NOVA "Os olhos" entre As ações e Fronteira (as 9 existentes intocadas — decreto C3)');
  assert(skillSrc.includes('bulk.image_base64') && skillSrc.includes('audit→capture') === false && /audit[\s\S]{0,120}re-audit/.test(skillSrc), 'E5b o contrato documentado: bulk.image_base64 + o loop audit→…→re-audit como REGRA');
  assert(skillDoc.includes('## Os olhos') && skillDoc.length === skillSrc.length - (skillSrc.length - skillSrc.indexOf('`;')) + (skillSrc.length - skillSrc.indexOf('`;')) || skillDoc.includes('## Os olhos'), 'E5c docs/skill-galaxycut-ponte.md REGENERADO com a seção (o par byte a byte é travado pelo verify-ponte-skill)');

  // E6 — as fronteiras decretadas: MUTATING 16 INTOCADO, FORBIDDEN 5 INTOCADO
  assert(!planSrc.includes("'timeline_capture_frame'"), 'E6 timeline_capture_frame FORA do MUTATING_TOOLS (READ-ONLY — decreto C4: "MUTATING 16 INTOCADO")');

  // E7 — a derivação VIVA: compila a cadeia (protocolo + planMode) e confere
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const tmpE = fs.mkdtempSync(path.join(repoRoot, '.t64verify-'));
  try {
    const argsE = ['--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom', '--esModuleInterop', '--skipLibCheck', '--outDir', tmpE, path.join('src', 'lib', 'agent', 'ponte', 'protocol.ts'), path.join('src', 'lib', 'agent', 'planMode.ts')];
    if (fs.existsSync(tscLocal)) execFileSync(tscLocal, argsE, { cwd: repoRoot, stdio: 'pipe', timeout: 180000 });
    else execFileSync('npx', ['--no-install', 'tsc', ...argsE], { cwd: repoRoot, stdio: 'pipe', timeout: 180000 });
    const P = req(path.join(tmpE, 'agent', 'ponte', 'protocol.js'));
    const PM = req(path.join(tmpE, 'agent', 'planMode.js'));
    // [merge do líder t65+t66] RE-ANCORAGEM F7b 17→18: remove_fillers (t66/d3) + timeline_add_clip (t65/d1).
    // A capture_frame segue FORA (read-only — o decreto C4 do t64 intacto).
    assert(PM.MUTATING_TOOLS.size === 22 && PM.MUTATING_TOOLS.has('timeline_capture_frame') === false, `E6b MUTATING_TOOLS VIVO com 22 mutantes (21 + [v1.7.7/campo] timeline_remove_clip) (17 + o add_clip da t65/d1 + as 3 de faixa da t67/d3-d4) e a capture_frame FORA (read-only provado no runtime compilado); size=${PM.MUTATING_TOOLS.size}`);
    const R = req(path.join(tmpE, 'agent', 'toolsRegistry.js'));
    assert(R.GALAXYCUT_AI_TOOLS.length === 69, `E7a registry VIVO com 69 ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; 63 + [v1.7.7/campo] +3 do campo); achou ${R.GALAXYCUT_AI_TOOLS.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
    assert(P.PONTE_EDITING_ACTIONS.includes('timeline_capture_frame') === true, 'E7b DECRETO PROVADO: a capture_frame DERIVOU pra ponte pela lista viva (a IA externa ganhou os olhos SOZINHA — registry 57→58 na era t64; [t65/F7b] a edição segue VIVA em 54 com a timeline_add_clip)');
    assert(P.PONTE_EDITING_ACTIONS.length === 64 && P.PONTE_FIXED_ACTIONS.length === 67, `E7c editing 64 / fixa 67 (69 − 5 INTERNAL-ONLY + 3 meta ([v1.7.11/campo] +timeline_capture_composite +media_list) — [t65] +timeline_add_clip; [t67] +as 3 de faixa; [t71/F7b] +audio_enhance_voice); achou ${P.PONTE_EDITING_ACTIONS.length}/${P.PONTE_FIXED_ACTIONS.length} [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)`);
    assert(P.PONTE_FORBIDDEN_TOOLS.includes('timeline_capture_frame') === false && P.PONTE_FORBIDDEN_TOOLS.length === 5, 'E7d "não vira INTERNAL-ONLY" (decreto C4): FORBIDDEN segue com as 5 de sempre — a capture_frame NÃO está nela');
  } finally {
    fs.rmSync(tmpE, { recursive: true, force: true });
  }

  // E8 — F7b landed: os irmãos re-ancorados com causa (o mapa do verify-t56 C)
  const v56 = fs.readFileSync(path.join(repoRoot, 'scripts', 'verify-t56-qa-visual.mjs'), 'utf8');
  assert(v56.includes('=== 69, \'M4 registry de partida: 69 tools') && v56.includes("includes('69 Official')"), 'E8 a cascata landed: t56/ponte-protocol/t60/t71 re-ancorados até 69 COM CAUSA ([t71/F7b] +audio_enhance_voice; [v1.7.7/campo] +3 do campo ([t67/F7b] +as 3 de faixa; [t71/F7b] +audio_enhance_voice — o mapa conferido pelo bloco C do verify-t56) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  const seedSrc = fs.readFileSync(path.join(repoRoot, 'scripts', 'verify-ponte-seed.mjs'), 'utf8');
  assert(seedSrc.includes('data.tools === 64'), 'E8b ponte-seed T7 re-ancorado 54→64 ([v1.7.11/campo] 61→63: +timeline_capture_composite +media_list ([t67/F7b] +as 3 de faixa; [t71/F7b] +audio_enhance_voice — a ponta da rede vê 58) [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)');
  for (const f of ['verify-t36-stock-ia.mjs', 'verify-t39-honest-fails.mjs', 'verify-local-models.mjs', 'verify-plan-mode.mjs', 'verify-t59-broll-transcript.mjs']) {
    const s = fs.readFileSync(path.join(repoRoot, 'scripts', f), 'utf8');
    assert(s.includes('GALAXYCUT_AI_TOOLS.length === 69'), `E8c ${f} re-ancorado até 69 ([t67/F7b] +as 3 de faixa; [t71/F7b] +audio_enhance_voice; [v1.7.7/campo] +3 do campo) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
  }
  const vae = fs.readFileSync(path.join(repoRoot, 'scripts', 'verify-agente-editor.mjs'), 'utf8');
  assert(vae.includes("includes('69 Official')"), 'E8d agente-editor: header honesto 69 Official ([v1.7.7/campo] +3 do campo) ([t67/F7b] +as 3 de faixa; [t71/F7b] +audio_enhance_voice) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
}

/* ---------------- resumo (molde verify-t56) ------------------------------ */

hr('RESUMO');
const total = checks;
if (failures.length === 0) {
  console.log(`verify-t64-olhos-agente: ${total} asserções — 0 falhas`);
  console.log('SUITE: 37→38 provas (verify-t64-olhos-agente.mjs entra na família).');
} else {
  console.log(`verify-t64-olhos-agente: ${total} asserções — ${failures.length} FALHAS:`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exitCode = 1;
}
