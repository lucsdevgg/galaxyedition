#!/usr/bin/env node
// POC G0 — R16/A.1 forced alignment CTC (wav2vec2 PT) — MEDIÇÃO re-executável.
//
// O que isto prova (o gate decretado no veredito mvsp5vyxglq6x):
//   (1) o modelo wav2vec2-large-xlsr-53-portuguese (reexport ONNX onnx-community) CARREGA
//       no backend WASM — o runtime do worker do app (onnxruntime-web, numThreads 1,
//       o MESMO binário wasm do CDN: sha256 d7de0972… conferido no relatório G0);
//   (2) o alinhamento da lib REAL (src/lib/editor/ctcAlign.ts, transpilada na hora
//       com o TypeScript do repo) medido contra o ground truth do corpus;
//   (3) a régua comparativa: o word-sync ATUAL do app (Xenova/whisper-base q8/wasm,
//       return_timestamps:'word', language 'pt' — a cadeia exata do worker,
//       subtitles.ts:229/278) no MESMO corpus — o antes e o depois na mesma mesa.
//
// Corpus: scripts/fixtures/g0/corpus-r16a1.wav — 11 palavras PT-BR por TTS com 0.30s
// de silêncio entre elas. Ground truth por ENVELOPE SUSTENTADO (o método completo
// documentado em ground-truth.json e docs/g0-r16a1-alinhamento.md).
//
// Uso:  node scripts/poc-r16a1-g0.mjs [dtype]   (dtype ∈ q4|q4f16|fp16|bnb4|fp32; default q4)
// 1ª vez: instala @huggingface/transformers@3.3.3 num sandbox local
// (scripts/.poc-g0-sandbox), baixa o modelo (q4 = 241MB, streaming em disco) e o
// whisper-base (80MB, cache FS da lib). Re-executar depois usa os caches.
//
// Saída: tabela por palavra + mediana/p90/máx de |Δstart| e |Δend| das duas pontas.

import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, statSync, createWriteStream } from "node:fs";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pipeline as pipe } from "node:stream/promises";
import path from "node:path";

const SELF = fileURLToPath(import.meta.url);
const IS_RUNNER = process.env.G0_RUNNER === "1";

// ------------------------------------------------------------------ launcher
// Os imports bare (onnxruntime-web/@huggingface/transformers) só resolvem a partir
// do sandbox — o script se COPIA pra lá e re-executa com G0_RUNNER=1.
if (!IS_RUNNER) {
  const repo = path.resolve(path.dirname(SELF), "..");
  const sandbox = path.join(repo, "scripts", ".poc-g0-sandbox");
  mkdirSync(sandbox, { recursive: true });
  if (!existsSync(path.join(sandbox, "package.json"))) {
    writeFileSync(path.join(sandbox, "package.json"), JSON.stringify({ name: "poc-g0-sandbox", private: true, version: "1.0.0" }));
  }
  if (!existsSync(path.join(sandbox, "node_modules", "@huggingface", "transformers", "package.json"))) {
    console.log("[sandbox] instalando @huggingface/transformers@3.3.3 (só na 1ª vez)…");
    const r = spawnSync("npm", ["install", "--no-audit", "--no-fund", "@huggingface/transformers@3.3.3"], { cwd: sandbox, stdio: "inherit" });
    if (r.status !== 0) throw new Error("npm install do sandbox falhou — confira a rede");
  }
  const selfCopy = path.join(sandbox, "poc-runner.mjs");
  copyFileSync(SELF, selfCopy);
  const r = spawnSync(process.execPath, [selfCopy, ...process.argv.slice(2)], {
    stdio: "inherit",
    env: { ...process.env, G0_RUNNER: "1", G0_REPO: repo },
  });
  process.exit(r.status ?? 1);
}

// ------------------------------------------------------------------ runner
const REPO = process.env.G0_REPO;
const SANDBOX = path.dirname(SELF);
const FIX = path.join(REPO, "scripts", "fixtures", "g0");
const DTYPE = process.argv[2] ?? "q4";
const MODEL_FILE = `onnx/model_${DTYPE}.onnx`;
const MODEL_URL = `https://huggingface.co/onnx-community/wav2vec2-large-xlsr-53-portuguese-ONNX/resolve/main/${MODEL_FILE}`;
const EXPECT_BYTES = { q4: 241222402, fp16: 631533482 }; // conferíveis por curl -sI

// Runtime WASM — o do worker do app. Em Node a lib usaria onnxruntime-node (cpu/cuda);
// a porta documentada da lib injeta o onnxruntime-web: globalThis[Symbol.for('onnxruntime')]
// (src/backends/onnx.js: "If the JS runtime exposes their own ONNX runtime, use it"),
// e as executionProviders vão por session_options (getSession só faz ??= — a porta
// medida no G0). O wasm do dist local é byte-idêntico ao do CDN do app.
// (imports DINÂMICOS: só resolvem a partir do sandbox — o runner roda de lá)
const ortWeb = await import("onnxruntime-web");
globalThis[Symbol.for("onnxruntime")] = ortWeb;
const { AutoModel, pipeline, env, Tensor } = await import("@huggingface/transformers");

