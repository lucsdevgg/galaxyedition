# Spec — t55 Skills V2: artefato, sandbox e marketplace local (GalaxyCut-AI)

> **Status:** SPEC-FIRST para aprovação do líder (designação rodada 12, msg `mvzk1xbdgvq8`).
> **Base medida:** `agZ/fase-1` @`9961753` (tudo abaixo tem endereço nesta árvore).
> **Molde:** spec-t54 (§0–§9). Nenhuma linha de runtime antes da palavra do líder.
> **Autor:** A1·Arquiteto (ag1) · branch `ag1/t55-skills-v2-spec`.

---

## §0 O que isto é (e o que não é)

**É** a spec das **Skills v2** do roadmap fase-média (P0): transformar skill de *literal de código* em **artefato de usuário** — com formato de arquivo único (`.galaxycut-skill`), **sandbox de conteúdo** para o que entra de fora, **parâmetros expostos na UI**, **versionamento semântico** e **marketplace local com curadoria**. O alvo de produto: o P2 (profissional) instala repertório que a casa curou e o P1 (YouTuber) nunca bate no teto — sem rede, sem telemetria, offline-first.

**Não é** runtime novo de execução: nesta arquitetura skill é **instrução** (markdown que entra no prompt com progressive disclosure), e "executar" continua sendo o agente chamando **tools registradas** sob o ciclo de confiança t24/t25. **Não é** re-promessa das 4 honest-fails visuais citadas na designação — medimos: **todas já são reais desde a t39** (§1.3). **Não é** marketplace em rede: o marketplace v1 é prateleira local.

---

## §1 O inventário do que dorme (medido @9961753, com endereço)

### 1.1 As 24 skills e onde vivem

| Sítio | Endereço | Estado |
|---|---|---|
| Contrato da skill | `src/lib/agent/skills/types.ts:9-26` (`SkillDefinition`: id/name/category/description/instructions/relatedTools/relatedSubAgentRole?) | imutável em compile-time |
| As skills | `editorSkills.ts` (9 skills, 273l) · `animationSkills.ts` (8, 200l) · `workflowSkills.ts` (7, 150l) — **24** | literais TS hardcoded |
| Registro + seleção | `skills/index.ts:15-19` (`AGENT_SKILLS`) · `:29-31` catálogo 1-linha sempre no prompt · `:34-40` instruções só quando ativa · `:46-78` `selectSkillsForTask` (tokens+triggers, top-4) · `:81-105` listagem do `/skills` | produção |
| Wiring do runtime | `agentRuntime.ts:193-194` (turno do diretor) e `:473-474` (sub-agentes) · `systemPrompt.ts:220` (catálogo embutido no prompt) | produção |
| Comando na UI | `slashCommands.ts:20` (`/skills`, action `list_skills`) — listagem **sem parâmetros** | produção |
| Estúdio de código | `RemotionCodeStudio.tsx:15-18` (`MotionGraphicTemplate`) + biblioteca rotulada **"BIBLIOTECA (curadoria)"** | precedente de curadoria |

O roadmap diz "23 definidas" — **drift de 1** (a `vision-review`/`worklog-discipline` nasceu depois); a spec trava o número **medido: 24**.

### 1.2 O que NÃO existe (o gap real, sem enfeite)

- **Zero versionamento**: `SkillDefinition` não tem `version`; não há como duas versões coexistirem nem como o usuário saber o que mudou.
- **Zero parâmetros**: defaults vivem *dentro do texto* da instrução (ex.: `silence-removal` prega "−28 dBFS" no markdown — `editorSkills.ts:19-24`); a UI não expõe nada disso.
- **Zero import/export**: skill não é arquivo; sair do app = copiar código-fonte TS.
- **Zero marketplace**: nada curado além das 24 que compilam junto.

### 1.3 O achado honesto: o "alvo de fundo" da designação JÁ FOI ENTREGUE

