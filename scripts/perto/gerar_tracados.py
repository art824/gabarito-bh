"""PASSO 2 de 2 dos dados de transporte: põe o traçado de cada itinerário em cima das ruas e grava webapp/static/perto/transporte.json.

Por que existe: o traçado do GTFS da PBH tem um ponto a cada ~150 m, então cortava quarteirão. Aqui cada ponto oficial é encaixado na rua mais provável
(método de Newson e Krumm, "map matching") e entre um ponto e outro o caminho segue as ruas do OpenStreetMap, respeitando a mão quando ela existe no mapa.
Onde não há rua que explique o trecho, fica a reta oficial. Cada parada vira um vértice do traçado: a tela corta só o trecho usado, no sentido da viagem.

Entrada: C:/dados-bh-data/work/transporte_passo1.json (gerar_transporte.py), C:/dados-bh-data/raw/osm_tiles_z14/*.pbf (OpenStreetMap, ODbL) e metro.json.
Saída por itinerário: g = pontos (1e-5 grau, diferenças em "polyline"), k = índice do ponto de cada parada (diferenças, mesma codificação).
Uso: python scripts/perto/gerar_tracados.py            (com números de linha, só um teste: ... gerar_tracados.py SC04B 9105)
"""
import heapq, json, math, re, sys, time
from functools import lru_cache
from pathlib import Path

import numpy as np, pyogrio, shapely
from shapely import STRtree

RAIZ = Path("C:/dados-bh-data"); PERTO = Path(__file__).resolve().parents[2] / "webapp" / "static" / "perto"
KX, KY = 111320 * math.cos(math.radians(-19.9)), 110540
D = json.loads((RAIZ / "work/transporte_passo1.json").read_text(encoding="utf-8"))
X0, Y0 = D["x0"], D["y0"]
xy = lambda lon, lat: ((lon - X0) * KX, (lat - Y0) * KY)
q5 = lambda p: (round(p[0] / KX * 1e5), round(p[1] / KY * 1e5))
R_MERC = 20037508.342789244


