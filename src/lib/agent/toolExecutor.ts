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
// [t88] os FATOS medidos da timeline — o que o `done_criterion` verificável
// observa (o app mede e fecha o passo sozinho).
import { type TimelineFacts } from './planHealth';
// [t32] validação real do preset de export contra o motor (mesma fonte do t29)
import { mapExportPreset, platformDeadZonePx, type ExportPresetCodec } from '../editor/exportPresetMap';
// [r17/t66·d1] GUARDA DE ALUCINAÇÃO — lib PURA (molde ctcAlign: zero imports,
// import estático seguro para as provas em Node) aplicada caller-side na
// saída do Whisper: clamp nos limites + sem-fala por RMS MEDIDO + sintomas.
import { guardWhisperWords, measureSpeechBlocks, type GuardWord } from '../editor/whisperGuard';
// [t83/P0] ORÇAMENTO DO WHISPER — a razão medida (tempo real ÷ duração) por
// modelo: o custo é estimado a partir do que a MÁQUINA mediu, não de um
// chute. Lib pura (sem imports).
import { wasmRatioFor, estimateWasmMs, noteWasmRatio } from './whisperBudget';
// [t84/P0] O MAPA DO CORTE — lib pura (fala ⇄ clipe novo ⇄ timeline).
import { buildFalaMapa, buildCortadoMapa, mapaResumo } from './corteMapa';
// [t90/P0] O OFFSET NA FONTE + O PACING HONESTO — libs puras (a prova roda
// a decisão em Node; o executor aplica sem reinterpretar).
import {
  clipInPointOf,
  clipOutPointOf,
  clipSourceDurationOf,
  clipSpeedOf,
  sourceTimeAt,
  splitSourceAt,
} from './sourceOffset';
import { describePacingPlan, planPacingCurve } from './pacingCurve';
import {
  LauncherMediaItem,
  analyzeSilences,
  getRegisteredFile,
  probeMediaFile,
  kindOfMedia,
  AudioSegment,
} from './mediaFile';
// [t60] PASTA DO AGENTE — a régua de contexto em lib PURA (allowlist,
// extensões, sanitize, seção do prompt) + o estado vivo da concessão no
// renderer (molde worklogManager: módulo com subscribe — a UI e o contexto
// leem do MESMO sítio sem a tool re-listar).
import { safeRelPath, grantSectionForPrompt, GALAXYCUT_SUBDIR } from './pastaGuard';
import { pastaStore, type PastaGrantSnapshot } from './pastaStore';
// [t65] A PONTE AUTÔNOMA — a régua da IA montadora em lib PURA (spec
// docs/spec-t65-ponte-autonoma.md §2-§7): resolução por NOME, routing por
// tipo, posicionamento que NUNCA empilha, folder-in-grant, quantize10,
// revalidação de plano-fantasma. O executor consome a MESMA régua da prova.
import {
  resolveMediaByName,
  trackForKind,
  findHarnessSlot,
  buildHarnessClip,
  clipDurationFor,
  resolveFolderInConcession,
  HARNESS_TRACK_INDEX,
  // [t67] TRACKS CERTOS — o modelo de faixas VIVO (espinha + extras):
  defaultHarnessTracks,
  addHarnessTrack,
  removeHarnessTrack,
  updateHarnessTrack,
  resolveTrackId,
  looksLikeTrackId,
  allowedTrackIdsForClipCategory,
  removedClipsNote,
  type HarnessTrackDef,
} from './autonomiaGuard';
// [t64] OS OLHOS DO AGENTE — a régua de decisão em lib PURA (endereço do
// relatório t56, chave de cache, budget, escada, envelope); o decode/cache/
// rate-limit vivem NO MAIN (handler timeline:capture-frame) e chegam aqui
// pelo DesktopBridge.captureFrame — o executor só resolve o alvo e monta
// o resultado (data LEVE + bulk com o base64 pra ponte externa).
// [t72] OS OLHOS VOLTAM NO RESTORE: o FONTE em disco agora resolve pela
// CASCATA DE 4 CANAIS (a ordem do remap t62) — a âncora do save reabre
// os olhos quando a mídia re-aberta nasce blob sem caminho.
import {
  resolveCaptureTarget,
  resolveCaptureSource,
  captureOutcome,
  clampWidth,
  type CaptureToolParams,
} from './eyes/frameCapture';
// [v1.7.11/campo] O ESPELHO — frame COMPOSTO pelo compositor único
// (drawFrame do render.ts): a IA deixa de editar cega.
import { captureCompositeFrame } from './eyes/compositeCapture';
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
  // [t39] honest-fails que viraram REAIS: grading por clipe + .cube LUT,
  // sticker emoji overlay, retention emojis NO TEMPO DA PALAVRA.
  applyColorGrading,
  addOverlaySticker,
  insertRetentionEmojis,
  // [t39/C3] clip-shaping do b-roll (a busca/download são do t36)
  buildBrollClip,
  chooseBrollAsset,
  // [t51] posição de legenda: a MESMA resolução do subtitle_apply_preset
  // (top/center/bottom → convenção do editor) — updateClip não inventa régua.
  resolveCaptionPosition,
  // [t48] keyword de impacto e id de clipe — compartilhados com o highlight
  // (UMA fonte dos padrões dinheiro/número/emoção).
  classifyImpactKeyword,
  // [t59] Copiloto v3 P2: keyword da fala → tempo REAL da palavra (words do
  // turno OU text.words das legendas da timeline — a fonte persistente).
  findKeywordOccurrences,
  stickerId,
} from './visualTools';
// [t39/C3] beats = picos de energia sobre PCM (lib PURA, PCM sintético provável)
import { findBeatsFromPcm } from './beatTools';
// [t48] lib PURA de áudio (Node-safe para as provas): síntese SFX 8 tipos +
// trilha procedural 5 moods com LUFS BS.1770-4 medido, pontos de ducking
// (o polígono que o renderAudioMix agenda e a prova avalia), VAD RMS,
// stems por DSP mid/side, WAV 16-bit.
import {
  SFX_TYPES,
  MUSIC_MOODS,
  synthesizeSfx,
  fitMusicToSpan,
  findSpeechSegments,
  separateStem,
  measureIntegratedLufs,
  encodeWavPcm,
  dbToGain,
  mergeIntervals,
  rmsOf,
  // [t71] o melhorador: a cadeia travada + a frase honesta + o plano PURO
  ENHANCE_CHAIN,
  describeEnhanceChain,
  planEnhanceVoice,
  type StemMode,
  type SpeechSegment,
  type EnhancePlanClip,
} from './audioTools';
// [t85/P0] A ANÁLISE DE ÁUDIO: envelope + fala + silêncios + ataques (lib pura).
import { analyzePeaks } from './audioPeaks';
// [t87/P0] A VERDADE DA LISTAGEM: o que veio, o que NÃO veio e como ver o resto.
import { clipListTruth } from './clipListTruth';
// [t54/C3] STYLE DNA REAL: as tools de leitura medem DE VERDADE com a lib
// pura C2 (PCM decodificado + frames amostrados em canvas); o apply (C4)
// coreografa 4 blocos com as funções JÁ existentes. A promessa falsa
// "disponível no app desktop com mídia importada" MORREU.
import { styleDnaEngine } from './styleDna';
import {
  styleDnaFromMeasurements,
  styleDnaFromProjectClips,
  summarizeStyleDna,
  nearestTheme,
  type FrameLike,
} from './styleAnalysis';
// [t38] status REAL dos modelos locais — lib pura com fontes INJETÁDAS;
// o adaptador abaixo liga localStorage/fetchProviderModels/subAgentRouter.
import { buildLocalModelsStatus, type LocalModelsInputs, readDemucsEndpoint, DEMUCS_CONTRACT_PATH, readWhisperEndpoint, WHISPER_CONTRACT_PATH } from './localModelsStatus';
import { fetchProviderModels } from './providers';
// [t61/bug4] régua de portador de voz — a MESMA fonte de PCM do ducking
import { isVoiceCarrierClip } from './voiceCarrier';
// [t89/P0] O ESCOPO DO NORMALIZE: clip_id/track_index decidem o preço ANTES;
// o retorno narra o custo MEDIDO (PCM decodificado × relógio) — o campo viu
// 0 %/5 min sem saber que pagava a timeline inteira, fonte por fonte.
import {
  resolveLoudnessScope,
  describeLoudnessScope,
  loudnessCostWarning,
  describeMeasuredCost,
  type LoudnessMeasuredCost,
} from './loudnessScope';
// [t56] QA visual pré-export — lib PURA dos 8 checks (spec t56): relatório
// tipado SEM mutação; PCM pela MESMA fonte do ducking e o aspect pela
// tabela ÚNICA do harnessExportBridge (agulha §8: consumida, não duplicada).
import { auditTimelineVisual, formatQaSummary, isVideoSourceClip, type QaClip, type QaPcm } from './qaVisualAudit';
import { aspectToProjectSize } from '../editor/harnessExportBridge';
// [t61/inst] instrumento de medida (decode repetido por tool — frente 3)
import { perfBegin } from './perfTrace';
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
  /** [t62/C3] órfão honesto: a mídia morreu no religamento e o arquivo não
   *  voltou à biblioteca — o contexto do turno MOSTRA pra IA re-importar. */
  mediaMissing?: boolean;
  /** [t62] nome do ARQUIVO original do clipe (âncora de re-atação). */
  mediaName?: string;
  /** [t71] o MELHORADOR de áudio do editor orig (a cadeia highpass→comp→
   *  limiter→makeup): a tool audio_enhance_voice escreve AQUI e a ponte
   *  carrega pro Clip REAL — a prévia (playback lê c.enhance) e o export
   *  (renderAudioMix lê c.enhance) bebem do MESMO campo (molde t48). */
  enhance?: boolean;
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
  /** [t72] CURA um item da biblioteca POR OBJECTURL (a chave precisa —
   *  homônimos não colidem; molde addMedia, o irmão de biblioteca): o
   *  healing dos olhos — quando a CASCATA do fonte resolve pela ÂNCORA do
   *  save um caminho que o item não sabia, a descoberta é compartilhada
   *  com a sessão INTEIRA (o próximo save ancora fresco, o remap futuro
   *  ganha o byPath vivo, as capturas seguintes resolvem no canal 1).
   *  OPCIONAL: sem o membro a cascata resolve per-call (degradação honesta). */
  patchMedia?: (objectUrl: string, patch: Partial<LauncherMediaItem>) => void;
  /** [t67] A LISTA DE FAIXAS VIVA (espinha de 5 + extras do add_track):
   *  a fonte única de resolução de track — update_clip.track, add_clip e as
   *  tools de faixa bebem daqui. Sem ela → a espinha default (byte a byte
   *  o comportamento pré-t67 para clipes nas 5 faixas). */
  getTracks?: () => HarnessTrackDef[];
  /** [t67] Aplica uma nova lista completa de faixas (add/update/remove). */
  setTracks?: (tracks: HarnessTrackDef[]) => void;
  /** [t60] retrato vivo da Pasta do Agente (concessão + listagem em cache) —
   *  alimenta a seção sempre-presente do contexto; sem concessão = null. */
  getPastaGrant?: () => PastaGrantSnapshot | null;
  /** Move o playhead (v1.4.3). */
  seekTo?: (sec: number) => void;
  /** Estado do playback (v1.4.3). */
  getActiveMediaInfo?: () => { currentTimeSec: number; isPlaying: boolean; activeClipId: string | null };
  /** [t56] proporção REAL do projeto (a UI conhece; o executor consome a
   * tabela única aspectToProjectSize). Opcional: pontes/provas podem omitir
   * — a tool cai no aspect do params (default '16:9', documentado no schema). */
  getProjectAspect?: () => string;
  /** [t65/d6] Canal de progresso de jobs PESADOS (transcrição/export):
   *  a tool narra 0-100% e o HOST da ponte resolve o jobId (o comando
   *  externo corrente) e quantiza 10-em-10 (régua do dono) pro
   *  ponte_status (jobs[]). Opcional: o modo interno não o consome — o
   *  console do app segue sendo o canal dele; a ausência é declarada,
   *  nunca inventada (spec t65 §7.3). */
  reportJobProgress?: (pct: number, label?: string) => void;
}

export interface ToolExecutionResult {
  ok: boolean;
  summary: string;
  data?: unknown;
  /** [t64] Payload GRANDE que NÃO viaja pro LLM interno: o agentRuntime
   * serializa {ok,summary,data} como tool-result (contexto do modelo) — o
   * bulk fica de FORA por construção; o BRIDGE da ponte o embute no
   * resultPayload pra IA externa VER (spec t64 §5/d7). */
  bulk?: unknown;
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

/**
 * [t82/P0] O GATE NÃO SE AUTO-APROVA.
 * A flag `confirmed: true` (ou `confirm: true`) que a IA manda na chamada é
 * NECESSÁRIA no reenvio, mas NUNCA SUFICIENTE: antes ela pulava o gate
 * inteiro — o plano não era consultado e a aprovação do usuário não era
 * exigida — então a IA burlava o freio destrutivo escrevendo a flag na
 * PRIMEIRA chamada (furo real, medido no campo). A execução só sai com
 * (a) o PLANO aprovado cobrindo a operação ou (b) a aprovação do USUÁRIO
 * registrada na sessão (session_ask_clarification respondida com SIM).
 */
function gateSelfApprovalRefusal(gateKey: string, flagName: 'confirmed' | 'confirm'): string {
  return (
    `Aprovação do USUÁRIO não registrada: ${flagName}: true na sua chamada NÃO aprova a operação por si só ` +
    `(o freio destrutivo só cede ao SIM do usuário registrado na sessão ou a um plano aprovado). ` +
    `Pergunte ao usuário com session_ask_clarification (inclua gate_key: "${gateKey}") ` +
    `e, quando ele responder SIM, reexecute a MESMA chamada com ${flagName}: true.`
  );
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
  // [t64] OS OLHOS — o decode/cache/rate-limit vivem no main; o renderer
  // manda SÓ {localPath, tFonte, width} (nada de bytes: Files não atravessam
  // IPC; o disco é a fonte que sobrevive ao restart).
  captureFrame?: (opts: { localPath: string; tFonte: number; width: number }) => Promise<{
    ok: boolean;
    error?: string;
    frame?: { mime: string; width: number | null; height: number | null; sizeBytes: number; base64: string; cached: boolean };
  }>;
  // [t60] PASTA DO AGENTE — os 6 irmãos IPC (preload). O membro morto
  // readFileAsBase64 FOI REMOVIDO (d9): nunca existiu no preload nem no
  // main — interface honesta, sem promessa fantasma.
  pastaStatus?: () => Promise<{ granted: boolean; path: string | null; searchOutside?: string[] }>;
  listPasta?: () => Promise<{ error?: string; path?: string; entries?: PastaListEntry[]; ignoredCount?: number; truncated?: boolean }>;
  readPastaMedia?: (relPath: string) => Promise<{ error?: string; buffer?: ArrayBuffer; name?: string; size?: number }>;
  writePasta?: (opts: { name: string; text?: string; arrayBuffer?: ArrayBuffer; subfolder?: string; confirm?: boolean }) => Promise<{ error?: string; written?: string; needsConfirm?: boolean; path?: string; suggestion?: string }>;
  // [t68/d2] BUSCA-FORA — o nível a mais da concessão (UX da concessão):
  // raízes escolhidas pelo dono, leitura de mídia por nome SOMENTE.
  grantPastaSearchOutside?: () => Promise<{ granted: boolean; roots: string[] }>;
  revokePastaSearchOutside?: () => Promise<{ granted: boolean; roots: string[] }>;
  searchPastaOutside?: (query: string) => Promise<{ error?: string; query?: string; roots?: string[]; results?: PastaSearchResult[]; truncated?: boolean }>;
  readOutsideMedia?: (absPath: string) => Promise<{ error?: string; buffer?: ArrayBuffer; name?: string; size?: number; root?: string }>;
}

/** Entrada de mídia da listagem da pasta (o que o main devolve do scan). */
interface PastaListEntry {
  relPath: string;
  name: string;
  ext: string;
  kind: 'video' | 'audio' | 'image';
  size: number;
  mtime: number;
}

/** [t68/d2] Resultado da busca-fora: mídia por nome nas raízes autorizadas. */
interface PastaSearchResult {
  root: string;
  rootName: string;
  relPath: string;
  name: string;
  ext: string;
  kind: 'video' | 'audio' | 'image';
  size: number;
  mtime: number;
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

    // [t88] BATIMENTO DO PLANO: qualquer comando (leitura ou mutação) prova
    // que o plano em execução ainda respira — sem isto, o ócio contaria o
    // trabalho real como abandono.
    planMode.heartbeat();

    // [t88/P1] O CRITÉRIO DE PRONTO É VERIFICÁVEL PELO APP: antes de
    // despachar, o app MEDE a timeline e fecha o passo cujo critério já
    // está satisfeito. O deadlock lógico do campo ("timeline = 5,00 s" só
    // fecha depois do passo 2, então o passo 1 só podia terminar fazendo o
    // passo 2) morre aqui: o que já está pronto é reconhecido como pronto.
    if (planMode.phase() === 'executing') {
      const facts = measureTimelineFacts(ctx.getClips());
      const satisfied = planMode.closeAlreadySatisfiedSteps(facts);
      if (satisfied.closed > 0) {
        ctx.log(`[plano] ${satisfied.closed} passo(s) fechados pelo app: o critério de pronto já estava satisfeito (medido na timeline).`);
      }
    }

    // [t24/P0] PLAN MODE — o gate da máquina de estados, NO NÍVEL DA TOOL:
    // mutantes bloqueadas em planning/proposed (read-only de verdade, não
    // sugestão de prompt); em executing, passo corrente liberado e desvio
    // exige deviation_reason (EX 3). Leitura/análise/diálogo: livres (EX 1).
    // [t65/d4] sessionNames = os nomes REAIS do estado (clipes + mídia) —
    // a 1ª consulta de um plano RESTAURADO revalida os alvos contra eles.
    const sessionNames = [
      ...ctx.getClips().map((c) => c.name || ''),
      ...(ctx.getMediaLibrary?.() ?? []).map((m) => m.name || ''),
    ].filter((n) => n.length > 0);
    const planGate = planMode.checkToolGate(toolName, params, sessionNames);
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
        // [t65/d1] A PONTE AUTÔNOMA: o "arrastar" do agente — monta mídia DA
        // SESSÃO na timeline com routing por tipo e posicionamento que nunca
        // empilha (régua autonomiaGuard). MUTANTE: gate t24 no molde das irmãs.
        case 'timeline_add_clip':
          return timelineAddClipTool(ctx, params);
        // [t67/d3-d4] TRACKS CERTOS — a autoridade completa da barra:
        // cria/silencia-renomeia/apaga (guardas na lib, notas que ensinam).
        case 'timeline_add_track':
          return timelineAddTrackTool(ctx, params);
        case 'timeline_update_track':
          return timelineUpdateTrackTool(ctx, params);
        case 'timeline_remove_track':
          return timelineRemoveTrackTool(ctx, params);
        // [v1.7.7/campo] O DELETAR QUE FALTAVA — o pedido nº1 do campo:
        // um editor sem delete é um editor onde todo erro é permanente.
        // MUTANTE (está no MUTATING_TOOLS como a irmã remove_track).
        case 'timeline_remove_clip':
          return timelineRemoveClipTool(ctx, params);
        case 'timeline_remove_silences':
          return removeSilences(ctx, params);
        case 'timeline_remove_fillers':
          return removeFillers(ctx, params);
        case 'timeline_apply_pacing_curve':
          return applyPacingCurve(ctx, params);
        case 'timeline_apply_speed_ramping':
          return applySpeed(ctx, params);
        // [t51] pedido de campo: LER e EDITAR clipes individualmente —
        // transcrição das legendas, posição na preview, estilo, timing.
        case 'timeline_get_clips':
          return getClipsDetail(ctx, params);
        case 'timeline_update_clip':
          return updateClip(ctx, params);
        // [t56] QA visual PRÉ-EXPORT: roda os 8 checks da lib pura e devolve
        // relatório tipado + summary legível. READ-ONLY de verdade — não
        // entra em MUTATING_TOOLS; a IA lê `data` e corrige na sequência
        // com as tools de edição (o relatório ENSINA, nunca muta).
        case 'timeline_audit_visual':
          return auditVisualTool(ctx, params);

        // [t64] OS OLHOS: frame do FONTE no tempo T — READ-ONLY (fora do
        // MUTATING); o base64 vai no bulk (ponte externa vê, LLM interno não).
        case 'timeline_capture_frame':
          return captureFrameTool(ctx, params);

        // [v1.7.11/campo] O ESPELHO: frame COMPOSTO (compositor único do
        // preview/export) — a cura da edição cega que o dono pagou 2 reprovações.
        case 'timeline_capture_composite':
          return captureCompositeTool(ctx, params);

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
        // [t39] visual_inspect_frame / smart_blur / auto_reframe seguem
        // honest-fail (exigem VISÃO de frames — não há no harness). O
        // b-roll e o sticker SAÍRAM daqui: são REAIS agora (t36 + drawTextLayer).
        case 'visual_inspect_frame':
        case 'visual_apply_smart_blur':
        case 'visual_auto_reframe_vertical':
          return mediaAnalysisRequired(
            'análise visual dos frames (decodificação de vídeo)',
            // [t88/P2] A dica apontava "seekTo" — uma ação que NÃO EXISTE
            // para a IA (é um callback do harness, não uma tool): o campo
            // mediu e reclamou (P2 #12). A dica aponta para o que a IA
            // TEM: as tools de OLHO (o frame do fonte e a composição
            // renderizada).
            'Aponte para as tools de OLHO: timeline_capture_frame (o frame do FONTE no tempo T — passe o capture_address do relatório do timeline_audit_visual) ou timeline_capture_composite (a composição renderizada como o export mostra). A imagem chega no bulk.image_base64 para você OLHAR.'
          );
        case 'visual_insert_broll':
          return insertBroll(ctx, params);
        case 'visual_apply_punch_in':
          return applyPunchIn(ctx, params);
        case 'visual_apply_color_grading':
          // [t39] grading REAL: presets = transformações nos campos de cor do
          // clipe (o render compõe); .cube = parser honesto + LUT por pixel.
          return runVisualTool(ctx, 'visual_apply_color_grading', applyColorGrading, params);
        case 'visual_add_overlay_sticker':
          return runVisualTool(
            ctx,
            'visual_add_overlay_sticker',
            (clips, p) => addOverlaySticker(clips, p, stickerMakeCanvas()),
            params,
          );
        case 'visual_apply_effect':
          return runVisualTool(ctx, 'visual_apply_effect', applyClipEffect, params);
        case 'timeline_apply_transition':
          return runVisualTool(ctx, 'timeline_apply_transition', applyTimelineTransition, params);

        /* ---------------- Áudio ---------------- */
        // [t39] audio_match_beat_to_cuts REAL: beats sobre PCM decodificado
        // (janelas RMS + sanidade de BPM) → splits nos cortes.
        case 'audio_match_beat_to_cuts':
          return matchBeatsToCuts(ctx, params);
        // [t48] OS 5 HONEST-FAILS DE ÁUDIO MORREM AQUI: SFX sintetizado e
        // trilha procedural entram como CLIPES DE ÁUDIO REAIS na A2/A1
        // (o renderAudioMix já mistura todo clipe audível — régua t29),
        // ducking agenda o polígono de ganho no clipe, stems rebindam o
        // clipe de áudio com o stem processado, normalize mede LUFS do PCM
        // e aplica no volume REAL do clipe (prévia e export leem igual).
        case 'audio_insert_sfx':
          return insertSfxTool(ctx, params);
        case 'audio_add_background_music':
          return addBackgroundMusicTool(ctx, params);
        case 'audio_apply_auto_ducking':
          return applyAutoDuckingTool(ctx, params);
        case 'audio_separate_stems':
          return separateStemsTool(ctx, params);
        case 'audio_normalize_loudness':
          return normalizeLoudnessTool(ctx, params);
        // [t85/P0] A ANÁLISE DE ÁUDIO — o que o campo pediu e não existia:
        // envelope + fala + silêncios + ataques de sílaba, em UMA chamada.
        case 'audio_analyze_peaks':
          return analyzePeaksTool(ctx, params);
        // [t71] o MELHORADOR na mão da IA — o caminho PRIMÁRIO da
        // ratificação do dono ("o agente mesmo possa executar").
        case 'audio_enhance_voice':
          return enhanceVoiceTool(ctx, params);

        /* ---------------- Legendas ---------------- */
        case 'subtitle_generate_word_sync':
          return generateWordSync(ctx, params);
        // [t34] subtitle_apply_preset é REAL agora: cria clipes de legenda a
        // partir de segments, restyla os existentes da T1 ou desliga com
        // 'none' — o estilo visual vive no Clip.text (TextProps) e o render
        // desenha (drawTextLayer). [t48] o antigo "highlight_keywords segue
        // honest-fail" MORREU: é REAL agora (caso logo abaixo).
        case 'subtitle_apply_preset':
          return runVisualTool(ctx, 'subtitle_apply_preset', applyCaptionPreset, params);
        // [t48] highlight_keywords REAL: termos de impacto QUEIMADOS na
        // legenda (highlightKeywords no TextProps) — cor/caixa/brilho acesos
        // do nascedouro, pop no tempo da palavra; drawTextLayer única.
        case 'subtitle_highlight_keywords':
          return highlightKeywordsTool(ctx, params);
        // [t39] retention emojis REAIS: keywords de impacto (dinheiro/número/
        // emoção) recebem emoji NO TEMPO DA PALAVRA (word-sync t43) como
        // overlays flutuantes na T1 — stickers marcados que sobrevivem ao
        // 'none' das legendas.
        case 'subtitle_insert_retention_emojis':
          return runVisualTool(ctx, 'subtitle_insert_retention_emojis', insertRetentionEmojis, params);

        /* ---------------- Style DNA ---------------- */
        // [t54/C3-C4] AS 3 TOOLS DEIXAM DE SER PROMESSA: extract e export
        // medem DE VERDADE (lib styleAnalysis + PCM + frames em canvas); o
        // apply coreografa 4 blocos SEM re-disparar tools (chamada direta,
        // um plano só) dentro do ciclo t24/t25 — a tool já é MUTATING desde
        // o planMode t24, o lugar na máquina de confiança sempre existiu.
        case 'style_apply_dna_to_timeline':
          return styleApplyTool(ctx, params);
        case 'style_extract_from_finished_video':
          return styleExtractTool(ctx, params);
        case 'style_export_user_project_dna':
          return styleExportTool(ctx, params);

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
        // [v1.7.11/campo] A LISTA COMPLETA sem orçamento — o fim da
        // arqueologia de media_name (recusa limitada + contexto com "…").
        case 'media_list':
          return mediaListTool(ctx, params);

