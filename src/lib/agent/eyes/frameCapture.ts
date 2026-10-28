/**
 * GalaxyCut AI — [t64/C2] OS OLHOS DO AGENTE (lib PURA).
 *
 * A t56 deu o RELATÓRIO (severity/address/fix); a t64 dá os OLHOS: o frame do
 * FONTE no tempo T, decodado no MAIN (janela oculta Chromium — os mesmos
 * codecs do preview) e servido como JPEG base64 ≤64KB pra IA EXTERNA ver.
 * O loop de produto: audit → capture → see → fix → re-audit (spec t64 §0).
 *
 * O que vive AQUI (decisão pura, zero Electron/DOM/fs/timers — provável em
 * Node: scripts/verify-t64-olhos-agente.mjs, molde t53/t61):
 * - resolução do alvo: address "clipId@atSec" do relatório t56 | clip_id |
 *   track_index — tempo SEMPRE de TIMELINE (a régua do relatório/preview);
 *   finding de legenda/código resolve pro clipe de VÍDEO ativo sob ele;
 * - a chave de cache (mediaKey estável + tempo quantizado 0,5s + width);
 * - a máquina de rate-limit (janela deslizante 8 decodes/180s);
 * - a escada de qualidade (0,82 → 0,62 → 0,45) e o teto de 64KB;
 * - o envelope do resultado (data LEVE pro LLM interno; base64 SÓ no bulk —
 *   agentRuntime:390 serializa {ok,summary,data} inteiro pro contexto, e o
 *   custo de token fica sob controle por construção, spec §5/d7).
 *
 * O que NÃO vive aqui: o decode (contrato FrameDecoder INJETÁVEL — no app é a
 * janela oculta do main via IPC; na prova é o ffmpeg real), o disco do cache
 * (main), o wiring (toolExecutor C5). Gêmeos citados: os NÚMEROS vivem aqui E
 * no main.js CJS (empacotamento decreta main standalone) — o verify-t64 bloco
 * D prova que os dois lados carregam os MESMOS valores (molde t60/pasta).
 */

/* ------------------------------------------------------------------ */
/* Constantes gêmeas (spec t64 §3/§4/§6 + d1-d10; citadas no main.js)   */
/* ------------------------------------------------------------------ */

/** d1 — largura default e teto (o custo fica sob controle por construção). */
export const CAPTURE_WIDTH_DEFAULT = 640;
export const CAPTURE_WIDTH_MIN = 320;
export const CAPTURE_WIDTH_MAX = 640;

/** d2 — teto do JPEG entregue (base64 ~87k chars; envelope ponte 150k → folga 2×). */
export const CAPTURE_JPEG_MAX_BYTES = 65_536;

/** d3 — escada de qualidade adaptativa; a última tentativa antes do honest-fail. */
export const CAPTURE_QUALITY_LADDER: readonly number[] = [0.82, 0.62, 0.45];

/** d4 — rate-limit: UMA régua no main, janela deslizante (cache HIT não conta). */
export const CAPTURE_RATE_MAX_DECODES = 8;
export const CAPTURE_RATE_WINDOW_MS = 180_000;

/** d5 — quantização do tempo na chave do cache ("tempo arredondado" do decreto). */
export const CAPTURE_TIME_QUANTUM_SEC = 0.5;

/** d6 — LRU do cache em disco (o main varre no boot do handler). */
export const CAPTURE_CACHE_MAX_FILES = 200;
export const CAPTURE_CACHE_MAX_BYTES = 104_857_600; // 100MB

/** d10 — timeout de decode por frame (nada pendura o turno; watchdog t11 de vigia). */
export const CAPTURE_DECODE_TIMEOUT_MS = 12_000;

/* ------------------------------------------------------------------ */
/* Tipos                                                               */
/* ------------------------------------------------------------------ */

