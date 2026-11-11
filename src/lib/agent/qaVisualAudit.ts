/**
 * GalaxyCut AI — [t56] QA VISUAL PRÉ-EXPORT (lib pura, molde t48/t53).
 *
 * RECEBE o estado real da timeline (clipes + textos + specs de motion) e
 * devolve um RELATÓRIO TIPADO de achados pré-export com severidade
 * (erro/aviso/info), ENDEREÇO (clipe, segundo) e correção sugerida em texto
 * legível — nunca mutação. Os 8 checks são os da spec (docs/spec-t56-qa-visual.md
 * §3): a1 texto_cortado · a2 fora_do_canvas · a3 sobreposicao_de_legendas ·
 * a4 contraste_baixo · a5 cena_vazia · a6 video_sem_audio_com_narracao ·
 * a7 dessincronia_de_legenda · a8 audio_com_clipping. Achados de nível da
 * RODADA (modo estático do áudio, truncagem, canvas ausente) moram no check
 * 'meta' — honestidade endereçada, sem clipId.
 *
 * CONFISSÕES (fronteiras honestas, spec §2/§7):
 * - Largura de texto depende da FONTE INSTALADA — o measureText é INJETADO
 *   (o wiring usa o canvas do preview com a fonte real; a prova injeta uma
 *   régua monoespaçada). A lib NUNCA toca canvas/DOM.
 * - bbox de clipe de código é HEURÍSTICO por família de template (a tabela
 *   medida dos 16); tsxCode cru sem spec = indeterminável (info).
 * - Contraste só contra fundo DETERMINÁVEL (text.bg / code.background
 *   cheio-canvas); texto nu sobre vídeo = info, não palpite. bg translúcido
 *   é medido contra a COR declarada (heurística documentada).
 * - A6-ii e A8 só ouvem o PCM que o wiring INJETAR (deps.pcmOf); sem PCM,
 *   o estático roda e a rodada ganha a nota honesta — a lib não inventa.
 * - Animação/rotação/shake são estado de reprodução: o QA estático mede a
 *   GEOMETRIA DE NASCIMENTO do clipe (x/y, texto, spec), não o frame.
 * - NÃO corrige, NÃO bloqueia export, NÃO renderiza pixel.
 *
 * PUREZA (régua da casa): Node-safe, determinística (zero Math.random /
 * Date.now — o relógio vem INJETADO p/ generatedAtMs), ordem estável
 * (por check → clipId → atSec), teto de trabalho 500 clipes / 2000 achados
 * com truncagem ROTULADA (molde t53). Única dependência: audioTools
 * (UMA fonte de rmsOf/peakOf — QA IMPORTA, não copia). A tabela de aspectos
 * NÃO vive aqui (agulha §8: tabela única no harnessExportBridge — o wiring
 * consome e injeta canvas {w,h}).
 *
 * IDIOMA (régua t58): zero texto hard-coded — tudo é CHAVE no catálogo
 * PT/EN/ES no nascedouro; a tool recebe lang (default 'pt', molde da casa
 * p/ language em tool: params.language da subtitle).
 */

import { rmsOf, peakOf } from './audioTools';
import { getRegisteredFile, kindOfMedia } from './mediaFile';

/* ------------------------------------------------------------------ */
/* Tipos estruturais (duck-typed — aceita TimelineClipLite e irmãs;    */
/* nunca importa o dono do tipo de volta, molde voiceCarrier)          */
/* ------------------------------------------------------------------ */

export type QaSeverity = 'erro' | 'aviso' | 'info';
export type QaCheckId = 'a1' | 'a2' | 'a3' | 'a4' | 'a5' | 'a6' | 'a7' | 'a8' | 'meta';
export type QaLang = 'pt' | 'en' | 'es';

export const QA_CHECK_IDS: readonly QaCheckId[] = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'];
export const QA_ALL_CHECKS: readonly QaCheckId[] = [...QA_CHECK_IDS, 'meta'];

/** Mínimo que o QA lê de um clipe (TimelineClipLite é estruturalmente maior). */
export interface QaClip {
  id?: string;
  name?: string | null;
  trackIndex?: number;
  startSec?: number;
  durationSec?: number;
  mediaUrl?: string | null;
  mediaKind?: string | null;
  /** [t32/t34] posição de nascimento em fração do frame (-1..1 → centro..borda) */
  x?: number | null;
  y?: number | null;
  volume?: number | null;
  muted?: boolean | null;
  isCaption?: boolean;
  text?: QaTextLike | null;
  code?: QaCodeLike | null;
  tsxCode?: string | null;
  /** [t88/P2] A FONTE NÃO TEM FAIXA DE ÁUDIO (medido no decode — o PCM
   *  do clipe inteiro é digital-silent, não só o trecho sob a legenda).
   *  O campo reclamou: "a6 acusa 'gameplay mudo' toda vez, mesmo quando a
   *  fonte não tem faixa de áudio" (P2 #11). Sem esta marca, o a6 acusa
   *  um ERRO que é FATO DA FONTE, não erro de montagem. */
  audioTrackMissing?: boolean;
  [k: string]: any;
}

/** Mínimo do TextProps que os checks de texto lêem (espelho de editor/types.ts). */
export interface QaTextLike {
  content?: string;
  font?: string;
  size?: number;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  strokeColor?: string;
  strokeW?: number;
  bg?: string;
  bgPad?: number;
  uppercase?: boolean;
  words?: { w: string; s: number; e: number }[] | null;
  [k: string]: any;
}

/** Mínimo do CodeLayerSpec que os checks de motion lêem (codeLayer.ts). */
export interface QaCodeLike {
  template?: string;
  headline?: string;
  subline?: string;
  background?: string;
  [k: string]: any;
}

export interface QaPcm {
  pcm: Float32Array | number[];
  sampleRate: number;
}

export interface AuditInput {
  clips: QaClip[];
  /** rótulo do formato (o canvas injetado é a verdade geométrica) */
  aspect?: string;
  /** dimensões do projeto — o WIRING resolve via aspectToProjectSize (tabela única). */
  canvas?: { w: number; h: number };
  lang?: QaLang;
  /** margem de segurança das bordas, % (default 5, spec d6) */
  safeZonePct?: number;
  /** [r16/C5 d11] zona de segurança EM PIXELS (preset de plataforma ativo):
   *  quando presente, o a2.safe calibra pela régua DA PLATAFORMA (o rodapé
   *  morto escalado pro canvas do projeto) EM VEZ DO % genérico — o genérico
   *  segue para projetos sem preset (spec r16 §5). */
  safeZonePx?: { top?: number; bottom?: number; left?: number; right?: number };
  /** gap mínimo pra acusar cena vazia, s (default 1.0, spec §3 A5) */
  minGapSec?: number;
  /** subconjunto de checks (default: as 8) */
  checks?: QaCheckId[];
}

export interface AuditDeps {
  /** INJETADO, nunca canvas direto na lib: largura em px do texto naquela
   * altura de fonte. O wiring usa o canvas do preview (mesma fonte real). */
  measureText: (text: string, fontPx: number, font: string) => number;
  /** relógio injetado p/ generatedAtMs (molde t53) — ausente = 0 (determinismo de prova). */
  nowMs?: () => number;
  /** PCM-tier opcional (spec d4): o wiring decodifica com teto e INJETA;
   * null por clipe = não ouvido (a rodada ganha nota honesta). */
  pcmOf?: (clip: QaClip) => QaPcm | null;
}

export interface QaFinding {
  check: QaCheckId;
  severity: QaSeverity;
  clipId?: string;
  clipName?: string;
  atSec?: number;
  evidence: string;
  fix: string;
  /** [t64] Endereço CAPTURÁVEL — derivado dos campos que JÁ existem
   * (clipId@atSec): a IA copia e cola em timeline_capture_frame e recebe o
   * frame do momento sinalizado (finding de legenda resolve pro vídeo ATIVO
   * sob ele). Presente só quando o finding tem clipId+atSec (spec §7/d8). */
  capture_address?: string;
}

export interface QaReport {
  findings: QaFinding[];
  totals: { erros: number; avisos: number; infos: number; por_check: Record<QaCheckId, number> };
  /** nº de clipes efetivamente auditados (≤ teto 500) — o summary e a UI contam com isso */
  clipsAudited: number;
  generatedAtMs: number;
}

/** Tetos da spec §7 (truncagem rotulada, molde t53). */
export const QA_CLIP_CEILING = 500;
export const QA_FINDING_CEILING = 2000;

/* ------------------------------------------------------------------ */
/* Catálogo de textos — CHAVES nos 3 idiomas (régua t58: zero PT novo  */
/* hard-coded; params {x} resolvidos por fmt).                          */
/* ------------------------------------------------------------------ */

type QaKey =
  | 'meta.clip_ceiling' | 'meta.finding_ceiling' | 'meta.audio_static_a6' | 'meta.audio_static_a8'
  | 'meta.no_pcm_clips' | 'meta.no_canvas'
  | 'a1.unruly' | 'a1.too_tall' | 'a1.lonely_last'
  | 'a2.out' | 'a2.edge' | 'a2.safe' | 'a2.safe_px' | 'a2.code_indet'
  | 'a3.overlap'
  | 'a4.fail' | 'a4.indet' | 'a4.indet_group'
  | 'a5.no_video' | 'a5.gap' | 'a5.gap_huge'
  | 'a6.muted_main' | 'a6.muted_overlay' | 'a6.silent_pcm' | 'a6.source_no_audio'
  | 'a7.overflow' | 'a7.dead_tail' | 'a7.structural' | 'a7.no_words'
  | 'a8.clipping' | 'a8.clamp'
  | 'note.stroke_mitig' | 'note.small_text'
  | 'note.gap_start' | 'note.gap_mid' | 'note.gap_end'
  | 'summary.header' | 'summary.clean' | 'summary.more';

