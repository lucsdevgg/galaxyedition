#!/usr/bin/env node
/**
 * GalaxyCut AI — [t45] Prova da UI FASE 2 (dark-first + rail + banda + shadcn).
 *
 *     node scripts/verify-ui-fase2.mjs
 *
 * CENÁRIOS (spec docs/spec-ui-fase2.md §5 — cada um afirma FONTE, não pixels;
 * a aceitação VISUAL é humana, molde t32-C4, no roteiro §2 das notes do v1.6):
 *   A — HEX=0 NA UI VIVA: nenhum hex cru em components/{harness,agent,setup,
 *        common} + app/page.tsx. EXENTOS POR REGRA (documentados no spec §2/F2):
 *        ctx.fillStyle do canvas (pintura do FILME, não chrome) — a única
 *        sobrevivência tolerada é em linha com fillStyle.
 *   B — TOKENS COM PAR: todo var(--x) citado pela UI viva existe em :root; se
 *        NÃO tem par em .dark, precisa estar na família FIXA documentada
 *        (--gc-blue, --stage-canvas, --term-*, --cog-surface, --brand-*) —
 *        janelas escuras por natureza: filme, console, cognição, identidade.
 *   C — RAIL ESQUERDA: WorkspaceRail com as 7 vistas na ordem canônica,
 *        aria-current + title + focus-visible; atalhos ⌘/Ctrl+1..7 WIRED no
 *        keydown do workspace lendo WORKSPACE_VIEWS (tabela única); topnav
 *        SEM o cluster central de tabs (morto do design limpo t43).
 *   D — BANDA FULL-WIDTH + COMPORTAMENTOS t46: harness view em pilha
 *        flex-col (não grid), TimelineCodeView full-width na banda inferior
 *        recebendo onUpdateClip/onAddClip/onDeleteClip; os comportamentos
 *        t46 (beginClipDrag, allowedTracks, teclado, snap, pxPerSec) vivem
 *        DENTRO do componente — conferidos por fonte. Mini-prévia t46 e a
 *        view timeline de tela cheia intactas.
 *   E — SHADCN ONDA 1: os 4 modais vivos (StyleDnaStudio, ExportHub,
 *        PontePanel, ModelHub) montam via @/components/ui/dialog, com
 *        DialogTitle e ZERO overlay 'fixed inset-0' handmade; ExportHub
 *        preserva a regra de não fechar durante export.
 *   F — DISCIPLINA: L1 asserts explícitos; L4 exitCode no finally (nunca
 *        exit(1) seco); contagem impressa no final.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const SRC = path.join(repoRoot, 'src');

const failures = [];
let checks = 0;
function assert(cond, label) {
  checks++;
  if (cond) console.log(`  ✓ ${label}`);
  else { failures.push(label); console.log(`  ✗ FALHOU: ${label}`); }
}
function hr(t) { console.log(`\n${'='.repeat(68)}\n${t}\n${'='.repeat(68)}`); }
const read = (p) => fs.readFileSync(p, 'utf8');

function walk(dir, exts, out = []) {
  for (const e of fs.readdirSync(dir)) {
    const p = path.join(dir, e);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, exts, out);
    else if (exts.some((x) => p.endsWith(x))) out.push(p);
  }
  return out;
}

async function main() {
  const VIVA_DIRS = ['components/harness', 'components/agent', 'components/setup', 'components/common'].map((d) => path.join(SRC, d));
  const vivaFiles = VIVA_DIRS.flatMap((d) => walk(d, ['.tsx', '.ts'])).concat([path.join(SRC, 'app', 'page.tsx')]);

  /* ============ A. hex=0 na UI viva ============ */
  hr('A — HEX=0 NA UI VIVA (exempt documentado: fillStyle do filme)');
  const HEX = /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{1})?\b|#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\b/g;
  let hexViol = [];
  let fillStyleOK = 0;
  for (const f of vivaFiles) {
    const lines = read(f).split('\n');
    lines.forEach((ln, i) => {
      const m = ln.match(HEX);
      if (!m) return;
      if (ln.includes('fillStyle')) { fillStyleOK += m.length; return; }
      hexViol.push(`${path.relative(repoRoot, f)}:${i + 1} ${m.join(' ')}`);
    });
  }
  assert(hexViol.length === 0, `hex cru fora da regra: ${hexViol.length === 0 ? 'ZERO' : hexViol.slice(0, 3).join(' | ')}`);
  assert(fillStyleOK >= 1, `exempt fillStyle (pintura do filme) presente e documentado (${fillStyleOK} hex)`);

  /* ============ B. tokens citados com par ============ */
  hr('B — TOKENS: citados pela UI viva 100% definidos; fixos com allowlist');
  const css = read(path.join(SRC, 'app', 'globals.css'));
  const rootDefs = new Set([...css.matchAll(/--([\w-]+)\s*:/g)].map((m) => m[1]));
  const darkBlock = css.match(/\.dark\s*\{([\s\S]*?)\n\}/);
  const darkDefs = new Set(darkBlock ? [...darkBlock[1].matchAll(/--([\w-]+)\s*:/g)].map((m) => m[1]) : []);
  const FIXED = ['gc-blue', 'stage-canvas', 'term-bg', 'term-head', 'term-border', 'term-text', 'term-dim', 'term-faint', 'term-blue', 'term-green', 'cog-surface', 'brand-bg', 'brand-purple', 'brand-cyan'];
  const cited = new Map();
  for (const f of vivaFiles) {
    const src = read(f);
    for (const m of src.matchAll(/var\(--([\w-]+)/g)) {
      if (!cited.has(m[1])) cited.set(m[1], path.relative(repoRoot, f));
    }
  }
  const undef = [...cited].filter(([t]) => !rootDefs.has(t));
  assert(undef.length === 0, `tokens citados indefinidos: ${undef.length === 0 ? 'ZERO' : undef.map(([t, f]) => `${t}(${f})`).join(' ')}`);
  const noPair = [...cited].filter(([t]) => rootDefs.has(t) && !darkDefs.has(t) && !FIXED.includes(t));
  assert(noPair.length === 0, `temáticos sem par claro/escuro: ${noPair.length === 0 ? 'ZERO' : noPair.map(([t]) => t).join(' ')}`);
  const fixedUsed = [...cited].filter(([t]) => FIXED.includes(t)).map(([t]) => t);
  assert(fixedUsed.length >= 8, `família fixa citada e allowlisted: ${fixedUsed.length} (${fixedUsed.slice(0, 4).join(', ')}…)`);

  /* ============ C. rail esquerda + atalhos ============ */
  hr('C — RAIL ESQUERDA (7 vistas, aria, atalhos wired, topnav limpo)');
  const rail = read(path.join(SRC, 'components', 'harness', 'WorkspaceRail.tsx'));
  const awh = read(path.join(SRC, 'components', 'harness', 'AgentHarnessWorkspace.tsx'));
  const topnav = read(path.join(SRC, 'components', 'harness', 'HarnessTopNav.tsx'));
  const railOrder = ['harness', 'media', 'timeline', 'remotion', 'style_dna', 'worklogs', 'terminal'];
  assert(/WORKSPACE_VIEWS[\s\S]*?'harness'[\s\S]*?'media'[\s\S]*?'timeline'[\s\S]*?'remotion'[\s\S]*?'style_dna'[\s\S]*?'worklogs'[\s\S]*?'terminal'/.test(rail), 'WORKSPACE_VIEWS: ordem canônica das 7 vistas');
  for (const v of railOrder) assert(new RegExp(`id: '${v}'`).test(rail), `rail item: ${v}`);
  assert(rail.includes('aria-current={isActive ? \'page\' : undefined}'), 'rail: aria-current de página');
  assert(rail.includes('focus-visible:ring-2') && rail.includes('TooltipContent'), 'rail: focus-visible + tooltip honestos (onda2/F2 emenda: radix Tooltip substitui o title= nativo — intenção preservada, motor melhorado)');
  assert(awh.includes('e.metaKey || e.ctrlKey') && awh.includes('WORKSPACE_VIEWS[n - 1]') && awh.includes('e.preventDefault()'), 'atalhos ⌘/Ctrl+1..7 wired no keydown (tabela única)');
  assert(awh.includes('<WorkspaceRail activeView={activeView} onSelectView={setActiveView} />'), 'rail montada no workspace');
  assert(!/const navTabs/.test(topnav) && !/navTabs\.map/.test(topnav), 'topnav: navTabs morto (cluster central fora — sem declaração nem map)');
  assert(!topnav.includes('onSelectView'), 'topnav: prop onSelectView fora do contrato');

  /* ============ D. aba Timeline + comportamentos t46 (t51: banda morta) ============ */
  hr('D — ABA TIMELINE (t51) + COMPORTAMENTOS t46 PRESERVADOS');
  const tcv = read(path.join(SRC, 'components', 'harness', 'TimelineCodeView.tsx'));
  assert(awh.includes("activeView === 'harness' ? 'h-full flex flex-col overflow-hidden'"), 'harness view em PILHA (flex-col), não grid');
  // [t51] pedido de campo: a timeline SAIU da view do chat (banda h-[264px]
  // morta) — vive SÓ na aba própria da rail, com o painel de propriedades.
  assert(!awh.includes('h-[264px]'), 'banda de timeline removida da view do chat (t51 — área do bot é do bot)');
  assert(awh.includes('TimelineCodeView'), 'TimelineCodeView montada na aba Timeline (a instância viva)');
  const tlIdx = awh.indexOf("activeView === 'timeline'");
  const tlChunk = awh.slice(tlIdx, tlIdx + 3600);
  assert(tlChunk.includes('onUpdateClip') && tlChunk.includes('onAddClip') && tlChunk.includes('onDeleteClip'), 'aba Timeline recebe os 3 handlers t46');
  assert(tlChunk.includes('selectedId={timelineSelectedId}') && tlChunk.includes('onSelectClip={setTimelineSelectedId}'), 'seleção CONTROLADA (t51) — o painel assina o clipe selecionado');
  assert(tlChunk.includes('<ClipPropertiesPanel'), 'painel de propriedades t51 na aba Timeline (a tela própria do clipe)');
  assert(awh.includes("activeView === 'timeline' ? 'h-full bg-[var(--s0)] flex'"), 'view timeline de tela cheia intacta (t46)');
  assert(awh.includes('drawPreviewLayers') && ahw_hasMini(awh), 'mini-prévia t46 (aside + drawPreviewLayers) intacta');
  function ahw_hasMini(s) { return s.includes('miniRef') || s.includes('aside'); }
  assert(tcv.includes('beginClipDrag'), 't46 vivo: beginClipDrag DENTRO do componente');
  assert(tcv.includes('allowedTracks'), 't46 vivo: allowedTracks (clamp por categoria)');
  assert(tcv.includes('pxPerSec'), 't43 vivo: pxPerSec ao vivo');
  assert(tcv.includes('.05') || /Math\.round\(.*\/\s*\.05/.test(tcv), 't46 vivo: snap 50ms');
  assert(tcv.includes('Delete') || tcv.includes('Backspace'), 't46 vivo: teclado delete');
  assert(awh.includes('views ficam SEMPRE montadas'), 'ritual preservado: views sempre montadas + hidden');

  /* ============ E. shadcn onda 1 ============ */
  hr('E — SHADCN ONDA 1: 4 modais vivos no radix Dialog');
  const modals = ['StyleDnaStudioModal', 'ExportHubModal', 'PontePanelModal', 'ModelHubModal'].map((n) => ({
    name: n,
    src: read(path.join(SRC, 'components', 'agent', `${n}.tsx`)),
  }));
  for (const m of modals) {
    assert(m.src.includes("from '@/components/ui/dialog'"), `${m.name}: importa @/components/ui/dialog`);
    assert(m.src.includes('<DialogContent'), `${m.name}: monta DialogContent (portal/foco/ESC de graça)`);
    assert(m.src.includes('<DialogTitle'), `${m.name}: DialogTitle (a11y)`);
    assert(!/className="fixed inset-0/.test(m.src) && !/className=\{`fixed inset-0/.test(m.src), `${m.name}: zero overlay handmade`);
  }
  const exportHub = modals.find((m) => m.name === 'ExportHubModal').src;
  assert(exportHub.includes('if (!open && !isExporting) onClose();'), 'ExportHub: regra "não fechar durante export" preservada no onOpenChange');

  /* ============ resultado ============ */
  hr(`RESULTADO: ${checks - failures.length}/${checks} asserções`);
  if (failures.length > 0) {
    console.log('FALHAS:');
    failures.forEach((f) => console.log(`  ✗ ${f}`));
    process.exitCode = 1;
  } else {
    console.log('T45 UI FASE 2 VERDE — dark-first, rail, banda e shadcn provados por fonte.');
  }
}

main().catch((e) => {
  console.error('ERRO FATAL DA PROVA:', e);
  process.exitCode = 1;
}).finally(() => {
  /* lição L4: nunca exit(1) seco — o finally sempre roda e o resumo já foi impresso */
});
