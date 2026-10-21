# Dossiê — Editor Clássico (`src/components/editor/`)

> t45/C1 · régua t31-B: histórico + callers medidos + custos lado a lado.
> **SEM DECISÃO** — a palavra sobre estas linhas é do Luke (d3/d5, confirmadas pelo líder).
> Base medida: `agZ/fase-1 @0143a19`. Todo número abaixo tem endereço conferível.

## 1. O que é e de onde veio

- 30 arquivos `.tsx`, **12.936 linhas** (`wc -l src/components/editor/*.tsx`), nascidos no
  port v1.4.x do GalaxyCut original: EditorShell + TopBar/MediaPanel/PreviewStage/
  Inspector/Timeline + 9 diálogos (Settings/Subtitle/Export/Record/AudioFilters/Stock/
  ConvertMedia/BatchAudio/Silence) + GalaxyCutApp (raiz do shell antigo).
- Maiores órgãos: Timeline.tsx 1.716 · MediaPanel 1.081 · StockSearch 840 ·
  PreviewStage 737 · Inspector 696 · SubtitleDialog 676 · ExportDialog 626.
- Linha do tempo da casa: **t22** demoliu o drawer-morto (471 linhas) e registrou as
  órfãs; **t29** desmontou o fluxo de export mentiroso (ExportDialog vira porta, o real
  é ExportHubModal); **t31-B** (Luke) decidiu o destino do diálogo em separado; **t32**
  conectou harness→motor de export. A emenda honesta §1.1 do v1.5.1 (A2) descreve a
  superfície REAL embutida hoje. Nenhum commit da casa tocou no shell desde a t22.

## 2. Grafo: o que é VIVO, o que é MORTO (régua ACHADO 2 do A2)

- O **grafo do www tem 83 arquivos; o shell editor está FORA** (medição A2, v1.5.0,
  re-confirmada pelo líder no v1.5.2): nada de `editor/*` é alcançado a partir de
  `app/` — o Next tree-shakeia tudo no build. Consequência material: **deletar o
  editor clássico NÃO muda 1 byte do AppImage**. O custo/benefício aqui é de HIGIENE
  de repo, não de binário.
- **VIVO dentro do diretório (endereço por endereço):**
  - `UpdateDialog.tsx` (192 linhas) — importado por `app/page.tsx:8` (componente) e
    via `useUpdatePrompt` por `src/components/harness/HarnessTopNav.tsx:6` e
    `src/components/setup/ProjectLauncherHub.tsx:6`. É o diálogo de atualização com
    changelog — órgão de produção.
  - `StartupUpdateOverlay` JÁ mora em `common/` desde o v1.4.3 (consumidor:
    `app/page.tsx:7`) — nada a fazer aqui.
  - Mortos que só falam com morto: GalaxyCutApp/HomeScreen/EditorShell/TopBar/
    MediaPanel/PreviewStage/Inspector/Timeline e os 9 diálogos + órfãs registradas
    na t22 (TakeoverControls e briefingEngine foram REANCORADOS ao vivo depois —
    não constam como mortos hoje).

## 3. Blast radius medido na camada de libs (o ponto que assusta — e não assusta)

O editor clássico consome `@/lib/editor/*`, mas **a camada de libs é ENTRELAÇADA com
a UI viva** — medido em 0143a19 (consumidores FORA de `components/editor`):

- Consumidas pela UI viva direto: `desktop` (5 sítios) · `version` (3) · `exporter` (3)
  · `updater` (2) · `store` (2) · `harnessExportBridge` (2) · `exportPresetMap` (2)
  · `types` · `subtitles` (t38) · `render` · `codeLayer` (t43).
- Consumidas pelas tools do agente: `stockClient` (toolExecutor, t36) · `settings`
  (toolExecutor + harnessExportBridge + render) — ou seja, **settings/stockClient
  NÃO são reféns do editor morto**.