/**
 * Clipe como a lib o vê (tipo ESTRUTURAL local, molde QaClip/t56: a lib
 * não importa o toolExecutor — o executor passa TimelineClipLite[], que
 * satisfaz isto por estrutura; provas montam objetos mínimos).
 */
export interface CaptureClip {
  id: string;
  name?: string;
  trackIndex?: number;
  startSec?: number;
  durationSec?: number;
  mediaUrl?: string;
  [k: string]: unknown;
}

/** O que a tool recebe (schema da 58ª — spec §2; required vazio, validação semântica aqui). */
export interface CaptureToolParams {
  address?: string;
  clip_id?: string;
  track_index?: number;
  at_sec?: number;
  width?: number;
}

/** O alvo resolvido (tudo que o executor precisa antes de falar com o main). */
export interface ResolvedCaptureTarget {
  clipId: string;
  clipName: string;
  mediaUrl: string;
  /** Tempo de TIMELINE pedido (a régua do relatório t56 e da preview). */
  atSec: number;
  /** Tempo DENTRO do fonte do clipe (derivado + clamped, spec d12). */
  tFonte: number;
  /** true quando atSec caiu fora do clipe e o tFonte foi clamped (aviso honesto). */
  clamped: boolean;
}

export interface CaptureRefusal {
  ok: false;
  /** Recusa que ENSINA (família t39): o caminho de volta vem no texto. */
  error: string;
}

export type CaptureResolveResult =
  | { ok: true; target: ResolvedCaptureTarget }
  | CaptureRefusal;

/** Contrato do decoder (INJETÁVEL — molde pcmOf/t56): no app, a janela oculta
 * do main via IPC; na prova, o ffmpeg real do ambiente (spec d11). */
export interface FrameDecodeInput {
  localPath: string;
  tFonte: number;
  width: number;
  quality: number;
}
export interface FrameDecodeOutput {
  jpegBase64: string;
  width: number;
  height: number;
}
export type FrameDecoder = (input: FrameDecodeInput) => Promise<FrameDecodeOutput>;

/* ------------------------------------------------------------------ */
/* Address do relatório t56 (spec §7/d8)                               */
/* ------------------------------------------------------------------ */

/** Formata o endereço capturável — UMA função, o finding e a tool falam igual. */
export function qaCaptureAddress(clipId: string, atSec: number): string {
  return `${clipId}@${round2(atSec)}`;
}

/** Parse do endereço "clipId@atSec" (tempos com 2 casas, régua do QaFinding). */
export function parseCaptureAddress(address: string): { clipId: string; atSec: number } | null {
  if (typeof address !== 'string') return null;
  const m = /^([^@\s]+)@(\d+(?:\.\d+)?)$/.exec(address.trim());
  if (m === null) return null;
  const atSec = Number(m[2]);
  if (!Number.isFinite(atSec) || atSec < 0) return null;
  return { clipId: m[1], atSec };
}

/* ------------------------------------------------------------------ */
/* Resolução do alvo (o coração da §2)                                 */
/* ------------------------------------------------------------------ */

/**
 * Régua de "é clipe de vídeo": default estrutural (mediaUrl + faixa de vídeo
 * V1/V2 = trackIndex ≤ 1); o executor INJETA a régua da mediaLibrary (kind)
 * quando disponível — a heurística default serve provas e timelines planas.
 */
export type VideoClipPredicate = (clip: CaptureClip) => boolean;

