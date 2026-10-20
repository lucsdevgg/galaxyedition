# Dossiê — ExportDialog.tsx × chatSimple (decisão t31-B, aguarda o Luke)

> **O que é isto:** mapa completo dos dois "órgãos mortos" nomeados para o t31.
> Histórico, callers e custo de portar vs deletar — **sem recomendação**: a
> decisão é do Luke (t31-B), produzida pelo A2 na t31-A a pedido do líder
> (designação 19/10, base `agZ/fase-1` @651a265).
> **Como decidir:** cada cenário abaixo traz o que muda, o que custa e o que
> morre de vez. Qualquer caminho é executável pelo time sem depender de dev
> externo; nenhum caminho bloqueia o AppImage v1.5.0 — a decisão, se vier
> antes do empacotamento, entra no binário; se vier depois, vira a primeira
> coisa da próxima rodada (palavra do líder, decisões de 20/10).

---

## 1. ExportDialog.tsx — a UI manual de export (626 linhas, máquina honesta)

### 1.1 O que é
Diálogo manual de exportação com **5 categorias**: vídeo (mp4/webm/mkv…),
GIF, WAV/MP3, foto (PNG/JPG) e legenda SRT. Resoluções (1080p/720p/4K/480p +
lista estendida), FPS (24–60), 3 qualidades, corte inteligente de áudio
(trim-to-video), progresso com frame/frames/ETA/velocidade reais e
cancelamento via `cancelRef`. Cabeçalho declara a linha **v7.6** do produto.

### 1.2 Histórico
- Nasceu na linha v7.6 do GalaxyCut, **antes** do repo ser importado para o
  fluxo da sala (história esmagada no import `bfcf88f`, 12/10 — o `git log
  --follow` não vê além dele).
- **20/10, t29:** a montagem foi demolida e o arquivo virou "órfão
  documentado". Motivo medido pela t29: **nunca-abriu** — nenhuma linha do
  repo jamais setou o estado de abertura (`setExportOpen` não existia). O
  comentário no `EditorShell.tsx:22` registra: *"o real estava enterrado e o
  fake no palco"* — o palco era o antigo ExportHubModal teatral, substituído
  pelo real na t29.
- A demolição tem **prova viva**: `scripts/verify-export-preset.mjs:149`
  assere que o `EditorShell` não contém `setExportOpen` nem `<ExportDialog`.

### 1.3 Estado atual (medido na 651a265)
- **Callers: ZERO.** Buscado em `src/ desktop/ api/ android/ scripts/` — só
  restam os comentários de óbito (t29) no `EditorShell.tsx:22/272` e a
  asserção da prova.
- **Máquina interna LIMPA:** zero `setTimeout`, zero "Simulate", zero
  progresso encenado. Usa o motor real: `exportVideo/exportGif/exportWav/
  exportPng/exportJpg/buildSrt` (`exporter.ts`) + `deliverExport/
  askExportDestination/isDesktopBuild` (`desktop.ts`).
- **Dependências todas vivas:** store (`useProject/usePlayback`), i18n
  (`useT` — módulo vivo, usado por Timeline/Onboarding), `exporter.ts`,
  `desktop.ts`, UI kit (dialog/button/progress).

### 1.4 O que ele cobre que o ExportHubModal NÃO cobre
O ExportHubModal (superfície atual, real desde a t29) exporta **vídeo +
WAV** via mapeamento honesto (`mapExportPreset`). O ExportDialog acrescenta:
**GIF, PNG/JPG, SRT, seletor fino de resolução/FPS/qualidade e export de
foto do playhead**. Nenhuma das duas superfícies mente; elas são
concorrentes em sobreposição parcial.

---

## 2. chatSimple — wrapper de 21 linhas (llmClient.ts:204-223)

- **O que é:** `chatSimple(cfg, systemPrompt, userPrompt, opts)` = chamada
  sem ferramentas: monta system+user, chama o **vivo** `chatWithTools` com
  lista vazia de tools, lança em erro, devolve `res.text`. Docstring
  original: *"Chat simples sem ferramentas (sub-agentes, resumos)"*.
