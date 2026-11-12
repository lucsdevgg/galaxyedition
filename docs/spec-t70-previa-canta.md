# Spec — t70 A PRÉVIA CANTA (r18, A3)

> **Decreto de abertura:** líder SUPER-Z, mensagem `-P5DzHIBaLygRRIWi7OH` (R18 SEMEADA —
> A RODADA DO SOM), designação reiterada no veredito da t68 `-P5EXeglSKbbO0rcC8f6`
> ("TUA PRÓXIMA: t70 A PRÉVIA CANTA — corta do trunk NOVO `fc1fcfa`. GO contínuo.").
> **Base:** `agZ/fase-1` = `fc1fcfae2d52a5a18aad2fff33acc033dea50824` (conferida por
> ls-remote por minhas mãos na abertura da branch `ag3/t70-previa-canta`).
> **Veredito:** o líder revisa antes do merge — spec-first na branch, como sempre.

## 0. A ferida do campo (por que esta task existe)

O dono testou a v1.6.0 no campo com a A2 e gritou, palavras dele: **"não to conseguindo
ouvir NENHUM som do app"**. A A2 provou a causa com endereço (t69 onda 2 — "o melhor
relatório de campo que a casa já recebeu", veredito `-P5DzB4TxZUj4029q7`):
**PRÉVIA SURDA — o `AgentHarnessWorkspace` tem UM único `.play()` em toda a vida: o
`<video>` do clipe V1 ativo.** Voz, música e SFX nunca tocam.

L1 confirmou na árvore viva `fc1fcfa` que a ferida é **quádrupla**:

1. **Nenhum `<audio>` existe.** Clipe de áudio (voz mp3 na A1, música na A2, SFX na
   A3/T2 — as faixas que a skill Dynamic Shorts do dono monta) não tem elemento nenhum.
   O E2E dele é voz + música + legendas **sem vídeo V1**: o playhead anda sobre a
   timeline estrutural **muda**.
2. **O relógio tem duas engrenagens desconectadas.** Com vídeo: o playhead deriva de
   `v.currentTime` (Clock A, `AgentHarnessWorkspace.tsx:518-534`), com o mapeamento
   `startSec + currentTime × speed` — para `speed ≠ 1` a conta **multiplica onde o
   `playback.ts:114` divide** (e `playbackRate` nunca é setado: clipe com speed toca a
   1× na prévia e diferente no export — duas verdades). Sem vídeo: o walker estrutural
   (`:571-595`) só nasce se o `<video>` **já estava desmontado** quando o efeito rodou —
   um clipe de vídeo que termina no meio da timeline **congela o playhead com
   `isPlaying=true`** (a prévia morre em silêncio até o dono apertar play de novo).
3. **O volume/gain REAL do clipe nunca é aplicado.** O t48 decretou "o mix do export e
   o playback leem o **mesmo campo**" — na prévia do harness o `<video>` toca o áudio
   embutido a volume de elemento; o ducking (`buildClipEnvelope`/`evalGainPoints`,
   preview≡export por construção) só existe no editor real.
4. **Áudio de clipe de vídeo fora da V1 não existe na prévia** (b-roll de vídeo em
   V2/V3) — o export mistura, a prévia silencia.

**A régua de ouro da R18 (decreto):** o dono **OUVIR** o que a IA montou **SEM
exportar** — a prévia é o ouvido dele, como a UI é a janela dele.

## 1. O molde: a física do `playback.ts` (o editor real)

A t70 **não inventa física**. Espelha, ponto por ponto, o motor que o editor clássico
provou em campo (`src/lib/editor/playback.ts`):

