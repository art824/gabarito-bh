"""Dados da maquete da home (webapp/static/home/maquete.js):
  perto3d.bin   o bairro do lote de amostra, prédio a prédio ("O que tem por perto")
  cidade3d.bin  os quarteirões e os prédios maiores de BH em volta dos trajetos ("Como se sai daqui?")

Prédios reais (data/predios, os mesmos pedaços do mapa da ficha) num raio em volta do lote de
amostra, o contorno do lote (/consulta/mapa do servidor local) e os lugares de perto/poi.json.
Quarteirões: união dos lotes do CTM (data/busca/c). Trajetos: scripts/home/transporte3d_rotas.js.
Rodar na raiz do repo, com o site no ar:  python scripts/home/perto3d_gerar.py [perto|cidade]

Formato: uint32 (tamanho do cabeçalho), cabeçalho JSON (com "nq", nº de quarteirões), os quarteirões
  (em cidade3d.bin, antes de tudo a grade "relevo", 1 byte por ponto, e antes de cada quarteirão: uint8 altura média construída, 0,25 m)
  uint16 nº de pontos, int16 x, int16 y ("uq" metros) e pares int8 de diferença
e os prédios. Em cidade3d.bin cada prédio é uma caixa: int16 x, int16 y (m), uint8 meia largura e
meio comprimento (0,5 m), uint8 ângulo (180/256 graus), uint8 altura (m). Em perto3d.bin:
  uint8 nº de pontos, uint8 altura (0,5 m), uint8 marca (0 comum, 1..n lugar, 255 lote),
  int16 x, int16 y do 1º ponto (0,5 m; y para o norte) e pares int8 de diferença.
"""
import gzip
import json
import math
import struct
import subprocess
import sys
import urllib.request
from pathlib import Path

import numpy as np
import shapely
from pyproj import Transformer

RAIZ = Path(__file__).resolve().parents[2]
LAT, LON = -19.912598, -43.925304
KX, KY = 111320 * math.cos(math.radians(LAT)), 110540
CONT = np.dtype("<i2")
RAIO, Z = 2300, 14
PERTO, FOCO = 1000, 1000   # entram os prédios em volta do lote e os do caminho até o posto


def var(b, i):
    s = r = 0
    while True:
        c = b[i]
        i += 1
        r |= (c & 127) << s
        s += 7
        if c < 128:
            return r, i


def campos(b):
    i = 0
    while i < len(b):
        k, i = var(b, i)
        f, w = k >> 3, k & 7
        if w == 0:
            v, i = var(b, i)
        elif w == 2:
            n, i = var(b, i)
            v = b[i:i + n]
            i += n
        else:
            n = 8 if w == 1 else 4
            v = b[i:i + n]
            i += n
        yield f, v


def valor(b):
    for f, v in campos(b):
        if f == 2:
            return struct.unpack("<f", v)[0]
        if f == 3:
            return struct.unpack("<d", v)[0]
        if f == 6:
            return (v >> 1) ^ -(v & 1)
        return v


def varints(b):
    i = 0
    while i < len(b):
        v, i = var(b, i)
        yield v


def aneis(geo):
    """Anéis externos (área positiva nas coordenadas do pedaço)."""
    it = iter(varints(geo))
    x = y = 0
    anel = []
    for c in it:
        op, n = c & 7, c >> 3
        if op == 7:
            a = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(anel, anel[1:] + anel[:1]))
            if a > 0:
                yield anel
            continue
        for _ in range(n):
            dx, dy = next(it), next(it)
            x += (dx >> 1) ^ -(dx & 1)
            y += (dy >> 1) ^ -(dy & 1)
            if op == 1:
                anel = [(x, y)]
            else:
                anel.append((x, y))


