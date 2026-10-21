/**
 * GalaxyCut AI — Executor de ferramentas REAL (v1.4.3).
 *
 * Mapeia cada tool do registry para uma implementação de verdade:
 * mutações na timeline, worklogs, snapshots, delegação, clarificação.
 *
 * Novo na v1.4.3:
 * - timeline_remove_silences REAL (WebAudio decodeAudioData + janelas RMS)
 * - pacing curve por segmentos (não é mais speed global às cegas)
 * - CONFIRMAÇÃO obrigatória para mutações destrutivas abrangentes
 *   (acelerar TODOS os clipes, cortar >20% da duração) — o agente pede
 *   session_ask_clarification primeiro e reexecuta com confirmed:true
 * - system_run_command e media_import executam de verdade no app desktop
 *   (ponte IPC com whitelist de binários)
 */

import { worklogManager } from './worklogManager';
import { GALAXYCUT_AI_TOOLS } from './toolsRegistry';
import { subAgentRouter } from './subAgentRouter';
import { SubAgentRole } from './types';
// [t24/P0] PLAN MODE — read-only no NÍVEL DA TOOL: mutantes bloqueadas
// fora de plano aprovado; desvio exige justificativa (EX 3 da diretriz).
import { planMode } from './planMode';
// [t32] validação real do preset de export contra o motor (mesma fonte do t29)
import { mapExportPreset, type ExportPresetCodec } from '../editor/exportPresetMap';
import {
  LauncherMediaItem,
  analyzeSilences,
  getRegisteredFile,
  probeMediaFile,
  AudioSegment,
} from './mediaFile';
// [t36] STOCK DE BANDEJA — o ouro do editor (stockClient: busca com
// relevância + PT→EN + tolerância por fonte; download com timeout) ligado
// à IA. Lib PURA (zero imports próprios — Node-safe para as provas).
import {
  StockItem,
  searchStock,
  downloadStockFile,
  resolveIaFile,
} from '../editor/stockClient';
// [t34] lib pura das tools visuais: efeitos/transições/animações/preset de
// legenda derivados VIVOS dos catálogos do motor (editor/types read-only).
import {
  applyClipEffect,
  applyTimelineTransition,
  applyCaptionPreset,
} from './visualTools';
// [t38] status REAL dos modelos locais — lib pura com fontes INJETÁDAS;
// o adaptador abaixo liga localStorage/fetchProviderModels/subAgentRouter.
import { buildLocalModelsStatus, type LocalModelsInputs } from './localModelsStatus';
import { fetchProviderModels } from './providers';
// [t43] motion graphics: spec derivado do TSX/params — o clipe de código
// ganha desenho REAL na preview e no export (codeLayer, função pura).
import { parseCodeLayerSpec, type CodeLayerSpec } from '../editor/codeLayer';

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
  mediaUrl?: string;
  // [t34] campos visuais que o Clip REAL tem e o render lê — a tool escreve
  // aqui, a ponte t32 (toEditorClip, estendida na t34) carrega pro motor:
  // effects (applyPostEffects), transitionIn (activeTransition), animation
  // (drawTextLayer/drawFrame), text+isCaption (trilha de legendas).
  effects?: import('../editor/types').ClipEffect[];
  transitionIn?: import('../editor/types').Transition;
  animation?: import('../editor/types').ClipAnimation;
  text?: import('../editor/types').TextProps;
  isCaption?: boolean;
  /** [t43] spec do motion graphic (codeLayer) — desenhado na preview e no export */
  code?: CodeLayerSpec;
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
    /** quando presente, resposta SIM do usuário aprova o gate correspondente */
    gateKey?: string;
  }) => void;
  /** Abre o hub de exportação. */
  openExport: () => void;
  /** Envia código TSX gerado para o estúdio Remotion. */
  setRemotionCode: (code: string) => void;
  /** Executa um sub-agente (injetado pelo agentRuntime). */
  runSubAgent?: (role: SubAgentRole, task: string, context: string) => Promise<string>;
  /** Biblioteca de mídia do projeto (v1.4.3). */
  getMediaLibrary?: () => LauncherMediaItem[];
  /** Adiciona mídias à biblioteca do projeto (v1.4.3). */
  addMedia?: (items: LauncherMediaItem[]) => void;
  /** Move o playhead (v1.4.3). */
  seekTo?: (sec: number) => void;
  /** Estado do playback (v1.4.3). */
  getActiveMediaInfo?: () => { currentTimeSec: number; isPlaying: boolean; activeClipId: string | null };
}

export interface ToolExecutionResult {
  ok: boolean;
  summary: string;
  data?: unknown;
}

export type ToolExecutor = (toolName: string, params: Record<string, any>) => Promise<ToolExecutionResult>;

/* ------------------------------------------------------------------ */
/* Aprovações de gate por sessão (o usuário respondeu SIM num card)     */
/* ------------------------------------------------------------------ */

/**
 * Registro de gates aprovados pelo usuário via card de confirmação.
 * Chave = ferramenta + essência dos parâmetros; TTL de 5 minutos —
 * se o usuário aprovou "remover silêncios (26%)", a reexecução
 * seguinte da MESMA operação passa sem nova pergunta.
 */
const GATE_TTL_MS = 5 * 60 * 1000;
const gateApprovals = new Map<string, number>();
/** gates que bloquearam recentemente (tool geral) — para aprovação contextual. */
const recentGates: { tool: string; at: number }[] = [];

export function approveGate(key: string): void {
  gateApprovals.set(key, Date.now());
}

/**
 * Aprova TODOS os gates que bloquearam recentemente (por OPERAÇÃO, não por
 * parâmetros exatos — o LLM pode reexecutar com threshold ligeiramente
 * diferente e isso não deve trancar o usuário em loop de confirmação).
 */
export function approveRecentGates(): void {
  const now = Date.now();
  for (const g of recentGates) {
    if (now - g.at <= GATE_TTL_MS) gateApprovals.set('op:' + g.tool, now);
  }
  recentGates.length = 0;
}

function rememberGate(tool: string): void {
  recentGates.push({ tool, at: Date.now() });
  if (recentGates.length > 6) recentGates.shift();
}

export function isGateApproved(key: string, tool?: string): boolean {
  const now = Date.now();
  // aprovação por operação (ex.: "remover silêncios" aprovado pelo usuário)
  if (tool) {
    const tOp = gateApprovals.get('op:' + tool);
    if (tOp && now - tOp <= GATE_TTL_MS) return true;
  }
  const t = gateApprovals.get(key);
  if (!t) return false;
  if (now - t > GATE_TTL_MS) {
    gateApprovals.delete(key);
    return false;
  }
  return true;
}

