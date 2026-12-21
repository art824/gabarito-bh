"""Gera data/curvas/ (curvas de nível de 1 m de BH, compactas) para montar o terreno de 1 m no navegador.

    python -I scripts/gerar_curvas.py CAMINHO/curva_nivel_secundaria_ano-2015.shp

Fonte: Prefeitura de Belo Horizonte / Prodabel, curvas de nível (levantamento de 2015), CC BY.
Saída: um arquivo por quadrado de 1 km (UTM SIRGAS 2000 23S), "E_N.bin.gz" (gzip) com, em int16 little-endian:
  [nLinhas (int32)] [cota em dm por linha] [nPontos por linha (uint16)] [X de todos os pontos] [Y de todos os pontos]
X e Y em decímetros desde o canto sudoeste do quadrado; em cada linha o 1º ponto é absoluto e os seguintes são
diferenças do ponto anterior. As linhas são cortadas na borda do quadrado.
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import pyogrio
import shapely
from shapely import STRtree, box

TOL, LADO = 1.0, 1000
SAIDA = Path(__file__).resolve().parent.parent / "data" / "curvas"

gdf = pyogrio.read_dataframe(sys.argv[1], columns=["COTA_CURVA"])
geo = shapely.simplify(gdf.geometry.values, TOL)
cotas = gdf["COTA_CURVA"].to_numpy(dtype="float64")
arvore = STRtree(geo)
xmin, ymin, xmax, ymax = shapely.total_bounds(geo)
SAIDA.mkdir(parents=True, exist_ok=True)
feitos = 0
for e in range(int(xmin // LADO), int(xmax // LADO) + 1):
    for n in range(int(ymin // LADO), int(ymax // LADO) + 1):
        cx = box(e * LADO, n * LADO, (e + 1) * LADO, (n + 1) * LADO)
        cand = arvore.query(cx)
        if len(cand) == 0:
            continue
        linhas = []                                        # (cota_dm, pontos Nx2 em dm)
        for i in cand:
            parte = shapely.clip_by_rect(geo[i], e * LADO, n * LADO, (e + 1) * LADO, (n + 1) * LADO)
            if parte.is_empty:
                continue
            for g in getattr(parte, "geoms", [parte]):
                if g.geom_type != "LineString" or len(g.coords) < 2:
                    continue
                p = np.round((np.asarray(g.coords)[:, :2] - (e * LADO, n * LADO)) * 10).astype(np.int64)
                for k in range(0, len(p), 60000):          # nPontos cabe em uint16
                    seg = p[max(k - 1, 0):k + 60000]
                    if len(seg) >= 2:
                        linhas.append((int(round(cotas[i] * 10)), seg))
        if not linhas:
            continue
        cota = np.array([c for c, _ in linhas], dtype="<i2")
        npt = np.array([len(s) for _, s in linhas], dtype="<u2")
        xs = np.concatenate([np.diff(s[:, 0], prepend=0) for _, s in linhas]).astype("<i2")
        ys = np.concatenate([np.diff(s[:, 1], prepend=0) for _, s in linhas]).astype("<i2")
        corpo = np.int32(len(linhas)).tobytes() + cota.tobytes() + npt.tobytes() + xs.tobytes() + ys.tobytes()
        (SAIDA / f"{e}_{n}.bin.gz").write_bytes(gzip.compress(corpo, 9, mtime=0))
        feitos += 1
(SAIDA / "meta.json").write_text(json.dumps({"lado": LADO, "tol": TOL, "versao": "2015-1",
    "fonte": "Prefeitura de Belo Horizonte / Prodabel, curvas de nível de 1 m (2015), CC BY"}), encoding="utf-8")
print("pronto:", feitos, "quadrados,", round(sum(f.stat().st_size for f in SAIDA.iterdir()) / 1e6, 1), "MB")
