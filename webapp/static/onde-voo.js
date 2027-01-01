/* "Explore a cidade pela lei", 03 em 3D: o VOO CONTÍNUO (versão A, 23/12/2026).

   A resposta vira uma viagem de câmera, sem corte, da cidade até o lote:
     1. BH inteira, inclinada; as 9 regionais sobem como blocos, mais altos e mais escuros onde a
        resposta pesa mais (a mesma conta de 02, sobre todos os lotes).
     2. Toque numa regional: a câmera voa e inclina até o quadrado de 1 km com mais lotes que
        respondem; os prédios que existem hoje sobem em 3D (cores e luz da ficha) e os lotes que
        respondem acendem no chão.
     3. Toque num lote aceso: a câmera orbita devagar até ele; abre o cartão "o que a lei permite".
     4. "Voltar à cidade": o voo de volta, e os blocos das regionais sobem de novo.

   Enfeite que não pode quebrar nada: se o WebGL, a biblioteca ou o fundo falharem, o mapa some e o
   desenho SVG das regionais (o de antes) volta. Os dados vêm de onde.js (window.ONDE). */
(function () {
  "use strict";
  var O = window.ONDE, cel = document.getElementById("voo"), el = document.getElementById("voo-mapa");
  if (!O || !cel || !el) return;
  var $ = function (id) { return document.getElementById(id); };

  var ESTILO = "https://tiles.openfreemap.org/styles/positron";
  var celular = matchMedia("(pointer: coarse)").matches || innerWidth <= 780;
  // v6: o mapa ocupa a tela toda; o painel flutuante tira um pedaço, e a câmera enquadra no que sobra
  var folga = function () { return window.V6 ? V6.folga() : { top: 0, bottom: 0, left: 0, right: 0 }; };
  var MUDA_MS = 900;   // quanto dura o acender/apagar quando um filtro muda
  var PITCH_CIDADE = 42, BEARING_CIDADE = -6;
  var ALTURA_REG_M = 2000;           // a regional de maior proporção sobe até isso (na escala da cidade)
  var VOO_REG_MS = 1900, VOO_BAIRRO_MS = 2100, VOO_VOLTA_MS = 2600, VOO_LOTE_MS = 2400;
  var GRAUS_POR_S = 2.2, GIRO_CEL_S = 30;   // o mesmo giro da ficha (a cada quadro: o limite de 20/s só fazia tremer)
  var MAX_QUADRADOS = 9;              // o quadrado do destino e os 8 vizinhos (≈ 9 mil lotes no máximo)

  /* movimento reduzido, como na ficha (mapa.js, chegada.js): a câmera continua indo de um lugar ao outro, porque o salto seco desorienta
     mais; o que sai é o movimento de enfeite (o giro sozinho em volta do lote e os deslizes do CSS). */
  var calmo = !!(window.matchMedia && ({ matches: false }).matches);
  var FADE_MS = 900;       // o que entra e sai do mapa (máscara, contorno, bairros, lote) faz isto devagar, nunca de uma vez
  var map = null, carregou = false, estado = "cidade", voando = false;
  var ultimaM = null, ultimaRc = null, regGeo = null, rotulos = {}, nomesReg = O.regNomes.filter(function (n) { return n !== "Hipercentro"; });
  var V = ["coalesce", ["feature-state", "v"], 0];
  var ID = ["to-number", ["id"], 0], codsQ = {}, regSel = null;
  var quads = {}, ordemQuads = [], kAlvo = -1, selI = null, fatorReg = 0, animReg = 0, giro = 0, giroAte = 0, visivel = true;
  var fontePredios = "", animCor = 0, animMuda = 0;

  function escuro() { return document.documentElement.getAttribute("data-tema") === "escuro"; }
  function falhar(motivo) {
    if (cel.classList.contains("voo-falhou")) return;
    cel.classList.add("voo-falhou"); cel.hidden = true;
    if (window.console) console.warn("[voo] mapa 3D não exibido:", motivo);
  }

  /* ---------- 0. liga só quando 03 chega perto da tela ---------- */
  cel.hidden = false;
  if ("IntersectionObserver" in window) {
    var ioIni = new IntersectionObserver(function (es) {
      if (es.some(function (x) { return x.isIntersecting; })) { ioIni.disconnect(); carregarLib(); }
    }, { rootMargin: "600px 0px" });
    ioIni.observe(cel);
    // reserva: alguns navegadores embutidos nunca disparam o observador; a biblioteca é a mesma da ficha
    setTimeout(function () { ioIni.disconnect(); carregarLib(); }, 2500);
    new IntersectionObserver(function (es) { visivel = es[0].isIntersecting; }, { threshold: 0 }).observe(cel);
  } else carregarLib();

  var libPedida = false;
  function carregarLib() {
    if (libPedida) return; libPedida = true;
    pedirEstilo();
    if (window.maplibregl) return montar();
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = cel.dataset.mlcss; document.head.appendChild(l);
    var s = document.createElement("script"); s.src = cel.dataset.mljs; s.async = true;
    s.onload = montar; s.onerror = function () { falhar("biblioteca"); };
    document.head.appendChild(s);
  }

  /* O fundo (ruas, água) vem de um servidor de fora. O mapa abre sem esperar por ele, no papel do site, com o que é nosso (regionais, bairros,
     lotes, prédios); o fundo entra por baixo, em fade, quando chega. Antes, se ele demorava ou falhava, a tela ficava vazia. */
  var PAPEL = { version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", sources: {}, layers: [{ id: "voo-papel", type: "background", paint: { "background-color": "#F2EDE0" } }] };
  var pedidoEstilo = null, temFundo = false;
  function pedirEstilo(vez) {
    pedidoEstilo = fetch(ESTILO).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch(function () { return new Promise(function (ok) { setTimeout(ok, 4000); }).then(function () { return (vez || 0) < 4 ? pedirEstilo((vez || 0) + 1) : null; }); });
    return pedidoEstilo;
  }
  function porFundo(j) {
    if (!j || temFundo || !map) return; temFundo = true;
    try { if (j.sprite) map.setSprite(j.sprite); } catch (e) {}
    Object.keys(j.sources).forEach(function (k) { try { map.addSource(k, j.sources[k]); } catch (e) {} });
    j.layers.forEach(function (l) {
      if (l.type === "background" || /shield/.test(l.id)) return;
      if (/^label_(town|village)$/.test(l.id)) l.filter = ["all", l.filter, ["!", ["in", ["get", "name"], ["literal", nomesReg]]]];   // as regionais já têm etiqueta nossa
      try { map.addLayer(l, l.type === "symbol" ? undefined : "voo-veu"); } catch (e) {}
    });
    try { aquecerFundo(); } catch (e) {}
    plantaPrediosFundo(); nomesFundo();
    // o véu de papel sai quando as ruas da tela já chegaram (ou em 3 s)
    var t0 = performance.now();
    (function abrirVeu() {
      if (!map.isSourceLoaded("openmaptiles") && performance.now() - t0 < 3000) return void setTimeout(abrirVeu, 120);
      map.setPaintProperty("voo-veu", "background-opacity", 0);
    })();
  }
  // o prédio plano do fundo some quando o 3D aparece
  function plantaPrediosFundo() {
    if (!map.getLayer("voo-predios")) return;
    (map.getStyle().layers || []).forEach(function (l) { if (l.type === "fill" && /building/.test(l.id)) map.setLayerZoomRange(l.id, l.minzoom || 0, 14.6); });
  }

  /* ---------- geometria ---------- */
  // UTM 23S (SIRGAS 2000) -> lon/lat; cada quadrado de 1 km vira uma transformação afim (erro de centímetros)
  function utmInv(E, N) {
    var a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), k0 = 0.9996, ep2 = e2 / (1 - e2);
    var x = E - 500000, M = (N - 10000000) / k0;
    var mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 * e2 * e2 / 256));
    var e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
    var p = mu + (3 * e1 / 2 - 27 * Math.pow(e1, 3) / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * Math.pow(e1, 4) / 32) * Math.sin(4 * mu) + (151 * Math.pow(e1, 3) / 96) * Math.sin(6 * mu);
    var sp = Math.sin(p), cp = Math.cos(p), tp = Math.tan(p);
    var C = ep2 * cp * cp, T = tp * tp, Nn = a / Math.sqrt(1 - e2 * sp * sp), R = a * (1 - e2) / Math.pow(1 - e2 * sp * sp, 1.5), D = x / (Nn * k0);
    var lat = p - (Nn * tp / R) * (D * D / 2 - (5 + 3 * T + 10 * C - 4 * C * C - 9 * ep2) * Math.pow(D, 4) / 24 + (61 + 90 * T + 298 * C + 45 * T * T - 252 * ep2 - 3 * C * C) * Math.pow(D, 6) / 720);
    var lon = (D - (1 + 2 * T + C) * Math.pow(D, 3) / 6 + (5 - 2 * C + 28 * T - 3 * C * C + 8 * ep2 + 24 * T * T) * Math.pow(D, 5) / 120) / cp;
    return [-45 + lon * 180 / Math.PI, lat * 180 / Math.PI];
  }
  function afimDe(q) {
    var E = q[0] * 1000, N = q[1] * 1000, o = utmInv(E, N), e = utmInv(E + 1000, N), n = utmInv(E, N + 1000);
    // ponto em dm (0..10000) dentro do quadrado
    return function (p) { var u = p[0] / 10000, v = p[1] / 10000; return [o[0] + (e[0] - o[0]) * u + (n[0] - o[0]) * v, o[1] + (e[1] - o[1]) * u + (n[1] - o[1]) * v]; };
  }
  function dentro(x, y, aneis) {
    var d = false;
    aneis.forEach(function (r) {
      for (var a = 0, b = r.length - 1; a < r.length; b = a++) {
        if ((r[a][1] > y) !== (r[b][1] > y) && x < (r[b][0] - r[a][0]) * (y - r[a][1]) / (r[b][1] - r[a][1]) + r[a][0]) d = !d;
      }
    });
    return d;
  }
  // centro da área (a média dos pontos caía perto da borda mais recortada)
  function centroArea(a) {
    var A = 0, X = 0, Y = 0, o = a[0];
    for (var i = 0, j = a.length - 1; i < a.length; j = i++) {
      var x0 = a[j][0] - o[0], y0 = a[j][1] - o[1], x1 = a[i][0] - o[0], y1 = a[i][1] - o[1], k = x0 * y1 - x1 * y0;
      A += k; X += (x0 + x1) * k; Y += (y0 + y1) * k;
    }
    return A ? [o[0] + X / (3 * A), o[1] + Y / (3 * A)] : centroAnel(a);
  }
  /* o contorno de cada regional como uma fita fina no TOPO do bloco: a linha no chão aparecia deslocada, riscando o bloco do vizinho */
  function fita(anel, m) {
    var kx = 104600, ky = 110700, n = anel.length - 1, area = 0, i, q = [], dentroP = [];
    for (i = 0; i < n; i++) area += anel[i][0] * anel[i + 1][1] - anel[i + 1][0] * anel[i][1];
    var lado = area > 0 ? 1 : -1;
    function nrm(a, b) { var dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, l = Math.hypot(dx, dy) || 1; return [-dy / l * lado, dx / l * lado]; }
    for (i = 0; i < n; i++) {
      var a = nrm(anel[(i - 1 + n) % n], anel[i]), b = nrm(anel[i], anel[i + 1]), sx = a[0] + b[0], sy = a[1] + b[1], l = Math.hypot(sx, sy) || 1;
      dentroP.push([anel[i][0] + sx / l * m / kx, anel[i][1] + sy / l * m / ky]);
    }
    for (i = 0; i < n; i++) { var j = (i + 1) % n; q.push([[anel[i], anel[j], dentroP[j], dentroP[i], anel[i]]]); }
    return q;
  }
  function centroAnel(a) { var sx = 0, sy = 0; a.forEach(function (p) { sx += p[0]; sy += p[1]; }); return [sx / a.length, sy / a.length]; }
  function aneisDaRegional(nome) {
    var out = [];
    O.regJ.regionais.forEach(function (r, i) {
      var n = O.regNomes[i] === "Hipercentro" ? "Centro-Sul" : O.regNomes[i];
      if (n === nome) out = out.concat(r.aneis);
    });
    return out;
  }
  var CAIXA_BH = (function () {
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    O.regJ.regionais.forEach(function (r) { r.aneis.forEach(function (a) { a.forEach(function (p) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); }); }); });
    return b;
  })();

  /* ---------- cores (as da ficha) ---------- */
  function cores() {
    return escuro()
      ? { baixo: "#4A4740", medio: "#5D594E", alto: "#706B5E", terra: "#E0684E", base: [58, 50, 45], forte: [224, 104, 78], linha: "#8E8B84", lote: "#E0684E", loteFundo: "#6B6559" }
      : { baixo: "#DED6C1", medio: "#CFC5AC", alto: "#BDB195", terra: "#B0402C", base: [233, 226, 208], forte: [176, 64, 44], linha: "#14202C", lote: "#B0402C", loteFundo: "#8B8574" };
  }
  function mistura(a, b, t) { return "rgb(" + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }).join(",") + ")"; }

  /* o fundo positron no papel e na tinta do site (copiado de mapa.js, o mesmo tratamento da ficha) */
  var guardado = {};
  function pintarF(id, prop, valor) { var k = id + "|" + prop; if (!(k in guardado)) guardado[k] = map.getPaintProperty(id, prop); map.setPaintProperty(id, prop, valor); }
  function aquecerFundo() {
    var noite = escuro();
    ["voo-papel", "voo-veu"].forEach(function (id) { if (map.getLayer(id)) map.setPaintProperty(id, "background-color", noite ? "#141414" : "#F2EDE0"); });
    Object.keys(guardado).forEach(function (k) { var q = k.split("|"); try { map.setPaintProperty(q[0], q[1], guardado[k]); } catch (e) {} });
    (map.getStyle().layers || []).forEach(function (c) {
      if (/^voo-/.test(c.id)) return;
      if (/shield/.test(c.id)) { try { map.setLayoutProperty(c.id, "visibility", noite ? "none" : "visible"); } catch (e) {} }   // as placas de rodovia viravam borrões brancos no escuro
      try {
        var id = c.id, t = c.type;
        if (noite) {
          if (t === "background") pintarF(id, "background-color", "#141414");
          else if (t === "fill" && /water/.test(id)) pintarF(id, "fill-color", "#202325");
          else if (t === "fill" && /building/.test(id)) { pintarF(id, "fill-color", "#1F1F1F"); pintarF(id, "fill-outline-color", "#242424"); }
          else if (t === "fill") pintarF(id, "fill-color", "#181818");
          else if (t === "line" && /water/.test(id)) pintarF(id, "line-color", "#202325");
          else if (t === "line" && /boundary/.test(id)) pintarF(id, "line-color", "#454545");
          else if (t === "line") pintarF(id, "line-color", "#3D3D3D");
          else if (t === "symbol") { pintarF(id, "text-color", "#A9A7A0"); pintarF(id, "text-halo-color", "#141414"); }
        } else if (t === "background") pintarF(id, "background-color", "#F2EDE0");
        else if (t === "fill" && /water/.test(id)) pintarF(id, "fill-color", "#D6DCD8");
        else if (t === "fill" && /landuse|park|landcover/.test(id)) pintarF(id, "fill-opacity", 0.35);
        else if (t === "fill" && /building/.test(id)) pintarF(id, "fill-color", "#E4DDCB");
        else if (t === "symbol") pintarF(id, "text-color", "#5C584C");
      } catch (e) { /* camada sem essa propriedade */ }
    });
  }

  /* ---------- 1. o mapa ---------- */
  /* Enquadra pontos no pedaço de mapa que o painel deixa livre, já com a inclinação: projeta os pontos numa cópia da câmera e corrige zoom e
     centro até caber. O "padding" é sempre o do painel, então aproximar com os botões também gira em torno do meio do que se vê. */
  function enquadrar(pts, pitch, bearing, zmin, zmax) {
    var f = folga(), t = map.transform.clone(), c = caixaDe([pts]);
    t.padding = f; t.pitch = pitch; t.bearing = bearing; t.zoom = Math.max(9, zmin);
    t.center = new maplibregl.LngLat((c[0] + c[2]) / 2, (c[1] + c[3]) / 2);
    var W = Math.max(90, t.width - f.left - f.right), H = Math.max(90, t.height - f.top - f.bottom), mx = f.left + W / 2, my = f.top + H / 2;
    function tela() {
      var b = [Infinity, Infinity, -Infinity, -Infinity];
      pts.forEach(function (p) { var q = t.locationPoint(new maplibregl.LngLat(p[0], p[1])); b[0] = Math.min(b[0], q.x); b[1] = Math.min(b[1], q.y); b[2] = Math.max(b[2], q.x); b[3] = Math.max(b[3], q.y); });
      return b;
    }
    for (var n = 0; n < 7; n++) {
      var b = tela();
      if (n < 6) t.zoom = Math.max(zmin, Math.min(zmax, t.zoom + Math.log2(Math.min(W / (b[2] - b[0]), H / (b[3] - b[1])))));
      b = tela();
      var meio = t.centerPoint;
      t.center = t.pointLocation(new maplibregl.Point(meio.x + (b[0] + b[2]) / 2 - mx, meio.y + (b[1] + b[3]) / 2 - my));
    }
    zoomLugar = t.zoom;
    return { center: t.center, zoom: t.zoom, pitch: pitch, bearing: bearing, padding: f };
  }
  var zoomLugar = 10, ptsBH = null;
  function cameraCidade() {
    if (!ptsBH) { ptsBH = []; O.regJ.regionais.forEach(function (r) { r.aneis.forEach(function (a) { a.forEach(function (p, i) { if (i % 4 === 0) ptsBH.push(p); }); }); }); }
    return enquadrar(ptsBH, P(PITCH_CIDADE), P(BEARING_CIDADE), 9, 12);
  }
  /* um voo por vez: só o último pedido avisa que pousou (antes o pouso do voo cancelado soltava o aviso do voo novo) */
  var vez = 0, pendente = false, gesto = 0, arrasto = 0;
  function voar(o, fim) {
    var meu = ++vez, foi = false, t0 = performance.now();
    voando = true;
    map[o.curve ? "flyTo" : "easeTo"](Object.assign({ essential: true, easing: suave }, o));
    function chegou() {
      if (foi) return; foi = true; map.off("moveend", ouvir);
      if (meu !== vez) return;
      voando = false;
      if (fim) fim(gesto > t0);
      // um clique (sem arrastar nem aproximar) no meio do voo parava a câmera longe do destino: ela retoma
      if (performance.now() - t0 < (o.duration || 0) - 150) setTimeout(function () { if (meu === vez && !voando && arrasto < t0 && !map.isMoving()) OndeVoo.painel(1100); }, 320);
      if (pendente && !voando) {      // o painel mudou de tamanho no meio do voo: só reenquadra se o espaço livre mudou mesmo
        pendente = false; var a = map.getPadding(), b = folga();
        if (["top", "bottom", "left", "right"].some(function (l) { return Math.abs(a[l] - b[l]) > 6; })) OndeVoo.painel(500);
      }
    }
    function ouvir() { if (meu !== vez || !map.isMoving()) chegou(); }
    map.on("moveend", ouvir);
    setTimeout(function () { if (!foi && !map.isMoving()) chegou(); }, (o.duration || 0) + 400);   // reserva: o voo que não precisou se mexer
    setTimeout(chegou, (o.duration || 0) + 6000);
  }
  /* o mapa não se arrasta para longe de BH: o centro (do pedaço livre) fica preso à cidade. De longe quase não sai do
     lugar; de perto alcança até os lotes da borda. Não usa maxBounds, que forçaria o zoom com o painel tapando um lado. */
  function prender(c) {
    var k = 360 / (512 * Math.pow(2, c.zoom));   // graus por pixel
    // px = meia largura (ou altura) do que se vê: enquanto ela é maior que a cidade, sobra só um quarto de folga
    function eixo(v, a, b, px) { var meio = (a + b) / 2, h = (b - a) / 2, f = Math.max(h * 0.25, Math.min(h, h * 1.1 - px * k)); return Math.max(meio - f, Math.min(meio + f, v)); }
    var lon = eixo(c.center.lng, CAIXA_BH[0], CAIXA_BH[2], el.clientWidth / 4), lat = eixo(c.center.lat, CAIXA_BH[1], CAIXA_BH[3], el.clientHeight / 2);
    return lon === c.center.lng && lat === c.center.lat ? {} : { center: new maplibregl.LngLat(lon, lat) };
  }
  function montar() {
    // de fábrica é UM ajudante só: as ruas do fundo entravam na fila antes dos bairros e dos prédios, e o lugar ficava segundos em branco
    try { maplibregl.setWorkerCount(Math.max(1, Math.min(celular ? 2 : 3, Math.floor((navigator.hardwareConcurrency || 2) / 2)))); } catch (e) {}
    try {
      map = new maplibregl.Map({
        container: el, style: PAPEL, antialias: !celular, attributionControl: false,
        center: [(CAIXA_BH[0] + CAIXA_BH[2]) / 2, (CAIXA_BH[1] + CAIXA_BH[3]) / 2], zoom: 10, pitch: 0, bearing: 0,
        // computador: arrastar e girar com o mouse; a roda segue rolando a página.
        // celular: UM dedo rola a página (e toca nos blocos e prédios); DOIS dedos movem, aproximam e giram o
        // mapa. O aviso de "use dois dedos" aparece por cima, como nos mapas que o leigo já conhece.
        // v6: o mapa é a tela; a roda e os dedos aproximam e afastam direto (nada de rolar a página por cima)
        interactive: true, scrollZoom: true, doubleClickZoom: true, boxZoom: false, keyboard: true,
        dragPan: true, dragRotate: true, touchZoomRotate: true, touchPitch: true,
        locale: { "CooperativeGesturesHandler.MobileHelpText": "Use dois dedos para mover o mapa",
                  "CooperativeGesturesHandler.WindowsHelpText": "Use Ctrl + roda para aproximar",
                  "CooperativeGesturesHandler.MacHelpText": "Use ⌘ + roda para aproximar" },
        maxPitch: 68, minZoom: 9.3, maxZoom: 19, transformCameraUpdate: prender, pixelRatio: Math.min(window.devicePixelRatio || 1, 2)
      });
    } catch (e) { return falhar("WebGL indisponível"); }
    // movimento reduzido: a MapLibre faria a câmera saltar. Na ficha ela continua voando, aqui também (só o giro e os deslizes saem)
    if (calmo) ["flyTo", "easeTo"].forEach(function (n) { var f0 = map[n]; map[n] = function (o, d) { return f0.call(map, Object.assign({ essential: true }, o), d); }; });
    var limite = setTimeout(function () { if (!carregou) falhar("o mapa não abriu em 20 s"); }, 20000);
    map.on("error", function (e) { if (e && e.sourceId === "voo-predios" && !(e.error && e.error.status === 404)) prediosDeNovo(); if (window.console) console.warn("[voo]", e && e.error ? e.error.message : e); });   // um ladrilho que falha não derruba o mapa: o resto da tela continua
    map.once("style.load", function () {
      try { aquecerFundo(); } catch (e) {}
      var inicio = cameraCidade();
      if (vinda) map.jumpTo(vinda);
      else map.jumpTo({ center: inicio.center, zoom: inicio.zoom - 0.5, pitch: 0, bearing: 0 });
      camadas(); pedidoEstilo.then(porFundo);
      if (vinda) { map.setPaintProperty("voo-reg", "fill-extrusion-opacity", 0); map.setPaintProperty("voo-reg-fita", "fill-extrusion-opacity", 0); cel.classList.add("voo-perto"); voando = true; }
      // "load" espera TODOS os ladrilhos (num 4G pode levar muito): entra no 1º "idle" ou em 3 s
      var foi = false, entrar = function () { if (foi) return; foi = true; pronto(); };
      map.once("idle", entrar); setTimeout(entrar, 1500);
    });
    function pronto() {
      carregou = true; clearTimeout(limite); passo("BH inteira · toque numa regional ou aproxime o mapa");
      cel.classList.add("voo-pronto"); setTimeout(bairros, 900);   // os contornos dos bairros já ficam prontos para o primeiro clique
      // a entrada: a cidade deita e as regionais sobem (só quando 03 está na tela)
      esperarTela(function () {
        if (vinda) return afastar();
        voar(Object.assign(cameraCidade(), { duration: 1900 })); subirRegionais(1, 1900);
        setTimeout(function () { if (estado === "cidade" && chaveL(O.lugarAtual()) !== lugarMapa) irLugar(O.lugarAtual()); }, O.lugarAtual() ? 500 : 2000);
      });
    }
    try {
      
      var seta = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4.500 12a7.500 7.500 0 1 0 2.600-5.700"/><path d="M7.600 2.800v4h4"/></svg>';
      var seg = document.createElement("div"); seg.className = "maplibregl-ctrl voo-vista";
      seg.innerHTML = '<div class="voo-seg" role="group" aria-label="Plano ou 3D"><button type="button" data-m="2" title="Mapa plano, visto de cima">2D</button><button type="button" data-m="3" title="Prédios em 3D">3D</button></div>' +
        '<div class="voo-seg voo-giro" role="group" aria-label="Girar o mapa"><button type="button" data-g="-45" title="Girar para a esquerda" aria-label="Girar para a esquerda">' + seta + '</button><button type="button" class="esp" data-g="45" title="Girar para a direita" aria-label="Girar para a direita">' + seta + '</button></div>';
      var marca = function () { seg.querySelectorAll("[data-m]").forEach(function (x) { var on = (x.dataset.m === "3") === tres; x.classList.toggle("ativa", on); x.setAttribute("aria-pressed", on); }); var gi = seg.querySelector(".voo-giro"); gi.classList.toggle("some", !tres); gi.inert = !tres; };
      seg.addEventListener("click", function (e) {
        var x = e.target.closest("button"); if (!x) return; pararGiro();
        
        if (x.dataset.g) { if (voando) return; giroAlvo = (map.isMoving() && giroAlvo != null ? giroAlvo : map.getBearing()) + +x.dataset.g; return void map.easeTo({ bearing: giroAlvo, duration: 600, easing: suave }); }
        if ((x.dataset.m === "3") === tres) return;
        tres = x.dataset.m === "3"; try { sessionStorage.setItem("onde3d", tres ? "1" : "0"); } catch (er) {}
        marca(); map.dragRotate[tres ? "enable" : "disable"]();
        // no meio de um voo a troca vale também: a câmera vai para o mesmo destino, já no novo modo
        if (estado === "lote" || (estado === "bairro" && !recorte)) { interromper(); if (estado === "lote" && loteCentro) voar(cameraLote(900)); else voar({ pitch: P(55), bearing: tres ? map.getBearing() : 0, duration: 900 }); }
        else { interromper(); OndeVoo.painel(900); }
        if (tres && !dicaGiro()) passo("Use as setas ou arraste com o botão direito para girar");
      });
      marca();
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      map.addControl({ onAdd: function () { return seg; }, onRemove: function () { seg.remove(); } }, "top-right");
      if (!tres) map.dragRotate.disable();
    } catch (e) {}
    map.on("click", clique);
    ["dragstart", "zoomstart", "rotatestart", "pitchstart"].forEach(function (ev) { map.on(ev, function (e) { if (e.originalEvent) arrasto = performance.now(); }); });
    map.on("moveend", zoomManual); map.on("moveend", arrumarNomes);
    map.on("move", function () { if (estado === "cidade") erguerEtiquetas(); });
    var tTam = 0; map.on("resize", function () { clearTimeout(tTam); tTam = setTimeout(function () { OndeVoo.painel(500); }, 160); });
    // clique duplo num lugar que já respondeu ao primeiro clique: o segundo aproximava e cortava o voo
    map.on("dblclick", function (e) { if (performance.now() - ultimoClique < 700) e.preventDefault(); });
    var mousePend = null;
    map.on("mousemove", function (e) {
      if (mousePend) { mousePend = e; return; }
      mousePend = e;
      requestAnimationFrame(function () { var u = mousePend; mousePend = null; if (u) sobMouse(u); });
    });
    function sobMouse(e) {
      if (map.isMoving() && !giro) return;
      var mao = function (v) { map.getCanvas().style.cursor = v ? "pointer" : ""; };
      if (estado === "regiao") {
        var bb = map.queryRenderedFeatures(e.point, { layers: ["voo-bairros"] });
        mao(bb.length); realcarBairro(bb.length ? bb[0].properties.nome : null, e.lngLat);
        return;
      }
      if (estado === "cidade") {
        var f = map.queryRenderedFeatures(e.point, { layers: ["voo-reg"] });
        mao(f.length); realcar(f.length ? f[0].properties.nome : null, "mapa"); return;
      }
      if (O.toque) return;
      var l = loteSob(e.point, 0); mao(l && l.lote); acenderSob(l && l.lote ? l.lote.properties.i : null);
      if (l && l.lote && l.lote.properties.fora && l.lote.properties.i !== selI) avisoFora(l.lote, e.lngLat, false); else tirarFora();
    }
    map.getCanvas().addEventListener("mouseleave", function () { realcar(null, "mapa"); realcarBairro(null); acenderSob(null); tirarFora(); });
    // painel → mapa: passar o mouse em qualquer coisa do painel com data-reg acende a regional no mapa
    document.addEventListener("mouseover", function (e) {
      var t = e.target.closest && e.target.closest("[data-reg]"); if (!t || cel.contains(t)) return;
      realcar(t.getAttribute("data-reg") || null, "painel");
    });
    document.addEventListener("mouseout", function (e) {
      var t = e.target.closest && e.target.closest("[data-reg]"); if (!t || cel.contains(t)) return;
      if (!(e.relatedTarget && t.contains(e.relatedTarget))) realcar(null, "painel");
    });
    // bairros do painel: passar o mouse (ou o foco) acende o bairro no mapa
    [["mouseover", 1], ["focusin", 1], ["mouseout", 0], ["focusout", 0]].forEach(function (x) { document.addEventListener(x[0], function (e) {
      var t = e.target.closest && e.target.closest("#v6-painel [data-bairro]"); if (!t || (e.relatedTarget && t.contains(e.relatedTarget))) return;
      realcarBairro(x[1] ? t.getAttribute("data-bairro") : null, null);
    }); });
    // outro arquivo (o painel) pode pedir o realce por evento: detail = { regional: "Oeste" | null }
    document.addEventListener("gabarito-painel-realce", function (e) { realcar(e.detail && e.detail.regional || null, "painel"); });
    ["mousedown", "touchstart", "wheel"].forEach(function (ev) { map.on(ev, function () { gesto = performance.now(); pararGiro(); }); });
    document.addEventListener("gabarito-tema", function () { if (!map || !carregou) return; try { aquecerFundo(); pintar(); } catch (e) {} });
    $("voo-voltar").addEventListener("click", recuar);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && estado === "lote") fecharCartao(true); });
  }
  /* quem vem da ficha (script.js guarda a câmera) abre no mesmo ponto e a câmera recua até a cidade, ou até o lugar da pergunta */
  var vinda = null, gc = window.__vinda;
  if (gc && isFinite(gc.z) && gc.c && isFinite(gc.c[0]) && isFinite(gc.c[1])) vinda = { center: gc.c, zoom: gc.z, pitch: P(gc.p || 0), bearing: gc.b || 0 };
  function afastar() {
    vinda = null;
    if (O.lugarAtual()) { voando = false; blocos(false); return irLugar(O.lugarAtual()); }
    // os blocos das regionais não dependem de ladrilho: sobem no meio do recuo, para a tela nunca ficar vazia; os nomes, só na chegada
    tSobe = setTimeout(function () { if (estado !== "cidade") return; subirRegionais(1, 1800); blocos(true); }, 1000);
    voar(Object.assign(cameraCidade(), { duration: 3200, curve: 1.4 }), function () { if (estado === "cidade") cel.classList.remove("voo-perto"); });
  }

  /* ir para a ficha, os estudos ou os arquivos é com onde-ir.js: sem voo, direto, com o aviso na hora */
  function suave(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function esperarTela(f) {
    if (visivel) return f();
    var feito = false, uma = function () { if (feito) return; feito = true; io.disconnect(); f(); };
    var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) uma(); }, { threshold: 0.35 });
    io.observe(cel);
    setTimeout(uma, 6000);
  }

  function camadas() {
    var antes, c = cores();
    map.addLayer({ id: "voo-veu", type: "background", paint: { "background-color": escuro() ? "#141414" : "#F2EDE0", "background-opacity": 1, "background-opacity-transition": { duration: 900, delay: 0 } } });
    // lotes do bairro (chão): os que respondem acendem; os outros, só o risco
    map.addSource("voo-lotes", { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "i", maxzoom: 15 });
    // v6: cada lote tem um estado "v" de 0 (apagado) a 1 (aceso). Trocar a pergunta muda só o estado (sem
    // refazer ladrilhos), e o estado anda de 0 a 1 ou de 1 a 0 em 0,9 s: os lotes acendem e apagam devagar.
    map.addLayer({ id: "voo-lotes-nao", type: "line", source: "voo-lotes", minzoom: 14,
      paint: { "line-color": "rgba(0,0,0,0)", "line-width": 0.6, "line-opacity": ["-", 1, V] } }, antes);
    map.addLayer({ id: "voo-lotes-sim", type: "fill", source: "voo-lotes", minzoom: 13,
      paint: { "fill-color": "rgba(0,0,0,0)", "fill-antialias": false, "fill-opacity": V } }, antes);
    map.addLayer({ id: "voo-lotes-sim-borda", type: "line", source: "voo-lotes", minzoom: 13,
      paint: { "line-color": "rgba(0,0,0,0)", "line-width": ["interpolate", ["linear"], ["zoom"], 14, 0.6, 17, 1.6], "line-opacity": V } }, antes);
    map.addLayer({ id: "voo-lotes-alvo", type: "fill", source: "voo-lotes", minzoom: 13, paint: { "fill-color": "#000000", "fill-opacity": 0 } }, antes);   // invisível: todo lote é clicável
    // o lote escolhido é cheio: um vizinho grande e aceso não pode chamar mais o olho que ele
    map.addLayer({ id: "voo-lote-sel-f", type: "fill", source: "voo-lotes", filter: ["==", ["get", "i"], -1],
      paint: { "fill-color": c.lote, "fill-opacity": 0.92 } }, antes);
    map.addLayer({ id: "voo-lote-sel", type: "line", source: "voo-lotes", filter: ["==", ["get", "i"], -1],
      paint: { "line-color": c.linha, "line-width": 4 } }, antes);
    predios(antes);
    // as regionais, em blocos (a altura e a cor dizem a proporção)
    regGeo = { type: "FeatureCollection", features: O.regJ.regionais.map(function (r, i) {
      var nome = O.regNomes[i] === "Hipercentro" ? "Centro-Sul" : O.regNomes[i];
      return { type: "Feature", properties: { nome: nome, a: 0, cor: mistura(c.base, c.base, 0) }, geometry: { type: "Polygon", coordinates: r.aneis } };
    }) };
    // o Hipercentro chega como anel separado: a Centro-Sul é a união dos dois
    camadasRecorte(antes, c);
    map.addSource("voo-fita", { type: "geojson", tolerance: 0, maxzoom: 13, promoteId: "nome", data: { type: "FeatureCollection", features: fitas() } });
    map.addSource("voo-reg", { type: "geojson", data: regGeo, promoteId: "nome" });
    map.addLayer({ id: "voo-reg", type: "fill-extrusion", source: "voo-reg",
      paint: { "fill-extrusion-color": corReg(c), "fill-extrusion-height": ["*", ["coalesce", ["feature-state", "h"], 0], ALTURA_REG_M], "fill-extrusion-base": 0, "fill-extrusion-opacity": 0.92, "fill-extrusion-opacity-transition": { duration: 1800 }, "fill-extrusion-vertical-gradient": true } }, antes);
    map.addLayer({ id: "voo-reg-fita", type: "fill-extrusion", source: "voo-fita",
      paint: { "fill-extrusion-color": corFita(c), "fill-extrusion-base": ["+", 8, ["*", ["coalesce", ["feature-state", "h"], 0], ALTURA_REG_M]], "fill-extrusion-height": ["+", 40, ["*", ["coalesce", ["feature-state", "h"], 0], ALTURA_REG_M]],
        "fill-extrusion-opacity": 1, "fill-extrusion-opacity-transition": { duration: 1800 }, "fill-extrusion-vertical-gradient": false } }, antes);
    nomesFundo();
    etiquetas();
    if (O.ultima()) aplicarResposta(O.ultima(), O.rc());
  }

  /* prédios: os mesmos pedaços da ficha (/predios, altura medida pela PBH); sem eles, os do OpenFreeMap (render_height) */
  // um pedaço que falhou não era pedido de novo: o bairro ficava sem prédio (parecia preso no 2D). 404 não conta, é pedaço sem prédio
  var tDeNovo = 0, vezPred = 0, urlPred = "";
  function prediosDeNovo() {
    if (tDeNovo || vezPred >= 5) return;
    tDeNovo = setTimeout(function () { tDeNovo = 0; vezPred++; var f = map.getSource("voo-predios"); if (f) f.setTiles([urlPred + "&n=" + vezPred]); }, 1000 * Math.pow(2, vezPred));
  }
  function pedirMeta(n) {
    return fetch("/predios/meta.json").catch(function (e) { return { ok: false, status: 0 }; }).then(function (r) {
      return r.ok || r.status === 404 || n >= 3 ? r : new Promise(function (ok) { setTimeout(ok, 1500 * (n + 1)); }).then(function () { return pedirMeta(n + 1); });
    });
  }
  function predios(antes) {
    pedirMeta(0).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (meta) {
      urlPred = location.origin + "/predios/{z}/{x}/{y}.pbf?v=" + encodeURIComponent(meta.versao || "1");
      map.addSource("voo-predios", { type: "vector", minzoom: meta.zoom_min || meta.zoom, maxzoom: meta.zoom, bounds: meta.limites,
        tiles: [urlPred] });
      versaoPredios = encodeURIComponent(meta.versao || "1");
      fontePredios = "altura medida pela Prefeitura em 2015 ou estimada";
      zPred = meta.zoom_min || 14; camadaPredios("voo-predios", "predios", ["coalesce", ["get", "h"], 6], 0, antes, true);
      legenda();
    }).catch(function () {
      pedidoEstilo.then(function () {
      camadaPredios("openmaptiles", "building", ["coalesce", ["get", "render_height"], 6], ["coalesce", ["get", "render_min_height"], 0], antes);
      fontePredios = "contornos e alturas do OpenStreetMap; parte sem altura medida";
      legenda(); });
    });
  }
  var zPred = 14;   // bairro grande (ou tela de celular) enquadra abaixo do zoom 14: sem prédio ali, o "3D" era um mapa plano
  function camadaPredios(fonte, camadaFonte, altura, base, antes, comId) {
    try {
      if (comId) map.addLayer({ id: "voo-predios-lote", type: "fill-extrusion", source: fonte, "source-layer": camadaFonte, minzoom: zPred, filter: ["==", ID, -1],
        paint: { "fill-extrusion-height": altura, "fill-extrusion-base": 0, "fill-extrusion-opacity": 1, "fill-extrusion-vertical-gradient": true } }, map.getLayer("voo-reg") ? "voo-reg" : antes);
      if (comId) map.addLayer({ id: "voo-predios-perto", type: "fill-extrusion", source: fonte, "source-layer": camadaFonte, minzoom: zPred, filter: ["==", ID, -2],
        paint: { "fill-extrusion-height": altura, "fill-extrusion-base": 0, "fill-extrusion-opacity": 0.25 } }, map.getLayer("voo-reg") ? "voo-reg" : antes);
      map.addLayer({ id: "voo-predios", type: "fill-extrusion", source: fonte, "source-layer": camadaFonte, minzoom: zPred,
        paint: { "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], zPred - 0.05, 0, zPred + 0.2, altura], "fill-extrusion-base": ["interpolate", ["linear"], ["zoom"], zPred - 0.05, 0, zPred + 0.2, base],
          "fill-extrusion-opacity": 0, "fill-extrusion-vertical-gradient": true } }, map.getLayer("voo-reg") ? "voo-reg" : antes);
      plantaPrediosFundo();
      pintar(); verPredios(estado === "bairro" || estado === "lote");
    } catch (e) { /* sem prédios: o voo continua com os lotes no chão */ }
  }
  function pintar() {
    var c = cores();
    if (map.getLayer("voo-mascara0")) {
      [0, 1].forEach(function (n) {
        map.setPaintProperty("voo-contorno" + n, "line-color", c.linha);
        if (n === via && recNaTela) verVia(n, 1);
      });
      map.setPaintProperty("voo-bairros", "fill-color", comAlfa(c.lote, estado === "regiao" ? 1 : 0));
      map.setPaintProperty("voo-bairros-linha", "line-color", c.linha);
    }
    if (map.getLayer("voo-predios-lote")) map.setPaintProperty("voo-predios-lote", "fill-extrusion-color", cores().lote);
    if (map.getLayer("voo-predios")) {
      var cinza = ["interpolate", ["linear"], ["coalesce", ["get", "h"], ["get", "render_height"], 6], 3, c.baixo, 30, c.medio, 90, c.alto];
      if (map.getLayer("voo-predios-perto")) map.setPaintProperty("voo-predios-perto", "fill-extrusion-color", c.medio);
      map.setPaintProperty("voo-predios", "fill-extrusion-color", fontePredios.indexOf("Prefeitura") >= 0
        ? ["interpolate", ["linear"], ["coalesce", ["feature-state", "v"], 0], 0, cinza, 1, ["interpolate", ["linear"], ["coalesce", ["feature-state", "s"], 0], 0, escuro() ? "#8A5446" : "#DDA58F", 1, c.lote]] : cinza);
      if (O.semFiltro() && fontePredios.indexOf("Prefeitura") >= 0) map.setPaintProperty("voo-predios", "fill-extrusion-color", cinza);
    }
    if (map.getLayer("voo-lote-sel")) { map.setPaintProperty("voo-lote-sel", "line-color", c.linha); map.setPaintProperty("voo-lote-sel-f", "fill-color", c.lote); }
    if (map.getLayer("voo-lotes-sim")) opLotes(fatorLotes);
    if (map.getLayer("voo-reg-fita")) map.setPaintProperty("voo-reg-fita", "fill-extrusion-color", corFita(c));
    if (map.getLayer("voo-reg")) map.setPaintProperty("voo-reg", "fill-extrusion-color", corReg(c));
    corRegionais();
  }
  function legenda() {
    var t = O.semFiltro() ? "Todos os lotes, sem filtro" : estado === "cidade" ? '<i class="esc"></i> mais forte = mais lotes respondem'
      : (estado === "regiao" ? '<i class="esc"></i> mais forte = mais lotes no bairro' : '<i class="aceso"></i> lotes que respondem');
    $("voo-legenda").innerHTML = t; nomesFundo();
    $("voo-fonte").textContent = fontePredios ? " (" + fontePredios + ")" : "";
  }

  /* ---------- etiquetas das regionais (botões: dá para usar com teclado) ---------- */
  function etiquetas() {
    nomesReg.forEach(function (nome) {
      var aneis = aneisDaRegional(nome), maior = aneis.reduce(function (m, a) { return a.length > m.length ? a : m; }, []);
      var b = document.createElement("button");
      b.type = "button"; b.className = "voo-rot"; b.innerHTML = "<b>" + nome + "</b><span>—</span>";
      b.setAttribute("aria-label", "Voar até a regional " + nome);
      b.addEventListener("click", function (e) { e.stopPropagation(); ultimoClique = performance.now(); avisarPainel("regional", { nome: nome }); irRegional(nome); });
      b.addEventListener("mouseenter", function () { realcar(nome, "mapa"); });
      b.addEventListener("mouseleave", function () { realcar(null, "mapa"); });
      b.addEventListener("focus", function () { realcar(nome, "mapa"); }); b.addEventListener("blur", function () { realcar(null, "mapa"); });
      rotulos[nome] = { el: b, mk: new maplibregl.Marker({ element: b, anchor: "center" }).setLngLat(centroArea(maior)).addTo(map) };
      b.setAttribute("aria-label", "Voar até a regional " + nome);
    });
  }

  /* ---------- a resposta de 02 chega (pergunta nova, regional nova, filtro novo) ---------- */
  function aplicarResposta(m, rc) {
    ultimaM = m;
    if (rc) ultimaRc = rc;
    if (!map || !regGeo) return;
    tirarFora();
    if (neutro !== O.semFiltro()) { neutro = O.semFiltro(); try { pintar(); } catch (e) {} }
    corRegionais();
    legenda();
    if (esperaReg) return void setTimeout(esperaReg, 0);
    // painel → mapa: mudou o lugar (frase, lista, bairro, link), a câmera vai junto
    if (carregou && chaveL(O.lugarAtual()) !== lugarMapa) return irLugar(O.lugarAtual());
    rotuloVoltar();
    if (estado === "regiao") pintarBairros(); else if (estado !== "cidade") recontarLotes();
  }
  var lugarMapa = "", antesLote = null, tSobe = 0, neutro = false;
  function chaveL(l) { return l ? l.tipo + ":" + l.nome : ""; }
  function irLugar(l) {
    lugarMapa = chaveL(l);
    if (!l) { if (estado !== "cidade") voltarCidade(false); rotuloVoltar(); return; }
    interromper();
    if (l.tipo === "regional") voarRegional(l.nome); else voarBairro(l.nome);
  }
  // um pedido novo do painel vale mais que o voo em andamento
  function interromper() { tirarFora(); clearTimeout(tSobe); vez++; voando = false; if (map.isMoving()) map.stop(); }
  function voarBairro(nome) {
    voando = true;
    bairros().then(function (j) {
      var l = O.lugarAtual(); if (!l || l.tipo !== "bairro" || l.nome !== nome) return;
      var aneis = aneisDe(j[nome]);
      if (!aneis.length) { voando = false; passo("Não tenho o contorno de " + nome + "."); return; }
      pararGiro(); fecharCartao(false);
      estado = "bairro"; regSel = null; nomesTrecho = nome; voando = true;
      cel.classList.add("voo-perto"); $("voo-voltar").hidden = false; rotuloVoltar(); legenda();
      subirRegionais(0, 900); blocos(false);
      limparRecorte(); recortar(aneis); recorteCods = []; filtroAcesos();
      // os quadrados de 1 km que cobrem o bairro (no máximo 9, do meio para fora)
      var c = caixaDe(aneis), mx = (c[0] + c[2]) / 2, my = (c[1] + c[3]) / 2, qs = O.quadrados(), lista = [];
      qs.forEach(function (q, i) { if (q[3] < c[2] && q[5] > c[0] && q[4] < c[3] && q[6] > c[1]) lista.push([Math.hypot((q[3] + q[5]) / 2 - mx, (q[4] + q[6]) / 2 - my), i]); });
      lista = lista.sort(function (a, b) { return a[0] - b[0]; }).slice(0, MAX_QUADRADOS).map(function (x) { return x[1]; });
      ordemQuads = lista; kAlvo = lista.length ? lista[0] : -1; quads = {}; codsQ = {};
      adiantarPredios([mx, my]);
      verPredios(false);
      camera(aneis, 50, 12.6, 16.4, VOO_BAIRRO_MS, function () { contarAcesos(); verPredios(true); });
      var carga = Promise.all(lista.map(function (k) { return carregarQuadrado(k); }));
      // acendem assim que chegam, ainda com a câmera a caminho (esperar o pouso somava os 2,4 s do voo à espera dos arquivos)
      carga.then(function () { if (estado !== "bairro" || nomesTrecho !== nome) return; acender(true); contarAcesos(); });
    });
  }
  function rotuloVoltar() {
    var b = $("voo-voltar"); if (!b) return;
    var l = O.lugarAtual(), pai = l && l.tipo === "bairro" && O.regionalDe(l.nome), t = estado === "lote" ? "← " + (l ? l.nome : "Voltar") : pai ? "← " + pai : "← Belo Horizonte";
    if (b.textContent !== t) b.textContent = t;
  }
  // "voltar" recua um nível por vez: lote → onde estava → regional → cidade
  function recuar() {
    if (estado === "lote") return fecharCartao(true);
    var l = O.lugarAtual();
    if (l && l.tipo === "bairro") return O.lugar(O.regionalDe(l.nome));
    if (l) return O.lugar(null);
    voltarCidade(false);
  }
  function proporcoes() {
    var rc = ultimaRc, out = {};
    if (!rc) return out;
    // "parecidos com o da ficha": a conta já é só entre os parecidos, a porcentagem daria 100% ou 0%; vale a quantidade
    var ref = O.ref(), base = ref ? rc.por : rc.pct, max = Math.max.apply(null, base.concat([0.0001]));
    if (O.semFiltro()) { nomesReg.forEach(function (n, j) { out[n] = { a: 0.2, pct: rc.pct[j], por: rc.por[j], txt: rc.por[j].toLocaleString("pt-BR") }; }); return out; }   // sem filtro, todas no mesmo tom
    nomesReg.forEach(function (n, j) { out[n] = { a: rc.por[j] ? 0.12 + 0.88 * Math.sqrt(base[j] / max) : 0, pct: rc.pct[j], por: rc.por[j], txt: ref ? rc.por[j].toLocaleString("pt-BR") : fmtPct(rc.pct[j]) }; });
    return out;
  }
  var fmtPct = function (x) { if (x > 0 && x < 0.1) return "< 0,1%"; return x.toLocaleString("pt-BR", { maximumFractionDigits: x < 10 ? 1 : 0 }) + "%"; };
  function corRegionais() {
    if (!regGeo || !map.getSource("voo-reg")) return;
    var p = proporcoes(), lugar = O.lugarAtual();
    // v6: os blocos sobem ou descem até a nova proporção, e a cor acompanha (a mudança de filtro se vê no mapa)
    var de = regGeo.features.map(function (f) { return f.properties.a || 0; });
    var para = regGeo.features.map(function (f) { return (p[f.properties.nome] || { a: 0 }).a; });
    cancelAnimationFrame(animCor);
    var t0 = performance.now() - (estado === "cidade" ? 0 : MUDA_MS);      // dentro do bairro os blocos estão escondidos: vão direto ao valor final
    (function passoC(t) {
      var k = Math.min(1, (Math.max(t, performance.now()) - t0) / MUDA_MS), e = suave(k);
      regGeo.features.forEach(function (f, j) { f.properties.a = de[j] + (para[j] - de[j]) * e; });
      try { alturaRegionais(); } catch (er) { return; }
      if (k < 1) animCor = requestAnimationFrame(passoC);
    })(t0);
    nomesReg.forEach(function (n) {
      var r = rotulos[n]; if (!r) return;
      var v = p[n];
      var novo = v ? v.txt : "—", sp = r.el.querySelector("span");
      if (sp.textContent !== novo) { sp.textContent = novo; r.el.classList.remove("mudou"); void r.el.offsetWidth; r.el.classList.add("mudou"); }
      r.el.classList.toggle("sel", !!(lugar && lugar.tipo === "regional" && lugar.nome === n));
      r.el.classList.toggle("zero", !!v && !v.por);
    });
    alturaRegionais();
  }
  function blocos(ver) {
    if (!map.getLayer("voo-reg")) return;
    map.setPaintProperty("voo-reg", "fill-extrusion-opacity-transition", { duration: ver ? 1600 : 320, delay: 0 });
    map.setPaintProperty("voo-reg", "fill-extrusion-opacity", ver ? 0.92 : 0);
    map.setPaintProperty("voo-reg-fita", "fill-extrusion-opacity-transition", { duration: ver ? 1600 : 320, delay: 0 });
    map.setPaintProperty("voo-reg-fita", "fill-extrusion-opacity", ver ? 1 : 0);
  }
  // "r" (0 a 1) é o mouse em cima: o mesmo tom, mais claro
  function corReg(c) {
    var claro = escuro() ? [255, 214, 196] : [255, 250, 240], e = function (t) { return ["interpolate", ["linear"], ["coalesce", ["feature-state", "a"], 0], 0, mistura(c.base, claro, t), 1, mistura(c.forte, claro, t)]; };
    return ["interpolate", ["linear"], ["coalesce", ["feature-state", "r"], 0], 0, e(0), 1, e(escuro() ? 0.16 : 0.28)];
  }
  function corFita(c) {
    var f = escuro() ? ["#8A7A70", "#FFF1E6"] : ["#8C5B4C", c.linha];
    return ["interpolate", ["linear"], ["coalesce", ["feature-state", "r"], 0], 0, f[0], 1, f[1]];
  }
  /* realce que acende e apaga em 0,2 s, pelo estado (barato) */
  var brilhos = {};
  function brilho(fontes, id, prop, para) {
    var k = fontes[0] + "|" + id + "|" + prop, b = brilhos[k] || (brilhos[k] = { v: 0, q: 0 }), de = b.v, t0 = performance.now();
    cancelAnimationFrame(b.q);
    (function p(t) {
      var e = Math.max(0, Math.min(1, (t - t0) / 200)); b.v = de + (para - de) * e;
      var st = {}; st[prop] = b.v;
      try { fontes.forEach(function (f) { map.setFeatureState({ source: f, id: id }, st); }); } catch (er) { return; }
      if (e < 1) b.q = requestAnimationFrame(p); else if (!para) delete brilhos[k];
    })(t0);
  }
  /* os nomes de bairro e de cidade do fundo: dentro de uma regional ou de um bairro quem nomeia é a gente (os do fundo se sobrepunham) */
  var FUNDO = ["label_other", "label_village", "label_town", "label_city", "label_city_capital", "airport"], RUAS = ["highway-name-path", "highway-name-minor", "highway-name-major", "waterway_line_label", "water_name_point_label", "water_name_line_label"];
  function nomesFundo() {
    FUNDO.concat(RUAS).forEach(function (id) {
      if (!map.getLayer(id)) return;
      var ver = RUAS.indexOf(id) >= 0 ? estado === "bairro" || estado === "lote" : id === "label_other" || id === "airport" ? (estado === "bairro" || estado === "lote") && !recorte : id === "label_city" || id === "label_city_capital" ? false : estado === "cidade";
      map.setPaintProperty(id, "text-opacity-transition", { duration: 500, delay: 0 }); map.setPaintProperty(id, "text-opacity", ver ? 1 : 0);
      if (map.getLayoutProperty(id, "icon-image")) map.setPaintProperty(id, "icon-opacity", ver ? 1 : 0);
    });
  }
  function alturaRegionais() {
    // só o ESTADO de cada regional muda (a = cor, h = altura). Antes cada quadro trocava a regra ou os dados da camada, e o mapa refazia
    // os blocos 60 vezes por segundo (medido em 24/12/2026)
    if (!map.getLayer("voo-reg")) return;
    regGeo.features.forEach(function (f) {
      var n = f.properties.nome, h = (f.properties.a || 0) * fatorReg;
      alturas[n] = h; map.setFeatureState({ source: "voo-reg", id: n }, { a: f.properties.a || 0, h: h }); map.setFeatureState({ source: "voo-fita", id: n }, { h: h });
    });
    erguerEtiquetas();
  }
  // a etiqueta fica no topo do bloco, não no chão embaixo dele
  var alturas = {};
  function erguerEtiquetas() {
    var mpp = 78271.517 * Math.cos(map.getCenter().lat * Math.PI / 180) / Math.pow(2, map.getZoom()), k = Math.sin(map.getPitch() * Math.PI / 180) * ALTURA_REG_M / mpp;
    Object.keys(rotulos).forEach(function (n) { rotulos[n].mk.setOffset([0, -Math.round((alturas[n] || 0) * k)]); });
  }
  // a mesma fronteira aparece no Hipercentro e na Centro-Sul, que aqui são uma regional só: o trecho comum não ganha linha
  function fitas() {
    var hip = {}, cs = {}, ch = function (p) { return p[0].toFixed(4) + "," + p[1].toFixed(4); };
    O.regJ.regionais.forEach(function (r, i) { var d = O.regNomes[i] === "Hipercentro" ? hip : O.regNomes[i] === "Centro-Sul" ? cs : null; if (d) r.aneis.forEach(function (a) { a.forEach(function (p) { d[ch(p)] = 1; }); }); });
    return O.regJ.regionais.map(function (r, i) {
      var nome = O.regNomes[i], outro = nome === "Hipercentro" ? cs : nome === "Centro-Sul" ? hip : null, qs = [];
      r.aneis.forEach(function (a) { fita(a, 48).forEach(function (q) { if (outro && outro[ch(q[0][0])] && outro[ch(q[0][1])]) return; qs.push(q); }); });
      return { type: "Feature", properties: { nome: nome === "Hipercentro" ? "Centro-Sul" : nome }, geometry: { type: "MultiPolygon", coordinates: qs } };
    });
  }
  // sobe/desce os blocos (a transição nativa não anima valores que dependem do dado)
  function subirRegionais(alvo, ms) {
    cancelAnimationFrame(animReg);
    var de = fatorReg, t0 = performance.now();
    (function passo(t) {
      var k = Math.min(1, (t - t0) / ms);
      fatorReg = de + (alvo - de) * suave(k);
      try { alturaRegionais(); } catch (e) { return; }
      if (k < 1) animReg = requestAnimationFrame(passo);
    })(t0);
  }

  /* ---------- toques ---------- */
  var ultimoClique = -1e9, giroAlvo = null;
  // o que há debaixo do dedo: o prédio primeiro (tapa o chão atrás dele; o id do prédio é o número do lote), depois o lote
  function loteSob(pt, tol) {
    var caixa = [[pt.x - tol, pt.y - tol], [pt.x + tol, pt.y + tol]];
    if (map.getLayer("voo-predios-lote")) {
      var pr = map.queryRenderedFeatures(caixa, { layers: ["voo-predios-lote", "voo-predios"] });
      for (var n = 0; n < pr.length; n++) { var lf = lotePorPredio(+pr[n].id) || lotePorCod(+pr[n].id); if (lf) return { lote: lf }; }
      if (pr.length) return { predio: true };
    }
    var l = map.queryRenderedFeatures(caixa, { layers: ["voo-lotes-alvo"] }).map(function (f) { return loteDe(f.properties.i); }).filter(Boolean);
    return l.length ? { lote: l[0] } : null;
  }
  /* lote fora do filtro: o aviso vem ANTES de abrir. Com mouse, ao passar por cima; no dedo, no primeiro toque */
  var popF = null, foraI = null;
  function avisoFora(lf, ll, fixo) {
    var p = lf.properties;
    if (!popF) popF = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "voo-pop voo-fora", offset: 14, focusAfterOpen: false });
    if (foraI !== p.i || fixo) {
      var d = document.createElement("div"); d.innerHTML = "<b>Fora do filtro</b>" + (fixo ? '<button type="button">Ver este lote mesmo assim</button>' : "<span>clique para ver mesmo assim</span>");
      if (fixo) d.querySelector("button").addEventListener("click", function (e) { e.stopPropagation(); tirarFora(); irLote(p.i, [p.x, p.y], p.cod); });
      popF.setDOMContent(d);
    }
    foraI = p.i; popF.setLngLat(ll); if (!popF.isOpen()) popF.addTo(map);
    popF.getElement().classList.toggle("fixo", !!fixo);
  }
  function tirarFora() { foraI = null; if (popF) popF.remove(); }
  function clique(e) {
    // o segundo clique de um clique duplo cai em outra coisa, porque a câmera já saiu do lugar. Fora isso, clicar no meio do voo vale
    if (performance.now() - ultimoClique < 450) return;
    var aceito = function () { ultimoClique = performance.now(); };
    if (estado === "cidade") {
      var r = map.queryRenderedFeatures(e.point, { layers: ["voo-reg"] });
      if (r.length) { aceito(); avisarPainel("regional", { nome: r[0].properties.nome }); irRegional(r[0].properties.nome); }
      return;
    }
    if (estado === "regiao") {
      var b = map.queryRenderedFeatures(e.point, { layers: ["voo-bairros"] });
      if (b.length) { aceito(); realcarBairro(null); O.lugar(b[0].properties.nome); }
      return;
    }
    var q = loteSob(e.point, celular ? 10 : 3); if (!q) return;
    if (!q.lote) return tirarFora();
    var p = q.lote.properties; if (estado === "lote" && p.i === selI) return;
    if (p.fora && O.toque && foraI !== p.i) { aceito(); avisoFora(q.lote, e.lngLat, true); acenderSob(p.i); return; }
    tirarFora(); aceito(); irLote(p.i, [p.x, p.y], p.cod);
  }
  var tAviso = 0;
  function passo(t) {
    var p = $("voo-passo"); p.textContent = celular ? t : t.replace(/\bToque\b/g, "Clique").replace(/\btoque\b/g, "clique");
    clearTimeout(tAviso);
    var av = /^(Contando|Não tenho|Nenhum|Esse prédio|Use as setas)/.test(t);
    if (/^Contando/.test(t)) { p.classList.remove("aviso"); tAviso = setTimeout(function () { p.classList.add("aviso"); }, 600); return; }   // só se demorar
    p.classList.toggle("aviso", av); if (av) tAviso = setTimeout(function () { p.classList.remove("aviso"); }, 4200);
  }

  /* ---------- recorte (24/12, como no Radar): escolheu bairro ou regional, só ele aparece, com contorno ---------- */
  var recorte = null, recorteCods = null, geoBairros = null, pedidoBairros = null, popB = null;
  var tres = true; try { tres = sessionStorage.getItem("onde3d") !== "0"; localStorage.removeItem("onde3d"); } catch (e) {}   // só nesta visita: guardado para sempre, um clique em 2D deixava o mapa plano em todas as visitas seguintes
  function P(p) { return tres ? p : 0; }
  function bairros() {
    return pedidoBairros || (pedidoBairros = fetch("/static/onde-bairros.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { geoBairros = j; return j; }).catch(function () { pedidoBairros = null; return {}; }));
  }
  function aneisDe(g) { return !g ? [] : g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map(function (p) { return p[0]; }); }
  function areaDe(a) { var s = 0; for (var i = 1; i < a.length; i++) s += a[i - 1][0] * a[i][1] - a[i][0] * a[i - 1][1]; return Math.abs(s); }
  function caixaDe(aneis) {
    var c = [180, 90, -180, -90];
    aneis.forEach(function (r) { r.forEach(function (p) { c[0] = Math.min(c[0], p[0]); c[1] = Math.min(c[1], p[1]); c[2] = Math.max(c[2], p[0]); c[3] = Math.max(c[3], p[1]); }); });
    return c;
  }
  var VAZIO = { type: "FeatureCollection", features: [] };
  // duas vias (0 e 1): o recorte novo aparece enquanto o antigo se desfaz. Vários pedidos no mesmo instante valem só o último.
  var via = 0, pedidoRec = false, recNaTela = null, tBairros = 0;
  function paraFundo(a) { return escuro() ? "rgba(20,19,17," + a + ")" : "rgba(241,237,227," + a + ")"; }
  function recortar(aneis) {
    recorte = aneis && aneis.length ? aneis : null;
    if (pedidoRec) return; pedidoRec = true;
    Promise.resolve().then(aplicarRecorte);
  }
  function aplicarRecorte() {
    pedidoRec = false;
    if (!map.getSource("voo-mascara0") || recorte === recNaTela) return;
    var antiga = via; recNaTela = recorte;
    if (recorte) {
      via = 1 - via;
      var mundo = [[-48, -23], [-40, -23], [-40, -17], [-48, -17], [-48, -23]];
      map.getSource("voo-mascara" + via).setData({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [mundo].concat(recorte) } });
      map.getSource("voo-contorno" + via).setData({ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: semDivisa(recorte) } });
      verVia(via, 1);
    } else verVia(via, 0);
    if (recorte && antiga !== via) verVia(antiga, 0);
  }
  // a divisa entre dois pedaços do mesmo lugar (Hipercentro e Centro-Sul) não é contorno
  function semDivisa(aneis) {
    if (aneis.length < 2) return aneis;
    var ch = function (p) { return p[0].toFixed(4) + "," + p[1].toFixed(4); }, quem = {}, out = [];
    aneis.forEach(function (a, n) { a.forEach(function (p) { (quem[ch(p)] = quem[ch(p)] || {})[n] = 1; }); });
    aneis.forEach(function (a, n) {
      var l = [], comum = function (p) { return Object.keys(quem[ch(p)]).some(function (x) { return +x !== n; }); };
      for (var i = 1; i < a.length; i++) {
        if (comum(a[i - 1]) && comum(a[i])) { if (l.length) out.push(l); l = []; continue; }
        if (!l.length) l.push(a[i - 1]); l.push(a[i]);
      }
      if (l.length) out.push(l);
    });
    return out;
  }
  function verVia(n, v) {
    map.setPaintProperty("voo-mascara" + n, "fill-color", paraFundo(v ? 0.84 : 0));
    map.setPaintProperty("voo-contorno" + n, "line-opacity", v);
  }
  function verBairros(v) {
    var c = cores();
    map.setPaintProperty("voo-bairros", "fill-color", comAlfa(c.lote, v));
    map.setPaintProperty("voo-bairros-linha", "line-opacity", v * 0.45);
  }
  function porBairros(dados) {
    clearTimeout(tBairros);
    map.getSource("voo-bairros").setData(dados);
    criarNomes(dados.features.filter(function (f) { return f.properties.q; }).map(function (f) {
      var m = aneisDe(f.geometry).reduce(function (a, b) { return areaDe(b) > areaDe(a) ? b : a; });
      return { nome: f.properties.nome, q: f.properties.q, txt: f.properties.q.toLocaleString("pt-BR"), p: centroArea(m) };
    }));
    tBairros = setTimeout(function () { verBairros(1); }, 60);
  }
  function limparRecorte() {
    recortar(null); recorteCods = null;   // o filtro dos prédios muda ao entrar no próximo lugar: refazê-lo aqui ocupava o mapa bem na hora de pintar os bairros
    if (map.getSource("voo-bairros")) {
      verBairros(0); clearTimeout(tBairros);
      tBairros = setTimeout(function () { map.getSource("voo-bairros").setData(VAZIO); }, FADE_MS);
    }
    realcarBairro(null); tirarNomes();
  }
  /* o nome e a quantidade dos bairros, na letra do site. Só com a câmera parada, os de mais lotes primeiro, e quem encostaria em outro não entra */
  var nomes = [], tNomes = 0;
  function tirarNomes() { clearTimeout(tNomes); nomes.forEach(function (x) { x.el.classList.remove("ver"); setTimeout(function () { x.mk.remove(); }, 350); }); nomes = []; }
  function criarNomes(lista) {
    tirarNomes();
    lista.slice().sort(function (a, b) { return b.q - a.q; }).slice(0, 40).forEach(function (d) {
      var e = document.createElement("div"); e.className = "voo-nome"; e.setAttribute("aria-hidden", "true");
      var i = document.createElement("i"), b = document.createElement("b"), s = document.createElement("span");
      b.textContent = d.nome; s.textContent = d.txt; i.appendChild(b); i.appendChild(s); e.appendChild(i);
      nomes.push({ nome: d.nome, el: i, mk: new maplibregl.Marker({ element: e, anchor: "center" }).setLngLat(d.p).addTo(map), p: d.p });
    });
    arrumarNomes();
  }
  function arrumarNomes() {
    clearTimeout(tNomes); if (!nomes.length) return;
    if (map.isMoving() || estado !== "regiao") { tNomes = setTimeout(arrumarNomes, 120); return; }
    var usados = [], teto = celular ? 7 : 16, f = folga(), W = el.clientWidth, H = el.clientHeight, m = celular ? 3 : 7;
    nomes.forEach(function (x) {
      var p = map.project(x.p), w = x.el.offsetWidth / 2 + m, h = x.el.offsetHeight / 2 + m, c = [p.x - w, p.y - h, p.x + w, p.y + h];
      var cabe = usados.length < teto && c[0] > f.left - 20 && c[2] < W - f.right + 14 && c[1] > 0 && c[3] < H - f.bottom + 20 && !usados.some(function (u) { return c[0] < u[2] && c[2] > u[0] && c[1] < u[3] && c[3] > u[1]; });
      if (cabe) usados.push(c); x.el.classList.toggle("ver", cabe);
    });
  }
  // um bairro aceso por vez, no mapa e na lista do painel. Com o ponto do mouse, a etiqueta diz nome e quantidade (os pequenos não têm nome escrito)
  var bairroR = null;
  function realcarBairro(nome, ll) {
    if (nome && (estado !== "regiao" || !geoBairros)) nome = null;
    if (nome && ll) {
      if (!popB) popB = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "voo-pop", offset: 14, anchor: "bottom" });
      if (bairroR !== nome || !popB.isOpen()) { var m = ultimaM, k = O.meta.dicts.bairros.indexOf(nome), q = k >= 0 && m ? m.livre[k] : 0; popB.setText(nome + " · " + q.toLocaleString("pt-BR") + (q === 1 ? " lote" : " lotes")); }
      popB.setLngLat(ll); if (!popB.isOpen()) popB.addTo(map);
    } else if (popB) popB.remove();
    if (nome === bairroR) return;
    if (bairroR) brilho(["voo-bairros"], bairroR, "r", 0);
    bairroR = nome; nomes.forEach(function (x) { x.el.classList.toggle("realce", x.nome === nome); });
    if (nome) brilho(["voo-bairros"], nome, "r", 1);
    document.querySelectorAll("#v6-painel [data-bairro]").forEach(function (x) { x.classList.toggle("mapa-realce", x.getAttribute("data-bairro") === nome); });
  }
  // o lote debaixo do mouse ganha contorno
  var loteR = null;
  function acenderSob(i) {
    if (i === loteR) return;
    if (loteR != null) brilho(["voo-lotes"], loteR, "s", 0);
    loteR = i; if (i != null) brilho(["voo-lotes"], i, "s", 1);
  }
  // os prédios entram juntos num fade, quando os pedaços da tela já chegaram (antes brotavam de quadrado em quadrado)
  var tPredios = 0, prediosVer = false;
  // só a opacidade muda: esconder a camada ("visibility") fazia o mapa refazer todos os prédios bem na troca de lugar
  function verPredios(v, desde) {
    clearTimeout(tPredios);
    prediosVer = v;
    if (!map.getLayer("voo-predios")) { if (v) tPredios = setTimeout(function () { verPredios(true); }, 300); return; }
    if (v) {
      if (!desde) { desde = performance.now(); filtroAcesos(); tPredios = setTimeout(function () { verPredios(true, desde); }, 150); return; }
      var src = map.getSource("voo-predios") ? "voo-predios" : "openmaptiles";
      if (!map.isSourceLoaded(src) && performance.now() - desde < 2500) { tPredios = setTimeout(function () { verPredios(true, desde); }, 120); return; }
    }
    map.setPaintProperty("voo-predios", "fill-extrusion-opacity-transition", { duration: v ? 800 : 250, delay: 0 });
    map.setPaintProperty("voo-predios", "fill-extrusion-opacity", v ? 0.9 : 0);
  }
  function camadasRecorte(antes, c) {
    var tr = { duration: FADE_MS, delay: 0 };
    ["voo-mascara0", "voo-mascara1", "voo-contorno0", "voo-contorno1", "voo-bairros"].forEach(function (id) { map.addSource(id, { type: "geojson", data: VAZIO, promoteId: "nome", maxzoom: 13, tolerance: 0.2 });   // sem redesenhar a cada degrau de zoom do voo
      });
    map.addLayer({ id: "voo-bairros", type: "fill", source: "voo-bairros", paint: { "fill-color": comAlfa(c.lote, 0), "fill-color-transition": tr, "fill-opacity": ["interpolate", ["linear"], ["coalesce", ["feature-state", "r"], 0], 0, ["get", "a"], 1, ["+", 0.08, ["*", 0.72, ["get", "a"]]]] } }, antes);
    map.addLayer({ id: "voo-bairros-linha", type: "line", source: "voo-bairros", paint: { "line-color": c.linha, "line-width": 1, "line-opacity": 0, "line-opacity-transition": tr } }, antes);
    [0, 1].forEach(function (n) {
      map.addLayer({ id: "voo-mascara" + n, type: "fill", source: "voo-mascara" + n, paint: { "fill-color": paraFundo(0), "fill-color-transition": tr } }, antes);
    });
    [0, 1].forEach(function (n) {
      map.addLayer({ id: "voo-contorno" + n, type: "line", source: "voo-contorno" + n, paint: { "line-color": c.linha, "line-width": 2.6, "line-opacity": 0, "line-opacity-transition": tr } }, antes);
    });
    map.addLayer({ id: "voo-bairros-realce", type: "line", source: "voo-bairros", layout: { "line-join": "round" }, paint: { "line-color": c.lote, "line-width": 3, "line-opacity": ["coalesce", ["feature-state", "r"], 0] } }, antes);
    map.addLayer({ id: "voo-lote-sob", type: "line", source: "voo-lotes", layout: { "line-join": "round" }, paint: { "line-color": c.linha, "line-width": 2.6, "line-opacity": ["coalesce", ["feature-state", "s"], 0] } }, antes);
  }
  function camera(aneis, pitch, zmin, zmax, ms, fim) {
    voar(Object.assign(enquadrar([].concat.apply([], aneis), P(pitch), 0, zmin, zmax), { duration: ms, curve: 1.4 }), fim);
  }
  // a regional: o contorno dela e os bairros dentro, mais fortes onde mais lotes respondem
  function pintarBairros() {
    if (estado !== "regiao" || !geoBairros) return;
    var m = ultimaM || O.ultima(), nomes = O.meta.dicts.bairros, feats = [], max = 0.0001;
    Object.keys(geoBairros).forEach(function (n) {
      var an = aneisDe(geoBairros[n]); if (!an.length) return;
      var ct = centroAnel(an[0]); if (!recorte || !dentro(ct[0], ct[1], recorte)) return;
      var k = nomes.indexOf(n), tot = k >= 0 && m ? m.basePB[k] : 0, q = k >= 0 && m ? m.livre[k] : 0;
      var p = O.ref() ? q : tot ? q / tot : 0;
      feats.push({ type: "Feature", properties: { nome: n, q: q, p: p }, geometry: geoBairros[n] });
      max = Math.max(max, p);
    });
    feats.forEach(function (f) { f.properties.a = O.semFiltro() ? 0.14 : f.properties.q ? 0.14 + 0.66 * Math.sqrt(f.properties.p / max) : 0.02; });
    porBairros({ type: "FeatureCollection", features: feats });
  }
  /* ---------- 2. da cidade ao bairro ---------- */
  // o destino sai da resposta JÁ filtrada pela regional (um quadrado da divisa pode ter os lotes contados na vizinha)
  var esperaReg = null;
  var tEspera = 0;
  function irRegional(nome) {
    if (!carregou) return;
    clearTimeout(tEspera); esperaReg = null;       // clicou em outra antes de a primeira responder: vale a última
    var lugar = O.lugarAtual();
    if (lugar && lugar.tipo === "regional" && lugar.nome === nome) return voarRegional(nome);
    passo("Contando os lotes da regional " + nome + "…");
    esperaReg = function () { clearTimeout(tEspera); esperaReg = null; var l = O.lugarAtual(); if (l && l.tipo === "regional" && l.nome === nome) voarRegional(nome); else if (chaveL(l) !== lugarMapa) irLugar(l); };
    tEspera = setTimeout(function () { if (esperaReg) esperaReg(); }, 4000);
    O.lugar(nome);
  }
  function voarRegional(nome) {
    lugarMapa = "regional:" + nome;
    interromper(); pararGiro(); fecharCartao(false); acender(false); verPredios(false);
    estado = "regiao"; regSel = nome; kAlvo = -1; nomesTrecho = "";
    cel.classList.add("voo-perto"); $("voo-voltar").hidden = false;
    subirRegionais(0, 700); blocos(false);
    limparRecorte(); recortar(aneisDaRegional(nome)); ordemQuads = []; redesenharLotes(); rotuloVoltar(); legenda();
    camera(recorte, 30, 9.6, 13.4, VOO_REG_MS, function () { if (estado === "regiao") passo("Regional " + nome + " · toque num bairro"); });
    bairros().then(pintarBairros);
  }
  var versaoPredios = null;
  function adiantarPredios(c) {
    if (!versaoPredios) return;
    var n = 16384, r = c[1] * Math.PI / 180;
    var x = Math.floor((c[0] + 180) / 360 * n), y = Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n);
    [[0, 0], [1, 0], [0, -1], [1, -1], [-1, 0], [0, 1]].forEach(function (d) {
      fetch("/predios/14/" + (x + d[0]) + "/" + (y + d[1]) + ".pbf?v=" + versaoPredios).catch(function () {});
    });
  }
  var aceso = false, fatorLotes = 0, animLotes = 0;
  function comAlfa(hex, a) { var n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + a.toFixed(3) + ")"; }
  /* com um lote escolhido, os outros que respondem recuam para um tom fraco: na tela, como na ficha, o vermelho é o do lote */
  var foco = 1, animFoco = 0, tTom = [];
  // pelo ESTADO de cada prédio (barato): trocar a regra de cor mandava o mapa refazer todos os prédios no meio do voo
  function tomPredios(t) { idsAcesos.forEach(function (cod) { if (cod !== codSel) poePred(cod, 1 - t); }); }
  // o prédio escolhido fica na cor de terra na hora (o filtro que o separa dos vizinhos demora mais num aparelho lento)
  var predS = -1;
  function pintarSel() {
    if (codSel === predS || !map.getLayer("voo-predios-lote")) return;
    var poe = function (cod, st) { try { map.setFeatureState({ source: "voo-predios", sourceLayer: "predios", id: cod }, st); } catch (e) {} };
    if (predS > 0) { poe(predS, { s: 0 }); poePred(predS, idsAcesos.indexOf(predS) >= 0 ? (foco < 0.5 ? 0 : 1) : 0); }
    predS = codSel; if (predS > 0) { poe(predS, { s: 1 }); poePred(predS, 1); }
  }
  function focar(sim) {
    var de = foco, para = sim ? 0.14 : 1, t0 = performance.now();
    if (de === para) return;
    cancelAnimationFrame(animFoco); tTom.forEach(clearTimeout);
    (function p(t) {
      var k = Math.max(0, Math.min(1, (t - t0) / FADE_MS)); foco = de + (para - de) * suave(k);
      try { opLotes(fatorLotes); } catch (e) { return; }
      if (k < 1) animFoco = requestAnimationFrame(p);
    })(t0);
    // a cor dos prédios depende de cada lote: três degraus (um por quadro refaria o mapa inteiro 60 vezes por segundo)
    tTom = (sim ? [0.35, 0.7, 1] : [0.7, 0.35, 0]).map(function (v, n) { return setTimeout(function () { try { tomPredios(v); } catch (e) {} }, 150 + n * 260); });
  }
  function opLotes(k) {
    // o fade geral vai no alfa da COR, que é um valor só para a camada. Mexer na opacidade (que depende de cada lote) a cada quadro fazia o
    // mapa refazer até 9 mil lotes 60 vezes por segundo durante 1,2 s (medido em 24/12/2026)
    var c = cores(), sf = O.semFiltro(), cor = sf ? c.loteFundo : c.lote, cheio = sf ? 0.16 : escuro() ? 0.5 : 0.42;   // sem filtro nada "acende": tom neutro
    map.setPaintProperty("voo-lotes-sim", "fill-color", comAlfa(cor, cheio * k * foco));
    map.setPaintProperty("voo-lotes-sim-borda", "line-color", comAlfa(cor, 0.95 * k * Math.min(1, foco * 2.5)));
    map.setPaintProperty("voo-lotes-nao", "line-color", comAlfa(c.loteFundo, 0.45 * k));
  }
  // os lotes do bairro aparecem e somem num fade (1,2 s), como na versão A
  function acender(on) {
    aceso = !!on;
    cancelAnimationFrame(animLotes);
    var de = fatorLotes, para = on ? 1 : 0, t0 = performance.now();
    (function passoL(t) {
      var k = Math.min(1, (t - t0) / 1200);
      fatorLotes = de + (para - de) * suave(k);
      try { opLotes(fatorLotes); } catch (e) { return; }
      if (k < 1) animLotes = requestAnimationFrame(passoL);
    })(t0);
  }
  // o quadrado do destino primeiro; os 8 vizinhos chegam depois (no máximo 9 na memória)
  function carregarVizinhanca(k) {
    var qs = O.quadrados(), q0 = qs[k], lista = [k];
    for (var j = 0; j < qs.length; j++) if (j !== k && Math.abs(qs[j][0] - q0[0]) <= 1 && Math.abs(qs[j][1] - q0[1]) <= 1) lista.push(j);
    ordemQuads = lista.slice(0, MAX_QUADRADOS);
    Object.keys(quads).forEach(function (kk) { if (ordemQuads.indexOf(+kk) < 0) delete quads[kk]; });
    var p0 = carregarQuadrado(k);
    ordemQuads.forEach(function (kk, n) {
      // os vizinhos só depois do pouso: durante o voo eles engasgavam a câmera e disputavam a fila do servidor
      if (n) (function esperar(ms) { setTimeout(function () { if (ordemQuads.indexOf(kk) < 0) return; if (voando) return esperar(150); carregarQuadrado(kk); }, ms); })(300 + n * 120);
    });
    return p0;
  }
  function carregarQuadrado(k, vez) {
    var q = O.quadrados()[k];
    return Promise.all([O.contornos(k), O.quadrado(k)]).then(function (r) {
      var c = r[0], sim = {}, af = afimDe(q), fs = [];
      var cods = r[1].cods || [];
      r[1].linhas.forEach(function (i, j) { sim[i] = cods[j] || 1; });
      Object.keys(c).forEach(function (li) {
        var aneis = c[li].map(function (a) { return a.map(af); });
        var ct = centroAnel(aneis[0]);
        fs.push({ type: "Feature", properties: { i: +li, c: sim[li] ? 1 : 0, cod: sim[li] || 0, x: ct[0], y: ct[1] }, geometry: { type: "Polygon", coordinates: aneis } });
      });
      var todos = r[1].todos || {};
      if (recorte) fs = fs.filter(function (f) { return dentro(f.properties.x, f.properties.y, recorte); });
      var fora = r[1].fora || {};
      fs.forEach(function (f) { f.properties.b = todos[f.properties.i] || 0; f.properties.fora = fora[f.properties.i] ? 1 : 0; });
      quads[k] = fs; codsQ[k] = r[1].cods || [];
      redesenharLotes();
      if (recorteCods) filtroPredios();
    }).catch(function () {      // não baixou: tenta de novo enquanto ainda for deste lugar (sem os lotes, os prédios deste trecho também não aparecem)
      vez = vez || 0; if (vez >= 4) return;
      return new Promise(function (ok) { setTimeout(ok, 900 * (vez + 1)); }).then(function () { if (ordemQuads.indexOf(k) >= 0 && !quads[k]) return carregarQuadrado(k, vez + 1); });
    });
  }
  var idsAcesos = [], codSel = -1, nomesTrecho = "";
  // o número que a pessoa vê é o dos lotes acesos na tela (até 9 quadrados de 1 km), não só o do quadrado do meio
  function contarAcesos() {
    if (estado !== "bairro" || voando || !nomesTrecho) return;
    var n = 0; ordemQuads.forEach(function (k) { (quads[k] || []).forEach(function (f) { if (f.properties.c) n++; }); });
    passo(nomesTrecho + " e arredores · " + n.toLocaleString("pt-BR") + (O.semFiltro() ? " lotes · toque num deles" : " lotes acesos · toque em qualquer lote"));
  }
  var velhos = new Map(), porI = new Map(), porCod = null;     // índices dos lotes na memória (antes cada movimento do mouse varria até 9 mil lotes)
  function lotePorCod(cod) {
    if (!porCod) { porCod = new Map(); porI.forEach(function (f) { if (f.properties.cod) porCod.set(f.properties.cod, f); }); }
    return porCod.get(cod) || null;
  }
  var tPred = 0, porB = null;
  function lotePorPredio(n) {   // qualquer lote, responda ou não
    if (!porB) { porB = new Map(); porI.forEach(function (f) { if (f.properties.b) porB.set(f.properties.b, f); }); }
    return porB.get(n) || null;
  }
  function filtroPredios() {   // junta os quadrados que chegam perto um do outro num filtro só
    var faltam = ordemQuads.some(function (k) { return !quads[k]; });      // cada filtro refaz todos os prédios da tela: um só, quando chegou tudo (ou a cada 0,9 s)
    clearTimeout(tPred); tPred = setTimeout(function () {
      if (!recorteCods) return;
      var visto = {}; ordemQuads.forEach(function (k) { (quads[k] || []).forEach(function (f) { if (f.properties.b) visto[f.properties.b] = 1; }); });
      recorteCods = Object.keys(visto).map(Number); filtroAcesos();
    }, faltam ? 900 : 60);
  }
  function filtroAcesos() {
    if (!map.getLayer("voo-predios-lote")) return;
    pintarSel();
    var f = ["all", ["!=", ID, codSel]];
    if (recorteCods) f.push(["match", ID, recorteCods.length ? recorteCods : [-2], true, false]);
    if (map.getLayer("voo-predios-perto")) {
      map.setFilter("voo-predios-perto", ["match", ID, perto.length ? perto : [-2], true, false]);
      if (perto.length) f.push(["match", ID, perto, false, true]);
    }
    map.setFilter("voo-predios", f);
    map.setFilter("voo-predios-lote", ["==", ID, codSel]);
  }
  var estLote = {}, estPred = {};   // o "v" atual de cada lote (por i) e de cada prédio (pelo número do lote)
  function poeLote(i, v) { estLote[i] = v; try { map.setFeatureState({ source: "voo-lotes", id: i }, { v: v }); } catch (e) {} }
  function poePred(cod, v) { estPred[cod] = v; if (!map.getLayer("voo-predios-lote")) return; try { map.setFeatureState({ source: "voo-predios", sourceLayer: "predios", id: cod }, { v: v }); } catch (e) {} }
  function loteDe(i) {
    return porI.get(i) || null;
  }
  function redesenharLotes() {
    setTimeout(contarAcesos, 0);
    var fs = [];
    ordemQuads.forEach(function (k) { if (quads[k]) fs = fs.concat(quads[k]); });
    porI = new Map(); porCod = null; porB = null; fs.forEach(function (f) { porI.set(f.properties.i, f); });
    if (map.getSource("voo-lotes")) map.getSource("voo-lotes").setData({ type: "FeatureCollection", features: fs });
    // estado inicial: aceso ou apagado, sem animação (o quadrado acabou de chegar)
    fs.forEach(function (f) { if (estLote[f.properties.i] !== f.properties.c) poeLote(f.properties.i, f.properties.c); });
    idsAcesos = []; ordemQuads.forEach(function (k) { if (codsQ[k]) idsAcesos = idsAcesos.concat(codsQ[k]); });
    var tom = foco < 0.5 ? 0 : 1;
    idsAcesos.forEach(function (cod) { if (estPred[cod] !== tom) poePred(cod, tom); });
    filtroAcesos();
  }
  /* Trocou o filtro: uma ONDA sai do meio da tela e cada lote acende ou apaga quando ela passa, em 3 degraus. Antes todos os lotes mudavam um
     pouco a cada quadro (27 vezes cada, até 9 mil lotes): caía para 12 quadros por segundo. Assim cada um muda 3 vezes, e só os que estão à vista. */
  var ONDA_MS = 700, DEGRAUS = 3, animMudaCtl = null;
  function mudar(lotesMud, predMud) {
    if (animMudaCtl) animMudaCtl();   // um filtro novo no meio: a animação anterior termina no ponto final
    var c = map.getCenter(), kx = Math.cos(c.lat * Math.PI / 180), itens = [], longe = 1e-9;
    function dist(f) { if (!f) return 0; var dx = (f.properties.x - c.lng) * kx, dy = f.properties.y - c.lat; return Math.sqrt(dx * dx + dy * dy); }
    lotesMud.forEach(function (m) { itens.push({ f: poeLote, id: m[0], de: m[1], para: m[2], d: dist(porI.get(m[0])), n: 0 }); });
    predMud.forEach(function (m) { itens.push({ f: poePred, id: m[0], de: m[1], para: m[2], d: dist(lotePorCod(m[0]) || velhos.get(m[0])), n: 0 }); });
    // a onda termina na borda do que se vê; o que está fora da tela muda junto com a borda
    var fora = 0, bd = map.getBounds(), raio = Math.max(1e-4, Math.min((bd.getEast() - bd.getWest()) * kx, bd.getNorth() - bd.getSouth()) * 0.55);
    // em batidas: cada mudança obriga a placa a receber de novo a tabela de cores do pedaço inteiro (a dos prédios é enorme), então muitas
    // mudanças juntas custam o mesmo que uma. Prédios a cada 100 ms, lotes a cada 50 ms: para o olho a onda continua contínua.
    itens.forEach(function (x) {
      var pr = x.f === poePred, b = pr ? 100 : 50;
      x.b = b; x.g = pr ? 2 : DEGRAUS; x.t = Math.round(Math.min(1, x.d / raio) * ONDA_MS / b) * b;
      if (x.d > raio) { x.g = 1; x.t = ONDA_MS + 250 + Math.floor(fora++ / 500) * 32; }     // fora da tela: muda depois, sem fade, 500 por vez
    });
    itens.sort(function (p, q) { return p.t - q.t; });
    var t0 = performance.now(), ini = 0, parar = false;
    function fim() { for (var i = ini; i < itens.length; i++) if (itens[i].n < itens[i].g) itens[i].f(itens[i].id, itens[i].para); animMudaCtl = null; }
    animMudaCtl = function () { parar = true; cancelAnimationFrame(animMuda); fim(); };
    (function passoM(t) {
      if (parar) return;
      var dt = t - t0;
      for (var i = ini; i < itens.length; i++) {
        var x = itens[i]; if (x.t > dt) break;
        var n = Math.min(x.g, 1 + Math.floor((dt - x.t) / x.b / (x.g === 2 ? 1 : 1.5)));
        if (n !== x.n) { x.n = n; x.f(x.id, x.de + (x.para - x.de) * n / x.g); }
        if (x.n === x.g && i === ini) ini++;
      }
      if (ini >= itens.length || dt > ONDA_MS + 3500) return fim();
      animMuda = requestAnimationFrame(passoM);
    })(t0);
  }
  // v6: aproximar com a roda ou os dedos também chega ao chão (sem voo): carrega os lotes do lugar em vista
  function quadradoEm(ll) {
    var qs = O.quadrados();
    for (var k = 0; k < qs.length; k++) { var q = qs[k]; if (ll.lng >= Math.min(q[3], q[5]) && ll.lng <= Math.max(q[3], q[5]) && ll.lat >= Math.min(q[4], q[6]) && ll.lat <= Math.max(q[4], q[6])) return k; }
    return -1;
  }
  function zoomManual(e) {
    // só gesto da pessoa: o reenquadramento da gaveta e a troca de tamanho também terminam em "moveend" e apagavam o bairro
    if (voando || !carregou || !e || !e.originalEvent) return;
    var z = map.getZoom();
    if (estado === "regiao" || recorte) {
      if (estado !== "lote" && z < zoomLugar - 1.3) return void recuar();
      if (estado === "regiao" && z >= 14) { var meio = map.queryRenderedFeatures(map.project(map.getCenter()), { layers: ["voo-bairros"] }); if (meio.length) O.lugar(meio[0].properties.nome); }
      return;
    }
    if (estado === "cidade" && z >= 13.6) {
      var k = quadradoEm(map.getCenter()); if (k < 0) return;
      pararGiro(); estado = "bairro"; kAlvo = k; regSel = null; nomesTrecho = ""; verPredios(true);
      cel.classList.add("voo-perto"); $("voo-voltar").hidden = false;
      subirRegionais(0, 1400);
      blocos(false);
      legenda();
      carregarVizinhanca(k).then(function () { acender(true); O.quadrado(k).then(function (r) { nomesTrecho = r.bairros && r.bairros.length ? r.bairros.join(" e ") : "Este trecho"; contarAcesos(); }); });
      return;
    }
    if (estado !== "cidade" && z < 12.4) {
      // afastou até a cidade: os lotes apagam e as regionais sobem de novo, sem voo
      pararGiro(); fecharCartao(false); estado = "cidade"; acender(false); verPredios(false);
      cel.classList.remove("voo-perto"); $("voo-voltar").hidden = true;
      subirRegionais(1, 1400); blocos(true);
      passo("BH inteira · toque numa regional ou aproxime o mapa"); legenda();
      ordemQuads = []; redesenharLotes();
      return;
    }
    if (estado === "bairro" && z >= 13.6) {
      // andou para outro trecho: troca os quadrados em volta
      var k2 = quadradoEm(map.getCenter());
      if (k2 >= 0 && k2 !== kAlvo) {
        kAlvo = k2; carregarVizinhanca(k2).then(function () { acender(true); O.quadrado(k2).then(function (r) { nomesTrecho = r.bairros && r.bairros.length ? r.bairros.join(" e ") : nomesTrecho; contarAcesos(); }); });
      }
    }
  }
  // pergunta mudou com a câmera no bairro: só troca quem acende
  function recontarLotes() {
    var todos = [], antes = {};
    idsAcesos.forEach(function (x) { antes[x] = 1; });
    lotePorCod(-1);                       // garante o índice de antes: quem sai da resposta perde o número, e a onda precisa saber onde ele está
    ordemQuads.forEach(function (k) {
      if (!quads[k]) return;
      todos.push(O.quadrado(k).then(function (r) {
        var sim = {}, cods = r.cods || []; r.linhas.forEach(function (i, j) { sim[i] = cods[j] || 1; });
        var fora = r.fora || {};
        (quads[k] || []).forEach(function (f) { f.properties.c = sim[f.properties.i] ? 1 : 0; f.properties.cod = sim[f.properties.i] || 0; f.properties.fora = fora[f.properties.i] ? 1 : 0; });
        codsQ[k] = r.cods || [];
      }));
    });
    Promise.all(todos).then(function () {
      // só o estado muda: nada de setData nem filtro (que refazem os ladrilhos e travam o mapa)
      velhos = porCod || new Map(); porCod = null;
      var lotesMud = [], predMud = [], novo = {};
      ordemQuads.forEach(function (k) { (quads[k] || []).forEach(function (f) {
        var de = estLote[f.properties.i]; if (de == null) de = 0;
        if (de !== f.properties.c) lotesMud.push([f.properties.i, de, f.properties.c]);
      }); });
      idsAcesos = []; ordemQuads.forEach(function (k) { if (codsQ[k]) idsAcesos = idsAcesos.concat(codsQ[k]); });
      idsAcesos.forEach(function (x) { novo[x] = 1; if ((estPred[x] || 0) !== 1) predMud.push([x, estPred[x] || 0, 1]); });
      Object.keys(antes).forEach(function (x) { if (!novo[x] && estPred[x]) predMud.push([+x, estPred[x], 0]); });
      mudar(lotesMud, predMud);
      contarAcesos();
    });
  }

  /* ---------- 3. do bairro ao lote ---------- */
  var tSel = 0, marcado = -1;
  function opSel(v, ms) {
    [["voo-lote-sel-f", "fill-opacity", 0.92], ["voo-lote-sel", "line-opacity", 1]].forEach(function (x) {
      if (!map || !map.getLayer(x[0])) return;
      map.setPaintProperty(x[0], x[1] + "-transition", { duration: ms, delay: 0 }); map.setPaintProperty(x[0], x[1], v * x[2]);
    });
  }
  function filtroSel(i) { ["voo-lote-sel-f", "voo-lote-sel"].forEach(function (id) { if (map && map.getLayer(id)) map.setFilter(id, ["==", ["get", "i"], i]); }); }
  function marcarLote(i) {
    if (!map || !map.getLayer("voo-lote-sel-f")) return;
    clearTimeout(tSel);
    if (i < 0) { if (marcado < 0) return; marcado = -1; opSel(0, FADE_MS / 2); tSel = setTimeout(function () { filtroSel(-1); }, FADE_MS / 2); return; }
    marcado = i; opSel(0, 0); filtroSel(i); tSel = setTimeout(function () { opSel(1, FADE_MS); }, 40);
  }
  // o prédio do lote ganha a cor de terra e os vizinhos viram vidro, devagar
  var tVidro = 0;
  function vidro(sim) {
    if (!map || !map.getLayer("voo-predios-lote") || !map.getLayer("voo-predios-perto")) return;
    var c = cores();
    var poe = function (id, prop, v, ms) { map.setPaintProperty(id, prop + "-transition", { duration: ms, delay: 0 }); map.setPaintProperty(id, prop, v); };
    clearTimeout(tVidro);
    if (sim) {
      poe("voo-predios-perto", "fill-extrusion-opacity", 0.9, 0); poe("voo-predios-lote", "fill-extrusion-color", c.medio, 0);
      tVidro = setTimeout(function () { poe("voo-predios-perto", "fill-extrusion-opacity", 0.25, FADE_MS); poe("voo-predios-lote", "fill-extrusion-color", c.lote, FADE_MS); }, 60);
    } else {
      poe("voo-predios-perto", "fill-extrusion-opacity", 0.9, FADE_MS / 2);
      tVidro = setTimeout(function () { perto = []; filtroAcesos(); }, FADE_MS / 2);
    }
  }
  // com um lote escolhido a tela fica só dele: os prédios em volta viram vidro, e legenda e aviso saem
  var perto = [];
  function dicaGiro() { try { if (localStorage.getItem("ondeGiro")) return true; localStorage.setItem("ondeGiro", "1"); } catch (e) {} return false; }
  function focoLote(sim) {
    focar(sim);
    cel.classList.toggle("voo-lote", sim);
    if (!sim && perto.length) vidro(false);
  }
  // o lote fica no meio do que o painel deixa livre
  var loteCentro = null, loteVirada = 0;
  function cameraLote(ms) { return { center: loteCentro, zoom: (celular ? 17 : 17.6) - apertoZoom() * 0.5, pitch: P(48), bearing: P(loteVirada), duration: ms, padding: folga() }; }
  function irLote(i, centro, cod) {
    if (estado !== "lote") antesLote = vistaAtual();
    codSel = cod || -1; if (map.getLayer("voo-predios-lote")) filtroAcesos();
    interromper(); pararGiro(); acenderSob(null); verPredios(true);
    estado = "lote"; selI = i; loteCentro = centro; loteVirada = map.getBearing() + 32;
    marcarLote(i);
    focoLote(true);
    // só os prédios a uns 45 m do lote ficam transparentes
    perto = []; ordemQuads.forEach(function (k) { (quads[k] || []).forEach(function (f) {
      var p = f.properties; if (p.i !== i && p.b && Math.hypot((p.x - centro[0]) * 104000, (p.y - centro[1]) * 111000) < 55) perto.push(p.b);
    }); });
    perto = perto.filter(function (x, n) { return perto.indexOf(x) === n && x !== codSel; });
    if (map.getLayer("voo-predios-lote")) { vidro(true); filtroAcesos(); }
    passo("Chegando ao lote…");
    avisarPainel("lote", { i: i, cod: cod || null });
    voar(Object.assign(cameraLote(VOO_LOTE_MS), { curve: 1.2 }), function (mexeu) { if (estado === "lote" && selI === i && !mexeu) girar(); });
    O.linha(i).then(function (l) {
      if (selI !== i) return;
      if (window.OndePassos) OndePassos.lote(l, i);
      passo((l.bairro || "Lote") + (calmo ? "" : " · girando devagar · toque no mapa para parar"));
      rotuloVoltar();
    });
  }
  function fecharCartao(voltarBairro) {
    selI = null;
    focoLote(false);
    marcarLote(-1);
    if (window.OndePassos) OndePassos.semLote();
    codSel = -1; if (map && map.getLayer("voo-predios-lote") && !perto.length) filtroAcesos();   // com vizinhos de vidro, o filtro muda uma vez só, no fim do fade
    if (voltarBairro && estado === "lote") {
      interromper(); pararGiro(); estado = "bairro";
      var a = antesLote; antesLote = null;
      if (a && a.estado === "cidade" && !O.lugarAtual()) return voltarCidade(false);
      var lug = O.lugarAtual();
      if (a && a.estado === "regiao" && lug && lug.tipo === "regional") return irRegional(lug.nome);
      if (lug && (!recorte || chaveL(lug) !== lugarMapa)) return irLugar(lug);   // chegou ao lote antes de o bairro ser recortado
      if (a && a.texto) $("voo-passo").textContent = a.texto;
      if (a && a.estado === "bairro") voar(recorte ? Object.assign(enquadrar([].concat.apply([], recorte), P(50), 0, 12.6, 16.4), { duration: 1700, curve: 1.3 }) : { center: a.center, zoom: a.zoom, pitch: P(a.pitch), bearing: a.bearing, padding: folga(), duration: 1700, curve: 1.3 });
      else voar({ zoom: map.getZoom() - 1.6, pitch: P(55), padding: folga(), duration: 1500 });
      rotuloVoltar();
    }
  }
  function vistaAtual() { return { estado: estado, folga: map.getPadding(), center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), texto: $("voo-passo").textContent }; }
  /* ---------- painel → lote: clicar num lote da lista leva a câmera até ele ---------- */
  function verLote(d) {
    if (!map || !carregou) return;
    var qs = O.quadrados(), k = -1;
    for (var j = 0; j < qs.length; j++) if (qs[j][0] + "_" + qs[j][1] === d.quadra) k = j;
    if (k < 0) return;
    interromper(); pararGiro();
    if (estado !== "lote") antesLote = vistaAtual();
    if (estado === "regiao") limparRecorte();   // o desenho dos bairros é do passo anterior: sem apagar, a tela inteira ficava vermelha
    if (estado === "cidade") {
      cel.classList.add("voo-perto"); $("voo-voltar").hidden = false;
      subirRegionais(0, 1400); blocos(false);
    }
    estado = "lote"; kAlvo = k; nomesTrecho = ""; legenda(); rotuloVoltar();
    carregarVizinhanca(k).then(function () {
      acender(true);
      var f = loteDe(d.i);
      if (f && selI === d.i) { codSel = f.properties.cod || -1; filtroAcesos(); }
    });
    irLote(d.i, [d.lon, d.lat], null);
  }
  var pino = null;
  function porPino(d) {
    if (!map || !carregou) return;
    if (!d) { if (pino) pino.remove(); return; }
    if (!pino) { var el = document.createElement("div"); el.className = "voo-pino"; pino = new maplibregl.Marker({ element: el, anchor: "center" }); }
    pino.setLngLat([d.lon, d.lat]).addTo(map);
  }
  // a lista do painel: passar o mouse (ou o foco) numa linha põe o pino no mapa
  function linhaDe(e) { var c = e.target.closest && e.target.closest("#prancha .px-lin"); return c && !c.contains(e.relatedTarget) ? c : null; }
  ["mouseover", "focusin"].forEach(function (ev) { document.addEventListener(ev, function (e) { var c = linhaDe(e); if (c) porPino({ lat: +c.dataset.lat, lon: +c.dataset.lon }); }); });
  ["mouseout", "focusout"].forEach(function (ev) { document.addEventListener(ev, function (e) { if (linhaDe(e)) porPino(null); }); });
  function girar() {
    pararGiro();
    if (calmo) return;
    var ultimo = performance.now(), vel = 0;
    giroAte = celular ? ultimo + GIRO_CEL_S * 1000 : Infinity;
    (function passoG(t) {
      if (t > giroAte) return pararGiro();
      if (visivel && !map.isMoving() && t > ultimo) {
        var dt = Math.min(50, t - ultimo); vel = Math.min(1, vel + dt / 1600);
        map.setBearing(map.getBearing() + GRAUS_POR_S * vel * vel * (3 - 2 * vel) * dt / 1000);
      }
      ultimo = t;
      giro = requestAnimationFrame(passoG);
    })(ultimo);
  }
  function pararGiro() { cancelAnimationFrame(giro); giro = 0; }

  /* ---------- v6: ligação com o painel ---------- */
  // quanto menos mapa livre (o painel come metade), mais de longe a câmera chega, para caber o mesmo trecho
  function apertoZoom() {
    var f = folga(), livre = el.clientWidth - f.left - f.right;
    return livre < 420 ? 0.7 : livre < 640 ? 0.45 : livre < 900 ? 0.2 : 0;
  }
  var realceAtual = null;
  function realcar(nome, origem) {
    if (nome === realceAtual) return;
    var antesR = realceAtual; realceAtual = nome;
    if (map && map.getLayer("voo-reg-fita")) { if (antesR) brilho(["voo-reg", "voo-fita"], antesR, "r", 0); if (nome) brilho(["voo-reg", "voo-fita"], nome, "r", 1); }
    Object.keys(rotulos).forEach(function (n) { rotulos[n].el.classList.toggle("realce", n === nome); });
    document.querySelectorAll(".mapa-realce").forEach(function (x) { x.classList.remove("mapa-realce"); });
    if (nome) document.querySelectorAll('[data-reg="' + nome.replace(/"/g, "") + '"]').forEach(function (x) { if (!cel.contains(x)) x.classList.add("mapa-realce"); });
    if (origem === "mapa") document.dispatchEvent(new CustomEvent("gabarito-mapa-realce", { detail: { regional: nome } }));
  }
  // mapa → painel: o painel decide a aba (resposta, lote...); aqui só avisa o que foi clicado
  function avisarPainel(tipo, det) {
    det = det || {}; det.tipo = tipo;
    document.dispatchEvent(new CustomEvent("gabarito-mapa-clique", { detail: det }));
    // as abas do painel (onde-painel.js): regional abre "resposta"; lote abre "lotes"
    try { if (window.V6Abas && tipo !== "lote") V6Abas.ir("resposta"); } catch (e) {}
  }

  /* ---------- 4. de volta à cidade ---------- */
  function voltarCidade(tirarLugar) {
    if (!map || !carregou || estado === "cidade") return;
    interromper(); pararGiro(); fecharCartao(false); limparRecorte();
    estado = "cidade"; lugarMapa = "";
    acender(false); verPredios(false); acenderSob(null);
    $("voo-voltar").hidden = true;
    passo("Voltando à cidade…");
    legenda();
    var lugar = O.lugarAtual();
    if (tirarLugar && lugar && lugar.tipo === "regional") O.lugar(null);
    tSobe = setTimeout(function () { subirRegionais(1, VOO_VOLTA_MS * 0.6); blocos(true); }, VOO_VOLTA_MS * 0.35);
    voar(Object.assign(cameraCidade(), { duration: VOO_VOLTA_MS, curve: 1.5 }), function () {
      if (estado !== "cidade") return;
      cel.classList.remove("voo-perto");      // os nomes entram quando a cidade já parou
      passo("BH inteira · toque numa regional");
      ordemQuads = []; redesenharLotes();
    });
  }

  window.OndeVoo = {
    resposta: function (m, rc) { aplicarResposta(m, rc); },
    cidade: function () { voltarCidade(false); },
    // v6: o painel abriu ou fechou: a câmera reenquadra no que sobrou de mapa
    painel: function (ms) {
      if (!map || !carregou) return;
      if (voando) { pendente = true; return; }        // no meio de um voo: reenquadra assim que pousar
      ms = ms == null ? 700 : ms;
      if (estado === "cidade") voar(Object.assign(cameraCidade(), { duration: ms }));
      else if (estado === "lote") { if (loteCentro) { var gira = !!giro; pararGiro(); loteVirada = map.getBearing(); voar(cameraLote(ms), function (mexeu) { if (gira && !mexeu && estado === "lote") girar(); }); } }
      else if (recorte) voar(Object.assign(enquadrar([].concat.apply([], recorte), P(estado === "regiao" ? 30 : 50), 0, estado === "regiao" ? 9.6 : 12.6, estado === "regiao" ? 13.4 : 16.4), { duration: ms }));
      else voar({ padding: folga(), duration: ms });
    },
    realcar: function (nome) { realcar(nome || null, "painel"); },
    // o painel: levar a câmera a um lote, soltar o lote, e saber se dá para pedir isso agora
    verLote: verLote,
    fecharLote: function () { if (estado === "lote") fecharCartao(true); },
    pronto: function () { return carregou && !voando && chaveL(O.lugarAtual()) === lugarMapa; },
    _mapa: function () { return map; }
  };
  // a resposta que já estava na tela antes deste arquivo chegar
  if (O.ultima()) ultimaM = O.ultima();
})();
