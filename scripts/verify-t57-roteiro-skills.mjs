#!/usr/bin/env node
/**
 * GalaxyCut AI — [t57] Skills de ROTEIRO do dono: prova re-executável.
 *
 * A designação (mvzalw9tqwst + quadro t57): os 2 modelos de roteiro que o dono
 * extraíu do vídeo 1 viram CONTEÚDO de workflowSkill — trabalho de conteúdo
 * (instrução estruturada + estrutura de cena sugerida + exemplo), custo ~zero,
 * sem runtime novo — commit docs-only no molde das skills existentes.
 *
 *     node scripts/verify-t57-roteiro-skills.mjs
 *
 * CENÁRIOS:
 *   A — COMPILA: tsc local compila a lib de skills (index.ts segue os imports)
 *        para commonjs num tmp (molde t53/t48) e require() volta vivo.
 *   B — FORMA: as 2 skills novas existem no MOLDE das existentes — SkillDefinition
 *        completa (id/nome/categoria/descrição-gatilho/instruções), categoria
 *        'workflow', relatedTools [] (zero acoplamento de runtime — fronteira
 *        decretada na assunção).
 *   C — MODELO 1 roteiro-pergunta-climax: pergunta-impactante-respondida-no-
 *        final — seções do molde (instrução estruturada + estrutura de cena
 *        sugerida + exemplo) e as batidas do modelo (hook 0-3s, eliminação,
 *        re-martelada com dado novo, resposta SÓ no clímax, laço fechado).
 *   D — MODELO 2 roteiro-premissa-etapas: premissa-forte-progressão-por-etapas
 *        ('você voltou 500.000 anos') — seções do molde e batidas (premissa
 *        contrafactual como fato, regra do jogo, etapas numeradas em áudio,
 *        escalada obrigatória, desenlace).
 *   E — INTEGRAÇÃO Dynamic Shorts v1.2 (aviso mvo1krcv1hqvh): as DUAS casam o
 *        roteiro com o formato de saída do dono — mapa de edição (seção 8),
 *        pose por nome de arquivo do banco, b-roll poucos-e-significantes,
 *        SFX na palavra de impacto.
 *   F — CATÁLOGO e SELEÇÃO: 24→26 skills, ids únicos, catálogo por prompt
 *        contém as 2, instruções por prompt voltam inteiras, e a seleção por
 *        tokens ACERTA as 2 com texto de tarefa em português.
 *   G — FRONTEIRA docs-only: merge-base contra agZ/fase-1 = 31f2b15 (base
 *        declarada), diff da base..HEAD só toca os 3 arquivos decretados
 *        (workflowSkills.ts + verify + .gitignore); types.ts/index.ts/
 *        toolsRegistry INTOCADOS; tmp da prova no .gitignore (lição t48).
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

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t57verify-'));

/* [r16/§B RE-ANCORAGEM F7b COM CAUSA] o import ../pipelineDefs no workflowSkills
 * (r16/§B) subiu o rootDir inferido do tsc — o .js compilado migra de <tmp>/x.js
 * pra <tmp>/skills/x.js. O findCompiled (molde t59/t62) acha o arquivo onde o
 * tsc o puser: imune a imports futuros da árvore de skills. */
function findCompiled(dir, name) {
  for (const e of require('node:fs').readdirSync(dir, { withFileTypes: true })) {
    const p = require('node:path').join(dir, e.name);
    if (e.isDirectory()) { const r = findCompiled(p, name); if (r) return r; }
    else if (e.name === name) return p;
  }
  return null;
}