env.allowLocalModels = false; // whisper vem do hub (cache FS da lib); w2v2 de dir local
env.allowRemoteModels = true;
env.backends.onnx.wasm.numThreads = 1; // subtitles.ts:204 — a config do worker do app
ortWeb.env.wasm.numThreads = 1;
ortWeb.env.wasm.wasmPaths = pathToFileURL(path.join(SANDBOX, "node_modules", "onnxruntime-web", "dist") + path.sep).href;

// A lib REAL: transpila src/lib/editor/ctcAlign.ts com o TypeScript do repo
const repoReq = createRequire(path.join(REPO, "package.json"));
const ts = repoReq("typescript");
const libSrc = readFileSync(path.join(REPO, "src", "lib", "editor", "ctcAlign.ts"), "utf-8");
const libJs = ts.transpileModule(libSrc, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
writeFileSync(path.join(SANDBOX, "ctcAlign.transpiled.mjs"), libJs);
const { alignWords } = await import(pathToFileURL(path.join(SANDBOX, "ctcAlign.transpiled.mjs")).href);

// WAV PCM16 mono — parser manual (zero dependências)
function readWavPcm16Mono(p) {
  const buf = readFileSync(p);
  let off = 12;
  while (off + 8 <= buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === "data") {
      const n = Math.floor(size / 2);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = buf.readInt16LE(off + 8 + i * 2) / 32768;
      return out;
    }
    off += 8 + size + (size % 2);
  }
  throw new Error("chunk data não achado em " + p);
}

const GT = JSON.parse(readFileSync(path.join(FIX, "ground-truth.json"), "utf-8"));
const VOCAB = JSON.parse(readFileSync(path.join(FIX, "vocab-wav2vec2-xlsr53-pt.json"), "utf-8"));
const pcm = readWavPcm16Mono(path.join(FIX, "corpus-r16a1.wav"));
console.log(`corpus: ${(pcm.length / 16000).toFixed(2)}s · GT: ${GT.palavras.length} palavras · dtype: ${DTYPE}`);

// Modelo por DIRETÓRIO LOCAL (download streaming em disco — o buffer em memória da
// lib é frágil em sandbox; streaming é determinístico; o arquivo é o MESMO do hub)
const localDir = path.join(SANDBOX, "modelos", "w2v2-pt-ONNX");
mkdirSync(path.join(localDir, "onnx"), { recursive: true });
copyFileSync(path.join(FIX, "config-w2v2.json"), path.join(localDir, "config.json"));
const modelPath = path.join(localDir, MODEL_FILE);
if (!existsSync(modelPath) || (EXPECT_BYTES[DTYPE] && statSync(modelPath).size < EXPECT_BYTES[DTYPE] * 0.999)) {
  console.log(`[modelo] baixando ${MODEL_FILE} (streaming em disco — 1ª vez)…`);
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`download do modelo falhou: HTTP ${res.status}`);
  await pipe(res.body, createWriteStream(modelPath));
  console.log(`[modelo] ${statSync(modelPath).size} bytes`);
}

// O AutoModel por caminho local: a lib PREFIXA env.localModelPath ao id — com "/"
// o caminho absoluto fica intacto (porta medida no G0; default é /models/)
env.allowLocalModels = true;
env.localModelPath = "/";
const t0 = Date.now();
const model = await AutoModel.from_pretrained(localDir, {
  dtype: DTYPE,
  device: "auto", // passa pela checagem de device sem lançar; as EPs são as minhas
  session_options: { executionProviders: ["wasm"] },
});
console.log(`[modelo] sessão WASM pronta em ${((Date.now() - t0) / 1000).toFixed(1)}s`);

// Normalização do feature extractor (do_normalize: zero-mean unit-variance por utterance)
let mean = 0;
for (const v of pcm) mean += v;
mean /= pcm.length;
let std = 0;
for (const v of pcm) std += (v - mean) ** 2;
std = Math.sqrt(std / pcm.length);
const norm = new Float32Array(pcm.length);
for (let i = 0; i < pcm.length; i++) norm[i] = (pcm[i] - mean) / (std + 1e-7);

const t1 = Date.now();
const out = await model({ input_values: new Tensor("float32", norm, [1, norm.length]) });
const T = out.logits.dims[1];
const V = out.logits.dims[2];
const logits = new Float32Array(out.logits.data);
console.log(`[inferência] ${T} frames de 20ms (${(T * 0.02).toFixed(2)}s) em ${((Date.now() - t1) / 1000).toFixed(1)}s — wasm, 1 thread`);

