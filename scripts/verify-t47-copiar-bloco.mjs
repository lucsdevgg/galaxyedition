#!/usr/bin/env node
/**
 * GalaxyCut AI — [t47+t49] Prova do COPIAR BLOCO + rota da skill (re-executável).
 *
 * O relato do Luke que abriu a t47: no app empacotado, o botão "Copiar bloco"
 * do hub "Modelos & APIs" parecia MORTO — nada era copiado e nenhuma mensagem
 * aparecia. Diagnóstico medido na base (re-medido na bcaad1e pós-radix da t45):
 *   (1) main.js negava a permissão clipboard-sanitized-write (writeText morto
 *       no contexto file:// — a cópia só vivia pelo execCommand legado);
 *   (2) o handler do hub retornava MUDO sem token e o catch não dizia NADA;
 *   (3) o modal da t40 explicava tudo — dois sítios, duas máquinas divergentes;
 *   (4) o `operatorToken ?? ''` copiava bloco com token VAZIO no revogado.
 *
 *     node scripts/verify-t47-copiar-bloco.mjs
 *
 * CENÁRIOS (needles por REGEX no COMPORTAMENTO — a t45 moveu linhas, a prova
 * não depende de número de linha):
 *   A — C1: a allowlist do main.js libera clipboard-sanitized-write
 *        (escrita sanitizada; o app nunca lê o clipboard)
 *   B — LIB copyBlock: máquina única COMPORTAMENTAL (compilada e executada
 *        com DOM falsa): toda saída do handler tem mensagem — null explica
 *        (d2), clipboard ok, execCommand ok, Ctrl+C do usuário (d3 ok/falha)
 *   C — WIRING PontePanelModal: importa a máquina, guarda no-token no build
 *        do bloco, zero clipboard direto, nota emerald/âmbar, bloco-vazio
 *        morto no display, créditos P3 preservados
 *   D — WIRING ModelHubModal: os mesmos needles do outro sítio — o return
 *        mudo e o catch sem mensagem morrem aqui; créditos P4 preservados
 *   E — t49: emenda t44 (campo skipped) no PONTE_SKILL_MD; docs === skill
 *        byte a byte (K3); par cruzado com o SKILL.md do fork quando os
 *        repos coexistem (drift de 69B morto pelo sync three-way)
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

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t47verify-'));
process.on('exit', () => {
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {
    /* melhor esforço */
  }
});

/* ---------------- compilação da lib (molde verify-ponte-skill) ------------- */

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'ponte', 'copyBlock.ts'),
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
  assert(found !== undefined, `loader resiliente: ${name} compilado encontrado`);
  return req(found);
}

const compileMs = compileChain();
console.log(`cadeia compilada em ${compileMs} ms → ${tmp}`);
const CB = loadCompiled('copyBlock.js');
const SK = loadCompiled('skill.js');

/* ---------------- DOM falsa para a máquina comportamental ----------------- */

