/**
 * GalaxyCut AI — [t70] A PRÉVIA CANTA: motor de áudio da prévia do harness.
 *
 * O campo provou (A2/t69 onda 2, veredito -P5DzB4TxZUj4029q7): o
 * AgentHarnessWorkspace tinha UM único .play() — o <video> do clipe V1. Voz,
 * música e SFX nunca tocaram; o dono "não conseguia ouvir NENHUM som do app"
 * sem exportar. Esta lib espelha a física que o editor real provou
 * (playback.ts — syncMedia/updateAudio) no mundo do harness:
 *
 *   - pool de <audio> POR CLIPE (decreto R18: "<audio> por clipe"; nasce com
 *     o clipe, morre com ele — preload="auto" é o lookahead que nunca falta);
 *   - tempo: expected = (t − startSec) × speed · playbackRate = clamp(speed)
 *     · drift > 0.6 seek duro · > 0.08 micro-ajuste ×0.98/1.02 · < 0.03
 *     nominal (as MESMAS constantes do playback.ts — uma verdade só);
 *   - ganho t48: (volume ?? 1) × envelope de ducking (buildClipEnvelope/
 *     evalGainPoints — a MESMA lib do export: preview≡export por construção)
 *     aplicado pela MESMA cadeia WebAudio do editor (audioEngine), com
 *     track.muted e o mute mestre da UI zerando;
 *   - o <video> montado pelo React é ADOTADO (vínculo videoClipId): entra na
 *     mesma dança de tempo/rate/drift e ganho — o volume REAL do clipe de
 *     vídeo manda nele também.
 *
 * Diferenças do editor DECLARADAS por causa (spec docs/spec-t70-previa-canta.md §1):
 *   - inPoint REAL (t90): o clipe carrega o trecho da fonte; splits/trims
 *     não voltam ao zero do arquivo;
 *   - clipe sem mídia na biblioteca NÃO canta (espelho do warning honesto do
 *     export — o kind vem da VERDADE da biblioteca, nunca do palpite do clipe);
 *   - clipes de código (tsxCode/code) e legenda são mudos por natureza
 *     (a ponte os emite volume 0/muted — espelho);
 *   - guarda el.ended: no harness durationSec é a duração do ARQUIVO
 *     (clipDurationFor) — com speed > 1 o arquivo acaba antes do fim do
 *     clipe; sem a guarda o play() em elemento ended reinicia o arquivo do
 *     zero em loop. ended → pausa sem re-play; o relógio segue.
 *
 * SSR/Node-safe: nenhum método toca em `document` sem guarda (os verifies
 * irmãos importam libs do editor em Node puro — molde da casa).
 */
"use client";

import { audioEngine } from "./audio";
import { buildClipEnvelope, evalGainPoints, type GainPoint } from "../agent/audioTools";
import type { HarnessClip } from "./harnessExportBridge";
import type { HarnessTrackDef } from "../agent/autonomiaGuard";

/** Kind pela verdade da BIBLIOTECA (objectUrl → kind) — o MESMO critério do
 * buildEditorState (item.kind 'image'→image · 'audio'→audio · resto→video,
 * inclusive o legado 'other'). */
export type PreviewMediaKind = "video" | "image" | "audio";

export interface HarnessPreviewState {
  /** a timeline REAL — o que a IA montou (o motor canta o que o export vê) */
  clips: readonly HarnessClip[];
  /** a lista viva de faixas da t67 (muted/hidden da barra) */
  tracks: readonly HarnessTrackDef[];
  /** objectUrl → kind pela biblioteca (a mesma verdade da ponte t32) */
  mediaKinds: ReadonlyMap<string, PreviewMediaKind>;
  /** o mute da UI — mute MESTRE da prévia (ganho 0 + elemento mudo) */
  masterMuted: boolean;
  /** o <video> montado pelo React (ou null) */
  videoEl: HTMLVideoElement | null;
  /** o clipe que o <video> serve (activeVideoClip?.id) */
  videoClipId: string | null;
}

/** Clipe de código (motion graphic) — mudo por natureza (ponte: volume 0). */
function isCodeClip(c: HarnessClip): boolean {
  return !!c.tsxCode || !!c.code;
}

