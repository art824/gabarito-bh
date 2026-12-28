# -*- coding: utf-8 -*-
"""
Restrição de altura por proteção aeronáutica (CINDACTA 1), por PONTO.

Não existe camada pública baixável das superfícies clássicas do aeródromo
(HIN/AT/ACN/VOR etc.) — confirmado tentando os portais BHMap v2 (idebhgeo,
342 camadas) e geosiurbe (webmapsiurbe, 99 camadas via WMS) por WFS/WMS
GetCapabilities, nenhuma bate com essas siglas. A PBH, porém, mantém uma
camada própria com o HISTÓRICO da altura já liberada por lote —
BHMAP_ALTIMETRIA, workspace pbh_geosiurbe — que reflete as atualizações do
CINDACTA ao longo do tempo (validado: os 7 primeiros valores retornados por
essa camada para um lote real bateram, na mesma ordem, com as 7 faixas de
data mostradas no "Informações do Mapa" do BHMap pro mesmo lote).

DECISÃO: consultar essa camada AO VIVO (WFS, por ponto) em vez de baixar as
~400 mil feições — é o mesmo padrão já usado pra geocodificação (Mapbox):
dependência externa aceita, com timeout curto e falha honesta (nunca
bloqueia a ficha inteira se o serviço da PBH estiver fora do ar).

ARMADILHA descoberta testando: o campo "atual" da camada tem o mesmo NOME
("LOTE_CP") de um campo de código de lote usado em OUTRAS camadas do mesmo
workspace — aqui ele contém o valor numérico mais recente da altura, não um
código. Confirmado comparando a ordem/valores com o popup do BHMap.

O valor de cada campo já é a ALTURA em metros (não uma cota a subtrair do
terreno) — confirmado batendo com o IBED real (campo do período vigente
até 18/01/2024 = 29, igual à "Altura máxima: 29m" do IBED).
"""
import re
from datetime import date

import requests

WFS_URL = "http://webmapsiurbe.pbh.gov.br/geosiurbe/ows"
TIPO = "pbh_geosiurbe:BHMAP_ALTIMETRIA"
TIMEOUT_S = 6

# ordem cronológica dos campos datados + rótulo pra exibição (a data de
# início de cada faixa é o fim da faixa anterior + 1 dia; ver popup do BHMap)
_CAMPOS_DATADOS = [
    ("LOTE_CP_ALT_14102015", date(2015, 10, 14), "até 14/10/2015"),
    ("LOTE_CP_ALT_30092018", date(2018, 9, 30), "15/10/2015 a 30/09/2018"),
    ("LOTE_CP_ALT_31082020", date(2020, 8, 31), "01/10/2018 a 31/08/2020"),
    ("LOTE_CP_ALT_21102020", date(2020, 10, 21), "01/09/2020 a 21/10/2020"),
    ("LOTE_CP_ALT_03012021", date(2021, 1, 3), "22/10/2020 a 03/01/2021"),
    ("LOTE_CP_ALT_05012023", date(2023, 1, 5), "04/01/2021 a 04/01/2023"),
    ("LOTE_CP_ALT_22012024", date(2024, 1, 22), "05/01/2023 a 18/01/2024"),
]
_CAMPO_ATUAL = "LOTE_CP"  # nome real da coluna na camada; ver nota acima
_ATUAL_DESDE = "19/01/2024"


class CindactaError(Exception):
    pass


def _num(txt):
    try:
        return float(txt)
    except (TypeError, ValueError):
        return None


