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

  /* Chegada ao lote (parte 2; a parte 1 é chegada.js, na home): se a busca veio da página inicial agora há pouco, esta
     página abriu coberta pelo mesmo mapa de BH visto de longe (html.chegando). Aqui a câmera continua a descida até o lote,
     o mapa volta ao lugar dele e a ficha sobe de baixo. Sem a câmera guardada, ou em aparelho fraco, é a ficha de sempre. */
  var html = document.documentElement;
  var chegada = null;
  if (html.classList.contains("chegando")) {
    try { chegada = JSON.parse(sessionStorage.getItem("gab-chegada") || "null"); sessionStorage.removeItem("gab-chegada"); } catch (e) { chegada = null; }
    var redeC = navigator.connection;
    if (!chegada || !isFinite(chegada.z) || !chegada.c || !isFinite(chegada.c[0]) || !isFinite(chegada.c[1]) ||
        (redeC && redeC.saveData) ||
        (navigator.deviceMemory && navigator.deviceMemory <= 1)) {
      chegada = null; html.classList.remove("chegando");
    }
  }
  var chegando = !!chegada;
  var leve = !!(chegada && chegada.lento);      // a página anterior mediu um aparelho lento (chegada.js)
  var Z_PRE = 15.4, DURACAO_DESCIDA_MS = 8000, VOO_MAX_MS = 5600;
  var fase1ok = false, dadosOk = false, pronto3d = false, fase2feita = false, fimFeito = false, pediu3d = false, camada3d = false;
  var mapaC = null, loteC = null, alvoC = null, dadosC = null, t0Chegada = performance.now();
  /* 15 s sem mapa: avisa e oferece tentar de novo, mas continua carregando (se chegar, o aviso sai sozinho) */
  var tempoLimite = setTimeout(function () { avisar("O mapa está demorando para carregar."); }, 15000);
  var desistiu = false, avisoMapa = null;

  function avisar(texto) {
    tirarAviso();
    soltarVeu();
    var d = avisoMapa = document.createElement("div");
    d.setAttribute("role", "status"); d.className = "mapa-aviso";
    d.style.cssText = "position:absolute;z-index:6;left:50%;top:calc(var(--faixa-t, 0px) + 16px);transform:translateX(-50%);width:max-content;max-width:calc(100% - 32px);" +
      "box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px;padding:10px 14px;background:var(--papel-vivo);color:var(--tinta);" +
      "border:1.5px solid var(--tinta);font:500 13px/1.4 var(--sans);opacity:0;transition:opacity .4s ease";
    var t = document.createElement("span"); t.textContent = texto;
    var b = document.createElement("button");
    b.type = "button"; b.textContent = "Tentar de novo";
    b.style.cssText = "padding:6px 12px;border:1.5px solid var(--tinta);background:var(--tinta);color:var(--papel-vivo);font:600 12.5px var(--sans);cursor:pointer";
    b.addEventListener("click", function () { location.reload(); });
    d.appendChild(t); d.appendChild(b); el.appendChild(d);
    el.classList.add("mapa-pronto");
    requestAnimationFrame(function () { requestAnimationFrame(function () { d.style.opacity = "1"; }); });
  }
  function tirarAviso() {
    if (avisoMapa && avisoMapa.parentNode) avisoMapa.parentNode.removeChild(avisoMapa);
    avisoMapa = null;
  }

  /* Sem popup por cima da ficha: o desenho do lote (SVG) fica na tela e o fundo real do mapa
     só entra, por fade (.mapa-real), quando terminou de carregar (evento "idle", teto de 3 s
     depois de montado), para a pessoa não ver o mapa chegando aos pedaços. Se este script
     morrer, o CSS libera o fundo sozinho aos 6 s. */
  var liberado = false;
  var revelado = false;
  /* véu "Desenhando o mapa": some devagar (CSS .saindo) junto com a entrada do mapa real */
  var veu = document.getElementById("overlay-mapa");
  if (chegando && veu) { if (veu.parentNode) veu.parentNode.removeChild(veu); veu = null; }   // o mapa que desce no lugar do aviso
  /* O aviso também espera o 3D ficar pronto (prédios carregados e desenhados), para a passagem do plano
     para o 3D começar logo que ele sai (pedido do dono, 17/12/2026). Não espera para sempre: o 3D avisa
     ("gabarito-3d-pronto" ou "gabarito-3d-fora") ou, no pior caso, o teto de 11 s libera. */
  var esperando3d = !!veu;
  function marcar3D() { esperando3d = false; pronto3d = true; soltarVeu(); if (chegando) fase2(); }
  document.addEventListener("gabarito-3d-pronto", marcar3D);
  document.addEventListener("gabarito-3d-fora", marcar3D);
  setTimeout(marcar3D, 11000);
  function soltarVeu() {
    if (!veu || esperando3d) return;
    var v = veu; veu = null;
    v.classList.add("saindo");
    // o mapa 3D espera este aviso: a passagem para o 3D começa 0,5 s depois que ele sai (a dissolução dura 1,3 s;
    // o evento sai aos 0,9 s, quando o véu já está quase transparente, para o 3D começar junto com o fim dele)
    setTimeout(function () { document.dispatchEvent(new Event("gabarito-veu-fora")); }, 900);
    setTimeout(function () { if (v.parentNode) v.parentNode.removeChild(v); }, 1500);
  }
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
    if (chegando && !fimFeito) { fimFeito = true; el.classList.remove("chegada"); html.classList.remove("chegando"); }   // nunca deixa a tela coberta
    soltarVeu();
    marcar3D();
    liberar("falha");
    if (desistiu) return;
    desistiu = true;
    clearTimeout(tempoLimite);
    // com o desenho imediato (SVG) na tela, o bloco FICA: vira um mapa estático
    if (!el.querySelector(".mapa-placeholder")) { el.classList.add("mapa-falhou"); el.style.display = "block"; }   // o bloco fica, com o recado
    avisar("O mapa não carregou.");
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
        if (/^mk-/.test(id)) return;   // as camadas do Mercado têm cores próprias (mercado.js); pintá-las aqui piscava cinza
        if (noite) {
          if (t === "background") pintar(map, id, "background-color", "#141414");
          else if (t === "fill" && /water/.test(id)) pintar(map, id, "fill-color", "#202325");
          else if (t === "fill" && /building/.test(id)) { pintar(map, id, "fill-color", "#1F1F1F"); pintar(map, id, "fill-outline-color", "#242424"); }
          else if (t === "fill") pintar(map, id, "fill-color", "#181818");
          else if (t === "line" && /water/.test(id)) pintar(map, id, "line-color", "#202325");
          else if (t === "line" && /boundary/.test(id)) pintar(map, id, "line-color", "#454545");
          else if (t === "line") pintar(map, id, "line-color", "#3D3D3D");
          else if (t === "symbol") {
            pintar(map, id, "text-color", "#A9A7A0");
            pintar(map, id, "text-halo-color", "#141414");
            if (/shield/.test(id)) { pintar(map, id, "icon-opacity", 0); pintar(map, id, "text-opacity", 0); }   // placas de rodovia: brancas, saltavam no escuro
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
    if (leve) {
      // posicionar os nomes é quase metade do custo de cada quadro num aparelho lento: durante o voo eles não entram, só já perto do lote
      (map.getStyle().layers || []).forEach(function (c) {
        if (c.type === "symbol" && !((c.minzoom || 0) >= 15.5)) try { map.setLayerZoomRange(c.id, 15.5, c.maxzoom || 24); } catch (e) {}
      });
    }
    if (chegando) {
    (map.getStyle().layers || []).forEach(function (c) {
      var mz = c.minzoom, prop = c.type === "fill" ? "fill-opacity" : c.type === "line" ? "line-opacity" : null;
      if (!prop || !(mz >= 8)) return;
      try {
        var v = map.getPaintProperty(c.id, prop);
        if (v === undefined) v = 1;
        if (typeof v !== "number") return;
        map.setLayerZoomRange(c.id, Math.max(0, mz - 0.6), c.maxzoom || 24);
        map.setPaintProperty(c.id, prop, ["interpolate", ["linear"], ["zoom"], mz - 0.6, 0, mz + 0.7, v]);
      } catch (e) {}
    });
    }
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
    var fx = w * 0.05e5, fy = h * 0.05e5;   // um respiro, para o traço da borda não ser cortado
    svg.setAttribute("viewBox", [-fx, -fy, w * 1e5 + 2 * fx, h * 1e5 + 2 * fy].map(function (n) { return n.toFixed(0); }).join(" "));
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
      path.setAttribute("stroke-width", lote ? "2.4" : "1");
      path.setAttribute("vector-effect", "non-scaling-stroke");   // espessura em pixels da tela (em unidades do desenho virava um borrão)
      svg.appendChild(path);
    });
    el.insertBefore(svg, el.firstChild);
    el.classList.add("mapa-pronto");
    el.classList.remove("mapa-falhou");
    return svg;
  }

  /* Faixa VISÍVEL do mapa: o topo fica atrás da busca e o pé atrás da ficha (margens negativas).
     Medimos no navegador (não por conta no CSS) para centrar o lote e posicionar nota, zoom e botão
     CAD nos cantos do que a pessoa realmente vê. Guardado em --faixa-t / --faixa-b no elemento. */
  function faixa() {
    // o mapa sobe por trás da caixa de busca e para seco embaixo da barra do topo (sem desvanecer em cima):
    // estica o bloco para cima até a barra, sem mexer onde o pé dele fica
    // no meio da passagem para as abas Estudar/Levar (palco.js) a altura está animando: valem as últimas medidas
    if (el.classList.contains("palco-anima") || el.classList.contains("voando")) return medidas;   // voando: troca entre a ficha de baixo e a do lado (v2.js)
    el.style.marginTop = ""; el.style.height = ""; el.style.removeProperty("--extra-t");
    if (el.classList.contains("cheio") || el.classList.contains("chegada")) return { t: 0, b: 0 };
    var noPalco = el.classList.contains("com-palco");
    if (noPalco) el.classList.remove("com-palco");    // mede sempre o bloco como ele é na aba "A lei"
    var r = medir();
    if (noPalco) el.classList.add("com-palco");
    return r;
  }
  var medidas = { t: 0, b: 0 };
  function medir() {
    var barra = document.querySelector("nav");
    if (barra) {
      var d = Math.round(el.getBoundingClientRect().top + window.pageYOffset - barra.offsetHeight);
      if (d > 0 && d < 600) {
        var cs = getComputedStyle(el);
        el.style.marginTop = (parseFloat(cs.marginTop) - d) + "px";
        el.style.height = (parseFloat(cs.height) + d) + "px";
        el.style.setProperty("--extra-t", d + "px");
      }
    }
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
    return (medidas = { t: t, b: b });
  }
  faixa();
  window.addEventListener("resize", faixa);
  window.addEventListener("load", faixa);
  // chegada: o bloco do mapa vira uma tela inteira fixa até a descida acabar (medido ANTES, no lugar normal dele)
  var legendaC = null;
  var bandaPronta = null;
  if (chegando) {
    bandaPronta = banda();
    el.style.marginTop = ""; el.style.height = "";   // a medida é do bloco no lugar dele; a tela cheia não a herda
    el.classList.add("chegada", "mapa-pronto"); try { window.scrollTo(0, 0); } catch (e) {}
    // o mesmo aviso do pé da cobertura da home, para a passagem de uma página à outra não ter emenda
    legendaC = document.createElement("div");
    legendaC.className = "chegada-legenda"; legendaC.setAttribute("role", "status");
    legendaC.innerHTML = '<span class="carregando-spinner"></span><span>Desenhando o mapa do lote…</span>';
    el.appendChild(legendaC);
  }

  /* faixa visível do mapa em coordenadas da janela (como ficará quando voltar ao lugar), com o bloco fora da tela cheia */
  function banda() {
    var f = faixa(), m = el.getBoundingClientRect();
    var r = { f: f, ya: m.top + f.t, yb: m.bottom - f.b, larg: el.clientWidth, alt: el.clientHeight };
    return r;
  }

  /* a câmera final (a "visão padrão" da ficha) para uma faixa dada: o mesmo enquadramento do código antigo */
  function calcularAlvo(map, lote, padTop, padBottom) {
    var caixa = [Infinity, Infinity, -Infinity, -Infinity];
    estenderCaixa(caixa, lote.geometry.coordinates);
    var lado = Math.max(40, Math.round(el.clientWidth / 2 - 160));
    var cam = map.cameraForBounds([[caixa[0], caixa[1]], [caixa[2], caixa[3]]],
      { padding: { top: padTop + 24, bottom: padBottom + 24, left: lado, right: lado }, maxZoom: 18.6 });
    return { zd: Math.max(14, (cam && typeof cam.zoom === "number" ? cam.zoom : 18.6) - 1), centro: [(caixa[0] + caixa[2]) / 2, (caixa[1] + caixa[3]) / 2] };
  }

  function tentar3D(map) {
    if (!chegando || pediu3d || !camada3d || !loteC) return;
    pediu3d = true;
    carregar3D(map, loteC);
  }

  /* Curva de movimento "Hermite": parte já com a velocidade v0 (níveis de zoom por segundo) e termina parada se v1 = 0.
     Assim a câmera NUNCA fica parada na passagem de um trecho para o outro (pedido do dono, 18/12/2026). */
  function hermite(v0, v1, dur, dz) {
    var s0 = Math.min(1.6, Math.abs(v0) * dur / Math.max(0.5, Math.abs(dz))), s1 = Math.min(1.6, Math.abs(v1) * dur / Math.max(0.5, Math.abs(dz)));
    return function (t) { return (t * t * t - 2 * t * t + t) * s0 + (-2 * t * t * t + 3 * t * t) + (t * t * t - t * t) * s1; };
  }
  /* zoom em que a foto da página anterior está agora (ela segue se aproximando sozinha; ver base.html) */
  function zoomDaFoto() {
    var ft = html._gabFoto;
    if (!chegada) return 0;
    if (!ft) return chegada.z;
    return Math.min(17, chegada.z + ft.z(relogioDaFoto()));
  }
  function relogioDaFoto() { try { return Math.min(12, (Number(html._gabFoto.a.currentTime) || 0) / 1000); } catch (e) { return 0; } }
  function velHome() { return html._gabFoto ? html._gabFoto.v(relogioDaFoto()) : 0.2; }     // o voo parte na velocidade em que a foto está
  var VEL_ESPERA = 0.1;      // níveis de zoom por segundo: o ritmo lento da home e o da espera

  /* 1ª metade: do mapa de BH de longe até perto do lote, devagar, junto com o carregamento da ficha e dos prédios.
     Chegando perto sem os prédios prontos, segue descendo ainda mais devagar (nunca para). */
  /* Bastidores (24/12/2026): enquanto a foto da página anterior cobre a tela e continua se aproximando sozinha, o mapa daqui, invisível,
     carrega a vista de longe, vai até o lote, baixa ruas e prédios, monta o 3D e volta. Tudo o que travava a descida (download, envio à placa
     de vídeo, compilação dos programas de desenho) acontece aqui, onde não se vê. Com tudo pronto a descida é um voo só; se demorar mais que o
     teto, a cortina abre e segue o caminho antigo (desce devagar e acelera quando o 3D ficar pronto). */
  var TETO_BASTIDORES_MS = 4200, bastidores = false, voarSem3D = false;
  // desde que a ficha chegou ao navegador (performance.now() sozinho contaria também a espera do servidor, até 1 min quando ele dorme)
  function decorrido() { return performance.now() - t0Chegada; }
  function nosBastidores(map) {
    if (!html._gabFoto) return fase1(map);            // sem foto em movimento não há o que cubra: caminho antigo
    bastidores = true;
    var acabou = false, longe = { center: chegada.c, pitch: 0, bearing: 0 };
    /* espera a vista atual estar desenhada (ou o limite). Os 2 desenhos antes de perguntar são essenciais: logo depois de um jumpTo o mapa
       ainda não pediu os pedaços novos e responde "tudo carregado". */
    function pronto(ok, limite) {
      var t = performance.now(), n = 0, conta = function () { n++; map.triggerRepaint(); };
      map.on("render", conta); map.triggerRepaint();
      (function olhar() {
        if (acabou) return void map.off("render", conta);
        if (performance.now() - t > limite || (n > 2 && map.areTilesLoaded())) { map.off("render", conta); return ok(); }
        setTimeout(olhar, 30);
      })();
    }
    function abrir() {                                // volta para longe, espera desenhar (os pedaços já estão no cache da página anterior) e abre
      if (acabou) return;
      clearTimeout(teto);
      longe.zoom = zoomDaFoto(); map.jumpTo(longe);
      pronto(function () {
        if (acabou) return; acabou = true;
        longe.zoom = zoomDaFoto(); map.jumpTo(longe);
        var n = 0, pintou = function () { if (++n < 2) return map.triggerRepaint();   // pede o 2º desenho: em repouso ele não viria sozinho
          map.off("render", pintou); bastidores = false; fase1(map); };   // só aqui o voo pode começar
        map.on("render", pintou); map.triggerRepaint();
      }, 1800);                                       // a cortina nunca abre para um mapa em branco
    }
    var voltando = false, voltar = function () { if (!voltando) { voltando = true; abrir(); } };
    var teto = setTimeout(voltar, Math.max(300, TETO_BASTIDORES_MS - decorrido()));
    /* ordem: 1. a vista de longe (é a que a cortina vai mostrar; os dados do lote ainda estão chegando mesmo); 2. o destino, com os prédios;
       3. o meio do caminho; 4. de volta à de longe, que já está na memória */
    var foi = false;
    function irAoDestino() {
      if (foi || acabou || voltando) return; foi = true;
      map.jumpTo({ center: [lon, lat], zoom: 16.4 });
      camada3d = true; tentar3D(map);
      esperar();
    }
    pronto(function () { (function comDados() { if (dadosOk) irAoDestino(); else if (!acabou && !voltando) setTimeout(comDados, 30); })(); }, 1300);
    function esperar() {                              // contorno do lote + prédios desenhados uma vez (ensaio) + ruas do destino
      if (acabou || voltando) return;
      if (loteC && !largaPedida) {         // a vizinhança larga (~360 KB) também chega e é desenhada aqui, e não no pouso
        var bp = bandaPronta;
        porLarga(map, calcularAlvo(map, loteC, Math.round(bp.ya), Math.max(0, Math.round(el.clientHeight - bp.yb))).zd, bp.larg, bp.alt);
      }
      if (!(pronto3d || !loteC)) return void setTimeout(esperar, 30);
      pronto(function () {
        // o meio do caminho: sem isto a descida passava por pedaços em branco (o mapa chega lá antes das ruas)
        map.jumpTo({ zoom: 13.6 });
        pronto(voltar, Math.max(300, Math.min(900, TETO_BASTIDORES_MS - decorrido())));
      }, 900);
    }
  }

  function fase1(map) {
    if (fase2feita || fimFeito) return;
    if (dadosOk && loteC && html._gabFoto) {          // um voo só, de longe até o lote. Se os prédios não ficaram prontos no prazo, voa assim mesmo:
      voarSem3D = true;                               // eles entram quando chegarem (esperar por eles descendo devagar levava a 17 s)
      map.jumpTo({ zoom: zoomDaFoto() });
      el.classList.add("mapa-visivel");
      fase1ok = true;
      return fase2();
    }
    var olha = function () { if (map.getZoom() >= 15.05) { map.off("zoom", olha); camada3d = true; tentar3D(map); } };
    map.on("zoom", olha);
    // até o fundo chegar, o que aparece é o esboço do contorno de BH (CSS, instantâneo); o mapa de verdade entra por fade
    // quando termina de carregar (mínimo 0,7 s, para não entrar vazio), ou no teto de 2,2 s
    var andou = false;
    var andar = function () {
      if (andou) return; andou = true;
      map.off("render", quando);
      if (!fase2feita && !fimFeito) { try { map.jumpTo({ zoom: zoomDaFoto() }); } catch (e) {} }   // entra exatamente onde a foto está
      el.classList.add("mapa-visivel");
      if (fase2feita || fimFeito) return;
      var dz = Z_PRE - map.getZoom();
      var dur = Math.round(Math.min(DURACAO_DESCIDA_MS, Math.max(1600, Math.abs(dz) * 2600)));
      map.easeTo({ center: [lon, lat], zoom: Math.max(Z_PRE, map.getZoom()), duration: dur, easing: hermite(velHome(), VEL_ESPERA, dur / 1000, dz), essential: true });
      map.once("moveend", function () {
        fase1ok = true;
        olha();
        if (fase2feita || fimFeito) return;
        map.easeTo({ center: [lon, lat], zoom: Z_PRE + 1.4, duration: 12000, easing: function (t) { return t; }, essential: true });   // espera descendo
      });
    };
    // parado no MESMO quadro da página anterior até o mapa daqui estar desenhado: aí a troca não aparece
    var quando = function () { if (map.areTilesLoaded()) andar(); };
    map.on("render", quando);
    map.once("idle", andar);
    setTimeout(andar, 9000);   // só em último caso: antes disso o quadro anterior é melhor que um mapa vazio
  }

  /* 2ª metade: tudo pronto (ficha e prédios do 3D, ou o teto de 11 s) => ACELERA: o último "boom" até o enquadramento do lote.
     Se estiver pronto antes de a descida lenta chegar, a câmera acelera de onde estiver. */
  function fase2() {
    if (!chegando || bastidores || fase2feita || fimFeito || !mapaC || !dadosOk || !(pronto3d || voarSem3D)) return;
    fase2feita = true;
    if (!loteC) return fimChegada();
    var b = bandaPronta, pad = { top: Math.round(b.ya), bottom: Math.max(0, Math.round(el.clientHeight - b.yb)), left: 0, right: 0 };
    alvoC = calcularAlvo(mapaC, loteC, pad.top, pad.bottom);
    var dz = alvoC.zd - mapaC.getZoom();
    var dur = Math.round(Math.min(2600, Math.max(1100, 900 + Math.abs(dz) * 260))), v0 = fase1ok ? VEL_ESPERA : 0.3;
    if (dz > 3) { dur = Math.round(Math.min(leve ? 3200 : VOO_MAX_MS, 1400 + dz * 620)); v0 = velHome(); }        // voo inteiro, de BH ao lote, sem parada
    mapaC.easeTo({ center: alvoC.centro, zoom: alvoC.zd, padding: pad, duration: dur, easing: hermite(v0, 0, dur / 1000, dz), essential: true });
    // só DEPOIS do easeTo: ele interrompe o movimento anterior e esse "moveend" não conta
    mapaC.once("moveend", fimChegada);
    setTimeout(fimChegada, dur + 1500);
  }

  /* o mapa volta ao lugar dele (sem salto: mesma faixa, mesmo zoom) e a ficha sobe de baixo */
  function fimChegada() {
    if (fimFeito) return;
    fimFeito = true;
    var map = mapaC;
    // mede a faixa com o bloco já no lugar mas ANTES de a ficha começar a subir (senão ela conta como se já estivesse longe)
    el.classList.remove("chegada");
    var f = faixa();
    if (legendaC) { legendaC.classList.add("saindo"); var lg = legendaC; setTimeout(function () { if (lg.parentNode) lg.parentNode.removeChild(lg); }, 600); }
    html.classList.add("chegada-sobe");
    el.classList.add("chegada-fim");
    html.classList.remove("chegando");
    // o 3D espera este aviso: começa a inclinar 0,5 s depois da ficha começar a subir (ou depois de a câmera chegar ao lote)
    var avisou = false;
    var avisar3D = function () { if (avisou) return; avisou = true; document.dispatchEvent(new Event("gabarito-veu-fora")); };
    if (map) {
      try { map.stop(); } catch (e) {}
      map.resize();
      map.setPadding({ top: f.t, bottom: f.b, left: 0, right: 0 });
      /* Sempre termina com o lote enquadrado. A descida pode ter sido cortada no meio (teto de tempo, aba trocada durante
         a descida: o navegador congela a animação e o mapa ficava parado no Centro). Longe do alvo: vai até ele devagar,
         e só então trava o zoom mínimo (travar antes daria um salto) e solta o 3D. */
      if (loteC) {
        if (!alvoC) alvoC = calcularAlvo(map, loteC, f.t, f.b);
        var travou = false;
        var travar = function () {
          if (travou) return;
          if (map.isMoving()) return void map.once("moveend", travar);   // travar o zoom com a câmera andando daria um salto
          travou = true;
          if (dadosC) { map.setMinZoom(alvoC.zd); posEnquadramento(map, dadosC, alvoC.zd); }
          avisar3D();
        };
        var pa = map.project(alvoC.centro), pc = map.project(map.getCenter());
        var longe = Math.hypot(pa.x - pc.x, pa.y - pc.y) > 8 || Math.abs(map.getZoom() - alvoC.zd) > 0.15 || Math.abs(map.getBearing()) > 1;
        if (longe) {
          var ir = function () {
            map.easeTo({ center: alvoC.centro, zoom: alvoC.zd, bearing: 0, duration: 1200, essential: true });
            map.once("moveend", travar);
            setTimeout(travar, 2600);
          };
          // aba escondida: a animação esperaria congelada e terminaria num salto ao voltar; espera a pessoa voltar
          if (document.visibilityState === "hidden") {
            var aoVoltar = function () {
              if (document.visibilityState === "hidden") return;
              document.removeEventListener("visibilitychange", aoVoltar); ir();
            };
            document.addEventListener("visibilitychange", aoVoltar);
          } else ir();
        } else travar();
      } else avisar3D();
      telaCheia(map);
    } else avisar3D();
    setTimeout(function () { html.classList.remove("chegada-sobe"); el.classList.remove("chegada-fim"); }, 1500);
    try {
      if (typeof window.gtag === "function") window.gtag("event", "chegada_lote", { ms: Math.round(performance.now() - t0Chegada) });
    } catch (e) { /* analytics é opcional */ }
  }
  if (chegando) setTimeout(function () { if (!fimFeito) fimChegada(); }, 14000);   // teto: a tela nunca fica coberta para sempre

  /* depois de enquadrar: o zoom não afasta além da visão padrão até a vizinhança larga chegar; só então libera 2 níveis a mais */
  /* "A lei" tem UMA câmera só: o lote no meio da faixa visível, no zoom padrão. As outras abas devolvem a câmera por um caminho
     de poses guardadas que, numa troca rápida, chegava afastado ou torto. Aqui, parada a passagem, confere e corrige. */
  function vigiarLei(map, dados, zd) {
    var lt = (dados.features || []).filter(function (x) { return x.properties.papel === "lote"; })[0];
    var fi = document.querySelector(".ficha");
    if (!lt || !fi) return;
    var cx = [Infinity, Infinity, -Infinity, -Infinity];
    estenderCaixa(cx, lt.geometry.coordinates);
    var meio = [(cx[0] + cx[2]) / 2, (cx[1] + cx[3]) / 2], vez = 0, relogio = 0;
    function conferir(minha, resta) {
      if (minha !== vez || (fi.getAttribute("data-aba") || "lei") !== "lei") return;
      var ocupado = window.gabTrocando || map.isMoving() || /(^| )(voando|cheio|chegada|palco-anima)( |$)/.test(el.className) || html.classList.contains("lado");
      if (!ocupado) {
        var f = faixa(), p = map.getPadding(), c = map.project(meio);
        var dx = c.x - el.clientWidth / 2, dy = c.y - (f.t + el.clientHeight - f.b) / 2;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6 || Math.abs(map.getZoom() - zd) > 0.12 || p.left || p.right || p.top !== f.t || p.bottom !== f.b) {
          if (map.getMinZoom() > zd) map.setMinZoom(zd);
          map.easeTo({ center: meio, zoom: zd, padding: { top: f.t, bottom: f.b, left: 0, right: 0 }, duration: 600, essential: true });
        }
      }
      if (resta) relogio = setTimeout(function () { conferir(minha, resta - 1); }, 700);
    }
    var antes = fi.getAttribute("data-aba") || "lei";
    new MutationObserver(function () {
      var a = fi.getAttribute("data-aba") || "lei";
      if (a === antes) return;
      antes = a; vez++; clearTimeout(relogio);
      var minha = vez;
      if (a === "lei") relogio = setTimeout(function () { conferir(minha, 4); }, 1300);
    }).observe(fi, { attributes: true, attributeFilter: ["data-aba"] });
    el.addEventListener("pointerdown", function () { vez++; clearTimeout(relogio); });   // a pessoa mexeu: a câmera é dela
  }

  function posEnquadramento(map, dados, zd) {
    vigiarLei(map, dados, zd);
    window.addEventListener("resize", function () {
      if (el.classList.contains("cheio") || el.classList.contains("palco-vai") || el.classList.contains("voando") || html.classList.contains("lado") || window.gabTrocando) return;   // ao lado, a câmera é da vista lateral   // nas abas Estudar/Levar a câmera é do estudo
      var f = faixa(), p = map.getPadding();
      if (p.top !== f.t || p.bottom !== f.b) map.setPadding({ top: f.t, bottom: f.b, left: 0, right: 0 });   // a barra do celular dispara "resize" à toa
    });
    porLarga(map, zd, el.clientWidth, el.clientHeight).then(function (l) {
      if (desistiu || !l) return mostrarVizinhos(map);
      // nas abas (palco) a câmera é de outro: o limite de zoom só entra na volta, senão puxava o mapa de perto outra vez
      (function soltar() { var fi = document.querySelector(".ficha");   // nas abas de Transporte e Por perto a câmera também é de outro (afastada)
        if (el.classList.contains("palco-vai") || /transporte|entorno/.test(fi && fi.getAttribute("data-aba"))) return setTimeout(soltar, 800);
        var z = Math.min(zd, l.zmin); if (isFinite(z)) map.setMinZoom(z); })();
      // só aparecem quando TODOS já estão desenhados
      // (não por "idle": com o 3D girando o mapa nunca fica parado e as linhas só apareceriam se o giro parasse)
      var vez = 0, olhar = function () {
        if (map.isSourceLoaded("ctm") || ++vez > 40) return mostrarVizinhos(map);
        setTimeout(olhar, 150);
      };
      setTimeout(olhar, 150);
    });
  }

  /* baixa a vizinhança larga e a põe no mapa (invisível até mostrarVizinhos). Uma vez só: a segunda chamada devolve a mesma promessa. */
  var largaPedida = null;
  /* O servidor atende um pedido por vez. Numa visita nova a vizinhança larga (~6 s no servidor) entrava na fila antes dos prédios e o 3D só
     aparecia uns 7 s depois da ficha. Ela espera o 3D ligar, desistir ou 12 s. */
  var depoisDo3D = new Promise(function (ok) {
    document.addEventListener("gabarito-3d-pronto", ok);
    document.addEventListener("gabarito-3d-fora", ok);
    setTimeout(ok, sem3D() ? 0 : 12000);
  });
  function porLarga(map, zd, largura, altura) {
    if (largaPedida) return largaPedida;
    var zLonge = Math.max(15, zd - 2);
    var mpp = function (z) { return 78271.517 * Math.cos(lat * Math.PI / 180) / Math.pow(2, z); };
    var rx = Math.min(1000, Math.ceil(largura / 2 * mpp(zLonge) * 1.08));
    var ry = Math.min(450, Math.ceil(altura / 2 * mpp(zLonge) * 1.15));
    largaPedida = depoisDo3D.then(function () { return fetch("/consulta/mapa?lat=" + lat.toFixed(6) + "&lon=" + lon.toFixed(6) + "&rx=" + rx + "&ry=" + ry); })
      .then(function (r) { if (!r.ok) throw new Error("vizinhança larga: " + r.status); return r.json(); })
      .then(function (larga) {
        if (desistiu || !larga.features || !larga.features.length) return null;
        var soLote = ((dadosC || {}).features || []).filter(function (x) { return x.properties.papel === "lote"; });
        map.getSource("ctm").setData({ type: "FeatureCollection", features: soLote.concat(larga.features) });
        // se a caixa bateu no teto do servidor, limita o afastamento para a borda nunca aparecer
        var zx = Math.log2(78271.517 * Math.cos(lat * Math.PI / 180) * (largura / 2) * 1.08 / rx);
        var zy = Math.log2(78271.517 * Math.cos(lat * Math.PI / 180) * (altura / 2) * 1.15 / ry);
        return { zmin: Math.max(zLonge, zx, zy) };
      }).catch(function () { return null; /* sem a vizinhança larga o mapa segue como estava */ });
    return largaPedida;
  }

  /* os lotes vizinhos só aparecem de perto (afastado viravam uma mancha preta num raio pequeno), e acompanham a câmera: onde ela
     for, busca a caixa de lotes daquele lugar, para cobrirem a tela toda */
  var LOTES_DE = 16.3, cobertas = [], vistos = null, relogioLotes = 0;
  function mostrarVizinhos(map) {
    try { map.setPaintProperty("vizinhos-linha", "line-opacity", ["interpolate", ["linear"], ["zoom"], LOTES_DE, 0, LOTES_DE + 0.5, 0.6]); } catch (e) {}
    if (vistos) return;
    vistos = {};
    var cobrir = function () {
      clearTimeout(relogioLotes);
      relogioLotes = setTimeout(function () {
        var fonte = map.getSource("ctm");
        if (!fonte || map.getZoom() < LOTES_DE) return;
        var c = map.unproject([el.clientWidth / 2, el.clientHeight / 2]), mx = 111320 * Math.cos(lat * Math.PI / 180);
        var mpp = 78271.517 * Math.cos(lat * Math.PI / 180) / Math.pow(2, map.getZoom()), folga = map.getPitch() > 20 ? 2 : 1.2;
        var rx = Math.min(1000, Math.ceil(el.clientWidth / 2 * mpp * folga)), ry = Math.min(450, Math.ceil(el.clientHeight / 2 * mpp * folga));
        var dentro = cobertas.some(function (k) { return Math.abs(c.lng - k.lon) * mx + rx * 0.7 <= k.rx && Math.abs(c.lat - k.lat) * 110540 + ry * 0.7 <= k.ry; });
        if (dentro) return;
        var caixa = { lon: c.lng, lat: c.lat, rx: Math.min(1000, Math.ceil(rx * 1.4)), ry: Math.min(450, Math.ceil(ry * 1.4)) };
        cobertas.push(caixa);
        fetch("/consulta/mapa?lat=" + caixa.lat.toFixed(6) + "&lon=" + caixa.lon.toFixed(6) + "&rx=" + caixa.rx + "&ry=" + caixa.ry)
          .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
          .then(function (d) {
            var base = fonte._data && fonte._data.features ? fonte._data.features : [], tem = {};
            var chave = function (f) { return JSON.stringify((f.geometry.coordinates[0] || [])[0]); };
            base.forEach(function (f) { tem[chave(f)] = 1; });
            var novos = (d.features || []).filter(function (f) { return f.properties.papel === "vizinho" && !tem[chave(f)]; });
            if (novos.length) fonte.setData({ type: "FeatureCollection", features: base.concat(novos).slice(-9000) });
          }).catch(function () { cobertas.splice(cobertas.indexOf(caixa), 1); });
      }, 500);
    };
    map.on("moveend", cobrir); cobrir();
  }

  /* O MapLibre usa UM processo auxiliar no Chrome, e ele fazia fila: enquanto montava os ~37 mil prédios, nenhuma rua carregava e a descida
     passava por um mapa em branco (medido em 24/12/2026). Com 3 (2 no celular) as ruas não esperam os prédios. */
  function maisProcessos() {
    try { if (maplibregl.setWorkerCount) maplibregl.setWorkerCount(Math.max(1, Math.min(matchMedia("(pointer: coarse)").matches ? 2 : 3, Math.floor((navigator.hardwareConcurrency || 2) / 2)))); } catch (e) {}
  }

  function montar() {
    maisProcessos();
    var toque = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    var map;
    try {
      map = new maplibregl.Map({
        container: el,
        style: estilo,
        center: chegando ? chegada.c : [lon, lat],
        zoom: chegando ? (html._gabFoto ? Math.min(17, chegada.z + html._gabFoto.z(relogioDaFoto() + 2.6)) : chegada.z) : 17.2,   // onde a foto vai estar quando a cortina abrir
        // crédito próprio na legenda (sempre visível, uma linha): o do MapLibre
        // se abria sozinho e cobria a faixa do mapa no celular
        attributionControl: false,
        renderWorldCopies: false, refreshExpiredTiles: false,   // mapa de um bairro: sem cópias do mundo nem rebuscar pedaços vencidos
        maxTileCacheZoomLevels: toque ? 2 : 5,   // celular guarda menos pedaços na memória
        trackResize: false,   // quem avisa é o vigia de tamanho logo abaixo: o do MapLibre refazia a tela do mapa duas vezes no pouso
        // mapa QUASE PARADO (pedido do Arthur): nada de arrastar, girar ou pinçar;
        // só os botões + e − (zoom). A página rola normalmente por cima dele.
        interactive: true, scrollZoom: false, dragPan: false, dragRotate: false,
        // no toque, dois dedos já giram, inclinam e aproximam; um dedo segue rolando a página (fora da tela cheia)
        touchZoomRotate: toque, doubleClickZoom: false, boxZoom: false, keyboard: false,
        touchPitch: toque, pitchWithRotate: false,
        maxZoom: 19.5, minZoom: chegando ? 9 : 13,
        pixelRatio: leve ? 1 : Math.min(window.devicePixelRatio || 1, toque ? 1.5 : 2)   // celular 2-3x: bem menos pixels com os prédios 3D (no toque 1,5), sem perda visível; PC segue até 2
      });
    } catch (e) { return desistir("WebGL indisponível"); }
    // refaz a tela do mapa só quando o tamanho mudou de verdade
    var ajustar = function () {
      var c = map.getCanvas();
      if (el.classList.contains("tela-fixa")) return;       // passagem das abas: a tela está fixa na altura maior (sol.js)
      if (el.clientWidth && (Math.abs(c.clientWidth - el.clientWidth) > 0 || Math.abs(c.clientHeight - el.clientHeight) > 0)) map.resize();
    };
    // se a caixa mudar de altura durante a passagem das abas sem a tela fixa, o mapa se redesenha no mesmo quadro (senão pisca em branco)
    if ("ResizeObserver" in window) new ResizeObserver(function () {
      /* a caixa voa entre a ficha de baixo e a do lado (v2.js): redesenha no mesmo quadro, também com a tela fixa do estudo
         (aí a largura acompanha e a altura fica a maior, como o sol.js pediu) */
      if (el.classList.contains("voando")) { try { map.resize(); map.redraw(); } catch (e) {} return; }
      if (el.classList.contains("palco-anima")) { ajustar(); try { map.redraw(); } catch (e) {} } else requestAnimationFrame(ajustar);
    }).observe(el);
    else window.addEventListener("resize", ajustar);
    if (chegando) {
      mapaC = map;
      // a descida começa assim que o fundo chega, sem esperar o contorno do lote
      map.once("style.load", function () { try { aquecerFundo(map); } catch (e) {} nosBastidores(map); });
    }

    var montado = false, estiloChegou = false;
    map.once("style.load", function () { estiloChegou = true; });
    map.on("error", function (ev) {
      // erro de um ladrilho (ou de fonte) isolado não derruba o mapa; só desiste se o estilo nem chegou
      if (!montado && !estiloChegou && !(ev && ev.tile)) desistir(ev && ev.error ? ev.error.message : "erro no fundo");
    });

    // "style.load" (e não "load"): "load" espera TODOS os ladrilhos do fundo, o
    // que levou >4 s no teste de celular. Aqui o lote aparece logo e as ruas
    // vão preenchendo por trás.
    // o mapa (biblioteca + estilo + ladrilhos) começa a carregar já; o contorno do
    // lote (rota /consulta/mapa) corre em paralelo e entra assim que chegar
    map.once("style.load", function () {
      if (!chegando) try { aquecerFundo(map); } catch (e) {}   // as cores do tema já no 1º quadro (na chegada já foi feito acima): sem flash de mapa claro no escuro enquanto a rota do lote responde
      dadosPromessa.then(function (dados) {
      if (desistiu) return;
      montado = true;
      aquecerFundo(map);
      dadosC = dados;
      map.addSource("ctm", { type: "geojson", data: dados });

      map.addLayer({ id: "vizinhos-linha", type: "line", source: "ctm",
        filter: ["==", ["get", "papel"], "vizinho"],
        paint: { "line-color": "#6E6858", "line-width": 0.8, "line-opacity": 0, "line-opacity-transition": { duration: 1200 } } });
      map.addLayer({ id: "lote-preenchimento", type: "fill", source: "ctm",
        filter: ["==", ["get", "papel"], "lote"],
        paint: { "fill-color": corTerra(), "fill-opacity": 0, "fill-opacity-transition": { duration: 1100 } } });
      map.addLayer({ id: "lote-contorno", type: "line", source: "ctm",
        filter: ["==", ["get", "papel"], "lote"],
        paint: { "line-color": corTerra(), "line-width": 2.4, "line-opacity": 0, "line-opacity-transition": { duration: 1100 } } });
      var acender = function () {
        if (chegando && !el.classList.contains("mapa-visivel") && !fimFeito) return void setTimeout(acender, 100);
        setTimeout(function () {
          map.setPaintProperty("lote-preenchimento", "fill-opacity", 0.42); map.setPaintProperty("lote-contorno", "line-opacity", 1);
        }, chegando ? 700 : 60);
      };
      acender();


      // enquadra o lote no meio da faixa visível (a máscara apaga as bordas)
      var lote = (dados.features || []).filter(function (f) { return f.properties.papel === "lote"; })[0];
      if (chegando) {
        // a câmera continua descendo (fase1/fase2); o enquadramento final e o resto vêm em fimChegada
        loteC = lote || null; dadosC = dados; dadosOk = true;
        if (!lote) { new maplibregl.Marker({ color: "#B0402C" }).setLngLat([lon, lat]).addTo(map); marcar3D(); }
        tentar3D(map); fase2();
        if (fimFeito && lote && !alvoC) {
          // os dados chegaram DEPOIS do teto de 14 s: em vez de deixar o mapa longe do lote, voa até ele devagar
          var f2 = faixa();
          alvoC = calcularAlvo(map, lote, f2.t, f2.b);
          map.easeTo({ center: alvoC.centro, zoom: alvoC.zd, duration: 2400, essential: true });
          map.once("moveend", function () { map.setMinZoom(alvoC.zd); posEnquadramento(map, dados, alvoC.zd); });
        }
      } else if (lote) {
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
        // vizinhança larga: busca DEPOIS de o lote já estar na tela, cobrindo a faixa visível mesmo no
        // máximo afastamento (2 cliques além da visão padrão); só então libera o zoom para longe
        posEnquadramento(map, dados, zd);
      } else {
        // lote não identificado: marca só o ponto pesquisado
        new maplibregl.Marker({ color: "#B0402C" }).setLngLat([lon, lat]).addTo(map);
        map.setMinZoom(16);
      }

      // mostra já: o fundo continua chegando em pedaços, mas o lote já está
      // desenhado. (Esperar o "idle" levava vários segundos no celular.)
      clearTimeout(tempoLimite);
      tirarAviso();
      el.classList.add("mapa-pronto");
      window.GabaritoMapa = map;                  // a aba Mercado usa o mapa mesmo quando a cena 3D não vem
      // o desenho SVG continua visível; o fundo real (ainda a 0 de opacidade) entra em revelar()
      // trocar o tema com a ficha aberta: recolore o mapa na hora
      document.addEventListener("gabarito-tema", function () { if (!desistiu) aquecerFundo(map); });
      // só depois do enquadramento final: o primeiro "idle" costuma vir antes dele
      map.once("idle", function () { liberar("idle"); revelar(); });
      setTimeout(revelar, 3000); // teto: mesmo que o "idle" demore, o fundo entra após 3 s
      // 3D: começa a carregar já (junto com o fundo plano, escondido pelo aviso), mas só depois de a página
      // carregar (nunca atrasa a ficha). Assim os prédios já estão prontos quando o aviso sai.
      // (na chegada o 3D já foi pedido durante a descida e a tela cheia nasce em fimChegada)
      if (!chegando) {
        if (lote) depoisDaPagina(function () { carregar3D(map, lote); });
        else marcar3D();
        telaCheia(map);
      }
      }).catch(function (e) { desistir(e.message); });
    });
  }

  function depoisDaPagina(fazer) {
    if (document.readyState === "complete") setTimeout(fazer, 300);
    else window.addEventListener("load", function () { setTimeout(fazer, 300); });
  }

  /* prédios em 3D (mapa-3d.js). Quem pediu economia de dados fica no mapa plano. */
  function sem3D() {
    var rede = navigator.connection;
    return !!(rede && rede.saveData) || !!(navigator.deviceMemory && navigator.deviceMemory <= 1);   // economia de dados ou aparelho muito fraco
  }
  var JS_3D = el.getAttribute("data-3d-js") || "/static/mapa-3d.js", BASE_3D = el.getAttribute("data-predios") || "/predios", js3d = null;
  function script3D() {
    return js3d || (js3d = new Promise(function (ok) {
      var tem = function () { ok(window.GabaritoMapa3D || null); };
      carregarJs(JS_3D, tem, function () { setTimeout(function () { carregarJs(JS_3D + (JS_3D.indexOf("?") < 0 ? "?" : "&") + "r=1", tem, function () { ok(null); }); }, 1500); });
    }));
  }
  function preparar3D(lote) {
    if (sem3D()) return;
    script3D().then(function (M) { if (M && M.preparar) M.preparar(lote, BASE_3D, JS_3D); });
  }
  /* O ponto do lote já se sabe antes do contorno: o código do 3D e os pedaços de prédios em volta são pedidos logo, para a câmera
     inclinar assim que a ficha aparece. Ficam guardados pelo navegador e o 3D os reaproveita. */
  function adiantar3D() {
    if (sem3D()) return;
    script3D();
    fetch(BASE_3D + "/meta.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (m) {
      if (!m || !m.zoom) return;
      // a vista inclinada pede bem mais que o entorno do lote: cobre o que a tela vai mostrar, ou a câmera espera o resto
      var n = Math.pow(2, m.zoom), cel = window.matchMedia("(pointer: coarse)").matches || window.innerWidth <= 780;
      var dLat = (cel ? 450 : 650) / 110540, dLon = (cel ? 350 : Math.min(1100, window.innerWidth * 0.75)) / (111320 * Math.cos(lat * Math.PI / 180));
      var X = function (lo) { return Math.floor((lo + 180) / 360 * n); };
      var Y = function (la) { return Math.floor((1 - Math.asinh(Math.tan(la * Math.PI / 180)) / Math.PI) / 2 * n); };
      for (var x = X(lon - dLon); x <= X(lon + dLon); x++) for (var y = Y(lat + dLat); y <= Y(lat - dLat); y++)
        fetch(BASE_3D + "/" + m.zoom + "/" + x + "/" + y + ".pbf?v=" + encodeURIComponent(m.versao || "1")).catch(function () {});
    }).catch(function () {});
  }
  function carregar3D(map, lote) {
    if (sem3D()) return marcar3D();
    script3D().then(function (M) {
      if (!M) return marcar3D();                 // sem o arquivo, o mapa segue plano
      M({ map: map, el: el, lote: lote, base: BASE_3D, js: JS_3D, chegada: chegando });
    });
  }

  /* modo "tela cheia" (vizu): o mapa ocupa a janela inteira, a página não rola e só o endereço fica no canto
     de cima à esquerda. Não é a tela cheia nativa do navegador (o iPhone não tem): é o próprio bloco fixo. */
  function telaCheia(map) {
    var end = el.getAttribute("data-endereco") || "Mapa do lote";
    var cartao = document.createElement("div"); cartao.className = "gm-cartao";
    cartao.innerHTML = '<span></span><button type="button" aria-label="Fechar"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2"/></svg></button>';
    el.appendChild(cartao);
    var titulo = cartao.firstChild;
    var cheio = false, ocupado = false, rolou = 0, camera = null, janela = null, resolver = [];
    var toque = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    var html_ = document.documentElement;
    var ctl = window.GabMapa.controles(el, {
      zoom: function (f) { map.easeTo({ zoom: map.getZoom() + Math.log2(f) * 2, duration: 300, essential: true }); },
      tres: function () { return map.getPitch() > 20; },
      alternar3D: function () {
        var tres = map.getPitch() <= 20;
        html_.classList.toggle("mapa-plano", !tres);       // mapa-3d.js não volta a inclinar nem gira sozinho
        map.easeTo({ pitch: tres ? 55 : 0, bearing: tres ? map.getBearing() : 0, duration: 800, essential: true });
      },
      cheio: function () { alternar(!cheio); }
    });
    map.on("pitchend", ctl.pintar); map.on("moveend", function () { ctl.pintar(); });
    /* em tela cheia o mapa vira mapa de verdade: um dedo move; dois giram, inclinam e aproximam. Fora dela a página rola por cima. */
    var GESTOS = ["dragPan", "touchZoomRotate", "touchPitch", "dragRotate", "scrollZoom", "doubleClickZoom"];
    function gestos(on) { GESTOS.forEach(function (g) {
      var liga = on || (toque && (g === "touchZoomRotate" || g === "touchPitch"));
      try { map[g][liga ? "enable" : "disable"](); } catch (e) {} }); }
    function alternar(quer, peloHistorico, jaJa) {
      if (quer === cheio) return;
      if (ocupado) return;
      ocupado = true;
      // saiu pelo X, botão, Esc ou "voltar": tira a entrada que pusemos no histórico (o "voltar" do Android fecha a tela cheia)
      if (!quer && janela && window.GabaritoJanela && !peloHistorico) window.GabaritoJanela.fechou(janela);
      if (!quer) janela = null;
      el.classList.add("trocando");                 // esmaece, troca e volta: nada de salto
      setTimeout(function () {
        cheio = quer;
        if (cheio) {
          rolou = window.pageYOffset;
          var c = map.getCenter();
          camera = { center: [c.lng, c.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), padding: map.getPadding(), largura: el.clientWidth, plano: html_.classList.contains("mapa-plano"), minZoom: map.getMinZoom() };
          if (window.GabaritoJanela) janela = window.GabaritoJanela.abrir(function () { if (cheio) { ocupado = false; alternar(false, true); } }, { semTrava: true });
          map.setMinZoom(Math.min(13, map.getZoom()));
        }
        html_.classList.toggle("mapa-cheio", cheio);
        el.classList.toggle("cheio", cheio);
        ctl.cheio(cheio);
        gestos(cheio);
        if (!cheio) window.scrollTo(0, rolou);
        map.resize();
        var f = faixa();
        var pad = cheio ? { top: 70, bottom: 30, left: 20, right: 60 } : camera && camera.largura === el.clientWidth ? camera.padding : { top: f.t, bottom: f.b, left: 0, right: 0 };
        if (!cheio && camera) {
          html_.classList.toggle("mapa-plano", camera.plano);
          map.jumpTo({ center: camera.center, zoom: camera.zoom, pitch: camera.pitch, bearing: camera.bearing, padding: pad });
          map.setMinZoom(camera.minZoom);
        } else map.setPadding(pad);
        el.classList.remove("trocando");
        ocupado = false;
        if (cheio) { window.GabMapa.dica(el); document.dispatchEvent(new CustomEvent("gab:mapa-aberto")); resolver.splice(0).forEach(function (ok) { ok(true); }); }
        else document.dispatchEvent(new CustomEvent("gab:mapa-fechado"));
      }, jaJa ? 0 : 260);
    }
    cartao.lastChild.addEventListener("click", function () { alternar(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && cheio) alternar(false); });
    /* devolve uma promessa: resolve quando o mapa já está no tamanho cheio (aí pode mandar a câmera) */
    window.GabMapa.cheio = function (t) {
      titulo.textContent = t || end;
      if (cheio) return Promise.resolve(true);
      return new Promise(function (ok) { resolver.push(ok); alternar(true); });
    };
    window.GabMapa.fechar = function () { alternar(false); };
    titulo.textContent = end;
  }

  carregarCss(LIB_CSS);
  /* o estilo do fundo é pedido já, em paralelo com a biblioteca (antes só saía depois de ela chegar); se falhar, o MapLibre tenta pela URL */
  var estilo = ESTILO;
  var estiloPromessa = fetch(ESTILO).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (s) { estilo = s; }, function () {});
  var dadosPromessa = fetch("/consulta/mapa?lat=" + lat.toFixed(6) + "&lon=" + lon.toFixed(6))
    .then(function (r) { if (!r.ok) throw new Error("rota do mapa: " + r.status); return r.json(); })
    .then(function (d) {
      if (!chegando) { placeholder(d); soltarVeu(); }   // mesmo sem o mapa, o desenho do lote aparece
      var lt = (d.features || []).filter(function (f) { return f.properties.papel === "lote"; })[0];
      if (lt && !desistiu) preparar3D(lt);      // já calcula o degradê dos prédios, fora da tela, enquanto o mapa carrega
      return d;
    });
  dadosPromessa.catch(function (e) { desistir(e.message); });
  adiantar3D();                                  // depois do contorno na fila do servidor, antes de tudo o mais

  carregarJs(LIB_JS, function () {
    if (!window.maplibregl) return desistir("biblioteca não carregou");
    estiloPromessa.then(function () { if (!desistiu) montar(); });
  }, function () { desistir("biblioteca não carregou"); });
})();
