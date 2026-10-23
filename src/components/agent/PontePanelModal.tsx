'use client';

/**
 * GalaxyCut AI — [t30/P4] Painel do Modo Ponte (P0·P1·P3·P10·P11·P12·P13·P14·EX3·P15).
 *
 * A UI de pareamento da frente principal: o usuário SEM API key gera um bloco,
 * cola no chat da IA-web dele e ganha um Diretor. Tudo o que o painel mostra
 * é ESTADO REAL do ponteStore (molde usageStore: subscribe + tick, ZERO
 * timers próprios — a luz e o lastSeen re-renderizam a cada ciclo do poller,
 * que é o ritmo honesto da ponte).
 *
 * Honestidade na cara (a régua da casa):
 * - P3: luz verde = lastSeen dentro da janela de 15 s (molde original);
 *   "aguardando IA externa" é lastSeen REAL, nunca um coração animado;
 * - P1: gerar de novo REVOGA o anterior na hora (o aviso vem ANTES do clique);
 * - P11: desemparelhar em 2 cliques SEM timer (molde confirmRevert);
 * - P12/P13: desconectado com o último erro real + backlog descartado do
 *   religamento com dismiss explícito (nada some em silêncio);
 * - EX3: a declaração de trânsito é TEXTO LITERAL na tela, não rodapé;
 * - P15: crédito MicaelSanPedro visível AQUI (§8: onde o usuário vê a feature).
 */

import React, { useEffect, useRef, useState } from 'react';
import { ponteStore, isValidRelayUrl, type PonteState } from '@/lib/agent/ponte/ponteStore';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  PONTE_CONNECTED_WINDOW_MS,
  PONTE_MODE_LABEL,
  type PonteMode,
} from '@/lib/agent/ponte/protocol';
import { buildFullPairingBlock, PONTE_CREDIT_LINE } from '@/lib/agent/ponte/skill';
// [t47/C2] máquina única do copy: os DOIS sítios (aqui e o card do hub)
// usam a MESMA cadeia honesta com nota emerald/âmbar — zero divergência.
import { copyPairingBlock, NO_TOKEN_BLOCK_DISPLAY, type CopyNote } from '@/lib/agent/ponte/copyBlock';
import {
  Radio,
  Copy,
  Check,
  Unlink,
  Eye,
  Pencil,
  Clapperboard,
  ShieldAlert,
  PauseCircle,
  PlayCircle,
  X,
  AlertTriangle,
  FileText,
} from 'lucide-react';

interface PontePanelModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PontePanelModal({ isOpen, onClose }: PontePanelModalProps) {
  const [, setTick] = useState(0);
  useEffect(() => ponteStore.subscribe(() => setTick((v) => v + 1)), []);

