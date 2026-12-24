"""Gera data/busca/ (busca reversa "Encontrar lotes"): índice em colunas de TODOS os lotes de BH + contornos.

    python -I scripts/gerar_busca.py [CAMINHO/dadosbh.duckdb]

Contrato (nomes, tipos, escalas, nulos, formato dos contornos): docs/busca_reversa.md. Mudou algo aqui, mude lá.
Fonte: tabela `lote` e `lote_geo` do Radar (C:/dados-bh-data/work/dadosbh.duckdb), dados da PBH/Prodabel (CC BY 4.0).
Colunas de dono, `pbh_*` e `ov_*` (Overture, licença pendente) NÃO entram. Roda fora do servidor; o site só entrega
os arquivos (filtragem no navegador, 0 MB de RAM no Render).

Saída:
  data/busca/meta.json        colunas, dicionários com rótulos, bits, fontes, lista de quadrados
  data/busca/indice.bin.gz    colunas concatenadas (little-endian), cada uma em offset múltiplo de 4
  data/busca/c/E_N.bin.gz     contornos dos lotes cujo ponto interno cai no quadrado de 1 km (UTM 31983)
"""
import datetime as dt
import gzip
import io
import json
import sys
from pathlib import Path

import duckdb
import numpy as np
import shapely
from pyproj import Transformer

RAIZ = Path(__file__).resolve().parent.parent
DB = sys.argv[1] if len(sys.argv) > 1 else "C:/dados-bh-data/work/dadosbh.duckdb"
SAIDA = RAIZ / "data" / "busca"
LADO = 1000                 # m, quadrado dos contornos (mesmo esquema de data/terreno)
TOL = 0.3                   # m, simplificação dos contornos
DADOS_DE = "2026-11-14"     # data da tabela `lote` do Radar (cadastro imobiliário de 13/11/2026)
I16 = 32767

# ---------------------------------------------------------------- rótulos (ordem = valor bruto; NÃO reordenar)
ZONAS = [("OP-1", "Ocupação Preferencial 1"), ("OP-2", "Ocupação Preferencial 2"), ("OP-3", "Ocupação Preferencial 3"),
         ("OM-1", "Ocupação Moderada 1"), ("OM-2", "Ocupação Moderada 2"), ("OM-3", "Ocupação Moderada 3"),
         ("OM-4", "Ocupação Moderada 4"), ("PA-1", "Preservação Ambiental 1"), ("PA-2", "Preservação Ambiental 2"),
         ("PA-3", "Preservação Ambiental 3"), ("CR", "Centralidade Regional"),
         ("AGEE", "Área de Grandes Equipamentos Econômicos"), ("AGEUC", "Área de Grandes Equipamentos de Uso Coletivo"),
         ("ZEIS-1", "Zona Especial de Interesse Social 1"), ("ZEIS-2", "Zona Especial de Interesse Social 2"),
         ("AEIS-1", "Área Especial de Interesse Social 1"), ("AEIS-2", "Área Especial de Interesse Social 2")]
PADROES = [("P1", "P1 (acabamento mais simples)"), ("P2", "P2"), ("P3", "P3"), ("P4", "P4"),
           ("P5", "P5 (acabamento mais alto)"), ("TE", "TE (terreno, sem construção)")]
TIPOS = [("CASA", "Casa"), ("APARTAMENTO", "Apartamento"), ("LOTE VAGO", "Lote vago"), ("BARRACAO", "Barracão"),
         ("LOJA", "Loja"), ("GALPAO", "Galpão"), ("SALA", "Sala"),
         ("CASA COM OCUPACAO NAO RESIDENCIAL", "Casa com uso não residencial"),
         ("BARRACAO COM OCUPACAO NAO RESIDENCIAL", "Barracão com uso não residencial"),
         ("APARTAMENTO COM OCUPACAO NAO RESIDENCIAL", "Apartamento com uso não residencial"),
         ("VAGA DE GARAGEM RESIDENCIAL", "Vaga de garagem (residencial)"),
         ("VAGA DE GARAGEM NAO RESIDENCIAL", "Vaga de garagem (não residencial)")]
USOS22 = [("RESIDENCIAL", "Residencial"), ("MISTO", "Misto"), ("NAO RESIDENCIAL", "Não residencial"),
          ("LOTE VAGO", "Lote vago"), ("PARQUE", "Parque"), ("SEM INFORMACAO", "Sem informação na tipologia")]
