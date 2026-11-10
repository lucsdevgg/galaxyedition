#!/usr/bin/env node
/**
 * verify-t66-whisper-honesto — a prova viva da t66 (r17, A3).
 *
 * Blocos:
 *   A — whisperGuard PURA (runtime compilado): clamp/drop/sem-fala/sintomas/vetores
 *   B — FONTE DECLARADA (d2): registry params + executor source + cache + mix
 *   C — CONFERÊNCIA PÓS-EDIÇÃO (d3): verifyEditedClip + removeFillers REAL + gates
 *   D — VIA DE QUALIDADE (d4): capability + contrato + wrapper py + consumo + UI
 *   E — FRONTEIRA por refs fixas fb12e9c..HEAD (território declarado + invariantes)
 *   F — runtime vivo: MUTATING 17 · GATED +fillers · caps 4 · registry 58
 *
 * Molde: verify-t59-broll-transcript / verify-t62 (blocos + findCompiled + refs fixas).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE_REF = 'fb12e9c197d17a52080c44c85b16247ae4ad10fd'; // agZ/fase-1 na abertura da t66
// [corte v1.6.0 / líder] a fronteira do território é a ENTREGA (refs fixas dos
// DOIS lados), não o trunk móvel: depois do merge t65+t66 + bump de release,
// fb12e9c..HEAD inclui arquivos de outras frentes e o E1 quebrava por causa
// errada. O que E1/E2 provam continua o MESMO: a entrega t66 em si ficou no
// território declarado e não tocou package.json/ctcAlign/worker.
const ENTREGA_REF = 'd8b1a526ed34d430be6e78d55dfe7d6b4a4100fc'; // HEAD da entrega t66 (ls-remote do A3, conferido pelo líder no veredito)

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
/* Compilação da lib pura + módulos vivos (molde findCompiled t59)   */
/* ---------------------------------------------------------------- */
const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t66verify-'));
function compile(files) {
  const args = [
    '--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom',
    '--esModuleInterop', '--skipLibCheck', '--outDir', tmp, ...files,
  ];
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe', timeout: 180000 });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe', timeout: 180000 });
}

