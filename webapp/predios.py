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


def registrar_predios(app, pasta=None):
    pasta = Path(pasta or os.environ.get("PREDIOS_DIR") or PASTA_PADRAO)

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
                resp = Response(gzip.decompress((pasta / (nome + ".gz")).read_bytes()), mimetype=TIPO)
            resp.headers["Vary"] = "Accept-Encoding"
        else:
            resp = send_from_directory(pasta, nome, mimetype=TIPO)
        # o endereço leva ?v=<versão do meta.json>: pode ficar um ano no cache do navegador
        resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return resp
