/* ------------------------------------------------------------------ */
/* [t33] exportFlow — o fluxo de export decidido no INÍCIO, executado  */
/* no FIM (decisão t31-B do Luke)                                      */
/* ------------------------------------------------------------------ */
/**
 * A peça que faltava no esqueleto: `autoExportOnFinish` + `exportSettings`
 * viviam no master config SEM leitor/escritor (dossiê t31 §5a). Esta lib
 * os alimenta de verdade: o briefing de export pergunta COMO exportar com
 * as specs REAIS do projeto na mesa, a resposta grava no master config
 * real, e o fim de turno bem-sucedido consulta o que foi gravado.
 *
 * Honestidade (EX2 da diretriz):
 * - specs ilegíveis → campo "—", a pergunta acontece do mesmo jeito;
 * - pasta default é sempre VERDADE por ambiente (última usada → desktop
 *   escolhe na hora via askExportDestination → web Downloads) — nunca
 *   caminho fantasma.
 */

import { AgentClarificationQuestion } from './types';
import { subAgentRouter } from './subAgentRouter';

// ---------- specs reais do projeto ----------

export interface ProjectExportSpecs {
  width?: number;
  height?: number;
  fps?: number;
  durationSec?: number;
  clipCount?: number;
}

export interface DescribedExportSpecs {
  resolution: string; // "1920×1080" ou "—"
  aspect: string; // "16:9" ou "—"
  fps: string; // "60" ou "—"
  duration: string; // "12:34" ou "—"
  clipCount: string; // "8 clipes" ou "—"
}

/** Aspect por tolerância — 16:9 serve pra 1920×1080, 9:16 pra 1080×1920… */
function aspectOf(w?: number, h?: number): string {
  if (!w || !h || w <= 0 || h <= 0) return '—';
  const r = w / h;
  const known: [string, number][] = [
    ['16:9', 16 / 9], ['9:16', 9 / 16], ['1:1', 1], ['4:5', 4 / 5],
    ['21:9', 21 / 9], ['4:3', 4 / 3], ['3:4', 3 / 4],
  ];
  for (const [label, ratio] of known) {
    if (Math.abs(r - ratio) / ratio < 0.02) return label;
  }
  return `${(r).toFixed(2)}:1`;
}

function fmtDuration(sec?: number): string {
  if (typeof sec !== 'number' || !isFinite(sec) || sec <= 0) return '—';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Deriva as specs REAIS para o texto da pergunta. Ilegível → "—" (honesto). */
export function describeProjectForExport(p: ProjectExportSpecs): DescribedExportSpecs {
  return {
    resolution:
      p.width && p.height && p.width > 0 && p.height > 0
        ? `${p.width}×${p.height}`
        : '—',
    aspect: aspectOf(p.width, p.height),
    fps: typeof p.fps === 'number' && p.fps > 0 ? String(Math.round(p.fps)) : '—',
    duration: fmtDuration(p.durationSec),
    clipCount:
      typeof p.clipCount === 'number' && p.clipCount > 0
        ? `${p.clipCount} ${p.clipCount === 1 ? 'clipe' : 'clipes'}`
        : '—',
  };
}

// ---------- a pergunta do briefing ----------

/**
 * A pergunta de export (injetada no fluxo quando há projeto carregado).
 * As specs reais entram no TEXTO — a usuária decide com a mesa posta.
 */
export function buildExportFlowQuestion(specs: DescribedExportSpecs): AgentClarificationQuestion {
  return {
    id: 'export_flow',
    question:
      `🎬 E o export? Vi o projeto: ${specs.resolution} (${specs.aspect}) · ` +
      `${specs.fps} fps · ${specs.duration} · ${specs.clipCount}. ` +
      'Como você quer exportar quando a edição terminar?',
    category: 'export',
    allowCustomText: false,
    options: [
      {
        id: 'export_manual',
        label: '🙋 Manual — eu decido no fim',
        description: 'Ao terminar, abre o diálogo de export com todas as opções (vídeo, GIF, foto, SRT, resolução/fps finos)',
        icon: '🙋',
        dataPayload: { export_flow: 'manual' },
      },
      {
        id: 'export_auto',
        label: '⚡ Auto — exporta sozinho ao terminar',
        description: 'Ao concluir a edição, exporta com o preset salvo e entrega na pasta padrão',
        icon: '⚡',
        dataPayload: { export_flow: 'auto' },
      },
      {
        id: 'export_skip',
        label: '🚫 Não exportar',
        description: 'Só a edição; o export fica por sua conta depois',
        icon: '🚫',
        dataPayload: { export_flow: 'skip' },
      },
    ],
  };
}

// ---------- decisão → master config real ----------

export type ExportFlowMode = 'manual' | 'auto' | 'skip';

export interface ExportFlowDecision {
  mode: ExportFlowMode;
  folderHint?: string; // pasta sugerida (livre, do usuário)
}

/** Valida o dataPayload da resposta. Inválido → null (pergunta de novo, não inventa). */
export function parseExportFlowAnswer(dataPayload?: Record<string, any>): ExportFlowDecision | null {
  const v = dataPayload?.export_flow;
  if (v === 'manual' || v === 'auto' || v === 'skip') {
    const folderHint =
      typeof dataPayload?.folder_hint === 'string' && dataPayload.folder_hint.trim()
        ? dataPayload.folder_hint.trim()
        : undefined;
    return { mode: v, folderHint };
  }
  return null;
}

/**
 * O alvo da gravação — injetável para o verify (padrão t32: contrato
 * testável em Node puro sem window/localStorage).
 */
export interface ExportFlowStore {
  /** Grava autoExportOnFinish no master config REAL (auto=true|false). */
  writeAutoExport(auto: boolean): void;
  /** Lê autoExportOnFinish do master config REAL. */
  readAutoExport(): boolean;
  readLastFolder(): string | null;
  writeLastFolder(path: string): void;
}

/** Store real: master config do subAgentRouter + lastUsed no localStorage. */
export function createBrowserExportFlowStore(): ExportFlowStore {
  const LAST_KEY = 'galaxycut_last_export_folder';
  const safeLS = (): Storage | null => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    } catch {
      /* bloqueado — segue sem pasta lembrada */
    }
    return null;
  };
  const router = () => {
    try {
      return subAgentRouter;
    } catch {
      return null; // SSR/Node puro: store real indisponível — honesto
    }
  };
  return {
    writeAutoExport(auto) {
      const r = router();
      if (!r) return; // sem router (Node puro): o verify usa store injetado
      r.updateConfig({ autoExportOnFinish: auto });
    },
    readAutoExport() {
      const r = router();
      return r ? r.getConfig().autoExportOnFinish === true : false;
    },
    readLastFolder() {
      return safeLS()?.getItem(LAST_KEY) ?? null;
    },
    writeLastFolder(path) {
      safeLS()?.setItem(LAST_KEY, path);
    },
  };
}

