'use client';

import React from 'react';
import { StyleDnaPanel } from '@/components/harness/StyleDnaPanel';
import { StyleDnaMetrics } from '@/lib/agent/types';
import { X } from 'lucide-react';

interface StyleDnaStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyPreset?: (style: StyleDnaMetrics) => void;
  onApplyStyleToTimeline?: (style: StyleDnaMetrics) => void;
}

export function StyleDnaStudioModal({
  isOpen,
  onClose,
  onApplyPreset,
  onApplyStyleToTimeline,
}: StyleDnaStudioModalProps) {
  if (!isOpen) return null;

  const handleApply = (style: StyleDnaMetrics) => {
    if (onApplyPreset) onApplyPreset(style);
    if (onApplyStyleToTimeline) onApplyStyleToTimeline(style);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6 select-none font-sans">
      <div className="w-full max-w-4xl h-[75vh] bg-[#0c0e14] border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col text-zinc-200">
        <div className="px-4 py-2.5 border-b border-zinc-800 bg-[#090a0f] flex items-center justify-between">
          <span className="text-xs font-mono font-semibold text-zinc-200">Style DNA Studio</span>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center text-xs transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-hidden">
          <StyleDnaPanel onApplyStyle={handleApply} />
        </div>
      </div>
    </div>
  );
}
