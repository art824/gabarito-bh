/* Cenas 3D das versões de entrada, sobre a maquete da home (maquete.js): o quarteirão (perto3d.bin) e a cidade (cidade3d.bin).
   HeroCenas(raiz, { livre(W, H), aoMostrar(k) }) -> { vai(k), k() }. Só a cena visível desenha; a da cidade só baixa quando é pedida.
   Exemplo real: R. Pouso Alegre, 1500 (sem proteção cultural). Os números vêm dos mesmos dados dos quadros da página. */
(function () {
  "use strict";
  var TXT = {
    "a-ficha": ["1 busca", "zona, altura e afastamentos do lote"],
    "baixar-cad": ["38 m", "de desnível no entorno, para baixar em 3D"],
    "potencial": ["CA", "quantas vezes o terreno dá para construir", "Ilustração: cada folha é uma vez o terreno"],
    "estudos": ["", "de sol hoje em BH. Depois, o vento e o que cabe", "Vento medido na Pampulha · desvio ilustrativo"],
    "por-perto": ["5 min", "a pé até a escola mais próxima", "Estimado em linha reta"],
    "transporte": ["17 min", "de ônibus até o Centro", "Horários programados, sem trânsito"],
    "mercado": ["R$ 4.884", "o m² de apartamento na Floresta", "ITBI, 12/2024 a 11/2026. Não é o preço do lote"],
    "encontrar": ["23%", "dos lotes da Centro-Sul passam de 2× o terreno"]
  };
  var QUADRA = ["a-ficha", "baixar-cad", "estudos", "potencial", "por-perto"], CIDADE = ["transporte", "mercado", "encontrar"];
  /* o mesmo endereço (com ?v=) que a seção de baixo usa, para o arquivo não ser baixado duas vezes */
  function bin(a, nome) { var e = document.querySelector("[data-" + a + "]"); return e ? e.getAttribute("data-" + a) : "/static/home/" + nome; }
  var mercado = null, regionais = null, vento = null, pedido = false;

  /* ---------- sol: posição de verdade para hoje no lote de exemplo (mesma conta da NOAA usada em sol.js) ---------- */
  var RAD = Math.PI / 180, LAT = -19.912598, LON = -43.925304, HOJE = new Date();
  function sol(mes, dia, minutos) {   // horário de Brasília; devolve a direção (leste, norte, cima)
    var d = (Date.UTC(HOJE.getFullYear(), mes - 1, dia) + (minutos + 180) * 60000) / 86400000 + 2440587.5 - 2451545;
    var g = (357.529 + .98560028 * d) * RAD, L = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * RAD, e = (23.439 - 36e-8 * d) * RAD;
    var ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
    var H = (((18.697374558 + 24.06570982441908 * d) % 24) * 15 + LON) * RAD - ra, f = LAT * RAD;
    return [-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(f) - Math.cos(dec) * Math.sin(f) * Math.cos(H), Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)];
  }
  function dia(mes, d) { var a = null, b = null, m; for (m = 240; m <= 1260; m++) if (sol(mes, d, m)[2] > -.0145) { if (a === null) a = m; b = m; } return { mes: mes, d: d, a: a, b: b }; }   // nascer e pôr (borda do disco, com refração)
  var hoje = dia(HOJE.getMonth() + 1, HOJE.getDate()), junho = dia(6, 21), dura = hoje.b - hoje.a;
  TXT.estudos[0] = Math.floor(dura / 60) + "h" + (dura % 60 < 10 ? "0" : "") + dura % 60;
  function hora(m) { m = Math.round(m / 10) * 10; return Math.floor(m / 60) + "h" + (m % 60 ? m % 60 : "00"); }

  /* ---------- vento: direção mais frequente medida na Pampulha (static/vento_bh.json), ano inteiro, dia todo ---------- */
  var RUMOS = "norte|norte-nordeste|nordeste|leste-nordeste|leste|leste-sudeste|sudeste|sul-sudeste|sul|sul-sudoeste|sudoeste|oeste-sudoeste|oeste|oeste-noroeste|noroeste|norte-noroeste".split("|");
  function pedeVento() {
    if (pedido) return; pedido = true;
    fetch("/static/vento_bh.json").then(function (r) { return r.json(); }).then(function (j) {
      var n = 0, o = [], s, q, i; for (i = 0; i < 16; i++) o[i] = 0;
      for (s = 0; s < 4; s++) for (q = 0; q < 4; q++) { n += j.cubo[s][q][0]; for (i = 0; i < 16; i++) o[i] += j.cubo[s][q][3 + i]; }
      i = o.indexOf(Math.max.apply(null, o)); vento = { graus: i * 22.5, nome: RUMOS[i], pct: Math.round(100 * o[i] / n) };
    }).catch(function () { pedido = false; });
  }
  /* o caminho do ar entre os prédios: escoamento potencial numa grade de 3 m (desenho ilustrativo; só a direção é medida) */
  function ar(predios, cx, cy, graus, quantos) {
    var N = 128, C = 3, dx = -Math.sin(graus * RAD), dy = -Math.cos(graus * RAD), n = N * N, cheio = new Uint8Array(n), F = new Float32Array(n), U = new Float32Array(n), V = new Float32Array(n), i, j, k, it;
    function mundo(u, v) { var a = (u - N / 2) * C, b = (v - N / 2) * C; return [cx + a * dx - b * dy, cy + a * dy + b * dx]; }
    predios.forEach(function (pr) {
      if (pr.h < 5) return;
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      pr.P.forEach(function (p) { var a = ((p[0] - cx) * dx + (p[1] - cy) * dy) / C + N / 2, b = (-(p[0] - cx) * dy + (p[1] - cy) * dx) / C + N / 2; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); });
      for (var v = Math.max(1, y0 | 0); v <= Math.min(N - 2, y1 + 1 | 0); v++) for (var u = Math.max(1, x0 | 0); u <= Math.min(N - 2, x1 + 1 | 0); u++) {
        var q = mundo(u, v), c = false, P = pr.P;
        for (var a = 0, b = P.length - 1; a < P.length; b = a++) if ((P[a][1] > q[1]) !== (P[b][1] > q[1]) && q[0] < (P[b][0] - P[a][0]) * (q[1] - P[a][1]) / (P[b][1] - P[a][1]) + P[a][0]) c = !c;
        if (c) cheio[v * N + u] = 1;
      }
    });
    for (k = 0; k < n; k++) F[k] = k % N;
    var viz = [-1, 1, -N, N];
    function velocidades() {
    for (j = 1; j < N - 1; j++) for (i = 1; i < N - 1; i++) {
      k = j * N + i; if (cheio[k]) continue;
      U[k] = ((cheio[k + 1] ? 0 : F[k + 1] - F[k]) + (cheio[k - 1] ? 0 : F[k] - F[k - 1])) / 2;
      V[k] = ((cheio[k + N] ? 0 : F[k + N] - F[k]) + (cheio[k - N] ? 0 : F[k] - F[k - N])) / 2;
    }
    for (i = 0; i < quantos; i++) { fios.push({}); nasce(fios[i]); fios[i].id = Math.random() * fios[i].vida; }
    T = new Float32Array(quantos * 25 * 24);
    }
    var fios = [], T = null, falta = 220;
    function resolve(ms) {   // o cálculo do ar vai em fatias curtas, entre um quadro e outro
      var ate = performance.now() + ms;
      for (; falta && performance.now() < ate; falta--) for (j = 1; j < N - 1; j++) for (i = 1; i < N - 1; i++) {
        k = j * N + i; if (cheio[k]) continue; var s = 0, m = 0;
        for (var w = 0; w < 4; w++) if (!cheio[k + viz[w]]) { s += F[k + viz[w]]; m++; }
        if (m) F[k] += 1.8 * (s / m - F[k]);
      }
      if (falta) { setTimeout(function () { resolve(5); }, 16); return; }
      velocidades();
    }
    function nasce(f) { var t = 0, u, v; do { u = 14 + Math.random() * (N - 28); v = 22 + Math.random() * (N - 44); } while (cheio[(v | 0) * N + (u | 0)] && ++t < 30); f.u = u; f.v = v; f.id = 0; f.vida = 1.6 + Math.random() * 2.4; f.r = []; }
    resolve(3);
    return function (c, alfa, z) {   // anda e desenha: rastro que afina e some na cauda
      if (!T) return; var o_ = 0, larg = 2 * Math.tan(.25) / c.H * 2.1;
      function poe6(x, y, al) { T[o_++] = x; T[o_++] = y; T[o_++] = z; T[o_++] = al; }
      fios.forEach(function (f) {
        var k = (f.v | 0) * N + (f.u | 0), u = U[k], v = V[k], m = Math.hypot(u, v);
        f.id += c.dt;
        if (f.id > f.vida || f.u < 2 || f.u > N - 3 || f.v < 2 || f.v > N - 3 || cheio[k] || m < .06) { nasce(f); return; }
        var passo = c.dt * 13 * Math.min(1.8, m) / m; f.u += u * passo; f.v += v * passo;
        var q = mundo(f.u, f.v); f.r.push(q); if (f.r.length > 26) f.r.shift();
        var L = f.r.length, a = alfa * Math.min(1, f.id * 2.5, (f.vida - f.id) * 2.5);
        if (L < 3) return;
        var w = c.M[3] * q[0] + c.M[7] * q[1] + c.M[11] * z + c.M[15], r = w * larg, ant = null;
        for (var i = 0; i < L; i++) {
          var p = f.r[i], o = f.r[Math.max(0, i - 1)], s = f.r[Math.min(L - 1, i + 1)], ex = s[0] - o[0], ey = s[1] - o[1], l = Math.hypot(ex, ey) || 1, t = i / (L - 1), h = r * (.35 + .65 * t);
          var at = [p[0] - ey / l * h, p[1] + ex / l * h, p[0] + ey / l * h, p[1] - ex / l * h, a * t];
          if (ant) { poe6(ant[0], ant[1], ant[4]); poe6(ant[2], ant[3], ant[4]); poe6(at[2], at[3], at[4]); poe6(ant[0], ant[1], ant[4]); poe6(at[2], at[3], at[4]); poe6(at[0], at[1], at[4]); }
          ant = at;
        }
      });
      c.forma(T.subarray(0, o_), [.13, .32, .47], 1);
    };
  }
  function bola(c, p, px, cor, alfa) {   // disco de frente para a câmera
    var k = (c.M[3] * p[0] + c.M[7] * p[1] + c.M[11] * p[2] + c.M[15]) * 2 * Math.tan(.25) / c.H * px, ca = Math.cos(c.az), sa = Math.sin(c.az), se = Math.sin(c.el), ce = Math.cos(c.el), V = [], i;
    function q(a) { var x = Math.cos(a) * k, y = Math.sin(a) * k; V.push(p[0] - sa * x - se * ca * y, p[1] + ca * x - se * sa * y, p[2] + ce * y, 1); }
    for (i = 0; i < 32; i++) { V.push(p[0], p[1], p[2], 1); q(i / 32 * 6.28319); q((i + 1) / 32 * 6.28319); }
    c.forma(V, cor, alfa);
  }

  function roda(cx, cy, r, a, z) { return [0, 1, 2, 3, 4].map(function (i) { var t = a + i * Math.PI / 2 + Math.PI / 4; return [cx + Math.cos(t) * r * Math.SQRT2, cy + Math.sin(t) * r * Math.SQRT2, z]; }); }
  function fecha(P, z) { return P.concat([P[0]]).map(function (p) { return [p[0], p[1], z]; }); }
  function linha(c, P, px, cor, alfa, ate) { var A = window.Maquete.mede(P), L = A[A.length - 1]; c.forma(c.fita(c.M, P, A, 0, L * (ate == null ? 1 : ate), px), cor || c.cor.terra, alfa == null ? 1 : alfa); }
  function folha(c, P, z, cor, alfa) { var T = c.triangula(P), V = []; T.t.forEach(function (j) { V.push(P[j][0], P[j][1], z, 1); }); c.forma(V, cor, alfa); }

  function passoQuadra(k, cab) {
    var lote = cab.lote, pe = cab.pe || { P: lote, h: 10 };
    var cx = 0, cy = 0; lote.forEach(function (p) { cx += p[0] / lote.length; cy += p[1] / lote.length; });
    var L = [cx, cy, pe.h], caixa = function (r, z) { return [[cx - r, cy, 0], [cx + r, cy, 0], [cx, cy - r, 0], [cx, cy + r, 0], [cx, cy, z || 0]]; };
    var p = { k: k, acende: 0 };
    function marca(c, a) { folha(c, lote, pe.h + 1, c.cor.terra, .92 * a); linha(c, fecha(lote, pe.h + 1.2), 2.5, c.cor.tinta, a); c.etiqueta("lote", "O lote", true); c.poe(c.M, "lote", L, a); }
    if (k === "a-ficha") { p.pontos = caixa(85, 30); p.quadro = function (c, f) { marca(c, f); linha(c, fecha(lote, 2), 4); }; }
    if (k === "baixar-cad") { p.pontos = caixa(190); p.quadro = function (c, f) {
      var a = c.t / 9000, Q = roda(cx, cy, 130, a, 9); folha(c, Q.slice(0, 4), 8, c.cor.terra, .09 * f); linha(c, Q, 3.5, null, 1, Math.min(1, c.passado / 1400)); marca(c, f);
      c.etiqueta("raio", "O recorte que você leva"); c.poe(c.M, "raio", Q[1], f);
    }; }
    if (k === "potencial") { p.pontos = caixa(70, 150); p.quadro = function (c, f) {
      for (var i = 1; i <= 5; i++) { var s = Math.max(0, Math.min(1, (c.passado - i * 260) / 500)); if (!s) continue; var z = pe.h + i * 22 - (1 - s) * 12;
        folha(c, lote, z, c.cor.papel, .9 * s * f); folha(c, lote, z, c.cor.terra, (.14 + i * .09) * s * f); linha(c, fecha(lote, z), 2, null, s * f); }
      marca(c, f * .9); c.etiqueta("ca", "Ilustração, não é o CA deste lote"); c.poe(c.M, "ca", [cx, cy, pe.h + 116], c.passado > 1500 ? f : 0);
    }; }
    if (k === "estudos") {
      var R = 105, Z = pe.h * .5, sopro = null;
      var noCeu = function (d, m) { var v = sol(d.mes, d.d, m); return [cx + v[0] * R, cy + v[1] * R, Z + Math.max(0, v[2]) * R]; };
      var arco = function (d) { var P = [], i; for (i = 0; i <= 60; i++) P.push(noCeu(d, d.a + (d.b - d.a) * i / 60)); return P; };
      var A1 = arco(hoje), A2 = arco(junho);
      p.pontos = caixa(100).concat(A1.filter(function (_, i) { return i % 10 === 0; }));
      /* um dia inteiro em 13 s, começando de manhã; nas pontas a sombra apaga antes de voltar ao nascer */
      p.sol = function (passado) {
        var u = (passado / 13000 + .14) % 1, m = hoje.a + (hoje.b - hoje.a) * (.02 + .96 * u), v = sol(hoje.mes, hoje.d, m);
        var z = Math.max(.14, v[2]), h = Math.hypot(v[0], v[1]) || 1, e = Math.sqrt(1 - z * z) / h;   // sol rasante não vira sombra infinita
        return { v: [v[0] * e, v[1] * e, z], real: v, m: m, forca: Math.max(0, Math.min(1, u * 14, (1 - u) * 14)) };
      };
      p.quadro = function (c, f) {
        var s = c.sol, amarelo = document.documentElement.dataset.tema === "escuro" ? [.55, .3, .02] : [.89, .57, .1];   // no escuro o canvas é invertido: tom fechado vira sol aceso
        c.forma(c.fita(c.M, fecha(lote, 2), window.Maquete.mede(fecha(lote, 2)), 0, window.Maquete.mede(fecha(lote, 2))[lote.length], 3), c.cor.terra, f);
        if (!sopro && vento && cab.predios) sopro = ar(cab.predios, cx, cy, vento.graus, c.peq ? 130 : 300);
        var fv = Math.max(0, Math.min(1, (c.passado - 2600) / 1200));   // primeiro o sol, depois o vento
        if (sopro && fv) sopro(c, fv * f * .95, 5.5);
        marca(c, f * .85);
        c.gl.disable(c.gl.DEPTH_TEST);
        var i, P; for (i = 0; i < 60; i += 2) linha(c, [A2[i], A2[i + 1]], 1.6, c.cor.tinta, .4 * f);
        linha(c, A1, 6, c.cor.papel, .9 * f, Math.min(1, c.passado / 900)); linha(c, A1, 2.8, amarelo, f, Math.min(1, c.passado / 900));
        for (i = Math.ceil(hoje.a / 180) * 180; i < hoje.b; i += 180) { P = noCeu(hoje, i); bola(c, P, 4.5, c.cor.papel, f); bola(c, P, 2.8, amarelo, f); }
        if (s) {
          P = [cx + s.real[0] * R, cy + s.real[1] * R, Z + Math.max(0, s.real[2]) * R]; var v = s.forca * f;
          linha(c, [P, [cx, cy, pe.h]], 1.4, amarelo, .75 * v);
          bola(c, P, 34, amarelo, .14 * v); bola(c, P, 23, amarelo, .24 * v); bola(c, P, 15, c.cor.papel, v); bola(c, P, 12, amarelo, v);
          c.etiqueta("hora", hora(s.m)); c.poe(c.M, "hora", P, v);
        }
        if (!c.peq) { c.etiqueta("jun", "Sol em junho"); c.poe(c.M, "jun", A2[44], .9 * f); }
        if (sopro && fv) { var g = vento.graus * RAD; c.etiqueta("v", "Vento de " + vento.nome + " · " + vento.pct + (c.peq ? "%" : "% das horas")); c.poe(c.M, "v", [cx + Math.sin(g) * (c.peq ? 40 : 110), cy + Math.cos(g) * (c.peq ? 40 : 110) - (c.peq ? 95 : 25), 8], fv * f); }
      };
    }
    if (k === "por-perto") {
      var alvo = cab.lugares.slice(0, 2); p.acende = 1; p.pontos = [L].concat(alvo.map(function (l) { return [l.x, l.y, 0]; }), caixa(60));
      p.quadro = function (c, f) {
        var V = [], praca = cab.lugares[1]; if (praca.chao) folha(c, praca.chao, .8, c.cor.terra, .85 * f);
        alvo.forEach(function (l, i) { var P = [], n = 36, j, d = Math.hypot(l.x - cx, l.y - cy); for (j = 0; j <= n; j++) P.push([cx + (l.x - cx) * j / n, cy + (l.y - cy) * j / n, pe.h + ((l.alt || 1) - pe.h) * j / n + Math.sin(Math.PI * j / n) * (14 + d * .1)]);
          var A = window.Maquete.mede(P), T = A[A.length - 1], ate = T * Math.max(0, Math.min(1, (c.passado - 300 - i * 500) / 1100)), passo = c.d * .012; for (j = 0; (j + .55) * passo < ate; j++) V = V.concat(c.fita(c.M, P, A, j * passo, (j + .55) * passo, 3.2));
          c.etiqueta("p" + i, l.t + " · " + l.min + " min"); c.poe(c.M, "p" + i, [l.x, l.y, l.alt || 0], c.passado > 900 ? f : 0); });
        c.forma(V, c.cor.terra, f); marca(c, f);
      };
    }
    return p;
  }

  function passoCidade(k, cab) {
    var p = { k: k, acende: 0 }, LOTE = [1, 3, 14];
    function denso(P) { var S = [[P[0][0], P[0][1], 14]], i, j; for (i = 1; i < P.length; i++) { var a = P[i - 1], b = P[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 60)); for (j = 1; j <= n; j++) S.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, 14]); } return S; }
    function marca(c, f) { var q = c.chao(LOTE); c.forma(c.disco(c.M, q, 10), c.cor.papel, f); c.forma(c.disco(c.M, q, 7), c.cor.terra, f); c.etiqueta("lote", "O lote", true); c.poe(c.M, "lote", q, f); }
    if (k === "transporte") {
      var D = cab.destinos.slice(0, 2), R = []; D.forEach(function (d) { d.seg.forEach(function (s) { R.push({ d: d, P: denso(window.Maquete.suaviza(s, 60, 2)) }); }); });   // denso: altura 14, o relevo entra na placa de vídeo
      p.pontos = [LOTE].concat(D.map(function (d) { return [d.p[0], d.p[1], 0]; }));
      p.quadro = function (c, f) {
        c.gl.disable(c.gl.DEPTH_TEST);
        R.forEach(function (r) { var u = Math.min(1, Math.max(0, (c.passado - 500) / 1800)); c.risco(r.P, 8, c.cor.papel, f, u); c.risco(r.P, 4.5, c.cor.terra, f, u);
          if (u >= 1) { var q = c.chao(r.P[Math.floor(((c.t / 5200) % 1) * (r.P.length - 1))]); c.forma(c.disco(c.M, q, 6.5), c.cor.tinta, f); c.forma(c.disco(c.M, q, 4), c.cor.papel, f); } });
        D.forEach(function (d, i) { var q = c.chao([d.p[0], d.p[1], 14]); c.forma(c.disco(c.M, q, 6), c.cor.terra, f); c.etiqueta("d" + i, d.n + " · " + d.min + " min"); c.poe(c.M, "d" + i, q, c.passado > 1800 ? f : 0); });
        marca(c, f);
      };
    }
    if (k === "mercado") {
      p.pontos = [[-2600, -2200, 0], [2900, -2200, 0], [-2600, 2000, 0], [2900, 2000, 0]];
      p.quadro = function (c, f) {
        if (!mercado) return; c.gl.disable(c.gl.DEPTH_TEST);
        mercado.bairros.forEach(function (b) { b.a.forEach(function (anel) {
          if (b.n === mercado.meu) c.mancha(anel, 16, c.cor.terra, .62 * f);
          c.risco(anel.z || (anel.z = anel.map(function (q) { return [q[0], q[1], 16]; })), 1.6, c.cor.tinta, .55 * f); }); });
        c.etiqueta("lote", "Floresta", true); c.poe(c.M, "lote", c.chao(LOTE), f);
      };
    }
    if (k === "encontrar") {   // as 9 regionais de verdade; a Centro-Sul acesa, com o número do quadro "Explorar a cidade"
      p.pontos = [[-12500, -9000, 0], [3500, -9000, 0], [-12500, 14000, 0], [3500, 14000, 0]];
      var ajusta = function () { p.ok = 1; var xs = [], ys = []; regionais.forEach(function (r) { r.aneis.forEach(function (a) { a.forEach(function (q) { xs.push(q[0]); ys.push(q[1]); }); }); }); var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys); p.pontos = [[x0, y0, 0], [x1, y0, 0], [x0, y1, 0], [x1, y1, 0]]; };
      if (regionais) ajusta();   // já chegou: a câmera voa direto para o enquadramento certo
      p.quadro = function (c, f) {
        if (!regionais) return; if (!p.ok) { ajusta(); c.reenquadra(); return; }
        c.gl.disable(c.gl.DEPTH_TEST);
        regionais.forEach(function (r) { var cs = r.nome === "CENTRO-SUL"; r.aneis.forEach(function (a) {
          if (cs) c.mancha(a, 40, c.cor.terra, .75 * f);
          c.risco(a.z || (a.z = fecha(a, 40)), 1.8, c.cor.tinta, .7 * f, Math.min(1, c.passado / 1400));
          if (cs && a.length > 20) { var mx = 0, my = 0; a.forEach(function (q) { mx += q[0] / a.length; my += q[1] / a.length; }); c.etiqueta("cs", "Centro-Sul 23%", true); c.poe(c.M, "cs", c.chao([mx, my, 40]), f); }
        }); });
      };
    }
    return p;
  }

  function figura(raiz, cidade, chaves) {
    var f = document.createElement("figure"); f.className = "arte maq hcena" + (cidade ? " fora" : "");
    f.innerHTML = '<div class="arte-cena"><canvas role="img" aria-label="' + (cidade ? "Maquete de Belo Horizonte em volta do lote de exemplo" : "Maquete do quarteirão de um lote da Floresta, com prédios e ruas reais") + '"></canvas><div class="arte-info"><b class="arte-num"></b><span class="arte-rotulo"></span></div></div>' +
      '<div class="arte-abas">' + chaves.map(function () { return '<button type="button" tabindex="-1"></button>'; }).join("") + "</div>";
    if (cidade) f.style.display = "none";
    raiz.appendChild(f); return f;
  }

  window.HeroCenas = function (raiz, op) {
    var base = "/static/home/", atual = "a-ficha", figs = {}, pronta = {}, some = 0, espera = 0;
    function cena(cidade) {
      var nome = cidade ? "c" : "q"; if (figs[nome]) return figs[nome];
      var chaves = cidade ? CIDADE : QUADRA, f = figs[nome] = figura(raiz, cidade, chaves), passos = [], entrou = 0, ultimo = null, sai = null;
      var cfg = {
        url: bin(cidade ? "t3d" : "p3d", cidade ? "cidade3d.bin" : "perto3d.bin"), cidade: cidade, az: cidade ? -1.22 : -Math.PI / 2 - .42, el: cidade ? .9 : .7, perto: cidade ? 900 : 170, raio: cidade ? .85 : .9, viagem: 1700, dura: 1e12,
        livre: function (p, W, H) { return op.livre(W, H, p.k); },
        passos: function (cab) {
          passos = chaves.map(function (k) { return (cidade ? passoCidade : passoQuadra)(k, cab); });
          setTimeout(function () { var i = chaves.indexOf(atual); if (i > 0) f.querySelectorAll(".arte-abas button")[i].click(); }, 0);
          return passos;
        },
        troca: function () {},
        quadro: function (c, p) {
          if (f.recomeca) { f.recomeca = false; ultimo = null; }
          if (p !== ultimo) { sai = ultimo; ultimo = p; entrou = c.t; }
          var s = c.passado, n = c.t - entrou;
          if (sai) {   // o desenho anterior se apaga em vez de sumir de um quadro para o outro
            if (n < 300) { c.passado = 1e5; var sol_ = c.sol; c.sol = null; sai.quadro(c, 1 - n / 300); c.sol = sol_; c.gl.enable(c.gl.DEPTH_TEST); }
            else { sai = null; [].forEach.call(f.querySelectorAll(".maq-etq"), function (e) { e.style.opacity = 0; }); }
          }
          c.passado = n; p.quadro(c, Math.min(1, n / 500)); c.passado = s; }
      };
      if (cidade) { cfg.massa = function (d) { return Math.min(1, Math.max(0, (d - 5000) / 7000)); }; cfg.relevo = function (d) { return Math.min(3.4, Math.max(1, .4 + d / 5500)); }; cfg.zs = function (d) { return Math.min(3, Math.max(1, .5 + d / 6000)); };
        if (!mercado) fetch(base + "mercado.json").then(function (r) { return r.json(); }).then(function (j) { mercado = j; }).catch(function () {});
        if (!regionais) fetch("/static/onde-regionais.json").then(function (r) { return r.json(); }).then(function (j) {   // graus para metros a partir do lote de exemplo (mesma origem da maquete)
          var LAT = -19.912598, LON = -43.925304, KX = 111320 * Math.cos(LAT * Math.PI / 180), KY = 110540;
          regionais = j.regionais.map(function (r) { return { nome: r.nome, aneis: r.aneis.map(function (a) { return a.filter(function (_, i) { return i % 3 === 0; }).map(function (q) { return [(q[0] - LON) * KX, (q[1] - LAT) * KY]; }); }) }; });
        }).catch(function () {}); }
      f.maq = window.Maquete(f, cfg);
      return f;
    }
    /* a cena antiga só sai depois que a nova desenhou (a cidade ainda está baixando na primeira vez): nunca fica em branco */
    function troca(f, outra) {
      clearTimeout(espera); clearTimeout(some);
      if (!f.classList.contains("maq-pronta") && !f.classList.contains("maq-sem") && outra && !outra.classList.contains("fora")) { f.classList.add("fora"); espera = setTimeout(function () { troca(f, outra); }, 100); return; }
      f.classList.remove("fora");
      if (outra) { outra.classList.add("fora"); some = setTimeout(function () { if (outra.classList.contains("fora")) outra.style.display = "none"; }, 650); }
    }
    function vai(k) {
      if (!TXT[k]) return;
      if (k === "estudos") pedeVento();
      var cidade = CIDADE.indexOf(k) >= 0, f = cena(cidade), outra = figs[cidade ? "q" : "c"];
      atual = k; f.style.display = ""; f.style.visibility = ""; if (f.maq) f.maq.acorda(); void f.offsetWidth; troca(f, outra);
      var b = f.querySelectorAll(".arte-abas button")[(cidade ? CIDADE : QUADRA).indexOf(k)]; b.click();
      var n = raiz.parentNode.querySelector(".hnum");
      if (n) { n.classList.add("troca"); setTimeout(function () { var t = TXT[atual]; n.innerHTML = "<b></b><span></span>" + (t[2] ? "<small></small>" : ""); n.querySelector("b").textContent = t[0]; n.querySelector("span").textContent = t[1]; if (t[2]) n.querySelector("small").textContent = t[2]; n.classList.remove("troca"); }, 260); }
      if (op.aoMostrar) op.aoMostrar(k);
    }
    /* a cidade é montada no primeiro momento de folga, escondida, e só então esperar ser chamada */
    function aquece() {
      if (figs.c) return;
      var f = cena(true); if (!f.maq) return;
      f.classList.add("fora"); f.style.visibility = "hidden"; f.style.display = ""; f.maq.aquece();
      (function pronta() { if (f.style.visibility !== "hidden") return; if (f.classList.contains("maq-pronta") || f.classList.contains("maq-sem")) f.style.display = "none"; else setTimeout(pronta, 200); })();
    }
    return { vai: vai, aquece: aquece, k: function () { return atual; } };
  };

  /* assuntos: passar o mouse mostra no 3D; clicar rola suave até o quadro que explica. Sozinho, troca a cada 5,5 s. */
  /* rolagem animada por quadro: a rolagem "smooth" do navegador vira salto quando o sistema está com animações desligadas */
  var rolando = 0;
  function solta() { cancelAnimationFrame(rolando); rolando = 0; }
  ["wheel", "touchstart", "keydown"].forEach(function (e) { window.addEventListener(e, solta, { passive: true }); });
  function rola(destino, chegou) {
    solta(); var de = window.scrollY, t0 = performance.now(), dura = Math.min(1100, 450 + Math.abs(destino() - de) * .12);
    (function passo(t) {
      var k = Math.max(0, Math.min(1, (t - t0) / dura)), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      window.scrollTo({ top: de + (destino() - de) * e, behavior: "instant" });   // o destino é relido: imagens que carregam no caminho mudam a altura
      if (k < 1) rolando = requestAnimationFrame(passo); else { rolando = 0; if (chegou) chegou(); }
    })(t0);
  }
  var pilula = null;
  function volta(hero) {
    if (pilula) return pilula;
    var b = pilula = document.createElement("button"); b.type = "button"; b.className = "h-volta"; b.textContent = "\u2191 Voltar ao topo"; document.body.appendChild(b);
    b.addEventListener("click", function () { b.classList.remove("em"); rola(function () { return 0; }); });
    window.addEventListener("scroll", function () { if (window.scrollY < hero.offsetHeight * .6) b.classList.remove("em"); }, { passive: true });
    return b;
  }

  window.HeroAssuntos = function (hero, cenas, links, semGiro, semRolar) {
    var parado = 0, ficou = 0, visivel = true, ordem = links.map(function (a) { return a.dataset.k; });
    links.forEach(function (a) {
      function mostra() { parado = Date.now() + 9000; if (cenas.k() !== a.dataset.k) cenas.vai(a.dataset.k); }
      a.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") mostra(); });
      a.addEventListener("focus", mostra);
      a.addEventListener("click", function (e) {
        var alvo = document.getElementById(a.dataset.k); if (!alvo) return;
        e.preventDefault(); mostra();
        if (semRolar && semRolar()) { parado = Date.now() + 30000; return; }   // celular: o toque só mostra no 3D
        vaiAte(a.dataset.k);
      });
    });
    function vaiAte(k) {
      var alvo = document.getElementById(k); if (!alvo) return;
      var nav = document.querySelector("nav"), fixa = nav && /fixed|sticky/.test(getComputedStyle(nav.closest("header") || nav).position + getComputedStyle(nav).position), b = volta(hero);
      b.classList.remove("em");
      rola(function () { return Math.min(document.documentElement.scrollHeight - window.innerHeight, alvo.getBoundingClientRect().top + window.scrollY - (fixa ? nav.offsetHeight : 0)); }, function () { b.classList.add("em"); });
    }
    /* os dados da cidade já ficam no cache: a primeira troca para Transporte não espera o download */
    setTimeout(function () { [bin("t3d", "cidade3d.bin"), "/static/home/mercado.json", "/static/onde-regionais.json", "/static/vento_bh.json"].forEach(function (u) { fetch(u).catch(function () {}); }); }, 2500);
    new IntersectionObserver(function (e) { visivel = e[e.length - 1].isIntersecting; }, { threshold: .2 }).observe(hero);
    var ocioso = window.requestIdleCallback || function (f) { setTimeout(f, 200); };
    setTimeout(function () { ocioso(function () { pedeVento(); cenas.aquece(); }, { timeout: 2000 }); }, 2800);
    var api = { vaiAte: vaiAte, segura: function () { parado = Date.now() + 30000; } };
    if (semGiro) return api;   // quem chama escolhe a cena (4: rolagem; 5: antes e agora)
    cenas.vai(ordem[0]);
    setInterval(function () { if (!visivel || document.hidden || Date.now() < parado) return; if (cenas.k() === "estudos" && ++ficou < 2) return;   // o estudo fica o dobro: dá tempo do dia passar e do vento entrar
      ficou = 0; cenas.vai(ordem[(ordem.indexOf(cenas.k()) + 1) % ordem.length]); }, 5500);
    return api;
  };
})();
