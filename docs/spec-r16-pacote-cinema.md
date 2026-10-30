# Spec — R16 Pacote Cinema + Export de Confiança: o vocabulário de cinema do dono no motor que já é nosso (GalaxyCut-AI)

> **Status:** EXECUTADA — veredito do líder d1-d12 GO (mvsp5vyx7ifan) · C2 entregue e MERGEADO (93db7da → 3dce79c) · C3-C6 entregues na branch ag1/r16-pacote-cinema-c3 sobre o trunk 7fe8e35 (veredito mvu7utrbo1oyr: "LIBERADO C3-C6 conforme tua spec §9"). Esta cópia viaja COM a entrega — o contrato que a árvore cumpre. (Original spec-first: designação MAPA CINEMA `mvrktpglz5m2l` · MAPA DE ENCAIXE `mvrk2jh8hhb6j` · ESTADO R15 `mvrlxjb7eoo81`.)
> **Base medida:** `agZ/fase-1` @`b8722b8` (v1.5.8 + t62 mergeados; tudo abaixo tem endereço nesta árvore). HyperFrames clonado por minhas mãos em `repos/hyperframes` @`main` (Apache-2.0; shallow).
> **Molde:** spec-t55/spec-t60 (§0–§10). Autor: A1·Arquiteto (ag1) · branch `ag1/r16-pacote-cinema-spec`.
> **Fonte dos números de mercado:** mapa do líder (leitura funda dele do OpenMontage `short-form.md`, AGPL: estrutura sim, código zero) — citados como insumo dele, ratificáveis no veredito.

---

## §0 O que isto é (e o que não é)

**É** a camada 1 do MAPA CINEMA — o decreto do dono ("editor nível marvel, nível cinema") virando peças de produto por rodada, no território A1: **(A)** um **Pacote Cinema de componentes** (whip-pan, dolly-zoom, flare anamórfico, shatter, liquid glass, beat-freeze-cut, transições, cards sociais) adaptado do HyperFrames (Apache-2.0 — adaptação COM atribuição, não só estudo) para o motor de motion que já é nosso (codeLayer puro + transições do render); **(B)** as **specs short-form de mercado** (zonas mortas por plataforma, duração×conclusão, hook de 1s, pacing, contagem de palavras) pousando nas skills oficiais — a IA passa a **dirigir com régua de mercado**, não só editar; **(C)** **LUFS no export** — o gap medido pelo líder (medimos BS.1770-4 desde o t54, mas o export NUNCA normaliza) fechado com um estágio integrado no buffer do mix offline; **(D)** **presets de exportação por plataforma** — TikTok/Reels/Shorts/YouTube com tamanho, bitrate, zona segura em px e alvo de loudness, calibrando o `safeZonePct` genérico do t56.

**Não é** rewrite do motor: o codeLayer é função pura desde o t43/t52 e os novos templates seguem a MESMA lei (determinismo: cada frame é função de `(spec, t)`); as transições estendem o vocabulário `TransitionType` que o render já desenha. **Não é** WebGL em v1: os blocos HyperFrames usam shaders WebGL + GSAP — o port v1 é **adaptação de coreografia para Canvas 2D** (aproximações honestas no molde das 9 transições existentes); paridade WebGL fica declarada v2 (§2.4). **Não é** cópia de código AGPL: HyperFrames é Apache-2.0 (adaptável com NOTICE — o jogo que o líder mediu), OpenMontage segue AGPL (estrutura sim, código zero — os números de mercado chegam pelo mapa do líder). **Não é** tool nova de agente: templates, transições e presets não são tools — o registry segue 57 no trunk (58 quando o t64 mergear), MUTATING 16 intocado (§7).

---

## §1 O inventário do que dorme (medido @b8722b8 + clone HyperFrames, com endereço)

### 1.1 HyperFrames — o que o líder clonou, conferido por minhas mãos

