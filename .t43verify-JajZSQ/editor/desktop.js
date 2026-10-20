// GalaxyCut — ponte com o app de desktop (Electron). No navegador é só um stub:
// o mesmo código roda nos dois lugares, mudando só o destino do arquivo exportado.
// ⚠️ NÃO importar de ./exporter (nem de qualquer módulo do motor de edição) aqui:
// isso criava um ciclo (desktop → exporter → render → settings → desktop) que
// estourava "Cannot access 'desktop' before initialization" no boot do app.
"use client";
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.desktop = void 0;
exports.isDesktopBuild = isDesktopBuild;
exports.askExportDestination = askExportDestination;
exports.deliverExport = deliverExport;
exports.desktop = typeof window !== "undefined" ? (window.galaxyDesktop ?? undefined) : undefined;
function isDesktopBuild() {
    return !!exports.desktop;
}
/**
 * Pergunta ANTES de exportar onde o arquivo vai ser salvo (app de desktop).
 * Devolve { dest: "desktop", path } com o caminho escolhido, { dest: "desktop",
 * canceled: true } se a pessoa fechou o diálogo, ou { dest: "web" } no navegador.
 * Perguntar antes evita renderizar um vídeo inteiro à toa.
 */
async function askExportDestination(filename) {
    if (!exports.desktop)
        return { dest: "web" };
    if (exports.desktop.askExportPath) {
        const path = await exports.desktop.askExportPath(filename);
        if (!path)
            return { dest: "desktop", canceled: true };
        return { dest: "desktop", path };
    }
    // app antigo (pré-v7.3): sem diálogo — cai no destino padrão
    return { dest: "desktop", path: "" };
}
/**
 * Entrega o vídeo exportado: no desktop grava no caminho escolhido no início
 * (ou na pasta própria, num app antigo); no navegador baixa como sempre.
 * Devolve o caminho salvo (desktop) ou null (navegador).
 */
/** Download no navegador — cópia local da utilidade (quebrava o ciclo de imports). */
function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const el = document.createElement("a");
    el.href = url;
    el.download = filename;
    document.body.appendChild(el);
    el.click();
    el.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}
async function deliverExport(blob, filename, chosenPath) {
    if (exports.desktop) {
        if (chosenPath && exports.desktop.saveExportAt) {
            const saved = await exports.desktop.saveExportAt(chosenPath, await blob.arrayBuffer());
            exports.desktop.showInFolder(saved);
            return saved;
        }
        const ext = filename.split(".").pop() ?? "mp4";
        const path = await exports.desktop.saveExport(await blob.arrayBuffer(), ext);
        exports.desktop.showInFolder(path);
        return path;
    }
    downloadBlob(blob, filename);
    return null;
}
