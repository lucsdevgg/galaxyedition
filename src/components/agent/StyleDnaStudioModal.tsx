'use client';

import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { StyleDnaPanel, type StyleRefMedia } from '@/components/harness/StyleDnaPanel';
import { StyleDnaMetrics } from '@/lib/agent/types';
import { X } from 'lucide-react';

/**
 * [t45/C5] Onda 1 da migração shadcn: o overlay feito à mão (fixed inset-0 +
 * ESC + clique-fora reinventados a cada modal) passa a ser o radix Dialog
 * instalado desde o v1.4.3 — portal, foco preso, ESC e overlay-click vêm de
 * graça (d2: ZERO pacote novo). Conteúdo/props/visual preservados; o header
 * ganha DialogTitle de acessibilidade no MESMO texto que já renderizava.
 *
 * [t54/C5] o apply deixa de ser prop-teatro (onApplyStyleToTimeline era
 * console.log no workspace): o painel interno ganha onRequestAgent /
 * mediaLibrary e o 1 clique vira TURNO do agente (ciclo t24/t25, d3).
 */
interface StyleDnaStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyPreset?: (style: StyleDnaMetrics) => void;
  onApplyStyleToTimeline?: (style: StyleDnaMetrics) => void;
  /** [t54/C5] despacha um turno no agente do harness (mesma máquina do chat). */
  onRequestAgent?: (text: string) => void;
  /** [t54/C5] biblioteca de mídias importadas (dropdown de referência). */
  mediaLibrary?: StyleRefMedia[];
}

export function StyleDnaStudioModal({
  isOpen,
  onClose,
  onApplyPreset,
  onApplyStyleToTimeline,
  onRequestAgent,
  mediaLibrary,
}: StyleDnaStudioModalProps) {
  const handleApply = (style: StyleDnaMetrics) => {
    // legado preservado por compat (nenhum caller da árvore passa hoje)
    if (onApplyPreset) onApplyPreset(style);
    if (onApplyStyleToTimeline) onApplyStyleToTimeline(style);
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-w-4xl h-[75vh] w-[calc(100%-3rem)] bg-[var(--s0)] border-[var(--b1)] rounded-2xl overflow-hidden shadow-[0_16px_50px_rgba(20,30,70,0.14)] flex flex-col gap-0 p-0 text-[var(--t1)] select-none font-sans"
      >
        <DialogHeader className="px-4 py-3 border-b border-[var(--b1)] bg-[var(--s0)] flex flex-row items-center justify-between space-y-0">
          <DialogTitle className="text-sm font-semibold text-[var(--t1)]">Style DNA Studio</DialogTitle>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-8 h-8 rounded-lg hover:bg-[var(--s2)] text-[var(--t2)] hover:text-[var(--t1)] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </DialogHeader>

        <div className="flex-1 overflow-hidden">
          <StyleDnaPanel onApplyStyle={handleApply} onRequestAgent={onRequestAgent} mediaLibrary={mediaLibrary} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
