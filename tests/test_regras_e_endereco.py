"""Funções puras da correção de 25/12/2026. Sem os dados do site e sem rede:  python -I tests/test_regras_e_endereco.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "engine"))
from altimetria_lote import combinar_limites, interpretar   # noqa: E402
from consulta import aplicar_fundo_vale, aplicar_pampulha, fracao_fundo_vale, tp_por_area   # noqa: E402
from consulta import regras_especiais as r                   # noqa: E402
from geocode import conferir, separar_digitado   # noqa: E402

assert r("OP-1", [], None)["amd_texto"] is None and r("OP-1", [], None)["af_piso"] is None
assert r("PA-1", ["ADE Pampulha"], None)["amd_texto"] == "Vedada" and r("PA-1", ["ADE Pampulha"], None)["af_piso"] == 5
assert r("PA-1", ["ADE Pampulha"], None)["lat_piso"] == 3
assert r("OM-2", ["ADE Cidade Jardim"], None)["af_piso"] == 10
assert r("AEIS_2", ["ADE Trevo"], None)["af_piso"] == 5 and r("ZEIS_1", [], None)["amd_texto"] == "13 m"
assert r("ZEIS-1", [], None)["af_piso"] is None and "dispensado" in r("ZEIS-1", [], None)["af_aviso"]
c = ["ADE Avenida do Contorno"]
assert r("OP-3", c, "ADE Avenida do Contorno - Setor ADE Residencial Central")["amd_teto"] == 5
assert r("OP-3", c, None)["amd_teto"] == 5
assert r("OP-3", c, "ADE Avenida do Contorno - Setor ADE Savassi")["amd_teto"] is None
assert r("OM-2", ["ADE Barragem Santa Lucia"], None, 1200)["af_piso"] == 5


# auditoria de 25/12, itens G4 e G5
msg = "20% para terrenos com área maior que 360m² ou 10% para terrenos com área menor ou igual a 360m²"
assert tp_por_area([(20.0, msg), (10.0, msg)], 130)[0] == 10 and tp_por_area([(20.0, msg), (10.0, msg)], 1000)[0] == 20
assert tp_por_area([(20.0, msg)], 130)[0] == 10
assert tp_por_area([(20.0, msg), (10.0, msg)], None)[0] == 20 and tp_por_area([(float("nan"), None)], 100)[0] is None


def pamp(ades, setores, sigla="OP-1", centro=False):
    f = {"coef_aproveitamento": {"ca_min": 0.3, "ca_bas": 1.0, "ca_max": 2.0, "ca_cent": 3.0, "qt_m2_un": 40}}
    aplicar_pampulha(f, ades, setores, sigla, centro)
    return f["coef_aproveitamento"]


b = ["ADE Bacia da Pampulha"]
assert pamp(b, ["ADE Bacia da Pampulha - Setor 1 - x"])["ca_bas"] == 0.3 and pamp(b, ["ADE Bacia da Pampulha - Setor 1 - x"])["ca_max"] is None
assert pamp(b, ["ADE Bacia da Pampulha - Setor 2 - x"])["ca_bas"] == 0.6 and pamp(b, ["ADE Bacia da Pampulha - Setor 2 - x"], "AEIS_2")["ca_bas"] == 1.0
assert pamp(b, ["ADE Bacia da Pampulha - Setor 3 - x"])["ca_max"] == 2.0 and pamp(b, [])["ca_bas"] == 1.0 and "setor" in pamp(b, [])["obs"]
assert pamp(["ADE Pampulha"], ["ADE Pampulha - Setor Lagoa da Pampulha"])["qt_m2_un"] is None


def m(rua, numero, tipo="address", cidade="Belo Horizonte"):
    return {"rua": rua, "numero": numero, "tipo": tipo, "cidade": cidade}


assert conferir("Rua da Bahia, 1000", m("Rua da Bahia", "1000")) is None
assert conferir("av afonso pena 1500 centro", m("Avenida Afonso Pena", "1500")) is None
assert conferir("Av. do Contorno, nº 6061", m("Avenida do Contorno", "6061")) is None
assert conferir("Rua 7 de Setembro 10", m("Rua 7 de Setembro", "10")) is None
assert conferir("Praça Sete de Setembro, 1", m("Rua Sete de Setembro", "1")) == "diferente"
assert conferir("Avenida Afonso Pena", m("Avenida Afonso Pena", None, "street")) == "sem_numero"
assert conferir("Rua da Bahia, 999999", m("Rua da Bahia", None, "street")) == "diferente"
assert conferir("Rua da Bahia, -1", m("Rua da Bahia", "1")) == "sem_numero"
assert conferir("Avenida Paulista, 1000, São Paulo", m("Rua São Paulo", "1000")) == "diferente"
assert conferir("Rua X, 500, São Paulo", m("Rua X", "500")) is None          # bairro de BH
assert conferir("Rua X, 500, Santa Luzia", m("Rua X", "500")) is None        # idem
assert conferir("Rua X, 500, Centro, São Paulo - SP", m("Rua X", "500")) == "fora_de_bh"
assert conferir("Rua X, 500, Santa Luzia", m("Rua X", "500", cidade="Santa Luzia")) == "fora_de_bh"
assert conferir("Rua X, 500, Contagem", m("Rua X", "500")) == "fora_de_bh"
assert conferir("Rua Zzyzqx Inexistente, 123", m("Rua Belo Horizonte", "123", cidade="Contagem")) == "fora_de_bh"
assert conferir("Rua Pena, 10", m("Avenida Afonso Pena", "10")) == "diferente"
assert separar_digitado("Rua 7")[1] is None

assert interpretar({"features": []}) is None


def alt(*regs):
    return interpretar({"features": [{"properties": {"VALOR_REFERENCIA": v, "DESC_DIRETRIZ_PROTECAO": t}} for t, v in regs]})


BASE_T = "Altimetria máxima para novas edificações "
# os 27 formatos distintos da camada em 25/12/2026
for n in (7, 9, 10, 14, 15, 16, 18, 20, 21, 24, 27, 33, 38, 43, 48, 53, 63, 68):
    ponto_final = "" if n == 18 else "."
    a = alt((f"{BASE_T}de {n:02d} metros{ponto_final}", n))
    assert a == {"max_m": n, "texto": None, "cota": False}, (n, a)
assert alt((BASE_T + "de 07,5 metros. ", 7.5))["max_m"] == 7.5
for n in (990, 1015, 1035, 1060, 1080, 1120):
    a = alt((f"{BASE_T}até o limite da cota {n}", n))
    assert a["max_m"] is None and a["cota"] and str(n) in a["texto"]
a = alt(("Até o nível 955 metros.", 955))
assert a["max_m"] is None and a["cota"]
a = alt(("Altimetria referente ao imóvel existente no lote.", 0))
assert a["max_m"] is None and not a["cota"] and "existente" in a["texto"]
# combinados, divergentes e formato novo
assert alt((BASE_T + "de 09 metros.", 9), (BASE_T + "de 07 metros.", 7))["max_m"] == 7
a = alt((BASE_T + "de 09 metros.", 9), (BASE_T + "até o limite da cota 1035", 1035))
assert a["max_m"] == 9 and a["cota"] and "1035" in a["texto"]
assert alt((BASE_T + "de 09 metros.", 12))["max_m"] is None
assert alt(("Gabarito de 9 pavimentos", 9))["max_m"] is None
assert alt((BASE_T + "de 999 metros.", 999))["max_m"] is None

# ADE: altimetria, divisa na Zeis e Hipercentro
assert r("OM-2", ["ADE Cidade Jardim"], None)["alt_max"] == 9 and r("PA-1", ["ADE Pampulha"], None)["alt_max"] == 9
assert r("OM-2", ["ADE Trevo"], None)["alt_max"] == 9 and r("AGEUC", ["ADE Trevo"], None)["alt_max"] == 12
assert r("AEIS_2", ["ADE Trevo"], None)["alt_max"] == 12
p = r("ZEIS-1", ["ADE Primeiro de Maio"], None)
assert p["alt_max"] == 7 and p["amd_texto"] == "7 m"
p = r("OM-2", ["ADE Primeiro de Maio"], None)
assert p["amd_teto"] == 7
assert r("OM-2", ["ADE Venda Nova"], None)["alt_max"] is None and r("OM-2", ["ADE Venda Nova"], None)["alt_aviso"]
assert r("OM-2", [], None)["alt_max"] is None
h = r("OP-3", c, "ADE Avenida do Contorno - Setor Hipercentro")
assert h["lat_piso"] == 5 and "5,0" in h["lat_aviso"]
assert r("OP-3", c, "ADE Avenida do Contorno - Setor ADE Savassi")["lat_piso"] is None

# teto do estudo e altura na divisa
k = combinar_limites(r("OM-2", ["ADE Cidade Jardim"], None), None, None, 45.0)
assert k["teto_m"] == 9 and k["teto_nome"]
k = combinar_limites(r("ZEIS-1", [], None), {"max_m": 7.0}, 5.0, None)
assert k["teto_m"] == 7 and k["especiais"]["amd_texto"] == "7 m" and k["amd_valor"] == 5
assert combinar_limites(r("OM-2", [], None), {"max_m": None}, 10.8, 30.0) == {
    "especiais": r("OM-2", [], None), "amd_valor": 10.8, "teto_m": 30.0, "teto_nome": None}

# "Vedada" não perde a explicação quando a altimetria reduz o número da via
e = r("OM-2", ["ADE Santa Tereza"], None)
k = combinar_limites(e, {"max_m": 9.0}, 10.8, None)
assert k["especiais"]["amd_texto"] == "Vedada" and k["especiais"]["amd_aviso"] == e["amd_aviso"]

# fundo de vale
def ficha(ca_bas=1.0, tp="30%"):
    return {"coef_aproveitamento": {"ca_min": 0.2, "ca_bas": ca_bas, "ca_max": 1.3, "ca_cent": 1.6, "qt_m2_un": 40},
            "taxa_permeabilidade_min": tp, "taxa_ocupacao_max": "60%"}


f = ficha()
assert aplicar_fundo_vale(f, 1.0) and f["taxa_permeabilidade_min"] == "70%" and f["taxa_ocupacao_max"] == "25%"
assert f["coef_aproveitamento"]["ca_bas"] == 0.5 and f["coef_aproveitamento"]["ca_max"] is None
f = ficha()
assert "parte do lote (40%)" in aplicar_fundo_vale(f, 0.4) and f == ficha()
f = ficha()
assert aplicar_fundo_vale(f, 0.001) is None and f == ficha()
f = ficha(tp="95%")
aplicar_fundo_vale(f, 1.0)
assert "taxa_permeabilidade_min" not in f and f["tp_motivo"]
f = ficha(ca_bas="1,7 (área bruta)")
aplicar_fundo_vale(f, 1.0)
assert f["coef_aproveitamento"]["ca_bas"] == 0.5

from shapely.geometry import Point, box  # noqa: E402
import geopandas as gpd                  # noqa: E402

fv = gpd.GeoDataFrame(geometry=[box(0, 0, 10, 10)])
assert fracao_fundo_vale(fv, box(0, 0, 10, 10), Point(5, 5)) == (1.0, True)
assert fracao_fundo_vale(fv, box(5, 0, 15, 10), Point(14, 5)) == (0.5, False)
assert fracao_fundo_vale(fv, None, Point(5, 5)) == (1.0, True)
print("ok")
