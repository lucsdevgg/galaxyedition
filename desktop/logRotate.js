// [t93] ROTAÇÃO DE LOG — o log do app não pode crescer sem teto.
//
// O que foi medido (22/11): `logs/runtime-guards.log` com **1,3 GB** e
// `main.log` com 68 MB, ambos por append sem rotação. O app até checa disco
// no boot — e enche o disco dele mesmo. Um log de 1,3 GB também é um log que
// ninguém abre.
//
// ESTE MÓDULO É PURO (sem Electron): dá para prová-lo em Node.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

/** Teto padrão: 8 MB por arquivo de log (1 geração antiga guardada). */
const MAX_BYTES_PADRAO = 8 * 1024 * 1024;

/**
 * Gira o arquivo se ele passou do teto: o atual vira `.1` (uma geração) e o
 * arquivo novo começa do zero. Devolve o que fez ("girado" | "ok" | "erro").
 */
function rotacionarSeGrande(arquivo, maxBytes = MAX_BYTES_PADRAO) {
  try {
    const st = fs.statSync(arquivo);
    if (st.size <= maxBytes) return "ok";
    const antigo = `${arquivo}.1`;
    try { fs.unlinkSync(antigo); } catch { /* não havia geração antiga */ }
    fs.renameSync(arquivo, antigo);
    return "girado";
  } catch {
    return "erro"; // arquivo ainda não existe (ou não pode ser lido)
  }
}

/**
 * Junta uma linha a um log com teto: gira ANTES de escrever (append é
 * assíncrono; girar depois deixaria o arquivo estourado).
 */
function appendComTeto(arquivo, linha, maxBytes = MAX_BYTES_PADRAO) {
  try {
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    rotacionarSeGrande(arquivo, maxBytes);
    fs.appendFileSync(arquivo, linha);
    return "ok";
  } catch {
    return "erro";
  }
}

module.exports = { MAX_BYTES_PADRAO, rotacionarSeGrande, appendComTeto };
