# -*- coding: utf-8 -*-
"""
Motor de consulta — Fase 1 (validação, sem site)
Recebe coordenada (lat/lon WGS84) e devolve a ficha urbanística do ponto.

Uso:
    python3 consulta.py -19.9245 -43.9352
    python3 consulta.py -19.9245 -43.9352 --json

Camadas usadas (EPSG:31983 - SIRGAS 2000 / UTM 23S):
    ZONEAMENTO_11181  -> sigla do zoneamento (Anexo I da Lei 11.181/19)
    ADE_11181         -> ADEs incidentes (Anexo III)
    CLASSIFICACAO_VIARIA_11181 -> via mais próxima e sua classificação (Anexos V/VI)

Limitações conhecidas (v0 do motor — NÃO usar comercialmente ainda):
    - Sem camada do Anexo II (estrutura ambiental): TO/TP não são emitidas.
    - Sem setores internos de ADE: exceções que dependem de setor viram alerta.
    - Sem camadas de OUC/PVP/conexões de fundo de vale: emitido apenas aviso genérico.
    - "Via do lote" = via mais próxima do ponto; para lotes de esquina, conferir manualmente.
"""
import sys, json, argparse
import re
from pathlib import Path

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8")

import geopandas as gpd
import pandas as pd
from shapely import make_valid
from shapely.geometry import Point
from shapely.ops import unary_union

from geocode import endereco_para_latlon, GeocodeError
from db_lotes import conectar_lotes, conectar_indice, lote_mais_proximo, registros_indice_por_nulotctm

BASE = Path(__file__).resolve().parent.parent
GEO = BASE / "data" / "geo"
CACHE = GEO / "_cache"
PARAMS = BASE / "data" / "params"

CRS_DADOS = "EPSG:31983"

# distância máx. (m) do lote CTM mais próximo p/ considerar "identificado com confiança"
LIMIAR_LOTE_M = 20
# distância máx. (m) de uma aresta do lote a uma via p/ contar como testada
LIMIAR_CONFRONTO_M = 15
# só quando NENHUMA aresta passa no limiar acima (avenida larga: o eixo fica longe do lote)
LIMIAR_AMPLIADO_M = 35

# ADEs cujas exceções dependem de setor interno que ainda não temos mapeado
ADES_COM_SETOR = {
    "ADE Avenida do Contorno", "ADE Bacia da Pampulha", "ADE Pampulha",
    "ADE Buritis", "ADE Sao Bento", "ADE Regiao da Lagoinha",
    "ADE Santa Tereza", "ADE Venda Nova", "ADE Mirantes",
}


# Camadas pequenas que vão junto com o código (data/camadas_extra/, versionada no
# Git). Servem de reserva quando o pacote de dados do deploy (dados_producao.zip)
# não as traz: foi assim que a proteção cultural ficou de fora da produção.
EXTRA = BASE / "data" / "camadas_extra"


def _cache_ou_none(nome_parquet: str):
    caminho = CACHE / nome_parquet
    if not caminho.exists():
        caminho = EXTRA / nome_parquet
    if not caminho.exists():
        return None
    if nome_parquet.endswith(".parquet") and nome_parquet != "INDICE_CADASTRAL.parquet":
        return gpd.read_parquet(caminho)
    return pd.read_parquet(caminho)


def carregar_camadas():
    zon = gpd.read_file(GEO / "ZONEAMENTO_11181" / "ZONEAMENTO_11181.shp")
    ade = gpd.read_file(GEO / "ADE_11181" / "ADE_11181.shp")
    via = gpd.read_file(GEO / "CLASSIFICACAO_VIARIA_11181" / "CLASSIFICACAO_VIARIA_11181.shp")
    extras = {
        "tp": gpd.read_file(GEO / "TAXA_PERMEABILIDADE_11181" / "TAXA_PERMEABILIDADE_11181.shp"),
        "fundo_vale": gpd.read_file(GEO / "CONEXAO_FUNDO_VALE" / "CONEXAO_FUNDO_VALE.shp"),
        "ade_amb": gpd.read_file(GEO / "ADE_INTERESSE_AMBIENTAL_11181" / "ADE_INTERESSE_AMBIENTAL_11181.shp"),
        "conexao_verde": gpd.read_file(GEO / "CONEXAO_VERDE_11181" / "CONEXAO_VERDE_11181.shp"),
    }

    # lote_ctm e indice_cadastral NÃO carregam mais o arquivo inteiro na RAM
    # (eram ~562MB e ~180MB) — viram conexões DuckDB read-only, consultadas
    # sob demanda por ponto/chave (engine/db_lotes.py). Ver CLAUDE.md.
    con_lotes = conectar_lotes()
    if con_lotes is None:
        print("AVISO: data/geo/_cache/lotes.duckdb não encontrado — "
              "rode 'python scripts/preparar_dados.py'. Testada/área real ficará indisponível.",
              file=sys.stderr)
    extras["lote_ctm"] = con_lotes
    extras["centralidade"] = _cache_ou_none("CENTRALIDADE_LOCAL.parquet")
    extras["recuo"] = _cache_ou_none("RECUO_ALINHAMENTO.parquet")
    extras["indice_cadastral"] = conectar_indice()
    extras["ade_setores"] = _cache_ou_none("ADE_SETORES.parquet")
    extras["bairro_oficial"] = _cache_ou_none("BAIRRO_OFICIAL.parquet")
    extras["bairro_popular"] = _cache_ou_none("BAIRRO_POPULAR.parquet")
    extras["proj_viario"] = _cache_ou_none("PROJ_VIARIO_PRIOR.parquet")
    # proteção cultural (3 esferas) e APP — shapefiles convertidos por
    # scripts/preparar_dados.py:shp_parquet (encoding do .dbf corrigido lá)
    extras["prot_iphan"] = _cache_ou_none("PROTECAO_CULTURAL_IPHAN.parquet")
    extras["prot_iepha"] = _cache_ou_none("PROTECAO_CULTURAL_IEPHA.parquet")
    extras["prot_cdpcm"] = _cache_ou_none("PROTECAO_CULTURAL_CDPCM.parquet")
    extras["app"] = _cache_ou_none("APP.parquet")

    # construção existente: SÓ o caminho, sem carregar na memória — a
    # consulta lê o Parquet por lote (ver db_lotes.edificacoes_por_lote)
    from db_lotes import CACHE as _CACHE_DB
    for chave, nome in (("edificacao", "EDIFICACAO.parquet"),
                        ("projetos", "PROJETOS_APROVADOS.parquet")):
        caminho = _CACHE_DB / nome
        extras[chave] = caminho if caminho.exists() else None

    return zon, ade, via, extras


