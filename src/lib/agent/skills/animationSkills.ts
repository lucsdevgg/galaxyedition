/**
 * GalaxyCut AI — Skills de GERAÇÃO DE ANIMAÇÃO POR CÓDIGO (Remotion TSX).
 * Regras determinísticas frame a frame; proibido CSS transition/setInterval.
 */

import { SkillDefinition } from './types';

export const ANIMATION_SKILLS: SkillDefinition[] = [
  {
    id: 'remotion-core-rules',
    name: 'Regras nucleares do Remotion',
    category: 'animation',
    description:
      'Carregue SEMPRE que for escrever qualquer componente Remotion/TSX animado. Fundamento de animação determinística.',
    relatedTools: ['code_generate_motion_graphic', 'code_inject_to_timeline_track'],
    relatedSubAgentRole: 'motion_graphics_coder',
    instructions: `# Regras nucleares do Remotion (obrigatórias)

O componente é uma FUNÇÃO PURA de \`useCurrentFrame()\`: mesmo frame de entrada, mesma imagem de saída.

## PROIBIDO (quebra o render em paralelo)
- \`transition\` CSS, \`@keyframes\`, \`animation\` CSS
- \`setInterval\`, \`setTimeout\`, \`requestAnimationFrame\`
- \`Date.now()\`, \`Math.random()\` (use \`random(seed)\` do Remotion — determinístico por seed)
- animar com \`background-image\` ou \`mask-image\` (flickering)

## OBRIGATÓRIO
- \`fps\` SEMPRE de \`useVideoConfig().fps\` (nunca hardcode 30).
- Todo \`interpolate()\` temporal usa \`{ extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }\`.
- Assets de mídia usam \`<Video>\`, \`<OffthreadVideo>\`, \`<Audio>\`, \`<Img>\` (esperam o carregamento).
- Dados async: \`delayRender()\` + \`continueRender()\`.
- Fontes: carregue antes de medir texto (\`@remotion/google-fonts\` + esperar antes de \`fitText()\`).

## Estrutura padrão de componente
\`\`\`tsx
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

export const MinhaAnimacao: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const progress = spring({ frame, fps, config: { damping: 12 } });
  const opacity = interpolate(
    frame,
    [0, 20, durationInFrames - 20, durationInFrames],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );
  return <AbsoluteFill style={{ opacity }} />;
};
\`\`\``,
  },
  {
    id: 'remotion-interpolate-spring',
    name: 'interpolate() e spring()',
    category: 'animation',
    description:
      'Use para qualquer animação de valor/opacidade/escala/posição: spring para entradas físicas, interpolate para keyframes e easing.',
    relatedTools: ['code_generate_motion_graphic', 'code_inspect_animation_frame'],
    relatedSubAgentRole: 'motion_graphics_coder',
    instructions: `# interpolate() e spring()

## interpolate(input, inputRange, outputRange, options)
- Multi-keyframe numa linha: \`interpolate(frame, [0, 20, dur-20, dur], [0, 1, 1, 0])\` = fade in/out.
- **SEMPRE clamp** em ambos os lados (default \`extend\` continua crescendo — scale vira 2.0 no frame 40).
- Easing: \`Easing.bezier(0.8, 0.22, 0.96, 0.65)\`, \`Easing.in(Easing.cubic)\`, \`Easing.out(Easing.cubic)\`, \`Easing.inOut(Easing.quad)\`.
- Easing por segmento: array com \`inputRange.length - 1\` funções.
- \`Easing.step1\` para valores discretos (trocar strings, cursores).
- Cores: \`interpolateColors(frame, [0, 30], ['#fff', '#4d6bfe'])\`.

## spring({ frame, fps, config })
- Defaults: \`damping: 10, mass: 1, stiffness: 100\`. Sempre passe \`fps\` de \`useVideoConfig()\`.
- Sem bounce: \`damping\` alto (200) ou \`overshootClamping: true\`.
- \`delay: n\` atrasa N frames; \`durationInFrames\` estica para duração exata (útil para bater com beats); \`reverse\` inverte.
- **Padrão canônico**: interpole o VALOR do spring, não o frame:
\`\`\`ts
const driver = spring({ frame, fps, config: { damping: 12 } });
const marginLeft = interpolate(driver, [0, 1], [0, 200]);
\`\`\`

## Zoom / punch-in em código
Use \`output: 'perceptual-scale'\`: interpolação linear de scale NÃO é perceptualmente linear (área varia com scale²). Com perceptual-scale, 0.5 retorna sqrt(0.5).

## Transforms CSS como string (v4)
\`scale: interpolate(frame, [0, 30], ['1', '2 3'])\`, \`translate: ['0px 0px' → '100px 50px']\`, \`rotate: ['0deg' → '90deg']\` com \`outputType\` para validação.`,
  },
  {
    id: 'remotion-sequence-composition',
    name: 'Sequences e composição de cenas',
    category: 'animation',
    description:
      'Use para encadear cenas, stingers em etapas, tipografia em sequência ou transições entre gráficos.',
    relatedTools: ['code_generate_motion_graphic', 'code_inject_to_timeline_track'],
    relatedSubAgentRole: 'motion_graphics_coder',
    instructions: `# Sequences e composição

- \`<Sequence from={n} durationInFrames={m}>\` desloca o tempo: \`useCurrentFrame()\` DENTRO dela é relativo (0 no \`from\`).
- Encadeie cenas com \`<Series>\` (do pacote remotion) e transições com \`<TransitionSeries>\` (\`@remotion/transitions\`).
- Estrutura típica de stinger: entrada com spring (12-20 frames), corpo estável, saída com \`Easing.in(Easing.cubic)\`.
- \`posterize: n\` no interpolate quantiza a cada n frames — estética stepped (retrô, contadores em saltos).

## Exemplo: 3 palavras entrando em sequência
\`\`\`tsx
{['EDIÇÃO', 'COM', 'CÓDIGO'].map((word, i) => (
  <Sequence key={word} from={i * 8}>
    <Palavra texto={word} />
  </Sequence>
))}
\`\`\``,
  },
  {
    id: 'remotion-kinetic-typography',
    name: 'Tipografia cinética',
    category: 'animation',
    description:
      'Use quando animar títulos, frases com ênfase, aberturas, ou texto que dança com a música.',
    relatedTools: ['code_generate_kinetic_typography', 'code_inject_to_timeline_track'],
    relatedSubAgentRole: 'motion_graphics_coder',
    instructions: `# Tipografia cinética

- Cada palavra/palavra-chave numa \`<Sequence>\` própria com \`from\` no frame do beat.
- Entrada: spring com \`damping: 12-14, stiffness: 150-200, overshootClamping: true\` + escala 0.9 → 1.
- Opacity rápida: \`interpolate(frame, [0, 4], [0, 1], clamp)\` (pop em 2-4 frames @30fps).
- Legendas sincronizadas: \`@remotion/captions\` (parse SRT/WEBVTT com timestamps por palavra).
- NUNCA anime com keyframes CSS. Snap ou scale ≤ 105% — bounce excessivo amador.

## Calibração
Use o timing editor (remotion.dev/timing-editor) como referência mental: entradas de 8-15 frames, saídas de 6-12.`,
  },
  {
    id: 'remotion-animated-counter',
    name: 'Contadores animados',
    category: 'animation',
    description:
      'Use para números que sobem, estatísticas, placares, contagens de inscrições, views ou dinheiro.',
    relatedTools: ['code_generate_animated_chart', 'code_inject_to_timeline_track'],
    relatedSubAgentRole: 'motion_graphics_coder',
    instructions: `# Contador animado

\`\`\`tsx
const value = Math.round(
  interpolate(frame, [10, 60], [0, 12500], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  })
);
<span>{value.toLocaleString('pt-BR')}</span>
\`\`\`

- Odométrico (dígitos rolando): uma \`<Sequence>\` por dígito, cada uma com spring + \`translateY\` interpolado.
- Para saltos discretos (estética retro): \`posterize: 6\` no interpolate.`,
  },
  {
    id: 'remotion-animated-chart',
    name: 'Gráficos animados',
    category: 'animation',
    description:
      'Use para charts, barras comparativas, dados que crescem, rankings e infográficos.',
    relatedTools: ['code_generate_animated_chart', 'code_inject_to_timeline_track'],
    relatedSubAgentRole: 'motion_graphics_coder',
    instructions: `# Gráficos animados

- Barras: altura/width com \`interpolate(frame, [start, start+30], [0, target], Easing.out(Easing.cubic))\` + clamp; \`delay\` em cascata (cada barra +4 frames).
- Linhas: desenhe o path com \`@remotion/paths\` → \`evolvePath(progress, pathD)\` — cresce progressivamente.
- Formas base: \`@remotion/shapes\`. Rastros de movimento: \`@remotion/motion-blur\`. Wiggle orgânico: \`@remotion/noise\` (noise2d com seed).
- Eixo/labels entram ANTES dos dados (legibilidade primeiro), com fade de 10 frames.
- Destaque o dado vencedor por último + hold de 20 frames.`,
  },
  {
    id: 'remotion-route-map',
    name: 'Mapa de rota animado',
    category: 'animation',
    description:
      'Use para viagens, rotas, entregas, percursos no mapa com ponto viajando.',
    relatedTools: ['code_generate_map_route', 'code_inject_to_timeline_track'],
    relatedSubAgentRole: 'motion_graphics_coder',
    instructions: `# Mapa de rota

- Desenho progressivo do trajeto: \`@remotion/paths\` → \`evolvePath(progress, pathD)\`.
- Progresso: \`interpolate(frame, [20, dur-20], [0, 1], clamp)\`.
- Ponto viajante: \`getPointAtLength\` do SVG path no mesmo progresso; marker com leve spring de pulso.
- Marcadores A/B entram com spring + zoom 0.9→1 no frame 10/20.
- Rótulos de cidade: fade de 8 frames após o ponto passar.`,
  },
  {
    id: 'remotion-logo-stinger',
    name: 'Stinger de logo',
    category: 'animation',
    description:
      'Use para vinhetas de abertura, logo animado, stinger de canal, encerramento.',
    relatedTools: ['code_generate_motion_graphic', 'code_inject_to_timeline_track'],
    relatedSubAgentRole: 'motion_graphics_coder',
    instructions: `# Stinger de logo

- Entrada: spring \`damping: 12-14, stiffness: 150-200, overshootClamping: true\` (0.85 → 1.0 escala).
- Glow sutil: \`drop-shadow\` interpolado (sem exagero — halo leve 0 → 12px).
- Saída: \`Easing.in(Easing.cubic)\` em 10-15 frames.
- Impacto sonoro: \`<Audio startFrame={n}\` alinhado ao "hit" visual exato.
- Duração total típica: 30-60 frames @30fps (1-2 s).`,
  },
  {
    id: 'cinema-arsenal',
    name: 'Arsenal cinema (r16) — os 15 blocos por nome',
    category: 'animation',
    description:
      'Catálogo cinema r16 COMPLETO com o spec textual que o parser entende. Use quando pedirem cara de cinema: overlays sociais (comentário, follow, card de música, print de post), flare anamórfico, liquid glass, whip pan, dolly zoom, freeze no beat ou transição de impacto.',
    relatedTools: ['code_generate_kinetic_typography', 'code_inject_to_timeline_track', 'timeline_apply_transition'],
    relatedSubAgentRole: 'motion_graphics_coder',
    instructions: `# Arsenal cinema (r16) — 15 blocos com nome e spec

O catálogo cinema da casa (rodada 16, prior art HyperFrames/HeyGen Apache-2.0 — ver NOTICE.md na raiz do repo): **7 overlays** de motion (codeLayer, template textual) + **8 transições/câmera** (timeline_apply_transition). Todos determinísticos — função pura de (spec, t); a prévia e o export desenham pela MESMA função.

## Os 7 overlays (animation_style no spec do codeLayer)

| Nome | O que faz | Quando |
|---|---|---|
| \`cinema_lower\` | lower-third de cinema: barra dourada entra power3.out + shine varrendo | nome/título/crédito |
| \`comment_card\` | card de comentário: avatar back.out + reveal caractere a caractere + likes count-up | shorts de reação |
| \`follow_cta\` | botão follow: PRESSIONA 0.92 → solta elastic.out → FOLLOW vira FOLLOWING | CTA de followers |
| \`music_card\` | card de música: stagger + respiração 1.015 + progresso mm:ss + nota ♪ | shorts de música/podcast |
| \`post_card\` | print de post: card claro + selo verificado + likes count-up | shorts de opinião |
| \`anamorphic_flare\` | flare horizontal: 7 elementos Lissajous + bloom radial + streaks | o look cinema barato |
| \`liquid_glass\` | vidro vivo: frost em camadas + specular vagueando + edges ciano/rosa | estética iOS do momento |

Spec textual que o parser entende (hints da tool ou objeto no TSX):
\`\`\`js
{ animation_style: "comment_card", headline: "@viewer: é REAL", countTo: 12400, intensity: 1.2, easing: "elastic", direction: "up" }
\`\`\`
A física herdada diriga tudo: \`intensity\` (0.25-2), \`easing\` (linear|cubic|elastic|back|expo), \`direction\` (up|down|left|right), \`countTo\` (número do count-up), \`prefix\`/\`suffix\`, \`decimals\`. Zero spec novo — os 7 são só coreografia nova na MESMA física.

## As 8 transições/câmera (timeline_apply_transition, kind=transition)

| Nome | O que faz | Quando |
|---|---|---|
| \`whipPan\` | corrida de câmera: as duas camadas correm 1,5× a largura com smear de 8 fatias | troca de cena enérgica |
| \`dollyZoom\` | Vertigo: o fundo escala até 1,45× enquanto o sujeito fica INVARIANTE | revelação/impacto |
| \`beatFreezeCut\` | ramp → freeze com flash de exposição → hard cut com punch | corte no beat da música |
| \`dissolveFilm\` | dissolve com textura: revelação por dither (pixelação progressiva) | passagem de tempo suave com cara de filme |
| \`pushUp\` | shove: o anterior sai INTEIRO por cima, o novo entra com overshoot | troca vertical de ritmo |
| \`radial\` | círculo que cresce do centro até cobrir os cantos | revelação de produto |
| \`scalePunch\` | blow-up: o anterior explode até 2,5× com blur saindo | acento forte |
| \`blurCross\` | os dois lados borram em direções opostas (1,08/0,92) | passagem onírica |

Uso: \`timeline_apply_transition { clip_id, kind: "transition", transition: "whipPan", duration: 0.5 }\` — a duração típica é 0.4-0.8s (whipPan e beatFreezeCut pedem ~0.6s pra respirar).

## A régua de direção

- Overlays e transições COMBINAM: \`beatFreezeCut\` num corte de beat + \`comment_card\` por cima é a gramática de short de reação.
- O catálogo total é 23 templates de motion + 18 transições — os nomes acima são os 15 de cinema; os outros continuam válidos.
- Duração×conclusão: transição rápida (≤0.5s) segura o pacing 1-3s da régua de mercado (skill shorts-regua-de-mercado).`,
  },
];
