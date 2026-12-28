# -*- coding: utf-8 -*-
"""
Estudo de viabilidade simples do lote: quantos m² dá para construir e quantos andares cabem.

Junta o que a ficha já calcula (Lei 11.181/19, Anexo XII) numa conta só, explicável a um arquiteto:

1. Potencial pelo coeficiente: área do lote × CA (t.10; art. 45). Básico sem contrapartida; o teto com
   contrapartida é o CAmax, ou o CAcent quando o lote está em área de centralidade.
2. Projeção de cada andar: o lote menos os afastamentos (t.3.1 e t.4) e a faixa permeável (t.11), limitada
   pela TO (t.11, nota 1: a TO vale para todos os níveis, exceto subsolo). O afastamento lateral e de fundos
   depende do H DE CADA NÍVEL (t.4, nota 2: da laje de cobertura do nível à laje de piso do térreo), com H
   arredondado a metro inteiro (t.4, nota 6). Por isso o andar de cima pode ser menor que o de baixo.
3. Andares que cabem: o teto de altura do lote (o menor entre CINDACTA, patrimônio e altimetria de ADE)
   dividido pelo pé-direito suposto, e só enquanto os afastamentos deixarem área.
4. Área possível = o menor entre o potencial do CA e a soma das projeções dos andares que cabem.

O pé-direito NÃO é parâmetro da lei: é suposição do estudo (piso a piso), visível e ajustável na tela.
A geometria é a mesma do estudo interativo (engine/desenho_lote.py): nada aqui inventa regra; o que a
conta não cobre sai na lista "não verifica" do template.

Módulo puro (sem Flask, sem rede, sem camada nova): recebe o que o app já tem em memória.
"""
import math
import time

from desenho_lote import afastamento_lateral_formula, calcular_envelope, calcular_mancha

# piso a piso suposto, em metros: de 2,6 a 4,5. Acima de 4,5 m de pé-direito a área de uso não residencial
# conta em dobro no potencial (Anexo XII, item 6), então o controle para aí.
PES_DIREITOS = [round(2.6 + 0.1 * i, 1) for i in range(20)]
PE_DIREITO_PADRAO = 3.0
AREA_MIN_UTIL = 1.0      # m²: o mesmo mínimo de calcular_altura_maxima (andar com menos que isso não existe)
H_MAX = 100              # m: o mesmo teto da varredura do estudo interativo
ORCAMENTO_S = 4.0        # tempo máximo da varredura (lote pesado); o servidor grátis corta o pedido em ~30 s


_LIM = {"afastamentos": "a", "afastamentos + TP": "tp", "TO": "to"}


def h_da_lei(h: float) -> int:
    """Anexo XII, t.4, nota 6: H fracionário arredonda para o inteiro anterior até 0,5 (inclusive) e para o
    seguinte acima de 0,5."""
    h = round(h, 6)
    inteiro = math.floor(h)
    return int(inteiro if h - inteiro <= 0.5 else inteiro + 1)


def lateral_para(h_int: int, fator_b: float, lat_piso: float | None) -> float:
    return max(afastamento_lateral_formula(h_int, fator_b), lat_piso or 0)


def curva_por_altura(poly_d, testadas, af_por_rua, af_exc, fator_b, faixa_tp, to_m2_max,
                     lat_piso=None, h_ate=H_MAX, orcamento_s=ORCAMENTO_S):
    """Projeção máxima de um andar cujo H (inteiro) vai de 1 a `h_ate`.

    Devolve {"por_h": {H: [área m², lateral m, limitante]}, "h_zero": primeiro H sem área útil ou None,
    "truncado_em": H a partir do qual não foi calculado (orçamento de tempo) ou None}.

    Varredura de baixo para cima que para no PRIMEIRO H sem área (o mesmo cuidado de calcular_altura_maxima:
    o recuo por buffers pode "voltar" a ter área mais acima em lote côncavo, e isso não vale). Alturas com o
    mesmo afastamento (H até 7 m: 1,5 m; 8 a 12 m: 2,3 m) reaproveitam a mesma conta."""
    por_h, memo = {}, {}
    t0 = time.perf_counter()
    h_zero = truncado = None
    for h in range(1, int(h_ate) + 1):
        lat = lateral_para(h, fator_b, lat_piso)
        chave = round(lat, 3)
        if chave not in memo:
            if memo and time.perf_counter() - t0 > orcamento_s:
                truncado = h
                break
            env = calcular_envelope(poly_d, testadas, af_por_rua, af_exc, lat)
            if env is None:
                memo[chave] = (0.0, None)
            else:
                mancha, limitante = calcular_mancha(env, faixa_tp, to_m2_max)
                memo[chave] = ((mancha.area if mancha is not None else 0.0), limitante)
        area, limitante = memo[chave]
        if area < AREA_MIN_UTIL:
            h_zero = h
            break
        por_h[h] = [round(area, 1), round(lat, 2), limitante]
    return {"por_h": por_h, "h_zero": h_zero, "truncado_em": truncado}


