'use client';

/**
 * [t51] ClipPropertiesPanel — a "tela própria" do clipe selecionado.
 *
 * Pedido de campo: "tudo na timeline deve ser editável e configurável
 * manualmente igual em um editor normal, com sua própria telinha aparecendo,
 * igual no galaxycut". Este painel abre JUNTO da aba Timeline (aside direito,
 * abaixo da prévia) quando um clipe é selecionado — o mesmo espírito do
 * Inspector do editor clássico, agora no harness.
 *
 * Contrato honesto (régua da casa): cada campo lê e escreve o estado REAL do
 * clipe via onUpdate — nada de vitrine. O botão ⤒ seekTo leva o playhead ao
 * início do clipe para conferir a posição na PREVIEW.
 */

import React, { useState } from 'react';
import { Type, Trash2, ArrowUpToLine, Image as ImageIcon, Film, Code2, Gauge, Focus } from 'lucide-react';
import type { TimelineClipItem } from './TimelineCodeView';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { MOTION_TEMPLATES, parseCodeLayerSpec, MOTION_ACCENT_A_DEFAULT, MOTION_ACCENT_B_DEFAULT, COLOR_PICKER_FALLBACK, type MotionTemplate } from '@/lib/editor/codeLayer';
import { MotionCatalogPreview } from './MotionCatalogPreview';

export interface ClipPropertiesPanelProps {
  clip: TimelineClipItem | null;
  onUpdate: (clip: TimelineClipItem) => void;
  onDelete: (clipId: string) => void;
  onSeek: (sec: number) => void;
}

// Convenção do EDITOR (mesma régua do subtitle_apply_preset): y -1..1,
// -1 = topo do frame, 0 = centro, 0.62 ≈ rodapé (padrão global). A % exibida
// é a fração do TOPO que o usuário vê na preview (cy = H/2 + y·H/2).
const POSITION_PRESETS: { label: string; y: number; hint: string }[] = [
  { label: 'Topo', y: -0.64, hint: 'acima da cabeça (≈18% do topo — Shorts 9:16)' },
  { label: 'Centro', y: 0, hint: 'meio do frame' },
  { label: 'Rodapé', y: 0.62, hint: 'padrão do editor (≈81% do topo)' },
];
const yToPct = (y: number) => Math.round((y / 2 + 0.5) * 100);

function kindOf(clip: TimelineClipItem): 'caption' | 'motion' | 'media' {
  const isCap = clip.isCaption === true || (!!clip.text && !clip.mediaUrl && !clip.tsxCode);
  if (isCap) return 'caption';
  if (clip.tsxCode || clip.code) return 'motion';
  return 'media';
}

const KIND_META: Record<'caption' | 'motion' | 'media', { label: string; icon: typeof Type; track: string }> = {
  caption: { label: 'Legenda', icon: Type, track: 'T1 · Legendas' },
  motion: { label: 'Motion graphic', icon: Code2, track: 'V2 · Código' },
  media: { label: 'Mídia', icon: Film, track: 'V1 · Vídeo' },
};

/* --------- micro-controles (régua: label pequeno, valor à direita) -------- */

function Row({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  const inner = (
    <>
      <span className="text-[11px] text-[var(--t2)] shrink-0">{label}</span>
      <div className="flex items-center gap-1.5 min-w-0">{children}</div>
    </>
  );
  if (!hint) return <label className="flex items-center justify-between gap-2 py-1">{inner}</label>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <label className="flex items-center justify-between gap-2 py-1">{inner}</label>
      </TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
}

function NumField({
  value,
  onChange,
  step = 0.1,
  min = 0,
  max,
  suffix,
  width = 'w-[76px]',
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
  width?: string;
}) {
  return (
    <span className="flex items-center gap-1">
      <input
        type="number"
        value={Number.isFinite(value) ? Math.round(value * 100) / 100 : 0}
        step={step}
        min={min}
        max={max}
        onChange={(e) => {
          const v = Number.parseFloat(e.target.value);
          if (Number.isFinite(v)) onChange(Math.max(min, max !== undefined ? Math.min(max, v) : v));
        }}
        className={`${width} px-2 py-1 rounded-lg bg-[var(--s0)] border border-[var(--b1)] text-[11px] font-mono text-[var(--t1)] focus:border-[var(--gc-blue)] outline-none tabular-nums`}
      />
      {suffix && <span className="text-[10px] text-[var(--t3)] font-mono">{suffix}</span>}
    </span>
  );
}

function Slider({
  value,
  onChange,
  min,
  max,
  step = 1,
  format,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
}) {
  return (
    <span className="flex items-center gap-2 min-w-0">
      <input
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(Number.parseFloat(e.target.value))}
        className="w-[110px] accent-[var(--gc-blue)]"
      />
      <span className="text-[10px] text-[var(--t3)] font-mono tabular-nums w-[42px] text-right">
        {format ? format(value) : value}
      </span>
    </span>
  );
}

