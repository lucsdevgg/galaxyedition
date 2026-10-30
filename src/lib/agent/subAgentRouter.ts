/**
 * GalaxyCut AI — Multi-API Sub-Agent Router & Local Models Manager
 */

import {
  AIAgentMasterConfig,
  AIProvider,
  LocalModelInfo,
  ProviderModelCatalogItem,
  SubAgentAPIConfig,
  SubAgentRole,
  CustomProviderDefinition,
} from './types';
import { loadCustomProviders } from './providers';

/**
 * Catálogo de SUGESTÕES por provedor (curadoria do app, sem emojis).
 * A lista completa e real vem da conta do usuário via API (ver providers.ts).
 */
export const PROVIDER_MODELS_CATALOG: ProviderModelCatalogItem[] = [
  // Anthropic
  {
    id: 'claude-sonnet-4-5',
    name: 'Claude Sonnet 4.5',
    provider: 'anthropic',
    contextWindow: '200k',
    category: 'flagship',
    badge: 'Sugestão',
    description: 'Raciocínio profundo com execução rápida. Forte em código e direção de edição.',
  },
  {
    id: 'claude-3-5-haiku-20241022',
    name: 'Claude 3.5 Haiku',
    provider: 'anthropic',
    contextWindow: '200k',
    category: 'fast',
    badge: 'Sugestão',
    description: 'Respostas rápidas para cortes simples, classificação e tarefas leves.',
  },

  // OpenAI
  {
    id: 'gpt-4o',
    name: 'GPT-4o',
    provider: 'openai',
    contextWindow: '128k',
    category: 'flagship',
    badge: 'Sugestão',
    description: 'Modelo omni multimodal para análise de frames e roteirização.',
  },
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini',
    provider: 'openai',
    contextWindow: '128k',
    category: 'fast',
    badge: 'Sugestão',
    description: 'Custo-benefício alto para sub-agentes de triagem e pesquisa.',
  },
  {
    id: 'whisper-1',
    name: 'Whisper v2 (OpenAI)',
    provider: 'openai',
    contextWindow: 'áudio',
    category: 'audio',
    badge: 'Sugestão',
    description: 'Transcrição oficial com timestamps de alta fidelidade.',
  },

  // Google Gemini
  {
    id: 'gemini-2.0-flash',
    name: 'Gemini 2.0 Flash',
    provider: 'gemini',
    contextWindow: '1M',
    category: 'flagship',
    badge: 'Sugestão',
    description: 'Velocidade instantânea com capacidade multimodal nativa.',
  },
  {
    id: 'gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
    provider: 'gemini',
    contextWindow: '1M',
    category: 'reasoning',
    badge: 'Sugestão',
    description: 'Raciocínio complexo sobre mídia longa no prompt.',
  },

  // DeepSeek
  {
    id: 'deepseek-chat',
    name: 'DeepSeek-V3 (Chat)',
    provider: 'deepseek',
    contextWindow: '64k',
    category: 'coding',
    badge: 'Sugestão',
    description: 'Ótimo custo-benefício para escrever código Remotion e tool calling.',
  },
  {
    id: 'deepseek-reasoner',
    name: 'DeepSeek-R1 (Reasoner)',
    provider: 'deepseek',
    contextWindow: '64k',
    category: 'reasoning',
    badge: 'Sugestão',
    description: 'Cadeia de pensamento aberta com boa profundidade criativa.',
  },

  // Groq
  {
    id: 'llama-3.3-70b-versatile',
    name: 'LLaMA 3.3 70B Versatile',
    provider: 'groq',
    contextWindow: '128k',
    category: 'fast',
    badge: 'Sugestão',
    description: 'Centenas de tokens por segundo no hardware Groq LPU.',
  },
  {
    id: 'whisper-large-v3',
    name: 'Whisper Large v3 (Groq)',
    provider: 'groq',
    contextWindow: 'áudio',
    category: 'audio',
    badge: 'Sugestão',
    description: 'Transcrição de 10 minutos de áudio em poucos segundos.',
  },

  // Mistral AI
  {
    id: 'mistral-large-latest',
    name: 'Mistral Large 2',
    provider: 'mistral',
    contextWindow: '128k',
    category: 'flagship',
    badge: 'Sugestão',
    description: 'Raciocínio avançado com estilo editorial refinado.',
  },
  {
    id: 'codestral-latest',
    name: 'Codestral',
    provider: 'mistral',
    contextWindow: '32k',
    category: 'coding',
    badge: 'Sugestão',
    description: 'Especialista em gerar componentes React e animações.',
  },

  // OpenRouter
  {
    id: 'anthropic/claude-sonnet-4.5',
    name: 'Claude Sonnet 4.5 (OpenRouter)',
    provider: 'openrouter',
    contextWindow: '200k',
    category: 'flagship',
    badge: 'Sugestão',
    description: 'Acesso unificado multi-provedor com saldo compartilhado.',
  },
  {
    id: 'deepseek/deepseek-chat',
    name: 'DeepSeek V3 (OpenRouter)',
    provider: 'openrouter',
    contextWindow: '64k',
    category: 'coding',
    badge: 'Sugestão',
    description: 'DeepSeek V3 via API unificada do OpenRouter.',
  },

  // Ollama Local
  {
    id: 'llama3.3:70b',
    name: 'LLaMA 3.3 70B',
    provider: 'ollama_local',
    contextWindow: '128k',
    category: 'flagship',
    badge: 'Sugestão',
    description: 'Roda direto na sua placa de vídeo, 100% offline. Requer ollama pull.',
  },
  {
    id: 'qwen2.5-coder:14b',
    name: 'Qwen 2.5 Coder 14B',
    provider: 'ollama_local',
    contextWindow: '32k',
    category: 'coding',
    badge: 'Sugestão',
    description: 'Coder local para gerar React/Remotion offline.',
  },
  {
    id: 'deepseek-r1:14b',
    name: 'DeepSeek R1 14B',
    provider: 'ollama_local',
    contextWindow: '32k',
    category: 'reasoning',
    badge: 'Sugestão',
    description: 'Raciocínio destilado rodando localmente.',
  },
];

