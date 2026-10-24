# Release Notes — v1.5.5 "Edição de Campo"

> Suíte 24/24 · tsc 0 erros · contagem viva de tools: **52 no registry, 51+3 na
> ponte** (49→51 com `timeline_get_clips`/`timeline_update_clip`).
> Base: merge da t51 (`52d0c32`) sobre a v1.5.4 (`152f0c5`).

## §1 — O que entrou (os 9 pedidos de campo do Luke, um a um)

| # | Pedido (literal) | O que foi feito |
|---|------------------|-----------------|
| 1 | "na parte do chat do bot a timeline ocupa quase totalmente a área do bot sendo que já tem área própria" | Banda de timeline (264px) REMOVIDA da view do chat. Chat + stage ocupam a altura toda; timeline vive SÓ na aba própria da rail |
| 2 | "tudo na timeline deve ser editável e configurável manualmente igual em um editor normal, com sua própria telinha aparecendo, igual no galaxycut" | **ClipPropertiesPanel** (novo): clicar num clipe na aba Timeline abre a tela própria — texto, estilo, posição, tempo, speed/zoom, motion, notas |
| 3 | "o agente consegue ler a transcrição das legendas?" | **timeline_get_clips** (nova tool) + `ponte_get_context` agora imprime o TEXTO e o id de cada legenda |
| 4 | "e modificá-las? individualmente?" | **timeline_update_clip** (nova tool): edita UM clipe por id — texto, tempos, estilo, template |
| 5 | "colocar no lugar certo na preview?" | `position: top/center/bottom` ou fração 0..1 no update/apply — mesma régua do render (y −1..1) |
| 6 | "eu pedi pra ele colocar legenda mais ele não me perguntou estilo de legenda nem mostrou exemplo" | Regra de ouro NOVA no systemPrompt e na skill da ponte: agente OBRIGADO a perguntar o estilo com 4-5 exemplos descritos antes de aplicar |
| 7 | "as motions graphics… nem pode ser considerado motion graphics já que é só um texto aparecendo e saindo… capacitação de editor da marvel" | **7 templates cinematográficos novos** no codeLayer (ver §2) — 10 no total |
| 8 | "a tela que aparece que o agente está sendo executado ou o controle é seu pode remover" | TakeoverControls REMOVIDO. Parar segue no composer (vira ⏹ no turno), Reverter segue por turno nos cards |
| 9 | "deixar as coisas do app copiáveis… passar o mouse, clicar com o direito e copiar" | Menu de contexto Electron (Copiar/Cortar/Colar/Selecionar tudo/Recarregar, contextual) + select-text no terminal, worklog e JSON da timeline |
| +1 | "se só dá pra usar o modo ponte dentro de um projeto tire ele lá de fora e só implemente dentro, mais pode avisar que tem" | Botão de pareamento REMOVIDO do launcher → chip-aviso aponta o caminho (dentro do projeto → ⚙ → Modo Ponte). Hub de modelos do launcher idem |
| +2 | "a barra de rolar pros lados ficou em cima das opções das abas" (Modelos & IAs) | Container de abas em camadas + `.tabs-scroll` (barra 4px na faixa própria — nunca cobre os botões) |

## §2 — Motion graphics de cinema (codeLayer)

Todos canvas puro, determinísticos (hash por frame, zero Math.random), e a
prévia + o export desenham **o mesmo frame** (uma verdade só):

- `cinematic_title` — barras letterbox fechando, tipografia dourada com
  tracking-in (espaçamento 3.2→1), shine sweep diagonal, sublinha dourada
- `word_pop` — cinética palavra a palavra: cada palavra entra com easeOutBack
  em caixa bicolor alternada (estilo hormonal de Shorts, mas com coreografia)
- `zoom_punch` — impacto: escala 3x→1 em easeOutExpo, speed-lines radiais,
  flash branco no instante do impacto, tremor amortecido
- `badge_stamp` — selo rotacionado carimbado com squash de impacto, borda
  interna, shine varrendo, sublinha opcional (`subline`)
- `particle_burst` — 42 partículas com trajetória hash-based, fade radial e
  título nascendo com glow duplo
- `lower_third` — barra de broadcast deslizando da esquerda, acento vertical
  em gradiente, headline + subtítulo
- `counter_badge` — número subindo até `countTo` em easeOutExpo com anel de
  progresso em gradiente, pop de dígito e label abaixo

Spec estendido: `subline` (badge/lower/counter) e `countTo` (counter) —
extraídos de hints OU do TSX. `MOTION_TEMPLATE_DESCRIPTION` exportado para
menus/IA. Defaults de acento viraram constantes exportadas (hex=0 na UI viva).

## §3 — Agente cirúrgico (as duas tools novas)

```
timeline_get_clips  {clip_id? | track_index? | kind?}   → lê conteúdo REAL
timeline_update_clip {clip_id, text?, start_sec?, duration_sec?, position?,
                       x?, font_size?, color?, background?, uppercase?,
                       stroke_w?, speed?, zoom_pct?, motion_template?,
                       headline?, notes?, deviation_reason?}  → edita 1 clipe
```

- `position` usa a MESMA resolução do `subtitle_apply_preset`
  (`resolveCaptionPosition`): `top`=18% do topo, `center`, `bottom`≈81%, ou
  fração livre 0.02..0.98 — clamps e recusas que ensinam
- O rótulo do clipe espelha o texto novo (timeline legível)
- worklog registra a decisão com a lista de mudanças
- A lista da ponte DERIVA do registry: as duas tools já nascem expostas à IA
  externa (54 ações fixas: 51 + 3 meta)

## §4 — Skill da ponte atualizada (app + relay)

`PONTE_SKILL_MD` ganhou: família nova de ações (leitura & edição fina), o
catálogo dos 10 templates, e DUAS regras de ouro novas — **#7 perguntar o
estilo de legenda com exemplos** e **#8 editar individualmente em vez de
regenerar**. Doc regenerada (`gen-ponte-skill-doc.mjs`) e relay sincronizado
(SKILL.md + módulo gerado byte a byte, round-trip conferido).

## §5 — Gates de release (a conferir no build)

- G8: bump 1.5.5 commitado na árvore (changelog + desktop/package.json +
  public/version.json) — `sync-version --check` verde no build:desktop
- Needles no binário extraído (asar): `ClipPropertiesPanel`,
  `tabs-scroll`, `context-menu`, `ponte-launcher-hint`,
  `timeline_update_clip`, `cinematic_title`, `badge_stamp`,
  `counter_badge`, `"version": "1.5.5"`
- Suíte 24/24 + tsc 0 na árvore do corte

## §6 — Como atualizar

Fechar o app → aceitar a oferta da **1.5.5** no boot (ou menu → Verificar
atualizações) → instala ao sair → reabrir. O pareamento ativo sobrevive; a
skill nova chega pelo relay assim que o deploy do ponte-local rodar.