class Malha:
    """grafo de ruas a partir dos blocos do mapa"""
    def __init__(self, serve):
        linhas, mao, peso = [], [], []
        for f in sorted((RAIZ / "raw/osm_tiles_z14").glob("*.pbf")):
            tx, ty = map(int, f.stem.split("_")[1:]); lado = 2 * R_MERC / 2 ** 14
            caixa = shapely.box(-R_MERC + tx * lado, R_MERC - (ty + 1) * lado, -R_MERC + (tx + 1) * lado, R_MERC - ty * lado)
            try: g = pyogrio.read_dataframe(f, layer="transportation")
            except Exception: continue
            vazio = [None] * len(g)
            for geo, classe, sub, ow in zip(g.geometry, g["class"], g["subclass"] if "subclass" in g else vazio, g["oneway"] if "oneway" in g else vazio):
                w = serve(classe, sub)
                if not w or "Line" not in geo.geom_type: continue
                for ln in shapely.get_parts(shapely.intersection(geo, caixa)):
                    if ln.geom_type != "LineString": continue
                    c = shapely.get_coordinates(ln); lon = c[:, 0] / R_MERC * 180; lat = np.degrees(2 * np.arctan(np.exp(c[:, 1] / R_MERC * np.pi)) - np.pi / 2)
                    linhas.append(shapely.linestrings(np.c_[(lon - X0) * KX, (lat - Y0) * KY]))
                    mao.append(int(ow) if ow and ow == ow else 0); peso.append(w)
        orig = np.array(linhas); mao = np.array(mao); peso = np.array(peso)
        arestas = shapely.get_parts(shapely.line_merge(shapely.union_all(orig, grid_size=1.5)))
        arestas = [a for a in arestas if a.geom_type == "LineString" and a.length > 0]
        # line_merge só junta onde não há cruzamento; anéis viram uma aresta com as pontas iguais
        meio = shapely.line_interpolate_point(arestas, 0.5, normalized=True)
        dono = STRtree(orig).query_nearest(meio, all_matches=False)[1]
        ln = orig[dono]; pos = shapely.line_locate_point(ln, meio)
        a, b = shapely.line_interpolate_point(ln, np.maximum(pos - 2, 0)), shapely.line_interpolate_point(ln, np.minimum(pos + 2, shapely.length(ln)))
        c, d = shapely.line_interpolate_point(arestas, 0.48, normalized=True), shapely.line_interpolate_point(arestas, 0.52, normalized=True)
        pr = (shapely.get_x(b) - shapely.get_x(a)) * (shapely.get_x(d) - shapely.get_x(c)) + (shapely.get_y(b) - shapely.get_y(a)) * (shapely.get_y(d) - shapely.get_y(c))
        self.geo, self.c = np.array(arestas), [shapely.get_coordinates(x) for x in arestas]
        self.comp = shapely.length(self.geo); self.mao = mao[dono] * np.where(pr >= 0, 1, -1); self.peso = peso[dono]
        no = {}; self.pontas, self.viz = [], []
        for i, k in enumerate(self.c):
            u, v = (no.setdefault((round(p[0], 1), round(p[1], 1)), len(no)) for p in (k[0], k[-1]))
            while len(self.viz) < len(no): self.viz.append([])
            self.pontas.append((u, v)); self.viz[u].append((v, self.custo(i, 1), i, 1)); self.viz[v].append((u, self.custo(i, -1), i, -1))
        self.arv = STRtree(self.geo)
        print("ruas:", len(orig), "-> arestas:", len(self.geo), "| nós:", len(no), "| com mão:", int((self.mao != 0).sum()))
        self.de = lru_cache(12000)(self._de)

    def custo(self, i, sentido, comp=None):
        f = 4 if self.mao[i] and self.mao[i] != sentido else 1
        return (self.comp[i] if comp is None else comp) * self.peso[i] * f

    def _de(self, n, lim=800):
        dist, pai, fila = {n: 0.0}, {}, [(0.0, n)]
        while fila:
            d, u = heapq.heappop(fila)
            if d > dist[u]: continue
            for v, c, i, s in self.viz[u]:
                t = d + c
                if t < lim and t < dist.get(v, 1e18): dist[v] = t; pai[v] = (u, i, s); heapq.heappush(fila, (t, v))
        return dist, pai

    def liga(self, a, b):
        """menor custo do candidato a ao candidato b; devolve (custo, receita)"""
        (ea, oa), (eb, ob) = a, b; m = (1e18, None)
        if ea == eb: m = (self.custo(ea, 1 if ob >= oa else -1, abs(ob - oa)), ("mesma",))
        for pa, sa, ca in ((1, 1, self.comp[ea] - oa), (0, -1, oa)):
            dist, _ = self.de(self.pontas[ea][pa]); c0 = self.custo(ea, sa, ca)
            for pb, sb, cb in ((0, 1, ob), (1, -1, self.comp[eb] - ob)):
                d = dist.get(self.pontas[eb][pb])
                if d is None: continue
                t = c0 + d + self.custo(eb, sb, cb)
                if t < m[0]: m = (t, (pa, pb))
        return m

    def pedaco(self, i, a, b):
        if a <= b: return shapely.get_coordinates(shapely.ops.substring(self.geo[i], a, b)).tolist()
        return shapely.get_coordinates(shapely.ops.substring(self.geo[i], b, a)).tolist()[::-1]

    def caminho(self, a, b, rec):
        (ea, oa), (eb, ob) = a, b
        if rec[0] == "mesma": return self.pedaco(ea, oa, ob)
        pa, pb = rec; ini, fim = self.pontas[ea][pa], self.pontas[eb][pb]
        out = self.pedaco(ea, oa, self.comp[ea] if pa else 0); _, pai = self.de(ini); meio, n = [], fim
        while n != ini: u, i, s = pai[n]; meio.append(self.c[i].tolist()[::s]); n = u
        for t in reversed(meio): out += t[1:]
        return out + self.pedaco(eb, self.comp[eb] if pb else 0, ob)[1:]


import shapely.ops
T0 = time.time()
conta = {"pontos": 0, "reta": 0, "desvio": []}