/**
 * Sugestões estáticas de um provedor (sem precisar de chave).
 */
export function getModelsForProvider(
  provider: AIProvider,
  searchQuery: string = '',
  customProvider?: CustomProviderDefinition
): ProviderModelCatalogItem[] {
  let filtered: ProviderModelCatalogItem[];

  if (provider === 'custom') {
    filtered = (customProvider?.cachedModelIds || []).map((id) => ({
      id,
      name: id,
      provider: 'custom' as AIProvider,
      customProviderId: customProvider?.id,
      contextWindow: 'da sua conta',
      category: 'api' as const,
      badge: 'API',
      description: 'Modelo do seu provedor personalizado.',
      fromApi: true,
    }));
  } else {
    filtered = PROVIDER_MODELS_CATALOG.filter((m) => m.provider === provider);
  }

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
    provider: 'deepseek',
    modelName: '',
  },
  delegatedSubAgents: [],
  // [t21] thinkingLevel morreu como campo do master config (decisão (c)):
  // a fonte de verdade é a pref por provider:model na thinkingLevels.
  autoExportOnFinish: false,
  // [t33] grelha de modos — supervised = comportamento t24 (plano → aprovação → execução)
  agentMode: 'supervised',
  exportSettings: {
    resolution: '1080p',
    aspectRatio: '16:9',
    fps: 60,
    codec: 'h264',
    bitrateMbps: 25,
    filename: 'video_editado.mp4',
  },
  autoUpdateEnabled: true,
};

/**
 * Catálogo LOCAL — nada vem marcado como baixado.
 * O estado real só aparece depois de detectar o que existe de fato na máquina
 * (ex.: modelos instalados via Ollama). Ver providers.fetchProviderModels.
 */
