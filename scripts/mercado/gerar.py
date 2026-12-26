# -*- coding: utf-8 -*-
"""Gera mercado/*.json a partir dos brutos. So agregados; grupo com menos de 5 casos fica sem numero.
uso: python gerar.py <pasta_raw> <pasta_com_BAIRRO_POPULAR.parquet_e_BAIRRO_OFICIAL.parquet> [pasta_saida]

Regras de protecao (25/12/2026), valem para o resumo e para cada ano de cada bairro (a cidade nao precisa):
  1. menos de MIN_N compras = sem numero (5; casa 10, porque o valor inclui o terreno e e dividido so pela area construida);
  2. concentrado = sem numero: um mesmo endereco (rua e numero; terreno: a rua) tem 40% ou mais das compras, ou tirar as
     compras dele muda a mediana em mais de 20% ou deixa menos de 5;
  3. terreno: linhas do mesmo bairro, rua e dia de quitacao contam como UMA compra (mediana do R$/m2 delas). E uma
     aproximacao: o dado aberto nao identifica o negocio.
A serie por ano comeca no primeiro ano que o bruto cobre por inteiro: ano pela metade nao passa pelas regras."""
import glob, json, re, sys, unicodedata
from pathlib import Path
import numpy as np, pandas as pd, geopandas as gpd
from shapely import wkt

RAW, GEO = Path(sys.argv[1]), Path(sys.argv[2])
OUT = Path(sys.argv[3]) if len(sys.argv) > 3 else Path(__file__).resolve().parent / "mercado"
MIN_N, POUCOS = 5, 10
MIN_CASA = 10
DOMINA, MUDA = 0.40, 0.20
CREDITO = "Fonte: Prefeitura de Belo Horizonte, Portal de Dados Abertos (CC BY). Agregado pelo Gabarito."

def chave(s):
    """Nome de bairro -> chave: sem acento, maiusculo, so letras/numeros."""
    if not isinstance(s, str): return ""
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().upper()
    return " ".join(re.sub(r"[^A-Z0-9]+", " ", s).split())

def num(s):
    return pd.to_numeric(s.astype(str).str.strip().str.replace(".", "", regex=False).str.replace(",", ".", regex=False), errors="coerce")

def concentrado(g):
    """Um endereco so manda no numero? (regra 2 do topo)"""
    top = g.porta.value_counts()
    resto = g.rm2[g.porta != top.index[0]]
    if top.iloc[0] >= DOMINA * len(g) or len(resto) < MIN_N: return True
    return abs(resto.median() / g.rm2.median() - 1) > MUDA

def faixa(v, minimo=MIN_N):
    n = int(len(v))
    if n < minimo: return {"n": None, "suficiente": False}
    q = np.percentile(v, [25, 50, 75])
    d = {"n": n, "p25": int(round(q[0])), "mediana": int(round(q[1])), "p75": int(round(q[2]))}
    if n < POUCOS: d["poucos_casos"] = True
    return d

def grava(nome, obj):
    OUT.mkdir(exist_ok=True)
    (OUT / nome).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(nome, (OUT / nome).stat().st_size)

# nomes de exibicao
nomes = {}
for arq in ("BAIRRO_OFICIAL", "BAIRRO_POPULAR"):   # popular por ultimo: prevalece
    for n in pd.read_parquet(GEO / f"{arq}.parquet", columns=["NOME"])["NOME"]: nomes[chave(n)] = n

