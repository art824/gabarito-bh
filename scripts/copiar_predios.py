"""Traz os prédios 3D do mapa (gerados no projeto do Radar) para data/predios, já compactados.

    python scripts/copiar_predios.py "C:/claude sites/dados-bh/site/data/predios"

Os pedaços são gerados lá (scripts/gerar_predios_3d.py), para não haver duas versões do gerador.
Aqui eles só são copiados e compactados (.pbf.gz): o celular baixa menos da metade.
"""
import gzip
import shutil
import sys
from pathlib import Path

DESTINO = Path(__file__).resolve().parent.parent / "data" / "predios"


def main(origem: str) -> None:
    fonte = Path(origem)
    if not (fonte / "meta.json").is_file():
        sys.exit(f"não achei meta.json em {fonte}")
    if DESTINO.exists():
        shutil.rmtree(DESTINO)
    antes = depois = n = 0
    for arq in sorted(fonte.rglob("*.pbf")):
        saida = DESTINO / arq.relative_to(fonte).parent / (arq.name + ".gz")
        saida.parent.mkdir(parents=True, exist_ok=True)
        dados = arq.read_bytes()
        compactado = gzip.compress(dados, 9, mtime=0)  # mtime=0: o mesmo dado gera o mesmo arquivo
        saida.write_bytes(compactado)
        antes += len(dados)
        depois += len(compactado)
        n += 1
    shutil.copy2(fonte / "meta.json", DESTINO / "meta.json")
    print(f"{n} pedaços: {antes / 1e6:.1f} MB -> {depois / 1e6:.1f} MB em {DESTINO}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
