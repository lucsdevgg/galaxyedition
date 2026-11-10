/**
 * [t86/P0] A VERDADE DO EXPORT — o app diz o que ele REALMENTE gravou.
 *
 * O dono voltou do campo com um **mp4 indecodificável**. O caminho do
 * export tinha duas maneiras de mentir sobre o próprio arquivo:
 *
 *  1) o fallback de gravação (MediaRecorder) devolvia o contêiner REAL
 *     (webm, quando o navegador não grava mp4) e o chamador SOBRESCREVIA
 *     com o formato PEDIDO — um webm salvo como `.mp4` (não abre em lugar
 *     nenhum: nem o Windows, nem o Premiere, nem o Instagram);
 *
 *  2) o export offline, quando a máquina não tem H.264 (build sem codecs
 *     proprietários — comum no Linux/AppImage), caía no último recurso:
 *     **VP9 dentro de MP4**. O arquivo É um MP4, mas com um vídeo que a
 *     maioria dos editores não decodifica — e o app não dizia nada.
 *
 * A régua daqui: **o nome do arquivo, o contêiner e o codec dizem a
 * verdade** — e, quando o arquivo vai abrir em um só tipo de programa, o
 * app AVISA e ensina a saída segura (WEBM) em vez de entregar um arquivo
 * quebrado em silêncio.
 *
 * Lib PURA (sem DOM): a prova (verify-t86) mede as decisões sem navegador.
 */

export interface ContainerTruthInput {
  /** o formato que o PEDIU (mp4 | webm9 | webm8 | mov | mkv) */
  requested: string;
  /** a extensão REAL do que saiu (o que vai no nome do arquivo) */
  realExt: string;
  /** o mime REAL do que saiu */
  realMime: string;
  /** o codec de vídeo REAL (avc = H.264 · vp9 · vp8) */
  videoCodec?: string;
  /** o codec de áudio REAL (aac | opus | '') */
  audioCodec?: string;
}

export interface ContainerTruth {
  ext: string;
  mime: string;
  /** o que o app DIZ ao dono (vazio = nada a declarar) */
  note: string;
}

/** o H.264 dentro de MP4 é o único par que todo mundo abre */
export function isH264InMp4(videoCodec?: string, ext?: string): boolean {
  const e = String(ext ?? '').toLowerCase();
  const c = String(videoCodec ?? '').toLowerCase();
  return e === 'mp4' && (c === 'avc' || c === 'avc1' || c === 'h264');
}

export function decideContainer(input: ContainerTruthInput): ContainerTruth {
  const requested = String(input.requested ?? 'mp4').toLowerCase();
  const realExt = String(input.realExt ?? '').toLowerCase();
  const realMime = String(input.realMime ?? '');
  const videoCodec = String(input.videoCodec ?? '');
  const audioCodec = String(input.audioCodec ?? '');
  const notes: string[] = [];

  // 1) o contêiner real vence o pedido: um webm não vira mp4 por renomear
  const esperado = requested === 'webm9' || requested === 'webm8' ? 'webm' : requested;
  const ext = realExt || esperado;
  const mime = realMime || (ext === 'mp4' ? 'video/mp4' : ext === 'webm' ? 'video/webm' : `video/${ext}`);
  if (ext !== esperado) {
    notes.push(
      `o navegador gravou ${ext.toUpperCase()} (não ${esperado.toUpperCase()}) — o arquivo foi salvo como .${ext}. ` +
        `Renomear um arquivo não troca o formato: um .${esperado} disfarçado não abre em lugar nenhum.`,
    );
  }

// 2) o MP4 que NÃO é H.264: o MP4 existe, mas a MINORIA dos programas
//    (Windows, Instagram, Adobe, CapCut) NÃO abre — o app precisa dizer.
  if (ext === 'mp4' && videoCodec && !isH264InMp4(videoCodec, ext)) {
    const nome = videoCodec.toUpperCase();
    notes.push(
      `este MP4 saiu com ${nome} dentro (o H.264 não existe nesta máquina) — YouTube, Instagram, CapCut e Adobe ` +
        `NÃO abrem isso. Saída segura: WEBM (VP9), ou exporte de uma máquina com H.264.`,
    );
  }

  // 3) o par que abre em todo mundo: a nota é positiva, mas só se for verdade
  if (notes.length === 0 && isH264InMp4(videoCodec, ext)) {
    const aud = audioCodec ? audioCodec.toUpperCase() : 'sem áudio';
    notes.push(`H.264${audioCodec ? ` + ${audioCodec.toUpperCase()}` : ''} em MP4 (${aud}) — compatível com o editor que o dono usar.`);
  }

  return { ext, mime, note: notes.join(' ') };
}
