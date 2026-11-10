#!/usr/bin/env node
/**
 * GalaxyCut AI — [t86/P0] Prova reproduzível: O EXPORTA DIZ O QUE ELE É.
 *
 * O dono voltou do campo com um **mp4 indecodificável**. Duas maneiras de
 * mentir sobre o próprio arquivo estavam no caminho do export:
 *
 *  1) o fallback de gravação (MediaRecorder) devolvia o contêiner REAL (webm,
 *     quando o navegador não grava mp4) e o chamador SOBRESCREVIA com o
 *     formato PEDIDO — um webm salvo como `.mp4`;
 *  2) o export offline, sem H.264 na máquina (build sem codecs proprietários
 *     — comum no Linux/AppImage), caía no último recurso: **VP9 dentro de
 *     MP4** — um MP4 que a maioria dos editores não abre, sem aviso nenhum.
 *
 * A prova mede a lib PURA (src/lib/editor/exportTruth.ts) — as decisões de
 * contêiner/codec fora do navegador — e confere que o motor DECLARA o codec
 * real, que o exportador parou de mentir sobre a extensão e que a tela do
 * dono mostra a verdade.
 *
 *     node scripts/verify-t86-verdade-do-export.mjs
 *
 * CENÁRIOS CONTADOS:
 *   A — o contêiner real vence o pedido (o webm disfarçado de mp4)
 *   B — o MP4 que não é H.264 é DECLARADO (com a saída segura ensinada)
 *   C — o motor declara o codec real e o exportador não mente mais
 *   D — o dono vê a verdade na tela
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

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

/* ------------------------------------------------------------------ */
/* Compilação da lib pura (molde do verify-t85)                        */
/* ------------------------------------------------------------------ */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t86verify-'));