/** Clipe de legenda — mudo por natureza (ponte: Clip text sem áudio). */
function isCaptionClip(c: HarnessClip): boolean {
  return c.isCaption === true || (!!c.text && !c.mediaUrl && !c.tsxCode);
}

/** Faixa do clipe na lista viva (null quando o índice não existe — espelho
 * do buildEditorState: clipe em faixa desconhecida vira warning e NÃO
 * exporta; a prévia não canta o que o export não leva). */
function trackDefFor(c: HarnessClip, tracks: readonly HarnessTrackDef[]): HarnessTrackDef | null {
  return Number.isInteger(c.trackIndex) && c.trackIndex >= 0 && c.trackIndex < tracks.length
    ? tracks[c.trackIndex]
    : null;
}

/**
 * O clipe PORTA SOM? Espelho exato da ponte (buildEditorState + toEditorClip):
 * tem mídia na biblioteca, kind ≠ image, não é código/legenda. O clipe do
 * <video> adotado também porta som — o seu elemento é o <video> (o pool não
 * cria um <audio> gêmeo para ele).
 */
export function clipBearsSound(
  c: HarnessClip,
  s: HarnessPreviewState,
): { bears: boolean; kind: PreviewMediaKind | null } {
  if (!c.mediaUrl) return { bears: false, kind: null };
  if (isCodeClip(c) || isCaptionClip(c)) return { bears: false, kind: null };
  const kind = s.mediaKinds.get(c.mediaUrl);
  if (!kind) return { bears: false, kind: null }; // sem biblioteca: o export avisa, a prévia cala
  if (kind === "image") return { bears: false, kind };
  return { bears: true, kind };
}

/** Janela ativa do playback.ts (syncMedia): ±0.05s de tolerância de borda. */
function isActiveAt(c: HarnessClip, t: number): boolean {
  return c.startSec <= t + 0.05 && c.startSec + c.durationSec > t - 0.05;
}

/** Rate útil do clipe (clamp do playback.ts — 0.0625..16). */
function speedOf(c: HarnessClip): number {
  return Math.max(0.0625, Math.min(16, c.speed && c.speed > 0 ? c.speed : 1));
}

/** Tempo no ARQUIVO que corresponde a t na timeline ([t90] com o offset da
 *  fonte: `inPoint + (t − startSec) × speed` — a MESMA fórmula do playback
 *  e do exportEngine). */
function expectedFileTime(c: HarnessClip, t: number): number {
  const inPoint = Number.isFinite(c.inPoint) && (c.inPoint as number) > 0 ? (c.inPoint as number) : 0;
  return inPoint + (t - c.startSec) * speedOf(c);
}

export class HarnessPreviewEngine {
  /** pool: clipId → <audio> (um por clipe; nasce no syncPool, morre junto) */
  private pool = new Map<string, HTMLAudioElement>();
  /** último elemento anexado ao audioEngine por clipe (troca de elemento do
   * <video> adotado → re-attach; molde lastAttach do playback.ts) */
  private lastAttach = new Map<string, HTMLMediaElement>();
  /** [t48] cache do polígono de ducking por clipe — rebuild só quando o spec
   * muda (molde duckEnvelopeCache do playback.ts, keyed por clipId) */
  private envCache = new Map<string, { spec: string; pts: GainPoint[] }>();
  private disposed = false;

  /* ------------------------------------------------------------------ */
  /* Estado (o caller espelha por ref — o relógio mestre lê fresco)      */
  /* ------------------------------------------------------------------ */

  private envelopeOf(c: HarnessClip): GainPoint[] | null {
    if (!c.ducking?.intervals?.length) return null;
    const spec = JSON.stringify(c.ducking);
    let entry = this.envCache.get(c.id);
    if (!entry || entry.spec !== spec) {
      entry = {
        spec,
        pts: buildClipEnvelope({
          startSec: c.startSec,
          durationSec: c.durationSec,
          ducking: c.ducking,
        }),
      };
      this.envCache.set(c.id, entry);
    }
    return entry.pts;
  }

