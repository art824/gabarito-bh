# Relatório do Duet para o Claude Code do PC (26/12 a 29/12/2026)

Escrito em 29/12/2026, 07:40 de Brasília, quando o Arthur decidiu voltar a tocar o Gabarito pelo Claude Code do PC.
Este arquivo é **público** (repo aberto). A parte privada (negócio, concorrente, conta do Render) vai num documento
que o Arthur cola na sessão. Todos os horários são de Brasília. Nada aqui é segredo; nomes de variáveis só, sem valores.

Estado em uma linha: **a `master` continua em `ce83dfd` (nada foi pro ar)**. Todo o trabalho do Duet está na branch
`preview` (último commit `e9215ae`, 28/12 16:30), que contém a `redesenho` inteira + 30 commits. A `preview` é publicada
sozinha num serviço Render separado. Nada foi mergeado na `master` e nada deve ir sem o sim do Arthur.

## Como pegar o estado

```
git fetch origin
git log --oneline origin/redesenho..origin/preview   # os 30 commits do Duet
git diff --stat origin/redesenho origin/preview       # ~35 arquivos, +4000/-240
```

Branches `duet/*` no GitHub (todas já dentro da `preview`, podem ser apagadas depois que o Arthur aprovar):
`duet/transicao-abas`, `duet/leveza-site-34b0vh`, `duet/baixar-lista`, `duet/estudo-viabilidade`, `duet/viab-a`,
`duet/viab-b` (as duas da competição, só histórico), `duet/estudos-controles`, `duet/estudos-mesma-cara`.

Cada tarefa tinha um diário técnico (pasta da nuvem, não está no repo); o essencial de todos está abaixo.

---

## 1. Pedidos (palavras dele quando pesam)

1. **26/12 Rodar o Gabarito na nuvem.** "Quero continuar o projeto daqui, só volto c ele pro gabarito no Claude code daqui uns dias ou pra dúvida específica."
2. **26-27/12 Como ver as mudanças.** Ele escolheu uma conta nova grátis do Render só pro preview (opção "3"), avisado do risco das regras de uso do Render.
3. **27/12 15:00 Transição entre abas da consulta.** "melhorar a smoothness entre as abas... principalmente entre as 2 primeiras e as 2 ultimas... nao pareça q esta mudando de pagina, q fique branco... q o mapa de zoom in ou zoom out, se ajuste pro lado da pag e as coisas apareçam e desapareçam. nao espere mais inputs meu"
4. **27/12 16:28 Mercado.** "o de mercado mostra um zoom out... tem q dar zoom out uma animacao quando for pra essa aba e o reverso tbm... a ficha do mercado n ta coesa... tem q seguir o modelo de como a ficha da lei foi feita... nao precisa das abinhas de casa terreno e tal"
5. **27/12 22:37 QoL.** "Mande 3 agentes conferirem e acharem mais coisinhas de quality of life... deixar td 5x mais smooth. No final mande 1 agente conferir td" + "Quero q esse processo passe por 2 iterações de melhora."
6. **27/12 22:39 Leveza.** "mande 3 agentes verem o site todo todas as páginas e deixar mais leve pra não travar ou perder frame... sem perder funcionalidade ou beleza ou qualidade... 2 rodadas de iterações e melhoras". Depois: "Só faz".
7. **28/12 06:55 Viabilidade.** Viabilidade simples (m² e andares) como estudo na aba Estudos: "mande 2 agentes fazerem a melhor versao possivel disso como uma competicao e eles sabendo q é competicao. no final julgue e escolha o vencedor, e talvez pegue algo do perdedor... dps disso quero q essa versao passe por 2 iterações de melhora"
8. **28/12 06:58 Baixar.** "cada item tem q ser um dropdown q dps de clicado abre aquela coisa c possibilidade de voltar pra lista, nao deve ser um scroll c tds os dropdowns ja feitos"
9. **28/12 06:58 Pergunta sobre o vento** (respondida, sem código): se o estudo de vento é tão bom quanto software de vento. Resposta dada: não. Dados bons (75 mil horas da estação Pampulha 2016-2025), mas o modelo é rápido, da família QUIC-URB, não é CFD, nunca foi validado, e não considera relevo. Serve pra tendência, não pra laudo. Manter o aviso e chamar de estudo preliminar.
10. **28/12 10:22 Comparar o Mercado com o Place (OSPA).** Só pesquisa pública. Resultado no documento privado.
11. **28/12 13:44 Controles dos estudos.** "Arrume o jeito q é mostrado os botões e opções dos 3 estudos. Parecem coisas totalmente feitas diferentes... devia ter alguma consistência. Tbm arrume... a bolinha dos sliders dos estudos ficarem pra fora da linha"
12. **28/12 15:50 Mesma cara + cidadão.** "make all 3 studies have kinda the same appearance... the amount of map surrounding, the way it cuts off... if there is a difference fr it to be different ok... o estudo de viabilidade tem q ter mais aspectos interativos e deve ser mais direcionado pro cidadao... pro cara q quer ver a viabilidade do lote dele sem saber dms sobre."
13. **29/12 07:29 Este pedido:** voltar pro Claude Code do PC sem perder informação.

