/* ------------------------------------------------------------------ */
/* [t60/C2] pastaGuard — a régua da Pasta do Agente em LIB PURA.       */
/* ------------------------------------------------------------------ */
/**
 * Tudo o que decide "o que a pasta do dono pode" vive AQUI, puro:
 * zero `fs`, zero DOM, zero relógio — o main (handlers IPC) e o
 * renderer (contexto do agente) importam a MESMA régua, e a prova
 * `verify-t60-pasta-agente.mjs` exercita cada função em Node puro
 * (molde `skillPackage.ts` do t55: determinística, Node-safe, sem
 * dependências).
 *
 * O contrato de quem chama:
 * - `canonicalize`/`isInsideGrant` — a allowlist de UMA pasta (a
 *   concessão é gesto do DONO no diálogo nativo; o renderer nunca
 *   manda caminho — decretado no GO d1-d10, Emenda A);
 * - `MEDIA_EXTENSIONS`/`splitMediaEntries` — o sandbox de leitura:
 *   só mídia é visível (não-mídia vira CONTAGEM agregada, sem nomes
 *   — nome de arquivo não-mídia vaza informação do disco, d5);
 * - `sanitizeFileName`/`uniqueChildName` — a escrita vive na subpasta
 *   `galaxycut/` DENTRO da concessão (d8), nome seguro, sem
 *   sobrescrever às costas (d3 — o `uniqueChildName` prefere nome
 *   novo; sobrescrever exige `confirm` no handler);
 * - `grantSectionForPrompt` — a seção `### Pasta do agente` do
 *   contexto do turno (cap honesto, NOME = contrato do banco de
 *   poses do Dynamic Shorts v1.2 §2).
 */

/* ------------------------------------------------------------------ */
/* Constantes de fronteira (decisões d1/d8 do GO)                      */
/* ------------------------------------------------------------------ */

/** Subpasta DEDICADA de escrita dentro da concessão (d8: nunca raiz, nunca fora). */
export const GALAXYCUT_SUBDIR = 'galaxycut';

/** Profundidade máxima do scan (d1). */
export const PASTA_MAX_DEPTH = 4;

/** Teto de entradas de MÍDIA listadas (d1) — acima: honest-fail no handler. */
export const PASTA_MAX_MEDIA_ENTRIES = 2000;

/**
 * O Set de extensões de mídia — o MESMO do `dialog:pick-media`
 * (main.js) + `avif` (o `kindOfMedia` de mediaFile.ts já aceita).
 * Fora daqui o arquivo é INVISÍVEL para o agente (d5).
 */
export const MEDIA_EXTENSIONS: ReadonlySet<string> = new Set([
  'mp4', 'mkv', 'webm', 'mov', 'avi',
  'mp3', 'wav', 'aac', 'ogg', 'flac', 'm4a',
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif',
]);

/** Extensão → kind da biblioteca (o vocabulário que o agente já lê). */
export type PastaMediaKind = 'video' | 'audio' | 'image';

export function kindOfExt(ext: string): PastaMediaKind {
  const e = ext.toLowerCase();
  if (e === 'mp4' || e === 'mkv' || e === 'webm' || e === 'mov' || e === 'avi') return 'video';
  if (e === 'mp3' || e === 'wav' || e === 'aac' || e === 'ogg' || e === 'flac' || e === 'm4a') return 'audio';
  return 'image';
}

/* ------------------------------------------------------------------ */
/* A allowlist de UMA pasta                                            */
/* ------------------------------------------------------------------ */

/**
 * Normalização LÉXICA de caminho (sem fs, multiplataforma):
 * separadores `\` e `/` viram `/`; `.` vazio e `..` sobem um nível
 * (sem escapar da raiz); sem barra final; resultado sempre começa
 * sem barra. Determinístico — mesma entrada, mesma saída.
 */
