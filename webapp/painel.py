# -*- coding: utf-8 -*-
"""Coleta anônima de uso para a Central do Gabarito (site separado, privado, fora deste repositório).

O que grava, por evento (tabela `eventos` no Supabase):
  - visita: página aberta (só o caminho, sem parâmetros), site de origem (só o domínio) e celular/computador;
  - consulta / erro / dxf: bairro, zona, ponto arredondado a ~1 km, modo, o que falhou;
  - acao: nome de um clique da lista fixa ACOES (ex.: mapa_3d, baixar_entorno_3d).
Nunca grava IP, User-Agent, endereço digitado, índice cadastral nem o lote.
`visitante` é um código de 12 letras que muda TODO DIA (sal aleatório na memória): serve para contar
pessoas diferentes no dia e não permite seguir ninguém de um dia para o outro.

Como grava: chave SECRETA do Supabase, só na variável SUPABASE_KEY do Render (nunca no código). A chave pública
NÃO grava mais: o INSERT dela foi revogado em 22/12/2026, para ninguém de fora encher a tabela. Com ela no lugar da
secreta o banco responde 401 e nada é gravado; /e/estado diz em "aviso". Quem lê é só o dono, logado na Central.
Liga sozinho no Render (variável RENDER, que o próprio Render define). Local: PAINEL_LOCAL=1.
A gravação é em segundo plano: se o banco cair, o site não sente.
"""
import hashlib
import hmac
import json
import os
import queue
import re
import secrets
import threading
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

from flask import g, request, template_rendered

BRT = timezone(timedelta(hours=-3))
# Endereço do projeto e chave pública: não são segredo (a chave publishable é feita para ir ao navegador).
SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://stzyupmnecfdqxwmgtti.supabase.co").rstrip("/")
SUPABASE_CHAVE = os.environ.get("SUPABASE_KEY", "sb_publishable_14UjF-WUf11reBTuzZFk3g_xjsIhjvd")

PAGINAS = {"/": "home", "/consulta": "consulta", "/sobre": "sobre", "/apoiar": "apoiar", "/exemplos": "exemplos",
           "/privacidade": "privacidade", "/baixar-lote-dxf-bh": "baixar-dxf", "/como-consultar-zoneamento-bh": "guia",
           "/onde": "explorar"}
ACOES = {"cta_consultar", "cta_explorar_em_breve", "cta_dxf", "cta_3d", "busca_enviada", "busca_falhou", "mapa_3d", "baixar_entorno_3d", "sol_aberto", "sol_baixar", "em_breve_clicado", "recado_enviado",
         "baixou_dxf", "estudo_beta_aberto", "estudo_bloqueado_celular", "slider_altura_usado", "link_copiado",
         "info_aberta", "tema_alternado", "relato_enviado", "reportar_desenho", "contato_email_clicado",
         "clique_campus_mobile", "clique_guia", "chegada_lote", "mapa_pronto", "erro_js", "parte_indisponivel",
         "apoio_aberto", "pix_copiado", "apoio_clicado", "doacao_pix_copiado", "doacao_aviso_aberto",
         "doacao_aviso_fechado", "doacao_contato_aberto", "doacao_link_clicado", "link_compartilhado",
         "cta_buscar", "cta_explorar", "saida_cmpu", "aba_escolhida", "aba_aberta", "levar_item", "mercado_tipo", "mercado_vista",
         "mercado_bh_inteira", "mercado_compara", "estudo_baixar_pedido", "estudo_sol_usado", "explorar_ficha_lei",
         "explorar_ficha_estudar", "explorar_ficha_levar", "explorar_pergunta", "explorar_filtro", "explorar_lugar", "explorar_lote"}

_RE_ROBO = re.compile(r"bot|crawl|spider|monitor|uptime|ping|preview|headless|python-requests|curl|wget|"
                      r"whatsapp|facebookexternalhit|skype|slurp|lighthouse|pagespeed", re.I)
_fila: "queue.Queue[dict]" = queue.Queue(maxsize=3000)
_recentes: dict = {}
_trava = threading.Lock()
_sal = {"dia": None, "valor": b""}
_estado = {"enfileirados": 0, "gravados": 0, "falhas": 0, "perdidos": 0, "ultimo_erro": None, "escritor_vivo": False}


def ativo() -> bool:
    # GABARITO_PREVIEW=1 (serviço de preview): nunca grava visita nem recado na coleta do site do ar
    if os.environ.get("GABARITO_PREVIEW") == "1":
        return False
    return bool(SUPABASE_URL and SUPABASE_CHAVE and (os.environ.get("RENDER") or os.environ.get("PAINEL_LOCAL")))


