/**
 * GalaxyCut AI — [t38] Modelos Locais na Mão da IA: status REAL, zero inventado.
 *
 * LIB PURA no molde thinkingLevels.ts: zero React/Electron/timers/storage
 * diretos — toda fonte entra INJETADA (getItem de localStorage, listagem
 * Ollama como função, config de sub-agentes como dado). O adaptador no
 * toolExecutor liga as fontes reais; a prova em Node puro injeta fixtures.
 *
 * DERIVAÇÃO VIVA (lição t34): tamanhos/repo-ids/chave de cache vêm do
 * subtitles.ts DE VERDADE (MODEL_IDS/fallbackChain/whisperReadyKey) e o
 * endpoint padrão vem do providers.ts DE VERDADE (PROVIDER_BASE_URLS) —
 * nada de cópia na mão, nada de drift. As capacidades scene-detect/OCR são
 * FATOS HONESTOS declarados: não há engine delas no app hoje (rg zero
 * .wasm/tesseract no repo) — a resposta é 'não implementado', nunca estado
 * inventado (a diretriz chama isso de resposta honesta; a t39 promete a
 * realidade depois).
 */

import {
  WHISPER_MODELS,
  MODEL_IDS,
  fallbackChain,
  whisperReadyKey,
} from '../editor/subtitles';
import type { WhisperModelId } from '../editor/subtitles';
import { PROVIDER_BASE_URLS } from './providers';

/* ------------------------------------------------------------------ */
/* Contratos                                                           */
/* ------------------------------------------------------------------ */

/** Medições que o ADAPTADOR colhe e injeta (a lib nunca inventa nenhuma). */
export interface LocalModelsInputs {
  /** 'desktop' quando window.galaxyDesktop?.isDesktop — medição do adaptador. */
  environment: 'desktop' | 'web';
  /** Leitor de localStorage injetado — a chave é a MESMA do editor (derivação). */
  getItem: (key: string) => string | null;
  /** Listagem Ollama REAL injetada (adaptador usa fetchProviderModels). */
  listOllamaTags: (
    endpoint: string
  ) => Promise<{ ok: boolean; tags: string[]; error?: string }>;
  /** Snapshot de sub-agentes do master config (adaptador lê do subAgentRouter). */
  subAgents: Array<{
    role: string;
    provider: string;
    model: string;
    enabled: boolean;
  }>;
}

export interface WhisperStatus {
  /** Tamanho selecionado nas Configurações (galaxycut_settings_v1.whisperModel). */
  selected: WhisperModelId;
  /** Flags medidas por tamanho — chave gc_whisper_ready:<repoId> (subtitles.ts). */
  cached: Record<WhisperModelId, boolean>;
  /** O que rodaria DE FATO hoje (primeiro da cadeia de fallback com cache). */
  effective: WhisperModelId | null;
  /** Algum modelo da cadeia está em cache (a 1ª geração sem cache baixa sozinha). */
  ready: boolean;
  note: string;
}

export interface OllamaStatus {
  /** Endpoint configurado (galaxycut_api_keys.ollama_local) ou o padrão da casa. */
  endpoint: string;
  /** true somente quando /api/tags respondeu — fora do ar NÃO é 'não instalado' (EX2). */
  ok: boolean;
  /** Tags instaladas medidas (vazias quando o endpoint não respondeu). */
  tags: string[];
  /** Erro honesto encaminhado do fetchProviderModels (providers.ts:209). */
  error?: string;
}

/** Capacidade declarada como FATO: sem engine no app hoje (era t39). */
export interface CapabilityStatus {
  id: string;
  name: string;
  implemented: false;
  note: string;
}

/** Pedido educado: o CAMINHO exato — a IA pede, nunca baixa sozinha (spec §5). */
export interface PoliteRequest {
  what: string;
  where: string;
  oneClick: boolean;
}

export interface LocalModelsStatus {
  environment: 'desktop' | 'web';
  whisper: WhisperStatus;
  ollama: OllamaStatus;
  capabilities: CapabilityStatus[];
  subAgents: LocalModelsInputs['subAgents'];
  requests: PoliteRequest[];
  summary: string;
}