        /* [t60] PASTA DO AGENTE — 4 tools INTERNAL-ONLY (fora da ponte
           externa por decreto da Emenda A). status/list = leitura livre;
           import/export são MUTANTES (gate t24 no planMode). */
        case 'pasta_status':
          return pastaStatusTool(ctx);
        case 'pasta_list_media':
          // [t68/d2] params atravessam: search_outside é a rota de busca-fora
          return pastaListTool(ctx, params);
        case 'pasta_import_media':
          return pastaImportTool(ctx, params);
        case 'pasta_export_file':
          return pastaExportTool(ctx, params);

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
        // [v1.7.7/campo] AS CHAVES DO CADEADO — o deadlock de campo (plano
        // travado no passo que nunca conclui) morre aqui. Fora do
        // MUTATING_TOOLS: são GOVERNANÇA de sessão, não mutação de timeline
        // (o trabalho feito permanece; o que muda é o GATE).
        case 'plan_abort':
          return planMode.abort(String(params.reason ?? '').trim());
        case 'plan_skip_step':
          return planMode.skipCurrentStep(String(params.reason ?? '').trim());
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
          // [t88] O RENDER FECHA O PLANO: a fronteira é o render entregue
          // (feedback §3: "Plano em executing sem comando há N minutos (ou
          // após session_finish_and_render) deveria virar concluído/abandonado
          // sozinho"). Sem isto, o plano envenena a sessão seguinte inteira:
          // toda mutação futura é recusada com "não é a ferramenta do passo
          // corrente". O TRABALHO fica — só o gate morre.
          const abandoned = planMode.abandonAfterRender();
          return {
            ok: true,
            summary: `Hub de exportação aberto com a timeline do agente sincronizada no motor (ponte t32). Preset validado: ${preset.kind === 'audio' ? 'WAV (áudio)' : preset.format.toUpperCase()} · ${preset.shortSide}p · ${preset.fps}fps — o usuário escolhe o destino no diálogo.${abandoned.expired ? ' ' + (abandoned.summary ?? '') : ''}`,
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
  const timestamp = Number(params.timestamp);
  const split = splitSourceAt(clip, timestamp);
  if (!split) {
    return {
      ok: false,
      summary: `Timestamp ${timestamp}s fora do clipe ${clip.id} (${clip.startSec}s–${(clip.startSec + clip.durationSec).toFixed(2)}s).`,
    };
  }

  // [t90/P0] O SEGUNDO PEDAÇO NÃO VOLTA AO ZERO DA FONTE: os dois lados
  // apontam para trechos CONTÍGUOS do arquivo (`splitSourceAt` — a régua
  // do sourceOffset). Antes ambos herdavam o mesmo inPoint e o segundo
  // repetia o começo do arquivo na prévia e no export.
  const first = {
    ...clip,
    durationSec: split.first.durationSec,
    inPoint: split.first.inPoint,
    outPoint: split.first.outPoint,
  };
  const second = {
    ...clip,
    id: `${clip.id}_b${Date.now().toString(36).slice(-4)}`,
    name: `${clip.name} (2)`,
    startSec: split.second.startSec,
    durationSec: split.second.durationSec,
    inPoint: split.second.inPoint,
    outPoint: split.second.outPoint,
  };
  clips.splice(idx, 1, first, second);
  ctx.setClips(clips);
  worklogManager.logDecision('timeline_split_clip', params.reason || `Corte em ${timestamp}s`);

  return {
    ok: true,
    summary: `Clipe ${clip.id} dividido em ${timestamp}s (fonte ${split.cutSourceSec.toFixed(2)}s — o segundo trecho continua daqui, não do zero).`,
    data: {
      newClipIds: [first.id, second.id],
      cut_source_sec: Number(split.cutSourceSec.toFixed(3)),
    },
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

/* ------------------------------------------------------------------ */
/* [t65/d1] timeline_add_clip — o "arrastar" do agente. A régua é a     */
/* lib PURA autonomiaGuard (uma verdade só): resolução por NOME,       */
/* routing por tipo, compatibilidade DECLARADA (recusa que ensina),    */
/* posicionamento que NUNCA empilha, mediaKind SEMPRE preenchido.      */
/* ------------------------------------------------------------------ */
function timelineAddClipTool(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const mediaName = String(params.media_name ?? '').trim();
  const library = ctx.getMediaLibrary?.() ?? [];

  // §2.1 — o NOME é o contrato da sessão
  const resolution = resolveMediaByName(mediaName, library);
  if (resolution.ok !== true) {
    return { ok: false, summary: resolution.note };
  }
  const media = resolution.media;

  // [t79] POSIÇÃO NO NASCIMENTO — valida ANTES de qualquer mutação (a recusa
  // ensina; nada nasce meio-posicionado). Mesma régua do update_clip:
  // fração 0.02..0.98 do TOPO do frame → yEditor = (frac − 0.5) × 2, posLock.
  const birthPos = resolveCaptionPosition(params.position);
  if (birthPos === 'invalid') {
    return {
      ok: false,
      summary:
        `position "${String(params.position)}" inválida na criação — use 'top' (0.18), 'center' (0.5), 'bottom' (0.81) ou uma fração 0.02..0.98 do TOPO do frame (ex: '0.20' zona alta de fotos/b-roll, 'bottom' personagem ancorado embaixo). As constantes do seu formato vêm da skill de estilo.`,
    };
  }
  const birthX = (() => {
    const n = Number(params.x);
    return params.x !== undefined && Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : null;
  })();
  const birthZoom = (() => {
    const n = Number(params.zoom_pct);
    return params.zoom_pct !== undefined && Number.isFinite(n) ? Math.max(40, Math.min(200, n)) : null;
  })();
  const birthVol = (() => {
    const n = Number(params.volume);
    // [t82/P0] 0 = MUDO: o clamp antigo (piso 0.05) impedia a IA de
    // silenciar uma cama de música — o pedido "volume 0" virava −26 dB.
    // A prévia (harnessPreviewAudio) e o export (exportEngine) já tratam 0
    // como silêncio real (o export até fora o clipe da mixagem).
    return params.volume !== undefined && Number.isFinite(n) ? Math.max(0, Math.min(2.0, n)) : null;
  })();
  const birthName =
    typeof params.name === 'string' && params.name.trim() ? params.name.trim().slice(0, 60) : null;

  // §2.2 — routing por tipo + compatibilidade declarada
  const kind = (media.kind === 'audio' || media.kind === 'image' || media.kind === 'video'
    ? media.kind
    : 'video') as 'audio' | 'image' | 'video';
  // [t67/§4.3] a resolução contra a LISTA VIVA (a fonte única — ctx.getTracks,
  // default a espinha): id existente usa; id RECONHECÍVEL inexistente →
  // RECUSA QUE ENSINA apontando o timeline_add_track (criação de faixa é
  // mutação estrutural VISÍVEL — nada nasce às costas do dono); texto livre
  // → routing default por tipo (comportamento t65 intacto, declarado).
  const trackParam = typeof params.track === 'string' ? params.track.trim().toUpperCase() : '';
  const tracks = ctx.getTracks?.() ?? defaultHarnessTracks();
  let trackIndex: number;
  let targetId: string;
  if (trackParam) {
    const resolved = resolveTrackId(trackParam, tracks);
    if (resolved) {
      trackIndex = resolved.index;
      targetId = resolved.def.id;
    } else if (looksLikeTrackId(trackParam)) {
      return {
        ok: false,
        summary:
          `track "${trackParam}" ainda não existe — crie primeiro com timeline_add_track(kind='${kind === 'audio' ? 'audio' : 'video'}') ` +
          `e repita com o id que ela devolver. As faixas reais agora: ${tracks.map((t) => t.id).join(', ')}.`,
      };
    } else {
      targetId = trackForKind(kind);
      trackIndex = HARNESS_TRACK_INDEX[targetId];
    }
  } else {
    targetId = trackForKind(kind);
    trackIndex = HARNESS_TRACK_INDEX[targetId];
  }
  // [t67/§3.2] compatibilidade por CATEGORIA contra a lista (a régua
  // unificada — o mesmo allowedTrackIdsForClipCategory do drag humano).
  const allowed = allowedTrackIdsForClipCategory({ mediaKind: kind }, tracks);
  if (!allowed.includes(targetId)) {
    return {
      ok: false,
      summary:
        `track "${targetId}" não recebe ${kind} (legenda→texto · código/mídia→vídeo · áudio→áudio). ` +
        `Peça uma de: ${allowed.join(', ')} — ou omita o track e eu derivo pelo tipo.`,
    };
  }

  // §2.3 — posicionamento: start pedida (default: fim da track alvo) + nunca empilha
  const clips = ctx.getClips();
  const durInfo = clipDurationFor(media);
  const durationSec = Number.isFinite(Number(params.duration_sec)) && Number(params.duration_sec) > 0
    ? Number(params.duration_sec)
    : durInfo.durationSec;
  const trackEnd = clips
    .filter((c) => c.trackIndex === trackIndex)
    .reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0);
  const want = Number.isFinite(Number(params.start_sec)) ? Math.max(0, Number(params.start_sec)) : trackEnd;
  const slot = findHarnessSlot(clips, trackIndex, want, durationSec);

  // §2.2 — o clipe nasce com mediaKind SEMPRE (lição da ferida :388) +
  // [t79] NASCE POSICIONADO: y/x/posLock/zoomPct/volume/name na CRIAÇÃO —
  // a IA monta o frame da skill Dynamic Shorts em UM passo por elemento
  // (foto '0.20', personagem 'bottom', música music_* volume 0.7).
  const newClip = {
    ...buildHarnessClip({
      id: `clip_${Date.now().toString(36)}_${clips.length}`,
      name: birthName ?? media.name,
      mediaKind: kind,
      trackIndex,
      startSec: slot.start,
      durationSec,
      mediaUrl: media.objectUrl,
      inPointSec: Number.isFinite(Number(params.in_point_sec)) ? Math.max(0, Number(params.in_point_sec)) : undefined,
      outPointSec: Number.isFinite(Number(params.out_point_sec)) ? Number(params.out_point_sec) : undefined,
    }),
    ...(birthPos ? { y: birthPos.yEditor, x: birthX ?? 0, posLock: true } : {}),
    ...(birthX != null && !birthPos ? { x: birthX, posLock: true } : {}),
    ...(birthZoom != null ? { zoomPct: birthZoom } : {}),
    ...(birthVol != null ? { volume: birthVol } : {}),
  } as TimelineClipLite;

  const birthBits: string[] = [];
  if (birthPos) birthBits.push(`posição ${birthPos.label} (${(birthPos.fracTop * 100).toFixed(0)}% do topo) travada`);
  if (birthX != null && birthPos) birthBits.push(`x ${birthX}`);
  else if (birthX != null) birthBits.push(`x ${birthX} travado`);
  if (birthZoom != null) birthBits.push(`zoom ${birthZoom}%`);
  if (birthVol != null) {
    // [t82/P0] volume 0 = mudo (log10(0) daria -Infinity no relatório).
    birthBits.push(birthVol === 0 ? 'volume 0 (mudo)' : `volume ${(20 * Math.log10(birthVol)).toFixed(1)} dB (${(birthVol * 100).toFixed(0)}%)`);
  }
  if (birthName) birthBits.push(`nome "${birthName}"`);

  ctx.setClips([...clips, newClip]);
  ctx.log(
    `[t65] ${media.name} montado em ${targetId} @ ${slot.start.toFixed(2)}s (${durationSec.toFixed(2)}s · ${kind})` +
      (birthBits.length ? ` · [t79] ${birthBits.join(' · ')}` : ''),
  );
  worklogManager.logDecision(
    'timeline_add_clip',
    `"${birthName ?? media.name}" (${kind}) montado em ${targetId} @ ${slot.start.toFixed(1)}s — ${slot.moved ? 'reposicionado (nunca empilha)' : 'posição pedida'} · ${durInfo.note}` +
      (birthBits.length ? ` · ${birthBits.join(' · ')}` : ''),
  );

  const trackLabel = tracks[trackIndex]?.label ?? targetId;
  // [t88/P1] O DESVIO DE POSIÇÃO É DITO, NÃO INFERIDO: o campo perdeu um
  // clipe porque o add_clip deslocou pro vão livre e o resultado não dizia
  // o ponto PEDIDO nem o REAL (P1 #8 — "sem moved/actual_start"). Agora os
  // dois existem no data E o summary grita quando houve deslocamento.
  const requestedStart = Number.isFinite(Number(params.start_sec)) ? Math.max(0, Number(params.start_sec)) : null;
  return {
    ok: true,
    summary:
      `"${birthName ?? media.name}" montado em ${trackLabel}: ${slot.note} · duração ${durationSec.toFixed(2)}s (${durInfo.note})` +
      (birthBits.length ? ` · NASCEU COM: ${birthBits.join(', ')}` : '') +
      (slot.moved
        ? ` — ATENÇÃO: DESLOCADO (pedido ${requestedStart !== null ? requestedStart.toFixed(2) : 'fim da track'}s, REAL ${slot.start.toFixed(2)}s): o ponto pedido estava ocupado, fui pro vão livre mais próximo.`
        : '') +
      (!durInfo.measured ? ' ATENÇÃO: duração default — a mídia entrou sem medição.' : ''),
    data: {
      clip_id: newClip.id,
      media_name: media.name,
      kind,
      track: targetId,
      track_index: trackIndex,
      start_sec: Number(slot.start.toFixed(3)),
      // [t88/P1] o REAL e o PEDIDO, lado a lado — quem lê o resultado não
      // precisa adivinhar se o clipe foi deslocado.
      actual_start: Number(slot.start.toFixed(3)),
      requested_start: requestedStart !== null ? Number(requestedStart.toFixed(3)) : null,
      duration_sec: Number(durationSec.toFixed(3)),
      moved: slot.moved,
      duration_measured: durInfo.measured,
      ...(birthPos ? { position: { frac_top: birthPos.fracTop, y: birthPos.yEditor, x: birthX ?? 0, locked: true } } : {}),
      ...(birthZoom != null ? { zoom_pct: birthZoom } : {}),
      ...(birthVol != null ? { volume: birthVol } : {}),
    },
  };
}

/* ------------------------------------------------------------------ */
/* [t67/d3-d4] TRACKS CERTOS — as 3 tools de faixa (guardas na lib,      */
/* notas que ensinam; MUTATING no molde das irmãs — planMode).           */
/* ------------------------------------------------------------------ */

function timelineAddTrackTool(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const tracks = ctx.getTracks?.() ?? defaultHarnessTracks();
  const res = addHarnessTrack(
    tracks,
    String(params.kind ?? ''),
    params.label !== undefined ? String(params.label) : undefined,
  );
  if (!res.ok || !res.tracks || !res.track) {
    return { ok: false, summary: res.note };
  }
  ctx.setTracks?.(res.tracks);
  ctx.log(`[t67] ${res.note}`);
  worklogManager.logDecision('timeline_add_track', `${res.note} · faixas agora: ${res.tracks.map((t) => t.id).join(', ')}`);
  return {
    ok: true,
    summary:
      `${res.note}. Monte clipes nela com timeline_add_clip(track='${res.track.id}') ` +
      `ou mova os existentes com timeline_update_clip(track='${res.track.id}').`,
    data: {
      track_id: res.track.id,
      track_index: res.tracks.length - 1,
      kind: res.track.kind,
      label: res.track.label,
      tracks: res.tracks.map((t) => ({ id: t.id, kind: t.kind, label: t.label })),
    },
  };
}

function timelineUpdateTrackTool(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const tracks = ctx.getTracks?.() ?? defaultHarnessTracks();
  const patch: { muted?: boolean; hidden?: boolean; label?: string } = {};
  if (params.muted !== undefined) patch.muted = params.muted === true;
  if (params.hidden !== undefined) patch.hidden = params.hidden === true;
  if (params.label !== undefined && String(params.label).trim()) patch.label = String(params.label);
  if (!Object.keys(patch).length) {
    return { ok: false, summary: 'Nada a mudar — informe muted, hidden ou label (o estado da faixa, declarado).' };
  }
  const res = updateHarnessTrack(tracks, String(params.track ?? ''), patch);
  if (!res.ok || !res.tracks) {
    return { ok: false, summary: res.note };
  }
  ctx.setTracks?.(res.tracks);
  ctx.log(`[t67] ${res.note}`);
  worklogManager.logDecision('timeline_update_track', res.note);
  const idx = res.tracks.findIndex((t) => t.id.toUpperCase() === String(params.track ?? '').trim().toUpperCase());
  const def = idx >= 0 ? res.tracks[idx] : null;
  return {
    ok: true,
    summary: `${res.note}. ${def ? `A faixa agora: ${def.label}${def.muted === true ? ' · muda' : ''}${def.hidden === true ? ' · oculta' : ''}.` : ''}`.trim(),
    data: {
      track: def?.id,
      track_index: idx >= 0 ? idx : undefined,
      muted: def?.muted === true,
      hidden: def?.hidden === true,
      label: def?.label,
      tracks: res.tracks.map((t) => ({ id: t.id, kind: t.kind, label: t.label, muted: t.muted === true, hidden: t.hidden === true })),
    },
  };
}

function timelineRemoveTrackTool(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const tracks = ctx.getTracks?.() ?? defaultHarnessTracks();
  const clips = ctx.getClips();
  const res = removeHarnessTrack(tracks, String(params.track ?? ''), {
    clips: clips.map((c) => ({ id: String(c.id), trackIndex: Number(c.trackIndex) || 0 })),
    removeClips: params.remove_clips === true,
  });
  if (!res.ok || !res.tracks || !res.clips) {
    return { ok: false, summary: res.note };
  }
  // o REMAP honesto: o clipe removido sai E os das faixas seguintes sobem
  const removedIds = new Set(res.removedClipIds ?? []);
  const names = clips.filter((c) => removedIds.has(String(c.id))).map((c) => String(c.name ?? c.id));
  const nextClips = clips
    .filter((c) => !removedIds.has(String(c.id)))
    .map((c) => {
      const remapped = res.clips!.find((rc) => rc.id === String(c.id));
      return remapped ? { ...c, trackIndex: remapped.trackIndex } : c;
    });
  ctx.setTracks?.(res.tracks);
  ctx.setClips(nextClips);
  ctx.log(`[t67] ${res.note}`);
  worklogManager.logDecision(
    'timeline_remove_track',
    `${res.note}${names.length ? ` — ${removedClipsNote(names)}` : ''}`,
  );
  return {
    ok: true,
    summary: `${res.note}.${names.length ? ` ${removedClipsNote(names)}.` : ''} Faixas agora: ${res.tracks.map((t) => t.id).join(', ')}.`,
    data: {
      removed_track: String(params.track ?? '').trim().toUpperCase(),
      removed_clip_ids: res.removedClipIds ?? [],
      clips_remaining: nextClips.length,
      tracks: res.tracks.map((t) => ({ id: t.id, kind: t.kind, label: t.label })),
    },
  };
}

/**
 * [v1.7.7/campo] timeline_remove_clip — O DELETAR QUE FALTAVA.
 *
 * Evidência de campo (skill v1.8, Short GTA 6, 03/11): "Não existe remover
 * clipe nesta versão — testei timeline_remove_clip, timeline_delete_clip,
 * timeline_clear_track e visual_remove_broll: nenhum existe". A IA inventou
 * contornos (caractere zero-width pra "apagar" texto, clipe estacionado em
 * x:1 fora do quadro) e o dono apagou na mão o que sobrou.
 *
 * Contrato: clip_id OU clip_ids (lote). Ids inexistentes são REPORTADOS sem
 * abortar o lote (a recusa parcial ensina). Nomes de tudo que sai vão pro
 * worklog — delete sem auditoria não existe nesta casa. Lote GRANDE (≥10)
 * exige confirm:true (o gate devolve a lista primeiro — mesma régua das
 * irmãs destrutivas). O que fica, fica: vizinhos não se movem, nada é
 * re-cronometrado.
 */
function timelineRemoveClipTool(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  // §1 — os ids pedidos (clip_id singular OU clip_ids em lote)
  const wanted: string[] = [];
  if (typeof params.clip_id === 'string' && params.clip_id.trim()) wanted.push(params.clip_id.trim());
  if (Array.isArray(params.clip_ids)) {
    for (const id of params.clip_ids) {
      if (typeof id === 'string' && id.trim()) wanted.push(id.trim());
    }
  }
  // dedup preservando ordem
  const uniqueWanted = Array.from(new Set(wanted));
  if (uniqueWanted.length === 0) {
    return {
      ok: false,
      summary:
        'Informe clip_id (um) ou clip_ids (lote) — os ids vêm do timeline_get_clips / ponte_get_context. Ex.: {"clip_ids": ["clip_a1b2_0", "clip_a1b2_1"]}.',
    };
  }

  const clips = ctx.getClips();
  if (!clips.length) {
    return { ok: false, summary: 'Timeline vazia — nada a remover.' };
  }

  // §2 — resolve cada id contra a lista viva
  const byId = new Map(clips.map((c) => [String(c.id), c]));
  const toRemove = uniqueWanted.map((id) => byId.get(id)).filter((c): c is NonNullable<typeof c> => Boolean(c));
  const missing = uniqueWanted.filter((id) => !byId.has(id));

  if (toRemove.length === 0) {
    return {
      ok: false,
      summary:
        `Nenhum dos ids existe na timeline (${uniqueWanted.map((id) => `"${id}"`).join(', ')}). ` +
        `Os ids reais estão no timeline_get_clips — a lista viva tem ${clips.length} clipe(s).`,
    };
  }

  // §3 — gate do lote grande (destrutivo auditável, molde das irmãs):
  // ≥10 clipes numa tacada exige a aprovação do USUÁRIO — a 1ª chamada
  // devolve a lista e o porquê; lotes pequenos executam direto (worklog audita).
  // [t82/P0] `confirm: true` NÃO se auto-aprova: sem o SIM do usuário
  // registrado na sessão, o lote não sai (o furo era a IA escrever a flag).
  if (toRemove.length >= 10) {
    const gk = 'timeline_remove_clip:lote';
    if (isGateApproved(gk, 'timeline_remove_clip')) {
      ctx.log('confirmação do usuário aplicada (gate de lote)');
    } else {
      rememberGate('timeline_remove_clip');
      const lista =
        `Gate de remoção em lote: ${toRemove.length} clipes selecionados ` +
        `(${toRemove.map((c) => `"${c.name ?? c.id}"`).slice(0, 12).join(', ')}${toRemove.length > 12 ? ` …(+${toRemove.length - 12})` : ''}). `;
      const data = { gate: 'remove-clip-batch', count: toRemove.length, clip_ids: toRemove.map((c) => String(c.id)) };
      if (params.confirm === true) {
        return {
          ok: false,
          summary: lista + gateSelfApprovalRefusal(gk, 'confirm'),
          data,
        };
      }
      return {
        ok: false,
        summary:
          lista +
          'Pergunte ao usuário com session_ask_clarification (inclua gate_key: "' +
          gk +
          '") e, quando ele responder SIM, reenvie com confirm: true — a remoção é definitiva e auditada no worklog.',
        data,
      };
    }
  }

  // §4 — a remoção: o que fica, fica (nada re-cronometrado)
  const removedIds = new Set(toRemove.map((c) => String(c.id)));
  const nextClips = clips.filter((c) => !removedIds.has(String(c.id)));
  const names = toRemove.map((c) => String(c.name ?? c.id));
  ctx.setClips(nextClips);

  const removedNote =
    names.length === 1
      ? `"${names[0]}"`
      : `${names.length} clipes (${names.slice(0, 6).map((n) => `"${n}"`).join(', ')}${names.length > 6 ? ` …(+${names.length - 6})` : ''})`;
  worklogManager.logDecision('timeline_remove_clip', `removido(s) ${removedNote} — restam ${nextClips.length}`);
  ctx.log(`[v1.7.7] removido(s) ${removedNote}`);

  const missingNote = missing.length
    ? ` ATENÇÃO: ${missing.length} id(s) não existiam e foram ignorados (${missing.map((m) => `"${m}"`).join(', ')}).`
    : '';
  return {
    ok: true,
    summary: `Removido(s): ${removedNote}. Restam ${nextClips.length} clipe(s) na timeline — os vizinhos não se moveram.${missingNote}`,
    data: {
      removed_clip_ids: toRemove.map((c) => String(c.id)),
      removed_names: names,
      missing_ids: missing,
      clips_remaining: nextClips.length,
    },
  };
}

/**
 * Remoção de silêncios REAL: decodifica o áudio do arquivo original
 * (WebAudio) e reconstrói o clipe mantendo apenas os segmentos de fala.
 */
async function removeSilences(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  // [r16/d5] motion DECRETADO OFF no v1 (isolamento do t64): a tool recusa
  // honesta ANTES de qualquer decodificação — sem teatro de "vou fazer".
  if (params.motion === true) {
    return {
      ok: false,
      summary:
        'Corte por MOVIMENTO (motion) ainda não existe nesta versão — decretado OFF no veredito r16/d5 (isolamento do t64 na v1, entra no v1.1). ' +
        'Nesta versão o auto-cut corta por SILÊNCIO com margem adaptativa (padding_curve), que já está ligada por default. ' +
        'Rerode sem motion para o corte por silêncio.',
    };
  }
  const paddingCurve = params.padding_curve === 'fixed' ? 'fixed' : 'adaptive'; // [r16/A.3] default da tool = adaptive (d5)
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

  ctx.log(`decodificando áudio de "${file.name}" (${(file.size / 1024 / 1024).toFixed(1)} MB, margem ${paddingCurve})…`);
  const analysis = await analyzeSilences(file, {
    thresholdDb: Number(params.threshold_db ?? -32),
    minSilenceSec: Number(params.min_silence_duration ?? 0.35),
    paddingSec: Number(params.padding_ms ?? 80) / 1000,
    paddingCurve, // [r16/A.3] 'adaptive' = margem por bloco (clamp 0,5×–1,5×)
  });

  if (!analysis.ok) {
    return { ok: false, summary: `Análise de áudio falhou: ${analysis.error}` };
  }

  const speechSegments = analysis.segments.filter((s: AudioSegment) => s.speech);
  if (speechSegments.length === 0) {
    return { ok: false, summary: 'Nenhuma fala detectada no arquivo (tudo é silêncio abaixo do threshold). Nada foi alterado.' };
  }

  // [t90/P0] O RECORTE É DO CLIPE, NÃO DO ARQUIVO INTEIRO: o alvo pode ser
  // um pedaço da fonte (split/trim). A análise é do arquivo; a edição vale
  // dentro do trecho que ESTE clipe consome ([inPoint, outPoint)) e os
  // novos clipes nascem apontando para o trecho da fonte — nunca para 0.
  const targetIn = clipInPointOf(target);
  const targetOut = Math.max(targetIn + 0.001, clipOutPointOf(target));
  const targetSpeed = clipSpeedOf(target);
  const materialSec = targetOut - targetIn;
  const windowSpeech = speechSegments
    .map((s: AudioSegment) => ({ start: Math.max(s.start, targetIn), end: Math.min(s.end, targetOut) }))
    .filter((s) => s.end - s.start >= 0.02);
  if (windowSpeech.length === 0) {
    return {
      ok: false,
      summary: `Nenhuma fala detectada no TRECHO deste clipe (fonte ${targetIn.toFixed(2)}s–${targetOut.toFixed(2)}s). Nada foi alterado.`,
    };
  }

  const removedSec = materialSec - windowSpeech.reduce((a, s) => a + (s.end - s.start), 0);
  const removedPct = (removedSec / materialSec) * 100;

  // mutação destrutiva abrangente exige confirmação explícita
  // [t82/P0] `confirmed: true` NÃO se auto-aprova: o gate SEMPRE roda e só
  // cede ao plano aprovado ou ao SIM do usuário registrado na sessão.
  if (removedPct > 20) {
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
    } else if (isGateApproved(gk, 'timeline_remove_silences')) {
      // [t82/P0] o SIM do usuário tem precedência sobre a divergência do
      // plano: ele viu o número real e aprovou — o RE-ARMADO espera isso.
      ctx.log('confirmação prévia do usuário aplicada (gate)');
    } else if (planGate.reason === 'divergence') {
      return {
        ok: false,
        summary: `RE-ARMADO — divergência material do que foi aprovado no plano: a estimativa aprovada era ~${planGate.approvedPct ?? '?'}%, a análise real encontrou ${removedPct.toFixed(0)}% (${removedSec.toFixed(1)}s de ${materialSec.toFixed(1)}s do trecho do clipe). O gate volta a exigir confirmação explícita: pergunte ao usuário com session_ask_clarification (gate_key: "${gk}") e, no SIM, reexecute com confirmed: true — ou re-proponha o plano com a estimativa corrigida.`,
      };
    } else {
      rememberGate('timeline_remove_silences');
      const impacto = `A remoção de silêncios descartaria ${removedPct.toFixed(0)}% do trecho do clipe (${removedSec.toFixed(1)}s de ${materialSec.toFixed(1)}s). `;
      if (params.confirmed === true) {
        // [t82/P0] a IA se auto-aprovou: a flag sozinha não libera a mutação.
        return { ok: false, summary: impacto + gateSelfApprovalRefusal(gk, 'confirmed') };
      }
      return {
        ok: false,
        summary: impacto + `Pergunte ao usuário com session_ask_clarification (inclua gate_key: "${gk}") e, quando ele responder SIM, reexecute esta MESMA ferramenta com os MESMOS parâmetros + confirmed: true.`,
      };
    }
  }

  // aplica: clipe alvo vira uma sequência de clipes (um por segmento de fala)
  const others = clips.filter((c) => c.id !== target.id);
  let cursor = target.startSec;
  const newClips: TimelineClipLite[] = windowSpeech.map((seg, i) => {
    const sourceDur = seg.end - seg.start;
    const dur = sourceDur / targetSpeed;
    const nc: TimelineClipLite = {
      ...target,
      id: `${target.id}_s${i}_${Date.now().toString(36).slice(-4)}`,
      name: `${target.name} · fala ${i + 1}`,
      startSec: cursor,
      durationSec: dur,
      // [t90/P0] o clipe novo aponta para o TRECHO da fonte que ele canta
      inPoint: seg.start,
      outPoint: seg.end,
      notes: `keep ${seg.start.toFixed(2)}s–${seg.end.toFixed(2)}s do original`,
    };
    cursor += dur;
    return nc;
  });

  ctx.setClips([...others, ...newClips]);
  // [t84/P0] O MAPA — o campo pediu o mapa e não recebeu: a IA ficava sem
  // saber QUAL clipe novo é QUAL trecho de fala (e sem os tempos na
  // TIMELINE). O mapa amarra os três: o trecho no arquivo original, o
  // clipe novo que o carrega e onde ele ficou na timeline.
  const mapaFala = buildFalaMapa(
    windowSpeech.map((s) => ({ start: s.start, end: s.end })),
    newClips.map((c) => ({ id: c.id, startSec: c.startSec, durationSec: c.durationSec }))
  );
  const mapaCortado = buildCortadoMapa(
    analysis.segments
      .filter((s) => !s.speech)
      .map((s) => ({ start: Math.max(s.start, targetIn), end: Math.min(s.end, targetOut) }))
      .filter((s) => s.end > s.start)
  );
  const resumoMapa = mapaResumo(mapaFala);
  worklogManager.logDecision(
    'timeline_remove_silences',
    `${windowSpeech.length} segmentos de fala mantidos; ${removedSec.toFixed(1)}s de silêncio removidos (${removedPct.toFixed(0)}%)`
  );

  // [r17/t66·d3] CONFERÊNCIA PÓS-EDIÇÃO — re-transcreve o material EDITADO e
  // compara com a prévia da sessão (padrão do ref claude-video-editor, com
  // crédito). A edição JÁ está aplicada: a conferência RELATA (contradiction
  // é DISTINCTO de skipped — o envelope _operation da ref davinci-resolve-mcp
  // que o líder anotou, aqui aplicado à edição). verify:false desliga.
  let verification: Record<string, unknown> | undefined;
  if (params.verify !== false) {
    verification = await verifyEditedClip(
      ctx,
      file,
      target.mediaUrl!,
      windowSpeech.map((s) => [s.start, s.end] as [number, number]),
      'remove_silences'
    );
  }

  return {
    ok: true,
    summary:
      `Silêncios removidos: ${windowSpeech.length} segmentos de fala mantidos, ${removedSec.toFixed(1)}s cortados (${removedPct.toFixed(0)}% de ${materialSec.toFixed(1)}s do trecho do clipe). Duração da fala: ${windowSpeech.reduce((a, s) => a + (s.end - s.start), 0).toFixed(1)}s.` +
      resumoMapa +
      (verification ? ` CONFERÊNCIA PÓS-EDIÇÃO: ${(verification as any).status}${(verification as any).note ? ' — ' + String((verification as any).note).slice(0, 200) : ''}.` : ''),
    data: {
      segments: windowSpeech.map((s) => ({ start: Number(s.start.toFixed(3)), end: Number(s.end.toFixed(3)) })),
      // [t84/P0] o mapa que faltava (fala ⇄ clipe novo ⇄ timeline) + o que
      // saiu (os trechos cortados) — a IA pode editar um bloco específico
      // pelo id, sem descobrir ids por dedução.
      speech_segments: mapaFala,
      removed_ranges: mapaCortado,
      clips_created: mapaFala.map((m) => m.clip_id),
      new_duration_sec: Number(mapaFala.reduce((a, m) => a + m.dur, 0).toFixed(2)),
      removedSec: Number(removedSec.toFixed(2)),
      originalDurationSec: Number(materialSec.toFixed(2)),
      ...(verification ? { verification } : {}),
    },
  };
}

/**
 * [t90/P0] O PACING É RETIME, NÃO CORTE NOVO.
 *
 * O schema prometia "cadência média de cortes" com
 * `target_avg_shot_duration_sec`/`style_preset`; o dispatch caía no
 * `applySpeed`, que ignorava os dois e aplicava 1,5× fixo. Aqui o alvo é
 * honrado: as tomadas de V1 são ACELERADAS até a média alvo, com teto por
 * preset, e o retorno declara média antes/depois + residual. Nenhum corte
 * novo é criado (`cuts_created: 0`) — dividir um clipe contínuo produziria
 * o MESMO vídeo (seria outra mentira). Para cortes reais existem
 * `timeline_remove_silences`, `timeline_remove_fillers` e b-roll.
 *
 * A curva explícita por `segments` continua existindo (compatibilidade):
 * é outra intenção e as duas formas não se misturam na mesma chamada.
 */
function applyPacingCurve(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const clips = [...ctx.getClips()];
  const segments = Array.isArray(params.segments) ? params.segments : [];
  const rawTarget = params.target_avg_shot_duration_sec;
  const hasTarget = rawTarget !== undefined && rawTarget !== null && String(rawTarget).trim() !== '';
  const hasPreset = typeof params.style_preset === 'string' && params.style_preset.trim() !== '';

  if (segments.length > 0) {
    if (hasTarget) {
      return {
        ok: false,
        summary:
          'pacing curve aceita UMA forma por chamada: (1) alvo médio (target_avg_shot_duration_sec e/ou style_preset) — retime as tomadas; ' +
          'ou (2) segments [{start_sec,end_sec,speed}] — curva explícita por trecho. ' +
          'As duas juntas são ambíguas: escolha a intenção e chame de novo.',
      };
    }
    return applySpeed(ctx, params);
  }

  const plan = planPacingCurve(clips, {
    targetAvgShotDurationSec: hasTarget ? Number(rawTarget) : undefined,
    stylePreset: hasPreset ? String(params.style_preset) : undefined,
  });
  if (!plan.ok) {
    return { ok: false, summary: plan.refusal ?? 'Pacing inválido.' };
  }
  if (plan.changes.length > 0) ctx.setClips(plan.clips);

  const phrase = describePacingPlan(plan);
  worklogManager.logDecision('timeline_apply_pacing_curve', phrase.split('\n')[0].slice(0, 220));

  return {
    ok: true,
    summary: phrase,
    data: {
      target_avg_shot_duration_sec: plan.targetSec,
      style_preset: plan.preset,
      max_speed: plan.maxSpeed,
      eligible_shots: plan.eligible,
      avg_before_sec: plan.avgBeforeSec,
      avg_after_sec: plan.avgAfterSec,
      v1_duration_before_sec: plan.v1BeforeSec,
      v1_duration_after_sec: plan.v1AfterSec,
      timeline_duration_before_sec: plan.timelineBeforeSec,
      timeline_duration_after_sec: plan.timelineAfterSec,
      cuts_created: plan.cutsCreated,
      changes: plan.changes,
      skipped: plan.skipped,
      notes: plan.notes,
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
        const rawDur = (e - s) * clipSpeedOf(clip); // duração no material original
        out.push({
          ...clip,
          id: `${clip.id}_p${i}_${Date.now().toString(36).slice(-4)}`,
          startSec: s,
          durationSec: rawDur / speed,
          speed,
          // [t90/P0] o pedaço mantém o TRECHO da fonte (o split da curva
          // não pode voltar ao zero do arquivo)
          inPoint: sourceTimeAt(clip, s),
          outPoint: sourceTimeAt(clip, e),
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

  // [t82/P0] `speed_multiplier` é o nome CANÔNICO do schema (o que a ponte
  // e a IA mandam) — antes ele era ignorado aqui e o executor caía no
  // default 1.5: o agente pedia 2x e o app aplicava 1.5x, em silêncio.
  const speedRaw = Number(params.speed_multiplier ?? params.speed ?? params.speed_factor ?? 1.5);
  const speed = Number.isFinite(speedRaw) && speedRaw > 0 ? speedRaw : 1.5;
  // sem clip_id = intenção explícita de acelerar a TRACK INTEIRA — sempre abrangente,
  // mesmo que exista um único clipe (1 clipe que cobre a timeline é o vídeo todo)
  const isWholeTrack = !params.clip_id;

  // [t82/P0] `confirmed: true` NÃO se auto-aprova: o gate sempre roda e só
  // cede ao plano aprovado ou ao SIM do usuário registrado na sessão.
  if (isWholeTrack) {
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
    } else if (isGateApproved(gk, 'timeline_apply_speed_ramping')) {
      // [t82/P0] o SIM do usuário tem precedência sobre a divergência.
      ctx.log('confirmação prévia do usuário aplicada (gate)');
    } else if (planGate.reason === 'divergence') {
      return {
        ok: false,
        summary: `RE-ARMADO — divergência material do que foi aprovado no plano: speed aprovado ${planGate.approvedSpeed}x, chamada real ${speed}x em TODOS os ${target.length} clipe(s). O gate volta a exigir confirmação explícita: pergunte com session_ask_clarification (gate_key: "${gk}") e, no SIM, reexecute com confirmed: true — ou re-proponha o plano com o valor corrigido.`,
      };
    } else {
      rememberGate('timeline_apply_speed_ramping');
      const impacto = `Você está prestes a aplicar ${speed}x em TODOS os ${target.length} clipe(s) da track principal — isso acelera o vídeo inteiro, inclusive os melhores momentos. `;
      if (params.confirmed === true) {
        return { ok: false, summary: impacto + gateSelfApprovalRefusal(gk, 'confirmed') };
      }
      return {
        ok: false,
        summary: impacto + `Pergunte ao usuário com session_ask_clarification (inclua gate_key: "${gk}") e, quando ele responder SIM, reexecute com confirmed: true. Alternativa: use segments:[{start_sec,end_sec,speed}] para uma curva de cadência seletiva.`,
      };
    }
  }

  const durBefore = totalTimelineDuration(ctx);
  for (const c of target) {
    // [t90/P0] a duração nova vem do TRECHO DA FONTE (duration × speed),
    // não da duração atual: aplicar 2× sobre um clipe já em 1,5× não pode
    // encolher duas vezes.
    c.durationSec = clipSourceDurationOf(c) / speed;
    c.speed = speed;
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

  // [t67/d6b] régua única do campo: o punch-in respeita o MESMO teto/piso
  // do update_clip (40..200) — um só instrumento de zoom no app.
  const zoom = Math.min(200, Math.max(40, Number(params.zoom_pct) || 108));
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
    {
      headline: params.headline,
      animation_style: params.animation_style,
      background: params.background,
      // [t52] física & efeito — hints opcionais da tool seguem pro spec
      intensity: params.intensity,
      easing: params.easing,
      direction: params.direction,
      impactCount: params.impact_count ?? params.impactCount,
      prefix: params.prefix,
      suffix: params.suffix,
      decimals: params.decimals,
      stiffness: params.stiffness,
      damping: params.damping,
    },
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

/* ------------------------------------------------------------------ */
/* [t51] Leitura & edição cirúrgica de UM clipe (pedido de campo:      */
/* "o agente consegue ler a transcrição das legendas? e modificá-las   */
/* individualmente? colocar no lugar certo na preview?")               */
/* ------------------------------------------------------------------ */

/** Classificação honesta do clipe — mesma régua do TimelineCodeView. */
function clipKindOf(c: TimelineClipLite): 'caption' | 'motion' | 'media' | 'audio' {
  const isCap = c.isCaption === true || (!!c.text && !c.mediaUrl && !c.tsxCode);
  if (isCap) return 'caption';
  if (c.tsxCode || c.code) return 'motion';
  if ((c as any).mediaKind === 'audio' || c.trackIndex === 3 || c.trackIndex === 4) return 'audio';
  return 'media';
}

function getClipsDetail(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const todos = [...ctx.getClips()];
  const totalTimeline = todos.length;
  const faixas = Array.from(new Set(todos.map((c) => c.trackIndex))).sort((a, b) => a - b);
  // [t87/P0] A LISTA DIZ O QUE NÃO DEVOLVEU (o campo: "cortado silenciosamente
  // para mim é igual a não existir"). Os filtrosapplied são nomeados, o total
  // é declarado e a página pode ser pedida (offset/limit).
  const filtros: string[] = [];
  let clips = todos;

  if (params.clip_id) {
    filtros.push(`clip_id=${params.clip_id}`);
    clips = clips.filter((c) => c.id === String(params.clip_id));
    if (clips.length === 0) {
      return {
        ok: false,
        summary:
          `Clipe "${params.clip_id}" não encontrado — a timeline tem ${totalTimeline} clipe(s)` +
          `${faixas.length ? ` em ${faixas.length} faixa(s) (${faixas.join(', ')})` : ''}. ` +
          `Rode timeline_get_clips sem filtros (ou ponte_get_context) para ver os ids reais da timeline.`,
      };
    }
  } else {
    if (params.kind) {
      filtros.push(`kind=${params.kind}`);
      clips = clips.filter((c) => clipKindOf(c) === String(params.kind));
    }
    if (params.track_index != null && Number.isFinite(Number(params.track_index))) {
      filtros.push(`track_index=${params.track_index}`);
      clips = clips.filter((c) => c.trackIndex === Number(params.track_index));
    }
  }

  const offset = Math.max(0, Number(params.offset) || 0);
  const limit = Math.max(1, Math.min(200, Number(params.limit) || 200));
  const ordenados = clips.sort((a, b) => a.trackIndex - b.trackIndex || a.startSec - b.startSec);
  const pagina = ordenados.slice(offset, offset + limit);
  const verdade = clipListTruth({
    total: totalTimeline,
    filtered: ordenados.length,
    returned: pagina.length,
    offset,
    limit,
    filters: filtros,
    tracks: faixas,
  });

  const out = pagina
    .map((c) => {
      const kind = clipKindOf(c);
      const base: Record<string, any> = {
        id: c.id,
        name: c.name,
        kind,
        track_index: c.trackIndex,
        start_sec: Number(c.startSec.toFixed(3)),
        end_sec: Number((c.startSec + c.durationSec).toFixed(3)),
        duration_sec: Number(c.durationSec.toFixed(3)),
      };
      if (c.notes) base.notes = c.notes;
      // [t79] POSIÇÃO DE TODO CLIPE — mídia, personagem e motion inclusos.
      // Antes só legenda reportava posição: a IA montava o frame da skill
      // Dynamic Shorts e auditava ÀS CEGAS (fotos/poses invisíveis ao
      // get_clips). Mesma forma para todo kind: y na convenção do editor
      // (−1 topo · 0 centro · +1 base), frac_top na régua do param position
      // (0.02..0.98 do TOPO — o inverso: frac_top = (y + 1) / 2), posLock.
      const yOf = c.y ?? null;
      base.position = {
        x: c.x ?? 0,
        y: yOf,
        ...(yOf != null ? { frac_top: Number(((yOf + 1) / 2).toFixed(3)) } : {}),
        locked: c.posLock === true,
      };
      if (kind === 'caption') {
        base.text = c.text?.content ?? '';
        if (c.text) {
          base.style = {
            font_size: c.text.size,
            color: c.text.color,
            background: c.text.bg || '',
            uppercase: c.text.uppercase === true,
            bold: c.text.bold,
            stroke_w: c.text.strokeW,
            highlight: c.text.highlight,
            highlight_color: c.text.highlightColor || '',
          };
        }
      } else if (kind === 'motion') {
        base.motion = {
          template: c.code?.template ?? 'fallback',
          headline: c.code?.headline ?? '',
          background: c.code?.background ?? '',
          has_tsx: !!c.tsxCode,
        };
        if (c.zoomPct != null) base.zoom_pct = c.zoomPct;
      } else {
        if (c.speed != null) base.speed = c.speed;
        if (c.zoomPct != null) base.zoom_pct = c.zoomPct;
      }
      // [t79] o volume REAL do clipe (prévia e export leem o mesmo campo) —
      // a IA audita a cama de música (0.7 ≈ −3 dB da skill) sem palpite.
      if (c.volume != null) base.volume = c.volume;
      return base;
    });

  return {
    ok: true,
    // [t87/P0] a linha diz o que veio E o que não veio — o vazio tem nome e
    // chão (o total e as faixas), o corte tem o próximo passo (offset).
    summary: verdade.summary,
    data: {
      clips: out,
      total: totalTimeline,
      filtered: ordenados.length,
      returned: out.length,
      truncated: verdade.truncated,
      next_offset: verdade.nextOffset,
      filters: filtros,
      tracks: faixas,
      ...(verdade.vazio ? { vazio: verdade.vazio } : {}),
    },
  };
}

function updateClip(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const clips = [...ctx.getClips()];
  const idx = clips.findIndex((c) => c.id === String(params.clip_id || ''));
  if (idx < 0) {
    return {
      ok: false,
      summary: `Clipe "${params.clip_id}" não encontrado — rode timeline_get_clips para ver os ids reais antes de editar.`,
    };
  }

  const cur = clips[idx];
  const kind = clipKindOf(cur);
  const next: TimelineClipLite = { ...cur };
  const changes: string[] = [];
  const num = (v: unknown, lo: number, hi: number): number | null => {
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    return Math.max(lo, Math.min(hi, n));
  };

  /* ---- [v1.7.11/campo] REJEIÇÃO HONESTA de chave desconhecida ----
   * O teste provou o furo: um update com chave inválida (ex.: "size" em vez
   * de "font_size") voltava {ok:true, changes:[]} — a IA acreditava que
   * aplicou e o dono via o erro no render. Agora a chave é NOMEADA com o
   * nome certo ensinado (aliases camelCase são aceitos e normalizados). */
  {
    const known = new Set([
      'clip_id', 'track', 'text', 'name', 'start_sec', 'duration_sec', 'position', 'x',
      'font_size', 'fontSize', 'color', 'background', 'uppercase', 'stroke_w', 'strokeW',
      'stroke_color', 'strokeColor', 'font', 'shadow', 'bold', 'italic',
      'highlight', 'highlight_color', 'highlightColor', 'highlight_anim', 'highlightAnim',
      'speed', 'zoom_pct', 'volume', 'motion_template', 'motion_intensity', 'motion_easing',
      'motion_direction', 'headline', 'notes', 'deviation_reason', 'confirmed',
    ]);
    const alias: Record<string, string> = {
      size: 'font_size',
      fontsize: 'font_size',
      strokewidth: 'stroke_w',
      strokecolor: 'stroke_color',
      highlightanimation: 'highlight_anim',
    };
    const unknown = Object.keys(params).filter((k) => !known.has(k));
    if (unknown.length > 0) {
      const hints = unknown.map((k) => {
        const direct = alias[k.toLowerCase()];
        return direct ? `"${k}" → use "${direct}"` : `"${k}"`;
      });
      return {
        ok: false,
        summary:
          `Chave(s) desconhecida(s) no timeline_update_clip: ${hints.join('; ')}. ` +
          `Aceitas: clip_id, track, text, name, start_sec, duration_sec, position, x, font_size, color, background, uppercase, stroke_w, stroke_color, font, shadow, bold, italic, highlight, highlight_color, highlight_anim, speed, zoom_pct, volume, motion_template, motion_intensity, motion_easing, motion_direction, headline, notes. ` +
          `Chave de estilo em clipe que não é legenda não tem efeito — verifique o kind no timeline_get_clips.`,
      };
    }
  }

  /* ---- [t67/d2] FAIXA: o clipe MUDA de camada (o "arrumar" do dono) ----
   * Resolução contra a LISTA VIVA (a fonte única) + compatibilidade por
   * CATEGORIA (a régua unificada — o mesmo guard do drag humano). */
  if (params.track !== undefined && params.track !== null && String(params.track).trim() !== '') {
    const tracks = ctx.getTracks?.() ?? defaultHarnessTracks();
    const trackParam = String(params.track).trim().toUpperCase();
    const resolved = resolveTrackId(trackParam, tracks);
    if (!resolved) {
      const hint = looksLikeTrackId(trackParam)
        ? ` — crie primeiro com timeline_add_track(kind='${(cur as TimelineClipLite).mediaKind === 'audio' ? 'audio' : 'video'}')`
        : '';
      return {
        ok: false,
        summary: `Faixa "${String(params.track)}" não existe${hint}. As faixas reais: ${tracks.map((t) => t.id).join(', ')}.`,
      };
    }
    const allowed = allowedTrackIdsForClipCategory(cur, tracks);
    if (!allowed.includes(resolved.def.id)) {
      return {
        ok: false,
        summary:
          `Faixa "${resolved.def.id}" não recebe este clipe (${kind === 'caption' ? 'legenda → faixa de texto' : kind === 'motion' ? 'código → faixa de vídeo' : (cur as TimelineClipLite).mediaKind === 'audio' ? 'áudio → faixa de áudio' : 'mídia → faixa de vídeo'}). ` +
          `Peça uma de: ${allowed.join(', ') || '(nenhuma — crie com timeline_add_track)'}.`,
      };
    }
    if (resolved.index !== cur.trackIndex) {
      const from = tracks[cur.trackIndex]?.id ?? String(cur.trackIndex);
      next.trackIndex = resolved.index;
      changes.push(`faixa ${from}→${resolved.def.id}`);
    }
  }

  /* ---- tempo & identidade (todo clipe) ---- */
  if (typeof params.name === 'string' && params.name.trim()) {
    next.name = params.name.trim().slice(0, 60);
    changes.push('nome');
  }
  const start = num(params.start_sec, 0, 100_000);
  if (start != null) {
    next.startSec = start;
    changes.push(`início ${start.toFixed(2)}s`);
  }
  const dur = num(params.duration_sec, 0.1, 100_000);
  if (dur != null) {
    next.durationSec = dur;
    changes.push(`duração ${dur.toFixed(2)}s`);
  }
  if (params.notes != null) {
    next.notes = String(params.notes);
    changes.push('nota');
  }
  const speed = num(params.speed, 0.25, 4);
  if (speed != null) {
    next.speed = speed;
    changes.push(`velocidade ${speed}x`);
  }
  // [t67/d6b] o piso estica pra 40: imagem MENOR que o contain-fit é
  // legítima (logo paisagem na zona de topo da skill — campo: 2730×2178
  // desenhava 1080×862 e não cabia). O export acompanha (zoomPct >= 40 →
  // scale no bridge) — régua única, sem segunda verdade.
  const zoom = num(params.zoom_pct, 40, 200);
  if (zoom != null) {
    next.zoomPct = zoom;
    changes.push(`zoom ${zoom}%`);
  }
  // [fix-volume] O GANHO DE ÁUDIO NA MÃO DA IA. Sem este campo a IA montava
  // a música de fundo do dono sem NENHUM caminho pra nivelar a cama (só
  // existia volume pra SFX sintetizado e trilha procedural) — a música
  // entrava no ganho cheio do arquivo (−13.5 LUFS, LUTANDO com a voz) ou a
  // trilha procedural morria a −24 LUFS + ducking −14 dB ≈ −38 LUFS
  // (inaudível — a ferida "colocou música de fundo mas não saiu nada").
  // O campo é o volume REAL do clipe: a prévia (harnessPreviewAudio) e o
  // export (renderAudioMix) leem o MESMO campo via ponte t32 — uma
  // verdade só. Faixa 0..2.0 (1.0 = ganho unitário; 0.7 ≈ −3 dB, a
  // cama de música do formato Dynamic Shorts v1.6; 0 = MUDO — [t82/P0]).
  const vol = num(params.volume, 0, 2.0);
  if (vol != null) {
    next.volume = vol;
    changes.push(
      vol === 0
        ? 'volume 0 (mudo)'
        : `volume ${(20 * Math.log10(vol)).toFixed(1)} dB (${(vol * 100).toFixed(0)}%)`
    );
  }

  /* ---- posição na preview (convenção do editor, MESMA régua do preset) ---- */
  if (params.position !== undefined && params.position !== null && params.position !== '') {
    const pos = resolveCaptionPosition(params.position);
    if (pos === 'invalid') {
      return {
        ok: false,
        summary: `Posição "${params.position}" inválida — use 'top', 'center', 'bottom' ou uma fração 0.02..0.98 do topo (ex: '0.18').`,
      };
    }
    if (pos) {
      next.y = pos.yEditor;
      next.x = 0;
      next.posLock = true;
      changes.push(`posição ${pos.label} (${(pos.fracTop * 100).toFixed(0)}% do topo)`);
    }
  }
  const px = num(params.x, -1, 1);
  if (px != null) {
    next.x = px;
    next.posLock = true;
    changes.push(`x ${px}`);
  }

  /* ---- legenda: texto + estilo ---- */
  if (kind === 'caption') {
    if (typeof params.text === 'string' && params.text.trim()) {
      const content = params.text.trim();
      const baseText = cur.text ?? {
        content,
        font: 'Inter',
        size: 64,
        color: '#FFFFFF',
        bold: true,
        italic: false,
        align: 'center',
        strokeColor: '#000000',
        strokeW: 4,
        shadow: true,
        bg: '',
        bgPad: 12,
        bgRadius: 8,
        highlight: false,
        highlightColor: '',
        highlightGradient: '',
        highlightScale: 1,
        highlightAnim: 'none',
      };
      next.text = { ...baseText, content };
      next.name = content.slice(0, 40);
      changes.push('texto');
    }
    // [v1.7.7/campo] SIMETRIA COM A CRIAÇÃO — o campo provou a falta na
    // pele: "timeline_update_clip não aceita cor de contorno (testei
    // stroke_color, strokeColor, highlight_color — todos recusados). O
    // vermelho só nasce na criação... mudar a cor de um contorno exige
    // recriar o clipe". Nunca mais: TODAS as chaves de estilo da criação
    // (subtitle_apply_preset custom_style_rules) existem aqui também.
    const wantsStyle =
      params.font_size != null || params.fontSize != null || params.color != null || params.background !== undefined ||
      params.uppercase != null || params.stroke_w != null || params.strokeW != null ||
      params.stroke_color != null || params.strokeColor != null || params.font != null || params.shadow != null ||
      params.bold != null || params.italic != null ||
      params.highlight != null || params.highlight_color != null || params.highlightColor != null ||
      params.highlight_anim != null || params.highlightAnim != null;
    if (wantsStyle) {
      if (!next.text) {
        return {
          ok: false,
          summary: 'Este clipe não tem estilo de legenda para editar — passe "text" primeiro ou use subtitle_apply_preset.',
        };
      }
      const t = { ...next.text } as Record<string, any>;
      // [v1.7.11/campo] camelCase é aceito e normalizado (fontSize → size,
      // strokeW → strokeW interno, highlightAnim → highlightAnim interno):
      const fs = num(params.font_size ?? params.fontSize, 16, 240);
      if (fs != null) t.size = Math.round(fs);
      if (params.color != null) t.color = String(params.color);
      if (params.background !== undefined) t.bg = String(params.background ?? '');
      if (params.uppercase != null) t.uppercase = params.uppercase === true;
      const sw = num(params.stroke_w ?? params.strokeW, 0, 20);
      if (sw != null) t.strokeW = sw;
      // [v1.7.7] as chaves que faltavam (aceita os DOIS formatos —
      // stroke_color e strokeColor — a IA de campo tentou ambos):
      const strokeColorRaw = params.stroke_color ?? params.strokeColor;
      if (strokeColorRaw != null) t.strokeColor = String(strokeColorRaw);
      if (params.font != null) t.font = String(params.font);
      if (params.shadow != null) t.shadow = params.shadow === true;
      if (params.bold != null) t.bold = params.bold === true;
      if (params.italic != null) t.italic = params.italic === true;
      const hlColorRaw = params.highlight_color ?? params.highlightColor;
      if (params.highlight != null) t.highlight = params.highlight === true;
      if (hlColorRaw != null) t.highlightColor = String(hlColorRaw);
      const hlAnimRaw = params.highlight_anim ?? params.highlightAnim;
      if (hlAnimRaw != null) t.highlightAnim = String(hlAnimRaw);
      next.text = t as TimelineClipLite['text'];
      // [v1.7.11/campo] a FLAG do trabalho fino: estilo editado individual
      // marca o clipe — o restyle global do subtitle_apply_preset passa a
      // POUPAR este clipe (e listar) em vez de apagar o contorno vermelho
      // que o dono aprovou. include_styled:true no preset força por cima.
      (next as TimelineClipLite & { styleCustom?: boolean }).styleCustom = true;
      changes.push('estilo');
    }
  }

  /* ---- motion graphic: template/headline regeneram o spec (mesma fn da preview) ----
   * [t52] motion_intensity/motion_easing/motion_direction aplicam direto no
   * spec atual (mesma fonte que painel, preview e export leem). */
  if (kind === 'motion' && (params.motion_template || params.headline || params.motion_intensity != null || params.motion_easing || params.motion_direction)) {
    const curSpec = cur.code ?? parseCodeLayerSpec(undefined, cur.tsxCode);
    const template = typeof params.motion_template === 'string' ? params.motion_template : curSpec.template;
    const headline = typeof params.headline === 'string' ? params.headline : curSpec.headline;
    const spec = parseCodeLayerSpec(
      {
        headline,
        animation_style: template,
        background: curSpec.background,
        intensity: params.motion_intensity != null ? params.motion_intensity : curSpec.intensity,
        easing: params.motion_easing ?? curSpec.easing,
        direction: params.motion_direction ?? curSpec.direction,
        impactCount: curSpec.impactCount,
        prefix: curSpec.prefix,
        suffix: curSpec.suffix,
        decimals: curSpec.decimals,
        stiffness: curSpec.stiffness,
        damping: curSpec.damping,
      },
      undefined
    );
    next.code = { ...spec, accentA: curSpec.accentA, accentB: curSpec.accentB };
    if (typeof params.headline === 'string') next.name = params.headline.slice(0, 40);
    const parts: string[] = [];
    if (spec.template !== curSpec.template) parts.push(`motion (${spec.template})`);
    if (spec.intensity !== curSpec.intensity) parts.push(`intensidade ${spec.intensity ?? 1}`);
    if (spec.easing !== curSpec.easing) parts.push(`easing ${spec.easing ?? 'padrão'}`);
    if (spec.direction !== curSpec.direction) parts.push(`direção ${spec.direction ?? 'padrão'}`);
    changes.push(parts.length ? parts.join(', ') : `motion (${spec.template})`);
  }

  if (changes.length === 0) {
    return {
      ok: false,
      summary: 'Nada para atualizar — passe ao menos um campo (text, start_sec, duration_sec, position, font_size, color, motion_template…).',
    };
  }

  clips[idx] = next;
  ctx.setClips(clips);
  worklogManager.logDecision('timeline_update_clip', `${next.id}: ${changes.join(', ')}`);
  return {
    ok: true,
    summary: `Clipe "${next.name}" atualizado — ${changes.join(', ')}. A prévia reflete na hora (aba Timeline / stage).`,
    data: { id: next.id, kind, changes },
  };
}

/* ------------------------------------------------------------------ */
/* [t54/C3-C4] STYLE DNA REAL — o teatro morre, a medição nasce.        */
/*                                                                     */
/* ÓBITO DOCUMENTADO (emenda do líder, rodada 11 — decreto):           */
/* `applyStyleNotes` (ex-L1190-1198) MORREU neste commit. Concatenar    */
/* `"style: X"` no campo `notes` de cada clipe e chamar de "aplicado"  */
/* era teatro puro — nada mudava na prévia nem no export. Substituído  */
/* por `styleApplyTool`: coreografia REAL de 4 blocos (pacing · som ·   */
/* legendas · motion) com as funções JÁ existentes do executor, cada   */
/* passo logado no worklog, revertível pelo ciclo t25.                 */
/*                                                                     */
/* ÓBITO DOCUMENTADO nº2 (emenda do líder, decreto):                   */
/* `StyleDnaEngine.extractDnaFromProject` (styleDna.ts ex-L133-189)    */
/* MORREU no commit C3. A "extração" só calculava avgDuration — todo o */
/* resto era template hardcode com cara de medição. Quem mede agora é  */
/* a lib pura styleAnalysis.ts (C2), chamada por styleExtractTool      */
/* (referência) e styleExportTool (próprio projeto, com dado exato).   */
/* Zero consumidores do método morto: só o próprio arquivo o definia.  */
/* ------------------------------------------------------------------ */

/** Resolve a referência do extract: clipe da timeline, item da biblioteca
 * ou (fallback amigo) a mídia avulsa única da biblioteca. YouTube segue
 * honest-fail INSTRUTIVO (régua t36 — download é decisão do usuário). */
function resolveStyleReference(
  ctx: ToolExecutionContext,
  params: Record<string, any>,
): { file: File; source: string; name: string; durationHint: number } | { ok: false; summary: string } {
  const clips = ctx.getClips();
  const lib = ctx.getMediaLibrary?.() ?? [];

  const byClipId = params.reference_clip_id
    ? clips.find((c) => c.id === params.reference_clip_id && c.mediaUrl)
    : undefined;
  if (byClipId) {
    const f = getRegisteredFile(byClipId.mediaUrl!);
    if (!f) return { ok: false, summary: `O clipe "${byClipId.name}" não tem o arquivo em memória (sessão recarregada) — reimporte a referência pela aba Mídia e tente de novo.` };
    return { file: f, source: `clipe "${byClipId.name}" na timeline`, name: String(byClipId.name), durationHint: byClipId.durationSec ?? 60 };
  }

  const url = String(params.reference_media_url ?? params.video_path_or_url ?? '').trim();
  if (url) {
    // YouTube: honest-fail INSTRUTIVO (régua t36 — nunca baixamos por trás)
    if (/(youtube\.com|youtu\.be)/i.test(url)) {
      return {
        ok: false,
        summary:
          `Download de YouTube não é automático (decisão sua, não minha): importe o arquivo da referência na aba Mídia ` +
          `e chame style_extract_from_finished_video com reference_media_url do item importado — ou, no desktop, ` +
          `peça explicitamente o download via system_run_command (ytgrap) e importe o arquivo baixado. ` +
          `A extração em si (ritmo, LUFS, ducking, SFX, paleta) é 100% local e REAL assim que a mídia está na biblioteca.`,
      };
    }
    const item = lib.find((m) => m.objectUrl === url || m.name === url);
    if (!item) {
      return { ok: false, summary: `Nenhuma mídia da biblioteca casa com reference_media_url "${url}" — as disponíveis: ${lib.map((m) => m.name).slice(0, 8).join(', ') || '(biblioteca vazia — importe na aba Mídia)'}.` };
    }
    const f = getRegisteredFile(item.objectUrl ?? '');
    if (!f) return { ok: false, summary: `O arquivo de "${item.name}" não está mais em memória (sessão recarregada). Reimporte pela aba Mídia.` };
    return { file: f, source: `item "${item.name}" da biblioteca`, name: String(item.name), durationHint: 60 };
  }

  // fallback amigo: mídia avulsa única de vídeo/áudio na biblioteca
  const candidates = lib.filter((m) => m.kind === 'video' || m.kind === 'audio' || /\.(mp4|webm|mov|mkv|mp3|wav|aac|m4a)$/i.test(String(m.name)));
  if (candidates.length === 1) {
    const item = candidates[0];
    const f = getRegisteredFile(item.objectUrl ?? '');
    if (f) return { file: f, source: `item "${item.name}" da biblioteca (única mídia)`, name: String(item.name), durationHint: 60 };
  }
  return {
    ok: false,
    summary:
      `Preciso da referência: informe reference_clip_id (clipe da timeline) ou reference_media_url (item da aba Mídia). ` +
      `Biblioteca atual: ${lib.length} item(ns)${candidates.length ? ` — candidatos: ${candidates.slice(0, 6).map((m) => m.name).join(', ')}` : ' (importe o vídeo de referência primeiro)'}. ` +
      `YouTube não baixa sozinho (régua t36): importe o arquivo ou peça o download explicitamente.`,
  };
}

/** Amostra N frames uniformemente no <video> via canvas (o mesmo direito
 * do sticker t34 — drawImage + getImageData, matemática pura, sem ML). */
async function sampleVideoFrames(file: File, maxFrames = 10): Promise<FrameLike[]> {
  if (typeof document === 'undefined' || !file.type.startsWith('video')) return [];
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.src = url;
  const cleanup = () => {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      /* noop */
    }
    URL.revokeObjectURL(url);
  };
  try {
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout no load do vídeo')), 15000);
      video.onloadeddata = () => {
        clearTimeout(t);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(t);
        reject(new Error('vídeo indecodificável pelo elemento <video>'));
      };
    });
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    if (!dur || !video.videoWidth) return [];
    const w = 160;
    const h = Math.max(1, Math.round((160 * video.videoHeight) / video.videoWidth));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const c2d = canvas.getContext('2d', { willReadFrequently: true });
    if (!c2d) return [];
    const count = Math.max(3, Math.min(maxFrames, 12));
    const frames: FrameLike[] = [];
    for (let i = 0; i < count; i++) {
      const t = ((i + 0.5) / count) * dur;
      await new Promise<void>((resolve) => {
        const to = setTimeout(() => resolve(), 4000); // seek teimoso não trava o turno
        video.onseeked = () => {
          clearTimeout(to);
          resolve();
        };
        video.currentTime = t;
      });
      try {
        c2d.drawImage(video, 0, 0, w, h);
        const img = c2d.getImageData(0, 0, w, h);
        frames.push({ width: w, height: h, data: img.data });
      } catch {
        break; // frame protegido/corrompido — fica com os que deu
      }
    }
    return frames;
  } catch {
    return [];
  } finally {
    cleanup();
  }
}

/** [t54/C3] style_extract_from_finished_video — REAL: decodifica o PCM da
 * referência, amostra frames (se vídeo), mede com a lib pura C2, salva o
 * DNA e devolve os NÚMEROS com a provenance de cada campo. */
async function styleExtractTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const styleName = String(params.style_name ?? '').trim();
  if (!styleName) {
    return { ok: false, summary: 'Informe style_name — o nome do DNA (ex.: "Estilo MrBeast", "Meu documentário").' };
  }
  const ref = resolveStyleReference(ctx, params);
  if (!('file' in ref)) return { ok: false, summary: ref.summary };

  ctx.log(`style DNA: decodificando áudio de "${ref.name}" (${(ref.file.size / 1024 / 1024).toFixed(1)} MB)…`);
  let pcm: { pcmL: Float32Array; pcmR: Float32Array | null; sampleRate: number };
  try {
    pcm = await decodeClipPcm(ref.file, ref.durationHint);
  } catch (e: any) {
    return { ok: false, summary: `Não consegui decodificar o áudio da referência (${String(e?.message || e).slice(0, 100)}) — a análise de ritmo/som precisa de áudio decodificável. Importe um MP4/WebM/MOV/MP3 válido.` };
  }

  // guard do fallback de silêncio do decoder (MKV/AVIetc): PCM zerado =
  // medição de mentira — confessa e segue só com o que der (paleta).
  const silenceFallback = rmsOf(pcm.pcmL) < 1e-6;
  if (silenceFallback) {
    ctx.log('style DNA: PCM zerado (decoder caiu no fallback de silêncio) — métricas de áudio ficarão not_measured');
  }

  ctx.log('style DNA: amostrando frames para a paleta…');
  const frames = await sampleVideoFrames(ref.file, 10);
  const durationSec = pcm.pcmL.length / pcm.sampleRate;

  const { dna, notes } = styleDnaFromMeasurements({
    id: `dna_${Date.now().toString(36)}`,
    styleName,
    author: params.author ? String(params.author) : undefined,
    dateCreated: new Date().toISOString().split('T')[0],
    measurements: { pcmL: pcm.pcmL, pcmR: pcm.pcmR, sampleRate: pcm.sampleRate, frames, durationSec },
  });
  if (silenceFallback) {
    notes.unshift('áudio indecodificável (PCM zerado): pacing/LUFS/ducking/SFX não medidos nesta referência');
  }
  styleDnaEngine.saveStyle(dna);
  worklogManager.logDecision('style_extract_from_finished_video', `DNA "${styleName}" extraído de ${ref.source} — ${summarizeStyleDna(dna)}`);

  const prov = dna.provenance!;
  return {
    ok: true,
    summary:
      `DNA "${styleName}" EXTRAÍDO E SALVO de ${ref.source} (${durationSec.toFixed(1)}s analisados): ` +
      `${summarizeStyleDna(dna)}. ` +
      `Provenance: ritmo=pcm_silence_proxy · LUFS=${prov.soundDesign?.backgroundMusicLufs} · ducking=${prov.soundDesign?.voiceDuckingAttenuationDb} · ` +
      `SFX=${prov.soundDesign?.sfxFrequencyPerMinute} · paleta=${prov.motionGraphics?.primaryColor}. ` +
      (frames.length ? `${frames.length} frames amostrados (histograma RGB). ` : 'SEM frames — referência de áudio puro, paleta não medida. ') +
      (notes.length ? `Notas honestas: ${notes.join(' · ')}. ` : '') +
      `Aplique com style_apply_dna_to_timeline (style_dna_id: ${dna.id}) — plano visível e revertível.`,
    data: { style_dna: dna, style_dna_id: dna.id, measured_sec: Number(durationSec.toFixed(1)), frames: frames.length },
  };
}

/** [t54/C3] style_export_user_project_dna — REAL: assinatura EXATA da
 * edição atual (fronteiras reais, TextProps vivos, clip.code, clipes
 * music_ e sfx_, polígono de ducking). LUFS por clipe só se pedido
 * (measure_lufs — decode custa, não se paga escondido). */
async function styleExportTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const styleName = String(params.style_name ?? '').trim();
  if (!styleName) {
    return { ok: false, summary: 'Informe style_name — o nome do DNA do seu projeto (ex.: "Meu estilo de corte").' };
  }
  const clips = ctx.getClips();
  if (!clips.length) {
    return { ok: false, summary: 'Timeline vazia — o export do DNA lê a edição REAL (clipes, legendas, trilha, motion). Monte algo primeiro.' };
  }
  const notes: string[] = [];

  // [spec §3] LUFS opcional por clipe de voz — caro (decode), flag explícita
  let lufsByClip: { clipId: string; lufs: number | null }[] = [];
  if (params.measure_lufs === true) {
    // [t61/bug4] régua compartilhada — o clipe da biblioteca nasce SEM mediaKind
    // e o test '=== video' era régua morta; a FONTE (arquivo registrado) decide.
    const voice = clips.filter((c) => c.mediaUrl && isVoiceCarrierClip(c));
    for (const c of voice.slice(0, 12)) {
      const file = getRegisteredFile(c.mediaUrl!);
      if (!file) continue;
      try {
        ctx.log(`style DNA: medindo LUFS de "${String(c.name).slice(0, 28)}"…`);
        const { pcmL, pcmR, sampleRate } = await decodeClipPcm(file, c.durationSec ?? 30);
        const l = measureIntegratedLufs(pcmR ? [pcmL, pcmR] : [pcmL], sampleRate);
        lufsByClip.push({ clipId: c.id, lufs: l });
      } catch {
        lufsByClip.push({ clipId: c.id, lufs: null });
      }
    }
    if (!lufsByClip.length) notes.push('measure_lufs: nenhum clipe de voz decodificável');
  }

  const { dna } = styleDnaFromProjectClips({
    id: `dna_${Date.now().toString(36)}`,
    styleName,
    dateCreated: new Date().toISOString().split('T')[0],
    clips,
    creatorNotes: Array.isArray(params.creator_notes) ? params.creator_notes.map(String) : undefined,
    lufsByClip,
  });
  styleDnaEngine.saveStyle(dna);
  worklogManager.logDecision('style_export_user_project_dna', `DNA "${styleName}" exportado do projeto (${clips.length} clipes) — ${summarizeStyleDna(dna)}`);

  return {
    ok: true,
    summary:
      `DNA "${styleName}" EXPORTADO da sua edição (${clips.length} clipes) e SALVO: ${summarizeStyleDna(dna)}. ` +
      `Assinatura exata do projeto: cortes=fronteiras reais da V1 · legendas=${dna.subtitles.enabled ? `preset ${dna.subtitles.presetId ?? '?'}` : 'desligadas'} · ` +
      `motion=${dna.motionGraphics.defaultTheme} · SFX=${dna.soundDesign.sfxFrequencyPerMinute}/min · ducking=${dna.soundDesign.voiceDuckingAttenuationDb} dB. ` +
      (lufsByClip.length ? `LUFS medido em ${lufsByClip.filter((x) => x.lufs != null).length}/${lufsByClip.length} clipe(s). ` : '') +
      (notes.length ? `${notes.join(' · ')}. ` : '') +
      `Aplique em projetos novos com style_apply_dna_to_timeline (style_dna_id: ${dna.id}).`,
    data: { style_dna: dna, style_dna_id: dna.id, clips: clips.length },
  };
}

/** [t54/C4] style_apply_dna_to_timeline — a COREOGRAFIA REAL (§4.3): 4
 * blocos (pacing · som · legendas · motion) SEM re-disparar tools — cada
 * passo é chamada DIRETA a funções JÁ existentes do executor, um plano
 * só (t24), snapshot por passo alimentando o REVERTER (t25), worklog por
 * passo (regra 4 da skill). dry_run devolve o previsto sem mutar. */
async function styleApplyTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  // 1) resolve o DNA: id salvo OU objeto inline
  let dna: import('./types').StyleDnaMetrics | null = null;
  if (params.style && typeof params.style === 'object' && params.style.pacing) {
    dna = params.style as import('./types').StyleDnaMetrics;
  } else {
    const id = String(params.style_dna_id ?? '').trim();
    if (!id) {
      return {
        ok: false,
        summary: `Informe style_dna_id (o DNA salvo — extraído com style_extract_from_finished_video ou exportado com style_export_user_project_dna) ` +
          `ou o objeto style inline. DNAs disponíveis: ${styleDnaEngine.getAllStyles().map((s) => `${s.id} (${s.styleName})`).slice(0, 6).join(' · ')}.`,
      };
    }
    dna = styleDnaEngine.getAllStyles().find((s) => s.id === id) ?? null;
    if (!dna) return { ok: false, summary: `DNA "${id}" não encontrado nos perfis salvos. Disponíveis: ${styleDnaEngine.getAllStyles().map((s) => `${s.id} (${s.styleName})`).slice(0, 6).join(' · ')}.` };
  }

