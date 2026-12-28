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
confere(d["af_exc"] == 5.0 and d["lat_piso"] == 3.0 and vol["tabela"][0][1] == 3.0, "Pampulha: AF 5 m e lateral mínimo 3 m")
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

# ---------------------------------------------------------------- a rota
resp = cli.post("/consulta/viabilidade", json={"lat": "x", "lon": 1})
confere(resp.status_code == 400, "rota: entrada inválida = 400")
resp = cli.post("/consulta/viabilidade", json={"lat": -23.5, "lon": -46.6})
confere(resp.status_code == 400, "rota: ponto fora de BH = 400")
ip = {"CF-Connecting-IP": "203.0.113.77"}
codigos = [cli.post("/consulta/viabilidade", json={"lat": -19.938447, "lon": -43.937851}, headers=ip).status_code
           for _ in range(31)]
confere(codigos[:30] == [200] * 30 and codigos[30] == 429, "rota: freio por visitante, 30 por minuto")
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

print()
print(f"{len(falhas)} falha(s)" if falhas else "Viabilidade ok — todas as conferências bateram.")
sys.exit(1 if falhas else 0)
