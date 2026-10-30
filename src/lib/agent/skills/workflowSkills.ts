/**
 * GalaxyCut AI — Skills de ÁUDIO, VISÃO e WORKFLOW (briefing, delegação, worklog).
 * Protocolo de delegação derivado da engenharia multi-agente (Anthropic/Microsoft/LangChain).
 */

import { SkillDefinition } from './types';
// [r16/§B] o TRILHO DECLARADO da casa: o pipeline embutido viaja DENTRO da skill
// (o consumidor real da máquina pipelineDefs — esquema NOSSO, molde OM estudado)
import { BUILT_IN_SHORT_PIPELINE_YAML } from '../pipelineDefs';

export const WORKFLOW_SKILLS: SkillDefinition[] = [
  {
    id: 'briefing-protocol',
    name: 'Protocolo de briefing',
    category: 'workflow',
    description:
      'Use no INÍCIO de toda sessão de edição ou quando a tarefa tiver ambiguidade de formato, ritmo, estilo ou legendas.',
    relatedTools: ['session_ask_clarification'],
    instructions: `# Protocolo de briefing

Nunca presuma formato/ritmo/estilo. Pergunte de forma enxuta (máx. 3-4 perguntas, com opções rápidas):

1. **Formato e destino**: proporção (16:9, 9:16, 1:1, 4:5, 21:9 ou custom) e plataforma (YouTube, Shorts, TikTok, Reels).
2. **Ritmo e tom**: retenção agressiva vs. documental contemplativo.
3. **Legendas**: SIM ou NÃO (legendas são opcionais; estilo Hormozi só para vertical curto).
4. **Exportação**: resolução, fps e codec — só confirme o essencial, use defaults sensatos para o resto.

Ofereça sempre a opção "Custom / Personalizado" com texto livre. Use \`session_ask_clarification\` para renderizar botões no chat.

Em cruzamentos criativos durante a edição (takes repetidos, bloopers ambíguos), pare e pergunte com opções + campo custom.`,
  },
  {
    id: 'delegation-protocol',
    name: 'Protocolo de delegação de sub-agentes',
    category: 'workflow',
    description:
      'Use SEMPRE antes de chamar subagent_delegate_task. Define quando e como delegar para research_script, motion_graphics_coder, sound_designer, vision_reviewer, audio_transcriber.',
    relatedTools: ['subagent_delegate_task'],
    instructions: `# Protocolo de delegação

## Quando delegar
- A tarefa é especializada (código Remotion, transcrição, análise visual, sound design) E há um sub-agente configurado.
- Tarefas paralelizáveis e independentes (ex.: transcrição enquanto roteiriza).
- Você é o Diretor: você orquestra, NÃO faz tudo sozinho quando há especialista disponível.

## Antes de despachar (checklist completo)
1. **Objetivo único e fechado** — tarefa atômica, nunca "cuide do áudio".
2. **Contexto MÍNIMO necessário** — sub-agentes são stateless: passe só o trecho de transcrição/timeline que afeta a tarefa. Nada de histórico inteiro.
3. **Formato de saída explícito** — ex.: "retorne TSX de componente Remotion export default" ou "JSON {cuts:[{start,end,reason}], confidence:0-1}".
4. **Ferramentas permitidas** — nomeie quais tools o sub-agente pode usar.
5. **Critérios de aceitação** — como você vai validar (estado final, não passo a passo).
6. **Orçamento de esforço** — máx. N tool calls (3-10 para tarefas simples; 10-15 para complexas).

## Template do prompt de delegação
\`\`\`
DELEGAÇÃO → [papel]
Objetivo: <uma frase atômica>
Escopo: <o que pode/não pode tocar>
Contexto: <só o essencial: trechos, ids, parâmetros>
Ferramentas: <lista>
Formato de saída: <schema exato>
Critérios de aceitação: <checklist objetivo>
Orçamento: máx. N tool calls. Retorne resultado + confiança 0-1 + gaps encontrados.
\`\`\`

## Guardrails anti-espiral
- Máx. 5 sub-agentes ativos por tarefa; máx. 2 redespachos com feedback por sub-tarefa.
- Não reabra tarefa concluída sem novo critério do usuário.
- Se o sub-agente não está configurado com modelo dedicado, a tarefa roda em VOCÊ (modelo principal) — siga as mesmas regras da skill.`,
  },
  {
    id: 'worklog-discipline',
    name: 'Disciplina de worklog e snapshots',
    category: 'workflow',
    description:
      'Use em toda mutação de timeline: registrar decisões, salvar snapshots e manter memória da sessão.',
    relatedTools: ['memory_write_worklog', 'memory_save_timeline_snapshot', 'memory_rollback_to_snapshot'],
    instructions: `# Worklog e snapshots

- **Antes de cada mutação destrutiva** (remoção de clipes, reordenação, aplicações em massa): salve snapshot com \`memory_save_timeline_snapshot\`.
- **Depois de cada decisão editorial relevante** (corte, zoom, ducking): registre no worklog com \`memory_write_worklog\` — ferramenta + motivo editorial em 1 linha.
- Estrutura de memória da sessão: objetivo → plano → decisões → pendências → snapshots.
- No takeover humano: ao retomar, faça diff do snapshot vs. timeline atual, registre as mudanças manuais do usuário como decisões dele, e siga sem desfazê-las.`,
  },
  {
    id: 'audio-ducking-mix',
    name: 'Mixagem e ducking de áudio',
    category: 'audio',
    description:
      'Use quando balancear música de fundo com fala, ducking, sidechain, LUFS, normalizar volume.',
    relatedTools: ['audio_apply_auto_ducking', 'audio_add_background_music', 'audio_normalize_loudness'],
    relatedSubAgentRole: 'sound_designer',
    instructions: `# Mixagem e ducking

## Alvos de loudness
- YouTube: **-14 LUFS** integrado (Spotify -14, Deezer -15, Apple Music -16). Plataformas só ABAIXAM, nunca sobem — masterize no alvo ou abaixo.
- Música de fundo sob fala: **6-10 dB abaixo da voz** (bg music -23 a -16 LUFS, picos < -10 dB).

## Ducking (sidechain)
- Redução sob fala: **6-12 dB**.
- Attack rápido: 10-50 ms. Release: 300-500 ms (retorno sem "bombeamento").
- Fades de borda sempre 100-300 ms para evitar cliques.

## SFX
- Whoosh/pop em transições de tópico: -12 a -18 dB relativo à voz (sutis).
- Nunca coloque SFX no meio de uma palavra falada.`,
  },
  {
    id: 'beat-sync-cuts',
    name: 'Cortes sincronizados com batida',
    category: 'audio',
    description:
      'Use quando sincronizar cortes com música, BPM, "cortar no ritmo", montagem musical.',
    relatedTools: ['audio_match_beat_to_cuts', 'timeline_apply_pacing_curve'],
    relatedSubAgentRole: 'sound_designer',
    instructions: `# Cortes no beat

- Detecte BPM via \`audio_match_beat_to_cuts\`; converta beats→segundos (60/BPM).
- Alinhe o corte no beat com precisão de frame (arredonde para o frame mais próximo, nunca para o ms "quebrado").
- Prefira cortar no DOWNBEAT (1 e 3) para trocas de cena; upbeat (2 e 4) para punch-ins.
- Leave 2-4 beats de respiração a cada 8-16 beats — montagem 100% no beat cansa.
- Animações em código: use \`spring({ durationInFrames })\` para casar a curva com a duração exata do beat.`,
  },
  {
    id: 'auto-cut-cinema',
    name: 'Auto-cut de cinema (corte de silêncio adaptativo)',
    category: 'audio',
    description:
      'Use quando apertar o ritmo do vídeo, cortar pausas mortas e "ééé", "tirar tempo morto", "jump cut automático", "deixar dinâmico".',
    relatedTools: ['timeline_remove_silences', 'timeline_audit_visual'],
    relatedSubAgentRole: 'sound_designer',
    instructions: `# Auto-cut de cinema (r16)

O corte de pausas mortas com régua de ritmo — a margem ADAPTATIVA protege a fala conforme a pausa:

1. Roda \`timeline_remove_silences\` na trilha de voz (default: threshold_db −32, min_silence_duration 0.35, padding_ms 80, padding_curve "adaptive" — NÃO passe motion: é v1.1, decretado OFF na r16/d5).
2. A margem adaptativa cresce com a pausa vizinha (0,5×–1,5× do padding_ms): pausa longa = respiração preservada; pausa curta = corte rente no jump-cut. Para o comportamento clássico (margem fixa), passe padding_curve: "fixed".
3. Projetos com MUITA fala contínua: min_silence_duration 0.3 corta mais agressivo; narrativa pausada/depoimento: 0.5–0.7 preserva a respiração do falante.
4. Se a remoção passar de ~20% da duração, a ferramenta pede confirmação com a estimativa real — apresente o número ao usuário (é o gate honesto da casa).
5. FECHA COM AUDITORIA: rode \`timeline_audit_visual\` no resultado — o corte pode ter deixado legenda sobreposta ou texto cortado nas novas emendas; corrija o que a auditoria apontar antes de prosseguir (o loop audit→fix→re-audit é regra da casa).`,
  },
  {
    id: 'vision-review',
    name: 'Revisão visual de enquadramento',
    category: 'visual',
    description:
      'Use para revisar rostos, enquadramento 9:16, legibilidade de texto na tela, qualidade de frames.',
    relatedTools: ['visual_inspect_frame', 'visual_auto_reframe_vertical'],
    relatedSubAgentRole: 'vision_reviewer',
    instructions: `# Revisão visual

- Reframe vertical: mantenha o rosto no terço superior-central (regra dos terços); corte os pés, nunca a cabeça.
- Checagens por frame-chave: rosto visível, texto legível (contraste ≥ 4.5:1), nada cortado nas bordas.
- Em legendas queimadas: valide que o texto não colide com a boca nem com UI da plataforma.
- Amostre frames nos cortes + no meio de cada cena — não revise frame a frame sem necessidade.`,
  },
  {
    id: 'style-dna-reverse',
    name: 'Engenharia reversa de estilo (Style DNA)',
    category: 'workflow',
    description:
      'Use quando clonar o estilo de um vídeo de referência, "editar como o canal X", ou criar um preset de estilo reutilizável.',
    relatedTools: ['style_extract_from_finished_video', 'style_apply_dna_to_timeline', 'style_export_user_project_dna'],
    instructions: `# Style DNA

1. Extraia do vídeo de referência: ritmo (duração média de take, frequência de jump cut, zoom), som (LUFS, ducking, SFX), legendas (fonte, tamanho, cor, highlight), motion graphics (tema, cores, transições).
2. Guarde como preset nomeado e APЛИQUE via \`style_apply_dna_to_timeline\`.
3. Ao aplicar em projeto novo: adapte (não force) — o conteúdo do usuário manda no ritmo final.
4. Documente o DNA aplicado no worklog (decisões ficam auditáveis).`,
  },
  {
    id: 'roteiro-pergunta-climax',
    name: 'Roteiro: pergunta impactante respondida no clímax',
    category: 'workflow',
    description:
      'Use quando escrever roteiro ou script de Short/vídeo narrado com retenção por curiosidade: uma pergunta impactante martelada no hook e respondida SÓ no clímax. Gatilhos: roteiro, script, hook, pergunta, retenção, curiosidade, viral, "segurar até o final".',
    relatedTools: [],
    instructions: `# Roteiro: pergunta impactante respondida no clímax

## O modelo
O vídeo inteiro é UM laço de curiosidade: uma pergunta de alto impacto é cravada
no primeiro segundo, martelada ao longo da narrativa e respondida UMA única vez,
só no clímax. A pergunta é uma dívida narrativa — cada seção paga um juro
(informação parcial, hipótese eliminada) sem jamais quitar o principal. Quem quer
a resposta fica até o final; a retenção nasce do desenho do script, não da edição.

[trilho da casa, r16] Numa corrida END-TO-END, este script é o ESTÁGIO 1 do trilho declarado short-de-reels-30s (skill short-pipeline-30s): rode plan_propose com este estágio e siga os artefatos pousados (script.md → scene_plan.json → assets → timeline.json → export.mp4 — o que pousa é âncora de retomada).

## Quando usar
- Short/narrado curto em torno de UMA dúvida genuína (número, nome, lugar, veredito).
- O usuário pedir retenção por curiosidade, "hook agressivo", "segurar até o final".
- NÃO usar quando a resposta for óbvia de cara, nem em tutorial passo a passo
  (quem quer executar se frustra com resposta adiada — use lista direta).

## Estrutura de cena sugerida (30-60 s)
1. HOOK (0-3 s): a pergunta cravada como fato incompleto. Sem saudação, sem
   contexto, 12 palavras no máximo. Ex.: "Por que 99% dos canais morrem em 2026?"
2. STAKES (3-8 s): por que a resposta importa + a regra do jogo ("no final eu te
   dou o número exato").
3. ELIMINAÇÃO (8-40 s): 2-4 hipóteses parciais descartadas UMA A UNA — cada
   descarte abre um mini-lançamento ("mas aí aparece o detalhe que ninguém comenta...").
4. RE-MARTELADA (~50% do vídeo): a pergunta volta com outras palavras + um dado
   novo que aperta a curiosidade ("segura essa pergunta por mais 10 segundos").
5. CLÍMAX (últimos 15-25%): A resposta. Limpa, uma vez, sem enrolação.
6. RESOLUÇÃO (5-10 s): consequência prática + fechamento do laço.

## Regras
- A resposta NUNCA aparece antes do clímax — nem por tabela, nem no b-roll, nem na legenda.
- Nenhuma seção passa de ~15 s sem tocar a pergunta (eco, menção ou reformulação).
- Cada seção fecha um mini-lançamento e abre o próximo — laços encadeados.
- A pergunta é CONCRETA: número, nome, lugar ou veredito. "Será que...?" vago é proibido.
- Martelar = 2-3 reformulações ao longo do vídeo, nunca a mesma frase repetida.
- A re-martelada do meio traz um dado NOVO — eco sem informação é enrolação.

## No formato Dynamic Shorts do dono (skill v1.2)
- HOOK: pose de veredito (braços cruzados, olhos fechados), SFX de impacto na
  palavra-chave da pergunta, b-roll do OBJETO da pergunta na zona do topo.
- ELIMINAÇÃO: uma pose por hipótese (preocupado/confuso conforme a linha); b-roll
  só quando mostra o que a palavra sozinha não mostra.
- CLÍMAX: pose confiante, legenda de 1-2 palavras com a resposta, SFX no momento exato.
- Mapa de edição (seção 8 da skill): uma linha por chunk — a pose é escolhida pelo
  NOME do arquivo do banco de poses, trocada no fim da frase, nunca no meio.

## Exemplo (modelo aplicado)
Pergunta: "Quanto o YouTube pagou por UMA hora de vídeo?"
- HOOK: "Uma hora. Um único vídeo. O YouTube pagou um valor que quase ninguém acredita."
- STAKES: "Não é RPM, não é anúncio — e no final eu te dou o número exato."
- ELIMINAÇÃO: "Não foi pelos anúncios..." → "Não foi pelos membros..." →
  "e o detalhe que sobra muda tudo."
- RE-MARTELADA: "Então quanto foi? Segura essa pergunta por mais 10 segundos."
- CLÍMAX: "1,2 milhão de dólares. Por UMA hora."
- RESOLUÇÃO: "E é por isso que o formato vale mais que o canal."

[régua de mercado, r16] Ao DIRIGIR este roteiro (duração, posição de legenda, pacing dos cortes), aplique a régua de mercado da skill shorts-regua-de-mercado — escolha a duração pela taxa de conclusão que o dono quer (15s=92% · 30s=84% · 60s=68%), posicione a legenda FORA do rodapé morto da plataforma e corte no pacing 1-3s. A Dynamic Shorts v1.2 do dono segue SOBERANA — esta régua conversa com o formato dele por referência, nunca o edita.`,
  },
  {
    id: 'short-pipeline-30s',
    name: 'Trilho declarado — pipeline de short 30s (r16)',
    category: 'workflow',
    description:
      'Use quando rodar um short END-TO-END ("do zero ao export"), planejar o pipeline inteiro, "trilho da casa", retomar pipeline interrompido.',
    relatedTools: ['plan_propose', 'timeline_audit_visual'],
    instructions: `# Trilho declarado — pipeline de short 30s (r16/§B)

O cérebro de direção DECLARATIVO da casa: estágios encadeados POR ARTEFATOS (não por
commands) — cada artefato pousado é âncora (o que tem âncora tem volta — a lição
t62 virando produto: falha no estágio 4 retoma do artefato do 3, sem re-editar o feito).

## Como rodar

1. Rode \`plan_propose\` com o ESTÁGIO 1 (script) — o plano é o checkpoint (a máquina
   t24 governa approve/reject/edit de TODOS os checkpoints; zero máquina nova, d7).
2. Cada estágio produz seu(s) ARTEFATO(S) e para no checkpoint declarado — apresente
   o artefato ao usuário quando o checkpoint é required.
3. Retomada: identifique os artefatos já pousados e retome o 1º estágio com consumes
   faltando (nunca refaça o que já pousou).
4. Orçamento TEMPORAL (d8): 1500s de parede no trilho todo (300s por estágio, derivado
   do teto de turno 150s t61 generalizado) e 3 revisões por estágio — sem USD.

## O trilho (YAML da casa — stages × artefatos × tools REAIS)

${BUILT_IN_SHORT_PIPELINE_YAML}

## Regras do trilho

- Tools são as REAIS do registry (o export é FLUXO do harness — compose é disparado
  pelo ExportHub, não por tool, d7/molde t29).
- A skill Dynamic Shorts do dono é SOBERANA (artefato dele) — a régua de mercado
  conversa com o scene_plan por DADOS, não por sobreposição (d6).
- Pipeline v1 é LINEAR (d4 — paralelo só no v2, quando houver caso real).`,
  },
  {
    id: 'roteiro-premissa-etapas',
    name: 'Roteiro: premissa forte com progressão por etapas',
    category: 'workflow',
    description:
      'Use quando escrever roteiro ou script em progressão por etapas numeradas a partir de uma premissa forte ("você voltou 500.000 anos..."). Gatilhos: roteiro, script, premissa, etapas, níveis, progressão, "what if", narrativa escalada.',
    relatedTools: [],
    instructions: `# Roteiro: premissa forte com progressão por etapas

## O modelo
O vídeo abre com uma premissa contrafactual cravada como FATO — segunda pessoa,
tempo presente ("Você voltou 500.000 anos no tempo.") — e avança por ETAPAS
NUMERADAS que escalam em escala e consequência: primeira etapa, segunda, terceira.
O número é o ritmo: dá orientação (o espectador sabe onde está) e promete
progressão (quer saber o que vem na próxima). Cada etapa termina com um gancho
curto que puxa a seguinte; a última guarda a virada.

## Quando usar
- Conteúdo de "e se...?": viagem no tempo, simulação, processo com níveis, escada de degraus.
- O usuário pedir roteiro com "etapas", "níveis", "progressão", "degraus", "what if".
- NÃO usar quando as etapas não escalam (tutorial com passos equivalentes — use
  lista simples) nem quando a premissa não for visceral em 5 segundos.

## Estrutura de cena sugerida (30-90 s)
1. PREMISSA (0-5 s): o cenário contrafactual como fato, SEM "imagine que".
   "Você acordou em 500.000 a.C. com uma única coisa: um isqueiro cheio."
2. REGRA DO JOGO (5-10 s): o que você tem e o que falta. 1-2 frases.
3. ETAPAS (corpo, 10-25 s cada): "Primeira etapa:..." — o que acontece →
   consequência → gancho da próxima em UMA frase. A última etapa guarda a virada.
4. ESCALADA OBRIGATÓRIA: cada etapa supera a anterior em escala OU em surpresa;
   se duas etapas pesam igual, una as duas.
5. DESENLACE (últimos 10-15%): a etapa final resolve a premissa e devolve o
   espectador ao presente com o insight ("e é por isso que, hoje...").

## Regras
- Segunda pessoa, presente, do primeiro ao último segundo — a voz da premissa
  nunca se quebra para dar explicação externa.
- Etapas numeradas EM ÁUDIO ("primeira... segunda...") — o número é o gatilho de
  progressão e não fica só na legenda.
- 3-6 etapas: menos vira lista, mais vira aula.
- A premissa carrega um NÚMERO, LUGAR ou DATA — concreto é o que faz "e se" virar real.
- Nenhuma etapa termina em ponto morto: sempre o gancho de 1 frase para a próxima.

## No formato Dynamic Shorts do dono (skill v1.2)
- PREMISSA: pose de impacto (veredito/confuso conforme a linha), SFX pesado na
  queda da premissa, b-roll do cenário (época/lugar) na zona do topo.
- ETAPAS: uma pose por etapa, trocada no fim da frase (o NOME do arquivo do
  banco de poses é o contrato — seção 2 da skill); o número da etapa ("segunda,") é um
  chunk natural de legenda de 1-2 palavras.
- DESENLACE: pose neutra/feliz e a música resolve junto (ducking alivia na última frase).
- Mapa de edição (seção 8): uma linha por chunk do roteiro.

## Exemplo (premissa real do dono, aplicada)
"Você voltou 500.000 anos."
- PREMISSA: "Você voltou 500.000 anos. Sem mapa, sem faca, sem sinal."
- REGRA DO JOGO: "Você tem uma coisa que nenhum humano daqui tem: um isqueiro cheio."
- ETAPA 1: "Primeira etapa: não morrer hoje." — água antes da noite. "Achou? Amanhã fica pior."
- ETAPA 2: "Segunda etapa: o fogo." — "nenhum animal do planeta sabe fazer isso. Só você."
- ETAPA 3: "Terceira etapa: a tribo aparece." — "e aí o problema deixa de ser a natureza."
- DESENLACE: "Em 3 dias você virou o humano mais importante da história.
  Conhecimento vale mais que força."

[trilho da casa, r16] Numa corrida END-TO-END, este script é o ESTÁGIO 1 do trilho declarado short-de-reels-30s (skill short-pipeline-30s): rode plan_propose com este estágio e siga os artefatos pousados (script.md → scene_plan.json → assets → timeline.json → export.mp4 — o que pousa é âncora de retomada).

[régua de mercado, r16] Ao DIRIGIR este roteiro (duração, posição de legenda, pacing dos cortes), aplique a régua de mercado da skill shorts-regua-de-mercado — escolha a duração pela taxa de conclusão que o dono quer (15s=92% · 30s=84% · 60s=68%), posicione a legenda FORA do rodapé morto da plataforma e corte no pacing 1-3s. A Dynamic Shorts v1.2 do dono segue SOBERANA — esta régua conversa com o formato dele por referência, nunca o edita.`,
  },
  {
    id: 'shorts-regua-de-mercado',
    name: 'Régua de mercado short-form (r16)',
    category: 'workflow',
    description:
      'Régua de mercado do short-form com os números do mapa do líder: conclusão 15s=92%/30s=84%/60s=68%, zona morta do rodapé por plataforma, pacing 1-3s, 70-80 palavras/30s, hook de 1s. Use ao DIRIGIR duração, legenda e cortes de um short.',
    relatedTools: ['timeline_audit_visual', 'timeline_apply_transition'],
    instructions: `# Régua de mercado short-form — DIRIGIR com números, não no achismo

Os números abaixo são o mapa do líder (rodada r16; insumo: OpenMontage short-form.md, lido por ele — estrutura estudada, código zero). Use-os pra DECIDIR duração, posição de legenda e ritmo — a IA passa a dirigir com régua de mercado, não só editar.

## 1. Zonas mortas por plataforma (onde a UI da plataforma come o vídeo)

| Plataforma | Canvas de design | Rodapé morto |
|---|---|---|
| TikTok | 900×1492 | 320px — legenda NUNCA pode morar aí |
| Instagram Reels | 996×1400 | 320px |
| YouTube Shorts | 984×1500 | 300px |
| Universal (vertical) | 900×1400 | 300px |

Regra: a legenda fica ACIMA do rodapé morto. Quando um preset de plataforma está ativo no export (Central de Exportação), o timeline_audit_visual já acusa a invasão da zona em px (a2.safe) — rode o audit depois de posicionar.

## 2. Duração × conclusão (a decisão de duração é decisão de retenção)

| Duração | Taxa de conclusão |
|---|---|
| 15s | 92% |
| 30s | 84% |
| 60s | 68% |

Escolha pela taxa ALVO do dono: short de aquisição → 15s; narrativa com clímax → 30s; demonstração/profundidade → 60s sabendo que 1 em 3 desiste.

## 3. Hook de 1 segundo (o multiplicador)

Retenção 3s ≥ 70% = multiplicador 2,2× no alcance. O primeiro segundo é o caro: frase de impacto ou imagem forte ANTES de qualquer introdução — sem saudação, sem logo lento (a skill de roteiro da casa já crava o HOOK em 0-3s; o 1s é o pico dele).

## 4. Pacing e contagem de palavras

- Mudança visual a cada 1-3s; hold MÁXIMO de 3s na mesma composição.
- 30s = 70-80 palavras narradas (a régua do legendário: ~2,5 palavras/s).
- Cortes no beat da música: beat-sync-cuts + transição de impacto do arsenal cinema (whipPan/beatFreezeCut) seguram o pacing sem picotar.

## 5. Estruturas por duração

- **15s (aquisição):** hook 1s → payload 10s → recompensa/CTA 4s. Uma ideia só.
- **30s (narrativa):** hook 1s → tensionamento 2 beats → clímax → resolução + CTA. Formato pergunta-clímax da casa se encaixa inteiro.
- **60s (profundidade):** hook 1s → 3 capítulos com re-hook a cada ~15s → clímax tardio → CTA.

## Soberania e vizinhas

- A Dynamic Shorts v1.2 do dono é artefato IMPORTADO soberano — esta régua conversa com o formato dele por referência, nunca o edita.
- Os roteiros da casa (pergunta-clímax, premissa-etapas) apontam pra cá no apêndice "régua de mercado aplicada".
- O cinema da casa (skill cinema-arsenal) segura o lado visual; esta régua segura o lado de MERCADO.`,
  },
];
