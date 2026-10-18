# Research t27 — Referências de UX para a Jornada do Copiloto

> Unidade: t27 (A3·Produto) · Pesquisa de produto/UX conforme protocolo da sala
> Data: 18/10/2026 · Base: `agZ/release-v1.4.4` @292f10b (pós-v1.4.4 publicada, Fase 0 fechada)
> Método: leitura do doc do líder («fase1-bases-e-referencias.md», t28) + pesquisa web das fontes primárias
> de cada referência. Todo candidato termina com veredito — ADOTAR / ADAPTAR / ESTUDAR / DESCARTAR — com por quê.
> Este doc alimenta a «spec-copilot-journey.md» (mesma branch): cada veredito cita os cenários J que ele influencia.

---

## 1. Claude Code — Plan Mode (molde de CONFIANÇA)

**Fonte primária:** dissecação técnica (lucumr.pocoo.org/2025/12/17/what-is-plan-mode) + academy.claude.com
("plan mode as the default starting point") — ambas já destiladas pelo líder no doc t28 §1; aqui o recorte é de UX.

O que a referência resolve de **produto**: o usuário de ferramenta agêntica não tem como confiar em uma
caixa-preta que edita sozinha. O plan mode transforma a promessa "eu edito pra você" em "eu te mostro o
plano antes, você decide, eu executo contra o plano". A mecânica: estado read-only no nível da tool (não
sugestão), plano em arquivo markdown editável, 4 fases (entendimento → design → revisão → plano final),
gate de aprovação explícito, desvio justificado no mesmo rastro auditável. A regra "80% planejando, 20%
supervisionando" é a métrica de sentimento que queremos que o Luke tenha.

**Por que ADAPTAR (e não adotar):** o Claude Code planeja EDIÇÃO DE CÓDIGO; o GalaxyCut planeja EDIÇÃO DE
VÍDEO — o plano do nosso usuário é "remover silêncios + aplicar cadência", com passos que têm efeito VISÍVEL
na timeline (pré-visualizável em cada passo), não diff de texto. A máquina de estados (read-only → plano →
gate → execução → desvio registrado) transfere inteira; a linguagem do plano muda (passo = tool + alvo +
critério de pronto observável na timeline). Nosso `roughPlan` do worklog já é o "plan file" real desde a t18.

**Veredito: ADAPTAR (forte).** Alimenta J3 (plano visível), J4 (aprovar/editar/rejeitar), J5 (execução
contra o plano com desvio justificado). Aprovação endossada pelo líder (doc t28 §7).

---

## 2. Cursor — Agent Mode + Checkpoints (molde de REVERSÃO)

**Fonte primária:** docs oficiais (cursor.com/docs/agent/overview) + reação de usuários (r/codex: "Why is
cursor the only tool that has proper checkpointing") + síntese da indústria ("the harness is Plan,
checkpoint, rewind, worktree" — Medium, 2026).

O que a referência resolve de **produto**: o medo número 1 do usuário que deixa um agente mexer no trabalho
dele é "e se estragar?". O Cursor responde com duas peças: **checkpoints automáticos antes de mudanças
significativas** (o usuário não pede snapshot — o agente tira sozinho) e **rewind de 1 clique** que restaura
o estado de qualquer ponto da conversa. O achado de UX mais citado por usuários: rewind "parece voltar no
tempo" — reversão que funciona não é feature de emergência, é peça central da coragem de usar o agente.
A frase-síntese da indústria — o harness de confiança é **plano + checkpoint + rewind** — é exatamente a
nossa Fase 1 (t24 + t25).

**Por que ADAPTAR:** nosso snapshot/rollback de timeline já é REAL (ferramentas do registry, comprovadas
na varredura do líder) — falta o wire de UI (auto-snapshot por turno + botão "Reverter turno", unidade
t25). O Cursor valida a decisão de produto de investir em reversão ANTES de investir em mais features de
edição. Diferença nossa: o Cursor reverte ARQUIVOS; nós revertemos TIMELINE — o retorno precisa restaurar
clipes/tracks/keyframes e o worklog de decisões em conjunto (o "turno" é a unidade atômica, não o arquivo).

**Veredito: ADAPTAR (forte).** Alimenta J6 (reverter turno), J7 (reversão parcial) e o desenho do
cenário-assinatura J12. Referência direta já endossada pelo líder para o t25 (doc t28 §5).

---

## 3. Descript — Underlord + edição por texto (molde de ATRITO ZERO)

**Fonte primária:** descript.com (2026) — "Underlord is your AI video editor... Tell it what you want or
ask it what you need"; testemunho de usuário: "editing feels like working in a Google Doc rather than
wrestling with a complex timeline"; reação do mercado (Premiere e Resolve lançaram text-based editing em
beta — a interação virou expectativa da categoria, não diferencial).

O que a referência resolve de **produto**: o Descript provou que há um público grande para quem a TIMELINE
é o inimigo — a promessa deles é editar vídeo sem encostar na timeline (transcrição → editar texto → o vídeo
segue). O Underlord (agente "all-purpose") é o análogo de produto mais próximo do nosso Copiloto: recebe
pedido em linguagem natural, executa o corte "in minutes".

