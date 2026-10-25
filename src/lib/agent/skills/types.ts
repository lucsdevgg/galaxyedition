/**
 * GalaxyCut AI — Skill types.
 * Uma skill é um pacote de instruções carregado no contexto do agente
 * quando a tarefa é relevante (progressive disclosure, estilo Agent Skills).
 *
 * [t55] Skills v2: campos do ARTEFATO (spec §2.1) — version/tier vivem no
 * registro (oficiais = 1.0.0 default); params só existem em skills de
 * artefato (as 24 oficiais não têm — não-regressão byte a byte).
 */

import { SkillParamDef } from './skillPackage';

export type SkillCategory = 'editing' | 'animation' | 'workflow' | 'audio' | 'visual';

export interface SkillDefinition {
  /** id curto, kebab-case */
  id: string;
  /** Nome legível */
  name: string;
  category: SkillCategory | string;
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
  /** [t55] Semver do artefato (oficiais: 1.0.0 default — spec §5.1). */
  version?: string;
  /** [t55] Tier de confiança: oficial (bundled) × importada (nunca auto-ativa). */
  tier?: 'oficial' | 'importada';
  /** [t55] Parâmetros expostos na UI (shape do toolsRegistry — spec §4.1). */
  params?: SkillParamDef[];
}
