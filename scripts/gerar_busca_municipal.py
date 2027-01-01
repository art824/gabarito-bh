"""Proteção cultural do Município (CDPCM-BH) para a busca "Explorar a cidade": 1 bit por lote do índice.

    python -I scripts/gerar_busca_municipal.py

O índice (data/busca) só traz bem tombado e os entornos do IEPHA e do IPHAN; os conjuntos urbanos do Município, que a
ficha mostra em "Proteção municipal", ficavam de fora. Mesma camada da ficha (data/camadas_extra) e mesmo limiar das
outras camadas do índice: conta o lote com 10% ou mais da área dentro.
Saída: webapp/static/onde-municipal.bin = 10 bytes com o meta.gerado + ceil(n/8) bytes (bit i%8 do byte i//8).
Rodar de novo sempre que gerar_busca.py rodar: com outra data o navegador ignora o arquivo e avisa que falta a camada.
"""
import gzip
import json
from pathlib import Path

import geopandas as gpd
import numpy as np
import shapely

R = Path(__file__).resolve().parent.parent
P = R / "data" / "busca"
meta = json.loads((P / "meta.json").read_text(encoding="utf-8"))
N = meta["n"]
camada = gpd.read_parquet(R / "data/camadas_extra/PROTECAO_CULTURAL_CDPCM.parquet").to_crs(31983)
camada = camada[camada["DESC_TIPO_"] != "Área de Interesse Cultural"]   # na ficha isso não é proteção
area = shapely.union_all(shapely.make_valid(camada.geometry.values))
shapely.prepare(area)
borda = shapely.boundary(area)
shapely.prepare(borda)

bits = np.zeros(N, bool)
feitos = 0
for q in meta["contornos"]["quadrados"]:
    e, n = q[0], q[1]
    b = gzip.decompress((P / "c" / f"{e}_{n}.bin.gz").read_bytes())
    p, idx, geo = 4, [], []
    for _ in range(int(np.frombuffer(b, "<u4", 1, 0)[0])):
        i = int(np.frombuffer(b, "<u4", 1, p)[0]); p += 4
        na = int(np.frombuffer(b, "<u2", 1, p)[0]); p += 2
        g = None
        for _ in range(na):
            k = int(np.frombuffer(b, "<u2", 1, p)[0]); p += 2
            xy = np.frombuffer(b, "<i2", 2 * k, p).reshape(-1, 2) / 10 + (e * 1000, n * 1000); p += 4 * k
            if k >= 3:   # anéis somados por "ou exclusivo": serve para furo e para lote em duas partes
                a = shapely.make_valid(shapely.polygons(xy))
                g = a if g is None else shapely.symmetric_difference(g, a)
        if g is not None:
            idx.append(i); geo.append(g)
    idx, geo = np.array(idx, int), np.array(geo, object)
    feitos += len(idx)
    if not len(idx):
        continue
    toca, corta = shapely.intersects(area, geo), shapely.intersects(borda, geo)
    bits[idx[toca & ~corta]] = True
    for j in np.flatnonzero(corta):
        bits[idx[j]] = geo[j].area > 0 and shapely.intersection(area, geo[j]).area / geo[j].area >= 0.1
destino = R / "webapp/static/onde-municipal.bin"
destino.write_bytes(meta["gerado"].encode("ascii") + np.packbits(bits, bitorder="little").tobytes())
print(f"{feitos} de {N} lotes com contorno; {int(bits.sum())} em proteção municipal; {destino.stat().st_size} bytes")
