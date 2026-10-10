/**
 * GalaxyCut AI — Registro de Skills + seleção contextual.
 * Progressive disclosure: as DESCRIPTIONS vão sempre no system prompt;
 * as INSTRUCTIONS completas só entram quando a skill é ativada.
 */

import { SkillDefinition } from './types';
import { EDITOR_SKILLS } from './editorSkills';
import { ANIMATION_SKILLS } from './animationSkills';
import { WORKFLOW_SKILLS } from './workflowSkills';

export type { SkillDefinition, SkillCategory } from './types';

/** Todas as skills instaladas no app. */
export const AGENT_SKILLS: SkillDefinition[] = [
  ...EDITOR_SKILLS,
  ...ANIMATION_SKILLS,
  ...WORKFLOW_SKILLS,
];

export function getSkillById(id: string): SkillDefinition | undefined {
  return AGENT_SKILLS.find((s) => s.id === id);
}

/**
 * Catálogo compacto (1 linha por skill) — vai SEMPRE no system prompt
 * para o agente saber o que existe.
 */
export function skillsCatalogForPrompt(): string {
  return AGENT_SKILLS.map((s) => `- [${s.id}] ${s.name} — ${s.description}`).join('\n');
}

/** Instruções completas de skills selecionadas. */
export function skillInstructionsForPrompt(ids: string[]): string {
  return ids
    .map((id) => getSkillById(id))
    .filter((s): s is SkillDefinition => !!s)
    .map((s) => s.instructions)
    .join('\n\n---\n\n');
}

/**
 * Seleção por palavras-gatilho: pontua cada skill contra o texto da tarefa.
 * Também puxa skills cujas ferramentas relacionadas serão usadas.
 */
export function selectSkillsForTask(taskText: string, plannedTools: string[] = []): string[] {
  const text = ` ${taskText.toLowerCase()} `;
  const scores = new Map<string, number>();

  for (const skill of AGENT_SKILLS) {
    let score = 0;
    // palavras-gatilho derivadas da própria descrição + nome + id
    const tokens = tokenize(`${skill.name} ${skill.id} ${skill.description}`);
    for (const token of tokens) {
      if (text.includes(` ${token} `) || text.includes(`${token}`)) {
        score += 2;
      }
    }
    // ferramentas planejadas puxam a skill correspondente
    for (const tool of plannedTools) {
      if (skill.relatedTools.includes(tool)) score += 5;
    }
    if (score > 0) scores.set(skill.id, score);
  }

  // regras fixas de co-ativação
  if (plannedTools.some((t) => t.startsWith('code_'))) {
    scores.set('remotion-core-rules', (scores.get('remotion-core-rules') || 0) + 10);
  }
  if (plannedTools.includes('subagent_delegate_task')) {
    scores.set('delegation-protocol', (scores.get('delegation-protocol') || 0) + 10);
  }

  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id]) => id);
}

/** Gera descrição das skills disponíveis para exibir no chat (/skills). */
export function skillsListingForChat(): string {
  const byCat = AGENT_SKILLS.reduce<Record<string, SkillDefinition[]>>((acc, s) => {
    acc[s.category] = acc[s.category] || [];
    acc[s.category].push(s);
    return acc;
  }, {});

  const catNames: Record<string, string> = {
    editing: 'Edição',
    animation: 'Animação por código',
    workflow: 'Workflow do agente',
    audio: 'Áudio',
    visual: 'Visão',
  };

  let out = '**Skills disponíveis nesta sessão:**\n';
  for (const [cat, skills] of Object.entries(byCat)) {
    out += `\n**${catNames[cat] || cat}**\n`;
    for (const s of skills) {
      out += `- \`${s.id}\` — ${s.name}: ${s.description}\n`;
    }
  }
  out += '\nAtivo uma skill automaticamente quando a tarefa for relevante, e sigo as instruções dela.';
  return out;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\wáàâãéêíóôõúüç\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !STOPWORDS.has(t))
    .map((t) => t.replace(/-/g, ''));
}

const STOPWORDS = new Set([
  'use', 'quando', 'para', 'como', 'mais', 'isso', 'esse', 'essa', 'este', 'esta',
  'uma', 'com', 'sem', 'por', 'que', 'dos', 'das', 'aos', 'nas', 'nos', 'seu', 'sua',
  'the', 'and', 'for', 'with', 'when', 'this', 'that', 'from', 'into', 'your',
  'sempre', 'toda', 'tudo', 'também', 'ainda', 'aqui', 'onde', 'qual', 'quais',
]);
