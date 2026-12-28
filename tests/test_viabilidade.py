# -*- coding: utf-8 -*-
"""Estudo de viabilidade (engine/viabilidade.py e a rota /consulta/viabilidade).

    python tests/test_viabilidade.py

Parte 1 (sempre roda): a conta pura em lotes desenhados à mão, onde o resultado se confere de cabeça, e os
casos-limite (sem zoneamento, sem testada, inconstruível, sem quota, teto baixo, TP/TO ausentes).
Parte 2 (só com data/geo): lotes reais de tests/regressao_lotes.py pela rota e pela página, SEM rede (o
CINDACTA e o patrimônio são trocados por "não respondeu"), conferindo que cada andar usa exatamente a mesma
geometria do estudo interativo (/consulta/estudo) e que nada inventa teto.
Sai com código 1 se algo falhar.
"""
import math
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "engine"))

from shapely.geometry import Polygon  # noqa: E402

import viabilidade as V  # noqa: E402

falhas = []


def confere(cond, msg):
    print(("OK    " if cond else "FALHA ") + msg)
    if not cond:
        falhas.append(msg)


def perto(a, b, tol=0.15):
    return a is not None and b is not None and abs(a - b) <= tol


# ---------------------------------------------------------------- parte 1: conta pura
print("== H da lei (Anexo XII, t.4, nota 6) ==")
confere(V.h_da_lei(3.0) == 3 and V.h_da_lei(8.4) == 8 and V.h_da_lei(8.5) == 8 and V.h_da_lei(8.51) == 9,
        "H 3,0→3; 8,4→8; 8,5→8 (inclusive); 8,51→9")
confere(V.h_da_lei(2.8 * 3) == 8 and V.h_da_lei(2.7 * 5) == 13, "piso a piso 2,8 × 3 = 8,4 → 8; 2,7 × 5 = 13,5 → 13")
confere(V.lateral_para(7, 4, None) == 1.5 and V.lateral_para(8, 4, None) == 2.3 and V.lateral_para(12, 4, None) == 2.3,
        "lateral: 1,5 m até H 7; 2,3 m de 8 a 12 (t.4)")
confere(perto(V.lateral_para(20, 8, None), 3.3, 1e-9) and perto(V.lateral_para(20, 4, None), 4.3, 1e-9),
        "lateral em H 20: 2,3 + 8/8 = 3,3 (B=8) e 2,3 + 8/4 = 4,3 (B=4)")
confere(V.lateral_para(3, 4, 3.0) == 3.0, "piso de ADE (3 m) vale acima da fórmula")

# lote retangular 12 × 30 m, frente embaixo (y = 0), na convenção de orientar_para_desenho
lote = Polygon([(-6, 0), (6, 0), (6, 30), (-6, 30)])
testada = [{"rua": "RUA A", "indices_arestas": [0], "comprimento_m": 12.0}]
af = {"RUA A": 3.0}
c = V.curva_por_altura(lote, testada, af, None, 4, None, None, h_ate=40)
# térreo: largura 12 − 2 × 1,5 = 9; profundidade 30 − 3 − 1,5 = 25,5
confere(perto(c["por_h"][3][0], 9 * 25.5), f"12 × 30, AF 3, lateral 1,5: térreo {c['por_h'][3][0]} m² = 9 × 25,5")
confere(perto(c["por_h"][10][0], (12 - 4.6) * (30 - 3 - 2.3)), f"H 10 (lateral 2,3): {c['por_h'][10][0]} m² = 7,4 × 24,7")
# a área zera quando 2 × lateral ≥ 12 m: 2,3 + (H − 12)/4 ≥ 6 → H ≥ 26,8 → primeiro H inteiro sem área = 27
confere(c["h_zero"] == 27 and 26 in c["por_h"] and 27 not in c["por_h"], f"lote de 12 m de frente zera em H 27 (achou {c['h_zero']})")

