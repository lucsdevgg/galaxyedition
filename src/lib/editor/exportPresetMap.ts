/**
 * GalaxyCut AI — [t29] Mapeamento honesto preset → ExportOptions.
 *
 * A ponta de linha entre a UI (Central de Exportação) e o MOTOR real
 * (exporter.ts). Uma lib PURA — zero React, zero DOM, zero imports de
 * runtime — para ser consumida pelo ExportHubModal e verificada em
 * Node puro (scripts/verify-export-preset.mjs, pattern t23).
 *
 * Honestidade (família t12/t13/J11, molde da spec-copilot-journey):
 * - só mapeia o que o pipeline REAL suporta (MIME table do exporter:
 *   avc1/vp9/vp8 — H.264, VP9 e WAV);
 * - tudo que não roda de verdade volta como honest-fail { supported: false,
 *   motivo } — o motivo é o rótulo que a UI mostra, nunca um "✅ aplicado"
 *   falso;
 * - fps: o motor renderiza a 24/30/60 reais (120 nunca rodou — morreu);
 * - resolução: qualidade = menor lado da saída (shortSide), como o motor.
 */

import type { VideoFormat } from './exporter';

/* ------------------------------------------------------------------ */
/* Catálogos honestos — a UI renderiza DESTES, sem duplicar string     */
/* ------------------------------------------------------------------ */

/** FPS que o motor renderiza de verdade. */
export const SUPPORTED_FPS = [24, 30, 60] as const;

export type ExportPresetCodec = 'h264' | 'h265' | 'prores' | 'webm' | 'mkv' | 'audio_only';

export interface CodecOption {
  id: ExportPresetCodec;
  label: string;
  hint: string;
  /** false = honest-fail J11: visível na UI, desabilitado, com motivo. */
  supported: boolean;
  /** presente só quando !supported — o porquê, para a UI exibir. */
  motivo?: string;
}

/**
 * Codecs da UI — UMA fonte de verdade com a lib. Os não suportados ficam
 * declarados aqui com motivo (anunciar o limite, não esconder).
 */
export const CODEC_OPTIONS: CodecOption[] = [
  { id: 'h264', label: 'MP4 (H.264 — Universal)', hint: 'codecs reais do motor', supported: true },
  { id: 'webm', label: 'WebM (VP9)', hint: 'web aberto', supported: true },
  { id: 'audio_only', label: 'Apenas Áudio (WAV)', hint: 'trilha sem vídeo', supported: true },
  {
    id: 'h265',
    label: 'MP4 (H.265 HEVC)',
    hint: 'não suportado',
    supported: false,
    motivo: 'H.265/HEVC ainda não suportado pelo pipeline atual — o motor real exporta H.264 (MP4), VP9 (WebM) e WAV.',
  },
  {
    id: 'prores',
    label: 'Apple ProRes (MOV)',
    hint: 'não suportado',
    supported: false,
    motivo: 'Apple ProRes ainda não suportado pelo pipeline atual — o motor real entrega H.264 (MP4), VP9 (WebM) e WAV.',
  },
];

/** Resoluções reais: qualidade = MENOR LADO da saída (exporter.outputSize). */
export const RESOLUTION_SHORT_SIDE: Record<'8k' | '4k' | '2k' | '1080p' | '720p' | '480p', number> = {
  '8k': 4320,
  '4k': 2160,
  '2k': 1440,
  '1080p': 1080,
  '720p': 720,
  '480p': 480,
};

/** Bitrate default honesto (25 Mbps) quando a UI não expõe controle. */
export const DEFAULT_BITRATE_MBPS = 25;

/* ------------------------------------------------------------------ */
/* [r16/C5] Presets de PLATAFORMA — o t29 ganha identidade (spec r16 §5) */
/* ------------------------------------------------------------------ */

/** Identidades do export vertical/horizontal (mapa do líder, rodada R16). */
export type PlatformId = 'tiktok' | 'reels' | 'shorts' | 'youtube' | 'universal';