# ---------------------------------------------------------------- gravação
def _gravar_lote(registros: list) -> None:
    req = urllib.request.Request(
        SUPABASE_URL + "/rest/v1/eventos", method="POST", data=json.dumps(registros).encode(),
        headers={"apikey": SUPABASE_CHAVE, "Content-Type": "application/json", "Prefer": "return=minimal"})
    with urllib.request.urlopen(req, timeout=8) as r:
        r.read()


def _escritor():
    _estado["escritor_vivo"] = True
    while True:
        _estado["fase"] = "esperando"
        lote = [_fila.get()]
        _estado["fase"], _estado["desde"] = "juntando", int(time.time())
        time.sleep(2)  # junta o que chegar nesse meio-tempo num envio só
        while len(lote) < 200:
            try:
                lote.append(_fila.get_nowait())
            except queue.Empty:
                break
        for tentativa in range(3):
            try:
                _estado["fase"], _estado["desde"] = "gravando", int(time.time())
                _gravar_lote(lote)
                _estado["fase"] = "esperando"
                if not _estado["gravados"]:
                    print(f"[CENTRAL] primeira gravação ok ({len(lote)} eventos)", flush=True)
                _estado["gravados"] += len(lote)
                break
            except Exception as e:  # nunca derruba nada; só avisa no log
                cod = getattr(e, "code", None)
                if cod:   # o corpo diz o motivo: 42501 = a chave é válida mas não tem permissão de gravar; sem código = chave inválida
                    try:
                        cod = f"{cod} {json.loads(e.read(500)).get('code') or 'chave não reconhecida'}"
                    except Exception:
                        pass
                _estado["falhas"] += 1
                _estado["ultimo_erro"] = f"{type(e).__name__} {cod or ''}".strip()
                print(f"[CENTRAL][aviso] falha ao gravar {len(lote)} ({tentativa + 1}/3): {_estado['ultimo_erro']}", flush=True)
                time.sleep(5 * (tentativa + 1))
        else:
            # três falhas seguidas: devolve o lote para a fila (até o limite dela) e tenta de novo em 1 minuto, em vez de perder os eventos
            for r in lote:
                try:
                    _fila.put_nowait(r)
                except queue.Full:
                    _estado["perdidos"] += 1
            _estado["fase"] = "pausa"
            time.sleep(60)


def guardar_mensagem(registro: dict) -> bool:
    """Relato ou recado escrito por alguém: vai para a tabela `mensagens` (só o dono lê, no painel do Supabase).
    Existe porque o Render grátis bloqueia SMTP e o e-mail não sai. Nunca propaga erro."""
    if not ativo():
        return False
    extra = [str(registro[k]) for k in ("tipo", "endereco", "lat", "lon") if registro.get(k) and registro.get("origem") == "desenho do lote"]
    texto = str(registro.get("mensagem") or registro.get("comentario") or "")
    linha = {"origem": registro.get("origem"), "nome": registro.get("nome"), "contato": registro.get("contato"),
             "pagina": registro.get("pagina"), "mensagem": " | ".join(extra + [texto]) if extra else texto}
    try:
        req = urllib.request.Request(
            SUPABASE_URL + "/rest/v1/mensagens", method="POST", data=json.dumps(linha).encode(),
            headers={"apikey": SUPABASE_CHAVE, "Content-Type": "application/json", "Prefer": "return=minimal"})
        with urllib.request.urlopen(req, timeout=5) as r:
            r.read()
        return True
    except Exception as e:
        print(f"[RELATO][aviso] não guardado no banco: {type(e).__name__} {getattr(e, 'code', '')}", flush=True)
        return False


# ---------------------------------------------------------------- quem é
def _ip():
    return (request.headers.get("CF-Connecting-IP")
            or request.headers.get("X-Forwarded-For", "").split(",")[0].strip() or request.remote_addr or "")


def _visitante() -> str:
    dia = datetime.now(BRT).strftime("%Y-%m-%d")
    fixo = os.environ.get("PAINEL_SAL")
    if fixo:  # sal secreto do Render + dia: o mesmo código o dia todo, mesmo se o servidor dormir e acordar
        return hmac.new((fixo + "|" + dia).encode(), (_ip() + "|" + request.headers.get("User-Agent", "")).encode(),
                        hashlib.sha256).hexdigest()[:12]
    with _trava:
        if _sal["dia"] != dia:
            _sal["dia"], _sal["valor"] = dia, secrets.token_bytes(16)
        sal = _sal["valor"]
    return hashlib.sha256(sal + (_ip() + "|" + request.headers.get("User-Agent", "")).encode()).hexdigest()[:12]


