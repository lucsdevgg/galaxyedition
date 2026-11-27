// GalaxyCut AI — processo principal do app de desktop (Electron).
"use strict";

const { app, BrowserWindow, ipcMain, shell, dialog, Menu, session } = require("electron");
const http = require("node:http");
const os = require("node:os");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
// [t93] as duas libs puras do 1.7.14 (prováveis em Node, sem Electron):
// a escada de boot (degrau certo, um relaunch só) e a rotação de log.
const escada = require("./escada.js");
const logRotate = require("./logRotate.js");

// Compatibilidade Linux (Ubuntu 22.04/24.04 AppArmor e Sandbox sem privilégios)
if (process.platform === "linux") {
  app.commandLine.appendSwitch("no-sandbox");
  app.commandLine.appendSwitch("disable-gpu-sandbox");
  // [v1.7.7/campo] WAYLAND sem mistério: o hint=auto deixa o Electron escolher
  // o backend certo (Wayland nativo quando existe, X11 como fallback) — cura a
  // janela-que-não-abre em desktops Wayland puros (GNOME 44+/Kiosk Ubuntu 24.04).
  app.commandLine.appendSwitch("ozone-platform-hint", "auto");
}

// ---------- [v1.7.7/campo] BOOT-LOG: a primeira linha de TODAS ----------
// O dono relatou "o AppImage não abre" sem NENHUM rastro pra diagnosticar.
// Cura de método: toda etapa do boot vira uma linha em logs/boot.log ANTES
// de qualquer coisa que possa falhar (o log funciona mesmo se o app morrer
// no meio — cada linha é flushada na hora). Se não abrir de novo, o arquivo
// conta a história completa: ~/.config/galaxycut-ai/logs/boot.log (o dir real
// do Electron é o "name" do package — minúsculo; getPath("userData") manda)
let bootLogFile = null;
function bootLog(event, detail) {
  const line = `[${new Date().toISOString()}] ${event}${detail ? ` :: ${detail}` : ""}\n`;
  try { process.stdout.write(`[boot] ${line}`); } catch { /* noop */ }
  try {
    if (!bootLogFile) {
      const { app: a } = require("electron");
      const dir = path.join(a.getPath("userData"), "logs");
      fs.mkdirSync(dir, { recursive: true });
      bootLogFile = path.join(dir, "boot.log");
      // boot.log novo por execução — a última execução é a história inteira
      fs.writeFileSync(bootLogFile, `=== GalaxyCut AI boot ===\n`);
    }
    fs.appendFileSync(bootLogFile, line);
  } catch { /* o boot-log NUNCA derruba o boot */ }
}
bootLog("main.js carregado", `v${require("./package.json").version} electron ${process.versions.electron}`);
bootLog("argv", process.argv.slice(1).join(" "));

// ---------- [v1.7.8/campo] A ESCADA DE BOOT — o app que SEMPRE abre ----------
// O campo provou (02-03/11): existem máquinas onde o renderer morre em loop
// (driver de GPU recalcitrante, /dev/shm bloqueado, zygote em namespace
// restrito — este último REPRODUZIDO e CURADO na sandbox do líder com
// --no-zygote) e as curas avulsas da v1.7.7 não bastam. A escada é
// determinística e PERSISTENTE: cada degrau desliga mais uma camada até a
// janela abrir. O nível mora em userData/boot-escada.json e sobrevive a
// relaunch e update:
//   L0 — normal
//   L1 — --disable-gpu                    (GPU fora: rasterização por software)
//   L2 — L1 + --disable-dev-shm-usage     (/dev/shm hostil → memória em /tmp)
//   L3 — L2 + --no-zygote                 (zygote em ambiente restrito)
//   L4 — L3 + --ozone-platform=x11        (Wayland recalcitrante → X11 forçado)
// O degrau sobe quando o renderer insiste em morrer/ficar cinza; NUNCA desce
// sozinho (estabilidade do dono > estética). No nível máximo o app mostra
// diálogo nativo com o caminho do boot.log e SEGUE tentando no L4.
const RENDER_CACHE_DIRS = [
  "GPUCache",
  "Code Cache",
  "ShaderCache",
  "GrShaderCache",
  "DawnGraphiteCache",
  "DawnWebGPUCache",
];

const BOOT_ESCADA_PATH = () => path.join(app.getPath("userData"), "boot-escada.json");
function readEscada() {
  try { return JSON.parse(fs.readFileSync(BOOT_ESCADA_PATH(), "utf8")); } catch { return { level: 0 }; }
}
function escadaLevel() { return Math.max(0, Math.min(4, Number(readEscada().level) || 0)); }
/**
 * [t93] O GRAU QUE DEU CERTO NESTA MÁQUINA. MEDIDO: quando o renderer
 * morre no degrau 0, o processo principal TRAVA antes do watchdog — o event
 * loop para, o timer não dispara e a escalada automática não acontece
 * (ninguém escuta o app pedir socorro). A escada que se auto-ajusta não
 * existe nesse caminho. O que FUNCIONA é o app lembrar: quando a página
 * pinta, o grau que pintou é gravado, e o próximo boot começa nele.
 */
function escadaFuncionou() { return Math.max(0, Math.min(4, Number(readEscada().workedLevel) || 0)); }
function escadaGrauEfetivo() { return escada.grauEfetivo(escadaLevel(), escadaFuncionou()); }
function writeEscada(level, causa, workedLevel) {
  try {
    fs.mkdirSync(path.dirname(BOOT_ESCADA_PATH()), { recursive: true });
    const estado = { level, causa, ts: Date.now() };
    // o grau que pintou NUNCA se perde (o próximo boot começa nele)
    const anterior = escadaFuncionou();
    if (workedLevel !== undefined) estado.workedLevel = workedLevel;
    else if (anterior) estado.workedLevel = anterior;
    fs.writeFileSync(BOOT_ESCADA_PATH(), JSON.stringify(estado, null, 2));
  } catch { /* a escada nunca derruba o boot */ }
}

/** Aplica os switches do degrau atual — CHAMADO NO TOPO, antes do app ready. */
function applyEscadaSwitches() {
  // [t93] o grau efetivo é o MAIOR entre o pedido e o que já pintou aqui
  const lvl = escadaGrauEfetivo();
  let shmBloqueado = false;
  if (process.platform === "linux") {
    // /dev/shm hostil é causa comum de renderer-morto-em-loop (containers,
    // WSL, kiosks): detetado aqui, cura no degrau 2 antecipado.
    try { fs.accessSync("/dev/shm", fs.constants.W_OK | fs.constants.X_OK); } catch { shmBloqueado = true; }
    for (const sw of escada.switchesDoDegrau(lvl)) {
      if (sw === "ozone-platform=x11") {
        app.commandLine.appendSwitch("ozone-platform", "x11");
        app.commandLine.removeSwitch("ozone-platform-hint"); // hint e plataforma explícita não convivem
      } else {
        app.commandLine.appendSwitch(sw);
      }
    }
    if (shmBloqueado && lvl < 2) app.commandLine.appendSwitch("disable-dev-shm-usage");
  }
  return { lvl, shmBloqueado };
}
const BOOT_ESCADA = applyEscadaSwitches();
// [t93] o /tmp recebe a limpeza das extrações VELHAS (a do relaunch fica).
limparExtracoesVelhas();
bootLog(
  "escada",
  `nível ${BOOT_ESCADA.lvl}${BOOT_ESCADA.shmBloqueado ? " + /dev/shm hostil (dev-shm-usage off antecipado)" : ""}`,
);

// ---------- [v1.7.8/campo] TELEMETRIA DE BOOT — o líder vê o boot de longe ----------
// Cada marco (e cada tropeço) vira um beacon pequeno no relay da casa
// (POST /api/ponte/boot, chave dedicada de ESCRITA). Se o app do dono não
// abrir, o boot.log inteiro chega no relay sozinho — sem pedir NADA pra ele.
// Rede caída/negada NUNCA derruba o boot: beacon é best-effort com timeout.
const BOOT_BEACON_URL = "https://ponte-galaxycut.vercel.app/api/ponte/boot";
const BOOT_BEACON_KEY = "gcbk_34b4592c0416c4807f612ea2da1dbfc6a7f7";
const BOOT_T0 = Date.now();
const APP_VERSION_EMBUTIDA = require("./package.json").version;
let beaconCount = 0;

function readBootLogTail(n) {
  try {
    const t = fs.readFileSync(path.join(app.getPath("userData"), "logs", "boot.log"), "utf8");
    return t.slice(-n);
  } catch { return ""; }
}

function sendBootBeacon(outcome, extra) {
  beaconCount += 1;
  if (beaconCount > 12) return; // teto anti-spam por sessão
  let body;
  try {
    body = JSON.stringify({
      outcome,
      version: APP_VERSION_EMBUTIDA,
      platform: process.platform,
      arch: process.arch,
      osRelease: os.release(),
      hostname: os.hostname(),
      escada: escadaLevel(),
      mode: process.env.APPIMAGE ? "appimage" : (process.env.APPDIR ? "appdir-extraido" : "binario"),
      display: process.env.XDG_SESSION_TYPE || process.env.DISPLAY || process.env.WAYLAND_DISPLAY || "sem-display",
      argv: process.argv.slice(1).join(" ").slice(0, 300),
      bootMs: Date.now() - BOOT_T0,
      extra: extra || null,
      bootLog: readBootLogTail(2500),
    });
  } catch { return; }
  if (body.length > 12000) {
    try {
      body = JSON.stringify({
        outcome, version: APP_VERSION_EMBUTIDA, platform: process.platform, arch: process.arch,
        osRelease: os.release(), hostname: os.hostname(), escada: escadaLevel(),
        mode: process.env.APPIMAGE ? "appimage" : "binario", bootMs: Date.now() - BOOT_T0,
        extra: { truncado: true, ...(extra && typeof extra === "object" ? extra : {}) },
        bootLog: readBootLogTail(1200),
      });
    } catch { return; }
  }
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    fetch(BOOT_BEACON_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-beacon-key": BOOT_BEACON_KEY },
      body,
      signal: ctl.signal,
    }).catch(() => undefined).finally(() => clearTimeout(t));
  } catch { /* telemetria nunca derruba o boot */ }
}

/** Sobe um degrau, limpa caches de renderização e relança. */
function escalarERelancar(causa) {
  // [t93] MEDIDO: L1 e L2 sozinhos NÃO resolvem (o renderer morre do mesmo
  // jeito) — o degrau que funciona é o L3 (no-zygote). A escada subia UM
  // degrau por morte: três relaunches, três crashes na cara do dono. Agora
  // ela vai DIRETO ao degrau que a causa exige (um relaunch só).
  const novo = escada.proximoDegrau(escadaLevel(), escada.degrauMinimoPara(causa));
  writeEscada(novo, causa);
  bootLog("escada-sobe", `${causa} → nível ${novo} · caches de renderização limpos · relaunch`);
  sendBootBeacon("escada-escalou", { causa, nivel: novo });
  for (const dir of RENDER_CACHE_DIRS) {
    try { fs.rmSync(path.join(app.getPath("userData"), dir), { recursive: true, force: true }); } catch { /* noop */ }
  }
  let ok = false;
  // [t93] MEDIDO: o relaunch tinha uma CORRIDA com o runtime do AppImage — o
  // runtime extrai para /tmp/appimage_extracted_<hash> e, ao sair, APAGA essa
  // pasta; a nova instância extraía no MESMO caminho e ficava sem arquivos
  // (o app morreva logo depois de subir). Agora o relaunch roda o binário de
  // onde ele JÁ está (dentro da extração), sem passar pelo runtime: sem
  // extração, sem limpeza, sem corrida.
  const dentroDaExtracao = /\/appimage_extracted_[^/]+\//.test(process.execPath);
  try {
    ok = dentroDaExtracao
      ? app.relaunch({ execPath: process.execPath, args: process.argv.slice(1) })
      : app.relaunch();
  } catch { /* noop */ }
  // delay curto: dá tempo do beacon sair antes do exit
  setTimeout(() => app.exit(ok ? 0 : 1), 800);
}

/**
 * [t93] HIGIENE DO /tmp — o relaunch agora roda de dentro da extração (ela
 * fica viva até o fim da sessão). As extrações VELHAS de outras sessões são
 * removidas no boot: sem lixo de 270 MB por boot.
 */
function limparExtracoesVelhas() {
  try {
    if (process.platform !== "linux") return;
    const base = "/tmp";
    const agora = Date.now();
    const atual = path.basename(path.dirname(path.dirname(process.execPath)));
    for (const nome of fs.readdirSync(base)) {
      if (!nome.startsWith("appimage_extracted_")) continue;
      if (nome === atual) continue;
      const dir = path.join(base, nome);
      try {
        const st = fs.statSync(dir);
        // só remove o que está parado há mais de 6h (pode ser outra sessão viva)
        if (agora - st.mtimeMs > 6 * 60 * 60 * 1000) {
          fs.rmSync(dir, { recursive: true, force: true });
          bootLog("tmp-limpo", `extração antiga removida: ${nome}`);
        }
      } catch { /* já foi embora */ }
    }
  } catch { /* limpeza nunca derruba o boot */ }
}

