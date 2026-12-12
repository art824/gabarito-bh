# -*- coding: utf-8 -*-
"""Painel privado de uso: o que foi consultado, onde e o que falhou, na hora.

Grava UM registro por consulta (ou DXF), no servidor. Nunca grava IP, User-Agent,
endereço digitado, índice cadastral ou lote: só data/hora, bairro, zona, o que
falhou, celular/computador e o ponto arredondado a ~1 km (para o mapa).

Onde grava:
  - SUPABASE_URL + SUPABASE_SERVICE_KEY: tabela `eventos` (scripts/painel_supabase.sql);
  - sem elas: arquivo SQLite em data/ (serve para rodar local; no Render grátis o
    disco é apagado a cada deploy, e o painel avisa isso na tela).
Só existe se PAINEL_SENHA estiver definida (ou o Supabase, para já ir juntando).
A gravação é em segundo plano: se o banco cair, o site não sente.
"""
import csv
import hashlib
import io
import json
import os
import queue
import re
import sqlite3
import threading
import time
import urllib.parse
import urllib.request
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path

from flask import Response, abort, g, jsonify, render_template, request, template_rendered

BRT = timezone(timedelta(hours=-3))
ARQUIVO = Path(__file__).resolve().parent.parent / "data" / "painel.sqlite"
CAMPOS = ("ts", "tipo", "bairro", "zona", "modo", "erro", "cindacta_falhou",
          "desenho_falhou", "lat", "lon", "dispositivo")
MAX_LINHAS = 50000  # teto de leitura do painel

_RE_ROBO = re.compile(r"bot|crawl|spider|monitor|uptime|ping|preview|headless|python-requests|curl|whatsapp|facebookexternalhit|skype", re.I)
_fila: "queue.Queue[dict]" = queue.Queue(maxsize=2000)
_recentes: dict = {}  # impressão -> horário; só na memória, para não contar recarga
_trava = threading.Lock()


def _supabase():
    url, chave = os.environ.get("SUPABASE_URL", "").strip(), os.environ.get("SUPABASE_SERVICE_KEY", "").strip()
    return (url.rstrip("/"), chave) if url and chave else None


def ativo() -> bool:
    return bool(os.environ.get("PAINEL_SENHA") or _supabase())


# ---------------------------------------------------------------- armazenamento
def _pedir(metodo, caminho, corpo=None):
    url, chave = _supabase()
    cab = {"apikey": chave, "Content-Type": "application/json", "Prefer": "return=minimal"}
    if chave.startswith("eyJ"):  # chave antiga (JWT); a nova (sb_secret_) vai só em apikey
        cab["Authorization"] = "Bearer " + chave
    req = urllib.request.Request(url + "/rest/v1/" + caminho, method=metodo, headers=cab,
                                 data=None if corpo is None else json.dumps(corpo).encode())
    with urllib.request.urlopen(req, timeout=8) as r:
        dados = r.read()
    return json.loads(dados) if dados else None


def _sqlite():
    ARQUIVO.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(ARQUIVO, timeout=5)
    con.execute("CREATE TABLE IF NOT EXISTS eventos (" + ",".join(CAMPOS) + ")")
    return con


def gravar(registro: dict) -> None:
    if _supabase():
        _pedir("POST", "eventos", registro)
        return
    with closing(_sqlite()) as con, con:
        con.execute(f"INSERT INTO eventos VALUES ({','.join('?' * len(CAMPOS))})",
                    [registro.get(c) for c in CAMPOS])


def ler(desde: str) -> list:
    """Registros com ts >= desde (ISO em UTC), mais novos primeiro."""
    if not _supabase():
        with closing(_sqlite()) as con:
            cur = con.execute("SELECT * FROM eventos WHERE ts >= ? ORDER BY ts DESC LIMIT ?", (desde, MAX_LINHAS))
            return [dict(zip(CAMPOS, linha)) for linha in cur.fetchall()]
    linhas = []
    while len(linhas) < MAX_LINHAS:
        filtro = urllib.parse.urlencode({"select": ",".join(CAMPOS), "ts": "gte." + desde,
                                         "order": "ts.desc", "limit": 1000, "offset": len(linhas)})
        parte = _pedir("GET", "eventos?" + filtro) or []
        linhas += parte
        if len(parte) < 1000:
            break
    return linhas


def _escritor():
    while True:
        registro = _fila.get()
        for tentativa in range(3):
            try:
                gravar(registro)
                break
            except Exception as e:  # nunca derruba nada; só avisa no log
                print(f"[PAINEL][aviso] falha ao gravar ({tentativa + 1}/3): {type(e).__name__}", flush=True)
                time.sleep(5 * (tentativa + 1))


# ---------------------------------------------------------------- coleta
def _visitante_real() -> bool:
    """Tira o lixo: robôs, o dono (cookie de /?interno=1), prefetch e fetch de script."""
    h = request.headers
    if request.method == "HEAD" or _RE_ROBO.search(h.get("User-Agent", "")):
        return False
    if request.cookies.get("gab_interno") == "1" or request.args.get("interno") == "1":
        return False
    if h.get("Sec-Purpose") or h.get("Purpose"):
        return False
    return bool(h.get("Sec-Fetch-Mode"))  # sem isso é quase sempre script ou robô de e-mail


