'use client';

/**
 * GalaxyCut AI — [t55/C5] SkillHubModal: o marketplace LOCAL.
 *
 * Duas prateleiras (spec §6.3): CURADORIA DA CASA (as 24 oficiais —
 * "pontos de partida prontos, escritos à mão", a régua rotulada do
 * RemotionCodeStudio) e IMPORTADAS POR VOCÊ (artefatos .galaxycut-skill
 * validados — tier importada, nunca auto-ativa).
 *
 * Import por arquivo OU colagem (humano-primeiro: o bloco de notas é o
 * editor); export por diálogo nativo no desktop / download no navegador;
 * validação com RELATÓRIO INTEIRO (linha + campo + conserto — régua EX2);
 * conflito de versão com as duas lado a lado (d5 — nunca silencioso).
 * Zero rede, zero telemetria (d6 — offline-first da casa).
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Blocks, Upload, ClipboardPaste, Download, Trash2, Zap, AlertTriangle, ChevronDown, ChevronRight, FileCheck2 } from 'lucide-react';
import { toast } from 'sonner';

import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/editor/i18n';
import { APP_VERSION } from '@/lib/editor/version';
import { GALAXYCUT_AI_TOOLS } from '@/lib/agent/toolsRegistry';
import { getSkillRegistry, SkillRegistryEntry } from '@/lib/agent/skills';
import { listImportedSkills, saveImportedSkill, removeImportedSkill, ImportedSkillRecord } from '@/lib/agent/skills/skillStore';
import {
  validateSkillPackage,
  exportSkillBundle,
  SkillValidationReport,
  ParsedSkillFile,
  SkillParamDef,
} from '@/lib/agent/skills/skillPackage';

export interface SkillHubModalProps {
  open: boolean;
  onClose: () => void;
  /** Skill a destacar/abrir direto no detalhe (do /skill <id>). */
  focusSkillId?: string | null;
  /** Ativação explícita: o pai força no runtime e dispara o turno. */
  onActivateSkill: (id: string, paramValues?: Record<string, string | number | boolean>) => void;
}

const KNOWN_TOOLS: ReadonlySet<string> = new Set(GALAXYCUT_AI_TOOLS.map((t) => t.name));

