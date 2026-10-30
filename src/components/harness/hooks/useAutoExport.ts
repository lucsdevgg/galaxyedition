/**
 * [onda2/F7c] maybeAutoExport — o auto-export de fim de turno, movido
 * MECANICAMENTE do AgentCommandCenter.tsx (MOVER COMO ESTÁ, zero reescrita).
 * Nota honesta: a função é auto-contida (só imports de módulo, ZERO closures
 * do ACC e ZERO hooks React) — o nome da casa segue o plano F7 decretado
 * (hooks/useAutoExport); o corpo é byte-igual ao da base e74fecb.
 */

import { toast } from 'sonner';
import { subAgentRouter } from '@/lib/agent/subAgentRouter';
import {
  createBrowserExportFlowStore,
  readExportFlowState,
} from '@/lib/agent/exportFlow';
import { mapExportPreset } from '@/lib/editor/exportPresetMap';
import { canExport, exportVideo, exportWav } from '@/lib/editor/exporter';
import { deliverExport } from '@/lib/editor/desktop';

  /* ---------------- [t33] auto-export no fim do turno ---------------- */

  /**
   * O MOTOR REAL com o preset salvo (mesmo caminho do hub: mapExportPreset
   * → exportVideo/exportWav → deliverExport). Honestidade EX2: preset fora
   * do pipeline → diz o motivo; sem codecs → diz; falha → diz. Pasta: o
   * deliverExport pergunta no desktop (askExportPath) quando não há default,
   * e o path salvo vira a nova default (lembra pra próxima).
   */
export const maybeAutoExport = async () => {
    const store = createBrowserExportFlowStore();
    const state = readExportFlowState({
      readAutoExport: () => store.readAutoExport(),
      readLastFolder: () => store.readLastFolder(),
    });
    if (!state.autoExportOnFinish) return; // não foi pedido — nada a fazer
    const es = subAgentRouter.getConfig().exportSettings;
    if (!es) return;
    // [r16/C5] a plataforma persistida calibra o MESMO caminho do hub —
    // resolução/bitrate/LUFS/zona numa fonte só (o estágio C4 bebe daqui)
    const mapped = mapExportPreset({ resolution: es.resolution, fps: es.fps, codec: es.codec, platform: es.platform });
    if (!mapped.supported) {
      toast.error(`Auto-export não rodou: ${mapped.motivo}`);
      return;
    }
    if (!canExport()) {
      toast.error('Auto-export não rodou: este navegador não expõe codecs de exportação utilizáveis.');
      return;
    }
    const toastId = `autoexport_${Date.now()}`;
    toast.loading('Auto-export: preparando…', { id: toastId });
    try {
      const out =
        mapped.kind === 'audio'
          ? await exportWav((p) => toast.loading(`Auto-export: ${Math.round(p * 100)}%`, { id: toastId }))
          : await exportVideo(
              { shortSide: mapped.shortSide, fps: mapped.fps, bitrate: mapped.bitrate, format: mapped.format, includeAudio: true,
                // [r16/C4+C5] o alvo de loudness da plataforma (ausente = sem estágio)
                targetLufs: mapped.platform?.targetLufs },
              (p) => toast.loading(`Auto-export: ${Math.round(p * 100)}%`, { id: toastId })
            );
      const ext = mapped.kind === 'audio' ? 'wav' : mapped.format;
      const base = (es.filename || 'video_editado').replace(/\.[a-z0-9]+$/i, '');
      const finalName = `${base}.${ext}`;
      const savedPath = await deliverExport(out.blob, finalName);
      // [r16/C4] o relatório honesto de loudness viaja no toast (quando há alvo)
      toast.success(
        savedPath ? `Auto-export salvo: ${savedPath}` : 'Auto-export: download iniciado',
        { id: toastId, description: out.loudnessNote ?? undefined }
      );
      // lembra a pasta (dirname do arquivo salvo) — a default da próxima
      if (savedPath) {
        const dir = savedPath.replace(/[\\/][^\\/]+$/, '');
        if (dir && dir !== savedPath) store.writeLastFolder(dir);
      }
    } catch (e: any) {
      toast.error(`Auto-export falhou: ${e?.message || e}`, { id: toastId });
    }
  };