SITUACOES = [
    ("construido_ok", "Construído", "construção no cadastro igual ou acima do CA mínimo (ou zona sem CA mínimo)"),
    ("cadastro_construido_abaixo_camin", "Construído abaixo do CA mínimo",
     "cadastro e foto de 2015 concordam: tem construção, mas abaixo do CA mínimo"),
    ("cadastro_construido_foto_acima_camin", "Abaixo do CA mínimo no cadastro, não na foto",
     "o cadastro tem construção abaixo do CA mínimo, mas a projeção de 2015 sozinha já alcança o mínimo"),
    ("cadastro_zero_foto_construida", "Sem construção no cadastro, mas há edificação na foto",
     "zero construído no cadastro, mas há edificação na foto de 2015"),
    ("cadastro_zero_sem_pegada", "Sem construção no cadastro e na foto",
     "zero no cadastro e sem edificação em 2015, mas a tipologia de 2022 não confirma o vazio"),
    ("vazio_todas_as_fontes", "Vazio (3 fontes concordam)",
     "zero no cadastro, lote vago na tipologia de 2022 e sem edificação na foto de 2015"),
    ("sem_cadastro", "Sem cadastro imobiliário", "o lote não tem registro no cadastro do IPTU"),
]
NATUREZAS = [
    ("sem_indicio_publico", "Sem indício de imóvel público",
     "tem cadastro do IPTU e nenhuma evidência de uso público (não prova que seja particular)"),
    ("publico_pbh", "Imóvel da Prefeitura", "está no cadastro de imóveis da PBH"),
    ("infraestrutura", "Infraestrutura", "trevo, canteiro, viaduto, estação, ETE, aeroporto"),
    ("praca_parque_ambiental", "Praça, parque ou área ambiental", "praça, parque, unidade de conservação"),
    ("cemiterio", "Cemitério", "cemitério ou necrópole"),
    ("equipamento_publico", "Equipamento público", "escola pública, posto de saúde, cultura, esporte, mercado"),
    ("em_desapropriacao", "Em desapropriação", "dentro do cadastro de desapropriação da PBH"),
    ("institucional", "Institucional", "escola particular, hospital, ensino superior, igreja"),
    ("sem_cadastro_assentamento_informal", "Sem cadastro: assentamento informal",
     "fora do cadastro do IPTU, em vila, favela ou assentamento informal"),
    ("sem_cadastro_faixa_estreita", "Sem cadastro: faixa estreita",
     "fora do cadastro do IPTU e muito estreito (provável sobra, viela ou faixa)"),
    ("sem_cadastro_a_investigar", "Sem cadastro: a investigar", "fora do cadastro do IPTU, sem outra evidência"),
]
# restrições: bit i = a camada cobre >= limiar do lote. Mesma ordem e limiares do Radar (gerar_busca_site.py).
RESTR = [("app", "Área de Preservação Permanente (APP)"), ("risco_escorregamento", "Risco de escorregamento"),
         ("risco_inundacao", "Risco de inundação"), ("bem_cultural_tombado", "Bem cultural tombado"),
         ("conexao_fundo_vale", "Conexão de fundo de vale"), ("parque", "Parque"), ("vila_favela", "Vila ou favela"),
         ("loteamento_irregular", "Loteamento irregular"), ("aeis", "Área Especial de Interesse Social (AEIS)"),
         ("projeto_viario_prioritario", "Projeto viário prioritário"), ("operacao_urbana", "Operação urbana"),
         ("entorno_protecao_iepha", "Entorno de proteção do IEPHA"),
         ("entorno_protecao_iphan", "Entorno de proteção do IPHAN"), ("conexao_verde", "Conexão verde")]
