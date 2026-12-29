"""Gera webapp/static/perto/metro.json: estações da Linha 1 do metrô de BH (as 18 que ficam em BH), na ordem da linha, com tempo acumulado e frequência.

Posição das estações: camada oficial wfs_smfa_estacao_metro (PBH, já baixada). O traçado entre estações é uma linha reta entre
estações vizinhas (aproximação; o traçado real do OpenStreetMap não baixou: o servidor Overpass estava lotado em 08/12/2026).
NÃO existe horário oficial aberto do metrô. Valores usados (ver docs/ESTUDO_TRANSPORTE.md, com fontes e nível de confiança):
  - percurso completo Eldorado-Vilarinho ~46 min (Metrô BH via Diário do Comércio, 21/03/2024); distribuído pela distância entre estações
  - intervalo: 7,5 min nos picos de dia útil (6h-8h e 16h30-18h30) e 15 min fora deles (Metrô BH via O Tempo, 21/09/2026)
Uso: python -I scripts/perto/gerar_metro.py
"""
import glob, json, math
from pathlib import Path
from pyproj import Transformer

RAW = Path("C:/dados-bh-data/raw/wfs_smfa_estacao_metro")
SAIDA = Path(__file__).resolve().parents[2] / "webapp" / "static" / "perto" / "metro.json"
X0, Y0 = -44.07, -20.06
ORDEM = ["CIDADE INDUSTRIAL", "VILA OESTE", "GAMELEIRA", "CALAFATE", "CARLOS PRATES", "LAGOINHA", "CENTRAL", "SANTA EFIGENIA", "SANTA TEREZA", "HORTO",
         "SANTA INES", "JOSE CANDIDO", "MINAS SHOPPING", "SAO GABRIEL", "PRIMEIRO DE MAIO", "WALDOMIRO LOBO", "FLORAMAR", "VILARINHO"]
NOMES = {"CIDADE INDUSTRIAL": "Cidade Industrial", "VILA OESTE": "Vila Oeste", "GAMELEIRA": "Gameleira", "CALAFATE": "Calafate", "CARLOS PRATES": "Carlos Prates",
         "LAGOINHA": "Lagoinha", "CENTRAL": "Central", "SANTA EFIGENIA": "Santa Efigênia", "SANTA TEREZA": "Santa Tereza", "HORTO": "Horto", "SANTA INES": "Santa Inês",
         "JOSE CANDIDO": "José Cândido", "MINAS SHOPPING": "Minas Shopping", "SAO GABRIEL": "São Gabriel", "PRIMEIRO DE MAIO": "Primeiro de Maio",
         "WALDOMIRO LOBO": "Waldomiro Lobo", "FLORAMAR": "Floramar", "VILARINHO": "Vilarinho"}
KMH_MEDIA = 28.1 / (46 / 60)            # 28,1 km em 46 min = 36,6 km/h de média, com as paradas
tr = Transformer.from_crs(31983, 4326, always_xy=True)
pos = {}
for f in glob.glob(str(RAW / "pagina_*.json")):
    for ft in json.load(open(f, encoding="utf-8"))["features"]:
        n = " ".join(str(ft["properties"]["NOME"]).split())
        if n in ORDEM: pos[n] = tr.transform(*ft["geometry"]["coordinates"])
faltam = [n for n in ORDEM if n not in pos]; assert not faltam, faltam
dist = lambda a, b: math.hypot((a[0] - b[0]) * 111320 * math.cos(math.radians(-19.9)), (a[1] - b[1]) * 110540)
acum, d = [0.0], 0.0
for a, b in zip(ORDEM, ORDEM[1:]): d += dist(pos[a], pos[b]); acum.append(d)
minutos = [round(m / (KMH_MEDIA * 1000 / 60), 1) for m in acum]          # minutos desde Cidade Industrial
print("extensão entre as 18 estações em BH:", round(d / 1000, 1), "km | tempo modelado:", minutos[-1], "min")
c, v = ORDEM.index("CENTRAL"), len(ORDEM) - 1
print("modelo Central->Vilarinho:", round(minutos[v] - minutos[c], 1), "min (Agência Minas 2023 mediu 25,5 min)")
out = {"x0": X0, "y0": Y0, "fonte": "Posição: Prefeitura de BH (BHMap). Tempos: modelo a partir de ~46 min de ponta a ponta reportados pelo Metrô BH (não é tabela oficial).",
       "est": [{"n": NOMES[n], "x": round((pos[n][0] - X0) * 1e5), "y": round((pos[n][1] - Y0) * 1e5), "t": minutos[i]} for i, n in enumerate(ORDEM)],
       "pico_min": 7.5, "fora_min": 15, "janela_pico": "6h-8h e 16h30-18h30 (dias úteis)", "operacao": "5h15-23h"}
SAIDA.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
