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
  var FPS_GIRO_PC = 20, FPS_GIRO_CEL = 15;   // a 2,2°/s o giro move menos de 1 pixel por quadro: 20/s parece liso e gasta 1/3 menos que 30/s
  var PAUSA_ANTES_MS = 500;           // espera depois do mapa pronto e do aviso de carregamento sumir
  var DURACAO_INCLINAR_MS = 3150;     // era 1800: 75% mais longa (pedido do dono, 17/12/2026)
  var DURACAO_APARECER_MS = 1575;     // era 900: os prédios surgem no mesmo compasso
  var GIRO_CEL_S = 30;        // no celular o giro para sozinho, para não gastar bateria
  var ZOOM_MINIMO = 15;       // mais de longe os prédios não aparecem: o mapa fica plano
  var FOLGA_CAMADA_M = 11;    // dois prédios a menos disso de distância contam como vizinhos de "uma camada"
  var NUM_CAMADAS = 4;        // camadas de prédios em degradê, depois dos transparentes mais próximos
  var RAIO_DEGRADE_M = 320;   // não procura camadas além disso
  var RAIO_VIZINHO_M = 35;    // além do "raio" do próprio lote: prédios colados, transparentes
  var TETO_SOMBRA_M = 90;     // um prédio alto também fica transparente se puder tapar o lote
  var CAMADAS = ["predios-3d", "predios-sel", "predios-perto", "predios-g1", "predios-g2", "predios-g3", "predios-g4"];
  // prédio fora de lote chega com id indefinido: sem o to-number o filtro falha e o prédio some
  var ID = ["to-number", ["id"], 0];

  function cores(noite) {
    return noite
      ? { baixo: "#4A4740", medio: "#5D594E", alto: "#706B5E", perto: "#807B6E", opPerto: 0.2, grad: [0.33, 0.48, 0.64, 0.8], lote: "#E0684E" }
      : { baixo: "#DED6C1", medio: "#CFC5AC", alto: "#BDB195", perto: "#CFC5AC", opPerto: 0.28, grad: [0.42, 0.58, 0.74, 0.88], lote: "#B0402C" };
  }

  window.GabaritoMapa3D = function (op) {
    var map = op.map, el = op.el, lote = op.lote, base = op.base;
    var cod = lote.properties && lote.properties.cod ? lote.properties.cod : -1;
    var celular = window.matchMedia("(pointer: coarse)").matches || window.innerWidth <= 780;
    // decisão do dono (igual ao botão de tema): anima mesmo com "reduzir movimento" ligado no sistema.
    // O giro continua parando sozinho ao primeiro toque, roda ou tecla.
    var raioDegrade = celular ? 220 : RAIO_DEGRADE_M;   // celular: menos camadas de vizinhos para desenhar
    var semAnimacao = false;
    var t0 = performance.now();
    var iniciado = false, morto = false, parado = false, visivel = true, quadro = 0, chave = null, meta = null;
    var fundoEscondido = [], relogio = 0;

    function noite() { return document.documentElement.getAttribute("data-tema") === "escuro"; }

    function evento(estado) {
      // o aviso "Desenhando o mapa" espera o 3D: se ele não vai ligar, libera o aviso na hora
      if (estado !== "ligado" && estado !== "leve") document.dispatchEvent(new Event("gabarito-3d-fora"));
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
      var perto = {}, doLote = [], todos = {};
      prediosNaTela().forEach(function (f) {
        if (!f.id) return;                       // fora de lote: fica como está
        if (f.id === cod) { doLote.push(f.properties.f); return; }
        if (todos[f.id]) return;
        var aneis = aneisDe(f.geometry), pts = [], minimo = Infinity;
        for (var i = 0; i < aneis.length; i++) {
          for (var j = 0; j < aneis[i].length; j++) {
            var dx = (aneis[i][j][0] - cx) * kx, dy = (aneis[i][j][1] - cy) * ky;
            pts.push([dx, dy]);
            var d2 = dx * dx + dy * dy;
            if (d2 < minimo) minimo = d2;
          }
        }
        todos[f.id] = pts;
        var h = f.properties.h || 6;
        var limite = raioLote + Math.max(RAIO_VIZINHO_M, Math.min(h * 1.2, TETO_SOMBRA_M));
        if (minimo < limite * limite) perto[f.id] = true;
      });
      // degradê: camadas de prédios vizinhos, contadas a partir dos transparentes mais próximos
      // (grade de células de FOLGA_CAMADA_M: nada de comparar todos contra todos)
      var grade = {}, camada = {}, G = FOLGA_CAMADA_M;
      Object.keys(todos).forEach(function (id) {
        todos[id].forEach(function (p) {
          if (p[0] * p[0] + p[1] * p[1] > raioDegrade * raioDegrade) return;
          var k = Math.floor(p[0] / G) + "," + Math.floor(p[1] / G);
          (grade[k] = grade[k] || {})[id] = true;
        });
      });
      var borda = Object.keys(perto);
      for (var n = 1; n <= NUM_CAMADAS && borda.length; n++) {
        var prox = [];
        borda.forEach(function (id) {
          todos[id].forEach(function (p) {
            var gx = Math.floor(p[0] / G), gy = Math.floor(p[1] / G);
            for (var ax = -1; ax <= 1; ax++) for (var ay = -1; ay <= 1; ay++) {
              var cel = grade[(gx + ax) + "," + (gy + ay)];
              if (!cel) continue;
              for (var o in cel) { if (!perto[o] && !camada[o]) { camada[o] = n; prox.push(o); } }
            }
          });
        });
        borda = prox;
      }
      var listas = [[], [], [], [], []];       // 0 = transparentes mais próximos; 1..4 = degradê
      Object.keys(perto).forEach(function (id) { listas[0].push(+id); });
      Object.keys(camada).forEach(function (id) { listas[camada[id]].push(+id); });
      listas.forEach(function (l) { l.sort(function (a, b) { return a - b; }); });
      var nova = listas.map(function (l) { return l.join(","); }).join("|");
      avisoDoLote(doLote);
      // só refiltra se mudou: refiltrar reprocessa os pedaços e dispararia "sourcedata" em laço
      if (nova === chave) return;
      chave = nova;
      var tudo = [cod];
      listas.forEach(function (l) { tudo = tudo.concat(l); });
      map.setFilter("predios-sel", ["==", ID, cod]);
      ["predios-perto", "predios-g1", "predios-g2", "predios-g3", "predios-g4"].forEach(function (id, i) {
        map.setFilter(id, ["in", ID, ["literal", listas[i].length ? listas[i] : [-1]]]);
      });
      map.setFilter("predios-3d", ["!", ["in", ID, ["literal", tudo]]]);
    }

    /* ---------- o que a nota do mapa e as fontes passam a dizer ---------- */
    // (a nota no pé do mapa saiu a pedido do dono; o aviso e os créditos ficam em "De onde vêm estes dados?")
    var fonteLi = null, avisoSpan = null;
    function nota() {
      if (fonteLi) return;
      fonteLi = document.getElementById("fonte-predios");
      if (!fonteLi) return;
      avisoSpan = fonteLi.querySelector("[data-aviso-lote]");
      var pct = fonteLi.querySelector("[data-pct-sem-altura]");
      if (pct && meta.por_fonte && meta.predios) pct.textContent = Math.round(100 * (meta.por_fonte["3"] || 0) / meta.predios);
      fonteLi.hidden = false;
    }
    /* se a altura do prédio DESTE lote não foi medida, a lista de fontes diz */
    function avisoDoLote(origens) {
      if (!avisoSpan || !origens.length) return;
      var medida = origens.some(function (o) { return o === 0 || o === 1; });
      var estimada = origens.some(function (o) { return o === 2; });
      avisoSpan.textContent = medida ? ""
        : estimada ? "A altura do prédio deste lote é uma estimativa pela área construída do IPTU."
          : "O prédio deste lote não tem altura medida e aparece com 2 andares.";
    }

    /* ---------- camadas ---------- */
    function pintar() {
      if (!map.getLayer("predios-3d")) return;
      var c = cores(noite());
      map.setPaintProperty("predios-3d", "fill-extrusion-color",
        ["interpolate", ["linear"], ["get", "h"], 3, c.baixo, 30, c.medio, 90, c.alto]);
      map.setPaintProperty("predios-sel", "fill-extrusion-color", c.lote);
      map.setPaintProperty("predios-perto", "fill-extrusion-color", c.perto);
      for (var g = 1; g <= NUM_CAMADAS; g++) {
        map.setPaintProperty("predios-g" + g, "fill-extrusion-color",
          ["interpolate", ["linear"], ["get", "h"], 3, c.baixo, 30, c.medio, 90, c.alto]);
      }
      if (iniciado) opacidades(c);
    }

    function opacidades(c) {
      map.setPaintProperty("predios-perto", "fill-extrusion-opacity", c.opPerto);
      for (var g = 1; g <= NUM_CAMADAS; g++) map.setPaintProperty("predios-g" + g, "fill-extrusion-opacity", c.grad[g - 1]);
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
        fundoEscondido.forEach(function (id) { map.setLayoutProperty(id, "visibility", "visible"); if (map.getLayer(id).type === "fill") map.setPaintProperty(id, "fill-opacity", 1); });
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
    // "parado" é definitivo (desmontou, ou o aparelho não aguenta); "capado" é só a pausa do celular
    // (ao voltar para a página o giro recomeça)
    var girando = false, capado = false, podeGirar = false, zerar = function () {}, arrastando = false;
    function parar() {
      parado = true;
      girando = false;
      cancelAnimationFrame(quadro);
    }
    function girar() {
      if (parado || girando) return;
      girando = true;
      var antes = 0, girou = 0, ultimo = 0, media = 16.7, ruins = 0, nivel = 0, passoMin = 1 / (celular ? FPS_GIRO_CEL : FPS_GIRO_PC);
      zerar = function () { antes = 0; ultimo = 0; media = 16.7; ruins = 0; girou = 0; };
      function passo(agora) {
        if (parado) return;
        quadro = requestAnimationFrame(passo);
        // fora da tela, ou durante um zoom: espera (e não conta para a medida de fluidez)
        if (!visivel || map.isMoving() || arrastando || !antes) { antes = agora; ultimo = 0; return; }
        // guarda de fluidez: o intervalo entre quadros da página, em média móvel. Se o aparelho está
        // arrastando (< 22 quadros/s) por uns 4 s seguidos, o giro cai para 8/s; se continuar, para de vez
        // (o 3D fica parado e inclinado). Nunca deixar a página pesada por causa de um enfeite.
        if (ultimo) { var gap = agora - ultimo; if (gap < 250) media += (gap - media) * 0.08; }
        ultimo = agora;
        if (girou > 3) {
          if (media > 45) ruins++; else if (ruins > 0) ruins--;
          if (ruins > 90) {
            ruins = 0;
            if (nivel === 0) { nivel = 1; passoMin = 1 / 8; } else { evento("leve"); parar(); return; }
          }
        }
        var dt = (agora - antes) / 1000;
        if (dt < passoMin) return;
        antes = agora;
        dt = Math.min(dt, 0.25);
        map.setBearing(map.getBearing() + dt * GRAUS_POR_S);
        girou += dt;
        if (celular && girou >= GIRO_CEL_S) { cancelAnimationFrame(quadro); girando = false; capado = true; }
      }
      quadro = requestAnimationFrame(passo);
    }
    // voltar para a aba, para a página (cache do navegador) ou para a janela: o giro recomeça (e a conta do celular zera)
    function retomar() {
      if (document.visibilityState === "hidden" || parado || !podeGirar) return;
      capado = false;
      if (girando) zerar(); else girar();
    }
    document.addEventListener("visibilitychange", retomar);
    window.addEventListener("pageshow", retomar);
    window.addEventListener("focus", retomar);

    /* ---------- entrada em cena ---------- */
    function iniciar() {
      if (iniciado || morto) return;
      try {
        if (!prediosNaTela().length) return desmontar("sem_dados");
        iniciado = true;
        clearTimeout(relogio);
        realcar();
        document.dispatchEvent(new Event("gabarito-3d-pronto"));   // prédios carregados: o aviso pode sair
        // a passagem do plano para o 3D só começa 0,5 s depois do mapa pronto e do aviso
        // "Desenhando o mapa" já ter saído: antes disso ninguém está olhando
        depoisDoVeu(entrar);
      } catch (e) { desmontar("falha"); }
    }

    // espera o aviso "Desenhando o mapa" sair (mapa.js avisa com o evento "gabarito-veu-fora"), sem ficar perguntando
    function depoisDoVeu(fazer) {
      var feito = false;
      function ir() {
        if (feito) return;
        // aba escondida: a inclinação ficaria congelada e terminaria num salto ao voltar; começa quando a pessoa voltar
        if (document.visibilityState === "hidden") {
          var voltou = function () {
            if (document.visibilityState === "hidden") return;
            document.removeEventListener("visibilitychange", voltou); ir();
          };
          return void document.addEventListener("visibilitychange", voltou);
        }
        feito = true;
        document.removeEventListener("gabarito-veu-fora", ir);
        setTimeout(function () { if (!morto) fazer(); }, PAUSA_ANTES_MS);
      }
      // sem aviso na tela e sem chegada em andamento (html.chegando, mapa.js): não há o que esperar
      if (!document.getElementById("overlay-mapa") && !document.documentElement.classList.contains("chegando")) return ir();
      document.addEventListener("gabarito-veu-fora", ir);
      setTimeout(ir, 8000);                  // segurança: o aviso nunca prende o 3D
    }

    function entrar() {
      if (morto) return;
      try {
        // somem os prédios chapados do fundo (senão sobram sombras tortas) e as placas de rodovia,
        // que no 3D caíam na frente do lote
        (map.getStyle().layers || []).forEach(function (l) {
          if (l["source-layer"] === "building" || /shield/.test(l.id)) {
            fundoEscondido.push(l.id);
            if (l.type !== "fill") return map.setLayoutProperty(l.id, "visibility", "none");
            map.setPaintProperty(l.id, "fill-opacity-transition", { duration: DURACAO_APARECER_MS });
            map.setPaintProperty(l.id, "fill-opacity", 0);
          }
        });
        el.classList.add("mapa-3d");
        map.setPaintProperty("predios-3d", "fill-extrusion-opacity", 0.95);
        map.setPaintProperty("predios-sel", "fill-extrusion-opacity", 1);
        opacidades(cores(noite()));
        nota();
        realcar();
        inclinar();
        evento("ligado");
      } catch (e) { desmontar("falha"); }
    }

    /* botão "Baixar entorno 3D" (mapa-exportar.js): carregado assim que o meta.json dos prédios chega. O download NÃO
       depende de a vista 3D aparecer (no celular ela pode não ligar em 20 s, ou o mapa estar longe): o arquivo é montado
       dos mesmos pedaços, direto da rede. Se o script falhar, o mapa segue igual. */
    var exportadorPedido = false;
    function exportador() {
      if (exportadorPedido) return;
      exportadorPedido = true;
      try {
        var js = (el.getAttribute("data-3d-js") || "/static/mapa-3d.js").replace("mapa-3d.js", "mapa-exportar.js");
        var sc = document.createElement("script");
        sc.src = js; sc.async = true;
        sc.onload = function () {
          try {
            if (window.GabaritoExportar) window.GabaritoExportar.abrir({ map: map, el: el, lote: lote, cod: cod, meta: meta, base: base, centro: [cx, cy] });
          } catch (e) { /* sem o botão, o resto continua */ }
        };
        document.head.appendChild(sc);
      } catch (e) { /* idem */ }
    }

    /* inclina a câmera e só então gira (girar durante a inclinação a interromperia). Se um clique no
       zoom cortar a inclinação no meio, ela é retomada quando o zoom acaba. */
    function inclinar() {
      var alvo = celular ? INCLINACAO_CEL : INCLINACAO;
      if (semAnimacao) return map.jumpTo({ pitch: alvo });
      map.once("moveend", function () {
        if (morto) return;
        if (map.getPitch() < alvo - 1) setTimeout(function retomar() {
          // outro movimento cortou a inclinação (ex.: a câmera ainda indo ao lote): espera ele acabar, sem interromper
          if (morto) return;
          if (map.isMoving()) return void map.once("moveend", function () { setTimeout(retomar, 50); });
          inclinar();
        }, 50);
        else { podeGirar = true; girar(); }
      });
      // essential: sem isso o MapLibre zera a duração quando o sistema pede "reduzir movimento"
      // (foi o que cortou a passagem suave para o 3D no navegador do dono)
      map.easeTo({ pitch: alvo, duration: DURACAO_INCLINAR_MS, essential: true });
    }

    /* girar com o dedo (ou o mouse): arrastar na horizontal gira o mapa, como na animação da home. O arrasto na
       vertical continua rolando a página (touch-action: pan-y no CSS). Enquanto a pessoa gira, o giro automático espera. */
    (function () {
      var ini = null, GRAUS_POR_PX = 0.4;
      el.addEventListener("pointerdown", function (e) {
        if (!podeGirar || morto || (e.pointerType === "mouse" && e.button !== 0)) return;
        if (el.classList.contains("cheio")) return;   // tela cheia: os gestos do próprio mapa (arrastar, pinçar, girar) mandam

        if (e.target.closest && e.target.closest("button, a, .maplibregl-ctrl, .exportar-fundo")) return;
        ini = { x: e.clientX, y: e.clientY, b: map.getBearing(), id: e.pointerId, ativo: false };
      });
      el.addEventListener("pointermove", function (e) {
        if (!ini || e.pointerId !== ini.id) return;
        var dx = e.clientX - ini.x, dy = e.clientY - ini.y;
        if (!ini.ativo) {
          if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) return;   // ainda não é um giro
          ini.ativo = true; arrastando = true;
          try { el.setPointerCapture(e.pointerId); } catch (x) {}
        }
        map.setBearing(ini.b + dx * GRAUS_POR_PX);
      });
      function soltar(e) {
        if (!ini || e.pointerId !== ini.id) return;
        ini = null; arrastando = false;
      }
      el.addEventListener("pointerup", soltar);
      el.addEventListener("pointercancel", soltar);
    })();

    // (o giro não para mais com clique, toque ou rolagem: nesta ficha o mapa não arrasta, então rolar a página
    // com o dedo ou o mouse em cima dele parava o giro para sempre, sem a pessoa ter pedido)
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (v) { visivel = v[v.length - 1].intersectionRatio > 0.15; },
        { threshold: [0, 0.15, 0.5] }).observe(el);
    }
    document.addEventListener("gabarito-tema", function () { try { pintar(); } catch (e) {} });

    fetch(base + "/meta.json")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (m) {
        if (!m) return evento("sem_dados");
        meta = m;
        exportador();                        // o download do entorno já fica disponível, liguem ou não os prédios na tela
        if (map.getZoom() < ZOOM_MINIMO) return evento("longe");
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
