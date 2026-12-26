/* Experimento (não ligado ao site): o volume máximo permitido sobe andar por andar sobre o lote.
   Uso no console de uma ficha com o mapa carregado: LabCrescer.rodar()  |  LabCrescer.parar()
   Cada passo desenha o prédio INTEIRO com aquela altura: os recuos dependem da altura total, então a base encolhe enquanto sobe. */
(function () {
  "use strict";
  var ID = "lab-crescer", PE = 3, vez = 0;

  function aberto(a) { var n = a.length; return n > 1 && Math.hypot(a[0][0] - a[n - 1][0], a[0][1] - a[n - 1][1]) < 1e-6 ? a.slice(0, -1) : a.slice(); }
  function segmento(p, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], c = dx * dx + dy * dy, t = c ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / c)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  function longe(pontos, anel) {
    return pontos.reduce(function (s, p) {
      return s + Math.min.apply(null, anel.map(function (a, i) { return segmento(p, a, anel[(i + 1) % anel.length]); }));
    }, 0) / pontos.length;
  }
  /* giro e deslocamento que fazem o contorno do estudo cair sobre o lote do mapa (mesma ideia de palco.js) */
  function encaixar(contorno, U) {
    var C = aberto(contorno), melhor = null;
    C.forEach(function (a, i) {
      var b = C[(i + 1) % C.length], lc = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (lc < 1) return;
      U.forEach(function (u, j) {
        var v = U[(j + 1) % U.length];
        [[u, v], [v, u]].forEach(function (par) {
          var p = par[0], q = par[1];
          if (Math.abs(Math.hypot(q[0] - p[0], q[1] - p[1]) - lc) > 0.6) return;
          var t = Math.atan2(q[1] - p[1], q[0] - p[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]), co = Math.cos(t), se = Math.sin(t);
          var f = function (w) { var x = w[0] - a[0], y = w[1] - a[1]; return [p[0] + x * co - y * se, p[1] + x * se + y * co]; };
          var T = C.map(f), erro = (longe(T, U) + longe(U, T)) / 2;
          if (erro > 0.5) return;
          var nota = erro + 0.01 * Math.hypot(T[0][0] - U[0][0], T[0][1] - U[0][1]);
          if (!melhor || nota < melhor.nota) melhor = { nota: nota, f: f };
        });
      });
    });
    return melhor && melhor.f;
  }
  /* cena (metros UTM a partir do centro) <-> lon/lat: na escala de um lote a aproximação linear basta */
  function referencial(c) {
    var lon = c.centro[0], lat = c.centro[1], o = c.utm(lon, lat), r = [Math.round(o[0]), Math.round(o[1])];
    var x = c.utm(lon + 0.001, lat), y = c.utm(lon, lat + 0.001);
    var a = (x[0] - o[0]) / 0.001, b = (y[0] - o[0]) / 0.001, d = (x[1] - o[1]) / 0.001, e = (y[1] - o[1]) / 0.001, det = a * e - b * d;
    var g = c.lote.geometry, aneis = g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map(function (p) { return p[0]; });
    aneis.sort(function (m, n) { return n.length - m.length; });
    return {
      lote: aberto(aneis[0].map(function (p) { var u = c.utm(p[0], p[1]); return [u[0] - r[0], u[1] - r[1]]; })),
      geo: function (p) {
        var dx = p[0] + r[0] - o[0], dy = p[1] + r[1] - o[1];
        return [lon + (e * dx - b * dy) / det, lat + (a * dy - d * dx) / det];
      }
    };
  }
  function atual(m, v) { if (m && m.getLayer("predios-sel")) m.setLayoutProperty("predios-sel", "visibility", v); }   // o prédio que existe hoje
  function parar() {
    vez++;
    var m = window.GabaritoCena && window.GabaritoCena.map;
    atual(m, "visible");
    if (m && m.getSource(ID)) { m.removeLayer(ID); m.removeSource(ID); }
    var el = document.getElementById(ID); if (el) el.remove();
  }
  function rodar(opcoes) {
    var c = window.GabaritoCena;
    if (!c) return Promise.reject(new Error("O mapa desta ficha ainda não carregou."));
    parar();
    var minha = vez, m = c.map, ref = referencial(c), giro = null, teto = null, pausa = (opcoes && opcoes.pausa) || 350;
    var caixa = c.el || m.getContainer(), lat = +caixa.getAttribute("data-lat") || c.centro[1], lon = +caixa.getAttribute("data-lon") || c.centro[0];
    var cindacta = null;
    try { cindacta = JSON.parse(document.getElementById("dados-estudo").textContent).cindacta_max_m; } catch (e) { /* sem o dado na página */ }

    var placa = document.createElement("div");
    placa.id = ID; placa.setAttribute("role", "status");
    placa.style.cssText = "position:absolute;left:12px;top:12px;z-index:5;background:#111c;color:#fff;padding:8px 12px;border-radius:8px;font:600 14px sans-serif";
    placa.textContent = "Calculando…";
    atual(m, "none");
    m.getContainer().appendChild(placa);

    function estudo(altura) {
      return fetch("/consulta/estudo", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lat: lat, lon: lon, altura: altura, altura_maxima: teto }) })
        .then(function (r) { if (!r.ok) throw new Error("estudo " + r.status); return r.json(); })
        .then(function (d) {
          if (d.sem_afastamentos) throw new Error(d.sem_afastamentos);
          giro = giro || encaixar(d.contorno, ref.lote);
          if (!giro) throw new Error("Não verificado: não consegui posicionar o volume sobre o lote.");
          teto = d.altura_maxima;
          return d;
        });
    }
    function desenhar(d, andares) {
      var base = d.mancha && d.mancha.length ? d.mancha : d.envelope;
      var fs = [];
      if (!d.inconstruivel && base && base.length > 2) {
        var anel = aberto(base).map(giro).map(ref.geo); anel.push(anel[0]);
        var h = d.altura_usada / andares;
        for (var i = 0; i < andares; i++)
          fs.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [anel] },
            properties: { b: i * h, t: (i + 1) * h - 0.35, cor: i === andares - 1 ? "#ffb020" : "#e8590c" } });
      }
      var dados = { type: "FeatureCollection", features: fs };
      if (m.getSource(ID)) m.getSource(ID).setData(dados);
      else {
        m.addSource(ID, { type: "geojson", data: dados });
        m.addLayer({ id: ID, type: "fill-extrusion", source: ID, paint: {
          "fill-extrusion-color": ["get", "cor"], "fill-extrusion-base": ["get", "b"],
          "fill-extrusion-height": ["get", "t"], "fill-extrusion-opacity": 0.85 } });
      }
    }
    m.easeTo({ center: c.centro, zoom: Math.max(m.getZoom(), 18), pitch: 60, duration: 900 });

    return estudo(PE).then(function (d0) {
      var max = teto;
      if (cindacta > 0) max = Math.min(max, cindacta);     // 0 da PBH não é teto (bug conhecido)
      var total = Math.floor(max / PE + 1e-6);
      if (total < 1) throw new Error("Não há um andar inteiro calculável neste lote.");
      var salto = Math.ceil(total / 60);                    // prédios muito altos sobem de vários em vários
      function passo(n) {
        if (minha !== vez) return;
        return (n === 1 ? Promise.resolve(d0) : estudo(n * PE)).then(function (d) {
          if (minha !== vez) return;
          if (d.inconstruivel) { placa.textContent = "Teto: " + (n - salto) + " andares (acima disso os recuos zeram a base)"; return; }
          desenhar(d, n);
          m.setBearing(m.getBearing() + 2);
          placa.textContent = n + (n === 1 ? " andar · " : " andares · ") + Math.round(d.altura_usada) + " m (simulação, 3 m por andar)";
          if (n >= total) return;
          return new Promise(function (ok) { setTimeout(ok, pausa); }).then(function () { return passo(Math.min(total, n + salto)); });
        });
      }
      return passo(1);
    }).catch(function (e) { if (minha === vez) placa.textContent = e.message; throw e; });
  }
  window.LabCrescer = { rodar: rodar, parar: parar };
})();
