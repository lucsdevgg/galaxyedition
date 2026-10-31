#!/usr/bin/env node
/**
 * GalaxyCut AI — [t48] verify-t48-audio-real.mjs
 *
 * ÁUDIO REAL — os 6 honest-fails viram execução REAL, prova contada:
 *   A: lib pura (imports REAIS compilados em Node — zero ouvido):
 *      LUFS BS.1770-4 (nulo no silêncio, linear +6 dB, alvo ±) · SFX 8 tipos
 *      (determinismo byte a byte, duração exata, −6 dB = 0.501) · música 5
 *      moods (span exato, LUFS normalizado ao alvo, loop natural) · ducking
 *      (âncoras do polígono, shift absoluto→relativo, fade×duck) · VAD RMS
 *      · stems (mid/side com voz NO CENTRO, mono honesto, expansor de piso)
 *      · WAV 16-bit (cabeçalho e tamanho exatos)
 *   B: wiring por fonte (executor/render/playback/ponte/registry/types) —
 *      os 6 cases despacham REAL, o renderAudioMix agenda o polígono, a
 *      PRÉVIA avalia o MESMO polígono (preview≡export), a ponte carrega
 *      volume+ducking, o highlight QUEIMA no TextProps
 *   C: limites preservados (visuais SEGUEM honest-fail — sem alcance além)
 *
 * Molde t39/t36: re-executável — node scripts/verify-t48-audio-real.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf-8');

let passed = 0;
const failures = [];
function assert(cond, label) {
  if (cond) {
    passed++;
  } else {
    failures.push(label);
    console.error(`  ✗ ${label}`);
  }
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* ------------------------------------------------------------------ */
/* Compilação da lib pura (molde t36/t39 — commonjs num tmp)           */
/* ------------------------------------------------------------------ */
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t48verify-'));
try {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'audioTools.ts'),
  ];
  execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  const A = require(path.join(tmp, 'audioTools.js'));

  const sr = 48000;
  const mkSine = (amp, dur = 2, freq = 997) => {
    const p = new Float32Array(Math.round(dur * sr));
    for (let i = 0; i < p.length; i++) p[i] = amp * Math.sin((2 * Math.PI * freq * i) / sr);
    return p;
  };

  /* ---------------- A1: LUFS BS.1770-4 ---------------- */
  console.log('A1 — LUFS (K-weighting + portões):');
  {
    const silence = new Float32Array(sr * 2);
    assert(A.measureIntegratedLufs([silence], sr) === null, 'A1: silêncio → null (sem número inventado)');
    const l1 = A.measureIntegratedLufs([mkSine(0.5)], sr);
    const l2 = A.measureIntegratedLufs([mkSine(1.0)], sr);
    assert(l1 != null && l1 > -12 && l1 < -7, `A1: seno 0.5 plausível (deu ${l1})`);
    assert(l2 != null && near(l2 - l1, 6, 0.25), `A1: +6 dB do sinal = +6 LUFS (deu ${l2 - l1})`);
    const short = new Float32Array(100);
    assert(A.measureIntegratedLufs([short], sr) === null, 'A1: PCM curto demais pro bloco de 400 ms → null honesto');
    const norm = A.normalizeLoudness([mkSine(0.5)], sr, -14);
    assert(norm.measuredLufs != null && near(norm.appliedGain, A.dbToGain(-14 - norm.measuredLufs), 1e-9), 'A1: normalize aplica exatamente alvo−medido');
    const scaledPeak = A.peakOf(norm.channels[0]);
    assert(near(scaledPeak, 0.5 * norm.appliedGain, 1e-6), 'A1: escalonamento linear do pico');
    const normSil = A.normalizeLoudness([new Float32Array(sr * 2)], sr, -14);
    assert(normSil.appliedGain === 1 && normSil.measuredLufs === null, 'A1: silêncio não é escalado');
  }

  /* ---------------- A2: SFX 8 tipos ---------------- */
  console.log('A2 — SFX sintetizado (determinístico por LCG):');
  {
    for (const t of A.SFX_TYPES) {
      const a = A.synthesizeSfx(t);
      const b = A.synthesizeSfx(t);
      const same = a.pcmL.length === b.pcmL.length && a.pcmL.every((v, i) => v === b.pcmL[i]);
      assert(same, `A2: ${t} determinístico (byte a byte)`);
      assert(Math.abs(a.durationSec * sr - a.pcmL.length) < 3, `A2: ${t} duração exata`);
      assert(A.rmsOf(a.pcmL) > 0.01, `A2: ${t} tem energia audível`);
      assert(a.pcmR.length === a.pcmL.length, `A2: ${t} estéreo duplicado`);
    }
    const s0 = A.synthesizeSfx('boom_impact', { volumeDb: 0 });
    const s6 = A.synthesizeSfx('boom_impact', { volumeDb: -6 });
    assert(near(A.peakOf(s6.pcmL) / A.peakOf(s0.pcmL), 0.5011, 0.02), 'A2: volume_db −6 = ×0.501 no pico');
    let threw = false;
    try { A.synthesizeSfx('maconha'); } catch { threw = true; }
    assert(threw, 'A2: tipo inexistente lança honesto (não inventa som)');
  }

  /* ---------------- A3: música procedural 5 moods ---------------- */
  console.log('A3 — trilha procedural (span, LUFS alvo, loop natural):');
  {
    for (const m of A.MUSIC_MOODS) {
      const r = A.fitMusicToSpan(m, 10, { targetLufs: -24 });
      assert(near(r.durationSec, 10, 0.01), `A3: ${m} span exato (10s)`);
      const lufs = A.measureIntegratedLufs([r.pcmL, r.pcmR], r.sampleRate);
      assert(lufs != null && near(lufs, -24, 2.5), `A3: ${m} normalizado ao alvo −24 LUFS (deu ${lufs})`);
      assert(A.rmsOf(r.pcmL) > 0.005, `A3: ${m} não é silêncio`);
    }
    const single = A.fitMusicToSpan('lofi_chill', 30, { loopToFit: false, targetLufs: -24 });
    const natural = (single.bars * 4 * 60) / single.bpm;
    assert(near(single.durationSec, natural, 0.01), `A3: loop_to_fit=false = tamanho NATURAL do loop (${natural.toFixed(2)}s)`);
    const det1 = A.fitMusicToSpan('electronic_hype', 5, { targetLufs: -20 });
    const det2 = A.fitMusicToSpan('electronic_hype', 5, { targetLufs: -20 });
    assert(det1.pcmL.every((v, i) => v === det2.pcmL[i]), 'A3: mesma chamada = mesma trilha (LCG)');
    assert(det1.tiles >= 1 && det1.appliedGainDb !== undefined, 'A3: proveniência do fit (tiles + ganho) presente');
  }

  /* ---------------- A4: ducking — o polígono é UMA verdade ---------------- */
  console.log('A4 — ducking (pontos de ganho, shift e combinado):');
  {
    const pts = A.buildDuckPoints({ intervals: [{ s: 1, e: 3 }], gainDb: -14, attackMs: 100, releaseMs: 200 });
    assert(pts.length === 5, `A4: 5 pontos (âncora+descida+segura+subida) — deu ${JSON.stringify(pts)}`);
    assert(pts[0].t === 0 && pts[0].g === 1, 'A4: nasce em 1.0');
    assert(pts[1].t === 1 && pts[1].g === 1, 'A4: ÂNCORA em t=1 segura a reta antes da fala (a lição do smoke)');
    assert(pts[2].t === 1.1 && near(pts[2].g, 0.1995, 0.001), 'A4: ataque desce ao duck em 100 ms');
    assert(pts[3].t === 3 && near(pts[3].g, 0.1995, 0.001), 'A4: segura o duck até o fim da fala');
    assert(pts[4].t === 3.2 && pts[4].g === 1, 'A4: release volta a 1.0');
    assert(near(A.evalGainPoints(pts, 0.5), 1, 1e-9), 'A4: pré-fala = 1.0 (sem rampa desde o nascedouro)');
    assert(near(A.evalGainPoints(pts, 2), 0.1995, 0.001), 'A4: meio da fala = duck');
    assert(near(A.evalGainPoints(pts, 10), 1, 1e-9), 'A4: pós-release = 1.0');
    const merged = A.mergeIntervals([{ s: 0, e: 2 }, { s: 1.5, e: 4 }, { s: 6, e: 7 }]);
    assert(merged.length === 2 && near(merged[0].e, 4, 1e-9), 'A4: fusão de intervalos sobrepostos exata');
    // shift absoluto→relativo: clipe começa em 5s, fala absoluta [6,8] = relativa [1,3]
    const env = A.buildClipEnvelope({ startSec: 5, durationSec: 10, ducking: { intervals: [{ s: 6, e: 8 }], gainDb: -14, attackMs: 100, releaseMs: 200 } });
    assert(near(A.evalGainPoints(env, 1.5), 0.1995, 0.001), 'A4: shift absoluto→relativo correto (fala no meio do clipe)');
    assert(near(A.evalGainPoints(env, 0.5), 1, 1e-9), 'A4: fora da fala (relativo) = 1.0');
    // fade×duck combinado: fadeIn 0.5 → t=0 tem ganho 0
    const envF = A.buildClipEnvelope({ startSec: 0, durationSec: 10, fadeIn: 0.5, ducking: { intervals: [{ s: 1, e: 2 }], gainDb: -14, attackMs: 100, releaseMs: 200 } });
    assert(near(envF[0].g, 0, 1e-9), 'A4: fadeIn × ducking combinado (t=0 → 0)');
    assert(near(A.evalGainPoints(envF, 1.5), 0.1995, 0.001), 'A4: dentro da fala o fade já passou (duck puro)');
    // intervalo FORA do clipe é descartado
    const envOut = A.buildClipEnvelope({ startSec: 0, durationSec: 4, ducking: { intervals: [{ s: 6, e: 8 }], gainDb: -14, attackMs: 100, releaseMs: 200 } });
    assert(A.evalGainPoints(envOut, 2) === 1, 'A4: fala fora do clipe não curva nada (descartada honesta)');
  }

  /* ---------------- A5: VAD RMS ---------------- */
  console.log('A5 — VAD (janelas RMS −34 dBFS):');
  {
    const speech = new Float32Array(sr * 3);
    for (let i = Math.round(0.5 * sr); i < Math.round(1.2 * sr); i++) speech[i] = 0.3 * Math.sin((2 * Math.PI * 220 * i) / sr);
    const vad = A.findSpeechSegments(speech, sr);
    assert(vad.segments.length === 1, `A5: 1 segmento (deu ${JSON.stringify(vad.segments)})`);
    assert(vad.segments[0].s > 0.35 && vad.segments[0].s < 0.7 && vad.segments[0].e > 1.1 && vad.segments[0].e < 1.35, 'A5: segmento dentro da janela da fala sintética');
    const sil = A.findSpeechSegments(new Float32Array(sr * 2), sr);
    assert(sil.segments.length === 0 && sil.note.length > 10, 'A5: silêncio → vazio com nota honesta');
    const blip = new Float32Array(sr);
    for (let i = 0; i < Math.round(0.05 * sr); i++) blip[i] = 0.4;
    assert(A.findSpeechSegments(blip, sr).segments.length === 0, 'A5: blip de 50 ms é descartado (< min 150 ms)');
  }

  /* ---------------- A6: stems (mid/side, mono, expansor) ---------------- */
  console.log('A6 — stems por DSP (karaoke, não IA):');
  {
    const voice = mkSine(0.4, 2, 997); // voz NO CENTRO
    const instr = mkSine(0.3, 2, 80); // instrumental 80 Hz no LADO
    const L = new Float32Array(voice.length);
    const R = new Float32Array(voice.length);
    for (let i = 0; i < L.length; i++) { L[i] = voice[i] + instr[i]; R[i] = voice[i] - instr[i]; }
    const iso = A.separateStem(L, R, 'isolate_voice', sr);
    assert(near(A.rmsOf(iso.L) / A.rmsOf(voice), 1, 0.15), `A6: voz central sobrevive ao isolate (ratio ${A.rmsOf(iso.L) / A.rmsOf(voice)})`);
    assert(iso.note.includes('central') && iso.note.includes('não modelo de IA'), 'A6: nota honesta declara o método');
    const inst = A.separateStem(L, R, 'extract_instrumental', sr);
    assert(A.rmsOf(inst.L) > 0.05, 'A6: instrumental mantém conteúdo lateral');
    const mono = A.separateStem(voice, null, 'isolate_voice', sr);
    assert(mono.note.includes('MONO'), 'A6: mono não finge separação espacial (nota declarada)');
    // expansor de piso: fala alta + ruído constante baixo
    const noisy = new Float32Array(sr * 2);
    const rng = A.lcg(42);
    for (let i = 0; i < noisy.length; i++) {
      noisy[i] = 0.004 * (rng() * 2 - 1); // piso −48 dBFS
      if (i > sr * 0.5 && i < sr * 1.5) noisy[i] += 0.3 * Math.sin((2 * Math.PI * 300 * i) / sr);
    }
    const den = A.separateStem(noisy, null, 'remove_background_noise', sr);
    const preFloor = A.rmsOf(noisy, 0, Math.round(sr * 0.4));
    const postFloor = A.rmsOf(den.L, 0, Math.round(sr * 0.4));
    assert(postFloor < preFloor * 0.5, `A6: piso de ruído rebaixado (pre ${preFloor.toFixed(5)} → post ${postFloor.toFixed(5)})`);
    const preSpeech = A.rmsOf(noisy, Math.round(sr * 0.7), Math.round(sr * 1.3));
    const postSpeech = A.rmsOf(den.L, Math.round(sr * 0.7), Math.round(sr * 1.3));
    assert(postSpeech > preSpeech * 0.85, 'A6: fala preservada pelo expansor (acima do limiar)');
  }

  /* ---------------- A7: WAV 16-bit ---------------- */
  console.log('A7 — WAV codificado puro:');
  {
    const ch1 = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const wav = A.encodeWavPcm([ch1], sr);
    const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    const tag = (off, len) => String.fromCharCode(...wav.slice(off, off + len));
    assert(tag(0, 4) === 'RIFF' && tag(8, 4) === 'WAVE' && tag(12, 4) === 'fmt ' && tag(36, 4) === 'data', 'A7: cabeçalho RIFF/WAVE/fmt/data');
    assert(dv.getUint32(4, true) === 36 + wav.length - 44 && dv.getUint32(40, true) === wav.length - 44, 'A7: tamanhos RIFF/data exatos');
    assert(dv.getUint16(20, true) === 1 && dv.getUint16(22, true) === 1, 'A7: PCM mono');
    assert(dv.getUint32(24, true) === sr, 'A7: sampleRate LE correto');
    assert(dv.getInt16(44, true) === 0 && dv.getInt16(46, true) === Math.floor(0.5 * 0x7fff), 'A7: amostras int16 (+0.5 truncado como o codificador faz)');
    assert(dv.getInt16(50, true) === 0x7fff && dv.getInt16(52, true) === -0x8000, 'A7: clamp ±1 nos extremos (byte 50=+1 → 32767; byte 52=−1 → −32768)');
    const st = A.encodeWavPcm([ch1, ch1], sr);
    assert(st.length === 44 + ch1.length * 4 && st[22] === 2, 'A7: estéreo intercalado (chans=2, ×2 bytes)');
  }

  /* ---------------- B: wiring por fonte ---------------- */
  console.log('B — wiring da cadeia (needles contadas):');
  {
    const ex = read('src/lib/agent/toolExecutor.ts');
    for (const [tool, impl] of [
      ['audio_insert_sfx', 'insertSfxTool'],
      ['audio_add_background_music', 'addBackgroundMusicTool'],
      ['audio_apply_auto_ducking', 'applyAutoDuckingTool'],
      ['audio_separate_stems', 'separateStemsTool'],
      ['audio_normalize_loudness', 'normalizeLoudnessTool'],
    ]) {
      assert(new RegExp(`case '${tool}':\\s*\\n\\s*return ${impl}\\(`).test(ex), `B: dispatch de ${tool} → ${impl} (REAL)`);
    }
    assert(new RegExp("case 'subtitle_highlight_keywords':\\s*\\n\\s*return highlightKeywordsTool\\(").test(ex), 'B: highlight_keywords despacha REAL');
    const marCount = (ex.match(/mediaAnalysisRequired/g) || []).length;
    assert(marCount === 2, `B: mediaAnalysisRequired = 2 (def + visual; o honest-fail de ÁUDIO morreu — deu ${marCount})`);
    assert(!ex.includes('processamento/render de áudio'), 'B: o texto do honest-fail de áudio não existe mais');
    assert(!ex.includes('subtitleNotImplemented'), 'B: subtitleNotImplemented removido (sem morto)');
    for (const fn of ['insertSfxTool', 'addBackgroundMusicTool', 'applyAutoDuckingTool', 'separateStemsTool', 'normalizeLoudnessTool', 'highlightKeywordsTool']) {
      assert(new RegExp(`function ${fn}\\(`).test(ex), `B: implementação ${fn} existe`);
    }
    // lib importada de verdade (imports REAIS no topo do executor)
    for (const sym of ['synthesizeSfx', 'fitMusicToSpan', 'findSpeechSegments', 'separateStem', 'measureIntegratedLufs', 'encodeWavPcm', 'mergeIntervals', 'dbToGain']) {
      assert(new RegExp(`^  ${sym},`, 'm').test(ex) || ex.includes(`  ${sym},`), `B: executor importa ${sym} da lib`);
    }
    // a trilha do ducking escreve proveniência (captions vs vad)
    assert(ex.includes("source: 'captions' | 'vad'") || (ex.includes("'captions'") && ex.includes("'vad'")), 'B: ducking declara proveniência da fala');
    // stems poupam vídeo (sem rebind destrutivo)
    assert(ex.includes('stems rebindam só clipe de ÁUDIO puro') || ex.includes('clipe de vídeo por um WAV apagaria a imagem'), 'B: stems recusam clipe de VÍDEO com explicação (sem destruir imagem)');
    // normalize poupa música/SFX
    assert(ex.includes('music_') && ex.includes('sfx_'), 'B: normalize poupa trilha e SFX pela convenção de nome');

    const eng = read('src/lib/editor/exportEngine.ts');
    // [r16/C4 RE-ANCORAGEM COM CAUSA] o import da lib pura CRESCEU:
    // buildClipEnvelope (t48) + applyExportLoudness (estágio de loudness do
    // export, spec r16 §4) — a lib segue PURA, o import é do mesmo lugar.
    assert(eng.includes('buildClipEnvelope') && eng.includes('applyExportLoudness') && eng.includes('ENHANCE_CHAIN') && eng.includes('../agent/audioTools'), 'B: exportEngine importa a lib pura (t48 + estágio r16/C4 + [t71/F7b] a ENHANCE_CHAIN do melhorador entrou no MESMO import)');
    assert(eng.includes('c.ducking?.intervals?.length'), 'B: renderAudioMix tem o ramo do ducking');
    assert(eng.includes('pts[i].g * g0') && eng.includes('linearRampToValueAtTime(Math.max(0.0001, pts[i].g * g0)'), 'B: polígono agendado escalado pelo volume base (g0)');
    assert(eng.includes('buildClipEnvelope({ startSec: c.start,'), 'B: o shift absoluto→relativo é passado no export');

    const pb = read('src/lib/editor/playback.ts');
    assert(pb.includes('buildClipEnvelope') && pb.includes('evalGainPoints'), 'B: a PRÉVIA avalia o mesmo polígono (preview≡export)');
    assert(pb.includes('duckEnvelopeOf'), 'B: cache do envelope na prévia');

    const bridge = read('src/lib/editor/harnessExportBridge.ts');
    assert(bridge.includes("typeof c.volume === 'number' && c.volume > 0") && bridge.includes('c.ducking ? { ducking: c.ducking }'), 'B: ponte t32 carrega volume + ducking');
    assert(bridge.includes('volume?: number;') && bridge.includes('ducking?: import("./types").ClipDucking;'), 'B: HarnessClip declara os campos');

    const types = read('src/lib/editor/types.ts');
    assert(types.includes('export interface ClipDucking') && types.includes("source: 'captions' | 'vad';"), 'B: ClipDucking tipado com proveniência');
    assert(types.includes('ducking?: ClipDucking;'), 'B: Clip.ducking existe');
    assert(types.includes('highlightKeywords?: string[];'), 'B: TextProps.highlightKeywords existe');

    const render = read('src/lib/editor/render.ts');
    assert(render.includes('const kwSet = new Set((tp.highlightKeywords ?? [])'), 'B: drawTextLayer casa keywords normalizadas');
    assert(render.includes('kw = kwSet.has(normWord(w))'), 'B: token ganha kw quando é keyword');
    assert(render.includes('(!tp.highlight && !kwSet.size)'), 'B: keywords acendem MESMO sem karaokê ligado');
    assert(render.includes('(tok.active || tok.kw) && tp.highlightAnim === "box"') && render.includes('(tok.active || tok.kw) && tp.highlightAnim === "glow"'), 'B: caixa/brilho persistem na keyword queimada');

    const vt = read('src/lib/agent/visualTools.ts');
    assert(vt.includes("export function classifyImpactKeyword"), 'B: classificador de keyword exportado (UMA fonte com o retention)');
    assert(vt.includes('export function stickerId'), 'B: stickerId exportado (ids dos clipes de áudio)');

    const reg = read('src/lib/agent/toolsRegistry.ts');
    for (const needle of [
      ['audio_insert_sfx', 'sintetizado no app'],
      ['audio_add_background_music', 'PROCEDURAL'],
      ['audio_apply_auto_ducking', 'curva de ganho REAL'],
      ['audio_separate_stems', 'não é IA'],
      ['audio_normalize_loudness', 'BS.1770-4'],
      ['subtitle_highlight_keywords', 'QUEIMANDO-os na legenda'],
    ]) {
      const i = reg.indexOf(`name: '${needle[0]}'`);
      const j = reg.indexOf('description:', i);
      assert(i > 0 && j > i && reg.slice(j, j + 400).includes(needle[1]), `B: registry [t48] honesto: ${needle[0]} (${needle[1]})`);
    }
    assert(reg.includes("[t48] REAL: síntese determinística"), 'B: comentário de proveniência [t48] no registry');

    const gi = read('.gitignore');
    assert(gi.includes('!/scripts/verify-t48-audio-real.mjs'), 'B: whitelist da prova nova no .gitignore');
  }

  /* ---------------- C: limites preservados ---------------- */
  console.log('C — limites do assento (sem alcance além):');
  {
    const ex = read('src/lib/agent/toolExecutor.ts');
    assert(new RegExp("case 'visual_inspect_frame':[\\s\\S]*?case 'visual_auto_reframe_vertical':\\s*\\n\\s*return mediaAnalysisRequired").test(ex), 'C: os 3 honest-fails VISUAIS seguem de pé (fora do escopo t48)');
    const t39 = read('scripts/verify-t39-honest-fails.mjs');
    assert(t39.includes('highlight_keywords é REAL desde a t48'), 'C: needle da irmã t39 re-ancorada com a verdade nova');
  }

  /* ---------------- veredito ---------------- */
  console.log('====================================================================');
  console.log(`[t48-verify] ${passed} asserções, ${failures.length} falha(s)`);
  if (failures.length) {
    console.error('FALHAS:');
    failures.forEach((f) => console.error('  ✗ ' + f));
    process.exit(1);
  }
  console.log('T48 ÁUDIO REAL verificado — os 6 honest-fails mortos com execução REAL: SFX determinístico, trilha procedural com LUFS medido, ducking de UM polígono (export agenda, prévia avalia, prova confere), stems mid/side honestos, normalize BS.1770-4 no volume REAL, keywords queimadas na legenda pela drawTextLayer única.');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