c_to = V.curva_por_altura(lote, testada, af, None, 4, None, 100.0, h_ate=10)
confere(perto(c_to["por_h"][3][0], 100.0, 0.05) and c_to["por_h"][3][2] == "TO", "TO de 100 m² limita o andar e diz que foi a TO")

hs, parada = V.niveis_para(c, 3.0, 9.0)
confere(hs == [3, 6, 9] and parada == "teto", "teto 9 m, pé-direito 3 m: 3 andares (H 3, 6, 9), para no teto")
hs, parada = V.niveis_para(c, 3.0, 8.9)
confere(len(hs) == 2 and parada == "teto", "teto 8,9 m: só 2 andares de 3 m inteiros")
hs, parada = V.niveis_para(c, 3.0, None)
confere(len(hs) == 8 and parada == "afastamentos", f"sem teto: 8 andares de 3 m (o 9º teria H 27, sem área) → {len(hs)}, {parada}")
hs, parada = V.niveis_para(c, 3.0, 2.5)
confere(hs == [] and parada == "teto", "teto baixo (2,5 m < pé-direito): nenhum andar, limitado pelo teto")
hs, _ = V.niveis_para(c, 2.8, 9.0)
confere(hs == [3, 6, 8], "pé-direito 2,8: H 2,8→3, 5,6→6, 8,4→8 (nota 6)")

cen = V.cenario([100, 100, 100], 250, "teto")
confere(cen["limitante"] == "ca" and cen["andares"] == 3 and cen["area"] == 250 and cen["ultimo_andar"] == 50 and cen["sobra_volume"] == 50,
        "CA limita: 250 m² em 3 andares (o 3º usa 50 m²)")
cen = V.cenario([100, 100], 250, "teto")
confere(cen["limitante"] == "teto" and cen["area"] == 200 and cen["falta_ca"] == 50, "volume limita: 200 m², faltam 50 do CA")
cen = V.cenario([], 250, "afastamentos")
confere(cen["area"] == 0 and cen["limitante"] == "inconstruivel", "sem andar: 0 m², inconstruível")
confere(V.cenario([100], None, "teto") is None, "sem potencial (CA não verificado): sem cenário, nunca 0")

print("== coeficiente com contrapartida (t.10; art. 45) ==")
t = V.teto_ca({"ca_max": None, "ca_cent": 5.0}, "CR", None, 400)
confere(t["valor"] == 5.0 and t["nome"] == "CA de centralidade", "Centralidade Regional: CAcent 5,0")
t = V.teto_ca({"ca_max": 2.0, "ca_cent": 2.4}, "OP-1", True, 400)
confere(t["valor"] == 2.4, "OP-1 em centralidade local: CAcent 2,4")
t = V.teto_ca({"ca_max": 2.0, "ca_cent": 2.4}, "OP-1", False, 400)
confere(t["valor"] == 2.0 and t["aviso"] is None, "OP-1 fora de centralidade: CAmax 2,0")
t = V.teto_ca({"ca_max": 2.0, "ca_cent": 2.4}, "OP-1", None, 400)
confere(t["valor"] == 2.0 and "2,4" in (t["aviso"] or ""), "centralidade não verificada: CAmax, com aviso do CAcent")
t = V.teto_ca({"ca_max": 4.0, "ca_cent": 4.0}, "AGEE", None, 700)
confere(t["valor"] is None and "720" in t["aviso"], "Agee de 700 m²: sem superação do básico (t.10, obs. 1)")
t = V.teto_ca({"ca_max": None, "ca_cent": 1.2}, "OM-4", False, 400)
confere(t["valor"] is None, "OM-4 fora de centralidade: não há CA acima do básico")

