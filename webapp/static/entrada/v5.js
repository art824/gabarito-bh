/* Entrada versão 5: rolagem. 1ª tela = só o mapa com o lote e o nome; rolando, o mapa sobe mais devagar e some,
   e aparece uma galeria de prévias grandes (uma por caminho), cada uma desenhada com dado deste lote.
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

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var br = G.br, rua = G.rua, numero = G.numero, area = G.area, testada = G.testada;

  /* ---------- geometria do lote (a mesma fonte que o mapa desenha) ---------- */
  var mapa = null, centro = [LON, LAT], lote = [], vizinhos = [];
  function aneis(g) { return !g ? [] : g.type === "Polygon" ? g.coordinates : g.type === "MultiPolygon" ? [].concat.apply([], g.coordinates) : []; }
  function metrosDe(p) { return [(p[0] - centro[0]) * 111320 * Math.cos(LAT * Math.PI / 180), -(p[1] - centro[1]) * 110540]; }
  function lerGeo() {
    try {
      var fs = mapa.getSource("ctm").serialize().data.features;
      var meu = fs.filter(function (x) { return x.properties.papel === "lote"; })[0];
      if (!meu) return false;
      var pts = [].concat.apply([], aneis(meu.geometry)), xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; });
      centro = [(Math.min.apply(0, xs) + Math.max.apply(0, xs)) / 2, (Math.min.apply(0, ys) + Math.max.apply(0, ys)) / 2];
      lote = aneis(meu.geometry).map(function (a) { return a.map(metrosDe); });
      vizinhos = [];
      fs.forEach(function (x) { if (x !== meu) aneis(x.geometry).forEach(function (a) { vizinhos.push(a.map(metrosDe)); }); });
      return true;
    } catch (e) { return false; }
  }
  function caminho(a, k, cx, cy) { return "M" + a.map(function (p) { return (cx + p[0] * k).toFixed(1) + " " + (cy + p[1] * k).toFixed(1); }).join("L") + "Z"; }
  /* escala para o lote ocupar no máximo w x h */
  function escala(w, h) {
    var x = 1, y = 1;
    lote.forEach(function (a) { a.forEach(function (p) { x = Math.max(x, Math.abs(p[0])); y = Math.max(y, Math.abs(p[1])); }); });
    return Math.min(w / (2 * x), h / (2 * y));
  }
  function desenhoLote(k, cx, cy, classe) {
    return lote.map(function (a) { return '<path class="' + classe + '" d="' + caminho(a, k, cx, cy) + '"/>'; }).join("");
  }
  function viz(k, cx, cy) { return vizinhos.map(function (a) { return '<path class="v5-viz" d="' + caminho(a, k, cx, cy) + '"/>'; }).join(""); }
  function svg(conteudo, rotulo) { return '<svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + esc(rotulo) + '">' + conteudo + "</svg>"; }
  function txt(x, y, s, classe, ancora) { return '<text x="' + x + '" y="' + y + '" class="' + (classe || "") + '" text-anchor="' + (ancora || "start") + '">' + esc(s) + "</text>"; }
  function esperando(s) { return svg(txt(200, 114, s, "v5-fraco", "middle"), s); }

  /* ---------- um desenho por caminho ---------- */
  function vLei() {
    var linhas = [["Terreno", area], ["Sem pagar (teórico)", G.basico], ["Máximo, pago (teórico)", G.maximo]].filter(function (l) { return l[1]; });
    if (!linhas.length) return esperando("Sem área ou potencial na ficha");
    var maior = Math.max.apply(0, linhas.map(function (l) { return l[1]; }));
    return svg(linhas.map(function (l, i) {
      var y = 26 + i * 66, w = Math.max(4, 380 * l[1] / maior);
      return txt(10, y, l[0], "v5-rot") + txt(390, y, br(l[1]) + " m²", "v5-val", "end") +
        '<rect class="v5-barra b' + i + '" x="10" y="' + (y + 10) + '" width="' + w.toFixed(1) + '" height="30"/>';
    }).join(""), "Área do terreno comparada ao potencial construtivo");
  }
  /* posição do sol (azimute a partir do norte, altura) para a declinação d, na hora solar h */
  function sol(d, h) {
    var r = Math.PI / 180, f = LAT * r, D = d * r, H = (h - 12) * 15 * r;
    var alt = Math.asin(Math.sin(f) * Math.sin(D) + Math.cos(f) * Math.cos(D) * Math.cos(H));
    var az = Math.atan2(-Math.cos(D) * Math.sin(H), Math.sin(D) * Math.cos(f) - Math.cos(D) * Math.sin(f) * Math.cos(H));
    return { alt: alt / r, az: az };
  }
  function vSol() {
    var cx = 200, cy = 110, R = 92;
    var s = '<circle class="v5-anel" cx="200" cy="110" r="92"/><circle class="v5-anel" cx="200" cy="110" r="46"/>' +
      txt(200, 13, "N", "v5-val", "middle") + txt(200, 218, "S", "v5-rot", "middle") + txt(302, 115, "L", "v5-rot") + txt(98, 115, "O", "v5-rot", "end");
    [[-23.44, "dez", "s-verao"], [23.44, "jun", "s-inverno"]].forEach(function (e) {
      var pts = [], meio;
      for (var h = 4; h <= 20; h += .25) {
        var p = sol(e[0], h); if (p.alt < 0) continue;
        var r = R * (90 - p.alt) / 90, q = [cx + r * Math.sin(p.az), cy - r * Math.cos(p.az)];
        pts.push(q[0].toFixed(1) + " " + q[1].toFixed(1)); if (h === 12) meio = q;
      }
      var fim = pts[0].split(" ");
      s += '<path class="v5-sol ' + e[2] + '" pathLength="1" d="M' + pts.join("L") + '"/>' +
        '<circle class="v5-bola ' + e[2] + '" cx="' + meio[0].toFixed(1) + '" cy="' + meio[1].toFixed(1) + '" r="6"/>' +
        txt(+fim[0] + 8, +fim[1] + 4, e[1], "v5-rot");
    });
    if (lote.length) s += desenhoLote(escala(56, 56), cx, cy, "v5-lote");
    s += txt(6, 20, "meio-dia:", "v5-rot") + txt(6, 37, "jun " + br(sol(23.44, 12).alt) + "°", "v5-val") + txt(6, 54, "dez " + br(sol(-23.44, 12).alt) + "°", "v5-val");
    return svg(s, "Caminho do sol sobre o lote em junho e em dezembro, visto de cima");
  }
  var tr = null, trErro = false;
  function vTransporte() {
    if (!tr) return esperando(trErro ? "Não deu para calcular agora" : "Calculando os tempos…");
    var l = tr.destinos.slice(0, 5), maior = Math.max.apply(0, l.map(function (d) { return d.min; }));
    return svg('<line class="v5-anel" x1="14" y1="14" x2="14" y2="206"/>' + l.map(function (d, i) {
      var y = 24 + i * 42, x = 14 + 376 * d.min / maior;
      return txt(26, y - 4, d.n.replace(" (Praça Sete)", " · Praça Sete"), "v5-rot") + txt(390, y - 4, d.min + (d.ape ? " min a pé" : " min"), "v5-val", "end") +
        '<line class="v5-linha" pathLength="1" x1="14" y1="' + (y + 8) + '" x2="' + x.toFixed(1) + '" y2="' + (y + 8) + '"/>' +
        '<circle class="v5-ponto" cx="' + x.toFixed(1) + '" cy="' + (y + 8) + '" r="6"/>';
    }).join(""), "Minutos de transporte até alguns destinos");
  }
  var poi = null, poiErro = false;
  var CATS = { escola: "escolas", saude: "saúde", praca: "praças", cultura: "cultura", esporte: "esporte", social: "social", mercado: "mercados" };
  function vEntorno() {
    if (!poi) return esperando(poiErro ? "Não deu para contar agora" : "Contando os lugares…");
    var cx = 112, cy = 110, R = 104, max = 800 / 1.25;      // 10 min a pé = 640 m em linha reta
    var k = R / max, s = '<circle class="v5-anel" cx="112" cy="110" r="104"/><circle class="v5-anel" cx="112" cy="110" r="52"/>';
    s += poi.pontos.map(function (p) { var q = metrosDe(p.ll); return '<circle class="v5-poi c-' + p.cat + '" cx="' + (cx + q[0] * k).toFixed(1) + '" cy="' + (cy + q[1] * k).toFixed(1) + '" r="4"/>'; }).join("");
    s += '<rect class="v5-alvo" x="106" y="104" width="12" height="12"/>';
    Object.keys(poi.cont).sort(function (a, b) { return poi.cont[b] - poi.cont[a]; }).forEach(function (c, i) {
      var y = 26 + i * 28;
      s += '<circle class="v5-poi c-' + c + '" cx="244" cy="' + (y - 4) + '" r="6"/>' + txt(258, y, CATS[c] || c, "v5-rot") + txt(394, y, poi.cont[c], "v5-val", "end");
    });
    return svg(s, "Lugares a até 10 minutos a pé, nas posições reais em volta do lote");
  }
  function vBaixar() {
    var s = '<defs><pattern id="v5-grade" width="20" height="20" patternUnits="userSpaceOnUse"><path class="v5-grade" d="M20 0H0V20"/></pattern></defs><rect class="v5-folha" width="400" height="220"/><rect width="400" height="220" fill="url(#v5-grade)"/>';
    if (!lote.length) return svg(s + txt(200, 114, "Desenhando o lote…", "v5-cad-t", "middle"), "Lote");
    var k = escala(200, 150);
    s += viz(k, 200, 110) + desenhoLote(k, 200, 110, "v5-cad");
    lote[0].slice(0, -1).forEach(function (p) { s += '<rect class="v5-no" x="' + (200 + p[0] * k - 3).toFixed(1) + '" y="' + (110 + p[1] * k - 3).toFixed(1) + '" width="6" height="6"/>'; });
    s += txt(12, 210, "LOTE" + (area ? " · " + br(area) + " m²" : "") + (testada ? " · FRENTE " + testada.toUpperCase() : ""), "v5-cad-t") + txt(388, 22, "N ↑", "v5-cad-t", "end");
    return svg(s, "Desenho do contorno do lote como sai no arquivo CAD");
  }
  var mk = null, mkErro = false;
  function vMercado() {
    if (!mk) return esperando(mkErro ? "Não deu para buscar agora" : "Buscando as compras do bairro…");
    if (!mk.anos.length) return esperando("Poucas compras para um número confiável");
    var maior = Math.max.apply(0, mk.anos.map(function (a) { return a.v; }));
    return svg(mk.anos.map(function (a, i) {
      var w = 400 / mk.anos.length, x = i * w + w * .18, h = 140 * a.v / maior;
      return '<rect class="v5-barra b' + (i === mk.anos.length - 1 ? 2 : 0) + ' alto" x="' + x.toFixed(1) + '" y="' + (182 - h).toFixed(1) + '" width="' + (w * .64).toFixed(1) + '" height="' + h.toFixed(1) + '"/>' +
        txt(x + w * .32, 174 - h, "R$ " + br(a.v), "v5-val", "middle") + txt(x + w * .32, 200, a.a, "v5-rot", "middle") + txt(x + w * .32, 215, br(a.n) + " compras", "v5-fraco", "middle");
    }).join(""), "Mediana do valor por metro quadrado no bairro, por ano");
  }

  /* ---------- as prévias ---------- */
  var CARTOES = [
    { k: "lei", q: "Quem vai comprar, projetar ou reformar", v: vLei,
      n: function () { var d = G.lei(); return [d.n, d.s]; },
      l: "O que dá para construir aqui, com coeficientes, afastamentos, proteções e a fonte de cada um." },
    { k: "estudar", q: "Quem quer saber se o terreno serve", v: vSol,
      n: function () { var d = G.estudar(); return [d.n, d.s]; },
      l: "Os estudos testam quantos m² e andares cabem de fato, onde bate sol ao longo do ano e de onde vem o vento." },
    { k: "transporte", q: "Quem vai morar ou trabalhar aqui", v: vTransporte,
      n: function () { return tr && tr.praca ? [tr.praca.min + " min", tr.comoPraca] : [trErro ? "—" : "…", "até o Centro"]; },
      l: "Horário programado, com caminhada e espera. Não conta trânsito." },
    { k: "entorno", q: "Famílias e quem vai morar no lugar", v: vEntorno,
      n: function () { return poi ? [String(poi.pontos.length), "lugares a até 10 min a pé"] : [poiErro ? "—" : "…", "lugares a pé"]; },
      l: "Escolas, saúde, praças, mercados e obras, no mapa." },
    { k: "levar", q: "Arquitetos e estudantes de arquitetura", v: vBaixar,
      n: function () { var d = G.levar(); return [d.n, d.s]; },
      l: G.levar().l },
    { k: "mercado", q: "Quem compara bairros", v: vMercado,
      n: function () { return mk && mk.mediana ? ["R$ " + br(mk.mediana), "por m² " + mk.tipo + ", mediana de " + br(mk.n) + " compras"] : [mk ? NV : mkErro ? "—" : "…", "valor por m² " + (BAIRRO ? "em " + BAIRRO : "no bairro")]; },
      l: "Valor que a Prefeitura considerou no ITBI. É do bairro, não é o preço deste lote." }
  ].filter(function (o) { o.t = G.nomes[o.k]; return o.t; });

  var pedido = {};
  function uma(k, fazer, falha) {
    if (pedido[k]) return;
    pedido[k] = fazer().then(function () { pintar(k); }, function () { falha(); pintar(k); pedido[k] = null; });
  }
  function buscar(k) {
    if (k === "transporte") uma(k, function () {
      return G.transporte().then(function (T) { if (!T.destinos.length) throw new Error("sem caminho"); tr = T; });
    }, function () { trErro = true; });
    if (k === "entorno") uma(k, function () { return G.entorno().then(function (E) { poi = E; }); }, function () { poiErro = true; });
    if (k === "mercado") uma(k, function () { return G.mercado().then(function (M) { mk = M; }); }, function () { mkErro = true; });
  }
  /* o que o gráfico do bairro não mostra: os três tipos de imóvel lado a lado */
  function tiposMercado() {
    if (!mk) return "";
    var nomes = { terreno: "Terreno", apartamento: "Apartamento", casa: "Casa" };
    return '<span class="v5-tipos">' + mk.tipos.map(function (t) {
      return "<span><span>" + nomes[t.k] + "</span><b>" + (t.mediana ? "R$ " + br(t.mediana) + "/m²" : NV) + "</b><small>" + (t.n ? br(t.n) + " compras" : "") + "</small></span>";
    }).join("") + "</span>";
  }

  /* ---------- tela ---------- */
  var tela = null, guardado = null, vigia = 0, desde3d = 0, rolado = 0, olho = null, quadro = 0, geoN = -1;

  function cartaoHTML(o) {
    var mercado = o.k === "mercado";
    return (mercado ? '<p class="v5-aparte">À parte: o bairro, não o lote</p>' : "") +
      '<button type="button" class="v5-card" data-v5="' + o.k + '"><span class="v5-desenho"></span><span class="v5-texto">' +
      '<span class="v5-nome">' + esc(o.t) + '</span><span class="v5-num"></span><span class="v5-desc">' + esc(o.l) + "</span>" + (mercado ? '<span class="v5-extra"></span>' : o.k === "lei" || o.k === "estudar" ? G.avisoHTML().replace(/<p /, "<span ").replace(/<\/p>$/, "</span>") : "") +
      '<span class="v5-pe"><span>Para: ' + esc(o.q.charAt(0).toLowerCase() + o.q.slice(1)) + '</span><b aria-hidden="true">Abrir →</b></span></span></button>';
  }
  function pintar(k) {
    if (!tela) return;
    CARTOES.forEach(function (o) {
      if (k && o.k !== k) return;
      var c = tela.querySelector('[data-v5="' + o.k + '"]'), n = o.n();
      c.querySelector(".v5-desenho").innerHTML = o.v();
      var alvo = c.querySelector(".v5-num");
      alvo.innerHTML = "<strong>" + esc(n[0]) + "</strong> <small>" + esc(n[1]) + "</small>";
      if (o.k === "mercado") c.querySelector(".v5-extra").innerHTML = tiposMercado();
    });
  }
  function montarTela() {
    var t = document.createElement("section");
    t.className = "capa5"; t.tabIndex = -1; t.setAttribute("aria-label", "Seu lote e o que dá para ver sobre ele");
    var fatos = [["Zona", ZONA], ["Terreno", G.areaTxt], ["Frente", testada]].filter(function (f) { return f[1]; })
      .map(function (f) { return "<div><dt>" + f[0] + "</dt><dd>" + esc(f[1]) + "</dd></div>"; }).join("");
    t.innerHTML = '<div class="v5-capa"><header class="v5-titulo"><p class="v5-sobre">' + esc(BAIRRO ? BAIRRO + " · Belo Horizonte" : "Belo Horizonte") + "</p>" +
      '<h2 class="' + (rua.length > 26 ? "longa" : "") + '">' + G.tituloHTML(rua, numero) + "</h2><dl>" + fatos + "</dl>" + G.avisoHTML() + "</header>" +
      '<button type="button" class="v5-cue">Role para ver<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" stroke-width="2.5"/></svg></button></div>' +
      '<div class="v5-galeria"><div class="v5-dentro"><h3>O que você quer ver deste lote?</h3><div class="v5-grid">' + CARTOES.map(cartaoHTML).join("") + "</div>" +
      '<a class="v5-outro" href="/consulta">Buscar outro lote</a></div></div>';
    t.addEventListener("click", function (e) {
      var c = e.target.closest("[data-v5]");
      if (c) return abrir(c.getAttribute("data-v5"));
      if (e.target.closest(".v5-cue")) t.scrollTo({ top: t.querySelector(".v5-galeria").offsetTop, behavior: "smooth" });
    });
    t.addEventListener("scroll", function () { if (!quadro) quadro = requestAnimationFrame(paralaxe); }, { passive: true });
    return t;
  }
  function paralaxe() {
    quadro = 0;
    if (!tela) return;
    var y = tela.scrollTop, p = Math.min(1, y / (tela.clientHeight || 1));
    el.style.transform = "translate3d(0," + (-y * .35).toFixed(1) + "px,0) scale(" + (1 + p * .08).toFixed(3) + ")";
    el.style.opacity = (1 - p * .85).toFixed(2);
    tela.querySelector(".v5-capa").style.opacity = Math.max(0, 1 - p * 1.5).toFixed(2);
  }

  /* ---------- mapa: o lote no meio, inteiro ---------- */
  function camera(dur) {
    if (!mapa || !tela) return;
    var t = tela.querySelector(".v5-titulo"), celular = window.innerWidth < 800;
    var margem = { top: celular ? t.offsetHeight + 10 : 0, bottom: celular ? 90 : 0, left: 0, right: 0 };
    var menor = Math.min(el.clientWidth, Math.max(180, el.clientHeight - margem.top - margem.bottom));
    var z = Math.log2(78271.5 * Math.cos(LAT * Math.PI / 180) * menor / 220);
    var cabe = G.zoomCabe(mapa, menor, menor);
    var c = { center: centro, zoom: Math.min(cabe, Math.max(16.2, Math.min(18.2, z))), padding: margem, duration: dur, essential: true };
    if (el.classList.contains("mapa-3d") && Date.now() - desde3d > 3500) c.pitch = celular ? 50 : 55;
    try { if (cabe < 16) mapa.setMinZoom(11); mapa.easeTo(c); } catch (e) {}
  }
  function pegarMapa() {
    if (!tela) return;
    if (el.classList.contains("mapa-3d") && !desde3d) { desde3d = Date.now(); setTimeout(function () { camera(1500); }, 3600); }
    if (!mapa && window.GabaritoMapa && !html.classList.contains("chegando")) {
      var mm = window.GabaritoMapa;
      mapa = mm;
      guardado = { zoom: mapa.getZoom(), pitch: mapa.getPitch(), min: mapa.getMinZoom() };
      mapa.resize(); lerGeo(); camera(900);
      [2500, 5500].forEach(function (ms) { setTimeout(function () { if (tela && mapa && tela.scrollTop < 2) camera(800); }, ms); });   // o mapa.js enquadra o dele depois
    }
    // o contorno e os vizinhos chegam depois do mapa: redesenha quando mudarem
    if (mapa && lerGeo() && vizinhos.length !== geoN) {
      var primeira = geoN < 0; geoN = vizinhos.length;
      ["estudar", "levar", "entorno"].forEach(function (k) { if (CARTOES.some(function (o) { return o.k === k; })) pintar(k); });
      if (primeira) camera(900);
    }
  }

  function entrar() {
    if (tela) return;
    window.scrollTo(0, 0);
    var nav = document.querySelector("nav");
    if (nav) html.style.setProperty("--nav-h", nav.offsetHeight + "px");
    mapa = null; geoN = -1;
    tela = montarTela();
    html.classList.add("capa5-aberta");
    document.body.appendChild(tela);
    pintar();
    tela.scrollTop = rolado; paralaxe();       // voltando de uma aba, volta ao mesmo ponto da galeria
    tela.focus({ preventScroll: true });
    pegarMapa();
    vigia = setInterval(pegarMapa, 400);
    // os dados de fora só são pedidos quando a prévia chega perto da tela
    olho = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add("visto"); buscar(e.target.getAttribute("data-v5")); olho.unobserve(e.target);
      });
    }, { root: tela, rootMargin: "0px 0px -40px 0px" });
    [].forEach.call(tela.querySelectorAll("[data-v5]"), function (c) { olho.observe(c); });
  }
  function sair() {
    if (!tela) return;
    clearInterval(vigia); if (olho) olho.disconnect();
    rolado = tela.scrollTop;
    tela.remove(); tela = null;
    html.classList.remove("capa5-aberta");
    el.style.transform = ""; el.style.opacity = "";
    if (!mapa) return;
    try {
      mapa.stop(); mapa.resize();
      window.dispatchEvent(new Event("resize"));
      var css = function (n) { return parseFloat(el.style.getPropertyValue(n)) || 0; };
      mapa.setMinZoom(guardado.min);
      mapa.jumpTo({ center: centro, zoom: guardado.zoom, pitch: el.classList.contains("mapa-3d") ? Math.max(guardado.pitch, window.innerWidth < 800 ? 50 : 55) : 0,
        padding: { top: css("--faixa-t"), bottom: css("--faixa-b"), left: 0, right: 0 } });
    } catch (e) {}
    mapa = null;
  }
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
    clearTimeout(redim); redim = setTimeout(function () { if (mapa && tela) { mapa.resize(); camera(500); paralaxe(); } }, 250);
  });

  if (noInicio() && !/^#(lei|estudar|transporte|entorno|levar|mercado)$/.test(location.hash)) entrar();
})();