LIMIAR = {k: 0.10 for k, _ in RESTR} | {"bem_cultural_tombado": 0.01}
BIT_NAO_VERIFICADO = 15     # restrições não verificadas no lote (camadas sem dado): NUNCA ler como "sem restrição"
ADES = [("ADE Avenida do Contorno", "ADE Avenida do Contorno"), ("ADE Bacia da Pampulha", "ADE Bacia da Pampulha"),
        ("ADE Barragem Santa Lucia", "ADE Barragem Santa Lúcia"), ("ADE Belvedere", "ADE Belvedere"),
        ("ADE Belvedere III", "ADE Belvedere III"), ("ADE Buritis", "ADE Buritis"),
        ("ADE Cidade Jardim", "ADE Cidade Jardim"), ("ADE Distrito da Moda", "ADE Distrito da Moda"),
        ("ADE Estoril", "ADE Estoril"), ("ADE Mangabeiras", "ADE Mangabeiras"), ("ADE Mirantes", "ADE Mirantes"),
        ("ADE Pampulha", "ADE Pampulha"), ("ADE Primeiro de Maio", "ADE Primeiro de Maio"),
        ("ADE Quilombo Manzo Ngunzo Kaiango", "ADE Quilombo Manzo Ngunzo Kaiango"),
        ("ADE Quilombo dos Luizes", "ADE Quilombo dos Luízes"),
        ("ADE Quilombo dos Mangueiras", "ADE Quilombo dos Mangueiras"),
        ("ADE Regiao da Lagoinha", "ADE Região da Lagoinha"), ("ADE Santa Lucia", "ADE Santa Lúcia"),
        ("ADE Santa Tereza", "ADE Santa Tereza"), ("ADE Sao Bento", "ADE São Bento"),
        ("ADE Serra do Curral", "ADE Serra do Curral"), ("ADE Trevo", "ADE Trevo"),
        ("ADE Vale do Arrudas", "ADE Vale do Arrudas"), ("ADE Venda Nova", "ADE Venda Nova")]
VAZIO = {"ocupado": 0, "so_uma_fonte": 1, "provavel": 2, "confirmado": 3}
MORADIA = {"admitido": 0, "restrito": 1, "proibido": 2, "indefinido": 3}

# ---------------------------------------------------------------- leitura
t0 = dt.datetime.now()
con = duckdb.connect(DB, read_only=True)
pct = ", ".join(f"COALESCE(l.pct_{k}, 0) AS p_{k}" for k, _ in RESTR)
toca_nulo = " OR ".join(f"l.toca_{k} IS NULL" for k, _ in RESTR)
A = con.execute(f"""
  SELECT l.nulotctm, g.geom_wkb, l.area_lote_m2, l.largura_media_m, l.bairro_codigo, l.bairro_nome, l.zona_sigla,
         l.n_zonas, l.ca_min, l.ca_bas_efetivo, l.ca_max_efetivo, l.sem_cadastro, l.area_construida_m2, l.n_registros,
         l.padrao_comum, l.tipo_construtivo_comum, l.tip_uso, l.ano_construcao_mediano, l.altura_moda_max_2015_m,
         l.pegada_2015_m2, l.situacao_construcao, l.vazio_nivel, l.ades, l.centralidade_local_pct, l.natureza,
         l.uso_residencial, l.n_projetos_serie, l.n_em_obra,
         COALESCE((year(l.ultima_aprovacao) - 1900) * 12 + month(l.ultima_aprovacao), 0) AS aprov_m, ({toca_nulo}) AS restr_nulo, {pct}
  FROM lote l JOIN lote_geo g USING (nulotctm)""").fetchnumpy()
N = len(A["nulotctm"])
print("lotes:", N, flush=True)
assert N == con.execute("SELECT count(*) FROM lote").fetchone()[0], "lote sem geometria em lote_geo"

geom = shapely.from_wkb(np.asarray([bytes(w) for w in A["geom_wkb"]], dtype=object))
del A["geom_wkb"]
print("geometrias inválidas (usadas como estão, sem buffer(0)):", int((~shapely.is_valid(geom)).sum()), flush=True)

# ---------------------------------------------------------------- ponto interno (abre a ficha certa)
# centróide quando cai dentro; senão ponto na superfície. Depois de arredondar para f32 (lon/lat no índice),
# confere de novo: se o ponto arredondado sair do lote, usa o centro do maior círculo inscrito.
ida = Transformer.from_crs(31983, 4326, always_xy=True)
volta = Transformer.from_crs(4326, 31983, always_xy=True)
pt = shapely.centroid(geom)
fora = ~shapely.contains_properly(geom, pt)
pt[fora] = shapely.point_on_surface(geom[fora])
print("centróide fora do lote (trocado por ponto na superfície):", int(fora.sum()), flush=True)


