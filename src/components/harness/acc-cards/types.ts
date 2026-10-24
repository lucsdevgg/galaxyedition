/* [onda2/F7a] tipos dos cards do ACC — movidos MECANICAMENTE de
   AgentCommandCenter.tsx (MOVER COMO ESTÁ, zero reescrita).
[onda2/F7b] ChatTurn veio junto (os cards e o hook da ponte consomem). */
import { AgentClarificationQuestion } from '@/lib/agent/types';
import type { ThinkingLevel } from '@/lib/agent/thinkingLevels';

export interface ActiveToolCard {
  key: string;
  name: string;
  params: Record<string, any>;
  status: 'running' | 'success' | 'failed';
  result?: string;
  durationMs?: number;
}

export interface SubagentCard {
  key: string;
  role: string;
  task: string;
  status: 'running' | 'done' | 'failed';
  result?: string;
}

/* [onda2/F7b] ChatTurn movido MECANICAMENTE do AgentCommandCenter.tsx. */
/**
 * Um turno = uma interação completa, em ORDEM CRONOLÓGICA REAL:
 * pergunta do usuário → raciocínio → sub-agentes → ferramentas → resposta final.
 * A resposta fica sempre EMBAIXO do que a produziu (nunca mais em cima).
 */
export interface ChatTurn {
  id: string;
  userText: string;
  status: 'running' | 'done';
  thinkingSteps: string[];
  /** [t21] pensamento REAL do modelo neste turno — só provenance measured
   *  (c1): cada entrada é o que o provedor de fato devolveu, nunca sintético. */
  modelThoughts: { text: string; tokens?: number }[];
  /** [t21] nível de thinking ATIVO quando o turno começou (captura por
   *  turno: trocar nível vale para a PRÓXIMA mensagem, spec §6). */
  thinkingLevel: ThinkingLevel;
  thinkingTimeSec?: number;
  subagents: SubagentCard[];
  tools: ActiveToolCard[];
  finalMessage?: string;
  error?: string;
  clarification?: AgentClarificationQuestion & { gateKey?: string };
  /** [t24] plano proposto neste turno — o PlanCard fica ancorado aqui. */
  planId?: string;
  /** [t24] chip de aprovação (turno sintético pós-botão Aprovar). */
  approvalChip?: string;
  /** [t25/J6] snapshot pré-turno (evento onTurnSnapshot) — a âncora do botão. */
  revertSnapshotId?: string;
  /** [t25/c1] o turno mutou de VERDADE (mutação bem-sucedida contada em
   *  onToolEnd × MUTATING_TOOLS) — gate do botão "Reverter turno". */
  turnMutated?: boolean;
  /** [t25/J6] quando o turno foi revertido pelo usuário. */
  revertedAt?: number;
  /** [t25/c2] narração da reversão (chip honesto, molde approvalChip). */
  revertChip?: string;
  /** [t25/EX3] falha honesta da reversão (sem restauração vazia). */
  revertError?: string;
}
