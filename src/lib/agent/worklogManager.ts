/**
 * GalaxyCut AI — Durable Worklog Manager (ChronoMem-backed session hierarchy)
 */

import { AgentWorklogSession } from './types';
// [t93] a poda dos snapshots: o localStorage do renderer não é um cofre
// (1.649 cópias medidas em 22/11). A lib é pura — a prova roda sem DOM.
import { podarSnapshots } from './snapshotPrune';

// [t25] ids de snapshot ÚNICOS: `snap_${Date.now()}` colidia quando duas
// mutações caíam no MESMO milissegundo (a prova verify-turn-revert pegou 3
// colisões seguidas em execução rápida — a foto posterior sobrescrevia a
// anterior no localStorage, perda silenciosa de história). Contador
// monotônico por processo + timestamp mantém a ordenação e mata a colisão.
let snapshotSeq = 0;

export class WorklogManager {
  private currentSession: AgentWorklogSession | null = null;
  private readonly storagePrefix = 'galaxycut_agent_worklogs_';

  public startNewSession(goal: string): AgentWorklogSession {
    const sessionId = `session_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
    this.currentSession = {
      sessionId,
      createdAt: Date.now(),
      goal,
      roughPlan: '',
      decisions: [],
      pendingTasks: [],
      snapshots: [],
    };
    this.persist();
    return this.currentSession;
  }

  public getCurrentSession(): AgentWorklogSession | null {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return this.currentSession;
    if (!this.currentSession) {
      try {
        const lastSessionId = localStorage.getItem('galaxycut_agent_active_session');
        if (lastSessionId) {
          const raw = localStorage.getItem(`${this.storagePrefix}${lastSessionId}`);
          if (raw) {
            this.currentSession = JSON.parse(raw);
          }
        }
      } catch {
        this.currentSession = null;
      }
    }
    return this.currentSession;
  }

  public updateGoal(goal: string): void {
    if (!this.currentSession) this.startNewSession(goal);
    else this.currentSession.goal = goal;
    this.persist();
  }

  public updateRoughPlan(planMarkdown: string): void {
    if (!this.currentSession) this.startNewSession('Edição autônoma');
    if (this.currentSession) {
      this.currentSession.roughPlan = planMarkdown;
      this.persist();
    }
  }

  public logDecision(toolCalled: string, reason: string): void {
    if (!this.currentSession) this.startNewSession('Edição autônoma');
    if (this.currentSession) {
      this.currentSession.decisions.push({
        timestamp: Date.now(),
        toolCalled,
        reason,
      });
      this.persist();
    }
  }

  public updateTasks(tasks: { id: string; title: string; completed: boolean }[]): void {
    if (!this.currentSession) this.startNewSession('Edição autônoma');
    if (this.currentSession) {
      this.currentSession.pendingTasks = tasks;
      this.persist();
    }
  }

  public saveSnapshot(stepName: string, timelineData: any): string {
    if (!this.currentSession) this.startNewSession('Edição autônoma');
    snapshotSeq += 1;
    const snapshotId = `snap_${Date.now()}_${snapshotSeq}`;
    const serialized = JSON.stringify(timelineData);
    
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(`galaxycut_snapshot_${snapshotId}`, serialized);
        // [t93] MEDIDO: 1.649 snapshots acumulados no localStorage (de 1.693
        // chaves) — cada um é a timeline inteira em JSON. O navegador engasga
        // e o espaço acaba. A poda leva o que é velho.
        podarSnapshots(localStorage);
      } catch {
        /* noop */
      }
    }
    
    if (this.currentSession) {
      this.currentSession.snapshots.push({
        snapshotId,
        stepName,
        timestamp: Date.now(),
        timelineDataHash: `${serialized.length}_bytes`,
      });
      this.persist();
    }
    return snapshotId;
  }

  public getSnapshotData(snapshotId: string): any | null {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(`galaxycut_snapshot_${snapshotId}`);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  public getMarkdownSummary(): string {
    const s = this.getCurrentSession();
    if (!s) return 'Nenhuma sessão ativa.';
    
    let md = `# Worklog da Sessão: ${s.sessionId}\n\n`;
    md += `## 🎯 Objetivo Principal\n${s.goal}\n\n`;
    
    if (s.roughPlan) {
      md += `## 📋 Planejamento de Edição\n${s.roughPlan}\n\n`;
    }
    
    md += `## ✅ Tarefas\n`;
    s.pendingTasks.forEach((t) => {
      md += `- [${t.completed ? 'x' : ' '}] ${t.title}\n`;
    });
    md += `\n`;

    md += `## 🧠 Registro de Decisões Criativas\n`;
    s.decisions.forEach((d) => {
      md += `- [${new Date(d.timestamp).toLocaleTimeString()}] **${d.toolCalled}**: ${d.reason}\n`;
    });
    
    return md;
  }

  private persist(): void {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
      if (this.currentSession) {
        localStorage.setItem('galaxycut_agent_active_session', this.currentSession.sessionId);
        localStorage.setItem(
          `${this.storagePrefix}${this.currentSession.sessionId}`,
          JSON.stringify(this.currentSession)
        );
      }
    } catch {
      /* noop */
    }
  }
}

export const worklogManager = new WorklogManager();
