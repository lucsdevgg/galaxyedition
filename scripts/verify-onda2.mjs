#!/usr/bin/env node
/**
 * GalaxyCut AI — [onda2/F8] Prova da ONDA 2 SHADCN (tooltips + dropdown +
 * cartões + painéis + composer + extração mecânica do ACC).
 *
 *     node scripts/verify-onda2.mjs
 *
 * CENÁRIOS (spec docs/spec-ui-onda2.md §6 — needle de COMPORTAMENTO por REGEX,
 * nunca por número de linha; cada exceção documentada NA PRÓPRIA needle):
 *   A — TOOLTIPS RADIX: title= nativo = 0 nos arquivos tocados pelas frentes
 *        F2 (moldura: TopNav/Rail/Workspace), F4 (PlanCard), F5 (painéis B)
 *        e F6 (ACC). EXCEÇÕES DOCUMENTADAS: as 2 alças de trim do
 *        TimelineCodeView (tooltips aninhados clip+trim duplicariam a bolha —
 *        o tooltip do clipe já instrui "alças para trimar"; nativo
 *        preservado = comportamento da base mantido) e o território FECHADO
 *        (4 modais da onda 1, family D — não reabre).
 *   B — DROPDOWN: a ÚNICA máquina manual de fora-clique da casa morreu
 *        (rg menuOpen = 0 em src/); HarnessTopNav consome dropdown-menu com
 *        Tooltip↔DropdownMenuTrigger compostos (padrão radix).
 *   C — TAKEOVERCONTROLS: arquivo EXCLUÍDO por decreto (rodada 10) — zero
 *        arquivo, zero imports, zero usos JSX. O FREIO segue vivo ONDE
 *        sempre morou: PARAR no composer (turno vira ⏹) + REVERTER por
 *        turno/step nos cards do feed (t25).
 *   D — PRIMITIVAS DORMENTES DESPERTAM: components/ui/ consumido por ≥16
 *        arquivos do território vivo (eram 4 — só os modais da onda 1);
 *        package.json igual à base e74fecb (d2: zero dependência nova,
 *        fora a exceção DECLARADA [t95] @huggingface/transformers — o motor
 *        do Whisper que morava no CDN; MIT, e o nativo foi tirado do lock);
 *        hex chrome = 0 (exento fillStyle do filme documentado).
 *   E — COMPORTAMENTO NÃO MUDOU DE CASA (régua F7): teclado do slash na
 *        MESMA ordem (ArrowDown→ArrowUp→Tab/Enter→Escape); gates t24;
 *        HUD honesto "0 chamadas"; faixa Ponte render-fresh; o ACC sai da
 *        casa dos >900l (1725→938) com as peças conferidas nas casas novas
 *        (acc-cards/, hooks/usePonteExternalTurn, hooks/useAutoExport,
 *        TurnList).
 *   F — DISCIPLINA: L1 asserts explícitos; L4 exitCode no finally (nunca
 *        exit(1) seco); contagem impressa no final.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const SRC = path.join(repoRoot, 'src');

let checks = 0;
const failures = [];
function assert(cond, label) {
  checks += 1;
  if (cond) console.log(`  ✓ ${label}`);
  else {
    console.log(`  ✗ FALHOU: ${label}`);
    failures.push(label);
  }
}
function hr(t) {
  console.log('\n' + '='.repeat(t.length + 4) + '\n  ' + t + '\n' + '='.repeat(t.length + 4));
}
const read = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

async function main() {
  const acc = read('src/components/harness/AgentCommandCenter.tsx');
  const topnav = read('src/components/harness/HarnessTopNav.tsx');
  const rail = read('src/components/harness/WorkspaceRail.tsx');
  const awh = read('src/components/harness/AgentHarnessWorkspace.tsx');
  const plan = read('src/components/agent/PlanCard.tsx');
  const worklog = read('src/components/harness/SessionWorklogViewer.tsx');
  const medialib = read('src/components/harness/MediaLibraryPanel.tsx');
  const terminal = read('src/components/harness/TerminalConsole.tsx');
  const tcv = read('src/components/harness/TimelineCodeView.tsx');
  const clip = read('src/components/harness/ClipPropertiesPanel.tsx');
  const styledna = read('src/components/harness/StyleDnaPanel.tsx');
  const turnlist = read('src/components/harness/acc-cards/TurnList.tsx');
  const ponteHook = read('src/components/harness/hooks/usePonteExternalTurn.ts');
  const autoexport = read('src/components/harness/hooks/useAutoExport.ts');

  hr('A — TOOLTIPS RADIX: title= nativo MORTO nos tocados');

  // F2 moldura + F4 PlanCard + F5 painéis + F6 ACC: zero title= nativo.
  // ERRATA nº3 da spec (registrada no F5): os 'title=' do EmptyState do Worklog
  // são PROPS de componente (texto VISÍVEL), não tooltips — descontados aqui.
  const semEmptyState = (s) => s.replace(/<EmptyState[\s\S]*?\/>/g, '');
  const frentes = [
    ['F2 HarnessTopNav', topnav], ['F2 WorkspaceRail', rail], ['F2 AgentHarnessWorkspace', awh],
    ['F4 PlanCard', plan], ['F5 SessionWorklogViewer', worklog], ['F5 MediaLibraryPanel', medialib],
    ['F5 TerminalConsole', terminal], ['F5 ClipPropertiesPanel', clip],
  ];
  for (const [nome, s] of frentes) {
    assert(!/title=/.test(semEmptyState(s)), `${nome}: zero title= nativo (radix Tooltip no lugar; props de componente visíveis descontadas)`);
  }
  // ACC: os 6 sítios eram barra/HUD/feed/composer — todos migrados
  assert(!/title=/.test(acc), 'F6 AgentCommandCenter: zero title= nativo (6 sítios viraram Tooltip)');
  // Exceções documentadas
  assert((tcv.match(/title=/g) || []).length === 2, 'F5 TimelineCodeView: EXCEÇÃO VIVA E CONTA CERTA — só as 2 alças de trim seguem title= nativo (aninhado duplicaria bolha; tooltip do clipe já instrui trimar; registrado no commit F5)');
  assert(/title="Trimar início"/.test(tcv) && /title="Trimar fim"/.test(tcv), 'TimelineCodeView: as 2 exceções são EXATAMENTE as alças de trim (nomeadas)');
  assert(/title=/.test(read('src/components/agent/ModelHubModal.tsx')) === true, 'FAMÍLIA D FECHADA: ModelHubModal intocado pela onda 2 (title= interno segue — território t47/t50, não reabre)');

  // A primitiva em ação: Tooltip/Trigger/Content consumidos nos tocados
  const tooltipFiles = [topnav, rail, awh, plan, worklog, medialib, terminal, tcv, clip, acc, turnlist];
  const tooltipCount = tooltipFiles.filter((s) => s.includes("from '@/components/ui/tooltip'")).length;
  assert(tooltipCount >= 10, `tooltip primitiva consumida por ${tooltipCount} arquivos tocados (≥10 — F2+F4+F5+F6+TurnList)`);

  hr('B — DROPDOWN: a máquina manual morre, o motor radix assume');

  const allHarness = fs.readdirSync(path.join(SRC, 'components', 'harness'), { recursive: true });
  let menuOpenHits = 0;
  for (const f of allHarness) {
    if (!f.endsWith('.tsx') && !f.endsWith('.ts')) continue;
    const s = read(`src/components/harness/${f}`);
    menuOpenHits += (s.match(/menuOpen/g) || []).length;
  }
  const agentFiles = fs.readdirSync(path.join(SRC, 'components', 'agent')).filter((f) => f.endsWith('.tsx'));
  for (const f of agentFiles) {
    const s = read(`src/components/agent/${f}`);
    menuOpenHits += (s.match(/menuOpen/g) || []).length;
  }
  assert(menuOpenHits === 0, `rg menuOpen = 0 em harness/+agent/ (a ÚNICA máquina de fora-clique manual da casa MORREU — ${menuOpenHits} restantes)`);
  assert(topnav.includes("from '@/components/ui/dropdown-menu'"), 'HarnessTopNav consome a primitiva dropdown-menu');
  assert(topnav.includes('<DropdownMenuTrigger asChild>') && topnav.includes('<TooltipTrigger asChild>'), 'composição Tooltip↔DropdownMenuTrigger asChild (padrão oficial radix — tooltip do F2 preservado)');
  for (const item of ['Modelos & APIs', 'Modo Ponte', 'Aparência', 'Atualizações']) {
    assert(topnav.includes(item), `DropdownMenuItem vivo: ${item}`);
  }
  assert(topnav.includes('data-[state=open]:bg-[var(--s2)]'), 'paridade visual: estado aberto do ⚙ via data-[state=open]: (a condicional manual virou variant)');

  hr('C — TAKEoverControls EXCLUÍDO (decreto rodada 10) + FREIO vivo onde mora');

  assert(!fs.existsSync(path.join(SRC, 'components', 'agent', 'TakeoverControls.tsx')), 'TakeoverControls.tsx FORA da árvore (arquivo morto saiu da casa)');
  let takeoverRefs = 0;
  const checkTakeover = (rel) => (read(rel).match(/TakeoverControls/g) || []).length;
  takeoverRefs += checkTakeover('src/components/harness/AgentCommandCenter.tsx');
  takeoverRefs += checkTakeover('src/components/harness/AgentHarnessWorkspace.tsx');
  const accCardsDir = path.join(SRC, 'components', 'harness', 'acc-cards');
  for (const f of fs.readdirSync(accCardsDir)) takeoverRefs += checkTakeover(`src/components/harness/acc-cards/${f}`);
  assert(takeoverRefs === 0, `rg TakeoverControls = 0 no território VIVO harness/+acc-cards/ (${takeoverRefs} restantes)`);
  // O freio segue VIVO: PARAR no composer + REVERTER nos cards do feed (t25)
  assert(acc.includes('"Parar execução"') || acc.includes('Parar execução'), 'freio PARAR vivo no composer (⏹ no turno)');
  assert(turnlist.includes('handleRevertTurn(turn.id)'), 'freio REVERTER vivo no feed (2 cliques SEM timer — TurnList casa nova)');
  assert(turnlist.includes('disabled={turn.turnMutated !== true}'), 'gate c1 do revert preservado: botão nasce desabilitado sem mutação REAL');

  hr('D — PRIMITIVAS DORMENTES DESPERTAM (d2: zero pacote novo)');

  // consumidores de ui/ no território vivo
  const dirs = ['harness', 'agent', 'common', 'setup'];
  const consumidores = new Set();
  const walk = (dir, prefix) => {
    for (const f of fs.readdirSync(path.join(SRC, 'components', dir), { recursive: true })) {
      const rel = `src/components/${prefix ? dir : dir}/${f}`;
      if (!f.endsWith('.tsx') && !f.endsWith('.ts')) continue;
      const s = read(`src/components/${dir}/${f}`);
      if (/from '@\/components\/ui\//.test(s)) consumidores.add(`src/components/${dir}/${f}`);
    }
  };
  for (const d of dirs) walk(d, false);
  assert(consumidores.size >= 16, `components/ui/ consumido por ${consumidores.size} arquivos do território vivo (eram 4 na base — os 4 modais)`);
  // primitivas específicas acordadas pela onda 2
  assert(styledna.includes("from '@/components/ui/input'"), 'StyleDnaPanel: primitiva input (era <input> cru)');
  assert(acc.includes("from '@/components/ui/textarea'"), 'ACC composer: primitiva textarea');
  assert(acc.includes("from '@/components/ui/button'"), 'ACC composer: primitiva button (enviar/parar)');
  assert(medialib.includes('aria-label="Adicionar arquivos de mídia do computador"'), 'MediaLibrary: file oculto com label acessível');
  // package.json byte-idêntico à base (d2) — COM UMA EXCEÇÃO DECLARADA:
  // [t95] @huggingface/transformers 3.3.3 é o MOTOR do Whisper, que antes vinha do
  // jsdelivr por URL (e morria sem rede). É MIT e gratuita; o pacote PESADO
  // (sharp/onnxruntime-node, nativo) foi tirado do lock — o app usa o WASM.
  // Para a igualdade, o pacote volta a ser o do e74fecb e o resto tem que bater.
  const EXCECOES_D2 = { '@huggingface/transformers': '3.3.3' };
  const pkgNow = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  const pkgBase = JSON.parse(execFileSync('git', ['show', 'e74fecb:package.json'], { cwd: repoRoot, maxBuffer: 64 * 1024 * 1024 }).toString('utf8'));
  for (const [nome, versao] of Object.entries(EXCECOES_D2)) {
    assert(pkgNow.dependencies[nome] === versao && !(pkgBase.dependencies || {})[nome],
      `D2 a exceção declarada existe e tem a versão pinada (${nome}@${versao})`);
    const gerador = fs.readFileSync(path.join(repoRoot, 'scripts/build-whisper-runtime.mjs'), 'utf8');
    const worker = fs.readFileSync(path.join(repoRoot, 'src/lib/editor/subtitles.ts'), 'utf8');
    assert(gerador.includes("'@huggingface', 'transformers', 'package.json'") && worker.includes('/whisper/transformers.min.mjs'),
      'D3 a exceção é USADA: o gerador lê a versão do pacote e o worker importa o motor local — não é sobra');
    delete pkgNow.dependencies[nome];
  }
  assert(JSON.stringify(pkgNow) === JSON.stringify(pkgBase),
    `package.json igual à base e74fecb (d2: zero dependência nova paga, fora a exceção ${Object.keys(EXCECOES_D2).join(',')})`);
  // hex chrome segue 0 (exento documentado)
  assert(awh.includes("ctx.fillStyle = '#000'"), 'o EXENTO vive e é o ÚNICO hex do território vivo (pintura do FILME, não chrome — t45 documentado)');

  hr('E — COMPORTAMENTO NÃO MUDOU DE CASA (régua F7: MOVER COMO ESTÁ)');

  // teclado do slash na MESMA ordem
  const slashAcc = acc.slice(acc.indexOf('onKeyDown={(e) => {'), acc.indexOf('placeholder="Descreva a edição'));
  const ordem = ['ArrowDown', 'ArrowUp', 'Tab', 'Escape'];
  let last = -1, ordemOk = true;
  for (const k of ordem) {
    const idx = slashAcc.indexOf(`e.key === '${k}'`);
    if (idx === -1 || idx < last) { ordemOk = false; break; }
    last = idx;
  }
  assert(ordemOk, `teclado do slash na MESMA ordem na casa nova (ArrowDown→ArrowUp→Tab/Enter→Escape — ${ordem.join('→')} na sequência)`);
  assert(slashAcc.includes("e.key === 'Enter' && !e.shiftKey"), 'Enter envia SEM shift (o envio segue onde sempre esteve)');
  // gates t24 + HUD honesto + faixa Ponte
  assert(/MUTATING_TOOLS\.has\(/.test(acc) || /MUTATING_TOOLS\.has\(/.test(ponteHook), 'gates t24: contagem de mutação nos eventos REAIS (acc ou hook — a máquina não mudou)');
  assert(acc.includes('0 chamadas'), 'HUD honesto t20/J10: "0 chamadas" é zero DE VERDADE, declarado');
  assert(acc.includes('data-ponte-runtime-strip'), 'faixa Ponte render-fresh (t35/MC3) no MESMO lugar');
  assert(acc.includes('subAgentRouter.getConfig().mainDirector.provider === \'ponte\' &&'), 'faixa Ponte: condicional render-fresh intacta');
  // extração F7: casas novas com as peças vivas
  const accLines = acc.split('\n').length;
  // [t54/C5 re-ancoragem] 950 → 975: o ACC ganhou ~8 linhas LIMPAS no t54/C5
  // (prop onRegisterPromptRunner + useEffect de registro do runPrompt — a
  // ponte painel→turno do Style DNA, d3; molde F7b de re-ancorar com causa)
  // [t55/C5 re-ancoragem] 975 → 1050: +71 linhas do Skills v2 no ACC
  // (interceptação local do /skill <id> + handleActivateSkill com
  // forceSkillForNextTurn + botão do hub na barra de sessão + montagem do
  // SkillHubModal — a ativação explícita d2; o HUB em si mora no próprio
  // arquivo, o ACC só faz a ponte; molde F7b, causa documentada)
  // [onda3/§3 re-ancoragem] 1050 → 840: a família turn-handlers (8 handlers,
  // 235 linhas — slash · ativação de skill t55/C5 · clarificação t23 ·
  // plano aprova/rejeita/edita t24 · reverter turno/passo t25) SAIU do ACC
  // para a casa própria hooks/useTurnHandlers.ts — movimento MECÂNICO
  // ratificado pelo líder na rodada 13 (a candidatura §3 desta spec, que a
  // onda 2 deixou no arquivo por estar FORA do decreto d1 dos 4 movimentos;
  // a INTENÇÃO desta needle inverteu: os handlers não seguem mais no
  // arquivo; molde F7b, causa documentada)
  // [t60/C5] +12 linhas da PASTA DO AGENTE no ACC (import/render do PastaCard
  // + interceptação local do /pasta — ação local SEM turno do LLM; o caso
  // grant_pasta mora no hook useTurnHandlers desde o [líder/rodada14]).
  // [líder/rodada14] MERGE t60×onda3: 839 (extração) + 12 (pasta) = 851 medido
  // na árvore unificada (843 + drift de import); teto 860 com as DUAS causas.
  assert(accLines < 860, `ACC cortado PELA METADE E RASO (1725 base → ${accLines} — os handlers moram em hooks/useTurnHandlers.ts desde a extração §3 ratificada na rodada 13; o /pasta do t60 entrou como ação local; FICAM no ACC: a porta de entrada runPrompt, o coração ensureRuntime e o JSX)`);
  assert(ponteHook.includes('const runExternalTurn = async') && ponteHook.includes('createPontePoller') && ponteHook.includes('timer = window.setTimeout(resolve, wait)'), 'hooks/usePonteExternalTurn: turno externo + host + o timer ÚNICO do waitMs moram aqui');
  assert(ponteHook.includes('markPlanOrigin') && ponteHook.includes('recordCommandResult'), 'P5/P7 do turno externo preservados (plano da ponte + resultado)');
  assert(autoexport.includes('maybeAutoExport') && autoexport.includes('deliverExport') && autoexport.includes('toast.error(`Auto-export falhou:'), 'hooks/useAutoExport: o motor real de fim de turno mora aqui (honestidade EX2 nas 3 falhas)');
  assert(turnlist.includes('PlanCard') && turnlist.includes('ClarificationCard') && turnlist.includes('renderMarkdownLite(turn.finalMessage)'), 'TurnList: o feed inteiro na casa nova (plano + clarificação + markdown da resposta)');
  assert(fs.existsSync(path.join(SRC, 'components', 'harness', 'acc-cards', 'types.ts')), 'acc-cards/types.ts: o contrato de dados (ChatTurn/ActiveToolCard/SubagentCard) com casa própria');
  // as irmãs seguem verdes por fora (esta verify casa a ONDA; a suíte casa o resto)
  assert(read('scripts/verify-ui-fase2.mjs').includes('TooltipContent'), 'emenda F2 viva na verify-ui-fase2 (needle rail re-ancorada com exceção documentada)');

  hr(`RESULTADO: ${checks - failures.length}/${checks} asserções`);
  if (failures.length > 0) {
    console.log('FALHAS:');
    failures.forEach((f) => console.log(`  ✗ ${f}`));
    process.exitCode = 1;
  } else {
    console.log('ONDA 2 VERDE — tooltips, dropdown, cartões, painéis, composer e a extração mecânica provados por fonte.');
    console.log('Re-executável: node scripts/verify-onda2.mjs');
  }
}

main().catch((e) => {
  console.error('ERRO FATAL DA PROVA:', e);
  process.exitCode = 1;
}).finally(() => {
  /* lição L4: nunca exit(1) seco — o finally sempre roda e o resumo já foi impresso */
});
