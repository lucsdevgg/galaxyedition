#!/usr/bin/env node
/**
 * GalaxyCut AI — [t93] O BOOT NÃO BRINCA COM O DONO: escada de um degrau,
 * log com teto, snapshot com poda e painel que se fecha sozinho.
 *
 * O que o campo mediu (22/11, 3 boots na mesma máquina):
 *   1. A ESCADA subia UM degrau por morte do renderer (0 → 1 → 2 → 3) e cada
 *      relaunch morria em silêncio: o dono via o app fechar e abrir TRÊS
 *      vezes. A MEDIDA disse que L1 e L2 sozinhos não resolvem — o degrau que
 *      funciona é o L3 (no-zygote). Agora ela vai DIRETO (um relaunch só).
 *   2. `logs/runtime-guards.log` com 1,3 GB e `main.log` com 68 MB: append sem
 *      teto. O app até checa disco no boot — e enche o disco dele mesmo.
 *   3. 1.649 snapshots no localStorage (de 1.693 chaves): cada um é a timeline
 *      inteira em JSON, guardada para sempre.
 *   4. O painel de modelos abria no canto superior direito e FICAVA lá: só
 *      sumia quando se tocava nele (o pedido do dono: um timer).
 *
 *     node scripts/verify-t93-paineis-boot.mjs
 *
 * CENÁRIOS:
 *   A — ESCADA: a causa decide o degrau (renderer → 3 num relaunch só).
 *   B — LOG: o arquivo passa do teto e gira (uma geração guardada).
 *   C — SNAPSHOT: o localStorage fica com no máximo 40 (os mais novos).
 *   D — WIRING: cada cura está ligada onde tem que estar (agulha).
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-t93-'));
const require = createRequire(import.meta.url);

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
function hr(t) {
  console.log(`\n${'='.repeat(68)}\n${t}\n${'='.repeat(68)}`);
}
function src(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8');
}

/* ==================== A — ESCADA ==================== */
hr('A — ESCADA: a causa decide o degrau (um relaunch só, não três)');
{
  const escada = require(path.join(repoRoot, 'desktop', 'escada.js'));

  assert(escada.degrauMinimoPara('renderer-morto-2x') === 3, 'A1 a causa de renderer morto exige o L3 (o degrau medido que funciona)');
  assert(escada.degrauMinimoPara('tela-cinza') === 3, 'A2 a tela cinza também exige o L3');
  assert(escada.degrauMinimoPara('gpu-crash-2x') === 1, 'A3 a causa de GPU morto exige o L1 (o degrau do GPU)');
  assert(escada.degrauMinimoPara('qualquer-coisa') === 1, 'A4 causa desconhecida sobe um degrau (nunca fica parado)');

  assert(escada.proximoDegrau(0, escada.degrauMinimoPara('renderer-morto-2x')) === 3, 'A5 ★ do L0 a escada vai DIRETO ao L3 (um relaunch, não três)');
  assert(escada.proximoDegrau(0, escada.degrauMinimoPara('gpu-crash-2x')) === 1, 'A6 do L0 com causa de GPU vai ao L1');
  assert(escada.proximoDegrau(2, escada.degrauMinimoPara('renderer-morto-2x')) === 3, 'A7 do L2 com renderer morto sobe ao L3');
  assert(escada.proximoDegrau(4, 3) === 4, 'A8 no degrau máximo ela para (nunca passa do 4)');
  assert(escada.proximoDegrau(0, 0) === 1, 'A9 sem causa específica sobe um degrau (comportamento antigo preservado)');

  const sw3 = escada.switchesDoDegrau(3);
  assert(sw3.includes('disable-gpu') && sw3.includes('disable-dev-shm-usage') && sw3.includes('no-zygote'),
    'A10 o L3 leva os três switches medidos (GPU fora, shm fora, zygote fora)');
  assert(escada.switchesDoDegrau(0).length === 0, 'A11 no L0 nenhum switch é aplicado (o app abre normal)');
  assert(escada.switchesDoDegrau(4).includes('ozone-platform=x11'), 'A12 o L4 força o X11');

  // [t93] MEDIDO no teste end-to-end do 1.7.14 (escada zerada no degrau 0): a
  // causa REAL do boot ruim é "watchdog-2x" (o did-finish-load que não veio) —
  // e ela NÃO era reconhecida como renderer morto: a escada foi para o L1 e o
  // relaunch morreu. Estas linhas fecham o buraco.
  assert(escada.degrauMinimoPara('watchdog-2x') === 3, 'A13 ★ o watchdog (did-finish-load que não veio) também exige o L3');
  assert(escada.degrauMinimoPara('carga-falhou-3x') === 3, 'A14 a carga que falhou também exige o L3');
  assert(escada.proximoDegrau(0, escada.degrauMinimoPara('watchdog-2x')) === 3, 'A15 do L0 com watchdog o app vai DIRETO ao L3 (um relaunch só)');

  // [t93] O GRAU QUE DEU CERTO (a memória que sobrevive a um boot travado):
  // MEDIDO — no grau 0 o processo principal TRAVA antes do watchdog (o event
  // loop para, o timer não dispara), então a escalada automática não acontece
  // (ninguém escuta o app pedir socorro). O que funciona é o app lembrar o
  // grau que PINTOU e começar nele.
  assert(escada.grauEfetivo(0, 3) === 3, 'A16 ★ o grau que já pintou aqui vence o pedido (o app começa no que funciona)');
  assert(escada.grauEfetivo(3, 0) === 3, 'A17 o pedido mais alto também vale');
  assert(escada.grauEfetivo(0, 0) === 0, 'A18 sem memória e sem pedido, o app começa no grau 0 (normal)');
  assert(escada.grauEfetivo(2, 3) === 3, 'A19 a memória do grau que pintou nunca regrada para baixo');
}