/** chave estável de uma operação de gate (ferramenta + parâmetros essenciais). */
function gateKeyOf(tool: string, params: Record<string, any>): string {
  const essence: Record<string, any> = {};
  for (const k of ['threshold_db', 'min_silence_duration', 'padding_ms', 'speed', 'segments']) {
    if (params[k] !== undefined) essence[k] = params[k];
  }
  return tool + ':' + JSON.stringify(essence);
}

/** Resposta do usuário parece uma aprovação? (label/texto positivo) */
export function looksLikeApproval(text: string): boolean {
  const t = (text || '').toLowerCase().trim();
  return /^(sim|yes|ok|confirm|aprov|pode prosseg|prosseg|aceler|aplicar|vai|beleza|manda|com certeza|claro)/.test(t) || /^sim[,.\s]/.test(t);
}

/* ------------------------------------------------------------------ */
/* Ponte desktop (Electron) — comandos e diálogos                      */
/* ------------------------------------------------------------------ */

interface DesktopBridge {
  isDesktop: boolean;
  runCommand?: (cmd: string, args: string[], opts?: { cwd?: string; timeoutMs?: number }) => Promise<{ code: number; stdout: string; stderr: string; error?: string }>;
  pickMediaFiles?: () => Promise<{ canceled: boolean; files: { path: string; name: string; size: number }[] }>;
  readFileAsBase64?: (path: string) => Promise<string>;
}

function desktopBridge(): DesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const b = (window as any).galaxyDesktop;
  return b && b.isDesktop ? (b as DesktopBridge) : null;
}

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

    // [t24/P0] PLAN MODE — o gate da máquina de estados, NO NÍVEL DA TOOL:
    // mutantes bloqueadas em planning/proposed (read-only de verdade, não
    // sugestão de prompt); em executing, passo corrente liberado e desvio
    // exige deviation_reason (EX 3). Leitura/análise/diálogo: livres (EX 1).
    const planGate = planMode.checkToolGate(toolName, params);
    if (planGate) return planGate;

    // [t24] execução contra plano: snapshot automático ANTES de cada mutação
    // (o insumo J7 da reversão parcial do t25 nasce aqui, por passo) e
    // registro do desvio quando houver. Fora de execução aprovada → null.
    const mutationInfo = planMode.notifyMutationStart(toolName, params);
    if (mutationInfo) {
      const snapId = worklogManager.saveSnapshot(mutationInfo.snapshotName, ctx.getClips());
      // [t25/J7] o passo que mutou CARREGA seu próprio "desfazer" — o
      // PlanCard oferta o revert por passo a partir deste anexo.
      planMode.attachStepSnapshot(mutationInfo.stepN, snapId);
      ctx.log(`[plano] snapshot ${snapId} salvo antes do passo${mutationInfo.deviation ? ' (desvio registrado)' : ''}`);
    }

    try {
      const result = await dispatchTool(ctx, toolName, params);
      // [t24] fecha o passo do plano (feito/desviado/falhou) — a falha vira
      // parada honesta J5 no runtime via consumeFatalFailure().
      planMode.notifyMutationResult(toolName, result.ok, result.summary);
      return result;
    } catch (e: any) {
      const summary = `Erro ao executar ${toolName}: ${e?.message || e}`;
      planMode.notifyMutationResult(toolName, false, summary);
      return { ok: false, summary };
    }
  };
}

/** [t24] O switch original de despacho — puro, sem noção de plano. */
async function dispatchTool(ctx: ToolExecutionContext, toolName: string, params: Record<string, any>): Promise<ToolExecutionResult> {
  switch (toolName) {
        /* ---------------- Timeline: decupagem ---------------- */
        case 'timeline_split_clip':
          return splitClip(ctx, params);
        case 'timeline_reorder_clips':
          return reorderClips(ctx, params);
        case 'timeline_remove_silences':
          return removeSilences(ctx, params);
        case 'timeline_remove_fillers':
          return {
            ok: false,
            summary:
              'Remoção de fillers depende de transcrição palavra por palavra. Rode subtitle_generate_word_sync primeiro; com o alinhamento em mãos, aplique timeline_split_clip nos trechos de filler.',
          };
        case 'timeline_apply_pacing_curve':
        case 'timeline_apply_speed_ramping':
          return applySpeed(ctx, params);

        /* ---------------- Sub-agentes ---------------- */
        case 'subagent_delegate_task':
          return delegateTask(ctx, params);
        case 'system_run_command':
          return runSystemCommand(ctx, params);

        /* ---------------- Modelos locais [t38] ---------------- */
        case 'local_models_status':
          return localModelsStatus();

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
            'O preview do stage reproduz a mídia real: posicione o playhead no ponto desejado (seekTo) e inspecione manualmente.'
          );
        case 'visual_apply_punch_in':
          return applyPunchIn(ctx, params);
        case 'visual_apply_color_grading':
          return mediaAnalysisRequired('color grading (pipeline de render de vídeo)');
        case 'visual_apply_effect':
          return runVisualTool(ctx, 'visual_apply_effect', applyClipEffect, params);
        case 'timeline_apply_transition':
          return runVisualTool(ctx, 'timeline_apply_transition', applyTimelineTransition, params);

        /* ---------------- Áudio ---------------- */
        case 'audio_insert_sfx':
        case 'audio_add_background_music':
        case 'audio_apply_auto_ducking':
        case 'audio_separate_stems':
        case 'audio_normalize_loudness':
        case 'audio_match_beat_to_cuts':
          return mediaAnalysisRequired(
            'processamento/render de áudio (mixagem real)',
            'As faixas A1/A2 da timeline aceitam anotações de ducking/SFX; a mixagem final acontece no export do app desktop.'
          );

        /* ---------------- Legendas ---------------- */
        case 'subtitle_generate_word_sync':
          return generateWordSync(ctx, params);
        // [t34] subtitle_apply_preset é REAL agora: cria clipes de legenda a
        // partir de segments, restyla os existentes da T1 ou desliga com
        // 'none' — o estilo visual vive no Clip.text (TextProps) e o render
        // desenha (drawTextLayer). As outras duas seguem honest-fail.
        case 'subtitle_apply_preset':
          return runVisualTool(ctx, 'subtitle_apply_preset', applyCaptionPreset, params);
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
        // [t36] STOCK DE BANDEJA: busca e download REAIS no stockClient do
        // editor — a etiqueta de direitos (criador + licença) viaja com o
        // asset da busca até o clipe. O caminho antigo honest-fail (que
        // sugeria o ytgrap demolido na t31-A) MORREU aqui.
        case 'media_download_from_url':
          return downloadStockAsset(ctx, params);
        case 'media_search_stock_assets':
          return searchStockAssets(ctx, params);
        case 'media_import_local_folder':
          return importLocalMedia(ctx, params);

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
        case 'plan_propose':
          // [t24/P0] a máquina começa aqui: valida contra o registry,
          // escreve o roughPlan vivo (plan.md da aba Memória) e trava o
          // turno no gate Aprovar/Editar/Rejeitar (card renderizado pela UI
          // via subscribe no planMode).
          return planMode.propose(params);
        case 'session_ask_clarification':
          ctx.askClarification({
            question: params.question || 'Pode detalhar?',
            options: Array.isArray(params.options)
              ? params.options.map((o: any, i: number) =>
                  typeof o === 'string' ? { label: o, value: o } : { label: o.label || `Opção ${i + 1}`, value: o.value || o.label }
                )
              : [],
            allowCustom: params.allow_custom_text !== false,
            gateKey: typeof params.gate_key === 'string' ? params.gate_key : undefined,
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
        case 'session_finish_and_render': {
          // [t32] params são validados contra o MOTOR REAL — pedir o que não existe
          // devolve honest-fail com o motivo verbatim (J11), não abre nada.
          const p = (params || {}) as Record<string, any>;
          const preset = mapExportPreset({
            resolution: (p.resolution || '1080p') as any,
            fps: Number(p.fps || 30),
            codec: (p.codec || 'h264') as ExportPresetCodec,
            bitrateMbps: p.bitrate_mbps != null ? Number(p.bitrate_mbps) : undefined,
          });
          // (t32-fix) `=== false` explícito: a prova t24 compila esta cadeia SEM
          // --strict, e sem strict o TS não estreia a união por negação (!supported).
          if (preset.supported === false) {
            return {
              ok: false,
              summary: `Preset de export recusado pelo motor: ${preset.motivo} Sugira ao usuário um dos presets reais (H.264/WebM/MKV/WAV · 24/30/60fps).`,
            };
          }
          ctx.openExport();
          return {
            ok: true,
            summary: `Hub de exportação aberto com a timeline do agente sincronizada no motor (ponte t32). Preset validado: ${preset.kind === 'audio' ? 'WAV (áudio)' : preset.format.toUpperCase()} · ${preset.shortSide}p · ${preset.fps}fps — o usuário escolhe o destino no diálogo.`,
          };
        }

        default:
          return { ok: false, summary: `Ferramenta ${toolName} reconhecida, mas sem implementação neste ambiente.` };
      }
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
    speed: c.speed,
  }));
}

