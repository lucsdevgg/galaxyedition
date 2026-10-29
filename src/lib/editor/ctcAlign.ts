// GalaxyCut — [r16/A.1] Forced alignment CTC: tempos POR PALAVRA exatos.
//
// Lib PURA (molde harnessTimelineStore/pastaGuard): ZERO imports, zero window, zero
// fetch — quem injeta logits/vocab/relógio é o caller. Algoritmo adaptado do
// torchaudio.functional.forced_align (Liu et al.) conforme aplicado pelo WhisperX
// (alignment.py, BSD-2-Clause © 2024 Max Bain — ver NOTICE.md na raiz). A
// diferença do Whisper estimado (return_timestamps:'word' do worker, subtitles.ts:282):
// aqui a TRANSCRIÇÃO JÁ EXISTE (Whisper) e o CTC alinha cada caractere dela ao
// áudio pelos logits por frame de 20 ms — o substrato exato do WhisperX, sem
// runtime novo (a mesma lib @huggingface/transformers do CDN entrega os logits).
//
// Contrato de uso (o worker de legendas chama isto — ver subtitles.ts):
//   1) pcm 16k mono → modelo wav2vec2 CTC PT (capability opcional ctc_align_pt) → logits [T,V]
//   2) tokenizeCtc(transcrição, vocab) → palavras + tokens
//   3) forcedAlignCtc(logits, tokens, blankId) → frames por token
//   4) alignWords(...) → {word,start,end} POR PALAVRA (tempos em s, base do frame de 20ms)

/** Vocabulário CTC: caractere → id (ex.: vocab.json do wav2vec2, '<pad>' = blank). */
export type CtcVocab = Record<string, number>;

/** Uma palavra alinhada. start/end em SEGUNDOS (frame base × 0.02). */
export interface AlignedWord {
  word: string;
  start: number;
  end: number;
}

/** Tokeniza uma palavra: chars minúsculos presentes no vocab (acentos PT entram,
 *  pontuação/lixo caem fora). Retorna null se NADA sobreviver (palavra viva só
 *  de pontuação não alinha — o caller pula com nota honesta). */
export function tokenizeWord(word: string, vocab: CtcVocab): number[] | null {
  const out: number[] = [];
  for (const raw of word) {
    const id = vocab[raw.toLowerCase()];
    if (id !== undefined) out.push(id); // pontuação/dígitos fora do vocab caem sozinhos
  }
  return out.length ? out : null;
}

/** Tokeniza a transcrição inteira em palavras + stream de tokens com separador.
 *  O separador '|' (id do vocab — wav2vec2 usa '|' como espaço) ancora a ordem
 *  das palavras e absorve os frames de pausa entre elas. */
export function tokenizeTranscript(
  transcript: string,
  vocab: CtcVocab
): { words: string[]; tokens: number[]; wordTokenSpans: Array<[number, number]> } {
  const sep = vocab["|"];
  const words: string[] = [];
  const tokens: number[] = [];
  const wordTokenSpans: Array<[number, number]> = [];
  if (sep === undefined) {
    // vocab sem separador (não deveria acontecer no wav2vec2) — sem âncora de pausa
    for (const w of transcript.split(/\s+/)) {
      const ids = tokenizeWord(w, vocab);
      if (!ids) continue;
      const from = tokens.length;
      tokens.push(...ids);
      words.push(w);
      wordTokenSpans.push([from, tokens.length]);
    }
    return { words, tokens, wordTokenSpans };
  }
  for (const w of transcript.split(/\s+/)) {
    const ids = tokenizeWord(w, vocab);
    if (!ids) continue;
    const from = tokens.length;
    tokens.push(...ids);
    tokens.push(sep); // separador DEPOIS de cada palavra (fecha a palavra e liga a próxima)
    words.push(w);
    wordTokenSpans.push([from, tokens.length - 1]); // sem contar o separador
  }
  return { words, tokens, wordTokenSpans };
}

/** log-softmax in-place por frame: logits [T×V] (linear, como o ONNX entrega) →
 *  log-probs [T×V] numa Float32Array nova. Pura: não toca no input. */
export function logProbsFromLogits(logits: Float32Array, T: number, V: number): Float32Array {
  const out = new Float32Array(T * V);
  for (let t = 0; t < T; t++) {
    const base = t * V;
    let max = -Infinity;
    for (let v = 0; v < V; v++) {
      const x = logits[base + v];
      if (x > max) max = x;
    }
    let sum = 0;
    for (let v = 0; v < V; v++) sum += Math.exp(logits[base + v] - max);
    const logSum = max + Math.log(sum);
    for (let v = 0; v < V; v++) out[base + v] = logits[base + v] - logSum;
  }
  return out;
}

/** Resultado bruto do DP: frame inicial e final (inclusivo) por TOKEN. */
export interface TokenFrames {
  starts: Int32Array;
  ends: Int32Array;
}