print("== quota (unidades = área do TERRENO ÷ QT) ==")
q = V.quota_unidades({"qt_m2_un": 17}, "OP-2", [], 597.47)
confere(q["estado"] == "ok" and q["unidades"] == 35, "OP-2, 597 m², QT 17: 35 unidades")
q = V.quota_unidades({"qt_m2_un": "50 se area>220m2; 25 se area<=220m2"}, "OM-4", [], 200)
confere(q["unidades"] == 8 and q["qt"] == 25, "OM-4 de 200 m²: QT 25 → 8 unidades")
q = V.quota_unidades({"qt_m2_un": "50 se area>220m2; 25 se area<=220m2"}, "OM-4", [], 300)
confere(q["unidades"] == 6 and q["qt"] == 50, "OM-4 de 300 m²: QT 50 → 6 unidades")
confere(V.quota_unidades({"qt_m2_un": "sem_limite"}, "OP-3", [], 500)["estado"] == "sem_limite", "OP-3: sem limite pela quota")
confere(V.quota_unidades({"qt_m2_un": None}, "AGEE", [], 900)["estado"] == "nao_se_aplica", "Agee: quota não se aplica")
confere(V.quota_unidades({"qt_m2_un": 40}, "OM-2", ["ADE Belvedere"], 900)["unidades"] == 1, "ADE Belvedere: uma unidade (unifamiliar)")
confere(V.quota_unidades({"qt_m2_un": 40}, "OM-2", ["ADE Sao Bento"], 900)["estado"] == "nao_verificado", "ADE São Bento sem setor: Não verificado")
confere(V.quota_unidades({"qt_m2_un": 30}, "OP-1", [], None)["unidades"] is None, "sem área do lote: sem número de unidades")

print("== casos-limite de calcular() ==")
est = {"ca_bas": 1.0, "teto_ca": {"valor": 3.5, "nome": "CA máximo"}, "tp_pct": 20.0, "to_pct": 80.0,
       "fator_b": 4, "af_exc": None, "lat_piso": None}
r = V.calcular(None, None, 360, 30)
confere(r["ok"] is False and "zoneamento" in r["motivo"], "sem zoneamento: não calcula e diz por quê")
r = V.calcular({"sem_volume": "Não identificamos a rua de frente deste lote."}, est, 360, 30)
confere(r["ok"] and r["sem_volume"] and r["potencial_bas"] == 360 and r["potencial_max"] == 1260 and "por_pd" not in r,
        "sem testada: volume Não verificado, potencial pelo CA continua (360 e 1.260 m²)")
r = V.calcular(None, est, None, 30)
confere(r["sem_volume"] and r["potencial_bas"] is None, "lote não identificado: sem área, sem m² (nunca inventa)")
mini = Polygon([(-1.5, 0), (1.5, 0), (1.5, 3), (-1.5, 3)])
geo = {"poly_d": mini, "testadas": [{"rua": "RUA A", "indices_arestas": [0]}], "af_por_rua": {"RUA A": 3.0}, "faixa_tp": None, "to_m2_max": None}
r = V.calcular(geo, dict(est, tp_pct=None, to_pct=None), 9, 30)
p = r["por_pd"]["3.0"]
confere(p["hs"] == [] and p["max"]["area"] == 0 and p["max"]["limitante"] == "inconstruivel", "lote de 3 × 3 com AF 3 m: inconstruível, 0 m²")
confere(r["tp_ok"] is False and r["to_ok"] is False, "TP/TO ausentes: a resposta marca como não verificadas")
geo = {"poly_d": lote, "testadas": testada, "af_por_rua": af, "faixa_tp": None, "to_m2_max": None}
r = V.calcular(geo, dict(est, teto_ca={"valor": None}), 360, 2.5)
p = r["por_pd"]["3.0"]
confere(p["hs"] == [] and p["bas"]["limitante"] == "teto" and p["max"] is None and p["andares_teto"] == 0,
        "teto de 2,5 m: nenhum andar de 3 m, quem limita é o teto; sem CA máximo, sem cenário máximo")
r = V.calcular(geo, est, 360, None)
p = r["por_pd"]["3.0"]
confere(len(p["hs"]) == 8 and p["parada"] == "afastamentos" and p["andares_teto"] is None and r["teto_m"] is None,
        "sem teto (Aeronáutica não verificada): para nos afastamentos, sem teto inventado")
