# -*- coding: utf-8 -*-
"""
Estudo de viabilidade simples do lote: quantos m² dá para construir e em
quantos andares, só com o que a ficha já calcula (Lei 11.181/19, Anexo XII).

Duas partes, as duas sem Flask, rede ou camada nova:

1. `areas_por_h`: a área que cabe num andar cuja laje de cobertura fica a H
   metros do piso do térreo, para H inteiro de 1 m até o primeiro H em que não
   sobra área (ou 100 m). A t.4 do Anexo XII diz que o H do afastamento lateral
   e de fundos é medido "entre a laje de cobertura de CADA nível da edificação e
   a laje de piso do nível térreo" (nota 2) e que H fracionário se arredonda
   para inteiro (nota 6). Logo, a área de cada andar depende só de um H
   inteiro, e a mesma tabela serve para qualquer pé-direito: o servidor faz a
   geometria UMA vez e o navegador refaz a conta quando o pé-direito muda.
   A área de cada andar é a do envelope dos afastamentos daquela altura
   (desenho_lote.calcular_envelope, o mesmo da planta), limitada pela TO, que
   vale para todos os níveis (t.11, nota 1), e pela parte do terreno que não
   precisa ficar permeável (área do lote menos a TP). A permeabilidade entra
   como ÁREA, não como uma faixa desenhada: a lei fixa quanto (art. 161, § 1º)
   e diz que fica de preferência no afastamento frontal (§ 7º), não onde. A
   planta desenha a faixa junto às divisas, uma posição ilustrativa; com ela
   descontada do envelope, lote de TP 95% e TO 3% (PA-1) saía "sem área
   construível", o que a lei não diz. Nas tabelas da t.11 a TO nunca passa de
   (100% - TP), então na prática quem limita é o envelope ou a TO.

2. `resumir`: dada a tabela, o pé-direito suposto (não é regra da lei) e o teto
   de altura do lote, soma os andares, compara com o potencial do CA e diz qual
   regra limita. A mesma conta existe em webapp/static/viabilidade.js (o
   navegador refaz quando o pé-direito muda); tests/test_viabilidade.py confere
   que as duas dão o mesmo resultado.
"""
import math
import re
import time

from desenho_lote import _offset_por_aresta, afastamento_lateral_formula, calcular_envelope

H_MAX = 100          # mesmo teto do controle de altura da planta (calcular_altura_maxima)
AREA_MIN_ANDAR = 1.0  # mesmo critério de "sobra área" da planta (area_min_util)
EPS = 1e-6


def arredondar_h(h: float) -> int:
    """Anexo XII, t.4, nota 6: fração de 0,01 a 0,5 (inclusive) desce; acima de 0,5 sobe."""
    inteiro = math.floor(h + EPS)
    fracao = h - inteiro
    if fracao <= EPS:
        return int(inteiro)
    return int(inteiro) if fracao <= 0.5 + EPS else int(inteiro) + 1


def lateral_para_h(h: float, fator_b: float, lat_piso=None) -> float:
    """Afastamento lateral e de fundos (t.4) para um H, com o piso de ADE quando houver."""
    return max(afastamento_lateral_formula(h, fator_b), lat_piso or 0)


def _frentes_e_direcoes(poly_desenho, testadas):
    """Arestas de testada do contorno, o vetor de cada aresta e, por testada, o vetor da sua maior aresta."""
    coords = list(poly_desenho.exterior.coords)[:-1]
    n = len(coords)

    def vetor(i):
        (x0, y0), (x1, y1) = coords[i], coords[(i + 1) % n]
        return x1 - x0, y1 - y0

    frente, refs = set(), []
    for t in testadas:
        idx = [i for i in t.get("indices_arestas", []) if i < n]
        frente.update(idx)
        if idx:
            refs.append(vetor(max(idx, key=lambda i: math.hypot(*vetor(i)))))
    return n, vetor, frente, refs


