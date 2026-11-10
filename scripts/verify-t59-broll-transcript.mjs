#!/usr/bin/env node
/**
 * GalaxyCut AI — [t59] COPILOTO V3 PARTE 2: prova re-executável.
 *
 * A designação (vzalw9tqwst + veredito/ordem vo4dawn7dpro/vo4dawnvo4x6):
 * b-roll por palavra-chave (o visual_insert_broll REAL da t39 casado com as
 * keywords do word-sync t43 — "a IA pede 'b-roll de X' e a tool acha o
 * trecho certo") + edição por transcrição (clique na palavra = seleção/edição
 * do trecho correspondente da timeline — o caminho de entrada pelo texto).
 * Extensão de capacidade existente: SPEC-FIRST não exigido; parágrafo de
 * plano na sala antes de abrir código (feito — mmvo5k4cs-a3ac).
 *
 *     node scripts/verify-t59-broll-transcript.mjs
 *
 * CENÁRIOS:
 *   A — COMPILA: tsc local compila visualTools + toolsRegistry + planMode
 *        (commonjs, tmp — molde t53/t57) e require() volta vivo.
 *   B — LIB PURA findKeywordOccurrences: words absolutos do turno, segments
 *        com words embutidos, text.words dos clipes (relativo→absoluto com
 *        startSec), normalização NFD/pontuação/caixa, sticker/outras faixas
 *        ignorados, keyword vazia/ausente → [], determinismo.
 *   C — SUBSTRATO C1: applyCaptionPreset GRAVA text.words relativos nos
 *        clipes que cria quando os segments do word-sync os trazem (e só
 *        então); clamps e filtros honestos; 'none' segue removendo legendas.
 *   D — REGISTRY: 52 tools PRESERVADOS (as 5 agulhas irmãs intactas) e a
 *        visual_insert_broll estendida: required ['search_query'], params
 *        keyword/max_insertions/words/segments, description honesta.
 *   E — EXECUTOR: caminho keyword wired (findKeywordOccurrences + tempo da
 *        palavra + N inserções com 1 download), honest-fail que ENSINA,
 *        start_timestamp obrigatório só SEM keyword, logDecision com nota.
 *   F — UI EDIÇÃO POR TRANSCRIÇÃO: 8ª vista 'transcript' (⌘8, ordem das 7
 *        primeiras intacta), TranscriptionPanel com palavras clicáveis
 *        (onSelectClip + onSeek), estado vazio honesto + CTA pela ponte
 *        t54/C5, workspace roteando com as props reais.
 *   G — FRONTEIRA: diff entre REFS FIXAS da entrega (097846a..origin/
 *        ag3/t59-copiloto-v3-p2) só nos arquivos decretados + PRESENÇA das
 *        peças-chave na árvore corrente; package.json intocado;
 *        MUTATING_TOOLS.size === 14 (verify-plan-mode preservado); tmp da
 *        prova no .gitignore.
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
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
  const line = '='.repeat(68);
  console.log(`\n${line}\n${title}\n${line}`);
}

const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t59verify-'));
/** O tsc preserva a árvore relativa ao rootDir comum (visualTools importa
 *  ../editor/types → sai tmp/agent/visualTools.js) — acha o .js gerado. */