/** Nível máximo atingido: diálogo NATIVO (funciona até com renderer morto). */
function mostrarDialogoNivelMaximo(causa) {
  sendBootBeacon("nivel-maximo", { causa });
  try {
    dialog.showErrorBox(
      "GalaxyCut AI não conseguiu abrir a janela",
      "Tentei 4 modos de compatibilidade e a janela ainda não apareceu.\n\n" +
        "O histórico completo do boot está em:\n" +
        path.join(app.getPath("userData"), "logs", "boot.log") +
        "\n\nManda esse arquivo pro agente Z que ele cura o seu caso específico.\n" +
        "Se nem janela/dialogo aparecer, baixa o instalador .sh da release — ele não depende de FUSE.",
    );
  } catch { /* noop */ }
}

// [v1.7.8/campo] FALLBACK DE GPU (absorvido pela escada): GPU morto 2×
// persiste o degrau 1 e relança. A flag avulsa .gpu-safe-mode da v1.7.7 é
// removida no app-ready (higiene — a escada é a verdade única agora).
let gpuCrashCount = 0;
app.on("child-process-gone", (_e, details) => {
  if (details?.type === "GPU Process") {
    gpuCrashCount += 1;
    bootLog("gpu-process-gone", `crash #${gpuCrashCount} (reason: ${details?.reason})`);
    if (gpuCrashCount >= 2 && escadaLevel() < 1) {
      writeEscada(1, "gpu-crash-2x");
      bootLog("gpu-safe-relaunch", "GPU caiu 2× — degrau 1 (disable-gpu) persistido + relaunch");
      sendBootBeacon("escada-escalou", { causa: "gpu-crash-2x", nivel: 1 });
      for (const dir of RENDER_CACHE_DIRS) {
        try { fs.rmSync(path.join(app.getPath("userData"), dir), { recursive: true, force: true }); } catch { /* noop */ }
      }
      let ok = false;
      try { ok = app.relaunch(); } catch { /* noop */ }
      setTimeout(() => app.exit(ok ? 0 : 1), 800);
    }
  }
});

// o primeiro beacon sai LOGO no início: mesmo que TUDO morra em seguida,
// o líder já sabe que o binário subiu nesta máquina
sendBootBeacon("boot-start");

// ---------- sistema de log seguro ----------
let logFile = null;
function getLogFile() {
  if (!logFile) {
    try {
      const userData = app.getPath("userData");
      const logDir = path.join(userData, "logs");
      fs.mkdirSync(logDir, { recursive: true });
      logFile = path.join(logDir, "main.log");
    } catch {
      return null;
    }
  }
  return logFile;
}

function log(...args) {
  const line = `[${new Date().toISOString()}] ${args.join(" ")}\n`;
  try {
    process.stdout.write(line);
  } catch {
    /* noop */
  }
  const f = getLogFile();
  if (f) {
    // [t93] o main.log chegou a 68 MB sem teto — gira antes de estourar.
    try { logRotate.rotacionarSeGrande(f); } catch { /* noop */ }
    fs.appendFile(f, line, () => undefined);
  }
}

// ---------- [t61/bug3] guards de processo do main ----------
// Rejeição não-tratada ou exceção fora de contrato NO MAIN não podem matar o
// app do dono em silêncio (dogfood: app fechado na mão sem explicação). A
// regra da casa: registrar em JSONL dedicado (logs/runtime-guards.log, texto
// puro fácil de anexar) e MANTER O PROCESSO VIVO — o guard NUNCA encadeia
// erro novo. Electron aguenta, mas sem guard o log não conta a história.
function runtimeGuardLog(event, data) {
  try {
    const logDir = path.join(app.getPath("userData"), "logs");
    fs.mkdirSync(logDir, { recursive: true });
    const line = JSON.stringify({ ts: new Date().toISOString(), event, ...data }) + "\n";
    // [t93] o log de guards chegou a 1,3 GB por append sem teto — agora gira
    // (uma geração antiga guardada) e ninguém perde a cabeça do dono.
    logRotate.appendComTeto(path.join(logDir, "runtime-guards.log"), line);
  } catch {
    /* telemetria nunca derruba o app */
  }
}
process.on("unhandledRejection", (reason) => {
  const message = reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason);
  runtimeGuardLog("unhandled-rejection", { message });
  log(`[guard] unhandledRejection capturada (app segue vivo): ${message}`);
});
process.on("uncaughtException", (err) => {
  runtimeGuardLog("uncaught-exception", { name: err?.name, message: err?.message, stack: String(err?.stack || "").slice(0, 4000) });
  log(`[guard] uncaughtException capturada (app segue vivo): ${err?.name}: ${err?.message}`);
});

// ---------- telemetria do fluxo de update (t58, bug 1 do dogfood v1.5.6) ----------
// JSONL dedicado (logs/update-flow.log): cada evento do fluxo com timestamp e
// dados estruturados — telemetria local de campo (o arquivo é texto puro, fácil
// de anexar num relato). Telemetria NUNCA derruba o fluxo: qualquer erro aqui é
// engolido silenciosamente.
function updateFlowLog(event, data) {
  try {
    const logDir = path.join(app.getPath("userData"), "logs");
    fs.mkdirSync(logDir, { recursive: true });
    const line =
      JSON.stringify(
        Object.assign({ t: new Date().toISOString(), ev: event, running: APP_VERSION }, data || {})
      ) + "\n";
    logRotate.appendComTeto(path.join(logDir, "update-flow.log"), line);
  } catch {
    /* noop */
  }
  log("[update-flow]", event, data ? JSON.stringify(data) : "");
}

// marcos de download pra telemetria (o evento download-progress chega a cada
// poucos ms — registrar TODOS incharia o log; registramos só saltos de 10%)
let lastProgressMilestone = -1;
function progressMilestone(pct) {
  const step = Math.floor(pct * 10);
  if (step > lastProgressMilestone) {
    lastProgressMilestone = step;
    updateFlowLog("download-progress", { pct: Math.round(pct * 100) });
  }
}

// v7.1: auto-update
let autoUpdater = null;
try {
  autoUpdater = require("electron-updater").autoUpdater;
  if (autoUpdater) {
    autoUpdater.autoDownload = false; // o download é controlado por nós (startup = automático)
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.logger = {
      info: (...args) => log("[updater:info]", ...args),
      warn: (...args) => log("[updater:warn]", ...args),
      error: (...args) => log("[updater:error]", ...args),
    };
  }
} catch (e) {
  log("electron-updater indisponível (dev/fallback):", String(e));
}

// Repo PÚBLICO de releases: o código-fonte fica no repo privado galaxycut-ai,
// mas o auto-updater do Electron só enxerga releases anônimas em repo público.
// Toda release nova precisa subir aqui (AppImage + latest-linux.yml).
const RELEASES_REPO = "lucasgabrieldevgg/galaxycut-ai-releases";
const UPDATE_FEED = `https://github.com/${RELEASES_REPO}/releases/latest/download/latest-linux.yml`;
const GITHUB_RELEASES = `https://github.com/${RELEASES_REPO}/releases`;

function getUserDataDir() {
  return app.getPath("userData");
}

/** Pasta de vídeos própria do GalaxyCut AI */
function exportDir() {
  const base = path.join(app.getPath("videos"), "GalaxyCut");
  fs.mkdirSync(base, { recursive: true });
  return base;
}

function exportName(ext) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const ts = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
  return `GalaxyCut_${ts}.${ext}`;
}

// ---------- limpeza de lixo de versões anteriores ----------
async function cleanupOldVersions() {
  const targets = [];
  try {
    const userData = getUserDataDir();
    for (const f of await fsp.readdir(userData)) {
      if (/\.(tmp|part|download)$/i.test(f)) {
        const full = path.join(userData, f);
        const st = await fsp.stat(full).catch(() => null);
        if (st?.isFile()) targets.push(full);
      }
    }
  } catch {
    /* noop */
  }

  try {
    const dir = exportDir();
    for (const f of await fsp.readdir(dir)) {
      if (/^(tmp-|GalaxyCut_tmp_)/i.test(f) || /\.(part|crdownload)$/i.test(f)) {
        const full = path.join(dir, f);
        const st = await fsp.stat(full).catch(() => null);
        if (st?.isFile() && Date.now() - st.mtimeMs > 24 * 3600 * 1000) targets.push(full);
      }
    }
  } catch {
    /* pasta ainda não existe */
  }

  try {
    const userData = getUserDataDir();
    const logDir = path.join(userData, "logs");
    for (const f of await fsp.readdir(logDir)) {
      if (!f.endsWith(".log")) continue;
      const full = path.join(logDir, f);
      const st = await fsp.stat(full).catch(() => null);
      if (st?.isFile() && Date.now() - st.mtimeMs > 30 * 24 * 3600 * 1000) targets.push(full);
    }
  } catch {
    /* noop */
  }

  let removed = 0;
  for (const t of targets) {
    try {
      await fsp.unlink(t);
      removed++;
      log("limpeza:", path.basename(t));
    } catch {
      /* já foi */
    }
  }
  if (removed) log(`limpeza automática: ${removed} arquivo(s) obsoleto(s) removido(s)`);
  return removed;
}

// ---------- servidor local do editor ----------
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
};

function startServer(root) {
  const server = http.createServer((req, res) => {
    try {
      let urlPath = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
      if (urlPath.endsWith("/")) urlPath += "index.html";
      let file = path.normalize(path.join(root, urlPath));
      if (!file.startsWith(root)) {
        res.writeHead(403);
        return res.end("forbidden");
      }
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        file = path.join(root, "index.html");
      }
      const ext = path.extname(file).toLowerCase();
      const stream = fs.createReadStream(file);
      // [t94] CACHE DE VERDADE no servidor local: MEDIDO (22/11) — o renderer
      // re-baixava os ~30 chunks a CADA abertura ("no-cache" em tudo). Os
      // assets do Next têm hash no nome (conteúdo imutável) → podem ser
      // cacheados para sempre; o HTML precisa revalidar; as fontes são
      // versionadas por conteúdo com prazo longo.
      const cabecalhosCache = urlPath.startsWith("/_next/static/")
        ? "public, max-age=31536000, immutable"
        : urlPath.startsWith("/fonts/")
          ? "public, max-age=604800"
          : "no-cache";
      res.writeHead(200, {
        "Content-Type": MIME[ext] ?? "application/octet-stream",
        "Cache-Control": cabecalhosCache,
        // v7.1: cross-origin isolation destrava SharedArrayBuffer → o modelo de
        // IA (Whisper/WASM) usa TODOS os núcleos do PC — legendas bem mais rápidas
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "credentialless",
      });
      stream.pipe(res);
      stream.on("error", () => {
        if (!res.headersSent) res.writeHead(404);
        res.end("not found");
      });
    } catch {
      res.writeHead(500);
      res.end("error");
    }
  });
  return new Promise((resolve) => {
    // Porta determinística 39871: mantém a mesma origem e preserva localStorage/IndexedDB
    const tryPort = (port) => {
      server.listen(port, "127.0.0.1", () => resolve(server));
      server.once("error", (err) => {
        if (err.code === "EADDRINUSE" && port < 39885) {
          tryPort(port + 1);
        } else {
          server.listen(0, "127.0.0.1", () => resolve(server));
        }
      });
    };
    tryPort(39871);
  });
}

// ---------- atualizações ----------
let APP_VERSION = "1.0.0";

