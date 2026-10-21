'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Download, Code2, Sparkles, Check } from 'lucide-react';

export interface MotionGraphicTemplate {
  id: string;
  name: string;
  category: 'lower_third' | 'kinetic_text' | 'chart' | 'cta' | 'explainer';
  code: string;
  durationSec: number;
}

/**
 * BIBLIOTECA (curadoria): pontos de partida prontos, escritos à mão.
 * NÃO são produção da sessão — ficam separados e rotulados como tal.
 */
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

/**
 * PRODUÇÃO DA SESSÃO (só o real): cada item é código que o agente de fato
 * gerou nesta sessão — via ferramenta (remotion_inject) ou via prompt deste
 * estúdio. Nada aqui é plantado: sem geração real, a lista fica vazia.
 */
export interface SessionRemotionProduction {
  id: string;
  code: string;
  origin: 'agent-tool' | 'studio-prompt';
  /** Prompt que originou (quando veio pelo prompt do estúdio). */
  prompt?: string;
  at: number;
}

/** Proveniência do que está no editor agora. */
type EditorSourceKind = 'library' | 'session' | 'manual';

interface RemotionCodeStudioProps {
  onInsertToTimeline?: (
    componentName: string,
    durationSec: number,
    origin: EditorSourceKind,
    code?: string
  ) => void;
  defaultCode?: string;
  /** Código injetado pelo agente (quando version muda, substitui o editor). */
  externalCode?: { code: string; version: number };
  /** Geração real por sub-agente: recebe o prompt, devolve o código TSX. */
  onGenerateCode?: (prompt: string) => Promise<string>;
  /** Histórico real de gerações da sessão (alimentado pelo workspace). */
  sessionProductions?: SessionRemotionProduction[];
  /** Registra geração bem-sucedida feita pelo prompt deste estúdio. */
  onSessionProduction?: (entry: { code: string; prompt: string }) => void;
}

/** Nome real extraído do código gerado (export function X) — sem inventar. */
function productionName(code: string): string {
  const m = code.match(/export\s+(?:default\s+)?function\s+([A-Z]\w+)/);
  return m ? m[1] : 'Componente do agente';
}

function timeAgo(at: number): string {
  const s = Math.max(1, Math.round((Date.now() - at) / 1000));
  if (s < 60) return `${s}s atrás`;
  if (s < 3600) return `${Math.round(s / 60)}min atrás`;
  return `${Math.round(s / 3600)}h atrás`;
}

