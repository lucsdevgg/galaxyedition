#!/usr/bin/env node
/**
 * GalaxyCut AI — [t30/P5] Verificação da SKILL da ponte + créditos (P2/P15/§8).
 *
 * O líder (e qualquer um com o clone) reexecuta:
 *
 *     node scripts/verify-ponte-skill.mjs
 *
 * O que esta prova FIXA:
 *   K — a skill servida é a MESMA que viaja no bloco: docs/skill-galaxycut-ponte.md
 *       é BYTE A BYTE igual ao PONTE_SKILL_MD do skill.ts (fonte única — drift
 *       entre doc e código FAILS LOUDLY aqui, nunca silencioso);
 *   S — o contrato ensina o essencial: protocolo curl (cmd/results/token),
 *       as 3 meta-ações, as regras de ouro, o modo físico, os limites herdados;
 *   R — o parágrafo PESQUISA da EMENDA do líder (palavra do Luke) está
 *       LITERAL no texto — a emenda é lei, não paráfrase;
 *   L — cobertura VIVA por categorias: todo prefixo da lista fixa derivada do
 *       registry aparece na skill como `<prefix>_*` (a skill ensina a família,
 *       o ponte_ping dá a contagem exata — zero drift quando o registry andar);
 *   B — o bloco colável completo = 3 linhas do protocolo + skill embutida
 *       (autocontido: funciona antes do relay servir a rota /skill);
 *   F — fronteira nomeada UMA vez, como documentação (spec §3/rt): a ação
 *       proibida aparece no skill.ts SÓ dentro da string da skill, ZERO no
 *       código executável do módulo;
 *   P — P15 em três lugares: LICENSE íntegra (MIT © 2026 MicaelSanPedro) em
 *       docs/licenses/, crédito na UI (painel da ponte) e no hub de modelos
 *       (a "área de IA" — o app NÃO tem diálogo Sobre; adaptação registrada),
 *       e a nota de adaptação no README (§8.1);
 *   C — compilação da cadeia (SEM --strict) + loader resiliente (L1/L2).
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const req = createRequire(import.meta.url);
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

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t30sverify-'));
process.on('exit', () => {
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {
    /* melhor esforço */
  }
});

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'ponte', 'skill.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

function loadCompiled(name) {
  const candidates = [
    path.join(tmp, 'ponte', name),
    path.join(tmp, 'agent', 'ponte', name),
    path.join(tmp, 'lib', 'agent', 'ponte', name),
    path.join(tmp, 'src', 'lib', 'agent', 'ponte', name),
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  assert(found !== undefined, `L2 loader resiliente: ${name} compilado encontrado`);
  return req(found);
}

/* ------------------------------------------------------------------ */

const compileMs = compileChain();
console.log(`cadeia compilada em ${compileMs} ms (SEM --strict, commonjs) → ${tmp}`);
const SK = loadCompiled('skill.js');
const P = loadCompiled('protocol.js');

const skill = SK.PONTE_SKILL_MD;
const docsSkillPath = path.join(repoRoot, 'docs', 'skill-galaxycut-ponte.md');
const docsSkill = fs.existsSync(docsSkillPath) ? fs.readFileSync(docsSkillPath, 'utf8') : null;
const skillSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'ponte', 'skill.ts'), 'utf8');
const readme = fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8');
const panelSrc = fs.readFileSync(path.join(repoRoot, 'src', 'components', 'agent', 'PontePanelModal.tsx'), 'utf8');
const hubSrc = fs.readFileSync(path.join(repoRoot, 'src', 'components', 'agent', 'ModelHubModal.tsx'), 'utf8');
const licensePath = path.join(repoRoot, 'docs', 'licenses', 'ponte-local-LICENSE');
const license = fs.existsSync(licensePath) ? fs.readFileSync(licensePath, 'utf8') : '';

/* ---------------- K — fonte única: doc servida = skill do código ------------- */

hr('K — a skill servida é a MESMA que viaja no bloco');

assert(typeof skill === 'string' && skill.length > 4000, `K1 a skill é corpo denso de contrato (${skill.length} chars)`);
assert(docsSkill !== null, 'K2 docs/skill-galaxycut-ponte.md existe (o relay da casa serve este arquivo em /skill/galaxycut.md)');
assert(docsSkill === skill, 'K3 docs/skill-galaxycut-ponte.md === PONTE_SKILL_MD BYTE A BYTE (drift entre doc e código morre aqui)');

/* ---------------- S — o contrato ensina o essencial ------------------------- */

