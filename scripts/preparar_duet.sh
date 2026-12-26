#!/usr/bin/env bash
# Prepara um clone limpo (Linux): dependências + dados pesados em data/geo/ (fora do Git).
set -euo pipefail
cd "$(dirname "$0")/.."
python -m pip install -r requirements.txt
if [ ! -d data/geo/_cache ]; then
  tmp="$(mktemp -d)"
  curl -fL --retry 3 -o "$tmp/dados.zip" https://github.com/art824/gabarito-bh/releases/download/dados-v1/dados_producao.zip
  mkdir -p data/geo
  python -I -c "import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])" "$tmp/dados.zip" data/geo
  rm -rf "$tmp"
fi
for v in home-estudos.mp4 home-volume.mp4; do
  if [ ! -f "webapp/static/$v" ] && ls "transferencia/$v".part* >/dev/null 2>&1; then
    cat "transferencia/$v".part* > "webapp/static/$v"
    sha1sum "webapp/static/$v"
  fi
done
echo "Pronto. Testes: veja GUIA_DUET.md"