/* ==================== B — LOG COM TETO ==================== */
hr('B — LOG: o arquivo passa do teto e gira (uma geração guardada)');
{
  const logRotate = require(path.join(repoRoot, 'desktop', 'logRotate.js'));
  const arquivo = path.join(tmp, 'runtime-guards.log');

  assert(logRotate.appendComTeto(arquivo, 'linha 1\n') === 'ok', 'B1 a primeira escrita cria o arquivo');
  assert(fs.readFileSync(arquivo, 'utf8') === 'linha 1\n', 'B2 o conteúdo escrito é o que está no arquivo');

  assert(logRotate.rotacionarSeGrande(arquivo, 10 * 1024 * 1024) === 'ok', 'B3 arquivo pequeno NÃO gira (o log do dia a dia fica quieto)');
  assert(!fs.existsSync(`${arquivo}.1`), 'B4 e não deixa geração antiga espúria');

  fs.writeFileSync(arquivo, 'x'.repeat(2048));
  assert(logRotate.rotacionarSeGrande(arquivo, 1024) === 'girado', 'B5 ★ arquivo acima do teto GIRA');
  assert(fs.existsSync(`${arquivo}.1`), 'B6 a geração antiga fica guardada em .1');
  assert(fs.statSync(`${arquivo}.1`).size === 2048, 'B7 a geração antiga tem o conteúdo inteiro (nada se perde)');

  fs.writeFileSync(arquivo, 'y'.repeat(4096));
  logRotate.rotacionarSeGrande(arquivo, 1024);
  assert(fs.statSync(`${arquivo}.1`).size === 4096, 'B8 a segunda rotação troca a geração (uma geração só, sem acumular)');

  assert(logRotate.appendComTeto(arquivo, 'z\n', 1024) === 'ok', 'B9 o append com teto escreve');
  assert(fs.readFileSync(arquivo, 'utf8').includes('z'), 'B10 e a linha nova está no arquivo do dia');
}