function compileLib() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'editor', 'exportTruth.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  console.log('[t86-verify] GalaxyCut AI — a verdade do export (t86/P0)');
  const ms = compileLib();
  console.log(`[t86-verify] lib pura compilada em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  const compiled = (f) => {
    const root = fs.existsSync(path.join(tmp, f)) ? tmp : path.join(tmp, 'editor');
    return req(path.join(root, f));
  };
  const { decideContainer, isH264InMp4 } = compiled('exportTruth.js');

  /* ---------------- A — o contêiner real vence o pedido ---------------- */
  hr('A — o CONTÊINER real vence o pedido (o webm disfarçado de mp4)');

  const disfarce = decideContainer({
    requested: 'mp4',
    realExt: 'webm',
    realMime: 'video/webm',
    videoCodec: 'vp9',
    audioCodec: 'opus',
  });
  assert(disfarce.ext === 'webm', `o arquivo nasce .webm (veio ${disfarce.ext}) — NUNCA .mp4 com conteúdo webm`);
  assert(disfarce.mime === 'video/webm', 'o mime é o real (video/webm)');
  assert(/WEBM/i.test(disfarce.note), 'a nota diz que o navegador gravou WEBM');
  assert(/renomear/i.test(disfarce.note), 'a nota ensina que renomear não troca o formato');

  const mkv = decideContainer({ requested: 'mkv', realExt: 'mp4', realMime: 'video/mp4', videoCodec: 'avc', audioCodec: 'aac' });
  assert(mkv.ext === 'mp4', `o MKV pedido que saiu MP4 vira .mp4 (veio ${mkv.ext})`);

  const webmPedido = decideContainer({ requested: 'webm9', realExt: 'webm', realMime: 'video/webm', videoCodec: 'vp9', audioCodec: 'opus' });
  assert(webmPedido.ext === 'webm', 'o WEBM pedido continua WEBM');
  assert(!/WEBM.*não WEBM/.test(webmPedido.note), 'o WEBM pedido NÃO ganha alarme de contêiner');

  /* ---------------- B — o MP4 que não é H.264 é declarado ---------------- */
  hr('B — o MP4 que NÃO é H.264 é DECLARADO (com a saída segura ensinada)');

  const vp9 = decideContainer({ requested: 'mp4', realExt: 'mp4', realMime: 'video/mp4', videoCodec: 'vp9', audioCodec: 'aac' });
  assert(vp9.ext === 'mp4', 'o contêiner continua sendo mp4 (o arquivo É um MP4)');
  assert(/VP9/.test(vp9.note), 'a nota nomeia o codec real (VP9)');
  assert(/WEBM/i.test(vp9.note), 'a nota ensina a saída segura (WEBM)');
  assert(/Instagram|YouTube|Adobe|CapCut/i.test(vp9.note), 'a nota diz ONDE esse arquivo não abre');
  assert(/H\.264/.test(vp9.note), 'a nota explica a CAUSA (o H.264 não existe nesta máquina)');

  const h264 = decideContainer({ requested: 'mp4', realExt: 'mp4', realMime: 'video/mp4', videoCodec: 'avc', audioCodec: 'aac' });
  assert(h264.ext === 'mp4', 'o H.264 no MP4 continua mp4');
  assert(!/NÃO abrem/.test(h264.note), 'o H.264 NO MP4 não ganha alarme');
  assert(/H\.264/.test(h264.note), 'o par que abre em todo mundo é DECLARADO também (a verdade completa)');

  assert(isH264InMp4('avc', 'mp4') === true, 'avc em mp4 é o par H.264');
  assert(isH264InMp4('vp9', 'mp4') === false, 'vp9 em mp4 NÃO é H.264 (o caso do campo)');
  assert(isH264InMp4('avc', 'webm') === false, 'avc em webm não é o par do MP4');

  /* ---------------- C — o motor declara e o exportador não mente ---------------- */
  hr('C — o MOTOR declara o codec real e o EXPORTADOR não mente mais');

  const engine = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/exportEngine.ts'), 'utf8');
  assert(/videoCodec: vPick\.muxer/.test(engine), 'o motor offline devolve o codec de vídeo REAL');
  assert(/audioCodec: audioCodecPick/.test(engine), 'o motor offline devolve o codec de áudio REAL');
  assert(/videoCodec\?: string/.test(engine), 'o contrato do motor declara o codec de vídeo');

  const exp = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/exporter.ts'), 'utf8');
  assert(/decideContainer\(/.test(exp), 'o exportador decide o contêiner pela VERDADE');
  assert((exp.match(/decideContainer\(/g) || []).length >= 2, 'os DOIS caminhos (offline e gravação) consultam a verdade');
  assert(!/const targetExt =/.test(exp), 'o exportador NÃO calcula mais a extensão pelo PEDIDO (o mp4 quebrado morreu aqui)');
  assert(/const truth = decideContainer/.test(exp), 'o caminho offline usa a decisão');
  assert(/const truthReal = decideContainer/.test(exp), 'o fallback de gravação usa a decisão');
  assert(/codecNote: truth\.note/.test(exp), 'o resultado carrega a nota da verdade');
  assert(/codecNote: truthReal\.note/.test(exp), 'o fallback também carrega a nota');

  /* ---------------- D — o dono vê a verdade ---------------- */
  hr('D — o DONO vê a verdade na tela');

  const hub = fs.readFileSync(path.join(repoRoot, 'src/components/agent/ExportHubModal.tsx'), 'utf8');
  assert(/setCodecNote\(out\.codecNote/.test(hub), 'o hub do agente guarda a nota do codec');
  assert(/\{codecNote && \(/.test(hub), 'o hub do agente MOSTRA a nota do codec');
  assert(/out\.ext \|\| mapped\.format/.test(hub), 'o nome do arquivo no hub usa a extensão REAL');

  const dlg = fs.readFileSync(path.join(repoRoot, 'src/components/editor/ExportDialog.tsx'), 'utf8');
  assert(/realExt/.test(dlg), 'o diálogo do editor calcula a extensão real');
  assert(/codecNote/.test(dlg), 'o diálogo do editor mostra a nota do codec');

  /* ---------------- resumo ---------------- */
  hr(`RESULTADO — ${checks - failures.length}/${checks} asserções`);
  fs.rmSync(tmp, { recursive: true, force: true });
  if (failures.length > 0) {
    console.log('FALHAS:');
    for (const f of failures) console.log(`  - ${f}`);
    console.log('\n[t86-verify] FALHOU');
    process.exit(1);
  }
  console.log('\n[t86-verify] OK — o export diz o contêiner e o codec que ele gravou de verdade.');
  process.exit(0);
}

main().catch((e) => {
  console.error('[t86-verify] ERRO:', e);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  process.exit(1);
});