confere(set(r["por_pd"]) == {f"{x:.1f}" for x in V.PES_DIREITOS} and len(V.PES_DIREITOS) == 20 and V.PES_DIREITOS[-1] == 4.5,
        "uma resposta traz os 20 pés-direitos (2,6 a 4,5 m)")
soma = sum(r["curva"][h - 1][0] for h in p["hs"])
confere(p["max"]["limitante"] == "afastamentos" and p["max"]["area"] == round(soma) == 1164 and p["max"]["falta_ca"] == 1260 - 1164,
        f"12 × 30 com CA 3,5 (1.260 m²): os 8 andares somam {round(soma)} m², quem limita são os afastamentos")
r = V.calcular(geo, dict(est, teto_ca={"valor": 3.0, "nome": "CA máximo"}), 360, None)
p = r["por_pd"]["3.0"]
confere(p["max"]["limitante"] == "ca" and p["max"]["area"] == 1080 and p["max"]["sobra_volume"] == 1164 - 1080,
        f"o mesmo com CA 3,0: 1.080 m² pelo CA em {p['max']['andares']} andares; sobram 84 m² de volume")
r = V.calcular(geo, est, 360, None, orcamento_s=0)
confere(r["truncado_em"] == 8 and r["por_pd"]["3.0"]["parada"] == "calculo",
        "orçamento de tempo esgotado: para no próximo afastamento novo e diz 'cálculo', sem chutar andares")

# ---------------------------------------------------------------- parte 2: lotes reais
if not (RAIZ / "data" / "geo").exists():
    print("\n(sem data/geo: parte 2 pulada)")
