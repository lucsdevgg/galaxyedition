/**
 * [t84/P0] O MAPA DO CORTE — o que o campo pediu e não recebeu.
 *
 * Depois de `timeline_remove_silences` / `timeline_remove_fillers` a IA
 * ficava sem saber QUAL clipe novo é QUAL trecho de fala (e sem os tempos
 * na TIMELINE): o retorno trazia os segmentos no arquivo, mas não a amarra
 * com os clipes que passaram a existir. O mapa amarra os três:
 *
 *   trecho no arquivo  ⇄  clip_id novo  ⇄  onde ele ficou na timeline
 *
 * Lib PURA (sem imports, sem DOM): o executor só monta os dados e o prova
 * (verify-t84) confere a matemática fora do navegador.
 */

export interface FalaTrecho {
  /** trecho no arquivo original (segundos) */
  start: number;
  end: number;
}

export interface FalaClipe {
  id: string;
  startSec: number;
  durationSec: number;
}

export interface FalaMapa {
  index: number;
  /** início do trecho no arquivo original */
  start: number;
  /** fim do trecho no arquivo original */
  end: number;
  dur: number;
  /** o clipe novo que carrega este trecho */
  clip_id: string;
  /** onde o clipe ficou na timeline (segundos) */
  timeline_start_sec: number;
  timeline_end_sec: number;
}

export interface CortadoMapa {
  start: number;
  end: number;
  dur: number;
}

const r3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Amarra os trechos de fala aos clipes novos e à timeline. */
export function buildFalaMapa(trechos: FalaTrecho[], clipes: FalaClipe[]): FalaMapa[] {
  return trechos.map((t, i) => {
    const c = clipes[i];
    const tlStart = c ? c.startSec : 0;
    const tlDur = c ? c.durationSec : Math.max(0, t.end - t.start);
    return {
      index: i,
      start: r3(t.start),
      end: r3(t.end),
      dur: r3(Math.max(0, t.end - t.start)),
      clip_id: c ? c.id : '',
      timeline_start_sec: r3(tlStart),
      timeline_end_sec: r3(tlStart + tlDur),
    };
  });
}

/** Os trechos que SAÍRAM (os silícios / os fillers cortados). */
export function buildCortadoMapa(trechos: FalaTrecho[]): CortadoMapa[] {
  return trechos.map((t) => ({ start: r3(t.start), end: r3(t.end), dur: r3(Math.max(0, t.end - t.start)) }));
}

/** A linha compacta do mapa que vai no summary (o resto fica no data). */
export function mapaResumo(mapa: FalaMapa[], max = 6): string {
  if (!mapa.length) return '';
  const head = mapa
    .slice(0, max)
    .map((m) => `${m.start.toFixed(1)}–${m.end.toFixed(1)}s→${m.clip_id}@${m.timeline_start_sec.toFixed(1)}s`)
    .join(' · ');
  const resto = mapa.length > max ? ` …(+${mapa.length - max})` : '';
  return ` MAPA DA FALA (${mapa.length} blocos): ${head}${resto}.`;
}
