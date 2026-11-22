/**
 * GalaxyCut AI — Tools & Skills Registry (69 Official MCP Tools with General Subagents & System Execution) — [t85/P0] 68→69: audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques de sílaba; o campo MEDIU que NENHUMA das 12 ferramentas de áudio testadas existia: sem o áudio medido, toda sincronia sai proporcional) · [t71/F7b] 62→63: audio_enhance_voice (MELHORADOR DE ÁUDIO — a cadeia do editor orig na mão da IA, a agulha declarada na spec t67 §8.3) · [v1.7.7/campo] 63→66: timeline_remove_clip + plan_abort + plan_skip_step (OS TRÊS PEDIDOS DO CAMPO — a IA externa que editou o Short GTA 6 pediu delete de clipe e chave do deadlock de plano; evidência no txt de campo do Luke, 03/11) · [v1.7.11/campo] 66→68: timeline_capture_composite (o ESPELHO — o app dá os olhos ao frame) + media_list (a biblioteca INTEIRA na mão da IA)
 * [t38] local_models_status é a 50ª (read-only).
 * [t56] timeline_audit_visual é a 53ª: QA visual pré-export (read-only) — a
 * contagem acima acompanha a realidade medida na árvore (header honesto).
 * [t60] as 4 da PASTA DO AGENTE (pasta_status/list/import/export) são a 54ª-57ª:
 * INTERNAL-ONLY — nunca na ponte externa (PONTE_FORBIDDEN_TOOLS, Emenda A do GO).
 * [t64] timeline_capture_frame é a 58ª: OS OLHOS DO AGENTE (read-only) — o frame
 * do FONTE no tempo T, decodado no main e servido como JPEG base64 no bulk
 * (a ponte deriva ela pra IA externa SOZINHA; FORA do MUTATING).
 * Header re-medido honesto em cada entrega: a contagem REAL de name: manda.
 * [líder/rodada14] contagem unificada do merge t60×t56: 52 + 4 pasta + 1 audit = 57.
 * [t64/rodada15] 57 + capture_frame = 58.
 */

// [t32/P1] schema honesto: enums DERIVADOS do exportPresetMap (fonte única do t29) —
// zero 120fps/h265/prores/generate_thumbnail no catálogo do LLM.
import { SUPPORTED_FPS, mapExportPreset, type ExportPresetCodec } from '../editor/exportPresetMap';
// [t34] enums DERIVADOS VIVOS dos catálogos do motor (mesma lei da t32): o que
// o LLM vê e o que o render desenha são o MESMO array por construção.
import {
  EFFECT_CATALOG,
  TRANSITIONS,
  ANIMATIONS_IN,
  CAPTION_PRESETS,
} from '../editor/types';

const REAL_CODEC_ENUM: ExportPresetCodec[] = (['h264', 'h265', 'prores', 'webm', 'mkv', 'audio_only'] as ExportPresetCodec[])
  .filter((c) => mapExportPreset({ resolution: '1080p', fps: 30, codec: c }).supported);
const REAL_FPS_ENUM: number[] = [...SUPPORTED_FPS];

/** [t34] 25 efeitos reais do motor (EFFECT_CATALOG, render.ts applyPostEffects). */
const REAL_EFFECT_ENUM: string[] = EFFECT_CATALOG.map((e) => e.type);
/** [t34→r16/C3] 17 transições reais (TRANSITIONS, render.ts activeTransition) —
 * 9 da t34 + as 8 do Pacote Cinema (cinemaTransitions.ts, enum de tool
 * existente CRESCE, tool nova não nasce — d12 da spec r16). */
const REAL_TRANSITION_ENUM: string[] = TRANSITIONS.map((t) => t.type).filter((t) => t !== 'none');
/** [t34] 17 animações de entrada reais (ANIMATIONS_IN, ClipAnimation.inType). */
const REAL_ANIM_IN_ENUM: string[] = ANIMATIONS_IN.map((a) => a.type).filter((a) => a !== 'none');
/** [t34] 12 presets de legenda reais (CAPTION_PRESETS) + 'none' para desligar. */
const REAL_CAPTION_PRESET_ENUM: string[] = [...CAPTION_PRESETS.map((p) => p.id), 'none'];

export interface ToolDefinition {
  name: string;
  category: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, any>;
    required?: string[];
  };
}