def tile(lon, lat):
    n = 2 ** Z
    return ((lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)


def lotes(caixa):
    """Contornos dos lotes do CTM com o centro dentro da caixa (metros locais)."""
    t = Transformer.from_crs(4674, 31983, always_xy=True)
    volta = Transformer.from_crs(31983, 4674, always_xy=True)
    cx, cy = zip(*[t.transform(LON + x / KX, LAT + y / KY) for x in caixa[::2] for y in caixa[1::2]])
    partes, donos, k = [], [], 0
    for e in range(int(min(cx) // 1000), int(max(cx) // 1000) + 1):
        for n in range(int(min(cy) // 1000), int(max(cy) // 1000) + 1):
            arq = RAIZ / "data" / "busca" / "c" / f"{e}_{n}.bin.gz"
            if not arq.is_file():
                continue
            b = gzip.decompress(arq.read_bytes())
            total, i = struct.unpack_from("<I", b)[0], 4
            for _ in range(total):
                aneis_n = struct.unpack_from("<H", b, i + 4)[0]
                i += 6
                for _ in range(aneis_n):
                    m = struct.unpack_from("<H", b, i)[0]
                    i += 2
                    pts = np.frombuffer(b, CONT, m * 2, i).reshape(-1, 2).astype(float) / 10 + (e * 1000, n * 1000)
                    i += m * 2 * CONT.itemsize
                    if m >= 3:
                        partes.append(np.vstack([pts, pts[:1]]))
                        donos.append(np.full(m + 1, k))
                        k += 1
    xy = np.vstack(partes)
    lo, la = volta.transform(xy[:, 0], xy[:, 1])
    xy = np.column_stack([(lo - LON) * KX, (la - LAT) * KY])
    P = shapely.polygons(shapely.linearrings(xy, indices=np.concatenate(donos)))
    P = shapely.make_valid(P)
    c = shapely.centroid(P)
    x, y = shapely.get_x(c), shapely.get_y(c)
    return P[(x > caixa[0]) & (x < caixa[2]) & (y > caixa[1]) & (y < caixa[3])]


def quarteiroes(P, junta=1.2, tol=0.8, menor=150):
    """União dos lotes, com os vãos pequenos fechados: sobra a rua."""
    U = shapely.buffer(shapely.union_all(shapely.buffer(P, junta, join_style="mitre")), -junta, join_style="mitre")
    G = shapely.simplify(shapely.get_parts(U), tol)
    G = G[(shapely.get_type_id(G) == 3) & (shapely.area(G) > menor)]
    return [list(g.exterior.coords)[:-1] for g in G]   # os miolos vazios (raros) ficam cheios


def grava_quarteiroes(Q, uq, alturas=None):
    corpo, n = bytearray(), 0
    for i, q in enumerate(Q):
        seq = passos([(round(x / uq), round(y / uq)) for x, y in q])
        if len(seq) < 3:
            continue
        if alturas is not None:
            corpo += struct.pack("<B", min(255, round(alturas[i] * 4)))
        corpo += struct.pack("<Hhh", len(seq), *seq[0])
        for a, b in zip(seq, seq[1:]):
            corpo += struct.pack("<bb", b[0] - a[0], b[1] - a[1])
        n += 1
    return corpo, n


def passos(pts):
    """Tira ponto repetido e parte em pedaços o lado maior que o int8 alcança."""
    pts = [p for p, q in zip(pts, pts[-1:] + pts[:-1]) if p != q]
    if not pts:
        return []
    seq = [pts[0]]
    for alvo in pts[1:]:
        a = seq[-1]
        k = max(1, math.ceil(max(abs(alvo[0] - a[0]), abs(alvo[1] - a[1])) / 127))
        seq += [(round(a[0] + (alvo[0] - a[0]) * t / k), round(a[1] + (alvo[1] - a[1]) * t / k)) for t in range(1, k + 1)]
    return seq


def arquivo(nome, cab, corpo):
    c = json.dumps(cab, ensure_ascii=False, separators=(",", ":")).encode()
    saida = RAIZ / "webapp/static/home" / nome
    saida.write_bytes(struct.pack("<I", len(c)) + c + corpo)
    print(nome, round(saida.stat().st_size / 1024), "KB; gzip", round(len(gzip.compress(saida.read_bytes())) / 1024))


def predios(caixa=(-RAIO, -RAIO, RAIO, RAIO)):
    n = 2 ** Z
    x0, y0 = tile(LON + caixa[0] / KX, LAT + caixa[3] / KY)
    x1, y1 = tile(LON + caixa[2] / KX, LAT + caixa[1] / KY)
    for tx in range(int(x0), int(x1) + 1):
        for ty in range(int(y0), int(y1) + 1):
            arq = RAIZ / "data" / "predios" / str(Z) / str(tx) / f"{ty}.pbf.gz"
            if not arq.is_file():
                continue
            for _, camada in campos(gzip.decompress(arq.read_bytes())):
                chaves, valores, feicoes, ext = [], [], [], 4096
                for f, v in campos(camada):
                    if f == 3:
                        chaves.append(v.decode())
                    elif f == 4:
                        valores.append(valor(v))
                    elif f == 2:
                        feicoes.append(v)
                    elif f == 5:
                        ext = v
                for feicao in feicoes:
                    d = dict(campos(feicao))
                    tags = list(varints(d.get(2, b"")))
                    pr = {chaves[a]: valores[b] for a, b in zip(tags[::2], tags[1::2])}
                    for anel in aneis(d[4]):
                        cx = sum(p[0] for p in anel) / len(anel)
                        cy = sum(p[1] for p in anel) / len(anel)
                        if not (0 <= cx < ext and 0 <= cy < ext):
                            continue  # a sobra da borda repete no pedaço vizinho
                        pts = []
                        for px, py in anel:
                            lo = (tx + px / ext) / n * 360 - 180
                            la = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (ty + py / ext) / n))))
                            pts.append(((lo - LON) * KX, (la - LAT) * KY))
                        yield pts, float(pr.get("h", 6)), d.get(1)


def area(p):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1]))) / 2


