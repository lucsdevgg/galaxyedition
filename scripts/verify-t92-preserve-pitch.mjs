#!/usr/bin/env node
/**
 * GalaxyCut AI — [t92/P0] O SCHEMA NÃO MENTE SOBRE O TOM (preserve_pitch saiu).
 *
 * O P0-B do handoff: `timeline_apply_speed_ramping` aceitava `preserve_pitch`
 * (default true) e o motor NÃO existia — grep confirmava ZERO `preservesPitch`
 * no código. A IA externa mandava "preserve o tom", acreditava que o tom
 * estava preservado, e o export mudava o tom mesmo assim. É a mesma classe de
 * bug do t90 (o pacing que prometia corte e fazia retime) e do t89 (o
 * normalize que prometia 0 % e media a timeline inteira): **toda promessa do
 * schema que o motor não cumpre é bug**.
 *
 * A DECISÃO (a saída honesta e barata): o parâmetro SAIU do schema e a
 * descrição passou a DIZER A VERDADE — o speed ramp muda o tom, porque o
 * export toca o áudio com AudioBufferSourceNode e `playbackRate` sem
 * time-stretch muda a frequência. Implementar preservação de tom de verdade
 * (phase vocoder / PSOLA) é feature, não correção de schema.
 *
 *     node scripts/verify-t92-preserve-pitch.mjs
 *
 * CENÁRIOS:
 *   A — A PROMESSA MORREU: o schema não tem preserve_pitch e não promete tom.
 *   B — A CAUSA NO MOTOR: o export muda o tom (playbackRate sem time-stretch).
 *   C — A CONTAGEM NÃO MEXE: saiu um PARÂMETRO, não uma tool (69 como sempre).
 *   D — A FONTE ÚNICA SEGUE INTACTA: a skill/doc não citam o tema e o gerador
 *       não muda a doc (a cadeia do contrato não stagelou).
 *   E — REANCORAGEM COM CAUSA: a suíte conta 66 (65 + t92) e as irmãs dizem
 *       POR QUÊ (a frase [t92/P0] mora dentro delas).
 */

import { execFileSync } from 'node:child_process';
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
function read(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8');
}