## 2. Feito (o quê e onde)

### 2.1 Preparo da máquina da nuvem (26/12) — sem commit
- Clone da `redesenho`, venv python3.12 + `requirements.txt`, `dados_producao.zip` da release `dados-v1` em `data/geo`.
- Extensão spatial do DuckDB baixada à mão (o `INSTALL` usa http e a rede da nuvem só aceita https):
  `curl https://extensions.duckdb.org/v1.5.4/linux_amd64/spatial.duckdb_extension.gz` → gunzip em
  `~/.duckdb/extensions/v1.5.4/linux_amd64/`. LOAD com assinatura conferida. `scripts/preparar_duet.sh` **ainda não** faz isso.
- Os 4 testes do GUIA_DUET passam; site sobe local; RAM medida ~503-510 MB (gunicorn 1 worker, 4 fichas).

### 2.2 Branch `preview` para o serviço de preview (27/12) — `21582ea`
- `GABARITO_PREVIEW=1` desliga GA4 (`gabLocal=true`), coleta e recados (`painel.ativo()=False`), põe `noindex`,
  `X-Robots-Tag` e `robots.txt` com `Disallow: /`.

### 2.3 Transição entre as abas da consulta (27-28/12) — branch `duet/transicao-abas`
Commits: `566bac8`, `066cb4c`, `93722c2`, `8b94cb5` (transição), `e8f15f7` (Mercado), `16c758c`+`77fda58` (rodada 1),
`17303a6`+`ed54c24` (rodada 2, final).
Arquivos: `webapp/static/v2.js`, `mapa.js`, `mapa-3d.js`, `palco.js`, `mercado.js`, `sol.js`, `abas.js`, `v2.css`.
- `gabTroca` em `v2.js`: mede a caixa do mapa antes, aplica a troca por baixo, mede depois, fixa o mapa na caixa antiga e
  anima left/top/width/height até a nova (820 ms, `cubic-bezier(.62,0,.22,1)`); classe `voando` em `mapa.js` redimensiona
  no mesmo quadro; ResizeObserver redesenha o MapLibre a cada quadro. Ficha antiga vira cópia fixa (ida) ou o próprio cartão
  sai deslizando (volta, porque a cópia perdia o CSS que depende de `html.lado`). Lei→Estudos: zoom +0,6 e lote centrado
  fora da ficha; volta: pose da lei guardada. Só vale em janela ≥ 900 px.
- Mercado (`mercado.js`): entrada = `easeTo` 1,5 s até os bairros (pitch/bearing 0); saída = `easeTo` 1,3 s de volta.
  Ficha no modelo da lei: carimbo "Mercado do bairro | Bairro", aviso, 01 Resumo, 02 Terreno, 03 Apartamento, 04 Casa,
  05 Obras, 06 Como ler. Abinhas `.mk` escondidas; cor do mapa fixa no tipo inicial (terreno se ≥ 10 compras).
- Rodadas de fluidez (~45 ajustes): pixel ratio 1,25 durante o voo; rede de segurança (`soltarTroca` + timer); resize do
  meio da troca ignorado; tempos do Mercado limitados a 820 ms com voo junto; `gabAlvoLei`; `setMinZoom` só no `moveend`;
  `gabAltoDe` (Baixar→lei); 3D para de girar no voo; ficha do Mercado aparece sem esperar os contornos (440 KB); timers
  presos a `vezCamera`; resize com debounce; estudo não redesenha escondido nem no voo, monta 120 ms depois, primeira cena em
  `requestIdleCallback`; `gabCarregarSol` carrega `sol.js` uma vez; mensagem clara sem WebGL ("precisa do mapa em 3D")
  no lugar de "Preparando…" eterno; limite de zoom 13,5; altura do Mercado = altura real da lei; foco vai para a aba nova.

