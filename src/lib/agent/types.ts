/**
 * GalaxyCut AI — Core Types and Schemas for Agentic Video Editing
 */

// [t21] ThinkingLevel real: Off/Low/High/Max — definição ÚNICA na lib
// thinkingLevels (tabela §3 da spec t17 v2); os 3 nomes antigos eram
// encenação e morreram (migração N6 cuida dos valores em localStorage).
export type { ThinkingLevel } from './thinkingLevels';

export type AgentStatus = 'idle' | 'briefing' | 'thinking' | 'executing' | 'waiting_user' | 'paused' | 'rendering' | 'error';

/**
 * [t33] Grelha de modos (decisão t31-B do Luke): o nível de PERGUNTA muda,
 * a REVERSÃO nunca sai (invariante do líder).
 * - full_access: plano visível + snapshot por passo, mas SEM gate de
 *   aprovação — auto-aprovado com badge honesto ("executando em Full Access —
 *   reverta se precisar").
 * - supervised (default): comportamento t24 — plano → Aprovar/Editar/Rejeitar
 *   → execução com snapshots.
 * - plan_only: read-only eterno — o plano só rascunha; approve() recusa.
 */
export type AgentMode = 'full_access' | 'supervised' | 'plan_only';

export type SubAgentRole =
  | 'director'
  | 'research_script'
  | 'motion_graphics_coder'
  | 'sound_designer'
  | 'vision_reviewer'
  | 'audio_transcriber'
  | 'general_assistant';

export interface AgentClarificationQuestion {
  id: string;
  question: string;
  category: 'format' | 'pacing' | 'subtitles' | 'music' | 'export' | 'creative_decision' | 'custom';
  options: {
    id: string;
    label: string;
    description?: string;
    icon?: string;
    dataPayload?: Record<string, any>;
  }[];
  allowCustomText: boolean;
  customTextPlaceholder?: string;
  selectedOptionId?: string;
  customAnswer?: string;
}

export interface AgentChatMessage {
  id: string;
  sender: 'user' | 'agent' | 'system' | 'subagent';
  subAgentRole?: SubAgentRole;
  timestamp: number;
  text: string;
  thinkingSteps?: string[];
  activeTool?: {
    name: string;
    parameters: Record<string, any>;
    status: 'running' | 'success' | 'failed';
    progress?: number;
    resultSummary?: string;
  };
  clarification?: AgentClarificationQuestion;
}

/**
 * [t35/MC2] 'ponte' = o cérebro externo (t30) como provider de primeira classe
 * do DIRETOR: sem API key, sem modelName (o modelo é a IA-web do usuário — o
 * app não inventa id que não gerencia). O gargalo (llmClient.chatWithTools)
 * recusa honesto ANTES de resolver endpoint: o runtime interno desliga.
 * Não roteável por função (não-meta t35) — o seletor de sub-agente não ganha
 * a entrada; só o seletor do Diretor (ModelHubModal).
 */
export type AIProvider =
  | 'anthropic'
  | 'openai'
  | 'gemini'
  | 'groq'
  | 'deepseek'
  | 'mistral'
  | 'openrouter'
  | 'ollama_local'
  | 'custom'
  | 'ponte';

/** Protocolo de API que um provedor personalizado fala. */
export type CustomProviderProtocol = 'openai-compatible' | 'anthropic' | 'gemini' | 'ollama';

/** Provedor adicionado pelo usuário (option Adicionar Provedor). */
export interface CustomProviderDefinition {
  id: string;
  name: string;
  protocol: CustomProviderProtocol;
  baseUrl: string;
  apiKey?: string;
  /** IDs de modelos já carregados da conta (cache local). */
  cachedModelIds?: string[];
  createdAt: number;
}

export interface ProviderModelCatalogItem {
  id: string;
  name: string;
  provider: AIProvider;
  /** Provedor personalizado dono do item (quando provider === 'custom'). */
  customProviderId?: string;
  contextWindow: string;
  category: 'flagship' | 'fast' | 'reasoning' | 'vision' | 'audio' | 'coding' | 'api';
  badge: string;
  description: string;
  /** true quando veio de uma listagem real da conta do usuário. */
  fromApi?: boolean;
}

export interface SubAgentAPIConfig {
  role: SubAgentRole;
  provider: AIProvider;
  apiKey?: string;
  modelName: string;
  endpointUrl?: string;
  customInstructions?: string;
  /** Referência ao provedor personalizado (quando provider === 'custom'). */
  customProviderId?: string;
  /** false = herda a configuração do Diretor (executa no modelo principal). */
  enabled?: boolean;
}

export interface AIAgentMasterConfig {
  mainDirector: SubAgentAPIConfig;
  delegatedSubAgents: SubAgentAPIConfig[];
  primaryLocalModelId?: string;
  // [t21] campo thinkingLevel MORREU como fonte de verdade (decisão (c) da
  // diretriz): a escolha vive por provider:model em galaxycut_thinking_pref_*;
  // migração one-shot N6 leva o valor antigo pra pref e remove o campo.
  autoExportOnFinish: boolean;
  /** [t33] grelha de modos — default 'supervised' (comportamento t24). */
  agentMode?: AgentMode;
  exportSettings: VideoExportPresetConfig;
  autoUpdateEnabled: boolean;
}

