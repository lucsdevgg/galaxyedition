#!/usr/bin/env node
/**
 * GalaxyCut AI — [t35] Verificação do MODELCENTER (MC1–MC6, P16, EX2).
 *
 * O líder (e qualquer um com o clone) reexecuta:
 *
 *     node scripts/verify-modelcenter.mjs
 *
 * O que esta prova FIXA (spec-modelcenter §6):
 *   A — tipos/labels: 'ponte' é AIProvider de verdade; a label mora em
 *       CONSTANTE PRÓPRIA (PONTE_PROVIDER_LABEL) e DELIBERADAMENTE fora de
 *       PROVIDER_LABELS — seletores de sub-agente seguem limpos (não-meta);
 *   B — O GARGALO DESLIGA O RUNTIME INTERNO (comportamental, cadeia compilada
 *       SEM --strict, molde verify-usage-quota): chatWithTools('ponte')
 *       devolve a recusa honesta ANTES de resolver endpoint, e a chamada que
 *       não houve NÃO entra na conta (session com ZERO registros — contraste:
 *       provedor real na MESMA env instrumenta 1 chamada, então o zero é
 *       significativo, não env quebrada). chatSimple idem (uma porta só).
 *       friendlyLlmError trata ponte como ESTADO, não "erro do provedor";
 *   C — o hub: opção 'Ponte (IA externa)' SÓ no seletor do Diretor (1 ocorrência
 *       de value="ponte" no arquivo); campos de API key somem; card de
 *       pareamento (gerar/copiar/luz/desemparelhar/painel completo), aviso
 *       EX2 intenção-desconectada, crédito MicaelSanPedro (P15) no hub;
 *       thinking honesto (sem grid falso de cérebro externo);
 *   D — MC1: botões usar-em-todas + todos-herdam cobrindo os 5 papéis, com
 *       confirmação visual por função (antes → depois, dismiss explícito),
 *       desabilitado honesto quando Diretor=Ponte (não-meta);
 *   E — P16: banner do hub é ATALHO clicável (não duplica, aponta), prop
 *       focusPonte abre o hub JÁ na opção Ponte, launcher aponta pro hub
 *       (PontePanelModal sai do launcher), emenda P16 formal na spec t30;
 *   F — copiloto: faixa honesta condicional (runtime desligado declarado);
 *   G — disciplina: zero i18n novo (EX3), zero timers novos (contagens iguais
 *       à baseline, cada um nomeado), disjunção de coords com o t33 no master
 *       config (hub não escreve exportSettings/autoExport/agentMode), spec
 *       existe e decide EX2 com motivo.
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

const read = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

const hubSrc = read('src/components/agent/ModelHubModal.tsx');
const accSrc = read('src/components/harness/AgentCommandCenter.tsx');
const launcherSrc = read('src/components/setup/ProjectLauncherHub.tsx');
const typesSrc = read('src/lib/agent/types.ts');
const providersSrc = read('src/lib/agent/providers.ts');
const llmSrc = read('src/lib/agent/llmClient.ts');
const runtimeSrc = read('src/lib/agent/agentRuntime.ts');
const specPonte = read('docs/spec-modo-ponte.md');
const specMC = read('docs/spec-modelcenter.md');

/* ---------------- compilação da cadeia mínima (L1: SEM --strict) ------------- */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t35verify-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--resolveJsonModule',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'llmClient.ts'),
    path.join('src', 'lib', 'agent', 'usageStore.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* ---------------- storage fake (localStorage do browser, no Node) ----------- */

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function requireFrom(paths) {
  for (const p of paths) if (fs.existsSync(p)) return createRequire(import.meta.url)(p);
  throw new Error(`não achei o compilado em: ${paths.join(' | ')}`);
}

async function main() {
  console.log('[t35-verify] GalaxyCut AI — verificação do MODELCENTER (t35)');
  const ms = compileChain();
  console.log(`[t35-verify] cadeia mínima compilada em ${tmp} (${ms} ms, SEM --strict)`);

  /* ============ A — tipos/labels ============ */
  hr('A — TIPOS/LABELS (ponte é AIProvider; seletores de sub-agente limpos)');

  const unionMatch = typesSrc.match(/export type AIProvider =([\s\S]*?);/);
  assert(unionMatch !== null, 'A1 a união AIProvider existe no types.ts');
  assert(
    unionMatch !== null && /'ponte'/.test(unionMatch[1]),
    'A2 [MC2] ponte entra na união AIProvider (provider de primeira classe)'
  );
  assert(
    /não roteável por função|não-meta/i.test(typesSrc),
    'A3 [MC2] comentário de fronteira no tipo: não roteável por função (não-meta)'
  );
  assert(
    /export const PONTE_PROVIDER_LABEL = 'Ponte \(IA externa\)';/.test(providersSrc),
    'A4 [MC2] PONTE_PROVIDER_LABEL exportado com o texto literal da diretriz'
  );
  assert(
    /PONTE_PROVIDER_LABEL/.test(providersSrc) && /não[\s\S]{0,40}entra em PROVIDER_LABELS/i.test(providersSrc),
    'A5 [MC2] motivo registrado: label FORA de PROVIDER_LABELS (Record alimenta seletores de sub-agente e o painel de uso)'
  );
  const labelsBlock = providersSrc.match(/export const PROVIDER_LABELS[^{]*\{([\s\S]*?)\};/);
  assert(
    labelsBlock !== null && !/'ponte'/.test(labelsBlock[1]) && !/ponte:/i.test(labelsBlock[1]),
    'A6 [não-meta] PROVIDER_LABELS NÃO ganha ponte — seletores de sub-agente seguem sem a entrada'
  );

  /* ============ B — o gargalo desliga o runtime interno ============ */
  hr('B — GARGALO ÚNICO (runtime interno desliga honesto; conta intacta)');

  // ambiente browser ANTES do 1º require (molde verify-usage-quota H)
  globalThis.localStorage = fakeStorage();
  let bridgeCalls = 0;
  globalThis.window = {
    galaxyDesktop: {
      isDesktop: true,
      netFetch: async () => {
        bridgeCalls++;
        throw new Error('offline stub — só pro contraste da instrumentação');
      },
    },
  };

  const llm = requireFrom([
    path.join(tmp, 'llmClient.js'),
    path.join(tmp, 'src', 'lib', 'agent', 'llmClient.js'),
    path.join(tmp, 'agent', 'llmClient.js'),
  ]);
  const usage = requireFrom([
    path.join(tmp, 'usageStore.js'),
    path.join(tmp, 'src', 'lib', 'agent', 'usageStore.js'),
    path.join(tmp, 'agent', 'usageStore.js'),
  ]);

  const ponteCfg = { role: 'director', provider: 'ponte', modelName: '', apiKey: '' };
  const res = await llm.chatWithTools(ponteCfg, [{ role: 'user', content: 'oi' }], [], {});
  assert(res.finishReason === 'error', 'B1 [MC3] recusa honesta: finishReason=error (estado, não rede)');
  assert(
    /\[ponte\]/.test(String(res.raw)) && /Runtime interno desligado/i.test(String(res.raw)),
    'B2 [MC3] mensagem [ponte] direciona pro pareamento (não é erro de provedor genérico)'
  );
  assert(
    Object.keys(usage.usageStore.getSession().models).length === 0,
    'B3 [MC3] A CHAMADA QUE NÃO HOUVE NÃO ENTRA NA CONTA — session zero registros'
  );
  // [MC3] chatSimple: a MESMA porta — o contrato EXISTENTE é throw com o raw
  // honesto (o texto [ponte] atravessa idêntico; sub-agentes herdeiros do
  // Diretor-Ponte falham honesto com a mensagem que direciona)
  let threwSimple = '';
  try {
    await llm.chatSimple(ponteCfg, 'sys', 'user');
  } catch (e) {
    threwSimple = String(e && e.message ? e.message : e);
  }
  assert(
    /\[ponte\]/.test(threwSimple) && /Runtime interno desligado/i.test(threwSimple),
    'B4 [MC3] chatSimple atravessa a MESMA porta (throw com o raw [ponte] — contrato preservado)'
  );
  assert(
    Object.keys(usage.usageStore.getSession().models).length === 0,
    'B5 [MC3] chatSimple("ponte") também não conta nada'
  );

  // contraste: provedor REAL na MESMA env instrumenta 1 chamada — o zero acima
  // é o guard, não env quebrada
  const realCfg = { role: 'director', provider: 'openai', modelName: 'gpt-4o', apiKey: 'sk-stub' };
  await llm.chatWithTools(realCfg, [{ role: 'user', content: 'oi' }], [], {});
  const after = usage.usageStore.getSession().models;
  assert(
    Object.keys(after).length === 1 && Object.values(after)[0].calls === 1,
    'B6 [contraste] provedor real registra 1 chamada na MESMA env — instrumentação viva, o zero do B3 é significativo'
  );

  // ordem estrutural no fonte: guard ANTES de resolveEndpoint e ANTES da
  // instrumentação (startedAt) — cobre diretor/sub-agentes/plan/chatSimple
  const guardPos = llmSrc.indexOf("cfg.provider === 'ponte'");
  const resolvePos = llmSrc.indexOf('const ep = resolveEndpoint(cfg);');
  const startedPos = llmSrc.indexOf('const startedAt = Date.now();');
  assert(guardPos >= 0 && resolvePos > guardPos, 'B7 [MC3] guard ANTES de resolveEndpoint (não há base/protocolo a resolver)');
  assert(guardPos >= 0 && startedPos > guardPos, 'B8 [MC3] guard ANTES da instrumentação t20 (nada conta antes de recusar)');
  assert(
    /if \(provider === 'ponte' \|\| raw\.includes\('\[ponte\]'\)\)/.test(runtimeSrc),
    'B9 [MC3] friendlyLlmError: caso ponte PRIMEIRO — estado da casa, nunca "Erro do provedor"'
  );
  assert(
    /Runtime interno desligado/.test(runtimeSrc),
    'B10 [MC3] a mensagem amigável DIRECIONA pro pareamento, não acusa provedor'
  );

  /* ============ C — hub: a Ponte como provider do Diretor ============ */
  hr('C — HUB (opção no Diretor, card de pareamento, EX2, crédito, thinking)');

  assert(
    (hubSrc.match(/value="ponte"/g) || []).length === 1,
    'C1 [MC2] value="ponte" aparece UMA vez — SÓ no seletor do Diretor (sub-agentes limpos)'
  );
  assert(
    /data-ponte-option value="ponte"/.test(hubSrc),
    'C2 [MC2] a opção é endereçável (data-ponte-option) e usa PONTE_PROVIDER_LABEL'
  );
  assert(
    /PONTE_PROVIDER_LABEL/.test(hubSrc),
    'C3 [MC2] o hub importa a label da constante (fonte única)'
  );
  assert(
    /config\.mainDirector\.provider !== 'ponte' && \(\s*<div>/.test(hubSrc.replace(/\n/g, ' ')) ||
      hubSrc.includes("config.mainDirector.provider !== 'ponte' && ("),
    'C4 [MC2] campos de API key SOMEM quando provider é ponte'
  );
  assert(
    /provider === 'ponte' \? \(\s*<PonteProviderCard \/>/.test(hubSrc.replace(/\n/g, ' ')) ||
      hubSrc.includes("provider === 'ponte' ? (") && hubSrc.includes('<PonteProviderCard />'),
    'C5 [MC2] o card de pareamento nasce NO LUGAR do picker de modelo'
  );
  assert(
    /data-ponte-provider-card/.test(hubSrc),
    'C6 [MC2] PonteProviderCard endereçável (data-ponte-provider-card)'
  );
  const cardRegion = hubSrc.slice(hubSrc.indexOf('function PonteProviderCard'), hubSrc.indexOf('function ThinkingLevelSelector'));
  assert(
    /registerPairingAtRelay/.test(cardRegion) && /Conectar e gerar o bloco/.test(cardRegion),
    'C7 [MC2/P1/t47] card gera o bloco REGISTRANDO no relay antes de ativar (revoga o anterior — aviso antes do clique)'
  );
  assert(
    /Copiar bloco/.test(cardRegion) && /buildFullPairingBlock/.test(cardRegion),
    'C8 [MC2/P1] card copia o bloco completo (skill embutida)'
  );
  assert(
    /PONTE_CONNECTED_WINDOW_MS/.test(cardRegion) && /lastSeenMs/.test(cardRegion),
    'C9 [MC2/P3] luz verde por lastSeen REAL janela 15s — zero animação'
  );
  // [t47/needle] o card ganhou UM setTimeout legítimo (apaga a nota de cópia em
  // 4s, MESMO molde t40 do PontePanelModal — d3/d5 da prova verify-t47). O guard
  // de C10 é sobre o CONFIRM do desemparelhamento: a confirmação NÃO pode se
  // auto-resetar por timer. Scope honesto: confirmUnpair só muda por clique.
  const cardTimers = cardRegion.match(/setTimeout/g) || [];
  const confirmResetByTimer = /setTimeout[^\n]*confirmUnpair|confirmUnpair[^\n]*setTimeout/.test(cardRegion);
  assert(
    /ponteStore\.unpair\(\)/.test(cardRegion) && /confirmUnpair/.test(cardRegion) && !confirmResetByTimer &&
      cardTimers.length === 1 && /setCopyNote\(null\), 4000/.test(cardRegion),
    'C10 [MC2/P11] desemparelhar em 2 cliques SEM timer (molde confirmRevert; único timer do card = nota de cópia t47, 4s — confirmação nunca se auto-reseta)'
  );
  assert(
    /Painel completo/.test(cardRegion) && /PontePanelModal/.test(cardRegion),
    'C11 [MC2] painel completo (modos/pausa/auditoria) a 1 clique — máquina única: ponteStore'
  );
  assert(
    /Aviso honesto/.test(cardRegion) && /intenção/.test(cardRegion),
    'C12 [EX2] aviso de intenção-desconectada no card (decisão registrada na spec §4)'
  );
  assert(
    /MicaelSanPedro/.test(hubSrc),
    'C13 [P15] crédito MicaelSanPedro permanece visível no hub (onde o usuário vê a feature)'
  );
  assert(
    /data-ponte-thinking-honest/.test(hubSrc) && /não é um parâmetro que este app envia/.test(hubSrc),
    'C14 [MC3] thinking honesto: cérebro externo não tem grid falso — dito na cara (N0/N3 t21)'
  );
  assert(
    /v === 'ponte'[\s\S]{0,600}modelName: ''/.test(hubSrc),
    'C15 [MC2] modelName ZERO inventado ao escolher ponte (o modelo é a IA-web do usuário)'
  );

  /* ============ D — MC1: usar em todas / todos herdam ============ */
  hr('D — AÇÕES EM LOTE (MC1: 1 clique, confirmação visual do que mudou)');

  assert(
    /data-batch-actions/.test(hubSrc) && /Usar este modelo em todas as funções/.test(hubSrc),
    'D1 [MC1] botão literal da diretriz presente (data-batch-actions)'
  );
  assert(
    /data-batch-herdam/.test(hubSrc) && /Todos herdam o Diretor/.test(hubSrc),
    'D2 [MC1] o INVERSO existe: todos herdam'
  );
  const applyAllFn = hubSrc.slice(hubSrc.indexOf('const applyDirectorToAll'), hubSrc.indexOf('const applyAllInherit'));
  assert(
    /for \(const sub of SUBAGENT_DEFS\)/.test(applyAllFn) && /current\.enabled === true/.test(applyAllFn),
    'D3 [MC1] aplicar-todas percorre os 5 papéis e aplica nos HABILITADOS (herdeiros seguem herdando — spec §2)'
  );
  const inheritFn = hubSrc.slice(hubSrc.indexOf('const applyAllInherit'), hubSrc.indexOf("if (!isOpen) return null;"));
  assert(
    /for \(const sub of SUBAGENT_DEFS\)/.test(inheritFn) && /enabled: false/.test(inheritFn),
    'D4 [MC1] todos-herdam percorre os 5 papéis e desliga os dedicados'
  );
  assert(
    /data-batch-report/.test(hubSrc) && /from/.test(hubSrc) && /to:/.test(hubSrc.replace(/data-batch-actions[\s\S]*?data-batch-report/, '')),
    'D5 [MC1] confirmação VISUAL por função: cartão antes → depois'
  );
  assert(
    /setBatchReport\(null\)/.test(hubSrc),
    'D6 [MC1] o cartão some SÓ por dismiss explícito (nenhum setting silencioso)'
  );
  assert(
    /disabled=\{config\.mainDirector\.provider === 'ponte'\}/.test(hubSrc) && /não-meta da t35/.test(hubSrc),
    'D7 [MC1/não-meta] botão desabilitado honesto quando Diretor=Ponte, com o MOTIVO no title e na linha'
  );
  assert(
    /Mudanças em rascunho/.test(hubSrc),
    'D8 [MC1] o cartão declara: rascunho até Salvar (comportamento do hub preservado)'
  );

  /* ============ E — P16: o banner vira atalho ============ */
  hr('E — P16 (a descoberta vive no hub; Home/banner APONTAM)');

  assert(
    /data-ponte-shortcut/.test(hubSrc) && /setActiveTab\('director'\)/.test(hubSrc),
    'E1 [P16] o banner do hub é CLIQUE que leva ao seletor do Diretor (não duplica, aponta)'
  );
  assert(
    /focusPonte\?: boolean;/.test(hubSrc) && /focusPonte === true\)/.test(hubSrc),
    'E2 [P16] prop focusPonte: o hub ABRE já na opção Ponte (tab Diretor + destaque)'
  );
  assert(
    /data-ponte-focus-hint/.test(hubSrc),
    'E3 [P16] destaque honesto aponta a entrada — o USUÁRIO escolhe (zero setting em silêncio)'
  );
  assert(
    // [t51] pedido de campo: a ponte SÓ funciona dentro do projeto (poller no
    // workspace) — o launcher agora AVISA o caminho em vez de abrir pareamento.
    /data-ponte-launcher-hint/.test(launcherSrc) && /dentro do projeto/.test(launcherSrc) && !/data-ponte-launcher-shortcut/.test(launcherSrc),
    'E4 [t51] launcher (Home): chip AVISO da Ponte (dentro do projeto → ⚙ → Modo Ponte) — sem botão de pareamento fora do projeto'
  );
  assert(
    !/PontePanelModal/.test(launcherSrc) && !/ModelHubModal/.test(launcherSrc),
    'E5 [t51] launcher NÃO abre mais hub/painel nenhum — provedores configuram DENTRO do projeto (o card do hub segue no workspace)'
  );
  assert(
    /EMENDA P16/.test(specPonte) && /provider de\s*>?\s*primeira classe/.test(specPonte),
    'E6 [P16] emenda FORMAL registrada na spec t30 (F0 muda de endereço)'
  );
  assert(
    fs.existsSync(path.join(repoRoot, 'docs', 'spec-modelcenter.md')) && /EX2/.test(specMC) && /INTENÇÃO/.test(specMC),
    'E7 [item 4] spec-modelcenter.md existe ANTES do código e decide EX2 com motivo'
  );

  /* ============ F — copiloto honesto ============ */
  hr('F — COPILOTO (o cérebro desligado é DECLARADO na cara)');

  assert(
    /data-ponte-runtime-strip/.test(accSrc),
    'F1 [MC3] faixa honesta endereçável no AgentCommandCenter'
  );
  assert(
    accSrc.includes("subAgentRouter.getConfig().mainDirector.provider === 'ponte' &&"),
    'F2 [MC3] faixa condicional no provider REAL do Diretor (leitura render-fresh, mesma fonte do runtime)'
  );
  assert(
    /runtime interno desligado/.test(accSrc) && /zero\s+gasto de API local/.test(accSrc.replace(/\n/g, ' ')),
    'F3 [MC3] a faixa declara o porquê: sem ela o usuário digita num chat morto sem saber'
  );

  /* ============ G — disciplina da casa ============ */
  hr('G — DISCIPLINA (EX3, timers, coords do t33)');

  assert(
    !/useTranslation|react-i18next|useIntl|i18nKey/.test(hubSrc) &&
      !/useTranslation|react-i18next|useIntl|i18nKey/.test(launcherSrc),
    'G1 [EX3] zero i18n novo — strings pt fixas inline (padrão do hub)'
  );
  assert(
    // [t47/needle] 1 → 2: o card da Ponte ganhou o apaga-nota de cópia em 4s
    // (molde t40 do painel, d3 da verify-t47). O guard segue: o setTimeout do
    // handleSave (pré-existente) + o da nota t47 — NENHUM outro entra. A
    // vizinhança do handleSave confere em QUALQUER ocorrência (a nota t47
    // agora vem ANTES no arquivo — ordem não é semântica).
    (hubSrc.match(/setTimeout/g) || []).length === 2 &&
      [...hubSrc.matchAll(/setTimeout/g)].some((m) =>
        /handleSave/.test(hubSrc.slice(Math.max(0, m.index - 200), m.index + 200))) &&
      /setCopyNote\(null\), 4000/.test(hubSrc),
    'G2 [zero timers] ModelHubModal: 2 setTimeout (handleSave pré-existente + nota de cópia t47 documentada) — meu card/atalhos zero'
  );
  const ponteHookSrc = read('src/components/harness/hooks/usePonteExternalTurn.ts');
  assert(
    (accSrc.match(/setTimeout/g) || []).length + (ponteHookSrc.match(/setTimeout/g) || []).length === 5,
    'G3 [zero timers] família ACC: 5 setTimeout PRÉ-EXISTENTES+NOMEADOS (poller t30 contado U4 — casa hooks/usePonteExternalTurn desde onda2/F7b — + [t61/F7b re-ancoragem COM CAUSA: relógio do teto do turno e backoff 1s do catch, os 2 do fix do bug 3 do dogfood, contados e nomeados em U4c/U4d da verify-usage-quota) — minha faixa zero'
  );
  assert(
    (launcherSrc.match(/setTimeout/g) || []).length === 1,
    'G4 [zero timers] launcher: 1 setTimeout pré-existente (update status) — meu atalho zero'
  );
  assert(
    !/exportSettings|autoExport|agentMode/.test(hubSrc),
    'G5 [coords t33 disjuntas] o hub NÃO toca exportSettings/autoExport/agentMode (zona do A2)'
  );
  assert(
    /provider\/modelName/.test(specMC),
    'G6 [zona] a spec REGISTRA as coords: só provider/modelName/enabled no master config (zona do A2 intocada)'
  );
  assert(
    /ponteStore\.subscribe/.test(hubSrc),
    'G7 [liveness] liveness por subscribe (molde usageStore) — zero polling próprio'
  );

  /* ============ resultado ============ */
  hr('RESULTADO');
  console.log(`  asserções: ${checks} · falhas: ${failures.length}`);
  if (failures.length > 0) {
    failures.forEach((f) => console.log(`  ✗ ${f}`));
    process.exit(1);
  }
  console.log('  MODEL CENTER: tudo verde — MC1-MC6, P16 e EX2 fixados por asserção.');
  process.exit(0);
}

main().catch((e) => {
  console.error('FATAL:', e);
  process.exit(1);
});
