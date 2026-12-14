# -*- coding: utf-8 -*-
"""Testa a escolha da rua de frente com geometria inventada (não precisa de data/geo):
    python tests/frente_estimada.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "engine"))

import geopandas as gpd
from shapely.geometry import LineString, Polygon

from consulta import calcular_testadas


def vias(*itens):
    return gpd.GeoDataFrame([{"TP_LOG": "RUA", "NO_LOG": n, "CLASSIFICA": "LOCAL", "DESCRICAO_": "",
                              "geometry": LineString(c)} for n, c in itens], geometry="geometry")


LOTE = Polygon([(0, 0), (12, 0), (12, 30), (0, 30)])  # anti-horário, frente em y=0


def ruas(*itens, lote=LOTE):
    return [(t["rua"], t["comprimento_m"], bool(t.get("estimada")))
            for t in calcular_testadas(lote, vias(*itens))["testadas"]]


casos = {
    "rua próxima: igual a antes": (ruas(("A", [(-50, -8), (60, -8)])), [("RUA A", 12.0, False)]),
    "avenida larga a 22 m": (ruas(("B", [(-50, -22), (60, -22)])), [("RUA B", 12.0, True)]),
    "longe demais (50 m)": (ruas(("C", [(-50, -50), (60, -50)])), []),
    "rua perpendicular a 22 m não vira frente do lado comprido errado":
        (ruas(("D", [(34, -80), (34, 90)])), [("RUA D", 30.0, True)]),
    "duas ruas longes: fica só a mais próxima":
        (ruas(("E", [(-50, -20), (60, -20)]), ("F", [(-50, 60), (60, 60)])), [("RUA E", 12.0, True)]),
    "sem rua nenhuma": (ruas(("G", [(500, 500), (600, 500)])), []),
}
falhas = 0
for nome, (obtido, esperado) in casos.items():
    ok = obtido == esperado
    falhas += not ok
    print("OK " if ok else "ERRO", nome, "" if ok else f"-> {obtido}")
sys.exit(1 if falhas else 0)
