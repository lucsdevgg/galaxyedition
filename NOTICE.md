# Notice

## Prior art — Pacote Cinema (R16)

The cinema component vocabulary of GalaxyCut-AI (templates `cinema_lower`,
`comment_card`, `follow_cta`, `music_card`, `post_card`, `anamorphic_flare`,
`liquid_glass` in `src/lib/editor/codeLayer.ts`, and the transitions/camera
envelopes that follow in later commits of the R16 front) was informed by
studying **[HyperFrames](https://github.com/heygen-com/hyperframes)** by
HeyGen, distributed under the
[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).

Specifically, the v1 choreography of each block below is an adaptation of the
corresponding HyperFrames registry block — what moves, when it moves, and with
which curve were read frame by frame and re-expressed in our deterministic
Canvas 2D motion layer:

| GalaxyCut-AI block | HyperFrames block (registry/blocks/) |
| --- | --- |
| `cinema_lower` | `yt-lower-third` (slide-in power3.out · staggered text · shine sweep) |
| `comment_card` | `yt-comment-card` (avatar back.out · char-by-char reveal · like row) |
| `follow_cta` | `tiktok-follow` (press 0.92 · elastic.out(1,0.4) release · FOLLOW→FOLLOWING swap) |
| `music_card` | `spotify-card` (staggered text · slow zoom breathing 1→1.015 · progress bar) |
| `post_card` | `x-post` (light card · avatar press/elastic · verified badge · action row) |
| `anamorphic_flare` | `vfx-anamorphic-flare` (Lissajous elements · high-pass + tint · horizontal streaks · radial bloom · gain swell) |
| `liquid_glass` | `vfx-liquid-glass` (frosted capsule · wandering specular pointer sine.inOut · chromatic edges) |

All code in this repository is independently implemented: HyperFrames blocks
are self-contained HTML + GSAP + WebGL compositions rendered by a headless
browser, while our motion layer is a pure function of `(spec, t)` drawing on
Canvas 2D inside our own render pipeline. No HyperFrames source code was
copied — the runtimes are different and the adaptation is of idea and
choreography, in the spirit of Apache-2.0 §4 attribution. GalaxyCut-AI is not
affiliated with HeyGen or the HyperFrames project.

The transitions/camera side of the package (R16 C3,
`src/lib/editor/cinemaTransitions.ts` + the `TransitionType` vocabulary in
`src/lib/editor/types.ts`) follows the same rule — choreography read frame by
frame from the source blocks and re-expressed as pure deterministic envelopes
of `(type, p, W, H)`:

| GalaxyCut-AI transition | HyperFrames block (registry/blocks/) |
| --- | --- |
| `whipPan` | `whip-pan` (both scenes run 1.5× width leftward · 10-sample directional smear → 8 slices) |
| `dollyZoom` | `camera-dolly-zoom` (subject plane invariant while the background solves focal from distance) |
| `beatFreezeCut` | `beat-freeze-cut` (speed ramp into freeze · single exposure flash · hard cut with landing punch) |
| `dissolveFilm` | `transitions-dissolve` (crossfade with scale drift + ordered Bayer-dither reveal) |
| `pushUp` | `transitions-push` (full-height shove with easeOutBack overshoot settle) |
| `radial` | `transitions-radial` (expanding circle reveal, corner-covering radius) |
| `scalePunch` | `transitions-scale` (2.5× blow-up exit with growing blur) |
| `blurCross` | `transitions-blur` (both sides blur in opposite directions with counter scale drift) |

The full HyperFrames catalog (210 blocks) was cloned and measured locally
during the R16 spec round; the v1 selection (7 overlays + 8 transitions/
camera) prioritizes the highest-gain blocks per the product round's mapping.
Remaining families (maps, starfield, carousels, WebGL shader parity) are
declared for a future version without a committed date.

## Third-party licenses

- **[HyperFrames](https://github.com/heygen-com/hyperframes)** by HeyGen —
  Apache 2.0. Prior art for the Pacote Cinema choreography (see table above).
  Studied under the terms of Apache-2.0; no code copied.
