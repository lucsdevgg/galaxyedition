// GalaxyCut — Catálogo de Modelos de IA (recursos 6 e 11 do roadmap).
// Mostra os modelos disponíveis no editor com informações completas: funções,
// idiomas, tamanho em disco, requisitos e QUAIS recursos cada modelo executa
// (capacidades). A expansão de IA (recurso 11) mapeia capacidades além da
// transcrição: separação voz/música, redução de ruído, síntese/transformação
// de voz, remoção de fundo, tradução e correção de legendas.
"use client";

export type AiCapability =
  | "transcricao" // fala → legenda com karaokê
  | "transcricao_traduzida" // fala → legenda em outro idioma
  | "idioma_detectavel" // detecta o idioma da fala
  | "separacao_stems" // separa voz e música
  | "reducao_ruido" // limpa ruído de fundo
  | "sintese_voz" // texto → voz (TTS)
  | "transformacao_voz" // muda tom/estilo da voz
  | "remocao_fundo" // recorta objeto/pessoa do fundo
  | "traducao_legenda" // legenda existente → outro idioma
  | "correcao_legenda" // pontuação, maiúsculas e revisão
  | "palavras_por_tempo"; // timestamps por palavra (karaokê real)

export const CAPABILITY_META: Record<AiCapability, { label: string; icon: string }> = {
  transcricao: { label: "Transcrição", icon: "📝" },
  transcricao_traduzida: { label: "Transcrição traduzida", icon: "🌍" },
  idioma_detectavel: { label: "Detecção de idioma", icon: "🔎" },
  separacao_stems: { label: "Separação voz/música", icon: "🎚️" },
  reducao_ruido: { label: "Redução de ruído", icon: "🧹" },
  sintese_voz: { label: "Síntese de voz (TTS)", icon: "🗣️" },
  transformacao_voz: { label: "Transformação de voz", icon: "🎭" },
  remocao_fundo: { label: "Remoção de fundo", icon: "✂️" },
  traducao_legenda: { label: "Tradução de legendas", icon: "🌐" },
  correcao_legenda: { label: "Correção de legendas", icon: "✏️" },
  palavras_por_tempo: { label: "Karaokê por palavra", icon: "🎤" },
};

export interface AiModelMeta {
  id: string;
  name: string;
  family: "whisper" | "silero" | "demucs" | "u2net" | "piper" | "rvc" | "nllb" | "local-llm";
  /** função principal em linguagem de gente */
  summary: string;
  /** tamanho aproximado do download */
  sizeMb: number;
  /** idiomas suportados (código ISO ou "multi") */
  languages: string[];
  /** requisitos mínimos */
  requirements: {
    ramMb: number;
    /** roda sem depender de nuvem? */
    offline: boolean;
    /** precisa de aceleração (WebGPU) pra ficar utilizável? */
    gpuRecommended?: boolean;
  };
  capabilities: AiCapability[];
  /** identificador usado pelo carregador (transformers.js / hub) */
  sourceId: string;
  /** instalado de fábrica no app? */
  bundled?: boolean;
}

export const AI_MODELS: AiModelMeta[] = [
  {
    id: "whisper-tiny",
    name: "Whisper Tiny",
    family: "whisper",
    summary: "Transcrição rápida de fala para legenda — ideal para rascunhos e vídeos curtos",
    sizeMb: 40,
    languages: ["multi", "pt", "en", "es"],
    requirements: { ramMb: 900, offline: true },
    capabilities: ["transcricao", "idioma_detectavel", "palavras_por_tempo"],
    sourceId: "Xenova/whisper-tiny",
    bundled: true,
  },
  {
    id: "whisper-base",
    name: "Whisper Base",
    family: "whisper",
    summary: "Equilíbrio entre velocidade e precisão — bom para português do dia a dia",
    sizeMb: 80,
    languages: ["multi", "pt", "en", "es"],
    requirements: { ramMb: 1400, offline: true },
    capabilities: ["transcricao", "idioma_detectavel", "palavras_por_tempo"],
    sourceId: "Xenova/whisper-base",
    bundled: true,
  },
  {
    id: "whisper-small",
    name: "Whisper Small",
    family: "whisper",
    summary: "Máxima precisão local — detecta bem mais palavras, jargão e sotaques",
    sizeMb: 250,
    languages: ["multi", "pt", "en", "es", "fr", "de", "it", "ja"],
    requirements: { ramMb: 2600, offline: true, gpuRecommended: true },
    capabilities: ["transcricao", "idioma_detectavel", "palavras_por_tempo"],
    sourceId: "Xenova/whisper-small",
    bundled: true,
  },
  {
    id: "demucs-v4",
    name: "Demucs v4 (stems)",
    family: "demucs",
    summary: "Separa voz e música em faixas independentes para mixagem e karaoke",
    sizeMb: 320,
    languages: ["multi"],
    requirements: { ramMb: 3000, offline: true, gpuRecommended: true },
    capabilities: ["separacao_stems"],
    sourceId: "Xenova/demucs",
  },
  {
    id: "silero-vad",
    name: "Silero VAD",
    family: "silero",
    summary: "Detecta trechos com fala — alimenta o corte de silêncio e a marcação de cenas",
    sizeMb: 2,
    languages: ["multi"],
    requirements: { ramMb: 300, offline: true },
    capabilities: ["reducao_ruido", "palavras_por_tempo"],
    sourceId: "Xenova/silero-vad",
  },
  {
    id: "u2net-bg",
    name: "U²-Net (fundo)",
    family: "u2net",
    summary: "Remove o fundo de imagens e frames — base para chroma key sem tela verde",
    sizeMb: 170,
    languages: ["multi"],
    requirements: { ramMb: 1800, offline: true, gpuRecommended: true },
    capabilities: ["remocao_fundo"],
    sourceId: "Xenova/u2net",
  },
  {
    id: "piper-tts",
    name: "Piper TTS",
    family: "piper",
    summary: "Sintetiza narração com voz natural a partir do roteiro do projeto",
    sizeMb: 60,
    languages: ["pt", "en", "es"],
    requirements: { ramMb: 900, offline: true },
    capabilities: ["sintese_voz", "transformacao_voz"],
    sourceId: "rhasspy/piper-voices",
  },
  {
    id: "nllb-200",
    name: "NLLB-200 (tradução)",
    family: "nllb",
    summary: "Traduz e corrige legendas mantendo os tempos do karaokê",
    sizeMb: 300,
    languages: ["multi", "pt", "en", "es"],
    requirements: { ramMb: 2800, offline: true, gpuRecommended: true },
    capabilities: ["traducao_legenda", "correcao_legenda", "transcricao_traduzida"],
    sourceId: "Xenova/nllb-200-distilled-600M",
  },
];

/** Modelos que anunciam uma capacidade específica. */
export function modelsWithCapability(cap: AiCapability): AiModelMeta[] {
  return AI_MODELS.filter((m) => m.capabilities.includes(cap));
}

/** Um modelo executa uma tarefa além da transcrição? (recurso 11) */
export function extraTasksOf(model: AiModelMeta): AiCapability[] {
  return model.capabilities.filter((c) => c !== "transcricao" && c !== "palavras_por_tempo");
}

/** Rótulo bonito do tamanho. */
export function fmtSize(sizeMb: number): string {
  return sizeMb >= 1024 ? `${(sizeMb / 1024).toFixed(1)} GB` : `${sizeMb} MB`;
}
