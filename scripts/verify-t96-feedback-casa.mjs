#!/usr/bin/env node
/**
 * GalaxyCut AI — [t96] O FEEDBACK VOLTA PRA CASA.
 *
 * O que o dono confirmou em campo (14/12): a rota que o diálogo de feedback
 * chamava — galaxycut.vercel.app/api/feedback — é de OUTRO projeto (o editor de
 * navegador). O handler de lá diz no próprio comentário: "o texto do feedback
 * vai pra uma issue pública com o token do dono". Ou seja: texto digitado no
 * app PRIVADO virava issue PÚBLICA num repo que não é deste produto.
 *
 * A cura (decisão do dono, via líder): o envio abre a issue JÁ ESCRITA no
 * galaxycut-ai (privado). Nenhum POST para projeto alheio, nenhum token novo.
 *
 *     node scripts/verify-t96-feedback-casa.mjs
 *
 * CENÁRIOS:
 *   A — O ALVO É O NOSSO REPO: REPO = lucasgabrieldevgg/galaxycut-ai.
 *   B — SEM ROTA ALEIA: nenhuma URL galaxycut.vercel.app no componente.
 *   C — O ENVIO ABRE A ISSUE: send() chama openIssue() e NÃO faz fetch.
 *   D — TEXTO HONESTO: o toast não promete "chegou" (o dono ainda confirma).
 *   E — O OUTRO REPO NÃO SOBRA: nenhuma menção a lucasgabrieldevgg/galaxycut
 *       (sem -ai) no componente.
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

const compPath = path.join(repoRoot, 'src/components/editor/FeedbackDialog.tsx');
const comp = fs.readFileSync(compPath, 'utf8');
const i18n = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/i18n.ts'), 'utf8');

hr('A — O ALVO É O NOSSO REPO');
assert(/const REPO = "lucasgabrieldevgg\/galaxycut-ai";/.test(comp), 'A1 REPO aponta para galaxycut-ai (privado)');
assert(!/const REPO = "lucasgabrieldevgg\/galaxycut";/.test(comp), 'A2 REPO NÃO aponta para o repo do editor de navegador');

hr('B — SEM ROTA ALEIA');
assert(!comp.includes('galaxycut.vercel.app'), 'B1 nenhuma URL galaxycut.vercel.app no componente');
assert(!/FEEDBACK_URL|api\/feedback/.test(comp), 'B2 nenhuma referência à rota /api/feedback');

hr('C — O ENVIO ABRE A ISSUE');
const sendBody = (comp.match(/async function send\(\)[\s\S]*?\n  \}/) || [''])[0];
assert(sendBody.length > 0, 'C1 send() existe');
assert(/openIssue\(\)/.test(sendBody), 'C2 send() chama openIssue()');
assert(!/\bfetch\(/.test(comp), 'C3 o componente não faz fetch para lugar nenhum');

hr('D — TEXTO HONESTO');
const descs = [...i18n.matchAll(/"fb\.sentDesc": "([^"]*)"/g)].map((m) => m[1]);
assert(descs.length === 3, `D1 fb.sentDesc nos 3 idiomas (achei ${descs.length})`);
assert(descs.every((d) => !/chegou direto|reached us directly|nos llegó directo/i.test(d)), 'D2 nenhum toast promete "chegou" antes da confirmação do dono');
assert(descs.every((d) => /privad|private/i.test(d)), 'D3 os 3 dizem que o repo é privado');

hr('E — O OUTRO REPO NÃO SOBRA');
const others = [...comp.matchAll(/lucasgabrieldevgg\/galaxycut(?![-\w])/g)];
assert(others.length === 0, `E1 nenhuma menção a lucasgabrieldevgg/galaxycut (achei ${others.length})`);

console.log(`\n${'='.repeat(68)}`);
if (failures.length) {
  console.log(`verify-t96-feedback-casa — ${checks} asserções, ${failures.length} FALHA(S)`);
  failures.forEach((f) => console.log(`  ✗ ${f}`));
  process.exit(1);
}
console.log(`verify-t96-feedback-casa — ${checks} asserções, 0 falhas`);
console.log('O FEEDBACK VOLTA PRA CASA — nenhum texto do dono sai para repo público alheio.');