**Por que ESTUDAR (e não adaptar agora):** (a) a tese do GalaxyCut é INVERSA e complementar — nós assumimos
que o usuário QUER uma timeline profissional quando precisa, e o copiloto é quem tira ele da timeline chata
(não a transcrição); copiar o modelo texto-primeiro viraria outro produto; (b) a infra que falta (transcrição
da timeline inteira como superfície editável sincronizada) já existe 70% no nosso repo — Whisper local
portado com as correções históricas + timeline real — mas wirear "editar texto = editar vídeo" é um bloco
de fase média, não da Fase 1; (c) o Underlord é caixa-preta (o usuário não vê o plano nem reverte por passo)
— exatamente o oposto do nosso fosso de confiança; a lição válida é o TOM (comandos curtos, resultado em
minutos) e a disciplina de atrito zero no primeiro corte.

**Veredito: ESTUDAR.** Alimenta J1/J3 pelo lado do tom (pedidos curtos de usuário leigo funcionam) e entra
no roadmap v3 como skill "edição por transcrição" (bloco do copiloto, fase média). Não entra na Fase 1.

---

## 4. LAVE — LLM-Powered Agent Assistance for Video Editing (pesquisa acadêmica, Google)

**Fonte primária:** arXiv 2402.10294 (B. Wang et al., CHI 2024, citado 135+ vezes).

O que a referência resolve de **produto**: valida com estudo de usuários as duas apostas centrais da nossa
Fase 1. (1) **LLM planeja workflows de edição e gera sequências de ação** antes de executar — usuários
iniciantes completaram edições que não saberiam fazer sozinhos quando o agente estrutura o trabalho
(= nosso t24 plan mode); (2) **language augmentation** — descrever/nomear/consultar o material por
linguagem natural reduz a barreira de entrada (o usuário acha o clipe pela pergunta, não pelo scrub)
(= nosso t23 context builder + futuro: tool de busca por descrição). O limite apontado: sem VISIBILIDADE
do estado real, o usuário não confia no que o agente afirma sobre o vídeo — a palavra do paper para isso
é a mesma que usamos: transparência de estado.

**Por que ESTUDAR:** a execução deles é representação latente/pesquisa, não timeline real editável — não
há código a portar. O valor é empírico (as duas lições acima) e prospectivo: a linha "plan + language
augmentation" é o eixo que estamos seguindo na ordem certa.

**Veredito: ESTUDAR.** Alimenta J2 (o modelo VÊ o projeto — pergunta sobre o estado é respondida com
dados reais), J3 (plano) e a métrica de sentimento "o agente estruturou o trabalho pra mim".

---

## 5. Benchmark de expectativa — CapCut AI / Opus Clip / Firecut (2026)

**Fonte primária:** páginas de produto públicas + tabela competitiva do roadmap v2 §1.4.

O que o benchmark diz para a **jornada**: em 2026 o usuário médio JÁ ESPERA que um "editor com IA" faça
o 1-job dele rápido (remover silêncio, cortar em beats, gerar shorts) com 2 cliques — isso é assoalho
comoditizado, não diferencial. O que o benchmark NÃO entrega e o usuário sente falta (reclamação recorrente
nas comunidades): transparência do que a IA vai fazer, controle passo a passo, e confiança para desfazer.
CapCut = templates rápidos e caixa-preta (com nuvem/privacy como custo); Opus/Gling/Firecut = 1 job bem
feito, não são editores. O slot competitivo do GalaxyCut-AI segue o do roadmap v2: **"fácil E potente E
transparente"** — o plano visível + reversão parcial que o CapCut não tem, no editor completo que o Opus
não é.

**Veredito: ESTUDAR (contexto de calibração).** Calibra o "tempo de resposta esperado" dos cenários J
(segundos até o plano aparecer, não minutos) e mantém as não-metas da fase (não competir em templates
de moda; não entrar em geração de vídeo agora).

---

## 6. Síntese — o harness de confiança da Fase 1 e o que cada referência aporta

A convergência das 5 referências é uma frase da síntese da indústria de agentes de código, que se aplica
1:1 ao vídeo: **o harness de confiança é plano + checkpoint + rewind.** Traduzindo para as nossas unidades:

| Peça do harness | Referência-molde | Unidade | Cenário J | Estado |
|---|---|---|---|---|
| O agente VÊ o estado real antes de agir | LAVE (language augmentation) | t23 ✔ | J2 | entregue (ag2/t23, aguardando revisão) |
| Uma superfície de conversa, zero teatro | (anti-referência: drawer encenado) | t22 ✔ | J1 | entregue (ag1/t22, aguardando revisão) |
| PLANO visível, aprovável, editável | Claude Code plan mode | t24 | J3, J4 | coração da fase — próximo do A1 |
| Execução passo a passo contra o plano | Claude Code plan mode | t24 + tools | J5 | com t24 |
| Checkpoint automático por turno | Cursor checkpoints | t25 | J6 | após t24 (A2) |
| Rewind de turno e parcial | Cursor rewind | t25 | J7, J12 | após t24 (A2) |
| Raciocínio real e visível (nível + espaço) | spec t17 (nossa) | t21 | J9 | após t24 (A2) |
| A conta de tokens na cara | (nossa, ref Zcode) | t20 | J10 | após t24 (A1) |
| Honestidade nos limites (honest-fail) | casa (t12/t13) | tools | J11 | permanente |
| Tom de pedido curto e resultado em minutos | Descript/Underlord | t27 (esta spec) | J1, J12 | calibração |

**A leitura estratégica para o Luke:** nenhuma das referências grandes entrega "plano visível + reversão
parcial" num editor LOCAL com BYOK — o que a Fase 1 monta é exatamente o fosso. A spec da jornada
(«spec-copilot-journey.md») transforma essa síntese em cenários de aceitação testáveis.
