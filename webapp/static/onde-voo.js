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
  var PITCH_CIDADE = celular ? 42 : 48, BEARING_CIDADE = -14;
  var ALTURA_REG_M = 2600;           // a regional de maior proporção sobe até isso (na escala da cidade)
  var VOO_IDA_MS = 5600, VOO_VOLTA_MS = 4800, VOO_LOTE_MS = 3400;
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
    if (window.maplibregl) return montar();
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = cel.dataset.mlcss; document.head.appendChild(l);
    var s = document.createElement("script"); s.src = cel.dataset.mljs; s.async = true;
    s.onload = montar; s.onerror = function () { falhar("biblioteca"); };
    document.head.appendChild(s);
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
  function cameraCidade() {
    var f = folga();
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    var c = map.cameraForBounds([[CAIXA_BH[0], CAIXA_BH[1]], [CAIXA_BH[2], CAIXA_BH[3]]], { padding: f });
    // inclinada, a cidade parece menor no fundo: aproxima um pouco
    return { center: c.center, zoom: c.zoom + (el.clientWidth < 520 ? 0.1 : 0), pitch: P(PITCH_CIDADE), bearing: P(BEARING_CIDADE) };
  }
  function montar() {
    try {
      map = new maplibregl.Map({
        container: el, style: ESTILO, attributionControl: false,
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
        maxPitch: 68, minZoom: 9, maxZoom: 19, pixelRatio: Math.min(window.devicePixelRatio || 1, 2)
      });
    } catch (e) { return falhar("WebGL indisponível"); }
    // movimento reduzido: a MapLibre faria a câmera saltar. Na ficha ela continua voando, aqui também (só o giro e os deslizes saem)
    if (calmo) ["flyTo", "easeTo"].forEach(function (n) { var f0 = map[n]; map[n] = function (o, d) { return f0.call(map, Object.assign({ essential: true }, o), d); }; });
    var limite = setTimeout(function () { if (!carregou) falhar("o fundo não chegou em 20 s"); }, 20000);
    map.on("error", function (e) { if (!carregou) { clearTimeout(limite); falhar(e && e.error ? e.error.message : "erro"); } });
    map.once("style.load", function () {
      try { aquecerFundo(); } catch (e) {}
      var inicio = cameraCidade();
      if (vinda) map.jumpTo(vinda);
      else map.jumpTo({ center: inicio.center, zoom: inicio.zoom - 0.5, pitch: 0, bearing: 0 });
      camadas();
      if (vinda) { map.setPaintProperty("voo-reg", "fill-extrusion-opacity", 0); map.setPaintProperty("voo-reg-linha", "line-opacity", 0); cel.classList.add("voo-perto"); voando = true; }
      // "load" espera TODOS os ladrilhos (num 4G pode levar muito): entra no 1º "idle" ou em 3 s
      var foi = false, entrar = function () { if (foi) return; foi = true; pronto(); };
      map.once("idle", entrar); setTimeout(entrar, 3000);
    });
    function pronto() {
      carregou = true; clearTimeout(limite); passo("BH inteira · toque numa regional ou aproxime o mapa");
      cel.classList.add("voo-pronto");
      // a entrada: a cidade deita e as regionais sobem (só quando 03 está na tela)
      esperarTela(function () {
        if (vinda) return afastar();
        map.easeTo(Object.assign(cameraCidade(), { duration: 2600, easing: suave })); subirRegionais(1, 2400);
        setTimeout(function () { if (estado === "cidade" && chaveL(O.lugarAtual()) !== lugarMapa) irLugar(O.lugarAtual()); }, 2800);
      });
    }
    try {
      
      var seg = document.createElement("div"); seg.className = "maplibregl-ctrl voo-vista";
      seg.innerHTML = '<div class="voo-seg" role="group" aria-label="Plano ou 3D"><button type="button" data-m="2" title="Mapa plano, visto de cima">2D</button><button type="button" data-m="3" title="Prédios em 3D">3D</button></div>' +
        '<div class="voo-seg voo-giro" role="group" aria-label="Girar o mapa"><button type="button" data-g="-45" title="Girar para a esquerda" aria-label="Girar para a esquerda">⟲</button><button type="button" data-g="45" title="Girar para a direita" aria-label="Girar para a direita">⟳</button></div>';
      var marca = function () { seg.querySelectorAll("[data-m]").forEach(function (x) { var on = (x.dataset.m === "3") === tres; x.classList.toggle("ativa", on); x.setAttribute("aria-pressed", on); }); seg.querySelector(".voo-giro").hidden = !tres; };
      seg.addEventListener("click", function (e) {
        var x = e.target.closest("button"); if (!x) return; pararGiro();
        if (x.dataset.g) return void map.easeTo({ bearing: map.getBearing() + +x.dataset.g, duration: 600 });
        tres = x.dataset.m === "3"; try { localStorage.setItem("onde3d", tres ? "1" : "0"); } catch (er) {}
        marca(); map.dragRotate[tres ? "enable" : "disable"](); map.easeTo({ pitch: tres ? (estado === "cidade" ? PITCH_CIDADE : 55) : 0, bearing: tres ? map.getBearing() : 0, duration: 900 });
        if (tres && !dicaGiro()) passo("Use as setas ⟲ ⟳ ou arraste com o botão direito para girar");
      });
      marca();
      map.addControl({ onAdd: function () { return seg; }, onRemove: function () { seg.remove(); } }, "bottom-right");
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
      if (!tres) map.dragRotate.disable();
    } catch (e) {}
    map.on("click", clique);
    map.on("moveend", zoomManual);
    var mousePend = null;
    map.on("mousemove", function (e) {
      if (mousePend) { mousePend = e; return; }
      mousePend = e;
      requestAnimationFrame(function () { var u = mousePend; mousePend = null; if (u) sobMouse(u); });
    });
    function sobMouse(e) {
      if (voando || map.isMoving()) return;
      if (estado === "regiao") {
        var bb = map.queryRenderedFeatures(e.point, { layers: ["voo-bairros"] });
        map.getCanvas().style.cursor = bb.length ? "pointer" : "";
        if (!popB) popB = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "voo-pop", offset: 10 });
        if (bb.length) popB.setLngLat(e.lngLat).setText(bb[0].properties.nome + " · " + bb[0].properties.q.toLocaleString("pt-BR") + " lotes").addTo(map); else popB.remove();
        return;
      }
      if (popB) popB.remove();
      var f = map.queryRenderedFeatures(e.point, { layers: estado === "cidade" ? ["voo-reg"] : ["voo-lotes-sim"] });
      if (estado !== "cidade") f = f.filter(function (x) { var q = loteDe(x.properties.i); return q && q.properties.c; });
      map.getCanvas().style.cursor = f.length ? "pointer" : "";
      if (estado === "cidade") realcar(f.length ? f[0].properties.nome : null, "mapa");
    }
    map.getCanvas().addEventListener("mouseleave", function () { realcar(null, "mapa"); if (popB) popB.remove(); });
    // painel → mapa: passar o mouse em qualquer coisa do painel com data-reg acende a regional no mapa
    document.addEventListener("mouseover", function (e) {
      var t = e.target.closest && e.target.closest("[data-reg]"); if (!t || cel.contains(t)) return;
      realcar(t.getAttribute("data-reg") || null, "painel");
    });
    document.addEventListener("mouseout", function (e) {
      var t = e.target.closest && e.target.closest("[data-reg]"); if (!t || cel.contains(t)) return;
      if (!(e.relatedTarget && t.contains(e.relatedTarget))) realcar(null, "painel");
    });
    // outro arquivo (o painel) pode pedir o realce por evento: detail = { regional: "Oeste" | null }
    document.addEventListener("gabarito-painel-realce", function (e) { realcar(e.detail && e.detail.regional || null, "painel"); });
    ["mousedown", "touchstart", "wheel"].forEach(function (ev) { map.on(ev, function () { pararGiro(); }); });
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
    map.flyTo(Object.assign(cameraCidade(), { duration: 4200, curve: 1.4, easing: suave, essential: true }));
    // os blocos das regionais não dependem de ladrilho: sobem no meio do recuo, para a tela nunca ficar vazia; os nomes, só na chegada
    setTimeout(function () { if (estado !== "cidade") return; subirRegionais(1, 2400); blocos(true); }, 1500);
    map.once("moveend", function () { if (estado === "cidade") cel.classList.remove("voo-perto"); });
    setTimeout(function () { voando = false; }, 4300);
  }

  /* "Ver ficha completa": a câmera deita sobre o lote e a página da ficha continua a descida do mesmo ponto (chegada.js/mapa.js) */
  var indo = false, antesDeIr = null;
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="/consulta?"]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !map || !carregou || cel.hidden) return;
    var u = new URL(a.href, location.href).searchParams, c = [+u.get("lon"), +u.get("lat")];
    if (!isFinite(c[0]) || !isFinite(c[1]) || !c[0]) return;
    e.preventDefault(); if (indo) return; indo = true; pararGiro(); interromper(); voando = true;
    antesDeIr = vistaAtual();
    var z = Math.max(15.2, Math.min(16, map.getZoom())), foi = false;
    var ir = function () {
      if (foi) return; foi = true;
      try {
        sessionStorage.removeItem("gab-quadro");
        sessionStorage.setItem("gab-chegada", JSON.stringify({ t: Date.now(), z: map.getZoom(), v: 0.2, c: map.getCenter().toArray() }));
      } catch (er) {}
      map.once("render", function () {
        try {
          var tela = map.getCanvas(), k = Math.min(1, (celular ? 640 : 1200) / tela.width), mini = document.createElement("canvas");
          mini.width = Math.round(tela.width * k); mini.height = Math.round(tela.height * k);
          var x = mini.getContext("2d"); x.fillStyle = escuro() ? "#141414" : "#F2EDE0"; x.fillRect(0, 0, mini.width, mini.height); x.drawImage(tela, 0, 0, mini.width, mini.height);
          sessionStorage.setItem("gab-quadro", mini.toDataURL("image/jpeg", 0.75));
        } catch (er) {}
        location.href = a.href;
      });
      map.triggerRepaint();
      setTimeout(function () { location.href = a.href; }, 500);
    };
    cel.classList.add("voo-saindo"); document.body.classList.add("onde-saindo");
    map.flyTo({ center: c, zoom: z, pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 1300, curve: 1.3, easing: suave });
    map.once("moveend", ir); setTimeout(ir, 1600);
  });
  window.addEventListener("pageshow", function (e) {   // voltou pelo "voltar" do navegador: a tela volta como estava
    if (!e.persisted || !indo) return;
    indo = false; voando = false; cel.classList.remove("voo-saindo"); document.body.classList.remove("onde-saindo");
    try { sessionStorage.removeItem("gab-chegada"); sessionStorage.removeItem("gab-quadro"); } catch (er) {}
    if (antesDeIr) map.easeTo({ center: antesDeIr.center, zoom: antesDeIr.zoom, pitch: antesDeIr.pitch, bearing: antesDeIr.bearing, padding: folga(), duration: 900 });
  });
  function suave(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function esperarTela(f) {
    if (visivel) return f();
    var feito = false, uma = function () { if (feito) return; feito = true; io.disconnect(); f(); };
    var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) uma(); }, { threshold: 0.35 });
    io.observe(cel);
    setTimeout(uma, 6000);
  }

  function primeiraEtiqueta() {
    var ls = map.getStyle().layers || [];
    for (var i = 0; i < ls.length; i++) if (ls[i].type === "symbol") return ls[i].id;
    return undefined;
  }
  function camadas() {
    var antes = primeiraEtiqueta(), c = cores();
    // lotes do bairro (chão): os que respondem acendem; os outros, só o risco
    map.addSource("voo-lotes", { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "i" });
    // v6: cada lote tem um estado "v" de 0 (apagado) a 1 (aceso). Trocar a pergunta muda só o estado (sem
    // refazer ladrilhos), e o estado anda de 0 a 1 ou de 1 a 0 em 0,9 s: os lotes acendem e apagam devagar.
    map.addLayer({ id: "voo-lotes-nao", type: "line", source: "voo-lotes", minzoom: 14,
      paint: { "line-color": "rgba(0,0,0,0)", "line-width": 0.6, "line-opacity": ["-", 1, V] } }, antes);
    map.addLayer({ id: "voo-lotes-sim", type: "fill", source: "voo-lotes", minzoom: 13,
      paint: { "fill-color": "rgba(0,0,0,0)", "fill-antialias": false, "fill-opacity": V } }, antes);
    map.addLayer({ id: "voo-lotes-sim-borda", type: "line", source: "voo-lotes", minzoom: 13,
      paint: { "line-color": "rgba(0,0,0,0)", "line-width": ["interpolate", ["linear"], ["zoom"], 14, 0.6, 17, 1.6], "line-opacity": V } }, antes);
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
    map.addSource("voo-reg", { type: "geojson", data: regGeo, promoteId: "nome" });
    map.addLayer({ id: "voo-reg", type: "fill-extrusion", source: "voo-reg",
      paint: { "fill-extrusion-color": corReg(c), "fill-extrusion-height": ["*", ["coalesce", ["feature-state", "h"], 0], ALTURA_REG_M], "fill-extrusion-base": 0, "fill-extrusion-opacity": 0.92, "fill-extrusion-opacity-transition": { duration: 1800 }, "fill-extrusion-vertical-gradient": true } }, antes);
    map.addLayer({ id: "voo-reg-linha", type: "line", source: "voo-reg",
      paint: { "line-color": c.linha, "line-width": 1, "line-opacity": 0.55 } }, antes);
    // v6: a regional sob o mouse (no mapa ou no painel) ganha um contorno forte
    map.addLayer({ id: "voo-reg-realce", type: "line", source: "voo-reg", filter: ["==", ["get", "nome"], ""],
      paint: { "line-color": c.lote, "line-width": 3, "line-opacity": 0.95 } }, antes);
    etiquetas();
    if (O.ultima()) aplicarResposta(O.ultima(), O.rc());
  }

  /* prédios: os mesmos pedaços da ficha (/predios, altura medida pela PBH); sem eles, os do OpenFreeMap (render_height) */
  function predios(antes) {
    fetch("/predios/meta.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (meta) {
      map.addSource("voo-predios", { type: "vector", minzoom: meta.zoom_min || meta.zoom, maxzoom: meta.zoom, bounds: meta.limites,
        tiles: [location.origin + "/predios/{z}/{x}/{y}.pbf?v=" + encodeURIComponent(meta.versao || "1")] });
      versaoPredios = encodeURIComponent(meta.versao || "1");
      fontePredios = "altura medida pela Prefeitura em 2015 ou estimada";
      camadaPredios("voo-predios", "predios", ["coalesce", ["get", "h"], 6], 0, antes, true);
      legenda();
    }).catch(function () {
      camadaPredios("openmaptiles", "building", ["coalesce", ["get", "render_height"], 6], ["coalesce", ["get", "render_min_height"], 0], antes);
      fontePredios = "contornos e alturas do OpenStreetMap; parte sem altura medida";
      legenda();
    });
  }
  function camadaPredios(fonte, camadaFonte, altura, base, antes, comId) {
    try {
      if (comId) map.addLayer({ id: "voo-predios-lote", type: "fill-extrusion", source: fonte, "source-layer": camadaFonte, minzoom: 14, filter: ["==", ID, -1],
        paint: { "fill-extrusion-height": altura, "fill-extrusion-base": 0, "fill-extrusion-opacity": 1, "fill-extrusion-vertical-gradient": true } }, map.getLayer("voo-reg") ? "voo-reg" : antes);
      if (comId) map.addLayer({ id: "voo-predios-perto", type: "fill-extrusion", source: fonte, "source-layer": camadaFonte, minzoom: 14, filter: ["==", ID, -2],
        paint: { "fill-extrusion-height": altura, "fill-extrusion-base": 0, "fill-extrusion-opacity": 0.25 } }, map.getLayer("voo-reg") ? "voo-reg" : antes);
      map.addLayer({ id: "voo-predios", type: "fill-extrusion", source: fonte, "source-layer": camadaFonte, minzoom: 14,
        paint: { "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 14, 0, 14.4, altura], "fill-extrusion-base": ["interpolate", ["linear"], ["zoom"], 14, 0, 14.4, base],
          "fill-extrusion-opacity": 0.9, "fill-extrusion-vertical-gradient": true } }, map.getLayer("voo-reg") ? "voo-reg" : antes);
      // o prédio plano do fundo some quando o 3D aparece
      (map.getStyle().layers || []).forEach(function (l) { if (l.type === "fill" && /building/.test(l.id)) map.setLayerZoomRange(l.id, l.minzoom || 0, 14.6); });
      pintar();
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
        ? ["interpolate", ["linear"], ["coalesce", ["feature-state", "v"], 0], 0, cinza, 1, escuro() ? "#8A5446" : "#DDA58F"] : cinza);
    }
    if (map.getLayer("voo-lote-sel")) { map.setPaintProperty("voo-lote-sel", "line-color", c.linha); map.setPaintProperty("voo-lote-sel-f", "fill-color", c.lote); }
    if (map.getLayer("voo-lotes-sim")) opLotes(fatorLotes);
    if (map.getLayer("voo-reg-linha")) map.setPaintProperty("voo-reg-linha", "line-color", c.linha);
    if (map.getLayer("voo-reg")) map.setPaintProperty("voo-reg", "fill-extrusion-color", corReg(c));
    corRegionais();
  }
  // a pergunta em palavras (a mesma linha do topo da ficha, sem o "Pergunta:")
  function perguntaTxt() {
    var t = ($("resumo") && $("resumo").textContent || "").replace(/^Pergunta:\s*/, "").replace(/,?\s*(em toda BH|na regional [^,]+)$/, "");
    return t || "lote que responde à pergunta";
  }
  function legenda() {
    var t = estado === "cidade" ? '<i class="esc"></i> mais forte = mais lotes respondem'
      : (estado === "regiao" ? '<i class="esc"></i> mais forte = mais lotes no bairro' : '<i class="aceso"></i> lotes que respondem');
    $("voo-legenda").innerHTML = t;
    $("voo-fonte").textContent = fontePredios ? " (" + fontePredios + ")" : "";
  }

  /* ---------- etiquetas das regionais (botões: dá para usar com teclado) ---------- */
  function etiquetas() {
    nomesReg.forEach(function (nome) {
      var aneis = aneisDaRegional(nome), maior = aneis.reduce(function (m, a) { return a.length > m.length ? a : m; }, []);
      var b = document.createElement("button");
      b.type = "button"; b.className = "voo-rot"; b.innerHTML = "<b>" + nome + "</b><span>—</span>";
      b.setAttribute("aria-label", "Voar até a regional " + nome);
      b.addEventListener("click", function (e) { e.stopPropagation(); avisarPainel("regional", { nome: nome }); irRegional(nome); });
      b.addEventListener("mouseenter", function () { realcar(nome, "mapa"); });
      b.addEventListener("mouseleave", function () { realcar(null, "mapa"); });
      rotulos[nome] = { el: b, mk: new maplibregl.Marker({ element: b, anchor: "center" }).setLngLat(centroAnel(maior)).addTo(map) };
      b.setAttribute("aria-label", "Voar até a regional " + nome);
    });
  }

  /* ---------- a resposta de 02 chega (pergunta nova, regional nova, filtro novo) ---------- */
  function aplicarResposta(m, rc) {
    ultimaM = m;
    if (rc) ultimaRc = rc;
    if (!map || !regGeo) return;
    corRegionais();
    legenda();
    if (esperaReg) return void setTimeout(esperaReg, 0);
    // painel → mapa: mudou o lugar (frase, lista, bairro, link), a câmera vai junto
    if (carregou && chaveL(O.lugarAtual()) !== lugarMapa) return irLugar(O.lugarAtual());
    rotuloVoltar();
    if (estado === "regiao") pintarBairros(); else if (estado !== "cidade") recontarLotes();
  }
  var lugarMapa = "", antesLote = null, tSobe = 0;
  function chaveL(l) { return l ? l.tipo + ":" + l.nome : ""; }
  function irLugar(l) {
    lugarMapa = chaveL(l);
    if (!l) { if (estado !== "cidade") voltarCidade(false); rotuloVoltar(); return; }
    interromper();
    if (l.tipo === "regional") voarRegional(l.nome); else voarBairro(l.nome);
  }
  // um pedido novo do painel vale mais que o voo em andamento
  function interromper() { clearTimeout(tSobe); if (map.isMoving()) map.stop(); voando = false; }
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
      ordemQuads = lista; kAlvo = lista.length ? lista[0] : -1; quads = {};
      adiantarPredios([mx, my]);
      camera(aneis, 50, 13.2, 16.4, 2400);
      var carga = Promise.all(lista.map(carregarQuadrado));
      map.once("moveend", function () { voando = false; });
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
    map.setPaintProperty("voo-reg-linha", "line-opacity", ver ? 0.55 : 0);
  }
  function corReg(c) { return ["interpolate", ["linear"], ["coalesce", ["feature-state", "a"], 0], 0, mistura(c.base, c.base, 0), 1, mistura(c.forte, c.forte, 0)]; }
  function alturaRegionais() {
    // só o ESTADO de cada regional muda (a = cor, h = altura). Antes cada quadro trocava a regra ou os dados da camada, e o mapa refazia
    // os blocos 60 vezes por segundo (medido em 24/12/2026)
    if (!map.getLayer("voo-reg")) return;
    regGeo.features.forEach(function (f) {
      map.setFeatureState({ source: "voo-reg", id: f.properties.nome }, { a: f.properties.a || 0, h: (f.properties.a || 0) * fatorReg });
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
  function clique(e) {
    if (voando) return;
    var tol = celular ? 10 : 3, caixa = [[e.point.x - tol, e.point.y - tol], [e.point.x + tol, e.point.y + tol]];
    if (estado === "cidade") {
      var r = map.queryRenderedFeatures(e.point, { layers: ["voo-reg"] });
      if (r.length) { avisarPainel("regional", { nome: r[0].properties.nome }); irRegional(r[0].properties.nome); }
      return;
    }
    if (estado === "regiao") {
      var b = map.queryRenderedFeatures(e.point, { layers: ["voo-bairros"] });
      if (b.length) O.lugar(b[0].properties.nome);
      return;
    }
    // o dedo cai quase sempre num prédio (que tapa o chão atrás dele): o id do prédio é o número do lote
    if (map.getLayer("voo-predios-lote")) {
      var pr = map.queryRenderedFeatures(caixa, { layers: ["voo-predios-lote", "voo-predios"] });
      for (var n = 0; n < pr.length; n++) {
        var lf = lotePorCod(+pr[n].id);
        if (lf && lf.properties.c) return irLote(lf.properties.i, [lf.properties.x, lf.properties.y], lf.properties.cod);
      }
      // tocou num prédio que não responde: não abre nada (o chão atrás dele é outro lote)
      if (pr.length) return passo("Esse prédio fica num lote que não responde. Toque num dos acesos.");
    }
    var l = map.queryRenderedFeatures(caixa, { layers: ["voo-lotes-sim"] }).filter(function (f) { var q = loteDe(f.properties.i); return q && q.properties.c; });
    if (l.length) {
      // o mais perto do dedo
      var melhor = l[0];
      irLote(melhor.properties.i, [melhor.properties.x, melhor.properties.y], melhor.properties.cod);
    }
  }
  var tAviso = 0;
  function passo(t) {
    var p = $("voo-passo"); p.textContent = celular ? t : t.replace(/\bToque\b/g, "Clique").replace(/\btoque\b/g, "clique");
    clearTimeout(tAviso);
    var av = /^(Contando|Não tenho|Nenhum|Esse prédio|Use as setas)/.test(t);
    p.classList.toggle("aviso", av); if (av) tAviso = setTimeout(function () { p.classList.remove("aviso"); }, 4200);
  }

  /* ---------- recorte (24/12, como no Radar): escolheu bairro ou regional, só ele aparece, com contorno ---------- */
  var recorte = null, recorteCods = null, geoBairros = null, pedidoBairros = null, popB = null;
  var tres = true; try { tres = localStorage.getItem("onde3d") !== "0"; } catch (e) {}
  function P(p) { return tres ? p : 0; }
  function bairros() {
    return pedidoBairros || (pedidoBairros = fetch("/static/onde-bairros.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { geoBairros = j; return j; }).catch(function () { pedidoBairros = null; return {}; }));
  }
  function aneisDe(g) { return !g ? [] : g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map(function (p) { return p[0]; }); }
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
      map.getSource("voo-contorno" + via).setData({ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: recorte } });
      verVia(via, 1);
    } else verVia(via, 0);
    if (recorte && antiga !== via) verVia(antiga, 0);
  }
  function verVia(n, v) {
    map.setPaintProperty("voo-mascara" + n, "fill-color", paraFundo(v ? 0.84 : 0));
    map.setPaintProperty("voo-contorno" + n, "line-opacity", v);
  }
  function verBairros(v) {
    var c = cores();
    map.setPaintProperty("voo-bairros", "fill-color", comAlfa(c.lote, v));
    map.setPaintProperty("voo-bairros-linha", "line-opacity", v);
  }
  function porBairros(dados) {
    clearTimeout(tBairros);
    map.getSource("voo-bairros").setData(dados);
    tBairros = setTimeout(function () { verBairros(1); }, 60);
  }
  function limparRecorte() {
    recortar(null); recorteCods = null; filtroAcesos();
    if (map.getSource("voo-bairros")) {
      verBairros(0); clearTimeout(tBairros);
      tBairros = setTimeout(function () { map.getSource("voo-bairros").setData(VAZIO); }, FADE_MS);
    }
    if (popB) popB.remove();
  }
  function camadasRecorte(antes, c) {
    var tr = { duration: FADE_MS, delay: 0 };
    ["voo-mascara0", "voo-mascara1", "voo-contorno0", "voo-contorno1", "voo-bairros"].forEach(function (id) { map.addSource(id, { type: "geojson", data: VAZIO }); });
    [0, 1].forEach(function (n) {
      map.addLayer({ id: "voo-mascara" + n, type: "fill", source: "voo-mascara" + n, paint: { "fill-color": paraFundo(0), "fill-color-transition": tr } }, antes);
    });
    map.addLayer({ id: "voo-bairros", type: "fill", source: "voo-bairros", paint: { "fill-color": comAlfa(c.lote, 0), "fill-color-transition": tr, "fill-opacity": ["get", "a"] } }, antes);
    map.addLayer({ id: "voo-bairros-linha", type: "line", source: "voo-bairros", paint: { "line-color": c.linha, "line-width": 1, "line-opacity": 0, "line-opacity-transition": tr } }, antes);
    [0, 1].forEach(function (n) {
      map.addLayer({ id: "voo-contorno" + n, type: "line", source: "voo-contorno" + n, paint: { "line-color": c.linha, "line-width": 2.6, "line-opacity": 0, "line-opacity-transition": tr } }, antes);
    });
  }
  function camera(aneis, pitch, zmin, zmax, ms) {
    var c = caixaDe(aneis), f = folga();
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    var k = map.cameraForBounds([[c[0], c[1]], [c[2], c[3]]], { padding: f }) || { center: [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2], zoom: zmin };
    map.flyTo({ center: k.center, zoom: Math.max(zmin, Math.min(zmax, k.zoom)), pitch: P(pitch), bearing: 0, duration: ms, curve: 1.4, easing: suave });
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
    feats.forEach(function (f) { f.properties.a = f.properties.q ? 0.14 + 0.66 * Math.sqrt(f.properties.p / max) : 0.02; });
    porBairros({ type: "FeatureCollection", features: feats });
  }
  /* ---------- 2. da cidade ao bairro ---------- */
  function quadradoAlvo(nome) {
    var m = ultimaM || O.ultima(); if (!m) return -1;
    var aneis = aneisDaRegional(nome), qs = O.quadrados(), best = -1, n = 0;
    for (var k = 0; k < qs.length; k++) {
      var q = qs[k], cnt = m.porQuad[k] || 0;
      if (cnt <= n) continue;
      if (dentro((q[3] + q[5]) / 2, (q[4] + q[6]) / 2, aneis)) { best = k; n = cnt; }
    }
    return best;
  }
  // o destino sai da resposta JÁ filtrada pela regional (um quadrado da divisa pode ter os lotes contados na vizinha)
  var esperaReg = null;
  function irRegional(nome) {
    if (voando || !carregou || esperaReg) return;
    var lugar = O.lugarAtual();
    if (lugar && lugar.tipo === "regional" && lugar.nome === nome) return voarRegional(nome);
    passo("Contando os lotes da regional " + nome + "…");
    var t = setTimeout(function () { if (esperaReg) { esperaReg = null; voarRegional(nome); } }, 4000);
    esperaReg = function () { clearTimeout(t); esperaReg = null; voarRegional(nome); };
    O.lugar(nome);
  }
  function voarRegional(nome) {
    lugarMapa = "regional:" + nome;
    pararGiro(); fecharCartao(false); acender(false);
    estado = "regiao"; regSel = nome; voando = true; kAlvo = -1; nomesTrecho = "";
    cel.classList.add("voo-perto"); $("voo-voltar").hidden = false; rotuloVoltar(); legenda();
    subirRegionais(0, 900); blocos(false);
    limparRecorte(); recortar(aneisDaRegional(nome)); ordemQuads = []; redesenharLotes();
    camera(recorte, 30, 10.5, 13.4, 2200);
    map.once("moveend", function () { voando = false; if (estado === "regiao") passo("Regional " + nome + " · toque num bairro"); });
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
  function voarQuadrado(k, nome, para) {
    pararGiro(); fecharCartao(false);
    estado = "bairro"; kAlvo = k; regSel = nome; voando = true; nomesTrecho = "";
    cel.classList.add("voo-perto");
    $("voo-voltar").hidden = false; rotuloVoltar();
    passo("Voando até " + para + "…");
    legenda();
    var q = O.quadrados()[k], centro = [(q[3] + q[5]) / 2, (q[4] + q[6]) / 2];
    var primeiro = carregarVizinhanca(k);
    // o destino é o meio dos lotes que respondem no quadrado (não o meio do quadrado), se chegar a tempo
    Promise.race([primeiro, new Promise(function (ok) { setTimeout(ok, 900); })]).then(function () {
      if (estado !== "bairro" || kAlvo !== k) return;
      var fs = (quads[k] || []).filter(function (f) { return f.properties.c; });
      if (fs.length) {
        var sx = 0, sy = 0; fs.forEach(function (f) { sx += f.properties.x; sy += f.properties.y; });
        centro = [sx / fs.length, sy / fs.length];
      }
      decolar(centro);
    });
  }
  function decolar(centro) {
    subirRegionais(0, VOO_IDA_MS * 0.55);
    blocos(false);
    // como no Radar: voo curto, proporcional à distância; os prédios do destino são pedidos já na decolagem
    var zf = (celular ? 15.5 : 16) + (regSel ? 0 : 0.7) - apertoZoom(), de = map.getCenter();
    var km = Math.hypot((centro[0] - de.lng) * 104, (centro[1] - de.lat) * 111);
    var dur = Math.round(Math.min(3200, 2000 + km * 90 + Math.abs(zf - map.getZoom()) * 120));
    adiantarPredios(centro);
    map.flyTo({ center: centro, zoom: zf, pitch: P(55), bearing: BEARING_CIDADE + 38, padding: folga(), duration: dur, curve: 1.4, easing: suave });
    map.once("moveend", function () {
      voando = false;
      acender(true);
      var k = kAlvo, nome = regSel;
      O.quadrado(k).then(function (r) {
        if (k !== kAlvo) return;
        var nomes = r.bairros && r.bairros.length ? r.bairros.join(" e ") : nome || "Este trecho";
        nomesTrecho = nomes; contarAcesos();
      });
    });
  }
  var aceso = false, fatorLotes = 0, animLotes = 0;
  function comAlfa(hex, a) { var n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + a.toFixed(3) + ")"; }
  /* com um lote escolhido, os outros que respondem recuam para um tom fraco: na tela, como na ficha, o vermelho é o do lote */
  var foco = 1, animFoco = 0, tTom = [];
  // pelo ESTADO de cada prédio (barato): trocar a regra de cor mandava o mapa refazer todos os prédios no meio do voo
  function tomPredios(t) { idsAcesos.forEach(function (cod) { poePred(cod, 1 - t); }); }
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
    var c = cores(), cheio = escuro() ? 0.5 : 0.42;
    map.setPaintProperty("voo-lotes-sim", "fill-color", comAlfa(c.lote, cheio * k * foco));
    map.setPaintProperty("voo-lotes-sim-borda", "line-color", comAlfa(c.lote, 0.95 * k * Math.min(1, foco * 2.5)));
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
  function carregarQuadrado(k) {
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
      fs.forEach(function (f) { f.properties.b = todos[f.properties.i] || 0; });
      quads[k] = fs; codsQ[k] = r[1].cods || [];
      redesenharLotes();
      if (recorteCods) filtroPredios();
    }).catch(function () { /* um quadrado que não baixou fica sem lotes; os outros seguem */ });
  }
  var idsAcesos = [], codSel = -1, nomesTrecho = "";
  // o número que a pessoa vê é o dos lotes acesos na tela (até 9 quadrados de 1 km), não só o do quadrado do meio
  function contarAcesos() {
    if (estado !== "bairro" || voando || !nomesTrecho) return;
    var n = 0; ordemQuads.forEach(function (k) { (quads[k] || []).forEach(function (f) { if (f.properties.c) n++; }); });
    passo(nomesTrecho + " e arredores · " + n.toLocaleString("pt-BR") + " lotes acesos · toque num deles");
  }
  var velhos = new Map(), porI = new Map(), porCod = null;     // índices dos lotes na memória (antes cada movimento do mouse varria até 9 mil lotes)
  function lotePorCod(cod) {
    if (!porCod) { porCod = new Map(); porI.forEach(function (f) { if (f.properties.cod) porCod.set(f.properties.cod, f); }); }
    return porCod.get(cod) || null;
  }
  var tPred = 0;
  function filtroPredios() {   // junta os quadrados que chegam perto um do outro num filtro só
    clearTimeout(tPred); tPred = setTimeout(function () {
      if (!recorteCods) return;
      var visto = {}; ordemQuads.forEach(function (k) { (quads[k] || []).forEach(function (f) { if (f.properties.b) visto[f.properties.b] = 1; }); });
      recorteCods = Object.keys(visto).map(Number); filtroAcesos();
    }, 120);
  }
  function filtroAcesos() {
    if (!map.getLayer("voo-predios-lote")) return;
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
    porI = new Map(); porCod = null; fs.forEach(function (f) { porI.set(f.properties.i, f); });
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
      if (z < (estado === "regiao" ? 9.8 : 11.6)) return void O.lugar(null);
      if (estado === "regiao" && z >= 14) { var meio = map.queryRenderedFeatures(map.project(map.getCenter()), { layers: ["voo-bairros"] }); if (meio.length) O.lugar(meio[0].properties.nome); }
      return;
    }
    if (estado === "cidade" && z >= 13.6) {
      var k = quadradoEm(map.getCenter()); if (k < 0) return;
      pararGiro(); estado = "bairro"; kAlvo = k; regSel = null; nomesTrecho = "";
      cel.classList.add("voo-perto"); $("voo-voltar").hidden = false;
      subirRegionais(0, 1400);
      blocos(false);
      legenda();
      carregarVizinhanca(k).then(function () { acender(true); O.quadrado(k).then(function (r) { nomesTrecho = r.bairros && r.bairros.length ? r.bairros.join(" e ") : "Este trecho"; contarAcesos(); }); });
      return;
    }
    if (estado !== "cidade" && z < 12.4) {
      // afastou até a cidade: os lotes apagam e as regionais sobem de novo, sem voo
      pararGiro(); fecharCartao(false); estado = "cidade"; acender(false);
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
        (quads[k] || []).forEach(function (f) { f.properties.c = sim[f.properties.i] ? 1 : 0; f.properties.cod = sim[f.properties.i] || 0; });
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
  function irLote(i, centro, cod) {
    if (voando) return;
    if (estado !== "lote") antesLote = vistaAtual();
    codSel = cod || -1; if (map.getLayer("voo-predios-lote")) filtroAcesos();
    pararGiro();
    estado = "lote"; selI = i; voando = true;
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
    map.flyTo({ center: centro, zoom: (celular ? 17.2 : 17.6) - apertoZoom() * 0.5, pitch: P(48), bearing: map.getBearing() + 32, duration: VOO_LOTE_MS, curve: 1.2, easing: suave,
      // o cartão cobre a parte de baixo no celular e a direita no computador: o lote fica no que sobra
      padding: (function () {
        var f = folga();
        if (celular) return { top: f.top, bottom: f.bottom, left: 0, right: 0 };
        return { top: f.top, bottom: f.bottom, left: f.left, right: f.right };
      })() });
    map.once("moveend", function () { voando = false; if (estado === "lote" && selI === i) girar(); });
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
      if (a && a.texto) $("voo-passo").textContent = a.texto;
      pousar();
      if (a && a.estado === "bairro") map.flyTo({ center: a.center, zoom: a.zoom, pitch: P(a.pitch), bearing: a.bearing, padding: a.folga, duration: 2000, curve: 1.3, easing: suave });
      else map.easeTo({ zoom: map.getZoom() - 1.6, pitch: P(58), padding: folga(), duration: 1600, easing: suave });
      rotuloVoltar();
    }
  }
  function vistaAtual() { return { estado: estado, folga: map.getPadding(), center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), texto: $("voo-passo").textContent }; }
  // o voo de recuo não pode ser cortado pelo reenquadramento do painel (no celular a gaveta sobe junto e parava o zoom no meio)
  function pousar() { voando = true; map.once("moveend", function () { voando = false; setTimeout(function () { if (window.OndeVoo) OndeVoo.painel(500); }, 60); }); }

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
    realceAtual = nome;
    try { if (map && map.getLayer("voo-reg-realce")) map.setFilter("voo-reg-realce", ["==", ["get", "nome"], nome || ""]); } catch (e) {}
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
    pararGiro(); fecharCartao(false); limparRecorte();
    estado = "cidade"; voando = true;
    acender(false);
    cel.classList.remove("voo-perto");
    $("voo-voltar").hidden = true;
    passo("Voltando à cidade…");
    legenda();
    var lugar = O.lugarAtual();
    if (tirarLugar && lugar && lugar.tipo === "regional") O.lugar(null);
    map.flyTo(Object.assign(cameraCidade(), { padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: VOO_VOLTA_MS, curve: 1.5, easing: suave, essential: true }));
    tSobe = setTimeout(function () { subirRegionais(1, VOO_VOLTA_MS * 0.5); blocos(true); }, VOO_VOLTA_MS * 0.45);
    map.once("moveend", function () {
      voando = false;
      passo("BH inteira · toque numa regional");
      ordemQuads = []; redesenharLotes();
      setTimeout(function () { if (estado === "cidade" && window.OndeVoo) OndeVoo.painel(500); }, 60);
    });
  }

  window.OndeVoo = {
    resposta: function (m, rc) { aplicarResposta(m, rc); },
    cidade: function () { voltarCidade(false); },
    // v6: o painel abriu ou fechou: a câmera reenquadra no que sobrou de mapa
    painel: function (ms) {
      if (!map || !carregou || voando) return;
      ms = ms == null ? 900 : ms;
      if (estado === "cidade") map.easeTo(Object.assign(cameraCidade(), { padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: ms, easing: suave }));
      // bairro ou regional: enquadra o contorno de novo (somar "padding" por cima empurrava o desenho para o topo)
      else if (recorte && estado !== "lote") camera(recorte, estado === "regiao" ? 30 : 50, estado === "regiao" ? 10.5 : 13.2, estado === "regiao" ? 13.4 : 16.4, ms);
      // com lote aberto, o giro segue; não mexe na câmera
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
