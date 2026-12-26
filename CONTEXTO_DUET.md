# Contexto do projeto para o Duet

Leia depois do `GUIA_DUET.md`. Histórico técnico longo: `docs/historico_decisoes.md`. Plano em fases: `docs/visao_e_plano.md`
(partes podem estar velhas; onde divergir deste arquivo, pergunte). Escrito em 26/12/2026.
Este arquivo é **público**: estratégia, contatos e pontos sensíveis ficam num documento privado que o dono anexa à parte.

## O produto
Ficha urbanística grátis de um lote de Belo Horizonte (Lei 11.181/19), em gabaritoarq.com.br. O dono é estudante de
Arquitetura e Urbanismo, sem experiência com backend: explicar infraestrutura passo a passo, em português e sem jargão.

## Como trabalhar com ele
- Respostas curtas, com posição e recomendação. Relatório longo vai para um HTML, não para o chat.
- Mensagem longa com muitas ideias pede um **plano ordenado**, não a construção de tudo. "Executa" ou "implementa já": faça.
- Não voltar com "quer que eu faça?" no que já foi combinado. Perguntar quando o impacto for grande ou duradouro.
- Sugestão sua não é decisão: fica "em discussão" até ele concordar.
- Melhorar cada passo pelo menos uma vez antes de ir para o próximo.
- Quando ele contestar um número, conferir na fonte antes de defender.
- Separar o que foi medido do que é suposição. Dizer quando não sabe.
- Prazos no horário de Brasília.

## O que precisa do sim dele
- Qualquer coisa que chegue à `master` (publica o site). Você não dá push nela.
- Mudar configuração no Render, Supabase, Cloudflare, Google ou Mapbox; criar serviço ou conta; gastar dinheiro.
- Publicar o repositório ou dado novo que antes era local.
- Apagar dados.

## Publicação (para quem tem o sim)
Testar antes (testes do motor, telas em várias larguras, claro e escuro). `git diff origin/master` e varrer segredos.
Push na `master` faz o Render publicar em 2 a 3 minutos. Depois, conferir no site no ar e em `/saude`.

## Decisões e o porquê
| Decisão | Porquê |
|---|---|
| Ficha determinística, sem LLM | é informação para projeto real |
| Dado ausente = "Não verificado" | em 11/2026 a produção dizia "Não há proteção" por camada faltando |
| Altura em destaque é a da Aeronáutica; limite menor de outra regra vem embaixo, em vermelho | não atribuir à Aeronáutica o que não é dela |
| CINDACTA com valor 0 = "Não verificado" | 0 aparecia em cerca de 28% dos lotes sorteados e a ficha dizia "Não pode construir" |
| Vários valores no mesmo ponto: vale o menor, com aviso | a primeira feição do WFS podia ser do vizinho |
| APP desligada em produção | +45 MB de RAM; o limite grátis do Render é 512 MB |
| Proteção cultural versionada em `data/camadas_extra/` | o pacote de dados não a tem |
| Abas A lei / Estudar / Mercado / Baixar; "A lei" é a padrão | quem já usa acha a mesma informação sem mudar nada |
| Ficha não se baixa nem imprime | ele quer que voltem ao site |
| Planta do lote grande; não reduzir letra para caber na tela | recusado por ele |
| Nunca "menos movimento" | o navegador dele reporta "reduce" e congelava o vento |
| Robôs: fichas bloqueadas no robots; sem endpoint de consulta para robôs | protege a consulta ao vivo à Prefeitura |
| Sem subdomínio em HTTP; CSP parcial de propósito | HSTS com includeSubDomains |
| Entorno 3D: DAE (SketchUp), DXF, OBJ; terreno de 5 m, 10 m e 1 m (só 150 m) | SketchUp não lista OBJ; DXF sem unidade era lido em polegadas |
| Busca por filtros e partes de `/onde` seguem "em breve" | não publicar sem pedido dele |

