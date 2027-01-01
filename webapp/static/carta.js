/* Prancha de apresentação dos PNG dos estudos (sol, carta solar, vento, viabilidade): um só leiaute, sempre claro.
   Quem chama entrega o desenho, os números e os textos de fonte e ressalva, que entram como vieram. */
(function () {
  "use strict";
  var COR = { papel: "#F2EDE0", vivo: "#FBF8F0", tinta: "#14202C", tinta2: "#4A5662", terra: "#B0402C", linha: "#CFC6B0" };
  var SERIF = "Fraunces, Georgia, serif", SANS = "Archivo, Arial, sans-serif", MONO = '"IBM Plex Mono", Consolas, monospace';
  var logo = null;
  function carregarLogo() {
    return logo || (logo = new Promise(function (ok) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = "/static/favicon.svg"; }));
  }
  function fontes() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all(['700 40px Fraunces', '400 40px Archivo', '600 40px Archivo', '500 40px "IBM Plex Mono"'].map(function (f) { return document.fonts.load(f).catch(function () {}); }));
  }
  function linhas(g, texto, larg) {
    var out = [], l = "";
    String(texto).split(/\s+/).forEach(function (p) {
      var t = l ? l + " " + p : p;
      if (l && g.measureText(t).width > larg) { out.push(l); l = p; } else l = t;
    });
    if (l) out.push(l);
    return out;
  }
  function paragrafo(g, texto, x, y, larg, alto) { var l = linhas(g, texto, larg); l.forEach(function (t, i) { g.fillText(t, x, y + i * alto); }); return l.length * alto; }
  function espacado(g, t, x, y, e) { if ("letterSpacing" in g) g.letterSpacing = e + "px"; g.fillText(t, x, y); if ("letterSpacing" in g) g.letterSpacing = "0px"; }
  function norte(g, x, y, r, nx, ny) {   // (nx, ny): rumo do norte na tela
    var n = Math.hypot(nx, ny) || 1; nx /= n; ny /= n;
    g.save(); g.fillStyle = "rgba(242,237,224,.94)"; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.strokeStyle = COR.tinta; g.lineWidth = r * 0.03; g.stroke();
    function p(a, b) { return [x + nx * a * r - ny * b * r, y + ny * a * r + nx * b * r]; }
    function tri(a, b, c, cor) { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.closePath(); g.fillStyle = cor; g.fill(); }
    tri(p(0.44, 0), p(-0.08, 0.2), p(-0.08, -0.2), COR.terra); tri(p(-0.6, 0), p(-0.08, 0.2), p(-0.08, -0.2), COR.tinta2);
    g.fillStyle = COR.tinta; g.font = "700 " + Math.round(r * 0.36) + "px " + SERIF; g.textAlign = "center"; g.textBaseline = "middle";
    var q = p(0.68, 0); g.fillText("N", q[0], q[1]); g.restore();
  }
  /* o: { largura, estudo, sub, dataRotulo, data, numeros: [[valor, rótulo]], alto, miolo(g, x, y, larg, k), legenda(g, x, y, larg, k) -> altura,
     fontes: [texto], aviso } */
  function montar(o) {
    return Promise.all([carregarLogo(), fontes()]).then(function (r) {
      var W = o.largura || 2400, k = Math.max(1, W / 2400), M = 100 * k, L = W - 2 * M;
      var mapa = document.getElementById("mapa-lote"), end = (mapa && mapa.getAttribute("data-endereco")) || "Lote consultado em Belo Horizonte";
      var rasc = document.createElement("canvas").getContext("2d");
      function F(peso, px, fam) { return peso + " " + Math.round(px * k) + "px " + fam; }
      function px(v) { return v * k; }
      rasc.font = F(700, 78, SERIF);
      var titulo = linhas(rasc, end, L * 0.66).slice(0, 2);
      var topo = px(230), hTit = px(130) + titulo.length * px(88) + (o.sub ? px(52) : 0);
      var nums = (o.numeros || []).filter(function (n) { return n && n[0]; }), hNum = nums.length ? px(230) : px(20);
      var hLeg = o.legenda ? px(130) : px(30);
      rasc.font = F(400, 27, SANS);
      var nF = (o.fontes || []).reduce(function (s, t) { return s + linhas(rasc, t, L).length; }, 0);
      rasc.font = F(600, 30, SANS);
      var nA = linhas(rasc, o.aviso, L - px(40)).length;
      var hPe = px(100) + nF * px(40) + px(30) + nA * px(44) + px(70);
      var c = document.createElement("canvas"); c.width = W; c.height = Math.round(topo + hTit + hNum + o.alto + hLeg + hPe);
      var g = c.getContext("2d");
      g.fillStyle = COR.papel; g.fillRect(0, 0, c.width, c.height);
      g.strokeStyle = COR.tinta; g.lineWidth = px(3); g.strokeRect(px(36), px(36), c.width - px(72), c.height - px(72));
      /* marca */
      var x = M, yM = px(134);
      if (r[0]) { g.drawImage(r[0], x, yM - px(44), px(88), px(88)); x += px(114); }
      g.textBaseline = "middle"; g.fillStyle = COR.tinta; g.font = F(700, 62, SERIF); g.fillText("Gabarito", x, yM);
      x += g.measureText("Gabarito").width + px(22);
      g.font = F(500, 26, MONO); var wb = g.measureText("BH").width + px(30);
      g.fillStyle = COR.terra; g.fillRect(x, yM - px(20), wb, px(42)); g.fillStyle = COR.papel; g.fillText("BH", x + px(15), yM + px(2));
      g.textAlign = "right"; g.fillStyle = COR.tinta2; g.font = F(500, 28, MONO); g.fillText("gabaritoarq.com.br", W - M, yM); g.textAlign = "left";
      g.fillStyle = COR.tinta; g.fillRect(M, topo - px(20), L, px(4));
      /* título, endereço e data */
      var y = topo + px(50);
      g.fillStyle = COR.terra; g.font = F(600, 30, MONO); espacado(g, String(o.estudo).toUpperCase(), M, y, px(4));
      g.textAlign = "right"; g.fillStyle = COR.tinta2; g.font = F(500, 26, MONO); g.fillText(String(o.dataRotulo || "Data").toUpperCase(), W - M, y);
      g.fillStyle = COR.tinta; g.font = F(700, 52, SERIF); g.fillText(o.data || "", W - M, y + px(72), L * 0.32); g.textAlign = "left";
      g.font = F(700, 78, SERIF);
      titulo.forEach(function (t, i) { g.fillText(t, M, y + px(80) + i * px(88), L * 0.66); });
      if (o.sub) { g.font = F(400, 32, SANS); g.fillStyle = COR.tinta2; g.fillText(o.sub, M, y + px(80) + titulo.length * px(88), L); }
      y = topo + hTit;
      /* números grandes */
      if (nums.length) {
        g.fillStyle = COR.linha; g.fillRect(M, y, L, px(2)); g.fillRect(M, y + px(186), L, px(2));
        var wn = L / nums.length;
        nums.forEach(function (n, i) {
          var xn = M + i * wn + (i ? px(40) : 0);
          if (i) { g.fillStyle = COR.linha; g.fillRect(M + i * wn, y + px(24), px(2), px(140)); }
          g.fillStyle = COR.tinta; g.font = F(700, 86, SERIF); g.fillText(n[0], xn, y + px(78), wn - px(60));
          g.fillStyle = COR.tinta2; g.font = F(400, 28, SANS); g.fillText(n[1], xn, y + px(148), wn - px(60));
        });
      }
      y += hNum;
      g.save(); o.miolo(g, M, y, L, k); g.restore();
      y += o.alto;
      if (o.legenda) { g.save(); g.textBaseline = "middle"; o.legenda(g, M, y + px(66), L, k); g.restore(); }
      y += hLeg;
      /* pé: fontes e ressalva, sem cortar nada */
      g.textBaseline = "middle"; g.textAlign = "left";
      g.fillStyle = COR.tinta; g.fillRect(M, y, L, px(3));
      y += px(48); g.fillStyle = COR.terra; g.font = F(600, 24, MONO); espacado(g, "FONTES", M, y, px(4));
      y += px(52); g.fillStyle = COR.tinta2; g.font = F(400, 27, SANS);
      (o.fontes || []).forEach(function (t) { y += paragrafo(g, t, M, y, L, px(40)); });
      y += px(36); g.fillStyle = COR.terra; g.fillRect(M, y - px(22), px(8), nA * px(44));
      g.fillStyle = COR.tinta; g.font = F(600, 30, SANS); paragrafo(g, o.aviso, M + px(40), y, L - px(40), px(44));
      return c;
    });
  }
  /* amostras de legenda em linha: [cor ou função de desenho, texto] */
  function chaves(g, x, y, itens, k) {
    g.font = "400 " + Math.round(30 * k) + "px " + SANS; g.textBaseline = "middle"; g.textAlign = "left";
    itens.forEach(function (it) {
      if (typeof it[0] === "function") it[0](g, x, y, 60 * k, k); else { g.fillStyle = it[0]; g.fillRect(x, y - 16 * k, 60 * k, 32 * k); g.strokeStyle = COR.tinta; g.lineWidth = 1.5 * k; g.strokeRect(x, y - 16 * k, 60 * k, 32 * k); }
      g.fillStyle = COR.tinta; g.fillText(it[1], x + 76 * k, y);
      x += 76 * k + g.measureText(it[1]).width + 60 * k;
    });
    return x;
  }
  function hoje() { return new Date().toLocaleDateString("pt-BR"); }
  window.GabaritoPrancha = { montar: montar, norte: norte, chaves: chaves, paragrafo: paragrafo, linhas: linhas, hoje: hoje, COR: COR, SERIF: SERIF, SANS: SANS, MONO: MONO };
})();

