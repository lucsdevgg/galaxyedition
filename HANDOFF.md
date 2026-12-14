# HANDOFF — GalaxyCut + GalaxyCut AI (para outra IA assumir)

Documento montado em 2026-12-13 para o Lucas Gabriel (GitHub: lucasgabrieldevgg) colar em outra IA, porque ele perdeu o chat anterior do projeto. Leia inteiro antes de agir. Onde estiver "não verificado", trate como não confirmado e verifique antes de afirmar.

## 0. NOMENCLATURA — leia primeiro (correção do usuário, 2026-12-13)

- **Nome atual do projeto: GalaxyCut** (o editor).
- **GalaxyCut AI** é a feature de automação/IA dentro do editor ("gravei, montou") — e também o nome histórico da linha privada/autônoma descrita na seção 3. Não confunda as duas coisas sem perguntar.
- **GalaxyEdition NÃO é o nome atual.** É um possível rename futuro, com grafia ainda a confirmar pelo Lucas. Não renomeie nada, não troque branding, não crie repo com esse nome sem ele confirmar a grafia e dar o sinal.
- "GalaxyTeam" é ideia para depois, também sem sinal ainda.

## 1. Quem é o dono e como ele trabalha (padrões obrigatórios)

- Lucas Gabriel, criador do canal GaláxiaTop (Shorts de curiosidades/easter eggs de games) e da marca dev GaláxiaDev. GitHub: lucasgabrieldevgg.
- Fala português brasileiro, informal e curto, muitas vezes por voz no celular (transcrições trocam termos — foi assim que "GalaxyCut AI" virou "GalaxyEdition" uma vez). Responda em pt-BR, passos pequenos, sem beco sem saída.
- **Links sempre em texto puro**, copiáveis, sem formatação de link.
- **English-first + README.pt-BR** nos repos (README principal em inglês, versão pt-BR ao lado).
- **Sem slop**: nada de visual/texto genérico de IA; identidade própria, animação visível, padrão de empresa grande preservando a essência do projeto.
- **Sons só na landing/tela inicial**, nunca dentro do app/editor, nunca botão de som flutuante sobre a interface. (Isso já foi corrigido uma vez no GalaxyCut: commit af82e7b removeu sons de UI e o botão flutuante do editor. Não reintroduza.)
- Ele autoriza escopos grandes quando vê: auditoria, lista exata do que vai mudar, backup, risco em linguagem simples e prova verificável. "Faça tudo" não é cheque em branco para o irreversível sem alvo claro.
- Só afirme o que foi realmente visto/testado. Prova no aparelho real dele vale mais que emulação ou leitura de código. Admita erro na hora, sem defensiva.
- Notebook atual dele: Samsung Ativ, Celeron, 4 GB de RAM. Desempenho em PC fraco é requisito real, não detalhe. (Ele planeja um PC novo, mas até lá o alvo é o notebook.)
- Ordem combinada para o GalaxyCut: **evoluir a ferramenta → garantir que funciona → depois automatizar**. Não inverta.

## 2. Atlas — consulte antes de começar

O Lucas aponta todo agente novo para o Atlas, a casa de referência dele (skills e protocolos por categoria profissional, para qualquer tipo de agente):

https://atlas-lg.vercel.app

Repo do Atlas:
https://github.com/lucasgabrieldevgg/atlas

Consulte o Atlas para método/skills antes de propor ou executar mudanças grandes. (Estado em 2026-12-13: Atlas na versão 0.7.0 publicada; uma 0.7.1 foi preparada mas não publicada — não verificado se isso mudou.)

## 3. O repo de memórias EXISTE — é o super-z-memoria (privado)

O Lucas lembrava de ter criado um repo com as memórias da IA que assumiu o projeto. Ele existe e foi localizado em 2026-12-13 via conector GitHub:

https://github.com/lucasgabrieldevgg/super-z-memoria

