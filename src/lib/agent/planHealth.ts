/**
 * [t88] PLAN HEALTH — o plano que NÃO envenena a sessão seguinte.
 *
 * O campo (feedback v1.7.11 §3) mediu o veneno:
 *   "ponte_status → planPhase: executing — o plano da rodada anterior ficou
 *    PRESO em execução (o render foi entregue, mas o passo 3 nunca foi
 *    marcado). Resultado: TODA mutação passou a ser recusada com 'Desvio do
 *    plano: não é a ferramenta do passo corrente (passo 3)' — inclusive
 *    coisas que nada têm a ver com o passo 3."
 *
 * Três correções, todas AQUI (lib pura — o motor é testável sem browser):
 *
 *  1. EXPIRAÇÃO — um plano em execução sem comando por N minutos (ou após o
 *     render) morre sozinho: `abandoned`. O gate some, o trabalho feito
 *     PERMANECE. Não éPunho de ferro: é fim de venom.
 *  2. CRITÉRIO VERIFICÁVEL — `done_criterion` vira algo que o APP mede
 *     ("timeline = 5,00 s" → a duração total da timeline), não algo que só
 *     a IA pode julgar. Um passo cujo critério já está satisfeito NÃO
 *     trava o resto: fecha sozinho.
 *  3. DESVIO COMO CAMINHO NORMAL — `deviation_reason` deixa de ser a
 *     exceção ("ferramenta fora do passo corrente = bloqueio") e vira o
 *     registro de uma decisão legitimate: executa, anota, segue.
 *
 * A lib é PURA (sem DOM, sem localStorage): o planMode.ts (o motor) chama,
 * o executor (os fatos da timeline) fornece.
 */

/* ------------------------------------------------------------------ */
/* 1. Ociosidade e expiração                                            */
/* ------------------------------------------------------------------ */

/** [t88] Janela padrão de ócio: 30 min sem comando = plano órfão. */
export const PLAN_IDLE_TTL_MS = 30 * 60 * 1000;

/** O que o motor precisa saber para decidir se o plano ainda respira. */
export interface PlanHeartbeat {
  /** status do plano (o status real, não a fase derivada). */
  status: string;
  /** último instante com COMANDO do dono/IA (ms epoch). */
  lastActivityMs: number;
  /** o render foi entregue neste turno? (fecha o plano na fronteira). */
  renderedThisTurn?: boolean;
}

/**
 * [t88] O plano está ÓRFÃO? Três condições, todas verificáveis:
 *  - `renderedThisTurn`: o render entregou o trabalho — o planowhosepurpose
 *    era produzir o render cumpriu seu papel; nada a continuar.
 *  - ócio acima do TTL: ninguém comanda há N minutos.
 *  - (o resto — plano em `proposed` — NÃO expira: esperar o dono aprovar é
 *    espera legítima, não veneno.)
 */
export function isPlanOrphaned(hb: PlanHeartbeat, nowMs: number, ttlMs: number = PLAN_IDLE_TTL_MS): boolean {
  if (hb.status !== 'approved' && hb.status !== 'executing') return false;
  if (hb.renderedThisTurn === true) return true;
  if (!Number.isFinite(hb.lastActivityMs) || hb.lastActivityMs <= 0) return false;
  const idle = nowMs - hb.lastActivityMs;
  return idle >= ttlMs;
}

/**
 * [t88] O que o app CONTA com o órfão: a nota honesta que entra no
 * worklog e no card. "abandonado" ≠ "rejeitado" pelo dono — o dono NÃO
 * reprovou nada; o turno acabou e o gate ficou no caminho.
 */
export function orphanNote(
  hb: PlanHeartbeat,
  nowMs: number,
  ttlMs: number = PLAN_IDLE_TTL_MS,
): string {
  if (hb.renderedThisTurn === true) {
    return 'ABANDONADO (render entregue): o plano cumpriu seu papel no turno do render — o gate foi liberado e o trabalho feito permanece na timeline.';
  }
  const idleMin = Number.isFinite(hb.lastActivityMs) ? Math.max(0, Math.round((nowMs - hb.lastActivityMs) / 60000)) : 0;
  return `ABANDONADO (ocioso há ${idleMin} min, sem comando): o plano ficou parado em execução e envenenava a sessão seguinte — o gate foi liberado e o trabalho feito permanece na timeline.`;
}

/* ------------------------------------------------------------------ */
/* 2. Critério de pronto VERIFICÁVEL                                    */
/* ------------------------------------------------------------------ */

/** Os fatos medidos da timeline que um critério pode comparar. */
export interface TimelineFacts {
  /** duração total da timeline (s) — o maior fim de clip. */
  totalDurationSec: number;
  /** número de clipes na timeline. */
  clipCount: number;
  /** quantos clipes têm legenda com texto. */
  captionCount: number;
  /** quantos clipes de vídeo estão mudados (volume ≈ 0). */
  mutedVideoCount: number;
  /** quantos clipes têm animação de entrada. */
  animatedClipCount: number;
  /** quantos clipes estão fora da faixa visível? (placeholder vivo) */
  offscreenClipCount: number;
}

