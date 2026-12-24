"""Rotas da busca reversa (webapp/busca.py) num Flask mínimo: o app.py inteiro não sobe sem data/geo.

    python -I tests/test_busca_rotas.py

Confere que /busca/meta.json, /busca/indice.bin e /busca/c/E_N.bin entregam os arquivos de data/busca/
com Content-Encoding: gzip (e descompactados para quem não aceita gzip), cache certo e 404 para quadrado
que não existe.
"""
import gzip
import json
import sys
from pathlib import Path

from flask import Flask

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "webapp"))
from busca import registrar_busca  # noqa: E402

PASTA = RAIZ / "data" / "busca"
app = Flask(__name__, template_folder=str(RAIZ / "webapp" / "templates"), static_folder=str(RAIZ / "webapp" / "static"))
registrar_busca(app, PASTA)


@app.context_processor
def _contexto():  # o que o app.py injeta nas páginas (base.html)
    from flask import url_for
    return {"asset": lambda f: url_for("static", filename=f), "doacao_ativa": False, "doacao_pix": "", "painel_ativo": False}


cli = app.test_client()
GZ = {"Accept-Encoding": "gzip, deflate, br"}
falhas = []


def confere(cond, msg):
    print(("OK    " if cond else "FALHA ") + msg)
    if not cond:
        falhas.append(msg)


r = cli.get("/busca/meta.json")
meta = r.get_json()
confere(r.status_code == 200 and r.mimetype == "application/json", "meta.json 200 em JSON")
confere(meta["n"] > 300000 and "max-age=3600" in r.headers["Cache-Control"], f"meta.json com n={meta['n']} e cache de 1 h")

r = cli.get(f"/busca/indice.bin?v={meta['gerado']}", headers=GZ)
corpo = r.get_data()
confere(r.status_code == 200 and r.headers.get("Content-Encoding") == "gzip", "indice.bin com Content-Encoding: gzip")
confere(corpo == (PASTA / "indice.bin.gz").read_bytes(), "indice.bin entrega o .gz do disco sem mexer")
confere("immutable" in r.headers["Cache-Control"] and r.headers.get("Vary") == "Accept-Encoding", "indice.bin?v= com cache de 1 ano e Vary")
fim = max(c["offset"] for c in meta["colunas"])
confere(len(gzip.decompress(corpo)) > fim, "índice descompactado cobre todas as colunas do meta")

r = cli.get("/busca/indice.bin")
confere(r.status_code == 200 and "Content-Encoding" not in r.headers and r.get_data() == gzip.decompress(corpo),
        "sem Accept-Encoding: gzip, sai descompactado")
confere("immutable" not in r.headers["Cache-Control"], "sem ?v=, cache curto")

e, n = meta["contornos"]["quadrados"][0][:2]
r = cli.get(f"/busca/c/{e}_{n}.bin?v=1", headers=GZ)
confere(r.status_code == 200 and r.headers.get("Content-Encoding") == "gzip", f"contornos {e}_{n}.bin com gzip")
b = gzip.decompress(r.get_data())
confere(int.from_bytes(b[:4], "little") == meta["contornos"]["quadrados"][0][2], "contagem de lotes do quadrado bate com o meta")
confere(cli.get("/busca/c/1_1.bin", headers=GZ).status_code == 404, "quadrado inexistente dá 404")
confere(cli.get("/busca/c/../meta.json").status_code == 404, "caminho com .. não escapa da pasta")

vazio = Flask("vazio")
registrar_busca(vazio, RAIZ / "nao_existe")
confere(vazio.test_client().get("/busca/indice.bin", headers=GZ).status_code == 404, "sem a pasta de dados: 404")

if (RAIZ / "webapp" / "templates" / "buscar.html").is_file():
    r = cli.get("/buscar")
    confere(r.status_code == 200 and b"<html" in r.get_data().lower(), "/buscar mostra a página")
else:
    print("info  template buscar.html ainda não existe: /buscar não testada")

print("falhas:", len(falhas))
sys.exit(1 if falhas else 0)
