'use client';

import React from 'react';

interface BrandLogoAIProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function BrandLogoAI({ className = '', size = 'md' }: BrandLogoAIProps) {
  const iconSize = size === 'sm' ? 24 : size === 'lg' ? 44 : 32;
  const textSize = size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      {/* Black Obsidian + Cosmic Neon Glyph (< / > + Cut Blade) */}
      <div
        className="relative flex items-center justify-center rounded-xl bg-[var(--brand-bg)] border border-purple-500/30 shadow-[0_0_20px_rgba(168,85,247,0.25)] overflow-hidden"
        style={{ width: iconSize, height: iconSize }}
      >
        <div className="absolute inset-0 bg-gradient-to-br from-purple-600/20 via-transparent to-cyan-500/20 pointer-events-none" />
        <svg
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-3/4 h-3/4 text-white drop-shadow-[0_0_8px_rgba(6,182,212,0.8)]"
        >
          {/* Code Brackets < / > */}
          <path
            d="M8 10L3 16L8 22"
            stroke="url(#purpleCyanGrad)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M24 10L29 16L24 22"
            stroke="url(#purpleCyanGrad)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Video Cutting Blade */}
          <path
            d="M18 6L14 26"
            style={{ stroke: 'var(--brand-cyan)' }}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <circle cx="16" cy="16" r="2.5" style={{ fill: 'var(--brand-purple)' }} />
          <defs>
            <linearGradient id="purpleCyanGrad" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
              <stop style={{ stopColor: 'var(--brand-purple)' }} />
              <stop offset="1" style={{ stopColor: 'var(--brand-cyan)' }} />
            </linearGradient>
          </defs>
        </svg>
      </div>

      <div className="flex flex-col">
        <div className={`font-black tracking-tight text-white flex items-center gap-1.5 ${textSize}`}>
          <span>GalaxyCut</span>
          <span className="bg-gradient-to-r from-purple-400 to-cyan-400 bg-clip-text text-transparent drop-shadow-[0_0_10px_rgba(168,85,247,0.4)]">
            AI
          </span>
        </div>
      </div>
    </div>
  );
}
