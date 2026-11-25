'use client';

import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  getModelsForProvider,
  subAgentRouter,
  LOCAL_MODELS_CATALOG,
} from '@/lib/agent/subAgentRouter';
import {
  loadCustomProviders,
  fetchProviderModels,
  apiModelsToCatalogItems,
  PROVIDER_LABELS,
  protocolOfProvider,
  PONTE_PROVIDER_LABEL,
} from '@/lib/agent/providers';
// [t35/MC2] a Ponte como provider do Diretor: o card de pareamento lê o MESMO
// ponteStore da t30 (máquina única, UI que aponta — P16: não duplica, aponta).
import { ponteStore, isValidRelayUrl } from '@/lib/agent/ponte/ponteStore';
import { newPairingTokens, registerPairingAtRelay } from '@/lib/agent/ponte/relayPairing';
import { PONTE_CONNECTED_WINDOW_MS } from '@/lib/agent/ponte/protocol';
import { buildFullPairingBlock, PONTE_CREDIT_LINE } from '@/lib/agent/ponte/skill';
// [t93] o auto-fecho dos painéis (o pedido do dono).
import { useIdleAutoDismiss, AUTO_FECHO_PADRAO_MS } from '@/hooks/useIdleAutoDismiss';
// [t47/C2] máquina única do copy — o MESMO copyPairingBlock do PontePanelModal:
// o return mudo do sem-token e o catch sem mensagem morrem aqui (d2/d3).
import { copyPairingBlock, NO_TOKEN_BLOCK_DISPLAY, type CopyNote } from '@/lib/agent/ponte/copyBlock';
import { PontePanelModal } from '@/components/agent/PontePanelModal';
// [t21/P1] thinking REAL: seletor honesto por provider:model — a lib é a
// fonte única (capacidade, persistência e rótulos); nunca fingimos suporte.
import {
  THINKING_LEVELS,
  ThinkingLevel,
  getEffectiveThinkingLevel,
  setThinkingLevelPref,
  thinkingSupport,
} from '@/lib/agent/thinkingLevels';
import {
  AIAgentMasterConfig,
  AIProvider,
  CustomProviderDefinition,
  LocalModelInfo,
  ProviderModelCatalogItem,
  SubAgentAPIConfig,
  SubAgentRole,
} from '@/lib/agent/types';
import { X, Check, Search, Users, Package, Brain, Cpu, RefreshCw, Loader2, HardDrive, Server, Download, Gauge, Radio, Copy, Unlink, ShieldAlert, Trash2, RotateCcw } from 'lucide-react';
// [t43] estado REAL do Whisper na aba Modelos Locais: mesmas chaves/funções
// do editor (fonte única — gc_whisper_ready:* + downloadModel do worker).
import { MODEL_IDS, whisperReadyKey, downloadModel, type WhisperModelId } from '@/lib/editor/subtitles';
// [t20/J10] PAINEL USO & CUSTO (spec §5.2): tabela por modelo com preço
// visível, latências p50/p95, pensamento informativo e limpeza honesta —
// liveness via subscribe (zero timers, molde planMode), strings pt fixas.
import { usageStore } from '@/lib/agent/usageStore';
import {
  usagePanelRows,
  usageChip,
  formatIntPt,
  formatTokensCompact,
  formatCostPt,
  formatLatencyPt,
} from '@/lib/agent/usageFormat';

interface ModelHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentConfig?: AIAgentMasterConfig;
  onSaveConfig?: (config: AIAgentMasterConfig) => void;
  /** [t35/MC4·P16] o banner da Home abre o hub JÁ na opção Ponte — tab do
   * Diretor + destaque na entrada (o USUÁRIO escolhe: nenhum setting
   * mudado em silêncio pelo atalho). */
  focusPonte?: boolean;
}

/* ------------------------------------------------------------------ */
/* Seletor de modelo com busca + listagem real da conta                */
/* ------------------------------------------------------------------ */