  // 2) escopo: pacing|sound|subtitles|motion (default: tudo)
  const applyAll = params.apply == null;
  const wanted = (block: string): boolean =>
    applyAll || (Array.isArray(params.apply) ? params.apply.includes(block) : String(params.apply).split(',').map((s: string) => s.trim()).includes(block));
  const blocks: string[] = [];
  if (wanted('pacing')) blocks.push('pacing');
  if (wanted('sound')) blocks.push('sound');
  if (wanted('subtitles')) blocks.push('subtitles');
  if (wanted('motion')) blocks.push('motion');
  if (!blocks.length) {
    return { ok: false, summary: 'Bloco de apply vazio — use apply: [pacing, sound, subtitles, motion] (ou subconjunto), ou omita pra aplicar tudo.' };
  }
  const dryRun = params.dry_run === true;

  const results: string[] = [];
  const dryPreview: string[] = [];
  const baseClips = ctx.getClips();

  /* ---------- bloco 1: PACING (adapt-not-force, regra 3 da skill) ---------- */
  if (blocks.includes('pacing')) {
    const thresholdSec = Math.max(0.1, Number(dna.pacing.silenceCutoffThresholdSec) || 0.35);
    const targetAvg = Number(dna.pacing.targetAvgShotDurationSec) || 0;
    const v1 = ctx.getClips().filter((c) => c.trackIndex === 0 && c.mediaUrl);
    const long = v1.filter((c) => targetAvg > 0 && c.durationSec / (c.speed || 1) > targetAvg * 1.6);

    if (!v1.length) {
      results.push('pacing: sem clipes de mídia na V1 — pulado');
    } else if (dryRun) {
      dryPreview.push(
        `pacing: remover silêncios com corte fino de ${thresholdSec.toFixed(2)}s + acelerar ${long.length}/${v1.length} clipe(s) longo(s) rumo à média de ${targetAvg.toFixed(1)}s/tomada (adapt-not-force, clamp 1.15x)`,
      );
    } else {
      // 1a. removeSilences com o corte fino do DNA (gate broad-mutation
      // respeitado: >20% devolve ok:false e o bloco CONFESSA e segue)
      const rs = await removeSilences(ctx, {
        threshold_db: -32,
        min_silence_duration: thresholdSec,
        padding_ms: 60,
      });
      if (rs.ok) {
        results.push(`pacing: ${rs.summary}`);
        worklogManager.logDecision('style_apply_dna_to_timeline', `bloco pacing — silêncios: ${rs.summary}`);
      } else {
        results.push(`pacing: silêncios NÃO removidos (${rs.summary.slice(0, 140)}…) — confirme o gate e reaplique`);
      }
      // 1b. pacing curve nos clipes longos (segments: SEM gate — cirúrgico)
      const v1now = ctx.getClips().filter((c) => c.trackIndex === 0 && c.mediaUrl);
      const segs: { start: number; end: number; speed: number }[] = [];
      for (const c of v1now) {
        const eff = c.durationSec / (c.speed || 1);
        if (targetAvg > 0 && eff > targetAvg * 1.6) {
          const speed = Math.min(1.15, Math.max(1.0, eff / targetAvg));
          if (speed > 1.001) segs.push({ start: c.startSec, end: c.startSec + c.durationSec, speed: Math.round(speed * 100) / 100 });
        }
      }
      if (segs.length) {
        const ps = await applySpeed(ctx, { segments: segs });
        results.push(`pacing: ${ps.ok ? `${segs.length} clipe(s) acelerado(s) rumo a ${targetAvg.toFixed(1)}s/tomada (máx 1.15x)` : ps.summary}`);
        worklogManager.logDecision('style_apply_dna_to_timeline', `bloco pacing — curva: ${segs.length} segmento(s), alvo ${targetAvg.toFixed(1)}s`);
      } else {
        results.push(`pacing: nenhum clipe acima de ${(targetAvg * 1.6).toFixed(1)}s — ritmo já no DNA (nada forçado)`);
      }
    }
  }

