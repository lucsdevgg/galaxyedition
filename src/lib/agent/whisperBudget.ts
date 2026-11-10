/**
 * [t83/P0] ORÇAMENTO DO WHISPER — o custo é MEDIDO, não chutado.
 *
 * O campo mediu: word-sync de 339 s que acabou em NADA (o wasm estourou o
 * teto, o worker foi morto e o honest-fall devolveu blocos de fala SEM
 * tempos por palavra). Cinco minutos queimados para não ter palavra-por-
 * palavra é o pior resultado possível — e era previsível: no hardware do
 * dono o wasm base roda ~6–8× o tempo real do áudio.
 *
 * Esta lib guarda a RAZÃO MEDIDA (tempo de transcrição ÷ duração do áudio)
 * por modelo, para o orçamento seguinte ser uma ESTIMADA REAL, não um chute.
 * Sem medição, vale a razão do dogfood (7×) — declarada como estimativa.
 *
 * Lib PURA (sem imports): o teto não mora aqui — quem chama passa o teto
 * que a transcrição realmente usa (`transcribeTimeoutMsFor`), então não há
 * número duplicado para divergir.
 */

/** [v1.7.11/campo] Dogfood do dono: 19,25s de voz ≈ 2min no base/wasm → ~6–8×. */
export const WASM_RATIO_FALLBACK = 7;

const ratiosByModel = new Map<string, number>();

export interface WasmRatio {
  /** multiplicador estimado (tempo real ÷ duração do áudio) */
  ratio: number;
  /** true = medido nesta máquina; false = estimativa do dogfood */
  measured: boolean;
}

/** A razão do modelo: a última MEDIDA, senão a estimativa do dogfood. */
export function wasmRatioFor(model: string): WasmRatio {
  const r = ratiosByModel.get(model);
  if (r !== undefined && Number.isFinite(r) && r > 0) return { ratio: r, measured: true };
  return { ratio: WASM_RATIO_FALLBACK, measured: false };
}

/**
 * Registra a razão MEDIDA de uma transcrição real (o wasm gastou
 * `elapsedMs` para `durationSec` de áudio). Só aceita medições
 * aproveitáveis (≥0,5s de áudio e ≥1s de parede) — abaixo disso o
 * overhead domina e a razão mentiria.
 */
export function noteWasmRatio(model: string, durationSec: number, elapsedMs: number): void {
  if (!Number.isFinite(durationSec) || durationSec < 0.5) return;
  if (!Number.isFinite(elapsedMs) || elapsedMs < 1000) return;
  const r = elapsedMs / 1000 / durationSec;
  if (!Number.isFinite(r) || r <= 0.5) return;
  ratiosByModel.set(model, r);
}

/** Quanto tempo o wasm deve levar para `durationSec` de áudio. */
export function estimateWasmMs(model: string, durationSec: number): number {
  const { ratio } = wasmRatioFor(model);
  return Math.round(durationSec * ratio * 1000);
}

/** Esquece as razões medidas (usado pela prova para partir do zero). */
export function resetWasmRatios(): void {
  ratiosByModel.clear();
}