### 2.4 Leveza do site todo (28/12) — branch `duet/leveza-site-34b0vh`
Commits `f211b21`, `c6eba7e` (rodada 1), `32ddedc` (rodada 2); entrou na preview pelo merge `345ff7e` por cima de `ed54c24`.
- Home: o mapa escondido da chegada (MapLibre 803 KB + WebGL) não monta mais na abertura (`chegada.js`); capas dos vídeos
  baixam perto da tela (`landing.html`, `inicio2.js`); `inicio2.css` no head; preload da Fraunces (`base.html`).
- Para fora da tela/aba oculta: mapa vivo, carrossel "A ficha", endereço que se digita (`script.js` vigiaTela); onda do
  ping e spinner pausados (`style.css`); timer do aviso de apoio só existe se adiado.
- Carta solar (`carta.js`): índice de paredes por rumo; 1500 prédios ~630 → ~65 ms, 0 diferenças.
- `vento.js`: DOM só quando a câmera muda, linhas num `drawArrays`. `sol.js` sobrepor: grava só o que mudou.
- `mapa-3d.js`: `mapa-exportar.js` só em Estudos/Baixar (ou ao apontar pra elas).
- Servidor (`app.py`): `?v=` = hash do conteúdo (+ derivados em `_DERIVADOS`); CSS sem comentários gerados na subida em
  `webapp/static/_leve/` (**fora do Git**); `busca.py`/`predios.py` descompactam aos poucos pra quem não aceita gzip.
- `onde.html`: MapLibre no mesmo endereço da home/ficha.
- Peso de abertura (gzip, sem fontes/vídeos): home 316 → 124 KB; simples 95 → 83; consulta 194 → 180; /onde 135 → 121.

### 2.5 Aba Baixar como lista (28/12) — branch `duet/baixar-lista`, commit `01e194e`
- `templates/consulta.html`: `ul.levar-lista` com 4 linhas (3D, DXF, Sombras, Link) + botão `.levar-voltar` "Todos os downloads".
- `v2.js` (abrir/fechar, Esc volta, foco), `v2.css` (lista, entrada 0,34 s), `palco.js` (1 linha: mudar a altura do painel
  de Baixar não reenquadra a câmera ao lado).
- A linha aciona o seletor antigo escondido do `levar.js` (`[data-levar]`); por isso "Baixar CAD" da aba A lei e
  "Quer baixar este estudo?" caem direto no item.

### 2.6 Estudo de viabilidade (28/12) — branch `duet/estudo-viabilidade`
Competição: `duet/viab-a` (`f27c668`, `94b905a`, `3715a54`) x `duet/viab-b` (`95071db`, `0f4b1cf`). Na preview:
`af171f9` (volta pra A), `bfe8e9b` (junção com o melhor da B), `baf7727` (rodada 1), `7a03604` (rodada 2), `c29fa2d`
(revisão final), `6ff03f1` (título). Os commits `1ef3f71` e `6f2512c` foram testes temporários na preview, lineares.
- Novo: rota `/consulta/viabilidade` (limite 60/min), `engine/viabilidade.py`, `webapp/static/viabilidade.js` e `.css`,
  `tests/test_viabilidade.py` (188 conferências), `regressao_lotes` com 5º lote.
- O que faz: teto de área = área do lote × CA básico e × CA máximo (outorga/TDC); sobe andar por andar com afastamentos
  que crescem com a altura, respeita TO, TP (como **área**, art. 161, não como faixa), teto de altura (zona, CINDACTA);
  para no que travar primeiro e diz qual foi. Savassi: 2.987 m² em 10 andares, teto 46 m.
- Julgamento: A 85 x B 84. B errava PA-1 (TP 95% / TO 3%) usando a faixa de TP da planta em todos os andares → "inconstruível".
  Da B vieram: "Atenção neste lote", "Como a conta foi feita" com os números do lote, nota de área líquida (t.7.1),
  unidades = área do terreno ÷ quota.