/** Resumo da duração total atual da timeline. */
function totalTimelineDuration(ctx: ToolExecutionContext): number {
  return ctx.getClips().reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0);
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

  const mentioned = order.map((id) => byId.get(id)).filter(Boolean) as TimelineClipLite[];
  if (mentioned.length !== order.length) {
    return { ok: false, summary: 'Um ou mais ids de clipe não existem na timeline.' };
  }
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

/**
 * Remoção de silêncios REAL: decodifica o áudio do arquivo original
 * (WebAudio) e reconstrói o clipe mantendo apenas os segmentos de fala.
 */
async function removeSilences(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const clips = ctx.getClips();
  const target =
    (params.clip_id && clips.find((c) => c.id === params.clip_id)) ||
    clips.find((c) => c.trackIndex === 0 && c.mediaUrl) ||
    clips.find((c) => c.trackIndex === 0);

  if (!target) {
    return { ok: false, summary: 'Nenhum clipe de vídeo na timeline para analisar. Importe mídia primeiro (aba Mídia ou launcher).' };
  }
  if (!target.mediaUrl) {
    return {
      ok: false,
      summary:
        'O clipe não tem arquivo de mídia associado nesta sessão (timeline estrutural). Importe o arquivo pela aba Mídia para eu poder decodificar o áudio.',
    };
  }

  const file = getRegisteredFile(target.mediaUrl);
  if (!file) {
    return {
      ok: false,
      summary: 'O arquivo original desta mídia não está mais em memória (sessão recarregada). Reimporte pela aba Mídia.',
    };
  }

  ctx.log(`decodificando áudio de "${file.name}" (${(file.size / 1024 / 1024).toFixed(1)} MB)…`);
  const analysis = await analyzeSilences(file, {
    thresholdDb: Number(params.threshold_db ?? -32),
    minSilenceSec: Number(params.min_silence_duration ?? 0.35),
    paddingSec: Number(params.padding_ms ?? 80) / 1000,
  });

  if (!analysis.ok) {
    return { ok: false, summary: `Análise de áudio falhou: ${analysis.error}` };
  }

  const speechSegments = analysis.segments.filter((s: AudioSegment) => s.speech);
  if (speechSegments.length === 0) {
    return { ok: false, summary: 'Nenhuma fala detectada no arquivo (tudo é silêncio abaixo do threshold). Nada foi alterado.' };
  }

  const removedSec = analysis.durationSec - speechSegments.reduce((a, s) => a + (s.end - s.start), 0);
  const removedPct = (removedSec / analysis.durationSec) * 100;

  // mutação destrutiva abrangente exige confirmação explícita
  if (removedPct > 20 && params.confirmed !== true) {
    const gk = gateKeyOf('timeline_remove_silences', params);
    // [t24/COND 2] o plano aprovado satisfaz o gate — ancorado nos
    // parâmetros E na estimativa aprovadas; divergência material RE-ARMA
    // (plano aprovado não é cheque em branco de parâmetro).
    const planGate = planMode.consumesPlanGate(
      'timeline_remove_silences',
      {
        threshold_db: Number(params.threshold_db ?? -32),
        min_silence_duration: Number(params.min_silence_duration ?? 0.35),
        padding_ms: Number(params.padding_ms ?? 80),
      },
      removedPct
    );
    if (planGate.ok) {
      ctx.log(`gate satisfeito pelo plano aprovado (passo ${planGate.stepN}) — remoção real ${removedPct.toFixed(0)}%`);
      worklogManager.logDecision(
        'timeline_remove_silences',
        `gate broad-mutation satisfeito pelo plano aprovado (passo ${planGate.stepN}); remoção real ${removedPct.toFixed(0)}%${Number.isFinite(Number(planGate.approvedPct)) ? ` (estimativa aprovada ~${planGate.approvedPct}%)` : ''}`
      );
    } else if (planGate.reason === 'divergence') {
      return {
        ok: false,
        summary: `RE-ARMADO — divergência material do que foi aprovado no plano: a estimativa aprovada era ~${planGate.approvedPct ?? '?'}%, a análise real encontrou ${removedPct.toFixed(0)}% (${removedSec.toFixed(1)}s de ${analysis.durationSec.toFixed(1)}s). O gate volta a exigir confirmação explícita: pergunte ao usuário com session_ask_clarification (gate_key: "${gk}") e, no SIM, reexecute com confirmed: true — ou re-proponha o plano com a estimativa corrigida.`,
      };
    } else if (isGateApproved(gk, 'timeline_remove_silences')) {
      ctx.log('confirmação prévia do usuário aplicada (gate)');
    } else {
      rememberGate('timeline_remove_silences');
      return {
        ok: false,
        summary: `A remoção de silêncios descartaria ${removedPct.toFixed(0)}% da duração total (${removedSec.toFixed(1)}s de ${analysis.durationSec.toFixed(1)}s). Pergunte ao usuário com session_ask_clarification (inclua gate_key: "${gk}") e, quando ele responder SIM, reexecute esta MESMA ferramenta com os MESMOS parâmetros + confirmed: true.`,
      };
    }
  }

  // aplica: clipe alvo vira uma sequência de clipes (um por segmento de fala)
  const others = clips.filter((c) => c.id !== target.id);
  let cursor = target.startSec;
  const newClips: TimelineClipLite[] = speechSegments.map((seg, i) => {
    const dur = seg.end - seg.start;
    const nc: TimelineClipLite = {
      ...target,
      id: `${target.id}_s${i}_${Date.now().toString(36).slice(-4)}`,
      name: `${target.name} · fala ${i + 1}`,
      startSec: cursor,
      durationSec: dur,
      notes: `keep ${seg.start.toFixed(2)}s–${seg.end.toFixed(2)}s do original`,
    };
    cursor += dur;
    return nc;
  });

  ctx.setClips([...others, ...newClips]);
  worklogManager.logDecision(
    'timeline_remove_silences',
    `${speechSegments.length} segmentos de fala mantidos; ${removedSec.toFixed(1)}s de silêncio removidos (${removedPct.toFixed(0)}%)`
  );

  return {
    ok: true,
    summary: `Silêncios removidos: ${speechSegments.length} segmentos de fala mantidos, ${removedSec.toFixed(1)}s cortados (${removedPct.toFixed(0)}% de ${analysis.durationSec.toFixed(1)}s). Duração da fala: ${speechSegments.reduce((a, s) => a + (s.end - s.start), 0).toFixed(1)}s.`,
    data: {
      segments: speechSegments.map((s) => ({ start: Number(s.start.toFixed(3)), end: Number(s.end.toFixed(3)) })),
      removedSec: Number(removedSec.toFixed(2)),
      originalDurationSec: Number(analysis.durationSec.toFixed(2)),
    },
  };
}

