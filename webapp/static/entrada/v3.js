/* Entrada versão 3: a "capa" do lote. O mapa em tela cheia com o lote no meio, o endereço em letra grande e um menu
   de opções como o de um filme: apontar para uma muda a câmera e mostra um número; clicar abre a aba de sempre.
   Só vive enquanto .ficha[data-aba="inicio"]; ao sair, devolve o mapa e a página como estavam. */
(function () {
  "use strict";
  var ficha = document.querySelector("article.ficha"), el = document.getElementById("mapa-lote"), html = document.documentElement;
  if (!ficha || !el || !ficha.querySelector(".abas") || !window.GabEntrada) return;
  var G = window.GabEntrada;

  var LAT = parseFloat(el.dataset.lat), LON = parseFloat(el.dataset.lon);
  var meta = document.getElementById("ficha-meta");
  var BAIRRO = (meta && meta.dataset.bairro) || "", ZONA = (meta && meta.dataset.zona) || "";
  var NV = "Não verificado";
  var toque = window.matchMedia("(hover: none)");

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var rua = G.rua, numero = G.numero, area = G.areaTxt, testada = G.testada;

  var OPCOES = [
    { k: "lei", q: "Quem vai comprar, projetar ou reformar", dado: G.lei },
    { k: "estudar", q: "Quem quer saber se o terreno serve", dado: G.estudar },
    { k: "transporte", q: "Quem vai morar ou trabalhar aqui", dado: function () { return dados.transporte || espera; }, buscar: buscarTransporte },
    { k: "entorno", q: "Famílias e quem vai morar no lugar", dado: function () { return dados.entorno || espera; }, buscar: buscarEntorno },
    { k: "levar", q: "Arquitetos e estudantes de arquitetura", dado: G.levar },
    { k: "mercado", q: "Quem compara bairros", dado: function () { return dados.mercado || espera; }, buscar: buscarMercado }
  ].filter(function (o) { o.t = G.nomes[o.k]; return o.t; });
  var SOBRE = { lei: "o que pode construir", estudar: "m², sol e vento", transporte: "como se sai daqui", entorno: "o que tem a pé", levar: "arquivos do lote", mercado: BAIRRO ? "preços em " + BAIRRO : "preços do bairro" };

  /* ---------- números que vêm de fora da ficha ---------- */
  var dados = {}, pedidos = {}, espera = { n: "…", l: "Buscando o número…" };
  function uma(k, fazer, falha) {
    if (!pedidos[k]) pedidos[k] = fazer().then(function (d) { dados[k] = d; }, function () { dados[k] = { n: "—", l: falha }; pedidos[k] = null; })
      .then(function () { if (tela && atual === k) { cartao(); camera(); } });
  }
  var destino = null;
  function buscarTransporte() {
    uma("transporte", function () {
      return G.transporte().then(function (T) {
        if (!T.praca) return { n: NV, l: "Não achamos um caminho de transporte até o Centro. Veja as linhas perto." };
        destino = T.praca;
        return { n: T.praca.min + " min", l: T.comoPraca + ". " + (T.praca.ape ? "" : "Com caminhada e espera, horário programado, sem trânsito. ") + T.linhas + " linhas param a até 6 min a pé." };
      });
    }, "Não deu para calcular agora. Abra para ver as linhas.");
  }
  function dist(a, b, c, d) { return Math.hypot((c - a) * 111320 * Math.cos(b * Math.PI / 180), (d - b) * 110540); }
  var lugares = [];
  function buscarEntorno() {
    uma("entorno", function () {
      return G.entorno().then(function (E) {
        lugares = E.pontos.map(function (p) { return p.ll; });
        return { n: String(lugares.length), l: "lugares a até 10 min a pé. Escola mais perto: " + E.escola + " min. Saúde: " + E.saude + " min. Praça: " + E.praca + " min." };
      });
    }, "Não deu para contar agora. Abra para ver no mapa.");
  }
  function buscarMercado() {
    uma("mercado", function () {
      return G.mercado().then(function (M) {
        if (M.mediana) return { n: "R$ " + G.br(M.mediana), l: "por m² " + M.tipo + ": valor do ITBI, mediana de " + G.br(M.n) + " compras no bairro. Não é o preço deste lote." };
        return { n: NV, l: "Poucas compras no bairro para um número confiável. Abra para comparar com os vizinhos." };
      });
    }, "Não deu para buscar agora. Abra para ver o bairro.");
  }

  /* ---------- tela ---------- */
  var tela = null, atual = OPCOES[0].k, mapa = null, guardado = null, marcas = [], relogio = 0, desde3d = 0, vigia = 0, aquece = 0;

  function montarTela() {
    var t = document.createElement("section");
    t.className = "capa3"; t.setAttribute("aria-label", "Capa do lote: o que você quer ver");
    var itens = OPCOES.map(function (o, i) {
      return (o.k === "mercado" ? '<li class="c3-sep" aria-hidden="true">À parte: o bairro</li>' : "") +
        '<li style="--i:' + i + '"><button type="button" class="c3-item" data-c3="' + o.k + '"><i>' + (o.k === "mercado" ? "R$" : "0" + (i + 1)) + "</i><span><b>" + esc(o.t) +
        "</b><small>" + esc(SOBRE[o.k]) + "</small></span></button></li>";
    }).join("");
    var fatos = [["Zona", ZONA], ["Terreno", area], ["Frente", testada]].filter(function (f) { return f[1]; })
      .map(function (f) { return "<div><dt>" + f[0] + "</dt><dd>" + esc(f[1]) + "</dd></div>"; }).join("");
    t.innerHTML = '<div class="c3-veu"></div>' +
      '<header class="c3-titulo"><p class="c3-sobre">' + esc(BAIRRO ? BAIRRO + " · Belo Horizonte" : "Belo Horizonte") + "</p>" +
      '<h2 class="' + (rua.length > 26 ? "longa" : "") + '">' + G.tituloHTML(rua, numero) + "</h2>" +
      "<dl>" + fatos + "</dl>" + G.avisoHTML("c3-ressalva") + "</header>" +
      '<div class="c3-menu" role="navigation" aria-label="O que ver"><ol>' + itens + "</ol>" +
      '<a class="c3-outro" href="/consulta"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l5 5" stroke="currentColor" stroke-width="2"/></svg>Buscar outro lote</a></div>' +
      '<aside class="c3-cartao" aria-live="polite"><div class="c3-miolo"></div></aside>';
    t.addEventListener("click", function (e) {
      var item = e.target.closest("[data-c3]");
      if (item) {
        var k = item.getAttribute("data-c3");
        // no dedo não há "apontar": o 1º toque mostra, o 2º abre
        if (toque.matches && k !== atual) return escolher(k);
        return abrir(k);
      }
      if (e.target.closest(".c3-abrir")) abrir(atual);
    });
    function apontar(e) {
      var item = e.target.closest("[data-c3]");
      if (!item || toque.matches) return;
      clearTimeout(aquece);
      aquece = setTimeout(function () { escolher(item.getAttribute("data-c3")); }, e.type === "focusin" ? 0 : 90);
    }
    t.addEventListener("pointerover", apontar);
    t.addEventListener("focusin", apontar);
    t.addEventListener("keydown", function (e) {
      var passo = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0, b = [].slice.call(t.querySelectorAll("[data-c3]")), i = b.indexOf(document.activeElement);
      if (!passo || i < 0) return;
      e.preventDefault(); b[(i + passo + b.length) % b.length].focus();
    });
    return t;
  }

  function cartao() {
    var o = OPCOES.filter(function (x) { return x.k === atual; })[0], d = o.dado(), c = tela.querySelector(".c3-miolo");
    c.innerHTML = '<p class="c3-nome">' + esc(o.t) + "</p>" +
      '<p class="c3-num' + (d.n.length > 9 ? " texto" : "") + '">' + esc(d.n) + "</p>" +
      '<p class="c3-linha">' + esc(d.l) + "</p>" +
      '<p class="c3-quem">Para: ' + esc(o.q.charAt(0).toLowerCase() + o.q.slice(1)) + "</p>" +
      '<button type="button" class="c3-abrir">Abrir <span aria-hidden="true">→</span></button>';
    c.classList.remove("entra"); void c.offsetWidth; c.classList.add("entra");
  }
  function marcar() {
    [].forEach.call(tela.querySelectorAll("[data-c3]"), function (b) { b.setAttribute("aria-current", b.getAttribute("data-c3") === atual); });
  }
  function escolher(k) {
    if (!tela || k === atual) return;
    atual = k; marcar();
    var o = OPCOES.filter(function (x) { return x.k === k; })[0];
    if (o.buscar) o.buscar();
    cartao(); camera();
  }

  /* ---------- câmera e desenhos no mapa (só enquanto a capa está aberta) ---------- */
  var centro = [LON, LAT];
  function acharCentro() {
    try {
      var f = mapa.getSource("ctm").serialize().data.features.filter(function (x) { return x.properties.papel === "lote"; })[0];
      var cx = [180, -180], cy = [90, -90];
      (function ver(c) { if (typeof c[0] === "number") { cx = [Math.min(cx[0], c[0]), Math.max(cx[1], c[0])]; cy = [Math.min(cy[0], c[1]), Math.max(cy[1], c[1])]; } else c.forEach(ver); })(f.geometry.coordinates);
      centro = [(cx[0] + cx[1]) / 2, (cy[0] + cy[1]) / 2];
    } catch (e) { centro = [LON, LAT]; }
  }
  /* zoom em que `m` metros ocupam `px` pixels */
  function zoomPara(m, px) { return Math.log2(78271.5 * Math.cos(LAT * Math.PI / 180) * px / m); }
  function limpar() {
    marcas.forEach(function (x) { x.remove(); }); marcas = [];
    ["capa3-pontos", "capa3-linha"].forEach(function (id) { try { if (mapa.getLayer(id)) mapa.removeLayer(id); if (mapa.getSource(id)) mapa.removeSource(id); } catch (e) {} });
  }
  function marca(lonlat, classe, texto) {
    if (!window.maplibregl) return;
    var d = document.createElement("div"); d.className = classe; d.innerHTML = "<span>" + esc(texto) + "</span>";
    marcas.push(new window.maplibregl.Marker({ element: d, anchor: "bottom" }).setLngLat(lonlat).addTo(mapa));
  }
  function camada(id, geo, tipo, paint) {
    mapa.addSource(id, { type: "geojson", data: geo });
    mapa.addLayer({ id: id, type: tipo, source: id, paint: paint });
  }
  function desenhar() {
    limpar();
    var cor = html.getAttribute("data-tema") === "escuro" ? "#E0684E" : "#B0402C";
    marca(centro, "c3-alvo", "este lote");
    try {
      if (atual === "transporte" && destino) {
        camada("capa3-linha", { type: "Feature", geometry: { type: "LineString", coordinates: [centro, [destino.lon, destino.lat]] } }, "line",
          { "line-color": cor, "line-width": 2.5, "line-dasharray": [1.5, 2] });
        marca([destino.lon, destino.lat], "c3-alvo c3-outro-alvo", "Praça Sete");
      } else if (atual === "entorno" && lugares.length) {
        camada("capa3-pontos", { type: "FeatureCollection", features: lugares.map(function (p) { return { type: "Feature", geometry: { type: "Point", coordinates: p } }; }) },
          "circle", { "circle-radius": 5, "circle-color": cor, "circle-stroke-width": 1.5, "circle-stroke-color": "#FBF8F0" });
      }
    } catch (e) { /* estilo ainda chegando: o número no cartão já diz o essencial */ }
  }
  function camera(dur) {
    if (!mapa || !tela) return;
    var margem = { top: 0, bottom: 0, left: 0, right: 0 };
    if (window.innerWidth < 800) {       // no celular o lote fica no meio do pedaço de mapa que sobra entre o título e o cartão
      var t = tela.querySelector(".c3-titulo"), c0 = tela.querySelector(".c3-cartao");
      margem.top = t.offsetTop + t.offsetHeight; margem.bottom = Math.max(0, tela.clientHeight - c0.offsetTop);
    }
    var menor = Math.min(el.clientWidth, Math.max(180, el.clientHeight - margem.top - margem.bottom));
    var perto = Math.min(Math.max(16.2, Math.min(18, zoomPara(230, menor))), G.zoomCabe(mapa, menor, menor));
    var p = { lei: [perto, 55], estudar: [perto + .4, 62], transporte: [14.2, 35], entorno: [zoomPara(640, menor * .46), 30], levar: [perto + .5, 0], mercado: [14.1, 40] }[atual];
    if (atual === "transporte" && destino) p[0] = Math.max(12.4, Math.min(16, zoomPara(dist(LON, LAT, destino.lon, destino.lat), menor * .26)));
    var c = { center: centro, zoom: p[0], padding: margem, duration: dur == null ? 1700 : dur, essential: true };
    // a inclinação da chegada ao 3D é do mapa-3d.js: só mexemos nela depois que ele termina
    if (el.classList.contains("mapa-3d") && Date.now() - desde3d > 3500) c.pitch = window.innerWidth < 800 ? Math.min(p[1], 55) : p[1];
    try { mapa.setMinZoom(11); mapa.easeTo(c); desenhar(); } catch (e) {}
  }
  function pegarMapa() {
    if (!tela) return;
    var tem3d = el.classList.contains("mapa-3d");
    if (tem3d && !desde3d) { desde3d = Date.now(); setTimeout(function () { camera(); }, 3600); }
    if (!mapa && window.GabaritoMapa && !html.classList.contains("chegando")) {
      mapa = window.GabaritoMapa;
      guardado = { zoom: mapa.getZoom(), pitch: mapa.getPitch(), min: mapa.getMinZoom() };
      mapa.resize(); acharCentro(); camera(900);
      var inicial = atual;
      /* o contorno chega depois do mapa e o mapa.js ainda enquadra o dele: confere o nosso enquadramento */
      [2500, 5500].forEach(function (ms) { setTimeout(function () { if (tela && mapa && atual === inicial) { acharCentro(); camera(800); } }, ms); });
    }
  }

  function entrar() {
    if (tela) return;
    window.scrollTo(0, 0);
    var nav = document.querySelector("nav");
    if (nav) html.style.setProperty("--nav-h", nav.offsetHeight + "px");
    atual = OPCOES[0].k; mapa = null;
    tela = montarTela();
    html.classList.add("capa3-aberta");
    document.body.appendChild(tela);
    marcar(); cartao();
    pegarMapa();
    vigia = setInterval(pegarMapa, 250);
    // os números de fora chegam sem pressa, para já estarem prontos quando a pessoa apontar
    relogio = setTimeout(function () { OPCOES.forEach(function (o, i) { if (o.buscar) setTimeout(function () { if (tela) o.buscar(); }, i * 500); }); }, 2500);
  }
  function sair() {
    if (!tela) return;
    clearInterval(vigia); clearTimeout(relogio); clearTimeout(aquece);
    if (mapa) limpar();
    tela.remove(); tela = null;
    html.classList.remove("capa3-aberta");
    if (!mapa) return;
    try {
      mapa.stop();
      mapa.resize();                                        // a caixa do mapa já voltou ao tamanho da ficha
      window.dispatchEvent(new Event("resize"));            // mapa.js mede de novo as faixas cobertas
      var css = function (n) { return parseFloat(el.style.getPropertyValue(n)) || 0; };
      mapa.setMinZoom(guardado.min);
      mapa.jumpTo({ center: centro, zoom: guardado.zoom, pitch: el.classList.contains("mapa-3d") ? Math.max(guardado.pitch, window.innerWidth < 800 ? 50 : 55) : 0,
        padding: { top: css("--faixa-t"), bottom: css("--faixa-b"), left: 0, right: 0 } });
    } catch (e) {}
    mapa = null;
  }
  /* primeiro a capa sai e o mapa volta; só então o botão da aba, que mede a caixa do mapa para animar */
  function abrir(k) {
    var b = ficha.querySelector('.abas [data-aba="' + k + '"]');
    if (!b) return;
    sair();
    b.click();
  }

  function noInicio() { return (ficha.getAttribute("data-aba") || "inicio") === "inicio"; }
  var volta = 0;
  /* voltando de uma aba, o mapa ainda pode estar deslizando: a capa espera ele pousar */
  function voltar(desdeQuando) {
    clearTimeout(volta);
    if (!noInicio()) return;
    var m0 = window.GabaritoMapa;
    if (Date.now() - desdeQuando < 3000 && (window.gabTrocando || html.classList.contains("lado") || el.classList.contains("voando") || el.classList.contains("cheio") || (m0 && m0.isEasing && m0.isEasing())))
      volta = setTimeout(function () { voltar(desdeQuando); }, 80);
    else entrar();
  }
  new MutationObserver(function () {
    if (noInicio()) { if (!tela) { var t = Date.now(); clearTimeout(volta); volta = setTimeout(function () { voltar(t); }, 350); } }
    else { clearTimeout(volta); sair(); }
  }).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  var redim = 0;
  window.addEventListener("resize", function () {
    if (!tela) return;
    clearTimeout(redim); redim = setTimeout(function () { if (mapa) { mapa.resize(); camera(500); } }, 250);
  });
  document.addEventListener("gabarito-tema", function () { if (tela && mapa) setTimeout(desenhar, 60); });
  window.addEventListener("pageshow", function (e) { if (e.persisted && tela) camera(400); });

  if (noInicio() && !/^#(lei|estudar|transporte|entorno|levar|mercado)$/.test(location.hash)) entrar();
})();
