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
 *
 * [t52] MOTION CINEMA EXPANDIDA (pedido de campo: "nível editor da Marvel"):
 * runtime de física spring/damped PARAMÉTRICO (dampedSpring — a solução
 * fechada do oscilador amortecido, gramática stiffness/damping) + 6 templates
 * novos: impact_frame (golpes ritmados + hold-frames), chromatic_glitch
 * (aberração RGB radial + scanlines + blocos), comic_wipe (painéis ink +
 * halftone + wipe diagonal), kinetic_mask (máscara por palavra + skew),
 * counter_rich (easing escolhível + prefix/suffix/decimais), logo_stinger
 * (bumper: monograma + máscara + luz + tracking). Parâmetros no
 * CodeLayerSpec (intensity/easing/direction/impactCount/prefix/suffix/
 * decimals/stiffness/damping) — TODOS opcionais, defaults preservam os 10
 * antigos byte a byte. Catálogo: 23 templates (16 do t51/t52 + 7 do R16
 * Pacote Cinema — adaptação de coreografia do HyperFrames, ver NOTICE.md).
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
  | "impact_frame"
  | "chromatic_glitch"
  | "comic_wipe"
  | "kinetic_mask"
  | "counter_rich"
  | "logo_stinger"
  | "cinema_lower"
  | "comment_card"
  | "follow_cta"
  | "music_card"
  | "post_card"
  | "anamorphic_flare"
  | "liquid_glass"
  | "fallback";

export interface CodeLayerSpec {
  template: MotionTemplate;
  headline: string;
  /** linha secundária (lower_third/badge/counter usam como subtítulo/label) */
  subline?: string;
  /** número-alvo do counter_badge/counter_rich (0→N com anel de progresso) */
  countTo?: number;
  /** fundo do card ("" = transparente — deixa o vídeo aparecer) */
  background?: string;
  /** cor de destaque primária (glitch/neon) */
  accentA?: string;
  /** cor de destaque secundária */
  accentB?: string;
  /** [t52] intensidade global dos efeitos (0.25 suave · 1 padrão · 2 agressivo) */
  intensity?: number;
  /** [t52] curva da entrada/contagem — expo | back | spring | elastic | cubic */
  easing?: "expo" | "back" | "spring" | "elastic" | "cubic";
  /** [t52] eixo do wipe/máscara/slide */
  direction?: "left" | "right" | "up" | "down";
  /** [t52] nº de golpes do impact_frame (1..5, default 3) */
  impactCount?: number;
  /** [t52] prefixo do counter_rich (ex.: "+", "R$" — máx 8 chars) */
  prefix?: string;
  /** [t52] sufixo do counter_rich (ex.: "%", "x" — máx 8 chars) */
  suffix?: string;
  /** [t52] casas decimais do counter_rich (0..2) */
  decimals?: number;
  /** [t52] física spring: rigidez 1..12 (maior = mais abrupto) */
  stiffness?: number;
  /** [t52] física spring: amortecimento 0.05..0.95 (menor = quica mais) */
  damping?: number;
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
  "impact_frame",
  "chromatic_glitch",
  "comic_wipe",
  "kinetic_mask",
  "counter_rich",
  "logo_stinger",
  "cinema_lower",
  "comment_card",
  "follow_cta",
  "music_card",
  "post_card",
  "anamorphic_flare",
  "liquid_glass",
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
  impact_frame:
    "golpes ritmados de impacto (shake + flash + zoom-punch) com hold-frames estilo anime — impactCount configura quantos golpes",
  chromatic_glitch:
    "aberração cromática RGB radial + scanlines + blocos de glitch em surtos determinísticos",
  comic_wipe:
    "painéis de quadrinho que entram em wipe diagonal com borda de tinta e halftone — direction escolhe o eixo",
  kinetic_mask:
    "tipografia cinética com máscara por palavra: cada palavra revelada por cortina que abre, com skew de energia",
  counter_rich:
    "contador rico: easing escolhível (expo/back/spring/elastic/cubic), prefixo, sufixo, decimais, anel + barra",
  logo_stinger:
    "bumper de abertura: monograma revelado por máscara, luz que varre, tracking fechando e partículas de assinatura",
  cinema_lower:
    "lower-third de cinema: barra dark glass entra por baixo (power3.out do HyperFrames yt-lower-third), filete dourado, shine que varre e subtítulo espaçado",
  comment_card:
    "card de comentário (yt-comment-card): avatar com pop elástico, texto revelado caractere a caractere e contagem de likes subindo — countTo é o número de likes",
  follow_cta:
    "CTA de follow (tiktok-follow): botão que é PRESSIONADO e solta com elastic.out, troca FOLLOW→FOLLOWING e vira cinza — a moeda dos shorts; countTo é a contagem de seguidores",
  music_card:
    "card de música (spotify-card): capa-vinil respirando em zoom lento, faixa/artista em stagger, barra de progresso que avança com o clipe",
  post_card:
    "print de post animado (x-post): card claro com avatar elástico, selo verificado e linha de ações — headline é o texto do post, subline é o @handle",
  anamorphic_flare:
    "look cinema barato (vfx-anamorphic-flare): streaks horizontais azuis em Lissajous com bloom aditivo e swell de ganho — o flare anamórfico como forma fechada em t",
  liquid_glass:
    "vidro líquido iOS (vfx-liquid-glass): cápsula frost com specular que vagueia (ponteiro sine.inOut), edges cromáticos ciano/rosa e respiração lenta",
  fallback: "título com fade + escala suave (honesto, sempre desenha)",
};