def _dono() -> bool:
    return request.cookies.get("gab_interno") == "1" or request.args.get("interno") == "1"


def _humano() -> bool:
    h = request.headers
    if request.method == "HEAD" or _RE_ROBO.search(h.get("User-Agent", "")) or _dono():
        return False
    if h.get("Sec-Purpose") or h.get("Purpose"):
        return False
    return bool(h.get("Sec-Fetch-Mode"))  # sem isso é quase sempre script ou robô de e-mail


def _repetida(extra="") -> bool:
    """A mesma pessoa repetindo a mesma coisa em 10 min conta uma vez (recarregar a página não infla)."""
    chave = hashlib.sha256("|".join([_ip(), request.headers.get("User-Agent", ""), request.full_path,
                                     json.dumps(sorted(request.form.items())), extra]).encode()).hexdigest()
    agora = time.time()
    with _trava:
        if len(_recentes) > 8000:
            for k in [k for k, t in _recentes.items() if agora - t > 600]:
                _recentes.pop(k, None)
            if len(_recentes) > 8000:
                _recentes.clear()
        antes = _recentes.get(chave, 0)
        _recentes[chave] = agora
    return agora - antes < 600


def _origem():
    utm = request.args.get("utm_source")
    if utm:
        return ("utm:" + re.sub(r"[^a-z0-9._-]", "", utm.lower()))[:80]
    ref = request.headers.get("Referer", "")
    try:
        host = (urllib.parse.urlsplit(ref).hostname or "").lower()
    except ValueError:
        return None
    if not host or host.endswith("gabaritoarq.com.br") or host.endswith("onrender.com"):
        return None
    host = re.sub(r"[^a-z0-9.-]", "", host)   # o Referer é texto de quem visita
    return host[4:80] if host.startswith("www.") else host[:80]


def _num(v):
    try:
        v = round(float(v), 2)
        return v if v == v else None
    except (TypeError, ValueError):
        return None


def _bh(lat, lon):
    lat, lon = _num(lat), _num(lon)
    if lat is None or lon is None or not (-20.3 <= lat <= -19.6 and -44.3 <= lon <= -43.7):
        return None, None
    return lat, lon


def _cortar(v, n):
    return None if v in (None, "") else str(v)[:n]


_escritor_thread = {"t": None, "pid": None}


def _garantir_escritor() -> None:
    """O gravador é uma thread; se o processo foi copiado (fork do servidor) ela não existe na cópia e a fila
    enchia sem ninguém gravar (bug real de 22/12/2026). Confere o processo e se a thread está viva."""
    t = _escritor_thread["t"]
    if t is not None and t.is_alive() and _escritor_thread["pid"] == os.getpid():
        return
    with _trava:
        t = _escritor_thread["t"]
        if t is not None and t.is_alive() and _escritor_thread["pid"] == os.getpid():
            return
        t = threading.Thread(target=_escritor, daemon=True)
        t.start()
        _escritor_thread["t"], _escritor_thread["pid"] = t, os.getpid()
        _estado["iniciado_pid"] = os.getpid()


def _depois_do_fork() -> None:
    """Na cópia do processo, fila e travas herdadas podem vir presas por threads que não existem mais: recria."""
    global _fila, _trava
    antigos = []
    try:
        while True:
            antigos.append(_fila.get_nowait())
    except Exception:
        pass
    _fila, _trava = queue.Queue(maxsize=3000), threading.Lock()
    for r in antigos[-3000:]:
        _fila.put_nowait(r)
    _escritor_thread["t"] = None


if hasattr(os, "register_at_fork"):
    os.register_at_fork(after_in_child=_depois_do_fork)


def registrar_evento(tipo: str, **campos) -> None:
    ua = request.headers.get("User-Agent", "")
    registro = {
        "ts": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "tipo": tipo,
        "dispositivo": "celular" if re.search(r"Mobi|Android|iPhone|iPad", ua) else "computador",
        "visitante": _visitante(),
        "cindacta_falhou": bool(campos.pop("cindacta_falhou", False)),
        "desenho_falhou": bool(campos.pop("desenho_falhou", False)),
    }
    limites = {"bairro": 80, "zona": 40, "modo": 20, "erro": 60, "pagina": 60, "origem": 80, "acao": 40}
    for k, n in limites.items():
        registro[k] = _cortar(campos.get(k), n)
    registro["lat"], registro["lon"] = _bh(campos.get("lat"), campos.get("lon"))
    pais = (request.headers.get("CF-IPCountry") or "").upper()  # país do visitante dito pela Cloudflare (nunca a cidade nem o IP)
    registro["pais"] = pais if re.fullmatch(r"[A-Z]{2}", pais) and pais not in ("XX", "T1") else None
    _garantir_escritor()
    try:
        _fila.put_nowait(registro)
        _estado["enfileirados"] += 1
    except queue.Full:
        pass


