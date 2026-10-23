// Publica src/lib/editor/changelog.json como public/version.json —
// o "servidor de atualizações" do site (o app compara com a versão embutida).
// Também mantém desktop/package.json em sincronia (o electron-builder nomeia
// os instaladores com a versão DE LÁ — v7: isso já causou release com nome errado).
//
// [v1.5.3 · REGRA G8] A observação da A2 (rodada 7) virou guarda de pipeline:
// com --check, o script RECUSA (exit 1) quando desktop/package.json ≠
// changelog.json — o bump passa a VIVER NA ÁRVORE (commitado junto com o
// changelog), e o build de release (build:desktop) chama a guarda ANTES de
// qualquer coisa. Sem a flag, o comportamento é o de sempre (repara em
// silêncio) — o fluxo de dev não quebra.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const CHECK = process.argv.includes("--check");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(await readFile(join(root, "src/lib/editor/changelog.json"), "utf8"));

// [G8] guarda: o bump tem que estar COMMITADO na árvore antes do build de release
const desktopPkgPath = join(root, "desktop/package.json");
const desktopPkg = JSON.parse(await readFile(desktopPkgPath, "utf8"));
if (CHECK) {
  if (desktopPkg.version !== data.version) {
    console.error(
      `[G8] RECUSADO: desktop/package.json (${desktopPkg.version}) ≠ changelog.json (${data.version}).` +
        ` Commita o bump na árvore (o version sync não conserta na marra o que o release build exige coerente)`,
    );
    process.exit(1);
  }
  console.log(`[G8] coerente: desktop/package.json = changelog.json = ${data.version}`);
}

const out = {
  name: "GalaxyCut AI",
  version: data.version,
  changelog: data.entries,
  date: new Date().toISOString(),
};

await writeFile(join(root, "public/version.json"), JSON.stringify(out, null, 2) + "\n", "utf8");

// sincroniza a versão do app de desktop (electron-builder)
if (desktopPkg.version !== data.version) {
  desktopPkg.version = data.version;
  await writeFile(desktopPkgPath, JSON.stringify(desktopPkg, null, 2) + "\n", "utf8");
  console.log(`desktop/package.json: ${desktopPkg.version ?? "?"} → ${data.version}`);
}

console.log(`version.json gerado: v${data.version} (${data.entries.length} entradas de changelog)`);