def _cos_entre(a, b):
    """Cosseno do ângulo entre as RETAS de dois vetores (0 a 1: a direção da aresta não importa)."""
    ca, cb = math.hypot(*a), math.hypot(*b)
    return abs(a[0] * b[0] + a[1] * b[1]) / (ca * cb) if ca and cb else None


def testadas_em_esquina(poly_desenho, testadas) -> bool:
    """Duas testadas que formam ângulo de mais de 45° entre si (esquina de verdade). Frentes paralelas, como a de um lote
    que atravessa a quadra, não são esquina (ADE Cidade Jardim, t.3.1: AF de 5 m só em lote de esquina)."""
    _n, _vetor, _frente, refs = _frentes_e_direcoes(poly_desenho, testadas)
    limite = math.cos(math.radians(45))
    for i in range(len(refs)):
        for j in range(i + 1, len(refs)):
            c = _cos_entre(refs[i], refs[j])
            if c is not None and c < limite - EPS:
                return True
    return False


def arestas_de_fundos(poly_desenho, testadas) -> set:
    """Índices das arestas que a conta trata como FUNDOS: as que não são testada e ficam mais paralelas (até 45°) à
    maior aresta de alguma testada; as demais são laterais. É leitura da geometria, não do cadastro (o CTM não diz qual
    divisa é fundo). Em lote de esquina, a divisa paralela a qualquer uma das frentes vira fundos: lado seguro onde o
    fundo pede mais que a lateral (ADE Pampulha e Cidade Jardim, t.4). Conjunto vazio = nenhuma divisa parece fundo
    (triângulo, fundo inclinado mais de 45°): quem chama volta ao lado seguro."""
    n, vetor, frente, refs = _frentes_e_direcoes(poly_desenho, testadas)
    fundos = set()
    for i in range(n):
        if i in frente:
            continue
        vx, vy = vetor(i)
        comp = math.hypot(vx, vy)
        if comp == 0:
            continue
        for rx, ry in refs:
            rc = math.hypot(rx, ry)
            if rc and abs(vx * rx + vy * ry) / (comp * rc) >= math.cos(math.radians(45)) - EPS:
                fundos.add(i)
                break
    return fundos


def _envelope(poly_desenho, testadas, af_por_rua, af_exc, lateral, fundos_m=None, idx_fundos=None):
    """O envelope da planta (desenho_lote.calcular_envelope) ou, quando a regra separa laterais e fundos (ADE Pampulha e
    Cidade Jardim, t.4; laterais dispensados do Hipercentro), o mesmo recuo por aresta com os fundos à parte. A planta
    do lote não muda: ela segue com um valor só para laterais e fundos."""
    if fundos_m is None:
        return calcular_envelope(poly_desenho, testadas, af_por_rua, af_exc, lateral)
    n = len(poly_desenho.exterior.coords) - 1
    dist = [fundos_m if i in (idx_fundos or ()) else lateral for i in range(n)]
    for t in testadas:
        af = af_exc if af_exc is not None else af_por_rua.get(t["rua"])
        if af is None:
            continue
        for i in t.get("indices_arestas", []):
            if i < n:
                dist[i] = af
    return _offset_por_aresta(poly_desenho, dist)


def _forma_com_area(envelope, area):
    """A forma de um andar para o desenho do volume no mapa (aba Estudos). Quando a TO ou a TP limitam, a área do andar é
    menor que a do envelope: a lei diz quanto ocupa, não onde. Para desenhar, o envelope encolhe por igual (recuo uniforme,
    cantos retos) até ter a área do andar; fica dentro do envelope por construção. É ilustração da posição, não da área:
    a área é a da tabela."""
    if envelope is None or envelope.is_empty:
        return None
    if envelope.area <= area + 0.05:
        return envelope
    lo, hi = 0.0, math.sqrt(envelope.area)
    forma = envelope
    for _ in range(24):
        meio = (lo + hi) / 2
        g = envelope.buffer(-meio, join_style=2)
        if g.is_empty or g.area < area:
            hi = meio
        else:
            lo, forma = meio, g
        if hi - lo < 0.01:
            break
    return forma


