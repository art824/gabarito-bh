"""Busca reversa "Explorar a cidade" (lado do servidor): só entrega arquivos prontos de data/busca/.

O filtro roda inteiro no navegador sobre um índice em colunas (scripts/gerar_busca.py; contrato em
docs/busca_reversa.md): 0 MB de RAM no Render. Os arquivos ficam guardados já em gzip e saem com
Content-Encoding: gzip (o navegador descompacta sozinho). Pasta: data/busca, ou a variável BUSCA_DIR.
Sem a pasta, as rotas de dados dão 404.

Cache: pedido com ?v=<meta.gerado> fica um ano no navegador (o endereço muda quando os dados mudam);
sem ?v=, uma hora. meta.json é sempre uma hora.
"""
import gzip
import os
from pathlib import Path

from flask import Response, render_template, request, send_from_directory

PASTA_PADRAO = Path(__file__).resolve().parent.parent / "data" / "busca"
TIPO = "application/octet-stream"


def descompactando(arq):
    """Conteúdo de um .gz descompactado aos poucos (64 KB por vez), para quem não aceita gzip (robô, curl):
    descompactar inteiro na memória chegava a ~66 MB de pico no indice.bin, num servidor que já roda perto de 512 MB."""
    def pedacos():
        with gzip.open(arq, "rb") as f:
            yield from iter(lambda: f.read(65536), b"")
    return pedacos()


def _gz(pasta, nome):
    """Entrega pasta/nome (guardado como nome.gz): compactado se o navegador aceita, senão descompactado aqui."""
    arq = pasta / nome
    if not arq.is_file():
        return "", 404
    if "gzip" in request.headers.get("Accept-Encoding", ""):
        resp = send_from_directory(pasta, nome, mimetype=TIPO)
        resp.headers["Content-Encoding"] = "gzip"
    else:
        resp = Response(descompactando(arq), mimetype=TIPO)
    resp.headers["Vary"] = "Accept-Encoding"
    resp.headers["Cache-Control"] = ("public, max-age=31536000, immutable" if request.args.get("v")
                                     else "public, max-age=3600")
    return resp


def registrar_busca(app, pasta=None):
    pasta = Path(pasta or os.environ.get("BUSCA_DIR") or PASTA_PADRAO)

    @app.route("/onde")
    def onde():
        # v4: a pergunta ao contrário respondida como uma ficha ("ficha da cidade"); mesmos dados de /busca/
        return render_template("onde.html")

    @app.route("/busca/meta.json")
    def busca_meta():
        if not (pasta / "meta.json").is_file():
            return "", 404
        resp = send_from_directory(pasta, "meta.json", mimetype="application/json")
        resp.headers["Cache-Control"] = "public, max-age=3600"
        return resp

    @app.route("/busca/indice.bin")
    def busca_indice():
        return _gz(pasta, "indice.bin.gz")

    @app.route("/busca/c/<int:e>_<int:n>.bin")
    def busca_contornos(e, n):
        return _gz(pasta / "c", f"{e}_{n}.bin.gz")
