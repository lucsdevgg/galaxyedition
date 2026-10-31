// GalaxyCut — ponte entre o editor (página) e o app de desktop.
// Exposto com segurança via contextBridge (nada de nodeIntegration).
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("galaxyDesktop", {
  isDesktop: true,
  /** v7.3: pergunta ONDE salvar (diálogo nativo) — caminho escolhido ou null */
  askExportPath: (name) => ipcRenderer.invoke("export:askpath", name),
  /** v7.3: grava no caminho escolhido (gravação atômica) */
  saveExportAt: (filePath, arrayBuffer) => ipcRenderer.invoke("export:saveat", filePath, arrayBuffer),
  /** legado: salva o vídeo exportado na pasta própria (Vídeos/GalaxyCut) com nomeação única */
  saveExport: (arrayBuffer, ext) => ipcRenderer.invoke("save-export", arrayBuffer, ext),
  /** pergunta ao processo principal se tem versão nova no GitHub */
  checkUpdates: () => ipcRenderer.invoke("check-updates"),
  /** v7.1: baixa a atualização (se ainda não baixou) */
  downloadUpdate: () => ipcRenderer.invoke("update:download"),
  /** v7.1: instala a atualização baixada — o app reinicia sozinho */
  installUpdate: () => ipcRenderer.invoke("update:install"),
  openExternal: (url) => ipcRenderer.invoke("open-external", url),
  showInFolder: (p) => ipcRenderer.invoke("show-in-folder", p),
  /** o main avisa quando achar atualização (boot + a cada 6h) */
  onUpdateAvailable: (cb) => {
    const handler = (_ev, info) => cb(info);
    ipcRenderer.on("update-available", handler);
    return () => ipcRenderer.removeListener("update-available", handler);
  },
  /** fluxo automático da INICIALIZAÇÃO começou: o main já está baixando —
   *  o renderer abre o overlay de progresso (evento "startup-update") */
  onStartupUpdate: (cb) => {
    const handler = (_ev, info) => cb(info);
    ipcRenderer.on("startup-update", handler);
    return () => ipcRenderer.removeListener("startup-update", handler);
  },
  /** o download automático da inicialização falhou — o renderer fecha o overlay */
  onStartupUpdateFailed: (cb) => {
    const handler = () => cb();
    ipcRenderer.on("startup-update-failed", handler);
    return () => ipcRenderer.removeListener("startup-update-failed", handler);
  },
  /** progresso do download da atualização (0..1) */
  onUpdateProgress: (cb) => {
    const handler = (_ev, info) => cb(info);
    ipcRenderer.on("update-progress", handler);
    return () => ipcRenderer.removeListener("update-progress", handler);
  },
  /** a atualização terminou de baixar — pode instalar */
  onUpdateReady: (cb) => {
    const handler = (_ev, info) => cb(info);
    ipcRenderer.on("update-ready", handler);
    return () => ipcRenderer.removeListener("update-ready", handler);
  },
  // ---- projetos em disco (pasta dedicada por edição + autosave) ----
  /** cria/retorna a pasta do projeto + ids de mídia já salvos nela */
  projectPrepare: (id, name) => ipcRenderer.invoke("project:prepare", id, name),
  /** grava o snapshot (e as mídias novas) em projeto.json/autosave.json */
  projectSave: (payload) => ipcRenderer.invoke("project:save", payload),
  /** lista as edições salvas em disco (pra recuperar na abertura) */
  projectList: () => ipcRenderer.invoke("project:list"),
  /** lê a edição do disco (snapshot mais fresco + arquivos de mídia) */
  projectLoad: (id) => ipcRenderer.invoke("project:load", id),
  /** apaga a pasta da edição */
  projectDelete: (id) => ipcRenderer.invoke("project:delete", id),
  /** abre a pasta dos projetos no gerenciador de arquivos */
  openProjectsFolder: () => ipcRenderer.invoke("open-projects-folder"),
  // ---- [t78] MÍDIA DURÁVEL DO HARNESS (a biblioteca que renasce) ----
  // O ensure copia pro media/ do projeto (sourcePath barato OU bytes do blob
  // — o renderer decide; o teto honesto de 512MB vive na lib do renderer) e é
  // IDEMPOTENTE por durableId. O read é GUARDADO no main (só media/ de
  // projeto, peneira de extensão) — é a porta do restore recriar objectURLs.
  /** copia a mídia pro media/ do projeto → {ok, localPath, cached} | {ok:false, error} */
  ensureMedia: (opts) => ipcRenderer.invoke("project:ensure-media", opts || {}),
  /** lê UM arquivo durável do media/ do projeto → {ok, name, ext, size, bytes} | {ok:false, error} */
  readMediaFile: (opts) => ipcRenderer.invoke("project:read-media", opts || {}),
  // ---- configurações em disco (persistência garantida) ----
  settingsLoad: () => ipcRenderer.invoke("settings:load"),
  settingsSave: (data) => ipcRenderer.invoke("settings:save", data),

  // ---- v1.4.3: agente de verdade no desktop ----
  /** executa um comando local com whitelist de binários (ffmpeg/ffprobe/ytgrap/ollama/node/python3/whisper) */
  runCommand: (cmd, args, opts) => ipcRenderer.invoke("shell:run", cmd, args, opts || {}),
  /** abre o diálogo nativo de seleção de mídias (o agente importa arquivos do PC) */
  pickMediaFiles: () => ipcRenderer.invoke("dialog:pick-media"),
  /** [t55] diálogo nativo de SAVE de skill (.galaxycut-skill) — devolve caminho ou cancelado */
  saveSkillFile: (defaultName, text) => ipcRenderer.invoke("dialog:save-skill", defaultName, text),
  /** fetch sem restrições de CORS (para Ollama e provedores localhost) */
  netFetch: (url, options) => ipcRenderer.invoke("net:fetch", url, options || {}),

  // ---- [t60] PASTA DO AGENTE — UMA pasta do dono, por concessão explícita ----
  // O renderer NUNCA envia caminho absoluto: a concessão nasce do diálogo
  // nativo (pasta:grant) e toda leitura/escrita é relativa a ela (d2/d5/d8).
  /** abre o diálogo nativo de PASTA (openDirectory) — a concessão do dono */
  grantPasta: () => ipcRenderer.invoke("pasta:grant"),
  /** estado vivo da concessão (sem disco: {granted, path}) */
  pastaStatus: () => ipcRenderer.invoke("pasta:status"),
  /** varre a concessão (≤4 níveis, ≤2000 mídias) — nomes de mídia + contagem de ignorados */
  listPasta: () => ipcRenderer.invoke("pasta:list"),
  /** lê UM arquivo de mídia da concessão (relPath) → bytes pro probe real no renderer */
  readPastaMedia: (relPath) => ipcRenderer.invoke("pasta:read-media", relPath),
  /** grava em <pasta>/galaxycut/[sub/] — destino existente sem confirm devolve needsConfirm (d3) */
  writePasta: (opts) => ipcRenderer.invoke("pasta:write", opts || {}),
  /** revoga a concessão (idempotente) */
  revokePasta: () => ipcRenderer.invoke("pasta:revoke"),

  // ---- [t68/d2] BUSCA-FORA — o NÍVEL a mais da concessão (UX da concessão) ----
  // Raízes ESCOLHIDAS pelo dono no diálogo nativo multi-seleção; leitura de
  // MÍDIA por nome SOMENTE (a peneira é a MESMA do t60); revogável no clique.
  /** abre o diálogo nativo MULTI-pasta de raízes de busca → {granted, roots} */
  grantPastaSearchOutside: () => ipcRenderer.invoke("pasta:grant-search-outside"),
  /** desliga a busca-fora (as raízes morrem da memória do main) */
  revokePastaSearchOutside: () => ipcRenderer.invoke("pasta:revoke-search-outside"),
  /** procura mídia por NOME (substring case-insensitive) nas raízes autorizadas */
  searchPastaOutside: (query) => ipcRenderer.invoke("pasta:search-outside", query),
  /** lê UM arquivo de mídia DENTRO das raízes (guardado + peneira d5) → bytes pro probe real */
  readOutsideMedia: (absPath) => ipcRenderer.invoke("pasta:read-outside-media", absPath),

  // ---- [t64] OS OLHOS DO AGENTE — captura de frame do FONTE (READ-ONLY) ----
  // O renderer resolve o alvo (lib eyes: address do relatório t56 | clip_id |
  // track_index) e manda SÓ o caminho em disco + t_fonte + width: o DECODE,
  // o cache e o rate-limit vivem no main (uma fronteira pros dois cérebros).
  /** captura o frame do fonte em t_fonte → {ok, frame:{base64, mime, width, height, size_bytes, cached}} | {ok:false, error} */
  captureFrame: (opts) => ipcRenderer.invoke("timeline:capture-frame", opts || {}),

  // ---- [t28-c] MODO PONTE — transporte no main, EXECUÇÃO no renderer ----
  /** pede ao main para pollar o relay (o renderer mantém o pareamento/token) */
  ponteHostStart: (cfg) => ipcRenderer.invoke("ponte:host-start", cfg),
  /** para o transporte main-side (parada graciosa: o comando em curso termina) */
  ponteHostStop: () => ipcRenderer.invoke("ponte:host-stop"),
  /** estado vivo do transporte no main (running/halted/polls/dispatched/link) */
  ponteHostStatus: () => ipcRenderer.invoke("ponte:host-status"),
  /** o main encaminha comandos externos — o renderer executa via bridge/toolExecutor */
  onPonteCommand: (cb) => {
    const handler = (_ev, cmd) => cb(cmd);
    ipcRenderer.on("ponte:command", handler);
    return () => ipcRenderer.removeListener("ponte:command", handler);
  },
  /** snapshots do link empurrados pelo main (status/cursor/cadência/fresh) */
  onPonteLink: (cb) => {
    const handler = (_ev, snap) => cb(snap);
    ipcRenderer.on("ponte:link", handler);
    return () => ipcRenderer.removeListener("ponte:link", handler);
  },
  /** resposta do renderer ao comando encaminhado (payload §13 do bridge) */
  ponteResult: (payload) => ipcRenderer.invoke("ponte:result", payload),
  /** linha de auditoria JÁ FORMATADA (ponteAuditLine — token sem campo) → JSONL em userData */
  ponteAudit: (line) => ipcRenderer.invoke("ponte:audit", line),
});