function ColorField({ value, onChange, allowEmpty }: { value: string; onChange: (v: string) => void; allowEmpty?: boolean }) {
  const isNone = !value;
  return (
    <span className="flex items-center gap-1.5">
      <Tooltip>
        <TooltipTrigger asChild>
          <input
            type="color"
            value={isNone ? COLOR_PICKER_FALLBACK : value}
            onChange={(e) => onChange(e.target.value)}
            className="w-7 h-7 rounded-lg border border-[var(--b1)] bg-[var(--s0)] cursor-pointer p-0.5"
          />
        </TooltipTrigger>
        <TooltipContent>{isNone ? 'Sem cor definida' : value}</TooltipContent>
      </Tooltip>
      <input
        type="text"
        value={value}
        placeholder="—"
        onChange={(e) => onChange(e.target.value)}
        className="w-[86px] px-2 py-1 rounded-lg bg-[var(--s0)] border border-[var(--b1)] text-[10px] font-mono text-[var(--t1)] focus:border-[var(--gc-blue)] outline-none"
      />
      {allowEmpty && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => onChange('')}
              className={`px-1.5 py-1 rounded-md text-[10px] border transition-colors ${
                isNone
                  ? 'border-[var(--gc-blue)] text-[var(--acc-text)] bg-[var(--acc-soft)]'
                  : 'border-[var(--b1)] text-[var(--t3)] hover:text-[var(--t1)]'
              }`}
            >
              off
            </button>
          </TooltipTrigger>
          <TooltipContent>Transparente / sem cor</TooltipContent>
        </Tooltip>
      )}
    </span>
  );
}

function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!value)}
      className={`px-2 py-1 rounded-md text-[10px] font-semibold border transition-colors ${
        value
          ? 'border-[var(--gc-blue)] text-[var(--acc-text)] bg-[var(--acc-soft)]'
          : 'border-[var(--b1)] text-[var(--t3)] hover:text-[var(--t1)]'
      }`}
    >
      {label}
    </button>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--t3)] pt-2.5 pb-1 border-t border-[var(--b1)] first:border-t-0 first:pt-0">
      {children}
    </div>
  );
}

/* ------------------------------- o painel ------------------------------- */

