/**
 * GalaxyCut AI — Briefing & Clarification Engine
 */

import { AgentClarificationQuestion } from './types';

export const INITIAL_BRIEFING_QUESTIONS: AgentClarificationQuestion[] = [
  {
    id: 'format_goal',
    question: '1️⃣ Qual o formato e proporção desejada para o vídeo?',
    category: 'format',
    allowCustomText: true,
    customTextPlaceholder: 'Ex: 1080x1350, 21:9 ultrawide, banner 1200x630...',
    options: [
      {
        id: 'shorts_vertical',
        label: '📱 9:16 Vertical (Shorts / Reels / TikTok)',
        description: 'Auto-reframe com foco facial inteligente',
        icon: '📱',
        dataPayload: { aspectRatio: '9:16', target: 'shorts' },
      },
      {
        id: 'youtube_horizontal',
        label: '📺 16:9 Horizontal (YouTube / Cinema)',
        description: 'Formato padrão widescreen para YouTube',
        icon: '📺',
        dataPayload: { aspectRatio: '16:9', target: 'youtube' },
      },
      {
        id: 'social_square',
        label: '🟦 1:1 Quadrado / 4:5 Retrato (Instagram Feed)',
        description: 'Ideal para postagens no feed e anúncios',
        icon: '🟦',
        dataPayload: { aspectRatio: '1:1', target: 'feed' },
      },
      {
        id: 'cinematic_21_9',
        label: '🎬 21:9 Ultrawide Cinematográfico',
        description: 'Visual anamórfico de filme com faixas pretas ou tela cheia',
        icon: '🎬',
        dataPayload: { aspectRatio: '21:9', target: 'cinema' },
      },
    ],
  },
  {
    id: 'pacing_style',
    question: '2️⃣ Qual o ritmo e tom de edição que você prefere?',
    category: 'pacing',
    allowCustomText: true,
    customTextPlaceholder: 'Ex: Estilo canal do Casey Neistat com cortes secos...',
    options: [
      {
        id: 'mrbeast_fast',
        label: '⚡ Ultra Dinâmico (MrBeast Fast Pacing)',
        description: 'Cortes a cada ~2s, Zooms frequentes e SFX de impacto',
        icon: '⚡',
        dataPayload: { avgShotSec: 2.1, punchInFreq: 6.0 },
      },
      {
        id: 'educational_balanced',
        label: '🎓 Explicativo / Aula (Ritmo Equilibrado)',
        description: 'Ideal para tutoriais, podcasts, entrevistas e cursos',
        icon: '🎓',
        dataPayload: { avgShotSec: 4.5, punchInFreq: 12.0 },
      },
      {
        id: 'cinematic_story',
        label: '🌿 Calmo / Narrativo Cinematográfico',
        description: 'Planos longos, transições suaves e foco na imersão',
        icon: '🌿',
        dataPayload: { avgShotSec: 6.5, punchInFreq: 20.0 },
      },
      {
        id: 'saved_dna',
        label: '🧬 Usar meu Style DNA Salvo',
        description: 'Aplica seu estilo gravado de edições anteriores',
        icon: '🧬',
        dataPayload: { useStyleDna: true },
      },
    ],
  },
  {
    id: 'subtitle_theme',
    question: '3️⃣ Deseja incluir legendas automáticas no vídeo?',
    category: 'subtitles',
    allowCustomText: true,
    customTextPlaceholder: 'Ex: Fonte Arial branca minúscula no canto inferior...',
    options: [
      {
        id: 'no_subtitles',
        label: '🚫 Sem Legendas (Apenas Imagem Limpa)',
        description: 'Não gera legendas no vídeo (ideal para vlogs, música, etc)',
        icon: '🚫',
        dataPayload: { preset: 'none', enabled: false },
      },
      {
        id: 'amarelao_pop',
        label: '🟡 Hormozi Amarelão (Letra pesada com destaque)',
        description: 'Destaque palavra por palavra para alta retenção',
        icon: '🟡',
        dataPayload: { preset: 'amarelao', enabled: true },
      },
      {
        id: 'neon_glow',
        label: '🟣 Cyberpunk / Glow Neon Roxo & Ciano',
        description: 'Visual moderno com brilho cósmico',
        icon: '🟣',
        dataPayload: { preset: 'neon_glow', enabled: true },
      },
      {
        id: 'clean_minimal',
        label: '⚪ Minimalista Clean (Caixa Elegante)',
        description: 'Discreto, profissional e legível',
        icon: '⚪',
        dataPayload: { preset: 'clean_box', enabled: true },
      },
    ],
  },
];