  const st: PonteState = ponteStore.getState();
  const [relayInput, setRelayInput] = useState(st.pairing.relayUrl);
  const [relayError, setRelayError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  /** [t40→t47] nota honesta do copy — msg + veredicto (cor d3: ok=emerald, falha=âmbar). */
  const [copyNote, setCopyNote] = useState<CopyNote | null>(null);
  const [confirmUnpair, setConfirmUnpair] = useState(false); // 2 cliques, sem timer
  /** [t40] registro do pareamento no relay (/pair) — 'reg' enquanto registra. */
  const [pairing, setPairing] = useState<'idle' | 'reg'>('idle');
  const [pairError, setPairError] = useState<string | null>(null);
  const blockRef = useRef<HTMLTextAreaElement>(null);

  if (isOpen !== true) return null;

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
    // [t40] O relay precisa CONHECER os tokens antes de qualquer poll: o
    // pareamento nasce no app (2 tokens, §7) e é REGISTRADO no canal do
    // relay via POST /api/ponte/pair (relay do fork lucasgabrieldevgg/
    // ponte-local). Sem registro, o primeiro poll do app levaria 401.
    setPairing('reg');
    const { operatorToken, agentToken } = ponteStore.generatePairing(relayInput);
    try {
      const res = await fetch(`${relayInput.replace(/\/$/, '')}/api/ponte/pair`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ agentToken, operatorToken }),
        // [t44] relay em blackhole não pendura a porta: sem isto o botão fica
        // em 'reg' por 1-2min esperando um TCP que nunca volta (achado do A3
        // na revisão t40). 10s basta para um relay vivo responder /pair.
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 200) {
        const b = (await res.json().catch(() => null)) as { ok?: boolean } | null;
        if (b?.ok === true) return; // canal registrado — luz e bloco vivem agora
      }
      // falha honesta: pareamento NÃO funciona sem registro — desemparelha e ensina
      ponteStore.unpair();
      setPairError(
        res.status === 404
          ? 'Este relay não suporta pareamento do app (falta /api/ponte/pair). Use um relay do fork: github.com/lucasgabrieldevgg/ponte-local (deploy em 1 clique).'
          : `O relay respondeu ${res.status} ao registrar o pareamento — confira a URL. Relays do modelo original não aceitam tokens gerados pelo app; use um relay do fork (github.com/lucasgabrieldevgg/ponte-local).`,
      );
    } catch (err) {
      ponteStore.unpair();
      // [t44] TimeoutError = o relay recebeu mas não respondeu em 10s;
      // o resto continua sendo rede/URL (DNS, TLS, conexão recusada).
      const timedOut = err instanceof DOMException && err.name === 'TimeoutError';
      setPairError(
        timedOut
          ? 'O relay não respondeu em 10s — parece fora do ar ou inalcançável. Confira o endereço antes de parear.'
          : 'Não consegui falar com o relay (rede/URL). Confira o endereço — ele precisa estar no ar antes de parear.',
      );
    } finally {
      setPairing('idle');
    }
  };

  const handleCopy = async () => {
    // [t40-fix→t47] A cadeia honesta (clipboard → execCommand → seleção com
    // aviso) vive AGORA na máquina única copyPairingBlock — os dois sítios
    // da UI não podem mais divergir. [t47/d2, achado 4] sem token ativo a
    // cópia EXPLICA: o antigo `operatorToken ?? ''` copiava um bloco com
    // token VAZIO no estado revogado (a IA externa parearia contra um canal
    // morto). TODO caminho de saída tem mensagem.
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
      : link !== null && link.status === 'desconectado'
        ? 'desconectado — religando em 5 s'
        : 'aguardando IA externa';

  const lastSeenLabel =
    link !== null && link.lastSeenMs !== null
      ? `último contato há ${Math.max(0, Math.round((Date.now() - link.lastSeenMs) / 1000))} s`
      : 'nenhum contato ainda';

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {/* [t45/C5] Onda 1 shadcn: overlay manual → radix Dialog (portal, foco
          preso, ESC e clique-fora de graça; d2: zero pacote novo) */}
      <DialogContent
        showCloseButton={false}
        className="w-full max-w-2xl bg-[var(--s0)] border border-[var(--b1)] rounded-2xl overflow-hidden shadow-[0_16px_50px_rgba(20,30,70,0.14)] flex flex-col gap-0 p-0 text-[var(--t1)] select-none animate-in fade-in duration-200"
      >
        {/* Header */}
        <DialogHeader className="px-6 py-4 border-b border-[var(--b1)] flex flex-row items-center justify-between space-y-0">
          <div className="flex items-center gap-2.5">
            <Radio className="w-4 h-4 text-[var(--t2)]" />
            <DialogTitle className="text-[15px] font-semibold">Modo Ponte</DialogTitle>
            <span className="text-xs text-[var(--t2)]">— conecte a IA que você já usa</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[var(--s2)] text-[var(--t2)] hover:text-[var(--t1)] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </DialogHeader>

        <div className="p-6 space-y-5 overflow-y-auto max-h-[78vh] timeline-scroll">
          {/* Status strip (P3/P12): lastSeen REAL, janela de 15 s, zero animação */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--s1)] border border-[var(--b1)]">
            <div className="flex items-center gap-2.5">
              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${light}`} />
              <div>
                <div className="text-sm font-medium">{lightLabel}</div>
                <div className="text-[11px] text-[var(--t2)]">
                  {pairingActive ? lastSeenLabel : 'sem pareamento ativo'} · modo {PONTE_MODE_LABEL[st.pairing.mode]}
                </div>
              </div>
            </div>
            <div className="text-right text-[11px] text-[var(--t2)]">
              {link !== null && link.unconfirmedResults > 0 ? (
                <span>{link.unconfirmedResults} result. aguardando o relay</span>
              ) : link !== null ? (
                <span>fila limpa</span>
              ) : null}
              {st.lastCommand !== null && (
                <div>
                  último: #{st.lastCommand.id} {st.lastCommand.action} {st.lastCommand.ok ? '✓' : '✗'}
                </div>
              )}
            </div>
          </div>

          {/* P13: backlog descartado no religamento — aviso com dismiss explícito */}
          {st.freshNotice !== null && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div className="flex-1 text-xs leading-relaxed">
                <b>{st.freshNotice.skipped}</b> comando(s) antigo(s) descartado(s) no religamento — nada de sessão
                passada executa de surpresa. A IA reenvia o que ainda importa.
              </div>
              <button
                type="button"
                onClick={() => ponteStore.dismissFreshNotice()}
                className="text-[var(--t2)] hover:text-[var(--t1)] shrink-0"
                title="Entendi"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Sem pareamento: P0/P1 — a chegada sem chave é de primeira classe */}
          {pairingActive !== true ? (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-[var(--s1)] border border-[var(--b1)] space-y-2">
                <div className="text-sm font-medium">Não tem API key? Conecte a IA que você já usa.</div>
                <p className="text-xs text-[var(--t2)] leading-relaxed">
                  Cola um bloco no chat da sua IA-web (Claude, ChatGPT, Gemini…) e ela vira o Diretor do editor — com
                  plano visível, gates e reversão, igual ao modo interno. Não é modo limitado: é porta de entrada.
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--t2)] block">URL do relay</label>
                <input
                  type="url"
                  placeholder="https://ponte-galaxycut.vercel.app — relay da casa (já preenchido)"
                  value={relayInput}
                  onChange={(e) => {
                    setRelayInput(e.target.value);
                    setRelayError(null);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg bg-[var(--s0)] border border-[var(--b2)] text-sm text-[var(--t1)] outline-none focus:border-[var(--gc-blue)] focus:ring-2 focus:ring-[var(--gc-blue)]/15 transition-shadow placeholder:text-[var(--t3)] font-mono"
                />
                {relayError !== null && <div className="text-xs text-[var(--err)]">{relayError}</div>}
                <div className="p-3 rounded-lg bg-[var(--s1)] border border-[var(--b1)] space-y-1.5">
                  <div className="text-xs font-medium">De onde vem essa URL? (2 caminhos)</div>
                  <p className="text-[11px] text-[var(--t2)] leading-relaxed">
                    <b>1. Relay da casa (recomendado): já vem preenchido.</b> O{' '}
                    <span className="font-mono">ponte-galaxycut.vercel.app</span> fica no ar (deploy público do fork{' '}
                    <a
                      href="https://github.com/lucasgabrieldevgg/ponte-local"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[var(--acc-text)] hover:underline font-mono"
                    >
                      lucasgabrieldevgg/ponte-local
                    </a>
                    , fork do ponte-local de MicaelSanPedro, MIT) — nada pra configurar, é só clicar em Conectar.
                  </p>
                  <p className="text-[11px] text-[var(--t2)] leading-relaxed">
                    <b>2. Self-host (opcional):</b> não confia no relay alheio? O mesmo repo roda em qualquer Node 20+ ({' '}
                    <span className="font-mono">relay/ npm install &amp;&amp; npm start</span>) ou no SEU deploy Vercel
                    (botão “Deploy” no README do fork) — cole a URL aqui. Relay é fila de mensagens em memória — nenhum
                    arquivo seu passa por ele.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleConnect}
                disabled={pairing === 'reg'}
                className="px-4 py-2.5 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] disabled:opacity-60 text-white text-sm font-medium transition-colors flex items-center gap-2"
              >
                <Radio className="w-4 h-4" />
                <span>{pairing === 'reg' ? 'Registrando no relay…' : 'Conectar e gerar o bloco'}</span>
              </button>
              {pairError !== null && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-[var(--err)] leading-relaxed">
                  {pairError}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {/* P1/P2: o bloco colável com a skill completa */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[var(--t2)]">
                    Bloco para colar no chat da IA (skill completa embutida)
                  </label>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="px-3 py-1.5 rounded-lg bg-[var(--s2)] hover:bg-[var(--s1)] border border-[var(--b1)] text-xs font-medium flex items-center gap-1.5 transition-colors"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copiado' : 'Copiar bloco'}</span>
                  </button>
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
                  className="w-full h-44 px-3 py-2.5 rounded-lg bg-[var(--s1)] border border-[var(--b1)] text-[11px] font-mono text-[var(--t2)] leading-relaxed resize-none outline-none timeline-scroll select-text"
                />
                <p className="text-[11px] text-[var(--t3)] leading-relaxed">
                  O usuário não digita nada: URL e token já estão dentro. Gerar um novo bloco revoga este pareamento na
                  hora — um token ativo por vez.
                </p>
              </div>

              {/* P10: escalada FÍSICA de modo — só muda aqui, nunca pela IA */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-[var(--t2)]">Modo (só o usuário troca — a IA não pode nem pedir)</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'observar', icon: Eye, sub: 'só leitura' },
                      { id: 'editar', icon: Pencil, sub: '+ edição com gates' },
                      { id: 'editar_renderizar', icon: Clapperboard, sub: '+ export' },
                    ] as { id: PonteMode; icon: typeof Eye; sub: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => ponteStore.setMode(m.id)}
                      className={`p-2.5 rounded-lg border text-center transition-colors ${
                        st.pairing.mode === m.id
                          ? 'bg-[var(--acc-soft)] border-[var(--gc-blue)] text-[var(--acc-text)]'
                          : 'bg-[var(--s0)] border-[var(--b1)] text-[var(--t1)] hover:border-[var(--acc-border)]'
                      }`}
                    >
                      <m.icon className="w-4 h-4 mx-auto mb-1" />
                      <div className="text-xs font-medium">{PONTE_MODE_LABEL[m.id]}</div>
                      <div className="text-[10px] text-[var(--t2)]">{m.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* P14: pausa honesta + P11: desemparelhar (2 cliques, sem timer) */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--s1)] border border-[var(--b1)]">
                <div className="text-xs text-[var(--t2)] leading-relaxed">
                  {st.pairing.paused ? (
                    <span>
                      <b>Pausada</b> — comandos chegam e são recusados com motivo (a IA reenvia quando você retomar).
                    </span>
                  ) : (
                    <span>Execução externa ativa — pausar recusa honestamente o próximo comando.</span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => ponteStore.setPaused(st.pairing.paused !== true)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--s2)] hover:bg-[var(--s1)] border border-[var(--b1)] text-xs font-medium flex items-center gap-1.5 transition-colors"
                  >
                    {st.pairing.paused ? <PlayCircle className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                    <span>{st.pairing.paused ? 'Retomar' : 'Pausar'}</span>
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

              {/* Auditoria na cara (camada 5/P9): o usuário VÊ o que a IA tentou */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--t2)]">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Auditoria da ponte (ponte-log.jsonl — token nunca aparece)</span>
                </div>
                {st.auditTail.length === 0 ? (
                  <div className="p-3 rounded-lg bg-[var(--s1)] border border-dashed border-[var(--b2)] text-[11px] text-[var(--t3)]">
                    Nenhum comando ainda — cada execução e cada recusa deixam uma linha aqui.
                  </div>
                ) : (
                  <div className="max-h-28 overflow-y-auto p-2 rounded-lg bg-[var(--s1)] border border-[var(--b1)] space-y-1 timeline-scroll">
                    {st.auditTail.slice(-8).reverse().map((l, i) => (
                      <div key={i} className="text-[10px] font-mono text-[var(--t2)] break-all">
                        {l}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* EX3 (camada 6): o que atravessa a internet — TEXTO LITERAL na cara */}
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--s1)] border border-[var(--b1)]">
            <ShieldAlert className="w-4 h-4 text-[var(--t2)] shrink-0 mt-0.5" />
            <p className="text-[11px] text-[var(--t2)] leading-relaxed">
              <b>O que atravessa a internet:</b> só JSON de metadados (nomes de clipes, timestamps, sumários) entre o
              app e o relay — os arquivos de mídia <b>nunca</b> saem do seu computador. Quem opera o relay da casa VÊ os
              metadados; para isolamento total, use self-host. Sem telemetria — a casa não tem, a ponte não ganhou.
            </p>
          </div>

          {/* P15 (§8): crédito onde o usuário vê a feature — sem platitude */}
          <div className="text-[11px] text-[var(--t3)] leading-relaxed border-t border-[var(--b1)] pt-3">
            {PONTE_CREDIT_LINE} · A LICENSE íntegra acompanha o app em <span className="font-mono">docs/licenses/ponte-local-LICENSE</span>.
            Os comandos executam com o editor aberto — a ponte nunca degrada o app.
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
