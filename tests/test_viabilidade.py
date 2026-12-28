# -*- coding: utf-8 -*-
"""Estudo de viabilidade (aba Estudos): a conta de engine/viabilidade.py, a rota /consulta/viabilidade e a cópia
da conta em webapp/static/viabilidade.js (o navegador refaz quando o pé-direito muda).

    python tests/test_viabilidade.py

Precisa de data/geo (sobe o app.py). A parte do JavaScript roda no Node se ele estiver instalado (senão é pulada,
com aviso). Sai com código 1 se alguma conferência falhar.

O que se confere:
- regras da lei usadas na conta: arredondamento do H (Anexo XII, t.4, nota 6), fórmula dos laterais, quota do OM-4,
  Agee (superação do CA só acima de 720 m², sem uso residencial), CA de centralidade na CR;
- a área de cada andar é a MESMA da planta do lote (_calcular_desenho / POST /consulta/estudo) na mesma altura;
- lotes reais: Savassi OP-3 597 m², esquina CR com 2 testadas, índice 863004A004 0034 (OP-1, ~1000 m²),
  Pampulha (AF 5 m, lateral mínimo 3 m e teto de 9 m da ADE);
- casos-limite: ponto sem zoneamento, lote não identificado, sem testada, formato complexo, inconstruível,
  sem quota, teto baixo, TO/TP ausentes = "Não verificado" na tela;
- "Atenção neste lote" (PVP, proteção cultural, APP, ADE só horizontal; a nota da CR só acima de 750 m²), a nota de
  área líquida e "Como a conta foi feita" com os números do lote, refeita com o pé-direito;
- a ficha da lei: unidades pela quota = área do TERRENO ÷ QT (t.10), não o potencial básico ÷ QT;
- a rota valida a entrada e entra no freio por visitante (30 por minuto).
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "engine"))
sys.path.insert(0, str(RAIZ / "webapp"))

from shapely.geometry import Polygon  # noqa: E402

from viabilidade import arredondar_h, lateral_para_h, areas_por_h, resumir, quota_do_lote, parametros_ca  # noqa: E402

falhas = []


def confere(cond, msg):
    print(("OK    " if cond else "FALHA ") + msg)
    if not cond:
        falhas.append(msg)


def perto(a, b, tol=0.6):
    return a is not None and b is not None and abs(a - b) <= tol


# ---------------------------------------------------------------- regras puras (sem dados)
confere([arredondar_h(h) for h in (3.0, 8.4, 8.5, 8.51, 9.0, 11.99, 12.5, 12.6)] == [3, 8, 8, 9, 9, 12, 12, 13],
        "H fracionário: até 0,5 desce, acima sobe (t.4, nota 6)")
confere([lateral_para_h(h, 4) for h in (7, 8, 12, 13, 20)] == [1.5, 2.3, 2.3, 2.55, 4.3],
        "laterais e fundos da t.4 com B = 4: 1,5 / 2,3 / 2,3 + (H-12)/B")
confere(lateral_para_h(5, 8, lat_piso=3.0) == 3.0, "piso de lateral da ADE prevalece sobre a fórmula")
confere(quota_do_lote("50 se area>220m2; 25 se area<=220m2", 300) == 50.0
        and quota_do_lote("50 se area>220m2; 25 se area<=220m2", 200) == 25.0, "quota do OM-4 pela área do lote")
confere(quota_do_lote("sem_limite", 500) == "sem_limite" and quota_do_lote(None, 500) is None, "quota sem limite / ausente")

# tabela sintética: 100 m² por andar até H 9, 60 m² de 10 a 14, zero em 15
TAB = [[h, 1.5, 100.0 if h <= 9 else 60.0, "afastamentos"] for h in range(1, 15)] + [[15, 3.0, 0.0, None]]
r = resumir(TAB, 3.0, None, 200.0, 1.0, 2.0)
confere(r["n_volume"] == 4 and r["fim"] == "afastamentos" and r["area_volume"] == 360.0,
        "andares param no primeiro H sem área (4 andares de 3 m, 360 m²)")
confere(r["basico"]["andares"] == 2 and r["basico"]["limitante"] == "CA" and r["basico"]["area"] == 200.0,
        "CA básico alcançado no 2º andar")
confere(r["reto"] == {"andares": 3, "area": 300.0, "area_andar": 100.0},
        "sem escalonar: 3 andares iguais de 100 m² (o 4º, de 60 m², puxaria todos para 240)")
confere(r["maximo"]["limitante"] == "volume" and r["maximo"]["area"] == 360.0 and r["maximo"]["sobra_ca"] == 40.0,
        "CA máximo maior que o volume: limita o volume e sobra potencial")
r = resumir(TAB, 3.0, 7.5, 200.0, 1.0, 2.0)
confere(r["n_volume"] == 2 and r["fim"] == "teto" and r["maximo"]["area"] == 200.0, "teto de 7,5 m: 2 andares de 3 m")
r = resumir(TAB, 4.0, None, 200.0, 1.0, None)
confere(r["n_volume"] == 3 and r["fim"] == "afastamentos" and r["maximo"] is None,
        "pé-direito de 4 m pula o H 15 e para depois do zero; sem CA máximo")
r = resumir([[h, 1.5, 50.0, "TO"] for h in range(1, 101)], 3.0, None, 100.0, 1.0, 100.0)
confere(r["fim"] == "limite_calculo" and r["n_volume"] == 33, "tabela que não zerou até 100 m: para no limite do cálculo")
r = resumir([[1, 1.5, 0.0, None]], 3.0, None, 100.0, 1.0, 2.0)
confere(r["n_volume"] == 0 and r["basico"]["area"] == 0.0 and r["basico"]["limitante"] == "volume",
        "inconstruível: nenhum andar, área possível zero")
r = resumir(TAB, 3.0, None, None, 1.0, 2.0)
confere(r["basico"] is None and r["maximo"] is None, "sem a área do lote não há m² (Não verificado na tela)")

# geometria sintética: lote de 2,5 m de largura não tem área com 1,5 m de cada lado (inconstruível); 6 m tem
estreito = Polygon([(-1.25, 0), (1.25, 0), (1.25, 30), (-1.25, 30)])
frente = [{"rua": "RUA X", "indices_arestas": [0]}]
v = areas_por_h(estreito, frente, {"RUA X": 3.0}, None, 4, None, None)
confere(v["tabela"][0][2] == 0.0 and v["h_zero"] == 1, "lote de 2,5 m de largura: inconstruível já no térreo")
largo = Polygon([(-3, 0), (3, 0), (3, 30), (-3, 30)])
v = areas_por_h(largo, frente, {"RUA X": 3.0}, None, 4, None, None)
confere(perto(v["tabela"][0][2], 3.0 * 25.5, 0.2) and v["tabela"][0][3] == "afastamentos",
        "lote 6 x 30 sem TP/TO: térreo = (6 - 2x1,5) x (30 - 3 - 1,5)")
v2 = areas_por_h(largo, frente, {"RUA X": 3.0}, None, 4, 40.0, 36.0)
confere(v2["tabela"][0][2] == 40.0 and v2["tabela"][0][3] == "TO", "TO menor que o envelope corta a área do andar")
v3 = areas_por_h(largo, frente, {"RUA X": 3.0}, None, 4, None, 150.0)
confere(v3["tabela"][0][2] == 30.0 and v3["tabela"][0][3] == "TP", "sem TO, a TP limita: lote de 180 m² com 150 m² permeáveis")

# ---------------------------------------------------------------- com os dados (sobe o app)
import app as A  # noqa: E402

cli = A.app.test_client()


def viab(lat, lon):
    return A._montar_viabilidade(lat, lon)


# 1. Savassi, OP-3, 597 m², via arterial
d = viab(-19.938447, -43.937851)
vol = d.get("volume") or {}
confere(d["ok"] and d["sigla"] == "OP-3" and perto(d["area_lote"], 597.47, 0.1), "Savassi: OP-3, 597 m² do CTM")
confere(d["ca_bas"] == 1.0 and d["ca_teto"] == 5.0 and d["ca_teto_nome"] == "CA máximo", "Savassi: CA 1,0 e 5,0 (t.10)")
confere(d["quota_sem_limite"] and d["unidades"] is None, "Savassi: OP-3 sem limite de quota")
confere(d["fator_b"] == 8 and vol.get("frentes", [{}])[0].get("af") == 4.0, "Savassi: B = 8 (OP-3) e AF 4 m (arterial)")
confere(vol.get("completo") and vol.get("h_zero") and vol["tabela"][-1][2] == 0.0, "Savassi: tabela até o primeiro zero")
# a área de cada andar sai do MESMO envelope da planta (_calcular_desenho) na mesma altura, limitado pela TO
for h in (3, 9, 15, 30):
    desenho = A._calcular_desenho(-19.938447, -43.937851, float(h))
    linha = next(l for l in vol["tabela"] if l[0] == h)
    esperado = min(desenho["envelope_area"], vol["to_m2"], vol["area_desenho"] - vol["tp_m2"])
    confere(perto(linha[2], esperado, 0.15), f"Savassi: andar com laje a {h} m = envelope da planta limitado pela TO "
                                            f"({linha[2]} x {round(esperado, 1)})")
r = resumir(vol["tabela"], 3.0, 46.0, d["area_lote"], d["ca_bas"], d["ca_teto"])
confere(r["maximo"]["limitante"] == "CA" and r["maximo"]["andares"] == 10 and perto(r["maximo"]["area"], 2987.35, 0.05),
        "Savassi, teto 46 m, pé-direito 3 m: 2.987 m² em 10 andares, limitado pelo CA")
confere(r["n_volume"] == 15 and r["fim"] == "teto", "Savassi: 15 andares cabem até o teto de 46 m")
confere(r["reto"]["area"] < r["maximo"]["area"] and r["reto"]["andares"] * r["reto"]["area_andar"] >= r["reto"]["area"] - 0.1,
        f"Savassi: sem escalonar cabe menos ({r['reto']['area']} m² em {r['reto']['andares']} andares iguais)")
r28 = resumir(vol["tabela"], 2.8, 46.0, d["area_lote"], d["ca_bas"], d["ca_teto"])
confere(r28["n_volume"] == 16, "Savassi: com 2,8 m cabem 16 andares (16 x 2,8 = 44,8 m)")

# 2. Esquina, CR (Centralidade Regional): CAcent, 2 testadas
d = viab(-19.931656, -43.969709)
vol = d.get("volume") or {}
confere(d["sigla"] == "CR" and d["ca_teto"] == 5.0 and d["ca_teto_nome"] == "CA de centralidade",
        "esquina CR: vale o CA de centralidade 5,0 (art. 108, § 2º; t.10 não tem CAmax)")
confere(len(vol.get("frentes") or []) == 2 and all(f["af"] == 3.0 for f in vol["frentes"]), "esquina: 2 frentes LOCAL, AF 3 m cada")

# 3. Índice cadastral do teste de regressão (OP-1, ~1000 m²)
from indice_cadastral import buscar_por_indice  # noqa: E402
g = buscar_por_indice("863004A004 0034", A.EXTRAS.get("indice_cadastral"), A.EXTRAS.get("lote_ctm"))
d = viab(g["lat"], g["lon"])
confere(d["sigla"] == "OP-1" and d["ca_bas"] == 1.0 and perto(d["area_lote"], 1000, 50), "índice 863004A004 0034: OP-1, ~1000 m²")
if d.get("quota"):
    confere(d["unidades"] == int(d["area_lote"] // d["quota"]), "índice: unidades = área do terreno ÷ quota")
confere(d.get("volume") is not None, "índice: volume calculado")

# 4. Pampulha: AF 5 m e lateral 3 m da ADE; teto de 9 m (Anexo XII, t.12)
res = A.consultar(-19.855009, -43.965626, A.ZON, A.ADE, A.VIA, A.EXTRAS)
alt_ade = (res["ficha"].get("especiais") or {}).get("alt_max")
d = viab(-19.855009, -43.965626)
vol = d.get("volume") or {}
confere(d["af_exc"] == 5.0 and vol["fundos_m"] == 3.0 and vol["testada_m"] >= 15 and vol["tabela"][0][1] == 3.0
        and d["lat_ade"]["lateral"] == 3.0, "Pampulha: AF 5 m, testada de 15 m ou mais = laterais 3 m e fundos 3 m (t.4)")
confere(alt_ade == 9.0, "Pampulha: teto de 9 m da ADE no motor")
r = resumir(vol["tabela"], 3.0, alt_ade, d["area_lote"], d["ca_bas"], d["ca_teto"])
confere(r["n_volume"] == 3 and r["fim"] == "teto", "Pampulha: teto baixo, 3 andares de 3 m")
r = resumir(vol["tabela"], 3.2, alt_ade, d["area_lote"], d["ca_bas"], d["ca_teto"])
confere(r["n_volume"] == 2, "Pampulha: com 3,2 m só 2 andares cabem em 9 m")
confere(d["unidades"] is not None or "Não verificado" in (d["unidades_txt"] or "") or d["quota"] is not None,
        "Pampulha: unidades com número ou dito Não verificado")

# 5. casos-limite reais
d = viab(-19.870788, -43.887844)
confere(d["ok"] is False and "zoneamento" in d["motivo"], "ponto sem zoneamento: não há o que estudar")
d = viab(-19.966478, -43.996514)
confere(d["ok"] and d["volume"] is None and d["area_lote"] is None and "não identificado" in d["motivo_volume"],
        "lote não identificado: sem volume e sem área (Não verificado)")
d = viab(-19.985713, -43.960746)
confere(d["ok"] and d["volume"] is None and "rua de frente" in (d["motivo_volume"] or ""), "lote sem testada: andares Não verificado")
d = viab(-19.888182, -43.975147)
confere(d["ok"] and d["volume"] is None and "complexo" in (d["motivo_volume"] or ""), "lote de formato complexo: andares Não verificado")
d = viab(-19.868093, -43.922351)   # sobra de lote de 24 m² com 9 m de frente: o AF de 3 m já consome a profundidade
r = resumir(d["volume"]["tabela"], 3.0, None, d["area_lote"], d["ca_bas"], d["ca_teto"])
confere(d["area_lote"] < 30 and r["n_volume"] == 0 and r["basico"]["area"] == 0.0, "lote inconstruível pelos afastamentos: nenhum andar")
d = viab(-19.837111, -43.906039)   # PA-1: TP 95% e TO 3%. Com a permeabilidade como faixa desenhada saía "sem área"
r = resumir(d["volume"]["tabela"], 3.0, None, d["area_lote"], d["ca_bas"], d["ca_teto"])
confere(d["to_pct"] == 3.0 and r["n_volume"] > 0 and r["terreo_limitante"] == "TO" and perto(r["terreo_area"], d["volume"]["to_m2"], 0.1),
        "PA-1 (TP 95%, TO 3%): constrói os 3% da TO; a permeabilidade cabe nos afastamentos")
d = viab(-19.87982, -43.961569)
confere(d["sigla"] == "AGEE" and d["area_lote"] < 720 and d["ca_teto"] is None and d["unidades"] is None
        and "residencial" in d["unidades_txt"], "Agee com menos de 720 m²: sem potencial com outorga e sem quota (art. 110)")

# 6. "Atenção neste lote" (avisos do motor que valem para ESTE lote) e a quota na ficha da lei
fake = {"alertas": ["Lote atingido por Projeto Viário Prioritário — pode haver previsão de desapropriação/alargamento; conferir na PBH."],
        "protecao_cultural": [{"esfera": "Municipal (CDPCM-BH)"}], "app": [{"classificacao": "curso d'água"}],
        "camadas_disponiveis": {"prot_iphan": True, "prot_iepha": True, "prot_cdpcm": True, "app": True},
        "ficha": {"especiais": {}, "excecoes_incidentes": [{"ade": "ADE Belvedere", "tema": "Limite de altimetria",
                                                           "regra": "apenas edificação horizontal"}]}}
at, nv = A._atencao_viabilidade(fake)
confere(any("1.000 m²" in a and "8,0 m" in a and "art. 114" in a for a in at), "atenção: PVP com os limites da t.10 e o art. 114")
confere(any("proteção cultural" in a for a in at) and any("APP" in a for a in at), "atenção: proteção cultural e APP que atinge o lote")
confere(any("admitida apenas edificação horizontal" in a for a in at), "atenção: ADE de edificação só horizontal (t.12)")
confere(nv == [], "atenção: com as camadas presentes, nada vai para 'não verifica'")
at, nv = A._atencao_viabilidade({"alertas": [], "protecao_cultural": [], "app": [], "camadas_disponiveis": {"app": False},
                                 "ficha": {"especiais": {"alt_max": 9.0}, "excecoes_incidentes": [
                                     {"ade": "ADE Pampulha", "tema": "Limite de altimetria", "regra": {"max_m": 9.0}}]}})
confere(at == [] and len(nv) == 1 and "APP" in nv[0] and "Não verificado" in nv[0],
        "atenção: camada de APP ausente = Não verificado (na lista do que não se verifica); teto da ADE já aplicado não repete")
d = viab(-19.931656, -43.969709)   # CR de 393 m²: a nota da CR (terrenos acima de 750 m²) não vale aqui
confere(d["ca_obs"] is None and not any("750" in a for a in d["atencao"]), "CR de 393 m²: sem o aviso de terreno acima de 750 m²")
d = viab(-19.953365, -43.919418)
confere(any("ADE Mangabeiras: admitida apenas edificação horizontal" in a for a in d["atencao"]), "Mangabeiras: só edificação horizontal")
hl = cli.get("/consulta?indice=863004A004%200034").get_data(as_text=True)
j = hl.find('id="potencial-construtivo"')
bloco = hl[j:hl.find("</section>", j)] if j >= 0 else ""
pc = A._montar_potencial(A.consultar(g["lat"], g["lon"], A.ZON, A.ADE, A.VIA, A.EXTRAS))
if pc and pc.get("quota"):
    esperado = int(pc["area"] // pc["quota"])
    confere(pc["unidades"] == esperado and f"≈ {esperado}" in bloco,
            f"A lei, potencial: unidades = área do TERRENO ÷ quota ({round(pc['area'])} ÷ {pc['quota']:g} = {esperado})")
    confere("dividimos a área do terreno pela quota" in bloco, "A lei, potencial: a fonte diz área do terreno ÷ quota")
else:
    confere(False, "A lei, potencial: índice 863004A004 0034 sem quota numérica (o teste precisa de outro lote)")
confere(A._montar_potencial({"zoneamento": {"sigla": "OM-2"}, "lote_real": {"area_m2": 360.0},
                             "ficha": {"coef_aproveitamento": {"ca_bas": 1.0, "ca_max": 1.3, "qt_m2_un": 40}}})["unidades"] == 9
        and A._montar_potencial({"zoneamento": {"sigla": "OP-1"}, "lote_real": {"area_m2": 360.0},
                                 "ficha": {"coef_aproveitamento": {"ca_bas": 0.5, "ca_max": 1.0, "qt_m2_un": 40}}})["unidades"] == 9,
        "A lei, potencial: 360 m² ÷ quota 40 = 9 unidades, com CA básico 1,0 ou 0,5 (antes, com 0,5, dava 4)")

# ---------------------------------------------------------------- rodada 1 de melhora (28/12/2026)
from viabilidade import resumir_regimes  # noqa: E402
import requests  # noqa: E402
import cindacta as CIN  # noqa: E402

# 1. PVP (Anexo XII, t.10, linha PVP, itens 2 a 6): só o CA básico, área total até 1.000 m², altura até 8 m
d = viab(-19.982025, -43.982040)
confere(d["sigla"] == "AGEE" and d["pvp"] == {"alt_m": 8.0, "area_max": 1000.0} and d["ca_teto"] is None,
        "PVP (Agee de 17 mil m²): sem CA máximo e com os tetos de 1.000 m² e 8 m")
r, _reg = resumir_regimes(d["volume"], 3.0, 8.0, d["area_lote"], d["ca_bas"], d["ca_teto"], 1000.0)
confere(r["basico"]["potencial"] == 1000.0 and r["n_volume"] == 2 and r["fim"] == "teto",
        "PVP: potencial limitado a 1.000 m² e 2 andares de 3 m até 8 m")
d = viab(-19.981058, -43.981637)
confere(d["sigla"] == "OM-1" and d["ca_teto"] is None and d["pvp"]["alt_m"] == 8.0, "PVP (OM-1 de 169 m²): sem CA máximo (era 1,2)")
confere(any("A conta acima já aplica isso" in a for a in d["atencao"]), "PVP: a atenção diz que a conta aplica a regra")
fake_pvp = {"zoneamento": {"sigla": "ZEIS-2"}, "lote_real": {"area_m2": 200.0},
            "alertas": ["Lote atingido por Projeto Viário Prioritário — pode haver previsão de desapropriação/alargamento; conferir na PBH."],
            "ficha": {"coef_aproveitamento": {"ca_bas": 1.0, "qt_m2_un": "sem_limite"}}}
pz = parametros_ca(fake_pvp, 200.0)
confere(pz["pvp"] == "conjunto" and pz["ca_bas"] is None and "conjunto" in pz["ca_bas_txt"],
        "PVP sobre Zeis-2 (item 5): critérios em conjunto, CA Não verificado")

# 2. PA-1: CAbas 0,3 só em terreno privado (t.10, obs. 1); 0,05 no público
ca_json = json.loads((RAIZ / "data" / "params" / "ca_quota.json").read_text(encoding="utf-8"))["regra_geral"]["PA-1"]
confere(ca_json["ca_bas"].startswith("0,3 privado / 0,05 público"), "PA-1: texto do JSON = 0,3 privado / 0,05 público")
d = viab(-19.835053, -43.952249)
confere(d["sigla"] == "PA-1" and d["ca_bas"] == 0.3 and d["ca_teto"] is None and any("0,05" in a for a in d["avisos_ca"]),
        "PA-1: CA básico 0,3 com aviso de 0,05 no terreno público, sem potencial adicional (CAmax 0,3 = básico)")
confere(d["to_subsolo"] is True and d["unidades"] == 0, "PA-1: TO inclusive no subsolo (t.11, nota 1) e menos de 1 unidade (459 < 2.500 m²)")
d_pa1 = d

# 3. Zeis/Aeis até 13 m: AF dispensado (t.3.1, notas 1 e 2) e, na Zeis, laterais e fundos de 0,9 m (t.4)
d = viab(-19.839379, -43.908996)
alt = d["volume"]["alternativa"]
confere(alt and alt["ate_m"] == 13.0 and alt["tabela"][0][1] == 0.9 and alt["af_frentes"] == [0.0]
        and d["volume"]["tabela"][0][1] == 1.5, "Zeis-2: tabela da regra própria (0,9 m, sem AF) até 13 m e a da regra geral")
r, reg = resumir_regimes(d["volume"], 3.0, None, d["area_lote"], d["ca_bas"], d["ca_teto"])
r_geral = resumir(d["volume"]["tabela"], 3.0, None, d["area_lote"], d["ca_bas"], d["ca_teto"])
confere(reg == "alternativa" and r["n_volume"] == 4 and r["fim"] == "teto" and r["basico"]["limitante"] == "CA"
        and r_geral["area_volume"] < 3,
        "Zeis-2 de 37 m²: a regra até 13 m vence (4 andares de 3 m, o CA cabe); pela regra geral o volume era 2,6 m²")
d = viab(-19.835311, -43.984012)
confere(d["volume"]["alternativa"]["af_frentes"] == [0.0] and d["volume"]["alternativa"]["tabela"][0][1] == 1.5,
        "Aeis-1: AF dispensado até 13 m e laterais da regra geral (a t.4 não tem regra própria para Aeis)")
d_aeis = d

# 4. ADE de "admitida apenas edificação horizontal" (t.12): andares Não verificado
d = viab(-19.959808, -43.916522)
confere(d["horizontal"] == "ADE Mangabeiras", "Mangabeiras: marcada como só edificação horizontal")
d_hz = d

# 5. A lei x Viabilidade: o mesmo teto de CA e as mesmas unidades
for nome, lat, lon in [("CR esquina", -19.931656, -43.969709), ("CR > 750 m²", -19.912762, -43.935811),
                       ("Agee < 720 m²", -19.878773, -43.957704), ("Buritis", -19.968404, -43.968630),
                       ("Santa Lúcia", -19.972585816801285, -43.950544188017425),
                       ("Cidade Jardim", -19.940294794475204, -43.952736815401515), ("PA-1", -19.835053, -43.952249)]:
    d = viab(lat, lon)
    pc = A._montar_potencial(A.consultar(lat, lon, A.ZON, A.ADE, A.VIA, A.EXTRAS))
    confere(pc is not None and pc["ca_max"] == d["ca_teto"] and pc["unidades"] == d["unidades"] and pc["ca_bas"] == d["ca_bas"],
            f"A lei = Viabilidade em {nome}: CA {pc and pc['ca_bas']}/{pc and pc['ca_max']} x {d['ca_bas']}/{d['ca_teto']}, "
            f"unidades {pc and pc['unidades']} x {d['unidades']}")
hl = cli.get("/consulta?lat=-19.931656&lon=-43.969709").get_data(as_text=True)
j = hl.find('id="potencial-construtivo"')
confere("1.967" in hl[j:hl.find("</section>", j)], "A lei, CR: potencial máximo com o CAcent 5,0 (1.967 m²), como na Viabilidade")
hl = cli.get("/consulta?lat=-19.835053&lon=-43.952249").get_data(as_text=True)
j = hl.find('id="potencial-construtivo"')
confere(j >= 0 and "menos de 1" in hl[j:hl.find("</section>", j)], "A lei, PA-1: potencial aparece e unidades = menos de 1")

# 6. CINDACTA: resposta que não é FeatureCollection WFS = erro (Não verificado), nunca "sem restrição"
class _Resp:
    def __init__(self, txt, st=200):
        self.text, self.status_code = txt, st
    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code))
_get = CIN.requests.get
FC = '<?xml version="1.0"?><wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" numberMatched="{n}" numberReturned="{n}">{m}</wfs:FeatureCollection>'
for nome, txt, esperado in [
        ("página de bloqueio com status 200", "<meta charset='utf-8'><title>Acesso Bloqueado</title>", "erro"),
        ("ExceptionReport", '<ows:ExceptionReport xmlns:ows="http://www.opengis.net/ows/1.1"><ows:Exception/></ows:ExceptionReport>', "erro"),
        ("feição sem o campo da altura", FC.format(n=1, m="<wfs:member><X>1</X></wfs:member>"), "erro"),
        ("FeatureCollection vazia", FC.format(n=0, m=""), None),
        ("feição com 30 m", FC.format(n=1, m="<wfs:member><LOTE_CP>30</LOTE_CP></wfs:member>"), 30.0)]:
    CIN.requests.get = lambda *a, _t=txt, **k: _Resp(_t)
    try:
        got = CIN.consultar_altimetria_aero(611000.0, 7797000.0, 0.3)
        got = got["atual_m"] if got else None
    except CIN.CindactaError:
        got = "erro"
    confere(got == esperado, f"CINDACTA, {nome}: {got!r} (esperado {esperado!r})")
CIN.requests.get = _get

# 7. Aeis-1 e OM-4: CAmax/CAcent em texto ou só CAcent sem centralidade = Não verificado com o texto da lei
confere(d_aeis["ca_teto"] is None and "2,5 (área bruta)" in (d_aeis["ca_teto_nv"] or ""), "Aeis-1: CAmax em texto vira Não verificado")
p4 = parametros_ca({"zoneamento": {"sigla": "OM-4"}, "lote_real": {"area_m2": 300.0},
                    "ficha": {"coef_aproveitamento": {"ca_bas": 1.0, "ca_max": None, "ca_cent": 1.2,
                                                      "qt_m2_un": "50 se area>220m2; 25 se area<=220m2", "qt_cent_m2_un": 25}}}, 300.0)
confere(p4["ca_teto"] is None and "CAcent 1,2" in (p4["ca_teto_nv"] or ""), "OM-4 sem centralidade verificada: CAcent Não verificado")
p4b = parametros_ca({"zoneamento": {"sigla": "OM-4"}, "lote_real": {"area_m2": 300.0, "centralidade_local": False},
                     "ficha": {"coef_aproveitamento": {"ca_bas": 1.0, "ca_max": None, "ca_cent": 1.2, "qt_m2_un": 50}}}, 300.0)
confere(p4b["ca_teto"] is None and p4b["ca_teto_nv"] is None, "OM-4 fora de centralidade (verificado): sem CA acima do básico")

# 10. Barragem Santa Lúcia, terreno < 1.000 m²: acima de 15 m, AF 5 m e laterais 3 m (t.3.1 e t.4)
d = viab(-19.950029, -43.946153)
alt = d["volume"]["alternativa"]
confere(alt and alt["ate_m"] == 15.0 and d["volume"]["tabela"][0][1] == 3.0 and d["af_exc"] == 5.0
        and all(f["af"] == 5.0 for f in d["volume"]["frentes"]) and alt["tabela"][0][1] == 1.5,
        "Barragem < 1.000 m²: regra geral até 15 m (alternativa) e AF 5 / laterais 3 m acima disso")
for teto in (None, 46.0):
    r, reg = resumir_regimes(d["volume"], 3.0, teto, d["area_lote"], d["ca_bas"], d["ca_teto"])
    confere(reg == "alternativa" or r["altura_volume"] > 15, f"Barragem: sem a regra de 5/3 m o prédio fica em até 15 m (teto {teto})")
d_barr = d

# 11. Empate TO x TP (diferença de arredondamento): diz TO, não TP
v = areas_por_h(largo, frente, {"RUA X": 3.0}, None, 4, 30.02, 150.0)
confere(v["tabela"][0][3] == "TO" and v["tabela"][0][2] == 30.0, "empate TO x TP (30,02 x 30 m²): fica TO, com a menor área")

# ---------------------------------------------------------------- rodada 2 de melhora (28/12/2026)
from viabilidade import arestas_de_fundos  # noqa: E402

# A1. PVP: "Não se aplica CAmax ou CAcent" (t.10, PVP, item 3): sem avisos de centralidade, Agee ou Ageuc
d = viab(-19.982025, -43.982040)
confere(not any(a.startswith(("Agee: a superação", "Centralidade local", "Ageuc")) for a in d["avisos_ca"]),
        "PVP (Agee): sem os avisos de centralidade, Agee e Ageuc sobre o teto com outorga")
# A2. lote sem área com quota numérica
p2 = parametros_ca({"zoneamento": {"sigla": "OM-2"}, "ficha": {"coef_aproveitamento": {"ca_bas": 1.0, "ca_max": 1.3, "qt_m2_un": 40}}}, None)
confere(p2["unidades"] is None and p2["unidades_txt"] == "Não verificado: sem a área do lote", "quota 40 sem área do lote: Não verificado: sem a área do lote")
# A5. PA-1: obs. 2 da t.10 (só edificações e instalações do art. 176, § 3º)
confere(any("art. 176, § 3º" in a for a in d_pa1["avisos_ca"]), "PA-1: aviso com a restrição do art. 176, § 3º (t.10, obs. 2)")
# A6. aviso Zeis/Aeis completo só quando a regra até 13 m foi calculada
_loc = A.localizar_lote
A.localizar_lote = lambda *a, **k: None
try:
    dz = viab(-19.839379, -43.908996)
finally:
    A.localizar_lote = _loc
confere(dz["volume"] is None and not any("regra própria de afastamentos" in a for a in dz["avisos_ca"])
        and any(a.startswith("Zeis e Aeis: o plano específico") for a in dz["avisos_ca"]),
        "Zeis sem volume: sem o aviso da regra própria até 13 m (não foi calculada), só o do PGE")
dz = viab(-19.839379, -43.908996)
confere(sum("Zeis e Aeis" in a for a in dz["avisos_ca"]) == 1 and any("regra própria de afastamentos" in a for a in dz["avisos_ca"]),
        "Zeis com a regra até 13 m calculada: o aviso completo, uma vez")
# A7. Barragem: "compara as duas situações" só com a alternativa montada
confere(d_barr["volume"]["alternativa"] and "compara as duas situações" in d_barr["lat_aviso"], "Barragem < 1.000 m²: o aviso diz que compara as duas")
# A9. Zeis com regra de laterais da ADE (Cidade Jardim): o texto da regra cita a ADE
d = viab(-19.941479334079585, -43.953076543964464)   # ponto da Zeis-1 dentro da ADE (arredondado cai fora dela)
alt = d["volume"]["alternativa"]
confere(d["sigla"] == "ZEIS-1" and "ADE Cidade Jardim" in alt["regra"] and "prevalecem sobre os 0,9 m" in alt["regra"]
        and alt["tabela"][0][1] == 1.5, "Zeis na Cidade Jardim: a regra até 13 m usa e cita os laterais da ADE (não 0,9 m)")
d_zcj = d
# B13. PA-1 em fundo de vale: CA básico 0,3 (privado), não 0,5
d = viab(-19.911385, -43.885115)
confere(d["sigla"] == "PA-1" and d["ca_bas"] == 0.3, f"PA-1 em fundo de vale: CA básico 0,3, não 0,5 ({d['ca_bas']})")
# B14a. Pampulha e Cidade Jardim: laterais pela testada e fundos de 3 m (t.4)
ret = Polygon([(-3, 0), (3, 0), (3, 30), (-3, 30)])
confere(arestas_de_fundos(ret, frente) == {2}, "fundos = a divisa paralela à frente (lote retangular)")
v = areas_por_h(ret, frente, {"RUA X": 3.0}, None, 4, None, None, lat_fixo=1.5, fundos_m=3.0, idx_fundos={2})
confere(perto(v["tabela"][0][2], 3.0 * 24.0, 0.2) and v["tabela"][5][2] == v["tabela"][0][2],
        "laterais 1,5 m e fundos 3 m fixos: (6 - 3) x (30 - 3 - 3) em qualquer altura")
d = viab(-19.940759, -43.951344)
confere(d["lat_ade"] == {"ades": "ADE Cidade Jardim", "lateral": 1.5, "fundos": 3.0, "testada": 10.9} and d["lat_piso"] is None
        and d["volume"]["tabela"][0][1] == 1.5 and d["lat_seguro"] is None,
        "Cidade Jardim, testada de 10,9 m: laterais 1,5 m e fundos 3 m (antes 3 m em todos os lados)")
d_cj11 = d
# B14b. Hipercentro: os 5 m supostos em todos os lados zeram o lote, com os laterais dispensados sobraria
d = viab(-19.920223, -43.93837)
confere(d["hiper_nv"] is True and d["volume"]["tabela"][0][2] == 0.0 and "lado seguro" in (d["lat_seguro"] or ""),
        "Hipercentro de 9 m de frente: 5 m em todos os lados zera, a resposta será Não verificado")
d_hip0 = d
confere(viab(-19.92, -43.94)["hiper_nv"] is False, "Hipercentro com área: sem o Não verificado")
# B15. Cidade Jardim de esquina: AF 5 m (t.3.1), com o aviso (frentes a 89°)
d = viab(-19.9419, -43.9511)
confere(d["af_exc"] == 5.0 and all(f["af"] == 5.0 for f in d["volume"]["frentes"]) and d["volume"]["tabela"][0][2] > 100
        and any("Confira se é esquina" in a for a in d["atencao"]) and not any("10 m. Se o lote for de esquina" in a for a in d["atencao"]),
        f"Cidade Jardim com 2 frentes em ângulo: AF 5 m de esquina e o aviso (térreo {d['volume']['tabela'][0][2]} m²)")
# B16. Bacia da Pampulha sem setor mapeado: teto de CA Não verificado, também na aba A lei
d = viab(-19.871217, -44.006333)
pc = A._montar_potencial(A.consultar(-19.871217, -44.006333, A.ZON, A.ADE, A.VIA, A.EXTRAS))
confere(d["ca_teto"] is None and "Bacia da Pampulha" in (d["ca_teto_nv"] or "") and pc["ca_max"] is None,
        "Bacia da Pampulha sem setor: sem CA máximo no destaque, teto Não verificado (as duas abas)")
# B19. A lei, construção existente: o teto de CA de parametros_ca (Buritis: não se aplica CAmax)
res = A.consultar(-19.96795, -43.964244, A.ZON, A.ADE, A.VIA, A.EXTRAS)
ex = A._montar_existente(res, A._montar_estudo(res))
confere(ex["iptu"]["potencial_max_m2"] is None and ex["iptu"]["potencial_bas_m2"] == 917,
        "A lei, construção existente (Buritis): sem % do CA máximo, que não se aplica na ADE")
# B21. arredondamento meio para cima nas duas abas
pm = A._montar_potencial({"zoneamento": {"sigla": "OM-2"}, "lote_real": {"area_m2": 360.5},
                          "ficha": {"coef_aproveitamento": {"ca_bas": 1.0, "ca_max": 1.3, "qt_m2_un": 40}}})
confere(A._meio_acima(2.5) == 3 and pm["m2_bas"] == 361 and pm["area_int"] == 361, "A lei: 360,5 m² vira 361, como o Math.round da Viabilidade")

# ---------------------------------------------------------------- correções da revisão final (28/12/2026)
import viabilidade as V  # noqa: E402
import consulta as Cm  # noqa: E402
from viabilidade import testadas_em_esquina  # noqa: E402

# 1. nenhuma divisa parece fundo (triângulo, fundo inclinado mais de 45°): volta ao lado seguro, 3 m em todas
tri = Polygon([(0, 0), (20, 0), (10, 25)])
confere(arestas_de_fundos(tri, frente) == set(), "triângulo: nenhuma divisa vira fundos")
dy = 20 * __import__("math").tan(__import__("math").radians(51))
trap = Polygon([(0, 0), (20, 0), (20, 30), (0, 30 - dy)])
confere(arestas_de_fundos(trap, frente) == set(), "trapézio com o fundo a 51°: nenhuma divisa vira fundos")
confere(arestas_de_fundos(Polygon([(0, 0), (20, 0), (20, 30), (0, 30 - 20 * __import__("math").tan(__import__("math").radians(40)))]), frente) == {2},
        "trapézio com o fundo a 40°: o fundo continua fundo")
_af = A.arestas_de_fundos
A.arestas_de_fundos = lambda *a, **k: set()
try:
    d = viab(-19.940759, -43.951344)   # Cidade Jardim, testada de 10,9 m (B14a), como se o formato não tivesse fundo
finally:
    A.arestas_de_fundos = _af
confere(d.get("lat_ade") is None and d["lat_piso"] == 3.0 and d["volume"]["fundos_m"] is None and d["volume"]["tabela"][0][1] == 3.0
        and "não identificou qual divisa é o fundo" in (d["lat_aviso"] or "") and "lado seguro" in (d["lat_seguro"] or ""),
        "Cidade Jardim sem divisa de fundos: 3 m em todas as divisas que não são frente, sem lat_ade, com o aviso")
# 2. Cidade Jardim: AF de 5 m só com testadas em ângulo de mais de 45°
paral = [{"rua": "RUA A", "indices_arestas": [0]}, {"rua": "RUA B", "indices_arestas": [2]}]
esq = [{"rua": "RUA A", "indices_arestas": [0]}, {"rua": "RUA B", "indices_arestas": [1]}]
confere(not testadas_em_esquina(ret, paral) and testadas_em_esquina(ret, esq),
        "frentes paralelas (atravessa a quadra) não são esquina; frentes a 90° são")
d = viab(-19.942013, -43.951801)   # frentes a 42° (Rua da Assembleia x Rua Manoel Couto)
confere(d["af_exc"] == 10.0 and all(f["af"] == 10.0 for f in d["volume"]["frentes"])
        and any("10 m. Se o lote for de esquina" in a for a in d["atencao"]) and not any("Confira se é esquina" in a for a in d["atencao"]),
        "Cidade Jardim com 2 frentes a 42°: fica o AF de 10 m (lado seguro), com o aviso da esquina")
# 5 e 6. Bacia da Pampulha sem setor: A lei com o teto Não verificado e o CA básico com a ressalva do setor
res = A.consultar(-19.8650, -43.9700, A.ZON, A.ADE, A.VIA, A.EXTRAS)
pc, dbp = A._montar_potencial(res), viab(-19.8650, -43.9700)
confere(pc["ca_max"] is None and "Bacia da Pampulha" in (pc["ca_max_nv"] or "") and pc["ca_max_nv"] == dbp["ca_teto_nv"],
        "A lei, Bacia da Pampulha sem setor: o teto Não verificado com o mesmo texto da Viabilidade")
confere("setor 1 ou 2" in (pc["ca_bas_ressalva"] or "") and pc["ca_bas_ressalva"] == dbp["ca_bas_ressalva"],
        "Bacia da Pampulha sem setor: o CA básico vem com 'se o lote não for do setor 1 ou 2'")
pg = cli.get("/consulta?lat=-19.8650&lon=-43.9700", headers={"CF-Connecting-IP": "203.0.113.90"}).get_data(as_text=True)
i_pm = pg.find('<span class="pot-k">Potencial máximo</span>')
confere(i_pm > 0 and "Não verificado" in pg[i_pm:i_pm + 200] and "setor da ADE Bacia da Pampulha não mapeado" in pg[i_pm:i_pm + 500]
        and "setor 1 ou 2" in pg[pg.find('<span class="pot-k">Potencial básico</span>'):i_pm],
        "A lei (página), Bacia da Pampulha sem setor: cartão 'Potencial máximo: Não verificado' com o texto e a ressalva no básico")
# 7. PA-1 em fundo de vale: a obs da PA-1 (privado / público) fica junto da do fundo de vale
f7 = {"coef_aproveitamento": {"ca_bas": "0,3 privado / 0,05 público (ver obs.)", "ca_max": 0.3, "obs": "CAbas 0,3 válido apenas para terrenos privados"}}
Cm.aplicar_fundo_vale(f7, 1.0)
confere("terrenos privados" in f7["coef_aproveitamento"]["obs"] and "Conexão de fundo de vale" in f7["coef_aproveitamento"]["obs"],
        "PA-1 em fundo de vale: as duas observações, sem sobrescrever a da PA-1")
f7b = {"coef_aproveitamento": {"ca_bas": 1.0, "ca_max": 2.0, "obs": "outra"}}
Cm.aplicar_fundo_vale(f7b, 1.0)
confere(f7b["coef_aproveitamento"]["obs"].startswith("Conexão de fundo de vale") and f7b["coef_aproveitamento"]["ca_bas"] == 0.5,
        "fundo de vale em zona numérica: CA 0,5 e a obs do fundo de vale (como antes)")
# 8. Barragem Santa Lúcia com terreno de 1.000 m² ou mais: laterais e fundos de 3 m (t.4), não o texto da Pampulha
e8 = Cm.regras_especiais("OM-3", ["ADE Barragem Santa Lucia"], None, 2072.0)
confere(e8["lat_piso"] == 3.0 and "Barragem" in e8["lat_aviso"] and "testada" not in e8["lat_aviso"],
        "motor, Barragem com 1.000 m² ou mais: aviso de laterais da Barragem, sem 'variar com a testada'")
confere("testada" in Cm.regras_especiais("OM-3", ["ADE Pampulha"], None, 500.0)["lat_aviso"], "motor, Pampulha: o aviso da testada continua")
d = viab(-19.9522, -43.9512)   # OM-3, 2.072 m², ADE Barragem Santa Lúcia
confere(d["area_lote"] >= 1000 and "testada" not in (d["lat_aviso"] or "") and "Barragem" in (d["lat_aviso"] or "")
        and d["volume"]["alternativa"] is None and d["af_exc"] == 5.0 and d["volume"]["tabela"][0][1] == 3.0,
        "Barragem com 2.072 m²: AF 5 m e laterais 3 m em qualquer altura, com o aviso da Barragem")
d_barr_g = d
# 9. arredondamento igual nas duas abas, inclusive em ,495-,4999
bordas = [360.4999, 360.495, 120.245, 333.335, 1000.4949]
pots = [A._montar_potencial({"zoneamento": {"sigla": "OM-2"}, "lote_real": {"area_m2": a},
                             "ficha": {"coef_aproveitamento": {"ca_bas": 1.0, "ca_max": 1.5, "qt_m2_un": 40}}}) for a in bordas]
confere(pots[0]["m2_bas"] == 361, f"A lei: 360,4999 m² × 1,0 vira 361, como na Viabilidade (centésimos e depois inteiro) ({pots[0]['m2_bas']})")

# ---------------------------------------------------------------- a rota
resp = cli.post("/consulta/viabilidade", json={"lat": "x", "lon": 1})
confere(resp.status_code == 400, "rota: entrada inválida = 400")
resp = cli.post("/consulta/viabilidade", json={"lat": -23.5, "lon": -46.6})
confere(resp.status_code == 400, "rota: ponto fora de BH = 400")
ip = {"CF-Connecting-IP": "203.0.113.77"}
codigos = [cli.post("/consulta/viabilidade", json={"lat": -19.938447, "lon": -43.937851}, headers=ip).status_code
           for _ in range(61)]
confere(codigos[:60] == [200] * 60 and codigos[60] == 429, "rota: freio por visitante, 60 por minuto (igual à ficha)")
corpo = cli.post("/consulta/viabilidade", json={"lat": -19.938447, "lon": -43.937851},
                 headers={"CF-Connecting-IP": "203.0.113.78"}).get_json()
confere(len(json.dumps(corpo)) < 20000, f"rota: resposta pequena ({len(json.dumps(corpo))} bytes)")

# ---------------------------------------------------------------- o JavaScript faz a mesma conta
node = shutil.which("node")
if not node:
    print("AVISO Node não instalado: a conferência do viabilidade.js foi pulada")
else:
    casos = []
    for lat, lon in [(-19.938447, -43.937851), (-19.931656, -43.969709), (-19.855009, -43.965626), (-19.837111, -43.906039)]:
        d = viab(lat, lon)
        for pe, teto in [(3.0, None), (2.8, 46.0), (3.5, 9.0), (4.2, 30.0), (2.5, None)]:
            casos.append({"tab": d["volume"]["tabela"], "pe": pe, "teto": teto, "area": d["area_lote"],
                          "bas": d["ca_bas"], "max": d["ca_teto"],
                          "py": resumir(d["volume"]["tabela"], pe, teto, d["area_lote"], d["ca_bas"], d["ca_teto"])})
    js = ("const V=require(process.argv[1]);let n=0,m=[];const C=JSON.parse(require('fs').readFileSync(0,'utf8'));"
          "for(const c of C){const r=V.resumir(c.tab,c.pe,c.teto,c.area,c.bas,c.max);"
          "const k=['n_volume','area_volume','fim','terreo_area','basico','maximo','andares','reto'];"
          "for(const x of k){const a=JSON.stringify(r[x]),b=JSON.stringify(c.py[x]);if(a!==b)m.push(x+': '+a+' x '+b)}n++}"
          "console.log(JSON.stringify({n,m:m.slice(0,5)}))")
    # o resultado do Python passa pelo JSON.parse do Node antes de comparar: 597.0 e 597 viram o mesmo número
    out = subprocess.run([node, "-e", js, str(RAIZ / "webapp" / "static" / "viabilidade.js")],
                         input=json.dumps(casos), capture_output=True, text=True, timeout=60)
    try:
        rel = json.loads(out.stdout.strip().splitlines()[-1])
    except (ValueError, IndexError):
        rel = {"n": 0, "m": [out.stderr[-400:]]}
    confere(rel["n"] == len(casos) and not rel["m"], f"viabilidade.js = engine/viabilidade.py em {rel['n']} casos {rel['m']}")

    # o texto da tela: Não verificado onde falta dado e o aviso de sempre
    d = viab(-19.938447, -43.937851)
    d["to_pct"] = d["tp_pct"] = None
    est = {"tetos": {"cindacta": "nao_verificado", "patrimonio": "nao_verificado"}, "iptu_area": 376.0}
    js2 = ("const V=require(process.argv[1]);const a=JSON.parse(require('fs').readFileSync(0,'utf8'));"
           "process.stdout.write(V.html(a.d,a.e,3))")
    out = subprocess.run([node, "-e", js2, str(RAIZ / "webapp" / "static" / "viabilidade.js")],
                         input=json.dumps({"d": d, "e": est}), capture_output=True, text=True, timeout=60)
    h = out.stdout
    confere("Altura da Aeronáutica (CINDACTA): Não verificado" in h, "tela: CINDACTA não consultado = Não verificado")
    confere("Taxa de ocupação (TO): Não verificado" in h and "Taxa de permeabilidade (TP): Não verificado" in h,
            "tela: TO/TP ausentes = Não verificado")
    confere("Altura liberada no lote: falta verificar a Aeronáutica (CINDACTA)" in h, "tela: andares sem teto verificado vêm com alerta")
    confere("Não substitui responsável técnico" in h and "Plano Diretor está em revisão" in h, "tela: aviso de estimativa")
    confere("De onde vêm estes dados?" in h and "Anexo XII, tabela 4" in h, "tela: bloco de fontes com a tabela da lei")
    i_resp, i_at, i_pd = h.find("viab-resposta"), h.find("Atenção neste lote"), h.find('id="viab-pe"')
    confere(0 <= i_resp < i_at < i_pd, "tela: 'Atenção neste lote' logo abaixo da resposta, antes do pé-direito")
    confere("proteção cultural" in h[i_at:i_pd] and "Taxa de ocupação (TO): Não verificado" in h[i_at:i_pd],
            "tela: a atenção junta os avisos do motor e o que falta verificar")
    confere("área líquida, a que conta no coeficiente" in h and "t.7.1" in h, "tela: nota de área líquida junto à resposta")

    def tela(dd, ee, pe):
        o = subprocess.run([node, "-e", js2.replace(",3))", "," + str(pe) + "))"), str(RAIZ / "webapp" / "static" / "viabilidade.js")],
                           input=json.dumps({"d": dd, "e": ee}), capture_output=True, text=True, timeout=60)
        return o.stdout
    d = viab(-19.938447, -43.937851)
    est = {"tetos": {"cindacta": "ok", "cindacta_m": 46.0, "patrimonio": "sem_registro"}, "iptu_area": None}
    h = tela(d, est, 3)
    c = h[h.find("Como a conta foi feita"):h.find("Andar a andar")]
    confere("597 m² de lote × CA básico 1,0 = 597 m²" in c and "CA máximo 5,0 = 2.987 m²" in c, "conta: potencial = área × CA, deste lote")
    confere("Teto de 46 m (CINDACTA) ÷ pé-direito de 3,0 m = 15 andares" in c and "Os 15 andares somam" in c,
            "conta: andares = teto ÷ pé-direito e o volume")
    confere("TO de 80%" in c and "TP de 20%" in c and "1,5 m no térreo" in c, "conta: projeção com afastamentos, TO e TP (como área)")
    confere("<b>2.987 m²</b>, em 10 andares" in c, "conta: resultado = menor entre CA e volume (2.987 m² em 10 andares)")
    c28 = tela(d, est, 2.8)
    confere("÷ pé-direito de 2,8 m = 16 andares" in c28, "conta: refeita com o pé-direito (2,8 m: 16 andares), sem nova chamada")
    d = viab(-19.931656, -43.969709)
    h = tela(d, est, 3)
    confere("750 m²" not in h[:h.find('id="viab-pe"')], "tela: CR de 393 m² sem o aviso de terreno acima de 750 m²")
    d["area_lote"] = 900.0
    h = tela(d, est, 3)
    confere("Terreno acima de 750 m² em centralidade" in h and "área do terreno ÷ 30 (aqui, 30)" in h,
            "tela: CR de 900 m²: fruição pública e mínimo de unidades (900 ÷ 30)")

    # rodada 1 (28/12/2026): regras por altura total (Zeis/Aeis, Barragem), PVP e o texto da tela
    casos = []
    for dd, aMax, tetos in [(viab(-19.839379, -43.908996), None, (None, 9.0, 30.0)), (d_barr, None, (None, 12.0, 46.0)),
                            (d_aeis, None, (None, 46.0)), (viab(-19.981058, -43.981637), 1000.0, (8.0,)),
                            (viab(-19.982025, -43.982040), 1000.0, (8.0,))]:
        for pe in (2.5, 3.0, 3.4, 4.2):
            for teto in tetos:
                rr, reg = resumir_regimes(dd["volume"], pe, teto, dd["area_lote"], dd["ca_bas"], dd["ca_teto"], aMax)
                casos.append({"vol": dd["volume"], "pe": pe, "teto": teto, "area": dd["area_lote"], "bas": dd["ca_bas"],
                              "max": dd["ca_teto"], "amax": aMax, "py": rr, "reg": reg})
    js3 = ("const V=require(process.argv[1]);let n=0,m=[];const C=JSON.parse(require('fs').readFileSync(0,'utf8'));"
           "for(const c of C){const t=c.teto==null?null:{m:c.teto,nome:'x',curto:'x'};const o=V.resumirRegimes(c.vol,c.pe,t,c.area,c.bas,c.max,c.amax);"
           "if(o.regime!==c.reg)m.push('regime '+o.regime+' x '+c.reg);"
           "for(const x of ['n_volume','area_volume','fim','basico','maximo','andares','reto']){const a=JSON.stringify(o.r[x]),b=JSON.stringify(c.py[x]);if(a!==b)m.push(x+': '+a+' x '+b)}n++}"
           "console.log(JSON.stringify({n,m:m.slice(0,5)}))")
    out = subprocess.run([node, "-e", js3, str(RAIZ / "webapp" / "static" / "viabilidade.js")],
                         input=json.dumps(casos), capture_output=True, text=True, timeout=60)
    try:
        rel = json.loads(out.stdout.strip().splitlines()[-1])
    except (ValueError, IndexError):
        rel = {"n": 0, "m": [out.stderr[-400:]]}
    confere(rel["n"] == len(casos) and not rel["m"], f"resumirRegimes (JS) = resumir_regimes (Python) em {rel['n']} casos {rel['m']}")

    sem = {"tetos": {"cindacta": "nao_verificado", "patrimonio": "sem_registro"}, "iptu_area": None}
    com = {"tetos": {"cindacta": "ok", "cindacta_m": 46.0, "patrimonio": "sem_registro"}, "iptu_area": None}
    h = tela(viab(-19.981058, -43.981637), com, 3)
    confere("teto de altura de 8 m, do Projeto Viário Prioritário" in h and "Pelo CA básico 1,0" in h and "outorga onerosa, TDC" not in h[:h.find("viab-pd")],
            "tela PVP: teto de 8 m do PVP e só o CA básico")
    h = tela(d_pa1, com, 3)
    confere("Pelo CA básico 0,3" in h and "0,05" in h and "menos de 1" in h and "inclusive subsolos" in h,
            "tela PA-1: CA 0,3 (0,05 se público), menos de 1 unidade, TO inclusive no subsolo")
    h = tela(viab(-19.938447, -43.937851), com, 3)
    confere("exceto subsolos inteiramente abaixo do terreno natural" in h and "Com potencial adicional (outorga onerosa, TDC…)" in h,
            "tela Savassi: TO sem subsolo enterrado e rótulo do potencial adicional (art. 45, § 2º)")
    h = tela(viab(-19.839379, -43.908996), com, 3)
    confere("Regra usada: <b>regra da Zeis para edificação de até 13 m</b>" in h and "nenhum afastamento frontal (dispensado até 13 m)" in h,
            "tela Zeis: diz a regra usada e o AF dispensado")
    h = tela(d_hz, com, 3)
    top = h[:h.find('id="viab-pe"')]
    confere("andares: <span class=\"viab-nv\">Não verificado</span>" in top and "O volume que a lei deixa" not in h
            and "Pelos afastamentos, caberiam até" in top and "viab-svg" not in h, "tela ADE horizontal: andares Não verificado, sem 'a lei deixa'")
    h = tela(d_aeis, com, 3)
    c = h[h.find("Potencial máximo"):]
    confere("Não verificado" in c[:200] and "2,5 (área bruta)" in c[:400] and "sem CA acima do básico" not in h,
            "tela Aeis-1: potencial máximo Não verificado com o texto da lei")
    dh = viab(-19.92, -43.94)
    h = tela(dh, {"tetos": {"cindacta": "ok", "cindacta_m": 20.0, "patrimonio": "sem_registro"}, "iptu_area": None}, 3)
    confere("Pelo CA básico 1,0" in h[:h.find("viab-grande")] and "a outorga não acrescenta" in h,
            "tela: máximo que não acrescenta ao básico (teto de 20 m) mostra o básico e diz que a outorga não acrescenta")
    confere("suposição do lado seguro" in h[:h.find('id="viab-pe"')], "tela Hipercentro: a frase do limite diz que os 5 m são lado seguro")
    h = tela(dh, {"tetos": {"cindacta": "ok", "cindacta_m": 27.0, "patrimonio": "sem_registro"}, "iptu_area": 300.0}, 3)
    confere("o IPTU registra 17 m² a mais que ela, o que não quer dizer que o existente passe do permitido" in h
            and "área total construída; a resposta acima é área líquida" in h and "passa 17" not in h,
            "tela: IPTU (área total) x conta (área líquida) sem afirmar que o existente passa do permitido")
    h = tela(d_barr, com, 3)
    confere("Regra usada" in h and "15 m" in h, "tela Barragem: diz a regra usada (até 15 m / acima)")
    h = tela(viab(-19.938447, -43.937851), sem, 3)
    confere(h.count("Altura da Aeronáutica (CINDACTA): Não verificado") == 1
            and "CINDACTA" not in h[h.find("Atenção neste lote"):h.find('id="viab-pe"')],
            "tela: o CINDACTA não verificado aparece uma vez (no alerta do topo), não repetido na Atenção")
    confere('aria-valuetext="3,0 m"' in h and 'aria-live="polite" aria-atomic="true"></p>' in h and 'class="viab-topo" aria-live' not in h,
            "tela: aria-valuetext no pé-direito e anúncio curto em vez do topo inteiro com aria-live")
    jsv = (RAIZ / "webapp" / "static" / "viabilidade.js").read_text(encoding="utf-8")
    confere('role="status">Calculando' in jsv and "e.status === 429 && e.servidor" in jsv and 'fala.textContent = p.anuncio' in jsv,
            "viabilidade.js: 'Calculando…' com role=status, mensagem do 429 e anúncio ao mudar o pé-direito")

    # rodada 2 (28/12/2026): o texto da tela
    def topo_de(h):
        return h[:h.find('id="viab-pe"')]
    # A3. 200 com JSON inválido: erro (com "Tentar de novo") e o pedido em cache é refeito
    js4 = ("global.document={};let n=0;global.fetch=()=>{n++;return Promise.resolve({ok:true,status:200,json:()=>Promise.reject(new Error('x'))})};"
           "const V=require(process.argv[1]);V.buscar(1,2).then(()=>console.log('resolveu'),e=>V.buscar(1,2).then(()=>console.log('resolveu2'),()=>console.log('erro '+n)))")
    o = subprocess.run([node, "-e", js4, str(RAIZ / "webapp" / "static" / "viabilidade.js")], capture_output=True, text=True, timeout=60)
    confere(o.stdout.strip() == "erro 2", f"JSON inválido com 200: cai no erro e o próximo pedido refaz a chamada ({o.stdout.strip() or o.stderr[-200:]})")
    # A4. o limite de 13 m da regra da Zeis não é "teto" nem "o que a lei deixa"
    h = tela(viab(-19.839379, -43.908996), com, 3)
    confere("acima disso vale a outra regra (regra geral, para edificação acima de 13 m)" in h and "teto de 13 m" not in h
            and "O volume que a lei deixa" not in h and "Até 13 m, nesta regra, o volume comporta" in h,
            "Zeis: acima de 13 m vale a outra regra, no texto (sem 'teto' nem 'o que a lei deixa')")
    h = tela(d_barr, sem, 3)
    confere("acima de 15 m vale a outra regra</text>" in h and "teto 15 m" not in h, "Barragem: no desenho, 'acima de 15 m vale a outra regra', não 'teto'")
    # A8. "falta verificar a Aeronáutica": uma vez, pela mesma condição no topo e na Atenção, qualquer que seja o pé-direito
    for dd in (viab(-19.938447, -43.937851), d_cj11, d_hip0):
        for pe in (2.5, 4.0, 6.0):
            h = tela(dd, {"tetos": {"cindacta": "nao_verificado", "patrimonio": "sem_registro", "ade_m": 3.0}, "iptu_area": None}, pe)
            confere(h.count("Altura da Aeronáutica (CINDACTA): Não verificado") == 1, f"CINDACTA não verificado uma vez só ({dd['sigla']}, pé-direito {pe})")
    # A10. ADE só horizontal: o destaque é um pavimento, nunca a soma de andares
    h = tela(d_hz, com, 3)
    r_hz, _ = resumir_regimes(d_hz["volume"], 3.0, 46.0, d_hz["area_lote"], d_hz["ca_bas"], d_hz["ca_teto"])
    um = min(r_hz["terreo_area"], r_hz["maximo"]["potencial"])
    confere(f'<b>{round(um):,}</b>'.replace(",", ".") in topo_de(h) and "em <b>um pavimento</b>" in topo_de(h),
            f"ADE horizontal: destaque = um pavimento ({round(um)} m²), não a soma dos andares")
    # B12. teto menor que um andar: diz quem e quanto; a projeção do térreo vem da tabela
    db = viab(-19.96795, -43.964244)
    h = tela(db, {"tetos": {"cindacta": "ok", "cindacta_m": 0.94, "patrimonio": "sem_registro"}, "iptu_area": 710.1}, 3)
    confere("O teto de altura de 0,94 m, da Aeronáutica (CINDACTA), é menor que um andar de 3,0 m" in h
            and "Projeção máxima (térreo)</span><span class=\"v vnum\">550" in h and "o recuo das divisas consome" not in h,
            "teto de 0,94 m: menor que um andar de 3 m, projeção do térreo 550 m² (não 0)")
    h = tela(viab(-19.940295, -43.952737), {"tetos": {"cindacta": "ok", "cindacta_m": 2.0, "patrimonio": "sem_registro"}, "iptu_area": None}, 3)
    confere("é menor que um andar de 3,0 m" in h and "Projeção máxima (térreo)</span><span class=\"v vnum\">0 " not in h,
            "Cidade Jardim com teto de 2 m: menor que um andar, projeção da tabela")
    # B14b/c. Hipercentro: Não verificado quando a suposição zera; "pode caber mais" só quando é verdade
    h = tela(d_hip0, com, 3)
    confere('viab-grande viab-grande-nv">' in topo_de(h) and "dispensa o afastamento lateral nas fachadas sem abertura" in topo_de(h)
            and "<b>0</b>" not in topo_de(h), "Hipercentro zerado pelos 5 m supostos: destaque Não verificado, com o porquê")
    h = tela(viab(-19.92, -43.94), {"tetos": {"cindacta": "ok", "cindacta_m": 20.0, "patrimonio": "sem_registro"}, "iptu_area": None}, 3)
    confere("pode caber mais" in topo_de(h), "Hipercentro limitado pelos afastamentos: diz que pode caber mais")
    h = tela(viab(-19.855009, -43.965626), com, 3)
    confere("pode caber mais" not in h and "lado seguro" not in topo_de(h) and "laterais de 3 m (pela testada de 19,5 m) e os fundos de 3 m" in h,
            "Pampulha: sem a frase do lado seguro (a conta usa a regra da ADE) e a conta cita laterais e fundos")
    # B17. andares minúsculos no alto
    dm = json.loads(json.dumps(viab(-19.938447, -43.937851)))
    dm["volume"]["tabela"] = [[hh, 1.5, 200.0 if hh <= 15 else 12.0, "afastamentos"] for hh in range(1, 22)] + [[22, 4.0, 0.0, None]]
    dm["volume"]["alternativa"] = None
    h = tela(dm, {"tetos": {"cindacta": "ok", "cindacta_m": 60.0, "patrimonio": "sem_registro"}, "iptu_area": None}, 3)
    confere("Os 2 últimos andares contados têm menos de 20 m² (o menor, 12,0 m²)" in topo_de(h), "andares pequenos no alto: diz os 2 últimos com menos de 20 m²")
    # B18. quem limita é o volume: a nota diz que o número é a área total do volume
    h = tela(viab(-19.981058, -43.981637), com, 3)
    confere("Aqui quem limita é o volume: os m² acima são a área total" in topo_de(h), "nota de área líquida quando o volume limita")
    # B20. textos fixos: nota 7 da t.4 (não na Santa Tereza; efeito entre 8 e 12 m) e AMD onde a ADE veda a divisa
    h = tela(viab(-19.914853, -43.914344), com, 3)
    confere("nota 7" not in h and "é vedado construir sobre as divisas laterais e de fundos" in h and "junto a vizinho já construído" in h,
            "Santa Tereza, frente de 10 m: sem a nota 7 da t.4 e AMD vedada com a exceção do vizinho")
    h = tela(viab(-19.921072, -43.911954), com, 3)
    confere("nota 7" in h and "entre 8 e 12 m" in h and "TO seja de 50%" in h and "a lei deixa construir encostado" in h,
            "frente de 10 m fora da Santa Tereza: nota 7 com o efeito certo (8 a 12 m, TO 50%); AMD da regra geral")
    # B22. PVP: os 1.000 m² são quem limita; "Sem escalonar" só com mais de um andar e números que fecham
    h = tela(viab(-19.982025, -43.982040), com, 3)
    confere("área total edificada de até 1.000 m² do Projeto Viário Prioritário" in topo_de(h) and "Sem escalonar" not in h,
            "PVP de 17 mil m²: o limite de 1.000 m² nomeado como quem limita, sem 'Sem escalonar' que não fecha")
    # B24. elementos acima da laje e a Aeronáutica
    confere("podem contar para o limite da Aeronáutica (CINDACTA)" in h, "não verifica: caixa d'água, casa de máquinas e platibanda x CINDACTA")

    # correções da revisão final (28/12/2026)
    # 3. Hipercentro zerado pelos 5 m supostos: as células de andares e o passo da conta também Não verificado
    h = tela(d_hip0, com, 3)
    i_and = h.find('Andares que cabem</span>')
    confere('Andares que cabem</span><span class="v vnum"><span class="viab-nv">Não verificado' in h
            and 'Andares para usar o CA</span><span class="v vnum"><span class="viab-nv">Não verificado' in h
            and "depende de onde haverá aberturas" in h[i_and:i_and + 400]
            and "<b>Andares que cabem.</b> Não verificado: depende de onde haverá aberturas" in h,
            "Hipercentro zerado: 'Andares que cabem', 'Andares para usar o CA' e o passo da conta Não verificado")
    # 6. Bacia da Pampulha sem setor: a ressalva junto do CA básico em destaque
    h = tela(dbp, com, 3)
    confere("se o lote não for do setor 1 ou 2" in topo_de(h), "Bacia da Pampulha sem setor: a ressalva junto do número em destaque")
    # 8. Barragem com 1.000 m² ou mais: o aviso de laterais é o da Barragem
    h = tela(d_barr_g, com, 3)
    confere("laterais podem variar com a testada" not in h and "Barragem Santa Lúcia" in h, "tela Barragem com 2.072 m²: sem o texto da Pampulha")
    # 9. mesmo número de potencial nas duas abas, nas bordas do arredondamento
    import re as _re
    difs = []
    for a, pm9 in zip(bordas, pots):
        dd = json.loads(json.dumps(viab(-19.938447, -43.937851)))
        dd.update({"area_lote": a, "ca_bas": 1.0, "ca_teto": 1.5, "ca_teto_nome": "CA máximo", "ca_teto_nv": None, "pvp": None})
        h = tela(dd, com, 3)
        mb = _re.search(r'Potencial básico</span><span class="v vnum">([\d.]+)', h)
        mm = _re.search(r'Potencial máximo</span><span class="v vnum">([\d.]+)', h)
        jb = int(mb.group(1).replace(".", "")) if mb else None
        jm = int(mm.group(1).replace(".", "")) if mm else None
        if (jb, jm) != (pm9["m2_bas"], pm9["m2_max"]):
            difs.append((a, jb, pm9["m2_bas"], jm, pm9["m2_max"]))
    confere(not difs, f"arredondamento: A lei = Viabilidade em {len(bordas)} áreas de borda (,495 a ,4999) {difs}")

    # 18-20: celular, métrica do sol e falha do sol (só conferência do código; a tela é do dono)
    css_v = (RAIZ / "webapp" / "static" / "viabilidade.css").read_text(encoding="utf-8")
    css_2 = (RAIZ / "webapp" / "static" / "v2.css").read_text(encoding="utf-8")
    v2 = (RAIZ / "webapp" / "static" / "v2.js").read_text(encoding="utf-8")
    palco = (RAIZ / "webapp" / "static" / "palco.js").read_text(encoding="utf-8")
    confere("margin: 12px 14px 20px; animation: aba-surge" in css_v and "com-viab { height" not in css_2 and "crescerMapa" not in v2,
            "celular: margem de 14 px e fade da seção; o mapa tem a mesma altura nos três estudos (28/12)")
    confere('.viab-painel, .estudo-tipos")' in palco, "métrica: clicar no seletor de estudo não conta como uso do sol")
    confere(":not(.vento-painel)" in v2, "falha do sol não apaga o painel do vento")

# ---------- 28/12: os três estudos com a mesma cara; a Viabilidade para quem não é da área ----------
# A. as formas dos andares que vão para o mapa: dentro do lote, com a área da tabela (a TO/TP encolhe a forma), uma por lateral
import pyproj as _pp
from shapely.geometry import Polygon as _Poly, Point as _Pt
import geopandas as _gpd
_T = _pp.Transformer.from_crs(4326, A.CRS_DADOS, always_xy=True)
for nome, (la, lo) in [("Savassi", (-19.938447, -43.937851)), ("CR 393 m²", (-19.931656, -43.969709)), ("Pampulha", (-19.855009, -43.965626)),
                       ("Zeis", (-19.839379, -43.908996))]:
    dd = viab(la, lo)
    vv = dd.get("volume") or {}
    pt = _gpd.GeoSeries([_Pt(lo, la)], crs="EPSG:4326").to_crs(A.CRS_DADOS).iloc[0]
    lote_m = A.localizar_lote(pt, A.EXTRAS.get("lote_ctm"))["poly"]
    for chave, tab in [("principal", vv)] + ([("alternativa", vv["alternativa"])] if vv.get("alternativa") else []):
        fs, tb = tab.get("formas") or [], tab.get("tabela") or []
        lats = sorted({round(x[1], 4) for x in tb if x[2] >= 1.0})
        ok_lat = sorted(round(f[0], 4) for f in fs) == lats
        dif, fora = 0.0, 0
        for lat_, aneis in fs:
            pol = [_Poly([_T.transform(*p) for p in an]) for an in aneis]
            linha = next(x for x in tb if abs(x[1] - lat_) < 1e-6 and x[2] >= 1.0)
            dif = max(dif, abs(sum(p.area for p in pol) - linha[2]))
            fora += sum(1 for p in pol if not lote_m.buffer(0.05).contains(p))
        confere(fs and ok_lat and dif < 0.6 and not fora,
                f"mapa ({nome}, {chave}): {len(fs)} formas, uma por lateral, área da tabela (dif {dif:.2f} m²), dentro do lote ({fora} fora)")
    confere(vv.get("mapa") and len(vv["mapa"]["centro"]) == 2 and vv["mapa"]["raio_m"] > 0, f"mapa ({nome}): centro e raio do lote para a câmera")

if node:
    # B. "Monte o seu prédio": as escolhas mudam a resposta sem mudar a conta
    def tela_cfg(dd, ee, pe, cfg):
        js5 = ("const V=require(process.argv[1]);const a=JSON.parse(require('fs').readFileSync(0,'utf8'));"
               "process.stdout.write(V.html(a.d,a.e,a.p,a.c))")
        o = subprocess.run([node, "-e", js5, str(RAIZ / "webapp" / "static" / "viabilidade.js")],
                           input=json.dumps({"d": dd, "e": ee, "p": pe, "c": cfg}), capture_output=True, text=True, timeout=60)
        return o.stdout
    def bloco(h, ini, fim):
        i = h.find(ini)
        return h[i:h.find(fim, i)] if i >= 0 else ""
    sav = viab(-19.938447, -43.937851)
    com = {"tetos": {"cindacta": "ok", "cindacta_m": 46.0, "patrimonio": "sem_registro"}, "iptu_area": None}
    h = tela_cfg(sav, com, 3, {})
    confere("Monte o seu prédio" in h and 'id="viab-n"' in h and "Em palavras simples" in h and "O que quer dizer cada termo" in h,
            "Savassi: Monte o seu prédio, palavras simples e termos explicados")
    res = bloco(h, 'class="viab-res"', "</div>")
    confere("<b>10 andares</b>" in res and "<b>2.987 m²</b>" in res and "caberiam 3.013 m² pelos afastamentos, mas o coeficiente deixa 2.987 m² no total" in res,
            "Savassi, padrão: os mesmos 10 andares e 2.987 m² da resposta (o volume de 10 andares passa um pouco do CA)")
    confere("Não <small>597 m²</small>" in h and "Sim, com outorga <small>2.987 m²</small>" in h, "Savassi: os botões da outorga mostram os dois números")
    hb = tela_cfg(sav, com, 3, {"outorga": "bas"})
    topo = bloco(hb, 'class="viab-topo"', 'class="viab-anuncio')
    confere("Pelo CA básico 1,0" in topo and "<b>597</b>" in topo and "pagando outorga onerosa): <b>2.987 m²</b>" in topo,
            "Savassi sem outorga: 597 m² em destaque e a com outorga embaixo")
    confere("Somando todos os andares, a construção pode ter até 1,0 vez a área do terreno (597 m² × 1,0)" in topo, "Savassi sem outorga: palavras simples pelo coeficiente")
    h15 = tela_cfg(sav, com, 3, {"n": 15})
    r15 = bloco(h15, 'class="viab-res"', "</div>")
    confere("<b>15 andares</b>" in r15 and "<b>2.987 m²</b>" in r15 and "mas o coeficiente deixa 2.987 m² no total" in r15,
            "Savassi com 15 andares: o total continua o do coeficiente (2.987 m²), os andares ficam menores")
    h3 = tela_cfg(sav, com, 3, {"n": 3})
    r3 = bloco(h3, 'class="viab-res"', "</div>")
    rr3, _ = resumir_regimes(sav["volume"], 3.0, 46.0, sav["area_lote"], sav["ca_bas"], sav["ca_teto"], None)
    s3 = round(sum(a["area"] for a in rr3["andares"][:3]))
    confere("<b>3 andares</b>" in r3 and f"<b>{s3:,} m²</b>".replace(",", ".") in r3 and "Ainda sobram" in r3 and "dá para subir mais" in r3,
            f"Savassi com 3 andares: a soma dos 3 andares ({s3} m²) e o que sobra do coeficiente")
    hc = tela_cfg(sav, com, 3, {"uso": "com"})
    confere("a quota de terreno (que limita as moradias) não vale" in hc and "Se o uso é permitido nesta rua: <span class=\"viab-nv\">Não verificado" in hc,
            "uso comércio: sem quota e o uso permitido fica Não verificado")
    confere("Cabem cerca de <b>49 apartamentos</b> de 60 m²" in h, "moradia, 60 m²: 2.987 ÷ 60 = 49 apartamentos (OP-3 sem limite de quota)")
    pa = viab(-19.855009, -43.965626)   # PA-3 na Pampulha (Setor Lagoa): QT = área do terreno, uma unidade
    rq = bloco(tela_cfg(pa, com, 3, {"tam": 40}), 'class="viab-res"', "</div>")
    confere(pa["unidades"] == 1 and "a quota de terreno deixa <b>uma unidade</b> neste lote" in rq,
            "PA-3 na Pampulha: pela área caberiam vários apartamentos, mas a quota deixa uma unidade")
    # C. dividir a área pelos andares: soma certa, nenhum andar acima do seu máximo, o mais por igual possível
    js6 = ("const V=require(process.argv[1]);const C=JSON.parse(require('fs').readFileSync(0,'utf8'));"
           "console.log(JSON.stringify(C.map(c=>V.encher(c[0],c[1]))))")
    casos6 = [[[588, 588, 588], 798], [[500, 400, 120], 900], [[300, 300], 600], [[300, 280, 100], 2000], [[50], 10]]
    o6 = subprocess.run([node, "-e", js6, str(RAIZ / "webapp" / "static" / "viabilidade.js")], input=json.dumps(casos6), capture_output=True, text=True, timeout=60)
    r6 = json.loads(o6.stdout)
    ok6 = all(abs(sum(x) - min(t, sum(c))) < 1e-6 and all(xi <= ci + 1e-9 for xi, ci in zip(x, c)) for (c, t), x in zip(casos6, r6))
    confere(ok6 and r6[0] == [266, 266, 266] and r6[1] == [390, 390, 120] and r6[3] == [300, 280, 100], f"dividir a área: soma e máximo de cada andar respeitados {r6[:4]}")
    # D. os três estudos com a mesma câmera e as mesmas peças (conferência do código; o 3D é visto no computador do dono)
    sol_js = (RAIZ / "webapp" / "static" / "sol.js").read_text(encoding="utf-8")
    vento_js = (RAIZ / "webapp" / "static" / "vento.js").read_text(encoding="utf-8")
    viab_js = (RAIZ / "webapp" / "static" / "viabilidade.js").read_text(encoding="utf-8")
    confere("window.GabaritoEstudoCamera" in v2 and "CAM.meia(rl)" in sol_js and "CAM.meia(raioLote)" in vento_js and "C.meia(v.raio_m)" in viab_js,
            "a mesma regra de câmera (GabaritoEstudoCamera) no Sol, no Vento e na Viabilidade")
    confere("CAM.desloc(tela)" in sol_js and "CAM.desloc(M)" in vento_js and "html.lado .vento-lado { left: 40px" not in css_2,
            "ao lado, o lote no meio da parte que a ficha não cobre (Sol e Vento; o Vento não fica mais 40 px deslocado)")
    confere(all(x in css_2 for x in (".sol-embutido .sol-sobre, .vento-lado .vt-selo, .viab-sobre .est-selo",
                                     ".sol-embutido .sol-mapa-bts, .vento-lado .est-bts, .viab-sobre .est-bts",
                                     ".sol-embutido .sol-legenda, .vento-lado .vt-escala, .viab-sobre .est-leg")),
            "selo, norte e zoom, e legenda com a mesma regra nos três")

print()
print(f"{len(falhas)} falha(s)" if falhas else "Viabilidade ok — todas as conferências bateram.")
sys.exit(1 if falhas else 0)
