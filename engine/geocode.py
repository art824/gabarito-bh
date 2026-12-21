# -*- coding: utf-8 -*-
"""
Geocodificação endereço -> lat/lon via Mapbox Geocoding API v6.
Restrito à bbox de Belo Horizonte para evitar resultados fora da cidade.

Uso:
    python geocode.py "Praça da Liberdade, Belo Horizonte"
"""
import os
import sys
import time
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


# A mesma busca chama a geocodificação duas vezes em sequência (/consulta/local para a câmera e /consulta para a ficha).
# Memória de poucos segundos, só dentro do processo (nada em disco): evita a 2ª ida ao Mapbox sem guardar endereço por muito tempo.
_RECENTES: dict = {}
_RECENTES_TTL = 120      # segundos
_RECENTES_MAX = 200


def endereco_para_latlon(endereco: str) -> dict:
    if not MAPBOX_TOKEN:
        raise GeocodeError("MAPBOX_TOKEN não configurado (esperado em .env na raiz do projeto).")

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
    try:
        resp = requests.get(URL, params=params, timeout=10)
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
    res = {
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