  /** O elemento que serve este clipe AGORA: o <video> adotado quando é o
   * clipe dele; senão o <audio> do pool (criado sob demanda). */
  private elementFor(c: HarnessClip, s: HarnessPreviewState, create: boolean): HTMLMediaElement | null {
    if (s.videoClipId === c.id) return s.videoEl;
    let el = this.pool.get(c.id);
    if (!el && create && typeof document !== "undefined") {
      el = document.createElement("audio");
      el.src = c.mediaUrl!;
      el.preload = "auto";
      this.pool.set(c.id, el);
    }
    return el ?? null;
  }

  /** Pool vivo: derruba <audio> de clipe que saiu da timeline (molde
   * syncPool do playback.ts: pause + src removido + chave solta). */
  private syncPool(s: HarnessPreviewState): void {
    if (this.disposed || typeof document === "undefined") return;
    const live = new Set<string>();
    for (const c of s.clips) {
      if (s.videoClipId === c.id) continue; // servido pelo <video> adotado
      const { bears } = clipBearsSound(c, s);
      if (bears) live.add(c.id);
    }
    for (const [clipId, el] of this.pool) {
      if (live.has(clipId)) continue;
      el.pause();
      el.removeAttribute("src");
      this.pool.delete(clipId);
      this.lastAttach.delete(clipId);
      this.envCache.delete(clipId);
      audioEngine.dropClip(clipId);
    }
  }

  /* ------------------------------------------------------------------ */
  /* O coração: syncMedia + updateAudio fundidos (chamado a cada frame)  */
  /* ------------------------------------------------------------------ */

  sync(t: number, playing: boolean, s: HarnessPreviewState): void {
    if (this.disposed) return;
    this.syncPool(s);
    for (const c of s.clips) {
      const track = trackDefFor(c, s.tracks);
      // faixa desconhecida: o export avisa e não leva — a prévia cala (espelho)
      if (!track) continue;
      const { bears } = clipBearsSound(c, s);
      if (!bears) continue;
      const el = this.elementFor(c, s, true);
      if (!el) continue;
      const active = isActiveAt(c, t);
      this.syncElementTime(el, c, t, playing, active);
      if (active) this.applyGain(c, el, t, track.muted === true, s.masterMuted);
      // masterMuted no elemento (o caminho que funciona mesmo sem WebAudio)
      el.muted = s.masterMuted;
    }
  }