function applySpeed(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const clips = [...ctx.getClips()];

  // pacing curve por SEGMENTOS: [{start_sec, end_sec, speed}] sobre a track V1
  const segments: { start: number; end: number; speed: number }[] = params.segments || [];
  if (Array.isArray(segments) && segments.length > 0 && !params.clip_id) {
    const v1 = clips.filter((c) => c.trackIndex === 0).sort((a, b) => a.startSec - b.startSec);
    const out: TimelineClipLite[] = clips.filter((c) => c.trackIndex !== 0);

    for (const clip of v1) {
      const clipEnd = clip.startSec + clip.durationSec;
      // fatia o clipe nos pontos onde a curva muda
      const bounds = new Set<number>([clip.startSec, clipEnd]);
      for (const seg of segments) {
        if (seg.start > clip.startSec && seg.start < clipEnd) bounds.add(seg.start);
        if (seg.end > clip.startSec && seg.end < clipEnd) bounds.add(seg.end);
      }
      const points = [...bounds].sort((a, b) => a - b);
      for (let i = 0; i < points.length - 1; i++) {
        const s = points[i];
        const e = points[i + 1];
        const mid = (s + e) / 2;
        const seg = segments.find((sg) => mid >= sg.start && mid < sg.end);
        const speed = seg ? Number(seg.speed) : clip.speed || 1;
        const rawDur = (e - s) * (clip.speed || 1); // duração no material original
        out.push({
          ...clip,
          id: `${clip.id}_p${i}_${Date.now().toString(36).slice(-4)}`,
          startSec: s,
          durationSec: rawDur / speed,
          speed,
          notes: speed !== 1 ? `pacing ${speed}x` : clip.notes,
        });
      }
    }

    out.sort((a, b) => a.startSec - b.startSec);
    ctx.setClips(out);
    worklogManager.logDecision('timeline_apply_pacing_curve', `Curva de cadência em ${segments.length} segmentos`);
    return {
      ok: true,
      summary: `Curva de cadência aplicada em ${segments.length} segmentos da track V1.`,
    };
  }

  // speed único: alvo específico OU track inteira (esta exige confirmação)
  const target = params.clip_id ? clips.filter((c) => c.id === params.clip_id) : clips.filter((c) => c.trackIndex === 0);
  if (target.length === 0) return { ok: false, summary: 'Nenhum clipe alvo encontrado.' };

  const speed = Number(params.speed || params.speed_factor || 1.5);
  // sem clip_id = intenção explícita de acelerar a TRACK INTEIRA — sempre abrangente,
  // mesmo que exista um único clipe (1 clipe que cobre a timeline é o vídeo todo)
  const isWholeTrack = !params.clip_id;

  if (isWholeTrack && params.confirmed !== true) {
    const gk = gateKeyOf('timeline_apply_speed_ramping', { speed });
    // [t24/COND 2] mesma ancoragem para o speed na track inteira:
    // aprovado 1,5× e chamada real 2,2× → gate RE-ARMADO.
    const planGate = planMode.consumesPlanGate('timeline_apply_speed_ramping', { speed }, speed);
    if (planGate.ok) {
      ctx.log(`gate satisfeito pelo plano aprovado (passo ${planGate.stepN}) — ${speed}x na track inteira`);
      worklogManager.logDecision(
        'timeline_apply_speed_ramping',
        `gate broad-mutation satisfeito pelo plano aprovado (passo ${planGate.stepN}); ${speed}x na track inteira`
      );
    } else if (planGate.reason === 'divergence') {
      return {
        ok: false,
        summary: `RE-ARMADO — divergência material do que foi aprovado no plano: speed aprovado ${planGate.approvedSpeed}x, chamada real ${speed}x em TODOS os ${target.length} clipe(s). O gate volta a exigir confirmação explícita: pergunte com session_ask_clarification (gate_key: "${gk}") e, no SIM, reexecute com confirmed: true — ou re-proponha o plano com o valor corrigido.`,
      };
    } else if (isGateApproved(gk, 'timeline_apply_speed_ramping')) {
      ctx.log('confirmação prévia do usuário aplicada (gate)');
    } else {
      rememberGate('timeline_apply_speed_ramping');
      return {
        ok: false,
        summary: `Você está prestes a aplicar ${speed}x em TODOS os ${target.length} clipe(s) da track principal — isso acelera o vídeo inteiro, inclusive os melhores momentos. Pergunte ao usuário com session_ask_clarification (inclua gate_key: "${gk}") e, quando ele responder SIM, reexecute com confirmed: true. Alternativa: use segments:[{start_sec,end_sec,speed}] para uma curva de cadência seletiva.`,
      };
    }
  }

  const durBefore = totalTimelineDuration(ctx);
  for (const c of target) {
    c.speed = speed;
    c.durationSec = c.durationSec / speed;
  }
  ctx.setClips([...clips]);
  worklogManager.logDecision('timeline_apply_speed_ramping', `Speed ${speed}x em ${target.length} clipe(s)${isWholeTrack ? ' (confirmado pelo usuário)' : ''}`);

  const durAfter = totalTimelineDuration(ctx);
  return {
    ok: true,
    summary: `Velocidade ${speed}x aplicada em ${target.length} clipe(s). Duração total: ${durBefore.toFixed(1)}s → ${durAfter.toFixed(1)}s.`,
  };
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

/**
 * [t34] Adapter das tools visuais: a lib pura devolve veredito + lista nova
 * de clipes; aqui o veredito vira mutação real (setClips) + registro de
 * decisão. Honest-fail NUNCA muta — só devolve o motivo com direção.
 */
function runVisualTool(
  ctx: ToolExecutionContext,
  toolName: string,
  fn: (clips: TimelineClipLite[], params: Record<string, any>) => { ok: boolean; summary: string; clips?: TimelineClipLite[] },
  params: Record<string, any>,
): ToolExecutionResult {
  const verdict = fn(ctx.getClips(), params);
  if (verdict.ok !== true || !verdict.clips) {
    return { ok: false, summary: verdict.summary };
  }
  ctx.setClips(verdict.clips as TimelineClipLite[]);
  worklogManager.logDecision(toolName, verdict.summary.split('\n')[0].slice(0, 200));
  return { ok: true, summary: verdict.summary };
}

/**
 * [t43] Injeção de motion graphics — schema e handler alinhados (a dor real
 * do teste: 6 falhas seguidas porque o registry exigia element_id/start_sec
 * que o handler ignorava, e o handler exigia tsx_code que o registry não
 * documentava). Agora: tsx_code + duration_sec obrigatórios (nos dois lados),
 * start_sec opcional (sem = append no fim da faixa), track_index 0|1 (V2
 * default), e o clipe ganha o spec do motion graphic — o render de export
 * e a preview desenham de verdade (codeLayer).
 */
function injectCode(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const code: string | undefined = params.tsx_code || params.code;
  if (!code) {
    return {
      ok: false,
      summary:
        'Forneça tsx_code (componente React/TSX: export default, useCurrentFrame p/ animar, sem Math.random/Date.now). Obrigatório junto com duration_sec.',
    };
  }

  const spec = parseCodeLayerSpec(
    { headline: params.headline, animation_style: params.animation_style, background: params.background },
    code
  );

  ctx.setRemotionCode(code);

  // track de código é VISUAL: 0 (V1) ou 1 (V2, default). Fora disso → clamp honesto.
  const rawTrack = Number(params.track_index ?? 1);
  const track = Number.isFinite(rawTrack) ? Math.max(0, Math.min(1, rawTrack)) : 1;
  const duration = Math.max(0.5, Number(params.duration_sec || 3));
  const clips = [...ctx.getClips()];
  const lastEnd = clips
    .filter((c) => c.trackIndex === track)
    .reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0);
  // [t43] start_sec OPCIONAL e REAL: a IA escolhe o momento (default = append)
  const start = params.start_sec != null && Number.isFinite(Number(params.start_sec))
    ? Math.max(0, Number(params.start_sec))
    : lastEnd;

  clips.push({
    id: `mg_${Date.now().toString(36).slice(-5)}`,
    name: params.name || spec.headline.slice(0, 40) || 'Motion graphic TSX',
    trackIndex: track,
    startSec: start,
    durationSec: duration,
    tsxCode: code,
    code: spec,
    color: 'clip-v2',
  });
  ctx.setClips(clips);
  worklogManager.logDecision(
    'code_inject_to_timeline_track',
    `Injetado em track ${track} (${start.toFixed(2)}s +${duration}s, template ${spec.template})`
  );

  const trackNote = Number.isFinite(rawTrack) && (rawTrack < 0 || rawTrack > 1)
    ? ` (track_index ${rawTrack} não existe para código — usei a faixa visual V${track + 1})`
    : '';
  return {
    ok: true,
    summary: `Motion graphic aplicado ao estúdio Remotion e injetado em V${track + 1} (${start.toFixed(2)}s, ${duration}s, template ${spec.template})${trackNote}. Ele aparece NA PREVIEW e NO VÍDEO EXPORTADO (camada de código do motor).`,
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
    // [t38] pedido educado no ponto da dor: quando o sub-agente roda em
    // Ollama local e falha, o erro aponta o CAMINHO (ModelHub/terminal) em
    // vez de deixar o usuário na mão — sem baixar nada sozinho (spec §5).
    const isOllama = subCfg?.provider === 'ollama_local' || (!subCfg && cfg.mainDirector.provider === 'ollama_local');
    const ollamaHint = isOllama
      ? ' O sub-agente usa Ollama local: confira o servidor (ollama serve) e o modelo instalado em ModelHub → Modelos Locais (Verificar/Baixar), ou consulte local_models_status.'
      : '';
    return { ok: false, summary: `Falha ao delegar para ${role}: ${e?.message || e}.${ollamaHint}` };
  }
}

