/* Mapa do lote no topo da ficha (Fase 1 do plano, docs/visao_e_plano.md).

   Como funciona, em uma frase: o fundo (ruas, quadras, nomes) vem de um
   serviço de mapas gratuito e sem chave (OpenFreeMap, dados do OpenStreetMap);
   por cima, desenhamos o contorno OFICIAL do lote e dos vizinhos (Cadastro
   Técnico da Prefeitura), que o nosso servidor manda pela rota /consulta/mapa.

   Regra: o mapa é um enfeite útil, nunca uma dependência. Se a biblioteca,
   o fundo ou a rota falharem, o bloco some e a ficha continua igual. */
(function () {
  "use strict";

  var el = document.getElementById("mapa-lote");
  if (!el) return;

  var LIB_JS = "/static/vendor/maplibre-gl.js?v=4.7.1";
  var LIB_CSS = "/static/vendor/maplibre-gl.css?v=4.7.1";
  var ESTILO = "https://tiles.openfreemap.org/styles/positron";

  var lat = parseFloat(el.getAttribute("data-lat"));
  var lon = parseFloat(el.getAttribute("data-lon"));

  var tempoLimite = setTimeout(function () { desistir("tempo esgotado"); }, 15000);
  var desistiu = false;

  /* Sem popup por cima da ficha: o desenho do lote (SVG) fica na tela e o fundo real do mapa
     só entra, por fade (.mapa-real), quando terminou de carregar (evento "idle", teto de 3 s
     depois de montado), para a pessoa não ver o mapa chegando aos pedaços. Se este script
     morrer, o CSS libera o fundo sozinho aos 6 s. */
  var liberado = false;
  var revelado = false;
  /* véu "Desenhando o mapa": some devagar (CSS .saindo) junto com a entrada do mapa real */
  var veu = document.getElementById("overlay-mapa");
  function soltarVeu() {
    if (!veu) return;
    var v = veu; veu = null;
    v.classList.add("saindo");
    setTimeout(function () {
      if (v.parentNode) v.parentNode.removeChild(v);
      // o mapa 3D espera este aviso: a passagem para o 3D começa 0,5 s depois que ele sai
      document.dispatchEvent(new Event("gabarito-veu-fora"));
    }, 1500);
  }
  setTimeout(soltarVeu, 5000); // teto: o véu nunca fica mais que 5 s
  function revelar() {
    soltarVeu();
    if (revelado) return;
    revelado = true;
    el.classList.add("mapa-real");
    var ph = el.querySelector(".mapa-placeholder");
    if (ph) {
      ph.classList.add("saindo");
      setTimeout(function () { if (ph.parentNode) ph.parentNode.removeChild(ph); }, 1600);
    }
  }
  var t0 = performance.now();
  /* Google Analytics: quanto o mapa levou para ficar pronto (via: idle = carregou completo,
     teto = passou de 4 s e a tela foi liberada mesmo assim, falha = o mapa não abriu) */
  function liberar(via) {
    if (liberado) return;
    liberado = true;
    try {
      if (typeof window.gtag === "function") {
        window.gtag("event", "mapa_pronto", { via: typeof via === "string" ? via : "idle", ms: Math.round(performance.now() - t0) });
      }
    } catch (e) { /* analytics é opcional */ }
  }
  /* "teto": a medição de analytics continua marcando o que passou de 4 s, como antes */
  var tetoOverlay = setTimeout(function () { liberar("teto"); }, 4000);

  if (!isFinite(lat) || !isFinite(lon)) return desistir("coordenadas ausentes");

  function desistir(motivo) {
    soltarVeu();
    liberar("falha");
    if (desistiu) return;
    desistiu = true;
    clearTimeout(tempoLimite);
    // com o desenho imediato (SVG) na tela, o bloco FICA: vira um mapa estático
    if (!el.querySelector(".mapa-placeholder")) el.classList.add("mapa-falhou");
    if (window.console) console.warn("[mapa] não exibido:", motivo);
  }

  function carregarCss(href) {
    var l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href; l.crossOrigin = "anonymous";
    document.head.appendChild(l);
  }

  function carregarJs(src, ok, erro) {
    var s = document.createElement("script");
    s.src = src; s.async = true; s.crossOrigin = "anonymous";
    s.onload = ok; s.onerror = erro;
    document.head.appendChild(s);
  }

  /* caixa que envolve todas as coordenadas de uma geometria GeoJSON */
  function estenderCaixa(caixa, coords) {
    if (typeof coords[0] === "number") {
      caixa[0] = Math.min(caixa[0], coords[0]); caixa[1] = Math.min(caixa[1], coords[1]);
      caixa[2] = Math.max(caixa[2], coords[0]); caixa[3] = Math.max(caixa[3], coords[1]);
      return;
    }
    for (var i = 0; i < coords.length; i++) estenderCaixa(caixa, coords[i]);
  }

  function escuro() { return document.documentElement.getAttribute("data-tema") === "escuro"; }
  function corTerra() { return escuro() ? "#E0684E" : "#B0402C"; }

  /* o fundo "positron" é cinza-frio: no modo claro aproxima do papel e da tinta do
     site; no modo escuro recolore tudo para o azul-tinta. Guarda o valor original de
     cada propriedade alterada para poder voltar ao claro sem recarregar o mapa. */
  var guardado = {};
  function pintar(map, id, prop, valor) {
    var k = id + "|" + prop;
    if (!(k in guardado)) guardado[k] = map.getPaintProperty(id, prop);
    map.setPaintProperty(id, prop, valor);
  }
  function aquecerFundo(map) {
    var estilo = map.getStyle(), noite = escuro();
    // 1º volta tudo ao original; 2º aplica o tema (assim claro <-> escuro não acumula resíduo)
    Object.keys(guardado).forEach(function (k) {
      var q = k.split("|");
      try { map.setPaintProperty(q[0], q[1], guardado[k]); } catch (e) {}
    });
    (estilo.layers || []).forEach(function (camada) {
      try {
        var id = camada.id, t = camada.type;
        if (noite) {
          if (t === "background") pintar(map, id, "background-color", "#141414");
          else if (t === "fill" && /water/.test(id)) pintar(map, id, "fill-color", "#202325");
          else if (t === "fill" && /building/.test(id)) pintar(map, id, "fill-color", "#1F1F1F");
          else if (t === "fill") pintar(map, id, "fill-color", "#181818");
          else if (t === "line" && /water/.test(id)) pintar(map, id, "line-color", "#202325");
          else if (t === "line" && /boundary/.test(id)) pintar(map, id, "line-color", "#454545");
          else if (t === "line") pintar(map, id, "line-color", "#3D3D3D");
          else if (t === "symbol") {
            pintar(map, id, "text-color", "#A9A7A0");
            pintar(map, id, "text-halo-color", "#141414");
          }
        } else if (t === "background") {
          pintar(map, id, "background-color", "#F2EDE0");
        } else if (t === "fill" && /water/.test(id)) {
          pintar(map, id, "fill-color", "#D6DCD8");
        } else if (t === "fill" && /landuse|park|landcover/.test(id)) {
          pintar(map, id, "fill-opacity", 0.35);
        } else if (t === "fill" && /building/.test(id)) {
          pintar(map, id, "fill-color", "#E4DDCB");
        } else if (t === "symbol") {
          pintar(map, id, "text-color", "#5C584C");
        }
      } catch (e) { /* camada sem essa propriedade: ignora */ }
    });
    // contorno e preenchimento do lote acompanham o tema
    try {
      if (map.getLayer("lote-preenchimento")) map.setPaintProperty("lote-preenchimento", "fill-color", corTerra());
      if (map.getLayer("lote-contorno")) map.setPaintProperty("lote-contorno", "line-color", corTerra());
    } catch (e) {}
  }

  /* Desenho imediato do lote (SVG) assim que os dados chegam, antes de a
     biblioteca e o fundo carregarem: a pessoa nunca vê um espaço vazio. Sai
     de cena quando o mapa real estiver pronto. */
  function placeholder(dados) {
    var fs = dados.features || [];
    var caixa = [Infinity, Infinity, -Infinity, -Infinity];
    fs.forEach(function (f) { estenderCaixa(caixa, f.geometry.coordinates); });
    if (!isFinite(caixa[0])) return null;
    var k = Math.cos(lat * Math.PI / 180);
    var w = (caixa[2] - caixa[0]) * k, h = caixa[3] - caixa[1];
    var NS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "mapa-placeholder");
    svg.setAttribute("viewBox", "0 0 " + (w * 1e5).toFixed(0) + " " + (h * 1e5).toFixed(0));
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    function anel(c) {
      return "M" + c.map(function (p) {
        return ((p[0] - caixa[0]) * k * 1e5).toFixed(0) + " " + ((caixa[3] - p[1]) * 1e5).toFixed(0);
      }).join("L") + "Z";
    }
    fs.forEach(function (f) {
      var g = f.geometry, partes = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
      var path = document.createElementNS(NS, "path");
      path.setAttribute("d", partes.map(function (poly) { return poly.map(anel).join(""); }).join(""));
      var lote = f.properties.papel === "lote";
      path.setAttribute("fill", lote ? "rgba(176,64,44,.42)" : "none");
      path.setAttribute("stroke", lote ? "#B0402C" : "#6E6858");
      path.setAttribute("stroke-width", lote ? "260" : "90");
      svg.appendChild(path);
    });
    el.insertBefore(svg, el.firstChild);
    el.classList.add("mapa-pronto");
    return svg;
  }

  /* Faixa VISÍVEL do mapa: o topo fica atrás da busca e o pé atrás da ficha (margens negativas).
     Medimos no navegador (não por conta no CSS) para centrar o lote e posicionar nota, zoom e botão
     CAD nos cantos do que a pessoa realmente vê. Guardado em --faixa-t / --faixa-b no elemento. */
  function faixa() {
    var m = el.getBoundingClientRect(), ficha = document.querySelector(".ficha");
    var acima = el.previousElementSibling;
    while (acima) {
      var pos = getComputedStyle(acima).position;
      if (acima.offsetHeight > 0 && pos !== "fixed" && pos !== "absolute") break;
      acima = acima.previousElementSibling;
    }
    var t = acima ? Math.max(0, Math.round(acima.getBoundingClientRect().bottom - m.top)) : 0;
    var b = ficha ? Math.max(0, Math.round(m.bottom - ficha.getBoundingClientRect().top)) : 0;
    el.style.setProperty("--faixa-t", t + "px");
    el.style.setProperty("--faixa-b", b + "px");
    return { t: t, b: b };
  }
  faixa();
  window.addEventListener("resize", faixa);
  window.addEventListener("load", faixa);

  function montar() {
    var toque = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    var map;
    try {
      map = new maplibregl.Map({
        container: el,
        style: ESTILO,
        center: [lon, lat],
        zoom: 17.2,
        // crédito próprio na legenda (sempre visível, uma linha): o do MapLibre
        // se abria sozinho e cobria a faixa do mapa no celular
        attributionControl: false,
        // mapa QUASE PARADO (pedido do Arthur): nada de arrastar, girar ou pinçar;
        // só os botões + e − (zoom). A página rola normalmente por cima dele.
        interactive: true, scrollZoom: false, dragPan: false, dragRotate: false,
        touchZoomRotate: false, doubleClickZoom: false, boxZoom: false, keyboard: false,
        touchPitch: false, pitchWithRotate: false,
        maxZoom: 19.5, minZoom: 13
      });
    } catch (e) { return desistir("WebGL indisponível"); }

    var montado = false;
    map.on("error", function (ev) {
      // erro de um ladrilho isolado não derruba o mapa; só desiste se o estilo nem chegou
      if (!montado) desistir(ev && ev.error ? ev.error.message : "erro no fundo");
    });

    // "style.load" (e não "load"): "load" espera TODOS os ladrilhos do fundo, o
    // que levou >4 s no teste de celular. Aqui o lote aparece logo e as ruas
    // vão preenchendo por trás.
    // o mapa (biblioteca + estilo + ladrilhos) começa a carregar já; o contorno do
    // lote (rota /consulta/mapa) corre em paralelo e entra assim que chegar
    map.once("style.load", function () {
      dadosPromessa.then(function (dados) {
      if (desistiu) return;
      montado = true;
      aquecerFundo(map);
      map.addSource("ctm", { type: "geojson", data: dados });

      map.addLayer({ id: "vizinhos-linha", type: "line", source: "ctm",
        filter: ["==", ["get", "papel"], "vizinho"],
        paint: { "line-color": "#6E6858", "line-width": 0.8, "line-opacity": 0.75 } });
      map.addLayer({ id: "lote-preenchimento", type: "fill", source: "ctm",
        filter: ["==", ["get", "papel"], "lote"],
        paint: { "fill-color": corTerra(), "fill-opacity": 0.42 } });
      map.addLayer({ id: "lote-contorno", type: "line", source: "ctm",
        filter: ["==", ["get", "papel"], "lote"],
        paint: { "line-color": corTerra(), "line-width": 2.4 } });

      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

      // enquadra o lote no meio da faixa visível (a máscara apaga as bordas)
      var lote = (dados.features || []).filter(function (f) { return f.properties.papel === "lote"; })[0];
      if (lote) {
        var caixa = [Infinity, Infinity, -Infinity, -Infinity];
        estenderCaixa(caixa, lote.geometry.coordinates);
        // o lote vai para o centro da faixa VISÍVEL (a busca cobre o topo e a ficha o pé)
        var f = faixa();
        var largura = el.clientWidth;
        var lado = Math.max(40, Math.round(largura / 2 - 160));
        var limites = [[caixa[0], caixa[1]], [caixa[2], caixa[3]]];
        var centroLote = [(caixa[0] + caixa[2]) / 2, (caixa[1] + caixa[3]) / 2];
        var cam = map.cameraForBounds(limites, {
          padding: { top: f.t + 24, bottom: f.b + 24, left: lado, right: lado }, maxZoom: 18.6
        });
        // visão padrão = 1 clique de "−" mais longe do enquadramento justo (pedido do Arthur)
        var zd = Math.max(14, (cam && typeof cam.zoom === "number" ? cam.zoom : 18.6) - 1);
        map.jumpTo({ center: centroLote, zoom: zd, padding: { top: f.t, bottom: f.b, left: 0, right: 0 } });
        map.setMinZoom(zd); // até a vizinhança larga chegar, não afasta além da visão padrão
        window.addEventListener("resize", function () { f = faixa(); map.setPadding({ top: f.t, bottom: f.b, left: 0, right: 0 }); });

        // vizinhança larga: busca DEPOIS de o lote já estar na tela, cobrindo a faixa visível mesmo no
        // máximo afastamento (2 cliques além da visão padrão); só então libera o zoom para longe
        var zLonge = Math.max(15, zd - 2);
        var mpp = function (z) { return 78271.517 * Math.cos(lat * Math.PI / 180) / Math.pow(2, z); };
        var rx = Math.min(1000, Math.ceil(el.clientWidth / 2 * mpp(zLonge) * 1.08));
        var ry = Math.min(450, Math.ceil(el.clientHeight / 2 * mpp(zLonge) * 1.15));
        fetch("/consulta/mapa?lat=" + lat.toFixed(6) + "&lon=" + lon.toFixed(6) + "&rx=" + rx + "&ry=" + ry)
          .then(function (r) { if (!r.ok) throw new Error("vizinhança larga: " + r.status); return r.json(); })
          .then(function (larga) {
            if (desistiu || !larga.features || !larga.features.length) return;
            var soLote = (dados.features || []).filter(function (x) { return x.properties.papel === "lote"; });
            map.getSource("ctm").setData({ type: "FeatureCollection", features: soLote.concat(larga.features) });
            // se a caixa bateu no teto do servidor, limita o afastamento para a borda nunca aparecer
            var zx = Math.log2(78271.517 * Math.cos(lat * Math.PI / 180) * (el.clientWidth / 2) * 1.08 / rx);
            var zy = Math.log2(78271.517 * Math.cos(lat * Math.PI / 180) * (el.clientHeight / 2) * 1.15 / ry);
            map.setMinZoom(Math.min(zd, Math.max(zLonge, zx, zy)));
          }).catch(function () { /* sem a vizinhança larga o mapa segue como estava */ });
      } else {
        // lote não identificado: marca só o ponto pesquisado
        new maplibregl.Marker({ color: "#B0402C" }).setLngLat([lon, lat]).addTo(map);
        map.setMinZoom(16);
      }

      // mostra já: o fundo continua chegando em pedaços, mas o lote já está
      // desenhado. (Esperar o "idle" levava vários segundos no celular.)
      clearTimeout(tempoLimite);
      el.classList.add("mapa-pronto");
      // o desenho SVG continua visível; o fundo real (ainda a 0 de opacidade) entra em revelar()
      // trocar o tema com a ficha aberta: recolore o mapa na hora
      document.addEventListener("gabarito-tema", function () { if (!desistiu) aquecerFundo(map); });
      // só depois do enquadramento final: o primeiro "idle" costuma vir antes dele
      map.once("idle", function () { liberar("idle"); revelar(); });
      setTimeout(revelar, 3000); // teto: mesmo que o "idle" demore, o fundo entra após 3 s
      // 3D: começa a carregar já (junto com o fundo plano, escondido pelo aviso), mas só depois de a página
      // carregar (nunca atrasa a ficha). Assim os prédios já estão prontos quando o aviso sai.
      if (lote) depoisDaPagina(function () { carregar3D(map, lote); });
      }).catch(function (e) { desistir(e.message); });
    });
  }

  function depoisDaPagina(fazer) {
    if (document.readyState === "complete") setTimeout(fazer, 300);
    else window.addEventListener("load", function () { setTimeout(fazer, 300); });
  }

  /* prédios em 3D (mapa-3d.js). Quem pediu economia de dados fica no mapa plano. */
  function carregar3D(map, lote) {
    var rede = navigator.connection;
    if (rede && (rede.saveData || /^(slow-)?2g$/.test(rede.effectiveType || ""))) return;
    if (navigator.deviceMemory && navigator.deviceMemory <= 1) return;   // aparelho muito fraco: fica no plano
    carregarJs(el.getAttribute("data-3d-js") || "/static/mapa-3d.js", function () {
      if (window.GabaritoMapa3D) {
        window.GabaritoMapa3D({ map: map, el: el, lote: lote, base: el.getAttribute("data-predios") || "/predios" });
      }
    }, function () { /* sem o arquivo, o mapa segue plano */ });
  }

  carregarCss(LIB_CSS);
  var dadosPromessa = fetch("/consulta/mapa?lat=" + lat.toFixed(6) + "&lon=" + lon.toFixed(6))
    .then(function (r) { if (!r.ok) throw new Error("rota do mapa: " + r.status); return r.json(); })
    .then(function (d) { if (!desistiu) placeholder(d); return d; });
  dadosPromessa.catch(function (e) { desistir(e.message); });

  carregarJs(LIB_JS, function () {
    if (!window.maplibregl) return desistir("biblioteca não carregou");
    montar();
  }, function () { desistir("biblioteca não carregou"); });
})();