function findCompiled(dir, name) {
  const hit = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of hit) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = findCompiled(p, name); if (r) return r; }
    else if (e.name === name) return p;
  }
  return null;
}
try {
  /* ---------------- A: compila as libs (molde t53/t57) ---------------- */
  hr('A — COMPILA: tsc local → tmp commonjs (visualTools + registry + planMode)');
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const tscArgs = (out) => [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', out,
  ];
  execFileSync(
    tscLocal,
    [...tscArgs(path.join(tmp, 'vt')), path.join('src', 'lib', 'agent', 'visualTools.ts')],
    { cwd: repoRoot, stdio: 'pipe' },
  );
  const VT = require(findCompiled(path.join(tmp, 'vt'), 'visualTools.js'));
  assert(!!VT.findKeywordOccurrences && !!VT.applyCaptionPreset && !!VT.normalizeWordToken, 'A: visualTools require() vivo — findKeywordOccurrences + applyCaptionPreset + normalizeWordToken exportam');

  execFileSync(
    tscLocal,
    [...tscArgs(path.join(tmp, 'rg')), path.join('src', 'lib', 'agent', 'toolsRegistry.ts')],
    { cwd: repoRoot, stdio: 'pipe' },
  );
  const RG = require(findCompiled(path.join(tmp, 'rg'), 'toolsRegistry.js'));
  assert(Array.isArray(RG.GALAXYCUT_AI_TOOLS), 'A: toolsRegistry require() vivo — GALAXYCUT_AI_TOOLS exporta');

  execFileSync(
    tscLocal,
    [...tscArgs(path.join(tmp, 'pm')), path.join('src', 'lib', 'agent', 'planMode.ts')],
    { cwd: repoRoot, stdio: 'pipe' },
  );
  const PM = require(findCompiled(path.join(tmp, 'pm'), 'planMode.js'));
  assert(PM.MUTATING_TOOLS instanceof Set, 'A: planMode require() vivo — MUTATING_TOOLS exporta');

  /* ---------------- B: lib pura findKeywordOccurrences ---------------- */
  hr('B — LIB PURA: keyword → ocorrências com tempo ABSOLUTO da palavra');
  assert(VT.normalizeWordToken('Cidade!') === 'cidade', 'B: normalização — caixa + pontuação da borda');
  assert(VT.normalizeWordToken('Ínsano,') === 'insano', 'B: normalização — acento NFD removido');
  assert(VT.normalizeWordToken('') === '', 'B: normalização — vazio fica vazio');

  // B1: words absolutos do word-sync (data.words do turno)
  const wordsAbs = [
    { w: 'a', start: 0.0, end: 0.2 },
    { w: 'cidade', start: 1.5, end: 2.1 },
    { w: 'é', start: 2.2, end: 2.4 },
    { w: 'grande', start: 2.5, end: 2.9 },
    { w: 'CIDADE!', start: 6.0, end: 6.5 },
  ];
  const h1 = VT.findKeywordOccurrences([], { keyword: 'cidade', words: wordsAbs });
  assert(h1.length === 2, `B: words do turno — 2 ocorrências de "cidade" (achou ${h1.length})`);
  assert(h1[0].start === 1.5 && h1[0].end === 2.1, 'B: 1ª ocorrência nos tempos ABSOLUTOS exatos (1.5→2.1)');
  assert(h1[1].start === 6.0, 'B: "CIDADE!" casa "cidade" pós-normalização (caixa+pontuação)');
  assert(h1[0].start <= h1[1].start, 'B: ocorrências ordenadas por tempo');

  // B2: segments com words embutidos (data.segments do word-sync)
  const segs = [
    {
      text: 'a cidade é grande',
      start: 10.0, end: 12.9,
      words: [
        { w: 'a', s: 0.0, e: 0.2 },
        { w: 'cidade', s: 1.5, e: 2.1 },
        { w: 'é', s: 2.2, e: 2.4 },
        { w: 'grande', s: 2.5, e: 2.9 },
      ],
    },
  ];
  const h2 = VT.findKeywordOccurrences([], { keyword: 'cidade', segments: segs });
  assert(h2.length === 1 && h2[0].start === 11.5 && h2[0].end === 12.1, 'B: segments embutidos — tempo absoluto = seg.start + w.s (11.5→12.1)');

  // B3: clipes de legenda com text.words (relativos ao clipe → startSec + s)
  const capClips = [
    {
      id: 'cap_a', name: 'a cidade', trackIndex: 2, startSec: 20.0, durationSec: 2.0,
      isCaption: true,
      text: { content: 'a cidade', words: [{ w: 'a', s: 0, e: 0.2 }, { w: 'cidade', s: 1.5, e: 2.0 }] },
    },
    {
      id: 'stk_ret', name: 'retention 🤯', trackIndex: 2, startSec: 21.0, durationSec: 0.8,
      isCaption: true, sticker: true,
      text: { content: '🤯', words: [{ w: 'cidade', s: 0, e: 0.5 }] },
    },
    {
      id: 'v1', name: 'take', trackIndex: 0, startSec: 0, durationSec: 30,
      text: { content: 'cidade', words: [{ w: 'cidade', s: 5, e: 6 }] },
    },
    {
      id: 'cap_plain', name: 'sem words', trackIndex: 2, startSec: 22.0, durationSec: 1.0,
      isCaption: true,
      text: { content: 'cidade grande' },
    },
  ];
  const h3 = VT.findKeywordOccurrences(capClips, { keyword: 'cidade' });
  assert(h3.length === 1, `B: clipes — só o clipe de legenda com words conta (achou ${h3.length})`);
  assert(h3[0].start === 21.5 && h3[0].end === 22.0, 'B: clipes — tempo absoluto = clip.startSec + w.s (21.5→22.0)');
  assert(h3[0].clipId === 'cap_a', 'B: ocorrência carrega o clipId (o painel e a tool sabem de onde veio)');
  assert(!h3.some((h) => h.clipId === 'stk_ret'), 'B: sticker de retention NÃO é legenda (a mesma régua do applyCaptionPreset)');
  assert(!h3.some((h) => h.clipId === 'v1'), 'B: clipe de VÍDEO com text não conta (só T1/trackIndex 2)');
  assert(!h3.some((h) => h.clipId === 'cap_plain'), 'B: legenda SEM words não vira palpite de tempo');

  // B4: honestidade — keyword vazia / ausente / sem fonte nenhuma
  assert(VT.findKeywordOccurrences(capClips, { keyword: '' }).length === 0, 'B: keyword vazia → []');
  assert(VT.findKeywordOccurrences(capClips, {}).length === 0, 'B: keyword ausente → []');
  assert(VT.findKeywordOccurrences([], { keyword: 'cidade' }).length === 0, 'B: sem clipes e sem words → [] (honesto, não inventa)');
  assert(VT.findKeywordOccurrences([], { keyword: 'dinheiro', words: [{ w: 'grana', start: 1, end: 2 }] }).length === 0, 'B: casamento EXATO por token — "grana" não é "dinheiro"');

  // B5: end fallback + determinismo
  const h5a = VT.findKeywordOccurrences([], { keyword: 'x', words: [{ w: 'x', start: 3.0 }] });
  assert(h5a.length === 1 && h5a[0].end === 3.4, 'B: end ausente → fallback start+0.4 (a mesma régua do retention)');
  const d1 = VT.findKeywordOccurrences(capClips, { keyword: 'cidade' });
  const d2 = VT.findKeywordOccurrences(capClips, { keyword: 'cidade' });
  assert(JSON.stringify(d1) === JSON.stringify(d2), 'B: determinística — 2 chamadas, mesmo resultado');
  const vtSrc = read(path.join('src', 'lib', 'agent', 'visualTools.ts'));
  const fkSrc = vtSrc.slice(vtSrc.indexOf('export function findKeywordOccurrences'));
  assert(!/Math\.random|Date\.now|setTimeout|localStorage/.test(fkSrc), 'B: lib pura — zero Math.random/Date.now/setTimeout/localStorage na função');

  /* ---------------- C: substrato C1 — words persistem na timeline ------- */
  hr('C — SUBSTRATO: applyCaptionPreset GRAVA text.words (word-sync deixa de ser efêmero)');
  const PRESET = 'hormozi'; // preset real do catálogo (caixinha de palavra)
  const segsWS = [
    {
      text: 'insano mesmo',
      start: 1.0, end: 2.4,
      words: [
        { w: 'insano', s: 0.1, e: 0.9 },
        { w: 'mesmo', s: 1.0, e: 1.4 },
      ],
    },
    { text: 'sem words aqui', start: 3.0, end: 4.5 },
    {
      text: 'com lixo',
      start: 5.0, end: 6.0,
      words: [
        { w: 'com', s: 0.0, e: 0.3 },
        { w: '', s: 0.5, e: 0.6 },            // palavra vazia → filtrada
        { w: 'lixo', s: Number.NaN, e: 0.9 }, // tempo NaN → filtrada
      ],
    },
  ];
  const vc = VT.applyCaptionPreset([], { preset_id: PRESET, segments: segsWS });
  assert(vc.ok === true && Array.isArray(vc.clips), 'C: preset com segments+words → veredito ok com clipes');
  const capComWords = vc.clips.find((c) => c.name === 'insano mesmo');
  assert(!!capComWords, 'C: clipe do segmento com words criado');
  assert(Array.isArray(capComWords.text.words) && capComWords.text.words.length === 2, 'C: text.words GRAVADO no clipe (2 palavras válidas)');
  assert(capComWords.text.words[0].w === 'insano' && Math.abs(capComWords.text.words[0].s - 0.1) < 1e-9, 'C: tempos RELATIVOS ao clipe (convenção KaraokeWord — render e painel leem igual)');
  const capSemWords = vc.clips.find((c) => c.name === 'sem words aqui');
  assert(!!capSemWords && capSemWords.text.words === undefined, 'C: segment SEM words → campo AUSENTE (nada muda para quem não pediu)');
  const capComLixo = vc.clips.find((c) => c.name === 'com lixo');
  assert(!!capComLixo && capComLixo.text.words.length === 1 && capComLixo.text.words[0].w === 'com', 'C: words inválidos (vazio/NaN) filtrados na entrada');

  // round-trip: legendas criadas pelo preset alimentam a tool de keyword
  const hC = VT.findKeywordOccurrences(vc.clips, { keyword: 'insano' });
  assert(hC.length === 1 && Math.abs(hC[0].start - 1.1) < 1e-9, 'C: ROUND-TRIP — b-roll por keyword lê as legendas recém-criadas (1.1s = seg.start + w.s)');

  // regressão do comportamento: 'none' segue removendo legendas
  const vNone = VT.applyCaptionPreset(vc.clips, { preset_id: 'none' });
  assert(vNone.ok === true && vNone.clips.filter((c) => c.trackIndex === 2 && c.text && !c.sticker).length === 0, "C: 'none' ainda remove as legendas (regressão morta)");

  /* ---------------- D: registry — fotografia que anda com a árvore -------- */
  hr('D — REGISTRY: 58 tools + visual_insert_broll estendida');
  // [t60/F7b] 52→56: as 4 tools da PASTA DO AGENTE entraram por ENTREGA PRÓPRIA.
  // [t56/F7b] +timeline_audit_visual (53ª, READ-ONLY — QA pré-export); a intenção
  // do D segue: visual_insert_broll continua ÚNICA (estendida, não duplicada).
  // [líder/rodada14] MERGE t60×t56: contagem unificada 57.
  // [t64/F7b] 57→58: timeline_capture_frame (OS OLHOS, read-only) — a intenção
  // do D segue viva: visual_insert_broll continua ÚNICA.
  assert(RG.GALAXYCUT_AI_TOOLS.length === 69, `D: registry com EXATAMENTE 69 tools ([v1.7.11/campo] 66→68: +timeline_capture_composite (o ESPELHO) +media_list (a biblioteca INTEIRA); [v1.7.7/campo] +3) (52 da fotografia t59 + timeline_audit_visual t56 + as 4 da Pasta t60 + timeline_capture_frame t64 + timeline_add_clip t65 + as 3 de faixa da t67 + audio_enhance_voice t71 [t71/F7b]); achou ${RG.GALAXYCUT_AI_TOOLS.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
  const broll = RG.GALAXYCUT_AI_TOOLS.filter((t) => t.name === 'visual_insert_broll');
  assert(broll.length === 1, 'D: visual_insert_broll existe UMA vez (estendida, não duplicada)');
  const B = broll[0];
  assert(JSON.stringify(B.parameters.required) === JSON.stringify(['search_query']), "D: required ['search_query'] — start_timestamp obrigatório só SEM keyword");
  assert(typeof B.parameters.properties.keyword === 'object', 'D: param keyword presente (o tempo vem da PALAVRA)');
  assert(typeof B.parameters.properties.max_insertions === 'object' && B.parameters.properties.max_insertions.default === 1, 'D: param max_insertions (default 1)');
  assert(typeof B.parameters.properties.words === 'object', 'D: param words (word-sync do turno, opcional)');
  assert(typeof B.parameters.properties.segments === 'object', 'D: param segments (com words embutidos, opcional)');
  assert(B.description.toLowerCase().includes('keyword'), 'D: description ensina o caminho keyword');
  assert(B.description.includes('PALAVRA'), 'D: description honesta — o tempo vem da PALAVRA transcrita');

  /* ---------------- E: executor — caminho keyword wired ------------------ */
  hr('E — EXECUTOR: insertBroll com keyword (tempo da palavra, N inserções, honest-fail)');
  const ex = read(path.join('src', 'lib', 'agent', 'toolExecutor.ts'));
  assert(ex.includes('findKeywordOccurrences,'), 'E: import da lib pura no executor');
  assert(/case 'visual_insert_broll':\s*\n\s*return insertBroll/.test(ex), 'E: case da tool inalterado no switch');
  assert(ex.includes("const keyword = String(params.keyword ?? '').trim();"), 'E: keyword lida dos params');
  assert(ex.includes('findKeywordOccurrences(ctx.getClips() as any[], params)'), 'E: ocorrências resolvidas CONTRA a timeline + params');
  assert(ex.includes('Math.max(1, Math.floor(Number(params.max_insertions) || 1))'), 'E: max_insertions com clamp honesto (mínimo 1)');
  assert(ex.includes('não casa NENHUMA palavra da transcrição'), 'E: honest-fail quando a keyword não casa');
  assert(ex.includes('rode subtitle_generate_word_sync'), 'E: honest-fail que ENSINA (gerar word-sync/legendas ou passar words)');
  assert(ex.includes('Sem keyword, o b-roll precisa do start_timestamp'), 'E: start_timestamp exigido honestamente só SEM keyword');
  assert(ex.includes('for (const start of starts)'), 'E: loop de N inserções (1 download → N clipes)');
  assert(ex.includes('{ ...params, start_timestamp: start }'), 'E: cada inserção no TEMPO da palavra via buildBrollClip');
  assert(ex.includes('insertions: made'), 'E: data devolve as inserções (ocorrências cobertas)');
  assert(ex.includes('const query = q || keyword;'), 'E: keyword sozinha também resolve a busca do stock');

  /* ---------------- F: UI — edição por transcrição ---------------------- */
  hr('F — UI: 8ª vista Transcrição + palavras clicáveis + ponte t54/C5');
  const rail = read(path.join('src', 'components', 'harness', 'WorkspaceRail.tsx'));
  const views = /export const WORKSPACE_VIEWS[\s\S]*?\];/.exec(rail)?.[0] ?? '';
  assert(views.includes("'transcript'"), "F: WORKSPACE_VIEWS contém 'transcript'");
  const viewsOrder = ['harness', 'media', 'timeline', 'remotion', 'style_dna', 'worklogs', 'terminal'];
  assert(new RegExp(viewsOrder.join("[\\s\\S]*?'") + "'").test(views), 'F: ordem das 7 primeiras INTACTA (atalho e muscle memory preservados)');
  assert(views.indexOf("'transcript'") > views.indexOf("'terminal'"), "F: 'transcript' entrou DEPOIS de 'terminal' (8ª posição, ⌘8)");
  assert(rail.includes("{ id: 'transcript', label: 'Transcrição', icon: Captions, shortcut: '8' }"), 'F: item da rail com label PT + ícone Captions + ⌘8');

  const tp = read(path.join('src', 'components', 'harness', 'TranscriptionPanel.tsx'));
  assert(tp.includes('onSelectClip(seg.clipId);') && tp.includes('onSeek(w.abs);'), 'F: clique na palavra = seleciona o clipe (t51) + seek no tempo da palavra');
  assert(tp.includes('selectedClipId === seg.clipId') || tp.includes('seg.clipId === selectedClipId'), 'F: segmento selecionado ACENDE (feedback visível)');
  assert(tp.includes('Editar na Timeline'), 'F: botão Editar na Timeline (o painel de propriedades t51 edita o trecho)');
  assert(tp.includes('Transcrever com o agente'), 'F: CTA Transcrever com o agente no estado vazio');
  assert(tp.includes('onRequestAgent(') && tp.includes('subtitle_generate_word_sync'), 'F: CTA despacha TURNO pela ponte t54/C5 pedindo o word-sync real');
  assert(tp.includes('sem tempos por palavra'), 'F: legendas SEM words → granularidade de segmento com NOTA HONESTA (nada de tempo proporcional fingido)');
  assert(!/Math\.random|Date\.now/.test(tp), 'F: painel determinístico (zero aleatoriedade)');

  const awh = read(path.join('src', 'components', 'harness', 'AgentHarnessWorkspace.tsx'));
  assert(awh.includes("activeView === 'transcript'"), 'F: workspace roteia a vista transcript');
  assert(awh.includes('<TranscriptionPanel'), 'F: painel montado no workspace');
  assert(awh.includes('clips={timelineClips}') && awh.includes('selectedClipId={timelineSelectedId}') && awh.includes('onSelectClip={setTimelineSelectedId}') && awh.includes('onSeek={seekTo}') && awh.includes('onRequestAgent={requestAgentTurn}'), 'F: props REAIS do workspace (clipes + seleção t51 + seek + ponte do agente)');
  assert(awh.includes("onOpenInTimeline={() => setActiveView('timeline')}"), 'F: onOpenInTimeline leva à aba Timeline com o clipe selecionado');
  assert(awh.includes('WORKSPACE_VIEWS[n - 1]'), 'F: keydown lê a tabela — ⌘8 nasce de graça (nada hardcoded)');

  /* ---------------- G: fronteira (refs fixas — régua F7b) --------------- */
  hr('G — FRONTEIRA: refs fixas da entrega 097846a..origin/ag3/t59-copiloto-v3-p2, arquivos decretados');
  const gitOut = (args) =>
    execFileSync('git', args, { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  // RE-ANCORAGEM pós-merge (líder, rodada 13b): a fronteira prova-se entre REFS FIXAS da
  // entrega — 097846a (base declarada, trunk do veredito t57) .. origin/ag3/t59-copiloto-v3-p2
  // (a entrega, imutável no remoto). Assim o verify vale na branch original, no trunk merged
  // (que contém o t61, o qual legitimamente toca main.js/subtitles/exporter/etc.) e em
  // qualquer descendente futuro — o mesmo molde que o líder decretou no verify-t57 na
  // rodada 13. A PRESENÇA das peças-chave na árvore CORRENTE garante-se lendo os arquivos
  // daqui (painel novo + caminho keyword vivo no executor/registry/lib).
  const ENTREGA_REF = 'origin/ag3/t59-copiloto-v3-p2';
  const diffFiles = gitOut(['diff', '--name-only', '097846a96a9ee4bb6dcf34eac87628433e740dbf..' + ENTREGA_REF]).split('\n').filter(Boolean);
  const ALLOWED = new Set([
    'src/lib/agent/visualTools.ts',
    'src/lib/agent/toolsRegistry.ts',
    'src/lib/agent/toolExecutor.ts',
    'src/components/harness/TranscriptionPanel.tsx',
    'src/components/harness/WorkspaceRail.tsx',
    'src/components/harness/AgentHarnessWorkspace.tsx',
    'scripts/verify-t59-broll-transcript.mjs',
    // re-ancoragem F7b DECRETADA desta entrega: a needle C3 do verify-t39
    // acompanhava a forma textual antiga do buildBrollClip (chamada única);
    // o loop de N inserções do t59 mudou a forma, a INTENÇÃO segue — causa
    // documentada no próprio verify-t39 (régua F7b da casa, molde t55 24→26).
    'scripts/verify-t39-honest-fails.mjs',
    '.gitignore',
  ]);
  const fora = diffFiles.filter((f) => !ALLOWED.has(f));
  assert(fora.length === 0, `G: diff 097846a..${ENTREGA_REF} só nos 9 arquivos decretados (8 da entrega + verify-t39 re-ancorado F7b; fora da linha: ${fora.join(', ') || 'nenhum'})`);
  const diffFull = gitOut(['diff', '097846a96a9ee4bb6dcf34eac87628433e740dbf..' + ENTREGA_REF, '--', 'package.json', 'package-lock.json', 'bun.lock']);
  assert(diffFull === '', 'G: package.json/lock INTOCADOS — zero dependência nova');
  // [rodada 13b] PRESENÇA na árvore CORRENTE (o trunk merged contém a entrega viva):
  const painelAtual = path.join(repoRoot, 'src', 'components', 'harness', 'TranscriptionPanel.tsx');
  assert(fs.existsSync(painelAtual), 'G: TranscriptionPanel.tsx PRESENTE na árvore corrente (a entrega vive no trunk)');
  const exAtual = read('src/lib/agent/toolExecutor.ts');
  assert(exAtual.includes('findKeywordOccurrences'), 'G: caminho keyword VIVO no toolExecutor corrente');
  assert(exAtual.includes('buildBrollClip(workingClips, media as any, { ...params, start_timestamp: start })'), 'G: loop de N inserções VIVO no executor corrente');
  const visAtual = read('src/lib/agent/visualTools.ts');
  assert(visAtual.includes('export function findKeywordOccurrences'), 'G: lib pura findKeywordOccurrences VIVA na árvore corrente');
  const regAtual = read('src/lib/agent/toolsRegistry.ts');
  assert(regAtual.includes('keyword') && regAtual.includes('max_insertions'), 'G: params keyword/max_insertions VIVOS no registry corrente');
  // [t60/F7b] 14→16: as 2 mutantes da PASTA DO AGENTE (pasta_import_media,
  // pasta_export_file) entraram no set — gate t24 exigido pelos decretos d3/d8.
  // A gêmea visual_insert_broll segue FORA do set (a agulha abaixo NÃO mexeu).
  // [merge do líder t65+t66] RE-ANCORAGEM F7b 17→18: remove_fillers (t66/d3) + timeline_add_clip (t65/d1).
  assert(PM.MUTATING_TOOLS.size === 22, `G: MUTATING_TOOLS com 22 ([v1.7.7/campo] +timeline_remove_clip) (14 + pasta da t60 + remove_fillers t66/d3 + timeline_add_clip t65/d1 + as 3 de faixa da t67/d3-d4); achou ${PM.MUTATING_TOOLS.size}`);
  assert(!PM.MUTATING_TOOLS.has('visual_insert_broll'), 'G: visual_insert_broll segue FORA do set (a gêmea exata de sempre — aditiva, não cirúrgica)');
  const gi = read('.gitignore');
  assert(gi.includes('.t59verify-'), 'G: tmp da prova no .gitignore (lição t48)');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* best effort */ }
}

console.log(`\n${'='.repeat(68)}`);
if (failures.length === 0) {
  console.log(`T59 OK — ${checks} verificações, 0 falhas.`);
  process.exit(0);
} else {
  console.log(`T59 FALHOU — ${failures.length} de ${checks} verificações falharam:`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
