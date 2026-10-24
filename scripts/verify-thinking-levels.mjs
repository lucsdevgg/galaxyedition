#!/usr/bin/env node
/**
 * GalaxyCut AI — [t21/P1] Verificação reproduzível do THINKING REAL.
 *
 * PROVA DA t21 (spec t17 v2): executa a lib REAL (src/lib/agent/thinkingLevels.ts)
 * e o llmClient REAL (src/lib/agent/llmClient.ts) em Node puro, sem navegador
 * e sem mocks da máquina — só stub de localStorage (exatamente o que o browser
 * dá à lib). O líder pode reexecutar:
 *
 *     node scripts/verify-thinking-levels.mjs
 *
 * CENÁRIOS CONTADOS:
 *   C1 — TABELA §3 INTEIRA por protocolo (mecanismo + níveis + parâmetros
 *        nativos; detecção por model-id; clamp anthropic; groq/mistral/deepseek
 *        enviam NADA; off+sem mecanismo = body inalterado)
 *   C2 — OVERRIDE MANUAL: docs/thinking-support.json real do disco aplicado
 *        por cima dos defaults (precedência exata > wildcard > provider)
 *   C3 — MIGRAÇÃO N6 + PERSISTÊNCIA provider:model (one-shot idempotente,
 *        pref do usuário vence, custom key shape)
 *   C4 — LLMCLIENT REAL (commit 2): thinkingParams nos 4 callX, degradação
 *        400 com graça (cadeia de corpos), extração honesta do pensamento
 *        por protocolo + fixture conjunto usage×reasoningTokens (EX3/N5)
 *   C5 — MORTE DAS MENTIRAS (commit 3): rg — zero fast_action/balanced_
 *        director/deep_research fora do mapeamento one-shot, zero descrições
 *        falsas, spinner honesto presente, zero setTimeout novo
 *
 * [L1/EX1] Este verify compila SEM --strict: a lib usa === explícito, nunca
 * !x (molde 1405475). [L2] Loader resiliente: o compilado mora em
 * tmp/src/lib/agent/ (JSON no grafo levanta o rootDir) OU tmp/ OU tmp/agent/.
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const req = createRequire(import.meta.url);

/* ------------------------------------------------------------------ */
/* Mini-framework de asserção                                          */
/* ------------------------------------------------------------------ */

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

function deepEq(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/* ------------------------------------------------------------------ */
/* Compilação da cadeia mínima (SEM --strict — L1/EX1)                 */
/* ------------------------------------------------------------------ */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t21verify-'));

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--resolveJsonModule',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'llmClient.ts'),
    path.join('src', 'lib', 'agent', 'thinkingLevels.ts'),
    path.join('src', 'lib', 'agent', 'thinkingSupportData.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* (L2) Loader resiliente — o JSON no grafo levanta o rootDir p/ o repo:
 * compilado mora em tmp/src/lib/agent/ (com JSON) OU tmp/ (agente puro)
 * OU tmp/agent/ (grafo t32). As asserções não mudam com o lugar. */
function compiled(f) {
  const roots = [path.join(tmp, 'src', 'lib', 'agent'), tmp, path.join(tmp, 'agent')];
  for (const r of roots) {
    if (fs.existsSync(path.join(r, f))) return req(path.join(r, f));
  }
  throw new Error(`[t21-verify] compilado não achado: ${f} (probei ${roots.join(' | ')})`);
}

/* ------------------------------------------------------------------ */
/* Stub de localStorage — exatamente o que o browser dá à lib          */
/* ------------------------------------------------------------------ */

function makeLocalStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    _store: store,
  };
}