def f32_dentro(pontos, idx):
    x, y = shapely.get_x(pontos), shapely.get_y(pontos)
    lon, lat = ida.transform(x, y)
    lon32, lat32 = np.float32(lon), np.float32(lat)
    xb, yb = volta.transform(lon32.astype(np.float64), lat32.astype(np.float64))
    ok = shapely.contains_xy(geom[idx], xb, yb)
    return lon32, lat32, ok


todos = np.arange(N)
lon32, lat32, ok = f32_dentro(pt, todos)
ruins = np.flatnonzero(~ok)
print("ponto interno que sai do lote ao arredondar para f32:", len(ruins), flush=True)
if len(ruins):
    pt[ruins] = shapely.get_point(shapely.maximum_inscribed_circle(geom[ruins], 0.01), 0)
    l2, a2, ok2 = f32_dentro(pt[ruins], ruins)
    lon32[ruins], lat32[ruins] = l2, a2
    print("  depois do círculo inscrito, ainda fora (lote estreito demais para f32):", int((~ok2).sum()), flush=True)
px, py = shapely.get_x(pt), shapely.get_y(pt)

# ---------------------------------------------------------------- ordem das linhas: por quadrado, depois código
qe = np.floor(px / LADO).astype(np.int64)
qn = np.floor(py / LADO).astype(np.int64)
cod = A["nulotctm"].astype(str)
assert all(len(c) == 12 and c.isdigit() for c in cod), "NULOTCTM fora do padrão de 12 dígitos"
ordem = np.lexsort((cod, qn, qe))
for k in list(A):
    A[k] = A[k][ordem]
geom, px, py, qe, qn, cod = geom[ordem], px[ordem], py[ordem], qe[ordem], qn[ordem], cod[ordem]
lon32, lat32 = lon32[ordem], lat32[ordem]

quads, quad_idx = np.unique(np.stack([qe, qn], 1), axis=0, return_inverse=True)
quad_idx = quad_idx.ravel()
print("quadrados de 1 km com lotes:", len(quads), flush=True)


# ---------------------------------------------------------------- colunas
def nulos(v):
    """máscara de nulo para arrays numéricos (NaN) ou mascarados do fetchnumpy"""
    if np.ma.isMaskedArray(v):
        return np.ma.getmaskarray(v)
    v = np.asarray(v)
    return np.isnan(v) if v.dtype.kind == "f" else np.zeros(len(v), bool)


def num(nome, dtype=float):
    v = A[nome]
    m = nulos(v)
    return np.ma.filled(v.astype(float), np.nan) if np.ma.isMaskedArray(v) else np.asarray(v, float), m


def escala(nome, fator, tipo, nulo, teto=None):
    v, m = num(nome)
    r = np.round(np.where(m, 0, v) * fator)
    if teto is not None:
        r = np.minimum(r, teto)
    lim = np.iinfo(tipo).max
    assert r.max() < lim if nulo == lim else r.max() <= lim, f"{nome} não cabe em {tipo}"
    assert nulo <= lim or not m.any(), f"{nome} tem nulos mas a coluna não tem valor nulo"
    assert r.min() >= 0, f"{nome} negativo"
    return np.where(m, nulo, r).astype(tipo)


avisos = []


def dicionario(nome_dict, coluna, tabela, nulo=255, tipo=np.uint8):
    codigos = [t[0] for t in tabela]
    entradas = [{"cod": t[0], "rotulo": t[1], **({"detalhe": t[2]} if len(t) > 2 else {})} for t in tabela]
    v = A[coluna]
    m = nulos(v)
    vals = np.ma.filled(v, None) if np.ma.isMaskedArray(v) else v
    out = np.full(N, nulo, dtype=tipo)
    pos = {c: i for i, c in enumerate(codigos)}
    for i, (x, nul) in enumerate(zip(vals, m)):
        if nul or x is None:
            continue
        if x not in pos:   # valor novo na base: entra no fim, com o texto cru (avisa para escrever o rótulo)
            pos[x] = len(entradas)
            entradas.append({"cod": x, "rotulo": str(x)})
            avisos.append(f"{nome_dict}: valor sem rótulo '{x}'")
        out[i] = pos[x]
    assert len(entradas) < nulo
    return out, entradas


