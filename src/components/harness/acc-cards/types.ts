/* [onda2/F7a] tipos dos cards do ACC — movidos MECANICAMENTE de
   AgentCommandCenter.tsx (MOVER COMO ESTÁ, zero reescrita). */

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