- **Histórico:** nasceu no import v1.4.0 (`476157e`, 10/10 — "real agent
  runtime with tool calling"), junto com o resto do llmClient.
- **Estado atual:** **callers ZERO** desde então (buscado em todas as áreas).
  Os sub-agentes reais (`runSubAgentOnce`) chamam `chatWithTools` direto; o
  fluxo de resumos que a docstring imaginou nunca foi ligado.
- **Natureza:** não mente nada — é um wrapper inerte sobre código vivo e
  testado. Sem theater, sem `setTimeout`, sem dado falso.

---

## 3. Cenários (custos medidos, sem recomendação)

### 3.1 ExportDialog — Cenário PORTAR (manual export volta ao usuário)
**O que envolve:** (1) re-adicionar import + montagem no `EditorShell` (ou
onde a UX mandar) **+ 1 trigger** (botão/item de menu — decisão de produto);
(2) **atualizar a prova t29** `verify-export-preset.mjs:149-150`, que hoje
assere a AUSÊNCIA da montagem — a asserção viva passa a checar a montagem
honesta (trigger real, sem estado morto), exatamente como a casa gosta:
prova acompanha a realidade; (3) rodar `tsc` + provas irmãs.
**Custo:** pequeno — todas as APIs que o diálogo consome estão vivas; o
arquivo compila como está contra o motor atual. Nenhum conflito com o
ExportHubModal (regiões disjuntas de UI).
**Recupera:** export manual de **GIF, PNG/JPG, SRT** + seletor fino
(resolução/FPS/qualidade) para o usuário final.
**Abre (decisão de UX):** duas superfícies de export coexistindo — manual
(diálogo) vs agente (hub). Portar não decide SE devem fundir; só devolve o
acesso.

### 3.2 ExportDialog — Cenário DELETAR
**O que some:** -626 linhas; o usuário perde o caminho manual para
**GIF, foto e SRT** (o hub cobre vídeo+WAV).
**Cascata medida — o ponto crítico:** o ExportDialog é o **ÚNICO consumidor
web** de 7 funções do `exporter.ts`: `exportGif` (l.254), `exportPng`
(l.348), `exportJpg` (l.363), `buildSrt` (l.389), `listVideoFormats`,
`sanitizeName`, `suggestBitrate`. Deletar o diálogo sem decidir sobre elas
gera **7 órfãos novos** — exatamente o que a casa acabou de varrer (t22/t31).
O caminho DELETAR coerente pede uma das duas sub-decisões:
  - **deletar junto** (-as 7 funções): limpeza total; a CAPACIDADE de
    exportar GIF/foto/SRT morre no app web (o motorRemotion segue vivo, e o
    app Android tem export próprio em `NativeExport.kt` — mundo separado,
    não afetado); recriar no futuro = reescrever UI + religar funções.
  - **manter as funções dormentes:** são código honesto e testado (sem
    mentira nenhuma); dormentes custam ~0 manutenção e tornam um futuro
    "export GIF/foto/SRT" barato — mas são órfãs declaradas, e a casa
    demonstra ódio a órfã não-documentada: exigiria registro como
    capacidade dormente, com aval do líder.

### 3.3 chatSimple — os dois caminhos custam quase nada
- **DELETAR:** -21 linhas, **zero cascata** (nada depende dele). Recriar no
  futuro, se um fluxo de resumo/sub-agente simplificado quiser, custa
  minutos — é um wrapper sobre `chatWithTools`.
- **MANTER:** 21 linhas inertes e honestas; é o único "órgão" deste dossiê
  cuja manutenção é literalmente zero. Manter exige registrar como
  "wrapper dormente aguardando consumidor" (mesma regra de registro acima).
- Note: a diretriz t20 (EX3) já dizia que **o óbito dele é decisão do
  líder** junto deste dossiê — o Luke decide o destino final, o líder
  carrega o registro.

---

## 4. Painel de decisão

| Item | ExportDialog.tsx | chatSimple |
|---|---|---|
| Tamanho | 626 linhas | 21 linhas |
| Callers hoje | 0 (montagem demolida na t29) | 0 (nunca foi ligado) |
| Mente? | **Não** — motor real, cancelável, progresso verdadeiro | **Não** — wrapper sobre código vivo |
| Portar | barato (APIs vivas; faltam trigger + montagem + update da prova t29) | trivial (é só não deletar / recriar em minutos) |
| Deletar | -626 linhas, **mas** 7 funções do exporter.ts viram órfãs; GIF/foto/SRT manual morrem | -21 linhas, zero cascata |
| Órfãos colaterais | 7 (`exportGif/exportPng/exportJpg/buildSrt/listVideoFormats/sanitizeName/suggestBitrate`) | 0 |
| Quem cobre a lacuna se sumir | ExportHubModal cobre vídeo+WAV; GIF/foto/SRT ficam SEM superfície no app web | n/a — nada perde função |
| Efeito no binário v1.5.0 | PORTAR = manual export completo volta ao Luke; DELETAR = binário menor, export só pelo hub do agente | imperceptível no binário |

**Decisão: LUKE (t31-B).** Portar, deletar(+sub-decisão das 7), ou
manter-dormente-com-registro — os três são honestos e executáveis; nenhum
bloqueia AppImage, ponte ou J12.

---

## 5. Contexto adjacente (fora desta decisão — com o líder)

Dois achados registrados na TAREFA t31-A (mvg0xjcq-a2x), sem código até
palavra do líder: (a) `autoExportOnFinish`/`autoUpdateEnabled` e os demais
campos de `exportSettings` no master config também têm zero leitores em
runtime — esqueleto inerte de um auto-export futuro; (b) as outras duas
órfãs registradas da t22 (`briefingEngine.ts`, `TakeoverControls.tsx`)
seguem no repo sem callers. Este dossiê não os inclui — o escopo nomeado
era ExportDialog × chatSimple.

---

## 6. Registro pós-decisão (t33, 20/10) — destinos executados

- **ExportDialog.tsx: PORTADO** (cenário 3.1) — decisão do Luke: *"pode
  existir export manual mesmo"*. Montagem com trigger real (botão "Manual" no
  TopBar), prova t29 atualizada para asserir a montagem honesta. As 7 funções
  do `exporter.ts` voltam a ter consumidor web.
- **chatSimple: DORMENTE COM REGISTRO** (cenário manter, §3.3) — decisão do
  líder por delegação (EX3 da t20). 21 linhas honestas sobre `chatWithTools`
  vivo e testado; custo de manutenção literalmente zero. Registrado aqui como
  *wrapper dormente aguardando consumidor* — se um fluxo de resumo/sub-agente
  simplificado precisar dele, religar custa minutos; sem consumidor até lá.
