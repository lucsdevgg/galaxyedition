'use client';

/**
 * [t52] MotionCatalogPreview — o catálogo de motion graphics com PREVIEW
 * ANIMADO.
 *
 * Pedido de campo (rodada 10): "o usuário VÊ o movimento antes de aplicar,
 * não lê o nome". Cada template da casa vira um mini-canvas que RODA a
 * animação em loop; o clique aplica o template pela mesma cadeia do select
 * do painel (parseCodeLayerSpec preservando headline/fundo/acentos).
 *
 * Régua da casa (preview≡export, t43): um ÚNICO rAF anima a UI — mas cada
 * frame desenhado continua a MESMA drawCodeLayer do export, função pura de
 * (spec, t). O rAF é fonte de TEMPO da prévia ao vivo (como o playhead do
 * player), nunca fonte de estado do vídeo. Zero Math.random/Date.now dentro
 * da codeLayer segue sendo lei nuclear — verificada por regex na prova.
 *
 * Gentileza com a UI: ~30fps (pula frames no tick) e o loop PAUSA quando o
 * catálogo está fechado (cancelAnimationFrame no cleanup — sem leak).
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  MOTION_TEMPLATES,
  MOTION_TEMPLATE_DESCRIPTION,
  drawCodeLayer,
  type MotionTemplate,
  type CodeLayerSpec,
} from '@/lib/editor/codeLayer';
import { Clapperboard } from 'lucide-react';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';

const LOOP_SEC = 2.8;

/** Spec de demonstração por template (o movimento que o usuário julga). */
function demoSpec(tpl: MotionTemplate): CodeLayerSpec {
  const spec: CodeLayerSpec = { template: tpl, headline: 'GALAXYCUT' };
  if (tpl === 'counter_badge' || tpl === 'counter_rich') {
    spec.headline = 'INSCRITOS';
    spec.countTo = 847;
  }
  if (tpl === 'counter_rich') {
    spec.suffix = '+';
    spec.easing = 'spring';
    spec.decimals = 0;
  }
  if (tpl === 'logo_stinger') spec.headline = 'GALAXY CUT';
  if (tpl === 'kinetic_mask' || tpl === 'word_pop' || tpl === 'comic_wipe') {
    spec.headline = 'VAI VIRAR ANIME';
  }
  if (tpl === 'lower_third' || tpl === 'badge_stamp') spec.subline = 'BREAKING NEWS';
  if (tpl === 'impact_frame') spec.impactCount = 3;
  return spec;
}

const CANVAS_W = 300;
const CANVAS_H = 168;

export interface MotionCatalogPreviewProps {
  onApply: (template: MotionTemplate) => void;
}

export function MotionCatalogPreview({ onApply }: MotionCatalogPreviewProps) {
  const [open, setOpen] = useState(false);
  const canvasesRef = useRef<Map<MotionTemplate, HTMLCanvasElement>>(new Map());

  useEffect(() => {
    if (!open) return;
    let raf = 0;
    const start = performance.now();
    let lastDraw = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - lastDraw < 33) return; // ~30fps — gentil com o painel
      lastDraw = now;
      const t = ((now - start) / 1000) % LOOP_SEC;
      canvasesRef.current.forEach((cv, tpl) => {
        if (!cv.isConnected) return;
        const ctx = cv.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, cv.width, cv.height);
        drawCodeLayer(ctx, cv.width, cv.height, demoSpec(tpl), t, LOOP_SEC);
      });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open]);

  return (
    <div className="mt-1.5">
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => setOpen((s) => !s)}
            className="px-2 py-1 rounded-lg text-[10px] font-mono border border-[var(--b1)] text-[var(--t2)] hover:text-[var(--t1)] hover:border-[var(--acc-border)] transition-colors flex items-center gap-1.5"
          >
            <Clapperboard className="w-3 h-3" />
            {open ? '▾' : '▸'} catálogo animado
          </button>
        </TooltipTrigger>
        <TooltipContent>
          Veja o movimento de cada template rodando antes de aplicar — clique num card para trocar o template deste clipe
        </TooltipContent>
      </Tooltip>
      {open && (
        <div className="grid grid-cols-2 gap-1.5 pt-1.5">
          {MOTION_TEMPLATES.map((tpl) => (
            <Tooltip key={tpl}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => onApply(tpl)}
                  className="group text-left rounded-xl border border-[var(--b1)] bg-[var(--s0)] hover:border-[var(--gc-blue)] transition-colors overflow-hidden focus:border-[var(--gc-blue)] outline-none"
                >
                  <canvas
                    ref={(el) => {
                      if (el) canvasesRef.current.set(tpl, el);
                      else canvasesRef.current.delete(tpl);
                    }}
                    width={CANVAS_W}
                    height={CANVAS_H}
                    className="w-full h-auto block bg-black"
                  />
                  <div className="px-1.5 py-1">
                    <div className="text-[9px] font-mono text-[var(--t1)] group-hover:text-[var(--acc-text)] truncate">
                      {tpl}
                    </div>
                    <div className="text-[8px] text-[var(--t3)] leading-tight line-clamp-2 h-[20px] overflow-hidden">
                      {MOTION_TEMPLATE_DESCRIPTION[tpl]}
                    </div>
                  </div>
                </button>
              </TooltipTrigger>
              <TooltipContent>
                {MOTION_TEMPLATE_DESCRIPTION[tpl]} — clique para aplicar
              </TooltipContent>
            </Tooltip>
          ))}
        </div>
      )}
    </div>
  );
}
