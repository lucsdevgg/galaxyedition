#!/bin/bash
# ============================================================================
# repack-appimage-runtime.sh — troca o runtime do AppImage do electron-builder
# pelo runtime gc-no-fuse (fallback de extração quando FUSE não existe).
#
# Uso (a partir da raiz do repo, após npm run build:desktop):
#   RUNTIME=/tmp/appimagekit/runtime-gc bash scripts/repack-appimage-runtime.sh
# Saída: desktop/release/GalaxyCut-AI-<versão>-noFUSE.AppImage (substitui o
#        AppImage oficial após verificação).
# ============================================================================
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSAO=$(python3 -c "import json; print(json.load(open('$ROOT/desktop/package.json'))['version'])")
APPIMAGE="$ROOT/desktop/release/GalaxyCut-AI-${VERSAO}.AppImage"
OUT="$ROOT/desktop/release/GalaxyCut-AI-${VERSAO}-noFUSE.AppImage"
RUNTIME="${RUNTIME:-/tmp/appimagekit/runtime-gc2}"
APPIMAGETOOL="${APPIMAGETOOL:-/tmp/appimagekit/squashfs-root/AppRun}"  # extraído c/ mksquashfs gzip (ver build-runtime-fuseless-v2.sh)

[ -f "$APPIMAGE" ] || { echo "ERRO: $APPIMAGE não existe — rode npm run build:desktop antes"; exit 1; }
[ -f "$RUNTIME" ] || { echo "ERRO: runtime $RUNTIME não existe — rode build-runtime-fuseless.sh"; exit 1; }

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

echo "=== 1. Extrair o AppImage oficial (extração não precisa de FUSE) ==="
cd "$WORK"
chmod +x "$APPIMAGE"
"$APPIMAGE" --appimage-extract >/dev/null
[ -d squashfs-root ] || { echo "ERRO: extração não produziu squashfs-root"; exit 1; }
echo "AppDir extraído: $(du -sh squashfs-root | cut -f1), AppRun: $(ls -la squashfs-root/AppRun | awk '{print $NF}')"

echo "=== 1b. Permissões de leitura (appimagetool contínuo novo é estrito c/ 0700) ==="
chmod -R a+rX squashfs-root

echo "=== 2. Re-empacotar com o runtime no-FUSE (gzip, como o original) ==="
# appimagetool contínuo (Nov/2026) só empacota zstd — nosso runtime lê gzip/xz.
# O squashfs-root extraído tem o mksquashfs 4.6.1 (gzip) no usr/bin (ver build-runtime-fuseless-v2.sh).
export PATH="/tmp/appimagekit/squashfs-root/usr/bin:$PATH"
ARCH=x86_64 "$APPIMAGETOOL" \
  --runtime-file "$RUNTIME" --comp gzip \
  squashfs-root "$OUT" 2>&1 | grep -vi "failed to remove" | tail -3

echo "=== 3. Verificar o resultado ==="
chmod +x "$OUT"
echo "--- runtime embutido responde:"
"$OUT" --appimage-version
echo "--- magic bytes (deve ser AI 02):"
python3 - "$OUT" <<'PYEOF'
import sys
d = open(sys.argv[1],'rb').read(16)
print('OK: magic =', d[8:11].hex(), '(414902 esperado)') if d[8:11] == b'\x41\x49\x02' else print('ERRO: magic errado', d[8:11].hex())
PYEOF
echo "--- tamanhos:"
ls -la "$APPIMAGE" "$OUT"
echo "=== PRONTO: $OUT ==="