/* Carta solar do lote (projeção estereográfica) com a máscara dos vizinhos e as horas de sol direto.
   Entra dentro do painel do estudo de sol; usa o lote e os prédios que o estudo já montou (window.GabaritoBlocos:
   x = leste, y = norte, metros; h = altura acima do chão do lote). Relevo entre o ponto e o vizinho não entra na carta. */
(function () {
  "use strict";
  var RAD = Math.PI / 180, R = 150;
  var mapa = document.getElementById("mapa-lote"), ficha = document.querySelector(".ficha");
  if (!mapa || !ficha) return;
  var LAT = (+mapa.getAttribute("data-lat") || -19.92) * RAD;
  /* declinação do sol, do inverno ao verão */
  var CURVAS = [["21 jun", 23.45], ["mai · jul", 20], ["abr · ago", 11.6], ["mar · set", 0], ["fev · out", -11.6], ["jan · nov", -20], ["21 dez", -23.45]];
  var MESES = [["21 jun", 23.45], ["21 mar e set", 0], ["21 dez", -23.45]];

  /* decl em graus, t = hora solar. Devolve [azimute a partir do norte, altura], em radianos */
  function sol(decl, t) {
    var d = decl * RAD, H = (t - 12) * 15 * RAD;
    var leste = -Math.cos(d) * Math.sin(H), norte = Math.cos(LAT) * Math.sin(d) - Math.sin(LAT) * Math.cos(d) * Math.cos(H);
    var cima = Math.sin(LAT) * Math.sin(d) + Math.cos(LAT) * Math.cos(d) * Math.cos(H);
    return [Math.atan2(leste, norte), Math.asin(Math.max(-1, Math.min(1, cima)))];
  }
  function proj(az, alt) { var r = R * Math.tan((Math.PI / 2 - alt) / 2); return (r * Math.sin(az)).toFixed(1) + " " + (-r * Math.cos(az)).toFixed(1); }

  function area(a) { var s = 0; a.forEach(function (p, i) { var q = a[(i + 1) % a.length]; s += p[0] * q[1] - q[0] * p[1]; }); return s / 2; }
  function meio(a) { var x = 0, y = 0; a.forEach(function (p) { x += p[0] / a.length; y += p[1] / a.length; }); return [x, y]; }
  /* centro do lote e, para cada rumo, o meio da maior divisa voltada para lá */
  function pontos(lote) {
    var c = meio(lote), h = area(lote) > 0 ? 1 : -1, l = [{ nome: "Centro do lote", p: c, n: null }], nomes = ["Norte", "Leste", "Sul", "Oeste"], maior = [];
    lote.forEach(function (a, i) {
      var b = lote[(i + 1) % lote.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      if (L < 0.5) return;
      var n = [h * dy / L, -h * dx / L], k = Math.round(((Math.atan2(n[0], n[1]) / RAD + 360) % 360) / 90) % 4;
      if (!maior[k] || L > maior[k].L) maior[k] = { L: L, n: n, p: [(a[0] + b[0]) / 2 - n[0] * 0.3, (a[1] + b[1]) / 2 - n[1] * 0.3] };
    });
    maior.forEach(function (m, k) { if (m) l.push({ nome: "Fachada " + nomes[k] + " (" + Math.round(m.L) + " m)", p: m.p, n: m.n }); });
    return l;
  }
  /* Índice das paredes por rumo (1 grau por gaveta), feito uma vez por ponto e altura: cada raio do sol só testa as
     paredes que podem estar na frente dele, em vez de todas. O resultado é o mesmo (a gaveta guarda toda parede cujo
     arco visto do ponto passa por ela, com folga de uma gaveta de cada lado); só fica várias vezes mais rápido. */
  function indice(o, z, predios) {
    var G = [], k;
    for (k = 0; k < 360; k++) G.push([]);
    function por(e, a, b) {   // gavetas de a até b (graus, b >= a)
      for (var g = Math.floor(a) - 1; g <= Math.floor(b) + 1; g++) G[((g % 360) + 360) % 360].push(e);
    }
    predios.forEach(function (b) {
      if (b.h <= z) return;
      for (var i = 0; i < b.anel.length; i++) {
        var p = b.anel[i], q = b.anel[(i + 1) % b.anel.length];
        var e = { p: p, ex: q[0] - p[0], ey: q[1] - p[1], h: b.h };
        var px = p[0] - o[0], py = p[1] - o[1], qx = q[0] - o[0], qy = q[1] - o[1];
        if (Math.hypot(px, py) < 1e-6 || Math.hypot(qx, qy) < 1e-6) { por(e, 0, 359); continue; }
        var a1 = Math.atan2(px, py) / RAD, d = Math.atan2(qx, qy) / RAD - a1;
        d = ((d % 360) + 540) % 360 - 180;   // arco mais curto entre as duas pontas
        if (d >= 0) por(e, a1, a1 + d); else por(e, a1 + d, a1);
      }
    });
    return G;
  }
  /* altura do obstáculo mais alto visto de o, no azimute az */
  function tapa(o, z, az, G) {
    var dx = Math.sin(az), dy = Math.cos(az), max = 0, l = G[((Math.floor(az / RAD) % 360) + 360) % 360];
    for (var i = 0; i < l.length; i++) {
      var e = l[i], p = e.p, ex = e.ex, ey = e.ey, den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      var t = ((p[0] - o[0]) * ey - (p[1] - o[1]) * ex) / den, u = ((p[0] - o[0]) * dy - (p[1] - o[1]) * dx) / den;
      if (t > 0.05 && u >= 0 && u <= 1) max = Math.max(max, Math.atan((e.h - z) / t));
    }
    return max;
  }
  function mascara(P, z, predios) {
    var d = "";
    predios.forEach(function (b) {
      if (b.h <= z) return;
      b.anel.forEach(function (p, i) {
        var q = b.anel[(i + 1) % b.anel.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.max(1, Math.ceil(L / 2)), topo = [], base = [], j;
        for (j = 0; j <= k; j++) {
          var x = p[0] + (q[0] - p[0]) * j / k - P.p[0], y = p[1] + (q[1] - p[1]) * j / k - P.p[1], dist = Math.max(0.3, Math.hypot(x, y)), az = Math.atan2(x, y);
          topo.push(proj(az, Math.atan((b.h - z) / dist))); base.unshift(proj(az, 0));
        }
        d += "M" + topo.concat(base).join("L") + "Z";
      });
    });
    return d;
  }
  /* a metade do céu que fica atrás da fachada */
  function atras(n) {
    var a0 = Math.atan2(n[0], n[1]) + Math.PI / 2, l = [], i;
    for (i = 0; i <= 36; i++) l.push(proj(a0 + Math.PI * i / 36, 0));
    return "M" + l.join("L") + "Z";
  }
  /* A carta é a de prancheta: projeção estereográfica, norte em cima, leste à direita, quase toda em tinta. */
  function rz(alt) { return R * Math.tan((90 - alt) * RAD / 2); }
  function polar(az, r) { return [(r * Math.sin(az * RAD)).toFixed(1), (-r * Math.cos(az * RAD)).toFixed(1)]; }
  function texto(cls, xy, t, dy) { return '<text class="' + cls + '" x="' + xy[0] + '" y="' + (+xy[1] + (dy === undefined ? 3.4 : dy)).toFixed(1) + '">' + t + "</text>"; }
  function fixo() {
    var h = '<defs><pattern id="ct-hachura" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="ct-risco" x1="0" y1="0" x2="0" y2="5"/></pattern></defs>' +
      '<circle r="' + R + '" class="ct-ceu"/>', i, a;
    for (a = 10; a < 90; a += 10) h += '<circle r="' + rz(a).toFixed(1) + '" class="ct-anel"/>';
    for (i = 0; i < 360; i += 30) { var f = polar(i, R); h += '<line class="ct-anel" x1="0" y1="0" x2="' + f[0] + '" y2="' + f[1] + '"/>'; }
    return h;
  }
  /* coroa de azimutes (a partir do norte, no sentido do relógio), rumos e as alturas, escritas sobre o eixo sul, por onde o sol nunca passa baixo */
  function coroa() {
    var h = '<circle r="' + R + '" class="ct-borda"/><circle r="' + (R + 7) + '" class="ct-borda ct-fina"/>', i, a;
    for (i = 0; i < 360; i += 5) { var p = polar(i, R), q = polar(i, R + (i % 30 === 0 ? 7 : i % 10 === 0 ? 4.5 : 2.5)); h += '<line class="ct-tique" x1="' + p[0] + '" y1="' + p[1] + '" x2="' + q[0] + '" y2="' + q[1] + '"/>'; }
    for (i = 30; i < 360; i += 30) if (i % 90) h += texto("ct-azi", polar(i, R + 17), i + "°");
    ["N", "L", "S", "O"].forEach(function (r, k) { h += texto("ct-rumo", polar(k * 90, R + 19), r, 5); });
    for (a = 10; a <= 60; a += 10) h += texto("ct-grau", [0, rz(a).toFixed(1)], a + "°");
    return h;
  }
  function curvas() {
    var h = "", t, hora = "";
    CURVAS.forEach(function (c) {
      var l = [];
      for (t = 4; t <= 20; t += 0.1) { var s = sol(c[1], t); if (s[1] >= 0) l.push(proj(s[0], s[1])); }
      h += '<path class="ct-curva' + (c[1] === 0 || Math.abs(c[1]) > 23 ? " ct-marco" : "") + '" data-decl="' + c[1] + '" d="M' + l.join("L") + '"><title>' + c[0] + "</title></path>";
    });
    for (t = 6; t <= 18; t++) {
      var l = [], k, ponta = null;
      for (k = 0; k <= 48; k++) { var s = sol(-23.45 + 46.9 * k / 48, t); if (s[1] >= 0) { l.push(proj(s[0], s[1])); ponta = s; } }
      if (l.length < 2) continue;
      h += '<path class="ct-hora" d="M' + l.join("L") + '"/>';
      /* o número fica logo além da curva de junho, do lado norte; na borda, puxado para dentro */
      var xy = proj(ponta[0], Math.max(0, ponta[1])).split(" ").map(Number), ant = l[l.length - 2].split(" ").map(Number);
      var dx = xy[0] - ant[0], dy = xy[1] - ant[1], n = Math.hypot(dx, dy) || 1, x = xy[0] + dx / n * 8, y = xy[1] + dy / n * 8, r = Math.hypot(x, y);
      if (r > R - 8) { x *= (R - 8) / r; y *= (R - 8) / r; }
      hora += texto(t % 2 ? "ct-h ct-impar" : "ct-h", [x.toFixed(1), y.toFixed(1)], t + "h");
    }
    return h + hora;
  }
  /* os nomes dos três dias, sobre cada curva no meio da tarde, onde elas estão bem separadas (vão por cima de tudo) */
  function datas() {
    return [["21 jun", 23.45, 14], ["21 mar · set", 0, -5], ["21 dez", -23.45, 11]].map(function (c) { var s = sol(c[1], 14.5); return texto("ct-data", proj(s[0], s[1]).split(" "), c[0], c[2]); }).join("");
  }
  /* os três dias que contam: traço grosso onde o ponto recebe sol, pontilhado onde está tapado */
  var COR = { "23.45": "inverno", "0": "meio", "-23.45": "verao" };
  /* desenha os três dias e, no mesmo passo, conta as horas de sol direto de cada um (horas[decl]) */
  function trechos(P, z, G, horas) {
    var h = "";
    MESES.forEach(function (m) {
      var sim = "", nao = "", antes = null, ult = null, t, n = 0;
      for (t = 4; t <= 20; t += 1 / 12) {
        var s = sol(m[1], t);
        if (s[1] < 0) { antes = null; ult = null; continue; }
        var xy = proj(s[0], s[1]);
        var luz = (!P.n || Math.sin(s[0]) * P.n[0] + Math.cos(s[0]) * P.n[1] > 0) && s[1] > tapa(P.p, z, s[0], G);
        if (luz) n++;
        var d = (antes === luz ? "L" : "M" + (ult || xy) + "L") + xy;
        if (luz) sim += d; else nao += d;
        antes = luz; ult = xy;
      }
      horas[m[1]] = n / 12;
      h += '<path class="ct-tapado ct-' + COR[m[1]] + '" d="' + nao + '"/><path class="ct-luz ct-' + COR[m[1]] + '" d="' + sim + '"/>';
    });
    return h;
  }
  function h1(v) { return (Math.round(v * 2) / 2).toLocaleString("pt-BR") + " h"; }
  /* declinação e hora solar da data e hora marcadas no estudo (hora legal de Brasília) */
  function marcado(painel) {
    var d = painel.querySelector("input[data-data]"), m = painel.querySelector('input[data-k="min"]');
    if (!d || !m) return null;
    var dt = d.value ? new Date(d.value + "T12:00:00") : new Date();
    var n = Math.floor((dt - new Date(dt.getFullYear(), 0, 0)) / 864e5), B = 2 * Math.PI * (n - 81) / 365;
    var eq = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B), lon = +mapa.getAttribute("data-lon") || -43.94;
    return { decl: 23.45 * Math.sin(2 * Math.PI * (284 + n) / 365), t: (+m.value + eq + 4 * (lon + 45)) / 60 };
  }

  /* o desenho é daqui (o v2.css tem o estilo antigo, colorido; estas regras, mais específicas, valem no lugar dele) */
  var ESTILO = ".ficha .ct .ct-svg{font-family:var(--sans);--papel-ct:var(--papel-vivo)}" +
    ".ficha .ct-svg .ct-ceu{fill:var(--papel-ct);stroke:none}" +
    ".ficha .ct-svg .ct-anel{fill:none;stroke:var(--tinta);stroke-width:.45;opacity:.22}" +
    ".ficha .ct-svg .ct-borda{fill:none;stroke:var(--tinta);stroke-width:1.3;opacity:1}.ficha .ct-svg .ct-fina{stroke-width:.6}" +
    ".ficha .ct-svg .ct-tique{stroke:var(--tinta);stroke-width:.6}" +
    ".ficha .ct-svg .ct-masc{opacity:1}.ficha .ct-svg .ct-masc path{fill:var(--tinta);fill-opacity:.2;stroke:none}" +
    ".ficha .ct-svg .ct-atras{fill:url(#ct-hachura);opacity:1}.ficha .ct-svg .ct-risco{stroke:var(--tinta);stroke-width:.8;opacity:.25}" +
    ".ficha .ct-svg .ct-curva{fill:none;stroke:var(--tinta);stroke-width:.5;opacity:.5}.ficha .ct-svg .ct-curva.ct-marco{stroke-width:1;opacity:.9}" +
    ".ficha .ct-svg .ct-hora{fill:none;stroke:var(--tinta);stroke-width:.55;stroke-dasharray:3 2;opacity:.6}" +
    ".ficha .ct-svg .ct-luz{fill:none;stroke:var(--tinta);stroke-width:3.2;stroke-linecap:round}" +
    ".ficha .ct-svg .ct-tapado{fill:none;stroke:var(--tinta);stroke-width:2.6;stroke-linecap:round;stroke-dasharray:0 5.5}" +
    ".ficha .ct-svg text{fill:var(--tinta);stroke:var(--papel-ct);stroke-width:2.6;stroke-linejoin:round;paint-order:stroke;text-anchor:middle;font-size:9.5px;opacity:1}" +
    ".ficha .ct-svg text.ct-rumo{font:700 14px var(--serif)}.ficha .ct-svg text.ct-azi{font-size:8.5px;fill-opacity:.75}" +
    ".ficha .ct-svg text.ct-grau{font-size:8.5px;fill-opacity:.75}.ficha .ct-svg text.ct-h{font-weight:500}.ficha .ct-svg text.ct-data{font-weight:700;font-size:10px}" +
    ".ficha .ct-svg .ct-raio{stroke:var(--terra);stroke-width:1;stroke-dasharray:4 3}" +
    ".ficha .ct-svg .ct-sol{fill:var(--terra);stroke:var(--papel-ct);stroke-width:2}" +
    ".ficha .ct-leg span{display:inline-flex;align-items:center;gap:5px;margin-right:12px;white-space:nowrap}" +
    ".ficha .ct-leg i{display:inline-block;width:18px;height:0;border-top:3px solid var(--tinta)}.ficha .ct-leg i.ct-k-tapado{border-top-style:dotted}" +
    ".ficha .ct-leg i.ct-k-masc{height:10px;border:0;background:var(--tinta);opacity:.22;width:12px}.ficha .ct-leg i.ct-k-sol{width:9px;height:9px;border:0;border-radius:50%;background:var(--terra)}" +
    ".ficha .aba-estudar .estudo-painel .sol-resposta .ct-horas dl div dd,.ficha .ct-horas dd{color:var(--tinta)}" +
    ".ficha .ct-horas dl div{border-top-color:var(--tinta)}" +
    /* celular: a carta é pequena, então letra maior no desenho e só as horas pares (ampliada, voltam todas) */
    "@media(max-width:759px){.ficha .ct-svg text{font-size:12.5px}.ficha .ct-svg text.ct-rumo{font-size:17px}.ficha .ct-svg text.ct-azi,.ficha .ct-svg text.ct-grau{font-size:11px}.ficha .ct-svg text.ct-data{font-size:13px}.ficha .ct-svg:not(.ct-grande) .ct-impar{display:none}}";

  function montar() {
    var painel = ficha.querySelector(".aba-estudar .sol-painel"), Q = window.GabaritoBlocos;
    if (!painel || !Q || painel.querySelector(".ct")) return;
    var data = painel.querySelector("input[data-data]");
    if (!data) return;
    var P = pontos(Q.lote);
    if (!document.getElementById("ct-estilo")) { var est = document.createElement("style"); est.id = "ct-estilo"; est.textContent = ESTILO; document.head.appendChild(est); }
    var caixa = document.createElement("fieldset"); caixa.className = "ct";
    caixa.innerHTML = '<legend>Carta solar</legend><select class="ct-ponto" aria-label="De onde olhar o céu">' + P.map(function (p, i) { return '<option value="' + i + '">' + p.nome + "</option>"; }).join("") + "</select>" +
      '<label class="sol-faixa est-faixa"><span>Altura do olhar <output></output></span><input type="range" class="ct-z" min="0" max="12" value="0"></label>' +
      '<svg class="ct-svg" viewBox="-178 -178 356 356" role="img" aria-label="Carta solar: caminho do sol no céu ao longo do ano, com os prédios vizinhos como sombra">' + fixo() + '<g class="ct-masc"><path/></g><path class="ct-atras"/>' + curvas() + '<g class="ct-dias"></g>' + coroa() + datas() + '<line class="ct-raio" x1="0" y1="0"/><circle class="ct-sol" r="6"/></svg>' +
      '<p class="sol-nota ct-leg"><span><i class="ct-k-luz"></i>sol direto</span><span><i class="ct-k-tapado"></i>sol tapado</span><span><i class="ct-k-masc"></i>vizinhos</span><span><i class="ct-k-sol"></i>sol agora</span><br>Horas em hora solar. Toque na carta para ampliar.</p>' +
      '<div class="ct-horas" aria-live="polite"></div>' +
      '<button type="button" class="sol-btn ct-baixar">Baixar a carta (PNG)</button>';
    /* aba Estudos: a carta vai para a segunda coluna e as horas de sol (a resposta) para o alto do painel */
    var coluna = painel.querySelector(".sol-col-carta"), alto = painel.querySelector(".sol-resposta"), horas = caixa.querySelector(".ct-horas");
    if (coluna) coluna.appendChild(caixa);
    else { var bloco = data.closest("fieldset"); bloco.parentNode.insertBefore(caixa, bloco.nextSibling); }
    if (alto) alto.appendChild(horas);
    var sel = caixa.querySelector("select"), z = caixa.querySelector(".ct-z"), svg = caixa.querySelector("svg");
    function altura() { var a = +z.value; return 1.5 + a * 3; }
    function calcular() {
      var p = P[+sel.value], h = altura();
      caixa.querySelector("output").textContent = +z.value ? z.value + "º andar (" + h.toLocaleString("pt-BR") + " m)" : "térreo (1,5 m)";
      var G = indice(p.p, h, Q.predios), hs = {};
      svg.querySelector(".ct-masc path").setAttribute("d", mascara(p, h, Q.predios));
      svg.querySelector(".ct-dias").innerHTML = trechos(p, h, G, hs);
      svg.querySelector(".ct-atras").setAttribute("d", p.n ? atras(p.n) : "");
      horas.innerHTML = "<p>Sol direto neste ponto</p><dl>" + MESES.map(function (m) { return '<div class="ct-' + COR[m[1]] + '"><dt>' + m[0] + "</dt><dd>" + h1(hs[m[1]]) + "</dd></div>"; }).join("") + "</dl>";
    }
    /* arrastar a altura dispara vários "input" por quadro: refaz a carta no máximo uma vez por quadro */
    var pendente = 0;
    function calcularNoQuadro() { if (!pendente) pendente = requestAnimationFrame(function () { pendente = 0; calcular(); }); }
    function agora() {
      var m = marcado(painel), c = svg.querySelector(".ct-sol");
      if (!m) return;
      var s = sol(m.decl, m.t), xy = proj(s[0], Math.max(0, s[1])).split(" ");
      if (c.getAttribute("cx") !== xy[0]) c.setAttribute("cx", xy[0]);
      if (c.getAttribute("cy") !== xy[1]) c.setAttribute("cy", xy[1]);
      var raio = svg.querySelector(".ct-raio"), fora = polar(s[0] / RAD, R);
      raio.setAttribute("x2", fora[0]); raio.setAttribute("y2", fora[1]);
      c.style.display = raio.style.display = s[1] > 0 ? "" : "none";
    }
    sel.addEventListener("change", calcular); z.addEventListener("input", calcularNoQuadro);
    painel.addEventListener("input", agora); painel.addEventListener("click", function () { setTimeout(agora, 30); });
    setInterval(function () { if (!document.hidden && caixa.isConnected && caixa.offsetParent) agora(); }, 300);   /* "Passar o dia" move o controle sem evento */
    caixa.querySelector(".ct-baixar").addEventListener("click", function () { baixar(svg, sel.options[sel.selectedIndex].text + ", " + caixa.querySelector("output").textContent, horas); });
    svg.addEventListener("click", function () { svg.classList.toggle("ct-grande"); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") svg.classList.remove("ct-grande"); });
    calcular(); agora();
  }
  /* PNG: a carta sempre em tema claro, com as fontes do site embutidas, dentro da prancha */
  function b64(url) {
    return fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      var u = new Uint8Array(buf), s = "", i; for (i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
      return "data:font/woff2;base64," + btoa(s);
    }).catch(function () { return ""; });
  }
  function baixar(svg, ponto, horas) {
    var P = window.GabaritoPrancha, C = P.COR, copia = svg.cloneNode(true);
    copia.setAttribute("xmlns", "http://www.w3.org/2000/svg"); copia.setAttribute("width", 1600); copia.setAttribute("height", 1600);
    copia.setAttribute("class", "ct-svg"); copia.removeAttribute("style");
    Promise.all([b64("/static/fonts/fraunces-normal-400.woff2"), b64("/static/fonts/archivo-normal-400.woff2")]).then(function (f) {
      var css = ESTILO.split("@media")[0].replace(/\.ficha (\.ct )?/g, "").replace(/var\(--tinta\)/g, C.tinta).replace(/var\(--terra\)/g, C.terra)
        .replace(/var\(--papel-ct\)/g, C.vivo).replace(/var\(--papel-vivo\)/g, C.vivo).replace(/var\(--serif\)/g, "Fz, Georgia, serif").replace(/var\(--sans\)/g, "Ar, Arial, sans-serif");
      css = "@font-face{font-family:Fz;src:url(" + f[0] + ")}@font-face{font-family:Ar;src:url(" + f[1] + ")}text{font-family:Ar,Arial,sans-serif}" + css;
      var st = document.createElementNS("http://www.w3.org/2000/svg", "style"); st.textContent = css; copia.insertBefore(st, copia.firstChild);
      var img = new Image();
      img.onload = function () {
        var dias = [].map.call(horas.querySelectorAll("dl div"), function (d) { return [d.querySelector("dd").textContent, "de sol direto em " + d.querySelector("dt").textContent]; });
        P.montar({
          largura: 2400, estudo: "Carta solar", sub: ponto, dataRotulo: "Dias comparados", data: "Ano inteiro", numeros: dias, alto: 1860,
          miolo: function (g, x, y, l) { g.drawImage(img, x + (l - 1860) / 2, y, 1860, 1860); },
          legenda: function (g, x, y, l, k) {
            function traco(pont, larg) { return function (g, x, y, w) { g.strokeStyle = C.tinta; g.lineWidth = larg; g.lineCap = "round"; g.setLineDash(pont); g.beginPath(); g.moveTo(x + 4, y); g.lineTo(x + w - 4, y); g.stroke(); g.setLineDash([]); }; }
            P.chaves(g, x, y, [[traco([], 10), "sol direto"], [traco([0, 16], 9), "sol tapado"], ["rgba(20,32,44,.2)", "vizinhos"], [function (g, x, y, w) { g.fillStyle = C.terra; g.beginPath(); g.arc(x + w / 2, y, 16, 0, 7); g.fill(); }, "sol na data e hora do estudo"], [traco([12, 9], 3), "hora solar"]], k);
          },
          fontes: ["Carta: projeção estereográfica, norte em cima. Gabarito (gabaritoarq.com.br)."],
          aviso: "Gabarito (gabaritoarq.com.br). Vizinhos: contornos e alturas aproximados; árvores e relevo não entram. Não é laudo de insolação."
        }).then(function (c) {
          c.toBlob(function (b) {
            if (!b) return;
            if (window.GabaritoEntregar) return window.GabaritoEntregar(b, "gabarito-carta-solar.png");
            var a = document.createElement("a"), u = URL.createObjectURL(b); a.href = u; a.download = "gabarito-carta-solar.png"; a.click(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
          }, "image/png");
        });
      };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(copia));
    });
  }
  document.addEventListener("gab:blocos", function () { setTimeout(montar, 0); });
  montar();
})();
