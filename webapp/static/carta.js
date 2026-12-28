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
  function fixo() {
    var h = '<circle r="' + R + '" class="ct-ceu"/>', i, t;
    [30, 60].forEach(function (a) { h += '<circle r="' + (R * Math.tan((90 - a) * RAD / 2)).toFixed(1) + '" class="ct-anel"/><text class="ct-grau" x="3" y="' + (-R * Math.tan((90 - a) * RAD / 2) - 2).toFixed(1) + '">' + a + "°</text>"; });
    for (i = 0; i < 360; i += 45) h += '<line class="ct-anel" x1="0" y1="0" x2="' + (R * Math.sin(i * RAD)).toFixed(1) + '" y2="' + (-R * Math.cos(i * RAD)).toFixed(1) + '"/>';
    ["N", "L", "S", "O"].forEach(function (r, k) { h += '<text class="ct-rumo" x="' + ((R + 11) * Math.sin(k * 90 * RAD)).toFixed(1) + '" y="' + (-(R + 11) * Math.cos(k * 90 * RAD) + 4).toFixed(1) + '">' + r + "</text>"; });
    return h;
  }
  function curvas() {
    var h = "", t;
    CURVAS.forEach(function (c) {
      var l = [];
      for (t = 4; t <= 20; t += 0.2) { var s = sol(c[1], t); if (s[1] >= 0) l.push(proj(s[0], s[1])); }
      h += '<path class="ct-curva" data-decl="' + c[1] + '" d="M' + l.join("L") + '"><title>' + c[0] + "</title></path>";
    });
    for (t = 6; t <= 18; t++) {
      var l = [], k;
      for (k = 0; k <= 12; k++) { var s = sol(-23.45 + 46.9 * k / 12, t); if (s[1] >= 0) l.push(proj(s[0], s[1])); }
      if (l.length < 2) continue;
      h += '<path class="ct-hora" d="M' + l.join("L") + '"/>';
      if (t % 2 === 0) { var e = sol(-23.45, t), xy = proj(e[0], Math.max(0, e[1])).split(" "); h += '<text class="ct-h" x="' + xy[0] + '" y="' + xy[1] + '">' + t + "h</text>"; }
    }
    [["21 jun", 23.45], ["mar·set", 0], ["21 dez", -23.45]].forEach(function (c) { var s = sol(c[1], 12), xy = proj(s[0], s[1]).split(" "); h += '<text class="ct-data" x="' + (+xy[0] + 4) + '" y="' + (+xy[1] - 3) + '">' + c[0] + "</text>"; });
    return h;
  }
  /* os três dias que contam, cada um na sua cor: cheio onde o ponto recebe sol, tracejado onde está tapado */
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

  function montar() {
    var painel = ficha.querySelector(".aba-estudar .sol-painel"), Q = window.GabaritoBlocos;
    if (!painel || !Q || painel.querySelector(".ct")) return;
    var data = painel.querySelector("input[data-data]");
    if (!data) return;
    var P = pontos(Q.lote);
    var caixa = document.createElement("fieldset"); caixa.className = "ct";
    caixa.innerHTML = '<legend>Carta solar</legend><select class="ct-ponto" aria-label="De onde olhar o céu">' + P.map(function (p, i) { return '<option value="' + i + '">' + p.nome + "</option>"; }).join("") + "</select>" +
      '<label class="sol-faixa est-faixa"><span>Altura do olhar <output></output></span><input type="range" class="ct-z" min="0" max="12" value="0"></label>' +
      '<svg class="ct-svg" viewBox="-168 -168 336 336" role="img" aria-label="Carta solar: caminho do sol no céu ao longo do ano, com os prédios vizinhos como sombra">' + fixo() + '<g class="ct-masc"><path/></g><path class="ct-atras"/>' + curvas() + '<g class="ct-dias"></g><circle class="ct-sol" r="6"/></svg>' +
      '<p class="sol-nota ct-leg">Cor cheia: sol direto no ponto. Tracejado: sol tapado. Azul-acinzentado: os vizinhos no céu. Toque na carta para ampliar.</p>' +
      '<div class="ct-horas" aria-live="polite"></div>' +
      '<button type="button" class="sol-btn ct-baixar">Baixar a carta (PNG)</button>';
    var bloco = data.closest("fieldset"); bloco.parentNode.insertBefore(caixa, bloco.nextSibling);
    var sel = caixa.querySelector("select"), z = caixa.querySelector(".ct-z"), svg = caixa.querySelector("svg");
    function altura() { var a = +z.value; return 1.5 + a * 3; }
    function calcular() {
      var p = P[+sel.value], h = altura();
      caixa.querySelector("output").textContent = +z.value ? z.value + "º andar (" + h.toLocaleString("pt-BR") + " m)" : "térreo (1,5 m)";
      var G = indice(p.p, h, Q.predios), hs = {};
      svg.querySelector(".ct-masc path").setAttribute("d", mascara(p, h, Q.predios));
      svg.querySelector(".ct-dias").innerHTML = trechos(p, h, G, hs);
      svg.querySelector(".ct-atras").setAttribute("d", p.n ? atras(p.n) : "");
      caixa.querySelector(".ct-horas").innerHTML = "<p>Sol direto neste ponto</p><dl>" + MESES.map(function (m) { return '<div class="ct-' + COR[m[1]] + '"><dt>' + m[0] + "</dt><dd>" + h1(hs[m[1]]) + "</dd></div>"; }).join("") + "</dl>";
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
      c.style.display = s[1] > 0 ? "" : "none";
    }
    sel.addEventListener("change", calcular); z.addEventListener("input", calcularNoQuadro);
    painel.addEventListener("input", agora); painel.addEventListener("click", function () { setTimeout(agora, 30); });
    setInterval(function () { if (!document.hidden && caixa.isConnected && caixa.offsetParent) agora(); }, 300);   /* "Passar o dia" move o controle sem evento */
    caixa.querySelector(".ct-baixar").addEventListener("click", function () { baixar(svg, sel.options[sel.selectedIndex].text + ", " + caixa.querySelector("output").textContent, caixa.querySelector("dl").textContent); });
    svg.addEventListener("click", function () { svg.classList.toggle("ct-grande"); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") svg.classList.remove("ct-grande"); });
    calcular(); agora();
  }
  /* PNG de prancheta: fundo claro, carta, ponto, horas e fontes */
  function baixar(svg, ponto, _) {
    var copia = svg.cloneNode(true), de = svg.querySelectorAll("*"), para = copia.querySelectorAll("*");
    [].forEach.call(de, function (el, i) { var s = getComputedStyle(el); ["fill", "stroke", "stroke-width", "stroke-dasharray", "opacity", "fill-opacity", "font-family", "font-size", "font-weight", "text-anchor", "display"].forEach(function (k) { para[i].style.setProperty(k, s.getPropertyValue(k)); }); });
    copia.setAttribute("xmlns", "http://www.w3.org/2000/svg"); copia.setAttribute("width", 1200); copia.setAttribute("height", 1200);
    var img = new Image();
    img.onload = function () {
      var c = document.createElement("canvas"), g = c.getContext("2d"), cs = getComputedStyle(document.documentElement);
      c.width = 1200; c.height = 1420;
      g.fillStyle = cs.getPropertyValue("--papel").trim() || "#F2EDE0"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 90);
      g.fillStyle = cs.getPropertyValue("--tinta").trim() || "#14202C";
      g.font = "600 34px Georgia, serif"; g.fillText("Carta solar · " + ponto, 60, 70);
      g.font = "26px sans-serif";
      var t = [].map.call(svg.parentNode.querySelectorAll(".ct-horas dl div"), function (d) { return d.querySelector("dt").textContent + ": " + d.querySelector("dd").textContent; }).join("    ");
      g.fillText("Sol direto: " + t, 60, 1335);
      g.font = "20px sans-serif";
      g.fillText("Gabarito (gabaritoarq.com.br). Vizinhos: contornos e alturas aproximados; árvores e relevo não entram. Não é laudo de insolação.", 60, 1385);
      var a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = "gabarito-carta-solar.png"; a.click();
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(copia));
  }
  document.addEventListener("gab:blocos", function () { setTimeout(montar, 0); });
  montar();
})();