def localizar_lote(ponto, con_lotes, limiar_m: float = LIMIAR_LOTE_M):
    """Acha o lote CTM mais próximo do ponto, consultando o DuckDB indexado
    (não carrega mais o arquivo inteiro na memória). None se não houver
    conexão ou se a distância exceder o limiar (lote não identificado com
    confiança)."""
    achado = lote_mais_proximo(con_lotes, ponto.x, ponto.y, limiar_m)
    if achado is None:
        return None
    poly = achado["poly"]
    if poly.geom_type == "MultiPolygon":
        poly = max(poly.geoms, key=lambda g: g.area)
    # orientação CANÔNICA (sentido anti-horário) — precisa ser feita uma
    # única vez aqui, porque calcular_testadas() e preparar_desenho_lote()
    # dependem dos MESMOS índices de aresta pra combinar via/AF com o
    # polígono; reorientar depois quebraria essa correspondência.
    from shapely.geometry.polygon import orient
    poly = orient(poly, sign=1.0)
    return {"row": achado["row"], "poly": poly, "distancia_m": achado["distancia_m"]}


def _paralela_o_bastante(edge_dx, edge_dy, edge_len, via_geom, ponto_medio, limiar_cos=0.66):
    """True se a aresta do lote correr aprox. paralela à via no ponto mais
    próximo (tangente local, passo de 2m). Sem isso, uma aresta LATERAL do
    lote (perpendicular à rua) que por acaso caia perto da via entra na soma
    da testada e infla o valor pro tamanho do lado comprido — bug real
    encontrado testando lotes estreitos e profundos (comuns em BH)."""
    if edge_len == 0:
        return False
    proj = via_geom.project(ponto_medio)
    passo = 2.0
    p_a = via_geom.interpolate(max(proj - passo, 0))
    p_b = via_geom.interpolate(min(proj + passo, via_geom.length))
    vdx, vdy = p_b.x - p_a.x, p_b.y - p_a.y
    vlen = (vdx ** 2 + vdy ** 2) ** 0.5
    if vlen == 0:
        return False
    cos = abs((edge_dx * vdx + edge_dy * vdy) / (edge_len * vlen))
    return cos > limiar_cos


def calcular_testadas(poly, via, limiar_confronto_m: float = LIMIAR_CONFRONTO_M):
    """Decompõe o contorno do lote em arestas e atribui cada uma à via mais
    próxima; agrupa por via (só as dentro do limiar E paralelas à via —
    arestas laterais/de fundo são descartadas, mesmo se estiverem perto).
    Guarda também QUAIS arestas (índices) e a via em si de cada grupo —
    necessário pra desenhar o envelope com AF por rua em lotes de esquina
    (cada rua pode ter classificação/AF diferente). Vias muito longe do
    lote inteiro já são descartadas antes, por bbox, pra não testar contra
    440k trechos."""
    coords = list(poly.exterior.coords)
    via_prox = via[via.distance(poly) < limiar_confronto_m + 10]

    from shapely.geometry import LineString
    grupos = {}  # nome -> {comprimento_m, via (row), indices_arestas}
    for i in range(len(coords) - 1):
        p0, p1 = coords[i], coords[i + 1]
        seg = LineString([p0, p1])
        if seg.length < 0.3 or via_prox.empty:
            continue
        meio = seg.interpolate(0.5, normalized=True)
        dists = via_prox.distance(meio)
        idx_min = dists.idxmin()
        if dists.loc[idx_min] >= limiar_confronto_m:
            continue
        v = via_prox.loc[idx_min]
        edx, edy = p1[0] - p0[0], p1[1] - p0[1]
        if not _paralela_o_bastante(edx, edy, seg.length, v.geometry, meio):
            continue
        nome = f"{v['TP_LOG']} {v['NO_LOG']}"
        if nome not in grupos:
            grupos[nome] = {"comprimento_m": 0.0, "via": v, "indices_arestas": []}
        grupos[nome]["comprimento_m"] += seg.length
        grupos[nome]["indices_arestas"].append(i)

    estimada = False
    if not grupos:
        grupos = _frente_estimada(poly, via)
        estimada = bool(grupos)

    testadas = [
        {
            "rua": nome, "comprimento_m": round(g["comprimento_m"], 1),
            "classificacao": g["via"].get("CLASSIFICA"),
            "faixa_largura": g["via"].get("DESCRICAO_"),
            "indices_arestas": g["indices_arestas"],
            **({"estimada": True} if estimada else {}),
        }
        for nome, g in sorted(grupos.items(), key=lambda x: -x[1]["comprimento_m"])
    ]
    return {"testadas": testadas, "geometria_complexa": len(testadas) > 2}