export interface PlatformPreset {
  id: PlatformId;
  /** rótulo honesto da plataforma (a UI mostra). */
  label: string;
  /** canvas de DESIGN da plataforma em px (o mapa do líder: onde a UI deles vive). */
  canvas: { w: number; h: number };
  /** menor lado da saída (9:16 → 1080; 16:9 → 1080 — o aspecto vem do projeto). */
  resolution: '8k' | '4k' | '2k' | '1080p' | '720p' | '480p';
  /** bitrate calibrado da plataforma (Mbps) — 'universal' segue a escolha da UI. */
  bitrateMbps?: number;
  /** alvo de loudness integrated (LUFS) — o estágio r16/C4 bebe daqui. */
  targetLufs: number;
  /** rodapé MORTO no canvas de design (px) — legenda NUNCA pode morar lá. */
  deadZoneBottomPx: number;
  /** nota honesta (a UI mostra; a fonte dos números é o mapa do líder). */
  hint: string;
}

/**
 * Os presets por plataforma (spec r16 §5 — números do mapa do líder,
 * insumo do OpenMontage short-form.md citado como leitura dele; AGPL:
 * estrutura sim, código zero). TikTok/Reels/Shorts calibram tamanho,
 * bitrate, LUFS e zona morta; YouTube 16:9 calibra bitrate/LUFS sem
 * rodapé morto; Universal só soma LUFS + zona — o resto segue como está.
 */
export const PLATFORM_PRESETS: Record<PlatformId, PlatformPreset> = {
  tiktok: {
    id: 'tiktok', label: 'TikTok', canvas: { w: 900, h: 1492 },
    resolution: '1080p', bitrateMbps: 12, targetLufs: -14, deadZoneBottomPx: 320,
    hint: 'Canvas 900×1492 · rodapé morto de 320px onde legenda nunca mora',
  },
  reels: {
    id: 'reels', label: 'Instagram Reels', canvas: { w: 996, h: 1400 },
    resolution: '1080p', bitrateMbps: 12, targetLufs: -14, deadZoneBottomPx: 320,
    hint: 'Canvas 996×1400 · rodapé morto de 320px onde legenda nunca mora',
  },
  shorts: {
    id: 'shorts', label: 'YouTube Shorts', canvas: { w: 984, h: 1500 },
    resolution: '1080p', bitrateMbps: 12, targetLufs: -14, deadZoneBottomPx: 300,
    hint: 'Canvas 984×1500 · rodapé morto de 300px onde legenda nunca mora',
  },
  youtube: {
    id: 'youtube', label: 'YouTube 16:9', canvas: { w: 1920, h: 1080 },
    resolution: '1080p', bitrateMbps: 15, targetLufs: -14, deadZoneBottomPx: 0,
    hint: 'Horizontal 1080p · 15 Mbps · sem rodapé morto',
  },
  universal: {
    id: 'universal', label: 'Universal (vertical)', canvas: { w: 900, h: 1400 },
    resolution: '1080p', bitrateMbps: undefined, targetLufs: -14, deadZoneBottomPx: 300,
    hint: 'Canvas 900×1400 · rodapé morto de 300px · resolução e bitrate seguem sua escolha',
  },
};

/** Dados de plataforma que viajam no MappedPreset (quando um preset calibra). */
export interface MappedPlatform {
  id: PlatformId;
  label: string;
  targetLufs: number;
  deadZoneBottomPx: number;
  canvas: { w: number; h: number };
  hint: string;
}

/**
 * Zona morta do rodapé escalada pro canvas DO PROJETO (px) — a régua da
 * plataforma é declarada no canvas de design dela; o projeto pode ter outra
 * altura, então a margem escala PROPORCIONALMENTE (documentado: aproximação
 * linear honesta). Retorna null quando a plataforma não tem zona morta.
 */
export function platformDeadZonePx(plat: MappedPlatform | undefined, projectH: number): number | null {
  if (!plat || plat.deadZoneBottomPx <= 0 || plat.canvas.h <= 0) return null;
  return Math.round((plat.deadZoneBottomPx * projectH) / plat.canvas.h);
}

/* ------------------------------------------------------------------ */
/* Mapeamento                                                          */
/* ------------------------------------------------------------------ */