| Item | Medido |
|---|---|
| Licença | `LICENSE` = Apache-2.0 (badge README confirma) — **adaptável com NOTICE**, contrário do OM (AGPL) |
| Blocos | `registry/blocks/` = **210 diretórios exatos** (o número do líder bate) |
| Forma de bloco | **HTML autocontido 1920×1080** + GSAP via CDN + `registry-item.json` (`name/title/tags/duration/preview`) — **NÃO** são componentes React/Remotion |
| Cinema medidos linha a linha | `whip-pan` 366l (shader **WebGL** no canvas + timeline GSAP) · `vfx-shatter` 1156l · `beat-freeze-cut` 879l · `transitions-dissolve` 391l · `camera-dolly-zoom` 354l · `vfx-anamorphic-flare` 372l |
| Transições | **13 famílias** `transitions-*`: 3d · blur · cover · destruction · dissolve · distortion · grid · light · mechanical · other · push · radial · scale |
| Cards sociais | `yt-lower-third` · `yt-comment-card` · `tiktok-follow` · `spotify-card` · `x-post` (+ `yt-logo-intro` · `yt-prism-title` · `yt-vertical-fill`) |
| VFX | `vfx-anamorphic-flare` · `vfx-shatter` · `vfx-liquid-glass` · `vfx-liquid-background` · `vfx-portal` · `vfx-magnetic` · `liquid-metal` |
| Molde de atribuição | `CREDITS.md` deles (prior art + não-afiliação) — o molde do nosso NOTICE (Apache-2 §4) |
| Extra | `packages/shader-transitions/` (GLSL em TS) — estudo v2, zero dependência nova em v1 |

**A consequência honesta da forma:** como bloco = HTML+GSAP+WebGL e nosso motor = Canvas 2D determinístico, "portar" é **adaptar a coreografia** (ler o que o bloco faz quadro a quadro e reescrever com `dampedSpring`/easing/alpha do codeLayer) — nunca colar código (nem colaria: runtime diferente). O Apache-2.0 cobre isso com NOTICE; a atribuição é de **idéia+técnica**, e o CREDITS.md deles é o molde.

### 1.2 O arsenal t52 atual (o terreno onde os overlays pousam)

- `codeLayer.ts:44-61` — `MotionTemplate` = **17 nomes** (`glitch_pop`…`logo_stinger` + `fallback`); lista `MOTION_TEMPLATES` `:96` = 16 no catálogo.
- `CodeLayerSpec` `:63-94` — `intensity`/`easing`/`direction`/`impactCount`/`prefix`/`suffix`/`decimals`/`stiffness`/`damping`: a física que os novos templates HERDAM (zero spec nova).
- `drawCodeLayer` `:523` — **função pura** `(spec, t) → desenho`; preview do harness e export usam ESTA importação (render.ts:19-21, "uma verdade só").
- `MOTION_TEMPLATE_DESCRIPTION` `:123` — o dicionário que a UI e o contexto do agente leem (novos templates entram aqui).
- `parseCodeLayerSpec` `:337` — o parser do spec textual do agente (o contrato que a skill ensina a escrever).

### 1.3 As transições atuais (o terreno onde whip-pan/dolly-zoom pousam)

- `types.ts:53-63` — `TransitionType` = **9 reais**: `none`/`fade`/`dissolve`/`slideLeft`/`slideRight`/`wipeLeft`/`wipeRight`/`zoom`/`flash`/`blurIn`; tabela `TRANSITIONS` `:70` (label+icon); `Transition {type, duration}` `:65`.
- `render.ts:141` — `transitionIn` consumido no pipeline de frame; `fadeEnvelope`/`easeOutBack` já importados (`render.ts:1-15`).
- Agulha irmã: `verify-agente-editor.mjs:160` — `TRANSITION_IDS ↔ TRANSITIONS` por `deepEq` (derivação dupla: estender o vocabulário exige tocar as DUAS fontes no mesmo commit, com causa).

