"""Gera data/terreno/ (altitude do chão de BH em grade de 5 m) a partir das curvas de nível de 1 m da PBH.

    python scripts/gerar_terreno.py CAMINHO/curva_nivel_secundaria_ano-2015.shp

Fonte: Prefeitura de Belo Horizonte / Prodabel, curvas de nível (levantamento de 2015), CC BY.
Saída: um arquivo por quadrado de 1 km (UTM SIRGAS 2000 23S), "E_N.bin.gz": 201 x 201 altitudes em
decímetros (int16, linha a linha de sul para norte, cada valor guardado como diferença do anterior);
-32768 = sem dado. Roda fora do servidor; o site só entrega os arquivos.
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import pyogrio
import shapely
from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import Delaunay, cKDTree

PASSO, LADO, VAZIO = 5, 1000, -32768
MARGEM, LONGE = 200, 150          # m: curvas vizinhas usadas em cada quadrado; além disso, "sem dado"
SAIDA = Path(__file__).resolve().parent.parent / "data" / "terreno"

gdf = pyogrio.read_dataframe(sys.argv[1], columns=["COTA_CURVA"])
linhas = shapely.segmentize(shapely.simplify(gdf.geometry.values, 0.7), 10)
xyz, de = shapely.get_coordinates(linhas, return_index=True)
cota = gdf["COTA_CURVA"].to_numpy(dtype="float32")[de]
print(len(gdf), "curvas,", len(xyz), "pontos", flush=True)

# separa os pontos por quadrado de 1 km, para cada conta olhar só os vizinhos
chave = np.floor(xyz / LADO).astype(np.int64)
ordem = np.lexsort((chave[:, 1], chave[:, 0]))
unicos, inicio = np.unique(chave[ordem], axis=0, return_index=True)
fim = np.append(inicio[1:], len(ordem))
caixas = {(int(e), int(n)): ordem[a:b] for (e, n), a, b in zip(unicos, inicio, fim)}

SAIDA.mkdir(parents=True, exist_ok=True)
n_px = LADO // PASSO + 1
feitos = 0
for (e, n) in sorted(caixas):
    idx = np.concatenate([caixas.get((e + i, n + j), ordem[:0]) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    p = xyz[idx] - (e * LADO, n * LADO)
    dentro = np.all((p >= -MARGEM) & (p <= LADO + MARGEM), axis=1)
    p, z = p[dentro], cota[idx][dentro]
    if len(p) < 3:
        continue
    eixo = np.arange(n_px) * PASSO
    gx, gy = np.meshgrid(eixo, eixo)
    alvo = np.column_stack([gx.ravel(), gy.ravel()])
    val = LinearNDInterpolator(Delaunay(p), z)(alvo)
    dist, _ = cKDTree(p).query(alvo, distance_upper_bound=LONGE)
    val[~np.isfinite(dist)] = np.nan
    if np.isfinite(val).sum() == 0:
        continue
    dm = np.where(np.isfinite(val), np.round(np.nan_to_num(val) * 10), VAZIO).astype(np.int16)
    delta = np.diff(dm, prepend=np.int16(0))          # estoura e volta: o leitor soma do mesmo jeito
    (SAIDA / f"{e}_{n}.bin.gz").write_bytes(gzip.compress(delta.astype("<i2").tobytes(), 9, mtime=0))
    feitos += 1
    if feitos % 50 == 0:
        print(feitos, "quadrados", flush=True)

meta = {"passo": PASSO, "lado": LADO, "px": n_px, "vazio": VAZIO, "versao": "2015-1",
        "fonte": "Prefeitura de Belo Horizonte / Prodabel, curvas de nível de 1 m (2015), CC BY"}
(SAIDA / "meta.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
print("pronto:", feitos, "quadrados,", round(sum(f.stat().st_size for f in SAIDA.iterdir()) / 1e6, 1), "MB")