/**
 * [t38] local_models_status — adaptador que liga as fontes REAIS à lib
 * pura (localModelsStatus.ts). Estado medido, zero inventado:
 *  - localStorage do renderer (chaves REAIS: gc_whisper_ready:*,
 *    galaxycut_settings_v1, galaxycut_api_keys — a lib deriva as chaves VIVAS);
 *  - master config do subAgentRouter (getConfig() sempre relê, :356);
 *  - probe Ollama = o MESMO caminho do botão Verificar do ModelHub
 *    (fetchProviderModels → netFetch com timeout duplo da t19). EX2: se o
 *    endpoint não responde, o status diz ISSO — fora do ar ≠ não instalado.
 */
async function localModelsStatus(): Promise<ToolExecutionResult> {
  const getItem = (k: string): string | null => {
    try {
      return typeof window === 'undefined' ? null : window.localStorage.getItem(k);
    } catch {
      return null; // storage ilegível = não sei medir — a lib responde com honestidade
    }
  };

  const cfg = subAgentRouter.getConfig();
  const subAgents: LocalModelsInputs['subAgents'] = [
    { role: cfg.mainDirector.role, provider: cfg.mainDirector.provider, model: cfg.mainDirector.modelName, enabled: true },
    ...(cfg.delegatedSubAgents || []).map((s) => ({
      role: s.role,
      provider: s.provider,
      model: s.modelName,
      enabled: s.enabled !== false,
    })),
  ];

  const listOllamaTags: LocalModelsInputs['listOllamaTags'] = async (endpoint) => {
    const res = await fetchProviderModels({ provider: 'ollama_local', apiKeyOrEndpoint: endpoint });
    return res.ok
      ? { ok: true, tags: res.models.map((m) => m.id) }
      : { ok: false, tags: [], error: res.error };
  };

  try {
    const status = await buildLocalModelsStatus({
      environment: desktopBridge() ? 'desktop' : 'web',
      getItem,
      listOllamaTags,
      subAgents,
    });
    worklogManager.logDecision('local_models_status', `estado medido: ${status.summary.slice(0, 160)}`);
    return { ok: true, summary: status.summary, data: status };
  } catch (e: any) {
    return {
      ok: false,
      summary: `Não consegui medir o estado dos modelos locais: ${e?.message || e}`,
    };
  }
}

