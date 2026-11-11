/**
 * GalaxyCut AI — [t23/P0] Project Context Builder
 *
 * A cada turno do agente diretor, monta um bloco markdown com o estado
 * REAL e estruturado do projeto: timeline, mídia importada, worklog da
 * sessão, playhead/seleção — com ORÇAMENTO de caracteres e honestidade
 * estrita (família t12/t13: vazio declarado, truncamento rotulado,
 * nada inventado, nada stale).
 *
 * Motivação (diagnóstico medido no 292f10b): o system prompt levava só
 * `clipsCount` (UM NÚMERO) — o modelo não via tracks/clipes/durações,
 * não havia tool de leitura da timeline, mídia/worklog/playhead não
 * fluíam. O diretor operava às cegas.
 *
 * Regras de honestidade (invioláveis):
 * 1. Todo campo vem de um getter REAL (getClips/getMediaLibrary/
 *    getActiveMediaInfo/worklogManager) — nada é fabricado.
 * 2. Estado vazio = texto declarando o vazio ("Timeline vazia — nada
 *    montado ainda"), nunca placeholder plantado.
 * 3. Truncamento = rótulo com a CONTAGEM REAL do que ficou de fora.
 * 4. O bloco é montado NO INÍCIO DE CADA run() — os getters são
 *    ref-frescos por construção (AgentCommandCenter delega via ref),
 *    então nada stale entra no turno.
 */

// [t23] type-only: nada de runtime sai daqui da toolExecutor — a cadeia
// compilada fica mínima e o scripts/verify-context-builder.mjs consegue
// carregar o builder REAL em Node puro (prova reproduzível).
import type { ToolExecutionContext, TimelineClipLite } from './toolExecutor';
import { worklogManager } from './worklogManager';
import { GALAXYCUT_AI_TOOLS } from './toolsRegistry';
import type { LauncherMediaItem } from './mediaFile';
// [t60] a régua da seção da Pasta do Agente (lib pura — a MESMA que as provas)
import { grantSectionForPrompt } from './pastaGuard';

/* ------------------------------------------------------------------ */
/* Orçamento                                                           */
/* ------------------------------------------------------------------ */

/** Teto default do bloco inteiro (~2k tokens pela heurística local chars/4). */
export const DEFAULT_CONTEXT_BUDGET_CHARS = 8_000;

/**
 * Sub-cotas INICIAIS (o resto adapta): mídia/worklog/playhead são
 * construídas primeiro com suas cotas; o que sobrar delas vai PARA A
 * TIMELINE (a seção mais valiosa e mais variável).
 */
const SHARE_MEDIA = 0.2;
const SHARE_WORKLOG = 0.25;
const SHARE_MISC = 0.05; // playhead + linha de tools + overhead de cabeçalhos

/** Heurística local de tokens — chars/4, sem dependência externa (BYOK, zero libs). */
export function estimateTokens(chars: number): number {
  return Math.round(chars / 4);
}

export interface ProjectContextStats {
  budgetChars: number;
  usedChars: number;
  estimatedTokens: number;
  sections: {
    timeline: { chars: number; clips: number; tracks: number; truncated: boolean };
    media: { chars: number; items: number; truncated: boolean };
    pasta: { chars: number; items: number };
    worklog: { chars: number; active: boolean; decisions: number; truncated: boolean };
    playhead: { chars: number };
    tools: { chars: number };
  };
}

export interface ProjectContextResult {
  /** Bloco markdown pronto para anexar ao fim do system prompt. */
  block: string;
  stats: ProjectContextStats;
}

/* ------------------------------------------------------------------ */
/* Helpers de formatação                                              */
/* ------------------------------------------------------------------ */

function fmtSec(s: number | undefined | null): string {
  if (typeof s !== 'number' || !isFinite(s) || s < 0) return '—';
  return s.toFixed(1);
}

