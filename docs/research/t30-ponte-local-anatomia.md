# Research t30 — Anatomia do ponte-local (leitura da fonte)

**A3·Produto · Fase 1 · t30**
Fonte: [github.com/MicaelSanPedro/ponte-local](https://github.com/MicaelSanPedro/ponte-local) —
clone público, commit `b57f98df` (v2.4.0, 16/10/2026), MIT © 2026 MicaelSanPedro.
Método: leitura INTEGRAL direto da fonte, antes de specar (nota de casa do líder):
`README.md` · `SKILL.md` (26,6 KB) · `agente/agent.js` (1.410 linhas, todas as funções mapeadas) ·
`agente/LEIA-ME.md` · `relay/ponte-store.ts` + 6 rotas (`cmd`/`poll`/`result`/`results`/`status`/`download`) ·
`relay/painel/page.tsx` · `operador/ponte.py` + testes E2E · `LICENSE`.
A spec que esta pesquisa sustenta: `docs/spec-modo-ponte.md`.

---

## 1. O que o original É (medido, não lembrado)

Três componentes, uma ideia: **conectar uma IA a um PC sem abrir nenhuma porta**.

| Componente | Medida | Função |
|---|---|---|
| `agente/agent.js` | 1 arquivo, 1.410 linhas, Node ≥18, **0 dependências** | roda no PC do usuário; loop de **poll de SAÍDA** (1,5 s); executa 21 ações; `POST /result` |
| `relay/` | 8 arquivos Next.js (routes + store + painel) | fila com **claim/lease 120 s** (entrega exclusiva), **seq persistida em disco**, histórico capado (400), painel de status |
| `operador/ponte.py` | 164 linhas Python (opcional) | CLI da IA: injeta cmd, espera result (150 s), `enviar`/`pegar` binários em base64 |

**Mecânica do agente** (linhas conferidas): `main()` = loop infinito `poll → processCommand →
sleep(pollMs)`; erro de conexão → reconexão em 5 s; primeiro poll **sem cursor** → relay devolve
`fresh:true` + `nextCursor` = maxId atual → **pula backlog antigo** ("evita executar lixo de
sessão anterior"); `SIGINT` sai limpo. `processCommand` = `ACTIONS[action]` (objeto fixo) →
ação desconhecida → `"Ação desconhecida … (fora da lista fixa permitida)"` — **o erro é o
contrato**. Resultado > 10,5 MB → substituído por erro honesto ("refine o comando").

**Mecânica do relay** (`ponte-store.ts`): estado em `globalThis` (singleton à prova de HMR);
`pollCommands(cursor)` entrega só pendentes não-claimados (lease 120 s) e **marca claim**;
`addCommand` recusa fila ≥ 100 ("agente não está respondendo?"); seq em `.ponte-seq` no disco —
**ids nunca voltam atrás nem com dev server reiniciado**; tokens via env: `PONTE_AGENT_TOKEN`
(agente) · `PONTE_ADMIN_TOKEN` (operador) · `PONTE_TEST_TOKEN` (canal test isolado);
`isConnected()` = lastSeen há < 15 s.

**Segurança em camadas** (conferida no código): escopo travado na home (`.ssh`, `.gnupg`,
`.config`, `.password-store`, `.aws`, `.kube` e a própria `ponte-agent` inacessíveis —
`assertAllowed()`); lixeira + `undo_last`/`restore` com log JSONL (`audit()`); trava
anticatástrofe LOCAL (`dangerCheck()`: fork bomb, `mkfs`, `dd of=/dev/*`, `shred`, `rm -r` de
sistema — e equivalentes Windows: `format`, `diskpart`, `vssadmin delete shadows`…);
`run_command` em 3 modos com **escalada FÍSICA** (o flag é digitado no terminal do usuário —
a IA não liga sozinha, nunca); tokens nunca em log (regra de ouro nº 4).

**O SKILL.md** (a parte mais instrutiva pro produto): não é doc — é **a interface com o cérebro
externo**. Frontmatter de skill, regras de ouro ("pergunte Windows/Linux antes de tudo",
"destrutivo = confirmado", "nunca tente contornar a trava"), a receita curl E2E testada
(`status` → `cmd` → `results?since`), troubleshooting por sintoma, e o ritual de entrega:
**quem embute URL+token no bloco é a IA; o usuário só copia, cola e roda** — "não digita token,
não abre página, não preenche placeholder". A v2.4.0 (commit lido) adicionou exatamente o Modo
B: "a ponte já existe? opere sem hospedar" — qualquer IA com curl opera com URL + ADMIN_TOKEN.

---

## 2. Vereditos (protocolo de research da casa: ADOTAR / ADAPTAR / ESTUDAR / DESCARTAR)

### ADOTAR (transplanta quase linha a linha — é Node puro no Electron main)

| O quê | Por quê |
|---|---|
| **Poll de SAÍDA só** (loop 1,5 s + backoff 5 s) | resolve NAT/firewall doméstico sem VPN/SSH/porta — o problema difícil, resolvido |
| **Fila claim/lease 120 s + entrega exclusiva** | sem comando fantasma, sem dupla execução; órfão expira sozinho |
| **Cursor + `fresh=true` no religar** | app religado nunca executa lixo de sessão passada — honestidade de estado |
| **Seq persistida em disco** | ids monotônicos sobrevivem a restart do relay |
| **Recusa "fora da lista fixa permitida"** | o padrão de honestidade que a casa já usa (t12/t13/D9) — na fonte, no erro |
| **Tokens separados + canal isolado (test)** | molde direto do nosso modelo por-pareamento (canal = token) |
| **Escalada FÍSICA de modo** | a semântica central de confiança: a IA não liga o que só o usuário digita |
| **Limites de protocolo** (corpo 12 MB · resposta 150 k chars · cmd 4 k chars · fila 100 · resultados 400) | defaults maduros, herdados sem discussão |
| **JSONL de auditoria** (`audit()`) | formato simples, prova de rastreabilidade — casa já exige prova por relato |

### ADAPTAR (a ideia fica, o corpo muda)

| Original | Nosso | Nota |
|---|---|---|
| 21 ações de ARQUIVO (list/read/write/move/delete/organize…) | **45→46 tools de edição + 3 `ponte_*`** (registry menos `system_run_command`; 45 na escrita, 46 pós-t24 — fotografia, deriva) | a "lista fixa" continua fixa — só que a superfície é o EDITOR, não o PC. A lista é GERADA do registry (sem drift) |
| Agente standalone no terminal | **módulo no Electron main** (IPC `ponte:command`/`ponte:result` — família `net:fetch`/t28-a) | mesmo runtime Node; usuário não vê terminal nenhum |
| Operador = IA + `ponte.py` na VM | **qualquer IA-web com curl** (Modo B da v2.4.0 — já é o caso de uso dele!) | a skill hospedada no NOSSO relay substitui o ponte.py |
| Relay single-agent | **relay da casa multi-canal** (token→channel, generalização do canal test) | maior delta de implementação; fila/seq/resultados por canal |
| Lixeira + undo (arquivos) | **snapshots + reversão por passo (t25, granularidade J7)** | estado de EDITOR, não de disco; reversão parcial no lugar de lixeira |
| `run_command` 3 modos | **3 modos do Modo Ponte** (Observar/Editar/Editar+Renderizar) | mesma física, outra moeda: permissão de superfície, não de shell |
| SKILL.md no repo | **skill servida pelo relay** (`/skill/galaxycut.md`) | o "download serve agent.js" vira "skill serve o contrato da IA" |

### ESTUDAR (não entra agora; fica registrado como referência)

- **`ponte.py`** (CLI do operador com espera longa 150 s, drain, envio/pegar de binário): útil
  se um dia precisarmos de CLI de testes E2E da ponte — os `teste-ponte*.sh` dele são molde
  dos nossos testes de aceitação P3–P5.
- **Painel web do relay** (`painel/page.tsx`, "opcional e cosmético" — dele mesmo): a luz
  verde pertence ao NOSSO app (P3); painel do relay da casa só pra diagnóstico interno.
- **Leitura por pedaços com magic bytes** (`file_info`/offset/`proximoOffset`): engenharia
  elegante; irrelevante pra nós porque mídia NUNCA transita — mas o PADRÃO "declare o formato
  antes de cuspir conteúdo" é família do nosso honest-fail.

### DESCARTAR (fronteira permanente — vira a linha mais importante da spec)

- **TODAS as 21 ações de arquivo.** Não é "não agora" — é **não**. O GalaxyCut-AI não opera o PC
  do usuário, opera o PROJETO do usuário. O apetite existe (o repo inteiro prova que existe);
  a resposta da casa é a fronteira do §3 da spec.
- **`run_command` em qualquer forma** (inclusive os modos supervisionado/autônomo): no nosso
  protocolo a ação nem existe — `system_run_command` do registry fica exclusiva do cérebro
  interno (não passa pela ponte).
- **Padrão sudo sem expor senha**: sem sentido sem shell; descartado junto com o `run_command`.

---

## 3. Mapeamento ação a ação (21 do original → destino no nosso protocolo)

| Ação original | Destino no Modo Ponte |
|---|---|
| `ping` | **ADAPTADA** → `ponte_ping` (modo atual, versão, contagem de tools) |
| `list` / `tree` / `search` / `free_space` / `disk_usage` / `duplicates` | **DESCARTADAS** (sistema de arquivos) |
| `file_info` / `read_text` / `read_binary` | **DESCARTADAS** (conteúdo de arquivo nunca transita) |
| `write_text` / `write_binary` / `mkdir` / `move` / `rename` / `delete` / `restore` / `undo_last` | **DESCARTADAS** — o equivalente de EDITOR é o par `memory_save_timeline_snapshot`/`memory_rollback_to_snapshot` + reversão t25 |
| `organize_plan` / `apply_plan` | **SUBSTITUÍDAS** pelo plan mode t24 (plano proposto, aprovado, executado passo a passo) — o original já fazia "propõe, não executa"; o t24 é a versão produto disso |
| `run_command` | **DESCARTADA** (fronteira) |
| — | **NOSSAS**: as tools de edição (timeline_/visual_/audio_/subtitle_/code_/style_/marketing_/memory_/media_/session_*/subagent_/plan_) + `ponte_get_context` (t23) + `ponte_status` — 45 na escrita, 46 pós-t24 (fotografia, deriva do registry) |

A tabela inteira cabe numa frase: **o original lê/escreve o DISCO; o nosso lê/escreve o
PROJETO — pela mesma arquitetura de transporte.**

## 4. O que a fonte ensina de PRODUTO (além do código)

1. **A skill É o produto.** A parte mais madura do repo não é o agent.js — é o SKILL.md:
   receita testada E2E, regras de ouro, troubleshooting por sintoma, tom de quem já viu a IA
   errar de todo jeito possível. No nosso caso: a skill hospedada no relay é o contrato da
   IA-web com o app — e as regras de ouro dela (plano primeiro · destrutivo confirmado ·
   nunca afirme o que não executou) são LITERALMENTE a gramática de honestidade da Fase 1.
   O ponte-local chegou nas mesmas respostas que a spec da jornada (J3/J11) — por caminho
   independente. Isso é validação, não coincidência.
2. **Zero-friction é desenho, não sorte.** "Não digita token, não abre página, não preenche
   placeholder" — o ritual de embutir tudo no bloco que o usuário cola é o que nossa jornada
   F1/F2 copia. Cada digitação a menos é um usuário a mais que atravessa o pareamento.
3. **O erro ensinando.** "Fora da lista fixa permitida", "Fila de comandos cheia (agente não
   está respondendo?)", "Corpo grande demais — refine o comando": erros que dizem o que fazer
   em seguida. Família J11 (honest-fail como resposta) — na fonte, desde a v1.
4. **URLs de plataforma são efêmeras** (nota honesta da v2.4.0): preview muda, ponte cai — o
   original resolve com "reenvie o bloco com a URL nova"; nós resolvemos com **relay da casa
   em domínio fixo** (§6 da spec) — o problema que ele documentou é o argumento pro nosso default.
5. **Crédito com elegância.** MIT, um autor, badge no README, resposta direta no FAQ. A casa
   faz igual e um pouco mais: crédito NA FEATURE (painel + Sobre), porque o Micael é também o
   autor da frente android — coerência da casa pede visibilidade.

## 5. Riscos e observações honestas

- **Token no chat** (assumido na spec §7): o histórico do chat da IA-web vira detentor de uma
  credencial. Mitigado por revogação + token único ativo + rate-limit; declarado na UI.
- **Relay da casa vê metadados** (nomes de clipes/notas): disclosure na tela do pareamento;
  self-host documentado. Sem telemetria — a fila não é analytics.
- **Multi-tenancy é delta real**: o original é single-agent; nosso token→channel por pareamento
  é a generalização do canal `test` dele — padrão comprovado, escala de implementação modesta,
  mas é trabalho (t28-c + relay da casa).
- **Latência não é nossa pra consertar toda**: o gargalo dominante é o turno do chat da IA-web.
  A spec é honesta (p95 do LADO NOSSO ≤ 3 s; resto declarado).
- **Licença**: MIT © 2026 MicaelSanPedro — adaptar/sublicenciar preservando notice é limpo;
  LICENSE íntegra em `docs/licenses/ponte-local-LICENSE` + crédito visível em 3 lugares (spec §8).

---

*Fecha o ciclo de research da t30. A spec (`docs/spec-modo-ponte.md`) é o artefato; este doc é
a prova da leitura da fonte e o mapa do que o A1 vai transplantar no t28-c. O líder revisiona
os dois — e o t28-c bate contra esta anatomia.*
