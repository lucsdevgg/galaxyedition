#!/usr/bin/env node
/**
 * verify-t68-ux-concessao — a prova viva da t68 (r17, A3).
 *
 * Blocos:
 *   A — lib PURA (runtime compilado): containingRoot + searchOutsideLine
 *       (OPT-IN byte a byte) + resolveFolderInConcession (vetores do campo)
 *   B — main.js/preload: os 4 IPCs da busca-fora + guardas + caps + gêmeos
 *   C — executor/registry: search_outside param (registry 59) + rotas +
 *       worklog de auditoria + recusas que ensinam o ÍCONE
 *   D — UI wiring: PastaTrigger NO composer (sempre visível) + popover +
 *       chip de nível + i18n t68.* ×3 + psta.* 42/42 + /pasta intacto
 *   E — FRONTEIRA por refs fixas daffd44..HEAD (território + invariantes)
 *   F — runtime vivo: registry 59 · MUTATING 18 · GATED 3 · ponte 54−5
 *
 * Molde: verify-t66-whisper-honesto (blocos + findCompiled + refs fixas).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE_REF = 'daffd44ed25c9bade8a2b876d8c3a9796171e1bb'; // agZ/fase-1 na abertura da t68 (nota do líder -Pmvvdmqjfjebq0)
// refs fixas dos DOIS lados (a lição do corte v1.6.0: a fronteira é a ENTREGA)
// [merge-líder/t68] refs fixas dos DOIS lados (a lição da errata t65): HEAD é móvel,
// quebra pós-merge. A ENTREGA é o tip da ag3/t68-ux-concessao — imutável.
const ENTREGA_REF = '3536f5ca4ad60c747b73d47e63b0ae3cac9be9d1';

let pass = 0;
let fail = 0;
const fails = [];
function ok(cond, label) {
  if (cond) {
    pass++;
  } else {
    fail++;
    fails.push(label);
    console.error(`  ✗ ${label}`);
  }
}
function hr(t) {
  console.log(`\n=== ${t} ===`);
}
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf-8');

/* ---------------------------------------------------------------- */
/* Compilação da lib pura + módulos vivos (molde findCompiled t59)   */
/* ---------------------------------------------------------------- */
const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
const tmp = fs.mkdtempSync(path.join(repoRoot, '.t68verify-'));
function compile(files) {
  const args = [
    '--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom',
    '--esModuleInterop', '--skipLibCheck', '--outDir', tmp, ...files,
  ];
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe', timeout: 180000 });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe', timeout: 180000 });
}

