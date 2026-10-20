/**
 * GalaxyCut AI — [t43] Camada de animação em código (motion graphics).
 *
 * O t32 documentou como honestidade J11: "o motor não renderiza TSX" —
 * clipes de código ficavam FORA do export com warning. O teste real do
 * usuário provou a dor: a animação aparecia na "prévia ilustrativa"
 * (mock estático) e SUMIA do vídeo exportado.
 *
 * Esta camada resolve na RAIZ, sem runtime React no export:
 *   - O gerador da casa (code_generate_kinetic_typography) produz
 *     componentes com um conjunto FECHADO de templates
 *     (glitch_pop | spring_scale | neon_pulse). Em vez de executar TSX
 *     arbitrário no pipeline de export, cada template virou uma função
 *     de desenho CANVAS pura — a MESMA função desenha na preview do
 *     harness E no drawFrame do render.ts (princípio da casa: preview e
 *     export usam a mesma função, uma verdade só).
 *   - Determinismo (regra nuclear Remotion): cada frame é função PURA de
 *     (spec, tempo local). Zero Math.random, zero Date.now — o "ruído"
 *     do glitch é hash do índice do frame (mesma semente = mesmo vídeo).
 *   - TSX desconhecido (template fora do catálogo) NÃO é mentira: cai no
 *     template 'fallback' (título com fade+scale) — o texto do usuário
 *     sempre aparece no vídeo, ainda que sem o efeito exótico.
 */

export type MotionTemplate = "glitch_pop" | "spring_scale" | "neon_pulse" | "fallback";

export interface CodeLayerSpec {
  template: MotionTemplate;
  headline: string;
  /** fundo do card ("" = transparente — deixa o vídeo aparecer) */
  background?: string;
  /** cor de destaque primária (glitch/neon) */
  accentA?: string;
  /** cor de destaque secundária */
  accentB?: string;
}

export const MOTION_TEMPLATES: MotionTemplate[] = ["glitch_pop", "spring_scale", "neon_pulse"];

/** Templates que cobrem o vídeo com fundo próprio (cards de tela cheia). */
export function templateBackground(t: MotionTemplate): string {
  if (t === "glitch_pop") return "#0a0a0a";
  if (t === "neon_pulse") return "#0a0a0a";
  return ""; // spring_scale/fallback: texto sobre o vídeo
}

/* ------------------------------------------------------------------ */
/* Easings puros (sem estado, sem aleatório)                           */
/* ------------------------------------------------------------------ */

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** easeOutBack: passa de 1 e volta (pop elástico). */
function easeOutBack(p: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const q = clamp01(p);
  return 1 + c3 * Math.pow(q - 1, 3) + c1 * Math.pow(q - 1, 2);
}

/** mola amortecida: sobe com overshoot e assenta em 1. */
function spring(p: number): number {
  const q = clamp01(p);
  if (q >= 1) return 1;
  return 1 - Math.cos(q * Math.PI * 2.2) * Math.exp(-q * 4.5) * (1 - q * 0.35);
}

