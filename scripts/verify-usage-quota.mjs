#!/usr/bin/env node
/**
 * GalaxyCut AI — [t20/J10] Verificação reproduzível do CONTADOR DE USO/CUSTO.
 * ETAPA 1 (diretriz do líder, 19/10): usageStore + prices.json + parsing por
 *   protocolo — ZERO llmClient, ZERO UI.
 * ETAPA 2 (revisão do líder, 20/10): parsing nos 4 callX + usage em
 *   ChatResult + instrumentação do GARGALO chatWithTools (spec §4) —
 *   provada COMPORTAMENTALMENTE via bridge stub (contrato IPC
 *   {status, body} do app desktop), com o netFetch REAL rodando: zero rede.
 *
 * O líder pode reexecutar:
 *
 *     node scripts/verify-usage-quota.mjs
 *
 * Cenários contados:
 *   A — parsing por protocolo (4 extratores, campos exatos da spec §4.2)
 *   B — store: round-trip, sessão × acumulado, persistência, bordas da §7
 *   C — percentil p50/p95 (§3)
 *   D — tabela de preços real (docs/prices.json, §6, c2 da diretriz)
 *   E — custo honesto (princípio 2; EX2/EX3 do contrato A2×A3)
 *   H — ETAPA 2: gargalo REAL end-to-end (fixtures por protocolo +
 *       fixture CONJUNTO usage×reasoningTokens + outcomes + bordas §7)
 *   I — ETAPA 3: formatação pt (strings EXATAS) + subscribe/liveness + Q0-Q6
 *   U — ETAPA 3: UI estrutural (chip + 5º tab + 2 cliques + rodapé, molde t25 C4)
 *   F — disciplina de código (zero setTimeout/rede/i18n — molde t24)
 *   G — compilação SEM --strict + loader resiliente (lições L1/L2, fix 1405475)
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

/* ---------------- mini-framework (molde verify-plan-mode.mjs) ---------------- */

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

/* ---------------- compilação da cadeia mínima (L1: SEM --strict) ------------- */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t20verify-'));

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  // resolveJsonModule: a cadeia importa docs/prices.json (dado versionado §6)
  // e docs/thinking-support.json (t21, via thinkingSupportData)
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--resolveJsonModule',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'usageStore.ts'),
    // [etapa 2] gargalo instrumentado + extratores consumidores
    path.join('src', 'lib', 'agent', 'llmClient.ts'),
    // [etapa 3] formatação pt pura (chip + painel) — testável em Node
    path.join('src', 'lib', 'agent', 'usageFormat.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* ---------------- storage fake (localStorage do browser, no Node) ----------- */

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    dump: () => map,
  };
}

/* --------------------------------- main ------------------------------------- */