try {
  const mainSrc = read(path.join('desktop', 'main.js'));
  const preloadSrc = read(path.join('desktop', 'preload.js'));
  const executorSrc = read(path.join('src', 'lib', 'agent', 'toolExecutor.ts'));
  const registrySrc = read(path.join('src', 'lib', 'agent', 'toolsRegistry.ts'));
  const cardSrc = read(path.join('src', 'components', 'agent', 'PastaCard.tsx'));
  const accSrc = read(path.join('src', 'components', 'harness', 'AgentCommandCenter.tsx'));
  const i18nSrc = read(path.join('src', 'lib', 'editor', 'i18n.ts'));
  const guardSrc = read(path.join('src', 'lib', 'agent', 'pastaGuard.ts'));
  const storeSrc = read(path.join('src', 'lib', 'agent', 'pastaStore.ts'));
  const slashSrc = read(path.join('src', 'lib', 'agent', 'slashCommands.ts'));

  /* ---------------- A — lib PURA ---------------- */
  hr('A — lib PURA: containingRoot + searchOutsideLine (OPT-IN) + resolveFolderInConcession');
  compile([
    path.join('src', 'lib', 'agent', 'pastaGuard.ts'),
    path.join('src', 'lib', 'agent', 'autonomiaGuard.ts'),
    path.join('src', 'lib', 'agent', 'pastaStore.ts'),
    path.join('src', 'lib', 'agent', 'planMode.ts'),
    path.join('src', 'lib', 'agent', 'toolsRegistry.ts'),
    path.join('src', 'lib', 'agent', 'ponte', 'protocol.ts'),
  ]);
  const PG = require(path.join(tmp, 'agent', 'pastaGuard.js'));
  const AG = require(path.join(tmp, 'agent', 'autonomiaGuard.js'));
  const PS = require(path.join(tmp, 'agent', 'pastaStore.js'));

  // A1 — containingRoot: dentro acha a raiz; pasta-irmã (ataque de prefixo) NÃO
  {
    const roots = ['/Users/dono/Downloads', '/Users/dono/Videos'];
    ok(PG.containingRoot(roots, '/Users/dono/Downloads/filme.mp4') === 'Users/dono/Downloads'.replace(/^\/?/, '') || PG.containingRoot(roots, '/Users/dono/Downloads/filme.mp4') === '/Users/dono/Downloads',
      'A1 containingRoot acha a raiz certa (canônica)');
    ok(PG.containingRoot(roots, '/Users/dono/Downloads-2/filme.mp4') === null, 'A1 ataque de prefixo (Downloads-2) MORRE — a régua exige / depois da raiz');
    ok(PG.containingRoot(roots, '/Users/dono/Documents/segredo.txt') === null, 'A1 fora de todas as raízes → null');
    ok(PG.containingRoot([], '/Users/dono/Downloads/filme.mp4') === null, 'A1 concessão desligada (raízes vazias) → null SEMPRE');
    ok(PG.containingRoot(roots, '/Users/dono/Downloads') !== null, 'A1 a própria raiz conta como dentro (pasta → recusa folder-outside na irmã)');
  }

  // A2 — searchOutsideLine: OPT-IN byte a byte + os 4 públicos
  {
    const entries = [
      { relPath: 'Personagem/ponto-final.png', name: 'ponto-final.png', kind: 'image' },
      { relPath: 'take-voz.mp3', name: 'take-voz.mp3', kind: 'audio' },
    ];
    const sem = PG.grantSectionForPrompt(entries, { folderName: 'Edicao-20' });
    const semNivel = PG.grantSectionForPrompt(entries, { folderName: 'Edicao-20', searchOutside: undefined });
    ok(sem === semNivel, 'A2 searchOutside:undefined → seção BYTE A BYTE a de hoje (não-regressão verify-t65 H2)');
    ok(PG.searchOutsideLine({}) === '', 'A2 sem opt → linha VAZIA');
    ok(/DESLIGADA/.test(PG.searchOutsideLine({ searchOutside: [] })), 'A2 [] → DESLIGADA com o caminho (interno ensina o ícone)');
    ok(/DESLIGADA\./.test(PG.searchOutsideLine({ audience: 'ponte', searchOutside: [] })), 'A2 ponte + [] → DESLIGADA SEM recomendação interna');
    const on = PG.searchOutsideLine({ searchOutside: ['/Users/dono/Downloads', '/Users/dono/Videos'] });
    ok(/BUSCA-FORA/.test(on) && /Downloads, Videos/.test(on), 'A2 LIGADA declara as raízes por basename');
    ok(/pasta_list_media com search_outside/.test(on), 'A2 interno LIGADA ensina a receita (pasta_list_media + search_outside)');
    const onPonte = PG.searchOutsideLine({ audience: 'ponte', searchOutside: ['/Users/dono/Downloads'] });
    ok(!/pasta_list_media|pasta_import_media/.test(onPonte), 'A2 PONTE NUNCA recomenda INTERNAL-ONLY (H4)');
    ok(/media_import_local_folder/.test(onPonte), 'A2 ponte LIGADA aponta o que a ponte LIBERTA (import por caminho)');
    // a linha entra na seção e o ORÇAMENTO a respeita
    const comNivel = PG.grantSectionForPrompt(entries, { folderName: 'Edicao-20', searchOutside: ['/x'] });
    ok(comNivel.includes('Permissão:'), 'A2 a linha de nível entra na seção com o opt');
    ok(sem.length === semNivel.length && !sem.includes('Permissão:'), 'A2 sem opt a seção NÃO tem linha de Permissão');
  }

  // A3 — resolveFolderInConcession: a concessão t65 INTACTA primeiro
  {
    const grant = '/Users/dono/Edicao-20';
    const r1 = AG.resolveFolderInConcession('/Users/dono/Edicao-20/poses/a.png', grant, []);
    ok(r1.ok === true && r1.scope === 'grant' && r1.relPath === 'poses/a.png', 'A3 dentro da concessão → grant com relPath (a rota t65 intocada)');
    const r2 = AG.resolveFolderInConcession('/Users/dono/Edicao-20', grant, []);
    ok(r2.ok === true && r2.isGrantRoot === true, 'A3 a própria concessão → grant root');
    // fora SEM concessão de busca → recusa que ensina o gesto
    const r3 = AG.resolveFolderInConcession('/Users/dono/Downloads/x.mp4', grant, []);
    ok(r3.ok === false && r3.reason === 'outside' && /DESLOGADA|DESLIGADA/.test(r3.note) && /cone|ícone/i.test(r3.note),
      'A3 fora + busca-fora DESLIGADA → recusa que ensina o ÍCONE');
    // fora COM concessão acesa → arquivo resolve com raiz+absPath
    const r4 = AG.resolveFolderInConcession('/Users/dono/Downloads/x.mp4', grant, ['/Users/dono/Downloads']);
    ok(r4.ok === true && r4.scope === 'outside' && r4.relPath === 'x.mp4' && /Downloads$/.test(r4.root), 'A3 fora + concessão ACESA → outside com raiz, relPath e absPath');
    // pasta (a raiz em si) NÃO se importa
    const r5 = AG.resolveFolderInConcession('/Users/dono/Downloads', grant, ['/Users/dono/Downloads']);
    ok(r5.ok === false && r5.reason === 'folder-outside', 'A3 a própria raiz é PASTA → folder-outside (arquivo específico é a fronteira)');
    // fora das raízes autorizadas → recusa declarando as raízes
    const r6 = AG.resolveFolderInConcession('/etc/passwd', grant, ['/Users/dono/Downloads']);
    ok(r6.ok === false && r6.reason === 'outside' && /Downloads/.test(r6.note), 'A3 fora de TODAS as raízes → recusa declarando as autorizadas');
    // sem concessão-base: a busca-fora é NÍVEL, não substituto
    const r7 = AG.resolveFolderInConcession('/Users/dono/Downloads/x.mp4', null, ['/Users/dono/Downloads']);
    ok(r7.ok === false && r7.reason === 'no-grant', 'A3 sem pasta concedida a busca-fora NÃO substitui a concessão (nível, não paralela)');
    // travessia morre
    const r8 = AG.resolveFolderInConcession('/Users/dono/Downloads/../Documents/x.mp4', grant, ['/Users/dono/Downloads']);
    ok(r8.ok === false, 'A3 traversal ../ resolvido canônico cai FORA (a régua da pastaGuard)');
  }

  // A4 — pastaStore: o nível é reflexo com reset honesto
  {
    PS.pastaStore.resetForTest();
    ok(Array.isArray(PS.pastaStore.get().searchOutside) && PS.pastaStore.get().searchOutside.length === 0, 'A4 snapshot default searchOutside=[] (DESLIGADA)');
    PS.pastaStore.setGranted('/Users/dono/Edicao-20', ['/Users/dono/Downloads']);
    ok(PS.pastaStore.get().searchOutside.length === 1, 'A4 setGranted(path, roots) reflete o nível');
    PS.pastaStore.setSearchOutside(['/a', '/b']);
    ok(PS.pastaStore.get().searchOutside.length === 2, 'A4 setSearchOutside (o toggle da UI)');
    PS.pastaStore.setGranted(null);
    const s = PS.pastaStore.get();
    ok(s.granted === false && s.searchOutside.length === 0, 'A4 revogar a pasta MATA o nível inteiro (nível da concessão, não paralela)');
    PS.pastaStore.resetForTest();
  }

  /* ---------------- B — main + preload (a ENFORÇAÇÃO) ---------------- */
  hr('B — main/preload: os 4 IPCs da busca-fora + guardas + caps + gêmeos');
  {
    ok(/ipcMain\.handle\("pasta:grant-search-outside"/.test(mainSrc), 'B1 IPC pasta:grant-search-outside');
    ok(/ipcMain\.handle\("pasta:revoke-search-outside"/.test(mainSrc), 'B1 IPC pasta:revoke-search-outside');
    ok(/ipcMain\.handle\("pasta:search-outside"/.test(mainSrc), 'B1 IPC pasta:search-outside');
    ok(/ipcMain\.handle\("pasta:read-outside-media"/.test(mainSrc), 'B1 IPC pasta:read-outside-media');
    // o gesto é do dono: diálogo nativo MULTI-seleção
    const gso = mainSrc.slice(mainSrc.indexOf('ipcMain.handle("pasta:grant-search-outside"'), mainSrc.indexOf('ipcMain.handle("pasta:grant-search-outside"') + 700);
    ok(/openDirectory/.test(gso) && /multiSelections/.test(gso), 'B2 ativação por diálogo nativo MULTI-pasta (o gesto é do dono)');
    ok(/if \(!pastaGrant\) return \{ granted: false, roots: \[\] \}/.test(gso), 'B2 nível DA concessão: sem pasta não há nível');
    // revoke limpa as raízes
    const rso = mainSrc.slice(mainSrc.indexOf('ipcMain.handle("pasta:revoke-search-outside"'), mainSrc.indexOf('ipcMain.handle("pasta:revoke-search-outside"') + 260);
    ok(/searchOutside = \[\]/.test(rso), 'B3 revogar a busca-fora ZERA as raízes (morre da memória)');
    // a guarda da leitura: raiz + peneira
    const rom = mainSrc.slice(mainSrc.indexOf('ipcMain.handle("pasta:read-outside-media"'), mainSrc.indexOf('ipcMain.handle("pasta:read-outside-media"') + 900);
    ok(/pastaInsideSearchRoots\(abs\)/.test(rom) && /forbidden/.test(rom), 'B4 leitura fora GUARDADA pelas raízes (forbidden fora delas)');
    ok(/pastaIsMediaName/.test(rom), 'B4 a MESMA peneira de mídia (d5 — não-mídia invisível até fora)');
    ok(/off/.test(rom), 'B4 leitura fora com concessão desligada → off (nada sem a concessão acesa)');
    // a busca: cap honesto + régua do pastaScan + raiz declarada
    const scan = mainSrc.slice(mainSrc.indexOf('async function pastaSearchOutsideScan'), mainSrc.indexOf('async function pastaSearchOutsideScan') + 900);
    ok(/PASTA_MAX_DEPTH/.test(scan), 'B5 a busca respeita a profundidade do pastaScan (≤4)');
    ok(/pastaIsMediaName/.test(scan), 'B5 só MÍDIA é visível na busca (a peneira gêmea)');
    ok(/PASTA_SEARCH_MAX_RESULTS = 50/.test(mainSrc), 'B5 cap de 50 resultados com flag honesta');
    ok(/rootName/.test(mainSrc), 'B5 cada resultado DECLARA a raiz (rootName)');
    // o status carrega o nível
    const pst = mainSrc.slice(mainSrc.indexOf('ipcMain.handle("pasta:status"'), mainSrc.indexOf('ipcMain.handle("pasta:status"') + 320);
    ok(/searchOutside/.test(pst), 'B6 pasta:status devolve o nível (uma verdade só)');
    // a concessão NOVA zera o nível
    const pg = mainSrc.slice(mainSrc.indexOf('ipcMain.handle("pasta:grant"'), mainSrc.indexOf('ipcMain.handle("pasta:grant"') + 600);
    ok(/searchOutside: \[\]/.test(pg), 'B6 nova concessão RECOMEÇA desligada (o main devolve o estado fresco)');
    // preload expõe os 4
    for (const m of ['grantPastaSearchOutside', 'revokePastaSearchOutside', 'searchPastaOutside', 'readOutsideMedia']) {
      ok(preloadSrc.includes(m), `B7 preload expõe ${m}`);
    }
    // a ESCRITA segue SÓ em galaxycut/ (d8 intocado): o write não conhece as raízes
    const wr = mainSrc.slice(mainSrc.indexOf('ipcMain.handle("pasta:write"'), mainSrc.indexOf('ipcMain.handle("pasta:write"') + 500);
    ok(!/searchOutside/.test(wr), 'B8 pasta:write NÃO conhece as raízes de busca (a escrita segue SÓ em galaxycut/ da concessão — d8 intocado)');
  }

  /* ---------------- C — executor + registry ---------------- */
  hr('C — executor/registry: search_outside param + rotas + worklog + recusas honestas');
  {
    // registry: cresce PARAM, não tool
    const names = registrySrc.match(/name: '([a-z_0-9]+)'/g) || [];
    // [merge-líder/t68] re-ancoragem COM CAUSA: 59→62 porque a t67 (A1) mergeou
    // ANTES (+timeline_add_track/update_track/remove_track). A t68 em si cresce
    // PARAM, não tool — a próxima é a audio_enhance_voice da t71 (62→63).
    ok(names.length === 69, `C1 registry com EXATAMENTE 69 tools ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; 63 da t71 + [v1.7.7/campo] +3: timeline_remove_clip, plan_abort, plan_skip_step — as petições do campo; a t68 cresceu PARAM, não tool); achou ${names.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
    const plm = registrySrc.slice(registrySrc.indexOf("name: 'pasta_list_media'"), registrySrc.indexOf("name: 'pasta_list_media'") + 1300);
    ok(/search_outside/.test(plm), 'C1 pasta_list_media ganha o param search_outside');
    ok(/busca-fora/.test(plm), 'C1 a description declara a busca-fora com a fronteira');
    // executor: a rota de busca no pasta_list_media
    const plmEx = executorSrc.slice(executorSrc.indexOf('async function pastaListTool'), executorSrc.indexOf('async function pastaListTool') + 2600);
    ok(/params\.search_outside/.test(plmEx), 'C2 a rota lê params.search_outside');
    ok(/searchPastaOutside/.test(plmEx), 'C2 consome o IPC da busca');
    ok(/DESLIGADA/.test(plmEx) && /cone de pasta|cone de pasta/i.test(plmEx), 'C2 sem concessão acesa → recusa que ensina o ÍCONE');
    ok(/logDecision\('pasta_list_media'/.test(plmEx) && /BUSCA-FORA/.test(plmEx), 'C2 cada busca FORA entra no WORKLOG de auditoria (query + raízes)');
    ok(/truncada no teto de 50/.test(plmEx), 'C2 truncagem honesta declarada no retorno');
    // executor: o import pela concessão estendida (fatia ampla: a função é
    // longa e a rota outside mora no meio dela)
    const ilm = executorSrc.slice(executorSrc.indexOf('async function importLocalMedia'), executorSrc.indexOf('async function importLocalMedia') + 7000);
    ok(/resolveFolderInConcession/.test(ilm), 'C3 o import resolve pela concessão INTEIRA (pasta OU raízes)');
    ok(/readOutsideMedia/.test(ilm), 'C3 arquivo de raiz lido pelo IPC guardado');
    ok(/scope: 'outside'/.test(ilm), 'C3 o retorno DECLARA o escopo outside com a raiz');
    ok(/BUSCA-FORA: 1 mídia da raiz/.test(ilm), 'C3 worklog de auditoria no import de fora (raiz declarada)');
    // o dispatch atravessa os params
    ok(/return pastaListTool\(ctx, params\)/.test(executorSrc), 'C4 o dispatch passa params (search_outside atravessa)');
    // pasta_status reflete o nível
    const pstEx = executorSrc.slice(executorSrc.indexOf('async function pastaStatusTool'), executorSrc.indexOf('async function pastaStatusTool') + 1200);
    ok(/Permissão: leitura de mídia/.test(pstEx), 'C4 pasta_status declara o NÍVEL no retorno');
    ok(/setGranted\(st\.granted \? st\.path : null, st\.searchOutside/.test(pstEx), 'C4 o status reflete o nível no store');
    // a recusa sem concessão ensina o caminho que EXISTE
    ok(/ÍCONE DE PASTA/.test(executorSrc), 'C5 pastaNoGrantFail ensina o ÍCONE (a mentira involuntária do botão inexistente morre)');
    ok(!/botão "Pasta" do composer/.test(executorSrc), 'C5 nenhuma recusa ensina botão inexistente');
    // o contexto carrega o nível
    const pcb = read(path.join('src', 'lib', 'agent', 'projectContextBuilder.ts'));
    ok(/searchOutside: pastaSnap\.searchOutside/.test(pcb), 'C5 o builder passa o nível pra seção (o agente enxerga o reflexo)');
  }

  /* ---------------- D — UI wiring ---------------- */
  hr('D — UI: a PORTA no composer + popover + chip de nível + i18n + /pasta intacto');
  {
    // PastaTrigger montado NO composer, no canto da barra de ações
    ok(accSrc.includes('<PastaTrigger />'), 'D1 PastaTrigger montado no AgentCommandCenter');
    const barra = accSrc.slice(accSrc.indexOf('px-3 pb-2.5 flex items-center justify-between'), accSrc.indexOf('px-3 pb-2.5 flex items-center justify-between') + 900);
    ok(barra.indexOf('<PastaTrigger />') < barra.indexOf('comandos'), 'D1 o ícone mora no CANTO, ANTES do chip comandos');
    ok(accSrc.includes('<PastaCard />'), 'D1 a barrinha de estado SEGUE no composer (não-regressão da superfície passiva)');
    // sempre visível: SEM early-return por falta de concessão no trigger
    const trig = cardSrc.slice(cardSrc.indexOf('export function PastaTrigger'), cardSrc.indexOf('export function PastaTrigger') + 900);
    ok(/if \(!isDesktop\) return null;/.test(trig), 'D2 o trigger só se cala na WEB (pasta não existe no navegador)');
    const trigBody = trig.slice(trig.indexOf('if (!isDesktop)'));
    ok(!/if \(!snap\.granted\) return null;/.test(trigBody), 'D2 SEM early-return sem concessão — a ferida PastaCard:71 não se repete na PORTA');
    // sem concessão → o MESMO diálogo do /pasta
    ok(/grantPastaFlow\(t\)/.test(trig), 'D2 sem concessão o clique chama grantPastaFlow (o MESMO diálogo nativo)');
    // com concessão → popover de configurações com os 4 elementos + toggle
    const pop = cardSrc.slice(cardSrc.indexOf('data-testid="pasta-settings"'), cardSrc.indexOf('data-testid="pasta-settings"') + 4600);
    ok(/psta\.refresh|pasta\.refresh/.test(pop) && /psta\.revoke/.test(pop), 'D3 popover com [Atualizar] e [Revogar]');
    ok(/psta\.mediaCount/.test(pop), 'D3 popover com a contagem de mídia');
    ok(/data-testid="pasta-search-toggle"/.test(pop) && /<Switch/.test(pop), 'D3 popover com o TOGGLE da busca-fora (Switch)');
    ok(/data-testid="pasta-search-roots"/.test(pop), 'D3 as raízes escolhidas ficam VISÍVEIS no popover');
    ok(/t68\.searchDesc/.test(pop), 'D3 o escopo da busca é EXPLÍCITO (a descrição da fronteira)');
    // o chip de nível na barrinha (os rótulos vivem no levelLabel — arquivo todo)
    const card = cardSrc.slice(cardSrc.indexOf('export function PastaCard'), cardSrc.indexOf('export function PastaCard') + 2200);
    ok(/data-testid="pasta-level"/.test(card), 'D4 a barrinha ganha o chip do NÍVEL (d1 original)');
    ok(/t\(['"]t68\.levelSearch['"]\)/.test(cardSrc) && /t\(['"]t68\.levelRead['"]\)/.test(cardSrc), 'D4 o chip distingue Leitura × Leitura + busca-fora (levelLabel)');
    ok(/function levelLabel/.test(cardSrc) && /levelLabel\(t, snap\)/.test(card), 'D4 o rótulo é UMA função compartilhada (card e popover, uma verdade)');
    // os gestos compartilhados
    ok(/usePastaActions/.test(cardSrc), 'D4 gestos extraídos (card e popover, uma verdade só)');
    ok(/handleToggleSearchOutside/.test(cardSrc) && /grantPastaSearchOutside/.test(cardSrc), 'D4 o toggle liga pelo diálogo nativo (o gesto é do dono)');
    // grantPastaFlow reflete o estado fresco
    ok(/setGranted\(res\.path, res\.searchOutside \?\? \[\]\)/.test(cardSrc), 'D5 grantPastaFlow reflete o nível fresco do main (nunca duas verdades)');
    // i18n: t68.* ×3 e as psta.* seguem 42 (verify-t60 G24 intocado)
    const t68keys = (i18nSrc.match(/"t68\.[a-zA-Z]+"/g) || []).length;
    ok(t68keys === 33, `D6 i18n t68.*: 11 chaves × PT/EN/ES = 33; achou ${t68keys}`);
    const pstaKeys = (i18nSrc.match(/"psta\.[a-zA-Z]+"/g) || []).length;
    ok(pstaKeys === 42, `D6 as 14 psta.* seguem 42/42 (verify-t60 G24 intocado — chaves novas no prefixo de task, molde t62); achou ${pstaKeys}`);
    // /pasta intacto (atalho, não porta)
    ok(slashSrc.includes("cmd: '/pasta'") && slashSrc.includes("action: 'grant_pasta'"), 'D7 /pasta SEGUE no slash palette (compatibilidade)');
    const turnHookSrc = read(path.join('src', 'components', 'harness', 'hooks', 'useTurnHandlers.ts'));
    ok(turnHookSrc.includes("cmd.action === 'grant_pasta'") && turnHookSrc.includes('grantPastaFlow'), 'D7 a interceptação do /pasta segue no hook (sem turno do LLM)');
    // o store segue lido por useSyncExternalStore
    ok(cardSrc.includes('useSyncExternalStore') && cardSrc.includes('pastaStore'), 'D7 PastaCard/Trigger leem o store por useSyncExternalStore (zero estado duplicado)');
    ok(cardSrc.includes('revokePasta'), 'D7 o gesto Revogar segue vivo no arquivo (verify-t60 G20)');
  }

  /* ---------------- E — FRONTEIRA por refs fixas ---------------- */
  hr('E — FRONTEIRA por refs fixas (território declarado + invariantes)');
  {
    const changed = execFileSync('git', ['diff', '--name-only', `${BASE_REF}..${ENTREGA_REF}`], { cwd: repoRoot })
      .toString()
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const esperados = new Set([
      '.gitignore', // whitelist do verify novo (a régua da casa: /scripts/* + allowlist)
      'docs/spec-t68-ux-concessao.md',
      'desktop/main.js',
      'desktop/preload.js',
      'src/lib/agent/pastaGuard.ts',
      'src/lib/agent/pastaStore.ts',
      'src/lib/agent/autonomiaGuard.ts',
      'src/lib/agent/toolExecutor.ts',
      'src/lib/agent/toolsRegistry.ts',
      'src/lib/agent/projectContextBuilder.ts',
      'src/components/agent/PastaCard.tsx',
      'src/components/harness/AgentCommandCenter.tsx',
      'src/lib/editor/i18n.ts',
      'scripts/verify-t68-ux-concessao.mjs',
      // as 2 re-ancoragens F7b com causa (agulhas de contagem de preload 40→44
      // + a G11b que segue a INTENÇÃO pela concessão INTEIRA — molde da casa):
      'scripts/verify-t60-pasta-agente.mjs',
      'scripts/verify-t64-olhos-agente.mjs',
    ]);
    const fora = changed.filter((f) => !esperados.has(f));
    ok(fora.length === 0, `E1 fronteira: só o território declarado (fora da lista: ${fora.join(', ') || 'nenhum'})`);
    for (const f of esperados) ok(changed.includes(f), `E1 presente: ${f}`);

    // E2 — invariantes: package.json byte-idêntico · ctcAlign INTOCADA
    const pkgDiff = execFileSync('git', ['diff', `${BASE_REF}..${ENTREGA_REF}`, '--', 'package.json'], { cwd: repoRoot }).toString();
    ok(pkgDiff.trim() === '', 'E2 package.json byte-idêntico (zero dependência nova — Popover/Switch/lucide já existiam)');
    const ctcDiff = execFileSync('git', ['diff', `${BASE_REF}..${ENTREGA_REF}`, '--', 'src/lib/editor/ctcAlign.ts'], { cwd: repoRoot }).toString();
    ok(ctcDiff.trim() === '', 'E2 ctcAlign.ts INTOCADA (GATILHO 2 do A.1 PROIBIDO até o G1 sustentar — veredito ratificado do líder)');
    // a régua da concessão t60 segue pura: pastaGuard sem fs/DOM (comentários
    // stripados ANTES — o próprio cabeçalho declara "zero fs" e não é código)
    const guardNoComments = guardSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    ok(!/\bfs\b|readFile|readdir|document\.|window\./.test(guardNoComments), 'E2 pastaGuard segue PURA (zero fs/DOM — o molde t60)');
    // a ponte não mudou: proibidas seguem 5 (a busca-fora NÃO vaza pra ponte)
    const protoSrc = read(path.join('src', 'lib', 'agent', 'ponte', 'protocol.ts'));
    const forb = protoSrc.slice(protoSrc.indexOf('PONTE_FORBIDDEN_TOOLS'), protoSrc.indexOf('PONTE_FORBIDDEN_TOOLS') + 400);
    ok((forb.match(/'/g) || []).length >= 12 && /pasta_list_media/.test(forb) && !/search_outside/.test(forb), 'E2 PONTE_FORBIDDEN_TOOLS segue com as 5 (pasta_list_media continua INTERNAL-ONLY)');
  }

  /* ---------------- F — runtime vivo ---------------- */
  hr('F — runtime vivo: registry 62 · MUTATING 21 · GATED 3 · ponte 57−5 (pós-merge t67)');
  {
    const PM = require(path.join(tmp, 'agent', 'planMode.js'));
    // [merge-líder/t68] re-ancoragem COM CAUSA: 18→21 pelas 3 tools de faixa da t67
    // (add/update/remove_track) — a t68 em si não toca agulhas (a cascata avisada).
    ok(PM.MUTATING_TOOLS.size === 22, `F1 MUTATING_TOOLS 22 (21 + [v1.7.7/campo] timeline_remove_clip; a t68 não toca agulhas); achou ${PM.MUTATING_TOOLS.size}`);
    ok(PM.GATED_TOOLS.size === 3, `F1 GATED_TOOLS 3; achou ${PM.GATED_TOOLS.size}`);
    ok(PM.MUTATING_TOOLS.has('media_import_local_folder'), 'F1 o import já era mutante (a rota nova não muda o conjunto)');
    const R = require(path.join(tmp, 'agent', 'toolsRegistry.js'));
    ok(R.GALAXYCUT_AI_TOOLS.length === 69, `F2 registry 69 no runtime ([v1.7.11/campo] 66→68: +timeline_capture_composite +media_list; 63 da t71 + [v1.7.7/campo] +3 tools do campo; a t68 cresce PARAM, não tool); achou ${R.GALAXYCUT_AI_TOOLS.length} [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)`);
    const tool = R.GALAXYCUT_AI_TOOLS.find((t) => t.name === 'pasta_list_media');
    ok(tool && tool.parameters.properties.search_outside, 'F2 a tool existente ganhou param (não nasceu nova)');
    ok(tool.parameters.required.length === 0, 'F2 search_outside é OPCIONAL (sem ele = a listagem de sempre)');
    const P = require(path.join(tmp, 'agent', 'ponte', 'protocol.js'));
    ok(P.PONTE_FORBIDDEN_TOOLS.length === 5, `F3 as 5 INTERNAL-ONLY seguem; achou ${P.PONTE_FORBIDDEN_TOOLS.length}`);
    ok(P.PONTE_EDITING_ACTIONS.length === 64, `F3 editing 64 (69 − 5 ([v1.7.11/campo] +capture_composite +media_list) — a derivação viva seguiu a t67+t71 [t71/F7b] + [v1.7.7/campo] +3 do campo); achou ${P.PONTE_EDITING_ACTIONS.length} [t85/P0] 63→64 / 66→67: +audio_analyze_peaks (a ponte herdou pela lista viva)`);
    ok(!P.PONTE_EDITING_ACTIONS.includes('pasta_list_media'), 'F3 a busca-fora NÃO vaza pra ponte (a descoberta é do cérebro interno; a ponte importa por caminho)');
  }
} catch (e) {
  fail++;
  fails.push(`ERRO FATAL: ${String(e).slice(0, 300)}`);
  console.error('ERRO FATAL:', e);
} finally {
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch { /* noop */ }
}

console.log(`\n${'='.repeat(72)}`);
console.log(`verify-t68-ux-concessao: ${pass} ok / ${fail} falhas`);
if (fail > 0) {
  console.error('FALHAS:');
  for (const f of fails) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log('TODOS OS BLOCOS VERDES — a porta da concessão está no composer e a fronteira é gesto do dono.');
