'use client';

import React from 'react';
import { Toaster } from 'sonner';
import { useTheme } from '@/lib/theme';

/** Toaster que acompanha o tema claro/escuro do app. */
export function ThemedToaster() {
  const { theme } = useTheme();
  return <Toaster theme={theme} position="bottom-left" richColors />;
}