/** Executa comandos LOCAIS de verdade — apenas no app desktop (ponte IPC com whitelist). */
async function runSystemCommand(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const bridge = desktopBridge();
  const raw: string = String(params.command || '').trim();
  if (!raw) return { ok: false, summary: 'Informe o comando em params.command.' };

  if (!bridge?.runCommand) {
    return {
      ok: false,
      summary:
        'Comandos do sistema só rodam no app desktop (Electron). No navegador, sem shell disponível — exporte/execut o equivalante pela UI. FFmpeg/ytgrap/ollama ficam disponíveis no desktop.',
    };
  }

  const parts = raw.split(/\s+/);
  const cmd = parts[0];
  const args = parts.slice(1);
  ctx.log(`$ ${raw}`);
  const res = await bridge.runCommand(cmd, args, { timeoutMs: Number(params.timeout_ms ?? 60000) });

  if (res.error) {
    return { ok: false, summary: `Falha ao executar: ${res.error}` };
  }
  const out = `${res.stdout || ''}${res.stderr ? `\n[stderr]\n${res.stderr}` : ''}`.trim();
  return {
    ok: res.code === 0,
    summary: res.code === 0 ? `Comando concluído (exit 0).` : `Comando saiu com código ${res.code}.`,
    data: { code: res.code, output: out.slice(0, 8000) },
  };
}

/** Importa mídia da máquina do usuário — desktop com diálogo nativo; web orienta. */
async function importLocalMedia(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const bridge = desktopBridge();

  if (bridge?.pickMediaFiles) {
    const res = await bridge.pickMediaFiles();
    if (res.canceled || !res.files?.length) {
      return { ok: false, summary: 'Importação cancelada pelo usuário (nenhum arquivo escolhido).' };
    }
    if (!ctx.addMedia) {
      return { ok: false, summary: 'Biblioteca de mídia não disponível nesta sessão.' };
    }
    const items: LauncherMediaItem[] = res.files.map((f) => ({
      name: f.name,
      size: f.size,
      type: 'local-file',
      kind: 'video',
      localPath: f.path,
    }));
    ctx.addMedia(items);
    worklogManager.logDecision('media_import_local_folder', `${items.length} arquivo(s) importado(s) via diálogo nativo`);
    return {
      ok: true,
      summary: `${items.length} arquivo(s) importado(s) para a biblioteca de mídia do projeto.`,
      data: { files: items.map((i) => i.name) },
    };
  }

  return {
    ok: false,
    summary:
      'Na versão web, o agente não acessa o sistema de arquivos. Importe pela aba Mídia (botão "Adicionar mídias") — os arquivos entram na mesma biblioteca que eu vejo.',
  };
}

/* ------------------------------------------------------------------ */
/* [t36] STOCK DE BANDEJA — o ouro do editor (stockClient) na mão da  */
/* IA: busca REAL com etiqueta de direitos por resultado e download   */
/* REAL do arquivo escolhido pra dentro da biblioteca.                */
/* ------------------------------------------------------------------ */

/**
 * Achados de stock da SESSÃO (url da busca → item + tipo). O download
 * valida contra este mapa: "o arquivo escolhido" é um resultado da busca
 * que a IA acabou de fazer. URL fora do mapa → honest-fail (o caminho
 * YouTube/redes é NÃO-META da diretriz t36 — pendente decisão do usuário;
 * não baixo URL arbitrária por conta própria).
 */
const stockSessionItems = new Map<string, { item: StockItem; type: 'video' | 'image' | 'music' | 'sfx' }>();

/** categoria da tool (registry, plural) → tipo do stockClient (singular). */
const STOCK_CATEGORY: Record<string, 'video' | 'image' | 'music' | 'sfx'> = {
  videos: 'video',
  photos: 'image',
  musics: 'music',
  sfx: 'sfx',
};

/**
 * Código de licença legível — derivação ÚNICA do campo do StockItem
 * (normLicense: cc0|by|by-nc|unknown; Pexels/Pixabay gravam o próprio nome
 * da licença — mapeio honesto, o mesmo vocabulário do stockClient).
 * EX4: nada de campo copiado na mão; este é o único ponto do rótulo.
 */
function licenseCode(raw: string): string {
  if (raw === 'cc0') return 'CC0';
  if (raw === 'by') return 'CC-BY';
  if (raw === 'by-nc') return 'CC-BY-NC';
  if (raw === 'pexels') return 'Pexels License';
  if (raw === 'pixabay') return 'Pixabay License';
  return 'licença não declarada';
}

/** Etiqueta de direitos completa: licença + fonte (o que o Luke pediu). */
function stockRightsLabel(item: StockItem): string {
  return `${licenseCode(item.license)} · ${item.provider}`;
}

/** Extensão honesta em cascata: MIME baixado → extensão da URL da fonte →
 *  tipo buscado (o MIME às vezes vem vazio/genérico; a URL da fonte é a
 *  palavra dela mesma sobre o container). */
