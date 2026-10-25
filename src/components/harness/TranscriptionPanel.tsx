'use client';

/**
 * [t59] COPILOTO V3 P2 — EDIÇÃO POR TRANSCRIÇÃO: o caminho de entrada do
 * texto, não do waveform. A transcrição (legendas com tempos por palavra,
 * gravadas pelo applyCaptionPreset desde o C1 desta entrega) vira TEXTO
 * CLICÁVEL: clique na palavra → o clipe de legenda correspondente
 * seleciona (timelineSelectedId t51 → ClipPropertiesPanel edita) e o
 * playhead SEEKA pro tempo exato da fala.
 *
 * Fronteiras honestas (régua da casa):
 * - Sem legendas → estado vazio que CONFESSA + CTA "Transcrever com o
 *   agente" — despachado pela ponte t54/C5 (requestAgentTurn): mesmo chat,
 *   mesmo plano t24, mesmo revert t25. Zero bypass do ciclo (d3 da spec t54).
 * - Legendas SEM words (sem tempos por palavra) → segmento clicável com
 *   granularidade de CLIPE (início do segmento) + nota honesta de como
 *   ganhar granularidade por palavra. Nada de tempo proporcional fingido.
 * - A edição em si vive onde sempre viveu: ClipPropertiesPanel (t51) na aba
 *   Timeline e o chat do agente — o painel é o CAMINHO DE ENTRADA.
 */

import React, { useMemo } from 'react';
import { Captions, MessageSquareQuote, ArrowRight } from 'lucide-react';
import type { HarnessClip } from '@/lib/editor/harnessExportBridge';

interface TranscriptionPanelProps {
  /** Clipes da timeline do harness — a fonte é a T1 (legendas com words). */
  clips: HarnessClip[];
  /** [t51] clipe selecionado — o segmento correspondente acende. */
  selectedClipId?: string | null;
  /** Clique na palavra: seleciona o clipe da legenda correspondente. */
  onSelectClip: (id: string | null) => void;
  /** Seek do playhead pro tempo ABSOLUTO da palavra (s). */
  onSeek: (sec: number) => void;
  /** [t54/C5] ponte painel→agente: o CTA despacha TURNO pela máquina do chat. */
  onRequestAgent?: (text: string) => void;
  /** Abre a aba Timeline com o clipe já selecionado (o painel de
   * propriedades t51 edita o trecho). */
  onOpenInTimeline?: () => void;
}

/** Palavra com tempo absoluto na timeline, agrupada por segmento (clipe). */
interface SegmentWords {
  clipId: string;
  clipStart: number;
  clipEnd: number;
  /** [w, absStart] — absStart = clip.startSec + w.s (convenção KaraokeWord). */
  words: { w: string; abs: number }[];
  /** sem words no clipe: o texto inteiro com granularidade de segmento */
  plainText?: string;
  hasWordTimes: boolean;
}