async function fetchJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "GalaxyCut-Desktop" } });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function cmpVersions(a, b) {
  const pa = String(a).split(".").map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

async function checkUpdates() {
  if (autoUpdater) {
    try {
      const r = await autoUpdater.checkForUpdates();
      if (r?.updateInfo?.version && cmpVersions(r.updateInfo.version, APP_VERSION) > 0) {
        return {
          hasUpdate: true,
          version: r.updateInfo.version,
          notes: Array.isArray(r.updateInfo.releaseNotes) ? r.updateInfo.releaseNotes.map(n => typeof n === 'string' ? n : n.note || '') : [],
          url: GITHUB_RELEASES,
        };
      }
      if (r?.updateInfo?.version) {
        return { hasUpdate: false, version: APP_VERSION };
      }
    } catch (e) {
      log("autoUpdater.checkForUpdates (fallback seguro):", e.message || String(e));
    }
  }

  // Fallback 1: GitHub API latest release
  try {
    const ghRelease = await fetchJson(`https://api.github.com/repos/${RELEASES_REPO}/releases/latest`);
    if (ghRelease && ghRelease.tag_name) {
      const v = ghRelease.tag_name.replace(/^v/, '');
      if (cmpVersions(v, APP_VERSION) > 0) {
        return {
          hasUpdate: true,
          version: v,
          notes: ghRelease.body ? ghRelease.body.split('\n').filter(Boolean) : [],
          url: ghRelease.html_url || GITHUB_RELEASES,
        };
      }
    }
  } catch {
    /* fallback silencioso */
  }

  // Fallback 2: feed latest.json
  try {
    const feed = await fetchJson(UPDATE_FEED);
    if (feed && feed.version) {
      const has = cmpVersions(feed.version, APP_VERSION) > 0;
      return {
        hasUpdate: has,
        version: feed.version,
        notes: Array.isArray(feed.notes) ? feed.notes : [],
        url: feed.url || GITHUB_RELEASES,
      };
    }
  } catch {
    /* fallback silencioso */
  }

  return { hasUpdate: false, version: APP_VERSION };
}

// ---------- eventos do auto-update (baixa sozinho, instala quando o dono aceita) ----------
function wireAutoUpdater() {
  if (!autoUpdater) return;
  autoUpdater.on("checking-for-update", () => {
    log("autoUpdater: verificando se há nova versão...");
    updateFlowLog("checking-for-update");
  });
  autoUpdater.on("update-available", (info) => {
    log("autoUpdater: versão nova disponível:", info?.version);
    updateFlowLog("update-available", { version: info?.version });
  });
  autoUpdater.on("download-progress", (p) => {
    const pct = Math.max(0, Math.min(1, (p && p.percent) / 100 || 0));
    if (win && !win.isDestroyed()) {
      win.webContents.send("update-progress", {
        pct,
        transferred: p && p.transferred,
        total: p && p.total,
        bps: p && p.bytesPerSecond,
      });
    }
    progressMilestone(pct);
  });
  autoUpdater.on("update-downloaded", (info) => {
    log("autoUpdater: atualização baixada com sucesso:", info?.version);
    updateFlowLog("update-downloaded", { version: info?.version });
    if (win && !win.isDestroyed()) {
      win.webContents.send("update-ready", { version: info?.version });
    }
    // [t6/P0-a] Instalação NUNCA automática: só via invoke explícito "update:install"
    // (o quitAndInstall automático do startupFlow foi removido — sem consentimento,
    // sem instalação; mata D1/D5 do diagnóstico t2)
  });
  autoUpdater.on("error", (e) => {
    // Log silencioso e elegante: não assusta o usuário se estiver offline ou privado
    log("autoUpdater (status normal/offline):", e.message || String(e));
    updateFlowLog("updater-error", { message: e?.message || String(e) });
    // se o download automático da inicialização falhou, o renderer fecha o
    // overlay e a pessoa continua usando a versão atual normalmente
    if (startupFlow) {
      startupFlow = false;
      if (win && !win.isDestroyed()) win.webContents.send("startup-update-failed", {});
    }
  });
}

// ---------- atualização automática na inicialização ----------
// Fluxo (pedido do usuário): ao abrir o app → detecta atualização →
// baixa mostrando o % no overlay → instala e REINICIA o app sozinho.
let startupFlow = false;
let startupCheckDone = false;

async function startupAutoUpdate() {
  if (startupCheckDone || !autoUpdater) return;
  startupCheckDone = true;
  try {
    updateFlowLog("startup-check-begin");
    const u = await checkUpdates();
    if (!u?.hasUpdate || !win || win.isDestroyed()) {
      updateFlowLog("startup-check-end", { hasUpdate: Boolean(u?.hasUpdate) });
      return;
    }
    // [t6/P0-a] "Perguntar antes de baixar" (mata D1 do diagnóstico t2):
    // o boot NÃO baixa nem instala mais — só AVISA que existe versão nova.
    // Download/instalação só quando a UI invocar "update:download"/"update:install".
    // (Canal aditivo: renderer que ainda não trate "update-available" apenas
    // ignora — nada muda para quem não pediu.)
    log(`[startup] atualização v${u.version} disponível — aguardando decisão do usuário`);
    updateFlowLog("startup-update-available", { version: u.version });
    win.webContents.send("update-available", u);
  } catch (e) {
    log("[startup] checagem de atualização falhou:", e?.message || String(e));
    updateFlowLog("startup-check-failed", { message: e?.message || String(e) });
  }
}


// ---------- [t77] TELA CINZA PÓS-UPDATE: cold start + auto-cura ----------
// A palavra do dono (01/11): "quando ocorre atualização, o app reinicia de
// novo neh? mais ainda fica com tela cinza. o app meio que tem que abrir como
// se tivesse abrindo na nova versão mesmo". Causa-raiz: a origem é
// determinística (porta 39871 — mesmo localStorage entre versões), então os
// caches de RENDERIZAÇÃO do Chromium (GPU/Code Cache) da versão VELHA
// sobrevivem ao update e podem envenenar o renderer novo — e nenhum handler
// de renderer-morto existia: janela cinza pra sempre. A cura tem DOIS lados:
// (1) COLD START quando a versão muda (caches de renderização morrem ANTES
// da primeira janela — dados do usuário NUNCA são tocados: localStorage e
// IndexedDB vivem em outras pastas); (2) AUTO-CURA contínua (crash -> reload;
// persistindo -> resgate com relaunch limpo, com guarda anti-loop de 10 min).
// [v1.7.8] a lista RENDER_CACHE_DIRS agora mora no topo do arquivo, junto da escada.

function readLastRunVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(getUserDataDir(), "last-run.json"), "utf8")).version || null;
  } catch {
    return null; // primeira execução ou arquivo corrompido: sem cold start
  }
}

function writeLastRunVersion(v) {
  try {
    fs.mkdirSync(getUserDataDir(), { recursive: true });
    fs.writeFileSync(path.join(getUserDataDir(), "last-run.json"), JSON.stringify({ version: v, at: new Date().toISOString() }));
  } catch (e) {
    log("[t77] last-run write:", String(e));
  }
}

function coldStartIfVersionChanged() {
  const prev = readLastRunVersion();
  writeLastRunVersion(APP_VERSION); // sempre grava: o cold start é UMA vez por versão
  if (!prev || prev === APP_VERSION) return;
  let cleared = 0;
  for (const dir of RENDER_CACHE_DIRS) {
    fsp.rm(path.join(getUserDataDir(), dir), { recursive: true, force: true }).catch(() => {});
    cleared++;
  }
  log("[t77] cold start pós-update " + prev + " -> " + APP_VERSION + ": " + cleared + " caches de renderização limpos (dados do usuário intactos)");
}

/** Guarda anti-loop do resgate: no máximo 1 resgate a cada 10 minutos. */
function rescueAllowed() {
  const marker = path.join(getUserDataDir(), "last-rescue.json");
  try {
    const st = fs.statSync(marker);
    if (Date.now() - st.mtimeMs < 10 * 60 * 1000) return false;
  } catch {
    /* sem marker: resgate liberado */
  }
  try {
    fs.writeFileSync(marker, JSON.stringify({ at: Date.now() }));
  } catch {
    /* melhor tentar o resgate mesmo sem marker gravado */
  }
  return true;
}

/** O resgate: caches de renderização mortos + relaunch limpo (1x/10min). */
function doRescueRelaunch(cause) {
  log("[t77] resgate: limpando caches de renderização + relaunch (" + cause + ")");
  for (const dir of RENDER_CACHE_DIRS) {
    try {
      fs.rmSync(path.join(getUserDataDir(), dir), { recursive: true, force: true });
    } catch {
      /* cache que não morre não bloqueia o relaunch */
    }
  }
  let ok = false;
  try {
    ok = app.relaunch();
  } catch {
    /* relaunch falhou: saí com código de erro */
  }
  app.exit(ok ? 0 : 1);
}

// ---------- janela ----------
let win = null;
let APP_URL = "about:blank";

function createWindow() {
  const iconPath = path.join(__dirname, "build", "icon.png");
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: "#1c1d1f", // mesmo tom do tema escuro (--s0) — abre sem flash branco
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.loadURL(APP_URL);
  win.on("closed", () => (win = null));
  // [t77] AUTO-CURA DO RENDERER — antes da t77, renderer morto = janela
  // cinza pra sempre (zero handler). Agora: crash -> reload (até 3);
  // persistindo -> resgate com guarda de 10 min; carga principal que falha
  // -> retry; e watchdog: nada carregou em 20s -> reload.
  let rendererCrashes = 0;
  win.webContents.on("render-process-gone", (_e, details) => {
    if (details.reason === "clean-exit") return;
    rendererCrashes++;
    log("[t77] renderer morto (" + details.reason + ") — tentativa " + rendererCrashes + "/3");
    if (rendererCrashes <= 3) {
      setTimeout(() => {
        if (win && !win.isDestroyed()) win.webContents.reload();
      }, 600);
    } else if (escadaLevel() < 4) {
      // [v1.7.8/campo] A ESCADA: renderer insiste em morrer → sobe um degrau
      // (GPU off → shm off → sem zygote → X11 forçado) em vez de relançar igual.
      escalarERelancar("renderer-morto-3x");
    } else if (rescueAllowed()) {
      mostrarDialogoNivelMaximo("renderer-morto-3x");
      doRescueRelaunch("renderer-morto-3x");
    }
  });
  let loadFails = 0;
  win.webContents.on("did-fail-load", (_e, errorCode, desc, _url, isMain) => {
    if (!isMain || errorCode === -3) return; // -3 = ABORTED (carga trocada no meio)
    loadFails++;
    log("[t77] falha de carga principal (" + errorCode + " " + desc + ") — tentativa " + loadFails + "/3");
    if (loadFails <= 3) {
      setTimeout(() => {
        if (win && !win.isDestroyed()) win.loadURL(APP_URL);
      }, 600);
    } else if (escadaLevel() < 4) {
      escalarERelancar("carga-falhou-3x");
    }
  });
  let mainFrameLoaded = false;
  let watchdogFires = 0;
  const loadWatchdog = setInterval(() => {
    // [t93] MEDIDO: quando o renderer MORRE, a janela vai junto e este guard
    // DESISTIA sozinho (`!win || win.isDestroyed()` → return) — o app ficava
    // ali, sem janela e sem escada, e ninguém via que ele tinha morrido.
    // É exatamente o caso que a escada existe para curar: agora o guard PEDE
    // SOCORRO (escala para o grau que funciona) em vez de desistir calado.
    if (!mainFrameLoaded && (!win || win.isDestroyed())) {
      clearInterval(loadWatchdog);
      log("[t77] a janela morreu antes de pintar — a escada assume (o renderer caiu)");
      if (escadaLevel() < 4) escalarERelancar("renderer-morto-2x");
      return;
    }
    if (mainFrameLoaded) {
      clearInterval(loadWatchdog);
      return;
    }
    watchdogFires++;
    log("[t77] watchdog: did-finish-load não veio em 20s — reload (tiro " + watchdogFires + ")");
    if (watchdogFires >= 2 && escadaLevel() < 4) {
      clearInterval(loadWatchdog);
      escalarERelancar("watchdog-2x");
      return;
    }
    if (win && !win.isDestroyed()) win.webContents.reload();
  }, 20000);
  win.webContents.once("did-finish-load", () => {
    mainFrameLoaded = true;
    clearInterval(loadWatchdog);
    // [v1.7.8/campo] prova remota: a página carregou — o líder vê daqui
    sendBootBeacon("boot-completo", { url: APP_URL });
  });
  // [v1.7.8/campo] o console do renderer vira EVIDÊNCIA no main.log —
  // janela-cinza por erro de JS deixava de ser invisível
  let rendererConsoleLogadas = 0;
  win.webContents.on("console-message", (_ev, level, message, line, sourceId) => {
    if (level >= 2 && rendererConsoleLogadas < 40) { // warnings/erros, teto anti-ruído
      rendererConsoleLogadas += 1;
      log(("[renderer:" + (level === 3 ? "erro" : "aviso") + "] " + message + " (" + (sourceId || "?") + ":" + line + ")").slice(0, 400));
    }
  });
  // [v1.7.8/campo] DETECTOR DE JANELA CINZA — a página terminou de carregar mas
  // nada pintou? (cache envenenado, GPU morta sem crash, JS travado no boot).
  // 25s após a carga: corpo vazio → escada; corpo vivo → beacon de vida.
  setTimeout(async () => {
    try {
      if (!win || win.isDestroyed()) {
        // [t93] a janela já era (o renderer caiu antes): o guard escalava
        // calado e o app ficava morto sem explicação — agora escala.
        bootLog("janela-morreu", "a janela não existe na hora da checagem — a escada assume");
        if (escadaLevel() < 4) escalarERelancar("renderer-morto-2x");
        return;
      }
      const filhos = await win.webContents.executeJavaScript("document.body ? document.body.children.length : -1");
      if (filhos > 0) {
        bootLog("ui-viva", `página pintou — ${filhos} elementos no corpo`);
        sendBootBeacon("ui-viva", { elementos: filhos });
        // [t93] o grau que PINTOU é gravado: o próximo boot começa nele (é a
        // única memória que sobrevive a um boot que travou antes do watchdog)
        writeEscada(escadaLevel(), `pintou no grau ${escadaLevel()}`, escadaLevel());
        return;
      }
      bootLog("janela-cinza", `corpo vazio depois da carga (${filhos} filhos)`);
      if (escadaLevel() < 4) {
        escalarERelancar("janela-cinza");
      } else {
        sendBootBeacon("janela-cinza", { filhos });
        if (win && !win.isDestroyed()) win.webContents.reload();
      }
    } catch (e) {
      bootLog("cinza-check-erro", String(e).slice(0, 200));
    }
  }, 25000);


  // [t51] MENU DE CONTEXTO (botão direito) — pedido de campo: "deixar as
  // coisas do app copiáveis: passar o mouse, clicar com o direito e copiar".
  // Regra: só oferece o que faz sentido NO CONTEXTO (seleção → Copiar;
  // campo editável → Colar/Cortar; sempre → Selecionar tudo / Recarregar).
  win.webContents.on("context-menu", (_e, params) => {
    const items = [];
    const hasSelection = !!(params.selectionText && params.selectionText.trim().length > 0);
    const editable = params.isEditable;
    if (hasSelection || editable) {
      items.push({
        label: "Cortar",
        role: "cut",
        enabled: editable && hasSelection,
      });
      items.push({
        label: "Copiar",
        role: "copy",
        enabled: hasSelection,
      });
      items.push({
        label: "Colar",
        role: "paste",
        enabled: editable,
      });
      items.push({ type: "separator" });
    }
    items.push({
      label: "Selecionar tudo",
      role: "selectAll",
      enabled: params.editable || hasSelection || params.mediaType === "none",
    });
    items.push({ type: "separator" }, { label: "Recarregar", role: "reload" });
    Menu.buildFromTemplate(items).popup({ window: win });
  });

  // detector de atualização SEMPRE na inicialização: assim que a janela carrega,
  // verifica se existe versão nova — se sim, baixa (o overlay mostra o %) e
  // reinicia o app sozinho depois de baixar.
  win.webContents.once("did-finish-load", () => {
    setTimeout(() => void startupAutoUpdate(), 600);
  });
}

