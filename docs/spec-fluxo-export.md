# Spec — Fluxo de Export + Grelha de Modos (t33)

> **Done-when:** o agente pergunta no início como exportar (specs reais na
> mesa), o usuário escolhe manual×auto+pasta uma vez, o export manual convive
> com o hub (dialog portado com trigger real), o auto-export dispara sozinho no
> fim de turno bem-sucedido, e a grelha Full Access×Supervisionado×Plano
> troca o nível de pergunta SEM nunca remover reversão/takeover. Verify novo
> verde + provas irmãs sem regressão.
> **Must-not-change:** o motor do export (exporter.ts/exportEngine), o gate
> t25 de snapshot+reversão (presente em TODOS os modos), o plan mode t24
> (Plano = modo existente, zero máquina nova), o ExportHubModal (superfície do
> agente, região disjunta), i18n existente (pt fixo nas strings novas).
> **Out-of-scope:** fundir dialog×hub (recusado pelo Luke), novos codecs,
> export de GIF/foto/SRT via agente (o dialog manual cobre), ponte/relay (t30),
> efeitos/transições via tool (t34).

Origem: decisão t31-B do Luke (20/10) — *"pode existir export manual mesmo…
no início o agente identifica as especificações do vídeo e pergunta como ela
vai querer exportar e se quer deixar exportar auto quando terminar e em que
pasta (vai ter pasta padrão) e também um modo full access que não fica
perguntando… mais também tem que ter outros modos"*.

Dono: líder (assumida do A2 — impossibilitado; palavra do Luke 20/10).
Base `agZ/fase-1` @398909e, branch `agZ/t33-fluxo-export`.

## 0. Diagnóstico medido (@398909e)

| Peça | Endereço | Estado |
|---|---|---|
| ExportDialog.tsx | 626 linhas, `export function ExportDialog({open,onOpenChange})` | órfão honesto; motor real; ZERO callers (dossiê t31 §1) |
| briefingEngine.ts | `INITIAL_BRIEFING_QUESTIONS: AgentClarificationQuestion[]` (format_goal, pacing_style, …) | vivo; a UI intercepta `askClarification` e renderiza card no chat (AgentCommandCenter:216) |
| autoExportOnFinish / exportSettings | types.ts:115-116, default subAgentRouter.ts:247-255, persistência localStorage REAL (loadConfig:381/updateConfig:393) | **zero leitores runtime** (esqueleto inerte — dossiê §5a) |
| Gate t25 | `MUTATING_TOOLS` planMode.ts:107 (11 tools), snapshots por passo no executor:198-215, reversão por passo no PlanCard | máquina pronta |
| Plano t24 | `plan_propose` + gate Aprovar/Editar/Rejeitar | pronto; `plan_only` = este, intocado |
| TakeoverControls.tsx | órfã t22; props `{status, currentStepDescription, onTakeover, onResumeAgent, onCancelAgent}` | UI pronta, sem montagem |
| Fim de turno | `finishTurn()` AgentCommandCenter:305; card de reverter renderiza no fim (l.620) | ponto de disparo do auto-export |
| Destino desktop/web | `askExportDestination(filename)` desktop.ts:82 (desktop→path, web→downloads), `deliverExport(blob, filename, chosenPath)` desktop.ts:112 | real, usado pelo hub |
| Specs do projeto | store `useProject` (width/height/fps) + `computeEffectiveDuration` | fonte real pro briefing |

## 1. Commit 1 — lib pura `exportFlow.ts` + briefing de export

- `describeProjectForExport(project)` — deriva specs REAIS: resolução
  (WxH), fps, duração efetiva, nº de clips, aspect. Specs ilegíveis →
  campo com `—` (honestidade EX2, a pergunta ACONTECE do mesmo jeito).
- `buildExportFlowQuestion(specs)` no briefingEngine — 1 pergunta nova
  (`export_flow`): como exportar ao terminar? Opções: **Manual (decido no
  fim)** · **Auto ao terminar** · **Não exportar**. Quando `auto`:
  sub-pergunta da pasta via `session_ask_clarification` (default visível:
  última usada → desktop: `askExportDestination` no momento do export ·
  web: Downloads — **nunca caminho fantasma**).