export function ClipPropertiesPanel({ clip, onUpdate, onDelete, onSeek }: ClipPropertiesPanelProps) {
  const [showCode, setShowCode] = useState(false);

  if (!clip) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center px-4 gap-2 py-6">
        <div className="w-9 h-9 rounded-xl bg-[var(--s2)] border border-[var(--b1)] flex items-center justify-center">
          <ImageIcon className="w-4 h-4 text-[var(--t3)]" />
        </div>
        <p className="text-[11px] text-[var(--t2)] leading-relaxed">
          Clique num clipe da timeline para editar tudo dele aqui — texto, tempo, posição, estilo.
        </p>
      </div>
    );
  }

  const kind = kindOf(clip);
  const meta = KIND_META[kind];
  const KindIcon = meta.icon;
  const text = clip.text; // TextProps das legendas
  const code = clip.code ?? (clip.tsxCode ? parseCodeLayerSpec(undefined, clip.tsxCode) : null);

  const patch = (p: Partial<TimelineClipItem>) => onUpdate({ ...clip, ...p });
  const patchText = (p: Partial<NonNullable<TimelineClipItem['text']>>) => {
    if (!text) return;
    patch({ text: { ...text, ...p } });
  };

  /* [t52] parametrização à mão do motion graphic: cada campo escreve o
   * clip.code REAL (a mesma fonte que a preview e o export leem) — nada
   * de vitrine. Campos opcionais REMOVEM a chave quando voltam ao padrão
   * do template (o spec fica honesto: só carrega o que existe). */
  const patchCode = (p: Partial<NonNullable<TimelineClipItem['code']>>) => {
    if (!code) return;
    patch({ code: { ...code, ...p } });
  };
  const clearCodeField = (field: 'easing' | 'direction') => {
    if (!code) return;
    const next = { ...code };
    delete next[field];
    patch({ code: next });
  };
  const applyTemplate = (template: MotionTemplate) => {
    if (!code) return;
    const next = parseCodeLayerSpec(
      { headline: code.headline, animation_style: template, background: code.background },
      undefined
    );
    patch({ code: { ...next, accentA: code.accentA, accentB: code.accentB } });
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto timeline-scroll px-3 pb-4 space-y-0.5 select-text">
      {/* cabeçalho: tipo + nome + ações */}
      <div className="flex items-center gap-2 pt-2 pb-1.5">
        <span className="w-6 h-6 rounded-lg bg-[var(--acc-soft)] border border-[var(--acc-border)] flex items-center justify-center shrink-0">
          <KindIcon className="w-3.5 h-3.5 text-[var(--gc-blue)]" />
        </span>
        <span className="text-[11px] font-semibold text-[var(--t1)]">{meta.label}</span>
        <span className="text-[9px] font-mono text-[var(--t3)] truncate">{meta.track}</span>
        <span className="ml-auto flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => onSeek(clip.startSec)}
                className="w-6 h-6 rounded-lg border border-[var(--b1)] text-[var(--t2)] hover:text-[var(--t1)] hover:border-[var(--acc-border)] flex items-center justify-center transition-colors"
              >
                <ArrowUpToLine className="w-3.5 h-3.5" />
              </button>
            </TooltipTrigger>
            <TooltipContent>Levar o playhead ao início do clipe (conferir na prévia)</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => onDelete(clip.id)}
                className="w-6 h-6 rounded-lg border border-red-500/40 text-[var(--err)] hover:bg-red-500/10 flex items-center justify-center transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </TooltipTrigger>
            <TooltipContent>Deletar clipe (Del)</TooltipContent>
          </Tooltip>
        </span>
      </div>

      <SectionTitle>Identidade & tempo</SectionTitle>
      <Row label="Nome">
        <input
          type="text"
          value={clip.name}
          onChange={(e) => patch({ name: e.target.value })}
          className="w-[150px] px-2 py-1 rounded-lg bg-[var(--s0)] border border-[var(--b1)] text-[11px] text-[var(--t1)] focus:border-[var(--gc-blue)] outline-none"
        />
      </Row>
      <Row label="Início (s)">
        <NumField value={clip.startSec} min={0} step={0.05} onChange={(v) => patch({ startSec: v })} suffix="s" />
      </Row>
      <Row label="Duração">
        <NumField
          value={clip.durationSec}
          min={0.1}
          step={0.05}
          onChange={(v) => patch({ durationSec: v })}
          suffix="s"
        />
      </Row>

      {/* ---------------- LEGENDA: texto + estilo + posição ---------------- */}
      {kind === 'caption' && text && (
        <>
          <SectionTitle>Texto da legenda</SectionTitle>
          <textarea
            value={text.content}
            rows={2}
            onChange={(e) => patchText({ content: e.target.value })}
            className="w-full px-2.5 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b1)] text-[12px] text-[var(--t1)] focus:border-[var(--gc-blue)] outline-none resize-y leading-snug"
          />
          <Row label="Tamanho">
            <Slider value={text.size} min={20} max={160} onChange={(v) => patchText({ size: v })} format={(v) => `${v | 0}px`} />
          </Row>
          <Row label="Cor">
            <ColorField value={text.color} onChange={(v) => patchText({ color: v })} />
          </Row>
          <Row label="Estilo">
            <Toggle label="B" value={text.bold} onChange={(v) => patchText({ bold: v })} />
            <Toggle label="I" value={text.italic} onChange={(v) => patchText({ italic: v })} />
            <Toggle label="MAIÚSC" value={text.uppercase === true} onChange={(v) => patchText({ uppercase: v })} />
          </Row>
          <Row label="Contorno">
            <Slider value={text.strokeW} min={0} max={16} onChange={(v) => patchText({ strokeW: v })} />
            <ColorField value={text.strokeColor} onChange={(v) => patchText({ strokeColor: v })} />
          </Row>
          <Row label="Caixa de fundo" hint="bg vazio = sem caixa">
            <ColorField value={text.bg} onChange={(v) => patchText({ bg: v })} allowEmpty />
          </Row>
          {text.bg && (
            <Row label="Padding / raio">
              <Slider value={text.bgPad} min={0} max={40} onChange={(v) => patchText({ bgPad: v })} />
              <Slider value={text.bgRadius} min={0} max={40} onChange={(v) => patchText({ bgRadius: v })} />
            </Row>
          )}
          <Row label="Sombra">
            <Toggle label="on" value={text.shadow} onChange={(v) => patchText({ shadow: v })} />
          </Row>
          {text.highlight && (
            <>
              <Row label="Palavra ativa" hint="destaque karaoke da palavra corrente">
                <Toggle label="on" value={text.highlight} onChange={(v) => patchText({ highlight: v })} />
              </Row>
              <Row label="Cor destaque">
                <ColorField value={text.highlightColor} onChange={(v) => patchText({ highlightColor: v })} allowEmpty />
              </Row>
              <Row label="Animação">
                <select
                  value={text.highlightAnim}
                  onChange={(e) => patchText({ highlightAnim: e.target.value as never })}
                  className="px-2 py-1 rounded-lg bg-[var(--s0)] border border-[var(--b1)] text-[10px] text-[var(--t1)] outline-none"
                >
                  {['none', 'colorOnly', 'pop', 'bounce', 'pulse', 'box', 'glow', 'typewriter'].map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </Row>
            </>
          )}

          <SectionTitle>Posição na prévia</SectionTitle>
          <div className="flex items-center gap-1 py-1">
            {POSITION_PRESETS.map((p) => (
              <Tooltip key={p.label}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => patch({ y: p.y, x: 0, posLock: true })}
                    className={`px-2 py-1 rounded-md text-[10px] border transition-colors ${
                      Math.abs((clip.y ?? 9e9) - p.y) < 0.02
                        ? 'border-[var(--gc-blue)] text-[var(--acc-text)] bg-[var(--acc-soft)]'
                        : 'border-[var(--b1)] text-[var(--t2)] hover:text-[var(--t1)]'
                    }`}
                  >
                    {p.label}
                  </button>
                </TooltipTrigger>
                <TooltipContent>{p.hint}</TooltipContent>
              </Tooltip>
            ))}
            <span className="text-[9px] text-[var(--t3)] ml-1">% = distância do topo</span>
          </div>
          <Row label="Vertical (y)">
            <Slider
              value={clip.y ?? 0.62}
              min={-1}
              max={1}
              step={0.01}
              onChange={(v) => patch({ y: v, posLock: true })}
              format={(v) => `${yToPct(v)}%`}
            />
          </Row>
          <Row label="Horizontal (x)">
            <Slider
              value={clip.x ?? 0}
              min={-1}
              max={1}
              step={0.01}
              onChange={(v) => patch({ x: v, posLock: true })}
              format={(v) => `${Math.round(v * 100)}`}
            />
          </Row>
        </>
      )}

      {/* ---------------- MOTION GRAPHIC: template + cores + física [t52] ---------------- */}
      {kind === 'motion' && code && (
        <>
          <SectionTitle>Motion graphic</SectionTitle>
          <Row label="Template">
            <select
              value={code.template}
              onChange={(e) => applyTemplate(e.target.value as MotionTemplate)}
              className="w-[150px] px-2 py-1 rounded-lg bg-[var(--s0)] border border-[var(--b1)] text-[10px] text-[var(--t1)] outline-none"
            >
              {[...MOTION_TEMPLATES, 'fallback' as const].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Texto">
            <input
              type="text"
              value={code.headline}
              onChange={(e) =>
                patch({
                  code: { ...code, headline: e.target.value },
                  name: e.target.value ? e.target.value.slice(0, 40) : clip.name,
                })
              }
              className="w-[150px] px-2 py-1 rounded-lg bg-[var(--s0)] border border-[var(--b1)] text-[11px] text-[var(--t1)] focus:border-[var(--gc-blue)] outline-none"
            />
          </Row>
          <Row label="Fundo" hint="off = transparente (deixa o vídeo aparecer)">
            <ColorField value={code.background ?? ''} onChange={(v) => patch({ code: { ...code, background: v } })} allowEmpty />
          </Row>
          <Row label="Acento A">
            <ColorField value={code.accentA ?? MOTION_ACCENT_A_DEFAULT} onChange={(v) => patch({ code: { ...code, accentA: v } })} />
          </Row>
          <Row label="Acento B">
            <ColorField value={code.accentB ?? MOTION_ACCENT_B_DEFAULT} onChange={(v) => patch({ code: { ...code, accentB: v } })} />
          </Row>

          {/* [t52] MOTION CINEMA — física & efeito parametrizáveis à mão.
           * Mesma régua do painel: cada controle escreve o clip.code REAL. */}
          <SectionTitle>Motion cinema · física & efeito</SectionTitle>
          <Row label="Intensidade" hint="amplitude global do template (0.25 suave · 1 padrão · 2 agressivo)">
            <Slider
              value={code.intensity ?? 1}
              min={0.25}
              max={2}
              step={0.05}
              onChange={(v) => patchCode({ intensity: v })}
              format={(v) => `${v.toFixed(2)}x`}
            />
          </Row>
          <Row label="Easing" hint="curva da entrada/contagem — spring usa a física da mola abaixo">
            <select
              value={code.easing ?? ''}
              onChange={(e) => {
                const v = e.target.value;
                if (v === '') clearCodeField('easing');
                else patchCode({ easing: v as NonNullable<NonNullable<TimelineClipItem['code']>['easing']> });
              }}
              className="w-[110px] px-2 py-1 rounded-lg bg-[var(--s0)] border border-[var(--b1)] text-[10px] text-[var(--t1)] outline-none"
            >
              <option value="">padrão do template</option>
              {['expo', 'back', 'spring', 'elastic', 'cubic'].map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Direção" hint="eixo do wipe/máscara (comic_wipe, kinetic_mask)">
            <select
              value={code.direction ?? ''}
              onChange={(e) => {
                const v = e.target.value;
                if (v === '') clearCodeField('direction');
                else patchCode({ direction: v as NonNullable<NonNullable<TimelineClipItem['code']>['direction']> });
              }}
              className="w-[110px] px-2 py-1 rounded-lg bg-[var(--s0)] border border-[var(--b1)] text-[10px] text-[var(--t1)] outline-none"
            >
              <option value="">padrão do template</option>
              {['left', 'right', 'up', 'down'].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Impactos" hint="nº de golpes do impact_frame (1..5)">
            <Slider
              value={code.impactCount ?? 3}
              min={1}
              max={5}
              step={1}
              onChange={(v) => patchCode({ impactCount: v })}
              format={(v) => `${v | 0}x`}
            />
          </Row>
          <Row label="Mola · rigidez" hint="stiffness 1..12 — maior = assenta mais rápido (abrupto)">
            <Slider
              value={code.stiffness ?? 5}
              min={1}
              max={12}
              step={0.5}
              onChange={(v) => patchCode({ stiffness: v })}
              format={(v) => v.toFixed(1)}
            />
          </Row>
          <Row label="Mola · amortec." hint="damping 0.05..0.95 — menor = quica mais">
            <Slider
              value={code.damping ?? 0.55}
              min={0.05}
              max={0.95}
              step={0.05}
              onChange={(v) => patchCode({ damping: v })}
              format={(v) => v.toFixed(2)}
            />
          </Row>
          {code.template === 'counter_rich' && (
            <>
              <Row label="Prefixo" hint="ex.: +, R$, ↑ (vai antes do número)">
                <input
                  type="text"
                  value={code.prefix ?? ''}
                  maxLength={8}
                  onChange={(e) => patchCode({ prefix: e.target.value })}
                  className="w-[76px] px-2 py-1 rounded-lg bg-[var(--s0)] border border-[var(--b1)] text-[11px] font-mono text-[var(--t1)] focus:border-[var(--gc-blue)] outline-none"
                />
              </Row>
              <Row label="Sufixo" hint="ex.: %, x, + (vai depois do número)">
                <input
                  type="text"
                  value={code.suffix ?? ''}
                  maxLength={8}
                  onChange={(e) => patchCode({ suffix: e.target.value })}
                  className="w-[76px] px-2 py-1 rounded-lg bg-[var(--s0)] border border-[var(--b1)] text-[11px] font-mono text-[var(--t1)] focus:border-[var(--gc-blue)] outline-none"
                />
              </Row>
              <Row label="Decimais" hint="casas decimais do contador (0..2)">
                <Slider
                  value={code.decimals ?? 0}
                  min={0}
                  max={2}
                  step={1}
                  onChange={(v) => patchCode({ decimals: v })}
                  format={(v) => `${v | 0}`}
                />
              </Row>
            </>
          )}
          <MotionCatalogPreview onApply={applyTemplate} />
          <button
            type="button"
            onClick={() => setShowCode((s) => !s)}
            className="mt-1 px-2 py-1 rounded-lg text-[10px] font-mono border border-[var(--b1)] text-[var(--t2)] hover:text-[var(--t1)] hover:border-[var(--acc-border)] transition-colors"
          >
            {showCode ? '▾' : '▸'} código TSX do estúdio (copiável)
          </button>
          {showCode && clip.tsxCode && (
            <textarea
              readOnly
              value={clip.tsxCode}
              rows={7}
              className="w-full mt-1 px-2.5 py-2 rounded-lg bg-[var(--s2)] border border-[var(--b1)] text-[10px] font-mono text-[var(--t2)] resize-y cursor-text"
            />
          )}
        </>
      )}

      {/* ---------------- MÍDIA: velocidade + zoom ---------------- */}
      {kind === 'media' && (
        <>
          <SectionTitle>Mídia</SectionTitle>
          <Row label="Velocidade" hint="1 = normal">
            <Slider
              value={clip.speed ?? 1}
              min={0.25}
              max={4}
              step={0.05}
              onChange={(v) => patch({ speed: v })}
              format={(v) => `${v.toFixed(2)}x`}
            />
          </Row>
          <Row label="Zoom (punch-in)">
            <Slider
              value={clip.zoomPct ?? 100}
              min={100}
              max={200}
              step={1}
              onChange={(v) => patch({ zoomPct: v })}
              format={(v) => `${v | 0}%`}
            />
          </Row>
          {/* [t71] O MELHORADOR na mão do dono — a conveniência humana de 1
           * clique lendo o MESMO campo que a tool audio_enhance_voice
           * escreve (nunca duas verdades). O rótulo é o NOME do editor
           * orig ("ins.enhance" = "Melhorar áudio (limpa o ruído)"). Só
           * para mídia com PCM — imagem não tem voz. */}
          {clip.mediaKind !== 'image' && (
            <Row label="Melhorar áudio" hint="limpa o ruído — a mesma cadeia da prévia e do export (highpass 85Hz + compressor + limitador)">
              <Toggle label="on" value={clip.enhance === true} onChange={(v) => patch({ enhance: v })} />
            </Row>
          )}
          <div className="flex items-center gap-1.5 text-[9px] text-[var(--t3)] pt-0.5">
            <Gauge className="w-3 h-3" /> speed e zoom entram no render do export
            <Focus className="w-3 h-3 ml-1" />
          </div>
        </>
      )}

      <SectionTitle>Nota</SectionTitle>
      <textarea
        value={clip.notes ?? ''}
        rows={2}
        placeholder="Anotação sua sobre este clipe (aparece pro agente no contexto)"
        onChange={(e) => patch({ notes: e.target.value })}
        className="w-full px-2.5 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b1)] text-[11px] text-[var(--t1)] focus:border-[var(--gc-blue)] outline-none resize-y leading-snug placeholder:text-[var(--t3)]"
      />
    </div>
  );
}