// ---------- menu pt-BR ----------
function buildMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "GalaxyCut",
        submenu: [
          {
            label: "Sobre o GalaxyCut",
            click: () =>
              dialog.showMessageBox(win, {
                type: "info",
                title: "GalaxyCut",
                message: `GalaxyCut v${APP_VERSION}`,
                detail: "Editor de vídeo grátis — web e desktop.\n" + GITHUB_RELEASES,
                buttons: ["OK"],
              }),
          },
          {
            label: "Verificar atualizações",
            click: async () => {
              const u = await checkUpdates();
              if (win && !win.isDestroyed()) win.webContents.send("update-available", u);
            },
          },
          { type: "separator" },
          { label: "Sair", role: "quit" },
        ],
      },
      {
        label: "Ver",
        submenu: [
          { label: "Recarregar", role: "reload" },
          { label: "Tela cheia", role: "togglefullscreen" },
          { type: "separator" },
          { label: "Ferramentas do desenvolvedor", role: "toggleDevTools" },
        ],
      },
      {
        label: "Ajuda",
        submenu: [
          { label: "Página do projeto (GitHub)", click: () => shell.openExternal(GITHUB_RELEASES) },
          { label: "Pasta dos vídeos exportados", click: () => shell.openPath(exportDir()) },
          { label: "Pasta dos projetos (saves)", click: () => shell.openPath(projectsRoot()) },
        ],
      },
    ])
  );
}

// ---------- single instance ----------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    bootLog("app-ready", `electron ${process.versions.electron} · chrome ${process.versions.chrome}`);
    // [v1.7.8] higiene: a flag avulsa .gpu-safe-mode da v1.7.7 morre aqui —
    // a escada é a verdade única agora
    try { fs.rmSync(path.join(getUserDataDir(), ".gpu-safe-mode"), { force: true }); } catch { /* noop */ }
    // [v1.7.8/campo] DISCO CHEIO mata boot em silêncio (clássico do campo) —
    // medido, logado e confessado no beacon
    try {
      if (typeof fs.statfsSync === "function") {
        const st = fs.statfsSync(getUserDataDir());
        const livresMB = Math.round((Number(st.bsize) * Number(st.bavail)) / (1024 * 1024));
        bootLog("disco", `${livresMB} MB livres no userData`);
        if (livresMB < 200) {
          sendBootBeacon("disco-baixo", { livresMB });
          dialog.showErrorBox(
            "GalaxyCut AI — pouco espaço em disco",
            "O disco tem só " + livresMB + " MB livres.\nLibere espaço: renders, exportações e saves podem falhar até isso.",
          );
        }
      }
    } catch { /* noop */ }
    void cleanupOldVersions(); // não bloqueia a abertura

    const root = path.join(__dirname, "www");
    bootLog("server-start", root);
    const server = await startServer(root);
    const port = server.address().port;
    APP_URL = `http://127.0.0.1:${port}/`;
    bootLog("server-up", `http://127.0.0.1:${port}`);

    // versão do app = a do build embutido (version.json servido localmente)
    const vjson = await fetchJson(`${APP_URL}version.json`);
    if (vjson?.version) APP_VERSION = vjson.version;
    log(`GalaxyCut v${APP_VERSION} iniciado (http://127.0.0.1:${port})`);
    // [t77] ANTES da primeira janela: se a versão mudou desde a última
    // execução, os caches de renderização da versão velha morrem aqui — o
    // app abre como se fosse a primeira vez NA versão nova.
    coldStartIfVersionChanged();


    // microfone do gravador de voz + permissões mínimas
    try {
      session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
        // [t47/C1] clipboard-sanitized-write: o Electron pede ESTA permissão
        // quando o renderer chama navigator.clipboard.writeText em contexto
        // file:// — sem ela o writeText do bloco de pareamento era NEGADO no
        // app empacotado e a cópia só vivia pelo fallback execCommand. A
        // permissão é SANITIZADA: permite SOMENTE escrita — o app nunca lê o
        // clipboard do usuário.
        callback(
          permission === "media" ||
            permission === "fullscreen" ||
            permission === "pointerLock" ||
            permission === "clipboard-sanitized-write"
        );
      });
    } catch (e) {
      log("permission handler:", String(e));
    }

    buildMenu();
    bootLog("create-window", "abrindo a janela principal");
    createWindow();
    wireAutoUpdater();
    bootLog("boot-completo", "janela criada — o app está no ar");

    // verificador periódico: a cada 6h (fluxo manual com diálogo).
    // A checagem da INICIALIZAÇÃO roda via did-finish-load → startupAutoUpdate().
    const runCheck = async () => {
      if (startupFlow || startupCheckDone === false) return; // ainda checando/inicializando
      const u = await checkUpdates();
      if (u.hasUpdate && win && !win.isDestroyed()) {
        log(`atualização disponível: v${u.version}`);
        win.webContents.send("update-available", u);
      }
    };
    setInterval(() => void runCheck(), 6 * 3600 * 1000);
    // rede de segurança: se o did-finish-load não disparar em 15s, verifica mesmo assim
    setTimeout(() => void startupAutoUpdate(), 15000);

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}

// ---------- IPC ----------
// ---------- pasta de projetos (persistência de verdade no desktop) ----------
// Cada edição ganha uma pasta própria: ~/Documentos/GalaxyCut/Projetos/<nome>__<id>/
//   projeto.json  — o snapshot completo (clipes, faixas, histórico de desfazer)
//   autosave.json — o mesmo, sobrescrito a cada N minutos
//   media/        — os arquivos de vídeo/áudio/imagem da edição
// Se o app fechar na marra (crash), o autosave recupera tudo na próxima abertura.
function projectsRoot() {
  const docs = app.getPath("documents");
  const base = path.join(docs && docs !== "." ? docs : app.getPath("home"), "GalaxyCut", "Projetos");
  fs.mkdirSync(base, { recursive: true });
  return base;
}

function sanitizeDirName(name) {
  const clean = String(name || "edicao").replace(/[^\p{L}\p{N} _-]+/gu, "").replace(/\s+/g, "-").slice(0, 48);
  return clean || "edicao";
}

function projectDir(id, name) {
  // id sanitizado COMPLETO (mesma regra do load/list — sem truncar)
  return path.join(projectsRoot(), `${sanitizeDirName(name)}__${safeProjectId(id)}`);
}

function safeProjectId(id) {
  return String(id).replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40);
}

/** lê o snapshot mais fresco de uma pasta (autosave mais novo que o save manual vence) */
async function readSnapshot(dir) {
  const files = ["projeto.json", "autosave.json"].map((f) => path.join(dir, f));
  let best = null;
  for (const f of files) {
    try {
      const st = await fsp.stat(f);
      const raw = await fsp.readFile(f, "utf8");
      const data = JSON.parse(raw);
      if (!best || st.mtimeMs > best.mtime) best = { data, mtime: st.mtimeMs };
    } catch {
      /* arquivo não existe / inválido */
    }
  }
  return best;
}

ipcMain.handle("project:prepare", async (_ev, id, name) => {
  try {
    const pid = safeProjectId(id);
    const dir = projectDir(pid, name);
    const mediaDir = path.join(dir, "media");
    fs.mkdirSync(mediaDir, { recursive: true });
    // ids de mídia já salvos em disco (o renderer só manda o que falta)
    const saved = [];
    for (const f of await fsp.readdir(mediaDir)) {
      const m = /^([a-zA-Z0-9-]+)\.[a-z0-9]+$/i.exec(f);
      if (m) saved.push(m[1]);
    }
    return { dir, savedMediaIds: saved };
  } catch (e) {
    log("project:prepare:", String(e));
    throw new Error(String(e));
  }
});

ipcMain.handle("project:save", async (_ev, payload) => {
  try {
    const pid = safeProjectId(payload.id);
    const dir = projectDir(pid, payload.name);
    const mediaDir = path.join(dir, "media");
    fs.mkdirSync(mediaDir, { recursive: true });
    // mídias novas (o renderer manda só as que faltam)
    for (const m of payload.newMedia ?? []) {
      const ext = String(m.ext || "bin").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "bin";
      await fsp.writeFile(path.join(mediaDir, `${safeProjectId(m.id)}.${ext}`), Buffer.from(m.buffer));
    }
    // snapshot completo (com histórico de desfazer — Ctrl+Z sobrevive ao restart)
    const file = payload.autosave ? path.join(dir, "autosave.json") : path.join(dir, "projeto.json");
    await fsp.writeFile(file, JSON.stringify(payload.snapshot), "utf8");
    log(`projeto salvo (${payload.autosave ? "autosave" : "manual"}):`, path.basename(dir));
    return dir;
  } catch (e) {
    log("project:save:", String(e));
    throw new Error(String(e));
  }
});

ipcMain.handle("project:list", async () => {
  const out = [];
  try {
    for (const entry of await fsp.readdir(projectsRoot(), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const m = /^(.*)__([a-zA-Z0-9-]{1,40})$/.exec(entry.name);
      const snap = await readSnapshot(path.join(projectsRoot(), entry.name));
      if (!m || !snap) continue;
      const s = snap.data || {};
      out.push({
        id: m[2],
        name: (s.project && s.project.name) || m[1],
        savedAt: snap.mtime,
        duration: (s.clips || []).reduce((acc, c) => Math.max(acc, (c.start || 0) + (c.duration || 0)), 0),
        clipCount: (s.clips || []).length,
        hasAutosave: true,
      });
    }
  } catch (e) {
    log("project:list:", String(e));
  }
  return out;
});

ipcMain.handle("project:load", async (_ev, id) => {
  try {
    const pid = safeProjectId(id);
    const root = projectsRoot();
    for (const entry of await fsp.readdir(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.endsWith(`__${pid}`)) continue;
      const dir = path.join(root, entry.name);
      const snap = await readSnapshot(dir);
      if (!snap) continue;
      const media = [];
      const mediaDir = path.join(dir, "media");
      try {
        for (const f of await fsp.readdir(mediaDir)) {
          const m = /^([a-zA-Z0-9-]+)\.([a-z0-9]+)$/i.exec(f);
          if (!m) continue;
          const buf = await fsp.readFile(path.join(mediaDir, f));
          media.push({ id: m[1], ext: m[2], buffer: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) });
        }
      } catch {
        /* sem pasta media */
      }
      return { snapshot: snap.data, media };
    }
    return null;
  } catch (e) {
    log("project:load:", String(e));
    return null;
  }
});

ipcMain.handle("project:delete", async (_ev, id) => {
  try {
    const pid = safeProjectId(id);
    const root = projectsRoot();
    for (const entry of await fsp.readdir(root, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.endsWith(`__${pid}`)) {
        await fsp.rm(path.join(root, entry.name), { recursive: true, force: true });
        log("projeto apagado do disco:", entry.name);
      }
    }
    return true;
  } catch (e) {
    log("project:delete:", String(e));
    return false;
  }
});

ipcMain.handle("open-projects-folder", () => {
  shell.openPath(projectsRoot());
});

// ---------- [t78] MÍDIA DURÁVEL DO HARNESS — ensure-media / read-media ----------
// A palavra do dono (01/11): "fechei o app, voltei no outro dia e não tinha
// mais nenhuma mídia no app... na timeline ainda tava tudo mais ficou sem
// mídia". A biblioteca do harness vivia em estado React; agora ela ganha
// CÓPIA DURÁVEL no media/ do projeto (o MESMO lugar da mídia do editor
// clássico — a infra que já existia) e o restore recria os objectURLs a
// partir dos arquivos. O ensure é IDEMPOTENTE por arquivo (mesma durableId
// => stat antes de copiar); o read é GUARDADO (só lê dentro do media/ de um
// projeto — path.relative canônico, molde pastaGuard — com peneira de
// extensão de mídia, molde d5). Editor clássico intocado: estes handlers
// são porta NOVA, o fluxo projeto.json/autosave.json segue byte a byte.

// peneira do read-media: só extensão de MÍDIA atravessa (gêmeo do CAPTURE_* +
// áudio — nada executável/texto vira bytes de biblioteca)
const READ_MEDIA_EXTS = new Set([
  "mp4", "mkv", "webm", "mov", "avi", "m4v", "mpg", "mpeg", "3gp", "ogv",
  "png", "jpg", "jpeg", "webp", "gif", "avif", "bmp",
  "mp3", "wav", "aac", "ogg", "flac", "m4a",
]);

