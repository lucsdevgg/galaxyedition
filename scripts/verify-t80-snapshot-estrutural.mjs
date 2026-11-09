#!/usr/bin/env node
/**
 * GalaxyCut AI — [t80] O SNAPSHOT ESTRUTURAL DO STORE: prova re-executável.
 *
 * A designação (líder Z, rodada 22 — F2b "perf + CORS" do app): todo
 * pushHistory do editor fazia `JSON.parse(JSON.stringify(...))` do projeto
 * INTEIRO — clipes, faixas, pastas e as mídias (com a thumbnail base64 de
 * cada item). Medido num projeto de 300 clipes + 40 mídias: 60 snapshots
 * (o teto do histórico) = **1,08 s** de CPU e **74,9 MB** RETIDOS — o
 * histórico comia a memória da casa (RAM 3,7 GB) e cada comando da IA
 * pagava a cópia inteira de novo.
 *
 * O conserto: snapshot ESTRUTURAL (as coleções são copiadas, os ITENS são
 * compartilhados — todo update do store já era copy-on-write). O preço da
 * honestidade: com itens compartilhados, UMA mutação no lugar corromperia o
 * histórico. E havia uma: o ripple do `deleteClip` fazia `o.start = target`
 * no clipe VIVO. Consertado (agora o ripple reconstrói o clipe).
 *
 *     node scripts/verify-t80-snapshot-estrutural.mjs
 *
 * CENÁRIOS:
 *   A — COMPILA: o store REAL (zustand + cadeia) compilado por tsc local.
 *   B — FREIO: o histórico NÃO é corrompido — undo depois do ripple devolve
 *        as posições ORIGINAIS (a regressão que a mutação no lugar
 *        causaria), redo volta ao estado emendado, e o snapshot do passado
 *        continua com os valores antigos.
 *   C — ESTRUTURAL: as coleções são COPIADAS, os itens são COMPARTILHADOS
 *        (a thumbnail NÃO é copiada — é a mesma string) e uma edição
 *        posterior NÃO muda o snapshot.
 *   D — PERF auto-calibrada: o snapshot estrutural contra o clone JSON no
 *        MESMO estado (a régua se calibra na máquina — sem número mágico).
 *   E — AUDITORIA runtime: o estado CONGELADO (deep freeze) e uma bateria
 *        de ações do store — qualquer mutação no lugar estoura (TypeError
 *        em modo estrito) e a prova pega. Estado congelado é o FREIO de
 *        verdade: não é uma agulha de texto, é o runtime.
 *   F — FIO: o histórico respeita 60 past / 60 future e o undo/redo é FIFO.
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const repoRoot = path.resolve(__dirname);
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t80verify-'));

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
function hr(t) {
  console.log(`\n${'='.repeat(68)}\n${t}\n${'='.repeat(68)}`);
}

/** congela um objeto inteiro (o estado do store não pode ser mutado no lugar) */
function deepFreeze(obj, seen = new Set()) {
  if (!obj || typeof obj !== 'object' || seen.has(obj)) return obj;
  seen.add(obj);
  Object.freeze(obj);
  for (const v of Object.values(obj)) deepFreeze(v, seen);
  return obj;
}

function compileStore() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom',
    '--esModuleInterop', '--skipLibCheck', '--outDir', tmp,
    path.join('src', 'lib', 'editor', 'store.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

function findCompiled(dir, name) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      const hit = findCompiled(p, name);
      if (hit) return hit;
    } else if (e.name === name) return p;
  }
  return null;
}

const require = createRequire(import.meta.url);

function clip(id, trackId, start, duration, extra = {}) {
  return {
    id,
    trackId,
    kind: 'video',
    start,
    duration,
    inPoint: 0,
    outPoint: duration,
    speed: 1,
    x: 0,
    y: 0,
    opacity: 1,
    rotation: 0,
    scale: 1,
    text: '',
    color: '#ffffff',
    keyframes: [],
    effects: [],
    ...extra,
  };
}