def _frente_estimada(poly, via, limiar_m: float = LIMIAR_AMPLIADO_M) -> dict:
    """Segunda tentativa, só para lote sem nenhuma testada: procura UMA rua mais longe,
    exigindo que a aresta esteja voltada para ela (paralela, do lado de fora e sem o
    caminho até o eixo atravessar o próprio lote). Na dúvida devolve vazio.
    `poly` precisa estar no sentido anti-horário."""
    from shapely.geometry import LineString
    from shapely.ops import nearest_points

    via_prox = via[via.distance(poly) < limiar_m]
    if via_prox.empty:
        return {}
    coords = list(poly.exterior.coords)
    candidatas = []  # (distância, nome, comprimento, via, índice da aresta)
    for i in range(len(coords) - 1):
        p0, p1 = coords[i], coords[i + 1]
        seg = LineString([p0, p1])
        if seg.length < 0.3:
            continue
        meio = seg.interpolate(0.5, normalized=True)
        dists = via_prox.distance(meio)
        idx = dists.idxmin()
        dist = dists.loc[idx]
        if dist >= limiar_m or dist == 0:
            continue
        v = via_prox.loc[idx]
        dx, dy = p1[0] - p0[0], p1[1] - p0[1]
        if not _paralela_o_bastante(dx, dy, seg.length, v.geometry, meio, limiar_cos=0.8):
            continue
        alvo = nearest_points(meio, v.geometry)[1]
        # normal externa de um polígono anti-horário: (dy, -dx)
        cos_fora = (dy * (alvo.x - meio.x) - dx * (alvo.y - meio.y)) / (seg.length * dist)
        if cos_fora < 0.7 or LineString([meio, alvo]).intersection(poly).length > 0.5:
            continue
        candidatas.append((dist, f"{v['TP_LOG']} {v['NO_LOG']}", seg.length, v, i))
    if not candidatas:
        return {}
    menor, nome, *_ = min(candidatas, key=lambda c: c[0])
    mesma = [c for c in candidatas if c[1] == nome and c[0] <= menor + 4]
    return {nome: {"comprimento_m": sum(c[2] for c in mesma), "via": mesma[0][3],
                   "indices_arestas": [c[4] for c in mesma]}}


# Tabela 11 do Anexo XII: TP mínima -> TO máxima
TP_PARA_TO = {95.0: "3%", 70.0: "25%", 30.0: "60%", 20.0: "80%"}


def regras_especiais(sigla, ades, setor, area_m2=None):
    """Anexo XII: ADE e Zeis/Aeis que prevalecem sobre a regra geral (t.3.1, t.4, t.5; Lei art. 91).
    Na dúvida (esquina, setor não identificado), fica o valor mais restritivo, com a ressalva."""
    z = (sigla or "").upper().replace("_", "-")   # a camada traz "AEIS_2"
    zeis, aeis = z.startswith("ZEIS"), z.startswith("AEIS")
    ades = ades or []
    barragem = "ADE Barragem Santa Lucia" in ades
    grande = barragem and bool(area_m2) and area_m2 >= 1000
    out = {"af_piso": None, "af_aviso": None, "amd_texto": None, "amd_teto": None,
           "amd_aviso": None, "lat_piso": None, "lat_aviso": None, "alt_max": None, "alt_aviso": None}

    pisos = []
    if "ADE Cidade Jardim" in ades:
        pisos.append(10.0)
        out["af_aviso"] = "ADE Cidade Jardim: 10 m. Se o lote for de esquina, a lei admite 5 m."
    if "ADE Pampulha" in ades or "ADE Trevo" in ades or grande:
        pisos.append(5.0)
    out["af_piso"] = max(pisos) if pisos else None
    if not pisos:
        if zeis or aeis:
            out["af_aviso"] = ("Zeis/Aeis: o afastamento frontal é dispensado para edificação de até 13 m "
                               "(nas Aeis, enquanto não houver plano de regularização). O número vale acima disso.")
        elif barragem:
            out["af_aviso"] = "ADE Barragem Santa Lúcia: 5 m se a edificação passar de 15 m ou o terreno tiver 1.000 m² ou mais."

    vedada = [a for a in ("ADE Pampulha", "ADE Cidade Jardim", "ADE Trevo", "ADE Santa Tereza") if a in ades]
    contorno = "ADE Avenida do Contorno" in ades
    if vedada:
        out["amd_texto"] = "Vedada"
        out["amd_aviso"] = "Não se pode construir sobre as divisas laterais e de fundos (" + ", ".join(vedada) + ")."
        if "ADE Santa Tereza" in vedada:
            out["amd_aviso"] += " Santa Tereza: só encostando em vizinho já construído na divisa, até a altura dele."
        if "ADE Pampulha" in vedada:
            out["amd_aviso"] += " Pampulha: há exceção para cultura, turismo, esporte e lazer."
    elif "ADE Regiao da Lagoinha" in ades or (contorno and any(s in (setor or "") for s in ("Floresta", "Residencial Central"))):
        out["amd_teto"] = 5.0
        out["amd_aviso"] = "Regra própria da ADE: 5 m."
    elif contorno and not setor:
        out["amd_teto"] = 5.0
        out["amd_aviso"] = "ADE Av. do Contorno: setor não identificado. Mostramos 5 m, o menor dos setores; confira."
    elif zeis:
        out["amd_texto"] = "13 m"
        out["amd_aviso"] = "Zeis: vale para edificação de até 13 m de altura; acima disso, regra geral."
    elif contorno:
        out["amd_aviso"] = "A ADE Av. do Contorno tem regras próprias por setor. Confira."

    if "ADE Pampulha" in ades or "ADE Cidade Jardim" in ades or grande:
        out["lat_piso"] = 3.0
        out["lat_aviso"] = ("Regra de ADE: fundos com 3,0 m no mínimo; laterais podem variar com a testada. "
                            "O estudo usa 3,0 m em todos os lados (lado seguro).")
        if "ADE Pampulha" not in ades and "ADE Cidade Jardim" not in ades:   # só a Barragem, terreno de 1.000 m² ou mais (t.4)
            out["lat_aviso"] = "ADE Barragem Santa Lúcia, terreno de 1.000 m² ou mais: laterais e fundos de 3,0 m no mínimo."
    elif barragem:
        out["lat_aviso"] = "ADE Barragem Santa Lúcia: 3,0 m se a edificação passar de 15 m ou o terreno tiver 1.000 m² ou mais."
    elif zeis:
        out["lat_aviso"] = "Zeis: até 13 m de altura a lei admite 0,9 m; o estudo usa a regra geral (lado seguro)."

    # Anexo XII, t.4: Hipercentro, fundos com 5,0 m no mínimo
    if contorno and "Hipercentro" in (setor or ""):
        out["lat_piso"] = max(out["lat_piso"] or 0, 5.0)
        out["lat_aviso"] = ("Hipercentro: fundos com 5,0 m no mínimo (diâmetro de iluminação do Código de Edificações). "
                            "Laterais sem abertura são dispensadas. O estudo usa 5,0 m em todos os lados (lado seguro).")
    elif contorno and not setor:
        out["lat_aviso"] = "ADE Av. do Contorno: setor não identificado. No Hipercentro os fundos têm 5,0 m no mínimo."

    # Anexo XII, t.12: limite de altimetria em metros, medido do terreno
    limites = []
    for nome in ("ADE Cidade Jardim", "ADE Pampulha", "ADE Trevo", "ADE Primeiro de Maio"):
        if nome not in ades:
            continue
        m = 7.0 if nome == "ADE Primeiro de Maio" else 9.0
        if nome == "ADE Trevo" and (aeis or z == "AGEUC"):
            m = 12.0
        limites.append((m, nome))
    if limites:
        m, nome = min(limites)
        out["alt_max"] = m
        out["alt_aviso"] = f"{nome}: nenhuma parte da edificação acima de {m:g} m (Anexo XII, tabela 12)."
        if nome == "ADE Pampulha":
            out["alt_aviso"] += " Caixa de escada, casa de máquinas, elevador, caixa d'água e barrilete não contam."
        texto = out["amd_texto"] or ""
        if texto.endswith(" m") and float(texto[:-2]) > m:
            out["amd_texto"] = f"{m:g} m"
            out["amd_aviso"] += f" A altimetria da ADE limita a {m:g} m."
        if out["amd_teto"] or not out["amd_texto"]:
            out["amd_teto"] = min(out["amd_teto"] or m, m)
    elif any(a in ades for a in ("ADE Regiao da Lagoinha", "ADE Santa Tereza", "ADE Venda Nova", "ADE Mirantes")):
        out["alt_aviso"] = ("Esta ADE tem limite de altimetria que varia por setor ou rua (Anexo XII, tabela 12). "
                            "Não verificado aqui: confira antes de projetar.")
    return out