C = {}  # nome -> (array, escala, nulo, dict)
C["lon"] = (lon32, None, None, None)
C["lat"] = (lat32, None, None, None)
C["cod_hi"] = (np.array([int(c[:4]) for c in cod], np.uint16), None, None, None)
C["cod_lo"] = (np.array([int(c[4:]) for c in cod], np.uint32), None, None, None)
C["quad"] = (quad_idx.astype(np.uint16), None, None, None)
# arredondados antes do f32 (área e construída a 0,1 m²; projeção de 2015 a 1 m²): comprime ~0,8 MB a menos
C["area"] = (np.round(num("area_lote_m2")[0], 1).astype(np.float32), None, None, None)
C["larg"] = (escala("largura_media_m", 10, np.uint16, 65535), 10, 65535, None)

bai_cod, bm = num("bairro_codigo")
bai_nome = A["bairro_nome"]
par = sorted({(int(c), n) for c, n, mm in zip(bai_cod, bai_nome, bm) if not mm})
assert len({c for c, _ in par}) == len(par), "bairro com dois nomes"
BAIRROS = [{"cod": c, "rotulo": n} for c, n in par]
pos_b = {c: i for i, (c, _) in enumerate(par)}
C["bairro"] = (np.array([65535 if mm else pos_b[int(c)] for c, mm in zip(bai_cod, bm)], np.uint16), None, 65535, "bairros")

zonas_out, zonas_dict = dicionario("zonas", "zona_sigla", ZONAS)
C["zona"] = (zonas_out, None, 255, "zonas")
C["zona_mista"] = ((num("n_zonas")[0] > 1).astype(np.uint8), None, None, None)
C["ca_min"] = (escala("ca_min", 100, np.uint16, 65535), 100, 65535, None)
C["ca_bas"] = (escala("ca_bas_efetivo", 100, np.uint16, 65535), 100, 65535, None)
C["ca_max"] = (escala("ca_max_efetivo", 100, np.uint16, 65535), 100, 65535, None)

sem_cad = np.asarray(A["sem_cadastro"], bool)
constr = num("area_construida_m2")[0]
C["construida"] = (np.where(sem_cad, np.nan, np.round(constr, 1)).astype(np.float32), None, "NaN", None)
C["unid"] = (escala("n_registros", 1, np.uint16, 65535), None, 65535, None)
padrao_out, padrao_dict = dicionario("padroes", "padrao_comum", PADROES)
tipo_out, tipo_dict = dicionario("tipos", "tipo_construtivo_comum", TIPOS)
uso_out, uso_dict = dicionario("usos22", "tip_uso", USOS22)
C["padrao"] = (padrao_out, None, 255, "padroes")
C["tipo"] = (tipo_out, None, 255, "tipos")
C["uso22"] = (uso_out, None, 255, "usos22")
C["ano"] = (escala("ano_construcao_mediano", 1, np.uint16, 0), None, 0, None)

# foto de 2015 cobre a cidade toda: lote SEM edificação nela tem pegada/altura NULL na base = observado "nenhuma".
# Aqui vira 0 (não é "não verificado"); o nulo do contrato continua reservado.
peg, pm = num("pegada_2015_m2")
alt, am = num("altura_moda_max_2015_m")
assert (pm == am).all(), "pegada e altura de 2015 com nulos diferentes: rever a regra do zero"
C["alt15"] = (np.round(np.where(am, 0, alt) * 10).astype(np.uint16), 10, 65535, None)
C["pegada"] = (np.where(pm, 0, np.round(peg)).astype(np.float32), None, "NaN", None)

situ_out, situ_dict = dicionario("situacoes", "situacao_construcao", SITUACOES)
assert (situ_out != 255).all()
C["situ"] = (situ_out, None, None, "situacoes")
vz = A["vazio_nivel"]
vzm = nulos(vz)
vzv = np.ma.filled(vz, None) if np.ma.isMaskedArray(vz) else vz
C["vazio"] = (np.array([255 if mm or x is None else VAZIO[x] for x, mm in zip(vzv, vzm)], np.uint8), None, 255, None)

restr = np.zeros(N, np.uint16)
for i, (k, _) in enumerate(RESTR):
    restr |= ((np.asarray(A[f"p_{k}"], float) >= LIMIAR[k]).astype(np.uint16) << i)
