# -*- coding: utf-8 -*-
"""
Geocodificação endereço -> lat/lon via Mapbox Geocoding API v6.
Restrito à bbox de Belo Horizonte para evitar resultados fora da cidade.

Uso:
    python geocode.py "Praça da Liberdade, Belo Horizonte"
"""
import os
import re
import sys
import time
import unicodedata
from collections import deque
from pathlib import Path

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8")

import requests
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

MAPBOX_TOKEN = os.environ.get("MAPBOX_TOKEN")

# bbox aproximado de BH (min_lon, min_lat, max_lon, max_lat)
BH_BBOX = "-44.10,-20.05,-43.85,-19.75"

URL = "https://api.mapbox.com/search/geocode/v6/forward"


class GeocodeError(Exception):
    pass


_TIPOS = {"rua": "rua", "r": "rua", "avenida": "avenida", "av": "avenida", "ave": "avenida",
          "praca": "praca", "pca": "praca", "pc": "praca", "alameda": "alameda", "al": "alameda",
          "travessa": "travessa", "tv": "travessa", "rodovia": "rodovia", "rod": "rodovia",
          "estrada": "estrada", "est": "estrada", "beco": "beco", "bc": "beco", "via": "via"}
_ABREV = {"dr": "doutor", "dra": "doutora", "prof": "professor", "profa": "professora", "pres": "presidente",
          "pe": "padre", "sta": "santa", "sto": "santo", "cel": "coronel", "sen": "senador", "dep": "deputado",
          "gov": "governador", "eng": "engenheiro", "mal": "marechal", "gen": "general", "des": "desembargador",
          "cons": "conselheiro", "visc": "visconde", "brig": "brigadeiro", "maj": "major", "cap": "capitao",
          "ten": "tenente", "sgt": "sargento", "min": "ministro", "ver": "vereador", "n": "nossa", "sra": "senhora"}
_VAZIAS = {"de", "da", "do", "das", "dos", "e"}
# "São Paulo" e "Santa Luzia" ficam de fora: também são bairros de BH (a cidade do Mapbox e a UF ainda filtram).
_OUTRAS_CIDADES = {"contagem", "betim", "nova lima", "sabara", "ribeirao das neves", "ibirite",
                   "vespasiano", "rio de janeiro", "brasilia", "lagoa santa", "brumadinho"}


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[^a-z0-9,\-]+", " ", s).split())


def _tipo_e_nome(rua: str):
    p = re.sub(r"[,\-]", " ", rua).split()
    tipo = _TIPOS.get(p[0]) if len(p) > 1 else None
    if tipo:
        p = p[1:]
    return tipo, {_ABREV.get(w, w) for w in p if w not in _VAZIAS}


def separar_digitado(texto: str):
    """"Rua X, 123, Bairro, Cidade" -> (rua, número ou None, demais partes), tudo normalizado."""
    partes = [p.strip() for p in re.split(r",| - ", _norm(texto)) if p.strip()]
    if not partes:
        return "", None, []
    rua, numero, resto = partes[0], None, partes[1:]
    m = re.match(r"(.+?)\s+(?:n |numero |no )?(\d+)[a-z]?\b(?! de\b)(.*)$", rua)
    if m and _TIPOS.get(m.group(1)) is None:     # "Rua 7" é nome de rua, não número
        rua, numero = m.group(1), m.group(2)
    elif resto:
        m = re.match(r"(?:n |numero |no )?(\d+)[a-z]?\b", resto[0])
        if m:
            numero, resto = m.group(1), resto[1:]
    return rua, numero, resto


def conferir(digitado: str, achado: dict) -> str | None:
    """Compara o digitado com o que o Mapbox devolveu. None = bate. Senão:
    "sem_numero" | "fora_de_bh" | "diferente" (pedir confirmação)."""
    rua, numero, resto = separar_digitado(digitado)
    cidade = _norm(achado.get("cidade"))
    if cidade and cidade != "belo horizonte":
        return "fora_de_bh"
    if any(re.search(r"(^| )(sp|rj|df)$", p) or re.sub(r" mg$", "", p) in _OUTRAS_CIDADES for p in resto):
        return "fora_de_bh"
    if numero is None:
        return "sem_numero"
    tipo_d, nome_d = _tipo_e_nome(rua)
    tipo_a, nome_a = _tipo_e_nome(_norm(achado.get("rua")))
    numero_a = re.match(r"\d*", str(achado.get("numero") or "").strip()).group(0)
    if (achado.get("tipo") != "address" or not nome_a or nome_d != nome_a
            or (tipo_d and tipo_a and tipo_d != tipo_a) or numero_a.lstrip("0") != numero.lstrip("0")):
        return "diferente"
    return None


