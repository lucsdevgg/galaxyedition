"use strict";
/**
 * GalaxyCut AI — [t55/C2] skillStore: o registro local das skills IMPORTADAS.
 *
 * Molde worklogManager.ts: localStorage com prefixo dedicado + guard de
 * ambiente (a árvore compila em Node sem window). O RELÓGIO vive AQUI
 * (importedAtMs) — nunca na lib pura skillPackage.ts (régua t53: relógio
 * injetado/coletado na borda do runtime).
 *
 * Tier (d2): tudo que entra por aqui é 'importada' — NUNCA auto-ativa;
 * o selectSkillsForTask filtra e a ativação é explícita via /skill.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.listImportedSkills = listImportedSkills;
exports.getImportedSkill = getImportedSkill;
exports.saveImportedSkill = saveImportedSkill;
exports.removeImportedSkill = removeImportedSkill;
const skillPackage_1 = require("./skillPackage");
const STORAGE_PREFIX = 'galaxycut_agent_skills_';
const INDEX_KEY = 'galaxycut_agent_skills_index';
function hasLocalStorage() {
    return typeof window !== 'undefined' && !!window.localStorage;
}
/** Lista todas as skills importadas registradas (ordem alfabética de id — estável pra UI). */
function listImportedSkills() {
    if (!hasLocalStorage())
        return [];
    try {
        const index = JSON.parse(window.localStorage.getItem(INDEX_KEY) || '[]');
        const out = [];
        for (const id of index) {
            const raw = window.localStorage.getItem(STORAGE_PREFIX + id);
            if (!raw)
                continue;
            const rec = JSON.parse(raw);
            if (rec && rec.skill && rec.skill.id === id)
                out.push(rec);
        }
        out.sort((a, b) => (a.skill.id < b.skill.id ? -1 : a.skill.id > b.skill.id ? 1 : 0));
        return out;
    }
    catch {
        return []; // estado corrompido: honesto-vazio, a UI re-importa
    }
}
function getImportedSkill(id) {
    if (!hasLocalStorage())
        return undefined;
    try {
        const raw = window.localStorage.getItem(STORAGE_PREFIX + id);
        return raw ? JSON.parse(raw) : undefined;
    }
    catch {
        return undefined;
    }
}
/**
 * Registra uma skill VALIDADA como importada.
 * Conflito de id (d5): resolveVersionConflict decide — 'replace' quando a
 * incoming é MAIOR (a UI mostra as duas lado a lado ANTES de chamar aqui
 * com force=true quando o usuário escolhe manter mesmo assim).
 */
function saveImportedSkill(skill, rawFileContent, opts) {
    if (!hasLocalStorage())
        return { ok: false, error: 'sem localStorage (ambiente sem browser)' };
    const now = opts?.nowMs ?? Date.now();
    const existing = getImportedSkill(skill.id);
    if (existing && !opts?.force) {
        const c = (0, skillPackage_1.resolveVersionConflict)(existing.skill.version, skill.version);
        if (c.action !== 'replace') {
            return {
                ok: false,
                conflict: { current: existing.skill.version, incoming: skill.version, winner: c.winner, reason: c.reason },
                error: `versão existente ${existing.skill.version} vence (${c.reason}) — use force para sobrescrever`,
            };
        }
    }
    const record = {
        skill: { ...skill, tier: 'importada' },
        sha256: (0, skillPackage_1.sha256Hex)(rawFileContent),
        importedAtMs: now,
    };
    try {
        window.localStorage.setItem(STORAGE_PREFIX + skill.id, JSON.stringify(record));
        const index = JSON.parse(window.localStorage.getItem(INDEX_KEY) || '[]');
        if (!index.includes(skill.id)) {
            index.push(skill.id);
            window.localStorage.setItem(INDEX_KEY, JSON.stringify(index));
        }
        return { ok: true, record };
    }
    catch (e) {
        return { ok: false, error: `falha ao gravar no localStorage: ${String(e)}` };
    }
}
/** Remove uma importada (o painel chama com confirmação — confirmar-antes-de-mutar é da UI). */
function removeImportedSkill(id) {
    if (!hasLocalStorage())
        return false;
    try {
        window.localStorage.removeItem(STORAGE_PREFIX + id);
        const index = JSON.parse(window.localStorage.getItem(INDEX_KEY) || '[]');
        const next = index.filter((x) => x !== id);
        window.localStorage.setItem(INDEX_KEY, JSON.stringify(next));
        return true;
    }
    catch {
        return false;
    }
}