export function canonicalize(p: string): string {
  const raw = String(p || '');
  const out: string[] = [];
  for (const seg of raw.split(/[\\/]+/)) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      out.pop();
      continue;
    }
    out.push(seg);
  }
  // prefixo de drive do Windows ("C:") vira minúsculo — canônico único
  if (out.length && /^[a-zA-Z]:$/.test(out[0])) out[0] = out[0].toLowerCase();
  return out.join('/');
}

/**
 * O candidato está DENTRO da concessão (ou É a concessão)?
 * A guarda de separador é o coração: `grant/mina-pasta-2` NÃO está
 * dentro de `grant/mina-pasta` porque o prefixo exige `/` depois do
 * grant — ataque de prefixo falso morre aqui.
 */
export function isInsideGrant(grant: string, candidate: string): boolean {
  const g = canonicalize(grant);
  const c = canonicalize(candidate);
  if (!g || !c) return false;
  if (c === g) return true;
  return c.startsWith(g + '/');
}

/**
 * O caminho filho (relativo à concessão) é seguro para ACESSO?
 * Rejeita `..` (subir nível), prefixo de drive absoluto e vazazio;
 * normaliza separadores. É o guarda que o handler aplica ANTES de
 * tocar o disco — junto com `isInsideGrant` (defesa em profundidade).
 */
export function safeRelPath(rel: string): string | null {
  if (typeof rel !== 'string' || !rel.trim()) return null;
  if (rel.includes('..')) return null;
  const c = canonicalize(rel);
  if (!c) return null;
  if (/^[a-z]:/.test(c)) return null; // caminho absoluto de drive
  return c;
}

/* ------------------------------------------------------------------ */
/* O sandbox de leitura: só mídia é visível                            */
/* ------------------------------------------------------------------ */

/** Entrada de mídia da listagem — o NOME é contrato (Dynamic Shorts §2). */
export interface PastaMediaEntry {
  /** caminho relativo à concessão, com subpastas: "poses/ponto-final.png" */
  relPath: string;
  /** nome do arquivo SEM diretório: "ponto-final.png" */
  name: string;
  /** extensão sem ponto, minúscula */
  ext: string;
  kind: PastaMediaKind;
  /** profundidade em subpastas (1 = raiz da concessão) */
  depth: number;
}

/** Resultado da peneira: mídias visíveis × contagem de invisíveis. */
export interface SplitMediaResult {
  media: PastaMediaEntry[];
  /** quantos arquivos NÃO-mídia existem (nomes JAMAIS expostos — d5) */
  ignoredCount: number;
}

/**
 * Peneira de entradas cruas do scan: mantém só mídia (por extensão),
 * conta o resto SEM NOME (d5). Entrada: [{relPath, name}] como o
 * handler devolve do readdir; saída: mídias com kind/depth + contagem.
 */
export function splitMediaEntries(raw: ReadonlyArray<{ relPath: string; name: string }>): SplitMediaResult {
  const media: PastaMediaEntry[] = [];
  let ignoredCount = 0;
  for (const e of raw) {
    const relPath = canonicalize(e.relPath);
    if (!relPath) continue;
    const name = String(e.name || relPath.split('/').pop() || '');
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (!MEDIA_EXTENSIONS.has(ext)) {
      ignoredCount++;
      continue;
    }
    media.push({
      relPath,
      name,
      ext,
      kind: kindOfExt(ext),
      depth: relPath.split('/').length,
    });
  }
  // ordem estável e determinística: por relPath (o contrato é legível)
  media.sort((a, b) => (a.relPath < b.relPath ? -1 : a.relPath > b.relPath ? 1 : 0));
  return { media, ignoredCount };
}

/* ------------------------------------------------------------------ */
/* A escrita: nome seguro na subpasta galaxycut/ (d8)                  */
/* ------------------------------------------------------------------ */

/**
 * Nome de arquivo SEGURO para gravar: sem separadores de caminho,
 * sem `..`, sem caracteres de controle; Unicode preservado (o dono
 * escreve em PT-BR); comprimento capado; vazazio → null (chamador
 * recusa).
 */
