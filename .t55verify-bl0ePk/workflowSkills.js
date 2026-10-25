"use strict";
/**
 * GalaxyCut AI — Skills de ÁUDIO, VISÃO e WORKFLOW (briefing, delegação, worklog).
 * Protocolo de delegação derivado da engenharia multi-agente (Anthropic/Microsoft/LangChain).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.WORKFLOW_SKILLS = void 0;
exports.WORKFLOW_SKILLS = [
    {
        id: 'briefing-protocol',
        name: 'Protocolo de briefing',
        category: 'workflow',
        description: 'Use no INÍCIO de toda sessão de edição ou quando a tarefa tiver ambiguidade de formato, ritmo, estilo ou legendas.',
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
        description: 'Use SEMPRE antes de chamar subagent_delegate_task. Define quando e como delegar para research_script, motion_graphics_coder, sound_designer, vision_reviewer, audio_transcriber.',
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
        description: 'Use em toda mutação de timeline: registrar decisões, salvar snapshots e manter memória da sessão.',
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
        description: 'Use quando balancear música de fundo com fala, ducking, sidechain, LUFS, normalizar volume.',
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
        description: 'Use quando sincronizar cortes com música, BPM, "cortar no ritmo", montagem musical.',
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
        id: 'vision-review',
        name: 'Revisão visual de enquadramento',
        category: 'visual',
        description: 'Use para revisar rostos, enquadramento 9:16, legibilidade de texto na tela, qualidade de frames.',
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
        description: 'Use quando clonar o estilo de um vídeo de referência, "editar como o canal X", ou criar um preset de estilo reutilizável.',
        relatedTools: ['style_extract_from_finished_video', 'style_apply_dna_to_timeline', 'style_export_user_project_dna'],
        instructions: `# Style DNA

1. Extraia do vídeo de referência: ritmo (duração média de take, frequência de jump cut, zoom), som (LUFS, ducking, SFX), legendas (fonte, tamanho, cor, highlight), motion graphics (tema, cores, transições).
2. Guarde como preset nomeado e APЛИQUE via \`style_apply_dna_to_timeline\`.
3. Ao aplicar em projeto novo: adapte (não force) — o conteúdo do usuário manda no ritmo final.
4. Documente o DNA aplicado no worklog (decisões ficam auditáveis).`,
    },
];