/* ------------------------------------------------------------------ */
/* WHISPER — estado REAL do cache do editor                            */
/* ------------------------------------------------------------------ */

const SETTINGS_KEY = 'galaxycut_settings_v1';
const API_KEYS_KEY = 'galaxycut_api_keys';

function readJson(getItem: (k: string) => string | null, key: string): Record<string, unknown> {
  try {
    const raw = getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return {}; // storage ilegível = não sei medir ainda — nada inventado
  }
}

export function readWhisperStatus(getItem: (k: string) => string | null): WhisperStatus {
  const settings = readJson(getItem, SETTINGS_KEY);
  const raw = settings.whisperModel;
  // default REAL da casa: settings.ts:109 (whisperModel: 'base')
  const selected: WhisperModelId =
    raw === 'tiny' || raw === 'base' || raw === 'small' ? (raw as WhisperModelId) : 'base';

  const cached = { tiny: false, base: false, small: false } as Record<WhisperModelId, boolean>;
  for (const m of WHISPER_MODELS) {
    cached[m.id] = getItem(whisperReadyKey(MODEL_IDS[m.id])) === '1';
  }

  // cadeia VIVA do editor (subtitles.ts:47): pedido → base → tiny
  const chain = fallbackChain(selected);
  const effectiveRepo = chain.find((repoId) => getItem(whisperReadyKey(repoId)) === '1');
  const effective: WhisperModelId | null =
    effectiveRepo != null
      ? ((Object.keys(MODEL_IDS) as WhisperModelId[]).find(
          (id) => MODEL_IDS[id] === effectiveRepo
        ) ?? null)
      : null;

  const ready = effective !== null;
  const note = ready
    ? effective === selected
      ? `Whisper ${selected} em cache e pronto (medido em ${whisperReadyKey(MODEL_IDS[selected])}).`
      : `Whisper ${selected} selecionado, mas o ${effective} é o que roda (cadeia de fallback do editor; o ${selected} não está em cache).`
    : `Nenhum Whisper em cache — a 1ª geração de legendas baixa o ${selected} sozinha (download implícito histórico, R5) e só então transcreve.`;

  return { selected, cached, effective, ready, note };
}

/* ------------------------------------------------------------------ */
/* Ollama — endpoint + tags medidas                                     */
/* ------------------------------------------------------------------ */

export function readOllamaEndpoint(getItem: (k: string) => string | null): string {
  const keys = readJson(getItem, API_KEYS_KEY);
  const endpoint = keys.ollama_local;
  // default REAL da casa: providers.ts PROVIDER_BASE_URLS.ollama_local
  return typeof endpoint === 'string' && endpoint.trim() !== ''
    ? endpoint
    : PROVIDER_BASE_URLS.ollama_local;
}

/**
 * [r16/A.2] Endpoint do servidor Demucs LOCAL (stems de verdade) — o MESMO gesto
 * do Ollama (readOllamaEndpoint acima): a chave vive no mesmo lugar que o dono
 * já edita (galaxycut_api_keys), o padrão é a porta do wrapper da casa.
 * Sem chave preenchida → '' → a tool audio_separate_stems segue no DSP honesto
 * com a nota que já vive no código (honest-degraded, nunca promessa mágica).
 */
export function readDemucsEndpoint(getItem: (k: string) => string | null): string {
  const keys = readJson(getItem, API_KEYS_KEY);
  const endpoint = keys.demucs_local;
  return typeof endpoint === 'string' && endpoint.trim() !== '' ? endpoint.trim() : '';
}

/**
 * [r16/A.2] Contrato do servidor Demucs local (scripts/demucs-local-server.py):
 * POST {endpoint}/separate { in: <base64 do arquivo>, return: "vocals"|"instrumental" }
 * → { ok: true, wav_base64, sample_rate, stems: [4], note }. O wrapper é NOSSO
 * (~80 linhas, MIT-friendly); o modelo htdemucs (Meta, MIT) roda FORA do app.
 */
export const DEMUCS_CONTRACT_PATH = '/separate';

