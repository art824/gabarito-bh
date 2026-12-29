# Histórico de decisões e armadilhas do Gabarito

Registro cronológico (jul a nov/2026) do que foi feito, por quê, e das armadilhas técnicas já
encontradas. Era o CLAUDE.md inteiro; foi movido para cá em 04/11/2026 para o CLAUDE.md ficar
curto. Para o estado atual e as regras, leia o CLAUDE.md. Contém ~1.000 linhas: use busca.

---

# CLAUDE.md — Lote BH (consulta de parâmetros urbanísticos, Lei 11.181/19)

## Quem é o usuário
Arthur, estudante de arquitetura e urbanismo em Belo Horizonte. Sem experiência
com backend — TODA etapa de infraestrutura (banco, login, deploy) precisa ser
guiada passo a passo, explicando o porquê. Ele prefere mudanças cirúrgicas:
nunca reescrever arquivos inteiros sem pedido explícito. Falar em português.
Questionar decisões dele quando houver base factual — ele pediu isso
explicitamente; não concordar automaticamente.

## O que é o projeto
SaaS local para BH: o usuário digita um endereço e recebe a "ficha urbanística"
do lote — zoneamento, ADEs incidentes, via e classificação, coeficiente de
aproveitamento (CAmin/bas/max/cent), quota de terreno, afastamento frontal,
afastamentos laterais/AMD (regra geral), TP mínima e TO máxima, e as exceções
de ADE que prevalecem sobre a regra geral.

Referência de mercado: OSPA Place (ospa.place) faz isso em POA/Floripa/etc.
BH não é coberta por ninguém (verificado em 07/2026) — essa é a tese do produto.
Decisão consciente: MVP SEM mapa interativo na home — só campo de endereço →
ficha.

DECISÃO DE MONETIZAÇÃO (07/2026, revista): NÃO vai ter paywall/freemium na v1.
Site 100% aberto (todas as consultas, sem limite), com QR/Pix de doação
("gostou? um cafezinho ajuda a manter o Gabarito no ar") + popup depois de
alguns segundos de uso. Motivo duplo: (a) modelo travado exigiria saber que é
"a mesma pessoa voltando" — login ou fingerprint/cookie com contagem no
backend, exatamente a complexidade que Arthur quer adiar; (b) a tese de
distribuição é virar hábito diário de estudante/arquiteto — fricção de
paywall mata isso. Monetização em camadas fica pra DEPOIS, sem travar a
consulta unitária: PDF exportável, acesso em lote/API pra escritórios, avisos
de mudança de lei.

## Estado atual (fim da fase de chat, 07/2026)
- FEITO: shapefiles do BHMAP integrados (EPSG:31983): zoneamento (1.715 pol.),
  ADE (25), classificação viária (~440k trechos), taxa de permeabilidade
  (1.715, espelha o zoneamento), conexão fundo de vale (74), ADE Interesse
  Ambiental (194). Conexão verde baixada mas ainda não usada.
- FEITO: Anexo XII estruturado em `data/params/*.json` — tabela 10 (CA/quota)
  COMPLETA para todas as 17 siglas, confirmada por dupla fonte (texto convertido
  + print do doc oficial). Tabelas 3, 4, 5, 11 e 12 estruturadas.
- FEITO: motor `engine/consulta.py` — lat/lon → ficha, com exceções de ADE
  aplicadas de forma NUNCA silenciosa (sempre exibidas) e alertas explícitos
  do que não é verificado. Testado: Praça da Liberdade (OP-3, ADE Contorno,
  TP20/TO80), orla Pampulha (PA-1, dupla ADE, TP95/TO3), Buritis.
- FEITO (07/2026): ambiente Windows configurado (Python 3.12 + geopandas nativos,
  sem WSL) — sessão anterior rodava em sandbox Linux do chat, que não persiste.
- FEITO: geocodificação via Mapbox (`engine/geocode.py`), token em `.env` (fora
  do versionamento). `engine/consulta.py --endereco "..."` funciona ponta a
  ponta. Arthur revisou `docs/ficha_conferencia.html` por olho (checkboxes não
  persistem, é normal) e não achou divergência.
- DECISÃO (07/2026): Arthur pulou a bateria formal de endereços por CLI — prefere
  validar direto na interface (digitar endereço, ver ficha, avaliar visualmente)
  assim que houver site. Motor não foi validado contra fonte externa independente
  ainda; ficha deve deixar isso claro até essa validação acontecer.
- FEITO (07/2026): site mínimo local (`webapp/`, Flask) só pra validação
  interativa — SEM login/banco/deploy, isso ainda é a Fase 2 de verdade.
  Testado no navegador: Praça da Liberdade (bate), Pampulha (dupla ADE +
  exceções + alertas de setor, tudo exibido). Corrigido bug de exibição
  "obs: nan" quando a camada de TP não tem mensagem (NaN do pandas sendo
  tratado como string válida) — `engine/consulta.py`.