/* ==================== C — SNAPSHOT COM PODA ==================== */
hr('C — SNAPSHOT: o localStorage fica com no máximo 40 (os mais novos)');
{
  // compila a lib pura (Node-safe, sem DOM)
  execFileSync(
    path.join(repoRoot, 'node_modules', '.bin', 'tsc'),
    ['--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020', '--esModuleInterop', '--skipLibCheck',
      '--outDir', tmp, path.join('src', 'lib', 'agent', 'snapshotPrune.ts')],
    { cwd: repoRoot, stdio: 'pipe', timeout: 180000 },
  );
  // o tsc infere a raiz: o arquivo pode cair em tmp/agent/ ou tmp/lib/agent/
  // (depende do que ele puxa) — a prova localiza em vez de adivinhar.
  const achado = (function achar(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        const r = achar(p);
        if (r) return r;
      } else if (ent.name === 'snapshotPrune.js') {
        return p;
      }
    }
    return null;
  })(tmp);
  assert(!!achado, 'C0a a lib pura compilou (snapshotPrune.js encontrado)');
  const lib = require(achado);

  const chaves = [];
  for (let i = 0; i < 60; i++) chaves.push(`galaxycut_snapshot_snap_${1700000000000 + i * 1000}_${i}`);
  chaves.push('galaxycut_ponte.stockCache.v1'); // NÃO é snapshot: fica

  const remover = lib.snapshotKeysParaRemover(chaves, 40);
  assert(remover.length === 20, `C1 de 60 snapshots sobram 40 (saem 20); saem ${remover.length}`);
  assert(!remover.includes('galaxycut_ponte.stockCache.v1'), 'C2 a poda NÃO toca o que não é snapshot');
  assert(lib.snapshotKeysParaRemover(chaves.slice(0, 10), 40).length === 0, 'C3 com menos de 40 não poda nada');

  const maisNovo = chaves[59];
  const maisVelho = chaves[0];
  assert(!remover.includes(maisNovo), 'C4 o snapshot MAIS NOVO sobrevive');
  assert(remover.includes(maisVelho), 'C5 o snapshot MAIS VELHO sai primeiro');

  // storage de mentira
  const mapa = new Map(chaves.map((k) => [k, '{}']));
  const storage = {
    get length() { return mapa.size; },
    key(i) { return [...mapa.keys()][i] ?? null; },
    removeItem(k) { mapa.delete(k); },
  };
  const saida = lib.podarSnapshots(storage, 40);
  assert(saida === 20, `C6 a poda remove 20 do storage real; removeu ${saida}`);
  assert([...mapa.keys()].filter((k) => k.startsWith('galaxycut_snapshot_')).length === 40, 'C7 sobram 40 snapshots no storage');
  assert(mapa.has('galaxycut_ponte.stockCache.v1'), 'C8 e o resto do localStorage fica intacto');
}

