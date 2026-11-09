/**
 * [t81/F2b] COALESCER DE FRAME — "no máximo uma vez por frame".
 *
 * O editor reagiu a CADA evento de ponteiro (até 120+/s num mouse de alto
 * polling) e a CADA escrita do store: cada uma delas pagava uma varredura
 * O(clipes × mídias) do pool de mídia, um hit-test de snap e um re-render do
 * React. O trabalho é o mesmo várias vezes dentro do mesmo frame — e o frame
 * é a unidade honesta de trabalho visível.
 *
 * A REGRA (e só ela):
 *   - várias chamadas dentro do mesmo frame → UMA execução, e a ÚLTIMA
 *     chamada vence (o drag quer a posição mais recente, não a primeira);
 *   - o frame seguinte → uma nova execução (nada se perde);
 *   - `cancel()` descarta o frame pendente de verdade (o `pointerup` cancela
 *     e aplica o estado final de forma síncrona — o drop nunca fica um frame
 *     atrasado).
 *
 * Lib PURA (sem DOM): o agendador entra por injeção — na prévia é
 * `requestAnimationFrame`/`cancelAnimationFrame`, na prova é um scheduler
 * falso. Mesma semântica, testada sem navegador.
 */
export interface FrameScheduler {
  /** agenda o callback no próximo frame e devolve o identificador */
  request: (cb: () => void) => number;
  /** cancela um frame agendado */
  cancel: (handle: number) => void;
}

export interface FrameCoalescer {
  /** agenda `fn` para o próximo frame (a última chamada vence) */
  schedule: (fn: () => void) => void;
  /** cancela o frame pendente (se houver) */
  cancel: () => void;
  /** true quando há um frame agendado */
  pending: () => boolean;
}

export function createFrameCoalescer(scheduler: FrameScheduler): FrameCoalescer {
  let handle = 0;
  let last: (() => void) | null = null;

  const cancel = () => {
    if (handle) {
      scheduler.cancel(handle);
      handle = 0;
    }
    last = null;
  };

  const scheduleFn = (fn: () => void) => {
    last = fn;
    if (handle) return; // já há um frame agendado: a ÚLTIMA chamada vence
    handle = scheduler.request(() => {
      handle = 0;
      const f = last;
      last = null;
      if (f) f();
    });
  };

  return {
    schedule: scheduleFn,
    cancel,
    pending: () => handle !== 0,
  };
}

/** [t81] o agendador do navegador (a prévia e a timeline). */
export const browserFrameScheduler: FrameScheduler = {
  request: (cb) => requestAnimationFrame(cb),
  cancel: (handle) => cancelAnimationFrame(handle),
};