  /* ---------- bloco 2: SOUND (trilha · ducking · normalize) ---------- */
  if (blocks.includes('sound')) {
    const hasMusic = ctx.getClips().some((c) => c.mediaKind === 'audio' && (c.trackIndex === 3 || String(c.name || '').startsWith('music_')));
    if (dryRun) {
      const theme = nearestTheme(dna.motionGraphics.primaryColor, dna.motionGraphics.secondaryColor);
      dryPreview.push(
        `sound: ${hasMusic ? 'trilha existente mantida' : `trilha procedural ${theme.musicMood} a ${dna.soundDesign.backgroundMusicLufs} LUFS (A1)`} · ` +
          `ducking ${dna.soundDesign.voiceDuckingAttenuationDb} dB · voz normalizada a −14 LUFS`,
      );
    } else {
      if (!hasMusic) {
        const theme = nearestTheme(dna.motionGraphics.primaryColor, dna.motionGraphics.secondaryColor);
        const music = await addBackgroundMusicTool(ctx, {
          genre_or_mood: theme.musicMood,
          volume_lufs: Number(dna.soundDesign.backgroundMusicLufs) || -24,
        });
        results.push(`sound: ${music.ok ? `trilha ${theme.musicMood} adicionada (${dna.soundDesign.backgroundMusicLufs} LUFS alvo)` : `trilha não adicionada — ${music.summary.slice(0, 100)}`}`);
      } else {
        results.push('sound: trilha já presente na A1 — mantida (adapt-not-force)');
      }
      const duck = await applyAutoDuckingTool(ctx, { ducking_gain_db: Number(dna.soundDesign.voiceDuckingAttenuationDb) || -14 });
      results.push(`sound: ${duck.ok ? duck.summary.slice(0, 160) : `ducking — ${duck.summary.slice(0, 120)}`}`);
      const norm = await normalizeLoudnessTool(ctx, { target_lufs: -14 });
      results.push(`sound: ${norm.ok ? norm.summary.split('. ')[0] : norm.summary.slice(0, 120)}`);
      worklogManager.logDecision('style_apply_dna_to_timeline', `bloco sound — trilha ${hasMusic ? 'mantida' : 'sintetizada'} · ducking ${dna.soundDesign.voiceDuckingAttenuationDb} dB · voz −14 LUFS`);
    }
  }

  /* ---------- bloco 3: SUBTITLES (preset + highlight do DNA) ---------- */
  if (blocks.includes('subtitles')) {
    const sub = dna.subtitles;
    if (dryRun) {
      dryPreview.push(
        sub.enabled && sub.presetId && sub.presetId !== 'none'
          ? `subtitles: preset ${sub.presetId}${sub.colors ? ` + highlight ${sub.colors.highlightKeyword}` : ''}`
          : 'subtitles: DNA sem legenda (referência não media legendas — §7)',
      );
    } else if (sub.enabled && sub.presetId && sub.presetId !== 'none') {
      const preset = await runVisualTool(ctx, 'subtitle_apply_preset', applyCaptionPreset, { preset_id: sub.presetId });
      results.push(`subtitles: ${preset.ok ? `preset ${sub.presetId} aplicado` : preset.summary.slice(0, 120)}`);
      if (sub.colors?.highlightKeyword) {
        const hl = highlightKeywordsTool(ctx, { color: sub.colors.highlightKeyword, box: sub.presetId === 'amarelao' });
        results.push(`subtitles: ${hl.ok ? `highlight ${sub.colors.highlightKeyword}` : hl.summary.slice(0, 100)}`);
      }
      worklogManager.logDecision('style_apply_dna_to_timeline', `bloco subtitles — preset ${sub.presetId}${sub.colors ? ` · highlight ${sub.colors.highlightKeyword}` : ''}`);
    } else {
      results.push('subtitles: DNA sem legenda definida — nada aplicado (OCR de referência é §7/v2)');
    }
  }

  /* ---------- bloco 4: MOTION (paleta do DNA na T1) ---------- */
  if (blocks.includes('motion')) {
    const hasMotion = ctx.getClips().some((c) => (c.trackIndex === 1 || c.trackIndex === 0) && (c.code || c.tsxCode));
    if (dryRun) {
      dryPreview.push(
        hasMotion
          ? `motion: ${dna.motionGraphics.primaryColor}/${dna.motionGraphics.secondaryColor} re-estiliza os clipes de motion existentes (accentA/accentB)`
          : `motion: clipe de motion "${dna.motionGraphics.transitionDefault === 'zoom_punch' ? 'zoom_punch' : 'lower_third'}" na T1 com a paleta ${dna.motionGraphics.primaryColor}/${dna.motionGraphics.secondaryColor}`,
      );
    } else {
      const theme = nearestTheme(dna.motionGraphics.primaryColor, dna.motionGraphics.secondaryColor);
      const clips = ctx.getClips();
      const motionClips = clips.filter((c) => c.code || c.tsxCode);
      if (motionClips.length) {
        // re-estiliza: paleta do DNA nos accents dos clipes de motion vivos
        const byId = new Map(clips.map((c) => [c.id, c]));
        for (const mc of motionClips.slice(0, 20)) {
          const cur = byId.get(mc.id)!;
          byId.set(mc.id, {
            ...cur,
            code: { ...(cur.code as CodeLayerSpec), accentA: dna.motionGraphics.primaryColor, accentB: dna.motionGraphics.secondaryColor },
          });
        }
        ctx.setClips([...byId.values()]);
        results.push(`motion: paleta ${dna.motionGraphics.primaryColor}/${dna.motionGraphics.secondaryColor} aplicada em ${motionClips.length} clipe(s) de motion (accentA/accentB)`);
      } else {
        // cria UM clipe de motion na T1 com o template do tema + paleta do
        // DNA (mesmo mecanismo do ClipPropertiesPanel t52 — clip.code direto)
        const headline =
          String((clips.find((c) => c.trackIndex === 2 && c.text?.content) as any)?.text?.content ?? '').split(/\s+/).slice(0, 4).join(' ') ||
          'STYLE DNA';
        const spec = parseCodeLayerSpec({ headline, animation_style: theme.template, background: '' }, undefined);
        const clip: TimelineClipLite = {
          id: `mg_${Date.now().toString(36).slice(-5)}`,
          name: `style_dna_${theme.template}`,
          trackIndex: 1,
          startSec: 0,
          durationSec: 2.5,
          code: { ...spec, accentA: dna.motionGraphics.primaryColor, accentB: dna.motionGraphics.secondaryColor },
          notes: `[t54] motion do DNA ${dna.id} — template ${theme.template}, paleta ${dna.motionGraphics.primaryColor}/${dna.motionGraphics.secondaryColor}`,
        };
        ctx.setClips([...clips, clip]);
        results.push(`motion: clipe "${theme.template}" criado na T1 com a paleta do DNA (headline "${headline}")`);
      }
      worklogManager.logDecision('style_apply_dna_to_timeline', `bloco motion — tema ${theme.theme}/${theme.template}, paleta ${dna.motionGraphics.primaryColor}+${dna.motionGraphics.secondaryColor}`);
    }
  }

  if (dryRun) {
    return {
      ok: true,
      summary:
        `DRY RUN do DNA "${dna.styleName}" (nada mutado): ${dryPreview.join(' · ')}. ` +
        `Provenance do DNA: ${dna.provenance ? 'medido' : 'preset sem medição'}. ` +
        `Aplique de verdade com dry_run: false (ou sem dry_run) — plano t24 visível, revertível pelo ciclo.`,
      data: { dry_run: true, preview: dryPreview, style_dna_id: dna.id },
    };
  }

  const changed = ctx.getClips().length !== baseClips.length || JSON.stringify(ctx.getClips().map((c) => [c.id, c.durationSec, c.speed, c.volume])) !== JSON.stringify(baseClips.map((c) => [c.id, c.durationSec, c.speed, c.volume]));
  worklogManager.logDecision('style_apply_dna_to_timeline', `DNA "${dna.styleName}" (${dna.id}) aplicado — blocos: ${blocks.join(', ')}`);
  return {
    ok: true,
    summary:
      `DNA "${dna.styleName}" APLICADO — blocos: ${blocks.join(' · ')}. ` +
      results.map((r) => `• ${r}`).join(' ') +
      ` Cada passo está no worklog (auditável) e o snapshot por passo alimenta o REVERTER do turno (t25). ` +
      `Resumo do DNA: ${summarizeStyleDna(dna)}.`,
    data: { style_dna_id: dna.id, blocks, results, changed_clips: changed },
  };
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

/**
 * [t65/d2] Importa mídia local — AUTÔNOMO por caminho (a cura do diálogo
 * surpresa que roubou o foco do dono 2× e do kind:'video' hardcoded que
 * transformou o mp3 dele em "vídeo"). Rotas, em ordem de guarda (spec §3):
 *   1. `use_dialog:true` — o diálogo nativo EXPLÍCITO (escolha do dono);
 *   2. `folder_path` DENTRO da concessão ativa (pasta_status é a fonte) —
 *      arquivo: import por CAMINHO com probe REAL (a mesma física da
 *      pasta_import_media: readPastaMedia → File → probeMediaFile);
 *      pasta-raiz: todos os arquivos de mídia DIRETOS (≤50/linha);
 *   3. sem concessão/fora — recusa que ensina (a fronteira é o gesto dele).
 * O kind é derivado da extensão/MIME (kindOfMedia) — NUNCA hardcoded.
 */
/**
 * [t88] MEDIR A TIMELINE — os FATOS que um `done_criterion` verificável
 * observa. É a medida que tira do juízo da IA a decisão "o passo já está
 * pronto?" (feedback §3, correção 1: "se o critério é 'total = 5 s', o app
 * mede e fecha o passo sozinho").
 *
 * Tudo aqui é MEDIDO, nunca estimado:
 *  - duração total = o maior FIM de clipe (a régua do motor real);
 *  - clipes = contagem literal;
 *  - legendas = clipes com `isCaption` ou texto;
 *  - vídeos mudados = clipe de vídeo com volume ≈ 0 (o mesmo corte do a6);
 *  - animados = clipe com animação de entrada.
 */
export function measureTimelineFacts(clips: readonly TimelineClipLite[]): TimelineFacts {
  const list = Array.isArray(clips) ? clips : [];
  let totalDurationSec = 0;
  let captionCount = 0;
  let mutedVideoCount = 0;
  let animatedClipCount = 0;

  for (const c of list) {
    const start = Number(c.startSec ?? 0);
    const dur = Number(c.durationSec ?? 0);
    if (Number.isFinite(start) && Number.isFinite(dur) && start + dur > totalDurationSec) {
      totalDurationSec = start + dur;
    }
    const ehLegenda = c.isCaption === true || (!!c.text && !c.mediaUrl && !c.tsxCode && !c.code);
    if (ehLegenda && String(c.text?.content ?? '').trim()) captionCount += 1;
    const ehVideo = c.mediaKind === 'video' || (!!c.mediaUrl && c.mediaKind !== 'image' && c.mediaKind !== 'audio');
    const vol = Number(c.volume ?? 1);
    if (ehVideo && (c.muted === true || (Number.isFinite(vol) && vol <= 0.02))) mutedVideoCount += 1;
    const inType = String(c.animation?.inType ?? '');
    if (inType && inType !== 'none') animatedClipCount += 1;
  }

  return {
    totalDurationSec: Math.round(totalDurationSec * 100) / 100,
    clipCount: list.length,
    captionCount,
    mutedVideoCount,
    animatedClipCount,
    offscreenClipCount: 0,
  };
}

/** [t88/P1] TETO da página do media_list (o mesmo formato do get_clips/t87:
 *  o inventário cabe em uma resposta, mas NUNCA às cegas — a página diz
 *  o que sobrou e o próximo passo exato. */
export const MEDIA_LIST_PAGE_MAX = 200;

/** [v1.7.11/campo] media_list — A LISTA COMPLETA sem orçamento de contexto:
 * o teste de campo perdeu comandos na arqueologia do media_name exato (a
 * recusa "não está na biblioteca" lista uma janela curta de candidatos e o
 * bloco de contexto trunca com "…"). Aqui vai TUDO: biblioteca da sessão
 * (nome exato = o contrato do timeline_add_clip) + a árvore da concessão
 * com a marca do que JÁ está importado — o fim da contradição "listada no
 * contexto mas não está na biblioteca". READ-ONLY: zero mutação.
 *
 * [t88/P1] PAGINADO: o campo pediu "inventário de mídia paginado
 * (media_list {offset, limit})" para o vídeo longo. A página devolve os
 * contadores (total/returned/truncated/next_offset) — o corte NUNCA é
 * silencioso: quem lê sabe o que não veio e como pedir o resto. */
function mediaListTool(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const kindFilter = typeof params.kind === 'string' ? params.kind : null;
  const library = ctx.getMediaLibrary?.() ?? [];
  const allEntries = library
    .filter((m) => (kindFilter ? m.kind === kindFilter : true))
    .map((m) => ({
      name: m.name,
      kind: m.kind,
      duration_sec: m.durationSec && m.durationSec > 0 ? Number(m.durationSec.toFixed(3)) : undefined,
      width: m.width ?? undefined,
      height: m.height ?? undefined,
      local_path: m.localPath ?? undefined,
    }));

  // [t88/P1] a página (offset/limit) — o inventário é potencialmente longo
  // (vídeo longo = dezenas de fontes) e a resposta tem teto de transporte.
  const totalAll = allEntries.length;
  const offset = Number.isFinite(Number(params.offset)) ? Math.max(0, Math.floor(Number(params.offset))) : 0;
  const limitRaw = Number(params.limit);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(MEDIA_LIST_PAGE_MAX, Math.floor(limitRaw)) : MEDIA_LIST_PAGE_MAX;
  const entries = allEntries.slice(offset, offset + limit);
  const nextOffset = offset + entries.length < totalAll ? offset + entries.length : null;

  // a árvore da concessão com a marca importado/não (o scan prof. 4 que o
  // contexto já lista — agora cruzado com a biblioteca REAL da sessão)
  const snap = pastaStore.get();
  const importedSuffixes = new Set(
    library.filter((m) => typeof m.localPath === 'string' && m.localPath.length > 0).map((m) => String(m.localPath)),
  );
  const allTree = (snap.entries ?? [])
    .filter((e) => (kindFilter ? e.kind === kindFilter : true))
    .map((e) => ({
      name: e.name,
      kind: e.kind,
      rel_path: e.relPath,
      imported: importedSuffixes.has(`${snap.granted ?? ''}/${e.relPath}`) || importedSuffixes.has(e.relPath),
    }));
  // [t88/P1] a árvore pagina junto (mesmo offset/limit) — senão a página
  // mentiria sobre o total.
  const tree = allTree.slice(offset, offset + limit);

  const naoImportadas = allTree.filter((t) => !t.imported).length;
  const truncated = nextOffset !== null;
  return {
    ok: true,
    summary:
      `Biblioteca da sessão: ${entries.length} de ${totalAll} mídia(s)${kindFilter ? ` (tipo ${kindFilter})` : ''} — o campo name é o media_name exato do timeline_add_clip. ` +
      `Pasta do agente: ${tree.length} de ${allTree.length} mídia(s) na árvore${naoImportadas > 0 ? `, ${naoImportadas} AINDA NÃO importadas (importe com media_import_local_folder antes de montar)` : ' (todas importadas)'}.` +
      (truncated
        ? ` TRUNCADO: volte com offset=${nextOffset} (ou limit maior, teto ${MEDIA_LIST_PAGE_MAX}) para o resto.`
        : ''),
    data: {
      library: entries,
      pasta: snap.granted
        ? { granted_path: snap.granted, tree }
        : { note: 'sem pasta concedida nesta sessão' },
      // [t88/P1] os CONTADORES — o corte nunca é silencioso (o molde do
      // get_clips/t87: o que NÃO veio está escrito).
      total: totalAll,
      returned: entries.length,
      truncated,
      next_offset: nextOffset,
      offset,
      limit,
      pasta_total: allTree.length,
    },
  };
}

async function importLocalMedia(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const bridge = desktopBridge();
  const useDialog = params.use_dialog === true;
  const folderPath = typeof params.folder_path === 'string' ? params.folder_path.trim() : '';

  if (!useDialog && !folderPath) {
    return {
      ok: false,
      summary:
        'Informe folder_path (caminho DENTRO da pasta concedida — arquivo ou a pasta inteira) OU use_dialog:true para o diálogo nativo. ' +
        'Sem nenhum dos dois eu não sei de onde importar.',
    };
  }

  // rota 1 — diálogo nativo EXPLÍCITO (nunca surpresa; a escolha é do dono)
  if (useDialog && bridge?.pickMediaFiles) {
    const res = await bridge.pickMediaFiles();
    if (res.canceled || !res.files?.length) {
      return { ok: false, summary: 'Importação cancelada pelo usuário (nenhum arquivo escolhido).' };
    }
    if (!ctx.addMedia) {
      return { ok: false, summary: 'Biblioteca de mídia não disponível nesta sessão.' };
    }
    // [t65/d2] o kind do diálogo também é REAL: deriva do nome do arquivo
    // (o diálogo devolve path/name/size, não bytes — sem probe possível aqui;
    // a medição real acontece na rota por caminho, que LÊ o arquivo)
    const items: LauncherMediaItem[] = res.files.map((f) => ({
      name: f.name,
      size: f.size,
      type: 'local-file',
      kind: kindOfMedia('', f.name),
      localPath: f.path,
    }));
    ctx.addMedia(items);
    worklogManager.logDecision('media_import_local_folder', `${items.length} arquivo(s) via diálogo nativo EXPLÍCITO (use_dialog) com kind derivado do arquivo`);
    return {
      ok: true,
      summary: `${items.length} arquivo(s) importado(s) pelo diálogo (escolha explícita do dono) com tipo real derivado de cada arquivo.`,
      data: { files: items.map((i) => ({ name: i.name, kind: i.kind, durationSec: i.durationSec })) },
    };
  }

  // rota 2/3 — import POR CAMINHO contra a concessão ativa (pasta_status é a fonte)
  if (!bridge?.pastaStatus || !bridge?.readPastaMedia || !bridge?.listPasta) {
    return useDialog
      ? {
          ok: false,
          summary:
            'Na versão web, o agente não acessa o sistema de arquivos. Importe pela aba Mídia (botão "Adicionar mídias") — os arquivos entram na mesma biblioteca que eu vejo.',
        }
      : pastaWebFail();
  }
  if (!ctx.addMedia) {
    return { ok: false, summary: 'Biblioteca de mídia não disponível nesta sessão.' };
  }

  const st = await bridge.pastaStatus();
  const grant = st.granted ? st.path : null;
  // [t68/d2] a concessão INTEIRA decide: a pasta (t65) OU as raízes de
  // busca-fora — nada fora sem a concessão acesa (pasta_status é a fonte)
  const searchRoots = st.granted ? (st.searchOutside ?? []) : [];
  pastaStore.setGranted(grant, searchRoots);
  const resolution = resolveFolderInConcession(folderPath, grant, searchRoots);
  if (resolution.ok !== true) {
    return { ok: false, summary: resolution.note };
  }

  // [t68/d2] ROTA DE BUSCA-FORA — arquivo específico dentro de uma raiz
  // autorizada pelo dono: leitura guardada pelo main + probe REAL (a mesma
  // física da rota 2) + AUDIT no worklog com a raiz declarada.
  if (resolution.scope === 'outside') {
    if (!bridge?.readOutsideMedia) {
      return { ok: false, summary: 'A leitura fora da pasta concedida não está disponível nesta versão do app desktop — atualize o app.' };
    }
    const read = await bridge.readOutsideMedia(resolution.absPath);
    if (read.error || !read.buffer) {
      return { ok: false, summary: `Falha ao ler o arquivo da raiz de busca: ${read.error || 'arquivo vazio'}` };
    }
    try {
      const file = new File([read.buffer], read.name || resolution.relPath.split('/').pop() || 'arquivo', {
        type: kindMimeFor((resolution.relPath.split('.').pop() || '').toLowerCase()),
      });
      const probed = await probeMediaFile(file);
      const item: LauncherMediaItem = { ...probed, localPath: resolution.absPath };
      ctx.addMedia([item]);
      // AUDITÁVEL: o import de fora entra no worklog com a raiz declarada
      worklogManager.logDecision(
        'media_import_local_folder',
        `BUSCA-FORA: 1 mídia da raiz ${resolution.root} (${resolution.relPath}) com probe real e kind derivado (${item.kind})`,
      );
      return {
        ok: true,
        summary:
          `1 mídia importada DA RAIZ DE BUSCA ${resolution.root} com medição real — tipo derivado da extensão (${item.kind}${item.durationSec ? `, ${item.durationSec.toFixed(1)}s` : ''}). ` +
          'Já está na aba Mídia e no meu contexto do próximo turno — monte com timeline_add_clip (media_name exato).',
        data: {
          imported: [{ name: item.name, kind: item.kind, durationSec: item.durationSec, width: item.width, height: item.height }],
          failed: [],
          path: folderPath,
          scope: 'outside',
          root: resolution.root,
        },
      };
    } catch (e: any) {
      return { ok: false, summary: `O arquivo existe mas falhou na medição real: ${String(e?.message || e).slice(0, 120)}` };
    }
  }

  // §3.2 — os relPaths a importar: UM arquivo, ou todos de mídia da pasta pedida
  // [v1.7.11/campo] RECURSIVO POR PADRÃO — o teste provou a contradição: o
  // contexto lista a ÁRVORE inteira da concessão (scan prof. 4) mas o import
  // só trazia o nível raiz → a IA adicionava poses "que não estavam na
  // biblioteca" (5 comandos perdidos). Agora pasta = ela inteira (cap 50
  // de sempre, medição real arquivo a arquivo).
  let rels: string[] = [];
  let isFolder = resolution.isGrantRoot;
  if (!resolution.isGrantRoot && resolution.relPath) {
    // caminho com extensão de mídia → arquivo; senão → pasta (varre a SUBÁRVORE)
    const ext = (resolution.relPath.split('.').pop() || '').toLowerCase();
    if (ext && MEDIA_KNOWN_EXTS.has(ext)) {
      rels = [resolution.relPath];
    } else {
      isFolder = true;
      const listing = await bridge.listPasta();
      if (listing.error) return { ok: false, summary: `Falha ao ler a pasta concedida: ${listing.error}` };
      const base = `${resolution.relPath}/`;
      rels = (listing.entries ?? [])
        .map((e: { relPath: string }) => e.relPath)
        .filter((r: string) => r.startsWith(base)); // subárvore inteira
    }
  } else if (resolution.isGrantRoot) {
    const listing = await bridge.listPasta();
    if (listing.error) return { ok: false, summary: `Falha ao ler a pasta concedida: ${listing.error}` };
    rels = (listing.entries ?? []).map((e: { relPath: string }) => e.relPath); // raiz: a árvore toda
  }
  if (!rels.length) {
    return {
      ok: false,
      summary: isFolder
        ? `Nenhuma mídia em "${folderPath}" — a pasta (e subpastas) não tem arquivo de mídia reconhecido.`
        : `"${folderPath}" não tem extensão de mídia reconhecida.`,
    };
  }
  if (rels.length > 50) {
    return { ok: false, summary: `Muitos arquivos de uma vez (${rels.length} — a concessão é varrida RECURSIVA agora). Importe por subpasta (ex.: folder_path "Personagem") em lotes de até 50 — cada arquivo é lido e medido de verdade.` };
  }

  // §3.2 — a física da pasta_import_media (readPastaMedia → File → probe REAL)
  const imported: LauncherMediaItem[] = [];
  const failed: { rel: string; reason: string }[] = [];
  for (const rel of rels) {
    const res = await bridge.readPastaMedia(rel);
    if (res.error || !res.buffer) {
      failed.push({ rel, reason: res.error || 'arquivo vazio' });
      continue;
    }
    try {
      const file = new File([res.buffer], res.name || rel.split('/').pop() || 'arquivo', {
        type: kindMimeFor((rel.split('.').pop() || '').toLowerCase()),
      });
      const probed = await probeMediaFile(file);
      imported.push({ ...probed, localPath: `${st.path}/${rel}` });
    } catch (e: any) {
      failed.push({ rel, reason: String(e?.message || e).slice(0, 80) });
    }
  }

  if (imported.length) {
    ctx.addMedia(imported);
    pastaStore.setGranted(st.path);
    worklogManager.logDecision(
      'media_import_local_folder',
      `${imported.length} mídia(s) importada(s) POR CAMINHO dentro da concessão com probe real e kind derivado (${imported.map((i) => i.kind).join(', ')})`,
    );
  }

  const durInfo = imported
    .filter((i) => typeof i.durationSec === 'number')
    .map((i) => `${i.name} (${i.kind}${i.durationSec ? `, ${i.durationSec.toFixed(1)}s` : ''})`)
    .slice(0, 10);

  return {
    ok: imported.length > 0,
    summary:
      (imported.length
        ? `${imported.length} mídia(s) importada(s) POR CAMINHO com medição real — tipo de cada arquivo derivado da extensão (nunca "vídeo" fixo). `
        : '') +
      (durInfo.length ? `Importadas: ${durInfo.join('; ')}. ` : '') +
      (failed.length ? `Falhou: ${failed.map((f) => `${f.rel} (${f.reason})}`).join('; ')}.` : '') +
      (imported.length
        ? 'Já estão na aba Mídia e no meu contexto do próximo turno — monte com timeline_add_clip (media_name exato).'
        : ''),
    data: {
      imported: imported.map((i) => ({ name: i.name, kind: i.kind, durationSec: i.durationSec, width: i.width, height: i.height })),
      failed,
      path: folderPath,
    },
  };
}

/** [t65/d2] extensões que caracterizam ARQUIVO de mídia (a régua mediaFile.kindOfMedia). */
const MEDIA_KNOWN_EXTS: ReadonlySet<string> = new Set([
  'mp4', 'mkv', 'webm', 'mov', 'avi', 'mp3', 'wav', 'aac', 'ogg', 'flac', 'm4a',
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif',
]);

/* ------------------------------------------------------------------ */
/* [t60] PASTA DO AGENTE — os 4 executores (spec docs/                 */
/* spec-t60-pasta-agente.md · GO d1-d10 + Emendas A/B/C).              */
/* Leitura (status/list) é livre; import/export são mutantes (gate     */
/* t24). O main é a ENFORÇAÇÃO de disco; aqui valida entrada com a    */
/* régua PURA (pastaGuard) e reflete o estado no pastaStore pro       */
/* contexto do próximo turno e a UI.                                  */
/* ------------------------------------------------------------------ */

function pastaWebFail(): ToolExecutionResult {
  return {
    ok: false,
    summary:
      'A Pasta do Agente existe apenas no app desktop. No navegador eu não acesso o sistema de arquivos — importe pela aba Mídia e me diga o que entrou, que eu sigo daí.',
  };
}

function pastaNoGrantFail(): ToolExecutionResult {
  return {
    ok: false,
    summary:
      'Nenhuma pasta concedida nesta sessão. Peça ao dono para apertar o ÍCONE DE PASTA no canto do chat (ou o atalho /pasta) e escolher a pasta no diálogo nativo — a concessão é sempre gesto dele, nunca meu.',
  };
}

/** pasta_status — leitura livre: o retrato vivo da concessão (com o nível). */
async function pastaStatusTool(ctx: ToolExecutionContext): Promise<ToolExecutionResult> {
  const bridge = desktopBridge();
  if (!bridge?.pastaStatus) return pastaWebFail();
  const st = await bridge.pastaStatus();
  // [t68/d2] o NÍVEL atravessa: uma verdade só (main → store → contexto/UI)
  pastaStore.setGranted(st.granted ? st.path : null, st.searchOutside ?? []);
  if (!st.granted) return pastaNoGrantFail();
  const snap = pastaStore.get();
  ctx.log(`[pasta] concessão ativa: ${snap.folderName}`);
  return {
    ok: true,
    summary:
      `Pasta concedida: ${st.path} · ${snap.entries.length} mídia(s) na última listagem` +
      (snap.ignoredCount ? ` · ${snap.ignoredCount} arquivo(s) não-mídia invisível(is)` : '') +
      (snap.truncated ? ' · listagem truncada (pasta grande — use subpastas)' : '') +
      ` · Permissão: leitura de mídia${snap.searchOutside.length ? ` + BUSCA-FORA (${snap.searchOutside.length} pasta(s): ${snap.searchOutside.map((r) => r.split(/[\\/]/).pop() ?? r).join(', ')})` : ' · busca-fora DESLIGADA'}` +
      `. O export deste projeto gravará em ${GALAXYCUT_SUBDIR}/ dentro dela.`,
    data: { path: st.path, listed: snap.entries.length, ignored: snap.ignoredCount, truncated: snap.truncated, searchOutside: snap.searchOutside },
  };
}

/** pasta_list_media — leitura livre: NOME é contrato (Dynamic Shorts §2).
 *  [t68/d2] com search_outside (query): procura mídia por NOME nas raízes
 *  de busca-fora ESCOLHIDAS pelo dono — somente leitura, cada resultado
 *  DECLARA a raiz. Sem a concessão acesa → recusa que ensina o gesto. */
async function pastaListTool(ctx: ToolExecutionContext, params: Record<string, any> = {}): Promise<ToolExecutionResult> {
  const bridge = desktopBridge();

  // [t68/d2] ROTA DE BUSCA-FORA — o "achar um vídeo em outro lugar" do dono
  const searchQuery = typeof params.search_outside === 'string' ? params.search_outside.trim() : '';
  if (searchQuery) {
    if (!bridge?.searchPastaOutside || !bridge?.pastaStatus) return pastaWebFail();
    const st = await bridge.pastaStatus();
    if (!st.granted) return pastaNoGrantFail();
    pastaStore.setGranted(st.path, st.searchOutside ?? []);
    const roots = st.searchOutside ?? [];
    if (!roots.length) {
      return {
        ok: false,
        summary:
          `A busca-fora está DESLIGADA — eu só leio a pasta concedida. O dono ativa no ícone de pasta do chat (ou /pasta) escolhendo as pastas onde eu posso procurar; a concessão é sempre gesto dele.`,
      };
    }
    const res = await bridge.searchPastaOutside(searchQuery);
    if (res.error === 'off') {
      return { ok: false, summary: 'A busca-fora foi desligada pelo dono — a fronteira é o gesto dele (ícone de pasta do chat).' };
    }
    if (res.error) return { ok: false, summary: `Falha na busca-fora: ${res.error}` };
    const results = res.results ?? [];
    // AUDITÁVEL: cada busca fora fica no worklog com a query e as raízes
    worklogManager.logDecision('pasta_list_media', `BUSCA-FORA "${searchQuery}" em ${roots.length} raiz(es) autorizada(s) — ${results.length} resultado(s)${res.truncated ? ' (truncada no teto de 50)' : ''}`);
    ctx.log(`[pasta] busca-fora "${searchQuery}": ${results.length} resultado(s)`);
    const lines = results.map((r) => `${r.rootName}/${r.relPath} · ${r.kind} · ${(r.size / 1048576).toFixed(1)}MB`);
    return {
      ok: true,
      summary:
        `BUSCA-FORA "${searchQuery}": ${results.length} mídia(s) por nome nas pastas autorizadas (${roots.map((r) => r.split(/[\\/]/).pop() ?? r).join(', ')}). ` +
        (res.truncated ? 'ATENÇÃO: truncada no teto de 50 — refine o termo. ' : '') +
        (results.length
          ? 'Importe com media_import_local_folder (folder_path = caminho ABSOLUTO do arquivo listado).'
          : 'Nada encontrado — outro termo ou outra raiz com o dono.'),
      data: { query: searchQuery, roots, results, truncated: !!res.truncated, listing: lines.join('\n') },
    };
  }

  if (!bridge?.listPasta) return pastaWebFail();
  const res = await bridge.listPasta();
  if (res.error === 'no-grant') return pastaNoGrantFail();
  if (res.error) return { ok: false, summary: `Falha ao ler a pasta: ${res.error}` };
  const entries = (res.entries ?? []).map((e) => ({
    relPath: e.relPath, name: e.name, ext: e.ext, kind: e.kind, depth: e.relPath.split('/').length,
  }));
  pastaStore.setGranted(res.path ?? null);
  pastaStore.setListing(entries, res.ignoredCount ?? 0, !!res.truncated);
  ctx.log(`[pasta] ${entries.length} mídia(s) listada(s)`);

  // o RETORNO pro LLM: nomes COM subpasta (contrato) — cap honesto de linhas
  const lines: string[] = [];
  for (const e of entries.slice(0, 120)) {
    lines.push(`${e.relPath} · ${e.kind}`);
  }
  const truncNote = entries.length > 120 ? `\n…(+${entries.length - 120} — liste por subpasta ou importe direto)` : '';
  return {
    ok: true,
    summary:
      `${entries.length} mídia(s) na pasta (nomes = contrato: poses/gameplay/take). ` +
      (res.ignoredCount ? `${res.ignoredCount} arquivo(s) não-mídia ignorado(s) (invisíveis). ` : '') +
      (res.truncated ? 'ATENÇÃO: listagem truncada no teto de 2000 — prefira subpastas. ' : '') +
      `Importe com pasta_import_media (rel_paths exatos).`,
    data: { entries: entries.slice(0, 200), listing: lines.join('\n') + truncNote },
  };
}

/** pasta_import_media — MUTANTE: bytes do main → File → probe REAL → biblioteca. */
async function pastaImportTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const bridge = desktopBridge();
  if (!bridge?.readPastaMedia || !bridge?.pastaStatus) return pastaWebFail();

