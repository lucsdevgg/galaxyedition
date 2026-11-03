#!/usr/bin/env bash
# gera-instalador-linux.sh — [v1.7.8/campo] o instalador .sh que não depende de FUSE.
#
# O PORQUÊ: em distros sem libfuse2 (Ubuntu 24.04+ de fábrica) o AppImage morre
# no runtime ANTES do Electron existir — duplo clique silencioso, zero janela,
# zero log. O instalador .sh é auto-extrator (bash + tar.gz anexado): instala
# o app desempacotado em ~/.local/opt/galaxycut-ai, cria a entrada de menu e
# lança. Só precisa de bash, tar e gzip — presente em QUALQUER desktop Linux.
#
# Uso (a partir da raiz do repo, após npm run build:desktop):
#   bash scripts/gera-instalador-linux.sh
# Saída: desktop/release/GalaxyCut-AI-<versão>-Linux-Instalador.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSAO=$(python3 -c "import json; print(json.load(open('$ROOT/desktop/package.json'))['version'])")
TAR="$ROOT/desktop/release/GalaxyCut-AI-${VERSAO}.tar.gz"
ICON="$ROOT/desktop/icons/icon.png"
OUT="$ROOT/desktop/release/GalaxyCut-AI-${VERSAO}-Linux-Instalador.sh"

[ -f "$TAR" ] || { echo "ERRO: $TAR não existe — rode npm run build:desktop antes"; exit 1; }
[ -f "$ICON" ] || { echo "ERRO: $ICON não existe"; exit 1; }

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# payload = tar.gz oficial (linux-unpacked) + ícone pro menu
cp "$TAR" "$WORK/payload.tar.gz"
SHA=$(sha256sum "$WORK/payload.tar.gz" | cut -d' ' -f1)
cp "$ICON" "$WORK/icon.png"

cat > "$WORK/instalador.sh" <<SCRIPT
#!/usr/bin/env bash
# GalaxyCut AI v${VERSAO} — instalador universal Linux (SEM FUSE, SEM sudo)
# Baixou da release oficial galaxycut-ai-releases. Rode com:
#   bash GalaxyCut-AI-${VERSAO}-Linux-Instalador.sh
# (ou dê permissão de execução e dê duplo clique / rode ./GalaxyCut...sh)
set -euo pipefail

VERSAO="${VERSAO}"
SHA_ESPERADO="${SHA}"
DEST="\$HOME/.local/opt/galaxycut-ai"
APPS_DIR="\$HOME/.local/share/applications"
NECESSARIO_MB=600

say()  { printf '%s\n' "\$*"; }
erro() { printf '\033[31mERRO:\033[0m %s\n' "\$*" >&2; exit 1; }

# ---- acha o payload (a partir da linha do marcador) ----
MARKER='__GALAXYCUT_PAYLOAD_AQUI__'
LINHA=\$(grep -an -m1 "^\$MARKER\$" "\$0" | cut -d: -f1)
[ -n "\$LINHA" ] || erro "payload não encontrado — o arquivo veio corrompido? baixe de novo"
LINHA=\$((LINHA + 1))

TMP=\$(mktemp -d /tmp/galaxycut-install.XXXXXX)
trap 'rm -rf "\$TMP"' EXIT

# ---- integridade ----
say "GalaxyCut AI v\$VERSAO — instalador universal"
say "1/6 · conferindo integridade do pacote..."
tail -n +\$LINHA "\$0" > "\$TMP/payload.tar.gz"
SHA_REAL=\$(sha256sum "\$TMP/payload.tar.gz" | cut -d' ' -f1)
[ "\$SHA_REAL" = "\$SHA_ESPERADO" ] || erro "integridade falhou (baixe o arquivo de novo)"

# ---- espaço ----
say "2/6 · conferindo espaço em disco..."
if [ -r /proc/mounts ]; then
  LIVRE_MB=\$(df -Pm "\$HOME" 2>/dev/null | awk 'NR==2 {print \$4}')
  if [ -n "\$LIVRE_MB" ] && [ "\$LIVRE_MB" -lt "\$NECESSARIO_MB" ]; then
    erro "precisa de ~\${NECESSARIO_MB}MB livres, há só \${LIVRE_MB}MB em \$HOME"
  fi
