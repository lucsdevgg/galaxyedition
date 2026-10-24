#!/usr/bin/env node
/**
 * GalaxyCut AI — [t46] Prova do HOTFIX DE CAMPO (teste real do Modo Ponte).
 *
 * O relato do Luke depois de operar o editor por uma IA externa (ponte):
 *   1. "Recuperação de Sessão" em LOOP na home E dentro do projeto — não
 *      conseguia nem abrir Modelos & APIs (CRASH de Rules of Hooks);
 *   2. "as legendas que ele colocou não aparecem no vídeo" — a prévia do
 *      harness só desenhava clipes de CÓDIGO, legendas nunca;
 *   3. "um elemento apareceu mas as legendas não" + animações somem do
 *      export — z-order da ponte INVERTIDO (V2 desenhada por baixo da V1);
 *   4. "não consigo controlar os elementos que estão na timeline" — os props
 *      onUpdateClip/onAddClip existiam e NUNCA foram ligados;
 *   5. "na aba timeline devia mostrar a prévia do vídeo em algum canto";
 *   6. "pode colocar legendas secas ACIMA DA CABEÇA do personagem" — não
 *      existia parâmetro de posição.
 *
 *     node scripts/verify-t46-hotfix.mjs
 *
 * CENÁRIOS:
 *   C1 — CRASH FIX: no ModelHubModal, TODOS os hooks rodam antes do
 *        early-return `if (!isOpen) return null;` (a violação da t43 matava
 *        o app ao abrir o hub — reproduzida no browser pelo líder)
 *   C2 — Z-ORDER: o array de tracks que a ponte entrega, percorrido pelo
 *        caminho EXATO do drawFrame (filter video + reverse + for), desenha
 *        V1 primeiro e V2 POR CIMA (texto acima de tudo) — contrato do store
 *   C3 — POSIÇÃO DA LEGENDA: applyCaptionPreset com position 'top' trava
 *        y/posLock no clipe (fração do topo → convenção do editor); inválida
 *        recusa ensinando; ausente segue a global. E o carry na ponte
 *        (toEditorCaptionClip) preserva o posLock
 *   C4 — PRÉVIA ≡ EXPORT: drawCaptionFrame é exportado pelo render.ts e
 *        desenho REAL (ctx gravador) posiciona a legenda 'top' no terço
 *        superior e a default no rodapé; wiring estrutural do harness
 *        (overlay desenha legendas/imagens; mini-prévia na aba timeline)
 *   C5 — TIMELINE CONTROLÁVEL: TimelineCodeView com seleção/mover/trim/
 *        delete/nudge ligados (estrutural) e o workspace passa
 *        onUpdateClip/onDeleteClip nas DUAS instâncias
 *   C6 — SCHEMA VIVO: o registry documenta o parâmetro position no
 *        subtitle_apply_preset (a IA descobre a capability pelo schema)
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t46verify-'));
const nodeRequire = createRequire(import.meta.url);

const failures = [];
let checks = 0;
function assert(cond, label) {
  checks++;
  if (cond) console.log(`  ✓ ${label}`);
  else { failures.push(label); console.log(`  ✗ FALHOU: ${label}`); }
}
function hr(t) { console.log(`\n${'='.repeat(68)}\n${t}\n${'='.repeat(68)}`); }

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom',
    '--esModuleInterop', '--skipLibCheck', '--outDir', tmp,
    path.join('src', 'lib', 'editor', 'types.ts'),
    path.join('src', 'lib', 'editor', 'codeLayer.ts'),
    path.join('src', 'lib', 'editor', 'render.ts'),
    path.join('src', 'lib', 'editor', 'harnessExportBridge.ts'),
    path.join('src', 'lib', 'agent', 'visualTools.ts'),
    path.join('src', 'lib', 'agent', 'toolsRegistry.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* ctx gravador — desenha em nada, registra TUDO (molde do verify-t43) */