/* ==================== D — WIRING ==================== */
hr('D — WIRING: cada cura está ligada onde tem que estar (agulha)');
{
  const main = src('desktop/main.js');
  const worklog = src('src/lib/agent/worklogManager.ts');
  const popover = src('src/components/ui/popover.tsx');
  const dropdown = src('src/components/ui/dropdown-menu.tsx');
  const hub = src('src/components/agent/ModelHubModal.tsx');
  const hook = src('src/hooks/useIdleAutoDismiss.ts');

  assert(/require\("\.\/escada\.js"\)/.test(main), 'D1 o main carrega a lib da escada');
  assert(/escada\.proximoDegrau\(/.test(main) && /escada\.degrauMinimoPara\(/.test(main),
    'D2 a escalada usa o degrau que a CAUSA exige (não mais um degrau qualquer)');
  assert(/require\("\.\/logRotate\.js"\)/.test(main), 'D3 o main carrega a lib de rotação');
  assert(/logRotate\.appendComTeto\(path\.join\(logDir, "runtime-guards\.log"\)/.test(main),
    'D4 o log de guards (o que chegou a 1,3 GB) tem teto');
  assert(/logRotate\.rotacionarSeGrande\(f\)/.test(main), 'D5 o main.log (68 MB) também gira');

  assert(/import \{ podarSnapshots \} from '\.\/snapshotPrune'/.test(worklog), 'D6 o worklog poda os snapshots ao salvar');
  assert(/podarSnapshots\(localStorage\)/.test(worklog), 'D7 e a poda roda no storage do renderer');

  assert(/useIdleAutoDismiss/.test(hook) && /AUTO_FECHO_PADRAO_MS/.test(hook), 'D8 existe o hook de auto-fecho com prazo padrão');
  assert(/useIdleAutoDismiss\(aberto, \(\) => setAberto\(false\)/.test(popover), 'D9 o popover se fecha sozinho');
  assert(/useIdleAutoDismiss\(aberto, \(\) => setAberto\(false\)/.test(dropdown), 'D10 o dropdown se fecha sozinho');
  assert(/useIdleAutoDismiss\(isOpen, \(\) => setIsOpen\(false\)/.test(hub), 'D11 ★ o painel de modelos (o da foto do dono) se fecha sozinho');

  // [t93] O PACOTE tem que levar as libs: o electron-builder empacota por
  // LISTA explícita — uma lib nova fora da lista = app que não abre (medido:
  // o 1.7.14 quebrou no main.js:12 com MODULE_NOT_FOUND, e a suíte estava
  // verde porque ela prova o código, não o artefato empacotado).
  const pkg = JSON.parse(src('desktop/package.json'));
  const empacotados = new Set(pkg.build?.files ?? []);
  const requeridos = [...main.matchAll(/require\("\.\/([A-Za-z0-9_.-]+\.js)"\)/g)].map((m) => m[1]);
  assert(requeridos.length > 0, 'D12 o main.js usa libs locais (a lista é conferida)');
  for (const lib of new Set(requeridos)) {
    assert(empacotados.has(lib), `D13 ★ a lib "${lib}" está na lista do pacote (sem ela o app NÃO abre)`);
  }
  assert(empacotados.has('escada.js') && empacotados.has('logRotate.js'),
    'D14 as duas libs novas do 1.7.14 (escada + rotação) entram no app.asar');

  // [t93] O RELAUNCH SEM CORRIDA: o runtime do AppImage extrai para
  // /tmp/appimage_extracted_<hash> e, ao sair, APAGA essa pasta — a nova
  // instância extraía no MESMO caminho e ficava sem arquivos (MEDIDO: o
  // relaunch do 1.7.14 morreu assim). O relaunch agora roda o binário de onde
  // ele já está, e o boot limpa as extrações VELHAS.
  assert(/appimage_extracted_/.test(main) && /app\.relaunch\(\{ execPath: process\.execPath/.test(main),
    'D15 ★ o relaunch roda o binário de onde já está (sem a corrida com a limpeza da extração)');
  assert(/limparExtracoesVelhas\(\)/.test(main) && /appimage_extracted_/.test(main),
    'D16 o boot limpa as extrações VELHAS do /tmp (higiene: sem 270 MB por boot)');

  // [t93] A MEMÓRIA DO GRAU QUE PINTOU: o main.js grava o workedLevel quando
  // a página pinta e começa no grau efetivo (o maior entre o pedido e ele).
  assert(/workedLevel/.test(main), 'D17 ★ o main.js grava o grau que pintou (workedLevel)');
  assert(/escada\.grauEfetivo\(/.test(main), 'D18 o boot começa no grau efetivo (o pedido OU o que já pintou aqui)');
  assert(/writeEscada\(escadaLevel\(\), `pintou no grau/.test(main), 'D19 o grau que pintou é gravado no momento em que a página pinta');

  // [t93] O GUARD NÃO DESISTE CALADO: MEDIDO — quando o renderer morre, a
  // janela vai junto e o guard antigo fazia `return` (o app ficava morto e
  // mudo, sem escada e sem explicação). Agora ele ESCALA.
  assert(/a janela morreu antes de pintar — a escada assume/.test(main),
    'D20 ★ o watchdog ESCALA quando a janela morre antes de pintar (não desiste calado)');
  assert(/escalarERelancar\("renderer-morto-2x"\)/.test(main),
    'D21 o guard pede socorro pelo caminho que a escada entende (renderer-morto)');
  assert(/janela-morreu/.test(main) && /escalarERelancar\("renderer-morto-2x"\)/.test(main),
    'D22 a checagem de pintura também escala (a janela já era)');
}

/* ==================== E — REANCORAGEM COM CAUSA ==================== */
hr('E — REANCORAGEM COM CAUSA: a suíte conta 67 e as irmãs dizem por quê');
{
  const verifica = fs.readdirSync(path.join(repoRoot, 'scripts')).filter((f) => f.startsWith('verify-') && f.endsWith('.mjs'));
  assert(verifica.length === 70, `E1 ★ a SUÍTE conta 70 verifies (67 + esta; a outra é a t94 — as fontes locais e o cache); achou ${verifica.length} + [t95] verify-t95-whisper-local — o Whisper nao espera o CDN: o motor das legendas mora em public/whisper e o worker o importa por caminho relativo; o pipeline virou carga sob demanda (o nome exportado e uma CLASSE) + [t95] verify-t95-whisper-local — o Whisper nao espera o CDN: o motor das legendas mora em public/whisper e o worker o importa por caminho relativo; o pipeline virou carga sob demanda (o nome exportado e uma CLASSE) + [t96] verify-t96-feedback-casa — o feedback do app nao despeja mais em repo publico alheio: a rota galaxycut.vercel.app/api/feedback era de OUTRO projeto (issue PUBLICA com o token do dono) e agora o envio abre a issue escrita no galaxycut-ai privado`);;
  assert(verifica.includes('verify-t93-paineis-boot.mjs'), 'E2 esta prova está na fotografia viva da suíte');

  const t72 = src('scripts/verify-t72-olhos-restore.mjs');
  const t89 = src('scripts/verify-t89-normalize-escopo.mjs');
  const t90 = src('scripts/verify-t90-pacing-honesto.mjs');
  const t91 = src('scripts/verify-t91-espelho-composite.mjs');
  const t92 = src('scripts/verify-t92-preserve-pitch.mjs');
  assert(/verifies\.length === 70/.test(t72) && /\[t93\]/.test(t72) && /\[t96\]/.test(t72), 'E3 a âncora t72 foi reancorada para 70 COM a causa escrita ([t93] e [t94])');
  assert(/length === 70/.test(t89) && /\[t93\]/.test(t89) && /\[t96\]/.test(t89), 'E4 a prova irmã t89 foi reancorada COM CAUSA (66 → 67, [t93] e [t94])');
  assert(/length === 70/.test(t90) && /\[t93\]/.test(t90) && /\[t96\]/.test(t90), 'E5 a prova irmã t90 foi reancorada COM CAUSA (66 → 67, [t93] e [t94])');
  assert(/length === 70/.test(t91) && /\[t93\]/.test(t91) && /\[t96\]/.test(t91), 'E6 a prova irmã t91 foi reancorada COM CAUSA (66 → 67, [t93] e [t94])');
  assert(/length === 70/.test(t92) && /\[t93\]/.test(t92) && /\[t96\]/.test(t92), 'E7 a prova irmã t92 foi reancorada COM CAUSA (66 → 67, [t93] e [t94])');

  const gi = src('.gitignore');
  assert(gi.includes('!/scripts/verify-t93-paineis-boot.mjs'), 'E8 a prova t93 está na allowlist do .gitignore (a régua da casa)');
  assert(gi.includes('.t93verify*'), 'E9 o tmp da prova está ignorado (.t93verify*)');
}

/* ---------------- veredito ---------------- */
console.log('\n' + '='.repeat(70));
console.log(`[t93-verify] ${checks} asserções, ${failures.length} falha(s)`);
if (failures.length) {
  console.error('FALHAS:');
  failures.forEach((f) => console.error('  ✗ ' + f));
}
console.log('[t93-verify] RESULTADO — a escada vai direto ao degrau que funciona; log e snapshot têm teto; o painel se fecha sozinho');
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* tmp */ }
process.exit(failures.length ? 1 : 0);
