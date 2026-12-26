/* EXPERIMENTO (não ligado ao site): horas de sol em cada fachada do volume permitido.
   Uso, na ficha de um lote: carregar este arquivo e chamar LabFachadas.rodar()  (opções: {dia:"21/06", passo:15, raio:150}).
   Aproximações: chão plano, vizinhos = prédios de 2015 da cena; a construção que existe no lote é ignorada. */
(function () {
  "use strict";
  var RAD = Math.PI / 180;

  function sol(ano, mes, dia, minutos, lat, lon) {   // copiado de sol.js (NOAA simplificado, horário de Brasília)
    var t = Date.UTC(ano, mes - 1, dia) + (minutos + 180) * 60000, d = t / 86400000 + 2440587.5 - 2451545.0;
    var g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
    var L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD, e = (23.439 - 0.00000036 * d) * RAD;
    var ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
    var H = (((18.697374558 + 24.06570982441908 * d) % 24) * 15 + lon) * RAD - ra, f = lat * RAD;
    var alt = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H));
    var az = Math.atan2(-Math.sin(H) * Math.cos(dec), Math.sin(dec) * Math.cos(f) - Math.cos(dec) * Math.sin(f) * Math.cos(H));
    return { alt: alt / RAD, az: (az / RAD + 360) % 360 };
  }
  function tapado(p, dir, blocos) {
    var h = Math.hypot(dir[0], dir[1]);
    if (h < 1e-6) return false;
    var ux = dir[0] / h, uy = dir[1] / h, sobe = dir[2] / h;
    for (var k = 0; k < blocos.length; k++) {
      var b = blocos[k], nec = b.topo - p[2];
      if (nec <= 0) continue;
      var an = b.anel;
      for (var i = 0, j = an.length - 1; i < an.length; j = i++) {
        var ax = an[j][0] - p[0], ay = an[j][1] - p[1], ex = an[i][0] - an[j][0], ey = an[i][1] - an[j][1], den = ux * ey - uy * ex;
        if (Math.abs(den) < 1e-9) continue;
        var s = (ax * ey - ay * ex) / den, t = (ax * uy - ay * ux) / den;
        if (s > 0.05 && t >= 0 && t <= 1 && s * sobe < nec) return true;
      }
    }
    return false;
  }

  /* encaixe do desenho (girado, rua para baixo) sobre o lote do mapa; mesma ideia de palco.js */
  function aberto(a) { var n = a.length; return n > 1 && Math.hypot(a[0][0] - a[n - 1][0], a[0][1] - a[n - 1][1]) < 1e-6 ? a.slice(0, -1) : a.slice(); }
  function longe(pontos, anel) {
    return pontos.reduce(function (s, p) {
      return s + Math.min.apply(null, anel.map(function (a, i) {
        var b = anel[(i + 1) % anel.length], dx = b[0] - a[0], dy = b[1] - a[1], c = dx * dx + dy * dy;
        var t = c ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / c)) : 0;
        return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
      }));
    }, 0) / pontos.length;
  }
  function encaixar(contorno, lote) {
    var C = aberto(contorno), U = aberto(lote), melhor = null;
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

  function desenhoDaLei() {
    try {
      var j = JSON.parse(document.getElementById("dados-estudo").textContent).desenho_inicial;
      if (j && j.envelope && j.envelope.length && j.contorno && j.altura_usada) return Promise.resolve(j);
    } catch (e) { /* busca no servidor */ }
    var m = document.getElementById("mapa-lote");
    return fetch("/consulta/estudo", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lat: +m.getAttribute("data-lat"), lon: +m.getAttribute("data-lon"), altura: 12 }) })
      .then(function (r) { if (!r.ok) throw new Error("estudo " + r.status); return r.json(); });
  }

  var PONTOS = ["N", "NE", "L", "SE", "S", "SO", "O", "NO"];
  function cor(f) { return "hsl(" + Math.round(225 - 180 * f) + ",85%," + Math.round(35 + 20 * f) + "%)"; }

  function sobrepor(res) {
    var velho = document.getElementById("lab-fachadas");
    if (velho) velho.remove();
    var todos = [].concat.apply([], res.fachadas.map(function (f) { return [f.de, f.ate]; }));
    var xs = todos.map(function (p) { return p[0]; }), ys = todos.map(function (p) { return p[1]; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var k = 220 / Math.max(x1 - x0, y1 - y0, 1);
    function P(p) { return [(30 + (p[0] - x0) * k).toFixed(1), (30 + (y1 - p[1]) * k).toFixed(1)]; }   // norte para cima
    var svg = res.fachadas.map(function (f) {
      var a = P(f.de), b = P(f.ate);
      return '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" stroke="' + cor(f.fracao) + '" stroke-width="7" stroke-linecap="round"/>' +
        '<text x="' + (+a[0] + +b[0]) / 2 + '" y="' + (+a[1] + +b[1]) / 2 + '" font-size="12" text-anchor="middle" fill="#000" stroke="#fff" stroke-width="3" paint-order="stroke">' + f.n + "</text>";
    }).join("");
    var d = document.createElement("div");
    d.id = "lab-fachadas";
    d.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:99999;background:#fff;color:#111;border:1px solid #999;border-radius:10px;padding:12px;font:13px sans-serif;max-height:90vh;overflow:auto;box-shadow:0 8px 30px #0004";
    d.innerHTML = "<button style='float:right'>fechar</button><b>Sol por fachada em " + res.dia + "</b><br>volume de " + res.altura.toFixed(1) + " m, norte para cima<br>" +
      "<svg width='280' height='280'>" + svg + "</svg><table>" + res.fachadas.map(function (f) {
        return "<tr><td><span style='color:" + cor(f.fracao) + "'>&#9632;</span> " + f.n + " (" + f.orientacao + ")</td><td style='padding:0 8px'>" + f.comprimento.toFixed(1) + " m</td><td>" + f.horas.toFixed(1) + " h</td></tr>";
      }).join("") + "</table><small>Experimento: média da superfície, chão plano.</small>";
    d.querySelector("button").onclick = function () { d.remove(); };
    document.body.appendChild(d);
  }

  function rodar(op) {
    op = op || {};
    var c = window.GabaritoCena;
    if (!c) return Promise.reject(new Error("GabaritoCena ainda não existe: abra a ficha de um lote e espere o mapa."));
    var dia = (op.dia || "21/06").split("/").map(Number), passo = op.passo || 15, ano = new Date().getFullYear();
    var lon = c.centro[0], lat = c.centro[1];
    var conv = Math.atan(Math.tan((lon + 45) * RAD) * Math.sin(lat * RAD)) / RAD;
    return Promise.all([c.cena(op.raio || 150), desenhoDaLei()]).then(function (r) {
      var cena = r[0], des = r[1], org = cena.origem, g = c.lote.geometry;
      var aneis = g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map(function (p) { return p[0]; });
      aneis.sort(function (a, b) { return b.length - a.length; });
      var lote = aneis[0].map(function (p) { var u = c.utm(p[0], p[1]); return [u[0] - org[0], u[1] - org[1]]; });
      var giro = des.envelope && des.envelope.length && encaixar(des.contorno, lote);
      if (!giro) throw new Error("Não verificado: sem envelope ou não consegui posicioná-lo sobre o lote.");
      var anel = aberto(des.envelope).map(giro), H = des.altura_usada;
      var area = anel.reduce(function (s, p, i) { var q = anel[(i + 1) % anel.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
      if (area < 0) anel.reverse();   // anti-horário: a normal de fora fica à direita da aresta
      var blocos = cena.grupos.filter(function (q) { return q.bloco && q.camada !== "PREDIO_DO_LOTE"; }).map(function (q) {
        var v = q.malha.v, a = [], i;
        for (i = 0; i + 1 < v.length; i += 2) a.push([v[i][0], v[i][1]]);
        return { anel: a, topo: v[1][2] - v[0][2] };
      });
      blocos.push({ anel: anel, topo: H });   // o próprio volume também faz sombra (plantas em L)
      var sois = [];
      for (var m = 300; m <= 1150; m += passo) {
        var s = sol(ano, dia[1], dia[0], m, lat, lon);
        if (s.alt <= 0.5) continue;
        var az = (s.az - conv) * RAD, el = s.alt * RAD;
        sois.push([Math.cos(el) * Math.sin(az), Math.cos(el) * Math.cos(az), Math.sin(el)]);
      }
      var fachadas = [];
      anel.forEach(function (a, i) {
        var b = anel[(i + 1) % anel.length], dx = b[0] - a[0], dy = b[1] - a[1], comp = Math.hypot(dx, dy);
        if (comp < 1) return;
        var nx = dy / comp, ny = -dx / comp, nc = Math.max(2, Math.ceil(comp / 3)), nl = Math.max(2, Math.ceil(H / 3)), soma = 0;
        for (var u = 0; u < nc; u++) for (var w = 0; w < nl; w++) {
          var t = (u + 0.5) / nc, p = [a[0] + dx * t + nx * 0.1, a[1] + dy * t + ny * 0.1, (w + 0.5) * H / nl];
          for (var k = 0; k < sois.length; k++) if (sois[k][0] * nx + sois[k][1] * ny > 0 && !tapado(p, sois[k], blocos)) soma++;
        }
        var horas = soma / (nc * nl) * passo / 60, azN = (Math.atan2(nx, ny) / RAD + conv + 360) % 360;
        fachadas.push({ n: fachadas.length + 1, orientacao: PONTOS[Math.round(azN / 45) % 8], azimute: Math.round(azN), comprimento: comp,
          horas: horas, fracao: sois.length ? Math.min(1, horas / (sois.length * passo / 60)) : 0, de: a, ate: b });
      });
      var res = { dia: dia[0] + "/" + dia[1], altura: H, fachadas: fachadas };
      sobrepor(res);
      return res;
    });
  }
  window.LabFachadas = { rodar: rodar };
})();
