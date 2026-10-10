'use client';

import React, { useState } from 'react';
import { Download, Code2, Sparkles, Check } from 'lucide-react';

export interface MotionGraphicTemplate {
  id: string;
  name: string;
  category: 'lower_third' | 'kinetic_text' | 'chart' | 'cta' | 'explainer';
  code: string;
  durationSec: number;
}

export const DEFAULT_MOTION_TEMPLATES: MotionGraphicTemplate[] = [
  {
    id: 'neon_lower_third',
    name: 'Lower Third Neon Cósmico',
    category: 'lower_third',
    durationSec: 4.0,
    code: `// Remotion / React Component: LowerThirdNeon
export function LowerThird({ title = "GALAXYCUT AI", subtitle = "Agent-Native Video Editor" }) {
  return (
    <div className="absolute bottom-16 left-16 flex items-center gap-4 bg-black/80 backdrop-blur-xl border border-purple-500/40 p-4 rounded-2xl shadow-[0_0_40px_rgba(168,85,247,0.35)] animate-in slide-in-from-left duration-500">
      <div className="w-3 h-12 bg-gradient-to-b from-purple-500 to-cyan-400 rounded-full" />
      <div>
        <h3 className="text-xl font-black text-white tracking-wider">{title}</h3>
        <p className="text-xs font-mono text-cyan-300 uppercase tracking-widest">{subtitle}</p>
      </div>
    </div>
  );
}`,
  },
  {
    id: 'subscriber_cta_pop',
    name: 'Botão Inscrever-se com Partículas',
    category: 'cta',
    durationSec: 3.5,
    code: `// Remotion Component: SubscribeCTA
export function SubscribeCTA({ channelName = "@lucasgabrieldev" }) {
  return (
    <div className="absolute bottom-20 right-20 flex items-center gap-3 bg-zinc-950/90 border border-red-500/50 px-6 py-3.5 rounded-full shadow-[0_0_35px_rgba(239,68,68,0.4)] animate-bounce">
      <span className="text-red-500 text-lg">🔔</span>
      <span className="text-white font-bold text-sm">INSCREVA-SE</span>
      <span className="text-xs bg-red-600 text-white font-black px-2 py-0.5 rounded-full">FREE</span>
    </div>
  );
}`,
  },
  {
    id: 'growth_metric_chart',
    name: 'Gráfico de Crescimento Animado',
    category: 'chart',
    durationSec: 5.0,
    code: `// Remotion Component: GrowthChart
export function GrowthChart({ metric = "+340% Retenção", label = "Impacto do GalaxyCut AI" }) {
  return (
    <div className="absolute top-20 right-20 bg-black/85 border border-emerald-500/40 p-5 rounded-2xl shadow-[0_0_40px_rgba(16,185,129,0.3)]">
      <div className="text-xs text-zinc-400 uppercase font-mono">{label}</div>
      <div className="text-3xl font-black text-emerald-400 my-1">{metric}</div>
      <div className="w-48 h-2 bg-zinc-800 rounded-full overflow-hidden">
        <div className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 w-4/5 animate-pulse" />
      </div>
    </div>
  );
}`,
  },
  {
    id: 'kinetic_punch_word',
    name: 'Palavra de Impacto Cinético',
    category: 'kinetic_text',
    durationSec: 1.5,
    code: `// Remotion Component: KineticWord
export function KineticWord({ word = "INACREDITÁVEL!" }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <span className="text-6xl font-black italic tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 via-red-500 to-purple-500 drop-shadow-[0_10px_20px_rgba(0,0,0,0.9)] scale-110">
        {word}
      </span>
    </div>
  );
}`,
  },
];

interface RemotionCodeStudioProps {
  onInsertToTimeline?: (componentName: string, durationSec: number) => void;
  defaultCode?: string;
}

