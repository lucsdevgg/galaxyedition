# Release Notes — v1.5.6 "O Short de Verdade"

> Suíte **27/27** · tsc 0 erros · contagem viva de tools: **52 no registry**
> (as seis `audio_*` já existiam como honest-fails — nesta versão viraram
> execução real; nenhuma tool nova nasceu, as que havia cresceram de verdade).
> Base: a rodada 10 inteira no trunk — merges da **onda 2 SHADCN** (`472c867`),
> **t52 Motion Cinema** (`e6ccf37`) e **t48 Áudio Real** (`fe8ac90`) sobre a
> v1.5.5 (`e74fecb`). Objetivo declarado pelo líder: *o Luke exporta um short
> de verdade com o pacote todo — UI nova, motion nível cinema e áudio de verdade*.

## §1 — O que entrou (as 3 frentes da rodada 10)

| Frente | Autor | O que foi feito |
|--------|-------|-----------------|
| Onda 2 — UI shadcn/radix | A3·Produto | Todo `title=` nativo morreu → tooltip radix (moldura, rail, painéis, PlanCard, Timeline, ClipProperties, composer) · TopNav dropdown radix (última máquina manual de fora-clique morta) · primitivas `ui/` 4→16 · **AgentCommandCenter 1725→938 linhas (−46%)**: 12 sub-cards → `acc-cards/`, TurnList, hooks `usePonteExternalTurn`/`useAutoExport`, cada mudança provada byte-igual · TakeoverControls excluído (freio t25 vivo: Parar no composer, Reverter por turno) |
| t52 — Motion Cinema | A1·Arquiteto | `dampedSpring` de solução fechada (função pura, stiffness/damping à mão) · **6 templates Marvel** (ver §2) · CodeLayerSpec +9 campos opcionais · seção 'Motion cinema' no ClipPropertiesPanel com 7 controles escrevendo `clip.code` real · **catálogo com PREVIEW ANIMADO** (ver §2) · registry 16 templates · skill da ponte com catálogo + regra de ouro 9 |
| t48 — Áudio Real | A2·CaçaBugs | **Os 6 honest-fails de áudio morreram com execução real** (ver §3): 8 SFX sintetizados, trilha procedural 5 moods com LUFS BS.1770-4, ducking por UM polígono de ganho (preview≡export), stems mid/side honestos, normalize no volume real, keywords queimadas nas legendas · `audioTools.ts` 1092l lib pura Node-safe |

Erratas honestas embarcadas: `typewriter` saiu do enum kinetic (prometia o que
não desenhava — fallback silencioso era pior que a ausência); needle t39
re-ancorada com o limite virando real; spring() da t51 PERMANECE intacto por
não-regresso absoluto (convivência > wrapper).

## §2 — Motion cinema (a física e os 6 novos)

O runtime ganhou um oscilador amortecido de **solução fechada** — função pura,
zero estado interno, `stiffness` (1..12) e `damping` (0.05..1) que o usuário
gira à mão. Janela física fixa (4τ do default) + blend terminal contínuo:
stiffness joga de verdade e o contador nunca erra o alvo final.

- `impact_frame` — golpes ritmados (shake+flash+zoom, `impactCount` 1..5),
  speed-lines que renascem por golpe, hold-frames de manga
- `chromatic_glitch` — aberração RGB **radial** (canais expandem/contraem),
  surtos de 4 frames, blocos por fatia, scanlines CRT
- `comic_wipe` — painéis de tinta com wipe diagonal clipado, halftone
  determinístico, sparkles, `direction`
- `kinetic_mask` — máscara por palavra + skew alternado + cortina que some
- `counter_rich` — easing **escolhível** (`easingFn`; spring delega na física
  real), prefix/suffix/decimals com milhar pt-BR, anel+barra
- `logo_stinger` — monograma vazado por máscara vertical, luz que varre,
  tracking 2.0→1, partículas de assinatura, colapso pra linha na saída

**Catálogo com preview animado** (`MotionCatalogPreview`): grid de mini-canvas
300×168 rodando a MESMA `drawCodeLayer` em rAF ~30fps — o usuário VÊ o
movimento antes de aplicar; preview≡export por construção (loop pausa fechado,
`cancelAnimationFrame` no cleanup). 16 templates no total.

## §3 — Áudio real (as 6 tools que viraram execução)

- `audio_insert_sfx` — 8 SFX **sintetizados no app** (LCG determinístico:
  mesmo tipo = mesmo som, byte a byte) — clipe de áudio REAL na A2·Efeitos
- `audio_add_background_music` — trilha **procedural** 5 moods (BPM/harmonia/
  arranjo próprios), span da timeline inteira, **LUFS BS.1770-4 medido** e
  normalizado ao `volume_lufs` — clipe REAL na A1·Trilha
- `audio_apply_auto_ducking` — fala do word-sync das legendas ou VAD RMS no
  PCM; curva = **UM polígono de ganho**: o render agenda no export, a prévia
  avalia no playback — a música se curva, não some
- `audio_separate_stems` — DSP real mid/side + banda vocal 180–5200Hz +
  expansor de piso ^0.8 (método declarado no registry: karaoke honesto,
  NÃO é IA; rebinda só clipe de áudio, vídeo poupado com explicação)
- `audio_normalize_loudness` — LUFS medido no PCM decodificado de cada clipe
  de fala, ganho escrito no **volume REAL** do clipe (prévia e export leem o
  mesmo campo; `music_*`/`sfx_*` poupados)
- `subtitle_highlight_keywords` — keywords de impacto **queimadas no
  TextProps**: cor/caixa/brilho acesos desde o nascedouro, pop no tempo da
  palavra — `drawTextLayer` ÚNICA desenha prévia E export

## §4 — A ponte aprendeu o ofício novo

`PONTE_SKILL_MD` (app + relay) cataloga os **16 templates** com a gramática
dos parâmetros e a **regra de ouro 9**: perguntar o estilo de motion antes de
aplicar ('mais agressivo/suave' = `motion_intensity`/`motion_easing`, nunca
troca às cegas). `timeline_update_clip` ganhou
`motion_intensity`/`motion_easing`/`motion_direction` (o handler narra a
mudança REAL). O **relay de produção já serve a skill nova** (deploy do líder:
fork main `e10cfee`, dpl pronto, `/skill/galaxycut.md` 9.832B) — o par
docs↔fork fecha byte a byte no verify.

## §5 — Gates de release (a conferir no build)

- G8: bump 1.5.6 commitado na árvore (changelog + desktop/package.json +
  public/version.json) — `sync-version --check` verde no build:desktop
- Suíte 27/27 + tsc 0 na árvore do corte (3 provas novas:
  verify-onda2 46/46 · verify-t52-motion 103/103 · verify-t48-audio-real 144/144)
- Needles no binário extraído (asar): `MotionCatalogPreview`, `dampedSpring`,
  `audioTools`, `TurnList`, `acc-cards`, `usePonteExternalTurn`,
  `chromatic_glitch`, `logo_stinger`, `audio_separate_stems`,
  `renderAudioMix`, `"version": "1.5.6"`

## §6 — Como atualizar

Fechar o app → aceitar a oferta da **1.5.6** no boot (ou menu → Verificar
atualizações) → instala ao sair → reabrir. O pareamento ativo sobrevive. Com
o binário novo na mão, rodam as provas de campo pendentes do líder: E2E da
t52 (injetar um template novo via ponte e conferir o render no export) e da
t48 (decodificar o MP4 exportado e medir o RMS do áudio) — o **J12**, teste
-assinatura da Fase 1, é o GATE deste binário.
