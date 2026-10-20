"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_BITRATE_MBPS = exports.RESOLUTION_SHORT_SIDE = exports.CODEC_OPTIONS = exports.SUPPORTED_FPS = void 0;
exports.mapExportPreset = mapExportPreset;
/* ------------------------------------------------------------------ */
/* Catálogos honestos — a UI renderiza DESTES, sem duplicar string     */
/* ------------------------------------------------------------------ */
/** FPS que o motor renderiza de verdade. */
exports.SUPPORTED_FPS = [24, 30, 60];
/**
 * Codecs da UI — UMA fonte de verdade com a lib. Os não suportados ficam
 * declarados aqui com motivo (anunciar o limite, não esconder).
 */
exports.CODEC_OPTIONS = [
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
exports.RESOLUTION_SHORT_SIDE = {
    '8k': 4320,
    '4k': 2160,
    '2k': 1440,
    '1080p': 1080,
    '720p': 720,
    '480p': 480,
};
/** Bitrate default honesto (25 Mbps) quando a UI não expõe controle. */
exports.DEFAULT_BITRATE_MBPS = 25;
/**
 * Mapeia um preset da UI para as opções do motor. Toda entrada fora do
 * que o pipeline REAL suporta volta como honest-fail com motivo — nunca
 * um "sucesso" silencioso com valores trocados por baixo do pano.
 */
function mapExportPreset(input) {
    const shortSide = exports.RESOLUTION_SHORT_SIDE[input.resolution];
    if (shortSide === undefined) {
        return {
            supported: false,
            motivo: `Resolução “${input.resolution}” ainda não suportada pelo pipeline atual — qualidades reais: 8K, 4K, 2K, 1080p, 720p e 480p.`,
        };
    }
    if (!exports.SUPPORTED_FPS.includes(input.fps)) {
        return {
            supported: false,
            motivo: `${input.fps} fps fora do suportado — o motor renderiza a 24, 30 ou 60 fps reais.`,
        };
    }
    const bitrate = Math.round((input.bitrateMbps ?? exports.DEFAULT_BITRATE_MBPS) * 1000000);
    switch (input.codec) {
        case 'h264':
            return { supported: true, kind: 'video', format: 'mp4', shortSide, fps: input.fps, bitrate };
        case 'webm':
            return { supported: true, kind: 'video', format: 'webm9', shortSide, fps: input.fps, bitrate };
        case 'mkv':
            return { supported: true, kind: 'video', format: 'mkv', shortSide, fps: input.fps, bitrate };
        case 'audio_only': {
            const af = input.audioFormat ?? 'wav';
            if (af !== 'wav') {
                return {
                    supported: false,
                    motivo: `Áudio ${af.toUpperCase()} ainda não suportado — o motor real exporta WAV (PCM sem perdas).`,
                };
            }
            return { supported: true, kind: 'audio', format: 'wav', shortSide, fps: input.fps, bitrate };
        }
        case 'h265':
        case 'prores': {
            const opt = exports.CODEC_OPTIONS.find((c) => c.id === input.codec);
            return { supported: false, motivo: opt?.motivo ?? 'Codec ainda não suportado pelo pipeline atual.' };
        }
        default:
            return { supported: false, motivo: `Codec “${String(input.codec)}” desconhecido.` };
    }
}