/** Um critério VERIFICÁVEL: o app mede e fecha o passo sozinho. */
export type CriterionKind =
  | 'total_duration'
  | 'clip_count'
  | 'caption_count'
  | 'muted_video_count'
  | 'animated_clip_count'
  | 'offscreen_clip_count';

/** O que a lib entende de um `done_criterion` em texto livre. */
export interface ParsedCriterion {
  kind: CriterionKind;
  op: 'eq' | 'gte' | 'lte';
  value: number;
  /** o texto original (para a nota honesta). */
  raw: string;
}

/**
 * [t88] Extrai um critério VERIFICÁVEL do texto do `done_criterion`.
 *
 * O texto é do dono/IA — o app NÃO pode exigir sintaxe nova (quebraria
 * todo plano já escrito). A gramática aceita é a NATURAL:
 *   "timeline = 5,00 s"        → total_duration eq 5
 *   "timeline >= 10s"          → total_duration gte 10
 *   "5 clipes" / "5 clips"     → clip_count eq 5
 *   "3 legendas" / "3 captions"→ caption_count eq 3
 *   "2 animações"              → animated_clip_count eq 2
 *   "nenhum vídeo mudado"      → muted_video_count eq 0
 *   "mais de 8 clipes"         → clip_count gte 8 (o "mais de" = gte)
 *   "no máximo 2 clipes"       → clip_count lte 2
 *
 * Devolve `null` quando o texto NÃO é verificável — aí o app NÃO inventa
 * veredito: o passo continua fechado pela tool (comportamento de hoje).
 */
export function parseDoneCriterion(raw: string): ParsedCriterion | null {
  const text = String(raw || '').trim().toLowerCase();
  if (!text) return null;

  // operador + número (aceita "5,00" e "5.00")
  const numRe = /(\d+(?:[.,]\d+)?)/;

  const kinds: Array<{ kind: CriterionKind; re: RegExp }> = [
    { kind: 'total_duration', re: /timeline|dura[çc][ãa]o|duration/ },
    { kind: 'caption_count', re: /legenda|caption/ },
    { kind: 'muted_video_count', re: /mut| mud|mud[ao]|sem [aá]udio/ },
    // [t88] "animações"/"animaçao" (o plural e o acento): a forma real que
    // o dono escreve — sem ela o critério não casava e o passo travava.
    { kind: 'animated_clip_count', re: /anima[çc][õo]?[ãa]?o?s?\b|animation/ },
    { kind: 'offscreen_clip_count', re: /fora (da tela|do canvas|do quadro)|offscreen/ },
    { kind: 'clip_count', re: /clip|clipe/ },
  ];

  // a.kind é o PRIMEIRO que casa (a ordem importa: "clipes de legenda"
  // deve ser legenda, não clipe — por isso caption_count vem antes).
  let kind: CriterionKind | null = null;
  for (const k of kinds) {
    if (k.re.test(text)) {
      kind = k.kind;
      break;
    }
  }
  if (kind === null) return null;

  const m = numRe.exec(text);
  if (!m) {
    // sem número: só "nenhum vídeo mudado" (0 implícito) faz sentido.
    if (kind === 'muted_video_count' && /nenhum|zero|sem /.test(text)) {
      return { kind, op: 'eq', value: 0, raw: String(raw) };
    }
    return null;
  }
  const value = Number(m[1].replace(',', '.'));
  if (!Number.isFinite(value)) return null;

  let op: ParsedCriterion['op'] = 'eq';
  if (/>=\s*\d|ao menos|m[íi]nimo|mínimo de|pelo menos|mais de|mais que/.test(text)) op = 'gte';
  else if (/<=\s*\d|no m[áa]ximo|m[áa]ximo de|pelo menos|menos de/.test(text)) op = 'lte';
  else if (/=\s*\d|igual a|exatamente|total de/.test(text)) op = 'eq';

  return { kind, op, value, raw: String(raw) };
}

/** Compara o critério com o fato medido. */
export function criterionSatisfied(c: ParsedCriterion, facts: TimelineFacts): boolean {
  const actual = criterionActual(c, facts);
  const EPS = 0.05; // 50 ms / 0.05 clip — folga de arredondamento honesta
  switch (c.op) {
    case 'eq':
      return Math.abs(actual - c.value) <= EPS;
    case 'gte':
      return actual >= c.value - EPS;
    case 'lte':
      return actual <= c.value + EPS;
  }
}