def casa(M, pts, raio=45, sigma=7.0, beta=9.0):
    """pts = [(x, y, dist)] oficiais. Devolve a linha nas ruas e, para cada ponto de entrada, o índice dele na linha."""
    obs = [(*pts[0], sigma)]
    for p in pts[1:]:                                              # vão grande e reto: pontos de apoio a cada 200 m
        a = obs[-1]; L = math.hypot(p[0] - a[0], p[1] - a[1]); n = max(1, math.ceil(L / 220))
        for k in range(1, n): f = k / n; obs.append((a[0] + (p[0] - a[0]) * f, a[1] + (p[1] - a[1]) * f, a[2] + (p[2] - a[2]) * f, 14.0))
        obs.append((*p, sigma))
    P = shapely.points([(o[0], o[1]) for o in obs]); qi, qe = M.arv.query(P, predicate="dwithin", distance=raio)
    d = shapely.distance(P[qi], M.geo[qe]); pos = shapely.line_locate_point(M.geo[qe], P[qi]); cand = [[] for _ in obs]
    for i, e, dd, ps in zip(qi, qe, d, pos): cand[i].append((float(dd), int(e), float(ps)))
    cand = [sorted(c)[:7] for c in cand]
    linha, indice = [], []
    def poe(ps):
        for p in ps:
            if not linha or abs(linha[-1][0] - p[0]) + abs(linha[-1][1] - p[1]) > 0.3: linha.append((p[0], p[1]))
    i, n = 0, len(obs)
    while i < n:
        if not cand[i]:
            poe([obs[i][:2]]); indice.append(len(linha) - 1); conta["reta"] += 1; i += 1; continue
        nota = [c[0] ** 2 / (2 * obs[i][3] ** 2) for c in cand[i]]; volta = [[None] * len(cand[i])]; j = i
        while j + 1 < n and cand[j + 1]:
            corda = math.hypot(obs[j + 1][0] - obs[j][0], obs[j + 1][1] - obs[j][1]); nn, vv = [], []
            for c in cand[j + 1]:
                m = (1e17, None)
                for ia, a in enumerate(cand[j]):
                    if nota[ia] >= 1e16: continue
                    t, rec = M.liga(a[1:], c[1:])
                    if rec is None or t > 2.2 * corda + 160: continue
                    s = nota[ia] + abs(t - corda) / beta
                    if s < m[0]: m = (s, (ia, rec))
                nn.append(m[0] + c[0] ** 2 / (2 * obs[j + 1][3] ** 2)); vv.append(m[1])
            if min(nn) >= 1e16: break
            nota = nn; volta.append(vv); j += 1
        k = min(range(len(nota)), key=nota.__getitem__); passos = []
        for q in range(j, i, -1): ia, rec = volta[q - i][k]; passos.append((q, ia, k, rec)); k = ia
        e, o = cand[i][k][1:]; poe(shapely.get_coordinates(shapely.line_interpolate_point(M.geo[e], o)).tolist()); indice.append(len(linha) - 1); conta["desvio"].append(cand[i][k][0])
        for q, ia, kk, rec in reversed(passos):
            poe(M.caminho(cand[q - 1][ia][1:], cand[q][kk][1:], rec)); indice.append(len(linha) - 1); conta["desvio"].append(cand[q][kk][0])
        i = j + 1
    conta["pontos"] += n
    return linha, indice, [o[2] for o in obs]


def distancias(pts, paradas):
    """alguns itinerários vêm sem a distância de cada parada: acha a melhor sequência crescente ao longo do traçado"""
    est = [{0.0: (0.0, None)}]
    for (x, y) in paradas:
        novo = {}
        for (px, py, da), (qx, qy, db) in zip(pts, pts[1:]):
            L2 = (qx - px) ** 2 + (qy - py) ** 2; t = max(0, min(1, ((x - px) * (qx - px) + (y - py) * (qy - py)) / (L2 or 1))); d = math.hypot(x - px - t * (qx - px), y - py - t * (qy - py))
            if d > 150: continue
            s = da + t * (db - da); m = min(((c + d * d, q) for q, (c, _) in est[-1].items() if q <= s), default=None)
            if m: novo[s] = m
        est.append(novo or {q: (c, q) for q, (c, _) in est[-1].items()})
    q = min(est[-1], key=lambda v: est[-1][v][0]); out = []
    for e in reversed(est[1:]): out.append(q); q = e[q][1]
    return out[::-1]


