/**
 * GalaxyCut AI — Skill types.
 * Uma skill é um pacote de instruções carregado no contexto do agente
 * quando a tarefa é relevante (progressive disclosure, estilo Agent Skills).
 */

export type SkillCategory = 'editing' | 'animation' | 'workflow' | 'audio' | 'visual';

export interface SkillDefinition {
  /** id curto, kebab-case */
  id: string;
  /** Nome legível */
  name: string;
  category: SkillCategory;
  /**
   * Quando usar + palavras-gatilho. É o que o agente lê para ESCOLHER a skill
   * (sempre no contexto, ~1 linha por skill).
   */
  description: string;
  /** Instruções completas, carregadas só quando a skill é ativada. Markdown. */
  instructions: string;
  /** Ferramentas relacionadas (nomes exatos do toolsRegistry). */
  relatedTools: string[];
  /** Papel de sub-agente que costuma executar essa skill. */
  relatedSubAgentRole?: string;
}