def dentro(q, p):
    x, y = q
    r = False
    for a, b in zip(p, p[1:] + p[:1]):
        if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]:
            r = not r
    return r


def centro(p):
    return sum(a[0] for a in p) / len(p), sum(a[1] for a in p) / len(p)


def simplifica(p, tol=0.9):
    p = list(p)
    while len(p) > 4:
        def desvio(i):
            a, b, c = p[i - 1], p[i], p[(i + 1) % len(p)]
            L = math.hypot(c[0] - a[0], c[1] - a[1]) or 1
            return abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / L
        d, i = min((desvio(i), i) for i in range(len(p)))
        if d > tol:
            break
        del p[i]
    return p


def lugares():
    """O mais perto de cada tipo, pela mesma conta da ficha (linha reta x 1,25 a 80 m/min). O de saúde
    é o posto (centro de saúde), como diz o título da faixa; o nome vem do dado."""
    P = json.loads((RAIZ / "webapp/static/perto/poi.json").read_text(encoding="utf-8"))
    todos = []
    for k in range(len(P["c"])):
        x = (P["x0"] + P["x"][k] / 1e5 - LON) * KX
        y = (P["y0"] + P["y"][k] / 1e5 - LAT) * KY
        todos.append((math.hypot(x, y), P["cats"][P["c"][k]], P["tipos"][P["t"][k]], x, y, P["n"][k]))
    todos.sort()
    # nomes com acento para o que a base grafa sem
    acentos = {"Esc Logosofica Raumsol": "Escola Logosófica", "Praça Comendador Negrao de Lima": "Praça Comendador Negrão de Lima", "Centro de Saude Horto": "Centro de Saúde Horto"}
    mais = lambda cond: next(t for t in todos if cond(t))
    saida = []
    for k, rotulo, cond in [
        ("escola", "Escola", lambda t: t[1] == "escola"),
        ("praca", "Praça", lambda t: t[1] == "praca"),
        ("saude", "Posto de saúde", lambda t: t[2].startswith("Centro de saúde")),
    ]:
        d, _, _, x, y, nome = mais(cond)
        saida.append({"k": k, "t": rotulo, "nome": acentos.get(nome, nome), "x": round(x), "y": round(y),
                      "min": max(1, math.ceil(d * 1.25 / 80))})
    return saida