  const raw = Array.isArray(params.rel_paths) ? params.rel_paths : [];
  const rels: string[] = [];
  for (const r of raw) {
    const safe = safeRelPath(String(r ?? ''));
    if (safe) rels.push(safe);
  }
  if (!rels.length) {
    return { ok: false, summary: 'Informe rel_paths (array) com os caminhos exatos da listagem — ex.: ["poses/ponto-final.png", "take-voz.wav"].' };
  }
  if (rels.length > 50) {
    return { ok: false, summary: `Muitos arquivos de uma vez (${rels.length}). Importe em lotes de até 50 — cada arquivo é lido e medido de verdade.` };
  }

  const st = await bridge.pastaStatus();
  if (!st.granted) return pastaNoGrantFail();
  if (!ctx.addMedia) {
    return { ok: false, summary: 'Biblioteca de mídia não disponível nesta sessão.' };
  }

  const imported: LauncherMediaItem[] = [];
  const failed: { rel: string; reason: string }[] = [];
  for (const rel of rels) {
    const res = await bridge.readPastaMedia(rel);
    if (res.error || !res.buffer) {
      failed.push({ rel, reason: res.error || 'arquivo vazio' });
      continue;
    }
    try {
      // o probe REAL (molde t36 do stock): duração/dimensões medidas do
      // arquivo DE VERDADE — nada de kind hardcoded (a dívida da tool velha)
      const file = new File([res.buffer], res.name || rel.split('/').pop() || 'arquivo', {
        type: kindMimeFor((rel.split('.').pop() || '').toLowerCase()),
      });
      const probed = await probeMediaFile(file);
      imported.push({ ...probed, localPath: `${st.path}/${rel}` });
    } catch (e: any) {
      failed.push({ rel, reason: String(e?.message || e).slice(0, 80) });
    }
  }

  if (imported.length) {
    ctx.addMedia(imported);
    pastaStore.setGranted(st.path);
    worklogManager.logDecision('pasta_import_media', `${imported.length} mídia(s) da Pasta do Agente com probe real`);
  }

  const durInfo = imported
    .filter((i) => typeof i.durationSec === 'number')
    .map((i) => `${i.name} (${i.durationSec!.toFixed(1)}s)`)
    .slice(0, 10);

  return {
    ok: imported.length > 0,
    summary:
      (imported.length
        ? `${imported.length} mídia(s) importada(s) com medição real (duração/dimensões) e adicionadas à biblioteca. `
        : '') +
      (durInfo.length ? `Durações medidas: ${durInfo.join(', ')}. ` : '') +
      (failed.length ? `Falhou: ${failed.map((f) => `${f.rel} (${f.reason})`).join('; ')}.` : '') +
      (imported.length ? 'Os arquivos já estão visíveis na aba Mídia e no meu contexto do próximo turno.' : ''),
    data: {
      imported: imported.map((i) => ({ name: i.name, kind: i.kind, durationSec: i.durationSec, width: i.width, height: i.height })),
      failed,
    },
  };
}

/** pasta_export_file — MUTANTE: texto do agente → <pasta>/galaxycut/ (d3/d8). */
async function pastaExportTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const bridge = desktopBridge();
  if (!bridge?.writePasta) return pastaWebFail();

  const filename = String(params.filename || '').trim();
  const text = String(params.text ?? '');
  if (!filename) return { ok: false, summary: 'Informe filename (com extensão md/json/txt/srt) e text (o conteúdo completo).' };
  if (!text.trim()) return { ok: false, summary: 'text vazio — nada para gravar. Escreva o conteúdo (roteiro, mapa de edição, notas).' };
  if (text.length > 2_000_000) return { ok: false, summary: 'Conteúdo grande demais (limite 2 MB de texto).' };

  const subfolder = params.subfolder ? String(params.subfolder) : undefined;
  const confirm = params.confirm_overwrite === true;

  const res = await bridge.writePasta({ name: filename, text, subfolder, confirm });

  if (res.needsConfirm) {
    // d3 — JAMAIS silencioso: o dono decide entre confirmar e o nome novo
    return {
      ok: false,
      summary:
        `"${filename}" JÁ EXISTE na pasta (${GALAXYCUT_SUBDIR}/${subfolder ? subfolder + '/' : ''}). ` +
        `Escolha: (a) pedir confirmação do dono para sobrescrever e re-chamar com confirm_overwrite=true, ou ` +
        `(b) gravar com outro nome — sugestão: "${res.suggestion}".`,
      data: { needsConfirm: true, existing: res.path, suggestion: res.suggestion },
    };
  }
  if (res.error) {
    const teaches =
      res.error === 'bad-ext'
        ? ' Extensões aceitas: md, json, txt, srt (texto) e os formatos de mídia.'
        : res.error === 'no-grant'
          ? ' Peça ao dono o /pasta primeiro.'
          : '';
    return { ok: false, summary: `Não gravei: ${res.error}.${teaches}` };
  }
  ctx.log(`[pasta] gravado: ${filename}`);
  worklogManager.logDecision('pasta_export_file', `gravado ${filename} em ${GALAXYCUT_SUBDIR}/ da Pasta do Agente`);
  return {
    ok: true,
    summary: `"${filename}" gravado em ${res.written} — o dono pega e altera de lá. Render/vídeo saem pelo fluxo de export, que já aponta pra ${GALAXYCUT_SUBDIR}/ por padrão quando a pasta está ativa.`,
    data: { written: res.written },
  };
}

/** mime honesto por extensão (o File do probe usa só como dica). */
function kindMimeFor(ext: string): string {
  if (['mp4', 'mkv', 'webm', 'mov', 'avi'].includes(ext)) return `video/${ext === 'mov' ? 'quicktime' : ext}`;
  if (['mp3', 'wav', 'aac', 'ogg', 'flac', 'm4a'].includes(ext)) return `audio/${ext}`;
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'].includes(ext)) return `image/${ext}`;
  return 'application/octet-stream';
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
 *
 * [v1.7.11/campo] O CACHE SOBREVIVE AO RELOAD — o teste de campo provou a
 * fratura: um restart/recarregamento do renderer no meio da sessão nascia
 * com o Map VAZIO e a IA ouvia "esta url não vem de uma busca desta
 * sessão" pra um asset que ELA TINHA acabado de buscar (a etiqueta de
 * direitos viajava com o item — o intent da validação morria com o Map).
 * Agora o cache vive no localStorage (guard Node: sem localStorage, o Map
 * em memória de sempre), born-dated e com teto de 300 entradas FIFO.
 */
const STOCK_CACHE_LS_KEY = 'galaxycut.ponte.stockCache.v1';
const STOCK_CACHE_MAX_ENTRIES = 300;

type StockCacheEntry = { item: StockItem; type: 'video' | 'image' | 'music' | 'sfx'; at: number };

function loadStockCache(): Map<string, StockCacheEntry> {
  const m = new Map<string, StockCacheEntry>();
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STOCK_CACHE_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as [string, StockCacheEntry][];
        if (Array.isArray(parsed)) {
          for (const [k, v] of parsed) {
            if (typeof k === 'string' && v && v.item && typeof v.item.url === 'string') m.set(k, v);
          }
        }
      }
    }
  } catch {
    /* cache corrompido = nasce vazio (o honesto: a IA rebusca) */
  }
  return m;
}

function persistStockCache(m: Map<string, StockCacheEntry>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const entries = [...m.entries()].slice(-STOCK_CACHE_MAX_ENTRIES);
    localStorage.setItem(STOCK_CACHE_LS_KEY, JSON.stringify(entries));
  } catch {
    /* quota cheia: o cache em memória segue valendo nesta sessão */
  }
}

const stockSessionItems = loadStockCache();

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
  // ([v1.7.11] born-dated e persistido: sobrevive ao reload do renderer)
  for (const it of results) {
    stockSessionItems.set(it.url, { item: it, type, at: Date.now() });
  }
  while (stockSessionItems.size > STOCK_CACHE_MAX_ENTRIES) {
    stockSessionItems.delete(stockSessionItems.keys().next().value as string);
  }
  persistStockCache(stockSessionItems);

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
        'Esta url não vem de uma busca de stock deste app (o cache de buscas sobrevive a restarts desde a v1.7.11, com a etiqueta de direitos) — só baixo assets escolhidos na media_search_stock_assets. ' +
        'Para YouTube/redes sociais: o download AUTOMATIZADO está pendente de decisão do usuário (não faço por conta própria) — no desktop, o caminho honesto segue sendo system_run_command com o binário instalado (ex.: ytgrap), se o usuário pedir. ' +
        'Faça a busca de stock primeiro e escolha um resultado (a url exata do campo url).',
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
 * [t39/C2] Canvas 2D do renderer pra prévia PNG do sticker (fonte INJETÁVEL:
 * a lib pura recebe o factory; sem document — Node/provas — devolve
 * undefined e o clipe segue REAL: quem desenha é o render do app).
 */
function stickerMakeCanvas() {
  if (typeof document === 'undefined') return undefined;
  return (w: number, h: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    return { ctx, canvas: { toDataURL: () => canvas.toDataURL('image/png') } };
  };
}

/**
 * [t39/C3] B-ROLL REAL — o pedido literal do Luke (2×): "imagens ou vídeos
 * ilustrativos" pro que o personagem fala, DENTRO da timeline.
 * Orquestra o substrato t36 (busca com etiqueta de direitos → download →
 * biblioteca) e vai ALÉM: cria o clipe na V2 (o que faltava — o download
 * sozinho deixava o usuário sem as imagens NA TIMELINE). IMAGEM primeiro
 * (prioridade de campo da t46); sem canvas de imagem, tenta vídeo. O
 * clip-shaping puro vive no visualTools (buildBrollClip).
 *
 * [t59] COPILOTO V3 P2 — +keyword: o TEMPO deixa de ser adivinhado. Com
 * keyword, as ocorrências vêm da transcrição word-level
 * (findKeywordOccurrences: words/segments do turno OU text.words das
 * legendas da timeline — o C1 passou a gravar) e o b-roll entra NO TEMPO
 * DE CADA PALAVRA (até max_insertions, 1 download → N clipes). Sem
 * keyword: start_timestamp manual, como sempre.
 */
async function insertBroll(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const q = String(params.search_query ?? params.query ?? '').trim();
  const keyword = String(params.keyword ?? '').trim();
  if (!q && !keyword) {
    return {
      ok: false,
      summary:
        'B-roll precisa do termo de busca (search_query — ex.: "cidade ao amanhecer") OU de uma keyword (a busca usa a palavra falada, ex.: "cidade").',
    };
  }
  const query = q || keyword; // [t59] keyword sozinha também resolve a busca
  if (!ctx.addMedia) {
    return { ok: false, summary: 'Biblioteca de mídia não disponível nesta sessão — o download precisa da biblioteca do harness (aba Mídia).' };
  }

  // [t59] resolve os TEMPOS: keyword (a fala manda) × timestamp (manual).
  let starts: number[] = [];
  let keywordNote = '';
  if (keyword) {
    const hits = findKeywordOccurrences(ctx.getClips() as any[], params);
    if (hits.length === 0) {
      const hasLegend = ctx.getClips().some(
        (c) => (c as any).trackIndex === 2 && (c as any).text && !(c as any).sticker,
      );
      return {
        ok: false,
        summary:
          `A keyword "${keyword}" não casa NENHUMA palavra da transcrição. ` +
          (hasLegend
            ? 'As legendas existem mas não têm tempos por palavra — rode subtitle_generate_word_sync e recrie as legendas (o subtitle_apply_preset grava os words agora), ou passe words/segments do word-sync no params.'
            : 'Ainda não há transcrição com tempos por palavra — rode subtitle_generate_word_sync (e subtitle_apply_preset pra gravar as legendas com words) antes de pedir b-roll por keyword, ou passe words/segments no params.'),
      };
    }
    const maxIns = Math.max(1, Math.floor(Number(params.max_insertions) || 1));
    starts = hits.slice(0, maxIns).map((h) => h.start);
    keywordNote = ` no tempo da palavra "${keyword}" (${hits.length} ocorrência(s) na transcrição, ${starts.length} coberta(s): ${starts.map((s) => s.toFixed(2) + 's').join(', ')})`;
  } else {
    const st = Number(params.start_timestamp ?? params.start_sec);
    if (!Number.isFinite(st)) {
      return {
        ok: false,
        summary: 'Sem keyword, o b-roll precisa do start_timestamp (segundos) — ou passe keyword e o tempo vem da palavra falada.',
      };
    }
    starts = [Math.max(0, st)];
  }

  // IMAGEM primeiro (prioridade de campo), vídeo como plano B
  const wanted: { category: string; type: 'image' | 'video' }[] =
    String(params.media_kind ?? '').toLowerCase() === 'video'
      ? [{ category: 'videos', type: 'video' }]
      : [{ category: 'photos', type: 'image' }, { category: 'videos', type: 'video' }];

  let chosen: { url: string; title?: string; type: 'image' | 'video' } | null = null;
  let lastSearchFail: string | null = null;
  for (const w of wanted) {
    const res = await searchStockAssets(ctx, { query, category: w.category });
    if (res.ok && Array.isArray((res.data as any)?.results) && (res.data as any).results.length > 0) {
      const cands = ((res.data as any).results as any[]).map((r) => ({ ...r, type: w.type }));
      const pick = chooseBrollAsset(cands);
      if (pick) {
        chosen = { url: String(pick.url), title: String(pick.title ?? query), type: w.type };
        break;
      }
    } else if (!res.ok) {
      lastSearchFail = res.summary;
    }
  }
  if (!chosen) {
    return {
      ok: false,
      summary:
        `Nenhum asset de stock utilizável para "${query}"${lastSearchFail ? ` — última busca: ${lastSearchFail}` : ''}. ` +
        'Alternativa honesta: um motion graphic (code_inject_to_timeline_track) cobre a fala com texto animado em vez de stock.',
    };
  }

  // download + biblioteca (substrato t36 PURO — eu consumo, não modifico)
  const dl = await downloadStockAsset(ctx, { url: chosen.url });
  if (!dl.ok) {
    return {
      ok: false,
      summary: `${dl.summary} — a busca achou "${chosen.title}" mas o download falhou; tente de novo ou baixe manualmente com media_download_from_url.`,
    };
  }
  const name = String((dl.data as any)?.name ?? '');
  // [t67/d6a] A RESOLUÇÃO UNIFICADA — a MESMA fonte do timeline_add_clip
  // (a segunda verdade morreu): o lookup exato-reverse "último vence"
  // falhava 3× no campo (#204/#212/#213 — "insira pelo botão da aba Mídia")
  // porque a biblioteca era lida com o closure do render ainda VELHO (a
  // causa raiz foi curada NA FONTE: mediaItemsRef no workspace). Aqui:
  // exato único → usa; homônimos → ambiguidade que ENSINA; ausente →
  // candidatos (a IA corrige na hora).
  const lib = ctx.getMediaLibrary ? ctx.getMediaLibrary() : [];
  const mediaRes = resolveMediaByName(name, lib);
  if (mediaRes.ok !== true) {
    return {
      ok: false,
      summary: `O asset baixou e entrou na biblioteca ("${name}"), mas a resolução falhou: ${mediaRes.note}`,
    };
  }
  const media = mediaRes.media as LauncherMediaItem;

  // [t59] clipe REAL na V2 pra CADA tempo resolvido — 1 download, N
  // inserções (o mesmo asset cobre cada ocorrência da keyword).
  let workingClips = ctx.getClips();
  const made: string[] = [];
  for (const start of starts) {
    const verdict = buildBrollClip(workingClips, media as any, { ...params, start_timestamp: start });
    if (verdict.ok !== true || !verdict.clips) {
      return { ok: false, summary: verdict.summary };
    }
    workingClips = verdict.clips as typeof workingClips;
    made.push(`${start.toFixed(2)}s`);
  }
  ctx.setClips(workingClips as TimelineClipLite[]);
  worklogManager.logDecision(
    'visual_insert_broll',
    keyword
      ? `b-roll ${media.kind} "${name.slice(0, 40)}"${keywordNote}`
      : `b-roll ${media.kind} "${name.slice(0, 40)}" em ${params.start_timestamp ?? 0}s`,
  );
  return {
    ok: true,
    summary:
      (made.length === 1
        ? `B-roll inserido${keywordNote} ("${name}", ${made[0]}).`
        : `${made.length} b-rolls inseridos${keywordNote} ("${name}" em ${made.join(', ')}).`) +
      ' O clipe está na V2 — a prévia acende e o export desenha.',
    data: {
      clip: 'last',
      media_name: name,
      insertions: made,
      ...(keyword ? { keyword, occurrences: starts } : {}),
      ...((dl.data as any) ?? {}),
    },
  };
}

/**
 * [t39/C3] BEATS REAIS: decodifica a música (renderer), acha picos de
 * energia (beatTools — janelas RMS + sanidade de BPM) e divide o clipe
 * da V1 em cada beat (molde splitClip, cascatado). PCM sintético na
 * prova; aqui a mídia é real.
 */
async function matchBeatsToCuts(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const clips = ctx.getClips();
  const rawTrack = params.music_track_index != null ? Number(params.music_track_index) : NaN;
  const music =
    Number.isFinite(rawTrack)
      ? clips.find((c) => c.trackIndex === rawTrack && c.mediaUrl)
      : clips.find((c) => (c as any).mediaKind === 'audio' && c.mediaUrl) ??
        clips.find((c) => c.trackIndex >= 3 && c.mediaUrl);
  if (!music) {
    return {
      ok: false,
      summary:
        'Nenhuma faixa de música na timeline. Importe música (media_download_from_url com categoria musics, ou a aba Mídia) ' +
        'e informe music_track_index se ela não estiver em A1/A2 (3/4).',
    };
  }
  const file = getRegisteredFile(music.mediaUrl);
  if (!file) {
    return { ok: false, summary: `A mídia da faixa de música ("${music.name}") não tem o arquivo em memória — reimporte antes de alinhar cortes.` };
  }

  // decodificação no renderer (import dinâmico, molde word-sync — lição L2)
  let pcm: Float32Array;
  let sampleRate: number;
  try {
    const { decodeAudioOf } = await import('../editor/wav');
    const buf = await decodeAudioOf(file, Math.max(5, Math.ceil(music.durationSec || 30)));
    sampleRate = buf.sampleRate;
    pcm = buf.getChannelData(0);
  } catch (e: any) {
    return {
      ok: false,
      summary:
        `Não consegui decodificar o áudio da faixa ("${String(e?.message || e).slice(0, 120)}") — a decodificação roda no renderer do app; ` +
        'confira se o arquivo é um áudio válido e tente de novo.',
    };
  }

  const { beats, bpm, note } = findBeatsFromPcm(pcm, sampleRate);
  if (beats.length < 2) {
    return {
      ok: false,
      summary: `${note} A faixa precisa ter pulso percussivo pra alinhar cortes — fala/pad não tem beat detectável.`,
    };
  }

  // divide o clipe da V1 em cada beat DENTRO dele (cascade: a 2ª metade
  // do split anterior herda o resto e cobre o beat seguinte)
  const cur = [...ctx.getClips()];
  const splitTimes: number[] = [];
  const newIds: string[] = [];
  for (const bt of beats) {
    const idx = cur.findIndex(
      (c) =>
        c.trackIndex === 0 &&
        !(c as any).text &&
        !(c as any).tsxCode &&
        bt > (c as any).startSec + 0.15 &&
        bt < (c as any).startSec + (c as any).durationSec - 0.15,
    );
    if (idx < 0) continue;
    const clip = cur[idx] as any;
    const t = bt - clip.startSec;
    const first = { ...clip, durationSec: t };
    const second = {
      ...clip,
      id: `${clip.id}_b${Math.round(bt * 1000).toString(36)}`,
      name: `${clip.name} (beat)`,
      startSec: clip.startSec + t,
      durationSec: clip.durationSec - t,
    };
    cur.splice(idx, 1, first, second);
    splitTimes.push(Number(bt.toFixed(2)));
    newIds.push(first.id, second.id);
  }
  if (splitTimes.length === 0) {
    return {
      ok: false,
      summary: `Beats detectados (${beats.length} picos, BPM ${bpm}) mas NENHUM cai dentro de clipe de vídeo da V1 — o vídeo principal precisa cobrir os tempos da música (importe o vídeo primeiro, música por cima).`,
    };
  }
  ctx.setClips(cur);
  worklogManager.logDecision('audio_match_beat_to_cuts', `${splitTimes.length} cortes nos beats (BPM ${bpm})`);
  return {
    ok: true,
    summary:
      `${splitTimes.length} corte(s) alinhados aos beats da faixa "${music.name}" (BPM ${bpm}${note ? ` · ${note}` : ''}) — ` +
      `tempos: ${splitTimes.slice(0, 8).join('s, ')}${splitTimes.length > 8 ? 's, …' : 's'}. ` +
      'Os clipes da V1 agora casam com o pulso; ajuste fino no editor se algum corte caiu no meio de palavra falada.',
    data: { beats: splitTimes, bpm, detected_peaks: beats.length, new_clip_ids: newIds },
  };
}

/* ------------------------------------------------------------------ */
/* [r17/t66·d2] FONTE DECLARADA — cache da sessão + mix da janela       */
/* ------------------------------------------------------------------ */

/** Entrada do cache de transcrição da SESSÃO (a prévia da conferência d3). */
interface TranscriptEntry {
  words: Array<{ w: string; start: number; end: number }>;
  segments: Array<{ text: string; start: number; end: number; words: Array<{ w: string; s: number; e: number }> }>;
  source: Record<string, unknown>;
  at: number;
}

/**
 * [r17/t66·d2] Cache de transcrição DA SESSÃO — a fonte certa responde pela
 * chave DELA, nunca por outra. clip: (arquivo, lang, modelo) — o arquivo é
 * imutável na sessão. mix: (forma dos clipes audíveis, lang, modelo, janela)
 * — QUALQUER edição (mover/fatiar/remover/speed) muda o hash → invalidação
 * automática. FIFO de 8 (memória honesta, a sessão não incha).
 */
const transcriptCache = new Map<string, TranscriptEntry>();
const TRANSCRIPT_CACHE_MAX = 8;

function rememberTranscript(key: string, entry: TranscriptEntry) {
  transcriptCache.set(key, entry);
  while (transcriptCache.size > TRANSCRIPT_CACHE_MAX) {
    const oldest = transcriptCache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    transcriptCache.delete(oldest);
  }
}

/** Hash da FORMA audível da timeline — o que invalida o cache do mix. */
function mixShapeHash(clips: TimelineClipLite[]): string {
  return clips
    .filter((c) => c.mediaUrl)
    .map((c) => `${c.id}:${c.startSec.toFixed(3)}:${c.durationSec.toFixed(3)}:${c.speed ?? 1}`)
    .sort()
    .join('|');
}

/** Re-agrupa as words SOBREVIVENTES da guarda em caixinhas de N palavras — o
 *  formato que o subtitle_apply_preset e a UI esperam (segments com words). */
function regroupWords(
  words: Array<{ w: string; start: number; end: number }>,
  maxWords: number
): TranscriptEntry['segments'] {
  const segments: TranscriptEntry['segments'] = [];
  for (let i = 0; i < words.length; i += maxWords) {
    const chunk = words.slice(i, i + maxWords);
    segments.push({
      text: chunk.map((w) => w.w).join(' '),
      start: chunk[0].start,
      end: chunk[chunk.length - 1].end,
      words: chunk.map((w) => ({ w: w.w, s: w.start, e: w.end })),
    });
  }
  return segments;
}

/* ------------------------------------------------------------------ */
/* [r17/t66·d4] VIA DE QUALIDADE — servidor Whisper local (large-v3).   */
/* O molde exato do demucs r16/A.2: endpoint no galaxycut_api_keys      */
/* (readWhisperEndpoint), contrato NOSSO (scripts/whisper-local-server.py,*/
/* POST /transcribe), honest-degraded sem servidor (o wasm base segue   */
/* fallback com a guarda — offline-first intacto).                      */
/* ------------------------------------------------------------------ */

/** Encoda PCM 16k mono como WAV 16-bit (para mandar o MIX ao servidor). */
function encodeWav16kMono(pcm: Float32Array): Uint8Array {
  const n = pcm.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true); // sr × 2 bytes
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

/** Uma transcrição no servidor da casa (molde do fetch demucs). LANÇA no erro. */
async function tryWhisperServerTranscribe(
  endpoint: string,
  bytes: Uint8Array,
  lang: string
): Promise<{ words: GuardWord[]; model: string; note: string }> {
  let b64 = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    b64 += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  const res = await fetch(endpoint.replace(/\/+$/, '') + WHISPER_CONTRACT_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ in: b64, lang: lang === 'auto' ? null : lang }),
  });
  const json: any = await res.json();
  if (!res.ok || !json?.ok || !Array.isArray(json.words)) {
    throw new Error(json?.error || `HTTP ${res.status}`);
  }
  return {
    words: json.words
      .map((w: any) => ({ w: String(w?.w ?? ''), s: Number(w?.s), e: Number(w?.e) }))
      .filter((w: GuardWord) => w.w !== '' && Number.isFinite(w.s) && Number.isFinite(w.e) && w.e > w.s),
    model: String(json.model || 'large-v3'),
    note: String(json.note || ''),
  };
}

/**
 * A VIA DE QUALIDADE com fallback honesto: servidor configurado → large-v3
 * dele; servidor caído/ausente → wasm base com a nota (o offline-first da
 * casa — o base segue fallback, a guarda d1 cobre OS DOIS caminhos).
 */
async function transcribeViaServerOrWasm(
  ctx: ToolExecutionContext,
  getBytes: () => Promise<Uint8Array>,
  lang: string,
  model: 'tiny' | 'base' | 'small',
  wasmFallback: () => Promise<GuardWord[]>
): Promise<{ words: GuardWord[]; engine: string; engineNote: string }> {
  const ep = typeof localStorage !== 'undefined' ? readWhisperEndpoint((k) => localStorage.getItem(k)) : '';
  if (ep) {
    try {
      ctx.log(`via de qualidade: servidor Whisper local (${ep}) — large-v3 word-level…`);
      const srv = await tryWhisperServerTranscribe(ep, await getBytes(), lang);
      if (srv.words.length) {
        return { words: srv.words, engine: `whisper-local-server (${srv.model})`, engineNote: srv.note };
      }
      ctx.log('servidor respondeu com ZERO palavras — caindo pro wasm base com nota');
      return {
        words: await wasmFallback(),
        engine: `whisper wasm (${model}/q8)`,
        engineNote: `servidor ${ep} devolveu zero palavras — fallback wasm base`,
      };
    } catch (e: any) {
      const causa = String(e?.message || e).slice(0, 100);
      ctx.log(`servidor Whisper não respondeu (${causa}) — fallback wasm base com nota`);
      return {
        words: await wasmFallback(),
        engine: `whisper wasm (${model}/q8)`,
        engineNote: `servidor ${ep} não respondeu (${causa}) — usado o wasm base`,
      };
    }
  }
  return { words: await wasmFallback(), engine: `whisper wasm (${model}/q8)`, engineNote: '' };
}

/**
 * [r17/t66·d2] MIX da janela da timeline do harness — o PCM 16k mono do que
 * se OUVE entre winStart e winEnd. Molde físico do extractTimelinePcm16k do
 * editor (subtitles.ts), adaptado à forma TimelineClipLite: mediaUrl →
 * getRegisteredFile → decodeAudioOf, posicionamento por startSec/durationSec
 * com playbackRate=speed. A janela parcial recorta cada clipe na interseção.
 */
async function mixHarnessPcm16k(
  clips: TimelineClipLite[],
  winStart: number,
  winEnd: number
): Promise<{ pcm: Float32Array; clipCount: number; durationSec: number }> {
  const audible = clips.filter((c) => c.mediaUrl && getRegisteredFile(c.mediaUrl));
  if (!audible.length) return { pcm: new Float32Array(0), clipCount: 0, durationSec: 0 };
  const dur = Math.max(0.5, winEnd - winStart);
  const OAC: typeof OfflineAudioContext =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const off = new OAC(1, Math.max(1, Math.ceil(dur * 16000)), 16000);
  const { decodeAudioOf } = await import('../editor/wav');
  const bufCache = new Map<string, AudioBuffer>();
  let clipCount = 0;
  for (const c of audible) {
    const key = c.mediaUrl!;
    if (!bufCache.has(key)) {
      const file = getRegisteredFile(key);
      if (file) {
        try {
          bufCache.set(key, await decodeAudioOf(file, Math.max(5, Math.ceil(c.durationSec))));
        } catch {
          /* mídia indecodificável fica fora do mix — a contagem declara */
        }
      }
    }
    const buf = bufCache.get(key);
    if (!buf) continue;
    if (c.startSec >= winEnd || c.startSec + c.durationSec <= winStart) continue; // fora da janela
    clipCount++;
    const src = off.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = c.speed ?? 1;
    src.connect(off.destination);
    const offsetInClip = Math.max(0, winStart - c.startSec); // quanto já passou antes da janela
    const playedInWindow = Math.min(c.durationSec - offsetInClip, winEnd - Math.max(c.startSec, winStart));
    if (playedInWindow > 0.05) {
      src.start(Math.max(0, c.startSec - winStart), offsetInClip * (c.speed ?? 1), playedInWindow * (c.speed ?? 1));
    }
  }
  const rendered = await off.startRendering();
  return { pcm: new Float32Array(rendered.getChannelData(0)), clipCount, durationSec: dur };
}

/**
 * [t43→r17/t66] Alinhamento palavra por palavra — Whisper real, AGORA com
 * FONTE DECLARADA e GUARDA DE ALUCINAÇÃO. O t43 ligou o ASR real; o campo do
 * dono (v1.5.9, skill Dynamic Shorts) provou os 2 buracos que esta versão
 * fecha: (1) a fonte era IMPLÍCITA — clips.find(trackIndex===0), o primeiro
 * do ARRAY (ordem de inserção, não temporal): o mp3 movido (#157) devolveu o
 * resultado do MESMO clipe do #138 e o retorno CALOU a fonte; (2) a saída
 * era aceita CRUA — words além da duração do material (61.82s num clipe de
 * 60.1s) e 3 palavras alucinadas sobre silêncio passavam como karaokê.
 * Agora: target explícito (clip_id = O áudio daquele clipe · timeline = o
 * MIX da janela), data.source DECLARA a fonte, cache por fonte com
 * invalidação por edição, e a régua do whisperGuard (clamp + sem-fala por
 * RMS medido + sintomas nomeados) na saída.
 */
/**
 * [t83/P0] ORÇAMENTO DA TRANSCRIÇÃO — recusa RÁPIDA antes de queimar 5 min.
 *
 * O campo mediu um word-sync de 339 s que acabou em NADA: o wasm estourou o
 * teto, o worker foi morto e o honest-fall devolveu blocos de fala SEM
 * tempos por palavra. Quando o orçamento já diz que a transcrição vai
 * estourar, o caminho honesto é NÃO GRINDAR: recusar na hora, declarando o
 * custo estimado e o menu que destrava.
 *
 * Devolve o resultado de recusa ou null (pode seguir).
 */
