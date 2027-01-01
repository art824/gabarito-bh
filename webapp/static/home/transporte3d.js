/* Home, "Como se sai daqui?": BH em maquete, vista de mais alto, com o trecho real do ônibus do lote ao destino. */
(function () {
  "use strict";
  var fig = document.querySelector("[data-t3d]"); if (!fig || fig.t3d || !window.Maquete) return; fig.t3d = 1;
  var curto = function (n) { return n.replace("Estação ", ""); }, LOTE = [4, 25, 6], Z = 14;
  /* um ponto a cada 60 m, para a linha acompanhar o relevo */
  function denso(P) { var S = [[P[0][0], P[0][1], Z]], i, k; for (i = 1; i < P.length; i++) { var a = P[i - 1], b = P[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 60)); for (k = 1; k <= n; k++) S.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, Z]); } return S; }
  window.Maquete(fig, {
    url: fig.dataset.t3d, cidade: true, az: -1.22, el: .92, perto: 900, raio: .66, viagem: 1700,
    /* o trajeto corre à direita do número; no celular o Centro, que vai de lado, fica abaixo dele */
    livre: function (p, W, H) { var m = 56 / W, y = p.d.p[1]; if (W > 420) return [y > 0 ? .66 : m, .235, 1 - m, .92]; return y > 0 ? [.68, 56 / H, .88, .94] : [m, (y > -1500 ? 142 : 62) / H, 1 - m, .93]; },
    massa: function (d) { return Math.min(1, Math.max(0, (d - 5000) / 7000)); },
    relevo: function (d) { return Math.min(3.4, Math.max(1, .4 + d / 5500)); },
    zs: function (d) { return Math.min(3, Math.max(1, .5 + d / 6000)); },
    passos: function (cab) {
      var bs = fig.querySelectorAll(".arte-abas button");
      return cab.destinos.map(function (d, i) {
        bs[i].querySelector("b").textContent = d.min + " min";
        var tam = Math.hypot(d.p[0], d.p[1]), R = d.seg.map(function (s) { var P = denso(window.Maquete.suaviza(s, 30 + tam * .035, 2)); return { P: P, A: window.Maquete.mede(P) }; });
        var pontos = [LOTE, [d.p[0], d.p[1], 0]]; R.forEach(function (r) { pontos = pontos.concat(r.P.filter(function (_, j) { return j % 4 === 0; })); });
        /* a pé: do lote ao ponto, na troca e do último ponto ao destino */
        var pe = [], ant = [LOTE[0], LOTE[1], Z]; R.forEach(function (r) { pe.push([ant, r.P[0]]); ant = r.P[r.P.length - 1]; }); pe.push([ant, [d.p[0], d.p[1], Z]]);
        return { d: d, R: R, total: R.reduce(function (s, r) { return s + r.A[r.A.length - 1]; }, 0), pe: pe.map(function (P) { return { P: P, A: window.Maquete.mede(P) }; }), pontos: pontos };
      });
    },
    troca: function (info, p) {
      var n = p.d.n, a = /^(Centro|Barreiro)$/.test(n) ? "o" : "a";
      info.querySelector(".arte-num").innerHTML = p.d.min + "<small>min</small>";
      info.querySelector(".arte-rotulo").textContent = "até " + a + " " + n + ", ônibus " + p.d.via.join(" e ");
    },
    quadro: function (c, p) {
      var gl = c.gl, some = Math.min(1, Math.max(0, (c.passado - 350) / 500)), f = Math.min(1, Math.max(0, (c.passado - 700) / 1900)), ate = p.total * (1 - Math.pow(1 - f, 2.2)), feito = 0, V = [], S = [], B = [], sd = c.d * .0022;
      gl.disable(gl.DEPTH_TEST);
      function sobe(r) { return { P: r.P.map(c.chao), A: r.A }; }
      var linhas = p.R.map(sobe), lote = c.chao(LOTE);
      linhas.forEach(function (r) { var L = r.A[r.A.length - 1], a = Math.min(L, ate - feito); if (a > 1) { V = V.concat(c.fita(c.M, r.P, r.A, 0, a, 5)); B = B.concat(c.fita(c.M, r.P, r.A, 0, a, 8)); S = S.concat(c.fita(c.M, r.P, r.A, 0, a, 6, [sd, -sd, -Z])); } feito += L; });
      c.forma(S, c.cor.tinta, .22); c.forma(B, c.cor.papel, 1); c.forma(V, c.cor.terra, 1);
      V = []; p.pe.map(sobe).forEach(function (r) { var L = r.A[1], q = c.d * .009, i; for (i = 0; i * q < L; i++) V = V.concat(c.fita(c.M, r.P, r.A, i * q, Math.min(L, (i + .45) * q), 3)); });
      c.forma(V, c.cor.terra, some * .9);
      var fim = c.chao([p.d.p[0], p.d.p[1], Z]);
      c.forma(c.disco(c.M, lote, 7), c.cor.terra, 1);
      c.forma(c.disco(c.M, fim, 7), c.cor.terra, some); c.forma(c.disco(c.M, fim, 4), c.cor.papel, some);
      if (f >= 1) {   // o ônibus: um ponto de papel que faz o trajeto, devagar
        var t = ((c.passado - 2600) / 5200) % 1, m = t * p.total, r = linhas[0]; if (linhas[1] && m > r.A[r.A.length - 1]) { m -= r.A[r.A.length - 1]; r = linhas[1]; }
        for (var j = 1; j < r.P.length - 1 && r.A[j] < m; j++); var g = Math.min(1, (m - r.A[j - 1]) / (r.A[j] - r.A[j - 1] || 1)), b = [r.P[j - 1][0] + (r.P[j][0] - r.P[j - 1][0]) * g, r.P[j - 1][1] + (r.P[j][1] - r.P[j - 1][1]) * g, r.P[j - 1][2] + (r.P[j][2] - r.P[j - 1][2]) * g];
        var al = Math.min(1, t * 12, (1 - t) * 12); c.forma(c.disco(c.M, b, 6.5), c.cor.tinta, al); c.forma(c.disco(c.M, b, 4.5), c.cor.papel, al);
      }
      c.etiqueta("lote", "O lote", true); c.poe(c.M, "lote", lote, 1);
      c.etiqueta("d", curto(p.d.n)); c.poe(c.M, "d", fim, some);
    }
  });
})();
