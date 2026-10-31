/**
 * GalaxyCut AI — Mídia real no browser/desktop.
 *
 * Responsável por:
 * - Probe de arquivos (duração/dimensões REAIS via elemento <video>/<audio>)
 * - Registro global de Files por objectURL (para análise de áudio no toolExecutor)
 * - Detecção de silêncios com WebAudio (decodeAudioData + janelas RMS)
 */

import React from 'react';
// [t61/inst] instrumento de medida (diagnóstico de import grande)
import { perfBegin } from './perfTrace';

/* ------------------------------------------------------------------ */
/* Tipos                                                               */
/* ------------------------------------------------------------------ */

export type MediaKind = 'video' | 'audio' | 'image' | 'other';

export interface LauncherMediaItem {
  name: string;
  size: number;
  type: string;
  kind: MediaKind;
  /** URL de objeto para reprodução no <video>/<audio> do preview. */
  objectUrl?: string;
  /** Duração REAL em segundos (lida do metadata do arquivo). */
  durationSec?: number;
  width?: number;
  height?: number;
  /** No desktop (Electron), caminho absoluto do arquivo na máquina. */
  localPath?: string;
  /** [t36] etiqueta de direitos de mídia de stock (CC0/CC-BY/CC-BY-NC...) —
  *  derivada do StockItem (derivação viva); o projectContextBuilder mostra
  *  junto do clipe — a IA SABE o que corta. */
  license?: string;
  /** [t36] criador/autor do asset de stock (atribuição CC-BY vive aqui). */
  creator?: string;
  /** [t36] fonte do stock (Openverse, Wikimedia, Internet Archive, Pexels...). */
  stockProvider?: string;
  /** [t78] identidade ESTÁVEL da cópia durável (determinística por deriveDurableId
   *  — a re-cópia do mesmo arquivo é um no-op idempotente no media/ do projeto;
   *  renasce do índice no restore e VIAJA no registro v3 da timeline). */
  durableId?: string;
  /** [t78] onde o arquivo vivia ANTES da cópia durável (proveniência honesta:
   *  o caminho externo original — concessão, disco do dono — preservado no
   *  índice pro registro contar de onde veio). */
  originalPath?: string;
}

/* ------------------------------------------------------------------ */
/* Registro de Files (objectUrl -> File)                               */
/* ------------------------------------------------------------------ */

const fileRegistry = new Map<string, File>();

export function registerMediaFile(objectUrl: string, file: File): void {
  fileRegistry.set(objectUrl, file);
}

export function getRegisteredFile(objectUrl?: string | null): File | undefined {
  if (!objectUrl) return undefined;
  return fileRegistry.get(objectUrl);
}

/* ------------------------------------------------------------------ */
/* Probe de arquivo                                                    */
/* ------------------------------------------------------------------ */