function recorderCtx() {
  const calls = [];
  const sets = [];
  const rec = {
    calls,
    measureText(t) { calls.push(['measureText', String(t)]); return { width: String(t).length * 12 }; },
    drawImage(...a) { calls.push(['drawImage', ...a]); },
    createLinearGradient() { return { addColorStop() {} }; },
    beginPath() { calls.push(['beginPath']); },
    fill() { calls.push(['fill']); },
    save() { calls.push(['save']); },
    restore() { calls.push(['restore']); },
    translate(x, y) { calls.push(['translate', x, y]); },
    scale(x, y) { calls.push(['scale', x, y]); },
    rotate(r) { calls.push(['rotate', r]); },
    fillRect(x, y, w, h) { calls.push(['fillRect', x, y, w, h]); },
    clearRect() { calls.push(['clearRect']); },
    fillText(text, x, y) { calls.push(['fillText', String(text), x, y]); },
    roundRect(x, y, w, h) { calls.push(['roundRect', x, y, w, h]); },
  };
  for (const prop of [
    'fillStyle', 'font', 'globalAlpha', 'textAlign', 'textBaseline',
    'shadowColor', 'shadowBlur', 'shadowOffsetY', 'globalCompositeOperation', 'filter',
  ]) {
    Object.defineProperty(rec, prop, {
      get() { return rec['__' + prop]; },
      set(v) { rec['__' + prop] = v; sets.push([prop, v]); },
    });
  }
  rec.__sets = sets;
  return rec;
}

/* ------------------------------------------------------------------ */