fi

# ---- extrai ----
say "3/6 · extraindo (\$DEST)..."
mkdir -p "\$HOME/.local/opt"
rm -rf "\$DEST.novo" "\$TMP/x"
mkdir -p "\$DEST.novo" "\$TMP/x"
tar xzf "\$TMP/payload.tar.gz" -C "\$TMP/x"
[ -d "\$TMP/x/GalaxyCut-AI-\$VERSAO" ] || erro "pacote inesperado (faltou a pasta do app)"
mv "\$TMP/x/GalaxyCut-AI-\$VERSAO" "\$DEST.novo/app"
mv "\$TMP/x/icon.png" "\$DEST.novo/icon.png"

say "4/6 · instalando..."
rm -rf "\$DEST"
mv "\$DEST.novo" "\$DEST"
[ -f "\$DEST/app/galaxycut-ai" ] || erro "extração inconsistente (faltou o binário)"
chmod +x "\$DEST/app/galaxycut-ai"

# ---- entrada de menu ----
say "5/6 · criando a entrada de menu (GalaxyCut AI)..."
mkdir -p "\$APPS_DIR"
cat > "\$APPS_DIR/galaxycut-ai.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=GalaxyCut AI
Comment=Editor de vídeo com agente IA — GalaxyCut AI v\$VERSAO
Exec=\$DEST/app/galaxycut-ai
Icon=\$DEST/icon.png
Terminal=false
Categories=AudioVideo;Video;Graphics;
StartupWMClass=galaxycut-ai
DESKTOP
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "\$APPS_DIR" >/dev/null 2>&1 || true
fi

say "6/6 · pronto!"
say ""
say "  Instalado em: \$DEST"
say "  Menu: procure \"GalaxyCut AI\" no seu menu de aplicativos"
say "  Terminal: \$DEST/app/galaxycut-ai"
say ""
say "Abrir agora? (Enter = sim, Ctrl+C = não)"
read -r RESPOSTA || true
say "lançando..."
nohup "\$DEST/app/galaxycut-ai" >/dev/null 2>&1 &
disown
say "GalaxyCut AI no ar. Se a janela demorar uns segundos na primeira vez, é normal."
say "Se algo der errado: ~/.config/galaxycut-ai/logs/boot.log conta a história."
exit 0
__GALAXYCUT_PAYLOAD_AQUI__
SCRIPT

# ícone viaja DENTRO do payload (tar adicional concatenado? não — zipado junto)
# solução: recria o payload.tar.gz incluindo o ícone na raiz
PRIMEIRA=$(tar tzf "$WORK/payload.tar.gz" | sed -n '1p')
[ "${PRIMEIRA#./}" = "GalaxyCut-AI-${VERSAO}/" ] || [ "${PRIMEIRA#./}" = "GalaxyCut-AI-${VERSAO}" ] || { echo "ERRO: tar inesperado (primeira entrada: $PRIMEIRA)"; exit 1; }
cd "$WORK"
mkdir -p extra
tar xzf payload.tar.gz -C extra
cp icon.png extra/
( cd extra && tar czf "$WORK/payload-final.tar.gz" "GalaxyCut-AI-${VERSAO}" icon.png )
SHA=$(sha256sum "$WORK/payload-final.tar.gz" | cut -d' ' -f1)
# re-stampa o script com o SHA final do payload completo
sed -i "s/^SHA_ESPERADO=.*/SHA_ESPERADO=\"${SHA}\"/" instalador.sh

# monta o auto-extrator: script + payload binário
cat instalador.sh payload-final.tar.gz > "$OUT"
chmod +x "$OUT"

echo "=============================================="
echo "Instalador gerado: $OUT"
ls -la "$OUT"
echo "Payload: GalaxyCut-AI-${VERSAO} + icon.png · SHA ${SHA:0:16}…"
echo "Teste: HOME temporário + bash $OUT"