// (2) o alinhamento com a LIB REAL sobre a transcrição do corpus
const transcript = GT.palavras.map((p) => p.word).join(" ");
const aligned = alignWords(logits, V, VOCAB["<pad>"], VOCAB, transcript);

// (3) régua: o word-sync ATUAL (whisper-base q8/wasm — a cadeia do worker do app)
let whisperWords = [];
try {
  const t2 = Date.now();
  const asr = await pipeline("automatic-speech-recognition", "Xenova/whisper-base", {
    dtype: "q8",
    device: "auto",
    session_options: { executionProviders: ["wasm"] },
  });
  const w = await asr(pcm, { language: "pt", task: "transcribe", chunk_length_s: 30, stride_chunk_s: 5, return_timestamps: "word" });
  whisperWords = (w?.chunks ?? [])
    .map((c) => ({ w: (c.text ?? "").trim(), s: c.timestamp?.[0] ?? null, e: c.timestamp?.[1] ?? null }))
    .filter((x) => x.s != null);
  console.log(`[whisper] word-sync atual: ${whisperWords.length} palavras em ${((Date.now() - t2) / 1000).toFixed(1)}s`);
} catch (e) {
  console.log("[whisper] falhou (rede?) — régua comparativa indisponível nesta execução:", String(e));
}

const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return { med: s[Math.floor(s.length / 2)], p90: s[Math.min(s.length - 1, Math.ceil(s.length * 0.9) - 1)], max: s[s.length - 1], todos: s };
};

// alinhadas ↔ GT por ORDEM (a transcrição alinhada é o texto do corpus)
console.log("\npalavra        | GT start → alinhado  | Δstart | GT end → alinhado | Δend");
const dStart = [], dEnd = [];
aligned.forEach((a, i) => {
  const g = GT.palavras[i];
  if (!g) return;
  const ds = Math.round((a.start - g.start_s) * 1000);
  const de = Math.round((a.end - g.end_s) * 1000);
  dStart.push(Math.abs(ds));
  dEnd.push(Math.abs(de));
  console.log(`${g.word.padEnd(14)} | ${g.start_s.toFixed(3)} → ${a.start.toFixed(3)}  | ${(ds >= 0 ? "+" : "")}${ds}ms | ${g.end_s.toFixed(3)} → ${a.end.toFixed(3)} | ${(de >= 0 ? "+" : "")}${de}ms`);
});
const sA = stats(dStart), eA = stats(dEnd);

// whisper ↔ GT por sobreposição temporal (robusto a erro de TEXTO do whisper)
let sW = null, eW = null;
if (whisperWords.length) {
  const dW0 = [], dW1 = [];
  for (let i = 0; i < whisperWords.length; i++) {
    const w = whisperWords[i];
    let best = -1, bestIou = 0;
    for (let j = 0; j < GT.palavras.length; j++) {
      const lo = Math.max(w.s, GT.palavras[j].start_s);
      const hi = Math.min(w.e, GT.palavras[j].end_s);
      const inter = Math.max(0, hi - lo);
      const uni = w.e - w.s + GT.palavras[j].end_s - GT.palavras[j].start_s - inter;
      const iou = uni > 0 ? inter / uni : 0;
      if (iou > bestIou) { bestIou = iou; best = j; }
    }
    if (best >= 0 && bestIou >= 0.05) {
      dW0.push(Math.abs(Math.round((w.s - GT.palavras[best].start_s) * 1000)));
      dW1.push(Math.abs(Math.round((w.e - GT.palavras[best].end_s) * 1000)));
    }
  }
  sW = stats(dW0); eW = stats(dW1);
}

console.log("\n=== G0 — NÚMEROS (dtype " + DTYPE + ") ===");
console.log(`CTC alinhado  |Δstart| ms: mediana ${sA.med} · p90 ${sA.p90} · máx ${sA.max} | por palavra: ${sA.todos.join(", ")}`);
console.log(`CTC alinhado  |Δend|   ms: mediana ${eA.med} · p90 ${eA.p90} · máx ${eA.max} | por palavra: ${eA.todos.join(", ")}`);
if (sW) {
  console.log(`Whisper atual |Δstart| ms: mediana ${sW.med} · p90 ${sW.p90} · máx ${sW.max} | por palavra: ${sW.todos.join(", ")}`);
  console.log(`Whisper atual |Δend|   ms: mediana ${eW.med} · p90 ${eW.p90} · máx ${eW.max} | por palavra: ${eW.todos.join(", ")}`);
}
console.log(`\ngate estrito (TODAS as palavras start ≤ ±20ms): ${sA.max <= 20 ? "SEGURA" : "NÃO SEGURA"} — mediana ${sA.med}ms · máx ${sA.max}ms`);
console.log(`gate mediana (mediana start ≤ ±20ms):           ${sA.med <= 20 ? "SEGURA" : "NÃO SEGURA"} — mediana ${sA.med}ms`);
console.log("análise por palavra + método do GT: docs/g0-r16a1-alinhamento.md");