export interface ExportPresetInput {
  resolution: '8k' | '4k' | '2k' | '1080p' | '720p' | '480p' | 'custom';
  fps: number;
  codec: ExportPresetCodec;
  /** só relevante p/ audio_only; default wav (o único real). */
  audioFormat?: 'mp3' | 'wav' | 'aac';
  /** Mbps; default 25 (DEFAULT_BITRATE_MBPS) — preset de plataforma calibra. */
  bitrateMbps?: number;
  /** [r16/C5] plataforma alvo — quando presente, calibra resolução/bitrate/
   * LUFS/zona morta pelo preset dela (spec §5). Ausente = fluxo genérico
   * de hoje (regressão zero). 'universal' soma LUFS+zona e segue o resto. */
  platform?: PlatformId;
}

export type MappedPreset =
  | {
      supported: true;
      kind: 'video' | 'audio';
      /** formato REAL do motor (exporter.ts VideoFormat). */
      format: VideoFormat;
      shortSide: number;
      fps: number;
      /** bits/s. */
      bitrate: number;
      /** [r16/C5] presente SÓ quando um preset de plataforma calibra o export
       * (targetLufs alimenta o estágio C4; deadZoneBottomPx calibra o a2.safe). */
      platform?: MappedPlatform;
    }
  | {
      supported: false;
      /** honest-fail J11: o porquê, verbatim para a UI. */
      motivo: string;
    };

/**
 * Mapeia um preset da UI para as opções do motor. Toda entrada fora do
 * que o pipeline REAL suporta volta como honest-fail com motivo — nunca
 * um "sucesso" silencioso com valores trocados por baixo do pano.
 */
export function mapExportPreset(input: ExportPresetInput): MappedPreset {
  // [r16/C5] a plataforma calibra resolução e bitrate (universal: segue a UI)
  const plat = input.platform ? PLATFORM_PRESETS[input.platform] : undefined;
  const resolution = plat && plat.id !== 'universal' ? plat.resolution : input.resolution;
  const shortSide = (RESOLUTION_SHORT_SIDE as Record<string, number | undefined>)[resolution];
  if (shortSide === undefined) {
    return {
      supported: false,
      motivo: `Resolução “${resolution}” ainda não suportada pelo pipeline atual — qualidades reais: 8K, 4K, 2K, 1080p, 720p e 480p.`,
    };
  }

  if (!(SUPPORTED_FPS as readonly number[]).includes(input.fps)) {
    return {
      supported: false,
      motivo: `${input.fps} fps fora do suportado — o motor renderiza a 24, 30 ou 60 fps reais.`,
    };
  }

  // bitrate: explícito da UI vence; senão o preset da plataforma; senão o default
  const bitrateMbps = input.bitrateMbps ?? (plat?.bitrateMbps ?? DEFAULT_BITRATE_MBPS);
  const bitrate = Math.round(bitrateMbps * 1_000_000);
  // os dados de plataforma que viajam no resultado (quando há preset)
  const platform: MappedPlatform | undefined = plat
    ? { id: plat.id, label: plat.label, targetLufs: plat.targetLufs, deadZoneBottomPx: plat.deadZoneBottomPx, canvas: plat.canvas, hint: plat.hint }
    : undefined;

  switch (input.codec) {
    case 'h264':
      return { supported: true, kind: 'video', format: 'mp4', shortSide, fps: input.fps, bitrate, platform };
    case 'webm':
      return { supported: true, kind: 'video', format: 'webm9', shortSide, fps: input.fps, bitrate, platform };
    case 'mkv':
      return { supported: true, kind: 'video', format: 'mkv', shortSide, fps: input.fps, bitrate, platform };
    case 'audio_only': {
      const af = input.audioFormat ?? 'wav';
      if (af !== 'wav') {
        return {
          supported: false,
          motivo: `Áudio ${af.toUpperCase()} ainda não suportado — o motor real exporta WAV (PCM sem perdas).`,
        };
      }
      return { supported: true, kind: 'audio', format: 'wav', shortSide, fps: input.fps, bitrate, platform };
    }
    case 'h265':
    case 'prores': {
      const opt = CODEC_OPTIONS.find((c) => c.id === input.codec);
      return { supported: false, motivo: opt?.motivo ?? 'Codec ainda não suportado pelo pipeline atual.' };
    }
    default:
      return { supported: false, motivo: `Codec “${String((input as { codec?: unknown }).codec)}” desconhecido.` };
  }
}