def perto():
    url = f"http://localhost:5077/consulta/mapa?lat={LAT}&lon={LON}"
    mapa = json.load(urllib.request.urlopen(url, timeout=60))
    lote = next(f for f in mapa["features"] if f["properties"]["papel"] == "lote")
    cod = lote["properties"]["cod"]
    anel_lote = [((lo - LON) * KX, (la - LAT) * KY) for lo, la in lote["geometry"]["coordinates"][0][:-1]]

    lug = lugares()
    meio = (lug[2]["x"] / 2, lug[2]["y"] / 2)
    todos = [(p, h, i) for p, h, i in predios()
             if area(p) > 28 and (math.hypot(*centro(p)) < PERTO or math.dist(centro(p), meio) < FOCO)]
    P = lotes((-1500, -1500, 2700, 1500))
    Q = [q for q in quarteiroes(P) if math.hypot(*centro(q)) < PERTO + 150 or math.dist(centro(q), meio) < FOCO + 150]
    marca = {}
    for n, L in enumerate(lug, 1):
        q = shapely.Point(L["x"], L["y"])
        if L["k"] == "praca":   # praça é chão aberto: o vão entre os quarteirões em volta do ponto
            cheio = shapely.union_all([shapely.buffer(shapely.Polygon(r), 7) for r in Q if math.dist(centro(r), (L["x"], L["y"])) < 400])
            vao = shapely.get_parts(shapely.difference(shapely.buffer(q, 42), cheio))
            g = min(vao, key=lambda v: v.distance(q)).buffer(-4).buffer(4).simplify(1)
            g = max(shapely.get_parts(g), key=lambda v: v.area)
            L["chao"] = [[round(x, 1), round(y, 1)] for x, y in list(g.exterior.coords)[:-1]]
            continue
        meu = [g for g in P[shapely.distance(P, q) == 0]]   # as construções do lote onde o lugar está
        perto = [j for j, (p, _, _) in enumerate(todos) if math.dist(centro(p), (L["x"], L["y"])) < 90
                 and any(g.contains(shapely.Point(*centro(p))) for g in meu)]
        if not perto:
            perto = [min(range(len(todos)), key=lambda j: math.dist(centro(todos[j][0]), (L["x"], L["y"])))]
        for j in perto:
            marca[j] = n
        L["alt"] = round(max(todos[j][1] for j in perto))
    for j, (p, _, i) in enumerate(todos):
        if i == cod or dentro(centro(p), anel_lote):
            marca[j] = 255

    corpo, nq = grava_quarteiroes(Q, 0.5)
    cab = {"lugares": lug, "lote": [[round(x, 1), round(y, 1)] for x, y in anel_lote], "uq": 0.5, "nq": nq}
    for j, (p, h, _) in enumerate(todos):
        seq = passos([(round(x * 2), round(y * 2)) for x, y in simplifica(p)])
        if len(seq) < 3 or len(seq) > 250:
            continue
        corpo += struct.pack("<BBBhh", len(seq), min(255, max(5, round(h * 2))), marca.get(j, 0), *seq[0])
        for a, b in zip(seq, seq[1:]):
            corpo += struct.pack("<bb", b[0] - a[0], b[1] - a[1])
    arquivo("perto3d.bin", cab, corpo)
    print(len(todos), "prédios;", nq, "quarteirões;", lug, [sum(1 for v in marca.values() if v == n) for n in (1, 2, 3, 255)])