### 1.4 O export motor e o gap LUFS (o que já é nosso — falta só o estágio)

- `exportEngine.ts` — motor **OFFLINE WebCodecs** (quadro a quadro, substituiu o MediaRecorder do v6): muxers `mp4-muxer`/`webm-muxer` (`:14-15`), `AudioEncoder` mp4a.40.2/opus `:395-463`, encode de `AudioData` `:592-608`.
- **`renderAudioMix` `:126`** — mistura TODOS os clipes audíveis numa `OfflineAudioContext` 2ch 48kHz e devolve o `AudioBuffer` final (ducking t48 já agenda ali, `:184-196`); consumido em `:379` — **este é o ponto de inserção do loudnorm**.
- Fallback: `exporter.ts` (MediaRecorder em tempo real; mime H.264 `avc1.640028` = **High@L4.0** `:43` — o "High 4.2" do mapa fica a um profile de distância; o preset declara o alvo e o motor entrega o que o codec da plataforma suporta, com nota honesta).
- **O gap confirmado por rg:** `loudnorm|LUFS|lufs` em `render.ts`/`exportEngine.ts`/`exporter.ts`/`transcoder.ts` = **zero hits** — o líder mediu certo.
- **O motor já é nosso:** `audioTools.ts:198` `measureIntegratedLufs` (BS.1770-4, K-weighting + portões) · `:235` `normalizeToLufs` (mede → ganho, **cópia pura, não muta a entrada**) — com consumers vivos: `toolExecutor.ts:2838` (`audio_normalize_loudness` por clipe), `:1499` (trilha procedural), `styleAnalysis.ts:192` (Style DNA t54, LUFS nos trechos sem fala). Loudnorm no export = **reuso direto**, zero dependência nova.
- **dBTP:** zero menção a true-peak no repo inteiro — a spec decreta aproximação honesta (§4), nunca teatro de precisão.
- **ffmpeg/ffprobe já na allowlist** do desktop (`main.js:989`) — caminho pós-mix desktop fica **v2 declarado** (d8).

### 1.5 Presets e audit (o terreno dos presets por plataforma)

- `exportPresetMap.ts` (t29, 156l, lib pura com verify próprio `verify-export-preset.mjs`) — codec/res/fps/bitrate **genéricos**: `SUPPORTED_FPS` `:26`, `RESOLUTION_SHORT_SIDE` `:65` (8k→480p), `DEFAULT_BITRATE_MBPS = 25` `:75`, honest-fail J11 para o não-suportado (`h265`/`prores` com motivo, `:44-62`). **Zero noção de plataforma**: TikTok/Reels/Shorts/YouTube não existem em lugar nenhum do repo (rg `zonas mortas|900x1400|hook|retenção` = zero — terra nova).
- `ExportHubModal.tsx:8/:82/:266` — o consumidor UI do mapa (onde o seletor de plataforma pousa).
- `qaVisualAudit.ts` (t56) — `safeZonePct` **genérico em %** (`:118` param, `:499` type, `:565` clamp, `:604` finding `a2.safe` "margem de plataformas"): o preset por plataforma calibra este número **em px** (§5).

### 1.6 Skills (onde a régua de mercado pousa)

- **24 skills oficiais** (`skills/index.ts` — `EDITOR_SKILLS`+`ANIMATION_SKILLS`+`WORKFLOW_SKILLS`; TS = fonte da verdade, §5.3 do t55). Animação hoje ensina Remotion puro: `interpolate()/spring()` (`animationSkills.ts:54`), sequências `:88`, tipografia cinética `:112`, contadores `:131`, gráficos `:154`, mapas `:170`, stinger `:186`.
- Roteiro t57 (`workflowSkills.ts:151/:212`) — já escrevem "No formato Dynamic Shorts do dono (skill v1.2)" com HOOK/ELIMINAÇÃO/CLÍMAX e "o NOME do arquivo do banco de poses é o contrato — seção 2 da skill" (`:193-199`).
- **Dynamic Shorts v1.2 é artefato IMPORTADO do dono** (skillStore, tier `importada`, nunca auto-ativa — regra d2 do t55): o enriquecimento pousa nas OFICIAIS; o artefato dele é **soberano e intocado** (d6). A régua short-form vira skill oficial NOVA que conversa com o formato dele por referência, sem editá-lo.