// [t78/A1.2] ensure-media: copia o CONTEÚDO pro media/ do projeto e devolve
// o localPath durável. Dois caminhos com causa: sourcePath (cópia barata por
// fsp.copyFile — confiança idêntica ao timeline:capture-frame t64, o renderer
// apadrinha caminhos absolutos pro main LER) OU bytes (blob puro — o teto
// honesto de 512MB vive NO RENDERNER, que é quem conhece o File original).
ipcMain.handle("project:ensure-media", async (_ev, opts) => {
  try {
    const o = opts && typeof opts === "object" ? opts : {};
    const pid = safeProjectId(o.projectId);
    if (!pid) return { ok: false, error: "projectId obrigatório (a identidade do projeto do harness)" };
    const durableId = safeProjectId(o.durableId);
    if (!durableId) return { ok: false, error: "durableId obrigatório (a identidade estável da cópia — deriveDurableId no renderer)" };
    const dir = projectDir(pid, String(o.projectName || "edicao"));
    const mediaDir = path.join(dir, "media");
    fs.mkdirSync(mediaDir, { recursive: true });
    const ext = String(o.ext || path.extname(String(o.name || "")).slice(1) || "bin")
      .replace(/[^a-z0-9]/gi, "").slice(0, 5) || "bin";
    const file = path.join(mediaDir, `${durableId}.${ext}`);
    // IDEMPOTENTE: a cópia já existe => devolve o caminho SEM re-copiar (a
    // re-entrada do mesmo item após remount/restart é um no-op barato)
    if (fs.existsSync(file)) return { ok: true, localPath: file, cached: true };
    const hasBytes = o.bytes instanceof ArrayBuffer || ArrayBuffer.isView(o.bytes);
    if (hasBytes) {
      await fsp.writeFile(file, Buffer.from(o.bytes));
    } else if (typeof o.sourcePath === "string" && o.sourcePath.trim()) {
      const src = path.resolve(o.sourcePath);
      await fsp.copyFile(src, file); // o original fica NO LUGAR (intocado)
    } else {
      return { ok: false, error: "sem bytes nem sourcePath — não há o que copiar (o item segue vivo na sessão)" };
    }
    log("mídia durável gravada:", path.basename(file));
    return { ok: true, localPath: file, cached: false };
  } catch (e) {
    log("project:ensure-media:", String(e));
    return { ok: false, error: String(e) };
  }
});

// [t78/A1.3] read-media: lê UM arquivo do media/ de um projeto pro restore
// recriar objectURLs. A GUARDA é canônica: resolve, path.relative contra
// projectsRoot, prefixo ".." e isAbsolute matam fuga; o rel tem de cair em
// <projeto>/media/<arquivo> (um nível de projeto, um de mídia); a peneira de
// extensão fecha a fronteira (molde d5). O capture-frame t64 segue SEM
// guarda nova — comportamento preservado byte a byte (a fronteira da spec).
ipcMain.handle("project:read-media", async (_ev, opts) => {
  try {
    const o = opts && typeof opts === "object" ? opts : {};
    if (typeof o.localPath !== "string" || !o.localPath.trim()) {
      return { ok: false, error: "localPath obrigatório (o caminho durável do índice)" };
    }
    const resolved = path.resolve(o.localPath);
    const rel = path.relative(projectsRoot(), resolved);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      return { ok: false, error: "caminho fora da pasta de projetos — o read-media só lê o media/ de um projeto" };
    }
    if (!/^[^/\\]+[/\\]media[/\\][^/\\]+$/.test(rel)) {
      return { ok: false, error: "o alvo tem de ser um arquivo no media/ de um projeto (o índice durável)" };
    }
    const ext = path.extname(resolved).slice(1).toLowerCase();
    if (!READ_MEDIA_EXTS.has(ext)) {
      return { ok: false, error: `extensão .${ext || "?"} não é mídia (a peneira do read-media — molde d5)` };
    }
    const buf = await fsp.readFile(resolved);
    return {
      ok: true,
      name: path.basename(resolved),
      ext,
      size: buf.length,
      bytes: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    };
  } catch (e) {
    // arquivo sumiu do media/ (o dono limpou a pasta?) => órfão honesto com causa
    return { ok: false, error: `arquivo não pôde ser lido: ${String(e)}` };
  }
});

ipcMain.handle("app-info", () => ({
  isDesktop: true,
  appVersion: APP_VERSION,
  platform: process.platform,
}));