- Rodada 1 (92 lotes + auditoria de tela): PVP, PA-1, Zeis/Aeis até 13 m, ADE só horizontal, A lei = Viabilidade via
  `parametros_ca`, CINDACTA inválido = Não verificado, outorga, lado seguro, acessibilidade, celular.
- Rodada 2 ("olhar de arquiteto", 499 lotes, 0 erros 500): teto menor que um andar, PA-1 em fundo de vale no motor,
  laterais Pampulha/Cidade Jardim pela testada, Hipercentro NV, CJ esquina 5 m, Bacia da Pampulha sem setor NV, andares
  minúsculos, AMD vedada, arredondamento.
- **Mexeu fora da aba Estudos (decisão pendente do Arthur, ver 4):** seção Potencial construtivo e Construção existente da
  aba A lei usam a mesma regra de CA/quota; texto do CA básico da PA-1 em `ca_quota.json`; CINDACTA com resposta inválida
  vira "Não verificado"; aviso da Barragem no motor; obs. PA-1 em fundo de vale.

### 2.7 Controles dos 3 estudos com a mesma montagem (28/12) — branch `duet/estudos-controles`
Commits `761046b` e `b73a342`. São 3 estudos: Viabilidade, Sol (carta solar dentro), Vento.
- Bloco no fim do `v2.css` (prefixo `.ficha .aba-estudar .estudo-painel`): seletor único sublinhado; cabeçalho `fsec-cab`
  nos três; grupos com o mesmo título mono; faixa `.est-faixa` (rótulo esquerda, valor direita, régua, nota); escolha
  `.est-seg` (botões colados, escolhido cheio); fim igual: aviso + "De onde vêm estes dados?" + "Todos os downloads deste lote".
- Bolinha descentrada: 3 regras brigavam (`style.css` redondo sem margin-top; `estudo3d.css` retângulo com margin-top -11
  pra todo range dentro de `.estudo-painel`; sol/vento nativo). Agora: appearance none, trilho 2 px, bolinha 18 px,
  `box-sizing: border-box`, margin-top -8 px (dedo: 24 px / -11 px).
- `vento.js` ganhou cabeçalho "Vento · Pampulha 2016-2025", aviso de não ser CFD e o botão de downloads (decisão minha).

### 2.8 Mesma cara nos 3 estudos + Viabilidade pro cidadão (28/12) — branch `duet/estudos-mesma-cara`
Commits `98bb9d8` e `e9215ae` (último da preview).
- Câmera comum `window.GabaritoEstudoCamera` (`v2.js`): el 42, az 35, `meia(raioLote) = 25 + 3,2 × raio` entre 55 e 160 m,
  `desloc()` põe o lote no meio da parte que a ficha não cobre. Sol ~2x mais perto, Vento ~1,7x mais longe (escala comum).
- Sol: tema escuro na tela (`COR_ESCURO`; as imagens baixadas continuam claras). Vento: prédios até 320 m de referência (só
  até 1,25R entram na conta), sem os 40 px de deslocamento. Selo, norte/zoom, vistas e legenda nos mesmos cantos nos três;
  mesma altura de mapa no celular (saiu o 34vh).
- Viabilidade no mapa: o servidor devolve as formas dos andares em lon/lat (`areas_por_h com_formas`, `_forma_com_area`,
  `_formas_no_mapa`, `_lote_no_mapa`); `viabilidade.js` desenha `fill-extrusion` (`viab-vol`) andar por andar, esconde o
  prédio existente enquanto o volume está lá; no PC dá pra arrastar/girar/aproximar; no celular o mapa fica parado.
- Pro cidadão: "Em palavras simples", "Monte o seu prédio" (outorga sim/não, andares, moradia/comércio, tamanho do apê,
  resultado ao vivo), "O que quer dizer cada termo". A conta (`resumir`) não mudou.

## 3. Publicado ou não

| Onde | Estado |
|---|---|
| `master` (site do ar) | **`ce83dfd`, intocada desde antes do Duet** |
| `redesenho` | `8fca542` (o que o PC subiu em 26/12), intocada |
| `preview` | `e9215ae`, publicada no serviço de preview (Render, conta separada) |
| `duet/*` | todas já dentro da `preview` |

## 4. Decisões