rn = np.asarray(np.ma.filled(A["restr_nulo"], True) if np.ma.isMaskedArray(A["restr_nulo"]) else A["restr_nulo"], bool)
restr[rn] |= np.uint16(1 << BIT_NAO_VERIFICADO)
C["restr"] = (restr, None, None, None)

pos_ade = {c: i for i, (c, _) in enumerate(ADES)}
ades = np.zeros(N, np.uint32)
adv = np.ma.filled(A["ades"], "") if np.ma.isMaskedArray(A["ades"]) else A["ades"]
for i, s in enumerate(adv):
    for nome in (s or "").split(" | "):
        nome = nome.strip()
        if not nome:
            continue
        if nome not in pos_ade:
            pos_ade[nome] = len(ADES)
            ADES.append((nome, nome))
            avisos.append(f"ades: valor sem rótulo '{nome}'")
        ades[i] |= np.uint32(1 << pos_ade[nome])
assert len(ADES) <= 32
C["ades"] = (ades, None, None, None)
C["centr"] = (escala("centralidade_local_pct", 100, np.uint8, 256), None, None, None)
nat_out, nat_dict = dicionario("naturezas", "natureza", NATUREZAS)
assert (nat_out != 255).all()
C["natureza"] = (nat_out, None, None, "naturezas")
mor = A["uso_residencial"]
morv = np.ma.filled(mor, "indefinido") if np.ma.isMaskedArray(mor) else mor
C["moradia"] = (np.array([MORADIA.get(x or "indefinido", 3) for x in morv], np.uint8), None, None, None)
C["proj"] = (escala("n_projetos_serie", 1, np.uint8, 256, teto=255), None, None, None)
C["obra"] = (escala("n_em_obra", 1, np.uint8, 256, teto=255), None, None, None)

# última aprovação: meses desde jan/1900 + 1 (0 = nenhuma). O contrato previa "desde 2000-01", mas há 4.838 lotes
# com aprovação antes de 2000 (desde 1901): não cabiam.
aprov = np.asarray(np.ma.filled(A["aprov_m"], 0) if np.ma.isMaskedArray(A["aprov_m"]) else A["aprov_m"], np.int64)
assert aprov.min() >= 0 and aprov.max() < 65535
C["aprov"] = (aprov.astype(np.uint16), None, 0, None)

# ---------------------------------------------------------------- índice em colunas
TIPO = {np.dtype(np.uint8): "u8", np.dtype(np.uint16): "u16", np.dtype(np.uint32): "u32",
        np.dtype(np.int32): "i32", np.dtype(np.float32): "f32"}
SAIDA.mkdir(parents=True, exist_ok=True)
(SAIDA / "c").mkdir(exist_ok=True)
buf = io.BytesIO()
colunas = []
for nome, (arr, esc, nulo, dic) in C.items():
    arr = np.ascontiguousarray(arr)
    assert len(arr) == N, nome
    while buf.tell() % 4:
        buf.write(b"\0")
    c = {"nome": nome, "tipo": TIPO[arr.dtype], "offset": buf.tell()}
    if esc:
        c["escala"] = esc
    if nulo is not None:
        c["nulo"] = nulo
    if dic:
        c["dict"] = dic
    colunas.append(c)
    buf.write(arr.astype(arr.dtype.newbyteorder("<"), copy=False).tobytes())
bruto = buf.getvalue()
with open(SAIDA / "indice.bin.gz", "wb") as f, gzip.GzipFile(fileobj=f, mode="wb", compresslevel=9, mtime=0) as gz:
    gz.write(bruto)
print(f"índice: {len(bruto) / 1e6:.1f} MB bruto, {(SAIDA / 'indice.bin.gz').stat().st_size / 1e6:.2f} MB gzip", flush=True)

