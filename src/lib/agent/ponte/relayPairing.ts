/**
 * GalaxyCut AI — [t47] Registro do pareamento no relay — a cura do race do
 * 1º poll do Modo Ponte (achado de campo 23/10).
 *
 * O MOTIVO deste módulo existir: em produção o POST /pair leva ~2,3 s pousando
 * no Firebase RTDB do relay (sweep oportunista + canais + índice reverso —
 * medido contra o relay da casa). A v1.5.2 ativava o pareamento no store
 * ANTES de registrar: o poller que o useEffect sobe no mesmo tick pollava um
 * canal que ainda não existia, tomava 401 pré-contato e a relayClient da
 * época declarava 'revogado' TERMINAL — o canal nascia órfão ~2 s depois e a
 * luz verde nunca acendia (8 pareamentos, 0 polls, 0 resultados na história
 * do relay da casa; os dois pontos de entrada — painel da ponte e card do
 * Model Hub — cada um com a sua cara do mesmo bug: o card nem registrava).
 *
 * A ORDEM É A LEI (aqui, escrita uma vez para os DOIS modais):
 *   1. newPairingTokens()          — os DOIS tokens nascem (§7), nada ativa;
 *   2. registerPairingAtRelay(...) — o relay registra o par (timeout 10 s do
 *                                    t44, mensagens do t44 preservadas);
 *   3. ponteStore.activatePairingTokens(...) — SÓ com {ok:true} na mão: o
 *      poller que nasce encontra o canal JÁ existindo.
 *
 * Falhou o registro? O pareamento VELHO segue vivo — desemparelhar é gesto
 * do usuário no botão, não efeito colateral de um relay fora do ar.
 *
 * Fronteira (a mesma régua do relayClient/pollHost): rede INJETÁVEL — a
 * prova stuba o fetch; zero Electron/DOM/storage; zero timers próprios.
 */

import { generatePairingToken } from './protocol';

/** Registro OK — o chamador PODE ativar o pareamento no store. */
export interface PonteRegisterOk {
  ok: true;
}

/** Registro falhou — mensagens do t44 palavra por palavra (UX não regrediu). */
export interface PonteRegisterFail {
  ok: false;
  error: string;
}

export type PonteRegisterOutcome = PonteRegisterOk | PonteRegisterFail;

/** Timeout do /pair (t44): relay em blackhole não pendura o botão (10 s). */
export const PONTE_PAIR_TIMEOUT_MS = 10_000;

/** Contrato de fetch injetável (molde PonteFetchImpl do relayClient). */
export interface PontePairFetchLike {
  status: number;
  json: () => Promise<unknown>;
}

export type PontePairFetchImpl = (url: string, init?: {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}) => Promise<PontePairFetchLike>;

/**
 * Os DOIS tokens independentes do pareamento (§7): agente fica no app,
 * operador viaja no bloco colável. Ponto ÚNICO de geração — os modais não
 * geram token cada um à sua moda.
 */
export function newPairingTokens(): { agentToken: string; operatorToken: string } {
  const agentToken = generatePairingToken();
  const operatorToken = generatePairingToken();
  if (agentToken === operatorToken) {
    // 36 hex iguais duas vezes seria 2^-144 de azar: honesto é não seguir
    throw new Error('colisão de tokens de pareamento — tente de novo');
  }
  return { agentToken, operatorToken };
}

/**
 * POST /api/ponte/pair — registra o par de tokens no relay. NÃO toca no
 * store: a decisão de ativar (só com ok) é do chamador. Os erros chegam
 * PRONTOS para a UI (mensagens do t44), sem token em nenhum texto.
 */
export async function registerPairingAtRelay(
  relayUrl: string,
  agentToken: string,
  operatorToken: string,
  fetchImpl?: PontePairFetchImpl,
): Promise<PonteRegisterOutcome> {
  const base = relayUrl.trim().replace(/\/+$/, '');
  const fetchNow = fetchImpl ?? (globalThis as { fetch?: PontePairFetchImpl }).fetch;
  if (typeof fetchNow !== 'function') {
    return { ok: false, error: 'Sem rede disponível para registrar o pareamento (fetch ausente).' };
  }
  try {
    const res = await fetchNow(`${base}/api/ponte/pair`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ agentToken, operatorToken }),
      // [t44] relay em blackhole não pendura a porta: 10 s basta para um
      // relay vivo responder /pair (o painel da v1.5.2 travava 1-2 min nisso).
      signal: AbortSignal.timeout(PONTE_PAIR_TIMEOUT_MS),
    });
    if (res.status === 200) {
      const b = (await res.json().catch(() => null)) as { ok?: boolean } | null;
      if (b?.ok === true) return { ok: true };
    }
    if (res.status === 404) {
      return {
        ok: false,
        error:
          'Este relay não suporta pareamento do app (falta /api/ponte/pair). Use um relay do fork: github.com/lucasgabrieldevgg/ponte-local (deploy em 1 clique).',
      };
    }
    return {
      ok: false,
      error: `O relay respondeu ${res.status} ao registrar o pareamento — confira a URL. Relays do modelo original não aceitam tokens gerados pelo app; use um relay do fork (github.com/lucasgabrieldevgg/ponte-local).`,
    };
  } catch (err) {
    const timedOut = err instanceof DOMException && err.name === 'TimeoutError';
    return {
      ok: false,
      error: timedOut
        ? 'O relay não respondeu em 10s — parece fora do ar ou inalcançável. Confira o endereço antes de parear.'
        : 'Não consegui falar com o relay (rede/URL). Confira o endereço — ele precisa estar no ar antes de parear.',
    };
  }
}