function whisperBudgetRefusal(
  escopo: string,
  model: string,
  durationSec: number,
  tetoMs: number
): ToolExecutionResult | null {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return null;
  const { ratio, measured } = wasmRatioFor(model);
  const estimateMs = estimateWasmMs(model, durationSec);
  if (estimateMs <= tetoMs) return null;
  const minutos = (estimateMs / 60000).toFixed(1);
  const tetoS = Math.round(tetoMs / 1000);
  const janelaMax = Math.floor(tetoMs / (ratio * 1000));
  return {
    ok: false,
    summary:
      `ORÇAMENTO ESTOURADO — ${escopo}: ${durationSec.toFixed(1)}s de áudio no Whisper wasm ${model} levariam ~${minutos}min ` +
      `(${measured ? `razão MEDIDA nesta máquina: ${ratio.toFixed(1)}× o tempo real` : `razão estimada (dogfood): ${ratio.toFixed(1)}× o tempo real (sem medição ainda)`}) — acima do teto de ${tetoS}s. ` +
      `Nenhuma transcrição rodou (a ponte não fica presa). Para destravar, UM destes caminhos: ` +
      `(1) o CLIPE com fala: subtitle_generate_word_sync target=clip_id + clip_id=<id> (o caminho do campo: o clipe, não a timeline inteira); ` +
      `(2) uma janela menor: start_sec/end_sec (até ~${janelaMax}s por janela); ` +
      `(3) o servidor Whisper local (motor rápido — configure o endpoint em Modelos; com ele a janela inteira passa); ` +
      `(4) o modelo tiny (mais leve).`,
    data: {
      budget: {
        escopo,
        model,
        durationSec: Number(durationSec.toFixed(2)),
        estimateMs,
        ceilingMs: tetoMs,
        ratio: Number(ratio.toFixed(2)),
        ratioMeasured: measured,
      },
    },
  };
}

/** [t83/P0] O CUSTO REAL no relato — o tempo de parede e a razão da máquina
 *  (medida ou estimada) entram na frase: o dono viu "339 s" no campo e não
 *  podia saber se era o app ou a máquina. */
function whisperCostNote(model: string, durationSec: number, elapsedMs: number): string {
  const { ratio, measured } = wasmRatioFor(model);
  const seg = Math.max(0, Math.round(elapsedMs / 1000));
  const min = Math.floor(seg / 60);
  const relogio = min > 0 ? `${min}min${String(seg % 60).padStart(2, '0')}s` : `${seg}s`;
  const dur = Number.isFinite(durationSec) && durationSec > 0 ? ` para ${durationSec.toFixed(1)}s de áudio` : '';
  const razao = measured ? `razão MEDIDA ${ratio.toFixed(1)}× o tempo real` : `razão estimada ${ratio.toFixed(1)}× o tempo real`;
  return ` CUSTO REAL: ${relogio} de parede${dur} (${razao}).`;
}

async function generateWordSync(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const clips = ctx.getClips();
  const lang = String(params.language || 'pt');
  const maxWords = Math.max(1, Math.min(4, Number(params.words_per_batch || 2)));
  const target = params.target === 'clip_id' ? 'clip_id' : 'timeline';

  const { hasCachedWhisperModel } = await import('../editor/subtitles');
  const { useSettings } = await import('../editor/settings');
  const settings = useSettings.getState();
  const model = (settings as any).whisperModel === 'small' || (settings as any).whisperModel === 'tiny'
    ? (settings as any).whisperModel
    : 'base';

  // ---------- a JANELA (target=timeline) — medida antes de tudo ----------
  const winStart = Math.max(0, Number(params.start_sec ?? 0) || 0);
  const timelineEnd = clips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), 0);
  const winEnd = params.end_sec != null ? Number(params.end_sec) : timelineEnd;

  // [t83/P0] ORÇAMENTO PRIMEIRO (antes do modelo e de qualquer decode): o
  // TAMANHO é o que decide se a transcrição cabe no teto — e não adianta
  // fazer o dono baixar 80 MB de modelo para um pedido que seria recusado
  // do mesmo jeito. No wasm (sem servidor Whisper local) a transcrição
  // custa ~6-8× o tempo real: o campo mediu 339 s que acabaram em NADA.
  {
    const { transcribeTimeoutMsFor } = await import('../editor/subtitles');
    const serverConfigurado = readWhisperEndpoint(
      typeof localStorage !== 'undefined' ? (k: string) => localStorage.getItem(k) : () => null
    );
    if (!serverConfigurado) {
      let escopo = '';
      let durSec = 0;
      if (target === 'clip_id') {
        const c = clips.find((x) => x.id === String(params.clip_id || ''));
        if (c) {
          escopo = `clipe "${c.name}"`;
          durSec = Number(c.durationSec ?? 0);
        }
      } else {
        escopo = `mix da janela ${winStart.toFixed(1)}s–${winEnd.toFixed(1)}s`;
        durSec = Math.max(0, winEnd - winStart);
      }
      const recusa = whisperBudgetRefusal(escopo, model as string, durSec, transcribeTimeoutMsFor(durSec));
      if (recusa) {
        ctx.log(`orçamento de transcrição estourado (${escopo}, ${durSec.toFixed(1)}s) — nada rodou`);
        worklogManager.logDecision(
          'subtitle_generate_word_sync',
          `orçamento estourado (${escopo}, ${durSec.toFixed(1)}s) — nada rodou (t83)`
        );
        return recusa;
      }
    }
  }

  // [t61/bug3] PRE-FLIGHT — falhar RÁPIDO (recusa na hora, nada roda, nada
  // pendura) ANTES de resolver a fonte — mesmo contrato de sempre.
  if (!hasCachedWhisperModel(model as 'tiny' | 'base' | 'small')) {
    const mb = model === 'tiny' ? '40' : model === 'small' ? '250' : '80';
    ctx.log(`whisper sem modelo em cache (${model}) — recusa rápida com instrução`);
    worklogManager.logDecision('subtitle_generate_word_sync', `recusa rápida: modelo ${model} sem cache (t61/bug3)`);
    return {
      ok: false,
      summary:
        `O modelo de transcrição (${model}) ainda NÃO está em cache neste app — para não pendurar o comando, ` +
        `NADA rodou (nem download, nem transcrição). Baixe primeiro na aba Modelos → Baixar (~${mb} MB, só na 1ª vez, ` +
        `fica em cache) — o local_models_status mostra o estado — e reenvie o comando.`,
    };
  }

  // ---------- d2: resolve a FONTE (explícita) ----------
  if (target === 'clip_id') {
    const clipId = String(params.clip_id || '');
    const clip = clips.find((c) => c.id === clipId);
    if (!clip || !clip.mediaUrl || !getRegisteredFile(clip.mediaUrl)) {
      const candidatos = clips
        .filter((c) => c.mediaUrl && getRegisteredFile(c.mediaUrl))
        .map((c) => `${c.id} ("${c.name}", track ${c.trackIndex}, ${c.startSec.toFixed(1)}s)`)
        .join(' · ');
      return {
        ok: false,
        summary:
          `Nenhum clipe com áudio encontrado para clip_id "${clipId || '(vazio)'}".` +
          (candidatos
            ? ` Clipes com mídia na sessão: ${candidatos}.`
            : ' Nenhum clipe com mídia registrada na sessão — importe mídia primeiro (aba Mídia) ou use target=timeline quando houver mídia.'),
      };
    }
    const file = getRegisteredFile(clip.mediaUrl!)!;
    const cacheKey = `clip|${clip.mediaUrl}|${lang}|${model}`;
    const hit = transcriptCache.get(cacheKey);
    if (hit) {
      ctx.log(`cache de transcrição (clip "${clip.name}", ${hit.words.length} palavras) — mesma fonte, mesma chave`);
      return {
        ok: true,
        summary: `Transcrição word-level (cache da sessão) do clipe "${clip.name}": ${hit.words.length} palavras. FONTE: data.source (kind=clip — o áudio DESTE clipe).`,
        data: { ...hit, cacheHit: true },
      };
    }
    // [t83/P0] ORÇAMENTO ANTES DE TUDO — a base barata é a duração do clipe
    // na timeline: se ela já não cabe no teto, NÃO há decode nem transcrição
    // (5 min queimados para nada é recusado na hora, com o custo declarado
    // e o menu que destrava). Sem servidor Whisper local configurado, o
    // motor é o wasm (o dogfood: 19,25s de voz ≈ 2min no base/wasm).
    const { transcribeTimeoutMsFor } = await import('../editor/subtitles');
    const serverConfigurado = readWhisperEndpoint(
      typeof localStorage !== 'undefined' ? (k: string) => localStorage.getItem(k) : () => null
    );
    if (!serverConfigurado) {
      const baseSec = Number(clip.durationSec ?? 0);
      const recusa = whisperBudgetRefusal(
        `clipe "${clip.name}" (${file.name})`,
        model as string,
        baseSec,
        transcribeTimeoutMsFor(baseSec)
      );
      if (recusa) {
        worklogManager.logDecision(
          'subtitle_generate_word_sync',
          `orçamento estourado (clipe "${clip.name}", ${baseSec.toFixed(1)}s) — nada rodou`
        );
        return recusa;
      }
    }
    ctx.log(`transcrevendo "${file.name}" (clipe "${clip.name}") palavra por palavra (Whisper local)…`);
    const t0 = Date.now();
    try {
      // transcrição + régua RMS do MESMO arquivo em paralelo (a guarda d1
      // precisa da duração REAL e dos blocos de fala MEDIDOS)
      const { transcribeFileWordSync } = await import('../editor/subtitles');
      const analysisP = analyzeSilences(file, { thresholdDb: -35, minSilenceSec: 0.25, paddingSec: 0.05 });
      // [t83/P0] a duração REAL do arquivo (medida no decode, que é barato)
      // refaz a conta: o arquivo pode ser bem mais longo que o clipe.
      const analysisBudget = await analysisP;
      if (!serverConfigurado && analysisBudget.ok) {
        const recusa = whisperBudgetRefusal(
          `clipe "${clip.name}" (${file.name})`,
          model as string,
          analysisBudget.durationSec,
          transcribeTimeoutMsFor(analysisBudget.durationSec)
        );
        if (recusa) {
          worklogManager.logDecision(
            'subtitle_generate_word_sync',
            `orçamento estourado (clipe "${clip.name}", ${analysisBudget.durationSec.toFixed(1)}s) — nada rodou`
          );
          return recusa;
        }
      }
      // [r17/t66·d4] VIA DE QUALIDADE: servidor Whisper local (large-v3) quando
      // configurado — o wasm base segue fallback com nota honesta (a guarda d1
      // cobre OS DOIS motores: clamp + sem-fala por RMS medido são caller-side).
      const { words: rawWords, engine, engineNote } = await transcribeViaServerOrWasm(
        ctx,
        async () => new Uint8Array(await file.arrayBuffer()),
        lang,
        model as 'tiny' | 'base' | 'small',
        async () => {
          const w0 = Date.now();
          const segments = await transcribeFileWordSync(file, lang, model, maxWords, (p) => {
            if (p.stage === 'transcribe' && p.pct != null) {
              ctx.log(`whisper: ${Math.round(p.pct * 100)}%`);
              // [t65/d6] o mesmo progresso no CANAL DA PONTE: o host quantiza
              // 10-em-10 (a régua do dono) e serve no ponte_status (jobs[]) —
              // a ponte deixa de ser CEGA pelos 105-205s da transcrição.
              ctx.reportJobProgress?.(p.pct * 100, 'Transcrição (whisper local)');
            }
          });
          // [t83/P0] a razão MEDIDA desta máquina (vira o orçamento seguinte)
          noteWasmRatio(model as string, analysisBudget.ok ? analysisBudget.durationSec : 0, Date.now() - w0);
          return segments.flatMap((s) => (s.words || []).map((w) => ({ w: w.w, s: s.start + w.s, e: s.start + w.e })));
        }
      );
      const analysis = analysisBudget;
      const guard = guardWhisperWords(rawWords, {
        startSec: 0,
        endSec: analysis.ok ? analysis.durationSec : Number.POSITIVE_INFINITY,
        speechBlocks: analysis.ok ? (analysis.segments as unknown as Array<{ start: number; end: number; speech: boolean }>) : null,
        sourceLabel: `clipe "${clip.name}"`,
      });
      if (guard.verdict === 'reject' || guard.verdict === 'no-speech') {
        worklogManager.logDecision('subtitle_generate_word_sync', `guarda rejeitou (clip "${clip.name}"): ${guard.verdict}`);
        return { ok: false, summary: guard.note, data: { guard } };
      }
      const words = guard.words.map((w) => ({
        w: w.w,
        start: Number(w.s.toFixed(3)),
        end: Number(w.e.toFixed(3)),
      }));
      const outSegments = regroupWords(words, maxWords);
      const source = {
        kind: 'clip' as const,
        clipId: clip.id,
        clipName: clip.name,
        fileName: file.name,
        clipStartSec: Number(clip.startSec.toFixed(3)),
        durationSec: analysis.ok ? Number(analysis.durationSec.toFixed(3)) : undefined,
        engine,
        note: 'tempos NO ARQUIVO do clipe (0 = início do áudio dele); p/ posicioná-lo na timeline some clipStartSec (data.source)',
      };
      const entry: TranscriptEntry = { words, segments: outSegments, source, at: Date.now() };
      rememberTranscript(cacheKey, entry);
      worklogManager.logDecision(
        'subtitle_generate_word_sync',
        `Whisper real (fonte DECLARADA: clip "${clip.name}"): ${words.length} palavras / guarda ${guard.verdict}`
      );
      return {
        ok: true,
        summary:
          `Transcrição word-level concluída (${engine}) do clipe "${clip.name}": ${words.length} palavras em ${outSegments.length} caixinhas de 1 a ${maxWords} palavra(s).` +
          whisperCostNote(model as string, analysis.ok ? analysis.durationSec : 0, Date.now() - t0) +
          ` FONTE DECLARADA em data.source (kind=clip — o áudio DESTE clipe, tempos no arquivo dele).` +
          (engineNote ? ` NOTA DO MOTOR: ${engineNote}.` : '') +
          (guard.verdict === 'suspect' ? ` NOTA DA GUARDA: ${guard.note}` : ''),
        data: { words, segments: outSegments, source, guard },
      };
    } catch (e: any) {
      return whisperHonestFallClip(ctx, file, e);
    }
  }

  // ---------- target=timeline: o MIX da janela ----------
  const t0Mix = Date.now();
  if (!(winEnd > winStart)) {
    return {
      ok: false,
      summary: `Janela inválida para transcrever a timeline: start_sec=${winStart}s ≥ end_sec=${winEnd}s. A timeline tem ${timelineEnd.toFixed(1)}s — passe end_sec maior que start_sec (ou omita os dois para a timeline inteira).`,
    };
  }
  const audible = clips.filter((c) => c.mediaUrl && getRegisteredFile(c.mediaUrl));
  if (!audible.length) {
    // sem áudio em memória: delega para o sub-agente com contexto honesto
    return delegateTask(ctx, {
      role: 'audio_transcriber',
      task: 'Gerar alinhamento palavra por palavra do áudio do projeto. Retorne JSON {words:[{w,start,end}]}. Se não houver mídia/transcrição disponível, informe honestamente.',
      context: JSON.stringify({ clips: summarizeClips(ctx) }),
      expected_output_format: 'json',
    });
  }
  const cacheKey = `mix|${mixShapeHash(audible)}|${lang}|${model}|${winStart.toFixed(2)}-${winEnd.toFixed(2)}`;
  const hit = transcriptCache.get(cacheKey);
  if (hit) {
    ctx.log(`cache de transcrição (mix da janela ${winStart.toFixed(1)}s–${winEnd.toFixed(1)}s, ${hit.words.length} palavras)`);
    return {
      ok: true,
      summary: `Transcrição word-level (cache da sessão) do MIX da janela ${winStart.toFixed(1)}s–${winEnd.toFixed(1)}s: ${hit.words.length} palavras. FONTE: data.source (kind=timeline-mix, tempos ABSOLUTOS da timeline).`,
      data: { ...hit, cacheHit: true },
    };
  }
  ctx.log(`mixando ${audible.length} clipe(s) com áudio na janela ${winStart.toFixed(1)}s–${winEnd.toFixed(1)}s…`);
  const { pcm, clipCount, durationSec } = await mixHarnessPcm16k(clips, winStart, winEnd);
  if (!pcm.length || clipCount === 0) {
    return {
      ok: false,
      summary: `A janela ${winStart.toFixed(1)}s–${winEnd.toFixed(1)}s não tem mídia audível (nenhum clipe com áudio registrado intersecta a janela). Clipes com mídia: ${audible.map((c) => `"${c.name}" @${c.startSec.toFixed(1)}s`).join(' · ')}.`,
    };
  }
  try {
    const { transcribePcmWordSync } = await import('../editor/subtitles');
    const measured = measureSpeechBlocks(pcm, 16000, { thresholdDb: -35, minSilenceSec: 0.25, paddingSec: 0.05 });
    // [r17/t66·d4] VIA DE QUALIDADE: o MIX vai ao servidor como WAV 16k mono
    // (encodeWav16kMono) — o wasm base segue fallback com nota honesta.
    const { words: rawWords, engine, engineNote } = await transcribeViaServerOrWasm(
      ctx,
      async () => encodeWav16kMono(pcm),
      lang,
      model as 'tiny' | 'base' | 'small',
      async () => {
        const w0 = Date.now();
        const segments = await transcribePcmWordSync(pcm, lang, model, maxWords, (p) => {
          if (p.stage === 'transcribe' && p.pct != null) {
            ctx.log(`whisper: ${Math.round(p.pct * 100)}%`);
            // [t65/d6] o mesmo progresso no CANAL DA PONTE (régua do dono,
            // quantizado 10-em-10 no host, servido no ponte_status jobs[]).
            ctx.reportJobProgress?.(p.pct * 100, 'Transcrição (whisper local)');
          }
        });
        // [t83/P0] razão MEDIDA desta máquina (vira o orçamento seguinte)
        noteWasmRatio(model as string, pcm.length / 16_000, Date.now() - w0);
        return segments.flatMap((s) => (s.words || []).map((w) => ({ w: w.w, s: s.start + w.s, e: s.start + w.e })));
      }
    );
    const guard = guardWhisperWords(rawWords, {
      startSec: 0,
      endSec: measured.durationSec,
      speechBlocks: measured.blocks,
      sourceLabel: `mix da timeline ${winStart.toFixed(1)}s–${winEnd.toFixed(1)}s (${clipCount} clipe(s))`,
    });
    if (guard.verdict === 'reject' || guard.verdict === 'no-speech') {
      worklogManager.logDecision('subtitle_generate_word_sync', `guarda rejeitou (mix ${winStart}-${winEnd}s): ${guard.verdict}`);
      return { ok: false, summary: guard.note, data: { guard } };
    }
    // tempos relativos à janela → ABSOLUTOS da timeline (prontos pro karaokê)
    const words = guard.words.map((w) => ({
      w: w.w,
      start: Number((w.s + winStart).toFixed(3)),
      end: Number((w.e + winStart).toFixed(3)),
    }));
    const outSegments = regroupWords(words, maxWords);
    const source = {
      kind: 'timeline-mix' as const,
      startSec: Number(winStart.toFixed(3)),
      endSec: Number((winStart + measured.durationSec).toFixed(3)),
      clipCount,
      windowRequested: { startSec: Number(winStart.toFixed(3)), endSec: Number(winEnd.toFixed(3)) },
      engine,
      note: 'tempos ABSOLUTOS da timeline (o MIX do que se ouve na janela) — prontos para legendas',
    };
    const entry: TranscriptEntry = { words, segments: outSegments, source, at: Date.now() };
    rememberTranscript(cacheKey, entry);
    worklogManager.logDecision(
      'subtitle_generate_word_sync',
      `Whisper real (fonte DECLARADA: mix ${winStart.toFixed(1)}s–${winEnd.toFixed(1)}s, ${clipCount} clipes): ${words.length} palavras / guarda ${guard.verdict}`
    );
    return {
      ok: true,
      summary:
        `Transcrição word-level concluída (${engine}) do MIX da janela ${winStart.toFixed(1)}s–${winEnd.toFixed(1)}s (${clipCount} clipe(s) com áudio): ${words.length} palavras em ${outSegments.length} caixinhas de 1 a ${maxWords} palavra(s).` +
        whisperCostNote(model as string, durationSec, Date.now() - t0Mix) +
        ` FONTE DECLARADA em data.source (kind=timeline-mix, tempos ABSOLUTOS da timeline — subtitle_apply_preset aceita data.segments direto).` +
        (engineNote ? ` NOTA DO MOTOR: ${engineNote}.` : '') +
        (guard.verdict === 'suspect' ? ` NOTA DA GUARDA: ${guard.note}` : ''),
      data: { words, segments: outSegments, source, guard },
    };
  } catch (e: any) {
    return whisperHonestFallMix(ctx, pcm, e, winStart);
  }
}

