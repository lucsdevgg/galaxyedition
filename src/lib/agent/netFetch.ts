/* ------------------------------------------------------------------ */
/* [t19] netFetch — o fetch ÚNICO do app                                */
/* ------------------------------------------------------------------ */

/**
 * fetch normal no browser; no app desktop usa a ponte IPC (net:fetch) sem
 * restrição de CORS — necessário para conversar com Ollama e provedores
 * localhost.
 *
 * [t19/P1] Util única: promove a implementação [t11/P0] que vivia no
 * llmClient para módulo compartilhado — e DELETA a cópia local sem
 * timeout/signal/race que providers.ts carregava (gap P1 da revisão A2 da
 * t18: as listagens de modelo mantinham a classe D7 viva — spinner eterno
 * no Model Hub quando o provedor engasga).
 *
 * TIMEOUT OBRIGATÓRIO em ambos os caminhos (dupla camada, herança t11):
 * - caminho bridge: repassa timeoutMs ao main (net:fetch com
 *   AbortSignal.timeout — patch t6/t8) E corre no renderer com
 *   raceAbortTimeout — se a camada do main falhar/regredir, a local dispara;
 * - caminho browser: combina o signal do caller com o timeout via
 *   AbortSignal.any quando disponível.
 *
 * Default 30s (listagens rápidas de providers.ts); o chat passa timeouts
 * explícitos maiores (120s cloud / 300s Ollama, defaults do llmClient).
 * timeoutMs = 0 desliga o timeout — escape documentado, usar só com
 * justificativa (reintroduz o pendurado eterno da classe D7).
 */
export const DEFAULT_NETFETCH_TIMEOUT_MS = 30_000;

export async function netFetch(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_NETFETCH_TIMEOUT_MS
): Promise<Response> {
  const bridge = typeof window !== 'undefined' ? (window as any).galaxyDesktop : null;
  if (bridge?.isDesktop && typeof bridge.netFetch === 'function') {
    const headers: Record<string, string> = {};
    const h = init.headers as Record<string, string> | undefined;
    if (h) for (const k of Object.keys(h)) headers[k] = String(h[k]);

    // [t11] AbortSignal NÃO é serializável via IPC — nunca mandar o objeto.
    // Em vez disso: corrida no renderer entre a bridge e (a) o abort do
    // caller (botão Parar) e (b) um timeout LOCAL de dupla camada — se o
    // timeout do main (options.timeoutMs) falhar/regredir, este dispara.
    const bridgePromise: Promise<any> = bridge.netFetch(url, {
      method: init.method || 'GET',
      headers,
      body:
        typeof init.body === 'string'
          ? init.body
          : init.body != null
            ? JSON.stringify(init.body)
            : undefined,
      timeoutMs,
    });
    const res = await raceAbortTimeout(bridgePromise, init.signal, timeoutMs);
    return new Response(res.body || '', {
      status: res.status > 0 ? res.status : 502,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // caminho browser: fetch nativo + timeout combinado com o signal do caller
  const signal = combineSignals(init.signal, timeoutMs);
  return fetch(url, { ...init, signal });
}

/**
 * [t11/P0] Corrida: promise × abort do caller × timeout local.
 * Garante que o caller NUNCA fica pendurado esperando a bridge — o Parar
 * desbloqueia na hora e o timeout é aplicado em dupla camada (main + renderer).
 */
function raceAbortTimeout<T>(p: Promise<T>, signal: AbortSignal | undefined | null, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn();
    };
    const onAbort = () =>
      done(() => {
        const e = new Error('Requisição interrompida.');
        e.name = 'AbortError';
        reject(e);
      });
    const timer =
      timeoutMs > 0
        ? setTimeout(
            () =>
              done(() => {
                const e = new Error(`Tempo esgotado (${Math.round(timeoutMs / 1000)}s) sem resposta do provedor.`);
                e.name = 'TimeoutError';
                reject(e);
              }),
            timeoutMs
          )
        : null;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    if (signal?.aborted) return onAbort();
    signal?.addEventListener('abort', onAbort);
    p.then((v) => done(() => resolve(v))).catch((err) => done(() => reject(err)));
  });
}

/** Combina o signal do caller com um timeout hard; degrada com graça em runtimes antigos. */
function combineSignals(callerSignal: AbortSignal | undefined | null, timeoutMs: number): AbortSignal | undefined {
  if (timeoutMs <= 0) return callerSignal || undefined;
  const timeoutSignal: AbortSignal | undefined =
    typeof AbortSignal !== 'undefined' && typeof (AbortSignal as any).timeout === 'function'
      ? (AbortSignal as any).timeout(timeoutMs)
      : undefined;
  if (!timeoutSignal) return callerSignal || undefined;
  if (callerSignal && typeof (AbortSignal as any).any === 'function') {
    return (AbortSignal as any).any([callerSignal, timeoutSignal]);
  }
  return timeoutSignal;
}