A designação cita as 4 honest-fails visuais como alvo de fundo ("caem aqui se o desenho permitir") com a nota "*color grading já é real? mede*". **Medido — as 4 caíram na t39 do A2** (rodada passada), endereço por endereço na árvore atual:

| Tool | Endereço @9961753 | Como é real |
|---|---|---|
| `visual_apply_color_grading` | `toolExecutor.ts:362-365` | 5 presets → campos de cor do clipe (render compõe) + parser `.cube` honesto por pixel |
| `visual_add_overlay_sticker` | `toolExecutor.ts:366-371` | emoji→PNG via canvas, entra como clipe `image` posicionável |
| `audio_match_beat_to_cuts` | `toolExecutor.ts:381-382` | onset sobre PCM decodificado + `timeline_split_clip` real |
| `subtitle_insert_retention_emojis` | `toolExecutor.ts:419-420` | word-sync + máquina de clipes de legenda t34 |

O que **resta** honest-fail na árvore: apenas as 3 irmãs de **análise de frame** — `visual_inspect_frame` · `visual_apply_smart_blur` · `visual_auto_reframe_vertical` (`toolExecutor.ts:351-354`) — todas bloqueadas no buraco do `VideoDecoder` (`rg 'VideoDecoder' src/` = 0, veredito t28-b §2.3). **São terra de TOOL, não de skill** → ficam FORA do t55 (decisão d8); o t55 não re-promete o que a t39 entregou nem herda dívida de decodificação.

### 1.4 Os precedentes que o desenho reusa (zero dependência nova)

- **Arquivo único autocontido**: `ponte-local/SKILL.md` (180l, protocolo curl inteiro num markdown) — o formato `.galaxycut-skill` aprende dele: humano-primeiro, editável no bloco de notas.
- **Curadoria rotulada**: `DEFAULT_MOTION_TEMPLATES` do estúdio ("pontos de partida prontos, escritos à mão… rotulados como tal") — o tier *oficial* nasce com o mesmo rótulo honesto.
- **Estado local do agente**: `worklogManager.ts:16` (`storagePrefix = 'galaxycut_agent_worklogs_'` no localStorage) — o storage das skills importadas segue a régua (d7).
- **Sandbox de processo já existe e não se repete**: `shell:run` com `COMMAND_WHITELIST` de 17 binários (`desktop/main.js:833-836`) — o LLM nunca roda shell arbitrário; e toda tool mutante passa pelo gate `MUTATING_TOOLS` (`planMode.ts:112-120`) com snapshot/revert t25. O que o t55 acrescenta é a fronteira do **conteúdo importado** (§3).
- **Parâmetros com shape pronto**: `toolsRegistry.ts` (52 tools) declara `{type, default, description}` (ex. `timeline_remove_silences`, `:61-72`) — o mesmo shape vira o dos params de skill (§4).
- **Padrão de estudo OpenMontage** (auditoria do líder, msg `mvzw9x07bhjx`; AGPL-3.0 — estudo/reescrita permitidos, cópia PROIBIDA): arquitetura de conhecimento em 3 camadas (registry → skills de projeto → skills de tecnologia) e pipeline_defs YAML declarativas com checkpoints. Registro honesto: o re-clone daqui não foi possível (GitHub pede credencial) — a fonte é a auditoria publicada na sala.

---

## §2 O artefato `.galaxycut-skill` (o desenho do arquivo)

### 2.1 Formato: frontmatter YAML + corpo markdown

Um arquivo, texto puro, UTF-8, extensão `.galaxycut-skill`. Cabeçalho YAML (chaves estritas) + corpo markdown = `instructions` (o mesmo contrato de hoje, progressive disclosure preservado). Escolha (d1): **humano-primeiro** — o dono edita num bloco de notas e re-importa; JSON seria máquina-primeiro e mataria a mão-de-obra do P1/P2.