export function SkillHubModal({ open, onClose, focusSkillId, onActivateSkill }: SkillHubModalProps) {
  const t = useT();
  // [t55] estado INICIAL LAZY na montagem (zero useEffect/setState-in-effect:
  // o pai monta condicionalmente — abrir = montar, fechar = desmontar; o
  // refresh pós-import/remove vem dos handlers, nunca de efeito)
  const [imported, setImported] = useState<ImportedSkillRecord[]>(() => listImportedSkills());
  const [oficiais] = useState<SkillRegistryEntry[]>(() => getSkillRegistry().filter((s) => s.tier === 'oficial'));
  const [detailId, setDetailId] = useState<string | null>(() => focusSkillId ?? null);
  const [paramDraft, setParamDraft] = useState<Record<string, string | number | boolean>>(() => {
    const def = focusSkillId ? getSkillRegistry().find((s) => s.def.id === focusSkillId)?.def : undefined;
    const params = (def as { params?: SkillParamDef[] } | undefined)?.params || [];
    const draft: Record<string, string | number | boolean> = {};
    for (const p of params) draft[p.name] = p.default;
    return draft;
  });
  const [pasteText, setPasteText] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [report, setReport] = useState<{ rep: SkillValidationReport; raw: string } | null>(null);
  const [conflict, setConflict] = useState<{ skill: ParsedSkillFile; raw: string; cur: string; inc: string } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reload = useCallback(() => {
    setImported(listImportedSkills());
  }, []);

  const tryRegister = useCallback(
    (raw: string, force = false) => {
      const rep = validateSkillPackage(raw, { knownTools: KNOWN_TOOLS, appVersion: APP_VERSION });
      if (!rep.ok || !rep.skill) {
        setReport({ rep, raw });
        return;
      }
      const outcome = saveImportedSkill(rep.skill, raw, { force });
      if (!outcome.ok) {
        if (outcome.conflict) {
          // d5: as duas versões LADO A LADO — nunca silencioso
          setConflict({ skill: rep.skill, raw, cur: outcome.conflict.current, inc: outcome.conflict.incoming });
        } else {
          toast.error(t('skl.importFailedStore'));
        }
        return;
      }
      setReport(null);
      setConflict(null);
      setPasteText('');
      reload();
      toast.success(t('skl.validationOk'));
    },
    [reload, t],
  );

  const onFileChosen = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      const text = await file.text();
      tryRegister(text);
    },
    [tryRegister],
  );

  const doExport = useCallback(
    (def: { id: string; name: string; category: string; description: string; instructions: string; relatedTools: string[]; relatedSubAgentRole?: string; version?: string; params?: SkillParamDef[] }) => {
      const content = exportSkillBundle(def, APP_VERSION);
      const filename = `${def.id}.galaxycut-skill`;
      const gd = (window as unknown as { galaxyDesktop?: { saveSkillFile?: (n: string, s: string) => Promise<{ canceled: boolean; path?: string; error?: string }> } }).galaxyDesktop;
      if (gd?.saveSkillFile) {
        void gd.saveSkillFile(filename, content).then((r) => {
          if (!r.canceled && !r.error) toast.success(`${filename} → ${r.path}`);
          else if (r.error) toast.error(r.error);
        });
        return;
      }
      // navegador: download clássico (mesma régua do export web)
      const blob = new Blob([content], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    },
    [],
  );

  const allEntries = useMemo<SkillRegistryEntry[]>(
    () => [
      ...oficiais,
      ...imported.map((r) => ({ def: r.skill, tier: 'importada' as const, version: r.skill.version })),
    ],
    [oficiais, imported],
  );

  const detail = detailId ? allEntries.find((s) => s.def.id === detailId) : undefined;
  const detailRecord = detailId ? imported.find((r) => r.skill.id === detailId) : undefined;
  const detailParams: SkillParamDef[] = (detail?.def as { params?: SkillParamDef[] })?.params || [];

  const openDetail = useCallback((id: string) => {
    setDetailId(id);
    setShowInstructions(false);
    const def = getSkillRegistry().find((s) => s.def.id === id)?.def;
    const params = (def as { params?: SkillParamDef[] })?.params || [];
    const draft: Record<string, string | number | boolean> = {};
    for (const p of params) draft[p.name] = p.default;
    setParamDraft(draft);
  }, []);

  const activate = useCallback(
    (id: string) => {
      const values = Object.keys(paramDraft).length > 0 ? paramDraft : undefined;
      onActivateSkill(id, values);
      onClose();
    },
    [paramDraft, onActivateSkill, onClose],
  );

  const catLabel = (c: string) => {
    const map: Record<string, string> = {
      editing: 'Edição',
      animation: 'Animação',
      workflow: 'Workflow',
      audio: 'Áudio',
      visual: 'Visão',
      custom: 'Custom',
    };
    return map[c] || c;
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-[var(--s0)] border-[var(--b1)]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[var(--t1)]">
            <Blocks className="w-4 h-4 text-[var(--gc-blue)]" />
            {t('skl.hub')}
            <span className="text-xs font-mono text-[var(--t3)]">{oficiais.length + imported.length}</span>
          </DialogTitle>
        </DialogHeader>

        {/* ações de import — arquivo na mão ou colar (humano-primeiro) */}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
            <Upload className="w-3.5 h-3.5 mr-1.5" />
            {t('skl.importFile')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setShowPaste((v) => !v)}>
            <ClipboardPaste className="w-3.5 h-3.5 mr-1.5" />
            {t('skl.importPaste')}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".galaxycut-skill,.md,.txt"
            className="hidden"
            onChange={(e) => {
              void onFileChosen(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>

        {showPaste && (
          <div className="rounded-lg border border-[var(--b1)] bg-[var(--s1)] p-3">
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={t('skl.pastePlaceholder')}
              rows={5}
              className="w-full rounded-md bg-[var(--s2)] border border-[var(--b1)] p-2 font-mono text-[11px] text-[var(--t1)] resize-y"
            />
            <div className="mt-2 flex justify-end">
              <Button size="sm" disabled={pasteText.trim().length < 10} onClick={() => tryRegister(pasteText)}>
                <FileCheck2 className="w-3.5 h-3.5 mr-1.5" />
                {t('skl.pasteImport')}
              </Button>
            </div>
          </div>
        )}

        {/* relatório de validação — INTEIRO, com linha + campo + conserto */}
        {report && !report.rep.ok && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/5 p-3">
            <p className="text-xs font-semibold text-red-400 mb-2">{t('skl.validationFailed')}</p>
            <ul className="space-y-1.5">
              {report.rep.rejections.map((r, i) => (
                <li key={i} className="text-[11px] text-[var(--t2)] font-mono">
                  <span className="text-red-400">✗</span>{' '}
                  <span className="text-[var(--t1)]">{r.field}</span> · {t('skl.line', { n: r.line })} · {r.reason}
                  <div className="text-[var(--t3)] mt-0.5">→ {r.fix}</div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* conflito d5: as duas versões LADO A LADO */}
        {conflict && (
          <div className="rounded-lg border border-[var(--gc-blue)]/40 bg-[var(--acc-soft)] p-3">
            <p className="text-xs font-semibold text-[var(--t1)] mb-2">{t('skl.conflictTitle')}</p>
            <div className="grid grid-cols-2 gap-2 mb-2 text-[11px] font-mono">
              <div className="rounded border border-[var(--b1)] bg-[var(--s1)] p-2">
                <div className="text-[var(--t3)]">{t('skl.conflictKeep', { cur: conflict.cur })}</div>
                <div className="text-[var(--t2)] mt-1 truncate">{conflict.skill.name}</div>
              </div>
              <div className="rounded border border-[var(--gc-blue)]/50 bg-[var(--s2)] p-2">
                <div className="text-[var(--t3)]">{t('skl.conflictReplace', { inc: conflict.inc })}</div>
                <div className="text-[var(--t1)] mt-1 truncate">{conflict.skill.name}</div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setConflict(null)}>
                {t('skl.conflictKeep', { cur: conflict.cur })}
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  tryRegister(conflict.raw, true);
                  setConflict(null);
                }}
              >
                {t('skl.conflictReplace', { inc: conflict.inc })}
              </Button>
            </div>
          </div>
        )}

        {/* PRATELEIRA CURADA — rotulada como curadoria da casa */}
        <section>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--t2)] mb-1">{t('skl.curated')}</h3>
          <p className="text-[11px] text-[var(--t3)] mb-2">{t('skl.curatedNote')}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {oficiais.map((s) => (
              <div
                key={s.def.id}
                className={`rounded-md border p-2 cursor-pointer transition-colors ${
                  detailId === s.def.id ? 'border-[var(--gc-blue)] bg-[var(--acc-soft)]' : 'border-[var(--b1)] bg-[var(--s1)] hover:border-[var(--gc-blue)]/50'
                }`}
                onClick={() => (detailId === s.def.id ? setDetailId(null) : openDetail(s.def.id))}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--t1)] truncate">{s.def.name}</span>
                  <span className="text-[10px] font-mono text-[var(--t3)] shrink-0">v{s.version} · {t('skl.official')}</span>
                </div>
                <div className="text-[10px] font-mono text-[var(--t3)] truncate">{s.def.id} · {catLabel(String(s.def.category))}</div>
              </div>
            ))}
          </div>
        </section>

        {/* PRATELEIRA DO USUÁRIO — tier importada */}
        <section>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--t2)] mb-1">{t('skl.yours')}</h3>
          <p className="text-[11px] text-[var(--t3)] mb-2">{t('skl.yoursNote')}</p>
          {imported.length === 0 ? (
            <p className="text-[11px] text-[var(--t3)] italic rounded-md border border-dashed border-[var(--b1)] p-3">
              {t('skl.yoursEmpty')}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-1.5">
              {imported.map((r) => (
                <div
                  key={r.skill.id}
                  className={`rounded-md border p-2 cursor-pointer transition-colors ${
                    detailId === r.skill.id ? 'border-[var(--gc-blue)] bg-[var(--acc-soft)]' : 'border-[var(--b1)] bg-[var(--s1)] hover:border-[var(--gc-blue)]/50'
                  }`}
                  onClick={() => (detailId === r.skill.id ? setDetailId(null) : openDetail(r.skill.id))}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--t1)] truncate">{r.skill.name}</span>
                    <span className="text-[10px] font-mono text-[var(--gc-blue)] shrink-0">v{r.skill.version} · {t('skl.imported')}</span>
                  </div>
                  <div className="text-[10px] font-mono text-[var(--t3)] truncate">
                    {r.skill.id} · sha256 {r.sha256.slice(0, 12)}… · {t('skl.importedAt')}{' '}
                    {new Date(r.importedAtMs).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* DETALHE + params + ativação explícita */}
        {detail && (
          <section className="rounded-lg border border-[var(--gc-blue)]/40 bg-[var(--s1)] p-3">
            <div className="flex items-start justify-between gap-2 mb-2">
              <div>
                <div className="text-sm font-bold text-[var(--t1)]">{detail.def.name}</div>
                <div className="text-[11px] font-mono text-[var(--t3)]">
                  {detail.def.id} · v{detail.version} · {detail.tier === 'importada' ? t('skl.imported') : t('skl.official')}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button size="sm" variant="outline" onClick={() => doExport(detail.def)}>
                  <Download className="w-3.5 h-3.5 mr-1" />
                  {t('skl.export')}
                </Button>
                {detailRecord && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (confirmRemove === detail.def.id) {
                        removeImportedSkill(detail.def.id);
                        setConfirmRemove(null);
                        setDetailId(null);
                        reload();
                      } else {
                        setConfirmRemove(detail.def.id);
                      }
                    }}
                    className={confirmRemove === detail.def.id ? 'border-red-500/60 text-red-400' : ''}
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1" />
                    {confirmRemove === detail.def.id ? t('skl.removeConfirm', { id: detail.def.id }) : t('skl.remove')}
                  </Button>
                )}
              </div>
            </div>

            <p className="text-[11px] text-[var(--t2)] mb-2">{detail.def.description}</p>

            {detail.def.relatedTools.length > 0 && (
              <p className="text-[10px] font-mono text-[var(--t3)] mb-2 truncate">
                tools: {detail.def.relatedTools.join(' · ')}
              </p>
            )}

            {/* params do artefato — default pré-preenchido (a UI nunca trava) */}
            {detailParams.length > 0 ? (
              <div className="mb-3">
                <p className="text-[11px] font-semibold text-[var(--t2)] mb-1.5">{t('skl.params')}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {detailParams.map((p) => (
                    <label key={p.name} className="block">
                      <span className="text-[10px] font-mono text-[var(--t3)]">{p.name}</span>
                      {p.type === 'boolean' ? (
                        <input
                          type="checkbox"
                          checked={Boolean(paramDraft[p.name])}
                          onChange={(e) => setParamDraft((d) => ({ ...d, [p.name]: e.target.checked }))}
                          className="ml-2"
                        />
                      ) : p.type === 'enum' && p.enum ? (
                        <select
                          value={String(paramDraft[p.name] ?? p.default)}
                          onChange={(e) => setParamDraft((d) => ({ ...d, [p.name]: e.target.value }))}
                          className="w-full rounded bg-[var(--s2)] border border-[var(--b1)] p-1 text-[11px] text-[var(--t1)]"
                        >
                          {p.enum.map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={p.type === 'number' ? 'number' : 'text'}
                          value={String(paramDraft[p.name] ?? p.default)}
                          step={p.type === 'number' ? 'any' : undefined}
                          onChange={(e) =>
                            setParamDraft((d) => ({
                              ...d,
                              [p.name]: p.type === 'number' ? Number(e.target.value) : e.target.value,
                            }))
                          }
                          className="w-full rounded bg-[var(--s2)] border border-[var(--b1)] p-1 text-[11px] text-[var(--t1)]"
                        />
                      )}
                      <span className="block text-[10px] text-[var(--t3)]">{p.description}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[var(--t3)] italic mb-3">{t('skl.noParams')}</p>
            )}

            <button
              type="button"
              onClick={() => setShowInstructions((v) => !v)}
              className="flex items-center gap-1 text-[11px] font-semibold text-[var(--gc-blue)] mb-2"
            >
              {showInstructions ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
              {showInstructions ? t('skl.hideInstructions') : t('skl.showInstructions')}
            </button>
            {showInstructions && (
              <pre className="max-h-48 overflow-y-auto rounded bg-[var(--s2)] border border-[var(--b1)] p-2 text-[10px] font-mono text-[var(--t2)] whitespace-pre-wrap">
                {detail.def.instructions}
              </pre>
            )}

            <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-[var(--b1)]">
              <p className="text-[10px] text-[var(--t3)] flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                {t('skl.activateHint')}
              </p>
              <Button size="sm" onClick={() => activate(detail.def.id)}>
                <Zap className="w-3.5 h-3.5 mr-1.5" />
                {t('skl.activate')}
              </Button>
            </div>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
