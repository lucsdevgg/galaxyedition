// GalaxyCut — mídia persistente no IndexedDB (os arquivos sobrevivem ao F5)
// localStorage guardava só os metadados; os blobs morriam no reload ("mídia não carregada").
// Agora o arquivo em si fica no IndexedDB do navegador e é revinculado no boot.
"use client";
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.idbPut = idbPut;
exports.idbGet = idbGet;
exports.idbDel = idbDel;
exports.idbClear = idbClear;
const DB_NAME = "galaxycut";
const DB_VERSION = 1;
const STORE = "media";
/** acima disso o navegador pode reclamar de cota — aceita o risco de perder no reload */
const MAX_PERSIST_BYTES = 600 * 1024 * 1024;
let dbPromise = null;
function openDb() {
    if (dbPromise)
        return dbPromise;
    dbPromise = new Promise((resolve) => {
        try {
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(STORE))
                    db.createObjectStore(STORE);
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
            req.onblocked = () => resolve(null);
        }
        catch {
            resolve(null);
        }
    });
    return dbPromise;
}
function tx(mode, run) {
    return openDb().then((db) => new Promise((resolve) => {
        if (!db)
            return resolve(undefined);
        try {
            const t = db.transaction(STORE, mode);
            const req = run(t.objectStore(STORE));
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(undefined);
        }
        catch {
            resolve(undefined);
        }
    }));
}
function idbPut(id, blob) {
    if (blob.size > MAX_PERSIST_BYTES)
        return;
    void tx("readwrite", (s) => s.put(blob, id));
}
async function idbGet(id) {
    return (await tx("readonly", (s) => s.get(id))) ?? undefined;
}
function idbDel(id) {
    void tx("readwrite", (s) => s.delete(id));
}
function idbClear() {
    void tx("readwrite", (s) => s.clear());
}
