"""Gera webapp/static/perto/osm.json (supermercados, academias e bares da aba "Por perto") a partir do
OpenStreetMap, por uma única consulta à Overpass API. Licença ODbL, © colaboradores do OpenStreetMap.
A Prefeitura não tem essas categorias. O OSM é colaborativo: pode faltar lugar ou ter lugar fechado.

Uso: python -I scripts/perto/gerar_osm.py
"""
import json, time, urllib.parse, urllib.request
from pathlib import Path

SAIDA = Path(__file__).resolve().parents[2] / "webapp" / "static" / "perto" / "osm.json"
X0, Y0 = -44.07, -20.06
BBOX = "-20.07,-44.08,-19.76,-43.84"
CONSULTA = f"""[out:json][timeout:40];
(nwr["shop"="supermarket"]({BBOX});
 nwr["leisure"="fitness_centre"]({BBOX});
 nwr["amenity"~"^(bar|pub)$"]({BBOX}););
out center tags;"""
CATS = ["super", "academia", "bar"]
TIPOS = ["Supermercado", "Academia", "Bar"]

req = urllib.request.Request("https://overpass-api.de/api/interpreter",
                             data=urllib.parse.urlencode({"data": CONSULTA}).encode(),
                             headers={"User-Agent": "gerador-de-dados-estaticos/1.0"})
with urllib.request.urlopen(req, timeout=50) as r:
    resp = json.load(r)
if resp.get("remark"):
    raise SystemExit("resposta incompleta: " + resp["remark"])

col = {"c": [], "t": [], "x": [], "y": [], "n": []}
for e in resp["elements"]:
    t = e.get("tags", {})
    p = e if "lat" in e else e.get("center")
    if not p:
        continue
    k = 0 if t.get("shop") == "supermarket" else 1 if t.get("leisure") == "fitness_centre" else 2
    col["c"].append(k); col["t"].append(k)
    col["x"].append(round((p["lon"] - X0) * 1e5)); col["y"].append(round((p["lat"] - Y0) * 1e5))
    col["n"].append(" ".join(t.get("name", "").split()))
base = resp.get("osm3s", {}).get("timestamp_osm_base") or time.strftime("%Y-%m-%d")
SAIDA.write_text(json.dumps({"x0": X0, "y0": Y0, "cats": CATS, "tipos": TIPOS,
                             "baixado": "/".join(base[:10].split("-")[::-1]), **col},
                            ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(len(col["c"]), {c: col["c"].count(i) for i, c in enumerate(CATS)}, SAIDA.stat().st_size)