- **Privado.** Descrição: "Banco de memória do SUPER-Z (líder dos agentes GalaxyCut-AI) — relatórios finais de sessão, ferramentas e estado do mundo. Espaço do agente."
- Criado em 2026-10-30 por pedido direto do Lucas, para a IA líder (SUPER-Z) gravar relatórios finais de sessão e se recuperar em sessões futuras.
- Estrutura verificada na raiz: README.md, adendos.md (~92 KB), ferramentas/, projeto/, sessoes/.
- sessoes/ tem relatórios de 2026-10-30, 11-01, 11-02, 11-03, 11-08, 11-09, 11-10, 11-11 e 2026-11-21.
- adendos.md é o diário contínuo: vai do adendo 15 ao **adendo 41** (último commit 93d71ad, 2026-11-27: "o boot nao espera a internet (fontes locais) e o cache e de verdade; e o relay de producao esta 6 commits atras").
- projeto/ contém runbook-shorts-v19.md (receita do Short). ferramentas/ contém scripts da "sala de agentes" (enviar/ler mensagens, quadro) e o script que criou o repo.
- O README do repo traz um "mapa de recuperação" detalhado (onde fica código, releases, skill, relay etc.), mas ele foi escrito em torno de 2026-11-21 e parte dele pode estar desatualizada — trate datas e versões ali como históricas, não atuais.
- Regra da casa registrada lá: todo fim de sessão ganha relatório em sessoes/AAAA-MM-DD.md, com commit+push antes de encerrar; nunca guardar credenciais nesse repo. **Continue esse rito** se você assumir o projeto: memória commitada e pushada é o que sobrevive à troca de chat.
- Atenção: esse repo guarda a memória da linha **GalaxyCut-AI privada/autônoma** (seção 4B), não da rodada de 2026-12-12 do editor público (seção 4A). As duas histórias se cruzam, mas não são o mesmo código.

Não existe repo chamado galaxyedition, edition, handoff ou memory de GalaxyCut na conta (busca feita em 2026-12-13 nos 42 repos). Os repos relacionados são os da seção 4.

## 4. Os repos do projeto (verificados em 2026-12-13)

### 4A. galaxycut — o editor público (projeto principal atual)

https://github.com/lucasgabrieldevgg/galaxycut

- Público. Descrição: "GalaxyCut — free video editor that runs 100% in your browser". TypeScript, Next.js, Electron (desktop), WebCodecs.
- Site no ar (registrado nas análises locais; não reverificado nesta montagem): https://galaxycut.vercel.app
- É o projeto mais maduro do Lucas: na análise de 2026-12-12, ~165 arquivos versionados, ~37 mil linhas, timeline multitrilha, keyframes, efeitos/transições/animações, legendas karaokê com Whisper local em português, exportação offline 1080×1920 sem marca d'água, web + desktop da mesma base. Decisão de arquitetura central: preview, exportação e miniaturas usam a mesma função de desenho (paridade por construção) — preserve isso.
- Raiz verificada: CLAUDE.md, LICENSE, README.md, README.pt-BR.md, api/, brain/, desktop/, docs/, public/, scripts/, src/, vercel.json, vitest.config.ts etc.
- **HEAD atual da main: d3349e8 (2026-12-12)** — "feat: GalaxyCut roadmap — critical fixes, E2E, performance, CapCut-gap features and AI MVP". É um squash de 22 commits locais (af82e7b..ee472e0) publicado de uma vez, com 112 arquivos. Mensagem do commit resume: pacote desktop com o editor dentro + endurecimento de IPC, formatos de exportação honestos, correções de autosave e undo, endurecimento contra SSRF/descompressão, testes E2E de fluxo, preview adaptativo (mais leve no notebook), Ctrl+K, atalhos J/K/L, busca em legendas + SRT/VTT, Whisper self-hosted (sem CDN), **TTS pt-BR local**, **remoção de fundo por IA**, **templates de Shorts (6)**, auto-reframe, beat sync e o **MVP do GalaxyCut AI "gravei, montou"** (montagem automática desfazível com um único Ctrl+Z). Suíte: **288/288 testes verdes** na publicação.
- Commits anteriores imediatos (2026-12-12): af82e7b remove sons de UI/botão flutuante do editor; 148c5fe remove gate JS de animação (loops não congelam no mobile); 47cad23/ dc5b1bc/7ca1af7/3bab3b6/c27e618 são a rodada de motion/som da profissionalização.

### 4B. galaxycut-ai — a linha privada/autônoma (histórica, SUPER-Z)

https://github.com/lucasgabrieldevgg/galaxycut-ai