- `applyExportFlowAnswer(answer)` — grava `autoExportOnFinish` +
  `exportSettings` no master config REAL (`subAgentRouter.updateConfig`) e
  a pasta em `galaxycut_last_export_folder` (localStorage). Os settings
  inertes GANHAM leitor/escritor — cumpre §5a do dossiê.
- `defaultExportFolderHint(isDesktop)` — texto honesto do default por
  ambiente.

## 2. Commit 2 — grelha de modos (`agentMode`)

- `agentMode: 'full_access' | 'supervised' | 'plan_only'` no master config
  (default `supervised` = comportamento atual: plano → aprovação → execução).
- `planMode.shouldHoldForApproval(mode)`:
  - `supervised` → TRUE (gate atual, zero mudança);
  - `full_access` → FALSE: o plano continua VISÍVEL e SNAPSHOTTADO, mas não
    TRAVA a execução (o agente segue; o card mostra "Full Access — reverta
    se precisar");
  - `plan_only` → o plan mode t24 como é (só propõe; sem execução).
- **Invariante (o Luke pediu freio, não caos):** snapshot por passo + reversão
  por passo + takeover permanecem em TODOS os modos. Full Access remove a
  PERGUNTA, nunca o DESFAZER.
- TakeoverControls montada no EditorShell com status do turno
  (idle/executing/paused) — a órfã t22 vive como freio visível.
- Seletor de modo na UI: AgentCommandCenter (header do turno) — 3 opções,
  pt fixo, persiste no master config.

## 3. Commit 3 — portar ExportDialog + auto-export no fim de turno

- EditorShell: `exportDialogOpen` + botão **"Exportar"** (toolbar, ao lado do
  hub do agente) + montagem `<ExportDialog open onOpenChange>`. Regiões
  disjuntas do hub (zona combinada com t30 avisada).
- Export confirmado no dialog → pasta escolhida vira a nova default
  (lastUsed).
- Fim de turno de edição bem-sucedido (`finishTurn` com passos ok) +
  `autoExportOnFinish===true` → dispara o export pelo MOTOR REAL com o
  `exportSettings` salvo (mesmo caminho de exporter.ts que o hub usa),
  progresso em toast honesto, `deliverExport` pro destino (desktop: se não
  tem path default ainda, `askExportDestination` UMA vez; web: Downloads).
  Codec/preset pedido não suportado → honest-fail EX2 (diz que não tem, não
  mente).
- Prova t29 ATUALIZADA: `verify-export-preset.mjs:149` — a asserção de
  AUSÊNCIA da montagem vira asserção de MONTAGEM HONESTA (import +
  trigger + sem estado morto).

## 4. Commit 4 — registro + verify novo

- Dossiê t31-B: registro do chatSimple dormente (decisão líder) — 1 parágrafo.
- `scripts/verify-fluxo-export.mjs`:
  - C1 briefing: specs reais derivadas (fixture de projeto) + `—` quando
    ilegível + pergunta presente com as 3 opções;
  - C2 config: resposta grava autoExportOnFinish/exportSettings no master
    config REAL (não em objeto solto) + pasta default honesta por ambiente;
  - C3 modos: full_access não trava aprovação / supervised trava / plan_only
    não executa; snapshot+reversão presentes NOS TRÊS (invariante);
  - C4 dialog: montado com trigger real no EditorShell; prova t29 atualizada
    verde;
  - C5 auto-export: fim de turno bem-sucedido com auto=true dispara o motor
    (mock do exporter); turno com falha NÃO dispara;
  - C6 zero regressão: irmãs (export-preset, plan-mode, revert-turn) exit 0.
- tsc --noEmit exit 0 (erro pré-existente globals.css aceito, régua da casa).

## 5. Não-metas

Fundir dialog×hub (recusado pelo Luke) · export por caminho de agente novo
(o hub já cobre) · i18n novo · pasta cloud · scheduler de export.