/** Seta global sobrevivendo a getter readonly (Node moderno tem navigator). */
function setGlobal(name, value) {
  try {
    globalThis[name] = value;
  } catch {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
}

const realNavigator = globalThis.navigator;
const realDocument = globalThis.document;

function fakeTextarea() {
  const calls = { focus: 0, select: 0 };
  return {
    textarea: {
      focus: () => { calls.focus += 1; },
      select: () => { calls.select += 1; },
    },
    calls,
  };
}

function restoreDom() {
  if (realNavigator === undefined) delete globalThis.navigator;
  else setGlobal('navigator', realNavigator);
  if (realDocument === undefined) delete globalThis.document;
  else setGlobal('document', realDocument);
}

/* ---------------- A — C1: allowlist do main.js ----------------------------- */

hr('A — C1: o Electron LIBERA a escrita sanitizada do clipboard');

const mainSrc = fs.readFileSync(path.join(repoRoot, 'desktop', 'main.js'), 'utf8');
assert(
  /permission\s*===\s*"clipboard-sanitized-write"/.test(mainSrc),
  'A1 clipboard-sanitized-write NA allowlist do setPermissionRequestHandler (o writeText deixa de ser negado no empacotado)',
);
assert(
  /permission\s*===\s*"media"/.test(mainSrc) &&
    /permission\s*===\s*"fullscreen"/.test(mainSrc) &&
    /permission\s*===\s*"pointerLock"/.test(mainSrc),
  'A2 as permissões originais (media | fullscreen | pointerLock) seguem na allowlist — nada foi perdido',
);
assert(
  /callback\(permission === "media" \|\| permission === "fullscreen" \|\| permission === "pointerLock"\);/.test(mainSrc) !== true,
  'A3 a allowlist VELHA de uma linha (sem clipboard) morreu — o writeText não volta a ser negado por regressão',
);
assert(
  /clipboard-read|clipboard-sanitized-read/.test(mainSrc) !== true,
  'A4 sanitizada: SOMENTE escrita — o app nunca pede leitura do clipboard do usuário',
);

/* ---------------- B — LIB: máquina única comportamental -------------------- */

hr('B — copyPairingBlock: TODA saída do handler tem mensagem (compilada + DOM falsa)');

assert(typeof CB.copyPairingBlock === 'function', 'B1 copyPairingBlock é função viva do módulo');
assert(
  typeof CB.NO_TOKEN_NOTE === 'object' && CB.NO_TOKEN_NOTE.ok === false && CB.NO_TOKEN_NOTE.msg.length > 20,
  'B2 NO_TOKEN_NOTE: ok=false com mensagem que EXPLICA (d2 — nada de silêncio)',
);

// B3 — sem token (d2): explica, NÃO toca clipboard nem seleção
{
  let touched = false;
  setGlobal('navigator', { clipboard: { writeText: async () => { touched = true; } } });
  setGlobal('document', { execCommand: () => { touched = true; return true; } });
  const note = await CB.copyPairingBlock(null, null);
  assert(note.ok === false, 'B3a block=null → nota de sem-token com veredicto falha (âmbar, d3)');
  assert(note.msg.includes('Não há token de pareamento ativo'), 'B3b a mensagem explica O QUE fazer (gere um novo bloco)');
  assert(touched !== true, 'B3c sem token o clipboard NÃO é tocado — o bloco vazio não existe mais (achado 4 morto)');
  restoreDom();
}

// B4 — clipboard API funciona (o caminho que o C1 do main.js destravou)
{
  let wrote = null;
  setGlobal('navigator', { clipboard: { writeText: async (t) => { wrote = t; } } });
  setGlobal('document', { execCommand: () => false });
  const note = await CB.copyPairingBlock('BLOCO_INTEIRO', null);
  assert(wrote === 'BLOCO_INTEIRO', 'B4a o bloco inteiro vai pro navigator.clipboard.writeText');
  assert(note.ok === true && note.msg.includes('Bloco copiado'), 'B4b saída com mensagem de sucesso (emerald, d3)');
  restoreDom();
}

// B5 — clipboard lança → execCommand salva (cadeia honesta da t40)
{
  const { textarea, calls } = fakeTextarea();
  setGlobal('navigator', { clipboard: { writeText: async () => { throw new Error('denied'); } } });
  setGlobal('document', { execCommand: () => true });
  const note = await CB.copyPairingBlock('BLOCO_INTEIRO', textarea);
  assert(note.ok === true && note.msg.includes('método alternativo'), 'B5a clipboard morto → execCommand copia e AVISA');
  assert(calls.focus === 1 && calls.select === 1, 'B5b o textarea recebe foco+seleção (o gesto físico do fallback)');
  restoreDom();
}

// B6 — tudo falha → seleção mantida com aviso Ctrl+C (o usuário nunca fica no escuro)
{
  const { textarea, calls } = fakeTextarea();
  setGlobal('navigator', { clipboard: { writeText: async () => { throw new Error('denied'); } } });
  setGlobal('document', { execCommand: () => { throw new Error('unsupported'); } });
  const note = await CB.copyPairingBlock('BLOCO_INTEIRO', textarea);
  assert(note.ok === false && note.msg.includes('SELECIONADO') && note.msg.includes('Ctrl+C'), 'B6a saída de emergência: seleção + instrução Ctrl+C (âmbar, d3)');
  assert(calls.select >= 1, 'B6b o bloco fica SELECIONADO — um Ctrl+C do usuário conclui o que a máquina não pôde');
  restoreDom();
}

// B7 — o display do sem-token é aviso, NUNCA um bloco com token vazio
assert(
  typeof CB.NO_TOKEN_BLOCK_DISPLAY === 'string' &&
    CB.NO_TOKEN_BLOCK_DISPLAY.length > 20 &&
    /OPERADOR_TOKEN|gcpt_/.test(CB.NO_TOKEN_BLOCK_DISPLAY) !== true,
  'B7 NO_TOKEN_BLOCK_DISPLAY: texto de aviso — não é um bloco (nada que a IA externa tentaria parear)',
);

/* ---------------- C — wiring: PontePanelModal ------------------------------- */

hr('C — PontePanelModal (o sítio BOM): consome a máquina, bloco-vazio morto');

const panelSrc = fs.readFileSync(path.join(repoRoot, 'src', 'components', 'agent', 'PontePanelModal.tsx'), 'utf8');
// código sem comentários (molde C do verify-ponte-skill): o COMENTÁRIO que
// documenta a morte do `?? ''` é legítimo — o que tem que morrer é o CÓDIGO
const panelCode = panelSrc
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '');
assert(
  /import \{ copyPairingBlock[^\n]*\} from '@\/lib\/agent\/ponte\/copyBlock'/.test(panelSrc),
  'C1 importa a MÁQUINA ÚNICA copyPairingBlock (lib — não reimplementa)',
);
assert(
  /operatorToken !== null \?\s*buildFullPairingBlock\(/.test(panelSrc),
  'C2 o handler monta o bloco COM GUARDA: token não-nulo constrói, null → null (a lib explica)',
);
assert(
  /operatorToken \?\? ''/.test(panelCode) !== true,
  'C3 o `operatorToken ?? \'\'` morreu no CÓDIGO do sítio inteiro — cópia E display (achado 4: bloco com token vazio nunca mais; o comentário que DOCUMENTA a morte é legítimo e fica)',
);
assert(
  /navigator\.clipboard/.test(panelSrc) !== true,
  'C4 zero clipboard direto no componente — a cadeia vive SÓ na lib (um lugar, não dois)',
);
assert(
  /copyNote\.ok \? 'text-emerald-600' : 'text-amber-600'/.test(panelSrc),
  'C5 nota com COR honesta d3: emerald quando ok, âmbar quando falha',
);
assert(
  panelSrc.includes('NO_TOKEN_BLOCK_DISPLAY'),
  'C6 o display sem-token usa o aviso compartilhado (não um bloco quebrado)',
);
assert(
  panelSrc.includes('MicaelSanPedro') && panelSrc.includes('ponte-local-LICENSE'),
  'C7 créditos P3 preservados (MIT + caminho da LICENSE no painel)',
);

/* ---------------- D — wiring: ModelHubModal --------------------------------- */

hr('D — ModelHubModal (o sítio MAU): return mudo e catch sem mensagem mortos');

const hubSrc = fs.readFileSync(path.join(repoRoot, 'src', 'components', 'agent', 'ModelHubModal.tsx'), 'utf8');
assert(
  /import \{ copyPairingBlock[^\n]*\} from '@\/lib\/agent\/ponte\/copyBlock'/.test(hubSrc),
  'D1 importa a MÁQUINA ÚNICA — os DOIS sítios divergem para nunca mais',
);
assert(
  /operatorToken !== null \?\s*buildFullPairingBlock\(/.test(hubSrc),
  'D2 guarda no-token no build do bloco (o `if (operatorToken === null) return;` MUDO da base morre aqui)',
);
assert(
  /navigator\.clipboard/.test(hubSrc) !== true,
  'D3 zero clipboard direto no hub — o writeText solto (que o C1 sozinho não curava no file://) saiu do componente',
);
assert(
  /copyNote\.ok \? 'text-emerald-600' : 'text-amber-600'/.test(hubSrc),
  'D4 o catch sem mensagem vira nota honesta com cor d3 (o rótulo do botão não é mais o único feedback)',
);
assert(
  /window\.setTimeout\(\(\) => setCopyNote\(null\), 4000\)/.test(hubSrc),
  'D5 a nota do hub se apaga em 4s (mesmo molde do painel — comportamento idêntico nos dois sítios)',
);
assert(
  /operatorToken \?\? ''/.test(hubSrc) !== true,
  'D6 bloco-vazio morto no display do hub também (o textarea do revogado mostra aviso, não bloco quebrado)',
);
assert(
  hubSrc.includes('MicaelSanPedro'),
  'D7 crédito P4 preservado no hub (a área de IA continua nomeando a fonte)',
);

/* ---------------- E — t49: sync three-way da skill -------------------------- */

hr('E — t49: emenda t44 no PONTE_SKILL_MD + par docs↔fork byte a byte');

const skillSrc = fs.readFileSync(path.join(repoRoot, 'src', 'lib', 'agent', 'ponte', 'skill.ts'), 'utf8');
const docsSkill = fs.readFileSync(path.join(repoRoot, 'docs', 'skill-galaxycut-ponte.md'), 'utf8');
assert(
  skillSrc.includes('o campo \\`skipped\\` da resposta diz'),
  'E1 a emenda t44 (o /poll confessa o campo skipped) está no skill.ts — o texto que viaja NO BLOCO',
);
assert(
  /o campo `skipped` da resposta diz\s+quantos pendentes foram pulados/.test(SK.PONTE_SKILL_MD),
  'E2 a skill COMPILADA contém a emenda por extenso (backticks reais avaliados do template; a quebra de linha do template entra na tolerância \\s+)',
);
assert(
  docsSkill === SK.PONTE_SKILL_MD,
  'E3 docs/skill-galaxycut-ponte.md === PONTE_SKILL_MD BYTE A BYTE (K3 — regeneradas pelo fluxo comprovado)',
);

const forkRoot = process.env.PONTE_FORK_ROOT || path.join(repoRoot, '..', 'ponte-local');
const forkSkillPath = path.join(forkRoot, 'SKILL.md');
if (fs.existsSync(forkSkillPath)) {
  const forkSkill = fs.readFileSync(forkSkillPath, 'utf8');
  assert(
    forkSkill === SK.PONTE_SKILL_MD,
    `E4 par cruzado: SKILL.md do fork (${path.basename(forkRoot)}) === PONTE_SKILL_MD byte a byte — bloco = docs app = fork = rota servida (d4)`,
  );
} else {
  console.log(`  · E4 (aviso, não contada): fork não encontrado em ${forkSkillPath} — par cruzado corre onde os repos coexistem; a prova da ROTA vive no relay (verify-relay R15)`);
}

/* ---------------- verdict ------------------------------------------------------ */

console.log('\n' + '='.repeat(68));
if (failures.length === 0) {
  console.log(`COPIAR BLOCO + SKILL ROUTE VERDES — ${checks}/${checks} asserções, zero falhas.`);
  console.log('Re-executável: node scripts/verify-t47-copiar-bloco.mjs');
  process.exit(0);
} else {
  console.log(`FALHOU: ${failures.length}/${checks} asserções não passaram:`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
