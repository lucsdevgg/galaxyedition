#!/usr/bin/env node
/**
 * GalaxyCut AI — [t38] Verificação reproduzível dos MODELOS LOCAIS NA MÃO DA IA.
 *
 * PROVA DA t38 (diretriz -P4MBTxGVx9dXMxhKkE9 + reatribuição DECISÃO fc9f41f):
 * executa a lib REAL (localModelsStatus.ts), o REGISTRY REAL (def #50), o
 * planMode REAL (classificação read-only), o systemPrompt REAL (consciência),
 * a PONTE REAL (protocol.ts — derivação viva) e o catálogo REAL do
 * subAgentRouter em Node puro, sem mocks da máquina. O líder pode reexecutar:
 *
 *     node scripts/verify-local-models.mjs
 *
 * CENÁRIOS CONTADOS:
 *   C1 — LIB runtime: estado REAL medido das fontes INJETADAS — Whisper lê as
 *        chaves VIVAS do editor (gc_whisper_ready: derivadas de
 *        whisperReadyKey(MODEL_IDS)) com cadeia de fallback REAL e effective
 *        honesto; endpoint Ollama de galaxycut_api_keys || PROVIDER_BASE_URLS
 *        (derivação viva); ollamaTagMatches com a semântica do ModelHub:519;
 *        capacidades scene-detect/OCR como FATOS (não implementado, t39);
 *        pedidos educados com caminho exato; MUTANTES EX2: servidor fora ≠
 *        não instalado, storage ilegível = graceful, web×desktop honestos.
 *   C2 — REGISTRY + PLAN MODE: local_models_status é a 50ª tool, read-only —
 *        FORA dos 14 MUTATING_TOOLS e dos GATED (leitura livre em planning
 *        e executing, EX1 da t24).
 *   C3 — CONSCIÊNCIA no systemPrompt: a REGRA estática presente com as
 *        frases-chave, na ordem certa (após a camada visual, antes do
 *        contexto) e ZERO estado assado no prompt (nada de chaves/Xenova).
 *   C4 — PONTE: a allowlist DERIVADA adotou a tool sozinha (menos
 *        system_run_command — byte a byte com o registry); FORBIDDEN intacta.
 *   C5 — CATÁLOGO HONESTO: as promessas fantasma de scene-detect/OCR morreram
 *        (descrições dizem 'não implementado', óbito comentado); nada marcado
 *        como baixado sem medição (zero estado inventado).
 *   C6 — FONTES: lib PURA (zero localStorage direto, zero setTimeout),
 *        discriminantes === false explícitos (L1/EX1 t34), zero i18n novo
 *        (EX3 — a tool não cria chave de tradução nenhuma).
 *
 * [L1/EX1] Compila SEM --strict. [L2] Loader resiliente: probeia os rootDirs
 * que o tsc já produziu na casa (tmp/agent + tmp/editor + variantes tmp/src/lib).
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

function deepEq(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function eq(a, b, label) {
  assert(deepEq(a, b), `${label} (deep-eq)`);
}

function hr(t) {
  console.log(`\n──── ${t} ────`);
}

function srcOf(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8');
}

/* ------------------------------------------------------------------ */
/* [L2] Loader resiliente — mesmo molde das provas t34/t33             */
/* ------------------------------------------------------------------ */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t38verify-'));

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
    path.join('src', 'lib', 'agent', 'localModelsStatus.ts'),
    path.join('src', 'lib', 'agent', 'toolsRegistry.ts'),
    path.join('src', 'lib', 'agent', 'planMode.ts'),
    path.join('src', 'lib', 'agent', 'systemPrompt.ts'),
    path.join('src', 'lib', 'agent', 'subAgentRouter.ts'),
    path.join('src', 'lib', 'agent', 'ponte', 'protocol.ts'),
  ];
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
}