else:
    print("\n== lotes reais (sem rede) ==")
    sys.path.insert(0, str(RAIZ / "webapp"))
    import app as A  # noqa: E402
    A._montar_cindacta = lambda lat, lon: {"disponivel": None}       # CINDACTA "não respondeu"
    A.montar_altimetria = lambda ponto: {"ok": False}                # patrimônio "não respondeu"
    cli = A.app.test_client()

    def viab(lat, lon, teto=None):
        return cli.post("/consulta/viabilidade", json={"lat": lat, "lon": lon, "teto_m": teto})

    SAV = (-19.938447, -43.937851)
    rr = viab(*SAV, 29)
    d = rr.get_json()
    confere(rr.status_code == 200 and d["ok"], "Savassi (OP-3, 597 m²): rota responde")
    confere(d["potencial_bas"] == 597 and d["potencial_max"] == 2987, f"Savassi: 597 × 1,0 e × 5,0 = {d['potencial_bas']} e {d['potencial_max']} m²")
    p = d["por_pd"]["3.0"]
    confere(p["andares_teto"] == 9 and len(p["hs"]) == 9 and p["parada"] == "teto", "Savassi, teto 29 m ÷ 3 m: 9 andares")
    confere(all(a <= d["to_m2"] + 0.1 for a, _l, _x in d["curva"]), "nenhum andar passa da TO (80%)")
    # a mesma geometria do estudo interativo: a projeção do andar com H = h é a mancha de /consulta/estudo na altura h
    for h in (3, 9, 15, 27):
        e = cli.post("/consulta/estudo", json={"lat": SAV[0], "lon": SAV[1], "altura": h, "altura_maxima": 100}).get_json()
        confere(perto(d["curva"][h - 1][0], e["mancha_area"], 0.2) and perto(d["curva"][h - 1][1], e["lateral_m"], 0.01),
                f"H {h}: {d['curva'][h - 1][0]} m² e lateral {d['curva'][h - 1][1]} m = estudo interativo ({e['mancha_area']} m², {e['lateral_m']} m)")
    cen = p["max"]
    soma = sum(d["curva"][h - 1][0] for h in p["hs"])
    confere(cen["area"] == min(2987, round(soma)), f"Savassi: área = menor entre 2.987 (CA) e {round(soma)} (volume) = {cen['area']}")

    d0 = viab(*SAV).get_json()
    confere(d0["teto_m"] is None and d0["por_pd"]["3.0"]["andares_teto"] is None,
            "Savassi sem teto informado: não inventa teto (Aeronáutica fica Não verificado na tela)")

    ESQ = (-19.931656, -43.969709)
    d = viab(*ESQ, 45).get_json()
    confere(d["ok"] and d["potencial_max"] == round(393.45 * 5) and d["por_pd"]["3.0"]["andares_teto"] == 15,
            f"esquina (CR, 2 testadas): CA de centralidade 5,0 → {d['potencial_max']} m²; teto 45 m → 15 andares")

    from indice_cadastral import buscar_por_indice  # noqa: E402
    g = buscar_por_indice("863004A004 0034", A.EXTRAS.get("indice_cadastral"), A.EXTRAS.get("lote_ctm"))
    d = viab(g["lat"], g["lon"], 75).get_json()
    area = d["potencial_bas"]
    confere(d["ok"] and 950 <= area <= 1050 and abs(d["potencial_max"] - 2 * area) <= 1,
            f"índice 863004A004 0034 (OP-1, ~1.000 m²): básico {area} m², máximo (CA 2,0) {d['potencial_max']} m²")

    # Pampulha: altimetria da ADE (9 m) vale mesmo que a página mande teto maior
    d = viab(-19.855009, -43.965626, 40).get_json()
    confere(d["teto_m"] == 9.0 and d["por_pd"]["3.0"]["andares_teto"] == 3, "ADE Pampulha: teto de 9 m da ADE prevalece sobre o informado (40 m)")

    print("== validação e freio da rota ==")
    confere(viab(-23.55, -46.63).status_code == 400, "ponto fora de BH: 400")
    confere(viab(*SAV, 0).status_code == 400 and viab(*SAV, 999).status_code == 400 and viab(*SAV, "abc").status_code == 400,
            "teto 0, 999 ou texto: 400")
    confere(cli.post("/consulta/viabilidade", json={"lat": "x"}).status_code == 400, "lat inválida: 400")
    confere("/consulta/viabilidade" in A._TETO_POR_MIN, "rota no teto por visitante (_TETO_POR_MIN)")
    with A.app.test_request_context("/consulta/viabilidade", method="POST"):
        confere(A._e_pedido_pesado(), "rota conta como pedido pesado no porteiro")

    print("== página ==")
    html = cli.get(f"/consulta?lat={SAV[0]}&lon={SAV[1]}").get_data(as_text=True)
    confere('id="viabilidade"' in html and 'id="dados-viab"' in html and "viab.js" in html, "a ficha traz o estudo de viabilidade e o viab.js")
    confere('data-estudo-tipo="viab"' in html and 'data-estudo-tipo="sol"' in html, "seletor Viabilidade | Sol na aba Estudos")
    i = html.index('id="viabilidade"')
    trecho = html[i:html.index("</section>", i)]
    confere("Não verificado" in trecho and "Aeronáutica" in trecho, "CINDACTA sem resposta: Teto de altura = Não verificado (Aeronáutica)")
    confere("2.987" in trecho and "597" in trecho, "potenciais 597 e 2.987 m² na página")
    confere("não substitui responsável técnico" in trecho and "O que esta conta não verifica" in trecho, "aviso e lista do que não verifica")
    # quota na ficha da lei: área do terreno ÷ QT (antes era o potencial básico ÷ QT)
    hl = cli.get(f"/consulta?indice=863004A004%200034").get_data(as_text=True)
    j = hl.index('id="potencial-construtivo"')
    bloco = hl[j:hl.index("</section>", j)]
    esperado = int(area // 30)
    confere(f"≈ {esperado}" in bloco, f"A lei, potencial: unidades = {area} m² ÷ 30 = {esperado}")

print()
if falhas:
    print(f"{len(falhas)} FALHA(S)")
    sys.exit(1)
print("Tudo certo.")
