/**
 * GalaxyCut AI — [t61] Perfil leve e HONESTO de runtime (lib PURA, Node-safe).
 *
 * O método da t61 ratificado pelo líder: "instrumento primeiro, número
 * medido ou confissão honesta por frente". Este é o instrumento: cronômetro
 * de janela (performance.now quando existe, Date.now senão — as provas em
 * Node rodam determinísticas), buffer circular das últimas medidas e UMA
 * linha de console por medida (o dono lê no devtools; o líder cola no
 * chat). Zero dependência, zero telemetria de rede — o que é medido fica
 * na sessão.
 *
 * Uso:
 *   const m = perfBegin('import.probe', 'video.mp4 14MB');
 *   ... // trabalho
 *   m.end(); // registra + console.info('[perf] import.probe 1.234s — video.mp4 14MB')
 */

export interface PerfRecord {
  label: string;
  ms: number;
  detail?: string;
  at: string; // ISO
}

const RING_MAX = 200;
const ring: PerfRecord[] = [];

/** Relógio da plataforma (performance de alta resolução quando existe). */
export function perfNow(): number {
  try {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
  } catch {
    /* Node sem perf_hooks global: cai no Date.now */
  }
  return Date.now();
}

/** Janela de medida: `perfBegin(label, detail)` → `end()` devolve o registro
 * (ou null se o teto anti-ruído estourou — medida perdida é ruído, não dado). */
export function perfBegin(label: string, detail?: string): { end(extra?: string): PerfRecord | null } {
  const t0 = perfNow();
  let closed = false;
  return {
    end(extra?: string): PerfRecord | null {
      if (closed) return null; // end() duplo não registra fantasma
      closed = true;
      const ms = perfNow() - t0;
      const d = extra ? `${detail ? `${detail} · ` : ''}${extra}` : detail;
      const rec: PerfRecord = { label, ms, detail: d, at: new Date().toISOString() };
      ring.push(rec);
      if (ring.length > RING_MAX) ring.shift();
      try {
        const readable = ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
        // eslint-disable-next-line no-console
        console.info(`[perf] ${label} ${readable}${d ? ` — ${d}` : ''}`);
      } catch {
        /* console ausente (Node mínimo): o ring já tem o registro */
      }
      return rec;
    },
  };
}

/** As últimas medidas da sessão (o diagnóstico de campo lê daqui). */
export function perfRecent(): PerfRecord[] {
  return [...ring];
}