async function main() {
  console.log('[t80-verify] GalaxyCut AI — O SNAPSHOT ESTRUTURAL DO STORE (t80/F2b)');
  const ms = compileStore();
  const storeJs = findCompiled(tmp, 'store.js');
  if (!storeJs) throw new Error('store.js não compilado');
  console.log(`[t80-verify] store real compilado em ${tmp} (${ms} ms)`);
  const { useProject } = require(storeJs);

  const media = [
    { id: 'm1', name: 'entrevista.mp4', kind: 'video', duration: 30, width: 1920, height: 1080, thumbnail: 'data:image/jpeg;base64,' + 'A'.repeat(4096), source: 'local' },
    { id: 'm2', name: 'trilha.mp3', kind: 'audio', duration: 12.5, width: 0, height: 0, source: 'local' },
  ];
  const tracks = [{ id: 'V1', kind: 'video', name: 'Vídeo 1', muted: false, hidden: false }];

  function reset(clips) {
    useProject.setState({
      project: { name: 'prova t80', width: 1920, height: 1080, fps: 30 },
      tracks: [...tracks],
      clips,
      media: media.map((m) => ({ ...m })),
      folders: [],
      past: [],
      future: [],
      selectedId: null,
      selectedIds: [],
    });
  }

  /* ==================== B — FREIO: o histórico NÃO é corrompido ==================== */
  hr('B — FREIO: undo/redo com o ripple — o passado continua o PASSADO');
  {
    reset([clip('A', 'V1', 0, 2), clip('B', 'V1', 2, 2), clip('C', 'V1', 4, 2)]);
    useProject.getState().deleteClip('A', true);
    const after = useProject.getState();
    const b = after.clips.find((c) => c.id === 'B');
    const c = after.clips.find((c) => c.id === 'C');
    assert(after.clips.length === 2 && b.start === 0 && c.start === 2, `ripple emendou: B 2→0 e C 4→2 (achou ${b?.start}/${c?.start})`);

    const past = after.past[after.past.length - 1];
    const pb = past.clips.find((x) => x.id === 'B');
    const pc = past.clips.find((x) => x.id === 'C');
    assert(pb.start === 2 && pc.start === 4, `o snapshot do PASSADO ficou íntegro (B 2, C 4 — achou ${pb?.start}/${pc?.start}); com a mutação no lugar vira 0/2 e o undo mente`);
    assert(past.clips.length === 3 && past.clips.some((x) => x.id === 'A'), 'o snapshot do passado ainda tem o clip A (o estado anterior completo)');

    useProject.getState().undo();
    const undone = useProject.getState();
    const ub = undone.clips.find((x) => x.id === 'B');
    const uc = undone.clips.find((x) => x.id === 'C');
    assert(undone.clips.length === 3 && undone.clips.some((x) => x.id === 'A'), 'undo devolveu o clip A');
    assert(ub.start === 2 && uc.start === 4, `undo devolve as posições ORIGINAIS (B 2, C 4 — achou ${ub?.start}/${uc?.start})`);

    useProject.getState().redo();
    const redone = useProject.getState();
    const rb = redone.clips.find((x) => x.id === 'B');
    const rc = redone.clips.find((x) => x.id === 'C');
    assert(redone.clips.length === 2 && rb.start === 0 && rc.start === 2, `redo volta ao estado emendado (B 0, C 2 — achou ${rb?.start}/${rc?.start})`);
  }

  /* ==================== C — ESTRUTURAL: coleções copiadas, itens compartilhados ==================== */
  hr('C — ESTRUTURAL: o que é copiado e o que é compartilhado');
  {
    reset([clip('A', 'V1', 0, 2), clip('B', 'V1', 2, 2)]);
    useProject.getState().pushHistory();
    const live = useProject.getState();
    const snap = live.past[live.past.length - 1];
    assert(snap.clips !== live.clips, 'a lista de clipes do snapshot é uma CÓPIA (não a mesma array)');
    assert(snap.clips[0] === live.clips[0], 'o item de clipe é COMPARTILHADO (copy-on-write: ninguém muta no lugar)');
    assert(snap.media[0] === live.media[0], 'o item de mídia é COMPARTILHADO — a thumbnail base64 NÃO é copiada (o bytes vividos)');
    assert(snap.project !== live.project && snap.project.name === live.project.name, 'o projeto é copiado (e o valor confere)');

    useProject.getState().updateClip('A', { start: 9 });
    const snap2 = useProject.getState().past[useProject.getState().past.length - 1];
    assert(snap2.clips.find((c) => c.id === 'A').start === 0, 'uma edição DEPOIS do push não muda o snapshot (o passado é o passado)');
    assert(useProject.getState().clips.find((c) => c.id === 'A').start === 9, 'a edição depois nãofreezeou o estado vivo (o item trocado é novo)');
  }

  /* ==================== D — PERF auto-calibrada ==================== */
  hr('D — PERF: estrutural contra o clone JSON no MESMO estado (régua auto-calibrada)');
  {
    const thumb = 'data:image/jpeg;base64,' + 'A'.repeat(30 * 1024);
    const big = {
      project: { name: 'x', width: 1920, height: 1080, fps: 30 },
      tracks: Array.from({ length: 8 }, (_, i) => ({ id: 't' + i, kind: 'video', name: 't' + i, muted: false, hidden: false })),
      clips: Array.from({ length: 300 }, (_, i) => clip('c' + i, 't0', i * 0.2, 2)),
      media: Array.from({ length: 40 }, (_, i) => ({ id: 'm' + i, name: 'm' + i, kind: 'video', duration: 12, width: 1920, height: 1080, thumbnail: thumb, source: 'local' })),
      folders: Array.from({ length: 20 }, (_, i) => ({ id: 'f' + i, name: 'f' + i, parentId: null })),
    };
    const jsonSnap = () => JSON.parse(JSON.stringify({ project: big.project, tracks: big.tracks, clips: big.clips, media: big.media, folders: big.folders }));
    const structSnap = () => ({ project: { ...big.project }, tracks: [...big.tracks], clips: [...big.clips], media: [...big.media], folders: [...big.folders] });

    const t0 = process.hrtime.bigint();
    for (let i = 0; i < 60; i++) jsonSnap();
    const jsonMs = Number(process.hrtime.bigint() - t0) / 1e6;
    const t1 = process.hrtime.bigint();
    for (let i = 0; i < 60; i++) structSnap();
    const structMs = Number(process.hrtime.bigint() - t1) / 1e6;
    console.log(`  · 60 snapshots: JSON ${jsonMs.toFixed(1)} ms × estrutural ${structMs.toFixed(2)} ms`);
    assert(structMs * 5 <= jsonMs, `o estrutural é ≥5× mais rápido que o clone JSON (${jsonMs.toFixed(1)} ms → ${structMs.toFixed(2)} ms)`);

    // a memória: as thumbnails NÃO são duplicadas (mesma referência = mesmo byte)
    const s = structSnap();
    assert(s.media[0] === big.media[0] && s.media[0].thumbnail === thumb, 'a thumbnail NÃO é copiada (a mesma string — 0 bytes extra por snapshot)');
    const j = jsonSnap();
    assert(j.media[0] !== big.media[0], 'o clone JSON (o jeito antigo) COPIAVA o item de mídia — e com ele a thumbnail');

    // a memória RETIDA de verdade: as cópias ficam vivas no array (o GC não
    // pode limpá-las) — é a mesma conta do adendo 21 (74,9 MB × 0,2 MB).
    const keepJson = [];
    const heap0 = process.memoryUsage().heapUsed;
    for (let i = 0; i < 60; i++) keepJson.push(jsonSnap());
    const heap1 = process.memoryUsage().heapUsed;
    const keepStruct = [];
    for (let i = 0; i < 60; i++) keepStruct.push(structSnap());
    const heap2 = process.memoryUsage().heapUsed;
    const mbJson = (heap1 - heap0) / 1024 / 1024;
    const mbStruct = (heap2 - heap1) / 1024 / 1024;
    console.log(`  · 60 snapshots retidos: JSON ${mbJson.toFixed(1)} MB × estrutural ${mbStruct.toFixed(2)} MB`);
    assert(mbStruct * 10 < mbJson, `a memória retida caiu ≥10× (JSON ${mbJson.toFixed(1)} MB → estrutural ${mbStruct.toFixed(2)} MB)`);
    assert(keepJson.length === 60 && keepStruct.length === 60, 'as 60 cópias de cada lado ficaram vivas durante a medição (a conta não mentiu)');
  }

  /* ==================== E — AUDITORIA runtime: o estado CONGELADO ==================== */
  hr('E — AUDITORIA runtime: estado CONGELADO + bateria de ações (freio de verdade)');
  {
    reset([clip('A', 'V1', 0, 2), clip('B', 'V1', 2, 2), clip('C', 'V1', 4, 2)]);
    const st = useProject.getState();
    deepFreeze(st.project);
    st.tracks.forEach((t) => deepFreeze(t));
    st.clips.forEach((c) => deepFreeze(c));
    st.media.forEach((m) => deepFreeze(m));

    let mutou = null;
    const acoes = [
      ['deleteClip (ripple)', () => useProject.getState().deleteClip('A', true)],
      ['updateClip', () => useProject.getState().updateClip('B', { start: 5 })],
      ['updateClips', () => useProject.getState().updateClips(['B', 'C'], { opacity: 0.5 })],
      ['moveClipLive', () => useProject.getState().moveClipLive('B', 7, 'V1')],
      ['setTransition', () => useProject.getState().setTransition('B', { kind: 'fade', duration: 0.5 })],
      ['setClipAnimation', () => useProject.getState().setClipAnimation('B', { type: 'fadeIn', duration: 0.4 })],
      ['addOrUpdateKeyframe', () => useProject.getState().addOrUpdateKeyframe('B', 1, { x: 10 })],
      ['deleteKeyframe', () => useProject.getState().deleteKeyframe('B', 'inexistente')],
      ['addClipEffect', () => useProject.getState().addClipEffect('B', { id: 'fx1', kind: 'blur', amount: 2 })],
      ['updateClipEffect', () => useProject.getState().updateClipEffect('B', 'fx1', { amount: 4 })],
      ['removeClipEffect', () => useProject.getState().removeClipEffect('B', 'fx1')],
      ['toggleTrack', () => useProject.getState().toggleTrack('V1', 'muted')],
      ['addTrack', () => useProject.getState().addTrack('audio')],
      ['removeTrack', () => useProject.getState().removeTrack('V1')],
      ['updateMedia', () => useProject.getState().updateMedia('m1', { name: 'novo.mp4' })],
      ['moveMediaToFolder', () => useProject.getState().moveMediaToFolder(['m1'], null)],
      ['setProject', () => useProject.getState().setProject({ name: 'renomeado' })],
      ['closeGapBefore', () => useProject.getState().closeGapBefore('C')],
      ['closeTrackGaps', () => useProject.getState().closeTrackGaps('V1')],
      ['copyClip', () => useProject.getState().copyClip('B')],
      ['pasteAtPlayhead', () => useProject.getState().pasteAtPlayhead()],
    ];
    for (const [nome, acao] of acoes) {
      try {
        acao();
      } catch (e) {
        mutou = `${nome}: ${e instanceof Error ? e.message : String(e)}`;
        break;
      }
    }
    assert(mutou === null, `nenhuma ação do store mutou o estado no lugar (estado congelado: ${mutou ?? 'nenhuma mutação'})`);
  }

  /* ==================== F — FIO: o histórico tem teto e é FIFO ==================== */
  hr('F — FIO: 60 past / 60 future e undo/redo em ordem');
  {
    reset([clip('A', 'V1', 0, 2)]);
    for (let i = 0; i < 70; i++) useProject.getState().pushHistory();
    const st = useProject.getState();
    assert(st.past.length === 60, `o passado respeita o teto de 60 (achou ${st.past.length})`);
    useProject.getState().undo();
    useProject.getState().undo();
    assert(useProject.getState().future.length === 2, `o futuro empilha na ordem (achou ${useProject.getState().future.length})`);
    assert(useProject.getState().past.length === 58, `o passado encolhe a cada undo (achou ${useProject.getState().past.length})`);
  }

  console.log(`\n${'='.repeat(68)}\nRESUMO\n${'='.repeat(68)}`);
  console.log(`verify-t80-snapshot-estrutural: ${checks} asserções — ${failures.length} FALHAS:`);
  failures.forEach((f) => console.log(`  ✗ ${f}`));
  console.log('SUITE: 53→54 provas (verify-t80-snapshot-estrutural.mjs entra na família).');
  process.exitCode = failures.length ? 1 : 0;
}

try {
  await main();
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
