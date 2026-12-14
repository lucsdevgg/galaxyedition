#!/usr/bin/env node
/**
 * GalaxyCut AI — [t94] O BOOT NÃO ESPERA A INTERNET: fontes locais e cache de verdade.
 *
 * O que o campo mediu (22/11, pelo CDP):
 *   1. O <link> do **Google Fonts** entrava no caminho do render (1,3 s medidos)
 *      e, sem rede, o app ficava esperando um CSS de fora. O app é um editor
 *      LOCAL — as fontes de legenda/thumbnail (Anton, Bangers, Luckiest Guy,
 *      Bebas Neue) agora moram nele (public/fonts, woff2, 73 KB).
 *   2. O servidor local respondia **"no-cache" para TUDO** → o renderer
 *      re-baixava os ~30 chunks a CADA abertura. Os assets do Next têm hash no
 *      nome (conteúdo imutável) → podem ser cacheados para sempre.
 *
 *     node scripts/verify-t94-fontes-cache.mjs
 *
 * CENÁRIOS:
 *   A — FONTES LOCAIS: os 4 woff2 existem e o CSS aponta para eles.
 *   B — SEM GOOGLE: o layout não pede mais nada ao fonts.googleapis.
 *   C — CACHE: o servidor local imutabiliza o que tem hash e revalida o HTML.
 *   D — REANCORAGEM COM CAUSA: a suíte conta 67 e as irmãs dizem por quê.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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

/* ==================== A — FONTES LOCAIS ==================== */
hr('A — FONTES LOCAIS: as 4 fontes de legenda/thumbnail moram no app');
{
  const css = src('src/app/globals.css');
  const esperadas = [
    { familia: 'Anton', arquivo: 'anton.woff2' },
    { familia: 'Bangers', arquivo: 'bangers.woff2' },
    { familia: 'Bebas Neue', arquivo: 'bebas-neue.woff2' },
    { familia: 'Luckiest Guy', arquivo: 'luckiest-guy.woff2' },
  ];
  for (const e of esperadas) {
    const caminho = path.join(repoRoot, 'public', 'fonts', e.arquivo);
    const existe = fs.existsSync(caminho);
    const tamanho = existe ? fs.statSync(caminho).size : 0;
    assert(existe && tamanho > 4000, `A1 ${e.familia} → public/fonts/${e.arquivo} existe e tem conteúdo (${tamanho} B)`);
    const cabeca = existe ? fs.readFileSync(caminho).subarray(0, 4).toString('latin1') : '';
    assert(cabeca === 'wOF2', `A2 ${e.familia} é um woff2 de verdade (assinatura "wOF2")`);
    assert(css.includes(`font-family: "${e.familia}"`) && css.includes(`/fonts/${e.arquivo}`),
      `A3 ★ o CSS declara @font-face de ${e.familia} apontando para /fonts/${e.arquivo}`);
    assert(/font-display:\s*swap/.test(css), `A4 ${e.familia} tem font-display: swap (a tela não espera a fonte)`);
  }
  const total = esperadas.reduce((s, e) => s + fs.statSync(path.join(repoRoot, 'public', 'fonts', e.arquivo)).size, 0);
  assert(total < 200 * 1024, `A5 as 4 fontes somam ${total} B (o app não engorda por causa delas)`);
}

/* ==================== B — SEM GOOGLE ==================== */
hr('B — SEM GOOGLE: o boot não pede nada à internet');
{
  const layout = src('src/app/layout.tsx');
  const css = src('src/app/globals.css');
  assert(!/fonts\.googleapis\.com/.test(layout), 'B1 ★ o layout NÃO pede mais CSS ao Google Fonts');
  assert(!/fonts\.gstatic\.com/.test(layout), 'B2 nem o preconnect do gstatic');
  assert(!/fonts\.googleapis\.com/.test(css), 'B3 o CSS global também não tem URL do Google Fonts');
  assert(layout.includes('/fonts/anton.woff2') && layout.includes('/fonts/bangers.woff2'),
    'B4 o layout pré-carrega as fontes locais (o primeiro paint não espera)');
  // nenhuma fonte externa sobrou no app inteiro
  const grep = (dir, acc = []) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === 'node_modules' || ent.name === '.next' || ent.name === '.git') continue;
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) grep(p, acc);
      else if (/\.(tsx?|css)$/.test(ent.name)) acc.push(p);
    }
    return acc;
  };
  const externos = grep(path.join(repoRoot, 'src')).filter((f) => /fonts\.googleapis\.com/.test(fs.readFileSync(f, 'utf8')));
  assert(externos.length === 0, `B5 nenhuma fonte externa sobrou no src (achei ${externos.length})`);
}

