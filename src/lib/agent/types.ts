/**
 * GalaxyCut AI — Core Types and Schemas for Agentic Video Editing
 */

export type ThinkingLevel = 'fast_action' | 'balanced_director' | 'deep_research';

export type AgentStatus = 'idle' | 'briefing' | 'thinking' | 'executing' | 'waiting_user' | 'paused' | 'rendering' | 'error';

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

export type AIProvider = 'anthropic' | 'openai' | 'gemini' | 'groq' | 'deepseek' | 'mistral' | 'openrouter' | 'ollama_local';

export interface ProviderModelCatalogItem {
  id: string;
  name: string;
  provider: AIProvider;
  contextWindow: string;
  category: 'flagship' | 'fast' | 'reasoning' | 'vision' | 'audio' | 'coding';
  badge: string;
  description: string;
}

export interface SubAgentAPIConfig {
  role: SubAgentRole;
  provider: AIProvider;
  apiKey?: string;
  modelName: string;
  endpointUrl?: string;
  customInstructions?: string;
}

export interface AIAgentMasterConfig {
  mainDirector: SubAgentAPIConfig;
  delegatedSubAgents: SubAgentAPIConfig[];
  primaryLocalModelId?: string;
  thinkingLevel: ThinkingLevel;
  autoExportOnFinish: boolean;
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
  outputDirectory: string;
  filename: string;
  generateThumbnail: boolean;
}

export interface StyleDnaMetrics {
  id: string;
  styleName: string;
  sourceType: 'user_created' | 'analyzed_youtube_video' | 'custom_preset';
  author?: string;
  dateCreated: string;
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
  category: 'transcription' | 'ocr' | 'scene_detection' | 'stem_separation' | 'vision' | 'tts';
  sizeFormatted: string;
  ramRequirement: string;
  downloaded: boolean;
  downloadProgress?: number;
  isPrimary: boolean;
  active: boolean;
  description: string;
}
