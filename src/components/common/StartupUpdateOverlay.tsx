'use client';

/**
 * GalaxyCut AI — Overlay de atualização automática na inicialização (desktop).
 *
 * Fluxo (v1.4.1): o processo principal detecta versão nova assim que o app
 * abre e já começa a baixar sozinho. Este overlay cobre a tela mostrando o %
 * do download e, quando termina, avisa que o app vai reiniciar — o main troca
 * a versão e reinicia tudo. Se o download falhar, o overlay fecha e a pessoa
 * continua na versão atual (o fluxo manual com diálogo segue disponível).
 */

import { useEffect, useState } from 'react';
import { desktop } from '@/lib/editor/desktop';

type Phase = 'idle' | 'downloading' | 'restarting';

interface OverlayState {
  phase: Phase;
  version: string;
  pct: number;
  transferred?: number;
  total?: number;
}

function fmtBytes(b?: number): string | null {
  if (!b || b <= 0) return null;
  const mb = b / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${(b / 1024).toFixed(0)} KB`;
}

export function StartupUpdateOverlay() {
  const [state, setState] = useState<OverlayState>({ phase: 'idle', version: '', pct: 0 });

  useEffect(() => {
    if (!desktop) return;
    const offs: (() => void)[] = [];

    // o main começou o download automático → abre o overlay
    offs.push(
      desktop.onStartupUpdate?.((info) => {
        setState({ phase: 'downloading', version: info?.version ?? '', pct: 0 });
      }) ?? (() => {}),
    );

    // % do download chegando em tempo real
    offs.push(
      desktop.onUpdateProgress?.((p) => {
        setState((s) =>
          s.phase === 'downloading'
            ? { ...s, pct: Math.max(0, Math.min(1, p.pct || 0)), transferred: p.transferred, total: p.total }
            : s,
        );
      }) ?? (() => {}),
    );

    // download concluído → o main reinicia o app em instantes
    offs.push(
      desktop.onUpdateReady?.(() => {
        setState((s) => (s.phase === 'downloading' ? { ...s, phase: 'restarting', pct: 1 } : s));
      }) ?? (() => {}),
    );

    // download falhou → fecha o overlay e segue na versão atual
    offs.push(
      desktop.onStartupUpdateFailed?.(() => {
        setState((s) => ({ ...s, phase: 'idle' }));
      }) ?? (() => {}),
    );

    return () => offs.forEach((off) => off());
  }, []);

  if (state.phase === 'idle') return null;

  const done = fmtBytes(state.transferred);
  const total = fmtBytes(state.total);
  const pct = Math.round(state.pct * 100);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--s0)]/97 backdrop-blur-sm select-none">
      <div className="w-[min(420px,88vw)] rounded-2xl border border-[var(--b1)] bg-[var(--s1)] p-7 shadow-lg">
        {/* marca + título */}
        <div className="flex items-center gap-2.5 mb-5">
          <div className="w-8 h-8 rounded-lg bg-[var(--gc-blue)] flex items-center justify-center shrink-0">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 24 V 10 M 15 24 V 4 M 10 24 v-9 M 5 24 V 8" transform="scale(0.85) translate(2, 0)" />
            </svg>
          </div>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[var(--t1)] leading-tight">Atualizando o GalaxyCut AI</h2>
            <p className="text-[12px] text-[var(--t2)] mt-0.5">
              {state.version ? `Nova versão ${state.version}` : 'Nova versão disponível'}
            </p>
          </div>
        </div>

        {state.phase === 'downloading' ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="flex items-center gap-1.5 text-[var(--t2)]">
                <svg className="animate-spin h-3.5 w-3.5 text-[var(--gc-blue)]" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-20" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                  <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                </svg>
                Baixando atualização
              </span>
              <span className="font-mono text-[var(--acc-text)] font-medium">{pct}%</span>
            </div>

            {/* barra de progresso */}
            <div className="h-2 rounded-full bg-[var(--s2)] overflow-hidden border border-[var(--b1)]">
              <div
                className="h-full rounded-full bg-[var(--gc-blue)] transition-[width] duration-300 ease-out"
                style={{ width: `${Math.max(2, pct)}%` }}
              />
            </div>

            <p className="text-[11px] text-[var(--t3)] font-mono">
              {done && total ? `${done} de ${total}` : 'Conectando ao servidor de atualização...'}
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 rounded-lg border border-[var(--ok-border)] bg-[var(--ok-soft)] p-3">
            <svg className="h-4 w-4 shrink-0 mt-0.5 text-[var(--ok)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            <div>
              <p className="text-[13px] font-medium text-[var(--ok-text)]">Atualização baixada</p>
              <p className="text-[12px] text-[var(--t2)] mt-0.5">Reiniciando o app para aplicar a nova versão...</p>
            </div>
          </div>
        )}

        <p className="mt-5 text-[11px] leading-relaxed text-[var(--t3)]">
          Seus projetos, chaves de API e configurações continuam intactos — a atualização só troca o próprio app.
        </p>
      </div>
    </div>
  );
}