**Do Arthur:**
- Continuar pelo Duet (26/12) e voltar pro PC agora (29/12).
- Liberar na rede da nuvem `extensions.duckdb.org` e `webmapsiurbe.pbh.gov.br`.
- Preview numa conta Render separada, grátis (escolha "3"), branch `preview`.
- Competição de 2 agentes + 2 rodadas na viabilidade; 3 agentes + 2 rodadas na leveza e no QoL.

**Só sugeridas (minhas), esperando ele confirmar:**
- Manter as mudanças na aba A lei vindas da viabilidade (senão as duas abas mostram números diferentes pro mesmo lote).
  Ele respondeu "I'll check later". **Em aberto.**
- Duração da transição 820 ms e zoom +0,6 em Estudos.
- Escala comum dos estudos (Sol ~2x mais perto, Vento ~1,7x mais longe); ajuste é uma linha em `meia()` no `v2.js`.
- Viabilidade abre "com outorga" quando ela acrescenta.
- Escolha dentro dos estudos com botão cheio; bolinha redonda; "Todos os downloads" também no Vento.
- Baixar: o botão voltar do navegador **não** volta pra lista (mexeria no `abas.js`).
- Unidades por tamanho de apê = área que conta no CA ÷ tamanho, limitada pela quota (estimativa).
- Diferenças mantidas de propósito: Vento gira pela direção do vento e só calcula até 1,25R; celular com mapa parado.
- Descartados por risco: tela fixa no voo; enquadramento Mercado→Estudos; altura do mapa no celular em Estudos; CSS morto,
  minificar JS, dividir `style.css`, reencodar vídeos. **Adiar o GA4** deixaria mais leve mas mexe nas métricas: decisão dele.

## 5. Problemas pelo caminho

- **INSTALL do DuckDB falha na nuvem** (usa http; com FROM https tenta autoinstalar httpfs por http). Provado. Solução: curl https + gunzip (2.1).
- **Prefeitura bloqueia a máquina da nuvem** (página "Acesso Bloqueado" do CDN GoCache); o código chama `http://`, que lá
  nem resolve. Não contornado de propósito. Teste do CINDACTA pula.
- **CINDACTA no preview dá "Não foi possível consultar"**. Causa não provada (Prefeitura bloqueando o IP do Render novo?
  instabilidade?). Conferir o mesmo lote no site do ar.
- **Navegador da nuvem sem WebGL**: o mapa, o 3D, o Sol e o Vento não foram vistos de verdade. Às vezes desenha o mapa por
  software, sem ruas: serve pra caixa e posição, não pra fluidez. Também mostrou o mapa lateral cortado 40 px à direita e
  110 px embaixo depois da transição; `93722c2` confere o tamanho no fim do voo, o corte continuou lá. Suposição: é o
  navegador. Conferir no PC.
- **Sem Chrome na máquina e download do Playwright bloqueado**: conferência visual só na preview.
- **Volta da vista lateral perdia o desenho do cartão** (CSS depende de `html.lado`). Provado por captura. Corrigido em `066cb4c`.
- **Ficha meio transparente ao voltar pro Mercado deixava ver o mapa grande.** Corrigido em `8b94cb5`.
- **`?v=` por hash prendia derivados no cache 1 ano** e **`mapa-exportar.js` esperava até 4 s** (revisor da leveza). Corrigidos em `c6eba7e`.
- **RAM: pedido sem gzip ao índice do Explorar subia o pico de ~500 pra 555 MB** (acima dos 512 do Render, vale também
  pro site do ar hoje). Na preview caiu pra ~505 MB com a descompactação aos poucos.
- **Competição B errava PA-1** (faixa de TP como lugar). A venceu.
- **`git add -A` levou os vídeos `home-estudos.mp4`/`home-volume.mp4`** (que o `preparar_duet.sh` junta em `webapp/static`)
  pro `761046b`; tirados no `b73a342`. **Não usar `git add -A` com os vídeos juntados.**
- No modo amostra, o vento sem 3D dá erro de `textContent` em `data-o="leg"` (o mapa troca o HTML sem WebGL). Já existia;
  na página real o vento só abre com 3D.

## 6. Verificado e não verificado