### 1.7 A cascata F7b medida (agulhas a re-ancorar, com causa)

| Agulha | Endereço | Toque |
|---|---|---|
| Catálogo t52 | `verify-t52-motion.mjs:216` (`length === 16`) | 16 → N no mesmo commit dos templates novos |
| Templates antigos seguem | `verify-t52-motion.mjs:218/:221` | inclui os antigos (regressão guardada) |
| Transições | `verify-agente-editor.mjs:160` (`TRANSITION_IDS ↔ TRANSITIONS`) | as duas fontes juntas |
| Export preset | `verify-export-preset.mjs` (t29) | estende para platform presets |
| i18n ×3 | `src/lib/editor/i18n.ts` (régua t55/t60: PT/EN/ES) | chaves `cine.*`/`pexp.*` |
| Registry | **zero** — camada 1 não cria tool | 57 (58 pós-merge t64) intocado |

---

## §2 §A PACOTE CINEMA — o que entra em v1 e como se porta

### 2.1 A seleção v1 (por ganho × custo, números medidos)

**Overlays (estendem `MotionTemplate`, desenhados no codeLayer puro):**

| Bloco HyperFrames | Linhas | Ganho | Template nosso (proposta de nome) |
|---|---|---|---|
| `yt-lower-third` | ~300 | lower_third já existe — ganha cara de cinema | `cinema_lower` |
| `yt-comment-card` | ~350 | card de comentário na tela (shorts de reação) | `comment_card` |
| `tiktok-follow` | ~250 | CTA follow — a moeda dos shorts | `follow_cta` |
| `spotify-card` | ~300 | card de música (shorts de música/podcast) | `music_card` |
| `x-post` | ~280 | print de post animado (shorts de opinião) | `post_card` |
| `vfx-anamorphic-flare` | 372l | o look cinema barato — flare horizontal | `anamorphic_flare` |
| `vfx-liquid-glass`/`liquid-metal` | ~400 | o vocabulário iOS26/Apple do momento | `liquid_glass` |

**Transições/câmera (estendem `TransitionType`, desenhadas no render):**

| Bloco | Linhas | Técnica Canvas2D honesta |
|---|---|---|
| `whip-pan` | 366l | deslocamento rápido + motion blur por direção (linhas de arrasto — o feel do shader virará 8-12 fatias deslocadas com alpha decrescente) |
| `camera-dolly-zoom` | 354l | contra-zoom: escala do clipe × escala inversa da camada (o efeito Vertigo é matemática de transform, nossa `evaluateClipTransform` já escala) |
| `beat-freeze-cut` | 879l | **congela no beat**: hold de frame + zoom punch no acento (consumidor natural do `beat-sync-cuts` t57 + `shortsAudio` beats) |
| `transitions-dissolve` | 391l | dissolve com ruído de alpha (pixelação progressiva) — o `dissolve` atual ganha irmão `dissolve_film` |
| `transitions-push/radial/scale/blur` | ~300l cada | push direcional (irmão dos slides), radial (círculo que cresce), scale-punch, blur-cross |

**Total v1 proposto: 7 overlays + 8 transições/câmera = 15 blocos** — catálogo t52 16→23, transições 9→17. Os mapas/starfield/waveform/bar-chart-race/carousels ficam **v1.1** (declarado, sem data — a regra de ouro do sprint manda provar a camada 1 no campo antes de engordar).

### 2.2 A lei do port (a mesma lei do codeLayer)

