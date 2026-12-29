"""Gera os dados de TRANSPORTE PÚBLICO do site (webapp/static/perto/transporte.json) a partir do GTFS oficial da PBH/BHTRANS.

Fonte: https://dados.pbh.gov.br/dataset/gtfs (licença CC-BY; citar "Prefeitura de Belo Horizonte / BHTRANS").
Arquivo baixado: C:/dados-bh-data/raw/transporte/GTFSBHTRANS.zip (baixar de novo: https://s3.amazonaws.com/mobilibus-uploads/gtfs/GTFSBHTRANS.zip).
O feed é regenerado todo dia; vigência lida do próprio arquivo (feed_info.txt: até 30/12/2030 em 08/12/2026). Reprocessar a cada ~3 meses.

O que sai (tudo para um dia útil):
  rotas      número, nome, cor da linha
  paradas    posição e quantos ônibus por hora passam (pico da manhã 6h-9h e meio do dia 10h-15h)
  padroes    cada itinerário (rota + sentido + sequência de paradas) com o tempo acumulado até cada parada e a frequência
  tracado    traçado de cada rota/sentido (o mais usado), simplificado a ~12 m
Metrô: não está no GTFS da PBH (ver docs/ESTUDO_TRANSPORTE.md); os dados do metrô entram em outro arquivo.
Uso: python -I scripts/perto/gerar_transporte.py
"""
import csv, io, json, math, statistics, zipfile
from collections import Counter, defaultdict
from pathlib import Path

ZIP = Path("C:/dados-bh-data/raw/transporte/GTFSBHTRANS.zip")
SAIDA = Path(__file__).resolve().parents[2] / "webapp" / "static" / "perto" / "transporte.json"
X0, Y0 = -44.07, -20.06
PICO, MEIO = (6 * 3600, 9 * 3600), (10 * 3600, 15 * 3600)
BBOX = (-44.10, -20.08, -43.84, -19.74)         # só o que cai em BH e arredores imediatos

z = zipfile.ZipFile(ZIP)
tabela = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n), encoding="utf-8-sig"))
seg = lambda hms: int(hms[:2]) * 3600 + int(hms[3:5]) * 60 + int(hms[6:8])

# vigência do feed
fi = next(tabela("feed_info.txt")); print("feed válido de", fi["feed_start_date"], "a", fi["feed_end_date"], "| versão", fi["feed_version"])

# dias úteis: serviços que rodam de segunda a sexta (convencional e suplementar)
uteis = {c["service_id"] for c in tabela("calendar.txt") if all(c[d] == "1" for d in ("monday", "tuesday", "wednesday", "thursday", "friday")) and c["end_date"] >= "20260101"}
print("serviços de dia útil:", uteis)
rotas = {r["route_id"]: r for r in tabela("routes.txt")}
viagens = {}
for t in tabela("trips.txt"):
    if t["service_id"] in uteis: viagens[t["trip_id"]] = (t["route_id"], t["direction_id"], t["shape_id"])
print("viagens de dia útil:", len(viagens))

# horários (arquivo de ~500 MB: lê linha a linha e guarda só o que é de dia útil)
por_viagem = defaultdict(list)
with io.TextIOWrapper(z.open("stop_times.txt"), encoding="utf-8-sig") as f:
    f.readline()
    for ln in f:
        c = ln.rstrip("\n").split(",")
        if c[0] in viagens and c[1]: por_viagem[c[0]].append((int(c[4]), c[3], seg(c[1]), seg(c[2] or c[1])))
print("viagens com horários:", len(por_viagem))

paradas_gtfs = {s["stop_id"]: (float(s["stop_lon"]), float(s["stop_lat"])) for s in tabela("stops.txt") if s["stop_lat"] and s["stop_lon"]}

# padrões: mesma rota + sentido + mesma sequência de paradas
padroes = defaultdict(lambda: {"ini": [], "tempos": [], "shapes": Counter()})
freq_pico, freq_meio = Counter(), Counter()
for tid, linhas in por_viagem.items():
    linhas.sort(); rid, d, sh = viagens[tid]
    seq = tuple(l[1] for l in linhas)
    if len(seq) < 2: continue
    p = padroes[(rid, d, seq)]; t0 = linhas[0][3]
    p["ini"].append(t0); p["tempos"].append([l[2] - t0 for l in linhas]); p["shapes"][sh] += 1
    for _, sid, arr, dep in linhas[:-1]:                       # frequência por parada: saídas por hora
        if PICO[0] <= dep < PICO[1]: freq_pico[sid] += 1
        if MEIO[0] <= dep < MEIO[1]: freq_meio[sid] += 1

usadas = sorted({s for (_, _, seq) in padroes for s in seq if s in paradas_gtfs and BBOX[0] <= paradas_gtfs[s][0] <= BBOX[2] and BBOX[1] <= paradas_gtfs[s][1] <= BBOX[3]})
idx_parada = {s: i for i, s in enumerate(usadas)}
rota_ids = sorted({k[0] for k in padroes}, key=lambda r: (rotas[r]["route_short_name"], r)); idx_rota = {r: i for i, r in enumerate(rota_ids)}

