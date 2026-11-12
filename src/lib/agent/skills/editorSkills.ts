/**
 * GalaxyCut AI — Skills de EDIÇÃO DE VÍDEO.
 * Defaults numéricos da indústria (auto-editor, prática YouTube, LUFS de plataforma).
 */

import { SkillDefinition } from './types';

export const EDITOR_SKILLS: SkillDefinition[] = [
  {
    id: 'silence-removal',
    name: 'Remoção de silêncios',
    category: 'editing',
    description:
      'Use quando o usuário pedir para cortar pausas, silêncios, "deixar mais dinâmico", remover mortos ou acelerar o corte.',
    relatedTools: ['timeline_remove_silences', 'timeline_split_clip'],
    instructions: `# Remoção de silêncios

## Defaults (referência auto-editor)
- Threshold de áudio: **-28 dBFS** (padrão). Menos agressivo: -19 dB. Mais agressivo: -12 a -7 dB (use com aviso).
- Duração mínima de pausa para cortar: **0.35 s** (below this, natural breathing).
- Margem/padding: **0.2 s antes e depois** de cada trecho ativo (evita cortar a primeira sílaba).
- Não crie clipes menores que **~5 frames (0.17 s)** — piscam sem serem lidos.

## Procedimento
1. Confirme com o usuário o nível de agressividade (leve / padrão / agressivo) se não estiver claro.
2. Chame \`timeline_remove_silences\` com threshold_db e min_silence_duration adequados.
3. Se o vídeo for de gameplay/música (sem fala), considere detecção por motion em vez de áudio.
4. Após cortar, salve um snapshot (\`memory_save_timeline_snapshot\`) e registre a decisão no worklog.
5. Em vez de só cortar, você pode acelerar trechos calmos para 1.5x — pergunte se preferir esse estilo.

## Erros comuns
- Não remover pausas dramáticas intencionais (stand-up, storytelling). Pergunte quando houver dúvida.
- Não encadear dois cortes adjacentes sem margem: soma das margens cria gap mínimo de 0.4 s.`,
  },
  {
    id: 'filler-removal',
    name: 'Remoção de vícios de fala',
    category: 'editing',
    description:
      'Use quando remover "éh", "tipo", "então", "né", muletas, gaguejos ou tomadas erradas.',
    relatedTools: ['timeline_remove_fillers', 'timeline_split_clip'],
    instructions: `# Remoção de vícios de fala (fillers)

## Procedimento
1. Exija transcrição palavra por palavra (\`subtitle_generate_word_sync\` ou sub-agente audio_transcriber).
2. Marque ocorrências de: muletas isoladas, repetições de palavra, falsos inícios de frase, respirações audíveis.
3. Remova com \`timeline_remove_fillers\` — sempre com padding de 60-100 ms para não cortar consoantes.
4. Nunca remova muletas usadas com propósito cômico ou ênfase — em dúvida, pergunte.

## Regra de ouro
Se o corte deixar a frase gramaticalmente estranha no áudio (salto perceptível), prefira um micro crossfade de 30-50 ms entre os lados do corte.`,
  },
  {
    id: 'punch-in-dynamics',
    name: 'Punch-ins e zoom dinâmico',
    category: 'editing',
    description:
      'Use quando o usuário pedir zoom dinâmico, punch-in, "dar vida ao talking head", ênfase em momentos-chave.',
    relatedTools: ['visual_apply_punch_in', 'timeline_apply_speed_ramping'],
    instructions: `# Punch-ins e zoom dinâmico

## Defaults
- Escala do punch: **105% a 115%** (mais que isso vira distorceu).
- Corte SECO: punch-in aplica com corte no frame, sem transição animada (prática MrBeast/Hormozi).
- Frequência: 1 punch a cada **15-30 s** em talking heads; em vídeos de retenção alta, a cada troca de ideia.
- Sempre re-enquadre o foco (rosto/objeto) quando o vídeo for vertical.

## Procedimento
1. Identifique momentos de ênfase (mudança de tópico, número importante, reação).
2. Aplique \`visual_apply_punch_in\` no timestamp exato, alternando entre 2 níveis de zoom (ex.: 100% ↔ 108%) para criar ritmo.
3. Se o usuário pedir punch animado, use a skill de animação (interpolate com perceptual-scale) em vez de corte seco.
4. Registre cada punch no worklog com o motivo editorial.`,
  },
  {
    id: 'b-roll-insertion',
    name: 'Inserção de B-roll',
    category: 'editing',
    description:
      'Use quando cobrir a fala com imagens, inserir b-roll, stock, ilustrações ou capturas de tela.',
    relatedTools: ['visual_insert_broll', 'media_search_stock_assets', 'media_import_local_folder'],
    instructions: `# Inserção de B-roll

## Princípios
- B-roll entra **no meio da palavra** que ele ilustra (não exatamente na virada da frase).
- Duração típica: 2-4 s por tomada; corte antes de o espectador se cansar.
- Mantenha o áudio da fala contínuo — só o vídeo troca.

## Procedimento
1. Busque assets com \`media_search_stock_assets\` ou importe com \`media_import_local_folder\`.
2. Insira em track acima da fala com \`visual_insert_broll\`.
3. Prefira J-cut/L-cut nas transições (áudio da próxima/actual cena antecipa 0.5-1.5 s).
4. Considere um leve zoom (102-105%) em b-roll estático (fotos/screenshots) para não parecer slide.

## Erros comuns
- B-roll que esconde a boca quando há legenda queimada embaixo.
- Assets com proporção errada: sempre cubra o frame (scale-to-cover, não contain).`,
  },
  {
    id: 'hormozi-captions',
    name: 'Legendas word-by-word estilo Hormozi',
    category: 'editing',
    description:
      'Use quando o usuário pedir legendas virais, estilo Hormozi/MrBeast, destaque palavra por palavra, legendas para Shorts/TikTok/Reels.',
    relatedTools: ['subtitle_generate_word_sync', 'subtitle_apply_preset', 'subtitle_highlight_keywords'],
    instructions: `# Legendas word-by-word (estilo Hormozi)

## Especificação (canvas 1080x1920)
- Fonte: **Montserrat Black (900)**, Anton ou Bebas Neue — ALL CAPS.
- Tamanho: **80-120 px** (10-15% da altura do frame).
- Stroke: preto #000000, **8-12 px** (abaixo de weight 700 a fonte não suporta stroke).
- Fill padrão: branco #FFFFFF. Highlight: amarelo **#FFD93D** (faixa #FFD400-#FFEE33); verde #39FF14 como alternativa.
- **1-3 palavras por tela** (4+ vira parede de leitura). Destaque exatamente 1 palavra-chave por beat (substantivo/verbo).
- Timing: 200-500 ms por palavra, sincronizado ao pico do waveform.
- Posição Y: **60-70% do topo** (1150-1350 px) — nunca sobre a boca.
  - Safe zones: TikTok Y≈60% (UI ocupa ~20% inferior), Reels 62-65%, Shorts pode ir mais baixo (~9% da altura acima da base).
- Animação: snap instantâneo ou scale-up de no máximo 105%. **Sem bounce, sem zoom, sem spin.**
- Letter-spacing: 0 a -2%.

## Quando NÃO usar
- YouTube horizontal long-form: prefira estilo subtítulo clássico (menor, bottom-aligned, sem highlight).
- Vídeo com fala em off dublada — sincronize com a dublagem, não com a transcrição original.

## Procedimento
1. Transcreva com \`subtitle_generate_word_sync\` (word-level timestamps).
2. Agrupe 1-3 palavras por beat; escolha a palavra de destaque.
3. Aplique o preset com \`subtitle_apply_preset\` e marque highlights com \`subtitle_highlight_keywords\`.
4. Legendas são OPCIONAIS: se o usuário não pediu ou o estilo não pede (vlog cinematográfico, drama), não gere.`,
  },
  {
    id: 'jcut-lcut',
    name: 'J-cuts e L-cuts',
    category: 'editing',
    description:
      'Use em toda troca de cena ou tópico para dar fluidez; o usuário pode pedir "transições suaves", "fluxo profissional".',
    relatedTools: ['timeline_split_clip', 'timeline_reorder_clips'],
    instructions: `# J-cuts e L-cuts

- **J-cut**: o áudio da cena seguinte entra **0.5-1.5 s antes** do corte de vídeo.
- **L-cut**: o áudio da cena atual estende **0.5-1.5 s sobre** a próxima cena.
- Aplique em TODA troca de cena/tópico de talking head. É o que separa edição amadora de profissional.
- Combine com cutting on action: corte no MEIO do gesto (não antes/depois).

## Procedimento
1. Solte o clipe de vídeo na posição, desloque o áudio com \`timeline_split_clip\` + \`timeline_reorder_clips\`.
2. Crossfade de áudio de 100-300 ms para evitar cliques.`,
  },
  {
    id: 'retention-pacing',
    name: 'Ritmo e retenção',
    category: 'editing',
    description:
      'Use quando planejar o corte geral, retenção, hook, "segurar o espectador", ou antes de vídeos longos de YouTube.',
    relatedTools: ['timeline_apply_pacing_curve', 'timeline_apply_speed_ramping'],
    instructions: `# Ritmo e retenção (YouTube)

- **Hook nos primeiros 3 segundos** decide a retenção. Comece no meio da ação, sem intro/logo.
- Atenção média por clipe vertical: **~8 s**. Em long-form, varie o estímulo a cada 5-15 s (b-roll, punch, gráfico, som).
- Curva de ritmo: acelere na introdução, respire no desenvolvimento, acelere no desfecho.
- Nunca deixe mais de 3 s de tela estática sem propósito.
- Remova redundância: se o usuário disse duas vezes a mesma ideia, corte a mais fraca.

## Procedimento
1. Leia a transcrição e marque os picos de conteúdo (promessas, números, reações).
2. Defina o alvo com \`timeline_apply_pacing_curve\` — ela RETIMA as tomadas (acelera até a média alvo, com teto por preset) e NÃO cria cortes novos (cuts_created=0). O retorno diz a média antes/depois.
3. Se o retorno acusar residual (o teto do preset impediu o alvo), o caminho é CORTAR conteúdo (\`timeline_remove_silences\`/\`timeline_remove_fillers\`) ou inserir b-roll — velocidade sozinha não descarta material.
4. Acelere trechos expositivos para 1.2-1.5x com \`timeline_apply_speed_ramping\` quando o usuário aprovar.`,
  },
  {
    id: 'grammar-de-efeitos',
    name: 'Gramática de efeitos, transições e legendas',
    category: 'editing',
    description:
      'Use quando aplicar efeitos visuais (visual_apply_effect), transições/animações de entrada (timeline_apply_transition) ou presets de legenda (subtitle_apply_preset) — ensina QUANDO usar cada um e quando NÃO usar.',
    relatedTools: ['visual_apply_effect', 'timeline_apply_transition', 'subtitle_apply_preset', 'subtitle_generate_word_sync'],
    instructions: `# Gramática de efeitos, transições e legendas

## A regra que decide tudo
Efeito existe pra servir à narrativa, nunca porque existe. Se você não
consegue dizer em uma frase POR QUE este efeito entra neste segundo, ele
não entra. Limpo > barulho: um vídeo inteiro sem efeito nenhum ganha de
um vídeo com efeito em tudo.

## Moderação medida
- **1-2 efeitos por clipe**, no máximo — a tool avisa no resultado quando passa disso.
- UMA família de efeito "assina" o vídeo (ex.: filmGrain como textura da
  obra inteira); os outros entram como pontuais, em janelas curtas.
- Transição padrão é **corte seco**. Transição visível é evento: troca de
  capítulo, virada de energia, passagem de tempo — não enfeite entre dois
  cortes do mesmo assunto.
- Legendas: 1-3 palavras por tela, preset escolhido pelo TOM do vídeo
  (hormozi/amarelo p/ retenção; cinema-box/minimal p/ sobriedade; seca
  quando o usuário não pediu estilo). Criar legendas exige segments
  [{text, start, end}] — os tempos vêm do word-sync/transcrição.

## Mapa efeito→uso (os 25 do catálogo REAL)
- **shake** — impacto/beat: informação que soca, drop da música, reação.
  intensity até 1.2 em rosto falando; 1.5+ só em ação bruta.
- **glitch** — energia/troca: tecnologia, hacker, quebra de realidade. Em beat.
- **chromatic** — pico sonoro pontual; janela curta (0.3-0.8s).
- **flash** — batida/clímax; intensity <= 1 e janela curta (fotosensibilidade).
- **radialBlur** — entrada explosiva de tema novo.
- **wave** — sonho, calor, líquido; enjoa se demorar.
- **vhs** — flashback, memória, gravação antiga.
- **filmGrain** — textura cinematográfica; 0.5-1 no clipe INTEIRO é assinatura, não pontual.
- **matrix** — hacker/código. **pixelate** — censura, charge, 8-bit.
- **glow** — emoção suave, aura. **lightLeak** — amanhecer, nostalgia boa.
- **vignette** — foco dramático; casa com noir. **invert** — pesadelo/choque, janela curta.
- **tealOrange** — blockbuster: sombras frias, pele quente; base de longa.
- **cyberpunk** — noite neon futurista. **goldenHour** — tom quente, saudade boa.
- **noir** — P&B dramático: declaração de tom, aplique no bloco inteiro.
- **duotone** — identidade de marca. **neonEdge** — visão raio-x, tech.
- **mirror** — videoclipe, hipnose. **tiltShift** — miniatura/brinquedo.
- **fisheye** — GoPro, esporte, comédia. **thermal** — militar, gadget.
- **emboss** — raro: estética metálica.

## Transições (9 de junção) e animações de entrada (17)
- **dissolve** — suave/emocional entre cenas. **fade** — passagem de tempo, fim de bloco.
- **slideLeft/slideRight** — troca de tópico com energia. **wipeLeft/wipeRight** — revelação, "próximo capítulo".
- **zoom** — chegada inesperada de energia. **flash** — clímax, virada musical.
- **blurIn** — despertar, memória voltando.
- Animação de entrada (zoomIn/popIn/spinIn/typewriter/...) é para TEXTOS,
  títulos, números e stickers — não para corte de fala contínua.
- Primeiro clipe da trilha não tem junção: use kind="entrance_animation".

## Quando NÃO aplicar
- Talking head que pede autoridade: nenhum efeito (no máx. vignette leve).
- Entrevista/depoimento: zero shake/glitch.
- Efeito em TODOS os clipes = mesmo que nenhum: o olho satura e o motivo morre.
- Transição visível no meio da mesma frase cortada: corte seco é melhor.

## Mapa categoria→efeito (pro sub-agente de roteiro sugerir)
- impacto/beat → shake, radialBlur, flash
- tecnologia/hacker → glitch, matrix, neonEdge, cyberpunk
- memória/nostalgia → vhs, filmGrain, goldenHour, lightLeak
- emoção/suave → glow, dissolve, goldenHour
- drama/noir → noir, vignette, invert (pontual)
- futurismo/noturno → cyberpunk, thermal, fisheye

## Camada visual (grão adaptado da skill design de Luke)
- **DE-SLOP antes de aplicar**: audite o plano — cada efeito tem que passar
  no teste do motivo ("por que ESTE efeito em ESTE segundo?"). O vídeo tem
  que ler como EDITADO, não como gerado: escolha traça, default não.
- **STUDY quando houver referência**: o usuário cita um vídeo? Extraia o
  DNA (família de efeito, pacing, grading) e replique o GRÃO, não o
  efeito isolado.
- **Tropes proibidos (versão edição)**: efeito porque existe; efeito em
  tudo; shake em fala; glitch sem motivo; 3+ transições visíveis seguidas;
  tealOrange em tudo porque "é de cinema"; neon em vídeo corporativo;
  preset de legenda genérico em vídeo com identidade própria.
- **Paleta consciente**: efeito de cor (tealOrange, goldenHour, cyberpunk,
  duotone) define a PALETA do vídeo — escolha UMA e mantenha do hook ao
  final. Retenção vem de contraste no momento certo, não de saturação alta.

*Camada visual derivada da skill "design" de Lucas Gabriel (MIT,
github.com/lucasgabrieldevgg/design) — modos DE-SLOP/STUDY, dials e
matriz de tropes, traduzidos de UI para estética de vídeo.*`,
  },
  {
    id: 'export-checklist',
    name: 'Checklist de exportação',
    category: 'workflow',
    description:
      'Use antes de exportar ou quando o usuário pedir para renderizar, salvar o vídeo ou "finalizar".',
    relatedTools: ['timeline_audit_visual', 'session_finish_and_render', 'memory_save_timeline_snapshot'],
    instructions: `# Checklist de exportação

Antes de chamar \`session_finish_and_render\`:
1. Confirme formato (resolução, proporção, fps, codec) com o usuário — nunca presuma.
2. Rode \`timeline_audit_visual\` e LEIA o relatório (data.findings): 8 checks pré-export com severidade, clipe, segundo e correção sugerida. Erros = corriga ANTES (texto cortado, legenda fora do canvas/sobreposta, contraste baixo, cena vazia, vídeo mudado sob narração, dessincronia, clipping). O relatório não corrige — quem muta são as tools de edição; re-audite depois de corrigir.
3. Verifique se não há clipes órfãos/gaps não intencionais na timeline (o check a5 do audit acusa, mas o olho humano confirma).
4. Confirme loudness alvo (YouTube: **-14 LUFS** integrado; plataformas só ABAIXAM, nunca sobem).
5. Salve snapshot final (\`memory_save_timeline_snapshot\`).
6. Exporte um trecho de 5-10 s de teste quando a edição for longa (valida codec/legenda antes do render completo).`,
  },
];