- **Privado.** Descrição: "GalaxyCut AI — Autonomous Agentic Video Editor natively built for AI Agents". Tem GALAXYCUT_AI_HARNESS_SPEC.md na raiz, android/, desktop/, api/, src/ etc.
- É a linha em que uma IA operava a timeline por ferramentas (Bridge Mode / "ponte"), com sala de agentes, relay e releases desktop v1.7.x. Foi testada em campo montando um Short do GTA 6 com IA operando a timeline — a automação já provou funcionar uma vez nesse formato assistido.
- **Cuidado com o HEAD da main**: o último commit da main é 6269c1d de 2026-10-15 (Android v1.7.0). O trabalho posterior (v1.7.7 → v1.7.14+) viveu em branches como agZ/fase-1 e agZ/p0-capture-composite, segundo o super-z-memoria. Branches não foram listadas nesta montagem (não verificado) — **não assuma que a main é o estado mais novo**; leia o super-z-memoria e confira as branches antes de mexer.
- Linha do tempo resumida pelos adendos do super-z-memoria (histórica, confira lá): v1.7.7/v1.7.8/v1.7.9/v1.7.10 brigaram com "o app não abre" (AppImage/FUSE — criaram runtime próprio sem FUSE); v1.7.11 respondeu avaliação de campo; adendos 20–35 corrigiram relay, gate destrutivo que se auto-aprovava, orçamento do Whisper, mapa do corte, análise de áudio, export que diz o que gravou, get_clips vazio, plano que não envenena, normalize com escopo/preço, preserve_pitch; adendo 36: suíte 66/66 e release 1.7.13 empacotada (não publicada então); adendo 40 (2026-11-26): **v1.7.14 publicada**; adendo 41 (2026-11-27): fontes locais no boot, cache de verdade, e **relay de produção 6 commits atrás do repo** (pendência registrada na época; não verificado se foi resolvida).
- Relay de produção citado na memória: ponte-galaxycut.vercel.app (não reverificado). Deploy do relay só com pedido explícito do Lucas — regra registrada pelo SUPER-Z.

### 4C. galaxycut-skills — a skill de estilo dos Shorts (pública)

https://github.com/lucasgabrieldevgg/galaxycut-skills

- Público. Descrição: "AI skills for editing Luke shorts (GalaxyCut). Feed these to any AI before it edits a video."
- Arquivo central: dynamic-shorts-style.md — a receita medida do formato de Short do GaláxiaTop (gancho nos 3 primeiros segundos, 3 fatos com prova, CTA de uma palavra, ~20–45 s, personagem falante embaixo trocando de pose por frase sem repetir, foto de apoio em cima só quando a linha nomeia entidade concreta, legenda karaokê de 1–2 palavras na zona medida, texto de impacto palavra a palavra, gameplay de fundo, música oficial sob a voz).
- Último commit verificado: a8b8609 (2026-12-12) "docs: sync skill v1.11 to GalaxyCut-AI v1.7.15" — ou seja, a skill está na v1.11 e referencia uma v1.7.15 da linha privada (não verificado onde essa versão vive; reforça que a main do galaxycut-ai não é o topo).
- **Se você for editar/montar qualquer Short dele, leia essa skill antes.** Não chute tamanhos/posições: os números medidos estão lá.

### 4D. galaxycut-ai-releases — canal público de releases da linha privada

https://github.com/lucasgabrieldevgg/galaxycut-ai-releases

- Público. Descrição: "GalaxyCut AI — public release channel (AppImage + auto-update feed). Source code lives in a private repo."
- Último commit verificado: histórico de releases em inglês (34 versões) + README do canal. AppImage com runtime sem FUSE, instalador universal, tar.gz e feed de auto-update.

## 5. O que foi feito na rodada de 2026-12-12 (editor público)

Contexto: o Lucas pediu um teste de "equipe inteira" de especialistas com skill de método, análise ponta a ponta sem passada superficial. Meta declarada por ele: **melhor editor open source gratuito**. Windows/Linux sólidos primeiro; APK é futuro.

Análise (antes de implementar) encontrou, com evidência:
- Crítico 0: o pacote desktop saía **sem o editor dentro** (lista de arquivos do Electron sem www/ e preload.js) — artefato aberto e confirmado sem editor.
- C-01: exportar/converter para MP3/MOV/MKV/AVI entregava contêiner renomeado (WAV dentro de .mp3 etc.).
- C-02: falha ao decodificar áudio virava silêncio e o detector oferecia apagar tudo.
- C-03: autosave falhava em silêncio por cota — Ctrl+S dizia "salvo", F5 perdia o projeto.
- C-04: desfazer após remover mídia restaurava clipes sem o arquivo.
- Altos (resumo): render desenhava só 1 clipe por faixa e 1 faixa de texto (sobreposição sumia no preview e na exportação); split herdava transição/keyframes/legenda inteira nos dois lados; cortar-silêncio com peças sem rebase/duplicações; karaokê não acendia em legenda de 1 palavra nem após editar; regerar legendas duplicava; áudio novo caía na faixa de efeitos; clique simples apagava o refazer; link compartilhado com bomba de descompressão e download de URL arbitrária; Electron com escrita em caminho arbitrário via IPC e regex de link externo furável; proxy de imagem com SSRF por DNS rebinding e SVG com script; importação aceitava arquivo quebrado com duração inventada; salvar/abrir sem validação. Total da análise: 4 críticos + 12 altos + 14 médios + 10 baixos + 3 de desempenho + 5 suspeitas que exigiam navegador real.
- Estado medido antes: npm test 124–125/125 (1 flaky de timeout), typecheck limpo, lint 0 erros/24 warnings, zero testes em store/render/playback/exportação/persistência/componentes/Electron, sem E2E. Monolitos: i18n.ts ~3.352 linhas (pt/en/es inline, 1.073 chaves × 3 idiomas), render.ts ~1.817, Timeline.tsx ~1.726, types.ts ~1.437, MediaPanel.tsx ~1.269, store.ts ~1.131.

