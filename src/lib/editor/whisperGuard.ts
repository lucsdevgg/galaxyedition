// GalaxyCut — [r17/t66·d1] Guarda de alucinação do Whisper: o modelo alega, a régua mede.
//
// Lib PURA (molde ctcAlign/harnessTimelineStore): ZERO imports, zero window, zero fetch —
// quem injeta words, limites e blocos de fala medidos é o caller. Aplicada CALLER-SIDE na
// SAÍDA da transcrição (o worker subtitles.ts:255-306 fica intocado).
//
// Os fatos do campo que abriram esta guarda (decreto mvv5yx87ai14w):
//   • 8 palavras com 58.4→61.82s num clipe de 60.1s — 61.82 passou da duração e NADA reclamou.
//   • 3 palavras alucinadas numa narração de 19.2s — o modelo "ouviu" fala onde só havia silêncio.
//
// Por que RMS e não avg_logprob/no_speech_prob: o chunk do pipeline ASR do transformers.js
// NÃO serve esses atributos ao caller (medido na árvore fb12e9c) — a medição honesta
// disponível é a ENERGIA REAL do PCM, que analyzeSilences/wav.ts já medem. A régua da
// casa: conferir-não-confiar — a alegação do modelo perde para a medição do trecho.

/** Palavra com tempos absolutos em SEGUNDOS (a forma que sai do worker/da tool). */
export interface GuardWord {
  w: string;
  s: number;
  e: number;
}

/** Bloco de fala medido por RMS: [start,end) com flag speech (analyzeSilences). */
export interface GuardSpeechBlock {
  start: number;
  end: number;
  speech: boolean;
}

export interface GuardOptions {
  /** Início da janela válida (s). Default 0. */
  startSec?: number;
  /** Fim da janela válida (s). Default +∞ (o caller passa a duração do material). */
  endSec?: number;
  /** Blocos de fala medidos do PCM (opcional — sem eles a regra de mudo não roda). */
  speechBlocks?: GuardSpeechBlock[];
  /** Fração mínima da palavra DENTRO de fala para sobreviver (default 0.5). */
  minSpeechRatio?: number;
  /** Debug ID pro caller nomear a fonte nos logs. */
  sourceLabel?: string;
}

export interface GuardResult {
  /** Words que sobreviveram, clampadas na janela. */
  words: GuardWord[];
  /** Words com fim (ou início) colado no limite da janela. */
  clampedCount: number;
  /** Words que caíram INTEIRAS fora da janela (karaokê fantasma nunca mais). */
  droppedOverflow: number;
  /** Words que caíram por estarem sobre trecho MUDO (sem fala medida). */
  droppedMute: number;
  /** Soma do overflow cru antes do clamp (s) — o tamanho do sintoma. */
  overflowSec: number;
  /** Sintomas nomeados (causas, não adjective). */
  symptoms: string[];
  /** ok = tudo dentro da régua · suspect = notas no summary · reject/no-speech = ok:false na tool. */
  verdict: 'ok' | 'suspect' | 'reject' | 'no-speech';
  /** A nota honesta pronta pro summary da tool. */
  note: string;
}

/** Fração da duração de uma word que cai dentro de trechos COM fala (RMS medido). */
function speechRatio(w: GuardWord, blocks: GuardSpeechBlock[]): number {
  const dur = Math.max(0, w.e - w.s);
  if (dur <= 0) return 0;
  let inside = 0;
  for (const b of blocks) {
    if (!b.speech) continue;
    const lo = Math.max(w.s, b.start);
    const hi = Math.min(w.e, b.end);
    if (hi > lo) inside += hi - lo;
  }
  return inside / dur;
}

/** Detecta repetição idêntica consecutiva — o padrão clássico de alucinação do Whisper
 *  (a "legenda em loop"). Igual por texto normalizado e tempos quase iguais. */
function detectRepetition(words: GuardWord[]): number | null {
  const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  let run = 1;
  let best = 1;
  for (let i = 1; i < words.length; i++) {
    const prev = words[i - 1];
    const cur = words[i];
    const same =
      norm(cur.w) !== '' &&
      norm(cur.w) === norm(prev.w) &&
      Math.abs(cur.s - prev.s) < 1.2 && // mesma vizinhança temporal (loop, não ênfase real)
      Math.abs((cur.e - cur.s) - (prev.e - prev.s)) < 0.35;
    run = same ? run + 1 : 1;
    if (run > best) best = run;
  }
  return best >= 4 ? best : null;
}

/**
 * Aplica a guarda a um lote de words de uma transcrição.
 *
 * Regras (a física, em ordem):
 *  1. Janela: word INTEIRA fora de [startSec, endSec] cai (droppedOverflow);
 *     word cruzando a borda é clampada no limite (clampedCount).
 *  2. Mudo: word com menos de minSpeechRatio da duração dentro de fala MEDIDA cai
 *     (droppedMute). Sem speechBlocks, a regra não roda (honesto: sem medição, sem veto).
 *  3. Sintomas: overflow sistêmico, densidade impossível, repetição em loop, fala sobre
 *     mudo generalizada → veredito suspect/reject/no-speech com a nota que ensina.
 */