- Consumidas por cadeia interna de lib (que o vivo usa): `wav`→subtitles/media/silence
  · `silence`→store · `audio`→exporter/playback · `i18n`→updater/playback/render
  (updater é VIVO — i18n fica) · `theme(lib)`→render/settings · `playback`→exporter/store.
- **Órfãs-em-potencial** se `editor/*` morresse E ninguém mais as puxasse (consumo só
  no nível componente): `dnd` · `favorites` · `diskProjects` · `projects` · `libPlayer`
  · `mediaDB` · `exportEngine` · `transcoder` · `shortsAudio` · `media`(rehydrate).
  Nenhuma delas é órfã HOJE porque o editor morto as mantém compilando — este é o
  único efeito colateral real de um DELETE total: decidir o destino destas ~10 libs
  (a maioria é pequena e morre junto sem dor; `exportEngine`/`transcoder` são
  v1.4.3-era e já foram superadas pelo `render.ts`/`exporter.ts` da casa nova).

**Conclusão técnica (não é decisão):** o corte de `editor/*` é um corte LIMPO na
camada de COMPONENTE; a camada de LIB sobrevive inteira por construção (o vivo senta
nela). O bundle não muda. O que muda: repo ~13k linhas menor, `rg`/review/eslint-scope
mais silenciosos, e o risco documentado abaixo.

## 4. Custos lado a lado

| | DELETAR (~12.744 linhas; UpdateDialog sai antes p/ common/) | MANTER | REVIVER |
|---|---|---|---|
| Binário/AppImage | 0 bytes de diferença (fora do grafo) | 0 | 0 (herda libs) |
| Repo | −13k linhas de ruído; rg/find/eslint ficam silenciosos | ruído permanente: TODO novo dev/agente precisa reaprender que "editor/ é cemitério" | n/a |
| Risco técnico | PERDER REFERÊNCIA: Timeline.tsx 1.716 linhas foi a inspiração declarada da timeline controlável t46 (padrões de trim/ snap/faixa); StockSearch/Inspector documentam UX já validada em campo | baixíssimo: nada importa, nada quebra; custo é só manutenção cognitiva | alto: rewiring do shell no grafo + convivência com o harness AI-first = DUPLICAÇÃO de produto (a tese da casa é AI-first; o editor clássico é a UI da era manual) |
| Risco jurídico/licença | nenhum medido (MIT, sem asset de terceiros no dir) | idem | idem |
| Tempo | 1 sessão (move UpdateDialog → common/, delete, ajusta imports mortos, provas irmãs re-executadas) | 0 | semanas; contradiz roadmap A3 (a UI manual é o passado; o presente é o harness) |
| Reversibilidade | git revert (mas perde fixes interim se demorar) | — | — |

## 5. Proposta contida nesta frente (d4 — organização de VIVOS, não óbito)

Mover **apenas** `UpdateDialog.tsx` (192 linhas) de `editor/` para `common/`, ajustando
3 imports vivos (page.tsx, HarnessTopNav, ProjectLauncherHub) + o import morto de
GalaxyCutApp (que seguem apontando ou morrem junto, conforme a decisão acima).
Motivo: o ÚLTIMO vivo do cemitério muda de casa; o diretório fica 100% morto e a
decisão do Luke fica binária (delete inteiro ou manter inteiro), sem órgão vivo
pendurado no meio. Reversível, commit separado, zero mudança de comportamento.

## 6. O que este dossiê NÃO faz

Não decide (d3/d5). Não move 1 linha. Não altera o grafo. Aguarda a palavra do Luke —
inclusive para calibrar: o pedido de campo dele nunca citou o editor clássico; a dor
dele sempre foi o CAMINHO NOVO (t43/t46 dogfood). Registro de produto (A3): qualquer
boa ideia de UX que viva aí já foi, ou está sendo, portada para o harness (timeline
controlável t46 portou os padrões; Stock→t36; Subtitle→t43 word-sync; Export→t29).
