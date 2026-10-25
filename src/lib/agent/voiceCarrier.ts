/**
 * GalaxyCut AI — [t61/bug4] Régua de PORTADOR DE VOZ — uma verdade só.
 *
 * O BUG (dogfood do dono, v1.5.7, reportado pelo líder): a tool
 * audio_normalize_loudness respondia "Nenhum clipe com voz pra normalizar"
 * na MESMA timeline em que o auto-ducking achava 9 intervalos de fala via
 * VAD NO MESMO clipe (clip_1 = vídeo.mp4). Causa raiz (código, medido):
 * os clipes criados pelo harness a partir da biblioteca NÃO ganham
 * `mediaKind` (AgentHarnessWorkspace cria id/name/track/start/duração/
 * mediaUrl — sem kind), e o clipKindOf os rotula de 'media'. As réguas do
 * normalize/style-DNA testavam `mediaKind === 'video'` — um valor que NUNCA
 * existe nesse caminho: régua morta. O ducking sobrevivia por um salva-vidas
 * extra (`trackIndex <= 1`).
 *
 * A CURA (critério do líder): a régua considera clipes kind 'media' com
 * FONTE de vídeo como portadores de voz — a MESMA fonte de PCM que o
 * ducking usa: o ARQUIVO registrado (fileRegistry), decodificado por
 * kindOfMedia (MIME/ extensão — a mesma função da biblioteca).
 *
 * Lib PURA (Node-safe, zero DOM): só lê o registry em memória.
 */

import { getRegisteredFile, kindOfMedia } from './mediaFile';

/** Mínimo estrutural que a régua precisa — aceita TimelineClipLite e
 * TimelineClipItem (duck-typed: nunca importa o dono do tipo de volta). */
export interface VoiceCarrierClipLike {
  id?: string;
  name?: string | null;
  mediaUrl?: string | null;
  mediaKind?: string | null;
  trackIndex?: number;
}

/** true p/ clipe de trilha/SFX (poupado da régua de voz pelo nome,
 * convenção da casa: prefixos music_* e sfx_* — o SFX nasce como clipe de áudio). */
export function isMusicOrSfxName(name: string | null | undefined): boolean {
  const n = String(name ?? '');
  return n.startsWith('music_') || n.startsWith('sfx_');
}

/**
 * O clipe carrega voz (candidato a normalize/LUFS/VAD)? DECIDE PELA FONTE:
 * 1. `mediaKind === 'video'` (b-roll t39, kind explícito) → portador.
 * 2. `mediaKind === 'image'` → NUNCA (imagem não tem PCM).
 * 3. `mediaKind === 'audio'` → portador se NÃO é trilha/SFX pelo nome.
 * 4. SEM mediaKind (clipe da biblioteca do harness — o caso do bug) → olha o
 *    ARQUIVO registrado: kindOfMedia(File.type, File.name) === 'video' ou
 *    'audio'-não-trilha decide. Sem arquivo em memória → false honesto (o
 *    caller já recusa "sem arquivo em memória" por conta própria).
 */
export function isVoiceCarrierClip(c: VoiceCarrierClipLike): boolean {
  if (!c.mediaUrl) return false;
  if (c.mediaKind === 'video') return true; // b-roll t39 explícito
  if (c.mediaKind === 'image') return false; // imagem nunca tem voz
  if (c.mediaKind === 'audio') return !isMusicOrSfxName(c.name); // voz-over / SFX pelo nome
  // sem mediaKind (o caminho do harness) — a FONTE decide (mesma do ducking):
  const f = getRegisteredFile(c.mediaUrl);
  if (!f) return false;
  const fileKind = kindOfMedia(f.type, f.name);
  if (fileKind === 'video') return true; // vídeo.mp4 sem kind: o caso do clip_1
  if (fileKind === 'audio') return !isMusicOrSfxName(c.name); // voz-over importado sem kind
  return false; // imagem/other: sem PCM de voz
}
