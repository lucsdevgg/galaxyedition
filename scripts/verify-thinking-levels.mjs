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