/** O fato medido que o critério observa (para a nota honesta). */
export function criterionActual(c: ParsedCriterion, facts: TimelineFacts): number {
  // [t88] O NOME do critério é snake_case (o texto do dono é lido assim);
  // o NOME do fato é camelCase (o TypeScript é). A ponte é o mapa — sem ele,
  // `facts[c.kind]` daria undefined e TODO critério nasceria insatisfeito
  // (o app nunca fecharia o passo — o bug que a prova pegou).
  const chave: Record<CriterionKind, keyof TimelineFacts> = {
    total_duration: 'totalDurationSec',
    clip_count: 'clipCount',
    caption_count: 'captionCount',
    muted_video_count: 'mutedVideoCount',
    animated_clip_count: 'animatedClipCount',
    offscreen_clip_count: 'offscreenClipCount',
  };
  return facts[chave[c.kind]];
}

/** Rótulo humano do critério (a nota no worklog fala a língua do dono). */
export function criterionLabel(c: ParsedCriterion): string {
  const nome: Record<CriterionKind, string> = {
    total_duration: 'duração total da timeline',
    clip_count: 'clipes na timeline',
    caption_count: 'legendas com texto',
    muted_video_count: 'vídeos mudados',
    animated_clip_count: 'clipes com animação de entrada',
    offscreen_clip_count: 'clipes fora do quadro',
  };
  const opTxt = c.op === 'eq' ? '=' : c.op === 'gte' ? '≥' : '≤';
  return `${nome[c.kind]} ${opTxt} ${c.value}`;
}

/**
 * [t88] O passo cujo critério JÁ ESTÁ SATISFEITO não trava o resto.
 * O app mede, fecha o passo e segue — o dono não precisa reordenar nada.
 */
export function stepAlreadySatisfied(
  doneCriterion: string,
  facts: TimelineFacts,
): { satisfied: boolean; label?: string; actual?: number; required?: number } {
  const parsed = parseDoneCriterion(doneCriterion);
  if (!parsed) return { satisfied: false };
  const actual = criterionActual(parsed, facts);
  const satisfied = criterionSatisfied(parsed, facts);
  if (!satisfied) {
    return { satisfied: false, label: criterionLabel(parsed), actual, required: parsed.value };
  }
  return { satisfied: true, label: criterionLabel(parsed), actual, required: parsed.value };
}

/* ------------------------------------------------------------------ */
/* 3. Desvio: caminho NORMAL, não exceção                               */
/* ------------------------------------------------------------------ */

/**
 * [t88] O desvio deixou de ser a exceção ("ferramenta fora do passo = BLOQUEIO")
 * e virou o CAMINHO NORMAL: "se o plano é uma lista de intenções, o desvio
 * deveria ser o caminho normal para 'ferramenta vizinha que faz a mesma
 * coisa', com registro — só isso, sem bloquear" (feedback §3, item 4).
 *
 * O que muda na prática:
 *  - a recusa some; a tool EXECUTA;
 *  - o desvio fica REGISTRADO no worklog e no passo (auditoria intacta);
 *  - o passo corrente NÃO é quebrado: ele continua pendente e o plano
 *    avança quando o desvio fecha o passo que ele de fato executou.
 */
export interface DeviationDecision {
  /** a mutação pode executar? (sempre true no caminho normal — o registro
   *  é obrigatório, o bloqueio NÃO). */
  allowed: boolean;
  /** a justificativa existe? (sem motivo = registro "(sem justificativa)"). */
  justified: boolean;
  /** motivo limpo. */
  reason: string;
  /** texto da nota que entra no worklog. */
  note: string;
}

/**
 * [t88] Decide o que fazer com uma tool fora do passo corrente.
 * `stepForTool` = o passo do plano que usa ESSA tool (pode ser adiante —
 * o caso "adiantar o passo 3 é o atalho real").
 */
export function decideDeviation(input: {
  tool: string;
  currentStepN: number | null;
  currentAction?: string;
  currentTool?: string;
  stepForToolN?: number | null;
  deviationReason?: string;
}): DeviationDecision {
  const reason = String(input.deviationReason || '').trim();
  const justified = reason.length > 0;
  const stepForTool = input.stepForToolN !== undefined && input.stepForToolN !== null;
  const origem = stepForTool
    ? `passo ${input.stepForToolN} adiantado (o passo ${input.currentStepN} segue pendente)`
    : input.currentStepN !== null
      ? `fora do plano (o passo ${input.currentStepN} segue pendente)`
      : 'fora do plano';
  return {
    allowed: true,
    justified,
    reason,
    note:
      `DESVIO (caminho normal): ${input.tool} ${origem}` +
      (input.currentStepN !== null && input.currentTool ? ` — o passo corrente (${input.currentStepN}: ${input.currentTool}) segue pendente` : '') +
      `: ${reason || '(sem justificativa — registrado assim mesmo)'}`,
  };
}