export function defaultIsVideoClip(clip: CaptureClip): boolean {
  return typeof clip.mediaUrl === 'string' && clip.mediaUrl.length > 0 && (clip.trackIndex ?? 0) <= 1;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clipEnd(clip: CaptureClip): number {
  return (clip.startSec ?? 0) + (clip.durationSec ?? 0);
}

/** O clipe de vídeo ativo em atSec (menor trackIndex com cobertura — V1 ganha). */
export function videoClipUnder(clips: CaptureClip[], atSec: number, isVideo: VideoClipPredicate = defaultIsVideoClip): CaptureClip | null {
  let best: CaptureClip | null = null;
  for (const c of clips) {
    if (!isVideo(c)) continue;
    if ((c.startSec ?? 0) > atSec || clipEnd(c) <= atSec) continue;
    if (best === null || (c.trackIndex ?? 0) < (best.trackIndex ?? 0)) best = c;
  }
  return best;
}

/**
 * Resolve a consulta da tool num alvo com fonte:
 * - address do relatório (clipId@atSec): o clipe do endereço SE for vídeo;
 *   senão (legenda/código — o caso típico dos findings a1/a4/a7) o vídeo
 *   ATIVO em atSec (o fundo que a IA precisa ver);
 * - clip_id + at_sec: o clipe direto;
 * - track_index + at_sec: o clipe daquela faixa cobrindo o tempo;
 * - at_sec sozinho: o vídeo ativo no tempo (capture "olha aqui").
 * tFonte = atSec − startSec, clamped a [0, duração]; clamp SEMPRE avisado.
 */
export function resolveCaptureTarget(
  clips: CaptureClip[],
  params: CaptureToolParams,
  opts: { isVideo?: VideoClipPredicate } = {},
): CaptureResolveResult {
  const isVideo = opts.isVideo ?? defaultIsVideoClip;

  // normaliza a entrada em {refClip?, atSec}
  let refClip: CaptureClip | null = null;
  let atSec: number | null = null;

  if (typeof params.address === 'string' && params.address.trim().length > 0) {
    const parsed = parseCaptureAddress(params.address);
    if (parsed === null) {
      return {
        ok: false,
        error:
          'address inválido — o formato do relatório timeline_audit_visual é "clipId@segundos" (ex: "clip_3@12.34"); copie o capture_address do finding',
      };
    }
    atSec = parsed.atSec;
    refClip = clips.find((c) => c.id === parsed!.clipId) ?? null;
    if (refClip === null) {
      return {
        ok: false,
        error: `o clipe "${parsed.clipId}" do address não existe mais na timeline — re-audite com timeline_audit_visual e use o capture_address fresco`,
      };
    }
  } else if (typeof params.clip_id === 'string' && params.clip_id.length > 0) {
    if (typeof params.at_sec !== 'number' || !Number.isFinite(params.at_sec)) {
      return { ok: false, error: 'com clip_id, at_sec é obrigatório (tempo de TIMELINE em segundos — a régua do relatório e da preview)' };
    }
    atSec = params.at_sec;
    refClip = clips.find((c) => c.id === params.clip_id) ?? null;
    if (refClip === null) {
      return { ok: false, error: `clipe "${params.clip_id}" não existe — leia a timeline com timeline_get_clips ou use o capture_address do relatório t56` };
    }
  } else if (typeof params.track_index === 'number' && Number.isFinite(params.track_index)) {
    if (typeof params.at_sec !== 'number' || !Number.isFinite(params.at_sec)) {
      return { ok: false, error: 'com track_index, at_sec é obrigatório (tempo de TIMELINE em segundos)' };
    }
    atSec = params.at_sec;
    const track = Math.trunc(params.track_index);
    const inTrack = clips
      .filter((c) => (c.trackIndex ?? 0) === track)
      .filter((c) => (c.startSec ?? 0) <= atSec! && clipEnd(c) > atSec!);
    refClip = inTrack.length > 0 ? inTrack[0] : null;
    if (refClip === null) {
      return { ok: false, error: `nenhum clipe na faixa ${track} cobre o tempo ${round2(atSec)}s — o momento está vazio nessa trilha` };
    }
  } else if (typeof params.at_sec === 'number' && Number.isFinite(params.at_sec)) {
    atSec = params.at_sec;
    refClip = videoClipUnder(clips, atSec, isVideo);
    if (refClip === null) {
      return { ok: false, error: `sem clipe de vídeo com fonte cobrindo ${round2(atSec)}s — o momento só tem legenda/código/áudio; capture num tempo com vídeo na timeline` };
    }
  } else {
    return {
      ok: false,
      error:
        'diga O QUE capturar: address ("clipId@seg" do relatório t56), ou clip_id + at_sec, ou track_index + at_sec, ou só at_sec (o vídeo ativo naquele tempo)',
    };
  }

  // o alvo final precisa ter FONTE de vídeo: o clipe referido, ou o vídeo sob o tempo
  let target: CaptureClip | null = refClip;
  if (!isVideo(target)) {
    const under = videoClipUnder(clips, atSec, isVideo);
    if (under === null) {
      return {
        ok: false,
        error: `o clipe "${target.name}" (faixa ${target.trackIndex ?? 0}) não tem fonte de vídeo — e não há vídeo ativo em ${round2(atSec!)}s pra mostrar o fundo; capture um momento com vídeo`,
      };
    }
    target = under;
  }

  // tFonte derivado + clamped (d12) — o clamp é AVISO, nunca silêncio
  const dur = Math.max(0, target.durationSec ?? 0);
  const raw = atSec! - (target.startSec ?? 0);
  const clamped = raw < 0 || raw > dur;
  const tFonte = Math.min(Math.max(raw, 0), Math.max(dur - 0.05, 0));

  return {
    ok: true,
    target: {
      clipId: target.id,
      clipName: target.name ?? target.id,
      mediaUrl: target.mediaUrl!,
      atSec: round2(atSec!),
      tFonte: round2(tFonte),
      clamped,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Chave de cache (spec §4/d5)                                         */
/* ------------------------------------------------------------------ */

/** FNV-1a 32-bit (x2 passadas, seeds distintos → 16 hex chars estáveis). */
function fnv1a(str: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * mediaKey estável do FONTE: sha-lite de localPath|size|mtime — igual entre
 * sessões, diferente quando o arquivo muda (o cache invalida sozinho, honesto).
 */
export function mediaKeyOf(localPath: string, size: number, mtimeMs: number): string {
  const raw = `${localPath}|${size}|${mtimeMs}`;
  return fnv1a(raw, 0x811c9dc5) + fnv1a(raw, 0x9747b28c);
}

/**
 * Nome do arquivo de cache: f<mediaKey>-t<meios-sec>-w<width>.jpg — o tempo
 * quantizado a 0,5s (d5: o frame a ±0,25s é o mesmo julgamento visual).
 */
export function cacheFileName(mediaKey: string, tFonte: number, width: number): string {
  // floor (não round): a janela do bucket é [k·0,5; (k+1)·0,5) — 12,3 e 12,4
  // caem juntas, 12,6 já é o bucket seguinte.
  const halves = Math.max(0, Math.floor(tFonte / CAPTURE_TIME_QUANTUM_SEC));
  return `f${mediaKey}-t${halves}-w${width}.jpg`;
}

/* ------------------------------------------------------------------ */
/* Rate-limit (spec §6/d4 — a régua ÚNICA; gêmea no main)              */
/* ------------------------------------------------------------------ */

export interface FrameBudget {
  /** Timestamps (ms) dos decodes ACEITOS na janela corrente (só DECODES — HIT não conta). */
  decodeTs: number[];
  max: number;
  windowMs: number;
}

export function createFrameBudget(max: number = CAPTURE_RATE_MAX_DECODES, windowMs: number = CAPTURE_RATE_WINDOW_MS): FrameBudget {
  return { decodeTs: [], max, windowMs };
}

/**
 * Tenta consumir um crédito de decode em nowMs. Pura + mutável em closure do
 * dono (main): devolve a decisão e a razão honesta (o erro ENSINA o número e
 * o tempo restante — d4). Hit de cache NUNCA passa por aqui.
 */
export function budgetTry(budget: FrameBudget, nowMs: number): { ok: true; used: number } | { ok: false; used: number; retryInMs: number; error: string } {
  const windowStart = nowMs - budget.windowMs;
  while (budget.decodeTs.length > 0 && budget.decodeTs[0] <= windowStart) budget.decodeTs.shift();
  if (budget.decodeTs.length >= budget.max) {
    const retryInMs = budget.decodeTs[0] + budget.windowMs - nowMs + 1;
    return {
      ok: false,
      used: budget.decodeTs.length,
      retryInMs: Math.max(1, retryInMs),
      error: `teto de ${budget.max} capturas em ${Math.round(budget.windowMs / 1000)}s atingido — faltam ${Math.ceil(Math.max(1, retryInMs) / 1000)}s; priorize os findings severity=erro ou reutilize frames já em cache`,
    };
  }
  budget.decodeTs.push(nowMs);
  return { ok: true, used: budget.decodeTs.length };
}

/* ------------------------------------------------------------------ */
/* Escada de qualidade + teto (spec §3/d2/d3)                          */
/* ------------------------------------------------------------------ */

/** Qualidade da tentativa N (0-based); null = desiste com honest-fail. */
export function qualityForAttempt(attempt: number): number | null {
  if (attempt < 0) return CAPTURE_QUALITY_LADDER[0];
  return attempt < CAPTURE_QUALITY_LADDER.length ? (CAPTURE_QUALITY_LADDER[attempt] as number) : null;
}

/** Bytes reais de um base64 (sem contar o padding — régua do teto). */
export function base64Bytes(b64: string): number {
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

/** O frame cabe no teto? (d2 — o teto é lei; nunca silently-large). */
export function frameFitsTeto(jpegBase64: string): boolean {
  return base64Bytes(jpegBase64) <= CAPTURE_JPEG_MAX_BYTES;
}

/** Clamp de width (d1): [320, 640] — 640 É o teto (custo por construção). */
export function clampWidth(w: unknown): number {
  const n = typeof w === 'number' && Number.isFinite(w) ? Math.round(w) : CAPTURE_WIDTH_DEFAULT;
  return Math.min(CAPTURE_WIDTH_MAX, Math.max(CAPTURE_WIDTH_MIN, n));
}

/* ------------------------------------------------------------------ */
/* Envelope do resultado (spec §2/§5 — data LEVE, base64 SÓ no bulk)    */
/* ------------------------------------------------------------------ */

export interface CaptureFrameInfo {
  mime: string;
  width: number;
  height: number;
  sizeBytes: number;
  jpegBase64: string;
  cached: boolean;
}

/** Monta o outcome da tool: summary pro card/LLM, data leve, bulk pra ponte. */
export function captureOutcome(
  target: ResolvedCaptureTarget,
  fonte: { name: string; localPath: string },
  frame: CaptureFrameInfo,
): { ok: true; summary: string; data: Record<string, unknown>; bulk: { image_base64: string; mime: string } } {
  const clampNote = target.clamped ? ` (tempo clampado ao clipe: ${target.atSec}s de timeline cai fora — mostrado ${target.tFonte}s do fonte)` : '';
  const summary = `Frame capturado: "${target.clipName}" em ${target.atSec}s de timeline (${target.tFonte}s do fonte) — ${frame.width}x${frame.height} JPEG ${frame.sizeBytes}B${frame.cached ? ' (cache)' : ''}${clampNote}. O frame é do FONTE (não da composição) — cruze com o relatório t56 pra julgar a legenda/overlay.`;
  return {
    ok: true,
    summary,
    data: {
      clip_id: target.clipId,
      clip_name: target.clipName,
      at_sec: target.atSec,
      t_fonte: target.tFonte,
      clamped: target.clamped,
      width: frame.width,
      height: frame.height,
      mime: frame.mime,
      size_bytes: frame.sizeBytes,
      cached: frame.cached,
      source: { name: fonte.name, local_path: fonte.localPath },
    },
    bulk: { image_base64: frame.jpegBase64, mime: frame.mime },
  };
}
