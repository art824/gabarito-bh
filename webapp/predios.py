"""Prédios 3D do mapa do topo da ficha (lado do servidor).

Pedaços de mapa prontos (contornos da Overture com altura), gerados fora do servidor e só lidos do
disco: não ocupam memória. Pasta: data/predios, ou a variável PREDIOS_DIR. Sem a pasta, as rotas
dão 404 e o mapa fica plano, como antes.
"""
import gzip
import os
from pathlib import Path

from flask import Response, request, send_from_directory

PASTA_PADRAO = Path(__file__).resolve().parent.parent / "data" / "predios"
TIPO = "application/x-protobuf"


def descompactando(arq):
    """Descompacta aos poucos (64 KB por vez) para quem não aceita gzip: nada de arquivo inteiro na memória."""
    def pedacos():
        with gzip.open(arq, "rb") as f:
            yield from iter(lambda: f.read(65536), b"")
    return pedacos()


def _registrar_quadrados(app, rota, pasta):
    """Serve meta.json e os quadrados E_N.bin (guardados em .bin.gz) de uma pasta, com cache longo."""
    nome_ep = rota.strip("/")

    def meta():
        resp = send_from_directory(pasta, "meta.json", mimetype="application/json")
        resp.headers["Cache-Control"] = "public, max-age=3600"
        return resp

    def quadrado(e, n):
        nome = f"{e}_{n}.bin.gz"
        if "gzip" in request.headers.get("Accept-Encoding", ""):
            resp = send_from_directory(pasta, nome, mimetype="application/octet-stream")
            resp.headers["Content-Encoding"] = "gzip"
        elif (pasta / nome).is_file():
            resp = Response(descompactando(pasta / nome), mimetype="application/octet-stream")
        else:
            return "", 404
        resp.headers["Vary"] = "Accept-Encoding"
        resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return resp

    app.add_url_rule(f"/{nome_ep}/meta.json", f"{nome_ep}_meta", meta)
    app.add_url_rule(f"/{nome_ep}/<int:e>_<int:n>.bin", f"{nome_ep}_quadrado", quadrado)


def registrar_terreno(app, pasta=None):
    """Altitude do chão para o "Baixar entorno 3D": um arquivo por quadrado de 1 km (scripts/gerar_terreno.py)."""
    _registrar_quadrados(app, "terreno", Path(pasta or os.environ.get("TERRENO_DIR") or PASTA_PADRAO.parent / "terreno"))


def registrar_curvas(app, pasta=None):
    """Curvas de nível de 1 m, compactas, para montar o terreno de 1 m no navegador (scripts/gerar_curvas.py)."""
    _registrar_quadrados(app, "curvas", Path(pasta or os.environ.get("CURVAS_DIR") or PASTA_PADRAO.parent / "curvas"))


def registrar_predios(app, pasta=None):
    pasta = Path(pasta or os.environ.get("PREDIOS_DIR") or PASTA_PADRAO)
    registrar_terreno(app)
    registrar_curvas(app)

    @app.route("/predios/meta.json")
    def predios_meta():
        resp = send_from_directory(pasta, "meta.json", mimetype="application/json")
        resp.headers["Cache-Control"] = "public, max-age=3600"
        return resp

    @app.route("/predios/<int:z>/<int:x>/<int:y>.pbf")
    def predios_pedaco(z, x, y):
        nome = f"{z}/{x}/{y}.pbf"
        if (pasta / (nome + ".gz")).is_file():          # normal: guardado já compactado
            if "gzip" in request.headers.get("Accept-Encoding", ""):
                resp = send_from_directory(pasta, nome + ".gz", mimetype=TIPO)
                resp.headers["Content-Encoding"] = "gzip"
            else:
                resp = Response(descompactando(pasta / (nome + ".gz")), mimetype=TIPO)
            resp.headers["Vary"] = "Accept-Encoding"
        else:
            resp = send_from_directory(pasta, nome, mimetype=TIPO)
        # o endereço leva ?v=<versão do meta.json>: pode ficar um ano no cache do navegador
        resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return resp