export const LOCAL_MODELS_CATALOG: LocalModelInfo[] = [
  {
    id: 'demucs_stems_local',
    name: 'Stems de verdade — Demucs local (r16)',
    category: 'stem_separation',
    sizeFormatted: '~2,3 GB no servidor',
    ramRequirement: '4 GB+ VRAM',
    downloaded: false,
    isPrimary: false,
    active: false,
    description: 'Separação de voz/instrumental de MODELO (htdemucs, Meta MIT) — vive num servidor Python local: pip install demucs e rode o wrapper da casa (scripts/demucs-local-server.py); configure o endpoint no campo abaixo. Sem servidor, a tool de stems usa o DSP com a nota honesta (honest-degraded).',
  },
  {
    id: 'whisper_local_server',
    name: 'Transcrição large-v3 — Whisper local (r17/t66)',
    category: 'transcription',
    sizeFormatted: '~3 GB no servidor',
    ramRequirement: '8 GB+ RAM',
    downloaded: false,
    isPrimary: false,
    active: false,
    description: 'Transcrição word-level de MODELO (faster-whisper large-v3) — vive num servidor Python local: pip install faster-whisper e rode o wrapper da casa (scripts/whisper-local-server.py); configure o endpoint no campo abaixo. Sem servidor, a tool de transcrição usa o wasm base com a guarda de alucinação (offline-first — honest-degraded).',
  },
  {
    id: 'ollama_local_llm',
    name: 'LLM local via Ollama (instalado)',
    category: 'llm',
    sizeFormatted: 'variável',
    ramRequirement: '4 GB+ VRAM',
    downloaded: false,
    isPrimary: false,
    active: false,
    description: 'Modelos de linguagem rodando offline. Clique em Verificar para detectar o que você já tem.',
  },
  {
    id: 'ollama_llama32_3b',
    name: 'Llama 3.2 3B',
    category: 'llm',
    sizeFormatted: '2.0 GB',
    ramRequirement: '4 GB RAM',
    downloaded: false,
    isPrimary: false,
    active: false,
    ollamaTag: 'llama3.2:3b',
    description: 'Leve e rápido para a CPU — bom para o Diretor em máquinas modestas.',
  },
  {
    id: 'ollama_qwen25_7b',
    name: 'Qwen 2.5 7B',
    category: 'llm',
    sizeFormatted: '4.7 GB',
    ramRequirement: '8 GB RAM',
    downloaded: false,
    isPrimary: false,
    active: false,
    ollamaTag: 'qwen2.5:7b',
    description: 'Equilíbrio entre qualidade e peso — segue instruções de edição com competência.',
  },
  {
    id: 'ollama_llama32_vision',
    name: 'Llama 3.2 Vision 11B',
    category: 'vision',
    sizeFormatted: '7.0 GB',
    ramRequirement: '8 GB+ VRAM',
    downloaded: false,
    isPrimary: false,
    active: false,
    ollamaTag: 'llama3.2-vision',
    description: 'Visão local: análise de frames para o sub-agente visionário.',
  },
  {
    id: 'whisper_offline',
    name: 'Whisper (transcrição offline)',
    category: 'transcription',
    sizeFormatted: '39-142 MB',
    ramRequirement: '512 MB - 1.2 GB',
    downloaded: false,
    isPrimary: false,
    active: false,
    description: 'Baixado automaticamente pelo editor na primeira vez que você gerar legendas locais.',
  },
  {
    // [t38] ÓBITO DA PROMESSA (padrão t22): a entry prometia detecção de corte
    // de câmera "por análise matemática, sem IA" — mas NÃO EXISTE engine
    // scene-detect no repo (rg zero .wasm/scenedetect; a tool local_models_status
    // reporta 'não implementado' por inexistência). A era t39 (editor completo)
    // promete a realidade; enquanto isso a entry não mente. Botão baixar aqui
    // seria encenação — não há o que baixar.
    id: 'scene_detect_wasm',
    name: 'Detecção de cortes de cena (WASM)',
    category: 'scene_detection',
    sizeFormatted: '4 MB',
    ramRequirement: '128 MB',
    downloaded: false,
    isPrimary: false,
    active: false,
    description: 'Ainda não implementado no app — previsto na era do editor completo (t39). Não há download hoje.',
  },
  {
    // [t38] ÓBITO DA PROMESSA (padrão t22): dizia que leria títulos/caixas de
    // texto dos frames sob demanda — zero engine OCR no repo (rg tesseract =
    // só catálogo). Mesma verdade da scene-detect acima: t39 promete,
    // a entry de hoje não mente.
    id: 'tesseract_ocr_offline',
    name: 'OCR de texto em vídeo',
    category: 'ocr',
    sizeFormatted: '18 MB',
    ramRequirement: '256 MB',
    downloaded: false,
    isPrimary: false,
    active: false,
    description: 'Ainda não implementado no app — previsto na era do editor completo (t39). Não há download hoje.',
  },
];

export class SubAgentRouter {
  private config: AIAgentMasterConfig = DEFAULT_AGENT_CONFIG;
  private readonly storageKey = 'galaxycut_agent_master_config';

  constructor() {
    this.loadConfig();
  }

  public getConfig(): AIAgentMasterConfig {
    this.loadConfig(); // sempre relê: wizard/ModelHub salvam direto no localStorage
    return this.config;
  }

  public updateConfig(newConfig: Partial<AIAgentMasterConfig>): void {
    this.config = { ...this.config, ...newConfig };
    this.saveConfig();
  }

  /**
   * Config de um papel. Se o sub-agente não estiver habilitado (enabled !== true),
   * cai no Diretor — a tarefa roda no modelo principal.
   */
  public getSubAgentForRole(role: SubAgentRole): SubAgentAPIConfig {
    const found = this.config.delegatedSubAgents?.find((s) => s.role === role && s.enabled !== false);
    if (found && (found.apiKey || found.provider)) {
      return found;
    }
    // Fallback para o modelo principal (Diretor)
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

/** Lista todos os provedores disponíveis: nativos + personalizados do usuário. */
export function listAllProviders(): {
  id: AIProvider;
  name: string;
  desc: string;
  customProvider?: CustomProviderDefinition;
}[] {
  const natives: { id: AIProvider; name: string; desc: string }[] = [
    { id: 'deepseek', name: 'DeepSeek', desc: 'DeepSeek-V3 e DeepSeek-R1' },
    { id: 'anthropic', name: 'Anthropic Claude', desc: 'Claude Sonnet, Haiku e Opus' },
    { id: 'openai', name: 'OpenAI', desc: 'GPT-4o, o3 e Whisper' },
    { id: 'gemini', name: 'Google Gemini', desc: 'Gemini 2.0 Flash e Pro' },
    { id: 'groq', name: 'Groq Cloud', desc: 'Inferência ultrarrápida (LLaMA, Whisper)' },
    { id: 'mistral', name: 'Mistral AI', desc: 'Mistral Large e Codestral' },
    { id: 'openrouter', name: 'OpenRouter', desc: 'Acesso unificado multi-provedor' },
    { id: 'ollama_local', name: 'Ollama (Local)', desc: '100% offline e privado' },
  ];
  const customs = loadCustomProviders().map((p) => ({
    id: 'custom' as AIProvider,
    name: p.name,
    desc: `Personalizado · ${p.protocol}`,
    customProvider: p,
  }));
  return [...natives, ...customs];
}