const PT: Record<QaKey, string> = {
  'meta.clip_ceiling': 'Truncagem: {n} clipe(s) acima do teto de {max} não auditado(s) — rode o audit em trechos menores.',
  'meta.finding_ceiling': 'Relatório truncado em {max} achados ({extra} suprimidos) — refine a timeline e rode de novo.',
  'meta.audio_static_a6': 'A6 rodou no modo ESTÁTICO (sem PCM injetado): só a regra de volume/mute foi medida nos vídeos sob legendas — o trecho não foi ouvido.',
  'meta.audio_static_a8': 'A8 sem PCM injetado: clipping de áudio não medido nesta passada.',
  'meta.no_pcm_clips': '{n} clipe(s) de áudio sem PCM nesta passada (teto de decode atingido ou mídia indecodificável) — clipping não medido neles: {clips}.',
  'meta.no_canvas': 'Canvas indisponível nesta chamada — checks de geometria (a1 altura/a2) não mediram nada; os temporais e de cor rodaram.',
  'a1.unruly': 'Token "{tok}" mede ~{w}px contra largura útil de {maxw}px — palavra indomável que a quebra de linha não resolve.',
  'a1.too_tall': 'Texto em {lines} linha(s) soma ~{h}px de altura contra {zone}px de canvas — a legenda vira um parágrafo.',
  'a1.lonely_last': 'Última linha com um único token ("{tok}") — sinal de quase-corte na quebra.',
  'a2.out': 'A caixa do texto está {pct}% fora do canvas [{x0},{y0} → {x1},{y1}] — o pedaço de fora o render não mostra.',
  'a2.edge': 'A caixa do texto toca a borda do canvas — render cortado na régua.',
  'a2.safe': 'A caixa do texto invade a safe-zone de {pct}% (margem de plataformas) — legendas comidas pela UI do player.',
  'a2.safe_px': 'A caixa do texto invade a zona morta de {px}px do rodapé (régua da plataforma ativa) — legenda comida pela UI do player.',
  'a2.code_indet': 'Clipe de código sem spec parseada (tsxCode cru) — geometria indeterminável no pré-export.',
  'a3.overlap': 'Legendas "{a}" e "{b}" na MESMA faixa se cruzam de {from}s a {to}s — duas falas brigando na tela.',
  'a4.fail': 'Contraste {ratio}:1 de {fg} sobre {bg} (texto de ~{size}px{note}).',
  'a4.indet': 'Texto nu sobre vídeo (sem caixa/fundo determinável) — contraste indeterminável sem amostra de frame.',
  'a4.indet_group': '{n} legenda(s) com texto nu sobre vídeo (sem caixa/fundo determinável), de {from}s a {to}s — contraste indeterminável nelas sem amostra de frame (captura o frame e mede o contraste real).',
  'a5.no_video': 'Faixa 0 (vídeo principal) sem NENHUM clipe — o export sai preto/sem base.',
  'a5.gap': 'Gap de {gap}s {where} ({x0}s→{x1}s) na faixa 0 — tela parada.',
  'a5.gap_huge': 'Gap de {gap}s = {pct}% da duração total ({x0}s→{x1}s) — um terço do short em vazio.',
  'a6.muted_main': 'Vídeo principal "{clip}" está mudado (volume ≤ {vol}) sob a legenda "{cap}" — narração sobre vídeo mudado, o short sai mudo.',
  'a6.muted_overlay': 'Clipe de vídeo "{clip}" (faixa {track}) mudado sob legenda(s) — b-roll silencioso é design comum; confere se é intencional.',
  'a6.silent_pcm': 'O trecho do vídeo "{clip}" sob a legenda "{cap}" é silêncio (< −60 dBFS em {pct}% do overlap) — mídia sem faixa de áudio ou áudio removido.',
  'a6.source_no_audio': 'O vídeo "{clip}" está mudado — a FONTE não tem faixa de áudio (silêncio digital medido no clipe inteiro): não é falha de montagem, é o material. Se a narração é separada, este clip é o fundo certo.',
  'a7.overflow': 'A última palavra termina em {end}s num clipe de {dur}s — texto não cabe no clipe.',
  'a7.dead_tail': 'A fala termina {tail}s antes do fim do clipe — sobra morta de legenda na tela.',
  'a7.structural': 'words[{i}] ("{w}") fora de contrato: {s}s→{e}s (precisa de s < e e em ordem).',
  'a7.no_words': 'Legenda sem word-sync — dessincronia não mensurável nesta passada (a casa não estima).',
  'a8.clipping': 'Clipping sustentado em {from}s–{to}s (janelas de 50ms com >1% das amostras ≥ 0.995).',
  'a8.clamp': 'Pico ≥ 0.999 em {pct}% do clipe — provável square/clamp (master no teto).',
  'note.stroke_mitig': ' · stroke forte mitiga',
  'note.small_text': ' · texto pequeno pede mais contraste que o texto grande',
  'note.gap_start': 'no comecinho',
  'note.gap_mid': 'entre clipes',
  'note.gap_end': 'na ponta final',
  'summary.header': 'QA visual ({n} clipe(s), {checks} checks): {e} erro(s) · {a} aviso(s) · {i} info(s)',
  'summary.clean': 'Nenhum erro e nenhum aviso nos {checks} checks — timeline limpa.',
  'summary.more': '(+{n} achado(s) suprimido(s) no summary — o relatório completo vai em data)',
};

const EN: Record<QaKey, string> = {
  'meta.clip_ceiling': 'Truncation: {n} clip(s) beyond the {max}-clip ceiling not audited — run the audit on smaller chunks.',
  'meta.finding_ceiling': 'Report truncated at {max} findings ({extra} suppressed) — refine the timeline and rerun.',
  'meta.audio_static_a6': 'A6 ran in STATIC mode (no PCM injected): only the volume/mute rule was measured on videos under captions — the segment was not listened to.',
  'meta.audio_static_a8': 'A8 without injected PCM: audio clipping not measured in this pass.',
  'meta.no_pcm_clips': '{n} audio clip(s) without PCM in this pass (decode ceiling hit or undecodable media) — clipping not measured on them: {clips}.',
  'meta.no_canvas': 'Canvas unavailable in this call — geometry checks (a1 height/a2) measured nothing; temporal and color checks did run.',
  'a1.unruly': 'Token "{tok}" measures ~{w}px against a usable width of {maxw}px — an unruly word the line wrap cannot fix.',
  'a1.too_tall': 'Text across {lines} line(s) stacks ~{h}px against a {zone}px canvas — the caption becomes a paragraph.',
  'a1.lonely_last': 'Last line holds a single token ("{tok}") — a near-crop wrap.',
  'a2.out': 'The text box is {pct}% outside the canvas [{x0},{y0} → {x1},{y1}] — the renderer never shows the outside part.',
  'a2.edge': 'The text box touches the canvas edge — cropped render.',
  'a2.safe': 'The text box invades the {pct}% safe zone (platform margin) — captions eaten by the player UI.',
  'a2.safe_px': 'The text box invades the {px}px footer dead zone (active platform rule) — caption eaten by the player UI.',
  'a2.code_indet': 'Code clip without parsed spec (raw tsxCode) — geometry indeterminable pre-export.',
  'a3.overlap': 'Captions "{a}" and "{b}" on the SAME track cross from {from}s to {to}s — two lines fighting for the screen.',
  'a4.fail': 'Contrast {ratio}:1 of {fg} on {bg} (~{size}px text{note}).',
  'a4.indet': 'Naked text over video (no determinable box/background) — contrast indeterminable without a frame sample.',
  'a4.indet_group': '{n} caption(s) with naked text over video (no determinable box/background), from {from}s to {to}s — contrast indeterminable on them without a frame sample (capture the frame and measure the real contrast).',
  'a5.no_video': 'Track 0 (main video) has NO clip at all — the export renders black/baseless.',
  'a5.gap': 'Gap of {gap}s {where} ({x0}s→{x1}s) on track 0 — a frozen screen.',
  'a5.gap_huge': 'Gap of {gap}s = {pct}% of total duration ({x0}s→{x1}s) — a third of the short left empty.',
  'a6.muted_main': 'Main video "{clip}" is muted (volume ≤ {vol}) under caption "{cap}" — narration over muted video, the short ships silent.',
  'a6.muted_overlay': 'Video clip "{clip}" (track {track}) muted under caption(s) — silent b-roll is common design; check whether it is intentional.',
  'a6.silent_pcm': 'The video segment of "{clip}" under caption "{cap}" is silence (< −60 dBFS across {pct}% of the overlap) — media without an audio track or stripped audio.',
  'a6.source_no_audio': 'Video "{clip}" is muted — the SOURCE has no audio track (digital silence measured across the whole clip): not a build mistake, that is the material. If the narration is separate, this clip is the right backdrop.',
  'a7.overflow': 'The last word ends at {end}s inside a {dur}s clip — the text does not fit the clip.',
  'a7.dead_tail': 'Speech ends {tail}s before the clip ends — dead caption tail on screen.',
  'a7.structural': 'words[{i}] ("{w}") out of contract: {s}s→{e}s (needs s < e and in order).',
  'a7.no_words': 'Caption without word-sync — desync not measurable in this pass (the house does not estimate).',
  'a8.clipping': 'Sustained clipping at {from}s–{to}s (50ms windows with >1% of samples ≥ 0.995).',
  'a8.clamp': 'Peak ≥ 0.999 on {pct}% of the clip — likely square/clamp (master at the ceiling).',
  'note.stroke_mitig': ' · strong stroke mitigates',
  'note.small_text': ' · small text needs more contrast than large',
  'note.gap_start': 'at the start',
  'note.gap_mid': 'between clips',
  'note.gap_end': 'at the tail',
  'summary.header': 'Visual QA ({n} clip(s), {checks} checks): {e} error(s) · {a} warning(s) · {i} info(s)',
  'summary.clean': 'No errors and no warnings across {checks} checks — timeline is clean.',
  'summary.more': '(+{n} finding(s) suppressed in the summary — the full report ships in data)',
};