/** [t66] honest-fall do modo clip — o molde t43 intacto (RMS + direção). */
async function whisperHonestFallClip(
  ctx: ToolExecutionContext,
  file: File,
  e: any
): Promise<ToolExecutionResult> {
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

/** [t66] honest-fall do modo timeline — a mesma régua RMS, medida no PCM do mix. */
async function whisperHonestFallMix(
  ctx: ToolExecutionContext,
  pcm: Float32Array,
  e: any,
  winStart: number
): Promise<ToolExecutionResult> {
  ctx.log(`whisper indisponível (${String(e?.message || e).slice(0, 120)}) — caindo para blocos de fala por RMS do mix`);
  const measured = measureSpeechBlocks(pcm, 16000, { thresholdDb: -35, minSilenceSec: 0.25, paddingSec: 0.05 });
  return {
    ok: false,
    summary: `Whisper local não abriu (${String(e?.message || e).slice(0, 140)}). Fallback honesto: ${measured.blocks.length} bloco(s) de fala real(is) em ${measured.durationSec.toFixed(1)}s de mix (limites por RMS, SEM tempos por palavra). Para destravar: gere legendas uma vez no Editor (painel Legendas → Gerar) ou verifique a rede — o modelo base (~80 MB) baixa na 1ª utilização e fica em cache.`,
    data: {
      speechBlocks: measured.blocks.map((b) => ({
        start: Number((b.start + winStart).toFixed(2)),
        end: Number((b.end + winStart).toFixed(2)),
      })),
    },
  };
}

/* ------------------------------------------------------------------ */
/* [r17/t66·d3] CONFERÊNCIA PÓS-EDIÇÃO — o conferir-não-confiar         */
/* aplicado à EDIÇÃO. Padrão adotado COM CRÉDITO do ref do dono         */
/* github.com/vitormenoli/claude-video-editor: eles re-transcrevem o    */
/* áudio EDITADO para conferir os cortes antes do render — "nunca       */
/* inventa fala, edição é cortar e decorar o que foi gravado" é a       */
/* filosofia deles e a nossa. O envelope de veredito (confirmed |       */
/* contradiction | skipped, com contradiction DISTINCTO de "não         */
/* checado") segue o _operation da ref davinci-resolve-mcp anotada      */
/* pelo líder como evolução do ToolExecutionResult.                     */
/* ------------------------------------------------------------------ */

/** Normalização de palavra para comparação (minúscula, sem acento/pontuação). */
function normTxt(t: string): string {
  return String(t)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Material EDITADO em PCM 16k mono: concatena as fatias MANTIDAS do arquivo
 * (molde do mixHarnessPcm16k — um OfflineAudioContext 16k, fatias agendadas
 * em sequência, resample automático do buffer nativo).
 */
async function buildKeptRangesPcm(
  file: File,
  ranges: Array<[number, number]>
): Promise<{ pcm: Float32Array; durationSec: number }> {
  const total = ranges.reduce((a, [s, e]) => a + Math.max(0, e - s), 0);
  if (total <= 0.05 || !ranges.length) return { pcm: new Float32Array(0), durationSec: 0 };
  const { decodeAudioOf } = await import('../editor/wav');
  const buf = await decodeAudioOf(file, Math.max(5, Math.ceil(ranges[ranges.length - 1][1])));
  const OAC: typeof OfflineAudioContext =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const off = new OAC(1, Math.max(1, Math.ceil(total * 16000)), 16000);
  let cursor = 0;
  for (const [s, e] of ranges) {
    const d = Math.max(0, e - s);
    if (d <= 0.01) continue;
    const src = off.createBufferSource();
    src.buffer = buf;
    src.start(cursor, s, d);
    src.connect(off.destination);
    cursor += d;
  }
  const rendered = await off.startRendering();
  return { pcm: new Float32Array(rendered.getChannelData(0)), durationSec: total };
}

/**
 * A CONFERÊNCIA: re-transcreve o material EDITADO (as fatias mantidas) e
 * compara com o esperado derivado da PRÉVIA da sessão (a transcrição do
 * clipe em cache — rode subtitle_generate_word_sync target=clip_id antes de
 * editar para ativar). Nunca lança — conferência que derruba a tool seria
 * pior que nenhuma conferência: o veredito é sempre um bloco honesto.
 */
async function verifyEditedClip(
  ctx: ToolExecutionContext,
  file: File,
  mediaUrl: string,
  keptRanges: Array<[number, number]>,
  label: string
): Promise<Record<string, unknown>> {
  const method =
    'conferência pós-edição: re-transcrição do material editado + comparação com a prévia (conferir-não-confiar aplicado à EDIÇÃO — padrão do ref github.com/vitormenoli/claude-video-editor, adotado com crédito)';
  const skipped = (reason: string): Record<string, unknown> => ({
    status: 'skipped',
    method,
    reason,
    note: `Conferência NÃO executada: ${reason}. A edição foi aplicada e está declarada no retorno — para conferir manualmente, rode subtitle_generate_word_sync no material editado e compare com a prévia.`,
  });
  try {
    // 1) a prévia: transcrição em cache DESTE clipe (qualquer lang/model)
    let previa: TranscriptEntry | null = null;
    for (const [k, v] of transcriptCache) {
      if (k.startsWith(`clip|${mediaUrl}|`)) {
        previa = v;
        break;
      }
    }
    if (!previa || !previa.words.length) {
      return skipped(
        'não há transcrição prévia deste clipe na sessão — rode subtitle_generate_word_sync com target=clip_id ANTES de editar para ativar a conferência'
      );
    }
    // 2) pre-flight do modelo (a régua t61/bug3 — re-transcrever sem cache penduraria)
    const { hasCachedWhisperModel } = await import('../editor/subtitles');
    const { useSettings } = await import('../editor/settings');
    const settings = useSettings.getState();
    const model =
      (settings as any).whisperModel === 'small' || (settings as any).whisperModel === 'tiny'
        ? (settings as any).whisperModel
        : 'base';
    if (!hasCachedWhisperModel(model as 'tiny' | 'base' | 'small')) {
      return skipped(`modelo ${model} sem cache — a re-transcrição penduraria no download (baixe na aba Modelos e re-edite, ou verify:false)`);
    }
    // 3) o material editado em PCM + re-transcrição com a guarda
    const { pcm, durationSec } = await buildKeptRangesPcm(file, keptRanges);
    if (!pcm.length) return skipped('material editado ficou vazio (nada mantido)');
    const { transcribePcmWordSync } = await import('../editor/subtitles');
    ctx.log(`conferência pós-edição (${label}): re-transcrevendo ${durationSec.toFixed(1)}s de material editado…`);
    const [segments, measured] = await Promise.all([
      transcribePcmWordSync(pcm, 'pt', model as 'tiny' | 'base' | 'small', 2, (p) => {
        if (p.stage === 'transcribe' && p.pct != null) ctx.log(`conferência whisper: ${Math.round(p.pct * 100)}%`);
      }),
      Promise.resolve(measureSpeechBlocks(pcm, 16000, { thresholdDb: -35, minSilenceSec: 0.25, paddingSec: 0.05 })),
    ]);
    const rawWords = segments.flatMap((s) =>
      (s.words || []).map((w) => ({ w: w.w, s: s.start + w.s, e: s.start + w.e }))
    );
    const guard = guardWhisperWords(rawWords, {
      startSec: 0,
      endSec: measured.durationSec,
      speechBlocks: measured.blocks,
      sourceLabel: `material editado (${label})`,
    });
    if (guard.verdict === 'reject' || guard.verdict === 'no-speech') {
      return skipped(`a re-transcrição do editado não sustentou a guarda (${guard.verdict}) — ${guard.note.slice(0, 140)}`);
    }
    const measuredWords = guard.words;
    // 4) o esperado: words da prévia cuja MAIORIA cai em trecho mantido
    const keepRatio = (s: number, e: number): number => {
      const dur = Math.max(0.001, e - s);
      let inside = 0;
      for (const [ks, ke] of keptRanges) {
        const lo = Math.max(s, ks);
        const hi = Math.min(e, ke);
        if (hi > lo) inside += hi - lo;
      }
      return inside / dur;
    };
    const expectedWords = previa.words.filter((w) => keepRatio(w.start, w.end) >= 0.5);
    // 5) fala NOVA: palavra medida que NÃO está na prévia — edição não inventa fala
    const previaSet = new Set(previa.words.map((w) => normTxt(w.w)).filter((x) => x !== ''));
    const newSpeech = measuredWords.filter((w) => normTxt(w.w) !== '' && !previaSet.has(normTxt(w.w)));
    const ratio = expectedWords.length > 0 ? measuredWords.length / expectedWords.length : measuredWords.length === 0 ? 1 : Number.POSITIVE_INFINITY;
    const okCount =
      expectedWords.length === 0 ? measuredWords.length === 0 : Number.isFinite(ratio) && Math.abs(ratio - 1) <= 0.35;
    const okNew = newSpeech.length <= Math.max(1, Math.ceil(measuredWords.length * 0.08));
    const status: 'confirmed' | 'contradiction' = okCount && okNew ? 'confirmed' : 'contradiction';
    const diffs: string[] = [];
    if (!okCount) {
      diffs.push(
        expectedWords.length === 0
          ? `esperado 0 palavras sobreviventes mas a re-transcrição achou ${measuredWords.length}`
          : `contagem divergente: esperado ~${expectedWords.length} palavras (prévia ∩ trechos mantidos), medido ${measuredWords.length} (razão ${ratio.toFixed(2)})`
      );
    }
    if (!okNew) {
      diffs.push(`fala NOVA no editado (${newSpeech.length} palavras fora da prévia: ${newSpeech.slice(0, 6).map((w) => w.w).join(' ')}…) — edição é cortar e decorar, nunca inventar`);
    }
    const note =
      status === 'confirmed'
        ? `o editado sustenta a prévia: ~${expectedWords.length} palavras esperadas, ${measuredWords.length} medidas, zero fala nova — os cortes cortaram o que deviam.`
        : diffs.join(' · ');
    worklogManager.logDecision(label, `conferência pós-edição: ${status} (esperado ~${expectedWords.length}, medido ${measuredWords.length}, nova ${newSpeech.length})`);
    return {
      status,
      method,
      expectedWords: expectedWords.length,
      measuredWords: measuredWords.length,
      newSpeechWords: newSpeech.map((w) => w.w).slice(0, 8),
      keptRanges: keptRanges.map(([s, e]) => ({ start: Number(s.toFixed(3)), end: Number(e.toFixed(3)) })),
      editedDurationSec: Number(durationSec.toFixed(2)),
      guard: { verdict: guard.verdict, clamped: guard.clampedCount, droppedMute: guard.droppedMute },
      note,
    };
  } catch (e: any) {
    return skipped(`re-transcrição do editado falhou (${String(e?.message || e).slice(0, 120)})`);
  }
}

/**
 * [r17/t66·d3] Remoção de fillers REAL — antes um stub honesto que recusava
 * com direção. COM a transcrição word-level em mãos (prévia da sessão do
 * clipe — rode subtitle_generate_word_sync target=clip_id antes), corta os
 * trechos dos fillers e reconstrói o clipe no MESMO motor/formato do
 * removeSilences (clipes "keep X–Ys do original"), com o gate broad-mutation
 * da irmã (>20% pede confirmação) e a CONFERÊNCIA PÓS-EDIÇÃO no retorno.
 * Default conservador: só hesitações inequívocas — palavras de conteúdo
 * ("tipo", "então", "sabe") só entram se o caller listar (e a conferência
 * acusa se o corte comer fala de verdade).
 */
async function removeFillers(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const clips = ctx.getClips();
  const target =
    (params.clip_id && clips.find((c) => c.id === params.clip_id)) ||
    clips.find((c) => c.trackIndex === 0 && c.mediaUrl) ||
    clips.find((c) => c.trackIndex === 0);
  if (!target || !target.mediaUrl) {
    return {
      ok: false,
      summary: 'Nenhum clipe com mídia na timeline para remover fillers. Importe mídia primeiro (aba Mídia ou launcher).',
    };
  }
  const file = getRegisteredFile(target.mediaUrl);
  if (!file) {
    return {
      ok: false,
      summary: 'O arquivo original desta mídia não está mais em memória (sessão recarregada). Reimporte pela aba Mídia.',
    };
  }
  // a transcrição em mãos: a prévia da sessão DESTE clipe (qualquer lang/model)
  let previa: TranscriptEntry | null = null;
  for (const [k, v] of transcriptCache) {
    if (k.startsWith(`clip|${target.mediaUrl}|`)) {
      previa = v;
      break;
    }
  }
  if (!previa || !previa.words.length) {
    return {
      ok: false,
      summary:
        'Remoção de fillers precisa da transcrição palavra por palavra DESTE clipe na sessão. ' +
        'Rode subtitle_generate_word_sync com target=clip_id e clip_id deste clipe primeiro — ' +
        'com a prévia em cache, esta tool corta os trechos de filler e CONFERE o resultado (data.verification).',
    };
  }
  const fillerWords: string[] =
    Array.isArray(params.filler_words) && params.filler_words.length
      ? params.filler_words.map((f: any) => String(f))
      : ['éh', 'eh', 'ah', 'ahn', 'ehn', 'hum', 'hmm', 'mm', 'uh', 'um'];
  const margin = Math.max(0.01, Math.min(0.3, Number(params.margin_ms ?? 50) / 1000));
  const fillerSet = new Set(fillerWords.map(normTxt).filter((x) => x !== ''));
  // [t90/P0] o material do clipe = TRECHO DA FONTE (inPoint..outPoint), não
  // o arquivo inteiro: um clipe splitado só pode cortar dentro do seu trecho.
  const sourceIn = clipInPointOf(target);
  const sourceOut = Math.max(sourceIn + 0.01, clipOutPointOf(target));
  const clipSpeed = clipSpeedOf(target);
  const materialDur = Math.max(0.01, sourceOut - sourceIn);
  const cuts: Array<[number, number]> = previa.words
    .filter((w) => w.start >= sourceIn - 0.01 && w.start < sourceOut && fillerSet.has(normTxt(w.w)))
    .map((w) => [Math.max(sourceIn, w.start - margin), Math.min(sourceOut, w.end + margin)] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const c of cuts) {
    const last = merged[merged.length - 1];
    if (last && c[0] <= last[1]) last[1] = Math.max(last[1], c[1]);
    else merged.push([c[0], c[1]]);
  }
  const removedCount = previa.words.filter(
    (w) => w.start >= sourceIn - 0.01 && w.start < sourceOut && fillerSet.has(normTxt(w.w))
  ).length;
  if (!merged.length) {
    return {
      ok: true,
      summary: `Nenhum filler da lista encontrado na transcrição do clipe "${target.name}" (${previa.words.length} palavras na prévia) — nada foi alterado. Passe filler_words com os termos a cortar se a lista default não cobre.`,
      data: { removedFillers: 0, verification: { status: 'skipped', reason: 'nada foi editado' } },
    };
  }
  // keptRanges: o complemento dos cortes DENTRO do trecho do clipe
  const keptRanges: Array<[number, number]> = [];
  let kcursor = sourceIn;
  for (const [s, e] of merged) {
    if (s > kcursor + 0.01) keptRanges.push([kcursor, s]);
    kcursor = Math.max(kcursor, e);
  }
  if (sourceOut > kcursor + 0.01) keptRanges.push([kcursor, sourceOut]);
  const cutSec = merged.reduce((a, [s, e]) => a + (e - s), 0);
  const cutPct = (cutSec / materialDur) * 100;
  // gate broad-mutation — a MESMA régua da irmã remove_silences
  // [t82/P0] `confirmed: true` NÃO se auto-aprova: o gate sempre roda e só
  // cede ao plano aprovado ou ao SIM do usuário registrado na sessão.
  if (cutPct > 20) {
    const gk = gateKeyOf('timeline_remove_fillers', params);
    const planGate = planMode.consumesPlanGate(
      'timeline_remove_fillers',
      { margin_ms: Number(params.margin_ms ?? 50), fillers: fillerWords.length },
      cutPct
    );
    if (planGate.ok) {
      ctx.log(`gate satisfeito pelo plano aprovado (passo ${planGate.stepN}) — corte real ${cutPct.toFixed(0)}%`);
    } else if (isGateApproved(gk, 'timeline_remove_fillers')) {
      // [t82/P0] o SIM do usuário tem precedência sobre a divergência.
      ctx.log('confirmação prévia do usuário aplicada (gate)');
    } else if (planGate.reason === 'divergence') {
      return {
        ok: false,
        summary: `RE-ARMADO — divergência material do que foi aprovado no plano: a estimativa aprovada era ~${planGate.approvedPct ?? '?'}%, o corte real de fillers é ${cutPct.toFixed(0)}% (${cutSec.toFixed(1)}s de ${materialDur.toFixed(1)}s). O gate volta a exigir confirmação explícita: pergunte ao usuário com session_ask_clarification (gate_key: "${gk}") e, no SIM, reexecute com confirmed: true — ou re-proponha o plano com a estimativa corrigida.`,
      };
    } else {
      rememberGate('timeline_remove_fillers');
      const impacto = `A remoção de fillers descartaria ${cutPct.toFixed(0)}% do material (${cutSec.toFixed(1)}s de ${materialDur.toFixed(1)}s — ${removedCount} ocorrência(s) de ${fillerWords.join(', ')}). `;
      if (params.confirmed === true) {
        return { ok: false, summary: impacto + gateSelfApprovalRefusal(gk, 'confirmed') };
      }
      return {
        ok: false,
        summary: impacto + `Pergunte ao usuário com session_ask_clarification (inclua gate_key: "${gk}") e, quando ele responder SIM, reexecute esta MESMA ferramenta com os MESMOS parâmetros + confirmed: true.`,
      };
    }
  }
  // reconstrói o clipe — o MESMO motor/formato do removeSilences
  const others = clips.filter((c) => c.id !== target.id);
  let pos = target.startSec;
  const newClips: TimelineClipLite[] = keptRanges.map(([s, e], i) => {
    const sourceDur = e - s;
    const dur = sourceDur / clipSpeed;
    const nc: TimelineClipLite = {
      ...target,
      id: `${target.id}_f${i}_${Date.now().toString(36).slice(-4)}`,
      name: `${target.name} · fala ${i + 1}`,
      startSec: pos,
      durationSec: dur,
      // [t90/P0] cada pedaço mantém o trecho da fonte que sobrou
      inPoint: s,
      outPoint: e,
      notes: `keep ${s.toFixed(2)}s–${e.toFixed(2)}s do original`,
    };
    pos += dur;
    return nc;
  });
  ctx.setClips([...others, ...newClips]);
  worklogManager.logDecision(
    'timeline_remove_fillers',
    `${removedCount} filler(es) cortados em ${merged.length} trecho(s); ${cutSec.toFixed(1)}s (${cutPct.toFixed(0)}%) do material`
  );
  // CONFERÊNCIA PÓS-EDIÇÃO (d3)
  let verification: Record<string, unknown> | undefined;
  if (params.verify !== false) {
    verification = await verifyEditedClip(ctx, file, target.mediaUrl!, keptRanges, 'timeline_remove_fillers');
  }
  const mapaFalaFillers = buildFalaMapa(
    keptRanges.map(([s, e]) => ({ start: s, end: e })),
    newClips.map((c) => ({ id: c.id, startSec: c.startSec, durationSec: c.durationSec }))
  );
  const mapaCortadoFillers = buildCortadoMapa(merged.map(([s, e]) => ({ start: s, end: e })));
  return {
    ok: true,
    summary:
      `Fillers removidos: ${removedCount} ocorrência(s) de ${fillerWords.join(', ')} em ${merged.length} trecho(s) — ${cutSec.toFixed(1)}s cortados (${cutPct.toFixed(0)}% de ${materialDur.toFixed(1)}s de material), ${keptRanges.length} trechos mantidos.` +
      // [t84/P0] o mesmo mapa da irmã remove_silences (fala ⇄ clipe novo ⇄ timeline)
      mapaResumo(mapaFalaFillers) +
      (verification
        ? ` CONFERÊNCIA PÓS-EDIÇÃO: ${(verification as any).status}${(verification as any).note ? ' — ' + String((verification as any).note).slice(0, 200) : ''}.`
        : ''),
    data: {
      removedFillers: removedCount,
      cutRanges: merged.map(([s, e]) => ({ start: Number(s.toFixed(3)), end: Number(e.toFixed(3)) })),
      keptRanges: keptRanges.map(([s, e]) => ({ start: Number(s.toFixed(3)), end: Number(e.toFixed(3)) })),
      // [t84/P0] o mapa que faltava (a irmã remove_silences já devolve)
      speech_segments: mapaFalaFillers,
      removed_ranges: mapaCortadoFillers,
      clips_created: newClips.map((c) => c.id),
      ...(verification ? { verification } : {}),
    },
  };
}

/* ------------------------------------------------------------------ */
/* [t48] ÁUDIO REAL — os 5 honest-fails de áudio + o highlight morrem  */
/* aqui. O substrato é o que JÁ existia (régua t29): renderAudioMix     */
/* mistura todo clipe audível no export; SFX/música nascem como CLIPES  */
/* de áudio de verdade (blob WAV → probe → biblioteca → ponte t32 →     */
/* motor), ducking agenda o polígono da lib no mesmo gain, stems        */
/* rebindam o clipe com o áudio processado, normalize mede LUFS do PCM  */
/* e escreve no volume REAL do clipe.                                  */
/* ------------------------------------------------------------------ */

/** Decodifica o PCM estéreo de um File no renderer (import dinâmico —
 * molde matchBeats/lição L2: decodeAudioData só existe lá). */
/**
 * [t88/P2] O PCM é digital-silent INTEIRO? (a fonte não tem faixa de áudio)
 *
 * O `decodeAudioOf` (editor/wav) cai num buffer de SILÊNCIO quando o
 * arquivo não tem trilha de áudio (o passo 3 do decode). A assinatura é
 * simples e honesta: TODA amostra é zero (ou abaixo do piso de −100 dBFS).
 * Um clipe com áudio mas mudado (volume 0 aplicado no MOTOR) também chega
 * silencioso ao PCM — mas o caso que o a6 trata (fonte sem áudio) é o
 * arquivo DECODIFICADO sem trilha: o fallback é literalmente zero.
 *
 * A régua: TODAS as amostras abaixo de 1e-4 (−80 dBFS). Um clipe com
 * respiração de sala (ruído de fundo) tem amostras acima disso — não é
 * fonte sem áudio, é áudio baixo.
 */
export function isFullySilentPcm(pcm: Float32Array | number[]): boolean {
  if (!pcm || pcm.length === 0) return false;
  const LIMIAR = 1e-4; // −80 dBFS — abaixo disso é silêncio digital
  for (let i = 0; i < pcm.length; i++) {
    if (Math.abs(pcm[i]) > LIMIAR) return false;
  }
  return true;
}

async function decodeClipPcm(
  file: File,
  durHint: number,
): Promise<{ pcmL: Float32Array; pcmR: Float32Array | null; sampleRate: number }> {
  // [t61/inst] frente 3: cada tool decodifica o MESMO arquivo de novo (não
  // existe cache de AudioBuffer por sessão) — medida de campo de quantas
  // vezes o mesmo PCM é pago no mesmo turno (ducking → normalize → stems).
  const m = perfBegin('tool.decode-pcm', `${file.name} ${Math.ceil(durHint || 30)}s`);
  const { decodeAudioOf } = await import('../editor/wav');
  const buf = await decodeAudioOf(file, Math.max(5, Math.ceil(durHint || 30)));
  m.end();
  return {
    pcmL: buf.getChannelData(0),
    pcmR: buf.numberOfChannels > 1 ? buf.getChannelData(1) : null,
    sampleRate: buf.sampleRate,
  };
}

/** WAV sintetizado → File → probe → item de biblioteca (molde t36). */
async function registerWavInLibrary(
  ctx: ToolExecutionContext,
  pcm: Float32Array[],
  sampleRate: number,
  name: string,
  extra: Partial<LauncherMediaItem> = {},
): Promise<LauncherMediaItem | null> {
  if (!ctx.addMedia) return null;
  const bytes = encodeWavPcm(pcm, sampleRate);
  const file = new File([bytes as unknown as BlobPart], name, { type: 'audio/wav' });
  const probed = await probeMediaFile(file);
  const item: LauncherMediaItem = { ...probed, ...extra };
  ctx.addMedia([item]);
  return item;
}

function clipSpan(clips: TimelineClipLite[]): { start: number; end: number } | null {
  if (!clips.length) return null;
  let start = Infinity;
  let end = -Infinity;
  for (const c of clips) {
    start = Math.min(start, c.startSec ?? 0);
    end = Math.max(end, (c.startSec ?? 0) + (c.durationSec ?? 0));
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return { start, end };
}

/** audio_insert_sfx — SFX SINTETIZADO no app (sem arquivo externo): entra
 * como clipe de áudio REAL na A2 (·Efeitos, trackIndex 4) e o mix do
 * export carrega (régua t29). Determinístico por construção (LCG). */
async function insertSfxTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const type = String(params.sfx_type ?? '').trim();
  if (!(SFX_TYPES as readonly string[]).includes(type)) {
    return { ok: false, summary: `sfx_type "${type}" não existe — os tipos reais são: ${SFX_TYPES.join(', ')}.` };
  }
  const ts = Number(params.timestamp);
  if (!Number.isFinite(ts) || ts < 0) {
    return { ok: false, summary: 'insert_sfx precisa de timestamp (segundos, ≥ 0) — em que momento exato o efeito entra?' };
  }
  const volumeDb = Number.isFinite(Number(params.volume_db)) ? Number(params.volume_db) : -6;
  const sfx = synthesizeSfx(type, { volumeDb });
  const name = `sfx_${type}_gc48.wav`;
  const item = await registerWavInLibrary(ctx, [sfx.pcmL, sfx.pcmR], sfx.sampleRate, name);
  if (!item?.objectUrl) {
    return { ok: false, summary: 'Biblioteca de mídia não disponível nesta sessão — o SFX sintetizado precisa da aba Mídia do harness.' };
  }
  const clip: TimelineClipLite = {
    id: stickerId('sfx'),
    name,
    trackIndex: 4, // A2 · Efeitos (convenção da ponte: 3 = A1 Trilha, 4 = A2 Efeitos)
    startSec: Math.round(ts * 1000) / 1000,
    durationSec: sfx.durationSec,
    mediaUrl: item.objectUrl,
    mediaKind: 'audio',
    notes: `[t48] SFX ${type} sintetizado no app (LCG determinístico) a ${volumeDb} dB`,
  };
  ctx.setClips([...ctx.getClips(), clip]);
  worklogManager.logDecision('audio_insert_sfx', `sfx ${type} @${ts}s (${sfx.durationSec.toFixed(2)}s, ${volumeDb}dB)`);
  return {
    ok: true,
    summary:
      `SFX ${type} sintetizado no app (${sfx.durationSec.toFixed(2)}s a ${volumeDb} dB) e inserido como clipe de ÁUDIO REAL ` +
      `na A2 · Efeitos em ${ts.toFixed(2)}s — a prévia toca e o export mistura de verdade (renderAudioMix, régua t29). ` +
      'Síntese 100% local (osciladores/ruído LCG), sem arquivo externo — o mesmo tipo sempre produz o mesmo som.',
    data: { clip: 'last', sfx_type: type, duration_sec: sfx.durationSec, sample_rate: sfx.sampleRate, volume_db: volumeDb },
  };
}

/** audio_add_background_music — trilha PROCEDURAL no mood pedido, do
 * tamanho do span da timeline, com loudness MEDIDO e normalizado ao
 * alvo (volume_lufs, BS.1770-4) — clipe de áudio REAL na A1 · Trilha. */
async function addBackgroundMusicTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const mood = String(params.genre_or_mood ?? '').trim();
  if (!(MUSIC_MOODS as readonly string[]).includes(mood)) {
    return { ok: false, summary: `genre_or_mood "${mood}" não existe — os moods reais são: ${MUSIC_MOODS.join(', ')}.` };
  }
  const clips = ctx.getClips();
  const span = clipSpan(clips);
  if (!span) {
    return { ok: false, summary: 'Timeline sem mídia — a trilha precisa de um span pra preencher (importe/insira mídia primeiro).' };
  }
  const targetLufs = Number.isFinite(Number(params.volume_lufs)) ? Number(params.volume_lufs) : -24;
  const loopToFit = params.loop_to_fit !== false;
  const spanSec = span.end - span.start;
  let fit;
  try {
    fit = fitMusicToSpan(mood, spanSec, { loopToFit, targetLufs });
  } catch (e: any) {
    return { ok: false, summary: `Síntese da trilha falhou (${String(e?.message || e).slice(0, 120)}).` };
  }
  const name = `music_${mood}_gc48.wav`;
  const item = await registerWavInLibrary(ctx, [fit.pcmL, fit.pcmR], fit.sampleRate, name);
  if (!item?.objectUrl) {
    return { ok: false, summary: 'Biblioteca de mídia não disponível nesta sessão — a trilha sintetizada precisa da aba Mídia do harness.' };
  }
  const clip: TimelineClipLite = {
    id: stickerId('mus'),
    name,
    trackIndex: 3, // A1 · Trilha
    startSec: Math.round(span.start * 1000) / 1000,
    durationSec: fit.durationSec,
    mediaUrl: item.objectUrl,
    mediaKind: 'audio',
    notes: `[t48] trilha ${mood} · ${fit.bpm} BPM · ${fit.tiles} loop(s) · ${fit.measuredLufs ?? '?'} LUFS medidos → ${targetLufs}`,
  };
  ctx.setClips([...clips, clip]);
  worklogManager.logDecision(
    'audio_add_background_music',
    `trilha ${mood} ${spanSec.toFixed(1)}s (${fit.bpm}BPM, ${fit.tiles}x, alvo ${targetLufs} LUFS)`,
  );
  return {
    ok: true,
    summary:
      `Trilha "${mood}" PROCEDURAL (${fit.bpm} BPM, ${fit.bars} compassos/loop) gerada localmente, ` +
      `cobrindo o span inteiro (${spanSec.toFixed(1)}s, ${fit.tiles} loop(s)${loopToFit ? '' : ', loop único'}), ` +
      `loudness medido por BS.1770-4 e normalizado: ${fit.measuredLufs} → ${targetLufs} LUFS (ganho ${fit.appliedGainDb} dB) — ` +
      `clipe de ÁUDIO REAL na A1 · Trilha a partir de ${span.start.toFixed(2)}s. Prévia toca, export mistura (renderAudioMix). ` +
      'Para ducking música-vs-fala, rode audio_apply_auto_ducking na sequência.',
    data: { clip: 'last', mood, bpm: fit.bpm, tiles: fit.tiles, span_sec: spanSec, measured_lufs: fit.measuredLufs, applied_gain_db: fit.appliedGainDb },
  };
}

/** audio_apply_auto_ducking — curva música-vs-fala: fala de word-sync das
 * legendas (preferência) ou VAD RMS no PCM; a curva (UM polígono de
 * ganho, lib pura) vive no clipe de música e o renderAudioMix agenda —
 * a prévia também (playback avalia o mesmo polígono por tick). */
async function applyAutoDuckingTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const clips = ctx.getClips();
  // [t67/d5] O DUCKING ACERTA A VOZ — a ORDEM cura a causa raiz medida no
  // campo (3 repros #176/#208/#211): o filtro de música definia music =
  // audio && trackIndex 3 e engolia a VOZ mp3 do dono; o !music.includes(c)
  // de baixo a excluía dos voiceClips ANTES do isVoiceCarrierClip (t61)
  // avaliar — "nenhum trecho de fala detectado" com a voz a −11.3 LUFS.
  // Agora: um clipe PORTADOR DE VOZ NUNCA é música pro ducking (o veto
  // roda DENTRO do filtro), com nota honesta dizendo quem foi defendido.
  const defendedVoice: string[] = [];
  const music = clips.filter((c) => {
    if (!(c.mediaUrl && c.mediaKind === 'audio' && (c.trackIndex === 3 || String(c.name || '').startsWith('music_')))) return false;
    if (isVoiceCarrierClip(c)) {
      defendedVoice.push(`"${String(c.name || '').slice(0, 32)}" (portador de voz — t61, excluído do filtro de música)`);
      return false;
    }
    return true;
  });
  if (defendedVoice.length) {
    ctx.log(`[t67] ducking defendeu a voz: ${defendedVoice.join(' · ')}`);
  }
  if (!music.length) {
    return {
      ok: false,
      summary:
        'Nenhuma faixa de música pra abaixar — a convenção da casa é A1 · Trilha (trackIndex 3, ou clipe com nome music_*). ' +
        'Rode audio_add_background_music primeiro (ou aponte a trilha com o nome music_...).',
    };
  }
  const gainDb = Math.max(-30, Math.min(-3, Number.isFinite(Number(params.ducking_gain_db)) ? Number(params.ducking_gain_db) : -14));
  const attackMs = Math.max(10, Math.min(2000, Number.isFinite(Number(params.attack_ms)) ? Number(params.attack_ms) : 120));
  const releaseMs = Math.max(50, Math.min(3000, Number.isFinite(Number(params.release_ms)) ? Number(params.release_ms) : 350));

  // 1) fala pelo word-sync das legendas (a transcrição É a fala)
  let intervals: SpeechSegment[] = [];
  let source: 'captions' | 'vad' = 'captions';
  for (const c of clips) {
    if (c.trackIndex !== 2 || !c.text?.content || (c as any).sticker) continue;
    const words = c.text.words ?? [];
    for (const w of words) {
      if (!Number.isFinite(w.s) || !Number.isFinite(w.e)) continue;
      intervals.push({ s: (c.startSec ?? 0) + w.s, e: (c.startSec ?? 0) + w.e });
    }
  }
  // 2) sem legendas word-sync: VAD no PCM dos clipes com voz
  const vadNotes: string[] = [];
  if (!intervals.length) {
    source = 'vad';
    // [t61/bug4] régua unificada + o salva-vidas histórico do ducking
    // (trackIndex <= 1) PRESERVADO — comportamento de campo não regride.
    const voiceClips = clips.filter(
      (c) =>
        c.mediaUrl &&
        !music.includes(c) &&
        (isVoiceCarrierClip(c) || c.trackIndex <= 1),
    );
    for (const c of voiceClips) {
      const file = getRegisteredFile(c.mediaUrl);
      if (!file) {
        vadNotes.push(`"${String(c.name).slice(0, 24)}" sem arquivo em memória (pulada)`);
        continue;
      }
      try {
        const { pcmL, sampleRate } = await decodeClipPcm(file, c.durationSec ?? 30);
        const vad = findSpeechSegments(pcmL, sampleRate);
        for (const seg of vad.segments) {
          intervals.push({
            s: (c.startSec ?? 0) + seg.s,
            e: (c.startSec ?? 0) + Math.min(seg.e, c.durationSec ?? seg.e),
          });
        }
      } catch (e: any) {
        vadNotes.push(`"${String(c.name).slice(0, 24)}" indecodificável (${String(e?.message || e).slice(0, 60)})`);
      }
    }
  }
  intervals = mergeIntervals(intervals);
  if (!intervals.length) {
    return {
      ok: false,
      summary:
        'Nenhum trecho de fala detectado pra ducking — com legendas word-sync uso os tempos das palavras; sem elas, ' +
        `VAD RMS (−34 dBFS) no PCM dos clipes de mídia. ${vadNotes.join('; ') || 'Nada acima do limiar em nenhum clipe.'}`,
    };
  }

  const byId = new Map(clips.map((c) => [c.id, c]));
  let duckedTotal = 0;
  for (const m of music) {
    const cur = byId.get(m.id);
    if (!cur) continue;
    byId.set(m.id, {
      ...cur,
      ducking: { intervals, gainDb, attackMs, releaseMs, source },
    });
    duckedTotal++;
  }
  ctx.setClips([...byId.values()]);
  const duckedSec = intervals.reduce((a, b) => a + (b.e - b.s), 0);
  worklogManager.logDecision(
    'audio_apply_auto_ducking',
    `${duckedTotal} clipe(s) de música · ${intervals.length} trecho(s) de fala (${source}) · ${gainDb} dB`,
  );
  return {
    ok: true,
    summary:
      `Ducking aplicado em ${duckedTotal} clipe(s) de música: ${intervals.length} trecho(s) de fala ` +
      `(${source === 'captions' ? 'word-sync das legendas' : 'VAD RMS −34 dBFS no PCM'}), ${duckedSec.toFixed(1)}s de fala ` +
      `protegidos, curva de ${gainDb} dB com ataque ${attackMs} ms / release ${releaseMs} ms. ` +
      (defendedVoice.length ? `Voz defendida do filtro de música: ${defendedVoice.join(' · ')}. ` : '') +
      'A curva é UM polígono de ganho (lib pura) que o renderAudioMix agenda no export e o playback avalia na prévia — ' +
      `${vadNotes.length ? `Notas: ${vadNotes.join('; ')}. ` : ''}a música se curva sob a fala, nunca some.`,
    data: {
      music_clips: duckedTotal,
      speech_intervals: intervals.length,
      source,
      gain_db: gainDb,
      ducked_sec: duckedSec,
      voice_defended: defendedVoice,
    },
  };
}

/** audio_separate_stems — DSP REAL no PCM decodificado (mid/side + banda
 * vocal; karaoke, NÃO modelo de IA); o stem vira NOVO WAV na biblioteca e
 * o clipe de ÁUDIO é rebindado (o arquivo original permanece intacto).
 * [r16/A.2] Com o endpoint Demucs LOCAL configurado (aba Modelos), os stems
 * são do MODELO (htdemucs, 4 stems) — caminho DENTRO da tool existente; sem
 * endpoint ou com servidor fora do ar → o DSP com a nota honesta (honest-degraded). */
async function separateStemsTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const mode = String(params.mode ?? 'isolate_voice');
  if (!['isolate_voice', 'remove_background_noise', 'extract_instrumental'].includes(mode)) {
    return { ok: false, summary: `mode "${mode}" inválido — isolate_voice, remove_background_noise ou extract_instrumental.` };
  }
  const track = Number.isFinite(Number(params.target_track)) ? Number(params.target_track) : 0;
  const onTrack = ctx.getClips().filter((c) => c.trackIndex === track && c.mediaUrl);
  const targets = onTrack.filter((c) => c.mediaKind === 'audio');
  if (!targets.length) {
    if (onTrack.length) {
      return {
        ok: false,
        summary:
          `A trilha ${track} carrega clipes de VÍDEO/IMAGEM — stems rebindam só clipe de ÁUDIO puro (trocar o arquivo de um ` +
          'clipe de vídeo por um WAV apagaria a imagem). Destaque o áudio do vídeo primeiro (o detector de silêncio da UI ' +
          'faz o detach) e repita na faixa de áudio dele, ou aponte target_track pra uma faixa de áudio (A1=3 / A2=4).',
      };
    }
    return { ok: false, summary: `Nenhum clipe de áudio na trilha ${track} — o alvo do stems é um clipe de áudio (target_track).` };
  }
  const processed: TimelineClipLite[] = [];
  const notes: string[] = [];
  const byId = new Map(ctx.getClips().map((c) => [c.id, c]));
  let methodNote = '';
  let methodUsed = '';
  // [r16/A.2] endpoint Demucs local (molde readOllamaEndpoint): '' → DSP honesto
  const demucsEp =
    typeof localStorage !== 'undefined'
      ? readDemucsEndpoint((k) => localStorage.getItem(k))
      : '';
  const demucsWants = mode === 'extract_instrumental' ? 'instrumental' : 'vocals';
  for (const c of targets) {
    const file = getRegisteredFile(c.mediaUrl);
    if (!file) {
      notes.push(`"${String(c.name).slice(0, 24)}" sem arquivo em memória (pulado)`);
      continue;
    }
    try {
      let stem: { L: Float32Array; R: Float32Array; note: string; sampleRate: number } | null = null;
      if (demucsEp) {
        // stems do MODELO: o wrapper da casa (scripts/demucs-local-server.py)
        // recebe {in: base64, return} e devolve wav_base64 — o contrato é NOSSO
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          let b64 = '';
          for (let i = 0; i < bytes.length; i += 0x8000) {
            b64 += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          }
          const res = await fetch(demucsEp.replace(/\/+$/, '') + DEMUCS_CONTRACT_PATH, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ in: b64, return: demucsWants }),
          });
          const json: any = await res.json();
          if (!res.ok || !json?.ok || typeof json.wav_base64 !== 'string') {
            throw new Error(json?.error || `HTTP ${res.status}`);
          }
          const wavBuf = Uint8Array.from(atob(json.wav_base64), (ch) => ch.charCodeAt(0));
          const AC: typeof AudioContext =
            (window as any).AudioContext || (window as any).webkitAudioContext;
          const actx = new AC();
          const buf = await actx.decodeAudioData(wavBuf.buffer);
          try { await actx.close(); } catch { /* noop */ }
          stem = {
            L: new Float32Array(buf.getChannelData(0)),
            R: new Float32Array(buf.numberOfChannels > 1 ? buf.getChannelData(1) : buf.getChannelData(0)),
            sampleRate: buf.sampleRate,
            note: `Demucs local (htdemucs, 4 stems de verdade — voz/bateria/baixo/outros; modelo Meta MIT no servidor ${demucsEp})`,
          };
          methodUsed = 'demucs';
        } catch (e: any) {
          notes.push(
            `servidor Demucs em "${demucsEp}" não respondeu (${String(e?.message || e).slice(0, 80)}) — stem pelo DSP`
          );
          stem = null;
        }
      }
      if (!stem) {
        const { pcmL, pcmR, sampleRate } = await decodeClipPcm(file, c.durationSec ?? 30);
        const dsp = separateStem(pcmL, pcmR, mode as StemMode, sampleRate);
        stem = { L: dsp.L, R: dsp.R, note: dsp.note, sampleRate };
        if (!methodUsed) methodUsed = 'dsp';
      }
      methodNote = stem.note;
      const base = String(c.name || 'audio').replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 40);
      const name = `stem_${mode}_${base}_gc48.wav`;
      const item = await registerWavInLibrary(ctx, [stem.L, stem.R], stem.sampleRate, name);
      if (!item?.objectUrl) {
        notes.push(`"${String(c.name).slice(0, 24)}" sem biblioteca pra registrar o stem`);
        continue;
      }
      byId.set(c.id, {
        ...byId.get(c.id)!,
        mediaUrl: item.objectUrl,
        name,
        notes: `[${methodUsed === 'demucs' ? 'r16' : 't48'}] stem ${mode} — ${stem.note}`,
      } as TimelineClipLite);
      processed.push(byId.get(c.id)!);
    } catch (e: any) {
      notes.push(`"${String(c.name).slice(0, 24)}" indecodificável (${String(e?.message || e).slice(0, 60)})`);
    }
  }
  if (!processed.length) {
    return { ok: false, summary: `Nenhum stem processado — ${notes.join('; ') || 'sem áudio utilizável na trilha.'}` };
  }
  ctx.setClips([...byId.values()]);
  worklogManager.logDecision('audio_separate_stems', `${processed.length} stem(s) ${mode} na trilha ${track}`);
  return {
    ok: true,
    summary:
      `${processed.length} clipe(s) de áudio processado(s) em "${mode}" e REBINDADOS pro stem (WAV novo na biblioteca; ` +
      `o original segue lá intacto). Método HONESTO: ${methodNote} ${notes.length ? `Notas: ${notes.join('; ')}.` : ''}` +
      ' A prévia toca o stem e o export mistura o stem (mesma mídia, régua t29).',
    data: { stems: processed.length, mode, files: processed.map((c) => c.name) },
  };
}

/** [t85/P0] audio_analyze_peaks — A ANÁLISE DE ÁUDIO (os "olhos para os
 *  ouvidos"). O campo pediu e MEDIU a falta: nenhuma ferramenta devolvia
 *  o áudio medido — a sincronia saía proporcional (a imagem entrava onde
 *  o AGENTE CHUTOU, o corte caía no meio da palavra).
 *
 *  Uma chamada devolve, do PCM decodificado de verdade:
 *   envelope        — RMS por janela (dBFS)
 *   speech_segments — a fala medida (VAD)
 *   silences        — os vãos, com o comprimento
 *   onsets          — os ataques de sílaba (onde a imagem DEVE entrar)
 *
 *  A matemática é a lib PURA (audioPeaks.ts) — a prova (verify-t85) mede
 *  com um sinal sintético de tempo conhecido. */