/**
 * Forced alignment CTC (Viterbi) — a peça central, adaptada do
 * torchaudio.functional.forced_align / WhisperX alignment.py.
 *
 * Estados = sequência expandida [b, l1, b, l2, b, ..., lK, b] (2K+1 estados, b =
 * blank). Em cada frame o caminho pode: ficar no estado (stay), avançar UM passo
 * (advance) ou PULAR o blank entre dois tokens DISTINTOS (skip: s-2 → s, válido
 * só quando z[s-1] é blank e z[s] ≠ z[s-2] — tokens idênticos EXIGEM o blank, a
 * regra do CTC). O skip remove o atraso sistemático de 1 frame no onset de cada
 * palavra (medido no G0: sem ele, toda palavra nascia 1 frame tarde porque o
 * estado blank antes do 1º char obrigava um frame de permanência). O score em
 * (t, s) é logp[t][z[s]] + melhor dos moves. Backtrace da melhor célula final
 * → frames por estado → cada token não-blank tem [startF, endF] contíguos.
 *
 * @param logp log-probs [T×V] (logProbsFromLogits)
 * @param tokens ids dos tokens a alinhar (sem blanks — o DP os insere)
 * @param blankId id do blank do vocab (wav2vec2: 0, o '<pad>')
 * @param V largura do vocab (para indexar logp)
 */
export function forcedAlignCtc(
  logp: Float32Array,
  tokens: number[],
  blankId: number,
  V: number
): TokenFrames {
  const T = logp.length / V;
  const K = tokens.length;
  const S = 2 * K + 1; // estados expandidos
  const NEG = -1e30; // "menos infinito" numérico estável

  // estado s → token id: z[0]=blank, z[2k-1]=tokens[k-1], z[2k]=blank
  const z = new Int32Array(S);
  for (let s = 0; s < S; s++) z[s] = s % 2 === 0 ? blankId : tokens[(s - 1) >> 1];

  const alpha = new Float32Array(S);
  const alphaPrev = new Float32Array(S);
  // backpointer: 1 = stay, 0 = advance (s-1), 3 = skip (s-2), 2 = origem (frame 0)
  const back = new Uint8Array(T * S);

  // frame 0: pode nascer no blank (s=0) ou já no 1º token (s=1)
  alphaPrev.fill(NEG);
  alphaPrev[0] = logp[z[0]];
  if (S > 1) alphaPrev[1] = logp[z[1]];
  back[0] = 2;
  if (S > 1) back[1] = 2; // origem também aqui — o backtrace PARA no frame 0

  for (let t = 1; t < T; t++) {
    const lbase = t * V;
    for (let s = 0; s < S; s++) {
      const stay = alphaPrev[s];
      const adv = s > 0 ? alphaPrev[s - 1] : NEG;
      // skip: pula o blank entre tokens DISTINTOS (s-2 → s); tokens idênticos
      // exigem o blank (regra CTC) e nunca pulam
      let skip = NEG;
      if (s >= 2 && z[s - 1] === blankId && z[s] !== blankId && z[s] !== z[s - 2]) {
        skip = alphaPrev[s - 2];
      }
      let best = stay;
      let b = 1;
      if (adv > best) {
        best = adv;
        b = 0;
      }
      if (skip > best) {
        best = skip;
        b = 3;
      }
      alpha[s] = best + logp[lbase + z[s]];
      back[t * S + s] = b;
    }
    alphaPrev.set(alpha);
  }

  // melhor estado final: os dois últimos (K>0) — backtrace
  let sBest = S - 1;
  if (K > 0 && alphaPrev[S - 2] > alphaPrev[S - 1]) sBest = S - 2;
  const starts = new Int32Array(K).fill(-1);
  const ends = new Int32Array(K).fill(-1);
  let s = sBest;
  for (let t = T - 1; t >= 0; t--) {
    const tokIdx = (s - 1) >> 1; // s ímpar = token
    if (s % 2 === 1) {
      if (ends[tokIdx] === -1) ends[tokIdx] = t;
      starts[tokIdx] = t;
    }
    const b = back[t * S + s];
    if (b === 2) break; // origem no frame 0
    if (b === 0) s -= 1;
    else if (b === 3) s -= 2;
    // b === 1: fica no mesmo estado
  }
  return { starts, ends };
}

/**
 * Alinha a transcrição ao áudio e devolve tempos POR PALAVRA.
 *
 * @param logits logits CTC [T×V] (o ONNX entrega linear; o softmax é aqui)
 * @param V largura do vocab
 * @param blankId id do blank (wav2vec2: 0)
 * @param vocab char → id (vocab.json do modelo)
 * @param transcript texto a alinhar (a transcrição do Whisper do MESMO áudio)
 * @param frameSec duração do frame em s (wav2vec2 large: 20ms = 0.02)
 */
export function alignWords(
  logits: Float32Array,
  V: number,
  blankId: number,
  vocab: CtcVocab,
  transcript: string,
  frameSec = 0.02
): AlignedWord[] {
  const T = logits.length / V;
  const { words, tokens, wordTokenSpans } = tokenizeTranscript(transcript, vocab);
  if (!tokens.length || T === 0) return [];
  const logp = logProbsFromLogits(logits, T, V);
  const { starts, ends } = forcedAlignCtc(logp, tokens, blankId, V);

  const out: AlignedWord[] = [];
  for (let i = 0; i < words.length; i++) {
    const [from, to] = wordTokenSpans[i];
    let startF = Infinity;
    let endF = -1;
    for (let k = from; k < to; k++) {
      if (starts[k] < 0) continue; // token não visitado (não deveria — DP completo)
      if (starts[k] < startF) startF = starts[k];
      if (ends[k] > endF) endF = ends[k];
    }
    if (endF < 0) continue; // palavra inteira fora do caminho: honest-skip
    const start = startF * frameSec;
    const end = Math.max(start + frameSec, (endF + 1) * frameSec); // fecha o frame
    out.push({ word: words[i], start: roundMs(start), end: roundMs(end) });
  }
  return out;
}

function roundMs(x: number): number {
  return Math.round(x * 1000) / 1000;
}
