/**
 * GalaxyCut AI — Executor de ferramentas REAL.
 *
 * Mapeia cada tool do registry para uma implementação de verdade:
 * mutações na timeline, worklogs, snapshots, delegação, clarificação.
 * Ferramentas que dependem de decodificação de mídia indisponível no
 * ambiente retornam erro HONESTO (o agente nunca mente para o usuário).
 */

import { worklogManager } from './worklogManager';
import { GALAXYCUT_AI_TOOLS } from './toolsRegistry';
import { subAgentRouter } from './subAgentRouter';
import { SubAgentRole } from './types';

/* ------------------------------------------------------------------ */
/* Tipos                                                               */
/* ------------------------------------------------------------------ */

export interface TimelineClipLite {
  id: string;
  name: string;
  trackIndex: number;
  startSec: number;
  durationSec: number;
  speed?: number;
  zoomPct?: number;
  tsxCode?: string;
  notes?: string;
  [k: string]: any;
}

export interface ToolExecutionContext {
  /** Snapshot imutável dos clipes atuais. */
  getClips: () => TimelineClipLite[];
  /** Aplica uma nova lista completa de clipes. */
  setClips: (clips: TimelineClipLite[]) => void;
  /** Log visível no terminal da sessão. */
  log: (line: string) => void;
  /** Renderiza uma pergunta de clarificação no chat. */
  askClarification: (question: {
    question: string;
    options: { label: string; value: string }[];
    allowCustom: boolean;
  }) => void;
  /** Abre o hub de exportação. */
  openExport: () => void;
  /** Envia código TSX gerado para o estúdio Remotion. */
  setRemotionCode: (code: string) => void;
  /** Executa um sub-agente (injetado pelo agentRuntime). */
  runSubAgent?: (role: SubAgentRole, task: string, context: string) => Promise<string>;
}

export interface ToolExecutionResult {
  ok: boolean;
  summary: string;
  data?: unknown;
}

export type ToolExecutor = (toolName: string, params: Record<string, any>) => Promise<ToolExecutionResult>;

/* ------------------------------------------------------------------ */
/* Fábrica                                                             */
/* ------------------------------------------------------------------ */