function fmtDur(totalSec: number): string {
  if (!isFinite(totalSec) || totalSec < 0) return '—';
  const m = Math.floor(totalSec / 60);
  const sec = Math.round(totalSec % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

function capStr(s: string | undefined | null, max: number): string {
  if (!s) return '—';
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/* ------------------------------------------------------------------ */
/* Seções                                                              */
/* ------------------------------------------------------------------ */

function buildMediaSection(media: LauncherMediaItem[], cap: number): { text: string; truncated: boolean } {
  if (!media.length) {
    return { text: '### Mídia importada\nNenhuma mídia importada nesta sessão — use media_import_local_folder ou media_search_stock_assets + media_download_from_url quando precisar.\n', truncated: false };
  }
  const lines: string[] = media.map((m) => {
    const dim = m.width && m.height ? ` · ${m.width}×${m.height}` : '';
    const dur = typeof m.durationSec === 'number' ? ` · ${fmtSec(m.durationSec)}s` : '';
    const size = m.size ? ` · ${(m.size / 1024 / 1024).toFixed(1)} MB` : '';
    const src = m.localPath ? ' · local' : m.objectUrl ? ' · sessão' : '';
    // [t36] etiqueta de direitos junto da mídia de stock — a IA SABE o que
    // é CC0/Pexels/domínio público quando corta (o nome também carrega).
    const rights = m.license ? ` · licença ${m.license}${m.stockProvider ? ` (${m.stockProvider})` : ''}` : '';
    // [v1.7.7/campo] O NOME NUNCA TRUNCA: o nome da mídia é O ENDEREÇO — a
    // timeline_add_clip resolve por ele (resolveMediaByName exige exato). O
    // campo recebeu "Gta 6 logo - no palms…" e adivinhou o resto em ~6
    // chamadas de tentativa-e-erro. As DEMAIS strings do contexto seguem
    // com capStr (40) — só o nome é sagrado. Teto de segurança 160 (nenhum
    // arquivo real passa disso; se passar, o truncamento rotulado volta).
    const nameStr = m.name.length > 160 ? `${m.name.slice(0, 159)}…` : m.name;
    return `- ${nameStr} · ${m.kind}${dur}${dim}${size}${src}${rights}`;
  });
  let truncated = false;
  let out = lines;
  let header = `### Mídia importada (${media.length})\n`;
  // limita por cota: reduz linhas até caber
  while (header.length + out.join('\n').length + 1 > cap && out.length > 1) {
    out = out.slice(0, -1);
    truncated = true;
  }
  // [t88/P1] A TRUNCAÇÃO DIZ O CAMINHO: o campo mediu "get_context trunca
  // mídia em ~3" e a arqueologia de nomes custou comandos (P1 #7 — vídeo
  // longo). A mensagem agora nomeia a tool que devolve TUDO (media_list)
  // e a página seguinte — quem lê não fica no escuro nem adivinha nome.
  const truncLine = truncated
    ? `\n…(+${media.length - out.length} de ${media.length} itens fora deste bloco — use media_list para a biblioteca INTEIRA, com nome exato e marca do que já está importado)\n`
    : '\n';
  return { text: header + out.join('\n') + truncLine, truncated };
}

function buildTimelineSection(clips: TimelineClipLite[], cap: number, media: LauncherMediaItem[] = []): { text: string; truncated: boolean } {
  if (!clips.length) {
    return {
      text: '### Timeline\nTimeline vazia — nada montado ainda (nenhum corte ou adição foi feita até aqui).\n',
      truncated: false,
    };
  }
  // [t36] etiqueta de direitos JUNTO DO CLIPE: clipe → objectUrl → mídia de
  // stock → licença (o nome do clipe também carrega o rótulo no insert).
  const rightsByObjUrl = new Map<string, string>();
  for (const m of media) {
    if (m.objectUrl && m.license) {
      rightsByObjUrl.set(m.objectUrl, ` · licença ${m.license}`);
    }
  }
  const trackIdxs = Array.from(new Set(clips.map((c) => (typeof c.trackIndex === 'number' ? c.trackIndex : 0)))).sort((a, b) => a - b);
  const totalDur = clips.reduce((acc, c) => Math.max(acc, (c.startSec || 0) + (c.durationSec || 0)), 0);
  // [t62/C3] contagem de órfãos no CABEÇALHO: a IA vê o problema do projeto
  // em uma linha (e a linha de cada órfão ensina o arquivo a re-importar).
  const orphans = clips.filter((c) => c.mediaMissing === true).length;

  const header = `### Timeline — ${clips.length} clipes em ${trackIdxs.length} track(s) · duração total ${fmtDur(totalDur)}${orphans > 0 ? ` · ${orphans} clipe(s) com mídia ausente (reimporte os arquivos para re-atar)` : ''}\n`;
  const rows: string[] = [];
  for (const t of trackIdxs) {
    const inTrack = clips
      .filter((c) => (typeof c.trackIndex === 'number' ? c.trackIndex : 0) === t)
      .sort((a, b) => (a.startSec || 0) - (b.startSec || 0));
    rows.push(`track ${t}:`);
    for (const c of inTrack) {
      const end = (c.startSec || 0) + (c.durationSec || 0);
      const speed = c.speed && c.speed !== 1 ? ` · ${c.speed}x` : '';
      const zoom = c.zoomPct && c.zoomPct !== 100 ? ` · zoom ${c.zoomPct}%` : '';
      const hasCode = c.tsxCode ? ' · [código TSX no estúdio]' : '';
      const notes = c.notes ? ` · nota: ${capStr(c.notes, 80)}` : '';
      const rights = c.mediaUrl ? rightsByObjUrl.get(c.mediaUrl) ?? '' : '';
      // [t62/C3] o órfão honesto no CONTEXTO: sem teatro — a IA SABE que a
      // mídia morreu no religamento e QUAL arquivo re-importar pra re-atar.
      const missing = c.mediaMissing
        ? ` · [mídia ausente${c.mediaName ? `: ${capStr(c.mediaName, 60)}` : ''} — reimporte o arquivo para re-atar]`
        : '';
      // [t51] TEXTO da legenda junto do clipe: a IA lê a transcrição direto
      // do contexto (pedido de campo) — id antes, para o timeline_update_clip.
      const caption = c.text?.content
        ? ` "${capStr(c.text.content, 60)}" [id ${c.id}]`
        : c.isCaption
          ? ` [id ${c.id}]`
          : '';
      rows.push(
        `  ${fmtSec(c.startSec)}→${fmtSec(end)} (${fmtSec(c.durationSec)}s) ${capStr(c.name || c.id, 40)}${caption}${speed}${zoom}${hasCode}${notes}${rights}${missing}`
      );
    }
  }
  let truncated = false;
  let out = rows;
  while (header.length + out.join('\n').length + 1 > cap && out.length > 4) {
    out = out.slice(0, -1);
    truncated = true;
  }
  const truncLine = truncated
    ? `\n…(timeline truncada no orçamento do turno — ${clips.length} clipes reais no total; a contagem acima é parcial)\n`
    : '\n';
  return { text: header + out.join('\n') + truncLine, truncated };
}

function buildWorklogSection(cap: number): { text: string; truncated: boolean; active: boolean; decisions: number } {
  const s = worklogManager.getCurrentSession();
  if (!s) {
    return {
      text: '### Worklog da sessão\nNenhuma sessão de worklog ativa — nada registrado ainda (plano e decisões aparecem aqui quando existirem de verdade).\n',
      truncated: false,
      active: false,
      decisions: 0,
    };
  }
  const parts: string[] = [`### Worklog da sessão (ativa desde ${new Date(s.createdAt).toLocaleTimeString()})`];
  parts.push(`Objetivo: ${capStr(s.goal, 140)}`);
  if (s.roughPlan && s.roughPlan.trim()) {
    const planLines = s.roughPlan.split('\n').filter((l) => l.trim()).slice(0, 6);
    let plan = planLines.join('\n');
    if (plan.length > 600) plan = `${plan.slice(0, 599)}…`;
    parts.push(`Plano atual (roughPlan, primeiras linhas):\n${plan}`);
  }
  if (s.decisions.length) {
    const last = s.decisions.slice(-5).reverse();
    parts.push(`Últimas decisões (${s.decisions.length} no total, mais recente primeiro):`);
    for (const d of last) {
      parts.push(`- ${d.toolCalled}: ${capStr(d.reason, 90)}`);
    }
  }
  if (s.pendingTasks.length) {
    const open = s.pendingTasks.filter((t) => !t.completed);
    parts.push(`Tarefas pendentes: ${open.length} de ${s.pendingTasks.length}`);
  }
  if (s.snapshots.length) {
    const last = s.snapshots[s.snapshots.length - 1];
    parts.push(`Snapshots: ${s.snapshots.length} (último: ${last.snapshotId} · ${capStr(last.stepName, 40)})`);
  }

  let truncated = false;
  let out = parts;
  while (out.join('\n').length + 1 > cap && out.length > 2) {
    out = out.slice(0, -1);
    truncated = true;
  }
  const truncLine = truncated ? '\n…(worklog truncado no orçamento do turno — leia com memory_read_worklog para o estado integral)\n' : '\n';
  return { text: out.join('\n') + truncLine, truncated, active: true, decisions: s.decisions.length };
}

function buildPlayheadSection(
  active: { currentTimeSec: number; isPlaying: boolean; activeClipId: string | null },
  clips: TimelineClipLite[]
): string {
  const clip = active.activeClipId ? clips.find((c) => c.id === active.activeClipId) : undefined;
  const clipName = clip ? capStr(clip.name || clip.id, 40) : active.activeClipId ? `clipe ${capStr(active.activeClipId, 24)}` : 'nenhum';
  const state = active.isPlaying ? 'reproduzindo' : 'parado';
  return `### Playhead / seleção\n${fmtSec(active.currentTimeSec)}s · ${state} · clipe ativo: ${clipName}\n`;
}

function buildToolsLine(): string {
  const cats = Array.from(new Set(GALAXYCUT_AI_TOOLS.map((t) => t.category)));
  return `Ferramentas: ${GALAXYCUT_AI_TOOLS.length} em ${cats.length} categorias (${cats.map((c) => c.toLowerCase()).join(' · ')}) — definições completas via function calling.\n`;
}

/* ------------------------------------------------------------------ */
/* Builder principal                                                   */
/* ------------------------------------------------------------------ */

/**
 * Monta o bloco "Estado real do projeto" para o turno corrente.
 * Injete no FIM do system prompt (recência) — o runtime chama isso no
 * início de cada run(); os getters são frescos por delegação via ref.
 * [t65/d5] `audience`: 'interno' (default — byte a byte o de hoje) ou
 * 'ponte' (o cérebro externo: a seção da pasta recomenda SÓ o que a ponte
 * liberta). `forbiddenTools` = a PONTE_FORBIDDEN_TOOLS VIVA, passada por
 * quem a tem (o protocol) — a dica se filtra por ela, derivação viva.
 */
export function buildProjectContext(opts: {
  ctx: Pick<ToolExecutionContext, 'getClips' | 'getMediaLibrary' | 'getActiveMediaInfo' | 'getPastaGrant'>;
  budgetChars?: number;
  audience?: 'interno' | 'ponte';
  forbiddenTools?: readonly string[];
}): ProjectContextResult {
  const budgetChars = opts.budgetChars && opts.budgetChars > 0 ? opts.budgetChars : DEFAULT_CONTEXT_BUDGET_CHARS;

  const clips = opts.ctx.getClips();
  const media = (opts.ctx.getMediaLibrary?.() ?? []) as LauncherMediaItem[];
  const active = opts.ctx.getActiveMediaInfo?.() ?? { currentTimeSec: 0, isPlaying: false, activeClipId: null };

  // seções independentes primeiro (mídia, worklog, playhead, tools) —
  // o que elas não usarem das cotas vira orçamento da timeline.
  const mediaRes = buildMediaSection(media, Math.floor(budgetChars * SHARE_MEDIA));
  const worklogRes = buildWorklogSection(Math.floor(budgetChars * SHARE_WORKLOG));
  const playheadText = buildPlayheadSection(active, clips);
  const toolsText = buildToolsLine();

  // [t60] PASTA DO AGENTE — seção SEMPRE-PRESENTE com concessão ativa
  // (cap próprio ~700, régua de grantSectionForPrompt da lib pura).
  // Sem concessão → string VAZIA: o bloco fica byte a byte o de hoje
  // (não-regressão aprovada no GO — a prova E1/F17 confere).
  // [t65/d5] o PÚBLICO atravessa: interno = o gesto é do cérebro interno
  // (default, byte a byte); ponte = dica da rota autônoma, filtrada pela
  // lista VIVA de proibidas (o achado de campo da A2: recomendar
  // pasta_list_media ao externo que a recusa contradiz na cara do dono).
  const pastaSnap = opts.ctx.getPastaGrant?.() ?? null;
  const pastaText = pastaSnap?.granted && pastaSnap.folderName
    ? grantSectionForPrompt(pastaSnap.entries, {
        folderName: pastaSnap.folderName,
        ignoredCount: pastaSnap.ignoredCount,
        truncated: pastaSnap.truncated,
        audience: opts.audience,
        forbiddenTools: opts.forbiddenTools,
        // [t68/d2] o NÍVEL atravessa: a linha de permissão da concessão
        // (OPT-IN na lib — sem o campo a seção fica byte a byte a de hoje)
        searchOutside: pastaSnap.searchOutside ?? [],
        // [v1.7.11/campo] o ABSOLUTO atravessa pra ponte (o header ensina o
        // folder_path de primeira — a IA para de chutar relativo no escuro)
        grantedPath: typeof pastaSnap.granted === 'string' ? pastaSnap.granted : undefined,
      })
    : '';

  const miscUsed = playheadText.length + toolsText.length;
  const miscCap = Math.floor(budgetChars * SHARE_MISC);
  const leftoverFromMisc = Math.max(0, miscCap - miscUsed);

  const fixedUsed = mediaRes.text.length + worklogRes.text.length + miscUsed;
  const timelineCap = Math.max(
    400, // mínimo p/ uma timeline mínima honesta (cabeçalho + 1 linha)
    Math.floor(budgetChars * (1 - SHARE_MEDIA - SHARE_WORKLOG - SHARE_MISC)) + leftoverFromMisc + Math.max(0, Math.floor(budgetChars * (SHARE_MEDIA + SHARE_WORKLOG) - fixedUsed))
  );
  const timelineRes = buildTimelineSection(clips, timelineCap, media);

  const header = '## Estado real do projeto (neste turno — nada disto é simulado)\n';
  const footer = `Orçamento do bloco: ${fixedUsed + timelineRes.text.length + header.length} chars (~${estimateTokens(fixedUsed + timelineRes.text.length + header.length)} tokens, teto ${estimateTokens(budgetChars)}).\n`;

  const block = header + timelineRes.text + '\n' + mediaRes.text + '\n' + pastaText + (pastaText ? '\n' : '') + worklogRes.text + '\n' + playheadText + '\n' + toolsText + '\n' + footer;

  const usedChars = block.length;
  return {
    block,
    stats: {
      budgetChars,
      usedChars,
      estimatedTokens: estimateTokens(usedChars),
      sections: {
        timeline: {
          chars: timelineRes.text.length,
          clips: clips.length,
          tracks: new Set(clips.map((c) => (typeof c.trackIndex === 'number' ? c.trackIndex : 0))).size,
          truncated: timelineRes.truncated,
        },
        media: { chars: mediaRes.text.length, items: media.length, truncated: mediaRes.truncated },
        pasta: { chars: pastaText.length, items: pastaSnap?.entries.length ?? 0 },
        worklog: { chars: worklogRes.text.length, active: worklogRes.active, decisions: worklogRes.decisions, truncated: worklogRes.truncated },
        playhead: { chars: playheadText.length },
        tools: { chars: toolsText.length },
      },
    },
  };
}