hr('S — protocolo, meta-ações, regras, modos, limites');

assert(skill.includes('/api/ponte/cmd') && skill.includes('/api/ponte/results?since='), 'S1 curl dos DOIS lados ensinado (POST cmd + GET results?since — molde original)');
assert(skill.includes('x-ponte-token'), 'S2 header do protocolo (contrato multi-canal: token→canal, rt2)');
assert(skill.includes('"action":"ponte_ping"'), 'S3 exemplo de corpo literal (a gramática da skill é a do parser)');
for (const m of ['ponte_ping', 'ponte_get_context', 'ponte_status']) {
  assert(skill.includes(m), `S4 meta-ação ${m} ensinada`);
}
assert(skill.includes('Plano primeiro') && skill.includes('Destrutivo = confirmado') && skill.includes('Nunca afirme ação que não executou'), 'S5 as 3 regras de ouro da gramática da casa (spec §1/F2)');
assert(skill.includes('Observar') && skill.includes('Editar+Renderizar'), 'S6 os 3 modos físicos ensinados (camada 3)');
assert(skill.includes('religue no app'), 'S7 a recusa que ensina aparece na skill (a IA sabe o que esperar)');
assert(skill.includes('4.000 caracteres') && skill.includes('150.000 caracteres'), 'S8 limites herdados do molde (comando 4k · resposta 150k)');
assert(skill.includes('15 s sem poll') && skill.includes('120 s'), 'S9 janela de conexão (15 s) e lease de reentrega (120 s) declarados');
assert(skill.includes('fresh') && skill.includes('DESCARTADO'), 'S10 o comportamento fresh do religamento ensinado (não executa lixo de sessão passada)');
assert(skill.includes('planPhase'), 'S11 a IA aprende a LER a aprovação do plano (ponte_status.planPhase — o Aprovar consciente)');
assert(skill.includes('deviation_reason'), 'S12 desvio de passo exige deviation_reason (EX3 da t24 atravessando pra IA externa)');
assert(skill.includes('confirmed: true'), 'S13 reenvio pós-gate com confirmed ensinado (P6: quem aprova é o USUÁRIO no app)');

/* ---------------- R — a EMENDA é lei, literal ------------------------------- */

hr('R — parágrafo PESQUISA da emenda (palavra do Luke, 20/10)');

const EMENDA =
  'PESQUISA: se você tem busca web própria, use-a livremente para o roteiro e os fatos — as tools research_web_search do app são opcionais.';
assert(skill.includes(EMENDA), 'R1 o parágrafo da emenda está LITERAL na skill (zero paráfrase)');
assert(skill.includes('research_web_search'), 'R2 o nome da tool opcional correto (a IA externa entra com o que JÁ tem)');

/* ---------------- L — cobertura VIVA por categorias ------------------------ */

hr('L — lista fixa × categorias da skill (derivação, zero drift)');

const prefixos = [...new Set(P.PONTE_EDITING_ACTIONS.map((a) => a.split('_')[0]))].sort();
for (const p of prefixos) {
  const members = P.PONTE_EDITING_ACTIONS.filter((a) => a.startsWith(p + '_'));
  const porFamilia = skill.includes(`${p}_*`) === true;
  const nomeANome = members.every((m) => skill.includes(m)) === true;
  assert(
    porFamilia === true || nomeANome === true,
    `L1 família ${p}_* coberta (${members.length} tools — por notação de família ou nome a nome; tool NOVA do registry sem cobertura falha aqui)`,
  );
}
assert(skill.includes('plan_propose') && skill.includes('session_ask_clarification'), 'L2 tools de sessão nomeadas explicitamente (fora das famílias por prefixo)');
const foraDeFamilia = P.PONTE_EDITING_ACTIONS.filter((a) => !['timeline', 'visual', 'audio', 'subtitle', 'code', 'style', 'marketing', 'memory', 'media', 'session', 'subagent', 'plan', 'research'].some((f) => a.startsWith(f + '_')));
for (const a of foraDeFamilia) {
  assert(skill.includes(a), `L3 ação ${a} fora das famílias nomeada explicitamente (nada escondido)`);
}

/* ---------------- B — o bloco colável completo ------------------------------ */

hr('B — bloco autocontido (P1/P2: o usuário cola UMA vez)');