  /** A física de tempo do playback.ts (syncMedia), por clipe. */
  private syncElementTime(
    el: HTMLMediaElement,
    c: HarnessClip,
    t: number,
    playing: boolean,
    active: boolean,
  ): void {
    const expected = expectedFileTime(c, t);
    const targetSpeed = speedOf(c);
    if (!active) {
      // molde updateAudio: passou do fim (+0.1) → pausa forçada
      if (!el.paused) el.pause();
      return;
    }
    // [t70] guarda ended (causa na spec §1): speed > 1 consome o arquivo
    // antes do fim do clipe — o arquivo acabou, a timeline não.
    if (el.ended) {
      if (!el.paused) el.pause();
      return;
    }
    if (playing) {
      if (el.paused) {
        if (Math.abs(el.currentTime - expected) > 0.03) {
          try {
            el.currentTime = expected;
          } catch {
            /* noop — seek pode falhar antes do metadata */
          }
        }
        if (el.playbackRate !== targetSpeed) el.playbackRate = targetSpeed;
        void el.play().catch(() => undefined);
      } else {
        const drift = el.currentTime - expected;
        if (Math.abs(drift) > 0.6 && !el.seeking) {
          try {
            el.currentTime = expected;
          } catch {
            /* noop */
          }
          if (el.playbackRate !== targetSpeed) el.playbackRate = targetSpeed;
        } else if (Math.abs(drift) > 0.08) {
          // micro-ajuste suave com histerese (molde playback.ts)
          const rateAdjust = drift > 0 ? 0.98 : 1.02;
          const newRate = Math.max(0.0625, Math.min(16, targetSpeed * rateAdjust));
          if (Math.abs(el.playbackRate - newRate) > 0.005) el.playbackRate = newRate;
        } else if (Math.abs(drift) < 0.03 && el.playbackRate !== targetSpeed) {
          el.playbackRate = targetSpeed;
        }
      }
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - expected) > 0.02) {
        try {
          el.currentTime = expected;
        } catch {
          /* noop */
        }
      }
    }
  }

  /** O ganho t48 do playback.ts (updateAudio): track muted/master → 0;
   * senão volume × envelope de ducking (a MESMA lib do export). */
  private applyGain(
    c: HarnessClip,
    el: HTMLMediaElement,
    t: number,
    trackMuted: boolean,
    masterMuted: boolean,
  ): void {
    const key = c.id;
    if (this.lastAttach.get(key) !== el) {
      audioEngine.dropClip(key);
      audioEngine.attach(key, el);
      this.lastAttach.set(key, el);
    }
    const duckPts = this.envelopeOf(c);
    const eff = trackMuted || masterMuted
      ? 0
      : duckPts
        ? Math.max(0, c.volume ?? 1) * evalGainPoints(duckPts, t - c.startSec)
        : Math.max(0, c.volume ?? 1);
    audioEngine.update(key, { gain: eff, enhance: false });
  }

  /* ------------------------------------------------------------------ */
  /* Relógio mestre: o líder que trava o relógio no hardware de som     */
  /* ------------------------------------------------------------------ */

  /**
   * O tempo do PRIMEIRO elemento ativo tocando não-seekando (molde
   * leaderTime do playback.ts): playhead aceito se |elT − t| < 0.5.
   * O caller usa para drift do relógio (salto > 0.25 · suave > 0.015).
   */
  leaderTime(t: number, s: HarnessPreviewState): number | null {
    for (const c of s.clips) {
      const { bears } = clipBearsSound(c, s);
      if (!bears) continue;
      const el = this.elementFor(c, s, false);
      if (!el) continue; // elementFor só devolve <audio>/<video> — imagem não porta som
      if (el.paused || el.seeking || el.ended) continue;
      if (!isActiveAt(c, t)) continue;
      const inPoint = Number.isFinite(c.inPoint) && (c.inPoint as number) > 0 ? (c.inPoint as number) : 0;
      const elT = c.startSec + (el.currentTime - inPoint) / speedOf(c);
      if (Number.isFinite(elT) && Math.abs(elT - t) < 0.5) return elT;
    }
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Controles (molde play/pause/seek do playback.ts)                    */
  /* ------------------------------------------------------------------ */

  /** play(): o unlock do WebAudio acontece NO GESTO do usuário (molde
   * play() do playback.ts — ensureContext antes de qualquer som). */
  play(t: number, s: HarnessPreviewState): void {
    audioEngine.ensureContext();
    this.sync(t, true, s);
  }

  /** pause(): pausa TUDO que está tocando (molde pause do playback.ts) — o
   * <video> adotado incluso quando o estado vem (ele é um elemento do motor
   * como qualquer outro do pool). */
  pauseAll(s?: HarnessPreviewState): void {
    for (const el of this.pool.values()) {
      if (!el.paused) el.pause();
    }
    const v = s?.videoEl;
    if (v && !v.paused) v.pause();
  }

  /** seek(): reposiciona os ativos (molde seek do playback.ts — depois o
   * sync do frame seguinte enforce o estado de play). */
  seek(t: number, s: HarnessPreviewState): void {
    for (const c of s.clips) {
      const { bears } = clipBearsSound(c, s);
      if (!bears) continue;
      const el = this.elementFor(c, s, true);
      if (!el) continue;
      if (!isActiveAt(c, t)) continue;
      try {
        el.currentTime = expectedFileTime(c, t);
      } catch {
        /* noop — seek pode falhar antes do metadata */
      }
    }
  }

  /** dispose(): o motor morre com o workspace (molde dispose do editor). */
  dispose(): void {
    this.disposed = true;
    this.pauseAll();
    for (const el of this.pool.values()) el.removeAttribute("src");
    for (const key of this.pool.keys()) audioEngine.dropClip(key);
    for (const key of this.lastAttach.keys()) audioEngine.dropClip(key);
    this.pool.clear();
    this.lastAttach.clear();
    this.envCache.clear();
  }
}