async function main() {
  const ms = compileChain();
  console.log(`[t21-verify] cadeia compilada em ${tmp} (${ms} ms, SEM --strict — L1)`);

  // o compilado faz require do JSON relativo a ele: espelhamos o JSON no tmp
  fs.mkdirSync(path.join(tmp, 'docs'), { recursive: true });
  fs.copyFileSync(
    path.join(repoRoot, 'docs', 'thinking-support.json'),
    path.join(tmp, 'docs', 'thinking-support.json')
  );

  globalThis.localStorage = makeLocalStorage();

  const T = compiled('thinkingLevels.js');

  /* ================================================================ */
  hr('C1 — TABELA §3 POR PROTOCOLO (defaults de código, overrides zerados)');
  /* ================================================================ */

  T.resetThinkingOverrides();
  const P = (protocol, provider, model, level, customProviderId) =>
    T.thinkingParams(protocol, provider, model, level, customProviderId);

  // --- OpenAI: detecção por model-id ---
  const o3 = T.thinkingSupport('openai', 'o3-mini', 'openai-compatible');
  assert(o3.mechanism === 'reasoning_effort', 'openai o3-mini: mecanismo reasoning_effort');
  assert(o3.levels.off === false, 'openai o3-mini: off desabilitado (modelo só-raciocínio)');
  assert(o3.levels.low === true && o3.levels.high === true && o3.levels.max === true, 'openai o3-mini: low/high/max escolhíveis');
  assert(P('openai-compatible', 'openai', 'o3-mini', 'off') !== undefined && Object.keys(P('openai-compatible', 'openai', 'o3-mini', 'off')).length === 0, 'openai o3-mini: off bloqueado pela cap → corpo vazio');
  assert(deepEq(P('openai-compatible', 'openai', 'o3-mini', 'low'), { reasoning_effort: 'low' }), 'openai o3-mini low → reasoning_effort low');
  assert(deepEq(P('openai-compatible', 'openai', 'o3-mini', 'high'), { reasoning_effort: 'medium' }), 'openai o3-mini high → reasoning_effort medium');
  assert(deepEq(P('openai-compatible', 'openai', 'o3-mini', 'max'), { reasoning_effort: 'high' }), 'openai o3-mini max → reasoning_effort high');

  const gpt5 = T.thinkingSupport('openai', 'gpt-5', 'openai-compatible');
  assert(gpt5.levels.off === true, 'openai gpt-5: off escolhível (aceita minimal)');
  assert(deepEq(P('openai-compatible', 'openai', 'gpt-5', 'off'), { reasoning_effort: 'minimal' }), 'openai gpt-5 off → reasoning_effort minimal');

  const gpt4o = T.thinkingSupport('openai', 'gpt-4o', 'openai-compatible');
  assert(gpt4o.mechanism === 'none' && gpt4o.levels.off === true && gpt4o.levels.max === false, 'openai gpt-4o: sem mecanismo, off-only');
  assert(Object.keys(P('openai-compatible', 'openai', 'gpt-4o', 'max')).length === 0, 'openai gpt-4o max → NADA enviado');

  // off + SEM mecanismo = body INALTERADO (asserto byte a byte)
  const body = { model: 'gpt-4o', messages: [], temperature: 0.3 };
  const attemptsGpt4o = T.thinkingAttemptBodies('openai-compatible', body, P('openai-compatible', 'openai', 'gpt-4o', 'high'));
  assert(attemptsGpt4o.length === 1 && deepEq(attemptsGpt4o[0], body), 'off+sem mecanismo: cadeia = corpo único idêntico (body inalterado)');

  // --- Anthropic: budget_tokens + clamp ---
  const claude = T.thinkingSupport('anthropic', 'claude-sonnet-4-5', 'anthropic');
  assert(claude.mechanism === 'thinking_budget' && claude.levels.off === true, 'anthropic claude-4.5: thinking_budget com off');
  assert(Object.keys(P('anthropic', 'anthropic', 'claude-sonnet-4-5', 'off')).length === 0, 'anthropic off → bloco thinking ausente');
  const bLow = P('anthropic', 'anthropic', 'claude-sonnet-4-5', 'low');
  const bHigh = P('anthropic', 'anthropic', 'claude-sonnet-4-5', 'high');
  const bMax = P('anthropic', 'anthropic', 'claude-sonnet-4-5', 'max');
  assert(deepEq(bLow, { thinking: { type: 'enabled', budget_tokens: 2048 } }), 'anthropic low → budget_tokens 2048');
  assert(deepEq(bHigh, { thinking: { type: 'enabled', budget_tokens: 8192 } }), 'anthropic high → budget_tokens 8192');
  assert(deepEq(bMax, { thinking: { type: 'enabled', budget_tokens: 32768 } }), 'anthropic max → budget_tokens 32768');
  for (const b of [bLow, bHigh, bMax]) {
    assert(b.thinking.budget_tokens >= 1024 && b.thinking.budget_tokens <= 32768, `anthropic clamp: budget ${b.thinking.budget_tokens} dentro de [1024, 32768]`);
  }

  // --- Gemini: thinkingConfig + thoughts ---
  const g25 = T.thinkingSupport('gemini', 'gemini-2.5-pro', 'gemini');
  assert(g25.mechanism === 'thinking_budget_gemini', 'gemini 2.5: thinking_budget_gemini');
  assert(deepEq(P('gemini', 'gemini', 'gemini-2.5-pro', 'off'), { thinkingConfig: { thinkingBudget: 0, includeThoughts: false } }), 'gemini off → thinkingBudget 0 sem thoughts');
  assert(deepEq(P('gemini', 'gemini', 'gemini-2.5-pro', 'high'), { thinkingConfig: { thinkingBudget: 8192, includeThoughts: true } }), 'gemini high → budget 8192 + thoughts visíveis');
  assert(P('gemini', 'gemini', 'gemini-2.5-pro', 'max').thinkingConfig.thinkingBudget === 24000, 'gemini max → budget 24000');
  const g15 = T.thinkingSupport('gemini', 'gemini-1.5-flash', 'gemini');
  assert(g15.mechanism === 'none' && g15.levels.off === true && g15.levels.high === false, 'gemini 1.5: off-only (sem thinkingConfig)');
  assert(Object.keys(P('gemini', 'gemini', 'gemini-1.5-flash', 'high')).length === 0, 'gemini 1.5 high → NADA enviado');

  // --- DeepSeek / Groq / Mistral: enviam NADA (espec §3 + N0/N3) ---
  for (const prov of ['deepseek', 'groq', 'mistral']) {
    const cap = T.thinkingSupport(prov, 'modelo-x', 'openai-compatible');
    let nada = true;
    for (const lv of ['off', 'low', 'high', 'max']) {
      if (Object.keys(P('openai-compatible', prov, 'modelo-x', lv)).length > 0) nada = false;
    }
    assert(nada, `${prov}: os 4 níveis enviam NADA`);
  }
  const ds = T.thinkingSupport('deepseek', 'deepseek-reasoner', 'openai-compatible');
  assert(ds.mechanism === 'model_only' && ds.levels.max === false, 'deepseek: model_only (controle é o modelo, não parâmetro)');
  const groq = T.thinkingSupport('groq', 'llama-3.3-70b', 'openai-compatible');
  assert(groq.levels.off === true && groq.note !== undefined, 'groq: off inócuo + nota honesta na UI');

  // --- OpenRouter: reasoning.effort (off omitido) ---
  const or = T.thinkingSupport('openrouter', 'anthropic/claude-sonnet-4', 'openai-compatible');
  assert(or.mechanism === 'reasoning_effort_openrouter' && or.levels.off === true, 'openrouter: mecanismo effort com off');
  assert(Object.keys(P('openai-compatible', 'openrouter', 'anthropic/claude-sonnet-4', 'off')).length === 0, 'openrouter off → campo reasoning omitido');
  assert(deepEq(P('openai-compatible', 'openrouter', 'anthropic/claude-sonnet-4', 'high'), { reasoning: { effort: 'medium' } }), 'openrouter high → reasoning.effort medium');

  // --- Ollama: campo think (string→boolean→ausente na degradação N2) ---
  const qw = T.thinkingSupport('ollama_local', 'qwen3:32b', 'ollama');
  assert(qw.mechanism === 'think_ollama' && qw.levels.off === true, 'ollama qwen3: think com off');
  assert(deepEq(P('ollama', 'ollama_local', 'qwen3:32b', 'off'), { think: false }), 'ollama off → think:false REAL (ausente = default do servidor)');
  assert(deepEq(P('ollama', 'ollama_local', 'qwen3:32b', 'low'), { think: true }), 'ollama low → think:true');
  assert(deepEq(P('ollama', 'ollama_local', 'qwen3:32b', 'high'), { think: 'medium' }), 'ollama high → think medium');
  assert(deepEq(P('ollama', 'ollama_local', 'qwen3:32b', 'max'), { think: 'high' }), 'ollama max → think high');
  const ll = T.thinkingSupport('ollama_local', 'llama3.2:3b', 'ollama');
  assert(ll.mechanism === 'none' && ll.levels.off === true, 'ollama llama3.2: off-only (sem campo think)');
  const ollamaAttempts = T.thinkingAttemptBodies('ollama', { model: 'qwen3:32b', messages: [] }, P('ollama', 'ollama_local', 'qwen3:32b', 'max'));
  assert(ollamaAttempts.length === 3 && deepEq(ollamaAttempts[1], { model: 'qwen3:32b', messages: [], think: true }) && deepEq(ollamaAttempts[2], { model: 'qwen3:32b', messages: [] }), 'ollama degradação N2: string → boolean → ausente (3 corpos, nunca loop)');

  // --- Custom: mecanismo do protocolo + degradação (decisão (f)) ---
  const customAnthropic = T.thinkingSupport('custom', 'meu-claude', 'anthropic');
  assert(customAnthropic.mechanism === 'thinking_budget', 'custom/anthropic: herda budget_tokens nativo');
  const customOAI = T.thinkingSupport('custom', 'nvidia-nim-model', 'openai-compatible');
  assert(customOAI.mechanism === 'reasoning_effort' && customOAI.note !== undefined, 'custom/openai-compat: tenta reasoning_effort com nota honesta');
  assert(deepEq(P('openai-compatible', 'custom', 'nvidia-nim-model', 'high'), { reasoning_effort: 'medium' }), 'custom/openai-compat high → reasoning_effort medium (tentativa)');
  const customAttempts = T.thinkingAttemptBodies('openai-compatible', { model: 'n', messages: [] }, { reasoning_effort: 'medium' });
  assert(customAttempts.length === 2 && Object.keys(customAttempts[1]).length === 2, 'custom degradação: com param → sem param (2 corpos)');

  /* ================================================================ */
  hr('C2 — OVERRIDE MANUAL: docs/thinking-support.json REAL aplicado');
  /* ================================================================ */

  const rawJson = fs.readFileSync(path.join(repoRoot, 'docs', 'thinking-support.json'), 'utf8');
  const parsed = JSON.parse(rawJson);
  assert(parsed._provenance !== undefined && typeof parsed._provenance === 'string', 'JSON versionado: _provenance presente');
  T.resetThinkingOverrides();
  T.applyThinkingOverrides(parsed);
  const c35 = T.thinkingSupport('anthropic', 'claude-3-5-sonnet-20240620', 'anthropic');
  assert(c35.mechanism === 'none' && c35.levels.high === false && c35.levels.off === true, 'override claude-3-5*: sem thinking (família real não expõe)');
  const c37 = T.thinkingSupport('anthropic', 'claude-3-7-sonnet-20250219', 'anthropic');
  assert(c37.mechanism === 'thinking_budget', 'override não vaza: claude-3-7 (wildcard 3-5* não casa) segue com budget');
  assert(Object.keys(T.thinkingParams('anthropic', 'anthropic', 'claude-3-5-sonnet-20240620', 'max')).length === 0, 'override claude-3-5*: max → NADA enviado (default de código perdeu)');
  const c45 = T.thinkingSupport('anthropic', 'claude-sonnet-4-5', 'anthropic');
  assert(c45.mechanism === 'thinking_budget', 'modelo sem override: default de código intacto');

  // precedência: wildcard sintético por cima (exato > família > provider)
  T.applyThinkingOverrides({ 'openai:o3-test-model': { levels: { off: true, low: true, high: false, max: false } } });
  const o3t = T.thinkingSupport('openai', 'o3-test-model', 'openai-compatible');
  assert(o3t.levels.max === false && o3t.mechanism === 'reasoning_effort', 'override exato vence: o3-test-model off-only mas mecanismo herdado do patch');
  const o3m = T.thinkingSupport('openai', 'o3-mini', 'openai-compatible');
  assert(o3m.levels.off === false, 'override exato não vaza: o3-mini intocado');

  T.resetThinkingOverrides();
  const o3m2 = T.thinkingSupport('openai', 'o3-mini', 'openai-compatible');
  assert(o3m2.levels.off === false && o3m2.levels.max === true, 'reset: defaults de código restaurados (o3-mini volta ao no-off)');
  T.applyThinkingOverrides(parsed); // deixa o estado final = o mesmo do bundle

  /* ================================================================ */
  hr('C3 — MIGRAÇÃO N6 + PERSISTÊNCIA provider:model');
  /* ================================================================ */

  assert(T.migrateLegacyLevel('fast_action') === 'low', 'migração: fast_action → low');
  assert(T.migrateLegacyLevel('balanced_director') === 'high', 'migração: balanced_director → high');
  assert(T.migrateLegacyLevel('deep_research') === 'max', 'migração: deep_research → max');
  assert(T.migrateLegacyLevel('off') === 'off' && T.migrateLegacyLevel('max') === 'max', 'migração: valores novos já normalizados passam direto');
  assert(T.migrateLegacyLevel('blablabla') === 'high', 'migração: valor desconhecido → default high (honesto)');

  // cenário 1: instalação antiga com balanced_director
  T.resetThinkingMigrationForVerify();
  globalThis.localStorage._store.clear();
  globalThis.localStorage.setItem(
    'galaxycut_agent_master_config',
    JSON.stringify({ mainDirector: { provider: 'anthropic', modelName: 'claude-sonnet-4-5' }, thinkingLevel: 'balanced_director' })
  );
  T.ensureThinkingMigration();
  const migrated = globalThis.localStorage.getItem('galaxycut_thinking_pref_anthropic:claude-sonnet-4-5');
  assert(migrated === '"high"', 'N6: pref do diretor atual recebeu high (escolha do usuário sobrevive)');
  const cfgAfter = JSON.parse(globalThis.localStorage.getItem('galaxycut_agent_master_config'));
  assert(cfgAfter.thinkingLevel === undefined, 'N6: campo thinkingLevel MORREU do master config (one-shot)');
  T.ensureThinkingMigration();
  assert(globalThis.localStorage.getItem('galaxycut_agent_master_config') === JSON.stringify(cfgAfter), 'N6: idempotente — segunda passada não reescreve nada');

  // cenário 2: pref JÁ existente vence a migração (fonte mais nova)
  T.resetThinkingMigrationForVerify();
  globalThis.localStorage._store.clear();
  globalThis.localStorage.setItem('galaxycut_thinking_pref_anthropic:claude-x', '"low"');
  globalThis.localStorage.setItem(
    'galaxycut_agent_master_config',
    JSON.stringify({ mainDirector: { provider: 'anthropic', modelName: 'claude-x' }, thinkingLevel: 'deep_research' })
  );
  T.ensureThinkingMigration();
  assert(globalThis.localStorage.getItem('galaxycut_thinking_pref_anthropic:claude-x') === '"low"', 'N6: pref existente NÃO é sobrescrita pela migração');

  // cenário 3: sem localStorage (SSR) = no-op honesto, nada lança
  T.resetThinkingMigrationForVerify();
  const savedLS = globalThis.localStorage;
  delete globalThis.localStorage;
  let ssrOk = true;
  try {
    T.ensureThinkingMigration();
    assert(T.getEffectiveThinkingLevel('openai', 'gpt-5') === 'high', 'SSR: sem localStorage, nível efetivo = default high sem lançar');
  } catch {
    ssrOk = false;
  }
  assert(ssrOk === true, 'SSR: guards typeof seguram (nenhuma exceção)');
  globalThis.localStorage = savedLS;

  // persistência: round-trip + default + custom key shape
  globalThis.localStorage._store.clear();
  assert(T.getEffectiveThinkingLevel('openai', 'gpt-5') === 'high', 'nível efetivo sem pref → default high');
  T.setThinkingLevelPref('openai', 'gpt-5', 'max');
  assert(T.getEffectiveThinkingLevel('openai', 'gpt-5') === 'max', 'round-trip: pref gravada e lida de volta (provider:model)');
  T.setThinkingLevelPref('custom', 'meu-modelo', 'off', 'cp-123');
  assert(globalThis.localStorage.getItem('galaxycut_thinking_pref_custom:cp-123:meu-modelo') === '"off"', 'custom: pref key inclui o provedor personalizado (custom:cp-123:meu-modelo)');

  // avisos 1× por turno
  T.resetThinkingWarned();
  assert(T.noteThinkingOnce('anthropic:claude-x') === true, 'aviso: 1ª vez no turno → true');
  assert(T.noteThinkingOnce('anthropic:claude-x') === false, 'aviso: mesma chave no mesmo turno → false (1× apenas)');
  T.pushThinkingNotice('Nota de teste.');
  assert(T.consumeThinkingNotice() === 'Nota de teste.', 'notice: push/consume limpa o estado');
  assert(T.consumeThinkingNotice() === null, 'notice: segunda consumição → null (sem eco)');

  /* ================================================================ */
  hr('C4 — LLMCLIENT REAL: extração honesta por protocolo + EX3/N5 conjunto');
  /* ================================================================ */

  const L = compiled('llmClient.js');

  // --- fixture anthropic: thinking block + usage (regiões distintas, EX3) ---
  const fxAnthropic = {
    content: [
      { type: 'thinking', thinking: 'Vou analisar o pedido antes de editar.' },
      { type: 'text', text: 'Pronto, editei a timeline.' },
      { type: 'tool_use', id: 'tu_1', name: 'timeline_cut', input: { clip: 1 } },
    ],
    usage: { input_tokens: 50, output_tokens: 120 },
  };
  const rA = L.extractReasoning('anthropic', fxAnthropic);
  assert(rA.reasoning === 'Vou analisar o pedido antes de editar.', 'anthropic: reasoning extraído do bloco type:thinking');
  assert(rA.reasoningTokens === undefined, 'anthropic: sem contagem separada → ausência honesta (nunca estimada)');
  assert(fxAnthropic.usage.output_tokens === 120 && fxAnthropic.usage.input_tokens === 50, 'EX3/N5: região de usage INTACTA no raw (parser t20 lê separado — disjunto por construção)');

  // --- fixture gemini: parts thought + usageMetadata (EX3 conjunto) ---
  const fxGemini = {
    candidates: [{ content: { parts: [
      { thought: true, text: 'primeiro: entender o pedido' },
      { text: 'resposta final' },
    ] } }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20, thoughtsTokenCount: 15 },
  };
  const rG = L.extractReasoning('gemini', fxGemini);
  assert(rG.reasoning === 'primeiro: entender o pedido', 'gemini: thought:true vira pensamento (includeThoughts)');
  assert(rG.reasoningTokens === 15, 'gemini: thoughtsTokenCount REPORTADO vira reasoningTokens (fonte única da linha de pensamento)');
  assert(fxGemini.usageMetadata.candidatesTokenCount === 20 && fxGemini.usageMetadata.promptTokenCount === 10, 'EX3/N5: usageMetadata intacto p/ parser de usage (prompt/candidates fora do meu parser)');
  assert(L.extractReasoning('gemini', { candidates: [{ content: { parts: [{ text: 'só resposta' }] } }] }).reasoning === undefined, 'gemini sem thought: nenhum pensamento inventado (N4)');

  // --- fixture ollama: message.thinking ---
  const rO = L.extractReasoning('ollama', { message: { content: 'ok', thinking: 'raciocínio local do qwen3' } });
  assert(rO.reasoning === 'raciocínio local do qwen3', 'ollama: message.thinking extraído');
  assert(L.extractReasoning('ollama', { message: { content: 'ok' } }).reasoning === undefined, 'ollama sem thinking: nada inventado');

  // --- fixtures openai-compatible: deepseek / openrouter / o-series ---
  const rD = L.extractReasoning('openai-compatible', { choices: [{ message: { content: 'resposta', reasoning_content: 'cadeia do reasoner' } }], usage: { prompt_tokens: 5, completion_tokens: 30 } });
  assert(rD.reasoning === 'cadeia do reasoner', 'deepseek-reasoner: reasoning_content extraído');
  assert(rD.reasoningTokens === undefined, 'deepseek: completion_tokens JÁ conta o raciocínio → nada somado (EX2: coluna informativa, nunca multiplicador)');

  const rOR = L.extractReasoning('openai-compatible', { choices: [{ message: { content: 'resposta', reasoning: 'raciocínio do openrouter' } }] });
  assert(rOR.reasoning === 'raciocínio do openrouter', 'openrouter: message.reasoning extraído');

  const rOS = L.extractReasoning('openai-compatible', { choices: [{ message: { content: 'resposta' } }], usage: { completion_tokens: 100, completion_tokens_details: { reasoning_tokens: 80 } } });
  assert(rOS.reasoning === undefined && rOS.reasoningTokens === 80, 'o-series: sem texto de raciocínio, tokens REPORTADOS lidos de completion_tokens_details');
  assert(L.extractReasoning('openai-compatible', null).reasoning === undefined, 'response nulo: extração honesta devolve vazio sem lançar');
  assert(L.extractReasoning('anthropic', {}).reasoning === undefined, 'anthropic sem content: nada inventado');

  // --- cadeias de degradação reais (postJsonDegrading indireto via fonte) ---
  const llmSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/llmClient.ts'), 'utf8');
  assert((llmSrc.match(/const thinking = thinkingParams\(/g) || []).length === 4, 'llmClient: os 4 callX montam thinkingParams (parser único)');
  assert((llmSrc.match(/postJsonDegrading\(/g) || []).length === 4 + 1, 'llmClient: os 4 callX postam com degradação (+1 declaração)');
  assert((llmSrc.match(/reasoning: thought\.reasoning,/g) || []).length === 4, 'llmClient: os 4 callX anexam reasoning medido ao ChatResult');
  assert(/thinkingLevel\?: ThinkingLevel;/.test(llmSrc), 'llmClient: ChatRequestOptions ganhou thinkingLevel (irmão do timeoutMs)');
  assert(/reasoning\?: string;/.test(llmSrc) && /reasoningTokens\?: number;/.test(llmSrc), 'llmClient: ChatResult ganhou reasoning + reasoningTokens (contrato t20×t21)');
  // [L1/EX1] a lib NOVA é 100% === explícito (zero "if (!"); nos arquivos
  // pré-existentes os guards de null/string são legítimos sem strict — o
  // gate booleano da t21 usa desigualdade explícita (medidos: 9/2 pré-t21)
  const tlvSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/thinkingLevels.ts'), 'utf8');
  assert(!/if \(!/.test(tlvSrc), 'L1: thinkingLevels.ts (100% t21) com zero "if (!" — discriminantes só com ===/!==');
  assert(llmSrc.includes('if (res.status !== 400) break;'), 'L1: gate de degradação com !== explícito (nunca !x)');
  assert((llmSrc.match(/=== true/g) || []).length >= 3, 'L1: comparações === true explícitas no parser/degradação');

  const rtSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/agentRuntime.ts'), 'utf8');
  assert(rtSrc.includes('onModelThought({ text: res.reasoning, tokens: res.reasoningTokens })'), 'runtime: onModelThought emite SÓ o medido (c1 — provenance)');
  assert(rtSrc.includes('temperature: 0.3, thinkingLevel }'), 'runtime: diretor passa thinkingLevel real na chamada');
  assert(rtSrc.includes('resetThinkingWarned();'), 'runtime: avisos re-armam por turno (1×/chave)');
  assert(rtSrc.includes('consumeThinkingNotice();'), 'runtime: consome a nota de degradação e loga no turno');
  assert(rtSrc.includes('const thinkingLevel = getEffectiveThinkingLevel(cfg.provider, cfg.modelName, cfg.customProviderId);'), 'runtime: sub-agentes herdam nível migrado por provider:model (decisão (b))');

  const accSrc = fs.readFileSync(path.join(repoRoot, 'src/components/harness/AgentCommandCenter.tsx'), 'utf8');
  // [onda2/F7a] ThinkingCard mora agora em acc-cards/ — needle re-ancorada na casa nova (comportamento intacto).
  const tcSrc = fs.readFileSync(path.join(repoRoot, 'src/components/harness/acc-cards/ThinkingCard.tsx'), 'utf8');
  assert(accSrc.includes('onModelThought: ({ text, tokens })'), 'UI: onModelThought ligado no turno (modelThoughts)');
  assert(tcSrc.includes("'aguardando o modelo… nível '") || tcSrc.includes('aguardando o modelo… nível'), 'UI: spinner honesto c1 presente (aguardando o modelo… nível X — casa nova acc-cards/ desde onda2/F7a)');
  assert(tcSrc.includes('Pensamento do modelo') === true || tcSrc.includes('<ThinkingBox') === true, 'UI: bloco próprio do pensamento do modelo no card (dois blocos: agente × modelo — via ThinkingBox — casa nova acc-cards/ desde onda2/F7a)');
  assert(!accSrc.includes("'Pensando…'"), 'UI: string mentirosa "Pensando…" morta no card (c2)');
  // zero setTimeout NOVO: llmClient inteiro = 0; agentRuntime mantém só os 2
  // do watchdog t11 (pré-existentes, medidos na base 1405475)
  assert(!/setTimeout/.test(llmSrc) === true, 'zero setTimeout em llmClient (t21 não adiciona timers)');
  assert((rtSrc.match(/setTimeout/g) || []).length === 2, 'agentRuntime: só os 2 setTimeout pré-existentes do watchdog t11 (zero novo)');

  /* ================================================================ */
  hr('C5 — MORTE VERIFICÁVEL DAS MENTIRAS (c2) + UI honesta');
  /* ================================================================ */

  // caminha por src/ lendo cada arquivo (rg caseiro determinístico)
  function readSrc(ext) {
    const out = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === 'node_modules' || e.name === '.next' || e.name.startsWith('.t2')) continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory() === true) walk(p);
        else if (e.name.endsWith(ext) === true) out.push(p);
      }
    };
    walk(path.join(repoRoot, 'src'));
    return out;
  }

  const legacyHits = [];
  for (const f of readSrc('.ts').concat(readSrc('.tsx'))) {
    const src = fs.readFileSync(f, 'utf8');
    const lines = src.split('\n');
    lines.forEach((l, i) => {
      if (/fast_action|balanced_director|deep_research/.test(l) === true) {
        legacyHits.push(path.relative(repoRoot, f) + ':' + (i + 1));
      }
    });
  }
  assert(legacyHits.length === 5, `c2: nomes antigos sobrevivem em EXATAMENTE 5 linhas (medição: ${legacyHits.length})`);
  assert(legacyHits.every((h) => h.startsWith('src/lib/agent/thinkingLevels.ts:')), 'c2: os 3 nomes antigos SÓ existem como DADOS do mapeamento one-shot N6 (spec §4.4) — zero de vida em UI/tipos');
  const tlvAll = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/thinkingLevels.ts'), 'utf8');
  const migrateBlock = tlvAll.slice(tlvAll.indexOf('migrateLegacyLevel'), tlvAll.indexOf('let migrationAttempted'));
  assert(migrateBlock.includes("'fast_action')") && migrateBlock.includes("'balanced_director'") && migrateBlock.includes("'deep_research'"), 'c2: os literais estão DENTRO da função de migração (mapeamento), não em valores vivos');

  // strings mentirosas das descrições antigas (D9) — morte total
  const lieStrings = ['Cria plano em 3 etapas', 'Calcula curva de retenção', 'O nível de reflexão define quantos passos', 'Ação Rápida', 'Diretor Criativo', 'Retenção & Análise', 'Raciocinando...'];
  for (const f of readSrc('.ts').concat(readSrc('.tsx'))) {
    const src = fs.readFileSync(f, 'utf8');
    for (const s of lieStrings) {
      if (src.includes(s) === true) failures.push(`c2: string mentirosa sobrevive: "${s}" em ${path.relative(repoRoot, f)}`);
    }
  }
  assert(failures.filter((f) => f.startsWith('c2: string mentirosa')).length === 0, 'c2: zero descrições falsas de nível (D9 morto)');

  // 'Pensando' sem provenance: zero como STRING JSX (só menções documentadas em comentário)
  const pensandoLive = [];
  for (const f of readSrc('.tsx')) {
    const src = fs.readFileSync(f, 'utf8');
    const lines = src.split('\n');
    lines.forEach((l, i) => {
      if (/'Pensando'/.test(l) === true || /'Pensando…'/.test(l) === true) {
        pensandoLive.push(path.relative(repoRoot, f) + ':' + (i + 1));
      }
    });
  }
  assert(pensandoLive.length === 0, "c2: zero 'Pensando' vivo em strings de exibição (só comentários que documentam a morte)");

  // campo thinkingLevel do master config: morte completa
  const typesSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/types.ts'), 'utf8');
  assert(typesSrc.includes("export type { ThinkingLevel } from './thinkingLevels';"), 'types.ts: ThinkingLevel re-exportado da lib única (4 valores reais)');
  assert(!typesSrc.includes("export type ThinkingLevel = 'fast_action'"), 'types.ts: o tipo mentiroso de 3 valores morreu');
  assert(!typesSrc.includes('  thinkingLevel: ThinkingLevel;'), 'types.ts: campo thinkingLevel do AIAgentMasterConfig morreu (decisão (c))');
  const routerSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/subAgentRouter.ts'), 'utf8');
  assert(!routerSrc.includes("thinkingLevel: 'balanced_director'"), 'subAgentRouter: default encenado balanced_director morto');
  const wizardSrc = fs.readFileSync(path.join(repoRoot, 'src/components/setup/ModelProvisioningWizard.tsx'), 'utf8');
  assert(!wizardSrc.includes('thinkingLevel:'), 'wizard: não escreve mais thinkingLevel no master config');

  // seletor honesto no ModelHubModal
  const mhubSrc = fs.readFileSync(path.join(repoRoot, 'src/components/agent/ModelHubModal.tsx'), 'utf8');
  assert(mhubSrc.includes('function ThinkingLevelSelector') && mhubSrc.includes('<ThinkingLevelSelector'), 'UI: seletor de nível real no tab Thinking (provider:model do diretor)');
  assert(mhubSrc.includes('setThinkingLevelPref('), 'UI: persistência por provider:model (pref única da lib)');
  assert(mhubSrc.includes('cap.levels[lv] === false') || mhubSrc.includes('cap.levels[t.id] === false'), 'UI: níveis sem suporte BLOQUEADOS na seleção (N0/N3 — nunca fingimos)');
  assert(mhubSrc.includes('não suportado'), 'UI: rótulo honesto "não suportado" na opção desabilitada');
  assert(mhubSrc.includes('mecanismo deste modelo'), 'UI: mecanismo NATIVO mostrado (o que de fato é enviado)');
  assert(mhubSrc.includes('controle por modelo') || mhubSrc.includes("mechanismLabel[cap.mechanism]"), 'UI: banner/label do mecanismo mapeado (deepseek = model_only)');

  // ThinkingBox: órfã da t22 ganhou consumidor REAL
  const tbSrc = fs.readFileSync(path.join(repoRoot, 'src/components/agent/ThinkingBox.tsx'), 'utf8');
  assert(tcSrc.includes('<ThinkingBox'), 'ThinkingBox: consumida pelo ThinkingCard (superfície única — spec §9 — casa nova acc-cards/ desde onda2/F7a)');
  assert(tbSrc.includes('aguardando o modelo'), 'ThinkingBox: espera honesta pré-1º-raciocínio (c1)');
  assert(tbSrc.includes('modelThoughts') && !tbSrc.includes('activeThoughts'), 'ThinkingBox: renderiza SÓ pensamento medido (N4 — activeThoughts sintético morto)');

  // status do nav: 'Pensando' substituído pelo honesto
  const navSrc = fs.readFileSync(path.join(repoRoot, 'src/components/harness/HarnessTopNav.tsx'), 'utf8');
  assert(navSrc.includes("'Agente trabalhando'"), "nav: status honesto 'Agente trabalhando' no lugar de 'Pensando'");

  /* ---------------- resumo ---------------- */
  hr(`RESULTADO — ${checks - failures.length}/${checks} asserções`);
  if (failures.length > 0) {
    console.log('FALHAS:');
    failures.forEach((f) => console.log(`  ✗ ${f}`));
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(failures.length > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error('[t21-verify] ERRO FATAL:', e);
  process.exit(1);
});
