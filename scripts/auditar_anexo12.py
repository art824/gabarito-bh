"""Audita data/params/ca_quota.json (tabela 10 do Anexo XII) contra o .doc da lei.

SÓ LÊ e compara; não escreve nada em data/params. Sai com código 1 se algum número divergir.

Por que lê os bytes do .doc e não usa um conversor: o antiword (e conversores parecidos) deixa de
fora colunas e linhas de tabelas largas sem avisar (testado em 08/12/2026: a tabela 10 saiu só com
CAmin/CAbas e a tabela 12 saiu cortada). Aqui o texto das células é lido na ordem do arquivo
(separador de célula \\x07) e cada linha da tabela 10 tem zona + 6 valores. Se o formato mudar a
ponto de não achar as linhas esperadas, o script FALHA (nunca passa em silêncio).

Uso:  python scripts/auditar_anexo12.py
"""
import json
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
DOC = RAIZ / "docs" / "lei11181 - Anexo XII - Parâmetros urbanísticos-atual (1).doc"
JSON_CA = RAIZ / "data" / "params" / "ca_quota.json"

# nome da zona no .doc -> chave no JSON
ZONAS = {
    "PA-1": "PA-1", "PA-2": "PA-2", "PA-3": "PA-3",
    "OM-1": "OM-1", "OM-2": "OM-2", "OM-3": "OM-3", "OM-4": "OM-4",
    "OP-1": "OP-1", "OP-2": "OP-2", "OP-3": "OP-3",
    "Centralidade Regional": "CR", "Ageuc": "AGEUC", "Agee": "AGEE",
    "Aeis-1": "AEIS_1", "Aeis-2": "AEIS_2",
}
# Zeis-1 e Zeis-2 são uma linha só no .doc e duas chaves no JSON
ZONAS_COMPARTILHADAS = {"Zeis-1 e Zeis-2": ["ZEIS-1", "ZEIS-2"]}
CAMPOS = ["ca_min", "ca_bas", "ca_max", "ca_cent", "qt_m2_un", "qt_cent_m2_un"]

# células que o .doc escreve de forma composta e que o JSON guarda em texto próprio.
# Cada uma foi conferida à mão contra as notas da tabela; se o .doc mudar, o script acusa.
COMPOSTAS = {
    ("PA-1", "ca_bas"): ("0,05/0,3", "0,05 privado / 0,3 condicionado (ver obs.)"),
    ("OM-4", "qt_m2_un"): ("50¹ e 25²", "50 se area>220m2; 25 se area<=220m2"),
}


def celulas_da_tabela_10() -> list:
    b = DOC.read_bytes()
    k = b.find(b"OM-4", 10000)  # a 2ª ocorrência é a tabela 10 (a 1ª é a tabela 1.1)
    if k < 0:
        sys.exit("FALHA: não achei a tabela 10 no .doc (formato mudou?)")
    a = b.rfind(b"PA-1", 0, k)
    e = b.find(b"11. TAXA DE OCUPA", k)
    if a < 0 or e < 0:
        sys.exit("FALHA: não achei o começo/fim da tabela 10 no .doc")
    txt = b[a:e].decode("cp1252", errors="replace")
    return [c.strip().replace("\r", " ") for c in txt.split("\x07")]


def valor(celula: str):
    s = celula.strip()
    if s.lower().startswith("n") and "aplica" in s.lower():
        return None
    if s.lower().startswith("sem limite"):
        return "sem_limite"
    m = re.fullmatch(r"[\d\.]+(?:,\d+)?", s)
    if m:
        return float(s.replace(".", "").replace(",", "."))
    return s


def main() -> int:
    cel = celulas_da_tabela_10()
    j = json.loads(JSON_CA.read_text(encoding="utf-8"))["regra_geral"]
    linhas = {}
    for i, c in enumerate(cel):
        if c in ZONAS or c in ZONAS_COMPARTILHADAS:
            linhas[c] = cel[i + 1:i + 7]
    esperadas = set(ZONAS) | set(ZONAS_COMPARTILHADAS)
    if set(linhas) != esperadas:
        sys.exit(f"FALHA: linhas faltando no .doc: {sorted(esperadas - set(linhas))}")

    comparados = divergentes = 0
    for nome, vals in linhas.items():
        chaves = ZONAS_COMPARTILHADAS.get(nome) or [ZONAS[nome]]
        for chave in chaves:
            if chave not in j:
                print(f"DIVERGE: {chave} não existe no JSON")
                divergentes += 1
                continue
            for campo, bruto in zip(CAMPOS, vals):
                comparados += 1
                no_json = j[chave].get(campo)
                composta = COMPOSTAS.get((chave, campo))
                if composta:
                    ok = bruto == composta[0] and no_json == composta[1]
                elif isinstance(no_json, str) and "área bruta" in no_json:
                    ok = bruto == no_json
                else:
                    d = valor(bruto)
                    ok = d == no_json or (isinstance(d, float) and isinstance(no_json, (int, float))
                                          and abs(d - no_json) < 1e-9)
                if not ok:
                    divergentes += 1
                    print(f"DIVERGE: {chave}.{campo}: .doc={bruto!r}  json={no_json!r}")
    print(f"tabela 10: {comparados} células comparadas, {divergentes} divergência(s)")
    return 1 if divergentes else 0


if __name__ == "__main__":
    sys.exit(main())