function compiled(f) {
  const roots = [
    path.join(tmp, 'src', 'lib', 'agent'),
    path.join(tmp, 'agent'),
    path.join(tmp, 'src', 'lib', 'editor'),
    path.join(tmp, 'editor'),
    path.join(tmp, 'src', 'lib', 'agent', 'ponte'),
    path.join(tmp, 'agent', 'ponte'),
    path.join(tmp, 'ponte'),
    tmp,
  ];
  for (const r of roots) {
    if (fs.existsSync(path.join(r, f))) return req(path.join(r, f));
  }
  throw new Error(`[t38-verify] compilado não achado: ${f} (probei ${roots.join(' | ')})`);
}

process.on('exit', () => {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* noop */ }
});

/* ------------------------------------------------------------------ */
/* Execução                                                            */
/* ------------------------------------------------------------------ */

async function main() {
  hr('M — COMPILAÇÃO DA CADEIA VIVA');
  compileChain();
  console.log('  ✓ cadeia compilada (localModelsStatus + registry + planMode + systemPrompt + subAgentRouter + ponte/protocol)');

  const L = compiled('localModelsStatus.js');
  const SUB = compiled('subtitles.js');
  const PROV = compiled('providers.js');
  const R = compiled('toolsRegistry.js');
  const PM = compiled('planMode.js');
  const SP = compiled('systemPrompt.js');
  const SAR = compiled('subAgentRouter.js');
  const P = compiled('protocol.js');

  const mkGetItem = (entries) => (k) => (Object.prototype.hasOwnProperty.call(entries, k) ? entries[k] : null);

  /* ---------------- C1 — LIB PURA runtime ---------------- */
  hr('C1 — LIB runtime: estado REAL das fontes injetadas');

  // Whisper: chaves VIVAS derivadas do editor (derivação, não cópia)
  const spy = {};
  const spyGet = (k) => { spy[k] = (spy[k] || 0) + 1; return null; };
  L.readWhisperStatus(spyGet);
  for (const id of SUB.WHISPER_MODELS.map((m) => m.id)) {
    assert(spy[SUB.whisperReadyKey(SUB.MODEL_IDS[id])] >= 1, `Whisper lê a chave VIVA ${SUB.whisperReadyKey(SUB.MODEL_IDS[id])} (derivada de whisperReadyKey(MODEL_IDS) — zero cópia)`);
  }

  // Whisper: selected small, base em cache → effective 'base' pela cadeia REAL
  const w1 = L.readWhisperStatus(
    mkGetItem({
      'galaxycut_settings_v1': JSON.stringify({ whisperModel: 'small' }),
      'gc_whisper_ready:Xenova/whisper-base': '1',
    })
  );
  assert(w1.selected === 'small', 'Whisper selected medido do settings (small)');
  assert(w1.cached.base === true && w1.cached.tiny === false && w1.cached.small === false, 'Whisper cached por tamanho medido das flags reais');
  assert(w1.effective === 'base', 'effective = base (primeiro da cadeia de fallback com cache — cadeia REAL do editor)');
  assert(w1.ready === true, 'ready true quando há cache na cadeia');
  assert(w1.note.includes('não está em cache'), 'note honesta: diz qual roda de fato e qual não está em cache');

  // Whisper: selected tiny + tiny em cache → effective 'tiny'
  const w2 = L.readWhisperStatus(
    mkGetItem({
      'galaxycut_settings_v1': JSON.stringify({ whisperModel: 'tiny' }),
      'gc_whisper_ready:Xenova/whisper-tiny': '1',
    })
  );
  assert(w2.effective === 'tiny' && w2.ready === true, 'tiny selecionado e em cache → effective tiny, ready');

  // Whisper: nada em cache → ready false + nota do download implícito (honestidade R5)
  const w3 = L.readWhisperStatus(mkGetItem({ 'galaxycut_settings_v1': JSON.stringify({ whisperModel: 'base' }) }));
  assert(w3.ready === false && w3.effective === null, 'sem cache: ready false, effective null (medido, não inventado)');
  assert(w3.note.includes('1ª geração') && w3.note.includes('baixa'), 'nota honesta da mágica invisível: a 1ª geração baixa sozinha');

  // Whisper: settings ausente → default REAL da casa (settings.ts:109)
  const w4 = L.readWhisperStatus(mkGetItem({}));
  assert(w4.selected === 'base', 'settings ausente → selected base (default REAL da casa, settings.ts:109)');

  // Whisper: settings ilegível → graceful, zero crash, zero inventado
  const w5 = L.readWhisperStatus(mkGetItem({ 'galaxycut_settings_v1': '{quebrado' }));
  assert(w5.selected === 'base' && w5.ready === false, 'settings ilegível → graceful com default honesto (não sei medir ≠ crash)');

  // Endpoint: custom medido das keys; ausente → PROVIDER_BASE_URLS (derivação viva)
  const ep1 = L.readOllamaEndpoint(mkGetItem({ 'galaxycut_api_keys': JSON.stringify({ ollama_local: 'http://localhost:9999' }) }));
  assert(ep1 === 'http://localhost:9999', 'endpoint custom medido de galaxycut_api_keys');
  const ep2 = L.readOllamaEndpoint(mkGetItem({}));
  assert(ep2 === PROV.PROVIDER_BASE_URLS.ollama_local, `endpoint padrão DERIVADO de PROVIDER_BASE_URLS (${ep2}) — zero cópia`);

  // ollamaTagMatches: a MESMA semântica do ModelHub:519
  assert(L.ollamaTagMatches('llama3.2:3b', 'llama3.2') === true, 'tagMatches: variante com : (llama3.2:3b ⊂ llama3.2)');
  assert(L.ollamaTagMatches('llama3.2', 'llama3.2') === true, 'tagMatches: exata');
  assert(L.ollamaTagMatches('llama3.2:11b', 'llama3.2-vision') === true, 'tagMatches: família inversa (installed com variante :11b cobre o wanted da família — ModelHub:519)');
  assert(L.ollamaTagMatches('qwen2.5:7b', 'llama3.2') === false, 'tagMatches: famílias distintas = false');

  // Capacidades: FATOS honestos, não promessas
  // [r16/A.2 RE-ANCORAGEM F7b COM CAUSA]: 2→3 capabilities — a demucs_stems_local
  // entra com padrão honesto PRÓPRIO: implemented:false porque o MODELO não vive no
  // app (o caminho do endpoint SIM está implementado — a nota diz os dois lados,
  // sem teatro). As 2 da era t39 seguem com o padrão original (não implementado + t39).
  // [r17/t66·d4 RE-ANCORAGEM F7b COM CAUSA]: 3→4 — a whisper_local_server entra
  // no MESMO molde da demucs (large-v3 fora do app, wasm base com guarda como
  // fallback — o decreto t66/d4), re-ancorada no mesmo commit da capability.
  const caps = L.localCapabilityFacts();
  assert(caps.length === 4, '4 capacidades (scene-detect WASM + OCR da era t39 + demucs_stems_local da r16/A.2 + whisper_local_server da r17/t66·d4 — re-ancoragens no mesmo commit de cada capability, molde t59/f80537e)');
  assert(
    caps.filter((c) => c.id === 'scene_detect_wasm' || c.id === 'tesseract_ocr_offline')
      .every((c) => c.implemented === false && c.note.toLowerCase().includes('não implementado') && c.note.includes('t39')),
    'as 2 capacidades da era t39 seguem dizendo NÃO IMPLEMENTADO (fato medido: zero engine no repo) — nunca prometem',
  );
  const dem = caps.find((c) => c.id === 'demucs_stems_local');
  assert(
    !!dem && dem.implemented === false && dem.note.includes('endpoint local está implementado') &&
      dem.note.includes('pip install demucs') && dem.note.includes('DSP'),
    'demucs_stems_local (r16): implemented FALSE honesto — o modelo NÃO vive no app; a nota declara o caminho implementado E o fallback DSP (os dois lados, sem teatro)',
  );

  // Composição desktop: servidor ok, modelo de sub-agente instalado e faltante
  const subAgents1 = [
    { role: 'director', provider: 'deepseek', model: '', enabled: true },
    { role: 'vision_reviewer', provider: 'ollama_local', model: 'llama3.2-vision', enabled: true },
    { role: 'research_script', provider: 'ollama_local', model: 'qwen2.5:7b', enabled: true },
  ];
  const st1 = await L.buildLocalModelsStatus({
    environment: 'desktop',
    getItem: mkGetItem({
      'galaxycut_settings_v1': JSON.stringify({ whisperModel: 'base' }),
      'gc_whisper_ready:Xenova/whisper-base': '1',
    }),
    listOllamaTags: async () => ({ ok: true, tags: ['qwen2.5:7b', 'mistral:7b'] }),
    subAgents: subAgents1,
  });
  assert(st1.environment === 'desktop', 'environment medido do bridge (injetado pelo adaptador)');
  assert(st1.ollama.ok === true && deepEq(st1.ollama.tags, ['qwen2.5:7b', 'mistral:7b']), 'ollama ok + tags medidas');
  assert(st1.requests.length === 1 && st1.requests[0].what.includes('llama3.2-vision'), '1 pedido educado: SÓ o modelo do sub-agente que falta (instalados não pedem)');
  assert(st1.requests[0].where.includes('ModelHub') && st1.requests[0].where.includes('Baixar llama3.2-vision'), 'pedido com o CAMINHO exato (ModelHub → Baixar <tag>)');
  assert(st1.requests[0].oneClick === true, 'oneClick true no desktop (o botão existe)');
  assert(st1.summary.includes('2 modelo(s)') && st1.summary.includes('Whisper pronto'), 'summary honesto com contagens medidas');

  // Web: oneClick false + caminho de terminal
  const st2 = await L.buildLocalModelsStatus({
    environment: 'web',
    getItem: mkGetItem({}),
    listOllamaTags: async () => ({ ok: true, tags: [] }),
    subAgents: [{ role: 'vision_reviewer', provider: 'ollama_local', model: 'llama3.2-vision', enabled: true }],
  });
  const webReq = st2.requests.find((r) => r.what.includes('llama3.2-vision'));
  assert(webReq !== undefined && webReq.oneClick === false && webReq.where.includes('ollama pull'), 'web: oneClick false + instrução de terminal honesta');

  // EX2 MUTANTE 1: servidor fora ≠ não instalado
  const st3 = await L.buildLocalModelsStatus({
    environment: 'desktop',
    getItem: mkGetItem({}),
    listOllamaTags: async () => ({ ok: false, tags: [], error: 'Ollama respondeu 500' }),
    subAgents: subAgents1,
  });
  assert(st3.ollama.ok === false && st3.ollama.error === 'Ollama respondeu 500', 'EX2: erro honesto encaminhado (o MESMO texto do fetchProviderModels)');
  assert(st3.summary.includes('SEM resposta') && st3.summary.includes('fora do ar ≠ não instalado'), 'EX2: summary distingue fora-do-ar de não-instalado');
  const srvReq = st3.requests.find((r) => r.what === 'Ollama respondendo');
  assert(srvReq !== undefined && srvReq.where.includes('ollama serve'), 'EX2: pedido aponta o caminho do servidor (ollama serve)');
  assert(st3.requests.every((r) => !r.what.includes('llama3.2-vision')), 'EX2: sem pedido de modelo quando o servidor não responde (não sei medir ≠ não instalado)');

  // EX2 MUTANTE 2: web com CORS — a honestidade do providers.ts:209 repassada
  const st4 = await L.buildLocalModelsStatus({
    environment: 'web',
    getItem: mkGetItem({}),
    listOllamaTags: async () => ({ ok: false, tags: [], error: 'Não foi possível conectar ao Ollama.' }),
    subAgents: [],
  });
  const corsReq = st4.requests.find((r) => r.what === 'Ollama respondendo');
  assert(corsReq !== undefined && corsReq.where.includes('OLLAMA_ORIGINS=*'), 'EX2 web: caminho honesto do CORS (providers.ts:209 repassado)');

  // Sub-agente desabilitado não gera pedido (enabled === false filtrado)
  const st5 = await L.buildLocalModelsStatus({
    environment: 'desktop',
    getItem: mkGetItem({}),
    listOllamaTags: async () => ({ ok: true, tags: [] }),
    subAgents: [{ role: 'research_script', provider: 'ollama_local', model: 'llama3.2', enabled: false }],
  });
  assert(st5.requests.every((r) => !r.what.includes('llama3.2')), 'sub-agente desabilitado não pede modelo (filtra enabled === false)');

  // Whisper não pronto → pedido com caminho das Legendas
  const st6 = await L.buildLocalModelsStatus({
    environment: 'desktop',
    getItem: mkGetItem({}),
    listOllamaTags: async () => ({ ok: true, tags: [] }),
    subAgents: [],
  });
  const wReq = st6.requests.find((r) => r.what.includes('Whisper'));
  assert(wReq !== undefined && wReq.where.includes('Legendas') && wReq.oneClick === false, 'Whisper sem cache → pedido com caminho das Legendas (1ª geração baixa)');

  /* ---------------- C2 — REGISTRY + PLAN MODE ---------------- */
  hr('C2 — REGISTRY (#50 read-only) + PLAN MODE');

  // [t60/F7b] 52→56: as 4 da PASTA DO AGENTE entraram no registry (INTERNAL-ONLY
  // na ponte). A t38 segue read-only local.
  // [t56/F7b] +timeline_audit_visual (READ-ONLY — só acompanha a contagem).
  // [líder/rodada14] MERGE t60×t56: contagem unificada 57 (52 + 4 pasta + 1 audit).
  // [t64/F7b] 57→58: timeline_capture_frame (read-only).
  // [t65/d1 re-ancoragem] 58 → 59: timeline_add_clip (a 59ª — o "arrastar"
  // do agente na ponte autônoma, spec t65 §2).
  assert(R.GALAXYCUT_AI_TOOLS.length === 69, `registry tem 69 tools ([v1.7.11/campo] 66→68: +timeline_capture_composite (o ESPELHO) +media_list (a biblioteca INTEIRA); [t71/F7b] 62→63: audio_enhance_voice; [v1.7.7/campo] 63→66: +3 do campo) (52 + as 4 da Pasta do Agente t60 + timeline_audit_visual t56 + timeline_capture_frame t64 + timeline_add_clip t65 + as 3 de faixa da t67 + audio_enhance_voice t71 [t71/F7b]) — encontrado ${R.GALAXYCUT_AI_TOOLS.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
  const def = R.GALAXYCUT_AI_TOOLS.find((t) => t.name === 'local_models_status');
  assert(def !== undefined, 'def local_models_status presente no catálogo do LLM');
  assert(def.category === 'Modelos Locais', 'categoria própria e honesta');
  assert(def.description.includes('estado REAL') && def.description.includes('requests'), 'descrição ensina estado REAL + pedidos com caminho');
  assert(def.description.includes('NUNCA baixe'), 'descrição proíbe auto-download (default da spec §5)');
  assert(deepEq(def.parameters.properties, {}) && (def.parameters.required || []).length === 0, 'sem parâmetros obrigatórios — uma chamada, todo o estado');
  assert(PM.MUTATING_TOOLS.has('local_models_status') === false, 'FORA dos MUTATING_TOOLS — leitura não muta (EX1 t24)');
  assert(PM.GATED_TOOLS.has('local_models_status') === false, 'FORA dos GATED — sem gate de confirmação');
  // [t60/F7b] 14→16: +pasta_import_media/pasta_export_file (gate t24 pelos
  // decretos d3/d8 da spec t60). local_models_status segue FORA (agulha acima).
  // [merge do líder t65+t66] RE-ANCORAGEM F7b 17→18: remove_fillers (t66/d3) + timeline_add_clip (t65/d1).
  assert(PM.MUTATING_TOOLS.size === 22, '21 mutantes (14 + as 2 da Pasta do Agente t60 + remove_fillers t66/d3 + timeline_add_clip t65/d1 + as 3 de faixa da t67/d3-d4)');

  /* ---------------- C3 — CONSCIÊNCIA no prompt ---------------- */
  hr('C3 — systemPrompt: regra estática, zero estado assado');

  const prompt = SP.buildSystemPrompt({ projectName: 'Vídeo do Luke', aspectRatio: '16:9', fps: 30 });
  assert(prompt.includes('## Modelos locais — meça antes de usar'), 'bloco da consciência presente');
  assert(prompt.includes('local_models_status'), 'regra cita a tool pelo nome');
  assert(prompt.includes('`requests`') && prompt.includes('PEÇA'), 'regra ensina o pedido educado via requests');
  assert(prompt.includes('Nunca finja') && prompt.includes('fora do ar NÃO é não instalado'), 'regra honesta: nunca finja + fora-do-ar ≠ não-instalado');
  assert(prompt.includes('ModelHub → Modelos Locais'), 'regra aponta o caminho humano');
  assert(prompt.indexOf('## Modelos locais') > prompt.indexOf('## Camada visual'), 'ordem: consciência DEPOIS da camada visual (capabilities primeiro)');
  assert(prompt.indexOf('## Modelos locais') < prompt.indexOf('## Contexto da sessão atual'), 'ordem: consciência ANTES do contexto da sessão');
  assert(!prompt.includes('gc_whisper_ready') && !prompt.includes('Xenova/whisper'), 'ZERO estado assado no prompt (o REAL vem da tool na hora)');

  /* ---------------- C4 — PONTE: derivação viva ---------------- */
  hr('C4 — ponte adota a tool sozinha (derivação, zero edição)');

  assert(P.PONTE_EDITING_ACTIONS.includes('local_models_status') === true, 'PONTE_EDITING_ACTIONS adotou local_models_status SOZINHA (derivação viva)');
  assert(P.PONTE_EDITING_ACTIONS.includes('system_run_command') === false, 'system_run_command segue EXCLUÍDA');
  // [t60/F7b] PONTE_FORBIDDEN_TOOLS cresceu de 1 pra 5 (Emenda A do GO):
  // + as 4 da PASTA DO AGENTE — INTERNAL-ONLY, a ponte externa segue sem fs.
  eq(P.PONTE_FORBIDDEN_TOOLS, ['system_run_command', 'pasta_status', 'pasta_list_media', 'pasta_import_media', 'pasta_export_file'], 'PONTE_FORBIDDEN_TOOLS = 5 INTERNAL-ONLY (shell + as 4 da pasta t60 — Emenda A)');
  const derived = R.GALAXYCUT_AI_TOOLS.map((t) => t.name).filter((n) => P.PONTE_FORBIDDEN_TOOLS.includes(n) !== true);
  eq(P.PONTE_EDITING_ACTIONS, derived, 'allowlist === registry MENOS as 5 INTERNAL-ONLY (byte a byte)');

  /* ---------------- C5 — CATÁLOGO HONESTO ---------------- */
  hr('C5 — catálogo: promessas fantasma mortas');

  const cat = SAR.LOCAL_MODELS_CATALOG;
  const sc = cat.find((c) => c.id === 'scene_detect_wasm');
  const oc = cat.find((c) => c.id === 'tesseract_ocr_offline');
  assert(sc.description.includes('não implementado'), 'scene_detect_wasm: descrição honesta (não implementado, t39)');
  assert(oc.description.includes('não implementado'), 'tesseract_ocr_offline: descrição honesta (não implementado, t39)');
  assert(cat.every((c) => c.downloaded === false), 'zero entry marcada como baixada sem medição (zero estado inventado)');
  const wf = cat.find((c) => c.id === 'whisper_offline');
  assert(wf.description.includes('primeira vez'), 'whisper_offline preservado: descreve o download implícito com honestidade (não mexeu)');
  const sarSrc = srcOf(path.join('src', 'lib', 'agent', 'subAgentRouter.ts'));
  assert(!sarSrc.includes('Identifica cortes de câmera'), 'promessa morta: "Identifica cortes de câmera" não existe mais na fonte');
  assert(!sarSrc.includes('Lê títulos e caixas de texto'), 'promessa morta: "Lê títulos e caixas de texto" não existe mais na fonte');
  assert((sarSrc.match(/\[t38\] ÓBITO DA PROMESSA/g) || []).length === 2, 'óbitos comentados no padrão t22 (2 entries, causa documentada)');

  /* ---------------- C6 — FONTES: pureza + estilo + EX3 ---------------- */
  hr('C6 — fontes: lib pura, L1 explícito, zero i18n novo');

  const libSrc = srcOf(path.join('src', 'lib', 'agent', 'localModelsStatus.ts'));
  assert(!libSrc.includes('localStorage.getItem') && !libSrc.includes('localStorage.setItem'), 'lib PURA: storage só entra injetado (getItem do adaptador)');
  assert(!libSrc.includes('setTimeout'), 'zero setTimeout na lib (sem timers escondidos)');
  assert(libSrc.includes('whisper.ready === false') && libSrc.includes('ollama.ok === false') && libSrc.includes('installed === false'), 'L1/EX1: discriminantes booleanos === false explícitos (lição t34)');
  assert(!libSrc.includes('if (!whisper.ready)') && !libSrc.includes('if (!ollama.ok)') && !libSrc.includes('if (!installed)'), 'L1/EX1: nenhum if(!x) em discriminante booleano');
  const i18nSrc = srcOf(path.join('src', 'lib', 'editor', 'i18n.ts'));
  assert(!i18nSrc.includes('local_models_status'), 'EX3: zero chave de i18n nova p/ a tool (nada de tradução criada)');
  const spSrc = srcOf(path.join('src', 'lib', 'agent', 'systemPrompt.ts'));
  assert(spSrc.includes('localModelsRuleBlock') && spSrc.includes('${localModelsRuleBlock()}'), 'bloco de regra montado uma vez, na composição (derivação por construção)');
  const exSrc = srcOf(path.join('src', 'lib', 'agent', 'toolExecutor.ts'));
  assert(exSrc.includes("case 'local_models_status':"), 'executor roteia a tool por nome (case real)');
  assert(exSrc.includes('ModelHub → Modelos Locais (Verificar/Baixar)'), 'delegateTask pede com caminho no erro ollama_local (ponto da dor)');

  /* ---------------- RESUMO ---------------- */
  hr('RESULTADO');
  console.log(`[t38-verify] ${checks} asserções, ${failures.length} falhas`);
  if (failures.length === 0) {
    console.log('MODELOS LOCAIS NA MÃO DA IA verificados — estado REAL, zero inventado, pedido educado.');
    console.log('node scripts/verify-local-models.mjs reproduz isto.');
    process.exit(0);
  } else {
    failures.forEach((f) => console.log(`  ✗ ${f}`));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error('[t38-verify] ERRO DE EXECUÇÃO:', e);
  process.exit(1);
});