function extForStock(blobType: string, fileUrl: string, type: 'video' | 'image' | 'music' | 'sfx'): string {
  const mime = (blobType || '').toLowerCase();
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('ogg') || mime.includes('oga')) return 'ogg';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('flac')) return 'flac';
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('jpeg')) return 'jpg';
  if (mime.includes('gif')) return 'gif';
  if (mime.includes('mp4') || mime.includes('mpeg4')) return 'mp4';
  if (mime.includes('quicktime')) return 'mov';
  const fromUrl = /\.(webm|mp4|m4v|mov|mkv|mp3|ogg|oga|wav|flac|png|jpe?g|webp|gif)(?:[?#]|$)/i.exec(fileUrl);
  if (fromUrl) return fromUrl[1].toLowerCase().replace('jpeg', 'jpg').replace('m4v', 'mp4');
  if (type === 'music' || type === 'sfx') return 'mp3';
  if (type === 'image') return 'jpg';
  return 'mp4';
}

/**
 * Fontes abertas × excluídas por falta de chave — derivado do tipo + das
 * chaves presentes (escopo 4 da diretriz: sem chave, DIZ quais ficaram
 * de fora; zero promessa muda).
 */
function stockSourceReport(type: 'video' | 'image' | 'music' | 'sfx', pexelsKey?: string, pixabayKey?: string): { open: string; excluded: string[] } {
  const open =
    type === 'image'
      ? 'Openverse, Wikimedia Commons'
      : type === 'video'
      ? 'Wikimedia Commons, Internet Archive'
      : type === 'music'
      ? 'Openverse, Internet Archive'
      : 'Openverse (Freesound)';
  const excluded: string[] = [];
  if (type === 'video' && pexelsKey === undefined) excluded.push('Pexels (sem chave do usuário)');
  if ((type === 'video' || type === 'image') && pixabayKey === undefined) excluded.push('Pixabay (sem chave do usuário)');
  return { open, excluded };
}

async function searchStockAssets(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const q = String(params.query ?? '').trim();
  const category = String(params.category ?? '').trim().toLowerCase();
  const type = STOCK_CATEGORY[category];
  if (!q) {
    return { ok: false, summary: 'Busca de stock precisa de um termo (query) — diga o que procura (ex.: "drone cidade ao amanhecer").' };
  }
  if (type === undefined) {
    return { ok: false, summary: `Categoria "${category}" inválida para stock — use videos, photos, musics ou sfx.` };
  }

  // Chaves do usuário (se tiver) — import DINÂMICO: a cadeia Node das
  // provas não puxa zustand/localStorage (molde generateWordSync, lição L2).
  let pexelsKey: string | undefined;
  let pixabayKey: string | undefined;
  try {
    const { useSettings } = await import('../editor/settings');
    const keys = (useSettings.getState() as { keys?: { pexels?: string; pixabay?: string } }).keys;
    pexelsKey = keys?.pexels || undefined;
    pixabayKey = keys?.pixabay || undefined;
  } catch {
    /* settings indisponível neste ambiente → só fontes abertas; o relatório abaixo é honesto sobre isso */
  }

  ctx.log(`buscando stock: "${q}" (${category})…`);
  let searched: { results: StockItem[]; translated: string | null };
  try {
    searched = await searchStock({ q, type, pexelsKey, pixabayKey });
  } catch (e: any) {
    return { ok: false, summary: `Busca de stock falhou (${String(e?.message || e).slice(0, 120)}) — cada fonte tem timeout de 9s e queda de uma não derruba as outras; tente de novo em instantes ou com outro termo.` };
  }
  const { results, translated } = searched;
  const report = stockSourceReport(type, pexelsKey, pixabayKey);

  if (results.length === 0) {
    return {
      ok: false,
      summary:
        `Nenhum asset de stock encontrado para "${q}"${translated ? ` (buscado como "${translated}")` : ''}. ` +
        `Fontes consultadas: ${report.open}${report.excluded.length ? ` — ficaram fora: ${report.excluded.join(', ')}` : ''}. ` +
        'Tente um termo mais simples ou em inglês, ou outra categoria.',
    };
  }

  // registra os achados da sessão — o download valida contra este mapa
  for (const it of results) {
    stockSessionItems.set(it.url, { item: it, type });
  }

  worklogManager.logDecision(
    'media_search_stock_assets',
    `stock "${q}" (${category}): ${results.length} resultados${translated ? ` [PT→EN: "${translated}"]` : ''}`
  );

  return {
    ok: true,
    summary:
      `${results.length} assets de "${q}"${translated ? ` (buscado como "${translated}")` : ''} — cada um com criador e licença (a etiqueta de direitos que o usuário pediu). ` +
      `Passe a url do escolhido para media_download_from_url. ` +
      `Fontes: ${report.open}${report.excluded.length ? ` · ficaram fora: ${report.excluded.join(', ')}` : ''}.`,
    data: {
      results: results.map((it) => ({
        title: it.title,
        provider: it.provider,
        duration_sec: it.duration,
        width: it.width,
        height: it.height,
        creator: it.creator,
        license: licenseCode(it.license),
        rights_label: stockRightsLabel(it),
        url: it.url,
        id: it.id,
      })),
      translated: translated ?? undefined,
      open_sources: report.open,
      excluded_sources: report.excluded,
    },
  };
}

async function downloadStockAsset(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const url = String(params.url ?? '').trim();
  if (!url) {
    return { ok: false, summary: 'Download de stock precisa da url — use a url de um resultado da media_search_stock_assets desta sessão.' };
  }

  const found = stockSessionItems.get(url);
  if (!found) {
    return {
      ok: false,
      summary:
        'Esta url não vem de uma busca de stock desta sessão — só baixo assets escolhidos na media_search_stock_assets (a etiqueta de direitos viaja com eles). ' +
        'Para YouTube/redes sociais: o download AUTOMATIZADO está pendente de decisão do usuário (não faço por conta própria) — no desktop, o caminho honesto segue sendo system_run_command com o binário instalado (ex.: ytgrap), se o usuário pedir. ' +
        'Faça a busca de stock primeiro e escolha um resultado.',
    };
  }
  const { item, type } = found;
  if (!ctx.addMedia) {
    return { ok: false, summary: 'Biblioteca de mídia não disponível nesta sessão — o download precisa da biblioteca do harness (aba Mídia).' };
  }

  // Internet Archive: a url da busca é a PÁGINA do item — resolve o
  // arquivo real (o próprio stockClient declara "resolvido depois via
  // resolveIaFile" no mapeamento de iaVideos/iaAudio).
  let fileUrl = item.url;
  if (/^https?:\/\/archive\.org\/details\//.test(fileUrl)) {
    const iaId = fileUrl.split('/details/')[1]?.split(/[/?#]/)[0] || item.id.replace(/^ia-/, '');
    try {
      ctx.log(`resolvendo arquivo do Internet Archive (${iaId})…`);
      const resolved = await resolveIaFile(iaId);
      fileUrl = resolved.url;
    } catch (e: any) {
      return { ok: false, summary: `Item do Internet Archive sem arquivo utilizável (${String(e?.message || e).slice(0, 120)}) — escolha outro resultado da busca.` };
    }
  }

  ctx.log(`baixando "${item.title}"…`);
  let blob: Blob;
  try {
    blob = await downloadStockFile(fileUrl);
  } catch (e: any) {
    return { ok: false, summary: `Download falhou (${String(e?.message || e).slice(0, 120)}) — a fonte tem timeout de 30s; tente outro resultado ou de novo em instantes.` };
  }
  if (blob.size === 0) {
    return { ok: false, summary: 'A fonte devolveu arquivo vazio (0 bytes) — tente outro resultado da busca.' };
  }

  // Nome com ETIQUETA: a licença viaja no nome (herda pro clipe quando o
  // usuário insere na timeline) E nos campos estruturados (derivação viva
  // que o projectContextBuilder mostra junto do clipe — cinto E suspensório).
  const ext = extForStock((blob as Blob & { type?: string }).type, fileUrl, type);
  const baseName = (item.title || 'asset')
    .replace(/\.[a-z0-9]{2,5}$/i, '') // título de fonte pode vir com extensão — tira pra não dobrar
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  const name = `${baseName} [${stockRightsLabel(item)}].${ext}`;
  const file = new File([blob], name, { type: blob.type || undefined });

  // Probe REAL: duração/dimensões medidas do arquivo baixado + registro no
  // fileRegistry (word-sync e export enxergam a mídia na sequência) — a
  // mesma máquina do import, estendida com o probe (molde importLocalMedia).
  const probed = await probeMediaFile(file);
  const media: LauncherMediaItem = {
    ...probed,
    name,
    license: licenseCode(item.license),
    creator: item.creator,
    stockProvider: item.provider,
  };
  ctx.addMedia([media]);
  worklogManager.logDecision(
    'media_download_from_url',
    `stock baixado: ${name} (${(blob.size / 1024 / 1024).toFixed(1)} MB, ${stockRightsLabel(item)})`
  );

  const mb = (blob.size / 1024 / 1024).toFixed(1);
  return {
    ok: true,
    summary:
      `"${item.title}" baixado (${mb} MB) e adicionado à biblioteca com etiqueta de direitos: ${stockRightsLabel(item)}${item.creator ? ` · criador: ${item.creator}` : ''}. ` +
      'O nome do arquivo carrega a licença (ela viaja para o clipe quando inserido na timeline). ' +
      'CC-BY/CC-BY-NC exigem atribuição ao criador — mantenha a etiqueta no vídeo final. ' +
      'Insira na timeline pelo botão da aba Mídia; a transcrição word-sync e o export já enxergam o arquivo.',
    data: {
      name,
      size_bytes: blob.size,
      kind: media.kind,
      duration_sec: media.durationSec ?? item.duration,
      width: media.width ?? item.width,
      height: media.height ?? item.height,
      license: licenseCode(item.license),
      rights_label: stockRightsLabel(item),
      creator: item.creator,
      provider: item.provider,
    },
  };
}

/**
 * [t43] Alinhamento palavra por palavra — AGORA com ASR REAL.
 * O editor sempre teve Whisper word-level (subtitles.ts, return_timestamps:
 * "word"); a tool antiga só media blocos por RMS e delegava texto pro
 * sub-agente (o comentário "sem modelo de ASR local" estava MENTINDO).
 * Fluxo novo: com mídia em memória → Whisper local de verdade (o modelo
 * baixa na 1ª vez, como no editor); worker não abre/modelo não carrega →
 * honest-fall para os blocos de fala reais (RMS) com a direção de destravo.
 * Sem mídia → delega com contexto honesto (inalterado).
 */
async function generateWordSync(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const clips = ctx.getClips();
  const target = clips.find((c) => c.trackIndex === 0 && c.mediaUrl);
  const file = target ? getRegisteredFile(target.mediaUrl!) : undefined;
  const lang = String(params.language || 'pt');
  const maxWords = Math.max(1, Math.min(4, Number(params.words_per_batch || 2)));

  if (!file) {
    // sem áudio em memória: delega para o sub-agente com contexto honesto
    return delegateTask(ctx, {
      role: 'audio_transcriber',
      task: 'Gerar alinhamento palavra por palavra do áudio do projeto. Retorne JSON {words:[{w,start,end}]}. Se não houver mídia/transcrição disponível, informe honestamente.',
      context: JSON.stringify({ clips: summarizeClips(ctx) }),
      expected_output_format: 'json',
    });
  }

  // com áudio em memória: Whisper local WORD-LEVEL de verdade.
  // Import dinâmico de propósito (lição L2): as provas que compilam o
  // executor em Node não puxam a cadeia worker/transformers — só este
  // caminho de runtime (que só existe no renderer) carrega o motor.
  ctx.log(`transcrevendo "${file.name}" palavra por palavra (Whisper local)…`);
  try {
    const [{ transcribeFileWordSync }, { useSettings }] = await Promise.all([
      import('../editor/subtitles'),
      import('../editor/settings'),
    ]);
    const settings = useSettings.getState();
    const model = (settings as any).whisperModel === 'small' || (settings as any).whisperModel === 'tiny'
      ? (settings as any).whisperModel
      : 'base';
    const segments = await transcribeFileWordSync(file, lang, model, maxWords, (p) => {
      if (p.stage === 'transcribe' && p.pct != null) ctx.log(`whisper: ${Math.round(p.pct * 100)}%`);
    });
    const words = segments.flatMap((s) =>
      (s.words || []).map((w) => ({ w: w.w, start: Number((s.start + w.s).toFixed(3)), end: Number((s.start + w.e).toFixed(3)) }))
    );
    worklogManager.logDecision('subtitle_generate_word_sync', `Whisper real: ${words.length} palavras / ${segments.length} segmentos`);
    return {
      ok: true,
      summary: `Transcrição word-level concluída (Whisper local): ${words.length} palavras em ${segments.length} caixinhas de até ${maxWords} palavra(s). Os tempos por palavra estão em data.words — prontos para legendas sincronizadas (subtitle_apply_preset aceita data.segments direto).`,
      data: {
        words,
        segments: segments.map((s) => ({
          text: s.text,
          start: Number(s.start.toFixed(3)),
          end: Number(s.end.toFixed(3)),
          words: (s.words || []).map((w) => ({ w: w.w, s: Number(w.s.toFixed(3)), e: Number(w.e.toFixed(3)) })),
        })),
      },
    };
  } catch (e: any) {
    // honest-fall: o ASR não abriu (worker bloqueado / modelo sem rede na
    // 1ª vez) → entrego os limites REAIS de cada bloco de fala + a direção.
    ctx.log(`whisper indisponível (${String(e?.message || e).slice(0, 120)}) — caindo para blocos de fala por RMS`);
    const analysis = await analyzeSilences(file, { thresholdDb: -35, minSilenceSec: 0.25, paddingSec: 0.05 });
    if (!analysis.ok) {
      return { ok: false, summary: `Não consegui decodificar o áudio: ${analysis.error}` };
    }
    const speech = analysis.segments.filter((s) => s.speech);
    return {
      ok: false,
      summary: `Whisper local não abriu (${String(e?.message || e).slice(0, 140)}). Fallback honesto: ${speech.length} blocos de fala reais em ${analysis.durationSec.toFixed(1)}s (limites por RMS, SEM tempos por palavra). Para destravar: gere legendas uma vez no Editor (painel Legendas → Gerar) ou verifique a rede — o modelo base (~80 MB) baixa na 1ª utilização e fica em cache.`,
      data: {
        speechBlocks: speech.map((s) => ({ start: Number(s.start.toFixed(2)), end: Number(s.end.toFixed(2)) })),
      },
    };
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