def aneis_de(forma, casas: int = 2) -> list:
    """Anéis externos de um Polygon/MultiPolygon, abertos (sem repetir o primeiro ponto), arredondados."""
    if forma is None or forma.is_empty:
        return []
    partes = list(forma.geoms) if forma.geom_type == "MultiPolygon" else [forma] if forma.geom_type == "Polygon" else []
    out = []
    for g in partes:
        c = list(g.exterior.coords)[:-1]
        if len(c) >= 3 and g.area >= AREA_MIN_ANDAR / 4:
            out.append([[round(x, casas), round(y, casas)] for x, y in c])
    return out


def areas_por_h(poly_desenho, testadas, af_por_rua, af_exc, fator_b, to_m2_max, tp_m2,
                lat_piso=None, h_max: int = H_MAX, orcamento_s: float = 6.0, lat_fixo=None,
                fundos_m=None, idx_fundos=None, com_formas: bool = False) -> dict:
    """Tabela [[H, lateral_m, area_m2, limitante], ...] para H = 1, 2, ... até o primeiro
    H sem área (incluído, com área 0) ou h_max.

    area = mínimo entre o envelope dos afastamentos para esse H, a TO (m²) e a área do lote
    menos a TP (m²); limitante = "afastamentos", "TO" ou "TP" (o que deu o mínimo). TO/TP None
    (não verificados) não limitam, e a tela diz isso. lat_fixo: laterais e fundos fixos no lugar
    da fórmula da t.4 (Zeis, edificação de até 13 m: 0,9 m). fundos_m + idx_fundos: fundos com valor
    próprio nas arestas de arestas_de_fundos (a coluna "lateral" da tabela fica sendo a dos laterais).

    Varredura de baixo para cima que para no PRIMEIRO zero, como calcular_altura_maxima
    (o recuo por aresta pode ter um "solavanco" numérico em lote côncavo; uma área que
    volta depois do zero é ignorada). Os laterais se repetem (1,5 m até H 7 e 2,3 m de 8 a
    12), então cada lateral é calculado uma vez só. Orçamento de tempo para lote pesado:
    passou dele, devolve o que já calculou com completo=False (o navegador trata os andares
    acima como não calculados, nunca como cabendo).

    com_formas: devolve também "formas", {lateral: anéis da forma do andar no referencial do desenho}, para o volume no
    mapa (só ilustração; a conta usa a área da tabela)."""
    t0 = time.perf_counter()
    livre_tp = poly_desenho.area - tp_m2 if tp_m2 is not None else None
    memo = {}
    formas = {}
    tabela = []
    completo = True
    h_zero = None
    for h in range(1, int(h_max) + 1):
        lateral = round(lat_fixo if lat_fixo is not None else lateral_para_h(h, fator_b, lat_piso), 4)
        if lateral not in memo:
            if time.perf_counter() - t0 > orcamento_s:
                completo = False
                break
            envelope = _envelope(poly_desenho, testadas, af_por_rua, af_exc, lateral, fundos_m, idx_fundos)
            area_env = 0.0 if envelope is None or envelope.is_empty else envelope.area
            opcoes = [(area_env, "afastamentos")]
            if to_m2_max is not None:
                opcoes.append((to_m2_max, "TO"))
            if livre_tp is not None:
                opcoes.append((max(0.0, livre_tp), "TP"))
            # empate (até 0,05 m², arredondamento da TO e da TP sobre a mesma área): fica o primeiro da lista
            # (afastamentos, depois TO, depois TP), para não dizer "TP" quando TO e TP dão a mesma área
            menor = min(o[0] for o in opcoes)
            memo[lateral] = (menor, next(o[1] for o in opcoes if o[0] <= menor + 0.05))
            if com_formas and menor >= AREA_MIN_ANDAR:
                formas[lateral] = _forma_com_area(envelope, menor)
        area, limitante = memo[lateral]
        if area < AREA_MIN_ANDAR:
            tabela.append([h, lateral, 0.0, None])
            h_zero = h
            break
        tabela.append([h, lateral, round(area, 1), limitante])
    out = {"tabela": tabela, "h_zero": h_zero, "completo": completo,
           "h_calculado": tabela[-1][0] if tabela else 0,
           "tempo_s": round(time.perf_counter() - t0, 3)}
    if com_formas:
        out["formas"] = formas   # geometrias (shapely): quem chama converte para coordenadas do mapa
    return out