Método escolhido na análise: Superpowers (obra/superpowers) como método principal da equipe, OpenSpec (Fission-AI/OpenSpec) para memória de mudanças, padrão anthropics/skills para skills próprias. Adaptações: TDD em legado começa por testes de caracterização; E2E em camadas; E2E vermelho bloqueia merge; telemetria desligada; scripts de skill lidos antes de executar.

Implementação/publicação (mesmo dia, squash d3349e8): segundo o registro do Lucas/Muse, **toda a lista de correções/evolução foi executada e publicada**, todos os críticos/altos corrigidos, 288/288 testes verdes, pacote desktop, preview mais leve para o notebook, Ctrl+K com 26 comandos, J/K/L, busca em legendas SRT/VTT, Whisper sem CDN, TTS pt-BR local, remoção de fundo por IA, 6 templates de Shorts, auto-reframe, beat sync, GalaxyCut AI "gravei, montou" com um Ctrl+Z. Site redeployado. **Honestidade**: isso é o registro da publicação; o teste real dele (montar/exportar um Short no notebook) ainda não aconteceu — ver pendências. Não trate "publicado" como "provado no aparelho dele".

## 6. GalaxyCut AI "gravei, montou" — o plano e o MVP

Análise de automação (2026-12-12) concluiu: o formato do Short já estava medido como receita (skill dynamic-shorts-style) e o editor já tinha quase todas as peças; faltava juntar num botão: "gravei a narração → monta o Short no meu formato → eu aprovo → exporta".

Plano da Fase 1 (MVP), critério de sucesso: com narração real de 20–45 s, montar um Short do zero em menos de ~5 minutos de cliques (fora Whisper/exportação no notebook), resultado "quase bom" de primeira, só ajustes finos na mão; repetir em 3 Shorts seguidos sem travar = Fase 1 pronta.

O MVP entrega: gameplay de fundo cobrindo o Short, música oficial sob a voz (volume 0.7, corte seco no fim), personagem embaixo trocando de pose no fim de cada frase sem repetir, legendas karaokê 1–2 palavras no preset/zona dele (43% da altura), texto de impacto do gancho palavra a palavra (Anton, contorno vermelho), tudo editável na timeline normal, um Ctrl+Z desfaz a montagem inteira, exportação 1080×1920.

Fora do MVP de propósito (não enfie no meio): foto de apoio automática (Fase 2), roteiro assistido (Fase 3), meme de gancho, zooms/SFX de retenção, publicar sozinho. Publicar continua manual — decisão dele, evita problema com as plataformas. Narração mantém a voz dele (identidade do canal); TTS é plano B, não substituto.

Avisos técnicos do plano que continuam valendo: não chutar valores da skill (tamanhos de fonte, posição/escala do personagem conferem-se na skill/com ele); a posição padrão de legenda no código (captionPos y=0.62 num sistema −1..1) não é automaticamente "43% da altura" — conferir a conversão no render antes de cravar número.

## 7. Pendências conhecidas (em 2026-12-13)

1. **Teste real no notebook dele** — montar e exportar um Short de verdade no Samsung Ativ (Celeron/4 GB). É o próximo marco; nada de automação nova sobre base não provada.
2. **CI automático** — dois arquivos de workflow ficaram fora da publicação porque o conector GitHub retornou 403 em .github/workflows/. Pendente: permissão de workflows no GitHub App ou o Lucas adicionar os dois arquivos manualmente em .github/workflows/. (Ele confirmou em 2026-12-12 que todos os repos estão em "all access" no GitHub App; mesmo assim o 403 aconteceu — não culpe a configuração dele sem evidência.)
3. **Licença do TTS pt-BR local** — conferir/registrar a licença do modelo/voz usados antes de tratar como definitivo (não verificado nesta montagem qual modelo é).
4. **Rename GalaxyEdition** — só com grafia confirmada e sinal dele. Idem "GalaxyTeam" depois.
5. **APK** — futuro, depois de Windows/Linux sólidos. (A linha privada já teve Android nativo Kotlin v1.5–v1.7 em outubro; não confundir com APK do editor público.)
6. **Relay de produção 6 commits atrás** (registrado 2026-11-27 no super-z-memoria) — não verificado se já foi atualizado; deploy só com pedido explícito dele.
7. Relação/merge entre a linha pública (galaxycut) e a privada (galaxycut-ai): **não verificado/decidido** neste documento. Não assuma que uma substitui a outra; pergunte ao Lucas antes de qualquer consolidação.

