"""Dados dos dois vídeos da home (home-volume e home-explorar), só de fontes do próprio site.

    python scripts/home/video_dados.py SAIDA_DIR

Grava volume.json (um lote em encosta: terreno 5 m, prédios, lote) e explorar.json (% de lotes com CA máximo > 2
por regional e bairro, como a página /onde conta, e os lotes dos bairros do alto da lista).
Depois: node scripts/home/video.mjs SAIDA_DIR volume|explorar
"""
import gzip, json, math, re, struct, sys
from pathlib import Path

import numpy as np
import shapely
from pyproj import Transformer

RAIZ = Path(__file__).resolve().parents[2]
D = RAIZ / "data"
OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
ida = Transformer.from_crs(4326, 31983, always_xy=True)
volta = Transformer.from_crs(31983, 4326, always_xy=True)

meta = json.loads((D / "busca/meta.json").read_text(encoding="utf-8"))
N = meta["n"]
bruto = gzip.decompress((D / "busca/indice.bin.gz").read_bytes())
tipos = {"u8": "u1", "u16": "<u2", "u32": "<u4", "f32": "<f4", "i32": "<i4"}
C = {c["nome"]: np.frombuffer(bruto, tipos[c["tipo"]], N, c["offset"]) for c in meta["colunas"]}
bairros = meta["dicts"]["bairros"]
lon, lat, area, br, ca = (C[k] for k in ("lon", "lat", "area", "bairro", "ca_max"))

# mesma regra da página /onde (static/busca-worker.js, centralidade(): mudou lá, muda aqui). Na ordem de lá:
# OM/OP com 90% ou mais em centralidade local usam o CAcent; Agee até 720 m² fica no básico; Aeis-1 sem número;
# CR = 5,0 e OM-4 (1,2 em centralidade, 1,0 fora) entram onde o índice vem sem CAmax, salvo ADE ou camada especial.
nome_ = lambda z: z.get("cod", z) if isinstance(z, dict) else z
zonas = [nome_(z) for z in meta["dicts"]["zonas"]]
sem_ade = 0
for j, n in enumerate((meta.get("bits") or {}).get("ades") or []):
    if re.search(r"Bacia da Pampulha|^ADE Pampulha|Santa Tereza|Cidade Jardim|Estoril", nome_(n)): sem_ade |= 1 << j
sem_camada = 0x8000 | (1 << 4) | (1 << 9) | (1 << 10)
zona, restr, ades, centr, ca_bas = (C[k] for k in ("zona", "restr", "ades", "centr", "ca_bas"))
ca = ca.copy()
sem_excecao = ((ades & sem_ade) == 0) & ((restr & sem_camada) == 0)
feito = np.zeros(N, bool)
for cod, v in (("OM-1", 150), ("OM-2", 160), ("OM-3", 200), ("OP-1", 240), ("OP-2", 360)):
    if cod in zonas:
        m = (zona == zonas.index(cod)) & (centr >= 90) & (ca != 65535) & sem_excecao
        ca[m] = v; feito |= m
if "AGEE" in zonas:
    m = ~feito & (zona == zonas.index("AGEE")) & (area <= 720) & (ca != 65535)
    ca[m] = ca_bas[m]; feito |= m
if "AEIS-1" in zonas:
    m = ~feito & (zona == zonas.index("AEIS-1"))
    ca[m] = 65535; feito |= m
livre = ~feito & (ca == 65535) & sem_excecao
for cod, cond, v in (("CR", livre, 500), ("OM-4", livre & (centr >= 50), 120), ("OM-4", livre & (centr == 0), 100)):
    if cod in zonas: ca[cond & (zona == zonas.index(cod))] = v
X, Y = ida.transform(lon.astype(float), lat.astype(float))