const ES: Record<QaKey, string> = {
  'meta.clip_ceiling': 'Truncado: {n} clip(s) por encima del techo de {max} no auditado(s) — corre el audit en trozos más pequeños.',
  'meta.finding_ceiling': 'Informe truncado en {max} hallazgos ({extra} suprimidos) — refina la línea de tiempo y repite.',
  'meta.audio_static_a6': 'A6 corrió en modo ESTÁTICO (sin PCM inyectado): solo la regla de volumen/mute se midió en los vídeos bajo subtítulos — el tramo no fue escuchado.',
  'meta.audio_static_a8': 'A8 sin PCM inyectado: clipping de audio no medido en esta pasada.',
  'meta.no_pcm_clips': '{n} clip(s) de audio sin PCM en esta pasada (techo de decode alcanzado o medio indecodificable) — clipping no medido en ellos: {clips}.',
  'meta.no_canvas': 'Canvas no disponible en esta llamada — los checks de geometría (a1 altura/a2) no midieron nada; los temporales y de color sí corrieron.',
  'a1.unruly': 'El token "{tok}" mide ~{w}px contra un ancho útil de {maxw}px — una palabra indomable que el salto de línea no resuelve.',
  'a1.too_tall': 'Texto en {lines} línea(s) apila ~{h}px contra un canvas de {zone}px — el subtítulo se vuelve un párrafo.',
  'a1.lonely_last': 'La última línea lleva un único token ("{tok}") — señal de casi-corte en el salto.',
  'a2.out': 'La caja del texto está {pct}% fuera del canvas [{x0},{y0} → {x1},{y1}] — el tramo de fuera el render nunca lo muestra.',
  'a2.edge': 'La caja del texto toca el borde del canvas — render cortado en la regla.',
  'a2.safe': 'La caja del texto invade la zona segura del {pct}% (margen de plataformas) — subtítulos comidos por la UI del player.',
  'a2.safe_px': 'La caja del texto invade la zona muerta de {px}px del pie (regla de la plataforma activa) — subtítulo comido por la UI del player.',
  'a2.code_indet': 'Clip de código sin spec parseada (tsxCode crudo) — geometría indeterminable antes del export.',
  'a3.overlap': 'Subtítulos "{a}" y "{b}" en la MISMA pista se cruzan de {from}s a {to}s — dos líneas peleándose la pantalla.',
  'a4.fail': 'Contraste {ratio}:1 de {fg} sobre {bg} (texto de ~{size}px{note}).',
  'a4.indet': 'Texto desnudo sobre vídeo (sin caja/fondo determinable) — contraste indeterminable sin muestra de frame.',
  'a4.indet_group': '{n} subtítulo(s) con texto desnudo sobre vídeo (sin caja/fondo determinable), de {from}s a {to}s — contraste indeterminable en ellos sin muestra de frame (captura el frame y mide el contraste real).',
  'a5.no_video': 'Pista 0 (vídeo principal) sin NINGÚN clip — el export sale negro/sin base.',
  'a5.gap': 'Hueco de {gap}s {where} ({x0}s→{x1}s) en la pista 0 — pantalla parada.',
  'a5.gap_huge': 'Hueco de {gap}s = {pct}% de la duración total ({x0}s→{x1}s) — un tercio del short en vacío.',
  'a6.muted_main': 'El vídeo principal "{clip}" está muteado (volumen ≤ {vol}) bajo el subtítulo "{cap}" — narración sobre vídeo mudo, el short sale silencioso.',
  'a6.muted_overlay': 'Clip de vídeo "{clip}" (pista {track}) muteado bajo subtítulo(s) — b-roll silencioso es diseño común; confirma si es intencional.',
  'a6.silent_pcm': 'El tramo del vídeo "{clip}" bajo el subtítulo "{cap}" es silencio (< −60 dBFS en el {pct}% del solape) — medio sin pista de audio o audio removido.',
  'a6.source_no_audio': 'El vídeo "{clip}" está muteado — la FUENTE no tiene pista de audio (silencio digital medido en el clip entero): no es un fallo de montaje, es el material. Si la narración va aparte, este clip es el fondo correcto.',
  'a7.overflow': 'La última palabra termina en {end}s dentro de un clip de {dur}s — el texto no cabe en el clip.',
  'a7.dead_tail': 'La fala termina {tail}s antes del fin del clip — cola muerta de subtítulo en pantalla.',
  'a7.structural': 'words[{i}] ("{w}") fuera de contrato: {s}s→{e}s (necesita s < e y en orden).',
  'a7.no_words': 'Subtítulo sin word-sync — desincronización no medible en esta pasada (la casa no estima).',
  'a8.clipping': 'Clipping sostenido en {from}s–{to}s (ventanas de 50ms con >1% de muestras ≥ 0.995).',
  'a8.clamp': 'Pico ≥ 0.999 en el {pct}% del clip — probable square/clamp (master en el techo).',
  'note.stroke_mitig': ' · stroke fuerte mitiga',
  'note.small_text': ' · el texto pequeño exige más contraste que el grande',
  'note.gap_start': 'al principio',
  'note.gap_mid': 'entre clips',
  'note.gap_end': 'en la cola final',
  'summary.header': 'QA visual ({n} clip(s), {checks} checks): {e} error(es) · {a} aviso(s) · {i} info(s)',
  'summary.clean': 'Ningún error y ningún aviso en los {checks} checks — línea de tiempo limpia.',
  'summary.more': '(+{n} hallazgo(s) suprimido(s) en el resumen — el informe completo va en data)',
};

/** Catálogos AUDITÁVEIS (exportados p/ a prova viva C3 e futura UI):
 * a régua t58 exige as 3 línguas COMPLETAS — o verify confere chave a chave. */
export const QA_TEXT: Record<QaLang, Record<QaKey, string>> = { pt: PT, en: EN, es: ES };

/** resolve {param} — chaves controladas pela própria lib (zero injeção de fora). */
function fmt(lang: QaLang, key: QaKey, params?: Record<string, string | number>): string {
  let s: string = QA_TEXT[lang][key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      s = s.split(`{${k}}`).join(String(v));
    }
  }
  return s;
}

/* ------------------------------------------------------------------ */
/* Geometria — ESPELHO da aritmética REAL do render (agulha §8: a lib  */
/* prova a equivalência; render.ts é o dono da verdade)               */
/* ------------------------------------------------------------------ */

/** Greedy IDÊNTICA ao wrapWords do render.ts:910 (medida @c399bea):
 * quebra quando lineW + espaço + token > maxW; acumula (espaço só entre). */
function wrapMirror(
  measure: (text: string, fontPx: number, font: string) => number,
  tokens: string[],
  maxW: number,
  fontPx: number,
  font: string,
): { lines: string[][]; spaceW: number; maxLineW: number } {
  const spaceW = measure(' ', fontPx, font);
  const lines: string[][] = [];
  let line: string[] = [];
  let lineW = 0;
  let maxLineW = 0;
  for (const tok of tokens) {
    const w = measure(tok, fontPx, font);
    if (line.length && lineW + spaceW + w > maxW) {
      maxLineW = Math.max(maxLineW, lineW);
      lines.push(line);
      line = [tok];
      lineW = w;
    } else {
      lineW += (line.length ? spaceW : 0) + w;
      line.push(tok);
    }
  }
  if (line.length) {
    maxLineW = Math.max(maxLineW, lineW);
    lines.push(line);
  }
  return { lines: lines.length ? lines : [['']], spaceW, maxLineW: maxLineW || spaceW };
}

/** Família geométrica dos 16 templates do codeLayer (tabela medida @c399bea):
 * center → headline centralizado (wrapHeadline W*0.82, máx 3 linhas, lineH
 * = baseSize*1.18) · lower_third → barra [W*0.06, H*0.72, W*0.62] ·
 * badge/counter → caixa/anel central (badgeH=baseSize*2.4, R=min(W,H)*0.16).
 * HEURÍSTICA documentada (spec §3 A2) — não é medição de pixel. */
type CodeFamily = 'center' | 'lower_third' | 'badge' | 'counter';
const CODE_FAMILY: Record<string, CodeFamily> = {
  glitch_pop: 'center', spring_scale: 'center', neon_pulse: 'center', cinematic_title: 'center',
  word_pop: 'center', zoom_punch: 'center', particle_burst: 'center', impact_frame: 'center',
  chromatic_glitch: 'center', comic_wipe: 'center', kinetic_mask: 'center', logo_stinger: 'center',
  fallback: 'center',
  badge_stamp: 'badge',
  lower_third: 'lower_third',
  counter_badge: 'counter', counter_rich: 'counter',
};

/** bbox ESTIMADO {x0,y0,x1,y1} de um clipe de texto/código, ou null quando
 * indeterminável. Espelha drawTextLayer (render.ts:982): size = tp.size*H/1080,
 * maxW = W*0.88, lineH = size*1.24, caixa bgPad*H/1080 (w +2pad, h +1.6pad),
 * cx = W/2 + x*W/2, cy = H/2 + y*H/2, align left/right ancoram na zona 88%. */