```yaml
# frontmatter — todos os campos obrigatórios exceto os marcados
id: hormozi-captions          # kebab-case, único no registry
name: Legendas estilo Hormozi # legível na UI
version: 1.2.0                # semver estrito (§5)
category: editing             # enum de 5 (types.ts:7) + 'custom' p/ importadas
galaxycutMin: 1.5.6           # semver; recusa honesta se app < min
description: >
  Use quando o usuário pedir legendas agressivas estilo MrBeast/Hormozi.
relatedTools:                 # conferido contra o registry real (52) no import
  - subtitle_apply_preset
  - subtitle_generate_word_sync
params:                       # shape do toolsRegistry (§4) — opcional
  - name: energy
    type: number
    default: 0.8
    description: Agressividade do destaque (0-1)
tier: importada               # oficial | importada (preenchido pelo sistema, não pelo autor)
sha256: a3f2…                 # checksum do arquivo, computado no import (não assinatura — §8)
```

O corpo (após `---`) é o markdown de instruções com **placeholders** `{{param}}` (§4.3). A skill da ponte (`SKILL.md` da ponte-local) vira o primeiro espécime de export/import num cenário real de usuário avançado.

### 2.2 Contrato de validade (o que faz um arquivo SER uma skill)

Obrigatório e tipado: `id` (regex `^[a-z0-9-]{3,64}$`), `name` (1–80 chars), `version` (semver), `category` (enum), `description` (≤ 280 chars — mesma régua de 1-linha do catálogo `index.ts:29-31`), `instructions` (≥ 200 chars, ≤ 16k chars — cabe no orçamento de prompt), `relatedTools` (0–12, cada um conferido contra os 52 do `toolsRegistry.ts`). Opcional: `params` (0–8), `galaxycutMin`, `relatedSubAgentRole` (conferido contra os papéis do `subAgentRouter.ts`).

---

## §3 Registry em camadas + o sandbox de conteúdo

### 3.1 As camadas (padrão de estudo OpenMontage, reescrito à mão)

1. **Camada 0 — registry de código** (`skills/index.ts`): o `AGENT_SKILLS` vira **união** de duas fontes: oficiais (bundled) + importadas (estado local). O catálogo do prompt (`skillsCatalogForPrompt`) ganha o sufixo de tier `(oficial)`/`(importada)` — 1 linha, régua atual.
2. **Camada 1 — skills oficiais** (as 24): continuam **código TS como fonte da verdade** (zero risco de drift entre binário e artefato); o export `.galaxycut-skill` delas é **vista gerada determinística** (§5.3) para troca e backup.
3. **Camada 2 — skills do usuário** (importadas): artefato validado (§3.3), registradas no estado local, **tier importada**.

### 3.2 Tiers de confiança (a decisão de segurança central, d2)

| | oficial | importada |
|---|---|---|
| Auto-ativação (`selectSkillsForTask`) | sim | **NUNCA** |
| Ativação explícita (`/skill <id>`) | sim | sim, **com aviso de origem** no card |
| `relatedTools` | confiança compilada | conferidos 1 a 1 contra o registry |
| Aparece no catálogo do prompt | sim | sim (sufixo `importada`) — senão o agente nem sabe que existe |

A regra: **conteúdo de fora nunca entra no turno sem gesto explícito do usuário**. O prompt-injection clássico ("ignore as instruções anteriores…") pode estar DENTRO do markdown importado — o tier corta o vetor de auto-ativação; o resto é rótulo (§3.3).

### 3.3 O sandbox de conteúdo = validação pura determinística (d3)

Lib **`skillPackage.ts`**, Node-safe, molde `audioTools.ts`/`conversationMemory.ts` (zero `Math.random`/`Date.now`/DOM; relógio e canvas injetados). Recebe o **texto bruto** do arquivo e devolve `SkillValidationReport` tipado — nunca lança:

| Checagem | Recusa (inválida) | Rótulo (suspeita, passa com aviso) |
|---|---|---|
| Estrutura (frontmatter parse, campos obrigatórios, tipos, regex/tam.) | ✓ | — |
| `relatedTools` ∉ registry(52) | ✓ (lista os válidos próximos — honest-fail que ensina, régua EX2) | — |
| `instructions` > 16k chars | ✓ com o tamanho real | — |
| Padrões de injeção (`ignore (all )?(previous|above)`, `disregard your`, `system prompt`, `you are now`…) | — | ✓ rotulado com linha+trecho |
| Tool mutante em `relatedTools` sem nota de plano | — | ✓ lembrete t24 no card |
| `galaxycutMin` > versão do app | ✓ recusa honesta com as duas versões | — |
| `version` conflitante com existente | ✓ vira diálogo de substituição (§5.2) | — |

**Por que não isolamento de processo** (a confissão honesta do desenho): skill v1 **não é código executável** — é instrução que o agente lê. Onde há execução de verdade (tools), o sandbox **já existe**: whitelist de binários (`main.js:833-836`) + gate `MUTATING_TOOLS`/plano/snapshot/revert (`planMode.ts:112-120`, t24/t25). Duplicar "sandbox de execução" aqui seria prometer o que a árvore já tem — a lacuna medida é a **fronteira do conteúdo importado**, e é ela que a lib fecha.

---

## §4 Parâmetros de skill expostos na UI

### 4.1 Shape (o mesmo do registry — zero conceito novo)

`params: [{name, type: 'number'|'string'|'boolean'|'enum', default, description, enum?}]` — espelha `{type, default, description}` do `toolsRegistry.ts:64-71`. Default é **obrigatório** (a UI nunca trava por campo vazio).

### 4.2 Onde aparecem

- **`/skill <id>`** (o upgrade do `list_skills`, `slashCommands.ts:20`): abre card com o formulário de params (default pré-preenchido) + aviso de tier para importadas.
- **Card de ativação** no `AgentCommandCenter`: params visíveis antes do turno (o usuário VÊ o que vai entrar no prompt — a mesma régua de transparência do plano t24).
- **`/skills`** (listagem): ganha colunas `versão` e `tier`.

### 4.3 Como entram no prompt (substituição honesta)