# Anexo XII: t.10 (CA) e t.11, nota 6 (TP/TO), até o Plano de Estruturação Ambiental; Lei 11.181 art. 90, II e art. 91
FUNDO_VALE_INTEIRO, FUNDO_VALE_MINIMO = 0.95, 0.01


def fracao_fundo_vale(camada, poly, ponto):
    """(fração do lote em conexão de fundo de vale, ponto dentro). Sem lote: 1.0 ou 0.0 pelo ponto."""
    ponto_dentro = bool(camada.contains(ponto).any())
    if poly is None or not poly.area:
        return (1.0 if ponto_dentro else 0.0), ponto_dentro
    lote = make_valid(poly)
    partes = [make_valid(g).intersection(lote) for g in camada[camada.intersects(lote)].geometry]
    return (unary_union(partes).area / lote.area if partes else 0.0), ponto_dentro


def tp_por_area(linhas, area_m2):
    """[(tp, mensagem)] sobrepostas no ponto -> a que vale para o lote. A PBH traz duas feições (ex.: 20 e 10)
    e diz na mensagem qual vale até N m². Sem área do lote, fica a mais exigente."""
    vals = [(v, m) for v, m in linhas if v == v]
    if not vals:
        return None, None
    msg = next((m for _, m in vals if isinstance(m, str) and m.strip()), None)
    # "... ou 10% para terrenos com área menor ou igual a 360m²": o mapa pode trazer só a feição de 20%
    achado = re.search(r"(\d+)\s*% para terrenos com área menor ou igual a\s*([\d.]+)\s*m", msg or "")
    if area_m2 and achado and area_m2 <= float(achado.group(2).replace(".", "")):
        return float(achado.group(1)), msg
    return max(v for v, _ in vals), msg


def aplicar_pampulha(ficha: dict, ades, setores, sigla, centralidade) -> None:
    """Anexo XII, t.10, exceções da Pampulha que dependem do setor. Setor não identificado = sem número."""
    ca = ficha.get("coef_aproveitamento")
    if not ca:
        return
    if "ADE Bacia da Pampulha" in ades:
        do_bacia = [s for s in setores if "Bacia da Pampulha" in s]
        setor = 1 if any("Setor 1" in s for s in do_bacia) else 2 if any("Setor 2" in s for s in do_bacia) else 3 if do_bacia else None
        if setor is None:
            # o próprio mapa de setores da Prefeitura não cobre ~70% da bacia: o número fica, com a ressalva junto
            ficha["coef_aproveitamento"] = dict(ca, obs="ADE Bacia da Pampulha: não há setor mapeado para este lote. Se ele for do setor 1 ou 2, o CA básico cai para 0,3 ou 0,6 e não há CA máximo nem de centralidade. Confirme na Prefeitura.")
        elif setor in (1, 2):
            especial = centralidade or sigla.upper().startswith(("AGEUC", "AEIS")) or (setor == 2 and sigla.upper().startswith("AGEE"))
            teto = 1.0 if especial else (0.3 if setor == 1 else 0.6)
            bas = ca.get("ca_bas")
            ficha["coef_aproveitamento"] = dict(ca, ca_max=None, ca_cent=None,
                ca_bas=min(bas, teto) if isinstance(bas, (int, float)) else bas,
                obs=f"ADE Bacia da Pampulha, setor {setor}: CA básico {str(teto).replace('.', ',')}; não há CA máximo nem de centralidade.")
    if "ADE Pampulha" in ades:
        atual = dict(ficha["coef_aproveitamento"], ca_cent=None)
        if any("Setor Lagoa da Pampulha" in s for s in setores):
            atual["qt_m2_un"] = None
            atual["obs"] = " ".join(filter(None, [atual.get("obs"), "Setor Lagoa da Pampulha: a quota é a área do terreno (uma unidade por lote)."]))
        ficha["coef_aproveitamento"] = atual