Cada template novo é **função pura de `(spec, t)`** no codeLayer (overlays) ou **envelope de transição puro** no render (transições) — zero `Math.random` sem seed, zero `Date.now`, zero estado de sessão. O preview do harness e o export continuam desenhando pela MESMA função (uma verdade só — regra t43). A física herdada é a que já existe: `dampedSpring` (`codeLayer.ts:241`), `EASING_KEYS` `:280`, `DIRECTION_KEYS` `:288`.

### 2.3 NOTICE (a atribuição Apache-2 §4)

Arquivo **`NOTICE.md`** novo na raiz do repo (molde `CREDITS.md` do HyperFrames): reconhecimento de prior art (blocos adaptados do HyperFrames/HeyGen, Apache-2.0, lista dos blocos v1 e do que cada um inspirou), declaração de não-afiliação, e nota de implementação independente em Canvas 2D (adaptamos coreografia, não código — o runtime é outro). Referência cruzada no `README` do codeLayer. Zero menção a OpenMontage em código (AGPL: os números de mercado chegam pela spec/skill citando o mapa do líder).

### 2.4 O que fica v2 (declarado, sem promessa de data)

Paridade WebGL dos shaders (via `packages/shader-transitions` deles como estudo); RIFE/ESRGAN (camada 3 do mapa — pós-núcleo); ffmpeg loudnorm desktop pós-mix; OpenTimelineIO (camada 4).

---

## §3 §B SPECS SHORT-FORM — a régua de mercado nas skills oficiais (zero código)

**Skill oficial NOVA** (`workflowSkills.ts`): `shorts-régua-de-mercado` — as tabelas do mapa do líder (fonte: OM `short-form.md`, via mapa `mvrk2jh8hhb6j`), citadas como insumo do líder e ratificáveis no veredito:

| Régua | Números (mapa do líder) |
|---|---|
| Zonas mortas por plataforma | TikTok 900×1492 · Reels 996×1400 · Shorts 984×1500 · universal 900×1400 — **rodapé morto 300-320px onde legenda NUNCA pode morar** |
| Duração × conclusão | 15s = 92% · 30s = 84% · 60s = 68% |
| Hook de 1s | retenção 3s ≥ 70% = multiplicador 2,2× |
| Pacing | mudança visual a cada 1-3s · hold máx 3s |
| Word count | 30s = 70-80 palavras |
| Templates | estrutura 15s/30s/60s |

A skill ensina a IA a **DIRIGIR** (escolher duração pela taxa de conclusão alvo, posicionar legenda fora da zona morta, cortar no pacing) — e as skills de roteiro t57 ganham UM apêndice cada ("régua de mercado aplicada") apontando pra ela. A skill de animação (`animationSkills.ts`) ganha a seção **"arsenal cinema"** chamando os 15 blocos POR NOME (§2.1) com o spec textual que o `parseCodeLayerSpec` entende. **A Dynamic Shorts v1.2 do dono não é tocada** (d6) — a régua conversa com o formato dele por referência.

---

## §4 §C LUFS NO EXPORT — o estágio integrado (TS puro, o motor já é nosso)