out_p = []
for (rid, d, seq), p in padroes.items():
    if any(s not in idx_parada for s in seq): continue          # itinerário que sai de BH: fora desta versão
    n = len(p["ini"]); off = [round(statistics.median(t[k] for t in p["tempos"]) / 6) for k in range(len(seq))]   # décimos de minuto
    fp = sum(1 for t in p["ini"] if PICO[0] <= t < PICO[1]) / 3; fo = sum(1 for t in p["ini"] if MEIO[0] <= t < MEIO[1]) / 5
    out_p.append({"r": idx_rota[rid], "d": int(d), "s": [idx_parada[s] for s in seq], "t": off, "fp": round(fp * 10), "fo": round(fo * 10), "n": n})
print("padrões:", len(out_p), "| paradas:", len(usadas), "| rotas:", len(rota_ids))


def rdp(pts, tol):                                                # simplifica o traçado (Douglas-Peucker), tol em metros
    if len(pts) < 3: return pts
    k = math.cos(math.radians(-19.9)); m = lambda p: (p[0] * 111320 * k, p[1] * 110540)
    def dist(p, a, b):
        (px, py), (ax, ay), (bx, by) = m(p), m(a), m(b); dx, dy = bx - ax, by - ay; L = dx * dx + dy * dy
        t = 0 if not L else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L)); return math.hypot(px - ax - t * dx, py - ay - t * dy)
    pilha, manter = [(0, len(pts) - 1)], {0, len(pts) - 1}
    while pilha:
        i, j = pilha.pop(); mx, im = 0, None
        for q in range(i + 1, j):
            dd = dist(pts[q], pts[i], pts[j])
            if dd > mx: mx, im = dd, q
        if im is not None and mx > tol: manter.add(im); pilha += [(i, im), (im, j)]
    return [pts[q] for q in sorted(manter)]


# traçado: o shape mais usado de cada rota/sentido
mais_usado = {}
for (rid, d, seq), p in padroes.items():
    c = mais_usado.setdefault((rid, d), Counter()); c.update(p["shapes"])
precisa = {c.most_common(1)[0][0] for c in mais_usado.values()}
pts_shape = defaultdict(list)
for s in tabela("shapes.txt"):
    if s["shape_id"] in precisa: pts_shape[s["shape_id"]].append((int(s["shape_pt_sequence"]), float(s["shape_pt_lon"]), float(s["shape_pt_lat"])))
tracado = {}
for (rid, d), c in mais_usado.items():
    sh = c.most_common(1)[0][0]; pts = [(x, y) for _, x, y in sorted(pts_shape[sh])]
    if len(pts) < 2: continue
    pts = rdp(pts, 12); flat = []
    for x, y in pts: flat += [round((x - X0) * 1e5), round((y - Y0) * 1e5)]
    tracado.setdefault(idx_rota[rid], []).append(flat)

HUBS = [{"n": "Estação Barreiro", "lon": -44.02016, "lat": -19.97356, "k": "regional"}, {"n": "Estação Diamante", "lon": -44.02401, "lat": -19.9943, "k": "regional"}, {"n": "Estação Pampulha", "lon": -43.96798, "lat": -19.84238, "k": "regional"}, {"n": "Estação São Gabriel", "lon": -43.92644, "lat": -19.86327, "k": "regional"}, {"n": "Estação Venda Nova", "lon": -43.96981, "lat": -19.80951, "k": "regional"}, {"n": "Estação Vilarinho", "lon": -43.94724, "lat": -19.82096, "k": "regional"}, {"n": "Centro (Praça Sete)", "lon": -43.93865, "lat": -19.91915, "k": "centro"}, {"n": "Savassi", "lon": -43.9386, "lat": -19.9393, "k": "centro"}]   # destinos: centro e estações-polo (posição das estações: camada oficial wfs_estacao_onibus)
saida = {
    "hubs": HUBS, "x0": X0, "y0": Y0, "feed": {"versao": fi["feed_version"], "ate": fi["feed_end_date"]},
    "fonte": "Prefeitura de Belo Horizonte / BHTRANS (GTFS, CC-BY)", "janelas": {"pico": "6h-9h", "meio": "10h-15h"},
    "rotas": [{"n": rotas[r]["route_short_name"], "l": rotas[r]["route_long_name"], "c": rotas[r]["route_color"] or "012841", "a": 1 if rotas[r]["agency_id"] == "39102" else 0} for r in rota_ids],
    "px": [round((paradas_gtfs[s][0] - X0) * 1e5) for s in usadas], "py": [round((paradas_gtfs[s][1] - Y0) * 1e5) for s in usadas],
    "pf": [round(freq_pico[s] / 3 * 10) for s in usadas], "pm": [round(freq_meio[s] / 5 * 10) for s in usadas],
    "padroes": out_p, "tracado": {str(k): v for k, v in tracado.items()},
}
SAIDA.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("gravado", SAIDA, round(SAIDA.stat().st_size / 1e6, 2), "MB")