- FEITO (07/2026): frontend "de produto" — nome definido: **Gabarito**
  (gabarito = limite de altura + "resposta certa"; subtítulo explicativo no
  hero). Landing (`templates/landing.html`) + página de consulta
  (`templates/consulta.html`) sobre `base.html` + `static/style.css`.
  Identidade v2 "PRANCHA" (07/2026, a pedido do Arthur — "algo arrojado, não
  só texto"): linguagem de desenho técnico de arquitetura — papel milimetrado
  (grid CSS no body), moldura de prancha fixa na viewport, SVG de implantação
  esquemática no hero (cotas, hachura, norte, chamada de detalhe), faixa
  escura com itens numerados 01–08, círculos de chamada de detalhe nos passos,
  seção "Notas gerais", ficha com CARIMBO de prancha (coordenadas em mono),
  exceções com borda terracota 10px, alertas em borda tracejada, footer em
  formato de carimbo. Fontes: Fraunces + Archivo + IBM Plex Mono. Paleta:
  papel #F2EDE0, tinta #14202C, terracota #B0402C. Botões com sombra dura
  terracota (efeito carimbo). Tab "Índice cadastral" na consulta segue
  desabilitada ("em breve"), esperando o shape CADASTRO_IPTU_IND_CADASTRAL.
- FEITO (07/2026) v2.1 "vida": `static/script.js` (vanilla, sem libs) —
  (a) prancha do hero se desenha como plotter (stroke-dasharray + pathLength,
  classes .traco/.anota com delays); (b) faixa de stats com contagem animada
  (números REAIS do banco: 1.715 zoneamentos, 25 ADEs, 440 mil vias, 410
  artigos); (c) calculadora interativa de potencial construtivo (slider área
  × zona OP-3/OP-2/OM-2/PA-3 → m² CAbas/CAmax + perfil SVG animado) — valores
  de CA reais da tabela 10; (d) placeholder digitando endereços reais;
  (e) reveals no scroll. Acessibilidade: prefers-reduced-motion desliga tudo.
  IMPORTANTE: o renderer do preview do Claude Code não dispara
  IntersectionObserver nem screenshots (sem frames) — por isso o script tem
  sonda de IO + fallback de 2,5s que ativa tudo se o observer estiver morto.
  Nunca esconder conteúdo atrás de animação sem esse fallback.
- FEITO (07/2026) v2.2 pós-brainstorm com Arthur (ele achou a prancha one-shot
  sem sentido; pediu movimento contínuo): (a) HERO VIVO — prancha estática
  substituída por mapa com contorno REAL de BH (dissolve do zoneamento via
  geopandas, script scratchpad gera_mapa_hero.py → templates/_mapa_bh.html) e
  pings em loop infinito (8 bairros, sigla+CA reais do motor, mini-card estilo
  carimbo); (b) FICHA VIVA — bloco "Anexo interativo — estudo rápido" na
  consulta: planta esquemática parametrizada com AF real (exceção de ADE
  numérica prevalece e ganha asterisco+nota), TP/TO e via reais + calculadora
  com CA/quota reais da ficha (área → potencial bas/max + unidades pela
  quota). Dados passam por app.py:_montar_estudo() ANTES da conversão de
  exceções p/ texto. Lição: Arthur usava Dark Reader e via cores invertidas —
  se ele reclamar de cor, perguntar da extensão primeiro.
- FEITO (07/2026) v2.3, feedback do Arthur sobre o estudo interativo:
  (a) FATOR B da fórmula do afastamento lateral (t.4) CONFIRMADO no .doc
  oficial (bytes UTF-16 desalinhados, decodificado por pares invertidos):
  B=8 em CR/AGEE/AGEUC/OP-3; B=6 centralidade local; B=4 demais. Camada de
  centralidades NÃO obtida → usamos B=4 fora das siglas B=8 (conservador,
  afastamento maior) com nota na interface. Registrado no JSON de params.
  (b) Estudo da ficha v2: inputs viraram TESTADA × PROFUNDIDADE (área é
  derivada — Arthur apontou que área é output, não input; quando o shape do
  IPTU chegar, virá automática) + slider de ALTURA que recalcula o
  afastamento lateral pela fórmula real com a conta exibida. (c) Desenho em
  ESCALA REAL (px/m uniforme): lote proporcional às dimensões, envelope
  reage a AF/lateral, faixa VERDE pontilhada = TP mínima em m² proporcionais,
  mancha hachurada = projeção máx pela TO (limitada pelo envelope quando ele
  restringe antes — mostrado honestamente). Aviso quando afastamentos
  consomem o lote. (d) Card do mapa do hero agora DESLIZA entre bairros
  (transition left/top .9s + crossfade do texto via classe .trocando) em vez
  de piscar. (e) app.py aceita PORT via env; launch.json da RAIZ (o que o
  preview usa) com autoPort — o servidor manual do Arthur fica na 5000.
- REGRA nova no webapp (07/2026): geocodificação com resultado genérico
  (feature_type fora de address/street) é RECUSADA com mensagem clara em vez
  de gerar ficha de ponto arbitrário — descoberto testando entrada inválida,
  que o Mapbox resolvia para "Belo Horizonte" (centro da cidade).
- PENDENTE (dados): setores internos de ADE (Anexo VII) e camadas OUC/PVP
  (Anexo IV) — hoje viram alerta na ficha, não erro.
- FEITO (07/2026) v2.5, rodada de feedback do Arthur sobre UX:
  (a) hero da landing ganhou toggle Endereço/Índice cadastral (posta direto
  no /consulta com campo `modo`); (b) faixa de stats REMOVIDA a pedido
  ("useless") — contadores saíram do script.js também; (c) CTAs "consultar
  agora" no fim da faixa escura e da calculadora (além do final);
  (d) ficha reorganizada em grupos numerados ("01 · Enquadramento",
  "02 · Parâmetros construtivos"); (e) ESTUDO INTERATIVO repaginado:
  fundo ESCURO (tinta) com a prancha clara dentro (contraste pedido),
  testada/profundidade/área TRAVADAS quando vêm do CTM (Arthur: "é dado,
  não é alterável") — inputs manuais só quando lote não identificado;
  legenda em chips FORA do desenho (antes os rótulos poluíam);
  (f) FÓRMULA CORRIGIDA da projeção máxima: agora limitada por
  min(TO, envelope, área − TP) — a faixa permeável é obrigatória e não
  se constrói sobre ela; a legenda diz QUAL restrição limitou
  ("limitada por TO" vs "por afastamentos + TP"). Antes a mancha invadia
  o verde no desenho — era o bug visual que Arthur apontou.
  (g) EXPORT DA FICHA: botão "Exportar ficha (PDF)" na barra do endereço
  confirmado → modal explicando o valor (opcional, site continua grátis)
  → window.print() com CSS de impressão dedicado (@media print esconde
  nav/busca/modal e clareia o estudo). DECISÃO: será recurso PAGO, mas a
  cobrança real (gateway + verificação) precisa de backend/deploy — vem na
  fase 2; durante a validação o download fica liberado e o modal já avisa
  que será pago. Gateway a decidir: Mercado Pago (Pix nativo, público BR)
  vs Stripe. NÃO fingir paywall sem verificação real.
- FIX (07/2026) v2.5.1 — bug real no CSS do modal: `.modal-fundo` tinha
  `display: flex` sem excluir `[hidden]`, então o atributo `hidden` do HTML
  era ignorado pelo navegador — o modal aparecia direto ao carregar a página
  e os botões de fechar (setar `hidden=true`) não tinham efeito visual.
  Corrigido com `.modal-fundo[hidden] { display: none !important; }`.
  LIÇÃO: sempre que um elemento alterna visibilidade via atributo `hidden`
  E tem uma regra de `display` própria no CSS, checar a precedência — CSS
  de classe SEMPRE vence o atributo `hidden` nativo se não for excluído
  explicitamente. Também: modal agora só abre no clique do botão "Exportar"
  OU sozinho depois de 30s navegando na ficha (uma vez, só se o usuário
  ainda não interagiu de nenhuma forma — clique no X, fora da caixa, Esc ou
  baixar contam como "interagiu"). Conteúdo do modal virou visual (3 ícones
  SVG + selo "grátis sempre") em vez de lista de texto corrida. Legenda do
  TP mínima no anexo interativo (`.leg-cor-verde`) corrigida pra usar o
  MESMO padrão pontilhado do desenho SVG (radial-gradient de pontos, não
  mais cor sólida) — tinha ficado inconsistente visualmente.
- FIX CRÍTICO (07/2026) v2.6 — BUG REAL na testada, achado testando lotes
  reais (Arthur relatou lote comprido aparecendo quase quadrado no anexo
  interativo): `calcular_testadas()` somava QUALQUER aresta do contorno do
  lote perto o bastante de uma via (< 15m), sem checar se a aresta corria
  PARALELA à rua. Em lotes estreitos, uma aresta LATERAL (perpendicular,
  fundo/divisa) perto o bastante da esquina também entrava na soma junto
  com a testada de verdade, inflando o valor pro tamanho do lado comprido
  — em amostra de 500 lotes reais, 43% dos lotes alongados saíam com
  "testada" próxima do lado MAIOR em vez do menor. FIX: nova função
  `_paralela_o_bastante()` compara a direção da aresta com a tangente local
  da via (passo de 2m) e só soma arestas com cos(ângulo) > 0.66 (~até 48°
  de desvio) — descarta arestas perpendiculares mesmo que estejam perto.
  Testado de novo na mesma amostra: erro caiu de 216→27 lotes (a maioria
  dos 27 restantes são esquinas com 2 testadas legítimas, não bug).
- FEITO (07/2026) v2.6 — 4 camadas novas que Arthur baixou do BHMAP:
  `ADE_SETORES_11181.csv` (RESOLVE a maior pendência documentada: setor
  interno de ADE, Anexo VII — antes só um alerta genérico "não identificado
  automaticamente", agora mostra o nome do setor real, ex. "ADE Pampulha -
  Setor Lagoa da Pampulha", como linha própria na ficha "Setor da ADE".
  Resolução item-a-item da regra específica por setor ainda NÃO automatizada
  — fica como próximo passo, mas a informação deixou de estar escondida),
  `BAIRRO_OFICIAL.csv` e `BAIRRO_POPULAR.csv` (point-in-polygon, exibidos no
  bloco de identificação — só aparecem se diferentes um do outro),
  `PROJ_VIARIO_PRIOR_11181.csv` (vira alerta "atingido por Projeto Viário
  Prioritário", espelha o campo do SIURBE). Todas cacheadas em Parquet via
  `scripts/preparar_dados.py`.
- FIX de UX (07/2026) v2.7 — pente-fino no anexo interativo (9 pontos que
  Arthur listou olhando um screenshot real):
  (1) removida a `.moldura` (linha de prancha fixa na viewport) — decorativa
  demais, sem função clara; (2) `.bloco-estudo` agora é FULL-BLEED de
  verdade (100vw via margin negativo calc(-50vw+50%), técnica clássica) —
  precisou de `overflow-x:hidden` em `html` E `body` (só no body não
  bastava: o scroll horizontal do documento é do `html`, não do `body`,
  cuidado se mexer nisso de novo); linhas de texto longo ("Afast. laterais
  e fundos" com a tabela inteira, AMD com todas as vias) substituídas por
  texto curto + botão `.botao-inline` que rola até `#anexo-interativo`, e a
  AMD agora mostra só o valor resolvido pra via REAL do lote
  (`_resolver_amd()` em app.py) — não lista mais LOCAL/COLETORA/ARTERIAL
  quando já sabemos qual é a via; (3) slider de altura vai até 50 m —
  confirmado que o aviso "AFASTAMENTOS CONSOMEM O LOTE" funciona e fica
  legível (fundo terra sólido atrás do texto, testado forçando H alto num
  lote estreito); (4) cotas da planta reformuladas: testada (topo) e
  PROFUNDIDADE NOVA (lado direito, não existia antes) em texto HORIZONTAL
  com halo de contraste (stroke branco, paint-order stroke) em vez de texto
  rotativo -90 minúsculo; ÁREA virou tag estático no canto do lote;
  (5) diferenciação visual estático/dinâmico: AF, T, P e Área em tinta
  neutra (não mudam com o slider); LAT e a mancha de projeção em terra
  (mudam com a altura) — com legenda de cor explicando e badges "muda c/
  altura" nos 2 outputs que realmente dependem de H (Projeção TO e Afast.
  lateral) — potencial CA/quota/TP NÃO mudam com H, só com área/zoneamento;
  (6) parágrafos soltos ("Dimensões do CTM...", "Estudo preliminar...")
  viraram um popover atrás de um botão "i" ao lado do título — o texto
  sempre visível ficou só o essencial; (7) popup de exportar: 30s→60s, e
  agora tem BOTÃO DUPLICADO (topo E rodapé da ficha) — ambos com classe
  `.btn-exportar` (JS usa querySelectorAll, não getElementById); (8) removido
  o alerta genérico "Setores internos de ADE não identificados
  automaticamente" do fim da ficha — ficou FALSO depois que a camada
  ADE_SETORES foi ativada (o aviso específico por ADE já cobre isso, ver
  v2.6); (9) removido "Revisão v0 — EM VALIDAÇÃO" do carimbo (carimbo virou
  grid de 2 colunas em vez de 3).
  LIMITAÇÃO CONHECIDA descoberta testando: pra lotes muito IRREGULARES (área
  bem menor que o retângulo mínimo que os contém — ex. formato em L ou
  triangular), o modelo "testada × (área÷testada)" pode gerar um retângulo
  bem diferente do formato real (testada correta, mas profundidade
  resultante não bate com a profundidade real). É limitação do modelo de
  retângulo equivalente, não bug do cálculo de testada — já avisado na
  interface ("O desenho usa retângulo equivalente").
- INSIGHTS de pesquisa (07/2026, dois PDFs que Arthur trouxe — sizing de
  audiência + dores do fluxo atual): (a) fluxo manual em BH = 4-5 sistemas
  (SIURBE/Ibed + GeoSiurbe + Plantas CP + BHMAP + DECEA) — virou a seção
  "Antes e depois" da landing (aprovada pelo Arthur; hero com números de
  dor ele NÃO aprovou, não fazer); (b) plantão PBH = 400+ agendamentos/mês
  (usado na landing como prova); (c) 2/3 dos arquitetos não usam GIS —
  valida a simplicidade radical; (d) alvo: estudantes primeiro (4-6 mil,
  ~10 faculdades em BH), arquitetos em paralelo (8-10 mil), incorporadoras
  = monetização futura (export/API); (e) RISCO: lei é alvo móvel
  (11.792/2024, mapas atualizados 12/2024 e 01/2026, litígio sobre regra
  de transição do CA art. 356) — manutenção das camadas é o moat; criar
  rotina de verificação de atualização; (f) concorrentes (Urbit,
  Hiperdados) cobrem SP/RJ, não BH — mas podem expandir; velocidade
  importa.
- REFORMA GRANDE (07/2026) v4 — polígono REAL do lote no anexo interativo,
  substituindo o retângulo (testada×profundidade) por engenharia geométrica
  de verdade. Motivada por pergunta do Arthur ("dá pra desenhar o formato
  real com as arestas?"); confirmei viabilidade antes de planejar: 91,6% dos
  lotes têm 6+ vértices (amostra de 2.000 no LOTE_CTM) — a maioria é
  irregular de verdade. Arquitetura:
  - Novo módulo `engine/desenho_lote.py`: `orientar_para_desenho()` (rotaciona
    o lote pra testada ficar embaixo, usando `shapely.affinity`),
    `calcular_envelope()` (recuo NÃO-uniforme por aresta — AF na(s) aresta(s)
    de testada, lateral nas demais — via interseção de retas deslocadas,
    não é um buffer simples), `calcular_faixa_permeavel()` (busca binária pra
    achar o recuo que atinge a área de TP exigida) e `calcular_mancha()`
    (projeção limitada por TO, escalada em direção à testada quando precisa
    encolher — aproximação por escala, não recorte exato, documentada como
    tal no código).
  - `localizar_lote()` agora orienta o polígono CCW (`shapely.geometry.polygon.orient`)
    UMA VEZ, porque `calcular_testadas()` e `preparar_desenho_lote` dependem
    dos MESMOS índices de aresta — reorientar depois quebraria a
    correspondência entre aresta e via.
  - `calcular_testadas()` agora guarda, por grupo de testada, a via
    (classificação, faixa de largura) e os ÍNDICES das arestas — não só o
    nome/comprimento. Isso também resolveu de graça o pedido de lote de
    ESQUINA: cada rua confrontante ganha seu próprio AF resolvido
    (testado num lote real com 2 testadas de 12,5m/12,4m, ambas AF 3,0m —
    mas o mecanismo suporta AFs diferentes por rua).
  - Rota nova `POST /consulta/estudo`: o slider de altura chama o SERVIDOR
    (debounce 130ms) porque o recuo não-uniforme só é robusto com shapely,
    que não roda no navegador — decisão confirmada com o Arthur antes de
    implementar. Reaproveita `_montar_estudo()` pros números que não
    dependem de altura.
  - Teto do slider agora é REATIVO: se uma altura testada volta
    `inconstruivel`, o JS recua o slider pro último valor bom e trava o
    `max` ali — o estado "AFASTAMENTOS CONSOMEM O LOTE" nunca chega a
    aparecer (pedido explícito do Arthur). Testado: lote da Pampulha ficou
    inconstruível entre 30m e 50m, slider trava certinho.
  - Cotas viraram CHAMADA + CAIXA preenchida (linha fina até um retângulo
    com o número dentro, cor tinta=estático/terra=dinâmico) em vez de texto
    solto — pedido de legibilidade. Área do lote virou caixa de destaque
    fixa (canto sup. direito), grande.
  - Botão de reportar (⚑, canto da moldura do desenho): grava em
    `data/relatos_desenho.jsonl` (append simples, sem banco) — lat/lon,
    endereço, tipo (formato/medidas), comentário. Só pra revisão manual
    futura, não bloqueia o usuário.
  BUGS REAIS achados e corrigidos DURANTE a implementação (documentar bem,
  porque são armadilhas de geometria que voltam se alguém mexer aqui sem
  saber):
  1. Offset por aresta pode gerar polígono AUTO-CRUZADO que passa no
     `is_valid` do shapely mas tem área MAIOR que o original em recuos
     grandes (não-monotônico). Fix: todo resultado de offset precisa
     verificar `poly_original.buffer(0.05).contains(resultado)` — um recuo
     pra dentro nunca pode escapar do polígono original.
  2. Busca binária da faixa de TP: quando o offset falha (`None`, recuo
     grande demais pro algoritmo), isso significa "não confio nesse
     resultado", NÃO "consumiu tudo". Tratar como "tudo virou permeável"
     inverte a convergência da busca (bug real: a faixa sempre dava a área
     do lote inteiro).
  3. Direção da busca binária estava invertida: queríamos o MENOR recuo que
     atinge a área mínima de TP (a faixa mais estreita possível), não o
     maior — satisfeito devia apertar `hi`, não `lo`. Confundir isso faz a
     faixa convergir pro lado errado silenciosamente (sem erro, só número
     errado) — só pego testando contra o valor esperado calculado à mão.
  FORA DE ESCOPO: lotes com 3+ ruas continuam "geometria complexa" → modo
  manual (mesmo de antes). Recorte exato da mancha (em vez de escala) fica
  pra depois, se algum caso real mostrar que a aproximação distorce demais.
- FEITO (07/2026) v3.1 — simplificação da landing e acessibilidade p/
  leigos, a pedido do Arthur: removidas as seções "Como funciona" e "Comece
  agora" (redundantes com o resto) e o carimbo-footer (Projeto/Base
  legal/Local/Revisão — informação não essencial); footer virou só o
  aviso + uma linha simples. Nav simplificado (só "A ficha" + "Consultar
  lote"). Seção "A ficha" virou CARROSSEL: 1 item em foco por vez (número,
  título, texto explicativo em linguagem simples pra quem não é da área),
  cicla sozinho a cada 4,2s, com os 8 itens em miniatura embaixo — clicar
  num item assume o foco e reinicia o ciclo dali. Revisei os 8 itens da
  lista (eram nomes técnicos tipo "Quota de terreno"; viraram descrições
  em português simples, e "Alertas"/"Exceções de ADE" concentraram em
  "Dados oficiais do lote" e "Transparência total"). "PBH" trocado por
  "Prefeitura de BH" nos textos voltados ao usuário leigo; "RT" trocado por
  "responsável técnico (arquiteto/engenheiro)". LIÇÃO: o preview do Claude
  Code reporta `prefers-reduced-motion: reduce` como TRUE sempre — qualquer
  auto-ciclo (setInterval) precisa rodar INDEPENDENTE desse flag (só a
  transição/animação visual é que deve respeitar reduced-motion), senão
  parece "quebrado" ao testar aqui. Padrão já usado no mapa vivo do hero,
  replicado agora no carrossel da ficha.
- REBUILD (07/2026) v3 — Arthur reprovou o visual da ficha e do estudo
  ("não está bonito") e pediu redesign do zero mantendo funções:
  (a) LINGUAGEM ÚNICA: toda resposta da ficha agora é CÉLULA de prancha
  (grid 6 colunas, gap 1px cor linha, borda tinta — o idioma que era só do
  CA aplicado a tudo). Seções numeradas com cabeçalho SERIFADO 20px (maior
  que qualquer valor — corrige a hierarquia invertida que Arthur apontou:
  título de seção menor que resposta). Classes novas .fsec/.celulas/.cel;
  classes antigas (linha-param, ident-grade, bloco-estudo, grupo-titulo)
  ficaram órfãs no CSS — limpar um dia.
  (b) ESTUDO INTERATIVO v3: voltou pro papel claro integrado à ficha (o
  bloco escuro full-bleed morreu); layout desenho à esquerda + painel à
  direita com grupos "Do lote — não mudam" e "Dependem da altura" (terra).
  (c) SLIDER COM TETO DINÂMICO: atualizarLimiteAltura() calcula a maior
  altura cujos afastamentos ainda deixam área construtiva
  (latMax = min((T-0,5)/2, P-af-0,5); se <1,5 desabilita slider; se <2,3
  teto 7,5m; senão 12+B·(latMax-2,3), cap 60) — o aviso "afastamentos
  consomem o lote" ficou INATINGÍVEL pelo slider, como Arthur pediu, e
  mostra "máx. p/ este lote: X m". Testado: normal 39,5m; estreito 23,5m;
  degenerado desabilita com mensagem.
  (d) BUG corrigido no rebuild: célula "Projeção máx." (grupo dinâmico)
  exibia a TO bruta (fixa) — agora exibe a projeção EFETIVA (mancha =
  min(TO, envelope, área−TP)), que de fato varia com a altura.
  (e) Fundo milimetrado FIXO (background-attachment: fixed, só ≥900px) —
  o quadriculado fica parado enquanto o conteúdo rola, efeito que Arthur
  pediu. (f) `[hidden]{display:none!important}` global — atributo hidden
  perdia pra display de classe (mesma raiz do bug do modal v2.5.1).
- FIX de UX (07/2026) v2.6 — pente-fino pedido pelo Arthur: (a) TODO campo
  que juntava duas informações com "/" ou "·" virou campo próprio (Setor/
  Quadra/Lote do CTM eram 1 linha, viraram 3; área IPTU vs CTM eram 1 linha,
  viraram 2; Centralidade Local/Conexão Verde eram 1 linha, viraram 2; TP/TO
  eram 1 linha, viraram 2); (b) hierarquia visual unificada — todo título de
  bloco na ficha (grupo-titulo, bloco-identificacao h4, bloco-excecoes h4,
  bloco-alertas h4, estudo-titulo h4) agora usa EXATAMENTE o mesmo estilo
  (mono 10px, letter-spacing .16em, terra ou grafite conforme o tom do
  bloco); todo "valor" de campo (.linha-param .valor, .ident-grade .v)
  padronizado em 14.5px tinta — antes cada bloco tinha um tamanho/cor
  diferente por ter sido escrito em momentos distintos da sessão.
- FEITO (07/2026) v2.4 — Arthur comparou nossa ficha com o relatório oficial
  "Informações Básicas para Edificações" (SIURBE) de um lote real e mandou 6
  CSVs novos do BHMAP p/ `data/geo/`: `LOTE_CTM.csv` (polígono real de cada
  lote, área oficial), `CADASTRO_IMOBILIARIO.csv` (índice cadastral do IPTU,
  endereço oficial, infraestrutura, dados de edificação — 897.874 registros),
  `CENTRALIDADE_LOCAL_11181.csv`, `RECUO_ALINHAMENTO_11181.csv` (ativados),
  `EDIFICACAO.csv` e `LOTE_APROVADO.csv` (NÃO usados ainda — ver "fora de
  escopo" abaixo). Mudanças:
  - `scripts/preparar_dados.py` (rodar manualmente, não no boot): converte os
    CSVs grandes p/ Parquet/GeoParquet em `data/geo/_cache/` — LOTE_CTM cai de
    181MB→68MB e carrega ~8x mais rápido (8s→1s). `NULOTCTM` PRECISA ser lido
    como string (`dtype=str`) — tem zero à esquerda, vira int e quebra o join
    se não especificar.
  - `engine/consulta.py`: `localizar_lote()` (lote CTM mais próximo, None se
    >20m — sem confiança) e `calcular_testadas()` (decompõe o contorno do
    lote em arestas, atribui cada uma à via mais próxima, soma por rua; >2
    ruas confrontantes = `geometria_complexa=true`, cai pro modo manual).
    Validado com endereço real (Fernandes Tourinho 200): área do polígono
    bateu EXATO com AREA_M2 oficial (361.9), testada 33,2m/1 rua. Praça da
    Liberdade corretamente ficou "não identificado" (map como logradouro
    público, >20m do ponto). Centralidade Local e Conexão Verde ativadas
    (point-in-polygon); Recuo de Alinhamento vira alerta com a largura
    prevista do trecho.
  - `engine/indice_cadastral.py`: busca direta por índice cadastral (sem
    geocodificação) — normaliza espaços, junta com LOTE_CTM pelo NULOTCTM,
    usa `representative_point()` (não centroid — pode cair fora em lote
    côncavo). Aba "Índice cadastral" da consulta ATIVA (tirou o "em breve").
  - `_montar_estudo()` (app.py): fator B do afastamento lateral agora é REAL
    quando o lote foi identificado (Centralidade Local do point-in-polygon),
    não mais sempre conservador; testada/área pré-preenchem o anexo
    interativo quando `lote_real` existe e não é complexo (nota "real (CTM)"
    na interface, campos continuam editáveis).
  - Bloco novo "Identificação do lote" na ficha: índice cadastral, endereço
    oficial do IPTU, Setor/Quadra/Lote (derivados do próprio `NULOTCTM` —
    padrão 2+5+5 dígitos, confirmado comparando com o exemplo do SIURBE),
    área IPTU vs área CTM (alerta se divergir >15%), checklist de
    infraestrutura (meio-fio/pavimentação/arborização/galeria pluvial/
    iluminação/esgoto/água/telefonia), dados de edificação existente quando
    há registro (SEMPRE avisa quando o lote tem mais de uma "economia"/unidade
    cadastrada, pra não fingir que os dados são do lote inteiro).
  - FORA DE ESCOPO por enquanto (registrado p/ não esquecer): `EDIFICACAO.csv`
    (altura de edificações via modelo de elevação — visualização futura de
    "já construído"), `LOTE_APROVADO.csv` (planta de parcelamento aprovada,
    sem uso claro ainda), valor venal em R$ (não temos essa tabela, só
    `ZONA_HOMOGENEA` que é código, nunca inventar número), CINDACTA/aeródromo
    (dado da DECEA/Min. Defesa, fora do universo BHMAP), patrimônio cultural
    (provavelmente DPCA-FMC, outro sistema — Arthur confirmou que não tem no
    BHMAP), TDC/BPH/Estoque de Potencial Construtivo/OUC (podem estar em
    LOTE_APROVADO ou exigir camada própria — não confirmado ainda).

- FIX de UX (07/2026) v4.1 — pente-fino pedido pelo Arthur em 5 pontos, depois
  da reforma v4 do polígono real:
  (1) landing: 4º bloco ("Demonstração"/calculadora de potencial) estava
  `.faixa` (fundo claro), quebrando a regra de alternância claro/escuro/claro/
  escuro que os 3 blocos anteriores seguem — virou `.faixa-escura`
  (`templates/landing.html`), com o CTA interno trocado pra `.botao-claro`
  (contraste em fundo escuro, mesmo padrão já usado no bloco "A ficha").
  (2) título do bloco "Antes e depois" trocado por pedido direto: "O caminho
  até os parâmetros de um lote..." (era uma frase fechada, virou reticências).
  (3) BUG REAL achado: `--ok` (verde "disponível" da checklist de
  infraestrutura) NUNCA FOI DEFINIDO em `:root` (`static/style.css`) — só
  existiam `--tinta`, `--terra`, `--papel` etc. Uma custom property CSS
  inexistente usada em `var(--ok)` não dá erro nenhum: cai silenciosamente pro
  valor herdado do ancestral (pra `color`, isso é a cor escura de texto normal,
  não o verde esperado) — por isso NENHUM chip de infraestrutura ficava verde,
  mesmo os presentes. Afetava também `.reportar-obs`, o selo "grátis" do modal
  de exportar e `.ident-real-selo`, não só a checklist. Fix: adicionado
  `--ok: #3E6B4F;` no `:root`. Armadilha a lembrar: variável CSS não definida
  NUNCA quebra nada visivelmente óbvio — só fica "sem efeito", então esse tipo
  de bug só aparece testando visualmente, não em nenhum log/console.
  (4) reordenados os 2 grupos de texto do painel do anexo interativo
  (`templates/consulta.html`): "Do lote — não mudam com a altura" e o
  slider de altura agora vêm ANTES de "Dependem da altura escolhida" (antes a
  ordem tinha o dinâmico primeiro, confuso — o estático deve vir antes do
  controle que causa o dinâmico).
  (5) cotas do desenho: a caixa combinada "testada + AF" (ambos os números
  espremidos numa caixa só, confuso) virou DUAS caixas separadas — uma pra
  testada (aponta pra fora, rumo à rua) e outra pro afastamento frontal
  (aponta pra dentro do lote) — `cotaCaixa()` chamada duas vezes em
  `static/script.js` em vez de uma com texto concatenado. Rótulos abreviados
  "AF"/"LAT" viraram texto completo "Afastamento Frontal"/"Afastamento
  Lateral". Verificado no navegador (lote real, sem sobreposição de caixas):
  `["Testada 27,9 m", "Afastamento Frontal 5,0 m", "Afastamento Lateral 2,55
  m", "ÁREA DO LOTE", "989 m²"]`.
  LIMITAÇÃO OBSERVADA (não é bug desta rodada, achada testando): pra lotes MUITO
  irregulares (ex. Fernandes Tourinho 200 — só 56% de preenchimento do
  retângulo que o contém, contorno com 14 vértices bem côncavo), o algoritmo de
  recuo por aresta pode concluir "inconstruível" em TODA altura testada (3m a
  20m), não só acima de um teto. Isso já aparece corretamente na carga inicial
  da página (H=9 padrão já mostra o aviso, antes de qualquer interação com o
  slider) — não é um travamento silencioso, é o sistema sendo honesto sobre um
  formato que o modelo simplificado não consegue encaixar afastamento nenhum.
  NÃO INVESTIGADO A FUNDO ainda se é uma limitação genuína da geometria real do
  lote (formato realmente aperta demais) ou do algoritmo (aresta jagged
  confundindo o offset por aresta) — decisão de aprofundar ou aceitar como está
  fica pro Arthur.

## Decisões técnicas já tomadas (não reabrir sem motivo)
1. NADA de scraping/agente no site do BHMAP — os dados oficiais são baixáveis
   como shapefile; consulta espacial local é mais barata, estável e precisa.
2. A ficha principal é DETERMINÍSTICA (geo + tabelas), sem LLM. IA entra só na
   fase 3 (chat de dúvidas citando artigos) — reduz custo e alucinação.
3. TP/TO vêm da camada própria (Anexo II), NÃO do zoneamento. Erro clássico a
   evitar.
4. Exceções de ADE prevalecem sobre a regra geral ("Parâmetro prevalente.
   Situações não indicadas seguem a regra geral" — padrão do Anexo XII).
5. Stack alvo fase 2: Supabase (Postgres+PostGIS, auth, controle free/paid) +
   frontend estático no Vercel + geocodificação Google/Mapbox (cota grátis).
6. Caso-limite documentado: via com largura exatamente 15,0 m (lei ">15m",
   shapefile agrupa ">=15m") — tratar de forma conservadora e sinalizar.

## Ética do produto (inegociável)
É informação usada para decisão de projeto real. A ficha SEMPRE exibe:
(a) aviso de que não substitui responsável técnico nem consulta oficial à PBH;
(b) alertas do que o sistema não verificou (setores de ADE, OUC/PVP);
(c) Plano Diretor está em revisão — base legal pode mudar; versionar a lei.
Nunca esconder incerteza para a ficha "parecer completa".

## FEITO (07/2026) — migração pra RAM viável de hospedar + git iniciado
Depois de um conselho de IA (5 perspectivas independentes) analisar o
projeto pra decidir o que fazer antes de ir pro ar, dois pontos de
consenso forte viraram ação imediata:
- **Git iniciado** (`git init` + commit inicial) — projeto não tinha versionamento
  nenhum até aqui (nenhuma versão antiga do código existia de verdade, apesar
  de "v1/v2/v3..." no histórico deste arquivo serem só anotações narrativas).
  `.gitignore` ajustado pra excluir `data/geo/` inteiro (1,5GB de shapefile
  bruto do BHMAP, não é código) e `.env`.
- **BUG ESTRUTURAL DE RAM corrigido**: o motor carregava `LOTE_CTM.parquet`
  (todo lote de Belo Horizonte, 365 mil polígonos) inteiro num GeoDataFrame
  na memória a cada boot — medido em ~562MB de RAM só pra esse arquivo (o
  parquet tem 65MB no disco; vira ~8,6x maior como objeto Shapely em RAM).
  Processo inteiro rodava a ~800-900MB, inviabilizando qualquer hospedagem
  grátis (Render free = 512MB). Trocado por consulta indexada em disco via
  **DuckDB + extensão espacial (índice RTREE)**:
  - Novo módulo `engine/db_lotes.py`: abre conexão read-only a
    `data/geo/_cache/lotes.duckdb` (LOTE_CTM) e `indice_cadastral.duckdb`
    (CADASTRO_IMOBILIARIO/IPTU) — nenhum dos dois carrega o arquivo inteiro
    na memória. `lote_mais_proximo(con, x, y, limiar)` faz
    `WHERE ST_DWithin(geom, ST_Point(x,y), limiar) ORDER BY dist LIMIT 1`,
    usando o índice RTREE — só varre lotes perto do ponto, não os 365 mil.
    `registro_por_indice_cadastral()` e `registros_indice_por_nulotctm()`
    fazem o mesmo pro cadastro do IPTU (chave direta, índice B-tree comum).
  - `scripts/preparar_dados.py` ganhou `construir_db_lotes()` e
    `construir_db_indice()` — rodam depois da conversão CSV→Parquet de
    sempre, geram os `.duckdb` a partir do parquet já existente. Rodar de
    novo sempre que atualizar os CSVs do BHMAP.
  - `engine/consulta.py`: `carregar_camadas()` não chama mais
    `gpd.read_parquet(LOTE_CTM.parquet)` nem `pd.read_parquet(INDICE_CADASTRAL)`
    — abre as 2 conexões DuckDB. `localizar_lote()` reescrita pra consultar
    `lote_mais_proximo()` em vez de `.distance()` no GeoDataFrame inteiro;
    mesmo formato de retorno de antes (`{"row", "poly", "distancia_m"}`),
    só que `row` agora é um dict simples (só usa `.get()`, compatível).
  - `engine/indice_cadastral.py` (`buscar_por_indice`) e
    `webapp/app.py` (`_montar_identificacao`) também migrados pras novas
    funções — nenhuma mudança de comportamento visível, só a fonte do dado.
  - **Resultado medido** (mesmo processo, mesma máquina): RAM caiu de
    ~800-900MB pra **~270-277MB**. Consulta real testada (endereço, índice
    cadastral, lote inconstruível, slider de altura) sem regressão.
  - `requirements.txt` criado (não existia) com `duckdb` incluído.
  ARMADILHA se mexer nisso de novo: RTREE do DuckDB exige a coluna de
  geometria como `GEOMETRY` puro (sem CRS no tipo) — `geometry::GEOMETRY`
  no CREATE TABLE, senão dá `Binder Error: RTree indexes can only be
  created over GEOMETRY columns` mesmo a coluna já sendo geometria.

## FEITO (07/2026) — Fases 1+2 do plano de feedback (K2 + Soluz)
Plano completo em `docs/plano_acao_feedback.md`. Executadas as fases de
CONFIANÇA e TRANSPARÊNCIA de uma vez, com o IBED oficial 2295519 (Rua do
Carmelo 93) como referência de conferência:
- **BUG REAL do índice cadastral corrigido** (apontado pela K2, reproduzido
  com o IBED): um lote pode ter VÁRIAS economias no IPTU, cada uma com seu
  índice; `_montar_identificacao` exibia `registros[0]` — quem consultava
  o índice X via o índice Y na ficha (perda de confiança imediata). Fix:
  novo parâmetro `indice_consultado`; busca por índice exibe EXATAMENTE a
  unidade consultada (rótulo "unidade consultada"); busca por endereço
  rotula "1 de N unidades" e lista os índices do lote (até 6). Registros
  ordenados por índice pra primeira unidade ser determinística.
- **Falha honesta no anexo interativo** (princípio K2: "indisponível" >
  errado): 3 estados param de fingir desenho — geometria complexa (3+
  ruas), desenho que falhou, e inconstruível já na altura mínima (caso
  Fernandes Tourinho — pode ser limitação do modelo, não do lote). Nesses
  casos: aviso explícito `.anexo-aviso` + cai no modo manual genérico
  (server zera testada_real/area_real/desenho_inicial → template e JS caem
  no modo manual sozinhos).
- **Bateria de regressão**: `python tests/regressao_lotes.py` — lotes de
  resposta conhecida conferidos contra IBED (Carmelo por índice, Praça da
  Liberdade por lat/lon). Rodar SEMPRE antes de publicar mudança no motor;
  sai 1 se divergir. Adicionar 1 caso novo a cada IBED que o Arthur trouxer.
- **Origem por campo** (macro Jinja `origem()` + classe `.origem`): cada
  célula da ficha diz a fonte (BHMAP camada X / IPTU / CTM calculado /
  Anexo XII tabela N). Bloco "Fontes dos dados" no fim da ficha com a data
  da base (07/2026). ATENÇÃO: ao adicionar célula nova na ficha, SEMPRE
  incluir a tag de origem.
- **Edificação com origem + disclaimer**: quando não há registro, a ficha
  agora DIZ "sem registro — não garante lote vago, pode haver construção
  não averbada" (antes o bloco simplesmente sumia — K2 apontou o risco de
  falso negativo). Quando há, mostra se é da unidade consultada ou de
  referência.
- **Veredito "pode construir?"** (`_montar_veredito` em app.py): síntese no
  topo da ficha p/ corretores — ✓ verificado (CA básico, TP/TO, com fonte),
  ⚠ atenções (TO ≤ 10%, ADEs, alertas incidentes), e lista explícita do
  NÃO verificado (CINDACTA, APP, patrimônio + alertas). REGRA: nunca
  afirmar além das bases; sempre citar fonte.
- IBED 2295519 também revelou a ESTRUTURA dos dados CINDACTA pra fase 4:
  zona de proteção (ex. HIN), cota altimétrica limite (829m), cota do
  terreno (800m), altura máxima = diferença (29m). Guardar PDFs de IBED
  que o Arthur trouxer — são gabarito de conferência E fonte de estrutura.

## FEITO (07/2026) — Fase 3 do plano + refino de UX da consulta
- **UX das fontes**: as origens por CÉLULA (v. Fase 2) poluíam demais.
  Trocadas por um `<details class="fsec-fontes">` colapsável POR SEÇÃO
  (rodapé de cada bloco), com aparência clara de botão clicável (pílula
  terra `.fsec-fontes-btn`, ícone ⓘ e +/−). Macro `origem()` removida.
  DOUBLE-CHECK das fontes contra o código (pedido do Arthur "não quero
  chute"): corrigido rótulo da Área CTM (é o campo oficial AREA_M2 do CTM,
  não "calculada do polígono"); testada é que é calculada por nós; não
  cravar número de tabela do AF frontal (o JSON não declara — evita chute).
- **Veredito "pode construir?" reposicionado**: agora é a PRIMEIRA coisa da
  ficha (antes da seção 01), caixa VERDE com selo (`_montar_veredito` ganhou
  estado/titulo/subtitulo). Enxuto no topo; detalhe (verificado/atenções/não
  verificado) num `<details>` "Ver o que foi verificado". Nunca diz "não
  pode" sem base (fora de zoneamento já barra antes).
- **Skeleton de carregamento**: `#skeleton-carregando` aparece no submit da
  busca (o POST recarrega a página; o esqueleto fica visível enquanto o
  servidor responde — crítico no cold-start do Render de 30-60s). Restaura
  sozinho quando a nova página chega.
- **Lotes de esquina (Fase 3 item 7)**: `_montar_frentes(res)` expõe cada
  rua confrontante como FRENTE com seu próprio AF (só quando há 2 testadas;
  3+ = geometria_complexa). Ficha mostra "Frente 1/2" com AF de cada, e o AF
  na seção Parâmetros vira "Rua X: 3 m · Rua Y: 3 m". O anexo interativo JÁ
  desenhava/rotulava cada testada (nativo da v4). Caso de regressão travado:
  esquina Conselheiro Saraiva × Contria (lat -19.931656, lon -43.969709).
- **Potencial construtivo na consulta (Fase 3 item 8, pedido K2)**: seção
  própria `#potencial-construtivo` (antes do estudo interativo). REVISTO a
  pedido do Arthur: a 1ª versão tinha slider de área — mas área é DADO do
  lote (imutável), slider ali não fazia sentido. Agora é um GRÁFICO de 2
  barras (CA básico × CA máximo, altura proporcional ao coeficiente) que
  mostra "quantas vezes maior" é o máximo, com m² reais quando o lote foi
  identificado (senão só os coeficientes ×N + nota). `_montar_potencial()`
  no app.py calcula TUDO no servidor (m², unidades, alturas h_bas/h_max do
  SVG) — SEM JS, então imprime igual no PDF. Espelha o gráfico da landing
  (vol-bas/vol-max), mas estático. h_bas/h_max: a maior barra = 200px, a
  outra proporcional (piso 24px p/ visibilidade).
- **PDF diagramado (Fase 3 item 9)**: DECISÃO — CSS de impressão dedicado,
  NÃO server-side (WeasyPrint exigiria libs de sistema cairo/pango que
  complicariam o deploy no Render, que já foi difícil; print CSS entrega a
  cara profissional sem risco). `@media print` consolidado (havia 2 blocos
  velhos com classes órfãs): cabeçalho de documento `.print-cabecalho`
  (`.somente-print`, com data de emissão vinda do servidor via
  `data_emissao`), esconde tudo interativo/navegação, `break-inside: avoid`
  por seção, preto no branco. ARMADILHA resolvida: `<details>` fechado NÃO
  revela conteúdo só escondendo o summary no CSS — JS `beforeprint` abre
  todos os details e `afterprint` restaura (script.js 4e).
  BUG REAL (PDF saía EM BRANCO, achado pelo Arthur testando): o `@media
  print` escondia `.consulta-topo` inteiro — mas `<article class="ficha">`
  mora DENTRO dessa div, então `display:none` no container matava a ficha
  toda. Fix: esconder só os filhos (`.consulta-topo > h1`, `> p`), nunca o
  container. LIÇÃO: print CSS não dá pra validar "no olho" na tela — para
  testar de verdade, copiar as regras do `@media print` (percorrendo
  `document.styleSheets` → `CSSRule.MEDIA_RULE` com conditionText 'print')
  para um `<style>` aplicado à tela e medir se `.ficha` continua visível.

## FEITO (07/2026) — Fase 4: restrição aeronáutica (CINDACTA 1), consulta ao vivo
"Make or break" segundo a K2 — item mais complexo do plano. Investigação
extensa (documentada aqui pra não repetir buscas):
- **Não existe camada baixável** das superfícies clássicas do aeródromo
  (HIN/AT/ACN/AAL/AAO/VOR — as siglas do BHMap). Testado exaustivamente:
  WFS/WMS GetCapabilities dos DOIS portais da PBH (`geosiurbe`/webmapsiurbe,
  99 camadas, e `idebhgeo`/bhmap v2, 342 camadas) — nenhuma bate com essas
  siglas. `DIRETRIZ_ALTIMETRIA` (que parecia promissora) é na verdade sobre
  PATRIMÔNIO CULTURAL, não CINDACTA — confirmado espacialmente (61 dos seus
  lotes ficam a <200m da Praça da Liberdade, longe de qualquer zona de
  aeroporto; e bate com a seção "Diretrizes de Proteção"/DPCA-FMC do IBED).
- **Curva de nível 5m**: validado como fonte de cota do terreno — testado
  contra o IBED real (Rua do Carmelo 93): cota do terreno = 800m em ambos
  (curva mais próxima a 0,1m do lote). Útil de forma geral, mas ACABOU NÃO
  SENDO NECESSÁRIO pro cálculo final (ver abaixo).
- **KML AIPBH** (as 38 áreas com `COTA_ALTIMETRICA_MAXIMA`, do CINDACTA 1):
  real e oficial, mas SOZINHO pode SUPERESTIMAR a altura permitida — no
  lote de teste deu 75m (875−800) contra o valor real de 29m do IBED. Existe
  uma segunda restrição (superfícies clássicas) que pode ser mais restritiva
  e não está no KML. Não usado como fonte final por causa disso.
- **A SOLUÇÃO**: achada explorando o WMS do visualizador antigo
  (webmapsiurbe.pbh.gov.br/geosiurbe) — a camada
  **`pbh_geosiurbe:BHMAP_ALTIMETRIA`** (WFS, 400k+ feições, uma por lote da
  Planta de Parcelamento/LOTE_CP) guarda o HISTÓRICO da altura já liberada
  por lote, com um campo por período (`LOTE_CP_ALT_14102015`, `_30092018`,
  `_31082020`, `_21102020`, `_03012021`, `_05012023`, `_22012024`) mais um
  campo "atual" — cujo nome real na camada é, confusamente, **`LOTE_CP`**
  (mesmo nome usado como código de lote em outras camadas do mesmo
  workspace — armadilha real, um regex ingênuo de substring pega o campo
  errado; `engine/cindacta.py` usa regex de tag EXATA pra evitar isso).
  Validado: os 7 primeiros valores bateram, na mesma ordem, com o popup
  "Informações do Mapa" que o Arthur tirou manualmente pro mesmo lote.
- **Os valores da camada JÁ SÃO a altura em metros** (não uma cota a
  subtrair do terreno) — confirmado batendo com o período vigente até
  18/01/2024 = 29, igual ao "Altura máxima: 29m" do IBED daquele período.
- **DECISÃO SOBRE A DIVERGÊNCIA 29 vs 75** (o IBED de 21/10/2024 mostra 29,
  a camada mostra "atual desde 19/01/2024" = 75): quem decide essa restrição
  é o CINDACTA, não a PBH — a camada é o histórico das próprias mudanças do
  CINDACTA ao longo do tempo, e o valor "atual" É o registro mais recente
  dessa mudança. A IBED (sistema de geração automática da PBH) é quem está
  desatualizada, não o contrário — mesmo sendo gerada depois, no calendário,
  do que a mudança de 19/01/2024. CONCLUSÃO: o valor mais recente da série
  (`LOTE_CP`/"atual") é tratado como principal; o valor anterior aparece
  menor, com nota explícita de que a IBED da PBH pode estar desatualizada.
- **Arquitetura**: `engine/cindacta.py` consulta o WFS AO VIVO por ponto
  (bbox pequeno ~2m ao redor da coordenada), não baixa as 400 mil feições —
  mesmo padrão já usado pra geocodificação via Mapbox (dependência externa
  aceita, com timeout curto de 6s e falha honesta). **ARMADILHA**: essa
  consulta NÃO pode entrar dentro de `consultar()` (o motor principal) —
  `consultar()` é rechamado a cada drag do slider de altura no anexo
  interativo (`_calcular_desenho` → `res=None` → rechama `consultar()`), e
  isso tornaria o slider lento a cada movimento. A consulta ao CINDACTA é
  feita 1x só, direto na rota `/consulta`, separada do motor.
- **3 estados tratados na ficha e no veredito** (`_montar_cindacta` +
  `_montar_veredito` em app.py): (a) restrição encontrada — mostra valor
  atual grande + anterior menor com aviso de desatualização; entra como
  "verificado" no topo; (b) sem restrição no ponto (a maior parte de BH,
  fora do raio de influência) — nada aparece, silêncio é a resposta certa;
  (c) serviço da PBH fora do ar — cai em "não verificado", nunca quebra a
  ficha. **A altimetria SÓ zera o veredito ("não pode construir") quando
  ≤ 3m** (mesmo piso mínimo usado em `desenho_lote.calcular_altura_maxima`,
  h_min=3.0) — pedido explícito do Arthur pra não ser alarmista sem motivo.
- Caso de regressão travado em `tests/regressao_lotes.py` (Carmelo 93:
  atual 75m, anterior 29m) — depende de rede; se a PBH atualizar a série
  (novo período), o teste vai falhar e precisa ajuste (não é bug).

## FEITO (07/2026) — ajustes de UX pós-CINDACTA
- **Veredito e CINDACTA viraram UM bloco só** (pedido do Arthur vendo a
  ficha real): antes eram 2 cartões separados; agora `.veredito-cindacta`
  vive DENTRO do card do veredito, com um separador sutil (borda superior
  fina), não uma segunda caixa com borda própria. A linha "Altura máxima
  liberada..." saiu de `verificado` (ficaria duplicada — já aparece em
  destaque no próprio bloco).
- **Reposicionado**: o card (veredito+CINDACTA) não é mais a primeira coisa
  da ficha — agora fica DEPOIS da seção 02 (Enquadramento), antes de
  Parâmetros construtivos. Ordem final: carimbo → 01 Identificação →
  02 Enquadramento → veredito/CINDACTA → 03 Parâmetros → Potencial → Estudo.
- **Overlay de carregamento na home** (`landing.html`): a busca da home
  faz um POST que NAVEGA pra `/consulta` (não é AJAX) — o esqueleto local
  já usado em `consulta.html` não serve aqui (a página muda inteira).
  Solução: `#carregando-overlay` fixo em tela cheia (fundo escurecido +
  blur + spinner), ativado no `submit` do form (sem `preventDefault` — só
  mostra visualmente enquanto o navegador processa a navegação de verdade).
  Cobre a espera de ~5s (geocodificação + motor + agora também a consulta
  ao vivo do CINDACTA, que soma latência de rede).

## FEITO (08/2026) — relatos que não se perdem, véu BETA, área construtiva
- **BUG REAL corrigido no motor (área construtiva não-monotônica)**: varrendo
  alturas num lote real a área construtiva caía e depois VOLTAVA A SUBIR
  (698 → 494 → 57 → 280 → 464 m²) — geometricamente impossível. Causa: o
  `_offset_por_aresta` degenera em recuos grandes e produz forma auto-cruzada
  que passa em `is_valid` E cabe dentro do lote (por isso o guard antigo
  `poly.contains(candidato)` não pegava). Comparar com a erosão uniforme
  pelo MENOR recuo também não resolve — o menor costuma ser o afastamento
  FRONTAL (3 m), folga larga demais. FIX: validar a definição do recuo em
  si — todo vértice do candidato tem que estar a ≥ d_i da reta de CADA
  aresta i (cada condição é um semiplano convexo, então testar vértices
  basta). Efeito colateral bom: `altura_maxima` do lote de teste caiu de
  82,9 m (falsa) pra 43 m (onde a área realmente zera). Casos normais
  inalterados (área em H=9 continua 697,6) e regressão passa.
- **Relatos não se perdem mais** (`_entregar_relato` em app.py): o disco do
  Render free é apagado a cada deploy e todo relato de usuário evaporava.
  Agora vai por 3 canais — stdout (aparece nos Logs do Render, sobrevive ao
  deploy, funciona sem configurar nada), e-mail (só se `SMTP_USER`/`SMTP_PASS`
  estiverem nas env vars; destino em `RELATO_EMAIL`) e arquivo (persiste só
  local). Nenhuma falha de canal derruba a resposta: quem reporta um erro
  não pode receber outro erro na cara.
- **Fim do `mailto:`**: o botão do rodapé abria o diálogo do Windows de
  "escolha um app de e-mail" e, sem cliente configurado, não fazia nada.
  Virou modal com textarea + contato opcional, POST em `/reportar`.
- **Véu BETA no estudo interativo**: `.estudo-envelope` + `.estudo-veu` —
  o estudo fica borrado até a pessoa clicar em "Testar", pra deixar claro
  que é experimental ANTES de ela confiar nos números.
- **Área construtiva máxima** exibida junto do afastamento lateral
  (`.destaques-altura`), variando com a altura — número que faltava e que
  explica sozinho o teto do slider (quando zera, acabou).
- **Teto do slider** = MAIOR entre altura construtiva e altura do CINDACTA
  (decisão do Arthur: travar no primeiro zero prendia o slider num valor
  baixo e às vezes falso). O slider não empurra mais o valor de volta —
  mostra área 0 + aviso do que foi ultrapassado. BUG corrigido junto:
  `renderizar()` reescrevia `inH.max` a cada resposta, desfazendo a trava.

## FEITO (08/2026) — REESCRITA do núcleo geométrico do anexo interativo
Auditoria pedida pelo Arthur ("o anexo não funciona direito boa parte das
vezes"). O diagnóstico foi pior do que a impressão dele:
- **Criado `tests/cobertura_anexo.py`** — mede em quantos % dos lotes REAIS
  o anexo consegue produzir envelope, no cenário mais folgado possível
  (AF 3 m + lateral mínima 1,5 m). Sem esse número, "melhorei o desenho" é
  opinião. Rodar: `python tests/cobertura_anexo.py 400`.
- **Medida inicial: 34,6%** (amostra de 400 lotes). Ou seja: o anexo falhava
  em 2 de cada 3 lotes — e as falhas NÃO eram lotes exóticos, eram lotes
  CONVEXOS normais (95-100% de preenchimento do hull) com 6-18 vértices.
- **Causa raiz**: `_offset_por_aresta` deslocava a RETA de cada aresta e
  cruzava retas consecutivas. Isso só é estável em polígonos convexos de
  poucos lados; com arestas quase colineares (lote do CTM com a frente
  levemente curva, situação comuníssima) o cruzamento de duas retas quase
  paralelas dispara pra longe e produz polígono AUTO-CRUZADO. O `buffer(0)`
  "consertava" a forma e o desenho seguia — às vezes violando o próprio
  afastamento que deveria respeitar (medido: violação de 0,88 m num lote).
- **FIX — algoritmo trocado** pela definição do recuo: área construtiva =
  lote MENOS a união dos buffers de cada aresta pela sua distância d_i
  (`poly.difference(unary_union(faixas))`). Robusto, correto por definição,
  monotônico por construção, funciona em côncavo. Canto convexo sai reto;
  vértice reflexo sai arredondado (correto — a construção também precisa se
  afastar do vértice). **Cobertura: 34,6% → 99,5%.**
- **Validado**: afastamentos respeitados em 144 lotes (pior violação 2 cm =
  a tolerância do `simplify`, desprezível); área monotônica decrescente com
  a altura; regressão dos 4 lotes passa; lote de esquina segue com as 2 ruas.
- Caso que o Arthur reportou (Rua Silveira 437, Graça): era convexo, 12
  vértices, testada em 3 arestas — falhava com "inconstruível" já no
  afastamento mínimo. Volta a funcionar (162 m² em H=9).
- **BUG separado, corrigido junto**: o número da "altura pretendida" só era
  atualizado no modo polígono-real; no modo manual (retângulo) o valor
  exibido congelava enquanto o desenho mudava. Agora é atualizado dentro de
  `renderizar()`, por onde os DOIS modos passam.
- ARMADILHA pra quem mexer aqui: não voltar a "consertar" geometria inválida
  com `buffer(0)` sem checar o que ela virou — foi exatamente isso que
  escondeu o problema por tanto tempo.

## FEITO (08/2026) — auditoria do anexo + transparência reescrita
**Transparência (pedido: "não está claro de onde vem cada dado")**
Os textos antigos misturavam tudo num parágrafo com jargão interno
("ponto-em-polígono", "workspace geosiurbe", "campo AREA_M2", nomes de
shapefile). Pior: não distinguiam o que é dado oficial do que é conta
nossa — que é justamente o que decide se dá pra confiar. Agora cada bloco
de fontes separa em TRÊS categorias, com selo colorido (macros `fontes()`,
`grupo_oficial/lei/conta` em consulta.html):
  • **Direto da fonte oficial** — copiado do cadastro da PBH, sem alteração
  • **Da letra da lei** — valor lido na tabela do Anexo XII pelo enquadramento
  • **Conta do Gabarito** — medido/calculado por nós (o que mais pede conferência)
Jargão eliminado e cada item diz onde a pessoa pode conferir por conta
própria (BHMap/SIURBE) e a data da base (julho/2026).

**Anexo interativo — auditoria completa**
- Novo `tests/diag_anexo.py`: testa o PIPELINE (não só o envelope) varrendo
  o slider por lote e detectando 5 patologias — FALHA_PIPELINE, CONGELA,
  NAO_MONOTONICO, VIOLA_AF, LENTO. Rodar junto com `cobertura_anexo.py`.
- **BUG "o slider não funciona": ZONA MORTA.** O servidor calcula sempre em
  `min(altura_pedida, altura_maxima)`, mas o teto do slider era
  `max(geométrico, CINDACTA)`. Resultado: acima do limite geométrico o
  desenho CONGELAVA e só o número subia. Medido num lote real: 32 m de
  curso morto (43→75). FIX: teto = **MENOR** dos dois, e uma legenda fixa
  nomeia qual limite manda e informa o outro ("máx. 43 m — a partir daí os
  afastamentos consomem o lote; o CINDACTA permitiria 75 m").
  NOTA: isso inverte o "usar o maior" pedido antes — a premissa daquele
  pedido era que o algoritmo antigo travava o slider cedo e FALSO; com o
  algoritmo novo (monotônico, verificado) o limite geométrico é confiável.
- **Lotes de 3+ ruas liberados.** A trava `geometria_complexa` era herança
  do algoritmo antigo, que quebrava nesses casos. Testado: 12/12 lotes de
  3 a 5 ruas produzem envelope válido com afastamentos respeitados. Agora
  desenham normalmente e a ficha lista TODAS as frentes com o AF de cada.
  O alerta correspondente deixou de dizer "complexo demais" (virou falso).
- **Números atuais** (amostra de 500 lotes reais): 98,4% têm testada
  identificada; desses, 99,6% produzem envelope → **~98% dos lotes de BH
  têm anexo funcionando** (meta do Arthur era 90%). As 2 falhas da amostra
  eram lotes de 22 m² e 62 m², onde realmente não sobra área — não é bug.
- Diagnóstico de pipeline em 50 lotes: 50/50 com anexo, e ZERO ocorrência
  de congelamento, não-monotonicidade, violação de afastamento ou lentidão
  (1ª carga: mediana 0,64 s, pior 1,29 s).

## Roteiro
- Fase 1.5 (ATUAL): geocodificação endereço→lat/lon + bateria de testes com os
  endereços de resposta conhecida do Arthur. GATE: só ir p/ fase 2 se bater.
- Fase 2: site (landing + ficha + login + freemium). Guiar Arthur do zero.
- Fase 3: chat "dúvida específica" com IA citando artigo da lei (docs/
  lei_completa.txt tem os 410 artigos em texto).

## Estrutura
```
data/geo/       shapefiles + CSVs do BHMAP (EPSG:31983) — viária e os CSVs
                novos (LOTE_CTM, CADASTRO_IMOBILIARIO etc.) são grandes, fora do zip
data/geo/_cache/  Parquet/GeoParquet + lotes.duckdb/indice_cadastral.duckdb
                gerados por scripts/preparar_dados.py — não versionar
data/params/    Anexo XII em JSON (ca_quota.json, afastamentos_alturas.json)
engine/consulta.py       motor: python3 engine/consulta.py <lat> <lon> [--json]
engine/db_lotes.py       consulta indexada (DuckDB) do LOTE_CTM e do IPTU — não carrega na RAM
engine/geocode.py        endereço -> lat/lon (Mapbox)
engine/indice_cadastral.py   índice cadastral -> lat/lon (direto, sem geocodificação)
scripts/preparar_dados.py    converte CSVs grandes p/ Parquet + constrói os .duckdb — rodar após CSV novo/atualizado
webapp/         Flask local (landing + consulta) — sem login/banco/deploy ainda
docs/           lei_completa.txt, anexo12.txt, ficha_conferencia.html
```

## Comandos úteis
```
pip install geopandas requests python-dotenv pyarrow   # dependências (Windows: sem --break-system-packages)
python scripts/preparar_dados.py                  # converte CSVs novos p/ Parquet (rodar 1x após CSV novo)
python engine/consulta.py -19.9319 -43.9377       # teste por coordenada: Praça da Liberdade
python engine/consulta.py --endereco "Praça da Liberdade"   # teste por endereço (geocodifica via Mapbox)
python webapp/app.py                              # sobe o site local (localhost:5000)
```
Token Mapbox em `.env` na raiz (`MAPBOX_TOKEN=...`), nunca versionado.

## FEITO (09/2026) — DXF para CAD + link compartilhável da ficha
- **Export DXF** (`engine/dxf_lote.py`, rota `GET /consulta/dxf`, botão
  "Baixar para CAD" no anexo). Sai em UTM REAL (SIRGAS 2000 / 23S), não no
  referencial girado do desenho: a volta usa dois vértices correspondentes
  (contorno girado × polígono do CTM, mesma ordem) e `_validar()` confere
  vértice a vértice (tolerância 5 cm; se falhar, sai em coordenada local
  com aviso no arquivo). Camadas LOTE/ENVELOPE/TAXA_PERMEAVEL/
  PROJECAO_MAXIMA/INFO, `$INSUNITS=6`. O href acompanha o slider (o DXF é
  de UMA altura). `ezdxf` é Python puro — mesmo critério que descartou
  WeasyPrint. DECISÃO do Arthur: DXF fica GRATUITO (diferente do PDF, que
  foi retirado): é matéria-prima por lote, puxa a pessoa de volta.
- **Link compartilhável**: `/consulta` aceita GET `?indice=` ou `?lat=&lon=`
  (endereço por extenso NÃO, pra não gastar Mapbox a cada abertura; ponto
  fora do retângulo de BH é recusado). O script faz `history.replaceState`
  pro link, então a barra do navegador já é compartilhável; botão "Copiar
  link desta ficha" com plano B (prompt) se a área de transferência negar.
- **Proteção contra bloqueio da PBH** (condição do Arthur pra liberar o
  link): `_montar_cindacta` tem cache por ponto (6 h) e FREIO de 30
  consultas novas/min por processo — passou, CINDACTA vira "não
  verificado" em vez de insistir. Falha não entra no cache. Testado com PBH
  falsa: 40 lotes/min → 30 chamadas + 10 freadas.
- **Robôs fora das fichas**: `/robots.txt` com `Disallow: /consulta` +
  `noindex` nas fichas. Liberar o Google nas fichas é decisão SEPARADA,
  ainda não tomada (se for, sitemap pequeno e só depois de medir o freio).
- **Deploy dos dados** (achado nesta rodada, estava fora do repo): o zip
  `dados_producao.zip` vive numa RELEASE do GitHub (`dados-v1`, 113 MB); o
  Render baixa a cada deploy (o nº de downloads da release ≈ nº de deploys).
  Dado novo = gerar zip novo + subir release nova.
- **Construção existente no anexo** (antes "próximo", FEITO em 12/09/2026 — ver seção seguinte).
  Duas fontes complementares, ambas verificadas: `EDIFICACAO.csv` (voo de
  2015 — prova: 11.015 registros "Edificação em Construção em 2015";
  92,6% dos lotes; usar `ALTURA_ESTIMADA`, que é a versão limpa das 909
  negativas; 1,13% "altura imprecisa") e `PROJETO_EDIFICACAO_LICENCIADO`
  (shapefile que o Arthur trouxe em 12/09/2026: 84.936 projetos, emissão
  mais recente 11/09/2026, `QTDE_PAVIM` real, `AREA_CONST`, cai em lote do
  CTM em 99,9% por join espacial, cobre 19,7% dos lotes; LDID=0 → ler DBF
  com `_ler_dbf_latin1`). DECISÕES do Arthur: mostrar SÓ `SITUACAO_P =
  APROVADO` e SEPARAR licenciamento (obra nova) de regularização. % do CA
  usado deve vir da área construída do IPTU (somável por unidade), não de
  altura ÷ pé-direito. Aviso automático quando houver projeto aprovado ou
  `ANO_CONSTRUCAO` do IPTU posterior a 2015.

## FEITO (09/2026) — construção existente no anexo interativo
- **Dados** (`scripts/preparar_dados.py`: `edificacao_parquet()` e
  `projetos_aprovados_parquet()`): `_cache/EDIFICACAO.parquet` (34 MB,
  ordenado por ID_LT, coordenadas arredondadas a 10 cm — sem isso eram 75 MB;
  desvio de área 0,36%) e `_cache/PROJETOS_APROVADOS.parquet` (1,6 MB, 82.606
  projetos APROVADOS em 70.749 lotes, join espacial com o CTM). Consulta por
  lote lê só o pedaço do Parquet (8 ms), nada vai pra RAM.
- **Chave**: `db_lotes.lote_mais_proximo`/`lote_por_nulotctm` agora devolvem
  `ID_LT` (é a chave do EDIFICACAO; `ID_LOTE_CTM` casa com `ID_LT` em 99,4%).
- **Desenho**: `_calcular_desenho(..., com_existente=True)` só na carga inicial
  e no DXF (o slider NÃO lê o Parquet — o que existe não muda com a altura; o
  JS lê a camada de `est.desenho_inicial.existente`). Construções recortadas na
  divisa e levadas ao referencial girado por `desenho_lote.transformacao_rigida`
  (confere vértice a vértice, 5 cm; se falhar, não desenha). Camada cinza
  tracejada `g-existente` + legenda "levantamento aéreo da Prefeitura, 2015".
  DXF ganhou a camada `EDIFICACAO_2015`.
- **Painel "O que já existe no lote"** (`_montar_existente` em app.py): projeção
  e altura (voo 2015), TO atual e % da TO permitida, área construída do IPTU
  (soma de TODAS as unidades), % do potencial básico e máximo usado (IPTU ÷
  área×CA — nunca altura÷pé-direito), projetos aprovados separados em obra nova
  (licenciamento) e legalização (regularização), com link pro SIATU. Avisos
  automáticos: projeto aprovado depois de 2015, IPTU com ano > 2015, IPTU com
  área e voo sem construção, construção em obra em 2015, altura imprecisa.
  Acima de 100% do CA básico: nota explicando que não indica irregularidade.
- **Conferência cruzada real**: Praça da Liberdade 153 — projeto de 1954 declara
  4.434 m² / 14 pav.; IPTU soma 4.308 m² nas 22 unidades. Carmelo 93: voo 712 m²
  / 7,8 m; regularização aprovada em 2025 (aviso de desatualização dispara).
- **CORREÇÃO registrada**: o lote "1.010 m² com galpão de 3,3 m" usado como
  exemplo em 12/09 era o NULOTCTM 200563000290, NÃO o Carmelo 93 (mesma área
  por coincidência).
- **Deploy**: o `dados_producao.zip` novo (148,5 MB, 45 arquivos) substitui o
  asset da release `dados-v1` com o MESMO nome, pra URL do Render não mudar.
  Backup do zip antigo em `dados_producao_v1_backup.zip`. `.gitignore` passou
  a `dados_producao*.zip`. ARMADILHA: acrescentar arquivos com
  `ZipFile(..., "a")` num cópia deste zip CORROMPEU o CRC do 1º membro;
  refazer o zip do zero (ler cada membro e regravar) e sempre rodar `testzip()`.

## DIREÇÃO (10/2026) — ver `docs/visao_e_plano.md`
A partir de 11/10/2026 existe um documento de DIREÇÃO separado:
**`docs/visao_e_plano.md`** (visão do produto + plano em fases, com o que está
verificado e o que é aposta). Este CLAUDE.md segue sendo o registro do que já
foi FEITO e das armadilhas técnicas. Ler os dois antes de planejar qualquer
coisa grande.

**Resumo da virada:** o Gabarito deixa de ser "consulta de parâmetro" e passa
a mirar "plataforma de visualização de dados urbanos de BH" — mapa, camadas
ligáveis, 3D, download por camada, e no limite busca reversa em escala de
bairro ("ser o BHMap, só que melhor" — palavras do Arthur).

### Benchmark Sitescope (sitescope.ai), analisado 11/10/2026
- Sitescope sp. z o.o., Varsóvia. KRS 0001187643, capital PLN 6.000 (mínimo
  legal), **5 funcionários**, 75 seguidores no LinkedIn, sede em apartamento.
  Dos 3 produtos, **só o Reports existe** (API "we are developing", Studio só
  demo). Não é um gigante — é um time pequeno à nossa frente em escopo e
  embalagem, atrás em tração.
- Produto: relatório de lote, 36 seções em 7 categorias, modular (paga por
  seção × por parcela), sem conta, PDF white-label com a logo do cliente.
  Exemplo público: 97 páginas, 43 mapas.
- **ACHADO CENTRAL: "Development capacity — Coming soon".** O envelope
  construtivo, que é o nosso núcleo há meses, é justamente o que eles ainda
  não entregaram. Somos fundos em simulação; eles são amplos em leitura.
- Padrão de seção deles que vale copiar: mapa + legenda → tabela → **"como
  interpretar este resultado"** → fontes item a item → **carimbo com a hora
  exata da leitura**. Nós já temos fontes por seção; faltam os outros dois.
- "Knowledge Hub": página que documenta cada seção (o que mostra / por que
  importa / como ler / fontes). Serve de pedagogia, catálogo e — o que mais
  nos falta — **conteúdo indexável** (hoje a home quase não tem, e as fichas
  são noindex por causa do CINDACTA ao vivo).

### Descobertas de dado (11/10/2026, todas medidas)
- **CURVA_DE_NIVEL_5M.shp (139,8 MB) está no disco desde julho e nunca foi
  usado.** Limpo: 3.699 linhas, campo `COTA`, 675–1.505 m, EPSG:31983.
  Via DuckDB+RTREE: **56 ms por lote**. Amostra de 400 lotes, desnível no
  entorno de 80 m: mediana **20 m**, 44% entre 15–30 m, 19% acima de 30 m.
  BH é cidade de morro — o lote de exemplo do Sitescope tem 3,72 m de
  desnível. Declividade aqui é manchete, não seção 21 de 36.
  RESSALVA: curva de 5 m é grossa para lote pequeno — serve para faixa de
  declividade, não para cravar porcentagem exata.
  **ARMADILHA REAL (reproduzida 4x):** laço com `gpd.read_file(bbox=)` +
  `shapely.distance` **mata o processo** aqui (`PyEval_SaveThread: the function
  must be called with the GIL held`). O caminho certo é DuckDB espacial, sem
  shapely dentro do laço — funcionou de primeira.
- **EDIFICACAO (728 mil construções com altura) só é usado no próprio lote.**
  Ampliar para raio de 100 m é quase de graça e destrava entorno construído,
  extrusão 3D e estudo de sombra.
- **Inventário do geosiurbe: 47 camadas, usamos 17.** Não usadas e relevantes:
  ESTACAO_ONIBUS, LINHA_METRO, CURSO_DAGUA_MB, UNID_CONSERV_AMBIENTAL, PRACA,
  LINHA_TRANSMISSAO, SUBESTACAO_ENERGIA_MB, QUADRA_CTM, FERROVIA, REGIONAL,
  BHMAP_CA_BASICO, BHMAP_PLANTA_CP, BHMAP_LOTES_PEBII,
  BHMAP_AEIS_INTERESSE_AMBIENTAL, BHMAP_BEM_CULTURAL_IMATERIAL,
  BHMAP_OPERACAO_URBANA_NOVALEI. O portal novo (geoservicos.pbh.gov.br, 342
  camadas) devolveu 403 nesta tentativa — tem firewall.
- **3D provavelmente não é projeto de pesquisa:** MapLibre GL faz
  `fill-extrusion` nativo (extruda polígono por atributo de altura) e nós já
  temos polígono + altura. Falta verificar: como servir as camadas (hipótese
  PMTiles estático, bom para o Render free), custo de RAM/banda, e
  MapLibre (grátis) vs Mapbox GL (já pagamos o geocoding).

### Decisões novas (11/10/2026)
1. **A decisão de julho de "MVP sem mapa interativo" está REVOGADA.** O mapa
   é a fundação de quase tudo que vem agora.
2. **PDF pago / white-label: ENGAVETADO** por decisão do Arthur. Ele conhece
   a ideia, não quer agora.
3. **DXF continua gratuito.**
4. **Usar TODAS as camadas disponíveis**, sem exceção — como informação na
   ficha, como camada no mapa, ou os dois.
5. Crescer para região metropolitana vs outras capitais: **em aberto**,
   decidir depois das fases 1–3. Registrada a ressalva de que o valor está na
   integração lei+dado (que é por cidade) e que o motor ainda é cheio de
   premissa de BH.

### Contato institucional (09/2026)
Um diretor da área de pesquisa e análise aplicada da SUPLAN/PBH (Subsecretaria de
Planejamento Urbano) escreveu por causa do site oferecendo entrevista de estágio. A área
trabalha com automação de diagnóstico de cenários de intervenções e legislações urbanas:
é o mesmo problema do Gabarito, pelo lado de dentro do órgão que produz o dado. Nome,
condições e conversa ficam NAS NOTAS PRIVADAS do Arthur (não neste repositório público).

## 26 a 29/12/2026: redesenho na nuvem (Duet) e volta para o PC

Detalhe em `docs/RELATORIO_DUET_2026-12-29.md`. Nada disso foi para a `master` (segue em `ce83dfd`).

- **Base de trabalho:** branch `preview` (= `redesenho` + o trabalho do Duet). Com `GABARITO_PREVIEW=1` o site
  desliga GA4, coleta e recados e sai dos buscadores.
- **Decisões do Arthur:** trocas de aba animadas, sem tela branca; ficha do Mercado no modelo da lei, sem abinhas;
  Baixar como lista que abre um item por vez; os três estudos (Viabilidade, Sol, Vento) com a mesma montagem;
  Viabilidade voltada também para quem não é da área.
- **Viabilidade física (m² e andares):** escolhida entre duas versões; a outra tratava a faixa de TP da planta como
  lugar fixo e dava PA-1 como inconstruível. TP entra como área (art. 161). Em R$, não feita.
- **Em aberto:** manter na aba A lei a mesma regra de CA/quota da viabilidade; adiar o GA4; critérios para ir à `master`.
- **Armadilhas:** `INSTALL spatial` do DuckDB usa http e falha onde só passa https (baixar o `.gz` por https);
  pedido sem gzip ao índice do Explorar levava a RAM a ~555 MB (na `preview`, descompacta aos poucos); `?v=` precisa
  contar os arquivos derivados; nunca `git add -A` com os vídeos juntados em `webapp/static`.