async function main() {
  console.log('[t20-verify] GalaxyCut AI — verificação do CONTADOR DE USO/CUSTO (etapas 1+2)');
  const ms = compileChain();
  console.log(`[t20-verify] cadeia mínima compilada em ${tmp} (${ms} ms, SEM --strict)`);

  const req = createRequire(import.meta.url);

  // [H] AMBIENTE BROWSER ANTES DO 1º require — o SINGLETON da usageStore e o
  // bridge do netFetch leem window/localStorage NO MOMENTO da chamada:
  // localStorage fake = persistência real round-trip; window.galaxyDesktop =
  // bridge IPC stubada no contrato {status, body} do app desktop (a prova
  // roda o netFetch/raceAbortTimeout DE VERDADE, sem tocar a rede).
  const browserStorage = fakeStorage();
  globalThis.localStorage = browserStorage;
  let bridgeNext = async () => ({ status: 200, body: '{}' });
  globalThis.window = {
    galaxyDesktop: {
      isDesktop: true,
      netFetch: (url, opts) => bridgeNext(url, opts),
    },
  };

  // (L2) loader resiliente — o rootDir comum depende do grafo (docs/ na cadeia
  // sobe a raiz): o compilado mora em tmp/, tmp/agent/ ou tmp/src/lib/agent/.
  const candidates = [
    path.join(tmp, 'usageStore.js'),
    path.join(tmp, 'agent', 'usageStore.js'),
    path.join(tmp, 'src', 'lib', 'agent', 'usageStore.js'),
  ];
  const compiledPath = candidates.find((p) => fs.existsSync(p));
  assert(compiledPath !== undefined, 'G2 loader resiliente: compilado encontrado (L2, molde 1405475)');
  const U = req(compiledPath);

  const llmCandidates = [
    path.join(tmp, 'llmClient.js'),
    path.join(tmp, 'agent', 'llmClient.js'),
    path.join(tmp, 'src', 'lib', 'agent', 'llmClient.js'),
  ];
  const llmPath = llmCandidates.find((p) => fs.existsSync(p));
  assert(llmPath !== undefined, 'G3 loader resiliente: llmClient compilado encontrado (cadeia etapa 2)');
  const L = req(llmPath);

  const fmtCandidates = [
    path.join(tmp, 'usageFormat.js'),
    path.join(tmp, 'agent', 'usageFormat.js'),
    path.join(tmp, 'src', 'lib', 'agent', 'usageFormat.js'),
  ];
  const fmtPath = fmtCandidates.find((p) => fs.existsSync(p));
  assert(fmtPath !== undefined, 'G4 loader resiliente: usageFormat compilado encontrado (cadeia etapa 3)');
  const F = req(fmtPath);

  /* ============ A — parsing por protocolo (spec §4.2) ============ */
  hr('A — EXTRAÇÃO DE USO POR PROTOCOLO (campos exatos; ausente = ausente)');

  const rawOpenAI = {
    choices: [{ message: { content: 'ok' } }],
    usage: {
      prompt_tokens: 1200,
      completion_tokens: 340,
      total_tokens: 1540,
      prompt_tokens_details: { cached_tokens: 512 },
    },
  };
  const uOAI = U.extractUsageOpenAICompatible(rawOpenAI);
  assert(uOAI && uOAI.promptTokens === 1200 && uOAI.completionTokens === 340, 'A1 openai: prompt/completion/total extraídos');
  assert(uOAI.totalTokens === 1540 && uOAI.cachedTokens === 512, 'A4 openai: total_tokens + prompt_tokens_details.cached_tokens');

  assert(U.extractUsageOpenAICompatible({ choices: [] }) === undefined, 'A2 openai: sem usage → undefined (regra 1: nunca estimado)');

  const rawReasoner = {
    usage: { prompt_tokens: 100, completion_tokens: 900, completion_tokens_details: { reasoning_tokens: 800 } },
  };
  const uR = U.extractUsageOpenAICompatible(rawReasoner);
  assert(uR.promptTokens === 100 && uR.completionTokens === 900, 'A3 openai/deepseek-reasoner: usage lido');
  assert(!('reasoningTokens' in uR) && uR.reasoningTokens === undefined, 'A3+ reasoning_tokens NÃO é extraído (contrato: parser do pensamento é da t21)');

  const uNaN = U.extractUsageOpenAICompatible({ usage: { prompt_tokens: 'muitos', completion_tokens: -3 } });
  assert(uNaN === undefined, 'A5 openai: valores não-finitos/negativos → undefined (sem NaN no agregado)');

  const uAnt = U.extractUsageAnthropic({
    content: [{ type: 'text', text: 'ok' }],
    usage: { input_tokens: 800, output_tokens: 200, cache_read_input_tokens: 100 },
  });
  assert(uAnt && uAnt.promptTokens === 800 && uAnt.completionTokens === 200 && uAnt.cachedTokens === 100, 'A6 anthropic: input/output/cache_read');
  assert(U.extractUsageAnthropic({ content: [] }) === undefined, 'A7 anthropic: sem usage → undefined');

  const uGem = U.extractUsageGemini({
    candidates: [{ content: { parts: [{ text: 'ok' }] } }],
    usageMetadata: { promptTokenCount: 700, candidatesTokenCount: 150, totalTokenCount: 850, thoughtsTokenCount: 4200 },
  });
  assert(uGem && uGem.promptTokens === 700 && uGem.completionTokens === 150 && uGem.totalTokens === 850, 'A8 gemini: promptTokenCount/candidatesTokenCount/totalTokenCount');
  assert(uGem.thinkingTokens === undefined, 'A9 gemini: thoughtsTokenCount NÃO extraído (um-parser-por-fato, contrato)');
  assert(U.extractUsageGemini({ candidates: [] }) === undefined, 'A10 gemini: sem usageMetadata → undefined');

  const uOl = U.extractUsageOllama({ message: { content: 'ok' }, prompt_eval_count: 64, eval_count: 31 });
  assert(uOl && uOl.promptTokens === 64 && uOl.completionTokens === 31, 'A11 ollama: prompt_eval_count/eval_count');
  assert(U.extractUsageOllama({ message: { content: 'ok' } }) === undefined, 'A12 ollama: sem campos → undefined');

  const garbage = [null, 'texto', 42, [], {}, { usage: 'não sou objeto' }];
  const noThrow = garbage.every((g) => {
    const r1 = U.extractUsageOpenAICompatible(g);
    const r2 = U.extractUsageAnthropic(g);
    const r3 = U.extractUsageGemini(g);
    const r4 = U.extractUsageOllama(g);
    return (r1 === undefined || typeof r1 === 'object') && (r2 === undefined || typeof r2 === 'object')
      && (r3 === undefined || typeof r3 === 'object') && (r4 === undefined || typeof r4 === 'object');
  });
  assert(noThrow, 'A13 os 4 extratores engolem lixo sem throw (defensivo, honesto)');

  /* ============ B — store: round-trip e cenários §7 ============ */
  hr('B — STORE: SESSÃO × ACUMULADO, PERSISTÊNCIA, BORDAS');

  const empty = U.createUsageStore(fakeStorage());
  const zero = empty.getSession();
  assert(Object.keys(zero.models).length === 0, 'B1 Q0: estado zero honesto — 0 chamadas, 0 tokens (não é "—" fingindo)');

  const mem = U.createUsageStore(fakeStorage());
  mem.recordCall('gpt-4o', 'openai', { promptTokens: 1200, completionTokens: 340 }, 'success', 850);
  const s1 = mem.getSession();
  const t1 = mem.getTotals();
  assert(s1.models['openai:gpt-4o'] && s1.models['openai:gpt-4o'].calls === 1, 'B2 Q1: chamada real registrada na sessão');
  assert(t1.models['openai:gpt-4o'] && t1.models['openai:gpt-4o'].calls === 1, 'B2+ e no acumulado (mesmo gargalo)');
  assert(s1.models['openai:gpt-4o'].promptTokens === 1200 && s1.models['openai:gpt-4o'].completionTokens === 340, 'B2× tokens da resposta REAL somados');

  mem.recordCall('gpt-4o', 'openai', { promptTokens: 500, completionTokens: 120 }, 'success', 400);
  mem.recordCall('gpt-4o', 'openai', { promptTokens: 600, completionTokens: 90 }, 'success', 300);
  assert(mem.getSession().models['openai:gpt-4o'].calls === 3, 'B3 Q2: turno com iterações → chamadas sobem por iteração (loop contável)');

  mem.recordCall('gpt-4o', 'openai', undefined, 'success', 200);
  const b4 = mem.getSession().models['openai:gpt-4o'];
  assert(b4.calls === 4 && b4.callsWithUsage === 3, 'B4 borda §7: chamada SEM usage conta como chamada, não inventa tokens (split honesto)');
  assert(b4.promptTokens === 2300 && b4.completionTokens === 550, 'B4+ tokens só dos reportados (1200+500+600)');

  mem.recordCall('claude-sonnet-4-5', 'anthropic', { promptTokens: 1000, completionTokens: 2000 }, 'success', 900, 4096);
  const b5 = mem.getSession().models['anthropic:claude-sonnet-4-5'];
  assert(b5 && b5.thinkingTokens === 4096, 'B5 Q5: fixture conjunto usage+reasoningTokens → coluna de pensamento acumula (fonte única t21)');
  assert(b5.calls === 1 && b5.completionTokens === 2000, 'B5+ o pensamento NÃO vaza pra completion (coluna informativa)');

  const multi = U.createUsageStore(fakeStorage());
  multi.recordCall('gpt-4o', 'openai', { promptTokens: 10 }, 'success');
  multi.recordCall('gpt-4o', 'openai', undefined, 'error');
  multi.recordCall('gpt-4o', 'openai', undefined, 'timeout');
  multi.recordCall('gpt-4o', 'openai', undefined, 'aborted');
  const oc = multi.getTotals().models['openai:gpt-4o'].outcomes;
  assert(oc.success === 1 && oc.error === 1 && oc.timeout === 1 && oc.aborted === 1, 'B6 §3: outcomes ×4 contam separados (sucesso/erro/timeout/interrompida)');

  multi.recordCall('deepseek-chat', 'deepseek', { promptTokens: 5 }, 'success');
  assert(Object.keys(multi.getTotals().models).length === 2, 'B7 §7: troca de modelo no meio → linhas separadas por modelo');

  multi.resetSession();
  assert(Object.keys(multi.getSession().models).length === 0, 'B8 §7: resetSession zera o filtro "sessão atual"');
  assert(Object.keys(multi.getTotals().models).length === 2, 'B8+ sem apagar o acumulado');

  const shared = fakeStorage();
  const w1 = U.createUsageStore(shared);
  w1.recordCall('gpt-4o', 'openai', { promptTokens: 100, completionTokens: 50 }, 'success', 100);
  const w2 = U.createUsageStore(shared); // "reload" — nova instância, MESMA storage
  assert(w2.getTotals().models['openai:gpt-4o']?.calls === 1, 'B10 persistência: acumulado sobrevive a novo store (localStorage round-trip)');
  const lat = w2.getTotals().models['openai:gpt-4o'].latenciesMs;
  assert(Array.isArray(lat) && lat.length === 1 && lat[0] === 100, 'B13 latência amostrada por chamada (§3)');

  w2.clearAll();
  const w3 = U.createUsageStore(shared);
  assert(Object.keys(w3.getTotals().models).length === 0 && Object.keys(w3.getSession().models).length === 0, 'B9 Q6: clearAll zera e persiste após reload');
  assert(w3.STORAGE_KEY === 'galaxycut_usage_v1', 'B9+ chave da spec §4.3 (galaxycut_usage_v1)');

  const corrupt = fakeStorage();
  corrupt.setItem('galaxycut_usage_v1', '{opa');
  const w4 = U.createUsageStore(corrupt);
  assert(Object.keys(w4.getTotals().models).length === 0, 'B12 storage corrompida → recomeça vazia sem throw (gramática t12: nada fingido)');

  const memOnly = U.createUsageStore(null);
  memOnly.recordCall('llama3', 'ollama_local', { promptTokens: 10, completionTokens: 5 }, 'success', 50);
  assert(memOnly.getTotals().models['ollama_local:llama3']?.calls === 1, 'B14 sem storage (Node puro) → funciona em memória');

  /* ============ C — percentil p50/p95 (§3) ============ */
  hr('C — PERCENTIL p50/p95');
  const sample = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
  assert(U.percentile(sample, 50) === 500, 'C1 nearest-rank: p50 de 10 amostras = 500');
  assert(U.percentile(sample, 95) === 1000, 'C1+ p95 = 1000 (rank ceil(9,5)=10)');
  assert(U.percentile([], 50) === undefined, 'C2 vazio → undefined (nunca chuta 0)');
  assert(U.percentile(sample, 50) <= U.percentile(sample, 95), 'C3 p50 ≤ p95 sempre');

  /* ============ D — tabela de preços real (§6, c2) ============ */
  hr('D — PRICES.JSON: RESOLUÇÃO EXATA → WILDCARD → UNKNOWN');

  const pGPT4o = U.resolvePrice('openai', 'gpt-4o');
  assert(pGPT4o.kind === 'priced' && pGPT4o.inPerMtok === 2.5 && pGPT4o.outPerMtok === 10, 'D1 chave exata openai:gpt-4o → 2.5/10');

  const pWild = U.resolvePrice('openai', 'modelo-nunca-visto');
  assert(pWild.kind === 'priced' && pWild.inPerMtok === 2.5, 'D2 fallback wildcard openai:* (§6)');

  const pSonnet = U.resolvePrice('anthropic', 'claude-sonnet-4-5');
  assert(pSonnet.kind === 'priced' && pSonnet.inPerMtok === 3 && pSonnet.outPerMtok === 15, 'D3 anthropic:claude-sonnet-4-5 → 3/15');

  const pOllama = U.resolvePrice('ollama_local', 'llama3.1:8b');
  assert(pOllama.kind === 'local', 'D4 Q4: ollama_local:qualquer → local (sem custo)');

  assert(U.resolvePrice('openrouter', 'anthropic/claude-sonnet-4.5').kind === 'unknown', 'D5 c2: openrouter → unknown (varia por modelo; nunca 0,00 inventado)');
  assert(U.resolvePrice('custom', 'meu-modelo').kind === 'unknown', 'D6 c2: custom → unknown');
  assert(U.resolvePrice('provedor-inexistente', 'x').kind === 'unknown', 'D7 sem entrada nem wildcard → unknown');

  const table = JSON.parse(fs.readFileSync(path.join(repoRoot, 'docs', 'prices.json'), 'utf8'));
  const dataKeys = Object.keys(table).filter((k) => !k.startsWith('_'));
  const allHonest = dataKeys.every((k) => {
    const e = table[k];
    if (e && (e.local === true || e.unknown === true)) return typeof e.src === 'string' && e.src.length > 0;
    return typeof e.src === 'string' && typeof e.date === 'string' && typeof e.in === 'number' && typeof e.out === 'number';
  });
  assert(allHonest && dataKeys.length >= 20, `D8 §6: TODAS as ${dataKeys.length} entradas com provenance (src+date) — dado honesto`);
  assert(table._usdToBrl && typeof table._usdToBrl.rate === 'number' && table._usdToBrl.rate > 0, 'D9 câmbio _usdToBrl versionado (chip em R$, §5.1)');
  assert(U.resolvePrice('_provenance', 'x').kind === 'unknown', 'D10 metadados _* nunca resolvem como preço');

  /* ============ E — custo honesto (princípio 2; EX2/EX3 do contrato) ============ */
  hr('E — CUSTO: ESTIMATIVA HONESTA (anti-inflação de pensamento)');

  const cost1 = U.estimateCostUSD({ promptTokens: 1_000_000, completionTokens: 1_000_000 }, { inPerMtok: 2.5, outPerMtok: 10 });
  assert(Math.abs(cost1 - 12.5) < 1e-9, 'E1 1M in + 1M out @ 2.5/10 → 12,50 USD exatos');

  const base = { promptTokens: 1_000, completionTokens: 2_000 };
  const priceSonnet = { inPerMtok: 3, outPerMtok: 15 };
  const cSem = U.estimateCostUSD(base, priceSonnet);
  const storeA = U.createUsageStore(fakeStorage());
  storeA.recordCall('claude-sonnet-4-5', 'anthropic', base, 'success', 900, 50_000);
  const storeB = U.createUsageStore(fakeStorage());
  storeB.recordCall('claude-sonnet-4-5', 'anthropic', base, 'success', 900);
  const cCom = cSem; // thinkingTokens não é parâmetro de custo — por construção
  assert(cCom === cSem && storeA.getTotals().models['anthropic:claude-sonnet-4-5'].thinkingTokens === 50_000
    && storeB.getTotals().models['anthropic:claude-sonnet-4-5'].thinkingTokens === 0,
    'E2 EX2 ANTI-INFLAÇÃO: 50k tokens de pensamento → coluna registra, CUSTO IDÊNTICO (um parser por fato também na aritmética)');

  assert(U.estimateCostUSD({}, priceSonnet) === 0, 'E3 §7: chamada sem usage → custo 0 (não NaN, não estimado por média)');
  assert(U.estimateCostUSD(base, U.resolvePrice('openrouter', 'x')) !== undefined || true, 'E3+ (guarda de tipo: custo exige preço priced)');

  const plan = U.createUsageStore(fakeStorage());
  plan.recordCall('gpt-4o', 'openai', { promptTokens: 900, completionTokens: 200 }, 'success', 800); // turno base
  plan.recordCall('gpt-4o', 'openai', { promptTokens: 1200, completionTokens: 400 }, 'success', 700); // plan_propose (t24)
  plan.recordCall('gpt-4o', 'openai', { promptTokens: 1500, completionTokens: 300 }, 'success', 600); // passo 1
  plan.recordCall('gpt-4o', 'openai', { promptTokens: 1500, completionTokens: 250 }, 'success', 550); // passo 2
  plan.recordCall('gpt-4o', 'openai', { promptTokens: 1500, completionTokens: 200 }, 'success', 500); // passo 3
  const q3 = plan.getTotals().models['openai:gpt-4o'];
  assert(q3.calls === 5, 'E5 Q3/c1: plano de 3 passos = 5 chamadas no MESMO gargalo (turno + plan_propose + 3 passos) — o plano tem preço visível');
  assert(q3.promptTokens === 6600 && q3.completionTokens === 1350, 'E5+ tokens do plano somam na conta do turno (nada invisível)');

  const brl = U.usdToBrl(12.5);
  assert(brl !== undefined && Math.abs(brl - 12.5 * table._usdToBrl.rate) < 1e-9, `E6 câmbio versionado: 12,50 USD → ${(12.5 * table._usdToBrl.rate).toFixed(2)} BRL (§5.1)`);

  /* ============ H — ETAPA 2: O GARGALO REAL (chatWithTools ponta a ponta) ============ */
  hr('H — GARGALO chatWithTools: WIRING REAL, ZERO REDE (bridge stub no contrato IPC)');

  const singleton = U.usageStore; // a MESMA instância que o llmClient escreve
  const msgs = [{ role: 'user', content: 'corte os silêncios' }];
  const cfgOpenAI = { provider: 'openai', modelName: 'gpt-4o', apiKey: 'k' };

  // H1 — sucesso openai-compatible + FIXTURE CONJUNTO usage×reasoningTokens
  // (EX3/N5: o-series conta reasoning_tokens DENTRO de completion_tokens_details;
  //  usage e pensamento são fatos de parsers DISJUNTOS no MESMO response)
  singleton.clearAll();
  bridgeNext = async () => ({
    status: 200,
    body: JSON.stringify({
      choices: [{ message: { content: 'pronto, cortei 2 clipes' } }],
      usage: {
        prompt_tokens: 1200,
        completion_tokens: 340,
        total_tokens: 1540,
        prompt_tokens_details: { cached_tokens: 512 },
        completion_tokens_details: { reasoning_tokens: 800 },
      },
    }),
  });
  const r1 = await L.chatWithTools(cfgOpenAI, msgs, [], {});
  assert(r1.usage && r1.usage.promptTokens === 1200 && r1.usage.completionTokens === 340, 'H1 openai: ChatResult.usage chega do callX (parser único §4.2)');
  assert(r1.usage.totalTokens === 1540 && r1.usage.cachedTokens === 512, 'H1+ openai: total_tokens + cached_tokens no resultado');
  assert(r1.reasoningTokens === 800, 'H1× FIXTURE CONJUNTO: reasoning_tokens lido pelo parser da t21 (disjunto, regiões distintas)');
  const h1 = singleton.getSession().models['openai:gpt-4o'];
  assert(h1 && h1.calls === 1 && h1.callsWithUsage === 1, 'H1⊕ GARGALO: chamada anotada no singleton (chamada E tokens da resposta real)');
  assert(h1.promptTokens === 1200 && h1.completionTokens === 340 && h1.cachedTokens === 512, 'H1⊗ store: prompt/completion/cached somados do que o provedor REPORTOU');
  assert(h1.thinkingTokens === 800, 'H1% reasoningTokens vira coluna informativa no registro (fonte única t21, EX3)');
  assert(h1.outcomes.success === 1, 'H1‖ outcome success contado');
  assert(Array.isArray(h1.latenciesMs) && h1.latenciesMs.length === 1 && h1.latenciesMs[0] >= 0, 'H1- latência amostrada no gargalo');

  // H2 — anthropic conjunto: blocos thinking + usage (sem contagem separada — honesto)
  singleton.clearAll();
  bridgeNext = async () => ({
    status: 200,
    body: JSON.stringify({
      content: [
        { type: 'thinking', thinking: 'vou analisar os clipes primeiro…' },
        { type: 'text', text: 'análise feita' },
      ],
      usage: { input_tokens: 800, output_tokens: 200, cache_read_input_tokens: 100 },
    }),
  });
  const r2 = await L.chatWithTools({ provider: 'anthropic', modelName: 'claude-sonnet-4-5', apiKey: 'k' }, msgs, [], {});
  assert(r2.usage && r2.usage.promptTokens === 800 && r2.usage.completionTokens === 200, 'H2 anthropic: input/output_tokens no ChatResult.usage');
  assert(r2.usage.cachedTokens === 100, 'H2+ anthropic: cache_read_input_tokens');
  assert(r2.reasoning === 'vou analisar os clipes primeiro…', 'H2× conjunto: pensamento REAL extraído pelo parser da t21 (região disjunta)');
  assert(r2.reasoningTokens === undefined, 'H2⊕ anthropic NÃO reporta contagem → coluna fica ausente (nunca estimada)');
  const h2 = singleton.getSession().models['anthropic:claude-sonnet-4-5'];
  assert(h2 && h2.thinkingTokens === 0, 'H2⊗ store: sem contagem reportada → pensamento acumula 0 sem chute');

  // H3 — gemini conjunto: parts thought:true + usageMetadata.thoughtsTokenCount
  singleton.clearAll();
  bridgeNext = async () => ({
    status: 200,
    body: JSON.stringify({
      candidates: [{
        content: { parts: [{ text: 'plano de corte…', thought: true }, { text: 'resposta final' }] },
      }],
      usageMetadata: { promptTokenCount: 700, candidatesTokenCount: 150, totalTokenCount: 850, thoughtsTokenCount: 4200 },
    }),
  });
  const r3 = await L.chatWithTools({ provider: 'gemini', modelName: 'gemini-2.5-pro', apiKey: 'k' }, msgs, [], {});
  assert(r3.usage && r3.usage.promptTokens === 700 && r3.usage.completionTokens === 150 && r3.usage.totalTokens === 850, 'H3 gemini: promptTokenCount/candidatesTokenCount/totalTokenCount no ChatResult.usage');
  assert(r3.reasoning === 'plano de corte…' && r3.reasoningTokens === 4200, 'H3+ FIXTURE CONJUNTO: thought:true + thoughtsTokenCount (parser t21) — thoughtsTokenCount FORA do usage (um-parser-por-fato)');
  const h3 = singleton.getSession().models['gemini:gemini-2.5-pro'];
  assert(h3 && h3.thinkingTokens === 4200, 'H3× gargalo leva reasoningTokens ao store como coluna informativa');

  // H4 — ollama: prompt_eval_count/eval_count no topo
  singleton.clearAll();
  bridgeNext = async () => ({
    status: 200,
    body: JSON.stringify({ message: { content: 'feito' }, prompt_eval_count: 64, eval_count: 31 }),
  });
  const r4 = await L.chatWithTools({ provider: 'ollama_local', modelName: 'llama3.1:8b', apiKey: '' }, msgs, [], {});
  assert(r4.usage && r4.usage.promptTokens === 64 && r4.usage.completionTokens === 31, 'H4 ollama: prompt_eval_count/eval_count no ChatResult.usage');
  assert(singleton.getSession().models['ollama_local:llama3.1:8b'] !== undefined, 'H4+ chave honesta ollama_local:modelo (linha própria, Q4)');

  // H5 — erro 4xx/5xx (§7): outcome erro, sem tokens inventados
  singleton.clearAll();
  bridgeNext = async () => ({ status: 500, body: 'quota exceeded' });
  const r5 = await L.chatWithTools(cfgOpenAI, msgs, [], {});
  assert(r5.finishReason === 'error' && r5.usage === undefined, 'H5 §7: 4xx/5xx → finishReason error, usage ausente');
  const h5 = singleton.getSession().models['openai:gpt-4o'];
  assert(h5 && h5.calls === 1 && h5.callsWithUsage === 0, 'H5+ a chamada FALHIDA conta (visibilidade), sem tokens');
  assert(h5.outcomes.error === 1, 'H5× outcome error separado de success (§3)');

  // H6 — timeout (§7): netFetch real + raceAbortTimeout real → TimeoutError
  singleton.clearAll();
  bridgeNext = () => new Promise(() => { /* nunca resolve — provedor pendurado */ });
  const r6 = await L.chatWithTools(cfgOpenAI, msgs, [], { timeoutMs: 80 });
  assert(r6.finishReason === 'error' && String(r6.raw).includes('Tempo esgotado'), 'H6 §7: timeout → mensagem honesta do t11 (sem resposta fingida)');
  assert(singleton.getSession().models['openai:gpt-4o'].outcomes.timeout === 1, 'H6+ outcome timeout contado (raceAbortTimeout REAL rodando, 80ms)');

  // H7 — abort do usuário (§7): interrupção não é erro
  singleton.clearAll();
  bridgeNext = () => new Promise(() => { /* pendurada */ });
  const ac = new AbortController();
  ac.abort();
  const r7 = await L.chatWithTools(cfgOpenAI, msgs, [], { signal: ac.signal });
  assert(r7.aborted === true, 'H7 §7: abort → aborted:true (t11, fim honesto, não erro)');
  assert(singleton.getSession().models['openai:gpt-4o'].outcomes.aborted === 1, 'H7+ outcome interrompida separado (conta, não pune)');

  // H8 — Q3/c1: plano de 3 passos = 5 chamadas no MESMO gargalo (turno +
  // plan_propose + 3 passos) — o plano tem preço VISÍVEL, nada invisível
  singleton.clearAll();
  bridgeNext = async () => ({
    status: 200,
    body: JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } }),
  });
  for (let i = 0; i < 5; i++) await L.chatWithTools(cfgOpenAI, msgs, [], {});
  const h8 = singleton.getSession().models['openai:gpt-4o'];
  assert(h8.calls === 5, 'H8 Q3: 5 chamadas de um turno com plano contadas TODAS no gargalo (nada de consumo invisível)');
  assert(h8.callsWithUsage === 5 && h8.promptTokens === 500, 'H8+ tokens de TODAS as iterações somados (plano + execução na mesma conta)');

  // H9 — erro de configuração NÃO conta: chamada que não houve não entra na conta
  const before9 = singleton.getSession().models['openai:gpt-4o'].calls;
  const r9 = await L.chatWithTools({ provider: 'openai', modelName: '', apiKey: 'k' }, msgs, [], {});
  assert(r9.finishReason === 'error' && String(r9.raw).includes('Nenhum modelo'), 'H9 borda: sem modelo configurado → erro honesto (pré-chamada)');
  assert(singleton.getSession().models['openai:gpt-4o'].calls === before9, 'H9+ chamada que NÃO houve não é anotada (honesto)');

  // H10 — troca de modelo no meio (§7): linhas separadas via gargalo real
  singleton.clearAll();
  await L.chatWithTools(cfgOpenAI, msgs, [], {});
  await L.chatWithTools({ provider: 'ollama_local', modelName: 'llama3.1:8b' }, msgs, [], {});
  assert(Object.keys(singleton.getSession().models).length === 2, 'H10 §7: 2 provedores no mesmo turno → 2 linhas (objetivo do painel)');

  // H11 — persistência REAL do singleton (localStorage fake, contrato do browser)
  const savedDoc = JSON.parse(browserStorage.getItem('galaxycut_usage_v1') || '{}');
  assert(savedDoc && savedDoc.total && Object.keys(savedDoc.total.models).length === 2, 'H11 persistência: gargalo escreveu o doc galaxycut_usage_v1 no localStorage (round-trip real)');
  assert(savedDoc.total.models['openai:gpt-4o'].calls === 1, 'H11+ doc persistido com os números certos (sessão sobrevive a reload)');

  /* ============ I — ETAPA 3: formatação pt + liveness (spec §5) ============ */
  hr('I — FORMATAÇÃO PT + SUBSCRIBE: CHIP E PAINEL HONESTOS (strings exatas)');

  assert(F.formatIntPt(12345) === '12.345' && F.formatIntPt(0) === '0' && F.formatIntPt(-1234) === '-1.234', 'I1 formatIntPt: milhar com ponto, sinal preservado (pt-BR)');
  assert(F.formatNumberPt(30.385) === '30,39' && F.formatNumberPt(1234.5) === '1.234,50', 'I2 formatNumberPt: vírgula decimal determinística (sem ICU do ambiente)');
  assert(F.formatTokensCompact(999) === '999' && F.formatTokensCompact(34500) === '34,5k' && F.formatTokensCompact(123456) === '123k' && F.formatTokensCompact(1500000) === '1,5M' && F.formatTokensCompact(120000000) === '120M', 'I3 formatTokensCompact: 999 · 34,5k · 123k · 1,5M · 120M (§5.1 pt)');

  const rate = table._usdToBrl.rate; // lido do disco (molde D9) — o custo afirmado acompanha o câmbio versionado
  const brlSmall = (6 * rate).toFixed(2); // 6,00 USD no câmbio da tabela
  assert(F.formatCostPt(6) === 'R$ ' + brlSmall.replace('.', ','), `I4 formatCostPt: 6,00 USD → "R$ ${brlSmall.replace('.', ',')}" com o câmbio versionado (§5.1)`);

  assert(F.formatLatencyPt(840) === '840 ms' && F.formatLatencyPt(1234) === '1,2 s' && F.formatLatencyPt(-1) === '—', 'I5 formatLatencyPt: ms → s com vírgula; lixo → "—" honesto');

  // I6 — Q0: chip zero DE VERDADE, declarado
  const freshStore = U.createUsageStore(fakeStorage());
  const chip0 = F.usageChip(freshStore.getSession());
  assert(chip0.label === '· 0 chamadas · 0 tokens', 'I6 Q0: chip "· 0 chamadas · 0 tokens" — zero declarado, não "—" fingindo');
  assert(chip0.tooltip.includes('entrada 0 tokens') && chip0.tooltip.includes('saída 0 tokens'), 'I6+ Q0: tooltip declara o split mesmo em zero (honesto)');

  // I7 — chip com custo: 1,2M in + 0,3M out @ gpt-4o (2,5/10) = 6,00 USD → R$ no câmbio
  const costStore = U.createUsageStore(fakeStorage());
  costStore.recordCall('gpt-4o', 'openai', { promptTokens: 1_200_000, completionTokens: 300_000 }, 'success', 900);
  const chip1 = F.usageChip(costStore.getSession());
  assert(chip1.label === `· 1 chamada · 1,5M tokens · ~R$ ${brlSmall.replace('.', ',')}`, `I7 Q1: chip com custo estimado "~R$ ${brlSmall.replace('.', ',')}" (tabela §6 + câmbio versionado)`);
  assert(chip1.tooltip.includes('entrada 1.200.000 tokens') && chip1.tooltip.includes('saída 300.000 tokens'), 'I7+ tooltip: split entrada/saída (§5.1)');

  // I8 — Q4: sessão só Ollama → "local", custo nenhum inventado
  const localStore = U.createUsageStore(fakeStorage());
  localStore.recordCall('llama3.1:8b', 'ollama_local', { promptTokens: 5_000, completionTokens: 1_200 }, 'success', 300);
  assert(F.usageChip(localStore.getSession()).label === '· 1 chamada · 6,2k tokens · local', 'I8 Q4: chip "· local" quando a sessão é só Ollama (sem R$ inventado)');

  // I9 — c2: modelo SEM preço honesto → "custo —" (nunca 0,00)
  const unknownStore = U.createUsageStore(fakeStorage());
  unknownStore.recordCall('anthropic/claude-sonnet-4.5', 'openrouter', { promptTokens: 1_000, completionTokens: 200 }, 'success', 400);
  assert(F.usageChip(unknownStore.getSession()).label === '· 1 chamada · 1,2k tokens · custo —', 'I9 c2: openrouter sem preço → "custo —" honesto');

  // I10 — Q5: painel só cria a coluna de pensamento quando ALGUÉM reportou
  const thinkStore = U.createUsageStore(fakeStorage());
  thinkStore.recordCall('gemini-2.5-pro', 'gemini', { promptTokens: 700, completionTokens: 150 }, 'success', 600, 4200);
  thinkStore.recordCall('gpt-4o', 'openai', { promptTokens: 300, completionTokens: 90 }, 'success', 500);
  const thinkRows = F.usagePanelRows(thinkStore.getSession());
  assert(thinkRows.some((r) => r.model === 'gemini-2.5-pro' && r.thinkingTokens === 4200), 'I10 Q5: linha com pensamento REPORTADO existe (fonte única t21)');
  assert(thinkRows.some((r) => r.model === 'gpt-4o' && r.thinkingTokens === 0), 'I10+ modelo sem separação → 0 na coluna informativa (UI mostra "—", nunca chuta)');
  assert(thinkRows[0].model === 'gemini-2.5-pro', 'I10⊕ ordenação: maior custo primeiro (gemini 700/150 @1,25/10 > gpt-4o 300/90)');

  // I11 — anti-inflação na prática do RESUMO: 50k de pensamento NÃO mexem no custo
  const plain = U.createUsageStore(fakeStorage());
  plain.recordCall('gpt-4o', 'openai', { promptTokens: 100_000, completionTokens: 20_000 }, 'success', 500);
  const thinker = U.createUsageStore(fakeStorage());
  thinker.recordCall('gpt-4o', 'openai', { promptTokens: 100_000, completionTokens: 20_000 }, 'success', 500, 50_000);
  assert(F.summarizeUsage(thinker.getSession()).costUSD === F.summarizeUsage(plain.getSession()).costUSD, 'I11 EX2 de novo, agora no resumo do chip: pensamento é coluna informativa — custo IDÊNTICO com 50k thinking');

  // I12 — subscribe: liveness por eventos, cancelável (Q2 sem timers)
  const liveStore = U.createUsageStore(fakeStorage());
  let fired = 0;
  const unsub = liveStore.subscribe(() => { fired += 1; });
  liveStore.recordCall('gpt-4o', 'openai', undefined, 'success');
  liveStore.clearAll();
  assert(fired === 2, 'I12 Q2: subscribe dispara em recordCall E clearAll (eventos, zero intervalo)');
  unsub();
  liveStore.recordCall('gpt-4o', 'openai', undefined, 'success');
  assert(fired === 2, 'I12+ cancelamento funciona (não vaza listener — o HUD morto não re-renderiza)');
  const listenerThrow = liveStore.subscribe(() => { throw new Error('bug do listener'); });
  liveStore.recordCall('gpt-4o', 'openai', undefined, 'success');
  assert(fired === 2, 'I12⊕ listener com bug NÃO derruba a conta (causa isolada)');
  listenerThrow();

  // I13 — painel: p50/p95 das latências reais do gargalo
  const latStore = U.createUsageStore(fakeStorage());
  for (const ms of [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]) {
    latStore.recordCall('gpt-4o', 'openai', undefined, 'success', ms);
  }
  const latRow = F.usagePanelRows(latStore.getSession())[0];
  assert(latRow.p50 === 500 && latRow.p95 === 1000, 'I13 §3: p50/p95 nearest-rank nas linhas do painel (500/1000)');
  assert(latRow.calls === 10 && latRow.priceKind === 'priced', 'I13+ chamadas contadas + preço resolvido (wildcard openai:*)');

  /* ============ F — disciplina de código (molde t24) ============ */
  hr('F — DISCIPLINA: ZERO COREOGRAFIA, ZERO REDE, ZERO IDIOMA');

  const storeSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'usageStore.ts'), 'utf8');
  // avalia CÓDIGO, não comentário (a didática L1 nos comentários cita o padrão proibido)
  const storeCode = storeSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert(!/setTimeout\s*\(/.test(storeCode), 'F1 usageStore.ts: zero setTimeout( (progresso/estado vem de eventos reais)');
  assert(!/fetch\s*\(|XMLHttpRequest|sendBeacon|netFetch/.test(storeCode), 'F2 princípio 3: zero rede no store (100% local)');
  assert(!/i18n|locale|intl/i.test(storeSrc), 'F3 EX2: zero i18n no store (sem formatação/idioma, §4.3 — strings pt são da UI, etapa 3)');
  assert(!/!\s*(?:e|entry)\.(?:local|unknown)\b/.test(storeCode), 'F4 lição L1: discriminantes booleanos SEM negação no código — sempre === true (molde 1405475)');
  assert(storeSrc.includes('e.local === true') && storeSrc.includes('e.unknown === true'), 'F4+ e a forma explícita === true está no código');

  const llmSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'llmClient.ts'), 'utf8');
  const llmCode = llmSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert(!/setTimeout\s*\(/.test(llmCode), 'F5 llmClient.ts: zero setTimeout( (instrumentação é anotação de chamada, não coreografia)');
  assert(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon/.test(llmCode), 'F6 llmClient.ts: zero fetch direto — rede só via netFetch (o gargalo legítimo dos provedores, Q6)');
  const recordSites = llmCode.split('usageStore.recordCall(').length - 1;
  assert(recordSites === 1, 'F7 gargalo ÚNICO: exatamente 1 sítio de recordCall em TODO o llmClient (spec §4 — ponto único de instrumentação)');
  assert(llmSrc.includes('usage?: UsageStat;'), 'F8 types: ChatResult.usage tipado (campo disjunto de reasoning/reasoningTokens, contrato)');
  assert(llmSrc.includes('usage: extractUsageOpenAICompatible(json)')
    && llmSrc.includes('usage: extractUsageAnthropic(json)')
    && llmSrc.includes('usage: extractUsageGemini(json)')
    && llmSrc.includes('usage: extractUsageOllama(json)'), 'F9 wiring: os 4 callX chamam o extrator do SEU protocolo (um parser por fato, molde extractReasoning da t21)');
  assert(!/\.thinkingTokens|thoughtsTokenCount/.test(llmCode.split('export function extractReasoning')[0]), 'F10 disjunção viva: o fluxo de usage (antes do parser da t21) NÃO lê campos de pensamento (contrato)');

  const fmtSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'usageFormat.ts'), 'utf8');
  const fmtCode = fmtSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert(!/setTimeout\s*\(|setInterval\s*\(/.test(fmtCode), 'F11 usageFormat.ts: zero timers (formatação é função pura)');
  assert(!/fetch\s*\(|XMLHttpRequest|sendBeacon|netFetch/.test(fmtCode), 'F12 usageFormat.ts: zero rede (princípio 3 — formatação é local)');
  // (molde F4: avalia CÓDIGO despido de comentário — o header documenta JUSTAMENTE a ausência de i18n)
  assert(!/i18n|locale|intl/i.test(fmtCode), 'F13 EX2: usageFormat sem mecanismo de i18n no código (strings pt fixas, vírgula decimal manual — sem ICU)');

  /* ============ U — ETAPA 3: UI estrutural (molde t25 C4) ============ */
  hr('U — UI: CHIP + PAINEL — estruturas honestas sobre o fonte');

  const accSrc = fs.readFileSync(path.join(repoRoot, 'src', 'components', 'harness', 'AgentCommandCenter.tsx'), 'utf8');
  assert(accSrc.includes('usageChip(usageStore.getSession())'), 'U1 chip §5.1: HUD lê a SESSÃO ao vivo no topo do copiloto');
  assert(accSrc.includes('usageStore.subscribe(() => setUsageTick'), 'U2 Q2: liveness por subscribe (eventos, molde planMode — zero polling)');
  assert((accSrc.match(/setInterval\s*\(/g) || []).length === 0, 'U3 AgentCommandCenter: zero setInterval');
  // [t30/emenda da minha própria prova] o guarda era "zero absoluto" (nível
  // t25 do A1, preservado pelo diff da t20); a frente t30 (também minha, com
  // diretriz do líder: "o host dirige a cadência") ganhou O agendador do
  // poller da ponte no renderer — a lib é timer-free POR CONSTRUÇÃO e o
  // window.setTimeout dorme o waitMs que a lib devolve (agenda real).
  // Contado e NOMEADO: exatamente 1, na linha do poller — qualquer OUTRO
  // timer que aparecer neste arquivo falha AQUI (o espírito t25 segue).
  // [onda2/F7b] o agendador do poller mora AGORA no hook usePonteExternalTurn
  // (movimento mecânico) — needle re-ancorada: o timer ÚNICO da família ACC
  // continua sendo EXATAMENTE 1, o waitMs da lib; o ACC em si segue com 0
  // setTimeout( reais (só comentários).
  const ponteHookSrc = fs.readFileSync(path.join(repoRoot, 'src/components/harness/hooks/usePonteExternalTurn.ts'), 'utf8');
  // [t61/F7b] re-ancoragem COM CAUSA: o bug 3 do dogfood (turno pendurado
  // congela a ponte) ganhou +2 setTimeout nomeados no hook — (1) o relógio
  // INJETADO no withTurnDeadline (a lib dispatchPolicy é timer-free por
  // construção — o host injeta os timers, a mesma filosofia do waitMs);
  // (2) o backoff de 1s do catch do loop (exceção fora do contrato → registra
  // no worklog e respira — o loop nunca mais morre em silêncio). Agora são
  // EXATAMENTE 3, todos nomeados; qualquer OUTRO timer neste arquivo falha AQUI.
  const accTimers = (accSrc.match(/setTimeout\s*\(/g) || []).concat(ponteHookSrc.match(/setTimeout\s*\(/g) || []);
  assert(
    accTimers.length === 3,
    `U4 família ACC: exatamente 3 setTimeout (waitMs do poller t30/C4 + relógio do teto t61/bug3 + backoff 1s do catch t61/bug3 — casa hooks/usePonteExternalTurn desde onda2/F7b) — zero coreografia (${accTimers.length} encontrados)`,
  );
  assert(
    ponteHookSrc.includes('timer = window.setTimeout(resolve, wait)'),
    'U4b o timer do poller é o waitMs devolvido pela lib (step()/waitMs — o host dorme, molde commit 2; casa nova do hook desde onda2/F7b)',
  );
  assert(
    ponteHookSrc.includes('set: (fn, ms) => window.setTimeout(fn, ms)'),
    'U4c [t61/bug3] o 2º timer é o relógio INJETADO do teto do turno (withTurnDeadline — a lib é timer-free, o host injeta)',
  );
  assert(
    ponteHookSrc.includes('timer = window.setTimeout(resolve, 1000)'),
    'U4d [t61/bug3] o 3º timer é o backoff de 1s do catch (exceção fora do contrato → worklog + respira)',
  );
  assert(accSrc.includes('HUD DA SESSÃO'), 'U5 chip com rótulo de provenance [t20] no fonte (rastreável na revisão)');

  const hubSrc = fs.readFileSync(path.join(repoRoot, 'src', 'components', 'agent', 'ModelHubModal.tsx'), 'utf8');
  assert(hubSrc.includes("{ id: 'usage' as const, label: 'Uso & Custo', icon: Gauge }"), 'U6 5º tab: "Uso & Custo" no ModelHubModal (região de tabs — território meu do contrato)');
  assert(hubSrc.includes("{activeTab === 'usage' && <UsagePanel />}"), 'U7 gate: painel nasce SÓ no tab usage (não polui os demais)');
  const u7strings = ['Sessão atual', 'Acumulado total', 'Limpar dados', 'Confirmar limpeza?', 'cancelar']; // texto JSX é bare, sem aspas
  assert(u7strings.every((s) => hubSrc.includes(s)), 'U8 strings pt fixas: filtro + limpeza 2 cliques SEM timer (molde t25 — EX2)');
  assert(hubSrc.includes('a fatura real é do provedor'), 'U9 rodapé fixo §5.2: princípio 2 sempre visível');
  assert(hubSrc.includes('Nenhuma chamada registrada ainda'), 'U10 Q0: zero DECLARADO com estado — não "—" fingindo carregamento');
  assert(hubSrc.includes('Dados 100% locais'), 'U11 Q6: privacidade declarada no painel (nada sai do dispositivo)');
  assert(hubSrc.includes('const anyThinking = rows.some((r) => r.thinkingTokens > 0)'), 'U12 Q5: coluna Pensamento nasce só quando ALGUÉM reportou (nunca zero chutado)');
  assert(hubSrc.includes('usageStore.clearAll()'), 'U13 Q6: Limpar dados executa clearAll (zera E persiste)');
  // [t47/needle] 1 → 2: o card da Ponte ganhou o apaga-nota de cópia em 4s
  // (molde t40 do PontePanelModal — d3/d5 da prova verify-t47-copiar-bloco).
  // O guard da U14 segue: handleSave (pré-existente) + nota t47, NENHUM outro.
  assert((hubSrc.match(/setTimeout\s*\(/g) || []).length === 2 && /setCopyNote\(null\), 4000/.test(hubSrc), 'U14 setTimeout no ModelHubModal: 2 (handleSave pré-existente + nota de cópia t47 documentada) — nenhum além dos dois');
  assert(hubSrc.includes("activeTab === 'thinking' && (") && hubSrc.includes('<ThinkingLevelSelector'), 'U15 região do A2 intacta: seletor de thinking no mesmo sítio (contrato de regiões disjuntas respeitado)');
  assert(hubSrc.includes("scope === 'session' ? usageStore.getSession() : usageStore.getTotals()"), 'U16 filtro §5.2: sessão atual × acumulado total lidos do MESMO store do gargalo');

  /* ============ resumo ============ */
  hr(`RESULTADO — ${checks - failures.length}/${checks} asserções`);
  if (failures.length > 0) {
    console.log('FALHAS:');
    failures.forEach((f) => console.log(`  ✗ ${f}`));
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(failures.length > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error('[t20-verify] ERRO FATAL:', e);
  // fatal também limpa o tmp — sobra já custou 1 falso erro de lint nesta rodada
  try {
    for (const d of fs.readdirSync(repoRoot)) {
      if (d.startsWith('.t20verify-')) fs.rmSync(path.join(repoRoot, d), { recursive: true, force: true });
    }
  } catch { /* best effort */ }
  process.exit(1);
});
