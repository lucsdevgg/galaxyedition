// GalaxyCut — biblioteca de edições (multi-projeto) no localStorage.
// Cada edição guarda o snapshot completo (projeto/faixas/clipes/mídias);
// os ARQUIVOS em si continuam no IndexedDB (mediaDB), sobrevivem ao F5.
"use client";
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listProjects = listProjects;
exports.createProject = createProject;
exports.upsertCard = upsertCard;
exports.getSavedAt = getSavedAt;
exports.saveProjectSnapshot = saveProjectSnapshot;
exports.loadProject = loadProject;
exports.renameProject = renameProject;
exports.duplicateProject = duplicateProject;
exports.deleteProject = deleteProject;
exports.deleteAllProjects = deleteAllProjects;
const types_1 = require("./types");
const media_1 = require("./media");
const IDX_KEY = "galaxycut_projects_v1";
const OLD_KEY = "galaxiacut_project_v1"; // autosave da v5 (um projeto só)
const pkey = (id) => `galaxycut_project_${id}`;
function readIdx() {
    try {
        const raw = localStorage.getItem(IDX_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list : [];
    }
    catch {
        return [];
    }
}
function writeIdx(list) {
    try {
        localStorage.setItem(IDX_KEY, JSON.stringify(list));
    }
    catch {
        /* quota — o autosave principal tenta de novo */
    }
}
/** Migra o autosave antigo (um projeto só) pra biblioteca de edições. */
function migrateOld() {
    try {
        const raw = localStorage.getItem(OLD_KEY);
        if (!raw)
            return [];
        const data = JSON.parse(raw);
        if (!data?.project || (!data.clips?.length && !data.media?.length))
            return [];
        const id = (0, types_1.uid)();
        const card = {
            id,
            name: data.project.name || "Minha edição",
            createdAt: Date.now(),
            savedAt: Date.now(),
            duration: (data.clips ?? []).reduce((acc, c) => Math.max(acc, c.start + c.duration), 0),
            clipCount: data.clips?.length ?? 0,
            thumb: (data.media ?? []).find((m) => m.thumbnail)?.thumbnail,
        };
        localStorage.setItem(pkey(id), JSON.stringify({ project: data.project, tracks: data.tracks ?? [], clips: data.clips ?? [], media: data.media ?? [] }));
        writeIdx([card]);
        localStorage.removeItem(OLD_KEY);
        return [card];
    }
    catch {
        return [];
    }
}
function listProjects() {
    const list = readIdx();
    if (!list.length)
        return migrateOld();
    return [...list].sort((a, b) => b.savedAt - a.savedAt);
}
function createProject(name, fmt) {
    const siblings = readIdx().length + 1;
    const card = {
        id: (0, types_1.uid)(),
        name: name?.trim() || `Edição ${siblings}`,
        createdAt: Date.now(),
        savedAt: Date.now(),
        duration: 0,
        clipCount: 0,
    };
    // snapshot vazio já nasce salvo (com o formato escolhido na criação)
    try {
        localStorage.setItem(pkey(card.id), JSON.stringify({
            project: { name: card.name, width: fmt?.w ?? 1080, height: fmt?.h ?? 1920, fps: 30 },
            tracks: defaultTracks(),
            clips: [],
            media: [],
        }));
    }
    catch {
        /* noop */
    }
    writeIdx([...readIdx(), card]);
    return card;
}
/** insere/atualiza o cartão do índice SEM mexer no snapshot (recuperação do disco) */
function upsertCard(card) {
    const list = readIdx();
    const i = list.findIndex((c) => c.id === card.id);
    if (i >= 0)
        list[i] = { ...list[i], ...card };
    else
        list.push(card);
    writeIdx(list);
}
/** quando a edição foi salva pela última vez (do índice local) */
function getSavedAt(id) {
    return readIdx().find((c) => c.id === id)?.savedAt ?? null;
}
function defaultTracks() {
    return [
        { id: "T-texto", kind: "text", name: "Texto / Legendas", muted: false, hidden: false },
        { id: "V3", kind: "video", name: "Vídeo 3 (Sobreposição / Imagens)", muted: false, hidden: false },
        { id: "V2", kind: "video", name: "Vídeo 2 (Vídeo Principal)", muted: false, hidden: false },
        { id: "V1", kind: "video", name: "Vídeo 1 (Fundo / Base)", muted: false, hidden: false },
        { id: "A3", kind: "audio", name: "Áudio 3 (Efeitos sonoros)", muted: false, hidden: false },
        { id: "A2", kind: "audio", name: "Áudio 2 (Música / Trilha)", muted: false, hidden: false },
        { id: "A1", kind: "audio", name: "Áudio 1 (Voz / Principal)", muted: false, hidden: false },
    ];
}
/** Salva o snapshot da edição ativa + atualiza o cartão do índice. */
function saveProjectSnapshot(id, snap) {
    try {
        localStorage.setItem(pkey(id), JSON.stringify(snap));
        const list = readIdx();
        const i = list.findIndex((c) => c.id === id);
        const card = {
            id,
            name: snap.project.name,
            createdAt: i >= 0 ? list[i].createdAt : Date.now(),
            savedAt: Date.now(),
            duration: snap.clips.reduce((acc, c) => Math.max(acc, c.start + c.duration), 0),
            clipCount: snap.clips.length,
            thumb: snap.media.find((m) => m.thumbnail)?.thumbnail,
        };
        if (i >= 0)
            list[i] = card;
        else
            list.push(card);
        writeIdx(list);
    }
    catch {
        // quota cheia — mantém o último snapshot bom
    }
}
function loadProject(id) {
    try {
        const raw = localStorage.getItem(pkey(id));
        if (!raw)
            return null;
        const data = JSON.parse(raw);
        if (!data?.project)
            return null;
        return { project: data.project, tracks: data.tracks ?? [], clips: data.clips ?? [], media: data.media ?? [], folders: data.folders ?? [] };
    }
    catch {
        return null;
    }
}
function renameProject(id, name) {
    const list = readIdx();
    const i = list.findIndex((c) => c.id === id);
    if (i < 0)
        return;
    const clean = name.trim().slice(0, 60) || list[i].name;
    list[i] = { ...list[i], name: clean, savedAt: Date.now() };
    writeIdx(list);
    const snap = loadProject(id);
    if (snap)
        saveProjectSnapshot(id, { ...snap, project: { ...snap.project, name: clean } });
}
/** Duplica a edição (mídias compartilham os mesmos arquivos do IndexedDB). */
function duplicateProject(id) {
    const snap = loadProject(id);
    const src = readIdx().find((c) => c.id === id);
    if (!snap)
        return null;
    const copy = {
        id: (0, types_1.uid)(),
        name: `${src?.name ?? "Edição"} (cópia)`.slice(0, 60),
        createdAt: Date.now(),
        savedAt: Date.now(),
        duration: src?.duration ?? 0,
        clipCount: src?.clipCount ?? 0,
        thumb: src?.thumb,
    };
    try {
        localStorage.setItem(pkey(copy.id), JSON.stringify({ ...snap, project: { ...snap.project, name: copy.name } }));
        writeIdx([...readIdx(), copy]);
        return copy;
    }
    catch {
        return null;
    }
}
/** Apaga a edição e libera os arquivos que NENHUMA outra edição usa. */
function deleteProject(id) {
    const snap = loadProject(id);
    const others = readIdx().filter((c) => c.id !== id);
    const usedElsewhere = new Set();
    for (const o of others) {
        const s = loadProject(o.id);
        for (const m of s?.media ?? [])
            usedElsewhere.add(m.id);
    }
    if (snap) {
        for (const m of snap.media) {
            if (!usedElsewhere.has(m.id))
                media_1.registry.drop(m.id); // libera blob + IndexedDB
        }
    }
    localStorage.removeItem(pkey(id));
    writeIdx(others);
}
/** Apaga TODAS as edições (com os arquivos). */
function deleteAllProjects() {
    for (const c of readIdx()) {
        const snap = loadProject(c.id);
        if (snap)
            for (const m of snap.media)
                media_1.registry.drop(m.id);
        localStorage.removeItem(pkey(c.id));
    }
    writeIdx([]);
}
