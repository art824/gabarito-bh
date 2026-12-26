"""Aba "Mercado" da ficha: ITBI e obras por bairro popular, so agregados (data/mercado, ver docs/dados_mercado.md).

O ITBI e a BASE DE CALCULO do imposto, nao preco nem avaliacao: o site mostra R$/m2 do bairro, com o numero de transacoes,
e nunca multiplica pela area do lote."""
import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

from flask import jsonify, request

PASTA = Path(__file__).resolve().parent.parent / "data" / "mercado"
TIPOS = ("terreno", "apartamento", "casa")
CREDITO = "Fonte: Prefeitura de Belo Horizonte, Portal de Dados Abertos (CC BY). Agregado pelo Gabarito."


def chave(nome):
    """Mesma regra do gerador: sem acento, maiusculas, o resto vira espaco."""
    s = unicodedata.normalize("NFKD", str(nome or "")).encode("ascii", "ignore").decode().upper()
    return " ".join(re.sub(r"[^A-Z0-9]", " ", s).split())


def _ler(nome):
    with open(PASTA / f"{nome}.json", encoding="utf-8") as f:
        return json.load(f)


@lru_cache(maxsize=1)
def _base():
    """Le os JSON uma vez, no primeiro pedido (quem nunca abre a aba nao paga memoria)."""
    itbi = {t: _ler(f"{t}_itbi_bairro") for t in TIPOS}
    projetos, habitese = _ler("projetos_aprovados_bairro"), _ler("habitese_bairro")

    # mapa da cidade: [mediana, transacoes, poucos_casos] por bairro com numero
    mapa = {}
    for t, d in itbi.items():
        mapa[t] = {k: [b["r_m2"]["mediana"], b["r_m2"]["n"], 1 if b["r_m2"].get("poucos_casos") else 0]
                   for k, b in d["bairros"].items() if b.get("r_m2", {}).get("n")}
    mapa["obras"] = {}
    for k, b in projetos["bairros"].items():
        total = sum(a["n"] for a in b["por_ano"].values() if a.get("n"))
        if total:
            mapa["obras"][k] = [total, total, 0]

    return {"itbi": itbi, "projetos": projetos, "habitese": habitese, "mapa": mapa}


def dados_do_bairro(nome, oficial=""):
    d = _base()
    k = chave(nome)
    tipos = {}
    for t, j in d["itbi"].items():
        b = j["bairros"].get(k)
        tipos[t] = {"periodo": j["periodo"], "min_n": j["meta"].get("min_n", 5), "desde": j["meta"].get("serie_desde", 2019),
                    "cidade": {"r_m2": j["cidade"]["r_m2"], "por_ano": j["cidade"]["por_ano"]},
                    "bairro": {"r_m2": b["r_m2"], "por_ano": b["por_ano"], "area_mediana_m2": b.get("area_mediana_m2")} if b else None}
    pr = d["projetos"]["bairros"].get(k)
    # o habite-se vem com o nome do bairro OFICIAL (dicionario da PBH)
    hb = d["habitese"]["bairros"].get(chave(oficial)) if oficial else None
    return {
        "bairro": {"chave": k, "nome": nome},
        "tipos": tipos,
        "obras": {"projetos": pr["por_ano"] if pr else None, "projetos_ate": d["projetos"]["meta"].get("dados_ate"),
                  "habitese": hb["por_ano"] if hb else None, "habitese_bairro": oficial or None,
                  "habitese_ate": d["habitese"]["meta"].get("dados_ate")},
        "mapa": d["mapa"],
        "credito": CREDITO,
    }


def registrar_mercado(app):
    @app.get("/consulta/mercado")
    def mercado_dados():
        nome = (request.args.get("bairro") or "").strip()[:80]
        oficial = (request.args.get("oficial") or "").strip()[:80]
        if not chave(nome):
            return jsonify({"erro": "Não verificado: sem bairro popular neste ponto."}), 400
        try:
            r = jsonify(dados_do_bairro(nome, oficial))
        except (OSError, KeyError, ValueError):
            return jsonify({"erro": "Não verificado: dado de mercado indisponível."}), 503
        r.headers["Cache-Control"] = "public, max-age=86400"
        return r
