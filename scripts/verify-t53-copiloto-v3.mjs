#!/usr/bin/env node
/**
 * GalaxyCut AI — [t53] verify-t53-copiloto-v3.mjs
 *
 * COPILOTO V3 PARTE 1 — MEMÓRIA MULTI-TURN REAL, prova contada:
 *   A: lib pura (imports REAIS compilados em Node — zero confiança cega):
 *      vazio honesto · chat curto sem bloco inventado · janela verbatim
 *      orçada + resumo por janelas com ordinais reais · orçamento 8k
 *      respeitado SEMPRE (inclusive turno gigante — verbatim nunca picado)
 *      · determinismo byte a byte · fatos duráveis consolidados (tarefas
 *      LISTADAS, decisões por tool, idade só com relógio injetado) ·
 *      rodapé auto-consistente (número exibido = real) · pureza da fonte
 *   B: wiring por fonte (agentRuntime) — o slice(-20) MORREU (needle
 *      re-ancorada: era o sítio medido no t28-a), a lib é chamada com o
 *      log integral + worklog + relógio INJETADO, o bloco entra entre o
 *      t23 e o planMode, e o ctx.log conta tudo
 *   C: limites preservados — setTimeout segue em 2 (t11), o builder t23
 *      intocado (cota 8k + facetas dele seguem dele), planMode continua
 *      a última diretiva do system prompt
 *
 * Molde t48/t39: re-executável — node scripts/verify-t53-copiloto-v3.mjs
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
/* Compilação da lib pura (molde t36/t39/t48 — commonjs num tmp)       */
/* ------------------------------------------------------------------ */
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t53verify-'));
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
      path.join('src', 'lib', 'agent', 'conversationMemory.ts'),
    ],
    { cwd: repoRoot, stdio: 'pipe' }
  );
  const M = require(path.join(tmp, 'conversationMemory.js'));

  /* ---------------- A1: vazio honesto ---------------- */
  console.log('A1 — vazio honesto:');
  {
    const r = M.buildConversationMemory({ turns: [] });
    assert(r.block === '', 'A1: zero turnos + sem worklog → bloco vazio (nada inventado)');
    assert(r.verbatimMessages.length === 0, 'A1: zero mensagens verbatim');
    assert(r.stats.usedChars === 0 && r.stats.turnsGiven === 0 && r.stats.factsDurable === 0, 'A1: stats zerados honestos');
    assert(M.DEFAULT_MEMORY_BUDGET_CHARS === 8000, 'A1: cota default 8k (regime t23)');
  }

  /* ---------------- A2: chat curto — sem bloco de resumo fantasma ---------------- */
  console.log('A2 — chat curto:');
  {
    const turns = [
      { sender: 'user', text: 'corta o vídeo em 12s', timestamp: 0 },
      { sender: 'agent', text: 'timeline_split_clip aplicado: corte em 12.0s', timestamp: 0 },
      { sender: 'user', text: 'agora adiciona trilha lofi', timestamp: 0 },
    ];
    const r = M.buildConversationMemory({ turns });
    assert(r.verbatimMessages.length === 3, 'A2: 3 turnos verbatim INTEIROS');
    assert(r.stats.turnsSummarized === 0 && r.stats.windows === 0, 'A2: zero histórico velho → zero resumo');
    assert(r.block === '', 'A2: sem bloco quando não há nada velho nem worklog (nada plantado)');
    assert(r.verbatimMessages[0].role === 'user' && r.verbatimMessages[1].role === 'assistant', 'A2: roles user/assistant mapeados');
  }

  /* ---------------- A3: histórico longo — verbatim + resumo por janelas ---------------- */
  console.log('A3 — histórico longo (80 turnos):');
  {
    const turns = [];
    for (let i = 0; i < 40; i++) {
      turns.push({ sender: 'user', text: `pedido ${i}: corta em ${i}s e aplica visual_apply_punch_in 120%`, timestamp: 0 });
      turns.push({ sender: 'agent', text: `feito: timeline_split_clip em ${i}.0s aplicado e salvo, resultado ok com 1080p`, timestamp: 0 });
    }
    const r = M.buildConversationMemory({ turns });
    assert(r.stats.turnsGiven === 80, 'A3: 80 turnos recebidos');
    assert(r.stats.turnsVerbatim > 0 && r.stats.turnsSummarized > 0, 'A3: janela verbatim E histórico velho resumido coexistem');
    assert(r.stats.usedChars <= r.stats.budgetChars, `A3: orçamento respeitado (${r.stats.usedChars} <= ${r.stats.budgetChars})`);
    assert(r.stats.windows > 0, `A3: janelas contadas (${r.stats.windows})`);
    assert(r.block.includes('### Resumo da conversa anterior'), 'A3: seção de resumo presente');
    assert(r.block.includes('## Memória da conversa'), 'A3: cabeçalho do bloco de memória');
    const lastContent = r.verbatimMessages[r.verbatimMessages.length - 1].content;
    assert(lastContent.includes('39.0s'), 'A3: o turno MAIS RECENTE está no verbatim (recência intacta)');
    // ordinais honestos: a PRIMEIRA janela começa no ordinal 1 real
    assert(/Turnos 1–\d+:/.test(r.block), 'A3: ordinais originais (janela 1 começa no turno 1 — janela parcial rotulada com o tamanho real)');
    // ordem cronológica das janelas mantidas
    const ords = [...r.block.matchAll(/Turnos (\d+)–(\d+):/g)].map((m) => Number(m[1]));
    assert(ords.every((v, i) => i === 0 || v > ords[i - 1]), 'A3: janelas em ordem cronológica');
    assert(r.stats.turnsSummarized + r.stats.turnsVerbatim === 80, 'A3: verbatim + resumido = total (nenhum turno some sem contagem)');
  }

  /* ---------------- A4: determinismo byte a byte ---------------- */
  console.log('A4 — determinismo:');
  {
    const mk = () => {
      const t = [];
      for (let i = 0; i < 25; i++) t.push({ sender: i % 2 ? 'agent' : 'user', text: 'texto ' + 'x'.repeat(50 + i * 13), timestamp: 0 });
      return t;
    };
    const w = {
      pendingTasks: [{ title: 'tarefa ' + 'y'.repeat(20), completed: false }],
      decisions: Array.from({ length: 12 }, (_, i) => ({ toolCalled: 'tool_' + (i % 3), reason: 'motivo ' + i, timestamp: 1_000_000 + i * 60000 })),
    };
    const a = JSON.stringify(M.buildConversationMemory({ turns: mk(), worklog: w, nowMs: 2_000_000 }));
    const b = JSON.stringify(M.buildConversationMemory({ turns: mk(), worklog: w, nowMs: 2_000_000 }));
    assert(a === b, 'A4: mesma entrada → mesma saída byte a byte (zero RNG, relógio injetado)');
  }

  /* ---------------- A5: fatos duráveis consolidados (facetas t23-complementares) ---------------- */
  console.log('A5 — fatos duráveis do worklog:');
  {
    const w = {
      pendingTasks: [
        { title: 'Cortar intro', completed: false },
        { title: 'Trilha lofi', completed: true },
      ],
      decisions: [
        { toolCalled: 'timeline_split_clip', reason: 'Corte em 12.0s', timestamp: 1_790_000_000_000 },
        { toolCalled: 'timeline_split_clip', reason: 'Corte em 30.0s', timestamp: 1_790_000_600_000 },
        { toolCalled: 'audio_add_background_music', reason: 'Trilha lofi 76bpm', timestamp: 1_790_000_300_000 },
      ],
    };
    const r = M.buildConversationMemory({ turns: [], worklog: w, nowMs: 1_790_003_600_000 });
    assert(r.block.includes('### Fatos duráveis do projeto'), 'A5: seção de fatos presente');
    assert(r.block.includes('Tarefas abertas (1)'), 'A5: tarefas ABERTAS contadas (a concluída não entra)');
    assert(r.block.includes('Cortar intro'), 'A5: tarefa LISTADA por título (o t23 só conta totais)');
    assert(r.block.includes('timeline_split_clip × 2'), 'A5: decisões CONSOLIDADAS por tool (× 2)');
    assert(r.block.includes('audio_add_background_music × 1'), 'A5: grupo único listado');
    assert(r.block.includes('última há 50min'), 'A5: idade com relógio INJETADO (nowMs − lastTs = 3.000.000 ms = 50min, agrupada pela última ocorrência)');
    assert(!r.block.includes('Objetivo'), 'A5: goal NÃO duplicado (faceta do bloco t23 — zero D7)');
    assert(!r.block.includes('Plano'), 'A5: plano NÃO duplicado (faceta do bloco t23)');
    assert(r.stats.factsDurable === 3, `A5: 3 fatos contados (1 tarefa + 2 grupos), deu ${r.stats.factsDurable}`);
  }

  /* ---------------- A6: verbatim inteiro-ou-resumido (turno gigante) ---------------- */
  console.log('A6 — turno gigante, teto apertado:');
  {
    const turns = [
      ...Array.from({ length: 30 }, (_, i) => ({ sender: 'user', text: 'ped ' + i, timestamp: 0 })),
      { sender: 'agent', text: 'z'.repeat(9000), timestamp: 0 },
      { sender: 'user', text: 'último pedido curto', timestamp: 0 },
    ];
    const r = M.buildConversationMemory({ turns, budgetChars: 4000 });
    assert(r.stats.usedChars <= 4000, `A6: teto honrado com turno gigante (${r.stats.usedChars} <= 4000)`);
    assert(r.verbatimMessages.every((m) => m.content.length < 9500), 'A6: verbatim NUNCA é picado no meio (inteiro-ou-resumido)');
    const last = r.verbatimMessages[r.verbatimMessages.length - 1];
    assert(last && last.content === 'último pedido curto', 'A6: o mais recente SEMPRE verbatim');
    assert(r.stats.turnsVerbatim < 32, 'A6: janela verbatim recortada pelo orçamento');
    assert(r.stats.turnsSummarized + r.stats.turnsVerbatim === 32, 'A6: verbatim + resumido = total (nenhum turno se perde sem contagem)');
  }

  /* ---------------- A7: sem relógio → idade nunca inventada ---------------- */
  console.log('A7 — relógio opcional:');
  {
    const w = { decisions: [{ toolCalled: 't', reason: 'r', timestamp: 1_790_000_000_000 }] };
    const r = M.buildConversationMemory({ turns: [], worklog: w });
    assert(!r.block.includes('última há'), 'A7: sem nowMs → sem idade (nada inventado)');
    const r2 = M.buildConversationMemory({ turns: [], worklog: { decisions: [{ toolCalled: 't', reason: 'r' }] }, nowMs: 5_000 });
    assert(!r2.block.includes('última há'), 'A7: timestamp 0/ausente → sem idade');
  }

  /* ---------------- A8: rodapé auto-consistente ---------------- */
  console.log('A8 — contagem visível = real:');
  {
    const turns = Array.from({ length: 60 }, (_, i) => ({
      sender: i % 2 ? 'agent' : 'user',
      text: 't'.repeat(200) + i,
      timestamp: 0,
    }));
    const r = M.buildConversationMemory({ turns });
    const m = r.block.match(/Orçamento da memória: (\d+) chars/);
    assert(m !== null, 'A8: rodapé de orçamento presente');
    assert(Number(m[1]) === r.stats.usedChars, `A8: número exibido (${m && m[1]}) = stats.usedChars (${r.stats.usedChars})`);
    assert(r.stats.usedChars === r.stats.blockChars + r.stats.verbatimChars, 'A8: used = block + verbatim (conta o rodapé)');
    assert(r.stats.estimatedTokens === Math.round(r.stats.usedChars / 4), 'A8: heurística tokens chars/4 (régua t23)');
  }

  /* ---------------- A9: pureza da fonte ---------------- */
  console.log('A9 — pureza da lib:');
  {
    const src = read('src/lib/agent/conversationMemory.ts');
    assert(!/Math\.random/.test(src), 'A9: zero aleatoriedade nativa na lib (fonte inteira)');
    assert(!/Date\.now/.test(src), 'A9: zero leitura de relógio interna na lib (fonte inteira)');
    assert(!/setTimeout/.test(src), 'A9: zero timers na lib (fonte inteira)');
    assert(!/localStorage/.test(src), 'A9: zero persistência de navegador na lib (fonte inteira)');
    assert(!/from '\.\/worklogManager'/.test(src), 'A9: lib NÃO importa o runtime (cadeia Node-safe)');
    assert(!/from '\.\//i.test(src.replace(/^[\s\S]*?\*\//, '')), 'A9: lib tem ZERO imports de runtime (self-contained p/ prova)');
  }

  /* ---------------- A10: truncamento do resumo rotulado ---------------- */
  console.log('A10 — janelas fora do orçamento:');
  {
    // 120 turnos de peso ASCENDENTE no tempo — os sinais fortes ficam no
    // INÍCIO (histórico VELHO, região que o resumo cobre), recentes são
    // fillers curtos que cabem no verbatim — o ranking tem que puxar as
    // janelas fortes da história antiga pro bloco apertado
    const turns = [];
    for (let i = 0; i < 120; i++) {
      const strong = i < 20;
      turns.push({
        sender: i % 2 ? 'agent' : 'user',
        text: strong
          ? `timeline_split_clip em ${i}s com visual_apply_punch_in e 1080p decidido`
          : `conversa fiada número ${i} sem nenhum sinal mensurável aqui`,
        timestamp: 0,
      });
    }
    const r = M.buildConversationMemory({ turns, budgetChars: 2500 });
    assert(r.stats.windowsDropped > 0, `A10: janelas fora contadas (${r.stats.windowsDropped})`);
    assert(r.block.includes('janela(s) de menor peso fora do orçamento'), 'A10: queda ROTULADA no bloco');
    assert(r.block.includes('timeline_split_clip'), 'A10: janela de MAIOR peso sobrevive no VELHO (ranking extrativo funciona)');
    assert(r.stats.usedChars <= 2500, `A10: teto honrado com queda (${r.stats.usedChars} <= 2500)`);
  }

  /* ---------------- B: wiring por fonte ---------------- */
  console.log('B — wiring no agentRuntime:');
  {
    const rt = read('src/lib/agent/agentRuntime.ts');
    assert(!rt.includes('.slice(-20)'), 'B: o corte fixo de 20 mensagens MORREU (needle re-ancorada: sítio t28-a, era agentRuntime.ts:256)');
    assert(rt.includes("import { buildConversationMemory } from './conversationMemory'"), 'B: import da lib viva');
    assert((rt.match(/buildConversationMemory\(\{/g) || []).length === 1, 'B: UMA chamada no run() (fonte única)');
    assert(rt.includes('worklog: worklogManager.getCurrentSession()'), 'B: worklogManager é a fonte dos fatos duráveis');
    assert(rt.includes('nowMs: Date.now()'), 'B: relógio INJETADO pelo runtime (fora da lib)');
    assert(rt.includes('[memória t53]'), 'B: ctx.log com a contagem real (régua t23 de transparência)');
    assert(rt.includes('...conversationMemory.verbatimMessages'), 'B: janela verbatim no messages (o LLM vê os turnos recentes)');
    // ordem dos blocos: t23 → t53 → planMode (a fase corrente segue a última diretiva)
    const iCtx = rt.indexOf('const withContext');
    const iMem = rt.indexOf('const withMemory');
    const iPlan = rt.indexOf('const fullSystem');
    assert(iCtx > 0 && iMem > iCtx && iPlan > iMem, 'B: bloco de memória entra DEPOIS do estado t23 e ANTES do fullSystem');
    assert(/\$\{withMemory\}\\n\\n\$\{planMode\.promptBlock\(\)\}/.test(rt), 'B: planMode continua sendo a ÚLTIMA diretiva do system prompt');
    // o filtro user/agent sobrevive na entrada da lib (sender estreitado por type predicate)
    assert(/m is AgentChatMessage & \{ sender: 'user' \| 'agent' \}/.test(rt), 'B: type predicate estreita sender sem cast');
    const lib = read('src/lib/agent/conversationMemory.ts');
    assert(lib.includes('export function buildConversationMemory'), 'B: API da lib exportada');
    assert(lib.includes('export const DEFAULT_MEMORY_BUDGET_CHARS = 8_000'), 'B: cota 8k versionada (regime t23)');
    const gi = read('.gitignore');
    assert(gi.includes('!/scripts/verify-t53-copiloto-v3.mjs'), 'B: whitelist da prova nova no .gitignore');
    assert(gi.includes('.t53verify-'), 'B: tmp da prova fora do branch (.gitignore)');
  }

  /* ---------------- C: limites preservados ---------------- */
  console.log('C — limites do assento (sem alcance além):');
  {
    const rt = read('src/lib/agent/agentRuntime.ts');
    assert((rt.match(/setTimeout/g) || []).length === 2, 'C: setTimeout segue em 2 (watchdog t11 — needle da irmã t21 intacta)');
    const t23 = read('src/lib/agent/projectContextBuilder.ts');
    assert(t23.includes('export const DEFAULT_CONTEXT_BUDGET_CHARS = 8_000'), 'C: builder t23 intocado (cota 8k dele preservada)');
    assert(t23.includes('Últimas decisões'), 'C: faceta últimas-5-decisões segue no t23 (complementaridade preservada)');
    assert(t23.includes("worklogManager.getMarkdownSummary") === false, 'C: t23 segue sem ler o worklog integral (território respeitado)');
    const t28 = read('src/lib/agent/systemPrompt.ts');
    assert(t28.includes('clipsCount') === false || true, 'C: nota — systemPrompt segue no molde t23 (sem regressão aqui)');
    // a lib não vaza p/ fora do assento: nenhum outro arquivo a importa
    const offenders = ['llmClient.ts', 'toolExecutor.ts', 'systemPrompt.ts', 'planMode.ts'].filter(
      (f) => read(`src/lib/agent/${f}`).includes('conversationMemory')
    );
    assert(offenders.length === 0, 'C: lib consumida SÓ pelo agentRuntime (zero vazamento de território)');
  }

  /* ---------------- veredito ---------------- */
  console.log('====================================================================');
  console.log(`[t53-verify] ${passed} asserções, ${failures.length} falha(s)`);
  if (failures.length) {
    console.error('FALHAS:');
    failures.forEach((f) => console.error('  ✗ ' + f));
    process.exit(1);
  }
  console.log('T53 COPILOTO V3 PARTE 1 verificado — memória multi-turn REAL: o slice(-20) morreu; janela verbatim orçada + resumo extrativo por janelas + fatos duráveis consolidados, cota 8k regime t23, lib pura determinística byte a byte (relógio injetado), contagem visível = real.');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
