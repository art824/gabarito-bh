# -*- coding: utf-8 -*-
"""Altimetria máxima que o patrimônio (CDPCM-BH) fixou para o lote: camada
BHMAP_DIRETRIZ_ALTIMETRIA_LOTE, consultada ao vivo na PBH (nada fica em disco)."""
import re
import threading
import time
from collections import deque

import requests

URL = "http://webmapsiurbe.pbh.gov.br/geosiurbe/ows"


class AltimetriaError(Exception):
    pass


# Único formato da camada que é ALTURA do prédio. Os outros são altitude acima do mar ("até o limite da
# cota 1035", "Até o nível 955 metros") ou não têm número ("Altimetria referente ao imóvel existente no lote").
# Lista branca de propósito: formato novo vira texto, nunca número.
_ALTURA = re.compile(r"altimetria m[aá]xima para novas edifica[cç][oõ]es de (\d+(?:[.,]\d+)?) metros?\.?", re.I)


def interpretar(dados: dict) -> dict | None:
    """Resposta do WFS -> None (sem registro) ou {"max_m": menor ALTURA ou None,
    "texto": textos oficiais que não viraram número, "cota": há limite em altitude}."""
    try:
        props = [f["properties"] for f in dados["features"]]
        if not props:
            return None
        alturas, textos = [], []
        for p in props:
            texto = str(p.get("DESC_DIRETRIZ_PROTECAO") or "").strip()
            achado = _ALTURA.fullmatch(texto)
            n = float(achado.group(1).replace(",", ".")) if achado else 0.0
            # o número tem de bater com o campo da PBH e ser plausível
            if 0 < n <= 100 and n == float(p.get("VALOR_REFERENCIA") or 0):
                alturas.append(n)
            elif texto not in textos:
                textos.append(texto)
        junto = " | ".join(t for t in textos if t)
        return {"max_m": min(alturas) if alturas else None,
                "texto": junto if textos else None,
                "cota": bool(re.search(r"\b(cota|n[ií]vel)\b", junto, re.I))}
    except (AttributeError, KeyError, TypeError, ValueError) as e:
        raise AltimetriaError("resposta inesperada") from e


def combinar_limites(esp: dict, alt: dict | None, amd_valor, cindacta_m) -> dict:
    """Junta os limites de altura (patrimônio e ADE) com a altura na divisa e o CINDACTA.
    Devolve {"especiais", "amd_valor", "teto_m", "teto_nome"}; teto_nome None = é o CINDACTA."""
    esp = dict(esp or {})
    limites = []
    if alt and alt.get("max_m"):
        limites.append((alt["max_m"], "patrimônio (PBH)"))
    if esp.get("alt_max"):
        limites.append((esp["alt_max"], "Plano Diretor para a ADE"))
    teto, nome = (cindacta_m, None)
    if limites:
        menor, de_quem = min(limites)
        if amd_valor is not None and amd_valor > menor:
            amd_valor = menor
            if not esp.get("amd_texto"):  # "Vedada" mantém a própria regra e as exceções
                esp["amd_aviso"] = f"Limitada pela altimetria máxima deste lote ({menor:g} m, {de_quem})."
        texto = esp.get("amd_texto") or ""
        if texto.endswith(" m") and float(texto[:-2].replace(",", ".")) > menor:
            esp["amd_texto"] = f"{menor:g} m"
            esp["amd_aviso"] = f"Limitada pela altimetria máxima deste lote ({menor:g} m, {de_quem})."
        if teto is None or teto <= 0 or menor < teto:
            teto, nome = menor, de_quem
    return {"especiais": esp, "amd_valor": amd_valor, "teto_m": teto, "teto_nome": nome}


def diretriz_lote(x: float, y: float) -> dict | None:
    """(x, y): ponto INTERNO do lote em EPSG:31983."""
    try:
        r = requests.get(URL, timeout=6, headers={"User-Agent": "Mozilla/5.0 (compatible; GabaritoBH/1.0)"}, params={
            "service": "WFS", "version": "1.0.0", "request": "GetFeature", "outputFormat": "application/json",
            "typeName": "pbh_geosiurbe:BHMAP_DIRETRIZ_ALTIMETRIA_LOTE",
            "CQL_FILTER": f"INTERSECTS(GEOMETRIA,POINT({x} {y}))"})
        r.raise_for_status()
        dados = r.json()
    except (requests.RequestException, ValueError) as e:
        raise AltimetriaError("serviço indisponível") from e
    return interpretar(dados)


# Mesmas travas do CINDACTA, para não martelar a PBH: cache de 6 h e teto de 30/min e 300/h.
_CACHE: dict = {}
_CHAMADAS: deque = deque()
_TRAVA = threading.Lock()


def montar(ponto) -> dict:
    """Para a ficha. {"ok": False} = não consultado ("Não verificado", nunca "sem limite")."""
    chave, agora = (round(ponto.x), round(ponto.y)), time.monotonic()
    with _TRAVA:
        guardado = _CACHE.get(chave)
        if guardado and agora - guardado[0] < 6 * 3600:
            return dict(guardado[1])
        while _CHAMADAS and agora - _CHAMADAS[0] > 3600:
            _CHAMADAS.popleft()
        if len(_CHAMADAS) >= 300 or sum(agora - t <= 60 for t in _CHAMADAS) >= 30:
            return {"ok": False}
        _CHAMADAS.append(agora)
    try:
        r = diretriz_lote(ponto.x, ponto.y)
    except AltimetriaError:
        return {"ok": False}
    res = {"ok": True, "registro": r is not None, **(r or {"max_m": None, "texto": None, "cota": False})}
    with _TRAVA:
        if len(_CACHE) >= 5000:
            _CACHE.clear()
        _CACHE[chave] = (agora, res)
    return dict(res)
