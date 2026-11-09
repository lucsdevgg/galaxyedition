/**
 * GalaxyCut AI — [t61/bug3] Política de despacho do turno EXTERNO da ponte
 * (lib PURA, Node-safe — lib FOLHA: zero import do protocolo; o builder de
 * payload e o relógio são INJETADOS, molde t53 — a suíte prova em Node
 * determinístico; o hook injeta os do renderer).
 *
 * O BUG (dogfood do dono, 3 repros): o loop do host aguardava o turno
 * INTEIRO (`await runExternalTurn(cmd)`) antes de pollar de novo — SEM
 * teto. Turno pendurado (Whisper WASM travado, LLM cliente engolido, decode
 * infinito) = a ponte MORRIA: lastId congelado, comandos órfãos, ping sem
 * resposta, só reiniciando o app. Transporte (relayClient) à prova de
 * balas; o buraco era o TURNO sem limites.
 *
 * A CURA (fix esperado do t58, ratificado pelo líder):
 * - META-ACTIONS (ponte_ping/ponte_status/ponte_get_context) são leituras
 *   rápidas: servidas NA HORA, MESMO com turno pesado em voo — o E2E do
 *   líder exige ping respondendo DURANTE a transcrição.
 * - UM comando pesado por vez: duplicata por reentrega do lease é pulada
 *   (o dedup do bridge serve o resultado quando ele chegar); outro comando
 *   pesado recebe recusa honesta que ensina o reenvio.
 * - TETO DE SEGURANÇA por turno: vencido, devolve {ok:false} honesto pela
 *   ponte e o host SEGUE VIVO pollando. A transcrição tem teto próprio
 *   (TRANSCRIBE_TIMEOUT_MS = 120s na subtitles); este aqui é a rede de
 *   segurança do TURNO inteiro (150s), p/ qualquer OUTRA tool pendurada.
 */

/** Teto do turno externo. [v1.7.11/campo] 150s → 240s: o word-sync mirado
 * (target: clip_id) do short de 19,25s do dono rodava ~2min no base/wasm —
 * o teto do worker virou PROPORCIONAL (8× a duração, piso 120s, cap 300s,
 * subtitles.ts) e o turno precisa cobrir 1 tentativa inteira + margem do
 * pipeline, não competir com ela. Reentregas do lease durante o voo seguem
 * heavy-duplicate-skip (dedup por id) — nada executa duas vezes. */
export const PONTE_EXTERNAL_TURN_TIMEOUT_MS = 240_000;

/** Leituras rápidas do protocolo — sempre servidas, mesmo com turno em voo. */
export const PONTE_META_ACTIONS: ReadonlySet<string> = new Set([
  'ponte_ping',
  'ponte_status',
  'ponte_get_context',
]);

export interface DispatchCommandLike {
  id: number;
  action: string;
}

export interface InflightTurnLike {
  id: number;
}

export type DispatchDecision =
  /** leitura rápida: execute e poste AGORA (turno em voo ou não) */
  | 'meta-serve'
  /** pesado, nenhum em voo: execute com teto, sem travar o loop */
  | 'heavy-execute'
  /** reentrega do lease do MESMO comando em voo: pule (o resultado dele
   *  chega pelo postResult; a próxima reentrega é servida pelo dedup) */
  | 'heavy-duplicate-skip'
  /** pesado com OUTRO em voo: recusa honesta que ensina o reenvio */
  | 'heavy-busy-refuse';

/** DECIDE o que fazer com um comando que chegou do relay. Pura e total:
 * nada de esconder policy no loop do hook. */
export function decideDispatch(
  cmd: DispatchCommandLike,
  inflight: InflightTurnLike | null,
): DispatchDecision {
  if (PONTE_META_ACTIONS.has(cmd.action)) return 'meta-serve';
  if (inflight === null) return 'heavy-execute';
  if (inflight.id === cmd.id) return 'heavy-duplicate-skip';
  return 'heavy-busy-refuse';
}