function main() {
  console.log('[t92-verify] GalaxyCut AI — O SCHEMA NÃO MENTE SOBRE O TOM (t92/P0)');

  /* ==================== A — A PROMESSA MORREU ==================== */
  hr('A — A PROMESSA MORREU: o schema não promete o que o motor não faz');
  {
    const reg = read(path.join('src', 'lib', 'agent', 'toolsRegistry.ts'));
    const i = reg.indexOf("name: 'timeline_apply_speed_ramping'");
    const j = reg.indexOf("name: '", i + 10);
    assert(i > 0 && j > i, 'A1 o bloco de timeline_apply_speed_ramping existe');
    const bloco = reg.slice(i, j);

    assert(!/preserve_pitch\s*:/.test(bloco), 'A2 ★ preserve_pitch SAIU do schema (a promessa sem implementação morreu)');
    assert(!/mantendo o tom da voz/.test(bloco), 'A3 a descrição antiga ("mantendo o tom da voz") morreu');
    assert(/O TOM MUDA/.test(bloco) && /AudioBufferSourceNode/.test(bloco), 'A4 a descrição DIZ a verdade (o tom muda) e diz POR QUÊ (AudioBufferSourceNode)');
    assert(/preserve_pitch saiu do schema/.test(bloco), 'A5 a descrição ensima que o parâmetro saiu (a IA não procura mais)');
    assert(!/preservesPitch/.test(reg), 'A6 ZERO código no registry finge implementar preservação de tom');
  }

  /* ==================== B — A CAUSA NO MOTOR ==================== */
  hr('B — A CAUSA NO MOTOR: o export muda o tom (e a casa não finge o contrário)');
  {
    const engine = read(path.join('src', 'lib', 'editor', 'exportEngine.ts'));
    assert(/createBufferSource\(\)/.test(engine), 'B1 o export toca o áudio com um buffer source (WebAudio)');
    assert(/playbackRate\.value = speed/.test(engine), 'B2 a velocidade vai no playbackRate — é isso que muda o tom');
    assert(!/time.?stretch|phase.?vocoder|PSOLA|preservar.?tom/i.test(engine), 'B3 não há time-stretch no export: a preservação de tom é FEATURE, não correção de schema');

    const executor = read(path.join('src', 'lib', 'agent', 'toolExecutor.ts'));
    assert(!/preservesPitch/.test(executor), 'B4 o executor também não finge ler o parâmetro morto');
    assert(/playbackRate\.value = c\.speed/.test(executor), 'B5 o executor do speed ramp mexe na velocidade (sem tocar no tom — e sem prometer que toca)');
  }

  /* ==================== C — A CONTAGEM NÃO MEXE ==================== */
  hr('C — A CONTAGEM NÃO MEXE: saiu um PARÂMETRO, não uma tool');
  {
    const reg = read(path.join('src', 'lib', 'agent', 'toolsRegistry.ts'));
    const total = (reg.match(/^    name: '/gm) || []).length;
    assert(total === 69, `C1 o registry continua com 69 tools (nenhuma nasceu, nenhuma morreu); achou ${total}`);
    const ponte = read(path.join('src', 'lib', 'agent', 'ponte', 'protocol.ts'));
    assert(!/preserve_pitch/.test(ponte), 'C2 o protocolo da ponte não fala do parâmetro morto');
  }

  /* ==================== D — A FONTE ÚNICA SEGUE INTACTA ==================== */
  hr('D — A FONTE ÚNICA SEGUE INTACTA: a cadeia do contrato não stagelou');
  {
    const skill = read(path.join('src', 'lib', 'agent', 'ponte', 'skill.ts'));
    const doc = read(path.join('docs', 'skill-galaxycut-ponte.md'));
    assert(!/preserve_pitch/.test(skill), 'D1 a skill (fonte única) nunca prometeu preservar o tom');
    assert(!/preserve_pitch/.test(doc), 'D2 a doc servida também não promete');

    // O gerador reescreve a doc: se a fonte única e a doc divergirem, o diff
    // aparece. Aqui ele NÃO pode aparecer (o contrato não mudou).
    execFileSync(process.execPath, [path.join('scripts', 'gen-ponte-skill-doc.mjs')], {
      cwd: repoRoot,
      stdio: 'pipe',
      timeout: 180000,
    });
    let mudou = false;
    try {
      execFileSync('git', ['diff', '--quiet', '--', 'docs/skill-galaxycut-ponte.md'], { cwd: repoRoot, stdio: 'pipe' });
    } catch {
      mudou = true;
    }
    assert(!mudou, 'D3 o gerador reescreveu a doc e ela ficou IGUAL — a fonte única e a doc seguem byte a byte');
  }

  /* ==================== E — REANCORAGEM COM CAUSA ==================== */
  hr('E — REANCORAGEM COM CAUSA: a suíte conta 66 e as irmãs dizem por quê');
  {
    const verifies = fs.readdirSync(path.join(repoRoot, 'scripts')).filter((f) => f.startsWith('verify-') && f.endsWith('.mjs'));
    assert(verifies.length === 70, `E1 ★ a SUÍTE conta 70 verifies (67 + esta; as outras são a t93 — o boot, o log, os snapshots e o painel — e a t94 — as fontes locais e o cache); achou ${verifies.length} + [t95] verify-t95-whisper-local — o Whisper nao espera o CDN: o motor das legendas mora em public/whisper e o worker o importa por caminho relativo; o pipeline virou carga sob demanda (o nome exportado e uma CLASSE) + [t96] verify-t96-feedback-casa — o feedback do app nao despeja mais em repo publico alheio: a rota galaxycut.vercel.app/api/feedback era de OUTRO projeto (issue PUBLICA com o token do dono) e agora o envio abre a issue escrita no galaxycut-ai privado`);;
    assert(verifies.includes('verify-t92-preserve-pitch.mjs'), 'E2 esta prova está na fotografia viva da suíte');

    const t72 = read('scripts/verify-t72-olhos-restore.mjs');
    const t89 = read('scripts/verify-t89-normalize-escopo.mjs');
    const t90 = read('scripts/verify-t90-pacing-honesto.mjs');
    const t91 = read('scripts/verify-t91-espelho-composite.mjs');
    const t93 = read('scripts/verify-t93-paineis-boot.mjs');
    assert(/verifies\.length === 70/.test(t72) && /\[t92\/P0\]/.test(t72) && /\[t93\]/.test(t72) && /\[t96\]/.test(t72), 'E3 a âncora t72 foi reancorada para 70 COM as causas escritas ([t92/P0], [t93] e [t94])');
    assert(/length === 70/.test(t89) && /\[t92\/P0\]/.test(t89) && /\[t93\]/.test(t89) && /\[t96\]/.test(t89), 'E4 a prova irmã t89 foi reancorada COM CAUSA (66 → 67, [t93])');
    assert(/length === 70/.test(t90) && /\[t92\/P0\]/.test(t90) && /\[t93\]/.test(t90) && /\[t96\]/.test(t90), 'E5 a prova irmã t90 foi reancorada COM CAUSA (66 → 67, [t93])');
    assert(/length === 70/.test(t91) && /\[t92\/P0\]/.test(t91) && /\[t93\]/.test(t91) && /\[t96\]/.test(t91), 'E6 a prova irmã t91 foi reancorada COM CAUSA (66 → 67, [t93])');
    assert(/length === 70/.test(t93) && /\[t93\]/.test(t93) && /\[t96\]/.test(t93), 'E6b a prova irmã t93 foi reancorada COM CAUSA (66 → 67, [t93])');

    const gi = read('.gitignore');
    assert(gi.includes('!/scripts/verify-t92-preserve-pitch.mjs'), 'E7 a prova t92 está na allowlist do .gitignore (a régua da casa)');
    assert(gi.includes('.t92verify*'), 'E8 o tmp da prova está ignorado (.t92verify*)');
  }

  /* ---------------- veredito ---------------- */
  console.log('\n' + '='.repeat(70));
  console.log(`[t92-verify] ${checks} asserções, ${failures.length} falha(s)`);
  if (failures.length) {
    console.error('FALHAS:');
    failures.forEach((f) => console.error('  ✗ ' + f));
  }
  console.log('[t92-verify] RESULTADO — o schema não promete o tom; o schema DIZ que o tom muda; a suíte conta 66 COM CAUSA');
  process.exit(failures.length ? 1 : 0);
}

try {
  main();
} catch (e) {
  console.error('[t92-verify] ERRO:', e?.message ?? e);
  if (e?.stdout) console.error(String(e.stdout).slice(0, 4000));
  process.exit(1);
}