def consultar_altimetria_aero(x: float, y: float, buffer_m: float | None = None) -> dict | None:
    """x, y em EPSG:31983 (mesmo CRS do resto do motor). Devolve None se o
    ponto está fora de qualquer área com restrição registrada (a maior
    parte de BH). Lança CindactaError se o serviço da PBH não responder —
    quem chama decide como avisar o usuário, nunca falha a ficha inteira.
    Sem buffer_m: tenta uma caixa de 0,3 m (só o lote do ponto; a de 2 m pegava vizinhos
    com 13 m e 58 m no mesmo ponto, 22/12/2026) e, se vier vazia, a de 2 m (ponto na calçada)."""
    if buffer_m is None:
        r = consultar_altimetria_aero(x, y, 0.3)
        return r if r is not None else consultar_altimetria_aero(x, y, 2.0)
    bbox = f"{x - buffer_m},{y - buffer_m},{x + buffer_m},{y + buffer_m},EPSG:31983"
    params = {
        "service": "WFS", "version": "2.0.0", "request": "GetFeature",
        "typeName": TIPO, "bbox": bbox,
    }
    headers = {"User-Agent": "Mozilla/5.0 (compatible; GabaritoBH/1.0)"}
    try:
        resp = requests.get(WFS_URL, params=params, headers=headers, timeout=TIMEOUT_S)
        resp.raise_for_status()
    except requests.RequestException as e:
        raise CindactaError(f"Serviço de altimetria aeronáutica da PBH indisponível: {e}")

    xml = resp.text
    # só uma FeatureCollection WFS diz "sem restrição". Página de bloqueio do CDN ("Acesso Bloqueado", com status 200),
    # ExceptionReport do GeoServer ou resposta cortada viravam None = "sem restrição": agora é erro (a ficha diz
    # "Não verificado")
    if not re.search(r"<(?:[\w.-]+:)?FeatureCollection[\s>/]", xml[:4000]):
        raise CindactaError("Serviço de altimetria aeronáutica da PBH devolveu uma resposta que não é WFS")
    if 'numberMatched="0"' in xml:
        return None

    def campo(trecho, nome):
        # tag exata (não um prefixo/sufixo de outro campo — ex.: "LOTE_CP"
        # é substring de "ID_LOTE_CP" e de "LOTE_CP_ALT_14102015").
        m = re.search(rf'<{re.escape(nome)}(?:\s[^>]*)?>([^<]*)</{re.escape(nome)}>', trecho)
        return _num(m.group(1)) if m else None

    # A caixa de 2 m em volta do ponto pode pegar o lote vizinho: cada feição é lida à parte
    # (antes era só a primeira do XML, que podia ser a do vizinho).
    membros = re.findall(r"<wfs:member>(.*?)</wfs:member>", xml, re.S) or [xml]
    if not any(re.search(rf"<{_CAMPO_ATUAL}[\s>/]", m) for m in membros) and re.search(r"<wfs:member", xml):
        # há feições, mas nenhuma com o campo da altura: a camada mudou de formato. Não é "sem restrição".
        raise CindactaError("Camada de altimetria aeronáutica da PBH sem o campo da altura")
    feicoes = []
    for m in membros:
        atual = campo(m, _CAMPO_ATUAL)
        if atual is None:
            continue
        hist = [(campo(m, nome), rotulo) for nome, _dt, rotulo in _CAMPOS_DATADOS]
        feicoes.append((atual, hist))
    if not feicoes:
        return None

    # ZERO = SEM VALOR, não "proibido construir". Medido em 22/12/2026: 11 de 39 lotes sorteados
    # pela cidade vinham com 0 no campo atual, inclusive no Centro e no Buritis, e o mesmo lote
    # alterna 30 → 0 → 30 → 0 no histórico. Antes a ficha dizia "Não pode construir" para todos.
    # Regra do produto: dado ausente = "Não verificado", nunca uma negativa.
    validos = sorted({a for a, _h in feicoes if a > 0})
    if not validos:
        ref = None
        for _a, hist in feicoes:
            for v, rotulo in reversed(hist):
                if v is not None and v > 0:
                    if ref is None or v < ref[0]:
                        ref = (v, rotulo)
                    break
        return {"atual_m": None, "sem_valor": True, "atual_desde": _ATUAL_DESDE,
                "anterior_m": ref[0] if ref else None, "anterior_periodo": ref[1] if ref else None,
                "varia": False}

    # mais de uma feição com valor: vale a MENOR (lado seguro), e a ficha avisa que varia
    atual = validos[0]
    hist = next(h for a, h in feicoes if a == atual)
    anterior_valor, anterior_periodo = None, None
    for v, rotulo in reversed(hist):
        if v is not None and v > 0:
            anterior_valor, anterior_periodo = v, rotulo
            break

    return {
        "atual_m": atual,
        "sem_valor": False,
        "varia": len(validos) > 1,
        "valores": validos,
        "atual_desde": _ATUAL_DESDE,
        "anterior_m": anterior_valor,
        "anterior_periodo": anterior_periodo,
    }
