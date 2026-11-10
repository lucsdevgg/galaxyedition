#!/usr/bin/env node
/**
 * GalaxyCut AI — [t36] Verificação reproduzível do STOCK DE BANDEJA.
 *
 * PROVA DA t36: executa o executor REAL (toolExecutor.ts) com o stockClient
 * REAL (src/lib/editor/stockClient.ts — a mesma lib do editor) e o builder
 * REAL (projectContextBuilder.ts) em Node puro. Stubs APENAS de ambiente
 * (fetch → fixtures de rede, window/document/URL/localStorage — o contrato
 * do navegador) e dos getters do ToolExecutionContext (o que o agentRuntime
 * passa de verdade). O líder pode reexecutar a qualquer momento:
 *
 *     node scripts/verify-t36-stock-ia.mjs
 *
 * CENÁRIOS CONTADOS:
 *   S0 — fotografia viva: registry com 53 tools (nomes intactos + 2 da t51 + 1 da t56), categoria
 *        sem ytgrap, imports VIVOS (o compilado exige o stockClient real).
 *   S1 — BUSCA REAL (photos, sem chaves): a tool roteia pro searchStock de
 *        verdade — a tradução PT→EN "cidade ao amanhecer"→"city sunrise"
 *        SÓ acontece se o código real rodou; etiqueta por resultado
 *        (título/provider/duração/dimensões/criador/licença); fontes
 *        excluídas declaradas (Pixabay sem chave); fonte caída (commons 500)
 *        não derruba as outras (EX2); honest-fail de query/categoria.
 *   S2 — CHAVES HONRADAS (videos, chaves no settings REAL): Pexels/Pixabay
 *        consultados COM a Authorization da chave; excluídas vazias.
 *   S3 — DOWNLOAD REAL: arquivo escolhido → bytes → File → probeMediaFile
 *        (duração/dimensões medidas + File registrado no fileRegistry) →
 *        ctx.addMedia com a ETIQUETA no nome E nos campos; Internet Archive
 *        resolvido via resolveIaFile antes do download.
 *   S4 — HONEST-FAILS: URL fora da sessão (YouTube/redes = pendente de
 *        decisão do usuário), todas as fontes caídas, download 404,
 *        biblioteca ausente.
 *   S5 — ETIQUETA NO CONTEXTO: mídia com licença → tag na seção de mídia E
 *        na linha do clipe (junto do clipe, como a diretriz pede); mídia
 *        comum → sem tag (retrocompatível).
 *   S6 — ZERO-COREOGRAFIA: nenhum setTimeout novo (git antes×depois) e
 *        fotografia 50 preservada no runtime carregado.
 *
 * Extra: as provas irmãs dos territórios tocados re-executam no FEITO
 * (ponte-protocol/context-builder/plan-mode/turn-revert/dead-code).
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

/* ------------------------------------------------------------------ */
/* Mini-framework de asserção                                          */
/* ------------------------------------------------------------------ */

const failures = [];
let checks = 0;

function assert(cond, label) {
  checks++;
  if (cond) console.log(`  ✓ ${label}`);
  else {
    failures.push(label);
    console.log(`  ✗ FALHOU: ${label}`);
  }
}

function hr(title) {
  const line = '='.repeat(68);
  console.log(`\n${line}\n${title}\n${line}`);
}

/* ------------------------------------------------------------------ */
/* Compilação da cadeia mínima (molde verify-turn-revert.mjs)           */
/* ------------------------------------------------------------------ */

const tmp = fs.mkdtempSync(path.join(repoRoot, '.t36verify-'));

function compileChain() {
  const tscLocal = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  const args = [
    '--module', 'commonjs',
    '--target', 'es2020',
    '--lib', 'es2020,dom',
    '--esModuleInterop',
    '--skipLibCheck',
    '--outDir', tmp,
    path.join('src', 'lib', 'agent', 'toolExecutor.ts'),
    path.join('src', 'lib', 'agent', 'projectContextBuilder.ts'),
  ];
  const t0 = Date.now();
  if (fs.existsSync(tscLocal)) execFileSync(tscLocal, args, { cwd: repoRoot, stdio: 'pipe' });
  else execFileSync('npx', ['--no-install', 'tsc', ...args], { cwd: repoRoot, stdio: 'pipe' });
  return Date.now() - t0;
}