def aplicar_fundo_vale(ficha: dict, fracao: float) -> str | None:
    """Ajusta CA e TP/TO quando o lote inteiro está na conexão; parcial só avisa. Devolve o texto da exceção."""
    if fracao < FUNDO_VALE_MINIMO:
        return None
    regra = "TP 70% / TO 25% e CAbas restrito a 0,5 (sem CAmin, CAmax e CAcent) até o PEA (Anexo XII, t.10 e t.11)"
    if fracao < FUNDO_VALE_INTEIRO:
        return (f"Só parte do lote ({max(1, round(100 * fracao))}%) está na conexão: nessa parte valem {regra}. "
                "Os valores em destaque são os do restante do terreno, NÃO os dessa parte.")

    ca = ficha.get("coef_aproveitamento")
    if ca:
        ca = dict(ca, ca_min=None, ca_max=None, ca_cent=None)
        bas = ca.get("ca_bas")
        if isinstance(bas, (int, float)):
            ca["ca_bas"] = min(bas, 0.5)
        elif "0,05" not in str(bas):  # PA-1 ("0,3 privado / 0,05 público") já é menor que 0,5: fica o texto dela
            ca["ca_bas"] = 0.5
        obs_vale = "Conexão de fundo de vale: CAbas restrito a 0,5; não se aplicam CAmin, CAmax nem CAcent até o PEA."
        # o texto da PA-1 ficou: a obs dela (privado / público) continua junto, não é sobrescrita
        manteve = not isinstance(bas, (int, float)) and "0,05" in str(bas)
        antiga = str(ca.get("obs") or "").strip()
        ca["obs"] = (antiga.rstrip(".") + ". " + obs_vale) if (manteve and antiga) else obs_vale
        ficha["coef_aproveitamento"] = ca
    ficha["fundo_vale"] = True

    if ficha.get("taxa_permeabilidade_min") == "95%":
        # o mapa pede mais que a regra do fundo de vale: não escolhemos sozinhos
        del ficha["taxa_permeabilidade_min"], ficha["taxa_ocupacao_max"]
        ficha.pop("tp_observacao", None)
        ficha["tp_motivo"] = ("Conexão de fundo de vale (TP 70% / TO 25%) sobre área que o mapa marca com TP 95%. "
                              "Confirme na Prefeitura qual vale.")
    else:
        ficha["taxa_permeabilidade_min"], ficha["taxa_ocupacao_max"] = "70%", "25%"
        ficha["tp_observacao"] = ("Conexão de fundo de vale: vale até o Plano de Estruturação Ambiental (PEA) "
                                  "e prevalece sobre o zoneamento.")
    return regra