def contornos(e, n):
    """Lê data/busca/c/E_N: {linha do índice: [anéis em metros UTM]}."""
    f = D / f"busca/c/{e}_{n}.bin.gz"
    if not f.is_file(): return {}
    b = gzip.decompress(f.read_bytes()); p = 4; res = {}
    for _ in range(struct.unpack_from("<I", b)[0]):
        i, na = struct.unpack_from("<IH", b, p); p += 6; res[i] = []
        for _ in range(na):
            k = struct.unpack_from("<H", b, p)[0]; p += 2
            res[i].append(np.frombuffer(b, "<i2", 2 * k, p).reshape(k, 2) / 10 + (e * 1000, n * 1000)); p += 4 * k
    return res

# ------------------------------------------------------------------ terreno
_T = {}
def quad_t(e, n):
    if (e, n) not in _T:
        f = D / f"terreno/{e}_{n}.bin.gz"
        if f.is_file():
            v = np.cumsum(np.frombuffer(gzip.decompress(f.read_bytes()), "<i2"), dtype=np.int16).reshape(201, 201)
            _T[e, n] = np.where(v == -32768, np.nan, v / 10)
        else: _T[e, n] = np.full((201, 201), np.nan)
    return _T[e, n]

def grade(cx, cy, R, passo=5):
    cx, cy = round(cx / 5) * 5, round(cy / 5) * 5
    ax = np.arange(-R, R + 1, passo)
    z = np.array([[quad_t(int((cx + x) // 1000), int((cy + y) // 1000))[int((cy + y) % 1000 // 5), int((cx + x) % 1000 // 5)]
                   for x in ax] for y in ax])
    return cx, cy, z

# ------------------------------------------------------------------ prédios (vector tiles)
def varint(b, p):
    r = s = 0
    while True:
        c = b[p]; p += 1; r |= (c & 127) << s; s += 7
        if c < 128: return r, p

def campos(b):
    p = 0
    while p < len(b):
        k, p = varint(b, p)
        t = k & 7
        if t == 0: v, p = varint(b, p)
        elif t == 2: l, p = varint(b, p); v = b[p:p + l]; p += l
        elif t == 5: v = struct.unpack_from("<f", b, p)[0]; p += 4
        else: v = struct.unpack_from("<d", b, p)[0]; p += 8
        yield k >> 3, v

def lista(b):
    p = 0; r = []
    while p < len(b): v, p = varint(b, p); r.append(v)
    return r

zz = lambda v: (v >> 1) ^ -(v & 1)

def predios(tx, ty, z=14):
    f = D / f"predios/{z}/{tx}/{ty}.pbf.gz"
    if not f.is_file(): return
    for k, camada in campos(gzip.decompress(f.read_bytes())):
        if k != 3: continue
        feats, chaves, vals, ext = [], [], [], 4096
        for k2, v in campos(camada):
            if k2 == 2: feats.append(v)
            elif k2 == 3: chaves.append(v.decode())
            elif k2 == 4:
                kk, x = next(campos(v))
                vals.append(zz(x) if kk == 6 else x)
            elif k2 == 5: ext = v
        for ft in feats:
            d = dict(campos(ft)); tags = lista(d.get(2, b""))
            prop = {chaves[tags[i]]: vals[tags[i + 1]] for i in range(0, len(tags), 2)}
            g = lista(d[4]); i = x = y = 0; aneis = []; anel = []
            while i < len(g):
                cmd, q = g[i] & 7, g[i] >> 3; i += 1
                if cmd == 7:
                    aneis.append(anel); anel = []; continue
                for _ in range(q):
                    x += zz(g[i]); y += zz(g[i + 1]); i += 2; anel.append((x, y))
            for a in aneis:
                pts = np.array(a, float)
                if len(pts) < 3: continue
                area2 = np.sum(pts[:, 0] * np.roll(pts[:, 1], -1) - np.roll(pts[:, 0], -1) * pts[:, 1])
                if area2 <= 0: continue          # furo
                mx = (tx + pts[:, 0] / ext) / 2 ** z
                my = (ty + pts[:, 1] / ext) / 2 ** z
                lo = mx * 360 - 180
                la = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * my))))
                yield np.column_stack(ida.transform(lo, la)), prop, pts, ext