**Verificado na nuvem:** 5 testes do guia + `test_viabilidade` (188) + `compileall` + `node --check` em todos os commits;
regressão de lotes ok; auditorias da viabilidade em 92 + 499 lotes sem 500; RAM (gunicorn 1 worker): 528,6 MB antes e
depois da viabilidade, 518 MB no fim (5 fichas + 10 viabilidades), sempre medido nesta máquina, onde a base já passa de 512;
carta solar com 0 diferenças.

**Verificado no preview (navegador da nuvem):** `/saude` ok (ausente só APP); `robots.txt` Disallow; `/e/estado` com
ativo=false e 0 gravados; busca por endereço (Mapbox) ok; ficha, vídeos, `/consulta/mapa` ok; trocas de aba sem tela
branca, posições finais e volta à pose da lei; ficha do Mercado nova; aba Baixar (lista, abrir, voltar, A lei → DXF);
viabilidade com números certos, troca Viabilidade → Sol → Viabilidade; "Monte o seu prédio" (botões 597 / 2.987 m²).

**NÃO verificado (precisa do PC/celular do Arthur):**
- Fluidez real das trocas de aba e do zoom do Mercado numa placa de vídeo; o corte de 40/110 px.
- Sol e Vento montados com 3D; tema escuro do Sol; volume da viabilidade no mapa mudando com os controles; escala comum.
- Bolinha das réguas no dedo; Safari e Firefox de verdade; celular de verdade (375 px), créditos do mapa sob as vistas.
- Mapa parado ao voltar pra lista do Baixar; Esc; animação de entrada.
- Compressão do Render/Cloudflare em produção; home, consulta e /onde no PC e no celular depois da leveza.

## 7. Pendências em ordem, com quem faz

1. **Arthur:** abrir o preview no PC (janela ≥ 900 px, claro e escuro) e no celular e conferir tudo do item 6 "NÃO verificado".
2. **Arthur:** decidir se mantém as mudanças da aba A lei vindas da viabilidade (seção 2.6).
3. **Arthur:** decidir se adia o GA4 (leveza x métricas).
4. **PC (Claude Code):** refazer a vitrine `/exemplos` (`scripts/gerar_exemplos.py`); ainda mostra o texto antigo
   invertido do CA da PA-1.
5. **PC:** conferir o CINDACTA do mesmo lote no site do ar pra saber se o "não foi possível consultar" é do preview.
6. **PC:** acrescentar no `scripts/preparar_duet.sh` o download https da extensão spatial (2.1).
7. **PC:** planta do lote (`/consulta/estudo`) não arredonda H pela nota 6 e usa 3 m em todos os lados na Pampulha/Cidade
   Jardim: difere da viabilidade nesses casos (não mexido de propósito). Regra dos 45° pra esquina (CJ) e pra achar os
   fundos: conferir em lotes reais irregulares.
8. **Arthur + PC:** com tudo aprovado, decidir quando a `preview` vai pra `master` (o Render publica na hora). Antes:
   `git diff origin/master origin/preview`, varrer segredos, checar a RAM com 512 MB (risco de cair) e tirar o commit
   `21582ea` só se quiser (ele não faz nada sem `GABARITO_PREVIEW=1`).
9. **Arthur (opcional, Cloudflare):** cache de `/predios`, `/terreno`, `/curvas` com `?v=`.
10. **Arthur/PC:** apagar as branches `duet/*` depois de aprovar.

## 8. Infra (sem valores)

- **Serviço novo:** `gabarito-preview` no Render, conta separada da do site do ar, plano Free, publica a branch `preview`.
  Build = o mesmo do `gabarito-bh` + `&& bash scripts/preparar_duet.sh` (junta os vídeos em pedaços). Start = o mesmo.
  Variáveis: `GABARITO_PREVIEW=1`, `PYTHON_VERSION=3.12.10`, `MAPBOX_TOKEN` (pk., digitado pelo Arthur). Nenhuma de e-mail,
  Supabase ou contagem. O mapa usa OpenFreeMap; Mapbox só na busca por endereço.
- **Site do ar:** nada mudou. Usa ~670-720 h/mês das 750 grátis (e-mails do Render de out e nov), por isso o preview não
  pode ficar na mesma conta grátis.
- **Pasta nova gerada pelo servidor:** `webapp/static/_leve/` (fora do Git, criada na subida).
- **Rede da nuvem (configuração do Duet, não do projeto):** liberados `extensions.duckdb.org` e `webmapsiurbe.pbh.gov.br`.