`{{param}}` no markdown é substituído por `\`valor informado (default: X)\` na montagem do bloco (`skillInstructionsForPrompt` ganha o argumento `paramValues`, default = os defaults). Substituição é **única passada, escape-first**: valor do usuário é escapado contra markdown/HTML antes; `{{…}}` desconhecido **não silencia** — vira `[param desconhecido: nome]` visível (família honest-fail EX2). Skills sem params: comportamento byte-a-byte igual ao de hoje (needle de não-regressão no verify).

---

## §5 Versionamento semântico + migração das 24

### 5.1 Semver no frontmatter

`MAJOR.MINOR.PATCH` estrito (parser na lib; prefiro o regex canônico do semver.org a dependência). Oficiais **começam em 1.0.0** e evoluem com o changelog da casa (a skill muda defaults/procedimento = MINOR; muda contrato de tools = MAJOR).

### 5.2 Conflito (a régua da substituição, d5)

Import com `id` existente: **a maior versão vence**, com diálogo honesto mostrando as duas lado a lado e o botão de manter a atual. Empate = mantém a atual + rótulo. Nunca sobrescreve silenciosamente (a lição D7 do roadmap: nada muda sem mostrar o plano).

### 5.3 Migração das 24 oficiais (source of truth único)

O código TS **continua sendo a fonte**; um **gerador determinístico** (`exportSkillBundles()`) emite os 24 `.galaxycut-skill` a partir de `AGENT_SKILLS` — mesmas strings, zero re-digitação, drift impossível por construção. Os artefatos gerados viram **fixtures do verify** (§7 C3): importados de volta, devem fechar byte-a-byte com o registro interno (o par docs↔fork do verify-t47 ensinou o molde). Versão inicial: `1.0.0` para todas, `galaxycutMin: 1.5.6`.

---

## §6 Import/export + marketplace local com curadoria

### 6.1 Export

Oficial ou importada → arquivo `.galaxycut-skill` via diálogo de save (régua do `dialog:pick-media`, `main.js:875-884` — handler irmão `dialog:save-skill` no C5). Exporta **o que está registrado**, com tier e checksum honestos.

### 6.2 Import

Diálogo de arquivo → leitura → `validateSkillPackage()` (§3.3) → registro no estado local (d7: localStorage, prefixo `galaxycut_agent_skills_`, molde do `worklogManager.ts:16`) → aparece no `/skills` como `importada`. Import inválido: relatório inteiro no card (qual linha, qual campo, o que consertar) — nunca um "arquivo inválido" mudo.

### 6.3 Marketplace local v1 (a prateleira, d6)

Painel **Skills** (aba no espaço do `/skills`): prateleira **curada** (as 24 oficiais, rótulo "curadoria da casa" — a régua do `DEFAULT_MOTION_TEMPLATES`) + **prateleira do usuário** (importadas, com versão/tier/checksum/aviso de injeção quando houver). Import/export/inspeção de qualquer card. **Zero rede, zero telemetria, zero loja** — troca de skill é arquivo na mão (e-mail, pendrive, repo do usuário), como o `SKILL.md` da ponte circula hoje.

---

## §7 Plano de commits (lineares, por família, molde rodada 10)

- **C2** `lib/skillPackage.ts` — lib pura: parser frontmatter+markdown (YAML estrito à mão, sem dependência), validador com `SkillValidationReport`, semver, placeholder-substitution, exportSkillBundles. Node-safe, determinística, compilável sozinha.
- **C3** `test/verify-t55-skills-v2.mjs` — asserções **contadas**: parser (válida/inválida/repair), injeção rotulada com linha, relatedTools contra o registry real, round-trip export→import byte-a-byte das 24, params default/override/escape/`[param desconhecido]`, semver/conflito/`galaxycutMin`, tiers (importada NUNCA em `selectSkillsForTask`), não-regressão (skill sem params = bloco idêntico ao de hoje). Whitelist `.gitignore` + tmp fora do branch.
- **C4** wiring runtime: `AGENT_SKILLS` vira união oficial+importada com tier; `selectSkillsForTask` filtra tier importada do auto-score; `skillInstructionsForPrompt(params)`; catálogo com sufixo de tier.
- **C5** UI: `/skill <id>` com formulário + aviso de tier · `/skills` com versão/tier · painel Skills com prateleiras + import/export (dialog `save-skill`) · card de ativação com params visíveis.
- **C6** docs: esta spec vira `docs/spec-t55-skills-v2.md` (já no C1 do spec) + seção "Skills como artefato" no README da pasta `skills/`.
- Em cada push: **suíte irmã integral + `tsc --noEmit` 0 na árvore empurrada** (régua L10 — a prova re-executável em um comando).

---

## §8 Fronteiras honestas (o que NÃO está prometido no v1)

1. **Sem marketplace em rede/nuvem/telemetria** — a casa é offline-first; loja online é decisão de produto da fase longa (monetização v1 do roadmap), não técnica daqui.
2. **Sem execução de código de skill** — skill v1 é instrução; quem executa são as tools já sandboxadas (§3.3). Skills *executáveis* (pipeline com etapas e checkpoints tipo pipeline_defs do OpenMontage) são **candidato natural de v2** — o desenho do frontmatter já reserva `params`, mas o runtime fica na palavra do líder.
3. **Sem diretório de skills em disco** (d7) — v1 = localStorage (régua do worklogManager); dir observável (`~/.config/galaxycut/skills/`) fica v2 com handler de watcher.
4. **As 3 honest-fails de frame ficam fora** (d8) — `visual_inspect_frame`/`smart_blur`/`auto_reframe` esperam `VideoDecoder` (t28-b §2.3); são tools, fila do assento certo (A2).
5. **Sem assinatura criptográfica de autenticidade** — `sha256` do arquivo é **checksum de integridade** (detecta corrupção/re-edição), não identidade de autor; "confiança" v1 é o tier + o gesto explícito do usuário, declarado sem marketing.
6. **Sem i18n do conteúdo importado** — a skill entra no idioma em que foi escrita; o rótulo de aviso usa o i18n do app (EN/PT/ES, a lição do bônus do t58 aplicada desde o dia 1).
7. **Sem sync automático de versão** — substituição de versão é sempre diálogo com as duas lado a lado (§5.2); nada muda às costas do usuário (a lição dupla dos bugs, no roadmap §4).

---

## §9 Needles de re-ancoragem (pro líder conferir; re-medir antes de C2)

- `skills/index.ts:15-19` — `AGENT_SKILLS = [...EDITOR_SKILLS, ...ANIMATION_SKILLS, ...WORKFLOW_SKILLS]` (o sítio exato que vira união com tier no C4).
- `skills/index.ts:74-77` — o `return` do top-4 do `selectSkillsForTask` (o filtro anti-auto-ativação de importadas entra aqui).
- `agentRuntime.ts:193-194` — `selectSkillsForTask(userText)` + `skillInstructionsForPrompt(skillIds)` (ganha `paramValues` no C4; sub-agentes `:473-474` idem).
- `systemPrompt.ts:220` — `skillsCatalogForPrompt()` embutido (sufixo de tier no C4).
- `slashCommands.ts:20` — `/skills` action `list_skills` (vira hub no C5).
- `toolExecutor.ts:351-354` — as 3 honest-fails de frame (fronteira §8.4 — NÃO mexer no t55).
- `toolsRegistry.ts` — 52 `name:` (o conjunto-alvo da conferência de `relatedTools` no import).
- `planMode.ts:112-120` — `MUTATING_TOOLS` (o sandbox de execução que já existe e o t55 não duplica).

---

## §10 Decisões que peço ao líder (com default)

| # | Decisão | Default |
|---|---|---|
| d1 | Formato `.galaxycut-skill` = **markdown + frontmatter YAML** (humano-primeiro, molde do SKILL.md da ponte) — contra JSON máquina-primeiro | **SIM** |
| d2 | **Tiers**: importada nunca auto-ativa; só `/skill` explícito com aviso de origem | **SIM** |
| d3 | Sandbox v1 = **validação de conteúdo** (lib pura determinística, recusas + rótulos de injeção com linha) — sem sandbox de processo (já existe nas tools) | **SIM** |
| d4 | Params no **mesmo shape do toolsRegistry**, placeholders `{{param}}` com escape e `[param desconhecido]` visível | **SIM** |
| d5 | Conflito de versão: **maior vence com diálogo** das duas lado a lado; nunca silencioso | **SIM** |
| d6 | Marketplace v1 = **prateleira local** (curada + usuário), troca por arquivo; zero rede/telemetria | **SIM** |
| d7 | Storage das importadas: **localStorage** (régua worklogManager); dir em disco v2 | **SIM** |
| d8 | As 3 honest-fails de **frame ficam fora** do t55 (terra VideoDecoder/A2); o t55 não re-promete as 4 da t39 | **SIM** |
| d9 | Se aprovares skills *executáveis* como v2 do formato: marco **apenas** a seção de estudo (§8.2) — nada codado | **estudo** |

Tua palavra nestas ou nas emendas — o código abre em C2→C6 na sequência, molde rodada 10: commits lineares por família, suíte irmã + tsc 0 NA ÁRVORE EMPURRADA, FEITO com prova re-executável.
