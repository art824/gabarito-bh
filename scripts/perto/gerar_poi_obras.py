"""Gera webapp/static/perto/obras.json: projetos de edificação aprovados pela Prefeitura de BH desde 2021.

Entrada: obras.geojson já tratado (projeto_edificacao_licenciado, pontos em WGS84).
Uso: python -I scripts/perto/gerar_poi_obras.py caminho/para/obras.geojson

Só campos do imóvel e da obra. Nenhum nome de proprietário, requerente ou responsável.
"""
import json, sys
from pathlib import Path

SAIDA = Path(__file__).resolve().parents[2] / "webapp" / "static" / "perto" / "obras.json"
X0, Y0 = -44.07, -20.06
ESTADOS = ["", "Sem início informado", "Em obra", "Concluída", "Parcialmente concluída"]

if len(sys.argv) != 2:
    sys.exit(__doc__)
col = {k: [] for k in ("x", "y", "a", "m", "u", "q", "s", "e")}
for f in json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))["features"]:
    p = f["properties"]
    if p["ano"] < 2021:
        continue
    e = p.get("estado")
    for k, v in (("x", round((p["lon"] - X0) * 1e5)), ("y", round((p["lat"] - Y0) * 1e5)), ("a", p["ano"]), ("m", p["mes"]),
                 ("u", p.get("unid") or 0), ("q", p.get("area") or 0), ("s", ESTADOS.index(e) if e in ESTADOS else 0),
                 ("e", p.get("end") or "")):
        col[k].append(v)
ate = max(a * 100 + m for a, m in zip(col["a"], col["m"]))
out = {"x0": X0, "y0": Y0, "estados": ESTADOS, "ate": f"{ate % 100:02d}/{ate // 100}", **col}
SAIDA.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(len(col["x"]), "obras até", out["ate"], "|", round(SAIDA.stat().st_size / 1e3), "kB")