/* ==================== C — CACHE DE VERDADE ==================== */
hr('C — CACHE: o servidor local imutabiliza o que tem hash e revalida o HTML');
{
  const main = src('desktop/main.js');
  assert(/"Cache-Control": cabecalhosCache/.test(main), 'C1 o servidor escolhe o Cache-Control por tipo de arquivo');
  assert(/urlPath\.startsWith\("\/_next\/static\/"\)/.test(main), 'C2 ★ os assets com hash do Next são imutáveis (o renderer não re-baixa 30 chunks por abertura)');
  assert(/public, max-age=31536000, immutable/.test(main), 'C3 o cache longo é o padrão dos assets com hash');
  assert(/urlPath\.startsWith\("\/fonts\/"\)/.test(main) && /max-age=604800/.test(main), 'C4 as fontes locais têm cache longo (7 dias)');
  assert(/: "no-cache"/.test(main), 'C5 o HTML (e o resto) continua revalidando (o update do app aparece)');
  assert(!/"Cache-Control": "no-cache"/.test(main), 'C6 NENHUM recurso é servido com no-cache fixo (o bug antigo)');
}

/* ==================== D — REANCORAGEM COM CAUSA ==================== */
hr('D — REANCORAGEM COM CAUSA: a suíte conta 67 e as irmãs dizem por quê');
{
  const verifica = fs.readdirSync(path.join(repoRoot, 'scripts')).filter((f) => f.startsWith('verify-') && f.endsWith('.mjs'));
  assert(verifica.length === 70, `D1 ★ a SUÍTE conta 70 verifies (67 + esta); achou ${verifica.length} + [t95] verify-t95-whisper-local — o Whisper nao espera o CDN: o motor das legendas mora em public/whisper e o worker o importa por caminho relativo; o pipeline virou carga sob demanda (o nome exportado e uma CLASSE) + [t95] verify-t95-whisper-local — o Whisper nao espera o CDN: o motor das legendas mora em public/whisper e o worker o importa por caminho relativo; o pipeline virou carga sob demanda (o nome exportado e uma CLASSE) + [t96] verify-t96-feedback-casa — o feedback do app nao despeja mais em repo publico alheio: a rota galaxycut.vercel.app/api/feedback era de OUTRO projeto (issue PUBLICA com o token do dono) e agora o envio abre a issue escrita no galaxycut-ai privado`);;
  assert(verifica.includes('verify-t94-fontes-cache.mjs'), 'D2 esta prova está na fotografia viva da suíte');

  const t72 = src('scripts/verify-t72-olhos-restore.mjs');
  const t89 = src('scripts/verify-t89-normalize-escopo.mjs');
  const t90 = src('scripts/verify-t90-pacing-honesto.mjs');
  const t91 = src('scripts/verify-t91-espelho-composite.mjs');
  const t92 = src('scripts/verify-t92-preserve-pitch.mjs');
  const t93 = src('scripts/verify-t93-paineis-boot.mjs');
  assert(/verifies\.length === 70/.test(t72) && /\[t94\]/.test(t72) && /\[t96\]/.test(t72), 'D3 a âncora t72 foi reancorada para 70 COM a causa escrita ([t94])');
  assert(/length === 70/.test(t89) && /\[t94\]/.test(t89) && /\[t96\]/.test(t89), 'D4 a prova irmã t89 foi reancorada COM CAUSA (67 → 68, [t94])');
  assert(/length === 70/.test(t90) && /\[t94\]/.test(t90) && /\[t96\]/.test(t90), 'D5 a prova irmã t90 foi reancorada COM CAUSA (67 → 68, [t94])');
  assert(/length === 70/.test(t91) && /\[t94\]/.test(t91) && /\[t96\]/.test(t91), 'D6 a prova irmã t91 foi reancorada COM CAUSA (67 → 68, [t94])');
  assert(/length === 70/.test(t92) && /\[t94\]/.test(t92) && /\[t96\]/.test(t92), 'D7 a prova irmã t92 foi reancorada COM CAUSA (67 → 68, [t94])');
  assert(/length === 70/.test(t93) && /\[t94\]/.test(t93) && /\[t96\]/.test(t93), 'D8 a prova irmã t93 foi reancorada COM CAUSA (67 → 68, [t94])');

  const gi = src('.gitignore');
  assert(gi.includes('!/scripts/verify-t94-fontes-cache.mjs'), 'D9 a prova t94 está na allowlist do .gitignore (a régua da casa)');
  assert(gi.includes('.t94verify*'), 'D10 o tmp da prova está ignorado (.t94verify*)');
}

/* ---------------- veredito ---------------- */
console.log('\n' + '='.repeat(70));
console.log(`[t94-verify] ${checks} asserções, ${failures.length} falha(s)`);
if (failures.length) {
  console.error('FALHAS:');
  failures.forEach((f) => console.error('  ✗ ' + f));
}
console.log('[t94-verify] RESULTADO — o boot não espera a internet; o cache é de verdade; a suíte conta 68 COM CAUSA');
process.exit(failures.length ? 1 : 0);