async function analyzePeaksTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const clips = ctx.getClips();
  const lib = ctx.getMediaLibrary?.() ?? [];
  const windowMs = Math.max(5, Math.min(200, Number(params.window_ms) || 25));
  const thresholdDb = Math.max(-90, Math.min(-6, Number(params.threshold_db) || -32));
  const minSilenceMs = Math.max(50, Math.min(5000, Number(params.min_silence_ms) || 250));

  // 1) a fonte: clip_id (timeline) → media_name (biblioteca) → o 1º clipe de voz
  let file: File | undefined;
  let sourceKind = '';
  let sourceName = '';
  let clip: (typeof clips)[number] | undefined;
  const clipId = String(params.clip_id ?? '').trim();
  const mediaName = String(params.media_name ?? '').trim();
  if (clipId) {
    clip = clips.find((c) => c.id === clipId);
    if (!clip) {
      return { ok: false, summary: `Nenhum clipe com id "${clipId}" na timeline. Use timeline_get_clips para ver os ids.` };
    }
    file = clip.mediaUrl ? getRegisteredFile(clip.mediaUrl) : undefined;
    sourceKind = 'clipe da timeline';
    sourceName = String(clip.name);
    if (!file) {
      return { ok: false, summary: `O clipe "${sourceName}" não tem o arquivo em memória (sessão recarregada) — reimporte a mídia pela aba Mídia e tente de novo.` };
    }
  } else if (mediaName) {
    const item = lib.find((m) => m.name === mediaName || m.objectUrl === mediaName);
    if (!item) {
      const names = lib.map((m) => String(m.name));
      return {
        ok: false,
        summary:
          `Nenhuma mídia da biblioteca casa com "${mediaName}"` +
          (names.length ? ` — as disponíveis: ${names.slice(0, 10).join(', ')}${names.length > 10 ? ` (+${names.length - 10})` : ''}` : ' (biblioteca vazia — importe na aba Mídia)') +
          '.',
      };
    }
    file = getRegisteredFile(item.objectUrl ?? '');
    sourceKind = 'item da biblioteca';
    sourceName = String(item.name);
    if (!file) {
      return { ok: false, summary: `O arquivo de "${sourceName}" não está mais em memória (sessão recarregada). Reimporte pela aba Mídia.` };
    }
  } else {
    const voice = clips.find((c) => !!c.mediaUrl && isVoiceCarrierClip(c));
    if (!voice) {
      return {
        ok: false,
        summary:
          'Não há clipe de voz na timeline para analisar. Informe clip_id (o clipe da timeline) ou media_name (item da aba Mídia).',
      };
    }
    clip = voice;
    file = voice.mediaUrl ? getRegisteredFile(voice.mediaUrl) : undefined;
    sourceKind = 'clipe da timeline (primeiro clipe de voz)';
    sourceName = String(voice.name);
    if (!file) {
      return { ok: false, summary: `O clipe "${sourceName}" não tem o arquivo em memória (sessão recarregada) — reimporte a mídia pela aba Mídia e tente de novo.` };
    }
  }

  // 2) o PCM de verdade
  const durHint = clip?.duration ?? clip?.durationSec ?? 60;
  let pcm: Float32Array;
  let sampleRate: number;
  try {
    const decoded = await decodeClipPcm(file, durHint);
    sampleRate = decoded.sampleRate;
    if (decoded.pcmR) {
      pcm = new Float32Array(decoded.pcmL.length);
      for (let i = 0; i < pcm.length; i++) pcm[i] = (decoded.pcmL[i] + decoded.pcmR[i]) / 2;
    } else {
      pcm = decoded.pcmL;
    }
  } catch (e: any) {
    return { ok: false, summary: `Não consegui decodificar o áudio de "${sourceName}" (${String(e?.message || e).slice(0, 80)}) — o arquivo pode estar corrompido ou num container que o navegador não abre.` };
  }
  if (!pcm.length) {
    return { ok: false, summary: `O áudio de "${sourceName}" decodificou VAZIO — nada a medir.` };
  }

  // 3) a análise (lib pura)
  const res = analyzePeaks(pcm, sampleRate, { windowMs, thresholdDb, minSilenceMs });

  // 4) o envelope viaja enxuto (a ponte tem teto de payload): o pico de cada
  //    bloco, com o passo real declarado — nada de dado inventado.
  const MAX_POINTS = 600;
  let envelope = res.envelope;
  let stepMs = res.windowMs;
  if (envelope.length > MAX_POINTS) {
    const bucket = Math.ceil(envelope.length / MAX_POINTS);
    const packed: number[] = [];
    for (let i = 0; i < envelope.length; i += bucket) {
      let max = -Infinity;
      for (let j = i; j < Math.min(i + bucket, envelope.length); j++) if (envelope[j] > max) max = envelope[j];
      packed.push(max);
    }
    envelope = packed;
    stepMs = res.windowMs * bucket;
  }

  // 5) os tempos na TIMELINE: o clipe pode estar deslocado e recortado
  const clipStart = clip?.start ?? 0;
  const inPoint = clip?.inPoint ?? 0;
  const toTimeline = (t: number) => Math.round((clipStart + (t - inPoint)) * 1000) / 1000;
  const speechSegments = res.speechSegments.map((s) => ({
    start: s.start,
    end: s.end,
    timeline_start: clip ? toTimeline(s.start) : undefined,
    timeline_end: clip ? toTimeline(s.end) : undefined,
  }));
  const silences = res.silences.map((s) => ({
    start: s.start,
    end: s.end,
    len: s.len,
    timeline_start: clip ? toTimeline(s.start) : undefined,
    timeline_end: clip ? toTimeline(s.end) : undefined,
  }));

  const speechSec = res.speechSegments.reduce((acc, s) => acc + (s.end - s.start), 0);
  const summary =
    `Áudio medido de "${sourceName}" (${sourceKind}): ${res.durationSec.toFixed(2)}s · ` +
    `pico ${res.peakDb} dBFS · RMS ${res.rmsDb} dBFS · ` +
    `${res.speechSegments.length} trecho(s) de fala (${speechSec.toFixed(2)}s) · ` +
    `${res.silences.length} silêncio(s) · ${res.onsets.length} ataque(s) de sílaba. ` +
    (clip ? `Tempos relativos ao clipe; timeline_start/timeline_end já são os tempos na timeline (clipe em ${clipStart.toFixed(2)}s, entrada ${inPoint.toFixed(2)}s). ` : '') +
    `Use speech_segments para cortar na pausa, onsets para entrar a imagem NA SÍLABA e silences para escalar b-roll no respiro. ` +
    `Janela ${res.windowMs} ms, VAD ${thresholdDb} dBFS.`;

  return {
    ok: true,
    summary,
    data: {
      source: { kind: sourceKind, name: sourceName, clip_id: clip?.id, duration_sec: res.durationSec, sample_rate: sampleRate },
      envelope,
      window_ms: res.windowMs,
      envelope_step_ms: stepMs,
      speech_segments: speechSegments,
      silences,
      onsets: res.onsets,
      peak_db: res.peakDb,
      rms_db: res.rmsDb,
    },
  };
}

/** audio_normalize_loudness — mede o LUFS (BS.1770-4) do PCM dos clipes de
 * voz ALVO e escreve o ganho no volume REAL do clipe: a prévia
 * (eff = volume × fade) e o export (g0 = volume) leem o MESMO campo.
 *
 * [t89/P0] O campo mediu 0 %/5 min. A causa: SEM argumento a tool media
 * TODOS os portadores de voz, um a um, decodificando o ARQUIVO-FONTE inteiro
 * de cada um. Agora o ESCOPO (clip_id = um clipe; track_index = uma faixa)
 * decide o preço ANTES da chamada (schema) e a narração diz o custo MEDIDO
 * (PCM decodificado × relógio) DEPOIS — mais progresso por clipe no canal
 * t65 (o host quantiza 10-em-10 no ponte_status). Dois clipes do MESMO
 * arquivo pagam UM decode só (o PCM é memoizado nesta chamada). */
async function normalizeLoudnessTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const target = Math.max(-36, Math.min(-6, Number.isFinite(Number(params.target_lufs)) ? Number(params.target_lufs) : -14));
  const clipId = typeof params.clip_id === 'string' && params.clip_id.trim() !== '' ? params.clip_id.trim() : undefined;
  const rawTrack = params.track_index;
  const trackIndex =
    rawTrack === undefined || rawTrack === null || String(rawTrack).trim() === ''
      ? undefined
      : Number(rawTrack);
  if (trackIndex !== undefined && !Number.isFinite(trackIndex)) {
    return {
      ok: false,
      summary:
        `track_index "${String(rawTrack)}" não é um número — as faixas reais: 0/1 = visuais, 2 = legendas, 3/4 = áudio ` +
        '(as extras estão no timeline_get_clips). Para UM clipe, use clip_id.',
    };
  }
  const clips = ctx.getClips();
  // [t61/bug4] RÉGUA CURADA: o clipe de vídeo da biblioteca nasce SEM mediaKind
  // (harness) e o test '=== video' nunca pegava — o dono ouviu "Nenhum clipe
  // com voz" numa timeline com fala. A MESMA fonte de PCM do ducking decide:
  // o ARQUIVO registrado (kindOfMedia) — vídeo/áudio-de-voz contam.
  const plan = resolveLoudnessScope(clips, {
    clipId,
    trackIndex,
    isVoiceCarrier: (c) => !!c.mediaUrl && isVoiceCarrierClip(c),
  });
  if (!plan.ok) {
    return { ok: false, summary: plan.refusal ?? 'Escopo inválido.' };
  }
  const byId = new Map(clips.map((c) => [c.id, c]));
  const touched: { id: string; name: string; track_index: number; from: string; gainDb: number }[] = [];
  const notes: string[] = [...plan.notes];
  // [t89/P0] O PCM por FONTE (mediaUrl): split do mesmo arquivo não paga o
  // decode duas vezes — o número de fontes é o preço de verdade, e a medida
  // é idêntica à de antes (o LUFS sempre foi do arquivo inteiro).
  const decodedByUrl = new Map<string, { pcmL: Float32Array; pcmR: Float32Array | null; sampleRate: number }>();
  const lufsByUrl = new Map<string, number | null>();
  let decodedSec = 0;
  let cacheHits = 0;
  let alreadyCount = 0;
  const total = plan.targets.length;
  ctx.reportJobProgress?.(0, `Normalizando áudio — 0/${total}`);
  const t0 = Date.now();
  for (let i = 0; i < total; i++) {
    const c = plan.targets[i];
    const url = String(c.mediaUrl ?? '');
    const file = getRegisteredFile(url);
    if (!file) {
      notes.push(`"${String(c.name).slice(0, 24)}" sem arquivo em memória (pulado)`);
      ctx.reportJobProgress?.(((i + 1) / total) * 100, `Normalizando áudio — ${i + 1}/${total}`);
      continue;
    }
    try {
      let decoded = decodedByUrl.get(url);
      if (!decoded) {
        decoded = await decodeClipPcm(file, c.durationSec ?? 30);
        decodedByUrl.set(url, decoded);
        decodedSec += decoded.pcmL.length / decoded.sampleRate;
      } else {
        cacheHits++;
      }
      let measured = lufsByUrl.get(url);
      if (measured === undefined) {
        measured = measureIntegratedLufs(decoded.pcmR ? [decoded.pcmL, decoded.pcmR] : [decoded.pcmL], decoded.sampleRate);
        lufsByUrl.set(url, measured);
      }
      if (measured == null) {
        notes.push(`"${String(c.name).slice(0, 24)}" sem loudness mensurável (silêncio?)`);
        ctx.reportJobProgress?.(((i + 1) / total) * 100, `Normalizando áudio — ${i + 1}/${total}`);
        continue;
      }
      const gainDb = Math.min(12, target - measured); // +12 dB = ×4, teto de segurança honesto
      if (Math.abs(gainDb) < 0.5) {
        alreadyCount++;
        notes.push(`"${String(c.name).slice(0, 24)}" já está em ${measured.toFixed(1)} LUFS (pulado)`);
        ctx.reportJobProgress?.(((i + 1) / total) * 100, `Normalizando áudio — ${i + 1}/${total}`);
        continue;
      }
      const gain = dbToGain(gainDb);
      const cur = byId.get(c.id)!;
      byId.set(c.id, { ...cur, volume: Math.max(0.01, Math.min(4, (cur.volume ?? 1) * gain)) });
      touched.push({
        id: c.id,
        name: String(c.name).slice(0, 24),
        track_index: Number(c.trackIndex),
        from: measured.toFixed(1),
        gainDb: Math.round(gainDb * 10) / 10,
      });
    } catch (e: any) {
      notes.push(`"${String(c.name).slice(0, 24)}" indecodificável (${String(e?.message || e).slice(0, 60)})`);
    }
    ctx.reportJobProgress?.(((i + 1) / total) * 100, `Normalizando áudio — ${i + 1}/${total} — "${String(c.name).slice(0, 20)}"`);
  }
  const elapsedMs = Date.now() - t0;
  const cost: LoudnessMeasuredCost = { decodedSec, elapsedMs, cacheHits };
  const escopo = describeLoudnessScope(plan);
  const aviso = loudnessCostWarning(plan);
  const custo = describeMeasuredCost(cost);
  const dataCost = {
    scope: plan.kind,
    clips: total,
    sources: plan.sources.length,
    timeline_sec: Math.round(plan.timelineSec * 10) / 10,
    decoded_sec: Math.round(decodedSec * 10) / 10,
    elapsed_ms: elapsedMs,
    cache_hits: cacheHits,
  };
  if (!touched.length) {
    // "Já está no alvo" não é falha — é o alvo cumprido (molde t71/t88).
    if (alreadyCount === total) {
      return {
        ok: true,
        summary:
          `Nada a fazer — ${alreadyCount} clipe(s) já está(ão) no alvo de ${target} LUFS. ` +
          `${escopo} ${custo} ` +
          `O ganho vive no volume REAL do clipe — prévia e export leem o mesmo campo.`,
        data: { scope: plan.kind, target_lufs: target, normalized: 0, already: alreadyCount, clips: [], notes, cost: dataCost },
      };
    }
    return {
      ok: false,
      summary: `Nada normalizado — ${notes.join('; ') || 'nenhum clipe com áudio mensurável.'} ${escopo} ${custo}`,
      data: { scope: plan.kind, target_lufs: target, normalized: 0, already: alreadyCount, clips: [], notes, cost: dataCost },
    };
  }
  ctx.setClips([...byId.values()]);
  worklogManager.logDecision('audio_normalize_loudness', `${touched.length} clipe(s) → ${target} LUFS (${plan.kind}, ${plan.sources.length} fonte(s), ${Math.round(elapsedMs / 100) / 10}s)`);
  return {
    ok: true,
    summary:
      `${touched.length} clipe(s) normalizado(s) pra ${target} LUFS (padrão de plataformas): ` +
      touched.map((t) => `"${t.name}" ${t.from}→${(Number(t.from) + t.gainDb).toFixed(1)} LUFS (${t.gainDb > 0 ? '+' : ''}${t.gainDb} dB no volume do clipe)`).join(' · ') +
      '. Medida por BS.1770-4 no PCM decodificado; o ganho vive no volume REAL do clipe — prévia e export leem o mesmo campo. ' +
      `${escopo} ` +
      `${aviso ? `${aviso} ` : ''}` +
      `${custo} ` +
      `${notes.length ? `Notas: ${notes.join('; ')}.` : ''}`,
    data: { scope: plan.kind, normalized: touched.length, target_lufs: target, clips: touched, notes, cost: dataCost },
  };
}

/** [t71] audio_enhance_voice — O MELHORADOR DE ÁUDIO na mão da IA (a
 * ratificação do dono: "o agente mesmo possa executar, copie somente a
 * arquitetura do que esse melhorador faz"). Molde t48 do normalize: a
 * decisão vem do PLANO PURO (planEnhanceVoice — audioTools), a escrita é
 * no campo REAL do clipe (enhance), e a prévia (playback lê c.enhance) e
 * o export (renderAudioMix lê c.enhance) bebem do MESMO campo — nunca
 * duas verdades. A cadeia é a constante ENHANCE_CHAIN (a arquitetura
 * EXATA do audio.ts, travada): um comando, um resultado, nota honesta. */
async function enhanceVoiceTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const enabled = params.enabled !== false; // default true — o estado do campo
  const clipId = typeof params.clip_id === 'string' && params.clip_id.trim() !== '' ? params.clip_id.trim() : undefined;
  const clips = ctx.getClips();
  // o PLANO PURO decide (a régua isVoiceCarrierClip t61 INJETADA — a mesma
  // fonte de PCM do ducking/normalize; trilha music_* e SFX sfx_* poupados)
  const plan = planEnhanceVoice(clips as EnhancePlanClip[], {
    clipId,
    enabled,
    isVoiceCarrier: (c) => isVoiceCarrierClip(c as Parameters<typeof isVoiceCarrierClip>[0]),
  });
  if (!plan.ok) {
    return { ok: false, summary: plan.reason ?? 'Nenhum clipe com voz pra melhorar.' };
  }
  // aplica no campo REAL (idempotente por construção: o plano só narra)
  const byId = new Map(clips.map((c) => [c.id, c]));
  for (const ch of plan.changes) {
    const cur = byId.get(ch.id);
    if (cur) byId.set(ch.id, { ...cur, enhance: enabled });
  }
  ctx.setClips([...byId.values()]);
  const changed = plan.changes.filter((c) => !c.already);
  worklogManager.logDecision(
    'audio_enhance_voice',
    changed.length
      ? `${changed.length} clipe(s) de voz com o melhorador ${enabled ? 'LIGADO' : 'DESLIGADO'} (cadeia do editor orig: ${describeEnhanceChain()})`
      : `nenhuma mudança (todos já estavam ${enabled ? 'ligados' : 'desligados'})`,
  );
  const chainNote = describeEnhanceChain();
  if (!changed.length) {
    return {
      ok: true,
      summary:
        `Nenhuma mudança — ${plan.notes.join('; ') || 'todos os alvos já estavam no estado pedido.'} ` +
        `A cadeia segue pronta nos clipes: ${chainNote}. O campo vive no clipe REAL — a prévia e o export leem o mesmo.`,
      data: { enhanced: 0, disabled: 0, already: plan.changes.length, chain: chainNote, clips: plan.changes },
    };
  }
  const lista = changed.map((c) => `"${c.name}"`).join(' · ');
  return {
    ok: true,
    summary:
      `${changed.length} clipe(s) ${enabled ? 'melhorado(s)' : 'com o melhorador desligado'}: ${lista}. ` +
      `A cadeia aplicada é a do editor original "Melhorar áudio (limpa o ruído)": ${chainNote} — arquitetura FIXA (a do audio.ts do galaxycut: nada além, nada a menos). ` +
      `O campo vive no clipe REAL (enhance) — a prévia e o export leem o MESMO campo; o toggle humano do painel de propriedades lê o mesmo. ` +
      (plan.notes.length ? `Notas: ${plan.notes.join('; ')}. ` : '') +
      `Trilha music_* e SFX sfx_* seguem poupados (a mesma régua de voz do ducking/normalize).`,
    data: {
      enhanced: enabled ? changed.length : 0,
      disabled: enabled ? 0 : changed.length,
      already: plan.changes.filter((c) => c.already).length,
      chain: chainNote,
      chain_params: ENHANCE_CHAIN,
      clips: plan.changes,
    },
  };
}

/** [t56] timeline_audit_visual — QA visual PRÉ-EXPORT (spec t56, READ-ONLY):
 * roda a lib pura dos 8 checks no estado REAL da timeline e devolve o
 * RELATÓRIO TIPADO (data — o que a IA consome pra corrigir na sequência) +
 * summary multi-line legível (o que renderiza no card t24). Zero escrita
 * no estado; measureText vem do canvas offscreen do preview (mesma fonte
 * real do render); PCM-tier decodifica até 12 mídias/60s (spec d4) pela
 * MESMA fonte do ducking (File registrado) — acima, a lib emite a nota
 * honesta de modo estático. Idioma: params.lang (default 'pt', molde da
 * casa — params.language da subtitle_generate_word_sync). */
async function auditVisualTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const clips = ctx.getClips();
  const lang = params.lang === 'en' || params.lang === 'es' ? params.lang : 'pt';
  const aspect = ctx.getProjectAspect ? ctx.getProjectAspect() : String(params.aspect || '16:9');
  const canvas = aspectToProjectSize(aspect); // tabela ÚNICA (agulha §8)

  // measureText: o canvas REAL do preview (mesma fonte do render); sem DOM
  // (provas em Node) a régua monoespaçada honesta — a lib aceita qualquer régua.
  let measure: (text: string, fontPx: number, font: string) => number;
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const oc = document.createElement('canvas');
    const c2d = oc.getContext('2d');
    measure = c2d
      ? (text, fontPx, font) => {
          c2d.font = `${fontPx}px ${font}`;
          return c2d.measureText(text).width;
        }
      : (text, fontPx) => text.length * fontPx * 0.6;
  } else {
    measure = (text, fontPx) => text.length * fontPx * 0.6;
  }

  // PCM-tier (spec d4): teto 12 mídias / 60s de decode, prioridade pros
  // vídeos sob legendas (A6-ii) e depois o resto com mídia (A8). O arquivo
  // é o REGISTRADO (mesma fonte do ducking/normalize — régua voiceCarrier).
  const MAX_PCM_FILES = 12;
  const MAX_PCM_SECONDS = 60;
  const byUrl = new Map<string, QaPcm>();
  /** [t88/P2] URLs cujo PCM é digital-silent INTEIRO → a fonte não tem faixa
   *  de áudio (o a6 usa isto para não acusar erro de montagem). */
  const silentSources = new Set<string>();
  const candUrls: { url: string; dur: number }[] = [];
  const pushCand = (c: TimelineClipLite) => {
    if (!c.mediaUrl) return;
    if (candUrls.some((x) => x.url === c.mediaUrl)) return;
    candUrls.push({ url: c.mediaUrl, dur: Math.max(5, Math.ceil(c.durationSec ?? 30)) });
  };
  const isCap = (c: TimelineClipLite) =>
    c.isCaption === true || (!!c.text && !c.mediaUrl && !c.tsxCode && !c.code);
  const captions = clips.filter((c) => isCap(c) && String((c.text as any)?.content ?? '').trim());
  for (const v of clips) {
    if (!isVideoSourceClip(v)) continue; // UMA fonte: a régua da lib t56
    const vs = v.startSec ?? 0;
    const ve = vs + (v.durationSec ?? 0);
    if (captions.some((c) => (c.startSec ?? 0) + (c.durationSec ?? 0) > vs && (c.startSec ?? 0) < ve)) pushCand(v);
  }
  for (const c of clips) if (c.mediaUrl) pushCand(c);
  let decodedSec = 0;
  for (const cand of candUrls) {
    if (byUrl.size >= MAX_PCM_FILES || decodedSec >= MAX_PCM_SECONDS) break;
    const file = getRegisteredFile(cand.url);
    if (!file) continue; // sem arquivo em memória — a lib emite a nota honesta
    try {
      const { pcmL, sampleRate } = await decodeClipPcm(file, cand.dur);
      byUrl.set(cand.url, { pcm: pcmL, sampleRate });
      // [t88/P2] A FONTE NÃO TEM FAIXA DE ÁUDIO: o decodeAudioOf (editor/wav)
      // cai no fallback de SILÊNCIO quando o arquivo não tem trilha de áudio
      // (passo 3 do decode). Um PCM digital-silent INTEIRO (não só o trecho
      // sob a legenda) é a assinatura dessa fonte — e é o que o a6 precisa
      // para NÃO acusar "gameplay mudo" como erro de montagem (P2 #11).
      if (pcmL.length > 0 && isFullySilentPcm(pcmL)) {
        silentSources.add(cand.url);
      }
      decodedSec += cand.dur;
    } catch {
      // mídia indecodificável — segue estático pro clipe, nota honesta da lib
    }
  }
  const pcmOf = (clip: QaClip): QaPcm | null => {
    const u = String(clip.mediaUrl ?? '');
    return u && byUrl.has(u) ? byUrl.get(u)! : null;
  };

  // [r16/C5 d11] preset de plataforma ATIVO no config do agente → o a2.safe
  // calibra pela zona em PX da plataforma (rodapé morto escalado pro canvas do
  // projeto) EM VEZ DO % genérico. Param explícito safe_zone_pct da chamada
  // vence (a régua explícita do AGENTE é a mais específica); sem plataforma e
  // sem param → o % genérico de sempre (regressão zero).
  let safeZonePx: { bottom?: number } | undefined;
  const activePlatform = subAgentRouter.getConfig().exportSettings?.platform;
  if (!Number.isFinite(Number(params.safe_zone_pct)) && activePlatform) {
    const platMap = mapExportPreset({ resolution: '1080p', fps: 30, codec: 'h264', platform: activePlatform });
    if (platMap.supported && platMap.platform) {
      const bottomPx = platformDeadZonePx(platMap.platform, canvas.h);
      if (bottomPx != null && bottomPx > 0) safeZonePx = { bottom: bottomPx };
    }
  }

  const report = auditTimelineVisual(
    {
      // [t88/P2] A MARCA DA FONTE SEM ÁUDIO vai junto: o a6 precisa saber
      // que o silêncio é do ARQUIVO (fato), não da montagem (erro).
      clips: clips.map((c) =>
        c.mediaUrl && silentSources.has(String(c.mediaUrl))
          ? { ...c, audioTrackMissing: true }
          : c,
      ) as unknown as QaClip[],
      aspect,
      canvas,
      lang,
      safeZonePct: Number.isFinite(Number(params.safe_zone_pct)) ? Number(params.safe_zone_pct) : undefined,
      safeZonePx,
      minGapSec: Number.isFinite(Number(params.min_gap_sec)) ? Number(params.min_gap_sec) : undefined,
      checks: Array.isArray(params.checks) && params.checks.length ? params.checks : undefined,
    },
    { measureText: measure, nowMs: () => Date.now(), pcmOf },
  );
  return { ok: true, summary: formatQaSummary(report, lang), data: report };
}

/** [t64] timeline_capture_frame — OS OLHOS DO AGENTE (spec t64 §2):
 * resolve o alvo (address do relatório t56 | clip_id | track_index; tempo
 * de TIMELINE), acha o FONTE em disco na mediaLibrary (kind da library é a
 * régua de vídeo — mp3 em faixa 0 do flatten fantasma NÃO engana) e pede o
 * frame ao MAIN (DesktopBridge.captureFrame: decode Chromium na janela
 * oculta + cache + rate-limit 8/180s + teto 64KB com escada). O resultado
 * leva data LEVE (metadados pro LLM interno e card t24) e bulk com o
 * base64 (SÓ o bridge da ponte embute — o resultText do runtime fica
 * longe do custo, §5/d7). READ-ONLY: zero setClips, fora do MUTATING.
 * [t72] O FONTE pela CASCATA DE 4 CANAIS (a ordem do remap t62 — blob:
 * > localPath/clip-path > mediaName > name): mídia re-aberta pelo seletor
 * nasce blob SEM localPath, e a ÂNCORA do save (mediaLocalPath gravada no
 * save t62:214, preservada pelo remap t62:346) aponta pro arquivo VIVO —
 * os olhos NÃO cegam depois do restart (a régua vale na sessão inteira). */
async function captureFrameTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const clips = ctx.getClips();
  const library = ctx.getMediaLibrary?.() ?? [];
  // a régua de vídeo INJETADA pela mediaLibrary (molde pcmOf/t56): o kind do
  // item manda; sem library (provas), a heurística estrutural da lib.
  const kindByUrl = new Map<string, string>();
  for (const it of library) {
    if (it.objectUrl) kindByUrl.set(it.objectUrl, it.kind);
  }
  const resolveResult = resolveCaptureTarget(clips, params as CaptureToolParams, {
    isVideo: (c) => {
      const url = String(c.mediaUrl ?? '');
      if (!url) return false;
      const kind = kindByUrl.get(url);
      if (kind) return kind === 'video' || kind === 'image'; // poses também têm olhos
      return (c.trackIndex ?? 0) <= 1; // sem library: heurística estrutural V1/V2
    },
  });
  if (resolveResult.ok !== true) {
    return { ok: false, summary: resolveResult.error };
  }
  const target = resolveResult.target;

  // [t72] o FONTE em disco pela CASCATA DE 4 CANAIS (a lib pura decide — a
  // MESMA ordem do remap t62): blob: vivo com path · a ÂNCORA do save
  // (clip-path — a cura do campo) · mediaName · name. A recusa velha
  // "não tem caminho em disco" CEGAVA a t64 pós-restart: hoje ela só existe
  // quando NENHUM canal tem disco — e ENSINA o gesto de voltar.
  const sourceResult = resolveCaptureSource(target, library);
  if (sourceResult.ok !== true) {
    return { ok: false, summary: sourceResult.error };
  }
  const source = sourceResult.source;

  // [t72] o HEALING honesto (a régua vale NA SESSÃO INTEIRA): quando a
  // âncora sabia o caminho que a biblioteca NÃO sabia (healed), a descoberta
  // é COMPARTILHADA — o item da sessão ganha o localPath UMA vez e o próximo
  // save ancora fresco, o remap futuro ganha o byPath vivo e as capturas
  // seguintes resolvem no canal 1. Membro OPCIONAL (molde addMedia): sem
  // ele, a cascata resolve per-call e nada quebra (degradação honesta).
  if (source.healed && source.libraryItem?.objectUrl) {
    ctx.patchMedia?.(source.libraryItem.objectUrl, { localPath: source.localPath });
  }

  const bridge = desktopBridge();
  if (!bridge?.captureFrame) {
    return {
      ok: false,
      summary: 'captura de frame exige o app de desktop (Electron) — o decode vive no processo main (janela oculta com os codecs do preview)',
    };
  }

  const width = clampWidth(params.width);
  const res = await bridge.captureFrame({ localPath: source.localPath, tFonte: target.tFonte, width });
  if (res.ok !== true || !res.frame) {
    return { ok: false, summary: `captura falhou: ${res.error ?? 'erro não especificado do main'}` };
  }
  const outcome = captureOutcome(
    target,
    { name: source.name, localPath: source.localPath, channel: source.channel, healed: source.healed },
    {
      mime: res.frame.mime,
      width: res.frame.width ?? width,
      height: res.frame.height ?? 0,
      sizeBytes: res.frame.sizeBytes,
      jpegBase64: res.frame.base64,
      cached: res.frame.cached,
    },
  );
  return { ok: true, summary: outcome.summary, data: outcome.data, bulk: outcome.bulk };
}

/** [v1.7.11/campo] timeline_capture_composite — O ESPELHO DO AGENTE:
 * o frame MONTADO em at_sec (fundo + poses + imagens + legendas + código)
 * pelo MESMO compositor da prévia e do export (drawFrame) — a cura da
 * edição cega que a avaliação do short GTA 6 elegeu prioridade nº 1
 * (o dono reprovou 2× o que a IA não tinha como ver). READ-ONLY: zero
 * setClips, fora do MUTATING. O base64 viaja no bulk (a ponte externa
 * embute; o LLM interno lê só summary+data — mesma régua do t64). */
async function captureCompositeTool(ctx: ToolExecutionContext, params: Record<string, any>): Promise<ToolExecutionResult> {
  const atRaw = Number(params.at_sec);
  if (Number.isFinite(atRaw) !== true || atRaw < 0) {
    return { ok: false, summary: 'at_sec obrigatório — o instante de timeline a compor (ex.: 12.34).' };
  }
  // [t91/P0] width AUSENTE = default 480 (o schema documenta). Number(undefined)
  // devolvia NaN e o NaN chegava ao canvas como 0×0 → toDataURL sem imagem.
  const widthRaw = Number(params.width);
  const res = await captureCompositeFrame({
    mediaItems: ctx.getMediaLibrary?.() ?? [],
    clips: ctx.getClips(),
    aspect: ctx.getProjectAspect?.() ?? '16:9',
    tracks: ctx.getTracks?.(),
    atSec: atRaw,
    width: Number.isFinite(widthRaw) ? widthRaw : undefined,
  });
  if (res.ok !== true || !res.frame) {
    return { ok: false, summary: `captura composta falhou: ${res.error ?? 'erro não especificado'}` };
  }
  const names = res.activeClips.map((c) => `${c.name || c.id} (${c.kind})`);
  const summary =
    `Espelho composto em ${atRaw}s: ${res.frame.width}x${res.frame.height} JPEG ${res.frame.sizeBytes}B (q${res.frame.quality}) · ` +
    `${res.activeClips.length} clipe(s) ativos${names.length ? `: ${names.slice(0, 6).join(', ')}${names.length > 6 ? '…' : ''}` : ''}. ` +
    `É a COMPOSIÇÃO como o export vê — julgue tamanho, contraste, posição e poluição; o fonte cru segue no timeline_capture_frame.` +
    (res.warnings.length > 0 ? ` Avisos: ${res.warnings.join(' · ')}` : '');
  return {
    ok: true,
    summary,
    data: {
      at_sec: atRaw,
      width: res.frame.width,
      height: res.frame.height,
      size_bytes: res.frame.sizeBytes,
      quality: res.frame.quality,
      active_clips: res.activeClips,
      warnings: res.warnings,
    },
    bulk: { image_base64: res.frame.jpegBase64, mime: res.frame.mime },
  };
}

/** subtitle_highlight_keywords — QUEIMA termos de impacto na legenda:
 * highlightKeywords no TextProps; a drawTextLayer (única — prévia e
 * export) acende cor/caixa/brilho desde o nascedouro do clipe e o pop
 * dispara no tempo da palavra (word-sync t43 ou estimado). */
function highlightKeywordsTool(ctx: ToolExecutionContext, params: Record<string, any>): ToolExecutionResult {
  const animRaw = String(params.animation ?? 'scale_bounce');
  const animMap: Record<string, string> = { scale_bounce: 'bounce', box_fill: 'box', glow: 'glow' };
  const anim = animMap[animRaw];
  if (!anim) {
    return { ok: false, summary: `animation "${animRaw}" inválida — scale_bounce, box_fill ou glow.` };
  }
  const color = typeof params.highlight_color === 'string' && params.highlight_color ? params.highlight_color : '#FFE600';
  const clips = ctx.getClips();
  const captions = clips.filter((c) => c.trackIndex === 2 && c.text?.content && !(c as any).sticker);
  if (!captions.length) {
    return {
      ok: false,
      summary:
        'Sem clipes de legenda pra queimar highlight — rode subtitle_generate_word_sync ou subtitle_apply_preset primeiro ' +
        '(o highlight acende termos DE DENTRO da legenda).',
    };
  }
  let burned = 0;
  let wordsBurned = 0;
  const byId = new Map(clips.map((c) => [c.id, c]));
  const allWords = new Set<string>();
  for (const c of captions) {
    const text = c.text!;
    const tokens = String(text.content).split(/\s+/).filter(Boolean);
    const matched: string[] = [];
    const seen = new Set<string>();
    for (const tok of tokens) {
      const norm = tok.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      if (norm && !seen.has(norm) && classifyImpactKeyword(tok)) {
        seen.add(norm);
        matched.push(tok);
        allWords.add(tok);
      }
    }
    if (!matched.length) continue;
    byId.set(c.id, {
      ...c,
      text: {
        ...text,
        highlightKeywords: matched,
        highlightColor: color,
        highlightAnim: anim as any,
      },
    });
    burned++;
    wordsBurned += matched.length;
  }
  if (!burned) {
    const scanned = captions.reduce((a, c) => a + String(c.text!.content).split(/\s+/).filter(Boolean).length, 0);
    return {
      ok: false,
      summary:
        `${scanned} palavras varridas e NENHUMA keyword de impacto (dinheiro/número/emoção) — highlight sem palavra forte ` +
        'seria ruído. Fale de valores, datas, números ou emoções explícitas, ou passe as legendas prontas.',
    };
  }
  ctx.setClips([...byId.values()]);
  worklogManager.logDecision('subtitle_highlight_keywords', `${burned} legenda(s) · ${wordsBurned} keywords (${anim})`);
  return {
    ok: true,
    summary:
      `${wordsBurned} keyword(s) de impacto QUEIMADAS em ${burned} legenda(s): ` +
      `[...${[...allWords].slice(0, 8).join(', ')}${allWords.size > 8 ? ', …' : ''}] ` +
      `— cor ${color}, anim "${animRaw}" (${anim}). A palavra acende desde o comecinho do clipe e o pop dispara ` +
      'no tempo da palavra (word-sync t43; sem ele, tempos estimados). A MESMA drawTextLayer desenha na prévia e no export.',
    data: { captions: burned, keywords: wordsBurned, color, anim },
  };
}

function mediaAnalysisRequired(what: string, hint?: string): ToolExecutionResult {
  return {
    ok: false,
    summary: `Não disponível neste ambiente: ${what}. ${hint || ''}`.trim(),
  };
}