const TOKEN = 'gcpt_skilltest_0001';
const bloco = SK.buildFullPairingBlock('https://relay-da-casa.vercel.app', TOKEN);
assert(bloco.startsWith('Opere meu editor GalaxyCut-AI:'), 'B1 o bloco abre com as 3 linhas do protocolo (F1, commit 1)');
assert(bloco.includes('https://relay-da-casa.vercel.app/skill/galaxycut.md'), 'B2 a URL da skill hospedada referenciada (quando o relay servir)');
assert(bloco.includes(TOKEN), 'B3 o token do OPERADOR viaja no bloco (o do agente NUNCA — ele mora no app)');
assert(bloco.includes(SK.PONTE_SKILL_MD), 'B4 a skill COMPLETA embutida (autocontido — funciona antes do deploy do relay)');
assert((bloco.match(/gcpt_/g) || []).length === 1, 'B5 UM único token no bloco inteiro (o do agente não vaza no texto)');

/* ---------------- F — a fronteira nomeada com honestidade ------------------- */

hr('F — fronteira: documentada na skill, ZERO no código executável');

const occurrences = (skillSrc.match(/system_run_command/g) || []).length;
assert(occurrences === 1, `F1 a ação proibida nomeada EXATAMENTE 1× no skill.ts (documentação da fronteira — spec §3; molde rt1/N6)`);
const occ = skillSrc.indexOf('system_run_command');
const tplStart = skillSrc.indexOf('PONTE_SKILL_MD = `');
const tplEnd = skillSrc.lastIndexOf('`;');
assert(
  occ > tplStart && occ < tplEnd,
  'F2 a ÚNICA menção vive DENTRO do texto da skill (documentação da fronteira) — zero no código executável do módulo',
);assert(skill.includes('fora da lista fixa permitida'), 'F3 a mensagem de recusa do molde ensinada (a IA reconhece quando le)');
assert(skill.includes('não o computador'), 'F4 o enunciado da fronteira por extenso (a ponte opera o editor)');

/* ---------------- P — P15: licença + créditos nos lugares certos ------------- */

hr('P — P15/§8: LICENSE íntegra + crédito visível + nota de adaptação');

assert(license.includes('MIT License') && license.includes('Copyright (c) 2026 MicaelSanPedro'), 'P1 LICENSE íntegra em docs/licenses/ponte-local-LICENSE (MIT © 2026 MicaelSanPedro, sem edição)');
assert(SK.PONTE_SKILL_MD.includes('github.com/lucasgabrieldevgg/ponte-local') === true, 'P1b [t40] skill nomeia a FONTE VIVA (fork da casa) — a IA pode buscar a skill no repo');
assert(license.includes('Permission is hereby granted, free of charge') && license.includes('THE SOFTWARE IS PROVIDED'), 'P2 texto MIT completo (notice preservado — juridicamente limpo)');
assert(panelSrc.includes('MicaelSanPedro') && panelSrc.includes('ponte-local-LICENSE'), 'P3 crédito + caminho da LICENSE no PAINEL da ponte (onde o usuário vê a feature)');
assert(hubSrc.includes('MicaelSanPedro'), 'P4 crédito no hub "Modelos & APIs" (a área de IA — 2º lugar visível; o app não tem diálogo Sobre: adaptação registrada no FEITO)');
assert(readme.includes('ponte-local') && /MicaelSanPedro/.test(readme), 'P5 nota de adaptação no README (§8.1: ações de arquivo/comando substituídas pela superfície de edição)');
assert(SK.PONTE_CREDIT_LINE.includes('MicaelSanPedro'), 'P6 a linha de crédito é UMA constante viva (skill.ts — a UI nunca parafrasa)');

/* ---------------- C — disciplina do módulo ----------------------------------- */

hr('C — disciplina: a skill é TEXTO, o módulo é puro');

const stripped = skillSrc
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '');
assert(/\bsetTimeout\b|\bsetInterval\b/.test(stripped) !== true, 'C1 zero timers no skill.ts (texto estático, zero runtime)');
assert(/\bfetch\(/.test(stripped) !== true, 'C2 zero rede');
assert(/localStorage/.test(stripped) !== true, 'C3 zero storage');
assert(stripped.includes('buildPairingBlock') === true, 'C4 a única dependência viva é o bloco F1 do protocolo (commit 1 reaproveitado)');

/* ---------------- verdict ------------------------------------------------------ */

console.log('\n' + '='.repeat(68));
if (failures.length === 0) {
  console.log(`SKILL DA PONTE VERDE — ${checks}/${checks} asserções, zero falhas.`);
  console.log('Re-executável: node scripts/verify-ponte-skill.mjs');
  process.exit(0);
} else {
  console.log(`FALHOU: ${failures.length}/${checks} asserções não passaram:`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
