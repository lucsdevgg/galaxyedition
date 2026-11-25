'use client';

import * as React from 'react';

/**
 * [t93] AUTO-FECHO DE PAINEL — o painel que fica aberto se fecha sozinho.
 *
 * O pedido do dono (22/11): o painel de modelos abria no canto superior
 * direito e **ficava lá**; só sumia quando se tocava nele. Um painel que
 * espera o clique infinite mente sobre a própria HIGiene de uso.
 *
 * A regra: o painel fecha depois de `ms` sem interação DENTRO dele (mouse,
 * teclado, scroll). Qualquer atividade dentro renova o prazo — quem está
 * lendo uma lista longa não perde o painel no meio da leitura.
 */

export const AUTO_FECHO_PADRAO_MS = 20000;

type Storage = {
  addEventListener(type: string, fn: (ev: Event) => void, opts?: AddEventListenerOptions): void;
  removeEventListener(type: string, fn: (ev: Event) => void): void;
};

const EVENTOS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;

/**
 * @param aberto   o painel está aberto?
 * @param fechar   fecha o painel (o Radix passa `onOpenChange(false)`)
 * @param ms       prazo de ociosidade antes de fechar (padrão 20s)
 * @param painel   ref do elemento do painel (a atividade DENTRO dele renova)
 */
export function useIdleAutoDismiss(
  aberto: boolean,
  fechar: () => void,
  ms: number = AUTO_FECHO_PADRAO_MS,
  painel?: { current: Storage | null },
): void {
  const fecharRef = { current: fechar };
  fecharRef.current = fechar;

  React.useEffect(() => {
    if (!aberto || !ms || ms < 1000) return;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const renovar = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => fecharRef.current(), ms);
    };

    const alvo: Storage | null = painel?.current ?? (typeof window !== 'undefined' ? window : null);
    if (!alvo) return;

    for (const ev of EVENTOS) alvo.addEventListener(ev, renovar, { passive: true } as AddEventListenerOptions);
    renovar();

    return () => {
      if (timer) clearTimeout(timer);
      for (const ev of EVENTOS) alvo.removeEventListener(ev, renovar);
    };
  }, [aberto, ms, painel]);
}