export const GALAXYCUT_AI_TOOLS: ToolDefinition[] = [
  // -------------------------------------------------------------
  // 1. DECUPAGEM & RITMO (6 TOOLS)
  // -------------------------------------------------------------
  {
    name: 'timeline_split_clip',
    category: 'Decupagem & Ritmo',
    description: 'Divide um clipe de vídeo/áudio no timestamp informado',
    parameters: {
      type: 'object',
      properties: {
        clip_id: { type: 'string', description: 'ID do clipe alvo' },
        timestamp: { type: 'number', description: 'Segundo na timeline para corte' },
        reason: { type: 'string', description: 'Motivo editorial do corte' },
      },
      required: ['clip_id', 'timestamp'],
    },
  },
  {
    name: 'timeline_remove_silences',
    category: 'Decupagem & Ritmo',
    description: 'Auto-cut de cinema: detecta e corta silêncios e pausas mortas na trilha de voz (margem adaptativa por bloco; motion por diff de frames é v1.1). CONFERÊNCIA PÓS-EDIÇÃO (t66/d3): se houver transcrição prévia do clipe na sessão (subtitle_generate_word_sync target=clip_id) e modelo em cache, a tool re-transcreve o material EDITADO e compara com o esperado — data.verification traz confirmed|contradiction|skipped com as diferenças nomeadas. [t84/P0] Devolve o MAPA: data.speech_segments (trecho no arquivo ⇄ clip_id novo ⇄ tempos na timeline), data.removed_ranges (o que saiu), data.clips_created e data.new_duration_sec — o mapa também vai no summary',
    parameters: {
      type: 'object',
      properties: {
        threshold_db: { type: 'number', default: -32, description: 'Limite de silêncio em dB' },
        min_silence_duration: { type: 'number', default: 0.35, description: 'Duração mínima da pausa em segundos' },
        padding_ms: { type: 'number', default: 80, description: 'Margem de fala para evitar cortes bruscos' },
        padding_curve: { type: 'string', default: 'adaptive', description: "Régua da margem: 'adaptive' (default, r16) = a margem cresce com a pausa vizinha (clamp 0,5×–1,5× — pausa longa protege mais, jump-cut corta mais rente); 'fixed' = margem igual em toda fala (comportamento clássico)" },
        motion: { type: 'boolean', default: false, description: 'Cortar também onde NADA muda na imagem (diff de frames) — DECRETADO OFF no v1 (veredito r16/d5, isolamento do t64): se true, a tool recusa honesta explicando. Entra no v1.1.' },
        clip_id: { type: 'string', description: 'Clipe alvo (default: o primeiro com mídia na track 0)' },
        verify: { type: 'boolean', default: true, description: 'Conferência pós-edição (re-transcreve o editado e compara com a prévia — t66/d3); false desliga (a edição é aplicada sem conferência)' },
        confirmed: { type: 'boolean', default: false, description: 'O reenvio depois do SIM do usuário quando o corte passa de 20% do material. NÃO aprova sozinho: a aprovação precisa estar registrada na sessão (t82)' },
      },
    },
  },
  {
    name: 'timeline_remove_fillers',
    category: 'Decupagem & Ritmo',
    // [r17/t66·d3] REAL: antes era stub honesto que recusava — agora corta os
    // fillers COM A TRANSCRIÇÃO EM MÃOS (prévia da sessão) e CONFERE o editado.
    description: 'Remove vícios de linguagem e hesitações (éh, ah, hum, mm, uh…) CORTANDO OS TRECHOS do clipe com a transcrição word-level em mãos — rode subtitle_generate_word_sync com target=clip_id antes (a tool usa a transcrição em cache do clipe). Reconstrói o clipe mantendo os trechos entre fillers (mesmo motor do remove_silences) e roda a CONFERÊNCIA PÓS-EDIÇÃO (re-transcreve o editado e compara — data.verification confirmed|contradiction|skipped). [t84/P0] Devolve o MAPA (data.speech_segments: trecho ⇄ clip_id novo ⇄ tempos na timeline; data.removed_ranges; data.clips_created). Default conservador: só hesitações inequívocas; passe filler_words para ampliar (a conferência acusa se comer fala de verdade)',
    parameters: {
      type: 'object',
      properties: {
        filler_words: { type: 'array', items: { type: 'string' }, default: ['éh', 'eh', 'ah', 'ahn', 'ehn', 'hum', 'hmm', 'mm', 'uh', 'um'], description: 'Palavras a cortar (hesitações) — o default é conservador de propósito: palavras de conteúdo como "tipo"/"então"/"sabe" só entram se VOCÊ listar (a conferência pós-edição acusa excesso)' },
        clip_id: { type: 'string', description: 'Clipe alvo (default: o primeiro com mídia na track 0)' },
        margin_ms: { type: 'number', default: 50, description: 'Margem ao redor do filler para não comer a palavra vizinha' },
        verify: { type: 'boolean', default: true, description: 'Conferência pós-edição (re-transcreve o editado e compara com a prévia — t66/d3)' },
        confirmed: { type: 'boolean', default: false, description: 'O reenvio depois do SIM do usuário no gate broad-mutation (corte >20% do material). NÃO aprova sozinho: a aprovação precisa estar registrada na sessão (t82)' },
      },
    },
  },
  {
    name: 'timeline_reorder_clips',
    category: 'Decupagem & Ritmo',
    description: 'Reorganiza a sequência dos clipes na timeline para melhorar a narrativa',
    parameters: {
      type: 'object',
      properties: {
        ordered_clip_ids: { type: 'array', items: { type: 'string' }, description: 'Lista ordenada de IDs dos clipes' },
        reason: { type: 'string', description: 'Justificativa da reordenação' },
      },
      required: ['ordered_clip_ids'],
    },
  },
  {
    name: 'timeline_apply_pacing_curve',
    category: 'Decupagem & Ritmo',
    // [t90/P0] o schema prometia "cadência média de cortes" e o dispatch
    // aplicava 1,5× fixo ignorando alvo/preset. Agora a promessa é a
    // verdade do mecanismo: RETIME das tomadas (cuts_created: 0), teto por
    // preset e residual declarado quando o teto impede o alvo.
    description:
      'Acelera as tomadas da V1 até a cadência média alvo (RETIME — NÃO cria cortes novos: cuts_created=0, o número de cortes não muda; dividir um clipe contínuo produziria o mesmo vídeo). ' +
      'Sem target_avg_shot_duration_sec, o preset define: mrbeast_fast 1.6s (teto 2.5×) · educational_balanced 3.0s (1.75×) · cinematic_calm 6.0s (1.25×) · custom EXIGE o alvo. ' +
      'O retorno declara média antes/depois e o residual: se o teto do preset impedir o alvo, para chegar lá é preciso CORTAR conteúdo (timeline_remove_silences/timeline_remove_fillers) ou inserir b-roll — nenhuma velocidade resolve sem descartar material. ' +
      'Para uma curva explícita por trecho use segments [{start_sec,end_sec,speed}] (mutuamente exclusiva com o alvo médio).',
    parameters: {
      type: 'object',
      properties: {
        target_avg_shot_duration_sec: {
          type: 'number',
          minimum: 0.2,
          maximum: 30,
          description: 'Alvo em segundos por tomada (0.2–30). Vence o preset; sem ele o preset define o alvo',
        },
        style_preset: {
          type: 'string',
          enum: ['mrbeast_fast', 'educational_balanced', 'cinematic_calm', 'custom'],
          default: 'mrbeast_fast',
          description: 'Preset de ritmo (define alvo e teto de velocidade; custom exige target_avg_shot_duration_sec)',
        },
        segments: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              start_sec: { type: 'number' },
              end_sec: { type: 'number' },
              speed: { type: 'number' },
            },
            required: ['start_sec', 'end_sec', 'speed'],
          },
          description: 'Curva EXPLÍCITA por faixa de tempo na V1 (outra intenção; não combina com alvo médio)',
        },
      },
      required: [],
    },
  },
  {
    name: 'timeline_apply_speed_ramping',
    category: 'Decupagem & Ritmo',
    // [t82/P0] o schema dizia `speed_multiplier` (obrigatório) e o executor
    // lia `speed`/`speed_factor`: o agente pedia 2x e o app aplicava 1,5x,
    // em silêncio. Agora o nome canônico é o do schema e as 3 formas
    // (1 clipe · curva por segmentos · track inteira) estão declaradas.
    description:
      'Aplica curva de velocidade cinematográfica (speed ramp). [t92/P0] O TOM MUDA junto com a velocidade — o export toca o áudio com AudioBufferSourceNode, e não há time-stretch: o parametro preserve_pitch saiu do schema (prometer o que o motor não faz é bug). Três formas: (1) clip_id + speed_multiplier = UM clipe; (2) segments = curva seletiva por faixa de tempo na track V1 (start_sec/end_sec/speed) — não é abrangente; (3) SEM clip_id e SEM segments = a TRACK INTEIRA (abrangente: o gate exige o SIM do usuário registrado).',
    parameters: {
      type: 'object',
      properties: {
        clip_id: { type: 'string', description: 'Clipe alvo. OMITIR (e omitir segments) = a track inteira: mutação abrangente, o gate exige a aprovação do usuário' },
        speed_multiplier: { type: 'number', description: 'Multiplicador de velocidade (ex: 0.5 para câmera lenta, 2.0 para acelerado). speed/speed_factor também são aceitos' },
        segments: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              start_sec: { type: 'number' },
              end_sec: { type: 'number' },
              speed: { type: 'number' },
            },
            required: ['start_sec', 'end_sec', 'speed'],
          },
          description: 'Curva seletiva: velocidade por faixa de tempo na track V1 (não é abrangente: não exige gate)',
        },
        confirmed: { type: 'boolean', default: false, description: 'O reenvio depois do SIM do usuário no gate da track inteira. NÃO aprova sozinho: a aprovação precisa estar registrada na sessão' },
        // [t92/P0] preserve_pitch SAIU do schema: o motor não preserva o tom
        // (AudioBufferSourceNode muda o tom junto com a velocidade) e o schema
        // não pode prometer o que o motor não faz — a mesma classe do pacing
        // que prometia corte (t90) e do normalize que prometia 0 % (t89).
      },
      required: ['speed_multiplier'],
    },
  },
  {
    // [t51] pedido de campo: "o agente consegue LER a transcrição das legendas?"
    // — sim: esta tool devolve TODOS os clipes com o conteúdo REAL (texto das
    // legendas, posição, estilo, template do motion graphic, speed/zoom).
    name: 'timeline_get_clips',
    category: 'Decupagem & Ritmo',
    description:
      'Lista os clipes da timeline COM O CONTEÚDO REAL: id, nome, faixa, tempos, texto de legenda (transcrição), posição (x/y/frac_top — [t79] de TODO clipe, mídia e personagem inclusos, com posLock), zoom/volume, estilo, template de motion graphic, speed. Use para LER as legendas antes de editá-las (filtre por track_index=2 ou kind=caption), AUDITAR ONDE cada elemento senta no frame (as zonas da skill de estilo do usuário viraram conferíveis) ou inspecionar um clipe específico (clip_id).',
    parameters: {
      type: 'object',
      properties: {
        clip_id: { type: 'string', description: 'Detalhar só este clipe (opcional)' },
        track_index: { type: 'number', description: 'Filtrar por faixa: 0/1=visuais, 2=legendas, 3/4=áudio (opcional)' },
        kind: { type: 'string', enum: ['caption', 'motion', 'media', 'audio'], description: 'Filtrar por tipo (opcional)' },
        offset: { type: 'number', default: 0, description: '[t87] De qual clipe da página começar (o primeiro é 0) — a resposta declara total/filtered/returned/truncated e o next_offset quando sobrou' },
        limit: { type: 'number', default: 200, description: '[t87] Quantos clipes por página (1..200; o teto é o do payload da ponte)' },
      },
    },
  },
  {
    // [t65/d1] A PONTE AUTÔNOMA — a 59ª. O grito do dono: "o app não está
    // autônomo, eu tenho que fazer tudo" — ele arrastou o vídeo E o mp3 na
    // mão porque a IA só edita o que JÁ existe. Esta tool MONTA mídia da
    // sessão na timeline (o drop do agente). MUTANTE com gate t24 no molde
    // das irmãs; entra na PONTE sozinha (PONTE_EDITING_ACTIONS deriva do
    // registry — 53→54).
    name: 'timeline_add_clip',
    category: 'Decupagem & Ritmo',
    description:
      'Monta mídia DA BIBLIOTECA da sessão na timeline (o "arrastar" do agente): resolve pelo NOME exato (o mesmo do contexto/pasta_list), deriva a faixa pelo tipo (vídeo→V1, imagem→V2/b-roll, áudio→A1/trilha — ou informe track) e posiciona em start_sec SEM EMPILHAR (ponto ocupado → vão livre mais próximo, com nota). A duração é a REAL medida na importação (imagem: 4.8s). Incompatibilidade tipo↔faixa = recusa que ensina (mp3 é áudio — peça track A1). [t79] O clipe NASCE POSICIONADO: position/x/zoom_pct/volume/name aplicados NA CRIAÇÃO (posLock) — o passo extra de timeline_update_clip só quando você QUER mudar depois.',
    parameters: {
      type: 'object',
      properties: {
        media_name: { type: 'string', description: 'NOME exato da mídia na biblioteca da sessão (o contrato — mesmo nome que aparece no meu contexto de turno)' },
        track: { type: 'string', enum: ['V1', 'V2', 'T1', 'A1', 'A2'], description: 'Faixa explícita (default: deriva pelo tipo — vídeo→V1, imagem→V2, áudio→A1)' },
        start_sec: { type: 'number', description: 'Posição em segundos (default: fim da faixa alvo — nunca empilha)' },
        duration_sec: { type: 'number', description: 'Duração em segundos (default: a real medida; imagem 4.8s)' },
        in_point_sec: { type: 'number', description: 'Início do trecho na FONTE em segundos (default 0)' },
        out_point_sec: { type: 'number', description: 'Fim do trecho na FONTE em segundos (default: duração real)' },
        position: {
          type: 'string',
          description:
            "[t79] Posição vertical NA CRIAÇÃO: 'top' (0.18) | 'center' (0.5) | 'bottom' (0.81 — bottom-anchored) ou fração 0.02–0.98 do TOPO do frame. O clipe nasce TRAVADO (posLock). Exemplos: '0.20' (zona alta de fotos/b-roll), 'bottom' (personagem ancorado embaixo), '0.12' (logo largo no topo). As constantes exatas vêm da skill de estilo do usuário — o contrato ensina a régua.",
        },
        x: { type: 'number', description: '[t79] Posição horizontal na criação em fração do frame (−1..1; 0 = centro — o default)' },
        zoom_pct: { type: 'number', description: '[t79] Zoom na criação (40..200 — abaixo de 100 ENCOLHE sob contain-fit: logos/imagens largas na zona de topo; régua única com o export)' },
        volume: { type: 'number', description: '[t82] Ganho de áudio na criação (0..2.0 — 1 = unitário; uma cama de música típica nasce em 0.7 ≈ −3 dB; 0 = MUDO)' },
        name: { type: 'string', description: "[t79] Rótulo do clipe na timeline (default: nome da mídia). Use prefixo music_* na trilha (toda tool de áudio poupam music_*) — a cama de música já pode nascer renomeada, ex.: 'music_minha-trilha'" },
      },
      required: ['media_name'],
    },
  },
  {
    // [t67/d3] TRACKS CERTOS — a 60ª. O dono: "às vezes a trilha certa
    // AINDA NÃO EXISTE — 2ª camada de narração, música e SFX separados,
    // overlay próprio" (emenda mvv6dhcg0kvup). A faixa da skill dele pede
    // A1 voz · A2 música · A3 SFX — o A3 é o PRIMEIRO cliente desta tool.
    // MUTANTE no molde das irmãs; entra na PONTE sozinha (derivação viva).
    name: 'timeline_add_track',
    category: 'Decupagem & Ritmo',
    description:
      'Cria UMA faixa nova na timeline (a barra que ainda não existe): kind video → V3, V4… · audio → A3, A4… · text → T2… (a sequência continua por tipo). Use quando a trilha certa ainda não existe — 2ª narração, música e SFX separados, overlay próprio. Depois monte clipes nela com timeline_add_clip(track="A3") ou mova com timeline_update_clip(track="A3").',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['video', 'audio', 'text'], description: 'Tipo da faixa: video (V3…) · audio (A3… — faixa de SFX dedicada) · text (T2…)' },
        label: { type: 'string', description: 'Rótulo da barra na timeline (default: "A3 · Áudio" — o id · o tipo)' },
      },
      required: ['kind'],
    },
  },
  {
    // [t67/d4] TRACKS CERTOS — a 61ª. O `toggleTrack` da engine
    // (store.ts:965 — muted|hidden) exposto com SEMÂNTICA DE ATRIBUIÇÃO:
    // o agente DECLARA o estado que quer (muted: true), nunca um flip cego.
    // O label renomeia a barra. Uma tool, os 3 campos da barra.
    name: 'timeline_update_track',
    category: 'Decupagem & Ritmo',
    description:
      'Edita UMA faixa (por id: V1…A2, V3/A3/T2… extras): silencia (muted — o áudio da faixa sai do mix no export), esconde (hidden — a camada não desenha) e renomeia (label — o rótulo da barra). Atribuição declarada: muted:true LIGA o mudo (não é toggle). Só o que vier muda.',
    parameters: {
      type: 'object',
      properties: {
        track: { type: 'string', description: 'ID da faixa: V1 | V2 | T1 | A1 | A2 | extras (V3, A3, T2… — as reais estão no timeline_get_clips)' },
        muted: { type: 'boolean', description: 'true = a faixa sai do áudio do export (false = volta)' },
        hidden: { type: 'boolean', description: 'true = a camada não desenha no render (false = volta)' },
        label: { type: 'string', description: 'Novo rótulo da barra (ex.: "A1 · Narração do dono")' },
      },
      required: ['track'],
    },
  },
  {
    // [t67/d4] TRACKS CERTOS — a 62ª. A remoção COM GUARDA (o molde das
    // irmãs destrutivas): faixa com clipes exige remove_clips EXPLÍCITO;
    // espinha (as 5 estruturais) não se apaga; última do tipo fica. A
    // recusa EM SILÊNCIO da engine (store.ts:984-986) NÃO é o contrato do
    // agente — aqui toda recusa vem com o porquê e o caminho.
    name: 'timeline_remove_track',
    category: 'Decupagem & Ritmo',
    description:
      'Remove UMA faixa EXTRA (V3, A3, T2…). Guardas honestas: faixa estrutural (V1/V2/T1/A1/A2) não se apaga; faixa com clipes exige remove_clips:true (destrutivo auditável — os nomes vão pro worklog); a última faixa de um tipo fica. Faixas seguintes remapeiam sozinhas (os clipes nunca apontam pro nada).',
    parameters: {
      type: 'object',
      properties: {
        track: { type: 'string', description: 'ID da faixa extra a remover (V3, A3, T2… — espinha recusa com causa)' },
        remove_clips: { type: 'boolean', description: 'true = confirma apagar a faixa E os clipes dela (intenção explícita; default false = recusa ensinando se houver clipes)' },
      },
      required: ['track'],
    },
  },
  {
    // [v1.7.7/campo] O DELETAR QUE FALTAVA — a 66ª. O campo foi límpido
    // (skill v1.8, 03/11): "Não existe remover clipe nesta versão — testei
    // timeline_remove_clip, timeline_delete_clip, timeline_clear_track e
    // visual_remove_broll: nenhum existe". Um editor sem delete é um editor
    // onde todo erro é permanente — a IA inventou contorno (caractere
    // zero-width pra "apagar" texto, clipe estacionado em x:1 fora do
    // quadro) e o dono teve que apagar na mão. O molde é o da irmã
    // remove_track: remoção COM GUARDA (destrutivo auditável — os nomes
    // vão pro worklog), ids múltiplos num lote, recusa que ensina.
    name: 'timeline_remove_clip',
    category: 'Decupagem & Ritmo',
    description:
      'Remove UM ou VÁRIOS clipes por id (o "delete" do agente — pedido de campo v1.7.7): limpa o clipe errado, a legenda que sobrou, a foto que não devia estar ali. DESTRUTIVO auditável: os nomes de tudo que sai vão pro worklog (não existe delete silencioso). Passe clip_id OU clip_ids (lote — cada um resolvido por id, os inexistentes são reportados SEM abortar o lote). O que fica, fica: nada é re-cronometrado, as faixas e os vizinhos não se movem.',
    parameters: {
      type: 'object',
      properties: {
        clip_id: { type: 'string', description: 'ID do clipe a remover (o mesmo do timeline_get_clips)' },
        clip_ids: { type: 'array', items: { type: 'string' }, description: 'LOTE: ids múltiplos numa chamada (a cura da latência — 1 round-trip em vez de N)' },
        confirm: { type: 'boolean', description: 'true = o reenvio depois do SIM do usuário na 1ª chamada de um lote GRANDE ≥10 clipes (o gate devolve a lista e pede a confirmação; lotes pequenos executam direto, o worklog audita). NÃO aprova sozinho: a aprovação precisa estar registrada na sessão (t82)' },
      },
    },
  },
  {
    // [t51] a outra metade do pedido: "e modificá-las? individualmente? colocar
    // no lugar certo na preview?" — edição cirúrgica de UM clipe por id:
    // texto da legenda, tempos, posição (x/y fração do frame), estilo.
    name: 'timeline_update_clip',
    category: 'Decupagem & Ritmo',
    description:
      'Edita UM clipe individual (por id): corrige o TEXTO da legenda, move no tempo (start_sec), redimensiona (duration_sec), reposiciona na preview (position: top/center/bottom ou x/y em fração do frame — trava a posição do clipe), muda TODO o estilo da legenda ([v1.7.7] SIMETRIA COM A CRIAÇÃO: font, font_size, color, stroke_color, stroke_w, shadow, background, uppercase, bold, italic, highlight, highlight_color, highlight_anim — mudar contorno não exige mais recriar o clipe), speed/zoom da mídia, VOLUME do áudio (volume: 0..2.0 — 1 = ganho unitário, 0.7 ≈ −3 dB, 0 = MUDO; o campo REAL que a prévia e o export leem) e template/headline/cores do motion graphic. Os ids vêm do timeline_get_clips / ponte_get_context.',
    parameters: {
      type: 'object',
      properties: {
        clip_id: { type: 'string', description: 'ID do clipe a editar' },
        track: { type: 'string', description: "[t67/d2] MOVE o clipe de faixa: 'V1'|'V2'|'T1'|'A1'|'A2'|extras (V3, A3, T2… — as reais estão no timeline_get_clips). Compatibilidade por categoria: áudio→faixa de áudio, legenda→texto, código/mídia→vídeo; incompatível = recusa que ensina" },
        text: { type: 'string', description: 'Novo TEXTO (conteúdo da legenda)' },
        name: { type: 'string', description: 'Novo rótulo do clipe na timeline' },
        start_sec: { type: 'number', description: 'Novo início em segundos' },
        duration_sec: { type: 'number', description: 'Nova duração em segundos' },
        position: {
          type: 'string',
          description: "Posição vertical na preview: 'top' (0.18 do topo, acima da cabeça), 'center' (0.5), 'bottom' (0.81 do topo — bottom-anchored) — ou fração 0.02..0.98 do TOPO do frame como string (ex: '0.20' zona de fotos, '0.43' strip universal de legenda)",
        },
        x: { type: 'number', description: 'Posição horizontal em fração do frame (−1..1; 0 = centro — o default; ex: −0.6 desloca à esquerda)' },
        font_size: { type: 'number', description: 'Tamanho da fonte da legenda (px no espaço do projeto)' },
        color: { type: 'string', description: 'Cor do texto da legenda (hex, ex: #FFE600)' },
        background: { type: 'string', description: 'Cor da caixa de fundo da legenda (hex; "" vazio = sem caixa)' },
        uppercase: { type: 'boolean', description: 'Legenda em MAIÚSCULAS' },
        stroke_w: { type: 'number', description: 'Espessura do contorno do texto (0 = sem contorno)' },
        stroke_color: { type: 'string', description: '[v1.7.7/campo] Cor do CONTORNO do texto (hex, ex: #EF4444 para o texto de impacto da skill de estilo do dono) — a chave que faltava: mudar o contorno não exige mais recriar o clipe' },
        font: { type: 'string', description: '[v1.7.7/campo] Família da fonte (ex: "Anton, Impact, sans-serif" para texto de impacto; "Inter" padrão)' },
        shadow: { type: 'boolean', description: '[v1.7.7/campo] Sombra projetada do texto (true/false)' },
        bold: { type: 'boolean', description: '[v1.7.7/campo] Negrito' },
        italic: { type: 'boolean', description: '[v1.7.7/campo] Itálico' },
        highlight: { type: 'boolean', description: '[v1.7.7/campo] Destaca a palavra ativa (karaoke)' },
        highlight_color: { type: 'string', description: '[v1.7.7/campo] Cor do destaque karaoke (hex, ex: #FFD93D)' },
        highlight_anim: { type: 'string', description: '[v1.7.7/campo] Animação do destaque: none | pop | pulse | underline' },
        speed: { type: 'number', description: 'Velocidade da mídia (0.25..4, 1 = normal)' },
        zoom_pct: { type: 'number', description: 'Zoom/punch-in da mídia (40..200 — abaixo de 100 ENCOLHE sob o contain-fit: logo paisagem na zona de topo da skill; régua única com o export)' },
        volume: { type: 'number', description: 'Ganho de áudio do clipe (0..2.0 — 1 = unitário, 0.7 ≈ −3 dB, 2.0 = +6 dB, 0 = MUDO). Escreve no volume REAL: a prévia e o export leem o MESMO campo. Use pra nivelar a cama de música sob a voz (e volume 0 pra silenciar de vez).' },
        motion_template: { type: 'string', description: 'Template do motion graphic — 23 no catálogo: glitch_pop, spring_scale, neon_pulse, cinematic_title, word_pop, zoom_punch, badge_stamp, particle_burst, lower_third, counter_badge, impact_frame, chromatic_glitch, comic_wipe, kinetic_mask, counter_rich, logo_stinger, cinema_lower, comment_card, follow_cta, music_card, post_card, anamorphic_flare, liquid_glass' },
        motion_intensity: { type: 'number', description: '[t52] Amplitude do motion graphic: 0.25 suave · 1 padrão · 2 agressivo' },
        motion_easing: { type: 'string', enum: ['expo', 'back', 'spring', 'elastic', 'cubic'], description: '[t52] Curva da entrada/contagem (spring = física da mola)' },
        motion_direction: { type: 'string', enum: ['left', 'right', 'up', 'down'], description: '[t52] Eixo do wipe/máscara (comic_wipe, kinetic_mask)' },
        headline: { type: 'string', description: 'Texto do motion graphic' },
        notes: { type: 'string', description: 'Nota visível no painel de propriedades e no contexto' },
        deviation_reason: { type: 'string', description: 'OBRIGATÓRIO ao usar fora do passo corrente do plano aprovado: por que está desviando' },
      },
      required: ['clip_id'],
    },
  },
  {
    // [t56] QA visual pré-export — a lacuna da auditoria externa: NADA na
    // casa detectava os 8 defeitos ANTES do render. READ-ONLY de verdade
    // (não entra em MUTATING_TOOLS): o relatório ENSINA com endereço e
    // correção, quem muta são as tools de edição.
    name: 'timeline_audit_visual',
    category: 'Qualidade & Export',
    description:
      'QA visual pré-EXPORT (read-only): roda os 8 checks no estado REAL da timeline e devolve um relatório tipado com severidade (erro/aviso/info), endereço (clipe/segundo) e correção sugerida — NÃO corrige nada, só ensina. Checks: a1 texto_cortado (palavra indomável/altura) · a2 fora_do_canvas (bbox + safe-zone 5%) · a3 sobreposicao_de_legendas (cruzamento temporal na mesma faixa) · a4 contraste_baixo (WCAG só contra fundo determinável: caixa/fundo do template) · a5 cena_vazia (gaps na faixa 0, ≥30% = erro) · a6 video_sem_audio_com_narracao (vídeo mudado/silêncio sob legenda; ouve o PCM até 12 mídias/60s) · a7 dessincronia_de_legenda (word-sync: overflow/sobra morta/estrutural) · a8 audio_com_clipping (janelas de 50ms ao 0.995, clamp). Use ANTES de session_finish_and_render ou quando o usuário pedir "audita/confere antes de exportar"; leia data.findings e corrija com as tools de edição na sequência.',
    parameters: {
      type: 'object',
      properties: {
        checks: {
          type: 'array',
          items: { type: 'string', enum: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'] },
          description: 'Subconjunto de checks (default: as 8 todas)',
        },
        lang: { type: 'string', enum: ['pt', 'en', 'es'], description: 'Idioma do relatório (default pt)' },
        safe_zone_pct: { type: 'number', description: 'Margem de segurança das bordas em % (default 5)' },
        min_gap_sec: { type: 'number', description: 'Gap mínimo pra acusar cena vazia em s (default 1.0)' },
        aspect: { type: 'string', enum: ['16:9', '9:16', '1:1', '4:5', '21:9'], description: 'Fallback de formato quando o projeto não informa (default 16:9)' },
      },
    },
  },
  {
    // [t64] OS OLHOS DO AGENTE — a 58ª. READ-ONLY de verdade (não entra em
    // MUTATING_TOOLS): decoda o frame do FONTE registrado no tempo T e devolve
    // JPEG base64 ≤64KB ≤640px — o custo de token sob controle por construção.
    // A IA EXTERNA é quem VÊ (o bulk viaja no resultPayload da ponte; o LLM
    // interno lê só summary+data). O loop: audit→capture→see→fix→re-audit.
    name: 'timeline_capture_frame',
    category: 'Qualidade & Export',
    description: 'OS OLHOS DO AGENTE (read-only): captura o frame do FONTE do clipe no tempo T e devolve JPEG base64 (≤640px, ≤64KB) + metadados — a imagem viaja no campo bulk (a ponte externa entrega à IA que VÊ; no chat interno o result segue leve). Aceita o capture_address do relatório timeline_audit_visual ("clipId@segundos") — finding de legenda resolve pro vídeo ATIVO sob ele (o fundo que a IA julga) — ou clip_id/track_index + at_sec (tempo de TIMELINE, a régua do relatório). Use com timeline_audit_visual: audit → capture (o endereço de cada finding) → VEJA o frame → corrija com as tools de edição → re-audit. Cache em disco (mesma fonte+tempo = mesmo frame, reutilize), rate-limit 8 decodes/180s (cache não conta). O frame é do FONTE, não da composição renderizada. O fonte em disco resolve pela CASCATA DE 4 CANAIS (a ordem do remap t62: blob: vivo > a ÂNCORA do save mediaLocalPath > mediaName > name) — mídia re-aberta após restart TAMBÉM tem olhos: a âncora gravada no save aponta pro arquivo que seguiu vivo em disco (o resultado conta o canal que abriu).',
    parameters: {
      type: 'object',
      properties: {
        address: { type: 'string', description: 'capture_address do finding do timeline_audit_visual — formato "clipId@segundos" (ex: "clip_3@12.34")' },
        clip_id: { type: 'string', description: 'clipe direto (com fonte de vídeo — o fonte resolve pela cascata: blob com caminho, a âncora do save, ou o nome na biblioteca)' },
        track_index: { type: 'number', description: 'faixa da timeline cobrindo at_sec (alternativa ao clip_id)' },
        at_sec: { type: 'number', description: 'tempo de TIMELINE em segundos (obrigatório com clip_id/track_index; sozinho captura o vídeo ativo naquele momento)' },
        width: { type: 'number', description: 'largura do JPEG em px (default 640; clamp [320,640] — 640 é o teto de custo)' },
      },
      // required vazio de PROPÓSITO: address OU (clip_id|track_index + at_sec)
      // — a validação semântica vive na tool e a recusa ENSINA os 4 caminhos.
    },
  },

  {
    // [v1.7.11/campo] O ESPELHO DO AGENTE — a prioridade nº 1 da avaliação do
    // short GTA 6: a IA editava CEGA (capture_frame devolve o FONTE; o dono
    // reprovou 2× o que ela não tinha como ver). READ-ONLY de verdade (não
    // entra em MUTATING_TOOLS): compõe o frame MONTADO pelo MESMO drawFrame
    // da prévia e do export — fundo + poses + imagens + legendas + código.
    name: 'timeline_capture_composite',
    category: 'Qualidade & Export',
    description:
      'O ESPELHO DO AGENTE (read-only): captura o frame COMPOSTO da timeline em at_sec — fundo + personagem + imagens + legendas + motion graphics, EXATAMENTE como o export renderiza (o MESMO compositor do preview/export, canvas 480px) — e devolve JPEG base64 (≤64KB) no campo bulk. Use DEPOIS de montar/estilar e ANTES de mostrar pro usuário: capture → VEJA (tamanho, contraste, posição, poluição) → corrija com as tools de edição → capture de novo. Diferente do timeline_capture_frame (que traz o FONTE cru pra julgar o fundo), este traz a COMPOSIÇÃO inteira — é o "como está ficando". Avisos honestos: mídia sem arquivo na biblioteca entra como placeholder declarado no espelho.',
    parameters: {
      type: 'object',
      properties: {
        at_sec: { type: 'number', description: 'instante de TIMELINE em segundos a compor (obrigatório — ex.: 1.5, 7.4, 17.9)' },
        width: { type: 'number', description: 'largura do JPEG em px (default 480; clamp [320, 640] — julgamento visual, não master)' },
      },
      required: ['at_sec'],
    },
  },

  // -------------------------------------------------------------
  // 2. SUB-AGENTES & SISTEMA EXTERNO (2 TOOLS NOVAS)
  // -------------------------------------------------------------
  {
    name: 'subagent_delegate_task',
    category: 'Sub-Agentes & Delegação',
    description: 'Delega uma tarefa especializada (Pesquisa de Roteiro, Código Motion Graphics, Sound Design ou Revisão de Visão) para um Sub-Agente específico',
    parameters: {
      type: 'object',
      properties: {
        role: {
          type: 'string',
          enum: ['research_script', 'motion_graphics_coder', 'sound_designer', 'vision_reviewer', 'audio_transcriber', 'general_assistant'],
          description: 'Função especializada do sub-agente',
        },
        task_instruction: { type: 'string', description: 'Instrução clara e detalhada para o sub-agente' },
        context_payload: { type: 'object', description: 'Dados contextuais relevantes (trechos da timeline, transcrição, etc)' },
      },
      required: ['role', 'task_instruction'],
    },
  },
  {
    name: 'system_run_command',
    category: 'Sub-Agentes & Delegação',
    description: 'Executa comandos locais ou scripts de checagem de ambiente/FFmpeg no computador do usuário',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Comando shell/terminal a ser executado' },
        reason: { type: 'string', description: 'Por que o comando é necessário para a edição' },
      },
      required: ['command'],
    },
  },

  // -------------------------------------------------------------
  // 3. ANIMAÇÕES EM CÓDIGO / VIDEO-AS-CODE (6 TOOLS)
  // -------------------------------------------------------------
  {
    name: 'code_generate_motion_graphic',
    category: 'Animação em Código',
    description: 'Escreve e compila componente React/Canvas animado frame a frame',
    parameters: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['lower_third', 'counter_badge', 'notification_popup', 'particle_burst', 'cinematic_title', 'word_pop', 'zoom_punch', 'badge_stamp', 'custom_tsx'] },
        title: { type: 'string' },
        subtitle: { type: 'string' },
        target_timestamp: { type: 'number' },
        duration_sec: { type: 'number', default: 4.0 },
        theme_colors: { type: 'object', properties: { primary: { type: 'string' }, secondary: { type: 'string' } } },
      },
      required: ['type', 'title', 'target_timestamp'],
    },
  },
  {
    name: 'code_generate_animated_chart',
    category: 'Animação em Código',
    description: 'Gera gráfico animado em código (barras, linhas, crypto/trading) com aceleração física',
    parameters: {
      type: 'object',
      properties: {
        chart_type: { type: 'string', enum: ['bar_chart', 'line_growth', 'pie_donut', 'crypto_candlestick'] },
        data_labels: { type: 'array', items: { type: 'string' } },
        data_values: { type: 'array', items: { type: 'number' } },
        target_timestamp: { type: 'number' },
        duration_sec: { type: 'number', default: 5.0 },
      },
      required: ['chart_type', 'data_labels', 'data_values', 'target_timestamp'],
    },
  },
  {
    name: 'code_generate_map_route',
    category: 'Animação em Código',
    description: 'Cria animação de mapa vetorial com traçado de rota dinâmica e ícone de veículo',
    parameters: {
      type: 'object',
      properties: {
        from_location: { type: 'string' },
        to_location: { type: 'string' },
        vehicle_icon: { type: 'string', enum: ['plane', 'car', 'pin'], default: 'plane' },
        target_timestamp: { type: 'number' },
        duration_sec: { type: 'number', default: 4.5 },
      },
      required: ['from_location', 'to_location', 'target_timestamp'],
    },
  },
  {
    name: 'code_generate_kinetic_typography',
    category: 'Animação em Código',
    // [t52] enum = catálogo REAL do codeLayer (16) — typewriter SAIU:
    // prometia o que não desenhava (normTemplate rejeitava → fallback
    // silencioso; errata de honestidade da família t12/t13).
    description: 'Cria título cinético com física de verdade (spring/damped paramétrica), impacto, glitch, quadrinhos, máscara por palavra, contador rico ou bumper de abertura — 16 templates',
    parameters: {
      type: 'object',
      properties: {
        headline: { type: 'string' },
        animation_style: { type: 'string', enum: ['neon_pulse', 'glitch_pop', 'spring_scale', 'cinematic_title', 'word_pop', 'zoom_punch', 'badge_stamp', 'particle_burst', 'lower_third', 'counter_badge', 'impact_frame', 'chromatic_glitch', 'comic_wipe', 'kinetic_mask', 'counter_rich', 'logo_stinger', 'cinema_lower', 'comment_card', 'follow_cta', 'music_card', 'post_card', 'anamorphic_flare', 'liquid_glass'] },
        target_timestamp: { type: 'number' },
        duration_sec: { type: 'number', default: 3.5 },
      },
      required: ['headline', 'animation_style', 'target_timestamp'],
    },
  },
  {
    name: 'code_inspect_animation_frame',
    category: 'Animação em Código',
    description: 'Inspeciona visualmente um frame específico da animação gerada para validação de layout',
    parameters: {
      type: 'object',
      properties: {
        animation_id: { type: 'string' },
        frame_number: { type: 'number' },
      },
      required: ['animation_id', 'frame_number'],
    },
  },
  {
    name: 'code_inject_to_timeline_track',
    category: 'Animação em Código',
    // [t43] schema ↔ handler ALINHADOS (fim das 6 falhas do teste real):
    // tsx_code é o obrigatório de verdade; element_id morreu (nunca foi lido);
    // deviation_reason documentado AQUI (o gate do plan mode exige ao desviar).
    description:
      'Insere um motion graphic de código na faixa visual da timeline (V1/V2). O clipe aparece na preview E no vídeo exportado (camada de código do motor). Gere o código antes com code_generate_kinetic_typography e injete o TSX completo.',
    parameters: {
      type: 'object',
      properties: {
        tsx_code: { type: 'string', description: 'Componente React/TSX completo (export default; anime com useCurrentFrame; sem Math.random/Date.now)' },
        duration_sec: { type: 'number', description: 'Duração em segundos (default 3)' },
        start_sec: { type: 'number', description: 'Início em segundos na timeline (omitir = anexa no fim da faixa)' },
        track_index: { type: 'number', default: 1, description: 'Faixa visual: 0 = V1 (sobre o vídeo), 1 = V2 (sobreposição, default)' },
        headline: { type: 'string', description: 'Texto exibido (opcional — se omitir, extraio do tsx_code)' },
        animation_style: { type: 'string', enum: ['glitch_pop', 'spring_scale', 'neon_pulse', 'cinematic_title', 'word_pop', 'zoom_punch', 'badge_stamp', 'particle_burst', 'lower_third', 'counter_badge', 'impact_frame', 'chromatic_glitch', 'comic_wipe', 'kinetic_mask', 'counter_rich', 'logo_stinger', 'cinema_lower', 'comment_card', 'follow_cta', 'music_card', 'post_card', 'anamorphic_flare', 'liquid_glass'], description: 'Template do motion graphic (opcional — default: fallback com fade+scale). Cinematográficos t51: cinematic_title (letterbox+tracking dourado), word_pop (palavra a palavra com caixa), zoom_punch (impacto com speed-lines), badge_stamp (selo carimbado+shine), particle_burst (partículas+glow), lower_third (barra de broadcast), counter_badge (contador com anel). Motion cinema t52: impact_frame (golpes ritmados+hold-frames), chromatic_glitch (aberração RGB+scanlines), comic_wipe (painéis ink+halftone), kinetic_mask (máscara por palavra), counter_rich (contador com easing/prefixo/sufixo), logo_stinger (bumper de abertura). Pacote cinema r16 (HyperFrames Apache-2, ver NOTICE.md): cinema_lower (lower-third dark glass+filete dourado+shine), comment_card (comentário com avatar+likes — countTo), follow_cta (botão FOLLOW→FOLLOWING com elastic — countTo=seguidores), music_card (card de música com vinil+progresso), post_card (print de post com selo verificado), anamorphic_flare (streaks azuis+bloom aditivo), liquid_glass (cápsula frost iOS com specular vagueando)' },
        intensity: { type: 'number', description: '[t52] Amplitude global do efeito: 0.25 suave · 1 padrão · 2 agressivo (opcional)' },
        easing: { type: 'string', enum: ['expo', 'back', 'spring', 'elastic', 'cubic'], description: '[t52] Curva da entrada/contagem — spring usa a física paramétrica (opcional)' },
        direction: { type: 'string', enum: ['left', 'right', 'up', 'down'], description: '[t52] Eixo do wipe/máscara — comic_wipe e kinetic_mask (opcional)' },
        name: { type: 'string', description: 'Rótulo do clipe na timeline (opcional)' },
        deviation_reason: { type: 'string', description: 'OBRIGATÓRIO ao usar fora do passo corrente do plano aprovado: por que está desviando' },
      },
      required: ['tsx_code', 'duration_sec'],
    },
  },

  // -------------------------------------------------------------
  // 4. VISÃO, ENQUADRAMENTO & B-ROLL (7 TOOLS)
  // -------------------------------------------------------------
  {
    name: 'visual_insert_broll',
    category: 'Visão & B-Roll',
    // [t39] REAL: busca t36 (imagem primeiro — pedido literal do Luke) →
    // download com etiqueta de direitos → CLIPE na V2.
    // [t59] COPILOTO V3 P2: +keyword — o TEMPO vem da PALAVRA falada
    // (word-sync t43 lido da timeline ou words do turno): "b-roll de
    // cidade quando ele fala cidade" sem adivinhar timestamp.
    description:
      'Busca no stock, baixa com etiqueta de direitos e INSERE o b-roll (imagem ou vídeo) como clipe real na trilha V2. COM keyword: o tempo de cada inserção vem da PALAVRA transcrita (ex.: keyword "cidade" acha cada "cidade" na fala e cobre com b-roll) — rode subtitle_generate_word_sync/legendas antes ou passe words; SEM keyword: use start_timestamp. [t79] O b-roll NASCE posicionado: position/x/zoom_pct aplicados NA CRIAÇÃO (ex.: position "0.20" — a zona alta do frame).',
    parameters: {
      type: 'object',
      properties: {
        search_query: { type: 'string', description: 'Tema visual para buscar na biblioteca de stock (ex.: "cidade ao amanhecer") — padrão: a própria keyword' },
        keyword: { type: 'string', description: 'Palavra DA FALA no tempo da qual o b-roll entra (ex.: "cidade") — casa com a transcrição word-level; usa as legendas da timeline com words (t59) ou words/segments passados no params' },
        max_insertions: { type: 'number', default: 1, description: 'Quantas ocorrências da keyword cobrir (1 = só a primeira; 0/negativo = 1)' },
        start_timestamp: { type: 'number', description: 'Início em s — obrigatório SOMENTE sem keyword (com keyword o tempo vem da palavra)' },
        duration: { type: 'number', default: 3.0, description: 'Duração do clipe de b-roll em segundos' },
        track_index: { type: 'number', default: 1, description: '1 = V2 (sobreposição, por cima da V1 no export); 0 = V1' },
        media_kind: { type: 'string', enum: ['image', 'video'], description: 'image (padrão: prioridade de campo) ou video — sem o parâmetro, tenta imagem primeiro e vídeo como plano B' },
        words: { type: 'array', description: '[{w,start,end}] absolutos do subtitle_generate_word_sync (opcional — sem isto usa as legendas com words da timeline)' },
        segments: { type: 'array', description: 'segments com words embutidos do word-sync (opcional, mesma forma do subtitle_apply_preset)' },
        position: {
          type: 'string',
          description:
            "[t79] Posição vertical NA CRIAÇÃO: 'top' (0.18) | 'center' (0.5) | 'bottom' (0.81) ou fração 0.02–0.98 do TOPO do frame — o clipe nasce TRAVADO (posLock). Ex.: '0.20' para a zona alta do frame.",
        },
        x: { type: 'number', description: '[t79] Posição horizontal na criação (−1..1; 0 = centro — o default)' },
        zoom_pct: { type: 'number', description: '[t79] Zoom na criação (40..200 — abaixo de 100 encolhe: logos/imagens largas; régua única com o export)' },
      },
      required: ['search_query'],
    },
  },
  {
    name: 'visual_apply_punch_in',
    category: 'Visão & B-Roll',
    description: 'Aplica zoom de impacto (punch-in) para quebrar monotonia ou enfatizar momentos chave',
    parameters: {
      type: 'object',
      properties: {
        clip_id: { type: 'string' },
        start_timestamp: { type: 'number' },
        duration: { type: 'number', default: 2.5 },
        zoom_scale: { type: 'number', default: 1.25 },
        anchor: { type: 'string', enum: ['center', 'top', 'face_track'], default: 'face_track' },
      },
      required: ['clip_id', 'start_timestamp'],
    },
  },
  {
    name: 'visual_apply_effect',
    category: 'Efeitos & Transições',
    description: `Aplica um dos ${REAL_EFFECT_ENUM.length} efeitos visuais REAIS do motor (shake, glitch, vhs, glow, noir, tealOrange, filmGrain, cyberpunk…) num clipe — desenha no preview e no export`,
    parameters: {
      type: 'object',
      properties: {
        clip_id: { type: 'string', description: 'ID do clipe alvo' },
        effect: { type: 'string', enum: REAL_EFFECT_ENUM, description: 'Efeito do catálogo real do motor' },
        intensity: { type: 'number', default: 1, description: '0..2 (1 = padrão)' },
        speed: { type: 'number', default: 1, description: '0.1..3 (1 = normal)' },
        start: { type: 'number', default: 0, description: 'Início relativo ao clipe em segundos' },
        duration: { type: 'number', description: 'Duração do efeito em segundos (omitir = clipe inteiro)' },
        reason: { type: 'string', description: 'Motivo editorial (por que este efeito aqui)' },
      },
      required: ['clip_id', 'effect'],
    },
  },
  {
    name: 'timeline_apply_transition',
    category: 'Efeitos & Transições',
    description: `Aplica transição de junção (dissolve, fade, slideLeft/slideRight, wipeLeft/wipeRight, zoom, flash, blurIn — e as 8 do Pacote Cinema: whipPan, dollyZoom, beatFreezeCut, dissolveFilm, pushUp, radial, scalePunch, blurCross) na entrada de um clipe, ou animação de entrada (zoomIn, spinIn, popIn, typewriter…) quando não há clipe anterior na trilha`,
    parameters: {
      type: 'object',
      properties: {
        clip_id: { type: 'string', description: 'ID do clipe alvo' },
        kind: { type: 'string', enum: ['transition', 'entrance_animation'], default: 'transition', description: 'transition = junção com o clipe anterior; entrance_animation = anima a entrada do próprio clipe' },
        transition: { type: 'string', enum: REAL_TRANSITION_ENUM, description: 'Transição real do catálogo (kind=transition)' },
        animation: { type: 'string', enum: REAL_ANIM_IN_ENUM, description: 'Animação de entrada real (kind=entrance_animation)' },
        duration: { type: 'number', default: 0.5, description: 'Duração em segundos (clamp: transição até 50% do clipe; animação 0.1..3)' },
        delay: { type: 'number', description: '[v1.7.11] kind=entrance_animation: espera em segundos ANTES da animação começar (0..10, contado do início do clipe). Use pra casar a animação com a PALAVRA sem atrasar o clipe — ex.: clipe nasce em 0.70s, delay 0.35 → o giro começa em 1.05s' },
        reason: { type: 'string', description: 'Motivo editorial' },
      },
      required: ['clip_id'],
    },
  },
  {
    name: 'visual_add_overlay_sticker',
    category: 'Visão & B-Roll',
    // [t39] REAL: o emoji vira clipe overlay NA T1 (drawTextLayer desenha
    // o glyph) com posição travada — e o 'none' das legendas NÃO apaga.
    description: 'Insere sticker/emoji REAL como overlay flutuante sobre o vídeo (fire 🔥, rocket 🚀, money 💰, laughing 😂, star ⭐, mind_blown 🤯, hundred 💯, clap 👏, party 🎉, eyes 👀, check ✅, arrow_up 📈, warning ⚠️ — ou o emoji literal)',
    parameters: {
      type: 'object',
      properties: {
        sticker_name: { type: 'string', description: 'Nome do catálogo (fire, rocket, money, …) ou emoji literal' },
        start_timestamp: { type: 'number' },
        duration: { type: 'number', default: 2.0 },
        position: { type: 'string', enum: ['center', 'bottom_right', 'top_left', 'free'], description: 'free aceita x/y (-1..1)' },
        x: { type: 'number', description: 'posição horizontal -1..1 (position=free)' },
        y: { type: 'number', description: 'posição vertical -1..1 (position=free)' },
      },
      required: ['sticker_name', 'start_timestamp'],
    },
  },
  {
    name: 'visual_auto_reframe_vertical',
    category: 'Visão & B-Roll',
    description: 'Reenquadra vídeo para qualquer formato (9:16, 1:1, 4:5, 21:9, personalizado) rastreando o ponto de interesse',
    parameters: {
      type: 'object',
      properties: {
        target_aspect_ratio: { type: 'string', enum: ['9:16', '16:9', '1:1', '4:5', '21:9', '9:18', 'custom'], default: '9:16' },
        custom_width: { type: 'number' },
        custom_height: { type: 'number' },
        fill_mode: { type: 'string', enum: ['face_track_crop', 'blurred_background_pad', 'fit_letterbox'], default: 'face_track_crop' },
      },
    },
  },
  {
    name: 'visual_apply_color_grading',
    category: 'Visão & B-Roll',
    // [t39] REAL: os 5 presets escrevem nos campos de cor REAIS do clipe
    // (buildEvaluatedFilter compõe — preview≡export) e o .cube tem parser
    // honesto + aplicação por pixel.
    description: 'Aplica color grading REAL por clipe: um dos 5 presets (transformações nos campos de cor que o render desenha) ou LUT .cube parseada de verdade (lut_content). none remove o grading',
    parameters: {
      type: 'object',
      properties: {
        preset: { type: 'string', enum: ['teal_orange', 'cyberpunk', 'warm_cinema', 'clean_punch', 'black_white_high_contrast', 'none'], description: 'none = remover o grading' },
        lut_path: { type: 'string', description: 'Caminho do .cube — o harness não lê arquivos locais: use lut_content com o texto do arquivo' },
        lut_content: { type: 'string', description: 'Conteúdo do arquivo .cube (LUT_3D_SIZE + tabela N³ linhas) colado na íntegra — parse REAL, erro = honest-fail com direção' },
        clip_id: { type: 'string', description: 'Aplica a um clipe específico; SEM o parâmetro = TODOS os clipes de vídeo/imagen de V1/V2' },
        intensity: { type: 'number', default: 0.8, description: '0 = neutro, 0.8 = look desenhado, até 2 = exagerado' },
      },
      required: [],
    },
  },
  {
    name: 'visual_apply_smart_blur',
    category: 'Visão & B-Roll',
    description: 'Aplica desfoque em áreas confidenciais (senhas em tela, placas ou rostos)',
    parameters: {
      type: 'object',
      properties: {
        region_type: { type: 'string', enum: ['credentials_screen', 'face', 'license_plate', 'custom_box'] },
        start_timestamp: { type: 'number' },
        duration: { type: 'number' },
        box_coords: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' } } },
      },
      required: ['region_type', 'start_timestamp', 'duration'],
    },
  },
  {
    name: 'visual_inspect_frame',
    category: 'Visão & B-Roll',
    description: 'Captura um snapshot do player e avalia enquadramento, contraste e leitura visual',
    parameters: {
      type: 'object',
      properties: {
        timestamp: { type: 'number' },
      },
      required: ['timestamp'],
    },
  },

  // -------------------------------------------------------------
  // 5. SOUND DESIGN & ÁUDIO (6 TOOLS)
  // -------------------------------------------------------------
  {
    name: 'audio_insert_sfx',
    category: 'Sound Design & Áudio',
    // [t48] REAL: síntese determinística no app (LCG — sem arquivo externo);
    // entra como clipe de áudio REAL na A2 · Efeitos e o export mistura
    // (renderAudioMix, régua t29).
    description: 'Insere efeito sonoro REAL sintetizado no app (Whoosh, Pop, Boom, Coin, Glitch, Ding — 8 tipos determinísticos) no segundo exato: clipe de áudio na faixa A2 · Efeitos que a prévia toca e o export mistura de verdade',
    parameters: {
      type: 'object',
      properties: {
        sfx_type: { type: 'string', enum: ['whoosh_fast', 'whoosh_deep', 'pop_bubble', 'boom_impact', 'ding_bell', 'record_scratch', 'mouse_click', 'glitch_digital'] },
        timestamp: { type: 'number' },
        volume_db: { type: 'number', default: -6 },
      },
      required: ['sfx_type', 'timestamp'],
    },
  },
  {
    name: 'audio_add_background_music',
    category: 'Sound Design & Áudio',
    // [t48] REAL: trilha PROCEDURAL por mood (bpm/acordes/arranjo locais),
    // tamanho do span da timeline, LUFS BS.1770-4 medido e normalizado ao
    // alvo — clipe REAL na A1 · Trilha.
    description: 'Adiciona trilha sonora PROCEDURAL no clima pedido (5 moods com BPM e harmonia próprios, gerada 100% no app), cobrindo o span da timeline, com loudness MEDIDO (BS.1770-4) e normalizado ao volume_lufs pedido — clipe de áudio REAL na A1 · Trilha',
    parameters: {
      type: 'object',
      properties: {
        genre_or_mood: { type: 'string', enum: ['lofi_chill', 'cinematic_epic', 'electronic_hype', 'acoustic_happy', 'suspense_dark'] },
        volume_lufs: { type: 'number', default: -24 },
        loop_to_fit: { type: 'boolean', default: true },
      },
      required: ['genre_or_mood'],
    },
  },
  {
    name: 'audio_apply_auto_ducking',
    category: 'Sound Design & Áudio',
    // [t48] REAL: fala de word-sync das legendas (ou VAD RMS no PCM);
    // curva = UM polígono de ganho (lib pura) que o renderAudioMix agenda
    // no export e o playback avalia na prévia — música se curva, não some.
    description: 'Abaixa automaticamente o volume da música de fundo durante os trechos de fala (tempos das palavras das legendas, ou detecção RMS no PCM sem legendas) — curva de ganho REAL aplicada na mixagem do export e na prévia',
    parameters: {
      type: 'object',
      properties: {
        ducking_gain_db: { type: 'number', default: -14, description: 'Redução do volume em dB' },
        attack_ms: { type: 'number', default: 120 },
        release_ms: { type: 'number', default: 350 },
      },
    },
  },
  {
    name: 'audio_separate_stems',
    category: 'Sound Design & Áudio',
    // [t48] REAL com escopo HONESTO: DSP de canal-central/lateral + banda
    // vocal (karaoke clássico), NÃO modelo de IA; rebinda clipe de ÁUDIO
    // puro (vídeo é poupado — stem de vídeo apagaria a imagem).
    description: 'Isola a voz ou remove ruído de fundo por DSP REAL no PCM decodificado (eixo central/lateral estilo karaokê + banda vocal 180–5200 Hz + expansor de piso — método declarado, não é IA): o stem vira WAV novo na biblioteca e o clipe de áudio é rebindado; o original fica intacto',
    parameters: {
      type: 'object',
      properties: {
        target_track: { type: 'number', default: 0, description: 'Trilha do clipe de áudio alvo (A1=3 / A2=4; clipe de vídeo é poupado com explicação)' },
        mode: { type: 'string', enum: ['isolate_voice', 'remove_background_noise', 'extract_instrumental'], default: 'isolate_voice' },
      },
    },
  },
  {
    // [t85/P0] A ANÁLISE DE ÁUDIO — o que o campo MEDIU que não existia:
    // nenhuma das 12 ferramentas de áudio testadas respondia "não existe".
    // Sem audio medido, a sincronia sai PROPORCIONAL: a imagem entra onde
    // o agente chutou, o corte cai no meio da palavra, o b-roll cobre a
    // fala em vez de escalar no respiro.
    name: 'audio_analyze_peaks',
    category: 'Sound Design & Áudio',
    description:
      'MEDE o áudio de verdade (PCM decodificado) e devolve o mapa do som: envelope (RMS por janela em dBFS) · speech_segments (onde tem fala) · silences (os vãos, com o comprimento) · onsets (os ataques de sílaba). Use para cortar na pausa, entrar a imagem NA SÍLABA e escalar b-roll no respiro — em vez de estimar por proporção. clip_id = clipe da timeline (timeline_start/timeline_end já vêm nos tempos da timeline); media_name = item da aba Mídia. Sem argumento, analisa o primeiro clipe de voz da timeline.',
    parameters: {
      type: 'object',
      properties: {
        clip_id: { type: 'string', description: 'ID do clipe da timeline a analisar (o id vem do timeline_get_clips / ponte_get_context)' },
        media_name: { type: 'string', description: 'Nome (ou objectUrl) do item da biblioteca a analisar, quando o áudio ainda não está na timeline' },
        window_ms: { type: 'number', default: 25, description: 'Janela da análise em ms (default 25 = 40 janelas por segundo)' },
        threshold_db: { type: 'number', default: -32, description: 'Limiar do VAD em dBFS (abaixo disso é silêncio; default -32)' },
        min_silence_ms: { type: 'number', default: 250, description: 'O silêncio mínimo para contar como pausa, em ms (default 250)' },
      },
    },
  },
  {
    name: 'audio_normalize_loudness',
    category: 'Sound Design & Áudio',
    // [t48] REAL: mede LUFS de verdade (BS.1770-4, K-weighting + portões)
    // no PCM decodificado dos clipes de voz ALVO e escreve o ganho no
    // volume REAL do clipe — prévia e export leem o mesmo campo.
    // [t89/P0] ESCOPO = PREÇO: o campo viu 0 %/5 min porque a tool, sem
    // argumento, media a timeline inteira — arquivo-fonte por arquivo-fonte.
    // clip_id paga um clipe; track_index paga uma faixa; o retorno narra o
    // custo MEDIDO (PCM decodificado × relógio) e o schema avisa ANTES.
    description: 'Normaliza o volume da voz para o padrão de transmissão de plataformas: mede o LUFS REAL do PCM (BS.1770-4) e aplica o ganho no volume REAL do clipe — a prévia e o export leem o MESMO campo (música music_* e SFX sfx_* são poupados pela régua de voz). ESCOPO = PREÇO: sem clip_id/track_index mede TODOS os portadores de voz da timeline, decodificando o ARQUIVO-FONTE INTEIRO de cada um (em projeto longo isto leva MINUTOS — 5 min no campo, sem progresso); com clip_id mede SÓ aquele clipe (segundos), com track_index só aquela faixa. O retorno narra o custo MEDIDO (PCM decodificado × relógio) e dois clipes do MESMO arquivo pagam UM decode só.',
    parameters: {
      type: 'object',
      properties: {
        clip_id: { type: 'string', description: 'ID do clipe de voz a normalizar — o escopo BARATO (mede só este arquivo; os ids vêm do timeline_get_clips / ponte_get_context). Omitido = todos os portadores de voz (o custo da timeline inteira)' },
        track_index: { type: 'number', description: 'Faixa a normalizar (0/1 = visuais, 2 = legendas, 3/4 = áudio; as extras estão no timeline_get_clips). Alternativa a clip_id — os dois juntos são ambíguos' },
        target_lufs: { type: 'number', default: -14, description: 'Alvo em LUFS (clamp -36..-6; default -14, o padrão das plataformas)' },
      },
    },
  },
  {
    // [t71] O MELHORADOR DE ÁUDIO na mão da IA — a palavra do dono ratificada
    // ("o agente mesmo possa executar, copie somente a arquitetura do que
    // esse melhorador faz"): a cadeia EXATA do "Melhorar áudio" do editor
    // orig (audio.ts — highpass 85Hz corta ruído grave → compressor −24dB
    // suave → limitador −1.5dB → +20% de ganho), TRAVADA na constante
    // ENHANCE_CHAIN (audioTools) que o motor da sessão e o export offline
    // consomem. Molde t48 do normalize: escreve no campo REAL do clipe
    // (enhance) — a prévia e o export leem o MESMO campo, nunca duas
    // verdades. O toggle humano do ClipPropertiesPanel é conveniência que
    // lê o mesmo campo.
    name: 'audio_enhance_voice',
    category: 'Sound Design & Áudio',
    description:
      'Melhora o áudio da voz com a cadeia do editor original (Melhorar áudio — limpa o ruído): highpass 85Hz corta o ruído grave · compressor −24dB suaviza a dinâmica · limitador −1.5dB não deixa estourar · +20% de ganho. A arquitetura é FIXA (a do audio.ts do galaxycut — nada além, nada a menos): um comando, um resultado. Sem clip_id melhora TODOS os clipes de voz da timeline (trilha music_* e SFX sfx_* poupados); escreve no campo REAL do clipe — a prévia e o export leem o mesmo campo.',
    parameters: {
      type: 'object',
      properties: {
        clip_id: { type: 'string', description: 'ID do clipe específico a melhorar (default: todos os portadores de voz — os ids vêm do timeline_get_clips / ponte_get_context)' },
        enabled: { type: 'boolean', default: true, description: 'O estado do melhorador no clipe (default true = ligar; false = desligar — o mesmo gesto do toggle humano no painel de propriedades)' },
      },
    },
  },
  {
    name: 'audio_match_beat_to_cuts',
    category: 'Sound Design & Áudio',
    // [t39] REAL: picos de energia sobre PCM decodificado (janelas RMS +
    // sanidade de BPM) → splits nos tempos de beat.
    description: 'Detecta os beats da música de verdade (picos de energia do PCM, com BPM sanity 60-200) e divide o clipe da V1 nos tempos de corte alinhados ao ritmo',
    parameters: {
      type: 'object',
      properties: {
        music_track_index: { type: 'number', description: 'Trilha da música no harness (A1=3/A2=4); sem o parâmetro, acha a primeira faixa de áudio automaticamente' },
      },
    },
  },

  // -------------------------------------------------------------
  // 6. LEGENDAS & RETENÇÃO (4 TOOLS)
  // -------------------------------------------------------------
  {
    name: 'subtitle_generate_word_sync',
    category: 'Legendas & Retenção',
    // [t43] description honesta: o motor TEM Whisper word-level real — a tool
    // usa quando há mídia em memória; sem mídia, honest-fail com direção.
    // [r17/t66·d2] FONTE DECLARADA: target explícito + data.source no retorno —
    // a IA confia no que transcreveu porque o resultado DIZ a fonte (o campo
    // #157≡#138 provou que fonte implícita é fonte errada).
    description:
      'Transcrição word-level com tempos por palavra (Whisper local) com a FONTE DECLARADA no data.source. Requer mídia de áudio/vídeo na sessão — o modelo baixa sozinho na 1ª vez (~80 MB). target=timeline (default): transcreve o MIX da janela da timeline (tempos ABSOLUTOS da timeline, prontos para o subtitle_apply_preset) — use start_sec/end_sec para restringir a janela. target=clip_id: transcreve O ÁUDIO DAQUELE clipe (tempos no arquivo dele; o source traz clipStartSec para converter) — use para narração limpa de um clipe específico. [t83/P0] ORÇAMENTO: no Whisper wasm (sem o servidor local configurado) a transcrição custa ~6-8× o tempo real do áudio — uma janela grande é RECUSADA NA HORA (orçamento estourado, nada roda, a ponte não fica presa): nesse caso use target=clip_id (o clipe com fala), uma janela menor (start_sec/end_sec), o servidor Whisper local ou o modelo tiny. O retorno traz o CUSTO REAL (tempo de parede + razão medida nesta máquina). Guarda de alucinação embutida: words além da duração são clampadas/descartadas e fala sobre trecho mudo (RMS medido) não passa. Devolve segments [{text,start,end,words}]',
    parameters: {
      type: 'object',
      properties: {
        language: { type: 'string', default: 'pt' },
        words_per_batch: { type: 'number', default: 2, description: '1..4 palavras por caixinha — 1 = caixinha de palavra única (estilo hormozi/TikTok karaoke)' },
        target: { type: 'string', enum: ['timeline', 'clip_id'], default: 'timeline', description: 'timeline = o MIX do que se ouve na janela (default) · clip_id = o áudio daquele clipe específico' },
        clip_id: { type: 'string', description: 'Obrigatório quando target=clip_id — o id do clipe cujo áudio será transcrito' },
        start_sec: { type: 'number', description: 'Início da janela no modo timeline (default: início da timeline)' },
        end_sec: { type: 'number', description: 'Fim da janela no modo timeline (default: fim da timeline)' },
      },
    },
  },
  {
    name: 'subtitle_apply_preset',
    category: 'Legendas & Retenção',
    description: `Aplica um dos ${REAL_CAPTION_PRESET_ENUM.length - 1} presets visuais REAIS de legenda (seca, karaoke-suave, amarelo/TikTok, box-word, hormozi, typewriterStyle, cinema-box, comic, neon-glow, karaoke-verde, minimal, vermelho) — cria clipes de legenda a partir de segments, estiliza os existentes, ou desliga com 'none'`,
    parameters: {
      type: 'object',
      properties: {
        preset_id: { type: 'string', enum: REAL_CAPTION_PRESET_ENUM, description: 'Preset real do catálogo de legendas (ou none para desligar)' },
        segments: {
          type: 'array',
          description: 'Legendas a criar: [{text, start, end}] em segundos — use os tempos do subtitle_generate_word_sync/transcrição',
          items: { type: 'object', properties: { text: { type: 'string' }, start: { type: 'number' }, end: { type: 'number' } }, required: ['text', 'start', 'end'] },
        },
        custom_style_rules: { type: 'object', description: 'Overrides de estilo por cima do preset (chaves de TextProps, ex: size, color)' },
        include_styled: { type: 'boolean', description: '[v1.7.11] Restyle global: true = restila TAMBÉM os clipes com estilo custom editado individualmente (timeline_update_clip marca styleCustom). Default false = clipes custom são POUPADOS e listados no resultado (o contorno vermelho do impacto não morre mais no restyle). O karaokê (words) é preservado em qualquer caso' },
        position: {
          type: 'string',
          description:
            "Posição vertical das legendas: 'top' (acima da cabeça do personagem — ideal p/ Shorts 9:16 com rosto no centro), 'center', 'bottom' (padrão do editor), ou fração do TOPO do frame como string (ex: '0.18'). Trava a posição nos clipes desta chamada; sem o parâmetro segue a posição global do editor.",
        },
      },
      required: ['preset_id'],
    },
  },
  {
    name: 'subtitle_highlight_keywords',
    category: 'Legendas & Retenção',
    // [t48] REAL: keywords de impacto QUEIMADAS na legenda (highlightKeywords
    // no TextProps) — a drawTextLayer única desenha na prévia E no export;
    // cor acesa desde o nascedouro, pop no tempo da palavra (t43).
    description: 'Destaca termos chave (dinheiro, números, emoções — os MESMOS padrões dos emojis de retenção) QUEIMANDO-os na legenda: cor contrastante acesa o clipe inteiro + pop no tempo da palavra; desenhado pela mesma função na prévia e no export',
    parameters: {
      type: 'object',
      properties: {
        highlight_color: { type: 'string', default: '#FFE600' },
        animation: { type: 'string', enum: ['scale_bounce', 'box_fill', 'glow'], default: 'scale_bounce' },
      },
    },
  },
  {
    name: 'subtitle_insert_retention_emojis',
    category: 'Legendas & Retenção',
    // [t39] REAL: emojis NO TEMPO DA PALAVRA sobre o word-sync da t43.
    description: 'Insere emojis de retenção REAIS sincronizados com palavras de forte impacto (dinheiro/número/emoção) — no tempo da palavra, como overlays flutuantes que sobrevivem ao desligar legendas',
    parameters: {
      type: 'object',
      properties: {
        density: { type: 'string', enum: ['light', 'medium', 'heavy'], default: 'medium', description: 'Fração das keywords casadas que recebem emoji (25%/50%/80%)' },
        words: {
          type: 'array',
          description: 'Tempos por palavra [{w,start,end}] do subtitle_generate_word_sync — sem o parâmetro, usa os clipes de legenda existentes',
          items: { type: 'object', properties: { w: { type: 'string' }, start: { type: 'number' }, end: { type: 'number' } }, required: ['w', 'start'] },
        },
      },
    },
  },

  // -------------------------------------------------------------
  // 7. REVERSÃO DE ESTILO / STYLE DNA (3 TOOLS)
  // -------------------------------------------------------------
  {
    name: 'style_extract_from_finished_video',
    category: 'Engenharia Reversa (Style DNA)',
    // [t54/C3] REAL: mede a referência da BIBLIOTECA (PCM + frames em
    // canvas, lib styleAnalysis) e salva o DNA com provenance por campo.
    // A promessa "(MP4 ou YouTube)" morreu — YouTube é honest-fail (régua t36).
    description:
      'Extrai o Style DNA de um vídeo/áudio de referência IMPORTADO na aba Mídia (MP4/WebM/MOV/MP3): mede ritmo (cortes por silêncio/VAD), LUFS sem fala, ducking, densidade de SFX e paleta por histograma RGB; salva o perfil e devolve os números com o método de cada métrica. URL de YouTube não é baixada automaticamente — no desktop peça via system_run_command com ytgrap.',
    parameters: {
      type: 'object',
      properties: {
        reference_media_url: {
          type: 'string',
          description: 'objectUrl da mídia de referência na biblioteca (aba Mídia); aceita também o nome do arquivo',
        },
        reference_clip_id: {
          type: 'string',
          description: 'id de um clipe da timeline que aponte para a referência (alternativa ao url)',
        },
        video_path_or_url: {
          type: 'string',
          description: 'alias legado aceito (compatibilidade) — mesmo significado de reference_media_url',
        },
        style_name: { type: 'string', description: 'nome do DNA (ex.: "Estilo MrBeast")' },
        author: { type: 'string', description: 'autor/canal de origem (opcional)' },
      },
      required: ['style_name'],
    },
  },
  {
    name: 'style_export_user_project_dna',
    category: 'Engenharia Reversa (Style DNA)',
    // [t54/C3] REAL: assinatura EXATA da edição atual (fronteiras reais dos
    // clipes, TextProps vivos, clip.code da T1, music_*/sfx_*, ducking).
    description:
      'Exporta o Style DNA da SUA edição atual: cortes = fronteiras reais dos clipes, legendas = TextProps vivos, motion = clip.code, trilha/SFX = clipes music_*/sfx_*, ducking = polígono agendado. 100% medição doméstica (sem visão, sem download). O jeito de aprender com o que você já cortou.',
    parameters: {
      type: 'object',
      properties: {
        style_name: { type: 'string', description: 'nome do DNA do projeto (ex.: "Meu estilo de corte")' },
        creator_notes: { type: 'array', items: { type: 'string' }, description: 'regras de intenção do criador (viram creatorIntentRules)' },
        measure_lufs: { type: 'boolean', description: 'medir LUFS por clipe de voz (decode custa — default false, nada pago escondido)' },
      },
      required: ['style_name'],
    },
  },
  {
    name: 'style_apply_dna_to_timeline',
    category: 'Engenharia Reversa (Style DNA)',
    // [t54/C4] COREOGRAFIA REAL: 4 blocos (pacing · som · legendas · motion)
    // com funções JÁ existentes, chamada direta, um plano só (t24) — cada
    // passo logado, snapshot por passo alimenta o REVERTER (t25).
    description:
      'Aplica um Style DNA salvo à edição atual em 4 blocos coreografados (pacing: remove silêncios + adapta ritmo · som: trilha/ducking/normalize · legendas: preset + highlight · motion: paleta na T1) — adapt-not-force, cada passo no worklog, revertível pelo ciclo. dry_run devolve o previsto sem mutar.',
    parameters: {
      type: 'object',
      properties: {
        style_dna_id: { type: 'string', description: 'id do DNA salvo (extraído/exportado antes)' },
        style: { type: 'object', description: 'DNA inline (alternativa ao id — objeto StyleDnaMetrics)' },
        apply: {
          description: 'subconjunto de blocos: pacing | sound | subtitles | motion (array ou string separada por vírgula; default: tudo)',
        },
        dry_run: { type: 'boolean', description: 'devolve o que MUDARIA sem mutar nada (default false)' },
      },
      required: [],
    },
  },

  // -------------------------------------------------------------
  // 8. MÍDIA & STOCK (3 TOOLS)
  // [t36] o ouro do editor (stockClient) ligado à IA: busca com
  // etiqueta de direitos (criador + licença por resultado) e download
  // do asset escolhido pra dentro da biblioteca. A categoria antiga
  // ("Mídia & Downloader (ytgrap)") prometia o binário demolido na
  // t31-A — nome honesto agora. Contagem FICA 50 (fotografia viva).
  // -------------------------------------------------------------
  {
    name: 'media_download_from_url',
    category: 'Mídia & Stock',
    description:
      'Baixa para a biblioteca do projeto um asset de stock escolhido na media_search_stock_assets (entra com etiqueta de licença no nome — CC0/CC-BY etc.). Download de YouTube/redes sociais está pendente de decisão do usuário',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        destination_folder: { type: 'string', enum: ['raw_media', 'reference_videos', 'soundtracks', 'sfx'], default: 'reference_videos' },
        audio_only: { type: 'boolean', default: false },
      },
      required: ['url'],
    },
  },
  {
    name: 'media_search_stock_assets',
    category: 'Mídia & Stock',
    description:
      'Pesquisa mídias gratuitas com etiqueta de direitos por resultado (criador e licença: CC0/CC-BY/CC-BY-NC) — vídeos, fotos, músicas e efeitos das fontes abertas (Openverse, Wikimedia Commons, Internet Archive) e Pexels/Pixabay quando o usuário tem chave configurada',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        category: { type: 'string', enum: ['videos', 'photos', 'musics', 'sfx'] },
      },
      required: ['query', 'category'],
    },
  },
  {
    name: 'media_import_local_folder',
    category: 'Mídia & Stock',
    description:
      'Importa mídia local pelo CAMINHO com medição real de duração/dimensões — o tipo vem da extensão (mp3=áudio, png=imagem). [v1.7.11] O caminho pode ser um arquivo OU a pasta concessa inteira (RECURSIVA por padrão agora — subpastas entram juntas, lote de até 50) e aceita RELATIVO à raiz da concessão (ex.: "Personagem" — o absoluto segue valendo). Com a BUSCA-FORA ligada pelo dono, aceita também caminho ABSOLUTO de ARQUIVO de dentro das pastas autorizadas. Sem pasta concedida: recusa ensinando o ícone de pasta do chat. O diálogo nativo SÓ abre com use_dialog:true (nunca surpresa).',
    parameters: {
      type: 'object',
      properties: {
        folder_path: {
          type: 'string',
          description: 'Caminho do arquivo ou pasta DENTRO da concessão ativa — absoluto (ex.: /home/usuario/Vídeos/Galaxycut past) OU relativo à raiz dela (ex.: "Personagem")',
        },
        use_dialog: {
          type: 'boolean',
          description: 'true = abre o diálogo nativo de arquivos (a escolha explícita do dono; default false — importe pelo caminho)',
        },
      },
      // [t65/d2] SEM required fixo: folder_path OU use_dialog (o executor
      // valida e ensina) — a tool velha exigia folder_path e o IGNORAVA;
      // agora quem decide a rota é o parâmetro, não o schema mentiroso.
      required: [],
    },
  },
  {
    // [v1.7.11/campo] A ARQUEOLOGIA ACABA — o teste perdeu comandos
    // descobrindo o media_name exato: a lista de candidatos da recusa é
    // limitada e o contexto trunca com “…” (biblioteca de 20+ vira
    // adivinhação). Esta tool lista TUDO, sem orçamento: a biblioteca da
    // sessão (nome exato pro timeline_add_clip) + a árvore da concessão
    // com a marca do que JÁ está importado (o fim do “listado no contexto
    // mas não está na biblioteca”). READ-ONLY.
    name: 'media_list',
    category: 'Mídia & Stock',
    description:
      'Lista a biblioteca de mídia da sessão (nome exato = o contrato do timeline_add_clip/media_name), tipo, duração, dimensões e caminho local quando existir. Inclui também a árvore da pasta do agente com a marca importado/sim — o fim da arqueologia de nomes. Use antes de montar (timeline_add_clip) ou quando a recusa "não está na biblioteca" aparecer. [t88] PAGINADO: offset/limit (teto 200 por página) — o resultado traz total/returned/truncated/next_offset, então o corte nunca é silencioso: volte com offset=<next_offset> para o resto.',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['video', 'image', 'audio'], description: 'Filtrar por tipo (default: todos)' },
        offset: { type: 'number', description: 'A partir de qual item (0 = início). Use o next_offset da página anterior para continuar.' },
        limit: { type: 'number', description: 'Quantos itens por página (default: 200, teto: 200).' },
      },
      required: [],
    },
  },

  // -------------------------------------------------------------
  // [t60] PASTA DO AGENTE — UMA pasta do dono por concessão explícita
  // (spec docs/spec-t60-pasta-agente.md · GO d1-d10). As 4 são
  // INTERNAL-ONLY: PONTE_FORBIDDEN_TOOLS as retém na ponte externa
  // (Emenda A do veredito — PONTE_EDITING_ACTIONS deriva AO VIVO do
  // registry e o que entra aqui sai da lista sozinho).
  // -------------------------------------------------------------
  {
    name: 'pasta_status',
    category: 'Mídia & Stock',
    description: 'Estado da Pasta do Agente: qual pasta o dono concedeu nesta sessão e quantas mídias estão listadas',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'pasta_list_media',
    category: 'Mídia & Stock',
    description:
      'Lista a mídia da pasta concedida pelo dono (banco de poses, gameplay, take de voz): nome do arquivo = contrato, com subpasta, tipo e tamanho — ler ANTES de importar. Com search_outside (trecho do nome): procura mídia por nome NAS PASTAS DE BUSCA-FORA que o dono autorizou (somente leitura; sem a concessão acesa, recusa ensinando o gesto)',
    parameters: {
      type: 'object',
      properties: {
        // [t68/d2] a rota de busca-fora — a tool cresce PARAM, não nasce nova
        // (registry segue 59; o molde d12 da casa: enum cresce, contagem é
        // prova). Sem o param = a listagem de SEMPRE na pasta concedida.
        search_outside: {
          type: 'string',
          description:
            'Trecho do nome de arquivo a PROCURAR nas pastas de busca-fora autorizadas pelo dono (case-insensitive, cobre extensão — ex.: "mp4", "gameplay", "voz"). Requer a concessão de busca-fora ATIVA (o dono liga no ícone de pasta do chat); sem ela eu só leio a pasta concedida',
        },
      },
      required: [],
    },
  },
  {
    name: 'pasta_import_media',
    category: 'Mídia & Stock',
    description: 'Importa arquivos da pasta concedida para a biblioteca do projeto com medição real de duração e dimensões (relPath exato da listagem)',
    parameters: {
      type: 'object',
      properties: {
        rel_paths: {
          type: 'array',
          items: { type: 'string' },
          description: 'Caminhos relativos exatos como aparecem na listagem (ex.: poses/ponto-final.png)',
        },
      },
      required: ['rel_paths'],
    },
  },
  {
    name: 'pasta_export_file',
    category: 'Mídia & Stock',
    description: 'Grava um arquivo de texto do agente (roteiro .md, mapa de edição, notas .json/.txt) na subpasta galaxycut/ DENTRO da pasta do dono — ele pega e altera de lá',
    parameters: {
      type: 'object',
      properties: {
        filename: { type: 'string', description: 'Nome do arquivo (extensão md/json/txt/srt)' },
        text: { type: 'string', description: 'Conteúdo completo do arquivo' },
        subfolder: { type: 'string', description: 'Subpasta opcional dentro de galaxycut/ (ex.: roteiros)' },
        confirm_overwrite: { type: 'boolean', description: 'true para sobrescrever arquivo existente (só após o dono confirmar)' },
      },
      required: ['filename', 'text'],
    },
  },

  // -------------------------------------------------------------
  // 9. MEMÓRIA & WORKLOGS EM SUBPASTAS (4 TOOLS)
  // -------------------------------------------------------------
  {
    name: 'memory_write_worklog',
    category: 'Memória & Worklogs',
    description: 'Grava objetivos, decisões criativas ou lista de tarefas na pasta da sessão (.galaxycut_agent/)',
    parameters: {
      type: 'object',
      properties: {
        section: { type: 'string', enum: ['01_goal', '02_rough_plan', '04_decisions', '05_pending_tasks'] },
        content: { type: 'string' },
      },
      required: ['section', 'content'],
    },
  },
  {
    name: 'memory_read_worklog',
    category: 'Memória & Worklogs',
    description: 'Lê o estado atual do worklog para retomar tarefas pendentes sem perder o contexto',
    parameters: {
      type: 'object',
      properties: {
        section: { type: 'string', enum: ['01_goal', '02_rough_plan', '04_decisions', '05_pending_tasks'] },
      },
      required: ['section'],
    },
  },
  {
    name: 'memory_save_timeline_snapshot',
    category: 'Memória & Worklogs',
    description: 'Salva snapshot do estado completo da timeline para permitir desfazer com segurança',
    parameters: {
      type: 'object',
      properties: {
        step_name: { type: 'string', description: 'Nome do estágio (ex: pos_corte_silencio, pos_legendas)' },
      },
      required: ['step_name'],
    },
  },
  {
    name: 'memory_rollback_to_snapshot',
    category: 'Memória & Worklogs',
    description: 'Restaura a timeline para um snapshot salvo anteriormente',
    parameters: {
      type: 'object',
      properties: {
        snapshot_id: { type: 'string' },
      },
      required: ['snapshot_id'],
    },
  },

  // -------------------------------------------------------------
  // 10. SESSÃO, THUMBNAIL & MARKETING (5 TOOLS)
  // -------------------------------------------------------------
  {
    name: 'marketing_generate_thumbnail_package',
    category: 'Sessão & Marketing',
    description: 'Gera capa de alto CTR com recorte do orador, texto chamativo e elementos de contraste',
    parameters: {
      type: 'object',
      properties: {
        timestamp_for_frame: { type: 'number' },
        headline_text: { type: 'string' },
        accent_color: { type: 'string', default: '#FFE600' },
      },
      required: ['timestamp_for_frame', 'headline_text'],
    },
  },
  {
    name: 'marketing_generate_youtube_metadata',
    category: 'Sessão & Marketing',
    description: 'Gera título de alta conversão, descrição formatada, capítulos por tempo e tags',
    parameters: {
      type: 'object',
      properties: {
        target_audience: { type: 'string' },
      },
    },
  },
  {
    name: 'session_ask_clarification',
    category: 'Sessão & Marketing',
    description: 'Apresenta pergunta interativa com botões de múltipla escolha e campo para texto personalizado no chat',
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string' },
        allow_custom_text: { type: 'boolean', default: true },
        options: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              label: { type: 'string' },
              description: { type: 'string' },
              icon: { type: 'string' },
            },
            required: ['id', 'label'],
          },
        },
      },
      required: ['question', 'options'],
    },
  },
  {
    name: 'session_request_human_review',
    category: 'Sessão & Marketing',
    description: 'Pausa a execução e pede a revisão do usuário antes de prosseguir',
    parameters: {
      type: 'object',
      properties: {
        message: { type: 'string' },
      },
      required: ['message'],
    },
  },
  {
    name: 'session_finish_and_render',
    category: 'Sessão & Marketing',
    description:
      'Abre o Hub de exportação com o projeto do agente sincronizado no motor REAL (ponte t32). ' +
      'Codecs reais: MP4 (H.264), WebM (VP9), MKV e WAV — fps 24/30/60. O destino do arquivo é escolhido no diálogo (desktop pergunta, web baixa).',
    parameters: {
      type: 'object',
      properties: {
        resolution: {
          type: 'string',
          enum: ['8k', '4k', '2k', '1080p', '720p', '480p'],
          default: '1080p',
          description: 'Qualidade da saída (menor lado). Sem "custom": o motor não suporta.',
        },
        fps: { type: 'number', enum: [24, 30, 60], default: 30, description: 'FPS reais do motor.' },
        codec: {
          type: 'string',
          enum: ['h264', 'webm', 'mkv', 'audio_only'],
          default: 'h264',
          description: 'H.265/ProRes/MP3/AAC não existem no motor — não pediu no enum, não peça no chat.',
        },
        bitrate_mbps: { type: 'number', default: 25, description: 'Bitrate em Mbps (default honesto do motor).' },
      },
      required: [],
    },
  },
  // -------------------------------------------------------------
  // 11. MODELOS LOCAIS NA MÃO DA IA (1 TOOL) — [t38]
  // Read-only: fora dos MUTATING_TOOLS — leitura livre em planning/executing,
  // e a ponte a adota sozinha pela derivação viva (menos system_run_command).
  // -------------------------------------------------------------
  {
    name: 'local_models_status',
    category: 'Modelos Locais',
    description:
      'Enumera o estado REAL dos modelos locais do usuário: Ollama (endpoint responde? quais tags instaladas?), ' +
      'Whisper (tamanho selecionado, tamanhos em cache, qual rodaria de fato pela cadeia de fallback) e capacidades ' +
      'previstas sem engine hoje (scene-detect WASM e OCR: não implementado no app ainda). Zero estado inventado: ' +
      'o que não pode ser medido é dito com honestidade. O campo requests traz pedidos possíveis com o CAMINHO exato ' +
      '(ModelHub, Legendas, terminal) — use-o para PEDIR ao usuário; NUNCA baixe nada por conta própria sem o usuário pedir.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },

  // -------------------------------------------------------------
  // [t24/P0] PLAN MODE — a 47ª tool: o plano entra pelo catálogo
  // (precedente session_ask_clarification: tool de diálogo com
  // execução especial). Mutantes ficam read-only até a aprovação.
  // -------------------------------------------------------------
  {
    name: 'plan_propose',
    category: 'Sessão & Marketing',
    description:
      'Propõe um plano numerado de edição para aprovação do usuário (PLAN MODE). É o ÚNICO caminho para liberar ferramentas mutantes: enquanto não houver plano aprovado, mutações na timeline são bloqueadas em read-only. OBRIGATÓRIOS: request (o pedido do usuário em 1 frase — vai no cabeçalho do plano) + steps (1-12). Cada passo: action, tool (real do catálogo), done_criterion e params sugeridos; para timeline_remove_silences inclua params.expected_removed_pct (estimativa exibida ao usuário). [t88] Escreva o done_criterion no formato que o APP MEDE — "timeline = 5,00 s", "5 clipes", "3 legendas", "2 animações", "nenhum vídeo mudado" — aí o app fecha o passo sozinho quando o estado já está pronto (passo satisfied não trava o resto). Re-propor durante um plano pendente SUBSTITUI o plano; bloqueada durante execução (use plan_skip_step/plan_abort para sair de um plano travado — o plano também EXPIRA sozinho por ócio de 30 min ou após session_finish_and_render).',
    parameters: {
      type: 'object',
      properties: {
        request: {
          type: 'string',
          description: 'O pedido original do usuário resumido em 1 frase (vai no cabeçalho do plano)',
        },
        steps: {
          type: 'array',
          description: 'Passos numerados na ordem de execução (1-12)',
          items: {
            type: 'object',
            properties: {
              action: { type: 'string', description: 'O que será feito, em 1 frase' },
              tool: { type: 'string', description: 'Nome EXATO de uma tool deste catálogo' },
              target: { type: 'string', description: 'Alvo: quais clipes/intervalos/faixas' },
              done_criterion: { type: 'string', description: 'Critério de pronto OBSERVÁVEL na timeline' },
              params: { type: 'object', description: 'Parâmetros sugeridos da chamada (âncora de aprovação)' },
            },
            required: ['action', 'tool', 'done_criterion'],
          },
        },
      },
      required: ['request', 'steps'],
    },
  },
  {
    // [v1.7.7/campo] A CHAVE DO CADEADO — pedido direto do campo (skill
    // v1.8, 03/11): "o plano aprovado está travado no passo 1 e, enquanto
    // ele não avança, ferramentas como code_* são recusadas... Falta um
    // 'pular passo' ou 'replanejar'". O deadlock nascia quando um passo
    // nunca concluía (transcrição no worker de 120 s) — o aborto era só
    // um botão de UI invisível pós-aprovação. Agora é tool: a IA (ou o
    // dono, pedindo) destrava na hora, com motivo no worklog.
    name: 'plan_abort',
    category: 'Sessão & Marketing',
    description:
      'Aborta o plano EM EXECUÇÃO (v1.7.7 — a chave do cadeado de campo): libera a proposta de um plano novo quando o atual travou (passo que nunca conclui, pré-requisito que falhou, escopo que mudou). O trabalho JÁ EXECUTADO permanece na timeline (nada é desfeito — a reversão continua sendo o ciclo próprio); o que morre é o GATE de passo. O motivo vai pro worklog e pro card. [t88] O plano também ABANDONA SOZINHO (ócio de 30 min sem comando ou após session_finish_and_render) — se o planPhase já não for "executing", não há o que abortar: proponha outro plano. Se o plano está saudável, NÃO use — siga os passos na ordem.',
    parameters: {
      type: 'object',
      properties: {
        reason: { type: 'string', description: 'POR QUE aborta (obrigatório na prática — vai pro worklog e pro card do dono): "transcrição estoura o worker de 120s no passo 1 e trava o resto"' },
      },
      required: ['reason'],
    },
  },
  {
    // [v1.7.7/campo] O PASSO QUE NÃO PASSA, PASSA — o campo tentou
    // re-executar o word-sync 2× (120 s cada, zero saída) e seguiu com o
    // resto do vídeo refém do passo falho. Pular é honesto: registrado,
    // visível, e o plano segue. Fecha sozinho quando o último pendente é
    // pulado (mesma régua do fim natural).
    name: 'plan_skip_step',
    category: 'Sessão & Marketing',
    description:
      'Pula o PASSO CORRENTE do plano em execução (v1.7.7): o passo que falhou retomavelmente (ex.: word-sync que estoura o worker) é marcado "pulado" com o motivo no worklog, e o próximo passo vira o corrente — sem abortar o plano inteiro. Use quando UM passo é inviável mas o RESTO do plano segue válido. Todos os passos resolvidos (feitos ou pulados) → o plano encerra sozinho.',
    parameters: {
      type: 'object',
      properties: {
        reason: { type: 'string', description: 'POR QUE pula (obrigatório na prática — vai pro worklog e pro card): "word-sync estourou o teto de 120s duas vezes; legendas já têm timing manual aprovado"' },
      },
      required: ['reason'],
    },
  },
];