## Telas
Transições suaves (mapa: a mesma cena, a câmera se move). Fade do mapa só embaixo. Sem verde, poucas fontes, sem tela
lotada. Ícone "i" junto aos títulos dizendo a fonte. Seções da home alternam escuro e claro **pela posição**. Componente
novo copia o padrão que já existe (popup centralizado, botões irmãos do mesmo tamanho). Conferir claro, escuro e 375 px.

## Já deu errado, não repetir
- Ficha afirmando "Não" para camada ausente.
- Número da Prefeitura mostrado como se fosse a altura permitida no lote.
- O motor usava só a regra geral e nunca lia a camada por lote; os testes comparavam com tabelas próprias. Confira
  resultados **contra a fonte oficial**, em muitos lotes.
- Trocar chave em produção com base em anotação velha: a coleta de métricas parou. Prove antes de pedir mudança.
- Decidir "lote complexo" pelo relógio: o servidor lento mostrava um desenho genérico errado.
- Métrica de fluidez deu nota boa a uma animação em branco: olhe o que a tela mostrou.
- `body { overflow-x: hidden }` quebra a barra fixa. Classe com `display` vence `hidden`.
- O Render grátis bloqueia SMTP: recados vão para a tabela `mensagens` do Supabase, sem aviso automático.
- `shapely.distance` em laço com `gpd.read_file(bbox=)` derruba o processo: usar DuckDB espacial.
- Publicar sem testar a tela ("texto fora da margem").
- Envios grandes de `git push` falham na rede do dono: commits pequenos.

## Infra
Render grátis (um serviço só; 750 horas por mês no workspace; dorme e leva ~50 s para acordar). Um pedido por vez no
servidor. Dados: release `dados-v1`. Variáveis em produção (só nomes): `MAPBOX_TOKEN`, `PYTHON_VERSION` 3.12.10,
`SMTP_USER`, `SMTP_PASS`, `CONTAGEM_CHAVE`, `SUPABASE_URL`, `SUPABASE_KEY` (a secreta; a publicável não grava),
`PAINEL_SAL`. Nem todas foram conferidas no painel.

## Pendências
1. Testar o redesenho em celular de verdade, Safari e Firefox; decidir quando publicar.
2. Publicar as correções de dado (estão só na branch).
3. Dados de julho/2026: atualizar.
4. Decisões dele no Explorar: aviso de apoio aos 30 s; sumiço da planta de 1 km e do mini mapa; "Modo arquiteto" sem
   filtro acender tudo.
5. Ficha para cidadão x arquiteto: em discussão.
6. Abrir os DAE/DXF no SketchUp e no AutoCAD; licença das curvas de nível a confirmar com a Prefeitura.
7. APP em produção (memória). `--max-requests` e `--threads 2` no gunicorn: propostos, não feitos.
8. Cache da Cloudflare em `/static`, `/terreno`, `/predios` (ganho de velocidade, depende do painel dele).
9. `scripts/painel_supabase.sql` pode estar velho: conferir antes de usar.

## Como ver suas mudanças (proposta, **ainda não aprovada**)
Um segundo serviço no Render que publica uma branch `preview` numa URL própria; você leva `duet/...` para `preview`.
- `MAPBOX_TOKEN` (token público `pk.`, de preferência um novo só para isso, sem restrição por URL, porque a chamada é do servidor).
- `SUPABASE_URL` definida e **vazia**, senão o preview grava visitas na coleta do site.
- Antes de ligar, no código: não carregar o Google Analytics no endereço de preview e marcar o site como `noindex`.
- Comando de build igual ao de produção (está no painel do Render, não no repo).
- As 750 horas grátis são divididas entre os dois serviços.

## `ferramentas/preview_proxy.py`
Servidor antigo de bancada: pega a ficha **publicada** e encaixa blocos das abas. Serve para comparar com o site sem os
dados, mas a ficha que ele mostra **não** vem do motor da sua branch. Para testar mudanças, rode `webapp/app.py`.