try {
  /* ---------------- A: compila a lib de skills (molde t53) ---------------- */
  hr('A — COMPILA: tsc local na lib de skills → tmp commonjs');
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
      path.join('src', 'lib', 'agent', 'skills', 'index.ts'),
    ],
    { cwd: repoRoot, stdio: 'pipe' }
  );
  const M = require(findCompiled(tmp, 'index.js')); // re-ancoragem r16/§B: o compiled pousa em <tmp>/skills/index.js
  assert(!!M.AGENT_SKILLS, 'A: require() vivo — AGENT_SKILLS exporta');
  assert(!!M.getSkillById && !!M.skillsCatalogForPrompt && !!M.skillInstructionsForPrompt && !!M.selectSkillsForTask, 'A: API do registro inteira presente');

  const SK1 = 'roteiro-pergunta-climax';
  const SK2 = 'roteiro-premissa-etapas';
  const s1 = M.getSkillById(SK1);
  const s2 = M.getSkillById(SK2);

  /* ---------------- B: forma no molde das existentes ---------------- */
  hr('B — FORMA: SkillDefinition completa, categoria workflow, relatedTools []');
  assert(!!s1, `B: ${SK1} existe no registro`);
  assert(!!s2, `B: ${SK2} existe no registro`);
  for (const [tag, s] of [['modelo-1', s1], ['modelo-2', s2]]) {
    if (!s) continue;
    assert(typeof s.id === 'string' && s.id.length > 4, `B: ${tag} id kebab-case`);
    assert(typeof s.name === 'string' && s.name.startsWith('Roteiro:'), `B: ${tag} nome legível no padrão da casa`);
    assert(s.category === 'workflow', `B: ${tag} categoria 'workflow' (sem categoria nova = sem runtime novo)`);
    assert(Array.isArray(s.relatedTools) && s.relatedTools.length === 0, `B: ${tag} relatedTools [] — zero acoplamento de runtime`);
    assert(typeof s.description === 'string' && s.description.length >= 120, `B: ${tag} descrição-gatilho substancial (${s.description.length} chars)`);
    assert(typeof s.instructions === 'string' && s.instructions.length >= 1200, `B: ${tag} instruções completas (${s.instructions.length} chars)`);
    assert(s.instructions.startsWith('# Roteiro:'), `B: ${tag} instruções abrem com título markdown`);
  }

  /* ---------------- C: modelo 1 — pergunta no clímax ---------------- */
  hr('C — MODELO 1: pergunta-impactante-respondida-no-final (batidas)');
  if (s1) {
    const t = s1.instructions.toLowerCase();
    const secoes = ['## o modelo', '## quando usar', '## estrutura de cena sugerida', '## regras', '## se o usuário tem formato próprio', '## exemplo'];
    for (const sec of secoes) assert(t.includes(sec), `C: seção '${sec}'`);
    const batidas = ['hook (0-3 s)', 'stakes', 'eliminação', 're-martelada', 'clímax', 'resolução', 'uma única vez', '12 palavras', 'martel', 'laço'];
    for (const b of batidas) assert(t.includes(b), `C: batida '${b}'`);
    assert(t.includes('não usar'), 'C: fronteira honesta — quando NÃO usar');
    assert(t.includes('quanto o youtube pagou'), 'C: exemplo completo com pergunta concreta');
    assert(t.includes('1,2 milhão de dólares'), 'C: exemplo entrega a resposta no clímax');
  }

  /* ---------------- D: modelo 2 — premissa + etapas ---------------- */
  hr('D — MODELO 2: premissa-forte-progressão-por-etapas (batidas)');
  if (s2) {
    const t = s2.instructions.toLowerCase();
    const secoes = ['## o modelo', '## quando usar', '## estrutura de cena sugerida', '## regras', '## se o usuário tem formato próprio', '## exemplo'];
    for (const sec of secoes) assert(t.includes(sec), `D: seção '${sec}'`);
    const batidas = ['premissa (0-5 s)', 'regra do jogo', 'escalada obrigatória', 'desenlace', 'você voltou 500.000 anos', 'primeira etapa', 'segunda etapa', 'terceira etapa', '3-6 etapas', 'segunda pessoa'];
    for (const b of batidas) assert(t.includes(b), `D: batida '${b}'`);
    assert(t.includes('não usar'), 'D: fronteira honesta — quando NÃO usar');
    assert(t.includes('numeradas em áudio'), 'D: o número é gatilho de progressão EM ÁUDIO');
    assert(t.includes('é soberana na'), 'D: [skill-fora-do-app 01/11] formato próprio do usuário SOBERANO na direção');
  }

  /* ---------------- E: soberania do formato do USUÁRIO ----------------
   * [skill-fora-do-app, palavra do dono 01/11] "não quero minha skill de
   * edição dentro do app, aquilo ali é meu, e eu vou integrar sozinho. mais
   * pessoas vão usar esse app" — as seções "No formato Dynamic Shorts do
   * dono" SAIRAM dos 2 modelos; entrou a cláusula GENÉRICA: skill de
   * formato própria do usuário (importada) é SOBERANA na direção. */
  hr('E — SOBERANIA: o formato é do USUÁRIO (skill importada), nunca embarcado');
  for (const [tag, s] of [['modelo-1', s1], ['modelo-2', s2]]) {
    if (!s) continue;
    const t = s.instructions.toLowerCase();
    assert(t.includes('é soberana na'), `E: ${tag} declara a skill de formato do usuário SOBERANA na direção`);
    assert(t.includes('nunca sobrepõe o formato do usuário'), `E: ${tag} o modelo nunca sobrepõe o formato do usuário`);
    assert(!t.includes('dynamic shorts'), `E: ${tag} SEM formato específico embarcado (palavra do dono 01/11: a skill dele sai do app)`);
    assert(!t.includes('banco de poses'), `E: ${tag} SEM banco de poses travado no app (o mapa de edição vem da skill IMPORTADA)`);
  }

  /* ---------------- F: catálogo e seleção ---------------- */
  // [r16/C6 RE-ANCORAGEM COM CAUSA] 28 → 30: as 2 novas da frente A1
  // (cinema-arsenal + shorts-regua-de-mercado, spec r16 §3/d5) + os APÊNDICES
  // "régua de mercado aplicada" nas 2 roteiros t57 (mesma front, mesmo commit).
  hr('F — CATÁLOGO 24→26→30 (+2 r16/A3, +2 r16/A1) e seleção por tokens em português');
  assert(M.AGENT_SKILLS.length === 30, `F: AGENT_SKILLS tem 30 (24 + as 2 do t57 + as 2 da r16/A3: auto-cut-cinema §A.3 e short-pipeline-30s §B + as 2 da r16/A1: cinema-arsenal e shorts-regua-de-mercado — re-ancoragem F7b no mesmo commit da causa) — achei ${M.AGENT_SKILLS.length}`);
  const ids = M.AGENT_SKILLS.map((s) => s.id);
  assert(new Set(ids).size === 30, 'F: ids únicos (30 sem colisão — as 4 da r16 entraram sem colidir)');
  assert(M.AGENT_SKILLS.filter((s) => s.category === 'workflow').length === 9, 'F: categoria workflow 8→9 (a r16/A1 shorts-regua-de-mercado entrou aqui — re-ancoragem F7b no mesmo commit; cinema-arsenal é categoria animation)');
  const catalogo = M.skillsCatalogForPrompt();
  assert(catalogo.includes(`- [${SK1}]`), 'F: catálogo por prompt lista modelo-1');
  assert(catalogo.includes(`- [${SK2}]`), 'F: catálogo por prompt lista modelo-2');
  const joined = M.skillInstructionsForPrompt([SK1, SK2]);
  assert(joined.includes('# Roteiro: pergunta impactante respondida no clímax'), 'F: instruções por prompt voltam inteiras (modelo-1)');
  assert(joined.includes('# Roteiro: premissa forte com progressão por etapas'), 'F: instruções por prompt voltam inteiras (modelo-2)');
  assert(joined.includes('\n\n---\n\n'), 'F: separador do molde entre skills ativas');
  const sel1 = M.selectSkillsForTask('escreve o roteiro do meu short: uma pergunta forte respondida só no final', []);
  assert(sel1.includes(SK1), `F: seleção acerta modelo-1 com pedido de roteiro em PT (${sel1.join(', ')})`);
  const sel2 = M.selectSkillsForTask('escreve um roteiro em etapas: você voltou 500.000 anos', []);
  assert(sel2.includes(SK2), `F: seleção acerta modelo-2 com pedido de etapas em PT (${sel2.join(', ')})`);

  /* ---------------- G: fronteira docs-only ---------------- */
  hr('G — FRONTEIRA docs-only: base 31f2b15, diff só nos 3 arquivos decretados');
  const gitOut = (args) =>
    execFileSync('git', args, { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  // RE-ANCORAGEM pós-merge (líder, rodada 13): a fronteira prova-se entre REFS FIXAS da
  // entrega — 31f2b15 (base declarada) .. origin/ag3/t57-skills-roteiro (a entrega, imutável
  // no remoto). Assim o verify vale na branch original, no trunk merged (que contém o t55,
  // o qual legitimamente toca types.ts/index.ts) e em qualquer descendente futuro. A
  // presença das 2 skills na árvore CORRENTE garante-se lendo o workflowSkills.ts daqui.
  const diffFiles = gitOut(['diff', '--name-only', '31f2b15..origin/ag3/t57-skills-roteiro']).split('\n').filter(Boolean);
  const ALLOWED = new Set([
    'src/lib/agent/skills/workflowSkills.ts',
    'scripts/verify-t57-roteiro-skills.mjs',
    '.gitignore',
  ]);
  assert(diffFiles.every((f) => ALLOWED.has(f)), `G: diff ⊆ os 3 arquivos decretados (${diffFiles.join(', ')})`);
  assert(diffFiles.includes('src/lib/agent/skills/workflowSkills.ts'), 'G: o conteúdo novo está em workflowSkills.ts');
  assert(!diffFiles.includes('src/lib/agent/skills/types.ts'), 'G: types.ts INTOCADO pela entrega (sem categoria nova)');
  assert(!diffFiles.includes('src/lib/agent/skills/index.ts'), 'G: index.ts INTOCADO pela entrega (registry/seleção intocados)');
  assert(!diffFiles.includes('src/lib/agent/toolsRegistry.ts'), 'G: toolsRegistry INTOCADO pela entrega (zero runtime)');
  const curWf = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/skills/workflowSkills.ts'), 'utf-8');
  assert(curWf.includes('roteiro-pergunta-climax') && curWf.includes('roteiro-premissa-etapas'),
    'G: as 2 skills de roteiro presentes no workflowSkills.ts desta árvore');
  const gi = fs.readFileSync(path.join(repoRoot, '.gitignore'), 'utf-8');
  assert(gi.includes('.t57verify-'), 'G: tmp da prova no .gitignore (lição t48)');
  assert(gi.includes('!/scripts/verify-t57-roteiro-skills.mjs'), 'G: prova whitelisted no .gitignore (régua dos verify)');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* lição t48 */ }
}

console.log(`\n${'='.repeat(68)}`);
if (failures.length === 0) {
  console.log(`t57 ROTEIRO SKILLS — ${checks} verificações, 0 falhas. PROVA VIVA.`);
} else {
  console.log(`t57 ROTEIRO SKILLS — ${checks} verificações, ${failures.length} FALHAS:`);
  for (const f of failures) console.log(`  ✗ ${f}`);
}
process.exitCode = failures.length === 0 ? 0 : 1;