function fmtTC(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`;
}

export function TranscriptionPanel({
  clips,
  selectedClipId,
  onSelectClip,
  onSeek,
  onRequestAgent,
  onOpenInTimeline,
}: TranscriptionPanelProps) {
  /** T1 em ordem temporal — legendas de verdade (sticker de retention t39
   *  NÃO é legenda: a mesma régua do applyCaptionPreset 'none'). */
  const segments: SegmentWords[] = useMemo(() => {
    const caps = clips
      .filter(
        (c) =>
          c.trackIndex === 2 &&
          (c as any).text &&
          !(c as any).sticker &&
          typeof (c as any).text.content === 'string' &&
          (c as any).text.content.trim().length > 0,
      )
      .sort((a, b) => a.startSec - b.startSec);
    return caps.map((c) => {
      const tw = (c as any).text.words as { w?: string; s?: number }[] | undefined;
      const start = Number(c.startSec) || 0;
      const words = Array.isArray(tw)
        ? tw
            .filter((w) => typeof w?.w === 'string' && w.w.trim() && Number.isFinite(Number(w?.s)))
            .map((w) => ({ w: String(w.w), abs: start + (Number(w.s) || 0) }))
        : [];
      return {
        clipId: c.id,
        clipStart: start,
        clipEnd: start + (Number(c.durationSec) || 0),
        words,
        plainText: words.length ? undefined : String((c as any).text.content),
        hasWordTimes: words.length > 0,
      };
    });
  }, [clips]);

  const totalWords = useMemo(() => segments.reduce((n, s) => n + s.words.length, 0), [segments]);

  /* ---------------- estado vazio honesto + CTA pela ponte t54/C5 -------- */
  if (segments.length === 0) {
    return (
      <div className="h-full overflow-auto bg-[var(--s0)] p-6">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-4 rounded-xl border border-[var(--b1)] bg-[var(--s1)] p-8 text-center">
          <Captions className="h-10 w-10 text-[var(--gc-blue)]" aria-hidden />
          <div>
            <h2 className="text-lg font-semibold text-[var(--t0)]">Ainda não há transcrição neste projeto</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--t2)]">
              A transcrição aparece aqui quando as legendas têm tempos por palavra (word-sync). Gere com o agente:
              ele transcreve o áudio, cria as legendas e aí cada palavra vira clicável — clique seleciona o trecho
              correspondente da timeline.
            </p>
          </div>
          {onRequestAgent ? (
            <button
              type="button"
              onClick={() =>
                onRequestAgent(
                  'Transcreva o áudio do projeto palavra por palavra e crie as legendas sincronadas: ' +
                    'subtitle_generate_word_sync no áudio principal e depois subtitle_apply_preset com os segments ' +
                    '(os tempos por palavra ficam gravados nas legendas). Depois disto eu edito os trechos clicando nas palavras da aba Transcrição.',
                )
              }
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--gc-blue)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
            >
              <MessageSquareQuote className="h-4 w-4" aria-hidden />
              Transcrever com o agente
            </button>
          ) : (
            <p className="text-xs text-[var(--t2)]">Peça ao agente no chat: &quot;transcreva o áudio e gere as legendas sincronadas&quot;.</p>
          )}
        </div>
      </div>
    );
  }

  /* ---------------- a transcrição viva: palavras clicáveis -------------- */
  return (
    <div className="h-full overflow-auto bg-[var(--s0)]">
      <div className="mx-auto max-w-3xl p-6">
        <header className="mb-4 flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-semibold text-[var(--t0)]">Transcrição</h2>
          <p className="text-xs text-[var(--t2)]">
            {segments.length} segmento(s){totalWords > 0 ? ` · ${totalWords} palavras` : ' · sem tempos por palavra'} — clique numa
            palavra pra selecionar o trecho e mover o playhead
          </p>
        </header>

        {totalWords === 0 && (
          <p className="mb-4 rounded-lg border border-[var(--b1)] bg-[var(--s1)] p-3 text-xs leading-relaxed text-[var(--t2)]">
            Estas legendas não têm tempos por palavra (foram criadas antes do word-sync ou sem ele) — o clique seleciona o
            segmento inteiro pelo início dele. Pra clicar palavra por palavra, gere de novo com o agente
            (subtitle_generate_word_sync + subtitle_apply_preset): os tempos ficam gravados nas legendas.
          </p>
        )}

        <div className="flex flex-col gap-3">
          {segments.map((seg) => {
            const selected = seg.clipId === selectedClipId;
            return (
              <section
                key={seg.clipId}
                className={`rounded-xl border p-4 transition-colors ${
                  selected ? 'border-[var(--gc-blue)] bg-[var(--s1)]' : 'border-[var(--b1)] bg-[var(--s1)]'
                }`}
                aria-label={`Segmento ${fmtTC(seg.clipStart)} — ${seg.hasWordTimes ? `${seg.words.length} palavras` : 'sem tempos por palavra'}`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectClip(seg.clipId);
                      onSeek(seg.clipStart);
                    }}
                    className="font-mono text-xs text-[var(--gc-blue)] hover:underline"
                    title="Selecionar o trecho e mover o playhead pro começo do segmento"
                  >
                    {fmtTC(seg.clipStart)}
                  </button>
                  {selected && onOpenInTimeline && (
                    <button
                      type="button"
                      onClick={onOpenInTimeline}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--b1)] px-2 py-0.5 text-[11px] text-[var(--t1)] transition-colors hover:border-[var(--gc-blue)] hover:text-[var(--gc-blue)]"
                      title="Abrir a aba Timeline com este trecho selecionado (painel de propriedades)"
                    >
                      Editar na Timeline <ArrowRight className="h-3 w-3" aria-hidden />
                    </button>
                  )}
                </div>

                {seg.hasWordTimes ? (
                  <p className="flex flex-wrap gap-x-1 gap-y-1.5 text-[15px] leading-snug text-[var(--t0)]">
                    {seg.words.map((w, i) => (
                      <button
                        key={`${seg.clipId}-${i}`}
                        type="button"
                        onClick={() => {
                          onSelectClip(seg.clipId);
                          onSeek(w.abs);
                        }}
                        className="rounded px-0.5 transition-colors hover:bg-[var(--gc-blue)]/20 hover:text-[var(--gc-blue)]"
                        title={`${fmtTC(w.abs)} — selecionar o trecho e mover o playhead pra esta palavra`}
                      >
                        {w.w}
                      </button>
                    ))}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectClip(seg.clipId);
                      onSeek(seg.clipStart);
                    }}
                    className="text-left text-[15px] leading-snug text-[var(--t0)] transition-colors hover:text-[var(--gc-blue)]"
                    title="Selecionar o trecho e mover o playhead pro começo do segmento"
                  >
                    {seg.plainText}
                  </button>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