/**
 * [r17/t66·d4] Endpoint do servidor Whisper local (large-v3) — o MESMO gesto
 * do Demucs (readDemucsEndpoint acima): a chave vive no galaxycut_api_keys,
 * o padrão é a porta do wrapper da casa. Sem chave → '' → a tool
 * subtitle_generate_word_sync segue no wasm base com a guarda de alucinação
 * (offline-first intacto, o base segue fallback — honest-degraded nunca
 * promessa mágica).
 */
export function readWhisperEndpoint(getItem: (k: string) => string | null): string {
  const keys = readJson(getItem, API_KEYS_KEY);
  const endpoint = keys.whisper_local;
  return typeof endpoint === 'string' && endpoint.trim() !== '' ? endpoint.trim() : '';
}

/**
 * [r17/t66·d4] Contrato do servidor Whisper local (scripts/whisper-local-server.py):
 * POST {endpoint}/transcribe { in: <base64 do arquivo>, lang }
 * → { ok: true, words: [{w, s, e}], model, note }. O wrapper é NOSSO
 * (~120 linhas, MIT-friendly); faster-whisper large-v3 roda FORA do app
 * (o ref github.com/vitormenoli/claude-video-editor usa large-v3 com
 * transcripts limpos — a via do degrau sem quebrar o offline-first do wasm).
 */
export const WHISPER_CONTRACT_PATH = '/transcribe';

/**
 * Tag instalada? A MESMA semântica do ModelHub (ModelHubModal.tsx:519):
 * exata, variante com ':' (llama3.2:3b ⊂ llama3.2) ou família inversa.
 * Cópia deliberada SEM import (importar .tsx numa lib pura não vive em Node)
 * — a prova cobre a semântica; se o ModelHub mudar, muda aqui junto.
 */
export function ollamaTagMatches(installedTag: string, wantedTag: string): boolean {
  return (
    installedTag === wantedTag ||
    installedTag.startsWith(wantedTag + ':') ||
    wantedTag.startsWith(installedTag.split(':')[0])
  );
}

/* ------------------------------------------------------------------ */
/* Capacidades — fatos honestos, não promessas                         */
/* ------------------------------------------------------------------ */

/**
 * scene-detect WASM e OCR/tesseract: ZERO engine no repo (medido por rg na
 * t38 — só o catálogo prometia). A entry do catálogo foi honestificada no
 * commit 3; aqui a tool diz a mesma verdade: previsto na era t39.
 */
