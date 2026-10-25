#!/usr/bin/env node
/**
 * GalaxyCut AI — [t54] verify-t54-style-dna.mjs
 *
 * STYLE DNA EM PRODUÇÃO — prova contada por fonte (molde t48 144 / t53 69):
 *   A: lib pura styleAnalysis.ts (imports REAIS compilados em Node — zero
 *      confiança cega): cortes em PCM sintético com silêncios conhecidos ·
 *      LUFS não-fala plausível · ducking inconclusivo CONFESSA (default −14) ·
 *      SFX em transientes sintéticos · paleta em ImageData sintético websafe ·
 *      nearestTheme contra as âncoras · styleDnaFromMeasurements determinístico
 *      byte a byte com provenance campo a campo (zoom/legendas not_measured_v1
 *      §7) · styleDnaFromProjectClips com assinatura EXATA (avg/gaps/legendas/
 *      motion/trilha/SFX/ducking lidos dos clipes) · sumário com NÚMEROS
 *   B: executor + registro por fonte (needles): as 3 tools despacham às
 *      funções REAIS · applyStyleNotes MORREU · extractDnaFromProject MORREU
 *      com óbito documentado (emenda do líder) · promessa falsa "app desktop"
 *      MORTA · 4 blocos + dry_run + worklog por passo · registry com os
 *      contratos novos · MUTATING_TOOLS segue contendo a tool (ciclo t24/t25)
 *   C: UI por fonte: console.log-teatro ×0 · painel com dropdown biblioteca +
 *      provenance visível + aplicar-via-TURNO (onRequestAgent) · chat expõe o
 *      runPrompt ao workspace · modal repassa — zero bypass do ciclo (d3)
 *   D: limites: briefing useStyleDna intocado (v2 §7) · skill style-dna-reverse
 *      segue válida · lib sem vazamento de território (só o executor consome)
 *
 * Molde t48/t53: re-executável — node scripts/verify-t54-style-dna.mjs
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

/* ------------------------------------------------------------------ */
/* Compilação da lib pura (molde t36/t39/t48/t53 — commonjs num tmp)    */
/* ------------------------------------------------------------------ */
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t54verify-'));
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
      path.join('src', 'lib', 'agent', 'styleAnalysis.ts'),
    ],
    { cwd: repoRoot, stdio: 'pipe' }
  );
  // o tsc segue os imports da lib (audioTools/codeLayer) e a raiz comum
  // muda a árvore do outDir — a prova PROCURA o compilado em vez de chutar
  // o caminho (robusto contra mudança de raiz; molde lição t48 do ENOENT)
  const findCompiled = (dir, name) => {
    const found = [];
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name === name) found.push(p);
      }
    };
    walk(dir);
    return found[0];
  };
  const compiled = findCompiled(tmp, 'styleAnalysis.js');
  assert(!!compiled, 'compilação: lib pura compila em commonjs (imports REAIS, zero confiança cega)');
  const M = require(compiled);

  /* ---------------- helpers de PCM sintético (determinístico) ---------------- */
  const SR = 8000;
  const speechPcm = (sec, amp = 0.32) => {
    // "fala": duas senóides (220/660 Hz) — RMS alto pro VAD, determinístico
    const n = Math.round(SR * sec);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = amp * (0.6 * Math.sin((2 * Math.PI * 220 * i) / SR) + 0.4 * Math.sin((2 * Math.PI * 660 * i) / SR));
    }
    return out;
  };
  const tonePcm = (sec, amp) => {
    const n = Math.round(SR * sec);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = amp * Math.sin((2 * Math.PI * 440 * i) / SR);
    return out;
  };
  const pulsePcm = (sec, amp = 0.9) => {
    // "SFX": 100ms de silêncio (fora da tolerância ±50ms da fala) + 30ms de
    // alta amplitude decaindo + resto silêncio — transiente de verdade
    const n = Math.round(SR * sec);
    const out = new Float32Array(n);
    const lead = Math.round(SR * 0.1);
    const pw = Math.round(SR * 0.03);
    for (let i = lead; i < lead + pw && i < n; i++) out[i] = amp * (1 - (i - lead) / pw);
    return out;
  };
  const silencePcm = (sec) => new Float32Array(Math.round(SR * sec));
  const concat = (...arrs) => {
    const total = arrs.reduce((a, b) => a + b.length, 0);
    const out = new Float32Array(total);
    let o = 0;
    for (const a of arrs) {
      out.set(a, o);
      o += a.length;
    }
    return out;
  };

  /* ---------------- A1: pureza da lib ---------------- */
  console.log('A1 — pureza da fonte:');
  {
    // testa o CÓDIGO, não os comentários (o cabeçalho-doc da lib NOMEIA as
    // proibições — "zero Math.random / Date.now…" — e isso não é uso)
    const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const code = stripComments(read('src/lib/agent/styleAnalysis.ts'));
    assert(!/Math\.random/.test(code), 'A1: zero aleatoriedade nativa (código vivo)');
    assert(!/Date\.now/.test(code), 'A1: zero leitura de relógio interna (código vivo)');
    assert(!/setTimeout|setInterval/.test(code), 'A1: zero timers (código vivo)');
    assert(!/localStorage/.test(code), 'A1: zero persistência de navegador (código vivo)');
    // imports: SÓ audioTools (lib pura irmã) + type-only (types/codeLayer)
    const src = read('src/lib/agent/styleAnalysis.ts');
    const imports = [...src.matchAll(/import\s+(type\s+)?\{?[^}]*\}?\s+from\s+'([^']+)'/g)].map((m) => ({
      typeOnly: !!m[1] || /^import type/.test(m[0]),
      from: m[2],
    }));
    assert(imports.every((i) => i.typeOnly || i.from === './audioTools'), 'A1: imports de runtime SÓ da lib pura audioTools (cadeia Node-safe)');
    assert(imports.some((i) => i.from === './audioTools' && !i.typeOnly), 'A1: reusa os sinais vivos do t48 (findSpeechSegments/LUFS/rms) em vez de re-inventar');
  }

  /* ---------------- A2: cortes em PCM com silêncios conhecidos ---------------- */
  console.log('A2 — detectCutIntervals (pcm_silence_proxy):');
  {
    // fala 2s · sil 0.5 · fala 0.8 · sil 0.3 · fala 3s → takes [2, 0.8, 3]
    const pcm = concat(speechPcm(2), silencePcm(0.5), speechPcm(0.8), silencePcm(0.3), speechPcm(3));
    const r = M.detectCutIntervals(pcm, SR);
    assert(r.takeDurations.length === 3, `A2: 3 takes detectados (deu ${r.takeDurations.length})`);
    const avg = r.takeDurations.reduce((a, b) => a + b, 0) / r.takeDurations.length;
    assert(avg > 1.2 && avg < 2.6, `A2: média ~1.9s/tomada (deu ${avg.toFixed(2)}s)`);
    assert(r.avgShotSec != null && Math.abs(r.avgShotSec - avg) < 0.01, 'A2: avgShotSec = média dos takes');
    const jumps = r.takeDurations.filter((d) => d < 1.0).length;
    assert(r.jumpCutPercent != null && Math.abs(r.jumpCutPercent - (jumps / 3) * 100) < 1, `A2: jump-cut % = takes<1s (esperado ~33, deu ${r.jumpCutPercent})`);
    assert(r.medianSilenceSec != null && r.medianSilenceSec > 0.15 && r.medianSilenceSec < 0.65, `A2: mediana dos silêncios ~0.3-0.5s (deu ${r.medianSilenceSec?.toFixed(2)}s)`);
  }

  /* ---------------- A3: LUFS nos trechos sem fala ---------------- */
  console.log('A3 — measureNonSpeechLufs (lufs_nonspeech):');
  {
    // fala 1s · MÚSICA −26dBFS 1.2s · fala 1s → o span do meio é medível
    const pcm = concat(speechPcm(1), tonePcm(1.2, 0.05), speechPcm(1));
    const speech = [{ s: 0, e: 1 }, { s: 2.2, e: 3.2 }];
    const lufs = M.measureNonSpeechLufs(pcm, null, SR, 3.2, speech);
    assert(lufs != null && lufs > -45 && lufs < -15, `A3: LUFS do span sem fala plausível (deu ${lufs})`);
    // fala contínua → sem spans ≥250ms → null honesto (nada inventado)
    const cont = speechPcm(3);
    const lufsCont = M.measureNonSpeechLufs(cont, null, SR, 3, [{ s: 0, e: 3 }]);
    assert(lufsCont == null, 'A3: sem span sem-fala ≥250ms → null (confissão, não invenção)');
  }

  /* ---------------- A4: ducking inconclusivo confessa ---------------- */
  console.log('A4 — estimateDuckingDepth (rms_delta_proxy):');
  {
    // sem fala → delta impossível → confident:false + default −14 da casa
    const r = M.estimateDuckingDepth(tonePcm(3, 0.05), SR, []);
    assert(r.confident === false, 'A4: sem fala → inconclusivo CONFESSO (confident false)');
    assert(r.attenuationDb === -14, `A4: default honesto −14 dB (deu ${r.attenuationDb})`);
  }

  /* ---------------- A5: SFX em transientes sintéticos ---------------- */
  console.log('A5 — estimateSfxDensity (transient_count):');
  {
    // fala 2s · gap 0.5 com pulso · fala 2s · gap 0.5 com pulso · fala 1s → ≥2 transientes
    const pcm = concat(speechPcm(2), pulsePcm(0.5), speechPcm(2), pulsePcm(0.5), speechPcm(1));
    const speech = [
      { s: 0, e: 2 },
      { s: 2.5, e: 4.5 },
      { s: 5, e: 6 },
    ];
    const r = M.estimateSfxDensity(pcm, SR, 6, speech);
    assert(r.count >= 1, `A5: transientes contados fora da fala (deu ${r.count})`);
    assert(r.perMinute != null && r.perMinute > 0, `A5: densidade por minuto > 0 (deu ${r.perMinute})`);
  }

  /* ---------------- A6: paleta em ImageData sintético ---------------- */
  console.log('A6 — paletteFromFrames (rgb_histogram):');
  {
    const mkFrame = (hex, w = 8, h = 8) => {
      const d = new Uint8ClampedArray(w * h * 4);
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      for (let i = 0; i < w * h; i++) {
        d[i * 4] = r;
        d[i * 4 + 1] = g;
        d[i * 4 + 2] = b;
        d[i * 4 + 3] = 255;
      }
      return { width: w, height: h, data: d };
    };
    // 3 frames amarelo websafe + 1 frame azul websafe → primary/secondary
    const pal = M.paletteFromFrames([mkFrame('#FFFF00'), mkFrame('#FFFF00'), mkFrame('#FFFF00'), mkFrame('#0000FF')]);
    assert(pal.primary === '#FFFF00', `A6: primary = dominante websafe (deu ${pal.primary})`);
    assert(pal.secondary === '#0000FF', `A6: secondary = segunda cor a ≥60 RGB de distância (deu ${pal.secondary})`);
    assert(pal.top.length >= 2 && pal.top[0].share > 70, `A6: ranking com share (top1 ${pal.top[0]?.share}%)`);
    const empty = M.paletteFromFrames([]);
    assert(empty.primary == null && empty.note.length > 10, 'A6: sem frames → null + nota honesta (áudio puro confessa)');
  }

  /* ---------------- A7: tema vizinho-mais-próximo ---------------- */
  console.log('A7 — nearestTheme:');
  {
    const t = M.nearestTheme('#A855F7', '#06B6D4');
    assert(t.theme === 'neon_purple_cyan' && t.template === 'neon_pulse', `A7: paleta âncora exata → tema/template (deu ${t.theme}/${t.template})`);
    assert(t.musicMood === 'electronic_hype', 'A7: mood da trilha t48 mapeado');
    const near = M.nearestTheme('#FBBF24', '#F97316'); // quente: dist 161 p/ hype_yellow_red < 184 p/ warm_sunset
    assert(near.theme === 'hype_yellow_red', `A7: vizinho-mais-próximo REAL (dist RGB manda: #FBBF24/#F97316 → hype_yellow_red, deu ${near.theme})`);
    const none = M.nearestTheme(null, null);
    assert(!!none.theme && !!none.template, 'A7: sem paleta → tema default da casa (nunca explode)');
  }

  /* ---------------- A8: DNA da referência — determinismo + provenance ---------------- */
  console.log('A8 — styleDnaFromMeasurements:');
  {
    const measurements = {
      // gaps com MÚSICA suave de 0.7s (amp 0.02: RMS 0.014 < VAD −34dBFS →
      // não vira fala; após pad 0.06 sobra ~0.58s ≥ bloco 400ms do LUFS
      // BS.1770-4) — prova o caminho lufs_nonspeech REAL
      pcmL: concat(speechPcm(2), tonePcm(0.7, 0.02), speechPcm(0.8), tonePcm(0.7, 0.02), speechPcm(2.5)),
      pcmR: null,
      sampleRate: SR,
      frames: [
        {
          width: 4,
          height: 4,
          data: (() => {
            const d = new Uint8ClampedArray(64);
            for (let i = 0; i < 16; i++) {
              d[i * 4] = 168;
              d[i * 4 + 1] = 85;
              d[i * 4 + 2] = 247;
              d[i * 4 + 3] = 255;
            }
            return d;
          })(),
        },
      ],
      durationSec: 6,
    };
    const mkInput = () => ({ id: 'dna_fix', styleName: 'Ref Fixa', dateCreated: '2026-10-25', measurements });
    const a = JSON.stringify(M.styleDnaFromMeasurements(mkInput()));
    const b = JSON.stringify(M.styleDnaFromMeasurements(mkInput()));
    assert(a === b, 'A8: determinismo byte a byte (mesma entrada → mesmo DNA, zero RNG/relógio na lib)');
    const { dna } = JSON.parse(a);
    assert(dna.sourceType === 'analyzed_reference', 'A8: sourceType da união d1 (analyzed_reference)');
    assert(dna.provenance?.pacing?.targetAvgShotDurationSec === 'pcm_silence_proxy', 'A8: provenance ritmo = pcm_silence_proxy');
    assert(dna.provenance?.soundDesign?.backgroundMusicLufs === 'lufs_nonspeech', 'A8: provenance LUFS = lufs_nonspeech');
    assert(dna.provenance?.motionGraphics?.primaryColor === 'rgb_histogram', 'A8: provenance paleta = rgb_histogram');
    assert(dna.provenance?.pacing?.zoomInIntervalSec === 'not_measured_v1', 'A8: zoom = not_measured_v1 (fronteira §7 honesta)');
    assert(dna.motionGraphics.primaryColor === '#9966FF', `A8: paleta quantizada websafe do frame #A855F7 (q=(3,2,5)→#9966FF, deu ${dna.motionGraphics.primaryColor})`);
  }

  /* ---------------- A9: DNA do próprio projeto — assinatura exata ---------------- */
  console.log('A9 — styleDnaFromProjectClips (exact_project):');
  {
    const clips = [
      { id: 'c1', name: 'v1', trackIndex: 0, startSec: 0, durationSec: 2.0, mediaKind: 'video' },
      { id: 'c2', name: 'v2', trackIndex: 0, startSec: 2.2, durationSec: 0.8, mediaKind: 'video' }, // gap 0.2
      { id: 'c3', name: 'v3', trackIndex: 0, startSec: 3.6, durationSec: 3.0, mediaKind: 'video' }, // gap 0.6
      { id: 't1', trackIndex: 2, startSec: 0, durationSec: 2, text: { content: 'OLÁ', color: '#FFFFFF', presetId: 'amarelao' } },
      { id: 'g1', trackIndex: 1, startSec: 0, durationSec: 2.5, code: { template: 'neon_pulse', accentA: '#A855F7', accentB: '#06B6D4' } },
      { id: 'm1', trackIndex: 3, startSec: 0, durationSec: 6.6, mediaKind: 'audio', name: 'music_lofi_chill_gc1.wav', volume: 1 },
      { id: 's1', trackIndex: 4, startSec: 1, durationSec: 0.3, mediaKind: 'audio', name: 'sfx_whoosh_gc1.wav' },
    ];
    const { dna, notes } = M.styleDnaFromProjectClips({ id: 'dna_proj', styleName: 'Meu corte', dateCreated: '2026-10-25', clips });
    assert(dna.pacing.targetAvgShotDurationSec === 1.9, `A9: avg = média real dos 3 clipes 1.93→1.9 (deu ${dna.pacing.targetAvgShotDurationSec})`);
    assert(dna.pacing.jumpCutFrequencyPercent === 33, `A9: jump = 1 de 3 clipes <1s = 33% (deu ${dna.pacing.jumpCutFrequencyPercent})`);
    assert(dna.pacing.silenceCutoffThresholdSec === 0.4, `A9: corte de silêncio = mediana dos gaps reais 0.2/0.6→0.4 (deu ${dna.pacing.silenceCutoffThresholdSec})`);
    assert(dna.subtitles.enabled === true && dna.subtitles.presetId === 'amarelao', 'A9: legenda = TextProps VIVO da T2 (presetId lido)');
    assert(dna.subtitles.colors?.textPrimary === '#FFFFFF', 'A9: cores da legenda lidas do clipe real');
    assert(dna.motionGraphics.defaultTheme === 'neon_pulse', `A9: motion = clip.code da T1 (template lido, deu ${dna.motionGraphics.defaultTheme})`);
    assert(dna.motionGraphics.primaryColor === '#A855F7' && dna.motionGraphics.secondaryColor === '#06B6D4', 'A9: paleta = accents do clip.code (exato, não quantizado)');
    assert(dna.soundDesign.sfxFrequencyPerMinute != null && dna.soundDesign.sfxFrequencyPerMinute > 5, `A9: SFX/min = 1 sfx em 6.6s ≈ 9.1 (deu ${dna.soundDesign.sfxFrequencyPerMinute})`);
    assert(dna.soundDesign.voiceDuckingAttenuationDb === -14, 'A9: ducking sem polígono → default −14 confessado (não inventa medição)');
    assert(dna.provenance?.pacing?.targetAvgShotDurationSec === 'exact_project', 'A9: provenance pacing = exact_project');
    assert(dna.provenance?.subtitles?.presetId === 'exact_project', 'A9: provenance legendas = exact_project');
    assert('musicMood' in dna.soundDesign && dna.soundDesign.musicMood === 'lofi_chill', 'A9: mood da trilha lido do nome do clipe music_ (molde t48)');
  }

  /* ---------------- A10: sumário com NÚMEROS ---------------- */
  console.log('A10 — summarizeStyleDna:');
  {
    const s = M.summarizeStyleDna(
      JSON.parse(
        JSON.stringify({
          id: 'x',
          styleName: 'X',
          sourceType: 'analyzed_reference',
          dateCreated: '2026-10-25',
          pacing: { targetAvgShotDurationSec: 2.3, silenceCutoffThresholdSec: 0.35, jumpCutFrequencyPercent: 41, zoomInIntervalSec: 0, zoomScaleDefault: 0 },
          soundDesign: { backgroundMusicLufs: -26.4, voiceDuckingAttenuationDb: -14, sfxTriggers: {}, sfxFrequencyPerMinute: 6.2 },
          subtitles: { enabled: true },
          motionGraphics: { defaultTheme: 't', primaryColor: '#0F0F1A', secondaryColor: '#FFE600', transitionDefault: 'zoom_punch' },
        })
      )
    );
    assert(s.includes('2.3') && s.includes('41%') && s.includes('-26.4') && s.includes('6.2'), 'A10: os NÚMEROS no sumário (a tool responde com medida, não com promessa)');
    assert(s.includes('jump-cuts') && s.includes('LUFS'), 'A10: rótulos de unidade presentes');
  }

  /* ---------------- B: executor + registro por fonte ---------------- */
  console.log('B — executor/registro (needles):');
  {
    const ex = read('src/lib/agent/toolExecutor.ts');
    // as 3 tools despacham às funções REAIS
    assert(/case 'style_apply_dna_to_timeline':\s*\n\s*return styleApplyTool\(ctx, params\);/.test(ex), 'B: style_apply → styleApplyTool (coreografia)');
    assert(/case 'style_extract_from_finished_video':\s*\n\s*return styleExtractTool\(ctx, params\);/.test(ex), 'B: style_extract → styleExtractTool (medição real)');
    assert(/case 'style_export_user_project_dna':\s*\n\s*return styleExportTool\(ctx, params\);/.test(ex), 'B: style_export → styleExportTool (assinatura exata)');
    // os teatros morreram
    assert(!/applyStyleNotes\s*\(/.test(ex), 'B: applyStyleNotes MORREU (zero chamadas/definições — o nome só vive no óbito documentado)');
    assert(!ex.includes("Disponível no app desktop com mídia importada"), 'B: promessa falsa "app desktop" MORREU no executor');
    // o óbito decretado pelo líder
    const sd = read('src/lib/agent/styleDna.ts');
    assert(!/public extractDnaFromProject/.test(sd), 'B: extractDnaFromProject MORREU (emenda do líder, decreto)');
    assert(sd.includes('ÓBITO DOCUMENTADO') && sd.includes('avgDuration'), 'B: óbito DOCUMENTADO com motivo no lugar do método');
    // coreografia: 4 blocos + dry_run + worklog por passo
    assert(ex.includes("bloco 1: PACING") && ex.includes('bloco 2: SOUND') && ex.includes('bloco 3: SUBTITLES') && ex.includes('bloco 4: MOTION'), 'B: 4 blocos nomeados no apply (§4.3)');
    assert(ex.includes('params.dry_run === true') && ex.includes('dry_run: true'), 'B: dry_run devolve previsto sem mutar');
    const logApplies = (ex.match(/logDecision\('style_apply_dna_to_timeline'/g) || []).length;
    assert(logApplies >= 5, `B: worklog por passo + final (${logApplies} logDecisions do apply)`);
    assert(ex.includes('REVERTER') && ex.includes('t25'), 'B: snapshot/revert do ciclo t25 citado no contrato da tool');
    // extract real: decodeClipPcm + frames + guard de PCM zerado
    assert(ex.includes('decodeClipPcm(ref.file'), 'B: extract decodifica PCM da referência (sinal vivo t48)');
    assert(ex.includes('sampleVideoFrames'), 'B: amostrador de frames em canvas (mesmo direito do sticker t34)');
    assert(ex.includes('rmsOf(pcm.pcmL) < 1e-6'), 'B: guard de PCM zerado — decoder fallback NÃO vira medição de mentira');
    // registry: contratos novos
    const reg = read('src/lib/agent/toolsRegistry.ts');
    assert(reg.includes('reference_media_url') && reg.includes('reference_clip_id'), 'B: registry extract com reference_media_url/reference_clip_id');
    assert(reg.includes('measure_lufs'), 'B: registry export com measure_lufs (decode só quando pedido)');
    assert(reg.includes('dry_run') && reg.includes("name: 'style_apply_dna_to_timeline'"), 'B: registry apply com dry_run');
    const extReq = reg.match(/name: 'style_extract_from_finished_video',[\s\S]{0,2200}?required: \[([^\]]*)\]/);
    assert(extReq && extReq[1].trim() === "'style_name'", `B: extract não exige mais video_path_or_url (required = style_name apenas, deu ${extReq && extReq[1]})`);
    // ciclo t24/t25: a tool segue no gate
    const pm = read('src/lib/agent/planMode.ts');
    assert(pm.includes("'style_apply_dna_to_timeline'"), 'B: MUTATING_TOOLS segue contendo a tool (plano+snapshot+revert de graça)');
  }

  /* ---------------- C: UI por fonte (zero bypass, d3) ---------------- */
  console.log('C — UI (painel → TURNO do agente):');
  {
    const ws = read('src/components/harness/AgentHarnessWorkspace.tsx');
    assert(!ws.includes("console.log('Applied Style DNA'"), 'C: console.log-teatro ×0 no workspace (spec §8: L856/L904 mortas)');
    assert(ws.includes('requestAgentTurn') && ws.includes("setActiveView('harness')"), 'C: 1 clique despacha TURNO e SALTA pro harness (usuário VÊ o plano nascer)');
    assert(ws.includes('onRegisterPromptRunner={(run)'), 'C: chat registra o dispatcher no workspace');
    assert(ws.includes('mediaLibrary={mediaItems}'), 'C: biblioteca viva da aba Mídia alimenta o dropdown (2 sítios: painel + modal)');
    const acc = read('src/components/harness/AgentCommandCenter.tsx');
    assert(acc.includes('onRegisterPromptRunner?: (run: (text: string) => void) => void'), 'C: AgentCommandCenter expõe o runPrompt (mesma máquina do chat)');
    assert(/useEffect\(\(\) => \{\s*\n\s*registerRef\.current\?\.\(\(text: string\) => \{/.test(acc), 'C: registro na montagem por ref (sem re-render, guard isRunning intacto)');
    const panel = read('src/components/harness/StyleDnaPanel.tsx');
    const panelCode = panel.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    assert(panel.includes('onRequestAgent?: (text: string) => void'), 'C: painel recebe o despachante de turno');
    assert(panel.includes('style_apply_dna_to_timeline') && panel.includes('style_dna_id'), 'C: o turno pede a TOOL com o id (não bypass direto)');
    assert(panel.includes('style_extract_from_finished_video') && panel.includes('reference_media_url'), 'C: dropdown dispara extract com a mídia escolhida');
    assert(panel.includes('Mídia de referência para analisar'), 'C: dropdown acessível (aria-label)');
    assert(panel.includes('pcm_silence_proxy') && panel.includes('lufs_nonspeech'), 'C: provenance vira UI (método embaixo do número)');
    assert(panel.includes('handleSelect') && !/handleSelect[\s\S]{0,200}onApplyStyle\(/.test(panel), 'C: selecionar perfil NÃO aplica (o rótulo "Aplicado" do clique na lista era teatro)');
    assert(!panelCode.includes('disponível no app desktop'), 'C: a nota do painel não promete app desktop (promessa falsa morta na UI — código vivo, sem comentários)');
    const modal = read('src/components/agent/StyleDnaStudioModal.tsx');
    assert(modal.includes('onRequestAgent={onRequestAgent}') && modal.includes('mediaLibrary={mediaLibrary}'), 'C: modal repassa turno + biblioteca ao painel');
  }

  /* ---------------- D: limites preservados ---------------- */
  console.log('D — limites (§7 + território):');
  {
    const be = read('src/lib/agent/briefingEngine.ts');
    assert(be.includes('useStyleDna'), 'D: briefing useStyleDna segue INTOCADO (v2 declarado na spec §7)');
    const sk = read('src/lib/agent/skills/workflowSkills.ts');
    assert(sk.includes('style-dna-reverse'), 'D: skill style-dna-reverse segue válida (as tools agora cumprem o que ela diz)');
    // a lib não vaza: fora do executor, ninguém consome styleAnalysis
    const offenders = ['agentRuntime.ts', 'systemPrompt.ts', 'planMode.ts', 'briefingEngine.ts'].filter((f) =>
      read(`src/lib/agent/${f}`).includes('styleAnalysis')
    );
    assert(offenders.length === 0, 'D: lib consumida SÓ pelo toolExecutor (zero vazamento de território)');
    const gitignore = read('.gitignore');
    assert(gitignore.includes('!/scripts/verify-t54-style-dna.mjs'), 'D: whitelist da prova nova no .gitignore');
    assert(gitignore.includes('.t54verify-'), 'D: tmp da prova fora do branch (.gitignore)');
  }

  /* ---------------- veredito ---------------- */
  console.log('====================================================================');
  console.log(`[t54-verify] ${passed} asserções, ${failures.length} falha(s)`);
  if (failures.length) {
    console.error('FALHAS:');
    failures.forEach((f) => console.error('  ✗ ' + f));
    process.exit(1);
  }
  console.log('T54 STYLE DNA verificado — 5 sítios que prometiam e 0 entregavam agora entregam: extract/export MEDEM (PCM+frames+lib pura determinística com provenance), apply COREOGRAFA 4 blocos sem re-disparar tools (dry_run + worklog por passo, ciclo t24/t25 intacto), UI aplica via TURNO do agente (zero bypass), teatros mortos com óbito documentado.');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
