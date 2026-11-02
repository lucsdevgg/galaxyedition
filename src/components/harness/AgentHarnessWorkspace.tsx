'use client';

import React, { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { HarnessTopNav } from './HarnessTopNav';
import { AgentCommandCenter } from './AgentCommandCenter';
import { TimelineCodeView, TimelineClipItem } from './TimelineCodeView';
// [t51] painel de propriedades por clipe — a "tela própria" do editor
// clássico (pedido de campo: tudo editável manualmente na timeline).
import { ClipPropertiesPanel } from './ClipPropertiesPanel';
import { WorkspaceRail, WORKSPACE_VIEWS } from './WorkspaceRail';
import type { WorkspaceView } from './WorkspaceRail';
import { SessionWorklogViewer } from './SessionWorklogViewer';
import { TerminalConsole } from './TerminalConsole';
import { MediaLibraryPanel, MediaItem } from './MediaLibraryPanel';
import { RemotionCodeStudio, SessionRemotionProduction } from '@/components/agent/RemotionCodeStudio';
import { StyleDnaPanel } from './StyleDnaPanel';
// [t59] COPILOTO V3 P2: edição por transcrição — a 8ª vista do workspace.
import { TranscriptionPanel } from './TranscriptionPanel';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { StyleDnaStudioModal } from '@/components/agent/StyleDnaStudioModal';
import { ModelHubModal } from '@/components/agent/ModelHubModal';
// [t30/C4] painel do Modo Ponte — pareamento, luz verde, modos, auditoria,
// trânsito honesto e crédito (P0/P1/P3/P10-P15/EX3) — lê o ponteStore.
import { PontePanelModal } from '@/components/agent/PontePanelModal';
import { ExportHubModal } from '@/components/agent/ExportHubModal';
// [t32] ponte harness→motor de export: a timeline local vira estado do motor
// (registry de blobs com os Files originais + snapshot no useProject) ANTES
// do Hub abrir — o export deixa de ver uma "Timeline vazia" que nunca foi vazia.
import { syncHarnessToEditorState, type SyncResult } from '@/lib/editor/harnessExportBridge';
// [t43] motion graphics na PREVIEW: mesma função pura do export (codeLayer) —
// o que você vê no stage é o que sai no vídeo (fim da prévia ilustrativa mentirosa).
import { drawCodeLayer, parseCodeLayerSpec, type CodeLayerSpec } from '@/lib/editor/codeLayer';
// [t46] legendas na PRÉVIA: o MESMO caminho do export (drawCaptionFrame do
// render.ts + toEditorCaptionClip da ponte) — a dor de campo "as legendas que
// ele colocou não aparecem no vídeo" morre aqui: prévia e export desenham
// pela MESMA função, uma verdade só. Idem imagens de b-roll em V2.
import { drawCaptionFrame } from '@/lib/editor/render';
import { toEditorCaptionClip, type HarnessClip } from '@/lib/editor/harnessExportBridge';
import type { Clip } from '@/lib/editor/types';
// [t25/F] wire do botão honesto-morto da Memória: o "Restaurar" da aba
// timeline_snapshots/ acorda com restauro REAL + falha honesta (J6 "Onde ver").
import { worklogManager } from '@/lib/agent/worklogManager';
// [t62] PERSISTÊNCIA DA TIMELINE DO HARNESS: os clips do projeto têm âncora
// (save debounced a cada mutação + restore no mount — o religamento nunca
// mais achata 5 tracks na track 0; flatten = fallback EXCLUSIVO de projeto novo).
import {
  resolveInitialHarnessClips,
  remapHarnessClips,
  saveHarnessTimeline,
  loadHarnessTimelineMedia,
  HARNESS_TIMELINE_PERSIST_DEBOUNCE_MS,
  type HarnessTimelineInit,
} from '@/lib/editor/harnessTimelineStore';
// [t78] MÍDIA DURÁVEL — a lib pura do índice + o registro de Files (os bytes
// do blob puro vivem lá: probeMediaFile registra por objectUrl).
import { deriveDurableId, DURABLE_MAX_BYTES } from '@/lib/agent/mediaDurability';
import { getRegisteredFile, registerMediaFile } from '@/lib/agent/mediaFile';
// [t67] TRACKS CERTOS — a régua da lib PURA (autonomiaGuard): routing por
// tipo pro insert da UI, construtora de clipe com mediaKind SEMPRE, e o
// MODELO DE FAIXAS VIVO (espinha + extras do timeline_add_track).
import {
  trackForKind,
  findHarnessSlot,
  buildHarnessClip,
  clipDurationFor,
  defaultHarnessTracks,
  type HarnessTrackDef,
} from '@/lib/agent/autonomiaGuard';
// [t70] A PRÉVIA CANTA — o motor de áudio da prévia (física do playback.ts
// espelhada: pool <audio> por clipe + ganho t48 + leaderTime pro relógio
// mestre). O dono OUVIR o que a IA montou SEM exportar — a prévia é o
// ouvido dele, como a UI é a janela dele (regra de ouro da R18).
import {
  HarnessPreviewEngine,
  type HarnessPreviewState,
  type PreviewMediaKind,
} from '@/lib/editor/harnessPreviewAudio';
import { subAgentRouter } from '@/lib/agent/subAgentRouter';
import { runSubAgentOnce } from '@/lib/agent/agentRuntime';
import { ToolExecutionContext } from '@/lib/agent/toolExecutor';
// [t60] o estado vivo da concessão da Pasta do Agente (UI + contexto)
import { pastaStore } from '@/lib/agent/pastaStore';
import { desktop } from '@/lib/editor/desktop';
import { NewProjectFormData } from '@/components/setup/ProjectLauncherHub';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Film,
} from 'lucide-react';

interface AgentHarnessWorkspaceProps {
  projectData: NewProjectFormData;
  onReturnToLauncher: () => void;
  onOpenModelSettings: () => void;
}