def corta(linha, indice, dist, paradas):
    """cada parada vira um vértice, no trecho da linha que corresponde à distância oficial dela (volta que passa duas vezes não confunde)"""
    cum = [0.0]
    for a, b in zip(linha, linha[1:]): cum.append(cum[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    marcas, ant, k = [], 0.0, 0
    for (x, y, ds) in paradas:
        while k + 1 < len(dist) - 1 and dist[k + 1] < ds: k += 1
        a, b = max(ant, cum[indice[max(0, k)]] - 40), cum[indice[min(len(indice) - 1, k + 1)]] + 40; melhor = (1e18, max(ant, min(cum[-1], a)))
        for i in range(len(linha) - 1):
            if cum[i + 1] < a or cum[i] > b or cum[i + 1] == cum[i]: continue
            (px, py), (qx, qy) = linha[i], linha[i + 1]; L = cum[i + 1] - cum[i]
            t = max(0, min(1, ((x - px) * (qx - px) + (y - py) * (qy - py)) / (L * L))); s = max(a, min(b, cum[i] + t * L)); t = (s - cum[i]) / L
            if not 0 <= t <= 1: continue
            dd = math.hypot(x - px - t * (qx - px), y - py - t * (qy - py))
            if dd < melhor[0] - 0.5: melhor = (dd, s)
        ant = melhor[1]; marcas.append(ant)
    out, ind, i = [], [], 0
    for s in marcas:
        while i < len(linha) and cum[i] < s - 0.05: out.append(linha[i]); i += 1
        j = max(1, min(i, len(linha) - 1)); L = cum[j] - cum[j - 1]; t = 0 if not L else max(0, min(1, (s - cum[j - 1]) / L))
        out.append((linha[j - 1][0] + t * (linha[j][0] - linha[j - 1][0]), linha[j - 1][1] + t * (linha[j][1] - linha[j - 1][1]))); ind.append(len(out) - 1)
    return out[ind[0]:ind[-1] + 1], [v - ind[0] for v in ind]


def rdp(p, tol):
    if len(p) < 3: return p
    fica, pilha = {0, len(p) - 1}, [(0, len(p) - 1)]
    while pilha:
        i, j = pilha.pop(); (ax, ay), (bx, by) = p[i], p[j]; dx, dy = bx - ax, by - ay; L = dx * dx + dy * dy; mx, im = tol, None
        for q in range(i + 1, j):
            t = 0 if not L else max(0, min(1, ((p[q][0] - ax) * dx + (p[q][1] - ay) * dy) / L)); d = math.hypot(p[q][0] - ax - t * dx, p[q][1] - ay - t * dy)
            if d > mx: mx, im = d, q
        if im is not None: fica.add(im); pilha += [(i, im), (im, j)]
    return [p[q] for q in sorted(fica)]


def sem_espeto(p, lim=45):
    """tira ida-e-volta curta no mesmo lugar (ruído do encaixe); retorno de verdade é maior e fica"""
    out = []
    for q in p:
        out.append(q)
        while len(out) >= 3 and math.dist(out[-1], out[-3]) < 1.0 and math.dist(out[-1], out[-2]) < lim: out.pop(); out.pop()
    return out


def codifica(nums):
    s = []
    for v in nums:
        v = ~(v << 1) if v < 0 else v << 1
        while v >= 32: s.append(chr((32 | (v & 31)) + 63)); v >>= 5
        s.append(chr(v + 63))
    return "".join(s)


def grava_linha(pts, ind):
    fino, k = [pts[0]], [0]
    for a, b in zip(ind, ind[1:]):
        fino += sem_espeto(rdp(pts[a:b + 1], 1.8))[1:] or [fino[-1]]; k.append(len(fino) - 1)
    num, ux, uy = [], 0, 0
    for p in fino: x, y = q5(p); num += [x - ux, y - uy]; ux, uy = x, y
    return codifica(num), codifica([b - a for a, b in zip([0] + k, k)]), len(fino)


def main():
    ruas = Malha(lambda c, s: {"service": 1.25, "busway": 1, "bus_guideway": 1}.get(c, 1) if c in ("motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service", "busway", "bus_guideway") else 0)
    so = set(sys.argv[1:]); prontos, total, mudou = {}, 0, []
    for n, p in enumerate(D["padroes"]):
        if so and D["rotas"][p["r"]]["n"] not in so: continue
        sh = p["shape"]
        if sh not in prontos:
            pts = [(*xy(a, b), c * 1000) for a, b, c in D["shapes"][sh]]; pts = [q for i, q in enumerate(pts) if not i or math.dist(q[:2], pts[i - 1][:2]) > 0.5]
            prontos[sh] = casa(ruas, pts)
        linha, ind, dist = prontos[sh]
        par = [(*xy(X0 + D["px"][s] / 1e5, Y0 + D["py"][s] / 1e5), d * 1000) for s, d in zip(p["s"], p["dist"])]
        if min(p["dist"]) < 0:
            d = distancias([(*xy(a, b), c * 1000) for a, b, c in D["shapes"][sh]], [q[:2] for q in par]); par = [(*q[:2], v) for q, v in zip(par, d)]; p["dist"] = [v / 1000 for v in d]; print("sem distância no GTFS:", D["rotas"][p["r"]]["n"])
        cl, ci = corta(linha, ind, dist, par)
        L = sum(math.dist(a, b) for a, b in zip(cl, cl[1:])); of = (p["dist"][-1] - p["dist"][0]) * 1000; mudou.append((L / max(1, of), D["rotas"][p["r"]]["n"], round(L), round(of)))
        longe = [math.dist(cl[c], q[:2]) for c, q in zip(ci, par)]; conta.setdefault("parada", []).extend(longe)
        p["g"], p["k"], m = grava_linha(cl, ci); total += m
        if n % 40 == 0: print(n, len(prontos), round(time.time() - T0), "s", flush=True)
    dv, pa = np.array(conta["desvio"]), np.array(conta["parada"])
    print("pontos:", conta["pontos"], "| sem rua perto (reta oficial):", conta["reta"], "| desvio do ponto oficial p50/p90/p99:", np.percentile(dv, [50, 90, 99]).round(1), "| parada até a linha p50/p90/p99:", np.percentile(pa, [50, 90, 99]).round(1), "| vértices:", total)
    mudou.sort(); print("comprimento encaixado/oficial: menores", mudou[:6], "maiores", mudou[-10:], "| p5/p50/p95:", np.percentile([m[0] for m in mudou], [5, 50, 95]).round(3))
    # metrô: a linha férrea do mapa entre as estações
    Mt = json.loads((PERTO / "metro.json").read_text(encoding="utf-8")); tr = Malha(lambda c, s: 1 if c in ("transit", "rail") and s in ("subway", "light_rail", "rail") else 0)
    est = [xy(Mt["x0"] + e["x"] / 1e5, Mt["y0"] + e["y"] / 1e5) for e in Mt["est"]]; pts, ind = [], [0]
    def cands(p): e = tr.arv.query(shapely.Point(p), predicate="dwithin", distance=160); return [(int(i), float(shapely.line_locate_point(tr.geo[i], shapely.Point(p))), float(shapely.distance(tr.geo[i], shapely.Point(p)))) for i in e]
    custo = [{c: c[2] * 2 for c in cands(est[0])}]; de = [{}]; tr.de = lru_cache(None)(lambda n: tr._de(n, 6000))
    for a, b in zip(est, est[1:]):
        nc, nd = {}, {}
        for c in cands(b):
            m = min(((custo[-1][q] + (t := tr.liga(q[:2], c[:2]))[0] + c[2] * 2, q, t[1]) for q in custo[-1]), key=lambda v: v[0], default=None)
            if m and m[2]: nc[c], nd[c] = m[0], (m[1], m[2])
        custo.append(nc); de.append(nd)
        if not nc: print("metrô: sem trilho entre estações", a, b); break
    if all(custo):
        c = min(custo[-1], key=custo[-1].get); seg = []
        for d in reversed(de[1:]): q, rec = d[c]; seg.append(tr.caminho(q[:2], c[:2], rec)); c = q
        for s in reversed(seg): pts += s if not pts else s[1:]; ind.append(len(pts) - 1)
        D["mg"], D["mk"], m = grava_linha(pts, ind)
        print("metrô:", m, "pontos,", round(sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))), "m contra", round(sum(math.dist(a, b) for a, b in zip(est, est[1:]))), "em reta")
    # acento nos nomes de rua (o GTFS vem sem)
    AC = json.loads((RAIZ / "work/acentos_ruas.json").read_text(encoding="utf-8"))
    def acento(m): w = m.group(0); a = AC.get(w.lower()); return (a.capitalize() if w[0].isupper() else a) if a else w
    D["ruas"] = [re.sub(r"[A-Za-zÀ-ÿ]+", acento, re.sub(r"(?<= )(Da|Das|De|Do|Dos|E)(?= \w)", lambda m: m.group(0).lower(), r)) for r in D["ruas"]]
    for p in D["padroes"]: p.pop("shape"); p.pop("dist")
    D.pop("shapes")
    txt = json.dumps(D, ensure_ascii=False, separators=(",", ":")); (RAIZ / "work/transporte_teste.json" if so else PERTO / "transporte.json").write_text(txt, encoding="utf-8"); print("gravado", round(len(txt.encode()) / 1e6, 2), "MB")


if __name__ == "__main__": main()