def consultar(lat: float, lon: float, zon, ade, via, extras=None) -> dict:
    ponto = gpd.GeoSeries([Point(lon, lat)], crs="EPSG:4326").to_crs(CRS_DADOS).iloc[0]

    r = {"entrada": {"lat": lat, "lon": lon}, "alertas": []}

    # 1. Zoneamento (ponto em polígono)
    hit = zon[zon.contains(ponto)]
    if hit.empty and extras and extras.get("lote_ctm") is not None:
        # lote na divisa do município: o ponto cai fora do zoneamento, mas parte do terreno está dentro
        achado = localizar_lote(ponto, extras["lote_ctm"])
        if achado is not None and achado["poly"].distance(ponto) < 0.5:
            partes = zon[zon.intersects(achado["poly"])]
            if not partes.empty:
                areas = partes.geometry.apply(lambda g: make_valid(g).intersection(achado["poly"]).area)
                if areas.max() > 0.01 * achado["poly"].area:
                    hit = partes.loc[[areas.idxmax()]]
                    ponto = make_valid(hit.geometry.iloc[0]).intersection(achado["poly"]).representative_point()
                    r["alertas"].append(f"Só parte deste lote ({round(100 * areas.sum() / achado['poly'].area)}%) está dentro do zoneamento de Belo Horizonte "
                                        "(divisa do município). Os parâmetros valem para essa parte; confirme o resto na Prefeitura.")
    if hit.empty:
        r["alertas"].append("Ponto fora de qualquer polígono de zoneamento — endereço fora de BH ou em área não mapeada.")
        r["zoneamento"] = None
        return r
    r["zoneamento"] = {
        "sigla": hit.iloc[0]["SIGLA_TIPO"],
        "descricao": hit.iloc[0]["DESC_TIPO_"],
    }

    # 2. ADEs incidentes (pode haver mais de uma sobreposta)
    ades_hit = ade[ade.contains(ponto)]
    r["ades"] = ades_hit["NOME_ADE"].tolist()

    # setor interno da ADE (Anexo VII) — identificado por geometria quando a
    # camada existe; antes disso, tudo virava alerta genérico "não identificado"
    setores_ade = extras.get("ade_setores") if extras else None
    r["ade_setor_nome"] = None
    setores_no_ponto = []
    if setores_ade is not None and not setores_ade.empty:
        setor_hit = setores_ade[setores_ade.contains(ponto)]
        if not setor_hit.empty:
            setores_no_ponto = [str(n) for n in setor_hit["NOME_SETOR_ADE"]]
            r["ade_setor_nome"] = setor_hit.iloc[0]["NOME_SETOR_ADE"]

    for nome in r["ades"]:
        if nome in ADES_COM_SETOR:
            if r["ade_setor_nome"]:
                r["alertas"].append(
                    f"'{nome}' possui setores internos — setor identificado: \"{r['ade_setor_nome']}\". "
                    "Confira no Anexo VII se há regra específica para esse setor (ainda não automatizado item a item)."
                )
            else:
                r["alertas"].append(
                    f"'{nome}' possui SETORES internos com regras distintas; o setor deste lote não pôde ser identificado (fora da camada de setores). Conferir manualmente o Anexo VII."
                )

    # 2b. Bairro oficial/popular e Projeto Viário Prioritário
    bo = extras.get("bairro_oficial") if extras else None
    if bo is not None and not bo.empty:
        hit_bo = bo[bo.contains(ponto)]
        r["bairro_oficial"] = hit_bo.iloc[0]["NOME"] if not hit_bo.empty else None
        # "Seção Urbana/Suburbana": o NOME curto se repete; o habite-se (aba Mercado) usa o nome completo
        tp = str(hit_bo.iloc[0].get("TIPO") or "") if not hit_bo.empty else ""
        if tp.startswith("Seção "):
            r["bairro_oficial_secao"] = f"{r['bairro_oficial']} {tp}"
    else:
        r["bairro_oficial"] = None
    bp = extras.get("bairro_popular") if extras else None
    if bp is not None and not bp.empty:
        hit_bp = bp[bp.contains(ponto)]
        r["bairro_popular"] = hit_bp.iloc[0]["NOME"] if not hit_bp.empty else None
    else:
        r["bairro_popular"] = None
    pv = extras.get("proj_viario") if extras else None
    if pv is not None and not pv.empty and not pv[pv.contains(ponto)].empty:
        r["alertas"].append("Lote atingido por Projeto Viário Prioritário — pode haver previsão de desapropriação/alargamento; conferir na PBH.")

    # 3. Via mais próxima (aprox. da via do lote)
    dist = via.distance(ponto)
    idx = dist.idxmin()
    v = via.loc[idx]
    r["via_mais_proxima"] = {
        "nome": f"{v['TP_LOG']} {v['NO_LOG']}",
        "classificacao": v["CLASSIFICA"],
        "faixa_largura": v.get("DESCRICAO_"),
        "distancia_m": round(float(dist.loc[idx]), 1),
    }
    if dist.loc[idx] > 40:
        r["alertas"].append("Via mais próxima a mais de 40 m do ponto — geocodificação pode ter caído no meio da quadra; confira a via correta.")

    # 3b. Lote real (CTM): área, testadas por rua confrontante, Centralidade
    # Local, Conexão Verde e proximidade de recuo de alinhamento
    r["lote_real"] = None
    poly_lote = None  # guardado pro passo 3c (proteção cultural / APP)
    if extras and extras.get("lote_ctm") is not None:
        achado = localizar_lote(ponto, extras["lote_ctm"])
        if achado is None:
            r["alertas"].append("Lote não identificado com confiança na base cadastral (CTM) — testada e área do estudo interativo ficam manuais.")
        else:
            poly = poly_lote = achado["poly"]
            testada_info = calcular_testadas(poly, via)
            area_oficial = achado["row"].get("AREA_M2")
            lote_real = {
                "nulotctm": achado["row"].get("NULOTCTM"),
                "area_m2": float(area_oficial) if area_oficial is not None else round(poly.area, 1),
                "testadas": testada_info["testadas"],
                "geometria_complexa": testada_info["geometria_complexa"],
                "distancia_m": achado["distancia_m"],
            }
            if testada_info["geometria_complexa"]:
                # NÃO é mais "complexo demais": desde 08/2026 o recuo por
                # diferença de buffers trata qualquer número de frentes
                # (testado em lotes de 3 a 5 ruas). O aviso agora serve pra
                # explicar por que há vários afastamentos frontais, não pra
                # dizer que o cálculo falhou.
                r["alertas"].append(
                    f"Lote confronta com {len(testada_info['testadas'])} vias — cada frente "
                    "tem seu próprio afastamento frontal, conforme a classificação da via; "
                    "confira a lista de frentes na ficha."
                )
            if extras.get("centralidade") is not None:
                lote_real["centralidade_local"] = not extras["centralidade"][extras["centralidade"].contains(ponto)].empty
            if extras.get("conexao_verde") is not None:
                lote_real["conexao_verde"] = not extras["conexao_verde"][extras["conexao_verde"].contains(ponto)].empty
            r["lote_real"] = lote_real

    if extras and extras.get("recuo") is not None and not extras["recuo"].empty:
        recuo_prox = extras["recuo"][extras["recuo"].distance(ponto) < 15]
        if not recuo_prox.empty:
            trecho = recuo_prox.iloc[0]
            largura = trecho.get("LARGURA_FINAL_TRECHO")
            r["alertas"].append(
                f"Lote próximo a trecho com previsão de recuo de alinhamento "
                f"(largura final prevista: {largura} m) — conferir Planta de Parcelamento."
            )

    # 3c. Proteção cultural (federal/estadual/municipal) e APP.
    # Usa o POLÍGONO do lote quando ele foi identificado (uma APP ou um
    # perímetro de tombamento pode pegar só parte do terreno e ainda assim
    # incidir — é como o SIURBE reporta, "lote inserido em"); cai pro ponto
    # quando não há lote confiável.
    alvo = poly_lote if poly_lote is not None else ponto
    r["protecao_cultural"] = []
    r["interesse_cultural"] = []
    r["app"] = []
    if extras:
        for chave, esfera in (("prot_iphan", "Federal (IPHAN)"),
                              ("prot_iepha", "Estadual (IEPHA)"),
                              ("prot_cdpcm", "Municipal (CDPCM-BH)")):
            camada = extras.get(chave)
            if camada is None or camada.empty:
                continue
            for _, linha in camada[camada.intersects(alvo)].iterrows():
                if linha.get("DESC_TIPO_") == "Área de Interesse Cultural":
                    r["interesse_cultural"].append(linha.get("NOME_AREA_"))
                    continue
                r["protecao_cultural"].append({
                    "esfera": esfera,
                    "tipo": linha.get("DESC_TIPO_"),
                    "nome": linha.get("NOME_AREA_"),
                })
        app = extras.get("app")
        if app is not None and not app.empty:
            atingidas = app[app.intersects(alvo)]
            # agrupa por classificação (um lote pode cruzar vários polígonos
            # da mesma classe — ex. dois trechos de curso d'água)
            for classe in sorted(set(atingidas["CLASSIFICA"].dropna())):
                r["app"].append({"classificacao": classe})

    # CAMADA AUSENTE NÃO É "NÃO INCIDE". Em 03/11/2026 achamos que o pacote de
    # dados publicado (dados_producao.zip) não tinha as 3 camadas de proteção
    # cultural nem a APP: o laço acima pulava em silêncio e a ficha afirmava
    # "Não" para qualquer lote. Aqui registramos o que realmente foi consultado
    # para a ficha poder dizer "não verificado" em vez de "Não".
    camadas_ok = {k: bool(extras) and extras.get(k) is not None
                  for k in ("prot_iphan", "prot_iepha", "prot_cdpcm", "app")}
    r["camadas_disponiveis"] = camadas_ok
    if not all(camadas_ok[k] for k in ("prot_iphan", "prot_iepha", "prot_cdpcm")):
        r["alertas"].append(
            "Proteção cultural não verificada — a camada de dados não está disponível "
            "neste servidor. Confirme no BHMap ou no SIURBE antes de decidir."
        )
    if not camadas_ok["app"]:
        r["alertas"].append(
            "Área de Preservação Permanente (APP) não verificada — a camada de dados "
            "não está disponível neste servidor. Confirme no BHMap ou no SIURBE."
        )

    if r["protecao_cultural"]:
        r["alertas"].append(
            "Lote em área de proteção cultural — há diretrizes específicas de "
            "altimetria, afastamento e fachada que prevalecem sobre a regra geral; "
            "o licenciamento passa pelo órgão de patrimônio."
        )
    if r["app"]:
        r["alertas"].append(
            "Lote atingido por Área de Preservação Permanente (APP) — a APP é "
            "não edificável e reduz a área aproveitável; exige análise ambiental."
        )

    # 4. Parâmetros pela sigla
    ca = json.loads((PARAMS / "ca_quota.json").read_text(encoding="utf-8"))
    af = json.loads((PARAMS / "afastamentos_alturas.json").read_text(encoding="utf-8"))

    sigla = r["zoneamento"]["sigla"]
    ficha = {}

    linha_ca = ca["regra_geral"].get(sigla)
    if linha_ca is None:
        r["alertas"].append(f"Sigla '{sigla}' sem linha correspondente no banco de CA — mapear.")
    elif any(v == "VERIFICAR" for v in map(str, linha_ca.values())):
        r["alertas"].append(f"Parâmetros de CA para '{sigla}' ainda não conferidos no documento oficial (marcados VERIFICAR).")
        ficha["coef_aproveitamento"] = linha_ca
    else:
        ficha["coef_aproveitamento"] = linha_ca

    classe_via = r["via_mais_proxima"]["classificacao"]
    af_geral = af["afastamento_frontal"]["regra_geral_por_via"].get(classe_via, "classificação de via não mapeada")
    ficha["afastamento_frontal_m"] = af_geral
    ficha["afastamentos_laterais_fundos"] = af["afastamentos_laterais_fundos"]["regra_geral"]
    ficha["altura_maxima_divisa"] = af["altura_maxima_divisa"]["regra_geral"]

    # 5. Exceções por ADE — aplicadas de forma conservadora: mostradas, nunca silenciosas
    excecoes = []
    for nome in r["ades"]:
        for bloco, chave in [("ca_quota", "excecoes_ade"), ("afastamentos", None)]:
            pass
        exc_ca = ca["excecoes_ade"].get(nome)
        if exc_ca:
            excecoes.append({"ade": nome, "tema": "CA/Quota", "regra": exc_ca.get("regra", exc_ca)})
        exc_af = af["afastamento_frontal"]["excecoes_ade"].get(nome)
        if exc_af is not None:
            excecoes.append({"ade": nome, "tema": "Afastamento frontal", "regra": exc_af})
        exc_alt = af["limite_altimetria"]["por_ade"].get(nome)
        if exc_alt is not None:
            excecoes.append({"ade": nome, "tema": "Limite de altimetria", "regra": exc_alt})
    ficha["excecoes_incidentes"] = excecoes

    # 6. TP/TO pela camada do Anexo II + sobreposições ambientais
    if extras:
        tp_hit = extras["tp"][extras["tp"].contains(ponto)]
        if not tp_hit.empty:
            tp_val, msg = tp_por_area([(float(v), m) for v, m in zip(tp_hit["TAXA_PERME"], tp_hit["MENSAGEM_P"])],
                                      (r.get("lote_real") or {}).get("area_m2"))
            if tp_val is None:
                # sem valor: a camada cobre o ponto mas não traz o valor (visto em ZEIS-1). Antes
                # isso virava "nan%" na ficha; agora vira "Não verificado" com aviso.
                r["alertas"].append("Taxa de permeabilidade: a camada oficial cobre este ponto mas não informa o valor. TP/TO não verificadas; confirme na Informação Básica da Prefeitura.")
            else:
                ficha["taxa_permeabilidade_min"] = f"{tp_val:g}%"
                # a TO segue a categoria do mapa (20% -> 80%); o 10% dos lotes pequenos muda só a permeabilidade
                ficha["taxa_ocupacao_max"] = TP_PARA_TO.get(float(tp_hit["TAXA_PERME"].max()), "conferir tabela 11")
                if isinstance(msg, str) and msg.strip():
                    ficha["tp_observacao"] = msg
                if "ADE Cidade Jardim" in r["ades"]:
                    ficha["taxa_ocupacao_max"] = "40% (ADE Cidade Jardim, t.11 nota 5 — prevalece)"
        else:
            r["alertas"].append("Ponto fora da camada de taxa de permeabilidade — TO/TP não determinadas.")

        aplicar_pampulha(ficha, r["ades"], setores_no_ponto, sigla, (r.get("lote_real") or {}).get("centralidade_local"))
        fracao, _ = fracao_fundo_vale(extras["fundo_vale"], poly_lote, ponto)
        regra_fv = aplicar_fundo_vale(ficha, fracao)
        if regra_fv:
            if fracao >= FUNDO_VALE_INTEIRO and ficha.get("taxa_permeabilidade_min"):
                # a lei dá o número: o "não verificada" do mapa de TP deixa de valer
                r["alertas"] = [a for a in r["alertas"]
                                if not a.startswith(("Taxa de permeabilidade:", "Ponto fora da camada de taxa"))]
            excecoes.append({"ade": "Conexão de fundo de vale", "tema": "TP/TO e CA", "regra": regra_fv})
            r["alertas"].append("Conexão de fundo de vale neste lote: " + regra_fv)

        amb = extras["ade_amb"]
        amb_hit = amb[amb.contains(ponto)]
        if not amb_hit.empty:
            nome_amb = amb_hit.iloc[0]["NOME_TIPO_"]
            r["ades"].append(nome_amb)
            r["alertas"].append(f"Ponto em {nome_amb}: TO aplicável a todos os níveis inclusive subsolo (t.11 nota 1); demais diretrizes específicas não automatizadas.")

    # 7. Avisos estruturais do v0
    # (o aviso de setor de ADE já é emitido por ADE, de forma específica, no
    # passo 2 — usando a camada ADE_SETORES quando disponível; não repetir
    # aqui um aviso genérico que hoje seria simplesmente falso.)
    r["alertas"].append("Sobreposição com Operações Urbanas Consorciadas (OUC) não verificada: a camada ainda não foi incorporada.")
    if pv is None:
        r["alertas"].append("Projeto Viário Prioritário não verificado: a camada não está disponível neste servidor.")

    ficha["especiais"] = regras_especiais(sigla, r["ades"], r.get("ade_setor_nome"),
                                          (r.get("lote_real") or {}).get("area_m2"))
    r["ficha"] = ficha
    return r