# ------------------------------------------------------------------------------------------
# Parâmetros do CA e da quota para a viabilidade (Anexo XII, t.10), a partir da ficha do motor
# ------------------------------------------------------------------------------------------

def _num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if f != f else f


_QT_POR_AREA = re.compile(r"^\s*(\d+(?:[.,]\d+)?)\s*se\s*area\s*>\s*(\d+(?:[.,]\d+)?)\s*m2\s*;\s*"
                          r"(\d+(?:[.,]\d+)?)\s*se\s*area\s*<=\s*(\d+(?:[.,]\d+)?)\s*m2\s*$", re.I)


def quota_do_lote(valor, area_lote):
    """QT da t.10 para este lote. Número; "sem_limite"; ou None (não se aplica / não verificado).
    Resolve o formato do OM-4 no JSON ("50 se area>220m2; 25 se area<=220m2") pela área do lote."""
    if valor == "sem_limite":
        return "sem_limite"
    n = _num(valor)
    if n is not None:
        return n if n > 0 else None
    achado = _QT_POR_AREA.match(str(valor or ""))
    if achado and area_lote:
        acima, limite, abaixo, limite2 = (float(x.replace(",", ".")) for x in achado.groups())
        if limite == limite2:
            return acima if area_lote > limite else abaixo
    return None


# ADEs cujo setor o próprio motor identifica e aplica (engine/consulta.py, aplicar_pampulha)
_MOTOR_RESOLVE_SETOR = {"ADE Pampulha", "ADE Bacia da Pampulha"}