def niveis_para(curva: dict, pe_direito: float, teto_m: float | None):
    """Andares inteiros, de baixo para cima, para um pé-direito: o nível k tem a cobertura a k × pé-direito.
    Para no teto de altura (a cobertura do último andar não passa dele), no primeiro H sem área ou onde a
    varredura parou. Devolve (lista de H de cada andar, motivo da parada)."""
    por_h = curva["por_h"]
    hs = []
    k = 1
    while True:
        topo = k * pe_direito
        if teto_m is not None and topo > teto_m + 1e-6:
            return hs, "teto"
        h = h_da_lei(topo)
        if h not in por_h:
            if curva.get("truncado_em") is not None and h >= curva["truncado_em"]:
                return hs, "calculo"
            if curva.get("h_zero") is not None and h >= curva["h_zero"]:
                return hs, "afastamentos"
            return hs, "limite"        # passou de H_MAX sem zerar (100 m)
        hs.append(h)
        k += 1


def cenario(areas: list, potencial: float | None, parada: str) -> dict | None:
    """Menor entre o potencial do CA e o que cabe no volume, e quantos andares isso ocupa.
    `areas`: projeção de cada andar, de baixo para cima."""
    if potencial is None:
        return None
    volume = sum(areas)
    if not areas:
        return {"area": 0, "andares": 0, "limitante": "inconstruivel" if parada != "teto" else "teto",
                "volume": 0, "sobra_volume": 0, "falta_ca": round(potencial)}
    if volume + 0.05 >= potencial:
        soma, n = 0.0, 0
        for a in areas:
            soma += a
            n += 1
            if soma + 0.05 >= potencial:
                break
        return {"area": round(potencial), "andares": n, "limitante": "ca", "volume": round(volume),
                "sobra_volume": round(volume - potencial), "falta_ca": 0,
                "ultimo_andar": round(potencial - (soma - areas[n - 1]))}
    return {"area": round(volume), "andares": len(areas), "limitante": parada, "volume": round(volume),
            "sobra_volume": 0, "falta_ca": round(potencial - volume)}


def teto_ca(ca: dict, sigla: str, centralidade_local, area_lote: float | None) -> dict:
    """Coeficiente máximo com contrapartida (Anexo XII, t.10; art. 45): CAcent em área de centralidade
    (Centralidade Regional, ou lote na camada de Centralidade Local), senão CAmax. Devolve
    {"valor", "nome", "aviso"}; valor None = não há superação do básico (ou não dá para afirmar)."""
    def num(v):
        try:
            return float(v)
        except (TypeError, ValueError):
            return None
    ca_max, ca_cent = num(ca.get("ca_max")), num(ca.get("ca_cent"))
    sigla = (sigla or "").upper()
    aviso = None
    if sigla == "AGEE" and area_lote is not None and area_lote <= 720:
        return {"valor": None, "nome": None,
                "aviso": "Em Agee a superação do CA básico só vale para terreno acima de 720 m² (Anexo XII, t.10)."}
    if sigla == "CR" or (centralidade_local and ca_cent is not None):
        if ca_cent is not None:
            return {"valor": ca_cent, "nome": "CA de centralidade", "aviso": None}
    if ca_max is not None:
        if centralidade_local is None and ca_cent is not None and ca_cent > ca_max:
            aviso = ("A camada de centralidade local não está disponível: se o lote estiver em centralidade, "
                     "o teto é o CA de centralidade (" + f"{ca_cent:g}".replace(".", ",") + ").")
        return {"valor": ca_max, "nome": "CA máximo", "aviso": aviso}
    return {"valor": None, "nome": None, "aviso": None}