/**
 * Grava a decisão do briefing no config REAL. Retorna o que gravou —
 * o caller (runtime) usa pra confirmar ao usuário, e o verify usa pra
 * asserir o contrato.
 */
export function applyExportFlowDecision(
  decision: ExportFlowDecision,
  store: ExportFlowStore
): { autoExportOnFinish: boolean; rememberedFolder: boolean } {
  store.writeAutoExport(decision.mode === 'auto');
  let rememberedFolder = false;
  if (decision.folderHint) {
    store.writeLastFolder(decision.folderHint);
    rememberedFolder = true;
  }
  return { autoExportOnFinish: decision.mode === 'auto', rememberedFolder };
}

// ---------- pasta default: VERDADE por ambiente ----------

/**
 * O HINT de pasta default mostrado na pergunta/hub. Nunca inventa caminho:
 * - tem última usada → mostra ela;
 * - desktop sem última → "você escolhe na hora de exportar (salvo p/ próxima)";
 * - web → "pasta de Downloads do navegador".
 */
export function defaultExportFolderHint(isDesktop: boolean, lastFolder: string | null): string {
  if (lastFolder) return `última usada: ${lastFolder}`;
  if (isDesktop) return 'vou te pedir a pasta na hora do export (e guardo a escolha pra próxima)';
  return 'pasta de Downloads do navegador';
}

// ---------- resposta do card (label → modo, máquina) ----------

/**
 * A resposta do ClarificationCard chega como STRING (label da opção clicada
 * ou texto custom). Este parser é a MÁQUINA: mapeia label→modo sem depender
 * do LLM interpretar. Sem match → null (não grava, pergunta de novo).
 */
export function modeFromClarificationAnswer(answer: string): ExportFlowMode | null {
  const a = (answer || '').toLowerCase();
  if (!a.trim()) return null;
  if (a.includes('não exportar') || a.includes('nao exportar') || a.includes('skip')) return 'skip';
  if (a.includes('auto')) return 'auto';
  if (a.includes('manual')) return 'manual';
  return null;
}

// ---------- "já perguntei?" (uma vez por máquina, não por turno) ----------

const ASKED_KEY = 'galaxycut_export_flow_asked';

export function hasAskedExportFlow(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(ASKED_KEY) === '1';
    }
  } catch {
    /* storage bloqueado — comporta-se como "não perguntou" (pergunta de novo) */
  }
  return false;
}

export function markExportFlowAsked(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(ASKED_KEY, '1');
    }
  } catch {
    /* sem storage: pergunta de novo na próxima — honesto, não trava nada */
  }
}

/** Reset explícito (o usuário pode reabrir a pergunta pelo seletor de modo). */
export function resetExportFlowAsk(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(ASKED_KEY);
    }
  } catch {
    /* no-op honesto */
  }
}

// ---------- consulta do fim de turno ----------

/** O que o fim de turno precisa saber pra decidir o disparo. */
export interface ExportFlowState {
  autoExportOnFinish: boolean;
  lastFolder: string | null;
}

export function readExportFlowState(store: {
  readAutoExport(): boolean;
  readLastFolder(): string | null;
}): ExportFlowState {
  return {
    autoExportOnFinish: store.readAutoExport() === true,
    lastFolder: store.readLastFolder(),
  };
}
