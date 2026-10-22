/**
 * [t47/C2] Máquina ÚNICA de copiar o bloco de pareamento.
 *
 * Os DOIS sítios da UI (PontePanelModal da t40 e o card da Ponte no
 * ModelHubModal da t35) chamam a MESMA cadeia honesta — antes eram duas
 * implementações divergentes: o painel explicava tudo, o hub retornava mudo
 * no sem-token e o catch só trocava o rótulo do botão sem dizer nada.
 *
 * Cadeia (molde t40-fix, preservado por inteiro):
 *   1. navigator.clipboard.writeText (quando existir e funcionar);
 *   2. seleção do textarea + document.execCommand('copy');
 *   3. seleção mantida + aviso explícito "pressione Ctrl+C".
 *
 * TODO caminho de saída devolve uma nota (CopyNote) — o botão nunca fica
 * mudo. A cor é honesta (d3): ok=true renderiza emerald, ok=false âmbar.
 *
 * d2 (achado 4): block = null significa SEM token ativo (pareamento
 * revogado/consumido) — a máquina EXPLICA em vez de copiar um bloco com
 * token vazio que a IA externa jamais conseguiria usar.
 */

/** Nota do copy com veredicto honesto — a cor vem do ok (d3). */
export type CopyNote = { msg: string; ok: boolean };

/**
 * Sem token ativo: explica e recusa — copiar um bloco com token vazio
 * (o antigo `operatorToken ?? ''`) mandaria a IA externa parear contra
 * um canal que não existe mais.
 */
export const NO_TOKEN_NOTE: CopyNote = {
  msg: 'Não há token de pareamento ativo — gere um novo bloco (o anterior foi revogado no primeiro contato da IA ou ao parear de novo).',
  ok: false,
};

/**
 * O que o textarea do bloco mostra no estado sem-token (d2): um aviso claro,
 * NUNCA um bloco com token vazio — o usuário poderia selecionar e copiar à
 * mão exatamente o bloco quebrado que o guard do copy recusa.
 */
export const NO_TOKEN_BLOCK_DISPLAY =
  'Sem token de pareamento ativo — o bloco anterior foi revogado. Gere um novo bloco para copiar e colar no chat da sua IA.';

/**
 * Copia o bloco colável. `block === null` → nota de sem-token (d2), nada é
 * escrito no clipboard. O `textarea` é o fallback FÍSICO da cadeia: recebe
 * foco/seleção para o execCommand e permanece selecionado se tudo falhar.
 */
export async function copyPairingBlock(
  block: string | null,
  textarea: HTMLTextAreaElement | null,
): Promise<CopyNote> {
  if (block === null) return NO_TOKEN_NOTE;
  try {
    if (navigator.clipboard?.writeText != null) {
      await navigator.clipboard.writeText(block);
      return { msg: 'Bloco copiado — cole no chat da sua IA.', ok: true };
    }
  } catch {
    /* cai pro fallback de verdade abaixo */
  }
  textarea?.focus();
  textarea?.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  return ok
    ? { msg: 'Bloco copiado (método alternativo) — cole no chat da sua IA.', ok: true }
    : { msg: 'Não deu pra copiar sozinho — o bloco está SELECIONADO: pressione Ctrl+C.', ok: false };
}