# A mesma busca chama a geocodificação duas vezes em sequência (/consulta/local para a câmera e /consulta para a ficha).
# Memória de poucos segundos, só dentro do processo (nada em disco): evita a 2ª ida ao Mapbox sem guardar endereço por muito tempo.
_SESSAO = requests.Session()   # mantém a conexão aberta com o Mapbox: a busca seguinte não repete DNS e TLS
_RECENTES: dict = {}
_RECENTES_TTL = 120      # segundos
_RECENTES_MAX = 200

# Cota do Mapbox: tamanho máximo do texto e teto de chamadas por dia (todos os visitantes somados; zera se o
# processo reiniciar). 2000/dia = no máximo 60 mil por mês.
_MAX_TEXTO = 200
_MAX_POR_DIA = 2000
_CHAMADAS_DIA: deque = deque()


def endereco_para_latlon(endereco: str) -> dict:
    if not MAPBOX_TOKEN:
        raise GeocodeError("MAPBOX_TOKEN não configurado (esperado em .env na raiz do projeto).")

    endereco = endereco[:_MAX_TEXTO]
    agora = time.monotonic()
    chave = " ".join(endereco.lower().split())
    achado = _RECENTES.get(chave)
    if achado and agora - achado[0] < _RECENTES_TTL:
        return dict(achado[1])

    params = {
        "q": f"{endereco}, Belo Horizonte, MG",
        "access_token": MAPBOX_TOKEN,
        "country": "br",
        "bbox": BH_BBOX,
        "limit": 1,
        "language": "pt",
    }
    while _CHAMADAS_DIA and agora - _CHAMADAS_DIA[0] > 86400:
        _CHAMADAS_DIA.popleft()
    if len(_CHAMADAS_DIA) >= _MAX_POR_DIA:
        raise GeocodeError("A busca por endereço atingiu o limite de hoje. Use o índice cadastral.")
    _CHAMADAS_DIA.append(agora)
    try:
        resp = _SESSAO.get(URL, params=params, timeout=10)
        resp.raise_for_status()
        data = resp.json()
    except (requests.RequestException, ValueError) as e:
        # queda ou cota do Mapbox: vira erro tratado (mensagem na tela), não 500
        raise GeocodeError("O serviço de endereços não respondeu agora. Tente de novo em instantes.") from e

    features = data.get("features", [])
    if not features:
        raise GeocodeError(f"Endereço não encontrado em BH: '{endereco}'")

    f = features[0]
    lon, lat = f["geometry"]["coordinates"]
    p = f["properties"]
    ctx = p.get("context") or {}
    ende = ctx.get("address") or {}
    res = {
        "rua": ende.get("street_name") or (ctx.get("street") or {}).get("name"),
        "numero": ende.get("address_number"),
        "cidade": (ctx.get("place") or {}).get("name"),
        # o Mapbox às vezes ESTIMA o ponto do número (interpolação): a ficha avisa
        "estimado": (p.get("match_code") or {}).get("address_number") not in (None, "matched"),
        "lat": lat,
        "lon": lon,
        "nome_encontrado": f["properties"].get("full_address") or f["properties"].get("name"),
        "tipo": f["properties"].get("feature_type"),
    }
    if len(_RECENTES) >= _RECENTES_MAX:
        for k in [k for k, v in _RECENTES.items() if agora - v[0] >= _RECENTES_TTL] or [next(iter(_RECENTES))]:
            _RECENTES.pop(k, None)
    _RECENTES[chave] = (agora, res)
    return dict(res)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: python geocode.py \"<endereço>\"")
        sys.exit(1)
    endereco = " ".join(sys.argv[1:])
    try:
        r = endereco_para_latlon(endereco)
        print(f"Encontrado: {r['nome_encontrado']}")
        print(f"lat={r['lat']}, lon={r['lon']} (tipo: {r['tipo']})")
    except GeocodeError as e:
        print(f"ERRO: {e}")
        sys.exit(1)
