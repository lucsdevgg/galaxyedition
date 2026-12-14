#!/usr/bin/env node
/**
 * GalaxyCut AI — [t89/P0] Prova reproduzível: O NORMALIZE DIZ O ESCOPO E O PREÇO.
 *
 * O campo mediu (feedback v1.7.11, F3): `audio_normalize_loudness` levou
 * 5 minutos com 0 % de progresso. A causa não era o PCM: sem argumento a
 * tool media TODOS os portadores de voz da timeline, um a um, decodificando
 * o ARQUIVO-FONTE INTEIRO de cada um. O ganho sempre viveu no `volume` do
 * clipe (prévia e export leem o mesmo campo) — o custo não comprava nada
 * além da própria medida.
 *
 * A cura provada aqui:
 *   A — ESCOPO por clip_id: um clipe, recusa que ensina se o id não existe
 *       ou se o clipe não é portador de voz (nunca cai em "todos" em silêncio)
 *   B — ESCOPO por track_index: uma faixa, recusa que diz onde estão os
 *       portadores; clip_id + track_index juntos = ambíguo
 *   C — PREÇO: fontes únicas (dois clipes do MESMO arquivo pagam um decode),
 *       timeline coberta, aviso de MINUTOS só no escopo da timeline inteira,
 *       custo MEDIDO no retorno (PCM decodificado × relógio)
 *   D — O EXECUTOR USA A LIB: memoização do PCM por fonte, progresso no canal
 *       t65 (o 0 % morre), data.cost com os números medidos
 *   E — O SCHEMA ENSINA ANTES: clip_id/track_index e o preço do escopo
 *   F — O CONTRATO ENSINA A MESMA VERDADE (skill única) e a allowlist existe
 *
 * A lib é PURA (Node-safe): a régua de voz é injetada — a MESMA fonte de PCM
 * do ducking (voiceCarrier.ts), como na prova t61.
 *
 *     node scripts/verify-t89-normalize-escopo.mjs
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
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
  const line = '='.repeat(70);
  console.log(`\n${line}\n${title}\n${line}`);
}

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t89verify-'));

function compileLib() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'loudnessScope.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

function read(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8');
}

/* ------------------------------------------------------------------ */
/* A timeline do campo: fala, voz-over, split da MESMA fonte, trilha,  */
/* SFX e imagem — a régua exclui música/SFX/imagem.                     */
/* ------------------------------------------------------------------ */
const CLIPS = [
  { id: 'clip_1', name: 'fala_principal.mp4', mediaUrl: 'blob:video1', trackIndex: 0, durationSec: 120 },
  { id: 'clip_2', name: 'fala_2.mp4', mediaUrl: 'blob:video2', trackIndex: 1, durationSec: 60 },
  { id: 'clip_3', name: 'voz_over.wav', mediaUrl: 'blob:voz', trackIndex: 3, durationSec: 45 },
  { id: 'clip_4', name: 'parte_2_do_mesmo_video.mp4', mediaUrl: 'blob:video1', trackIndex: 0, durationSec: 30 },
  { id: 'clip_5', name: 'music_lofi.wav', mediaUrl: 'blob:music', trackIndex: 3, durationSec: 180 },
  { id: 'clip_6', name: 'sfx_whoosh.wav', mediaUrl: 'blob:sfx', trackIndex: 4, durationSec: 1.5 },
  { id: 'clip_7', name: 'logo.png', mediaUrl: 'blob:image', trackIndex: 1, durationSec: 5, mediaKind: 'image' },
];

const isVoice = (c) =>
  !!c.mediaUrl && c.mediaKind !== 'image' && !/^(music_|sfx_)/.test(String(c.name));