# ---------------- ITBI ----------------
def le_itbi():
    partes = []
    for f in sorted(glob.glob(str(RAW / "itbi" / "*.csv"))):
        d = pd.read_csv(f, sep=";", dtype=str, encoding="utf-8-sig")
        d.columns = [chave(c).replace(" ", "") for c in d.columns]
        d = d.rename(columns={"ENDERECOCOMPLETO": "ENDERECO", "DATAQUITACAO": "DATAQUITACAOTRANSACAO",
                              "DESCRICAOTIPOOCUPACAOUNIDADE": "OCUP", "DESCRIOTIPOOCUPACAOUNIDADE": "OCUP"})
        precisa = ["ENDERECO", "BAIRRO", "AREATERRENOTOTAL", "AREAADQUIRIDAUNIDADESSOMADAS", "FRACAOIDEALADQUIRIDA",
                   "TIPOCONSTRUTIVOPREPONDERANTE", "OCUP", "PADRAOACABAMENTOUNIDADE", "VALORDECLARADO",
                   "VALORBASECALCULO", "DATAQUITACAOTRANSACAO"]
        falta = [c for c in precisa if c not in d.columns]
        if falta: raise SystemExit(f"{f}: colunas ausentes {falta} {list(d.columns)}")
        partes.append(d[precisa])
    d = pd.concat(partes, ignore_index=True)
    d.columns = ["end", "bairro", "a_terr", "a_adq", "fracao", "tipo", "ocup", "padrao", "declarado", "base", "data"]
    d["data"] = pd.to_datetime(d["data"], format="%d/%m/%Y", errors="coerce")
    total = len(d)
    d = d.dropna(subset=["data"]).drop_duplicates()
    for c in ("a_terr", "a_adq", "fracao", "declarado", "base"): d[c] = num(d[c])
    d["k"] = d["bairro"].map(chave); d["tipo"] = d["tipo"].str.strip(); d["ocup"] = d["ocup"].str.strip()
    d["ano"] = d["data"].dt.year
    # "RUA X 675 - APT 101 - BAIRRO - ..." -> porta "RUA X 675", rua "RUA X"
    d["porta"] = d["end"].fillna("").str.split(" - ").str[0].str.strip()
    d["rua"] = d["porta"].str.replace(r"\s+\S*\d\S*$", "", regex=True)
    print("itbi linhas lidas", total, "apos duplicatas", len(d), d.data.min().date(), d.data.max().date())
    return d

itbi = le_itbi()
FIM = itbi["data"].max()
_ini = itbi["data"].min()
DESDE = max(2019, _ini.year + (_ini.month > 1))   # primeiro ano completo no bruto (com o historico: 2019)

def recorte(d, qual):
    if qual == "terreno":
        d = d[(d.tipo == "LV") & (d.ocup == "TERRITORIAL") & (d.padrao.str.strip() == "TE")
              & np.isclose(d.fracao, 1) & (d.a_terr > 0) & (d.base > 0)]
        d = d.assign(rm2=d.base / d.a_terr, area=d.a_terr)
    else:
        d = d[(d.tipo == {"apartamento": "AP", "casa": "CA"}[qual]) & (d.ocup == "RESIDENCIAL")
              & (d.a_adq >= 20) & (d.base > 0)]
        d = d.assign(rm2=d.base / d.a_adq, area=d.a_adq)
    d = d[d.rm2.between(50, 100000)]      # corta erro grosseiro de digitacao/area
    if qual == "terreno":                  # regra 3: mesmo bairro, rua e dia = um negocio
        d = d.groupby(["k", "rua", "data", "ano"], as_index=False).agg(
            rm2=("rm2", "median"), area=("area", "sum"), base=("base", "sum"))
        d["porta"] = d["rua"]
    return d