def formatar(r: dict) -> str:
    L = []
    L.append("=" * 62)
    L.append("FICHA URBANÍSTICA (v0 — validação interna, não usar em projeto)")
    L.append("=" * 62)
    if r.get("zoneamento"):
        z = r["zoneamento"]
        L.append(f"Zoneamento ....... {z['sigla']} — {z['descricao']}")
    L.append(f"ADEs ............. {', '.join(r.get('ades', [])) or 'nenhuma'}")
    if "via_mais_proxima" in r:
        v = r["via_mais_proxima"]
        L.append(f"Via provável ..... {v['nome']} ({v['classificacao']}, {v['faixa_largura']}, a {v['distancia_m']} m)")
    f = r.get("ficha", {})
    if f.get("coef_aproveitamento"):
        c = f["coef_aproveitamento"]
        L.append("Coef. Aproveit. .. " + ", ".join(f"{k}={v}" for k, v in c.items() if k != "obs"))
        if c.get("obs"):
            L.append(f"                   obs: {c['obs']}")
    L.append(f"Afast. frontal ... {f.get('afastamento_frontal_m')}")
    if f.get("taxa_permeabilidade_min"):
        L.append(f"TP mínima ........ {f['taxa_permeabilidade_min']}   |   TO máxima: {f.get('taxa_ocupacao_max')}")
        if f.get("tp_observacao"):
            L.append(f"                   obs: {f['tp_observacao'][:120]}")
    if f.get("excecoes_incidentes"):
        L.append("-" * 62)
        L.append("EXCEÇÕES INCIDENTES (prevalecem sobre a regra geral):")
        for e in f["excecoes_incidentes"]:
            L.append(f"  • [{e['ade']} / {e['tema']}] {e['regra']}")
    if r.get("alertas"):
        L.append("-" * 62)
        L.append("ALERTAS:")
        for a in r["alertas"]:
            L.append(f"  ⚠ {a}")
    return "\n".join(L)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("lat", type=float, nargs="?")
    ap.add_argument("lon", type=float, nargs="?")
    ap.add_argument("--endereco", type=str, help="endereço em BH (usa geocodificação Mapbox em vez de lat/lon)")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    if args.endereco:
        try:
            g = endereco_para_latlon(args.endereco)
        except GeocodeError as e:
            print(f"ERRO de geocodificação: {e}")
            sys.exit(1)
        print(f"[geocodificado: {g['nome_encontrado']}]")
        lat, lon = g["lat"], g["lon"]
    elif args.lat is not None and args.lon is not None:
        lat, lon = args.lat, args.lon
    else:
        ap.error("informe lat lon OU --endereco")

    zon, ade, via, extras = carregar_camadas()
    res = consultar(lat, lon, zon, ade, via, extras)
    if args.json:
        print(json.dumps(res, ensure_ascii=False, indent=2, default=str))
    else:
        print(formatar(res))