export function guardWhisperWords(words: GuardWord[], opts: GuardOptions = {}): GuardResult {
  const start = opts.startSec ?? 0;
  const end = opts.endSec ?? Number.POSITIVE_INFINITY;
  const blocks = opts.speechBlocks ?? null;
  const minRatio = opts.minSpeechRatio ?? 0.5;
  const label = opts.sourceLabel ?? 'transcrição';

  const symptoms: string[] = [];
  let clampedCount = 0;
  let droppedOverflow = 0;
  let droppedMute = 0;
  let overflowSec = 0;

  // --- régua 1: janela (clamp/drop) ---
  const inWindow: GuardWord[] = [];
  for (const w of words) {
    if (w.e <= start || w.s >= end) {
      droppedOverflow++;
      continue; // inteira fora — karaokê fantasma nunca
    }
    let { s, e } = w;
    if (s < start) {
      s = start;
      clampedCount++;
    }
    if (e > end) {
      overflowSec += e - end;
      e = end;
      clampedCount++;
    }
    if (e - s < 0.02) {
      // colapsou no clamp (era só borda) — não sobrevive como caixinha de 20ms
      droppedOverflow++;
      continue;
    }
    inWindow.push({ w: w.w, s: round3(s), e: round3(e) });
  }

  // --- régua 2: mudo (a medição vence a alegação) ---
  let survived: GuardWord[];
  if (blocks && blocks.length) {
    survived = [];
    for (const w of inWindow) {
      if (speechRatio(w, blocks) < minRatio) {
        droppedMute++;
        continue;
      }
      survived.push(w);
    }
  } else {
    survived = inWindow;
  }

  // --- régua 3: sintomas nomeados ---
  const total = words.length;
  const kept = survived.length;

  // sem fala MEDIDA em lugar nenhum + palavras alegadas → o campo das 3 palavras alucinadas
  const hasSpeechMeasured = !blocks || blocks.some((b) => b.speech);
  if (blocks && blocks.length && !hasSpeechMeasured && total > 0 && droppedMute >= total * 0.8) {
    return {
      words: [],
      clampedCount,
      droppedOverflow,
      droppedMute,
      overflowSec: round3(overflowSec),
      symptoms: ['sem fala detectada neste trecho (RMS medido)'],
      verdict: 'no-speech',
      note:
        `Sem fala detectada neste trecho (${label}): o PCM medido é silêncio/respiração abaixo do ` +
        `threshold em toda a janela, e ${total} palavra(s) alegada(s) pelo modelo foram descartadas — ` +
        `a medição real vence a alegação. Se há fala aí, confira o ALVO (target/clip_id) e a trilha do clipe.`,
    };
  }

  const overflowWords = words.filter((w) => w.e > end + 0.001).length;
  if (end !== Number.POSITIVE_INFINITY && overflowWords > total * 0.25 && total > 0) {
    symptoms.push(
      `timestamps além da duração do material em ${overflowWords}/${total} palavras ` +
        `(overflow somado ${round3(overflowSec)}s — o modelo estimou tempo que o áudio não tem)`
    );
  }

  if (kept > 3) {
    const avgDur = survived.reduce((a, w) => a + (w.e - w.s), 0) / kept;
    if (avgDur < 0.12) {
      symptoms.push(
        `densidade impossível: ${kept} palavras com duração média ${avgDur.toFixed(3)}s ` +
          `(menos que o físico de uma sílaba articulada — sinal clássico de alucinação)`
      );
    }
  }

  const rep = detectRepetition(words);
  if (rep) {
    symptoms.push(
      `repetição idêntica: a mesma palavra ${rep}× em sequência com tempos quase iguais ` +
        `(o "loop" de alucinação do Whisper — fala real não se repete assim)`
    );
  }

  if (blocks && blocks.length && droppedMute > 0 && droppedMute >= Math.max(2, total * 0.3)) {
    symptoms.push(
      `${droppedMute}/${total} palavras caíram sobre trechos MUDOS por RMS ` +
        `(o modelo transcreveu silêncio — descartadas com a régua medida)`
    );
  }

  // --- veredito ---
  const hardSymptoms = symptoms.filter((s) => s.startsWith('timestamps além') || s.startsWith('densidade') || s.startsWith('repetição'));
  let verdict: GuardResult['verdict'] = 'ok';
  if (hardSymptoms.length >= 2 || (hardSymptoms.length === 1 && kept === 0 && total > 0)) {
    verdict = 'reject';
  } else if (symptoms.length > 0 || droppedMute > 0 || clampedCount > 2) {
    verdict = 'suspect';
  }

  let note = '';
  if (verdict === 'ok' && clampedCount === 0 && droppedOverflow === 0) {
    note = `${label}: ${kept} palavras dentro da régua (janela ${fmtWin(start, end)}, zero overflow).`;
  } else {
    const parts: string[] = [];
    if (clampedCount > 0) parts.push(`${clampedCount} clampada(s) nos limites da janela`);
    if (droppedOverflow > 0) parts.push(`${droppedOverflow} descartada(s) inteiramente fora da janela`);
    if (droppedMute > 0) parts.push(`${droppedMute} descartada(s) sobre trecho mudo (RMS medido)`);
    if (overflowSec > 0) parts.push(`overflow somado ${round3(overflowSec)}s`);
    note = `${label}: ${kept}/${total} palavras sobreviveram à régua` + (parts.length ? ` — ${parts.join(', ')}` : '') + '.';
    if (symptoms.length) note += ` SINTOMAS: ${symptoms.join(' · ')}.`;
  }

  return {
    words: survived,
    clampedCount,
    droppedOverflow,
    droppedMute,
    overflowSec: round3(overflowSec),
    symptoms,
    verdict,
    note,
  };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function fmtWin(start: number, end: number): string {
  const e = end === Number.POSITIVE_INFINITY ? '∞' : String(round3(end));
  return `${round3(start)}s–${e}s`;
}