function ModelSearchPicker({
  provider,
  customProviderId,
  apiKey,
  selectedModelId,
  onSelectModel,
  label = 'Modelo:',
}: {
  provider: AIProvider;
  customProviderId?: string;
  apiKey: string;
  selectedModelId: string;
  onSelectModel: (modelId: string) => void;
  label?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [customInput, setCustomInput] = useState('');
  const [apiModels, setApiModels] = useState<ProviderModelCatalogItem[]>([]);
  const [apiStatus, setApiStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [apiError, setApiError] = useState('');
  // [t93] o painel de modelos se fecha SOZINHO (o pedido do dono: a lista
  // abria no canto superior direito e ficava lá até alguém tocar nela).
  useIdleAutoDismiss(isOpen, () => setIsOpen(false), AUTO_FECHO_PADRAO_MS);

  const customProviders = loadCustomProviders();
  const customProvider = customProviders.find((p) => p.id === customProviderId);

  const suggestions = useMemo(() => {
    return getModelsForProvider(provider, searchQuery, customProvider);
  }, [provider, searchQuery, customProvider]);

  const accountMatches = useMemo(() => {
    return apiModels.filter((m) =>
      !searchQuery.trim() ? true : (
        m.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.name.toLowerCase().includes(searchQuery.toLowerCase())
      )
    );
  }, [apiModels, searchQuery]);

  const currentName =
    apiModels.find((m) => m.id === selectedModelId)?.name ||
    suggestions.find((m) => m.id === selectedModelId)?.name ||
    selectedModelId;

  const loadFromApi = useCallback(async () => {
    setApiStatus('loading');
    setApiError('');
    const res = await fetchProviderModels({
      provider,
      apiKeyOrEndpoint: apiKey,
      customProvider,
    });
    if (res.ok) {
      setApiModels(apiModelsToCatalogItems(res.models, provider, customProvider?.id));
      setApiStatus('ok');
    } else {
      setApiModels([]);
      setApiStatus('error');
      setApiError(res.error || 'Falha ao listar modelos.');
    }
  }, [provider, apiKey, customProvider]);

  // [t43] AUTO-LISTAGEM ao abrir o seletor: com provider Ollama (ou chave
  // salva), os modelos instalados aparecem SOZINHOS em "Da sua conta" —
  // antes era preciso adivinhar que existia um botão "Carregar da API"
  // (a dor real do teste: "não sei se aparecem na escolha de modelos locais").
  useEffect(() => {
    if (isOpen && apiStatus === 'idle' && (provider === 'ollama_local' || !!apiKey)) {
      loadFromApi();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dispara na abertura do seletor
  }, [isOpen]);

  return (
    <div className="relative">
      <div className="flex items-center justify-between mb-1.5">
        <label className="text-xs text-[var(--t2)] block font-medium">{label}</label>
        <button
          type="button"
          onClick={loadFromApi}
          disabled={apiStatus === 'loading' || (!apiKey && provider !== 'ollama_local')}
          className="text-xs text-[var(--acc-text)] hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed flex items-center gap-1"
          title="Listar todos os modelos da sua conta neste provedor"
        >
          {apiStatus === 'loading' ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <RefreshCw className="w-3 h-3" />
          )}
          {apiStatus === 'ok' ? `${apiModels.length} modelos da conta` : 'Carregar da API'}
        </button>
      </div>

      {/* Botão do seletor */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] hover:border-[var(--acc-border)] cursor-pointer flex items-center justify-between text-[var(--t1)] transition-all text-sm"
      >
        <div className="flex items-center gap-2 overflow-hidden truncate">
          <span className="text-[var(--acc-text)] font-medium truncate">
            {currentName || 'Selecionar modelo…'}
          </span>
          {apiModels.some((m) => m.id === selectedModelId) && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--acc-soft)] text-[var(--acc-text)] border border-[var(--acc-border)] whitespace-nowrap">
              da conta
            </span>
          )}
        </div>
        <span className="text-[var(--t2)] text-xs ml-2">▾</span>
      </div>

      {/* Painel de busca */}
      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-[var(--s0)] border border-[var(--b1)] rounded-xl shadow-[0_10px_35px_rgba(20,30,70,0.14)] overflow-hidden flex flex-col max-h-72 animate-in fade-in zoom-in-95 duration-150">
          <div className="p-2.5 border-b border-[var(--b1)] bg-[var(--s1)] flex items-center gap-2">
            <Search className="text-[var(--t2)] w-3.5 h-3.5 shrink-0" />
            <input
              type="text"
              placeholder="Filtrar modelos…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
              className="w-full bg-transparent border-none text-[var(--t1)] text-sm outline-none placeholder:text-[var(--t3)]"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="text-[var(--t2)] hover:text-[var(--t1)] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="overflow-y-auto p-1.5 space-y-1 flex-1 timeline-scroll">
            {apiStatus === 'error' && (
              <p className="p-2 text-xs text-[var(--err)]">{apiError}</p>
            )}
            {accountMatches.length > 0 && (
              <p className="px-2 pt-1 pb-0.5 text-[10px] font-medium text-[var(--t2)] uppercase tracking-wide">
                Da sua conta ({accountMatches.length})
              </p>
            )}
            {accountMatches.slice(0, 30).map((m) => (
              <ModelOption
                key={`api_${m.id}`}
                model={m}
                isSelected={m.id === selectedModelId}
                onSelect={() => {
                  onSelectModel(m.id);
                  setIsOpen(false);
                  setSearchQuery('');
                }}
              />
            ))}
            {accountMatches.length > 30 && (
              <p className="px-2 py-1 text-[11px] text-[var(--t2)]">
                +{accountMatches.length - 30} modelos — use a busca para filtrar.
              </p>
            )}
            {suggestions.length > 0 && (
              <p className="px-2 pt-2 pb-0.5 text-[10px] font-medium text-[var(--t2)] uppercase tracking-wide">
                Sugestões ({suggestions.length})
              </p>
            )}
            {suggestions.map((m) => (
              <ModelOption
                key={`sug_${m.id}`}
                model={m}
                isSelected={m.id === selectedModelId}
                onSelect={() => {
                  onSelectModel(m.id);
                  setIsOpen(false);
                  setSearchQuery('');
                }}
              />
            ))}
            {accountMatches.length === 0 && suggestions.length === 0 && (
              <div className="p-3 text-center text-[var(--t2)] text-sm">
                Nenhum modelo para "{searchQuery}". Use o campo de ID personalizado abaixo.
              </div>
            )}
          </div>

          {/* ID manual */}
          <div className="p-2.5 border-t border-[var(--b1)] bg-[var(--s1)] flex flex-col gap-1.5">
            <span className="text-xs text-[var(--t2)] font-medium">ID de modelo personalizado:</span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="ex: claude-sonnet-4-5, gpt-4o-2024-11-20"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] text-xs outline-none focus:border-[var(--gc-blue)] transition-colors placeholder:text-[var(--t3)]"
              />
              <button
                type="button"
                disabled={!customInput.trim()}
                onClick={() => {
                  if (customInput.trim()) {
                    onSelectModel(customInput.trim());
                    setIsOpen(false);
                    setCustomInput('');
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:bg-[var(--b2)] text-white text-xs font-medium transition-all"
              >
                Aplicar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ModelOption({
  model,
  isSelected,
  onSelect,
}: {
  model: ProviderModelCatalogItem;
  isSelected: boolean;
  onSelect: () => void;
}) {
  return (
    <div
      onClick={onSelect}
      className={`p-2.5 rounded-lg cursor-pointer transition-all text-sm flex flex-col gap-0.5 ${
        isSelected
          ? 'bg-[var(--acc-soft)] border border-[var(--acc-border)] text-[var(--acc-text)]'
          : 'hover:bg-[var(--s2)] text-[var(--t1)] border border-transparent'
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-medium">
          <span className="text-[13px]">{model.name}</span>
          {isSelected && <Check className="w-3.5 h-3.5 text-[var(--gc-blue)]" />}
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--s2)] text-[var(--t2)] border border-[var(--b1)]">
            {model.contextWindow}
          </span>
          {model.badge && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--acc-soft)] text-[var(--acc-text)] border border-[var(--acc-border)]">
              {model.badge}
            </span>
          )}
        </div>
      </div>
      <div className="text-[11px] text-[var(--t2)] font-mono">{model.id}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Modal principal                                                     */
/* ------------------------------------------------------------------ */

const SUBAGENT_DEFS: {
  role: SubAgentRole;
  title: string;
  desc: string;
}[] = [
  {
    role: 'research_script',
    title: 'Pesquisa & Roteiro',
    desc: 'Analisa conteúdo bruto, extrai tópicos e sugere ganchos virais.',
  },
  {
    role: 'motion_graphics_coder',
    title: 'Coder de Motion Graphics',
    desc: 'Escreve componentes React/TSX/Remotion frame a frame para gráficos e animações.',
  },
  {
    role: 'sound_designer',
    title: 'Sound Design',
    desc: 'Curadoria de trilhas, ducking e efeitos sonoros.',
  },
  {
    role: 'vision_reviewer',
    title: 'Visão & Enquadramento',
    desc: 'Inspeciona frames, rostos, legibilidade e enquadramento.',
  },
  {
    role: 'audio_transcriber',
    title: 'Transcrição & Áudio',
    desc: 'Alinhamento palavra por palavra e separação de faixas.',
  },
];

/* ------------------------------------------------------------------ */
/* [t35/MC2] PONTE COMO PROVIDER — card compacto de pareamento no hub    */
/*                                                                     */
/* O paralelo do BYOK dentro do seletor do Diretor: sem pareamento, o    */
/* convite F0 (gerar bloco); pareado, o bloco colável + luz verde        */
/* lastSeen 15s + desemparelhar 2 cliques (P11, sem timer — molde        */
/* confirmRevert). Estado 100% do ponteStore da t30 — máquina única,    */
/* este card não tem estado próprio além do rascunho da URL. O painel   */
/* completo (modos P10, pausa P14, auditoria P9) abre a 1 clique.        */
/* ------------------------------------------------------------------ */

function PonteProviderCard() {
  // liveness sem timers (molde usageStore/planMode): o poller da t30 é o
  // ritmo honesto — a luz re-renderiza a cada ciclo, nunca sozinha.
  const [, setTick] = useState(0);
  useEffect(() => ponteStore.subscribe(() => setTick((v) => v + 1)), []);

  const st = ponteStore.getState();
  const [relayInput, setRelayInput] = useState(st.pairing.relayUrl);
  const [relayError, setRelayError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  /** [t47/C2] nota honesta do copy (molde PontePanelModal): msg + veredicto — cor d3. */
  const [copyNote, setCopyNote] = useState<CopyNote | null>(null);
  const [confirmUnpair, setConfirmUnpair] = useState(false); // 2 cliques, sem timer
  const [panelOpen, setPanelOpen] = useState(false);
  /** [t47] registro do pareamento no relay — 'reg' enquanto registra. */
  const [pairing, setPairing] = useState<'idle' | 'reg'>('idle');
  const [pairError, setPairError] = useState<string | null>(null);
  const blockRef = useRef<HTMLTextAreaElement>(null);

  const pairingActive = ponteStore.pairingActive();
  const operatorToken = ponteStore.activeOperatorToken();
  const link = st.link;
  const connected =
    link !== null && link.lastSeenMs !== null && Date.now() - link.lastSeenMs < PONTE_CONNECTED_WINDOW_MS;

  const handleConnect = async () => {
    if (isValidRelayUrl(relayInput) !== true) {
      setRelayError('URL do relay precisa ser https (a do relay da casa ou a do seu self-host)');
      return;
    }
    setRelayError(null);
    setPairError(null);
    // [t47] Este card da v1.5.2 gerava o pareamento SEM registrá-lo no
    // relay (o POST /pair do t40 só existia no painel completo) — o poller
    // nascia com tokens que o relay nunca viu: 401 pré-contato, 'revogado'
    // terminal, canal morto. Agora a MESMA cerimônia do painel: os tokens
    // nascem (nada ativa) → o relay os REGISTRA → SÓ com 200 o pareamento
    // ativa no store (o poller encontra o canal pronto). Falhou? O
    // pareamento VELHO segue vivo — desemparelhar é gesto do usuário.
    setPairing('reg');
    const { agentToken, operatorToken } = newPairingTokens();
    const reg = await registerPairingAtRelay(relayInput, agentToken, operatorToken);
    if (reg.ok === true) {
      ponteStore.activatePairingTokens(relayInput, agentToken, operatorToken);
    } else {
      setPairError(reg.error);
    }
    setPairing('idle');
  };

  const handleCopy = async () => {
    // [t47/C2] Máquina única (copyPairingBlock — molde PontePanelModal): o
    // `if (operatorToken === null) return;` MUDO morre (d2: sem token
    // EXPLICA em vez de silenciar), e o catch que só focava/selecionava sem
    // dizer nada vira nota honesta com cor (d3: emerald ok · âmbar falha).
    // Zero divergência entre os dois sítios da UI.
    const block =
      operatorToken !== null ? buildFullPairingBlock(st.pairing.relayUrl, operatorToken) : null;
    const note = await copyPairingBlock(block, blockRef.current);
    setCopied(note.ok);
    setCopyNote(note);
    window.setTimeout(() => setCopyNote(null), 4000);
  };

  const light = connected
    ? 'bg-emerald-500'
    : link !== null && link.status === 'revogado'
      ? 'bg-red-500'
      : 'bg-[var(--t3)]';
  const lightLabel = connected
    ? 'conectado'
    : link !== null && link.status === 'revogado'
      ? 'pareamento revogado — gere um novo bloco'
      : pairingActive
        ? 'aguardando IA externa'
        : 'sem pareamento ativo';

  return (
    <div data-ponte-provider-card className="p-4 rounded-xl bg-[var(--s1)] border border-[var(--b1)] space-y-3.5">
      {/* status strip (P3): lastSeen REAL, janela 15s, zero animação */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${light}`} />
          <div className="min-w-0">
            <div className="text-sm font-medium">{lightLabel}</div>
            <div className="text-[11px] text-[var(--t2)]">
              {pairingActive && link !== null && link.lastSeenMs !== null
                ? `último contato há ${Math.max(0, Math.round((Date.now() - link.lastSeenMs) / 1000))} s`
                : 'cole o bloco no chat da sua IA-web — a luz acende no primeiro contato'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setPanelOpen(true)}
          title="Modos, pausa e auditoria da ponte (cockpit completo da t30)"
          className="shrink-0 px-2.5 py-1.5 rounded-lg bg-[var(--s2)] hover:bg-[var(--s0)] border border-[var(--b1)] text-[11px] font-medium flex items-center gap-1.5 transition-colors"
        >
          <Radio className="w-3.5 h-3.5" />
          <span>Painel completo</span>
        </button>
      </div>

      {pairingActive !== true ? (
        <div className="space-y-2">
          <label className="text-xs font-medium text-[var(--t2)] block">URL do relay</label>
          <input
            type="url"
            placeholder="https://relay-da-casa … ou a URL do seu relay self-host"
            value={relayInput}
            onChange={(e) => {
              setRelayInput(e.target.value);
              setRelayError(null);
            }}
            className="w-full px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[13px] text-[var(--t1)] outline-none focus:border-[var(--gc-blue)] placeholder:text-[var(--t3)] font-mono"
          />
          {relayError !== null && <div className="text-xs text-[var(--err)]">{relayError}</div>}
          <button
            type="button"
            onClick={handleConnect}
            disabled={pairing === 'reg'}
            className="px-4 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:opacity-60 text-white text-xs font-medium transition-colors flex items-center gap-2"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>{pairing === 'reg' ? 'Registrando no relay…' : 'Conectar e gerar o bloco'}</span>
          </button>
          {pairError !== null && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-[var(--err)] leading-relaxed">
              {pairError}
            </div>
          )}
          <p className="text-[11px] text-[var(--t3)] leading-relaxed">
            Gera o bloco com a skill completa embutida (nada de digitar token). Gerar de novo revoga o pareamento
            anterior na hora — um token ativo por vez.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-[var(--t2)]">Bloco para colar no chat da sua IA</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="px-3 py-1.5 rounded-lg bg-[var(--s2)] hover:bg-[var(--s0)] border border-[var(--b1)] text-xs font-medium flex items-center gap-1.5 transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copiado' : 'Copiar bloco'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmUnpair !== true) {
                    setConfirmUnpair(true); // 1º clique arma; sem timer (molde confirmRevert)
                    return;
                  }
                  setConfirmUnpair(false);
                  ponteStore.unpair();
                }}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  confirmUnpair
                    ? 'bg-red-500/10 border-red-500/40 text-[var(--err)]'
                    : 'bg-[var(--s0)] border-[var(--b1)] text-[var(--t2)] hover:text-[var(--err)] hover:border-red-500/40'
                }`}
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>{confirmUnpair ? 'Confirmar desemparelhar?' : 'Desemparelhar'}</span>
              </button>
            </div>
          </div>
          {copyNote !== null && (
            <div
              className={`text-[11px] leading-relaxed ${
                copyNote.ok ? 'text-emerald-600' : 'text-amber-600'
              }`}
            >
              {copyNote.msg}
            </div>
          )}
          <textarea
            ref={blockRef}
            readOnly
            value={
              operatorToken !== null
                ? buildFullPairingBlock(st.pairing.relayUrl, operatorToken)
                : NO_TOKEN_BLOCK_DISPLAY
            }
            className="w-full h-28 px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b1)] text-[11px] font-mono text-[var(--t2)] leading-relaxed resize-none outline-none timeline-scroll select-text"
          />
        </div>
      )}

      {/* EX2 (decisão registrada na spec-modelcenter §4): salvar desconectado
          é INTENÇÃO com aviso honesto — não bloqueio. O dano é zero por
          construção (nada gasta, nada executa até a luz verde). */}
      {connected !== true && (
        <div className="flex items-start gap-2.5 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
          <p className="text-[11px] text-[var(--t2)] leading-relaxed">
            <b className="text-[var(--t1)]">Aviso honesto:</b> salvar a Ponte como cérebro do Diretor com ela{' '}
            <b>desconectada</b> deixa o runtime interno desligado e nada dirigindo até a luz verde. A escolha fica
            salva como intenção — pareamento e configuração são estados independentes.
          </p>
        </div>
      )}

      {/* P15 (§8): crédito onde o usuário vê a feature — adaptado ao card do hub */}
      <p className="text-[11px] text-[var(--t3)] leading-relaxed border-t border-[var(--b1)] pt-2.5">
        {PONTE_CREDIT_LINE} · a skill completa e a LICENSE MIT acompanham o bloco.
      </p>

      {/* cockpit completo da t30 — a MÁQUINA é o ponteStore, este modal só lê */}
      <PontePanelModal isOpen={panelOpen} onClose={() => setPanelOpen(false)} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* [t21] Seletor de nível de raciocínio — honesto por provider:model     */
/* ------------------------------------------------------------------ */

function ThinkingLevelSelector({
  provider,
  customProviderId,
  modelId,
}: {
  provider: AIProvider;
  customProviderId?: string;
  modelId: string;
}) {
  // leitura render-fresh da pref (mesma fonte que o runtime lê); o bump
  // re-renderiza após a escolha — sem useEffect/setState-in-effect
  const [bump, setBump] = useState(0);

  // [t35/MC3] thinking honesto na Ponte: o cérebro é EXTERNO — não existe
  // parâmetro nativo de raciocínio que ESTE app envie; o nível vive nas
  // mãos do usuário na IA-web dele. Grid falso aqui seria desonestidade
  // (N0/N3 da t21: quem não suporta é dito na cara, nunca fingido).
  if (provider === 'ponte') {
    return (
      <div data-ponte-thinking-honest className="space-y-3">
        <p className="text-[var(--t2)] text-xs leading-relaxed">
          A Ponte (IA externa) é o cérebro do Diretor — o nível de raciocínio não é um parâmetro que este app envia:
          quem controla é VOCÊ, no chat da sua IA-web (modelos com modo de raciocínio, instruções de pensar mais,
          etc.). Aqui não há grid porque não há mecanismo nativo — dito na cara, nunca fingido.
        </p>
        <div className="px-3 py-2 rounded-lg border border-[var(--b1)] bg-[var(--s0)] text-xs text-[var(--t2)] leading-relaxed">
          Sub-agentes com provedor real dedicado continuam com níveis normais na aba deles — a Ponte não é roteável
          por função (não-meta da t35).
        </div>
      </div>
    );
  }

  const customProviders = loadCustomProviders();
  const custom = customProviders.find((p) => p.id === customProviderId);
  const protocol = protocolOfProvider(provider, custom);
  const cap = thinkingSupport(provider, modelId, protocol, customProviderId);
  const level: ThinkingLevel = getEffectiveThinkingLevel(provider, modelId, customProviderId);

  const select = (lv: ThinkingLevel) => {
    if (cap.levels[lv] === false) return; // nunca fingimos suporte (N0/N3)
    setThinkingLevelPref(provider, modelId, lv, customProviderId);
    setBump((n) => n + 1);
  };

  const mechanismLabel: Record<string, string> = {
    reasoning_effort: 'reasoning_effort',
    reasoning_effort_openrouter: 'reasoning.effort',
    thinking_budget: 'thinking.budget_tokens',
    thinking_budget_gemini: 'thinkingBudget',
    think_ollama: 'think',
    model_only: 'controle por modelo',
    none: 'sem mecanismo',
  };

  return (
    <div className="space-y-4">
      <p className="text-[var(--t2)] text-xs leading-relaxed">
        O nível vira parâmetro REAL na chamada do modelo — mecanismo deste modelo:{' '}
        <span className="font-mono text-[var(--t1)]">{mechanismLabel[cap.mechanism]}</span>. Vale para a
        próxima mensagem. Quem não suporta é dito na cara, nunca fingido.
      </p>

      {/* DeepSeek & cia: o controle é o MODELO, não parâmetro — banner honesto */}
      {cap.mechanism === 'model_only' && cap.note !== undefined && (
        <div className="px-3 py-2 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300 text-xs leading-relaxed">
          {cap.note}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" data-bump={bump}>
        {THINKING_LEVELS.map((t) => {
          const ok = cap.levels[t.id] === true;
          const tooltip = ok === true ? t.hint : cap.note !== undefined ? cap.note : 'Não suportado neste modelo';
          return (
            <div
              key={t.id}
              onClick={ok === true ? () => select(t.id) : undefined}
              title={tooltip}
              className={`p-4 rounded-xl border transition-all ${
                ok === false
                  ? 'opacity-40 cursor-not-allowed bg-[var(--s0)] border-[var(--b1)]'
                  : level === t.id
                    ? 'bg-[var(--acc-soft)] border-[var(--gc-blue)] cursor-pointer'
                    : 'bg-[var(--s0)] border-[var(--b1)] hover:border-[var(--acc-border)] cursor-pointer'
              }`}
            >
              <h3
                className={`font-semibold text-sm mb-1.5 ${
                  ok === true && level === t.id ? 'text-[var(--acc-text)]' : 'text-[var(--t1)]'
                }`}
              >
                {t.label}
              </h3>
              <p className="text-xs text-[var(--t1)] mb-1 leading-relaxed">{t.hint}</p>
              {ok === false && (
                <p className="text-[10px] text-[var(--t2)] font-medium">não suportado</p>
              )}
            </div>
          );
        })}
      </div>

      {cap.mechanism !== 'model_only' && cap.note !== undefined && (
        <p className="text-[var(--t2)] text-xs leading-relaxed">{cap.note}</p>
      )}
    </div>
  );
}

export function ModelHubModal({ isOpen, onClose, currentConfig, onSaveConfig, focusPonte }: ModelHubModalProps) {
  const [config, setConfig] = useState<AIAgentMasterConfig>(currentConfig || subAgentRouter.getConfig());
  const [localModels, setLocalModels] = useState<LocalModelInfo[]>(
    LOCAL_MODELS_CATALOG.map((m) => ({ ...m }))
  );
  const [checkingOllama, setCheckingOllama] = useState(false);
  const [ollamaNote, setOllamaNote] = useState<string>('');
  const [pullingModel, setPullingModel] = useState<string | null>(null);
  // [r16/A.2] endpoint do servidor Demucs local (mesma chave que a tool lê:
  // galaxycut_api_keys.demucs_local — readDemucsEndpoint)
  const [demucsEndpoint, setDemucsEndpoint] = useState<string>(() => {
    try {
      return JSON.parse(localStorage.getItem('galaxycut_api_keys') || '{}').demucs_local || '';
    } catch {
      return '';
    }
  });
  const [demucsNote, setDemucsNote] = useState<string>('');
  // [r17/t66·d4] endpoint do servidor Whisper local (mesma chave que a tool
  // lê: galaxycut_api_keys.whisper_local — readWhisperEndpoint)
  const [whisperLocalEndpoint, setWhisperLocalEndpoint] = useState<string>(() => {
    try {
      return JSON.parse(localStorage.getItem('galaxycut_api_keys') || '{}').whisper_local || '';
    } catch {
      return '';
    }
  });
  const [whisperLocalNote, setWhisperLocalNote] = useState<string>('');
  // [t43] download/limpeza do Whisper tem progresso próprio (não é ollama pull)
  const [whisperBusy, setWhisperBusy] = useState(false);
  const localModelsAutoChecked = useRef(false);
  const [activeTab, setActiveTab] = useState<'director' | 'subagents' | 'local_models' | 'thinking' | 'usage'>('director');
  const [savedSuccess, setSavedSuccess] = useState(false);
  // [t35/MC4·P16] destaque da entrada Ponte quando o hub abre POR ATALHO
  const [ponteFocus, setPonteFocus] = useState(false);
  // [t35/MC1] confirmação visual do lote — por função, antes → depois; só
  // some por dismiss explícito (sobrevive ao clique em Salvar — nenhum
  // setting silencioso, spec-modelcenter §2).
  const [batchReport, setBatchReport] = useState<{
    mode: 'todas' | 'herdam';
    lines: { role: SubAgentRole; title: string; from: string; to: string }[];
  } | null>(null);

  // [t35/MC4·P16] sync do atalho NO MOMENTO DA ABERTURA/FECHAMENTO (sync de
  // props em transição de isOpen — o modal continua montado, molde da casa):
  // abriu POR ATALHO → tab do Diretor + destaque; fechou → destaque zera pro
  // próximo uso. O atalho NUNCA seleciona o provider sozinho.
  useEffect(() => {
    if (isOpen !== true) {
      setPonteFocus(false);
      return;
    }
    if (focusPonte === true) {
      setActiveTab('director');
      setPonteFocus(true);
    }
  }, [isOpen, focusPonte]);

  const customProviders = loadCustomProviders();

  const directorApiKeyValue = (dir: SubAgentAPIConfig): string => {
    if (dir.provider === 'custom') {
      return customProviders.find((p) => p.id === dir.customProviderId)?.apiKey || dir.apiKey || '';
    }
    if (typeof localStorage !== 'undefined') {
      try {
        const keys = JSON.parse(localStorage.getItem('galaxycut_api_keys') || '{}');
        return dir.apiKey || keys[dir.provider] || '';
      } catch {
        /* noop */
      }
    }
    return dir.apiKey || '';
  };

  const updateDirector = (patch: Partial<SubAgentAPIConfig>) => {
    setConfig((prev) => ({
      ...prev,
      mainDirector: { ...prev.mainDirector, ...patch },
    }));
  };

  /* ------------ [t35/MC1] AÇÕES EM LOTE (input do Luke) ------------ */

  /** Rótulo honesto de provider/modelo para o cartão de confirmação. */
  const providerLabelOf = (p: SubAgentAPIConfig): string => {
    if (p.provider === 'custom') {
      return customProviders.find((c) => c.id === p.customProviderId)?.name || 'personalizado';
    }
    return PROVIDER_LABELS[p.provider] || p.provider;
  };

  const modelDescOf = (p: SubAgentAPIConfig): string =>
    p.modelName ? `${p.modelName} (${providerLabelOf(p)})` : `${providerLabelOf(p)} (modelo ainda não escolhido)`;

  const directorDesc = (): string =>
    config.mainDirector.provider === 'ponte'
      ? 'Ponte (IA externa)'
      : modelDescOf(config.mainDirector);

  /** "Usar este modelo em todas as funções": aplica provider+modelo do
   * Diretor em TODOS os sub-agentes HABILITADOS de uma vez (spec §2 — os que
   * já herdavam seguem herdando: efeito final idêntico, mecanismo são). */
  const applyDirectorToAll = () => {
    const d = config.mainDirector;
    if (d.provider === 'ponte') return; // guard: não-meta (botão desabilitado)
    const next = (config.delegatedSubAgents || []).slice();
    const lines: { role: SubAgentRole; title: string; from: string; to: string }[] = [];
    for (const sub of SUBAGENT_DEFS) {
      const current: SubAgentAPIConfig =
        next.find((s) => s.role === sub.role) || {
          role: sub.role,
          provider: d.provider,
          customProviderId: undefined,
          modelName: '',
          apiKey: '',
          enabled: false,
        };
      if (current.enabled === true) {
        const from = modelDescOf(current);
        const idx = next.findIndex((s) => s.role === sub.role);
        const updated: SubAgentAPIConfig = {
          ...current,
          provider: d.provider,
          customProviderId: d.customProviderId,
          modelName: d.modelName,
          enabled: true,
        };
        if (idx >= 0) next[idx] = updated;
        else next.push(updated);
        lines.push({ role: sub.role, title: sub.title, from, to: modelDescOf(updated) });
      } else {
        lines.push({
          role: sub.role,
          title: sub.title,
          from: `herda o Diretor (${modelDescOf(current)})`,
          to: `já herda o Diretor (${directorDesc()}) — sem mudança`,
        });
      }
    }
    setConfig({ ...config, delegatedSubAgents: next });
    setBatchReport({ mode: 'todas', lines });
  };

  /** "Todos herdam" (o inverso): TODOS os papéis voltam a enabled=false. */
  const applyAllInherit = () => {
    const next = (config.delegatedSubAgents || []).slice();
    const lines: { role: SubAgentRole; title: string; from: string; to: string }[] = [];
    for (const sub of SUBAGENT_DEFS) {
      const current: SubAgentAPIConfig =
        next.find((s) => s.role === sub.role) || {
          role: sub.role,
          provider: config.mainDirector.provider,
          customProviderId: undefined,
          modelName: '',
          apiKey: '',
          enabled: false,
        };
      if (current.enabled === true) {
        const idx = next.findIndex((s) => s.role === sub.role);
        if (idx >= 0) next[idx] = { ...current, enabled: false };
        lines.push({ role: sub.role, title: sub.title, from: modelDescOf(current), to: `herda o Diretor (${directorDesc()})` });
      } else {
        lines.push({ role: sub.role, title: sub.title, from: `herda o Diretor (${directorDesc()})`, to: `já herdava — sem mudança` });
      }
    }
    setConfig({ ...config, delegatedSubAgents: next });
    setBatchReport({ mode: 'herdam', lines });
  };

  // [t46] CRASH FIX — Rules of Hooks: este useEffect vivia DEPOIS do
  // `if (!isOpen) return null;` abaixo (veio da t43): com o hub fechado ele
  // não registrava, ao abrir o hook a MAIS explodia com "Rendered more
  // hooks than during the previous render" → ErrorBoundary → "Recuperação
  // de Sessão" em LOOP na home E dentro do projeto (o usuário não conseguia
  // mais abrir Modelos & APIs — bug reproduzido no browser pelo líder).
  // Aqui ele roda em TODA renderização, incondicional — o corpo já se guarda
  // com `if (!isOpen)` / `if (activeTab !== 'local_models')`. Os handlers
  // (refreshWhisperRow/checkOllama) são consts definidos abaixo do early
  // return; o closure só os toca DEPOIS da renderização completa (com o hub
  // aberto eles sempre existem — com ele fechado o guarda sai antes).
  useEffect(() => {
    if (!isOpen) {
      localModelsAutoChecked.current = false; // nova abertura = nova sondagem
      return;
    }
    if (activeTab !== 'local_models') return;
    refreshWhisperRow();
    if (!localModelsAutoChecked.current) {
      localModelsAutoChecked.current = true;
      checkOllama();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dispara na entrada da aba, 1×/abertura
  }, [isOpen, activeTab]);

  if (!isOpen) return null;

  const handleSave = () => {
    subAgentRouter.updateConfig(config);
    onSaveConfig?.(config);
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 700);
  };

  /**
   * [t43] estado REAL do Whisper (transcrição de áudio) — a dor do teste:
   * "a descrição fala que já foi baixado e eu não consigo fazer nada com o
   * modelo, não tem botão pra desinstalar nem pra baixar de novo". Agora a
   * linha mede a MESMA chave que o editor usa (gc_whisper_ready:*) e tem
   * ciclo de vida completo: Baixar agora / Limpar cache.
   */
  const readWhisperState = (): { model: WhisperModelId; cached: boolean } => {
    try {
      const settings = JSON.parse(localStorage.getItem('galaxycut_settings_v1') || '{}');
      const model: WhisperModelId = ['tiny', 'base', 'small'].includes(settings.whisperModel)
        ? settings.whisperModel
        : 'base';
      const cached = localStorage.getItem(whisperReadyKey(MODEL_IDS[model])) === '1';
      return { model, cached };
    } catch {
      return { model: 'base', cached: false };
    }
  };

  const refreshWhisperRow = () => {
    const { model, cached } = readWhisperState();
    setLocalModels((prev) =>
      prev.map((m) =>
        m.id === 'whisper_offline'
          ? {
              ...m,
              downloaded: cached,
              detected: true, // MEDIDO da chave real do cache — não é a descrição estática
              description: cached
                ? `Transcrição local pronta (modelo ${model}). Gera legendas word-level no Editor e na tool do agente — offline, sem tokens de API.`
                : `Ainda não baixado (modelo ${model} selecionado). Baixe agora (~80 MB, fica em cache) ou gere legendas uma vez no Editor.`,
            }
          : m
      )
    );
  };

  const downloadWhisper = async () => {
    const { model } = readWhisperState();
    setWhisperBusy(true);
    setOllamaNote(`Baixando Whisper ${model}… (~80 MB na 1ª vez; depois fica em cache)`);
    try {
      await downloadModel(model, (p) => {
        if (p.pct != null) setOllamaNote(`Baixando Whisper ${model}… ${Math.round(p.pct * 100)}%`);
      });
      setOllamaNote(`Whisper ${model} pronto — transcrição local liberada (offline).`);
    } catch (e: any) {
      setOllamaNote(`Falha ao baixar o Whisper: ${String(e?.message || e).slice(0, 160)} (verifique a rede — o download vem do CDN do transformers.js)`);
    } finally {
      setWhisperBusy(false);
      refreshWhisperRow();
    }
  };

  const clearWhisperCache = async () => {
    try {
      for (const id of Object.values(MODEL_IDS)) {
        localStorage.removeItem(whisperReadyKey(id));
      }
      if (typeof caches !== 'undefined') {
        await caches.delete('transformers-cache').catch(() => {});
      }
      setOllamaNote('Cache do Whisper limpo. O modelo baixa de novo na próxima geração de legendas.');
    } catch (e: any) {
      setOllamaNote(`Não consegui limpar o cache: ${String(e?.message || e).slice(0, 160)}`);
    }
    refreshWhisperRow();
  };

  /** [t43] Remove um modelo Ollama de verdade (ollama rm via IPC — spec §6). */
  const removeModel = async (modelTag: string) => {
    const bridge = (window as any).galaxyDesktop;
    if (!bridge?.isDesktop || typeof bridge.runCommand !== 'function') {
      setOllamaNote('Remover só roda no app desktop. No navegador: rode "ollama rm ' + modelTag + '" no terminal.');
      return;
    }
    setPullingModel(modelTag);
    setOllamaNote(`Removendo ${modelTag}…`);
    try {
      const res = await bridge.runCommand('ollama', ['rm', modelTag], { timeoutMs: 60000 });
      if (res.code === 0) {
        setOllamaNote(`Modelo ${modelTag} removido.`);
        await checkOllama();
      } else {
        setOllamaNote(`Falha ao remover ${modelTag}: ${(res.stderr || res.error || 'erro desconhecido').slice(0, 200)}`);
      }
    } finally {
      setPullingModel(null);
    }
  };

  /** [r17/t66·d4] Salva o endpoint Whisper local na MESMA chave que a tool
   * lê (galaxycut_api_keys.whisper_local) e testa o contrato do wrapper. */
  const saveWhisperLocalEndpoint = async () => {
    setWhisperLocalNote('');
    try {
      const keys = JSON.parse(localStorage.getItem('galaxycut_api_keys') || '{}');
      const ep = whisperLocalEndpoint.trim();
      if (ep) keys.whisper_local = ep;
      else delete keys.whisper_local;
      localStorage.setItem('galaxycut_api_keys', JSON.stringify(keys));
    } catch {
      setWhisperLocalNote('Não consegui salvar a chave (localStorage) — tente de novo.');
      return;
    }
    setLocalModels((prev) => prev.map((m) => (m.id === 'whisper_local_server' ? { ...m, detected: true } : m)));
    if (!whisperLocalEndpoint.trim()) {
      setWhisperLocalNote('Endpoint limpo — a transcrição volta ao wasm base com a guarda de alucinação (offline-first).');
      return;
    }
    try {
      const res = await fetch(whisperLocalEndpoint.trim().replace(/\/+$/, '') + '/health');
      const j: any = await res.json();
      setWhisperLocalNote(
        j?.ok
          ? `Servidor Whisper vivo em ${whisperLocalEndpoint.trim()} (modelo ${j.model || 'large-v3'}). A transcrição word-level passa a ser do large-v3 — a guarda de alucinação continua ativa nos dois motores.`
          : `Endpoint respondeu, mas sem ok:true — confira se é o wrapper da casa (scripts/whisper-local-server.py).`
      );
    } catch (e: any) {
      setWhisperLocalNote(
        `Endpoint salvo, mas não respondeu agora (${String(e?.message || e).slice(0, 60)}). ` +
          'A tool usará o wasm base com a guarda até o servidor acordar (honest-degraded — o motor NÃO mente sobre o método).'
      );
    }
  };

  /** [r16/A.2] Salva o endpoint Demucs na MESMA chave que a tool lê
   * (galaxycut_api_keys.demucs_local) e testa o contrato do wrapper da casa. */
  const saveDemucsEndpoint = async () => {
    setDemucsNote('');
    try {
      const keys = JSON.parse(localStorage.getItem('galaxycut_api_keys') || '{}');
      const ep = demucsEndpoint.trim();
      if (ep) keys.demucs_local = ep;
      else delete keys.demucs_local;
      localStorage.setItem('galaxycut_api_keys', JSON.stringify(keys));
    } catch {
      setDemucsNote('Não consegui salvar a chave (localStorage) — tente de novo.');
      return;
    }
    setLocalModels((prev) => prev.map((m) => (m.id === 'demucs_stems_local' ? { ...m, detected: true } : m)));
    if (!demucsEndpoint.trim()) {
      setDemucsNote('Endpoint limpo — a tool de stems volta ao DSP com a nota honesta (honest-degraded).');
      return;
    }
    try {
      const res = await fetch(demucsEndpoint.trim().replace(/\/+$/, '') + '/health');
      const j: any = await res.json();
      setDemucsNote(
        j?.ok
          ? `Servidor Demucs vivo em ${demucsEndpoint.trim()} (modelo ${j.model || 'htdemucs'}). Os stems passam a ser do modelo.`
          : `Endpoint respondeu, mas sem ok:true — confira se é o wrapper da casa (scripts/demucs-local-server.py).`
      );
    } catch (e: any) {
      setDemucsNote(
        `Endpoint salvo, mas não respondeu agora (${String(e?.message || e).slice(0, 60)}). ` +
          'A tool usará o DSP até o servidor acordar (honest-degraded — o stem NÃO mente sobre o método).'
      );
    }
  };

  const checkOllama = async () => {
    setCheckingOllama(true);
    setOllamaNote('');
    let endpoint = 'http://127.0.0.1:11434';
    try {
      const keys = JSON.parse(localStorage.getItem('galaxycut_api_keys') || '{}');
      if (keys.ollama_local) endpoint = keys.ollama_local;
    } catch {
      /* noop */
    }

    const res = await fetchProviderModels({ provider: 'ollama_local', apiKeyOrEndpoint: endpoint });
    setCheckingOllama(false);

    if (!res.ok) {
      setOllamaNote(res.error || 'Não foi possível conectar ao Ollama.');
      setLocalModels((prev) => prev.map((m) => (m.id === 'ollama_local_llm' ? { ...m, downloaded: false, active: false } : m)));
      return;
    }

    setOllamaNote(
      res.models.length > 0
        ? `Ollama conectado: ${res.models.length} modelo(s) instalados.`
        : 'Ollama conectado, mas nenhum modelo instalado. Use "ollama pull <modelo>" no terminal.'
    );

    const installedList = res.models.map((x) => x.id);
    setLocalModels((prev) =>
      prev.map((m) => {
        if (m.id === 'ollama_local_llm') {
          const installed = installedList.join(', ').slice(0, 160);
          return {
            ...m,
            downloaded: installedList.length > 0,
            active: installedList.length > 0,
            detected: true,
            description: installed ? `Instalados: ${installed}` : 'Nenhum modelo LLM local instalado ainda.',
          };
        }
        if (m.ollamaTag) {
          // marca baixado quando a tag dele de fato existe no servidor local
          const isInstalled = installedList.some((tag) => tag === m.ollamaTag || tag.startsWith(m.ollamaTag + ':') || m.ollamaTag!.startsWith(tag.split(':')[0]));
          return { ...m, downloaded: isInstalled, detected: true };
        }
        return m;
      })
    );
    // [t43] o Verificar mede TAMBÉM o Whisper (chave real do cache do editor)
    refreshWhisperRow();
  };

  /** Baixa um modelo local — de verdade no app desktop (ollama pull via IPC). */
  const pullModel = async (modelTag: string) => {
    const bridge = (window as any).galaxyDesktop;
    if (!bridge?.isDesktop || typeof bridge.runCommand !== 'function') {
      setOllamaNote(
        'O download só roda no app desktop. No navegador: instale o Ollama (ollama.com), rode "ollama pull ' + modelTag + '" no terminal e clique em Verificar.'
      );
      return;
    }
    setPullingModel(modelTag);
    setOllamaNote(`Baixando ${modelTag}… isso pode levar alguns minutos (o modelo completo é grande).`);
    try {
      const res = await bridge.runCommand('ollama', ['pull', modelTag], { timeoutMs: 15 * 60 * 1000 });
      if (res.code === 0) {
        setOllamaNote(`Modelo ${modelTag} baixado. Verificando instalação…`);
        await checkOllama();
      } else {
        setOllamaNote(`Falha ao baixar ${modelTag}: ${(res.stderr || res.error || 'erro desconhecido').slice(0, 200)}`);
      }
    } finally {
      setPullingModel(null);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {/* [t45/C5] Onda 1 shadcn: overlay manual → radix Dialog (portal, foco
          preso, ESC e clique-fora de graça; d2: zero pacote novo) — o hub de
          1.756 linhas migra SÓ a camada de overlay; conteúdo/visual intactos. */}
      <DialogContent
        showCloseButton={false}
        className="w-full max-w-3xl rounded-2xl bg-[var(--s0)] border border-[var(--b1)] shadow-[0_16px_50px_rgba(20,30,70,0.14)] overflow-hidden flex flex-col max-h-[88vh] text-[var(--t1)] gap-0 p-0 animate-in fade-in duration-200"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--b1)] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--acc-soft)] border border-[var(--acc-border)] flex items-center justify-center">
              <Cpu className="w-5 h-5 text-[var(--gc-blue)]" />
            </div>
            <div>
              <DialogTitle className="text-[15px] font-semibold">Central de IA e Sub-Agentes</DialogTitle>
              <p className="text-xs text-[var(--t2)] mt-0.5">
                Diretor, sub-agentes especializados, modelos locais e nível de raciocínio
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[var(--s2)] text-[var(--t2)] hover:text-[var(--t1)] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        {/* [t51] fix do scrollbar sobre as abas (pedido de campo): o container
            de scroll ganha altura PRÓPRIA pra barra (fina, 4px) — a fileira de
            abas deixa de ser coberta pelo scrollbar horizontal em janelas
            estreitas. Borda na caixa EXTERNA (abaixo da barra), underline da
            aba ativa colado na fileira interna. */}
        <div className="border-b border-[var(--b1)] bg-[var(--s0)] overflow-x-auto tabs-scroll shrink-0">
          <div className="flex px-6 gap-6 text-sm font-medium min-w-max h-[46px]">
            {[
              { id: 'director' as const, label: 'Agente Diretor', icon: Cpu },
              { id: 'subagents' as const, label: 'Sub-Agentes', icon: Users },
              { id: 'local_models' as const, label: 'Modelos Locais', icon: Package },
              { id: 'thinking' as const, label: 'Níveis de Thinking', icon: Brain },
              { id: 'usage' as const, label: 'Uso & Custo', icon: Gauge },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-3 border-b-2 transition-all whitespace-nowrap flex items-center gap-1.5 self-stretch ${
                    isActive
                      ? 'border-[var(--gc-blue)] text-[var(--acc-text)]'
                      : 'border-transparent text-[var(--t2)] hover:text-[var(--t1)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* [t35/MC4·P16] O BANNER VIRA ATALHO — a descoberta da ponte agora
            VIVE NESTE HUB como provider de primeira classe no seletor do
            Diretor (emenda P16 da spec t30); este banner não duplica a
            máquina, APONTA: 1 clique → tab do Diretor com destaque na entrada
            (o usuário escolhe — nenhum setting mudado em silêncio pelo
            atalho). Crédito MicaelSanPedro (P15/§8) permanece onde o usuário
            vê a feature. */}
        <div className="px-6 pt-4">
          <button
            type="button"
            data-ponte-shortcut
            onClick={() => {
              setActiveTab('director');
              setPonteFocus(true);
            }}
            title="Ir para o seletor do Diretor — a Ponte (IA externa) é uma das opções de provedor"
            className="w-full text-left p-3 rounded-xl bg-[var(--s1)] border border-[var(--b1)] hover:border-[var(--acc-border)] transition-colors"
          >
            <p className="text-xs text-[var(--t2)] leading-relaxed">
              <b className="text-[var(--t1)]">Não tem API key?</b> A <b>Ponte (IA externa)</b> vive aqui: conecte a IA
              que você já usa (chat da web) direto no seletor do Diretor — ela dirige o editor com o mesmo cérebro de
              gates e reversão. · Ponte Local por <b>MicaelSanPedro</b> (MIT).
            </p>
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-sm timeline-scroll">
          {/* ---------- Diretor ---------- */}
          {activeTab === 'director' && (
            <div className="p-5 rounded-xl bg-[var(--s0)] border border-[var(--b1)] space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-semibold text-[var(--t1)]">
                  <span>Agente Diretor Principal</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--acc-soft)] text-[var(--acc-text)] border border-[var(--acc-border)]">
                    Orquestrador
                  </span>
                </div>
              </div>
              <p className="text-xs text-[var(--t2)] leading-relaxed">
                Coordena todo o fluxo de edição: briefing, cortes na timeline, worklogs e exportação.
                Quando um sub-agente não tem modelo dedicado, a tarefa roda aqui.
              </p>

              {/* [t35/MC4·P16] DESTaque do atalho: o hub foi aberto JÁ na opção
                  Ponte (banner/Home ou launcher) — a seta honesta aponta a
                  entrada; o usuário clica e escolhe (nenhum setting silencioso). */}
              {ponteFocus === true && config.mainDirector.provider !== 'ponte' && (
                <div data-ponte-focus-hint className="px-3 py-2 rounded-lg bg-[var(--acc-soft)] border border-[var(--acc-border)] text-xs text-[var(--acc-text)] leading-relaxed">
                  A Ponte (IA externa) mora no seletor abaixo — última opção antes dos personalizados. Escolha-a para
                  conectar a IA que você já usa.
                </div>
              )}

              <div className={config.mainDirector.provider === 'ponte' ? 'space-y-0' : 'grid grid-cols-2 gap-3'}>
                <div>
                  <label className="text-xs text-[var(--t2)] mb-1 block font-medium">Provedor:</label>
                  <select
                    value={
                      config.mainDirector.provider === 'custom'
                        ? `custom:${config.mainDirector.customProviderId || ''}`
                        : config.mainDirector.provider
                    }
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v.startsWith('custom:')) {
                        const cpId = v.slice(7);
                        updateDirector({ provider: 'custom', customProviderId: cpId, modelName: '' });
                      } else if (v === 'ponte') {
                        // [t35/MC2] modelName ZERO inventado: o modelo é a
                        // IA-web do usuário; o gargalo recusa antes de checar.
                        // A chave antiga fica preservada (invisível) para o
                        // retorno — nenhum setting destruído em silêncio.
                        updateDirector({ provider: 'ponte', customProviderId: undefined, modelName: '' });
                      } else {
                        const newProv = v as AIProvider;
                        const defaultModels = getModelsForProvider(newProv);
                        updateDirector({ provider: newProv, customProviderId: undefined, modelName: defaultModels[0]?.id || '' });
                      }
                    }}
                    className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] focus:border-[var(--gc-blue)] outline-none text-[13px]"
                  >
                    {Object.entries(PROVIDER_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                    {/* [t35/MC2] PONTE COMO PROVIDER — entrada de primeira classe
                        ao lado do BYOK (P16: o novo endereço do F0). SÓ no seletor
                        do Diretor — não-meta: sem roteamento por função. */}
                    <option data-ponte-option value="ponte">{PONTE_PROVIDER_LABEL}</option>
                    {customProviders.map((cp) => (
                      <option key={cp.id} value={`custom:${cp.id}`}>
                        {cp.name} (personalizado)
                      </option>
                    ))}
                  </select>
                </div>

                {/* [t35/MC2] escolhida a Ponte, os campos de API key SOMEM —
                    a "chave" da ponte é o pareamento (spec-modelcenter §3.1). */}
                {config.mainDirector.provider !== 'ponte' && (
                  <div>
                    <label className="text-xs text-[var(--t2)] mb-1 block font-medium">
                      Chave de API {config.mainDirector.provider !== 'ollama_local' && '(salva no navegador)'}:
                    </label>
                    <input
                      type="password"
                      placeholder={
                        config.mainDirector.provider === 'ollama_local'
                          ? 'http://127.0.0.1:11434'
                          : 'sk-… / gsk_… / vazio = usa a chave salva no wizard'
                      }
                      value={directorApiKeyValue(config.mainDirector)}
                      onChange={(e) => updateDirector({ apiKey: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] focus:border-[var(--gc-blue)] outline-none text-[13px] placeholder:text-[var(--t3)]"
                    />
                  </div>
                )}
              </div>

              {/* [t35/MC2] PONTE COMO PROVIDER: no lugar do picker de modelo, o
                  card de pareamento da t30 (gerar bloco/copiar/luz/desemparelhar).
                  O modelo da IA-web do usuário não é gerenciado por este app. */}
              {config.mainDirector.provider === 'ponte' ? (
                <PonteProviderCard />
              ) : (
                <ModelSearchPicker
                  provider={config.mainDirector.provider}
                  customProviderId={config.mainDirector.customProviderId}
                  apiKey={directorApiKeyValue(config.mainDirector)}
                  selectedModelId={config.mainDirector.modelName}
                  onSelectModel={(modelId) => updateDirector({ modelName: modelId })}
                  label="Modelo do Diretor:"
                />
              )}
            </div>
          )}

          {/* ---------- Sub-agentes ---------- */}
          {activeTab === 'subagents' && (
            <div className="space-y-4">
              <p className="text-[var(--t2)] text-xs leading-relaxed">
                Cada função especializada pode rodar num modelo dedicado (mais barato/rápido) ou herdar o
                modelo do Diretor. O agente delega automaticamente quando a função está ativa.
              </p>

              {/* [t35/MC1] AÇÕES EM LOTE (input do Luke): trocar todas as funções
                  de uma vez — com confirmação visual do que mudou (rascunho até
                  Salvar; nenhum setting silencioso — spec-modelcenter §2). */}
              <div data-batch-actions className="p-4 rounded-xl bg-[var(--s1)] border border-[var(--b1)] space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="text-xs text-[var(--t2)] leading-relaxed">
                    Ações em lote — 5 funções de uma vez. Diretor atual:{' '}
                    <b className="text-[var(--t1)]">{directorDesc()}</b>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-batch-todas
                      onClick={applyDirectorToAll}
                      disabled={config.mainDirector.provider === 'ponte'}
                      title={
                        config.mainDirector.provider === 'ponte'
                          ? 'A Ponte é o cérebro único do Diretor — não é roteável por função (não-meta da t35). Funções dedicadas seguem precisando de um provedor real.'
                          : `Aplica ${directorDesc()} em todos os sub-agentes com modelo dedicado — quem herdava continua herdando (mesmo efeito)`
                      }
                      className="px-3.5 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:bg-[var(--b2)] disabled:cursor-not-allowed disabled:hover:bg-[var(--b2)] text-white text-xs font-medium transition-colors"
                    >
                      Usar este modelo em todas as funções
                    </button>
                    <button
                      type="button"
                      data-batch-herdam
                      onClick={applyAllInherit}
                      title="Todas as funções voltam a herdar o modelo do Diretor (desliga os modelos dedicados)"
                      className="px-3.5 py-2 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-[var(--t1)] text-xs font-medium transition-colors"
                    >
                      Todos herdam o Diretor
                    </button>
                  </div>
                </div>
                {config.mainDirector.provider === 'ponte' && (
                  <p className="text-[11px] text-amber-500 leading-relaxed">
                    A Ponte não é roteável por função (não-meta da t35) — por isso o botão fica desabilitado.
                    "Todos herdam" segue ativo: herdar a Ponte significa que funções delegadas recusam honestamente
                    até o Diretor ter um provedor real.
                  </p>
                )}
              </div>

              {/* [t35/MC1] CONFIRMAÇÃO VISUAL: por função, antes → depois; some
                  só por dismiss explícito — sobrevive ao Salvar pro usuário ver
                  o que fez (nenhum setting silencioso). */}
              {batchReport !== null && (
                <div data-batch-report className="p-4 rounded-xl bg-[var(--acc-soft)] border border-[var(--acc-border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[var(--acc-text)]">
                      {batchReport.mode === 'todas'
                        ? `Aplicado em todas as funções — ${directorDesc()}`
                        : 'Todos herdam o Diretor — confirmação'}
                    </div>
                    <button
                      type="button"
                      onClick={() => setBatchReport(null)}
                      title="Entendi"
                      className="w-6 h-6 rounded-lg hover:bg-[var(--s2)] text-[var(--t2)] hover:text-[var(--t1)] flex items-center justify-center transition-colors shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {batchReport.lines.map((l) => (
                      <div key={l.role} className="text-[11px] text-[var(--t2)] leading-relaxed flex flex-wrap gap-x-1">
                        <b className="text-[var(--t1)]">{l.title}:</b>
                        <span> {l.from}</span>
                        <span className="text-[var(--acc-text)] font-medium"> → {l.to}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[10px] text-[var(--t3)] leading-relaxed border-t border-[var(--acc-border)]/30 pt-1.5">
                    Mudanças em rascunho — valem ao clicar em Salvar Configurações, como tudo neste hub.
                  </p>
                </div>
              )}

              {SUBAGENT_DEFS.map((sub) => {
                const current: SubAgentAPIConfig =
                  config.delegatedSubAgents?.find((s) => s.role === sub.role) || {
                    role: sub.role,
                    provider: config.mainDirector.provider,
                    customProviderId: config.mainDirector.customProviderId,
                    modelName: '',
                    apiKey: '',
                    enabled: false,
                  };
                const enabled = current.enabled === true;

                const updateSub = (patch: Partial<SubAgentAPIConfig>) => {
                  const updated = (config.delegatedSubAgents || []).filter((s) => s.role !== sub.role);
                  updated.push({ ...current, ...patch });
                  setConfig({ ...config, delegatedSubAgents: updated });
                };

                return (
                  <div key={sub.role} className={`p-4 rounded-xl border space-y-3 ${enabled ? 'bg-[var(--s0)] border-[var(--acc-border)]' : 'bg-[var(--s0)] border-[var(--b1)]'}`}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-medium text-[var(--t1)]">
                          <span className="truncate">{sub.title}</span>
                        </div>
                        <p className="text-xs text-[var(--t2)] mt-0.5">{sub.desc}</p>
                      </div>

                      {/* Toggle dedicado/herdado */}
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`text-xs ${enabled ? 'text-[var(--acc-text)] font-medium' : 'text-[var(--t2)]'}`}>
                          {enabled ? 'Modelo dedicado' : 'Herdar Diretor'}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateSub({ enabled: !enabled })}
                          className={`relative w-10 h-5.5 rounded-full transition-colors ${enabled ? 'bg-[var(--gc-blue)]' : 'bg-[var(--b2)]'}`}
                          style={{ height: 22 }}
                          title={enabled ? 'Desativar modelo dedicado (usa o Diretor)' : 'Ativar modelo dedicado para esta função'}
                        >
                          <span
                            className={`absolute top-[3px] w-4 h-4 rounded-full bg-white transition-all ${enabled ? 'left-[22px]' : 'left-[3px]'}`}
                          />
                        </button>
                      </div>
                    </div>

                    {enabled && (
                      <div className="space-y-3 pt-1 border-t border-[var(--b1)]">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs text-[var(--t2)] mb-1 block">Provedor:</label>
                            <select
                              value={
                                current.provider === 'custom'
                                  ? `custom:${current.customProviderId || ''}`
                                  : current.provider
                              }
                              onChange={(e) => {
                                const v = e.target.value;
                                if (v.startsWith('custom:')) {
                                  updateSub({ provider: 'custom', customProviderId: v.slice(7), modelName: '' });
                                } else {
                                  const newProv = v as AIProvider;
                                  const list = getModelsForProvider(newProv);
                                  updateSub({ provider: newProv, customProviderId: undefined, modelName: list[0]?.id || '' });
                                }
                              }}
                              className="w-full px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] text-[13px] outline-none focus:border-[var(--gc-blue)]"
                            >
                              {Object.entries(PROVIDER_LABELS).map(([k, label]) => (
                                <option key={k} value={k}>
                                  {label}
                                </option>
                              ))}
                              {customProviders.map((cp) => (
                                <option key={cp.id} value={`custom:${cp.id}`}>
                                  {cp.name} (personalizado)
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="text-xs text-[var(--t2)] mb-1 block">Chave dedicada (opcional):</label>
                            <input
                              type="password"
                              placeholder="Vazio = chave do Diretor"
                              value={current.apiKey || ''}
                              onChange={(e) => updateSub({ apiKey: e.target.value })}
                              className="w-full px-3 py-2 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-[var(--t1)] text-[13px] outline-none focus:border-[var(--gc-blue)] placeholder:text-[var(--t3)]"
                            />
                          </div>
                        </div>

                        <ModelSearchPicker
                          provider={current.provider}
                          customProviderId={current.customProviderId}
                          apiKey={current.apiKey || directorApiKeyValue(config.mainDirector)}
                          selectedModelId={current.modelName}
                          onSelectModel={(modelId) => updateSub({ modelName: modelId })}
                          label="Modelo do Sub-Agente:"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* ---------- Modelos locais ---------- */}
          {activeTab === 'local_models' && (
            <div className="space-y-4">
              <p className="text-[var(--t2)] text-xs leading-relaxed">
                Modelos locais executam na sua máquina, sem gastar tokens de API. O estado é medido
                de verdade (cache do Whisper + servidor Ollama) — e cada modelo tem ciclo de vida
                completo: baixar, baixar de novo ou remover.
              </p>

              <button
                type="button"
                onClick={checkOllama}
                disabled={checkingOllama}
                className="px-4 py-2 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-sm text-[var(--t1)] font-medium transition-colors flex items-center gap-2"
              >
                {checkingOllama ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--t2)]" />
                ) : (
                  <Server className="w-4 h-4 text-[var(--t2)]" />
                )}
                Verificar modelos instalados
              </button>

              {ollamaNote && (
                <div className={`p-2.5 rounded-lg text-xs leading-relaxed whitespace-pre-line ${localModels.find((m) => m.id === 'ollama_local_llm')?.detected ? 'text-[var(--ok-text)] bg-[var(--ok-soft)]' : 'text-[var(--err)] bg-[var(--err-soft)]'}`}>
                  {ollamaNote}
                  {!localModels.find((m) => m.id === 'ollama_local_llm')?.detected && (
                    <div className="mt-2 pt-2 border-t border-[var(--err)]/20 text-[var(--t2)]">
                      <p className="font-medium text-[var(--t1)]">Como liberar o Ollama para este app:</p>
                      <p>1. Instale em ollama.com e inicie o servidor.</p>
                      <p>2. No terminal, rode o servidor liberando a origem do app:</p>
                      <code className="block my-1 p-1.5 rounded bg-[var(--s2)] font-mono text-[11px]">OLLAMA_ORIGINS=* ollama serve</code>
                      <p>3. Clique em "Verificar modelos instalados" de novo.</p>
                      <p className="mt-1">No app desktop a conexão não depende de CORS — baixe e use por lá se preferir.</p>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2.5">
                {localModels.map((m) => (
                  <div key={m.id} className={`p-4 rounded-xl border ${m.downloaded && m.detected ? 'bg-[var(--ok-soft)]/60 border-[var(--ok-border)]' : 'bg-[var(--s0)] border-[var(--b1)]'}`}>
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <HardDrive className="w-3.5 h-3.5 text-[var(--t2)] shrink-0" />
                          <span className="font-semibold text-[var(--t1)] text-sm">{m.name}</span>
                          {m.downloaded && m.detected && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--ok-soft)] text-[var(--ok-text)] border border-[var(--ok-border)] flex items-center gap-1">
                              <Check className="w-2.5 h-2.5" /> detectado
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--t2)]">{m.description}</p>
                        {m.id === 'demucs_stems_local' && (
                          <div className="mt-2 space-y-1.5">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={demucsEndpoint}
                                onChange={(e) => setDemucsEndpoint(e.target.value)}
                                placeholder="http://127.0.0.1:8471"
                                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--s2)] border border-[var(--b1)] text-xs font-mono text-[var(--t1)] placeholder:text-[var(--t2)]/50 focus:outline-none focus:border-[var(--gc-blue)]"
                              />
                              <button
                                type="button"
                                onClick={saveDemucsEndpoint}
                                title="Salva e testa o servidor Demucs local (contrato do wrapper da casa)"
                                className="px-3 py-1.5 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-xs font-medium text-[var(--t1)] transition-colors whitespace-nowrap"
                              >
                                Salvar e testar
                              </button>
                            </div>
                            {demucsNote && <p className="text-[11px] leading-relaxed text-[var(--t2)]">{demucsNote}</p>}
                            <p className="text-[10px] text-[var(--t2)]/80 leading-relaxed">
                              pip install demucs → python scripts/demucs-local-server.py (wrapper da casa, r16) → aponte o endpoint aqui.
                            </p>
                          </div>
                        )}
                        {m.id === 'whisper_local_server' && (
                          <div className="mt-2 space-y-1.5">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={whisperLocalEndpoint}
                                onChange={(e) => setWhisperLocalEndpoint(e.target.value)}
                                placeholder="http://127.0.0.1:8472"
                                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--s2)] border border-[var(--b1)] text-xs font-mono text-[var(--t1)] placeholder:text-[var(--t2)]/50 focus:outline-none focus:border-[var(--gc-blue)]"
                              />
                              <button
                                type="button"
                                onClick={saveWhisperLocalEndpoint}
                                title="Salva e testa o servidor Whisper local (contrato do wrapper da casa)"
                                className="px-3 py-1.5 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-xs font-medium text-[var(--t1)] transition-colors whitespace-nowrap"
                              >
                                Salvar e testar
                              </button>
                            </div>
                            {whisperLocalNote && <p className="text-[11px] leading-relaxed text-[var(--t2)]">{whisperLocalNote}</p>}
                            <p className="text-[10px] text-[var(--t2)]/80 leading-relaxed">
                              pip install faster-whisper → python scripts/whisper-local-server.py (wrapper da casa, r17/t66) → aponte o endpoint aqui.
                            </p>
                          </div>
                        )}
                        <div className="text-xs text-[var(--t2)] font-mono">
                          {m.sizeFormatted} · {m.ramRequirement}
                        </div>
                      </div>
                      {/* [t43] ciclo de vida REAL por tipo de modelo:
                          Whisper → Baixar agora / Limpar cache;
                          Ollama → Baixar / Rebaixar / Remover (spec §6 t15). */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {m.id === 'whisper_offline' && !m.downloaded && (
                          <button
                            type="button"
                            onClick={downloadWhisper}
                            disabled={whisperBusy}
                            title="Baixa o modelo de transcrição agora (~80 MB, fica em cache no app)"
                            className="px-3 py-1.5 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:opacity-60 text-white text-xs font-medium transition-colors flex items-center gap-1.5"
                          >
                            {whisperBusy ? (
                              <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Baixando…</>
                            ) : (
                              <><Download className="w-3.5 h-3.5" /> Baixar agora</>
                            )}
                          </button>
                        )}
                        {m.id === 'whisper_offline' && m.downloaded && (
                          <button
                            type="button"
                            onClick={clearWhisperCache}
                            title="Apaga o modelo em cache — baixa de novo na próxima transcrição"
                            className="px-3 py-1.5 rounded-lg bg-[var(--s0)] hover:bg-[var(--err-soft)] border border-[var(--b1)] hover:border-[var(--err)]/40 text-[var(--t2)] hover:text-[var(--err)] text-xs font-medium transition-colors flex items-center gap-1.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Limpar cache
                          </button>
                        )}
                        {m.ollamaTag && !m.downloaded && (
                          <button
                            type="button"
                            onClick={() => pullModel(m.ollamaTag!)}
                            disabled={pullingModel !== null}
                            className="px-3 py-1.5 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:opacity-60 text-white text-xs font-medium transition-colors flex items-center gap-1.5"
                          >
                            {pullingModel === m.ollamaTag ? (
                              <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Baixando…</>
                            ) : (
                              <><Download className="w-3.5 h-3.5" /> Baixar</>
                            )}
                          </button>
                        )}
                        {m.ollamaTag && m.downloaded && (
                          <>
                            <button
                              type="button"
                              onClick={() => pullModel(m.ollamaTag!)}
                              disabled={pullingModel !== null}
                              title="Baixa de novo (ollama pull — repara/atualiza o modelo)"
                              className="px-2.5 py-1.5 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-[var(--t1)] text-xs font-medium transition-colors flex items-center gap-1.5 disabled:opacity-60"
                            >
                              {pullingModel === m.ollamaTag ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="w-3.5 h-3.5" />
                              )}
                              Baixar de novo
                            </button>
                            <button
                              type="button"
                              onClick={() => removeModel(m.ollamaTag!)}
                              disabled={pullingModel !== null}
                              title="Desinstala o modelo (ollama rm — libera disco)"
                              className="px-2.5 py-1.5 rounded-lg bg-[var(--s0)] hover:bg-[var(--err-soft)] border border-[var(--b1)] hover:border-[var(--err)]/40 text-[var(--t2)] hover:text-[var(--err)] text-xs font-medium transition-colors flex items-center gap-1.5 disabled:opacity-60"
                            >
                              {pullingModel === m.ollamaTag ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              Remover
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ---------- Thinking ---------- */}
          {activeTab === 'thinking' && (
            <ThinkingLevelSelector
              provider={config.mainDirector.provider}
              customProviderId={config.mainDirector.customProviderId}
              modelId={config.mainDirector.modelName}
            />
          )}

          {/* ---------- [t20/J10] Uso & Custo (spec §5.2) ---------- */}
          {activeTab === 'usage' && <UsagePanel />}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[var(--b1)] flex items-center justify-between bg-[var(--s0)]">
          <div className="text-xs text-[var(--t2)]">
            {savedSuccess ? (
              <span className="text-[var(--ok)] font-medium flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" /> Configurações salvas!
              </span>
            ) : (
              <span>Todas as configurações são salvas localmente no seu computador.</span>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[var(--s0)] hover:bg-[var(--s2)] border border-[var(--b1)] text-[var(--t1)] text-sm font-medium transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={handleSave}
              className="px-5 py-2 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white text-sm font-medium transition-colors"
            >
              Salvar Configurações
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* [t20/J10] Painel USO & CUSTO (spec t16 v2 §5.2) — 5º tab do Hub     */
/* ------------------------------------------------------------------ */

function UsagePanel() {
  // [Q2] liveness sem timers (molde planMode da casa): o gargalo anota a
  // chamada no usageStore → o store emite → o painel re-renderiza AO VIVO.
  const [, setUsageTick] = useState(0);
  useEffect(() => usageStore.subscribe(() => setUsageTick((v) => v + 1)), []);
  const [scope, setScope] = useState<'session' | 'total'>('session');
  // [Q6 + molde t25] "Limpar dados" = 2 cliques SEM timer: o 1º arma, o 2º
  // executa, "cancelar" desarma. Zera E persiste (sobrevive ao reload).
  const [confirmClear, setConfirmClear] = useState(false);

  const snap = scope === 'session' ? usageStore.getSession() : usageStore.getTotals();
  const rows = usagePanelRows(snap);
  const chip = usageChip(snap);
  // [Q5] coluna de pensamento só nasce quando ALGUÉM reportou — provedor sem
  // separação não ganha zero chutado (nunca coluna morta, nunca zero falso).
  const anyThinking = rows.some((r) => r.thinkingTokens > 0);

  const outcomeBreakdown = (o: { success: number; error: number; timeout: number; aborted: number }): string =>
    `concluídas ${o.success} · falhas ${o.error} · timeout ${o.timeout} · interrompidas ${o.aborted}`;

  return (
    <div className="p-5 rounded-xl bg-[var(--s0)] border border-[var(--b1)] space-y-4">
      {/* cabeçalho: título + resumo vivo + filtro + limpeza honesta */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <div className="font-semibold text-[var(--t1)]">Uso &amp; Custo por modelo</div>
          <div className="font-mono text-[11px] text-[var(--t2)]" title={chip.tooltip}>
            {chip.label}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex rounded-lg border border-[var(--b1)] overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => setScope('session')}
              className={`px-3 py-1.5 transition-colors ${
                scope === 'session' ? 'bg-[var(--s2)] text-[var(--t1)] font-medium' : 'text-[var(--t2)] hover:bg-[var(--s2)]'
              }`}
            >
              Sessão atual
            </button>
            <button
              type="button"
              onClick={() => setScope('total')}
              className={`px-3 py-1.5 transition-colors ${
                scope === 'total' ? 'bg-[var(--s2)] text-[var(--t1)] font-medium' : 'text-[var(--t2)] hover:bg-[var(--s2)]'
              }`}
            >
              Acumulado total
            </button>
          </div>
          {confirmClear ? (
            <>
              <button
                type="button"
                onClick={() => {
                  usageStore.clearAll();
                  setConfirmClear(false);
                }}
                className="px-3 py-1.5 rounded-lg text-xs border border-red-500/50 bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
              >
                Confirmar limpeza?
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2 py-1.5 rounded-lg text-xs border border-[var(--b1)] bg-[var(--s0)] text-[var(--t2)] hover:bg-[var(--s2)] transition-colors"
              >
                cancelar
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={rows.length === 0}
              title={rows.length === 0 ? 'Nada registrado para limpar ainda' : 'Apaga TODOS os dados de uso e custo (sessão e acumulado) — zero persiste após recarregar'}
              className="px-3 py-1.5 rounded-lg text-xs border border-[var(--b1)] bg-[var(--s0)] text-[var(--t2)] hover:bg-[var(--s2)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Limpar dados
            </button>
          )}
        </div>
      </div>

      {/* Q0: zero DE VERDADE, declarado — não é "—" fingindo carregamento */}
      {rows.length === 0 ? (
        <div className="text-sm text-[var(--t2)] leading-relaxed py-6 text-center">
          Nenhuma chamada registrada ainda — a conta começa no primeiro turno.
          <span className="block text-xs text-[var(--t3)] mt-1">
            Estado zero real: 0 chamadas · 0 tokens · nada estimado, nada carregando.
          </span>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[var(--t3)] uppercase text-[10px] tracking-wide border-b border-[var(--b1)]">
                <th className="py-2 pr-3 font-medium">Modelo</th>
                <th className="py-2 pr-3 font-medium">Chamadas</th>
                <th className="py-2 pr-3 font-medium">Entrada</th>
                <th className="py-2 pr-3 font-medium">Saída</th>
                {anyThinking && <th className="py-2 pr-3 font-medium">Pensamento</th>}
                <th className="py-2 pr-3 font-medium">Latência p50/p95</th>
                <th className="py-2 font-medium">Custo (estimado)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-b border-[var(--b1)]/60">
                  <td className="py-2 pr-3">
                    <span className="block font-mono text-[var(--acc-text)]">{r.model}</span>
                    <span className="block text-[10px] text-[var(--t3)]">{PROVIDER_LABELS[r.provider] || r.provider}</span>
                  </td>
                  <td className="py-2 pr-3" title={outcomeBreakdown(r.outcomes)}>
                    <span className="text-[var(--t1)] font-medium">{formatIntPt(r.calls)}</span>
                    <span className="block text-[10px] text-[var(--t3)]">
                      {r.outcomes.success > 0 && <span>✓ {formatIntPt(r.outcomes.success)} </span>}
                      {r.outcomes.error > 0 && <span>✗ {formatIntPt(r.outcomes.error)} </span>}
                      {r.outcomes.timeout > 0 && <span>⏱ {formatIntPt(r.outcomes.timeout)} </span>}
                      {r.outcomes.aborted > 0 && <span>⊘ {formatIntPt(r.outcomes.aborted)}</span>}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-[var(--t2)]">{formatTokensCompact(r.promptTokens)}</td>
                  <td className="py-2 pr-3 text-[var(--t2)]">{formatTokensCompact(r.completionTokens)}</td>
                  {anyThinking && (
                    <td className="py-2 pr-3 text-[var(--t2)]" title="Coluna informativa (nível de raciocínio, t21) — nunca entra no custo">
                      {r.thinkingTokens > 0 ? formatTokensCompact(r.thinkingTokens) : '—'}
                    </td>
                  )}
                  <td className="py-2 pr-3 text-[var(--t2)]">
                    {r.p50 !== undefined ? formatLatencyPt(r.p50) : '—'} / {r.p95 !== undefined ? formatLatencyPt(r.p95) : '—'}
                  </td>
                  <td className="py-2 font-medium text-[var(--t1)]">
                    {r.priceKind === 'priced' && <span>~{formatCostPt(r.costUSD)}</span>}
                    {r.priceKind === 'local' && (
                      <span title="Modelo local (Ollama) — roda na sua máquina, custo zero de API">local</span>
                    )}
                    {r.priceKind === 'unknown' && (
                      <span title="Sem preço honesto na tabela local — nada de 0,00 inventado">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* rodapé fixo (princípio 2 sempre visível) — provenance + privacidade */}
      <div className="text-[11px] text-[var(--t3)] leading-relaxed border-t border-[var(--b1)] pt-3">
        Custos estimados a partir de tabela local de preços — a fatura real é do provedor. Tokens medidos na resposta de
        cada chamada (nada estimado). O pensamento é coluna informativa e nunca entra no custo. Dados 100% locais: nada
        sai do dispositivo.
      </div>
    </div>
  );
}
