#!/usr/bin/env node
/**
 * GalaxyCut AI — [t29] Verificação reproduzível do mapeamento de preset
 * de exportação (exportPresetMap).
 *
 * PROVA DA t29: executa a lib REAL (src/lib/editor/exportPresetMap.ts) em
 * Node puro. A lib é deliberadamente PURA (import type apaga exporter.ts
 * da cadeia — zero React/DOM/store em runtime), então o script compila UM
 * arquivo e o carrega via createRequire. O líder pode reexecutar:
 *
 *     node scripts/verify-export-preset.mjs
 *
 * Verifica: mapeamentos resolution→shortSide (as 6), codecs suportados
 * (h264→mp4, webm→webm9, mkv→mkv, audio_only→wav), honest-fails J11 com
 * motivo (h265, prores, mp3/aac, fps fora de 24/30/60, resolução custom),
 * bitrate (default e explícito), catálogos honestos (CODEC_OPTIONS sem
 * rótulos mentirosos, SUPPORTED_FPS sem 120). Exit 0 só se TUDO passar.
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
  console.log(`\n${'='.repeat(68)}\n${title}\n${'='.repeat(68)}`);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'galaxycut-t29-verify-'));

try {
  /* ---------------- compila a lib pura ---------------- */
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'editor', 'exportPresetMap.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  console.log(`[t29-verify] lib pura compilada em ${tmp} (${Date.now() - t0} ms)`);

  const req = createRequire(import.meta.url);
  // t39 (A2): render.ts passou a importar ../agent/visualTools (applyLutToRgba) — a cadeia
  // de imports ultrapassa src/lib/editor e o rootDir comum inferido sobe para src/lib,
  // deslocando o emitido para {tmp}/editor/exportPresetMap.js. Procuramos onde o tsc
  // REALMENTE emitiu em vez de presumir a raiz (a prova continua executando a lib real).
  const outPath = [path.join(tmp, 'exportPresetMap.js'), path.join(tmp, 'editor', 'exportPresetMap.js')]
    .find((p) => fs.existsSync(p));
  if (!outPath) throw new Error(`[t29-verify] exportPresetMap.js não foi emitido em ${tmp} (nem raiz nem editor/)`);
  const lib = req(outPath);

  const {
    mapExportPreset,
    RESOLUTION_SHORT_SIDE,
    CODEC_OPTIONS,
    SUPPORTED_FPS,
    DEFAULT_BITRATE_MBPS,
  } = lib;

  /* ---------------- catálogos honestos ---------------- */
  hr('CATÁLOGOS — uma fonte de verdade, sem mentiras de rótulo');
  assert(JSON.stringify(SUPPORTED_FPS) === JSON.stringify([24, 30, 60]), 'SUPPORTED_FPS = [24, 30, 60] (120 nunca rodou — morto)');
  const unsupported = CODEC_OPTIONS.filter((c) => !c.supported);
  assert(unsupported.length === 2, `2 codecs declarados honest-fail (achou ${unsupported.length})`);
  assert(unsupported.every((c) => c.id === 'h265' || c.id === 'prores'), 'honest-fails são h265 e prores');
  assert(unsupported.every((c) => (c.motivo ?? '').includes('não suportado')), 'cada honest-fail carrega motivo com o porquê');
  const audioOpt = CODEC_OPTIONS.find((c) => c.id === 'audio_only');
  assert(audioOpt && audioOpt.supported === true, 'audio_only é suportado (WAV real)');
  assert(audioOpt && audioOpt.label.includes('WAV') && !audioOpt.label.includes('MP3'), 'rótulo de áudio não mente: diz WAV, não MP3/WAV');
  assert(DEFAULT_BITRATE_MBPS === 25, 'bitrate default honesto: 25 Mbps');

  /* ---------------- resolução → shortSide ---------------- */
  hr('RESOLUÇÃO → shortSide (qualidade = menor lado, como o motor)');
  const expectedSides = { '8k': 4320, '4k': 2160, '2k': 1440, '1080p': 1080, '720p': 720, '480p': 480 };
  for (const [res, side] of Object.entries(expectedSides)) {
    assert(RESOLUTION_SHORT_SIDE[res] === side, `${res} → ${side}`);
    const m = mapExportPreset({ resolution: res, fps: 30, codec: 'h264' });
    assert(m.supported === true && m.shortSide === side, `mapExportPreset(${res}, h264) → shortSide ${side}`);
  }
  const custom = mapExportPreset({ resolution: 'custom', fps: 30, codec: 'h264' });
  assert(custom.supported === false && custom.motivo.includes('custom'), 'resolução custom = honest-fail com motivo');

  /* ---------------- codecs suportados ---------------- */
  hr('CODECS SUPORTADOS — só o que o motor REAL faz');
  const h264 = mapExportPreset({ resolution: '1080p', fps: 30, codec: 'h264' });
  assert(h264.supported === true && h264.kind === 'video' && h264.format === 'mp4', 'h264 → vídeo MP4');
  const webm = mapExportPreset({ resolution: '1080p', fps: 30, codec: 'webm' });
  assert(webm.supported === true && webm.kind === 'video' && webm.format === 'webm9', 'webm → vídeo WebM (VP9)');
  const mkv = mapExportPreset({ resolution: '1080p', fps: 30, codec: 'mkv' });
  assert(mkv.supported === true && mkv.kind === 'video' && mkv.format === 'mkv', 'mkv → vídeo MKV (Matroska/VP9)');
  const wav = mapExportPreset({ resolution: '1080p', fps: 30, codec: 'audio_only' });
  assert(wav.supported === true && wav.kind === 'audio' && wav.format === 'wav', 'audio_only (default) → áudio WAV');

  /* ---------------- honest-fails J11 ---------------- */
  hr('HONEST-FAILS J11 — motivo verbatim, nunca "✅ aplicado" falso');
  const h265 = mapExportPreset({ resolution: '1080p', fps: 30, codec: 'h265' });
  assert(h265.supported === false && h265.motivo.includes('H.265'), 'h265 → honest-fail (sem codec no motor)');
  const prores = mapExportPreset({ resolution: '1080p', fps: 30, codec: 'prores' });
  assert(prores.supported === false && prores.motivo.includes('ProRes'), 'prores → honest-fail (rótulo antigo era fake)');
  for (const af of ['mp3', 'aac']) {
    const m = mapExportPreset({ resolution: '1080p', fps: 30, codec: 'audio_only', audioFormat: af });
    assert(m.supported === false && m.motivo.includes(af.toUpperCase()), `audio ${af.toUpperCase()} → honest-fail (motor exporta WAV)`);
  }
  for (const fps of [120, 15, 25, 48]) {
    const m = mapExportPreset({ resolution: '1080p', fps, codec: 'h264' });
    assert(m.supported === false && m.motivo.includes('24, 30 ou 60'), `${fps} fps → honest-fail com os reais (24/30/60)`);
  }
  for (const fps of [24, 30, 60]) {
    const m = mapExportPreset({ resolution: '1080p', fps, codec: 'h264' });
    assert(m.supported === true && m.fps === fps, `${fps} fps → suportado (motor real)`);
  }

  /* ---------------- bitrate ---------------- */
  hr('BITRATE — Mbps → bits/s');
  const def = mapExportPreset({ resolution: '1080p', fps: 30, codec: 'h264' });
  assert(def.supported === true && def.bitrate === 25_000_000, 'default 25 Mbps → 25.000.000 bits/s');
  const expl = mapExportPreset({ resolution: '1080p', fps: 30, codec: 'h264', bitrateMbps: 12 });
  assert(expl.supported === true && expl.bitrate === 12_000_000, 'explícito 12 Mbps → 12.000.000 bits/s');

  /* ---------------- walk estático de honestidade ---------------- */
  hr('WALK ESTÁTICO — padrões mortos fora do código vivo');
  const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');
  const modal = read(path.join('src', 'components', 'agent', 'ExportHubModal.tsx'));
  const editorShell = read(path.join('src', 'components', 'editor', 'EditorShell.tsx'));
  const harness = read(path.join('src', 'components', 'harness', 'AgentHarnessWorkspace.tsx'));

  for (const dead of ['Simulate', 'generateThumbnail', 'outputDirectory', 'onStartExport', 'timelineDurationSec', 'h265', 'prores', '120 FPS', 'value={120}', 'setExportProgress']) {
    assert(!modal.includes(dead), `ExportHubModal.tsx sem “${dead}”`);
  }
  for (const marker of ['mapExportPreset', 'exportVideo', 'exportWav', 'deliverExport', 'canExport', 'animate-pulse', 'Timeline vazia', 'cancelRef']) {
    assert(modal.includes(marker), `ExportHubModal.tsx TEM o real “${marker}”`);
  }
  // [t33] A ASSERÇÃO VIROU DO AVESSO (a prova acompanha a realidade): o
  // ExportDialog foi PORTADO pela decisão t31-B do Luke ("pode existir export
  // manual mesmo") — agora assere MONTAGEM HONESTA: import + estado de
  // abertura REAL + trigger no TopBar + sem estado morto solto (setExportOpen
  // da v7.6 segue MORTO: a abertura usa setExportDialogOpen com dono).
  assert(editorShell.includes('import { ExportDialog }'), 'EditorShell.tsx importa o ExportDialog (portado t33)');
  assert(editorShell.includes('<ExportDialog'), 'EditorShell.tsx MONTA o ExportDialog (decisão t31-B: portar)');
  assert(editorShell.includes('setExportDialogOpen'), 'EditorShell.tsx tem o estado de abertura REAL do dialog');
  assert(editorShell.includes('onManualExport'), 'TopBar recebe o trigger manual (botão "Manual")');
  assert(!editorShell.includes('setExportOpen'), 'EditorShell.tsx sem o setExportOpen morto da v7.6 (padrão t22 mantido)');
  assert(editorShell.includes('[t33]'), 'EditorShell.tsx registra o [t33] no port');
  assert(!harness.includes('timelineDurationSec={'), 'AgentHarnessWorkspace.tsx sem a prop morta timelineDurationSec');

  /* ---------------- [r16/C5] presets de plataforma ---------------- */
  hr('r16/C5 — PRESETS DE PLATAFORMA (o t29 ganha identidade, spec r16 §5)');
  const { PLATFORM_PRESETS, platformDeadZonePx } = lib;
  const platIds = Object.keys(PLATFORM_PRESETS);
  assert(JSON.stringify(platIds) === JSON.stringify(['tiktok', 'reels', 'shorts', 'youtube', 'universal']), `5 plataformas: tiktok/reels/shorts/youtube/universal (achou ${platIds.length})`);
  // os números do mapa do líder (OM short-form.md, insumo dele — AGPL estrutura sim código zero)
  assert(PLATFORM_PRESETS.tiktok.canvas.w === 900 && PLATFORM_PRESETS.tiktok.canvas.h === 1492, 'TikTok canvas 900×1492 (o número do mapa)');
  assert(PLATFORM_PRESETS.reels.canvas.w === 996 && PLATFORM_PRESETS.reels.canvas.h === 1400, 'Reels canvas 996×1400');
  assert(PLATFORM_PRESETS.shorts.canvas.w === 984 && PLATFORM_PRESETS.shorts.canvas.h === 1500, 'Shorts canvas 984×1500');
  assert(PLATFORM_PRESETS.tiktok.deadZoneBottomPx === 320 && PLATFORM_PRESETS.shorts.deadZoneBottomPx === 300, 'rodapé morto 320/300px (TikTok/Shorts)');
  assert(PLATFORM_PRESETS.youtube.deadZoneBottomPx === 0, 'YouTube 16:9 sem rodapé morto');
  assert(platIds.every((id) => PLATFORM_PRESETS[id].targetLufs === -14), 'LUFS -14 em TODAS as plataformas (YouTube/TikTok/IG, mapa do líder)');
  assert(platIds.every((id) => typeof PLATFORM_PRESETS[id].hint === 'string' && PLATFORM_PRESETS[id].hint.length > 10), 'cada preset carrega nota honesta');

  // mapeamento com plataforma: calibra resolução/bitrate e carrega os dados
  const tt = mapExportPreset({ resolution: '480p', fps: 30, codec: 'h264', platform: 'tiktok' });
  assert(tt.supported === true && tt.shortSide === 1080, 'TikTok calibra a resolução: 480p pedido → 1080 entregue (a plataforma manda)');
  assert(tt.bitrate === 12_000_000, 'TikTok calibra o bitrate: 12 Mbps');
  assert(tt.platform && tt.platform.id === 'tiktok' && tt.platform.targetLufs === -14 && tt.platform.deadZoneBottomPx === 320, 'TikTok viaja com targetLufs -14 + zona 320px no MappedPreset');
  const yt = mapExportPreset({ resolution: '480p', fps: 30, codec: 'h264', platform: 'youtube' });
  assert(yt.supported === true && yt.shortSide === 1080 && yt.bitrate === 15_000_000, 'YouTube: 1080 + 15 Mbps');
  // universal: soma LUFS+zona, resolução e bitrate seguem a escolha da UI
  const uni = mapExportPreset({ resolution: '720p', fps: 30, codec: 'h264', platform: 'universal' });
  assert(uni.supported === true && uni.shortSide === 720 && uni.bitrate === 25_000_000, 'Universal: 720p pedido → 720p entregue, bitrate default 25 (a UI manda)');
  assert(uni.platform && uni.platform.targetLufs === -14 && uni.platform.deadZoneBottomPx === 300, 'Universal soma LUFS -14 + zona 300px');
  // SEM plataforma: o fluxo genérico de hoje, byte a byte (regressão zero)
  const noPlat = mapExportPreset({ resolution: '480p', fps: 30, codec: 'h264' });
  assert(noPlat.supported === true && noPlat.shortSide === 480 && noPlat.bitrate === 25_000_000 && noPlat.platform === undefined, 'SEM plataforma: 480p→480p, 25 Mbps, platform undefined (regressão zero, spec §5)');
  // param explícito de bitrate vence a plataforma (a régua mais específica é a da chamada)
  const explicit = mapExportPreset({ resolution: '1080p', fps: 30, codec: 'h264', platform: 'tiktok', bitrateMbps: 40 });
  assert(explicit.bitrate === 40_000_000, 'bitrate EXPLÍCITO da UI vence o preset (40 > 12)');
  // honest-fail J11 segue sendo a lei COM plataforma
  const badPlat = mapExportPreset({ resolution: '1080p', fps: 120, codec: 'h264', platform: 'tiktok' });
  assert(badPlat.supported === false && badPlat.motivo.includes('fps'), 'honest-fail J11 intacto com plataforma (120 fps continua morto)');

  // zona morta escalada pro canvas do projeto (a régua do audit a2.safe)
  const ttMapped = mapExportPreset({ resolution: '1080p', fps: 30, codec: 'h264', platform: 'tiktok' });
  assert(platformDeadZonePx(ttMapped.platform, 1920) === Math.round((320 * 1920) / 1492), `TikTok em projeto 1080×1920: zona ${platformDeadZonePx(ttMapped.platform, 1920)}px (320 escalado pela altura)`);
  assert(platformDeadZonePx(ttMapped.platform, 1492) === 320, 'TikTok em projeto 900×1492: zona 320px EXATA (o canvas da plataforma)');
  assert(platformDeadZonePx(undefined, 1920) === null && platformDeadZonePx(yt.platform, 1920) === null, 'sem preset ou sem zona (YouTube) → null (o genérico % segue)');

  /* ---------------- resumo ---------------- */
  hr('RESUMO');
  if (failures.length) {
    console.log(`[t29-verify] ✗ ${failures.length} falha(s) em ${checks} asserções:`);
    for (const f of failures) console.log(`  ✗ ${f}`);
    process.exitCode = 1;
  } else {
    console.log(`[t29-verify] ✓ OK — ${checks} asserções, 0 falhas.`);
    console.log('[t29-verify] mapeamento honesto verificado em Node puro (prova reproduzível).');
  }
} catch (err) {
  console.error('[t29-verify] ERRO fatal:', err && err.message ? err.message : err);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