export function createToolExecutor(ctx: ToolExecutionContext): ToolExecutor {
  return async function executeTool(toolName: string, params: Record<string, any>): Promise<ToolExecutionResult> {
    const known = GALAXYCUT_AI_TOOLS.find((t) => t.name === toolName);
    if (!known) {
      return { ok: false, summary: `Ferramenta desconhecida: ${toolName}. Use apenas as ferramentas da lista.` };
    }

    ctx.log(`> ${toolName} ${JSON.stringify(params).slice(0, 160)}`);

    try {
      switch (toolName) {
        /* ---------------- Timeline: decupagem ---------------- */
        case 'timeline_split_clip':
          return splitClip(ctx, params);
        case 'timeline_reorder_clips':
          return reorderClips(ctx, params);
        case 'timeline_remove_silences':
          return mediaAnalysisRequired(
            'análise de silêncio (decodificação de áudio)',
            'O usuário pode cortar manualmente via timeline_split_clip com os timestamps certos.'
          );
        case 'timeline_remove_fillers':
          return mediaAnalysisRequired(
            'remoção de fillers (transcrição + análise de áudio)',
            'Solicite os timestamps exatos ao usuário ou use timeline_split_clip manualmente.'
          );
        case 'timeline_apply_pacing_curve':
        case 'timeline_apply_speed_ramping':
          return applySpeed(ctx, params);

        /* ---------------- Sub-agentes ---------------- */
        case 'subagent_delegate_task':
          return delegateTask(ctx, params);
        case 'system_run_command':
          return {
            ok: false,
            summary:
              'Execução de comandos do sistema não está disponível neste ambiente (browser). No app desktop com Electron, use o Terminal CLI integrado.',
          };

        /* ---------------- Animação em código ---------------- */
        case 'code_generate_motion_graphic':
        case 'code_generate_kinetic_typography':
        case 'code_generate_animated_chart':
        case 'code_generate_map_route':
          return delegateTask(ctx, {
            role: 'motion_graphics_coder',
            task: `${toolName} com os parâmetros: ${JSON.stringify(params)}. Gere um componente React/TSX Remotion completo (export default, interpolations com clamp, spring com fps de useVideoConfig). Retorne APENAS o código TSX.`,
            context: '',
            expected_output_format: 'tsx',
          });
        case 'code_inspect_animation_frame':
          return {
            ok: false,
            summary:
              'Inspeção frame a frame requer render ativo do estúdio Remotion. Use o preview do Remotion TSX para validar.',
          };
        case 'code_inject_to_timeline_track':
          return injectCode(ctx, params);

        /* ---------------- Visão ---------------- */
        case 'visual_inspect_frame':
        case 'visual_apply_smart_blur':
        case 'visual_auto_reframe_vertical':
        case 'visual_insert_broll':
        case 'visual_add_overlay_sticker':
          return mediaAnalysisRequired(
            'análise visual dos frames (decodificação de vídeo)',
            'A pré-visualização manual está disponível no palco de preview.'
          );
        case 'visual_apply_punch_in':
          return applyPunchIn(ctx, params);
        case 'visual_apply_color_grading':
          return mediaAnalysisRequired('color grading (pipeline de render de vídeo)');

        /* ---------------- Áudio ---------------- */
        case 'audio_insert_sfx':
        case 'audio_add_background_music':
        case 'audio_apply_auto_ducking':
        case 'audio_separate_stems':
        case 'audio_normalize_loudness':
        case 'audio_match_beat_to_cuts':
          return mediaAnalysisRequired(
            'processamento de áudio (decodificação e análise do sinal)',
            'As faixas A1/A2 da timeline aceitam anotações manuais de ducking/SFX.'
          );

        /* ---------------- Legendas ---------------- */
        case 'subtitle_generate_word_sync':
          return delegateTask(ctx, {
            role: 'audio_transcriber',
            task: `Gerar alinhamento palavra por palavra do áudio do projeto. Retorne JSON {words:[{w,start,end}]}. Se não houver mídia/transcrição disponível, informe honestamente.`,
            context: JSON.stringify({ clips: summarizeClips(ctx) }),
            expected_output_format: 'json',
          });
        case 'subtitle_apply_preset':
        case 'subtitle_highlight_keywords':
        case 'subtitle_insert_retention_emojis':
          return subtitleNotImplemented(toolName);

        /* ---------------- Style DNA ---------------- */
        case 'style_apply_dna_to_timeline':
          return applyStyleNotes(ctx, params);
        case 'style_extract_from_finished_video':
        case 'style_export_user_project_dna':
          return {
            ok: false,
            summary:
              'Extração de Style DNA requer análise do vídeo de referência (mídia + visão). Disponível no app desktop com mídia importada.',
          };

        /* ---------------- Mídia ---------------- */
        case 'media_download_from_url':
        case 'media_search_stock_assets':
        case 'media_import_local_folder':
          return {
            ok: false,
            summary:
              'Download/importação de mídia não está disponível nesta sessão do harness web. Importe os arquivos pelo launcher do projeto (Nova Edição) ou pelo app desktop.',
          };

        /* ---------------- Memória ---------------- */
        case 'memory_write_worklog':
          worklogManager.logDecision(params.tool || 'session', params.note || params.content || '');
          return { ok: true, summary: 'Worklog atualizado.' };
        case 'memory_read_worklog':
          return { ok: true, summary: 'Worklog lido.', data: worklogManager.getMarkdownSummary() };
        case 'memory_save_timeline_snapshot':
          return saveSnapshot(ctx, params);
        case 'memory_rollback_to_snapshot':
          return rollbackSnapshot(ctx, params);

        /* ---------------- Marketing ---------------- */
        case 'marketing_generate_thumbnail_package':
        case 'marketing_generate_youtube_metadata':
          return delegateTask(ctx, {
            role: 'research_script',
            task: `${toolName}: ${JSON.stringify(params)}. Produza o pacote solicitado (títulos, descrição, tags ou ideias de thumbnail) em PT-BR.`,
            context: '',
            expected_output_format: 'text',
          });

        /* ---------------- Sessão ---------------- */
        case 'session_ask_clarification':
          ctx.askClarification({
            question: params.question || 'Pode detalhar?',
            options: Array.isArray(params.options)
              ? params.options.map((o: any, i: number) =>
                  typeof o === 'string' ? { label: o, value: o } : { label: o.label || `Opção ${i + 1}`, value: o.value || o.label }
                )
              : [],
            allowCustom: params.allow_custom_text !== false,
          });
          return { ok: true, summary: 'Pergunta enviada ao usuário. Aguarde a resposta.' };
        case 'session_request_human_review':
          ctx.askClarification({
            question: params.aspect || 'Revise a edição atual antes de eu continuar. Aprova?',
            options: [
              { label: 'Aprovado, continuar', value: 'approved' },
              { label: 'Precisa de ajustes', value: 'needs_changes' },
            ],
            allowCustom: true,
          });
          return { ok: true, summary: 'Revisão humana solicitada.' };
        case 'session_finish_and_render':
          ctx.openExport();
          return { ok: true, summary: 'Hub de exportação aberto para o usuário configurar o render.' };

        default:
          return { ok: false, summary: `Ferramenta ${toolName} reconhecida, mas sem implementação neste ambiente.` };
      }
    } catch (e: any) {
      return { ok: false, summary: `Erro ao executar ${toolName}: ${e?.message || e}` };
    }
  };
}