def tile(lo, la, z=14):
    return int((lo + 180) / 360 * 2 ** z), int((1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * 2 ** z)

# ------------------------------------------------------------------ RECORTES: volume (Baixar) e estudos (sol e vento)
def camadas(z, meia, passo_c):
    """Relevo como maquete de papel: uma folha por curva de nível. Devolve a base e, por folha, os polígonos z >= nível."""
    z = np.where(np.isnan(z), np.nanmin(z), z)
    n = z.shape[0]; ax = np.linspace(-(n - 1) * 2.5, (n - 1) * 2.5, n)
    base = math.floor(z.min() / passo_c) * passo_c
    # o fundo do vale tem que sobrar como tampo: a primeira folha começa no primeiro nível acima do ponto mais baixo
    quadro = shapely.box(-meia, -meia, meia, meia); folhas = []
    a, b, c, d = z[:-1, :-1], z[:-1, 1:], z[1:, 1:], z[1:, :-1]
    for nivel in np.arange(base + passo_c, z.max(), passo_c):
        cheio = (a >= nivel) & (b >= nivel) & (c >= nivel) & (d >= nivel)
        misto = ~cheio & ((a >= nivel) | (b >= nivel) | (c >= nivel) | (d >= nivel))
        jj, ii = np.nonzero(cheio)
        partes = [shapely.box(ax[ii], ax[jj], ax[ii + 1], ax[jj + 1])]
        extra = []
        for j, i in zip(*np.nonzero(misto)):
            q = [(ax[i], ax[j], z[j, i]), (ax[i + 1], ax[j], z[j, i + 1]), (ax[i + 1], ax[j + 1], z[j + 1, i + 1]), (ax[i], ax[j + 1], z[j + 1, i])]
            for t in ((q[0], q[1], q[2]), (q[0], q[2], q[3])):
                r = []
                for k in range(3):
                    u, v = t[k], t[(k + 1) % 3]
                    if u[2] >= nivel: r.append(u[:2])
                    if (u[2] >= nivel) != (v[2] >= nivel):
                        f = (nivel - u[2]) / (v[2] - u[2]); r.append((u[0] + f * (v[0] - u[0]), u[1] + f * (v[1] - u[1])))
                if len(r) >= 3: extra.append(shapely.Polygon(r))
        g = shapely.union_all(np.concatenate([partes[0], np.array(extra, object)]), grid_size=.01)
        g = g.buffer(5).buffer(-10).buffer(5).simplify(.35).intersection(quadro)
        ps = [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area > 60]
        folhas.append([[[[round(x, 1), round(y, 1)] for x, y in an.coords[:-1]] for an in [p.exterior, *[h for h in p.interiors if shapely.Polygon(h).area > 60]]] for p in ps])
    return base, folhas

def volume(pl):
    """Volume de exemplo: o lote recuado das divisas e só na metade da frente (a rua fica no lado sul)."""
    v = pl.buffer(-2, join_style="mitre"); _, y0, _, y1 = v.bounds
    return v.intersection(shapely.box(-999, y0, 999, y0 + .58 * (y1 - y0)))

def recorte(nome, lo0, la0, meia, passo_c, **extra):
    """Quadrado de 2*meia m em volta do lote que contém o ponto: folhas do relevo, prédios, lotes e o lote."""
    px, py = ida.transform(lo0, la0)
    cs = {}
    for e in range(int((px - meia) // 1000), int((px + meia) // 1000) + 1):
        for n in range(int((py - meia) // 1000), int((py + meia) // 1000) + 1): cs.update(contornos(e, n))
    alvo = min(cs, key=lambda k: shapely.Polygon(max(cs[k], key=len)).distance(shapely.Point(px, py)))
    lote = max(cs[alvo], key=len); c0 = lote.mean(0)
    cx, cy, z = grade(c0[0], c0[1], meia + 30)
    base, folhas = camadas(z, meia, passo_c)
    quadro = shapely.box(-meia, -meia, meia, meia)
    dentro = [[[round(float(a), 1), round(float(b), 1)] for a, b in an - (cx, cy)] for v in cs.values() for an in v
              if np.all(np.abs(an.mean(0) - (cx, cy)) < meia + 60)]
    pl = shapely.Polygon(lote - (cx, cy)); nn = z.shape[0]
    B = []; tx0, ty0 = tile(*volta.transform(cx, cy))
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for poly, prop, _, _ in predios(tx0 + dx, ty0 + dy):
                rel = poly - (cx, cy)
                # cada prédio entra pelo pedaço que contém seu centro (os da borda se repetem nos vizinhos)
                if tile(*volta.transform(*poly.mean(0))) != (tx0 + dx, ty0 + dy) or np.abs(rel).max() > meia - 2: continue
                g = shapely.make_valid(shapely.Polygon(rel))
                i, j = np.clip(np.round((np.array([g.centroid.x, g.centroid.y]) + meia + 30) / 5).astype(int), 0, nn - 1)
                B.append([round(float(prop.get("h") or prop.get("height") or 6), 1), round(float(z[j, i]), 1), int(g.intersection(pl).area > .5 * g.area),
                          [[round(float(a), 1), round(float(b), 1)] for a, b in rel]])
    dentro_z = z[6:-6, 6:-6]
    d = {"meia": meia, "passo": passo_c, "base": base, "min": round(float(dentro_z.min()), 1), "max": round(float(dentro_z.max()), 1), "folhas": folhas, "b": B, "lotes": dentro,
         "lote": [[round(float(a), 1), round(float(b), 1)] for a, b in lote - (cx, cy)],
         "volume": [[round(x, 1), round(y, 1)] for x, y in volume(pl).exterior.coords[:-1]], "zl": round(float(z[nn // 2, nn // 2]), 1), **extra}
    json.dump(d, open(OUT / f"{nome}.json", "w"), separators=(",", ":"))
    print(nome, "lote", alvo, bairros[br[alvo]], len(folhas), "folhas,", len(B), "prédios,", len(dentro), "lotes; relevo", d["min"], "a", d["max"], "lote", round(pl.area), "m²")

AMOSTRA = (-43.931667, -19.912494)   # R. Célio de Castro, 777, Floresta: o lote de exemplo de toda a home
# sol de verdade em 21 de junho no lote (hora solar): [hora, altura, rumo a partir do norte]
SOL = []
for h10 in range(70, 171):
    la, de, H = math.radians(AMOSTRA[1]), math.radians(23.44), math.radians((h10 / 10 - 12) * 15)
    al = math.asin(math.sin(la) * math.sin(de) + math.cos(la) * math.cos(de) * math.cos(H))
    az = math.atan2(-math.cos(de) * math.sin(H), math.sin(de) * math.cos(la) - math.cos(de) * math.cos(H) * math.sin(la))
    SOL.append([h10 / 10, round(al, 4), round(az, 4)])
if __name__ == "__main__":
    recorte("volume", *AMOSTRA, 230, 2)
    recorte("estudos", *AMOSTRA, 105, 3, sol=SOL)

# ------------------------------------------------------------------ EXPLORAR
reg = json.loads((RAIZ / "webapp/static/onde-regionais.json").read_text(encoding="utf-8"))["regionais"]
geo = json.loads((RAIZ / "webapp/static/onde-bairros.json").read_text(encoding="utf-8"))
NOMES = ["Barreiro", "Centro-Sul", "Leste", "Nordeste", "Noroeste", "Norte", "Oeste", "Pampulha", "Venda Nova", "Hipercentro"]
alto = (ca != 65535) & (ca > 200)
nb = len(bairros)
tem = br != 65535
tot = np.bincount(br[tem], minlength=nb)
al = np.bincount(br[tem & alto], minlength=nb)
slon = np.bincount(br[tem], lon[tem].astype(float), nb)
slat = np.bincount(br[tem], lat[tem].astype(float), nb)

def poligono(aneis):
    return shapely.make_valid(shapely.union_all([shapely.make_valid(shapely.polygons(a)) for a in aneis]))

membro = {}
def par_impar(aneis):   # como dentro() do onde-worker.js: todos os anéis, regra par-ímpar
    g = shapely.Polygon()
    for a in aneis: g = g.symmetric_difference(shapely.make_valid(shapely.Polygon(a)))
    return g
polis = [par_impar(r["aneis"]) for r in reg]
for k in range(nb):
    if tot[k]:
        pt = shapely.Point(slon[k] / tot[k], slat[k] / tot[k])
        for j, p in enumerate(polis):
            if p.contains(pt): membro[k] = j; break
kh, kc = NOMES.index("Hipercentro"), NOMES.index("Centro-Sul")
for k in membro:
    if membro[k] == kh: membro[k] = kc

ox, oy = ida.transform(-43.955, -19.915)
def km(aneis, tol):
    res = []
    for a in aneis:
        a = np.array(a)
        p = np.column_stack(ida.transform(a[:, 0], a[:, 1])) - (ox, oy)
        s = shapely.simplify(shapely.Polygon(p), tol)
        if s.area > 2e4: res.append([[round(float(x)), round(float(y))] for x, y in s.exterior.coords[:-1]])
    return res

R_ = []
for j, r in enumerate(reg):
    if j == kh: continue
    ks = [k for k, m in membro.items() if m == j]
    t, a = int(tot[ks].sum()), int(al[ks].sum())
    R_.append({"nome": NOMES[j], "pct": 100 * a / t, "n": a, "t": t, "a": km(r["aneis"], 25)})
    print(NOMES[j], f"{100*a/t:.1f}%", a, "de", t)
Bn = []
idx = {b: k for k, b in enumerate(bairros)}
for nome, g in geo.items():
    k = idx.get(nome)
    if k is None or tot[k] < 30: continue
    polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
    Bn.append({"nome": nome, "pct": float(100 * al[k] / tot[k]), "n": int(al[k]), "t": int(tot[k]),
               "a": km([p[0] for p in polys], 15)})
top = sorted((b for b in Bn if b["t"] >= 300), key=lambda b: -b["pct"])
for b in top[:8]: print("bairro", b["nome"], f"{b['pct']:.1f}%", b["t"])

# lotes: a janela na Centro-Sul em que os três casos aparecem lado a lado (mais misturada)
cs_ = [k for k, m in membro.items() if m == kc]
sel = np.flatnonzero(np.isin(br, cs_))
melhor = (0, 0)
for i in sel[::97]:
    j = np.flatnonzero((np.abs(X - X[i]) < 700) & (np.abs(Y - Y[i]) < 550) & (ca != 65535))
    if len(j) < 1200: continue
    f = np.array([(ca[j] <= 100).mean(), ((ca[j] > 100) & (ca[j] <= 200)).mean(), (ca[j] > 200).mean()])
    s = float(np.prod(f + .01))
    if s > melhor[0]: melhor = (s, int(i), f)
_, c_, f_ = melhor
fx, fy = float(X[c_]), float(Y[c_])
foco = bairros[br[c_]]
print("janela:", foco, "fracoes até1/1-2/>2", np.round(f_, 2))
L = []
perto = (np.abs(X - fx) < 1100) & (np.abs(Y - fy) < 850)
for e in range(int((fx - 1100) // 1000), int((fx + 1100) // 1000) + 1):
    for n in range(int((fy - 850) // 1000), int((fy + 850) // 1000) + 1):
        for i, aneis in contornos(e, n).items():
            if perto[i]:
                for a in aneis:
                    L.append([-1 if ca[i] == 65535 else float(ca[i] / 100), [[round(float(x - ox), 1), round(float(y - oy), 1)] for x, y in a]])
nl = perto.sum()
json.dump({"regionais": R_, "bairros": Bn, "foco": {"nome": foco, "x": fx - ox, "y": fy - oy, "pct": float(100 * al[br[c_]] / tot[br[c_]])}, "lotes": L},
          open(OUT / "explorar.json", "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
print("foco", foco, "lotes desenhados", len(L))
