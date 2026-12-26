# Guia para o Duet (agente na nuvem)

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
- Faltam na branch dois vídeos da home, que não subiram por falha de rede: `webapp/static/home-estudos.mp4` e
  `webapp/static/home-volume.mp4`. Não recrie nem remova as referências; o dono envia depois.
- Pendência conhecida: a base de dados é de julho/2026.
- Telas 375 px, claro e escuro, precisam ser conferidas antes de dar algo como pronto.

## Ao terminar uma tarefa
Commit com mensagem em português dizendo o que mudou, o que foi testado (com o resultado) e o que não foi verificado.
Arquivos fora do Git somem quando a máquina é reciclada: dê push antes de encerrar.
