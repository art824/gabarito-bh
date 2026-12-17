/* Vista 3D do mapa do topo da ficha: os prédios em volta, o do lote em destaque e um giro lento.

   Carregado por mapa.js só DEPOIS de o mapa plano estar na tela. É enfeite do enfeite: qualquer
   falha deixa o mapa plano de sempre.

   Os prédios são pedaços de mapa prontos, servidos em /predios (gerados no projeto do Radar com os
   contornos da Overture e, quando existe, a altura medida pela Prefeitura). O id de cada prédio é o
   código do lote em que ele está: o mesmo "cod" que /consulta/mapa manda junto do lote.

   Cada prédio traz h (altura em m) e f (de onde veio a altura): 0 Prefeitura, 1 OpenStreetMap,
   2 estimada pelo IPTU, 3 sem dado (desenhado com 2 andares). */
(function () {
  "use strict";

  var INCLINACAO = 55, INCLINACAO_CEL = 50;
  var GRAUS_POR_S = 2.2;
  var PAUSA_ANTES_MS = 500;           // espera depois do mapa pronto e do aviso de carregamento sumir
  var DURACAO_INCLINAR_MS = 3150;     // era 1800: 75% mais longa (pedido do dono, 17/12/2026)
  var DURACAO_APARECER_MS = 1575;     // era 900: os prédios surgem no mesmo compasso
  var GIRO_CEL_S = 30;        // no celular o giro para sozinho, para não gastar bateria
  var ZOOM_MINIMO = 15;       // mais de longe os prédios não aparecem: o mapa fica plano
  var RAIO_VIZINHO_M = 35;    // além do "raio" do próprio lote: prédios colados, transparentes
  var TETO_SOMBRA_M = 90;     // um prédio alto também fica transparente se puder tapar o lote
  var CAMADAS = ["predios-3d", "predios-sel", "predios-perto"];
  // prédio fora de lote chega com id indefinido: sem o to-number o filtro falha e o prédio some
  var ID = ["to-number", ["id"], 0];

  function cores(noite) {
    return noite
      ? { baixo: "#4A4740", medio: "#5D594E", alto: "#706B5E", perto: "#807B6E", opPerto: 0.2, lote: "#E0684E" }
      : { baixo: "#DED6C1", medio: "#CFC5AC", alto: "#BDB195", perto: "#CFC5AC", opPerto: 0.28, lote: "#B0402C" };
  }

  window.GabaritoMapa3D = function (op) {
    var map = op.map, el = op.el, lote = op.lote, base = op.base;
    var cod = lote.properties && lote.properties.cod ? lote.properties.cod : -1;
    var celular = window.matchMedia("(pointer: coarse)").matches || window.innerWidth <= 780;
    // decisão do dono (igual ao botão de tema): anima mesmo com "reduzir movimento" ligado no sistema.
    // O giro continua parando sozinho ao primeiro toque, roda ou tecla.
    var semAnimacao = false;
    var t0 = performance.now();
    var iniciado = false, morto = false, parado = false, visivel = true, quadro = 0, chave = null, meta = null;
    var fundoEscondido = [], relogio = 0;

    function noite() { return document.documentElement.getAttribute("data-tema") === "escuro"; }

    function evento(estado) {
      try {
        if (typeof window.gtag === "function") window.gtag("event", "mapa_3d", { estado: estado, ms: Math.round(performance.now() - t0) });
      } catch (e) { /* analytics é opcional */ }
    }

    /* ---------- o lote em metros, em volta do próprio centro ---------- */
    function aneisDe(g) {
      if (!g) return [];
      if (g.type === "Polygon") return [g.coordinates[0]];
      if (g.type === "MultiPolygon") return g.coordinates.map(function (p) { return p[0]; });
      return [];
    }
    var caixa = [Infinity, Infinity, -Infinity, -Infinity];
    aneisDe(lote.geometry).forEach(function (a) {
      a.forEach(function (p) {
        caixa[0] = Math.min(caixa[0], p[0]); caixa[1] = Math.min(caixa[1], p[1]);
        caixa[2] = Math.max(caixa[2], p[0]); caixa[3] = Math.max(caixa[3], p[1]);
      });
    });
    var cx = (caixa[0] + caixa[2]) / 2, cy = (caixa[1] + caixa[3]) / 2;
    var kx = 111320 * Math.cos(cy * Math.PI / 180), ky = 110540;
    var area = 0;
    aneisDe(lote.geometry).forEach(function (a) {
      for (var i = 0; i < a.length - 1; i++) {
        area += (a[i][0] - cx) * kx * (a[i + 1][1] - cy) * ky - (a[i + 1][0] - cx) * kx * (a[i][1] - cy) * ky;
      }
    });
    var raioLote = Math.sqrt(Math.abs(area / 2) / Math.PI);

    function prediosNaTela() { return map.querySourceFeatures("predios", { sourceLayer: "predios" }); }

    /* ---------- destaque: o do lote opaco, os que o cobririam transparentes ---------- */
    function realcar() {
      var perto = {}, doLote = [];
      prediosNaTela().forEach(function (f) {
        if (!f.id) return;                       // fora de lote: fica como está
        if (f.id === cod) { doLote.push(f.properties.f); return; }
        if (perto[f.id]) return;
        var h = f.properties.h || 6;
        var limite = raioLote + Math.max(RAIO_VIZINHO_M, Math.min(h * 1.2, TETO_SOMBRA_M));
        var aneis = aneisDe(f.geometry);
        for (var i = 0; i < aneis.length; i++) {
          for (var j = 0; j < aneis[i].length; j++) {
            var dx = (aneis[i][j][0] - cx) * kx, dy = (aneis[i][j][1] - cy) * ky;
            if (dx * dx + dy * dy < limite * limite) { perto[f.id] = true; return; }
          }
        }
      });
      var ids = Object.keys(perto).map(Number).sort(function (a, b) { return a - b; });
      var nova = ids.join(",");
      avisoDoLote(doLote);
      // só refiltra se mudou: refiltrar reprocessa os pedaços e dispararia "sourcedata" em laço
      if (nova === chave) return;
      chave = nova;
      var lista = ids.length ? ids : [-1];
      map.setFilter("predios-sel", ["==", ID, cod]);
      map.setFilter("predios-perto", ["in", ID, ["literal", lista]]);
      map.setFilter("predios-3d", ["!", ["in", ID, ["literal", lista.concat([cod])]]]);
    }

    /* ---------- o que a nota do mapa e as fontes passam a dizer ---------- */
    var spanNota = null;
    function nota() {
      var p = el.querySelector(".mapa-nota");
      if (!p || spanNota) return;
      spanNota = document.createElement("span");
      spanNota.className = "nota-3d";
      spanNota.textContent = "Prédios: Overture · sem altura medida: 2 andares";
      p.appendChild(spanNota);
      var fonte = document.getElementById("fonte-predios");
      if (!fonte) return;
      var pct = fonte.querySelector("[data-pct-sem-altura]");
      if (pct && meta.por_fonte && meta.predios) pct.textContent = Math.round(100 * (meta.por_fonte["3"] || 0) / meta.predios);
      fonte.hidden = false;
    }
    /* se a altura do prédio DESTE lote não foi medida, a nota diz */
    function avisoDoLote(origens) {
      if (!spanNota || !origens.length) return;
      var medida = origens.some(function (o) { return o === 0 || o === 1; });
      var estimada = origens.some(function (o) { return o === 2; });
      spanNota.textContent = medida ? "Prédios: Overture · sem altura medida: 2 andares"
        : estimada ? "Prédios: Overture · altura deste lote estimada (IPTU)"
          : "Prédios: Overture · este lote sem altura medida: 2 andares";
    }

    /* ---------- camadas ---------- */
    function pintar() {
      if (!map.getLayer("predios-3d")) return;
      var c = cores(noite());
      map.setPaintProperty("predios-3d", "fill-extrusion-color",
        ["interpolate", ["linear"], ["get", "h"], 3, c.baixo, 30, c.medio, 90, c.alto]);
      map.setPaintProperty("predios-sel", "fill-extrusion-color", c.lote);
      map.setPaintProperty("predios-perto", "fill-extrusion-color", c.perto);
      if (iniciado) map.setPaintProperty("predios-perto", "fill-extrusion-opacity", c.opPerto);
    }

    function criarCamadas() {
      map.addSource("predios", {
        type: "vector", minzoom: meta.zoom_min || meta.zoom, maxzoom: meta.zoom, bounds: meta.limites,
        tiles: [window.location.origin + base + "/{z}/{x}/{y}.pbf?v=" + encodeURIComponent(meta.versao || "1")]
      });
      CAMADAS.forEach(function (id) {
        map.addLayer({
          id: id, type: "fill-extrusion", source: "predios", "source-layer": "predios", minzoom: ZOOM_MINIMO - 0.5,
          filter: id === "predios-3d" ? ["has", "h"] : ["==", ID, -1],
          paint: {
            "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": 0, "fill-extrusion-vertical-gradient": true,
            "fill-extrusion-opacity": 0, "fill-extrusion-opacity-transition": { duration: DURACAO_APARECER_MS }
          }
        });
      });
      // os nomes das ruas continuam por cima dos prédios
      (map.getStyle().layers || []).forEach(function (l) { if (l.type === "symbol") map.moveLayer(l.id); });
      pintar();
    }

    function desmontar(motivo) {
      if (morto) return;
      morto = true;
      parar();
      clearTimeout(relogio);
      map.off("sourcedata", aoChegarPedaco);
      try {
        CAMADAS.forEach(function (id) { if (map.getLayer(id)) map.removeLayer(id); });
        if (map.getSource("predios")) map.removeSource("predios");
        fundoEscondido.forEach(function (id) { map.setLayoutProperty(id, "visibility", "visible"); });
      } catch (e) { /* mapa já desfeito */ }
      el.classList.remove("mapa-3d");
      evento(motivo);
    }

    var espera = 0;
    function aoChegarPedaco(e) {
      if (morto || e.sourceId !== "predios" || !e.tile) return;
      clearTimeout(espera);
      espera = setTimeout(function () {
        try {
          if (iniciado) realcar();
          else if (map.isSourceLoaded("predios") && prediosNaTela().length) iniciar();
        } catch (err) {}
      }, 250);
    }

    /* ---------- giro ---------- */
    function parar() {
      parado = true;
      cancelAnimationFrame(quadro);
    }
    function girar() {
      if (parado || semAnimacao) return;
      var antes = 0, girou = 0;
      function passo(agora) {
        if (parado) return;
        quadro = requestAnimationFrame(passo);
        // fora da tela, ou durante um zoom pedido pela pessoa: espera
        if (!visivel || map.isMoving() || !antes) { antes = agora; return; }
        var dt = (agora - antes) / 1000;
        if (dt < 1 / 32) return;          // ~30 quadros por segundo bastam e poupam bateria
        antes = agora;
        dt = Math.min(dt, 0.1);
        map.setBearing(map.getBearing() + dt * GRAUS_POR_S);
        girou += dt;
        if (celular && girou >= GIRO_CEL_S) parar();
      }
      quadro = requestAnimationFrame(passo);
    }

    /* ---------- entrada em cena ---------- */
    function iniciar() {
      if (iniciado || morto) return;
      try {
        if (!prediosNaTela().length) return desmontar("sem_dados");
        iniciado = true;
        clearTimeout(relogio);
        realcar();
        // a passagem do plano para o 3D só começa 0,5 s depois do mapa pronto e do aviso
        // "Desenhando o mapa" já ter saído: antes disso ninguém está olhando
        depoisDoVeu(entrar);
      } catch (e) { desmontar("falha"); }
    }

    function depoisDoVeu(fazer) {
      var limite = Date.now() + 10000;
      (function olhar() {
        if (morto) return;
        if (!document.getElementById("overlay-mapa") || Date.now() > limite) return void setTimeout(fazer, PAUSA_ANTES_MS);
        setTimeout(olhar, 100);
      })();
    }

    function entrar() {
      if (morto) return;
      try {
        // somem os prédios chapados do fundo (senão sobram sombras tortas) e as placas de rodovia,
        // que no 3D caíam na frente do lote
        (map.getStyle().layers || []).forEach(function (l) {
          if (l["source-layer"] === "building" || /shield/.test(l.id)) {
            map.setLayoutProperty(l.id, "visibility", "none"); fundoEscondido.push(l.id);
          }
        });
        el.classList.add("mapa-3d");
        map.setPaintProperty("predios-3d", "fill-extrusion-opacity", 0.95);
        map.setPaintProperty("predios-sel", "fill-extrusion-opacity", 1);
        map.setPaintProperty("predios-perto", "fill-extrusion-opacity", cores(noite()).opPerto);
        nota();
        realcar();
        inclinar();
        evento("ligado");
      } catch (e) { desmontar("falha"); }
    }

    /* inclina a câmera e só então gira (girar durante a inclinação a interromperia). Se um clique no
       zoom cortar a inclinação no meio, ela é retomada quando o zoom acaba. */
    function inclinar() {
      var alvo = celular ? INCLINACAO_CEL : INCLINACAO;
      if (semAnimacao) return map.jumpTo({ pitch: alvo });
      map.once("moveend", function () {
        if (morto) return;
        if (map.getPitch() < alvo - 1) setTimeout(inclinar, 50);
        else girar();
      });
      // essential: sem isso o MapLibre zera a duração quando o sistema pede "reduzir movimento"
      // (foi o que cortou a passagem suave para o 3D no navegador do dono)
      map.easeTo({ pitch: alvo, duration: DURACAO_INCLINAR_MS, essential: true });
    }

    // um clique, toque ou rolagem no mapa é a pessoa olhando: o giro para e não volta
    ["pointerdown", "wheel", "keydown"].forEach(function (tipo) {
      el.addEventListener(tipo, parar, { passive: true });
    });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (v) { visivel = v[v.length - 1].intersectionRatio > 0.15; },
        { threshold: [0, 0.15, 0.5] }).observe(el);
    }
    document.addEventListener("gabarito-tema", function () { try { pintar(); } catch (e) {} });

    fetch(base + "/meta.json")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (m) {
        if (!m) return evento("sem_dados");
        if (map.getZoom() < ZOOM_MINIMO) return evento("longe");
        meta = m;
        try {
          criarCamadas();
        } catch (e) { return desmontar("falha"); }
        // "idle" = tudo carregado; o teto generoso é para rede lenta de celular
        map.on("sourcedata", aoChegarPedaco);
        map.once("idle", iniciar);
        relogio = setTimeout(iniciar, 20000);
      })
      .catch(function () { evento("falha"); });
  };
})();
