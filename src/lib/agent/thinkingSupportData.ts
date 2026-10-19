/**
 * GalaxyCut AI — [t21] Override manual de suporte de thinking (dados versionados).
 *
 * docs/thinking-support.json é a tabela de manutenção (mesma gramática do
 * prices.json da t16): um humano edita, commita, e o bundle a aplica por
 * cima dos defaults de código da spec §3. Este módulo existe para o app
 * inteiro (llmClient incluído) ver os overrides sem depender de UI.
 *
 * O verify (scripts/verify-thinking-levels.mjs) lê o MESMO JSON do disco e
 * re-executa a mesma aplicação — a tabela nunca é decorativa.
 */

import overrides from '../../../docs/thinking-support.json';
import { applyThinkingOverrides, ThinkingCapability } from './thinkingLevels';

// JSON importado vem SEM tipos literais → um cast único aqui, no ponto de
// entrada dos dados; a gramática de verdade é validada contra o mesmo
// arquivo pelo verify (C2), não por tipos.
applyThinkingOverrides(overrides as unknown as Record<string, Partial<ThinkingCapability>>);
