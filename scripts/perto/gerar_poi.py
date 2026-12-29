"""Gera webapp/static/perto/poi.json (aba "Por perto" da ficha) a partir das camadas WFS da Prefeitura de BH
(BHMap / IDE-BHGeo, EPSG:31983) já baixadas em disco (uma pasta wfs_* por camada, com pagina_*.json).

Uso: python -I scripts/perto/gerar_poi.py [pasta_raw]     (padrão: C:/dados-bh-data/raw)

Não entram: residências terapêuticas (são moradias de pacientes), parques fechados ao público, quadras
inativas, ensino superior (a camada é um cadastro de atividade econômica, não de equipamentos) e transporte.
"""
import json, sys
from pathlib import Path
import shapely
from shapely.geometry import shape
from pyproj import Transformer

RAW = Path(sys.argv[1] if len(sys.argv) > 1 else "C:/dados-bh-data/raw")
SAIDA = Path(__file__).resolve().parents[2] / "webapp" / "static" / "perto" / "poi.json"
tr = Transformer.from_crs(31983, 4326, always_xy=True)
X0, Y0 = -44.07, -20.06
CATS = ["escola", "saude", "praca", "cultura", "esporte", "social", "mercado"]
MINUSC = {"Da", "De", "Do", "Das", "Dos", "E", "Em", "Na", "No"}
SIGLAS = {"Emei", "Upa", "Ufmg", "Cefet", "Puc", "Senai", "Sesi", "Sesc", "Bh", "Mg", "Cras", "Creas", "Cersam",
          "Crepcd", "Coltec", "Umei", "Ii", "Iii", "Iv", "Vi", "Vii", "Viii", "Ix", "Xi", "Xii", "Xiii", "Xv"}

# (categoria, pasta, campo do nome, tipo mostrado, filtro)
FONTES = [
    ("escola", "wfs_escolas_municipais_educacao_infantil", "NOME", "Municipal, educação infantil", None),
    ("escola", "wfs_escolas_municipais_ensino_fundamental", "NOME", "Municipal, ensino fundamental", None),
    ("escola", "wfs_escolas_estaduais", "NOME", "Estadual", None),
    ("escola", "wfs_escolas_federais", "NOME", "Federal", None),
    ("escola", "wfs_escolas_particulares", "NOME", "Particular (inclui creches e cursos)", None),
    ("saude", "wfs_centro_saude", "NOME", "Centro de saúde (posto)", None),
    ("saude", "wfs_unidade_pronto_atendimento", "NOME", "Pronto atendimento (UPA)", None),
    ("saude", "wfs_hospitais", "NOME", "Hospital ou clínica (público ou particular)", None),
    ("saude", "wfs_saude_mental", "NOME", "Saúde mental", lambda p: p.get("SIGLA_CATEGORIA") != "SRT"),
    ("praca", "wfs_praca", "NOME_LOGRADOURO", "Praça", None),
    ("praca", "wfs_parques_municipais", "NOME_UNIDADE_FPMZB", "Parque municipal",
     lambda p: str(p.get("IND_ABERTO_PUBLICO", "")).upper() == "SIM"),
    ("praca", "wfs_parque_lagoa_pampulha", "NOME_UNIDADE_FPMZB", "Parque municipal",
     lambda p: str(p.get("IND_ABERTO_PUBLICO", "")).upper() == "SIM"),
    ("cultura", "wfs_equipamentos_culturais", "NOME", None, None),
    ("esporte", "wfs_quadra_esportiva", "NOME", None, lambda p: p.get("STATUS") == "ATIVO"),
    ("esporte", "wfs_equip_esportivo_especializado", "NOME", None, lambda p: p.get("STATUS") == "ATIVO"),
    ("social", "wfs_equipamento_cras", "NOME_ENTIDADE", "CRAS (assistência social)", None),
    ("social", "wfs_equipamento_creas", "NOME_ENTIDADE", "CREAS (assistência social especializada)", None),
    ("mercado", "wfs_mercado_municipal", "NOME_EQUIPAMENTO", "Mercado ou feira coberta", None),
]


def bonito(t):
    if t is None or str(t).strip() in ("", "None"):
        return ""
    cru = " ".join(str(t).split())
    w = cru.title().split()
    w = [x.upper() if x.strip("()-") in SIGLAS else x.lower() if (k and x in MINUSC) else x for k, x in enumerate(w)]
    return " ".join(w)


def contorno(g):
    """Pontos na borda de praças e parques (a cada ~60 m), para a distância ser até a beirada e não até o meio."""
    if g.geom_type not in ("Polygon", "MultiPolygon") or g.area < 2500:
        return []
    b = shapely.segmentize(g.simplify(6).boundary, 60)
    return [tr.transform(x, y) for x, y in shapely.get_coordinates(b)]


col = {"c": [], "t": [], "x": [], "y": [], "n": []}
tipos, bordas, cont = [], {}, {}
q = lambda lon, lat: (round((lon - X0) * 1e5), round((lat - Y0) * 1e5))
for cat, pasta, campo, tipo, filtro in FONTES:
    arquivos = sorted((RAW / pasta).glob("pagina_*.json"))
    if not arquivos:
        sys.exit(f"camada ausente: {pasta}")
    for f in arquivos:
        for ft in json.loads(f.read_text(encoding="utf-8"))["features"]:
            p = ft["properties"]
            if not ft.get("geometry") or (filtro and not filtro(p)):
                continue
            g = shape(ft["geometry"])
            pt = g if g.geom_type == "Point" else shapely.point_on_surface(g)
            lon, lat = tr.transform(pt.x, pt.y)
            nome = bonito(p.get(campo))
            if len(str(p.get(campo) or "")) == 40:        # a camada corta o nome em 40 letras
                nome += "…"
            if pasta == "wfs_praca" and nome:
                nome = "Praça " + nome
            tp = tipo or bonito(p.get("TIPO")).capitalize()
            if pasta == "wfs_centro_saude" and str(p.get("CATEGORIA", "")).startswith("ANEXO"):
                tp = "Anexo de centro de saúde"
            if tp not in tipos:
                tipos.append(tp)
            x, y = q(lon, lat)
            i = len(col["c"])
            for k, v in zip("ctxyn", (CATS.index(cat), tipos.index(tp), x, y, nome)):
                col[k].append(v)
            borda = contorno(g)
            if borda:
                flat, ant = [], (x, y)
                for lo, la in borda:                      # diferenças em relação ao ponto anterior: arquivo menor
                    cur = q(lo, la)
                    flat += [cur[0] - ant[0], cur[1] - ant[1]]
                    ant = cur
                bordas[i] = flat
            cont[cat] = cont.get(cat, 0) + 1

out = {"x0": X0, "y0": Y0, "cats": CATS, "tipos": tipos, "baixado": "novembro de 2026",
       "fonte": "BHMap/IDE-BHGeo, Prefeitura de Belo Horizonte (CC BY)", **col, "bordas": bordas}
SAIDA.parent.mkdir(parents=True, exist_ok=True)
SAIDA.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(cont, "|", round(SAIDA.stat().st_size / 1e3), "kB")
