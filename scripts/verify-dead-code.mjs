#!/usr/bin/env node
/**
 * GalaxyCut AI — [t31] Verificação reproduzível da DEMOLIÇÃO + DOSSIÊ.
 *
 * PROVA DA t31-A (diretriz do líder 19/10, "demolição direta no padrão t22"):
 * caminhar a árvore REAL e provar, asserção contada, que:
 *
 *   C1 — ytgrapDownloader MORREU por inteiro: arquivo inexistente, zero
 *        imports vivos, o loop falso 15→90 e o '14.2 MB/s' hardcore mortos —
 *        e o caminho HONESTO do binário ytgrap (system_run_command IPC)
 *        INTOCADO (toolExecutor/toolsRegistry seguem falando do binário real).
 *   C2 — settings mortos: outputDirectory + generateThumbnail ausentes do
 *        tipo (VideoExportPresetConfig) E do default (subAgentRouter);
 *        óbito documentado no tipo; o esqueleto vivo restante preservado.
 *   C3 — DOSSIÊ ExportDialog × chatSimple no docs/: seções exigidas pela
 *        designação (histórico, callers, custo de portar vs deletar) e SEM
 *        decisão — a decisão é do Luke (t31-B), marcada como tal.
 *   F  — disciplina da casa: t29 segue verde no EditorShell (montagem do
 *        ExportDialog continua demolida), zero setTimeout no território
 *        novo, whitelist do verify no .gitignore.
 *
 * Reexecutável pelo líder:
 *     node scripts/verify-dead-code.mjs
 *
 * [L1] Sem negação em discriminante booleano: comparações explícitas
 * (=== true / includes) — molde 1405475. [L2] Nada a compilar: prova
 * estática de árvore (as demolições são deletos; o gate de compilação
 * tsc --noEmit roda fora, reportado no FEITO).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

/* ------------------------------------------------------------------ */
/* Mini-framework de asserção (molde das irmãs)                        */
/* ------------------------------------------------------------------ */

const failures = [];
let checks = 0;

function assert(cond, label) {
  checks++;
  if (cond === true) console.log(`  ✓ ${label}`);
  else {
    failures.push(label);
    console.log(`  ✗ FALHOU: ${label}`);
  }
}

function hr(title) {
  const line = '='.repeat(68);
  console.log(`\n${line}\n${title}\n${line}`);
}

function read(p) {
  return fs.readFileSync(path.join(repoRoot, p), 'utf8');
}

/* Caminha a árvore de código colhendo .ts/.tsx/.js/.mjs/.json (sem node_modules) */
function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory() === true) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '.git') continue;
      walk(p, acc);
    } else if (/\.(ts|tsx|js|mjs|json)$/.test(entry.name) === true) {
      acc.push(p);
    }
  }
  return acc;
}

