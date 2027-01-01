/* Home, "O que tem por perto": a maquete da Floresta com os prédios reais. Um lugar por vez acende em terracota, com os minutos a pé. */
(function () {
  "use strict";
  var fig = document.querySelector("[data-p3d]"); if (!fig || fig.p3d || !window.Maquete) return; fig.p3d = 1;
  var ARTIGO = { escola: "a", praca: "a", saude: "o" };
  var topo;   // o alto da construção do lote
  window.Maquete(fig, {
    url: fig.dataset.p3d, az: -Math.PI / 2 - .42, el: .86, perto: 330, raio: .58,
    livre: function (p, W, H) { var m = (p.l.k === "saude" ? 66 : 44) / W; return [m, (p.l.k === "saude" ? 128 : 146) / H, 1 - m, .94]; },
    passos: function (cab) {
      var bs = fig.querySelectorAll(".arte-abas button");
      var pe = cab.pe || { P: [[4, 25]], h: 10 }, n0 = pe.P.length;
      topo = [pe.P.reduce(function (a, p) { return a + p[0]; }, 0) / n0, pe.P.reduce(function (a, p) { return a + p[1]; }, 0) / n0, pe.h];
      var lote = pe.P.map(function (p) { return [p[0], p[1], 0]; }).concat([topo]);
      return cab.lugares.map(function (l, i) {
        bs[i].querySelector("b").textContent = l.min + " min";
        var d = Math.hypot(l.x, l.y), P = [], n = 40, k;
        for (k = 0; k <= n; k++) P.push([topo[0] + (l.x - topo[0]) * k / n, topo[1] + (l.y - topo[1]) * k / n, topo[2] + ((l.alt || 1) - topo[2]) * k / n + Math.sin(Math.PI * k / n) * (10 + d * .1)]);
        return { l: l, acende: i + 1, P: P, A: window.Maquete.mede(P), pontos: lote.concat([[l.x, l.y, l.alt || 0], [l.x, l.y, 0]]) };
      });
    },
    troca: function (info, p) {
      info.querySelector(".arte-num").innerHTML = p.l.min + "<small>min</small>";
      info.querySelector(".arte-rotulo").textContent = "a pé até " + ARTIGO[p.l.k] + " " + p.l.nome;
    },
    quadro: function (c, p) {
      var V = [], T, i;
      c.cab.lugares.forEach(function (l, i) {   // a praça é chão: acende o vão entre os quarteirões
        if (!l.chao || c.aceso[i] < .01) return;
        V = []; T = c.triangula(l.chao); T.t.forEach(function (j) { V.push(l.chao[j][0], l.chao[j][1], .6, 1); }); c.forma(V, c.cor.terra, c.aceso[i] * .95);
      });
      c.gl.disable(c.gl.DEPTH_TEST);
      var L = p.A[p.A.length - 1], ate = L * Math.min(1, Math.max(0, (c.passado - 900) / 1300)), px = c.d * .0085, n = Math.max(8, Math.round(L / px)), q = L / n;
      V = []; for (i = 0; i < n && (i + .55) * q < ate; i++) V = V.concat(c.fita(c.M, p.P, p.A, i * q, (i + .55) * q, 3.2));
      c.forma(V, c.cor.terra, 1);
      if (c.d > 1400) c.forma(c.disco(c.M, [p.l.x, p.l.y, 6], 6), c.cor.terra, c.aceso[p.acende - 1]);
      c.etiqueta("lote", "O lote", true); c.poe(c.M, "lote", topo, 1);
      c.cab.lugares.forEach(function (l, i) { c.etiqueta("p" + i, l.t); c.poe(c.M, "p" + i, [l.x, l.y, l.alt || 0], c.aceso[i] < .02 ? 0 : c.aceso[i]); });
    }
  });
})();