/* ------------------------------------------------------------------ */
/* Implementações                                                      */
/* ------------------------------------------------------------------ */

function summarizeClips(ctx: ToolExecutionContext) {
  return ctx.getClips().map((c) => ({
    id: c.id,
    name: c.name,
    track: c.trackIndex,
    startSec: c.startSec,
    durationSec: c.durationSec,
  }));
}

function splitClip(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const clips = [...ctx.getClips()];
  const idx = clips.findIndex((c) => c.id === params.clip_id);
  if (idx < 0) return { ok: false, summary: `Clipe ${params.clip_id} não encontrado.` };

  const clip = clips[idx];
  const t = Number(params.timestamp) - clip.startSec; // offset dentro do clipe
  if (!(t > 0) || t >= clip.durationSec) {
    return { ok: false, summary: `Timestamp ${params.timestamp}s fora do clipe ${clip.id} (${clip.startSec}s–${clip.startSec + clip.durationSec}s).` };
  }

  const first = { ...clip, durationSec: t };
  const second = {
    ...clip,
    id: `${clip.id}_b${Date.now().toString(36).slice(-4)}`,
    name: `${clip.name} (2)`,
    startSec: clip.startSec + t,
    durationSec: clip.durationSec - t,
  };
  clips.splice(idx, 1, first, second);
  ctx.setClips(clips);
  worklogManager.logDecision('timeline_split_clip', params.reason || `Corte em ${params.timestamp}s`);

  return {
    ok: true,
    summary: `Clipe ${clip.id} dividido em ${params.timestamp}s.`,
    data: { newClipIds: [first.id, second.id] },
  };
}

function reorderClips(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const order: string[] = params.clip_ids_in_order || params.order || [];
  if (!Array.isArray(order) || order.length === 0) {
    return { ok: false, summary: 'Informe clip_ids_in_order (array de ids na nova ordem).' };
  }
  const clips = [...ctx.getClips()];
  const byId = new Map(clips.map((c) => [c.id, c]));

  // re-arruma track 0 (ou todos os clipes mencionados) sequencialmente
  let cursor = 0;
  for (const c of clips) {
    if (!order.includes(c.id)) continue;
    cursor = Math.max(cursor, c.startSec);
  }
  cursor = clips
    .filter((c) => order.includes(c.id))
    .reduce((acc, c) => Math.max(acc, c.startSec), 0);
  // simplificação: reordena no bloco dos clipes mencionados
  const mentioned = order.map((id) => byId.get(id)).filter(Boolean) as TimelineClipLite[];
  let start = Math.min(...mentioned.map((c) => c.startSec));
  const others = clips.filter((c) => !order.includes(c.id));

  const reordered = mentioned.map((c) => {
    const nc = { ...c, startSec: start };
    start += c.durationSec;
    return nc;
  });

  ctx.setClips([...others, ...reordered]);
  worklogManager.logDecision('timeline_reorder_clips', params.reason || 'Reordenação de clipes');

  return { ok: true, summary: `Ordem aplicada: ${order.join(' → ')}.` };
}

function applySpeed(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const clips = [...ctx.getClips()];
  const target = params.clip_id ? clips.filter((c) => c.id === params.clip_id) : clips.filter((c) => c.trackIndex === 0);
  if (target.length === 0) return { ok: false, summary: 'Nenhum clipe alvo encontrado.' };

  const speed = Number(params.speed || params.speed_factor || 1.5);
  for (const c of target) {
    c.speed = speed;
    c.durationSec = c.durationSec / speed;
  }
  ctx.setClips([...clips]);
  worklogManager.logDecision('timeline_apply_speed_ramping', `Speed ${speed}x em ${target.length} clipe(s)`);

  return { ok: true, summary: `Velocidade ${speed}x aplicada em ${target.length} clipe(s).` };
}