# ---------------------------------------------------------------- contornos
simp = shapely.simplify(geom, TOL, preserve_topology=True)
partes, de = shapely.get_parts(simp, return_index=True)
aneis = shapely.get_exterior_ring(partes)        # só o anel externo de cada parte (furos ficam de fora)
xy, de_anel = shapely.get_coordinates(aneis, return_index=True)
lote_do_anel = de[np.arange(len(partes))]
lote_do_pt = lote_do_anel[de_anel]
q = np.round((xy - np.stack([qe[lote_do_pt], qn[lote_do_pt]], 1) * LADO) * 10).astype(np.int64)
estoura = np.zeros(N, bool)
np.logical_or.at(estoura, lote_do_pt, (np.abs(q) > I16).any(1))
print("lotes que passam de ±3,2767 km do canto do quadrado (cortados no limite):", int(estoura.sum()), flush=True)
cortados = []
if estoura.any():
    # lotes gigantes (parques, glebas): corta a geometria no retângulo que cabe em i16 e refaz os pontos deles
    for i in np.flatnonzero(estoura):
        x0, y0 = qe[i] * LADO, qn[i] * LADO
        g = shapely.clip_by_rect(simp[i], x0 - 3276.7, y0 - 3276.7, x0 + 3276.7, y0 + 3276.7)
        cortados.append({"linha": int(i), "cod": cod[i], "area_m2": round(float(A["area_lote_m2"][i]), 1),
                         "fica_m2": round(float(g.area), 1)})
        simp[i] = g
    partes, de = shapely.get_parts(simp, return_index=True)
    aneis = shapely.get_exterior_ring(partes)
    xy, de_anel = shapely.get_coordinates(aneis, return_index=True)
    lote_do_anel = de[np.arange(len(partes))]
    lote_do_pt = lote_do_anel[de_anel]
    q = np.round((xy - np.stack([qe[lote_do_pt], qn[lote_do_pt]], 1) * LADO) * 10).astype(np.int64)
    q = np.clip(q, -I16, I16)

# separa os anéis e tira pontos repetidos (depois de arredondar a 1 dm) e o fechamento
fim_anel = np.r_[np.flatnonzero(np.diff(de_anel)) + 1, len(de_anel)]
ini_anel = np.r_[0, fim_anel[:-1]]
anel_id = de_anel[ini_anel]                      # índice da parte de cada anel
por_lote = [[] for _ in range(N)]
pontos_total = descartados = 0
for a, b, pid in zip(ini_anel, fim_anel, anel_id):
    r = q[a:b]
    if len(r) > 1 and (r[0] == r[-1]).all():
        r = r[:-1]
    if len(r) > 1:
        manter = np.r_[True, (np.diff(r, axis=0) != 0).any(1)]
        r = r[manter]
        if len(r) > 1 and (r[0] == r[-1]).all():
            r = r[:-1]
    if len(r) < 3:
        descartados += 1
        continue
    por_lote[lote_do_anel[pid]].append(r.astype("<i2"))
    pontos_total += len(r)
sem_contorno = [i for i in range(N) if not por_lote[i]]
print("anéis descartados (menos de 3 pontos após arredondar):", descartados, "| lotes sem contorno:", len(sem_contorno), flush=True)
assert all(len(r) < 65536 for rs in por_lote for r in rs) and max(len(rs) for rs in por_lote) < 65536

for f in (SAIDA / "c").glob("*.bin.gz"):
    f.unlink()
tam_c = 0
lotes_q = []
inicio = np.r_[0, np.flatnonzero(np.diff(quad_idx)) + 1]
fim = np.r_[inicio[1:], N]
for k, (a, b) in enumerate(zip(inicio, fim)):
    e, n = int(quads[k][0]), int(quads[k][1])
    out = io.BytesIO()
    linhas = [i for i in range(a, b) if por_lote[i]]
    out.write(np.uint32(len(linhas)).astype("<u4").tobytes())
    for i in linhas:
        out.write(np.array([i], "<u4").tobytes())
        out.write(np.array([len(por_lote[i])], "<u2").tobytes())
        for r in por_lote[i]:
            out.write(np.array([len(r)], "<u2").tobytes())
            out.write(r.tobytes())
    arq = SAIDA / "c" / f"{e}_{n}.bin.gz"
    with open(arq, "wb") as fh, gzip.GzipFile(fileobj=fh, mode="wb", compresslevel=9, mtime=0) as gz:
        gz.write(out.getvalue())
    tam_c += arq.stat().st_size
    lotes_q.append(len(linhas))
print(f"contornos: {pontos_total} pontos, {len(quads)} arquivos, {tam_c / 1e6:.2f} MB gzip", flush=True)

# caixa de cada quadrado em graus (conservadora: os 4 cantos), para o navegador escolher o que baixar sem projeção
caixas = []
for (e, n) in quads:
    xs = np.array([e, e + 1, e, e + 1]) * LADO
    ys = np.array([n, n, n + 1, n + 1]) * LADO
    lo, la = ida.transform(xs, ys)
    caixas.append([round(float(lo.min()), 5), round(float(la.min()), 5), round(float(lo.max()), 5), round(float(la.max()), 5)])