function main() {
  const srcFiles = walk(path.join(repoRoot, 'src'));

  /* ---------------- C1 — ytgrapDownloader MORREU ---------------- */
  hr('C1 — DEMOLIÇÃO ytgrapDownloader (óbito t22: loop falso + sucesso mentiroso)');

  assert(
    fs.existsSync(path.join(repoRoot, 'src/lib/agent/ytgrapDownloader.ts')) === false,
    'C1: arquivo src/lib/agent/ytgrapDownloader.ts INEXISTENTE'
  );

  let liveRefs = 0;
  for (const f of srcFiles) {
    const src = fs.readFileSync(f, 'utf8');
    // import/require vivo (from ... ytgrapDownloader) — comentário de óbito não conta
    if (/from\s+['"][^'"]*ytgrapDownloader['"]/.test(src) === true) liveRefs++;
    if (/\bnew YtgrapDownloader\b/.test(src) === true) liveRefs++;
  }
  assert(liveRefs === 0, 'C1: zero imports/construções vivas de ytgrapDownloader em src/');

  let fakeLoop = 0;
  let fakeSpeed = 0;
  for (const f of srcFiles) {
    const src = fs.readFileSync(f, 'utf8');
    if (src.includes('for (let p = 15; p <= 90') === true) fakeLoop++;
    if (src.includes('14.2 MB/s') === true) fakeSpeed++;
  }
  assert(fakeLoop === 0, 'C1: o loop falso 15→90 morreu (zero ocorrências em src/)');
  assert(fakeSpeed === 0, "C1: a speed hardcoded '14.2 MB/s' morreu");

  const shellSrc = read('src/components/editor/EditorShell.tsx');
  assert(
    shellSrc.includes('[t31] ytgrapDownloader DEMOLIDO por inteiro') === true,
    'C1: óbito DOCUMENTADO no comentário de órfãs do EditorShell (padrão t22)'
  );
  assert(
    shellSrc.includes('success:true sem baixar nada, zero callers') === true,
    'C1: o comentário de óbito diz POR QUÊ (desonestidade + órfã)'
  );

  /* caminho honesto do BINÁRIO intocado */
  const toolExec = read('src/lib/agent/toolExecutor.ts');
  const toolsReg = read('src/lib/agent/toolsRegistry.ts');
  assert(
    toolExec.includes('ytgrap') === true && toolExec.includes('system_run_command') === true,
    'C1: menção ao BINÁRIO ytgrap via system_run_command PRESERVADA no toolExecutor (caminho real)'
  );
  // [t36] fotografia atualizada com causa: a categoria "Mídia & Downloader (ytgrap)"
  // morreu porque prometia o que a tool nunca fez (download YouTube/redes é
  // pendente de decisão do usuário); a família agora é Mídia & Stock — busca
  // e download REAIS de stock + import local. O caminho honesto do ytgrap no
  // desktop (system_run_command, caminho real da t31-A) segue PRESERVADO na
  // menção acima — a prova acompanha a realidade (molde fc9f41f/t33).
  assert(
    toolsReg.includes("'Mídia & Stock'") === true && toolsReg.includes("'Mídia & Downloader (ytgrap)'") === false,
    'C1: categoria honesta do toolsRegistry pós-t36 (Mídia & Stock — o nome antigo prometia o downloader demolido; caminho ytgrap real segue no system_run_command)'
  );

  /* ---------------- C2 — settings mortos ---------------- */
  hr('C2 — outputDirectory + generateThumbnail MORTOS (tipo + default)');

  const typesSrc = read('src/lib/agent/types.ts');
  assert(
    typesSrc.includes('  outputDirectory: string;') === false,
    'C2: campo outputDirectory AUSENTE do VideoExportPresetConfig (types.ts)'
  );
  assert(
    typesSrc.includes('  generateThumbnail: boolean;') === false,
    'C2: campo generateThumbnail AUSENTE do VideoExportPresetConfig (types.ts)'
  );
  assert(
    typesSrc.includes('[t31] outputDirectory + generateThumbnail MORRERAM') === true,
    'C2: óbito documentado no tipo (motivo registrado)'
  );

  const routerSrc = read('src/lib/agent/subAgentRouter.ts');
  assert(
    routerSrc.includes("outputDirectory: '/home/user/Videos/GalaxyCut_Exports'") === false,
    "C2: path fantasma '/home/user/Videos/GalaxyCut_Exports' MORTO no default"
  );
  assert(
    routerSrc.includes('generateThumbnail: true') === false,
    'C2: promessa de capa morta no default'
  );

  /* esqueleto vivo restante preservado (escopo nomeado = só os 2 campos) */
  assert(
    routerSrc.includes("resolution: '1080p'") === true &&
      routerSrc.includes("filename: 'video_editado.mp4'") === true,
    'C2: esqueleto restante do exportSettings PRESERVADO (dado inerte, não mentira)'
  );
  assert(
    typesSrc.includes('exportSettings: VideoExportPresetConfig;') === true,
    'C2: campo exportSettings segue tipado no master config (achado (A) aguarda líder)'
  );

  let strays = 0;
  for (const f of srcFiles) {
    if (f.endsWith(path.join('src', 'lib', 'agent', 'types.ts'))) continue; // só o comentário de óbito
    const src = fs.readFileSync(f, 'utf8');
    if (/\bgenerateThumbnail\b/.test(src) === true) strays++;
    if (/\boutputDirectory\b/.test(src) === true) strays++;
  }
  assert(strays === 0, 'C2: zero usos vivos de generateThumbnail/outputDirectory em src/ (fora do óbito)');

  /* ---------------- C3 — DOSSIÊ ---------------- */
  hr('C3 — DOSSIÊ ExportDialog × chatSimple (decisão t31-B = Luke)');

  const dossierPath = 'docs/dossier-exportdialog-chatsimple.md';
  assert(fs.existsSync(path.join(repoRoot, dossierPath)) === true, 'C3: docs/dossier-exportdialog-chatsimple.md EXISTE');
  const dossier = read(dossierPath);

  assert(dossier.includes('## 1. ExportDialog.tsx') === true, 'C3: seção ExportDialog presente');
  assert(dossier.includes('### 1.2 Histórico') === true, 'C3: eixo HISTÓRICO presente');
  assert(dossier.includes('Callers: ZERO') === true, 'C3: eixo CALLERS presente (medido: zero)');
  assert(dossier.includes('Cenário PORTAR') === true, 'C3: cenário PORTAR presente');
  assert(dossier.includes('Cenário DELETAR') === true, 'C3: cenário DELETAR presente');
  assert(dossier.includes('custo') === true && dossier.includes('7 funções') === true, 'C3: custo + cascata dos 7 órfãos do exporter.ts declarados');
  assert(dossier.includes('chatSimple') === true && dossier.includes('21 linhas') === true, 'C3: chatSimple medido (wrapper 21 linhas, zero callers)');
  assert(dossier.includes('sem recomendação') === true, 'C3: SEM recomendação (a casa não decide pelo Luke)');
  assert(dossier.includes('Decisão: LUKE (t31-B)') === true, 'C3: decisão marcada como do Luke (t31-B)');

  /* ---------------- F — disciplina da casa ---------------- */
  hr('F — disciplina (t33 viva, zero setTimeout novo, whitelist)');

  // [t33] A REALIDADE MUDOU COM PALAVRA DO LUKE (decisão t31-B, 20/10:
  // "pode existir export manual mesmo"): o ExportDialog foi PORTADO com
  // trigger real — a asserção de AUSÊNCIA vira asserção de MONTAGEM HONESTA
  // (import + estado com dono + sem o setExportOpen morto da v7.6). A
  // disciplina não é "não muda nunca": é PROVA ACOMPANHA A REALIDADE.
  assert(
    shellSrc.includes('<ExportDialog') === true && shellSrc.includes('setExportDialogOpen') === true,
    'F: t33 viva — ExportDialog MONTADO com estado de abertura REAL (portado por decisão t31-B)'
  );
  assert(
    shellSrc.includes('setExportOpen') === false,
    'F: o setExportOpen morto da v7.6 segue MORTO (a abertura tem dono novo)'
  );

  const typesNoTimer = read('src/lib/agent/types.ts');
  const routerNoTimer = read('src/lib/agent/subAgentRouter.ts');
  assert(
    typesNoTimer.includes('setTimeout') === false && routerNoTimer.includes('setTimeout') === false,
    'F: zero setTimeout no território t31 (types/subAgentRouter)'
  );

  const gitignore = read('.gitignore');
  assert(
    gitignore.includes('!/scripts/verify-dead-code.mjs') === true,
    'F: whitelist do verify-dead-code.mjs no .gitignore (mecânica das irmãs)'
  );

  /* ---------------- resumo ---------------- */
  hr(`RESULTADO — ${checks - failures.length}/${checks} asserções`);
  if (failures.length > 0) {
    console.log('FALHAS:');
    failures.forEach((f) => console.log(`  ✗ ${f}`));
  }
  process.exit(failures.length > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error('[t31-verify] ERRO FATAL:', e);
  process.exit(1);
});