export function localCapabilityFacts(): CapabilityStatus[] {
  return [
    {
      id: 'scene_detect_wasm',
      name: 'Detecção de cortes de cena (WASM)',
      implemented: false,
      note: 'Não implementado no app ainda — previsto na era t39 (editor completo). Não há o que baixar hoje.',
    },
    {
      id: 'tesseract_ocr_offline',
      name: 'OCR de texto em vídeo',
      implemented: false,
      note: 'Não implementado no app ainda — previsto na era t39 (editor completo). Não há o que baixar hoje.',
    },
    {
      id: 'demucs_stems_local',
      name: 'Stems de verdade (Demucs local)',
      implemented: false,
      note: 'O caminho do endpoint local está implementado (audio_separate_stems consulta o servidor Demucs quando configurado na aba Modelos); o modelo em si NÃO vive no app — requer o servidor Python local (pip install demucs + scripts/demucs-local-server.py). Sem servidor, a tool usa o DSP com a nota honesta.',
    },
    {
      id: 'whisper_local_server',
      name: 'Transcrição large-v3 (servidor Whisper local)',
      implemented: false,
      note: 'O caminho do endpoint local está implementado (subtitle_generate_word_sync consulta o servidor Whisper quando configurado na aba Modelos); o modelo em si NÃO vive no app — requer o servidor Python local (pip install faster-whisper + scripts/whisper-local-server.py, molde do demucs r16/A.2). Sem servidor, a tool usa o wasm base com a guarda de alucinação (offline-first).',
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Composição — o status inteiro a partir das medições injetadas        */
/* ------------------------------------------------------------------ */

function buildRequests(
  environment: 'desktop' | 'web',
  whisper: WhisperStatus,
  ollama: OllamaStatus,
  subAgents: LocalModelsInputs['subAgents']
): PoliteRequest[] {
  const requests: PoliteRequest[] = [];

  // [L1/EX1] discriminantes booleanos sempre === false explícito (lição t34).
  if (whisper.ready === false) {
    requests.push({
      what: `Whisper ${whisper.selected} (transcrição local das legendas)`,
      where:
        'Editor → painel de Legendas → Gerar legendas: o download acontece na 1ª geração (implícito, histórico do editor); o tamanho muda nas Configurações do projeto (whisperModel).',
      oneClick: false,
    });
  }

  if (ollama.ok === false) {
    requests.push({
      what: 'Ollama respondendo',
      where:
        environment === 'desktop'
          ? `Abra o app Ollama ou rode "ollama serve" no terminal (endpoint ${ollama.endpoint} não respondeu${ollama.error ? ': ' + ollama.error : ''}).`
          : `Rode o servidor com OLLAMA_ORIGINS=* para liberar o navegador (endpoint ${ollama.endpoint} não respondeu${ollama.error ? ': ' + ollama.error : ''}); no app desktop a conexão é sem CORS.`,
      oneClick: false,
    });
  } else {
    for (const s of subAgents) {
      if (s.provider !== 'ollama_local' || s.enabled === false || s.model === '') continue;
      const installed = ollama.tags.some((t) => ollamaTagMatches(t, s.model));
      if (installed === false) {
        requests.push({
          what: `${s.model} (usado pelo sub-agente ${s.role})`,
          where:
            environment === 'desktop'
              ? `ModelHub → Modelos Locais → Verificar → botão Baixar ${s.model} (1 clique); ou "ollama pull ${s.model}" no terminal.`
              : `No navegador: rode "ollama pull ${s.model}" no terminal e clique em Verificar no ModelHub.`,
          oneClick: environment === 'desktop',
        });
      }
    }
  }

  return requests;
}

function buildSummary(
  whisper: WhisperStatus,
  ollama: OllamaStatus,
  capabilities: CapabilityStatus[],
  requests: PoliteRequest[]
): string {
  const parts: string[] = [];
  parts.push(
    whisper.ready
      ? `Whisper pronto (${whisper.effective}${whisper.effective !== whisper.selected ? ', embora o selecionado seja ' + whisper.selected : ''})`
      : `Whisper NÃO em cache (${whisper.selected} baixaria na 1ª geração)`
  );
  parts.push(
    ollama.ok
      ? `Ollama responde com ${ollama.tags.length} modelo(s)${ollama.tags.length ? ': ' + ollama.tags.slice(0, 5).join(', ') : ''}`
      : `Ollama NO ENDPOINT ${ollama.endpoint}: SEM resposta${ollama.error ? ' — ' + ollama.error : ''} (fora do ar ≠ não instalado)`
  );
  parts.push(
    `${capabilities.length} capacidades previstas sem engine hoje (${capabilities.map((c) => c.id).join(', ')})`
  );
  parts.push(
    requests.length
      ? `${requests.length} pedido(s) possível(is) ao usuário (veja requests com o caminho exato)`
      : 'nenhum pedido pendente — tudo que o app sabe medir está disponível'
  );
  return parts.join(' · ') + '.';
}

export async function buildLocalModelsStatus(inputs: LocalModelsInputs): Promise<LocalModelsStatus> {
  const whisper = readWhisperStatus(inputs.getItem);
  const endpoint = readOllamaEndpoint(inputs.getItem);
  const probe = await inputs.listOllamaTags(endpoint);
  const ollama: OllamaStatus = {
    endpoint,
    ok: probe.ok,
    tags: probe.tags,
    error: probe.ok ? undefined : probe.error,
  };
  const capabilities = localCapabilityFacts();
  const requests = buildRequests(inputs.environment, whisper, ollama, inputs.subAgents);
  const summary = buildSummary(whisper, ollama, capabilities, requests);
  return {
    environment: inputs.environment,
    whisper,
    ollama,
    capabilities,
    subAgents: inputs.subAgents,
    requests,
    summary,
  };
}