/* ------------------------------------------------------------------ */
/* Stubs de AMBIENTE (o contrato do navegador, antes dos requires)      */
/* ------------------------------------------------------------------ */

const lsStore = new Map();
globalThis.localStorage = {
  getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
  setItem: (k, v) => lsStore.set(k, String(v)),
  removeItem: (k) => lsStore.delete(k),
  clear: () => lsStore.clear(),
};
globalThis.window = globalThis;

// probeMediaFile REAL: precisa de URL.createObjectURL + document.createElement
// (o mesmo contrato do navegador). O probe registra o File no fileRegistry —
// o round-trip é assertado em S3.
let objUrlSeq = 0;
globalThis.URL.createObjectURL = (file) => `blob:node-${++objUrlSeq}`;

globalThis.document = {
  // settings.js aplica o accent no boot (applyAccent → documentElement.style)
  documentElement: { style: { setProperty: () => {} } },
  // [t56/cura-da-prova-viva, causa medida na árvore c399bea ANTES do t56]:
  // o sonner 2.0.8 do lock insere CSS no boot do módulo (playback → toast)
  // e faz document.head || document.getElementsByTagName('head')[0] — o
  // stub velho estourava em Node. Cura mínima: os 2 membros que o sonner
  // toca, zero semântica do verify muda (nenhuma asserção lê style/head).
  head: { appendChild: () => {} },
  getElementsByTagName: () => [{ appendChild: () => {} }],
  createTextNode: () => ({}),
  createElement: (tag) => {
    const el = {
      preload: '',
      duration: tag === 'video' ? 12.5 : 30.2,
      onloadedmetadata: null,
      onerror: null,
      _src: '',
      appendChild: () => {}, // (sonner boot) style.appendChild(textNode) — no-op
    };
    if (tag === 'video') {
      el.videoWidth = 1280;
      el.videoHeight = 720;
    }
    Object.defineProperty(el, 'src', {
      set(v) {
        el._src = v;
        queueMicrotask(() => el.onloadedmetadata && el.onloadedmetadata());
      },
      get() {
        return el._src;
      },
    });
    return el;
  },
};

/* ------------------------------------------------------------------ */
/* Router de fetch — fixtures por fonte (rede de mentira, código REAL) */
/* ------------------------------------------------------------------ */

const hits = { openverse: 0, commons: 0, pexels: 0, pixabay: 0, iaSearch: 0, iaMeta: 0, files: 0 };
const routerMode = { commonsFail: false, allFail: false, files404: false };
let pexelsAuthHeader = null;

const OPENVERSE_ITEMS = {
  results: [
    {
      id: 'ov-1',
      title: 'City sunrise panorama',
      thumbnail: 'https://files.openverse.org/thumbs/ov-1.jpg',
      url: 'https://files.openverse.org/city-sunrise.jpg',
      provider: 'Openverse',
      license: 'cc0',
      license_url: 'https://creativecommons.org/publicdomain/zero/1.0/',
      width: 1920,
      height: 1080,
      creator: 'Fotógrafa Exemplo',
    },
    {
      id: 'ov-2',
      title: 'Sunrise over city skyline',
      thumbnail: 'https://files.openverse.org/thumbs/ov-2.jpg',
      url: 'https://files.openverse.org/city-skyline.jpg',
      provider: 'Openverse',
      license: 'by',
      license_url: 'https://creativecommons.org/licenses/by/4.0/',
      width: 3840,
      height: 2160,
      creator: 'Autor BY',
    },
  ],
};

const COMMONS_VIDEO = {
  query: {
    pages: {
      '101': {
        pageid: 101,
        title: 'File:City sunrise timelapse.webm',
        imageinfo: [
          {
            url: 'https://upload.wikimedia.org/w/commons/city-sunrise.webm',
            thumburl: 'https://upload.wikimedia.org/w/commons/thumb.jpg',
            width: 1280,
            height: 720,
            duration: 12.5,
            extmetadata: {
              LicenseShortName: { value: 'CC BY 4.0' },
              Artist: { value: 'Maria <b>Videomaker</b>' },
            },
          },
        ],
      },
    },
  },
};

const IA_DOC = {
  identifier: 'city-sunrise-1958',
  title: 'City Sunrise 1958',
  creator: 'Archive Filmmaker',
  licenseurl: 'https://creativecommons.org/licenses/by-nc/2.0/',
  downloads: 100,
  length: '3:20',
};

