'use client';

import React, { useMemo, useState } from 'react';
import { DEFAULT_STYLE_PRESETS, styleDnaEngine } from '@/lib/agent/styleDna';
import { StyleDnaMetrics } from '@/lib/agent/types';
import { Dna, Sliders, Volume2, Video, Check, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';

/** Mídia de referência estrutural — o workspace passa MediaItem[] da aba
 * Mídia; ninguém importa ninguém (mesma régua do ProjectClipLike da lib C2). */
export interface StyleRefMedia {
  name: string;
  kind?: string;
  objectUrl?: string;
}

interface StyleDnaPanelProps {
  /** [t54/C5] legado (pré-turno): mantido por compat — nenhum caller da
   * árvore usa hoje (era console.log teatro no workspace), mas a prop
   * pública não quebra sem decreto. */
  onApplyStyle?: (style: StyleDnaMetrics) => void;
  /** [t54/C5] O 1 clique vira TURNO do agente (spec §5, d3): o botão
   * "Aplicar à Edição" despacha a mensagem pelo MESMO dispatcher do chat
   * do harness → agente propõe o PLANO (t24) → usuário aprova → executa
   * → revertível (t25). Zero bypass do ciclo de confiança. */
  onRequestAgent?: (text: string) => void;
  /** [t54/C5] biblioteca de mídias importadas (aba Mídia) — alimenta o
   * dropdown "analisar referência da biblioteca" (spec §5). */
  mediaLibrary?: StyleRefMedia[];
}

/** Rótulo humano do método de medição (provenance → UI, spec §3/§5). */
const METHOD_LABELS: Record<string, string> = {
  pcm_silence_proxy: 'medido · proxy de cortes por silêncio/fala no PCM',
  lufs_nonspeech: 'medido · LUFS BS.1770-4 nos trechos sem fala',
  rms_delta_proxy: 'medido · ΔdB RMS música-sola vs música-com-fala',
  transient_count: 'medido · transientes sobre o envelope local',
  rgb_histogram: 'medido · histograma RGB de frames amostrados',
  derived: 'derivado · das métricas medidas',
  nearest_theme: 'derivado · tema vizinho-mais-próximo da paleta',
  exact_project: 'exato · lido da sua edição real',
  not_measured_v1: 'não medido no v1 (§7 da spec-t54)',
  preset: 'preset da casa (não medido)',
};

function methodLabel(key?: string): string | null {
  if (!key) return null;
  return METHOD_LABELS[key] ?? key;
}

/** mini-rótulo de método embaixo do número (spec §5: "a honestidade vira UI").
 * [lint] mora AQUI, fora do render: um componente criado dentro do render é
 * recriado a cada render (o React remonta a árvore inteira por nada). */
function Method({ k }: { k?: string }) {
  const label = methodLabel(k);
  if (!label) return null;
  return <span className="block text-[10px] text-[var(--t3)] mt-0.5 font-mono">{label}</span>;
}

export function StyleDnaPanel({ onApplyStyle, onRequestAgent, mediaLibrary }: StyleDnaPanelProps) {
  const [styles, setStyles] = useState<StyleDnaMetrics[]>(() => {
    try {
      const all = styleDnaEngine.getAllStyles();
      return all && all.length > 0 ? all : DEFAULT_STYLE_PRESETS;
    } catch {
      return DEFAULT_STYLE_PRESETS;
    }
  });

  const [selectedStyle, setSelectedStyle] = useState<StyleDnaMetrics>(styles[0] || DEFAULT_STYLE_PRESETS[0]);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [analyzeNote, setAnalyzeNote] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const [dispatched, setDispatched] = useState<string | null>(null);
  const [refMedia, setRefMedia] = useState('');

  // referências analisáveis: vídeo/áudio da biblioteca (o PCM é o sinal
  // central da medição — imagem pura não tem ritmo/ducking pra medir)
  const refCandidates = useMemo(
    () => (mediaLibrary ?? []).filter((m) => m.kind === 'video' || m.kind === 'audio'),
    [mediaLibrary],
  );

  /** [t54/C5] selecionar um perfil NÃO aplica nada — só mostra as métricas
   * (o rótulo "Aplicado à timeline" do handleApply antigo era teatro: o
   * clique na lista nunca tocou na timeline). Aplicar é o botão explícito,
   * e ele despacha um TURNO do agente. */
  const handleSelect = (style: StyleDnaMetrics) => {
    setSelectedStyle(style);
    setDispatched(null);
  };

  const handleApply = (style: StyleDnaMetrics) => {
    setSelectedStyle(style);
    if (onRequestAgent) {
      // o turno do agente: plano t24 visível, aprovação, revert t25 —
      // a designação literal ("via toolExecutor DENTRO do ciclo")
      onRequestAgent(
        `Aplique o Style DNA "${style.styleName}" (id ${style.id}) à edição atual usando a tool style_apply_dna_to_timeline com style_dna_id "${style.id}" — mostre o plano antes de executar e aplique os 4 blocos (pacing, sound, subtitles, motion).`,
      );
      setDispatched(`Turno despachado pro agente aplicar o DNA "${style.styleName}" — o plano aparece no chat; nada muda sem sua aprovação (revertível).`);
      return;
    }
    // fallback legado (sem dispatcher na árvore: nenhum caller)
    if (onApplyStyle) onApplyStyle(style);
    setApplied(true);
    setTimeout(() => setApplied(false), 2000);
  };

  const handleAnalyzeRef = () => {
    const item = refCandidates.find((m) => (m.objectUrl ?? m.name) === refMedia);
    if (!item || !onRequestAgent) return;
    const name = item.name.replace(/\.[^.]+$/, '');
    onRequestAgent(
      `Extraia o Style DNA da referência "${item.name}" (mídia importada na biblioteca) usando a tool style_extract_from_finished_video com reference_media_url "${item.objectUrl ?? item.name}" e style_name "DNA de ${name}" — me mostre os números medidos de cada métrica e salve o perfil.`,
    );
    setDispatched(`Turno despachado pro agente analisar "${item.name}" (decode do áudio + amostra de frames) — os números chegam no chat e o perfil é salvo na lista.`);
  };

  const handleAnalyzeYoutube = () => {
    if (!youtubeUrl.trim()) return;
    // [t54/C5] a promessa falsa "disponível no app desktop com mídia
    // importada" MORREU (spec §4.1): hoje o que existe de verdade é a
    // referência IMPORTADA na aba Mídia (dropdown acima) — e no desktop o
    // caminho honesto é ytgrap por pedido explícito (régua t36).
    setAnalyzeNote(
      'Não baixamos vídeos de YouTube automaticamente (decisão sua, não nossa). Dois caminhos reais: (1) importe o arquivo do vídeo na aba Mídia e use "Analisar referência da biblioteca" acima — a medição é real e local; (2) no app desktop, peça ao agente para baixar com ytgrap via system_run_command e depois analisar.',
    );
  };

  const pacing = selectedStyle?.pacing || {
    targetAvgShotDurationSec: 2.2,
    silenceCutoffThresholdSec: 0.2,
    jumpCutFrequencyPercent: 85,
    zoomInIntervalSec: 4.0,
    zoomScaleDefault: 1.15,
  };

  const sound = selectedStyle?.soundDesign || {
    backgroundMusicLufs: -24,
    voiceDuckingAttenuationDb: -12,
    sfxFrequencyPerMinute: 3.5,
    riserBuildDurationSec: 1.5,
    favoriteSfxCategories: ['whoosh', 'impact'],
  };

  const prov = selectedStyle?.provenance;

  return (
    <div className="h-full flex flex-col bg-[var(--s0)] font-sans text-sm text-[var(--t1)] select-none overflow-hidden">
      {/* Header */}
      <div className="px-4 py-2 border-b border-[var(--b1)] bg-[var(--s0)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Dna className="w-3.5 h-3.5 text-[var(--t2)]" />
          <span className="font-medium text-[13px] text-[var(--t1)]">Style DNA Engine</span>
          <span className="text-xs text-[var(--t2)]">Mapeamento de ritmo e áudio</span>
        </div>

        {applied && (
          <span className="text-xs text-[var(--ok)] flex items-center gap-1">
            <Check className="w-3.5 h-3.5" /> Aplicado à timeline
          </span>
        )}
      </div>

      {/* Main 2-Pane Content */}
      <div className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* Left Column: Extração & Perfis (5 cols) */}
        <div className="col-span-5 border-r border-[var(--b1)] bg-[var(--s1)] p-4 space-y-4 overflow-y-auto timeline-scroll">
          {/* [t54/C5] Analisar referência da BIBLIOTECA — a jornada real:
              mídia importada → medição (PCM + frames) → DNA salvo */}
          <div className="p-3.5 rounded-xl bg-[var(--s0)] border border-[var(--b1)] space-y-2.5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--t1)]">
              <Video className="w-4 h-4 text-[var(--gc-blue)]" />
              <span>Analisar referência da biblioteca</span>
            </div>

            {refCandidates.length === 0 ? (
              <p className="text-xs text-[var(--t2)] leading-relaxed bg-[var(--s2)] border border-[var(--b1)] rounded-lg p-2.5">
                Nenhuma mídia de vídeo/áudio importada ainda — importe o vídeo de referência na aba <span className="font-medium text-[var(--t1)]">Mídia</span> e ele aparece aqui pra análise (ritmo, LUFS, ducking, SFX e paleta medidos de verdade).
              </p>
            ) : (
              <div className="flex items-center gap-2">
                <select
                  value={refMedia}
                  onChange={(e) => setRefMedia(e.target.value)}
                  aria-label="Mídia de referência para analisar"
                  className="flex-1 h-auto px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[13px] text-[var(--t1)] outline-none focus:border-[var(--gc-blue)] focus:ring-2 focus:ring-[var(--gc-blue)]/15 transition-shadow max-w-[220px] truncate"
                >
                  <option value="">Escolher mídia…</option>
                  {refCandidates.map((m) => (
                    <option key={m.objectUrl ?? m.name} value={m.objectUrl ?? m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAnalyzeRef}
                  disabled={!refMedia}
                  className="px-3 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:bg-[var(--b2)] text-white font-medium text-xs transition-all btn-tactile shrink-0"
                >
                  Analisar e extrair
                </button>
              </div>
            )}
          </div>

          {/* URL de vídeo — nota honesta SEM promessa falsa (spec §4.1) */}
          <div className="p-3.5 rounded-xl bg-[var(--s0)] border border-[var(--b1)] space-y-2.5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--t1)]">
              <Video className="w-4 h-4 text-[var(--gc-blue)]" />
              <span>Desconstruir URL de vídeo</span>
            </div>

            <div className="flex items-center gap-2">
              <Input
                type="text"
                placeholder="https://youtube.com/watch?v=…"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                className="h-auto w-auto flex-1 px-3 py-2 rounded-lg bg-[var(--s0)] dark:bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] placeholder:text-[var(--t3)] outline-none focus:border-[var(--gc-blue)] focus:ring-2 focus:ring-[var(--gc-blue)]/15 focus-visible:border-[var(--gc-blue)] focus-visible:ring-2 shadow-none transition-shadow text-[13px] md:text-[13px]"
              />
              <button
                type="button"
                onClick={handleAnalyzeYoutube}
                disabled={!youtubeUrl.trim()}
                className="px-3 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:bg-[var(--b2)] text-white font-medium text-xs transition-all btn-tactile shrink-0"
              >
                Extrair
              </button>
            </div>
            {analyzeNote && (
              <p className="text-xs text-[var(--t2)] leading-relaxed bg-[var(--s2)] border border-[var(--b1)] rounded-lg p-2.5">
                {analyzeNote}
              </p>
            )}
          </div>

          {/* Confirmação de turno despachado (o resultado chega no chat) */}
          {dispatched && (
            <p className="text-xs text-[var(--gc-blue)] leading-relaxed bg-[var(--s2)] border border-[var(--gc-blue)]/30 rounded-lg p-2.5 flex items-start gap-1.5">
              <Loader2 className="w-3.5 h-3.5 mt-0.5 shrink-0 animate-spin" />
              <span>{dispatched}</span>
            </p>
          )}

          {/* Style Presets List */}
          <div className="space-y-2">
            <span className="text-xs text-[var(--t2)] block px-1">
              Perfis salvos ({styles.length})
            </span>

            <div className="space-y-1.5">
              {styles.map((style) => {
                const isSel = selectedStyle.id === style.id;
                return (
                  <div
                    key={style.id}
                    onClick={() => handleSelect(style)}
                    className={`p-3 rounded-xl border cursor-pointer transition-all btn-tactile ${
                      isSel
                        ? 'bg-[var(--s0)] border-[var(--gc-blue)] shadow-[0_1px_3px_rgba(20,30,70,0.06)]'
                        : 'bg-[var(--s0)] border-[var(--b1)] hover:border-[var(--acc-border)]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-0.5 gap-2">
                      <span className={`font-medium truncate text-[13px] ${isSel ? 'text-[var(--acc-text)]' : 'text-[var(--t1)]'}`}>{style.styleName}</span>
                      <span className="text-[10px] font-mono text-[var(--gc-blue)] shrink-0">
                        {style.pacing.targetAvgShotDurationSec}s/corte
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-[var(--t2)] line-clamp-1">{style.author ?? (style.sourceType === 'analyzed_reference' ? 'referência analisada' : style.sourceType === 'user_created' ? 'seu projeto' : 'preset da casa')}</p>
                      {style.sourceType === 'analyzed_reference' && (
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[var(--s2)] border border-[var(--b1)] text-[var(--t2)] shrink-0">medido</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Style Metrics Breakdown (7 cols) */}
        <div className="col-span-7 p-6 bg-[var(--s0)] space-y-5 overflow-y-auto timeline-scroll">
          <div className="border-b border-[var(--b1)] pb-4 flex items-center justify-between">
            <div>
              <h3 className="text-[15px] font-semibold text-[var(--t1)]">{selectedStyle.styleName}</h3>
              <p className="text-xs text-[var(--t2)] mt-0.5">{selectedStyle.author ?? (selectedStyle.sourceType === 'analyzed_reference' ? 'DNA extraído de referência medida' : selectedStyle.sourceType === 'user_created' ? 'DNA exportado do seu projeto' : 'preset da casa')}</p>
            </div>

            <button
              type="button"
              onClick={() => handleApply(selectedStyle)}
              className="px-4 py-1.5 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white font-medium text-xs transition-all btn-tactile"
            >
              Aplicar à Edição
            </button>
          </div>

          {/* Pacing Breakdown */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--t1)]">
              <Sliders className="w-4 h-4 text-[var(--gc-blue)]" />
              <span>Ritmo e cortes de cena</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-sm">
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Duração média por tomada</span>
                <span className="font-medium">{pacing.targetAvgShotDurationSec}s</span>
                <Method k={prov?.pacing?.targetAvgShotDurationSec} />
              </div>
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Corte de silêncio</span>
                <span className="font-medium">{pacing.silenceCutoffThresholdSec}s</span>
                <Method k={prov?.pacing?.silenceCutoffThresholdSec} />
              </div>
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Frequência de jump-cuts</span>
                <span className="font-medium">{pacing.jumpCutFrequencyPercent}%</span>
                <Method k={prov?.pacing?.jumpCutFrequencyPercent} />
              </div>
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Intervalo de zoom dinâmico</span>
                <span className="font-medium">{pacing.zoomInIntervalSec}s ({pacing.zoomScaleDefault}x)</span>
                <Method k={prov?.pacing?.zoomInIntervalSec} />
              </div>
            </div>
          </div>

          {/* Sound Design Breakdown */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--t1)]">
              <Volume2 className="w-4 h-4 text-[var(--gc-blue)]" />
              <span>Áudio e auto-ducking</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-sm">
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Volume alvo da trilha (BGM)</span>
                <span className="font-medium">{sound.backgroundMusicLufs} LUFS</span>
                <Method k={prov?.soundDesign?.backgroundMusicLufs} />
              </div>
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Atenuação de voz (ducking)</span>
                <span className="font-medium">{sound.voiceDuckingAttenuationDb} dB</span>
                <Method k={prov?.soundDesign?.voiceDuckingAttenuationDb} />
              </div>
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Densidade de SFX por minuto</span>
                <span className="font-medium">{sound.sfxFrequencyPerMinute} efeitos</span>
                <Method k={prov?.soundDesign?.sfxFrequencyPerMinute} />
              </div>
              <div className="p-3 rounded-xl bg-[var(--s2)] border border-[var(--b1)]">
                <span className="text-[var(--t2)] block text-xs mb-0.5">Paleta do motion</span>
                <span className="font-medium flex items-center gap-1.5">
                  <span className="inline-block w-3 h-3 rounded-sm border border-[var(--b2)]" style={{ background: selectedStyle?.motionGraphics?.primaryColor ?? 'var(--b2)' }} />
                  <span className="inline-block w-3 h-3 rounded-sm border border-[var(--b2)]" style={{ background: selectedStyle?.motionGraphics?.secondaryColor ?? 'var(--b2)' }} />
                  <span className="font-mono text-xs">{selectedStyle?.motionGraphics?.primaryColor ?? '—'}</span>
                </span>
                <Method k={prov?.motionGraphics?.primaryColor} />
              </div>
            </div>
          </div>

          {/* Rodapé honesto: como este DNA nasceu */}
          <p className="text-[11px] text-[var(--t3)] leading-relaxed border-t border-[var(--b1)] pt-3">
            {selectedStyle.sourceType === 'analyzed_reference'
              ? 'DNA medido de uma referência real (áudio decodificado + frames amostrados) — cada número carrega o método embaixo de si.'
              : selectedStyle.sourceType === 'user_created'
                ? 'DNA exportado da sua própria edição (assinatura exata: cortes, legendas, motion e som reais do projeto).'
                : 'Preset da casa (valores de referência, não medidos de um vídeo). Extraia um DNA de referência pra ter números seus.'}
            {' '}Aplicar despacha um turno do agente — plano visível, nada muda sem sua aprovação, tudo revertível.
          </p>
        </div>
      </div>
    </div>
  );
}
