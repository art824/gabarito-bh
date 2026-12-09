"""Atalhos curtos para divulgação (ex.: gabaritoarq.com.br/wa).

Por que existem: para o GA4 saber DE ONDE veio cada visita, o link precisa levar parâmetros utm
(?utm_source=...&utm_medium=...&utm_campaign=...). Colado numa mensagem, esse link fica enorme e
assusta. Cada atalho abaixo é uma rota curta que redireciona para a página inicial já com os utm.
Quem recebe vê só "gabaritoarq.com.br/wa"; o GA4 recebe a origem completa. Nada muda no site em si.

Como usar:
  /wa  -> WhatsApp        /ig -> Instagram        /li -> LinkedIn        /x -> X (Twitter)        /em -> e-mail
Para criar outro canal, acrescente uma linha em ATALHOS (nome da rota -> (source, medium)) e
publique. Para trocar a campanha (ex.: nova divulgação em janeiro), mude CAMPANHA.

Detalhes que importam:
- Redireciona com 302 (temporário), não 301: assim o navegador não "decora" a campanha antiga.
- Só aceita estes nomes exatos; qualquer outro endereço continua dando 404 normal.
- Não consulta CINDACTA, Mapbox nem o motor: é só um redirecionamento, custo zero.
- X-Robots-Tag: noindex, para o atalho nunca aparecer no Google no lugar da página inicial.
- Tráfego do dono: abrir o site com ?interno=1 continua valendo (ver base.html); o atalho não o toca.
- Documentação completa: notas/gabarito/atalhos-divulgacao-2026-12-09.md (nota privada).
"""
from urllib.parse import urlencode

from flask import redirect

# Nome da campanha nos relatórios do GA4 (utm_campaign). Troque a cada nova rodada de divulgação.
CAMPANHA = "divulgacao-dez-2026"

# rota curta -> (utm_source, utm_medium)
ATALHOS = {
    "wa": ("whatsapp", "mensagem"),
    "ig": ("instagram", "social"),
    "li": ("linkedin", "social"),
    "x": ("x", "social"),
    "em": ("email", "email"),
}


def destino(nome: str) -> str:
    """Endereço (relativo) para onde o atalho redireciona: a home com os utm."""
    source, medium = ATALHOS[nome]
    return "/?" + urlencode({"utm_source": source, "utm_medium": medium, "utm_campaign": CAMPANHA})


def registrar_atalhos(app) -> None:
    """Cria uma rota para cada atalho. Chamar uma vez, depois de criar o app Flask."""
    for nome in ATALHOS:
        def _ir(nome=nome):  # nome=nome fixa o valor de cada volta do laço
            resp = redirect(destino(nome), code=302)
            resp.headers["X-Robots-Tag"] = "noindex"
            return resp
        # minúscula e MAIÚSCULA (o WhatsApp mantém o que a pessoa digitou: /WA também tem que funcionar)
        for variante in (nome, nome.upper()):
            app.add_url_rule("/" + variante, endpoint="atalho_" + variante, view_func=_ir,
                             methods=["GET", "HEAD"], strict_slashes=False)