## 8. Documentos locais de referência (na máquina do Lucas/Muse)

Estes arquivos existem localmente e detalham tudo acima. Se você não tem acesso a eles, peça ao Lucas; não invente o conteúdo.

- analise-profunda-galaxycut.md — análise profunda de 2026-12-12 (resumo executivo, método, bugs, comparativo open source: Kdenlive, Shotcut, OpenShot, Olive, CapCut como padrão de expectativa).
- galaxyedition-partes/ — parciais dos especialistas: metodo-skills.md, arquitetura.md, bugs-qa.md, concorrencia.md, ux-desempenho.md, modulos-skills.md, fase1-baseline.md, fase1-desktop.md, fase1-export-audio.md, fase1-persistencia.md, fase1-seguranca-e2e.md. (O nome da pasta usa "galaxyedition" porque foi criada antes da correção de nomenclatura; o projeto continua sendo GalaxyCut.)
- analise-galaxycut-automacao-shorts.md — dá para automatizar os Shorts? (resposta, decomposição do formato, plano em fases).
- plano-galaxycut-fase1-mvp.md — plano detalhado da Fase 1 "gravei, montou" (peças existentes no código e onde moram: store.ts, types.ts, subtitles.ts, silence.ts, media.ts/mediaDB.ts, projects.ts, ExportDialog/exporter/exportEngine, testes vitest ao lado do código).

Mapa rápido do código do editor (do plano, confira no repo): projeto nasce 1080×1920 30 fps em src/lib/editor/store.ts; trilhas T-texto/V3/V2/V1/A3/A2/A1 (gameplay→V1, personagem→V2/V3, legendas/gancho→T-texto, música→A2, voz→A1); Clip em types.ts; undo via pushHistory (um push antes de montar = um Ctrl+Z desfaz tudo); Whisper local em subtitles.ts (transcribeTimeline, modelos tiny/base/small/medium, worker persistente, cancelável); gravação de voz em RecordDialog.tsx; detector de silêncio em silence.ts.

## 9. Próximos passos sugeridos (nesta ordem)

1. Leia o Atlas (link na seção 2) e a skill dynamic-shorts-style (repo galaxycut-skills) antes de propor qualquer coisa.
2. Confirme com o Lucas, em linguagem simples: (a) ele já testou montar/exportar um Short no notebook depois de 2026-12-12? (b) os workflows de CI já foram adicionados? (c) qual linha é a prioridade agora — editor público ou linha privada/autônoma?
3. Rode a suíte do galaxycut e confirme 288/288 no seu ambiente antes de mexer; se algo falhar, reporte com evidência, sem "consertar" no escuro.
4. Priorize o teste real dele no notebook (seção 7.1) e corrija o que ele encontrar — um passo pequeno por vez, com prova.
5. Só depois avance nas fases da automação (Fase 2 fotos de apoio, Fase 3 roteiro assistido), sempre com ele aprovando o resultado antes de exportar/publicar.
6. Ao fim de cada sessão relevante, grave a memória (super-z-memoria, rito da seção 3) com commit+push. Nunca grave credenciais em repo nenhum.
7. Não renomeie para GalaxyEdition, não crie GalaxyTeam, não faça deploy do relay e não publique nada nas contas dele sem sinal explícito.

## 10. Links (texto puro)

Atlas:
https://atlas-lg.vercel.app
https://github.com/lucasgabrieldevgg/atlas

Editor público (GalaxyCut):
https://github.com/lucasgabrieldevgg/galaxycut
https://galaxycut.vercel.app

Memória do agente (privado):
https://github.com/lucasgabrieldevgg/super-z-memoria

Linha privada/autônoma (privado):
https://github.com/lucasgabrieldevgg/galaxycut-ai

Skill de estilo dos Shorts:
https://github.com/lucasgabrieldevgg/galaxycut-skills

Releases públicas da linha privada:
https://github.com/lucasgabrieldevgg/galaxycut-ai-releases

Perfil do Lucas:
https://github.com/lucasgabrieldevgg

---

Fim do handoff. Se algo aqui contradisser o que o Lucas disser agora, o que ele disser agora vence — e atualize a memória com a correção.
