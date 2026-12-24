"""Confere data/busca/ contra o banco do Radar: relê o binário como o navegador leria e compara lotes sorteados.

    python -I scripts/validar_busca.py [N_SORTEIO] [CAMINHO/dadosbh.duckdb]

Para cada lote sorteado: código, área, zona, CA, área construída, unidades, bits de restrição e de ADE,
ponto interno dentro do contorno real e contorno do quadrado parecido com o real (distância de Hausdorff).
Também conta nulos por coluna e mostra os tamanhos. Sai com erro se achar divergência.
"""
import gzip
import json
import random
import sys
from pathlib import Path

import duckdb
import numpy as np
import shapely
from pyproj import Transformer

RAIZ = Path(__file__).resolve().parent.parent
PASTA = RAIZ / "data" / "busca"
K = int(sys.argv[1]) if len(sys.argv) > 1 else 20
DB = sys.argv[2] if len(sys.argv) > 2 else "C:/dados-bh-data/work/dadosbh.duckdb"
TAM = {"u8": ("<u1", 1), "u16": ("<u2", 2), "u32": ("<u4", 4), "i32": ("<i4", 4), "f32": ("<f4", 4)}

meta = json.loads((PASTA / "meta.json").read_text(encoding="utf-8"))
N = meta["n"]
bruto = gzip.decompress((PASTA / "indice.bin.gz").read_bytes())
col = {}
for c in meta["colunas"]:
    assert c["offset"] % 4 == 0, c
    dt_, _ = TAM[c["tipo"]]
    col[c["nome"]] = np.frombuffer(bruto, dt_, N, c["offset"])
fim = max(c["offset"] + N * TAM[c["tipo"]][1] for c in meta["colunas"])
assert fim == len(bruto), (fim, len(bruto))


def real(nome, i):
    """valor real como o navegador deve ler: None = nulo (não verificado)"""
    c = next(x for x in meta["colunas"] if x["nome"] == nome)
    v = col[nome][i]
    if c.get("nulo") == "NaN":
        if np.isnan(v):
            return None
    elif "nulo" in c and v == c["nulo"]:
        return None
    return float(v) / c.get("escala", 1)


def contornos(e, n):
    b = gzip.decompress((PASTA / "c" / f"{e}_{n}.bin.gz").read_bytes())
    p, out = 4, {}
    for _ in range(int(np.frombuffer(b, "<u4", 1, 0)[0])):
        linha = int(np.frombuffer(b, "<u4", 1, p)[0]); p += 4
        na = int(np.frombuffer(b, "<u2", 1, p)[0]); p += 2
        aneis = []
        for _ in range(na):
            npt = int(np.frombuffer(b, "<u2", 1, p)[0]); p += 2
            xy = np.frombuffer(b, "<i2", 2 * npt, p).reshape(-1, 2).astype(float) / 10 + [e * 1000, n * 1000]
            p += 4 * npt
            aneis.append(xy)
        out[linha] = aneis
    assert p == len(b), "sobrou byte no quadrado"
    return out


# ---------------------------------------------------------------- nulos e tamanhos
print(f"lotes: {N}")
print("nulos por coluna (valor bruto = nulo do contrato):")
for c in meta["colunas"]:
    v = col[c["nome"]]
    if c.get("nulo") == "NaN":
        k = int(np.isnan(v).sum())
    elif "nulo" in c:
        k = int((v == c["nulo"]).sum())
    else:
        k = None
    print(f"  {c['nome']:11s} {c['tipo']:4s} " + ("sem valor nulo" if k is None else f"{k:7d} ({100 * k / N:.1f}%)"))
nv = int(((col["restr"] >> meta["restr_nao_verificado"]["bit"]) & 1).sum())
print(f"  restr com bit 'não verificado': {nv}")
tam_i = (PASTA / "indice.bin.gz").stat().st_size
arqs = list((PASTA / "c").glob("*.bin.gz"))
tam_c = sum(f.stat().st_size for f in arqs)
print(f"tamanhos: meta {(PASTA / 'meta.json').stat().st_size / 1e3:.0f} kB, índice {tam_i / 1e6:.2f} MB gzip "
      f"({len(bruto) / 1e6:.1f} bruto), contornos {tam_c / 1e6:.2f} MB gzip em {len(arqs)} arquivos "
      f"(maior {max(f.stat().st_size for f in arqs) / 1e3:.0f} kB)")
assert len(arqs) == len(meta["contornos"]["quadrados"])