export interface DeadlineClock {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

/** Builder de payload INJETADO (o hook passa o resultPayload do protocolo —
 * truncagem e formato ficam lá, um só dono). */
export type ResultBuilder = (id: number, outcome: { ok: boolean; error?: string; durationMs?: number }) => unknown;

/**
 * [t65/d6] O destino do fim do job: quando o turno vence o teto, o payload
 * honesto {ok:false} é postado — MAS se o worker concluir DEPOIS (o caso de
 * campo #158: "as 3 palavras ficaram lá dentro"), o resultado PERSISTE em
 * vez de morrer no limbo. `onJobEnd` recebe ('done' | 'late') — 'late' =
 * concluiu após o teto, com o sumário preservado. Timer sem conclusão =
 * job segue 'running' (o honesto: o trabalho segue em voo no app).
 */
export type JobEndSink = (
  cmdId: number,
  action: string,
  kind: 'done' | 'late',
  summary?: string,
  /** [v1.7.11/campo] o payload COMPLETO do job tardio — o campo provou que o
   *  sumário-vírgula jogava fora os segments do word-sync exatamente quando
   *  eles mais importavam (job 'late'). O sink decide o bound (ponteStore). */
  payload?: unknown,
) => void;

/**
 * Corre a promessa do turno contra o TETO. Vencido: payload honesto
 * {ok:false} pra postar (o host segue vivo); o turno-zumbi, se um dia
 * vencer, ainda limpa os cards dele sozinho — nada de dado falso — e o
 * RESULTADO chega ao sink `onJobEnd` ('late', preservado pro próximo poll).
 */
export function withTurnDeadline<T>(
  turn: Promise<T>,
  cmd: DispatchCommandLike,
  clock: DeadlineClock,
  buildResult: ResultBuilder,
  timeoutMs: number = PONTE_EXTERNAL_TURN_TIMEOUT_MS,
  onJobEnd?: JobEndSink,
): Promise<T> {
  return new Promise<T>((resolve) => {
    let timedOut = false;
    const handle = clock.set(() => {
      timedOut = true;
      resolve(
        buildResult(cmd.id, {
          ok: false,
          error:
            `turno excedeu o teto de segurança de ${Math.round(timeoutMs / 1000)}s — ` +
            `o app segue vivo e pollando; nada foi perdido. Reenvie o comando ` +
            `(se for transcrição, o teto interno dela é 8× a duração do clipe, com piso 120s e cap 300s; o turno espera até 240s). ` +
            `Se o trabalho CONCLUIR depois, o resultado COMPLETO fica preservado no ponte_status (job marcado "late" — data inteira no lateResult).`,
          durationMs: timeoutMs,
        }) as T,
      );
    }, timeoutMs);
    turn.then(
      (payload) => {
        clock.clear(handle);
        // [t65/d6] o fim do job SEMPRE chega ao sink: 'done' (antes do teto,
        // o caminho normal) ou 'late' (DEPOIS do teto — o limbo do #158 morre:
        // o resultado preservado no ponte_status, servido no próximo poll).
        if (typeof onJobEnd === 'function') {
          try {
            const summary = lateSummaryOf(payload);
            onJobEnd(cmd.id, cmd.action, timedOut ? 'late' : 'done', summary, payload);
          } catch {
            /* o sink é convidado, não dono — o transporte segue */
          }
        }
        resolve(payload);
      },
      (err) => {
        // o runExternalTurn NUNCA rejeita (transporte pega tudo) — mas se
        // um dia rejeitar, a promessa daqui tem que vencer do mesmo jeito.
        clock.clear(handle);
        if (typeof onJobEnd === 'function') {
          try {
            onJobEnd(cmd.id, cmd.action, timedOut ? 'late' : 'done', `falhou: ${err instanceof Error ? err.message : String(err)}`);
          } catch {
            /* sink convidado, não dono */
          }
        }
        resolve(
          buildResult(cmd.id, {
            ok: false,
            error: `turno externo falhou fora do contrato: ${err instanceof Error ? err.message : String(err)}`,
            durationMs: 0,
          }) as T,
        );
      },
    );
  });
}

/** O sumário honesto de um payload tardio (o formato §13 do protocolo). */
function lateSummaryOf(payload: unknown): string {
  if (payload && typeof payload === 'object') {
    const p = payload as { ok?: boolean; data?: unknown; error?: string };
    if (p.ok === true) {
      const d = p.data as { summary?: string } | null | undefined;
      if (typeof d?.summary === 'string' && d.summary.length > 0) return d.summary;
      return '(concluído sem sumário)';
    }
    if (typeof p.error === 'string') return `falhou: ${p.error}`;
  }
  return '(resultado não serializável)';
}