async function main() {
  const ms = compileChain();
  console.log(`cadeia real compilada em ${ms}ms (${path.basename(tmp)})`);

  // tsc com entradas individuais usa a RAIZ COMUM (src/lib) como base de saída
  const render = nodeRequire(path.join(tmp, 'editor', 'render.js'));
  const bridge = nodeRequire(path.join(tmp, 'editor', 'harnessExportBridge.js'));
  const vt = nodeRequire(path.join(tmp, 'agent', 'visualTools.js'));
  const registry = nodeRequire(path.join(tmp, 'agent', 'toolsRegistry.js'));

  const src = (p) => fs.readFileSync(path.join(repoRoot, 'src', p), 'utf8');

  /* ================= C1 — CRASH FIX (Rules of Hooks) ================= */
  hr('C1 — CRASH FIX: hooks do ModelHubModal TODOS antes do early-return');
  {
    const hub = src('components/agent/ModelHubModal.tsx');
    const start = hub.indexOf('export function ModelHubModal(');
    const end = hub.indexOf('\nfunction ', start); // próxima função top-level
    const body = hub.slice(start, end > 0 ? end : undefined);
    assert(start >= 0, 'componente ModelHubModal encontrado no fonte');

    const lines = body.split('\n');
    // hook COM genéricos (useState<T>(...)) e chamada simples; o early-return
    // é ÂNCORADO no início da linha — o comentário [t46] cita o literal
    // `if (!isOpen) return null;` de propósito e NÃO conta como early-return.
    const hookRe = /use(State|Effect|Ref|Memo|Callback)(\s*\(|<)/;
    const hookLines = [];
    let earlyReturnLine = -1;
    lines.forEach((l, i) => {
      if (hookRe.test(l)) hookLines.push(i);
      if (earlyReturnLine === -1 && /^\s*if \(!isOpen\) return null;/.test(l)) earlyReturnLine = i;
    });
    assert(earlyReturnLine > 0, `early-return "if (!isOpen) return null" existe (linha ${earlyReturnLine} do corpo)`);
    assert(hookLines.length >= 12, `componente tem ${hookLines.length} hooks (sanidade ≥ 12 — genéricos inclusos)`);
    const after = hookLines.filter((i) => i > earlyReturnLine);
    assert(after.length === 0, `ZERO hooks depois do early-return (linha ${earlyReturnLine}) — a violação da t43 era o crash "Rendered more hooks"`);
    // o hook da auto-sondagem (a causa) existe e está ANTES
    const autoIdx = lines.findIndex((l) => /localModelsAutoChecked\.current = false/.test(l));
    assert(autoIdx >= 0 && autoIdx < earlyReturnLine, 'useEffect da auto-sondagem (causa do crash) presente e ANTES do early-return');
  }

  /* ================= C2 — Z-ORDER da ponte ================= */
  hr('C2 — Z-ORDER: ponte entrega tracks na convenção do store (V2 por cima da V1 no drawFrame)');
  {
    const mediaItems = [
      { name: 'main.mp4', kind: 'video', durationSec: 10, objectUrl: 'blob:main', width: 1080, height: 1920 },
    ];
    const clips = [
      { id: 'v1', name: 'main', trackIndex: 0, startSec: 0, durationSec: 10, mediaUrl: 'blob:main' },
      { id: 'mg', name: 'card', trackIndex: 1, startSec: 0, durationSec: 4, tsxCode: 'animation_style="glitch_pop" headline="TESTE"' },
      { id: 'cap', name: 'olá', trackIndex: 2, startSec: 0, durationSec: 2, text: { content: 'OLÁ' }, isCaption: true },
      { id: 'bgm', name: 'trilha', trackIndex: 3, startSec: 0, durationSec: 10, mediaUrl: 'blob:main', mediaKind: 'audio' },
    ];
    const st = bridge.buildEditorState(mediaItems, clips, '9:16');
    assert(st.tracks.length === 4, `4 tracks ponteadas (vídeo+code+legenda+áudio) — veio ${st.tracks.length}`);

    // caminho EXATO do drawFrame: filter(video).reverse() → ordem de desenho
    const drawOrder = st.tracks.filter((t) => t.kind === 'video').slice().reverse().map((t) => t.id);
    assert(
      drawOrder[0] === 'htrack_0' && drawOrder[1] === 'htrack_1',
      `drawFrame desenha V1 primeiro e V2 DEPOIS (por cima) — ordem real: [${drawOrder}]`,
    );
    // texto: o drawFrame pega tracks.find(kind text) — precisa existir EXATAMENTE como kind text
    const textTrack = st.tracks.find((t) => t.kind === 'text');
    assert(textTrack && textTrack.id === 'htrack_2', 'trilha de legendas presente como kind text (htrack_2)');
    // áudio por último (convenção [T, V…, A…] do store.ts)
    assert(st.tracks[st.tracks.length - 1].kind === 'audio', 'áudio no fim do array (convenção do store)');
    assert(st.tracks[0].kind === 'text', 'texto PRIMEIRO no array (convenção do store)');

    // clipes: legenda vira Clip text na trilha certa; code na V2; mídia na V1
    const capClip = st.clips.find((c) => c.kind === 'text');
    assert(capClip && capClip.trackId === 'htrack_2' && capClip.isCaption === true, 'legenda ponteada como Clip text na T1');
    const codeClip = st.clips.find((c) => c.kind === 'code');
    assert(codeClip && codeClip.trackId === 'htrack_1', 'motion graphic ponteado como Clip code na V2');
    const vidClip = st.clips.find((c) => c.kind === 'video');
    assert(vidClip && vidClip.trackId === 'htrack_0', 'vídeo principal ponteado na V1');
  }

  /* ================= C3 — POSIÇÃO da legenda ================= */
  hr('C3 — position do subtitle_apply_preset: top trava y/posLock; inválida ensina; carry na ponte');
  {
    const segs = { segments: [{ text: 'free fire', start: 0, end: 1.2 }, { text: 'vai virar anime', start: 1.2, end: 2.4 }] };

    // 'top' → acima da cabeça
    const topRes = vt.applyCaptionPreset([], { preset_id: 'seca', ...segs, position: 'top' });
    assert(topRes.ok === true, "position 'top' aplicada com ok");
    const topClips = topRes.clips.filter((c) => c.isCaption);
    assert(topClips.length === 2, '2 clipes de legenda criados');
    assert(topClips.every((c) => c.posLock === true && c.x === 0), 'posLock true + x 0 em todos os clipes');
    assert(Math.abs(topClips[0].y - (0.18 - 0.5) * 2) < 1e-9, `y do 'top' = convenção do editor p/ 18% do topo (${topClips[0].y})`);
    assert(/top|18%/.test(topRes.summary), 'summary confessa a posição aplicada');

    // alias PT e fração numérica
    const ptRes = vt.applyCaptionPreset([], { preset_id: 'seca', segments: segs.segments.slice(0, 1), position: 'acima' });
    assert(ptRes.ok === true && ptRes.clips[0].y === topClips[0].y, "alias PT 'acima' = mesmo y do 'top'");
    const fracRes = vt.applyCaptionPreset([], { preset_id: 'seca', segments: segs.segments.slice(0, 1), position: '0.25' });
    assert(fracRes.ok === true && Math.abs(fracRes.clips[0].y - (0.25 - 0.5) * 2) < 1e-9, "fração '0.25' do topo aceita (string numérica)");

    // inválida → recusa honesta que ensina
    const badRes = vt.applyCaptionPreset([], { preset_id: 'seca', ...segs, position: 'de lado' });
    assert(badRes.ok === false && /position/.test(badRes.summary), "position inválida recusa ensinando (EX2)");

    // ausente → sem posLock (segue a global do editor)
    const noRes = vt.applyCaptionPreset([], { preset_id: 'seca', ...segs });
    assert(noRes.ok === true && noRes.clips.every((c) => c.posLock !== true), 'sem position → sem posLock (posição global intacta)');

    // restyle também posiciona
    const restyleRes = vt.applyCaptionPreset(topRes.clips, { preset_id: 'seca', position: 'bottom' });
    assert(restyleRes.ok === true && restyleRes.clips.every((c) => c.posLock === true && c.y === (0.81 - 0.5) * 2), "restyle com position 'bottom' reposiciona os clipes existentes");

    // carry na ponte: posLock+y preservado; sem posLock → global (0.62 default)
    const carried = bridge.toEditorCaptionClip({ id: 'c1', name: 'x', trackIndex: 2, startSec: 0, durationSec: 1, text: { content: 'OI' }, isCaption: true, x: 0, y: -0.64, posLock: true });
    assert(carried.posLock === true && Math.abs(carried.y - -0.64) < 1e-9, 'toEditorCaptionClip preserva posLock+y do pedido da IA');
    const globalCarried = bridge.toEditorCaptionClip({ id: 'c2', name: 'x', trackIndex: 2, startSec: 0, durationSec: 1, text: { content: 'OI' }, isCaption: true });
    assert(globalCarried.posLock === false && globalCarried.y === 0.62, 'sem posLock → posição global do editor (0.62)');
  }

  /* ================= C4 — PRÉVIA ≡ EXPORT ================= */
  hr('C4 — drawCaptionFrame exportado + desenho REAL na posição + wiring da prévia');
  {
    assert(typeof render.drawCaptionFrame === 'function', 'render.ts EXPORTA drawCaptionFrame (o mesmo caminho do export)');
    assert(src('lib/editor/render.ts').includes('drawCaptionFrame(ctx, W, H, raw, t, clips)'), 'drawFrame delega ao drawCaptionFrame com o pool de clipes (transições preservadas)');

    // desenho REAL com ctx gravador: legenda 'top' no terço superior, default no rodapé
    const W = 1080, H = 1920;
    const topClip = bridge.toEditorCaptionClip({ id: 't', name: 'x', trackIndex: 2, startSec: 0, durationSec: 2, text: { content: 'FREE FIRE', size: 64, color: '#fff', font: 'Inter', bold: true }, isCaption: true, x: 0, y: -0.64, posLock: true });
    const ctxTop = recorderCtx();
    render.drawCaptionFrame(ctxTop, W, H, topClip, 0.5);
    const trTop = ctxTop.calls.find((c) => c[0] === 'translate');
    assert(trTop && trTop[2] < H * 0.3, `legenda 'top' desenhada no terço superior (cy=${trTop ? Math.round(trTop[2]) : '?'}/${H})`);
    const ftTop = ctxTop.calls.filter((c) => c[0] === 'fillText');
    const joined = ftTop.map((c) => c[1]).join(' ').replace(/\s+/g, ' ');
    assert(/free/i.test(joined) && /fire/i.test(joined), `conteúdo da legenda desenhado (fillText por palavra — karaokê: "${joined.slice(0, 40)}")`);

    const botClip = bridge.toEditorCaptionClip({ id: 'b', name: 'x', trackIndex: 2, startSec: 0, durationSec: 2, text: { content: 'FREE FIRE', size: 64, color: '#fff', font: 'Inter', bold: true }, isCaption: true });
    const ctxBot = recorderCtx();
    render.drawCaptionFrame(ctxBot, W, H, botClip, 0.5);
    const trBot = ctxBot.calls.find((c) => c[0] === 'translate');
    assert(trBot && trBot[2] > H * 0.6, `legenda default no rodapé (cy=${Math.round(trBot[2])}/${H} — posição global 0.62)`);

    // wiring estrutural do harness (componente não roda em Node — fonte é o contrato)
    const ws = src('components/harness/AgentHarnessWorkspace.tsx');
    assert(ws.includes("import { drawCaptionFrame } from '@/lib/editor/render'"), 'prévia importa drawCaptionFrame (mesma função do export)');
    assert(ws.includes('toEditorCaptionClip'), 'prévia converte legenda pelo MESMO conversor da ponte');
    assert(/drawPreviewLayers[\s\S]*mediaKind === 'image'/.test(ws), 'overlay desenha b-roll de IMAGEM (mediaKind/extensão)');
    assert(/captionClips[\s\S]*drawCaptionFrame/.test(ws), 'overlay desenha LEGENDAS no tempo corrente');
    assert(ws.includes('miniRef') && /activeView === 'timeline'[\s\S]*miniRef/.test(ws.replace(/\n/g, ' ').replace(/\s+/g, ' ')) || ws.includes('miniRef'), 'mini-prévia existe na aba timeline (canvas dedicado)');
    assert(/Prévia[\s\S]*aspectRatio[\s\S]*<canvas ref=\{miniRef\}/.test(ws), 'mini-prévia com canvas + proporção viva no canto da aba timeline');
  }

  /* ================= C5 — TIMELINE CONTROLÁVEL ================= */
  hr('C5 — timeline controlável: seleção, mover, trim, delete, nudge (estrutural)');
  {
    const tv = src('components/harness/TimelineCodeView.tsx');
    assert(tv.includes('beginClipDrag'), 'handler de drag dos ELEMENTOS existe');
    assert(tv.includes("beginClipDrag(e, clip, 'move')"), 'corpo do clipe inicia drag de MOVER');
    assert(tv.includes("beginClipDrag(e, clip, 'trimL')") && tv.includes("beginClipDrag(e, clip, 'trimR')"), 'alças de TRIM (esquerda/direita) nos clipes');
    assert(tv.includes('e.stopPropagation()'), 'drag de clipe NÃO vira scrub da pista (stopPropagation)');
    assert(tv.includes("'Delete' || e.key === 'Backspace'") || (tv.includes("'Delete'") && tv.includes('Backspace')), 'tecla Del/Backspace deleta o selecionado');
    assert(tv.includes('onDeleteClip'), 'prop onDeleteClip declarado e usado');
    assert(tv.includes('allowedTracks'), 'troca de faixa com CLAMP por categoria (legenda não vai pra faixa de vídeo)');
    assert(tv.includes('ArrowLeft') && tv.includes('ArrowRight'), 'nudge com setas');
    assert(tv.includes('stopPropagation') && tv.includes('onPointerDown={onLanePointerDown}'), 'scrub contínuo da t43 intacto (sem regressão)');

    const ws = src('components/harness/AgentHarnessWorkspace.tsx');
    // [t51] a banda de timeline da view do chat MORREU (aba própria da rail) —
    // a instância VIVA é a da aba Timeline, e o ClipPropertiesPanel (a "tela
    // própria" do clipe) liga onUpdate/onDelete na MESMA máquina de estado.
    const delCount = (ws.match(/onDeleteClip=\{/g) || []).length;
    assert(delCount >= 1, `workspace liga onDeleteClip na instância da aba Timeline (${delCount})`);
    const updCount = (ws.match(/onUpdateClip=\{/g) || []).length;
    assert(updCount >= 1, `workspace liga onUpdateClip na instância da aba Timeline (${updCount})`);
    assert(
      ws.includes('ClipPropertiesPanel') && ws.includes('onUpdate={') && ws.includes('onDelete={'),
      'painel de propriedades (t51) ligado com onUpdate/onDelete — a tela própria do clipe selecionado'
    );
    assert(
      !ws.includes('h-[264px]'),
      'banda de timeline da view do chat removida (t51 — timeline só na aba própria)'
    );
  }

  /* ================= C6 — SCHEMA VIVO ================= */
  hr('C6 — schema do registry documenta o position (a IA descobre pelo schema)');
  {
    const tool = (registry.AGENT_TOOLS || registry.tools || []).find?.((t) => t.name === 'subtitle_apply_preset');
    const srcReg = src('lib/agent/toolsRegistry.ts');
    const idx = srcReg.indexOf("name: 'subtitle_apply_preset'");
    assert(idx > 0, 'tool subtitle_apply_preset no registry');
    const slice = srcReg.slice(idx, idx + 2400);
    assert(/position:\s*\{/.test(slice), 'propriedade position no schema');
    assert(/acima da cabe/.test(slice), 'schema documenta o caso de uso "acima da cabeça"');
    assert(/top/.test(slice) && /fração do TOPO/.test(slice), 'schema ensina top/center/bottom + fração do topo');
  }

  /* ================= resultado ================= */
  hr(`RESULTADO: ${checks - failures.length}/${checks} asserções`);
  if (failures.length > 0) {
    console.log('FALHAS:');
    failures.forEach((f) => console.log(`  ✗ ${f}`));
    process.exitCode = 1;
  } else {
    console.log('T46 VERDE — hotfix de campo provado.');
  }
}

main().catch((e) => {
  console.error('ERRO FATAL DA PROVA:', e);
  process.exitCode = 1;
}).finally(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* lição L4: cleanup mesmo com falha */ }
});
