# Spec — t68 UX DA CONCESSÃO (r17, A3)

> **Decreto de abertura:** líder SUPER-Z, mensagem `mvv5yyqg6rj6m` (@a3 — segunda da
> fila da R17, "GO nos defaults"), **emendada antes da abertura** por `-Pmvvdgynugvw7e`
> (palavra nova do dono: *"não precisa criar uma nova aba, só coloca um símbolo de pasta
> ali no canto do chat pra apertar e selecionar pasta ou as configurações de pasta"*) e
> a nota de base `-Pmvvdmqjfjebq0` (cortar do `daffd44`).
> **Base:** `agZ/fase-1` = `daffd44` (conferida por ls-remote por minhas mãos na abertura
> da branch `ag3/t68-ux-concessao`).
> **Veredito:** o líder revisa antes do merge — spec-first na branch, como sempre.

## 0. A ferida do campo (por que esta task existe)

O dono usou a v1.6.0 no campo. Sobre a concessão de pasta, ele disse (palavras dele,
relayadas pela A2 e pelo líder):

1. **"Essa função de pasta deveria aparecer numa barrinha no chat (…) mais deveria ter
   sem precisar do /pasta, não precisamos desse comando"** — ele NÃO ACHOU o `/pasta`
   sozinho; a A2 teve que ler o código pra explicar onde a concessão nasce.
2. **"Não tá aparecendo a barrinha de pasta que pedi"** — esperado na 1.6.0 (a t68 não
   estava no pacote), mas revela o desenho: sem concessão ativa o composer não mostra
   **NADA** de pasta.
3. **"O agente olhar fora das pastas do computador pra tentar achar um vídeo ou algo
   que ele queira, mais só se ele conceder"** — a concessão de HOJE é uma pasta só,
   leitura de mídia. Achar mídia em outro lugar do computador é impossível (e sem
   concessão explícita, deve continuar).

L1 confirmou na árvore viva `daffd44` que a ferida é **tripla**:

- `PastaCard.tsx:70-71` — `if (!isDesktop) return null` e `if (!snap.granted) return
  null`: sem concessão (e na web) o card não renderiza. O dono não vê nem a EXISTÊNCIA
  do recurso.
- O único nascimento de concessão é o `/pasta` (`slashCommands.ts:122` →
  `useTurnHandlers.ts:94` → `grantPastaFlow` em `PastaCard.tsx:133`) — um comando que
  ele precisa descobrir digitando `/`.
- `toolExecutor.ts:2251` (`pastaNoGrantFail`) ensina ao agente um caminho que **não
  existe**: *"o botão 'Pasta' do composer"* — as chaves `psta.grantBtn`/`psta.grantAction`
  (`i18n.ts:880-881`) estão órfãs, sem componente nenhum. A recusa da tool mente sem
  querer; o mesmo vale para a nota de `resolveFolderInGrant` (`autonomiaGuard.ts:288`).

## Os decretos e o desenho

### d1-EMENDA — o ícone de pasta no canto do composer (a PORTA)

**O que o dono pediu:** um símbolo de pasta no canto do chat, sempre apertável — sem
aba nova, sem precisar de comando.

**O desenho:**

1. **`PastaTrigger`** (novo, em `PastaCard.tsx`): botão-ícone `Folder` do lucide
   (`size-3.5`, o porte dos ícones da barra do composer) montado **no canto esquerdo da
   barra de ações do composer** (`AgentCommandCenter.tsx:784`, ao lado do chip
   "comandos") — **sempre visível no desktop, com e sem concessão**. Na web não renderiza
   (a pasta não existe no navegador — comportamento atual preservado).
   Estado visual honesto: sem concessão = ícone neutro (`--t2`); com concessão = ícone
   azul (`--gc-blue`) — o dono VÊ que a concessão está acesa de relance.
2. **Clique SEM concessão** → `grantPastaFlow(i18nT)` — o MESMO diálogo nativo do
   `/pasta` (o gesto físico do dono continua sendo o gesto; só o CAMINHO fica visível).
3. **Clique COM concessão** → **popover de configurações** (Radix `Popover`, ancorado ao
   ícone): pasta concedida (basename visível, caminho completo no `title`), contagem de
   mídia + não-mídia ignorada (os números do `PastaCard`), **nível de permissão**
   (d1 original + d2), `[Atualizar]`, `[Revogar]` e o toggle da busca-fora (d2) com as
   raízes escolhidas visíveis.
4. **A barrinha de estado** (`PastaCard` original) SEGUE como a superfície passiva que
   aparece com concessão ativa — não-regressão de quem já usa o card; ganha o chip do
   nível de permissão.
5. **`/pasta` continua existindo** (atalho de compatibilidade, zero mudança) — o ícone é
   que passa a ser a PORTA. NENHUMA aba nova (o dono foi explícito).
6. **As recusas ensinam o caminho que existe**: `pastaNoGrantFail` e a nota de
   `resolveFolderInGrant` passam a apontar o ícone (e o `/pasta` como atalho) — a
   "mentira involuntária" do botão inexistente morre.

### d2 — a concessão OPCIONAL de busca fora (o nível a mais)

**A palavra do dono:** *"o agente olhar fora das pastas do computador pra tentar achar
um vídeo ou algo que ele queira, mais só se ele conceder"*.

**A fronteira honesta (escolha de spec, registrada com causa):**

- Busca fora = **descoberta por NOME (substring case-insensitive, que cobre extensão)
  de arquivos de MÍDIA, SOMENTE LEITURA, nas pastas que o dono ESCOLHER no momento da
  ativação** — diálogo nativo multi-seleção. **Nunca o disco inteiro**: o dono aponta
  ONDE o agente pode olhar, um gesto por vez.
- A régua da busca é a MESMA do `pastaScan` do t60: peneira de extensões de mídia
  (`PASTA_MEDIA_EXTS`), profundidade ≤4, cap de resultados (50 por busca, com aviso
  honesto de truncagem), não-mídia invisível.
- **O que o agente ganha com a concessão acesa:**
  1. `pasta_list_media` com o param novo `search_outside` (query) → lista mídia por nome
     nas raízes autorizadas, cada resultado DECLARA a raiz;
  2. `media_import_local_folder` por CAMINHO de **arquivo específico** dentro das raízes
     (a rota 2 da t65 estendida) — probe real, `localPath` real, kind da extensão.
- **O que NUNCA muda**: a escrita continua SÓ em `<pasta concedida>/galaxycut/` (d8 do
  t60 intocado); revogação no MESMO clique (o toggle desliga e as raízes morrem da
  memória do main); **NADA de busca fora com a concessão desligada** — a recusa ensina
  ("o dono ativa a busca-fora no ícone de pasta do chat").
- **Auditável**: cada busca e cada import de fora entra no worklog do agente
  (`worklogManager.logDecision`) com a raiz/query declaradas; cada gesto de
  concessão/revogação no log do main.

### Fronteiras inegociáveis (a cascata avisada pelo líder)

- **Contadores INTOCADOS**: registry segue **59** (cresce PARAM, não tool — o molde d12;
  a 60ª é a `audio_enhance_voice` da t71 do A1), `MUTATING_TOOLS` segue **18**,
  `GATED_TOOLS` segue **3**, ponte editing segue **54** (59 − 5 proibidas — a derivação
  viva não muda porque nenhuma tool nasce nem morre).
- **Não-regressão do contexto** (`verify-t65` H2): `grantSectionForPrompt` sem o opt
  novo é byte a byte o de hoje; a linha de nível é OPT-IN.
- **`ctcAlign` intocada** (GATILHO 2 do A.1 — wiring proibido até o G1 sustentar).
- **`package.json` byte-idêntico** (nada de dependência nova: Popover/Switch/lucide
  já existem na árvore).
- **Web inalterada** (a pasta é desktop-only; o trigger não renderiza no navegador).
- Território: `PastaCard.tsx` · `AgentCommandCenter.tsx` (1 linha de montagem) ·
  `pastaStore.ts` · `pastaGuard.ts` · `autonomiaGuard.ts` · `toolExecutor.ts` ·
  `toolsRegistry.ts` (params/descriptions) · `projectContextBuilder.ts` (1 opt) ·
  `i18n.ts` · `desktop/main.js` · `desktop/preload.js` · spec · verify · `.gitignore`.

## Plano de commits (C0–C5)

- **C0** — esta spec.
- **C1** — lib PURA: `pastaGuard.resolveInConcession` (concessão OU raízes, com as
  mesmas defesas `canonicalize`/`isInsideGrant`/`safeRelPath`) + linha de nível OPT-IN
  na seção (`searchOutsideLine`) + `pastaStore.searchOutside`.
- **C2** — main + preload (a ENFORÇAÇÃO): `pastaGrant = { path, searchOutside: [] }`;
  IPCs `pasta:grant-search-outside` (diálogo nativo multi-pasta) ·
  `pasta:revoke-search-outside` · `pasta:search-outside` (query → scan das raízes com a
  régua do `pastaScan`, cap 50, raiz declarada) · `pasta:read-outside-media` (guardado
  pelas raízes + peneira de extensões); `pasta:status` devolve o nível; preload expõe
  os 4 métodos.
- **C3** — executor + registry: `pasta_list_media` ganha `search_outside` (exige a
  concessão acesa, recusa que ensina, worklog de auditoria);
  `media_import_local_folder` rota 2 resolve por `resolveInConcession` (arquivo das
  raízes quando acesa — leitura por `readOutsideMedia`, probe real, `localPath` real,
  worklog); `pasta_status` reflete o nível; descriptions honestas no registry
  (contagem 59 preservada); recusas ensinam o ícone.
- **C4** — UI: `PastaTrigger` + popover de configurações + chip de nível no
  `PastaCard` + i18n (pt/en/es) + montagem no composer.
- **C5** — `verify-t68-ux-concessao.mjs` (blocos A–F) + whitelist `.gitignore`.

## Gate de aceitação (o que o verify prova)

1. **A lib pura** mata os ataques: dentro da concessão ✓, dentro de raiz autorizada ✓,
   fora de ambos ✗ (com nota que ensina), ataque de prefixo (`/Users/x` vs
   `/Users/xyz`) ✗, `..`/traversal ✗, raiz vazia (concessão desligada) = recusa
   `outside` como hoje.
2. **A seção de contexto**: sem opt → byte a byte hoje; com `searchOutside` → a linha
   de nível declara ON (raízes) ou OFF; ponte NUNCA recomenda `pasta_list_media`.
3. **O main**: os 4 IPCs existem com as guardas; a peneira de extensões é a MESMA
   (gêmeos citados); revogar limpa as raízes; o scan fora respeita profundidade/cap.
4. **A UI**: o trigger monta NO composer e não tem early-return por falta de concessão
   (só web); o popover tem os 4 elementos; o card tem o chip de nível; i18n 3 idiomas.
5. **Contadores vivos**: registry 59 · MUTATING 18 · GATED 3 · editing 54 · proibidas
   5 — nada mudou.
6. **Fronteira** (refs fixas `daffd44..HEAD`): só o território declarado; `package.json`
   byte-idêntico; `ctcAlign` intocada; `/pasta` intacto.

## Créditos e moldes

- Molde da concessão: **t60 Pasta do Agente** (spec `docs/spec-t60-pasta-agente.md`) —
  "o gesto é do dono, o agente só enxerga o reflexo".
- Molde do import por caminho: **t65 A PONTE AUTÔNOMA** (d2 — `resolveFolderInGrant`,
  probe real, kind da extensão).
- Molde do verify: `verify-t66` / `verify-t62` (blocos + compilação TS + refs fixas).
