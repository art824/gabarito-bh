/* Gabarito: animação da home (card "Entorno em 3D").
   Gira um modelo REAL: os prédios num raio de 300 m de um lote de BH (altura da Prefeitura, 2015) sobre o relevo
   das curvas de nível da PBH. Os dados vêm de home-3d-dados.json (gerado a partir dos mesmos pedaços do mapa 3D).
   Só desenha enquanto o card está na tela. Se falhar, o card continua valendo sem a imagem. */
(function () {
  "use strict";
  var cv = document.getElementById("home-3d-canvas");
  if (!cv || !cv.getContext) return;
  var ctx = cv.getContext("2d"), url = cv.getAttribute("data-url");
  var B = [], T = null, w = 0, h = 0, dpr = 1, yaw = 0.6, visivel = false, rodando = false, ultimo = 0, arrasto = null, pronto = false;
  var PITCH = 0.62, SOL = [-0.55, -0.35];   // inclinação da câmera; direção da luz (no plano da tela)
  var RAIO = 300;

  function z0(x, y) {   // relevo por interpolação bilinear
    if (!T) return 0;
    var n = T.n, p = T.passo, half = (n - 1) * p / 2;
    var gx = (x + half) / p, gy = (y + half) / p;
    gx = Math.max(0, Math.min(n - 1.001, gx)); gy = Math.max(0, Math.min(n - 1.001, gy));
    var i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j;
    var a = T.z[j * n + i], b = T.z[j * n + i + 1], c = T.z[(j + 1) * n + i], d = T.z[(j + 1) * n + i + 1];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  }

  function preparar(dados) {
    T = dados.t;
    B = dados.b.map(function (r) {
      var pts = [], sx = 0, sy = 0;
      for (var i = 2; i + 1 < r.length; i += 2) { var x = r[i] / 5, y = r[i + 1] / 5; pts.push([x, y]); sx += x; sy += y; }
      var cx = sx / pts.length, cy = sy / pts.length, base = z0(cx, cy);
      return { pts: pts, h: r[0] / 10, lote: r[1] === 1, cx: cx, cy: cy, base: base, r: Math.hypot(cx, cy) };
    });
    pronto = true;
  }

  function ajustar() {
    var r = cv.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = Math.max(120, Math.round(r.width)); h = Math.max(120, Math.round(r.height));
    cv.width = w * dpr; cv.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function desenhar() {
    ctx.clearRect(0, 0, w, h);
    if (!pronto) return;
    var ca = Math.cos(yaw), sa = Math.sin(yaw), cp = Math.cos(PITCH), sp = Math.sin(PITCH);
    var esc = Math.min(w, h * 1.25) / (RAIO * 1.95), cx0 = w / 2, cy0 = h * 0.58;
    function proj(x, y, z) {
      var xr = x * ca - y * sa, yr = x * sa + y * ca;
      return [cx0 + xr * esc, cy0 - (z * cp + yr * sp) * esc, yr];
    }
    /* relevo: linhas a cada 20 m, mais fracas nas bordas */
    var n = T.n, p = T.passo, half = (n - 1) * p / 2;
    ctx.lineWidth = 1;
    for (var dir = 0; dir < 2; dir++) {
      for (var k = 0; k < n; k += 2) {
        ctx.beginPath();
        var ult = null;
        for (var m = 0; m < n; m++) {
          var gx = dir ? k : m, gy = dir ? m : k, x = gx * p - half, y = gy * p - half;
          var P = proj(x, y, T.z[gy * n + gx]);
          if (m === 0) ctx.moveTo(P[0], P[1]); else ctx.lineTo(P[0], P[1]);
          ult = P;
        }
        ctx.strokeStyle = "rgba(242,237,224,.13)"; ctx.stroke();
      }
    }
    /* prédios: do mais longe para o mais perto */
    var lista = B.map(function (b) { return { b: b, d: (b.cx * sa + b.cy * ca) }; });
    lista.sort(function (a, c) { return c.d - a.d; });
    for (var q = 0; q < lista.length; q++) {
      var b = lista[q].b, alfa = Math.max(0.12, 1 - Math.pow(b.r / RAIO, 2) * 0.88);
      var tom = Math.min(1, 0.6 + b.h / 70);
      var cor = b.lote ? [224, 141, 116] : [Math.round(242 * tom), Math.round(237 * tom), Math.round(224 * tom)];
      var k2 = b.pts.length, base = [], topo = [];
      for (var i = 0; i < k2; i++) { base.push(proj(b.pts[i][0], b.pts[i][1], b.base)); topo.push(proj(b.pts[i][0], b.pts[i][1], b.base + b.h)); }
      for (var i2 = 0; i2 < k2; i2++) {   // paredes
        var j2 = (i2 + 1) % k2, dx = b.pts[j2][0] - b.pts[i2][0], dy = b.pts[j2][1] - b.pts[i2][1];
        var len = Math.hypot(dx, dy) || 1, nx = dy / len, ny = -dx / len;           // normal (no plano do chão)
        var rx = nx * ca - ny * sa, ry = nx * sa + ny * ca;                          // normal depois do giro
        if (ry > 0.02) continue;                                                      // parede de costas para a câmera
        var luz = 0.55 + 0.45 * Math.max(0, rx * SOL[0] * -1 + ry * SOL[1] * -1);
        ctx.beginPath();
        ctx.moveTo(base[i2][0], base[i2][1]); ctx.lineTo(base[j2][0], base[j2][1]);
        ctx.lineTo(topo[j2][0], topo[j2][1]); ctx.lineTo(topo[i2][0], topo[i2][1]); ctx.closePath();
        ctx.fillStyle = "rgba(" + Math.round(cor[0] * luz * 0.78) + "," + Math.round(cor[1] * luz * 0.78) + "," + Math.round(cor[2] * luz * 0.78) + "," + alfa + ")";
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(topo[0][0], topo[0][1]);
      for (var i3 = 1; i3 < k2; i3++) ctx.lineTo(topo[i3][0], topo[i3][1]);
      ctx.closePath();
      ctx.fillStyle = "rgba(" + cor[0] + "," + cor[1] + "," + cor[2] + "," + alfa + ")";
      ctx.fill();
      ctx.strokeStyle = "rgba(20,32,44," + (0.35 * alfa) + ")"; ctx.lineWidth = 0.6; ctx.stroke();
    }
  }

  function quadro(t) {
    if (!visivel) { rodando = false; return; }
    var dt = ultimo ? Math.min(60, t - ultimo) : 16; ultimo = t;
    if (!arrasto) yaw += dt * 0.00014;   // uma volta em ~45 s
    desenhar();
    requestAnimationFrame(quadro);
  }
  function ligar() { if (rodando || !pronto) return; rodando = true; ultimo = 0; requestAnimationFrame(quadro); }

  cv.addEventListener("pointerdown", function (e) { arrasto = { x: e.clientX, y0: yaw }; try { cv.setPointerCapture(e.pointerId); } catch (x) {} });
  cv.addEventListener("pointermove", function (e) { if (arrasto) yaw = arrasto.y0 + (e.clientX - arrasto.x) * 0.008; });
  function soltar() { arrasto = null; }
  cv.addEventListener("pointerup", soltar); cv.addEventListener("pointercancel", soltar);

  ajustar();
  if (window.ResizeObserver) new ResizeObserver(function () { ajustar(); if (pronto && !rodando) desenhar(); }).observe(cv);
  else window.addEventListener("resize", ajustar);

  var io = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    visivel = es[0].isIntersecting; if (visivel) ligar();
  }, { rootMargin: "80px" }) : null;

  fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
    preparar(d); desenhar();
    cv.classList.add("pronto");
    if (io) io.observe(cv); else { visivel = true; ligar(); }
  }).catch(function () { /* sem a imagem, o card segue com o texto */ });
})();