def quota_unidades(ca: dict, sigla: str, ades: list, area_lote: float | None) -> dict:
    """Unidades habitacionais pela quota de terreno (QT, m² de TERRENO por unidade; Anexo XII, t.10):
    unidades = área do terreno ÷ QT, arredondado para baixo. Devolve {"estado", "qt", "unidades", "texto"}."""
    qt = ca.get("qt_m2_un")
    obs = str(ca.get("obs") or "")
    um_por_lote = [a for a in ("ADE Belvedere", "ADE Mangabeiras", "ADE Santa Lucia", "ADE Cidade Jardim")
                   if a in (ades or [])]
    if um_por_lote or "Setor Lagoa da Pampulha" in obs:
        return {"estado": "unifamiliar", "qt": area_lote, "unidades": 1,
                "texto": "Só unidade unifamiliar nesta ADE: a quota é a área do terreno (Anexo XII, t.10)."}
    if any(a in (ades or []) for a in ("ADE Sao Bento", "ADE Buritis")):
        return {"estado": "nao_verificado", "qt": None, "unidades": None,
                "texto": "Depende do setor da ADE (em um dos setores só cabe uma unidade por lote): Não verificado."}
    if qt == "sem_limite":
        return {"estado": "sem_limite", "qt": None, "unidades": None, "texto": "Sem limite pela quota nesta zona."}
    if isinstance(qt, str) and (sigla or "").upper() == "OM-4" and area_lote:
        qt = 50.0 if area_lote > 220 else 25.0     # t.10, notas da linha OM-4
    try:
        qt = float(qt)
    except (TypeError, ValueError):
        if qt is None and (sigla or "").upper() == "AGEE":
            return {"estado": "nao_se_aplica", "qt": None, "unidades": None, "texto": "A quota não se aplica em Agee."}
        return {"estado": "nao_verificado", "qt": None, "unidades": None, "texto": "Quota: Não verificado."}
    if qt <= 0 or not area_lote:
        return {"estado": "nao_verificado", "qt": qt, "unidades": None, "texto": "Sem área do lote: Não verificado."}
    return {"estado": "ok", "qt": qt, "unidades": int(area_lote // qt), "texto": None}


def calcular(geo: dict | None, estudo: dict | None, area_lote: float | None, teto_m: float | None,
             orcamento_s=ORCAMENTO_S) -> dict:
    """A viabilidade inteira, para todos os pés-direitos de PES_DIREITOS de uma vez (a tela troca o pé-direito
    sem pedir de novo ao servidor).

    `geo`: {"poly_d", "testadas", "af_por_rua", "faixa_tp", "to_m2_max"} ou None quando os afastamentos não
    podem ser calculados (então `sem_volume` diz por quê). `estudo`: o dict de app._montar_estudo.
    `area_lote`: a mesma área do potencial da ficha (CTM). `teto_m`: teto de altura do lote, ou None."""
    if estudo is None:
        return {"ok": False, "motivo": "Sem zoneamento identificado neste ponto: não há parâmetros para a conta."}
    pot_bas = area_lote * estudo["ca_bas"] if (area_lote and estudo.get("ca_bas") is not None) else None
    tmax = estudo.get("teto_ca") or {}
    pot_max = area_lote * tmax["valor"] if (area_lote and tmax.get("valor")) else None
    if pot_max is not None and pot_bas is not None and pot_max <= pot_bas:
        pot_max = None
    # m² inteiros, arredondados como na página (o template formata com {:.0f}, que arredonda igual ao round)
    out = {"ok": True, "potencial_bas": None if pot_bas is None else round(pot_bas),
           "potencial_max": None if pot_max is None else round(pot_max), "teto_m": teto_m,
           "pes_direitos": PES_DIREITOS, "pe_direito_padrao": PE_DIREITO_PADRAO,
           "tp_ok": estudo.get("tp_pct") is not None, "to_ok": estudo.get("to_pct") is not None,
           "sem_volume": None}
    if geo is None or geo.get("sem_volume"):
        out["sem_volume"] = (geo or {}).get("sem_volume") or "Lote não identificado no cadastro: o volume não pode ser calculado."
        return out
    h_ate = H_MAX if teto_m is None else max(1, min(H_MAX, h_da_lei(teto_m)))
    curva = curva_por_altura(geo["poly_d"], geo["testadas"], geo["af_por_rua"], estudo.get("af_exc"),
                             estudo["fator_b"], geo.get("faixa_tp"), geo.get("to_m2_max"),
                             lat_piso=estudo.get("lat_piso"), h_ate=h_ate, orcamento_s=orcamento_s)
    por_pd = {}
    for pd in PES_DIREITOS:
        hs, parada = niveis_para(curva, pd, teto_m)
        areas = [curva["por_h"][h][0] for h in hs]
        por_pd[f"{pd:.1f}"] = {
            "hs": hs, "parada": parada,
            "andares_teto": int(math.floor(teto_m / pd + 1e-9)) if teto_m is not None else None,
            "bas": cenario(areas, pot_bas, parada),
            "max": cenario(areas, pot_max, parada),
        }
    out.update({
        # índice i = andar com H = i + 1 (m); limitante da projeção: "a" afastamentos, "tp" afastamentos e faixa
        # permeável, "to" taxa de ocupação
        "curva": [[v[0], v[1], _LIM.get(v[2], "a")] for _h, v in sorted(curva["por_h"].items())],
        "h_zero": curva["h_zero"], "truncado_em": curva["truncado_em"],
        "area_geometria": round(geo["poly_d"].area, 1),
        "to_m2": round(geo["to_m2_max"], 1) if geo.get("to_m2_max") is not None else None,
        "tp_m2": round(geo["faixa_tp"].area, 1) if geo.get("faixa_tp") is not None else None,
        "por_pd": por_pd,
    })
    return out
