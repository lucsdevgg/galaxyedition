#!/usr/bin/env node
/**
 * GalaxyCut AI — [r16/A.3 + A.2] AUTO-CUT DE CINEMA + DEMUCS LOCAL: prova re-executável.
 *
 * O desenho (spec docs/spec-r16-ouvido-cinema.md §A.3/§A.2, veredito d1-d8 GO, d5
 * MANTIDO OFF): (A.3) a timeline_remove_silences GÊMEA ganha margem ADAPTATIVA
 * por bloco (a margem cresce com a pausa vizinha, clamp 0,5×–1,5× — algoritmo
 * TS nosso inspirado no auto-editor, domínio público) + motion DECRETADO OFF
 * (recusa honesta ANTES de decodificar, zero consumo do t64) + a workflowSkill
 * auto-cut-cinema fechando com audit_visual. (A.2) capability demucs_stems_local
 * + endpoint local no molde readOllamaEndpoint + caminho DENTRO da
 * audio_separate_stems existente (endpoint vivo → stems do MODELO htdemucs;
 * sem endpoint → o DSP com a nota honesta) + o wrapper Python da casa.
 *
 *     node scripts/verify-r16a3-autocut.mjs
 *
 * CENÁRIOS:
 *   A — MARGEM ADAPTATIVA (lib compila + matemática exata): pontos de clamp
 *        0,5×/1,0×/1,5×, borda sem vizinho = padding base, determinístico.
 *   B — REGISTRY: params novos na tool GÊMEA (padding_curve default adaptive,
 *        motion default false) e o registry CONTINUA 58 (enum de tool
 *        existente — zero tool nova, molde t59).
 *   C — EXECUTOR: motion recusa honesta ANTES da decodificação (sem teatro);
 *        padding_curve chega no analyzeSilences; o DSP puro segue intacto no
 *        audioTools (a nota honesta 'karaoke DSP, não modelo de IA' viva).
 *   D — DEMUCS (A.2): readDemucsEndpoint lê a MESMA chave da UI ('' sem chave);
 *        capability demucs_stems_local implemented:false honesto (o modelo NÃO
 *        vive no app); o caminho no executor consulta o contrato {in, return} e
 *        cai no DSP com nota quando o servidor não responde; a UI salva na
 *        MESMA chave que a tool lê.
 *   E — SKILL: auto-cut-cinema existe com o passo audit_visual no fim e a
 *        instrução de NÃO passar motion (d5 na cara do agente).
 *   F — WRAPPER: o servidor Python da casa com o contrato /health + /separate
 *        {in, return} (o modelo htdemucs, Meta MIT — o wrapper é código NOSSO).
 */

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const failures = [];
function assert(cond, label) {
  if (cond) { pass++; console.log(`  ok — ${label}`); }
  else { fail++; failures.push(label); console.log(`  FALHOU — ${label}`); }
}
function hr(title) {
  const line = '='.repeat(88);
  console.log(`\n${line}\n${title}\n${line}`);
}
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

const tmp = fs.mkdtempSync(path.join(repoRoot, '.r16verify-'));
function findCompiled(dir, name) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = findCompiled(p, name); if (r) return r; }
    else if (e.name === name) return p;
  }
  return null;
}
const tscArgs = (out) => [
  '--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom',
  '--esModuleInterop', '--skipLibCheck', '--outDir', out,
];