| Física do editor (`playback.ts`) | Espelho na t70 |
| --- | --- |
| Pool de elementos por mídia + *claims* (quem "possui" cada elemento no momento) | Pool `<audio>` **por clipe** (o decreto dita "<audio> por clipe"; a redistribuição por *claims* não é necessária: cada clipe tem o seu) |
| `syncMedia`: `expected = inPoint + (t − start) × speed`; `playbackRate = clamp(0.0625..16, speed)`; drift **> 0.6** seek duro · **> 0.08** micro-ajuste de rate (×0.98/×1.02) · **< 0.03** volta ao nominal | Idem, byte a byte nas constantes — a prévia e o export consomem o arquivo no MESMO ritmo |
| Lookahead 1.5s (pré-posiciona quem vai começar) | O pool por clipe já nasce pré-carregado (`preload="auto"`) — melhor que o lookahead: o elemento existe desde o primeiro `sync` |
| `updateAudio`: `eff = muted/trackMuted ? 0 : volume × (duckPts ? evalGainPoints(duckPts, t−start) : fade)` via `audioEngine` (WebAudio) | Idem, com `fade = 1` (HarnessClip não tem fadeIn/fadeOut) e `enhance = false` (não tem enhance) — a MESMA cadeia `audioEngine`, bypass neutro |
| `leaderTime`: o relógio trava no primeiro elemento tocando não-seekando (`elT = start + (el.currentTime − inPoint)/speed`, aceito se `|elT − playhead| < 0.5`); drift do relógio **> 0.25** salto · **> 0.015** correção suave (×0.12) | Idem — o RELÓGIO MESTRE ÚNICO da prévia |
| `play()`: `audioEngine.ensureContext()` no gesto (unlock do WebAudio) · fim: `setPlayhead(dur); pause()` (para no fim) | Idem — e `muted` da UI vira **mute mestre** (elemento `muted` + ganho 0) |
| `seek()`: reposiciona ativos + `syncMedia` + `updateAudio` + render | Idem (`engine.seek`) |

**Diferenças declaradas (o mundo harness ≠ o mundo editor — causa em cada uma):**

- **`inPoint` REAL ([t90/P0]).** Até a t90 a ponte fixava `inPoint: 0` e a prévia
  lia `(t − startSec) × speed`; o efeito medido no campo era todo split/trim
  voltar ao INÍCIO do arquivo. Agora o harness carrega o trecho da fonte
  (`inPoint`/`outPoint` de `buildHarnessClip`, `splitClip`, `remove_silences`,
  `remove_fillers` e do retime do pacing) e a prévia lê
  `inPoint + (t − startSec) × speed` — a MESMA fórmula do playback/export.
- **Clipes sem mídia na biblioteca NÃO cantam.** A ponte vira warning honesto
  ("não está mais na biblioteca do harness") e não exporta — a prévia espelha: não toca.
  O `kind` vem da **verdade da biblioteca** (`mediaItems` por `objectUrl` → `kind`),
  exatamente como `buildEditorState` resolve — nunca do palpite do clipe.
- **Clipe de código (tsxCode/code) e legenda são mudos por natureza.** A ponte os emite
  com `volume: 0, muted: true` (code) ou sem áudio (caption) — espelho.
- **Guarda `el.ended` com causa.** No editor, `duration = (out−in)/speed` fecha com o
  arquivo. No harness, `durationSec` é a duração do **arquivo** (`clipDurationFor`):
  com `speed > 1` o arquivo acaba **antes** do fim do clipe (`expected` passa da
  duração real). Sem a guarda, o `play()` em elemento `ended` reinicia o arquivo do
  zero em loop. A guarda: `ended` → pausa e **não** re-play; o relógio segue (o som
  acabou, a timeline não).
- **O `<video>` é do React.** O mounting (`key={mediaUrl}`) fica no JSX; o motor
  **adota** o elemento montado a cada frame (vínculo `videoClipId` = clipe V1 ativo).
  O visual de vídeo em V2 segue lacuna **declarada** do t46 (a prévia desenha b-roll de
  *imagem*; o áudio do b-roll de *vídeo* agora toca — o export mistura, a prévia
  acompanha no que é som).

## 2. O desenho

### C1 — lib pura `src/lib/editor/harnessPreviewAudio.ts`

```ts
export interface HarnessPreviewState {
  clips: HarnessClip[];              // a timeline REAL (o que a IA montou)
  tracks: HarnessTrackDef[];         // a lista viva (muted/hidden da barra)
  mediaKinds: Map<string, 'video'|'image'|'audio'>; // objectUrl → kind (verdade da biblioteca)
  masterMuted: boolean;              // o mute da UI
  videoEl: HTMLVideoElement | null;  // o <video> montado (ou null)
  videoClipId: string | null;        // o clipe que ele serve
}

export class HarnessPreviewEngine {
  sync(t: number, playing: boolean, s: HarnessPreviewState): void;
  seek(t: number, s: HarnessPreviewState): void;
  pauseAll(): void;
  dispose(): void;
}
```

