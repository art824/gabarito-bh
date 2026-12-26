# -*- coding: utf-8 -*-
"""Baixa os brutos (dados abertos) para uma pasta FORA do projeto.
uso: python baixar.py <pasta_raw>      Cliente generico, sem dado pessoal."""
import csv, gzip, io, json, re, sys, time, urllib.request
from pathlib import Path

RAW = Path(sys.argv[1]); UA = {"User-Agent": "data-client/1.0", "Accept-Encoding": "gzip"}
PBH = "https://dados.pbh.gov.br/api/3/action/"

def get(url, tentativas=6, esperado=None):
    for t in range(tentativas):
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300)
            d = r.read()
            if r.headers.get("Content-Encoding") == "gzip": d = gzip.decompress(d)
            if esperado and len(d) != esperado: raise IOError(f"truncado {len(d)} != {esperado}")
            return d
        except Exception as e:
            print("repetindo", url[-60:], e, flush=True); time.sleep(5)
    raise SystemExit("falhou: " + url)

def recursos(pacote):
    return json.loads(get(PBH + "package_show?id=" + pacote))["result"]["resources"]

def salvar(sub, nome, url, esperado=None):
    p = RAW / sub / nome
    if p.exists() and (not esperado or p.stat().st_size == esperado): return
    p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(get(url, esperado=esperado))

COLS = ["_id","Endereco","Bairro","Ano de Construcao Unidade","Area Terreno Total","Area Construida Adquirida",
        "Area Adquirida Unidades Somadas","Padrao Acabamento Unidade","Fracao Ideal Adquirida",
        "Tipo Construtivo Preponderante","Descricao Tipo Ocupacao Unidade","Valor Declarado","Valor Base Calculo",
        "Zona Uso ITBI","Data Quitacao Transacao"]

def consolidado():
    """O CSV 2008-05/2024 vem truncado no download direto; pagina a API datastore."""
    destino = RAW / "itbi" / "consol_2019_202405.csv"
    if destino.exists(): return
    base = (PBH + "datastore_search?resource_id=7f8955aa-0b30-4157-bbc2-7dd444941728&limit=10000"
            "&sort=_id%20desc&records_format=csv&include_total=false&offset=")
    destino.parent.mkdir(parents=True, exist_ok=True); tmp = destino.with_suffix(".tmp"); o = 0
    with open(tmp, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, delimiter=";"); w.writerow(COLS)
        while True:
            linhas = list(csv.reader(io.StringIO(json.loads(get(base + str(o)))["result"]["records"])))
            keep = [x for x in linhas if x[-1][-4:] >= "2019"]; w.writerows(keep)
            print("itbi consolidado", o, len(keep), flush=True)
            if not keep: break
            o += 10000
    tmp.replace(destino)

def main():
    consolidado()
    for x in recursos("itbi-relatorios"):
        n = x["url"].split("/")[-1]
        if x["format"] == "CSV" and "200801" not in n: salvar("itbi", n, x["url"], x.get("size"))
    for x in recursos("baixas-de-construcao-concedidas"):
        n = x["url"].split("/")[-1]
        if x["format"] == "CSV" and n >= "2021": salvar("hab", n, x["url"], x.get("size"))
    for x in recursos("iptu-bairro"):
        if x["format"] == "CSV": salvar("iptu", re.match(r"\s*(\d{4})", x["name"]).group(1) + ".csv", x["url"], x.get("size"))
    for pac, sub in (("smpu-outorga-onerosa-de-direito-de-construir-odc", "odc_reservas"),
                     ("smpu-redirecionamento-da-outorga-onerosa", "odc_fundos"),
                     ("projeto-edificacao-licenciado", "proj")):
        x = [r for r in recursos(pac) if r["format"] == "CSV"][-1]
        salvar(sub, "latest.csv", x["url"], x.get("size"))
    hoje = time.strftime("%d/%m/%Y")
    for cod in (433, 21340):
        salvar("indices", f"bcb_{cod}.json", f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{cod}/dados?formato=json&dataInicial=01/01/2019&dataFinal={hoje}")
    salvar("indices", "sinapi_mg.json", "https://servicodados.ibge.gov.br/api/v3/agregados/2296/periodos/-95/variaveis/48?localidades=N3%5B31%5D")

if __name__ == "__main__":
    main(); print("DONE")