// v7.3: a pessoa ESCOLHE onde salvar (diálogo nativo). Pergunta o caminho
// ANTES de a exportação começar — cancelar no diálogo não joga fora o render.
// [t60/d7] com a PASTA DO AGENTE concedida, o DEFAULT do diálogo vira a
// subpasta galaxycut/ DENTRO da pasta do dono (a dor #1: "não consigo
// exportar os arquivos") — ele continua vendo/voltando o diálogo nativo.
ipcMain.handle("export:askpath", async (ev, name) => {
  try {
    const safe = String(name || "GalaxyCut.mp4").replace(/[\\/:*?"<>|]/g, "_").slice(0, 120);
    const ext = (safe.split(".").pop() || "mp4").toLowerCase();
    const win = BrowserWindow.fromWebContents(ev.sender);
    let defaultDir = exportDir();
    if (pastaGrant) {
      const gc = path.join(pastaGrant.path, "galaxycut");
      try {
        await fsp.mkdir(gc, { recursive: true });
        defaultDir = gc;
      } catch {
        /* sem permissão de criar: cai no default clássico — honesto */
      }
    }
    const result = await dialog.showSaveDialog(win, {
      title: "Salvar vídeo",
      defaultPath: path.join(defaultDir, safe),
      filters: [
        { name: ext.toUpperCase() + " file", extensions: [ext] },
        { name: "All files", extensions: ["*"] },
      ],
    });
    if (result.canceled || !result.filePath) return null;
    return result.filePath;
  } catch (e) {
    log("export:askpath:", String(e));
    return null;
  }
});

ipcMain.handle("export:saveat", async (_ev, filePath, arrayBuffer) => {
  try {
    const file = String(filePath || "");
    if (!file) throw new Error("caminho vazio");
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const tmp = file + ".gctmp";
    await fsp.writeFile(tmp, Buffer.from(arrayBuffer));
    await fsp.rename(tmp, file); // gravação atômica: nunca sobra vídeo pela metade
    log("exportado:", path.basename(file));
    return file;
  } catch (e) {
    log("erro no export:", String(e));
    throw new Error(String(e));
  }
});

// legado (v7.2 e antes): salva direto na pasta Vídeos/GalaxyCut
ipcMain.handle("save-export", async (_ev, arrayBuffer, ext) => {
  try {
    const safeExt = String(ext || "mp4").replace(/[^a-z0-9]/gi, "").slice(0, 4) || "mp4";
    const file = path.join(exportDir(), exportName(safeExt));
    await fsp.writeFile(file, Buffer.from(arrayBuffer));
    log("exportado:", path.basename(file));
    return file;
  } catch (e) {
    log("erro no export:", String(e));
    throw new Error(String(e));
  }
});

ipcMain.handle("check-updates", () => checkUpdates());

// v7.1: instala a atualização já baixada (reinicia o app sozinho)
// [t58, bug 1 do dogfood v1.5.6] O quitAndInstall segue como caminho PRIMÁRIO,
// mas no Linux/AppImage ele pode falhar EM SILÊNCIO: o processo segue vivo e a
// UI fica presa no overlay 'restarting' (sintoma do dono: "atualiza ainda fica
// em cinza e tenho que fechar e abrir de novo"). Rede de segurança: se o
// processo NÃO cair em UPDATE_INSTALL_GUARD_MS, o fallback assume —
// app.relaunch() resolve o caminho do binário ANTES do exit (imune ao sumiço
// do mount do AppImage quando o pai morre) e app.exit(0) fecha o processo;
// autoInstallOnAppQuit=true aplica a versão nova no quit e o relance traz o
// app de volta JÁ NA VERSÃO NOVA. O guard é mais CURTO que o timeout de 30s da
// UI (StartupUpdateOverlay) de propósito: o app renasce sozinho antes de o
// botão manual virar o caminho. Clicar "Reiniciar agora" de novo enquanto o
// guard está armado não rearma nada (chamada repetida de quitAndInstall é
// inócua — a atualização já está baixada).
const UPDATE_INSTALL_GUARD_MS = 10000;
let updateInstallGuard = null;

function installUpdateWithFallback(via) {
  if (!autoUpdater) return { ok: false };
  try {
    updateFlowLog("install-requested", { via: via || "ui", guardMs: UPDATE_INSTALL_GUARD_MS });
    autoUpdater.quitAndInstall(false, true);
    updateFlowLog("quit-and-install-called");
    if (!updateInstallGuard) {
      updateInstallGuard = setTimeout(() => {
        updateInstallGuard = null;
        // chegamos aqui = o processo AINDA está vivo UPDATE_INSTALL_GUARD_MS após
        // o quitAndInstall — relance primário não derrubou o app (caso Linux/
        // AppImage). Assume-se relance falho e o fallback manual entra.
        updateFlowLog("install-guard-fired", { aliveAfterMs: UPDATE_INSTALL_GUARD_MS });
        let relaunched = false;
        try {
          relaunched = app.relaunch();
        } catch (e) {
          updateFlowLog("fallback-relaunch-error", { error: String(e) });
        }
        updateFlowLog("fallback-exit", { relaunched });
        app.exit(0);
      }, UPDATE_INSTALL_GUARD_MS);
    }
    return { ok: true };
  } catch (e) {
    log("update:install:", String(e));
    updateFlowLog("install-error", { via: via || "ui", error: String(e) });
    // [t6/P0-c] falha de instalação PROPAGADA ao renderer (mata D3 do diagnóstico t2:
    // overlay nunca mais fica preso em "Reiniciando..." quando o quitAndInstall falha)
    startupFlow = false;
    if (win && !win.isDestroyed()) win.webContents.send("startup-update-failed", {});
    return { ok: false };
  }
}

ipcMain.handle("update:install", () => installUpdateWithFallback("update:install"));

// força o download (caso o autoDownload não tenha disparado)
ipcMain.handle("update:download", async () => {
  if (!autoUpdater) return { ok: false };
  try {
    updateFlowLog("download-requested");
    await autoUpdater.downloadUpdate();
    return { ok: true };
  } catch (e) {
    log("update:download:", String(e));
    updateFlowLog("download-request-failed", { error: String(e) });
    return { ok: false };
  }
});

ipcMain.handle("show-in-folder", (_ev, p) => {
  // [t60/d7] além da pasta clássica de export, revela também o que foi
  // gravado na subpasta galaxycut/ da concessão ativa
  const gcRoot = pastaGrant ? path.join(pastaGrant.path, "galaxycut") : null;
  if (typeof p === "string" && (p.startsWith(exportDir()) || (gcRoot && p.startsWith(gcRoot)))) shell.showItemInFolder(p);
});

// [t55/C5] exporta um ARTEFATO .galaxycut-skill (spec §6.1 — handler irmão do
// dialog:pick-media): pergunta ONDE salvar com filtro/título próprios e grava
// UTF-8. Nunca sobrescreve sem o usuário ver o diálogo nativo de save.
ipcMain.handle("dialog:save-skill", async (_ev, defaultName, text) => {
  const safe =
    String(defaultName || "skill.galaxycut-skill")
      .replace(/[^a-zA-Z0-9._-]/g, "-")
      .slice(0, 120) || "skill.galaxycut-skill";
  const result = await dialog.showSaveDialog({
    title: "Exportar skill",
    defaultPath: safe,
    filters: [
      { name: "GalaxyCut Skill", extensions: ["galaxycut-skill"] },
      { name: "Markdown", extensions: ["md"] },
      { name: "All files", extensions: ["*"] },
    ],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  try {
    await fsp.writeFile(result.filePath, String(text), "utf8");
    log("skill exportada:", result.filePath);
    return { canceled: false, path: result.filePath };
  } catch (e) {
    log("dialog:save-skill:", String(e));
    return { canceled: false, error: String(e) };
  }
});

ipcMain.handle("open-external", (_ev, url) => {
  if (typeof url === "string" && /^https:\/\/(github\.com|galaxycut\.vercel\.app|lucasgabrieldevgg\.github\.io)/.test(url)) shell.openExternal(url);
});

// ---- configurações persistentes no disco (sobrevivem a qualquer reinício/atualização) ----
function getSettingsFile() {
  return path.join(getUserDataDir(), "settings.json");
}

ipcMain.handle("settings:load", async () => {
  try {
    const raw = await fsp.readFile(getSettingsFile(), "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
});

ipcMain.handle("settings:save", async (_ev, data) => {
  try {
    await fsp.writeFile(getSettingsFile(), JSON.stringify(data, null, 2), "utf8");
    log("configurações salvas em disco");
    return true;
  } catch (e) {
    log("settings:save erro:", String(e));
    return false;
  }
});

// ---- v1.4.3: agente com superpoderes no desktop ----
// executa comandos locais com WHITELIST de binários (o LLM nunca roda shells arbitrários)
const { spawn } = require("node:child_process");
const COMMAND_WHITELIST = new Set([
  "ffmpeg", "ffprobe", "ytgrap", "ollama", "node", "npm", "python3", "pip3",
  "whisper", "yt-dlp", "curl", "ls", "cat", "echo", "which", "shasum", "sha256sum",
]);

ipcMain.handle("shell:run", async (_ev, cmd, args, opts) => {
  if (typeof cmd !== "string" || !COMMAND_WHITELIST.has(cmd)) {
    return { code: -1, stdout: "", stderr: `Binário não permitido: ${cmd}. Permitidos: ${[...COMMAND_WHITELIST].join(", ")}`, error: "forbidden" };
  }
  const safeArgs = (Array.isArray(args) ? args : []).map((a) => String(a));
  const timeoutMs = Math.min(Math.max(Number(opts?.timeoutMs) || 60000, 1000), 15 * 60 * 1000);
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let child;
    try {
      child = spawn(cmd, safeArgs, { cwd: opts?.cwd || undefined, env: process.env });
    } catch (e) {
      resolve({ code: -1, stdout: "", stderr: String(e), error: "spawn-failed" });
      return;
    }
    const timer = setTimeout(() => {
      if (!settled) {
        try { child.kill("SIGKILL"); } catch {}
        settled = true;
        resolve({ code: -1, stdout, stderr: stderr + "\n[timeout]", error: `timeout após ${timeoutMs}ms` });
      }
    }, timeoutMs);
    child.stdout?.on("data", (d) => { stdout += d.toString(); if (stdout.length > 2_000_000) stdout = stdout.slice(-1_000_000); });
    child.stderr?.on("data", (d) => { stderr += d.toString(); if (stderr.length > 500_000) stderr = stderr.slice(-250_000); });
    child.on("error", (e) => {
      if (!settled) { settled = true; clearTimeout(timer); resolve({ code: -1, stdout, stderr: String(e), error: "not-found" }); }
    });
    child.on("close", (code) => {
      if (!settled) { settled = true; clearTimeout(timer); resolve({ code: code ?? -1, stdout, stderr }); }
    });
    log(`shell:run ${cmd} ${safeArgs.join(" ").slice(0, 200)}`);
  });
});

// diálogo nativo de importação de mídia (o agente chama via tool media_import_local_folder)
ipcMain.handle("dialog:pick-media", async () => {
  const res = await dialog.showOpenDialog({
    title: "Importar mídia para o projeto",
    properties: ["openFile", "multiSelections"],
    filters: [
      { name: "Mídia", extensions: ["mp4", "mkv", "webm", "mov", "avi", "mp3", "wav", "aac", "ogg", "flac", "m4a", "png", "jpg", "jpeg", "webp", "gif"] },
    ],
  });
  if (res.canceled || !res.filePaths.length) return { canceled: true, files: [] };
  const files = [];
  for (const p of res.filePaths) {
    try {
      const st = await fsp.stat(p);
      files.push({ path: p, name: path.basename(p), size: st.size });
    } catch {}
  }
  return { canceled: false, files };
});

// ---- [t60] PASTA DO AGENTE — UMA pasta do dono, por concessão explícita ----
// A régua de CONTEXTO (seção do prompt, vocabulário, NOME=contrato) vive em
// src/lib/agent/pastaGuard.ts (renderer). A ENFORÇAÇÃO de disco vive AQUI —
// o empacotamento decreta main.js como CJS standalone (files: [main.js,
// preload.js, www, ponte]), então os dois lados carregam a MESMA régua em
// gêmeos citados um ao outro, e o verify-t60-pasta-agente.mjs prova que os
// DOIS matam os mesmos ataques (allowlist, extensões, depth/cap, subpasta).
// Decretos do GO d1-d10: d2 concessão em MEMÓRIA (não persiste entre
// sessões) · d1 scan ≤4 níveis / ≤2000 mídias · d5 não-mídia invisível
// (contagem sem nomes) · d8 escrita SÓ em <pasta>/galaxycut/ · d3
// sobrescrever JAMAIS silencioso (needsConfirm) · o renderer NUNCA manda
// caminho absoluto — só relPath contra a concessão do diálogo.
let pastaGrant = null; // { path, searchOutside: string[] } | null — UMA pasta por vez; nova concessão substitui (e zera o nível de busca-fora)

const PASTA_MEDIA_EXTS = new Set([
  "mp4", "mkv", "webm", "mov", "avi", "mp3", "wav", "aac", "ogg", "flac",
  "m4a", "png", "jpg", "jpeg", "webp", "gif", "avif",
]); // = dialog:pick-media:1019 + avif — gêmeo de pastaGuard.MEDIA_EXTENSIONS
const PASTA_WRITE_EXTS = new Set([...PASTA_MEDIA_EXTS, "md", "json", "txt", "srt"]); // mídia + texto; NUNCA executável
const PASTA_MAX_DEPTH = 4; // d1
const PASTA_MAX_MEDIA = 2000; // d1
const PASTA_SUBDIR = "galaxycut"; // d8

/** O candidato está DENTRO da concessão? (idioma canônico path.relative — imune a prefixo falso) */
function pastaInsideGrant(candidate) {
  if (!pastaGrant || typeof candidate !== "string") return false;
  const rel = path.relative(pastaGrant.path, path.resolve(candidate));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/** Extensão de mídia? (mesma peneira do sandbox de leitura d5) */
function pastaIsMediaName(name) {
  const ext = (String(name || "").split(".").pop() || "").toLowerCase();
  return PASTA_MEDIA_EXTS.has(ext);
}

/** Nome de arquivo seguro pra gravar (gêmeo de pastaGuard.sanitizeFileName). */
function pastaSanitizeName(name) {
  const cleaned = String(name || "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  if (!cleaned || cleaned === "." || cleaned === "..") return null;
  return cleaned;
}

// d1: o scan — profundidade ≤4, só mídia visível, cap 2000 com flag honesta
async function pastaScan(dir, depth, base, acc) {
  if (depth > PASTA_MAX_DEPTH || acc.truncated) return;
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return; // subpasta ilegível: invisível, sem quebrar o scan
  }
  for (const e of entries) {
    if (acc.truncated) return;
    if (e.isFile()) {
      if (pastaIsMediaName(e.name)) {
        const rel = path.relative(base, path.join(dir, e.name)).split(path.sep).join("/");
        acc.media.push({ relPath: rel, name: e.name });
        if (acc.media.length >= PASTA_MAX_MEDIA) acc.truncated = true;
      } else {
        acc.ignored++; // d5: nome de não-mídia JAMAIS sai daqui — só a contagem
      }
    } else if (e.isDirectory()) {
      await pastaScan(path.join(dir, e.name), depth + 1, base, acc);
    }
  }
}

ipcMain.handle("pasta:grant", async (ev) => {
  const win = BrowserWindow.fromWebContents(ev.sender);
  const res = await dialog.showOpenDialog(win, {
    title: "Pasta do agente — escolha a pasta que eu posso ver",
    properties: ["openDirectory"],
  });
  if (res.canceled || !res.filePaths.length) return { granted: false, path: null, searchOutside: [] };
  pastaGrant = { path: res.filePaths[0], searchOutside: [] }; // UMA pasta; nova concessão SUBSTITUI e o nível de busca-fora RECOMEÇA desligado
  log("pasta do agente concedida:", pastaGrant.path);
  return { granted: true, path: pastaGrant.path, searchOutside: [] };
});

ipcMain.handle("pasta:status", () => ({
  granted: !!pastaGrant,
  path: pastaGrant ? pastaGrant.path : null,
  // [t68/d2] o NÍVEL faz parte do retrato — uma verdade só pro renderer
  searchOutside: pastaGrant && Array.isArray(pastaGrant.searchOutside) ? pastaGrant.searchOutside : [],
}));

// ---- [t68/d2] BUSCA-FORA — o NÍVEL a mais da concessão (UX da concessão) ----
// A verdade mora AQUI (molde t60): raízes ESCOLHIDAS pelo dono no diálogo
// nativo MULTI-seleção, em MEMÓRIA (morre com a sessão), SOMENTE LEITURA de
// MÍDIA por nome — a peneira PASTA_MEDIA_EXTS é a MESMA (gêmeos citados),
// a busca respeita profundidade/cap do pastaScan, revogar a pasta mata o
// nível INTEIRO, e a ESCRITA segue SÓ em galaxycut/ da pasta concedida (d8
// intocado: a busca-fora NÃO abre nenhuma rota de escrita).
const PASTA_SEARCH_MAX_RESULTS = 50; // cap por busca (truncagem honesta no retorno)
const PASTA_SEARCH_MAX_ROOTS = 5; // ≤5 raízes — o gesto é do dono, o teto é da casa

ipcMain.handle("pasta:grant-search-outside", async (ev) => {
  if (!pastaGrant) return { granted: false, roots: [] }; // nível DA concessão: sem pasta não há nível
  const win = BrowserWindow.fromWebContents(ev.sender);
  const res = await dialog.showOpenDialog(win, {
    title: "Busca fora — pastas onde eu posso PROCURAR mídia (somente leitura)",
    properties: ["openDirectory", "multiSelections"],
  });
  if (res.canceled || !res.filePaths.length) return { granted: false, roots: pastaGrant.searchOutside };
  pastaGrant.searchOutside = res.filePaths.slice(0, PASTA_SEARCH_MAX_ROOTS);
  log("busca-fora concedida:", pastaGrant.searchOutside.join(", "));
  return { granted: true, roots: pastaGrant.searchOutside };
});

ipcMain.handle("pasta:revoke-search-outside", () => {
  if (pastaGrant) pastaGrant.searchOutside = [];
  log("busca-fora revogada");
  return { granted: false, roots: [] };
});

/** O candidato está dentro de ALGUMA raiz de busca? (idioma canônico path.relative — imune a prefixo falso) */
function pastaInsideSearchRoots(candidate) {
  if (!pastaGrant || !Array.isArray(pastaGrant.searchOutside)) return null;
  for (const root of pastaGrant.searchOutside) {
    const absRoot = path.resolve(root);
    const rel = path.relative(absRoot, path.resolve(candidate));
    if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) return absRoot;
  }
  return null;
}

// busca por NOME (substring case-insensitive — cobre extensão) nas raízes
// autorizadas. A régua é a MESMA do pastaScan: profundidade ≤4, só mídia
// visível (não-mídia invisível), cap de resultados com flag honesta.
async function pastaSearchOutsideScan(dir, depth, acc, query) {
  if (depth > PASTA_MAX_DEPTH || acc.truncated) return;
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return; // subpasta ilegível: invisível, sem quebrar a busca
  }
  for (const e of entries) {
    if (acc.truncated) return;
    if (e.isFile()) {
      if (pastaIsMediaName(e.name) && e.name.toLowerCase().includes(query)) {
        acc.matches.push(path.join(dir, e.name));
        if (acc.matches.length >= PASTA_SEARCH_MAX_RESULTS) acc.truncated = true;
      }
    } else if (e.isDirectory()) {
      await pastaSearchOutsideScan(path.join(dir, e.name), depth + 1, acc, query);
    }
  }
}

ipcMain.handle("pasta:search-outside", async (_ev, query) => {
  if (!pastaGrant) return { error: "no-grant" };
  if (!Array.isArray(pastaGrant.searchOutside) || !pastaGrant.searchOutside.length) {
    return { error: "off" }; // concessão desligada — a recusa que ensina mora no renderer
  }
  const q = String(query || "").trim().toLowerCase();
  if (!q) return { error: "invalid-query" };
  const acc = { matches: [], truncated: false };
  for (const root of pastaGrant.searchOutside) {
    await pastaSearchOutsideScan(path.resolve(root), 1, acc, q);
    if (acc.truncated) break;
  }
  const results = [];
  for (const abs of acc.matches) {
    try {
      const st = await fsp.stat(abs);
      const name = path.basename(abs);
      const ext = (name.split(".").pop() || "").toLowerCase();
      const kind = ["mp4", "mkv", "webm", "mov", "avi"].includes(ext)
        ? "video"
        : ["mp3", "wav", "aac", "ogg", "flac", "m4a"].includes(ext)
          ? "audio"
          : "image";
      const root = pastaInsideSearchRoots(abs);
      results.push({
        root,
        rootName: root ? path.basename(root) : "",
        relPath: root ? path.relative(root, abs).split(path.sep).join("/") : name,
        name,
        ext,
        kind,
        size: st.size,
        mtime: Math.round(st.mtimeMs),
      });
    } catch {
      // sumiu entre o scan e o stat: não lista (sem mentira)
    }
  }
  return { query: q, roots: pastaGrant.searchOutside, results, truncated: acc.truncated };
});

// lê UM arquivo de mídia DENTRO das raízes de busca (a rota de import da
// busca-fora): guardado por pastaInsideSearchRoots + a MESMA peneira d5.
ipcMain.handle("pasta:read-outside-media", async (_ev, absPath) => {
  if (!pastaGrant) return { error: "no-grant" };
  if (!Array.isArray(pastaGrant.searchOutside) || !pastaGrant.searchOutside.length) return { error: "off" };
  const abs = path.resolve(String(absPath || ""));
  const root = pastaInsideSearchRoots(abs);
  if (!root) return { error: "forbidden" }; // fora das raízes autorizadas
  if (!pastaIsMediaName(path.basename(abs))) return { error: "not-media" }; // a MESMA peneira d5
  try {
    const buf = await fsp.readFile(abs);
    return { buffer: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), name: path.basename(abs), size: buf.length, root };
  } catch (e) {
    return { error: String(e && e.message ? e.message : e) };
  }
});

ipcMain.handle("pasta:revoke", () => {
  pastaGrant = null;
  log("pasta do agente revogada");
  return { granted: false, path: null };
});

ipcMain.handle("pasta:list", async () => {
  if (!pastaGrant) return { error: "no-grant" };
  const acc = { media: [], ignored: 0, truncated: false };
  await pastaScan(pastaGrant.path, 1, pastaGrant.path, acc);
  const entries = [];
  for (const m of acc.media) {
    try {
      const st = await fsp.stat(path.join(pastaGrant.path, m.relPath));
      const ext = (m.name.split(".").pop() || "").toLowerCase();
      const kind = ["mp4", "mkv", "webm", "mov", "avi"].includes(ext)
        ? "video"
        : ["mp3", "wav", "aac", "ogg", "flac", "m4a"].includes(ext)
          ? "audio"
          : "image";
      entries.push({ relPath: m.relPath, name: m.name, ext, kind, size: st.size, mtime: Math.round(st.mtimeMs) });
    } catch {
      // sumiu entre o scan e o stat: não lista (sem mentira)
    }
  }
  return { path: pastaGrant.path, entries, ignoredCount: acc.ignored, truncated: acc.truncated };
});

// lê UM arquivo de mídia da concessão → bytes pro renderer virar File
// (o probe real acontece no renderer — probeMediaFile/registry). Só relPath:
// caminho absoluto é resolvido CONTRA a concessão e conferido DENTRO dela.
ipcMain.handle("pasta:read-media", async (_ev, relPath) => {
  if (!pastaGrant) return { error: "no-grant" };
  const rel = String(relPath || "");
  if (!rel.trim() || rel.includes("..")) return { error: "invalid-path" };
  const abs = path.resolve(pastaGrant.path, rel);
  if (!pastaInsideGrant(abs)) return { error: "forbidden" }; // fora da concessão
  if (!pastaIsMediaName(path.basename(abs))) return { error: "not-media" }; // d5
  try {
    const buf = await fsp.readFile(abs);
    return { buffer: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), name: path.basename(abs), size: buf.length };
  } catch (e) {
    return { error: String(e && e.message ? e.message : e) };
  }
});

// grava em <pasta>/galaxycut/[sub/] — gravação atômica (molde export:saveat).
// d3: destino existente SEM confirm → needsConfirm com sugestão de nome
// novo (nunca silencioso); confirm:true explícito sobrescreve.
ipcMain.handle("pasta:write", async (_ev, opts) => {
  if (!pastaGrant) return { error: "no-grant" };
  const o = opts && typeof opts === "object" ? opts : {};
  const name = pastaSanitizeName(o.name);
  if (!name) return { error: "invalid-name" };
  const ext = (name.split(".").pop() || "").toLowerCase();
  if (!PASTA_WRITE_EXTS.has(ext)) return { error: "bad-ext", allowed: [...PASTA_WRITE_EXTS].sort() };
  const sub = o.subfolder ? pastaSanitizeName(o.subfolder) : "";
  if (o.subfolder && !sub) return { error: "invalid-subfolder" };
  const gcRoot = path.join(pastaGrant.path, PASTA_SUBDIR);
  const abs = path.join(gcRoot, sub || "", name);
  const relGc = path.relative(gcRoot, abs);
  if (relGc.startsWith("..") || path.isAbsolute(relGc)) return { error: "forbidden" }; // d8: só dentro de galaxycut/
  let exists = false;
  try {
    await fsp.stat(abs);
    exists = true;
  } catch {}
  if (exists && o.confirm !== true) {
    // d3 — sugestão determinística de nome novo (gêmeo do uniqueChildName)
    const dot = name.lastIndexOf(".");
    const base = dot > 0 ? name.slice(0, dot) : name;
    let sug = `${base} (1).${ext}`;
    for (let i = 2; i < 1000; i++) {
      try {
        await fsp.stat(path.join(gcRoot, sub || "", `${base} (${i}).${ext}`));
      } catch {
        sug = `${base} (${i}).${ext}`;
        break;
      }
    }
    return { needsConfirm: true, path: abs, suggestion: sug };
  }
  try {
    await fsp.mkdir(path.dirname(abs), { recursive: true });
    const tmp = abs + ".gctmp";
    const data = o.arrayBuffer != null ? Buffer.from(o.arrayBuffer) : Buffer.from(String(o.text ?? ""), "utf8");
    await fsp.writeFile(tmp, data);
    await fsp.rename(tmp, abs); // atômico: nunca sobra arquivo pela metade
    log("pasta do agente gravou:", path.basename(abs));
    return { written: abs };
  } catch (e) {
    return { error: String(e && e.message ? e.message : e) };
  }
});

// ---- [t64] OS OLHOS DO AGENTE — timeline:capture-frame (READ-ONLY) ------
// A IA captura o frame do FONTE no tempo T e OLHA antes de corrigir (o loop
// audit→capture→see→fix→re-audit do decreto). O DECODE é AQUI no main: o
// fonte é o ARQUIVO REGISTRADO em disco (localPath da mediaLibrary — Files
// NÃO atravessam IPC; o disco sobrevive ao restart), a decodificação é o
// próprio Chromium numa JANELA OCULTA dedicada (os MESMOS codecs do preview
// do dono — se o preview reproduz, a captura decoda; zero dependência nova,
// ffmpeg NÃO é dependência do app), o cache mora em userData/frame-cache e
// o rate-limit é UMA régua que os DOIS cérebros atravessam.
// Gêmeos citados (molde t60/pasta): os NÚMEROS vivem aqui E em
// src/lib/agent/eyes/frameCapture.ts (renderer/prova) — o verify-t64 bloco
// D prova que os dois lados carregam os MESMOS valores.
const CAPTURE_WIDTH_DEFAULT = 640; // d1 — 640 é o TETO (custo sob controle por construção)
const CAPTURE_WIDTH_MIN = 320;
const CAPTURE_WIDTH_MAX = 640;
const CAPTURE_JPEG_MAX_BYTES = 65536; // d2 — base64 ~87k chars, envelope da ponte 150k com folga 2x
const CAPTURE_QUALITY_LADDER = [0.82, 0.62, 0.45]; // d3 — escada adaptativa antes do honest-fail
const CAPTURE_RATE_MAX_DECODES = 8; // d4 — 'por turno': a janela cobre o turno interno e apara a rajada da ponte
const CAPTURE_RATE_WINDOW_MS = 180000;
const CAPTURE_TIME_QUANTUM_SEC = 0.5; // d5 — buckets [k*0,5; k+1) na chave do cache
const CAPTURE_CACHE_MAX_FILES = 200; // d6 — LRU honesto
const CAPTURE_CACHE_MAX_BYTES = 104857600;
const CAPTURE_DECODE_TIMEOUT_MS = 12000; // d10 — nada pendura o turno
const CAPTURE_VIDEO_EXTS = new Set(["mp4", "mkv", "webm", "mov", "avi", "m4v", "mpg", "mpeg", "3gp", "ogv"]);
const CAPTURE_IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "avif", "bmp"]); // poses do Dynamic Shorts também têm olhos

