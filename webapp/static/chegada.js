/* Chegada ao lote, parte 1 (qualquer página com busca): ao clicar em "Consultar", a tela se cobre NA HORA com um mapa de
   Belo Horizonte visto de longe, que já começa a descer devagar enquanto a ficha é calculada; embaixo, o aviso de consulta.

   Na página inicial o mapa é montado em segundo plano (escondido) quando a pessoa chega perto do campo de busca ou o navegador
   folga depois de carregar, para o clique não esperar nada. Na ficha (que já tem o mapa dela) ele nasce no clique.

   A parte 2 está em mapa.js (página da ficha): a página nova abre com o mesmo mapa e a mesma câmera, continua descendo até o
   lote, acelera se a ficha e o 3D ficarem prontos antes, e a ficha sobe de baixo. A câmera passa de uma página para a outra
   pelo sessionStorage ("gab-chegada"). O mapa nunca fica parado: se a espera é longa, a descida só continua mais devagar.

   É enfeite: qualquer falha (sem WebGL, economia de dados, aparelho fraco, biblioteca que não carrega) cai no aviso de
   carregamento de sempre ou, no pior caso, numa tela lisa com o texto "Consultando o lote…". */
(function () {
  "use strict";

  var LIB_JS = "/static/vendor/maplibre-gl.js?v=4.7.1";
  var LIB_CSS = "/static/vendor/maplibre-gl.css?v=4.7.1";
  var ESTILO = "https://tiles.openfreemap.org/styles/positron";
  var CENTRO_BH = [-43.9386, -19.9208];
  var ZOOM_INICIAL = 10.2;
  var LARGURA_FOTO = window.matchMedia && window.matchMedia("(pointer: coarse)").matches ? 640 : 1200;   // a foto fica ~2 s na tela da ficha: no computador precisa ser nítida
  var ZOOM_PERTO = 15;   // até onde a home leva a câmera (a ficha continua daí)
  var alvo = null, ultimoForm = null;
  var ativa = false, mapa = null, cobertura = null, estiloPronto = false, correndo = false, libPedida = false, preparada = false;

  function leve() {
    var rede = navigator.connection;
    if (rede && rede.saveData) return true;
    if (navigator.deviceMemory && navigator.deviceMemory <= 1) return true;
    return false;
  }

  function escuro() { return document.documentElement.getAttribute("data-tema") === "escuro"; }

  /* mesmas cores que mapa.js dá ao fundo (claro: papel; escuro: azul-tinta), para as duas páginas parecerem o mesmo mapa */
  function tingir(map) {
    var noite = escuro();
    (map.getStyle().layers || []).forEach(function (c) {
      try {
        var id = c.id, t = c.type;
        if (noite) {
          if (t === "background") map.setPaintProperty(id, "background-color", "#141414");
          else if (t === "fill" && /water/.test(id)) map.setPaintProperty(id, "fill-color", "#202325");
          else if (t === "fill" && /building/.test(id)) { map.setPaintProperty(id, "fill-color", "#1F1F1F"); map.setPaintProperty(id, "fill-outline-color", "#242424"); }
          else if (t === "fill") map.setPaintProperty(id, "fill-color", "#181818");
          else if (t === "line" && /water/.test(id)) map.setPaintProperty(id, "line-color", "#202325");
          else if (t === "line" && /boundary/.test(id)) map.setPaintProperty(id, "line-color", "#454545");
          else if (t === "line") map.setPaintProperty(id, "line-color", "#3D3D3D");
          else if (t === "symbol") { map.setPaintProperty(id, "text-color", "#A9A7A0"); map.setPaintProperty(id, "text-halo-color", "#141414"); if (/shield/.test(id)) { map.setPaintProperty(id, "icon-opacity", 0); map.setPaintProperty(id, "text-opacity", 0); } }
        } else if (t === "background") map.setPaintProperty(id, "background-color", "#F2EDE0");
        else if (t === "fill" && /water/.test(id)) map.setPaintProperty(id, "fill-color", "#D6DCD8");
        else if (t === "fill" && /landuse|park|landcover/.test(id)) map.setPaintProperty(id, "fill-opacity", 0.35);
        else if (t === "fill" && /building/.test(id)) map.setPaintProperty(id, "fill-color", "#E4DDCB");
        else if (t === "symbol") map.setPaintProperty(id, "text-color", "#5C584C");
      } catch (e) { /* camada sem essa propriedade */ }
    });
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

  /* Aparelho lento: mede o intervalo entre quadros enquanto o mapa desce. Abaixo de ~18 por segundo o mapa daqui passa a ter menos pixels e a
     ficha é avisada (mapa.js entra no modo leve: sem nomes de rua durante o voo, menos pixels, voo mais curto). */
  var lento = false;
  function medirAparelho() {
    var ant = 0, soma = 0, n = 0;
    (function q(t) {
      if (!ativa || lento) return;
      if (ant && t - ant < 1500) { soma += t - ant; n++; }
      ant = t;
      if (n >= 3 && soma > 500) {
        if (soma / n > 55) { lento = true; try { if (mapa) mapa.setPixelRatio(1); } catch (e) {} return; }
        soma = n = 0;                     // continua de olho: o aparelho pode engasgar só quando as ruas chegam
      }
      requestAnimationFrame(q);
    })(0);
  }

  /* velocidade da aproximação agora, em níveis de zoom por segundo: a foto de passagem continua nesse ritmo na página seguinte */
  var amostras = [];
  function amostrar() {
    var t = performance.now();
    amostras.push([t, mapa.getZoom()]);
    while (amostras.length > 2 && t - amostras[0][0] > 400) amostras.shift();
  }
  function ritmo() {
    var a = amostras[0], b = amostras[amostras.length - 1];
    if (!a || !b || b[0] - a[0] < 60 || performance.now() - b[0] > 300) return 0.12;
    return Math.round((b[1] - a[1]) / (b[0] - a[0]) * 1e6) / 1e3;
  }

  function guardar() {
    try {
      var c = mapa ? mapa.getCenter() : null;
      sessionStorage.setItem("gab-chegada", JSON.stringify({
        t: Date.now(),
        z: mapa && correndo ? mapa.getZoom() : ZOOM_INICIAL,
        v: ritmo(),
        lento: lento || undefined,
        c: c && correndo ? [c.lng, c.lat] : CENTRO_BH
      }));
    } catch (e) { /* sem sessionStorage: a ficha abre sem a chegada */ }
    try {
      sessionStorage.removeItem("gab-quadro");
      if (mapa && correndo && estiloPronto) {
        /* o quadro é só uma foto de passagem: encolhida (bem mais rápida de gerar que a tela cheia de um celular de 3x), para o clique não travar */
        var tela = mapa.getCanvas(), esc = Math.min(1, LARGURA_FOTO / tela.width), mini = document.createElement("canvas");
        /* o canvas do mapa (WebGL) pode estar vazio no instante do clique: transparente vira PRETO no JPEG (o quadro preto
           que aparecia na passagem). Confere numa amostra 8x8 se há algo desenhado; vazio = não guarda (entra o esboço). */
        var prova = document.createElement("canvas"); prova.width = prova.height = 8;
        var pc = prova.getContext("2d"); pc.drawImage(tela, 0, 0, 8, 8);
        var px = pc.getImageData(0, 0, 8, 8).data, desenhou = false;
        for (var i = 3; i < px.length; i += 4) if (px[i] > 0) { desenhou = true; break; }
        if (desenhou) {
          mini.width = Math.max(1, Math.round(tela.width * esc)); mini.height = Math.max(1, Math.round(tela.height * esc));
          var ctx = mini.getContext("2d");
          ctx.fillStyle = escuro() ? "#141414" : "#F2EDE0";   // o fundo do tema por baixo: o que for transparente não sai preto
          ctx.fillRect(0, 0, mini.width, mini.height);
          ctx.drawImage(tela, 0, 0, mini.width, mini.height);
          sessionStorage.setItem("gab-quadro", mini.toDataURL("image/jpeg", 0.75));
        }
      }
    } catch (e) { /* sem o quadro, aparece o esboço */ }
  }

  function carregarCss(href) {
    var l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href; l.crossOrigin = "anonymous";
    document.head.appendChild(l);
  }

  function criarCobertura() {
    cobertura = document.createElement("div");
    cobertura.className = "chegada-home";
    cobertura.setAttribute("aria-hidden", "true");
    cobertura.innerHTML = '<div class="chegada-mapa"></div>' +
      '<span style="position:absolute;left:8px;bottom:6px;z-index:2;font-size:10px;opacity:.8">© OpenStreetMap · OpenMapTiles · OpenFreeMap</span>' +
      '<div class="chegada-legenda" role="status"><span class="carregando-spinner"></span><span class="chegada-texto">Consultando o lote nas bases oficiais…</span></div>';
    document.body.appendChild(cobertura);
  }

  /* antes de saber onde fica o lote: aproxima de BH em ritmo visível. Sabendo (rota /consulta/local, bem mais rápida que a
     ficha): vai direto ao lote e, se o servidor ainda não respondeu, continua se aproximando. */
  /* o mapa nunca para: se a espera passa do previsto (servidor grátis acordando leva até 1 min), continua se aproximando bem devagar.
     Cada movimento novo (ex.: a localização chegou) invalida a continuação antiga pelo número da "geração". */
  var geracao = 0;
  function seguir(g, ate) {
    mapa.once("moveend", function () {
      if (!ativa || g !== geracao) return;
      var z = mapa.getZoom();
      if (z >= ate) return;
      mapa.easeTo({ zoom: Math.min(ate, z + 0.6), duration: 9000, easing: function (t) { return t; }, essential: true });
      seguir(g, ate);
    });
  }

  function arrancar() {
    if (!ativa || !estiloPronto || !mapa) return;
    if (!correndo) mapa.resize();   // nasceu escondido: garante o desenho do tamanho da tela
    var g = ++geracao;
    if (!alvo) {
      if (correndo && g > 1) { geracao--; return; }
      correndo = true;
      // sem saber ainda onde fica: só um respiro, sem mergulhar no centro da cidade (dali ela teria de mudar de rumo)
      mapa.easeTo({ zoom: ZOOM_INICIAL + 0.7, duration: 7000, easing: function (t) { return t * (2 - t); }, essential: true });
      seguir(g, ZOOM_INICIAL + 1.4);
      return;
    }
    correndo = true;
    var reta = function (t) { return t; };
    mapa.easeTo({ center: alvo, zoom: ZOOM_PERTO, duration: 4200, easing: function (t) { return 1 - Math.pow(1 - t, 2.2); }, essential: true });
    mapa.once("moveend", function () {
      if (!ativa || g !== geracao) return;
      mapa.easeTo({ zoom: ZOOM_PERTO + 1.4, duration: 12000, easing: reta, essential: true });
      seguir(g, 18);
    });
  }

  /* Já se sabe onde é o lote e o servidor ainda vai levar uns segundos: baixa para o cache do navegador as ruas do caminho. A ficha
     as encontra prontas e a descida não passa por pedaços em branco. Só as ruas, que vêm de fora: o nosso servidor atende um pedido por vez e
     está ocupado com a ficha (medido em 24/12/2026: um pedaço de prédios pedido agora esperou 8,5 s, até a ficha sair). */
  function adiantar(lon, lat) {
    var rede = navigator.connection || {};
    if (/2g|3g/.test(rede.effectiveType || "")) return;                  // rede lenta: não disputa com a própria ficha
    function pedacos(z, larg, alt) {                                     // os que cobrem larg x alt pixels em volta do lote, no zoom z
      var n = Math.pow(2, z), x = (lon + 180) / 360 * n, y = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n, r = [];
      for (var i = Math.floor(x - larg / 1024); i <= Math.floor(x + larg / 1024); i++)
        for (var j = Math.floor(y - alt / 1024); j <= Math.floor(y + alt / 1024); j++) r.push([z, i, j]);
      return r;
    }
    function baixar(modelo, lista) {
      lista.forEach(function (t) {
        fetch(modelo.replace("{z}", t[0]).replace("{x}", t[1]).replace("{y}", t[2]), { priority: "low" }).catch(function () {});
      });
    }
    var L = window.innerWidth, A = window.innerHeight;
    fetch("https://tiles.openfreemap.org/planet").then(function (r) { return r.json(); }).then(function (tj) {
      baixar(tj.tiles[0], pedacos(12, L * 0.6, A * 0.6).concat(pedacos(13, L, A), pedacos(14, L * 0.5, A * 0.5)));
    }).catch(function () {});
  }

  /* Onde fica o que foi digitado. A consulta ao serviço de endereços pode levar segundos, então ela começa quando a pessoa para de
     digitar um endereço com número (no máximo 3 vezes por página): no clique a resposta costuma já estar aqui. O servidor guarda a
     mesma busca por 2 minutos, então a ficha não consulta o endereço de novo. */
  var buscas = {}, adiantadas = 0, relogioDigita = 0;
  function chaveDe(f) {
    var v = function (n) { return (f.elements[n] && f.elements[n].value || "").trim(); };
    var modo = v("modo") || "endereco", t = modo === "indice" ? v("indice_cadastral") : v("endereco");
    return t ? modo + "|" + t.toLowerCase().replace(/\s+/g, " ") : "";
  }
  function onde(f) {
    var k = chaveDe(f);
    if (!k || !window.fetch || !window.FormData) return null;
    if (buscas[k]) return buscas[k];
    var b = buscas[k] = { lonlat: null };
    b.p = fetch("/consulta/local", { method: "POST", body: new FormData(f) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !isFinite(d.lat) || !isFinite(d.lon)) { if (!d) delete buscas[k]; return null; }
        return (b.lonlat = [d.lon, d.lat]);
      })
      .catch(function () { delete buscas[k]; return null; });
    return b;
  }
  document.addEventListener("input", function (e) {
    var f = e.target.form;
    if (!f || !(f.id === "form-busca" || f.classList.contains("busca-hero"))) return;
    clearTimeout(relogioDigita);
    relogioDigita = setTimeout(function () {
      var k = chaveDe(f);
      if (ativa || leve() || buscas[k] || adiantadas >= 3 || k.length < 16 || !/\d/.test(k.split("|")[1])) return;
      adiantadas++; onde(f);
    }, 700);
  }, true);

  function localizar() {
    var b = ultimoForm && onde(ultimoForm);
    if (!b) return;
    var ir = function (p) {
      if (!ativa || !p || alvo) return;
      alvo = p; arrancar(); adiantar(p[0], p[1]);
    };
    if (b.lonlat) ir(b.lonlat); else b.p.then(ir);   // sem a localização a ficha leva a câmera ao lote quando chegar
  }
  document.addEventListener("submit", function (e) { ultimoForm = e.target; }, true);

  function montar() {
    if (!window.maplibregl || !cobertura || mapa) return;
    try { if (maplibregl.setWorkerCount) maplibregl.setWorkerCount(Math.max(1, Math.min(2, Math.floor((navigator.hardwareConcurrency || 2) / 2)))); } catch (e) {}   // ver mapa.js
    try {
      mapa = new maplibregl.Map({
        container: cobertura.querySelector(".chegada-mapa"), style: ESTILO,
        center: CENTRO_BH, zoom: ZOOM_INICIAL, attributionControl: false, interactive: false, fadeDuration: 150, preserveDrawingBuffer: true,
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2)   // celular 3x: 2,25x menos pixels por quadro, sem diferença visível num mapa que passa
      });
    } catch (e) { mapa = null; return; }   // sem WebGL: fica a tela lisa com o aviso
    mapa.once("style.load", function () {
      tingir(mapa);
      estiloPronto = true;
      cobertura.classList.add("com-mapa");
      mapa.on("zoom", function () { if (ativa) amostrar(); });
      arrancar();
    });
    mapa.on("error", function () { /* um ladrilho que falha não derruba a cobertura */ });
    // trocar o tema com a página aberta: refaz o fundo para a cobertura sair na cor certa
    document.addEventListener("gabarito-tema", function () {
      if (!mapa || correndo) return;
      estiloPronto = false;
      mapa.setStyle(ESTILO);
      mapa.once("style.load", function () { tingir(mapa); estiloPronto = true; arrancar(); });
    });
  }

  function pedirBiblioteca() {
    if (libPedida) return;
    libPedida = true;
    carregarCss(LIB_CSS);
    if (window.maplibregl) return montar();
    var s = document.createElement("script");
    s.src = LIB_JS; s.async = true; s.crossOrigin = "anonymous";
    s.onload = montar;
    document.head.appendChild(s);
  }

  /* página inicial: monta o mapa escondido, em segundo plano, para o clique achar tudo pronto */
  function preparar() {
    if (preparada || ativa || leve()) return;
    if (navigator.deviceMemory && navigator.deviceMemory <= 2) return;   // pouca memória: monta só no clique
    preparada = true;
    criarCobertura();
    pedirBiblioteca();
  }

  /* a pergunta da entrada 9 ("enquanto o mapa carrega, quem está olhando?") já entra sobre a cobertura */
  function perguntar() {
    var n = null; try { n = sessionStorage.getItem("gab-entrada"); } catch (e) {}
    if (n && n !== "9") return;
    if (window.GabPergunta) return window.GabPergunta.mostrar(true);
    var s = document.createElement("script");
    s.src = "/static/entrada/v9.pergunta.js"; s.setAttribute("data-abrir", "1");
    document.head.appendChild(s);
  }

  function comecar() {
    if (ativa) return true;
    if (leve()) return false;
    ativa = true;
    alvo = null;
    guardar();   // já deixa uma câmera padrão guardada, caso a página nova chegue antes do mapa estar de pé
    if (!cobertura) criarCobertura();
    cobertura.setAttribute("aria-hidden", "false");
    // na hora (sem esperar quadro de animação): força o estilo inicial e já liga a classe, a transição de opacidade pega
    void cobertura.offsetWidth;
    cobertura.classList.add("aberta");
    pedirBiblioteca();
    arrancar();
    perguntar();
    localizar();
    medirAparelho();
    window.addEventListener("pagehide", guardar);
    // servidor grátis dormindo: diz a verdade em vez de ficar mudo
    setTimeout(function () {
      var t = ativa && cobertura && cobertura.querySelector(".chegada-texto");
      if (t) t.textContent = "O servidor estava dormindo e está acordando. A primeira busca do dia pode levar até 1 minuto.";
    }, 25000);
    return true;
  }

  // voltar pelo histórico traz a página do cache com a cobertura ligada: desliga (o mapa escondido fica para a próxima busca)
  window.addEventListener("pageshow", function (ev) {
    if (!ev.persisted || !ativa) return;
    ativa = false; correndo = false; alvo = null;
    window.removeEventListener("pagehide", guardar);
    if (cobertura) { cobertura.classList.remove("aberta"); cobertura.setAttribute("aria-hidden", "true"); }
    try { if (mapa) { mapa.stop(); mapa.jumpTo({ center: CENTRO_BH, zoom: ZOOM_INICIAL }); } } catch (e) {}
    try { sessionStorage.removeItem("gab-chegada"); } catch (e) {}
    var btn = document.querySelector('.busca-hero button[type="submit"], #form-busca button[type="submit"]');
    if (btn) { btn.disabled = false; btn.textContent = "Consultar"; }
  });

  // só a página inicial prepara o mapa antes do clique
  var form = document.querySelector(".busca-hero");
  if (form) {
    form.addEventListener("focusin", preparar);
    form.addEventListener("input", preparar);
    /* o mapa escondido (WebGL, quadros e ruas) só é montado quando a pessoa chega perto do campo (mouse, dedo ou teclado).
       Com a página parada, o computador só deixa o arquivo da biblioteca no cache, sem executar; no celular, nem isso. */
    form.addEventListener("pointerover", preparar, { once: true, passive: true });
    form.addEventListener("touchstart", preparar, { once: true, passive: true });
    var guardarLib = function () {
      var rede = navigator.connection || {};
      if (libPedida || leve() || rede.saveData || !window.matchMedia("(pointer: fine)").matches) return;
      fetch(LIB_JS, { priority: "low", mode: "cors" }).catch(function () {});
    };
    var ocioso = function () { setTimeout(guardarLib, 1500); };
    if (document.readyState === "complete") ocioso();
    else window.addEventListener("load", ocioso, { once: true });
  }

  window.GabaritoChegada = { comecar: comecar, zoom: function () { return mapa ? mapa.getZoom() : null; } };
})();