function textBBox(
  c: QaClip,
  canvas: { w: number; h: number },
  measure: (text: string, fontPx: number, font: string) => number,
): { x0: number; y0: number; x1: number; y1: number } | null {
  const tp = c.text;
  if (!tp || !String(tp.content ?? '').trim()) return null;
  const W = canvas.w;
  const H = canvas.h;
  const size = ((tp.size ?? 48) * H) / 1080;
  const font = `${tp.bold ? '700 ' : tp.italic ? 'italic ' : ''}${tp.font ?? 'Inter, sans-serif'}`;
  const tokens = String(tp.content).split(/\s+/).filter(Boolean);
  const maxW = W * 0.88; // render.ts:1013
  const { lines, maxLineW } = wrapMirror(measure, tokens, maxW, size, font);
  const lineH = size * 1.24; // render.ts:1051
  let totalH = lines.length * lineH;
  let boxW = maxLineW;
  const pad = ((tp.bgPad ?? 0) * H) / 1080;
  if (tp.bg) {
    boxW += pad * 2;
    totalH += pad * 1.6;
  }
  const cx = W / 2 + ((c.x ?? 0) * W) / 2;
  const cy = H / 2 + ((c.y ?? 0) * H) / 2;
  let x0: number;
  if (tp.align === 'left') x0 = cx - maxW / 2; // render.ts:1059 — ancora na zona 88%
  else if (tp.align === 'right') x0 = cx + maxW / 2 - maxLineW;
  else x0 = cx - maxLineW / 2;
  if (tp.bg) x0 -= pad;
  const y0 = cy - totalH / 2;
  return { x0, y0, x1: x0 + boxW, y1: y0 + totalH };
}

/** bbox ESTIMADO de um clipe de código pela família do template (heurística
 * da tabela medida; codeLayer ignora x/y do clipe — cy = H/2 fixo). */
function codeBBox(
  c: QaClip,
  canvas: { w: number; h: number },
  measure: (text: string, fontPx: number, font: string) => number,
): { x0: number; y0: number; x1: number; y1: number } | null {
  const spec = c.code;
  if (!spec || !spec.template) return null;
  const W = canvas.w;
  const H = canvas.h;
  const fam = CODE_FAMILY[spec.template] ?? 'center';
  const baseSize = Math.min(W, H) * (spec.template === 'fallback' ? 0.065 : 0.075); // codeLayer:549
  if (fam === 'lower_third') {
    const barH = baseSize * 2.3;
    return { x0: W * 0.06, y0: H * 0.72, x1: W * 0.06 + W * 0.62, y1: H * 0.72 + barH };
  }
  if (fam === 'badge') {
    const badgeW = Math.min(W * 0.78, baseSize * 12);
    const badgeH = baseSize * 2.4;
    return { x0: W / 2 - badgeW / 2, y0: H / 2 - badgeH / 2, x1: W / 2 + badgeW / 2, y1: H / 2 + badgeH / 2 };
  }
  if (fam === 'counter') {
    const R = Math.min(W, H) * 0.16;
    return { x0: W / 2 - R, y0: H / 2 - R, x1: W / 2 + R, y1: H / 2 + R };
  }
  // center: headline wrapHeadline(W*0.82) máx 3 linhas, lineH = baseSize*1.18
  const head = String(spec.headline ?? '').toUpperCase();
  const font = `900 Inter, "Segoe UI", system-ui, sans-serif`;
  const { lines, maxLineW } = wrapMirror(measure, head.split(/\s+/).filter(Boolean), W * 0.82, baseSize, font);
  const shown = lines.slice(0, 3); // wrapHeadline codeLayer: +16 — máx 3
  const h = Math.max(1, shown.length) * baseSize * 1.18;
  return { x0: W / 2 - maxLineW / 2, y0: H / 2 - h / 2, x1: W / 2 + maxLineW / 2, y1: H / 2 + h / 2 };
}

/* ------------------------------------------------------------------ */
/* Cor — WCAG relativa (linearização sRGB, spec §3 A4)                  */
/* ------------------------------------------------------------------ */

