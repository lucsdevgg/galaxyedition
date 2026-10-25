# Skills — artefato, sandbox e marketplace local (t55)

Uma skill é um **pacote de instruções** que entra no contexto do agente com
progressive disclosure: a *description* (1 linha) vai sempre no system prompt;
as *instructions* completas só entram quando a skill é ativada.

## As duas camadas do registro

| Camada | Quem | Tier | Fonte da verdade |
|---|---|---|---|
| **Oficiais** | 24 skills que compilam junto com o app | `oficial` | o código TS (`editorSkills`/`animationSkills`/`workflowSkills`) |
| **Importadas** | arquivos `.galaxycut-skill` validados no import | `importada` | o artefato (localStorage, prefixo `galaxycut_agent_skills_`) |

**A regra de confiança (d2):** importada **nunca auto-ativa** — o
`selectSkillsForTask` pontua só oficiais. Uma importada entra no turno
exclusivamente pelo gesto explícito do usuário (`/skill <id>` →
`AgentRuntime.forceSkillForNextTurn`), consumida no próximo turno.

## O arquivo `.galaxycut-skill`

Frontmatter YAML (subset estrito, parser à mão em `skillPackage.ts` — zero
dependência) + corpo markdown = as instruções. Humano-primeiro: editável no
bloco de notas, troca por arquivo na mão (e-mail, pendrive, repo).

```yaml
---
id: minha-skill            # kebab-case 3-64
name: Minha Skill          # ≤ 80 chars
version: 1.2.0             # semver estrito
category: custom           # editing|animation|workflow|audio|visual|custom
galaxycutMin: 1.5.6        # recusa honesta se o app for mais velho
description: >             # ≤ 280 chars (a linha do catálogo)
  Use quando pedir cortes agressivos.
relatedTools:              # conferidos 1-a-1 contra o registry (52) no import
  - timeline_split_clip
params:                    # shape do toolsRegistry — default OBRIGATÓRIO
  - name: energy
    type: number
    default: 0.8
    description: Agressividade (0-1)
---

Corpo markdown com {{placeholders}} — o valor entra escapado; placeholder
desconhecido vira [param desconhecido: nome] VISÍVEL (nunca silencioso).
```

## Sandbox (d3 — o que a validação faz)

`validateSkillPackage()` (lib pura, Node-safe, determinística) devolve um
`SkillValidationReport`:

- **Recusas duras** (o arquivo não é skill): estrutura, id/name/version/
  category/description/corpo (200–16k), `relatedTools` contra o registry
  real, params sem default, `galaxycutMin` > versão do app. Toda recusa traz
  **linha + campo + conserto** (régua EX2 — nunca um "inválido" mudo).
- **Rótulos de suspeita** (passa com aviso): os 4 padrões de injeção
  (`ignore previous/above` · `disregard your` · `system prompt` ·
  `you are now`) rotulados com linha + trecho. Rotula, não mata — a fronteira
  real é o tier + o gesto explícito.

**Skill não é código executável** (v1): quem executa são as tools, já
sandboxadas (whitelist de binários no `shell:run` + gate
`MUTATING_TOOLS`/plano/snapshot/revert do ciclo t24/t25). O que a lib fecha é
a fronteira do **conteúdo importado**. Skills *executáveis* (pipeline com
checkpoints) são estudo v2 — decisão d9.

## Versionamento e conflito (d5)

Semver estrito; conflito de id = **a maior versão vence com diálogo** das duas
lado a lado (nunca silencioso); empate mantém a atual + rótulo. O export das
oficiais é **vista determinística** gerada por `exportSkillBundles()` — o
código TS continua a fonte da verdade; o round-trip export→import→re-export
byte a byte das 24 é a prova rainha do `verify-t55-skills-v2.mjs`.

## Marketplace local (d6)

Painel **Skills** (barra de sessão ou `/skill`): prateleira *curadoria da
casa* + prateleira *importadas por você*; import por arquivo ou colagem;
export por diálogo nativo (`dialog:save-skill`). **Zero rede, zero
telemetria** — troca de skill é arquivo na mão.

## Fronteiras honestas

Sem loja em rede; sem execução de código de skill; storage v1 = localStorage
(dir em disco fica v2); `sha256` é **checksum de integridade**, não assinatura
de autenticidade; as 3 honest-fails de frame (`visual_inspect_frame`/
`smart_blur`/`auto_reframe`) esperam `VideoDecoder` — são terra de tool, não
de skill.
