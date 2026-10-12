// GalaxyCut — Importação de texto (recurso 4 do roadmap).
// Importa arquivos de TEXTO para o editor: roteiro .txt (vira clipes de texto
// ou blocos de legenda distribuídos no tempo) e legendas .srt / .vtt (viram
// caixinhas de legenda com karaokê, prontas pra estilizar).
"use client";

import { estimateWords } from "./subtitles";
import type { KaraokeWord } from "./types";

export interface ImportedSub {
  start: number; // segundos
  end: number;
  text: string;
  words?: KaraokeWord[];
}

export type TextImportKind = "srt" | "vtt" | "txt";

/** Detecta o tipo pelo conteúdo (quando a extensão não decide). */
export function detectTextKind(filename: string, content: string): TextImportKind {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  if (ext === "srt") return "srt";
  if (ext === "vtt") return "vtt";
  if (ext === "txt") return "txt";
  if (/^WEBVTT/m.test(content.slice(0, 200))) return "vtt";
  if (/^\s*\d+\s*$/m.test(content) && /-->/.test(content)) return "srt";
  return "txt";
}

// ---------------- SRT ----------------

const SRT_TIME = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/;

/** Converte 0:00:01,500 → 1.5 */
function timeToSec(h: string, m: string, s: string, ms: string): number {
  return Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms.padEnd(3, "0")) / 1000;
}

export function parseSrt(content: string): ImportedSub[] {
  const subs: ImportedSub[] = [];
  // normaliza quebras e remove BOM
  const text = content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const blocks = text.split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    if (!lines.length) continue;
    // acha a linha de tempo (índice pode estar ausente em SRTs malformados)
    const timeIdx = lines.findIndex((l) => SRT_TIME.test(l));
    if (timeIdx === -1) continue;
    const m = SRT_TIME.exec(lines[timeIdx]);
    if (!m) continue;
    const start = timeToSec(m[1], m[2], m[3], m[4]);
    const end = timeToSec(m[5], m[6], m[7], m[8]);
    const body = lines.slice(timeIdx + 1).join(" ").replace(/<[^>]+>/g, "").trim(); // remove tags <i> etc.
    if (!body) continue;
    subs.push({ start, end: Math.max(end, start + 0.3), text: body });
  }
  return subs;
}

// ---------------- VTT ----------------

export function parseVtt(content: string): ImportedSub[] {
  const subs: ImportedSub[] = [];
  const text = content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  // remove cabeçalho WEBVTT e blocos NOTE/STYLE
  const blocks = text.split(/\n{2,}/).filter((b) => {
    const head = b.trim().slice(0, 10).toUpperCase();
    return !head.startsWith("WEBVTT") && !head.startsWith("NOTE") && !head.startsWith("STYLE");
  });
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    if (!lines.length) continue;
    const timeIdx = lines.findIndex((l) => /-->/.test(l));
    if (timeIdx === -1) continue;
    const m = /(\d{1,2}):(\d{2})(?:[:.](\d{1,3}))?\s*-->\s*(\d{1,2}):(\d{2})(?:[:.](\d{1,3}))?/.exec(lines[timeIdx]);
    if (!m) continue;
    // VTT sem hora: mm:ss.mmm — normaliza para h,m,s,ms
    const start = Number(m[1]) * 60 + Number(m[2]) + Number((m[3] ?? "0").padEnd(3, "0")) / 1000;
    const end = Number(m[4]) * 60 + Number(m[5]) + Number((m[6] ?? "0").padEnd(3, "0")) / 1000;
    const body = lines.slice(timeIdx + 1).join(" ").replace(/<[^>]+>/g, "").trim();
    if (!body) continue;
    subs.push({ start, end: Math.max(end, start + 0.3), text: body });
  }
  return subs;
}

// ---------------- TXT (roteiro) ----------------

/**
 * Roteiro .txt → blocos de legenda distribuídos ao longo da duração.
 * Cada linha (ou parágrafo, se tiver linhas em branco) vira um bloco; a
 * duração de cada bloco é proporcional ao número de caracteres.
 */
export function parseTxt(content: string, totalDuration: number, charsPerSecond = 14): ImportedSub[] {
  const text = content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  if (!text) return [];
  const paragraphs = text.includes("\n\n")
    ? text.split(/\n{2,}/) // parágrafos
    : text.split(/\n/); // linhas simples
  const blocks = paragraphs.map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!blocks.length) return [];

  const totalChars = blocks.reduce((a, b) => a + b.length, 0);
  const estTotal = totalChars / charsPerSecond;
  // sem duração conhecida (0) usa a estimativa por leitura; com duração, respeita
  const dur = totalDuration > 0.5 ? totalDuration : Math.max(2, estTotal);

  const subs: ImportedSub[] = [];
  let t = 0;
  for (const b of blocks) {
    const d = Math.max(0.6, (b.length / totalChars) * dur);
    subs.push({ start: t, end: t + d, text: b, words: estimateWords(b, t, t + d) });
    t += d;
  }
  return subs;
}

/** Parser unificado por tipo detectado. */
export function parseSubtitleFile(filename: string, content: string, totalDuration = 0): ImportedSub[] {
  const kind = detectTextKind(filename, content);
  switch (kind) {
    case "srt":
      return parseSrt(content);
    case "vtt":
      return parseVtt(content);
    case "txt":
      return parseTxt(content, totalDuration);
  }
}

/** Lê um File (input/arraste) e devolve o texto decodificado. */
export async function readTextFile(file: File): Promise<string> {
  return file.text();
}