def bloco(d, meses, minimo=MIN_N):
    ini = (FIM.replace(day=1) - pd.DateOffset(months=meses - 1))
    j = d[d.data >= ini]
    d_anos = d[d.ano >= DESDE]
    def medida(g, bairro=True):
        r = faixa(g.rm2, minimo)
        if bairro and r["n"] and concentrado(g): return {"n": None, "suficiente": False, "concentrado": True}
        return r
    def resumo(g, bairro=True):
        r = {"r_m2": medida(g, bairro)}
        if r["r_m2"]["n"]:
            r["valor_total_mediano"] = int(round(g.base.median())); r["area_mediana_m2"] = int(round(g.area.median()))
        return r
    anos = lambda g, bairro=True: {str(a): medida(x, bairro) for a, x in g.groupby("ano")}
    bairros = {}
    for k, g in d_anos[d_anos.k != ""].groupby("k"):
        atual = j[j.k == k]
        item = {"nome": nomes.get(k, k.title()), **resumo(atual), "por_ano": anos(g)}
        vazio = item["r_m2"]["n"] is None and not item["r_m2"].get("concentrado")
        if vazio and not any(v["n"] or v.get("concentrado") for v in item["por_ano"].values()): continue
        bairros[k] = item
    return {"periodo": [ini.strftime("%Y-%m"), FIM.strftime("%Y-%m")],
            "cidade": {**resumo(j, False), "por_ano": anos(d_anos, False)}, "bairros": bairros}

META_ITBI = {"fonte": CREDITO, "serie_desde": DESDE, "dataset": "https://dados.pbh.gov.br/dataset/itbi-relatorios",
             "medida": "Base de calculo do ITBI quitado (R$) por m2. Referencia fiscal; NAO e preco de anuncio nem avaliacao do lote.",
             "regra": "menos de 5 compras (casa: 10) = sem numero; 5 a 9 = poucos_casos; concentrado em um endereco (40%+ ou mediana muda mais de 20% sem ele) = sem numero", "dados_ate": FIM.strftime("%Y-%m-%d"),
             "ano_incompleto": str(FIM.year) + " vai ate " + FIM.strftime("%m/%Y")}
grava("terreno_itbi_bairro.json", {"meta": {**META_ITBI, "min_n": MIN_N, "m2": "area de terreno", "filtro": "LV + TERRITORIAL + padrao TE + fracao ideal 1; mesma rua e dia = 1 compra"},
                                   **bloco(recorte(itbi, "terreno"), 36)})
for q in ("apartamento", "casa"):
    minimo = MIN_CASA if q == "casa" else MIN_N
    grava(f"{q}_itbi_bairro.json", {"meta": {**META_ITBI, "min_n": minimo, "m2": "area construida adquirida" + (" (casa: o valor inclui o terreno)" if q == "casa" else " (nao e area privativa)")},
                                    **bloco(recorte(itbi, q), 24, minimo)})

# ---------------- habite-se (baixas) ----------------
h = []
for f in sorted(glob.glob(str(RAW / "hab" / "*.csv"))):
    try: x = pd.read_csv(f, sep=";", dtype=str, encoding="utf-8-sig")
    except UnicodeDecodeError: x = pd.read_csv(f, sep=";", dtype=str, encoding="latin-1")
    x.columns = [chave(c) for c in x.columns]
    x["mes"] = Path(f).name[:7]; h.append(x)
h = pd.concat(h, ignore_index=True)
h = h[["NUMERO DO PROCESSO", "TIPO DO PROJETO", "NOME BAIRRO", "AREA CONSTRUIDA", "UND RESIDENCIAIS", "DATA DE CONCESSAO DA BAIXA", "mes"]]
h.columns = ["proc", "tipo", "bairro", "area", "und", "data", "mes"]
h["ano"] = pd.to_datetime(h.data, format="%d/%m/%Y", errors="coerce").dt.year
h = h.dropna(subset=["ano"]).drop_duplicates(subset=["proc", "data"])
h = h[(h.ano >= 2021) & ~h.tipo.map(chave).str.startswith("REGULARIZ")]
h["und"] = num(h.und).fillna(0); h["area"] = pd.to_numeric(h.area.str.replace(",", "."), errors="coerce").fillna(0)
h["k"] = h.bairro.map(chave)
# baixa parcial repete as unidades e a area do projeto inteiro: somar cada processo uma vez so (na 1a baixa)
h = h.assign(quando=pd.to_datetime(h.data, format="%d/%m/%Y")).sort_values("quando", kind="stable")
h.loc[h.proc.duplicated(), ["und", "area"]] = 0