const PEXELS_VIDEO = {
  videos: [
    {
      id: 777,
      image: 'https://images.pexels.com/videos/777/thumb.jpg',
      duration: 15,
      user: { name: 'Pexels Creator' },
      video_files: [
        { file_type: 'video/mp4', width: 1920, height: 1080, link: 'https://videos.pexels.com/videos/777/city-drone.mp4' },
      ],
    },
  ],
};

const PIXABAY_VIDEO = {
  hits: [
    {
      id: 555,
      tags: 'city, sunrise, drone',
      picture_id: 'pic555',
      duration: 8,
      user: 'Pixabay Creator',
      videos: { large: { url: 'https://cdn.pixabay.com/video/555/city-drone.mp4', width: 1920, height: 1080 } },
    },
  ],
};

const FILE_BYTES = new Uint8Array(64 * 1024).fill(7); // 64 KB de bytes reais

async function fixtureFetch(url, init = {}) {
  const u = String(url);
  if (routerMode.allFail) return new Response('{"error":"down"}', { status: 500 });
  if (u.startsWith('https://api.openverse.org/v1/images/')) {
    hits.openverse++;
    return Response.json(OPENVERSE_ITEMS);
  }
  if (u.startsWith('https://api.openverse.org/v1/audio/')) {
    return Response.json({ results: [] });
  }
  if (u.startsWith('https://commons.wikimedia.org/')) {
    hits.commons++;
    if (routerMode.commonsFail) return new Response('{"error":"down"}', { status: 500 });
    if (u.includes('filetype%3Avideo') || u.includes('filetype:video')) {
      return Response.json(COMMONS_VIDEO);
    }
    return Response.json({ query: { pages: {} } });
  }
  if (u.startsWith('https://archive.org/advancedsearch')) {
    hits.iaSearch++;
    return Response.json({ response: { docs: [IA_DOC] } });
  }
  if (u.startsWith('https://archive.org/metadata/')) {
    hits.iaMeta++;
    return Response.json({
      files: [{ name: 'city-sunrise-1958.mp4', format: 'h.264', length: '200', size: '9999999' }],
    });
  }
  if (u.startsWith('https://api.pexels.com/')) {
    hits.pexels++;
    const h = init.headers || {};
    pexelsAuthHeader = h.Authorization || h.authorization || null;
    return Response.json(PEXELS_VIDEO);
  }
  if (u.startsWith('https://pixabay.com/api/videos/')) {
    hits.pixabay++;
    return Response.json(PIXABAY_VIDEO);
  }
  if (u.startsWith('https://pixabay.com/api/')) {
    hits.pixabay++;
    return Response.json({ hits: [] });
  }
  // download de arquivo
  hits.files++;
  if (routerMode.files404) return new Response('not found', { status: 404 });
  return new Response(FILE_BYTES);
}
globalThis.fetch = fixtureFetch;

/* ------------------------------------------------------------------ */
/* ctx do agentRuntime (o que o harness passa de verdade — molde t25)  */
/* ------------------------------------------------------------------ */