def relevo(caixa, passo=125):
    """Altitude do chão (data/terreno) em grade, 1 byte por ponto; fora de BH, a do ponto conhecido mais perto."""
    from scipy.ndimage import distance_transform_edt, gaussian_filter
    t = Transformer.from_crs(4674, 31983, always_xy=True)
    x0, y0 = math.floor(caixa[0] / passo) * passo, math.floor(caixa[1] / passo) * passo
    nx, ny = math.ceil((caixa[2] - x0) / passo) + 1, math.ceil((caixa[3] - y0) / passo) + 1
    gx, gy = np.meshgrid(x0 + np.arange(nx) * passo, y0 + np.arange(ny) * passo)
    e, n = t.transform(LON + gx / KX, LAT + gy / KY)
    z, cache = np.full(gx.shape, np.nan), {}
    for i, j in np.ndindex(*gx.shape):
        k = (int(e[i, j] // 1000), int(n[i, j] // 1000))
        if k not in cache:
            arq = RAIZ / "data" / "terreno" / f"{k[0]}_{k[1]}.bin.gz"
            cache[k] = np.cumsum(np.frombuffer(gzip.decompress(arq.read_bytes()), "<i2"), dtype=np.int16).reshape(201, 201) if arq.is_file() else None
        if cache[k] is not None:
            v = cache[k][round((n[i, j] % 1000) / 5), round((e[i, j] % 1000) / 5)]
            if v > -32768:
                z[i, j] = v / 10
    vazio = np.isnan(z)
    _, (a, b) = distance_transform_edt(vazio, return_indices=True)
    z = gaussian_filter(z[a, b], .8)
    base, esc = float(np.floor(z.min())), float((z.max() - z.min() + 1) / 255)
    print("relevo", nx, ny, "de", z.min().round(), "a", z.max().round(), "m; sem dado:", f"{vazio.mean():.0%}", flush=True)
    return {"x0": x0, "y0": y0, "passo": passo, "nx": nx, "ny": ny, "base": base, "esc": round(esc, 4)}, np.round((z - base) / esc).astype(np.uint8).tobytes()


def cidade():
    """BH vista de longe: quarteirões em papel e as caixas dos prédios que se notam dessa altura."""
    D = json.loads(subprocess.run(["node", "scripts/home/transporte3d_rotas.js"], cwd=RAIZ, capture_output=True, check=True).stdout)
    pts = [(0, 0)] + [tuple(p) for d in D["destinos"] for s in d["seg"] for p in s]
    corredor = shapely.LineString(pts).envelope
    x0, y0, x1, y1 = corredor.bounds
    caixa = (x0 - 6200, y0 - 2200, x1 + 3400, y1 + 2600)
    Q = quarteiroes(lotes(caixa), junta=3, tol=5, menor=1200)
    print(len(Q), "quarteirões", flush=True)
    # altura do quarteirão visto de longe: volume construído / área do quarteirão
    todos = [(p, h, area(p)) for p, h, _ in predios(tuple(int(v) for v in caixa))]
    G = shapely.make_valid(np.array([shapely.Polygon(q) for q in Q]))
    pontos = shapely.points([centro(p) for p, _, _ in todos])
    ip, iq = shapely.STRtree(G).query(pontos, predicate="within")
    volume = np.bincount(iq, weights=np.array([h * a for _, h, a in todos])[ip], minlength=len(Q))
    alturas = volume / shapely.area(G)
    print("altura média dos quarteirões:", np.percentile(alturas, [5, 50, 95, 100]).round(1))
    corpo, nq = grava_quarteiroes(Q, 2, alturas)
    trecho, n = shapely.LineString([(0, 0), D["destinos"][0]["p"]]), 0
    for p, h, a in todos:
        # perto do lote e do Centro entram também as casas; mais longe, só o que se nota
        corte = 90 + 170 * min(1, max(0, (trecho.distance(shapely.Point(*centro(p))) - 650) / 1300))
        if a < 60 or h * math.sqrt(a) < corte:
            continue
        r = shapely.minimum_rotated_rectangle(shapely.Polygon(p))
        if r.geom_type != "Polygon":
            continue
        c = list(r.exterior.coords)
        u, v = (c[1][0] - c[0][0], c[1][1] - c[0][1]), (c[2][0] - c[1][0], c[2][1] - c[1][1])
        L, W = math.hypot(*u), math.hypot(*v)
        k = math.sqrt(min(1, a / (L * W)))    # a caixa fica com a mesma área do prédio
        corpo += struct.pack("<hhBBBB", round(r.centroid.x), round(r.centroid.y), min(255, max(1, round(L * k))),
                             min(255, max(1, round(W * k))), round((math.degrees(math.atan2(u[1], u[0])) % 180) / 180 * 256) % 256, min(255, round(h)))
        n += 1
    D["relevo"], grade = relevo(caixa)
    D.update(uq=2, nq=nq, alt=4)
    print(n, "prédios")
    arquivo("cidade3d.bin", D, grade + corpo)


if __name__ == "__main__":
    for parte in sys.argv[1:] or ["perto", "cidade"]:
        {"perto": perto, "cidade": cidade}[parte]()