def parametros_ca(res: dict, area_lote) -> dict:
    """CA básico, o teto com outorga (CAmax, ou CAcent em área de centralidade) e a quota,
    com as exceções de ADE de CA/quota aplicadas quando o texto é inequívoco e LISTADAS sempre.

    Lei 11.181/19, art. 45: o potencial básico (área x CAbas) pode ser superado até o CAmax ou o
    CAcent "do zoneamento"; art. 108, § 2º: o CAcent vale nas áreas de centralidade (local e
    regional). CR é a zona de Centralidade Regional; a centralidade local vem da camada do lote.
    """
    ficha = res.get("ficha") or {}
    ca = ficha.get("coef_aproveitamento") or {}
    sigla = ((res.get("zoneamento") or {}).get("sigla") or "").upper()
    lote_real = res.get("lote_real") or {}
    cl = lote_real.get("centralidade_local") if lote_real else None   # None = camada não consultada
    centralidade = True if sigla == "CR" else cl

    avisos = []
    sem_cent = sem_max = False
    qt_area_terreno = None    # True: QT = área do terreno (1 unidade); "setor": depende do setor
    for e in ficha.get("excecoes_incidentes", []) or []:
        if e.get("tema") != "CA/Quota":
            continue
        regra = e.get("regra")
        texto = regra if isinstance(regra, str) else (regra or {}).get("regra", str(regra))
        avisos.append(f"{e.get('ade')}: {texto}")
        t = str(texto)
        # só o que vale para a ADE toda; regra que depende de setor fica como aviso
        if re.match(r"\s*Não se aplica CAcent", t):
            sem_cent = True
        if re.match(r"\s*Não se aplica CAmax", t):
            sem_max = True
        if "QT = área do terreno" in t and e.get("ade") not in _MOTOR_RESOLVE_SETOR:
            qt_area_terreno = "setor" if "Setor" in t.split("QT = área do terreno")[0] else True
    # o motor já resolveu o setor da Pampulha (consulta.aplicar_pampulha): quota = área do terreno vem na observação
    if "a quota é a área do terreno" in str(ca.get("obs") or ""):
        qt_area_terreno = True

    ca_bas = _num(ca.get("ca_bas"))
    ca_bas_txt = None if ca_bas is not None else (str(ca.get("ca_bas")) if ca.get("ca_bas") else None)
    ca_obs = ca.get("obs")
    # PA-1: a t.10 traz "0,05/0,3" e a obs. 1 diz que o CAbas 0,3 vale só para terreno de propriedade privada
    # (0,05 no público); a obs. 2 condiciona a superação em terreno público à anuência do órgão ambiental
    if sigla == "PA-1" and ca_bas is None:
        ca_bas, ca_bas_txt, ca_obs = 0.3, None, None
        avisos.append("PA-1: o CA básico de 0,3 vale só para terreno de propriedade privada; se o terreno for público, é "
                      "0,05, e passar dele depende de anuência prévia do órgão ambiental e só é admitido para as edificações e "
                      "instalações do art. 176, § 3º (apoio e manutenção da área, cultura, lazer e esportes, práticas "
                      "ambientais) (Anexo XII, t.10, obs. 1 e 2).")
    # ADE Bacia da Pampulha sem setor mapeado (consulta.aplicar_pampulha deixa a regra geral com a observação): nos setores
    # 1 e 2 não se aplicam CAmax e CAcent (t.10), então o teto com outorga fica Não verificado, nunca o CAmax da zona
    bacia_sem_setor = "ADE Bacia da Pampulha: não há setor mapeado" in str(ca.get("obs") or "")
    ca_max = None if (sem_max or bacia_sem_setor) else _num(ca.get("ca_max"))
    ca_cent = None if (sem_cent or bacia_sem_setor) else _num(ca.get("ca_cent"))
    teto, teto_nome = None, None
    if centralidade and ca_cent is not None:
        teto, teto_nome = ca_cent, "CA de centralidade"
    elif ca_max is not None:
        teto, teto_nome = ca_max, "CA máximo"
    # sem número para o teto, mas a lei tem um: Não verificado com o texto da lei, nunca "sem CA acima do básico"
    teto_nv = None
    if bacia_sem_setor and (_num(ca.get("ca_max")) is not None or _num(ca.get("ca_cent")) is not None):
        teto_nv = ("setor da ADE Bacia da Pampulha não mapeado neste lote: nos setores 1 e 2 não se aplicam CAmax nem CAcent; "
                   "fora deles, vale o da zona")
    if teto is None and teto_nv is None:
        brutos = [(nome, ca.get(k)) for nome, k, sem in (("CAmax", "ca_max", sem_max), ("CAcent", "ca_cent", sem_cent))
                  if not sem and ca.get(k) not in (None, "") and _num(ca.get(k)) is None]
        if brutos:   # ex.: Aeis-1, "2,5 (área bruta)"
            teto_nv = "; ".join(f"{n} {v}" for n, v in brutos) + " na t.10, sem número aplicável aqui"
        elif centralidade is None and ca_cent is not None and ca_max is None:   # ex.: OM-4, só CAcent
            teto_nv = (f"CAcent {ca_cent:g}".replace(".", ",") + " se o lote estiver em área de centralidade (art. 108, § 2º); "
                       "a centralidade local não foi verificada neste lote")
    if centralidade is None and ca_cent is not None and (ca_max is None or ca_cent > ca_max):
        avisos.append(f"Centralidade local não verificada neste lote: se ele estiver numa área de centralidade, "
                      f"vale o CA de centralidade ({str(ca_cent).replace('.', ',')}) no lugar do máximo (Lei 11.181/19, art. 108, § 2º).")
    # Anexo XII, t.10, observação da Agee: "a superação do CAbas é admitida apenas para terrenos com área
    # superior a 720,0 m²"; e a Lei 11.181/19, art. 110: uso residencial proibido em Agee (§ 2º) e, em Ageuc
    # privada, residencial limitado a CA 1,0 (§ 4º)
    residencial_proibido = False
    if sigla == "AGEE":
        residencial_proibido = True
        if teto is not None and (area_lote is None or area_lote <= 720):
            avisos.append("Agee: a superação do CA básico só é admitida em terreno com mais de 720 m² (Anexo XII, t.10)"
                          + (": este lote não chega a isso, então não há potencial com outorga." if area_lote is not None
                             else "; sem a área do lote, o potencial com outorga fica Não verificado."))
            teto, teto_nome = None, None
    if sigla == "AGEUC" and teto is not None and ca_bas is not None and teto > ca_bas:
        avisos.append("Ageuc privada: a parte residencial fica limitada ao CA 1,0; o CA acima disso é para uso não "
                      "residencial ou misto (Lei 11.181/19, art. 110, § 4º).")
    if teto is not None and ca_bas is not None and teto <= ca_bas:
        teto, teto_nome = None, None    # não há o que superar com outorga

    # Projeto Viário Prioritário: Anexo XII, t.10, linha PVP. Itens 2 a 4: CAbas do zoneamento, área total edificada até
    # 1.000 m², sem CAmax/CAcent, altura até 8,0 m. Item 5: sobre Zeis-1, Zeis-2 e Aeis-2 os critérios são definidos em
    # conjunto pelos órgãos de habitação e mobilidade (nada a calcular). Item 6 (equipamento municipal) só vale para esse uso.
    pvp = None
    if any(str(a).startswith("Lote atingido por Projeto Viário Prioritário") for a in res.get("alertas") or []):
        if sigla.replace("_", "-") in ("ZEIS-1", "ZEIS-2", "AEIS-2"):
            pvp = "conjunto"
            ca_bas, ca_bas_txt = None, "definido em conjunto pelos órgãos de habitação e de mobilidade (PVP sobre Zeis/Aeis-2)"
        else:
            pvp = {"alt_m": 8.0, "area_max": 1000.0}
        teto, teto_nome, teto_nv = None, None, None
        # "Não se aplica CAmax ou CAcent" (item 3): os avisos sobre o teto com outorga (centralidade, Ageuc, Agee) não valem aqui
        avisos = [a for a in avisos if not a.startswith(("Centralidade local não verificada", "Agee: a superação",
                                                         "Ageuc privada"))]

    quota_bruta = ca.get("qt_cent_m2_un") if (centralidade and ca.get("qt_cent_m2_un") is not None) else ca.get("qt_m2_un")
    quota = quota_do_lote(quota_bruta, area_lote)
    unidades, unidades_txt = None, None
    if residencial_proibido:
        quota = None
        unidades_txt = "não se aplica: uso residencial proibido em Agee (art. 110, § 2º)"
    elif qt_area_terreno is True:
        unidades, unidades_txt = 1, "QT igual à área do terreno: só unidade unifamiliar nesta ADE"
        quota = area_lote
    elif qt_area_terreno == "setor":
        unidades, unidades_txt = None, "Não verificado: a quota depende do setor da ADE"
    elif quota == "sem_limite":
        unidades_txt = "sem limite pela quota nesta zona"
    elif isinstance(quota, (int, float)) and area_lote:
        unidades = int(area_lote // quota + EPS)
        unidades_txt = f"área do terreno ÷ quota de {quota:g} m²/unidade"
    elif isinstance(quota, (int, float)):
        unidades_txt = "Não verificado: sem a área do lote"
    else:
        unidades_txt = "Não verificado: sem quota numérica para este lote"

    return {
        "ca_bas": ca_bas, "ca_bas_txt": ca_bas_txt,
        # Bacia da Pampulha sem setor mapeado (t.10, obs. 1 e 2): o CA básico da zona só vale fora dos setores 1 e 2
        "ca_bas_ressalva": ("se o lote não for do setor 1 ou 2 da ADE Bacia da Pampulha, onde o CA básico é 0,3 e 0,6 "
                            "(Anexo XII, t.10)") if bacia_sem_setor and isinstance(ca_bas, (int, float)) and ca_bas > 0.3 else None,
        "ca_teto": teto, "ca_teto_nome": teto_nome, "ca_teto_nv": teto_nv,
        "pvp": pvp,
        "centralidade": centralidade,
        "quota": quota if isinstance(quota, (int, float)) else None,
        "quota_sem_limite": quota == "sem_limite",
        "unidades": unidades, "unidades_txt": unidades_txt,
        # a da Agee (720 m², art. 110) já vem nos avisos acima; a da CR (terreno acima de 750 m²) só vale acima
        # desse limite, e viabilidade.js a mostra com a área do lote
        "ca_obs": None if (sigla == "AGEE" or str(ca_obs or "").startswith("Centralidade Regional: terrenos >750m2"))
                  else ca_obs,
        "avisos_ca": avisos,
    }


# ------------------------------------------------------------------------------------------
# A conta (espelhada em webapp/static/viabilidade.js)
# ------------------------------------------------------------------------------------------

def _r(v: float, casas: int) -> float:
    """Arredonda como o Math.round do JavaScript (meio para cima), para as duas contas darem o mesmo número."""
    f = 10 ** casas
    return math.floor(v * f + 0.5) / f


def resumir(tabela, pe_direito: float, teto_m, area_lote, ca_bas, ca_teto, area_max=None) -> dict:
    """Andares que cabem, área de cada um e o confronto com o CA.

    - andar k (1 = térreo): laje de cobertura a k x pé-direito; o afastamento usa o H
      arredondado pela nota 6 da t.4; a altura do prédio é k x pé-direito (≤ teto do lote);
    - área possível = mínimo entre o potencial do CA e a soma das áreas dos andares que cabem;
    - andares para usar o CA = o menor número de andares cuja soma alcança o potencial.
    Toda a área dos andares é tratada como computável (as áreas não computadas da t.7.1 do
    Anexo XII ficam fora da conta, e isso é dito na tela). area_max: teto de área em m² além do CA
    (Projeto Viário Prioritário, t.10: área total edificada até 1.000 m²)."""
    por_h = {int(l[0]): l for l in tabela}
    h_ultimo = max(por_h) if por_h else 0
    zerou = bool(tabela) and float(tabela[-1][2]) < AREA_MIN_ANDAR   # a tabela termina no primeiro H sem área
    andares = []
    fim = None
    acumulado = 0.0
    k = 0
    while True:
        k += 1
        altura = _r(k * pe_direito, 4)
        if teto_m is not None and altura > teto_m + EPS:
            fim = "teto"
            break
        h = arredondar_h(altura)
        linha = por_h.get(h)
        if linha is None:
            # acima do fim da tabela: depois do primeiro zero, não cabe; tabela que parou por tempo
            # ou nos 100 m, "não calculado" (nunca "cabe")
            fim = "afastamentos" if (zerou and h > h_ultimo) else "limite_calculo"
            break
        area = float(linha[2])
        if area < AREA_MIN_ANDAR:
            fim = "afastamentos"
            break
        acumulado += area
        andares.append({"n": k, "h": h, "altura": altura, "lateral": float(linha[1]),
                        "area": _r(area, 1), "acumulado": _r(acumulado, 1), "limitante": linha[3]})
        if k > 400:   # trava de segurança (pé-direito mínimo aceito é 2,5 m e H vai até 100 m)
            fim = "limite_calculo"
            break
    n_vol = len(andares)
    volume = _r(acumulado, 1)

    def confronto(ca):
        if ca is None or area_lote is None:
            return None
        potencial = _r(area_lote * ca, 2)
        if area_max is not None:
            potencial = min(potencial, area_max)
        if n_vol == 0:
            return {"ca": ca, "potencial": potencial, "area": 0.0, "andares": 0,
                    "limitante": "volume", "cabe_todo": False, "sobra_ca": potencial}
        if volume + EPS >= potencial:
            n = next(a["n"] for a in andares if a["acumulado"] + 0.05 >= potencial)
            return {"ca": ca, "potencial": potencial, "area": potencial, "andares": n,
                    "limitante": "CA", "cabe_todo": True, "sobra_ca": 0.0}
        return {"ca": ca, "potencial": potencial, "area": volume, "andares": n_vol,
                "limitante": "volume", "cabe_todo": False, "sobra_ca": _r(potencial - volume, 1)}

    # o mesmo lote sem escalonar: N andares iguais, todos com o afastamento do último (o que cabe no N-ésimo);
    # o melhor N, limitado pelo potencial do CA mais alto que houver
    teto_ca = ca_teto if ca_teto is not None else ca_bas
    pot = None if (teto_ca is None or area_lote is None) else _r(area_lote * teto_ca, 2)
    if pot is not None and area_max is not None:
        pot = min(pot, area_max)
    reto, melhor = None, 0.0
    for a in andares:
        v = a["n"] * a["area"]
        if pot is not None:
            v = min(v, pot)
        if v > melhor + 0.05:
            melhor, reto = v, {"andares": a["n"], "area": _r(v, 1), "area_andar": a["area"]}

    terreo = andares[0] if andares else None
    return {
        "pe_direito": pe_direito,
        "andares": andares,
        "n_volume": n_vol,
        "area_volume": volume,
        "altura_volume": _r(n_vol * pe_direito, 2),
        "fim": fim,                         # teto | afastamentos | limite_calculo
        "terreo_area": terreo["area"] if terreo else 0.0,
        "terreo_limitante": terreo["limitante"] if terreo else None,
        "basico": confronto(ca_bas),
        "maximo": confronto(ca_teto),
        "reto": reto,
    }


def _chave_regime(r):
    p = r["maximo"] or r["basico"]
    return p["area"] if p else r["area_volume"]


def resumir_regimes(volume, pe_direito: float, teto_m, area_lote, ca_bas, ca_teto, area_max=None):
    """(resultado, "principal" | "alternativa"). Algumas regras do Anexo XII mudam com a altura TOTAL da
    edificação, não andar a andar: Zeis e Aeis até 13 m (t.3.1, notas 1 e 2; t.4) e ADE Barragem Santa
    Lúcia acima de 15 m (t.3.1 e t.4). Nesses lotes o servidor manda, além da tabela principal, a
    `alternativa`: a tabela da outra regra, que só vale para edificação de até `ate_m` metros. Fica a que
    dá mais área (empate: a alternativa, mais baixa). Espelhada em viabilidade.js (resumirRegimes)."""
    r = resumir(volume["tabela"], pe_direito, teto_m, area_lote, ca_bas, ca_teto, area_max)
    alt = volume.get("alternativa")
    if not alt:
        return r, "principal"
    teto_a = alt["ate_m"] if teto_m is None else min(teto_m, alt["ate_m"])
    ra = resumir(alt["tabela"], pe_direito, teto_a, area_lote, ca_bas, ca_teto, area_max)
    if _chave_regime(ra) + 0.05 >= _chave_regime(r):
        return ra, "alternativa"
    return r, "principal"