def obras(g):
    out = {}
    for a, x in g.groupby("ano"):
        out[str(int(a))] = ({"n": len(x), "unidades_residenciais": int(x.und.sum()), "area_construida_m2": int(round(x.area.sum()))}
                            if len(x) >= MIN_N else {"n": None, "suficiente": False})
    return out

def por_bairro(df):
    r = {}
    for k, g in df[df.k != ""].groupby("k"):
        o = obras(g)
        if any(v["n"] for v in o.values()): r[k] = {"nome": nomes.get(k, k.title()), "por_ano": o}
    return r

grava("habitese_bairro.json", {"meta": {"fonte": CREDITO, "dataset": "https://dados.pbh.gov.br/dataset/baixas-de-construcao-concedidas",
      "medida": "Baixas de construcao (habite-se), sem regularizacoes. Inclui baixa parcial. Area/unidades sao do projeto inteiro e contam uma vez por processo, na primeira baixa.",
      "dados_ate": h.data.pipe(pd.to_datetime, format="%d/%m/%Y").max().strftime("%Y-%m-%d"), "regra": "menos de 5 = sem numero"},
      "cidade": obras(h), "bairros": por_bairro(h)})

# sem os brutos das outras series, para aqui (nao apaga os JSON ja gerados)
if not (RAW / "proj" / "latest.csv").exists(): sys.exit("sem brutos de projetos/IPTU/outorga/indices: so ITBI e habite-se gerados")

# ---------------- projetos de construcao aprovados (bairro pela geometria) ----------------
p = pd.read_csv(RAW / "proj" / "latest.csv", sep=";", dtype=str, encoding="utf-8-sig", usecols=["NUMERO_PROCESSO", "TITULO_PROJETO", "TIPO", "SITUACAO_PROJETO", "DATA_APROVACAO", "QTD_UND_RESIDENCIAL", "AREA_CONSTRUIDA", "GEOMETRIA"])
p["data"] = pd.to_datetime(p.DATA_APROVACAO, format="%d-%m-%Y", errors="coerce")
p = p[(p.TIPO == "LICENCIAMENTO") & (p.TITULO_PROJETO == "APROVACAO INICIAL") & (p.SITUACAO_PROJETO == "APROVADO") & (p.data >= "2021-01-01")]
p = p.sort_values("data").drop_duplicates("NUMERO_PROCESSO").dropna(subset=["GEOMETRIA"])
p["ano"] = p.data.dt.year
p["und"] = pd.to_numeric(p.QTD_UND_RESIDENCIAL, errors="coerce").fillna(0); p["area"] = pd.to_numeric(p.AREA_CONSTRUIDA, errors="coerce").fillna(0)
bp = gpd.read_parquet(GEO / "BAIRRO_POPULAR.parquet")[["NOME", "geometry"]]
if bp.crs is None: bp = bp.set_crs(31983 if bp.total_bounds[0] > 1000 else 4326)
g = gpd.GeoDataFrame(p, geometry=[wkt.loads(s).representative_point() for s in p.GEOMETRIA], crs=31983).to_crs(bp.crs)
g = gpd.sjoin(g, bp, how="left", predicate="within"); g = g[~g.index.duplicated()]
g["k"] = g.NOME.map(chave)
print("projetos", len(g), "sem bairro", int((g.k == "").sum()))
grava("projetos_aprovados_bairro.json", {"meta": {"fonte": CREDITO, "dataset": "https://dados.pbh.gov.br/dataset/projeto-edificacao-licenciado",
      "medida": "Projetos novos aprovados (licenciamento, aprovacao inicial). Aprovado nao significa construido nem a venda.",
      "dados_ate": g.data.max().strftime("%Y-%m-%d"), "bairro": "pela posicao do poligono (bairro popular)", "regra": "menos de 5 = sem numero"},
      "cidade": obras(g), "bairros": por_bairro(g)})

