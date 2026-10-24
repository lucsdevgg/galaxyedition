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
 *     componentes com um conjunto FECHADO de templates. Em vez de executar
 *     TSX arbitrário no pipeline de export, cada template virou uma função
 *     de desenho CANVAS pura — a MESMA função desenha na preview do
 *     harness E no drawFrame do render.ts (princípio da casa: preview e
 *     export usam a mesma função, uma verdade só).
 *   - Determinismo (regra nuclear Remotion): cada frame é função PURA de
 *     (spec, tempo local). Zero Math.random, zero Date.now — o "ruído"
 *     do glitch é hash do índice do frame (mesma semente = mesmo vídeo).
 *   - TSX desconhecido (template fora do catálogo) NÃO é mentira: cai no
 *     template 'fallback' (título com fade+scale) — o texto do usuário
 *     sempre aparece no vídeo, ainda que sem o efeito exótico.
 *
 * [t51] CATÁLOGO CINEMATOGRÁFICO (pedido de campo: "as motion graphics não
 * são boas — nem pode ser considerado motion graphics já que é só um texto
 * aparecendo e saindo; eu quero agente com capacitação de editor da
 * Marvel"). 10 templates reais, cada um com coreografia de ENTRADA,
 * vida em tela e SAÍDA — letterbox, kinetic word-by-word, punch com
 * speed-lines, badge carimbado, partículas, lower-third de broadcast,
 * contador com anel de progresso. Todos canvas puro e determinísticos.
 */

export type MotionTemplate =
  | "glitch_pop"
  | "spring_scale"
  | "neon_pulse"
  | "cinematic_title"
  | "word_pop"
  | "zoom_punch"
  | "badge_stamp"
  | "particle_burst"
  | "lower_third"
  | "counter_badge"
  | "fallback";

export interface CodeLayerSpec {
  template: MotionTemplate;
  headline: string;
  /** linha secundária (lower_third/badge/counter usam como subtítulo/label) */
  subline?: string;
  /** número-alvo do counter_badge (0→N com anel de progresso) */
  countTo?: number;
  /** fundo do card ("" = transparente — deixa o vídeo aparecer) */
  background?: string;
  /** cor de destaque primária (glitch/neon) */
  accentA?: string;
  /** cor de destaque secundária */
  accentB?: string;
}

export const MOTION_TEMPLATES: MotionTemplate[] = [
  "glitch_pop",
  "spring_scale",
  "neon_pulse",
  "cinematic_title",
  "word_pop",
  "zoom_punch",
  "badge_stamp",
  "particle_burst",
  "lower_third",
  "counter_badge",
];

/** Defaults de acento compartilhados (UI de propriedades + parse) — hex vive
 *  SÓ em libs (regra hex=0 da UI viva do verify-ui-fase2). */
export const MOTION_ACCENT_A_DEFAULT = "#00e5ff";
export const MOTION_ACCENT_B_DEFAULT = "#ff2ea6";
/** Fallback do <input type="color"> quando o campo está vazio. */
export const COLOR_PICKER_FALLBACK = "#000000";

/** Descrição de 1 linha de cada template — para menus, IA e tooltips. */
export const MOTION_TEMPLATE_DESCRIPTION: Record<MotionTemplate, string> = {
  cinematic_title: "abertura de filme: letterbox, tracking-in dourado e brilho varrendo o título",
  word_pop: "tipografia cinética: cada palavra entra no seu tempo com pop elástico e caixa de cor",
  zoom_punch: "impacto: título acerta a tela em zoom com speed-lines radiais e tremor amortecido",
  badge_stamp: "selo carimbado com rotação, squash de impacto e varredura de brilho",
  particle_burst: "explosão de partículas determinísticas atrás do título com glow",
  lower_third: "barra de broadcast deslizando da esquerda com subtítulo e underline que cresce",
  counter_badge: "contador que sobe até o número com anel de progresso (estatística de tela)",
  glitch_pop: "pop elástico com split RGB e jitter digital",
  spring_scale: "escala com mola + barra de acento que cresce",
  neon_pulse: "glow neon bicolor pulsando na batida",
  fallback: "título com fade + escala suave (honesto, sempre desenha)",
};

/** Templates que cobrem o vídeo com fundo próprio (cards de tela cheia). */
export function templateBackground(t: MotionTemplate): string {
  if (t === "glitch_pop") return "#0a0a0a";
  if (t === "neon_pulse") return "#0a0a0a";
  if (t === "cinematic_title") return "#08080c";
  if (t === "particle_burst") return "#0a0a12";
  return ""; // overlay sobre o vídeo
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

/** easeOutExpo: saída rápida e assenta suave (entradas de impacto). */
function easeOutExpo(p: number): number {
  const q = clamp01(p);
  return q >= 1 ? 1 : 1 - Math.pow(2, -10 * q);
}

/** easeOutCubic: desaceleração clássica (slides, barras). */
function easeOutCubic(p: number): number {
  const q = clamp01(p);
  return 1 - Math.pow(1 - q, 3);
}

/** easeInOutCubic: entrada e saída suaves (letterbox, tracking). */
function easeInOutCubic(p: number): number {
  const q = clamp01(p);
  return q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
}

/** mola amortecida: sobe com overshoot e assenta em 1. */
function spring(p: number): number {
  const q = clamp01(p);
  if (q >= 1) return 1;
  return 1 - Math.cos(q * Math.PI * 2.2) * Math.exp(-q * 4.5) * (1 - q * 0.35);
}

/** easeOutElastic: entra oscilando e assenta (dramático, para fases fortes). */
function easeOutElastic(p: number): number {
  const q = clamp01(p);
  if (q <= 0) return 0;
  if (q >= 1) return 1;
  const c4 = (2 * Math.PI) / 3;
  return Math.pow(2, -10 * q) * Math.sin((q * 10 - 0.75) * c4) + 1;
}

/** easeOutQuint: desaceleração longa e elegante (reveals, máscaras). */
function easeOutQuint(p: number): number {
  const q = clamp01(p);
  return 1 - Math.pow(1 - q, 5);
}

/**
 * [t52] FÍSICA DE VERDADE — runtime spring/damped paramétrico.
 *
 * A solução FECHADA do oscilador harmônico amortecido (subamortecido), a
 * mesma física do interpolate-spring/n({damping}) das skills Remotion t13,
 * agora em canvas puro: FUNÇÃO PURA de p (0..1) — zero estado, zero
 * Math.random, zero Date.now (lei nuclear da casa).
 *
 *   x(t) = 1 − e^(−ζω₀t) · [cos(ω_d·t) + (ζω₀/ω_d)·sin(ω_d·t)]
 *
 * Gramática (a régua do painel e da tool):
 *   stiffness 1..12  → ω₀=√k: maior = assenta mais rápido (mais rígido);
 *   damping 0.05..0.95 → ζ: menor = mais overshoot/quique; ~0.95 quase crítico.
 * p=1 corresponde a 4 constantes de tempo (≈98% assentado) — o animador
 * escolhe a DURAÇÃO no clipe, a física faz a curva.
 */
export function dampedSpring(
  p: number,
  opts?: { stiffness?: number; damping?: number }
): number {
  const q = clamp01(p);
  if (q >= 1) return 1;
  const k = Math.min(24, Math.max(0.5, opts?.stiffness ?? 5)); // rigidez (massa 1)
  const z = Math.min(0.95, Math.max(0.05, opts?.damping ?? 0.55)); // ζ
  const w0 = Math.sqrt(k);
  const wd = w0 * Math.sqrt(1 - z * z);
  const t = q * (4 / (z * w0)); // p=1 ↔ 4τ
  const env = Math.exp(-z * w0 * t);
  return 1 - env * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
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
  hints: { headline?: unknown; animation_style?: unknown; background?: unknown; subline?: unknown; countTo?: unknown } | undefined,
  tsxCode?: string
): CodeLayerSpec {
  const code = String(tsxCode ?? "");

  let headline = String(hints?.headline ?? "").trim();
  let template = normTemplate(hints?.animation_style);
  let subline = String(hints?.subline ?? "").trim();
  let countTo = Number(hints?.countTo);
  if (!Number.isFinite(countTo)) countTo = NaN;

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
    if (!subline) {
      const m = code.match(/sub(?:line|title)\s*[=:]\s*["'`]([^"'`\n]+)["'`]/i);
      if (m) subline = m[1].trim();
    }
    if (!Number.isFinite(countTo)) {
      const m = code.match(/count(?:To|_to)?\s*[=:]\s*([0-9]+)/i);
      if (m) countTo = Number(m[1]);
    }
  }

  if (!headline) {
    // última instância: o primeiro texto grande do JSX (conteúdo entre > <)
    const m = code.match(/>\s*([A-Za-zÀ-ÿ0-9][^<>{}\n]{2,60})\s*</);
    if (m) headline = m[1].trim();
  }

  const bg = String(hints?.background ?? "").trim() || templateBackground(template ?? "fallback");

  const spec: CodeLayerSpec = {
    template: template ?? "fallback",
    headline: (headline || "GALAXYCUT").slice(0, 80),
    background: bg,
    accentA: MOTION_ACCENT_A_DEFAULT,
    accentB: MOTION_ACCENT_B_DEFAULT,
  };
  if (subline) spec.subline = subline.slice(0, 80);
  if (Number.isFinite(countTo)) spec.countTo = Math.max(0, Math.round(countTo));
  return spec;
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

/** desenha texto com contorno + sombra (padrão de legenda de titulo). */
function drawOutlinedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: { stroke?: string; strokeW?: number; shadow?: boolean; fill?: string | CanvasGradient } = {}
): void {
  const strokeW = opts.strokeW ?? 0;
  if (opts.shadow !== false) {
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = strokeW > 0 ? strokeW * 2.4 : 14;
    ctx.shadowOffsetY = 3;
  }
  if (strokeW > 0) {
    ctx.lineJoin = "round";
    ctx.strokeStyle = opts.stroke ?? "#000000";
    ctx.lineWidth = strokeW;
    ctx.strokeText(text, x, y);
  }
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = opts.fill ?? "#ffffff";
  ctx.fillText(text, x, y);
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

  // fundo do card (templates full-frame cobrem; os demais são overlay)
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
    lines.forEach((ln, i) => drawOutlinedText(ctx, ln, W / 2, startY + i * lineH, { stroke: "#000", strokeW: baseSize * 0.14 }));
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
  } else if (spec.template === "cinematic_title") {
    /* ---- abertura de cinema: letterbox + tracking dourado + shine ---- */
    const barH = H * 0.12 * easeInOutCubic(clamp01(t / 0.9)); // barras fecham
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, barH);
    ctx.fillRect(0, H - barH, W, barH);

    // tracking: espaçamento das letras abre→fecha assentando (2.2 → 1)
    const track = 1 + 2.2 * (1 - easeOutCubic(clamp01(t / 1.1)));
    const rise = easeOutCubic(clamp01((t - 0.25) / 0.8)); // sobe levemente
    const a = clamp01((t - 0.35) / 0.5) * outP;
    ctx.globalAlpha = a;

    // gradiente dourado no texto
    const g = ctx.createLinearGradient(0, startY - baseSize, 0, startY + (lines.length - 1) * lineH + baseSize);
    g.addColorStop(0, "#fff7e0");
    g.addColorStop(0.5, "#e8c66a");
    g.addColorStop(1, "#b98a2f");

    const drawTracked = (ln: string, y: number) => {
      const chars = [...ln];
      const widths = chars.map((c) => ctx.measureText(c).width);
      const total = widths.reduce((s, w) => s + w, 0) * track;
      let x = W / 2 - total / 2;
      chars.forEach((c, i) => {
        const cx = x + widths[i] / 2;
        ctx.fillText(c, cx, y);
        x += widths[i] * track;
      });
    };
    ctx.fillStyle = g;
    lines.forEach((ln, i) => drawTracked(ln, startY + i * lineH + (1 - rise) * H * 0.05));

    // shine: faixa diagonal de brilho varre o título uma vez (~1.6s)
    const sweep = clamp01((t - 0.6) / 1.0);
    if (sweep > 0 && sweep < 1) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const sx = W * (-0.3 + 1.6 * sweep);
      const shine = ctx.createLinearGradient(sx - W * 0.12, 0, sx + W * 0.12, 0);
      shine.addColorStop(0, "rgba(255,255,255,0)");
      shine.addColorStop(0.5, "rgba(255,255,255,0.35)");
      shine.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = shine;
      ctx.fillRect(0, startY - baseSize * 1.4, W, (lines.length + 1) * lineH);
      ctx.restore();
    }

    // sublinha fina dourada sob o título
    const lw = W * 0.28 * easeOutCubic(clamp01((t - 0.8) / 0.7));
    if (lw > 2) {
      ctx.fillStyle = "rgba(232,198,106,0.9)";
      ctx.fillRect(W / 2 - lw / 2, startY + (lines.length - 1) * lineH + baseSize * 0.9, lw, Math.max(2, H * 0.003));
    }
  } else if (spec.template === "word_pop") {
    /* ---- tipografia cinética: palavra a palavra, caixa colorida ---- */
    const words = spec.headline.toUpperCase().split(/\s+/).filter(Boolean).slice(0, 8);
    const per = 0.22; // cada palavra entra a cada 220ms
    ctx.font = `900 ${Math.round(baseSize * 1.35)}px Inter, "Segoe UI", system-ui, sans-serif`;
    const wordH = baseSize * 1.9;
    const rows: string[][] = [];
    let curRow: string[] = [];
    let curW = 0;
    for (const w of words) {
      const wWidth = ctx.measureText(w).width + baseSize * 0.7;
      if (curW + wWidth > W * 0.84 && curRow.length > 0) {
        rows.push(curRow);
        curRow = [];
        curW = 0;
      }
      curRow.push(w);
      curW += wWidth + baseSize * 0.25;
    }
    if (curRow.length) rows.push(curRow);
    const blockH = rows.length * wordH;
    let wi = 0;
    rows.forEach((row, ri) => {
      const rowW = row.reduce((s, w) => s + ctx.measureText(w).width + baseSize * 0.95, -baseSize * 0.7);
      let x = W / 2 - rowW / 2;
      const y = cy - blockH / 2 + wordH * (ri + 0.5);
      for (const w of row) {
        const ww = ctx.measureText(w).width;
        const enter = clamp01((t - wi * per) / 0.32);
        if (enter > 0) {
          const pop = easeOutBack(enter);
          const useAccent = wi % 2 === 1;
          ctx.globalAlpha = Math.min(enter * 2, 1) * outP;
          // caixa da palavra
          const bx = x - baseSize * 0.35;
          const by = y - wordH * 0.42;
          const bw = ww + baseSize * 0.7;
          const bh = wordH * 0.84 * Math.max(0.01, pop);
          ctx.save();
          ctx.translate(bx + bw / 2, by + bh / 2);
          ctx.scale(1, 1);
          ctx.translate(-(bx + bw / 2), -(by + bh / 2));
          ctx.fillStyle = useAccent ? spec.accentA ?? "#00e5ff" : spec.accentB ?? "#ff2ea6";
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, baseSize * 0.22);
          ctx.fill();
          ctx.restore();
          // palavra
          ctx.save();
          ctx.translate(x + ww / 2, y);
          ctx.scale(0.5 + 0.5 * pop, 0.5 + 0.5 * pop);
          ctx.fillStyle = "#0a0a0a";
          ctx.fillText(w, 0, 0);
          ctx.restore();
        }
        x += ww + baseSize * 0.95;
        wi++;
      }
    });
  } else if (spec.template === "zoom_punch") {
    /* ---- impacto: zoom 3x→1 com speed-lines radiais + shake ---- */
    const punch = easeOutExpo(clamp01(t / 0.45));
    const scale = 3 - 2 * punch; // 3x → 1x
    // shake amortecido (determinístico)
    const shakeAmp = (1 - punch) * W * 0.012;
    const shx = (hash01(frameIdx * 3.7) - 0.5) * 2 * shakeAmp;
    const shy = (hash01(frameIdx * 5.1 + 2) - 0.5) * 2 * shakeAmp;
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2 + shx, cy + shy);
    ctx.scale(scale, scale);
    ctx.translate(-W / 2, -cy);

    // speed-lines: raios radiais do centro (fade junto com o punch)
    const rays = 26;
    const rayA = (1 - punch) * 0.5;
    if (rayA > 0.02) {
      ctx.save();
      ctx.globalAlpha = rayA;
      ctx.strokeStyle = spec.accentA ?? "#00e5ff";
      for (let r = 0; r < rays; r++) {
        const ang = (r / rays) * Math.PI * 2 + hash01(r) * 0.22;
        const r0 = Math.min(W, H) * (0.24 + 0.1 * hash01(r + 9));
        const r1 = r0 + Math.min(W, H) * (0.16 + 0.12 * hash01(r + 4));
        ctx.lineWidth = 1.5 + hash01(r + 1) * 2.5;
        ctx.beginPath();
        ctx.moveTo(W / 2 + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
        ctx.lineTo(W / 2 + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // título com contorno grosso (poster de impacto)
    lines.forEach((ln, i) =>
      drawOutlinedText(ctx, ln, W / 2, startY + i * lineH, {
        stroke: "#000000",
        strokeW: baseSize * 0.22,
        fill: "#ffffff",
      })
    );

    // flash branco no instante do impacto
    const flash = clamp01(1 - t / 0.18);
    if (flash > 0.02) {
      ctx.globalAlpha = flash * 0.55;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = alpha;
    }
  } else if (spec.template === "badge_stamp") {
    /* ---- selo carimbado: rotação + squash de impacto + shine ---- */
    const stampP = clamp01(t / 0.35);
    const pop = easeOutBack(stampP);
    const squash = 1 + 0.22 * Math.sin(clamp01(t / 0.2) * Math.PI); // achata no impacto
    const rot = -0.12 + 0.12 * pop; // entra rotacionado, assenta reto
    const badgeW = Math.min(W * 0.78, baseSize * 12);
    const badgeH = baseSize * 2.4;
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2, cy);
    ctx.rotate(rot);
    ctx.scale(pop / squash, pop * squash);
    ctx.translate(-W / 2, -cy);

    // corpo do badge com gradiente
    const g = ctx.createLinearGradient(W / 2 - badgeW / 2, cy - badgeH / 2, W / 2 + badgeW / 2, cy + badgeH / 2);
    g.addColorStop(0, spec.accentA ?? "#00e5ff");
    g.addColorStop(1, spec.accentB ?? "#ff2ea6");
    ctx.fillStyle = g;
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = baseSize * 0.5;
    ctx.shadowOffsetY = baseSize * 0.12;
    ctx.beginPath();
    ctx.roundRect(W / 2 - badgeW / 2, cy - badgeH / 2, badgeW, badgeH, baseSize * 0.55);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    // borda interna
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = Math.max(2, baseSize * 0.06);
    ctx.beginPath();
    ctx.roundRect(
      W / 2 - badgeW / 2 + baseSize * 0.14,
      cy - badgeH / 2 + baseSize * 0.14,
      badgeW - baseSize * 0.28,
      badgeH - baseSize * 0.28,
      baseSize * 0.45
    );
    ctx.stroke();

    // headline dentro do badge (fonte menor, cabe)
    ctx.font = `900 ${Math.round(baseSize * 1.05)}px Inter, "Segoe UI", system-ui, sans-serif`;
    const inner = wrapHeadline(ctx, spec.headline.toUpperCase(), badgeW * 0.86);
    inner.forEach((ln, i) => {
      const y = cy + (i - (inner.length - 1) / 2) * baseSize * 1.2;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(ln, W / 2, y);
    });

    // sublinha (label) abaixo do badge
    if (spec.subline) {
      const sy = cy + badgeH / 2 + baseSize * 0.9 * pop;
      ctx.font = `700 ${Math.round(baseSize * 0.62)}px Inter, "Segoe UI", system-ui, sans-serif`;
      drawOutlinedText(ctx, spec.subline.toUpperCase(), W / 2, sy, { stroke: "#000", strokeW: baseSize * 0.1 });
    }

    // shine varrendo o badge
    const sweep = clamp01((t - 0.35) / 0.8);
    if (sweep > 0 && sweep < 1) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(W / 2 - badgeW / 2, cy - badgeH / 2, badgeW, badgeH, baseSize * 0.55);
      ctx.clip();
      ctx.globalCompositeOperation = "lighter";
      const sx = W / 2 - badgeW / 2 + badgeW * (-0.4 + 1.8 * sweep);
      const shine = ctx.createLinearGradient(sx - badgeW * 0.15, 0, sx + badgeW * 0.15, 0);
      shine.addColorStop(0, "rgba(255,255,255,0)");
      shine.addColorStop(0.5, "rgba(255,255,255,0.45)");
      shine.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = shine;
      ctx.fillRect(W / 2 - badgeW / 2, cy - badgeH / 2, badgeW, badgeH);
      ctx.restore();
    }
  } else if (spec.template === "particle_burst") {
    /* ---- explosão de partículas determinísticas + título com glow ---- */
    const burstP = easeOutExpo(clamp01(t / 0.7));
    const N = 42;
    ctx.globalAlpha = 1;
    for (let i = 0; i < N; i++) {
      const ang = hash01(i * 2.1) * Math.PI * 2;
      const speed = 0.25 + hash01(i * 3.3) * 0.75;
      const dist = Math.min(W, H) * 0.55 * speed * burstP;
      const size = (1.5 + hash01(i * 5.7) * 3.5) * (1 - burstP * 0.45);
      const px = W / 2 + Math.cos(ang) * dist;
      const py = cy + Math.sin(ang) * dist * 0.9;
      const pAlpha = Math.min(1, (1 - burstP) * 1.6 + 0.25) * alpha;
      ctx.globalAlpha = pAlpha;
      ctx.fillStyle = i % 3 === 0 ? spec.accentA ?? "#00e5ff" : i % 3 === 1 ? spec.accentB ?? "#ff2ea6" : "#ffffff";
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0.5, size), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = alpha;
    // título nascendo do centro com glow duplo
    const rise = 0.6 + 0.4 * spring(clamp01(t / 0.55));
    ctx.translate(W / 2, cy);
    ctx.scale(rise, rise);
    ctx.translate(-W / 2, -cy);
    ctx.shadowColor = spec.accentA ?? "#00e5ff";
    ctx.shadowBlur = baseSize * 0.5;
    lines.forEach((ln, i) => {
      ctx.fillStyle = "#ffffff";
      ctx.fillText(ln, W / 2, startY + i * lineH);
    });
    ctx.shadowBlur = 0;
  } else if (spec.template === "lower_third") {
    /* ---- barra de broadcast deslizando da esquerda + subtítulo ---- */
    const slide = easeOutCubic(clamp01(t / 0.55));
    const barH = baseSize * 2.3;
    const barW = W * 0.62 * slide;
    const by = H * 0.72; // terço inferior
    ctx.globalAlpha = alpha;

    // barra com gradiente e borda de acento
    const g = ctx.createLinearGradient(0, by, 0, by + barH);
    g.addColorStop(0, "rgba(10,10,14,0.92)");
    g.addColorStop(1, "rgba(10,10,14,0.72)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(W * 0.06, by, barW, barH, Math.min(18, barH * 0.3));
    ctx.fill();
    // acento vertical na esquerda da barra
    const accentW = Math.max(4, W * 0.008) * slide;
    const ag = ctx.createLinearGradient(0, by, 0, by + barH);
    ag.addColorStop(0, spec.accentA ?? "#00e5ff");
    ag.addColorStop(1, spec.accentB ?? "#ff2ea6");
    ctx.fillStyle = ag;
    ctx.fillRect(W * 0.06, by, accentW, barH);

    // headline (após a barra começar a abrir)
    if (slide > 0.35) {
      const ta = clamp01((slide - 0.35) / 0.5);
      ctx.globalAlpha = ta * outP;
      const tx = W * 0.06 + accentW + baseSize * 0.7;
      ctx.textAlign = "left";
      ctx.font = `900 ${Math.round(baseSize * 0.95)}px Inter, "Segoe UI", system-ui, sans-serif`;
      const l1 = wrapHeadline(ctx, spec.headline.toUpperCase(), barW - accentW - baseSize * 1.4).slice(0, 1)[0] ?? "";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(l1, tx, by + barH * (spec.subline ? 0.38 : 0.5));
      if (spec.subline) {
        ctx.font = `600 ${Math.round(baseSize * 0.55)}px Inter, "Segoe UI", system-ui, sans-serif`;
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.fillText(spec.subline.toUpperCase(), tx, by + barH * 0.72);
      }
      ctx.textAlign = "center";
    }
  } else if (spec.template === "counter_badge") {
    /* ---- contador com anel de progresso (estatística de tela) ---- */
    const target = spec.countTo ?? 100;
    const countP = easeOutExpo(clamp01(t / 1.2));
    const value = Math.round(target * countP);
    const R = Math.min(W, H) * 0.16;
    const ringY = cy - baseSize * 0.2;

    // anel de fundo + progresso
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(6, R * 0.14);
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.arc(W / 2, ringY, R, 0, Math.PI * 2);
    ctx.stroke();
    const ag = ctx.createLinearGradient(W / 2 - R, ringY - R, W / 2 + R, ringY + R);
    ag.addColorStop(0, spec.accentA ?? "#00e5ff");
    ag.addColorStop(1, spec.accentB ?? "#ff2ea6");
    ctx.strokeStyle = ag;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(W / 2, ringY, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * countP);
    ctx.stroke();

    // número central (fonte tabular, pop na mudança)
    const pop = 1 + 0.06 * Math.sin(countP * Math.PI * 6) * (1 - countP);
    ctx.save();
    ctx.translate(W / 2, ringY);
    ctx.scale(pop, pop);
    ctx.font = `900 ${Math.round(R * 0.85)}px "Inter", system-ui, sans-serif`;
    drawOutlinedText(ctx, String(value), 0, 0, { stroke: "#000", strokeW: R * 0.06 });
    ctx.restore();

    // label (headline) abaixo do anel
    ctx.font = `800 ${Math.round(baseSize * 0.78)}px Inter, "Segoe UI", system-ui, sans-serif`;
    const labelY = ringY + R + baseSize * 1.05;
    const label = spec.headline.toUpperCase();
    drawOutlinedText(ctx, label, W / 2, labelY, { stroke: "#000", strokeW: baseSize * 0.12 });
    if (spec.subline) {
      ctx.font = `600 ${Math.round(baseSize * 0.5)}px Inter, "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.fillText(spec.subline.toUpperCase(), W / 2, labelY + baseSize * 0.85);
    }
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