export function RemotionCodeStudio({ onInsertToTimeline, defaultCode }: RemotionCodeStudioProps) {
  const [templates, setTemplates] = useState(DEFAULT_MOTION_TEMPLATES);
  const [selectedTemplate, setSelectedTemplate] = useState(DEFAULT_MOTION_TEMPLATES[0]);
  const [currentCode, setCurrentCode] = useState(defaultCode || DEFAULT_MOTION_TEMPLATES[0].code);
  const [aiPrompt, setAiPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [insertSuccess, setInsertSuccess] = useState(false);

  const handleSelectTemplate = (tmpl: MotionGraphicTemplate) => {
    setSelectedTemplate(tmpl);
    setCurrentCode(tmpl.code);
  };

  const handleGenerateAiCode = () => {
    if (!aiPrompt.trim()) return;
    setIsGenerating(true);

    setTimeout(() => {
      const generatedCode = `// Componente Gerado pelo Agente Coder para: "${aiPrompt}"
export function CustomGraphic() {
  return (
    <div className="absolute bottom-20 left-1/2 -translate-x-1/2 bg-black/90 border border-cyan-400/50 p-6 rounded-3xl shadow-[0_0_50px_rgba(6,182,212,0.4)] flex items-center gap-4">
      <span className="text-3xl animate-spin">✨</span>
      <div>
        <h4 className="text-lg font-black text-white uppercase tracking-wider">${aiPrompt}</h4>
        <p className="text-xs text-cyan-300 font-mono">Renderizado via Remotion Engine no GalaxyCut AI</p>
      </div>
    </div>
  );
};`;
      setCurrentCode(generatedCode);
      setIsGenerating(false);
      setAiPrompt('');
    }, 1200);
  };

  const handleInsert = () => {
    onInsertToTimeline?.(selectedTemplate.name, selectedTemplate.durationSec);
    setInsertSuccess(true);
    setTimeout(() => setInsertSuccess(false), 2000);
  };

  return (
    <div className="h-full flex flex-col bg-white overflow-hidden">
      {/* Studio Header */}
      <div className="px-5 py-3 border-b border-[#e4e8ef] bg-white flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#eff6ff] border border-[#c7d6fe] flex items-center justify-center">
            <Code2 className="w-4 h-4 text-[#4d6bfe]" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#333333] flex items-center gap-2">
              Remotion Studio
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#f2f4f7] text-[#8a8f99] border border-[#e4e8ef]">
                Code-to-Video
              </span>
            </h3>
            <p className="text-xs text-[#8a8f99] mt-0.5">
              O agente escreve animações React/TSX e Canvas diretamente na timeline
            </p>
          </div>
        </div>

        <button
          onClick={handleInsert}
          className="px-4 py-2 rounded-lg bg-[#4d6bfe] hover:bg-[#3a56e8] text-white text-xs font-medium transition-colors flex items-center gap-2"
        >
          {insertSuccess ? (
            <span className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5" /> Inserido na timeline</span>
          ) : (
            <>
              <Download className="w-3.5 h-3.5" />
              <span>Inserir na faixa de motion</span>
              <span className="text-[10px] opacity-75 font-mono">({selectedTemplate.durationSec}s)</span>
            </>
          )}
        </button>
      </div>

      {/* AI Prompt Input Bar */}
      <div className="p-3 border-b border-[#e4e8ef] bg-[#f9fbff] flex items-center gap-2">
        <Sparkles className="w-3.5 h-3.5 text-[#4d6bfe] shrink-0" />
        <input
          type="text"
          placeholder="Peça ao Agente Coder (Ex: crie um contador de inscritos neon com som de glitch)…"
          value={aiPrompt}
          onChange={(e) => setAiPrompt(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleGenerateAiCode()}
          className="flex-1 bg-white border border-[#d5dae3] focus:border-[#4d6bfe] rounded-lg px-3 py-2 text-sm text-[#333333] outline-none placeholder:text-[#b9c0cc] transition-colors"
        />
        <button
          onClick={handleGenerateAiCode}
          disabled={isGenerating || !aiPrompt.trim()}
          className="px-3.5 py-2 rounded-lg bg-[#4d6bfe] hover:bg-[#3a56e8] disabled:bg-[#d5dae3] text-white text-xs font-medium transition-all flex items-center gap-1.5 shrink-0"
        >
          {isGenerating ? 'Gerando…' : 'Gerar código com IA'}
        </button>
      </div>

      {/* Main Workspace: Template Picker + Code Editor + Live Visual Preview */}
      <div className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* Templates Sidebar (3 cols) */}
        <div className="col-span-3 border-r border-[#e8ebf3] bg-[#f9fbff] p-3 overflow-y-auto space-y-1.5 timeline-scroll">
          <span className="text-xs text-[#8a8f99] block mb-1.5">
            Componentes prontos
          </span>
          {templates.map((tmpl) => (
            <div
              key={tmpl.id}
              onClick={() => handleSelectTemplate(tmpl)}
              className={`p-3 rounded-xl border cursor-pointer transition-all ${
                selectedTemplate.id === tmpl.id
                  ? 'bg-white border-[#4d6bfe] shadow-[0_1px_3px_rgba(20,30,70,0.06)]'
                  : 'bg-white border-[#e4e8ef] hover:border-[#c7d6fe]'
              }`}
            >
              <div className="font-medium text-xs truncate text-[#333333]">{tmpl.name}</div>
              <div className="flex items-center justify-between text-[10px] text-[#8a8f99] mt-1">
                <span className="capitalize">{tmpl.category.replace('_', ' ')}</span>
                <span className="font-mono">{tmpl.durationSec}s</span>
              </div>
            </div>
          ))}
        </div>

        {/* Code View (5 cols) */}
        <div className="col-span-5 border-r border-[#e4e8ef] bg-[#f7f8fa] flex flex-col">
          <div className="px-4 py-1.5 bg-[#f2f4f7] border-b border-[#e4e8ef] text-[11px] text-[#8a8f99] font-mono flex items-center justify-between">
            <span>Editor React / TSX</span>
            <span className="text-[#4d6bfe]">Remotion 4.0</span>
          </div>
          <textarea
            value={currentCode}
            onChange={(e) => setCurrentCode(e.target.value)}
            className="flex-1 w-full p-4 bg-transparent text-[#333333] font-mono text-[11px] leading-relaxed resize-none outline-none overflow-y-auto timeline-scroll"
            spellCheck={false}
          />
        </div>

        {/* Live Visual Canvas Preview (4 cols) */}
        <div className="col-span-4 bg-[#f2f4f7] flex flex-col p-5 items-center justify-center relative overflow-hidden">
          <div className="text-[11px] text-[#8a8f99] font-mono absolute top-3 left-5">
            PREVIEW DE RENDERIZAÇÃO
          </div>

          <div className="w-full aspect-video rounded-xl bg-[#1e1f20] border border-[#e4e8ef] flex items-center justify-center relative shadow-[0_4px_16px_rgba(20,30,70,0.10)] overflow-hidden">
            {/* Dynamic Simulated Render */}
            {selectedTemplate.id === 'neon_lower_third' && (
              <div className="absolute bottom-4 left-4 flex items-center gap-2 bg-black/80 border border-purple-500/50 p-2.5 rounded-xl shadow-lg">
                <div className="w-1.5 h-7 bg-cyan-400 rounded-full" />
                <div>
                  <div className="text-xs font-black text-white">GALAXYCUT AI</div>
                  <div className="text-[8px] font-mono text-cyan-300">AGENT-NATIVE VIDEO EDITOR</div>
                </div>
              </div>
            )}

            {selectedTemplate.id === 'subscriber_cta_pop' && (
              <div className="absolute bottom-4 right-4 flex items-center gap-1.5 bg-zinc-950 border border-red-500/60 px-3 py-1.5 rounded-full shadow-lg">
                <span className="text-red-500 text-xs">🔔</span>
                <span className="text-[10px] text-white font-bold">INSCREVER-SE</span>
              </div>
            )}

            {selectedTemplate.id === 'growth_metric_chart' && (
              <div className="absolute top-4 right-4 bg-black/90 border border-emerald-500/40 p-2.5 rounded-xl">
                <div className="text-[8px] text-zinc-400 font-mono">+340% RETENÇÃO</div>
                <div className="w-24 h-1.5 bg-zinc-800 rounded-full mt-1 overflow-hidden">
                  <div className="h-full bg-emerald-400 w-4/5" />
                </div>
              </div>
            )}

            {selectedTemplate.id === 'kinetic_punch_word' && (
              <div className="text-2xl font-black italic text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 via-red-500 to-purple-500">
                INACREDITÁVEL!
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
