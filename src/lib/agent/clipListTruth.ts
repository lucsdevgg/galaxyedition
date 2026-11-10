/**
 * [t87/P0] O GET_CLIPS DIZ O QUE ELE NÃO DEVOLVEU.
 *
 * O campo (rodada v1.7.11, §4.4) escreveu a frase que é a causa inteira:
 * *"cortado silenciosamente para mim é igual a 'não existe'"*. Uma lista
 * que corta em 200 clipes — ou que volta VAZIA porque um filtro não casa —
 * sem declarar o total faz a IA concluir que não existe clipe. E o dono
 * voltou do campo com um "get_clips vazio pós-split".
 *
 * A verdade aqui é uma decisão PURA: quantos clipes existem, quantos casam
 * com o filtro, quantos vieram, e o que a IA precisa fazer para ver o
 * resto. A resposta passa a carregar os números (total/filtered/returned/
 * truncated/next_offset) e a linha do summary diz o que NÃO voltou.
 */

export interface ClipListTruthInput {
  /** clipes na timeline, sem nenhum filtro */
  total: number;
  /** clipes que casaram com os filtros aplicados */
  filtered: number;
  /** clipes devolvidos nesta página */
  returned: number;
  /** a página pedida */
  offset: number;
  /** o tamanho da página */
  limit: number;
  /** os filtros aplicados, por nome (kind/track_index/clip_id) */
  filters: string[];
  /** as faixas que existem na timeline (para o vazio não ficar sem chão) */
  tracks?: number[];
}

export interface ClipListTruth {
  /** sobrou clipe para trás? */
  truncated: boolean;
  /** o offset da PRÓXIMA página (null quando não há mais) */
  nextOffset: number | null;
  /** a linha que a IA lê: o que veio e o que NÃO veio */
  summary: string;
  /** a frase que explica um resultado VAZIO (o bug do campo) */
  vazio: string;
}

export function clipListTruth(input: ClipListTruthInput): ClipListTruth {
  const total = Math.max(0, input.total | 0);
  const filtered = Math.max(0, input.filtered | 0);
  const returned = Math.max(0, input.returned | 0);
  const offset = Math.max(0, input.offset | 0);
  const limit = Math.max(1, input.limit | 0);
  const filters = input.filters ?? [];
  const tracks = input.tracks ?? [];

  // o corte é "ainda tem clipe DEPOIS desta página" (a última página não é corte)
  const truncated = offset + returned < filtered;
  const nextOffset = truncated ? offset + returned : null;

  const filtroTxt = filters.length ? ` (filtro: ${filters.join(' · ')})` : '';
  const tracksTxt = tracks.length ? ` em ${tracks.length} faixa(s) (${tracks.join(', ')})` : '';

  // 1) o vazio que mente: a timeline TEM clipe, o filtro é que não casa
  const vazio =
    filtered === 0 && total > 0
      ? `0 clipe(s) casam com o filtro${filtroTxt} — a timeline NÃO está vazia: tem ${total} clipe(s)${tracksTxt}. ` +
        `O filtro é que não casa (repita sem filtro, ou ajuste track_index/kind).`
      : '';

  // 2) o corte que mente: o que não veio EXISTE e tem como vir
  const corte =
    truncated
      ? ` — devolvi ${returned} de ${filtered} (o resto EXISTE: repita com offset=${nextOffset}` +
        `${filters.length ? ` e o mesmo filtro` : ''}, ou divida por track_index)`
      : '';

  const resumo =
    filtered === 0
      ? `0 clipe(s) lido(s)${filtroTxt}${total > 0 ? ` — a timeline tem ${total} clipe(s)${tracksTxt}.` : ' — a timeline está realmente vazia.'}`
      : `${returned} clipe(s) lido(s) com conteúdo real${filtroTxt}${corte}. A timeline tem ${total} clipe(s)${tracksTxt}.`;

  return { truncated, nextOffset, summary: resumo, vazio };
}
