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
    <div className="fixed inset-0 z-50 bg-black/25 flex items-center justify-center p-6 select-none font-sans">
      <div className="w-full max-w-4xl h-[75vh] bg-white border border-[#e4e8ef] rounded-2xl overflow-hidden shadow-[0_16px_50px_rgba(20,30,70,0.14)] flex flex-col text-[#333333]">
        <div className="px-4 py-3 border-b border-[#e4e8ef] bg-white flex items-center justify-between">
          <span className="text-sm font-semibold">Style DNA Studio</span>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[#f2f4f7] text-[#8a8f99] hover:text-[#333333] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-hidden">
          <StyleDnaPanel onApplyStyle={handleApply} />
        </div>
      </div>
    </div>
  );
}