function applyPunchIn(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const clips = [...ctx.getClips()];
  const idx = clips.findIndex((c) => c.id === params.clip_id);
  if (idx < 0) return { ok: false, summary: `Clipe ${params.clip_id} não encontrado.` };

  const zoom = Number(params.zoom_pct || 108);
  clips[idx] = { ...clips[idx], zoomPct: zoom, notes: params.reason || `punch-in ${zoom}%` };
  ctx.setClips([...clips]);
  worklogManager.logDecision('visual_apply_punch_in', params.reason || `Punch-in ${zoom}%`);

  return { ok: true, summary: `Punch-in de ${zoom}% aplicado ao clipe ${params.clip_id}.` };
}

function injectCode(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const code: string | undefined = params.tsx_code || params.code;
  if (!code) return { ok: false, summary: 'Forneça tsx_code do componente Remotion.' };

  ctx.setRemotionCode(code);

  const track = Number(params.track_index ?? 1); // V2 = Remotion por padrão
  const duration = Number(params.duration_sec || 3);
  const clips = [...ctx.getClips()];
  const lastEnd = clips
    .filter((c) => c.trackIndex === track)
    .reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0);

  clips.push({
    id: `mg_${Date.now().toString(36).slice(-5)}`,
    name: params.name || 'Motion graphic TSX',
    trackIndex: track,
    startSec: lastEnd,
    durationSec: duration,
    tsxCode: code,
    color: 'bg-[#ede9fe] border-[#c4b5fd] text-[#5b21b6]',
  });
  ctx.setClips(clips);
  worklogManager.logDecision('code_inject_to_timeline_track', `Injetado em track ${track} (${duration}s)`);

  return {
    ok: true,
    summary: `Componente TSX aplicado ao estúdio Remotion e injetado na track ${track} (${duration}s).`,
  };
}

function applyStyleNotes(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const clips = ctx.getClips().map((c) => ({
    ...c,
    notes: params.notes ? `${c.notes || ''} | style: ${params.notes}` : c.notes,
  }));
  ctx.setClips(clips);
  worklogManager.logDecision('style_apply_dna_to_timeline', params.style_name || 'Style DNA aplicado');
  return { ok: true, summary: `Notas de estilo aplicadas a ${clips.length} clipes.` };
}

function saveSnapshot(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const snapId = worklogManager.saveSnapshot(params.step_name || 'snapshot do agente', ctx.getClips());
  return { ok: true, summary: `Snapshot salvo: ${snapId}.`, data: { snapshotId: snapId } };
}

function rollbackSnapshot(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const snapId = params.snapshot_id;
  if (!snapId) return { ok: false, summary: 'Informe snapshot_id.' };
  const data = worklogManager.getSnapshotData(snapId);
  if (!data) return { ok: false, summary: `Snapshot ${snapId} não encontrado.` };

  ctx.setClips(Array.isArray(data) ? data : []);
  worklogManager.logDecision('memory_rollback_to_snapshot', `Rollback para ${snapId}`);
  return { ok: true, summary: `Timeline restaurada do snapshot ${snapId}.` };
}

async function delegateTask(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const role = params.role || params.subagent_role as SubAgentRole | undefined;
  const task = params.task || params.prompt || params.objective;
  if (!role || !task) {
    return { ok: false, summary: 'Informe role (papel do sub-agente) e task (objetivo atômico).' };
  }

  const cfg = subAgentRouter.getConfig();
  const subCfg = cfg.delegatedSubAgents?.find((s) => s.role === role && s.enabled !== false);
  const usingDirector = !subCfg;

  try {
    if (!ctx.runSubAgent) {
      return { ok: false, summary: 'Runtime de sub-agentes não disponível nesta sessão.' };
    }
    const result = await ctx.runSubAgent(role, String(task), String(params.context || ''));
    worklogManager.logDecision('subagent_delegate_task', `Delegado para ${role}${usingDirector ? ' (executado pelo Diretor — sem modelo dedicado)' : ''}`);
    return {
      ok: true,
      summary: `Sub-agente ${role} respondeu${usingDirector ? ' (rodou no modelo principal)' : ''}.`,
      data: { result },
    };
  } catch (e: any) {
    return { ok: false, summary: `Falha ao delegar para ${role}: ${e?.message || e}` };
  }
}

function subtitleNotImplemented(toolName: string): ToolExecutionResult {
  return {
    ok: false,
    summary: `${toolName} requer mídia de áudio transcrita e o pipeline de queima de legendas, disponíveis no editor completo (app desktop). Neste harness, o resultado pode ser planejado, mas não aplicado.`,
  };
}

function mediaAnalysisRequired(what: string, hint?: string): ToolExecutionResult {
  return {
    ok: false,
    summary: `Não disponível neste ambiente: ${what}. ${hint || ''}`.trim(),
  };
}