# ---------------------------------------------------------------- sorteio contra o banco
con = duckdb.connect(DB, read_only=True)
RESTR = meta["bits_detalhes"]["restr"]
ADES = meta["bits_detalhes"]["ades"]
pct = ", ".join(f"COALESCE(pct_{b['cod']}, 0)" for b in RESTR)
volta = Transformer.from_crs(4326, 31983, always_xy=True)
random.seed(int(sys.argv[3]) if len(sys.argv) > 3 else 20261222)
amostra = random.sample(range(N), K)
erros = []
cache_q = {}
dic = meta["detalhes"]
for i in amostra:
    cod = f"{int(col['cod_hi'][i]):04d}{int(col['cod_lo'][i]):08d}"
    r = con.execute(f"""SELECT l.area_lote_m2, l.zona_sigla, l.ca_min, l.ca_bas_efetivo, l.ca_max_efetivo, l.sem_cadastro,
        l.area_construida_m2, l.n_registros, l.ades, l.bairro_nome, l.situacao_construcao, l.largura_media_m,
        l.pegada_2015_m2, l.uso_residencial, g.geom_wkb, {pct}
        FROM lote l JOIN lote_geo g USING (nulotctm) WHERE l.nulotctm = ?""", [cod]).fetchone()
    if r is None:
        erros.append(f"{i}: código {cod} não existe no banco"); continue
    area, zona, camin, cabas, camax, semcad, constr, nreg, ades, bairro, situ, larg, peg, uso, wkb = r[:15]
    pcts = r[15:]
    msg = []
    if abs(real("area", i) - area) > 0.06:
        msg.append(f"área {real('area', i)} x {area}")
    z = col["zona"][i]
    if (dic["zonas"][z]["cod"] if z != 255 else None) != zona:
        msg.append(f"zona {z} x {zona}")
    for nome, v in (("ca_min", camin), ("ca_bas", cabas), ("ca_max", camax)):
        lido = real(nome, i)
        if (lido is None) != (v is None) or (v is not None and abs(lido - v) > 0.005):
            msg.append(f"{nome} {lido} x {v}")
    lido = real("construida", i)
    if semcad != (lido is None) or (lido is not None and abs(lido - constr) > 0.06):
        msg.append(f"construída {lido} x {constr} (sem cadastro {semcad})")
    if (real("unid", i) or None) != (nreg or None):
        msg.append(f"unid {real('unid', i)} x {nreg}")
    if abs(real("larg", i) - larg) > 0.06:
        msg.append(f"larg {real('larg', i)} x {larg}")
    if abs(real("pegada", i) - (peg or 0)) > 0.51:
        msg.append(f"pegada {real('pegada', i)} x {peg}")
    b = col["bairro"][i]
    if (dic["bairros"][b]["rotulo"] if b != 65535 else None) != bairro:
        msg.append(f"bairro {b} x {bairro}")
    if dic["situacoes"][col["situ"][i]]["cod"] != situ:
        msg.append(f"situ x {situ}")
    if ["admitido", "restrito", "proibido", "indefinido"][col["moradia"][i]] != uso:
        msg.append(f"moradia x {uso}")
    esperado = sum(1 << x["bit"] for x, p in zip(RESTR, pcts) if p >= x["limiar"])
    if int(col["restr"][i]) & 0x7FFF != esperado:
        msg.append(f"restr {int(col['restr'][i]):b} x {esperado:b}")
    nomes = {s.strip() for s in (ades or "").split("|") if s.strip()}
    esperado = sum(1 << x["bit"] for x in ADES if x["cod"] in nomes)
    if int(col["ades"][i]) != esperado:
        msg.append(f"ades {int(col['ades'][i]):b} x {esperado:b} ({ades})")
    g = shapely.from_wkb(bytes(wkb))
    x, y = volta.transform(float(col["lon"][i]), float(col["lat"][i]))
    if not g.contains(shapely.Point(x, y)):
        msg.append("ponto interno fora do lote")
    e, n = meta["contornos"]["quadrados"][col["quad"][i]][:2]
    if not (e * 1000 <= x < e * 1000 + 1000 and n * 1000 <= y < n * 1000 + 1000):
        msg.append(f"ponto fora do quadrado {e}_{n}")
    if (e, n) not in cache_q:
        cache_q[(e, n)] = contornos(e, n)
    aneis = cache_q[(e, n)].get(i)
    if not aneis:
        msg.append("sem contorno no quadrado")
    else:
        poly = shapely.MultiPolygon([shapely.Polygon(a) for a in aneis])
        h = shapely.hausdorff_distance(poly.boundary, shapely.MultiPolygon([shapely.Polygon(p.exterior) for p in shapely.get_parts(g)]).boundary)
        if h > 0.45:
            msg.append(f"contorno difere {h:.2f} m")
    print(f"  linha {i:6d} {cod} {area:9.1f} m² {zona or '-':6s} CA {cabas} constr {constr:8.1f} "
          f"{'OK' if not msg else 'DIVERGE: ' + '; '.join(msg)}")
    if msg:
        erros.append(f"{i} {cod}: " + "; ".join(msg))

print(f"sorteados: {K}, divergências: {len(erros)}")
for e in erros:
    print("  ", e)
sys.exit(1 if erros else 0)
