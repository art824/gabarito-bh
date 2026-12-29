# Guia para o Duet (agente na nuvem)

Depois deste guia, leia `CONTEXTO_DUET.md` (decisões, jeito de trabalhar, erros a não repetir, pendências). Antes de
começar, peça ao dono o documento privado `CONTEXTO_PRIVADO_DUET.md` e tire com ele as dúvidas abertas.

## Regras
1. **Nunca dar push na `master`.** O Render publica a `master` sozinho em gabaritoarq.com.br.
2. Trabalhe em uma branch sua, criada a partir de `redesenho` (ex.: `duet/nome-da-tarefa`), e dê push nela.
   Não abra merge para `master`. Quem testa e publica é o dono do projeto.
3. O repositório é **público**: nada de `.env`, tokens, senhas, dados pessoais, nomes de terceiros ou notas estratégicas.
4. Dado ausente = "Não verificado", nunca "Não". Não invente número de lei.
5. O número de altura em destaque é o da Aeronáutica. Limite menor de outra regra vai embaixo, em vermelho, dizendo quem limita.
6. Não usar `prefers-reduced-motion`: as animações sempre rodam (decisão do dono).
7. Onde este guia e o `CLAUDE.md` divergirem (ex.: como publicar), vale este guia.

## Preparar (Linux, Python 3.12)
    git clone -b redesenho https://github.com/art824/gabarito-bh.git
    cd gabarito-bh
    bash scripts/preparar_duet.sh

O script instala as dependências, baixa `dados_producao.zip` (148 MB, release `dados-v1`) e descompacta em `data/geo/`
(fora do Git).

## Testar
    python tests/regressao_lotes.py          # 4 lotes conferidos; obrigatório ao mexer no motor
    python tests/test_regras_e_endereco.py
    python tests/test_busca_rotas.py
    python tests/frente_estimada.py
    python tests/test_viabilidade.py         # estudo de viabilidade (aba Estudos): conta, rota e o JS igual ao Python
    python -m compileall -q engine webapp scripts tests

## Rodar o site
    python webapp/app.py                     # http://localhost:5000

Teste por coordenada: `/consulta?lat=-19.855009&lon=-43.965626`.

## O que não funciona aí
- Busca por endereço: precisa de `MAPBOX_TOKEN`, que não está no repositório. Use coordenada ou índice cadastral.
- Envio de recado por e-mail e painel de acessos: precisam de segredos do servidor. Não são necessários.
- Altura da Aeronáutica: vem ao vivo do servidor da Prefeitura, que pode não responder de fora. Se falhar, registre;
  não troque por número fixo. Não faça consultas em massa sem intervalo.
- Mapa 3D, sol e vento dependem de placa de vídeo: a conferência visual é feita pelo dono.

## Estado desta branch
- É a `master` + redesenho das abas (A lei, Estudar, Mercado, Baixar) + correções de dado ainda **não publicadas**
  (permeabilidade em lote pequeno, Área de Interesse Cultural, lote na divisa, Pampulha).
- O redesenho não foi testado em celular de verdade. O primeiro commit do redesenho junta várias rodadas de trabalho.
- Há arquivos experimentais (`webapp/static/lab-*.js`).
- Os vídeos `home-estudos.mp4` e `home-volume.mp4` estão em pedaços em `transferencia/` (a rede de origem não
  aguentava o arquivo inteiro). `scripts/preparar_duet.sh` junta os pedaços. **Primeira tarefa:** rodar o script,
  conferir o `sha1sum` (abaixo), commitar os dois `.mp4` e apagar `transferencia/` (`git rm -r transferencia`).
  - `961f51b0a9c244ac691c7277f5683fbf1df2be2e  home-estudos.mp4`
  - `509fb5e1a719cae03712d08ac04ad41a0568e7a7  home-volume.mp4`
- Pendência conhecida: a base de dados é de julho/2026.
- Telas 375 px, claro e escuro, precisam ser conferidas antes de dar algo como pronto.

## Ao terminar uma tarefa
Commit com mensagem em português dizendo o que mudou, o que foi testado (com o resultado) e o que não foi verificado.
Arquivos fora do Git somem quando a máquina é reciclada: dê push antes de encerrar.

## O que depende do computador do dono (ou dele em pessoa)
| Item | Situação |
|---|---|
| Publicar (deploy) | Só o dono: é levar para a `master`. Antes, testar. |
| Segredos do servidor (`MAPBOX_TOKEN`, `SMTP_*`, `SUPABASE_KEY`, `CONTAGEM_CHAVE`, `PAINEL_SAL`) | Não estão no repositório. Os de produção ficam no painel do Render. Não pedir nem gravar em arquivo. |
| Trocar o pacote de dados (release `dados-v1`) | Manual, pelo dono. |
| Regerar o pacote a partir dos brutos da Prefeitura | Os CSV e shapes brutos não foram encontrados no computador do dono. Precisaria baixar de novo da Prefeitura (não testado). `scripts/preparar_dados.py` faz a conversão. |
| Camada APP (área de preservação) | `APP.parquet` não está no pacote `dados-v1`; já existe pronto num pacote mais novo, só no PC. O que impede ligar em produção é a RAM do Render. |
| `scripts/exportar_base_legal.py` | Lê um repositório privado de legislação. O resultado já está em `data/params/base_legal.json`; não regerar. |
| Gravar os vídeos da home de novo | Script de captura fora do repositório. |
| Teste visual | Celular de verdade e placa de vídeo: só o dono. Capturas com navegador sem tela podem funcionar aí (não testado). |
| Servidor de preview usado antes | Fora do repositório e desnecessário aí: rodar `python webapp/app.py` com os dados. |

## Preferências do dono para telas
- Transições suaves; nada de mudança brusca. Poucas fontes, sem verde, sem tela lotada.
- Ícone "i" ao lado dos títulos dizendo de onde veio a informação.
- Conferir claro, escuro e 375 px antes de dizer que está pronto.
- Alternativa sugerida não é decisão: esperar ele concordar.
- Nunca commitar `docs/busca_reversa.md` nem `notas_iteracoes.md`.