1. **Ponto de inserção:** após `renderAudioMix` (`exportEngine.ts:379`) devolver o `AudioBuffer` final 2ch 48kHz, antes do loop do `AudioEncoder` (`:592`): função pura nova `applyExportLoudness(buffer, { targetLufs, ceilingDbTp })` em `audioTools.ts` (irmã da `normalizeToLufs:235`, mesma física).
2. **Fluxo:** medir com `measureIntegratedLufs` (BS.1770-4) → ganho linear pro alvo → **clamp de pico** no teto (aproximação honesta de true-peak: sample-peak com margem — ver d9) → devolve buffer NOVO (cópia, não muta a entrada — molde da casa).
3. **Alvo:** por plataforma do preset (§5), default **-14 LUFS integrated** (YouTube/TikTok/IG, mapa do líder); teto default **-1 dBTP** aproximado.
4. **Relatório honesto:** o resumo do export informa `loudness medido → alvo (ganho X dB)` — o MESMO formato de nota que a tool de clipe já usa (`toolExecutor.ts:2883`). Silêncio total (medida null) → sem estágio, com nota honesta (nada de ganho fantasma em mix vazio).
5. **Fallback realtime** (exporter.ts/MediaRecorder): pre-pass com `renderAudioMix` (a mesma função já existe) mede e aplica o ganho por master gain ANTES da gravação — os dois caminhos bebem da mesma medida.
6. **Fora de v1:** ffmpeg `-af loudnorm` no desktop (allowlist `main.js:989` já permite — fica v2 declarado, d8); correção dinâmica por trecho (o ducking t48 já cobre o dinâmico que importa).

---

## §5 §D PRESETS DE EXPORTAÇÃO POR PLATAFORMA — o t29 ganha identidade

Extensão da lib pura `exportPresetMap.ts` (o verify t29 estende junto):

| Plataforma | Tamanho | Bitrate | Zona segura | LUFS |
|---|---|---|---|---|
| TikTok | 1080×1920 (canvas 900×1492) | 12 Mbps | rodapé 320px | -14 |
| Reels | 1080×1920 (canvas 996×1400) | 12 Mbps | rodapé 320px | -14 |
| Shorts | 1080×1920 (canvas 984×1500) | 12 Mbps | rodapé 300px | -14 |
| YouTube 16:9 | 1920×1080 | 15 Mbps | sem rodapé morto | -14 |
| Universal (default) | projeto como está | 8-15 Mbps (nunca <5 — downgrade avisado) | rodapé 300px | -14 |

- **Mapa:** `PLATFORM_PRESETS` novo no exportPresetMap — cada preset resolve para o `MappedPreset` EXISTENTE (t29 intocado na forma; o honest-fail J11 continua sendo a lei).
- **UI:** seletor de plataforma no `ExportHubModal` (consumidor `:82`) — escolhe plataforma → resolve tamanho/bitrate/LUFS/zona; o usuário avulso continua com o fluxo genérico de hoje (regressão zero).
- **Audit:** quando um preset de plataforma está ativo, o `a2.safe` (`qaVisualAudit.ts:604`) usa a zona **em px da plataforma** em vez do `%` genérico (o genérico segue para projetos sem preset — d11).
- **Codec honesto:** o preset declara H.264 High — o motor entrega `avc1.640028` (High@L4.0, medido `exporter.ts:43`) no offline WebCodecs e o que a plataforma suportar no MediaRecorder; a UI mostra o REAL entregue, nunca promete o profile que não controla.

---

## §6 Cascata F7b por peça (o mapa de re-ancoragem, com causa declarada)

| Peça | Commits afetados | Causa |
|---|---|---|
| Templates codeLayer 16→23 | `verify-t52-motion.mjs:216` | catálogo cresce COM os antigos guardados (`:218`) |
| Transições 9→17 | `verify-agente-editor.mjs:160` + fonte `TRANSITION_IDS` | derivação dupla — juntas no mesmo commit |
| Presets plataforma | `verify-export-preset.mjs` | t29 estende (novos casos platform) |
| i18n ×3 | `i18n.ts` PT/EN/ES | chaves `cine.*`/`pexp.*` na régua t55/t60 |
| Skills | `verify-t55-skills-v2` (bundles determinísticos) | skill nova + apêndices = bundles regenerados |
| LUFS | verify novo (§9) | nasce com o estágio |
| Registry/MUTATING | **nenhum** | camada 1 não cria tool |

---

## §7 Fronteiras intocadas (a prova da disciplina)