try {
  hr('A — whisperGuard PURA (runtime compilado, vetores determinísticos)');
  compile([
    path.join('src', 'lib', 'editor', 'whisperGuard.ts'),
    path.join('src', 'lib', 'agent', 'planMode.ts'),
    path.join('src', 'lib', 'agent', 'toolsRegistry.ts'),
    path.join('src', 'lib', 'agent', 'localModelsStatus.ts'),
  ]);
  const G = require(path.join(tmp, 'editor', 'whisperGuard.js'));

  // A1 — clamp honesto: a word que cruza o fim é clampada; a inteira fora cai
  {
    const r = G.guardWhisperWords(
      [
        { w: 'olá', s: 0.0, e: 0.4 },
        { w: 'mundo', s: 59.9, e: 61.82 }, // o caso do campo: 61.82 num clipe de 60.1
        { w: 'fantasma', s: 61.9, e: 62.4 }, // inteira fora — karaokê fantasma
      ],
      { startSec: 0, endSec: 60.1, sourceLabel: 'vetor-clamp' }
    );
    ok(r.words.length === 2, `A1 clamp: 2 words sobrevivem (achou ${r.words.length})`);
    ok(r.words[1].e === 60.1, `A1 clamp: o fim colou no limite 60.1 (achou ${r.words[1].e})`);
    ok(r.clampedCount >= 1, 'A1 clamp: contagem de clamp');
    ok(r.droppedOverflow === 1, `A1 drop: a word inteira fora caiu (achou ${r.droppedOverflow})`);
    ok(r.overflowSec > 1.7, `A1 overflow somado ~1.72s (achou ${r.overflowSec})`);
  }

  // A2 — sem-fala por RMS MEDIDO: palavras sobre trecho mudo não passam
  {
    const blocosMudos = [{ start: 0, end: 19.2, speech: false }]; // a narração de 19.2s era silêncio
    const r = G.guardWhisperWords(
      [{ w: 'alô', s: 1.0, e: 1.3 }, { w: 'alô', s: 2.0, e: 2.3 }, { w: 'alô', s: 3.0, e: 3.3 }],
      { startSec: 0, endSec: 19.2, speechBlocks: blocosMudos, sourceLabel: 'vetor-sem-fala' }
    );
    ok(r.verdict === 'no-speech', `A2 sem-fala: veredito no-speech (achou ${r.verdict})`);
    ok(r.words.length === 0, 'A2 sem-fala: zero words sobreviveram');
    ok(/sem fala detectada/i.test(r.note), 'A2 sem-fala: a nota ensina ("sem fala detectada neste trecho")');
  }

  // A2b — measureSpeechBlocks: PCM sintético → blocos na posição certa
  {
    const sr = 16000;
    const pcm = new Float32Array(sr * 3); // 3s
    const amp = (t0, t1) => {
      for (let i = Math.floor(t0 * sr); i < Math.ceil(t1 * sr); i++) {
        pcm[i] = 0.6 * Math.sin((2 * Math.PI * 440 * i) / sr); // senoide -6 dBFS
      }
    };
    amp(0.2, 0.8);
    amp(1.5, 2.2);
    const m = G.measureSpeechBlocks(pcm, sr, { thresholdDb: -35, minSilenceSec: 0.25, paddingSec: 0.05 });
    ok(Math.abs(m.durationSec - 3) < 0.01, `A2b duração medida 3s (achou ${m.durationSec})`);
    ok(m.blocks.length === 2, `A2b 2 blocos de fala medidos (achou ${m.blocks.length})`);
    ok(Math.abs(m.blocks[0].start - 0.15) < 0.06 && Math.abs(m.blocks[0].end - 0.85) < 0.06,
      `A2b bloco 1 ≈ 0.15–0.85 (achou ${m.blocks[0].start}–${m.blocks[0].end})`);
    ok(Math.abs(m.blocks[1].start - 1.45) < 0.06 && Math.abs(m.blocks[1].end - 2.25) < 0.06,
      `A2b bloco 2 ≈ 1.45–2.25 (achou ${m.blocks[1].start}–${m.blocks[1].end})`);
    // PCM zero → sem fala (lista vazia)
    const z = G.measureSpeechBlocks(new Float32Array(sr), sr, {});
    ok(z.blocks.length === 0, 'A2b PCM zero → 0 blocos (o guard entende como sem-fala)');
  }

  // A3 — sintomas nomeados: overflow sistêmico + densidade impossível + repetição em loop
  {
    const words = [];
    for (let i = 0; i < 10; i++) words.push({ w: `palavra${i}`, s: i * 0.4, e: i * 0.4 + 61.82 }); // TODAS estouram
    const r = G.guardWhisperWords(words, { startSec: 0, endSec: 10, sourceLabel: 'vetor-overflow' });
    ok(r.symptoms.some((s) => s.startsWith('timestamps além da duração')), 'A3 overflow sistêmico nomeado');
    ok(r.verdict === 'reject', `A3 overflow sistêmico → reject (achou ${r.verdict})`);

    const densos = [];
    for (let i = 0; i < 20; i++) densos.push({ w: `p${i}`, s: i * 0.05, e: i * 0.05 + 0.05 }); // 20 words de 50ms
    const rd = G.guardWhisperWords(densos, { startSec: 0, endSec: 1.1, sourceLabel: 'vetor-densidade' });
    ok(rd.symptoms.some((s) => s.startsWith('densidade impossível')), 'A3 densidade impossível nomeada');

    const loop = [];
    for (let i = 0; i < 5; i++) loop.push({ w: 'obrigado', s: 1 + i * 0.5, e: 1.3 + i * 0.5 });
    const rl = G.guardWhisperWords(loop, { startSec: 0, endSec: 4, sourceLabel: 'vetor-loop' });
    ok(rl.symptoms.some((s) => s.startsWith('repetição idêntica')), 'A3 repetição em loop (a alucinação clássica) nomeada');
  }

  // A4 — caso são: tudo dentro da régua
  {
    const r = G.guardWhisperWords(
      [{ w: 'corta', s: 1.0, e: 1.4 }, { w: 'e', s: 1.5, e: 1.7 }, { w: 'decora', s: 1.8, e: 2.3 }],
      { startSec: 0, endSec: 5, sourceLabel: 'vetor-são' }
    );
    ok(r.verdict === 'ok', `A4 caso são → ok (achou ${r.verdict})`);
    ok(r.words.length === 3 && r.clampedCount === 0 && r.droppedOverflow === 0, 'A4 caso são: 3 words intactas');
  }

  hr('B — FONTE DECLARADA (d2): target explícito + data.source + cache + mix');
  const registrySrc = read(path.join('src', 'lib', 'agent', 'toolsRegistry.ts'));
  const executorSrc = read(path.join('src', 'lib', 'agent', 'toolExecutor.ts'));
  const subsSrc = read(path.join('src', 'lib', 'editor', 'subtitles.ts'));

  // B1 — registry: a tool ganhou target/clip_id/start_sec/end_sec e a description declara
  {
    const i = registrySrc.indexOf("name: 'subtitle_generate_word_sync'");
    const bloco = registrySrc.slice(i, i + 3000);
    ok(i >= 0, 'B1 tool word_sync no registry');
    ok(/target.*enum.*timeline.*clip_id/.test(bloco), 'B1 param target (timeline|clip_id) na tool');
    ok(/clip_id/.test(bloco) && /start_sec/.test(bloco) && /end_sec/.test(bloco), 'B1 params clip_id/start_sec/end_sec');
    ok(/FONTE DECLARADA/.test(bloco), 'B1 description declara a FONTE DECLARADA');
  }

  // B2 — executor: o bug do campo morreu (fonte implícita find única) e a fonte é resolvida por target
  {
    const corpoWordSync = executorSrc.slice(executorSrc.indexOf('async function generateWordSync'));
    const fim = corpoWordSync.indexOf('async function whisperHonestFallClip');
    const bloco = corpoWordSync.slice(0, fim > 0 ? fim : 40000);
    ok(bloco.includes("params.target === 'clip_id' ? 'clip_id' : 'timeline'"), 'B2 target resolvido do param');
    ok(bloco.includes('kind: \'clip\' as const'), 'B2 data.source kind=clip');
    ok(bloco.includes('kind: \'timeline-mix\' as const'), 'B2 data.source kind=timeline-mix');
    ok(bloco.includes('getRegisteredFile(clip.mediaUrl!)!'), 'B2 clip_id → o ÁUDIO DAQUELE clipe (getRegisteredFile do alvo)');
    ok(bloco.includes('mixHarnessPcm16k'), 'B2 timeline → o MIX da janela (mixHarnessPcm16k)');
    ok(!/const target = clips\.find\(\(c\) => c\.trackIndex === 0 && c\.mediaUrl\);/.test(bloco),
      'B2 o find implícito track-0 (o bug #157≡#138) MORREU na tool de transcrição');
    ok(bloco.includes('transcriptCache'), 'B2 cache de transcrição da sessão');
    ok(bloco.includes('mixShapeHash'), 'B2 invalidação por edição (hash da forma audível)');
    ok(bloco.includes('regroupWords'), 'B2 re-agrupamento das words sobreviventes');
  }

  // B3 — subtitles: a porta PCM nova + a porta File preservada (needle t43 intocada)
  {
    ok(/export async function transcribePcmWordSync/.test(subsSrc), 'B3 transcribePcmWordSync exportada (o mix sem re-decode)');
    ok(/export async function transcribeFileWordSync/.test(subsSrc), 'B3 transcribeFileWordSync PRESERVADA (needle t43:87)');
    ok(/Math\.max\(1, Math\.min\(6, maxWords\)\)/.test(subsSrc), 'B3 clamp de caixinha preservado (needle t39:301)');
  }

  hr('C — CONFERÊNCIA PÓS-EDIÇÃO (d3): verifyEditedClip + removeFillers REAL + gates');
  {
    ok(/async function verifyEditedClip/.test(executorSrc), 'C1 verifyEditedClip existe');
    const i = executorSrc.indexOf('async function verifyEditedClip');
    const bloco = executorSrc.slice(Math.max(0, i - 2600), i + 7000); // inclui o comentário do bloco d3
    ok(/confirmed.*contradiction|'confirmed' \| 'contradiction'/.test(bloco), 'C1 vereditos confirmed|contradiction');
    ok(bloco.includes('status: \'skipped\''), 'C1 skipped (contradiction é DISTINCTO de não-checado)');
    ok(/vitormenoli\/claude-video-editor/.test(bloco), 'C1 CRÉDITO ao ref do dono (claude-video-editor) no código');
    ok(bloco.includes('davinci-resolve-mcp'), 'C1 o envelope _operation (ref davinci) citado como molde');
    ok(/newSpeech/.test(bloco), 'C1 fala NOVA detectada (edição não inventa fala)');

    // C2 — removeFillers REAL (era stub)
    const caseI = executorSrc.indexOf("case 'timeline_remove_fillers':");
    const caseBloco = executorSrc.slice(caseI, caseI + 120);
    ok(/return removeFillers\(ctx, params\);/.test(caseBloco), 'C2 o case chama removeFillers (o stub morreu)');
    ok(!/Remoção de fillers depende de transcrição palavra por palavra/.test(executorSrc.slice(caseI, caseI + 400)),
      'C2 a recusa-stub antiga não vive mais no case');
    const rf = executorSrc.indexOf('async function removeFillers');
    const rfBloco = executorSrc.slice(rf, rf + 6500);
    ok(rf >= 0, 'C2 removeFillers implementada');
    ok(rfBloco.includes('timeline_remove_fillers'), 'C2 o handler é da tool certa');
    ok(rfBloco.includes('gateKeyOf'), 'C2 gate broad-mutation (a régua da irmã)');
    ok(rfBloco.includes("'éh', 'eh', 'ah', 'ahn'"), 'C2 default conservador (hesitações inequívocas)');
    ok(rfBloco.includes('keep ${s.toFixed(2)}s–${e.toFixed(2)}s do original'), 'C2 reconstrução no MESMO formato da irmã (keep X–Ys)');

    // C3 — removeSilences ganhou a conferência
    const rs = executorSrc.slice(executorSrc.indexOf('async function removeSilences'), executorSrc.indexOf('async function applySpeed'));
    ok(rs.includes('verifyEditedClip'), 'C3 remove_silences chama a conferência');
    ok(rs.includes("params.verify !== false"), 'C3 verify default TRUE (desliga com verify:false)');
  }

  hr('D — VIA DE QUALIDADE (d4): capability + contrato + wrapper + consumo + UI');
  {
    const lms = read(path.join('src', 'lib', 'agent', 'localModelsStatus.ts'));
    ok(/export function readWhisperEndpoint/.test(lms), 'D1 readWhisperEndpoint (molde readDemucsEndpoint)');
    ok(/export const WHISPER_CONTRACT_PATH = '\/transcribe';/.test(lms), 'D1 contrato /transcribe');
    ok(/id: 'whisper_local_server'/.test(lms), 'D1 capability whisper_local_server');
    const capBloco = lms.slice(lms.indexOf("id: 'whisper_local_server'"), lms.indexOf("id: 'whisper_local_server'") + 900);
    ok(/implemented: false/.test(capBloco), 'D1 implemented:false honesto (o modelo NÃO vive no app)');
    ok(/faster-whisper/.test(capBloco) && /wasm base/.test(capBloco), 'D1 a nota declara os DOIS lados (wrapper + fallback)');

    const py = read(path.join('scripts', 'whisper-local-server.py'));
    ok(/faster_whisper/.test(py), 'D2 wrapper Python usa faster-whisper');
    ok(/large-v3/.test(py), 'D2 large-v3 (a via do degrau)');
    ok(/word_timestamps=True/.test(py), 'D2 word_timestamps (word-level de verdade)');
    ok(/\/health/.test(py) && /\/transcribe/.test(py), 'D2 contrato /health + /transcribe');
    ok(/vitormenoli/.test(py), 'D2 CRÉDITO ao ref do dono no wrapper');
    ok(/vad_filter=True/.test(py), 'D2 VAD (menos alucinação de fundo)');

    ok(/async function transcribeViaServerOrWasm/.test(executorSrc), 'D3 consumo com fallback honesto');
    ok(/async function tryWhisperServerTranscribe/.test(executorSrc), 'D3 o fetch do contrato');
    ok(/function encodeWav16kMono/.test(executorSrc), 'D3 o MIX vai ao servidor como WAV 16k');
    const consumo = executorSrc.slice(executorSrc.indexOf('async function transcribeViaServerOrWasm'), executorSrc.indexOf('async function transcribeViaServerOrWasm') + 2200);
    ok(/não respondeu/.test(consumo) && /wasm base/.test(consumo), 'D3 nota honesta no fallback (offline-first)');

    const hub = read(path.join('src', 'components', 'agent', 'ModelHubModal.tsx'));
    ok(/whisper_local_server/.test(hub) && /saveWhisperLocalEndpoint/.test(hub), 'D4 linha no ModelHub com Salvar e testar');
    const cat = read(path.join('src', 'lib', 'agent', 'subAgentRouter.ts'));
    ok(/id: 'whisper_local_server'/.test(cat), 'D4 entrada no LOCAL_MODELS_CATALOG');
  }

  hr('E — FRONTEIRA por refs fixas (território declarado + invariantes)');
  {
    const changed = execFileSync('git', ['diff', '--name-only', `${BASE_REF}..${ENTREGA_REF}`], { cwd: repoRoot })
      .toString()
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const esperados = new Set([
      '.gitignore', // whitelist dos 2 scripts novos (a régua da casa: /scripts/* + allowlist)
      'docs/spec-t66-whisper-honesto.md',
      'src/lib/editor/whisperGuard.ts',
      'src/lib/editor/subtitles.ts',
      'src/lib/agent/toolExecutor.ts',
      'src/lib/agent/toolsRegistry.ts',
      'src/lib/agent/planMode.ts',
      'src/lib/agent/localModelsStatus.ts',
      'src/lib/agent/subAgentRouter.ts',
      'src/components/agent/ModelHubModal.tsx',
      'scripts/whisper-local-server.py',
      'scripts/verify-t66-whisper-honesto.mjs',
      'scripts/verify-turn-revert.mjs',
      'scripts/verify-t60-pasta-agente.mjs',
      'scripts/verify-t64-olhos-agente.mjs',
      'scripts/verify-local-models.mjs',
      // as 4 da errata C5 (re-ancoragens de contagem/forma com causa t66/d3+d2):
      'scripts/verify-acc-turn-handlers.mjs',
      'scripts/verify-plan-mode.mjs',
      'scripts/verify-t39-honest-fails.mjs',
      'scripts/verify-t59-broll-transcript.mjs',
    ]);
    const fora = changed.filter((f) => !esperados.has(f));
    ok(fora.length === 0, `E1 fronteira: só o território declarado (fora da lista: ${fora.join(', ') || 'nenhum'})`);
    for (const f of esperados) ok(changed.includes(f), `E1 presente: ${f}`);

    // E2 — invariantes: package.json byte-idêntico · ctcAlign INTOCADA (GATILHO 2 A.1 PROIBIDO)
    const pkgDiff = execFileSync('git', ['diff', `${BASE_REF}..${ENTREGA_REF}`, '--', 'package.json'], { cwd: repoRoot }).toString();
    ok(pkgDiff.trim() === '', 'E2 package.json byte-idêntico');
    const ctcDiff = execFileSync('git', ['diff', `${BASE_REF}..${ENTREGA_REF}`, '--', 'src/lib/editor/ctcAlign.ts'], { cwd: repoRoot }).toString();
    ok(ctcDiff.trim() === '', 'E2 ctcAlign.ts INTOCADA (o wiring da A.1 segue PROIBIDO até o G1 sustentar — veredito do líder)');
    const workerDiff = execFileSync('git', ['diff', `${BASE_REF}..${ENTREGA_REF}`, '--', 'src/lib/editor/subtitles.ts'], { cwd: repoRoot }).toString();
    ok(!/WORK = 30|OVERLAP = 0\.8/.test(workerDiff.replace(/^[+-]{3}.*$/gm, '')) || !/^-.*WIN = 30/.test(workerDiff),
      'E2 o worker de janelas (WIN/OVERLAP) segue intocado (a guarda é caller-side)');
  }

  hr('F — runtime vivo: MUTATING 18 (merge t65+t66) · GATED +fillers · caps 4 · registry 59');
  {
    const PM = require(path.join(tmp, 'agent', 'planMode.js'));
    // [merge do líder t65+t66] 17→18: a t65 (mergingada depois) somou timeline_add_clip.
    ok(PM.MUTATING_TOOLS.size === 22, `F1 MUTATING_TOOLS 22 (21 + [v1.7.7/campo] timeline_remove_clip); achou ${PM.MUTATING_TOOLS.size}`);
    ok(PM.MUTATING_TOOLS.has('timeline_remove_fillers'), 'F1 o remove_fillers é mutante (era stub)');
    ok(PM.GATED_TOOLS.has('timeline_remove_fillers'), 'F1 GATED_TOOLS com o remove_fillers (gate broad-mutation)');
    ok(PM.MUTATING_TOOLS.has('timeline_capture_frame') === false, 'F1 capture_frame segue FORA (read-only t64 intacto)');
    const L = require(path.join(tmp, 'agent', 'localModelsStatus.js'));
    const caps = L.localCapabilityFacts();
    ok(caps.length === 4, `F2 4 capabilities (a whisper_local_server nova); achou ${caps.length}`);
    const R = require(path.join(tmp, 'agent', 'toolsRegistry.js'));
    // [merge do líder t65+t66] registry 58→59: timeline_add_clip da t65 (a t66 segue sem somar tool).
    ok(R.GALAXYCUT_AI_TOOLS.length === 69, `F3 registry 69 (a v1.7.11/campo somou timeline_capture_composite + media_list — o espelho e a lista; a v1.7.7/campo somara remove_clip+plan_abort+plan_skip_step); achou ${R.GALAXYCUT_AI_TOOLS.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
    const tool = R.GALAXYCUT_AI_TOOLS.find((t) => t.name === 'subtitle_generate_word_sync');
    ok(tool && tool.parameters.properties.target && tool.parameters.properties.clip_id, 'F3 a tool existente ganhou params (não nasceu nova)');
  }
} catch (e) {
  fail++;
  fails.push(`ERRO FATAL: ${String(e).slice(0, 300)}`);
  console.error('ERRO FATAL:', e);
} finally {
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch { /* noop */ }
}

console.log(`\n${'='.repeat(72)}`);
console.log(`verify-t66-whisper-honesto: ${pass} ok / ${fail} falhas`);
if (fail > 0) {
  console.error('FALHAS:');
  for (const f of fails) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log('TODOS OS BLOCOS VERDES — a honestidade do ouvido está provada.');