/** hash determinístico 0..1 — o "aleatório" reproduzível do glitch. */
function hash01(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/* ------------------------------------------------------------------ */
/* Parse: params explícitos vencem; senão extrai do TSX; senão fallback */
/* ------------------------------------------------------------------ */

function normTemplate(v: unknown): MotionTemplate | null {
  const s = String(v ?? "").trim();
  return (MOTION_TEMPLATES as string[]).includes(s) ? (s as MotionTemplate) : null;
}

/**
 * Deriva o spec de desenho. Prioridade:
 *   1. hints explícitos (params da tool: headline / animation_style / background)
 *   2. extração do tsx_code (o gerador da casa emite literais
 *      headline="..." e animation_style="..." no componente)
 *   3. fallback honesto (texto com fade+scale)
 */
export function parseCodeLayerSpec(
  hints: { headline?: unknown; animation_style?: unknown; background?: unknown } | undefined,
  tsxCode?: string
): CodeLayerSpec {
  const code = String(tsxCode ?? "");

  let headline = String(hints?.headline ?? "").trim();
  let template = normTemplate(hints?.animation_style);

  if (!headline || !template) {
    // extração do TSX: aceita props de componente, consts e objetos de config
    if (!headline) {
      const m =
        code.match(/headline\s*[=:]\s*["'`]([^"'`\n]+)["'`]/) ||
        code.match(/["'`]head(?:line|word|line)["'`]\s*:\s*["'`]([^"'`\n]+)["'`]/i);
      if (m) headline = m[1].trim();
    }
    if (!template) {
      const m = code.match(/animation_style\s*[=:]\s*["'`](\w+)["'`]/) ||
        code.match(/animationStyle\s*[=:]\s*["'`](\w+)["'`]/);
      if (m) template = normTemplate(m[1]);
    }
  }

  if (!headline) {
    // última instância: o primeiro texto grande do JSX (conteúdo entre > <)
    const m = code.match(/>\s*([A-Za-zÀ-ÿ0-9][^<>{}\n]{2,60})\s*</);
    if (m) headline = m[1].trim();
  }

  const bg = String(hints?.background ?? "").trim() || templateBackground(template ?? "fallback");

  return {
    template: template ?? "fallback",
    headline: (headline || "GALAXYCUT").slice(0, 80),
    background: bg,
    accentA: "#00e5ff",
    accentB: "#ff2ea6",
  };
}

/* ------------------------------------------------------------------ */
/* Texto com wrap por palavras (canvas puro)                           */
/* ------------------------------------------------------------------ */

function wrapHeadline(ctx: CanvasRenderingContext2D, headline: string, maxWidth: number): string[] {
  const words = headline.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const probe = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(probe).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = probe;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3); // no máximo 3 linhas — título, não parágrafo
}

/* ------------------------------------------------------------------ */
/* O desenho — função PURA de (spec, localT). Uma verdade p/ preview+export */
/* ------------------------------------------------------------------ */

/**
 * Desenha o frame do motion graphic no tempo local (s desde o início do clipe).
 * `ctx` já está no espaço do projeto/preview; W/H são as dimensões dele.
 */
export function drawCodeLayer(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  spec: CodeLayerSpec,
  localT: number,
  durationSec: number
): void {
  const dur = Math.max(0.1, durationSec);
  const t = Math.max(0, Math.min(localT, dur));
  const frameIdx = Math.round(t * 30); // 30fps de referência p/ ruído determinístico

  ctx.save();

  // fundo do card (glitch_pop/neon_pulse cobrem o frame; os demais são overlay)
  if (spec.background) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = spec.background;
    ctx.fillRect(0, 0, W, H);
  }

  // envelope de entrada/saída (0.6s entra, últimos 0.35s saem)
  const inP = clamp01(t / 0.6);
  const outP = clamp01((dur - t) / 0.35);
  const alpha = Math.min(inP, outP);

  const baseSize = Math.min(W, H) * (spec.template === "fallback" ? 0.065 : 0.075);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 ${Math.round(baseSize)}px Inter, "Segoe UI", system-ui, sans-serif`;

  const lines = wrapHeadline(ctx, spec.headline.toUpperCase(), W * 0.82);
  const lineH = baseSize * 1.18;
  const cy = H / 2;
  const startY = cy - ((lines.length - 1) * lineH) / 2;

  if (spec.template === "glitch_pop") {
    // pop elástico + RGB split com jitter determinístico por frame
    const scale = 0.4 + 0.6 * easeOutBack(inP);
    const jx = (hash01(frameIdx) - 0.5) * (W * 0.012) * (1 - inP * 0.6);
    const jy = (hash01(frameIdx + 7.3) - 0.5) * (H * 0.008) * (1 - inP * 0.6);
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2 + jx, cy + jy);
    ctx.scale(scale, scale);
    ctx.translate(-W / 2, -cy);
    const split = W * 0.004 * (1 + hash01(frameIdx + 3.1) * 1.5);
    ctx.globalCompositeOperation = "screen";
    const drawAll = (dx: number, fill: string) => {
      ctx.fillStyle = fill;
      lines.forEach((ln, i) => ctx.fillText(ln, W / 2 + dx, startY + i * lineH));
    };
    drawAll(-split, "#ff003c");
    drawAll(split, "#00fff0");
    ctx.globalCompositeOperation = "source-over";
    drawAll(0, "#ffffff");
  } else if (spec.template === "neon_pulse") {
    // glow pulsante bicolor (frequência 1.2Hz, batida de shorts)
    const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 1.2);
    const scale = 1 + 0.035 * Math.sin(t * Math.PI * 2 * 0.6);
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2, cy);
    ctx.scale(scale, scale);
    ctx.translate(-W / 2, -cy);
    const glow = 18 + pulse * 42;
    ctx.shadowColor = pulse > 0.5 ? spec.accentA ?? "#00e5ff" : spec.accentB ?? "#ff2ea6";
    ctx.shadowBlur = glow;
    ctx.fillStyle = "#ffffff";
    lines.forEach((ln, i) => ctx.fillText(ln, W / 2, startY + i * lineH));
    ctx.shadowBlur = glow * 0.55;
    ctx.fillStyle = pulse > 0.5 ? spec.accentA ?? "#00e5ff" : spec.accentB ?? "#ff2ea6";
    lines.forEach((ln, i) => ctx.fillText(ln, W / 2, startY + i * lineH));
    ctx.shadowBlur = 0;
  } else if (spec.template === "spring_scale") {
    // escala elástica + barra de acento que cresce (estilo lower-third hype)
    const scale = 0.72 + 0.28 * spring(inP * 1.4);
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2, cy);
    ctx.scale(scale, scale);
    ctx.translate(-W / 2, -cy);
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = Math.round(baseSize * 0.22);
    ctx.shadowOffsetY = Math.round(baseSize * 0.06);
    lines.forEach((ln, i) => ctx.fillText(ln, W / 2, startY + i * lineH));
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    const barW = W * 0.34 * spring(clamp01(t / 0.9));
    const barY = startY + (lines.length - 1) * lineH + baseSize * 0.85;
    const grad = ctx.createLinearGradient(W / 2 - barW / 2, 0, W / 2 + barW / 2, 0);
    grad.addColorStop(0, spec.accentA ?? "#00e5ff");
    grad.addColorStop(1, spec.accentB ?? "#ff2ea6");
    ctx.fillStyle = grad;
    const barH = Math.max(3, H * 0.006);
    ctx.beginPath();
    ctx.roundRect(W / 2 - barW / 2, barY, barW, barH, barH / 2);
    ctx.fill();
  } else {
    // fallback honesto: título com fade + scale suave (sempre desenha algo)
    const scale = 0.92 + 0.08 * clamp01(t / 0.5);
    ctx.globalAlpha = alpha * 0.96;
    ctx.translate(W / 2, cy);
    ctx.scale(scale, scale);
    ctx.translate(-W / 2, -cy);
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = Math.round(baseSize * 0.25);
    lines.forEach((ln, i) => ctx.fillText(ln, W / 2, startY + i * lineH));
    ctx.shadowBlur = 0;
  }

  ctx.restore();
}