`ponte/bridge.ts` (zero `fs`, medido — a ponte externa nem fica sabendo do cinema) · registry 57 + `MUTATING_TOOLS` 16 · `PONTE_FORBIDDEN` 5 · Dynamic Shorts v1.2 (artefato do dono) · determinismo do codeLayer (função pura — a lei não muda, o vocabulário cresce) · preview≡export (uma verdade só) · `exportPresetMap` honest-fail J11 (a lei do t29 não muda, ganha plataforma).

---

## §8 Decisões para o veredito (default SIM — emende à vontade)

| # | Decisão | Default |
|---|---|---|
| d1 | Seleção v1 = 15 blocos (§2.1: 7 overlays + 8 transições/câmera); mapas/carousels/starfield ficam v1.1 | SIM |
| d2 | Port v1 = adaptação Canvas2D de coreografia (zero WebGL; aproximações honestas; paridade v2 declarada) | SIM |
| d3 | `NOTICE.md` na raiz (molde CREDITS.md deles, Apache-2 §4) + referência no README do codeLayer | SIM |
| d4 | Overlays estendem `MotionTemplate` (codeLayer puro); câmera/transições estendem `TransitionType` (render) | SIM |
| d5 | `animationSkills` ganha "arsenal cinema" por NOME + skill oficial nova `shorts-régua-de-mercado` (§3) | SIM |
| d6 | Dynamic Shorts v1.2 do dono INTOCÍVEL (soberania do artefato importado) | SIM |
| d7 | Roteiros t57 ganham apêndice "régua aplicada" apontando pra skill nova | SIM |
| d8 | LUFS = estágio TS puro no buffer do `renderAudioMix` (§4); ffmpeg loudnorm desktop fica v2 | SIM |
| d9 | dBTP = aproximação honesta (sample-peak + clamp com margem, nota no relatório — SEM claim de true-peak oversampleado) | SIM |
| d10 | `PLATFORM_PRESETS` no t29 + seletor no ExportHubModal + tamanho/bitrate/LUFS/zona por plataforma (§5) | SIM |
| d11 | `a2.safe` calibrado em px quando preset ativo (genérico % permanece sem preset) | SIM |
| d12 | Zero tools novas (registry/MUTATING intocados — camada 1 não é tool) | SIM |

---

## §9 Plano C2–C6 (só após GO; molde rodada 10 — commits lineares, suíte + tsc 0 NA ÁRVORE EMPURRADA em cada push)

- **C2** — `codeLayer.ts`: 7 templates overlays + `MOTION_TEMPLATE_DESCRIPTION` + NOTICE.md · re-ancora `verify-t52-motion` (16→23) · verify-r16 nasce (bloco A: templates puros determinísticos, formas dos novos em N tempos).
- **C3** — `types.ts`+`render.ts`: 8 transições/câmera · `TRANSITION_IDS`↔`TRANSITIONS` juntas · verify-r16 bloco B (envelopes em t=0/meio/fim, determinismo).
- **C4** — `audioTools.ts` `applyExportLoudness` + `exportEngine.ts:379` estágio + relatório honesto + fallback pre-pass · verify-r16 bloco C (vetores: -20→-14, silêncio null, clamp no teto).
- **C5** — `exportPresetMap.ts` `PLATFORM_PRESETS` + ExportHubModal seletor + `a2.safe` px + i18n ×3 · verify-export-preset estende · verify-r16 bloco D.
- **C6** — skills (régua de mercado + arsenal cinema + apêndices t57) + bundles regenerados + README · suíte completa + tsc 0 + FEITO.

---

## §10 Prova desta entrega (docs-only)

Spec + NOTICE previsto + plano — a prova de HOJE é a árvore empurrada saudável: **suíte irmã 38/38** (4 lotes, `b8722b8` + este docs) + **tsc 0** re-rodados NA ÁRVORE EMPURRADA + `ls-remote = HEAD` byte a byte. Sem código de runtime nesta branch — a palavra do líder (d1-d12) destrava C2.
