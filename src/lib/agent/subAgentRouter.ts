/**
 * GalaxyCut AI — Multi-API Sub-Agent Router & Local Models Manager
 */

import { AIAgentMasterConfig, AIProvider, LocalModelInfo, ProviderModelCatalogItem, SubAgentAPIConfig, SubAgentRole } from './types';

export const PROVIDER_MODELS_CATALOG: ProviderModelCatalogItem[] = [
  // Anthropic
  {
    id: 'claude-3-7-sonnet-20250219',
    name: 'Claude 3.7 Sonnet (Hybrid Reasoning)',
    provider: 'anthropic',
    contextWindow: '200k',
    category: 'flagship',
    badge: '👑 Flagship + Raciocínio',
    description: 'Capacidade de raciocínio profundo e execução rápida combinadas. Perfeito para Diretor de Criação.',
  },
  {
    id: 'claude-3-5-sonnet-20241022',
    name: 'Claude 3.5 Sonnet v2',
    provider: 'anthropic',
    contextWindow: '200k',
    category: 'flagship',
    badge: '⭐ Recomendado Diretor',
    description: 'Precisão máxima em JSON tool calling, código de motion graphics (Remotion) e planos de corte.',
  },
  {
    id: 'claude-3-5-haiku-20241022',
    name: 'Claude 3.5 Haiku',
    provider: 'anthropic',
    contextWindow: '200k',
    category: 'fast',
    badge: '⚡ Ultra Rápido',
    description: 'Respostas em milissegundos para cortes rápidos, classificação de tags e tarefas leves.',
  },
  {
    id: 'claude-3-opus-20240229',
    name: 'Claude 3 Opus',
    provider: 'anthropic',
    contextWindow: '200k',
    category: 'reasoning',
    badge: '🧠 Redação Complexa',
    description: 'Ideal para análise profunda de tom de voz, narrativas longas e roteirização densa.',
  },

  // OpenAI
  {
    id: 'gpt-4o',
    name: 'GPT-4o (Omni Multimodal)',
    provider: 'openai',
    contextWindow: '128k',
    category: 'flagship',
    badge: '👁️ Visão + Áudio + Texto',
    description: 'Modelo omni multimodal de alta velocidade para análise de frames e roteirização.',
  },
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini',
    provider: 'openai',
    contextWindow: '128k',
    category: 'fast',
    badge: '⚡ Econômico & Ágil',
    description: 'Altíssimo custo-benefício para sub-agentes de triagem, transcrição e pesquisa.',
  },
  {
    id: 'o3-mini',
    name: 'o3-mini (High-Speed Reasoning)',
    provider: 'openai',
    contextWindow: '200k',
    category: 'reasoning',
    badge: '🧠 Raciocínio Matemático/Lógico',
    description: 'Especialista em cálculos de sincronia de áudio (BPM), timeline e lógica de corte.',
  },
  {
    id: 'o1',
    name: 'o1 (Deep Reasoning)',
    provider: 'openai',
    contextWindow: '200k',
    category: 'reasoning',
    badge: '🔬 Planejamento Estratégico',
    description: 'Raciocínio deliberado passo a passo para estruturar documentários e vídeos longos.',
  },
  {
    id: 'o1-mini',
    name: 'o1-mini',
    provider: 'openai',
    contextWindow: '128k',
    category: 'reasoning',
    badge: '🧠 Raciocínio Ágil',
    description: 'Versão rápida do modelo deliberativo o1.',
  },
  {
    id: 'gpt-4-turbo',
    name: 'GPT-4 Turbo',
    provider: 'openai',
    contextWindow: '128k',
    category: 'flagship',
    badge: '📚 Contexto Amplo',
    description: 'Modelo robusto para tarefas gerais de edição.',
  },
  {
    id: 'whisper-1',
    name: 'OpenAI Whisper v2',
    provider: 'openai',
    contextWindow: '25 MB',
    category: 'audio',
    badge: '🎙️ Transcrição Oficial',
    description: 'Transcrição e legendagem palavra por palavra com alta fidelidade fonética.',
  },

  // Google Gemini
  {
    id: 'gemini-2.0-flash',
    name: 'Gemini 2.0 Flash',
    provider: 'gemini',
    contextWindow: '1M',
    category: 'flagship',
    badge: '⚡ Tempo Real + Multimodal',
    description: 'Próxima geração de velocidade instantânea e capacidade nativa de vídeo/áudio.',
  },
  {
    id: 'gemini-2.0-flash-thinking-exp',
    name: 'Gemini 2.0 Flash Thinking',
    provider: 'gemini',
    contextWindow: '1M',
    category: 'reasoning',
    badge: '🧠 Flash com Raciocínio',
    description: 'Mostra linha de pensamento com velocidade Flash e janela de 1 milhão de tokens.',
  },
  {
    id: 'gemini-2.0-pro-exp',
    name: 'Gemini 2.0 Pro Experimental',
    provider: 'gemini',
    contextWindow: '2M',
    category: 'flagship',
    badge: '👑 Flagship Google 2M',
    description: 'Raciocínio complexo em arquivos de vídeo brutos de mais de 1 hora inteiros.',
  },
  {
    id: 'gemini-1.5-pro',
    name: 'Gemini 1.5 Pro',
    provider: 'gemini',
    contextWindow: '2M',
    category: 'flagship',
    badge: '🎬 Contexto Gigante (2M)',
    description: 'Capaz de ingerir vídeos inteiros no prompt para análise de cenas e cortes.',
  },
  {
    id: 'gemini-1.5-flash',
    name: 'Gemini 1.5 Flash',
    provider: 'gemini',
    contextWindow: '1M',
    category: 'fast',
    badge: '⚡ Rápido e Leve',
    description: 'Excelente para detecção de rostos, OCR em tela e transcrição multimídia.',
  },

  // DeepSeek
  {
    id: 'deepseek-chat',
    name: 'DeepSeek-V3 (Chat & Coding)',
    provider: 'deepseek',
    contextWindow: '64k',
    category: 'coding',
    badge: '💻 Coder & Tool Calling',
    description: 'Altíssimo desempenho em escrita de scripts Remotion, GSAP e tool-calling com preço imbatível.',
  },
  {
    id: 'deepseek-reasoner',
    name: 'DeepSeek-R1 (Deep Reasoning)',
    provider: 'deepseek',
    contextWindow: '64k',
    category: 'reasoning',
    badge: '🧠 Cadeia de Pensamento Aberta',
    description: 'Raciocínio transparente passo a passo com altíssima profundidade criativa e lógica.',
  },

  // Groq
  {
    id: 'llama-3.3-70b-versatile',
    name: 'LLaMA 3.3 70B Versatile (Groq LPU)',
    provider: 'groq',
    contextWindow: '128k',
    category: 'fast',
    badge: '⚡ 300+ Tokens/segundo',
    description: 'Velocidade surreal no chip Groq LPU para tomadas de decisão instantâneas na timeline.',
  },
  {
    id: 'llama-3.1-8b-instant',
    name: 'LLaMA 3.1 8B Instant',
    provider: 'groq',
    contextWindow: '128k',
    category: 'fast',
    badge: '⚡ 800+ Tokens/segundo',
    description: 'O modelo mais veloz do mundo para classificação e triagem instantânea de cortes.',
  },
  {
    id: 'llama-3.2-90b-vision-preview',
    name: 'LLaMA 3.2 90B Vision',
    provider: 'groq',
    contextWindow: '128k',
    category: 'vision',
    badge: '👁️ Visão em Alta Velocidade',
    description: 'Análise de enquadramento de vídeo com aceleração por hardware Groq.',
  },
  {
    id: 'mixtral-8x7b-32768',
    name: 'Mixtral 8x7B (MoE 32k)',
    provider: 'groq',
    contextWindow: '32k',
    category: 'fast',
    badge: '⚡ Mistura de Especialistas',
    description: 'Excelente equilíbrio de raciocínio e velocidade.',
  },
  {
    id: 'whisper-large-v3',
    name: 'Whisper Large v3 (Groq Lightning)',
    provider: 'groq',
    contextWindow: 'Audio',
    category: 'audio',
    badge: '🎙️ Transcrição em 2 Segundos',
    description: 'Transcreve 10 minutos de áudio em menos de 2 segundos com timestamps perfeitos.',
  },

  // Mistral AI
  {
    id: 'mistral-large-latest',
    name: 'Mistral Large 2',
    provider: 'mistral',
    contextWindow: '128k',
    category: 'flagship',
    badge: '🇪🇺 Flagship Europeu',
    description: 'Raciocínio avançado e suporte nativo multilíngue com estilo editorial refinado.',
  },
  {
    id: 'pixtral-large-latest',
    name: 'Pixtral Large (Vision & Video)',
    provider: 'mistral',
    contextWindow: '128k',
    category: 'vision',
    badge: '👁️ Análise Visual Avançada',
    description: 'Entendimento fino de gráficos, tipografia e enquadramento visual.',
  },
  {
    id: 'codestral-latest',
    name: 'Codestral (Remotion & Web Code)',
    provider: 'mistral',
    contextWindow: '32k',
    category: 'coding',
    badge: '💻 Especialista em Código',
    description: 'Treinado especificamente para gerar componentes React, shaders e animações CSS/Canvas.',
  },

  // OpenRouter
  {
    id: 'anthropic/claude-3.5-sonnet',
    name: 'OpenRouter / Claude 3.5 Sonnet',
    provider: 'openrouter',
    contextWindow: '200k',
    category: 'flagship',
    badge: '🌐 OpenRouter Gateway',
    description: 'Acesso unificado com saldo compartilhado OpenRouter.',
  },
  {
    id: 'deepseek/deepseek-r1',
    name: 'OpenRouter / DeepSeek R1',
    provider: 'openrouter',
    contextWindow: '64k',
    category: 'reasoning',
    badge: '🌐 OpenRouter R1',
    description: 'DeepSeek R1 com fallback multi-provedor.',
  },
  {
    id: 'openai/gpt-4o',
    name: 'OpenRouter / GPT-4o',
    provider: 'openrouter',
    contextWindow: '128k',
    category: 'flagship',
    badge: '🌐 OpenRouter GPT-4o',
    description: 'GPT-4o via API unificada.',
  },
  {
    id: 'meta-llama/llama-3.3-70b-instruct',
    name: 'OpenRouter / LLaMA 3.3 70B',
    provider: 'openrouter',
    contextWindow: '128k',
    category: 'fast',
    badge: '🌐 OpenRouter LLaMA',
    description: 'LLaMA 3.3 open weights via OpenRouter.',
  },
  {
    id: 'qwen/qwen-2.5-72b-instruct',
    name: 'OpenRouter / Qwen 2.5 72B',
    provider: 'openrouter',
    contextWindow: '128k',
    category: 'coding',
    badge: '🌐 Qwen 2.5 72B',
    description: 'Um dos modelos abertos mais poderosos em raciocínio e código.',
  },

  // Ollama Local
  {
    id: 'llama3.3:70b',
    name: 'LLaMA 3.3 70B (Ollama Local)',
    provider: 'ollama_local',
    contextWindow: '128k',
    category: 'flagship',
    badge: '🔒 100% Offline & Privado',
    description: 'Roda direto na sua placa de vídeo sem enviar nada para a internet.',
  },
  {
    id: 'llama3.2:3b',
    name: 'LLaMA 3.2 3B (Ollama Leve)',
    provider: 'ollama_local',
    contextWindow: '32k',
    category: 'fast',
    badge: '🔒 Super Leve (4GB VRAM)',
    description: 'Roda suavemente em notebooks e computadores modestos.',
  },
  {
    id: 'qwen2.5-coder:14b',
    name: 'Qwen 2.5 Coder 14B (Ollama)',
    provider: 'ollama_local',
    contextWindow: '32k',
    category: 'coding',
    badge: '🔒 Coder Local',
    description: 'Especialista em React/Remotion rodando 100% offline.',
  },
  {
    id: 'deepseek-r1:14b',
    name: 'DeepSeek R1 14B (Ollama)',
    provider: 'ollama_local',
    contextWindow: '32k',
    category: 'reasoning',
    badge: '🔒 Raciocínio Local R1',
    description: 'Raciocínio destilado do R1 rodando localmente no seu PC.',
  },
  {
    id: 'deepseek-r1:8b',
    name: 'DeepSeek R1 8B (Ollama Rápido)',
    provider: 'ollama_local',
    contextWindow: '32k',
    category: 'reasoning',
    badge: '🔒 Raciocínio Leve (8B)',
    description: 'Pensamento profundo em placas modestas (6GB VRAM).',
  },
  {
    id: 'llava:13b',
    name: 'LLaVA 13B Vision (Ollama)',
    provider: 'ollama_local',
    contextWindow: '8k',
    category: 'vision',
    badge: '🔒 Visão Local',
    description: 'Análise de frames e cenas 100% privada.',
  },
];

export function getModelsForProvider(provider: AIProvider, searchQuery: string = ''): ProviderModelCatalogItem[] {
  const filtered = PROVIDER_MODELS_CATALOG.filter((m) => m.provider === provider);
  if (!searchQuery.trim()) return filtered;
  const q = searchQuery.toLowerCase().trim();
  return filtered.filter(
    (m) =>
      m.id.toLowerCase().includes(q) ||
      m.name.toLowerCase().includes(q) ||
      m.badge.toLowerCase().includes(q) ||
      m.description.toLowerCase().includes(q) ||
      m.contextWindow.toLowerCase().includes(q)
  );
}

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
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) {
        this.config = { ...DEFAULT_AGENT_CONFIG, ...JSON.parse(raw) };
      }
    } catch {
      this.config = DEFAULT_AGENT_CONFIG;
    }
  }

  private saveConfig(): void {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.config));
    } catch {
      /* noop */
    }
  }
}

export const subAgentRouter = new SubAgentRouter();