export function RemotionCodeStudio({
  onInsertToTimeline,
  defaultCode,
  externalCode,
  onGenerateCode,
  sessionProductions = [],
  onSessionProduction,
}: RemotionCodeStudioProps) {
  const [templates] = useState(DEFAULT_MOTION_TEMPLATES);
  const [selectedTemplate, setSelectedTemplate] = useState(DEFAULT_MOTION_TEMPLATES[0]);
  const [selectedProductionId, setSelectedProductionId] = useState<string | null>(null);
  const [sourceKind, setSourceKind] = useState<EditorSourceKind>('library');
  const [currentCode, setCurrentCode] = useState(defaultCode || DEFAULT_MOTION_TEMPLATES[0].code);
  const [aiPrompt, setAiPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [insertSuccess, setInsertSuccess] = useState(false);

  // código vindo do agente substitui o editor — e é produção da sessão
  const lastExternalVersion = useRef(0);
  useEffect(() => {
    if (externalCode && externalCode.version > lastExternalVersion.current) {
      lastExternalVersion.current = externalCode.version;
      setCurrentCode(externalCode.code);
      setSourceKind('session');
      setSelectedProductionId(null); // é o mais recente da lista
    }
  }, [externalCode]);

  const handleSelectTemplate = (tmpl: MotionGraphicTemplate) => {
    setSelectedTemplate(tmpl);
    setSelectedProductionId(null);
    setCurrentCode(tmpl.code);
    setSourceKind('library');
  };

  const handleSelectProduction = (prod: SessionRemotionProduction) => {
    setSelectedProductionId(prod.id);
    setCurrentCode(prod.code);
    setSourceKind('session');
  };

  const handleEditorChange = (value: string) => {
    setCurrentCode(value);
    // qualquer edição manual muda a proveniência — honestidade primeiro
    if (sourceKind !== 'manual') setSourceKind('manual');
  };

  const handleGenerateAiCode = async () => {
    if (!aiPrompt.trim() || isGenerating) return;
    if (!onGenerateCode) {
      setGenError('Geração por IA requer um modelo configurado (Modelos & APIs).');
      return;
    }
    setIsGenerating(true);
    setGenError(null);
    try {
      const code = await onGenerateCode(aiPrompt.trim());
      // aceita código puro ou cercado por ```tsx ... ```
      const match = code.match(/```(?:tsx|jsx|ts|js)?\n?([\s\S]*?)```/);
      const clean = match ? match[1].trim() : code.trim();
      setCurrentCode(clean);
      setSourceKind('session');
      setSelectedProductionId(null);
      // registra na produção da sessão SÓ após sucesso real
      onSessionProduction?.({ code: clean, prompt: aiPrompt.trim() });
    } catch (e: any) {
      setGenError(e?.message || 'Falha ao gerar código.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleInsert = () => {
    if (!onInsertToTimeline) return; // sem handler, sem botão — nunca "inserido" falso
    let name: string;
    let duration: number;
    if (sourceKind === 'library') {
      name = selectedTemplate.name;
      duration = selectedTemplate.durationSec;
    } else if (sourceKind === 'session') {
      const prod = sessionProductions.find((p) => p.id === selectedProductionId);
      name = prod ? productionName(prod.code) : productionName(currentCode);
      duration = 3; // mesmo default da ferramenta remotion_inject do agente
    } else {
      name = productionName(currentCode);
      duration = 3;
    }
    onInsertToTimeline(name, duration, sourceKind, currentCode);
    setInsertSuccess(true);
    setTimeout(() => setInsertSuccess(false), 2000);
  };

  const sourceBadge =
    sourceKind === 'session'
      ? { label: 'FONTE: produção da sessão · agente', cls: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/30' }
      : sourceKind === 'library'
        ? { label: 'FONTE: biblioteca · curadoria (não é desta sessão)', cls: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/30' }
        : { label: 'FONTE: editado por você (não verificado pelo agente)', cls: 'text-zinc-500 bg-zinc-500/10 border-zinc-500/30' };

  return (
    <div className="h-full flex flex-col bg-[var(--s0)] overflow-hidden">
      {/* Studio Header */}
      <div className="px-5 py-3 border-b border-[var(--b1)] bg-[var(--s0)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[var(--acc-soft)] border border-[var(--acc-border)] flex items-center justify-center">
            <Code2 className="w-4 h-4 text-[var(--gc-blue)]" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--t1)] flex items-center gap-2">
              Remotion Studio
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--s2)] text-[var(--t2)] border border-[var(--b1)]">
                Code-to-Video
              </span>
            </h3>
            <p className="text-xs text-[var(--t2)] mt-0.5">
              O agente escreve animações React/TSX e Canvas diretamente na timeline
            </p>
          </div>
        </div>

        {onInsertToTimeline && (
          <button
            onClick={handleInsert}
            className="px-4 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white text-xs font-medium transition-colors flex items-center gap-2"
          >
            {insertSuccess ? (
              <span className="flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" /> Inserido ({sourceKind === 'library' ? 'rotulado: biblioteca' : sourceKind === 'session' ? 'produção da sessão' : 'manual'})
              </span>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>
                  {sourceKind === 'library' ? 'Inserir da biblioteca (rotulado)' : sourceKind === 'session' ? 'Inserir produção da sessão' : 'Inserir código editado'}
                </span>
                <span className="text-[10px] opacity-75 font-mono">
                  ({sourceKind === 'library' ? `${selectedTemplate.durationSec}s` : '3s'})
                </span>
              </>
            )}
          </button>
        )}
      </div>

      {/* AI Prompt Input Bar */}
      <div className="p-3 border-b border-[var(--b1)] bg-[var(--s1)] flex items-center gap-2">
        <Sparkles className="w-3.5 h-3.5 text-[var(--gc-blue)] shrink-0" />
        <input
          type="text"
          placeholder="Peça ao Agente Coder (Ex: crie um contador de inscritos neon com som de glitch)…"
          value={aiPrompt}
          onChange={(e) => setAiPrompt(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleGenerateAiCode()}
          className="flex-1 bg-[var(--s0)] border border-[var(--b2)] focus:border-[var(--gc-blue)] rounded-lg px-3 py-2 text-sm text-[var(--t1)] outline-none placeholder:text-[var(--t3)] transition-colors"
        />
        <button
          onClick={handleGenerateAiCode}
          disabled={isGenerating || !aiPrompt.trim()}
          className="px-3.5 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:bg-[var(--b2)] text-white text-xs font-medium transition-all flex items-center gap-1.5 shrink-0"
        >
          {isGenerating ? 'Gerando…' : 'Gerar código com IA'}
        </button>
      </div>

      {genError && (
        <div className="px-3 py-2 bg-[var(--err-soft)] border-b border-[var(--b1)] text-xs text-[var(--err)]">
          {genError}
        </div>
      )}

      {/* Main Workspace: Template Picker + Code Editor + Live Visual Preview */}
      <div className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* Sidebar: PRODUÇÃO DA SESSÃO (só o real) + BIBLIOTECA (curadoria) */}
        <div className="col-span-3 border-r border-[var(--b1)] bg-[var(--s1)] p-3 overflow-y-auto timeline-scroll">
          {/* ——— Produção da Sessão ——— */}
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-[var(--t1)]">Produção da sessão</span>
            <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
              só o real
            </span>
          </div>

          {sessionProductions.length === 0 ? (
            <div className="p-3 rounded-xl border border-dashed border-[var(--b2)] bg-[var(--s0)] text-[11px] text-[var(--t3)] leading-relaxed">
              Nada gerado pelo agente nesta sessão. Aqui só entra código que o agente
              escreveu de verdade — nada plantado.
            </div>
          ) : (
            <div className="space-y-1.5 mb-4">
              {sessionProductions
                .slice()
                .reverse()
                .map((prod) => (
                  <div
                    key={prod.id}
                    onClick={() => handleSelectProduction(prod)}
                    className={`p-3 rounded-xl border cursor-pointer transition-all ${
                      selectedProductionId === prod.id && sourceKind === 'session'
                        ? 'bg-[var(--s0)] border-emerald-500/60 shadow-[0_1px_3px_rgba(20,30,70,0.06)]'
                        : 'bg-[var(--s0)] border-[var(--b1)] hover:border-emerald-500/40'
                    }`}
                  >
                    <div className="font-medium text-xs truncate text-[var(--t1)]">{productionName(prod.code)}</div>
                    <div className="flex items-center justify-between text-[10px] text-[var(--t2)] mt-1">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {prod.origin === 'agent-tool' ? 'agente · ferramenta' : 'agente · teu prompt'}
                      </span>
                      <span className="font-mono">{timeAgo(prod.at)}</span>
                    </div>
                  </div>
                ))}
            </div>
          )}

          {/* ——— Biblioteca de Templates ——— */}
          <div className="flex items-center justify-between mb-1.5 mt-3">
            <span className="text-xs font-semibold text-[var(--t1)]">Biblioteca de templates</span>
            <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400">
              curadoria
            </span>
          </div>
          <div className="space-y-1.5">
            {templates.map((tmpl) => (
              <div
                key={tmpl.id}
                onClick={() => handleSelectTemplate(tmpl)}
                className={`p-3 rounded-xl border cursor-pointer transition-all ${
                  selectedTemplate.id === tmpl.id && sourceKind === 'library'
                    ? 'bg-[var(--s0)] border-[var(--gc-blue)] shadow-[0_1px_3px_rgba(20,30,70,0.06)]'
                    : 'bg-[var(--s0)] border-[var(--b1)] hover:border-[var(--acc-border)]'
                }`}
              >
                <div className="font-medium text-xs truncate text-[var(--t1)]">{tmpl.name}</div>
                <div className="flex items-center justify-between text-[10px] text-[var(--t2)] mt-1">
                  <span className="capitalize">{tmpl.category.replace('_', ' ')}</span>
                  <span className="font-mono">{tmpl.durationSec}s</span>
                </div>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-[var(--t3)] leading-relaxed mt-2 px-1">
            Pontos de partida prontos, feitos à mão — não são produção desta sessão.
            Inseridos na timeline com rótulo de biblioteca.
          </p>
        </div>

        {/* Code View (5 cols) */}
        <div className="col-span-5 border-r border-[var(--b1)] bg-[var(--s2)] flex flex-col">
          <div className="px-4 py-1.5 bg-[var(--s2)] border-b border-[var(--b1)] text-[11px] text-[var(--t2)] font-mono flex items-center justify-between">
            <span>Editor React / TSX</span>
            <span className="text-[var(--gc-blue)]">Remotion 4.0</span>
          </div>
          <div className="px-4 py-1 border-b border-[var(--b1)] bg-[var(--s2)]">
            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${sourceBadge.cls}`}>
              {sourceBadge.label}
            </span>
          </div>
          <textarea
            value={currentCode}
            onChange={(e) => handleEditorChange(e.target.value)}
            className="flex-1 w-full p-4 bg-transparent text-[var(--t1)] font-mono text-[11px] leading-relaxed resize-none outline-none overflow-y-auto timeline-scroll"
            spellCheck={false}
          />
        </div>

        {/* Live Visual Canvas Preview (4 cols) */}
        <div className="col-span-4 bg-[var(--s2)] flex flex-col p-5 items-center justify-center relative overflow-hidden">
          <div className="text-[11px] text-[var(--t2)] font-mono absolute top-3 left-5">
            PRÉVIA ILUSTRATIVA — não é o render real
          </div>

          <div className="w-full aspect-video rounded-xl bg-[var(--stage-canvas)] border border-[var(--b1)] flex items-center justify-center relative shadow-[0_4px_16px_rgba(20,30,70,0.10)] overflow-hidden">
            {/* A prévia ilustrativa só existe para os 4 templates curados —
                para código do agente ela seria mentira, então não desenhamos. */}
            {sourceKind === 'library' && selectedTemplate.id === 'neon_lower_third' && (
              <div className="absolute bottom-4 left-4 flex items-center gap-2 bg-black/80 border border-purple-500/50 p-2.5 rounded-xl shadow-lg">
                <div className="w-1.5 h-7 bg-cyan-400 rounded-full" />
                <div>
                  <div className="text-xs font-black text-white">GALAXYCUT AI</div>
                  <div className="text-[8px] font-mono text-cyan-300">AGENT-NATIVE VIDEO EDITOR</div>
                </div>
              </div>
            )}

            {sourceKind === 'library' && selectedTemplate.id === 'subscriber_cta_pop' && (
              <div className="absolute bottom-4 right-4 flex items-center gap-1.5 bg-zinc-950 border border-red-500/60 px-3 py-1.5 rounded-full shadow-lg">
                <span className="text-red-500 text-xs">🔔</span>
                <span className="text-[10px] text-white font-bold">INSCREVER-SE</span>
              </div>
            )}

            {sourceKind === 'library' && selectedTemplate.id === 'growth_metric_chart' && (
              <div className="absolute top-4 right-4 bg-black/90 border border-emerald-500/40 p-2.5 rounded-xl">
                <div className="text-[8px] text-zinc-400 font-mono">+340% RETENÇÃO</div>
                <div className="w-24 h-1.5 bg-zinc-800 rounded-full mt-1 overflow-hidden">
                  <div className="h-full bg-emerald-400 w-4/5" />
                </div>
              </div>
            )}

            {sourceKind === 'library' && selectedTemplate.id === 'kinetic_punch_word' && (
              <div className="text-2xl font-black italic text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 via-red-500 to-purple-500">
                INACREDITÁVEL!
              </div>
            )}

            {sourceKind !== 'library' && (
              <div className="px-6 text-center">
                <div className="text-[11px] text-[var(--t2)] leading-relaxed">
                  Sem prévia ilustrativa para código{' '}
                  {sourceKind === 'session' ? 'do agente' : 'editado por você'}.
                </div>
                <div className="text-[10px] text-[var(--t3)] leading-relaxed mt-1">
                  A prévia REAL fica no stage do editor: insira na timeline (V2) e veja ao vivo —
                  o mesmo desenho sai no vídeo exportado.
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
