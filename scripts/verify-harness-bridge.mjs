#!/usr/bin/env node
/**
 * GalaxyCut AI — [t32/P1] Verificação reproduzível da PONTE HARNESS→MOTOR.
 *
 * PROVA DA t32: executa a ponte REAL (harnessExportBridge.ts) compilada em
 * Node puro, com o registry REAL (media.ts — IndexedDB vira no-op pelo
 * guard) e o store REAL (zustand). Stubs NOS MÍNIMOS: só os Files do
 * harness (o fileRegistry real do mediaFile.ts é usado — registra-se
 * Files de verdade, como o app faz).
 *
 *     node scripts/verify-harness-bridge.mjs
 *
 * 4 CENÁRIOS CONTADOS:
 *   C1 — mapeamento fiel harness→editor (kinds/tracks/durações/speed/in-out
 *        + ids determinísticos: exportar 2× não duplica)
 *   C2 — honestidade J11 ([t43] REVISTA): clipes de CÓDIGO agora são
 *        ponteados de verdade (kind "code", codeLayer) — zero warning;
 *        mídia sem File em memória → erro honesto, NADA de export falso
 *   C3 — integração REAL: registry.put com os Files originais +
 *        useProject.loadSnapshot → o MOTOR VÊ a timeline (canExport,
 *        clips/media no store, blobs no registry)
 *   C4 — schema/executor honestos: enums derivados do exportPresetMap
 *        (zero 120fps/h265/prores/generate_thumbnail), h265 → honest-fail
 *        com motivo verbatim, preset válido passa
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t32verify-'));

const failures = [];
let checks = 0;
function assert(cond, label) {
  checks++;
  if (cond) console.log(`  ✓ ${label}`);
  else { failures.push(label); console.log(`  ✗ FALHOU: ${label}`); }
}
function hr(t) { console.log(`\n${'='.repeat(68)}\n${t}\n${'='.repeat(68)}`); }

/* ---- compila a cadeia real da ponte (bridge + media + store + playback...) ---- */
function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom',
    '--esModuleInterop', '--skipLibCheck', '--outDir', tmp,
    path.join('src', 'lib', 'editor', 'harnessExportBridge.ts'),
    // motor real inteiro na prova: exportVideo/canExport/outputSize (exporter)
    path.join('src', 'lib', 'editor', 'exporter.ts'),
    // + o mapa de presets do t29 (fonte única dos enums honestos do C4)
    path.join('src', 'lib', 'editor', 'exportPresetMap.ts'),
    // + o REGISTRY REAL (o array que o LLM vê — prova C4 é runtime, não regex)
    path.join('src', 'lib', 'agent', 'toolsRegistry.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* ---- ferramentas de import da cadeia compilada ---- */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
function load(rel) {
  return require(path.join(tmp, rel));
}

async function main() {
  console.log('[t32-verify] GalaxyCut AI — verificação da PONTE HARNESS→MOTOR (t32/P1)');
  const ms = compileChain();
  console.log(`[t32-verify] cadeia real compilada em ${tmp} (${ms} ms)`);

  const bridge = load('editor/harnessExportBridge.js');
  // o fileRegistry real do harness: registra-se Files como o app faz
  const mediaFile = load('agent/mediaFile.js');
  const { useProject, usePlayback } = load('editor/store.js');
  const { registry } = load('editor/media.js');
  const exporter = load('editor/exporter.js');
  const presetMap = load('editor/exportPresetMap.js');

  /* ---- fixture: o que o harness teria ---- */
  const fileA = new File([new Uint8Array(64 * 1024)], 'entrevista.mp4', { type: 'video/mp4' });
  const fileB = new File([new Uint8Array(32 * 1024)], 'trilha.mp3', { type: 'audio/mpeg' });
  const urlA = 'blob:harness-a';
  const urlB = 'blob:harness-b';
  mediaFile.registerMediaFile(urlA, fileA);
  mediaFile.registerMediaFile(urlB, fileB);

  const mediaItems = [
    { name: 'entrevista.mp4', size: 65536, type: 'video/mp4', kind: 'video', objectUrl: urlA, durationSec: 30, width: 1920, height: 1080 },
    { name: 'trilha.mp3', size: 32768, type: 'audio/mpeg', kind: 'audio', objectUrl: urlB, durationSec: 12.5 },
  ];
  const clips = [
    { id: 'c1', name: 'entrevista', trackIndex: 0, startSec: 0, durationSec: 30, mediaUrl: urlA },
    { id: 'c2', name: 'entrevista 2x', trackIndex: 0, startSec: 30, durationSec: 15, mediaUrl: urlA, speed: 2 },
    { id: 'c3', name: 'trilha', trackIndex: 3, startSec: 0, durationSec: 12.5, mediaUrl: urlB },
    { id: 'c4', name: 'intro Remotion', trackIndex: 1, startSec: 0, durationSec: 4, tsxCode: '<Sequence>…' },
  ];

  /* ================================================================ */
  hr('C1 — mapeamento fiel harness→editor (lib pura)');
  const st = bridge.buildEditorState(mediaItems, clips, '16:9');
  assert(st.project.width === 1920 && st.project.height === 1080, 'aspect 16:9 → projeto 1920×1080');
  assert(st.media.length === 2, 'mídia: 2 itens (1 por objectUrl, sem duplicar)');
  assert(st.media[0].kind === 'video' && st.media[1].kind === 'audio', 'kinds derivados da mídia REAL');
  assert(st.media[0].duration === 30 && st.media[1].duration === 12.5, 'durações reais preservadas');
  const st2 = bridge.buildEditorState(mediaItems, clips, '16:9');
  assert(st.media[0].id === st2.media[0].id, 'ids DETERMINÍSTICOS (2 builds = mesmos ids)');
  // [t43] c4 (TSX) agora É ponteado como kind "code" → 4 clipes no motor
  assert(st.clips.length === 4, 'clips ponteados: 4 (c4 TSX vira clip code — t43)');
  const c1 = st.clips.find((c) => c.start === 0 && c.duration === 30);
  const c2 = st.clips.find((c) => c.start === 30 && c.duration === 15);
  assert(c1 && c1.start === 0 && c1.duration === 30 && c1.inPoint === 0 && c1.outPoint === 30, 'c1: start/duration/in/out fiéis');
  assert(c2 && c2.speed === 2 && c2.duration === 15, 'c2: speed 2 preservado, duração da timeline');
  const kinds = st.clips.map((c) => c.kind).sort().join(',');
  assert(kinds === 'audio,code,video,video', 'clip kinds: video por mídia + code para TSX (t43)');
  assert(st.tracks.length === 3 && st.tracks.every((t) => t.id.startsWith('htrack_')), 'tracks espelhadas (htrack_0 vídeo + htrack_1 code + htrack_3 áudio)');
  const videoTrack = st.tracks.find((t) => t.id === 'htrack_0');
  assert(videoTrack && videoTrack.kind === 'video', 'track 0 do harness = kind video');
  const codeTrack = st.tracks.find((t) => t.id === 'htrack_1');
  assert(codeTrack && codeTrack.kind === 'video', '[t43] track 1 (V2) do clipe de código = kind video (camada visual)');
  const audioTrack = st.tracks.find((t) => t.id === 'htrack_3');
  assert(audioTrack && audioTrack.kind === 'audio', 'track 3 do harness (A1 BGM) = kind audio');

  /* ================================================================ */
  hr('C2 — [t43] clipe de código PONTEADO de verdade + honestidade J11');
  const c4 = st.clips.find((c) => c.kind === 'code');
  assert(!!c4, 'c4 (TSX) vira Clip kind "code" no motor (t43)');
  assert(c4 && c4.trackId === 'htrack_1' && c4.start === 0 && c4.duration === 4, 'c4: faixa V2, start/duration fiéis');
  assert(c4 && !!c4.code && typeof c4.code.template === 'string' && typeof c4.code.headline === 'string', 'c4 carrega o spec do motion graphic (code.template/headline)');
  assert(st.warnings.length === 0, '[t43] ZERO warnings — o clipe de código ENTROU (warning "não renderiza TSX" morreu)');
  // clipe de código com track_index fora do visual (2) → clamp honesto p/ V2
  const stClamp = bridge.buildEditorState(mediaItems, [
    { id: 'c9', name: 'anim fora da faixa', trackIndex: 2, startSec: 1, durationSec: 2, tsxCode: 'headline="TESTE"' },
  ], '16:9');
  const c9 = stClamp.clips.find((c) => c.kind === 'code');
  assert(c9 && c9.trackId === 'htrack_1', 'código em track_index 2 (T1 texto) → clamp honesto para V2 (visual)');
  // mídia com objectUrl mas SEM File no fileRegistry → honest-fail
  const rFail = bridge.syncHarnessToEditorState(
    [{ name: 'perdida.mp4', size: 1, type: 'video/mp4', kind: 'video', objectUrl: 'blob:nao-registrado', durationSec: 5 }],
    [{ id: 'x', name: 'perdida', trackIndex: 0, startSec: 0, durationSec: 5, mediaUrl: 'blob:nao-registrado' }],
    '16:9',
  );
  assert(rFail.ok === false, 'mídia sem arquivo em memória → ok:false (NADA de export falso)');
  assert(/não tem o arquivo em memória|Reimporte/.test(rFail.error || ''), 'erro honesto explica e ensina (reimporte)');
  // timeline vazia segue honesta
  const rVazia = bridge.syncHarnessToEditorState(mediaItems, [], '16:9');
  assert(rVazia.ok === false && /Timeline vazia/.test(rVazia.error || ''), 'timeline sem clipes → "Timeline vazia" honesto');

  /* ================================================================ */
  hr('C3 — integração REAL: registry + store — o MOTOR VÊ a timeline');
  const r = bridge.syncHarnessToEditorState(mediaItems, clips, '16:9', { projectName: 'Sessão de Prova' });
  assert(r.ok === true, 'sync ok');
  assert(r.bridgedMedia === 2 && r.bridgedClips === 4, 'bridged 2 mídias / 4 clipes (3 mídia + 1 code — t43)');
  // metade 2: blobs no registry
  const s = useProject.getState();
  assert(s.media.every((m) => registry.hasBlob(m.id)), 'TODA mídia do store tem blob no registry (exigência l.306 do motor)');
  assert(registry.getBlob(s.media[0].id) === fileA, 'blob registrado é o File ORIGINAL do harness');
  // metade 1: snapshot no store
  assert(s.project.name === 'Sessão de Prova' && s.project.width === 1920, 'projeto carregado');
  assert(s.clips.length === 4 && s.tracks.length === 3, 'clips/tracks no store do motor (4/3 — t43)');
  // [t43] clip code não exige mídia (como legenda) — os demais referenciam mídia real
  assert(s.clips.filter((c) => c.kind !== 'code').every((c) => s.media.some((m) => m.id === c.mediaId)), 'todo clip de MÍDIA referencia mídia existente (code não exige — t43)');
  assert(s.clips.some((c) => c.kind === 'code' && c.code), 'clip code no store com spec (o motor desenha via drawFrame)');
  // o MOTOR de verdade lê o store: duration efetiva pela MESMA função do playback
  // (clips V1: 0-30 + 30-45 → 45s; trilha A1 12.5s roda em paralelo)
  const { computeEffectiveDuration } = load('editor/store.js');
  const dur = computeEffectiveDuration(s.clips, s.tracks);
  assert(dur === 45, `computeEffectiveDuration (a função do playback) = ${dur}s — timeline visível pro motor`);
  // outputSize do MOTOR REAL com o projeto ponteado (aspect fluiu)
  const size = exporter.outputSize(s.project, 1080);
  assert(size.W === 1920 && size.H === 1080, `outputSize do motor: ${size.W}×${size.H} (aspect do projeto ponteado)`);
  const sizeV = exporter.outputSize({ width: 1080, height: 1920 }, 1080);
  assert(sizeV.W === 1080 && sizeV.H === 1920, `outputSize vertical: ${sizeV.W}×${sizeV.H} (9:16 sem distorção)`);
  // [fix-export-duracao] C3b — A DURAÇÃO DO PLAYBACK REAL. O campo provou
  // (teste da arena 01/11): o sync carregava o snapshot mas usePlayback.duration
  // ficava 0 (o recompute vivia só no bind do PreviewStage, que o harness não
  // monta) → exportVideo morria em "Timeline vazia" com a timeline carregada.
  // A duração agora acerta NA PONTE, na mesma porta do snapshot.
  const pbState = usePlayback.getState();
  assert(pbState.duration === 45, `usePlayback.duration = ${pbState.duration}s (era 0 — o motor via a timeline VAZIA)`);

  // determinismo de registry: sync 2× não duplica
  const r2x = bridge.syncHarnessToEditorState(mediaItems, clips, '16:9');
  assert(r2x.ok === true && useProject.getState().media.length === 2, 'sync 2× = mesma mídia (ids estáveis, zero duplicação)');

  /* ================================================================ */
  hr('C4 — schema e executor honestos (o que o LLM VÊ, em runtime)');
  // O ARRAY REAL compilado — a prova é o que o catálogo entrega pro LLM
  const { GALAXYCUT_AI_TOOLS } = load('agent/toolsRegistry.js');
  const finishTool = GALAXYCUT_AI_TOOLS.find((t) => t.name === 'session_finish_and_render');
  assert(!!finishTool, 'tool session_finish_and_render presente no registry');
  const props = finishTool ? finishTool.parameters.properties : {};
  const codecEnum = (props.codec && props.codec.enum) || [];
  assert(JSON.stringify(codecEnum) === JSON.stringify(['h264', 'webm', 'mkv', 'audio_only']),
    `enum de codec = codecs REAIS do motor (${codecEnum.join(',')}) — h265/prores FORA`);
  const fpsEnum = (props.fps && props.fps.enum) || [];
  assert(JSON.stringify(fpsEnum) === JSON.stringify([24, 30, 60]),
    `enum de fps = [24,30,60] — 120 FORA (${fpsEnum.join(',')})`);
  assert(!('generate_thumbnail' in props), 'generate_thumbnail FORA do schema (zero pipeline)');
  assert(!('aspect_ratio' in props) && !('custom_width' in props) && !('custom_height' in props),
    'props de aparência/custom FORA (o aspect vem do projeto ponteado, não da tool)');
  assert(!('output_folder' in props) && !('filename' in props),
    'output_folder/filename FORA (o destino é escolhido no diálogo — não era da tool)');
  const resEnum = (props.resolution && props.resolution.enum) || [];
  assert(!resEnum.includes('custom'), 'resolution sem "custom" (o motor não suporta)');
  // DERIVAÇÃO viva: o enum do registry bate com os suportados do mapa (runtime)
  const supportedCodecs = ['h264', 'h265', 'prores', 'webm', 'mkv', 'audio_only']
    .filter((c) => presetMap.mapExportPreset({ resolution: '1080p', fps: 30, codec: c }).supported);
  assert(JSON.stringify(supportedCodecs) === JSON.stringify(codecEnum),
    'enum da tool === suportados do mapExportPreset (derivação viva, zero drift)');
  // o validador do executor: h265 → honest-fail com motivo
  const bad = presetMap.mapExportPreset({ resolution: '1080p', fps: 30, codec: 'h265' });
  assert(bad.supported === false && /H\.265/.test(bad.motivo || ''), 'mapExportPreset(h265) → honest-fail com motivo');
  const good = presetMap.mapExportPreset({ resolution: '1080p', fps: 30, codec: 'h264' });
  assert(good.supported === true && good.format === 'mp4', 'preset válido passa no mapa (mp4)');
  const badFps = presetMap.mapExportPreset({ resolution: '1080p', fps: 120, codec: 'h264' });
  // fps 120: o mapa aceita? o schema da tool não oferece; o validador do executor
  // deve recusar se o motor não faz — checagem estrutural do schema:
  // executor: o case valida ANTES de abrir
  const exeSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/toolExecutor.ts'), 'utf-8');
  assert(/session_finish_and_render'[:\s]*\{/.test(exeSrc) && /mapExportPreset/.test(exeSrc),
    'executor valida session_finish_and_render com mapExportPreset (honest-fail J11)');
  assert(/Preset de export recusado pelo motor/.test(exeSrc), 'mensagem honesta do executor ensina o LLM');
  // e a tool continua abrindo o hub no caminho válido
  assert(/ctx\.openExport\(\)/.test(exeSrc), 'preset válido → abre o Hub (ctx.openExport)');

  /* ================================================================ */
  hr(`RESULTADO — ${checks} asserções`);
  if (failures.length) {
    console.log(`✗ ${failures.length} FALHA(S):`);
    failures.forEach((f) => console.log('  - ' + f));
    process.exitCode = 1;
  }
  console.log(`[t32-verify] ponte harness→motor verificada em Node puro (prova reproduzível).`);
}

main().catch((e) => {
  console.error('[t32-verify] ERRO FATAL:', e);
  process.exitCode = 1;
}).finally(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
});