/** #rgb | #rrggbb | #rrggbbaa → [r,g,b] 0..255; null = não parseável. */
function hexToRgb(hex: string): [number, number, number] | null {
  let h = String(hex ?? '').trim();
  if (!h.startsWith('#')) return null;
  h = h.slice(1);
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (h.length !== 6 && h.length !== 8) return null;
  const n = parseInt(h.slice(0, 6), 16);
  if (!Number.isFinite(n)) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Luminância relativa WCAG (0..1). */
function relLuminance(rgb: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

/** Razão de contraste WCAG (1..21); null quando alguma cor é não-hex. */
function contrastRatio(fgHex: string, bgHex: string): number | null {
  const fg = hexToRgb(fgHex);
  const bg = hexToRgb(bgHex);
  if (!fg || !bg) return null;
  const l1 = relLuminance(fg);
  const l2 = relLuminance(bg);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/* ------------------------------------------------------------------ */
/* Classificação de fonte de vídeo — a MESMA escada da voiceCarrier t61  */
/* (mediaKind explícito ganha; sem kind, o ARQUIVO registrado decide;   */
/* trilha/SFX pelo nome segue na regra de voz, aqui só vídeo importa)  */
/* ------------------------------------------------------------------ */

export function isVideoSourceClip(c: QaClip): boolean {
  if (!c.mediaUrl) return false;
  if (c.mediaKind === 'video') return true; // b-roll t39 explícito
  if (c.mediaKind === 'image' || c.mediaKind === 'audio') return false;
  // sem mediaKind (clipe da biblioteca do harness — o caso do bug 4/t61):
  const f = getRegisteredFile(c.mediaUrl);
  if (!f) return false;
  return kindOfMedia(f.type, f.name) === 'video';
}

const r2 = (x: number): number => Math.round(x * 100) / 100;

/* ------------------------------------------------------------------ */
/* Os 8 checks (spec §3) — cada um confessa o que não mede             */
/* ------------------------------------------------------------------ */

interface Ctx {
  clips: QaClip[];
  canvas: { w: number; h: number } | null;
  lang: QaLang;
  safeZonePct: number;
  /** [r16/C5] null = régua % genérica; presente = px da plataforma (d11). */
  safeZonePx: { top: number; bottom: number; left: number; right: number } | null;
  minGapSec: number;
  measure: (text: string, fontPx: number, font: string) => number;
  pcmOf: ((clip: QaClip) => QaPcm | null) | undefined;
  out: (f: QaFinding) => void;
}

const clipLabel = (c: QaClip): string => String(c.name ?? c.id ?? 'clip');

/** A1 texto_cortado — re-wrap com a MESMA greedy do wrapWords (measureText
 * injetado, size = tp.size*H/1080, maxW = W*0.88). Confissão: largura
 * depende da fonte instalada — o wiring injeta o canvas real da preview. */
function checkA1(x: Ctx): void {
  if (!x.canvas) return;
  const H = x.canvas.h;
  for (const c of x.clips) {
    const tp = c.text;
    if (!tp || !String(tp.content ?? '').trim()) continue;
    const size = ((tp.size ?? 48) * H) / 1080;
    const font = `${tp.bold ? '700 ' : tp.italic ? 'italic ' : ''}${tp.font ?? 'Inter, sans-serif'}`;
    const tokens = String(tp.content).split(/\s+/).filter(Boolean);
    const maxW = x.canvas.w * 0.88;
    let unruly: string | null = null;
    for (const tok of tokens) {
      if (x.measure(tok, size, font) > maxW) {
        unruly = tok;
        break;
      }
    }
    if (unruly) {
      x.out({
        check: 'a1', severity: 'erro', clipId: c.id, clipName: clipLabel(c), atSec: r2(c.startSec ?? 0),
        evidence: fmt(x.lang, 'a1.unruly', { tok: unruly.slice(0, 40), w: Math.round(x.measure(unruly, size, font)), maxw: Math.round(maxW) }),
        fix: fixOf(x.lang, 'a1.unruly'),
      });
      continue; // o indomável domina a caixa — a altura nesse caso é ruído
    }
    const { lines } = wrapMirror(x.measure, tokens, maxW, size, font);
    const lineH = size * 1.24;
    const totalH = lines.length * lineH;
    if (totalH > H) {
      x.out({
        check: 'a1', severity: 'erro', clipId: c.id, clipName: clipLabel(c), atSec: r2(c.startSec ?? 0),
        evidence: fmt(x.lang, 'a1.too_tall', { lines: lines.length, h: Math.round(totalH), zone: Math.round(H) }),
        fix: fixOf(x.lang, 'a1.too_tall'),
      });
      continue;
    }
    if (lines.length > 1 && lines[lines.length - 1].length === 1) {
      x.out({
        check: 'a1', severity: 'aviso', clipId: c.id, clipName: clipLabel(c), atSec: r2(c.startSec ?? 0),
        evidence: fmt(x.lang, 'a1.lonely_last', { tok: lines[lines.length - 1][0].slice(0, 40) }),
        fix: fixOf(x.lang, 'a1.lonely_last'),
      });
    }
  }
}

/** A2 fora_do_canvas — bbox computável (texto: espelho do drawTextLayer;
 * código: heurística por família dos 16). >25% fora = erro; toca borda =
 * aviso; invade a safe-zone = aviso extra. Confissão: tsxCode cru é
 * indeterminável (info); pixel de frame não é medido no pré-export. */
function checkA2(x: Ctx): void {
  if (!x.canvas) return;
  const W = x.canvas.w;
  const H = x.canvas.h;
  // [r16/C5 d11] preset de plataforma ATIVO: a zona em PX da plataforma no
  // lugar do % genérico (o rodapé morto escalado pro canvas do projeto; o
  // a2.edge segue guardando as bordas). Sem preset: a régua % de sempre.
  const px = x.safeZonePx;
  const m = x.safeZonePct / 100;
  const sx0 = px ? px.left : W * m;
  const sy0 = px ? px.top : H * m;
  const sx1 = px ? W - px.right : W * (1 - m);
  const sy1 = px ? H - px.bottom : H * (1 - m);
  const safeEvidence = px
    ? fmt(x.lang, 'a2.safe_px', { px: px.bottom })
    : fmt(x.lang, 'a2.safe', { pct: x.safeZonePct });
  for (const c of x.clips) {
    let bbox: { x0: number; y0: number; x1: number; y1: number } | null = null;
    if (c.text && String(c.text.content ?? '').trim()) {
      bbox = textBBox(c, x.canvas, x.measure);
    } else if (c.code?.template) {
      // fundo cheio-canvas do codeLayer desenha [0,0,W,H] — nunca sai; a
      // família central envolve por construção (wrapHeadline W*0.82) e o
      // bbox estimado segue nos limites — o check segue pro texto.
      if (c.code.background) continue;
      bbox = codeBBox(c, x.canvas, x.measure);
    } else if (c.tsxCode && !c.code) {
      x.out({
        check: 'a2', severity: 'info', clipId: c.id, clipName: clipLabel(c),
        evidence: fmt(x.lang, 'a2.code_indet'), fix: fixOf(x.lang, 'a2.code_indet'),
      });
      continue;
    } else {
      continue; // clipe de mídia puro — pixel do frame não é medido (§2)
    }
    if (!bbox) continue;
    const outX = Math.max(0, bbox.x0 < 0 ? -bbox.x0 : 0) + Math.max(0, bbox.x1 > W ? bbox.x1 - W : 0);
    const outY = Math.max(0, bbox.y0 < 0 ? -bbox.y0 : 0) + Math.max(0, bbox.y1 > H ? bbox.y1 - H : 0);
    const area = Math.max(1, (bbox.x1 - bbox.x0) * (bbox.y1 - bbox.y0));
    const outFrac = (outX * (bbox.y1 - bbox.y0) + outY * (bbox.x1 - bbox.x0)) / area;
    const base = { clipId: c.id, clipName: clipLabel(c), atSec: r2(c.startSec ?? 0) };
    if (outFrac > 0.25) {
      x.out({
        check: 'a2', severity: 'erro', ...base,
        evidence: fmt(x.lang, 'a2.out', { pct: Math.round(outFrac * 100), x0: Math.round(bbox.x0), y0: Math.round(bbox.y0), x1: Math.round(bbox.x1), y1: Math.round(bbox.y1) }),
        fix: fixOf(x.lang, 'a2.out'),
      });
    } else if (outX > 0 || outY > 0) {
      x.out({ check: 'a2', severity: 'aviso', ...base, evidence: fmt(x.lang, 'a2.edge'), fix: fixOf(x.lang, 'a2.edge') });
    } else if (bbox.x0 < sx0 || bbox.y0 < sy0 || bbox.x1 > sx1 || bbox.y1 > sy1) {
      x.out({ check: 'a2', severity: 'aviso', ...base, evidence: safeEvidence, fix: fixOf(x.lang, 'a2.safe') });
    }
  }
}

/** A3 sobreposicao_de_legendas — TEMPORAL por track (confissão: legendas
 * em tempos distintos na mesma posição são design legítimo). */
function checkA3(x: Ctx): void {
  const byTrack = new Map<number, QaClip[]>();
  for (const c of x.clips) {
    const isCap = c.isCaption === true || (!!c.text && !c.mediaUrl && !c.tsxCode && !c.code);
    if (!isCap) continue;
    const t = c.trackIndex ?? 0;
    if (!byTrack.has(t)) byTrack.set(t, []);
    byTrack.get(t)!.push(c);
  }
  for (const [, caps] of byTrack) {
    const sorted = [...caps].sort((a, b) => (a.startSec ?? 0) - (b.startSec ?? 0));
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      const ae = (a.startSec ?? 0) + (a.durationSec ?? 0);
      for (let j = i + 1; j < sorted.length; j++) {
        const b = sorted[j];
        if ((b.startSec ?? 0) >= ae) break;
        x.out({
          check: 'a3', severity: 'erro', clipId: a.id, clipName: clipLabel(a),
          atSec: r2(Math.max(a.startSec ?? 0, b.startSec ?? 0)),
          evidence: fmt(x.lang, 'a3.overlap', { a: clipLabel(a), b: clipLabel(b), from: r2(Math.max(a.startSec ?? 0, b.startSec ?? 0)), to: r2(Math.min(ae, (b.startSec ?? 0) + (b.durationSec ?? 0))) }),
          fix: fixOf(x.lang, 'a3.overlap'),
        });
      }
    }
  }
}

/** A4 contraste_baixo — WCAG contra o fundo DETERMINÁVEL apenas:
 * (i) text.bg da caixa, (ii) code.background cheio-canvas (headline branco
 * do codeLayer — heurística documentada). Stroke forte (≥4) MITIGA um
 * degrau com nota (spec §3). Sem fundo determinável = info, NÃO palpite.
 *
 * [t88/P2] O RUÍDO DO A4 MORRE: o campo mediu "35 infos por render" — um
 * info POR CARD de legenda (texto nu sobre vídeo) afogava o achado real
 * (erro de contraste, texto cortado, overlap) no mesmo relatório. Agora os
 * casos INDETERMINÁVEIS são AGREGADOS em UM finding (com a contagem e a
 * faixa de tempos), e o contraste medido (erro/aviso) continua um por
 * clipe — é o que o dono precisa ver. */
function checkA4(x: Ctx): void {
  // [t88/P2] aggregating bucket dos "indetermináveis" (1 no lugar de N).
  const indet: { clipId: string | undefined; clipName: string; atSec: number }[] = [];
  for (const c of x.clips) {
    const base = { clipId: c.id, clipName: clipLabel(c), atSec: r2(c.startSec ?? 0) };
    if (c.text && String(c.text.content ?? '').trim()) {
      const tp = c.text;
      if (!tp.bg) {
        indet.push(base);
        continue;
      }
      const ratio = contrastRatio(String(tp.color ?? '#ffffff'), String(tp.bg));
      if (ratio == null) {
        indet.push(base);
        continue;
      }
      const size = x.canvas ? ((tp.size ?? 48) * x.canvas.h) / 1080 : (tp.size ?? 48);
      emitContrast(x, base, ratio, String(tp.color ?? '#ffffff'), String(tp.bg), Math.round(size), tp.strokeW ?? 0);
    } else if (c.code?.template && String(c.code.headline ?? '').trim() && c.code.background) {
      // codeLayer desenha o headline em BRANCO (fillStyle '#ffffff' nos
      // 16) sobre o background cheio-canvas — heurística documentada.
      const ratio = contrastRatio('#ffffff', String(c.code.background));
      if (ratio != null) {
        const baseSize = x.canvas ? Math.min(x.canvas.w, x.canvas.h) * 0.075 : 81;
        emitContrast(x, base, ratio, '#ffffff', String(c.code.background), Math.round(baseSize), 0);
      }
    }
  }
  // [t88/P2] UM finding honesto para o grupo todo — a contagem e a janela
  // de tempos dizem o que aconteceu sem despejar 35 linhas no relatório.
  if (indet.length > 0) {
    const from = Math.min(...indet.map((i) => i.atSec));
    const to = Math.max(...indet.map((i) => i.atSec));
    x.out({
      check: 'a4', severity: 'info',
      clipId: indet[0].clipId, clipName: indet[0].clipName, atSec: r2(from),
      evidence: fmt(x.lang, 'a4.indet_group', { n: indet.length, from: r2(from), to: r2(to) }),
      fix: fixOf(x.lang, 'a4.indet_group'),
    });
  }
}

function emitContrast(
  x: Ctx,
  base: { clipId?: string; clipName?: string; atSec?: number },
  ratio: number,
  fg: string,
  bg: string,
  sizePx: number,
  strokeW: number,
): void {
  const big = sizePx >= 24;
  let sev: QaSeverity | null = null;
  if (ratio < 2) sev = 'erro';
  else if (ratio < 3) sev = 'aviso';
  if (!sev) return;
  let note = '';
  if (strokeW >= 4) {
    // MITIGA: sobe um degrau com nota (spec §3 A4)
    sev = sev === 'erro' ? 'aviso' : 'info';
    note += fmt(x.lang, 'note.stroke_mitig');
  }
  if (!big) {
    note += fmt(x.lang, 'note.small_text');
  }
  x.out({
    check: 'a4', severity: sev, ...base,
    evidence: fmt(x.lang, 'a4.fail', { ratio: Math.round(ratio * 100) / 100, fg, bg, size: sizePx, note }),
    fix: fixOf(x.lang, 'a4.fail'),
  });
}

/* ------------------------------------------------------------------ */
/* Catálogo de CORREÇÕES — o "fix" de cada achado, nos 3 idiomas        */
/* (mesma régua t58: zero PT novo hard-coded; '' = sem correção        */
/* aplicável — notas de rodada).                                        */
/* ------------------------------------------------------------------ */

const PT_FIX: Record<QaKey, string> = {
  'meta.clip_ceiling': '', 'meta.finding_ceiling': '', 'meta.audio_static_a6': '',
  'meta.audio_static_a8': '', 'meta.no_pcm_clips': '', 'meta.no_canvas': '',
  'a1.unruly': 'Quebre a palavra com hífen, reduza font_size ou reescreva — o render não adivinha.',
  'a1.too_tall': 'Reduza font_size, encurte o texto ou divida em duas legendas seguidas.',
  'a1.lonely_last': 'Reescreva pra equilibrar as linhas — ou aceite o quase-corte consciente.',
  'a2.out': 'Traga o clipe pro centro (ponto x/y mais interno) — o pedaço de fora ninguém vê.',
  'a2.edge': 'Afaste da borda — os cantos são território da UI do player.',
  'a2.safe': 'Aproxime do centro: a safe-zone é a margem que as plataformas comem.',
  'a2.safe_px': 'Suba a legenda: o rodapé é a zona morta que a UI da plataforma come (régua do preset ativo).',
  'a2.code_indet': 'Recrie o clipe pelas tools de edição pra ele nascer com spec parseada.',
  'a3.overlap': 'Separe os tempos (start/duração) ou mova uma das legendas de faixa.',
  'a4.fail': 'Troque a cor do texto ou o fundo (background) até passar de 3:1 (ideal 4.5:1).',
  'a4.indet': 'Se a legenda some no vídeo, ponha caixa (background) ou suba o stroke.',
  'a4.indet_group': 'Se a legenda some no vídeo, ponha caixa (background) ou suba o stroke nas legenda(s) deste trecho (capture o frame para conferir o contraste real).',
  'a5.no_video': 'Coloque o vídeo principal na faixa 0 antes de exportar.',
  'a5.gap': 'Encoste os clipes, cubra com b-roll ou corte o vazio no meio.',
  'a5.gap_huge': 'Cubra o gap com b-roll/gameplay — tela parada mata a retenção.',
  'a6.muted_main': 'Religue o áudio do clipe (volume real, sem mute) — a narração é a alma do short.',
  'a6.muted_overlay': 'Se for b-roll proposital, siga em frente; senão, religue o volume.',
  'a6.silent_pcm': 'Confira a fonte: vídeo sem faixa de áudio precisa de narração separada.',
  'a6.source_no_audio': 'A fonte não tem áudio — se a narração é separada, este clip é o fundo certo (não há o que religar).',
  'a7.overflow': 'Aumente a duração do clipe ou divida a fala em dois clipes.',
  'a7.dead_tail': 'Encurte a duração do clipe até o fim da fala.',
  'a7.structural': 'Regenere o word-sync (subtitle_generate_word_sync) — os tempos vieram corrompidos.',
  'a7.no_words': 'Rode subtitle_generate_word_sync na legenda pra ganhar word-sync real.',
  'a8.clipping': 'Reduza o ganho da gravação no teto antes de mixar (o clip não se desfaz no render).',
  'a8.clamp': 'Normalize a mídia (audio_normalize_loudness) antes de subir pro master.',
  'note.stroke_mitig': '', 'note.small_text': '',
  'note.gap_start': '', 'note.gap_mid': '', 'note.gap_end': '',
  'summary.header': '', 'summary.clean': '', 'summary.more': '',
};

const EN_FIX: Record<QaKey, string> = {
  'meta.clip_ceiling': '', 'meta.finding_ceiling': '', 'meta.audio_static_a6': '',
  'meta.audio_static_a8': '', 'meta.no_pcm_clips': '', 'meta.no_canvas': '',
  'a1.unruly': 'Hyphenate the word, lower font_size or rewrite — the renderer will not guess.',
  'a1.too_tall': 'Lower font_size, shorten the text or split into two consecutive captions.',
  'a1.lonely_last': 'Rewrite to balance the lines — or consciously accept the near-crop.',
  'a2.out': 'Pull the clip toward the center (inner x/y point) — nobody sees the outside part.',
  'a2.edge': 'Step away from the edge — corners belong to the player UI.',
  'a2.safe': 'Move closer to the center: the safe zone is the margin platforms eat.',
  'a2.safe_px': 'Raise the caption: the footer is the dead zone the platform UI eats (active preset rule).',
  'a2.code_indet': 'Recreate the clip with the editing tools so it is born with a parsed spec.',
  'a3.overlap': 'Separate the times (start/duration) or move one caption to another track.',
  'a4.fail': 'Swap the text color or the background until it clears 3:1 (ideally 4.5:1).',
  'a4.indet': 'If the caption vanishes over video, add a background box or raise the stroke.',
  'a4.indet_group': 'If the caption vanishes over video, add a background box or raise the stroke on the captions in that range (capture the frame to check the real contrast).',
  'a5.no_video': 'Put the main video on track 0 before exporting.',
  'a5.gap': 'Butt the clips together, cover with b-roll or cut the empty stretch.',
  'a5.gap_huge': 'Cover the gap with b-roll/gameplay — a frozen screen kills retention.',
  'a6.muted_main': 'Unmute the clip (real volume) — the narration is the soul of the short.',
  'a6.muted_overlay': 'If it is intentional b-roll, carry on; otherwise unmute it.',
  'a6.silent_pcm': 'Check the source: video without an audio track needs separate narration.',
  'a6.source_no_audio': 'The source has no audio — if the narration is separate, this clip is the right backdrop (there is nothing to unmute).',
  'a7.overflow': 'Extend the clip duration or split the speech into two clips.',
  'a7.dead_tail': 'Shorten the clip duration down to the end of the speech.',
  'a7.structural': 'Regenerate the word-sync (subtitle_generate_word_sync) — the timings came corrupted.',
  'a7.no_words': 'Run subtitle_generate_word_sync on the caption to get real word-sync.',
  'a8.clipping': 'Lower the ceiling-hot recording gain before mixing (clip does not undo at render).',
  'a8.clamp': 'Normalize the media (audio_normalize_loudness) before pushing to the master.',
  'note.stroke_mitig': '', 'note.small_text': '',
  'note.gap_start': '', 'note.gap_mid': '', 'note.gap_end': '',
  'summary.header': '', 'summary.clean': '', 'summary.more': '',
};

const ES_FIX: Record<QaKey, string> = {
  'meta.clip_ceiling': '', 'meta.finding_ceiling': '', 'meta.audio_static_a6': '',
  'meta.audio_static_a8': '', 'meta.no_pcm_clips': '', 'meta.no_canvas': '',
  'a1.unruly': 'Divide la palabra con guion, baja font_size o reescribe — el render no adivina.',
  'a1.too_tall': 'Baja font_size, acorta el texto o divide en dos subtítulos seguidos.',
  'a1.lonely_last': 'Reescribe para equilibrar las líneas — o acepta el casi-corte a conciencia.',
  'a2.out': 'Trae el clip al centro (punto x/y más interno) — el trozo de fuera nadie lo ve.',
  'a2.edge': 'Aléjate del borde — las esquinas son territorio de la UI del player.',
  'a2.safe': 'Acérquese al centro: la zona segura es el margen que las plataformas comen.',
  'a2.safe_px': 'Suba el subtítulo: el pie es la zona muerta que la UI de la plataforma come (regla del preset activo).',
  'a2.code_indet': 'Recrea el clip con las tools de edición para que nazca con spec parseada.',
  'a3.overlap': 'Separa los tiempos (start/duración) o mueve un subtítulo de pista.',
  'a4.fail': 'Cambia el color del texto o el fondo hasta pasar de 3:1 (ideal 4.5:1).',
  'a4.indet': 'Si el subtítulo se pierde sobre el vídeo, pon caja (background) o sube el stroke.',
  'a4.indet_group': 'Si el subtítulo se pierde sobre el vídeo, pon caja (background) o sube el stroke en los subtítulos de ese tramo (captura el frame para conferir el contraste real).',
  'a5.no_video': 'Pon el vídeo principal en la pista 0 antes de exportar.',
  'a5.gap': 'Pega los clips, cubre con b-roll o corta el vacío del medio.',
  'a5.gap_huge': 'Cubre el hueco con b-roll/gameplay — pantalla parada mata la retención.',
  'a6.muted_main': 'Desmutea el clip (volumen real) — la narración es el alma del short.',
  'a6.muted_overlay': 'Si es b-roll intencional, sigue; si no, desmutea el volumen.',
  'a6.silent_pcm': 'Revisa la fuente: vídeo sin pista de audio necesita narración separada.',
  'a6.source_no_audio': 'La fuente no tiene audio — si la narración va aparte, este clip es el fondo correcto (no hay qué desmutear).',
  'a7.overflow': 'Aumenta la duración del clip o divide la fala en dos clips.',
  'a7.dead_tail': 'Acurta la duración del clip hasta el fin de la fala.',
  'a7.structural': 'Regenera el word-sync (subtitle_generate_word_sync) — los tiempos vinieron corrompidos.',
  'a7.no_words': 'Corre subtitle_generate_word_sync en el subtítulo para lograr word-sync real.',
  'a8.clipping': 'Baja la ganancia de la grabación en el techo antes de mezclar (el clip no se deshace al renderizar).',
  'a8.clamp': 'Normaliza el medio (audio_normalize_loudness) antes de subir al master.',
  'note.stroke_mitig': '', 'note.small_text': '',
  'note.gap_start': '', 'note.gap_mid': '', 'note.gap_end': '',
  'summary.header': '', 'summary.clean': '', 'summary.more': '',
};

export const QA_FIX: Record<QaLang, Record<QaKey, string>> = { pt: PT_FIX, en: EN_FIX, es: ES_FIX };

/** correção sugerida de um achado (chave → texto no idioma da chamada). */
function fixOf(lang: QaLang, key: QaKey): string {
  return QA_FIX[lang][key] ?? '';
}

/* ------------------------------------------------------------------ */
/* A5 cena_vazia — só a faixa 0 conta como "cena" (confissão §3: V2 é  */
/* overlay, não base). Gaps nas pontas e entre clipes.                  */
/* ------------------------------------------------------------------ */

function checkA5(x: Ctx): void {
  const v1 = x.clips.filter((c) => (c.trackIndex ?? 0) === 0).sort((a, b) => (a.startSec ?? 0) - (b.startSec ?? 0));
  if (!x.clips.length) return;
  if (!v1.length) {
    x.out({ check: 'a5', severity: 'erro', evidence: fmt(x.lang, 'a5.no_video'), fix: fixOf(x.lang, 'a5.no_video') });
    return;
  }
  let durTotal = 0;
  for (const c of x.clips) durTotal = Math.max(durTotal, (c.startSec ?? 0) + (c.durationSec ?? 0));
  if (durTotal <= 0) return;
  const gapAt = (x0: number, x1: number, where: string) => {
    const gap = x1 - x0;
    if (gap < x.minGapSec) return;
    const pct = Math.round((gap / durTotal) * 100);
    if (pct >= 30) {
      x.out({
        check: 'a5', severity: 'erro',
        evidence: fmt(x.lang, 'a5.gap_huge', { gap: r2(gap), pct, x0: r2(x0), x1: r2(x1) }),
        fix: fixOf(x.lang, 'a5.gap_huge'),
      });
    } else {
      x.out({
        check: 'a5', severity: 'aviso',
        evidence: fmt(x.lang, 'a5.gap', { gap: r2(gap), where, x0: r2(x0), x1: r2(x1) }),
        fix: fixOf(x.lang, 'a5.gap'),
      });
    }
  };
  // comecinho: [0, primeiro início)
  const first = v1[0];
  if ((first.startSec ?? 0) > 0) gapAt(0, first.startSec ?? 0, fmt(x.lang, 'note.gap_start'));
  // internos: entre clipes consecutivos
  for (let i = 1; i < v1.length; i++) {
    const prevEnd = (v1[i - 1].startSec ?? 0) + (v1[i - 1].durationSec ?? 0);
    const curStart = v1[i].startSec ?? 0;
    if (curStart > prevEnd) gapAt(prevEnd, curStart, fmt(x.lang, 'note.gap_mid'));
  }
  // ponta final: [último fim, durTotal global]
  const lastEnd = (v1[v1.length - 1].startSec ?? 0) + (v1[v1.length - 1].durationSec ?? 0);
  if (durTotal > lastEnd) gapAt(lastEnd, durTotal, fmt(x.lang, 'note.gap_end'));
}

/* ------------------------------------------------------------------ */
/* A6 video_sem_audio_com_narracao — estático sempre (muted/volume);     */
/* PCM-tier quando o wiring INJETA (rmsOf do trecho sob a legenda;      */
/* confissão §3: "sem faixa de áudio" só é provável no PCM-tier).       */
/* Separação de severidade medida: faixa 0 = vídeo principal (erro);    */
/* faixa >0 = b-roll silencioso é design comum da casa (aviso).         */
/* ------------------------------------------------------------------ */

function checkA6(x: Ctx): void {
  const captions = x.clips.filter(
    (c) => (c.isCaption === true || (!!c.text && !c.mediaUrl && !c.tsxCode && !c.code)) && String(c.text?.content ?? '').trim(),
  );
  if (!captions.length) return;
  const videos = x.clips.filter((c) => isVideoSourceClip(c));
  let pcmTried = false;
  let pcmHad = false;
  const pcmMissing: string[] = [];
  for (const v of videos) {
    const vs = v.startSec ?? 0;
    const ve = vs + (v.durationSec ?? 0);
    const over = captions.filter((c) => {
      const cs = c.startSec ?? 0;
      const ce = cs + (c.durationSec ?? 0);
      return ce > vs && cs < ve;
    });
    if (!over.length) continue;
    const muted = v.muted === true || (typeof v.volume === 'number' && v.volume <= 0.02);
    const base = { clipId: v.id, clipName: clipLabel(v), atSec: r2(vs) };
    if (muted) {
      // [t88/P2] A FONTE NÃO TEM FAIXA DE ÁUDIO: acusar "vídeo mudado" como
      // ERRO seria culpar a montagem por um FATO DA FONTE (o campo mediu:
      // gameplay sem áudio → "a6 acusa gameplay mudo toda vez"). Agora é um
      // INFO honesto que DIZ QUE A FONTE NÃO TEM ÁUDIO — e a correção
      // aponta pra narração separada, não pra "desmute" um arquivo mudo.
      if (v.audioTrackMissing === true) {
        x.out({
          check: 'a6', severity: 'info', ...base,
          evidence: fmt(x.lang, 'a6.source_no_audio', { clip: clipLabel(v) }),
          fix: fixOf(x.lang, 'a6.source_no_audio'),
        });
        continue;
      }
      const cap = clipLabel(over[0]);
      if ((v.trackIndex ?? 0) === 0) {
        x.out({
          check: 'a6', severity: 'erro', ...base,
          evidence: fmt(x.lang, 'a6.muted_main', { clip: clipLabel(v), cap, vol: 0.02 }),
          fix: fixOf(x.lang, 'a6.muted_main'),
        });
      } else {
        x.out({
          check: 'a6', severity: 'aviso', ...base,
          evidence: fmt(x.lang, 'a6.muted_overlay', { clip: clipLabel(v), track: v.trackIndex ?? 0 }),
          fix: fixOf(x.lang, 'a6.muted_overlay'),
        });
      }
      continue; // mudado: ouvir o trecho não muda o veredito
    }
    // PCM-tier: ouve o trecho sob a PRIMEIRA legenda sobreposta
    if (!x.pcmOf) continue; // nota de rodada vem no meta
    pcmTried = true;
    const pcm = x.pcmOf(v);
    if (!pcm) {
      pcmMissing.push(clipLabel(v));
      continue;
    }
    pcmHad = true;
    const cap = over[0];
    const cs = cap.startSec ?? 0;
    const ce = Math.min(cs + (cap.durationSec ?? 0), ve);
    // janela do overlap EM AMOSTRAS (relativa ao início do clipe de vídeo):
    // segundos × sampleRate — nunca misturar unidade com índice (bug que o
    // verify-t56 pegou no C3: Math.max(from_amostras, segundos) explodia `to`)
    const ovStartSec = Math.max(0, Math.max(cs, vs) - vs);
    const ovEndSec = Math.max(ovStartSec, ce - vs);
    const from = ovStartSec * pcm.sampleRate;
    const to = ovEndSec * pcm.sampleRate;
    const CHUNKS = 10;
    const step = Math.max(1, Math.floor((to - from) / CHUNKS));
    let silent = 0;
    for (let i = 0; i < CHUNKS; i++) {
      const a = from + i * step;
      const b = Math.min(to, a + step);
      if (b <= a) break;
      if (rmsOf(pcm.pcm, Math.floor(a), Math.floor(b)) < 0.001) silent++;
    }
    if (silent / CHUNKS >= 0.8) {
      x.out({
        check: 'a6', severity: 'erro', ...base,
        evidence: fmt(x.lang, 'a6.silent_pcm', { clip: clipLabel(v), cap: clipLabel(cap), pct: Math.round((silent / CHUNKS) * 100) }),
        fix: fixOf(x.lang, 'a6.silent_pcm'),
      });
    }
  }
  // notas honestas de rodada (uma única, endereçada ao meta)
  if (!x.pcmOf && videos.some((v) => captions.some((c) => (c.startSec ?? 0) + (c.durationSec ?? 0) > (v.startSec ?? 0) && (c.startSec ?? 0) < (v.startSec ?? 0) + (v.durationSec ?? 0)))) {
    x.out({ check: 'meta', severity: 'info', evidence: fmt(x.lang, 'meta.audio_static_a6'), fix: '' });
  } else if (x.pcmOf && pcmTried && !pcmHad) {
    x.out({ check: 'meta', severity: 'info', evidence: fmt(x.lang, 'meta.no_pcm_clips', { n: pcmMissing.length, clips: pcmMissing.slice(0, 5).join(', ') }), fix: '' });
  }
}

/* ------------------------------------------------------------------ */
/* A7 dessincronia_de_legenda — só mede quando words existem (confissão: */
/* a casa não estima; sem word-sync = info).                             */
/* ------------------------------------------------------------------ */

function checkA7(x: Ctx): void {
  for (const c of x.clips) {
    if (!c.text || !String(c.text.content ?? '').trim()) continue;
    const base = { clipId: c.id, clipName: clipLabel(c), atSec: r2(c.startSec ?? 0) };
    const words = c.text.words ?? [];
    if (!words.length) {
      x.out({ check: 'a7', severity: 'info', ...base, evidence: fmt(x.lang, 'a7.no_words'), fix: fixOf(x.lang, 'a7.no_words') });
      continue;
    }
    // (c) contrato estrutural: s < e e em ordem
    let structural: { i: number; w: string; s: number; e: number } | null = null;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (!(typeof w.s === 'number' && typeof w.e === 'number' && w.s < w.e)) {
        structural = { i, w: w.w, s: w.s, e: w.e };
        break;
      }
      if (i + 1 < words.length && typeof words[i + 1].s === 'number' && w.e > words[i + 1].s) {
        structural = { i, w: w.w, s: w.s, e: w.e };
        break;
      }
    }
    if (structural) {
      x.out({
        check: 'a7', severity: 'erro', ...base,
        evidence: fmt(x.lang, 'a7.structural', { i: structural.i, w: String(structural.w).slice(0, 24), s: r2(structural.s), e: r2(structural.e) }),
        fix: fixOf(x.lang, 'a7.structural'),
      });
      continue;
    }
    const dur = c.durationSec ?? 0;
    const last = words[words.length - 1];
    // (a) texto não cabe
    if (last.e > dur + 0.25) {
      x.out({
        check: 'a7', severity: 'erro', ...base,
        evidence: fmt(x.lang, 'a7.overflow', { end: r2(last.e), dur: r2(dur) }),
        fix: fixOf(x.lang, 'a7.overflow'),
      });
      continue;
    }
    // (b) sobra morta
    if (last.e < dur - 1.5) {
      x.out({
        check: 'a7', severity: 'aviso', ...base,
        evidence: fmt(x.lang, 'a7.dead_tail', { tail: r2(dur - last.e) }),
        fix: fixOf(x.lang, 'a7.dead_tail'),
      });
    }
  }
}

/* ------------------------------------------------------------------ */
/* A8 audio_com_clipping — PCM-tier puro (peakOf/rmsOf da audioTools,   */
/* UMA fonte). Confissão §3: heurística clássica de full-scale, não THD. */
/* ------------------------------------------------------------------ */

const CLIP_WINDOW_MS = 50;
const CLIP_LEVEL = 0.995;
const CLAMP_LEVEL = 0.999;

function checkA8(x: Ctx): void {
  if (!x.pcmOf) {
    const anyAudio = x.clips.some((c) => !!c.mediaUrl);
    if (anyAudio) x.out({ check: 'meta', severity: 'info', evidence: fmt(x.lang, 'meta.audio_static_a8'), fix: '' });
    return;
  }
  const missing: string[] = [];
  for (const c of x.clips) {
    if (!c.mediaUrl) continue;
    const pcm = x.pcmOf(c);
    if (!pcm) {
      missing.push(clipLabel(c));
      continue;
    }
    const data = pcm.pcm;
    const sr = pcm.sampleRate;
    const win = Math.max(1, Math.round((CLIP_WINDOW_MS / 1000) * sr));
    // clipping sustentado: ≥3 janelas consecutivas com >1% das amostras ≥ 0.995
    let runStart = -1;
    let runLen = 0;
    let foundRun: [number, number] | null = null;
    for (let i = 0; i * win < data.length; i++) {
      const a = i * win;
      const b = Math.min(data.length, a + win);
      let hot = 0;
      for (let j = a; j < b; j++) if (Math.abs(data[j] ?? 0) >= CLIP_LEVEL) hot++;
      const ratio = hot / Math.max(1, b - a);
      if (ratio > 0.01) {
        if (runLen === 0) runStart = i;
        runLen++;
        if (runLen >= 3 && !foundRun) foundRun = [runStart, i + 1];
      } else {
        runLen = 0;
      }
    }
    if (foundRun) {
      x.out({
        check: 'a8', severity: 'aviso', clipId: c.id, clipName: clipLabel(c),
        atSec: r2((c.startSec ?? 0) + (foundRun[0] * win) / sr),
        evidence: fmt(x.lang, 'a8.clipping', { from: r2((foundRun[0] * win) / sr), to: r2((foundRun[1] * win) / sr) }),
        fix: fixOf(x.lang, 'a8.clipping'),
      });
      continue; // clipping sustentado domina o veredito do clipe
    }
    // provável square/clamp: pico ≥ 0.999 em ≥1% do clipe
    const total = data.length;
    let near = 0;
    for (let j = 0; j < total; j++) if (Math.abs(data[j] ?? 0) >= CLAMP_LEVEL) near++;
    if (near / Math.max(1, total) >= 0.01 && peakOf(data) >= CLAMP_LEVEL) {
      x.out({
        check: 'a8', severity: 'aviso', clipId: c.id, clipName: clipLabel(c), atSec: r2(c.startSec ?? 0),
        evidence: fmt(x.lang, 'a8.clamp', { pct: Math.round((near / Math.max(1, total)) * 100) }),
        fix: fixOf(x.lang, 'a8.clamp'),
      });
    }
  }
  if (missing.length) {
    x.out({ check: 'meta', severity: 'info', evidence: fmt(x.lang, 'meta.no_pcm_clips', { n: missing.length, clips: missing.slice(0, 5).join(', ') }), fix: '' });
  }
}

/* ------------------------------------------------------------------ */
/* A ROTA — auditTimelineVisual: monta o contexto, roda os checks       */
/* pedidos, ordena com estabilidade TOTAL e trunca com rótulo (t53).   */
/* ------------------------------------------------------------------ */

const CHECK_FN: Record<QaCheckId, (x: Ctx) => void> = {
  a1: checkA1,
  a2: checkA2,
  a3: checkA3,
  a4: checkA4,
  a5: checkA5,
  a6: checkA6,
  a7: checkA7,
  a8: checkA8,
  meta: () => {},
};

export function auditTimelineVisual(input: AuditInput, deps: AuditDeps): QaReport {
  const lang: QaLang = input.lang === 'en' || input.lang === 'es' ? input.lang : 'pt';
  const requested = (input.checks ?? [...QA_CHECK_IDS]).filter((k) => (QA_CHECK_IDS as readonly string[]).includes(k));
  const checks = requested.length ? requested : [...QA_CHECK_IDS];
  const clipsIn = Array.isArray(input.clips) ? input.clips : [];
  const truncatedClips = Math.max(0, clipsIn.length - QA_CLIP_CEILING);
  const clips = clipsIn.slice(0, QA_CLIP_CEILING);

  const findings: QaFinding[] = [];
  let suppressed = 0;
  let capped = false;
  // [r16/C5] dimensões do canvas pro clamp das margens px (sem canvas →
  // defaults verticais honestos; o check A2 sem canvas já não roda mesmo)
  const W0 = input.canvas && input.canvas.w > 0 ? input.canvas.w : 1080;
  const H0 = input.canvas && input.canvas.h > 0 ? input.canvas.h : 1920;
  const x: Ctx = {
    clips,
    canvas: input.canvas && input.canvas.w > 0 && input.canvas.h > 0 ? input.canvas : null,
    lang,
    safeZonePct: Number.isFinite(input.safeZonePct) ? Math.max(0, Math.min(40, Number(input.safeZonePct))) : 5,
    // [r16/C5] px da plataforma: normaliza e clampa cada margem (0..H/2 — uma
    // zona maior que a metade do canvas seria absurda, não régua)
    safeZonePx: input.safeZonePx
      ? {
          top: Math.max(0, Math.min(Math.floor(H0 / 2), Math.round(Number(input.safeZonePx.top) || 0))),
          bottom: Math.max(0, Math.min(Math.floor(H0 / 2), Math.round(Number(input.safeZonePx.bottom) || 0))),
          left: Math.max(0, Math.min(Math.floor(W0 / 2), Math.round(Number(input.safeZonePx.left) || 0))),
          right: Math.max(0, Math.min(Math.floor(W0 / 2), Math.round(Number(input.safeZonePx.right) || 0))),
        }
      : null,
    minGapSec: Number.isFinite(input.minGapSec) ? Math.max(0, Number(input.minGapSec)) : 1,
    measure: deps.measureText,
    pcmOf: deps.pcmOf,
    out: (f) => {
      if (findings.length >= QA_FINDING_CEILING) {
        suppressed++;
        capped = true;
        return;
      }
      findings.push(f);
    },
  };
  if (!x.canvas && (checks.includes('a1') || checks.includes('a2'))) {
    // sem canvas os checks de geometria não medem — a rodada ganha a nota
    x.out({ check: 'meta', severity: 'info', evidence: fmt(lang, 'meta.no_canvas'), fix: '' });
  }
  for (const k of checks) CHECK_FN[k](x);
  // [t64] o endereço CAPTURÁVEL nasce por DERIVAÇÃO (zero reescrita dos
  // checks): clipId@atSec de cada finding — o loop audit→capture→see→fix
  // →re-audit fecha com a IA VENDO o fundo que julgou (spec t64 §7).
  for (const f of findings) {
    if (f.check !== 'meta' && f.clipId && typeof f.atSec === 'number') {
      f.capture_address = `${f.clipId}@${f.atSec}`;
    }
  }
  if (truncatedClips > 0) {
    x.out({ check: 'meta', severity: 'info', evidence: fmt(lang, 'meta.clip_ceiling', { n: truncatedClips, max: QA_CLIP_CEILING }), fix: '' });
  }
  if (capped) {
    findings.push({ check: 'meta', severity: 'info', evidence: fmt(lang, 'meta.finding_ceiling', { max: QA_FINDING_CEILING, extra: suppressed }), fix: '' });
  }

  // ordem estável: check (a1..a8, meta) → clipId (rodada primeiro) → atSec
  findings.sort((f, g) => {
    if (f.check !== g.check) return QA_ALL_CHECKS.indexOf(f.check) - QA_ALL_CHECKS.indexOf(g.check);
    const fa = f.clipId ?? '';
    const ga = g.clipId ?? '';
    if (fa !== ga) return fa < ga ? -1 : 1;
    return (f.atSec ?? 0) - (g.atSec ?? 0);
  });

  const totals = { erros: 0, avisos: 0, infos: 0, por_check: {} as Record<QaCheckId, number> };
  for (const k of QA_ALL_CHECKS) totals.por_check[k] = 0;
  for (const f of findings) {
    if (f.severity === 'erro') totals.erros++;
    else if (f.severity === 'aviso') totals.avisos++;
    else totals.infos++;
    totals.por_check[f.check] = (totals.por_check[f.check] ?? 0) + 1;
  }
  return { findings, totals, clipsAudited: clips.length, generatedAtMs: deps.nowMs ? deps.nowMs() : 0 };
}

/** Summary multi-line legível pro card t24 — o relatório completo vai em
 * `data` (o que a IA consome). Teto de linhas com rótulo (molde t53). */
export function formatQaSummary(report: QaReport, lang: QaLang = 'pt', maxLines = 50): string {
  const t = report.totals;
  const head = fmt(lang, 'summary.header', {
    n: report.clipsAudited,
    checks: QA_CHECK_IDS.length,
    e: t.erros,
    a: t.avisos,
    i: t.infos,
  });
  if (!report.findings.length) {
    return `${head}\n${fmt(lang, 'summary.clean', { checks: QA_CHECK_IDS.length })}`;
  }
  const lines: string[] = [head];
  const shown = report.findings.slice(0, maxLines);
  for (const f of shown) {
    const at = typeof f.atSec === 'number' ? ` @${f.atSec}s` : '';
    const clip = f.clipName ? ` "${f.clipName}"` : '';
    const cap = f.capture_address ? ` · capture: ${f.capture_address}` : ''; // [t64] o endereço pra timeline_capture_frame
    lines.push(`[${f.check}${f.severity !== 'info' ? `/${f.severity}` : ''}]${clip}${at} — ${f.evidence}${f.fix ? ` → ${f.fix}` : ''}${cap}`);
  }
  if (report.findings.length > maxLines) {
    lines.push(fmt(lang, 'summary.more', { n: report.findings.length - maxLines }));
  }
  return lines.join('\n');
}