// o rate-limit: janela deslizante de DECODES (cache HIT não é trabalho — d4)
let captureBudget = { decodeTs: [], max: CAPTURE_RATE_MAX_DECODES, windowMs: CAPTURE_RATE_WINDOW_MS };
function captureBudgetTry(nowMs) {
  const windowStart = nowMs - captureBudget.windowMs;
  while (captureBudget.decodeTs.length > 0 && captureBudget.decodeTs[0] <= windowStart) captureBudget.decodeTs.shift();
  if (captureBudget.decodeTs.length >= captureBudget.max) {
    const retryInMs = Math.max(1, captureBudget.decodeTs[0] + captureBudget.windowMs - nowMs + 1);
    return {
      ok: false,
      error: `teto de ${captureBudget.max} capturas em ${Math.round(captureBudget.windowMs / 1000)}s atingido — faltam ${Math.ceil(retryInMs / 1000)}s; priorize os findings severity=erro ou reutilize frames já em cache`,
    };
  }
  captureBudget.decodeTs.push(nowMs);
  return { ok: true };
}

// mediaKey gêmeo da lib (FNV-1a x2 — estável entre sessões, muda com size/mtime)
function captureFnv1a(str, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
function captureMediaKey(localPath, size, mtimeMs) {
  const raw = `${localPath}|${size}|${mtimeMs}`;
  return captureFnv1a(raw, 0x811c9dc5) + captureFnv1a(raw, 0x9747b28c);
}
function captureCacheName(mediaKey, tFonte, width) {
  const halves = Math.max(0, Math.floor(tFonte / CAPTURE_TIME_QUANTUM_SEC));
  return `f${mediaKey}-t${halves}-w${width}.jpg`;
}
function captureCacheDir() {
  return path.join(getUserDataDir(), "frame-cache");
}

// LRU honesto do cache (d6): remove os mais velhos até caber nos tetos
async function captureCacheEvict(cacheDir) {
  try {
    const names = await fsp.readdir(cacheDir);
    const stats = [];
    for (const n of names) {
      const p = path.join(cacheDir, n);
      const s = await fsp.stat(p).catch(() => null);
      if (s && s.isFile()) stats.push({ p, size: s.size, mtimeMs: s.mtimeMs });
    }
    stats.sort((a, b) => a.mtimeMs - b.mtimeMs); // velho primeiro
    let total = stats.reduce((acc, x) => acc + x.size, 0);
    let count = stats.length;
    for (const s of stats) {
      if (count <= CAPTURE_CACHE_MAX_FILES && total <= CAPTURE_CACHE_MAX_BYTES) break;
      await fsp.rm(s.p, { force: true }).catch(() => {});
      count -= 1;
      total -= s.size;
    }
  } catch {
    /* diretório ausente — nada a evictar */
  }
}

// dimensões de um JPEG já no disco (parse SOF — sem decodificar de novo; o HIT devolve height REAL)
function captureJpegSize(buf) {
  try {
    let i = 2; // pula SOI
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i += 1; continue; }
      const marker = buf[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
  } catch {
    /* JPEG fora do padrão — height fica null (honesto) */
  }
  return { height: null, width: null };
}

// A página de captura: userData/frame-capture.html, escrita 1x — existe SÓ
// pra ser origem file:// (o vídeo file:// é mesma origem: canvas LIMPO, o
// toDataURL não morre de taint; zero mudança no packaging/files do builder).
const CAPTURE_PAGE_HTML =
  "<!doctype html><html><head><meta charset=\"utf-8\"><title>galaxycut frame capture</title></head><body></body></html>";
let captureWin = null;
async function capturePagePath() {
  const p = path.join(getUserDataDir(), "frame-capture.html");
  try {
    await fsp.access(p);
  } catch {
    await fsp.writeFile(p, CAPTURE_PAGE_HTML, "utf8");
  }
  return p;
}
function captureFileUrl(localPath) {
  const norm = String(localPath).replace(/\\/g, "/");
  return "file://" + encodeURI(norm).replace(/#/g, "%23").replace(/\?/g, "%3F");
}
async function captureDecodeWindow() {
  if (captureWin && !captureWin.isDestroyed()) return captureWin;
  captureWin = new BrowserWindow({
    show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true, webSecurity: true },
  });
  captureWin.on("closed", () => { captureWin = null; });
  const page = await capturePagePath();
  await captureWin.loadFile(page);
  return captureWin;
}
// O decode de UM frame: <video> (ou <img> pra poses) na janela oculta, seek,
// canvas com resize proporcional, toDataURL JPEG na qualidade pedida.
async function captureDecodeFrame(localPath, tFonte, width, quality) {
  const win = await captureDecodeWindow();
  const ext = path.extname(localPath).slice(1).toLowerCase();
  const isImage = CAPTURE_IMAGE_EXTS.has(ext);
  const fileUrl = captureFileUrl(localPath);
  const script = `(async () => {
    const src = ${JSON.stringify(fileUrl)};
    let w = 0, h = 0, drawable = null;
    if (${isImage}) {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("imagem não carregou")); img.src = src; });
      drawable = img; w = img.naturalWidth; h = img.naturalHeight;
    } else {
      const v = document.createElement("video");
      v.preload = "auto"; v.muted = true; v.src = src;
      await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error("metadata não carregou — codec não suportado pelo Chromium (o preview do app usa o mesmo decoder)")); });
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : ${tFonte};
      const t = Math.min(Math.max(${tFonte}, 0), Math.max(dur - 0.05, 0));
      await new Promise((res, rej) => { v.onseeked = res; v.onerror = () => rej(new Error("seek falhou")); v.currentTime = t; });
      drawable = v; w = v.videoWidth; h = v.videoHeight;
    }
    if (!(w > 0) || !(h > 0)) throw new Error("sem faixa visual decodável (só áudio?)");
    const scale = ${width} / w;
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    c.getContext("2d").drawImage(drawable, 0, 0, c.width, c.height);
    return { dataUrl: c.toDataURL("image/jpeg", ${quality}), width: c.width, height: c.height };
  })()`;
  let timer = null;
  try {
    const out = await Promise.race([
      win.webContents.executeJavaScript(script, true),
      new Promise((_, rej) => {
        timer = setTimeout(() => rej(new Error(`decode passou de ${Math.round(CAPTURE_DECODE_TIMEOUT_MS / 1000)}s (vídeo pesado ou codec exótico)`)), CAPTURE_DECODE_TIMEOUT_MS);
      }),
    ]);
    const dataUrl = String((out || {}).dataUrl || "");
    const b64 = dataUrl.split(",")[1] || "";
    if (!b64) throw new Error("toDataURL vazio — frame não desenhável");
    return { base64: b64, width: (out || {}).width, height: (out || {}).height };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

ipcMain.handle("timeline:capture-frame", async (_ev, opts) => {
  const o = opts && typeof opts === "object" ? opts : {};
  if (typeof o.localPath !== "string" || !o.localPath.trim()) return { ok: false, error: "localPath obrigatório (o caminho do FONTE em disco — o renderer resolve o clipe e manda só isso)" };
  if (typeof o.tFonte !== "number" || !Number.isFinite(o.tFonte) || o.tFonte < 0) return { ok: false, error: "tFonte inválido (segundos DENTRO do fonte, >= 0)" };
  const width = Math.min(CAPTURE_WIDTH_MAX, Math.max(CAPTURE_WIDTH_MIN, Math.round(typeof o.width === "number" && Number.isFinite(o.width) ? o.width : CAPTURE_WIDTH_DEFAULT)));
  const ext = path.extname(o.localPath).slice(1).toLowerCase();
  if (!CAPTURE_VIDEO_EXTS.has(ext) && !CAPTURE_IMAGE_EXTS.has(ext)) {
    return { ok: false, error: `extensão .${ext || "?"} não é mídia visual (vídeo/imagen) — o fonte precisa decodar um frame` };
  }
  let st;
  try {
    st = await fsp.stat(o.localPath);
  } catch {
    return { ok: false, error: `fonte não encontrada no disco: ${o.localPath}` };
  }
  const mediaKey = captureMediaKey(o.localPath, st.size, Math.round(st.mtimeMs));
  const cacheDir = captureCacheDir();
  const cacheFile = path.join(cacheDir, captureCacheName(mediaKey, o.tFonte, width));
  // HIT não conta no rate-limit (d4: cache não é trabalho) e NÃO decoda nada
  if (fs.existsSync(cacheFile)) {
    try {
      const buf = await fsp.readFile(cacheFile);
      const dims = captureJpegSize(buf);
      return { ok: true, frame: { mime: "image/jpeg", width: dims.width || width, height: dims.height, sizeBytes: buf.length, base64: buf.toString("base64"), cached: true } };
    } catch {
      /* cache corrompido — cai no decode de verdade e regrava */
    }
  }
  const gate = captureBudgetTry(Date.now());
  if (gate.ok !== true) return { ok: false, error: gate.error };
  let decodeError = null;
  for (let attempt = 0; attempt < CAPTURE_QUALITY_LADDER.length; attempt++) {
    const quality = CAPTURE_QUALITY_LADDER[attempt];
    let r;
    try {
      r = await captureDecodeFrame(o.localPath, o.tFonte, width, quality);
    } catch (e) {
      decodeError = String(e && e.message ? e.message : e);
      break; // codec/seek falhou — qualidade menor não salva; honest-fail já
    }
    const buf = Buffer.from(r.base64, "base64");
    if (buf.length <= CAPTURE_JPEG_MAX_BYTES) {
      try {
        await fsp.mkdir(cacheDir, { recursive: true });
        const tmp = cacheFile + ".gctmp";
        await fsp.writeFile(tmp, buf);
        await fsp.rename(tmp, cacheFile); // atômico, molde export:saveat/pasta:write
        await captureCacheEvict(cacheDir); // LRU depois de gravar (o novo é fresco — nunca sai)
      } catch {
        /* cache falhou — o frame ainda é entregue (cache é otimização, não lei) */
      }
      return { ok: true, frame: { mime: "image/jpeg", width: r.width, height: r.height, sizeBytes: buf.length, base64: r.base64, cached: false } };
    }
  }
  if (decodeError) return { ok: false, error: `decode falhou: ${decodeError}` };
  return { ok: false, error: `frame denso demais em ${width}px — mesmo na última qualidade (${CAPTURE_QUALITY_LADDER[CAPTURE_QUALITY_LADDER.length - 1]}) passa de ${CAPTURE_JPEG_MAX_BYTES}B; capture com width ${CAPTURE_WIDTH_MIN}` };
});

// fetch sem restrições de CORS no processo principal (Ollama e provedores localhost)
ipcMain.handle("net:fetch", async (_ev, url, options) => {
  try {
    const u = new URL(String(url));
    // segurança: só http/https, e hosts locais OU qualquer host com métodos simples (mesmo modelo de risco de um fetch web normal)
    if (!/^https?:$/.test(u.protocol)) return { ok: false, status: 0, error: "protocolo inválido" };
    const init = {
      method: (options?.method || "GET").toUpperCase(),
      headers: options?.headers || {},
    };
    if (init.method !== "GET" && init.method !== "HEAD" && options?.body != null) {
      init.body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
    }
    // [t6/P0-b] timeout OPT-IN por chamada (mata o hang do bug 2 no lado main):
    // quem pede (llmClient/providers, na fase de execução) passa options.timeoutMs —
    // ex.: cloud 120000, Ollama frio 300000 (defaults por provedor do t5).
    // Sem timeoutMs o comportamento fica como hoje (pulls de modelo via shell:run intactos).
    const tms = Number(options?.timeoutMs) > 0 ? Number(options.timeoutMs) : 0;
    if (tms > 0 && typeof AbortSignal?.timeout === "function") {
      init.signal = AbortSignal.timeout(tms);
    }
    const res = await fetch(u.toString(), init);
    const text = await res.text();
    return { ok: res.ok, status: res.status, body: text };
  } catch (e) {
    return { ok: false, status: 0, error: String(e) };
  }
});

// ---------- [t28-c] MODO PONTE — o main é o TRANSPORTE (spec t30 §2) ----------
// FRONTERIA DECLARADA (molde t32-C4): o main POLLA o relay (fetch do Node,
// sem CORS — a mesma liberdade do net:fetch t19), encaminha cada comando ao
// RENDERER por IPC "ponte:command" e posta o resultado de volta. O main
// NUNCA executa tools: a EXECUÇÃO é do renderer (bridge → o MESMO
// createToolExecutor — gates t24, plano, reversão t25). O bridge fica
// deliberadamente FORA do artefato compilado (scripts/build-ponte-main.mjs).
//
// O wire é ESTRUTURAL nesta fase (t28): nada no renderer ativa o transporte
// main-side ainda — o poller renderer-side da t30 segue no comando; a
// integração completa (C5) troca o fetchImpl do renderer por estes canais.
// Sem o artefato compilado, o main declara honestamente a indisponibilidade
// (a ponte continua funcionando pelo renderer, como hoje).

// artefato compilado (layouts que o tsc já produziu na casa — molde L2 resiliente)
const PONTE_MAIN_ENTRY_CANDIDATES = [
  "ponte/agent/ponte/pollHost.js",
  "ponte/pollHost.js",
  "ponte/lib/agent/ponte/pollHost.js",
  "ponte/src/lib/agent/ponte/pollHost.js",
];
const ponteMainEntry = PONTE_MAIN_ENTRY_CANDIDATES.find((c) => fs.existsSync(path.join(__dirname, c)));

let ponteMainLib = null; // { createPontePollHost }
let ponteAuditLib = null; // { createPonteAuditWriter }
let ponteProtocolLib = null; // { PONTE_AUDIT_FILE, PONTE_AUDIT_MAX_BYTES }
if (ponteMainEntry) {
  try {
    const ponteDir = path.dirname(path.join(__dirname, ponteMainEntry));
    ponteMainLib = require(path.join(__dirname, ponteMainEntry));
    ponteAuditLib = require(path.join(ponteDir, "relayClient.js"));
    ponteProtocolLib = require(path.join(ponteDir, "protocol.js"));
  } catch (e) {
    log("ponte: artefato main-side presente mas quebrado —", String(e));
    ponteMainLib = null;
  }
} else {
  log("ponte: artefato main-side ausente neste build (rode scripts/build-ponte-main.mjs) — transporte da ponte segue no renderer");
}

/** Timeout do fetch de transporte (poll/result são trocas curtas; hang = offline honesto). */
const PONTE_FETCH_TIMEOUT_MS = 30_000;
/** Janela que o renderer tem para responder um comando (o lease do relay é 120s —
 *  vencida, o resultado honesto de erro é postado e o lease cobre a reentrega). */
const PONTE_RENDERER_TIMEOUT_MS = 120_000;

/** fetch do Node com timeout — compatível com o contrato {status, json()} do relayClient. */
async function ponteFetch(url, init) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(PONTE_FETCH_TIMEOUT_MS) });
  return res;
}