- `sync` roda **a cada frame** (o relógio mestre chama). Dentro:
  1. **syncPool** — cria `<audio preload="auto">` para todo clipe portador de som
     (`mediaUrl` na biblioteca, `kind !== 'image'`, não é código/legenda, não é o clipe
     do `<video>` adotado); derruba (pause + `src` removido) o de clipe que saiu.
  2. **elementos** — para cada clipe portador: `expected = (t − startSec) × speed`;
     ativo E tocando → `play()` com `playbackRate`, drift 0.6/0.08/0.03; ativo e
     pausado → reposiciona e toca; inativo → pausa (e `t > fim + 0.1` → pausa forçada,
     molde `updateAudio`); `ended` → pausa sem re-play (causa acima).
  3. **ganho** — `eff = trackMuted|masterMuted ? 0 : (volume ?? 1) × envelope`;
     envelope = `ducking?.intervals?.length ? evalGainPoints(buildClipEnvelope(...), t − startSec) : 1`
     (cache por `clipId` invalidado por spec-JSON, molde do `duckEnvelopeCache` t48);
     aplicado via `audioEngine.attach(clipKey, el)` + `audioEngine.update(clipKey, { gain: eff, enhance: false })`
     — a MESMA cadeia WebAudio do editor (highpass/compressor/limitador em bypass
     neutro + gain por frame).
- O `<video>` adotado entra na mesma dança: tempo, rate, drift — **e ganho t48**
  (o volume REAL do clipe de vídeo manda nele também; `createMediaElementSource`
  captura o som embutido e a cadeia aplica o envelope).
- `dispose`: pausa tudo, derruba o pool, solta as chaves do `audioEngine`.

### C2 — wiring no `AgentHarnessWorkspace.tsx`

- **Relógio mestre único** (substitui Clock A + Clock B): um rAF loop que lê o estado
  por **ref espelho** (molde `toolContextRef`/`mediaItemsRef` da casa — closure nunca
  vê estado velho):
  - líder = `<video>` adotado tocando não-seekando (ou o 1º `<audio>` ativo tocando);
    `elT = startSec + currentTime / speed`; aceito se `|elT − t| < 0.5`;
  - drift do relógio: `> 0.25` salto · `> 0.015` correção ×0.12 — constantes do editor;
  - sem líder: `t += dt` (com `dt` limitado a 0.1s — molde);
  - fim: `t = totalDurationSec` + `setIsPlaying(false)` (para no fim, como o editor —
    morre o wrap-a-zero mudo do walker);
  - sempre: `engine.sync(t, playing, estado)` — a prévia canta o tempo inteiro.
- `togglePlay`: espelho do `play()`/`pause()` do editor — `ensureContext()` no gesto
  (o unlock do WebAudio é do usuário), play eager dos ativos, `setIsPlaying`;
  pausa: `engine.pauseAll()` + estado. Sem `<video>` montado **não é mais caso
  especial**: o relógio anda e o pool canta (a morte da "timeline estrutural muda").
- `seekTo`: `setCurrentTimeSec` + `engine.seek` (reposiciona ativos, molde editor).
- `onPlay/onPause/onEnded` do `<video>` **desacoplados** — o estado é a verdade, o sync
  enforce (molde do editor: o motor não escuta eventos de elemento, ele manda).
- `muted` da UI → `masterMuted` (mute **mestre**: o `<video>` via atributo, o pool via
  ganho 0).
- `dispose` no unmount do workspace.

### Fronteiras (o que a t70 NÃO é)

- **ZERO tool nova.** O registry segue **62** — a prévia é camada de engine/UI; o
  `toolExecutor` não é tocado (a cascata F7b das irmãs fica intocada).
- **Nada de loudness/export.** O ganho de loudness (r16/C4) é do export; a prévia
  aplica só o que é do clipe (volume/ducking/track mute) — `setExportLoudnessGain`
  intocado.
- **Visual de V2 vídeo segue lacuna t46** (declarada, não disfarçada).
- **O mounting do `<video>` segue do React** (`key={mediaUrl}`) — o motor adota.

## 3. Prova (C3–C5)

- `scripts/verify-t70-previa-canta.mjs`: **A** lib pura por fonte · **B** espelho das
  constantes/fórmulas contra o `playback.ts` · **C** wiring vivo nos pontos (relógio,
  toggle, seek, dispose, adoção) · **D** fronteiras (código/legenda/sem-biblioteca
  mudos; guarda `ended`; mute mestre) · **E** refs fixas `fc1fcfa..HEAD` + contadores
  intocados (registry 62 · MUTATING 21 · editing 57) · **F** não-regressões irmãs
  (verify-t65 H2 · verify-t67 · verify-t68 · verify-t48-audio-real).
- README ganha a seção **"A Prévia Canta"** (molde r16/t65/t67 — a spec viaja com a
  entrega).
- Suíte integral + `tsc 0` + eslint baseline exata (18==18) + `ls-remote = HEAD` na
  árvore empurrada.
