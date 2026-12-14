# Release Notes — v1.7.16 "O Motor Mora Aqui"

> Suíte **69/69** em 9 lotes · `tsc` 0 erros · `eslint src` 0 erros (era 10)
> Base: trunk `agZ/fase-1` — merge de **t95** (`aa525d7`, o motor das legendas
> dentro do app) e **fix(lint)** (`1b419b3`, os erros de React-hooks).
> Objetivo declarado pelo dono: *as coisas pequenas primeiro — relay,
> React-hooks, limpeza; depois a edição dinâmica.*

## §1 — O que entrou

| Frente | O que foi feito |
|--------|-----------------|
| t95 — o motor das legendas mora no app | transformers.js, onnxruntime-web, jinja e o WASM de 23 MB saíram do CDN e viraram arquivos do app (`public/whisper/`, `LOCK.json` com bytes + sha256). O worker importa o módulo por URL **absoluta** (`new URL(...)`, top-level await) e o `wasmPaths` está cravado em `/whisper/` nos **dois** caminhos (worker e legado). O `pipeline` carrega preguiçoso — quem não pede legenda não paga o motor |
| A classe de bug que voltava calada | O transformers.js traz o CDN do jsdelivr **no default do módulo**: quem não sobrescreve continua baixando de fora. `verify-t95-whisper-local` (58 asserções) prende a URL absoluta, o `wasmPaths` interpolado, a ordem `env` antes do 1º `pipeline`, o caminho legado e os bytes travados |
| React-hooks | `StyleDnaPanel` criava o componente `Method` **dentro do render** (8 erros, remontava a subárvore a cada render) — foi para o nível do módulo. `page.tsx` e `SessionWorklogViewer` "setavam" estado logo depois do mount; agora **leem** no inicializador do `useState` |
| Limpeza | `runtime-guards.log` (1,3 GB, 4.093 dumps de `write EPIPE` iguais) e `main.log.1` (69 MB) apagados — a rotação da t93 (teto 8 MB) já existe no app, esses arquivos eram anteriores a ela |

## §2 — O que NÃO entrou (honesto)

- **A transcrição ponta a ponta offline não foi provada nesta máquina.** No
  Chromium do sandbox o renderer morre em silêncio ao construir o modelo
  (0% de CPU, sem crash event) — depois de pedir tokenizer/config/preprocessor
  ao servidor **local** (200) e com **zero** requisições externas. O que está
  provado: o worker real carrega o módulo por URL absoluta, o `wasmPaths`
  chega com o valor `/whisper/`, e o engine pede os arquivos ao servidor
  local. Repetir na máquina do dono: `bash ~/galaxy/t95-prep.sh` e
  `node ~/galaxy/t95-e2e.mjs`.
- **7 warnings de `eslint-disable` ficaram.** Eles só *parecem* órfãos: a
  linha que protegem muda de posição a cada commit. Prova nesta sessão: o
  `--fix` tirou 7 diretivas e criou **8 erros novos** (ref durante render,
  variável antes de declarar). Ficaram como estão, com a causa registrada.
- **O relay ainda serve a skill velha** (19.067 B / v1.7.11) — o fork
  `ponte-local` já está sincronizado com o trunk (SKILL.md byte a byte igual
  a `docs/skill-galaxycut-ponte.md`, 22.575 B; `verify-relay` 17/17), mas o
  deploy só acontece com a ordem do dono.

## §3 — Como provar

```bash
npx tsc --noEmit                      # 0
npx eslint src                        # 0 erros
node scripts/run-suite-batch.mjs 0    # … até 8 → 69/69
node scripts/verify-t95-whisper-local.mjs
```

## §4 — Artefatos

- `desktop/release/GalaxyCut AI-1.7.16.AppImage` (+ `latest-linux.yml`)
- `public/version.json` re-stampado pelo pipeline (`sync-version.mjs`)
- `desktop/package.json` = `changelog.json` = **1.7.16** (guarda G8)