export function AgentHarnessWorkspace({
  projectData,
  onReturnToLauncher,
  onOpenModelSettings,
}: AgentHarnessWorkspaceProps) {
  const [activeView, setActiveView] = useState<WorkspaceView>('harness');
  const [agentStatus, setAgentStatus] = useState<'idle' | 'thinking' | 'executing' | 'paused'>('idle');
  const [agentConfig, setAgentConfig] = useState(subAgentRouter.getConfig());
  const [projectName, setProjectName] = useState(projectData.projectName || 'Edição Sem Título');

  // Log do terminal compartilhado (agente + comandos manuais)
  const [terminalLines, setTerminalLines] = useState<string[]>([]);
  const terminalLineKey = useRef(0);
  const appendTerminal = useCallback((line: string) => {
    terminalLineKey.current += 1;
    setTerminalLines((prev) => [...prev.slice(-200), `[agente ${new Date().toLocaleTimeString('pt-BR')}] ${line}`]);
  }, []);

  // [t25/F] restauro REAL pelo painel Memória (aba timeline_snapshots/): o
  // mesmo caminho do rollbackSnapshot — getSnapshotData → setTimelineClips,
  // lista COMPLETA (determinístico, zero merge). Retorna booleano pro viewer:
  // só sucesso vira "Restaurado" (nada de rótulo teatro); snapshot
  // ausente/corrompido = erro honesto no terminal, SEM restauração vazia.
  const handleSnapshotRestore = useCallback(
    (snapshotId: string): boolean => {
      const data = worklogManager.getSnapshotData(snapshotId);
      if (!data || !Array.isArray(data)) {
        appendTerminal(`[memória] snapshot ${snapshotId} não encontrado ou corrompido — NADA restaurado`);
        return false;
      }
      setTimelineClips(data as TimelineClipItem[]);
      worklogManager.logDecision('memory_rollback_to_snapshot', `restauração manual pelo painel Memória: ${snapshotId} (${data.length} clipes)`);
      appendTerminal(`[memória] timeline restaurada do snapshot ${snapshotId} (${data.length} clipes)`);
      return true;
    },
    [appendTerminal]
  );

  // Código Remotion vindo do agente + histórico REAL de produções da sessão
  // (t13: alimentado pela ferramenta remotion_inject do agente e pelo prompt do estúdio)
  const [remotionCode, setRemotionCode] = useState<{ code: string; version: number }>({ code: '', version: 0 });
  const [remotionProductions, setRemotionProductions] = useState<SessionRemotionProduction[]>([]);

  const registerRemotionProduction = useCallback((entry: SessionRemotionProduction) => {
    setRemotionProductions((prev) => [...prev, entry]);
  }, []);

  // Modals
  const [isModelHubOpen, setIsModelHubOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  // [t32] resultado da última sincronização da ponte (avisos honestos pro usuário)
  const [bridgeResult, setBridgeResult] = useState<SyncResult | null>(null);
  const [isStyleDnaOpen, setIsStyleDnaOpen] = useState(false);
  // [t30] painel da ponte (o host do poller vive no AgentCommandCenter —
  // onde o turno externo vira cards; aqui só abrimos o painel)
  const [isPonteOpen, setIsPonteOpen] = useState(false);

  // Video State
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1' | '4:5' | '21:9'>(
    (projectData.aspectRatio === 'custom' ? '16:9' : projectData.aspectRatio) as any
  );
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rafRef = useRef<number>(0);
  // [t43] canvas overlay da preview: desenha os clipes de código no tempo corrente
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  // [t46] mini-prévia da aba Timeline: compõe vídeo + imagens + código + legendas
  // num canvas único (o <video> principal fica montado no stage escondido —
  // drawImage funciona com display:none, desde que readyState ≥ 2).
  const miniRef = useRef<HTMLCanvasElement | null>(null);
  // [t46] cache de <img> pros b-rolls de imagem (objectUrl → HTMLImageElement)
  const imgCacheRef = useRef(new Map<string, HTMLImageElement>());

  // Biblioteca de mídia do projeto (aba Mídia) — não some mais após a criação
  const [mediaItems, setMediaItems] = useState<MediaItem[]>(projectData.mediaFiles || []);
  // [t67/d6a] O ESPELHO SÍNCRONO DA BIBLIOTECA — a CAUSA RAIZ medida no
  // campo: `getMediaLibrary: () => mediaItems` lia o CLOSURE do render e
  // `addMedia` (setMediaItems) é assíncrono — na MESMA execução de tool
  // (download → lookup, insertBroll — repros 204/212/213 do campo) a leitura devolvia o
  // array VELHO. O ref é atualizado SÍNCRONO no addMedia e re-sincronizado
  // a cada render: o estado segue sendo a verdade das RENDERS, o ref é a
  // leitura fresca do MESMO turno (molde toolContextRef da casa).
  const mediaItemsRef = useRef<MediaItem[]>(mediaItems);
  mediaItemsRef.current = mediaItems;

  // [t78] MÍDIA DURÁVEL — a biblioteca que RENASCE. O dir do media/ do
  // projeto só o main conhece: projectPrepare no mount resolve (ref), o
  // predicado IS_DURABLE injeta na store/lib (que são puras). Sem bridge
  // (web) a durabilidade fica OFF honesta — o localStorage t62 segue.
  const durableMediaDirRef = useRef<string | null>(null);
  const isDurablePath = useCallback((p: string) => {
    const dir = durableMediaDirRef.current;
    if (!dir) return false;
    const norm = (s: string) => s.replace(/\\/g, '/').replace(/\/+$/, '');
    return norm(p).startsWith(`${norm(dir)}/media/`);
  }, []);

  // [t78] CURA um item da biblioteca POR OBJECTURL (a chave precisa —
  // homônimos não colidem; molde addMedia, o irmão de biblioteca): o ganho
  // do localPath durável depois da cópia E o healing do fold t72 (a cascata
  // dos olhos descobrindo pela âncora do save um caminho que o item não
  // sabia). O MESMO molde do ref síncrono: quem lê no mesmo turno vê curado.
  const patchMedia = useCallback((objectUrl: string, patch: Partial<MediaItem>) => {
    if (!objectUrl) return;
    mediaItemsRef.current = mediaItemsRef.current.map((it) =>
      it.objectUrl === objectUrl ? { ...it, ...patch } : it,
    );
    setMediaItems((prev) => prev.map((it) => (it.objectUrl === objectUrl ? { ...it, ...patch } : it)));
  }, []);

  // [t78] A CÓPIA DURÁVEL — fire-and-forget honesto (spec §2/C4.1): o addMedia
  // agenda e NUNCA bloqueia a edição; falha = nota no worklog, o item segue
  // vivo na sessão. durableId DETERMINÍSTICO (deriveDurableId da lib): a
  // re-entrada do mesmo arquivo após remount/restart é um no-op idempotente
  // no media/ do projeto (o main confere existsSync antes de copiar).
  const ensureDurableMedia = useCallback(
    async (items: readonly MediaItem[]) => {
      const pid = projectData.projectId;
      if (!pid || !items.length) return;
      const bridge = (window as Window & { galaxyDesktop?: import('@/lib/editor/desktop').DesktopApi }).galaxyDesktop;
      if (!bridge?.ensureMedia) {
        worklogManager.logDecision(
          'media_durability_off',
          'sem bridge de desktop (web) — a cópia durável fica OFF: a timeline t62 segue salva, a biblioteca renasce só com o app desktop (degradação honesta, nunca erro)',
        );
        return;
      }
      for (const it of items) {
        if (it.localPath && isDurablePath(it.localPath)) continue; // já durável — no-op
        const durableId = it.durableId ?? deriveDurableId(it);
        const ext = (it.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
        try {
          let res: { ok: boolean; localPath?: string; error?: string } | undefined;
          if (it.localPath) {
            // cópia BARATA por sourcePath (fsp.copyFile no main — o renderer
            // apadrinha o caminho, o precedente vivo do capture-frame t64)
            res = await bridge.ensureMedia({
              projectId: pid, projectName: projectData.projectName,
              durableId, name: it.name, ext, sourcePath: it.localPath,
            });
          } else {
            // blob puro: os bytes do File REGISTRADO (probeMediaFile) — com o
            // TETO honesto da lib (A1.2: gameplay de horas não atravessa a ponte)
            const file = getRegisteredFile(it.objectUrl);
            if (!file) {
              worklogManager.logDecision('media_durable_skip', `"${it.name}" sem bytes nem caminho — a cópia durável pulou (o item segue vivo na sessão)`);
              continue;
            }
            if (file.size > DURABLE_MAX_BYTES) {
              worklogManager.logDecision('media_durable_skip', `"${it.name}" (${Math.round(file.size / 1048576)} MB) acima do teto honesto de ${Math.round(DURABLE_MAX_BYTES / 1048576)} MB da cópia por bytes — não atravessa a ponte (spec t78 A1.2; o item segue vivo na sessão)`);
              continue;
            }
            res = await bridge.ensureMedia({
              projectId: pid, projectName: projectData.projectName,
              durableId, name: it.name, ext, bytes: await file.arrayBuffer(),
            });
          }
          if (res?.ok && res.localPath) {
            // o item ganha o disco UMA vez: o save seguinte ancora fresco, o
            // remap futuro ganha o byPath vivo, o índice v3 carrega ele
            patchMedia(it.objectUrl ?? '', { localPath: res.localPath, durableId, originalPath: it.localPath });
          } else {
            worklogManager.logDecision('media_durable_fail', `a cópia durável de "${it.name}" falhou: ${res?.error ?? 'erro não especificado do main'} — o item segue vivo na sessão`);
          }
        } catch (e) {
          worklogManager.logDecision('media_durable_fail', `a cópia durável de "${it.name}" falhou: ${String(e)} — o item segue vivo na sessão`);
        }
      }
    },
    [projectData.projectId, projectData.projectName, isDurablePath, patchMedia],
  );

  // Real Project Media & Timeline Clips State — duração REAL do arquivo
  // [t62/C2] RESTAURA PRIMEIRO: clips salvos do projeto (lista completa
  // determinística, zero merge — MESMO contrato do handleSnapshotRestore
  // t25/F) QUANDO existirem; o flatten da biblioteca vira fallback EXCLUSIVO
  // de projeto novo (zero clips salvos). O initializer é puro — o diagnóstico
  // sai pra terminal+worklog no efeito de mount logo abaixo.
  const harnessInitRef = useRef<HarnessTimelineInit | null>(null);
  const [timelineClips, setTimelineClips] = useState<TimelineClipItem[]>(() => {
    const init = resolveInitialHarnessClips(projectData);
    harnessInitRef.current = init;
    return init.clips as TimelineClipItem[];
  });

  // [t67/d3] A LISTA DE FAIXAS VIVA — a espinha de 5 (contrato de
  // trackIndex 0..4) + as EXTRAS que o agente cria com timeline_add_track
  // (V3/A3/T2… — a faixa SFX da skill do dono). Restaurada da persistência
  // v2 quando o registro gravou (a barra do agente sobrevive ao restart
  // como os clipes sobrevivem); senão a espinha default monta sozinha.
  const [harnessTracks, setHarnessTracks] = useState<HarnessTrackDef[]>(() =>
    harnessInitRef.current?.tracks ?? defaultHarnessTracks(),
  );

  const totalDurationSec = useMemo(
    () => timelineClips.reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0),
    [timelineClips]
  );

  // [t51] clipe selecionado na ABA TIMELINE — alimenta o ClipPropertiesPanel
  // (dual-mode do TimelineCodeView: controlado nesta vista, interno nas outras)
  const [timelineSelectedId, setTimelineSelectedId] = useState<string | null>(null);
  const selectedTimelineClip = useMemo(
    () => timelineClips.find((c) => c.id === timelineSelectedId) ?? null,
    [timelineClips, timelineSelectedId]
  );

  // [t62/C1] A ÚNICA porta de saída da persistência: o efeito observa o
  // estado — TODA mutação (as 7 portas: agente via setClips · painel Mídia ·
  // estúdio t13 · Memória t25/F · ClipPropertiesPanel · TimelineCodeView)
  // passa por setTimelineClips e desagua AQUI. Debounced 800ms; o
  // pagehide/beforeunload FLUSHA a pendência síncrono (localStorage é
  // síncrono) — fechar o app no meio do debounce não perde a última mutação.
  // [t67/d3] o save da timeline carrega as FAIXAS junto (v2): as extras e o
  // estado da barra (muted/hidden/label) são parte do projeto — gravam SÓ
  // quando difere da espinha default (a store decide; o registro não polui).
  // [t78/v3] e o ÍNDICE DE MÍDIA DURÁVEL junto (clips + tracks + media NO
  // MESMO registro, a MESMA janela): o isDurablePath injetado resolve o
  // media/ do projeto — a store chama a lib, o autosave segue SILENTE (zero
  // indicador de sucesso, a palavra literal do dono); o BADGE acende SÓ em
  // falha de gravação (honestidade > silêncio, spec §2/C4.3).
  const [persistFailedAt, setPersistFailedAt] = useState<number | null>(null);
  useEffect(() => {
    if (persistFailedAt === null) return;
    const t = window.setTimeout(() => setPersistFailedAt(null), 8000); // discreto e temporário
    return () => window.clearTimeout(t);
  }, [persistFailedAt]);
  useEffect(() => {
    const pid = projectData.projectId;
    if (!pid) return; // sem identidade não há âncora (o launcher sempre fornece)
    let pending = true; // a mutação que disparou este efeito é pendente até o timer gravar
    const persist = () => {
      const ok = saveHarnessTimeline(pid, timelineClips, mediaItems, {
        tracks: harnessTracks,
        isDurablePath, // [t78] o predicado do media/ do projeto (ref → lib → registro v3)
      });
      if (!ok) {
        setPersistFailedAt(Date.now()); // [t78] o badge SÓ-EM-FALHA (a sessão segue viva em memória)
        worklogManager.logDecision(
          'timeline_persist_failed',
          'o autosave da timeline FALHOU (storage travado/quota cheia) — a sessão segue viva em memória; exporte o projeto pra não perder a edição',
        );
      }
    };
    const timer = window.setTimeout(() => {
      pending = false;
      persist();
    }, HARNESS_TIMELINE_PERSIST_DEBOUNCE_MS);
    const flush = () => {
      if (!pending) return;
      pending = false;
      persist();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, [timelineClips, mediaItems, harnessTracks, projectData.projectId, isDurablePath]);

  // [t62/C2] o confessionário do restore: o mount NÃO mente sobre o que
  // voltou — contagem no terminal (visível pro dono) + decisão no worklog
  // (painel Memória). Só o restore REAL loga; flatten de projeto novo é o
  // silêncio de sempre (o comportamento que a casa conhece). Os órfãos do
  // C3 entram na mesma frase: a mídia que morreu no restart TEM nome.
  useEffect(() => {
    const init = harnessInitRef.current;
    if (!init?.restored) return;
    const orphanNote =
      init.orphans > 0
        ? ` — ${init.remapped} re-Atado(s) à mídia re-importada, ${init.orphans} órfão(s) honesto(s) (mídia ausente: reimporte os arquivos pela aba Mídia)`
        : init.remapped > 0
          ? ` — ${init.remapped} re-Atado(s) à mídia re-importada`
          : '';
    appendTerminal(
      `[memória] timeline do projeto restaurada (${init.savedCount} clipes)${orphanNote} — nenhum clipe evaporou neste religamento`
    );
    worklogManager.logDecision(
      'timeline_restored_from_project',
      `restore no mount: ${init.savedCount} clipes do projeto ${projectData.projectId ?? 'sem-id'} — ${init.remapped} re-Atado(s), ${init.orphans} órfão(s) honesto(s) — a âncora t62 de volta ao estado salvo`
    );
  }, []);

  // [t78] O RESTORE DA BIBLIOTECA QUE RENASCE (spec §2/C4.4/C4.5 — a cura da
  // palavra do dono: "voltei no outro dia e não tinha mais NENHUMA mídia").
  // O initializer t62 segue SÍNCRONO (localStorage); AQUI o assíncrono:
  // (1) projectResolve devolve o dir do media/ do projeto (o predicado ganha
  // vida e o índice passa a gravar); (2) a mídia da CRIAÇÃO ganha cópia
  // durável no primeiro mount (mesma porta ensure); (3) o ÍNDICE v3 é lido e
  // os objectURLs são RE-CRIADOS dos arquivos duráveis (readMediaFile — a
  // guarda vive no main). A biblioteca alimentada dispara o efeito reativo
  // t62/C3 que JÁ existe: os órfãos re-Atam sozinhos, zero máquina nova.
  // Arquivo sumiu do media/ => órfão honesto COM CAUSA no worklog.
  useEffect(() => {
    const pid = projectData.projectId;
    if (!pid) return;
    let alive = true;
    (async () => {
      const bridge = (window as Window & { galaxyDesktop?: import('@/lib/editor/desktop').DesktopApi }).galaxyDesktop;
      // (1) o dir durável — sem bridge (web) a durabilidade fica OFF honesta
      try {
        if (bridge?.projectPrepare) {
          const r = await bridge.projectPrepare(pid, projectData.projectName || 'Edição');
          if (alive && r?.dir) durableMediaDirRef.current = r.dir;
        }
      } catch {
        /* desktop sem pasta ainda: o media/ nasce na primeira cópia */
      }
      // (2) mídia da criação: cópia durável no PRIMEIRO mount (C4.5)
      if (projectData.mediaFiles?.length) {
        void ensureDurableMedia(projectData.mediaFiles);
      }
      // (3) o restore do índice: a biblioteca renasce dos arquivos duráveis
      const idx = loadHarnessTimelineMedia(pid);
      if (!idx?.length || !bridge?.readMediaFile) return;
      const reborn: MediaItem[] = [];
      const gone: string[] = [];
      for (const it of idx) {
        try {
          const r = await bridge.readMediaFile({ localPath: it.localPath });
          if (r?.ok && r.bytes) {
            const blob = new Blob([r.bytes]);
            const objectUrl = URL.createObjectURL(blob);
            // o File renasce REGISTRADO (a análise de áudio do executor lê
            // por objectUrl — o registro do mediaFile é o dono dos bytes)
            registerMediaFile(objectUrl, new File([blob], it.name));
            reborn.push({
              name: it.name,
              size: r.size ?? blob.size,
              type: '',
              kind: it.kind,
              objectUrl,
              durationSec: it.duration,
              localPath: it.localPath,
              durableId: it.id,
            });
          } else {
            gone.push(it.name);
          }
        } catch {
          gone.push(it.name);
        }
      }
      if (!alive) return;
      if (reborn.length) {
        mediaItemsRef.current = [...mediaItemsRef.current, ...reborn];
        setMediaItems((prev) => [...prev, ...reborn]);
        // o remap reativo t62/C3 re-ata os órfãos NA HORA (o terminal conta)
        appendTerminal(
          `[memória] biblioteca do projeto RENASCEU do disco: ${reborn.length} mídia(s) durável(is) — o "não tinha mais nenhuma mídia" morre aqui`
        );
      }
      if (gone.length) {
        worklogManager.logDecision(
          'media_reborn_missing',
          `restore t78: ${gone.length} arquivo(s) sumiram do media/ do projeto (${gone.slice(0, 4).join(', ')}${gone.length > 4 ? '…' : ''}) — órfão honesto com causa: reimporte pela aba Mídia`,
        );
      }
      if (reborn.length) {
        worklogManager.logDecision(
          'media_library_reborn',
          `restore t78: ${reborn.length} mídia(s) renasceram do media/ do projeto (objectURLs recriados; os órfãos re-Atam pelo remap t62/C3)`,
        );
      }
    })();
    return () => {
      alive = false;
    };
    // mount-once: o pid/name não mudam dentro do mesmo projeto (o launcher
    // re-renderiza com projeto NOVO = componente novo)
  }, []);

  // [t62/C3] RE-ATAR AO VIVO: quando a biblioteca ganha mídia (o dono
  // re-importa os arquivos pela aba Mídia, o agente baixa stock), os órfãos
  // honestos que casam por name/localPath re-Atam NA HORA — o terminal
  // conta. Mutação só quando algo re-ata de fato: remap idempotente = zero
  // loop (re-Atado não é mais órfão, o efeito fica mudo nas próximas corridas).
  useEffect(() => {
    if (!mediaItems.length || !timelineClips.some((c) => c.mediaMissing)) return;
    const { clips, remapped } = remapHarnessClips(timelineClips, mediaItems);
    if (remapped === 0) return;
    setTimelineClips(clips as TimelineClipItem[]);
    appendTerminal(`[memória] ${remapped} clipe(s) órfão(s) re-Atado(s) à mídia que voltou pra biblioteca`);
    worklogManager.logDecision('timeline_orphans_reattached', `${remapped} clipe(s) re-Atado(s) à mídia re-importada (remap t62/C3)`);
  }, [mediaItems]);

  // [t46] A CAMADA DE COMPOSIÇÃO DA PRÉVIA — desenha no ctx (já no espaço do
  // canvas): b-roll de IMAGEM por faixa (V1 fundo, V2 sobreposição), motion
  // graphics (codeLayer) e LEGENDAS (drawCaptionFrame = o caminho exato do
  // export). Espelha a ordem do drawFrame: V1 → V2 → texto POR CIMA. A mesma
  // função serve o overlay do stage principal e a mini-prévia da aba Timeline.
  const drawPreviewLayers = useCallback(
    (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
      // 1) b-roll de imagem por faixa de vídeo (primeiro clipe ativo da faixa,
      // mesma regra do drawFrame) — V1 primeiro (fundo), V2 por cima
      for (const trackIdx of [0, 1]) {
        const img = timelineClips.find(
          (c) =>
            c.trackIndex === trackIdx &&
            c.mediaUrl &&
            (c.mediaKind === 'image' || /\.(png|jpe?g|webp|gif|avif|bmp)(\?|$)/i.test(c.mediaUrl)) &&
            t >= c.startSec &&
            t < c.startSec + c.durationSec,
        );
        if (!img) continue;
        let cached = imgCacheRef.current.get(img.mediaUrl!);
        if (!cached) {
          cached = new Image();
          cached.src = img.mediaUrl!;
          imgCacheRef.current.set(img.mediaUrl!, cached);
        }
        if (!cached.complete || cached.naturalWidth === 0) continue; // ainda carregando — próximo tick desenha
        // [t79] PREVIA ≡ EXPORT para imagem — a MESMA matemática do
        // drawMediaLayer: contain-fit × scale (zoomPct 40..200) + x/y do
        // posLock (régua −1..1, cy = H/2 + y*H/2). Antes: cover-fit grudada
        // no frame — a foto da zona de fotos da skill aparecia ocupando o
        // frame INTEIRO na prévia enquanto o export desenhava outra coisa
        // (segunda verdade). Quem nasce em '0.20' agora aparece em 0.20.
        const imgScale = img.zoomPct && img.zoomPct >= 40 ? img.zoomPct / 100 : 1;
        const baseK = Math.min(w / cached.naturalWidth, h / cached.naturalHeight) * imgScale;
        const dw = cached.naturalWidth * baseK;
        const dh = cached.naturalHeight * baseK;
        const px = img.posLock === true && typeof img.x === 'number' && Number.isFinite(img.x) ? img.x : 0;
        const py = img.posLock === true && typeof img.y === 'number' && Number.isFinite(img.y) ? img.y : 0;
        const cx = w / 2 + (px * w) / 2;
        const cy = h / 2 + (py * h) / 2;
        ctx.drawImage(cached, cx - dw / 2, cy - dh / 2, dw, dh);
      }
      // 2) motion graphics — mesma drawCodeLayer do export (primeiro ativo por faixa)
      for (const trackIdx of [0, 1]) {
        const c = timelineClips.find(
          (cl) =>
            cl.trackIndex === trackIdx &&
            (cl.code || cl.tsxCode) &&
            t >= cl.startSec &&
            t < cl.startSec + cl.durationSec,
        );
        if (!c) continue;
        const spec: CodeLayerSpec = c.code ?? parseCodeLayerSpec(undefined, c.tsxCode);
        // [t79] posição do layer — o MESMO pos que o export passa (uma verdade só)
        drawCodeLayer(
          ctx,
          w,
          h,
          spec,
          t - c.startSec,
          c.durationSec,
          c.posLock === true && typeof c.x === 'number' && Number.isFinite(c.x) && typeof c.y === 'number' && Number.isFinite(c.y)
            ? { x: c.x, y: c.y }
            : undefined,
        );
      }
      // 3) legendas — MESMO desenho do export (toEditorCaptionClip + drawCaptionFrame)
      const captionClips = timelineClips.filter(
        (c) => (c.isCaption === true || (!!c.text && !c.mediaUrl && !c.tsxCode)) && t >= c.startSec && t < c.startSec + c.durationSec,
      );
      if (captionClips.length > 0) {
        const converted: Clip[] = captionClips.map((c) =>
          toEditorCaptionClip({
            ...c,
            trackIndex: 2,
            startSec: c.startSec,
            durationSec: c.durationSec,
          } as HarnessClip),
        );
        drawCaptionFrame(ctx, w, h, converted[0], t, converted);
      }
    },
    [timelineClips],
  );

  // [t43] PREVIEW DOS MOTION GRAPHICS — desenha os clipes ativos no
  // [t46] AGORA TAMBÉM LEGENDAS E IMAGENS (drawPreviewLayers) — o overlay
  // deixa de ser só-código: o usuário VÊ a legenda que a IA criou.
  // tempo corrente com a MESMA drawCodeLayer do export (uma verdade só).
  // Redesenha a cada mudança de tempo/clipes: durante o play o currentTimeSec
  // já anda por rAF; pausado, o frame é estático (redesenho desnecessário).
  useEffect(() => {
    const cv = overlayRef.current;
    const parent = cv?.parentElement;
    if (!cv || !parent) return;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    drawPreviewLayers(ctx, w, h, currentTimeSec);
  }, [timelineClips, currentTimeSec, drawPreviewLayers]);

  // [t46] MINI-PRÉVIA da aba Timeline — "na aba timeline devia mostrar a
  // prévia do vídeo em algum canto" (pedido de campo). Compõe TUDO num
  // canvas: frame do <video> principal + imagens + código + legendas. O
  // vídeo principal fica montado (as views alternam com 'hidden'), então o
  // drawImage dele funciona mesmo com o stage fora de vista.
  useEffect(() => {
    const cv = miniRef.current;
    if (!cv) return;
    const w = cv.clientWidth || 1;
    const h = cv.clientHeight || 1;
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    const v = videoRef.current;
    // frame do vídeo (cover-fit) — só se tem dados decodificados
    if (v && v.readyState >= 2 && v.videoWidth > 0) {
      const scale = Math.max(w / v.videoWidth, h / v.videoHeight);
      const dw = v.videoWidth * scale;
      const dh = v.videoHeight * scale;
      try {
        ctx.drawImage(v, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } catch {
        /* frame não disponível neste instante — fundo preto honesto */
      }
    }
    drawPreviewLayers(ctx, w, h, currentTimeSec);
  }, [timelineClips, currentTimeSec, drawPreviewLayers, activeView]);

  // [t32] A PONTE: sincroniza mídia+timeline do harness no motor de export.
  // Chamada em TODA abertura do Hub — tool do agente e botão do usuário, uma
  // porta só. IDs determinísticos: exportar 2× não duplica nada. Avisos
  // (clips TSX, mídia sem arquivo) ficam VISIBLES no banner, nunca mudos.
  const openExportWithBridge = useCallback(() => {
    // [t67] a LISTA DE FAIXAS VIVA viaja pro motor: as extras (V3/A3…) e o
    // estado da barra (muted/hidden) entram no snapshot — o export vê o
    // MESMO projeto que a UI mostra (uma verdade só).
    const r = syncHarnessToEditorState(mediaItems, timelineClips, aspectRatio, { projectName, tracks: harnessTracks });
    setBridgeResult(r);
    setIsExportOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- estados locais da sessão, leitura por design
  }, [mediaItems, timelineClips, aspectRatio, projectName, harnessTracks]);

  // [t67/d1] TRACKS CERTOS — o insert da UI roteia POR TIPO pela MESMA
  // régua da tool do agente (lib autonomiaGuard — uma verdade só): mp3 → A1,
  // png → V2, mp4 → V1. A ferida de campo (o dono arrastou o mp3 e ele
  // aterrissou na V1, anexado APÓS o vídeo, 60.1→79.3s) morre no nascedouro:
  // o lastEnd GLOBAL virou o fim da FAIXA ALVO, o posicionamento NUNCA
  // empilha (findHarnessSlot) e o clipe nasce com mediaKind SEMPRE
  // (buildHarnessClip — a lição da linha :388 hardcoded).
  const insertMediaToTimeline = useCallback(
    (item: MediaItem) => {
      const kind = (item.kind === 'audio' || item.kind === 'image' || item.kind === 'video'
        ? item.kind
        : 'video') as 'audio' | 'image' | 'video';
      const trackId = trackForKind(kind);
      const trackIndex = trackId === 'V1' ? 0 : trackId === 'V2' ? 1 : trackId === 'A1' ? 3 : 4;
      const durInfo = clipDurationFor(item);
      let slotNote = '';
      setTimelineClips((prev) => {
        const slot = findHarnessSlot(prev, trackIndex, 0, durInfo.durationSec);
        slotNote = slot.note;
        const built = buildHarnessClip({
          id: `clip_${Date.now()}_${prev.length}`,
          name: item.name,
          mediaKind: kind,
          trackIndex,
          startSec: slot.start,
          durationSec: durInfo.durationSec,
          mediaUrl: (item as any).objectUrl,
        });
        return [...prev, built as unknown as TimelineClipItem];
      });
      appendTerminal(
        `mídia "${item.name}" inserida na faixa ${trackId} (${kind})${
          item.kind !== kind ? ' — kind não declarado, assumi vídeo (legado)' : ''
        } · ${slotNote || durInfo.note}`
      );
      worklogManager.logDecision(
        'media_insert_to_timeline',
        `"${item.name}" (${kind}) → ${trackId} @ novo clipe · ${durInfo.note}`,
      );
    },
    [appendTerminal]
  );

  // t13: inserção REAL a partir do Remotion Studio — espelha a ferramenta
  // remotion_inject do agente (mesma track, mesmo cálculo de lastEnd), mas
  // rotula a origem no nome do clipe: biblioteca × produção da sessão × manual.
  const insertRemotionToTimeline = useCallback(
    (name: string, durationSec: number, origin: 'library' | 'session' | 'manual', code?: string) => {
      const track = 1; // mesma convenção do injectCode (V2 = Remotion)
      setTimelineClips((prev) => {
        const lastEnd = prev
          .filter((c) => c.trackIndex === track)
          .reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0);
        const label =
          origin === 'library' ? `[Biblioteca] ${name}` : origin === 'session' ? `[Sessão] ${name}` : `[Manual] ${name}`;
        return [
          ...prev,
          {
            id: `mg_${Date.now().toString(36).slice(-5)}`,
            name: label,
            trackIndex: track,
            startSec: lastEnd,
            durationSec,
            tsxCode: code,
            code: code ? parseCodeLayerSpec(undefined, code) : { template: 'fallback', headline: name },
            color: 'clip-v2',
          } as TimelineClipItem,
        ];
      });
      appendTerminal(
        origin === 'library'
          ? `"${name}" (template da BIBLIOTECA — curadoria) inserido na track 1 (${durationSec}s)`
          : `"${name}" (${origin === 'session' ? 'produção da sessão' : 'código editado'}) inserido na track 1 (${durationSec}s)`
      );
      worklogManager.logDecision(
        'remotion_studio_insert',
        `${origin}: ${name} (${durationSec}s) → track 1${origin === 'library' ? ' — rotulado como curadoria' : ''}`
      );
    },
    [appendTerminal]
  );

  const isMediaOnTimeline = useCallback(
    (name: string) => timelineClips.some((c) => c.name === name),
    [timelineClips]
  );

  const formatTimecode = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const f = Math.floor((sec % 1) * 30);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
  };

  /* ------------- [t70] A PRÉVIA CANTA — relógio mestre + motor ------------- */

  // clipe de vídeo que cobre o currentTime (para o <video> do preview)
  const activeVideoClip = useMemo(
    () =>
      timelineClips.find(
        (c) => c.trackIndex === 0 && c.mediaUrl && currentTimeSec >= c.startSec && currentTimeSec < c.startSec + c.durationSec
      ) ?? null,
    [timelineClips, currentTimeSec]
  );

  // [t70] a VERDADE do kind (objectUrl → kind) — o MESMO critério da ponte
  // t32 (buildEditorState): a prévia canta exatamente o que o export mistura
  // (item.kind 'image'→image · 'audio'→audio · resto→video, legado incluso).
  const mediaKinds = useMemo(() => {
    const m = new Map<string, PreviewMediaKind>();
    for (const item of mediaItems) {
      if (!item.objectUrl || m.has(item.objectUrl)) continue;
      m.set(item.objectUrl, item.kind === 'image' ? 'image' : item.kind === 'audio' ? 'audio' : 'video');
    }
    return m;
  }, [mediaItems]);

  // [t70] o motor da prévia: pool <audio> por clipe + física do playback.ts
  // (syncMedia/updateAudio) + ganho t48. Um por workspace, morto no unmount.
  const previewEngineRef = useRef<HarnessPreviewEngine | null>(null);
  if (!previewEngineRef.current && typeof window !== 'undefined') {
    previewEngineRef.current = new HarnessPreviewEngine();
  }

  // [t70] espelho de estado pro relógio mestre (molde mediaItemsRef da casa:
  // o rAF nunca lê closure velha). O <video> é lido FRESCO no tick — o ref
  // do React só aponta pro elemento novo DEPOIS do commit; compor no tick
  // elimina a janela de um frame com par elemento/clipe dessincronizado.
  const previewStateRef = useRef<{
    clips: TimelineClipItem[];
    tracks: HarnessTrackDef[];
    mediaKinds: Map<string, PreviewMediaKind>;
    masterMuted: boolean;
    videoClipId: string | null;
  }>({ clips: [], tracks: [], mediaKinds, masterMuted: false, videoClipId: null });
  previewStateRef.current = {
    clips: timelineClips,
    tracks: harnessTracks,
    mediaKinds,
    masterMuted: muted,
    videoClipId: activeVideoClip?.id ?? null,
  };

  // [t70] espelhos de tempo/playing/duração — o tick lê e escreve sem
  // esperar o render (o setState do tick re-renderiza e re-sincroniza).
  const timeRef = useRef(currentTimeSec);
  timeRef.current = currentTimeSec;
  const playingRef = useRef(isPlaying);
  playingRef.current = isPlaying;
  const totalDurationRef = useRef(totalDurationSec);
  totalDurationRef.current = totalDurationSec;

  // [t70] RELÓGIO MESTRE ÚNICO — espelho do startLoop do playback.ts: o
  // líder é o primeiro elemento tocando não-seekando (o relógio trava no
  // hardware de som; playhead aceito se |elT − t| < 0.5); drift > 0.25
  // salta, > 0.015 corrige suave (×0.12); sem líder avança por dt (teto
  // 0.1s). O fim PARA no fim (molde editor — morre o wrap-a-zero do walker
  // estrutural). O motor sync SEMPRE: a prévia canta o tempo inteiro — a
  // morte da "timeline estrutural muda" (o E2E Dynamic Shorts do dono é
  // voz + música + legendas SEM vídeo V1, e agora tem som).
  useEffect(() => {
    let last = performance.now();
    const tick = (now: number) => {
      const eng = previewEngineRef.current;
      if (eng) {
        const st = previewStateRef.current;
        const state: HarnessPreviewState = { ...st, videoEl: videoRef.current };
        const dt = Math.min(0.1, (now - last) / 1000);
        if (playingRef.current) {
          const dur = totalDurationRef.current;
          if (dur <= 0) {
            // honesto: esvaziou a timeline no meio do play — sem conteúdo não
            // há o que tocar (nada de relógio avançando no vazio)
            playingRef.current = false;
            setIsPlaying(false);
            eng.pauseAll(state);
          } else {
            const leaderT = eng.leaderTime(timeRef.current, state);
            let finalT = timeRef.current + dt;
            if (leaderT !== null) {
              const drift = finalT - leaderT;
              if (Math.abs(drift) > 0.25) {
                finalT = leaderT;
              } else if (Math.abs(drift) > 0.015) {
                finalT = finalT - drift * 0.12;
              }
            }
            if (finalT >= dur) {
              timeRef.current = dur;
              setCurrentTimeSec(dur);
              playingRef.current = false;
              setIsPlaying(false);
              eng.pauseAll(state);
            } else {
              timeRef.current = finalT;
              setCurrentTimeSec(finalT);
              eng.sync(timeRef.current, true, state);
            }
          }
        } else {
          eng.sync(timeRef.current, false, state);
        }
      }
      last = now;
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  // [t70] o motor morre com o workspace (molde dispose do editor)
  useEffect(() => () => previewEngineRef.current?.dispose(), []);

  const seekTo = useCallback(
    (t: number) => {
      const clamped = Math.max(0, Math.min(t, totalDurationSec));
      timeRef.current = clamped;
      setCurrentTimeSec(clamped);
      // [t70] reposiciona TODO clipe portador de som (molde seek do editor —
      // não só o <video> do V1: a prévia inteira obedece à seta)
      previewEngineRef.current?.seek(clamped, {
        ...previewStateRef.current,
        videoEl: videoRef.current,
      });
    },
    [totalDurationSec]
  );

  // [t70] togglePlay espelha play()/pause() do playback.ts: o estado é a
  // verdade e o sync enforce (morrem os handlers de elemento — o motor não
  // escuta eventos, ele manda); o unlock do WebAudio acontece NO GESTO
  // (ensureContext antes de qualquer som); replay do início quando está no
  // fim; sem conteúdo não há o que tocar.
  const togglePlay = useCallback(() => {
    const eng = previewEngineRef.current;
    if (playingRef.current) {
      playingRef.current = false;
      setIsPlaying(false);
      eng?.pauseAll({ ...previewStateRef.current, videoEl: videoRef.current });
      return;
    }
    const dur = totalDurationRef.current;
    if (dur <= 0) return;
    const from = timeRef.current >= dur - 0.01 ? 0 : timeRef.current;
    if (from !== timeRef.current) {
      timeRef.current = from;
      setCurrentTimeSec(from);
    }
    playingRef.current = true;
    setIsPlaying(true);
    eng?.play(from, { ...previewStateRef.current, videoEl: videoRef.current });
  }, []);

  // espaço = play/pause (atalho universal de editor)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay]);

  // [t45/C3] atalhos de vista ⌘/Ctrl+1..7 — WIRED de verdade (antes eram só
  // rótulo no topnav). A ordem vem da MESMA tabela da rail (WORKSPACE_VIEWS).
  // No desktop (Electron) não há competição; na web o preventDefault pede
  // precedência ao browser quando possível (registro no spec §2/F3).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      const n = Number.parseInt(e.key, 10);
      if (!Number.isInteger(n) || n < 1 || n > WORKSPACE_VIEWS.length) return;
      e.preventDefault();
      setActiveView(WORKSPACE_VIEWS[n - 1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Contexto real de ferramentas para o agente diretor
  const toolContext: Omit<ToolExecutionContext, 'runSubAgent'> = useMemo(
    () => ({
      getClips: () => timelineClips,
      setClips: (clips) => setTimelineClips(clips as TimelineClipItem[]),
      log: appendTerminal,
      askClarification: () => {
        /* interceptado pelo AgentCommandCenter */
      },
      openExport: () => openExportWithBridge(),
      setRemotionCode: (code: string) => {
        setRemotionCode((prev) => ({ code, version: prev.version + 1 }));
        // toda geração real da ferramenta entra no histórico da sessão (t13)
        setRemotionProductions((prev) => [
          ...prev,
          { id: `prod_${Date.now().toString(36)}_${prev.length}`, code, origin: 'agent-tool', at: Date.now() },
        ]);
      },
      getMediaLibrary: () => mediaItemsRef.current,
      // [t67/d6a] o ref é atualizado SÍNCRONO aqui — a leitura no MESMO turno
      // (download → lookup do insertBroll) vê o item NOVO, não o closure
      // velho. O estado segue sendo a verdade das renders (o ref re-sincroniza
      // a cada render — a mesma família do toolContextRef).
      addMedia: (items) => {
        mediaItemsRef.current = [...mediaItemsRef.current, ...items];
        setMediaItems((prev) => [...prev, ...items]);
        // [t78] a cópia durável AGENDADA (fire-and-forget honesto — o item
        // entra na biblioteca AGORA, o disco chega depois; falha nunca
        // bloqueia a edição, só nota no worklog)
        void ensureDurableMedia(items);
      },
      // [t72→t78] O HEALING DOS OLHOS (a régua vale NA SESSÃO INTEIRA): quando
      // a cascata do fonte resolve pela ÂNCORA do save um caminho que o item
      // da biblioteca não sabia (mídia re-aberta nasce blob sem localPath), a
      // descoberta é compartilhada — o item ganha o localPath UMA vez. A
      // MESMA porta patchMedia da cópia durável: uma função, dois médicos.
      patchMedia,
      // [t67/d3-d4] a LISTA DE FAIXAS VIVA pro executor: as tools de faixa e
      // o param track do update_clip resolvem contra ELA (fonte única).
      getTracks: () => harnessTracks,
      setTracks: (tracks) => setHarnessTracks(tracks),
      // [t60] o retrato vivo da Pasta do Agente alimenta a seção
      // sempre-presente do contexto (sem concessão = granted:false → seção
      // some, bloco byte a byte o de hoje)
      getPastaGrant: () => pastaStore.get(),
      seekTo,
      getActiveMediaInfo: () => ({
        currentTimeSec,
        isPlaying,
        activeClipId: activeVideoClip?.id ?? null,
      }),
      // [t56] o projeto conhece o formato — o executor consome a tabela
      // única (aspectToProjectSize) pro canvas do QA visual pré-export.
      getProjectAspect: () => aspectRatio,
    }),
    [timelineClips, appendTerminal, mediaItems, harnessTracks, seekTo, currentTimeSec, isPlaying, activeVideoClip, aspectRatio, ensureDurableMedia, patchMedia]
  );

  // [t54/C5] ponte painel→agente: o AgentCommandCenter registra o runPrompt
  // aqui na montagem; os botões de 1 clique (Style DNA) despacham TURNO pela
  // mesma máquina do chat — e a view salta pro harness pra o usuário VER o
  // plano t24 nascer (nada aplicado às cegas).
  const agentRunnerRef = useRef<((text: string) => void) | null>(null);
  const requestAgentTurn = useCallback((text: string) => {
    setActiveView('harness');
    agentRunnerRef.current?.(text);
  }, []);

  const environmentNote = desktop
    ? 'App desktop (Electron) com ponte IPC disponível (comandos do sistema e importação de arquivos via agente).'
    : 'Navegador/web — comandos de sistema indisponíveis; análise de áudio funciona com mídia importada na sessão.';

  return (
    <div className="flex flex-col h-screen w-screen bg-[var(--s0)] text-[var(--t1)] font-sans select-none overflow-hidden">
      {/* Top Navigation Bar with HUD & Updater status — [t45/C3] o seletor
          de vistas MOROU pra rail esquerda; o topnav fica no design limpo
          da t43: [marca/projeto · status · ⚙ · Exportar] */}
      <HarnessTopNav
        currentModel={agentConfig.mainDirector.modelName}
        provider={agentConfig.mainDirector.provider}
        onOpenModelHub={() => setIsModelHubOpen(true)}
        onOpenPonte={() => setIsPonteOpen(true)}
        onOpenExport={openExportWithBridge}
        onReturnToLauncher={onReturnToLauncher}
        agentStatus={agentStatus}
        projectName={projectName}
        onUpdateProjectName={setProjectName}
      />

      {/* Main Workspace Body — [t45/C3] rail esquerda paga o próprio espaço
          (w-12); o chat mantém a largura que tinha */}
      <div className="flex flex-1 overflow-hidden">
      <WorkspaceRail activeView={activeView} onSelectView={setActiveView} />
      <main className="flex-1 overflow-hidden relative bg-[var(--s0)]">
        {/* as views ficam SEMPRE montadas e alternam com 'hidden' — trocar de
            aba não perde mais a conversa do chat nem o estado das outras telas */}
        {/* [t51] A VIEW DO CHAT SÓ TEM CHAT+STAGE — a banda de timeline que
            comia a área do bot morreu (pedido de campo: "a timeline ocupa
            quase totalmente a área do bot sendo que já tem área própria").
            A timeline full vive na ABA PRÓPRIA da rail (view 'timeline'), com
            prévia e painel de propriedades por clipe. */}
        <div className={activeView === 'harness' ? 'h-full flex flex-col overflow-hidden' : 'hidden'}>
          {/* Linha superior: chat (50% do workspace) + stage (coluna inteira) */}
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* Left Column: Autonomous Agent Task Runner */}
            <div className="w-1/2 border-r border-[var(--b1)] bg-[var(--s0)] overflow-hidden flex flex-col">
              <AgentCommandCenter
                toolContext={toolContext}
                project={{
                  projectName,
                  aspectRatio,
                  fps: projectData.fps,
                  environmentNote,
                }}
                onRegisterPromptRunner={(run) => {
                  // [t54/C5] o chat registra o dispatcher aqui — os botões de
                  // 1 clique chamam por referenceAgentTurn (mesma máquina)
                  agentRunnerRef.current = run;
                }}
                onStatusChange={(s) => setAgentStatus(s)}
              />
            </div>

            {/* Right Column: Real Video Preview Stage & Timecode — agora a
                coluna INTEIRA (era 46% da metade direita) */}
            <div className="flex-1 min-w-0 bg-[var(--s1)] flex flex-col overflow-hidden relative">
                {/* Stage Header */}
                <div className="px-4 py-2 border-b border-[var(--b1)] bg-[var(--s0)] flex items-center justify-between text-xs shrink-0">
                  <div className="flex items-center gap-2">
                    <Film className="w-3.5 h-3.5 text-[var(--t2)]" />
                    <span className="text-[13px] font-medium text-[var(--t1)]">Pré-visualização</span>
                  </div>

                  {/* Aspect Ratio Selector Pills */}
                  <div className="flex items-center bg-[var(--s2)] p-0.5 rounded-lg border border-[var(--b1)] gap-0.5">
                    {(['16:9', '9:16', '1:1', '4:5', '21:9'] as const).map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => setAspectRatio(ratio)}
                        className={`px-2 py-0.5 rounded-md text-xs font-mono transition-all btn-tactile ${
                          aspectRatio === ratio
                            ? 'bg-[var(--s0)] text-[var(--acc-text)] font-medium shadow-[0_1px_2px_rgba(20,30,70,0.08)]'
                            : 'text-[var(--t2)] hover:text-[var(--t1)]'
                        }`}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Preview Viewport Canvas Box */}
                <div className="flex-1 flex items-center justify-center p-3 overflow-hidden bg-[var(--s2)] relative">
                  <div
                    style={{
                      aspectRatio:
                        aspectRatio === '16:9'
                          ? '16 / 9'
                          : aspectRatio === '9:16'
                          ? '9 / 16'
                          : aspectRatio === '1:1'
                          ? '1 / 1'
                          : aspectRatio === '4:5'
                          ? '4 / 5'
                          : '21 / 9',
                    }}
                    className="max-h-full max-w-full rounded-xl border border-[var(--b2)] bg-[var(--stage-canvas)] flex flex-col items-center justify-center relative overflow-hidden shadow-[0_4px_16px_rgba(20,30,70,0.10)]"
                  >
                    {activeVideoClip?.mediaUrl ? (
                      <video
                        ref={videoRef}
                        key={activeVideoClip.mediaUrl}
                        src={activeVideoClip.mediaUrl}
                        muted={muted}
                        playsInline
                        controls={false}
                        className="w-full h-full object-contain bg-black"
                        onClick={togglePlay}
                        style={{ display: 'block' }}
                      />
                    ) : (
                      <>
                        <div className="text-center p-4 space-y-1.5 select-none">
                          <span className="text-xs font-mono font-medium text-[var(--t1)] block">
                            Composição Principal [{aspectRatio}]
                          </span>
                          <p className="text-[11px] text-[var(--t2)] font-mono">
                            {timelineClips.length > 0
                              ? `${timelineClips.length} clipes mapeados — sem preview de vídeo (mídia estrutural)`
                              : 'Aguardando render da IA ou mídia importada'}
                          </p>
                        </div>

                        {/* Playhead fantasma quando não há vídeo real */}
                        <div className="absolute inset-0 pointer-events-none" />
                      </>
                    )}

                    {/* [t43] overlay de motion graphics — mesma drawCodeLayer do
                        export; a animação injetada aparece AQUI e no vídeo final */}
                    <canvas
                      ref={overlayRef}
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    />

                    {/* Integrated Mini Control HUD */}
                    <div className="absolute bottom-0 inset-x-0 p-2 bg-gradient-to-t from-black/70 via-black/35 to-transparent flex items-center justify-between text-[11px] font-mono">
                      <div className="flex items-center gap-2">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={togglePlay}
                              className="w-7 h-7 rounded-full bg-white/95 hover:bg-white text-[var(--stage-canvas)] flex items-center justify-center transition-colors btn-tactile shadow-sm"
                            >
                              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>Reproduzir / Pausar (Espaço)</TooltipContent>
                        </Tooltip>
                        <span className="text-[11px] font-mono font-medium text-white tabular-nums">
                          {formatTimecode(currentTimeSec)} / {formatTimecode(totalDurationSec)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() => seekTo(0)}
                              className="text-white/80 hover:text-white transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>Voltar ao início</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() => setMuted(!muted)}
                              className="text-white/80 hover:text-white transition-colors"
                            >
                              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>Alternar Mudo</TooltipContent>
                        </Tooltip>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

          </div>
        </div>

        {/* Biblioteca de Mídia do projeto (persistente) */}
        <div className={activeView === 'media' ? 'h-full bg-[var(--s0)]' : 'hidden'}>
            <MediaLibraryPanel
              media={mediaItems}
              onAddMedia={(items) => {
                // [t78] o MESMO molde addMedia do toolContext: ref síncrono +
                // estado + cópia durável agendada (o re-import manual do dono
                // também ganha disco — a porta é uma só)
                mediaItemsRef.current = [...mediaItemsRef.current, ...items];
                setMediaItems((prev) => [...prev, ...items]);
                void ensureDurableMedia(items);
                appendTerminal(`${items.length} mídia(s) adicionada(s) à biblioteca`);
              }}
              onInsertToTimeline={insertMediaToTimeline}
              isOnTimeline={isMediaOnTimeline}
            />
        </div>

        {/* Dedicated Full Views (persistentes — mesmo motivo do chat) */}
        {/* [t46] View Timeline de tela cheia AGORA com PRÉVIA no canto — o
            pedido de campo: "na aba superior timeline devia mostrar a prévia
            do vídeo em algum canto". Canvas único que compõe frame do vídeo
            + b-roll de imagem + motion graphics + legendas (drawPreviewLayers).
            [t51] O aside ganha o CLIP PROPERTIES PANEL: clicar num clipe abre
            a "tela própria" de edição (texto, tempo, posição, estilo) — tudo
            editável manualmente, igual no editor clássico. */}
        <div className={activeView === 'timeline' ? 'h-full bg-[var(--s0)] flex' : 'hidden'}>
          <div className="flex-1 min-w-0">
            <TimelineCodeView
              clips={timelineClips}
              tracks={harnessTracks}
              currentTime={currentTimeSec}
              onSeek={seekTo}
              isPlaying={isPlaying}
              onTogglePlay={togglePlay}
              selectedId={timelineSelectedId}
              onSelectClip={setTimelineSelectedId}
              onUpdateClip={(updated) => {
                setTimelineClips((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
              }}
              onAddClip={(newClip) => setTimelineClips((prev) => [...prev, newClip])}
              onDeleteClip={(clipId) => {
                setTimelineClips((prev) => prev.filter((c) => c.id !== clipId));
                setTimelineSelectedId((sel) => (sel === clipId ? null : sel));
              }}
            />
          </div>
          <aside className="w-[340px] shrink-0 border-l border-[var(--b1)] bg-[var(--s1)] flex flex-col overflow-hidden">
            <div className="flex items-center gap-1.5 text-xs px-3 pt-3 pb-2 shrink-0">
              <Film className="w-3.5 h-3.5 text-[var(--t2)]" />
              <span className="text-[12px] font-medium text-[var(--t1)]">Prévia</span>
              <span className="ml-auto font-mono text-[10px] text-[var(--t3)] tabular-nums">
                {formatTimecode(currentTimeSec)} / {formatTimecode(totalDurationSec)}
              </span>
            </div>
            <div
              style={{
                aspectRatio:
                  aspectRatio === '16:9' ? '16 / 9'
                  : aspectRatio === '9:16' ? '9 / 16'
                  : aspectRatio === '1:1' ? '1 / 1'
                  : aspectRatio === '4:5' ? '4 / 5'
                  : '21 / 9',
              }}
              className="w-full px-3 shrink-0"
            >
              <div className="relative w-full h-full rounded-xl border border-[var(--b2)] bg-black overflow-hidden">
                <canvas ref={miniRef} className="absolute inset-0 w-full h-full" />
              </div>
            </div>
            <div className="flex items-center justify-center py-2 shrink-0">
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="w-8 h-8 rounded-full bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white flex items-center justify-center transition-colors btn-tactile"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                  </button>
                </TooltipTrigger>
                <TooltipContent>Reproduzir / Pausar (Espaço)</TooltipContent>
              </Tooltip>
            </div>

            {/* [t51] A TELINHA PRÓPRIA — propriedades do clipe selecionado */}
            <div className="flex items-center gap-1.5 px-3 pb-1 shrink-0 border-t border-[var(--b1)] pt-2">
              <span className="text-[12px] font-medium text-[var(--t1)]">Propriedades</span>
              {selectedTimelineClip && (
                <span className="text-[9px] font-mono text-[var(--t3)] truncate max-w-[150px]">
                  · {selectedTimelineClip.name}
                </span>
              )}
            </div>
            <ClipPropertiesPanel
              clip={selectedTimelineClip}
              onUpdate={(updated) => {
                setTimelineClips((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
              }}
              onDelete={(clipId) => {
                setTimelineClips((prev) => prev.filter((c) => c.id !== clipId));
                setTimelineSelectedId(null);
              }}
              onSeek={seekTo}
            />
          </aside>
        </div>

        <div className={activeView === 'remotion' ? 'h-full bg-[var(--s0)]' : 'hidden'}>
            <RemotionCodeStudio
              externalCode={remotionCode}
              sessionProductions={remotionProductions}
              onSessionProduction={({ code, prompt }) =>
                registerRemotionProduction({
                  id: `prod_${Date.now().toString(36)}_sp${remotionProductions.length}`,
                  code,
                  origin: 'studio-prompt',
                  prompt,
                  at: Date.now(),
                })
              }
              onInsertToTimeline={insertRemotionToTimeline}
              onGenerateCode={async (prompt) =>
                runSubAgentOnce(
                  'motion_graphics_coder',
                  `Gere um componente Remotion TSX para: ${prompt}. Retorne APENAS o código TSX completo (export function + export default), sem explicações.`,
                  ''
                )
              }
            />
        </div>

        <div className={activeView === 'worklogs' ? 'h-full bg-[var(--s0)]' : 'hidden'}>
            <SessionWorklogViewer onRollback={handleSnapshotRestore} />
        </div>

        {/* [t45/C3] Style DNA deixa de ser caso especial de prop e vira VIEW de
            verdade — mesma máquina das outras 6. O painel continua o MESMO
            componente da t43 (StyleDnaPanel); só o endereço muda. */}
        {/* [t54/C5] o console.log-teatro MORREU (era o wiring 'onApplyStyle' →
            nada): 'Aplicar à Edição' despacha um TURNO do agente pela MESMA
            máquina do chat (plano t24 → aprovação → revert t25, d3), e o
            dropdown de referência recebe a biblioteca viva da aba Mídia. */}
        <div className={activeView === 'style_dna' ? 'h-full bg-[var(--s0)]' : 'hidden'}>
            <StyleDnaPanel
              onRequestAgent={requestAgentTurn}
              mediaLibrary={mediaItems}
            />
        </div>

        <div className={activeView === 'terminal' ? 'h-full bg-[var(--s0)]' : 'hidden'}>
            {/* [t78] O BADGE SÓ-EM-FALHA do autosave (spec §2/C4.3 — a palavra
                do dono: NADA de "salvando… salvo" piscando; só o ERRO pode
                aparecer, discreto e temporário — 8s e sai). PT hardcoded como
                a superfície do harness (registro no apêndice A1.3 da spec). */}
            {persistFailedAt !== null && (
              <div className="flex items-center gap-1.5 text-xs px-3 pt-3 pb-1 shrink-0">
                <span
                  className="inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-red-400"
                  role="status"
                >
                  ⚠ auto-save falhou — a sessão segue viva em memória
                </span>
              </div>
            )}
            <TerminalConsole externalLines={terminalLines} sessionKey={projectData.projectName} />
        </div>

        {/* [t59] COPILOTO V3 P2 — EDIÇÃO POR TRANSCRIÇÃO: o texto clicável da
            fala (legendas com words do C1). Clique na palavra → seleciona o
            clipe (t51) + seekTo no tempo exato; CTA "transcrever" pela
            ponte t54/C5 (mesma máquina do chat — plano t24, revert t25). */}
        <div className={activeView === 'transcript' ? 'h-full bg-[var(--s0)]' : 'hidden'}>
            <TranscriptionPanel
                clips={timelineClips}
                selectedClipId={timelineSelectedId}
                onSelectClip={setTimelineSelectedId}
                onSeek={seekTo}
                onRequestAgent={requestAgentTurn}
                onOpenInTimeline={() => setActiveView('timeline')}
            />
        </div>
      </main>
      </div>

      {/* Global Modals & Dialogs */}
      {/* [t30/C4] painel do Modo Ponte — funciona com e sem pareamento ativo */}
      <PontePanelModal isOpen={isPonteOpen} onClose={() => setIsPonteOpen(false)} />
      <ModelHubModal
        isOpen={isModelHubOpen}
        onClose={() => {
          setIsModelHubOpen(false);
          setAgentConfig(subAgentRouter.getConfig());
        }}
      />

      {/* [t29] timelineDurationSec MORREU — prop declarada e ignorada (API morta);
          o export real lê a duração do motor (exporter → store). */}
      {/* [t32] banner da ponte: o que ficou de fora do export e o porquê —
          honestidade na cara do usuário, não no console. Some junto com o modal. */}
      {isExportOpen && bridgeResult && (bridgeResult.error || bridgeResult.warnings.length > 0) && (
        <div className="fixed bottom-4 left-1/2 z-[70] w-[min(92vw,560px)] -translate-x-1/2 rounded-lg border border-amber-500/40 bg-amber-950/90 px-4 py-3 text-sm text-amber-200 shadow-xl backdrop-blur">
          <div className="mb-1 font-semibold text-amber-100">Ponte de export — {bridgeResult.bridgedClips} clipe(s) no motor{bridgeResult.error ? '' : ' ✓'}</div>
          {bridgeResult.error && <div className="mb-1 text-red-300">{bridgeResult.error}</div>}
          {bridgeResult.warnings.slice(0, 3).map((w, i) => (
            <div key={i} className="opacity-90">• {w}</div>
          ))}
          {bridgeResult.warnings.length > 3 && (
            <div className="opacity-70">+{bridgeResult.warnings.length - 3} aviso(s)…</div>
          )}
        </div>
      )}

      <ExportHubModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
      />

      <StyleDnaStudioModal
        isOpen={isStyleDnaOpen}
        onClose={() => setIsStyleDnaOpen(false)}
        onRequestAgent={(text) => {
          // [t54/C5] o 1 clique do MODAL também vira turno — o console.log
          // MORREU junto com o do painel (spec §5: zero bypass do ciclo).
          setIsStyleDnaOpen(false);
          requestAgentTurn(text);
        }}
        mediaLibrary={mediaItems}
      />

    </div>
  );
}