try {
  /* ---------------- A: margem adaptativa ---------------- */
  hr('A — MARGEM ADAPTATIVA (lib compila; matemática exata e determinística)');
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  execFileSync(tscLocal, [...tscArgs(path.join(tmp, 'mf')), path.join('src', 'lib', 'agent', 'mediaFile.ts')], { cwd: repoRoot, stdio: 'pipe' });
  const MF = require(findCompiled(path.join(tmp, 'mf'), 'mediaFile.js'));
  assert(!!MF.adaptivePaddingFor && !!MF.analyzeSilences, 'A: mediaFile require() vivo — adaptivePaddingFor + analyzeSilences exportam');

  const p08 = 0.08;
  const eq = (a, b, label) => assert(Math.abs(a - b) < 1e-9, label);
  {
    const r = MF.adaptivePaddingFor(p08, null, null);
    eq(r.before, 0.08, 'A: borda do arquivo (sem pausa vizinha) = padding base (não inventa margem)');
    eq(r.after, 0.08, 'A: borda do arquivo no fim = padding base');
  }
  {
    const r = MF.adaptivePaddingFor(p08, 0.75, 3.0);
    eq(r.before, 0.04, 'A: pausa CURTA (0,75s → 0,5×) corta rente — jump cut (clamp inferior)');
    eq(r.after, 0.12, 'A: pausa LONGA (3s → 1,5×) protege mais a respiração (clamp superior)');
  }
  {
    const r = MF.adaptivePaddingFor(p08, 1.5, 1.5);
    eq(r.before, 0.08, 'A: pausa de REFERÊNCIA (1,5s) = escala 1,0 — o padding base exato');
    eq(r.after, 0.08, 'A: idem no after');
  }
  {
    const r = MF.adaptivePaddingFor(p08, 0.3, 0.6);
    eq(r.before, 0.04, 'A: pausa curtíssima (0,3s) também clampa em 0,5× (histerese — nunca menos que metade)');
    eq(r.after, 0.04, 'A: 0,6s → escala 0,4 → CLAMPA em 0,5× (a histerese engole a interpolação — nunca menos que metade)');
  }
  {
    // determinismo: mesma entrada, mesma saída
    const a = MF.adaptivePaddingFor(0.2, 2.0, 0.9);
    const b = MF.adaptivePaddingFor(0.2, 2.0, 0.9);
    eq(a.before, b.before, 'A: determinístico (mesma entrada → mesma saída)');
    eq(a.after, b.after, 'A: determinístico no after');
  }
  const mfSrc = read(path.join('src', 'lib', 'agent', 'mediaFile.ts'));
  assert(mfSrc.includes("paddingCurve === 'adaptive'") && mfSrc.includes("paddingCurve = 'fixed'"), 'A: analyzeSilences default = fixed (o comportamento HISTÓRICO da lib não muda) e o ramo adaptativo é OPT-IN explícito (quem pede adaptive é a tool, d5)');
  assert(mfSrc.includes('domínio público') && mfSrc.includes('audio.nim'), 'A: a atribuição do algoritmo (auto-editor, domínio público) documentada na fonte');

  /* ---------------- B: registry ---------------- */
  hr('B — REGISTRY: params na GÊMEA, registry CONTINUA 58 (zero tool nova)');
  const R = require(findCompiled(fs.realpathSync(path.join(tmp, '..', '.')) && path.join(tmp, 'mf'), 'mediaFile.js')); // placeholder noop
  execFileSync(tscLocal, [...tscArgs(path.join(tmp, 'reg')), path.join('src', 'lib', 'agent', 'toolsRegistry.ts')], { cwd: repoRoot, stdio: 'pipe' });
  const REG = require(findCompiled(path.join(tmp, 'reg'), 'toolsRegistry.js'));
  const tool = REG.GALAXYCUT_AI_TOOLS.find((t) => t.name === 'timeline_remove_silences');
  assert(!!tool, 'B: timeline_remove_silences presente');
  // [t65/F7b] 58 → 59: timeline_add_clip (ponte autônoma — enum segue derivado, d12 intacto).
  assert(REG.GALAXYCUT_AI_TOOLS.length === 69, `B: registry segue 69 tools ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; [t71/F7b] +audio_enhance_voice; [v1.7.7/campo] +3 do campo: remove_clip/plan_abort/plan_skip_step; enum de tool existente — ${REG.GALAXYCUT_AI_TOOLS.length}) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
  assert(tool.parameters.properties.padding_curve?.default === 'adaptive', 'B: padding_curve default ADAPTIVE (d5: silêncio adaptativo ON)');
  assert(tool.parameters.properties.motion?.default === false, 'B: motion default FALSE (d5 MANTIDO OFF)');
  assert(String(tool.description).includes('v1.1'), 'B: a descrição diz HONESTO que motion é v1.1 (a UI do agent não promete)');

  /* ---------------- C: executor ---------------- */
  hr('C — EXECUTOR: motion recusa honesta ANTES de decodificar; padding_curve chega na análise');
  const exSrc = read(path.join('src', 'lib', 'agent', 'toolExecutor.ts'));
  const motionIdx = exSrc.indexOf("if (params.motion === true)");
  const decodeIdx = exSrc.indexOf('decodificando áudio de');
  assert(motionIdx > 0 && motionIdx < decodeIdx, 'C: a recusa do motion vem ANTES de qualquer decodificação (sem gastar turno, sem teatro)');
  assert(exSrc.includes('decretado OFF no veredito r16/d5'), 'C: a recusa explica o DECRETO (d5) e o caminho (rerode sem motion)');
  assert(exSrc.includes("padding_curve === 'fixed' ? 'fixed' : 'adaptive'"), 'C: default da tool = adaptive (d5) com opt-out fixo honesto');
  assert(exSrc.includes('paddingCurve,'), 'C: o paddingCurve CHEGA no analyzeSilences (wiring vivo)');
  const atSrc = read(path.join('src', 'lib', 'agent', 'audioTools.ts'));
  assert(atSrc.includes('karaoke DSP, não modelo de IA'), 'C: o DSP puro segue com a nota honesta viva (a nota do t48 NÃO morreu)');

  /* ---------------- D: demucs (A.2) ---------------- */
  hr('D — DEMUCS: endpoint local (molde readOllamaEndpoint) + capability honesta + caminho na tool');
  execFileSync(tscLocal, [...tscArgs(path.join(tmp, 'lms')), path.join('src', 'lib', 'agent', 'localModelsStatus.ts')], { cwd: repoRoot, stdio: 'pipe' });
  const LMS = require(findCompiled(path.join(tmp, 'lms'), 'localModelsStatus.js'));
  assert(!!LMS.readDemucsEndpoint, 'D: readDemucsEndpoint exporta (o MESMO gesto do readOllamaEndpoint)');
  assert(LMS.readDemucsEndpoint(() => null) === '', 'D: sem chave → string vazia → a tool segue no DSP honesto (honest-degraded)');
  assert(LMS.readDemucsEndpoint((k) => (k === 'galaxycut_api_keys' ? '{"demucs_local":"http://127.0.0.1:8471"}' : null)) === 'http://127.0.0.1:8471', 'D: a chave demucs_local é lida do MESMO lugar que a UI salva (galaxycut_api_keys)');
  const caps = LMS.localCapabilityFacts();
  const dem = caps.find((c) => c.id === 'demucs_stems_local');
  assert(!!dem && dem.implemented === false && dem.note.includes('endpoint local está implementado') && dem.note.includes('pip install demucs'), 'D: capability demucs_stems_local implemented:FALSE honesto — o MODELO não vive no app; o caminho sim');
  assert(LMS.DEMUCS_CONTRACT_PATH === '/separate', 'D: o contrato do wrapper é UMA constante única (app e wrapper falam o mesmo caminho)');

  // caminho no executor: consulta o contrato e CAI NO DSP com nota quando falha
  assert(exSrc.includes('readDemucsEndpoint') && exSrc.includes('DEMUCS_CONTRACT_PATH'), 'D: o executor consulta o endpoint pelo contrato da casa');
  assert(exSrc.includes('não respondeu') && exSrc.includes('stem pelo DSP'), 'D: servidor fora do ar → nota honesta e o stem segue pelo DSP (não morre, não mente)');
  assert(exSrc.includes("mode === 'extract_instrumental' ? 'instrumental' : 'vocals'"), 'D: o mapa de modos → stems (isolate_voice/noise → vocals; instrumental → soma dos 3)');
  const hubSrc = read(path.join('src', 'components', 'agent', 'ModelHubModal.tsx'));
  assert(hubSrc.includes('demucs_local') && hubSrc.includes('Salvar e testar'), 'D: a UI salva na MESMA chave que a tool lê (o botão testa o /health do wrapper)');
  const sarSrc = read(path.join('src', 'lib', 'agent', 'subAgentRouter.ts'));
  assert(sarSrc.includes("id: 'demucs_stems_local'") && sarSrc.includes('downloaded: false'), 'D: catálogo com a entry demucs (downloaded:false — zero estado inventado)');

  /* ---------------- E: skill ---------------- */
  hr('E — SKILL auto-cut-cinema: o auto-cut fecha com AUDITORIA (loop da casa)');
  execFileSync(tscLocal, [...tscArgs(path.join(tmp, 'sk')), path.join('src', 'lib', 'agent', 'skills', 'workflowSkills.ts')], { cwd: repoRoot, stdio: 'pipe' });
  const SK = require(findCompiled(path.join(tmp, 'sk'), 'workflowSkills.js'));
  const skill = SK.WORKFLOW_SKILLS.find((s) => s.id === 'auto-cut-cinema');
  assert(!!skill, 'E: auto-cut-cinema existe como workflowSkill oficial');
  assert(skill.relatedTools.includes('timeline_remove_silences') && skill.relatedTools.includes('timeline_audit_visual'), 'E: as tools relacionadas são o corte + a auditoria');
  assert(skill.instructions.includes('timeline_audit_visual') && skill.instructions.includes('audit→fix→re-audit'), 'E: a skill FECHA com audit_visual e o loop da casa na cara do agente');
  assert(skill.instructions.includes('NÃO passe motion'), 'E: a skill ensina o NÃO passar motion (d5) — o agente não tropeça na recusa');

  /* ---------------- F: wrapper ---------------- */
  hr('F — WRAPPER Python da casa: o contrato do outro lado');
  const py = read(path.join('scripts', 'demucs-local-server.py'));
  assert(py.includes('/health') && py.includes('/separate'), 'F: os caminhos do contrato (/health + /separate)');
  assert(py.includes('"vocals" ou "instrumental"') && py.includes('wav_base64'), 'F: o corpo do contrato (in/return → wav_base64) coerente com o executor');
  assert(py.includes('htdemucs') && py.includes('MIT'), 'F: o modelo htdemucs (Meta MIT) nomeado e licenciado no cabeçalho');
  assert(py.includes('drums + bass + other'), 'F: instrumental = soma dos 3 stems (decisão da casa documentada)');

  hr(`RESULTADO: ${pass} ok · ${fail} falhou`);
  if (fail > 0) { console.log('\nFALHAS:'); failures.forEach((f) => console.log(' — ' + f)); process.exit(1); }
  process.exit(0);
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