async function main() {
  console.log('[t89-verify] GalaxyCut AI — o normalize diz o ESCOPO e o PREÇO (t89)');
  const ms = compileLib();
  console.log(`[t89-verify] lib pura compilada em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  const compiled = (f) => {
    const root = fs.existsSync(path.join(tmp, f)) ? tmp : path.join(tmp, 'agent');
    return req(path.join(root, f));
  };
  const loud = compiled('loudnessScope.js');

  /* ---------------- A — ESCOPO por clip_id ---------------- */
  hr('A — ESCOPO por clip_id: UM clipe (e a recusa que ensina)');

  {
    const p = loud.resolveLoudnessScope(CLIPS, { clipId: 'clip_2', isVoiceCarrier: isVoice });
    assert(p.ok === true && p.kind === 'clip', 'A1 clip_id válido → escopo `clip` (não a timeline inteira)');
    assert(p.targets.length === 1 && p.targets[0].id === 'clip_2', 'A2 clip_id mira EXATAMENTE o clipe pedido (1 alvo, não os 4 portadores)');
    assert(p.sources.length === 1 && p.sources[0] === 'blob:video2', 'A3 o escopo de um clipe declara UMA fonte (o preço de UM arquivo)');
    assert(p.timelineSec === 60, `A4 timeline coberta = duração do clipe (60 s); achou ${p.timelineSec}`);
    assert(p.notes.some((n) => /outros 3 portador/.test(n)), 'A5 a nota diz quantos portadores ficaram FORA (3) — o resto não some em silêncio');
  }

  {
    const p = loud.resolveLoudnessScope(CLIPS, { clipId: 'clip_do_futuro', isVoiceCarrier: isVoice });
    assert(p.ok === false && p.kind === 'none', 'A6 clip_id inexistente → RECUSA (nunca cai em "todos" — o silêncio que media 5 min)');
    assert(/não existe na timeline/.test(p.refusal) && /clip_1 \(fala_principal/.test(p.refusal), 'A7 a recusa lista candidatos REAIS com o nome ("clip_1 (fala_principal...)")');
    assert(/timeline_get_clips/.test(p.refusal), 'A8 a recusa ensina ONDE achar o id (timeline_get_clips / ponte_get_context)');
  }

  {
    const p = loud.resolveLoudnessScope(CLIPS, { clipId: 'clip_5', isVoiceCarrier: isVoice });
    assert(p.ok === false && /music_\*/.test(p.refusal) && /SFX sfx_\*/.test(p.refusal), 'A9 clipe de TRILHA no escopo → recusa com a régua nomeada (music_*/sfx_* poupados)');
  }
  {
    const p = loud.resolveLoudnessScope(CLIPS, { clipId: 'clip_7', isVoiceCarrier: isVoice });
    assert(p.ok === false && /ARQUIVO precisa ser vídeo ou áudio de voz/.test(p.refusal), 'A10 imagem no escopo → recusa que ensina a régua (o arquivo precisa ter PCM de voz)');
  }

  {
    const p = loud.resolveLoudnessScope(CLIPS, { clipId: 'clip_1', trackIndex: 0, isVoiceCarrier: isVoice });
    assert(p.ok === false && /ambíguo/.test(p.refusal), 'A11 clip_id + track_index juntos → recusa de AMBIGUIDADE (um escopo por chamada)');
  }

  {
    const p = loud.resolveLoudnessScope(CLIPS, { clipId: '   ', isVoiceCarrier: isVoice });
    assert(p.ok === true && p.kind === 'timeline' && p.targets.length === 4, 'A12 clip_id em branco = sem escopo (timeline inteira, 4 portadores) — aspas vazias não explodem');
  }

  /* ---------------- B — ESCOPO por track_index ---------------- */
  hr('B — ESCOPO por track_index: UMA faixa (e onde estão os portadores)');

  {
    const p = loud.resolveLoudnessScope(CLIPS, { trackIndex: 0, isVoiceCarrier: isVoice });
    assert(p.ok === true && p.kind === 'track' && p.trackIndex === 0, 'B1 track_index=0 → escopo `track`');
    assert(p.targets.length === 2 && p.targets.every((c) => c.trackIndex === 0), 'B2 só os 2 portadores da faixa 0 (o split da mesma fonte incluso)');
    assert(p.sources.length === 1 && p.timelineSec === 150, `B3 a faixa 0 tem 1 fonte única e 150 s de timeline; achou ${p.sources.length}/${p.timelineSec}`);
  }
  {
    const p = loud.resolveLoudnessScope(CLIPS, { trackIndex: 3, isVoiceCarrier: isVoice });
    assert(p.ok === true && p.targets.length === 1 && p.targets[0].id === 'clip_3', 'B4 a faixa 3 (áudio) entrega SÓ o voz-over — music_lofi fica fora pela régua');
  }
  {
    const p = loud.resolveLoudnessScope(CLIPS, { trackIndex: 2, isVoiceCarrier: isVoice });
    assert(p.ok === false && /faixa 2 não tem portador de voz/.test(p.refusal), 'B5 faixa sem voz → RECUSA nomeando a faixa (não devolve vazio mudo)');
    assert(/faixas 0, 1, 3/.test(p.refusal), 'B6 a recusa diz ONDE estão os portadores (faixas 0, 1, 3) — o caminho de volta');
    assert(/clip_id/.test(p.refusal), 'B7 a recusa ensina o outro escopo (clip_id)');
  }
  {
    const p = loud.resolveLoudnessScope(CLIPS, { trackIndex: 4, isVoiceCarrier: isVoice });
    assert(p.ok === false && /faixa 4 não tem portador de voz/.test(p.refusal), 'B8 a faixa 4 (SFX) não vira alvo só porque tem clipe — a régua manda');
  }
  {
    const p = loud.resolveLoudnessScope(CLIPS, { trackIndex: Number.NaN, isVoiceCarrier: isVoice });
    assert(p.ok === true && p.kind === 'timeline', 'B9 track_index NaN no runtime não vira escopo mudo — cai no explícito "timeline inteira"');
  }
  {
    const p = loud.resolveLoudnessScope([], { isVoiceCarrier: isVoice });
    assert(p.ok === false && /Nenhum clipe com voz/.test(p.refusal), 'B10 timeline sem voz → a recusa histórica t61 continua de pé');
  }

  /* ---------------- C — O PREÇO (antes e depois) ---------------- */
  hr('C — O PREÇO: fontes únicas, timeline, aviso de minutos e custo medido');

  {
    const p = loud.resolveLoudnessScope(CLIPS, { isVoiceCarrier: isVoice });
    assert(p.ok === true && p.kind === 'timeline' && p.targets.length === 4, 'C1 sem escopo = os 4 portadores (o comportamento antigo, agora declarado)');
    assert(p.sources.length === 3 && p.sources.join(',') === 'blob:video1,blob:video2,blob:voz', 'C2 fontes ÚNICAS na ordem: video1 (2 clipes!), video2, voz — split não paga decode em dobro');
    assert(p.timelineSec === 255, `C3 timeline coberta = 120+60+45+30 = 255 s; achou ${p.timelineSec}`);
  }
  {
    const targets = [
      { id: 'a', name: 'a', mediaUrl: 'blob:x', trackIndex: 0, durationSec: 10 },
      { id: 'b', name: 'b', mediaUrl: 'blob:x', trackIndex: 0, durationSec: 20 },
      { id: 'c', name: 'c', mediaUrl: 'blob:y', trackIndex: 0, durationSec: Number.NaN },
      { id: 'd', name: 'd', mediaUrl: 'blob:z', trackIndex: 0, durationSec: -5 },
      { id: 'e', name: 'e', mediaUrl: '', trackIndex: 0, durationSec: 7 },
    ];
    assert(loud.scopeSources(targets).length === 3, 'C4 scopeSources deduplica blob:x e IGNORA mediaUrl vazio (3 fontes reais)');
    assert(loud.scopeTimelineSeconds(targets) === 37, 'C5 scopeTimelineSeconds ignora NaN/negativo e soma só o que existe (10+20+7 = 37 s)');
  }
  {
    assert(loud.formatAudioSeconds(0.5) === '0.5 s', 'C6 0,5 s → "0.5 s" (o relógio não arredonda pra zero)');
    assert(loud.formatAudioSeconds(5) === '5 s', 'C7 5 s → "5 s"');
    assert(loud.formatAudioSeconds(65) === '1 min 5 s', 'C8 65 s → "1 min 5 s"');
    assert(loud.formatAudioSeconds(300) === '5 min', 'C9 300 s → "5 min" (O NÚMERO DO CAMPO)');
    assert(loud.formatAudioSeconds(Number.NaN) === '0 s' && loud.formatAudioSeconds(-1) === '0 s', 'C10 NaN/negativo → "0 s" honesto');
  }
  {
    const timeline = loud.resolveLoudnessScope(CLIPS, { isVoiceCarrier: isVoice });
    const esc = loud.describeLoudnessScope(timeline);
    assert(/ESCOPO: a timeline inteira/.test(esc), 'C11 a frase do escopo diz "a timeline inteira" quando é a timeline inteira');
    assert(/4 clipe\(s\) de voz em 3 arquivo\(s\)-fonte/.test(esc), 'C12 a frase conta clipes E fontes (4 clipes, 3 fontes — o preço real)');
    assert(/4 min 15 s de timeline/.test(esc), 'C13 a frase diz a timeline coberta (255 s = 4 min 15 s)');
    assert(/decodificada INTEIRA uma vez/.test(esc), 'C14 a frase declara o modelo do custo (o PCM paga o arquivo, não o trecho)');

    const aviso = loud.loudnessCostWarning(timeline);
    assert(typeof aviso === 'string' && /MINUTOS/.test(aviso) && /5 min no campo/.test(aviso), 'C15 o aviso de custo nomeia MINUTOS e o caso do campo (5 min) — só no escopo amplo');
    assert(/clip_id/.test(aviso) && /track_index/.test(aviso), 'C16 o aviso ensina os dois escopos baratos (clip_id / track_index)');

    const one = loud.resolveLoudnessScope([CLIPS[0]], { isVoiceCarrier: isVoice });
    assert(loud.loudnessCostWarning(one) === null, 'C17 timeline com UM alvo não leva aviso de minutos (não é o caso do campo)');
    assert(loud.loudnessCostWarning(loud.resolveLoudnessScope(CLIPS, { clipId: 'clip_1', isVoiceCarrier: isVoice })) === null, 'C18 escopo de UM clipe não leva aviso de minutos');
  }
  {
    const c = loud.describeMeasuredCost({ decodedSec: 300, elapsedMs: 300_000, cacheHits: 2 });
    assert(/CUSTO MEDIDO/.test(c), 'C19 o retorno declara CUSTO MEDIDO (não "rápido" nem "pesado" — número)');
    assert(/5 min de PCM/.test(c), 'C20 o PCM medido aparece (300 s = 5 min)');
    assert(/300 s de relógio/.test(c), 'C21 o relógio medido aparece (300 000 ms = 300 s)');
    assert(/2 reúso\(s\) de PCM já decodificado/.test(c), 'C22 o reúso da mesma fonte aparece (2) — a memoização é visível');
    const fast = loud.describeMeasuredCost({ decodedSec: 12, elapsedMs: 850, cacheHits: 0 });
    assert(/850 ms/.test(fast) && !/reúso/.test(fast), 'C23 sub-segundo → "850 ms" e sem nota de reúso (não inventa cache)');
  }

  /* ---------------- D — O EXECUTOR USA A LIB ---------------- */
  hr('D — o executor usa a lib: memoização, progresso e data.cost');

  {
    const ex = read('src/lib/agent/toolExecutor.ts');
    assert(/case 'audio_normalize_loudness':\s*\n\s*return normalizeLoudnessTool\(/.test(ex), 'D1 dispatch vivo: audio_normalize_loudness → normalizeLoudnessTool (t48 preservado)');
    assert(/resolveLoudnessScope\(clips, \{/.test(ex), 'D2 o executor resolve o ESCOPO pela lib (uma verdade, não um filtro paralelo)');
    assert(/isVoiceCarrier: \(c\) => !!c\.mediaUrl && isVoiceCarrierClip\(c\)/.test(ex), 'D3 a régua injetada é a MESMA fonte de PCM do ducking (t61)');
    assert(/const clipId = typeof params\.clip_id === 'string'/.test(ex) && /params\.track_index/.test(ex), 'D4 os dois escopos entram por params (clip_id/track_index)');
    assert(/track_index "\$\{String\(rawTrack\)\}" não é um número/.test(ex), 'D5 track_index não numérico → recusa que ensina as faixas (não NaN mudo)');
    assert(/decodedByUrl = new Map/.test(ex) && /lufsByUrl = new Map/.test(ex), 'D6 PCM e LUFS memoizados POR FONTE (decodedByUrl/lufsByUrl)');
    assert(/decodedByUrl\.set\(url, decoded\)/.test(ex) && /cacheHits\+\+/.test(ex), 'D7 a fonte repetida entra como cache hit (o split não paga decode em dobro)');
    assert(/ctx\.reportJobProgress\?\.\(0, `Normalizando áudio/.test(ex), 'D8 o progresso nasce em 0 no canal t65 (o 0 % do campo vira narração)');
    assert(/ctx\.reportJobProgress\?\.\(\(\(i \+ 1\) \/ total\) \* 100/.test(ex), 'D9 o progresso avança POR CLIPE (i+1/total) — não há mais 5 min parado em 0 %');
    assert(/describeLoudnessScope\(plan\)/.test(ex) && /loudnessCostWarning\(plan\)/.test(ex) && /describeMeasuredCost\(cost\)/.test(ex), 'D10 o summary usa as três frases da lib (escopo, aviso, custo medido)');
    assert(/scope: plan\.kind/.test(ex) && /timeline_sec: Math\.round\(plan\.timelineSec/.test(ex), 'D11 data.cost declara o escopo e a timeline coberta');
    assert(/decoded_sec: Math\.round\(decodedSec/.test(ex) && /elapsed_ms: elapsedMs/.test(ex) && /cache_hits: cacheHits/.test(ex), 'D12 data.cost leva os números MEDIDOS (PCM, relógio, cache hits)');
    assert(/alreadyCount === total/.test(ex), 'D13 "já está no alvo" é sucesso idempotente (ok:true), não falha que induz retry');
  }

  /* ---------------- E — O SCHEMA ENSINA ANTES ---------------- */
  hr('E — o schema ensina o preço ANTES da chamada');

  {
    const reg = read('src/lib/agent/toolsRegistry.ts');
    const i = reg.indexOf("name: 'audio_normalize_loudness'");
    const j = reg.indexOf("name: 'audio_enhance_voice'", i);
    const bloco = reg.slice(i, j);
    assert(i > 0 && j > i, 'E1 o bloco do audio_normalize_loudness existe (até a vizinha enhance)');
    assert(/BS\.1770-4/.test(bloco), 'E2 a medida REAL segue declarada (BS.1770-4 — t48)');
    assert(/clip_id: \{ type: 'string'/.test(bloco) && /track_index: \{ type: 'number'/.test(bloco), 'E3 o schema oferece os DOIS escopos (clip_id/track_index)');
    assert(/ESCOPO = PREÇO/.test(bloco), 'E4 o schema nomeia a relação ESCOPO = PREÇO');
    assert(/ARQUIVO-FONTE INTEIRO/.test(bloco), 'E5 o schema declara que o PCM paga o ARQUIVO inteiro de cada fonte');
    assert(/MINUTOS — 5 min no campo/.test(bloco), 'E6 o schema avisa MINUTOS e cita o caso MEDIDO (5 min no campo)');
    assert(/custo MEDIDO \(PCM decodificado × relógio\)/.test(bloco), 'E7 o schema promete o custo medido no retorno (PCM × relógio)');
    assert(/MESMO arquivo pagam UM decode só/.test(bloco), 'E8 o schema declara a memoização por fonte');
    assert(/os dois juntos são ambíguos/.test(bloco), 'E9 o schema avisa que clip_id + track_index é ambíguo (antes de errar)');
    assert(/target_lufs: \{ type: 'number', default: -14/.test(bloco), 'E10 target_lufs segue o default -14 (nada regrediu)');
  }

  /* ---------------- F — CONTRATO E ALLOWLIST ---------------- */
  hr('F — o contrato ensina a mesma verdade; a prova tem allowlist');

  {
    const skill = read('src/lib/agent/ponte/skill.ts');
    const doc = read('docs/skill-galaxycut-ponte.md');
    for (const [nome, src] of [['skill.ts', skill], ['doc gerado', doc]]) {
      assert(/audio_normalize_loudness/.test(src), `F1 ${nome}: a skill nomeia a tool`);
      assert(/5 min com 0 % no campo/.test(src), `F2 ${nome}: a skill cita o caso medido (5 min com 0 %)`);
      assert(/clip_id/.test(src) && /track_index/.test(src), `F3 ${nome}: a skill ensina os dois escopos`);
      assert(/PCM × relógio/.test(src), `F4 ${nome}: a skill promete o custo medido (PCM × relógio)`);
    }
    assert(/5 min com 0 % no campo/.test(doc) && /PCM × relógio/.test(doc), 'F5 o doc gerado contém a MESMA verdade da fonte única (gen-ponte-skill-doc rodado)');

    const gi = read('.gitignore');
    assert(gi.includes('!/scripts/verify-t89-normalize-escopo.mjs'), 'F6 a prova t89 está na allowlist do .gitignore (a régua da casa)');
    assert(gi.includes('.t89verify*'), 'F7 o tmp da prova está ignorado (.t89verify*)');

    const t72 = read('scripts/verify-t72-olhos-restore.mjs');
    assert(/verifies\.length === 70/.test(t72) && /\[t95\]/.test(t72) && /\[t96\]/.test(t72), 'F8 a âncora da suíte foi reancorada para 70 (69 + [t95] e [t96] — o Whisper não espera o CDN: o motor das legendas mora em public/whisper e o worker o importa por caminho relativo, com o pipeline sob demanda porque o nome exportado é uma CLASSE; a anterior 67 + [t94] — o boot que esperava o Google Fonts e rebaixava 30 chunks por abertura; antes 66 + [t93] — o boot que subia um degrau por morte, o log de 1,3 GB e os snapshots sem poda)');
    assert(/\[t90\/P0\]/.test(t72), 'F9 a reancoragem DIZ A CAUSA no próprio texto ([t90/P0] — não é número cravado)');
    assert(/\[t91\/P0\]/.test(t72), 'F9b a reancoragem mais recente também diz a CAUSA no texto ([t91/P0] — o espelho sem imagem por canvas 0×0)');
    assert(/\[t92\/P0\]/.test(t72), 'F9c a reancoragem do P0-B também diz a CAUSA no texto ([t92/P0] — o schema que prometia preservar o tom)');
    assert(/\[t94\]/.test(t72), 'F9d a reancoragem do 1.7.14-b também diz a CAUSA no texto ([t94] — as fontes locais e o cache)');
    assert(/\[t93\]/.test(t72), 'F9d a reancoragem do 1.7.14 também diz a CAUSA no texto ([t93] — o boot, o log, os snapshots e o painel)');
  }

  /* ---------------- veredito ---------------- */
  console.log('\n' + '='.repeat(70));
  console.log(`[t89-verify] ${checks} asserções, ${failures.length} falha(s)`);
  if (failures.length) {
    console.error('FALHAS:');
    failures.forEach((f) => console.error('  ✗ ' + f));
    process.exit(1);
  }
  console.log(
    'T89 NORMALIZE ESCOPO verificado — o clipe certo paga um arquivo, a faixa paga uma faixa, a timeline inteira paga a timeline inteira — ' +
      'e o retorno narra o custo MEDIDO (PCM × relógio). O 0 %/5 min do campo morre com escopo + progresso + preço dito antes e depois.',
  );
  fs.rmSync(tmp, { recursive: true, force: true });
}

main().catch((e) => {
  console.error(e);
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(1);
});
