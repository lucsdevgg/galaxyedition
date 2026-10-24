'use client';

/**
 * GalaxyCut AI — Biblioteca de Mídia do projeto (aba Mídia do workspace).
 * A mídia não some depois de criar a edição: fica listada aqui,
 * dá pra adicionar mais a qualquer momento (clique → seletor de arquivos)
 * e inserir qualquer item na timeline com um botão — o agente vê tudo
 * pela mesma estrutura de clipes (toolContext.getClips).
 * Desde v1.4.3: a duração REAL do arquivo é lida no momento da importação.
 */

import React, { useRef, useState } from 'react';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { Film, Music, ImageIcon, Upload, Plus, Check, FileVideo, Loader2 } from 'lucide-react';
import { formatDuration, kindOfMedia, probeMediaFile, LauncherMediaItem } from '@/lib/agent/mediaFile';

export type MediaItem = LauncherMediaItem;

interface MediaLibraryPanelProps {
  media: MediaItem[];
  onAddMedia: (files: MediaItem[]) => void;
  onInsertToTimeline: (item: MediaItem) => void;
  isOnTimeline: (name: string) => boolean;
}

function typeIcon(kind?: string, name = '') {
  const k = kind || kindOfMedia('', name);
  if (k === 'video') return Film;
  if (k === 'audio') return Music;
  if (k === 'image') return ImageIcon;
  return FileVideo;
}

function fmtSize(bytes: number) {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function MediaLibraryPanel({ media, onAddMedia, onInsertToTimeline, isOnTimeline }: MediaLibraryPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [probing, setProbing] = useState(0);

  const addFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (!files.length) return;
    setProbing((p) => p + files.length);
    const items: MediaItem[] = [];
    for (const f of files) {
      items.push(await probeMediaFile(f));
      setProbing((p) => p - 1);
    }
    if (items.length) onAddMedia(items);
  };

  const handlePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    await addFiles(e.target.files ?? []);
    e.target.value = '';
  };

  return (
    <div className="h-full flex flex-col bg-[var(--s0)] overflow-hidden select-none">
      {/* Header */}
      <div className="px-6 py-4 border-b border-[var(--b1)] flex items-center justify-between shrink-0">
        <div>
          <h2 className="text-[15px] font-semibold text-[var(--t1)]">Biblioteca de Mídia</h2>
          <p className="text-xs text-[var(--t2)] mt-0.5">
            {media.length === 0 ? 'Nenhuma mídia ainda' : `${media.length} ${media.length === 1 ? 'arquivo' : 'arquivos'} neste projeto`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={probing > 0}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[var(--gc-blue)] hover:bg-[var(--gc-blue-hover)] text-white text-[13px] font-medium transition-colors disabled:opacity-60"
        >
          {probing > 0 ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
          {probing > 0 ? `Lendo ${probing}…` : 'Adicionar mídias'}
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          aria-label="Adicionar arquivos de mídia do computador"
          accept="video/*,audio/*,image/*,.mkv,.mov,.webm"
          onChange={handlePick}
          className="hidden"
        />
      </div>

      {/* Grid de mídias */}
      <div className="flex-1 overflow-y-auto p-6 timeline-scroll">
        {media.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center space-y-3 max-w-sm mx-auto">
            <div className="w-12 h-12 rounded-xl bg-[var(--s2)] border border-[var(--b1)] flex items-center justify-center">
              <Film className="w-5 h-5 text-[var(--t3)]" />
            </div>
            <h3 className="text-sm font-medium text-[var(--t1)]">A biblioteca está vazia</h3>
            <p className="text-[13px] text-[var(--t2)] leading-relaxed">
              Adicione vídeos, áudios ou fotos com o botão acima — ou arraste arquivos para cá. Depois insira na timeline com um clique.
            </p>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[var(--b2)] hover:border-[var(--acc-border)] hover:bg-[var(--s1)] text-[var(--t1)] text-[13px] font-medium transition-colors"
            >
              <Upload className="w-3.5 h-3.5" /> Escolher arquivos
            </button>
          </div>
        ) : (
          <div
            className="grid gap-3"
            style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={async (e) => {
              e.preventDefault();
              await addFiles(e.dataTransfer.files);
            }}
          >
            {media.map((m, i) => {
              const Icon = typeIcon(m.kind, m.name);
              const onTimeline = isOnTimeline(m.name);
              return (
                <div
                  key={`${m.name}-${i}`}
                  className="rounded-xl border border-[var(--b1)] bg-[var(--s1)] p-4 flex flex-col gap-3 hover:border-[var(--acc-border)] transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="w-9 h-9 rounded-lg bg-[var(--acc-soft)] border border-[var(--acc-border)] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-[var(--acc-text)]" />
                    </div>
                    {onTimeline && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--ok-text)] bg-[var(--ok-soft)] border border-[var(--ok-border)] rounded-full px-2 py-0.5">
                        <Check className="w-3 h-3" /> na timeline
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <p className="text-[13px] font-medium text-[var(--t1)] truncate">{m.name}</p>
                      </TooltipTrigger>
                      <TooltipContent>{m.name}</TooltipContent>
                    </Tooltip>
                    <p className="text-[11px] text-[var(--t2)] mt-0.5 font-mono tabular-nums">
                      {fmtSize(m.size)} · {formatDuration(m.durationSec)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onInsertToTimeline(m)}
                    className="mt-auto inline-flex items-center justify-center gap-1.5 h-7 rounded-lg border border-[var(--b2)] hover:border-[var(--gc-blue)] hover:text-[var(--gc-blue)] text-[var(--t1)] text-xs font-medium transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> {onTimeline ? 'Inserir de novo' : 'Inserir na timeline'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
