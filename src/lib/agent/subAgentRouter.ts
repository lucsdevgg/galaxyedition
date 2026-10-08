/**
 * GalaxyCut AI — Multi-API Sub-Agent Router & Local Models Manager
 */

import { AIAgentMasterConfig, LocalModelInfo, SubAgentAPIConfig, SubAgentRole } from './types';

export const DEFAULT_AGENT_CONFIG: AIAgentMasterConfig = {
  mainDirector: {
    role: 'director',
    provider: 'anthropic',
    modelName: 'claude-3-5-sonnet-20241022',
  },
  delegatedSubAgents: [
    {
      role: 'research_script',
      provider: 'openai',
      modelName: 'gpt-4o',
    },
    {
      role: 'motion_graphics_coder',
      provider: 'anthropic',
      modelName: 'claude-3-5-sonnet-20241022',
    },
    {
      role: 'sound_designer',
      provider: 'gemini',
      modelName: 'gemini-2.0-flash',
    },
    {
      role: 'vision_reviewer',
      provider: 'gemini',
      modelName: 'gemini-2.0-flash',
    },
    {
      role: 'audio_transcriber',
      provider: 'groq',
      modelName: 'whisper-large-v3',
    },
  ],
  primaryLocalModelId: 'whisper_tiny_offline',
  thinkingLevel: 'balanced_director',
  autoExportOnFinish: true,
  exportSettings: {
    resolution: '1080p',
    aspectRatio: '16:9',
    fps: 60,
    codec: 'h264',
    bitrateMbps: 25,
    outputDirectory: '/home/user/Videos/GalaxyCut_Exports',
    filename: 'meu_video_editado.mp4',
    generateThumbnail: true,
  },
  autoUpdateEnabled: true,
};

export const LOCAL_MODELS_CATALOG: LocalModelInfo[] = [
  {
    id: 'whisper_tiny_offline',
    name: 'Whisper Tiny (Transcrição Ultra Leve)',
    category: 'transcription',
    sizeFormatted: '39 MB',
    ramRequirement: '512 MB RAM',
    downloaded: true,
    isPrimary: true,
    active: true,
    description: 'Transcrição de fala rápida e offline para corte de silêncios.',
  },
  {
    id: 'whisper_base_offline',
    name: 'Whisper Base (Transcrição de Alta Precisão)',
    category: 'transcription',
    sizeFormatted: '142 MB',
    ramRequirement: '1.2 GB RAM',
    downloaded: false,
    isPrimary: false,
    active: false,
    description: 'Maior precisão em português e pontuação automática de legendas.',
  },
  {
    id: 'tesseract_ocr_offline',
    name: 'Tesseract OCR (Reconhecimento de Texto em Vídeo)',
    category: 'ocr',
    sizeFormatted: '18 MB',
    ramRequirement: '256 MB RAM',
    downloaded: true,
    isPrimary: true,
    active: true,
    description: 'Lê títulos, marcas d’água e caixas de texto diretamente dos frames.',
  },
  {
    id: 'pyscenedetect_wasm',
    name: 'PySceneDetect WASM (Detecção Matemática de Cortes)',
    category: 'scene_detection',
    sizeFormatted: '4 MB',
    ramRequirement: '128 MB RAM',
    downloaded: true,
    isPrimary: true,
    active: true,
    description: 'Identifica 100% dos cortes de câmera em 500 FPS sem gastar IA.',
  },
  {
    id: 'florence_vision_tiny',
    name: 'Florence-2 Vision Tiny (Análise Visual Local)',
    category: 'vision',
    sizeFormatted: '220 MB',
    ramRequirement: '1.5 GB RAM',
    downloaded: false,
    isPrimary: false,
    active: false,
    description: 'Classificação visual de cenas, detecção de rostos e enquadramento 9:16.',
  },
  {
    id: 'demucs_stem_lite',
    name: 'Demucs Stem Lite (Separador de Voz e Música)',
    category: 'stem_separation',
    sizeFormatted: '180 MB',
    ramRequirement: '1.8 GB RAM',
    downloaded: false,
    isPrimary: false,
    active: false,
    description: 'Isola a voz do criador removendo ruídos de fundo e músicas indesejadas.',
  },
];

export class SubAgentRouter {
  private config: AIAgentMasterConfig = DEFAULT_AGENT_CONFIG;
  private readonly storageKey = 'galaxycut_agent_master_config';

  constructor() {
    this.loadConfig();
  }

  public getConfig(): AIAgentMasterConfig {
    return this.config;
  }

  public updateConfig(newConfig: Partial<AIAgentMasterConfig>): void {
    this.config = { ...this.config, ...newConfig };
    this.saveConfig();
  }

  public getSubAgentForRole(role: SubAgentRole): SubAgentAPIConfig {
    const found = this.config.delegatedSubAgents?.find((s) => s.role === role);
    if (found && found.apiKey) {
      return found;
    }
    // Fallback to Main Director configuration
    return this.config.mainDirector;
  }

  private loadConfig(): void {
    const raw = localStorage.getItem(this.storageKey);
    if (raw) {
      try {
        this.config = { ...DEFAULT_AGENT_CONFIG, ...JSON.parse(raw) };
      } catch {
        this.config = DEFAULT_AGENT_CONFIG;
      }
    }
  }

  private saveConfig(): void {
    localStorage.setItem(this.storageKey, JSON.stringify(this.config));
  }
}

export const subAgentRouter = new SubAgentRouter();