# ---------------------------------------------------------------- meta.json
DICTS = {"bairros": BAIRROS, "zonas": zonas_dict, "padroes": padrao_dict, "tipos": tipo_dict,
         "usos22": uso_dict, "situacoes": situ_dict, "naturezas": nat_dict}
meta = {
    "versao": 1,
    "gerado": dt.date.today().isoformat(),
    "dados_de": DADOS_DE,
    "n": N,
    "colunas": colunas,
    # dicts: valor bruto -> texto curto para a tela (zona e padrão pela sigla, que é como a ficha e o ca_quota.json falam)
    "dicts": {k: [e["cod" if k in ("zonas", "padroes") else "rotulo"] for e in v] for k, v in DICTS.items()},
    # detalhes: o mesmo, completo (código cru da base, rótulo por extenso e explicação quando houver)
    "detalhes": DICTS,
    "valores": {
        "vazio": ["Ocupado", "Vazio em só uma fonte", "Vazio provável (2 fontes)", "Vazio confirmado (3 fontes)"],
        "moradia": ["Moradia admitida", "Moradia com restrição", "Moradia proibida", "Indefinido"],
    },
    # bits: posição na lista = número do bit
    "bits": {"restr": [r for _, r in RESTR], "ades": [r for _, r in ADES]},
    "bits_detalhes": {
        "restr": [{"bit": i, "cod": k, "rotulo": r, "limiar": LIMIAR[k]} for i, (k, r) in enumerate(RESTR)],
        "ades": [{"bit": i, "cod": c, "rotulo": r} for i, (c, r) in enumerate(ADES)],
    },
    "restr_nao_verificado": {"bit": BIT_NAO_VERIFICADO, "rotulo": "Restrições não verificadas neste lote"},
    "fontes": {
        "texto": "PBH/Prodabel, CC BY 4.0; cadastro imobiliário 13/11/2026; zoneamento Lei 11.181/19; voo 2015; tipologia 2022",
        "licenca": "CC BY 4.0 (Prefeitura de Belo Horizonte / Prodabel)",
        "lotes": "lotes do CTM (PBH/Prodabel): contorno, área, largura média",
        "cadastro": "cadastro imobiliário (IPTU) de 13/11/2026: área construída, unidades, padrão, tipo, ano",
        "zoneamento": "Lei 11.181/2019 (Plano Diretor), Anexo XII: zona, ADEs, coeficientes de aproveitamento",
        "edificacoes_2015": "edificações do voo de 2015 (PBH): projeção e altura",
        "tipologia_2022": "tipologia de uso e ocupação de 2022 (PBH)",
        "restricoes": "camadas da PBH: APP, risco geológico, inundação, patrimônio, fundo de vale, parques, vilas e favelas, "
                      "loteamentos irregulares, AEIS, projeto viário, operação urbana, entornos IEPHA/IPHAN, conexão verde",
        "projetos": "projetos aprovados e licenciamentos da PBH",
    },
    "avisos": {
        "estimativa": "Potencial = área × CA: não considera afastamentos, taxa de ocupação, altura nem CINDACTA.",
        "vazio": "\"Vazio\" no nível confirmado acerta ~87% (conferência manual do Radar); só uma fonte erra mais.",
        "nulo": "Valor nulo = não verificado / não se aplica: nunca mostrar como zero ou \"não\".",
        "pegada_alt15": "0 = nenhuma edificação no lote no voo de 2015 (a foto cobre a cidade toda).",
    },
    "contornos": {
        "pasta": "c", "tamanho_m": LADO, "tolerancia_m": TOL, "unidade": "dm",
        "quadrados": [[int(e), int(n), nl, *cx] for (e, n), nl, cx in zip(quads, lotes_q, caixas)],
        "quadrados_formato": ["E_km", "N_km", "n_lotes", "oeste", "sul", "leste", "norte"],
        "cortados": cortados,
    },
}
(SAIDA / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("meta.json:", round((SAIDA / "meta.json").stat().st_size / 1e3, 1), "kB")
for a in avisos[:20]:
    print("AVISO", a)
print("tempo:", dt.datetime.now() - t0)
