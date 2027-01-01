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
  // o giro anda a CADA quadro da tela. Antes eram 20 passos por segundo, "para economizar": medido em 24/12/2026, o mapa redesenha
  // a 60/s de qualquer jeito enquanto a câmera muda (os nomes das ruas entram e saem por fade), então o limite só fazia tremer.
  var PAUSA_ANTES_MS = 500;           // espera depois do aviso de carregamento sumir (na chegada com zoom não há pausa: a câmera não para)
  var ACELERA_GIRO_MS = 1600;         // o giro ganha velocidade aos poucos, ainda durante a inclinação
  var ESPERA_CAMERA_MS = 400;         // depois de a ficha começar a subir
  var DURACAO_INCLINAR_MS = 2800;
  var DURACAO_APARECER_MS = 900;      // mais curta em 24/12: os prédios precisam aparecer logo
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

  /* ---------- o lote em metros e o degradê calculado fora da tela (predios-vizinhos.js) ---------- */
  function aneisDe(g) {
    if (!g) return [];
    if (g.type === "Polygon") return [g.coordinates[0]];
    if (g.type === "MultiPolygon") return g.coordinates.map(function (p) { return p[0]; });
    return [];
  }
  function medidas(lote) {
    var caixa = [Infinity, Infinity, -Infinity, -Infinity], area = 0, aneis = aneisDe(lote.geometry);
    aneis.forEach(function (a) {
      a.forEach(function (p) {
        caixa[0] = Math.min(caixa[0], p[0]); caixa[1] = Math.min(caixa[1], p[1]);
        caixa[2] = Math.max(caixa[2], p[0]); caixa[3] = Math.max(caixa[3], p[1]);
      });
    });
    var cx = (caixa[0] + caixa[2]) / 2, cy = (caixa[1] + caixa[3]) / 2, kx = 111320 * Math.cos(cy * Math.PI / 180), ky = 110540;
    aneis.forEach(function (a) {
      for (var i = 0; i < a.length - 1; i++) {
        area += (a[i][0] - cx) * kx * (a[i + 1][1] - cy) * ky - (a[i + 1][0] - cx) * kx * (a[i][1] - cy) * ky;
      }
    });
    return { cx: cx, cy: cy, kx: kx, ky: ky, raio: Math.sqrt(Math.abs(area / 2) / Math.PI) };
  }
  function ehCelular() { return window.matchMedia("(pointer: coarse)").matches || window.innerWidth <= 780; }

  /* Pode ser chamado bem antes de o 3D entrar (mapa.js chama assim que o contorno do lote chega): baixa o meta.json e os pedaços em
     volta do lote e já calcula o degradê. Guarda a promessa: a segunda chamada reaproveita. */
  var preparo = null;
  function preparar(lote, base, js) {
    if (preparo) return preparo;
    var pedir = function (vez) {      // rede ou servidor engasgado: tenta mais 3 vezes antes de deixar o mapa plano
      return fetch(base + "/meta.json").then(function (r) { if (!r.ok) throw r.status; return r.json(); }).catch(function (e) {
        if (vez >= 3 || e === 404) return null;
        return new Promise(function (ok) { setTimeout(function () { ok(pedir(vez + 1)); }, 1200 * (vez + 1)); });
      });
    };
    var meta = pedir(0);
    var listas = meta.then(function (m) {
      if (!m || !window.Worker || !m.zoom) return null;
      var o = medidas(lote), n = Math.pow(2, m.zoom), degrade = ehCelular() ? 220 : RAIO_DEGRADE_M;
      var alcance = Math.max(degrade, o.raio + TETO_SOMBRA_M) + 20, dLon = alcance / o.kx, dLat = alcance / o.ky;
      var X = function (lon) { return Math.floor((lon + 180) / 360 * n); };
      var Y = function (la) { return Math.floor((1 - Math.asinh(Math.tan(la * Math.PI / 180)) / Math.PI) / 2 * n); };
      var urls = [];
      for (var x = X(o.cx - dLon); x <= X(o.cx + dLon); x++) for (var y = Y(o.cy + dLat); y <= Y(o.cy - dLat); y++) {
        urls.push({ z: m.zoom, x: x, y: y, u: window.location.origin + base + "/" + m.zoom + "/" + x + "/" + y + ".pbf?v=" + encodeURIComponent(m.versao || "1") });
      }
      if (urls.length > 9) return null;          // lote gigantesco: fica o cálculo antigo
      return new Promise(function (ok) {
        var w, fim = function (r) { ok(r); try { w.terminate(); } catch (e) {} };
        try { w = new Worker(js.replace("mapa-3d.js", "predios-vizinhos.js")); } catch (e) { return ok(null); }
        w.onmessage = function (ev) { fim(ev.data && ev.data.listas ? ev.data : null); };
        w.onerror = function () { fim(null); };
        setTimeout(function () { fim(null); }, 12000);
        w.postMessage({ urls: urls, cx: o.cx, cy: o.cy, cod: (lote.properties && lote.properties.cod) || -1, raioLote: o.raio,
          raioDegrade: degrade, vizinho: RAIO_VIZINHO_M, teto: TETO_SOMBRA_M, folga: FOLGA_CAMADA_M, camadas: NUM_CAMADAS });
      });
    }).catch(function () { return null; });
    return (preparo = { meta: meta, listas: listas });
  }

  window.GabaritoMapa3D = function (op) {
    var map = op.map, el = op.el, lote = op.lote, base = op.base;
    var cod = lote.properties && lote.properties.cod ? lote.properties.cod : -1;
    var celular = ehCelular();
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

    var med = medidas(lote), cx = med.cx, cy = med.cy, kx = med.kx, ky = med.ky, raioLote = med.raio;
    var prontas = null;          // degradê já calculado pelo processo paralelo; null = cálculo antigo, na página (realcar)

    function prediosNaTela() { return map.querySourceFeatures("predios", { sourceLayer: "predios" }); }

    /* ---------- destaque: o do lote opaco, os que o cobririam transparentes ---------- */
    /* filtros das camadas para as listas dadas (0 = transparentes mais próximos; 1..4 = degradê) */
    function filtrosDe(listas) {
      var tudo = [cod], r = { "predios-sel": ["==", ID, cod] };
      listas.forEach(function (l) { tudo = tudo.concat(l); });
      ["predios-perto", "predios-g1", "predios-g2", "predios-g3", "predios-g4"].forEach(function (id, i) {
        r[id] = ["in", ID, ["literal", listas[i] && listas[i].length ? listas[i] : [-1]]];
      });
      r["predios-3d"] = ["!", ["in", ID, ["literal", tudo]]];
      return r;
    }

    function realcar() {
      if (prontas) return;        // caminho normal: as camadas já nasceram com os filtros certos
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
      var fl = filtrosDe(listas);
      Object.keys(fl).forEach(function (id) { map.setFilter(id, fl[id]); });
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
      var fl = prontas ? filtrosDe(prontas.listas) : null;
      CAMADAS.forEach(function (id) {
        map.addLayer({
          id: id, type: "fill-extrusion", source: "predios", "source-layer": "predios", minzoom: ZOOM_MINIMO - 0.5,
          filter: fl ? fl[id] : id === "predios-3d" ? ["has", "h"] : ["==", ID, -1],
          paint: {
            "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": 0, "fill-extrusion-vertical-gradient": true,
            "fill-extrusion-opacity": 0, "fill-extrusion-opacity-transition": { duration: 0 }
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
        fundoEscondido.forEach(function (x) { map.setPaintProperty(x[0], x[1], x[2]); });
      } catch (e) { /* mapa já desfeito */ }
      el.classList.remove("mapa-3d");
      try { if (map.getPitch() > 1) map.easeTo({ pitch: 0, bearing: 0, duration: 700 }); } catch (e) {}   // inclinou antes da hora e não vai ter 3D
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
      }, prontas ? 60 : 250);
    }

    /* ---------- câmera: inclina e gira num movimento só ---------- */
    // "parado" é definitivo (desmontou, ou o aparelho não aguenta); "capado" é só a pausa do celular
    // (ao voltar para a página o giro recomeça)
    var girando = false, capado = false, podeGirar = false, zerar = function () {}, arrastando = false;
    var alvoPitch = celular ? INCLINACAO_CEL : INCLINACAO, inclinado = 0, pitch0 = 0;   // inclinado: ms já andados da inclinação
    function parar() {
      parado = true;
      girando = false;
      cancelAnimationFrame(quadro);
    }
    /* Uma única conta por quadro move inclinação e giro juntos (antes eram duas animações em fila: a câmera parava entre elas).
       Zoom, arrasto ou tela cheia mandam: enquanto o mapa se move por outro motivo esta conta espera, e depois retoma de onde estava,
       ganhando velocidade aos poucos. */
    function girar() {
      if (parado || girando) return;
      girando = true;
      var antes = 0, girou = 0, media = 16.7, ruins = 0, nivel = 0, vel = 0;
      zerar = function () { antes = 0; media = 16.7; ruins = 0; girou = 0; vel = 0; };
      function passo(agora) {
        if (parado) return;
        quadro = requestAnimationFrame(passo);
        // fora da tela, ou durante um zoom: espera (e não conta para a medida de fluidez)
        if (!visivel || el.classList.contains("palco-vai") || document.documentElement.classList.contains("no-estudo") || /entorno|transporte/.test((document.querySelector(".ficha") || el).getAttribute("data-aba")) || el.classList.contains("voando") || map.isMoving() || arrastando || !antes) { antes = agora; if (antes) vel = Math.min(vel, 0.2); return; }   // coberto pelo palco das abas
        if (agora - antes < 10) return;   // telas de 120/144 Hz: redesenhar a ~60 por segundo basta para este giro lento (metade do trabalho da placa)
        var gap = agora - antes, dt = Math.min(gap, 50) / 1000;      // depois de um engasgo a câmera segue de onde estava, sem pulo
        antes = agora;
        // guarda de fluidez: intervalo entre quadros em média móvel. Se o aparelho não dá conta por ~2 s, primeiro o mapa fica com menos
        // pixels (é o que pesa na placa); se ainda assim arrastar, o giro para de vez (o 3D fica parado e inclinado).
        if (gap < 250) media += (gap - media) * 0.06;
        if (girou > 2) {
          if (media > 34) ruins += gap; else ruins = Math.max(0, ruins - 2 * gap);
          if (ruins > 2200) {
            ruins = 0; media = 16.7;
            if (nivel === 0 && map.getPixelRatio() > 1) { nivel = 1; map.setPixelRatio(Math.max(1, map.getPixelRatio() * 0.66)); }
            else if (nivel < 2) nivel = 2;                            // segunda chance: pode ter sido só outro programa pesando
            else { evento("leve"); parar(); return; }
          }
        }
        var cam = {};
        if (inclinado < DURACAO_INCLINAR_MS) {
          if (!inclinado) pitch0 = map.getPitch();
          inclinado += dt * 1000;
          var p = Math.min(1, inclinado / DURACAO_INCLINAR_MS);
          cam.pitch = pitch0 + (alvoPitch - pitch0) * Math.sin(Math.PI / 2 * p);   // arranca na hora e pousa macio (pedido do dono, 24/12)
        }
        vel = Math.min(1, vel + dt * 1000 / ACELERA_GIRO_MS);
        cam.bearing = map.getBearing() + dt * GRAUS_POR_S * vel * vel * (3 - 2 * vel);
        map.jumpTo(cam);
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
    /* chama "fazer" quando a câmera estiver perto o bastante para haver prédios (já, se já estiver) */
    function quandoPerto(fazer) {
      if (map.getZoom() >= ZOOM_MINIMO) return fazer();
      var ver = function () { if (morto) return map.off("zoom", ver); if (map.getZoom() < ZOOM_MINIMO + 0.05) return; map.off("zoom", ver); fazer(); };
      map.on("zoom", ver);
    }
    /* Nenhum prédio carregado ainda: ou a câmera está longe (outra aba aberta) ou um pedaço falhou ao baixar. Antes o mapa desistia aqui
       e ficava plano até recarregar a página; agora solta o aviso e tenta mais 4 vezes, com espera crescente. */
    var vezes = 0;
    function tentarDeNovo() {
      clearTimeout(relogio);
      document.dispatchEvent(new Event("gabarito-3d-fora"));
      if (map.getZoom() < ZOOM_MINIMO) return quandoPerto(function () { map.once("idle", iniciar); relogio = setTimeout(iniciar, 6000); });
      if (++vezes > 4) return desmontar("sem_dados");
      relogio = setTimeout(function () {
        if (morto || iniciado) return;
        try {
          CAMADAS.forEach(function (id) { if (map.getLayer(id)) map.removeLayer(id); });
          if (map.getSource("predios")) map.removeSource("predios");
          criarCamadas();
        } catch (e) { return desmontar("falha"); }
        map.once("idle", iniciar);
        relogio = setTimeout(iniciar, 9000);
      }, 900 * vezes);
    }
    /* Ficou plano sem ninguém pedir (ex.: abriu uma aba antes de a câmera inclinar e, na volta, ela retomou a pose antiga): inclina outra vez.
       Quem quer o mapa plano de propósito põe a classe "mapa-plano" no <html>. */
    function conferirInclinacao() {
      if (morto || !podeGirar || arrastando || !el.classList.contains("mapa-3d") || map.getPitch() > alvoPitch - 20 || map.getZoom() < ZOOM_MINIMO - 0.5) return;
      if (girando && inclinado < DURACAO_INCLINAR_MS) return;
      var h = document.documentElement, f = document.querySelector(".ficha"), aba = f && f.getAttribute("data-aba");
      if (/cheio|voando|palco-|com-palco|chegada/.test(el.className) || h.classList.contains("lado") || h.classList.contains("no-estudo") || h.classList.contains("mapa-plano") || window.gabTrocando) return;
      if ((aba && aba !== "lei" && aba !== "inicio") || (aba === "inicio" && /^[1345]$/.test(h.getAttribute("data-entrada") || ""))) return;
      if (girando) inclinado = 0;
      else if (!map.isMoving()) map.easeTo({ pitch: alvoPitch, duration: 900, essential: true });
    }
    map.on("moveend", conferirInclinacao);
    new MutationObserver(function () { setTimeout(conferirInclinacao, 1600); }).observe(document.querySelector(".ficha") || el, { attributes: true, attributeFilter: ["data-aba"] });
    function iniciar() {
      if (iniciado || morto) return;
      try {
        if (!prediosNaTela().length) return tentarDeNovo();
        iniciado = true;
        clearTimeout(relogio);
        if (prontas) avisoDoLote(prontas.origens); else realcar();
        ensaiar(function () {
          document.dispatchEvent(new Event("gabarito-3d-pronto"));   // prédios carregados: o aviso pode sair
          // a passagem do plano para o 3D só começa depois de o aviso "Desenhando o mapa" já ter saído: antes disso ninguém está olhando
          depoisDoVeu(entrar);
        });
      } catch (e) { desmontar("falha"); }
    }

    /* Ensaio invisível: desenha os prédios por 2 quadros com opacidade 0,4% enquanto o aviso (ou a descida) ainda cobre a tela.
       É quando a placa de vídeo recebe os prédios e compila os programas de desenho: na 1ª visita isso travava ~200 ms bem na hora de
       o 3D aparecer (medido em 24/12/2026). */
    function ensaiar(fazer) {
      var ids = CAMADAS.slice(), n = 0, feito = false;
      function op(v) { ids.forEach(function (id) { if (map.getLayer(id)) map.setPaintProperty(id, "fill-extrusion-opacity", v); }); }
      function fim() {
        if (feito) return; feito = true;
        map.off("render", conta);
        if (morto) return;
        try {
          op(0);
          ids.forEach(function (id) { map.setPaintProperty(id, "fill-extrusion-opacity-transition", { duration: DURACAO_APARECER_MS }); });
        } catch (e) { return desmontar("falha"); }
        fazer();
      }
      function conta() { if (++n >= 3) fim(); }
      op(0.004);
      map.on("render", conta);
      map.triggerRepaint();
      setTimeout(fim, 700);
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
        setTimeout(function () { if (!morto) fazer(); }, op.chegada ? 0 : PAUSA_ANTES_MS);
      }
      // sem aviso na tela e sem chegada em andamento (html.chegando, mapa.js): não há o que esperar
      var veu = document.getElementById("overlay-mapa");
      if ((!veu || veu.classList.contains("saindo")) && !document.documentElement.classList.contains("chegando")) return ir();
      document.addEventListener("gabarito-veu-fora", ir);
      setTimeout(ir, 8000);                  // segurança: o aviso nunca prende o 3D
    }

    function entrar() {
      if (morto) return;
      // lote enorme (ex.: campus da UFMG): a câmera para longe demais para os prédios aparecerem; inclinar um mapa vazio não ajuda ninguém
      if (map.getZoom() < ZOOM_MINIMO - 0.5) { evento("longe"); return quandoPerto(entrar); }
      try {
        // somem os prédios chapados do fundo (senão sobram sombras tortas) e as placas de rodovia,
        // que no 3D caíam na frente do lote
        (map.getStyle().layers || []).forEach(function (l) {
          if (l["source-layer"] === "building" || /shield/.test(l.id)) {
            // só opacidade: esconder pela "visibility" fazia o mapa refazer todos os pedaços do fundo (engasgo na entrada do 3D)
            (l.type === "fill" ? ["fill-opacity"] : l.type === "symbol" ? ["icon-opacity", "text-opacity"] : l.type === "line" ? ["line-opacity"] : []).forEach(function (pr) {
              fundoEscondido.push([l.id, pr, map.getPaintProperty(l.id, pr)]);
              map.setPaintProperty(l.id, pr + "-transition", { duration: DURACAO_APARECER_MS });
              map.setPaintProperty(l.id, pr, 0);
            });
          }
        });
        el.classList.add("mapa-3d");
        map.setPaintProperty("predios-3d", "fill-extrusion-opacity", 0.95);
        map.setPaintProperty("predios-sel", "fill-extrusion-opacity", 1);
        opacidades(cores(noite()));
        nota();
        realcar();
        podeGirar = true;
        girar();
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

    /* girar com o dedo (ou o mouse): arrastar na horizontal gira o mapa, como na animação da home. O arrasto na
       vertical continua rolando a página (touch-action: pan-y no CSS). Enquanto a pessoa gira, o giro automático espera. */
    (function () {
      var ini = null, GRAUS_POR_PX = 0.4, dedos = {};
      var solta = function (e) { delete dedos[e.pointerId]; };
      window.addEventListener("pointerup", solta); window.addEventListener("pointercancel", solta);
      el.addEventListener("pointerdown", function (e) {
        if (!podeGirar || morto || (e.pointerType === "mouse" && e.button !== 0)) return;
        var cheio = el.classList.contains("cheio");
        if (cheio && e.pointerType !== "touch") return;   // (nas abas Estudar/Levar o arrasto com o mouse também inclina)
        var noPalco = el.classList.contains("com-palco") && e.pointerType === "mouse";   // tela cheia no computador: os gestos do próprio mapa mandam
        if (e.pointerType === "touch") {
          if (e.isPrimary) dedos = {};
          dedos[e.pointerId] = 1;
          if (Object.keys(dedos).length > 1) { ini = null; arrastando = false; return; }   // dois dedos: é com o mapa
        }

        if (e.target.closest && e.target.closest("button, a, .maplibregl-ctrl, .exportar-fundo")) return;
        ini = { x: e.clientX, y: e.clientY, b: map.getBearing(), p: map.getPitch(), cheio: cheio || noPalco, id: e.pointerId, ativo: false };
      });
      el.addEventListener("pointermove", function (e) {
        if (!ini || e.pointerId !== ini.id) return;
        var dx = e.clientX - ini.x, dy = e.clientY - ini.y;
        if (!ini.ativo) {
          if (ini.cheio ? Math.hypot(dx, dy) < 6 : Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) return;   // ainda não é um giro
          ini.ativo = true; arrastando = true;
          try { el.setPointerCapture(e.pointerId); } catch (x) {}
        }
        if (ini.cheio) map.jumpTo({ bearing: ini.b + dx * GRAUS_POR_PX, pitch: Math.max(0, Math.min(68, ini.p - dy * 0.25)) });
        else map.setBearing(ini.b + dx * GRAUS_POR_PX);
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

    /* A passagem para o 3D tem que acontecer logo que a ficha abre (pedido do dono, 24/12). Se os prédios ainda não chegaram, a câmera
       inclina e começa a girar assim mesmo, e eles surgem durante o movimento. */
    if (op.chegada) {
      var adiantarCamera = function () {
        document.removeEventListener("gabarito-veu-fora", adiantarCamera);
        setTimeout(function () {
          if (morto || parado || girando || document.visibilityState === "hidden" || map.getZoom() < ZOOM_MINIMO - 0.5) return;
          podeGirar = true; girar();
        }, ESPERA_CAMERA_MS);
      };
      if (document.documentElement.classList.contains("chegando")) document.addEventListener("gabarito-veu-fora", adiantarCamera);
      else adiantarCamera();
    }

    var pre = preparar(lote, base, op.js || "/static/mapa-3d.js");
    pre.meta.then(function (m) {
        if (!m) return desmontar("sem_dados");
        meta = m;
        // o degradê já costuma estar pronto; se demorar mais de 2,5 s o mapa segue pelo caminho antigo
        return Promise.race([pre.listas, new Promise(function (ok) { setTimeout(function () { ok(null); }, 2500); })]).then(function (r) { prontas = r; ligar(); });
      }).catch(function () { desmontar("falha"); });
    function ligar() {
      // o download do entorno já fica disponível, liguem ou não os prédios na tela. Na aba "A lei" espera o navegador folgar
      // (até 1,5 s): os 70 KB do script não disputam a CPU com a câmera inclinando para o 3D. Já em Estudos ou Baixar (que usam
      // o 3D), ou ao apontar para essas abas, vem na hora.
      var fichaAba = document.querySelector(".ficha[data-aba]"), aba = fichaAba && fichaAba.getAttribute("data-aba");
      if ((aba && aba !== "lei" && aba !== "mercado") || /^#(estudar|levar)/.test(location.hash)) exportador();
      else {
        [].forEach.call(document.querySelectorAll('[data-aba="estudar"], [data-aba="levar"]'), function (b) {
          ["pointerenter", "pointerdown", "focus"].forEach(function (t) { b.addEventListener(t, exportador, { once: true, passive: true }); });
        });
        if (window.requestIdleCallback) requestIdleCallback(exportador, { timeout: 1500 }); else setTimeout(exportador, 600);
      }
      if (map.getZoom() < ZOOM_MINIMO) {
        // câmera ainda descendo, ou já noutra aba, afastada: os prédios esperam ela chegar perto, em vez de desistir
        if (morto) return;
        document.dispatchEvent(new Event("gabarito-3d-fora"));
        return quandoPerto(ligarCamadas);
      }
      ligarCamadas();
    }
    function ligarCamadas() {
      try {
        criarCamadas();
      } catch (e) { return desmontar("falha"); }
      // "idle" = tudo carregado; o teto generoso é para rede lenta de celular
      map.on("sourcedata", aoChegarPedaco);
      map.once("idle", iniciar);
      relogio = setTimeout(iniciar, 20000);
    }
  };
  window.GabaritoMapa3D.preparar = preparar;
})();