export function kindOfMedia(type: string, name: string): MediaKind {
  const t = (type || '').toLowerCase();
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (t.startsWith('video') || ['mp4', 'mkv', 'webm', 'mov', 'avi'].includes(ext)) return 'video';
  if (t.startsWith('audio') || ['mp3', 'wav', 'aac', 'ogg', 'flac', 'm4a'].includes(ext)) return 'audio';
  if (t.startsWith('image') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'].includes(ext)) return 'image';
  return 'other';
}

/**
 * Lê metadados REAIS de um arquivo de mídia:
 * duração (essencial — sem isso a timeline mentia com "8s" fixos),
 * dimensões e cria o objectURL para reprodução.
 */
export function probeMediaFile(file: File): Promise<LauncherMediaItem> {
  const kind = kindOfMedia(file.type || '', file.name);
  const base: LauncherMediaItem = {
    name: file.name,
    size: file.size,
    type: file.type || file.name.split('.').pop() || 'media',
    kind,
  };

  return new Promise((resolve) => {
    if (kind === 'image' || typeof URL?.createObjectURL !== 'function') {
      // imagens não têm duração; só registra e resolve
      try {
        const objectUrl = URL.createObjectURL(file);
        registerMediaFile(objectUrl, file);
        resolve({ ...base, objectUrl });
      } catch {
        resolve(base);
      }
      return;
    }

    try {
      const objectUrl = URL.createObjectURL(file);
      registerMediaFile(objectUrl, file);

      const el = document.createElement(kind === 'audio' ? 'audio' : 'video');
      el.preload = 'metadata';
      // timeout de segurança: se o codec não for suportado, resolve sem duração
      const timer = window.setTimeout(() => {
        el.src = '';
        resolve({ ...base, objectUrl });
      }, 8000);

      el.onloadedmetadata = () => {
        window.clearTimeout(timer);
        const durationSec = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : undefined;
        const out: LauncherMediaItem = {
          ...base,
          objectUrl,
          durationSec,
        };
        const v = el as HTMLVideoElement;
        if (typeof v.videoWidth === 'number' && v.videoWidth > 0) {
          out.width = v.videoWidth;
          out.height = v.videoHeight;
        }
        resolve(out);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        // arquivo indisponível para preview no browser (ex.: mkv sem codec),
        // mas permanece na biblioteca com duração desconhecida
        resolve({ ...base, objectUrl });
      };
      el.src = objectUrl;
    } catch {
      resolve(base);
    }
  });
}

export async function probeMediaFiles(files: File[]): Promise<LauncherMediaItem[]> {
  // [t61/inst] frente 3 (import grande): o probe é SEQUENCIAL por arquivo —
  // medida de campo pra achar quem come os ~10s do b-roll de 14MB do dono.
  const total = perfBegin('import.probe-batch', `${files.length} arquivo(s)`);
  const out: LauncherMediaItem[] = [];
  for (const f of files) {
    const one = perfBegin('import.probe', `${f.name} ${(f.size / 1024 / 1024).toFixed(1)}MB`);
    out.push(await probeMediaFile(f));
    one.end();
  }
  total.end();
  return out;
}

/* ------------------------------------------------------------------ */
/* Análise de áudio REAL (WebAudio) — detecção de silêncios           */
/* ------------------------------------------------------------------ */

export interface AudioSegment {
  /** início no arquivo original (segundos) */
  start: number;
  /** fim no arquivo original (segundos) */
  end: number;
  /** true = tem fala/áudio; false = silêncio */
  speech: boolean;
}

export interface SilenceAnalysis {
  ok: boolean;
  durationSec: number;
  sampleRate: number;
  segments: AudioSegment[];
  /** tempo total de silêncio detectado (s) */
  totalSilenceSec: number;
  error?: string;
}

/**
 * [r16/A.3] Margem ADAPTATIVA por bloco de silêncio (inspirada no algoritmo do
 * auto-editor, domínio público — src/analyze/audio.nim; escreveu-se TS nosso).
 *
 * A régua do corte vivo: o padding que protege a fala cresce com a PAUSA vizinha
 * (ritmo descontraído → margem folgada; pausa curta/jump-cut → margem apertada),
 * com HISTERESE — nunca abaixo de metade nem acima de 1,5× do padding base.
 * Referência: pausa de 1,5s = escala 1,0 (o padding base); clamp em [0,5, 1,5].
 *
 * Pura e determinística: a prova (verify-r16a3) testa os pontos exatos.
 */
export function adaptivePaddingFor(
  paddingSec: number,
  prevSilenceSec: number | null,
  nextSilenceSec: number | null
): { before: number; after: number } {
  const scale = (pauseSec: number | null): number => {
    if (pauseSec == null) return 1; // borda do arquivo: sem vizinho, o padding base
    return Math.min(1.5, Math.max(0.5, pauseSec / 1.5));
  };
  return {
    before: paddingSec * scale(prevSilenceSec),
    after: paddingSec * scale(nextSilenceSec),
  };
}

/**
 * Decodifica o áudio do File e detecta silêncios com janelas RMS.
 * Roda 100% no cliente (WebAudio) — funciona no browser E no desktop.
 */
export async function analyzeSilences(
  file: File,
  opts: {
    thresholdDb?: number; // ex.: -32 (abaixo disso = silêncio)
    minSilenceSec?: number; // silêncio só conta se durar mais que isso (ex.: 0.35)
    paddingSec?: number; // margem preservada ao redor da fala (ex.: 0.08)
    paddingCurve?: 'fixed' | 'adaptive'; // [r16/A.3] fixed = comportamento histórico (default)
  } = {}
): Promise<SilenceAnalysis> {
  const { thresholdDb = -32, minSilenceSec = 0.35, paddingSec = 0.08, paddingCurve = 'fixed' } = opts;

  try {
    const AudioCtx: typeof AudioContext =
      (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) {
      return { ok: false, durationSec: 0, sampleRate: 0, segments: [], totalSilenceSec: 0, error: 'WebAudio indisponível neste ambiente.' };
    }

    const arrayBuffer = await file.arrayBuffer();
    const ctx = new AudioCtx();
    let audio: AudioBuffer;
    try {
      audio = await ctx.decodeAudioData(arrayBuffer);
    } finally {
      // decodeAudioData faz detach do buffer; fechar ctx depois do decode
    }

    const channels = audio.numberOfChannels;
    const sr = audio.sampleRate;
    const data0 = audio.getChannelData(0);
    const data1 = channels > 1 ? audio.getChannelData(1) : null;

    // janela de análise: 25ms
    const win = Math.max(1, Math.floor(sr * 0.025));
    const thresholdAmp = Math.pow(10, thresholdDb / 20); // dBFS -> amplitude linear

    const windows: boolean[] = []; // true = ativo (acima do threshold)
    for (let i = 0; i < data0.length; i += win) {
      let sum = 0;
      let n = 0;
      const end = Math.min(i + win, data0.length);
      for (let j = i; j < end; j++) {
        const s = data1 ? (data0[j] + data1[j]) / 2 : data0[j];
        sum += s * s;
        n++;
      }
      const rms = Math.sqrt(sum / Math.max(1, n));
      windows.push(rms > thresholdAmp);
    }

    // converte janelas em segmentos contíguos
    const winSec = win / sr;
    const raw: AudioSegment[] = [];
    let curStart = 0;
    let curSpeech = windows[0] ?? false;
    for (let w = 1; w <= windows.length; w++) {
      const wSpeech = windows[w] ?? !curSpeech; // no fim, fecha
      if (w === windows.length || wSpeech !== curSpeech) {
        raw.push({ start: curStart * winSec, end: w * winSec, speech: curSpeech });
        curStart = w;
        curSpeech = wSpeech;
      }
    }

    // merge: silêncios curtos demais viram fala; padding ao redor da fala
    const merged: AudioSegment[] = [];
    for (const seg of raw) {
      const prev = merged[merged.length - 1];
      if (!seg.speech && (seg.end - seg.start) < minSilenceSec && prev) {
        // silêncio curto: engole na fala anterior
        prev.end = seg.end;
      } else if (seg.speech && prev && prev.speech) {
        prev.end = seg.end;
      } else {
        merged.push({ ...seg });
      }
    }

    // aplica padding: fala ganha margem, silêncio encolhe
    // [r16/A.3] 'fixed' = o comportamento histórico (margem igual em toda fala —
    // default da LIB; a tool timeline_remove_silences pede 'adaptive' como default
    // dela, d5: "silêncio adaptativo ON"). 'adaptive' = margem por bloco, cresce
    // com a pausa vizinha (clamp 0,5×–1,5× — adaptivePaddingFor).
    const padded: AudioSegment[] = [];
    for (let i = 0; i < merged.length; i++) {
      const seg = merged[i];
      if (seg.speech) {
        const prevSeg = merged[i - 1];
        const nextSeg = merged[i + 1];
        const { before, after } =
          paddingCurve === 'adaptive'
            ? adaptivePaddingFor(
                paddingSec,
                prevSeg && !prevSeg.speech ? prevSeg.end - prevSeg.start : null,
                nextSeg && !nextSeg.speech ? nextSeg.end - nextSeg.start : null
              )
            : { before: paddingSec, after: paddingSec };
        const start = Math.max(0, seg.start - before);
        const end = Math.min(audio.duration, seg.end + after);
        const prev = padded[padded.length - 1];
        if (prev && prev.speech && start <= prev.end) {
          prev.end = end;
        } else {
          padded.push({ start, end, speech: true });
        }
      } else {
        padded.push({ ...seg });
      }
    }

    const totalSilenceSec = padded.filter((s) => !s.speech).reduce((a, s) => a + (s.end - s.start), 0);

    try { await ctx.close(); } catch { /* noop */ }

    return {
      ok: true,
      durationSec: audio.duration,
      sampleRate: sr,
      segments: padded,
      totalSilenceSec,
    };
  } catch (e: any) {
    return {
      ok: false,
      durationSec: 0,
      sampleRate: 0,
      segments: [],
      totalSilenceSec: 0,
      error: `Falha ao decodificar áudio: ${e?.message || e}`,
    };
  }
}

/* ------------------------------------------------------------------ */
/* Helpers de tempo                                                    */
/* ------------------------------------------------------------------ */

export function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '—';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}