export interface VideoExportPresetConfig {
  resolution: '8k' | '4k' | '2k' | '1080p' | '720p' | '480p' | 'custom';
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:5' | '21:9' | '9:18' | 'custom';
  customWidth?: number;
  customHeight?: number;
  fps: 24 | 30 | 60 | 120;
  codec: 'h264' | 'h265' | 'prores' | 'webm' | 'mkv' | 'audio_only';
  audioFormat?: 'mp3' | 'wav' | 'aac';
  bitrateMbps: number;
  // [t31] outputDirectory + generateThumbnail MORRERAM (óbito t22, diretriz
  // t31-A): zero consumers em runtime. O export real da t29 usa askExportPath
  // (diálogo nativo do desktop) — o path fantasma '/home/user/Videos/' morreu;
  // capa/thumbnail prometida sem gerador morreu junto.
  filename: string;
  /** [r16/C5] plataforma alvo do export (spec r16 §5): calibra tamanho/bitrate/
   * LUFS (estágio C4) e a zona morta do audit (a2.safe em px). Ausente/undefined
   * = fluxo genérico de hoje — regressão zero pro usuário avulso. */
  platform?: 'tiktok' | 'reels' | 'shorts' | 'youtube' | 'universal';
}

export type StyleDnaSourceType =
  | 'user_created'
  | 'analyzed_youtube_video'
  | 'custom_preset'
  // [t54/d1] DNA extraído de referência REAL da biblioteca (frames+PCM
  // medidos) — o campo deixa de prometer YouTube que não baixa (régua t36).
  | 'analyzed_reference';

/** [t54/C2] MÉTODO por métrica — honestidade auditável: cada número do
 * DNA carrega como nasceu (spec-t54 §3). A UI mostra embaixo de cada
 * campo; o verify confere que todo DNA medido tem provenance. */
export interface StyleDnaProvenance {
  pacing?: Partial<Record<'targetAvgShotDurationSec' | 'silenceCutoffThresholdSec' | 'jumpCutFrequencyPercent' | 'zoomInIntervalSec' | 'zoomScaleDefault', string>>;
  soundDesign?: Partial<Record<'backgroundMusicLufs' | 'voiceDuckingAttenuationDb' | 'sfxFrequencyPerMinute', string>>;
  subtitles?: Partial<Record<'enabled' | 'presetId' | 'colors', string>>;
  motionGraphics?: Partial<Record<'defaultTheme' | 'primaryColor' | 'secondaryColor' | 'transitionDefault', string>>;
}

export interface StyleDnaMetrics {
  id: string;
  styleName: string;
  sourceType: StyleDnaSourceType;
  author?: string;
  dateCreated: string;
  /** [t54/C2] como cada métrica foi medida (rótulos pcm_silence_proxy /
   * lufs_nonspeech / rms_delta_proxy / transient_count / rgb_histogram /
   * exact_project / not_measured_v1) — ausente nos presets antigos. */
  provenance?: StyleDnaProvenance;
  pacing: {
    targetAvgShotDurationSec: number;
    silenceCutoffThresholdSec: number;
    jumpCutFrequencyPercent: number;
    zoomInIntervalSec: number;
    zoomScaleDefault: number;
  };
  soundDesign: {
    backgroundMusicLufs: number;
    voiceDuckingAttenuationDb: number;
    sfxTriggers: Record<string, string>;
    sfxFrequencyPerMinute?: number;
    riserBuildDurationSec?: number;
    favoriteSfxCategories?: string[];
  };
  subtitles: {
    enabled: boolean;
    presetId?: string;
    fontFamily?: string;
    fontSizePercent?: number;
    textTransform?: 'uppercase' | 'none' | 'capitalize';
    wordsPerScreen?: number;
    colors?: {
      textPrimary: string;
      highlightKeyword: string;
      strokeColor: string;
      strokeWidth: number;
    };
    highlightAnimation?: 'scale_pop' | 'glow' | 'box_fill' | 'none';
  };
  motionGraphics: {
    defaultTheme: string;
    primaryColor: string;
    secondaryColor: string;
    transitionDefault: string;
    styleKeywords?: string[];
    preferredAnimationPhysics?: string;
  };
  creatorIntentRules: string[];
}

export interface AgentWorklogSession {
  sessionId: string;
  createdAt: number;
  goal: string;
  roughPlan: string;
  decisions: {
    timestamp: number;
    reason: string;
    toolCalled: string;
    delegatedToRole?: SubAgentRole;
  }[];
  pendingTasks: {
    id: string;
    title: string;
    completed: boolean;
    assignedRole?: SubAgentRole;
  }[];
  snapshots: {
    snapshotId: string;
    stepName: string;
    timestamp: number;
    timelineDataHash: string;
  }[];
}

export interface LocalModelInfo {
  id: string;
  name: string;
  category: 'transcription' | 'ocr' | 'scene_detection' | 'stem_separation' | 'vision' | 'tts' | 'llm';
  sizeFormatted: string;
  ramRequirement: string;
  /** Só fica true quando detectado de verdade no sistema (ex.: via Ollama). */
  downloaded: boolean;
  downloadProgress?: number;
  isPrimary: boolean;
  active: boolean;
  description: string;
  /** De onde veio o estado: catálogo estático vs detecção real. */
  detected?: boolean;
  /** Tag de download no Ollama (ex.: llama3.2:3b) — habilita o botão Baixar. */
  ollamaTag?: string;
}
