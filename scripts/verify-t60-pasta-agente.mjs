#!/usr/bin/env node
/* ------------------------------------------------------------------ */
/* [t60] verify-t60-pasta-agente.mjs — a prova da Pasta do Agente.    */
/* ------------------------------------------------------------------ */
/**
 * Estrutura (contada, molde t53/t55/t57):
 *   A — a LIB compila sozinha (tsc em tmp) e require() vive em Node
 *   B — allowlist: canonicalize/isInsideGrant/safeRelPath (ataques)
 *   C — sandbox de leitura: MEDIA_EXTENSIONS/splitMediaEntries (d5)
 *   D — escrita: sanitizeFileName/uniqueChildName (d3/d8)
 *   E — grantSectionForPrompt: cap, truncagem honesta, NOME=contrato
 *   F — wiring main+preload (entra no commit C4)
 *   G — wiring agente+UI+fronteiras (entra no commit C5)
 *   H — Emenda A/B: ponte proibida + contagens + header honesto (C5)
 *
 * Roda em Node puro contra a árvore corrente. Exit 0 = tudo verde.
 */

import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const require = createRequire(import.meta.url);

let pass = 0;
let fail = 0;
const failures = [];
function ok(cond, label) {
  if (cond) { pass++; }
  else { fail++; failures.push(label); console.error(`  ✗ ${label}`); }
}
function hr(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 66 - t.length))}`); }

/* ------------------------------------------------------------------ */
/* A — a LIB compila sozinha e require() vive                          */
/* ------------------------------------------------------------------ */
const TMP = join(ROOT, '.t60verify');
let PG = null;
try {
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
  execFileSync('npx', ['tsc', '--target', 'es2020', '--module', 'commonjs',
    '--moduleResolution', 'node', '--strict', '--skipLibCheck',
    '--outDir', TMP, 'src/lib/agent/pastaGuard.ts'], { cwd: ROOT, stdio: 'pipe', timeout: 120000 });
  PG = require(join(TMP, 'pastaGuard.js'));
  hr('A — lib pura compila sozinha + require() vivo');
  ok(!!PG, 'A1 pastaGuard compila com tsc --strict e require() funciona em Node');
  ok(typeof PG.canonicalize === 'function' && typeof PG.isInsideGrant === 'function'
    && typeof PG.splitMediaEntries === 'function' && typeof PG.sanitizeFileName === 'function'
    && typeof PG.uniqueChildName === 'function' && typeof PG.grantSectionForPrompt === 'function'
    && typeof PG.safeRelPath === 'function' && typeof PG.kindOfExt === 'function',
    'A2 as 8 funções exportadas vivem');
} catch (e) {
  hr('A — lib pura');
  ok(false, `A1 compilação da lib falhou: ${String(e).slice(0, 200)}`);
}

/* pureza: sem fs/DOM/relógio no FONTE */
if (PG) {
  const src = readFileSync(join(ROOT, 'src/lib/agent/pastaGuard.ts'), 'utf8');
  ok(!/\brequire\s*\(|from\s+['"]node:/.test(src), 'A3 zero require/import de node: — lib é módulo puro');
  ok(!/Date\.now|new Date\(|Math\.random/.test(src), 'A4 zero Date.now/new Date/Math.random — determinística');
  ok(!/\bdocument\b|\bwindow\b/.test(src), 'A5 zero DOM — Node-safe');
}

/* ------------------------------------------------------------------ */
/* B — allowlist: os ataques morrem na porta                           */
/* ------------------------------------------------------------------ */
if (PG) {
  hr('B — allowlist de UMA pasta (isInsideGrant/safeRelPath)');
  const G = '/home/dono/mina-pasta';
  ok(PG.isInsideGrant(G, G) === true, 'B1 a própria concessão está dentro (raiz legível)');
  ok(PG.isInsideGrant(G, '/home/dono/mina-pasta/poses/ponto-final.png') === true, 'B2 filho profundo dentro');
  ok(PG.isInsideGrant(G, '/home/dono/mina-pasta-2') === false, 'B3 ATAQUE prefixo falso (mina-pasta-2) rejeitado — a guarda de separador');
  ok(PG.isInsideGrant(G, '/home/dono/outro') === false, 'B4 irmã fora');
  ok(PG.isInsideGrant(G, '/home/dono/mina-pasta/../../../etc') === false, 'B5 ATAQUE .. escapa — canonicalize sobe e cai fora');
  ok(PG.isInsideGrant(G, 'C:\\Users\\dono\\mina-pasta\\x.png') === false, 'B6 separador Windows não casa com grant POSIX');
  ok(PG.isInsideGrant('C:\\Users\\dono\\pasta', 'C:\\Users\\dono\\pasta\\x.mp4') === true, 'B7 grant Windows: separadores \\ e / canônicos casam (drive minúsculo)');
  ok(PG.isInsideGrant('', '/x') === false && PG.isInsideGrant(G, '') === false, 'B8 vazios rejeitados');

  ok(PG.safeRelPath('poses/ponto-final.png') === 'poses/ponto-final.png', 'B9 relPath limpo passa');
  ok(PG.safeRelPath('..') === null && PG.safeRelPath('a/../..') === null, 'B10 relPath com .. rejeitado');
  ok(PG.safeRelPath('C:/abs/x.png') === null, 'B11 relPath absoluto (drive) rejeitado');
  ok(PG.safeRelPath('') === null && PG.safeRelPath(null) === null, 'B12 relPath vazio/nulo rejeitado');
  ok(PG.safeRelPath('a\\b.png') === 'a/b.png', 'B13 separador \\ normalizado');

  ok(PG.canonicalize('a//b/./c/') === 'a/b/c', 'B14 canonicalize: //, . e trailing / somem');
  ok(PG.canonicalize('/x/y') === 'x/y', 'B15 canonicalize: / inicial some (relativo canônico)');
}

/* ------------------------------------------------------------------ */
/* C — sandbox de leitura: só mídia é visível                          */
/* ------------------------------------------------------------------ */
if (PG) {
  hr('C — MEDIA_EXTENSIONS/splitMediaEntries (d5: não-mídia invisível)');
  const exts = [...PG.MEDIA_EXTENSIONS];
  ok(exts.length === 17, `C1 17 extensões (16 do dialog:pick-media + avif); achou ${exts.length}`);
  for (const e of ['mp4', 'mkv', 'webm', 'mov', 'avi', 'mp3', 'wav', 'aac', 'ogg', 'flac', 'm4a', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']) {
    ok(PG.MEDIA_EXTENSIONS.has(e), `C2 extensão de mídia aceita: ${e}`);
  }
  ok(!PG.MEDIA_EXTENSIONS.has('exe') && !PG.MEDIA_EXTENSIONS.has('js') && !PG.MEDIA_EXTENSIONS.has('sh')
    && !PG.MEDIA_EXTENSIONS.has('srt') && !PG.MEDIA_EXTENSIONS.has('json'), 'C3 executáveis/scripts/legenda fora do Set');

  const split = PG.splitMediaEntries([
    { relPath: 'poses/ponto-final.png', name: 'ponto-final.png' },
    { relPath: 'take-voz.wav', name: 'take-voz.wav' },
    { relPath: 'gameplay/parte-1.mp4', name: 'parte-1.mp4' },
    { relPath: 'notas.txt', name: 'notas.txt' },
    { relPath: 'setup.exe', name: 'setup.exe' },
  ]);
  ok(split.media.length === 3 && split.ignoredCount === 2, `C4 3 mídias + 2 ignoradas; achou ${split.media.length}/${split.ignoredCount}`);
  ok(split.media.every((m) => !['notas.txt', 'setup.exe'].includes(m.name)), 'C5 NOMES de não-mídia JAMAIS aparecem no resultado (d5)');
  ok(split.media.find((m) => m.name === 'ponto-final.png').depth === 2
    && split.media.find((m) => m.name === 'take-voz.wav').depth === 1, 'C6 profundidade correta (1 = raiz)');
  ok(split.media.find((m) => m.name === 'ponto-final.png').kind === 'image'
    && split.media.find((m) => m.name === 'take-voz.wav').kind === 'audio'
    && split.media.find((m) => m.name === 'parte-1.mp4').kind === 'video', 'C7 kind derivado da extensão');
  ok(JSON.stringify(split.media.map((m) => m.relPath)) === JSON.stringify(['gameplay/parte-1.mp4', 'poses/ponto-final.png', 'take-voz.wav']),
    'C8 ordem determinística por relPath');

  const split2 = PG.splitMediaEntries([{ relPath: 'X.PNG', name: 'X.PNG' }]);
  ok(split2.media.length === 1 && split2.media[0].ext === 'png', 'C9 extensão caçada em minúscula (case-insensitive)');

  ok(PG.PASTA_MAX_DEPTH === 4 && PG.PASTA_MAX_MEDIA_ENTRIES === 2000 && PG.GALAXYCUT_SUBDIR === 'galaxycut',
    'C10 constantes de fronteira: depth 4 · cap 2000 · subpasta galaxycut (d1/d8)');
}

/* ------------------------------------------------------------------ */
/* D — escrita: nome seguro, colisão desviada                          */
/* ------------------------------------------------------------------ */
if (PG) {
  hr('D — sanitizeFileName/uniqueChildName (d3/d8)');
  ok(PG.sanitizeFileName('roteiro-final.md') === 'roteiro-final.md', 'D1 nome limpo passa intacto');
  ok(PG.sanitizeFileName('..\\/..\\/etc\\/passwd'.replace(/\\\\/g, '\\')) === '..-..-etc-passwd'.replace(/\\\\/g, '\\')
    || PG.sanitizeFileName('..\\..\\etc\\passwd') === '..-..-etc-passwd', 'D2 separadores viram -: não há travessia');
  ok(PG.sanitizeFileName('a/b/c.png') === 'a-b-c.png', 'D3 / também vira -');
  ok(PG.sanitizeFileName('   ') === null && PG.sanitizeFileName('') === null, 'D4 vazio → null (chamador recusa)');
  ok(PG.sanitizeFileName('vídeo do dono 🎬.mp4') !== null, 'D5 Unicode preservado (PT-BR do dono)');
  ok(PG.sanitizeFileName('x'.repeat(300)).length <= 120, 'D6 comprimento capado em 120');
  ok(PG.sanitizeFileName("nome:'com\"?<reservados>|.mp4") === "nome-'com---reservados--.mp4", 'D7 caracteres reservados do Win (:*?"<>|) trocados por -');

  ok(PG.uniqueChildName(new Set(), 'roteiro', 'md') === 'roteiro.md', 'D8 sem colisão: nome base');
  ok(PG.uniqueChildName(new Set(['roteiro.md']), 'roteiro', 'md') === 'roteiro (1).md', 'D9 colisão → (1)');
  ok(PG.uniqueChildName(new Set(['roteiro.md', 'roteiro (1).md']), 'roteiro', 'md') === 'roteiro (2).md', 'D10 colisão dupla → (2)');
  ok(PG.uniqueChildName(new Set(['ROTEIRO.md']), 'roteiro', 'md') === 'roteiro (1).md', 'D11 colisão case-insensitive (Win)');
  ok(PG.uniqueChildName(new Set(['roteiro.md']), 'roteiro', '.md') === 'roteiro (1).md', 'D12 ext com ponto inicial normalizada');
}

/* ------------------------------------------------------------------ */
/* E — grantSectionForPrompt: cap, truncagem honesta, contrato         */
/* ------------------------------------------------------------------ */
if (PG) {
  hr('E — grantSectionForPrompt (contexto sempre-presente, cap 700)');
  const mk = (i) => ({ relPath: `poses/pose-${String(i).padStart(3, '0')}.png`, name: `pose-${String(i).padStart(3, '0')}.png`, ext: 'png', kind: 'image', depth: 2 });
  const cem = Array.from({ length: 100 }, (_, i) => mk(i + 1));

  ok(PG.grantSectionForPrompt([], { folderName: 'x', ignoredCount: 0 }) === '', 'E1 SEM mídia → string VAZIA (não-regressão: sem concessão o contexto é byte a byte o de hoje)');

  const s = PG.grantSectionForPrompt(cem.slice(0, 3), { folderName: 'assets-do-dono', ignoredCount: 4 });
  ok(s.startsWith('### Pasta do agente (assets-do-dono · 3 mídia(s) · 4 arquivo(s) não-mídia ignorado(s))'), 'E2 header com pasta + contagens (não-mídia = SÓ número, d5)');
  ok(s.includes('- pose-001.png · image · poses'), 'E3 linha com NOME (contrato) + kind + subpasta');
  ok(s.includes('pasta_import_media') && s.includes('galaxycut/'), 'E4 dica de import + destino de export na seção');

  const big = PG.grantSectionForPrompt(cem, { folderName: 'x', ignoredCount: 0 });
  ok(big.length <= 700 + 200, `E5 cap respeitado (~700 + tolerância do aviso); achou ${big.length}`);
  ok(/…\(\+\d+ mídia\(s\) não listadas/.test(big), 'E6 truncagem HONESTA: declara quanto ficou de fora');
  ok(!big.includes('pose-100.png'), 'E7 as cortadas de fato não aparecem');

  const truncFlag = PG.grantSectionForPrompt(cem.slice(0, 2), { folderName: 'x', ignoredCount: 0, truncated: true });
  ok(/não listadas/.test(truncFlag), 'E8 flag truncated do handler também confessa');
}

/* ------------------------------------------------------------------ */
/* F — wiring do main + preload (commit C4)                             */
/* ------------------------------------------------------------------ */
{
  hr('F — main.js: 6 handlers + enforçação de disco');
  const mainSrc = readFileSync(join(ROOT, 'desktop/main.js'), 'utf8');
  const preSrc = readFileSync(join(ROOT, 'desktop/preload.js'), 'utf8');

  for (const h of ['pasta:grant', 'pasta:status', 'pasta:list', 'pasta:read-media', 'pasta:write', 'pasta:revoke']) {
    ok(mainSrc.includes(`ipcMain.handle("${h}"`), `F1 handler no main: ${h}`);
  }
  ok(mainSrc.includes('properties: ["openDirectory"]'), 'F2 concessão por diálogo nativo de DIRETÓRIO (o renderer nunca manda caminho)');
  ok(/let pastaGrant = null/.test(mainSrc) && !/JSON\.stringify\(pastaGrant/.test(mainSrc), 'F3 concessão em MEMÓRIA do main (let + nada serializado — d2: não persiste)');
  ok(/pastaInsideGrant[\s\S]{0,200}path\.relative\(pastaGrant\.path/.test(mainSrc) && /!rel\.startsWith\("\.\."\)/.test(mainSrc), 'F4 contenção por path.relative — imune a prefixo falso (gêmeo do isInsideGrant da lib)');
  ok(/PASTA_MEDIA_EXTS[\s\S]{0,400}"avif"/.test(mainSrc), 'F5 Set de mídia no main com avif (gêmeo de MEDIA_EXTENSIONS)');
  ok(/PASTA_MAX_DEPTH = 4/.test(mainSrc) && /PASTA_MAX_MEDIA = 2000/.test(mainSrc) && /PASTA_SUBDIR = "galaxycut"/.test(mainSrc), 'F6 depth 4 · cap 2000 · subpasta galaxycut (d1/d8)');
  ok(/pastaScan[\s\S]{0,900}acc\.ignored\+\+/.test(mainSrc), 'F7 não-mídia só incrementa CONTADOR no scan (d5: nome não sai)');
  ok(/pasta:read-media[\s\S]{0,500}rel\.includes\("\.\."\)/.test(mainSrc) && /pasta:read-media[\s\S]{0,900}not-media/.test(mainSrc), 'F8 read-media rejeita .. e não-mídia');
  ok(/pasta:write[\s\S]{0,1500}needsConfirm: true/.test(mainSrc), 'F9 write existente SEM confirm → needsConfirm (d3: nunca silencioso)');
  ok(/pasta:write[\s\S]{0,2000}\.gctmp/.test(mainSrc), 'F10 gravação atômica .gctmp→rename (molde export:saveat)');
  ok(/pasta:write[\s\S]{0,1200}PASTA_WRITE_EXTS/.test(mainSrc) && !/PASTA_WRITE_EXTS[\s\S]{0,200}"exe"/.test(mainSrc), 'F11 whitelist de escrita = mídia + texto, SEM executável');
  ok(/export:askpath[\s\S]{0,700}pastaGrant/.test(mainSrc) && /export:askpath[\s\S]{0,700}"galaxycut"/.test(mainSrc), 'F12 d7: default do export vira <pasta>/galaxycut/ com concessão ativa');
  ok(/show-in-folder[\s\S]{0,300}gcRoot/.test(mainSrc), 'F13 show-in-folder revela também o gravado em galaxycut/');

  hr('F — preload.js: 6 exposições (39 membros)');
  for (const m of ['grantPasta', 'pastaStatus', 'listPasta', 'readPastaMedia', 'writePasta', 'revokePasta']) {
    ok(new RegExp(`\\b${m}:\\s*\\(`).test(preSrc), `F14 preload expõe: ${m}`);
  }
  ok(!/readFileAsBase64/.test(preSrc), 'F15 preload segue SEM readFileAsBase64 (membro morto nunca existiu aqui)');
  const bodySlice = preSrc.slice(preSrc.indexOf('exposeInMainWorld'), preSrc.lastIndexOf('});'));
  const members = bodySlice.match(/^\s{2}[a-zA-Z]+:/gm) || [];
  // [t64/F7b] 39→40: captureFrame (os olhos do agente) exposto no preload —
  // o membro NOVO é leitura de frame (timeline:capture-frame), a fronteira da
  // pasta segue intocada (renderer nunca manda caminho de concessão por ele).
  // [t68/F7b] 40→44: os 4 irmãos da BUSCA-FORA (grantPastaSearchOutside ·
  // revokePastaSearchOutside · searchPastaOutside · readOutsideMedia) — o
  // NÍVEL a mais da concessão (UX da concessão, d2): leitura de mídia por
  // nome nas raízes ESCOLHIDAS pelo dono, guardada no main; a fronteira da
  // concessão-base segue intocada (o renderer continua sem mandar caminho
  // de concessão — as raízes nascem do diálogo nativo do main).
  // [t68/F7b] 33+6 da pasta + captureFrame t64 + os 4 da busca-fora = 44.
  // [t78/F7b] 44→46: ensureMedia/readMediaFile (a MÍDIA DURÁVEL da t78 — a
  // biblioteca que renasce no restore); a fronteira da PASTA segue intacta.
  ok(members.length === 46, `F16 preload com 46 membros (33 + 6 da pasta + captureFrame t64 + os 4 da busca-fora t68 + os 2 da mídia durável t78 — re-ancoragens F7b com causa); achou ${members.length}`);
}

/* ------------------------------------------------------------------ */
/* G — wiring do agente + UI (commit C5)                                */
/* ------------------------------------------------------------------ */
{
  hr('G — registry/executor/planMode/contexto/UI');
  const reg = readFileSync(join(ROOT, 'src/lib/agent/toolsRegistry.ts'), 'utf8');
  const ex = readFileSync(join(ROOT, 'src/lib/agent/toolExecutor.ts'), 'utf8');
  const pm = readFileSync(join(ROOT, 'src/lib/agent/planMode.ts'), 'utf8');
  const proto = readFileSync(join(ROOT, 'src/lib/agent/ponte/protocol.ts'), 'utf8');
  const slash = readFileSync(join(ROOT, 'src/lib/agent/slashCommands.ts'), 'utf8');
  const pcb = readFileSync(join(ROOT, 'src/lib/agent/projectContextBuilder.ts'), 'utf8');
  const bridgeSrc = readFileSync(join(ROOT, 'src/lib/agent/ponte/bridge.ts'), 'utf8');
  const accSrc = readFileSync(join(ROOT, 'src/components/harness/AgentCommandCenter.tsx'), 'utf8');
  const hwwSrc = readFileSync(join(ROOT, 'src/components/harness/AgentHarnessWorkspace.tsx'), 'utf8');
  const cardSrc = readFileSync(join(ROOT, 'src/components/agent/PastaCard.tsx'), 'utf8');
  const i18nSrc = readFileSync(join(ROOT, 'src/lib/editor/i18n.ts'), 'utf8');

  // as 4 tools no registry
  const names = reg.match(/name: '([a-z_0-9]+)'/g) || [];
  // [t64/F7b] 57→58: timeline_capture_frame (OS OLHOS — read-only, ponte viva).
  // [t65/F7b] 58 → 59: timeline_add_clip (a ponte autônoma — spec t65).
  ok(names.length === 69, `G1 registry com EXATAMENTE 69 tools ([v1.7.11/campo] 66→68: +timeline_capture_composite (o ESPELHO) +media_list (a biblioteca INTEIRA); [t71/F7b] +audio_enhance_voice) (52 + as 4 da pasta + timeline_audit_visual t56 + timeline_capture_frame t64 + timeline_add_clip t65 + as 3 de faixa da t67 + audio_enhance_voice t71); achou ${names.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
  for (const n of ['pasta_status', 'pasta_list_media', 'pasta_import_media', 'pasta_export_file']) {
    ok(reg.includes(`name: '${n}'`), `G2 tool no registry: ${n}`);
  }
  ok(/pasta_import_media[\s\S]{0,700}required: \['rel_paths'\]/.test(reg), 'G3 pasta_import_media exige rel_paths (array)');
  ok(/pasta_export_file[\s\S]{0,900}required: \['filename', 'text'\]/.test(reg), 'G4 pasta_export_file exige filename+text');
  ok(reg.includes('69 Official'), 'G5 header do registry honesto: 69 Official ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; [t64] 57 + capture_frame; [t65] + timeline_add_clip; [t67] +as 3 de faixa; [t71/F7b] +audio_enhance_voice — header re-medido) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');

  // executor
  for (const c of ['pasta_status', 'pasta_list_media', 'pasta_import_media', 'pasta_export_file']) {
    ok(ex.includes(`case '${c}'`), `G6 dispatch no executor: ${c}`);
  }
  ok(/pastaImportTool[\s\S]{0,2000}probeMediaFile/.test(ex), 'G7 import com probe REAL (probeMediaFile — mata o kind hardcoded da tool velha)');
  ok(/pastaImportTool[\s\S]{0,400}safeRelPath/.test(ex), 'G8 rel_paths validados pela régua PURA antes de tocar a ponte');
  ok(!ex.includes('readFileAsBase64?'), 'G9 readFileAsBase64 REMOVIDO da interface DesktopBridge (d9 — só resta a menção histórica no comentário)');
  ok(/pastaExportTool[\s\S]{0,1400}needsConfirm/.test(ex), 'G10 export devolve needsConfirm honesto pro LLM (d3)');
  // [t65/d2 — INVERSÃO POR DECRETO R17] a tool VELHA foi CURADA pela ponte
  // autônoma (decreto mvv5yu9gy0ble/d2): o kind:'video' hardcoded MORREU, o
  // folder_path agora é LIDO (import por caminho com probe real) e o diálogo
  // nativo virou use_dialog EXPLÍCITO. A intenção da G11 original (a entrega
  // t60 não tocava a tool) foi SUPERSEDIDA pelo decreto — a nova régua prova a
  // cura: kind derivado de kindOfMedia + folder_path resolvido na concessão.
  ok(ex.includes("kind: kindOfMedia('', f.name)"), 'G11 [invertida pelo decreto t65/d2] a tool media_import_local_folder CURADA: kind DERIVADO do nome do arquivo (o hardcoded morreu)');
  // [t68/F7b] a agulha segue a INTENÇÃO (folder_path resolvido contra a
  // concessão ativa — spec t65 §3); a função cresceu de `resolveFolderInGrant`
  // pra `resolveFolderInConcession` (a concessão INTEIRA da t68/d2: a pasta
  // da t65 OU as raízes de busca-fora — a régua-base é a MESMA, chamada
  // lá dentro byte a byte).
  ok(/resolveFolderInConcession\(folderPath, grant/.test(ex), 'G11b folder_path LIDO contra a concessão ativa (a rota autônoma da spec t65 §3 — agora pela concessão INTEIRA t68/d2, régua-base intocada)');
  ok(/use_dialog/.test(ex), 'G11c diálogo nativo SÓ como use_dialog explícito (nunca mais surpresa)');

  // planMode + protocolo
  ok(/'pasta_import_media',[\s\S]{0,60}'pasta_export_file',/.test(pm), 'G12 MUTATING_TOOLS com as 2 novas (gate t24)');
  ok(pm.match(/  '[a-z_]+',/g).length >= 16, 'G13 contagem de mutantes ≥ 16 no set');
  ok(proto.includes("'pasta_status'") && proto.includes("'pasta_export_file'"), 'G14 Emenda A: as 4 tools retidas em PONTE_FORBIDDEN_TOOLS');

  // contexto sempre-presente
  ok(pcb.includes('getPastaGrant') && pcb.includes('grantSectionForPrompt'), 'G15 projectContextBuilder: seção da pasta via getPastaGrant + régua da lib');
  ok(/pastaText \? '\\n' : ''/.test(pcb), 'G16 sem concessão a seção SOME sem deixar linha fantasma (não-regressão byte a byte)');
  ok(pcb.includes('pasta: { chars: pastaText.length'), 'G17 stats.sections.pasta presente (contagem honesta no bloco)');

  // UI
  ok(slash.includes("cmd: '/pasta'") && slash.includes("action: 'grant_pasta'"), 'G18 /pasta no slash palette com ação local (sem virar turno do LLM)');
  ok(cardSrc.includes('useSyncExternalStore') && cardSrc.includes('pastaStore'), 'G19 PastaCard lê o store por useSyncExternalStore (zero estado duplicado)');
  ok(cardSrc.includes('revokePasta'), 'G20 PastaCard com o gesto Revogar');
  // [líder/rodada14] re-ancoragem (molde F7b): a extração turn-handlers §3 (A3)
  // mudou o handleSlashSelect de casa — o caso grant_pasta mora AGORA no hook
  // useTurnHandlers.ts (transplantado por mim no merge; causa documentada lá).
  // A INTENÇÃO segue: a interceptação é LOCAL (diálogo nativo, sem turno do LLM).
  const turnHookSrc = readFileSync(join(ROOT, 'src/components/harness/hooks/useTurnHandlers.ts'), 'utf8');
  ok(turnHookSrc.includes("cmd.action === 'grant_pasta'") && turnHookSrc.includes('grantPastaFlow'), 'G21 interceptação do /pasta (diálogo nativo, sem turno) — mora no hook useTurnHandlers desde a extração §3, causa no próprio arquivo');
  ok(accSrc.includes('<PastaCard />'), 'G22 PastaCard renderizado no composer');
  ok(hwwSrc.includes('getPastaGrant: () => pastaStore.get()'), 'G23 harness liga o ctx.getPastaGrant no store');

  // i18n ×3
  const pstaKeys = (i18nSrc.match(/"psta\.[a-zA-Z]+"/g) || []).length;
  ok(pstaKeys === 42, `G24 i18n psta.*: 14 chaves × PT/EN/ES = 42; achou ${pstaKeys}`);
  for (const k of ['psta.cardTitle', 'psta.grantedToast', 'psta.webHint']) {
    ok((i18nSrc.match(new RegExp(`"${k.replace('.', '\\.')}"`, 'g')) || []).length === 3, `G25 chave ${k} nos 3 idiomas`);
  }

  // fronteira da ponte externa
  ok(!/\bfs\b|readFile|readdir/.test(bridgeSrc), 'G26 ponte/bridge.ts segue ZERO fs (fronteira externa preservada)');
}

/* ------------------------------------------------------------------ */
/* H — Emenda A/B: a derivação da ponte SEM re-ancoragem de irmãos      */
/* ------------------------------------------------------------------ */
{
  hr('H — Emenda A: contagens vivas (registry 56 · ponte 51+3)');
  // compila protocol.ts + planMode e confere a DERIVAÇÃO (flags do irmão
  // verify-ponte-protocol: esModuleInterop + lib dom, SEM --strict)
  try {
    rmSync(TMP, { recursive: true, force: true });
    const tscLocal = join(ROOT, 'node_modules', '.bin', 'tsc');
    const args = ['--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom',
      '--esModuleInterop', '--skipLibCheck', '--outDir', TMP,
      join('src', 'lib', 'agent', 'ponte', 'protocol.ts'), join('src', 'lib', 'agent', 'planMode.ts')];
    if (existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: ROOT, stdio: 'pipe', timeout: 180000 });
    else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: ROOT, stdio: 'pipe', timeout: 180000 });
    const P = require(join(TMP, 'agent/ponte/protocol.js'));
    const PM = require(join(TMP, 'agent/planMode.js'));
    const R = require(join(TMP, 'agent/toolsRegistry.js'));
    ok(R.GALAXYCUT_AI_TOOLS.length === 69, `H1 registry vivo com 69 ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; [t65] + timeline_add_clip; [t67] +as 3 de faixa; [t71/F7b] +audio_enhance_voice); achou ${R.GALAXYCUT_AI_TOOLS.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
    // [t64/F7b] edição 52→53: a capture_frame derivou pra dentro pela lista
    // viva (decreto t64: a IA externa é quem VÊ o frame — INTERNAL-ONLY não).
    ok(P.PONTE_EDITING_ACTIONS.length === 64, `H2 Emenda A REGRESSION ([v1.7.11/campo] 61→63: +timeline_capture_composite +media_list; [v1.7.7/campo] +3 do campo — 58→61): as 4 da pasta SEGUEM retidas (a edição andou 54→58 porque as 3 de faixa da t67 + a audio_enhance_voice t71 derivaram pra dentro pela lista viva); achou ${P.PONTE_EDITING_ACTIONS.length} [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)`);
    ok(P.PONTE_FIXED_ACTIONS.length === 67, `H3 lista fixa 67 (64+3 — [v1.7.11/campo] edição 61→63 e fixa 64→66; 61+3 do campo v1.7.7 (58+3 — editing +3 faixa t67 +1 audio_enhance_voice t71 derivadas, as 4 da pasta retidas); achou ${P.PONTE_FIXED_ACTIONS.length} [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)`);
    ok(P.PONTE_EDITING_ACTIONS.includes('pasta_import_media') === false, 'H4 pasta_import_media FORA da ponte');
    ok(P.PONTE_EDITING_ACTIONS.includes('pasta_status') === false, 'H5 pasta_status FORA da ponte');
    ok(P.PONTE_EDITING_ACTIONS.includes('media_import_local_folder') === true, 'H6 a tool VELHA segue NA ponte (não-regressão d6)');
    // [merge do líder t65+t66] RE-ANCORAGEM F7b 17→18: remove_fillers (t66/d3) + timeline_add_clip (t65/d1).
    ok(PM.MUTATING_TOOLS.size === 22, `H7 MUTATING_TOOLS 22 ([v1.7.7/campo] +timeline_remove_clip) (14 + as 2 da pasta + remove_fillers t66/d3 + timeline_add_clip t65/d1 + as 3 de faixa da t67/d3-d4); achou ${PM.MUTATING_TOOLS.size}`);
    ok(PM.MUTATING_TOOLS.has('pasta_import_media') && PM.MUTATING_TOOLS.has('pasta_export_file'), 'H8 as 2 mutantes da pasta no set');
  } catch (e) {
    ok(false, `H bloco vivo falhou: ${String(e).slice(0, 200)}`);
  }

  // Emenda C: as needles da spec re medidas NA ÁRVORE NOVA (endereços §8)
  const ex = readFileSync(join(ROOT, 'src/lib/agent/toolExecutor.ts'), 'utf8');
  ok(ex.includes('async function importLocalMedia'), 'H9 Emenda C: importLocalMedia re-medida na árvore c399bea+t60 (endereço vivo)');
  const mainSrc = readFileSync(join(ROOT, 'desktop/main.js'), 'utf8');
  ok(mainSrc.includes('ipcMain.handle("dialog:pick-media"'), 'H10 dialog:pick-media vivo (molde do pasta:grant)');
}

/* ------------------------------------------------------------------ */
/* resumo                                                              */
/* ------------------------------------------------------------------ */
console.log(`\n${'═'.repeat(72)}`);
console.log(`verify-t60-pasta-agente: ${pass} ok, ${fail} falha(s) — ${pass + fail} asserções`);
if (fail > 0) {
  console.error('FALHAS:');
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log('PASTA DO AGENTE (lib): TODA VERDE.');
process.exit(0);
