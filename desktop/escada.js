// [t93] ESCADA DE BOOT — o app sobe direto para o degrau que FUNCIONA.
//
// O sintoma medido (22/11, 3 boots na mesma máquina): a escada subia UM
// degrau por morte do renderer (0 → 1 → 2 → 3) e cada relaunch morria em
// silêncio no meio do caminho. O dono via o app fechar e abrir três vezes
// antes de o app ficar de pé.
//
// O que a MEDIDA mostrou:
//   L1 (--disable-gpu) sozinho      → NÃO resolve (o /dev/shm continua)
//   L2 (+ --disable-dev-shm-usage)  → NÃO resolve (o /tmp também não existe
//                                      dentro do namespace do Chromium)
//   L3 (+ --no-zygote)              → FUNCIONA (o renderer sobrevive)
// Então: quando o renderer morre, o degrau mínimo é 3 — um relaunch só.
//
// ESTE MÓDULO É PURO (sem Electron): dá para prová-lo em Node.
"use strict";

/** O degrau em que o renderer sobrevive (medido: L3 = no-zygote). */
const DEGRAU_MINIMO_RENDERER = 3;

/** O degrau máximo da escada. */
const DEGRAU_MAXIMO = 4;

/**
 * O próximo degrau: nunca menos que `minimo` e nunca repetindo o mesmo
 * degrau (o degrau atual + 1). Teto: 4.
 */
function proximoDegrau(nivelAtual, minimo = 0) {
  const atual = Number.isFinite(nivelAtual) ? nivelAtual : 0;
  const piso = Number.isFinite(minimo) ? minimo : 0;
  return Math.min(DEGRAU_MAXIMO, Math.max(atual + 1, piso));
}

/**
 * O degrau mínimo que a CAUSA exige:
 *  - "renderer" (morreu antes de pintar) → 3 (o degrau medido que funciona)
 *  - "gpu" (só o GPU morreu)            → 1 (o degrau do GPU)
 *  - demais                            → 1 (sobe um)
 */
function degrauMinimoPara(causa) {
  const c = String(causa || "").toLowerCase();
  // "watchdog" e "carga" também são o renderer que não carregou (MEDIDO no
  // teste do t93: com a causa "watchdog-2x" a escada foi para o nível 1 e o
  // relaunch morreu — o degrau mínimo do renderer-morto é 3, não 1).
  if (
    c.includes("renderer") ||
    c.includes("watchdog") ||
    c.includes("carga") ||
    c.includes("cinza") ||
    c.includes("pint")
  ) {
    return DEGRAU_MINIMO_RENDERER;
  }
  if (c.includes("gpu")) return 1;
  return 1;
}

/**
 * O grau EFETIVO do boot: o maior entre o pedido e o grau que já PINTOU
 * nesta máquina (o `workedLevel` gravado no boot-escada.json).
 *
 * MEDIDO: quando o renderer morre no grau 0, o processo principal TRAVA antes
 * do watchdog (o event loop para) — a escalada automática não acontece,
 * ninguém escuta o app pedir socorro. A memória que funciona é o grau que
 * pintou: o próximo boot começa nele.
 */
function grauEfetivo(pedido, queFuncionou) {
  const p = Number.isFinite(pedido) ? pedido : 0;
  const q = Number.isFinite(queFuncionou) ? queFuncionou : 0;
  return Math.min(DEGRAU_MAXIMO, Math.max(p, q));
}

/** Os switches do degrau (a cura). */
function switchesDoDegrau(nivel) {
  const sw = [];
  if (nivel >= 1) sw.push("disable-gpu");
  if (nivel >= 2) sw.push("disable-dev-shm-usage");
  if (nivel >= 3) sw.push("no-zygote");
  if (nivel >= 4) sw.push("ozone-platform=x11");
  return sw;
}

module.exports = { DEGRAU_MINIMO_RENDERER, DEGRAU_MAXIMO, proximoDegrau, degrauMinimoPara, grauEfetivo, switchesDoDegrau };
