/* Entrada versão 4: o lote contado rolando a página. O mapa fica parado em tela cheia; cada passo da rolagem é uma opção,
   com um número grande, para quem serve e um botão. A câmera e o desenho no mapa mudam junto. A rolagem é de uma camada
   própria por cima do mapa, então a página da ficha não é mexida. Só vive enquanto .ficha[data-aba="inicio"]. */
(function () {
  "use strict";
  var ficha = document.querySelector("article.ficha"), el = document.getElementById("mapa-lote"), html = document.documentElement;
  if (!ficha || !el || !ficha.querySelector(".abas") || !window.GabEntrada) return;
  var G = window.GabEntrada;

  var LAT = parseFloat(el.dataset.lat), LON = parseFloat(el.dataset.lon);
  var meta = document.getElementById("ficha-meta");
  var BAIRRO = (meta && meta.dataset.bairro) || "", ZONA = (meta && meta.dataset.zona) || "";
  var NV = "Não verificado";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var rua = G.rua, numero = G.numero, area = G.areaTxt, testada = G.testada;

  var SOBRE = { lei: "o que pode construir", estudar: "m², sol e vento", transporte: "como se sai daqui", entorno: "o que tem a pé", levar: "arquivos do lote", mercado: "preços do bairro" };
  var OPCOES = [
    { k: "lei", q: "Quem vai comprar, projetar ou reformar", dado: G.lei },
    { k: "estudar", q: "Quem quer saber se o terreno serve", dado: G.estudar },
    { k: "transporte", q: "Quem vai morar ou trabalhar aqui", dado: function () { return dados.transporte || espera; }, buscar: buscarTransporte },
    { k: "entorno", q: "Famílias e quem vai morar no lugar", dado: function () { return dados.entorno || espera; }, buscar: buscarEntorno },
    { k: "levar", q: "Arquitetos e estudantes de arquitetura", dado: G.levar },
    { k: "mercado", q: "Quem compara bairros", dado: function () { return dados.mercado || espera; }, buscar: buscarMercado }
  ].filter(function (o) { o.c = G.nomes[o.k]; o.b = "Abrir " + o.c; o.t = o.c + ": " + SOBRE[o.k]; return o.c; });

  /* ---------- números que vêm de fora da ficha ---------- */
  var dados = {}, pedidos = {}, espera = { n: "…", l: "Buscando o número…" };
  function uma(k, fazer, falha) {
    if (!pedidos[k]) pedidos[k] = fazer().then(function (d) { dados[k] = d; }, function () { dados[k] = { n: "—", l: falha }; pedidos[k] = null; })
      .then(function () { if (tela) { preencher(k); if (atual === k) camera(); } });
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
  var tela = null, rolo = null, atual = "capa", mapa = null, guardado = null, marcas = [], relogio = 0, desde3d = 0, vigia = 0, quadro = 0;
  var PASSOS = [{ k: "capa", c: "O lote" }].concat(OPCOES);
  function opcao(k) { return OPCOES.filter(function (x) { return x.k === k; })[0]; }
  function minusc(s) { return s.charAt(0).toLocaleLowerCase("pt-BR") + s.slice(1); }

  function montarTela() {
    var t = document.createElement("div");
    t.className = "e4";
    var fatos = [["Zona", ZONA], ["Terreno", area], ["Frente", testada]].filter(function (f) { return f[1]; })
      .map(function (f) { return "<div><dt>" + f[0] + "</dt><dd>" + esc(f[1]) + "</dd></div>"; }).join("");
    var total = OPCOES.filter(function (o) { return o.k !== "mercado"; }).length;
    var passos = PASSOS.map(function (o, i) {
      var dentro;
      if (o.k === "capa") {
        dentro = '<p class="e4-olho">' + esc(BAIRRO ? BAIRRO + " · Belo Horizonte" : "Belo Horizonte") + "</p>" +
          '<h2 class="e4-rua' + (rua.length > 24 ? " longa" : "") + '">' + G.tituloHTML(rua, numero) + "</h2>" +
          "<dl>" + fatos + "</dl>" + G.avisoHTML() +
          '<p class="e4-linha">Role para baixo: cada passo mostra uma coisa que dá para saber sobre este lote.</p>' +
          '<button type="button" class="e4-botao" data-e4-ir="1"><span>Começar</span><span aria-hidden="true">↓</span></button>' +
          '<a class="e4-outro" href="/consulta">Buscar outro lote</a>';
      } else {
        dentro = '<p class="e4-olho">' + (o.k === "mercado" ? "À parte: o bairro" : i + " de " + total) + "</p>" +
          '<h2 class="e4-nome">' + esc(o.t) + "</h2>" +
          '<p class="e4-num"></p><p class="e4-linha"></p>' + (o.k === "lei" || o.k === "estudar" ? G.avisoHTML() : "") +
          '<p class="e4-quem">Para ' + esc(minusc(o.q)) + ".</p>" +
          '<button type="button" class="e4-botao" data-e4-abrir="' + o.k + '"><span>' + esc(o.b) + '</span><span aria-hidden="true">→</span></button>';
      }
      return '<section class="e4-passo" data-e4="' + o.k + '" aria-label="' + esc(o.c) + '"><div class="e4-cartao">' + dentro + "</div></section>";
    }).join("");
    var pontos = PASSOS.map(function (o, i) {
      return '<li' + (o.k === "mercado" ? ' class="e4-aparte"' : "") + '><button type="button" data-e4-ir="' + i + '"><span>' + esc(o.c) + "</span><i></i></button></li>";
    }).join("");
    t.innerHTML = '<div class="e4-rolo" tabindex="0" aria-label="O que dá para saber sobre este lote. Role para passar.">' + passos + "</div>" +
      '<div class="e4-pontos" role="navigation" aria-label="Ir para um passo"><ol>' + pontos + "</ol></div>";
    t.addEventListener("click", function (e) {
      var ir1 = e.target.closest("[data-e4-ir]"), ab = e.target.closest("[data-e4-abrir]");
      if (ir1) ir(+ir1.getAttribute("data-e4-ir"), true);
      else if (ab) abrir(ab.getAttribute("data-e4-abrir"));
    });
    return t;
  }
  function ir(i, suave) {
    if (rolo) rolo.scrollTo({ top: i * rolo.clientHeight, behavior: suave ? "smooth" : "instant" });
  }
  function preencher(k) {
    var o = opcao(k), s = tela && tela.querySelector('[data-e4="' + k + '"]');
    if (!o || !s) return;
    var d = o.dado(), n = s.querySelector(".e4-num");
    n.textContent = d.n; n.classList.toggle("texto", d.n.length > 9);
    s.querySelector(".e4-linha").textContent = d.l;
  }
  function marcar() {
    [].forEach.call(tela.querySelectorAll(".e4-passo"), function (s) { s.classList.toggle("ativo", s.getAttribute("data-e4") === atual); });
    [].forEach.call(tela.querySelectorAll(".e4-pontos button"), function (b, i) {
      if (PASSOS[i].k === atual) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    });
  }
  function rolou() {
    cancelAnimationFrame(quadro);
    quadro = requestAnimationFrame(function () {
      if (!rolo || !rolo.clientHeight) return;
      var o = PASSOS[Math.max(0, Math.min(PASSOS.length - 1, Math.round(rolo.scrollTop / rolo.clientHeight)))];
      if (o.k === atual) return;
      atual = o.k; marcar();
      if (o.buscar) o.buscar();
      camera();
    });
  }

  /* ---------- câmera e desenhos no mapa (só enquanto esta entrada está aberta) ---------- */
  var centro = [LON, LAT], contorno = null;
  function acharCentro() {
    try {
      var f = mapa.getSource("ctm").serialize().data.features.filter(function (x) { return x.properties.papel === "lote"; })[0];
      var cx = [180, -180], cy = [90, -90];
      (function ver(c) { if (typeof c[0] === "number") { cx = [Math.min(cx[0], c[0]), Math.max(cx[1], c[0])]; cy = [Math.min(cy[0], c[1]), Math.max(cy[1], c[1])]; } else c.forEach(ver); })(f.geometry.coordinates);
      centro = [(cx[0] + cx[1]) / 2, (cy[0] + cy[1]) / 2]; contorno = f.geometry;
    } catch (e) { centro = [LON, LAT]; contorno = null; }
  }
  /* zoom em que `m` metros ocupam `px` pixels */
  function zoomPara(m, px) { return Math.log2(78271.5 * Math.cos(LAT * Math.PI / 180) * px / m); }
  /* ponto a `m` metros do lote, no rumo `az` (graus a partir do norte) */
  function ponto(az, m) {
    var r = az * Math.PI / 180;
    return [centro[0] + m * Math.sin(r) / (111320 * Math.cos(LAT * Math.PI / 180)), centro[1] + m * Math.cos(r) / 110540];
  }
  var IDS = ["e4-area", "e4-linha", "e4-pontos"];
  function limpar() {
    marcas.forEach(function (x) { x.remove(); }); marcas = [];
    IDS.forEach(function (id) { try { if (mapa.getLayer(id)) mapa.removeLayer(id); if (mapa.getSource(id)) mapa.removeSource(id); } catch (e) {} });
  }
  function marca(lonlat, classe, texto, ancora) {
    if (!window.maplibregl) return;
    var d = document.createElement("div"); d.className = classe; d.innerHTML = "<span>" + esc(texto) + "</span>";
    marcas.push(new window.maplibregl.Marker({ element: d, anchor: ancora || "bottom" }).setLngLat(lonlat).addTo(mapa));
  }
  function camada(id, geo, tipo, paint) {
    mapa.addSource(id, { type: "geojson", data: geo });
    mapa.addLayer({ id: id, type: tipo, source: id, paint: paint });
  }
  function linha(c) { return { type: "Feature", geometry: { type: "LineString", coordinates: c } }; }
  function desenhar() {
    if (!mapa) return;
    limpar();
    var cor = html.getAttribute("data-tema") === "escuro" ? "#E0684E" : "#B0402C";
    var rotulo = { capa: "este lote", lei: ZONA || "este lote", estudar: "este lote", transporte: "este lote", entorno: "este lote", levar: area || "este lote", mercado: BAIRRO || "este lote" }[atual];
    marca(centro, "e4-alvo", rotulo);
    try {
      if (contorno && (atual === "lei" || atual === "levar" || atual === "capa")) {
        var traco = { "line-color": cor, "line-width": atual === "capa" ? 3 : 4.5 };
        if (atual === "levar") traco["line-dasharray"] = [2, 1.2];
        camada("e4-linha", { type: "Feature", geometry: contorno }, "line", traco);
      }
      if (atual === "estudar") {
        // caminho do sol em junho nesta latitude: nasce a 65° do norte, passa pelo norte, se põe a 295°
        var arco = [];
        for (var a = 65; a >= -65; a -= 5) arco.push(ponto(a, 55));
        camada("e4-linha", linha(arco), "line", { "line-color": "#E3A21A", "line-width": 4, "line-dasharray": [1.5, 1] });
        marca(ponto(65, 55), "e4-sol", "sol nasce", "center");
        marca(ponto(-65, 55), "e4-sol", "sol se põe", "center");
        marca(ponto(0, 55), "e4-sol", "norte, junho", "center");
      } else if (atual === "transporte" && destino) {
        camada("e4-linha", linha([centro, [destino.lon, destino.lat]]), "line", { "line-color": cor, "line-width": 3, "line-dasharray": [1.5, 2] });
        marca([destino.lon, destino.lat], "e4-alvo e4-praca", "Praça Sete");
      } else if (atual === "entorno" && lugares.length) {
        var aro = [];
        for (var g = 0; g <= 360; g += 6) aro.push(ponto(g, 640));          // 10 min a pé, descontadas as voltas das ruas
        camada("e4-area", linha(aro), "line", { "line-color": cor, "line-width": 2, "line-dasharray": [2, 2] });
        camada("e4-pontos", { type: "FeatureCollection", features: lugares.map(function (p) { return { type: "Feature", geometry: { type: "Point", coordinates: p } }; }) },
          "circle", { "circle-radius": 4.5, "circle-color": cor, "circle-stroke-width": 1.5, "circle-stroke-color": "#FBF8F0" });
        marca(ponto(0, 640), "e4-sol e4-aro", "10 min a pé", "center");
      }
    } catch (e) { /* estilo ainda chegando: o número no cartão já diz o essencial */ }
  }
  function camera(dur) {
    if (!mapa || !tela) return;
    var card = tela.querySelector('[data-e4="' + atual + '"] .e4-cartao'), W = tela.clientWidth, H = tela.clientHeight;
    var margem = { top: 0, bottom: 0, left: 0, right: 0 };
    if (window.innerWidth < 800) { margem.top = 46; margem.bottom = card.offsetHeight + 12; }   // o lote fica no pedaço de mapa acima do cartão
    else margem.left = card.offsetLeft + card.offsetWidth;                                      // ou à direita dele
    var menor = Math.max(180, Math.min(W - margem.left, H - margem.top - margem.bottom));
    var cabe = G.zoomCabe(mapa, menor, menor), perto = Math.min(Math.max(16.2, Math.min(18, zoomPara(230, menor))), cabe);
    var p = { capa: [perto - .7, 45, -20], lei: [perto + .2, 55, 0], estudar: [Math.min(cabe, zoomPara(170, menor)), 50, 0], transporte: [14.2, 35, 0],
      entorno: [zoomPara(1450, menor), 20, 0], levar: [perto + .6, 0, 0], mercado: [13.6, 40, 25] }[atual];
    if (atual === "transporte" && destino) p[0] = Math.max(12.4, Math.min(16, zoomPara(dist(LON, LAT, destino.lon, destino.lat), menor * .36)));
    var c = { center: centro, zoom: p[0], bearing: p[2], padding: margem, duration: dur == null ? 1600 : dur, essential: true };
    // a inclinação da chegada ao 3D é do mapa-3d.js: só mexemos nela depois que ele termina
    if (el.classList.contains("mapa-3d") && Date.now() - desde3d > 3500) c.pitch = window.innerWidth < 800 ? Math.min(p[1], 55) : p[1];
    try { mapa.setMinZoom(11); mapa.stop(); desenhar(); mapa.easeTo(c); } catch (e) {}
  }
  function pegarMapa() {
    if (!tela) return;
    if (el.classList.contains("mapa-3d") && !desde3d) { desde3d = Date.now(); setTimeout(function () { camera(); }, 3600); }
    if (!mapa && window.GabaritoMapa && !html.classList.contains("chegando")) {
      mapa = window.GabaritoMapa;
      guardado = { zoom: mapa.getZoom(), pitch: mapa.getPitch(), bearing: mapa.getBearing(), min: mapa.getMinZoom() };
      mapa.resize(); acharCentro(); camera(900);
      var inicial = atual;
      /* o contorno chega depois do mapa e o mapa.js ainda enquadra o dele: confere o nosso enquadramento */
      [2500, 5500].forEach(function (ms) { setTimeout(function () { if (tela && mapa && atual === inicial) { acharCentro(); camera(800); } }, ms); });
      setTimeout(aquecer, 1500);
    }
  }

  /* os passos que afastam (transporte, por perto, mercado) mostravam o mapa vazio enquanto as ruas chegavam: os pedaços
     em volta do lote, nesses zooms, vão para o cache do navegador antes de a pessoa rolar até lá */
  var aquecido = false;
  function aquecer() {
    var rede = navigator.connection;
    if (aquecido || !mapa || (rede && rede.saveData)) return;
    var ids = Object.keys(mapa.getStyle().sources), url = "";
    ids.forEach(function (id) { var t = (mapa.getSource(id) || {}).tiles; if (!url && t && /openfreemap\.org\/planet/.test(t[0])) url = t[0]; });
    if (!url) return;
    aquecido = true;
    [13, 14].forEach(function (z) {
      var n = Math.pow(2, z), r = LAT * Math.PI / 180;
      var x = Math.floor((LON + 180) / 360 * n), y = Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n);
      for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++)
        fetch(url.replace("{z}", z).replace("{x}", x + i).replace("{y}", y + j)).catch(function () {});
    });
  }

  var parado = "capa";   // passo em que a pessoa estava, para voltar a ele
  function entrar() {
    if (tela) return;
    window.scrollTo(0, 0);
    var nav = document.querySelector("nav");
    if (nav) html.style.setProperty("--nav-h", nav.offsetHeight + "px");
    atual = parado; mapa = null;
    tela = montarTela();
    html.classList.add("e4-aberta");
    document.body.appendChild(tela);
    rolo = tela.querySelector(".e4-rolo");
    OPCOES.forEach(function (o) { preencher(o.k); });
    marcar();
    ir(PASSOS.map(function (o) { return o.k; }).indexOf(atual), false);
    rolo.addEventListener("scroll", rolou, { passive: true });
    rolo.focus({ preventScroll: true });
    pegarMapa();
    vigia = setInterval(pegarMapa, 250);
    // os números de fora chegam sem pressa, para já estarem prontos quando a pessoa rolar
    relogio = setTimeout(function () { OPCOES.forEach(function (o, i) { if (o.buscar) setTimeout(function () { if (tela) o.buscar(); }, i * 300); }); }, 1200);
  }
  function sair() {
    if (!tela) return;
    clearInterval(vigia); clearTimeout(relogio); cancelAnimationFrame(quadro);
    parado = atual;
    if (mapa) limpar();
    tela.remove(); tela = null; rolo = null;
    html.classList.remove("e4-aberta");
    if (!mapa) return;
    try {
      mapa.stop();
      mapa.resize();                                        // a caixa do mapa já voltou ao tamanho da ficha
      window.dispatchEvent(new Event("resize"));            // mapa.js mede de novo as faixas cobertas
      var css = function (n) { return parseFloat(el.style.getPropertyValue(n)) || 0; };
      mapa.setMinZoom(guardado.min);
      mapa.jumpTo({ center: centro, zoom: guardado.zoom, bearing: guardado.bearing, pitch: el.classList.contains("mapa-3d") ? Math.max(guardado.pitch, window.innerWidth < 800 ? 50 : 55) : 0,
        padding: { top: css("--faixa-t"), bottom: css("--faixa-b"), left: 0, right: 0 } });
    } catch (e) {}
    mapa = null;
  }
  /* primeiro a entrada sai e o mapa volta; só então o botão da aba, que mede a caixa do mapa para animar */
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
    var i = PASSOS.map(function (o) { return o.k; }).indexOf(atual);
    clearTimeout(redim); redim = setTimeout(function () { ir(i, false); if (mapa) { mapa.resize(); camera(500); } }, 250);
  });
  document.addEventListener("gabarito-tema", function () { if (tela && mapa) setTimeout(desenhar, 60); });
  window.addEventListener("pageshow", function (e) { if (e.persisted && tela) camera(400); });

  if (noInicio() && !/^#(lei|estudar|transporte|entorno|levar|mercado)$/.test(location.hash)) entrar();
})();
