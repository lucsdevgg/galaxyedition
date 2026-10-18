// Sincroniza out/ (site Next exportado) → desktop/www/ (o que o Electron empacota).
//
// POR QUE ESTE ARQUIVO EXISTE: o passo out/ → desktop/www/ era manual e
// indocumentado — um empacotamento sem ele gera AppImage com www/ vazio
// (tela cinza, H1) ou stale (versão antiga rodando dentro do binário novo).
// E se a versão de www/version.json divergir da de desktop/package.json, o
// app detecta "update disponível" a cada boot, eternamente (H3).
//
// Regra de honestidade do build: falha ALTO e CEDO, com mensagem acionável.
// Nunca gera release quebrada em silêncio.
import { rm, cp, readFile, readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "out");
const wwwDir = join(root, "desktop", "www");

function fail(msg) {
  console.error(`\n[sync-www] FALHA: ${msg}\n`);
  process.exit(1);
}

// 1. O export do Next precisa existir e não ser um diretório vazio.
if (!existsSync(outDir)) {
  fail(
    `out/ não existe — rode "npm run build" antes do sync-www. ` +
      `Um AppImage sem www/ é a causa raiz da tela cinza (H1).`
  );
}
if (!existsSync(join(outDir, "index.html"))) {
  fail(
    `out/index.html não encontrado — o export do Next parece incompleto. ` +
      `Refaça "npm run build" e inspecione out/ antes de empacotar.`
  );
}

// 2. A versão do site exportado tem que casar com a do pacote Electron.
//    (electron-builder nomeia o binário e gera o latest-linux.yml a partir
//    de desktop/package.json; o app compara consigo mesmo via www/version.json.)
let siteVersion;
try {
  siteVersion = JSON.parse(await readFile(join(outDir, "version.json"), "utf8")).version;
} catch {
  fail(
    `out/version.json ausente ou ilegível. Ele é gerado por scripts/sync-version.mjs ` +
      `(roda dentro de "npm run build") e é o que o app lê para saber a própria ` +
      `versão — sem ele, nenhum check de update é confiável.`
  );
}
const pkgVersion = JSON.parse(await readFile(join(root, "desktop", "package.json"), "utf8")).version;
if (siteVersion !== pkgVersion) {
  fail(
    `DESSINCRONIA DE VERSÃO: out/version.json = v${siteVersion} mas ` +
      `desktop/package.json = v${pkgVersion}. É exatamente isso que causa o ` +
      `"loop de update a cada boot" (H3): o binário acha que sempre há update. ` +
      `Rode "npm run build" de novo (o sync-version.mjs iguala os dois) e reiciei este passo.`
  );
}

// 3. Troca atômica o bastante: limpa o www antigo e copia o export inteiro.
await rm(wwwDir, { recursive: true, force: true });
await cp(outDir, wwwDir, { recursive: true });

// 4. Verificação PÓS-cópia — a cópia em si também pode falhar (disco, permissão).
if (!existsSync(join(wwwDir, "index.html")) || !existsSync(join(wwwDir, "version.json"))) {
  fail(
    `cópia para desktop/www/ incompleta (faltam index.html/version.json). ` +
      `Espaço em disco? Permissões? Não empacote neste estado.`
  );
}

// 5. Resumo honesto: o que entrou no pacote.
async function contar(dir) {
  let arquivos = 0,
    bytes = 0;
  for (const nome of await readdir(dir, { recursive: true })) {
    const alvo = join(dir, String(nome));
    const s = await stat(alvo);
    if (s.isFile()) {
      arquivos++;
      bytes += s.size;
    }
  }
  return { arquivos, bytes };
}
const { arquivos, bytes } = await contar(wwwDir);
const mb = (bytes / 1024 / 1024).toFixed(1);
console.log(
  `[sync-www] v${siteVersion} — ${arquivos} arquivos, ${mb} MB → desktop/www/ ` +
    `(versão confere com desktop/package.json; íntegro pós-cópia)`
);