# ---------------- IPTU lancado por bairro ----------------
ip = {}
for f in sorted(glob.glob(str(RAW / "iptu" / "[0-9]*.csv"))):
    x = pd.read_csv(f, sep=";", dtype=str, encoding="utf-8-sig").iloc[:, :3]
    x.columns = ["BAIRRO", "n", "v"]          # 2023 usa outros nomes de coluna; a ordem e a mesma
    x["n"] = pd.to_numeric(x.n.str.replace(r"[^0-9]", "", regex=True), errors="coerce")
    x["v"] = num(x.v.str.replace(r"[^0-9.,]", "", regex=True))
    for k, n, v in zip(x.BAIRRO.map(chave), x.n, x.v):
        if k and n >= MIN_N:
            ip.setdefault(k, {"nome": nomes.get(k, k.title()), "por_ano": {}})["por_ano"][Path(f).stem] = {"lancamentos": int(n), "total_lancado": int(round(v)), "media_por_lancamento": int(round(v / n))}
grava("iptu_bairro.json", {"meta": {"fonte": CREDITO, "dataset": "https://dados.pbh.gov.br/dataset/iptu-bairro",
      "medida": "Valor LANCADO (IPTU + taxas na mesma guia), media por lancamento. Nao e valor venal nem o IPTU de um imovel."}, "bairros": ip})

# ---------------- outorga (ODC) ----------------
o = pd.read_csv(RAW / "odc_reservas" / "latest.csv", dtype=str, encoding="utf-8-sig")
o = o.drop_duplicates(["ID_TERRENO", "AREA_OUTORGADA_M2", "DATA_CRIACAO_DA_RESERVA"])
o["m2"] = pd.to_numeric(o.AREA_OUTORGADA_M2.str.replace(",", "."), errors="coerce")
o["ano"] = pd.to_datetime(o.DATA_CRIACAO_DA_RESERVA, format="%d/%m/%Y", errors="coerce").dt.year
res = {str(int(a)): ({"n": len(x), "m2": int(round(x.m2.sum()))} if len(x) >= MIN_N else {"n": None, "suficiente": False}) for a, x in o.dropna(subset=["ano"]).groupby("ano")}
fu = pd.read_csv(RAW / "odc_fundos" / "latest.csv", dtype=str, encoding="utf-8-sig")
fu["valor"] = pd.to_numeric(fu.valor, errors="coerce")
grava("outorga_cidade.json", {"meta": {"fonte": CREDITO, "datasets": ["https://dados.pbh.gov.br/dataset/smpu-outorga-onerosa-de-direito-de-construir-odc", "https://dados.pbh.gov.br/dataset/smpu-redirecionamento-da-outorga-onerosa"],
      "medida": "Potencial adicional reservado (m2) e arrecadacao por ano. NAO e o preco da outorga por m2."},
      "reservas_por_ano": res, "arrecadacao_por_ano_reais": {a: int(round(v)) for a, v in fu.groupby("ano").valor.sum().items()}})

# ---------------- indices ----------------
ix = {}
for cod, nome, un in ((433, "ipca_var_mensal", "% no mes"), (21340, "ivg_r", "numero-indice")):
    s = json.loads((RAW / "indices" / f"bcb_{cod}.json").read_text(encoding="utf-8"))
    ix[nome] = {"unidade": un, "fonte": f"Banco Central do Brasil, SGS serie {cod} (ODbL)", "serie": {x["data"][6:] + "-" + x["data"][3:5]: float(x["valor"]) for x in s}}
s = json.loads((RAW / "indices" / "sinapi_mg.json").read_text(encoding="utf-8"))[0]["resultados"][0]["series"][0]["serie"]
ix["sinapi_mg_r_m2"] = {"unidade": "R$/m2 (custo de construcao SINAPI, MG)", "fonte": "IBGE/Caixa, SIDRA tabela 2296", "serie": {k[:4] + "-" + k[4:]: float(v) for k, v in s.items() if k >= "201901" and v.replace(".", "").isdigit()}}
grava("indices.json", ix)
