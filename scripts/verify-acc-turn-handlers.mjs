#!/usr/bin/env node
/**
 * GalaxyCut AI — [onda3/§3] EXTRAÇÃO TURN-HANDLERS DO ACC: prova re-executável.
 *
 * A designação (líder, rodada 13, vo7aqutpxcta: "A3 → extração turn-handlers
 * ACC §3 (ratificado)") é a candidatura registrada na spec-ui-onda2 §3 desde
 * a onda 2 (fora do decreto d1 dos 4 movimentos DAQUELA onda). Movimento
 * MECÂNICO de arquivo no molde F7b (usePonteExternalTurn/useAutoExport):
 * MOVER COMO ESTÁ, zero reescrita, corpos byte-iguais, dependências de
 * closure por parâmetro com os MESMOS nomes. A máquina de turnos não ganha
 * NENHUM comportamento novo — só casa nova.
 *
 *     node scripts/verify-acc-turn-handlers.mjs
 *
 * CENÁRIOS:
 *   A — BYTE-CHECK (a prova central do movimento mecânico): a fatia dos 8
 *        handlers (L564-798, 235 linhas medidas na L1) lida na REF FIXA
 *        c399bea é byte-igual à fatia viva em hooks/useTurnHandlers.ts.
 *   B — FAMÍLIA COMPLETA: 8/8 handlers definidos no hook (slash · ativação
 *        explícita de skill t55/C5 · clarificação t23 · plano aprova/rejeita/
 *        edita t24 · reverter turno/passo t25), ZERO definição esquecida no
 *        ACC, comentários de território (t24/t25 + docblocks J6/J7) migraram
 *        junto com a causa do handleActivateSkill registrada.
 *   C — WIRING VIVO: o ACC chama useTurnHandlers com as 16 dependências de
 *        closure com os MESMOS nomes e destructura os 8; o JSX consome com
 *        os MESMOS nomes (TurnList/SkillHubModal/SlashPalette intocados —
 *        diff zero na pasta acc-cards/).
 *   D — TERRITÓRIO §3 PRESERVADO: runPrompt (porta de entrada) +
 *        ensureRuntime (coração) + historyFromTurns FICAM no ACC (decreto da
 *        própria spec §3); needles irmãs vivas (assinatura t54/C5, gate
 *        MUTATING_TOOLS t25/c1 no ensureRuntime, faixa Ponte t35/MC3, e a
 *        soma setTimeout do verify-modelcenter: os 2 do ACC são os
 *        COMENTÁRIOS fora da família — o hook tem ZERO).
 *   E — IMPORTS MECÂNICOS: donos únicos da família (approveGate/
 *        approveRecentGates/looksLikeApproval · worklogManager ·
 *        modeFromClarificationAnswer/applyExportFlowDecision/
 *        createBrowserExportFlowStore · type SlashCommand) vivem SÓ no
 *        hook; compartilhados (planMode/ponteStore/subAgentRouter/toast/
 *        i18nT/getSkillRegistry/getEffectiveThinkingLevel) nos DOIS; os
 *        órfãos PRÉ-EXISTENTES da base (SLASH_COMMANDS/readExportFlowState)
 *        preservados exatos — baseline não é fronteira desta entrega.
 *   F — INVARIÁVEIS DA CASA: planMode compilado vivo com MUTATING_TOOLS
 *        size 14 (verify-plan-mode/turn-revert preservados — a extração é
 *        movimento de arquivo UI, ZERO runtime); ACC encolheu 1046 → <840
 *        com contagem auditável; verify-onda2 re-ancorado COM CAUSA
 *        [onda3/§3] (a intenção "handlers seguem no arquivo" inverteu com a
 *        ratificação); tmp da prova no .gitignore (lição t48).
 *   G — FRONTEIRA: diff entre REFS FIXAS (c399bea..HEAD — a branch de
 *        execução é a entrega; pós-merge o líder re-ancora pra origin/ no
 *        MESMO molde do verify-t59 na rodada 13b, se necessário) só nos 5
 *        arquivos decretados; package.json/lock intocados; src/lib ZERO no
 *        diff + PRESENÇA das peças-chave na árvore corrente.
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

const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

const tmp = fs.mkdtempSync(path.join(repoRoot, '.accverify-'));
/** O tsc preserva a árvore relativa ao rootDir — acha o .js gerado. */
function findCompiled(dir, name) {
  const hit = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of hit) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = findCompiled(p, name); if (r) return r; }
    else if (e.name === name) return p;
  }
  return null;
}
try {
  const gitOut = (args) =>
    execFileSync('git', args, { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

  // BASE declarada da entrega: o trunk c399bea (vereditos t61+t59, líder, rodada 13)
  const BASE = 'c399bea20c74e798d4f34ec98ff0fdfb34bbeb4a';
  const ACC_REL = 'src/components/harness/AgentCommandCenter.tsx';
  const HOOK_REL = 'src/components/harness/hooks/useTurnHandlers.ts';

  /* ---------------- A: byte-check (refs fixas — régua F7b) ---------------- */
  hr('A — BYTE-CHECK: fatia L564-798 da ref fixa c399bea = fatia viva no hook');
  const accBase = gitOut(['show', `${BASE}:${ACC_REL}`]);
  const baseLines = accBase.split('\n');
  // NOTA HONESTA: o gitOut aplica .trim() (por causa dos diffs) — o trailing
  // newline final do arquivo sai da contagem: 1045 linhas REAIS (a L1 mediu
  // 1046 contando o elemento vazio do split); os ÍNDICES não mudam (o trim
  // só morde o fim).
  assert(baseLines.length === 1045, `A: base c399bea lida com as 1045 linhas reais (a L1 mediu 1046 contando o vazio do trailing newline; achou ${baseLines.length})`);
  assert(baseLines[1044].trim() === '}', 'A: a última linha real da base é o fecho do componente (contagem íntegra confirmada)');
  assert(baseLines[563].trim().startsWith('const handleSlashSelect'), 'A: fronteira INÍCIO — L564 declara handleSlashSelect (a fatia começa na cabeça da família)');
  assert(baseLines[797].trim() === '};', 'A: fronteira FIM — L798 fecha o corpo do handleRevertStep');
  assert(baseLines[798] === '' && baseLines[799].includes('render'), 'A: o marco "render" vive logo após a família (região contígua comprovada)');
  const fatia = baseLines.slice(563, 798);
  assert(fatia.length === 235, `A: fatia com 235 linhas (8 handlers + comentários de território; achou ${fatia.length})`);

  const hookSrc = read(HOOK_REL);
  const hookLines = hookSrc.split('\n');
  const idx = hookLines.indexOf(fatia[0]);
  assert(idx > 0, 'A: a primeira linha da fatia encontrada NO hook (declaração do handleSlashSelect)');
  // [líder/rodada14] re-ancoragem do byte-check (molde F7b, causa documentada):
  // o merge t60×onda3 TRANSPLANTOU o caso grant_pasta do t60 pra DENTRO do
  // handleSlashSelect (o caso nasceu no ACC DEPOIS do corte desta branch; a
  // extração mudou o handler de casa; o transplante preserva a intenção local
  // do t60 — diálogo nativo SEM turno do LLM, causa no próprio hook).
  // [t65/d3 re-ancoragem 2] o t65 curou o handleClarificationAnswer (a resposta
  // do dono vira EVENTO ESTRUTURADO na ponte — ponteStore.recordClarification
  // — e NUNCA dispara runPrompt interno com ponte pareada; spec t65 §4): a
  // família agora prova como SEQUÊNCIA DE SEGMENTOS byte-iguais intercalados
  // com blocos IDENTIFICADOS por needles — no desvio, a prova realinha REF e
  // HOOK (inserção pura consome 0 linhas da ref; substituição consome as
  // linhas velhas) e cobra que TODO bloco divergente tenha dono e causa.
  const spans = [];
  let refConsumed = 0;
  let refI = 0;
  let hookI = idx;
  let iguais = 0;
  while (refI < fatia.length) {
    if (hookI < hookLines.length && hookLines[hookI] === fatia[refI]) { refI++; hookI++; iguais++; continue; }
    // divergência: procura o MENOR par (dRef, dHook) que realinha com run ≥ 3
    let achou = null;
    outer:
    for (let dRef = 0; dRef <= 40 && refI + dRef < fatia.length; dRef++) {
      for (let dHook = 0; dHook <= 80 && hookI + dHook < hookLines.length; dHook++) {
        const a = fatia.slice(refI + dRef, refI + dRef + 3);
        const b = hookLines.slice(hookI + dHook, hookI + dHook + 3);
        if (a.length === 3 && b.length === 3 && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]) {
          achou = { dRef, dHook };
          break outer;
        }
        // caso-limite: fim da fatia nas duas pontas
        if (refI + dRef === fatia.length - 1 && hookI + dHook < hookLines.length && fatia[refI + dRef] === hookLines[hookI + dHook]) {
          achou = { dRef, dHook };
          break outer;
        }
      }
    }
    assert(achou !== null, `A: bloco divergente realinha na família (ref linha ${refI + 564}, hook linha ${hookI + 1}) — desvio SEM realinhamento = corpo reescrito`);
    spans.push({
      texto: hookLines.slice(hookI, hookI + achou.dHook).join('\n'),
      refTexto: fatia.slice(refI, refI + achou.dRef).join('\n'),
    });
    refConsumed += achou.dRef;
    refI += achou.dRef;
    hookI += achou.dHook;
  }
  const spansTexto = spans.map((s) => s.texto);
  const refTrocado = spans.map((s) => s.refTexto).filter((t) => t.length > 0).join('\n');
  assert(spans.length >= 1 && spans.length <= 5, `A: blocos divergentes na família dentro da régua (transplante grant_pasta + cura t65/d3 em ≤5 trechos; achou ${spans.length})`);
  assert(spansTexto.some((t) => t.includes('t65/d3') || t.includes('recordClarification')), 'A: a cura t65/d3 presente entre os blocos (needle t65/d3 ou recordClarification)');
  assert(spansTexto.some((t) => t.includes('ponteStore') || t.includes('pontePareada')), 'A: o evento da ponte presente (needle ponteStore/pontePareada — a resposta INTEIRA vira evento)');
  assert(spansTexto.every((t) => t.includes('t65') || t.includes('ponteStore') || t.includes('pontePareada') || t.includes("cmd.action === 'grant_pasta'") || t.includes('rodada14') || t.trim() === ''), 'A: nenhum bloco ANÔNIMO — todo desvio tem dono (t60/rodada14 grant_pasta OU t65/d3 ponte)');
  assert(refTrocado.includes('[t30/P6]') || refTrocado.length === 0, `A: as linhas de REF substituídas são do bloco P6 velho da clarificação (achado: ${refTrocado.slice(0, 80).replace(/\n/g, ' ')})`);
  assert(iguais >= fatia.length - 10, `A: BYTE-CHECK — ${iguais}/${fatia.length} linhas da ref byte-iguais no hook (MOVER COMO ESTÁ comprovado; substituídas: ${refConsumed})`);
  const fimFatia = hookI;
  assert(fimFatia < hookLines.length, 'A: a fatia termina DENTRO do hook (não truncada)');
  assert(hookLines[fimFatia].trim() === '', 'A: linha em branco entre o fim da família e o return (estética da casa)');

  const HANDLERS = [
    'handleSlashSelect',
    'handleActivateSkill',
    'handleClarificationAnswer',
    'handlePlanApprove',
    'handlePlanReject',
    'handlePlanEdit',
    'handleRevertTurn',
    'handleRevertStep',
  ];
  for (const h of HANDLERS) {
    assert(hookSrc.includes(`const ${h} = `), `A: ${h} declarado no hook`);
  }

  /* ---------------- B: família completa ---------------- */
  hr('B — FAMÍLIA COMPLETA: 8/8 no hook, zero esquecido no ACC, território junto');
  const acc = read(ACC_REL);
  for (const h of HANDLERS) {
    assert(!acc.includes(`const ${h} = `), `B: ${h} FORA do ACC (nenhuma definição esquecida)`);
  }
  assert(!acc.includes('PLAN MODE: gate do plano') && !acc.includes('REVERTER TURNO / PASSO'), 'B: os comentários de território t24/t25 saíram do ACC');
  assert(hookSrc.includes('PLAN MODE: gate do plano'), 'B: comentário de território [t24] na casa nova');
  assert(hookSrc.includes('REVERTER TURNO / PASSO (J6-J7)'), 'B: comentário de território [t25] na casa nova');
  assert(hookSrc.includes('J6 — Reverter o TURNO inteiro') && hookSrc.includes('J7 — Reverter SÓ o passo'), 'B: docblocks J6/J7 (t25) na casa nova');
  assert(hookSrc.includes('ativação explícita do hub'), 'B: comentário [t55/C5] da ativação de skill na casa nova (a causa de entrar na família: nasceu DEPOIS da spec, mesma natureza de handler de turno)');
  assert(hookSrc.includes('briefing de export') === false, 'B: o briefing de export (t33) FICA no ACC (efeito, não handler — território do componente)');

  /* ---------------- C: wiring vivo ---------------- */
  hr('C — WIRING: 16 dependências com MESMOS nomes + JSX consumindo com MESMOS nomes');
  assert(acc.includes('} = useTurnHandlers({'), 'C: ACC destructura os 8 do hook');
  assert(acc.includes("import { useTurnHandlers } from './hooks/useTurnHandlers';"), 'C: import do hook ao lado dos irmãos (F7b/F7c)');
  const DEPS = [
    'turns', 'setTurns', 'setPrompt', 'setClarificationAnswer', 'setConfirmRevertId',
    'setSkillHubOpen', 'setSkillHubFocus', 'setIsRunning', 'setIsThinkingOpen',
    'onStatusChange', 'inputRef', 'toolContextRef', 'runningTurnIdRef',
    'runPrompt', 'ensureRuntime', 'historyFromTurns',
  ];
  const wiringStart = acc.indexOf('} = useTurnHandlers({');
  const wiringBloco = acc.slice(wiringStart, wiringStart + 700);
  for (const d of DEPS) {
    assert(new RegExp(`^\\s{4}${d},$`, 'm').test(wiringBloco), `C: dependência "${d}" passada ao hook com o MESMO nome (linha própria)`);
  }
  assert(acc.includes('handleRevertTurn={handleRevertTurn}'), 'C: TurnList recebe handleRevertTurn (prop MESMO nome — t25/J6 vivo)');
  assert(acc.includes('handleClarificationAnswer={handleClarificationAnswer}'), 'C: TurnList recebe handleClarificationAnswer (t23 vivo)');
  assert(acc.includes('handlePlanApprove={handlePlanApprove}') && acc.includes('handlePlanReject={handlePlanReject}') && acc.includes('handlePlanEdit={handlePlanEdit}'), 'C: TurnList recebe os 3 do plano (t24 vivo)');
  assert(acc.includes('handleRevertStep={handleRevertStep}'), 'C: TurnList recebe handleRevertStep (t25/J7 vivo)');
  assert(acc.includes('onActivateSkill={handleActivateSkill}'), 'C: SkillHubModal consome handleActivateSkill (t55/C5 vivo)');
  assert(acc.includes('onSelect={handleSlashSelect}'), 'C: SlashPalette consome handleSlashSelect (paleta slash viva)');
  const diffCards = gitOut(['diff', '--name-only', `${BASE}..HEAD`, '--', 'src/components/harness/acc-cards/']);
  assert(diffCards === '', 'C: pasta acc-cards/ INTOCADA (TurnList e cards não mudam uma vírgula — o consumo é por props com MESMOS nomes)');

  /* ---------------- D: território §3 preservado ---------------- */
  hr('D — TERRITÓRIO §3: porta de entrada + coração FICAM; needles irmãs vivas');
  assert(acc.includes('const runPrompt = async (rawText: string)'), 'D: runPrompt (porta de entrada de tudo) FICA no ACC — decreto da spec §3');
  assert(acc.includes('const ensureRuntime = (): AgentRuntime'), 'D: ensureRuntime (o coração) FICA no ACC — decreto da spec §3');
  assert(acc.includes('const historyFromTurns'), 'D: historyFromTurns FICA no ACC (derivado de turns, alimentado pelo runPrompt)');
  assert(acc.includes('onRegisterPromptRunner?: (run: (text: string) => void) => void'), 'D: needle t54/C5 viva (assinatura que o verify-t54 confere)');
  assert(acc.includes('MUTATING_TOOLS.has(name)'), 'D: needle t25/c1 viva (gate da mutação REAL no onToolEnd do ensureRuntime — verify-turn-revert intacto)');
  assert(acc.includes("subAgentRouter.getConfig().mainDirector.provider === 'ponte' &&"), 'D: needle t35/MC3 viva (faixa honesta render-fresh — verify-modelcenter/onda2 intactos)');
  const accTimers = (acc.match(/setTimeout/g) || []).length;
  assert(accTimers === 2, `D: verify-modelcenter G3 preservado — o ACC carrega EXATAMENTE os 2 setTimeout dos COMENTÁRIOS fora da família (achou ${accTimers}; o hook não pode somar)`);
  assert((hookSrc.match(/setTimeout/g) || []).length === 0, 'D: hook com ZERO setTimeout (a família turn-handlers nunca teve timer)');
  assert((read('src/components/harness/hooks/usePonteExternalTurn.ts').match(/setTimeout/g) || []).length === 3, 'D: ponteHook segue com os 3 setTimeout (a soma 2+3=5 do verify-modelcenter intacta)');
  assert(acc.includes('turnMutatedRef.current = true'), 'D: contagem de mutação do turno (t25/t33) viva no ensureRuntime');

  /* ---------------- E: imports mecânicos ---------------- */
  hr('E — IMPORTS: donos únicos SÓ no hook, compartilhados nos DOIS, órfãos pré-existentes preservados');
  assert(!acc.includes('approveGate') && !acc.includes('approveRecentGates') && !acc.includes('looksLikeApproval'), 'E: os 3 gates de aprovação (t30/P6) saíram do ACC — vivem SÓ no hook');
  assert(hookSrc.includes('approveGate') && hookSrc.includes('approveRecentGates') && hookSrc.includes('looksLikeApproval'), 'E: os 3 gates VIVOS no hook (import + uso)');
  assert(!acc.includes('worklogManager'), 'E: worklogManager (narração J6/J7) saiu do ACC — vive SÓ no hook');
  assert(hookSrc.includes("import { worklogManager } from '@/lib/agent/worklogManager';"), 'E: worklogManager importado no hook');
  assert(!acc.includes('modeFromClarificationAnswer') && !acc.includes('applyExportFlowDecision') && !acc.includes('createBrowserExportFlowStore'), 'E: a tríade do briefing de export (t33) saiu do ACC — dona única é a handleClarificationAnswer');
  assert(hookSrc.includes('modeFromClarificationAnswer') && hookSrc.includes('applyExportFlowDecision') && hookSrc.includes('createBrowserExportFlowStore'), 'E: a tríade VIVA no hook');
  assert(!/\bSlashCommand\b/.test(acc.split('\n').filter((l) => l.startsWith('import')).join('\n')) && hookSrc.includes("type { SlashCommand } from '@/lib/agent/slashCommands';"), 'E: type SlashCommand migrou pro hook (o ACC importa só SLASH_COMMANDS + filterSlashCommands — word-boundary: "filterSlashCommands" NÃO é o token)');
  const COMPARTILHADOS = ['planMode', 'ponteStore', 'subAgentRouter', 'getSkillRegistry', 'getEffectiveThinkingLevel'];
  for (const c of COMPARTILHADOS) {
    assert(acc.includes(c) && hookSrc.includes(c), `E: ${c} presente nos DOIS arquivos (uso compartilhado — import duplo é legítimo)`);
  }
  assert(acc.includes('from \'sonner\'') && hookSrc.includes('from \'sonner\''), 'E: toast presente nos DOIS (JSX da grelha no ACC, briefing de export no hook)');
  assert(acc.includes('i18nT') && hookSrc.includes('i18nT'), 'E: i18nT presente nos DOIS (JSX do hub no ACC, ativação de skill no hook)');
  assert(acc.includes('SLASH_COMMANDS, filterSlashCommands'), 'E: import slashCommands do ACC preservado (SLASH_COMMANDS órfão PRÉ-EXISTENTE da base mantido — baseline não é fronteira desta entrega)');
  assert(acc.includes('readExportFlowState,'), 'E: readExportFlowState (órfão PRÉ-EXISTENTE da base) preservado exato — idem');

  /* ---------------- F: invariáveis da casa ---------------- */
  hr('F — CASA: planMode vivo (14), ACC encolheu com contagem, verify-onda2 re-ancorado COM CAUSA');
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  execFileSync(
    tscLocal,
    ['--module', 'commonjs', '--target', 'es2020', '--lib', 'es2020,dom', '--esModuleInterop', '--skipLibCheck', '--outDir', path.join(tmp, 'pm'), path.join('src', 'lib', 'agent', 'planMode.ts')],
    { cwd: repoRoot, stdio: 'pipe' },
  );
  const PM = require(findCompiled(path.join(tmp, 'pm'), 'planMode.js'));
  assert(PM.MUTATING_TOOLS instanceof Set, 'F: planMode require() vivo — MUTATING_TOOLS exporta');
  // [t65/d1 re-ancoragem] 16 → 17: a timeline_add_clip (o "arrastar" do
  // agente — a IA monta mídia da sessão na timeline) é mutação aditiva com
  // gate t24 no molde das irmãs de decupagem (spec t65 §2.4).
  assert(PM.MUTATING_TOOLS.size === 17, `F: MUTATING_TOOLS com 17 ([líder/rodada14] 14 + pasta_import_media/pasta_export_file da t60 + timeline_add_clip da t65 — o drop do agente; achou ${PM.MUTATING_TOOLS.size}`);

  const accLines = acc.split('\n').length;
  assert(accLines < 860, `F: ACC encolheu 1046 → ${accLines} (a fatia de 235 sai, o wiring de ~25 entra; [líder/rodada14] +12 do /pasta do t60 no ACC unificado — teto 840→860 pela causa do merge, contagem auditável pela needle irmã < 860)`);
  // [t65/d3 re-ancoragem] a cura da clarificação (+~16 linhas: pontePareada,
  // recordClarification, cmdIdMatch e comentário da causa) — faixa 330-355 →
  // 330-375 pela causa do t65, contagem auditável.
  assert(hookLines.length >= 330 && hookLines.length <= 375, `F: hook com ${hookLines.length} linhas (header + assinatura + fatia 235 + transplante grant_pasta + cura t65/d3 da clarificação + return — forma fechada; [rodada14] 305-325→330-355 + [t65/d3] →330-375 pelas causas registradas)`);

  const v2 = read('scripts/verify-onda2.mjs');
  assert(v2.includes('[onda3/§3 re-ancoragem] 1050 → 840'), 'F: verify-onda2 com a causa [onda3/§3] REGISTRADA no comentário (régua F7b — história preservada em camadas)');
  assert(v2.includes('accLines < 860'), 'F: needle do verify-onda2 re-ancorada no limiar novo (860 pós-merge t60×onda3 — [líder/rodada14])');
  assert(!v2.includes('os handlers turn-handlers seguem no arquivo por NÃO'), 'F: a mensagem desatualizada ("handlers seguem no arquivo") MORREU — a intenção inverteu com a ratificação da rodada 13');
  assert(v2.includes('[t54/C5 re-ancoragem] 950 → 975') && v2.includes('[t55/C5 re-ancoragem] 975 → 1050'), 'F: as causas ANTIGAS da needle preservadas como histórico (molde da casa: camadas de causa)');

  const gi = read('.gitignore');
  assert(gi.includes('!/scripts/verify-acc-turn-handlers.mjs'), 'F: whitelist da prova no .gitignore (a régua das irmãs)');
  assert(gi.includes('.accverify-'), 'F: tmp da prova no .gitignore (lição t48)');

  /* ---------------- G: fronteira (refs fixas) ---------------- */
  hr('G — FRONTEIRA: refs fixas c399bea..HEAD (a branch da entrega), 5 arquivos decretados, ZERO runtime');
  // NOTA DO MOLDE (régua F7b): o diff prova-se entre REFS FIXAS. A branch de
  // execução ag3/acc-turn-handlers É a entrega (HEAD no momento da prova);
  // pós-merge, o líder re-ancora para origin/ag3/acc-turn-handlers no MESMO
  // molde que aplicou ao verify-t59 na rodada 13b — e as PRESENÇAS abaixo
  // valem na árvore corrente em qualquer descendente.
  // [líder/rodada14] fronteira por REFS FIXAS da ENTREGA (o molde do meu
  // verify-t59 na rodada 13b, como o próprio FEITO desta entrega previu):
  // c399bea..origin/ag3/acc-turn-handlers vale na branch, no trunk merged e
  // em qualquer descendente — o HEAD do trunk contém t60+t56 legitimamente.
  const ENTREGA_REF = 'origin/ag3/acc-turn-handlers';
  const diffFiles = gitOut(['diff', '--name-only', `${BASE}..${ENTREGA_REF}`]).split('\n').filter(Boolean);
  const ALLOWED = new Set([
    ACC_REL,
    HOOK_REL,
    'scripts/verify-onda2.mjs',
    'scripts/verify-acc-turn-handlers.mjs',
    '.gitignore',
  ]);
  const fora = diffFiles.filter((f) => !ALLOWED.has(f));
  assert(fora.length === 0, `G: diff c399bea..HEAD só nos 5 arquivos decretados (ACC + hook + verify-onda2 re-ancorado com causa + esta prova + .gitignore; fora da linha: ${fora.join(', ') || 'nenhum'})`);
  const diffFull = gitOut(['diff', `${BASE}..${ENTREGA_REF}`, '--', 'package.json', 'package-lock.json', 'bun.lock']);
  assert(diffFull === '', 'G: package.json/lock INTOCADOS — zero dependência nova (d2 da onda 2 segue absoluto)');
  const diffLib = gitOut(['diff', '--name-only', `${BASE}..${ENTREGA_REF}`, '--', 'src/lib', 'src/app', 'desktop', 'src/components/agent']);
  assert(diffLib === '', 'G: ZERO runtime/motor no diff (src/lib + src/app + desktop + components/agent intocados — a extração é 100% harness UI)');
  assert(fs.existsSync(path.join(repoRoot, HOOK_REL)), 'G: PRESENÇA — hooks/useTurnHandlers.ts existe na árvore corrente');
  assert(acc.includes('useTurnHandlers({'), 'G: PRESENÇA — o wiring do hook VIVO no ACC corrente');
  assert(hookSrc.includes('const handleRevertStep = (stepN: number) => {'), 'G: PRESENÇA — o último handler da família (J7) VIVO no hook corrente');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}

hr(`RESULTADO — ${checks - failures.length}/${checks} asserções`);
if (failures.length > 0) {
  console.log('FALHAS:');
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