def _repetida() -> bool:
    """A mesma pessoa abrindo a mesma ficha em 10 min conta uma vez."""
    ip = (request.headers.get("CF-Connecting-IP")
          or request.headers.get("X-Forwarded-For", "").split(",")[0] or request.remote_addr or "")
    alvo = "|".join([ip, request.headers.get("User-Agent", ""), request.full_path,
                     json.dumps(sorted(request.form.items()))])
    chave = hashlib.sha256(alvo.encode()).hexdigest()
    agora = time.time()
    with _trava:
        if len(_recentes) > 5000:
            _recentes.clear()
        antes = _recentes.get(chave, 0)
        _recentes[chave] = agora
    return agora - antes < 600


def registrar_evento(tipo: str, **campos) -> None:
    registro = dict.fromkeys(CAMPOS)
    registro.update(campos)
    registro["ts"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    registro["tipo"] = tipo
    registro["cindacta_falhou"] = bool(registro["cindacta_falhou"])
    registro["desenho_falhou"] = bool(registro["desenho_falhou"])
    ua = request.headers.get("User-Agent", "")
    registro["dispositivo"] = "celular" if re.search(r"Mobi|Android|iPhone", ua) else "computador"
    try:
        _fila.put_nowait(registro)
    except queue.Full:
        pass


def _arredondar(v):
    try:
        return round(float(v), 2)
    except (TypeError, ValueError):
        return None


def _guardar_contexto(_app, template, context, **_):
    if template.name == "consulta.html":
        g.painel_ctx = context


def _coletar(resp):
    try:
        if not ativo() or not _visitante_real():
            return resp
        if request.path == "/consulta/dxf":
            if resp.status_code in (200, 422) and not _repetida():
                registrar_evento("dxf", erro="dxf_sem_desenho" if resp.status_code == 422 else None,
                                 lat=_arredondar(request.args.get("lat")), lon=_arredondar(request.args.get("lon")))
            return resp
        ctx = g.get("painel_ctx")
        if request.path != "/consulta" or ctx is None or resp.status_code != 200 or _repetida():
            return resp
        res = ctx.get("resultado")
        modo = ctx.get("modo")
        if res:
            zon = res.get("zoneamento") or {}
            estudo = ctx.get("estudo") or {}
            ponto = estudo
            registrar_evento(
                "consulta", modo=modo, bairro=res.get("bairro_oficial"), zona=zon.get("sigla"),
                cindacta_falhou=not (ctx.get("cindacta") or {}).get("disponivel"),
                desenho_falhou=bool(estudo.get("anexo_indisponivel")),
                lat=_arredondar(ponto.get("lat")), lon=_arredondar(ponto.get("lon")))
        elif ctx.get("tipo_erro"):
            registrar_evento("erro", modo=modo, erro=ctx["tipo_erro"])
    except Exception as e:  # a coleta nunca pode derrubar uma página
        print(f"[PAINEL][aviso] coleta: {type(e).__name__}", flush=True)
    return resp


# ---------------------------------------------------------------- painel
def registrar(app, excedeu_limite):
    template_rendered.connect(_guardar_contexto, app)
    app.after_request(_coletar)
    threading.Thread(target=_escritor, daemon=True).start()

    @app.context_processor
    def _flag():
        return {"painel_ativo": ativo()}

    def _exigir_senha():
        senha = os.environ.get("PAINEL_SENHA", "")
        if not senha:
            abort(404)
        dada = (request.authorization.password if request.authorization else "") or ""
        if hashlib.sha256(dada.encode()).digest() == hashlib.sha256(senha.encode()).digest():
            return None
        if dada and excedeu_limite("painel", 10, 600):
            return Response("Muitas tentativas. Espere alguns minutos.", 429)
        return Response("Senha necessária.", 401, {"WWW-Authenticate": 'Basic realm="Painel", charset="UTF-8"'})

    def _periodo():
        try:
            dias = min(max(int(request.args.get("dias", 7)), 1), 3650)
        except ValueError:
            dias = 7
        hoje = datetime.now(BRT).replace(hour=0, minute=0, second=0, microsecond=0)
        return (hoje - timedelta(days=dias - 1)).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    def _privado(resp):
        resp.headers["Cache-Control"] = "no-store"
        resp.headers["X-Robots-Tag"] = "noindex, nofollow"
        return resp

    @app.route("/painel")
    def painel():
        negado = _exigir_senha()
        return negado or _privado(Response(render_template("painel.html"), mimetype="text/html"))

    @app.route("/painel/dados")
    def painel_dados():
        negado = _exigir_senha()
        if negado:
            return negado
        try:
            linhas = ler(_periodo())
        except Exception as e:
            return _privado(jsonify({"erro": f"Não consegui ler o banco ({type(e).__name__})."})), 502
        return _privado(jsonify({"linhas": linhas, "banco": "supabase" if _supabase() else "arquivo",
                                 "cortado": len(linhas) >= MAX_LINHAS}))

    @app.route("/painel/csv")
    def painel_csv():
        negado = _exigir_senha()
        if negado:
            return negado
        saida = io.StringIO()
        w = csv.DictWriter(saida, fieldnames=CAMPOS, extrasaction="ignore")
        w.writeheader()
        w.writerows(ler(_periodo()))
        return _privado(Response(saida.getvalue(), mimetype="text/csv",
                                 headers={"Content-Disposition": "attachment; filename=gabarito_eventos.csv"}))