export function sanitizeFileName(name: string): string | null {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|]/g, '-') // separadores e reservados do Win/POSIX
    .replace(/[\u0000-\u001f\u007f]/g, '') // controle
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (!cleaned || cleaned === '.' || cleaned === '..') return null;
  if (canonicalize(cleaned).split('/').length > 1) return null; // sobrou separador
  return cleaned;
}

/**
 * Nome de filho SEM colisão: se `base.ext` já existe no diretório
 * alvo, devolve `base (1).ext`, `base (2).ext`… — determinístico.
 * Quem prefere nome novo a sobrescrever é a regra d3: sobrescrever
 * exige confirmação EXPLÍCITA no handler; o default aqui é desviar.
 */
export function uniqueChildName(existing: ReadonlySet<string>, base: string, ext: string): string {
  const e = ext.replace(/^\.?/, '').toLowerCase();
  const taken = new Set(Array.from(existing, (n) => n.toLowerCase()));
  let candidate = `${base}.${e}`;
  if (!taken.has(candidate.toLowerCase())) return candidate;
  for (let i = 1; i < 10000; i++) {
    candidate = `${base} (${i}).${e}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  // inalcançável na prática (10 mil nomes); devolve o último e o
  // handler — que CONFERE existência antes de gravar — pega a
  // colisão no fluxo d3 de confirmação. Lib segue PURA: sem relógio.
  return candidate;
}

/* ------------------------------------------------------------------ */
/* [t68/d2] A concessão estendida: concessão + raízes de busca-fora    */
/* ------------------------------------------------------------------ */

/**
 * O candidato está dentro de ALGUMA raiz autorizada de busca-fora?
 * Devolve a raiz CANÔNICA que contém (ou null). A régua é a MESMA do
 * `isInsideGrant` (prefixo exige `/` — ataque de pasta-irmã morre aqui).
 * Raiz vazia/nula no array é ignorada; array vazio = concessão de
 * busca-fora DESLIGADA (o default honesto do dono).
 */
export function containingRoot(searchRoots: readonly string[], candidate: string): string | null {
  const c = canonicalize(String(candidate || ''));
  if (!c) return null;
  for (const r of searchRoots) {
    if (!r) continue;
    if (isInsideGrant(String(r), c)) return canonicalize(String(r));
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* A seção de contexto: o agente VÊ a pasta sem gastar tool call       */
/* ------------------------------------------------------------------ */

export interface GrantSectionOpts {
  /** teto de caracteres da seção (default 700 — decretado no GO) */
  cap?: number;
  /** nome exibido da concessão (basename do caminho) */
  folderName: string;
  /** contagem de não-mídia invisível (só o NÚMERO entra — d5) */
  ignoredCount: number;
  /** a listagem foi truncada pelo teto de entradas? (honestidade) */
  truncated?: boolean;
  /** [t65/d5] PÚBLICO da seção: 'interno' (default — o dono do gesto é o
   *  cérebro interno; saída byte a byte a de hoje, não-regressão) ou
   *  'ponte' (o cérebro externo: as dicas recomendam SÓ o que a ponte
   *  liberta — a rota autônoma media_import_local_folder por folder_path
   *  + timeline_add_clip; NUNCA pasta_*, que a PONTE_FORBIDDEN_TOOLS
   *  recusa na cara do dono — o achado da A2 no campo). */
  audience?: 'interno' | 'ponte';
  /** [t65/d5] a lista VIVA de tools proibidas na ponte (PONTE_FORBIDDEN_TOOLS
   *  — quem a tem, o protocol, passa; a dica da ponte se FILTRA por ela:
   *  derivação viva, o que entrar na lista sai da dica sozinho). */
  forbiddenTools?: readonly string[];
  /** [t68/d2] as raízes de busca-fora da concessão. `undefined` = opt
   *  ausente → saída BYTE A BYTE a de hoje (não-regressão verify-t65 H2);
   *  `[]` = concessão de busca-fora DESLIGADA (linha de nível honesta);
   *  `[...pastas]` = LIGADA (a linha declara as raízes e a receita). */
  searchOutside?: readonly string[];
  /** [v1.7.11/campo] o caminho ABSOLUTO da concessão (só na audiência
   *  'ponte' ele entra no header) — o teste provou o beco: a IA externa só
   *  via o BASENAME e chutava caminho relativo, que a validação recusava
   *  com a concessão “fora” dela mesma. Sem o campo ou sem 'ponte' = byte a
   *  byte a de hoje (não-regressão). */
  grantedPath?: string;
}

/**
 * [t68/d2] A linha de NÍVEL da concessão (d1 original: o dono vê o nível
 * de permissão — e o agente também). PURA e OPT-IN: sem o opt
 * `searchOutside` devolve '' e a seção fica byte a byte a de hoje
 * (não-regressão verify-t65 H2). O PÚBLICO decide a receita: interno
 * aprende a buscar (pasta_list_media + search_outside); ponte NUNCA
 * recomenda INTERNAL-ONLY (H4) — só o import por caminho que a ponte
 * liberta.
 */
export function searchOutsideLine(opts: { audience?: 'interno' | 'ponte'; searchOutside?: readonly string[] }): string {
  if (opts.searchOutside === undefined) return '';
  const roots = (opts.searchOutside ?? []).filter(Boolean);
  const isPonte = opts.audience === 'ponte';
  if (!roots.length) {
    return isPonte
      ? 'Permissão: leitura de mídia · busca-fora: DESLIGADA.'
      : 'Permissão: leitura de mídia · busca-fora: DESLIGADA (o dono ativa no ícone de pasta do chat).';
  }
  const names = roots.map((r) => String(r).split(/[\\/]/).filter(Boolean).pop() ?? String(r)).join(', ');
  return isPonte
    ? `Permissão: leitura de mídia + BUSCA-FORA (${names}) — media_import_local_folder aceita caminho ABSOLUTO de ARQUIVO de dentro delas (somente leitura; a escrita segue só em ${GALAXYCUT_SUBDIR}/ da pasta concedida).`
    : `Permissão: leitura de mídia + BUSCA-FORA (${names}) — pasta_list_media com search_outside procura mídia por NOME nelas (somente leitura); media_import_local_folder aceita caminho de ARQUIVO de dentro delas. Nunca escreve fora de ${GALAXYCUT_SUBDIR}/.`;
}

/**
 * A seção `### Pasta do agente` do projectContextBuilder:
 * caminho-relativo por linha com kind — o NOME é o contrato que o
 * banco de poses do Dynamic Shorts v1.2 §2 exige ("troca no fim da
 * frase" escolhendo pose PELO NOME). Truncagem honesta: quando o cap
 * aperta, as linhas que sobraram declaram quanto ficou de fora —
 * nunca some informação sem confessar. SEM concessão → string VAZIA
 * (o contexto fica byte a byte o de hoje — não-regressão d-ratificada).
 * [t68/d2] com o opt `searchOutside` a seção ganha a linha de NÍVEL
 * (OPT-IN — sem o opt, byte a byte).
 */
export function grantSectionForPrompt(
  entries: ReadonlyArray<PastaMediaEntry>,
  opts: GrantSectionOpts
): string {
  if (!entries.length) return '';
  const cap = Math.max(200, Math.min(opts.cap ?? 700, 4000));
  const lines: string[] = [];
  for (const e of entries) {
    const dim = e.relPath.includes('/') ? ` · ${e.relPath.slice(0, e.relPath.lastIndexOf('/'))}` : '';
    lines.push(`- ${e.name} · ${e.kind}${dim}`);
  }
  // [t65/d5] o PÚBLICO decide a dica: interno = o gesto é dele (byte a byte
  // o de hoje); ponte = a rota AUTÔNOMA que a ponte liberta, filtrada pela
  // lista VIVA de proibidas (derivação viva — zero lista na mão aqui).
  const isPonte = opts.audience === 'ponte';
  // [v1.7.11/campo] na PONTE o caminho ABSOLUTO entra no header: a IA externa
  // precisa dele pro media_import_local_folder (o relativo resolve desde
  // v1.7.11, mas o absoluto elimina a custa de tentativa-e-erro — e a
  // mensagem de erro deixa de ser a única fonte do caminho).
  const pathInHeader =
    isPonte && typeof opts.grantedPath === 'string' && opts.grantedPath.length > 0 && opts.grantedPath !== opts.folderName
      ? ` · caminho: ${opts.grantedPath}`
      : '';
  const header = `### Pasta do agente (${opts.folderName}${pathInHeader} · ${entries.length} mídia(s)${opts.ignoredCount ? ` · ${opts.ignoredCount} arquivo(s) não-mídia ignorado(s)` : ''})\n`;

  const forbidden = new Set(opts.forbiddenTools ?? []);
  const hint = isPonte
    ? buildPonteHint(forbidden)
    : `\nUse pasta_import_media para importar da pasta (relPath exato acima; NOME = contrato do banco de poses). Export escreve em ${GALAXYCUT_SUBDIR}/ dentro da pasta.`;
  const moreLine = isPonte
    ? `peça media_import_local_folder com o caminho da subpasta para ver mais`
    : `peça pasta_list_media com subpasta para ver mais`;

  // [t68/d2] a linha de nível é OPT-IN e entra no ORÇAMENTO antes do loop
  // (sem o opt = '' e o orçamento fica o de hoje — byte a byte).
  const levelLine = searchOutsideLine(opts);

  // o ORÇAMENTO reserva hint + nível + aviso de truncagem ANTES do loop — a
  // seção final (linhas + aviso + dica) cabe no cap de verdade, não
  // só as linhas (a prova E5 pega o cap furado no fim).
  const budget = cap - hint.length - levelLine.length - 120;
  let out = lines;
  let truncated = false;
  while (header.length + out.join('\n').length + 1 > budget && out.length > 1) {
    out = out.slice(0, -1);
    truncated = true;
  }
  const truncLine =
    truncated || opts.truncated
      ? `\n…(+${entries.length - out.length} mídia(s) não listadas — ${moreLine})\n`
      : '\n';
  return header + (levelLine ? levelLine + '\n' : '') + out.join('\n') + truncLine + hint;
}

/**
 * [t65/d5] A dica do cérebro EXTERNO: a rota autônoma (folder_path dentro
 * da concessão → timeline_add_clip), filtrada pela lista VIVA — se a rota
 * um dia virar proibida na ponte, a dica DECLARA em vez de recomendar o
 * que a recusa contradiz na cara do dono (o achado de campo da A2).
 */
function buildPonteHint(forbidden: ReadonlySet<string>): string {
  const importOk = !forbidden.has('media_import_local_folder');
  const addClipOk = !forbidden.has('timeline_add_clip');
  const parts: string[] = [];
  if (importOk) {
    parts.push(
      addClipOk
        ? `Importe com media_import_local_folder (folder_path: caminho de arquivo/pasta DENTRO desta concessão — medição real e tipo por extensão) e monte com timeline_add_clip (media_name exato, track derivada pelo tipo).`
        : `Importe com media_import_local_folder (folder_path: caminho de arquivo/pasta DENTRO desta concessão — medição real e tipo por extensão).`,
    );
  } else {
    parts.push('A importação local não está disponível nesta ponte — peça ao dono para importar pela aba Mídia do app.');
  }
  return `\n${parts.join(' ')} (NOME = contrato do banco de poses; a escrita em ${GALAXYCUT_SUBDIR}/ fica pro lado de dentro do app.)`;
}