/** Templates que cobrem o vídeo com fundo próprio (cards de tela cheia). */
export function templateBackground(t: MotionTemplate): string {
  if (t === "glitch_pop") return "#0a0a0a";
  if (t === "neon_pulse") return "#0a0a0a";
  if (t === "cinematic_title") return "#08080c";
  if (t === "particle_burst") return "#0a0a12";
  if (t === "chromatic_glitch") return "#0a0a0a";
  if (t === "logo_stinger") return "#08080c";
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
 * NOTA FÍSICA HONESTA (achada pela própria prova t52): num oscilador
 * linear, normalizar o tempo pelo ASSENTAMENTO DO SISTEMA (4τ) anula o
 * stiffness — a curva normalizada só depende de ζ. Para o stiffness
 * significar algo, a janela [0,1] do easing é mapeada num tempo físico
 * FIXO da casa (4τ do sistema default: k=5, ζ=0.55) — aí k e ζ moldam a
 * curva de verdade (mais rígido = cresce e para mais cedo NA janela;
 * menos amortecido = mais quique). O resíduo físico (sistema lento que não
 * assenta dentro da janela) é devolvido ao alvo por BLEND terminal
 * contínuo (smoothstep): o counter nunca erra o número final e a curva
 * segue a física até o último momento.
 *
 * Gramática (a régua do painel e da tool):
 *   stiffness 1..12  → ω₀=√k: maior = mais abrupto dentro da janela;
 *   damping 0.05..0.95 → ζ: menor = mais overshoot/quique; ~0.95 quase crítico.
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
  const T = 4 / (0.55 * Math.sqrt(5)); // janela física FIXA da casa (4τ do default)
  const t = q * T;
  const env = Math.exp(-z * w0 * t);
  const x = 1 - env * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
  // blend terminal: corrige o resíduo do sistema lento SEMPRE chegando a 1
  const envEnd = Math.exp(-z * w0 * T);
  const xEnd = 1 - envEnd * (Math.cos(wd * T) + ((z * w0) / wd) * Math.sin(wd * T));
  const blend = q * q * (3 - 2 * q); // smoothstep: zero em 0, um em 1
  return x + (1 - xEnd) * blend;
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

/** [t52] Easings escolhíveis — a gramática do spec.easing (counter_rich e
 * entradas dos novos). "spring" delega na FÍSICA paramétrica (stiffness/damping
 * do spec fazem diferença REAL na curva — a prova do verify-t52 fecha isso). */
const EASING_KEYS = ["expo", "back", "spring", "elastic", "cubic"] as const;
export type MotionEasing = (typeof EASING_KEYS)[number];

function normEasing(v: unknown): MotionEasing | null {
  const s = String(v ?? "").trim().toLowerCase();
  return (EASING_KEYS as readonly string[]).includes(s) ? (s as MotionEasing) : null;
}

const DIRECTION_KEYS = ["left", "right", "up", "down"] as const;
export type MotionDirection = (typeof DIRECTION_KEYS)[number];

function normDirection(v: unknown): MotionDirection | null {
  const s = String(v ?? "").trim().toLowerCase();
  return (DIRECTION_KEYS as readonly string[]).includes(s) ? (s as MotionDirection) : null;
}

function clampNum(v: unknown, min: number, max: number): number | undefined {
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(max, Math.max(min, n));
}

/** resolve a FUNÇÃO de easing do spec (spring usa a física paramétrica). */
function easingFn(spec: CodeLayerSpec): (p: number) => number {
  switch (spec.easing) {
    case "back":
      return easeOutBack;
    case "elastic":
      return easeOutElastic;
    case "cubic":
      return easeOutCubic;
    case "spring":
      return (p: number) => dampedSpring(p, { stiffness: spec.stiffness, damping: spec.damping });
    case "expo":
    default:
      return easeOutExpo;
  }
}

/** [t52] formata o valor do counter_rich: decimais + agrupamento de milhar
 * (pt-BR: ponto) — determinístico, só dígitos e separadores ASCII. */
function formatCounterValue(value: number, decimals: number): string {
  const fixed = value.toFixed(decimals);
  const [intPart, decPart] = fixed.split(".");
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return decPart ? `${grouped},${decPart}` : grouped;
}

/**
 * Deriva o spec de desenho. Prioridade:
 *   1. hints explícitos (params da tool: headline / animation_style / background
 *      / intensity / easing / direction / impact_count / prefix / suffix /
 *      decimals / stiffness / damping)
 *   2. extração do tsx_code (o gerador da casa emite literais
 *      headline="..." e animation_style="..." no componente)
 *   3. fallback honesto (texto com fade+scale)
 */
export function parseCodeLayerSpec(
  hints:
    | {
        headline?: unknown;
        animation_style?: unknown;
        background?: unknown;
        subline?: unknown;
        countTo?: unknown;
        intensity?: unknown;
        easing?: unknown;
        direction?: unknown;
        impactCount?: unknown;
        impact_count?: unknown;
        prefix?: unknown;
        suffix?: unknown;
        decimals?: unknown;
        stiffness?: unknown;
        damping?: unknown;
      }
    | undefined,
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

  /* [t52] params de física/efeito: hints vencem; senão extrai do TSX. */
  let intensity = clampNum(hints?.intensity, 0.25, 2);
  let easing = normEasing(hints?.easing);
  let direction = normDirection(hints?.direction);
  let impactCount = clampNum(hints?.impactCount ?? hints?.impact_count, 1, 5);
  let prefix = hints?.prefix != null ? String(hints.prefix).slice(0, 8) : undefined;
  let suffix = hints?.suffix != null ? String(hints.suffix).slice(0, 8) : undefined;
  let decimals = clampNum(hints?.decimals, 0, 2);
  let stiffness = clampNum(hints?.stiffness, 1, 12);
  let damping = clampNum(hints?.damping, 0.05, 0.95);
  if (intensity === undefined) {
    const m = code.match(/intensity\s*[=:]\s*([0-9.]+)/);
    if (m) intensity = clampNum(m[1], 0.25, 2);
  }
  if (!easing) {
    const m = code.match(/easing\s*[=:]\s*["'`](\w+)["'`]/);
    if (m) easing = normEasing(m[1]);
  }
  if (!direction) {
    const m = code.match(/direction\s*[=:]\s*["'`](\w+)["'`]/);
    if (m) direction = normDirection(m[1]);
  }
  if (impactCount === undefined) {
    const m = code.match(/impact(?:Count|_count)?\s*[=:]\s*([0-9]+)/);
    if (m) impactCount = clampNum(m[1], 1, 5);
  }
  if (prefix === undefined) {
    const m = code.match(/prefix\s*[=:]\s*["'`]([^"'`\n]{0,8})["'`]/);
    if (m) prefix = m[1];
  }
  if (suffix === undefined) {
    const m = code.match(/suffix\s*[=:]\s*["'`]([^"'`\n]{0,8})["'`]/);
    if (m) suffix = m[1];
  }
  if (decimals === undefined) {
    const m = code.match(/decimals\s*[=:]\s*([0-2])/);
    if (m) decimals = Number(m[1]);
  }
  if (stiffness === undefined) {
    const m = code.match(/stiffness\s*[=:]\s*([0-9.]+)/);
    if (m) stiffness = clampNum(m[1], 1, 12);
  }
  if (damping === undefined) {
    const m = code.match(/damping\s*[=:]\s*([0-9.]+)/);
    if (m) damping = clampNum(m[1], 0.05, 0.95);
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
  /* [t52] só grava o que existe (honestidade do spec — mesmo princípio da
   * errata do typewriter: nada de promessa sem desenhista atrás). */
  if (intensity !== undefined) spec.intensity = intensity;
  if (easing) spec.easing = easing;
  if (direction) spec.direction = direction;
  if (impactCount !== undefined) spec.impactCount = Math.round(impactCount);
  if (prefix) spec.prefix = prefix;
  if (suffix) spec.suffix = suffix;
  if (decimals !== undefined) spec.decimals = Math.round(decimals);
  if (stiffness !== undefined) spec.stiffness = stiffness;
  if (damping !== undefined) spec.damping = damping;
  return spec;
}

/** [r16] hex (#rgb/#rrggbb) → rgba() com alpha — streaks/bloom do flare e
 * edges do vidro precisam de alpha variável sobre o accent do spec (o campo
 * é hex por lei da casa; a conversão é pura e honesta no fallback). */
function hexToRgba(hex: string, a: number): string {
  let h = String(hex ?? "").replace("#", "").trim();
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  const n = parseInt(h.slice(0, 6), 16);
  const alpha = Math.min(1, Math.max(0, a));
  if (Number.isNaN(n)) return `rgba(0,229,255,${alpha})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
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
  durationSec: number,
  pos?: { x: number; y: number }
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

  // [t79] POSIÇÃO DO LAYER — fração −1..1 do frame (a MESMA régua do
  // editor): o motion graphic posicionado (update_clip position /
  // nascimento t79) desenha onde a IA pôs. O translate vem DEPOIS do fundo
  // full-frame (backdrop cobre o frame; o card anda). Preview e export
  // passam o MESMO valor — uma verdade só.
  if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y) && (pos.x !== 0 || pos.y !== 0)) {
    ctx.translate((pos.x * W) / 2, (pos.y * H) / 2);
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
  } else if (spec.template === "impact_frame") {
    /* ---- [t52] impact frames: golpes ritmados + hold-frames (anime) ---- */
    const inten = Math.min(2, Math.max(0.25, spec.intensity ?? 1));
    const hits = Math.max(1, Math.min(5, spec.impactCount ?? 3));
    const period = 0.62; // um golpe a cada 620ms
    const effHit = Math.min(Math.floor(t / period), hits - 1); // congela no último
    const tInHit = t - effHit * period;
    const punch = easeOutExpo(clamp01(tInHit / 0.3));
    const zoom = 1 + (1 - punch) * 0.35 * inten;
    const shakeAmp = (1 - punch) * W * 0.014 * inten;
    const shx = (hash01(frameIdx * 3.7) - 0.5) * 2 * shakeAmp;
    const shy = (hash01(frameIdx * 5.1 + 2) - 0.5) * 2 * shakeAmp;
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2 + shx, cy + shy);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -cy);

    // speed-lines renascem a cada golpe (seed muda com o golpe)
    const rayA = (1 - punch) * 0.55 * inten;
    if (rayA > 0.02) {
      ctx.save();
      ctx.globalAlpha = rayA;
      ctx.strokeStyle = spec.accentA ?? "#00e5ff";
      const rays = 22;
      for (let r = 0; r < rays; r++) {
        const ang = (r / rays) * Math.PI * 2 + hash01(r + effHit * 13) * 0.22;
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

    // título com contorno de poster de impacto
    lines.forEach((ln, i) =>
      drawOutlinedText(ctx, ln, W / 2, startY + i * lineH, {
        stroke: "#000000",
        strokeW: baseSize * 0.22,
        fill: "#ffffff",
      })
    );

    // hold-frames: linhas de velocidade horizontais (manga) enquanto segura
    const holdT = clamp01((t - (hits - 1) * period - 0.3) / 0.35);
    if (holdT > 0) {
      ctx.globalAlpha = 0.5 * alpha * holdT;
      ctx.fillStyle = "#ffffff";
      for (let i = 0; i < 14; i++) {
        const top = hash01(i * 1.7 + 5) < 0.5;
        const ly = top ? H * (0.06 + hash01(i) * 0.1) : H * (0.84 + hash01(i + 3) * 0.1);
        const lw = W * (0.1 + hash01(i * 2.3) * 0.28) * holdT;
        ctx.fillRect(hash01(i * 9.1) < 0.5 ? W * 0.04 : W * 0.96 - lw, ly, lw, Math.max(2, H * 0.003));
      }
      ctx.globalAlpha = alpha;
    }

    // flash branco no instante de cada golpe
    const flash = clamp01(1 - tInHit / 0.12);
    if (flash > 0.02 && t < hits * period) {
      ctx.globalAlpha = flash * 0.5 * inten;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = alpha;
    }
  } else if (spec.template === "chromatic_glitch") {
    /* ---- [t52] aberração cromática RGB + scanlines + blocos ---- */
    const inten = Math.min(2, Math.max(0.25, spec.intensity ?? 1));
    const burstPhase = t % 0.9;
    const surge = burstPhase < 0.13 ? 1 - burstPhase / 0.13 : 0; // surtos de 4 frames
    const ab = W * (0.003 + 0.01 * inten) * (0.35 + surge * 1.6);
    const jitter = surge * W * 0.02 * inten;
    const jx = (hash01(frameIdx) - 0.5) * 2 * jitter;
    const scale = 1 + surge * 0.04 * inten;
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2 + jx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-W / 2, -cy);

    const drawChannel = (fill: string, sc: number, dx: number) => {
      ctx.save();
      ctx.translate(W / 2 + dx, cy);
      ctx.scale(sc, sc);
      ctx.translate(-W / 2, -cy);
      ctx.fillStyle = fill;
      lines.forEach((ln, i) => ctx.fillText(ln, W / 2, startY + i * lineH));
      ctx.restore();
    };
    // canais separados: vermelho expande, ciano contrai (aberração radial)
    ctx.globalCompositeOperation = "screen";
    drawChannel("#ff2040", 1 + (ab / W) * 2.2, ab * 0.4);
    drawChannel("#20d0ff", 1 - (ab / W) * 1.8, -ab * 0.4);
    ctx.globalCompositeOperation = "source-over";
    drawChannel("#ffffff", 1, 0);

    // blocos de glitch: fatias horizontais deslocadas nos surtos
    if (surge > 0.15) {
      const titleTop = startY - baseSize * 0.7;
      const bandH = baseSize * 0.34;
      for (let b = 0; b < 3; b++) {
        const bi = Math.floor(hash01(frameIdx * 1.31 + b * 7.7) * 5);
        const by = titleTop + bi * bandH;
        const dx = (hash01(frameIdx + b * 3.3) - 0.5) * 2 * W * 0.05 * surge * inten;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, by, W, bandH);
        ctx.clip();
        ctx.globalAlpha = alpha * 0.9;
        ctx.translate(dx, 0);
        ctx.fillStyle = "#ffffff";
        lines.forEach((ln, i) => ctx.fillText(ln, W / 2, startY + i * lineH));
        ctx.restore();
      }
      ctx.globalAlpha = alpha;
    }

    // scanlines leves (o card tem fundo próprio — tela de CRT)
    ctx.globalAlpha = 0.12 * alpha;
    ctx.fillStyle = "#000000";
    const slGap = Math.max(3, H * 0.007);
    for (let sy = (frameIdx % 2) * (slGap / 2); sy < H; sy += slGap) {
      ctx.fillRect(0, sy, W, Math.max(1, slGap / 3));
    }
    ctx.globalAlpha = alpha;
  } else if (spec.template === "comic_wipe") {
    /* ---- [t52] painéis de quadrinho + halftone + wipe ---- */
    const inten = Math.min(2, Math.max(0.25, spec.intensity ?? 1));
    const dir = spec.direction ?? "left";
    const words = spec.headline.toUpperCase().split(/\s+/).filter(Boolean).slice(0, 3);
    const panelW = W * 0.82;
    const panelH = Math.min(H * 0.24, baseSize * 3.2);
    const gap = H * 0.035;
    const totalH = words.length * panelH + (words.length - 1) * gap;
    const topY = cy - totalH / 2;
    ctx.font = `900 ${Math.round(baseSize * 1.25)}px Inter, "Segoe UI", system-ui, sans-serif`;

    words.forEach((w, pi) => {
      const delay = pi * 0.24;
      const wipeP = easeOutQuint(clamp01((t - delay) / 0.55)); // wipe diagonal
      if (wipeP <= 0) return;
      const py = topY + pi * (panelH + gap);
      // painel desliza no eixo da direction enquanto revela
      const slide = (1 - wipeP) * W * 0.18 * (dir === "right" ? -1 : dir === "left" ? 1 : 0);
      const slideY = (1 - wipeP) * H * 0.12 * (dir === "down" ? -1 : dir === "up" ? 1 : 0);
      const px = W / 2 - panelW / 2 + slide;
      const ppy = py + slideY;
      ctx.save();
      // wipe: clip em paralelogramo que cresce (diagonal de tinta)
      const diag = panelH * 0.45;
      const revealW = panelW * wipeP;
      ctx.beginPath();
      ctx.moveTo(px, ppy);
      ctx.lineTo(px + revealW, ppy);
      ctx.lineTo(px + Math.max(0, revealW - diag), ppy + panelH);
      ctx.lineTo(px - Math.min(diag, revealW), ppy + panelH);
      ctx.closePath();
      ctx.clip();
      // corpo do painel: papel escuro + halftone dots do acento
      ctx.globalAlpha = alpha * 0.94;
      ctx.fillStyle = "#101014";
      ctx.fillRect(px, ppy, panelW, panelH);
      ctx.globalAlpha = alpha * 0.5;
      ctx.fillStyle = pi % 2 === 0 ? spec.accentA ?? "#00e5ff" : spec.accentB ?? "#ff2ea6";
      const dotGap = Math.max(10, baseSize * 0.8);
      const dotR = dotGap * 0.16 * inten;
      for (let dx = px + dotGap / 2; dx < px + panelW; dx += dotGap) {
        for (let dy = ppy + dotGap / 2; dy < ppy + panelH; dy += dotGap) {
          ctx.beginPath();
          ctx.arc(dx, dy, Math.max(0.6, dotR * (0.4 + hash01(dx * 0.13 + dy * 0.29) * 0.9)), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // palavra com pop elástico ao completar o wipe
      const pop = easeOutBack(clamp01((t - delay - 0.4) / 0.3));
      ctx.globalAlpha = alpha;
      ctx.save();
      ctx.translate(px + panelW / 2, ppy + panelH / 2);
      ctx.scale(0.6 + 0.4 * Math.max(0.01, pop), 0.6 + 0.4 * Math.max(0.01, pop));
      ctx.fillStyle = "#ffffff";
      ctx.fillText(w, 0, 0);
      ctx.restore();
      ctx.restore();
      // borda de tinta (ink) por fora do clip, acompanhando o wipe
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = "#0a0a12";
      ctx.lineWidth = Math.max(3, baseSize * 0.13);
      ctx.beginPath();
      ctx.moveTo(px, ppy);
      ctx.lineTo(px + revealW, ppy);
      ctx.lineTo(px + Math.max(0, revealW - diag), ppy + panelH);
      ctx.lineTo(px - Math.min(diag, revealW), ppy + panelH);
      ctx.closePath();
      ctx.stroke();
    });

    // sparkles de ação nos cantos (4 pontas, determinísticos)
    const sparkP = clamp01((t - 0.9) / 0.4);
    if (sparkP > 0) {
      ctx.globalAlpha = alpha * sparkP;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(2, baseSize * 0.08);
      for (let s = 0; s < 3; s++) {
        const sx = W * (0.1 + hash01(s * 3.1) * 0.8);
        const sy = H * (0.1 + hash01(s * 7.7) * 0.8);
        const sr = baseSize * (0.5 + hash01(s * 5.3) * 0.7) * sparkP * inten;
        ctx.beginPath();
        ctx.moveTo(sx - sr, sy);
        ctx.lineTo(sx + sr, sy);
        ctx.moveTo(sx, sy - sr);
        ctx.lineTo(sx, sy + sr);
        ctx.stroke();
      }
      ctx.globalAlpha = alpha;
    }
  } else if (spec.template === "kinetic_mask") {
    /* ---- [t52] tipografia cinética com máscara por palavra ---- */
    const inten = Math.min(2, Math.max(0.25, spec.intensity ?? 1));
    const dir = spec.direction ?? "left";
    const words = spec.headline.toUpperCase().split(/\s+/).filter(Boolean).slice(0, 6);
    const per = 0.26;
    ctx.font = `900 ${Math.round(baseSize * 1.5)}px Inter, "Segoe UI", system-ui, sans-serif`;
    const wordH = baseSize * 2.15;
    words.forEach((w, wi) => {
      const enter = clamp01((t - wi * per) / 0.5);
      if (enter <= 0) return;
      const rev = easeOutCubic(enter);
      const y = cy - ((words.length - 1) * wordH) / 2 + wi * wordH;
      const ww = ctx.measureText(w).width;
      const mw = ww * rev;
      const bx = W / 2 - ww / 2;
      const mx = dir === "right" ? bx + (ww - mw) : bx; // left abre →; right abre ←
      ctx.globalAlpha = Math.min(enter * 2.2, 1) * outP;
      ctx.save();
      ctx.beginPath();
      ctx.rect(mx, y - wordH * 0.44, Math.max(0.1, mw), wordH * 0.88);
      ctx.clip();
      // skew de energia: entra inclinado, assenta reto (alternado)
      const skew = (1 - easeOutBack(enter)) * 0.18 * (wi % 2 === 0 ? 1 : -1) * inten;
      ctx.transform(1, 0, skew, 1, 0, 0);
      ctx.fillStyle = wi % 3 === 2 ? spec.accentA ?? "#00e5ff" : "#ffffff";
      ctx.fillText(w, W / 2, y);
      ctx.restore();
      // barra de máscara: a cortina que acompanha a revelação e some
      if (enter < 1) {
        const barW = Math.max(3, W * 0.004);
        ctx.globalAlpha = alpha * (1 - rev * 0.55);
        ctx.fillStyle = spec.accentB ?? "#ff2ea6";
        ctx.fillRect(
          dir === "left" ? mx + mw - barW : mx,
          y - wordH * 0.4,
          barW,
          wordH * 0.8 * Math.max(0.05, rev)
        );
      }
    });
    ctx.globalAlpha = alpha;
  } else if (spec.template === "counter_rich") {
    /* ---- [t52] contador rico: easing escolhível + prefix/suffix ---- */
    const target = spec.countTo ?? 100;
    const ease = easingFn(spec); // spring usa a FÍSICA paramétrica do spec
    const countP = ease(clamp01(t / 1.3));
    const decimals = Math.max(0, Math.min(2, spec.decimals ?? 0));
    const value = target * Math.max(0, countP);
    const label = `${spec.prefix ?? ""}${formatCounterValue(value, decimals)}${spec.suffix ?? ""}`;
    const R = Math.min(W, H) * 0.16;
    const ringY = cy - baseSize * 0.2;

    // anel de fundo + progresso (mesma máquina do counter_badge)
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
    ctx.arc(W / 2, ringY, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, countP));
    ctx.stroke();

    // número central com pop por mudança de valor (determinístico)
    const pop = 1 + 0.06 * Math.sin(countP * Math.PI * 6) * (1 - countP);
    ctx.save();
    ctx.translate(W / 2, ringY);
    ctx.scale(pop, pop);
    ctx.font = `900 ${Math.round(R * 0.72)}px "Inter", system-ui, sans-serif`;
    drawOutlinedText(ctx, label, 0, 0, { stroke: "#000", strokeW: R * 0.055 });
    ctx.restore();

    // barra de progresso retangular embaixo (vida extra além do anel)
    const barW = W * 0.42 * Math.max(0, countP);
    const barY = ringY + R + baseSize * 0.55;
    const bg2 = ctx.createLinearGradient(W / 2 - barW / 2, 0, W / 2 + barW / 2, 0);
    bg2.addColorStop(0, spec.accentA ?? "#00e5ff");
    bg2.addColorStop(1, spec.accentB ?? "#ff2ea6");
    ctx.fillStyle = bg2;
    ctx.beginPath();
    ctx.roundRect(W / 2 - (W * 0.42) / 2, barY, Math.max(0.1, barW), Math.max(3, H * 0.005), Math.max(1.5, H * 0.0025));
    ctx.fill();

    // label (headline) abaixo da barra
    ctx.font = `800 ${Math.round(baseSize * 0.78)}px Inter, "Segoe UI", system-ui, sans-serif`;
    const labelY = barY + baseSize * 1.15;
    drawOutlinedText(ctx, spec.headline.toUpperCase(), W / 2, labelY, { stroke: "#000", strokeW: baseSize * 0.12 });
    if (spec.subline) {
      ctx.font = `600 ${Math.round(baseSize * 0.5)}px Inter, "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.fillText(spec.subline.toUpperCase(), W / 2, labelY + baseSize * 0.85);
    }
  } else if (spec.template === "logo_stinger") {
    /* ---- [t52] logo stinger: bumper de abertura ---- */
    const inten = Math.min(2, Math.max(0.25, spec.intensity ?? 1));
    const words = spec.headline.toUpperCase().split(/\s+/).filter(Boolean);
    const mono =
      words.length >= 2
        ? (words[0][0] ?? "G") + (words[words.length - 1][0] ?? "C")
        : (words[0] ?? "GC").slice(0, 2);
    const R = Math.min(W, H) * 0.28;
    const monoSize = R * 1.0;
    const reveal = easeOutQuint(clamp01((t - 0.1) / 0.55));
    // saída: colapsa para linha central e some (stinger clássico)
    const collapse = clamp01((dur - t) / 0.35);
    const sy = Math.max(0.02, collapse);
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2, cy);
    ctx.scale(1, sy);
    ctx.translate(-W / 2, -cy);

    // partículas de assinatura: rastros que sobem dos cantos
    const riseP = easeOutCubic(clamp01(t / 1.2));
    for (let s = 0; s < 3; s++) {
      const sx = W * (0.16 + s * 0.34) + Math.sin(t * 1.7 + s * 2.1) * W * 0.02;
      const trailTop = cy + R * (1.1 - riseP * (1.6 + hash01(s) * 0.8));
      ctx.globalAlpha = alpha * 0.5 * riseP;
      ctx.strokeStyle = s % 2 === 0 ? spec.accentA ?? "#00e5ff" : spec.accentB ?? "#ff2ea6";
      ctx.lineWidth = Math.max(2, R * 0.035);
      ctx.beginPath();
      ctx.moveTo(sx, cy + R * 1.1);
      ctx.lineTo(sx, trailTop);
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle as string;
      ctx.beginPath();
      ctx.arc(sx, trailTop, Math.max(1.5, R * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = alpha;

    // monograma revelado por máscara vertical que abre
    const maskH = monoSize * 1.35 * reveal;
    ctx.save();
    ctx.beginPath();
    ctx.rect(W / 2 - R * 1.1, cy - maskH / 2, R * 2.2, Math.max(0.1, maskH));
    ctx.clip();
    ctx.font = `900 ${Math.round(monoSize)}px Inter, "Segoe UI", system-ui, sans-serif`;
    // vazado: contorno grosso + preenchimento do acento
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(3, monoSize * 0.06);
    ctx.strokeText(mono, W / 2, cy + monoSize * 0.05);
    ctx.fillStyle = spec.accentA ?? "#00e5ff";
    ctx.globalAlpha = alpha * 0.22;
    ctx.fillText(mono, W / 2, cy + monoSize * 0.05);
    ctx.globalAlpha = alpha;
    ctx.restore();

    // linha de base + luz que varre o monograma (~0.7s)
    const lineW = W * 0.5 * reveal;
    ctx.strokeStyle = spec.accentB ?? "#ff2ea6";
    ctx.lineWidth = Math.max(2, H * 0.004);
    ctx.beginPath();
    ctx.moveTo(W / 2 - lineW / 2, cy + R * 0.75);
    ctx.lineTo(W / 2 + lineW / 2, cy + R * 0.75);
    ctx.stroke();
    const sweep = clamp01((t - 0.7) / 0.9);
    if (sweep > 0 && sweep < 1) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const sx = W * (-0.3 + 1.6 * sweep);
      const shine = ctx.createLinearGradient(sx - W * 0.1, 0, sx + W * 0.1, 0);
      shine.addColorStop(0, "rgba(255,255,255,0)");
      shine.addColorStop(0.5, "rgba(255,255,255,0.3)");
      shine.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = shine;
      ctx.fillRect(0, cy - R, W, R * 2);
      ctx.restore();
    }

    // headline completo embaixo com tracking fechando (2.0 → 1)
    const track = 1 + 1.0 * (1 - easeOutCubic(clamp01((t - 0.45) / 0.9)));
    const label = spec.headline.toUpperCase().slice(0, 40);
    ctx.font = `700 ${Math.round(baseSize * 0.7)}px Inter, "Segoe UI", system-ui, sans-serif`;
    const chars = [...label];
    const widths = chars.map((c) => ctx.measureText(c).width);
    const total = widths.reduce((s, wd) => s + wd, 0) * track;
    let lx = W / 2 - total / 2;
    const ly = cy + R * 1.15;
    const la = clamp01((t - 0.45) / 0.5) * outP;
    ctx.globalAlpha = la * inten;
    chars.forEach((c, i) => {
      ctx.fillText(c, lx + widths[i] / 2, ly);
      lx += widths[i] * track;
    });
    ctx.globalAlpha = alpha;
  } else if (spec.template === "cinema_lower") {
    /* ---- [r16] PACOTE CINEMA · cinema_lower (HyperFrames yt-lower-third,
     * 242l) — coreografia portada: card desliza por baixo 0.5s power3.out
     * (= easeOutCubic da casa), shine varre a barra UMA vez, saída espelhada
     * pelo envelope. direction muda o eixo da entrada; easing escolhe a curva
     * (default fiel ao HF: cubic). ---- */
    const inten = Math.min(2, Math.max(0.25, spec.intensity ?? 1));
    const ef = spec.easing ? easingFn(spec) : easeOutCubic;
    const ep = ef(clamp01(t / 0.5));
    const dir = spec.direction ?? "up";
    const barH = baseSize * 2.35;
    const barW = W * 0.64;
    const by = H * 0.74; // terço inferior de broadcast
    let ox = 0;
    let oy = 0;
    if (dir === "up") oy = H * 0.16 * (1 - ep);
    else if (dir === "down") oy = -H * 0.16 * (1 - ep);
    else if (dir === "left") ox = -W * 0.35 * (1 - ep);
    else ox = W * 0.35 * (1 - ep);
    ctx.globalAlpha = alpha;
    ctx.translate(ox, oy);

    // barra dark glass
    const g = ctx.createLinearGradient(0, by, 0, by + barH);
    g.addColorStop(0, "rgba(12,12,16,0.92)");
    g.addColorStop(1, "rgba(12,12,16,0.70)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(W * 0.06, by, barW * ep, barH, Math.min(14, barH * 0.28));
    ctx.fill();
    // filete dourado (o look cinema do bloco) + hairline superior
    const gold = ctx.createLinearGradient(0, by, 0, by + barH);
    gold.addColorStop(0, "#d4af37");
    gold.addColorStop(1, "#f6e27a");
    ctx.fillStyle = gold;
    ctx.fillRect(W * 0.06, by, Math.max(4, W * 0.007) * ep, barH);
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(W * 0.06, by, barW * ep, Math.max(1, H * 0.0012));

    // headline (stagger: só depois da barra abrir — o ritmo do HF)
    if (ep > 0.4) {
      const ta = clamp01((ep - 0.4) / 0.45) * outP;
      ctx.globalAlpha = ta;
      const tx = W * 0.06 + Math.max(4, W * 0.007) + baseSize * 0.7;
      ctx.textAlign = "left";
      ctx.font = `800 ${Math.round(baseSize * 0.92)}px Inter, "Segoe UI", system-ui, sans-serif`;
      const l1 = wrapHeadline(ctx, spec.headline.toUpperCase(), barW - baseSize * 2).slice(0, 1)[0] ?? "";
      drawOutlinedText(ctx, l1, tx, by + barH * (spec.subline ? 0.4 : 0.55), { stroke: "#000", strokeW: baseSize * 0.1 });
      if (spec.subline) {
        ctx.font = `600 ${Math.round(baseSize * 0.42)}px Inter, "Segoe UI", system-ui, sans-serif`;
        ctx.fillStyle = "rgba(246,226,122,0.9)";
        ctx.fillText([...spec.subline.toUpperCase()].join(" ").slice(0, 60), tx, by + barH * 0.74);
      }
      ctx.textAlign = "center";
      ctx.globalAlpha = alpha;
    }

    // shine varrendo a barra (uma vez, depois de assentar)
    const sweep = clamp01((t - 1.1) / 0.6);
    if (sweep > 0 && sweep < 1) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const sx = W * 0.06 + barW * sweep;
      const shine = ctx.createLinearGradient(sx - W * 0.09, 0, sx + W * 0.09, 0);
      shine.addColorStop(0, "rgba(255,255,255,0)");
      shine.addColorStop(0.5, `rgba(255,255,255,${0.28 * inten})`);
      shine.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = shine;
      ctx.fillRect(W * 0.06, by, barW, barH);
      ctx.restore();
    }
  } else if (spec.template === "comment_card") {
    /* ---- [r16] PACOTE CINEMA · comment_card (HyperFrames yt-comment-card)
     * — coreografia portada: avatar com pop back.out (easeOutBack 0.45s),
     * meta sobe 0.4s com stagger 0.12s, texto do comentário revelado
     * CARACTERE a CARACTERE (stagger do HF), linha de likes por último.
     * countTo = número de likes. ---- */
    const inten = Math.min(2, Math.max(0.25, spec.intensity ?? 1));
    const ep = easeOutCubic(clamp01(t / 0.55));
    const dir = spec.direction ?? "up";
    const cw = Math.min(W * 0.52, baseSize * 10.5);
    const ch = baseSize * 3.6;
    const cx = W * 0.07;
    const cyy = H * 0.58;
    let ox = 0;
    let oy = H * 0.14 * (1 - ep);
    if (dir === "left") { ox = -W * 0.3 * (1 - ep); oy = 0; }
    else if (dir === "right") { ox = W * 0.3 * (1 - ep); oy = 0; }
    else if (dir === "down") oy = -H * 0.14 * (1 - ep);
    ctx.globalAlpha = alpha;
    ctx.translate(ox, oy);

    // card escuro arredondado
    ctx.fillStyle = "rgba(15,15,20,0.88)";
    ctx.beginPath();
    ctx.roundRect(cx, cyy, cw, ch, Math.min(22, baseSize * 0.6));
    ctx.fill();

    // avatar: círculo com a inicial, pop elástico (HF back.out)
    const ap = easeOutBack(clamp01(t / 0.45));
    const ar = baseSize * 0.95 * Math.max(0.05, ap);
    const ax = cx + baseSize * 1.15;
    const ay = cyy + baseSize * 1.25;
    const av = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
    av.addColorStop(0, spec.accentA ?? "#00e5ff");
    av.addColorStop(1, spec.accentB ?? "#ff2ea6");
    ctx.fillStyle = av;
    ctx.beginPath();
    ctx.arc(ax, ay, ar, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0b0b10";
    ctx.font = `900 ${Math.round(ar)}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.fillText((spec.headline.trim()[0] ?? "G").toUpperCase(), ax, ay + ar * 0.05);

    // meta: nome (subline) sobe com stagger 0.12s
    const mp = easeOutCubic(clamp01((t - 0.12) / 0.4));
    if (mp > 0) {
      ctx.globalAlpha = alpha * mp;
      ctx.textAlign = "left";
      ctx.font = `800 ${Math.round(baseSize * 0.62)}px Inter, "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = "#ffffff";
      ctx.fillText((spec.subline ?? "comentário").toUpperCase().slice(0, 28), ax + ar + baseSize * 0.55, cyy + baseSize * 1.0 - (1 - mp) * baseSize * 0.3);
      ctx.textAlign = "center";
      ctx.globalAlpha = alpha;
    }

    // texto do comentário: headline revelada caractere a caractere
    const body = spec.headline.trim() || "GALAXY CUT";
    const shown = Math.ceil(body.length * clamp01((t - 0.25) / 0.9));
    ctx.textAlign = "left";
    ctx.font = `600 ${Math.round(baseSize * 0.58)}px Inter, "Segoe UI", system-ui, sans-serif`;
    const wrapped = wrapHeadline(ctx, body, cw - baseSize * 1.9).slice(0, 3);
    let budget = Math.max(0, shown);
    wrapped.forEach((ln, i) => {
      if (budget <= 0) return;
      const part = ln.slice(0, budget);
      budget -= ln.length;
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fillText(part, cx + baseSize * 1.0, cyy + baseSize * 2.15 + i * baseSize * 0.78);
    });
    ctx.textAlign = "center";

    // linha de likes: ♥ pulsando (a moeda social NUNCA para) + countTo
    // count-up (easeOutExpo 1.2s) + responder
    const target = spec.countTo ?? 428;
    const likes = Math.round(target * easeOutExpo(clamp01(t / 1.2)));
    const lp = easeOutCubic(clamp01((t - 0.5) / 0.35));
    if (lp > 0) {
      ctx.globalAlpha = alpha * lp;
      ctx.textAlign = "left";
      ctx.font = `700 ${Math.round(baseSize * 0.5)}px Inter, "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = `rgba(255,86,120,${0.85 * inten})`;
      const heartY = cyy + ch - baseSize * 0.5 + Math.sin(Math.PI * 2 * 1.2 * t) * baseSize * 0.045;
      ctx.fillText("♥", cx + baseSize * 1.0, heartY);
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.fillText(String(likes), cx + baseSize * 1.55, cyy + ch - baseSize * 0.5);
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.fillText("responder", cx + baseSize * 4.2, cyy + ch - baseSize * 0.5);
      ctx.textAlign = "center";
      ctx.globalAlpha = alpha;
    }
  } else if (spec.template === "follow_cta") {
    /* ---- [r16] PACOTE CINEMA · follow_cta (HyperFrames tiktok-follow, 263l)
     * — coreografia portada: card por baixo 0.5s power3.out; botão PRESSIONA
     * em 1.0s (scale 0.92 · 0.15s power2.out), SOLTA com elastic.out(1,0.4)
     * em 1.15s, fundo troca pro cinza #2f2f2f e rótulo FOLLOW→FOLLOWING —
     * a assinatura do bloco. countTo = seguidores. ---- */
    const inten = Math.min(2, Math.max(0.25, spec.intensity ?? 1));
    const ep = easeOutCubic(clamp01(t / 0.5));
    const followers = Math.round((spec.countTo ?? 1284) * easeOutExpo(clamp01(t / 1.1)));
    ctx.globalAlpha = alpha;
    ctx.translate(0, H * 0.1 * (1 - ep));

    // pill de perfil: avatar + @handle (headline, sem espaços)
    const pw = Math.min(W * 0.6, baseSize * 9.5);
    const ph = baseSize * 1.7;
    const px = W / 2 - pw / 2;
    const py = H * 0.62;
    ctx.fillStyle = "rgba(12,12,16,0.82)";
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, ph / 2);
    ctx.fill();
    const ar = baseSize * 0.62;
    const ax = px + ph / 2;
    const ay = py + ph / 2;
    const av = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
    av.addColorStop(0, spec.accentA ?? "#00e5ff");
    av.addColorStop(1, spec.accentB ?? "#ff2ea6");
    ctx.fillStyle = av;
    ctx.beginPath();
    ctx.arc(ax, ay, ar, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0b0b10";
    ctx.font = `900 ${Math.round(ar * 1.15)}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.fillText((spec.headline.trim()[0] ?? "@").toUpperCase(), ax, ay + ar * 0.06);
    ctx.font = `800 ${Math.round(baseSize * 0.62)}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "left";
    ctx.fillText(("@" + spec.headline.trim().toLowerCase().replace(/\s+/g, "")).slice(0, 18), ax + ar + baseSize * 0.4, ay + baseSize * 0.08);
    ctx.textAlign = "center";

    // contagem de seguidores acima do botão
    ctx.font = `700 ${Math.round(baseSize * 0.5)}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText(`${followers} seguidores`, W / 2, py + ph + baseSize * 0.75);

    // botão: press (1.0s) → elastic release (1.15s) — o coração do bloco
    let bs = 1;
    if (t >= 1.15) bs = 1 + 0.08 * easeOutElastic(clamp01((t - 1.15) / 0.4));
    else if (t >= 1.0) bs = 0.92 + 0.08 * easeOutCubic(clamp01((t - 1.0) / 0.15));
    const followed = t >= 1.15; // swap FOLLOW → FOLLOWING (0.08s no HF)
    const bw = baseSize * 6.2;
    const bh = baseSize * 1.35;
    const bx = W / 2 - bw / 2;
    const byy = py + ph + baseSize * 1.15;
    ctx.save();
    ctx.translate(W / 2, byy + bh / 2);
    ctx.scale(bs, bs);
    ctx.translate(-W / 2, -(byy + bh / 2));
    const bg = ctx.createLinearGradient(bx, byy, bx + bw, byy + bh);
    if (followed) {
      bg.addColorStop(0, "#2f2f2f");
      bg.addColorStop(1, "#3a3a3a");
    } else {
      bg.addColorStop(0, spec.accentA ?? "#00e5ff");
      bg.addColorStop(1, spec.accentB ?? "#ff2ea6");
    }
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(bx, byy, bw, bh, bh / 2);
    ctx.fill();
    ctx.font = `900 ${Math.round(baseSize * 0.6)}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = followed ? "rgba(255,255,255,0.85)" : "#0b0b10";
    ctx.fillText(followed ? "FOLLOWING" : "FOLLOW", W / 2, byy + bh * 0.54);
    ctx.restore();

    // anel pulsando enquanto espera o toque (idle < 1.0s)
    if (t < 1.0) {
      const ring = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 1.2);
      ctx.strokeStyle = hexToRgba(spec.accentA ?? "#00e5ff", 0.45 * ring * inten);
      ctx.lineWidth = Math.max(2, baseSize * 0.08);
      ctx.beginPath();
      ctx.roundRect(bx - 6, byy - 6, bw + 12, bh + 12, (bh + 12) / 2);
      ctx.stroke();
    }
  } else if (spec.template === "music_card") {
    /* ---- [r16] PACOTE CINEMA · music_card (HyperFrames spotify-card) —
     * coreografia portada: capa e textos em stagger power2.out (= easeOutCubic
     * 0.4-0.7s), RESPIRAÇÃO em zoom lento (scale 1→1.015 power1.inOut do HF
     * → swell senoidal única sobre o clipe, como o gain do flare), barra de
     * progresso avançando com o tempo do CLIPE, notas sobem da capa. ---- */
    const inten = Math.min(2, Math.max(0.25, spec.intensity ?? 1));
    const ep = easeOutCubic(clamp01(t / 0.7));
    const breathe = 1 + 0.015 * Math.sin(Math.PI * clamp01(t / dur));
    ctx.globalAlpha = alpha;
    ctx.translate(0, H * 0.06 * (1 - ep));
    ctx.translate(W * 0.5, H * 0.55);
    ctx.scale(breathe, breathe);
    ctx.translate(-W * 0.5, -H * 0.55);

    const side = spec.direction === "right" ? W * 0.6 : W * 0.1;
    const cardW = Math.min(W * 0.46, baseSize * 10.5);
    const cardH = baseSize * 4.1;
    ctx.fillStyle = "rgba(14,14,18,0.88)";
    ctx.beginPath();
    ctx.roundRect(side, H * 0.55 - cardH / 2, cardW, cardH, Math.min(20, baseSize * 0.5));
    ctx.fill();
    // capa-vinil: quadrado arredondado + sulcos concêntricos
    const cov = baseSize * 2.9;
    const cvx = side + baseSize * 0.6;
    const cvy = H * 0.55 - cardH / 2 + (cardH - cov) / 2;
    const covg = ctx.createLinearGradient(cvx, cvy, cvx + cov, cvy + cov);
    covg.addColorStop(0, spec.accentA ?? "#00e5ff");
    covg.addColorStop(1, spec.accentB ?? "#ff2ea6");
    ctx.fillStyle = covg;
    ctx.beginPath();
    ctx.roundRect(cvx, cvy, cov, cov, Math.min(12, baseSize * 0.3));
    ctx.fill();
    ctx.strokeStyle = "rgba(10,10,14,0.55)";
    for (let g2 = 1; g2 <= 3; g2++) {
      ctx.lineWidth = Math.max(1, baseSize * 0.045);
      ctx.beginPath();
      ctx.arc(cvx + cov / 2, cvy + cov / 2, (cov / 2) * (g2 / 4.2), 0, Math.PI * 2);
      ctx.stroke();
    }
    // notas subindo da capa (2, fases determinísticas por hash01)
    for (let n2 = 0; n2 < 2; n2++) {
      const np = clamp01((t - 0.6 - n2 * 0.5) / 1.4);
      if (np <= 0 || np >= 1) continue;
      const nx = cvx + cov * (0.3 + 0.4 * hash01(n2 * 9.1)) + Math.sin(np * Math.PI * 3 + n2) * baseSize * 0.35;
      const ny = cvy - np * baseSize * 2.2;
      ctx.globalAlpha = alpha * Math.sin(np * Math.PI) * 0.9;
      ctx.font = `700 ${Math.round(baseSize * 0.7)}px Inter, "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(n2 === 0 ? "♪" : "♫", nx, ny);
      ctx.globalAlpha = alpha;
    }
    // faixa (headline) + artista (subline) em stagger
    const tp = easeOutCubic(clamp01((t - 0.18) / 0.5));
    if (tp > 0) {
      ctx.globalAlpha = alpha * tp;
      ctx.textAlign = "left";
      ctx.font = `800 ${Math.round(baseSize * 0.68)}px Inter, "Segoe UI", system-ui, sans-serif`;
      const tx = cvx + cov + baseSize * 0.65;
      const track = wrapHeadline(ctx, spec.headline.toUpperCase(), side + cardW - tx - baseSize * 0.6).slice(0, 2);
      ctx.fillStyle = "#ffffff";
      track.forEach((ln, i) => ctx.fillText(ln, tx, H * 0.55 - baseSize * 0.55 + i * baseSize * 0.8 - (1 - tp) * baseSize * 0.2));
      ctx.font = `600 ${Math.round(baseSize * 0.5)}px Inter, "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = "rgba(255,255,255,0.72)";
      ctx.fillText((spec.subline ?? "trilha do clipe").slice(0, 32), tx, H * 0.55 + baseSize * 0.75);
      ctx.textAlign = "center";
      ctx.globalAlpha = alpha;
    }
    // barra de progresso: avança com o CLIPE (t/dur) + tempos mm:ss
    const pgy = H * 0.55 + cardH / 2 - baseSize * 0.55;
    const pgx = side + baseSize * 0.6;
    const pgw = cardW - baseSize * 1.2;
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.beginPath();
    ctx.roundRect(pgx, pgy, pgw, Math.max(3, baseSize * 0.12), baseSize * 0.06);
    ctx.fill();
    const prog = clamp01(t / dur);
    const pgrad = ctx.createLinearGradient(pgx, 0, pgx + pgw, 0);
    pgrad.addColorStop(0, spec.accentA ?? "#00e5ff");
    pgrad.addColorStop(1, spec.accentB ?? "#ff2ea6");
    ctx.fillStyle = pgrad;
    ctx.beginPath();
    ctx.roundRect(pgx, pgy, Math.max(baseSize * 0.12, pgw * prog), Math.max(3, baseSize * 0.12), baseSize * 0.06);
    ctx.fill();
    ctx.font = `600 ${Math.round(baseSize * 0.38)}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
    ctx.textAlign = "left";
    ctx.fillText(mmss(t), pgx, pgy + baseSize * 0.55);
    ctx.textAlign = "right";
    ctx.fillText(mmss(dur), pgx + pgw, pgy + baseSize * 0.55);
    ctx.textAlign = "center";
  } else if (spec.template === "post_card") {
    /* ---- [r16] PACOTE CINEMA · post_card (HyperFrames x-post) — coreografia
     * portada: card CLARO entra por baixo 0.6s power3.out, avatar press/elastic
     * (0.12s + elastic.out 0.4s — a mesma mão do tiktok-follow), nome+handle
     * em stagger, saída y+400 power3.in (envelope da casa). headline = texto
     * do post; subline = @handle; countTo = likes. ---- */
    const ep = easeOutCubic(clamp01(t / 0.6));
    ctx.globalAlpha = alpha;
    ctx.translate(0, H * 0.18 * (1 - ep));

    const cw = Math.min(W * 0.56, baseSize * 12);
    const ch = baseSize * 4.6;
    const cx = W / 2 - cw / 2;
    const cyy = H * 0.3;
    ctx.fillStyle = "rgba(255,255,255,0.97)";
    ctx.beginPath();
    ctx.roundRect(cx, cyy, cw, ch, Math.min(18, baseSize * 0.45));
    ctx.fill();

    // avatar: press (1.0s) → elastic release (1.15s)
    let as2 = 1;
    if (t >= 1.15) as2 = 1 + 0.07 * easeOutElastic(clamp01((t - 1.15) / 0.4));
    else if (t >= 1.0) as2 = 0.9 + 0.1 * easeOutCubic(clamp01((t - 1.0) / 0.12));
    const ar = baseSize * 0.85 * as2;
    const ax = cx + baseSize * 1.1;
    const ay = cyy + baseSize * 1.15;
    const av = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
    av.addColorStop(0, spec.accentA ?? "#00e5ff");
    av.addColorStop(1, spec.accentB ?? "#ff2ea6");
    ctx.fillStyle = av;
    ctx.beginPath();
    ctx.arc(ax, ay, ar, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.round(ar)}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.fillText((spec.headline.trim()[0] ?? "G").toUpperCase(), ax, ay + ar * 0.05);

    // nome + selo verificado (círculo azul + check de 2 traços) + @handle
    const np = easeOutCubic(clamp01((t - 0.12) / 0.4));
    ctx.textAlign = "left";
    ctx.globalAlpha = alpha * np;
    ctx.font = `800 ${Math.round(baseSize * 0.6)}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = "#0f1419";
    const name = (spec.subline ?? "galaxy cut").replace(/^@/, "").slice(0, 24);
    ctx.fillText(name.toUpperCase(), ax + ar + baseSize * 0.5, ay - baseSize * 0.12);
    const vr = baseSize * 0.28;
    const vx = ax + ar + baseSize * 0.55 + ctx.measureText(name.toUpperCase()).width + vr * 1.6;
    const vy = ay - baseSize * 0.12;
    ctx.fillStyle = "#1d9bf0";
    ctx.beginPath();
    ctx.arc(vx, vy, vr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(1.5, vr * 0.22);
    ctx.beginPath();
    ctx.moveTo(vx - vr * 0.42, vy);
    ctx.lineTo(vx - vr * 0.1, vy + vr * 0.32);
    ctx.lineTo(vx + vr * 0.46, vy - vr * 0.34);
    ctx.stroke();
    ctx.font = `600 ${Math.round(baseSize * 0.48)}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = "#536471";
    ctx.fillText(("@" + name.toLowerCase().replace(/\s+/g, "")).slice(0, 26), ax + ar + baseSize * 0.5, ay + baseSize * 0.5);
    ctx.globalAlpha = alpha;

    // texto do post: headline, até 3 linhas, reveal por linha com stagger
    ctx.font = `600 ${Math.round(baseSize * 0.58)}px Inter, "Segoe UI", system-ui, sans-serif`;
    const body = wrapHeadline(ctx, spec.headline.trim() || "GALAXY CUT", cw - baseSize * 2.2).slice(0, 3);
    body.forEach((ln, i) => {
      const lp2 = easeOutCubic(clamp01((t - 0.3 - i * 0.12) / 0.4));
      if (lp2 <= 0) return;
      ctx.globalAlpha = alpha * lp2;
      ctx.fillStyle = "#0f1419";
      ctx.fillText(ln, cx + baseSize * 1.1, cyy + baseSize * 2.35 + i * baseSize * 0.82);
    });
    ctx.globalAlpha = alpha;

    // linha de ações: responder · repost · curtir (countTo = likes)
    const likes = Math.round((spec.countTo ?? 1847) * easeOutExpo(clamp01(t / 1.2)));
    const rt = Math.max(1, Math.round(likes * 0.18));
    const rp = Math.max(1, Math.round(likes * 0.07));
    const ap2 = easeOutCubic(clamp01((t - 0.45) / 0.35));
    if (ap2 > 0) {
      ctx.globalAlpha = alpha * ap2;
      ctx.font = `700 ${Math.round(baseSize * 0.46)}px Inter, "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = "#536471";
      const acts: Array<[string, number]> = [["responder", rp], ["repost", rt], ["curtir", likes]];
      let axx = cx + baseSize * 1.1;
      acts.forEach(([lbl, n2]) => {
        const txt = `${lbl} ${n2}`;
        ctx.fillText(txt, axx, cyy + ch - baseSize * 0.55);
        axx += ctx.measureText(txt).width + baseSize * 1.8;
      });
      ctx.globalAlpha = alpha;
    }
    ctx.textAlign = "center";
  } else if (spec.template === "anamorphic_flare") {
    /* ---- [r16] PACOTE CINEMA · anamorphic_flare (HyperFrames
     * vfx-anamorphic-flare, 372l) — o bloco JÁ é Canvas 2D de forma fechada
     * em t: port direto da FÍSICA. Elementos em Lissajous (x0+ax·sin(2π(fx·τ+px))),
     * brilho oscilando (0.62+0.38·sin), high-pass (abaixo do limiar não há
     * streak — o campo não borra), streaks horizontais com gradiente 0→α→0 em
     * composição 'lighter', bloom radial por elemento e swell de ganho
     * 0.75+0.35·sin(π·u) — o campo lê como um TAKE, não como loop.
     * intensity estica o streak e acende mais elementos. ---- */
    const inten = Math.min(2, Math.max(0.25, spec.intensity ?? 1));
    const tau = t * 0.35;
    const gain = 0.75 + 0.35 * Math.sin(Math.PI * clamp01(t / dur));
    const halfLen = W * 0.16 * inten;
    const tintA = spec.accentA ?? "#00e5ff";
    ctx.globalAlpha = alpha;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let k2 = 0; k2 < 7; k2++) {
      const seed = k2 * 17.31;
      const x0 = W * (0.22 + 0.09 * k2 + (hash01(seed) - 0.5) * 0.08);
      const y0 = cy + (hash01(seed + 1.7) - 0.5) * H * 0.42;
      const ax = W * (0.05 + 0.06 * hash01(seed + 3.3));
      const ay = H * (0.02 + 0.05 * hash01(seed + 5.9));
      const fx = 0.06 + 0.12 * hash01(seed + 7.1);
      const fy = 0.05 + 0.1 * hash01(seed + 9.7);
      const px = hash01(seed + 11.3) * 6.28;
      const py = hash01(seed + 13.9) * 6.28;
      const v = 0.45 + 0.5 * hash01(seed + 15.1);
      const fb = 0.4 + 0.5 * hash01(seed + 17.7);
      const pb = hash01(seed + 19.3) * 6.28;
      const x = x0 + ax * Math.sin(Math.PI * 2 * (fx * tau + px));
      const y = y0 + ay * Math.sin(Math.PI * 2 * (fy * tau + py));
      const bright = v * (0.62 + 0.38 * Math.sin(Math.PI * 2 * (fb * tau + pb)));
      if (bright < 0.18) continue; // high-pass do HF
      const sa = Math.min(0.9, bright * 0.55 * gain * inten);
      // streak horizontal: gradiente 0→α→0 centrado no elemento
      const st = ctx.createLinearGradient(x - halfLen, 0, x + halfLen, 0);
      st.addColorStop(0, hexToRgba(tintA, 0));
      st.addColorStop(0.5, hexToRgba(tintA, sa));
      st.addColorStop(1, hexToRgba(tintA, 0));
      ctx.fillStyle = st;
      const sh = Math.max(2, H * 0.006 * (0.7 + hash01(seed + 23.1)));
      ctx.fillRect(x - halfLen, y - sh / 2, halfLen * 2, sh);
      // bloom radial
      const br = Math.min(W, H) * (0.05 + 0.04 * hash01(seed + 29.7));
      const bl = ctx.createRadialGradient(x, y, 0, x, y, br);
      bl.addColorStop(0, hexToRgba(tintA, 0.38 * gain * inten * bright));
      bl.addColorStop(0.4, hexToRgba(tintA, 0.12 * gain * inten * bright));
      bl.addColorStop(1, hexToRgba(tintA, 0));
      ctx.fillStyle = bl;
      ctx.beginPath();
      ctx.arc(x, y, br, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // título por cima do campo (source-over), glow no accent
    ctx.globalAlpha = alpha;
    ctx.save();
    ctx.shadowColor = hexToRgba(tintA, 0.55);
    ctx.shadowBlur = baseSize * 0.5 * inten;
    ctx.fillStyle = "#ffffff";
    lines.forEach((ln, i) => ctx.fillText(ln, W / 2, startY + i * lineH));
    ctx.restore();
  } else if (spec.template === "liquid_glass") {
    /* ---- [r16] PACOTE CINEMA · liquid_glass (HyperFrames vfx-liquid-glass,
     * WebGL) — aproximação Canvas2D HONESTA (d2 da spec): cápsula frost (a
     * aproximação do backdrop-filter = camadas translúcidas empilhadas),
     * specular que VAGUEIA (ponteiro sine.inOut por trechos no HF → caminho
     * Lissajous fechado aqui), edges cromáticos ciano/rosa (a aberração do
     * HF vira 3 strokes deslocados), respiração lenta. Paridade WebGL: v2
     * (§2.4 da spec, declarado sem data). ---- */
    const inten = Math.min(2, Math.max(0.25, spec.intensity ?? 1));
    const breathe = 1 + 0.008 * Math.sin(Math.PI * clamp01(t / dur));
    const ep = easeOutCubic(clamp01(t / 0.55));
    ctx.globalAlpha = alpha * (0.35 + 0.65 * ep);
    ctx.translate(W / 2, H * 0.52);
    ctx.scale(breathe * (0.96 + 0.04 * ep), breathe * (0.96 + 0.04 * ep));
    ctx.translate(-W / 2, -H * 0.52);

    const cw = Math.min(W * 0.66, baseSize * 15);
    const ch = baseSize * 3.2;
    const cx = W / 2 - cw / 2;
    const cyy = H * 0.52 - ch / 2;
    const rad = ch / 2;
    // frost: 3 camadas translúcidas
    ctx.fillStyle = "rgba(16,18,26,0.42)";
    ctx.beginPath();
    ctx.roundRect(cx, cyy, cw, ch, rad);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.beginPath();
    ctx.roundRect(cx + cw * 0.02, cyy + ch * 0.08, cw * 0.96, ch * 0.84, rad * 0.9);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.035)";
    ctx.beginPath();
    ctx.roundRect(cx + cw * 0.05, cyy + ch * 0.16, cw * 0.9, ch * 0.68, rad * 0.8);
    ctx.fill();

    // specular vagueando: caminho fechado (ponteiro do HF → Lissajous)
    const px = W / 2 + cw * 0.34 * Math.sin(Math.PI * 2 * 0.23 * t);
    const py = H * 0.52 + ch * 0.3 * Math.sin(Math.PI * 2 * 0.31 * t + 1.3);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx, cyy, cw, ch, rad);
    ctx.clip();
    const sp = ctx.createRadialGradient(px, py, 0, px, py, Math.max(cw, ch) * 0.42);
    sp.addColorStop(0, `rgba(255,255,255,${0.3 * inten})`);
    sp.addColorStop(0.5, `rgba(255,255,255,${0.1 * inten})`);
    sp.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sp;
    ctx.fillRect(cx, cyy, cw, ch);
    ctx.restore();

    // edges cromáticos: ciano à esquerda, rosa à direita, branco no centro
    ctx.lineWidth = Math.max(1.5, baseSize * 0.045);
    ctx.strokeStyle = hexToRgba(spec.accentA ?? "#00e5ff", 0.5 * inten);
    ctx.beginPath();
    ctx.roundRect(cx - 1.4, cyy, cw, ch, rad);
    ctx.stroke();
    ctx.strokeStyle = hexToRgba(spec.accentB ?? "#ff2ea6", 0.5 * inten);
    ctx.beginPath();
    ctx.roundRect(cx + 1.4, cyy, cw, ch, rad);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.beginPath();
    ctx.roundRect(cx, cyy, cw, ch, rad);
    ctx.stroke();

    // texto dentro: headline (glow suave) + subline
    ctx.font = `800 ${Math.round(baseSize * 0.85)}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.save();
    ctx.shadowColor = "rgba(255,255,255,0.35)";
    ctx.shadowBlur = baseSize * 0.35;
    ctx.fillStyle = "#ffffff";
    const inLines = wrapHeadline(ctx, spec.headline.toUpperCase(), cw * 0.74).slice(0, 2);
    const textY = H * 0.52 - (spec.subline ? baseSize * 0.3 : 0);
    inLines.forEach((ln, i) => ctx.fillText(ln, W / 2, textY - ((inLines.length - 1) / 2 - i) * baseSize * 1.05));
    ctx.restore();
    if (spec.subline) {
      ctx.font = `600 ${Math.round(baseSize * 0.48)}px Inter, "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = "rgba(255,255,255,0.72)";
      ctx.fillText(spec.subline.toUpperCase().slice(0, 40), W / 2, H * 0.52 + baseSize * 1.05);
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