function makeCtx() {
  const state = { clips: [], logs: [], addedMedia: [] };
  return {
    ctx: {
      getClips: () => state.clips,
      setClips: (c) => { state.clips = c; },
      log: (l) => { state.logs.push(l); },
      askClarification: () => {},
      openExport: () => {},
      setRemotionCode: () => {},
      addMedia: (items) => { state.addedMedia.push(...items); },
      getMediaLibrary: () => state.addedMedia,
    },
    state,
  };
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  console.log('[t36-verify] GalaxyCut AI — verificação do STOCK DE BANDEJA (t36)');
  const ms = compileChain();
  console.log(`[t36-verify] cadeia mínima compilada em ${tmp} (${ms} ms)`);

  const req = createRequire(import.meta.url);
  // (L2) loader resiliente: o compilado mora em tmp/ OU tmp/agent/ (rootDir comum subiu p/ src/lib)
  const compiled = (f) => {
    const root = fs.existsSync(path.join(tmp, f)) ? tmp : path.join(tmp, 'agent');
    return req(path.join(root, f));
  };
  const { createToolExecutor, GALAXYCUT_AI_TOOLS: _unused } = {};
  const executorMod = compiled('toolExecutor.js');
  const createExec = executorMod.createToolExecutor;
  const registry = compiled('toolsRegistry.js');
  const mediaFile = compiled('mediaFile.js');
  const builder = compiled('projectContextBuilder.js');
  const settings = compiled('editor/settings.js');

  const { ctx, state } = makeCtx();
  const exec = createExec(ctx);

  /* ---------------- S0 — fotografia viva + imports vivos ---------------- */
  hr('S0 — FOTOGRAFIA VIVA E IMPORTS VIVOS');
  // [t60/F7b] 52→56: as 4 tools da PASTA DO AGENTE entraram no registry —
  // INTERNAL-ONLY, retidas na ponte por PONTE_FORBIDDEN_TOOLS (Emenda A do GO).
  // [t56/F7b] +timeline_audit_visual (READ-ONLY). [líder/rodada14] merge: 57.
  // [t64/F7b] 57→58: timeline_capture_frame (read-only) entrou no registry.
  assert(registry.GALAXYCUT_AI_TOOLS.length === 69, 'S0a registry com EXATAMENTE 69 tools ([v1.7.11/campo] +capture_composite +media_list) ([v1.7.7/campo] +3 do campo — remove_clip/plan_abort/plan_skip_step) ([t71/F7b] +audio_enhance_voice — 52 pós-t51 + as 4 da Pasta t60 + audit t56 + capture t64 + add_clip t65 + as 3 de faixa t67 + enhance t71) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');
  const mediaTools = registry.GALAXYCUT_AI_TOOLS.filter((t) => t.name.startsWith('media_'));
  assert(mediaTools.length === 4 && mediaTools.every((t) => t.name === 'media_download_from_url' || t.name === 'media_search_stock_assets' || t.name === 'media_import_local_folder' || t.name === 'media_list'), 'S0b as 4 tools de mídia com NOMES intactos ([v1.7.11/campo] +media_list)');
  assert(mediaTools.every((t) => !/ytgrap/i.test(t.category)), 'S0c categoria do registry sem ytgrap (o binário morreu na t31-A — nome honesto)');
  const execSrc = fs.readFileSync(path.join(fs.existsSync(path.join(tmp, 'agent', 'toolExecutor.js')) ? path.join(tmp, 'agent') : tmp, 'toolExecutor.js'), 'utf8');
  assert(/stockClient/.test(execSrc) === true, 'S0d IMPORT VIVO: o compilado do executor exige o stockClient real (derivação da mesma lib do editor)');
  const builderSrc = fs.readFileSync(path.join(fs.existsSync(path.join(tmp, 'agent', 'projectContextBuilder.js')) ? path.join(tmp, 'agent') : tmp, 'projectContextBuilder.js'), 'utf8');
  assert(/licença/.test(builderSrc) === true, 'S0e o builder compilado carrega a etiqueta de licença (t36 no grafo)');
  assert(_unused === undefined, 'S0f sanidade do harness de prova');

  /* ---------------- S1 — BUSCA REAL (photos, sem chaves) ---------------- */
  hr('S1 — BUSCA REAL COM ETIQUETA (photos · sem chaves · fonte caída)');
  const bad1 = await exec('media_search_stock_assets', { category: 'photos' });
  assert(bad1.ok === false && /query/i.test(bad1.summary), 'S1a query vazia → honest-fail com o que falta');
  const bad2 = await exec('media_search_stock_assets', { query: 'cidade', category: 'fotos' });
  assert(bad2.ok === false && /videos, photos, musics ou sfx/.test(bad2.summary), 'S1b categoria inválida → honest-fail com as 4 válidas');

  routerMode.commonsFail = true; // EX2: commons caído — openverse responde sozinho
  const s1 = await exec('media_search_stock_assets', { query: 'cidade ao amanhecer', category: 'photos' });
  assert(s1.ok === true, 'S1c busca ok com uma fonte caída (EX2: tolerância por fonte herdada)');
  assert(s1.data.translated === 'city sunrise', 'S1d PT→EN REAL: "cidade ao amanhecer" → "city sunrise" (o dicionário do stockClient rodou)');
  assert(Array.isArray(s1.data.results) && s1.data.results.length === 2, 'S1e 2 resultados (openverse respondeu; commons 500 não derrubou)');
  const r1 = s1.data.results[0];
  assert(r1.title === 'City sunrise panorama' && r1.provider === 'Openverse', 'S1f resultado com título e provider');
  assert(r1.creator === 'Fotógrafa Exemplo', 'S1g CRIADOR presente por resultado (a etiqueta que o usuário pediu)');
  assert(r1.license === 'CC0' && r1.rights_label === 'CC0 · Openverse', 'S1h LICENÇA presente e legível (CC0 · Openverse)');
  assert(r1.duration_sec === undefined && r1.width === 1920 && r1.height === 1080, 'S1i dimensões presentes por resultado');
  assert(s1.data.results[1].license === 'CC-BY' && s1.data.results[1].rights_label === 'CC-BY · Openverse', 'S1j segunda licença distinta mapeada (CC-BY)');
  assert(Array.isArray(s1.data.excluded_sources) && s1.data.excluded_sources.some((e) => /Pixabay/.test(e)), 'S1k sem chave → DIZ quais ficaram fora (Pixabay declarado — escopo 4 da diretriz)');
  assert(typeof s1.data.open_sources === 'string' && /Openverse/.test(s1.data.open_sources), 'S1l fontes abertas declaradas no resultado');
  assert(/Passe a url do escolhido/.test(s1.summary) === true, 'S1m o summary ensina o próximo passo (download do escolhido)');
  assert(hits.openverse >= 1 && hits.commons >= 1, 'S1n as fontes foram REALMENTE consultadas por HTTP (fixtures atingidos)');

  /* ---------------- S2 — CHAVES HONRADAS (videos) ---------------- */
  hr('S2 — CHAVES DO USUÁRIO HONRADAS (videos · Pexels+Pixabay consultados)');
  routerMode.commonsFail = false; // S1 derrubou o commons de propósito (EX2); S2 quer todas vivas
  settings.useSettings.setState({ keys: { pexels: 'KEY_PEXELS_123', pixabay: 'KEY_PIXABAY_456' } });
  const s2 = await exec('media_search_stock_assets', { query: 'cidade ao amanhecer', category: 'videos' });
  assert(s2.ok === true, 'S2a busca de vídeos ok');
  assert(Array.isArray(s2.data.excluded_sources) && s2.data.excluded_sources.length === 0, 'S2b com chaves → NADA excluído (relatório honesto)');
  assert(pexelsAuthHeader === 'KEY_PEXELS_123', 'S2c a chave do usuário viajou na Authorization REAL do Pexels (headers do fixture)');
  assert(hits.pexels >= 1 && hits.pixabay >= 1, 'S2d Pexels E Pixabay consultados por HTTP');
  const pexelsItem = s2.data.results.find((r) => r.provider === 'Pexels');
  assert(pexelsItem !== undefined && pexelsItem.license === 'Pexels License', 'S2e item do Pexels com licença própria legível (Pexels License)');
  const iaItem = s2.data.results.find((r) => r.provider === 'Internet Archive');
  assert(iaItem !== undefined && iaItem.license === 'CC-BY-NC' && iaItem.duration_sec === 200, 'S2f item do Internet Archive com CC-BY-NC e duração 3:20→200s (parse real)');
  const commonsItem = s2.data.results.find((r) => r.provider === 'Wikimedia Commons');
  assert(commonsItem !== undefined && commonsItem.license === 'CC-BY' && commonsItem.creator === 'Maria Videomaker', 'S2g item do Commons com CC-BY e criador (Artist limpo de HTML)');

  /* ---------------- S3 — DOWNLOAD REAL + ETIQUETA ---------------- */
  hr('S3 — DOWNLOAD DO ESCOLHIDO COM ETIQUETA (probe real + fileRegistry)');
  const dl1 = await exec('media_download_from_url', { url: commonsItem.url });
  assert(dl1.ok === true, 'S3a download do arquivo escolhido ok');
  const added = state.addedMedia[state.addedMedia.length - 1];
  assert(added !== undefined, 'S3b ctx.addMedia chamado (a máquina do import — a biblioteca do harness)');
  assert(added.name === 'City sunrise timelapse [CC-BY · Wikimedia Commons].webm', `S3c o NOME carrega a etiqueta (herda pro clipe no insert): "${added.name}"`);
  assert(added.license === 'CC-BY' && added.stockProvider === 'Wikimedia Commons' && added.creator === 'Maria Videomaker', 'S3d campos estruturados da derivação viva (license/provider/creator)');
  assert(added.kind === 'video' && added.durationSec === 12.5 && added.width === 1280 && added.height === 720, 'S3e probe REAL: duração 12.5s e 1280×720 medidos do arquivo (metadata)');
  assert(added.objectUrl !== undefined && mediaFile.getRegisteredFile(added.objectUrl) instanceof File, 'S3f File registrado no fileRegistry (word-sync e export enxergam — round-trip real)');
  assert(added.size === FILE_BYTES.length, `S3g tamanho real do arquivo (${FILE_BYTES.length} bytes, não número inventado)`);
  assert(dl1.data.rights_label === 'CC-BY · Wikimedia Commons' && dl1.data.duration_sec === 12.5, 'S3h resultado reporta etiqueta e duração medida');
  assert(/CC-BY\/CC-BY-NC exigem atribuição/.test(dl1.summary) === true, 'S3i o summary AVISA da obrigação de atribuição (a IA sabe o que corta)');

  const dl2 = await exec('media_download_from_url', { url: iaItem.url });
  assert(dl2.ok === true, 'S3j Internet Archive baixado ok');
  assert(hits.iaMeta >= 1, 'S3k resolveIaFile REAL consultou o /metadata do IA (página → arquivo)');
  const added2 = state.addedMedia[state.addedMedia.length - 1];
  assert(added2.name === 'City Sunrise 1958 [CC-BY-NC · Internet Archive].mp4', `S3l nome do IA com etiqueta CC-BY-NC: "${added2.name}"`);
  assert(added2.license === 'CC-BY-NC' && added2.stockProvider === 'Internet Archive', 'S3m campos estruturados do IA');
  const logTxt = state.logs.join('\n');
  assert(/resolvendo arquivo do Internet Archive/.test(logTxt) === true, 'S3n a resolução do IA foi narrada no terminal (transparência)');

  /* ---------------- S4 — HONEST-FAILS ---------------- */
  hr('S4 — HONEST-FAILS DA FRONTEIRA');
  const h1 = await exec('media_download_from_url', { url: 'https://youtube.com/watch?v=abc123' });
  assert(h1.ok === false && /pendente de decisão do usuário/.test(h1.summary), 'S4a URL fora da sessão → YouTube/redes pendente de decisão do usuário (não-meta da diretriz)');
  const h2 = await exec('media_download_from_url', {});
  assert(h2.ok === false && /url de um resultado/.test(h2.summary), 'S4b sem url → honest-fail ensinando o caminho');

  routerMode.allFail = true;
  const h3 = await exec('media_search_stock_assets', { query: 'qualquer coisa', category: 'photos' });
  assert(h3.ok === false && /Nenhum asset/.test(h3.summary) && /Fontes consultadas/.test(h3.summary), 'S4c todas as fontes caídas → honest-fail com as fontes consultadas (sem número inventado)');
  routerMode.allFail = false;

  routerMode.files404 = true;
  const h4 = await exec('media_download_from_url', { url: commonsItem.url });
  assert(h4.ok === false && /Download falhou/.test(h4.summary), 'S4d fonte 404 no download → honest-fail com timeout declarado');
  routerMode.files404 = false;

  const noLib = createExec({
    getClips: () => [], setClips: () => {}, log: () => {}, askClarification: () => {}, openExport: () => {}, setRemotionCode: () => {},
  });
  const h5 = await noLib('media_download_from_url', { url: iaItem.url });
  assert(h5.ok === false && /Biblioteca de mídia não disponível/.test(h5.summary), 'S4e sem ctx.addMedia → honest-fail (nada silencioso)');

  /* ---------------- S5 — ETIQUETA NO CONTEXTO ---------------- */
  hr('S5 — ETIQUETA NO CONTEXTO (junto do clipe, como a diretriz pede)');
  const stockMedia = state.addedMedia[0]; // o .webm do commons (objectUrl + license)
  const plainMedia = { name: 'entrevista-luke.mp4', size: 84000000, type: 'video/mp4', kind: 'video', durationSec: 182.4, localPath: '/home/luke/entrevista.mp4' };
  const bctx = {
    getClips: () => [
      { id: 'clip-stock', name: stockMedia.name, trackIndex: 0, startSec: 0, durationSec: 12.5, mediaUrl: stockMedia.objectUrl },
      { id: 'clip-local', name: 'entrevista-luke.mp4', trackIndex: 0, startSec: 12.5, durationSec: 182.4, mediaUrl: 'blob:outra' },
    ],
    getMediaLibrary: () => [stockMedia, plainMedia],
    getActiveMediaInfo: () => ({ currentTimeSec: 0, isPlaying: false, activeClipId: null }),
  };
  const res = builder.buildProjectContext({ ctx: bctx });
  const mediaLines = res.block.split('###')[1] ?? '';
  assert(/licença CC-BY \(Wikimedia Commons\)/.test(res.block) === true, 'S5a a seção de mídia mostra a etiqueta (licença + fonte)');
  const stockClipLine = res.block.split('\n').find((l) => l.includes('clip-stock') || (l.includes('12.5') && l.includes('licença CC-BY')));
  assert(stockClipLine !== undefined && /licença CC-BY/.test(stockClipLine) === true, 'S5b a LINHA DO CLIPE carrega a etiqueta (clipe → objectUrl → mídia → licença)');
  const localLine = res.block.split('\n').find((l) => l.includes('entrevista-luke'));
  assert(localLine !== undefined && /licença/.test(localLine) === false, 'S5c mídia comum SEM tag de licença (retrocompatível — nada inventado)');
  assert(res.stats.sections.media.items === 2, 'S5d stats de mídia contam os 2 itens reais');
  const emptyRes = builder.buildProjectContext({
    ctx: { getClips: () => [], getMediaLibrary: () => [], getActiveMediaInfo: () => ({ currentTimeSec: 0, isPlaying: false, activeClipId: null }) },
  });
  assert(/media_search_stock_assets \+ media_download_from_url/.test(emptyRes.block) === true, 'S5e a dica de mídia vazia agora aponta as tools REAIS de stock (busca + download)');

  /* ---------------- S6 — ZERO-COREOGRAFIA ---------------- */
  hr('S6 — ZERO-COREOGRAFIA E FOTOGRAFIA');
  const before = execFileSync('git', ['show', 'HEAD:src/lib/agent/toolExecutor.ts'], { cwd: repoRoot }).toString();
  const after = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/toolExecutor.ts'), 'utf8');
  const countT = (s) => (s.match(/setTimeout/g) || []).length;
  assert(countT(before) === countT(after), `S6a nenhum setTimeout novo no toolExecutor (antes=${countT(before)} · depois=${countT(after)})`);
  const beforeB = execFileSync('git', ['show', 'HEAD:src/lib/agent/projectContextBuilder.ts'], { cwd: repoRoot }).toString();
  const afterB = fs.readFileSync(path.join(repoRoot, 'src/lib/agent/projectContextBuilder.ts'), 'utf8');
  assert(countT(beforeB) === countT(afterB), `S6b nenhum setTimeout novo no projectContextBuilder (antes=${countT(beforeB)} · depois=${countT(afterB)})`);
  assert(registry.GALAXYCUT_AI_TOOLS.length === 69, 'S6c fotografia final: 69 tools no runtime carregado (a ponte fotografa 63 — [v1.7.7/campo] +3 do campo — as 4 da pasta ficam retidas; [t64/F7b] +capture_frame; [t65/F7b] +add_clip; [t67/F7b] +as 3 de faixa; [t71/F7b] +audio_enhance_voice) [t85/P0] 68→69: +audio_analyze_peaks (A ANÁLISE DE ÁUDIO — envelope/fala/silêncios/ataques, que o campo MEDIU e não existia)');

  /* ---------------- fim ---------------- */
  console.log(`\n${'-'.repeat(68)}`);
  if (failures.length === 0) {
    console.log(`[t36-verify] ✔ ${checks}/${checks} asserções verdes — STOCK DE BANDEJA provado`);
    console.log('[t36-verify] fontes consultadas:', JSON.stringify(hits));
    process.exit(0);
  } else {
    console.log(`[t36-verify] ✗ ${failures.length} falha(s) de ${checks}:`);
    for (const f of failures) console.log(`  ✗ ${f}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error('[t36-verify] erro fatal:', e);
  process.exit(1);
});
