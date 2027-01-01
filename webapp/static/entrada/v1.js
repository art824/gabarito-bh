/* Entrada, versão 1: "a prancha". A tela é uma folha de desenho: o mapa é a janela do meio, com o lote no centro e nada
   por cima; o endereço vai no alto e cada aba é uma margem da folha, já com o número dela. Sem botões de arquivo. */
(function () {
  "use strict";
  var html = document.documentElement, ficha = document.querySelector("article.ficha"), el = document.getElementById("mapa-lote");
  var G = window.GabEntrada;
  if (!ficha || !el || !ficha.querySelector(".abas") || !G) return;
  var lat = +el.getAttribute("data-lat"), lon = +el.getAttribute("data-lon"), bairro = G.bairro, esc = G.esc;

  var PORTAS = [
    { k: "lei", onde: "oeste", para: "o que pode construir" },
    { k: "estudar", onde: "oeste", para: "m², sol e vento" },
    { k: "transporte", onde: "leste", para: "como se sai daqui" },
    { k: "entorno", onde: "leste", para: "o que tem a pé" },
    { k: "mercado", onde: "sul", para: "o bairro, não o lote" }
  ].filter(function (p) { p.t = G.nomes[p.k]; return p.t; });
  var LEGENDA = {
    lei: "Contorno oficial do lote no Cadastro Técnico",
    estudar: "O sol de BH passa pelo norte (desenho ilustrativo)",
    transporte: "Distâncias em linha reta a partir do lote",
    entorno: "O que está em volta, a até 500 m em linha reta",
    mercado: "Os valores são da região" + (bairro ? " (" + bairro + ")" : "") + ", não deste lote"
  };
  function porta(p) {
    return '<button type="button" class="e1-porta e1-' + p.k + '" data-op="' + p.k + '"><span class="e1-nome"><b>' + esc(p.t) + "</b><i>" + esc(p.para) +
      '</i></span><strong>…</strong><small></small><em aria-hidden="true">Abrir →</em></button>';
  }
  function lado(onde) { return '<div class="e1-lado e1-' + onde + '">' + PORTAS.filter(function (p) { return p.onde === onde; }).map(porta).join("") + "</div>"; }

  var ui = document.createElement("div");
  ui.className = "e1"; ui.hidden = true;
  var dados = [G.zona && "zona " + G.zona, G.areaTxt && "terreno " + G.areaTxt, G.testada && "frente " + G.testada].filter(Boolean).join(" · ");
  ui.innerHTML =
    '<header class="e1-topo"><div class="e1-quem"><p class="e1-olho">Seu lote' + (bairro ? " · " + esc(bairro) : "") + "</p>" +
      '<h2 class="e1-end">' + esc(G.rua) + (G.numero ? " <span>" + esc(G.numero) + "</span>" : "") + '</h2><p class="e1-sub">' + esc(dados) +
      ' · <a href="/consulta">outro endereço</a>' +
      (G.nomes.levar ? ' · <button type="button" class="e1-arq" data-op="levar">arquivos do lote</button>' : "") + "</p></div>" + G.avisoHTML("e1-ressalva") + "</header>" +
    lado("oeste") + '<div class="e1-janela" aria-hidden="true"><p class="e1-legenda"></p></div>' + lado("leste") + lado("sul");
  var $ = function (s) { return ui.querySelector(s); };
  function escrever(k, n, s) {
    var b = $('[data-op="' + k + '"]');
    if (!b) return;
    b.querySelector("strong").textContent = n; b.querySelector("strong").classList.toggle("longo", n.length > 9);
    b.querySelector("small").textContent = s;
  }
  var veu = document.createElement("div");
  veu.className = "e1-veu"; veu.setAttribute("aria-hidden", "true");
  document.body.appendChild(ui); document.body.appendChild(veu);

  var lei = G.lei(), est = G.estudar();
  escrever("lei", lei.n, lei.s + (G.caB && G.caM ? " · coeficiente " + G.caB + " a " + G.caM : ""));
  escrever("estudar", est.n, est.s);
  G.transporte().then(function (T) {
    if (T.praca) escrever("transporte", T.praca.min + " min", T.comoPraca + " · " + T.linhas + " linhas perto");
    else escrever("transporte", String(T.linhas), "linhas a até 6 min a pé");
  }).catch(function () { escrever("transporte", "—", "não deu para calcular agora"); });
  G.entorno().then(function (E) {
    escrever("entorno", String(E.pontos.length), "lugares a até 10 min · escola " + E.escola + " min · saúde " + E.saude + " min");
  }).catch(function () { escrever("entorno", "—", "não deu para contar agora"); });
  G.mercado().then(function (M) {
    if (M.mediana) escrever("mercado", "R$ " + G.br(M.mediana), "Não é o preço do lote: m² " + M.tipo + ", mediana do ITBI em " + M.bairro + ".");
    else escrever("mercado", "Não verificado", "poucas compras no bairro");
  }).catch(function () { escrever("mercado", "—", "não deu para buscar agora"); });

  /* ---------- o mapa ---------- */
  var ativa = false, mapa = null, loteGeo = null, pintado = false, relogioMapa = 0, insistir = [], voltaBase = 0, quadro = 0, marcas = [], previa = "";
  function GL() { return window.GabaritoMapa || null; }
  function lote() {
    if (loteGeo) return loteGeo;
    try {
      var d = mapa.getSource("ctm").serialize().data;
      loteGeo = d.features.filter(function (f) { return f.properties.papel === "lote"; })[0] || null;
    } catch (e) {}
    return loteGeo;
  }
  function caixaLote() {
    var c = [Infinity, Infinity, -Infinity, -Infinity];
    (function anda(x) {
      if (typeof x[0] === "number") { c[0] = Math.min(c[0], x[0]); c[1] = Math.min(c[1], x[1]); c[2] = Math.max(c[2], x[0]); c[3] = Math.max(c[3], x[1]); }
      else x.forEach(anda);
    })(lote() ? lote().geometry.coordinates : [lon, lat]);
    return c;
  }
  function centro() { var c = caixaLote(); return [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2]; }
  function zoomPerto(pad) {
    var c = caixaLote(), cam = null;
    try { cam = mapa.cameraForBounds([[c[0], c[1]], [c[2], c[3]]], { padding: pad, maxZoom: 18.6 }); } catch (e) {}
    return cam && typeof cam.zoom === "number" ? cam.zoom : 17.8;
  }
  /* a janela da prancha é o que sobra entre o cabeçalho e as margens: o mapa ocupa exatamente ela */
  function margens() {
    var j = $(".e1-janela").getBoundingClientRect();
    [["t", j.top], ["l", j.left], ["w", j.width], ["h", j.height]].forEach(function (v) { html.style.setProperty("--e1-" + v[0], v[1] + "px"); });
    if (mapa) try { mapa.resize(); } catch (e) {}
  }

  var CAMERA = {
    "": { dz: 0, pitch: 55 },
    lei: { dz: 0.8, pitch: 12, bearing: 0 },
    estudar: { z: 17.1, pitch: 60, bearing: 0 },
    transporte: { pitch: 30, bearing: 0, aneis: [[400, "400 m · uns 5 min a pé"], [800, "800 m · uns 10 min"]] },
    entorno: { pitch: 50, aneis: [[250, "250 m"], [500, "500 m"]] },
    levar: { dz: 0.3, pitch: 0, bearing: 0 },
    mercado: { z: 14, pitch: 0, bearing: 0 }
  };
  function enquadrar(ms) {
    if (!ativa || !(mapa = GL()) || window.gabTrocando || html.classList.contains("chegando")) return;
    var pad = { top: 0, bottom: 0, left: 0, right: 0 }, c = CAMERA[previa];
    var perto = zoomPerto({ top: 24, bottom: 24, left: 60, right: 60 });
    var base = Math.min(perto, Math.max(16, Math.min(17.8, perto - 0.8)));   // lote enorme: afasta até caber
    var z = c.z !== undefined ? Math.min(c.z - (el.clientWidth < 600 ? 0.5 : 0), perto) : base + (c.dz || 0);
    if (c.aneis) {   // o maior raio cabe inteiro na parte livre do mapa
      var raio = c.aneis[c.aneis.length - 1][0], livre = Math.max(120, Math.min(el.clientHeight - pad.top - pad.bottom, el.clientWidth));
      z = Math.min(16.5, Math.log2(78271.517 * Math.cos(lat * Math.PI / 180) * livre / (2.2 * raio)));
    }
    var cam = { center: centro(), zoom: z, padding: pad, duration: typeof ms === "number" ? ms : 1100, essential: true };
    if (!el.classList.contains("mapa-3d")) cam.pitch = 0; else cam.pitch = c.pitch;
    if (c.bearing !== undefined) cam.bearing = c.bearing;
    mapa.setMinZoom(12);
    mapa.easeTo(cam);
  }
  function metros(dx, dy) { var c = centro(); return [c[0] + dx / (111320 * Math.cos(c[1] * Math.PI / 180)), c[1] + dy / 110540]; }
  function circulo(r) { var p = []; for (var i = 0; i <= 72; i++) { var a = i / 72 * 2 * Math.PI; p.push(metros(r * Math.cos(a), r * Math.sin(a))); } return p; }
  function linha(coords, tipo) { return { type: "Feature", properties: { t: tipo }, geometry: { type: "LineString", coordinates: coords } }; }
  function pintar() {
    if (pintado || !mapa || !mapa.getSource("ctm")) return pintado;
    var vazio = { type: "FeatureCollection", features: [] };
    mapa.addSource("mk-e1", { type: "geojson", data: vazio });
    /* "mk-": o mapa.js não recolore essas camadas com o tema */
    var add = function (id, filtro, paint) { mapa.addLayer({ id: id, type: "line", source: "mk-e1", filter: filtro, paint: paint }); };
    add("mk-e1-aneis", ["==", ["get", "t"], "anel"], { "line-color": "#E0684E", "line-width": 3, "line-dasharray": [3, 2] });
    add("mk-e1-sol", ["==", ["get", "t"], "sol"], { "line-color": "#F0B429", "line-width": 3 });
    add("mk-e1-brilho", ["==", ["get", "t"], "lote"], { "line-color": "#E0684E", "line-width": 14, "line-blur": 8, "line-opacity": 0.8 });
    mapa.addSource("mk-e1-astro", { type: "geojson", data: vazio });
    mapa.addLayer({ id: "mk-e1-astro", type: "circle", source: "mk-e1-astro", paint: { "circle-radius": 9, "circle-color": "#F0B429", "circle-stroke-width": 8, "circle-stroke-color": "#F0B429", "circle-stroke-opacity": 0.3 } });
    pintado = true;
    return true;
  }
  function marcar(ponto, texto) {
    if (!window.maplibregl) return;
    var d = document.createElement("div"); d.className = "e1-marca"; d.textContent = texto;
    marcas.push(new window.maplibregl.Marker({ element: d }).setLngLat(ponto).addTo(mapa));
  }
  function desenhar() {
    cancelAnimationFrame(quadro); quadro = 0;
    marcas.forEach(function (m) { m.remove(); }); marcas = [];
    if (!pintado) return;
    var f = [], c = CAMERA[previa];
    if (lote() && (previa === "lei" || previa === "levar" || previa === "")) {
      var g = lote().geometry;
      (g.type === "Polygon" ? [g.coordinates] : g.coordinates).forEach(function (poli) { f.push(linha(poli[0], "lote")); });
    }
    (ativa && c.aneis || []).forEach(function (a) { f.push(linha(circulo(a[0]), "anel")); marcar(metros(0, a[0]), a[1]); });
    mapa.getSource("mk-e1-astro").setData({ type: "FeatureCollection", features: [] });
    if (ativa && previa === "estudar") {
      var R = 75, arco = [];
      for (var i = 0; i <= 48; i++) { var a = i / 48 * Math.PI; arco.push(metros(R * Math.cos(a), R * 0.8 * Math.sin(a))); }
      f.push(linha(arco, "sol"));
      marcar(arco[0], "nascente"); marcar(arco[48], "poente"); marcar(arco[24], "norte · meio-dia");
      var t0 = 0;
      (function anda(agora) {
        if (previa !== "estudar" || !ativa) return;
        t0 = t0 || agora || 0;
        var a = ((((agora || 0) - t0) / 5000) % 1) * Math.PI;
        try { mapa.getSource("mk-e1-astro").setData({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: metros(R * Math.cos(a), R * 0.8 * Math.sin(a)) } }); } catch (e) { return; }
        quadro = requestAnimationFrame(anda);
      })();
    }
    mapa.getSource("mk-e1").setData({ type: "FeatureCollection", features: ativa ? f : [] });
  }
  function ver(op) {
    clearTimeout(voltaBase);
    if (!ativa || previa === op) return;
    previa = op;
    var leg = $(".e1-legenda"), o = LEGENDA[op];
    leg.classList.toggle("visivel", !!o); if (o) leg.textContent = o;
    if (pintar()) desenhar();
    enquadrar();
  }
  /* espera o mapa (pode levar segundos) e a chegada ou o voo entre as vistas acabarem, e enquadra */
  function esperarMapa() {
    clearTimeout(relogioMapa);
    if (!ativa) return;
    mapa = GL();
    if (mapa && mapa.getSource("ctm") && !window.gabTrocando && !html.classList.contains("chegando") && !(el.classList.contains("chegada-fim") && mapa.isMoving())) {
      margens(); pintar(); desenhar(); enquadrar(900);
      /* quem devolve a câmera ao sair de uma aba (palco, Viabilidade) pode terminar depois de nós: confere o enquadramento */
      insistir = [1400, 2800, 4600].map(function (ms) { return setTimeout(function () { if (ativa && !previa) enquadrar(700); }, ms); });
      return;
    }
    relogioMapa = setTimeout(esperarMapa, 250);
  }
  window.addEventListener("resize", function () {
    if (ativa) setTimeout(function () { if (ativa && !window.gabTrocando) { margens(); enquadrar(0); } }, 0);
  });

  /* ---------- entrar, sair, abrir uma opção ---------- */
  function entrar() {
    if (ativa) return;
    ativa = true; previa = "";
    html.classList.add("e1-on");
    window.scrollTo({ top: 0, behavior: "instant" });
    ui.hidden = false; ui.classList.remove("saindo"); $(".e1-legenda").classList.remove("visivel");
    margens();
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (ativa) ui.classList.add("dentro"); }); });
    esperarMapa();
  }
  /* devolve a página e o mapa ao normal; retorna a câmera que a ficha usaria */
  function sair(moverCamera) {
    if (!ativa) return null;
    ativa = false; previa = "";
    clearTimeout(relogioMapa); clearTimeout(voltaBase); insistir.forEach(clearTimeout);
    if (pintado) desenhar();
    html.classList.remove("e1-on");
    ui.classList.remove("dentro"); ui.hidden = true;
    window.dispatchEvent(new Event("resize"));   // o mapa.js mede de novo a faixa visível do bloco no lugar dele
    mapa = GL();
    if (!mapa || !lote()) return null;
    var t = parseFloat(el.style.getPropertyValue("--faixa-t")) || 0, b = parseFloat(el.style.getPropertyValue("--faixa-b")) || 0;
    var lado = Math.max(40, Math.round(el.clientWidth / 2 - 160));
    try { mapa.resize(); } catch (e) {}
    var zd = Math.max(14, zoomPerto({ top: t + 24, bottom: b + 24, left: lado, right: lado }) - 1);
    var alvo = { center: centro(), zoom: zd, pitch: mapa.getPitch(), bearing: mapa.getBearing(), padding: { top: t, bottom: b, left: 0, right: 0 }, minZoom: Math.min(zd, Math.max(15, zd - 2)) };
    if (moverCamera) { mapa.stop(); mapa.setMinZoom(12); mapa.jumpTo(alvo); mapa.setMinZoom(alvo.minZoom); }
    return alvo;
  }
  var saindo = false;
  function abrir(aba) {
    if (saindo) return;
    var alvo = ficha.querySelector('.abas [data-aba="' + aba + '"]');
    if (!alvo) return;
    saindo = true;
    var aoLado = window.matchMedia("(min-width: 900px)").matches && /^(estudar|transporte|entorno|levar)$/.test(aba) && window.gabTroca;
    ui.classList.add("saindo");
    if (!aoLado) veu.classList.add("cobre");
    setTimeout(function () {
      var troca = window.gabTroca;
      if (aoLado) {
        /* o mapa voa da tela inteira até o lado: a vista só sai depois de o voo medir de onde parte */
        window.gabTroca = function (nova, fazer) {
          window.gabTroca = troca;
          var pose = null, foi = troca(nova, function () { pose = sair(false); fazer(); });
          if (pose) window.gabPoseLei = pose;
          return foi;
        };
      } else sair(true);
      try { alvo.click(); } finally { window.gabTroca = troca; }
      sair(true);   // se o voo não aconteceu, garante a página normal
      saindo = false;
      setTimeout(function () { veu.classList.remove("cobre"); }, 380);
    }, 240);
  }
  ui.querySelectorAll("[data-op]").forEach(function (b) {
    var op = b.getAttribute("data-op");
    b.addEventListener("click", function () { abrir(op); });
    b.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") ver(op); });
    b.addEventListener("focus", function () { if (b.matches(":focus-visible")) ver(op); });
    ["pointerleave", "blur"].forEach(function (ev) {
      b.addEventListener(ev, function (e) {
        if (e.pointerType && e.pointerType !== "mouse") return;
        clearTimeout(voltaBase); voltaBase = setTimeout(function () { ver(""); }, 500);
      });
    });
  });

  function conferir() { if ((ficha.getAttribute("data-aba") || "inicio") === "inicio") entrar(); else sair(true); }
  new MutationObserver(conferir).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  function conferir() { if ((ficha.getAttribute("data-aba") || "inicio") === "inicio") entrar(); else sair(true); }
  new MutationObserver(conferir).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  document.addEventListener("gabarito-3d-pronto", function () { if (ativa && !previa) setTimeout(function () { enquadrar(900); }, 900); });
  conferir();
})();