# ---------------------------------------------------------------- coleta no servidor
def _guardar_contexto(_app, template, context, **_):
    if template.name == "consulta.html":
        g.painel_ctx = context


def _coletar(resp):
    try:
        if not ativo() or not _humano():
            return resp
        caminho = request.path.rstrip("/") or "/"
        if caminho == "/consulta/dxf":
            if resp.status_code in (200, 422) and not _repetida():
                registrar_evento("dxf", erro="dxf_sem_desenho" if resp.status_code == 422 else None,
                                 lat=request.args.get("lat"), lon=request.args.get("lon"))
            return resp
        navegacao = request.headers.get("Sec-Fetch-Mode") == "navigate"
        ctx = g.get("painel_ctx")
        if caminho == "/consulta" and ctx is not None and resp.status_code == 200:
            res, modo = ctx.get("resultado"), ctx.get("modo")
            if res and not _repetida():
                zon = res.get("zoneamento") or {}
                estudo = ctx.get("estudo") or {}
                registrar_evento(
                    "consulta", modo=modo, bairro=res.get("bairro_popular") or res.get("bairro_oficial"), zona=zon.get("sigla"),
                    cindacta_falhou=(ctx.get("cindacta") or {}).get("disponivel", True) is None and not (ctx.get("cindacta") or {}).get("sem_valor"),
                    desenho_falhou=bool(estudo.get("anexo_indisponivel")),
                    lat=estudo.get("lat"), lon=estudo.get("lon"), origem=_origem())
                return resp
            if ctx.get("tipo_erro") and not _repetida():
                registrar_evento("erro", modo=modo, erro=ctx["tipo_erro"])
                return resp
        if (navegacao and request.method == "GET" and resp.status_code == 200 and caminho in PAGINAS
                and not (caminho == "/consulta" and request.args) and not _repetida()):
            registrar_evento("visita", pagina=PAGINAS[caminho], origem=_origem())
    except Exception as e:  # a coleta nunca pode derrubar uma página
        print(f"[CENTRAL][aviso] coleta: {type(e).__name__}", flush=True)
    return resp


def registrar(app, excedeu_limite):
    template_rendered.connect(_guardar_contexto, app)
    app.after_request(_coletar)
    _garantir_escritor()

    @app.context_processor
    def _flag():
        return {"painel_ativo": ativo()}

    @app.route("/e/estado")
    def evento_estado():
        """Saúde da coleta (só contagens, nada pessoal nem chave): para conferir se os eventos estão sendo gravados."""
        aviso = None
        if SUPABASE_CHAVE.startswith("sb_publishable_"):
            aviso = "a chave pública não tem permissão de gravar: ponha a secreta em SUPABASE_KEY no Render"
        elif _estado["falhas"] and not _estado["gravados"]:
            aviso = "nenhum evento gravado desde que o site subiu: veja ultimo_erro"
        return {"aviso": aviso, "ativo": ativo(), "chave": "secreta" if SUPABASE_CHAVE.startswith("sb_secret_") else
                ("publica" if SUPABASE_CHAVE.startswith("sb_publishable_") else "outra"),
                "fila": _fila.qsize(), "agora": int(time.time()), "pid": os.getpid(),
                "thread_viva": bool(_escritor_thread["t"] and _escritor_thread["t"].is_alive()), **_estado}, 200, {"Cache-Control": "no-store"}

    @app.route("/e", methods=["POST"])
    def evento_cliente():
        """Cliques do navegador (espelho dos eventos do GA4, funciona mesmo com bloqueador)."""
        try:
            nome = request.get_data(as_text=True)[:40].strip()
            base, _, sub = nome.partition(":")   # "levar_item:dxf": o que foi escolhido vai depois dos dois-pontos
            if (ativo() and base in ACOES and (not sub or re.fullmatch(r"[a-z0-9_]{1,30}", sub))
                    and not _RE_ROBO.search(request.headers.get("User-Agent", "")) and not _dono() and not excedeu_limite("evento", 120, 600) and not _repetida(nome)):
                registrar_evento("acao", acao=nome)
        except Exception as e:
            print(f"[CENTRAL][aviso] evento: {type(e).__name__}", flush=True)
        return ("", 204, {"Cache-Control": "no-store"})
