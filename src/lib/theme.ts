'use client';

/**
 * GalaxyCut AI — Tema claro/escuro.
 * Persiste em localStorage e aplica a classe .dark no <html>.
 * Padrão: ESCURO (o usuário só vê o claro se escolher e salvar 'light').
 *
 * Detalhe técnico importante: o React 19, durante a hidratação, pode
 * "corrigir" o atributo class do <html> para o estado do HTML renderizado
 * no servidor (sem classe) — removendo a classe que o script inline do
 * <head> colocou. Por isso o tema é REAPLICADO num useLayoutEffect
 * (roda depois do commit de hidratação e ANTES do primeiro paint —
 * sem flash branco e sem a classe sumir).
 */

import { useCallback, useEffect, useLayoutEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'galaxycut_theme';

/** useLayoutEffect no cliente (antes do paint), useEffect no servidor (sem warning). */
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export function getStoredTheme(): ThemeMode {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return 'dark';
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

/** Só mexe na classe do <html> — sem persistir (usado na montagem). */
function setThemeClass(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', mode === 'dark');
}

export function applyTheme(mode: ThemeMode): void {
  setThemeClass(mode);
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* noop */
  }
}

export function useTheme(): { theme: ThemeMode; toggleTheme: () => void; setTheme: (m: ThemeMode) => void } {
  const [theme, setThemeState] = useState<ThemeMode>('dark');

  // Reaplica o tema salvo logo após a hidratação (antes do paint):
  // a hidratação do React 19 pode ter removido a classe .dark do script
  // inline — aqui ela volta, sem flash e sem a escolha se perder.
  useIsomorphicLayoutEffect(() => {
    const stored = getStoredTheme();
    setThemeClass(stored);
    setThemeState(stored);
  }, []);

  const setTheme = useCallback((mode: ThemeMode) => {
    applyTheme(mode);
    setThemeState(mode);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(getStoredTheme() === 'dark' ? 'light' : 'dark');
  }, [setTheme]);

  return { theme, toggleTheme, setTheme };
}
