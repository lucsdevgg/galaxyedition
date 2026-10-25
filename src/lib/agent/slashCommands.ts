/**
 * GalaxyCut AI — Comandos de barra (/) do chat.
 * Digitando "/" o usuário vê todos os comandos disponíveis.
 */

export interface SlashCommand {
  cmd: string;
  title: string;
  desc: string;
  category: 'edição' | 'animação' | 'áudio' | 'sessão' | 'ajuda';
  /** Texto que entra no input ao selecionar (o agente interpreta). */
  insert?: string;
  /** Ação local direta (sem ir pro agente). */
  action?: 'list_skills' | 'open_skill_hub' | 'clear_chat' | 'grant_pasta' | 'revoke_pasta';
}

export const SLASH_COMMANDS: SlashCommand[] = [
  // Ajuda
  { cmd: '/help', title: 'Ajuda', desc: 'O que eu sei fazer e como me usar', category: 'ajuda' },
  { cmd: '/skills', title: 'Listar skills', desc: 'Mostra todas as skills que você pode usar', category: 'ajuda', action: 'list_skills' },
  { cmd: '/skill', title: 'Ativar skill', desc: 'Abre o hub de skills com o detalhe de uma skill (ex.: /skill hormozi-captions)', category: 'ajuda', action: 'open_skill_hub' },

  // Edição
  {
    cmd: '/cut',
    title: 'Corte de cenas',
    desc: 'Detecta cortes e planeja a decupagem',
    category: 'edição',
    insert: 'Analise os clipes da timeline e faça a decupagem: identifique os melhores takes e onde cortar.',
  },
  {
    cmd: '/silence',
    title: 'Remover silêncios',
    desc: 'Corta pausas mortas da fala',
    category: 'edição',
    insert: 'Remova os silêncios e pausas mortas da fala seguindo a skill silence-removal (threshold padrão -28 dBFS, margem 0.2s).',
  },
  {
    cmd: '/fillers',
    title: 'Remover vícios de fala',
    desc: 'Corta "éh", "tipo", repetições',
    category: 'edição',
    insert: 'Remova os vícios de fala (muletas, repetições, falsos inícios) seguindo a skill filler-removal.',
  },
  {
    cmd: '/punch',
    title: 'Punch-ins dinâmicos',
    desc: 'Zoom seco para ênfase nos momentos-chave',
    category: 'edição',
    insert: 'Aplique punch-ins dinâmicos nos momentos de ênfese seguindo a skill punch-in-dynamics (105-115%, corte seco).',
  },
  {
    cmd: '/broll',
    title: 'Inserir B-roll',
    desc: 'Cobre a fala com imagens ilustrativas',
    category: 'edição',
    insert: 'Planeje a inserção de B-roll seguindo a skill b-roll-insertion, com J-cuts e L-cuts.',
  },
  {
    cmd: '/subtitles',
    title: 'Legendas sincronizadas',
    desc: 'Word-by-word estilo Hormozi',
    category: 'edição',
    insert: 'Gere legendas sincronizadas palavra por palavra seguindo a skill hormozi-captions.',
  },

  // Animação
  {
    cmd: '/remotion',
    title: 'Motion graphic TSX',
    desc: 'Gera animação Remotion por código',
    category: 'animação',
    insert: 'Gere um motion graphic em código Remotion (TSX) seguindo as skills remotion-core-rules e interpolate-spring.',
  },
  {
    cmd: '/typography',
    title: 'Tipografia cinética',
    desc: 'Texto animado palavra por palavra',
    category: 'animação',
    insert: 'Crie tipografia cinética seguindo a skill remotion-kinetic-typography.',
  },
  {
    cmd: '/counter',
    title: 'Contador animado',
    desc: 'Número que sobe com easing',
    category: 'animação',
    insert: 'Crie um contador animado seguindo a skill remotion-animated-counter.',
  },
  {
    cmd: '/chart',
    title: 'Gráfico animado',
    desc: 'Barras/linhas com evolução',
    category: 'animação',
    insert: 'Crie um gráfico animado seguindo a skill remotion-animated-chart.',
  },
  {
    cmd: '/stinger',
    title: 'Stinger de logo',
    desc: 'Vinheta de abertura com spring',
    category: 'animação',
    insert: 'Crie um stinger de logo seguindo a skill remotion-logo-stinger.',
  },

  // Áudio
  {
    cmd: '/ducking',
    title: 'Auto-ducking',
    desc: 'Baixa a música sob a fala',
    category: 'áudio',
    insert: 'Configure o auto-ducking da música de fundo seguindo a skill audio-ducking-mix.',
  },
  {
    cmd: '/sfx',
    title: 'Efeitos sonoros',
    desc: 'Whoosh/pop nas transições',
    category: 'áudio',
    insert: 'Planeje a colocação de SFX seguindo a skill audio-ducking-mix (seção SFX).',
  },

  // Sessão
  {
    cmd: '/pasta',
    title: 'Pasta do agente',
    desc: 'Aponta a pasta do seu PC que o agente pode ver (lista/importa daqui, exporta pra galaxycut/)',
    category: 'sessão',
    action: 'grant_pasta',
  },
  {
    cmd: '/plan',
    title: 'Plano de edição',
    desc: 'Monta o plano antes de executar',
    category: 'sessão',
    insert: 'Monte um plano de edição por estágios (briefing, rough cut, polimento, finalização) antes de executar qualquer alteração.',
  },
  {
    cmd: '/snapshot',
    title: 'Snapshot da timeline',
    desc: 'Salva ponto de restauração',
    category: 'sessão',
    insert: 'Salve um snapshot da timeline atual.',
  },
  {
    cmd: '/export',
    title: 'Exportar',
    desc: 'Abre o hub de exportação',
    category: 'sessão',
    insert: 'Prepare a exportação final seguindo a skill export-checklist.',
  },
];

/** Filtra comandos por prefixo digitado (ex.: "/su"). */
export function filterSlashCommands(query: string): SlashCommand[] {
  const q = query.replace(/^\//, '').toLowerCase().trim();
  if (!q) return SLASH_COMMANDS;
  return SLASH_COMMANDS.filter(
    (c) =>
      c.cmd.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.desc.toLowerCase().includes(q)
  );
}