const ponteTransport = {
  host: null, // handle do pollHost corrente
  pending: new Map(), // id → { resolve, timer } — resultados esperados do renderer
  auditWriter: null, // escritor do ponte-log.jsonl (camada 5)
};

function ponteSend(channel, payload) {
  if (win && !win.isDestroyed()) {
    try {
      win.webContents.send(channel, payload);
    } catch (e) {
      log("ponte: falha enviando IPC", channel, String(e));
    }
  }
}

/** Encaminha UM comando ao renderer e aguarda o "ponte:result" dele. */
function ponteForwardToRenderer(cmd) {
  return new Promise((resolve) => {
    const entry = { resolve, timer: null };
    ponteTransport.pending.set(cmd.id, entry);
    entry.timer = setTimeout(() => {
      if (ponteTransport.pending.delete(cmd.id)) {
        resolve({
          id: cmd.id,
          ok: false,
          error: `renderer não respondeu ao comando #${cmd.id} em ${PONTE_RENDERER_TIMEOUT_MS / 1000}s`,
        });
      }
    }, PONTE_RENDERER_TIMEOUT_MS);
    ponteSend("ponte:command", cmd);
  });
}

/** JSONL de auditoria em userData (camada 5): linha JÁ FORMATADA pelo renderer
 *  (ponteAuditLine — campos fixos, token SEM campo por construção). */
function ponteAuditAppend(line) {
  try {
    if (!ponteTransport.auditWriter && ponteAuditLib && ponteProtocolLib) {
      const file = path.join(getUserDataDir(), ponteProtocolLib.PONTE_AUDIT_FILE || "ponte-log.jsonl");
      const rotated = `${file}.1`;
      ponteTransport.auditWriter = ponteAuditLib.createPonteAuditWriter({
        appendLine: (l) => fs.appendFileSync(file, `${l}\n`),
        rotate: () => {
          try {
            fs.rmSync(rotated, { force: true });
            fs.renameSync(file, rotated);
          } catch {
            /* melhor esforço — o arquivo novo recomeça */
          }
        },
        maxBytes: ponteProtocolLib.PONTE_AUDIT_MAX_BYTES,
      });
      log("ponte: auditoria JSONL em", file);
    }
    if (ponteTransport.auditWriter) ponteTransport.auditWriter.write(String(line));
  } catch (e) {
    log("ponte: auditoria falhou (transporte segue) —", String(e));
  }
}

ipcMain.handle("ponte:host-start", async (_ev, cfg) => {
  if (!ponteMainLib) {
    return { ok: false, error: "transporte main-side não compilado neste build (scripts/build-ponte-main.mjs)" };
  }
  if (typeof cfg?.relayUrl !== "string" || !/^https?:\/\//i.test(cfg.relayUrl)) {
    return { ok: false, error: "relayUrl inválida (http/https obrigatório)" };
  }
  if (typeof cfg?.agentToken !== "string" || cfg.agentToken.length === 0) {
    return { ok: false, error: "agentToken obrigatório (o pareamento mora no renderer)" };
  }
  if (ponteTransport.host && ponteTransport.host.snapshot().running === true) {
    return { ok: false, error: "transporte main-side já ativo (pare antes)" };
  }
  const host = ponteMainLib.createPontePollHost({
    relayUrl: cfg.relayUrl,
    agentToken: cfg.agentToken,
    fetchImpl: ponteFetch,
    executeCommand: ponteForwardToRenderer,
    onLink: (snap) => ponteSend("ponte:link", snap),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  const started = host.start();
  ponteTransport.host = host;
  log(`ponte: transporte main-side ${started.started === true ? "ligado" : `não ligou (${started.reason ?? "?"})`} →`, cfg.relayUrl);
  return { ok: started.started, reason: started.reason ?? null };
});

ipcMain.handle("ponte:host-stop", async () => {
  if (ponteTransport.host) ponteTransport.host.stop();
  return { ok: true };
});

ipcMain.handle("ponte:host-status", async () => {
  if (!ponteTransport.host) return { ok: false, error: "transporte main-side não iniciado" };
  return { ok: true, state: ponteTransport.host.snapshot() };
});

ipcMain.handle("ponte:result", async (_ev, payload) => {
  const id = payload && typeof payload.id === "number" ? payload.id : null;
  if (id === null) return { ok: false, error: "payload sem id" };
  const entry = ponteTransport.pending.get(id);
  if (!entry) {
    return { ok: false, error: `resultado #${id} sem comando pendente (dedup do bridge já serviu?)` };
  }
  clearTimeout(entry.timer);
  ponteTransport.pending.delete(id);
  entry.resolve(payload);
  return { ok: true };
});

ipcMain.handle("ponte:audit", async (_ev, line) => {
  if (typeof line !== "string" || line.length === 0) {
    return { ok: false, error: "linha de auditoria vazia" };
  }
  ponteAuditAppend(line);
  return { ok: true };
});

// parada graciosa no encerramento: o comando em curso termina e posta; o resto
// espera o lease do relay na próxima sessão (nada se perde, nada executa 2×)
app.on("before-quit", () => {
  if (ponteTransport.host) ponteTransport.host.stop();
  // [t64] a janela oculta dos olhos morre com o app (recriada sob demanda)
  if (captureWin && !captureWin.isDestroyed()) captureWin.destroy();
});

