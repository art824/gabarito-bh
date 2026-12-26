# -*- coding: utf-8 -*-
"""Recalcula numeros direto do bruto, SEM pandas e sem importar gerar.py, e compara com os JSON.
Tambem mede o casamento de nomes de bairro e monta o exemplo de 3 lotes.
uso: python conferir.py <pasta_raw> <pasta_com_parquets_e_lotes.duckdb>"""
import csv, glob, json, statistics, sys, unicodedata, re, datetime as dt
from pathlib import Path
RAW, GEO = Path(sys.argv[1]), Path(sys.argv[2]); M = Path(__file__).resolve().parent / "mercado"
def K(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().upper()
    return " ".join(re.sub(r"[^A-Z0-9]+", " ", s).split())
def N(s):
    try: return float((s or "").strip().replace(".", "").replace(",", "."))
    except ValueError: return None

linhas, vistos = [], set()
for f in sorted(glob.glob(str(RAW / "itbi" / "*.csv"))):
    with open(f, encoding="utf-8-sig", newline="") as fh:
        r = csv.reader(fh, delimiter=";"); cab = [K(c).replace(" ", "") for c in next(r)]
        if cab[0] == "ID": pass
        desloc = 1 if cab[0] == "ID" else 0
        for x in r:
            x = x[desloc:]
            # ordem: end,bairro,ano,a_terr,a_constr,a_somadas,padrao,fracao,tipo,ocup,declarado,base,zona,data
            d = dt.datetime.strptime(x[13].strip(), "%d/%m/%Y").date()
            t = (x[0], x[1], x[3], x[5], x[6], x[7], x[8], x[9], x[10], x[11], x[13])
            if t in vistos: continue
            vistos.add(t)
            rua = re.sub(r"\s+\S*\d\S*$", "", x[0].split(" - ")[0].strip())
            linhas.append(dict(rua=rua, k=K(x[1]), at=N(x[3]), aa=N(x[5]), pad=x[6].strip(), fr=N(x[7]), tipo=x[8].strip(), oc=x[9].strip(), base=N(x[11]), d=d))

def valores(qual, k=None, ini=None, fim=dt.date(2099, 1, 1), ano=None):
    out, negocios = [], {}
    for l in linhas:
        if k and l["k"] != k: continue
        if ini and not ini <= l["d"] <= fim: continue
        if ano and l["d"].year != ano: continue
        if not l["base"]: continue
        if qual == "terreno":
            if not (l["tipo"] == "LV" and l["oc"] == "TERRITORIAL" and l["pad"] == "TE" and l["fr"] and abs(l["fr"] - 1) < 1e-4 and l["at"]): continue
            v = l["base"] / l["at"]
        else:
            if not (l["tipo"] == {"apartamento": "AP", "casa": "CA"}[qual] and l["oc"] == "RESIDENCIAL" and l["aa"] and l["aa"] >= 20): continue
            v = l["base"] / l["aa"]
        if not 50 <= v <= 100000: continue
        if qual == "terreno": negocios.setdefault((l["k"], l["rua"], l["d"]), []).append(v)   # mesma rua e dia = 1
        else: out.append(v)
    return [statistics.median(v) for v in negocios.values()] if qual == "terreno" else out

def resumo(v):
    q = statistics.quantiles(v, n=4, method="inclusive")
    return (len(v), round(q[0]), round(q[1]), round(q[2]))

J = lambda n: json.loads((M / n).read_text(encoding="utf-8"))
T, A, C = J("terreno_itbi_bairro.json"), J("apartamento_itbi_bairro.json"), J("casa_itbi_bairro.json")
casos = [("terreno", T, None, None), ("terreno", T, "CASTELO", None), ("apartamento", A, "BURITIS", None),
         ("apartamento", A, "LOURDES", None), ("casa", C, "SANTA AMELIA", None), ("apartamento", A, "SAVASSI", 2024),
         ("terreno", T, None, 2025)]
ok = 0
for qual, j, k, ano in casos:
    bloco = j["cidade"] if k is None else j["bairros"][k]
    if ano: pub = bloco["por_ano"][str(ano)]; v = valores(qual, k, ano=ano)
    else:
        pub = bloco["r_m2"]; a, m = map(int, j["periodo"][0].split("-")); v = valores(qual, k, ini=dt.date(a, m, 1))
    meu = resumo(v); deles = (pub["n"], pub["p25"], pub["mediana"], pub["p75"]); bate = meu == deles; ok += bate
    print(f"{qual:11s} {k or 'CIDADE':13s} {ano or '/'.join(j['periodo'])}: bruto n,p25,med,p75={meu} json={deles} {'BATE' if bate else 'DIFERE'}")
print(ok, "de", len(casos), "batem")

# habite-se e IPTU
H = J("habitese_bairro.json")
baixas = []
for f in glob.glob(str(RAW / "hab" / "*.csv")):
    try: t = open(f, encoding="utf-8-sig").read()
    except UnicodeDecodeError: t = open(f, encoding="latin-1").read()
    for r in csv.DictReader(t.splitlines(), delimiter=";"):
        r = {K(a): b for a, b in r.items()}
        dd = dt.datetime.strptime(r["DATA DE CONCESSAO DA BAIXA"].strip(), "%d/%m/%Y").date()
        if dd.year >= 2021 and not K(r["TIPO DO PROJETO"]).startswith("REGULARIZ"):
            baixas.append((dd, r["NUMERO DO PROCESSO"], int(N(r["UND RESIDENCIAIS"]) or 0)))
und, n, vistas, procs = 0, 0, set(), set()
for dd, p, u in sorted(baixas, key=lambda x: x[0]):
    if (p, dd) in vistas: continue
    vistas.add((p, dd))
    if dd.year == 2025:
        n += 1
        if p not in procs: und += u          # unidades do processo contam na 1a baixa
    procs.add(p)
print("habite-se cidade 2025 bruto", n, und, "json", H["cidade"]["2025"]["n"], H["cidade"]["2025"]["unidades_residenciais"])
for r in csv.reader(open(RAW / "iptu" / "2026.csv", encoding="utf-8-sig"), delimiter=";"):
    if r[0] == "SAVASSI":
        q = int(re.sub(r"\D", "", r[1])); print("iptu SAVASSI 2026 bruto media", round(N(r[2]) / q), "json", J("iptu_bairro.json")["bairros"]["SAVASSI"]["por_ano"]["2026"]["media_por_lancamento"])

# casamento de nomes
import geopandas as gpd
pop = gpd.read_parquet(GEO / "BAIRRO_POPULAR.parquet"); ofi = gpd.read_parquet(GEO / "BAIRRO_OFICIAL.parquet")
SP, SO = {K(x) for x in pop.NOME}, {K(x) for x in ofi.NOME}
rec = [l for l in linhas if l["d"] >= dt.date(2023, 12, 1)]
for nome, S in (("popular", SP), ("oficial", SO), ("um dos dois", SP | SO)):
    print(f"ITBI 36m com bairro na lista {nome}: {100*sum(l['k'] in S for l in rec)/len(rec):.1f}%")
def cob(j, S):
    com = [k for k in S if k in j["bairros"] and j["bairros"][k]["r_m2"]["n"]]; return f"{len(com)}/{len(S)}"
for nome, j in (("terreno", T), ("apartamento", A), ("casa", C)):
    print("cobertura", nome, "bairros populares com numero:", cob(j, SP), "| chaves no json com numero:", sum(1 for v in j["bairros"].values() if v["r_m2"]["n"]))
    pts = None

# cobertura em LOTES (fracao dos lotes de BH cujo bairro popular tem numero)
import duckdb
from shapely import wkb
con = duckdb.connect(str(GEO / "lotes.duckdb"), read_only=True); con.execute("LOAD spatial")
rows = con.execute("SELECT NULOTCTM, AREA_M2, ST_X(ST_PointOnSurface(geom)), ST_Y(ST_PointOnSurface(geom)) FROM lotes").fetchall()
import pandas as pd
g = gpd.GeoDataFrame(pd.DataFrame(rows, columns=["lote", "area", "x", "y"]), geometry=gpd.points_from_xy([r[2] for r in rows], [r[3] for r in rows]), crs=31983)
if pop.crs is None: pop = pop.set_crs(31983 if pop.total_bounds[0] > 1000 else 4326)
g = g.to_crs(pop.crs); g = gpd.sjoin(g, pop[["NOME", "geometry"]], how="left", predicate="within"); g = g[~g.index.duplicated()]
g["k"] = g.NOME.fillna("").map(K)
for nome, j in (("terreno", T), ("apartamento", A), ("casa", C)):
    ks = {k for k, v in j["bairros"].items() if v["r_m2"]["n"]}
    print(f"lotes com numero de {nome} no bairro: {100*g.k.isin(ks).mean():.1f}% de {len(g)}")
for bairro in ("CASTELO", "LOURDES", "VENDA NOVA"):
    x = g[(g.k == bairro) & g.area.between(300, 400)].sort_values("lote")
    if x.empty: x = g[g.k == bairro].sort_values("lote")
    r = x.iloc[len(x) // 2]; p = gpd.GeoSeries([r.geometry], crs=pop.crs).to_crs(4326).iloc[0]
    out = {"lote_ctm": r.lote, "lat": round(p.y, 6), "lon": round(p.x, 6), "bairro": r.NOME, "area_m2": round(float(r.area))}
    for nome, j in (("terreno", T), ("apartamento", A), ("casa", C)):
        out[nome] = j["bairros"].get(bairro, {}).get("r_m2", {"n": None})
    print("EXEMPLO", json.dumps(out, ensure_ascii=False))
